/* =========================================================
   Givaudan Atelier — Mes projets (front-end prototype)
   ========================================================= */
(async () => {
  "use strict";

  const S = window.AtelierSession;
  if (!S) return;
  await S.ready;

  const session = S.get();

  if (!session || session.role !== "client") return;
  if (!(await AtelierData.ready)) return;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------- Personalisation ---------------- */
  document.querySelectorAll("[data-first-name]").forEach((el) => { el.textContent = session.firstName; });

  // only committed projects are listed here (conversations stay in Créer un projet)
  const mode = AtelierStore.validatedProjects().length ? "client" : "new";
  document.querySelectorAll("[data-mode]").forEach((element) => {
    element.hidden = element.dataset.mode !== mode;
  });
  /* ---------------- Projects & orders (rendered from data) ----------------
     Store.listProjects() merges the sample projects and the saved ones BY ID
     (saved version wins), so a resumed sample project appears only once. */
  const Store = window.AtelierStore;
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const frDate = (iso) => window.AtelierClock.dateLabel(iso); // demo date (js/clock.js)

  const BADGES = {
    proposed: ["badge--proposed", "Assemblages proposés"],
    requested: ["badge--requested", "Échantillon demandé"],
    shipped: ["badge--shipped", "Échantillon expédié"],
    expert: ["badge--expert", "Transmis à un expert"],
    done: ["badge--done", "Terminé"],
  };
  // Brouillon → Assemblages → Échantillon demandé → Expédié
  const PROGRESS = {
    proposed: [2, "Étape 2 sur 4 : assemblages proposés"],
    requested: [3, "Étape 3 sur 4 : échantillon demandé"],
    shipped: [4, "Étape 4 sur 4 : échantillon expédié"],
    done: [5, "Projet terminé"],
  };

  function projectCard(p) {
    const li = el("li", p.sample ? "project" : "project project--new");
    li.dataset.state = p.status === "done" ? "done" : "active";
    li.dataset.projectId = p.id;

    const [badgeClass, badgeText] = BADGES[p.status] || ["badge--draft", "Brouillon"];
    const top = el("div", "project-top");
    const product = el("span", "project-product", p.product || "Projet");
    if (p.source && p.source.type === "import") product.append(el("span", "project-source", "Brief importé"));
    top.append(product, el("span", `badge ${badgeClass}`, badgeText));
    li.append(top, el("h3", "project-name", p.name));

    const shown = (p.blend && p.blend.name ? p.blend : null) || p.cardBlend || null;
    const blend = el("p", shown ? "project-blend" : "project-blend project-blend--pending");
    if (shown) blend.append(el("span", "blend-name", shown.name), el("span", "blend-notes", shown.notes || ""));
    else if (p.status === "draft") blend.textContent = "Brief en cours";
    else blend.textContent = p.pendingText || (p.contact ? `Brief transmis à ${p.contact}` : "Brief transmis à nos experts");
    li.append(blend);

    const progress = PROGRESS[p.status];
    if (progress) {
      const [step, label] = progress;
      const bar = el("div", step > 4 ? "progress progress--complete" : "progress");
      bar.setAttribute("role", "img");
      bar.setAttribute("aria-label", label);
      for (let i = 1; i <= 4; i++) bar.append(el("span", i < step ? "is-done" : i === step ? "is-current" : null));
      li.append(bar);
      if (step <= 4) {
        const labels = el("ol", "progress-labels");
        labels.setAttribute("aria-hidden", "true");
        ["Brouillon", "Assemblages", "Échantillon demandé", "Expédié"].forEach((t) => labels.append(el("li", null, t)));
        li.append(labels);
      }
    }

    const foot = el("div", "project-foot");
    const updated = p.created && p.created.slice(0, 10) !== String(p.date).slice(0, 10);
    foot.append(el("span", "project-date", `${updated ? "Mis à jour" : "Créé"} le ${frDate(p.date)}`));
    const action = el("a", "project-action");
    const id = encodeURIComponent(p.id);
    let sr = ` du projet ${p.name}`;
    if (["draft", "proposed"].includes(p.status)) { action.href = `creer-projet?projet=${id}`; action.append("Reprendre"); sr = ` le projet ${p.name}`; }
    else if (p.status === "expert") { action.href = `brief?projet=${id}`; action.append("Voir le brief"); }
    else if (p.status === "done") {
      // "Recommander" → reorder modal prefilled with the latest order of this project
      const order = Orders.latestForProject(p.id);
      action.href = order ? `commandes#recommander-${encodeURIComponent(order.id)}` : "commandes#recommander";
      action.append("Recommander");
      sr = ` ${shown ? shown.name : p.name}`;
    }
    else {
      // "Voir le suivi" → the latest order of this project on Mes commandes
      const order = Orders.latestForProject(p.id);
      action.href = order ? `commandes#${encodeURIComponent(order.id)}` : "commandes";
      action.append("Voir le suivi");
    }
    action.append(el("span", "sr-only", sr), " ");
    const arrow = el("span", null, "→");
    arrow.setAttribute("aria-hidden", "true");
    action.append(arrow);
    foot.append(action);
    li.append(foot);
    return li;
  }

  // orders (js/orders.js) give the "Voir le suivi" / "Recommander" links of the cards;
  // order tracking itself lives in Mes commandes
  const Orders = window.AtelierOrders;

  const projectList = document.querySelector(".project-list");
  let currentFilter = "active";

  function renderLists() {
    projectList.textContent = "";
    Store.validatedProjects().forEach((p) => {
      const card = projectCard(p);
      if (card.dataset.state !== currentFilter) card.classList.add("is-gone", "is-filtered-out");
      projectList.append(card);
    });
  }
  renderLists();

  /* ---------------- Project filters ---------------- */
  const chips = Array.from(document.querySelectorAll(".projects .chip"));
  const allProjects = () => Array.from(document.querySelectorAll(".project")).filter((p) => !p.hidden);
  const status = document.getElementById("projects-status");
  const FADE = reduced ? 0 : 320;
  let filterTimer = 0;

  function applyFilter(state) {
    currentFilter = state;
    const projects = allProjects();
    chips.forEach((c) => {
      const on = c.dataset.filter === state;
      c.classList.toggle("is-active", on);
      c.setAttribute("aria-pressed", String(on));
    });
    projects.forEach((p) => { if (p.dataset.state !== state) p.classList.add("is-filtered-out"); });
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => {
      projects.forEach((p) => {
        const match = p.dataset.state === state;
        p.classList.toggle("is-gone", !match);
        if (match) {
          p.classList.add("is-filtered-out");
          requestAnimationFrame(() => requestAnimationFrame(() => p.classList.remove("is-filtered-out")));
        }
      });
    }, FADE);
    const n = projects.filter((p) => p.dataset.state === state).length;
    status.textContent = `${n} projet${n > 1 ? "s" : ""} ${state === "active" ? "en cours" : n > 1 ? "terminés" : "terminé"}`;
  }

  // counts include the projects created in the prototype
  function updateCounts() {
    const projects = allProjects();
    chips.forEach((c) => {
      const count = c.querySelector(".chip-count");
      if (count) count.textContent = projects.filter((p) => p.dataset.state === c.dataset.filter).length;
    });
  }
  updateCounts();

  chips.forEach((chip) => chip.addEventListener("click", () => applyFilter(chip.dataset.filter)));

  /* ---------------- Toast ---------------- */
  // dedicated contact card: js/contact.js ("Contacter" → /messages, appointment slots)

  // the right view is rendered: reveal the page (js/page-loading.js)
  window.AtelierPageLoad?.done();
})();
