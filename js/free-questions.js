/* Questions are side turns: never interpret them as answers to the brief. */
window.AtelierFreeQuestions = (() => {
  const normal = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function isQuestion(text) {
    const t = normal(text).trim();
    return /\?$/.test(t) || /^(bonjour[, ]+)?(c.est quoi|qu.est.ce|que veut dire|quelle (est |difference)|quel est|comment |pourquoi |est.ce que|peux.tu|pouvez.vous|tu peux|vous pouvez|explique|a quoi|ca veut dire)/.test(t);
  }
  function knownAnswer(text) {
    const t = normal(text);
    if (/vegan/.test(t)) return "Une fragrance dite vegan ne contient pas d’ingrédients d’origine animale. Cela ne signifie pas automatiquement qu’elle est naturelle ou adaptée à toutes les peaux. Pour une référence précise, ce critère doit être vérifié dans sa documentation.";
    if (/naturel|origine naturelle/.test(t)) return "Une préférence pour des ingrédients d’origine naturelle est un critère à préciser dans le brief. Le pourcentage et les justificatifs dépendent de la référence. Naturel ne signifie pas automatiquement sans allergènes.";
    if (/fraiche|gourmand/.test(t) && /difference|veut dire|c.est quoi|explique/.test(t)) return "Une senteur fraîche évoque par exemple les agrumes ou des notes vertes. Une senteur gourmande rappelle plutôt la vanille, un dessert ou une confiserie. Ce sont des directions à explorer : vous pouvez aussi préférer un mélange des deux.";
    if (/brief/.test(t) && /quoi|dire|explique/.test(t)) return "Le brief résume votre projet : le produit, son usage, les senteurs souhaitées et vos exigences. Les informations encore inconnues peuvent rester à préciser. Vous pouvez utiliser « Préparer mon brief » pour le relire.";
    if (/intensite|subtile|moderee/.test(t)) return "L’intensité décrit la présence souhaitée du parfum : discrète, modérée ou plus marquée. Elle devra être ajustée et vérifiée dans votre produit final ; elle ne permet pas de déduire un dosage à elle seule.";
    return null;
  }
  async function turn(state, input) {
    if (input?.type !== "text" || !isQuestion(input.text)) return null;
    let answer = knownAnswer(input.text);
    if (!answer) {
      try { answer = (await AtelierAPI.question(state, input.text)).answer; }
      catch { answer = "Je ne peux pas répondre à cette question pour le moment. Votre brief est conservé : vous pouvez reformuler votre question ou reprendre votre projet."; }
    }
    return { message: answer, step: state.step || "product", projectUpdates: {}, sideQuestion: true,
      placeholder: "Posez une autre question ou poursuivez votre idée…" };
  }
  return { isQuestion, turn };
})();
