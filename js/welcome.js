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

  function hide(onStart) {
    if (!el || el.classList.contains("is-leaving")) return;
    const leaving = el;
    leaving.classList.add("is-leaving");
    document.removeEventListener("keydown", onKey);
    setTimeout(() => leaving.remove(), 1000);
    el = null;
    onStart?.();
  }

  let onKey = null;
  function show(onStart) {
    el?.remove();
    el = build();
    document.querySelector("main")?.append(el);
    const start = el.querySelector(".welcome-start");
    start.addEventListener("click", () => hide(onStart));
    onKey = (e) => { if (e.key === "Escape") hide(onStart); };
    document.addEventListener("keydown", onKey);
    // focus once the button has appeared
    setTimeout(() => start.focus({ preventScroll: true }), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 2900);
  }

  window.NotaWelcome = { show, hide: () => hide() };
})();
