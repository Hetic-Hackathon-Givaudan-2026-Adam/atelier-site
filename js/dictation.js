/* Browser dictation: inserts a draft only, never submits a message. */
(() => {
  "use strict";
  const form = document.getElementById("composer");
  const input = document.getElementById("composer-input");
  const button = document.getElementById("composer-mic");
  const status = document.getElementById("dictation-status");
  if (!form || !input || !button || !status) return;
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  button.hidden = false;
  status.hidden = false;
  if (!Recognition) {
    button.disabled = true;
    button.title = "La dictée n’est pas disponible dans ce navigateur.";
    status.textContent = "Dictée indisponible dans ce navigateur. Vous pouvez écrire votre réponse.";
    return;
  }
  status.textContent = "Dictée du navigateur : l’audio peut être traité par un service externe. Relisez avant d’envoyer.";
  let recognition = null;
  let active = false;
  let accepting = false;
  let timer;
  function reset() {
    active = false;
    accepting = false;
    clearTimeout(timer);
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", "Dicter ma réponse");
    button.title = "Dicter ma réponse";
    button.classList.remove("is-listening");
  }
  function cancel() {
    if (!active) return;
    accepting = false;
    recognition?.abort();
    reset();
  }
  button.addEventListener("click", () => {
    if (active) {
      recognition.stop();
      status.textContent = "Arrêt de la dictée…";
      return;
    }
    if (input.disabled || form.querySelector('[type="submit"]').disabled) return;
    const base = input.value.trim();
    const session = new Recognition();
    recognition = session;
    session.lang = "fr-FR";
    session.continuous = true;
    session.interimResults = true;
    let failed = false;
    session.onstart = () => {
      if (!active || session !== recognition) return;
      status.textContent = "Je vous écoute… Cliquez à nouveau sur le micro pour arrêter.";
      button.classList.add("is-listening");
    };
    session.onresult = (event) => {
      if (!accepting || session !== recognition) return;
      const words = Array.from(event.results, (result) => result[0].transcript.trim()).filter(Boolean).join(" ");
      input.value = [base, words].filter(Boolean).join(" ");
      input.dispatchEvent(new Event("input", {bubbles:true}));
    };
    session.onerror = (event) => {
      if (session !== recognition) return;
      if (event.error === "aborted" && !accepting) return;
      failed = true;
      const errors = {
        "not-allowed": "Accès au micro refusé. Autorisez le microphone dans les paramètres du site.",
        "service-not-allowed": "Le service de dictée n’est pas autorisé dans ce navigateur.",
        "audio-capture": "Aucun microphone utilisable n’a été détecté.",
        "no-speech": "Aucune parole détectée. Cliquez sur le micro pour réessayer.",
        network: "La dictée est indisponible : vérifiez votre connexion ou écrivez votre réponse.",
      };
      status.textContent = errors[event.error] || "La dictée s’est interrompue. Vous pouvez réessayer ou écrire votre réponse.";
      reset();
    };
    session.onend = () => {
      if (session !== recognition) return;
      reset();
      if (!failed) status.textContent = "Dictée terminée. Relisez votre texte, puis envoyez-le quand vous le souhaitez.";
    };
    active = true;
    accepting = true;
    button.setAttribute("aria-pressed", "true");
    button.setAttribute("aria-label", "Arrêter la dictée");
    button.title = "Arrêter la dictée";
    status.textContent = "Connexion au microphone…";
    try {
      session.start();
      timer = setTimeout(() => { if (active && session === recognition) session.stop(); }, 60000);
    } catch {
      failed = true;
      reset();
      status.textContent = "Impossible de démarrer la dictée. Vérifiez l’autorisation du microphone.";
    }
  });
  input.addEventListener("beforeinput", cancel);
  form.addEventListener("submit", cancel, true);
  window.addEventListener("pagehide", cancel);
  document.addEventListener("visibilitychange", () => { if (document.hidden) cancel(); });
  const send = form.querySelector('[type="submit"]');
  new MutationObserver(() => {
    const disabled = send.disabled || input.disabled;
    if (button.disabled !== disabled) button.disabled = disabled;
    if (button.disabled || form.hidden) cancel();
  }).observe(form, {attributes:true, subtree:true, attributeFilter:["hidden", "disabled"]});
})();
