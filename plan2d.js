// Results as a flat 2D floor plan (top view, like an architect's drawing).
// No 3D, no WebGL: everything is drawn on a 2D canvas. Each item is a footprint
// in real metres with a numbered price pin. Same API as the old room3d.js.

export const TONES = {
  light: ["#efe9de", "#2b2b27"],
  warm: ["#d9c4a3", "#5a4632"],
  moody: ["#4a5a3c", "#1f241b"]
};
const FLOORS = { oak: "#efe4d2", walnut: "#dccbb4", parquet: "#ece0cb", tile: "#eceae4" };

const COLORS = [
  [/olive|sage|green|emerald/, "#8fa36a"], [/navy|blue|teal/, "#7d95b5"], [/pink|blush|rose/, "#e3a9bf"],
  [/yellow|mustard|ochre/, "#e6c46e"], [/terracotta|rust|orange/, "#d48f6d"], [/black|charcoal/, "#6b6b66"],
  [/grey|gray|stone/, "#b9b9b3"], [/white|ivory/, "#f7f5f0"], [/cream|beige|linen|wool|boucl/, "#eee6d6"],
  [/walnut|dark wood|brown|leather/, "#9b7b60"], [/oak|wood|pine|bamboo|rattan|cane/, "#d2b48f"], [/brass|gold/, "#d8bb72"]
];
const TYPES = [
  ["sofa", /sofa|couch|sectional|loveseat/], ["bed", /\bbed\b|bed frame|headboard/], ["rug", /rug|carpet|runner/],
  ["coffeeTable", /coffee table/], ["nightstand", /nightstand|night stand|bedside/], ["sideTable", /side table|end table/],
  ["dining", /dining table|kitchen table/], ["desk", /desk|workstation/], ["chair", /chair|stool|pouf|ottoman|bench/],
  ["bookcase", /bookcase|bookshelf|shelving unit/], ["shelf", /shelf|shelves/], ["pendant", /pendant|ceiling|chandelier/],
  ["floorLamp", /lamp|light|lighting/], ["plant", /plant|tree|botanical/], ["mirror", /mirror/],
  ["art", /print|poster|art|painting|frame|canvas/], ["curtains", /curtain|drape|blind/], ["cushions", /cushion|pillow|throw|bedding|duvet/],
  ["wardrobe", /wardrobe|closet|armoire/], ["storage", /cabinet|sideboard|dresser|storage|console|tv stand/]
];
// footprint in metres [width, depth], round = drawn as a circle, wall = thin piece on a wall
const SIZE = {
  sofa: [2.1, 0.9], bed: [1.6, 2.05], rug: [2.0, 1.4], coffeeTable: [1.0, 0.55], nightstand: [0.45, 0.4],
  sideTable: [0.45, 0.45], dining: [1.6, 0.9], desk: [1.3, 0.65], chair: [0.7, 0.7], bookcase: [1.0, 0.35],
  shelf: [1.2, 0.22], pendant: [0.5, 0.5], floorLamp: [0.4, 0.4], plant: [0.5, 0.5], mirror: [0.8, 0.06],
  art: [0.9, 0.05], curtains: [1.8, 0.12], cushions: [0.9, 0.3], wardrobe: [1.2, 0.6], storage: [1.6, 0.45], generic: [0.7, 0.7]
};
const ROUND = ["pendant", "floorLamp", "plant"];
const FIXED = ["art", "mirror", "shelf", "curtains", "pendant", "cushions"]; // stay put when moving
const LOW = ["rug", "pendant"]; // drawn under / over everything

function typeOf(it) {
  const t = `${it.name} ${it.category}`.toLowerCase();
  for (const [k, re] of TYPES) if (re.test(t)) return k;
  return "generic";
}
function colorOf(it, type) {
  const t = `${it.name} ${it.category}`.toLowerCase();
  for (const [re, c] of COLORS) if (re.test(t)) return c;
  return type === "rug" ? "#efe8d8" : "#d9c3a2";
}

// where each type goes: (W, L, w, d) -> [centerX, centerY, rotated90]
// y = 0 is the back wall (top of the drawing), x = 0 the left wall.
const SLOTS = {
  sofa: [(W, L, w, d) => [W / 2, d / 2 + 0.08, 0]],
  bed: [(W, L, w, d) => [W / 2, d / 2 + 0.05, 0]],
  rug: [(W, L) => [W / 2, Math.min(L * 0.42, 2.6), 0]],
  coffeeTable: [(W, L) => [W / 2, Math.min(L * 0.42, 2.6), 0]],
  sideTable: [(W, L, w, d) => [W / 2 - 1.35, d / 2 + 0.12, 0], (W, L, w, d) => [W / 2 + 1.35, d / 2 + 0.12, 0]],
  nightstand: [(W, L, w, d) => [W / 2 - 1.08, d / 2 + 0.05, 0], (W, L, w, d) => [W / 2 + 1.08, d / 2 + 0.05, 0]],
  chair: [(W, L) => [W * 0.78, L * 0.62, 0], (W, L) => [W * 0.22, L * 0.62, 0]],
  dining: [(W, L) => [W / 2, L * 0.8, 0]],
  desk: [(W, L, w, d) => [d / 2 + 0.05, L * 0.78, 1]],
  bookcase: [(W, L, w, d) => [d / 2 + 0.05, L * 0.42, 1]],
  shelf: [(W, L, w, d) => [d / 2 + 0.02, L * 0.2, 1]],
  pendant: [(W, L) => [W / 2, Math.min(L * 0.42, 2.6), 0]],
  floorLamp: [(W, L) => [W - 0.35, 0.35, 0], (W, L) => [0.35, L - 0.35, 0]],
  plant: [(W, L) => [W - 0.4, L - 0.4, 0], (W, L) => [0.4, L - 0.4, 0]],
  art: [(W, L, w, d) => [W / 2, d / 2, 0]],
  mirror: [(W, L, w, d) => [d / 2, L * 0.62, 1]],
  curtains: [(W, L, w, d) => [W - d / 2, L * 0.45, 1]],
  cushions: [(W, L, w, d) => [W / 2, 0.3, 0]],
  wardrobe: [(W, L, w, d) => [w / 2 + 0.05, d / 2 + 0.05, 0], (W, L, w, d) => [W - w / 2 - 0.05, d / 2 + 0.05, 0]],
  storage: [(W, L, w, d) => [W - d / 2 - 0.05, L * 0.55, 1], (W, L, w, d) => [W / 2, L - d / 2 - 0.05, 0]],
  generic: [(W, L) => [W * 0.75, L * 0.75, 0], (W, L) => [W * 0.25, L * 0.85, 0], (W, L) => [W * 0.82, L * 0.3, 0], (W, L) => [W * 0.5, L * 0.9, 0]]
};

let current = null;
export function showRoom(stage, items, opts) {
  current?.dispose();
  current = build(stage, items, opts);
  return current;
}

function build(stage, items, { money, city, onSelect, walls, dims, onMoved }) {
  const W = Math.min(12, Math.max(2, Number(dims?.w) || 4)), L = Math.min(12, Math.max(2, Number(dims?.l) || 5));
  const canvas = stage.querySelector("canvas");
  const pinsEl = stage.querySelector("[data-pins]");
  const card = stage.querySelector("[data-card]");
  const ctx = canvas.getContext("2d");
  const ac = new AbortController();
  const on = { signal: ac.signal };

  let wallColor = "#2b2b27", floorColor = FLOORS.oak, tint = walls?.[0] || "#efe9de";
  let selected = -1, moveMode = false, bare = false, showDims = false, drag = null;
  let scale = 60, ox = 0, oy = 0; // px per metre, room origin on canvas (css px)

  const dimsEl = document.createElement("div");
  dimsEl.className = "room3d__dims";
  dimsEl.hidden = true;
  stage.appendChild(dimsEl);

  // ---------- place items ----------
  const used = {};
  const placed = items.map((it, i) => {
    let type = typeOf(it);
    let n = used[type] || 0;
    if (n >= SLOTS[type].length) { type = "generic"; n = used.generic || 0; }
    used[type] = n + 1;
    let [w, d] = SIZE[type];
    w = Math.min(w, W - 0.2); d = Math.min(d, L - 0.2);
    let [x, y, rot] = SLOTS[type][n % SLOTS[type].length](W, L, w, d);
    const p = { it, i, type, w, d, rot: rot ? 1 : 0, x, y, home: { x, y, rot: rot ? 1 : 0 }, color: colorOf(it, type), off: false };
    clamp(p);
    p.home = { x: p.x, y: p.y, rot: p.rot };
    return p;
  });
  function size(p) { return p.rot % 2 ? [p.d, p.w] : [p.w, p.d]; }
  function clamp(p) {
    const [sw, sd] = size(p);
    p.x = Math.min(Math.max(p.x, sw / 2), W - sw / 2);
    p.y = Math.min(Math.max(p.y, sd / 2), L - sd / 2);
  }

  // ---------- pins ----------
  pinsEl.replaceChildren();
  placed.forEach(p => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pin3d";
    b.innerHTML = `<span>${String(p.i + 1).padStart(2, "0")}</span><b></b>`;
    b.querySelector("b").textContent = money(p.it.price);
    b.setAttribute("aria-label", `${p.it.name}, ${money(p.it.price)}. Show details`);
    b.addEventListener("click", () => select(p.i));
    pinsEl.append(b);
    p.pin = b;
  });

  // ---------- drawing ----------
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); };
  function fit() {
    const cw = canvas.clientWidth || stage.clientWidth || 600, ch = canvas.clientHeight || 420;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    }
    const padX = 56, padTop = 56, padBottom = 70;
    scale = Math.max(10, Math.min((cw - padX * 2) / W, (ch - padTop - padBottom) / L));
    ox = (cw - W * scale) / 2; oy = padTop + (ch - padTop - padBottom - L * scale) / 2;
    draw();
  }
  const X = m => ox + m * scale, Y = m => oy + m * scale;

  function drawPiece(c, p, sel) {
    const [sw, sd] = size(p);
    const px = X(p.x - sw / 2), py = Y(p.y - sd / 2), pw = sw * scale, ph = sd * scale;
    c.save();
    c.lineWidth = sel ? 2.5 : 1.3;
    c.strokeStyle = sel ? "#3F4E33" : "#3a3a35";
    c.fillStyle = p.color;
    const t = p.type;
    if (ROUND.includes(t)) {
      const r = Math.min(pw, ph) / 2, cx = px + pw / 2, cy = py + ph / 2;
      if (t === "pendant") {
        c.setLineDash([4, 4]); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
        c.beginPath(); c.arc(cx, cy, r * 0.25, 0, Math.PI * 2); c.fillStyle = "#f6d9a0"; c.fill(); c.stroke();
      } else if (t === "plant") {
        c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fillStyle = "#a9bf8a"; c.fill(); c.stroke();
        c.strokeStyle = "#5e7f45"; c.lineWidth = 1;
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * r * 0.85, cy + Math.sin(a) * r * 0.85); c.stroke(); }
      } else {
        c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fillStyle = "#f6e7c3"; c.fill(); c.stroke();
        c.beginPath(); c.moveTo(cx - r * 0.6, cy); c.lineTo(cx + r * 0.6, cy); c.moveTo(cx, cy - r * 0.6); c.lineTo(cx, cy + r * 0.6); c.stroke();
      }
      c.restore();
      return;
    }
    if (t === "rug") {
      rr(c, px, py, pw, ph, 4); c.fill();
      c.setLineDash([6, 4]); c.stroke(); c.setLineDash([]);
      c.restore();
      return;
    }
    rr(c, px, py, pw, ph, Math.min(8, Math.min(pw, ph) * 0.18)); c.fill(); c.stroke();
    c.lineWidth = 1; c.strokeStyle = "rgba(40,40,36,.55)";
    const vert = p.rot % 2 === 1;
    if (t === "sofa") { // back rest + arms + seat cushions
      const back = 0.22 * scale, arm = 0.18 * scale;
      if (!vert) {
        c.strokeRect(px, py, pw, back);
        c.strokeRect(px, py, arm, ph); c.strokeRect(px + pw - arm, py, arm, ph);
        const seats = 3, sw2 = (pw - arm * 2) / seats;
        for (let k = 1; k < seats; k++) { c.beginPath(); c.moveTo(px + arm + sw2 * k, py + back); c.lineTo(px + arm + sw2 * k, py + ph); c.stroke(); }
      } else { c.strokeRect(px, py, back, ph); }
    } else if (t === "bed") { // pillows + folded duvet
      const pl = 0.38 * scale;
      if (!vert) {
        c.fillStyle = "#fbfaf7"; rr(c, px + pw * 0.08, py + 0.1 * scale, pw * 0.38, pl, 6); c.fill(); c.stroke();
        rr(c, px + pw * 0.54, py + 0.1 * scale, pw * 0.38, pl, 6); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(px, py + ph * 0.38); c.lineTo(px + pw, py + ph * 0.38); c.stroke();
      }
    } else if (t === "dining" || t === "desk" || t === "coffeeTable" || t === "sideTable" || t === "nightstand") {
      rr(c, px + 4, py + 4, Math.max(0, pw - 8), Math.max(0, ph - 8), 4); c.stroke();
      if (t === "dining") { // chairs around the table
        c.fillStyle = "#e9e2d4"; c.strokeStyle = "#3a3a35";
        const cs = 0.42 * scale;
        [0.25, 0.75].forEach(f => {
          if (!vert) { rr(c, px + pw * f - cs / 2, py - cs - 3, cs, cs, 4); c.fill(); c.stroke(); rr(c, px + pw * f - cs / 2, py + ph + 3, cs, cs, 4); c.fill(); c.stroke(); }
          else { rr(c, px - cs - 3, py + ph * f - cs / 2, cs, cs, 4); c.fill(); c.stroke(); rr(c, px + pw + 3, py + ph * f - cs / 2, cs, cs, 4); c.fill(); c.stroke(); }
        });
      }
      if (t === "desk") {
        const cs = 0.45 * scale; c.fillStyle = "#e9e2d4"; c.strokeStyle = "#3a3a35";
        if (vert) { rr(c, px + pw + 4, py + ph / 2 - cs / 2, cs, cs, 6); } else { rr(c, px + pw / 2 - cs / 2, py + ph + 4, cs, cs, 6); }
        c.fill(); c.stroke();
      }
    } else if (t === "chair") {
      if (!vert) c.strokeRect(px, py, pw, 0.15 * scale);
    } else if (t === "bookcase" || t === "storage" || t === "wardrobe" || t === "shelf") {
      const n = Math.max(2, Math.round((vert ? ph : pw) / (0.4 * scale)));
      for (let k = 1; k < n; k++) {
        c.beginPath();
        if (vert) { c.moveTo(px, py + ph / n * k); c.lineTo(px + pw, py + ph / n * k); }
        else { c.moveTo(px + pw / n * k, py); c.lineTo(px + pw / n * k, py + ph); }
        c.stroke();
      }
    }
    c.restore();
  }

  function drawPlan(c, cw, ch) {
    c.clearRect(0, 0, cw, ch);
    // room floor + 50 cm grid
    c.fillStyle = floorColor; c.fillRect(X(0), Y(0), W * scale, L * scale);
    c.strokeStyle = "rgba(60,55,45,.08)"; c.lineWidth = 1;
    for (let gx = 0.5; gx < W; gx += 0.5) { c.beginPath(); c.moveTo(X(gx), Y(0)); c.lineTo(X(gx), Y(L)); c.stroke(); }
    for (let gy = 0.5; gy < L; gy += 0.5) { c.beginPath(); c.moveTo(X(0), Y(gy)); c.lineTo(X(W), Y(gy)); c.stroke(); }
    // walls
    const wt = Math.max(6, 0.12 * scale);
    c.strokeStyle = wallColor; c.lineWidth = wt; c.lineJoin = "miter";
    c.strokeRect(X(0) - wt / 2, Y(0) - wt / 2, W * scale + wt, L * scale + wt);
    // thin inner line in the chosen wall paint
    c.strokeStyle = tint; c.lineWidth = 3;
    c.strokeRect(X(0) + 1.5, Y(0) + 1.5, W * scale - 3, L * scale - 3);
    // room size labels
    c.fillStyle = "#5c5a52"; c.font = "12px Geist, system-ui, sans-serif"; c.textAlign = "center";
    if (dims) {
      c.fillText(`${W} m`, X(W / 2), Y(L) + wt + 26);
      c.save(); c.translate(X(0) - wt - 10, Y(L / 2)); c.rotate(-Math.PI / 2); c.fillText(`${L} m`, 0, 0); c.restore();
    }
    // scale bar
    const sx = X(0), sy = Y(L) + wt + 22;
    c.strokeStyle = "#5c5a52"; c.lineWidth = 2;
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + scale, sy); c.moveTo(sx, sy - 4); c.lineTo(sx, sy + 4); c.moveTo(sx + scale, sy - 4); c.lineTo(sx + scale, sy + 4); c.stroke();
    c.textAlign = "left"; c.fillText("1 m", sx + scale + 6, sy + 4);
    if (!dims) { c.textAlign = "right"; c.fillText("Room size estimated", X(W), sy + 4); }
    if (bare) return;
    // pieces: rugs first, pendant lights last
    const order = [...placed].filter(p => !p.off).sort((a, b) => (a.type === "rug" ? -1 : a.type === "pendant" ? 1 : 0) - (b.type === "rug" ? -1 : b.type === "pendant" ? 1 : 0));
    order.forEach(p => drawPiece(c, p, p.i === selected));
    // short names on the pieces that are big enough
    c.font = "600 11px Geist, system-ui, sans-serif"; c.textAlign = "center"; c.fillStyle = "#1c1c19";
    order.forEach(p => {
      if (LOW.includes(p.type) && p.type !== "rug") return;
      const [sw, sd] = size(p);
      if (sw * scale < 60 || sd * scale < 26) return;
      const label = String(p.it.name || "").split(/[,(]/)[0].slice(0, 24);
      const ty = p.type === "rug" ? Y(p.y + sd / 2) - 8 : Y(p.y) + 4;
      c.fillText(label, X(p.x), ty, sw * scale - 8);
    });
  }

  let lastPts = [];
  function draw() {
    const dpr = canvas.width / (canvas.clientWidth || 1);
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPlan(ctx, cw, ch);
    // pins sit just above each piece
    const pts = [];
    placed.forEach(p => {
      const hide = p.off || bare;
      p.pin.hidden = hide;
      if (hide) return;
      const [sw, sd] = size(p);
      if (p.type === "rug") pts.push({ p, x: X(p.x - sw / 2 + 0.45), y: Y(p.y + sd / 2) - 4 });
      else if (p.type === "pendant") pts.push({ p, x: X(p.x + sw / 2 + 0.35), y: Y(p.y) });
      else pts.push({ p, x: X(p.x), y: Y(p.y - sd / 2) - 2 });
    });
    pts.sort((a, b) => b.y - a.y);
    for (let i = 0; i < pts.length; i++)
      for (let j = 0; j < i; j++)
        if (Math.abs(pts[i].x - pts[j].x) < 110 && Math.abs(pts[i].y - pts[j].y) < 38) pts[i].y = pts[j].y - 38;
    pts.forEach(q => { q.y = Math.max(q.y, 40); q.x = Math.min(Math.max(q.x, 50), cw - 50); });
    pts.forEach(({ p, x, y }) => (p.pin.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`));
    lastPts = pts;
    // sizes overlay
    dimsEl.replaceChildren();
    dimsEl.hidden = !showDims;
    if (showDims) placed.forEach(p => {
      if (p.off || bare) return;
      const label = p.it.size || p.it.product?.sizeText || "";
      if (!label) return;
      const sp = document.createElement("span");
      sp.className = "dim-tag"; sp.textContent = label;
      sp.style.left = `${X(p.x)}px`; sp.style.top = `${Y(p.y) + 10}px`;
      dimsEl.appendChild(sp);
    });
  }

  // ---------- detail card ----------
  function select(i) {
    selected = i;
    placed.forEach(p => p.pin.classList.toggle("is-on", p.i === i));
    draw();
    const it = items[i];
    if (!it) { card.hidden = true; return; }
    card.replaceChildren();
    if (it.photo) {
      const media = document.createElement("div");
      media.className = "card3d__media is-single";
      const fig = document.createElement("figure");
      const img = Object.assign(document.createElement("img"), { src: it.photo.url, alt: it.real ? `Product photo: ${it.name}` : `Photo of a similar ${it.name}`, loading: "lazy", width: 400, height: 400 });
      const cap = document.createElement("figcaption");
      if (it.real && it.product) {
        cap.append("Real product · ", Object.assign(document.createElement("a"), { href: it.product.url, textContent: it.product.shop || "View product", target: "_blank", rel: "noopener noreferrer" }));
      } else if (it.photo.byUrl) {
        cap.append("Similar look · ", Object.assign(document.createElement("a"), { href: it.photo.byUrl, textContent: it.photo.by, target: "_blank", rel: "noopener noreferrer" }),
          " / ", Object.assign(document.createElement("a"), { href: it.photo.siteUrl, textContent: "Unsplash", target: "_blank", rel: "noopener noreferrer" }));
      }
      fig.append(img, cap);
      media.append(fig);
      card.append(media);
    }
    const h = document.createElement("h3"); h.textContent = it.name;
    const pr = document.createElement("p"); pr.className = "card3d__price"; pr.textContent = money(it.price);
    const why = document.createElement("p"); why.textContent = it.why || "";
    const where = document.createElement("p"); where.className = "card3d__where"; where.textContent = it.placement ? `Goes: ${it.placement}` : "";
    card.append(h, pr, why, where);
    if (it.shops?.length) {
      const sp = document.createElement("p"); sp.className = "card3d__shops";
      sp.append(Object.assign(document.createElement("b"), { textContent: `Buy in ${city}: ` }));
      it.shops.forEach((s, j) => {
        sp.append(Object.assign(document.createElement("a"), { href: s.url, textContent: s.name, target: "_blank", rel: "noopener noreferrer" }));
        if (j < it.shops.length - 1) sp.append(", ");
      });
      card.append(sp);
    }
    const links = document.createElement("div"); links.className = "card3d__links";
    (it.links || []).forEach(l => links.append(Object.assign(document.createElement("a"), { href: l.url, textContent: l.label, target: "_blank", rel: "noopener noreferrer" })));
    card.append(links);
    card.hidden = false;
    onSelect?.(i);
  }

  // ---------- click / drag ----------
  const toM = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale }; };
  const hit = m => {
    const list = placed.filter(p => !p.off && !bare && p.type !== "pendant");
    for (let k = list.length - 1; k >= 0; k--) {
      const p = list[k]; if (p.type === "rug") continue;
      const [sw, sd] = size(p);
      if (Math.abs(m.x - p.x) <= sw / 2 && Math.abs(m.y - p.y) <= sd / 2) return p;
    }
    return list.find(p => { const [sw, sd] = size(p); return p.type === "rug" && Math.abs(m.x - p.x) <= sw / 2 && Math.abs(m.y - p.y) <= sd / 2; }) || null;
  };
  canvas.addEventListener("pointerdown", e => {
    const m = toM(e), p = hit(m);
    if (!p) return;
    select(p.i);
    if (moveMode && !FIXED.includes(p.type)) {
      drag = { p, dx: p.x - m.x, dy: p.y - m.y };
      canvas.setPointerCapture(e.pointerId);
      stage.classList.add("is-dragging");
    }
  }, on);
  canvas.addEventListener("pointermove", e => {
    if (!drag) { canvas.style.cursor = hit(toM(e)) ? (moveMode ? "grab" : "pointer") : ""; return; }
    const m = toM(e);
    drag.p.x = m.x + drag.dx; drag.p.y = m.y + drag.dy; clamp(drag.p);
    draw(); onMoved?.();
  }, on);
  const end = () => { if (drag) { drag = null; stage.classList.remove("is-dragging"); } };
  canvas.addEventListener("pointerup", end, on);
  canvas.addEventListener("pointercancel", end, on);

  stage.tabIndex = 0;
  stage.addEventListener("keydown", e => {
    if (e.key === "r" || e.key === "R") { e.preventDefault(); rotateSelected(); return; }
    const d = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
    const p = placed[selected];
    if (!d || !p || !moveMode || FIXED.includes(p.type)) return;
    e.preventDefault();
    p.x += d[0]; p.y += d[1]; clamp(p); draw(); onMoved?.();
  }, on);

  function rotateSelected() {
    const p = placed[selected];
    if (!p || FIXED.includes(p.type) || ROUND.includes(p.type)) return;
    p.rot = (p.rot + 1) % 2; clamp(p); draw(); onMoved?.();
  }

  // ---------- snapshot: PNG of the plan with price tags ----------
  function snapshot(title, total) {
    const cw = canvas.clientWidth || 800, ch = canvas.clientHeight || 520, k = 2;
    const out = document.createElement("canvas");
    out.width = cw * k; out.height = ch * k;
    const x = out.getContext("2d");
    x.scale(k, k);
    x.fillStyle = "#FBF9F4"; x.fillRect(0, 0, cw, ch);
    drawPlan(x, cw, ch);
    x.fillStyle = "#FBF9F4"; // drawPlan clears; repaint margins behind the room
    const pill = (px, py, w, h, r) => { x.beginPath(); x.roundRect(px, py, w, h, r); x.fill(); };
    lastPts.forEach(({ p, x: px, y: py }) => {
      const num = String(p.i + 1).padStart(2, "0"), price = money(p.it.price);
      x.font = "600 13px Geist, system-ui, sans-serif";
      const w = 40 + x.measureText(price).width, Lf = px - w / 2, T = py - 34;
      x.fillStyle = "rgba(0,0,0,.12)"; pill(Lf + 1, T + 3, w, 34, 17);
      x.fillStyle = "#F4F1EA"; pill(Lf, T, w, 34, 17);
      x.fillStyle = "#3F4E33"; x.beginPath(); x.arc(Lf + 17, T + 17, 13, 0, Math.PI * 2); x.fill();
      x.fillStyle = "#F4F1EA"; x.font = "italic 12px Fraunces, Georgia, serif"; x.textAlign = "center"; x.fillText(num, Lf + 17, T + 21);
      x.fillStyle = "#1C1C19"; x.font = "600 13px Geist, system-ui, sans-serif"; x.textAlign = "left"; x.fillText(price, Lf + 36, T + 22);
    });
    x.textAlign = "left"; x.fillStyle = "#1C1C19";
    x.font = "600 18px Fraunces, Georgia, serif"; x.fillText("PlanHome", 18, ch - 30);
    x.font = "13px Geist, system-ui, sans-serif"; x.fillStyle = "#5c5a52";
    x.fillText([title, total].filter(Boolean).join(" · "), 18, ch - 12);
    // white background under the transparent plan margins
    const bg = document.createElement("canvas"); bg.width = out.width; bg.height = out.height;
    const b = bg.getContext("2d"); b.fillStyle = "#FBF9F4"; b.fillRect(0, 0, bg.width, bg.height); b.drawImage(out, 0, 0);
    return bg.toDataURL("image/png");
  }

  const ro = new ResizeObserver(fit);
  ro.observe(stage);
  fit();
  card.hidden = true;

  return {
    select,
    upgradeItem() { return Promise.resolve(false); }, // no 3D models in the plan
    setWalls(side) { if (side) tint = typeof side === "number" ? `#${side.toString(16).padStart(6, "0")}` : side; draw(); },
    setFloor(key) { floorColor = FLOORS[key] || FLOORS.oak; draw(); },
    setLighting() {},
    setCameraView() {},
    getCameraView() { return "top"; },
    rotateSelected,
    toggleFullscreen() { stage.classList.toggle("is-fullscreen"); setTimeout(fit, 60); return stage.classList.contains("is-fullscreen"); },
    toggleDimensions() { showDims = !showDims; draw(); return showDims; },
    toggleBare(force) { bare = typeof force === "boolean" ? force : !bare; if (bare) card.hidden = true; draw(); return bare; },
    getSelected() { return selected; },
    snapshot,
    setMoveMode(v) { moveMode = Boolean(v); stage.classList.toggle("is-moving", moveMode); },
    resetLayout() { placed.forEach(p => { p.x = p.home.x; p.y = p.home.y; p.rot = p.home.rot; }); draw(); },
    setOff(i, off) { if (placed[i]) { placed[i].off = off; draw(); } },
    dispose() { ac.abort(); ro.disconnect(); stage.classList.remove("is-moving", "is-dragging", "is-fullscreen", "is-night"); pinsEl.replaceChildren(); card.hidden = true; dimsEl.remove(); }
  };
}
