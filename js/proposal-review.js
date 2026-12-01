/* Explanations use only visible catalogue fields, never invented formulas. */
window.AtelierProposalReview = (() => {
  const normal = (text) => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const hasStrawberry = (blend) => /\b(fraises?|strawberry|strawberries)\b/.test(normal([blend.top, blend.heart, blend.base].join(" ")));
  function isStrawberryCream(state) {
    return /\bcreme\b/.test(normal(state.product)) && (state.notes || []).some((note) => normal(note) === "fraise");
  }
  function filterTurn(state, turn) {
    if (!Array.isArray(turn.blends) || turn.simulated || !isStrawberryCream(state)) return turn;
    const blends = turn.blends.filter(hasStrawberry);
    if (blends.length === turn.blends.length) return turn;
    return { ...turn, blends, noMatch: blends.length === 0,
      projectUpdates: { ...turn.projectUpdates, blends, noMatch: blends.length === 0 },
      message: blends.length
        ? "Voici une référence dont la fiche mentionne la fraise. Son adéquation avec votre crème reste à valider avec un parfumeur."
        : "Je n’ai pas reçu de référence dont la fiche mentionne la fraise. Vous pouvez affiner votre besoin ou transmettre votre brief à un parfumeur.",
    };
  }
  function describe(state, blend) {
    const checks = /\bcreme\b/.test(normal(state.product)) ? [
      "Compatibilité de la fragrance avec votre crème et sa zone d’application.",
      "Dosage, intensité et profil olfactif dans le produit final.",
    ] : ["Compatibilité et dosage dans votre produit final."];
    if ((state.constraints || []).some((c) => c !== "Aucune")) checks.push("Respect des exigences du brief, selon les informations techniques disponibles.");
    return {
      reason: isStrawberryCream(state) && hasStrawberry(blend)
        ? "La fiche de cette référence mentionne la fraise, que vous avez demandée. Le caractère crémeux ou peu sucré reste à confirmer."
        : "Cette référence a été sélectionnée à partir de votre brief. Comparez les notes ci-dessus à vos envies ; la correspondance reste à confirmer.",
      checks,
    };
  }
  return { filterTurn, describe };
})();
