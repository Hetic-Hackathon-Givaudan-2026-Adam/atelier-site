/* Conversation projet, import de brief et sauvegarde via FastAPI. */
(async () => {
  "use strict";

  const S = window.AtelierSession;
  if (!S) return;
  await S.ready;

  const session = S.get();

  if (!session || session.role !== "client") return;
  if (!(await AtelierData.ready)) return;

  const { getAssistantTurn, projectName } = window.AtelierAssistant;
  // blends on screen: the project's own (resumed project or RAG bank), otherwise the scenario's —
  // none when the RAG API found no blend close enough (noMatch: expert path)
  // + the earlier proposals of this project (one blend at a time: older cards stay clickable)
  const offeredBlends = () => [...(state.blends || []),
    ...(state.proposedBlends || []).filter((p) => !(state.blends || []).some((b) => b.id === p.id))];
  const Store = window.AtelierStore;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));

  const $ = (sel) => document.querySelector(sel);
  const thread = $("#thread");
  const form = $("#composer");
  const input = $("#composer-input");
  const sendBtn = form.querySelector(".composer-send");
  const stopBtn = $("#composer-stop");
  const announcer = $("#announcer");
  const brief = $(".brief");
  const briefToggle = $("#brief-toggle");
  const countEl = $("#brief-count");
  const fieldsEl = $("#brief-fields");
  const stageEls = Array.from(document.querySelectorAll(".brief-steps li"));
  const header = $(".site-header");

  const FIELDS = ["product", "target", "ambiance", "notes", "constraints", "intensity", "market", "volume", "launch"];
  const DEFAULT_PLACEHOLDER = "Décrivez votre projet…";

  let state;
  // Simulation is decided turn by turn: each new message tries the API again.
  // Only a conversation that ENDED in simulation (sample/expert simulated)
  // stays simulated, so a simulated order is never saved afterwards.
  let simulatedEnd = false;
  let runId = 0;        // bumped on restart: pending turns are dropped
  let busy = false;
  let pendingReply = null;
  let interruptedDraft = null;
  let lastVia = "load"; // "chip" | "text" | "load": decides where focus goes
  let activeChoices = null;
  let openSummary = null; // { userMsg, msg, form }
  let pendingProjectId;
  let transcript = [];
  // ?projet=<id> → resume that project ("Reprendre" in Mes projets)
  let resumeId = new URLSearchParams(location.search).get("projet");

  const freshState = () => ({
    step: null,
    projectId: null, projectName: null, blends: [], favorite: null, created: null,
    source: null, // { type: "import", fileName } for an imported brief
    fromProject: null, // { id, name, ambiance, notes, intensity } when started from an existing project
    firstName: session.firstName,
    existingClient: Store.projects().some((project) => project.status !== "draft"),
    product: null, target: null, ambiance: [], notes: [], constraints: [], intensity: null,
    market: null, volume: null, launch: null, potential: null, blend: null, status: null,
    noMatch: false, // the RAG API found no blend close enough (expert path)
  });

  /* ---------------- small DOM helper ---------------- */
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    });
    kids.flat().forEach((c) => { if (c != null) el.append(c.nodeType ? c : document.createTextNode(c)); });
    return el;
  }
  // the AI assistant's mark (assets/assistant-logo.svg) as an <img>: inlining the
  // SVG in every message would make its gradient ids clash
  const mono = () => h("span", { class: "mono", "aria-hidden": "true" },
    h("img", { class: "mono-logo", src: "assets/assistant-logo.svg", alt: "", "aria-hidden": "true", width: "38", height: "38", decoding: "async" }));

  /* ---------------- layout helpers ---------------- */
  // focus / native scrolling must never leave a control under the fixed
  // header (top) or the sticky composer (bottom)
  function setHeaderH() {
    const root = document.documentElement.style;
    root.setProperty("--header-h", `${header.offsetHeight}px`);
    root.scrollPaddingTop = `${topOffset()}px`;
    root.scrollPaddingBottom = `${form.offsetHeight + 12}px`;
  }
  setHeaderH();
  window.addEventListener("resize", setHeaderH);

  function topOffset() {
    let top = header.offsetHeight + 16;
    if (getComputedStyle(briefToggle).display !== "none") top += briefToggle.offsetHeight;
    return top;
  }
  // keep the newest element in view, above the sticky composer
  function scrollToEl(el) {
    requestAnimationFrame(() => {
      if (!el.isConnected) return;
      const r = el.getBoundingClientRect();
      const top = topOffset();
      const bottom = window.innerHeight - form.offsetHeight - 16;
      const y = r.height > bottom - top ? window.scrollY + r.top - top : window.scrollY + r.bottom - bottom;
      if (y > window.scrollY + 1 || r.top < top) {
        window.scrollTo({ top: Math.max(0, y), behavior: reduced ? "auto" : "smooth" });
      }
    });
  }

  function announce(text) {
    announcer.textContent = "";
    setTimeout(() => { announcer.textContent = text; }, 60);
  }

  /* ---------------- project card ---------------- */
  function fieldValue(key) {
    const v = state[key];
    if (Array.isArray(v)) {
      if (!v.length) return null;
      if (key === "notes") return v;
      if (key === "constraints" && v[0] === "Aucune") return "Aucune exigence particulière";
      return v.join(", ");
    }
    return v || null;
  }

  // animate: soft entrance · changed: pink underline after a brief modification
  function renderField(key, animate = true, changed = false) {
    const row = fieldsEl.querySelector(`[data-field="${key}"]`);
    if (!row) return;
    const dd = row.querySelector("dd");
    const val = fieldValue(key);
    const sig = JSON.stringify(val);
    if (dd.dataset.sig === sig) return;
    dd.dataset.sig = sig;
    dd.textContent = "";
    row.classList.toggle("is-filled", Boolean(val));
    row.classList.remove("is-new", "is-changed");
    if (changed && val) {
      void row.offsetWidth; // restart the highlight
      row.classList.add("is-changed");
    }

    if (!val) {
      dd.append(h("span", { class: "field-empty" }, h("span", { "aria-hidden": "true" }, "—"), h("span", { class: "sr-only" }, "non renseigné")));
    } else if (key === "notes") {
      const ul = h("ul", { class: "note-chips", role: "list" });
      val.forEach((n, i) => ul.append(h("li", { class: "note-chip", style: `--i:${i}` }, n)));
      dd.append(ul);
    } else {
      dd.append(h("span", { class: "field-value" }, val));
    }
    if (val && animate && !changed && !reduced) {
      void row.offsetWidth; // restart the animation
      row.classList.add("is-new");
    }
  }

  function updateCount() {
    const n = FIELDS.filter((k) => fieldValue(k)).length;
    const text = `· ${n} élément${n > 1 ? "s" : ""}`;
    if (countEl.textContent !== text) {
      countEl.textContent = text;
      if (!reduced) {
        briefToggle.classList.remove("is-pulse");
        void briefToggle.offsetWidth;
        briefToggle.classList.add("is-pulse");
      }
    }
  }

  // 0 Votre projet · 1 Vos envies · 2 Vos assemblages · 3 Échantillon
  function setStage(active, doneUpTo = active - 1) {
    stageEls.forEach((li, i) => {
      li.classList.toggle("is-done", i <= doneUpTo);
      li.classList.toggle("is-active", i === active);
      if (i === active) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    });
  }
  function stageForStep(step) {
    if (step === "product" || step === null || step === "import" || step === "import-analysis") return setStage(0);
    if (step === "import-review") return setStage(1);
    if (step === "choose-project") return setStage(0);
    if (typeof step === "string" && step.startsWith("from-")) return setStage(1);
    if (["ambiance", "constraints", "intensity", "business", "brief-review"].includes(step)) return setStage(1);
    if (step === "edit" || (typeof step === "string" && step.startsWith("edit-"))) return setStage(1);
    if (step === "reveal") return setStage(2);
    if (step === "done") return state.status === "requested" ? setStage(-1, 3) : setStage(-1, 2);
  }

  function applyUpdates(updates = {}, changed = []) {
    // a new modification: only its own fields keep the highlight
    if (changed.length) fieldsEl.querySelectorAll(".field.is-changed").forEach((r) => r.classList.remove("is-changed"));
    Object.entries(updates).forEach(([k, v]) => { state[k] = v; });
    FIELDS.forEach((k) => { if (k in updates) renderField(k, true, changed.includes(k)); });
    updateCount();
  }

  /* ---------------- pencil icons: edit a topic from the project card ---------------- */
  const EDIT_TOPICS = {
    ambiance: ["ambiance", "Modifier l'ambiance"],
    notes: ["ambiance", "Modifier les notes pressenties"],
    constraints: ["constraints", "Modifier les exigences"],
    intensity: ["intensity", "Modifier l'intensité"],
    market: ["business", "Modifier le marché"],
    volume: ["business", "Modifier le volume"],
    launch: ["business", "Modifier le lancement"],
  };
  const PENCIL = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
  Object.entries(EDIT_TOPICS).forEach(([key, [topic, label]]) => {
    const row = fieldsEl.querySelector(`[data-field="${key}"]`);
    const btn = h("button", { type: "button", class: "field-edit", "aria-label": label, title: label, hidden: true });
    btn.innerHTML = PENCIL;
    btn.addEventListener("click", () => editTopic(topic));
    row.append(btn);
  });

  // available once the blends have been proposed, for fields that have a value
  function refreshPencils() {
    const step = state.step || "";
    const open = !busy && (step === "reveal" || step === "edit" || step.startsWith("edit-"));
    fieldsEl.querySelectorAll(".field-edit").forEach((btn) => {
      btn.hidden = !(open && btn.closest(".field").classList.contains("is-filled"));
    });
  }

  function editTopic(topic) {
    if (busy) return;
    lastVia = "chip";
    lockActive();
    lockOffers();
    if (brief.classList.contains("is-open")) briefToggle.click(); // mobile: back to the conversation
    runTurn({ type: "action", action: "edit_topic", topic });
  }

  briefToggle.addEventListener("click", () => {
    const open = !brief.classList.contains("is-open");
    brief.classList.toggle("is-open", open);
    briefToggle.setAttribute("aria-expanded", String(open));
  });

  /* ---------------- empty state: centered greeting, field and examples ---------------- */
  const convo = $(".convo");
  const setEmpty = (on) => convo.classList.toggle("is-empty", on);
  // the field grows with the text, up to the CSS max-height (then it scrolls)
  function autosize() {
    // hidden field (welcome screen): nothing to measure, keep the natural one-line height
    if (!input.getClientRects().length) { input.style.height = ""; return; }
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + (input.offsetHeight - input.clientHeight)}px`;
  }
  // the examples show only while the field is empty: they fade out as soon as the client types
  const syncTyped = () => convo.classList.toggle("has-text", input.value.trim() !== "");
  function setInput(value) {
    input.value = value;
    autosize();
    syncTyped();
  }
  input.addEventListener("input", () => { autosize(); syncTyped(); });
  window.addEventListener("resize", autosize);

  /* ---------------- messages ---------------- */
  function postUser(text) {
    setEmpty(false); // the first message turns the page into a conversation
    // once the client answers, earlier pistes stay visible but greyed
    thread.querySelectorAll(".choices--options").forEach((w) => w.classList.add("is-locked"));
    const el = h("div", { class: "msg msg--user" },
      h("p", { class: "msg-bubble" }, h("span", { class: "sr-only" }, "Vous : "), text));
    thread.append(el);
    scrollToEl(el);
    return el;
  }

  // "*word*" in an assistant message → <em>word</em> (text nodes only, no HTML injection)
  const rich = (text) => String(text).split(/\*([^*]+)\*/).map((part, i) => (i % 2 ? h("em", {}, part) : part));
  const plain = (text) => String(text).replace(/\*([^*]+)\*/g, "$1");

  // AI disclosure (EU AI Act transparency): under the first assistant message
  // of each conversation only (reset by start(), so again after "Recommencer").
  // Plain text in the thread, which is not a live region: read once, in order.
  let aiNoticeShown = false;
  const AI_NOTICE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.1" /></svg>';
  function aiNotice() {
    const note = h("p", { class: "msg-ai-note" }, h("span", { class: "msg-ai-icon" }), "Assistant IA · Ses propositions sont ensuite vérifiées par nos parfumeurs.");
    note.querySelector(".msg-ai-icon").innerHTML = AI_NOTICE_ICON;
    return note;
  }

  // withAiNotice: only for the assistant's conversation turns (renderTurn),
  // never under an error or a confirmation
  function atelierMsg(text, { withAiNotice = false } = {}) {
    const body = h("div", { class: "msg-body" },
      h("p", { class: String(text).length > 160 ? "msg-text msg-text--long" : "msg-text" },
        h("span", { class: "sr-only" }, "L'assistant\u00a0: "), rich(text)));
    if (withAiNotice && !aiNoticeShown) {
      aiNoticeShown = true;
      body.append(aiNotice());
    }
    const el = h("div", { class: "msg msg--atelier" }, mono(), body);
    thread.append(el);
    return { el, body };
  }

  function showTyping() {
    const el = h("div", { class: "msg msg--atelier msg--typing", "aria-hidden": "true" },
      mono(), h("span", { class: "dots" }, h("i"), h("i"), h("i")));
    thread.append(el);
    scrollToEl(el);
    return el;
  }

  function setBusy(on) {
    busy = on;
    sendBtn.disabled = on && !pendingReply;
    stopBtn.hidden = !pendingReply;
    thread.setAttribute("aria-busy", String(on));
    if (state) refreshPencils();
  }

  function stopReply() {
    if (!pendingReply) return;
    const { controller, typing, userInput } = pendingReply;
    pendingReply = null;
    runId++;
    controller.abort();
    typing?.remove();
    const text = userInput.text || (Array.isArray(userInput.values) ? userInput.values.join(", ") : null);
    interruptedDraft = [userInput.interruptedText || interruptedDraft, text].filter(Boolean).join(". ") || null;
    setBusy(false);
    announce("Réponse arrêtée.");
  }

  stopBtn.addEventListener("click", () => {
    stopReply();
    input.focus();
  });

  /* ---------------- one assistant turn ---------------- */
  async function runTurn(userInput, replay) {
    const id = ++runId;
    const typing = reduced ? null : showTyping();
    const controller = new AbortController();
    if (!replay && userInput && !["sample", "expert"].includes(userInput.action)) {
      pendingReply = { controller, typing, userInput };
    }
    setBusy(true);
    let turn;
    function retry(error) {
      const { body } = atelierMsg(`Le tour n’a pas été enregistré. ${error.message || "Réessayez."}`);
      body.append(h("button", { type: "button", class: "btn btn-outline", onclick: () => {
        body.closest(".msg").remove();
        runTurn(userInput, turn);
      } }, "Réessayer"));
    }
    const before = structuredClone(state);
    let committed = false;
    try {
      turn = replay || await getAssistantTurn({ ...before, history: transcript }, userInput, simulatedEnd, controller.signal);
      if (id !== runId) return;
      pendingReply = null;
      setBusy(true);
      if (typing) typing.remove();
      const simulated = Boolean(turn.simulated);
      applyUpdates(turn.projectUpdates, turn.changed || []);
      state.step = turn.step || state.step;
      if (turn.blends) {
        state.blends = turn.blends;
        state.noMatch = Boolean(turn.noMatch) || !turn.blends.length;
      }
      const endsSimulated = simulatedEnd || (simulated && state.step === "done");
      let unsavedHistory = null;
      if (userInput && userInput.action !== "resume" && userInput.action !== "choose_project") {
        const entry = { input: userInput, reply: turn.message };
        if (turn.options) entry.options = turn.options;
        if (turn.recap) {
          entry.recap = { details: turn.recapDetails || {}, fields: Object.fromEntries(FIELDS.map((k) => [k, state[k]])) };
        }
        const history = [...transcript, entry];
        // a simulated turn is not saved now; the next live turn saves the whole conversation
        if (simulated || endsSimulated) unsavedHistory = history;
        else {
          await persist(history, turn, id);
          if (id !== runId) return;
          transcript = history;
          committed = true;
        }
      }
      await renderTurn(turn, id);
      if (id !== runId) return;
      simulatedEnd = endsSimulated;
      if (unsavedHistory) transcript = unsavedHistory;
    } catch (error) {
      if (id !== runId) return;
      if (committed) { AtelierData.report(error); return; }
      state = before;
      FIELDS.forEach((key) => renderField(key, false));
      updateCount();
      if (typing) typing.remove();
      retry(error);
    } finally {
      if (id === runId) {
        pendingReply = null;
        setBusy(false);
      }
    }
  }

  async function renderTurn(turn, id) {
    const changed = turn.changed || [];

    // fields taken from an existing project: small "repris de …" tag
    if (turn.prefilled) {
      turn.prefilled.forEach((k) => {
        const dd = fieldsEl.querySelector(`[data-field="${k}"] dd`);
        if (dd && !dd.querySelector(".field-origin")) dd.append(" ", h("span", { class: "field-origin" }, `repris de ${turn.prefilledFrom}`));
      });
    }
    if (turn.step) state.step = turn.step;
    stageForStep(state.step);
    input.placeholder = turn.options ? "Dites-moi ce qui vous parle dans ces pistes…" :
      turn.placeholder || (state.step === "done" ? "Une question ? Écrivez-nous…" : DEFAULT_PLACEHOLDER);

    const message = turn.simulated && turn.step === "done" ? "Cette action a été simulée." : turn.message;
    const { el, body } = atelierMsg(message, { withAiNotice: true });
    const simulationLabel = "Mode simulation · Aucun enregistrement ni envoi.";
    if (turn.simulated) {
      body.prepend(h("p", { class: "choice-history" }, simulationLabel));
    }
    // say which fields of the project card were updated
    const labels = changed.map((k) => {
      const row = fieldsEl.querySelector(`[data-field="${k}"] dt`);
      return row ? row.textContent : null;
    }).filter(Boolean);
    announce((turn.simulated ? simulationLabel + " " : "") + plain(message) + (labels.length ? ` Mis à jour : ${labels.join(", ")}.` : ""));
    let focusTarget = null;

    if (turn.invalidateOffers) lockOffers();
    if (turn.cancelSample) dropOpenSummary();
    if (turn.recap) body.append(recapCard(turn.recapDetails));
    if (turn.confirmBrief) {
      const version = state.aiBriefVersion;
      focusTarget = h("button", { type: "button", class: "btn btn-primary btn-small", "data-offer": "", onclick: () => {
        if (busy || state.step !== "brief-review" || state.aiBriefVersion !== version) return;
        lastVia = "chip";
        lockOffers();
        postUser("Je confirme ce brief.");
        runTurn({ type: "action", action: "confirm_brief", briefVersion: version });
      } }, "Confirmer le brief");
      body.append(focusTarget);
    }
    if (turn.projectChoices) focusTarget = renderProjectChoices(body, turn.projectChoices);
    // first turn of a new project: "Décrire mon projet" / "Importer mon brief"
    // simulation mode still opens on entry cards: no centered layout for them
    if (turn.entry) setEmpty(false);
    if (turn.entry && turn.chips) focusTarget = renderEntry(body, turn);
    else if (turn.options) focusTarget = renderOptions(body, turn);
    else if (turn.chips && turn.simulated) focusTarget = renderChoices(body, turn);
    if (turn.groups) focusTarget = renderGroups(body, turn.groups, turn.selectedGroups);
    scrollToEl(el);

    if (turn.blends) {
      state.blends = turn.blends;
      state.noMatch = Boolean(turn.noMatch) || !turn.blends.length;
      focusTarget = await revealBlends(body, turn.blends, id, !turn.resume && turn.blends.length > 0);
      if (id !== runId) return;
      scrollToEl(el);
    }
    if (turn.action && turn.action.type === "sample") {
      dropOpenSummary();
      focusTarget = renderSummary(el, body, turn.action.blendId);
      scrollToEl(el);
    }
    if (state.step === "done") {
      lockOffers();
      if (!turn.simulated) body.append(turn.confirmation ? confirmationCard(turn.confirmation) : projectLink());
      focusTarget = body.querySelector(".btn, .side-link");
      scrollToEl(el);
    }

    if (lastVia === "text") input.focus({ preventScroll: true });
    else if (lastVia === "chip" && focusTarget) focusTarget.focus({ preventScroll: true });
  }

  /* ---------------- chips ---------------- */
  function lockActive(chosen = []) {
    if (!activeChoices) return;
    activeChoices.querySelectorAll("button").forEach((b) => {
      b.disabled = true;
      if (chosen.includes(b.dataset.value) || b.getAttribute("aria-pressed") === "true") b.classList.add("is-chosen");
    });
    activeChoices.classList.add("is-locked");
    activeChoices = null;
  }

  function renderChoices(body, turn) {
    const multiple = turn.multiple;
    const wrap = h("div", { class: "choices" });
    const group = h("div", {
      class: "choice-list", role: "group",
      "aria-label": multiple ? "Choisissez une ou plusieurs réponses" : "Choisissez une réponse",
    });
    // when a question is asked again ("Modifier mon brief"), the current answers are pre-selected
    const selected = turn.selected || [];
    const picked = multiple ? selected.filter((v) => turn.chips.includes(v)) : [];
    const exclusive = ["Je ne sais pas", "Aucune"];
    let validate = null;

    turn.chips.forEach((label) => {
      const current = selected.includes(label);
      const b = h("button", {
        type: "button",
        class: !multiple && current ? "chip choice is-current" : "chip choice",
        "data-value": label,
        "aria-pressed": multiple ? String(current) : null,
      }, label, !multiple && current ? h("span", { class: "sr-only" }, " (choix actuel)") : null);
      b.addEventListener("click", () => {
        if (busy) return;
        if (!multiple) {
          lastVia = "chip";
          lockActive([label]);
          postUser(label);
          runTurn({ type: "chips", values: [label] });
          return;
        }
        const on = b.getAttribute("aria-pressed") !== "true";
        // "Je ne sais pas" / "Aucune" cannot be combined with other answers
        group.querySelectorAll("button").forEach((o) => {
          if (o !== b && on && (exclusive.includes(label) || exclusive.includes(o.dataset.value))) {
            o.setAttribute("aria-pressed", "false");
            const i = picked.indexOf(o.dataset.value);
            if (i > -1) picked.splice(i, 1);
          }
        });
        b.setAttribute("aria-pressed", String(on));
        if (on) picked.push(label);
        else picked.splice(picked.indexOf(label), 1);
        validate.disabled = !picked.length;
      });
      group.append(b);
    });
    wrap.append(group);

    if (multiple) {
      validate = h("button", { type: "button", class: "btn btn-ink btn-small choice-validate", disabled: !picked.length }, "Valider");
      validate.addEventListener("click", () => {
        if (busy || !picked.length) return;
        lastVia = "chip";
        const values = picked.slice();
        lockActive(values);
        validate.remove();
        postUser(values.join(", "));
        runTurn({ type: "chips", values });
      });
      wrap.append(h("div", { class: "choice-foot" },
        h("span", { class: "choice-hint" }, "Plusieurs choix possibles"), validate));
      // returning client: requirements pre-selected from earlier projects
      if (turn.hint) wrap.insertBefore(h("p", { class: "choice-history" }, turn.hint), wrap.lastElementChild);
    }
    body.append(wrap);
    activeChoices = wrap;
    return group.querySelector("button");
  }

  // Olfactory directions ("pistes") from the AI engine: { label, description } cards,
  // one choice; picking one answers like a chip (its label is sent and shown).
  // Each catalogue family has its picture in assets/pistes/<family-slug>.png
  // ("Wood & Root" → wood-root.png). A missing picture falls back to a soft tint.
  const pisteImage = (family) => `assets/pistes/${String(family).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.png`;
  // turns saved before the API sent the family only have the French name: find the family from it
  const FAMILY_BY_LABEL = {
    "Fruits du verger": "Orchard Fruit", "Agrumes ensoleillés": "Sunlit Citrus", "Fleurs blanches lumineuses": "White Bloom",
    "Jardin de pétales": "Petal Garden", "Fraîcheur verte": "Green Leaf", "Douceur gourmande": "Velvet Sweet",
    "Boisé enveloppant": "Wood & Root", "Épices chaleureuses": "Spice Route", "Ambre et résines": "Amber & Resin",
    "Voile poudré": "Powder Veil", "Muscs de peau": "Skin Musk", "Cuir et fumée": "Smoke & Leather",
    "Embruns et minéral": "Salt & Mineral", "Oud précieux": "Oud Court",
  };

  function renderOptions(body, turn) {
    const wrap = h("div", { class: "choices choices--options" });
    const ideas = turn.options.every((o) => o.kind === "idea");
    const group = h("div", { class: ideas ? "option-list option-list--ideas" : "option-list", role: "group",
      "aria-label": ideas ? "Idées pour vous inspirer" : "Pistes olfactives à explorer" });
    turn.options.forEach(({ label, description, family: sent, kind }) => {
      if (kind === "idea") {
        group.append(h("div", { class: "option option--idea" },
          h("span", { class: "option-text" },
            h("span", { class: "option-label" }, label),
            description ? h("span", { class: "option-desc" }, description) : null)));
        return;
      }
      const family = sent || FAMILY_BY_LABEL[label];
      const visual = h("span", { class: "option-visual", "aria-hidden": "true" });
      if (family) {
        const img = h("img", { src: pisteImage(family), alt: "", width: "88", height: "88", loading: "lazy", decoding: "async" });
        img.addEventListener("error", () => { img.remove(); visual.classList.add("is-empty"); });
        visual.append(img);
      } else visual.classList.add("is-empty");
      const b = h("div", { class: "option" },
        visual,
        h("span", { class: "option-text" },
          h("span", { class: "option-label" }, label),
          description ? h("span", { class: "option-desc" }, description) : null));
      group.append(b);
    });
    wrap.append(group);
    body.append(wrap);
    wrap.classList.toggle("is-locked", Boolean(turn.locked));
    return input;
  }

  let groupSeq = 0; // the business question can be asked twice: unique ids
  function renderGroups(body, groups, preset = {}) {
    const wrap = h("div", { class: "choices choices--groups" });
    const values = {};
    groups.forEach((g) => { if (g.chips.includes(preset[g.key])) values[g.key] = preset[g.key]; });
    const validate = h("button", {
      type: "button", class: "btn btn-ink btn-small choice-validate",
      disabled: groups.some((x) => !values[x.key]),
    }, "Valider");
    groupSeq++;

    groups.forEach((g) => {
      const legendId = `g-${g.key}-${groupSeq}`;
      const list = h("div", { class: "choice-list", role: "group", "aria-labelledby": legendId });
      g.chips.forEach((label) => {
        const b = h("button", {
          type: "button", class: "chip choice", "data-value": label,
          "aria-pressed": String(values[g.key] === label),
        }, label);
        b.addEventListener("click", () => {
          if (busy) return;
          list.querySelectorAll("button").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
          values[g.key] = label;
          validate.disabled = groups.some((x) => !values[x.key]);
        });
        list.append(b);
      });
      wrap.append(h("div", { class: "choice-group" }, h("p", { class: "choice-legend", id: legendId }, g.label), list));
    });

    validate.addEventListener("click", () => {
      if (busy || groups.some((x) => !values[x.key])) return;
      lastVia = "chip";
      lockActive();
      validate.remove();
      postUser(groups.map((g) => values[g.key]).join(" · "));
      runTurn({ type: "groups", values: { ...values } });
    });
    wrap.append(h("div", { class: "choice-foot" }, validate));
    body.append(wrap);
    activeChoices = wrap;
    return wrap.querySelector("button");
  }

  /* ---------------- reveal ---------------- */
  const DISCS = `<svg viewBox="0 0 72 32" width="72" height="32" aria-hidden="true" focusable="false">
    <circle cx="18" cy="16" r="11"/><circle cx="36" cy="16" r="11"/><circle cx="54" cy="16" r="11"/></svg>`;

  async function revealBlends(body, list, id, compose = true) {
    if (compose) {
      const comp = h("div", { class: "composing", "aria-hidden": "true" });
      comp.innerHTML = `${DISCS}<span class="composing-line"></span><span class="composing-label">Composition de vos assemblages…</span>`;
      body.append(comp);
      scrollToEl(comp);
      await wait(1300);
      if (id !== runId) return null;
      comp.remove();
    }

    // no blend close enough in the bank (RAG API, noMatch): the message says so, one clear expert button
    if (!list.length) {
      const btn = h("button", { type: "button", class: "btn btn-primary btn-small", "data-offer": "", onclick: () => chooseExpert(null) },
        "Transmettre mon brief à un expert");
      body.append(h("div", { class: "blends-none" }, btn));
      return btn;
    }

    const wrap = h("div", { class: "blends" });
    body.append(wrap);
    for (const b of list) {
      wrap.append(blendCard(b));
      scrollToEl(wrap);
      await wait(280);
      if (id !== runId) return null;
    }
    body.append(h("p", { class: "blends-alt" },
      h("button", { type: "button", class: "link-btn", "data-offer": "", onclick: () => chooseExpert(null) },
        list.length === 1 ? "Cette proposition ne me convient pas — échanger avec un expert"
          : "Aucun ne me convient — échanger avec un expert")));
    const fav = list.find((b) => b.id === state.favorite);
    const count = list.length === 1 ? "1 assemblage proposé" : `${list.length} assemblages proposés`;
    announce(`${count} : ${list.map((b) => b.name).join(", ")}.${fav ? ` Votre favori : ${fav.name}.` : ""}`);
    return wrap.querySelector(".btn");
  }

  // tags line + "À confirmer par nos experts : Naturel, Vegan" (requirements unknown for this blend)
  const INFO_ICON = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M12 11v6M12 7.5v.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  function blendTagLines(b) {
    const { tags, toConfirm } = Store.splitBlendTags(b);
    const out = [];
    if (tags) out.push(h("p", { class: "blend-tags" }, tags));
    if (toConfirm.length) {
      const p = h("p", { class: "blend-confirm" }, h("span", { class: "blend-confirm-icon" }), `À confirmer par nos experts : ${toConfirm.join(", ")}`);
      p.querySelector(".blend-confirm-icon").innerHTML = INFO_ICON;
      out.push(p);
    }
    return out;
  }

  function blendCard(b) {
    const titleId = `blend-${b.id}`;
    const favorite = b.id === state.favorite;
    const row = (label, text) => h("div", {}, h("dt", {}, label), h("dd", {}, text));
    return h("article", { class: favorite ? "blend blend--favorite" : "blend", "aria-labelledby": titleId },
      h("div", { class: "blend-top" },
        h("span", { class: "blend-family" }, b.family),
        h("span", { class: "blend-labels" },
          favorite ? h("span", { class: "blend-fav" }, "Votre favori") : null,
          b.match ? h("span", { class: "blend-match" }, b.match) : null,
          // already rated "il convient" by this client
          b.liked ? h("span", { class: "blend-match blend-liked" }, "Vous l'aviez apprécié pour ", h("em", {}, b.liked)) : null)),
      h("h3", { class: "blend-title", id: titleId }, b.name),
      h("dl", { class: "pyramid" }, row("Tête", b.top), row("Cœur", b.heart), row("Fond", b.base)),
      ...blendTagLines(b),
      // why this fragrance answers the brief (built from its data by the AI engine)
      b.why ? h("p", { class: "blend-why" }, h("strong", {}, "Pourquoi la tester : "), b.why) : null,
      b.undocumentedNotes?.length ? h("p", { class: "blend-why" },
        "Notes demandées à vérifier : ", b.undocumentedNotes.join(", ")) : null,
      h("div", { class: "blend-actions" },
        h("button", { type: "button", class: "btn btn-primary btn-small", "data-offer": "", onclick: () => askSample(b) },
          "Demander un échantillon", h("span", { class: "sr-only" }, ` : ${b.name}`)),
        h("button", { type: "button", class: "btn btn-outline btn-small", "data-offer": "", onclick: () => chooseExpert(b) },
          "Échanger avec un expert", h("span", { class: "sr-only" }, ` à propos de ${b.name}`))));
  }

  // after the decision (or a brief edit), the offers can no longer be used
  function lockOffers() {
    thread.querySelectorAll("[data-offer]").forEach((b) => { b.disabled = true; });
    if (openSummary) {
      openSummary.form.querySelectorAll("input, select, textarea, button").forEach((c) => { c.disabled = true; });
      openSummary.form.classList.add("is-locked");
    }
  }

  function dropOpenSummary() {
    if (!openSummary || openSummary.form.classList.contains("is-locked")) return;
    openSummary.userMsg?.remove();
    openSummary.msg.remove();
    openSummary = null;
  }

  /* ---------------- 7a · sample request ---------------- */
  function askSample(blend) {
    if (busy || state.step === "done") return;
    lastVia = "chip";
    dropOpenSummary();
    postUser(`Je souhaite recevoir un échantillon ${/^[aeiouyhàâéèêîïôû]/i.test(blend.name) ? "d’" : "de "}${blend.name}.`);
    runTurn({ type: "action", action: "request_sample", blendId: blend.id });
  }

  function renderSummary(msgEl, body, blendId) {
    const list = offeredBlends();
    const blend = list.find((b) => b.id === blendId);
    if (!blend) return null;
    const version = state.aiBriefVersion;
    const company = session.company || `Maison ${session.lastName}`;

    const nameInput = h("input", { class: "summary-input", id: "sum-name", type: "text", value: state.projectName || projectName(state) });
    const format = h("select", { class: "summary-select", id: "sum-format" },
      h("option", { value: "Échantillon 50 ml" }, "Échantillon 50 ml"),
      h("option", { value: "Échantillon 100 ml" }, "Échantillon 100 ml"));
    const addrField = h("input", { class: "summary-input", id: "sum-address", required: true,
      placeholder: "Numéro et rue", autocomplete: "address-line1" });
    const addrLabel = h("label", { class: "sr-only", for: "sum-address" }, "Numéro et rue");
    const cityField = h("input", { class: "summary-input", id: "sum-city", required: true,
      placeholder: "Code postal et ville" });
    const cityLabel = h("label", { class: "sr-only", for: "sum-city" }, "Code postal et ville");
    const confirm = h("button", { type: "submit", class: "btn btn-primary btn-small" }, "Confirmer la demande");
    const editBrief = h("button", { type: "button", class: "btn btn-outline btn-small" }, "Modifier mon brief");
    const cancel = h("button", { type: "button", class: "link-btn", onclick: () => {
      dropOpenSummary();
      announce("Demande d’échantillon annulée.");
      input.focus();
    } }, "Annuler");

    const f = h("form", { class: "summary", "aria-label": "Récapitulatif de la demande d'échantillon" },
      h("p", { class: "summary-eyebrow" }, "Récapitulatif"),
      h("div", { class: "summary-row" },
        h("label", { class: "summary-label", for: "sum-name" }, "Projet"),
        h("div", { class: "summary-value" }, nameInput)),
      h("div", { class: "summary-row" },
        h("span", { class: "summary-label" }, "Assemblage"),
        h("div", { class: "summary-value" }, h("span", { class: "summary-strong" }, blend.name), h("span", { class: "summary-sub" }, blend.family))),
      h("div", { class: "summary-row" },
        h("label", { class: "summary-label", for: "sum-format" }, "Format"),
        h("div", { class: "summary-value" }, format)),
      h("div", { class: "summary-row" },
        h("span", { class: "summary-label" }, "Livraison"),
        h("div", { class: "summary-value" },
          h("span", { class: "summary-strong" }, company),
          h("span", { class: "summary-address" }, addrLabel, addrField, cityLabel, cityField))),
      h("div", { class: "summary-actions" }, confirm, editBrief, cancel));

    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const line = addrField.value.trim();
      const city = cityField.value.trim();
      if (busy || openSummary?.form !== f || state.step !== "reveal"
          || state.aiBriefVersion !== version || !line || !city) return;
      lastVia = "chip";
      const payload = {
        type: "action", action: "sample", blendId: blend.id,
        name: nameInput.value, format: format.value, address: `${company}, ${line}, ${city}`,
        deliveryAddress: { company, line, city },
        briefVersion: version,
        orderNumber: window.AtelierOrders.nextNumber(), // never a number already used
      };
      lockOffers();
      postUser("Je confirme la demande.");
      runTurn(payload);
    });
    editBrief.addEventListener("click", editBriefAction);

    body.append(f);
    openSummary = { userMsg: null, msg: msgEl, form: f };
    return confirm;
  }

  // back to step 2 (ambiance), keeping the product — same project at the end
  function editBriefAction() {
    if (busy || state.step === "done") return;
    lastVia = "chip";
    lockActive();
    lockOffers();
    postUser("Je souhaite modifier mon brief.");
    runTurn({ type: "action", action: "edit_brief" });
  }

  /* ---------------- resume: compact recap of the brief ---------------- */
  // the brief as the assistant understood it (before the fragrances, and when a project is resumed)
  function recapCard(details = {}, snapshot = null) {
    const value = (key) => {
      const v = snapshot ? (Array.isArray(snapshot[key]) ? (snapshot[key].length ? snapshot[key] : null) : snapshot[key]) : fieldValue(key);
      return Array.isArray(v) ? v.join(", ") : v;
    };
    const row = (label, key) => h("div", {}, h("dt", {}, label), h("dd", {}, value(key) || "—"));
    const piste = state.aiPistes?.find((p) => p.family === state.aiFamily);
    return h("div", { class: "recap" },
      h("p", { class: "recap-title" }, "Votre projet"),
      h("dl", { class: "recap-list" },
        row("Produit", "product"), row("Cible", "target"), row("Ambiance", "ambiance"),
        row("Notes pressenties", "notes"), row("Exigences", "constraints"), row("Intensité", "intensity"),
        details.role ? h("div", {}, h("dt", {}, "Rôle des notes"), h("dd", {}, details.role)) : null,
        details.accord ? h("div", {}, h("dt", {}, "Accord prioritaire"), h("dd", {}, details.accord)) : null,
        details.noteStyle ? h("div", {}, h("dt", {}, "Caractère des notes"), h("dd", {}, details.noteStyle)) : null,
        details.inspiration ? h("div", {}, h("dt", {}, "Inspiration"), h("dd", {}, details.inspiration)) : null,
        details.launchContext ? h("div", {}, h("dt", {}, "Usage et contexte"), h("dd", {}, details.launchContext)) : null,
        ...[["positioning", "Positionnement"], ["market", "Marché"], ["channel", "Canal de vente"],
          ["launch", "Lancement"], ["volume", "Volume"], ["budget", "Budget"]]
          .map(([key, label]) => (details[key] ? h("div", {}, h("dt", {}, label), h("dd", {}, details[key])) : null)),
        piste ? h("div", {}, h("dt", {}, "Piste"), h("dd", {}, piste.label)) : null),
      h("button", { type: "button", class: "link-btn recap-edit", "data-offer": "", onclick: editBriefAction }, "Modifier mon brief"));
  }

  function projectFromStore(p) {
    const b = p.brief || {};
    return {
      ...freshState(),
      projectId: p.id,
      projectName: p.name,
      created: p.created || p.date,
      ...p.progressFields,
      product: p.product || null,
      target: b.target || null,
      ambiance: b.ambiance || [],
      notes: b.notes || [],
      constraints: b.constraints || [],
      intensity: b.intensity || null,
      market: b.market || null,
      volume: b.volume || null,
      launch: b.launch || null,
      potential: p.potential || null,
      blends: p.blends || [],
      favorite: p.favorite || null,
      status: p.status || null,
      source: p.source || null,
      blend: p.blend?.id || null,
      step: p.step || "reveal",
    };
  }

  function renderNotFound() {
    thread.append(h("div", { class: "notfound msg" },
      h("p", { class: "notfound-title" }, "Ce projet est introuvable."),
      h("a", { href: "mes-projets", class: "side-link" }, "Retour à Mes projets ", h("span", { "aria-hidden": "true" }, "→"))));
    announce("Ce projet est introuvable.");
    input.disabled = true;
    sendBtn.disabled = true;
  }

  function confirmationCard(c) {
    return h("div", { class: "confirm" },
      h("span", { class: "confirm-mark", "aria-hidden": "true" }, "✓"),
      h("div", { class: "confirm-text" },
        h("p", { class: "confirm-title" }, "Échantillon demandé"),
        h("p", { class: "confirm-meta" }, `N° ${c.number}`, h("span", { "aria-hidden": "true" }, " · "), h("br", { class: "confirm-br" }), c.delivery)),
      h("a", { href: "mes-projets", class: "btn btn-outline btn-small" }, "Voir dans Mes projets"));
  }
  const projectLink = () => h("a", { href: "mes-projets", class: "side-link" }, "Voir dans Mes projets ", h("span", { "aria-hidden": "true" }, "→"));

  /* ---------------- 7b · expert ---------------- */
  function chooseExpert(blend) {
    if (busy || state.step === "done") return;
    lastVia = "chip";
    lockOffers();
    postUser(blend
      ? `Je souhaite échanger avec un expert à propos de ${blend.name}.`
      : state.noMatch ? "Je souhaite transmettre mon brief à un expert."
        : "Aucun ne me convient : je souhaite échanger avec un expert.");
    // option B: steps 3-4 (public, contraintes) before the expert hand-off
    runTurn({ type: "action", action: "request_expert", blendId: blend ? blend.id : null });
  }

  /* ---------------- save for Mes projets ---------------- */
  // a resumed project (state.projectId) is UPDATED, never duplicated
  async function persist(history, turn, id) {
    const blend = offeredBlends().find((b) => b.id === state.blend) || null;
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    pendingProjectId ||= state.projectId || crypto.randomUUID();
    const savedProject = await Store.saveProject({
      id: state.projectId || pendingProjectId,
      conversation: history,
      lastTurn: turn,
      progressFields: {
        fromProject: state.fromProject, editReturn: state.editReturn, editTopic: state.editTopic,
        format: state.format, address: state.address, orderNumber: state.orderNumber, noMatch: state.noMatch,
        deliveryAddress: state.deliveryAddress,
        proposedBlends: state.proposedBlends, // every blend proposed in this project (one at a time)
        aiBrief: state.aiBrief, aiBriefVersion: state.aiBriefVersion, aiConfirmedVersion: state.aiConfirmedVersion,
        aiAsked: state.aiAsked, aiPistes: state.aiPistes, aiFamily: state.aiFamily,
        discoveryQuestion: state.discoveryQuestion,
      },
      step: state.step,
      created: state.created || undefined,
      blends: offeredBlends(),
      favorite: state.favorite,
      expertNote: null,
      name: state.projectName || projectName(state),
      product: state.product,
      status: state.blends.length && (!state.status || state.status === "draft") ? "proposed" : state.status || "draft",
      blend: blend ? {
        id: blend.id, name: blend.name,
        notes: [blend.top, blend.heart, blend.base].map((p) => cap(String(p || "").split(",")[0].trim())).join(" · "),
      } : null,
      brief: {
        domain: state.domain || null, // creation domain chosen on the welcome screen
        product: state.product, target: state.target, ambiance: state.ambiance, notes: state.notes, constraints: state.constraints,
        intensity: state.intensity, market: state.market, volume: state.volume, launch: state.launch,
        // commercial brief (steps 3-4) and usage (step 1), from the AI engine
        usage: state.aiBrief?.launch_context || null, positioning: state.aiBrief?.positioning || null,
        channel: state.aiBrief?.channel || null, budget: state.aiBrief?.budget || null,
      },
      potential: state.potential, // internal, for the sales team — never displayed
      format: state.format || null,
      orderNumber: state.orderNumber || null,
      address: state.address || null,
      contact: null,
      // how the brief was given (older saved projects have no source = chat)
      source: state.source || { type: "chat" },
    });
    if (id !== runId) return;
    if (state.step === "done" && state.status === "requested" && blend) {
      // shown in Mes commandes and in "Dernières commandes" (js/orders.js)
      const O = window.AtelierOrders;
      const address = { ...O.defaultAddress(), ...state.deliveryAddress };
      if (state.address && !state.deliveryAddress) {
        // "Société, 12 rue de la Paix, 75002 Paris" → line + city
        const [, line, ...city] = state.address.split(",").map((x) => x.trim());
        if (line) address.line = line;
        if (city.length) address.city = city.join(", ");
      }
      await O.add({
        number: state.orderNumber,
        type: "echantillon",
        reference: blend.name,
        category: state.product,
        quantity: (state.format || "Échantillon 50 ml").replace(/^Échantillon\s*/, ""),
        orderedAt: O.TODAY,
        expectedAt: O.addDays(O.TODAY, 7), // "sous 5 jours ouvrés"
        status: "preparation",
        history: [
          { date: O.TODAY, label: "Commande confirmée" },
          { date: O.TODAY, label: "En préparation — formulation de l'échantillon" },
        ],
        address,
        projectId: savedProject.id,
        projectName: savedProject.name,
      });
      if (id !== runId) return;
    }
    state.projectId = savedProject.id;
    if (!resumeId) historyReplace(savedProject.id);
    renderHistory(); // new conversation appears; a committed one leaves for « Mes projets »
  }

  function historyReplace(id) {
    history.replaceState(null, "", `creer-projet?projet=${encodeURIComponent(id)}`);
  }

  /* ================= brief import =================
     entry cards → import panel → analyzeBrief() (js/brief-import.js) →
     review card → "import_validated" turn of the engine → blends */
  const AA = window.AtelierAssistant;
  const BI = window.AtelierBriefImport;
  const LOCK_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><rect x="5" y="11" width="14" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
  const ICONS = {
    project: '<svg viewBox="0 0 32 32" width="30" height="30" focusable="false"><path d="M7 9.5A2.5 2.5 0 0 1 9.5 7h5l2.5 3h5.5A2.5 2.5 0 0 1 25 12.5v10a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 7 22.5Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 18.5h8m-3-3 3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chat: '<svg viewBox="0 0 32 32" width="30" height="30" focusable="false"><path d="M6 8.5A3.5 3.5 0 0 1 9.5 5h13A3.5 3.5 0 0 1 26 8.5v8a3.5 3.5 0 0 1-3.5 3.5H14l-5.5 5v-5h0A2.5 2.5 0 0 1 6 17.5Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><circle cx="11.5" cy="12.5" r="1" fill="currentColor"/><circle cx="16" cy="12.5" r="1" fill="currentColor"/><circle cx="20.5" cy="12.5" r="1" fill="currentColor"/></svg>',
    import: '<svg viewBox="0 0 32 32" width="30" height="30" focusable="false"><path d="M9 4h10l6 6v16.5A1.5 1.5 0 0 1 23.5 28h-14A1.5 1.5 0 0 1 8 26.5v-21A1.5 1.5 0 0 1 9 4Z M19 4v6h6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M16 23v-8m-3.5 3.5L16 15l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    drop: '<svg viewBox="0 0 40 40" width="38" height="38" focusable="false"><path d="M12 28h-1.5a6.5 6.5 0 0 1-.9-12.94A9 9 0 0 1 27 12.6 6.5 6.5 0 0 1 29.5 28H28" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M20 33V19m-5 5 5-5 5 5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  const ANALYSIS_STEPS = ["Lecture du document…", "Identification du produit et de la cible…", "Repérage des notes et des exigences…"];
  const REVIEW_FIELDS = [
    ["product", "Produit"], ["target", "Cible"], ["ambiance", "Ambiance"], ["notes", "Notes pressenties"],
    ["constraints", "Exigences"], ["intensity", "Intensité"], ["market", "Marché"], ["volume", "Volume annuel"], ["launch", "Lancement"],
  ];
  const REQUIRED = ["product", "market", "volume", "launch"]; // needed before proposing blends
  let entry = null;       // { wrap, turn, body } while the entry choice is open
  let importPanel = null; // the open drop zone
  let review = null;      // the open review card
  let reviewSeq = 0;      // unique ids when a document is imported again

  /* ---------------- 1 · entry choice ---------------- */
  function renderEntry(body, turn) {
    const card = (key, title, sub) => {
      const b = h("button", { type: "button", class: "entry-card", "data-entry": key, onclick: () => chooseEntry(key) },
        h("span", { class: "entry-icon", "aria-hidden": "true" }),
        h("span", { class: "entry-text" }, h("span", { class: "entry-title" }, title), h("span", { class: "entry-sub" }, sub)));
      b.querySelector(".entry-icon").innerHTML = ICONS[key];
      return b;
    };
    // returning client: "Partir d'un projet existant" · "Décrire mon projet" · "Importer mon brief"
    const history = (turn.entryOptions || []).includes("project");
    const wrap = h("div", { class: history ? "entry entry--3" : "entry", role: "group", "aria-label": "Comment souhaitez-vous commencer ?" },
      history ? card("project", "Partir d'un projet existant", "Nous reprenons ses informations, vous changez ce que vous voulez.") : null,
      card("chat", "Décrire mon projet", "Quelques questions suffisent\u00a0: notre assistant vous propose des assemblages en quelques minutes."),
      card("import", "Importer mon brief", "Vous avez déjà un brief ? Déposez-le, nous le lisons pour vous."));
    body.append(wrap);
    entry = { wrap, turn, body };
    return wrap.querySelector("button");
  }

  /* ---------------- "Partir d'un projet existant": pick a project ---------------- */
  function renderProjectChoices(body, list) {
    const wrap = h("div", { class: "pchoices", role: "group", "aria-label": "Vos projets" });
    list.forEach((p) => {
      const b = h("button", { type: "button", class: "pchoice", "data-project": p.id },
        h("span", { class: "pchoice-name" }, p.name),
        h("span", { class: "pchoice-meta" }, `${p.product || "Projet"} · ${window.AtelierClock.dateLabel(p.date)}`),
        p.blend ? h("span", { class: "pchoice-blend" }, `${p.blend}${p.blendFlag ? ` — ${p.blendFlag}` : ""}`) : null);
      b.addEventListener("click", () => {
        if (busy) return;
        lastVia = "chip";
        wrap.querySelectorAll("button").forEach((x) => {
          x.disabled = true;
          if (x === b) x.classList.add("is-chosen");
        });
        wrap.classList.add("is-locked");
        postUser(`Je pars de ${p.name}.`);
        runTurn({ type: "action", action: "start_from_project", projectId: p.id });
      });
      wrap.append(b);
    });
    body.append(wrap);
    return wrap.querySelector("button");
  }

  function lockEntry(key) {
    if (!entry) return null;
    entry.wrap.querySelectorAll("button").forEach((b) => {
      b.disabled = true;
      if (b.dataset.entry === key) b.classList.add("is-chosen");
    });
    entry.wrap.classList.add("is-locked");
    const e = entry;
    entry = null;
    return e;
  }

  function chooseEntry(key) {
    if (busy || !entry) return;
    lastVia = "chip";
    const e = lockEntry(key);
    const history = (e.turn.entryOptions || []).includes("project");
    if (key === "project") {
      postUser("Partir d'un projet existant");
      runTurn({ type: "action", action: "choose_project" });
    } else if (key === "chat" && history) {
      // the welcome did not ask the product question: the assistant asks it now
      postUser("Décrire mon projet");
      state.step = "product";
      runTurn({ type: "action", action: "start_chat" });
    } else if (key === "chat") {
      // the product chips appear, as in the conversation
      const firstChip = renderChoices(e.body, e.turn);
      scrollToEl(e.body);
      firstChip.focus({ preventScroll: true });
    } else {
      postUser("Importer mon brief");
      openImport("Avec plaisir. Déposez votre brief : nous le lisons pour vous.");
    }
  }

  /* ---------------- 2 · import panel ---------------- */
  async function openImport(message) {
    const id = ++runId;
    setBusy(true);
    const typing = reduced ? null : showTyping();
    await wait(700);
    if (id !== runId) return;
    if (typing) typing.remove();
    state.step = "import";
    stageForStep("import");
    input.placeholder = DEFAULT_PLACEHOLDER;
    const { el, body } = atelierMsg(message);
    announce(message);
    importPanel = buildImportPanel();
    body.append(importPanel.root);
    scrollToEl(el);
    setBusy(false);
    if (lastVia !== "text") importPanel.pick.focus({ preventScroll: true });
  }

  function buildImportPanel() {
    const n = ++reviewSeq;
    const fileInput = h("input", { type: "file", accept: BI.ACCEPT, class: "import-input", tabindex: "-1", "aria-hidden": "true" });
    const pick = h("button", { type: "button", class: "btn btn-outline btn-small", "aria-describedby": `imp-formats-${n} imp-error-${n}` }, "Choisir un fichier");
    const zone = h("div", { class: "dropzone" },
      h("span", { class: "dropzone-icon", "aria-hidden": "true" }),
      h("p", { class: "dropzone-title" }, "Glissez votre brief ici"),
      h("p", { class: "dropzone-or", "aria-hidden": "true" }, "ou"),
      pick, fileInput);
    zone.querySelector(".dropzone-icon").innerHTML = ICONS.drop;
    const error = h("p", { class: "import-error", id: `imp-error-${n}`, "aria-live": "assertive" });
    const privacy = h("p", { class: "import-privacy" }, h("span", { class: "import-lock", "aria-hidden": "true" }), "Votre document est analysé sur nos propres serveurs et reste confidentiel.");
    privacy.querySelector(".import-lock").innerHTML = LOCK_ICON;
    const example = h("button", { type: "button", class: "link-btn" }, "Essayer avec un brief exemple");
    const back = h("button", { type: "button", class: "link-btn import-back" }, "Revenir à la discussion");
    const fileChip = h("div", { class: "import-file", hidden: true });
    const root = h("div", { class: "import" },
      zone,
      h("p", { class: "import-formats", id: `imp-formats-${n}` }, BI.FORMATS_LINE),
      error, fileChip, privacy,
      h("div", { class: "import-links" }, example, back));

    let locked = false;
    const panel = {
      root, pick,
      lock() {
        locked = true;
        root.classList.add("is-locked");
        root.querySelectorAll("button, input").forEach((c) => { c.disabled = true; });
      },
      // a document refused by the API: the message goes in the error line, the panel stays usable
      unlockWithError(message) {
        locked = false;
        root.classList.remove("is-locked");
        root.querySelectorAll("button, input").forEach((c) => { c.disabled = false; });
        fileChip.hidden = true;
        zone.classList.add("has-error");
        error.textContent = message;
      },
      clearError() {
        error.textContent = "";
        zone.classList.remove("has-error");
      },
      showFile(name, size) {
        const ext = name.split(".").pop().toUpperCase().slice(0, 4);
        fileChip.textContent = "";
        fileChip.append(h("span", { class: "doc-badge", "aria-hidden": "true" }, ext),
          h("span", { class: "import-file-name" }, name),
          h("span", { class: "import-file-size" }, BI.formatSize(size)));
        fileChip.hidden = false;
      },
    };

    function accept(file) {
      if (locked || busy || !file) return;
      const err = BI.validateFile(file);
      zone.classList.toggle("has-error", Boolean(err));
      error.textContent = err || "";
      if (err) return;
      startImport(file, panel);
    }
    pick.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => { accept(fileInput.files[0]); fileInput.value = ""; });
    zone.addEventListener("dragenter", (e) => { e.preventDefault(); if (!locked) zone.classList.add("is-dragover"); });
    zone.addEventListener("dragover", (e) => { e.preventDefault(); if (!locked) zone.classList.add("is-dragover"); });
    zone.addEventListener("dragleave", (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove("is-dragover"); });
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("is-dragover");
      accept(e.dataTransfer && e.dataTransfer.files[0]);
    });
    example.addEventListener("click", () => { if (!locked && !busy) startImport(null, panel); });
    back.addEventListener("click", () => {
      if (locked || busy) return;
      lastVia = "chip";
      panel.lock();
      postUser("Je préfère discuter.");
      state.step = "product";
      runTurn({ type: "action", action: "start_chat" });
    });
    return panel;
  }
  // a file dropped next to the zone must not replace the page
  ["dragover", "drop"].forEach((type) => window.addEventListener(type, (e) => {
    if (state && state.step === "import" && !(e.target.closest && e.target.closest(".dropzone"))) e.preventDefault();
  }));

  /* ---------------- 3 · analysis ---------------- */
  async function startImport(file, panel) {
    if (busy) return;
    lastVia = "chip";
    const ex = BI.example();
    const name = file ? file.name : ex.name;
    panel.clearError(); // an earlier refused file no longer matters
    panel.showFile(name, file ? file.size : ex.size);
    panel.lock();
    postUser(`J'importe mon brief : ${name}`);
    const id = ++runId;
    setBusy(true);
    state.step = "import-analysis";

    // composing animation with three successive steps (read aloud)
    const label = h("span", { class: "composing-label" }, ANALYSIS_STEPS[0]);
    const comp = h("div", { class: "composing composing--import", "aria-hidden": "true" });
    comp.innerHTML = `${DISCS}<span class="composing-line"></span>`;
    comp.append(label);
    const msg = h("div", { class: "msg msg--atelier" }, mono(), h("div", { class: "msg-body" }, comp));
    thread.append(msg);
    scrollToEl(msg);
    announce(ANALYSIS_STEPS[0]);

    const analysis = BI.analyzeBrief(file);
    for (const step of ANALYSIS_STEPS.slice(1)) {
      await wait(900);
      if (id !== runId) return;
      label.textContent = step;
      announce(step);
    }
    await wait(900);
    let result;
    try {
      result = await analysis;
    } catch (err) {
      result = null;
    }
    if (id !== runId) return;
    msg.remove();
    setBusy(false);
    if (result && result.error) {
      // refused by the API (scan, empty, format, size): back to the drop zone, with its message
      state.step = "import";
      panel.unlockWithError(result.error);
      announce(result.error);
      scrollToEl(panel.root);
      panel.pick.focus({ preventScroll: true });
      return;
    }
    if (!result) {
      openImport("Je n'ai pas pu lire ce document. Pouvez-vous réessayer avec un autre fichier ?");
      return;
    }
    // API unavailable: simplified local reading; the next turn tries the API again
    renderReview(result);
  }

  /* ---------------- 4 · "Voici ce que nous avons compris" ---------------- */
  const hasValue = (key) => (Array.isArray(state[key]) ? state[key].length > 0 : Boolean(state[key]));
  const labelOf = (key) => (REVIEW_FIELDS.find(([k]) => k === key) || [key, key])[1];

  function updatePotential() {
    // internal lead score for the sales team — never displayed
    if (state.market && state.volume && state.launch) state.potential = AA.potentialOf(state);
  }

  function renderReview(result) {
    const n = ++reviewSeq;
    state.step = "import-review";
    state.projectName = result.projectName;
    state.source = { type: "import", fileName: result.fileName };
    const f = result.fields || {};
    // the project card fills with what was read (soft entrance)
    applyUpdates({
      product: f.product || null, target: f.target || null, ambiance: f.ambiance || [], notes: f.notes || [],
      constraints: f.constraints || [], intensity: f.intensity || null, market: f.market || null,
      volume: f.volume || null, launch: f.launch || null,
    });
    setStage(1);
    updatePotential();

    const message = "Voici ce que nous avons compris de votre brief.";
    const { el, body } = atelierMsg(message);
    const origin = {};
    REVIEW_FIELDS.forEach(([k]) => { origin[k] = (result.found || []).includes(k) ? "found" : "missing"; });

    const nameInput = h("input", { class: "summary-input", id: `rv-name-${n}`, type: "text", value: result.projectName });
    const rows = {};
    const list = h("div", { class: "review-rows" });
    REVIEW_FIELDS.forEach(([k]) => { rows[k] = h("div", { class: "review-row", "data-key": k }); list.append(rows[k]); });
    const hint = h("p", { class: "review-hint", id: `rv-hint-${n}` }, "Complétez les informations manquantes pour découvrir vos assemblages.");
    const cta = h("button", { type: "button", class: "btn btn-primary btn-small" }, "C'est bien mon projet");
    const another = h("button", { type: "button", class: "link-btn" }, "Importer un autre document");
    const card = h("div", { class: "summary review", role: "group", "aria-label": "Votre brief, tel que nous l'avons compris" },
      h("p", { class: "summary-eyebrow" }, "Votre brief"),
      h("label", { class: "sr-only", for: `rv-name-${n}` }, "Nom du projet"),
      nameInput,
      h("p", { class: "review-summary" }, result.summary),
      h("p", { class: "review-source" }, h("span", { class: "doc-badge", "aria-hidden": "true" }, result.fileName.split(".").pop().toUpperCase().slice(0, 4)), result.fileName),
      list,
      h("div", { class: "review-actions" }, cta, another),
      hint);
    if (result.simulated) {
      body.append(h("p", { class: "import-simplified" }, "Lecture simplifiée : l'IA n'est pas disponible. Vérifiez et complétez les champs."));
    }
    body.append(card);

    // the original summary stays until a field it mentions is edited
    review = { card, rows, origin, editing: null, n, cta, hint, nameInput, summary: card.querySelector(".review-summary") };
    REVIEW_FIELDS.forEach(([k]) => renderRow(k));
    updateCta();

    const missing = REQUIRED.filter((k) => !hasValue(k)).map(labelOf);
    announce(`${message} ${result.simulated ? "Lecture simplifiée : l'IA n'est pas disponible. " : ""}${(result.found || []).length} informations extraites de votre document.${missing.length ? ` À compléter : ${missing.join(", ")}.` : ""}`);
    scrollToEl(el);
    nameInput.addEventListener("change", () => { state.projectName = nameInput.value.trim() || result.projectName; });
    cta.addEventListener("click", validateImport);
    another.addEventListener("click", importAnother);
    const firstMissing = card.querySelector(".review-row.is-missing button, .review-row.is-missing input");
    (firstMissing || cta).focus({ preventScroll: true });
  }

  function displayValue(key) {
    const v = state[key];
    if (key === "notes" && Array.isArray(v) && v.length) {
      return h("ul", { class: "note-chips", role: "list" }, v.map((x) => h("li", { class: "note-chip" }, x)));
    }
    const text = fieldValue(key);
    return text ? h("span", { class: "review-value" }, text) : h("span", { class: "review-value review-empty" }, "—");
  }

  function renderRow(key) {
    const r = review;
    const row = r.rows[key];
    const label = labelOf(key);
    const labelId = `rv-${key}-${r.n}`;
    const editing = r.editing === key;
    const empty = !hasValue(key);
    const missingRequired = empty && REQUIRED.includes(key);
    const editable = key !== "notes"; // notes follow the ambiance
    row.textContent = "";
    row.classList.toggle("is-missing", missingRequired);
    row.classList.toggle("is-editing", editing);

    const main = h("div", { class: "review-main" });
    if (editing || missingRequired) main.append(editor(key, labelId, !missingRequired));
    else main.append(displayValue(key));

    const tagText = missingRequired ? "À compléter"
      : r.origin[key] === "user" ? "Précisé par vous"
      : r.origin[key] === "found" ? "Extrait de votre brief" : "Non précisé";
    const tagClass = missingRequired ? "missing" : r.origin[key] === "user" ? "user" : r.origin[key] === "found" ? "found" : "muted";
    const meta = h("div", { class: "review-meta" }, h("span", { class: `review-tag review-tag--${tagClass}` }, tagText));
    if (editable && !editing && !missingRequired) {
      meta.append(h("button", {
        type: "button", class: "link-btn review-edit", "aria-label": `Modifier : ${label}`,
        onclick: () => { r.editing = key; renderRow(key); focusRow(key); },
      }, "Modifier"));
    }
    row.append(h("span", { class: "review-label", id: labelId }, label), main, meta);
  }

  function focusRow(key) {
    const el = review.rows[key].querySelector(".review-main input, .review-main button, .review-edit");
    if (el) el.focus({ preventScroll: true });
  }

  // inline editor: text input (product, target) or the same chips as the conversation
  function editor(key, labelId, cancellable) {
    const wrap = h("div", { class: "review-editor" });
    const cancel = cancellable
      ? h("button", { type: "button", class: "link-btn review-cancel", onclick: () => { review.editing = null; renderRow(key); focusRow(key); } }, "Annuler")
      : null;
    const choices = AA.fieldChoices(key);

    if (!choices) {
      const field = h("input", { class: "review-input", type: "text", value: state[key] || "", "aria-labelledby": labelId, placeholder: key === "product" ? "Ex. : Gel douche" : "Ex. : Sportifs" });
      const ok = h("button", { type: "button", class: "btn btn-ink btn-small" }, "OK");
      const commit = () => { const v = field.value.trim(); if (v) saveField(key, v); else field.focus(); };
      ok.addEventListener("click", commit);
      field.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); commit(); }
        if (e.key === "Escape" && cancel) { e.preventDefault(); cancel.click(); }
      });
      wrap.append(h("div", { class: "review-text" }, field, ok), cancel);
      return wrap;
    }

    const current = Array.isArray(state[key]) ? state[key] : state[key] ? [state[key]] : [];
    const chipsList = choices.chips.concat(current.filter((v) => !choices.chips.includes(v)));
    const group = h("div", { class: "choice-list", role: "group", "aria-labelledby": labelId });
    const picked = current.slice();
    let validate = null;
    chipsList.forEach((label) => {
      const on = current.includes(label);
      const b = h("button", {
        type: "button", class: !choices.multiple && on ? "chip choice is-current" : "chip choice", "data-value": label,
        "aria-pressed": choices.multiple ? String(on) : null,
      }, label, !choices.multiple && on ? h("span", { class: "sr-only" }, " (choix actuel)") : null);
      b.addEventListener("click", () => {
        if (!choices.multiple) { saveField(key, label); return; }
        const pressed = b.getAttribute("aria-pressed") !== "true";
        if (pressed && (label === "Aucune" || picked.includes("Aucune"))) {
          // "Aucune" cannot be combined with other requirements
          group.querySelectorAll("button").forEach((o) => o.setAttribute("aria-pressed", "false"));
          picked.length = 0;
        }
        b.setAttribute("aria-pressed", String(pressed));
        if (pressed) picked.push(label); else picked.splice(picked.indexOf(label), 1);
        validate.disabled = !picked.length;
      });
      group.append(b);
    });
    wrap.append(group);
    if (choices.multiple) {
      validate = h("button", { type: "button", class: "btn btn-ink btn-small", disabled: !picked.length, onclick: () => saveField(key, picked.slice()) }, "Valider");
      wrap.append(h("div", { class: "review-editor-foot" }, validate, cancel));
    } else if (cancel) wrap.append(h("div", { class: "review-editor-foot" }, cancel));
    return wrap;
  }

  function saveField(key, value) {
    const r = review;
    if (!r) return;
    const updates = { [key]: value };
    const changed = [key];
    if (key === "ambiance") { updates.notes = AA.notesFor(value); changed.push("notes"); r.origin.notes = "user"; }
    r.origin[key] = "user";
    r.editing = null;
    applyUpdates(updates, changed); // project card: pink "changed" highlight
    updatePotential();
    // volume / launch are not in the summary: only rewrite it for the fields it mentions
    if (["product", "target", "market", "ambiance", "notes", "constraints"].includes(key)) refreshSummary(r);
    changed.forEach((k) => {
      renderRow(k);
      const row = r.rows[k];
      row.classList.remove("is-changed");
      void row.offsetWidth;
      row.classList.add("is-changed");
    });
    updateCta();
    announce(`${labelOf(key)} : ${fieldValue(key)}.${REQUIRED.every(hasValue) ? " Votre brief est complet." : ""}`);
    // next missing information, otherwise this row's "Modifier"
    const nextMissing = r.card.querySelector(".review-row.is-missing button, .review-row.is-missing input");
    if (nextMissing) nextMissing.focus({ preventScroll: true });
    else if (REQUIRED.every(hasValue) && REQUIRED.includes(key)) r.cta.focus({ preventScroll: true });
    else focusRow(key);
  }

  // summary rewritten from the current fields, with a soft fade (not announced:
  // the field change itself already is)
  function refreshSummary(r) {
    const text = BI.buildBriefSummary(state);
    const el = r.summary;
    if (!el || el.textContent === text) return;
    if (reduced) { el.textContent = text; return; }
    el.classList.add("is-fading");
    setTimeout(() => {
      el.textContent = text;
      el.classList.remove("is-fading");
    }, 280);
  }

  function updateCta() {
    const complete = REQUIRED.every(hasValue);
    review.cta.disabled = !complete;
    review.hint.hidden = complete;
    if (complete) review.cta.removeAttribute("aria-describedby");
    else review.cta.setAttribute("aria-describedby", review.hint.id);
  }

  function lockReview() {
    if (!review) return;
    review.card.classList.add("is-locked");
    review.card.querySelectorAll("button, input").forEach((c) => { c.disabled = true; });
  }

  /* ---------------- 5 · validation → blends ---------------- */
  function validateImport() {
    if (busy || !review || !REQUIRED.every(hasValue)) return;
    lastVia = "chip";
    state.projectName = review.nameInput.value.trim() || state.projectName;
    lockReview();
    review = null;
    postUser("C'est bien mon projet.");
    const fields = {};
    FIELDS.forEach((k) => { fields[k] = state[k]; });
    runTurn({ type: "action", action: "import_validated", fields, projectName: state.projectName });
  }

  function importAnother() {
    if (busy || !review) return;
    lastVia = "chip";
    lockReview();
    review = null;
    postUser("J'importe un autre document.");
    // the previous values are discarded
    applyUpdates({ product: null, target: null, ambiance: [], notes: [], constraints: [], intensity: null, market: null, volume: null, launch: null });
    state.projectName = null;
    state.source = null;
    state.potential = null;
    setStage(0);
    openImport("Bien sûr. Déposez votre nouveau document.");
  }

  /* ---------------- free text ---------------- */
  // Enter sends, Shift+Enter adds a line (not while an accent/IME composition is open)
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || (busy && !pendingReply)) return;
    stopReply();
    lastVia = "text";
    setInput("");
    // typing at the start (or on the import panel) = choosing the conversation
    if (entry) lockEntry("chat");
    // a project name typed instead of picked: the picker is closed
    thread.querySelectorAll(".pchoices:not(.is-locked)").forEach((w) => {
      w.classList.add("is-locked");
      w.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    });
    if (state.step === "import") {
      if (importPanel) importPanel.lock();
      state.step = "product";
    }
    if (state.step === "import-review") {
      postUser(text);
      const hint = "Pour poursuivre, complétez ou corrigez la fiche ci-dessus, puis cliquez sur « C'est bien mon projet ».";
      atelierMsg(hint);
      announce(hint);
      scrollToEl(thread.lastElementChild);
      return;
    }
    lockActive();
    postUser(text);
    // A completed live project can receive messages for the sales team.
    if (state.step === "done" && !simulatedEnd) {
      answerAfterEnd(text);
      return;
    }
    const interruptedText = interruptedDraft;
    interruptedDraft = null;
    runTurn({ type: "text", text, interruptedText });
  });

  /* ---------------- after the end: messages go to the sales rep ---------------- */
  // simple keyword check: does the message look like a change to the brief?
  async function answerAfterEnd(text) {
    const id = runId;
    setBusy(true);
    try {
      await AtelierData.send(state.projectId, text);
      if (id !== runId) return;
      const { el, body } = atelierMsg("Votre message a été envoyé.");
      body.append(h("a", { href: `messages?projet=${encodeURIComponent(state.projectId)}`, class: "side-link" }, "Ouvrir la conversation →"));
      scrollToEl(el);
    } catch (error) {
      if (id !== runId) return;
      setInput(text);
      atelierMsg("Impossible d’envoyer ce message. Vous pouvez réessayer.");
    } finally {
      if (id === runId) setBusy(false);
    }
  }

  /* ---------------- start / restart ---------------- */
  function start() {
    stopReply();
    interruptedDraft = null;
    runId++;
    setBusy(false);
    thread.textContent = "";
    aiNoticeShown = false;
    activeChoices = null;
    openSummary = null;
    entry = null;
    importPanel = null;
    review = null;
    pendingProjectId = null;
    transcript = [];
    simulatedEnd = false;
    input.disabled = false;
    setInput("");
    state = freshState();
    refreshPencils();
    setEmpty(!resumeId); // a resumed project opens on its conversation
    renderHistory();

    if (resumeId) {
      const project = Store.find(resumeId);
      if (!project) {
        FIELDS.forEach((k) => renderField(k, false));
        updateCount();
        setStage(-1, -1);
        renderNotFound();
        return;
      }
      // the card is filled right away, then the assistant greets with a recap
      state = projectFromStore(project);
      FIELDS.forEach((k) => renderField(k, false));
      updateCount();
      transcript = project.conversation || [];
      stageForStep(state.step);
      if (project.lastTurn && state.step !== "import") {
        // the whole conversation, as it was: the client's messages and the assistant's replies.
        // The last reply is rendered by renderTurn (with its chips, blends or summary).
        const ACTION_LABELS = {
          confirm_brief: "Je confirme ce brief.", sample: "Je confirme la demande.",
          expert: "Je souhaite échanger avec un expert.", edit_brief: "Je souhaite modifier mon brief.",
          request_sample: "Je souhaite recevoir un échantillon.", request_expert: "Je souhaite échanger avec un expert.",
        };
        transcript.forEach(({ input, reply, options, recap }, i) => {
          const DOMAIN_LABELS = { fine: "Parfumerie fine", consumer: "Produits de consommation",
            active: "Actifs cosmétiques", ingredients: "Ingrédients de parfumerie" };
          const label = input.text || ACTION_LABELS[input.action] ||
            (input.action === "choose_domain" ? DOMAIN_LABELS[input.values?.[0]] : null) ||
            (Array.isArray(input.values) ? input.values.join(", ") : Object.values(input.values || {}).filter(Boolean).join(", "));
          if (label) thread.append(h("div", { class: "msg msg--user" },
            h("p", { class: "msg-bubble" }, h("span", { class: "sr-only" }, "Vous : "), label)));
          if (i < transcript.length - 1 && reply) {
            const { body } = atelierMsg(reply, { withAiNotice: true });
            // the pistes and the recap shown at that point, inactive
            if (recap) body.append(recapCard(recap.details, recap.fields));
            if (options) renderOptions(body, { options, locked: true });
          }
        });
        lockOffers();
        renderTurn(project.lastTurn, runId).catch(AtelierData.report);
      } else if (state.step === "import") {
        state.step = null;
        runTurn(null);
      } else runTurn({ type: "action", action: "resume" });
      return;
    }

    FIELDS.forEach((k) => renderField(k, false));
    countEl.textContent = "· 0 élément";
    setStage(0);
    if (!window.NotaWelcome) { runTurn(null); return; }
    // a new project opens on Nota's welcome, then the creation domain (Parfumerie fine, Produits de
    // consommation, Actifs cosmétiques, Ingrédients): the choice is the client's first answer
    window.NotaWelcome.show((key, label) => {
      lastVia = "chip";
      postUser(label);
      runTurn({ type: "action", action: "choose_domain", values: [key] });
    }, () => runTurn(null));
  }

  // A brand-new project (no project id): « Nouveau projet » in the history
  // (and « Recommencer », removed from the page, if it comes back).
  function newProject(e) {
    e?.preventDefault();
    closeHistory();
    lastVia = "chip";
    resumeId = null;
    history.replaceState(null, "", "creer-projet");
    start();
  }
  $("#restart")?.addEventListener("click", newProject);

  /* ---------------- conversation history (left) ----------------
     Conversations still in progress (Store.conversations). Opening one resumes it
     in place; once the client commits (sample, expert) it moves to « Mes projets ». */
  const historyEl = $("#history");
  const historyList = $("#history-list");
  const historyEmpty = $("#history-empty");
  const historyOpenBtn = $("#history-open");
  const historyBackdrop = $("#history-backdrop");
  const searchBtn = $("#history-search-btn");
  const searchBox = $("#history-search-box");
  const searchInput = $("#history-search");

  // search: accents and case ignored (« creme » finds « Crème Signature »)
  const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  function renderHistory() {
    const current = state?.projectId || resumeId;
    const query = fold(searchInput.value.trim());
    const all = Store.conversations();
    const list = query ? all.filter((p) => fold(p.name).includes(query)) : all;
    historyList.textContent = "";
    historyEmpty.hidden = list.length > 0;
    historyEmpty.textContent = query ? "Aucune conversation trouvée." : "Vos conversations apparaîtront ici.";
    list.forEach((p) => {
      const link = h("a", { href: `creer-projet?projet=${encodeURIComponent(p.id)}`, class: "history-link" },
        h("span", { class: "history-name" }, p.name || "Nouveau projet"),
        p.date ? h("span", { class: "history-date" }, window.AtelierClock.dateLabel(p.date)) : null);
      if (p.id === current) link.setAttribute("aria-current", "page");
      link.addEventListener("click", (e) => {
        e.preventDefault();
        closeHistory();
        if (p.id === (state?.projectId || resumeId)) return;
        lastVia = "chip";
        resumeId = p.id;
        history.replaceState(null, "", link.getAttribute("href"));
        start();
      });
      const more = h("button", { type: "button", class: "history-more", "aria-haspopup": "menu", "aria-expanded": "false",
        "aria-label": `Options de la conversation ${p.name || "Nouveau projet"}`, title: "Options" });
      more.innerHTML = ICON_MORE;
      more.addEventListener("click", (e) => { e.stopPropagation(); openMenu(p, more); });
      historyList.append(h("li", { class: "history-item", "data-id": p.id }, link, more));
    });
  }

  /* ---------------- ⋯ menu: Renommer, Supprimer ---------------- */
  const ICON_MORE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="6" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18" cy="12" r="1.4" fill="currentColor"/></svg>';
  const ICON_RENAME = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const ICON_DELETE = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 11v5M13.5 11v5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const menu = h("div", { class: "history-menu", role: "menu", hidden: true });
  document.body.append(menu);
  let menuFor = null; // { project, button }

  function menuItem(label, icon, onSelect, danger = false) {
    const item = h("button", { type: "button", role: "menuitem", class: danger ? "history-menu-item is-danger" : "history-menu-item" },
      h("span", { class: "history-menu-icon" }), label);
    item.querySelector(".history-menu-icon").innerHTML = icon;
    item.addEventListener("click", onSelect);
    return item;
  }

  function openMenu(p, button) {
    if (menuFor && menuFor.button === button) { closeMenu(); return; }
    closeMenu();
    menuFor = { project: p, button };
    button.setAttribute("aria-expanded", "true");
    button.closest(".history-item").classList.add("is-menu-open");
    menu.replaceChildren(
      menuItem("Renommer", ICON_RENAME, () => { closeMenu(); startRename(p); }),
      menuItem("Supprimer", ICON_DELETE, () => confirmDelete(p), true));
    menu.hidden = false;
    // next to the ⋯ button, kept inside the window
    const r = button.getBoundingClientRect();
    const w = menu.offsetWidth;
    const h2 = menu.offsetHeight;
    menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px`;
    menu.style.top = `${r.bottom + h2 + 8 > window.innerHeight ? r.top - h2 - 6 : r.bottom + 6}px`;
    menu.querySelector("button").focus();
  }

  function closeMenu({ focus = false } = {}) {
    if (!menuFor) return;
    const { button } = menuFor;
    button.setAttribute("aria-expanded", "false");
    button.closest(".history-item")?.classList.remove("is-menu-open");
    menu.hidden = true;
    menuFor = null;
    if (focus && button.isConnected) button.focus();
  }
  document.addEventListener("click", (e) => { if (menuFor && !menu.contains(e.target)) closeMenu(); });
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); closeMenu({ focus: true }); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const items = [...menu.querySelectorAll("button")];
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    }
  });
  historyEl.querySelector(".history-scroll").addEventListener("scroll", () => closeMenu());
  window.addEventListener("resize", () => closeMenu());

  // the name becomes a field: Enter or leaving the field saves, Escape cancels
  function startRename(p) {
    const item = historyList.querySelector(`[data-id="${CSS.escape(p.id)}"]`);
    if (!item) return;
    const nameEl = item.querySelector(".history-name");
    const field = h("input", { type: "text", class: "history-rename", value: p.name || "", maxlength: "120",
      "aria-label": "Nouveau nom de la conversation" });
    item.classList.add("is-renaming");
    nameEl.replaceWith(field);
    field.focus();
    field.select();
    let done = false;
    const finish = async (save) => {
      if (done) return;
      done = true;
      const name = field.value.trim();
      if (!save || !name || name === p.name) { renderHistory(); return; }
      try {
        await AtelierData.renameProject(p.id, name);
        if (p.id === state?.projectId) state.projectName = name; // the next save keeps the new name
      } catch (error) {
        AtelierData.report(error);
      }
      renderHistory();
    };
    // a click inside the field must not open the conversation
    field.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); });
    field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); finish(true); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    field.addEventListener("blur", () => finish(true));
  }

  // permanent: asked once inside the menu
  function confirmDelete(p) {
    const name = p.name || "Nouveau projet";
    const cancel = h("button", { type: "button", class: "btn btn-outline btn-small" }, "Annuler");
    const confirm = h("button", { type: "button", class: "btn btn-small history-delete-confirm" }, "Supprimer");
    const error = h("p", { class: "history-menu-error", role: "alert", hidden: true });
    menu.replaceChildren(h("div", { class: "history-menu-confirm" },
      h("p", { class: "history-menu-question" }, `Supprimer « ${name} » ?`),
      h("p", { class: "history-menu-note" }, "La conversation sera définitivement effacée."),
      error,
      h("div", { class: "history-menu-actions" }, cancel, confirm)));
    cancel.addEventListener("click", () => closeMenu({ focus: true }));
    confirm.addEventListener("click", async () => {
      confirm.disabled = cancel.disabled = true;
      try {
        await AtelierData.deleteConversation(p.id);
      } catch (e) {
        error.textContent = e.message;
        error.hidden = false;
        confirm.disabled = cancel.disabled = false;
        return;
      }
      closeMenu();
      if (p.id === (state?.projectId || resumeId)) newProject(); // the open conversation is gone
      else renderHistory();
    });
    cancel.focus();
  }

  function toggleSearch(open) {
    searchBox.hidden = !open;
    searchBtn.setAttribute("aria-expanded", String(open));
    if (open) searchInput.focus();
    else if (searchInput.value) { searchInput.value = ""; renderHistory(); }
  }
  searchBtn.addEventListener("click", () => toggleSearch(searchBox.hidden));
  searchInput.addEventListener("input", renderHistory);
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); toggleSearch(false); searchBtn.focus(); }
  });

  /* Open / close the history.
     Large screens: the panel is beside the page and can be folded away (remembered).
     Small screens: it slides over the page and closes after a choice. */
  const COLLAPSED_KEY = "atelierHistoryCollapsed";
  const small = window.matchMedia("(max-width: 960px)");
  const isOpen = () => (small.matches
    ? document.body.classList.contains("history-open")
    : !document.body.classList.contains("history-collapsed"));

  function setHistoryOpen(open, { focus = false } = {}) {
    if (small.matches) {
      document.body.classList.toggle("history-open", open);
      historyBackdrop.hidden = !open;
    } else {
      document.body.classList.toggle("history-collapsed", !open);
      try { localStorage.setItem(COLLAPSED_KEY, open ? "0" : "1"); } catch (_) { /* storage blocked */ }
    }
    historyOpenBtn.setAttribute("aria-expanded", String(open));
    if (focus) (open ? $("#history-new") : historyOpenBtn).focus();
  }
  // after choosing a conversation on a small screen, back to the chat
  function closeHistory() { if (small.matches && isOpen()) setHistoryOpen(false); }

  try { document.body.classList.toggle("history-collapsed", localStorage.getItem(COLLAPSED_KEY) === "1"); } catch (_) { /* storage blocked */ }
  historyOpenBtn.setAttribute("aria-expanded", String(isOpen()));
  small.addEventListener("change", () => {
    document.body.classList.remove("history-open");
    historyBackdrop.hidden = true;
    historyOpenBtn.setAttribute("aria-expanded", String(isOpen()));
  });

  historyOpenBtn.addEventListener("click", () => setHistoryOpen(true, { focus: true }));
  $("#history-close").addEventListener("click", () => setHistoryOpen(false, { focus: true }));
  historyBackdrop.addEventListener("click", () => setHistoryOpen(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeHistory(); });
  $("#history-new").addEventListener("click", newProject);

  start();
})();
