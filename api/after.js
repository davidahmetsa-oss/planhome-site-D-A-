// Vercel serverless function: POST /api/after
// Makes an "after" photo by editing the user's real photo (never text-to-image generation).
// Body: { image, mime, items:[{name, placement, referenceUrl?}], palette, style, keep }
// Env: IMAGE_API_KEY + IMAGE_API_BASE + IMAGE_EDIT_MODEL (OpenAI-compatible /images/edits) OR GEMINI_API_KEY + GEMINI_IMAGE_MODEL

const { overLimit, str, body: readBody, send } = require("./_lib");

const MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
const LIMIT = Number(process.env.DAILY_AFTER_LIMIT ?? 0);

async function compressAfterJpeg(buf, maxBytes = 310 * 1024) {
  try {
    const sharp = require("sharp");
    for (const width of [1280, 1024]) {
      for (const quality of [88, 78, 68, 56, 44]) {
        const out = await sharp(buf)
          .rotate()
          .resize({ width, height: width, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality, mozjpeg: true })
          .toBuffer();
        if (out.length <= maxBytes) return { b64: out.toString("base64"), mime: "image/jpeg" };
      }
    }
    const last = await sharp(buf).rotate().resize({ width: 960, height: 960, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 35, mozjpeg: true }).toBuffer();
    return { b64: last.toString("base64"), mime: "image/jpeg" };
  } catch (e) {
    console.error("jpeg compress fallback:", e?.message);
    return { b64: buf.toString("base64"), mime: "image/png" };
  }
}

function productPhotoUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
    if (!/\.[a-z]{2,63}$/i.test(url.hostname) || /\.(local|internal|localhost)$/i.test(url.hostname)) return "";
    return url.href;
  } catch {
    return "";
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
  const { GEMINI_API_KEY, IMAGE_API_BASE, IMAGE_EDIT_MODEL } = process.env;
  const IMAGE_API_KEY = process.env.IMAGE_API_KEY || process.env.OPENAI_API_KEY; // one key is enough
  if (!IMAGE_API_KEY && !GEMINI_API_KEY) {
    return send(res, 500, { error: "Server not set up yet (add IMAGE_API_KEY or GEMINI_API_KEY)." });
  }

  const b = readBody(req);
  const mime = ["image/jpeg", "image/png", "image/webp"].includes(b.mime) ? b.mime : "image/jpeg";
  if (!b.image || typeof b.image !== "string") return send(res, 400, { error: "No room photo. Scan a photo first." });
  if (b.image.length > 4_000_000) return send(res, 413, { error: "Photo too large." });
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 8)
    .map(i => ({ name: str(i?.name, 80), placement: str(i?.placement, 120), reference: productPhotoUrl(i?.referenceUrl) }))
    .filter(i => i.name);
  if (!items.length) return send(res, 400, { error: "No items to place." });
  if (overLimit(req, "after", LIMIT)) return send(res, 429, { error: `You've made today's ${LIMIT} room photos. Come back tomorrow.` });

  const pal = (Array.isArray(b.palette) ? b.palette : []).slice(0, 2)
    .filter(c => /^#[0-9A-F]{6}$/i.test(c?.hex)).map(c => `${str(c.use, 60) || "walls"}: ${str(c.name, 40)} (${c.hex})`);

  const prompt = `Edit this photo of a real room. Keep the SAME camera angle, room shape, windows, doors, floor and light.
Add these items in a "${str(b.style, 40) || "warm minimal"}" style, each in the place described:
${items.map(i => `- ${i.name}${i.placement ? `: ${i.placement}` : ""}`).join("\n")}
${pal.length ? `Repaint the walls: ${pal.join("; ")}.` : "Keep the wall colors."}
${b.keep ? `Keep these exactly as they are: ${str(b.keep, 200)}.` : ""}
Realistic scale and shadows. Photorealistic, like a real estate photo. No text, no people, no watermarks.`;

  try {
    if (IMAGE_API_KEY && !IMAGE_EDIT_MODEL && !GEMINI_API_KEY) {
      return send(res, 500, { error: "IMAGE_EDIT_MODEL is not set. Add IMAGE_EDIT_MODEL (and IMAGE_API_BASE if not OpenAI) in Vercel." });
    }
    if (IMAGE_API_KEY && IMAGE_EDIT_MODEL) {
      const base = String(IMAGE_API_BASE || "https://api.openai.com/v1").replace(/\/+$/, "");
      const edit = (body, contentType) => fetch(`${base}/images/edits`, {
        method: "POST",
        headers: { Authorization: `Bearer ${IMAGE_API_KEY}`, ...(contentType ? { "Content-Type": contentType } : {}) },
        body
      });
      const roomOnly = () => {
        const form = new FormData();
        form.append("model", IMAGE_EDIT_MODEL);
        form.append("prompt", prompt);
        form.append("image", new Blob([Buffer.from(b.image, "base64")], { type: mime }), "room.jpg");
        return edit(form);
      };
      // OpenAI can retrieve reference images without the PlanHome server fetching store URLs.
      const refs = base === "https://api.openai.com/v1" ? items.filter(i => i.reference).slice(0, 3) : [];
      let referencesUsed = refs.length;
      let r = refs.length ? await edit(JSON.stringify({
        model: IMAGE_EDIT_MODEL,
        output_format: "jpeg",
        output_compression: 85,
        images: [{ image_url: `data:${mime};base64,${b.image}` }, ...refs.map(i => ({ image_url: i.reference }))],
        prompt: `${prompt}\nImage 1 is the room to edit. Use the other images only as product references. Match their silhouettes, materials, and colors. Ignore their backgrounds.\n${refs.map((i, index) => `Image ${index + 2}: ${i.name}`).join("\n")}`
      }), "application/json") : await roomOnly();
      let j = await r.json().catch(() => ({}));
      if (refs.length && r.status === 400 && /image|download|fetch/i.test([j.error?.code, j.error?.param, j.error?.message].join(" "))) {
        referencesUsed = 0;
        r = await roomOnly();
        j = await r.json().catch(() => ({}));
      }
      if (r.ok) {
        const d = j?.data?.[0];
        if (d?.b64_json) {
          const out = await compressAfterJpeg(Buffer.from(d.b64_json, "base64"));
          return send(res, 200, { image: `data:${out.mime};base64,${out.b64}`, referencesUsed });
        }
        if (d?.url) return send(res, 200, { image: d.url, referencesUsed });
        return send(res, 502, { error: "The AI did not return a photo this time. Try again." });
      }
      console.error("after-image", r.status, JSON.stringify(j).slice(0, 300));
      if (!GEMINI_API_KEY) {
        return send(res, 502, { error: "Could not make the room photo. Try again in a minute." });
      }
    }

    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: b.image } }] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"] }
      })
    });
    const j = await r.json();
    if (!r.ok) {
      console.error("after", r.status, JSON.stringify(j).slice(0, 300));
      const paid = r.status === 429 || /quota|billing|not supported|permission/i.test(JSON.stringify(j));
      return send(res, 502, { error: paid ? "Room photos need image access on the Gemini key (billing on). The list and 3D still work." : "Could not make the room photo. Try again in a minute." });
    }
    const img = (j?.candidates?.[0]?.content?.parts || []).map(p => p.inlineData || p.inline_data).find(Boolean);
    if (!img?.data) return send(res, 502, { error: "The AI did not return a photo this time. Try again." });
    const out = await compressAfterJpeg(Buffer.from(img.data, "base64"));
    return send(res, 200, { image: `data:${out.mime};base64,${out.b64}` });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: "Could not make the room photo. Try again in a minute." });
  }
};
