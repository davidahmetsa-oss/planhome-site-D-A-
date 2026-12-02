// Vercel serverless function: POST /api/partner
// Store / installer / contact form. Sends the request to our inbox by Resend
// (reply-to = the sender) and a short "we got it" email back to the sender.
// Env: RESEND_API_KEY (required), RESEND_FROM (e.g. "PlanHome <noreply@planhome.co>"),
//      PARTNER_INBOX (required: the inbox that receives the requests).

const { overLimit, body: readBody, send } = require("./_lib");

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$/;
const TYPES = { store: "Store listing", installer: "Installer", contact: "Contact" };

const clean = (v, max = 300) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);
const esc = s => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function resend(payload) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.RESEND_FROM || "PlanHome <noreply@planhome.co>", ...payload })
  });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new Error(`Resend ${r.status}: ${d.message || ""}`);
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
  if (overLimit(req, "partner", 5, 10 * 60_000)) return send(res, 429, { error: "Too many sends. Please wait a few minutes." });

  const b = readBody(req) || {};
  if (b.website) return send(res, 200, { ok: true }); // honeypot: bots fill the hidden field

  const type = TYPES[b.type] ? b.type : "contact";
  const f = {
    name: clean(b.name, 120),
    business: clean(b.business, 160),
    email: clean(b.email, 200).toLowerCase(),
    phone: clean(b.phone, 60),
    country: clean(b.country, 80),
    city: clean(b.city, 80),
    link: clean(b.link, 300),
    services: (Array.isArray(b.services) ? b.services : []).map(s => clean(s, 60)).filter(Boolean).slice(0, 12),
    message: clean(b.message, 3000)
  };

  if (!f.name) return send(res, 400, { error: "Please enter your name." });
  if (!EMAIL_RE.test(f.email)) return send(res, 400, { error: "Please enter a valid email, like name@gmail.com." });
  if (type !== "contact" && !f.business) return send(res, 400, { error: type === "store" ? "Please enter your store name." : "Please enter your business or trade name." });
  if (type !== "contact" && (!f.country || !f.city)) return send(res, 400, { error: "Please enter your country and city." });
  if (type === "contact" && !f.message) return send(res, 400, { error: "Please write a message." });
  const inbox = process.env.PARTNER_INBOX;
  if (!process.env.RESEND_API_KEY || !inbox) return send(res, 503, { error: "Sending is not set up yet. Please try again later." });

  const rows = [
    ["Type", TYPES[type]], ["Name", f.name], [type === "store" ? "Store" : "Business", f.business],
    ["Email", f.email], ["Phone / WhatsApp", f.phone], ["Country", f.country], ["City", f.city],
    ["Website / Instagram", f.link], [type === "store" ? "Sells" : "Services", f.services.join(", ")],
    ["Message", f.message],
    ["Sent from", [req.headers["x-vercel-ip-city"] ? decodeURIComponent(req.headers["x-vercel-ip-city"]) : "", req.headers["x-vercel-ip-country"] || ""].filter(Boolean).join(", ")]
  ].filter(([, v]) => v);

  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#1C1C19">
<h2 style="margin:0 0 12px">New PlanHome ${esc(TYPES[type].toLowerCase())} request</h2>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) =>
    `<tr><td style="color:#5C5A52;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="white-space:pre-wrap">${esc(v)}</td></tr>`).join("")}</table>
<p style="color:#5C5A52;font-size:13px">Hit reply to answer ${esc(f.name)} directly.</p></div>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n");

  try {
    await resend({
      to: [inbox], reply_to: f.email,
      subject: `PlanHome ${TYPES[type]}: ${f.business || f.name}${f.city ? " (" + f.city + ")" : ""}`,
      html, text
    });
  } catch (e) {
    console.error("partner send failed:", e.message);
    return send(res, 502, { error: "Could not send right now. Please try again in a minute." });
  }

  // Confirmation to the sender. If this one fails, the request still reached us.
  const thanks = type === "store" ? "Thanks for your interest in listing your store on PlanHome."
    : type === "installer" ? "Thanks for your interest in joining PlanHome as an installer."
    : "Thanks for your message.";
  try {
    await resend({
      to: [f.email],
      subject: "We got your message - PlanHome",
      html: `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#1C1C19;line-height:1.5">
<p>Hi ${esc(f.name)},</p><p>${thanks} We read every request and will reply within a few working days.</p>
<p>The PlanHome team<br><a href="https://www.planhome.co" style="color:#3F4E33">planhome.co</a></p></div>`,
      text: `Hi ${f.name},\n\n${thanks} We read every request and will reply within a few working days.\n\nThe PlanHome team\nhttps://www.planhome.co`
    });
  } catch (e) {
    console.error("partner confirmation failed:", e.message);
  }

  return send(res, 200, { ok: true });
};
