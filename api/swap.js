// Vercel serverless function: POST /api/swap
// Two other choices for one item in a plan, same job, about the same price.
// Body: { item:{name,category,price,placement}, others:[names], country, city, currency, style, room, budgetLeft }
// Env: GEMINI_API_KEY (required), GEMINI_MODEL (optional), DAILY_SWAP_LIMIT (optional, default 40)

const { country: makeCountry, validCode, validCurrency, validKinds, KIND_WORDS, knownStores, buildItem, cleanItem, geminiJson, overLimit, str, body: readBody, cleanCity, send } = require("./_lib");

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const LIMIT = Number(process.env.DAILY_SWAP_LIMIT ?? 0);

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
  const { GEMINI_API_KEY, OPENAI_API_KEY } = process.env;
  if (!GEMINI_API_KEY && !OPENAI_API_KEY) return send(res, 500, { error: "Server not set up yet (add OPENAI_API_KEY or GEMINI_API_KEY on Vercel)." });
  if (overLimit(req, "swap", LIMIT)) return send(res, 429, { error: `You've used today's ${LIMIT} swaps. Come back tomorrow.` });

  const b = readBody(req);
  const cc = validCode(b.country);
  const country = makeCountry(cc, str(b.countryName, 50).replace(/[^\p{L} .'-]/gu, ""));
  const city = cleanCity(b.city);
  const currency = validCurrency(b.currency);
  const lang = String(b.lang || "en").toLowerCase();
  const LANG_NAMES = { az: "Azerbaijani (Azərbaycan dili)", tr: "Turkish (Türkçe)", ru: "Russian (Русский)", de: "German (Deutsch)", fr: "French (Français)", es: "Spanish (Español)" };
  const langName = LANG_NAMES[lang] || "English";
  const kinds = validKinds(b.buyFrom);
  const item = cleanItem(b.item);
  if (!item.name || !city) return send(res, 400, { error: "Missing item or city." });
  const others = (Array.isArray(b.others) ? b.others : []).map(x => str(x, 80)).filter(Boolean).slice(0, 8);
  const left = Number(b.budgetLeft);
  const maxPrice = Math.round((item.price + (Number.isFinite(left) ? left : 0)) * 1000) / 1000;
  if (maxPrice <= 0) return send(res, 400, { error: "No budget remains for a replacement." });
  const known = knownStores(country, kinds).map(s => `${s.name} (${s.sells})`).join("; ");

  const prompt = `You are the PlanHome interior stylist. A user in ${city}, ${country.name} has this ${str(b.room, 30) || "room"} plan in a "${str(b.style, 40)}" style.
They want to SWAP this item: "${item.name}" (${item.category}), ${item.price} ${currency}, goes: ${item.placement || "same place"}.
Other items in the plan: ${others.join("; ") || "none"}.
Give 2 genuinely different alternatives that do the same job in the same place and still match the other items.
- Do NOT repeat the original item with a minor price tweak — each option must have a clearly different silhouette, material, or design style (one budget-friendly, one distinct look). Each must cost at most ${maxPrice} ${currency}.
- All human-readable text (name, category, why, placement) MUST be written in ${langName}.
- Realistic prices for ${country.name}, in ${currency}, plain numbers. Generic descriptions, no brand names.
- "shops": 2 places in ${country.name} that sell it, only of these kinds: ${kinds.map(k => KIND_WORDS[k]).join(", ")}. Prefer these, written exactly: ${known || "none listed"}.
Return ONLY JSON: {"options":[{"name":"","category":"","why":"1 sentence, say how it differs","placement":"","price":0,"search":"short shop search words","shops":["",""]}]}`;

  try {
    const parts = [{ text: prompt }];
    const j = (await geminiJson(GEMINI_API_KEY, MODEL, parts, false)) || {};
    const options = (Array.isArray(j.options) ? j.options : []).slice(0, 2).map(cleanItem).filter(o => o.name && o.price > 0 && o.price <= maxPrice)
      .map(o => buildItem({ ...o, placement: o.placement || item.placement }, country, city));
    if (!options.length) return send(res, 502, { error: "No other choices this time. Try again." });
    return send(res, 200, { options });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: "The stylist is busy. Try again in a minute." });
  }
};
