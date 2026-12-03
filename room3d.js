// Results as a 2D plan (top view): each suggested item becomes a piece on the floor plan,
// with a numbered price pin. Click a pin (or a list item) to see price, why and where to buy.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Real 3D models (CC0, free for commercial use) from Poly Haven, loaded on demand.
// For production, download these and host them yourself (see README).
const REAL = {
  sofa: { id: "Sofa_01", w: 2.7, tint: true },
  chair: { id: "modern_arm_chair_01", w: 0.95 },
  coffeeTable: { id: "coffee_table_round_01", w: 1.15 },
  sideTable: { id: "side_table_01", w: 0.55 },
  nightstand: { id: "side_table_01", w: 0.5 },
  storage: { id: "modern_wooden_cabinet", w: 1.6 },
  bookcase: { id: "wooden_display_shelves_01", h: 2.2 },
  plant: { id: "potted_plant_02", h: 1.3 },
  pendant: { id: "modern_ceiling_lamp_01", h: 1.3, hang: true },
  mirror: { id: "ornate_mirror_01", h: 1.2, wall: true },
  bed: { id: "old_bed_frame", w: 2.0 },
  dining: { id: "dining_table", w: 1.8 },
  desk: { id: "metal_office_desk", w: 1.4 }
};
const cache = {};
function loadReal(id) {
  if (!cache[id]) {
    cache[id] = fetch(`https://api.polyhaven.com/files/${id}`)
      .then(r => r.json())
      .then(f => {
        const g = f.gltf["1k"].gltf;
        const inc = g.include || {};
        const mgr = new THREE.LoadingManager();
        mgr.setURLModifier(u => { for (const k in inc) if (u.endsWith(k)) return inc[k].url; return u; });
        return new GLTFLoader(mgr).loadAsync(g.url);
      })
      .then(gl => gl.scene);
  }
  return cache[id].then(sc => sc.clone(true));
}

let current = null; // one scene at a time

export function showRoom(stage, items, opts) {
  current?.dispose();
  current = build(stage, items, opts);
  return current;
}

// wall tones: [side wall, back wall]
export const TONES = {
  light: [0xefe9de, 0xe4dccc],
  warm: [0xd9c4a3, 0xb48a63],
  moody: [0x2b2b27, 0x4a5a3c]
};

function build(stage, items, { money, city, onSelect, walls, dims, onMoved }) {
  // room proportions from the real size (the longer side stays 6 units)
  const big = dims ? Math.max(dims.w, dims.l) : 1;
  const fx = dims ? Math.max(0.6, dims.w / big) : 1, fz = dims ? Math.max(0.6, dims.l / big) : 1;
  const canvas = stage.querySelector("canvas");
  const pinsEl = stage.querySelector("[data-pins]");
  const card = stage.querySelector("[data-card]");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  cam.position.set(9, 7.5, 9);
  cam.lookAt(0, 1.1, 0);
  // "Walk In": a real eye-level camera (things far away look smaller)
  const pcam = new THREE.PerspectiveCamera(70, 1, 0.05, 60);
  let walkYaw = 0.35, walkPitch = -0.08; // look a bit left, slightly down
  let camMode = "top"; // 2D plan only
  const view = () => (camMode === "walk" ? pcam : cam);
  const hemi = new THREE.HemisphereLight(0xfff8ec, 0x8a7d66, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(6, 10, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 4;          // softer shadow edges
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  scene.add(sun);

  const room = new THREE.Group();
  scene.add(room);

  // ---------- evening warm glow lights ----------
  const eveningLights = new THREE.Group();
  room.add(eveningLights);

  // ---------- helpers ----------
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const shade = m => { m.castShadow = m.receiveShadow = true; return m; };
  const box = (w, h, d, c, x = 0, y = 0, z = 0) => { const m = shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c))); m.position.set(x, y, z); return m; };
  const cyl = (rt, rb, h, c, x = 0, y = 0, z = 0, s = 24) => { const m = shade(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, s), mat(c))); m.position.set(x, y, z); return m; };
  const G = (...p) => { const g = new THREE.Group(); p.forEach(x => g.add(x)); return g; };
  // soft rounded boxes make the simple shapes read as real furniture
  const rb = (w, h, d, c, x = 0, y = 0, z = 0, r = 0.06) => { const m = shade(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), mat(c))); m.position.set(x, y, z); return m; };
  const tone = (c, l) => new THREE.Color(c).offsetHSL(0, 0, l).getHex();
  const legs = (w, d, h, c = 0x3a2c20, r = 0.03) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => cyl(r, r * 0.8, h, c, a * w / 2, h / 2 + 0.1, b * d / 2, 10));

  // shell (logo colors)
  const FLOORS = {
    oak: 0xd8cbb3,
    walnut: 0x5a412c,
    parquet: 0xb58957,
    tile: 0xdedcd6
  };
  const floorMesh = box(6 * fx, 0.2, 6 * fz, 0xd8cbb3, 0, 0, 0);
  room.add(floorMesh);

  // 1-meter floor measurement grid guide
  const gridHelper = new THREE.GridHelper(6, 6, 0xb4a896, 0xd0c7b6);
  gridHelper.scale.set(fx, 1, fz); // same size as the floor, never sticking out
  gridHelper.position.set(0, 0.105, 0);
  gridHelper.material.opacity = 0.35;
  gridHelper.material.transparent = true;
  room.add(gridHelper);

  const sideWall = box(0.2, 4, 6 * fz, 0x2b2b27, -3 * fx - 0.1, 2, 0);
  const backWall = box(6 * fx + 0.2, 4, 0.2, 0x4a5a3c, -0.1, 2, -3 * fz - 0.1);
  room.add(sideWall, backWall);
  const frontWall = box(6 * fx + 0.2, 4, 0.2, 0x4a5a3c, -0.1, 2, 3 * fz + 0.1);
  const rightWall = box(0.2, 4, 6 * fz + 0.4, 0x2b2b27, 3 * fx + 0.1, 2, 0);
  frontWall.visible = rightWall.visible = false; // open sides in the 3D views, closed when you walk in
  room.add(frontWall, rightWall);
  room.add(box(0.05, 1.62, 1.82, 0x1c1c19, -3 * fx, 2.3, 0.9 * fz)); // window frame
  room.add(box(0.06, 1.5, 1.7, 0xdfe7e6, -3 * fx + 0.02, 2.3, 0.9 * fz)); // glass

  function setWalls(side, back) {
    sideWall.material.color.set(side);
    backWall.material.color.set(back ?? side);
    rightWall.material.color.set(side);
    frontWall.material.color.set(back ?? side);
  }
  setWalls(...(walls || TONES.moody));

  function setFloor(key) {
    const col = FLOORS[key] || FLOORS.oak;
    floorMesh.material.color.set(col);
  }

  function setLighting(mode) {
    const isNight = mode === "night";
    sun.intensity = isNight ? 0.25 : 1.5;
    sun.color.set(isNight ? 0x8ba2c4 : 0xffffff);
    hemi.intensity = isNight ? 0.35 : 1.25;
    hemi.color.set(isNight ? 0x485870 : 0xfff8ec);
    eveningLights.children.forEach(l => (l.intensity = isNight ? 2.6 : 0));
    stage.classList.toggle("is-night", isNight);
  }

  // ---------- colour from the item name ----------
  const COLORS = [
    [/olive|sage|green|velvet green|emerald/, 0x6f8a3e], [/navy|blue|teal/, 0x3d5a80], [/pink|blush|rose/, 0xd97ca0],
    [/yellow|mustard|ochre/, 0xe3b341], [/terracotta|rust|orange/, 0xc4673f], [/black|charcoal/, 0x2a2a28],
    [/grey|gray|stone/, 0x9a9a94], [/white|ivory/, 0xf2efe8], [/cream|beige|linen|wool|boucl/, 0xe8dfcc],
    [/walnut|dark wood|brown|leather/, 0x6b4a33], [/oak|wood|pine|bamboo|rattan|cane/, 0xb98a5a], [/brass|gold/, 0xc9a24a]
  ];
  function colorOf(it, fallback) {
    const t = `${it.name} ${it.category}`.toLowerCase();
    for (const [re, c] of COLORS) if (re.test(t)) return c;
    return fallback;
  }

  // ---------- simple models ----------
  const MODELS = {
    sofa: c => G(
      ...legs(2.4, 0.75, 0.12),
      rb(2.6, 0.3, 0.95, c, 0, 0.37, 0.02, 0.05),                       // base
      ...[-0.86, 0, 0.86].map(x => rb(0.84, 0.16, 0.78, tone(c, 0.05), x, 0.6, 0.08, 0.07)),   // seat cushions
      rb(2.6, 0.62, 0.22, c, 0, 0.78, -0.37, 0.07),                     // back
      ...[-0.86, 0, 0.86].map(x => rb(0.82, 0.42, 0.16, tone(c, 0.04), x, 0.86, -0.22, 0.07)), // back cushions
      rb(0.22, 0.55, 0.95, c, -1.3, 0.55, 0.02, 0.08), rb(0.22, 0.55, 0.95, c, 1.3, 0.55, 0.02, 0.08)),
    bed: c => G(
      ...legs(1.9, 2.2, 0.12, 0x6b4a33),
      rb(2.0, 0.28, 2.3, 0xb98a5a, 0, 0.36, 0.05, 0.04),                 // frame
      rb(1.9, 0.24, 2.15, 0xf6f3ec, 0, 0.62, 0.08, 0.08),                // mattress
      rb(1.96, 0.08, 1.45, c, 0, 0.77, 0.45, 0.04),                      // duvet
      rb(0.66, 0.14, 0.42, 0xffffff, -0.45, 0.8, -0.78, 0.07), rb(0.66, 0.14, 0.42, 0xffffff, 0.45, 0.8, -0.78, 0.07),
      rb(2.06, 1.1, 0.14, c, 0, 0.75, -1.12, 0.06)),                     // headboard
    rug: c => G(box(3.2, 0.03, 2.2, c, 0, 0.115, 0), box(2.95, 0.034, 1.95, tone(c, 0.05), 0, 0.117, 0)),
    coffeeTable: c => G(cyl(0.6, 0.6, 0.06, c, 0, 0.5, 0, 40),
      ...[0, 2.09, 4.19].map(a => cyl(0.035, 0.03, 0.4, tone(c, -0.1), Math.cos(a) * 0.38, 0.27, Math.sin(a) * 0.38, 10)),
      rb(0.32, 0.06, 0.24, 0x3f4e33, -0.15, 0.56, 0.05, 0.01), cyl(0.07, 0.05, 0.2, 0xf2efe8, 0.2, 0.63, -0.1, 16)),
    nightstand: c => MODELS.sideTable(c),
    sideTable: c => G(...legs(0.42, 0.34, 0.12, tone(c, -0.15), 0.02), rb(0.5, 0.48, 0.42, c, 0, 0.46, 0, 0.03),
      box(0.4, 0.015, 0.01, tone(c, -0.2), 0, 0.5, 0.215), cyl(0.012, 0.012, 0.03, 0x1c1c19, 0, 0.42, 0.22, 8)),
    chair: c => G(...legs(0.56, 0.56, 0.36, 0x3a2c20, 0.025), rb(0.7, 0.14, 0.68, c, 0, 0.52, 0, 0.05),
      rb(0.7, 0.55, 0.12, c, 0, 0.84, -0.3, 0.05), rb(0.12, 0.28, 0.6, c, -0.33, 0.72, 0, 0.04), rb(0.12, 0.28, 0.6, c, 0.33, 0.72, 0, 0.04)),
    dining: c => G(box(1.8, 0.07, 1, c, 0, 0.85, 0), box(0.08, 0.75, 0.08, c, -0.8, 0.47, -0.4), box(0.08, 0.75, 0.08, c, 0.8, 0.47, -0.4), box(0.08, 0.75, 0.08, c, -0.8, 0.47, 0.4), box(0.08, 0.75, 0.08, c, 0.8, 0.47, 0.4)),
    desk: c => G(rb(1.5, 0.06, 0.7, c, 0, 0.85, 0, 0.02), box(0.06, 0.75, 0.7, c, -0.72, 0.47, 0), box(0.06, 0.75, 0.7, c, 0.72, 0.47, 0)),
    shelf: c => G(box(0.32, 0.07, 1.6, c, 0, 0, 0), box(0.22, 0.38, 0.09, 0xc47a52, 0, 0.23, -0.5), box(0.22, 0.32, 0.09, 0xf4f1ea, 0, 0.2, -0.38), box(0.22, 0.42, 0.09, 0x3f4e33, 0, 0.25, -0.26),
      cyl(0.07, 0.06, 0.16, 0xe8dfcc, 0, 0.12, 0.45, 14)),
    bookcase: c => G(rb(0.45, 2.2, 1.2, c, 0, 1.2, 0, 0.02),
      ...[0.55, 1.05, 1.55].map(y => box(0.4, 0.035, 1.1, tone(c, 0.08), 0.03, y, 0)),
      ...[0.55, 1.05, 1.55].flatMap((y, r) => [0xc47a52, 0x3f4e33, 0xe8dfcc, 0x6b4a33].map((col, k) => box(0.26, 0.3 - (k % 2) * 0.06, 0.07, col, 0.05, y + 0.17, -0.42 + k * 0.09 + r * 0.25)))),
    pendant: c => G(cyl(0.015, 0.015, 1.1, 0x1c1c19, 0, 0.7, 0, 6),
      (() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 16), new THREE.MeshStandardMaterial({ color: c, emissive: 0xf6d9a0, emissiveIntensity: 0.5, roughness: 1 })); return m; })()),
    floorLamp: c => G(cyl(0.2, 0.22, 0.04, 0x2a2a28, 0, 0.12, 0), cyl(0.025, 0.025, 1.6, 0x2a2a28, 0, 0.9, 0, 8),
      (() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 0.38, 28, 1, true), new THREE.MeshStandardMaterial({ color: c, emissive: 0xf6d9a0, emissiveIntensity: 0.45, side: THREE.DoubleSide, roughness: 1 })); m.position.y = 1.78; m.castShadow = true; return m; })()),
    plant: () => G(cyl(0.24, 0.18, 0.46, 0xc47a52, 0, 0.33, 0, 24), cyl(0.22, 0.22, 0.03, 0x4a3727, 0, 0.55, 0, 24),
      cyl(0.02, 0.025, 0.5, 0x5b4630, 0, 0.8, 0, 6),
      ...[[0, 1.15, 0, 0.42, 0x5e7f45], [0.22, 0.95, 0.1, 0.3, 0x6f8f52], [-0.2, 0.98, -0.12, 0.32, 0x4f6e3a], [0.05, 1.4, -0.05, 0.28, 0x6a8a4c]]
        .map(([x, y, z, r, col]) => { const m = shade(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat(col))); m.position.set(x, y, z); return m; })),
    art: c => G(box(0.06, 1, 0.8, 0x1c1c19, 0, 0, 0), box(0.07, 0.86, 0.66, c, 0.01, 0, 0)),
    mirror: () => G((() => { const m = cyl(0.5, 0.5, 0.05, 0xc9a24a, 0, 0, 0, 40); m.rotation.z = Math.PI / 2; return m; })(),
      (() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.06, 40), new THREE.MeshStandardMaterial({ color: 0xdfe6ea, metalness: 0.6, roughness: 0.15 })); m.rotation.z = Math.PI / 2; m.position.x = 0.01; return m; })()),
    curtains: c => G(...[-0.95, 0.95].flatMap(z => [-0.16, 0, 0.16].map(dz => rb(0.08, 2.6, 0.2, c, 0, 0, z + dz, 0.04))), box(0.06, 0.04, 2.6, 0x1c1c19, 0.02, 1.32, 0)),
    cushions: c => G(rb(0.5, 0.42, 0.15, c, -0.4, 0, 0, 0.07), rb(0.5, 0.42, 0.15, 0xe3c451, 0.4, 0, 0, 0.07)),
    storage: c => G(...legs(1.5, 0.38, 0.12, tone(c, -0.2), 0.025), rb(1.6, 0.6, 0.45, c, 0, 0.52, 0, 0.03),
      box(0.01, 0.52, 0.01, tone(c, -0.2), 0, 0.52, 0.226), ...[-0.12, 0.12].map(x => cyl(0.012, 0.012, 0.08, 0x1c1c19, x, 0.55, 0.23, 8))),
    wardrobe: c => G(rb(1.2, 2.05, 0.6, c, 0, 1.13, 0, 0.03), box(0.01, 1.95, 0.01, tone(c, -0.2), 0, 1.13, 0.301),
      ...[-0.07, 0.07].map(x => box(0.02, 0.3, 0.03, 0x1c1c19, x, 1.2, 0.31))),
    generic: c => G(rb(0.7, 0.7, 0.7, c, 0, 0.45, 0, 0.06))
  };


  // type -> where it goes in the room  [x, y, z, rotationY]
  const SLOTS = {
    sofa: [[0.2, 0, -2.25, 0]], bed: [[0.2, 0, -1.6, 0]], rug: [[0.3, 0, -0.6, 0]],
    coffeeTable: [[0.3, 0, -0.6, 0]], sideTable: [[-1.65, 0, -2.3, 0], [2.0, 0, -2.3, 0]],
    chair: [[-1.7, 0, 0.6, Math.PI / 3], [1.9, 0, 0.6, -Math.PI / 3]], dining: [[0.6, 0, 1.2, 0]], desk: [[-2.55, 0, 1.5, Math.PI / 2]],
    shelf: [[-2.82, 2.05, -1.4, 0]], bookcase: [[-2.7, 0, -0.6, 0]], pendant: [[0.3, 2.75, -0.6, 0]],
    floorLamp: [[2.4, 0, -2.4, 0], [-2.4, 0, 2.2, 0]], plant: [[-2.4, 0, -2.45, 0], [2.4, 0, 1.8, 0]],
    art: [[0.2, 2.3, -2.95, -Math.PI / 2]], mirror: [[-2.95, 1.8, 2.0, 0]], curtains: [[-2.95, 1.6, 0.9, 0]],
    cushions: [[0.2, 0.75, -2.45, 0]], storage: [[2.0, 0, -2.6, 0], [-2.6, 0, 0.2, Math.PI / 2]],
    wardrobe: [[-2.38, 0, -2.6, 0], [2.38, 0, -2.6, 0]], // back corners, so it never hides the bed
    nightstand: [[-1.2, 0, -2.45, 0], [1.6, 0, -2.45, 0]], // right next to the bed's headboard
    generic: [[1.6, 0, 1.6, 0], [-1, 0, 2, 0], [2.3, 0, 0.2, 0], [0, 0, 2.3, 0]]
  };
  const TYPES = [
    ["sofa", /sofa|couch|sectional|loveseat/], ["bed", /\bbed\b|bed frame|headboard/], ["rug", /rug|carpet|runner/],
    ["coffeeTable", /coffee table/], ["nightstand", /nightstand|night stand|bedside/], ["sideTable", /side table|end table/], ["dining", /dining table|kitchen table/],
    ["desk", /desk|workstation/], ["chair", /chair|stool|pouf|ottoman|bench/], ["bookcase", /bookcase|bookshelf|shelving unit/],
    ["shelf", /shelf|shelves/], ["pendant", /pendant|ceiling|chandelier/], ["floorLamp", /lamp|light|lighting/],
    ["plant", /plant|tree|botanical/], ["mirror", /mirror/], ["art", /print|poster|art|painting|frame|canvas/],
    ["curtains", /curtain|drape|blind/], ["cushions", /cushion|pillow|throw/], ["wardrobe", /wardrobe|closet|armoire/], ["storage", /cabinet|sideboard|dresser|storage|console|tv stand|wardrobe/]
  ];
  const typeOf = it => {
    const t = `${it.name} ${it.category}`.toLowerCase();
    for (const [k, re] of TYPES) if (re.test(t)) return k;
    return "generic";
  };

  // ---------- place items ----------
  const used = {};
  const placed = items.map((it, i) => {
    let type = typeOf(it);
    const list = SLOTS[type];
    let n = used[type] || 0;
    if (n >= list.length) { type = "generic"; n = used.generic || 0; }
    used[type] = n + 1;
    const [sx, y, sz, ry] = SLOTS[type][n % SLOTS[type].length];
    // wall pieces stay on their wall; everything else moves with the room's proportions
    const x = sx <= -2.5 ? sx + 3 * (1 - fx) : sx * fx, z = sz <= -2.2 ? sz + 3 * (1 - fz) : sz * fz;
    const g = MODELS[type](colorOf(it, type === "rug" ? 0xefe8d8 : 0xb98a5a));
    g.position.set(x, y, z);
    g.rotation.y = ry;
    g.visible = false;
    room.add(g);
    const bb = new THREE.Box3().setFromObject(g);
    const anchor = type === "rug"
      ? new THREE.Vector3(bb.max.x - 0.4, bb.max.y, bb.max.z - 0.3) // front corner, away from the table
      : new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y + 0.45, (bb.min.z + bb.max.z) / 2); // pin floats above the piece
    return { it, i, g, type, baseY: y, anchor, mats: [], home: new THREE.Vector3(x, y, z) };
  });
  const collect = p => { p.mats = []; p.g.traverse(o => o.material && p.mats.push(o.material)); };
  placed.forEach(collect);

  // swap simple shapes for real models when they arrive (keeps working if offline)
  let alive = true;
  placed.forEach(p => {
    const spec = REAL[p.type];
    if (!spec) return;
    loadReal(spec.id).then(obj => {
      if (!alive) return;
      const b = new THREE.Box3().setFromObject(obj), sz = new THREE.Vector3();
      b.getSize(sz);
      obj.scale.setScalar(spec.h ? spec.h / sz.y : spec.w / Math.max(sz.x, sz.z));
      const b2 = new THREE.Box3().setFromObject(obj);
      const cx = (b2.min.x + b2.max.x) / 2, cz = (b2.min.z + b2.max.z) / 2;
      const y = spec.hang ? 3.9 - p.baseY - b2.max.y : spec.wall ? -(b2.min.y + b2.max.y) / 2 : 0.1 - b2.min.y;
      obj.position.set(-cx, y, -cz);
      const tint = spec.tint ? colorOf(p.it, null) : null;
      obj.traverse(o => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        if (tint !== null) { o.material = o.material.clone(); o.material.color.setHex(tint); }
      });
      p.g.clear();
      p.g.add(obj);
      collect(p);
      const bb = new THREE.Box3().setFromObject(p.g);
      const c = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y + 0.45, (bb.min.z + bb.max.z) / 2);
      p.anchor.copy(room.worldToLocal(c));
      p.real = true;
      if (selected === p.i) select(p.i);
    }).catch(() => {}); // stays as simple shape
  });

  // Replace a simple shape with a real GLB model of the product (same slot, same
  // footprint, so pins, drag, reset and snapshot keep working). Keeps the box on failure.
  function upgradeItem(i, glbUrl) {
    const p = placed[i];
    if (!p || !alive || p.upgrading || !/^https:\/\//i.test(String(glbUrl || ""))) return Promise.resolve(false);
    p.upgrading = true;
    return new GLTFLoader().loadAsync(glbUrl).then(gl => {
      p.upgrading = false;
      if (!alive || p.off) return false;
      const obj = gl.scene;
      // match the box's footprint: all placement maths was done for that size
      const b = new THREE.Box3().setFromObject(p.g);
      const target = new THREE.Vector3(); b.getSize(target);
      const nb = new THREE.Box3().setFromObject(obj);
      const src = new THREE.Vector3(); nb.getSize(src);
      const s = src.y > 0.05 ? target.y / src.y
        : Math.max(target.x, target.y, target.z) / Math.max(src.x, src.y, src.z || 1);
      obj.scale.setScalar(s);
      const nb2 = new THREE.Box3().setFromObject(obj);
      const c = new THREE.Vector3(); nb2.getCenter(c);
      const bc = new THREE.Vector3(); b.getCenter(bc);
      obj.position.set(
        (bc.x - p.g.position.x) - c.x,
        (b.min.y - p.g.position.y) - nb2.min.y, // sit exactly where the box sat
        (bc.z - p.g.position.z) - c.z
      );
      obj.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
      p.g.clear();
      p.g.add(obj);
      collect(p);
      placed.forEach(q => q.mats.forEach(m => { if (m.emissive && m.emissiveIntensity > 0) m.userData.lamp = true; }));
      const bb = new THREE.Box3().setFromObject(p.g);
      const ctr = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y + 0.45, (bb.min.z + bb.max.z) / 2);
      p.anchor.copy(room.worldToLocal(ctr));
      p.real = true;
      if (selected === p.i) select(p.i);
      return true;
    }).catch(() => { p.upgrading = false; return false; }); // any failure: the simple shape stays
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
    b.hidden = true;
    pinsEl.append(b);
    p.pin = b;
  });

  // ---------- one item on its own (separate view) ----------
  const solo = (() => {
    const c = document.createElement("canvas");
    c.className = "card3d__solo";
    c.setAttribute("role", "img");
    let r = null; const sc = new THREE.Scene(); let obj = null;
    sc.add(new THREE.HemisphereLight(0xffffff, 0x8a7d66, 1.6));
    const l = new THREE.DirectionalLight(0xffffff, 1.4); l.position.set(3, 5, 4); sc.add(l);
    const cm = new THREE.PerspectiveCamera(30, 1.6, 0.1, 100);
    return {
      canvas: c,
      show(g) {
        if (!r) { try { r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true }); r.setPixelRatio(Math.min(devicePixelRatio, 2)); } catch { return; } }
        if (obj) sc.remove(obj);
        obj = g.clone(true);
        obj.position.set(0, 0, 0); obj.rotation.set(0, 0, 0); obj.visible = true;
        const holder = new THREE.Group(); holder.add(obj); sc.add(holder);
        const b = new THREE.Box3().setFromObject(holder), ctr = new THREE.Vector3(), sz = new THREE.Vector3();
        b.getCenter(ctr); b.getSize(sz);
        obj.position.sub(ctr);
        obj = holder;
        const d = Math.max(sz.x, sz.y, sz.z) * 2.6;
        cm.position.set(d * 0.6, d * 0.45, d * 0.85); cm.lookAt(0, 0, 0);
        c.setAttribute("aria-label", "3D view of " + (items[selected]?.name || "item"));
      },
      tick(t) {
        if (!r || !obj || !c.isConnected) return;
        const w = c.clientWidth, h = c.clientHeight;
        if (w && (c.width !== Math.round(w * r.getPixelRatio()))) { r.setSize(w, h, false); cm.aspect = w / h; cm.updateProjectionMatrix(); }
        obj.rotation.y = reduce ? 0.5 : t / 1600;
        r.render(sc, cm);
      },
      dispose() { r?.dispose(); }
    };
  })();

  // ---------- detail card ----------
  let selected = -1;
  function select(i) {
    selected = i;
    placed.forEach(p => {
      const on = p.i === i;
      p.pin.classList.toggle("is-on", on);
      p.mats.forEach(m => { if (m.emissive && !m.userData.lamp) m.emissive.setHex(on ? 0x2f3b1f : 0x000000); });
    });
    const it = items[i];
    card.replaceChildren();
    const media = document.createElement("div");
    media.className = "card3d__media" + (it.photo ? "" : " is-single");
    media.append(solo.canvas);
    if (it.photo) {
      const fig = document.createElement("figure");
      const img = Object.assign(document.createElement("img"), { src: it.photo.url, alt: it.real ? `Product photo: ${it.name}` : `Photo of a similar ${it.name}`, loading: "lazy", width: 400, height: 400 });
      const cap = document.createElement("figcaption");
      if (it.real && it.product) {
        cap.append("Real product · ", Object.assign(document.createElement("a"), { href: it.product.url, textContent: it.product.shop || "View product", target: "_blank", rel: "noopener noreferrer" }));
      } else {
        cap.append("Similar look · ", Object.assign(document.createElement("a"), { href: it.photo.byUrl, textContent: it.photo.by, target: "_blank", rel: "noopener noreferrer" }),
          " / ", Object.assign(document.createElement("a"), { href: it.photo.siteUrl, textContent: "Unsplash", target: "_blank", rel: "noopener noreferrer" }));
      }
      fig.append(img, cap);
      media.append(fig);
    }
    card.append(media);
    solo.show(placed[i].g);
    const h = document.createElement("h3"); h.textContent = it.name;
    const pr = document.createElement("p"); pr.className = "card3d__price"; pr.textContent = money(it.price);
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
  }
  // mark lamp materials so highlight doesn't kill their glow
  placed.forEach(p => p.mats.forEach(m => { if (m.emissive && m.emissiveIntensity > 0) m.userData.lamp = true; }));

  // attach evening point lights to light sources
  placed.forEach(p => {
    if (p.type === "pendant" || p.type === "floorLamp") {
      const pl = new THREE.PointLight(0xffb259, 0, 7, 1.2);
      pl.position.set(p.anchor.x, p.baseY + (p.type === "pendant" ? 0.3 : 1.7), p.anchor.z);
      eveningLights.add(pl);
      p.eveningLight = pl;
    }
  });
  if (!eveningLights.children.length) {
    const fallbackPl = new THREE.PointLight(0xffb259, 0, 9, 1.2);
    fallbackPl.position.set(0, 2.5, 0);
    eveningLights.add(fallbackPl);
  }

  // ---------- camera views & orbit state ----------
  let orbitYaw = 0, orbitPitch = 0;
  let isOrbiting = false, orbitStart = { x: 0, y: 0, yaw: 0, pitch: 0 };
  let zoomLevel = 1.0;
  const dimsEl = document.createElement("div");
  dimsEl.className = "room3d__dims";
  stage.appendChild(dimsEl);
  let showDimensions = false;

  // ---------- size ----------
  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const a = w / h;
    const roomScale = Math.max(fx, fz); // smaller rooms get a closer camera
    const baseS = ((a > 1.3 ? 3.15 : 3.9) * (0.55 + 0.45 * roomScale)) / zoomLevel;
    const off = (a > 1.3 && camMode !== "top" && camMode !== "walk") ? baseS * 0.55 : 0;
    Object.assign(cam, { left: -baseS * a - off, right: baseS * a - off, top: baseS, bottom: -baseS });
    if (camMode === "top") {
      cam.up.set(0, 0, -1);
      cam.position.set(0, 14, 0);
      cam.lookAt(0, 0, 0);
    } else if (camMode === "walk") {
      aimWalk();
    } else {
      cam.up.set(0, 1, 0);
      cam.position.set(9, 7.5, 9);
      cam.lookAt(0, 1.1, 0);
    }
    cam.updateProjectionMatrix();
    pcam.aspect = a;
    pcam.fov = Math.max(45, Math.min(85, 70 / zoomLevel));
    pcam.updateProjectionMatrix();
  };
  // eye height 1.6 m, standing near the open side of the room; turning moves the camera, not the room
  function aimWalk() {
    const eye = 1.6; // furniture is modelled in metres, so eye level is 1.6
    pcam.position.set(0.6 * fx, eye, 2.3 * fz);   // inside the walls (room spans ±3)
    const cp = Math.cos(walkPitch);
    pcam.lookAt(pcam.position.x - Math.sin(walkYaw) * cp, eye + Math.sin(walkPitch), pcam.position.z - Math.cos(walkYaw) * cp);
  }
  const ro = new ResizeObserver(fit);
  ro.observe(stage);
  ro.observe(canvas);
  fit();

  // ---------- animate ----------
  const STEP = 450, DROP = 750;
  let t0 = performance.now(), bareRoom = false;
  const ease = t => { const c = 1.6; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
  const v = new THREE.Vector3();
  let raf = 0, done = false, lastPts = [];
  function frame(now) {
    raf = requestAnimationFrame(frame);
    placed.forEach((p, i) => {
      if (p.off || bareRoom) { p.g.visible = false; p.pin.hidden = true; return; }
      const t = reduce ? 1 : (now - t0 - i * STEP) / DROP;
      if (t < 0) return;
      const k = Math.min(1, t);
      p.g.visible = true;
      p.g.position.y = p.baseY + 3.5 * (1 - ease(k));
      if (k === 1 && p.pin.hidden) p.pin.hidden = false;
    });
    if (!done && placed.every(p => p.off || !p.pin.hidden)) { done = true; if (selected < 0 && placed.length) select(0); }
    const idleSway = (reduce || isOrbiting || drag || camMode === "top" || camMode === "walk") ? 0 : Math.sin(now / 3000) * 0.04;
    room.rotation.y = camMode === "walk" ? 0 : orbitYaw + (reduce ? 0 : idleSway);
    room.rotation.x = camMode === "walk" ? 0 : orbitPitch;
    room.updateMatrixWorld();
    renderer.render(scene, view());
    solo.tick(now);
    // move pins to their item on screen
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const pts = [];
    placed.forEach(p => {
      if (p.pin.hidden) return;
      v.copy(p.anchor).applyMatrix4(room.matrixWorld).project(view());
      pts.push({ p, x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h });
    });
    // keep pins from covering each other: push overlapping ones down
    pts.sort((a, b) => b.y - a.y);
    for (let i = 0; i < pts.length; i++)
      for (let j = 0; j < i; j++)
        if (Math.abs(pts[i].x - pts[j].x) < 110 && Math.abs(pts[i].y - pts[j].y) < 38) pts[i].y = pts[j].y - 38;
    // pins behind the walk-in camera are hidden
    if (camMode === "walk") pts.forEach(q => { const d = new THREE.Vector3().copy(q.p.anchor).applyMatrix4(room.matrixWorld).sub(pcam.position); q.behind = d.dot(pcam.getWorldDirection(new THREE.Vector3())) < 0; });
    pts.forEach(q => { q.p.pin.style.visibility = q.behind ? "hidden" : ""; q.y = Math.max(q.y, 42); q.x = Math.min(Math.max(q.x, 50), w - 50); }); // keep tags inside the view
    lastPts = pts;
    pts.forEach(({ p, x, y }) => (p.pin.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`));

    // 3D dimensions overlay
    if (showDimensions && w > 0) {
      dimsEl.replaceChildren();
      placed.forEach(p => {
        if (p.off || !p.g.visible) return;
        // real size from the plan (AI or product page), never the size of the 3D block
        const label = p.it.size || p.it.product?.sizeText || "";
        if (!label) return;
        v.copy(p.anchor).applyMatrix4(room.matrixWorld).project(view());
        const sx = (v.x + 1) / 2 * w;
        const sy = (1 - v.y) / 2 * h;
        const sp = document.createElement("span");
        sp.className = "dim-tag";
        sp.textContent = label;
        sp.style.left = `${sx}px`;
        sp.style.top = `${sy + 18}px`;
        dimsEl.appendChild(sp);
      });
      if (!dims) { dimsEl.hidden = false; return; } // no room size given: no room labels
      const rwM = String(dims.w), rlM = String(dims.l);
      v.set(0, 0.1, 3 * fz).applyMatrix4(room.matrixWorld).project(view());
      const rTag1 = document.createElement("span");
      rTag1.className = "dim-tag is-room";
      rTag1.textContent = `Width: ${rwM} m`;
      rTag1.style.left = `${(v.x + 1) / 2 * w}px`;
      rTag1.style.top = `${(1 - v.y) / 2 * h + 20}px`;
      dimsEl.appendChild(rTag1);

      v.set(3 * fx, 0.1, 0).applyMatrix4(room.matrixWorld).project(view());
      const rTag2 = document.createElement("span");
      rTag2.className = "dim-tag is-room";
      rTag2.textContent = `Length: ${rlM} m`;
      rTag2.style.left = `${(v.x + 1) / 2 * w + 20}px`;
      rTag2.style.top = `${(1 - v.y) / 2 * h}px`;
      dimsEl.appendChild(rTag2);
      dimsEl.hidden = false;
    } else {
      dimsEl.hidden = true;
    }
  }
  raf = requestAnimationFrame(frame);

  // ---------- move furniture (drag on the floor, or arrow keys) ----------
  const FIXED = ["art", "mirror", "shelf", "curtains", "pendant", "cushions"];
  const movable = p => !FIXED.includes(p.type) && !p.off && p.g.visible;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
  let moveMode = matchMedia("(pointer: fine)").matches; // mouse: always on; touch: after "Move items"
  let drag = null;
  const ac = new AbortController(), on = { signal: ac.signal }; // removed on dispose
  const hitAt = e => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, view());
  };
  const pick = e => {
    hitAt(e);
    const cands = placed.filter(movable);
    const hits = ray.intersectObjects(cands.map(p => p.g), true);
    if (!hits.length) return null;
    let o = hits[0].object;
    return cands.find(p => { let x = o; while (x) { if (x === p.g) return true; x = x.parent; } return false; }) || null;
  };
  const floorPoint = e => { hitAt(e); const pt = new THREE.Vector3(); return ray.ray.intersectPlane(floorPlane, pt) ? room.worldToLocal(pt) : null; };
  const shift = (q, dx, dz) => {
    q.anchor.x += dx; q.anchor.z += dz;
    q.g.position.x += dx; q.g.position.z += dz;
    if (q.eveningLight) { q.eveningLight.position.x += dx; q.eveningLight.position.z += dz; }
  };
  function moveTo(p, x, z) {
    // keep the whole piece on the floor, not just its centre
    const b = new THREE.Box3().setFromObject(p.g), half = new THREE.Vector3();
    b.getSize(half).multiplyScalar(0.5);
    const mx = Math.max(0.05, 3 * fx - half.x - 0.02), mz = Math.max(0.05, 3 * fz - half.z - 0.02);
    const nx = Math.max(-mx, Math.min(mx, x)), nz = Math.max(-mz, Math.min(mz, z));
    const dx = nx - p.g.position.x, dz = nz - p.g.position.z;
    shift(p, dx, dz);
    if (p.type === "sofa" || p.type === "bed") placed.filter(q => q.type === "cushions").forEach(q => shift(q, dx, dz)); // cushions ride along
    onMoved?.();
  }
  function rotateSelected(rad = Math.PI / 4) {
    const p = placed[selected];
    if (!p || !movable(p)) return;
    p.g.rotation.y = (p.g.rotation.y + rad) % (Math.PI * 2);
    onMoved?.();
  }
  canvas.addEventListener("pointerdown", e => {
    const p = pick(e);
    if (p && moveMode) {
      const pt = floorPoint(e);
      if (pt) {
        drag = { p, off: new THREE.Vector3(p.g.position.x - pt.x, 0, p.g.position.z - pt.z), sx: e.clientX, sy: e.clientY, moved: false };
        canvas.setPointerCapture(e.pointerId);
        stage.classList.add("is-dragging");
        e.preventDefault();
        return;
      }
    }
    // Orbit background
    if (e.button === 0 && camMode !== "top") {
      isOrbiting = true;
      orbitStart = camMode === "walk"
        ? { x: e.clientX, y: e.clientY, yaw: walkYaw, pitch: walkPitch }
        : { x: e.clientX, y: e.clientY, yaw: orbitYaw, pitch: orbitPitch };
      canvas.setPointerCapture(e.pointerId);
      stage.classList.add("is-orbiting");
    }
  }, on);
  canvas.addEventListener("pointermove", e => {
    if (drag) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
      const pt = floorPoint(e);
      if (pt && drag.moved) moveTo(drag.p, pt.x + drag.off.x, pt.z + drag.off.z);
      return;
    }
    if (isOrbiting && camMode === "walk") {
      // look around: drag right = turn right, drag up = look up
      walkYaw = orbitStart.yaw - (e.clientX - orbitStart.x) * 0.006;
      walkPitch = Math.max(-0.6, Math.min(0.5, orbitStart.pitch + (e.clientY - orbitStart.y) * 0.004));
      aimWalk();
      return;
    }
    if (isOrbiting) {
      const dx = (e.clientX - orbitStart.x) * 0.007;
      const dy = (e.clientY - orbitStart.y) * 0.004;
      orbitYaw = orbitStart.yaw + dx;
      if (camMode !== "top") {
        orbitPitch = Math.max(camMode === "walk" ? -0.2 : -0.45, Math.min(camMode === "walk" ? 0.35 : 0.5, orbitStart.pitch + dy));
      }
      return;
    }
    if (moveMode && e.pointerType === "mouse") stage.classList.toggle("is-moving", Boolean(pick(e)));
  }, on);
  const endDragOrOrbit = () => {
    if (drag) {
      if (!drag.moved) select(drag.p.i); // a click on a piece shows its details
      drag = null;
      stage.classList.remove("is-dragging");
    }
    if (isOrbiting) {
      isOrbiting = false;
      stage.classList.remove("is-orbiting");
    }
  };
  canvas.addEventListener("pointerup", endDragOrOrbit, on);
  canvas.addEventListener("pointercancel", endDragOrOrbit, on);
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    zoomLevel = Math.max(0.65, Math.min(2.2, zoomLevel - e.deltaY * 0.0012));
    fit();
  }, { passive: false, signal: ac.signal });

  function setMoveMode(on) {
    moveMode = on || matchMedia("(pointer: fine)").matches;
    canvas.style.touchAction = on ? "none" : "";
    stage.classList.toggle("is-moving", on);
  }
  function setCameraView(mode) {
    camMode = mode;
    orbitYaw = 0;
    orbitPitch = 0;
    walkYaw = 0.35; walkPitch = -0.08;
    frontWall.visible = rightWall.visible = mode === "walk"; // closed room when you stand inside
    fit();
  }
  function toggleFullscreen() {
    stage.classList.toggle("is-fullscreen");
    setTimeout(fit, 60);
    return stage.classList.contains("is-fullscreen");
  }

  // keyboard: arrows move the selected piece, R rotates it
  stage.tabIndex = 0;
  const onKey = e => {
    if (e.key === "r" || e.key === "R") {
      e.preventDefault();
      rotateSelected(Math.PI / 4);
      return;
    }
    const d = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key];
    const p = placed[selected];
    if (!d || !p || !movable(p)) return;
    e.preventDefault();
    moveTo(p, p.g.position.x + d[0], p.g.position.z + d[1]);
  };
  stage.addEventListener("keydown", onKey, on);
  function resetLayout() {
    placed.forEach(p => {
      p.anchor.x += p.home.x - p.g.position.x; p.anchor.z += p.home.z - p.g.position.z;
      p.g.position.x = p.home.x; p.g.position.z = p.home.z;
    });
  }

  // ---------- snapshot: PNG of the room with price tags ----------
  function snapshot(title, total) {
    renderer.render(scene, view()); // fresh frame so the buffer is not empty
    const k = canvas.width / canvas.clientWidth;
    const out = document.createElement("canvas");
    out.width = canvas.width; out.height = canvas.height;
    const x = out.getContext("2d");
    const bg = x.createRadialGradient(out.width * .55, out.height * .55, 10, out.width * .55, out.height * .55, out.width * .7);
    bg.addColorStop(0, "#FBF9F4"); bg.addColorStop(1, "#EDE8DC");
    x.fillStyle = bg; x.fillRect(0, 0, out.width, out.height);
    x.drawImage(canvas, 0, 0);
    x.scale(k, k);
    const pill = (px, py, w, h, r) => { x.beginPath(); x.roundRect(px, py, w, h, r); x.fill(); };
    lastPts.forEach(({ p, x: px, y: py }) => {
      const num = String(p.i + 1).padStart(2, "0"), price = money(p.it.price);
      x.font = "600 13px Geist, system-ui, sans-serif";
      const w = 40 + x.measureText(price).width;
      const L = px - w / 2, T = py - 34;
      x.fillStyle = "rgba(0,0,0,.12)"; pill(L + 1, T + 3, w, 34, 17);
      x.fillStyle = "#F4F1EA"; pill(L, T, w, 34, 17);
      x.fillStyle = "#3F4E33"; x.beginPath(); x.arc(L + 17, T + 17, 13, 0, Math.PI * 2); x.fill();
      x.fillStyle = "#F4F1EA"; x.font = "italic 12px Fraunces, Georgia, serif"; x.textAlign = "center"; x.fillText(num, L + 17, T + 21);
      x.fillStyle = "#1C1C19"; x.font = "600 13px Geist, system-ui, sans-serif"; x.textAlign = "left"; x.fillText(price, L + 36, T + 22);
    });
    // footer label
    x.textAlign = "left"; x.fillStyle = "#1C1C19";
    x.font = "600 18px Fraunces, Georgia, serif"; x.fillText("PlanHome", 18, canvas.clientHeight - 40);
    x.font = "13px Geist, system-ui, sans-serif"; x.fillStyle = "#5c5a52";
    x.fillText([title, total].filter(Boolean).join(" · "), 18, canvas.clientHeight - 20);
    return out.toDataURL("image/png");
  }

  function toggleDimensions() {
    showDimensions = !showDimensions;
    if (!showDimensions) dimsEl.replaceChildren();
    return showDimensions;
  }
  function toggleBare(force) {
    bareRoom = typeof force === "boolean" ? force : !bareRoom;
    if (bareRoom) {
      card.hidden = true;
    } else {
      t0 = performance.now();
      placed.forEach(p => { if (!p.off) { p.g.visible = false; p.pin.hidden = true; } });
      if (selected >= 0 && !placed[selected]?.off) card.hidden = false;
    }
    return bareRoom;
  }

  return {
    select,
    upgradeItem,
    setWalls,
    setFloor,
    setLighting,
    setCameraView,
    getCameraView() { return camMode; },
    rotateSelected,
    toggleFullscreen,
    toggleDimensions,
    toggleBare,
    getSelected() { return selected; },
    snapshot,
    setMoveMode,
    resetLayout,
    setOff(i, off) { if (placed[i]) placed[i].off = off; },
    dispose() { ac.abort(); canvas.style.touchAction = ""; stage.classList.remove("is-moving", "is-dragging", "is-orbiting", "is-fullscreen", "is-night"); alive = false; solo.dispose(); cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); pinsEl.replaceChildren(); card.hidden = true; dimsEl.remove(); }
  };
}
