/* =========================================================
   Givaudan Atelier — welcome screen: Nota introduces herself
   NotaWelcome.show(onStart) is called by js/creer-projet.js on a new project;
   « Commencer » (or Échap) hides it and hands over to the chat.
   ========================================================= */
(() => {
  "use strict";

  const DROPS = 12;
  const COLORS = ["rgba(230,0,126,.55)", "rgba(242,184,75,.7)", "rgba(255,190,220,.8)"];
  let el = null;

  function build() {
    const root = document.createElement("section");
    root.className = "welcome";
    root.setAttribute("aria-labelledby", "welcome-title");
    root.innerHTML = `
      <div class="welcome-progress" role="progressbar" aria-label="Progression du brief" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>
      <div class="welcome-inner">
        <div class="welcome-stage" aria-hidden="true">
          <div class="welcome-halo"></div>
          <div class="welcome-ring"></div>
          <div class="welcome-ring"></div>
          <div class="welcome-drops"></div>
          <div class="nota">
            <div class="nota-tilt"><div class="nota-float">
              <img src="assets/nota/nota.webp" alt="" width="1199" height="1312" decoding="async" />
            </div></div>
            <span class="nota-shadow"></span>
          </div>
          <p class="nota-bubble">Coucou !</p>
        </div>
        <div class="welcome-copy">
          <p class="welcome-eyebrow welcome-reveal" style="--i:0">Votre guide parfum</p>
          <h2 class="welcome-title welcome-reveal" id="welcome-title" style="--i:1">Bonjour, je suis <em>Nota</em>.</h2>
          <p class="welcome-text welcome-reveal" style="--i:2">En quelques minutes, on va donner forme à <strong>votre idée de parfum</strong>.</p>
          <p class="welcome-text welcome-reveal" style="--i:3">Pas besoin de connaître le vocabulaire : je m’occupe de la traduction.</p>
          <button type="button" class="welcome-start welcome-reveal" style="--i:4.6">
            Commencer
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
      </div>`;

    // perfume droplets rising around Nota, each with its own size, path and rhythm
    const drops = root.querySelector(".welcome-drops");
    for (let i = 0; i < DROPS; i++) {
      const d = document.createElement("span");
      d.className = "welcome-drop";
      const r = (min, max) => (min + Math.random() * (max - min)).toFixed(2);
      d.style.cssText = `--x:${r(18, 82)}%;--s:${r(5, 13)}px;--d:${r(5, 9)}s;--delay:${r(0.8, 7)}s;` +
        `--drift:${r(-40, 40)}px;--c:${COLORS[i % COLORS.length]}`;
      drops.append(d);
    }

    // Nota leans slightly toward the pointer
    const tilt = root.querySelector(".nota-tilt");
    const stage = root.querySelector(".welcome-stage");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches && matchMedia("(hover: hover)").matches) {
      root.addEventListener("pointermove", (e) => {
        const box = stage.getBoundingClientRect();
        const dx = (e.clientX - (box.left + box.width / 2)) / box.width;
        const dy = (e.clientY - (box.top + box.height / 2)) / box.height;
        tilt.style.transform = `rotate(${(dx * 6).toFixed(2)}deg) translate(${(dx * 10).toFixed(1)}px, ${(dy * 6).toFixed(1)}px)`;
      });
      root.addEventListener("pointerleave", () => { tilt.style.transform = ""; });
    }
    return root;
  }

  /* ---------------- screen 1 · the creation domain ---------------- */
  const DOMAINS = [
    { key: "fine", label: "Parfumerie fine", en: "Fine Fragrance", img: "fine-fragrance",
      text: "Un parfum à porter, une signature sur la peau." },
    { key: "consumer", label: "Produits de consommation", en: "Consumer Products", img: "consumer-products",
      text: "Bougie, gel douche, lessive : le parfum du quotidien." },
    { key: "active", label: "Actifs cosmétiques", en: "Active Beauty", img: "active-beauty",
      text: "Des soins qui agissent sur la peau et les cheveux." },
    { key: "ingredients", label: "Ingrédients de parfumerie", en: "Fragrance Ingredients", img: "fragrance-ingredients",
      text: "Des matières premières pour vos propres créations." },
  ];

  function showDomains(onChoose) {
    const root = el;
    root.classList.add("is-domains");
    root.querySelector(".welcome-progress").setAttribute("aria-valuenow", "15");
    const screen = document.createElement("div");
    screen.className = "welcome-domains";
    screen.innerHTML = `
      <header class="domains-heading">
        <p class="welcome-eyebrow">Le point de départ</p>
        <h2 class="nota-bubble domains-title" id="domains-title" tabindex="-1">Dans quel univers imaginez-vous votre création ?</h2>
      </header>
      <ul class="domains-grid" role="list"></ul>`;
    const stage = root.querySelector(".welcome-stage");
    const title = screen.querySelector(".domains-title");
    stage.querySelector(".nota-bubble").replaceWith(title);
    stage.removeAttribute("aria-hidden");
    screen.querySelector(".domains-heading").append(stage);
    const grid = screen.querySelector(".domains-grid");
    DOMAINS.forEach((d, i) => {
      const li = document.createElement("li");
      li.style.setProperty("--i", i);
      li.innerHTML = `
        <button type="button" class="domain-card">
          <img src="assets/domaines/${d.img}.webp" alt="" loading="eager" decoding="async" />
          <span class="domain-text">
            <span class="domain-en">${d.en}</span>
            <span class="domain-label">${d.label}</span>
            <span class="domain-desc">${d.text}</span>
          </span>
          <svg class="domain-arrow" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>`;
      li.querySelector("button").addEventListener("click", () => {
        li.classList.add("is-chosen");
        hide(() => onChoose(d.key, d.label));
      });
      grid.append(li);
    });
    root.querySelector(".welcome-inner").append(screen);
    root.setAttribute("aria-labelledby", "domains-title");
    setTimeout(() => title.focus({ preventScroll: true }), 450);
  }

  function hide(then) {
    if (!el || el.classList.contains("is-leaving")) return;
    const leaving = el;
    leaving.classList.add("is-leaving");
    document.body.classList.remove("has-welcome");
    document.removeEventListener("keydown", onKey);
    setTimeout(() => leaving.remove(), 1000);
    el = null;
    then?.();
  }

  let onKey = null;
  // onChoose(key, label): a domain was picked · onSkip: Échap, straight to the conversation
  function show(onChoose, onSkip) {
    el?.remove();
    el = build();
    document.body.append(el); // not inside main: nothing there may clip a fixed layer
    document.body.classList.add("has-welcome"); // the chat field waits behind (css/welcome.css)
    const start = el.querySelector(".welcome-start");
    start.addEventListener("click", () => showDomains(onChoose));
    onKey = (e) => { if (e.key === "Escape") hide(onSkip); };
    document.addEventListener("keydown", onKey);
    // focus once the button has appeared
    setTimeout(() => start.focus({ preventScroll: true }), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 2900);
  }

  window.NotaWelcome = { show, hide: () => hide() };
})();
