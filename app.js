"use strict";

const cfg = window.PLANHOME_CONFIG || {};
const $ = s => document.querySelector(s);
const views = [...document.querySelectorAll("[data-view]")];
const show = name => {
  $("[data-startup]").hidden = true;
  views.forEach(v => (v.hidden = v.dataset.view !== name));
};

// A local file also opens the demo because it has no server API.
const IS_FILE = location.protocol === "file:";
const DEMO = IS_FILE || location.hash === "#demo" || location.hash.startsWith("#demo-") || new URLSearchParams(location.search).has("demo");
const IS_LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";
let localPreview = false; // set true on localhost when no /api/* serverless backend is running
let sb = null;
let session = null;
let authUser = null; // cookie-backed user from /api/auth
let photo = null;  // { dataUrl, base64, mime } main view
let photo2 = null; // optional other side of the room
let thumbUrl = "";  // small picture shown for saved rooms
const demoRooms = []; // demo mode: rooms "saved" in this tab only
let room3d = null;
let last = null;        // { data, req } of the latest result
let wantSave = false;   // guest clicked "Save my room" and is logging in
const SHARED = location.hash.startsWith("#plan="); // opened from a share link

// Initialize multi-language support
initI18n();
document.addEventListener("planhome:langchange", () => {
  applyTranslations();
  if (authBtn) {
    authBtn.textContent = mode === "signup"
      ? t("auth.submit_signup", "Create account")
      : mode === "forgot"
        ? t("auth.submit_forgot", "Send reset link")
        : t("auth.submit_login", "Log in");
  }
  if (last) renderResults(last.data, last.req, { keepPlace: true });
});

/* ---------- Auth ---------- */
const authForm = $("[data-auth-form]");
const authErr = $("[data-auth-error]");
const authOk = $("[data-auth-ok]");
const authBtn = $("[data-auth-submit]");
const authTabs = $("[data-auth-tabs]");
const authPwdField = $("[data-auth-pwd-field]");
const authPwdHelp = $("[data-auth-pwd-help]");
const authForgotBtn = $("[data-auth-forgot]");
const authBackBtn = $("[data-auth-back]");
const authResendBtn = $("[data-auth-resend]");
let mode = "signup";

function setAuthMode(nextMode) {
  mode = nextMode;
  authForm.querySelectorAll("[data-mode]").forEach(btn => {
    const on = btn.dataset.mode === mode;
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-selected", on);
  });
  const isSignup = mode === "signup";
  const isLogin = mode === "login";
  const isForgot = mode === "forgot";

  if (authTabs) authTabs.hidden = isForgot;
  authForm.querySelector("[data-signup-only]").hidden = !isSignup;
  if (authPwdField) authPwdField.hidden = isForgot;
  if (authPwdHelp) authPwdHelp.hidden = !isSignup;
  if (authForgotBtn) authForgotBtn.hidden = !isLogin;
  if (authBackBtn) authBackBtn.hidden = !isForgot;
  if (authResendBtn) authResendBtn.hidden = true;
  $("#password").required = !isForgot;
  $("#password").autocomplete = isSignup ? "new-password" : "current-password";
  authBtn.textContent = isSignup
    ? t("auth.submit_signup", "Create account")
    : isForgot
      ? t("auth.submit_forgot", "Send reset link")
      : t("auth.submit_login", "Log in");
  authErr.hidden = true;
  authOk.hidden = true;
}

authForm.querySelectorAll("[data-mode]").forEach(tab => {
  tab.addEventListener("click", () => setAuthMode(tab.dataset.mode));
});
authForgotBtn?.addEventListener("click", () => setAuthMode("forgot"));
authBackBtn?.addEventListener("click", () => setAuthMode("login"));

authResendBtn?.addEventListener("click", async () => {
  const email = $("#email").value.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail(authErr, "Please enter a real email address.");
  authResendBtn.disabled = true;
  try {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ action: "resend-verification", email })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not resend confirmation email.");
    authErr.hidden = true;
    authOk.textContent = data.message || "Check your email for the confirmation link.";
    authOk.hidden = false;
  } catch (err) {
    fail(authErr, err.message);
  } finally {
    authResendBtn.disabled = false;
  }
});

authForm.addEventListener("submit", async e => {
  e.preventDefault();
  if (DEMO || localPreview) return show("scan");
  authErr.hidden = true;
  authOk.hidden = true;
  if (authResendBtn) authResendBtn.hidden = true;
  const email = $("#email").value.trim().toLowerCase();
  const password = $("#password").value;
  const name = $("#name").value.trim();

  if (!/^\S+@\S+\.\S+$/.test(email)) return fail(authErr, "Please enter a real email address.");
  if (mode !== "forgot" && password.length < 8) return fail(authErr, "Password needs at least 8 characters.");

  authBtn.disabled = true;
  authBtn.textContent = mode === "signup"
    ? "Creating account…"
    : mode === "forgot"
      ? "Sending reset link…"
      : "Logging in…";
  try {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ action: mode, email, password, name })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.code === "unverified" && authResendBtn) authResendBtn.hidden = false;
      throw new Error(data.error || "Something went wrong. Please try again.");
    }
    if (mode === "signup") {
      authOk.textContent = data.message || "Check your email and click the link to confirm. Then come back and log in.";
      authOk.hidden = false;
      if (authResendBtn) authResendBtn.hidden = false;
      $("#password").value = "";
    } else if (mode === "forgot") {
      authOk.textContent = data.message || "If an account exists for that email, we sent a password reset link.";
      authOk.hidden = false;
    } else {
      authUser = data.user || { email };
      if (data.supabaseSession && sb) {
        await sb.auth.setSession(data.supabaseSession).catch(() => {});
      }
      onSession(session || (authUser ? { user: authUser } : null));
    }
  } catch (err) {
    fail(authErr, friendly(err.message));
  } finally {
    authBtn.disabled = false;
    authBtn.textContent = mode === "signup"
      ? t("auth.submit_signup", "Create account")
      : mode === "forgot"
        ? t("auth.submit_forgot", "Send reset link")
        : t("auth.submit_login", "Log in");
  }
});

$("[data-signout]").addEventListener("click", async () => {
  await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ action: "logout" })
  }).catch(() => {});
  await sb?.auth.signOut().catch(() => {});
  authUser = null;
  onSession(null);
  setAuthMode("login");
  show("auth");
});
$("[data-login]").addEventListener("click", () => { wantSave = false; setAuthMode("login"); show("auth"); });
$("[data-skip-auth]").addEventListener("click", () => show(last ? "results" : "scan"));

let started = false;
function onSession(s) {
  session = s && s.access_token ? s : null;
  const activeUser = session?.user || authUser;
  $("[data-user]").hidden = !activeUser;
  $("[data-login]").hidden = Boolean(activeUser);
  $("[data-myrooms]").hidden = !session;
  $("[data-save-cta]").hidden = Boolean(session) || !last;
  if (SHARED && !started) { started = true; return; }
  if (activeUser) {
    $("[data-user-email]").textContent = activeUser.email;
    if (wantSave && last && session) { wantSave = false; saveRoom(); show("results"); }
    else if (currentView() === "auth") show("scan");
  }
  started = true;
}

// Save a plan to the user's account (RLS: own rows only). Returns true if saved.
async function saveRoom(quiet = false) {
  const cta = $("[data-save-cta]");
  if (!quiet) { cta.hidden = false; cta.replaceChildren(el("p", "", "Saving your room…")); }
  const { data } = last;
  const { image2, ...req } = last.req;
  const row = {
    room: req.room, style: req.style, currency: req.currency, country: req.country, city: req.city,
    budget_min: req.budgetMin, budget_max: req.budgetMax, thumb: thumbUrl || null, result: { ...data, req }
  };
  if (DEMO) { demoRooms.unshift({ id: String(Date.now()), created_at: new Date().toISOString(), ...row }); $("[data-myrooms]").hidden = false; return true; }
  if (!sb || !session) return false;
  const { error } = await sb.from("scans").insert({ user_id: session.user.id, ...row });
  if (!quiet) cta.replaceChildren(el("p", "", error ? "Could not save this room. Your account works; try another scan." : "Saved. Find it any time in My rooms."));
  return !error;
}

/* ---------- My rooms ---------- */
let roomsCache = [];
let roomsSort = "newest";
let roomsFilter = "";
$("[data-myrooms]").addEventListener("click", openRooms);
$("[data-rooms-new]").addEventListener("click", () => show("scan"));

function showModal(title, defaultValue, onConfirm) {
  const overlay = el("div", "modal");
  const card = el("div", "modal__card");
  card.append(el("h3", "", title));
  const input = document.createElement("input");
  input.type = "text";
  input.value = defaultValue || "";
  input.maxLength = 80;
  card.append(input);
  const actions = el("div", "modal__actions");
  const cancel = el("button", "", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => overlay.remove());
  const confirm = el("button", "btn btn--ink btn--sm", "Save");
  confirm.type = "button";
  confirm.addEventListener("click", () => {
    const val = input.value.trim();
    if (val) { onConfirm(val); overlay.remove(); }
  });
  actions.append(cancel, confirm);
  card.append(actions);
  overlay.append(card);
  document.body.append(overlay);
  input.focus();
  input.select();
}

async function renameRoom(r) {
  const currentName = r.room || "Room";
  showModal("Rename room", currentName, async newName => {
    if (DEMO) { r.room = newName; }
    else {
      const { error } = await sb.from("scans").update({ room: newName }).eq("id", r.id);
      if (error) { $("[data-rooms-msg]").textContent = "Could not rename room: " + (error.message || "Try again."); return; }
    }
    openRooms();
  });
}

async function duplicateRoom(r) {
  const newRow = {
    room: `${r.room || "Room"} (copy)`,
    style: r.style, currency: r.currency, country: r.country, city: r.city,
    budget_min: r.budget_min, budget_max: r.budget_max, thumb: r.thumb, result: r.result
  };
  if (DEMO) {
    demoRooms.unshift({ id: String(Date.now()), created_at: new Date().toISOString(), ...newRow });
  } else {
    const { error } = await sb.from("scans").insert({ user_id: session.user.id, ...newRow });
    if (error) return;
  }
  openRooms();
}

function getFilteredSortedRows(rows) {
  let filtered = rows;
  if (roomsFilter) {
    const q = roomsFilter.toLowerCase();
    filtered = rows.filter(r =>
      (r.room || "").toLowerCase().includes(q) ||
      (r.city || "").toLowerCase().includes(q) ||
      (r.style || "").toLowerCase().includes(q)
    );
  }
  const sorted = [...filtered];
  if (roomsSort === "newest") sorted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  else if (roomsSort === "oldest") sorted.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  else if (roomsSort === "cost-high") sorted.sort((a, b) => savedRoomTotal(b) - savedRoomTotal(a));
  else if (roomsSort === "cost-low") sorted.sort((a, b) => savedRoomTotal(a) - savedRoomTotal(b));
  return sorted;
}

async function openRooms() {
  show("rooms");
  const ul = $("[data-rooms]"), msg = $("[data-rooms-msg]");
  ul.replaceChildren();
  msg.textContent = "Loading your rooms…";
  let rows = [];
  if (DEMO) rows = demoRooms;
  else {
    const { data, error } = await sb.from("scans")
      .select("id, created_at, room, style, city, country, currency, budget_min, budget_max, thumb, result")
      .order("created_at", { ascending: false }).limit(50);
    if (error) { msg.textContent = "Could not load your rooms. Check your connection and try again."; return; }
    rows = data || [];
  }
  roomsCache = rows;
  msg.textContent = rows.length ? `${rows.length} saved room${rows.length === 1 ? "" : "s"}` : "";
  if (!rows.length) {
    const li = el("li", "rooms__empty");
    li.append(el("p", "", "No saved rooms yet. Plan a room and it will show up here."));
    ul.append(li);
    return;
  }
  // Add sort/filter controls if not present
  let controls = $("[data-rooms-controls]");
  if (!controls) {
    controls = el("div", "rooms__controls");
    controls.dataset.roomsControls = "";
    const sortSel = document.createElement("select");
    [["newest", "Newest first"], ["oldest", "Oldest first"], ["cost-high", "Highest cost"], ["cost-low", "Lowest cost"]].forEach(([v, l]) => {
      const opt = new Option(l, v);
      if (v === roomsSort) opt.selected = true;
      sortSel.append(opt);
    });
    sortSel.addEventListener("change", () => { roomsSort = sortSel.value; renderRoomsList(); });
    const filterInput = document.createElement("input");
    filterInput.type = "search";
    filterInput.placeholder = "Filter by name, city, style…";
    filterInput.value = roomsFilter;
    filterInput.addEventListener("input", () => { roomsFilter = filterInput.value; renderRoomsList(); });
    controls.append(sortSel, filterInput);
    ul.parentNode.insertBefore(controls, ul);
  }
  renderRoomsList();
}

function renderRoomsList() {
  const ul = $("[data-rooms]");
  ul.replaceChildren();
  const rows = getFilteredSortedRows(roomsCache);
  if (!rows.length) {
    const li = el("li", "rooms__empty");
    li.append(el("p", "", "No rooms match your filter."));
    ul.append(li);
    return;
  }
  const date = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
  rows.forEach(r => {
    const res = r.result || {};
    const items = pricedItems(res, res.req?.currency || r.currency);
    const total = items.reduce((t, it) => t + (Number(it.price) || 0), 0);
    const li = el("li", "roomcard");
    const open = el("button", "roomcard__open");
    open.type = "button";
    if (r.thumb && /^data:image\/jpeg;base64,/.test(r.thumb)) {
      const img = el("img", "roomcard__img");
      Object.assign(img, { src: r.thumb, alt: "", width: 360, height: 270, loading: "lazy" });
      open.append(img);
    } else open.append(el("span", "roomcard__img roomcard__img--none", r.room || "Room"));
    const body = el("span", "roomcard__body");
    body.append(el("h3", "", `${r.room || "Room"} · ${r.city || ""}`), el("p", "", `${r.style || ""} · ${items.length} items · ${date.format(new Date(r.created_at))}`), el("p", "roomcard__total", money(total, r.currency || "USD")));
    open.append(body);
    open.addEventListener("click", () => {
      const req = res.req || { room: r.room, style: r.style, city: r.city, country: r.country, countryName: r.country, currency: r.currency, budgetMin: Number(r.budget_min) || 0, budgetMax: Number(r.budget_max) || total };
      const { req: _r, ...data } = res;
      photo = null; photo2 = null; thumbUrl = r.thumb || "";
      renderResults(scrub(data), req, { saved: true });
    });
    const foot = el("div", "roomcard__foot");
    const acts = el("div", "roomcard__actions");
    const renBtn = el("button", "", "Rename");
    renBtn.type = "button";
    renBtn.addEventListener("click", () => renameRoom(r));
    const dupBtn = el("button", "", "Duplicate");
    dupBtn.type = "button";
    dupBtn.addEventListener("click", () => duplicateRoom(r));
    acts.append(renBtn, dupBtn);
    const del = el("button", "", "Delete");
    del.type = "button";
    del.addEventListener("click", () => {
      foot.replaceChildren();
      const yes = el("button", "is-danger", "Yes, delete for good"), no = el("button", "", "Cancel");
      yes.type = no.type = "button";
      no.addEventListener("click", () => openRooms());
      yes.addEventListener("click", async () => {
        if (DEMO) demoRooms.splice(demoRooms.indexOf(r), 1);
        else {
          const { error } = await sb.from("scans").delete().eq("id", r.id);
          if (error) { $("[data-rooms-msg]").textContent = "Could not delete that room. Try again."; return; }
        }
        openRooms();
      });
      foot.append(el("span", "muted", "Delete this room?"), no, yes);
    });
    foot.append(acts, del);
    li.append(open, foot);
    ul.append(li);
  });
}

const currentView = () => (views.find(v => !v.hidden) || {}).dataset?.view;

async function initAccount() {
  if (DEMO) {
    document.body.prepend(el("div", "demo-banner", "Demo mode: sample results, not real AI. Nothing is saved."));
    return;
  }
  if (!IS_FILE) {
    try {
      const res = await fetch("/api/auth", { credentials: "same-origin" });
      if (res.status === 404 && IS_LOCAL) {
        localPreview = true;
      } else if (res.ok) {
        const data = await res.json().catch(() => ({}));
        authUser = data.authenticated && data.user ? data.user : null;
      }
    } catch { /* ignore network errors during init */ }
  }
  if (cfg.supabaseUrl && cfg.supabaseAnonKey) {
    try {
      const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
      sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
      sb.auth.onAuthStateChange((_event, s) => onSession(s));
      return;
    } catch (error) {
      sb = null;
      console.error("Could not initialize account access.", error);
    }
  }
  onSession(null);
  if (!authUser) {
    document.body.prepend(el("div", "demo-banner", "Free beta: sign in to save your rooms, or skip and try right away."));
  }
}

/* ---------- Photo ---------- */
const fileInput = $("[data-file]");
const drop = $("[data-drop]");
const preview = $("[data-preview]");

fileInput.addEventListener("change", () => fileInput.files[0] && loadPhoto(fileInput.files[0]));
$("[data-camera]").addEventListener("change", e => e.target.files[0] && loadPhoto(e.target.files[0]));
$("[data-file2]").addEventListener("change", async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    photo2 = await shrink(f, 1024, 0.8);
    $("[data-preview2]").src = photo2.dataUrl; $("[data-preview2]").hidden = false;
    $("[data-drop2-empty]").querySelector("b").textContent = "Other side added";
    $("[data-drop2-clear]").hidden = false;
  } catch { fail($("[data-scan-error]"), "Could not read the second photo. Try another one."); }
});
$("[data-drop2-clear]").addEventListener("click", () => {
  photo2 = null; $("[data-file2]").value = "";
  $("[data-preview2]").hidden = true; $("[data-drop2-clear]").hidden = true;
  $("[data-drop2-empty]").querySelector("b").textContent = "+ Other side of the room";
});
["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("is-over"); }));
["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("is-over"); }));
drop.addEventListener("drop", e => e.dataTransfer.files[0] && loadPhoto(e.dataTransfer.files[0]));

async function loadPhoto(file) {
  usingSample = false;
  $("[data-scan-error]").hidden = true;
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) && file.type) return fail($("[data-scan-error]"), "Please use a JPG, PNG or WebP photo.");
  if (file.size > 15 * 1024 * 1024) return fail($("[data-scan-error]"), "That photo is too big (max 15 MB).");
  try {
    photo = await shrink(file, 1280, 0.82);
    thumbUrl = (await shrink(file, 360, 0.7)).dataUrl;
    preview.src = photo.dataUrl;
    preview.hidden = false;
    $("[data-drop-empty]").hidden = true;
  } catch {
    if (/^image\/hei[cf]$/i.test(file.type)) {
      fail($("[data-scan-error]"), "Your browser can't preview this iPhone photo. Please convert to JPG first or use Chrome/Safari.");
    } else {
      fail($("[data-scan-error]"), "Could not read that photo. Try another one.");
    }
  }
}

// Resize in the browser so uploads are small and fast
function shrink(file, max, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL("image/jpeg", quality);
      URL.revokeObjectURL(img.src);
      resolve({ dataUrl, base64: dataUrl.split(",")[1], mime: "image/jpeg" });
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

/* ---------- Sample rooms (no photo? try instantly) ---------- */
const SAMPLES = {
  living: {
    room: "Living room",
    img: "images/hero-before.jpg",
    w: "4.8",
    l: "3.6",
    style: "Warm minimal",
    bmin: 500,
    bmax: 1800,
    keep: "Wooden floor and big window",
    notes: "Comfortable seating for 4 with space to walk"
  },
  bedroom: {
    room: "Bedroom",
    img: "images/hero-before.jpg",
    w: "3.8",
    l: "3.2",
    style: "Scandinavian",
    bmin: 400,
    bmax: 1400,
    keep: "Built-in wardrobe",
    notes: "Cozy reading corner and bedside lighting"
  },
  studio: {
    room: "Living room",
    img: "images/hero-before.jpg",
    w: "4.2",
    l: "3.0",
    style: "Modern",
    bmin: 350,
    bmax: 1200,
    keep: "Neutral wall tone",
    notes: "Multi-functional pieces for compact open living"
  }
};

let usingSample = false; // demo "after" picture only matches the sample room photo
let lastSkipped = null, lastItemsFilter = "all", afterSrc = "", afterTimer = 0; // state kept across a language switch
async function loadSampleRoom(key) {
  const s = SAMPLES[key];
  if (!s) return;
  $("[data-scan-error]").hidden = true;
  const previousPhoto = photo;
  if (!IS_FILE) {
    try {
      const res = await fetch(s.img);
      if (res.ok) {
        const file = new File([await res.blob()], `${key}-sample.jpg`, { type: "image/jpeg" });
        await loadPhoto(file);
      }
    } catch { /* The sample can still use its image directly. */ }
  }
  usingSample = true;
  if (photo === previousPhoto) {
    photo = { dataUrl: s.img, base64: "", mime: "image/jpeg" };
    thumbUrl = s.img;
    preview.src = s.img;
    preview.hidden = false;
    $("[data-drop-empty]").hidden = true;
  }
  $("#room").value = s.room;
  if (!$("#city").value.trim()) $("#city").value = CITY[countrySel.value] || "";
  $("#rw").value = s.w;
  $("#rl").value = s.l;
  $("#rw").dispatchEvent(new Event("input"));
  $("#bmin").value = s.bmin;
  $("#bmax").value = s.bmax;
  $("#keep").value = s.keep;
  $("#notes").value = s.notes;
  const styleRadio = scanForm?.querySelector(`input[name="style"][value="${s.style}"]`);
  if (styleRadio) styleRadio.checked = true;

  const submitBtn = $("[data-scan-submit]");
  if (submitBtn) {
    submitBtn.scrollIntoView({ behavior: "smooth", block: "center" });
    submitBtn.animate([
      { transform: "scale(1)" },
      { transform: "scale(1.04)" },
      { transform: "scale(1)" }
    ], { duration: 500, iterations: 2 });
  }
}

document.querySelectorAll("[data-sample]").forEach(btn => {
  btn.addEventListener("click", () => loadSampleRoom(btn.dataset.sample));
});
const sampleMatch = location.hash.match(/sample=(living|bedroom|studio)/);

/* ---------- Country ---------- */
const CUR = Object.fromEntries(COUNTRIES.map(c => [c[0], c[2]]));
const CITY = Object.fromEntries(COUNTRIES.map(c => [c[0], c[3]]));
const countrySel = $("#country");
COUNTRIES.forEach(([code, name]) => countrySel.append(new Option(name, code)));
const curName = (() => { try { const d = new Intl.DisplayNames(["en"], { type: "currency" }); return c => d.of(c); } catch { return () => ""; } })();
[...new Set(COUNTRIES.map(c => c[2]))].sort().forEach(cur => $("#cur").append(new Option(`${cur} · ${curName(cur)}`, cur)));
$("#cur").addEventListener("change", () => ($("[data-cur-label]").textContent = $("#cur").value));
// start with the visitor's country if we know it from the browser language, else Azerbaijan
const guess = (navigator.languages || [navigator.language]).map(l => (l.split("-")[1] || "").toUpperCase()).find(r => CUR[r]);
countrySel.value = guess || "AZ";
const setCountry = () => {
  $("#cur").value = CUR[countrySel.value] || "USD";
  $("[data-cur-label]").textContent = $("#cur").value;
  $("#city").placeholder = `e.g. ${CITY[countrySel.value] || "your city"}…`;
};
countrySel.addEventListener("change", setCountry);
setCountry();

/* ---------- Room dimension hints ---------- */
{
  const rw = $("#rw"), rl = $("#rl"), hint = $("[data-dim-hint]");
  if (rw && rl && hint) {
    const update = () => {
      const w = parseFloat(rw.value), l = parseFloat(rl.value);
      if (!w && !l) { hint.hidden = true; return; }
      hint.hidden = false;
      hint.classList.remove("is-ok", "is-warn");
      if ((w && (w < 1 || w > 30)) || (l && (l < 1 || l > 30))) {
        hint.textContent = "⚠ Enter values between 1 and 30 metres.";
        hint.classList.add("is-warn");
      } else if (w && l) {
        const area = w * l;
        if (area > 80) { hint.textContent = "⚠ That's very large — double-check?"; hint.classList.add("is-warn"); }
        else if (area < 4) { hint.textContent = "⚠ That's very small — double-check?"; hint.classList.add("is-warn"); }
        else { hint.textContent = "✓ Looks reasonable."; hint.classList.add("is-ok"); }
      } else {
        hint.textContent = "Enter both width and length for fit checks.";
      }
    };
    rw.addEventListener("input", update);
    rl.addEventListener("input", update);
  }
}

/* ---------- Scan ---------- */
const scanForm = $("[data-scan-form]");
scanForm.addEventListener("submit", async e => {
  e.preventDefault();
  const errEl = $("[data-scan-error]");
  errEl.hidden = true;
  if (!photo && !DEMO) return fail(errEl, "Add a photo of your room first.");

  const fd = new FormData(scanForm);
  const body = {
    image: photo?.base64,
    mime: photo?.mime,
    room: fd.get("room"),
    country: fd.get("country"),
    countryName: countrySel.selectedOptions[0].textContent,
    city: (fd.get("city") || "").toString().trim().slice(0, 60),
    style: fd.get("style"),
    currency: fd.get("currency"),
    budgetMin: Number(fd.get("budgetMin")) || 0,
    budgetMax: Number(fd.get("budgetMax")) || 0,
    notes: (fd.get("notes") || "").toString().slice(0, 200),
    keep: (fd.get("keep") || "").toString().slice(0, 200),
    buyFrom: fd.getAll("buyFrom").map(String),
    lang: getLang(),
    image2: photo2?.base64,
    roomW: Number(fd.get("roomW")) || 0,
    roomL: Number(fd.get("roomL")) || 0
  };
  if ((body.roomW || body.roomL) && !(body.roomW >= 1 && body.roomW <= 30 && body.roomL >= 1 && body.roomL <= 30))
    return fail(errEl, "Room size: type both width and length in metres, e.g. 4 and 3.5.");
  if (!body.buyFrom.length) return fail(errEl, "Pick at least one place you like to buy from.");
  if (!body.city) { if (DEMO || IS_LOCAL) body.city = CITY[body.country] || ""; if (!body.city) return fail(errEl, t("err.city", "Type your city so we can find shops and installers near you.")); }
  if (body.budgetMin < 0 || body.budgetMax <= 0 || body.budgetMax < body.budgetMin) {
    return fail(errEl, "Enter a positive maximum budget at least as large as your minimum.");
  }
  if (!Number.isSafeInteger(Math.round(body.budgetMax * 1000))
      || Math.round(body.budgetMax * 1000) / 1000 !== body.budgetMax || Math.round(body.budgetMin * 1000) / 1000 !== body.budgetMin) {
    return fail(errEl, "Enter budget amounts with up to three decimal places.");
  }

  show("loading");
  if (DEMO) {
    await new Promise(r => setTimeout(r, 1600));
    renderResults(sample(body), body);
    return saveRoom(true);
  }
  try {
    const res = await fetch("/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ""}` },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (IS_LOCAL && res.status === 404 && !data.error) {
      localPreview = true;
      renderResults(sample(body), body);
      return;
    }
    if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}).`);
    const { image2, ...req } = body; // keep the request small for saving and sharing
    renderResults(data, req);
    if (session) saveRoom(true).then(ok => ok && ($("[data-share-note]").textContent = "Saved to My rooms."));
  } catch (err) {
    show("scan");
    fail(errEl, err.message);
  }
});

$("[data-again]").addEventListener("click", () => show("scan"));

function money(n, cur) {
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency: cur, minimumFractionDigits: 0, maximumFractionDigits: 3 }).format(n); }
  catch { return `${Math.round(n)} ${cur}`; }
}

function pricedItems(data, currency) {
  return (Array.isArray(data?.items) ? data.items : []).filter(it => !it.product?.currency || it.product.currency === currency);
}

function savedRoomTotal(room) {
  return pricedItems(room.result, room.result?.req?.currency || room.currency)
    .reduce((total, item) => total + (Number(item.price) || 0), 0);
}

function remainingForItem(data, req, index) {
  const spent = data.items.reduce((sum, it, i) => i === index ? sum : sum + (Number(it.price) || 0), 0);
  return Math.round((req.budgetMax - spent) * 1000) / 1000;
}

function renderResults(data, req, { keepPlace = false, saved = false } = {}) {
  // Demo/preview with the user's own photo: say clearly that this plan is a fixed sample
  let demoNote = $("[data-demo-note]");
  if (!demoNote) {
    demoNote = el("p", "demo-note", "Sample plan. Product examples and prices are for illustration.");
    demoNote.dataset.demoNote = "";
    $("[data-view=results]").prepend(demoNote);
  }
  demoNote.hidden = !(data.sample && !(DEMO && usingSample));
  const items = pricedItems(data, req.currency);
  const removed = data.items.length - items.length;
  if (removed) data = { ...data, items, currencyOmissions: removed };
  const samePlan = Boolean(keepPlace && last && last.data === data);
  last = { data, req };
  const cur = req.currency;
  $("[data-save-cta]").hidden = !sb || Boolean(session) || saved;
  const rp = $("[data-result-photo]");
  const src = photo?.dataUrl || (/^data:image\/jpeg;base64,/.test(thumbUrl) ? thumbUrl : "");
  rp.hidden = !src;
  if (src) rp.src = src;
  $("[data-summary]").textContent = data.summary || "";

  const skipped = samePlan && lastSkipped ? lastSkipped : new Set(); // keep "skip" ticks on a language switch
  lastSkipped = skipped;
  if (!samePlan) afterSrc = "";
  const bar = $("[data-total-bar]");
  bar.style.width = "0%";
  const updateTotal = () => {
    const units = data.items.reduce((sum, it, i) => sum + (skipped.has(i) ? 0 : Math.round((Number(it.price) || 0) * 1000)), 0);
    const total = units / 1000;
    $("[data-total]").textContent = money(total, cur);
    bar.classList.toggle("is-over", total > req.budgetMax);
    requestAnimationFrame(() => (bar.style.width = Math.min(100, (total / (req.budgetMax || 1)) * 100) + "%"));
    let budgetNote;
    if (total > req.budgetMax) budgetNote = `${money(total - req.budgetMax, cur)} over your maximum budget.`;
    else if (total < req.budgetMin) budgetNote = `${money(req.budgetMin - total, cur)} below your target minimum.`;
    else budgetNote = `Inside your ${money(req.budgetMin, cur)}–${money(req.budgetMax, cur)} budget.`;
    const notes = [budgetNote];
    if (skipped.size) notes.push(`Skipped items: ${skipped.size}.`);
    if (data.omittedItems) notes.push(`Items omitted because no priced option fit: ${data.omittedItems}.`);
    if (data.currencyOmissions) notes.push(`Items omitted due to a different currency: ${data.currencyOmissions}.`);
    $("[data-total-note]").textContent = notes.join(" ");

    // Category breakdown
    const catMap = {};
    data.items.forEach((it, i) => {
      if (skipped.has(i)) return;
      const c = it.category || "Decor";
      catMap[c] = (catMap[c] || 0) + (Number(it.price) || 0);
    });
    const catsEl = $("[data-total-cats]");
    if (catsEl) {
      catsEl.replaceChildren();
      const entries = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
      if (entries.length > 1 && total > 0) {
        entries.forEach(([cat, sum]) => {
          const pct = Math.round((sum / total) * 100);
          const pill = el("span", "cat-pill");
          pill.append(document.createTextNode(cat + ": "), el("b", "", money(sum, cur) + ` (${pct}%)`));
          catsEl.append(pill);
        });
        catsEl.hidden = false;
      } else {
        catsEl.hidden = true;
      }
    }
  };
  updateTotal();

  const inst = $("[data-installer]");
  inst.replaceChildren();
  const k = el("p", "kicker", t("res.installer_title", "Who can install it"));
  const instType = data.installer?.type || t("res.no_installer", "No installer needed");
  const tEl = el("p", "summary", instType);
  const n = el("p", "", data.installer?.why || "");
  inst.append(k, tEl, n);
  if (data.installer?.url) {
    const a = el("a", "inst-link", `${t("res.find_installers", "Find installers near")} ${req.city} →`);
    a.href = data.installer.url; a.target = "_blank"; a.rel = "noopener noreferrer";
    inst.append(a);
  }

  const getWishlist = () => {
    try { return JSON.parse(localStorage.getItem("planhome_wishlist") || "[]"); } catch { return []; }
  };
  let itemsFilter = samePlan ? lastItemsFilter : "all";
  const filterBar = $("[data-items-filter]");
  const list = $("[data-items]");
  const updateItemsFilter = () => {
    const savedList = getWishlist();
    const rows = [...list.querySelectorAll(".item")];
    const savedCount = rows.filter(r => savedList.includes(r.dataset.wishKey)).length;
    rows.forEach(r => {
      const isFav = savedList.includes(r.dataset.wishKey);
      r.hidden = itemsFilter === "saved" && !isFav;
    });
    let emptyEl = list.querySelector(".items__empty");
    if (itemsFilter === "saved" && savedCount === 0) {
      if (!emptyEl) {
        emptyEl = el("li", "items__empty", t("res.wishlist_empty", "Tap the heart on any item to save it here."));
        list.append(emptyEl);
      }
    } else if (emptyEl) {
      emptyEl.remove();
    }
    if (filterBar) {
      filterBar.hidden = !rows.length;
      filterBar.replaceChildren();
      const mkBtn = (id, label) => {
        const b = el("button", "items__filter-btn" + (itemsFilter === id ? " is-on" : ""), label);
        b.type = "button";
        b.addEventListener("click", () => {
          itemsFilter = id;
          lastItemsFilter = id;
          updateItemsFilter();
        });
        return b;
      };
      filterBar.append(
        mkBtn("all", `${t("res.filter_all", "All items")} (${rows.length})`),
        mkBtn("saved", `♥ ${t("res.filter_saved", "Saved")} (${savedCount})`)
      );
    }
  };
  list.replaceChildren();
  data.items.forEach((it, i) => {
    const li = el("li", "item");
    li.style.setProperty("--n", i);
    li.dataset.wishKey = it.product?.url || it.name;
    const num = el("span", "item__n", String(i + 1).padStart(2, "0"));
    if (it.photo) {
      const th = el("img", "item__thumb");
      Object.assign(th, { src: it.photo.url, alt: "", loading: "lazy", width: 88, height: 88 });
      th.onerror = () => th.remove(); // blocked or dead photo: hide it, no broken icon
      num.append(th);
    }
    const body = el("div", "item__body");
    body.append(
      el("h3", "", it.name),
      el("p", "item__cat", it.category)
    );
    // Real product badge
    if (it.real && it.product) {
      const date = Date.parse(it.product.checkedAt);
      const source = data.sample || DEMO || localPreview
        ? "Sample product"
        : Number.isFinite(date)
          ? `${t("res.price_reported", "Price reported")} ${new Intl.DateTimeFormat(getLang(), { dateStyle: "medium" }).format(date)}`
          : t("res.price_reported", "Price reported");
      body.append(el("span", "item__real-badge" + (data.sample || DEMO || localPreview ? "" : " is-real"), [source, it.product.shop].filter(Boolean).join(" · ")));
    } else {
      body.append(el("span", "item__real-badge is-estimate", t("res.estimate", "Estimate")));
    }
    body.append(
      el("p", "item__why", it.why),
      el("p", "item__where", it.placement ? `${t("res.where", "Where")}: ${it.placement}` : "")
    );
    // View product button for real items
    if (it.real && it.product?.url) {
      const vpLink = el("a", "item__product-link", "");
      vpLink.href = it.product.url;
      vpLink.target = "_blank";
      vpLink.rel = "noopener noreferrer";
      vpLink.append(document.createTextNode(t("res.view_product", "View product") + " "), (() => {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "16");
        svg.setAttribute("height", "16");
        svg.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", "M7 17L17 7M17 7H7M17 7V17");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "2");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        svg.append(path);
        return svg;
      })());
      body.append(vpLink);
    }
    // Ratings, delivery badges, wishlist for all products
    const metaRow = el("div", "item__meta-row");
    if (it.real && it.product) {
      if (it.rating) {
        const ratingEl = el("span", "item__rating");
        const stars = "★".repeat(Math.round(it.rating)) + "☆".repeat(5 - Math.round(it.rating));
        ratingEl.append(el("span", "stars", stars), document.createTextNode(` ${it.rating}`));
        if (it.reviews) ratingEl.append(el("span", "count", ` (${it.reviews.toLocaleString()})`));
        metaRow.append(ratingEl);
      }
      if (it.stock !== undefined) {
        metaRow.append(el("span", "item__badge item__badge--stock", it.stock ? `✓ ${t("res.in_stock", "In stock")}` : t("res.out_of_stock", "Out of stock")));
      }
      if (it.delivery) {
        metaRow.append(el("span", "item__badge item__badge--delivery", it.delivery));
      }
    }
    // Wishlist heart
    const wishBtn = el("button", "item__wishlist");
    wishBtn.type = "button";
    wishBtn.setAttribute("aria-label", t("res.save_wishlist", "Save to wishlist"));
    const savedInit = getWishlist();
    const isSaved = savedInit.includes(li.dataset.wishKey);
    if (isSaved) wishBtn.classList.add("is-saved");
    const heartSvg = `<svg viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
    wishBtn.innerHTML = heartSvg;
    wishBtn.addEventListener("click", () => {
      const wList = getWishlist();
      const key = li.dataset.wishKey;
      const idx = wList.indexOf(key);
      if (idx >= 0) { wList.splice(idx, 1); wishBtn.classList.remove("is-saved"); wishBtn.querySelector("svg").setAttribute("fill", "none"); }
      else { wList.push(key); wishBtn.classList.add("is-saved"); wishBtn.querySelector("svg").setAttribute("fill", "currentColor"); }
      try { localStorage.setItem("planhome_wishlist", JSON.stringify(wList)); } catch { /* storage blocked: wishlist works for this visit only */ }
      updateItemsFilter();
    });
    metaRow.append(wishBtn);
    body.append(metaRow);
    // Expandable specs
    if (it.real && it.product && it.specs && Object.keys(it.specs).length) {
      const toggle = el("button", "item__specs-toggle", `${t("res.specs", "Specifications")} ▾`);
      toggle.type = "button";
      const specsDiv = el("div", "item__specs");
      const dl = document.createElement("dl");
      Object.entries(it.specs).forEach(([k, v]) => {
        dl.append(el("dt", "", k), el("dd", "", String(v)));
      });
      specsDiv.append(dl);
      toggle.addEventListener("click", () => {
        const open = specsDiv.classList.toggle("is-open");
        toggle.textContent = open ? `${t("res.specs", "Specifications")} ▴` : `${t("res.specs", "Specifications")} ▾`;
      });
      body.append(toggle, specsDiv);
    }
    if (it.size || it.fit) {
      const f = el("p", "item__fit" + (it.fits === false ? " is-warn" : ""));
      if (it.size) f.append(el("b", "", `${t("res.size", "Size")}: ${it.size}`));
      if (it.size && it.fit) f.append(document.createTextNode(" · "));
      if (it.fit) f.append(document.createTextNode(it.fit));
      body.append(f);
    }
    if (it.shops?.length) {
      const sp = el("p", "item__shops");
      sp.append(el("b", "", `${t("res.in_city", "In")} ${req.city}: `));
      const shopPrices = it.shops.map(sh => ({ name: sh.name, url: sh.url, price: Number(sh.price) || null })).filter(s => s.price !== null);
      const cheapestPrice = shopPrices.length ? Math.min(...shopPrices.map(s => s.price)) : null;
      it.shops.forEach((sh, j) => {
        const a = el("a", "", sh.name);
        a.href = sh.url; a.target = "_blank"; a.rel = "noopener noreferrer";
        sp.append(a);
        if (cheapestPrice !== null && Number(sh.price) === cheapestPrice) {
          sp.append(el("span", "item__cheapest", t("res.best_price", "Best price")));
        }
        if (j < it.shops.length - 1) sp.append(document.createTextNode(", "));
      });
      body.append(sp);
    }
    const links = el("div", "item__links");
    (it.links || []).forEach(l => {
      const a = el("a", "", l.label);
      a.href = l.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      links.append(a);
    });
    body.append(links);
    const skip = el("label", "item__skip");
    const cb = Object.assign(document.createElement("input"), { type: "checkbox", checked: skipped.has(i) });
    li.classList.toggle("is-skipped", cb.checked);
    cb.addEventListener("change", () => {
      cb.checked ? skipped.add(i) : skipped.delete(i);
      li.classList.toggle("is-skipped", cb.checked);
      room3d?.setOff(i, cb.checked);
      updateTotal();
    });
    skip.append(cb, document.createTextNode(" " + t("res.skip_item", "I already have this / skip")));
    body.append(skip);
    const swap = el("button", "item__3d", t("res.swap", "Swap"));
    swap.type = "button";
    swap.addEventListener("click", () => swapItem(i, li, swap));
    const see = el("button", "item__3d", t("res.see_3d", "See it in 3D"));
    see.type = "button";
    see.addEventListener("click", () => {
      const stage = $("[data-room3d]");
      if (room3d?.getCameraView?.() === "top") {
        room3d.setCameraView("iso");
        stage?.querySelectorAll("[data-cam]").forEach(b => b.classList.toggle("is-on", b.dataset.cam === "iso"));
      }
      const bareBtn = stage?.querySelector("[data-bare]");
      if (bareBtn?.classList.contains("is-active")) {
        room3d?.toggleBare(false);
        bareBtn.classList.remove("is-active");
        bareBtn.setAttribute("aria-pressed", "false");
      }
      room3d?.select(i);
      if (stage) {
        const y = stage.getBoundingClientRect().top + window.scrollY - 80;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      }
    });
    const acts = el("div", "item__acts");
    acts.append(see, swap);
    body.append(acts);
    // Alternatives row for real products
    const alternatives = (Array.isArray(it.alternatives) ? it.alternatives : []).filter(alt => alt.currency === cur);
    if (it.real && alternatives.length) {
      const altWrap = el("div", "item__alternatives");
      altWrap.append(el("p", "item__alternatives-title", t("res.other_choices", "Other choices")));
      const altRow = el("div", "item__alt-row");
      alternatives.forEach(alt => {
        const card = el("div", "item__alt-card");
        if (alt.image) {
          const img = el("img");
          Object.assign(img, { src: alt.image, alt: "", loading: "lazy", width: 140, height: 140 });
          img.onerror = () => img.remove();
          card.append(img);
        }
        const cardBody = el("div", "item__alt-card-body");
        cardBody.append(el("b", "", alt.title || "Alternative"));
        cardBody.append(el("span", "", money(alt.price || 0, cur)));
        const useBtn = el("button", "item__alt-use", t("res.use_this", "Use this"));
        useBtn.type = "button";
        useBtn.disabled = alt.price > remainingForItem(data, req, i);
        if (useBtn.disabled) useBtn.textContent = "Over budget";
        useBtn.addEventListener("click", () => {
          if (last?.data !== data || alt.price > remainingForItem(data, req, i)) return;
          afterSrc = ""; // the AI room photo no longer matches the plan
          data.items[i] = {
            ...it,
            name: alt.title || it.name,
            price: alt.price,
            size: alt.sizeText || "",
            product: alt,
            alternatives: [it.product, ...alternatives.filter(option => option !== alt)].slice(0, 2),
            photo: alt.image ? { url: alt.image, by: alt.shop, byUrl: alt.url, siteUrl: alt.url } : it.photo
          };
          const y = li.getBoundingClientRect().top;
          renderResults(data, req, { keepPlace: true });
          const nli = $(`.item[data-i="${i}"]`);
          if (nli) window.scrollBy({ top: nli.getBoundingClientRect().top - y });
        });
        cardBody.append(useBtn);
        card.append(cardBody);
        altRow.append(card);
      });
      altWrap.append(altRow);
      body.append(altWrap);
    }
    li.dataset.i = i;
    li.append(num, body, el("span", "item__price", money(Number(it.price) || 0, cur)));
    list.append(li);
  });
  updateItemsFilter();

  // Paint palette
  const pal = (data.palette || []).filter(c => /^#[0-9A-F]{6}$/i.test(c.hex));
  const sw = $("[data-swatches]");
  sw.replaceChildren();
  pal.forEach(c => {
    const b = el("button", "swatch");
    b.type = "button";
    const chip = el("i"); chip.style.background = c.hex;
    const txt = el("span"); txt.append(el("b", "", c.name), el("small", "", c.use || ""));
    const code = el("code", "", c.hex);
    b.append(chip, txt, code);
    b.setAttribute("aria-label", `${c.name}, ${c.hex}. Copy color code`);
    b.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(c.hex); code.textContent = "Copied"; }
      catch { code.textContent = c.hex; }
      b.classList.add("is-copied");
      setTimeout(() => { code.textContent = c.hex; b.classList.remove("is-copied"); }, 1400);
    });
    const li = el("li"); li.append(b); sw.append(li);
  });
  $("[data-palette]").hidden = !pal.length;

  // 3D view of the plan
  const stage = $("[data-room3d]");
  stage.hidden = false;
  // Show loading indicator while room3d.js loads
  let loader = stage.querySelector(".room3d__loading");
  if (!loader) {
    loader = el("div", "room3d__loading");
    loader.append(el("div", "room3d__spinner"));
    stage.prepend(loader);
  }
  loader.hidden = false;
  const planTone = pal.length ? [pal[0].hex, (pal[1] || pal[0]).hex] : null;
  const toolsBar = stage.querySelector(".room3d__tools");
  if (toolsBar && !toolsBar._ro) {
    toolsBar._ro = new ResizeObserver(() => stage.style.setProperty("--tb", `${toolsBar.offsetHeight}px`));
    toolsBar._ro.observe(toolsBar);
  }
  const tones = [...stage.querySelectorAll("[data-tone]")];
  stage.querySelector('[data-tone="plan"]').hidden = !planTone;
  const rotBtn = stage.querySelector("[data-rotate]");
  const lightBtn = stage.querySelector("[data-light-mode]");
  const dimsBtn = stage.querySelector("[data-dims]");
  const bareBtn = stage.querySelector("[data-bare]");
  const fsBtn = stage.querySelector("[data-fullscreen]");
  const floorBtns = [...stage.querySelectorAll("[data-floor]")];
  const camBtns = [...stage.querySelectorAll("[data-cam]")];

  // Reset 3D toolbar button states for the new room scene
  camBtns.forEach(x => x.classList.toggle("is-on", x.dataset.cam === "iso"));
  floorBtns.forEach(x => x.classList.toggle("is-on", x.dataset.floor === "oak"));
  if (lightBtn) {
    lightBtn.dataset.lightMode = "day";
    lightBtn.textContent = t("d3.day", "☀️ Day");
  }
  if (dimsBtn) {
    dimsBtn.classList.remove("is-active");
    dimsBtn.setAttribute("aria-pressed", "false");
  }
  if (bareBtn) {
    bareBtn.classList.remove("is-active");
    bareBtn.setAttribute("aria-pressed", "false");
  }

  import("./room3d.js")
    .then(m => {
      loader.hidden = true;
      const toneOf = t => (t === "plan" ? planTone : m.TONES[t]);
      const setTone = t => {
        room3d?.setWalls(...toneOf(t));
        tones.forEach(b => { b.classList.toggle("is-on", b.dataset.tone === t); b.setAttribute("aria-pressed", b.dataset.tone === t); });
      };
      tones.forEach(b => (b.onclick = () => setTone(b.dataset.tone)));

      floorBtns.forEach(b => (b.onclick = () => {
        room3d?.setFloor(b.dataset.floor);
        floorBtns.forEach(x => x.classList.toggle("is-on", x === b));
      }));

      camBtns.forEach(b => (b.onclick = () => {
        room3d?.setCameraView(b.dataset.cam);
        camBtns.forEach(x => x.classList.toggle("is-on", x === b));
      }));

      if (lightBtn) {
        lightBtn.onclick = () => {
          const isNight = lightBtn.dataset.lightMode === "night";
          const next = isNight ? "day" : "night";
          lightBtn.dataset.lightMode = next;
          lightBtn.textContent = next === "night" ? t("d3.night", "🌙 Night") : t("d3.day", "☀️ Day");
          room3d?.setLighting(next);
        };
      }

      if (rotBtn) rotBtn.onclick = () => room3d?.rotateSelected();
      if (fsBtn) {
        fsBtn.onclick = () => {
          const isFs = room3d?.toggleFullscreen();
          fsBtn.textContent = isFs ? "✕" : "⛶";
        };
      }
      if (dimsBtn) {
        dimsBtn.onclick = () => {
          const on = room3d?.toggleDimensions();
          dimsBtn.classList.toggle("is-active", Boolean(on));
          dimsBtn.setAttribute("aria-pressed", String(Boolean(on)));
        };
      }
      if (bareBtn) {
        bareBtn.onclick = () => {
          const on = room3d?.toggleBare();
          bareBtn.classList.toggle("is-active", Boolean(on));
          bareBtn.setAttribute("aria-pressed", String(Boolean(on)));
        };
      }

      room3d = m.showRoom(stage, data.items, {
        money: n => money(Number(n) || 0, cur),
        city: req.city,
        dims: req.roomW && req.roomL ? { w: req.roomW, l: req.roomL } : null,
        onMoved: () => ($("[data-reset]").hidden = false),
        walls: planTone || m.TONES.light,
        onSelect: i => {
          if (rotBtn) rotBtn.hidden = false;
          list.querySelectorAll(".item").forEach(x => x.classList.toggle("is-sel", +x.dataset.i === i));
        }
      });
      setTone(planTone ? "plan" : "light");
      skipped.forEach(i => room3d.setOff(i, true));
      startModel3d(data.items); // boxes are drawn; real product models swap in when ready
      if ((DEMO || localPreview) && !usingSample && photo?.dataUrl && !afterSrc) {
        clearTimeout(afterTimer);
        afterTimer = setTimeout(() => {
          const cmp = $("[data-after-cmp]");
          if (!room3d || afterSrc || !cmp?.hidden) return;
          const cap = cmp.querySelector("figcaption");
          if (cap) cap.textContent = t("res.local_preview", "Local preview without AI key: slide to compare your photo with the 3D plan. Deploy on Vercel with GEMINI_API_KEY to edit your actual photo.");
          const snap = room3d.snapshot(`${req.room} in ${req.city}`, $("[data-total]")?.textContent || "");
          $("[data-after-img]").src = snap;
          afterSrc = snap;
          $("[data-after-range]").value = "50";
          $("[data-after-top]").style.clipPath = "inset(0 0 0 50%)";
          cmp.style.setProperty("--x", "50%");
          cmp.hidden = false;
          $("[data-after-btn]").hidden = true;
        }, 1200);
      }
    })
    .catch(err => {
      console.error("3D view failed:", err);
      loader.hidden = true;
      stage.querySelector("[data-room-note]").textContent = IS_FILE
        ? "To use the 3D viewer, open the demo through the local preview server."
        : t("d3.no_webgl", "Could not start 3D viewer in this browser (WebGL or Three.js CDN unavailable).");
    });

  $("[data-move]")?.setAttribute("aria-pressed", "false");
  $("[data-reset]").hidden = true;
  if (rotBtn) rotBtn.hidden = true;
  $("[data-room-note]").textContent = t("d3.note", "Drag piece to move · Drag background to orbit 360° · Scroll to zoom · Press R to rotate");

  // Ask box: start fresh for each new plan (but keep the chat when only the language changed)
  if (!samePlan) $("[data-ask-log]").replaceChildren();
  $("[data-ask-error]").hidden = true;

  renderStores(data, req);
  $("[data-aff]").hidden = !data.affiliate;
  setupAfter(req);
  if (samePlan && afterSrc) { $("[data-after-img]").src = afterSrc; $("[data-after-cmp]").hidden = false; $("[data-after-btn]").hidden = true; } // keep the paid AI photo
  $("[data-share-note]").textContent = "";

  show("results");
  if (!keepPlace) window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- real 3D models (Tripo image-to-3D), swapped into the box slots ---------- */
let model3dRun = 0;
const MODEL3D_MAX = 8;          // at most 8 new models per scan
const MODEL3D_CONC = 3;         // requests in flight at once
const MODEL3D_TIMEOUT = 180000; // poll for at most 3 minutes, then keep the box

function startModel3d(items) {
  const run = ++model3dRun;     // a newer render cancels the previous run's polling
  if (DEMO || localPreview || last?.data.sample) return;
  const queue = [];
  items.slice(0, MODEL3D_MAX).forEach((it, i) => {
    const imageUrl = it.real && (it.product?.image || (/^https:\/\//i.test(it.photo?.url || "") ? it.photo.url : "")) || "";
    if (imageUrl) queue.push({ i, imageUrl, dot: modelDot(i) });
  });
  let inFlight = 0;
  const pump = () => {
    if (run !== model3dRun) return;
    while (inFlight < MODEL3D_CONC && queue.length) {
      const j = queue.shift();
      inFlight++;
      runModelJob(j, run).finally(() => { inFlight--; pump(); });
    }
  };
  pump();
}

// small "3D loading" marker on the item, removed when the model arrives or gives up
function modelDot(i) {
  const acts = document.querySelector(`.item[data-i="${i}"] .item__acts`);
  if (!acts) return null;
  const d = el("span", "item__3d-dot", "3D…");
  d.title = "Real 3D model of this product is loading";
  d.style.cssText = "font-size:11px;color:#4A5A3C;border:1px solid #4A5A3C;border-radius:4px;padding:1px 6px;align-self:center;";
  acts.prepend(d);
  return d;
}

const sleepMs = ms => new Promise(r => setTimeout(r, ms));

async function runModelJob(j, run) {
  try {
    let d = await fetch("/api/model3d", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageUrl: j.imageUrl })
    }).then(r => r.json()).catch(() => null);
    const deadline = Date.now() + MODEL3D_TIMEOUT;
    while (d && d.status === "pending" && d.productKey && Date.now() < deadline && run === model3dRun) {
      await sleepMs(5000);
      d = await fetch(`/api/model3d?key=${encodeURIComponent(d.productKey)}`)
        .then(r => r.json()).catch(() => null);
    }
    if (run !== model3dRun) return;
    j.dot?.remove();
    if (d && d.status === "ready" && /^https:\/\//i.test(d.glbUrl || "")) room3d?.upgradeItem(j.i, d.glbUrl);
  } catch {
    j.dot?.remove(); // any failure: the box stays
  }
}

/* ---------- where to buy: shop cards ---------- */
const LEVEL = ["", "Budget", "Mid-range", "Premium"];
const KIND = { store: "Store", online: "Online market", bazaar: "Bazaar", used: "Second-hand" };
let storesFilterKind = "";
function renderStores(data, req) {
  const section = $("[data-stores]").closest("section");
  const ul = $("[data-stores]");
  ul.replaceChildren();
  $("[data-stores-city]").textContent = req.city;
  const stores = data.stores || [];
  section.hidden = !stores.length;
  if (!stores.length) return;
  // Filter chips
  let filtersWrap = section.querySelector(".stores__filters");
  if (!filtersWrap) {
    filtersWrap = el("div", "stores__filters");
    ul.parentNode.insertBefore(filtersWrap, ul);
  }
  filtersWrap.replaceChildren();
  const kinds = [...new Set(stores.map(s => s.kind || "store"))];
  const allChip = el("button", "stores__chip" + (!storesFilterKind ? " is-on" : ""), "All");
  allChip.type = "button";
  allChip.addEventListener("click", () => { storesFilterKind = ""; renderStores(data, req); });
  filtersWrap.append(allChip);
  kinds.forEach(k => {
    const chip = el("button", "stores__chip" + (storesFilterKind === k ? " is-on" : ""), KIND[k] || k);
    chip.type = "button";
    chip.addEventListener("click", () => { storesFilterKind = k; renderStores(data, req); });
    filtersWrap.append(chip);
  });
  const filtered = storesFilterKind ? stores.filter(s => (s.kind || "store") === storesFilterKind) : stores;
  filtered.forEach(st => {
    const li = el("li", "store");
    const head = el("div", "store__head");
    const badge = el("span", st.known ? "badge badge--ok" : "badge", st.known ? "Known" : "AI found");
    if (st.known) badge.title = "Hand-verified shop data for this country";
    else badge.title = "Found by live web search; verify before buying";
    head.append(el("h3", "", st.name), badge);
    li.append(el("span", "kind", KIND[st.kind] || KIND.store), head);
    const meta = [LEVEL[st.price] || "", st.sells].filter(Boolean).join(" · ");
    if (meta) li.append(el("p", "store__sells", meta));
    if (st.items?.length) li.append(el("p", "store__for", `For your plan: ${st.items.join(", ")}`));
    const links = el("div", "store__links");
    if (st.site) links.append(link("Website", st.site));
    if (st.map) links.append(link(`Map in ${req.city}`, st.map));
    li.append(links);
    ul.append(li);
  });
}

/* ---------- AI "after" photo of the user's own room ---------- */
function setupAfter(req) {
  clearTimeout(afterTimer);
  const box = $("[data-after]");
  const cmp = $("[data-after-cmp]");
  const err = $("[data-after-error]");
  const btn = $("[data-after-btn]");
  const beforeSrc = photo?.dataUrl || (DEMO || localPreview ? "images/hero-before.jpg" : "");
  box.hidden = !beforeSrc;
  cmp.hidden = true; err.hidden = true;
  btn.hidden = false; btn.disabled = false; btn.textContent = t("res.after_btn", "Make my room photo");
  if (!beforeSrc) return;
  $("[data-after-before]").src = beforeSrc;
  const showCmp = (src, caption) => {
    $("[data-after-img]").src = src;
    afterSrc = src;
    const cap = cmp.querySelector("figcaption");
    if (cap && caption) cap.textContent = caption;
    $("[data-after-range]").value = "50";
    $("[data-after-top]").style.clipPath = "inset(0 0 0 50%)";
    cmp.style.setProperty("--x", "50%");
    cmp.hidden = false;
    btn.hidden = true;
  };
  // In sample preview mode, immediately reveal the combined Before / After room makeover slider
  if ((DEMO || localPreview) && usingSample) {
    showCmp("images/hero-after.jpg");
  }
  btn.onclick = async () => {
    err.hidden = true;
    btn.disabled = true; btn.textContent = "Making your room photo…";
    try {
      let src, cap = "";
      const fallbackAfter = () => {
        if (!usingSample && photo?.dataUrl && room3d) {
          cap = t("res.local_preview", "Local preview without AI key: slide to compare your photo with the 3D plan. Deploy on Vercel with GEMINI_API_KEY to edit your actual photo.");
          return room3d.snapshot(`${req.room} in ${req.city}`, $("[data-total]")?.textContent || "");
        }
        return "images/hero-after.jpg";
      };
      if (DEMO || localPreview) {
        await new Promise(r => setTimeout(r, 900));
        src = fallbackAfter();
      } else {
        const { data } = last;
        const res = await fetch("/api/after", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            image: photo.base64, mime: photo.mime, style: req.style, keep: req.keep,
            palette: data.palette || [],
            items: data.items.filter((_, i) => !$(`.item[data-i="${i}"]`)?.classList.contains("is-skipped")).map(({ name, placement }) => ({ name, placement }))
          })
        });
        const j = await res.json().catch(() => ({}));
        if (IS_LOCAL && res.status === 404 && !j.error) {
          localPreview = true;
          src = fallbackAfter();
        } else {
          if (!res.ok) throw new Error(j.error || `Something went wrong (${res.status}).`);
          src = j.image;
        }
      }
      showCmp(src, cap);
    } catch (e) {
      fail(err, e.message);
      btn.disabled = false; btn.textContent = "Try again";
    }
  };
}
$("[data-after-range]").addEventListener("input", e => {
  $("[data-after-top]").style.clipPath = `inset(0 0 0 ${e.target.value}%)`;
  $("[data-after-cmp]").style.setProperty("--x", e.target.value + "%");
});

/* ---------- share link (plan packed into the URL, nothing stored) ---------- */
async function pack(obj) {
  const stream = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = ""; bytes.forEach(b => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function unpack(str) {
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return JSON.parse(await new Response(stream).text());
}
// Shared data comes from a URL anyone can edit: keep only https links
function scrub(v) {
  if (Array.isArray(v)) return v.map(scrub);
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (typeof x === "string" && /url$|^site$|^map$/i.test(k)) { if (/^https:\/\//i.test(x)) o[k] = x; }
      else o[k] = scrub(x);
    }
    return o;
  }
  return v;
}
$("[data-share]").addEventListener("click", async () => {
  if (!last) return;
  const note = $("[data-share-note]");
  try {
    const { data, req } = last;
    const keepReq = (({ room, style, city, country, countryName, currency, budgetMin, budgetMax, buyFrom }) => ({ room, style, city, country, countryName, currency, budgetMin, budgetMax, buyFrom }))(req);
    const url = `${location.origin}${location.pathname}#plan=${await pack({ v: 1, req: keepReq, data })}`;
    const title = `My ${req.room.toLowerCase()} plan on PlanHome`;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title, url });
    else { await navigator.clipboard.writeText(url); note.textContent = "Link copied. Paste it in WhatsApp or anywhere."; }
  } catch (e) {
    if (e?.name !== "AbortError") note.textContent = "Could not make a link in this browser.";
  }
});
if (SHARED) {
  unpack(location.hash.slice(6))
    .then(p => {
      const { data, req } = scrub(p);
      if (!Array.isArray(data?.items) || !req?.currency) throw new Error("bad");
      document.body.prepend(el("div", "demo-banner", "Someone shared this room plan with you. Make your own with Try PlanHome."));
      renderResults(data, req);
    })
    .catch(() => show("scan"));
}

/* ---------- swap one item ---------- */
async function swapItem(i, li, btn) {
  const { data, req } = last;
  const it = data.items[i];
  li.querySelector(".swap")?.remove();
  const box = el("div", "swap");
  box.append(el("p", "swap__wait", "Finding 2 other choices…"));
  li.querySelector(".item__body").append(box);
  btn.disabled = true;
  try {
    let options;
    if (DEMO || localPreview || data.sample) {
      await new Promise(r => setTimeout(r, 900));
      options = [0.7, 1.05].map((f, k) => ({
        ...it,
        name: (k ? "Darker walnut take on: " : "Cheaper pick: ") + it.name,
        price: Math.round(it.price * f * 100) / 100,
        why: k ? "Same size, warmer wood tone for a cosier look." : "Same shape and size, simpler finish, lower price.",
        real: false,
        product: null,
        alternatives: []
      }));
    } else {
      const res = await fetch("/api/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: { name: it.name, category: it.category, price: it.price, placement: it.placement },
          others: data.items.filter((_, k) => k !== i).map(x => x.name),
          country: req.country, countryName: req.countryName, city: req.city, currency: req.currency,
          lang: getLang(),
          style: req.style, room: req.room, buyFrom: req.buyFrom, budgetLeft: remainingForItem(data, req, i) - it.price
        })
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Something went wrong (${res.status}).`);
      options = j.options;
    }
    options = options.filter(o => o.price > 0 && o.price <= remainingForItem(data, req, i));
    if (!options.length) throw new Error("No alternatives fit the remaining budget.");
    box.replaceChildren(el("p", "swap__title", "Other choices"));
    options.forEach(o => {
      const card = el("div", "swap__opt");
      const txt = el("div");
      txt.append(el("b", "", o.name), el("p", "", o.why || ""));
      const right = el("div", "swap__right");
      right.append(el("span", "item__price", money(o.price, req.currency)));
      const use = el("button", "btn btn--sm swap__use", "Use this");
      use.type = "button";
      use.addEventListener("click", () => {
        if (last?.data !== data || o.price > remainingForItem(data, req, i)) return;
        afterSrc = ""; // the AI room photo no longer matches the plan
        data.items[i] = { ...o, photo: null };
        const y = li.getBoundingClientRect().top;
        renderResults(data, req, { keepPlace: true });
        const nli = $(`.item[data-i="${i}"]`);
        if (nli) window.scrollBy({ top: nli.getBoundingClientRect().top - y });
      });
      right.append(use);
      card.append(txt, right);
      box.append(card);
    });
    const close = el("button", "link swap__close", "Keep the first one");
    close.type = "button";
    close.addEventListener("click", () => box.remove());
    box.append(close);
  } catch (e) {
    box.replaceChildren(el("p", "error", e.message));
  } finally {
    btn.disabled = false;
  }
}

/* ---------- 3D: move items ---------- */
const moveBtn = $("[data-move]");
moveBtn.addEventListener("click", () => {
  const on = moveBtn.getAttribute("aria-pressed") !== "true";
  moveBtn.setAttribute("aria-pressed", on);
  room3d?.setMoveMode(on);
  $("[data-room-note]").textContent = on
    ? "Drag furniture across the floor. Or tap a price, then use the arrow keys."
    : t("d3.note", "Drag piece to move · Drag background to orbit 360° · Scroll to zoom · Press R to rotate");
});
$("[data-reset]").addEventListener("click", () => { room3d?.resetLayout(); $("[data-reset]").hidden = true; });

/* ---------- 3D snapshot ---------- */
$("[data-snap]").addEventListener("click", () => {
  if (!room3d || !last) return;
  const { data, req } = last;
  const total = $("[data-total]").textContent;
  const url = room3d.snapshot(`${req.room} in ${req.city}`, total ? `Total ${total}` : "");
  const a = Object.assign(document.createElement("a"), { href: url, download: `planhome-${(req.city || "room").toLowerCase().replace(/\W+/g, "-")}.png` });
  document.body.append(a); a.click(); a.remove();
});

/* ---------- export PDF lookbook ---------- */
// The lookbook is built as HTML text, so every value from the plan (AI text or a shared link) must be escaped.
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeImg = v => (/^(data:image\/(png|jpeg|webp);base64,|https:\/\/|images\/)/.test(String(v || "")) ? esc(v) : "");
$("[data-export-pdf]")?.addEventListener("click", () => {
  if (!last) return;
  const { data, req } = last;
  const cur = req.currency;
  const snapUrl = room3d?.snapshot(`${req.room} in ${req.city}`, $("[data-total]")?.textContent || "") || "";
  const beforeImg = photo?.dataUrl || "";
  const afterImg = $("[data-after-img]")?.src || "";
  const pal = (data.palette || []).filter(c => /^#[0-9A-F]{6}$/i.test(c.hex));

  const win = window.open("", "_blank");
  if (!win) {
    alert("Please allow popups to open the PDF Lookbook.");
    return;
  }

  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>PlanHome Lookbook — ${esc(req.room)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600&family=Geist:wght@400;500;600&display=swap" rel="stylesheet">
  <style>
    @page { size: A4; margin: 16mm 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Geist', system-ui, sans-serif; color: #1C1C19; margin: 0; padding: 24px; background: #FFF; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #3F4E33; padding-bottom: 14px; margin-bottom: 22px; }
    .brand { font-family: 'Fraunces', serif; font-size: 26px; font-weight: 600; color: #3F4E33; }
    .brand em { font-style: italic; font-weight: 400; }
    .meta { text-align: right; font-size: 13px; color: #5C5A52; }
    .title { font-family: 'Fraunces', serif; font-size: 30px; margin: 0 0 6px; color: #1C1C19; }
    .summary { font-size: 15px; color: #3F4E33; margin: 0 0 20px; line-height: 1.45; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 22px; page-break-inside: avoid; }
    .hero-img { width: 100%; height: 260px; object-fit: cover; border-radius: 8px; border: 1px solid #E3DEC3; background: #F4F1EA; }
    .hero-box { display: flex; flex-direction: column; gap: 6px; }
    .hero-box h4 { margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: #5C5A52; }
    .palette-row { display: flex; gap: 10px; margin-bottom: 22px; page-break-inside: avoid; flex-wrap: wrap; }
    .swatch { display: flex; align-items: center; gap: 8px; font-size: 12px; background: #F4F1EA; padding: 6px 12px; border-radius: 6px; border: 1px solid #E3DEC3; }
    .swatch-color { width: 22px; height: 22px; border-radius: 4px; border: 1px solid rgba(0,0,0,.15); }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 13px; }
    th { text-align: left; padding: 8px 10px; background: #3F4E33; color: #FFF; font-weight: 600; }
    td { padding: 9px 10px; border-bottom: 1px solid #E3DEC3; vertical-align: top; }
    tr:nth-child(even) td { background: #FAF8F5; }
    .price-col { text-align: right; font-weight: 600; font-family: 'Fraunces', serif; font-size: 15px; }
    .total-box { margin-top: 18px; text-align: right; font-size: 18px; font-family: 'Fraunces', serif; color: #3F4E33; padding: 12px; background: #F4F1EA; border-radius: 6px; }
    .print-btn { position: fixed; right: 24px; bottom: 24px; background: #3F4E33; color: #FFF; border: none; padding: 12px 24px; font: 600 15px 'Geist', sans-serif; border-radius: 999px; cursor: pointer; box-shadow: 0 4px 16px rgba(0,0,0,0.25); z-index: 100; }
    .print-btn:hover { background: #2E3A25; }
    @media print { .print-btn { display: none; } }
  </style>
</head>
<body>
  <button class="print-btn" onclick="window.print()">🖨️ Print / Save as PDF</button>
  <div class="header">
    <div>
      <div class="brand">Plan<em>Home</em></div>
      <div style="font-size: 12px; color: #5C5A52; margin-top: 2px;">Design Proposal & Shopping Lookbook</div>
    </div>
    <div class="meta">
      <div><b>${esc(req.room)}</b> · ${esc(req.style)}</div>
      <div>${esc(req.city)}, ${esc(req.countryName)}</div>
      <div>Date: ${esc(new Date().toLocaleDateString())}</div>
    </div>
  </div>

  <h1 class="title">${esc(req.room)} Design Plan</h1>
  <p class="summary">${esc(data.summary || "")}</p>

  <div class="grid">
    ${snapUrl ? `<div class="hero-box"><h4>3D Layout & Placements</h4><img class="hero-img" src="${safeImg(snapUrl)}"></div>` : ""}
    ${afterImg ? `<div class="hero-box"><h4>AI Makeover Preview</h4><img class="hero-img" src="${safeImg(afterImg)}"></div>` : (beforeImg ? `<div class="hero-box"><h4>Original Room</h4><img class="hero-img" src="${safeImg(beforeImg)}"></div>` : "")}
  </div>

  ${pal.length ? `
    <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: #5C5A52; margin-bottom: 6px;">Suggested Wall Paint Palette</div>
    <div class="palette-row">
      ${pal.map(c => `
        <div class="swatch">
          <div class="swatch-color" style="background: ${esc(c.hex)};"></div>
          <div><b>${esc(c.name)}</b><br><code>${esc(c.hex)}</code></div>
        </div>
      `).join("")}
    </div>
  ` : ""}

  <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: #5C5A52; margin-top: 20px;">Furniture & Decor Shopping Checklist</div>
  <table>
    <thead>
      <tr>
        <th style="width: 30px;">#</th>
        <th>Item</th>
        <th>Where in Room</th>
        <th>Shops in ${esc(req.city)}</th>
        <th style="text-align: right;">Price</th>
      </tr>
    </thead>
    <tbody>
      ${data.items.map((it, i) => `
        <tr>
          <td>${String(i + 1).padStart(2, "0")}</td>
          <td><b>${esc(it.name)}</b><br><small style="color: #5C5A52;">${esc(it.why || "")}</small></td>
          <td>${esc(it.placement || "")}</td>
          <td>${esc((it.shops || []).map(s => s.name).join(", ") || "Local shops")}</td>
          <td class="price-col">${esc(money(it.price, cur))}</td>
        </tr>
      `).join("")}
    </tbody>
  </table>

  <div class="total-box">
    Estimated Total: <b>${esc($("[data-total]")?.textContent || "")}</b> (Budget: ${esc(money(req.budgetMin, cur))}–${esc(money(req.budgetMax, cur))})
  </div>
</body>
</html>`);
  win.document.close();
});

/* ---------- print checklist ---------- */
$("[data-print]").addEventListener("click", () => {
  if (!last) return;
  const { req } = last;
  let head = $("[data-print-head]");
  if (!head) {
    head = el("div", "print-only");
    head.dataset.printHead = "";
    $("[data-view=results]").prepend(head);
  }
  head.replaceChildren(
    el("h1", "", "PlanHome shopping checklist"),
    el("p", "", `${req.room} · ${req.style} · ${req.city}, ${req.countryName} · Budget ${money(req.budgetMin, req.currency)}–${money(req.budgetMax, req.currency)} · Total ${$("[data-total]").textContent}`)
  );
  window.print();
});

/* ---------- export CSV checklist ---------- */
$("[data-export-csv]")?.addEventListener("click", () => {
  if (!last) return;
  const { data, req } = last;
  // Every cell is quoted, and text that starts like a formula (= + - @) gets a leading ' so Excel
  // shows it as text instead of running it (plan text can come from the AI or a shared link).
  const cell = v => {
    let t = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const rows = [
    ["#", "Item Name", "Category", "Where in Room", "Size", "Estimated Price", "Currency", "Shops", "Product Link", "Why"].map(cell)
  ];
  data.items.forEach((it, i) => {
    const isSkipped = document.querySelector(`.item[data-i="${i}"]`)?.classList.contains("is-skipped");
    if (isSkipped) return;
    const shops = (it.shops || []).map(s => s.name).join("; ");
    const link = it.product?.url || it.links?.[0]?.url || "";
    rows.push([i + 1, it.name, it.category, it.placement, it.size, Number(it.price) || 0, req.currency, shops, link, it.why].map(cell));
  });
  const csvContent = "\uFEFF" + rows.map(r => r.join(",")).join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: `planhome-${(req.room || "plan").toLowerCase()}-${(req.city || "city").toLowerCase()}.csv`
  });
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

/* ---------- ask the stylist ---------- */
const askForm = $("[data-ask]");
const askInput = $("#ask-q");
const askLog = $("[data-ask-log]");
const askErr = $("[data-ask-error]");
askForm.querySelectorAll("[data-q]").forEach(b => b.addEventListener("click", () => { askInput.value = b.dataset.q; askForm.requestSubmit(); }));
askForm.addEventListener("submit", async e => {
  e.preventDefault();
  askErr.hidden = true;
  const q = askInput.value.trim();
  if (q.length < 3) return fail(askErr, "Type a question first, e.g. a cheaper sofa or curtain colors.");
  if (!last) return;
  const btn = $("[data-ask-btn]");
  btn.disabled = true; btn.textContent = "Asking…";
  askLog.append(el("li", "q", q));
  const wait = el("li", "a is-wait", "Thinking…");
  askLog.append(wait);
  askInput.value = "";
  try {
    let answer;
    if (DEMO || localPreview) {
      await new Promise(r => setTimeout(r, 900));
      answer = "Demo answer: swap the oak coffee table for a 70 cm pine one with a light oil finish. Same round shape keeps the walkway clear, and it saves about a third of the price. Put the savings toward a second lamp.";
    } else {
      const { data, req } = last;
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q, room: req.room, style: req.style, city: req.city, country: req.countryName,
          currency: req.currency, budgetMax: req.budgetMax, lang: getLang(),
          plan: { summary: data.summary, items: data.items.map(({ name, price, placement }) => ({ name, price, placement })) }
        })
      });
      const j = await res.json().catch(() => ({}));
      if (IS_LOCAL && res.status === 404 && !j.error) {
        localPreview = true;
        answer = "Demo answer: swap the oak coffee table for a 70 cm pine one with a light oil finish. Same round shape keeps the walkway clear, and it saves about a third of the price. Put the savings toward a second lamp.";
      } else {
        if (!res.ok) throw new Error(j.error || `Something went wrong (${res.status}).`);
        answer = j.answer;
      }
    }
    wait.textContent = answer;
    wait.classList.remove("is-wait");
  } catch (err) {
    wait.remove();
    fail(askErr, err.message);
  } finally {
    btn.disabled = false; btn.textContent = "Ask";
  }
});

$("[data-save-signup]").addEventListener("click", () => {
  wantSave = true;
  show("auth");
  window.scrollTo({ top: 0, behavior: "smooth" });
});

/* ---------- helpers ---------- */
function link(text, url) {
  const a = el("a", "", text);
  if (/^https:\/\//i.test(url || "")) { a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; }
  return a;
}
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}
function fail(node, msg) { node.textContent = msg; node.hidden = false; }
function friendly(m = "") {
  if (/already registered/i.test(m)) return "This email already has an account. Use Log in.";
  if (/invalid login/i.test(m)) return "Wrong email or password.";
  if (/email not confirmed/i.test(m)) return "Please confirm your email first (check your inbox).";
  if (/rate limit/i.test(m)) return "Too many tries. Wait a minute and try again.";
  return m || "Something went wrong. Try again.";
}

// Sample result for demo mode only (prices scale to the budget)
const DEMO_AZ = {
  JYSK: ["store", "Beds, mattresses, textiles, basics", 1], Embawood: ["store", "Flat-pack furniture, sofas, kitchens", 2],
  "English Home": ["store", "Textiles, decor, small furniture", 2], "Perla Furniture": ["store", "Living and bedroom furniture", 2],
  Birmarket: ["online", "Online marketplace (was Umico)", 1], "Tap.az": ["used", "Classifieds, new and used", 1], "Lalafo.az": ["used", "Classifieds, new and used", 1]
};
function demoShops(req, category) {
  if (req.country !== "AZ") return [`${category} shops`, "Furniture stores"];
  const want = req.buyFrom || ["store", "online"];
  const pick = { Seating: ["Embawood", "Perla Furniture", "Tap.az"], Tables: ["JYSK", "Birmarket", "Lalafo.az"], Textiles: ["English Home", "Birmarket"], Lighting: ["JYSK", "Birmarket"], Decor: ["English Home", "Birmarket"] }[category] || ["JYSK"];
  const ok = pick.filter(n => want.includes(DEMO_AZ[n][0]));
  return ok.length ? ok : pick.slice(0, 1);
}
const uPhoto = id => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=400&h=400&q=70`;
const phPhoto = id => `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=400`;
const DEMO_ROOM_PHOTOS = {
  living: [
    uPhoto("1590251024078-8a6d9f90b02d"),
    uPhoto("1692262089751-7e26b69ad8d1"),
    uPhoto("1631510083755-11ecb5172d81"),
    uPhoto("1759244328661-9f8b9d0e7737"),
    uPhoto("1630567034321-8acd5e482fa5"),
    uPhoto("1556597243-3e1b4a3449a4")
  ],
  bedroom: [
    phPhoto("old_bed_frame"),
    phPhoto("side_table_01"),
    uPhoto("1631510083755-11ecb5172d81"),
    phPhoto("modern_wooden_cabinet"),
    uPhoto("1630567034321-8acd5e482fa5"),
    uPhoto("1759244328661-9f8b9d0e7737")
  ],
  office: [
    phPhoto("metal_office_desk"),
    phPhoto("modern_arm_chair_01"),
    phPhoto("wooden_display_shelves_01"),
    uPhoto("1759244328661-9f8b9d0e7737"),
    phPhoto("potted_plant_02")
  ]
};
function sample(req) {
  const q = n => encodeURIComponent(n);
  const links = n => [
    { label: "Compare prices online", url: `https://www.google.com/search?tbm=shop&q=${q(n)}` },
    { label: "Shops on map", url: `https://www.google.com/maps/search/${q(n + " " + req.city)}` }
  ];
  // Demo plans follow the room type. Generic sample products: no real brand names, no fake ratings or stock.
  const PLANS = {
    bedroom: [
      ["Metal double bed frame, matte black 160 x 200", "Beds", "A simple metal frame keeps the room light and open.", "Headboard against the main wall", .42, "168 × 215 cm"],
      ["Oak nightstand with drawer, pair", "Tables", "Space for a lamp, phone and book on both sides.", "One each side of the bed", .12, "45 × 40 cm"],
      ["Cream wool rug, 160 x 230 cm", "Textiles", "Warm floor when you get out of bed.", "Under the lower two-thirds of the bed", .14, "160 × 230 cm"],
      ["Two-door wardrobe, white oak", "Storage", "Gets clothes off the chair and the floor.", "On the wall opposite the window", .2, "100 × 58 × 200 cm"],
      ["Linen blackout curtains, sage", "Textiles", "Darker mornings, better sleep, softer walls.", "Full height on the window wall", .07, "2 × 140 × 260 cm"],
      ["Paper pendant lamp, 50 cm", "Lighting", "Warm, soft light instead of a bare ceiling bulb.", "Centred above the foot of the bed", .05, "Ø 50 cm"]
    ],
    office: [
      ["Oak desk, 140 x 70 cm", "Desks", "Big enough for a laptop, screen and notes.", "Under the window, facing the light", .3, "140 × 70 cm"],
      ["Ergonomic office chair, grey", "Seating", "Your back will thank you after long days.", "At the desk", .25, "65 × 65 cm"],
      ["Tall bookcase, oak", "Storage", "Files and books off the desk.", "On the side wall", .18, "80 × 30 × 200 cm"],
      ["Desk lamp + floor lamp set", "Lighting", "Even light for evening work.", "On the desk and next to the chair", .08, ""],
      ["Large plant in clay pot", "Decor", "Softens the corner and the screen glare.", "In the corner by the window", .06, "Ø 30 cm pot"]
    ],
    living: [
      ["Olive linen 3-seat sofa", "Seating", "Anchors the empty wall and adds the one strong color the room is missing.", "Against the long wall, facing the window", .46, "210 × 90 cm"],
      ["Round oak coffee table, 80 cm", "Tables", "Round edges keep the walkway open in a narrow room.", "Centered in front of the sofa", .15, "Ø 80 cm"],
      ["Cream wool rug, 200 x 300 cm", "Textiles", "Warms up the light floor and ties the seating together.", "Under the front legs of the sofa", .17, "200 × 300 cm"],
      ["Paper pendant lamp, 60 cm", "Lighting", "Soft light for evenings; the room only has a ceiling spot now.", "Over the coffee table", .08, "Ø 60 cm"],
      ["Two linen cushions + throw", "Textiles", "Cheap way to repeat the sofa color and add texture.", "On the sofa", .05, "50 × 50 cm"],
      ["Framed print, 50 x 70 cm", "Decor", "Gives the bare wall a focal point above the sofa.", "Centered above the sofa", .09, "50 × 70 cm"]
    ]
  };
  const roomKey = /bed/i.test(req.room) ? "bedroom" : /office/i.test(req.room) ? "office" : "living";
  const target = Math.round(Math.max(req.budgetMin, req.budgetMax * 0.88) * 1000);
  const weights = PLANS[roomKey].reduce((sum, entry) => sum + entry[4], 0);
  let runningWeight = 0;
  let allocated = 0;
  const photos = DEMO_ROOM_PHOTOS[roomKey] || DEMO_ROOM_PHOTOS.living;
  const items = PLANS[roomKey].map(([name, category, why, placement, f, sizeText], i) => {
    const shop = demoShops(req, category)[0] || "Furniture stores";
    const imgUrl = photos[i] || null;
    runningWeight += f;
    const next = Math.round(target * runningWeight / weights);
    const price = (next - allocated) / 1000;
    allocated = next;
    const dp = { title: name, shop, url: `https://www.google.com/search?q=${q(name + " " + req.city)}`, price, currency: req.currency, sizeText, image: imgUrl };
    return {
      name: dp.title,
      category, why, placement,
      price: dp.price,
      real: true,
      product: dp,
      alternatives: i < 3 ? [{ ...dp, title: `Alternative: ${name}`, price: Math.round(price * 850) / 1000 }] : [],
      links: links(name),
      ...(req.roomW && dp.sizeText ? { size: dp.sizeText, fit: "Sample: on the live site the AI checks the walkway in your room.", fits: true } : {}),
      photo: dp.image ? { url: dp.image, by: dp.shop, byUrl: dp.url, siteUrl: dp.url } : null,
      shops: demoShops(req, category).map(n => ({ name: n, url: `https://www.google.com/search?q=${q(n + " " + name + " " + req.city)}`, map: `https://www.google.com/maps/search/${q(n + " " + req.city)}` }))
    };
  });
  const names = [...new Set(items.flatMap(it => it.shops.map(s => s.name)))];
  const stores = names.map(n => ({
    name: n, known: Boolean(DEMO_AZ[n]), kind: DEMO_AZ[n]?.[0] || "store", price: DEMO_AZ[n]?.[2] || 2,
    sells: DEMO_AZ[n]?.[1] || "Demo shop",
    site: null, map: `https://www.google.com/maps/search/${q(n + " " + req.city)}`,
    items: items.filter(it => it.shops.some(s => s.name === n)).map(it => it.name)
  }));
  return {
    sample: true,
    stores,
    summary: `Sample plan for a ${req.room.toLowerCase()} in ${req.city}, ${req.style.toLowerCase()} style. One main piece, storage or surfaces, soft textiles and warm light.`,
    items,
    palette: [
      { name: "Alabaster Mist", hex: "#F2EFE8", use: "Main walls" },
      { name: "Sage Whisper", hex: "#7B8C70", use: roomKey === "bedroom" ? "Accent wall behind the bed" : "Accent wall" },
      { name: "Warm Linen", hex: "#E6DCCB", use: "Ceiling and trim" }
    ],
    installer: { type: "Furniture assembler + electrician", why: "Flat-pack pieces need assembly; the pendant lamp needs to be wired to the ceiling.", url: `https://www.google.com/maps/search/${q("furniture assembly " + req.city)}` }
  };
}

if (!SHARED) {
  show("scan");
  if (sampleMatch) loadSampleRoom(sampleMatch[1]);
}
if (IS_FILE) $("[data-share]").hidden = true;
initAccount();
