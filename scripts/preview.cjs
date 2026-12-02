const { readFileSync, existsSync } = require("node:fs");
const { readFile } = require("node:fs/promises");
const { createServer } = require("node:http");
const { extname, join } = require("node:path");

// Load .env / .env.local for local testing if present
for (const envFile of [".env", ".env.local"]) {
  const full = join(__dirname, "..", envFile);
  if (!existsSync(full)) continue;
  for (const line of readFileSync(full, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const val = m[2].replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}

const authHandler = require("../api/auth");
const loginHandler = require("../api/login");

const files = new Set([
  "index.html", "app.html", "login.html", "404.html",
  "app.css", "styles.css", "app.js", "build3d.js", "config.js", "countries.js",
  "i18n.js", "room3d.js", "script.js", "favicon.svg", "logo.svg",
  "manifest.json", "robots.txt", "sitemap.xml"
]);
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp"
};

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", c => {
      size += c.length;
      if (size > 1_000_000) return reject(new Error("Payload too large"));
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const path = url.pathname.slice(1);

  if (path === "api/auth" || path === "api/login") {
    try {
      if (req.method === "POST") req.body = await readRawBody(req);
      return await (path === "api/auth" ? authHandler : loginHandler)(req, res);
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: err.message || "Server error" }));
    }
  }

  const name = path === "login" ? "login.html" : (path || "index.html");
  const image = /^images\/[a-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(name);
  if (!files.has(name) && !image) return res.writeHead(404).end();
  if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();

  try {
    const body = await readFile(join(__dirname, "..", name));
    res.writeHead(200, {
      "Content-Type": contentTypes[extname(name).toLowerCase()],
      "X-Content-Type-Options": "nosniff"
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch (error) {
    res.writeHead(error.code === "ENOENT" ? 404 : 500).end();
  }
});

server.once("error", error => {
  if (error.code !== "EADDRINUSE") throw error;
  server.listen(0, "127.0.0.1");
});
server.once("listening", () => {
  const port = server.address().port;
  console.log(`PlanHome demo at http://127.0.0.1:${port}/app.html#demo`);
  console.log(`PlanHome auth at http://127.0.0.1:${port}/login.html`);
});
server.listen(5173, "127.0.0.1");
