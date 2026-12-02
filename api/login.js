// Vercel serverless function: POST /api/login  { email }
// Anyone with a valid-looking email gets in (no password). The email is saved as a sign-up
// (Vercel Blob, random unlisted file name) and a signed ph_auth cookie is set for 180 days.

const crypto = require("crypto");
const { overLimit, body: readBody, send } = require("./_lib");

const MAX_AGE = 180 * 24 * 60 * 60;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$/;

async function saveSignup(email, req) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return;
  try {
    const { put } = require("@vercel/blob");
    const rec = {
      email,
      at: new Date().toISOString(),
      country: req.headers["x-vercel-ip-country"] || "",
      city: decodeURIComponent(req.headers["x-vercel-ip-city"] || ""),
      lang: String(req.headers["accept-language"] || "").slice(0, 40)
    };
    await put(`signups/${Date.now()}.json`, JSON.stringify(rec), {
      access: "public", addRandomSuffix: true, contentType: "application/json"
    });
  } catch (e) {
    console.error("signup save failed:", e && e.message);
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
  if (overLimit(req, "login", 8, 60_000)) {
    return send(res, 429, { error: "Too many tries. Please wait a minute." });
  }

  const b = readBody(req);
  if (b.website) return send(res, 200, { ok: true }); // honeypot: bots fill hidden field, get no cookie
  const email = String(b.email || "").trim().toLowerCase().slice(0, 200);
  if (!EMAIL_RE.test(email)) {
    return send(res, 400, { error: "Please enter a valid email, like name@gmail.com." });
  }

  await saveSignup(email, req);

  const secret = process.env.AUTH_SECRET || process.env.SITE_AUTH_SECRET || "planhome-ph-auth-secret-v1";
  const id = Buffer.from(email).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update("v2." + id).digest("hex");
  res.setHeader("Set-Cookie", `ph_auth=v2.${id}.${sig}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`);
  return send(res, 200, { ok: true });
};
