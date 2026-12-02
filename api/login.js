// Backwards-compatible alias for POST /api/login -> delegates to /api/auth login handler.
const authHandler = require("./auth");
const { body: readBody, send } = require("./_lib");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
  const b = readBody(req);
  req.body = { ...b, action: b.action || "login" };
  return authHandler(req, res);
};
