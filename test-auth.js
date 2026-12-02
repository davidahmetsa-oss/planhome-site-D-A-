const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const LOCAL_STORE = path.join(os.tmpdir(), "planhome-local-auth.json");
const authHandler = require("./api/auth");
const loginHandler = require("./api/login");

function mockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    body: "",
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    end(chunk = "") { res.body = String(chunk); }
  };
  return {
    res,
    json() { return JSON.parse(res.body || "{}"); },
    cookie() {
      const sc = headers["set-cookie"] || "";
      const m = sc.match(/ph_auth=([^;]*)/);
      return m ? `ph_auth=${m[1]}` : "";
    }
  };
}

function mockReq({ method = "POST", body = {}, cookie = "", host = "127.0.0.1:5173", ip = "10.0.0.1" } = {}) {
  return {
    method,
    headers: {
      host,
      cookie,
      "x-forwarded-for": ip
    },
    socket: { encrypted: false },
    body
  };
}

test("full auth flow: signup, verify, login, forgot, reset (single-use), logout", async () => {
  try { fs.unlinkSync(LOCAL_STORE); } catch {}
  const prevKey = process.env.RESEND_API_KEY;
  const prevSupaUrl = process.env.SUPABASE_URL;
  const prevSupaSvc = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevBlob = process.env.BLOB_READ_WRITE_TOKEN;
  const prevFetch = global.fetch;

  process.env.RESEND_API_KEY = "re_test_mock_key";
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.BLOB_READ_WRITE_TOKEN;

  const sentEmails = [];
  global.fetch = async (url, opts = {}) => {
    if (String(url) === "https://api.resend.com/emails") {
      const payload = JSON.parse(opts.body);
      sentEmails.push(payload);
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: "email_" + sentEmails.length })
      };
    }
    throw new Error("Unexpected fetch in test: " + url);
  };

  try {
    // 1. Signup
    const r1 = mockRes();
    await authHandler(mockReq({
      body: { action: "signup", name: "Leyla", email: "leyla@example.com", password: "Password123!" },
      ip: "10.0.0.10"
    }), r1.res);
    assert.equal(r1.res.statusCode, 200);
    assert.equal(r1.json().needsVerification, true);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to[0], "leyla@example.com");

    const verifyMatch = sentEmails[0].text.match(/mode=verify&token=([^\s]+)/);
    assert.ok(verifyMatch, "Verification URL should include mode=verify&token=");
    const verifyToken = decodeURIComponent(verifyMatch[1]);

    // 2. Login before verification fails with 403 unverified
    const r2 = mockRes();
    await authHandler(mockReq({
      body: { action: "login", email: "leyla@example.com", password: "Password123!" },
      ip: "10.0.0.11"
    }), r2.res);
    assert.equal(r2.res.statusCode, 403);
    assert.equal(r2.json().code, "unverified");

    // 3. Verify email sets cookie
    const r3 = mockRes();
    await authHandler(mockReq({
      body: { action: "verify", token: verifyToken },
      ip: "10.0.0.12"
    }), r3.res);
    assert.equal(r3.res.statusCode, 200);
    assert.equal(r3.json().user.email, "leyla@example.com");
    const cookie1 = r3.cookie();
    assert.ok(cookie1.startsWith("ph_auth=v2."));

    // 4. GET /api/auth confirms session
    const r4 = mockRes();
    await authHandler(mockReq({ method: "GET", cookie: cookie1, ip: "10.0.0.13" }), r4.res);
    assert.equal(r4.res.statusCode, 200);
    assert.equal(r4.json().authenticated, true);
    assert.equal(r4.json().user.name, "Leyla");

    // 5. Wrong password fails, right password succeeds
    const r5a = mockRes();
    await authHandler(mockReq({
      body: { action: "login", email: "leyla@example.com", password: "WrongPassword1!" },
      ip: "10.0.0.14"
    }), r5a.res);
    assert.equal(r5a.res.statusCode, 401);

    const r5b = mockRes();
    await loginHandler(mockReq({
      body: { email: "leyla@example.com", password: "Password123!" },
      ip: "10.0.0.15"
    }), r5b.res);
    assert.equal(r5b.res.statusCode, 200);
    assert.ok(r5b.cookie().startsWith("ph_auth=v2."));

    // Passwordless legacy payload on /api/login must be rejected
    const r5c = mockRes();
    await loginHandler(mockReq({
      body: { email: "leyla@example.com" },
      ip: "10.0.0.16"
    }), r5c.res);
    assert.equal(r5c.res.statusCode, 400);

    // 6. Forgot password sends reset email for existing user, ignores unknown email safely
    const r6a = mockRes();
    await authHandler(mockReq({
      body: { action: "forgot", email: "nobody@example.com" },
      ip: "10.0.0.17"
    }), r6a.res);
    assert.equal(r6a.res.statusCode, 200);
    assert.equal(sentEmails.length, 1);

    const r6b = mockRes();
    await authHandler(mockReq({
      body: { action: "forgot", email: "leyla@example.com" },
      ip: "10.0.0.18"
    }), r6b.res);
    assert.equal(r6b.res.statusCode, 200);
    assert.equal(sentEmails.length, 2);

    const resetMatch = sentEmails[1].text.match(/mode=reset&token=([^\s]+)/);
    assert.ok(resetMatch, "Reset URL should include mode=reset&token=");
    const resetToken = decodeURIComponent(resetMatch[1]);

    // 7. Reset password works once, rejects reuse, old password fails, new password works
    const r7a = mockRes();
    await authHandler(mockReq({
      body: { action: "reset", token: resetToken, password: "NewPassword456!" },
      ip: "10.0.0.19"
    }), r7a.res);
    assert.equal(r7a.res.statusCode, 200);
    assert.ok(r7a.cookie().startsWith("ph_auth=v2."));

    const r7b = mockRes();
    await authHandler(mockReq({
      body: { action: "reset", token: resetToken, password: "AnotherPass789!" },
      ip: "10.0.0.20"
    }), r7b.res);
    assert.equal(r7b.res.statusCode, 400);

    const r7c = mockRes();
    await authHandler(mockReq({
      body: { action: "login", email: "leyla@example.com", password: "Password123!" },
      ip: "10.0.0.21"
    }), r7c.res);
    assert.equal(r7c.res.statusCode, 401);

    const r7d = mockRes();
    await authHandler(mockReq({
      body: { action: "login", email: "leyla@example.com", password: "NewPassword456!" },
      ip: "10.0.0.22"
    }), r7d.res);
    assert.equal(r7d.res.statusCode, 200);

    // 8. Logout clears cookie
    const r8 = mockRes();
    await authHandler(mockReq({ body: { action: "logout" }, ip: "10.0.0.23" }), r8.res);
    assert.equal(r8.res.statusCode, 200);
    assert.match(r8.res.getHeader("set-cookie"), /Max-Age=0/);
  } finally {
    global.fetch = prevFetch;
    if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey; else delete process.env.RESEND_API_KEY;
    if (prevSupaUrl !== undefined) process.env.SUPABASE_URL = prevSupaUrl;
    if (prevSupaSvc !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupaSvc;
    if (prevBlob !== undefined) process.env.BLOB_READ_WRITE_TOKEN = prevBlob;
    try { fs.unlinkSync(LOCAL_STORE); } catch {}
  }
});
