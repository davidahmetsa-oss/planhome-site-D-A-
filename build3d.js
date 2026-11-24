// 3D "room comes together" scene. Three.js from jsdelivr, no build step.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const section = document.querySelector("[data-build]");
const stage = section?.querySelector(".build__stage");
const canvas = section?.querySelector("canvas");
if (section && canvas) init();

function init() {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    stage.classList.add("no-webgl");
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  cam.position.set(9, 7.5, 9);
  cam.lookAt(0, 1.1, 0);

  scene.add(new THREE.HemisphereLight(0xfff8ec, 0x8a7d66, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(6, 10, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  sun.shadow.radius = 4;
  scene.add(sun);

  const room = new THREE.Group();
  scene.add(room);

  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0 });
  const box = (w, h, d, c, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const cyl = (rt, rb, h, c, x, y, z, seg = 24) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(c));
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    return m;
  };

  // Shell: same colors as the logo
  room.add(box(6, 0.2, 6, 0xd8cbb3, 0, 0, 0));          // floor
  room.add(box(0.2, 4, 6, 0x2b2b27, -3.1, 2, 0));        // left wall
  room.add(box(6.2, 4, 0.2, 0x4a5a3c, -0.1, 2, -3.1));   // back wall
  room.add(box(0.06, 1.5, 1.7, 0xf4f1ea, -2.98, 2.3, 0.6)); // window
  room.add(box(0.07, 0.06, 1.7, 0xd8cbb3, -2.96, 2.3, 0.6)); // window bar

  // Furniture, each a group that drops in
  const G = (...parts) => { const g = new THREE.Group(); parts.forEach(p => g.add(p)); return g; };
  const VELVET = 0x6f8a3e, OAK = 0xb98a5a;
  const items = [
    G(box(3.4, 0.03, 2.3, 0xefe8d8, 0.3, 0.115, -0.7)), // rug
    G( // sofa
      box(2.9, 0.42, 1.0, VELVET, 0.2, 0.33, -2.25),
      box(2.9, 0.62, 0.26, VELVET, 0.2, 0.72, -2.65),
      box(0.26, 0.55, 1.0, VELVET, -1.25, 0.46, -2.25),
      box(0.26, 0.55, 1.0, VELVET, 1.65, 0.46, -2.25),
      box(0.55, 0.45, 0.16, 0xd97ca0, -0.5, 0.75, -2.42),
      box(0.55, 0.45, 0.16, 0xe3c451, 0.9, 0.75, -2.42)
    ),
    G( // coffee table
      cyl(0.6, 0.6, 0.08, OAK, 0.3, 0.52, -0.7, 32),
      cyl(0.16, 0.22, 0.4, OAK, 0.3, 0.29, -0.7)
    ),
    G( // wall shelf with books
      box(0.32, 0.07, 1.7, OAK, -2.82, 2.05, -1.6),
      box(0.22, 0.38, 0.09, 0xc47a52, -2.82, 2.28, -2.1),
      box(0.22, 0.32, 0.09, 0xf4f1ea, -2.82, 2.25, -1.98),
      box(0.22, 0.42, 0.09, 0x3f4e33, -2.82, 2.3, -1.86)
    ),
    G( // plant
      cyl(0.26, 0.2, 0.5, 0xc47a52, -2.35, 0.35, -2.45),
      (() => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), mat(0x5e7f45)); m.position.set(-2.35, 1.05, -2.45); m.castShadow = true; return m; })()
    ),
    G( // paper pendant lamp
      cyl(0.015, 0.015, 1.1, 0x1c1c19, 0.3, 3.45, -0.7, 6),
      (() => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 16),
          new THREE.MeshStandardMaterial({ color: 0xfbf3e1, emissive: 0xf6d9a0, emissiveIntensity: 0.55, roughness: 1 }));
        m.position.set(0.3, 2.75, -0.7);
        return m;
      })()
    )
  ];
  items.forEach(g => { g.userData.t = -1; room.add(g); });

  // Size
  const fit = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const a = w / h, s = 4.6;
    Object.assign(cam, { left: -s * a, right: s * a, top: s, bottom: -s });
    cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(fit);
  ro.observe(stage);
  fit();

  // List + total, in sync with the drop
  const lis = [...section.querySelectorAll("[data-price]")];
  const totalEl = section.querySelector("[data-total]");
  const fmt = n => "$" + n.toLocaleString("en-US");
  let total = 0, shown = 0;

  // Drag (or arrow keys) to turn
  let yaw = 0, target = 0, dragging = false, lastX = 0; // gentle sway only, no game controls

  // Animation
  let start = null, running = false, raf = 0;
  const STEP = 650, DROP = 800;
  const easeOutBack = t => { const c = 1.6; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };

  function play() {
    start = performance.now();
    total = 0; shown = 0;
    lis.forEach(li => li.classList.remove("is-on"));
    items.forEach(g => { g.userData.t = -1; g.position.y = 4; g.visible = false; });
    if (reduce) {
      items.forEach((g, i) => { g.position.y = 0; g.visible = true; lis[i]?.classList.add("is-on"); total += +lis[i]?.dataset.price || 0; });
      shown = total;
      totalEl.textContent = fmt(total);
      start = null;
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (start !== null) {
      items.forEach((g, i) => {
        const t = (now - start - i * STEP) / DROP;
        if (t < 0) return;
        g.visible = true;
        const k = Math.min(1, t);
        g.position.y = 4 * (1 - easeOutBack(k));
        if (k === 1 && g.userData.t !== 1) {
          g.userData.t = 1;
          lis[i]?.classList.add("is-on");
          total += +lis[i]?.dataset.price || 0;
        }
      });
      if (items.every(g => g.userData.t === 1)) start = null;
    }
    if (shown !== total) {
      shown += Math.ceil((total - shown) / 6);
      totalEl.textContent = fmt(shown);
    }
    if (!reduce && !dragging) target *= 0.995;
    yaw += (target + (reduce ? 0 : Math.sin(now / 2600) * 0.06) - yaw) * 0.08;
    room.rotation.y = yaw;
    renderer.render(scene, cam);
  }

  // Only run while on screen; play once when first seen
  let played = false;
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !running) { running = true; raf = requestAnimationFrame(frame); }
    if (!e.isIntersecting && running) { running = false; cancelAnimationFrame(raf); }
    if (e.isIntersecting && e.intersectionRatio > 0.35 && !played) { played = true; play(); }
  }, { threshold: [0, 0.35] }).observe(stage);

  section.querySelector("[data-replay]")?.addEventListener("click", play);
  items.forEach(g => (g.visible = false));
}
