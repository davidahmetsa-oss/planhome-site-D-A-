// Vercel serverless function: POST /api/scan
// Keeps the Gemini key on the server. Guests can scan (limited per IP); logged-in users get their scans saved.
// Env vars (Vercel -> Project -> Settings -> Environment Variables):
//   GEMINI_API_KEY            (required)  from https://aistudio.google.com/apikey
//   SUPABASE_URL              (optional)  same as in config.js
//   SUPABASE_ANON_KEY         (optional)  same as in config.js
//   SUPABASE_SERVICE_ROLE_KEY (optional)  saves scans + daily limit
//   GEMINI_MODEL              (optional)  default below
//   DAILY_SCAN_LIMIT          (optional)  default 10
//   UNSPLASH_ACCESS_KEY       (optional)  fallback photo when real product search fails

const { country: makeCountry, validCode, validCurrency, validKinds, KIND_WORDS, knownStores, maps, directory, buildItem, cleanItem, geminiJson, searchRealProduct, overLimit, str, body: readBody, cleanCity, send } = require("./_lib");

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const LIMIT = Number(process.env.DAILY_SCAN_LIMIT ?? 0);
const ROOMS = ["Living room", "Bedroom", "Kitchen", "Dining room", "Home office", "Kids room", "Bathroom", "Hallway", "Balcony"];

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });

  const { GEMINI_API_KEY, OPENAI_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!GEMINI_API_KEY && !OPENAI_API_KEY) {
    return send(res, 500, { error: "Server not set up yet (add OPENAI_API_KEY or GEMINI_API_KEY on Vercel)." });
  }

  // 1. Who is this? Logged in (token) or guest (no token, limited per IP).
  let user = { id: null };
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (token && SUPABASE_URL && SUPABASE_ANON_KEY) {
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` }
    });
    if (!userRes.ok) return send(res, 401, { error: "Your login expired. Please log in again." });
    user = await userRes.json();
  } else if (overLimit(req, "scan", LIMIT)) {
    return send(res, 429, { error: `You've used today's ${LIMIT} free scans. Come back tomorrow.` });
  }

  // 2. Check input
  const b = readBody(req);
  const room = ROOMS.includes(b.room) ? b.room : "Living room";
  const cc = validCode(b.country);
  const country = makeCountry(cc, str(b.countryName, 50).replace(/[^\p{L} .'-]/gu, ""));
  const city = cleanCity(b.city);
  if (!city) return send(res, 400, { error: "Type your city so we can find shops and installers near you." });
  const currency = validCurrency(b.currency);
  const kinds = validKinds(b.buyFrom);
  const style = String(b.style || "Warm minimal").slice(0, 40);
  const notes = String(b.notes || "").slice(0, 200);
  const keep = String(b.keep || "").slice(0, 200);
  const budgetMin = Math.max(0, Number(b.budgetMin) || 0);
  const budgetMax = Math.max(0, Number(b.budgetMax) || 0);
  const lang = String(b.lang || "en").toLowerCase();
  const LANG_NAMES = { az: "Azerbaijani (Azərbaycan dili)", tr: "Turkish (Türkçe)", ru: "Russian (Русский)", de: "German (Deutsch)", fr: "French (Français)", es: "Spanish (Español)" };
  const langName = LANG_NAMES[lang] || "English";
  const mime = ["image/jpeg", "image/png", "image/webp"].includes(b.mime) ? b.mime : "image/jpeg";
  if (!b.image || typeof b.image !== "string") return send(res, 400, { error: "No photo received." });
  const image2 = typeof b.image2 === "string" && b.image2.length > 100 ? b.image2 : null;
  if (b.image.length + (image2?.length || 0) > 4_000_000) return send(res, 413, { error: "Photos too large. Try smaller ones." });
  const rw = Number(b.roomW), rl = Number(b.roomL);
  const size = rw >= 1 && rw <= 30 && rl >= 1 && rl <= 30 ? `${rw} m × ${rl} m` : "";
  if (!budgetMax || budgetMax < budgetMin || !Number.isSafeInteger(Math.round(budgetMax * 1000))
      || Math.round(budgetMax * 1000) / 1000 !== budgetMax || Math.round(budgetMin * 1000) / 1000 !== budgetMin) {
    return send(res, 400, { error: "Check your budget." });
  }

  // 3. Daily limit for logged-in users (only if service key is set)
  const admin = SUPABASE_SERVICE_ROLE_KEY && user.id
    ? { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` }
    : null;
  if (admin) {
    const since = new Date(Date.now() - 864e5).toISOString();
    const r = await fetch(
      `${SUPABASE_URL}/rest/v1/scans?select=id&user_id=eq.${user.id}&created_at=gte.${since}`,
      { headers: { ...admin, Prefer: "count=exact", Range: "0-0" } }
    );
    const count = Number((r.headers.get("content-range") || "").split("/")[1] || 0);
    if (LIMIT > 0 && count >= LIMIT) return send(res, 429, { error: `You've used today's ${LIMIT} free scans. Come back tomorrow.` });
  }

  // 4. Phase 1: LOOK + THINK — Gemini analyzes the room and returns item briefs
  const known = knownStores(country, kinds).map(s => `${s.name} (${s.sells})`).join("; ");
  const thinkPrompt = `You are an interior stylist for PlanHome. Look at this photo of a ${room.toLowerCase()}.
The user lives in ${city}, ${country.name}. They want a "${style}" style and a total budget between ${budgetMin} and ${budgetMax} ${currency}.
User notes: "${notes || "none"}".
Things the user wants to KEEP (do not suggest replacing these): "${keep || "nothing specified"}".
${image2 ? "A SECOND photo shows the other side of the same room. Use both to see doors, windows, radiators and walkways. Never block a door, window or radiator.\n" : ""}${size ? `The room measures ${size}. Use it to size every item and check walkways (keep at least 60 cm to walk past).\n` : "Estimate the room size from the photo.\n"}First decide what kind of room the PHOTO really shows. If the photo clearly shows a different room than "${room}" (for example a bed in a "living room"), plan for the room in the photo and say so in the summary.
Suggest 4 to 7 things to BUY for this room that fit what is already there (size, light, colors, empty spots).
The items must suit that room type: a bedroom gets things like a bed or headboard, nightstands, wardrobe or dresser, bedside lamps, curtains, rug; a home office gets a desk, chair, shelves and task light; a kitchen gets storage, stools, lighting and small decor. Never suggest a sofa for a bedroom unless the user asks.
The user wants to buy from: ${kinds.map(k => KIND_WORDS[k]).join(", ")}. Only suggest places of these kinds.
Shops and markets we know operate in ${country.name}: ${known || "none listed"}.
Rules:
- The sum of all maxPrice values MUST be between ${budgetMin} and ${budgetMax} ${currency}.
- All human-readable text (summary, why, placement, installer.why, palette colors) MUST be written in ${langName}.
- Use generic product descriptions for searchQuery (e.g. "oak 3-shelf bookcase 80cm wide"), never brand names.
- "placement" says exactly where in THIS photo it goes.
- maxWidthCm and maxDepthCm describe the estimated space at that placement, after clearance for doors and walkways. Use 0 if there is too little evidence to estimate a dimension or it does not apply.
- If the photo is not a room, return items: [] and explain in summary.
Return ONLY JSON (no markdown):
{"summary": "2 short sentences about the room and the plan",
 "items": [{"slot": "e.g. sofa / coffeeTable / rug / pendant / shelf / plant / art / storage / bed / desk / chair / dining / mirror / curtains / cushions", "category": "", "maxWidthCm": 0, "maxDepthCm": 0, "colors": [], "materials": [], "maxPrice": 0, "searchQuery": "short shop search words", "placement": "", "why": "1 sentence"}],
 "installer": {"type": "e.g. Furniture assembler / Handyman / Electrician / None", "why": "1 sentence, include a rough local price for the job in ${currency}"},
 "palette": [{"name": "descriptive paint color name", "hex": "#RRGGBB", "use": "e.g. Main walls / Accent wall behind sofa / Ceiling and trim"}]}
"palette": 2 or 3 wall paint colors that fit the plan and the light in the photo.`;

  const parts = [{ text: thinkPrompt }, { inline_data: { mime_type: mime, data: b.image } }];
  if (image2) parts.push({ inline_data: { mime_type: "image/jpeg", data: image2 } });
  let plan;
  try {
    plan = clean(await geminiJson(GEMINI_API_KEY, MODEL, parts, true).catch(e => { console.error("grounded failed", e.message); return null; }));
    if (!plan) plan = clean(await geminiJson(GEMINI_API_KEY, MODEL, parts, false));
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: "The room AI is busy or misconfigured. Try again in a minute." });
  }
  if (!plan) return send(res, 502, { error: "The AI answer was not readable. Please try again." });

  // 5. Phase 2: SEARCH — find real products for each item in parallel (max 7 items, 20s timeout each)
  globalThis.__phSearchLog = [];
  const itemsToSearch = plan.items.slice(0, 7);
  const searchResults = await Promise.allSettled(
    itemsToSearch.map(it =>
      searchRealProduct(
        GEMINI_API_KEY, MODEL,
        it.searchQuery || it.slot,
        country.name, city, kinds,
        Math.min(it.maxPrice || budgetMax, budgetMax),
        it.maxWidthCm || 0,
        it.maxDepthCm || 0,
        28000,
        { currency, shops: known }
      )
    )
  );

  // Choose across the whole plan so early picks cannot exhaust the later items' budget.
  const candidatesByItem = searchResults.map(r => r.status === "fulfilled" ? r.value : []);
  const choices = candidatesByItem.map((candidates, i) => candidates.length
    ? candidates.map(product => ({ price: product.price, product }))
    : [{ price: itemsToSearch[i].maxPrice, product: null }].filter(option => option.price > 0));
  const selection = fitBudget(choices, budgetMin, budgetMax);
  const finalItems = itemsToSearch.flatMap((it, i) => {
    const choice = selection[i];
    if (!choice) return [];
    const { product: picked, price } = choice;
    const baseItem = buildItem({
      name: it.searchQuery || [it.slot, it.category].join(" ").trim(),
      category: it.category,
      why: it.why,
      placement: it.placement,
      price,
      search: it.searchQuery,
      shops: [],
      size: it.maxWidthCm > 0 && it.maxDepthCm > 0 ? `${it.maxWidthCm} × ${it.maxDepthCm} cm` : "",
      spaceCm: { width: it.maxWidthCm, depth: it.maxDepthCm }
    }, country, city);

    if (!picked) return [{ ...baseItem, real: false, product: null, alternatives: [] }];

    return [{
      ...baseItem,
      real: true,
      name: picked.title || baseItem.name,
      size: picked.sizeText,
      product: picked,
      alternatives: candidatesByItem[i].filter(c => c !== picked).slice(0, 2),
      photo: { url: picked.image, by: picked.shop, byUrl: picked.url, siteUrl: picked.url }
    }];
  });

  plan.items = finalItems;
  plan.omittedItems = itemsToSearch.length - finalItems.length;
  plan.stores = directory(country, city, plan.items, kinds);
  plan.affiliate = plan.items.some(it => it.links && it.links.some(l => /[?&]tag=/.test(l.url)));

  // Fallback photos from Unsplash for items without real product images
  if (process.env.UNSPLASH_ACCESS_KEY) {
    await Promise.all(plan.items.map(async (it) => {
      if (it.real && it.product?.image) return; // already has a real photo
      try {
        const q = encodeURIComponent(it.search || it.name);
        const r = await fetch(`https://api.unsplash.com/search/photos?query=${q}&per_page=1&content_filter=high&orientation=squarish`,
          { headers: { Authorization: `Client-ID ${process.env.UNSPLASH_ACCESS_KEY}`, "Accept-Version": "v1" } });
        const ph = (await r.json()).results?.[0];
        if (ph) it.photo = {
          url: ph.urls.small,
          by: ph.user.name,
          byUrl: `${ph.user.links.html}?utm_source=planhome&utm_medium=referral`,
          siteUrl: "https://unsplash.com/?utm_source=planhome&utm_medium=referral"
        };
      } catch { /* no photo is fine */ }
    }));
  }

  if (plan.installer.type && !/^none$/i.test(plan.installer.type)) {
    plan.installer.url = maps(`${plan.installer.type} ${city}, ${country.name}`);
  }

  // Saving happens in the browser (My rooms), so the user's own login writes their own row.
  if (!process.env.VERCEL && globalThis.__phSearchLog?.length) plan._debug = globalThis.__phSearchLog;
  return send(res, 200, plan);
};

function fitBudget(choices, minimum, maximum) {
  const minUnits = Math.round(minimum * 1000);
  const maxUnits = Math.round(maximum * 1000);
  const weight = choices.length + 1;
  const path = [];
  let best = [];
  let bestScore = -1;

  // At most seven items with five candidates each. Prefer the requested range,
  // then the most items, then the most real products.
  function visit(index, total, count, products) {
    if (index === choices.length) {
      const score = (total >= minUnits ? weight ** 2 : 0) + count * weight + products;
      if (score > bestScore) {
        bestScore = score;
        best = path.slice();
      }
      return;
    }
    for (const choice of choices[index]) {
      const next = total + Math.round(choice.price * 1000);
      if (next > maxUnits) continue;
      path[index] = choice;
      visit(index + 1, next, count + 1, products + Number(Boolean(choice.product)));
    }
    path[index] = null;
    visit(index + 1, total, count, products);
  }

  visit(0, 0, 0, 0);
  return best;
}

function clean(p) {
  if (!p || !Array.isArray(p.items)) return null;
  return {
    summary: str(p.summary, 400),
    items: p.items.slice(0, 8).map(cleanThinkItem).filter(i => i.slot || i.searchQuery),
    installer: { type: str(p.installer?.type, 60) || "None", why: str(p.installer?.why, 220) },
    palette: (Array.isArray(p.palette) ? p.palette : [])
      .map(c => ({ name: str(c?.name, 40), hex: str(c?.hex, 7).toUpperCase(), use: str(c?.use, 60) }))
      .filter(c => c.name && /^#[0-9A-F]{6}$/.test(c.hex)).slice(0, 3)
  };
}

function cleanThinkItem(i) {
  const maxPrice = Math.round(Number(i?.maxPrice));
  return {
    slot: str(i?.slot, 40),
    category: str(i?.category, 40),
    maxWidthCm: Math.max(0, Math.round(Number(i?.maxWidthCm) || 0)),
    maxDepthCm: Math.max(0, Math.round(Number(i?.maxDepthCm) || 0)),
    colors: Array.isArray(i?.colors) ? i.colors.map(c => str(c, 30)).filter(Boolean).slice(0, 5) : [],
    materials: Array.isArray(i?.materials) ? i.materials.map(c => str(c, 30)).filter(Boolean).slice(0, 5) : [],
    maxPrice: Math.max(0, Number.isFinite(maxPrice) ? maxPrice : 0),
    searchQuery: str(i?.searchQuery, 80),
    placement: str(i?.placement, 160),
    why: str(i?.why, 220)
  };
}
