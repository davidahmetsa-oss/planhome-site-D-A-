// Vercel Routing Middleware: keeps the whole site private behind a password.
// On Vercel set SITE_PASSWORD (and optionally SITE_USER, default "planhome").
// To make the site public later: delete SITE_PASSWORD on Vercel and redeploy.

const PUBLIC_PATHS = new Set(["/manifest.json", "/favicon.svg", "/logo.svg", "/robots.txt"]);

export default function middleware(request) {
  const { pathname } = new URL(request.url);
  if (PUBLIC_PATHS.has(pathname)) return; // allow manifest, icons and robots without a password

  const pass = process.env.SITE_PASSWORD;
  if (!pass) return; // no password set = public site
  const user = process.env.SITE_USER || "planhome";

  const [scheme, encoded] = (request.headers.get("authorization") || "").split(" ");
  if (scheme === "Basic" && encoded) {
    let decoded = "";
    try { decoded = atob(encoded); } catch { /* bad header */ }
    const i = decoded.indexOf(":");
    if (i > 0 && decoded.slice(0, i) === user && decoded.slice(i + 1) === pass) return; // let them in
  }

  return new Response("PlanHome is private for now. Ask the team for the password.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="PlanHome preview", charset="UTF-8"', "Cache-Control": "no-store" }
  });
}
