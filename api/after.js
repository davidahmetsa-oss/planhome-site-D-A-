// Vercel serverless function: POST /api/after
// Makes an "after" photo: the user's own room with the planned items added (Gemini image model).
// Body: { image (base64 jpeg), mime, items:[{name, placement}], palette:[{name,hex,use}], style, keep }
// Env: OPENAI_API_KEY (+ OPENAI_IMAGE_MODEL, default gpt-image-2), or IMAGE_API_KEY + IMAGE_API_BASE + IMAGE_EDIT_MODEL, or GEMINI_API_KEY + GEMINI_IMAGE_MODEL

const { overLimit, str, body: readBody, send } = require("./_lib");

const MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
const LIMIT = Number(process.env.DAILY_AFTER_LIMIT || 5);

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
  const { GEMINI_API_KEY, OPENAI_API_KEY, OPENAI_IMAGE_MODEL } = process.env;
  // OpenAI key works for room photos too (gpt-image). IMAGE_* vars still override.
  const IMAGE_API_KEY = process.env.IMAGE_API_KEY || OPENAI_API_KEY;
  const IMAGE_API_BASE = process.env.IMAGE_API_BASE;
  const IMAGE_EDIT_MODEL = process.env.IMAGE_EDIT_MODEL || (OPENAI_API_KEY ? OPENAI_IMAGE_MODEL || "gpt-image-2" : "");
  if (!IMAGE_API_KEY && !GEMINI_API_KEY) {
    return send(res, 500, { error: "Server not set up yet (add OPENAI_API_KEY on Vercel)." });
  }

  const b = readBody(req);
  const mime = ["image/jpeg", "image/png", "image/webp"].includes(b.mime) ? b.mime : "image/jpeg";
  if (!b.image || typeof b.image !== "string") return send(res, 400, { error: "No room photo. Scan a photo first." });
  if (b.image.length > 4_000_000) return send(res, 413, { error: "Photo too large." });
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 8)
    .map(i => `- ${str(i?.name, 80)}${i?.placement ? `: ${str(i.placement, 120)}` : ""}`).filter(l => l.length > 3);
  if (!items.length) return send(res, 400, { error: "No items to place." });
  if (overLimit(req, "after", LIMIT)) return send(res, 429, { error: `You've made today's ${LIMIT} room photos. Come back tomorrow.` });

  const pal = (Array.isArray(b.palette) ? b.palette : []).slice(0, 2)
    .filter(c => /^#[0-9A-F]{6}$/i.test(c?.hex)).map(c => `${str(c.use, 60) || "walls"}: ${str(c.name, 40)} (${c.hex})`);

  const prompt = `Edit this photo of a real room. Keep the SAME camera angle, room shape, windows, doors, floor and light.
Add these items in a "${str(b.style, 40) || "warm minimal"}" style, each in the place described:
${items.join("\n")}
${pal.length ? `Repaint the walls: ${pal.join("; ")}.` : "Keep the wall colors."}
${b.keep ? `Keep these exactly as they are: ${str(b.keep, 200)}.` : ""}
Realistic scale and shadows. Photorealistic, like a real estate photo. No text, no people, no watermarks.`;

  try {
    if (IMAGE_API_KEY && !IMAGE_EDIT_MODEL && !GEMINI_API_KEY) {
      return send(res, 500, { error: "IMAGE_EDIT_MODEL is not set. Add IMAGE_EDIT_MODEL (and IMAGE_API_BASE if not OpenAI) in Vercel." });
    }
    if (IMAGE_API_KEY && IMAGE_EDIT_MODEL) {
      const base = String(IMAGE_API_BASE || "https://api.openai.com/v1").replace(/\/+$/, "");
      const form = new FormData();
      form.append("model", IMAGE_EDIT_MODEL);
      form.append("prompt", prompt);
      form.append(/^dall-e/.test(IMAGE_EDIT_MODEL) ? "image" : "image[]", new Blob([Buffer.from(b.image, "base64")], { type: mime }), "room.jpg");
      const r = await fetch(`${base}/images/edits`, {
        method: "POST",
        headers: { Authorization: `Bearer ${IMAGE_API_KEY}` },
        body: form
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        console.error("after-image", r.status, JSON.stringify(j).slice(0, 300));
        return send(res, 502, { error: j?.error?.message || "Could not make the room photo. Try again in a minute." });
      }
      const d = j?.data?.[0];
      if (d?.b64_json) return send(res, 200, { image: `data:image/png;base64,${d.b64_json}` });
      if (d?.url) return send(res, 200, { image: d.url });
      return send(res, 502, { error: "The AI did not return a photo this time. Try again." });
    }

    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: b.image } }] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"] }
      })
    });
    const j = await r.json();
    if (!r.ok) {
      console.error("after", r.status, JSON.stringify(j).slice(0, 300));
      const paid = r.status === 429 || /quota|billing|not supported|permission/i.test(JSON.stringify(j));
      return send(res, 502, { error: paid ? "Room photos need image access on the Gemini key (billing on). The list and 3D still work." : "Could not make the room photo. Try again in a minute." });
    }
    const img = (j?.candidates?.[0]?.content?.parts || []).map(p => p.inlineData || p.inline_data).find(Boolean);
    if (!img?.data) return send(res, 502, { error: "The AI did not return a photo this time. Try again." });
    return send(res, 200, { image: `data:${img.mimeType || img.mime_type || "image/png"};base64,${img.data}` });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: "Could not make the room photo. Try again in a minute." });
  }
};
