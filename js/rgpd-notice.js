/* =========================================================
   Givaudan Atelier — GDPR notice (sign-up form, connexion page)
   "En savoir plus" opens the notice in a modal on top of the form: no
   navigation, the fields keep what was typed, and the consent checkbox is
   never ticked here (consent stays an explicit action).
   Same modal look and behaviour as Mon profil: overlay, close button,
   focus trap, Escape, focus back on the link.
   ========================================================= */
(() => {
  "use strict";

  const modal = document.getElementById("rgpd-notice");
  const opener = document.querySelector("[data-rgpd-open]");
  if (!modal || !opener) return;

  const dialog = modal.querySelector(".modal-dialog");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let lastFocus = null;
  let closeTimer = 0;

  const focusables = () => Array.from(dialog.querySelectorAll("a[href], button:not([disabled])"))
    .filter((el) => el.offsetParent !== null);

  function open() {
    clearTimeout(closeTimer);
    lastFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : opener;
    modal.hidden = false;
    document.body.classList.add("modal-open");
    dialog.scrollTop = 0;
    requestAnimationFrame(() => requestAnimationFrame(() => modal.classList.add("is-open")));
    dialog.focus({ preventScroll: true });
  }
  function close() {
    if (modal.hidden) return;
    modal.classList.remove("is-open");
    document.body.classList.remove("modal-open");
    closeTimer = setTimeout(() => { modal.hidden = true; }, reduced ? 0 : 600);
    (lastFocus && document.contains(lastFocus) ? lastFocus : opener).focus({ preventScroll: true });
  }

  // the link sits inside the consent <label>: preventDefault keeps the page
  // where it is and never toggles the checkbox
  opener.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    open();
  });
  // role="button": Space opens it too (Enter already fires a click on a link)
  opener.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      open();
    }
  });

  modal.querySelectorAll("[data-rgpd-close]").forEach((el) => el.addEventListener("click", close));

  document.addEventListener("keydown", (e) => {
    if (modal.hidden) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== "Tab") return;
    const items = focusables();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (!dialog.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }, true);
})();
