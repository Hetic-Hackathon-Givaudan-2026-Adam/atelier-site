/* Targeted clarification rules, not model training. No catalogue claims. */
window.AtelierCreamFlow = (() => {
  function scentNotes(text) {
    if (/barbapapa|barbe\s*(?:[àa]\s*)?papa/i.test(text)) return ["Barbe à papa"];
    const explicit = text.match(/\b(?:sent(?:ent|ir|ant)?|senteur|odeur)\s+(.+)/i);
    if (explicit) {
      const value = explicit[1].split(/[,;.!?]|\s+(?:mais|avec|pour|sans)\s+/i)[0]
        .replace(/^(?:(?:de|du|des|la|le|les|une?|[àa])\s+|[dl][’'])+/i, "").trim();
      if (value) return [value.charAt(0).toUpperCase() + value.slice(1)];
    }
    const notes = window.AtelierScenario.keywords.notes.filter(([rx]) => rx.test(text)).map(([,value]) => value);
    if (/\bfraises?\b/i.test(text)) notes.push("Fraise");
    return [...new Set(notes)];
  }
  const application = (text) => /\bvisage\b/i.test(text) ? "visage"
    : /\bmains?\b/i.test(text) ? "mains" : /\bcorps\b|corporell?e?/i.test(text) ? "corps" : null;
  const question = (state, updates = {}) => ({
    step: "cream-application", projectUpdates: updates, multiple: false,
    message: (state.notes || []).length
      ? `Une crème à la senteur ${state.notes.join(", ")}, c’est noté. Est-elle destinée au visage, aux mains ou au corps ?`
      : "Vous souhaitez créer une crème. Est-elle destinée au visage, aux mains ou au corps ?",
    chips: ["Visage", "Mains", "Corps"], placeholder: "Précisez où la crème sera appliquée…",
  });
  function profile(state, updates) {
    const care = state.careKind === "huile" ? "cette huile" : state.careKind === "lait" ? "ce lait corporel" : state.careKind === "autre" ? "ce soin" : "cette crème";
    const projectProduct = /cr[èe]me/i.test(state.product || "") ? `votre ${state.product.toLowerCase()}` : care;
    if ((state.notes || []).length && !state.notes.includes("Fraise")) {
      return {step:"cream-profile", projectUpdates:updates, multiple:false,
        message:`Vous avez évoqué ${state.notes.join(", ")}. Pour ${care}, préférez-vous une direction fraîche, douce ou gourmande ?`,
        chips:["Fraîcheur", "Douceur", "Gourmand", "Je ne sais pas encore"],
        placeholder:"Décrivez le caractère que vous imaginez…"};
    }
    if (!(state.notes || []).includes("Fraise")) {
      return { step: "ambiance", projectUpdates: updates, multiple: true,
        message: `Quelle direction parfumée souhaitez-vous donner à ${projectProduct} ? Vous pouvez décrire une senteur, une ambiance ou l’expérience souhaitée pour vos consommateurs.`,
        placeholder: "Décrivez votre intention parfumée, même si elle est encore à préciser…",
        chips: window.AtelierScenario.steps.ambiance.chips.slice() };
    }
    return { step: "cream-profile", projectUpdates: updates, multiple: false,
      message: "Pour la senteur fraise, imaginez-vous un fruit frais, une note sucrée façon bonbon ou quelque chose de doux et crémeux ?",
      chips: ["Fraise fraîche", "Fraise façon bonbon", "Fraise douce et crémeuse", "Je ne sais pas encore"],
      placeholder: "Décrivez la fraise que vous imaginez…" };
  }
  const unsure = (text) => /(?:je\s+)?(?:ne\s+)?sais pas|aucune id[ée]e|pas d.id[ée]e|explor|aide[rz]?|guide[rz]?/i.test(text);
  const explore = (state) => ({ step: "cream-explore", projectUpdates: {}, multiple: false,
    message: "Aucun souci. Quelle impression souhaitez-vous que vos consommateurs retiennent : de la douceur, de la fraîcheur, une touche gourmande ou autre chose ? Vous pouvez aussi laisser ce point à préciser plus tard.",
    placeholder: "Ex. : un moment de calme après la douche…",
    chips: ["Du calme et de la douceur", "De la fraîcheur", "Une touche gourmande", "À préciser plus tard"] });
  const usage = (text) => /massage/i.test(text) ? "Massage" : /apr[èe]s.*douche/i.test(text) ? "Après la douche" : /quotidien|tous les jours/i.test(text) ? "Soin quotidien" : null;
  function useQuestion(state, updates = {}) {
    return { step: "care-use", projectUpdates: updates, multiple: false,
      message: state.careKind === "huile" ? "Cette huile sera-t-elle utilisée pour un massage, après la douche ou pour un soin quotidien ?"
        : state.careKind === "lait" ? "À quel moment imaginez-vous utiliser ce lait corporel : après la douche, au quotidien ou à une autre occasion ?"
          : "Comment et à quel moment ce soin sera-t-il utilisé ?",
      chips: ["Massage", "Après la douche", "Soin quotidien", "À préciser plus tard"],
      placeholder: "Décrivez son usage, ou laissez ce point à préciser…" };
  }
  function startCare(state, text, kind) {
    const updates = { product: text, careKind: kind };
    const notes = scentNotes(text);
    updates.notes = [...new Set([...(state.notes || []), ...notes])];
    const constraints = window.AtelierScenario.keywords.constraints.filter(([rx]) => rx.test(text)).map(([,value]) => value);
    if (constraints.length) updates.constraints = constraints;
    const knownUse = usage(text);
    if (knownUse) updates.careUse = knownUse;
    const next = {...state, ...updates};
    return knownUse ? profile(next, updates) : useQuestion(next, updates);
  }
  function turn(state, input) {
    if (!input || input.type === "action") return null;
    const text = input.type === "text" ? (input.text || "").trim() : (input.values || []).join(" ");
    if (["product", "product-detail", "body-product"].includes(state.step) && /\bhuile\b|\blait\b/i.test(text)) {
      return startCare(state, text, /\bhuile\b/i.test(text) ? "huile" : "lait");
    }
    if (state.step === "care-detail") {
      if (!text || /^autre soin$/i.test(text) || unsure(text)) return {step:"care-detail", projectUpdates:{}, message:"Quel soin souhaitez-vous créer ? Décrivez le produit avec vos propres mots, même brièvement.", chips:null};
      if (/\bcr[èe]me\b/i.test(text)) return turn({...state,step:"product"}, {type:"text",text});
      return startCare(state, text, /\bhuile\b/i.test(text) ? "huile" : /\blait\b/i.test(text) ? "lait" : "autre");
    }
    if (state.step === "care-use") {
      const updates = unsure(text) || /plus tard/i.test(text) ? {} : {careUse:usage(text) || text};
      return profile({...state,...updates}, updates);
    }
    if ((state.step === "ambiance" && (/cr[èe]me/i.test(state.product || "") || state.careKind) || state.step === "cream-profile") && unsure(text)) return explore(state);
    if (state.step === "cream-explore") {
      const later = /plus tard|pas de pr[ée]f[ée]rence|passer|passe cette/i.test(text);
      const matches = [[/fra[iî]che|\bfrais\b|tonique/i, "Fraîcheur"], [/doux|douce|apais/i, "Douceur"],
        [/gourmand|vanill|sucr/i, "Gourmand"], [/fleur|floral/i, "Floral"], [/bois[ée]?|santal/i, "Boisé"],
        [/[ée]nerg|dynam|vitalit/i, "Énergie"], [/[ée]vasion|voyage|vacances?/i, "Évasion"], [/sensuel|sensual/i, "Sensualité"]]
        .filter(([rx]) => rx.test(text)).map(([,value]) => value);
      if (/calme|relax|repos|d[ée]tente/i.test(text) && !matches.includes("Douceur")) matches.push("Douceur");
      if (!later && !matches.length) return explore(state);
      return { step: "constraints", projectUpdates: !later && matches.length ? { ambiance: matches } : {},
        message: "Avez-vous des exigences particulières pour la fragrance de ce soin ?",
        chips: window.AtelierScenario.steps.constraints.chips.slice(), multiple: true,
        placeholder: "Dites-moi ce qui compte pour vous, ou indiquez que vous n’avez pas d’exigence." };
    }
    if (state.step === "product" && /^soin du corps$/i.test(text)) {
      return { step: "body-product", projectUpdates: {}, multiple: false,
        message: "Quel soin souhaitez-vous créer ?",
        chips: ["Crème", "Lait corporel", "Huile pour le corps", "Autre soin"],
        placeholder: "Ex. : une crème pour les mains qui sent la fraise." };
    }
    if (state.step === "body-product") {
      if (/\bcr[èe]me\b/i.test(text)) return turn({ ...state, step: "product" }, { type: "text", text });
      if (/^autre soin$/i.test(text)) return { step: "care-detail", projectUpdates: {}, multiple: false,
        message: "Quel soin souhaitez-vous parfumer ? Décrivez-le avec vos propres mots.",
        placeholder: "Précisez le type de soin…", chips: null };
      if (!/lait|huile/i.test(text)) return turn({ ...state, step: "product" }, { type: "text", text: "Soin du corps" });
      return startCare(state, text, /huile/i.test(text) ? "huile" : "lait");
    }
    if (state.step === "ambiance" && (/cr[èe]me/i.test(state.product || "") || state.careKind)) {
      const notes = scentNotes(text);
      if (notes.length) {
        const updates = { notes: [...new Set([...(state.notes || []), ...notes])] };
        return profile({ ...state, ...updates }, updates);
      }
      const ambiance = window.AtelierScenario.steps.ambiance.chips.filter((value) => text.toLowerCase().includes(value.toLowerCase()));
      if (ambiance.length) return {step:"constraints", projectUpdates:{ambiance}, multiple:true,
        message:"Avez-vous des exigences particulières pour la fragrance de ce soin ?",
        chips:window.AtelierScenario.steps.constraints.chips.slice()};
      if (!/^(oui|non|ok|d.accord)[.!]?$/i.test(text) && text.trim()) {
        const updates = {notes:[text.trim()]};
        return profile({...state,...updates},updates);
      }
      return profile(state,{});
    }
    if (["constraints", "intensity", "business", "cream-profile"].includes(state.step) &&
        (/cr[èe]me/i.test(state.product || "") || state.careKind) && /sent(?:ent|ir)?\b|senteur|odeur|barbapapa|barbe\s*[àa]?\s*papa/i.test(text)) {
      const notes = scentNotes(text);
      if (!notes.length) return profile(state,{});
      const updates = {notes, ambiance:[]};
      return profile({ ...state, ...updates }, updates);
    }
    if (["product", "product-detail"].includes(state.step) && /\bcr[èe]me\b/i.test(text)) {
      const zone = application(text);
      const updates = { product: zone ? `Crème ${zone === "mains" ? "pour les mains" : `pour le ${zone}`}` : "Crème",
        notes: [...new Set([...(state.notes || []), ...scentNotes(text)])] };
      const constraints = window.AtelierScenario.keywords.constraints.filter(([rx]) => rx.test(text)).map(([,value]) => value);
      if (constraints.length) updates.constraints = constraints;
      const next = { ...state, ...updates };
      return zone ? profile(next, updates) : question(next, updates);
    }
    if (state.step === "cream-application") {
      const zone = application(text);
      if (!zone) return question(state);
      const updates = { product: `Crème ${zone === "mains" ? "pour les mains" : `pour le ${zone}`}` };
      return profile({ ...state, ...updates }, updates);
    }
    if (state.step === "cream-profile") {
      const ambiance = /bonbon|sucr|gourmand/i.test(text) ? "Gourmand"
        : /doux|douce|cr[ée]meu/i.test(text) ? "Douceur" : /fra[iî]che/i.test(text) ? "Fraîcheur" : null;
      if (!ambiance && !/ne sais pas|aucune id[ée]e/i.test(text)) return profile(state, {});
      return { step: "constraints", projectUpdates: ambiance ? { ambiance: [ambiance] } : {},
        message: "Avez-vous des exigences particulières pour la fragrance de ce soin ?",
        chips: window.AtelierScenario.steps.constraints.chips.slice(), multiple: true,
        placeholder: "Ex. : une préférence pour des ingrédients d’origine naturelle." };
    }
    return null;
  }
  return { turn };
})();
