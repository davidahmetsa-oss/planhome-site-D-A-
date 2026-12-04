// Vercel serverless function: /api/auth
// Sign up, Login, Email verification, Forgot password, Reset password, Session check, Logout.
//   ALLOWED_SIGNUP_EMAILS     (comma list; only these emails can sign up. Empty = sign up closed)
// Uses Resend (RESEND_API_KEY) for verification & password-reset emails.
//
// Env vars (Vercel -> Settings -> Environment Variables):
//   RESEND_API_KEY            (required for sending emails)
//   RESEND_FROM               (optional, default: "PlanHome <onboarding@resend.dev>")
//   AUTH_SECRET               (recommended: random secret for signing cookies & tokens)
//   SUPABASE_URL              (optional, primary user store via Supabase Auth Admin API)
//   SUPABASE_SERVICE_ROLE_KEY (optional, required when using Supabase)
//   SUPABASE_ANON_KEY         (optional, used for Supabase password sign-in)
//   BLOB_READ_WRITE_TOKEN     (optional, fallback user store via Vercel Blob)

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { overLimit, body: readBody, send } = require("./_lib");

let blobPut, blobList, blobDel;
try { ({ put: blobPut, list: blobList, del: blobDel } = require("@vercel/blob")); } catch {}

const MAX_AGE = 180 * 24 * 60 * 60;
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$/;
const LOCAL_STORE_PATH = path.join(os.tmpdir(), "planhome-local-auth.json");

function authSecret() {
  return process.env.AUTH_SECRET || process.env.SITE_AUTH_SECRET || "planhome-ph-auth-secret-v1";
}

function hmacHex(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

function hmacB64(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}

function sameStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function signToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = hmacB64(encoded, authSecret());
  return `${encoded}.${sig}`;
}

function verifyToken(token, expectedPurpose) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expectedSig = hmacB64(parts[0], authSecret());
  if (!sameStr(parts[1], expectedSig)) return null;
  try {
    const data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (!data || data.purpose !== expectedPurpose) return null;
    if (!Number.isFinite(data.exp) || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPasswordHash(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return sameStr(derived, expectedHash);
}

function getCookie(header, name) {
  if (!header) return "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      const val = part.slice(idx + 1).trim();
      try { return decodeURIComponent(val); } catch { return val; }
    }
  }
  return "";
}

function readAuthCookie(req) {
  const token = getCookie(req.headers.cookie, "ph_auth");
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v2" || !parts[1]) return null;
  const expected = hmacHex("v2." + parts[1], authSecret());
  if (!sameStr(parts[2], expected)) return null;
  try {
    const email = Buffer.from(parts[1], "base64url").toString("utf8");
    return EMAIL_RE.test(email) ? email : null;
  } catch {
    return null;
  }
}

function isHttps(req) {
  const xf = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  return xf === "https" || Boolean(req.socket?.encrypted);
}

function setAuthCookie(req, res, email) {
  const id = Buffer.from(email).toString("base64url");
  const sig = hmacHex("v2." + id, authSecret());
  const sec = isHttps(req) ? "; Secure" : "";
  res.setHeader("Set-Cookie", `ph_auth=v2.${id}.${sig}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; SameSite=Lax${sec}`);
}

function clearAuthCookie(req, res) {
  const sec = isHttps(req) ? "; Secure" : "";
  res.setHeader("Set-Cookie", `ph_auth=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${sec}`);
}

function getOrigin(req) {
  if (process.env.SITE_URL && /^https?:\/\//i.test(process.env.SITE_URL)) {
    return process.env.SITE_URL.replace(/\/+$/, "");
  }
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  if (/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host)) {
    const proto = isHttps(req) ? "https" : "http";
    return `${proto}://${host}`;
  }
  return "https://planhome.co";
}

function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  }[c]));
}

function stateVer(user) {
  const basis = String(user.updatedAt || user.passwordHash || user.id || "");
  return hmacB64(basis, authSecret()).slice(0, 16);
}

/* ---------- Resend email delivery ---------- */

async function sendResendEmail({ to, subject, html, text }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    const err = new Error("Email service not set up yet (missing RESEND_API_KEY).");
    err.statusCode = 500;
    throw err;
  }
  const from = process.env.RESEND_FROM || "PlanHome <onboarding@resend.dev>";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ from, to: [to], subject, html, text })
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error("Resend API error:", r.status, data);
    const err = new Error(data.message || `Could not send email (${r.status}).`);
    err.statusCode = r.status >= 400 && r.status < 500 ? 400 : 502;
    throw err;
  }
  return data;
}

function emailLayout({ preheader, heading, greeting, body, ctaLabel, ctaUrl, note }) {
  const safeUrl = escapeHtml(ctaUrl);
  const safeHeading = escapeHtml(heading);
  const safeGreeting = escapeHtml(greeting);
  const safeBody = escapeHtml(body);
  const safeCta = escapeHtml(ctaLabel);
  const safeNote = escapeHtml(note);
  const safePreheader = escapeHtml(preheader);

  return `<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F4F1EA;color:#1C1C19;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F4F1EA;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#FBF9F4;border:1px solid #E3DEC3;border-radius:14px;padding:32px 28px;">
        <tr><td>
          <div style="font-family:Georgia,serif;font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#1C1C19;margin-bottom:20px;">
            Plan<span style="font-style:italic;font-weight:400;color:#3F4E33;">Home</span>
          </div>
          <h1 style="margin:0 0 12px;font-family:Georgia,serif;font-weight:400;font-size:28px;line-height:1.15;color:#1C1C19;">${safeHeading}</h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#1C1C19;">${safeGreeting}</p>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.55;color:#5C5A52;">${safeBody}</p>
          <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
            <tr><td style="background:#1C1C19;border-radius:999px;">
              <a href="${safeUrl}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#FBF9F4;text-decoration:none;">${safeCta}</a>
            </td></tr>
          </table>
          <p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#5C5A52;">${safeNote}</p>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#7A776D;word-break:break-all;">Or copy this link:<br>${safeUrl}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

async function sendVerificationEmail(req, user) {
  const token = signToken({
    purpose: "verify",
    uid: user.id,
    email: user.email,
    exp: Date.now() + VERIFY_TTL_MS
  });
  const url = `${getOrigin(req)}/login.html?mode=verify&token=${encodeURIComponent(token)}`;
  const name = user.name || "";
  const greeting = name ? `Hi ${name},` : "Hi there,";
  const body = "Thanks for signing up for PlanHome. Confirm your email address to activate your account and start planning your room.";
  const note = "This link expires in 24 hours. If you didn't create a PlanHome account, you can ignore this email.";
  return sendResendEmail({
    to: user.email,
    subject: "Confirm your PlanHome account",
    html: emailLayout({
      preheader: "Confirm your email to open PlanHome.",
      heading: "Confirm your email.",
      greeting,
      body,
      ctaLabel: "Confirm email",
      ctaUrl: url,
      note
    }),
    text: `${greeting}\n\n${body}\n\nConfirm your email: ${url}\n\n${note}`
  });
}

async function sendResetEmail(req, user) {
  const token = signToken({
    purpose: "reset",
    uid: user.id,
    email: user.email,
    ver: stateVer(user),
    exp: Date.now() + RESET_TTL_MS
  });
  const url = `${getOrigin(req)}/login.html?mode=reset&token=${encodeURIComponent(token)}`;
  const name = user.name || "";
  const greeting = name ? `Hi ${name},` : "Hi there,";
  const body = "We received a request to reset your PlanHome password. Click the button below to choose a new password.";
  const note = "This link expires in 30 minutes and can only be used once. If you didn't ask for a reset, you can safely ignore this email.";
  return sendResendEmail({
    to: user.email,
    subject: "Reset your PlanHome password",
    html: emailLayout({
      preheader: "Reset your PlanHome password.",
      heading: "Reset your password.",
      greeting,
      body,
      ctaLabel: "Reset password",
      ctaUrl: url,
      note
    }),
    text: `${greeting}\n\n${body}\n\nReset your password: ${url}\n\n${note}`
  });
}

/* ---------- Storage adapters: Supabase (primary) / Vercel Blob / Local ---------- */

function hasSupabase() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function hasBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN && blobPut && blobList && blobDel);
}

function isLocalHost(req) {
  const host = String(req.headers.host || "").split(":")[0].toLowerCase();
  return !process.env.VERCEL && (host === "127.0.0.1" || host === "localhost");
}

function storageKind(req) {
  if (hasSupabase()) return "supabase";
  if (hasBlob()) return "blob";
  if (isLocalHost(req)) return "local";
  return null;
}

// --- Supabase Auth Admin API adapter ---
function supaHeaders() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json"
  };
}

function mapSupaUser(u) {
  if (!u || !u.id) return null;
  return {
    id: u.id,
    email: String(u.email || "").toLowerCase(),
    name: String(u.user_metadata?.name || ""),
    verified: Boolean(u.email_confirmed_at || u.confirmed_at),
    updatedAt: u.updated_at || u.created_at || ""
  };
}

async function sbFindByEmail(email) {
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/generate_link`, {
    method: "POST",
    headers: supaHeaders(),
    body: JSON.stringify({ type: "magiclink", email })
  });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  return mapSupaUser(j?.user || j);
}

async function sbFindById(id) {
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    headers: supaHeaders()
  });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  return mapSupaUser(j?.user || j);
}

async function sbCreateUser({ email, password, name }) {
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: supaHeaders(),
    body: JSON.stringify({
      email,
      password,
      email_confirm: false,
      user_metadata: { name }
    })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j.msg || j.message || j.error_description || "Could not create account.";
    const err = new Error(msg);
    err.statusCode = r.status;
    throw err;
  }
  return mapSupaUser(j.user || j);
}

async function sbUpdateUser(id, patch) {
  const body = {};
  if (patch.password !== undefined) body.password = patch.password;
  if (patch.verified !== undefined) body.email_confirm = Boolean(patch.verified);
  if (patch.name !== undefined) body.user_metadata = { name: patch.name };
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: supaHeaders(),
    body: JSON.stringify(body)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.msg || j.message || "Could not update account.");
  return mapSupaUser(j.user || j);
}

async function sbVerifyLogin(email, password) {
  const apiKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const code = j.error_code || j.error || "";
    const msg = j.msg || j.error_description || j.message || "";
    if (code === "email_not_confirmed" || /not confirmed/i.test(msg)) {
      const err = new Error("Please verify your email first. Check your inbox or request a new link.");
      err.code = "unverified";
      err.statusCode = 403;
      throw err;
    }
    const err = new Error("Wrong email or password.");
    err.statusCode = 401;
    throw err;
  }
  return {
    user: mapSupaUser(j.user),
    supabaseSession: { access_token: j.access_token, refresh_token: j.refresh_token }
  };
}

// --- Vercel Blob adapter (unguessable HMAC prefix, immutable versions on write) ---
function blobPrefix(email) {
  return `auth-users/${hmacHex(email, authSecret())}/`;
}

async function blobFindByEmail(email) {
  const prefix = blobPrefix(email);
  const res = await blobList({ prefix, limit: 10 });
  const blobs = (res.blobs || []).sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  if (!blobs.length) return null;
  const data = await fetch(blobs[0].downloadUrl || blobs[0].url, { cache: "no-store" }).then(r => r.json()).catch(() => null);
  return data ? { ...data, _blobUrls: blobs.map(b => b.url) } : null;
}

async function blobSaveUser(user) {
  const { _blobUrls, ...clean } = user;
  const prefix = blobPrefix(clean.email);
  await blobPut(`${prefix}${Date.now()}.json`, JSON.stringify(clean), {
    access: "public",
    addRandomSuffix: true,
    contentType: "application/json"
  });
  if (_blobUrls && _blobUrls.length) {
    await blobDel(_blobUrls).catch(() => {});
  }
  return clean;
}

// --- Local JSON file adapter (for local preview only) ---
function readLocalStore() {
  try {
    return JSON.parse(fs.readFileSync(LOCAL_STORE_PATH, "utf8"));
  } catch {
    return {};
  }
}

function writeLocalStore(store) {
  fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

function localFindByEmail(email) {
  const store = readLocalStore();
  return store[email] || null;
}

function localSaveUser(user) {
  const store = readLocalStore();
  store[user.email] = user;
  writeLocalStore(store);
  return user;
}

/* ---------- Unified store helpers ---------- */

async function findUser(kind, email) {
  if (kind === "supabase") return sbFindByEmail(email);
  if (kind === "blob") return blobFindByEmail(email);
  return localFindByEmail(email);
}

async function findUserForToken(kind, tokenData) {
  if (kind === "supabase") return sbFindById(tokenData.uid);
  return findUser(kind, tokenData.email);
}

async function createUnverifiedUser(kind, { email, password, name }) {
  if (kind === "supabase") return sbCreateUser({ email, password, name });
  const { salt, hash } = hashPassword(password);
  const now = new Date().toISOString();
  const user = {
    id: crypto.randomUUID(),
    email,
    name,
    salt,
    passwordHash: hash,
    verified: false,
    createdAt: now,
    updatedAt: now
  };
  return kind === "blob" ? blobSaveUser(user) : localSaveUser(user);
}

async function updateUserRecord(kind, existing, patch) {
  if (kind === "supabase") return sbUpdateUser(existing.id, patch);
  const next = { ...existing, updatedAt: new Date().toISOString() };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.verified !== undefined) next.verified = Boolean(patch.verified);
  if (patch.password !== undefined) {
    const { salt, hash } = hashPassword(patch.password);
    next.salt = salt;
    next.passwordHash = hash;
  }
  return kind === "blob" ? blobSaveUser(next) : localSaveUser(next);
}

async function verifyUserLogin(kind, email, password) {
  if (kind === "supabase") return sbVerifyLogin(email, password);
  const user = await findUser(kind, email);
  if (!user || !verifyPasswordHash(password, user.salt, user.passwordHash)) {
    const err = new Error("Wrong email or password.");
    err.statusCode = 401;
    throw err;
  }
  if (!user.verified) {
    const err = new Error("Please verify your email first. Check your inbox or request a new link.");
    err.code = "unverified";
    err.statusCode = 403;
    throw err;
  }
  return { user };
}

/* ---------- Handler ---------- */

module.exports = async function handler(req, res) {
  const kind = storageKind(req);

  if (req.method === "GET") {
    const email = readAuthCookie(req);
    if (!email) return send(res, 200, { authenticated: false, user: null });
    let name = "";
    if (kind) {
      try {
        const u = await findUser(kind, email);
        if (u?.name) name = u.name;
      } catch { /* cookie is already valid */ }
    }
    return send(res, 200, { authenticated: true, user: { email, name } });
  }

  if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST." });

  const b = readBody(req);
  const action = String(b.action || "login").trim().toLowerCase();

  if (action === "logout") {
    clearAuthCookie(req, res);
    return send(res, 200, { ok: true });
  }

  if (b.website) return send(res, 200, { ok: true }); // honeypot

  if (!kind) {
    return send(res, 500, {
      error: "Account storage is not configured on the server (set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY or BLOB_READ_WRITE_TOKEN)."
    });
  }

  if (action === "signup") {
    if (overLimit(req, "auth_signup", 6, 60_000)) {
      return send(res, 429, { error: "Too many sign-up tries. Please wait a minute." });
    }
    const email = String(b.email || "").trim().toLowerCase().slice(0, 200);
    const password = String(b.password || "");
    const name = String(b.name || "").trim().slice(0, 80);
    if (!EMAIL_RE.test(email)) return send(res, 400, { error: "Please enter a valid email, like name@gmail.com." });
    if (password.length < 8) return send(res, 400, { error: "Password needs at least 8 characters." });
    // Sign up is closed for now: only emails in ALLOWED_SIGNUP_EMAILS (comma list) can create an account.
    const allowed = new Set(String(process.env.ALLOWED_SIGNUP_EMAILS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean));
    if (!allowed.has(email)) return send(res, 403, { error: "Sign up is currently closed." });

    try {
      let user = await findUser(kind, email);
      if (user) {
        if (user.verified) {
          return send(res, 409, { error: "An account with this email already exists. Try logging in or resetting your password." });
        }
        user = await updateUserRecord(kind, user, { password, ...(name ? { name } : {}) });
      } else {
        user = await createUnverifiedUser(kind, { email, password, name });
      }
      await sendVerificationEmail(req, user);
      return send(res, 200, {
        ok: true,
        needsVerification: true,
        message: "We sent a confirmation link to your email. Click it to activate your account."
      });
    } catch (err) {
      return send(res, err.statusCode || 500, { error: err.message || "Could not create account." });
    }
  }

  if (action === "resend-verification") {
    if (overLimit(req, "auth_resend", 3, 60_000)) {
      return send(res, 429, { error: "Please wait a minute before requesting another email." });
    }
    const email = String(b.email || "").trim().toLowerCase().slice(0, 200);
    if (!EMAIL_RE.test(email)) return send(res, 400, { error: "Please enter a valid email." });
    try {
      const user = await findUser(kind, email);
      if (user && !user.verified) {
        await sendVerificationEmail(req, user);
      }
      return send(res, 200, {
        ok: true,
        message: "If that account is waiting for confirmation, a new verification link has been sent."
      });
    } catch (err) {
      return send(res, err.statusCode || 500, { error: err.message || "Could not send verification email." });
    }
  }

  if (action === "verify") {
    if (overLimit(req, "auth_verify", 15, 60_000)) {
      return send(res, 429, { error: "Too many tries. Please wait a minute." });
    }
    const tokenData = verifyToken(b.token, "verify");
    if (!tokenData) {
      return send(res, 400, { error: "This confirmation link is invalid or has expired. Please sign up again or request a new link." });
    }
    try {
      const user = await findUserForToken(kind, tokenData);
      if (!user || user.email !== tokenData.email) {
        return send(res, 404, { error: "Account not found. Please sign up again." });
      }
      if (!user.verified) {
        await updateUserRecord(kind, user, { verified: true });
      }
      setAuthCookie(req, res, user.email);
      return send(res, 200, { ok: true, user: { email: user.email, name: user.name || "" } });
    } catch (err) {
      return send(res, 500, { error: err.message || "Could not verify your email." });
    }
  }

  if (action === "login") {
    if (overLimit(req, "auth_login", 10, 60_000)) {
      return send(res, 429, { error: "Too many login tries. Please wait a minute." });
    }
    const email = String(b.email || "").trim().toLowerCase().slice(0, 200);
    const password = String(b.password || "");
    if (!EMAIL_RE.test(email)) return send(res, 400, { error: "Please enter a valid email, like name@gmail.com." });
    if (!password) return send(res, 400, { error: "Please enter your password." });

    try {
      const result = await verifyUserLogin(kind, email, password);
      setAuthCookie(req, res, result.user.email);
      return send(res, 200, {
        ok: true,
        user: { email: result.user.email, name: result.user.name || "" },
        ...(result.supabaseSession ? { supabaseSession: result.supabaseSession } : {})
      });
    } catch (err) {
      return send(res, err.statusCode || 401, {
        error: err.message || "Wrong email or password.",
        ...(err.code ? { code: err.code } : {})
      });
    }
  }

  if (action === "forgot") {
    if (overLimit(req, "auth_forgot", 5, 60_000)) {
      return send(res, 429, { error: "Too many requests. Please wait a minute." });
    }
    const email = String(b.email || "").trim().toLowerCase().slice(0, 200);
    if (!EMAIL_RE.test(email)) return send(res, 400, { error: "Please enter a valid email, like name@gmail.com." });

    try {
      const user = await findUser(kind, email);
      if (user) {
        await sendResetEmail(req, user);
      }
      return send(res, 200, {
        ok: true,
        message: "If an account exists for that email, we sent a password reset link."
      });
    } catch (err) {
      return send(res, err.statusCode || 500, { error: err.message || "Could not send reset email." });
    }
  }

  if (action === "reset") {
    if (overLimit(req, "auth_reset", 8, 60_000)) {
      return send(res, 429, { error: "Too many tries. Please wait a minute." });
    }
    const password = String(b.password || "");
    if (password.length < 8) return send(res, 400, { error: "Password needs at least 8 characters." });

    const tokenData = verifyToken(b.token, "reset");
    if (!tokenData) {
      return send(res, 400, { error: "This reset link is invalid or has expired. Please request a new one." });
    }
    try {
      const user = await findUserForToken(kind, tokenData);
      if (!user || user.email !== tokenData.email) {
        return send(res, 400, { error: "This reset link is invalid or has expired." });
      }
      if (!sameStr(String(tokenData.ver || ""), stateVer(user))) {
        return send(res, 400, { error: "This reset link has already been used. Please request a new one." });
      }
      const updated = await updateUserRecord(kind, user, { password, verified: true });
      setAuthCookie(req, res, updated.email);
      return send(res, 200, {
        ok: true,
        user: { email: updated.email, name: updated.name || "" },
        message: "Your password has been updated."
      });
    } catch (err) {
      return send(res, 500, { error: err.message || "Could not reset password." });
    }
  }

  return send(res, 400, { error: "Unknown auth action." });
};
