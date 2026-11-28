/* =========================================================
   Givaudan Atelier — hide a page's content until its account data is ready
   The page's <main aria-busy="true"> is hidden by CSS from the first paint
   (css/style.css), the site header stays visible. After ~600 ms a discreet
   "Chargement de votre espace…" line appears. The page script calls
   AtelierPageLoad.done() once it has rendered the right view: the content
   is then revealed with a soft fade. If the data cannot be loaded (or the
   page script fails), the error message is shown in the content area:
   never a blank page forever. Display only: no data, auth or Supabase logic.
   ========================================================= */
window.AtelierPageLoad = (() => {
  "use strict";

  const main = document.querySelector("main[aria-busy]");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ERROR_TEXT = "Impossible de synchroniser les données. Vérifiez la connexion et rechargez cette page.";
  let finished = !main;
  let loader = null;

  function ensureLoader() {
    if (loader || !main) return loader;
    loader = document.createElement("p");
    loader.className = "page-loader";
    loader.setAttribute("aria-live", "polite");
    main.prepend(loader);
    return loader;
  }

  // a discreet line, only when loading is not almost instant
  const loaderTimer = setTimeout(() => {
    if (finished) return;
    ensureLoader().textContent = "Chargement de votre espace…";
  }, 600);

  function done() {
    if (finished) return;
    finished = true;
    clearTimeout(loaderTimer);
    if (loader) loader.remove();
    main.removeAttribute("aria-busy");
    if (!reduced) {
      main.classList.add("is-revealing");
      main.addEventListener("animationend", () => main.classList.remove("is-revealing"), { once: true });
    }
  }

  function fail() {
    if (finished) return;
    finished = true;
    clearTimeout(loaderTimer);
    const line = ensureLoader();
    // AtelierData.report() already announces it (role="alert"): not twice
    line.removeAttribute("aria-live");
    line.classList.add("page-loader--error");
    line.textContent = ERROR_TEXT;
  }

  if (main) {
    // data that cannot be loaded: AtelierData.ready resolves to false (it has
    // already reported the error). A missing session means a redirect: keep
    // the page hidden. setTimeout lets the page script react first (it may
    // still reveal content that does not depend on the data, e.g. Mon profil).
    // (started once every script is parsed: js/data.js comes after this file)
    const watch = async () => {
      const session = window.AtelierSession ? await window.AtelierSession.ready : null;
      if (!session || !window.AtelierData) return;
      const ok = await window.AtelierData.ready;
      if (!ok) setTimeout(fail, 0);
    };
    const start = () => watch().catch(() => setTimeout(fail, 0));
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
    // a page script that throws while rendering must not leave a blank page
    window.addEventListener("error", () => fail());
    window.addEventListener("unhandledrejection", () => fail());
  }

  return { done, fail };
})();
