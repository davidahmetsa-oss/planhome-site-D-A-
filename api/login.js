// Vercel serverless function: POST /api/login
// Verifies SITE_PASSWORD (rate-limited to 5 tries/min per IP) and sets the signed ph_auth cookie for 30 days.

const crypto = require("crypto");
const { overLimit, body: readBody, send } = require("./_lib");

const THIRTY_DAYS = 30 * 24 * 60 * 60; // 2592000 seconds

function digestSha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest();
}

function signPassword(password, secret) {
  return crypto.createHmac("sha256", secret).update(password).digest("hex");
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });

  // Rate limit: 5 login tries per minute per IP
  if (overLimit(req, "login", 5, 60_000)) {
    return send(res, 429, { error: "Too many login attempts. Please wait a minute and try again." });
  }

  const pass = process.env.SITE_PASSWORD;
  if (!pass) {
    return send(res, 200, { ok: true });
  }

  const b = readBody(req);
  const submitted = typeof b.password === "string" ? b.password : "";
  if (!submitted) {
    return send(res, 400, { error: "Please enter the password." });
  }

  // Constant-time comparison via SHA-256 digests so password length is not leaked
  if (!crypto.timingSafeEqual(digestSha256(submitted), digestSha256(pass))) {
    return send(res, 401, { error: "Incorrect password. Please try again." });
  }

  const secret = process.env.AUTH_SECRET || process.env.SITE_AUTH_SECRET || "planhome-ph-auth-secret-v1";
  const token = signPassword(pass, secret);
  res.setHeader(
    "Set-Cookie",
    `ph_auth=${token}; Path=/; Max-Age=${THIRTY_DAYS}; HttpOnly; Secure; SameSite=Lax`
  );
  return send(res, 200, { ok: true });
};
