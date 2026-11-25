// Vercel serverless function: /api/model3d
// POST { imageUrl, kind? }  -> starts (or reuses) a Tripo image-to-3D task for one product photo.
// GET  ?key=...             -> returns { status, glbUrl? } for that product's cached model.
//
// Env vars (Vercel -> Settings -> Environment Variables):
//   TRIPO_API_KEY          (required)  from the Tripo dashboard. Missing key = kill switch:
//                                      the route answers { status: "skipped" } and the site
//                                      works exactly as before (box models only).
//   TRIPO_DAILY_LIMIT      (optional)  default 50 new models per day.
//   TRIPO_MODEL            (optional)  default v3.1-20260211.
//   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY  (optional) primary backend: models3d table + Storage bucket.
//   BLOB_READ_WRITE_TOKEN  (optional)  fallback backend: Vercel Blob via @vercel/blob package.
//
// Storage choice: Supabase (cache table + room-3d-models bucket) when its env vars exist;
// otherwise Vercel Blob (@vercel/blob put/list/del with allowOverwrite). Without either
// cache backend the route returns "skipped" — never start a paid Tripo task we could lose.

const { overLimit, productKey, body: readBody, send } = require("./_lib");

let blobPut, blobList, blobDel;
try { ({ put: blobPut, list: blobList, del: blobDel } = require("@vercel/blob")); } catch {}

const API = "https://openapi.tripo3d.ai/v3";
const MODEL = process.env.TRIPO_MODEL || "v3.1-20260211";
const DAILY_LIMIT = Number(process.env.TRIPO_DAILY_LIMIT || 50);
const MAX_GLB_BYTES = 15 * 1024 * 1024; // bigger GLBs are never loaded in the browser: keep the box
const KEY_RE = /^[A-Za-z0-9._-]{1,120}$/;
const BUCKET = "room-3d-models";
const DAY = 864e5;

// requests already being started on this instance (dedupes the common double-click race)
const inflight = new Set();

/* ---------- input checks ---------- */

function isPublicHttps(u) {
  try {
    const url = new URL(u);
    if (url.protocol !== "https:") return false;
    const h = url.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return false;
    if (/^(0|10|127)\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return false;
    const m = h.match(/^172\.(\d+)\./);
    if (m && +m[1] >= 16 && +m[1] <= 31) return false;
    if (h === "::1" || h.startsWith("fc") || h.startsWith("fd")) return false;
    return true;
  } catch { return false; }
}

/* ---------- Tripo (image-to-3D, v3) ---------- */

async function tripoStart(imageUrl) {
  const r = await fetch(`${API}/generation/image-to-model`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.TRIPO_API_KEY}` },
    body: JSON.stringify({
      input: imageUrl,
      model: MODEL,
      texture: true,
      pbr: true,
      texture_quality: "standard",
      face_limit: 30000 // web-friendly polycount: small GLB, smooth on phones
    })
  });
  const j = await r.json().catch(() => null);
  const taskId = j?.data?.task_id;
  if (!r.ok || !taskId) throw new Error(`Tripo ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  return taskId;
}

async function tripoTask(taskId) {
  const r = await fetch(`${API}/tasks/${encodeURIComponent(taskId)}`, {
    headers: { Authorization: `Bearer ${process.env.TRIPO_API_KEY}` }
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.data) throw new Error(`Tripo ${r.status}`);
  return j.data; // { status, progress, output: { model_url } }
}

/* ---------- cache + storage: Supabase (primary) ---------- */

const supa = () => {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  return SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? { url: SUPABASE_URL, h: { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` } }
    : null;
};

async function sbCacheGet(key) {
  const s = supa();
  if (!s) return null;
  const r = await fetch(`${s.url}/rest/v1/models3d?product_key=eq.${encodeURIComponent(key)}&select=*`, { headers: s.h });
  if (!r.ok) throw new Error(`supabase ${r.status}`);
  const rows = await r.json();
  return rows[0] || null;
}

async function sbCachePut(key, patch) {
  const s = supa();
  if (!s) return;
  await fetch(`${s.url}/rest/v1/models3d`, {
    method: "POST",
    headers: { ...s.h, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ product_key: key, updated_at: new Date().toISOString(), ...patch })
  });
}

// Daily cap counts both pending/ready AND failed tasks created in the last 24h.
// Failed tasks consume a slot so a burst of failures can't silently burn through the budget.
async function sbDailyCount() {
  const s = supa();
  if (!s) return 0;
  const since = new Date(Date.now() - DAY).toISOString();
  const r = await fetch(`${s.url}/rest/v1/models3d?select=product_key&created_at=gte.${since}`,
    { headers: { ...s.h, Prefer: "count=exact", Range: "0-0" } });
  return Number((r.headers.get("content-range") || "").split("/")[1] || 0);
}

async function sbSaveGlb(key, buf) {
  const s = supa();
  if (!s) return null;
  const path = `${key}.glb`;
  const r = await fetch(`${s.url}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { ...s.h, "Content-Type": "model/gltf-binary", "x-upsert": "true" },
    body: buf
  });
  if (!r.ok) throw new Error(`storage ${r.status}`);
  return `${s.url}/storage/v1/object/public/${BUCKET}/${path}`;
}

/* ---------- cache + storage: Vercel Blob (fallback, via @vercel/blob) ---------- */

const hasBlob = () => Boolean(blobPut && blobList && blobDel && process.env.BLOB_READ_WRITE_TOKEN);

// In Blob mode the files themselves are the record:
//   models/{key}.glb  -> ready      tasks/{key}.txt (taskId) -> pending
//   failed/{key}      -> failed (only counted for 24h, then deleted so the product retries)
async function blobCacheGet(key) {
  const [models, tasks, failed] = await Promise.all([
    blobList({ prefix: `models/${key}.glb`, limit: 1 }),
    blobList({ prefix: `tasks/${key}.txt`, limit: 1 }),
    blobList({ prefix: `failed/${key}`, limit: 1 })
  ]);
  const mBlobs = models.blobs || [];
  const tBlobs = tasks.blobs || [];
  const fBlobs = failed.blobs || [];

  if (mBlobs.length) return { status: "ready", glb_url: mBlobs[0].url };

  // Stale failed record (>24h): delete it and any leftover task file so the product retries cleanly.
  if (fBlobs.length) {
    const age = Date.now() - new Date(fBlobs[0].uploadedAt).getTime();
    if (age >= DAY) {
      await Promise.allSettled([
        blobDel(fBlobs.map(b => b.url)),
        ...(tBlobs.length ? [blobDel(tBlobs.map(b => b.url))] : [])
      ]);
      return null; // treated as a cache miss → will start a fresh task
    }
    return { status: "failed", updated_at: fBlobs[0].uploadedAt };
  }

  if (tBlobs.length) {
    const txt = await fetch(tBlobs[0].downloadUrl || tBlobs[0].url).then(r => r.text()).catch(() => "");
    return { status: "pending", task_id: txt.trim() };
  }
  return null;
}

async function blobCachePut(key, patch) {
  if (patch.status === "pending") {
    await blobPut(`tasks/${key}.txt`, Buffer.from(String(patch.task_id || "")), {
      contentType: "text/plain", access: "public", allowOverwrite: true, addRandomSuffix: false
    });
    return;
  }
  if (patch.status === "failed") {
    await blobPut(`failed/${key}`, Buffer.from(String(patch.error || "failed").slice(0, 200)), {
      contentType: "text/plain", access: "public", allowOverwrite: true, addRandomSuffix: false
    });
    return;
  }
  // ready: the .glb file itself is the record (written by saveGlb)
}

// Daily cap counts both task markers AND failed markers uploaded in the last 24h.
async function blobDailyCount() {
  const since = Date.now() - DAY;
  const [tasks, failed] = await Promise.all([
    blobList({ prefix: "tasks/", limit: 1000 }),
    blobList({ prefix: "failed/", limit: 1000 })
  ]);
  const count = blobs => (blobs.blobs || []).filter(b => new Date(b.uploadedAt).getTime() >= since).length;
  return count(tasks) + count(failed);
}

async function blobSaveGlb(key, buf) {
  const result = await blobPut(`models/${key}.glb`, buf, {
    contentType: "model/gltf-binary", access: "public", allowOverwrite: true, addRandomSuffix: false
  });
  return result.url;
}

// Probe that the cache backend can actually write before we pay for a Tripo task.
// Supabase: try an upsert of a sentinel row (idempotent via merge-duplicates).
// Blob: try a tiny test put with allowOverwrite + public access.
// Throws on failure so the caller can skip the Tripo call.
async function probeCacheWrite() {
  const kind = cacheBackend();
  if (!kind) throw new Error("no cache backend");
  if (kind === "supabase") {
    const s = supa();
    const r = await fetch(`${s.url}/rest/v1/models3d`, {
      method: "POST",
      headers: { ...s.h, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ product_key: "__probe__", status: "probe", updated_at: new Date().toISOString() })
    });
    if (!r.ok) throw new Error(`supabase probe ${r.status}`);
    return;
  }
  // blob
  await blobPut("__probe__.txt", Buffer.from("ok"), {
    contentType: "text/plain", access: "public", allowOverwrite: true, addRandomSuffix: false
  });
}

/* ---------- backend-agnostic wrappers ---------- */

function cacheBackend() { return supa() ? "supabase" : (hasBlob() ? "blob" : null); }

async function cacheGet(key) {
  const kind = cacheBackend();
  if (!kind) return null;
  return kind === "supabase" ? await sbCacheGet(key) : await blobCacheGet(key);
}

async function cachePut(key, patch) {
  const kind = cacheBackend();
  if (!kind) return;
  if (kind === "supabase") return await sbCachePut(key, patch);
  return await blobCachePut(key, patch);
}

// Retry a cache write once on failure (transient network blip right after tripoStart
// must not lose the taskId we just paid for).
async function cachePutWithRetry(key, patch) {
  try { await cachePut(key, patch); }
  catch (e) {
    console.error("cachePut failed, retrying", e.message);
    await cachePut(key, patch); // second failure throws to the caller
  }
}

async function dailyCount() {
  const kind = cacheBackend();
  if (!kind) return 0;
  return kind === "supabase" ? await sbDailyCount() : await blobDailyCount();
}

async function saveGlb(key, buf) {
  return cacheBackend() === "supabase" ? await sbSaveGlb(key, buf) : await blobSaveGlb(key, buf);
}

/* ---------- handler ---------- */

const FAILED = new Set(["failed", "cancelled", "banned", "expired"]);

// Download the finished GLB from Tripo (their links expire), check size, store it ourselves.
async function storeModel(key, modelUrl) {
  const r = await fetch(modelUrl);
  if (!r.ok) throw new Error(`glb ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX_GLB_BYTES) throw new Error("glb too large (>15 MB)");
  const glbUrl = await saveGlb(key, buf);
  await cachePut(key, { status: "ready", glb_url: glbUrl, error: null });
  return glbUrl;
}

async function getStatus(req, res, key) {
  if (!KEY_RE.test(key)) return send(res, 400, { error: "Bad key." });
  if (!process.env.TRIPO_API_KEY) return send(res, 200, { status: "skipped" });
  if (overLimit(req, "model3d-get", 120, 3600e3))
    return send(res, 429, { error: "Too many status checks. Try again later." });
  const row = await cacheGet(key);
  if (!row) return send(res, 200, { status: "unknown" });
  if (row.status === "ready") return send(res, 200, { status: "ready", glbUrl: row.glb_url });
  if (row.status === "failed") return send(res, 200, { status: "failed" });
  // pending: ask Tripo how the task is doing
  const t = await tripoTask(row.task_id);
  if (t.status === "success" && t.output?.model_url) {
    try {
      const glbUrl = await storeModel(key, t.output.model_url);
      return send(res, 200, { status: "ready", glbUrl });
    } catch (e) {
      await cachePut(key, { status: "failed", error: String(e.message).slice(0, 200) });
      return send(res, 200, { status: "failed" });
    }
  }
  if (FAILED.has(t.status)) {
    await cachePut(key, { status: "failed", error: String(t.error_message || t.status).slice(0, 200) });
    return send(res, 200, { status: "failed" });
  }
  return send(res, 200, { status: "pending", progress: t.progress | 0 });
}

async function postStart(req, res) {
  if (!process.env.TRIPO_API_KEY) return send(res, 200, { status: "skipped" });
  if (!cacheBackend()) return send(res, 200, { status: "skipped" }); // no cache: never pay for a model we could lose
  if (overLimit(req, "model3d", 20, 3600e3))
    return send(res, 429, { error: "Too many 3D model requests. Try again later." });
  const b = readBody(req);
  const imageUrl = typeof b.imageUrl === "string" ? b.imageUrl.trim() : "";
  if (typeof b.productKey === "string" && b.productKey && !KEY_RE.test(b.productKey))
    return send(res, 400, { error: "Bad productKey." });
  if (!isPublicHttps(imageUrl)) return send(res, 400, { error: "Need a public https image URL." });

  // The key is always derived on the server from the product/image URL, so the same
  // product gives the same key for every user. Client-sent keys are never trusted.
  const key = productKey({ product: { url: imageUrl }, photo: { url: imageUrl } });
  if (!key || !KEY_RE.test(key)) return send(res, 400, { error: "Could not derive a product key." });

  const row = await cacheGet(key);
  if (row) {
    if (row.status === "ready") return send(res, 200, { status: "ready", glbUrl: row.glb_url, productKey: key });
    if (row.status === "pending") return send(res, 200, { status: "pending", taskId: row.task_id, productKey: key });
    if (row.status === "failed") {
      const age = Date.now() - new Date(row.updated_at || row.created_at || 0).getTime();
      if (age < DAY) return send(res, 200, { status: "failed", productKey: key }); // no retry for 24h
      // older than 24h: fall through and retry (Blob mode already cleaned up in cacheGet)
    }
  } else if (inflight.has(key)) {
    return send(res, 200, { status: "pending", productKey: key }); // a start is already running
  }

  const used = await dailyCount();
  if (DAILY_LIMIT >= 0 && used >= DAILY_LIMIT) return send(res, 200, { status: "skipped" });

  // Verify the cache backend can actually write BEFORE paying for a Tripo task.
  // If the probe fails, skip this request entirely — never start a task we can't record.
  try { await probeCacheWrite(); }
  catch (e) {
    console.error("cache write probe failed", e.message);
    return send(res, 200, { status: "skipped" });
  }

  inflight.add(key);
  try {
    const taskId = await tripoStart(imageUrl);
    // Retry once on transient failure so we never lose a taskId we already paid for.
    await cachePutWithRetry(key, { status: "pending", task_id: taskId, glb_url: null, error: null });
    return send(res, 200, { status: "pending", taskId, productKey: key });
  } catch (e) {
    console.error("tripo start or cache save", e.message);
    return send(res, 200, { status: "skipped" }); // keep the box, never break the page
  } finally {
    inflight.delete(key);
  }
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === "GET") return await getStatus(req, res, String(req.query?.key || ""));
    if (req.method === "POST") return await postStart(req, res);
    return send(res, 405, { error: "Use GET or POST." });
  } catch (e) {
    console.error("model3d", e.message);
    // Never break the page: the browser keeps the box model on any server error.
    return send(res, 200, { status: "error" });
  }
};