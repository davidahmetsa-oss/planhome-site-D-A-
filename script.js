// Landing page interactions. No library, no loader.

initI18n();

// Nav turns solid after the hero
const nav = document.querySelector("[data-nav]");
const hero = document.querySelector(".hero");
if (nav && hero) {
  new IntersectionObserver(([e]) => nav.classList.toggle("is-solid", !e.isIntersecting), {
    rootMargin: "-72px 0px 0px 0px"
  }).observe(hero);
}

// Before / after slider
document.querySelectorAll("[data-compare]").forEach(box => {
  const range = box.querySelector(".compare__range");
  const set = () => box.style.setProperty("--pos", range.value + "%");
  range.addEventListener("input", set);
  set();
});

// Missing photo -> show the file-name placeholder instead of a broken icon
document.querySelectorAll(".ph img").forEach(img => {
  const miss = () => img.classList.add("is-missing");
  if (img.complete && img.naturalWidth === 0) miss();
  img.addEventListener("error", miss);
});

// Fade-up on scroll
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
  });
}, { threshold: 0.15 });
document.querySelectorAll(".reveal").forEach(el => io.observe(el));

// index.html#demo -> buttons open the app in demo mode (sample data)
if (location.hash === "#demo") {
  document.querySelectorAll('a[href="app.html"]').forEach(a => (a.href = "app.html#demo"));
  document.querySelectorAll('a[href^="app.html#sample="]').forEach(a => {
    a.href = a.getAttribute("href").replace("app.html#", "app.html?demo=1#");
  });
}

// Hero: show the before/after slider only when both photos exist, else the single photo
{
  const cmp = document.querySelector(".hero [data-compare]");
  const shot = document.querySelector(".hero [data-shot]");
  if (cmp && shot) {
    const imgs = [...cmp.querySelectorAll("img")];
    Promise.all(imgs.map(i => i.decode())).then(() => {
      cmp.hidden = false;
      shot.hidden = true;
    }).catch(() => {});
  }
}
