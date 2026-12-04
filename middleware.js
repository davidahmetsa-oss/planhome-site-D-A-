// Vercel Routing Middleware.
// Landing page is public. The app (app.html) and the paid APIs need the ph_auth cookie,
// which /api/auth gives after signing in (or verifying email / resetting password).
// To switch the gate off completely: set ACCESS_MODE=open on Vercel and redeploy.

const PUBLIC_PATHS = new Set([
  "/", "/index", "/index.html", "/404", "/404.html",
  "/login.html", "/login", "/api/auth",
  "/partner", "/partner.html", "/api/partner",
  "/privacy", "/privacy.html",
  "/styles.css", "/script.js", "/i18n.js", "/build3d.js",
  "/manifest.json", "/favicon.svg", "/logo.svg", "/robots.txt", "/sitemap.xml"
]);
const PUBLIC_PREFIXES = ["/images/"];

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

async function hmacHex(value, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(value));
  return Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, "0")).join("");
}

function sameStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default async function middleware(request) {
  if (process.env.ACCESS_MODE === "open") return;
  const { pathname, search } = new URL(request.url);
  if (PUBLIC_PATHS.has(pathname) || PUBLIC_PREFIXES.some(p => pathname.startsWith(p))) return;

  const secret = process.env.AUTH_SECRET || process.env.SITE_AUTH_SECRET || "planhome-ph-auth-secret-v1";
  // cookie format: v2.<base64url(email)>.<hmac>
  const token = getCookie(request.headers.get("cookie"), "ph_auth");
  const parts = token.split(".");
  if (parts.length === 3 && parts[0] === "v2" && parts[1]) {
    const expected = await hmacHex("v2." + parts[1], secret);
    if (sameStr(parts[2], expected)) return;
  }

  if (pathname.startsWith("/api/")) {
    return new Response(JSON.stringify({ error: "Please sign in with your email first." }), {
      status: 401, headers: { "content-type": "application/json" }
    });
  }
  const loginUrl = new URL("/login.html", request.url);
  loginUrl.searchParams.set("next", pathname + search);
  return Response.redirect(loginUrl, 302);
}
