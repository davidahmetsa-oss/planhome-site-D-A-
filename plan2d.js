// Pure 2D architectural floor plan renderer (no Three.js, no WebGL, no external 3D models).

export const TONES = {
  light: ["#EAE6DD", "#D7D0C3"],
  warm:  ["#D8C3AA", "#C3A888"],
  moody: ["#3B4339", "#282E27"]
};

const FLOORS = {
  oak:     { bg: "#DFC8A6", line: "rgba(130, 96, 56, 0.16)", step: 22 },
  walnut:  { bg: "#8D6748", line: "rgba(48, 28, 14, 0.22)", step: 22 },
  parquet: { bg: "#C9A679", line: "rgba(105, 72, 36, 0.20)", step: 18 },
  tile:    { bg: "#D9D6CE", line: "rgba(95, 92, 85, 0.20)", step: 34 }
};

const COLOR_MAP = [
  [/ivory|cream|off[- ]?white|ecru|chalk/, "#EFEAE0"],
  [/beige|oat|linen|sand|taupe|khaki/, "#D5C5AC"],
  [/white|snow/, "#F6F5F0"],
  [/black|charcoal|ebony|obsidian/, "#2B2B28"],
  [/grey|gray|slate|ash|stone/, "#91918A"],
  [/walnut|espresso|dark wood|mahogany/, "#6B4A32"],
  [/oak|birch|ash wood|natural wood|wood|pine|teak/, "#C49A6C"],
  [/green|sage|olive|forest|emerald/, "#607855"],
  [/blue|navy|cobalt|teal|sky/, "#4A667E"],
  [/terracotta|rust|clay|cognac|camel/, "#B86E4B"],
  [/brass|gold|amber|ochre|yellow/, "#C9A14A"]
];

function colorOf(it, fallback = "#C49A6C") {
  const s = `${it?.name || ""} ${it?.why || ""}`.toLowerCase();
  for (const [re, hex] of COLOR_MAP) if (re.test(s)) return hex;
  return fallback;
}

const TYPES = [
  ["sofa", /sofa|couch|sectional|loveseat/],
  ["bed", /\bbed\b|bed frame|headboard/],
  ["rug", /rug|carpet|runner/],
  ["coffeeTable", /coffee table/],
  ["nightstand", /nightstand|night stand|bedside/],
  ["sideTable", /side table|end table/],
  ["dining", /dining table|kitchen table/],
  ["desk", /desk|workstation/],
  ["chair", /chair|stool|pouf|ottoman|bench/],
  ["bookcase", /bookcase|bookshelf|shelving unit/],
  ["shelf", /shelf|shelves/],
  ["pendant", /pendant|ceiling|chandelier/],
  ["floorLamp", /lamp|light|lighting/],
  ["plant", /plant|tree|botanical/],
  ["mirror", /mirror/],
  ["art", /print|poster|art|painting|frame|canvas/],
  ["curtains", /curtain|drape|blind/],
  ["cushions", /cushion|pillow|throw|duvet|bedding|quilt|comforter/],
  ["paint", /\bpaint\b|primer|emulsion|wall color/],
  ["wardrobe", /wardrobe|closet|armoire/],
  ["storage", /cabinet|sideboard|dresser|storage|console|tv stand/]
];

function typeOf(it) {
  const t = `${it?.name || ""} ${it?.category || ""}`.toLowerCase();
  for (const [k, re] of TYPES) if (re.test(t)) return k;
  return "generic";
}

const SHORT_NAMES = {
  sofa: "Sofa",
  bed: "Bed",
  rug: "Rug",
  coffeeTable: "Table",
  sideTable: "Side tbl",
  nightstand: "Nightstand",
  dining: "Dining",
  desk: "Desk",
  chair: "Chair",
  bookcase: "Bookcase",
  shelf: "Shelf",
  pendant: "Light",
  floorLamp: "Lamp",
  plant: "Plant",
  mirror: "Mirror",
  art: "Wall art",
  curtains: "Curtains",
  cushions: "Pillows",
  wardrobe: "Wardrobe",
  storage: "Cabinet"
};

function shortLabel(it, type) {
  if (SHORT_NAMES[type]) return SHORT_NAMES[type];
  const words = String(it?.name || "").trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).join(" ") || "Item";
}

// Default room-normalized positions [xMeters, zMeters, rotRad, wMeters, dMeters]
const SLOTS = {
  sofa:        [[0.0, -1.55, 0, 2.2, 0.95]],
  bed:         [[0.0, -1.25, 0, 1.8, 2.05]],
  rug:         [[0.0, -0.45, 0, 2.8, 2.1]],
  coffeeTable: [[0.0, -0.25, 0, 1.15, 0.65]],
  sideTable:   [[-1.45, -1.55, 0, 0.52, 0.52], [1.45, -1.55, 0, 0.52, 0.52]],
  chair:       [[-1.65, 0.65, Math.PI / 4, 0.78, 0.78], [1.65, 0.65, -Math.PI / 4, 0.78, 0.78]],
  dining:      [[0.2, 1.15, 0, 1.65, 0.95]],
  desk:        [[-1.85, 1.15, Math.PI / 2, 1.3, 0.65]],
  shelf:       [[-2.42, -1.1, Math.PI / 2, 1.1, 0.35]],
  bookcase:    [[-2.25, -0.45, Math.PI / 2, 1.1, 0.42]],
  pendant:     [[0.55, -0.05, 0, 0.42, 0.42]],
  floorLamp:   [[1.95, -1.85, 0, 0.45, 0.45], [-1.95, 1.75, 0, 0.45, 0.45]],
  plant:       [[-1.95, -1.85, 0, 0.55, 0.55], [1.95, 1.55, 0, 0.55, 0.55]],
  art:         [[0.0, -2.55, 0, 1.15, 0.14]],
  mirror:      [[-2.55, 1.55, Math.PI / 2, 0.85, 0.12]],
  curtains:    [[-2.55, 0.35, Math.PI / 2, 1.8, 0.16]],
  cushions:    [[0.0, -1.65, 0, 0.75, 0.32]],
  storage:     [[1.6, 1.6, 0, 1.4, 0.46], [-1.8, 1.6, 0, 1.35, 0.45]],
  wardrobe:    [[-1.85, -2.0, 0, 1.2, 0.6], [1.85, -2.0, 0, 1.2, 0.6]],
  nightstand:  [[-1.25, -1.9, 0, 0.5, 0.45], [1.25, -1.9, 0, 0.5, 0.45]],
  generic:     [[1.4, 1.4, 0, 0.72, 0.72], [-1.2, 1.45, 0, 0.72, 0.72], [0.1, 1.65, 0, 0.72, 0.72]]
};

function parseDims(it, defW, defD) {
  const s = `${it?.size || ""} ${it?.product?.sizeText || ""}`;
  const m = s.match(/(\d+(?:\.\d+)?)\s*[×xX]\s*(\d+(?:\.\d+)?)/);
  if (m) {
    const w = Math.min(3.4, Math.max(0.35, Number(m[1]) / 100));
    const d = Math.min(3.0, Math.max(0.2, Number(m[2]) / 100));
    if (w > 0 && d > 0) return [w, d];
  }
  if (it?.spaceCm?.width > 0 && it?.spaceCm?.depth > 0) {
    return [
      Math.min(3.4, Math.max(0.35, it.spaceCm.width / 100)),
      Math.min(3.0, Math.max(0.2, it.spaceCm.depth / 100))
    ];
  }
  return [defW, defD];
}

function footprintOf(p) {
  const c = Math.abs(Math.cos(p.rot)), s = Math.abs(Math.sin(p.rot));
  return { w: p.w * c + p.d * s, d: p.w * s + p.d * c };
}

function overlaps(a, b, gap = 0.14) {
  const fa = footprintOf(a), fb = footprintOf(b);
  return Math.abs(a.x - b.x) < (fa.w + fb.w) / 2 + gap && Math.abs(a.z - b.z) < (fa.d + fb.d) / 2 + gap;
}

function lum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return 150;
  const n = parseInt(m[1], 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114;
}

export function showRoom(stage, items, { money, city, onSelect, walls, dims, onMoved } = {}) {
  const canvas = stage.querySelector("canvas");
  const pinsEl = stage.querySelector("[data-pins]");
  const card = stage.querySelector("[data-card]");
  const ctx = canvas.getContext("2d");

  stage.querySelectorAll(".room3d__dims").forEach(n => n.remove());
  const dimsEl = document.createElement("div");
  dimsEl.className = "room3d__dims";
  stage.appendChild(dimsEl);

  const roomW = dims?.w && dims.w >= 2 && dims.w <= 15 ? dims.w : 5.4;
  const roomL = dims?.l && dims.l >= 2 && dims.l <= 15 ? dims.l : 5.4;
  const fx = Math.min(1.25, Math.max(0.7, roomW / 5.4));
  const fz = Math.min(1.25, Math.max(0.7, roomL / 5.4));
  const spanW = 5.8 * fx, spanL = 5.8 * fz;

  let wallColors = walls || TONES.light;
  let floorType = "oak";
  let showDimensions = false;
  let bareRoom = false;
  let moveMode = matchMedia("(pointer: fine)").matches;
  let selected = -1;
  let alive = true;

  const FIXED = new Set(["art", "mirror", "shelf", "curtains", "pendant", "cushions", "paint"]);
  const OVERLAY_PASS = new Set(["rug", "pendant", "art", "mirror", "curtains", "shelf", "cushions", "paint"]);

  const used = {};
  const placed = items.map((it, i) => {
    let type = typeOf(it);
    if (type === "paint") {
      return { it, i, type, label: "Paint", x: 0, z: -spanL / 2 + 0.15, rot: 0, w: 0.4, d: 0.2, color: colorOf(it), off: true, home: { x: 0, z: -spanL / 2 + 0.15, rot: 0 }, pin: null };
    }
    const list = SLOTS[type] || SLOTS.generic;
    let n = used[type] || 0;
    if (n >= list.length && !SLOTS[type]) type = "generic";
    used[type] = n + 1;
    const [sx, sz, rot, defW, defD] = list[n % list.length];
    let [w, d] = parseDims(it, defW, defD);
    if (type === "art" || type === "mirror" || type === "curtains") d = defD;
    const fp = footprintOf({ w, d, rot });
    let x = Math.min(spanW / 2 - fp.w / 2 - 0.12, Math.max(-spanW / 2 + fp.w / 2 + 0.12, sx * fx));
    let z = Math.min(spanL / 2 - fp.d / 2 - 0.12, Math.max(-spanL / 2 + fp.d / 2 + 0.12, sz * fz));
    if (type === "art") z = -spanL / 2 + 0.08;
    if (type === "mirror" || type === "curtains" || type === "shelf") x = -spanW / 2 + 0.12;
    return {
      it, i, type, label: shortLabel(it, type),
      x, z, rot, w, d,
      color: colorOf(it, type === "rug" ? "#EAE2D0" : "#C49A6C"),
      off: false,
      home: { x, z, rot },
      pin: null
    };
  });

  // De-overlap solid floor items so pieces never sit on top of each other (rugs stay underneath)
  const floorSolids = placed.filter(p => !p.off && !OVERLAY_PASS.has(p.type));
  for (let k = 0; k < floorSolids.length; k++) {
    const p = floorSolids[k];
    const prev = floorSolids.slice(0, k);
    if (!prev.some(q => overlaps(p, q))) continue;
    const fp = footprintOf(p);
    const minX = -spanW / 2 + fp.w / 2 + 0.14, maxX = spanW / 2 - fp.w / 2 - 0.14;
    const minZ = -spanL / 2 + fp.d / 2 + 0.14, maxZ = spanL / 2 - fp.d / 2 - 0.14;
    let best = null;
    for (let r = 0.35; r <= 4.0 && !best; r += 0.35) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const cx = Math.min(maxX, Math.max(minX, p.x + Math.cos(ang) * r));
        const cz = Math.min(maxZ, Math.max(minZ, p.z + Math.sin(ang) * r));
        const cand = { ...p, x: cx, z: cz };
        if (!prev.some(q => overlaps(cand, q))) { best = { x: cx, z: cz }; break; }
      }
    }
    if (best) {
      p.x = best.x; p.z = best.z;
      p.home = { x: best.x, z: best.z, rot: p.rot };
    }
  }

  // Price pins using app.css .pin3d > span (badge) + b (price)
  pinsEl.replaceChildren();
  placed.forEach(p => {
    if (p.type === "paint") return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pin3d";
    const num = String(p.i + 1).padStart(2, "0");
    const price = money ? money(p.it.price) : String(p.it.price);
    btn.innerHTML = `<span>${num}</span><b>${price}</b>`;
    btn.addEventListener("click", e => { e.stopPropagation(); select(p.i); });
    pinsEl.appendChild(btn);
    p.pin = btn;
  });

  function metric() {
    const cw = canvas.clientWidth || 720;
    const ch = canvas.clientHeight || 460;
    const padTop = 34, padBottom = 68, padSide = 56;
    const availW = Math.max(180, cw - padSide * 2);
    const availH = Math.max(160, ch - padTop - padBottom);
    const pxPerM = Math.min(availW / spanW, availH / spanL);
    const rwPx = spanW * pxPerM, rlPx = spanL * pxPerM;
    const cx = cw / 2, cy = padTop + availH / 2;
    return { cw, ch, pxPerM, rwPx, rlPx, cx, cy, left: cx - rwPx / 2, top: cy - rlPx / 2 };
  }

  function toScreen(m, x, z) {
    return { x: m.cx + x * m.pxPerM, y: m.cy + z * m.pxPerM };
  }

  function drawPiece(p, m) {
    const pos = toScreen(m, p.x, p.z);
    const pw = Math.max(16, p.w * m.pxPerM), pd = Math.max(14, p.d * m.pxPerM);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(p.rot);
    ctx.lineWidth = p.i === selected ? 2.5 : 1.3;
    ctx.strokeStyle = p.i === selected ? "#3F4E33" : "#2D2C28";
    ctx.fillStyle = p.color;

    if (p.type === "rug") {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = p.color;
      ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
      ctx.restore();
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);
      ctx.strokeStyle = "rgba(45,44,40,0.28)";
      ctx.strokeRect(-pw / 2 + 6, -pd / 2 + 6, Math.max(4, pw - 12), Math.max(4, pd - 12));
      ctx.setLineDash([]);
    } else if (p.type === "plant" || p.type === "floorLamp" || p.type === "pendant") {
      const r = Math.max(11, Math.min(pw, pd) / 2);
      if (p.type === "pendant") {
        ctx.setLineDash([4, 4]);
        ctx.fillStyle = "rgba(247, 232, 184, 0.58)";
      }
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(3, r * 0.28), 0, Math.PI * 2);
      ctx.fillStyle = "#2D2C28";
      ctx.fill();
    } else if (p.type === "coffeeTable" && /round|oval/i.test(p.it.name || "")) {
      ctx.beginPath();
      ctx.ellipse(0, 0, pw / 2, pd / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.type === "sofa") {
      ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
      ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);
      ctx.fillStyle = "rgba(0,0,0,0.09)";
      ctx.fillRect(-pw / 2, -pd / 2, pw, pd * 0.25); // backrest
      ctx.strokeRect(-pw / 2, -pd / 2, pw, pd * 0.25);
      ctx.fillRect(-pw / 2, -pd / 2, pw * 0.1, pd); // left arm
      ctx.fillRect(pw / 2 - pw * 0.1, -pd / 2, pw * 0.1, pd); // right arm
      ctx.strokeStyle = "rgba(45,44,40,0.35)";
      const seatX0 = -pw / 2 + pw * 0.1, seatW = pw * 0.8;
      for (const frac of [1 / 3, 2 / 3]) {
        ctx.beginPath();
        ctx.moveTo(seatX0 + seatW * frac, -pd / 2 + pd * 0.25);
        ctx.lineTo(seatX0 + seatW * frac, pd / 2);
        ctx.stroke();
      }
    } else if (p.type === "bed") {
      ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
      ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);
      ctx.fillStyle = "rgba(0,0,0,0.1)";
      ctx.fillRect(-pw / 2, -pd / 2, pw, pd * 0.08); // headboard
      ctx.fillStyle = "#F7F5F0";
      ctx.fillRect(-pw * 0.42, -pd * 0.38, pw * 0.38, pd * 0.18);
      ctx.fillRect(pw * 0.04, -pd * 0.38, pw * 0.38, pd * 0.18);
      ctx.strokeRect(-pw * 0.42, -pd * 0.38, pw * 0.38, pd * 0.18);
      ctx.strokeRect(pw * 0.04, -pd * 0.38, pw * 0.38, pd * 0.18);
      ctx.beginPath();
      ctx.moveTo(-pw / 2, -pd * 0.12);
      ctx.lineTo(pw / 2, -pd * 0.12);
      ctx.stroke();
    } else {
      ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
      ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);
    }

    // Draw short item name inside shape if it fits comfortably
    if (p.type !== "rug" && p.type !== "art" && p.type !== "mirror" && p.type !== "curtains") {
      ctx.font = "600 10.5px Geist, system-ui, sans-serif";
      const tw = ctx.measureText(p.label).width;
      const boxW = pw * (p.type === "sofa" ? 0.72 : 0.9);
      const boxH = pd * (p.type === "sofa" ? 0.65 : 0.9);
      if (tw + 8 <= boxW && boxH >= 16) {
        ctx.fillStyle = lum(p.color) < 115 ? "#FBF9F4" : "#1C1C19";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const ty = p.type === "sofa" ? pd * 0.12 : p.type === "bed" ? pd * 0.18 : 0;
        ctx.fillText(p.label, 0, ty);
      }
    }
    ctx.restore();
  }

  function layoutPins(m) {
    const minX = 8, minY = 8;
    const placements = [];
    const itemsList = placed.filter(p => p.pin && !p.off && !bareRoom);
    itemsList.forEach(p => {
      p.pin.hidden = false;
      p.pin.classList.toggle("is-on", p.i === selected);
    });

    itemsList.forEach(p => {
      const pw = p.pin.offsetWidth || 96;
      const ph = p.pin.offsetHeight || 34;
      const s = toScreen(m, p.x, p.z);
      const fp = footprintOf(p);
      const wPx = fp.w * m.pxPerM, dPx = fp.d * m.pxPerM;
      const maxX = Math.max(minX, m.cw - pw - 8);
      const maxY = Math.max(minY, m.ch - 48 - ph);
      const clampX = x => Math.min(maxX, Math.max(minX, x));
      const clampY = y => Math.min(maxY, Math.max(minY, y));

      // Spread anchor preference by item role so stacked centerline items separate naturally
      let ax = s.x, ay = s.y;
      let x0 = clampX(s.x - pw / 2), y0 = clampY(s.y - dPx / 2 - ph - 8);
      if (p.type === "rug") {
        ax = s.x - wPx * 0.36; ay = s.y + dPx * 0.36;
        x0 = clampX(ax - pw - 10); y0 = clampY(ay - ph / 2);
      } else if (p.type === "sofa") {
        ax = s.x - wPx * 0.28; ay = s.y - dPx * 0.3;
        x0 = clampX(s.x - wPx / 2 - pw - 12); y0 = clampY(s.y - ph / 2);
      } else if (p.type === "cushions") {
        ax = s.x + wPx * 0.35; ay = s.y;
        x0 = clampX(s.x + wPx / 2 + 54); y0 = clampY(s.y - ph / 2);
      } else if (p.type === "coffeeTable") {
        ax = s.x - wPx * 0.25; ay = s.y;
        x0 = clampX(s.x - wPx / 2 - pw - 14); y0 = clampY(s.y - ph / 2);
      } else if (p.type === "pendant") {
        ax = s.x + wPx * 0.25; ay = s.y;
        x0 = clampX(s.x + wPx / 2 + 16); y0 = clampY(s.y - ph / 2);
      } else if (p.type === "art") {
        ax = s.x; ay = s.y;
        x0 = clampX(s.x + wPx / 2 + 14); y0 = clampY(m.top - ph - 6);
      }

      const collides = (x, y) => placements.some(b =>
        x < b.x + b.w + 10 && x + pw + 10 > b.x && y < b.y + b.h + 8 && y + ph + 8 > b.y
      );

      let bx = x0, by = y0;
      if (collides(bx, by)) {
        let found = null;
        for (let step = 1; step <= 16 && !found; step++) {
          const rX = step * 52, rY = step * 30;
          const dirs = [
            [-rX, 0], [rX, 0], [0, rY], [0, -rY],
            [-rX, rY], [rX, rY], [-rX, -rY], [rX, -rY]
          ];
          for (const [dx, dy] of dirs) {
            const cx = clampX(x0 + dx), cy = clampY(y0 + dy);
            if (!collides(cx, cy)) { found = { x: cx, y: cy }; break; }
          }
        }
        if (found) { bx = found.x; by = found.y; }
      }
      placements.push({ p, x: bx, y: by, w: pw, h: ph, ax, ay });
      p.pin.style.transform = `translate(${Math.round(bx)}px, ${Math.round(by)}px)`;
    });
    return placements;
  }

  function render() {
    if (!alive) return;
    const cw = canvas.clientWidth || 720;
    const ch = canvas.clientHeight || 460;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    const m = metric();
    const fl = FLOORS[floorType] || FLOORS.oak;

    // Room floor
    ctx.fillStyle = fl.bg;
    ctx.fillRect(m.left, m.top, m.rwPx, m.rlPx);
    ctx.strokeStyle = fl.line;
    ctx.lineWidth = 1;
    for (let x = m.left + fl.step; x < m.left + m.rwPx; x += fl.step) {
      ctx.beginPath(); ctx.moveTo(x, m.top); ctx.lineTo(x, m.top + m.rlPx); ctx.stroke();
    }
    if (floorType === "tile" || floorType === "parquet") {
      for (let y = m.top + fl.step; y < m.top + m.rlPx; y += fl.step) {
        ctx.beginPath(); ctx.moveTo(m.left, y); ctx.lineTo(m.left + m.rwPx, y); ctx.stroke();
      }
    }

    // Solid architectural walls
    ctx.strokeStyle = wallColors[1] || "#3B4339";
    ctx.lineWidth = 9;
    ctx.strokeRect(m.left, m.top, m.rwPx, m.rlPx);
    ctx.strokeStyle = wallColors[0] || "#EAE6DD";
    ctx.lineWidth = 5;
    ctx.strokeRect(m.left, m.top, m.rwPx, m.rlPx);

    // Window opening on left wall
    const winY = m.top + m.rlPx * 0.35, winH = m.rlPx * 0.32;
    ctx.fillStyle = "#BFD9EC";
    ctx.fillRect(m.left - 4, winY, 8, winH);

    // Door swing at bottom-right
    const doorW = Math.min(44, m.rwPx * 0.16);
    const doorX = m.left + m.rwPx - 24;
    const doorY = m.top + m.rlPx;
    ctx.strokeStyle = "#5C5A52";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(doorX, doorY);
    ctx.lineTo(doorX, doorY - doorW);
    ctx.arc(doorX, doorY, doorW, -Math.PI / 2, -Math.PI, true);
    ctx.stroke();

    // Draw rugs first, then solid furniture, then ceiling lighting
    if (!bareRoom) {
      const order = p => (p.type === "rug" ? 0 : p.type === "pendant" || p.type === "floorLamp" ? 2 : 1);
      placed.filter(p => !p.off).sort((a, b) => order(a) - order(b)).forEach(p => drawPiece(p, m));
    } else {
      placed.forEach(p => { if (p.pin) p.pin.hidden = true; });
    }

    // "1 m" scale bar cleanly at bottom-left above the note text
    const barW = Math.round(m.pxPerM);
    const bx = 20, by = ch - 42;
    ctx.strokeStyle = "#1C1C19";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by + 2);
    ctx.lineTo(bx + barW, by + 2); ctx.lineTo(bx + barW, by - 4);
    ctx.stroke();
    ctx.fillStyle = "#1C1C19";
    ctx.font = "600 11px Geist, system-ui, sans-serif";
    ctx.fillText("1 m", bx + barW + 6, by + 3);

    // Place non-overlapping pins + draw thin leader line when shifted away from piece center
    const pinBoxes = layoutPins(m);
    ctx.save();
    ctx.strokeStyle = "rgba(63, 78, 51, 0.45)";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    pinBoxes.forEach(({ x, y, w, h, ax, ay }) => {
      const px = x + w / 2, py = y + h / 2;
      if (Math.hypot(px - ax, py - ay) > 26) {
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(px, py); ctx.stroke();
      }
    });
    ctx.restore();

    // Update Sizing dimensions overlay (avoid overlapping price pins or each other)
    if (showDimensions && !bareRoom) {
      dimsEl.replaceChildren();
      const dimBoxes = [];
      const placeDim = (sp, x0, y0) => {
        dimsEl.appendChild(sp);
        const dw = sp.offsetWidth || 76, dh = sp.offsetHeight || 20;
        const maxX = Math.max(8, cw - dw - 8), maxY = Math.max(8, ch - 48 - dh);
        const clampX = x => Math.min(maxX, Math.max(8, x));
        const clampY = y => Math.min(maxY, Math.max(8, y));
        const hits = (x, y) =>
          pinBoxes.some(b => x < b.x + b.w + 4 && x + dw + 4 > b.x && y < b.y + b.h + 4 && y + dh + 4 > b.y) ||
          dimBoxes.some(b => x < b.x + b.w + 4 && x + dw + 4 > b.x && y < b.y + b.h + 4 && y + dh + 4 > b.y);
        let bx = clampX(x0 - dw / 2), by = clampY(y0);
        if (hits(bx, by)) {
          for (let step = 1; step <= 10; step++) {
            const rx = step * 28, ry = step * 20;
            const cands = [[0, ry], [0, -ry], [rx, 0], [-rx, 0], [rx, ry], [-rx, ry]];
            const hit = cands.find(([dx, dy]) => !hits(clampX(x0 - dw / 2 + dx), clampY(y0 + dy)));
            if (hit) { bx = clampX(x0 - dw / 2 + hit[0]); by = clampY(y0 + hit[1]); break; }
          }
        }
        sp.style.left = `${Math.round(bx)}px`;
        sp.style.top = `${Math.round(by)}px`;
        sp.style.transform = "none";
        dimBoxes.push({ x: bx, y: by, w: dw, h: dh });
      };
      placed.forEach(p => {
        if (p.off) return;
        const label = p.it.size || p.it.product?.sizeText || "";
        if (!label) return;
        const s = toScreen(m, p.x, p.z);
        const sp = document.createElement("span");
        sp.className = "dim-tag";
        sp.textContent = label;
        placeDim(sp, s.x, s.y + (footprintOf(p).d * m.pxPerM) / 2 + 6);
      });
      if (dims?.w && dims?.l) {
        const wTag = document.createElement("span");
        wTag.className = "dim-tag is-room";
        wTag.textContent = `Width: ${dims.w} m`;
        placeDim(wTag, m.cx, m.top + m.rlPx - 24);

        const lTag = document.createElement("span");
        lTag.className = "dim-tag is-room";
        lTag.textContent = `Length: ${dims.l} m`;
        placeDim(lTag, m.left + m.rwPx + 24, m.cy - 10);
      }
      dimsEl.hidden = false;
    } else {
      dimsEl.hidden = true;
    }
  }

  function select(i) {
    selected = i;
    const p = placed[i];
    if (!p || p.off || !card) {
      if (card) card.hidden = true;
      render();
      return;
    }
    const it = p.it;
    card.replaceChildren();
    const x = document.createElement("button");
    x.className = "card3d__x"; x.type = "button"; x.textContent = "×"; x.setAttribute("aria-label", "Close");
    x.onclick = () => { selected = -1; card.hidden = true; render(); };
    card.append(x);
    const h = document.createElement("h3"); h.textContent = `${String(i + 1).padStart(2, "0")}. ${it.name}`;
    const pr = document.createElement("p"); pr.className = "card3d__price"; pr.textContent = money ? money(it.price) : String(it.price);
    const why = document.createElement("p"); why.textContent = it.why || "";
    const where = document.createElement("p"); where.className = "card3d__where"; where.textContent = it.placement ? `Goes: ${it.placement}` : "";
    card.append(h, pr, why, where);
    if (it.shops?.length) {
      const sp = document.createElement("p"); sp.className = "card3d__shops";
      sp.append(Object.assign(document.createElement("b"), { textContent: `Buy in ${city}: ` }));
      it.shops.forEach((s, j) => {
        const a = Object.assign(document.createElement("a"), { href: s.url, textContent: s.name, target: "_blank", rel: "noopener noreferrer" });
        sp.append(a); if (j < it.shops.length - 1) sp.append(", ");
      });
      card.append(sp);
    }
    const links = document.createElement("div"); links.className = "card3d__links";
    (it.links || []).forEach(l => links.append(Object.assign(document.createElement("a"), { href: l.url, textContent: l.label, target: "_blank", rel: "noopener noreferrer" })));
    card.append(links);
    card.hidden = false;
    onSelect?.(i);
    render();
  }

  let drag = null;
  const ac = new AbortController(), on = { signal: ac.signal };

  canvas.addEventListener("pointerdown", e => {
    if (!moveMode || bareRoom) return;
    const r = canvas.getBoundingClientRect();
    const m = metric();
    const mx = (e.clientX - r.left - m.cx) / m.pxPerM;
    const mz = (e.clientY - r.top - m.cy) / m.pxPerM;
    const hit = [...placed].reverse().find(p => !p.off && !FIXED.has(p.type) && Math.abs(mx - p.x) <= footprintOf(p).w / 2 + 0.15 && Math.abs(mz - p.z) <= footprintOf(p).d / 2 + 0.15);
    if (!hit) { selected = -1; card.hidden = true; render(); return; }
    drag = { p: hit, dx: hit.x - mx, dz: hit.z - mz };
    canvas.setPointerCapture(e.pointerId);
    select(hit.i);
  }, on);

  canvas.addEventListener("pointermove", e => {
    if (!drag) return;
    const r = canvas.getBoundingClientRect();
    const m = metric();
    const mx = (e.clientX - r.left - m.cx) / m.pxPerM;
    const mz = (e.clientY - r.top - m.cy) / m.pxPerM;
    const fp = footprintOf(drag.p);
    drag.p.x = Math.min(spanW / 2 - fp.w / 2 - 0.1, Math.max(-spanW / 2 + fp.w / 2 + 0.1, mx + drag.dx));
    drag.p.z = Math.min(spanL / 2 - fp.d / 2 - 0.1, Math.max(-spanL / 2 + fp.d / 2 + 0.1, mz + drag.dz));
    onMoved?.();
    render();
  }, on);

  const endDrag = () => { drag = null; };
  canvas.addEventListener("pointerup", endDrag, on);
  canvas.addEventListener("pointercancel", endDrag, on);
  window.addEventListener("keydown", e => {
    if ((e.key === "r" || e.key === "R") && selected >= 0 && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) rotateSelected();
  }, on);

  const ro = new ResizeObserver(render);
  ro.observe(stage);
  requestAnimationFrame(render);

  function setWalls(side, back) { wallColors = [side, back || side]; render(); }
  function setFloor(f) { floorType = f || "oak"; render(); }
  function setLighting() {}
  function setCameraView() {}
  function rotateSelected() { if (selected >= 0 && placed[selected]) { placed[selected].rot += Math.PI / 4; onMoved?.(); render(); } }
  function toggleFullscreen() { const fs = stage.classList.toggle("is-fullscreen"); setTimeout(render, 60); return fs; }
  function toggleDimensions() { showDimensions = !showDimensions; render(); return showDimensions; }
  function toggleBare(force) { bareRoom = typeof force === "boolean" ? force : !bareRoom; if (bareRoom) card.hidden = true; render(); return bareRoom; }
  function setMoveMode(v) { moveMode = Boolean(v); stage.classList.toggle("is-moving", moveMode); }
  function resetLayout() { placed.forEach(p => { p.x = p.home.x; p.z = p.home.z; p.rot = p.home.rot; }); render(); }
  function snapshot(title, total) {
    render();
    const out = document.createElement("canvas");
    out.width = canvas.width; out.height = canvas.height;
    const x = out.getContext("2d");
    x.fillStyle = "#F4F1EA"; x.fillRect(0, 0, out.width, out.height);
    x.drawImage(canvas, 0, 0);
    x.fillStyle = "#1C1C19"; x.font = "600 18px Georgia, serif";
    x.fillText(["PlanHome 2D", title, total].filter(Boolean).join(" · "), 18, 28);
    return out.toDataURL("image/png");
  }

  return {
    select,
    upgradeItem() {},
    setWalls,
    setFloor,
    setLighting,
    setCameraView,
    getCameraView() { return "top"; },
    rotateSelected,
    toggleFullscreen,
    toggleDimensions,
    toggleBare,
    getSelected() { return selected; },
    snapshot,
    setMoveMode,
    resetLayout,
    setOff(i, off) { if (placed[i]) { placed[i].off = off; render(); } },
    dispose() { ac.abort(); alive = false; ro.disconnect(); pinsEl.replaceChildren(); card.hidden = true; dimsEl.remove(); }
  };
}
