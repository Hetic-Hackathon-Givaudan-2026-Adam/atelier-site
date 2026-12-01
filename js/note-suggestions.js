/* Inferred scent ideas stay in the dialogue until the client selects them. */
window.AtelierNoteSuggestions = (() => {
  const normal = (text) => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function mentioned(note, text) {
    const t = normal(text);
    if (t.includes(normal(note))) return true;
    if (note === "Barbe à papa" && /barbapapa|barbe\s*a?\s*papa/.test(t)) return true;
    return window.AtelierScenario.keywords.notes.some(([rx, value]) => value === note && rx.test(text));
  }
  const textOf = (input) => input?.type === "text" ? input.text || "" : input?.type === "chips" ? (input.values || []).join(", ") : "";
  function turn(state, input) {
    const pending = state.pendingNoteSuggestions || [];
    if (!pending.length || !["text", "chips"].includes(input?.type)) return null;
    const text = textOf(input);
    const t = normal(text);
    const cleared = {pendingNoteSuggestions:[], pendingNoteQuestion:null};
    if (/\b(non|aucune?|rien|sans|pas)\b/.test(t)) {
      return {step:state.step, sideQuestion:true, projectUpdates:cleared,
        message:`D’accord, ces pistes ne sont pas ajoutées au brief. ${state.pendingNoteQuestion || "Quelle autre direction souhaitez-vous explorer ?"}`};
    }
    const all = /\b(tout|toutes|tous)\b|les trois|les deux/.test(t);
    let selected = pending.filter((note) => mentioned(note, text));
    if (all || (/^oui[.!]?$/i.test(text.trim()) && pending.length === 1)) selected = pending.slice();
    if (!selected.length && /^oui[.!]?$/i.test(text.trim())) {
      return {step:state.step, sideQuestion:true, projectUpdates:{},
        message:`Quelles pistes souhaitez-vous retenir parmi ${pending.join(", ")} ? Vous pouvez aussi n’en choisir aucune.`};
    }
    if (!selected.length) return null;
    return {step:state.step, sideQuestion:true,
      projectUpdates:{...cleared, notes:[...new Set([...(state.notes || []), ...selected])]},
      message:`Je retiens ${selected.join(", ")} dans votre brief. ${state.pendingNoteQuestion || "Vous pouvez poursuivre votre projet ou me poser une question."}`};
  }
  function decorate(state, input, result) {
    if (!result.projectUpdates || !["text", "chips"].includes(input?.type) || !Array.isArray(result.projectUpdates.notes)) return result;
    const text = textOf(input);
    const existing = state.notes || [];
    const inferred = result.projectUpdates.notes.filter((note) => !existing.includes(note) && !mentioned(note, text));
    if (!inferred.length) return result;
    const verified = result.projectUpdates.notes.filter((note) => !inferred.includes(note));
    return {...result, sideQuestion:true,
      message:`Pour cette direction, nous pourrions explorer les pistes suivantes : ${inferred.join(", ")}. Ce sont des suggestions, pas encore des choix de votre brief. Lesquelles souhaitez-vous retenir, ou préférez-vous une autre idée ?`,
      chips:null, groups:null,
      projectUpdates:{...result.projectUpdates, notes:[...new Set([...existing, ...verified])],
        pendingNoteSuggestions:inferred, pendingNoteQuestion:result.message},
    };
  }
  return {turn, decorate};
})();
