// Vercel Routing Middleware: keeps the site behind a branded password login page.
// On Vercel set SITE_PASSWORD (and optionally AUTH_SECRET).
// To make the site public later: delete SITE_PASSWORD on Vercel and redeploy.

const PUBLIC_PATHS = new Set([
  "/login.html",
  "/login", // vercel.json cleanUrls redirects /login.html -> /login
  "/api/login",
  "/manifest.json",
  "/favicon.svg",
  "/logo.svg",
  "/robots.txt"
]);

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

async function signPassword(password, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(password));
  return Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default async function middleware(request) {
  const { pathname, search } = new URL(request.url);
  if (PUBLIC_PATHS.has(pathname)) return; // allow login page, login API, manifest, icons, and robots without a cookie

  const pass = process.env.SITE_PASSWORD;
  if (!pass) return; // no password set = public site

  const secret = process.env.AUTH_SECRET || process.env.SITE_AUTH_SECRET || "planhome-ph-auth-secret-v1";
  const token = getCookie(request.headers.get("cookie"), "ph_auth");
  if (token) {
    const expected = await signPassword(pass, secret);
    if (timingSafeEqualStr(token, expected)) return; // valid ph_auth cookie
  }

  const loginUrl = new URL("/login.html", request.url);
  if (pathname !== "/" || search) {
    loginUrl.searchParams.set("next", pathname + search);
  }
  return Response.redirect(loginUrl, 302);
}
