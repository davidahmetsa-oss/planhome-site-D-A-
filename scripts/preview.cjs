const { readFile } = require("node:fs/promises");
const { createServer } = require("node:http");
const { extname, join } = require("node:path");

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

const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://127.0.0.1").pathname.slice(1);
  const name = path || "index.html";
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
  console.log(`PlanHome demo at http://127.0.0.1:${server.address().port}/app.html#demo`);
});
server.listen(5173, "127.0.0.1");
