// Vercel serverless function: POST /api/ask
// Follow-up styling question about a plan the user already has.
// Body: { question, plan: {summary, items:[{name, price, placement}]}, city, country, currency, budgetMax, style, room }
// Env: GEMINI_API_KEY (required), GEMINI_MODEL (optional), DAILY_ASK_LIMIT (optional, default 30)

const { openaiChat } = require("./_lib");

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const LIMIT = Number(process.env.DAILY_ASK_LIMIT ?? 0);
const HITS = new Map();
const CURRENCIES = ["AZN", "TRY", "GEL", "KZT", "AED", "GBP", "EUR", "USD"];

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
  const { GEMINI_API_KEY, OPENAI_API_KEY } = process.env;
  if (!GEMINI_API_KEY && !OPENAI_API_KEY) return send(res, 500, { error: "Server not set up yet (add OPENAI_API_KEY or GEMINI_API_KEY on Vercel)." });

  // simple per-IP limit (per server instance)
  if (LIMIT > 0) {
    const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "x";
    const now = Date.now(), hits = (HITS.get(ip) || []).filter(t => now - t < 864e5);
    if (hits.length >= LIMIT) return send(res, 429, { error: `You've asked ${LIMIT} questions today. Come back tomorrow.` });
    hits.push(now); HITS.set(ip, hits);
  }

  const b = typeof req.body === "string" ? safeJson(req.body) || {} : req.body || {};
  const question = str(b.question, 300);
  if (question.length < 3) return send(res, 400, { error: "Type a question first." });
  const city = str(b.city, 60).replace(/[^\p{L}\p{N} .,'-]/gu, "");
  const country = str(b.country, 40);
  const currency = CURRENCIES.includes(b.currency) ? b.currency : "USD";
  const lang = String(b.lang || "en").toLowerCase();
  const LANG_NAMES = { az: "Azerbaijani (Azərbaycan dili)", tr: "Turkish (Türkçe)", ru: "Russian (Русский)", de: "German (Deutsch)", fr: "French (Français)", es: "Spanish (Español)" };
  const langName = LANG_NAMES[lang] || "English";
  const items = (Array.isArray(b.plan?.items) ? b.plan.items : []).slice(0, 8)
    .map(i => `- ${str(i.name, 80)} (${Math.round(Number(i.price) || 0)} ${currency})${i.placement ? `, goes: ${str(i.placement, 100)}` : ""}`).join("\n");

  const prompt = `You are the PlanHome interior stylist. The user already got this plan for their ${str(b.room, 30) || "room"} in ${city}, ${country}.
Style: ${str(b.style, 40) || "not set"}. Budget up to ${Number(b.budgetMax) || 0} ${currency}.
Plan summary: ${str(b.plan?.summary, 400)}
Items:
${items || "- none"}

User question: "${question}"

Answer in plain, friendly ${langName}, max 110 words. Be specific (sizes, materials, colors, a realistic local price in ${currency}).
If you suggest a cheaper or different item, say which item in the plan it replaces. No brand names unless asked. No markdown headers.`;

  try {
    if (OPENAI_API_KEY) {
      const answer = String(await openaiChat([{ text: prompt }], { temperature: 0.7, maxTokens: 400 })).trim().slice(0, 1200);
      if (!answer) return send(res, 502, { error: "No answer this time. Try asking another way." });
      return send(res, 200, { answer });
    }
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7, maxOutputTokens: 400 } })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`Gemini ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
    const answer = (j?.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim().slice(0, 1200);
    if (!answer) return send(res, 502, { error: "No answer this time. Try asking another way." });
    return send(res, 200, { answer });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: "The stylist is busy. Try again in a minute." });
  }
};

function str(v, n) { return typeof v === "string" ? v.trim().slice(0, n) : ""; }
function safeJson(t) { try { return JSON.parse(t); } catch { return null; } }
function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}
