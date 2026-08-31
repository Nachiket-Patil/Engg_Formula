(function () {
  "use strict";

  // ---------------------------------------------------------------------
  // STATE
  // ---------------------------------------------------------------------
  const state = {
    subject: null,        // { code, name }
    cards: [],             // all cards in this subject
    editingId: null,       // id of card currently loaded into the form, or null = new card
    draftSisters: new Set(),
    pendingImageFile: null,
    pendingImageUrl: null,
    pendingImageExistingName: null, // filename already stored on the card being edited
  };

  // ---------------------------------------------------------------------
  // DOM REFS
  // ---------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);

  const el = {
    jsonDropzone: $("jsonDropzone"),
    jsonFileInput: $("jsonFileInput"),
    newSubjectForm: $("newSubjectForm"),
    newSubjectCode: $("newSubjectCode"),
    newSubjectName: $("newSubjectName"),
    btnCreateSubject: $("btnCreateSubject"),
    subjectLoadedBar: $("subjectLoadedBar"),
    subjectLoadedTag: $("subjectLoadedTag"),
    btnSwitchSubject: $("btnSwitchSubject"),
    cardEditorArea: $("cardEditorArea"),
    cardList: $("cardList"),
    btnNewCard: $("btnNewCard"),
    topicInput: $("topicInput"),
    aboutInput: $("aboutInput"),
    imageDropzone: $("imageDropzone"),
    imageDropzoneContent: $("imageDropzoneContent"),
    imageFileInput: $("imageFileInput"),
    filenameHint: $("filenameHint"),
    formulaInput: $("formulaInput"),
    toolbarMount: $("toolbarMount"),
    termsList: $("termsList"),
    btnAddTerm: $("btnAddTerm"),
    assumptionsList: $("assumptionsList"),
    btnAddAssumption: $("btnAddAssumption"),
    whereList: $("whereList"),
    btnAddWhere: $("btnAddWhere"),
    sisterPicker: $("sisterPicker"),
    btnSaveNext: $("btnSaveNext"),
    btnSaveStay: $("btnSaveStay"),
    btnDeleteCard: $("btnDeleteCard"),
    btnExport: $("btnExport"),
    previewScreen: $("previewScreen"),
    toast: $("toast"),
    tbSubjectCode: $("tbSubjectCode"),
    tbCardCount: $("tbCardCount"),
    tbCurrentId: $("tbCurrentId"),
  };

  let refreshFormulaPreview = null;

  // ---------------------------------------------------------------------
  // UTIL
  // ---------------------------------------------------------------------
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.toast.classList.remove("show"), 2200);
  }

  function topicAbbr(topic) {
    const letters = (topic || "").replace(/[^a-zA-Z]/g, "").toUpperCase();
    if (!letters) return "GEN";
    return (letters + "XXX").slice(0, 3);
  }

  function generateId(topic) {
    const abbr = topicAbbr(topic);
    const prefix = `${state.subject.code}-${abbr}-`;
    let max = 0;
    state.cards.forEach((c) => {
      if (c.id && c.id.startsWith(prefix)) {
        const n = parseInt(c.id.slice(prefix.length), 10);
        if (!isNaN(n) && n > max) max = n;
      }
    });
    return `${prefix}${String(max + 1).padStart(3, "0")}`;
  }

  function extForFile(file) {
    if (file.type === "image/png") return "png";
    if (file.type === "image/jpeg") return "jpg";
    if (file.type === "image/webp") return "webp";
    const parts = file.name.split(".");
    return parts.length > 1 ? parts.pop().toLowerCase() : "png";
  }

  // ---------------------------------------------------------------------
  // SUBJECT LOAD / CREATE
  // ---------------------------------------------------------------------
  function loadSubject(data) {
    if (!data || !data.code || !Array.isArray(data.cards)) {
      alert("That doesn't look like a valid subject JSON file (expected { code, name, cards[] }).");
      return;
    }
    state.subject = { code: data.code, name: data.name || "" };
    state.cards = data.cards;
    afterSubjectReady(`Loaded ${data.code}.json — ${data.cards.length} card(s)`);
  }

  function createSubject() {
    const code = el.newSubjectCode.value.trim().toUpperCase();
    const name = el.newSubjectName.value.trim();
    if (!code) {
      alert("Enter a short code for the subject, e.g. SOM.");
      return;
    }
    state.subject = { code, name };
    state.cards = [];
    afterSubjectReady(`Started new subject ${code}`);
  }

  function afterSubjectReady(message) {
    el.newSubjectForm.style.display = "none";
    el.jsonDropzone.style.display = "none";
    el.subjectLoadedBar.style.display = "block";
    el.subjectLoadedTag.textContent = `${state.subject.code}${state.subject.name ? " — " + state.subject.name : ""}`;
    el.cardEditorArea.style.display = "block";
    el.tbSubjectCode.textContent = state.subject.code;
    clearForm();
    renderCardList();
    renderSisterPicker();
    toast(message);
  }

  el.btnCreateSubject.addEventListener("click", createSubject);

  el.btnSwitchSubject.addEventListener("click", () => {
    if (!confirm("Switch subject? Any unsaved changes to the current card will be lost.")) return;
    state.subject = null;
    state.cards = [];
    state.editingId = null;
    el.newSubjectForm.style.display = "block";
    el.jsonDropzone.style.display = "block";
    el.subjectLoadedBar.style.display = "none";
    el.cardEditorArea.style.display = "none";
    el.tbSubjectCode.textContent = "—";
    el.tbCardCount.textContent = "0";
    el.tbCurrentId.textContent = "new card";
  });

  // drag & drop / click for subject JSON
  ["dragover", "dragleave", "drop"].forEach((evt) => {
    el.jsonDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      if (evt === "dragover") el.jsonDropzone.classList.add("dragover");
      else el.jsonDropzone.classList.remove("dragover");
    });
  });
  el.jsonDropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer.files[0];
    if (file) readJsonFile(file);
  });
  el.jsonDropzone.addEventListener("click", () => el.jsonFileInput.click());
  el.jsonFileInput.addEventListener("change", (e) => {
    if (e.target.files[0]) readJsonFile(e.target.files[0]);
  });

  function readJsonFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        loadSubject(data);
      } catch (err) {
        alert("Couldn't read that file as JSON: " + err.message);
      }
    };
    reader.readAsText(file);
  }

  // ---------------------------------------------------------------------
  // DYNAMIC LIST ROWS (terms / assumptions / where-applied)
  // ---------------------------------------------------------------------
  function addTermRow(symbol, meaning) {
    const row = document.createElement("div");
    row.className = "dyn-row";
    row.innerHTML = `
      <input type="text" class="term-symbol-input" placeholder="\\tau" value="${CardRender.escapeHtml(symbol || "")}">
      <input type="text" class="term-meaning-input" placeholder="Shear stress" value="${CardRender.escapeHtml(meaning || "")}">
      <button type="button" class="row-remove" title="Remove">&times;</button>
    `;
    row.querySelector(".row-remove").addEventListener("click", () => { row.remove(); updatePreview(); });
    row.querySelectorAll("input").forEach((i) => i.addEventListener("input", updatePreview));
    el.termsList.appendChild(row);
    return row;
  }

  function addSimpleRow(container, placeholder, value) {
    const row = document.createElement("div");
    row.className = "dyn-row";
    row.innerHTML = `
      <input type="text" placeholder="${placeholder}" value="${CardRender.escapeHtml(value || "")}">
      <button type="button" class="row-remove" title="Remove">&times;</button>
    `;
    row.querySelector(".row-remove").addEventListener("click", () => { row.remove(); updatePreview(); });
    row.querySelector("input").addEventListener("input", updatePreview);
    container.appendChild(row);
    return row;
  }

  el.btnAddTerm.addEventListener("click", () => addTermRow());
  el.btnAddAssumption.addEventListener("click", () => addSimpleRow(el.assumptionsList, "Member is prismatic"));
  el.btnAddWhere.addEventListener("click", () => addSimpleRow(el.whereList, "Use when geometry and load are both known"));

  function readTerms() {
    return Array.from(el.termsList.querySelectorAll(".dyn-row")).map((row) => ({
      symbol: row.querySelector(".term-symbol-input").value.trim(),
      meaning: row.querySelector(".term-meaning-input").value.trim(),
    })).filter((t) => t.symbol || t.meaning);
  }

  function readSimpleList(container) {
    return Array.from(container.querySelectorAll(".dyn-row input")).map((i) => i.value.trim()).filter(Boolean);
  }

  // ---------------------------------------------------------------------
  // DIAGRAM DROPZONE
  // ---------------------------------------------------------------------
  function handleImageFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    state.pendingImageFile = file;
    if (state.pendingImageUrl) URL.revokeObjectURL(state.pendingImageUrl);
    state.pendingImageUrl = URL.createObjectURL(file);
    renderImagePreview();
    updatePreview();
  }

  function renderImagePreview() {
    const idPreview = state.editingId || generateId(el.topicInput.value);
    if (state.pendingImageUrl) {
      const suggested = `${idPreview}.${extForFile(state.pendingImageFile)}`;
      el.imageDropzoneContent.innerHTML = `<img src="${state.pendingImageUrl}" alt="diagram preview">Chosen — click to replace`;
      el.filenameHint.innerHTML = `Save this file on your laptop as: <span class="filename-tag">data/${state.subject.code}/diagrams/${suggested}</span>`;
      state._suggestedFilename = suggested;
    } else if (state.pendingImageExistingName) {
      el.imageDropzoneContent.textContent = `Diagram on file: ${state.pendingImageExistingName} (drop image again to preview it here)`;
      el.filenameHint.innerHTML = `Expected at: <span class="filename-tag">data/${state.subject.code}/diagrams/${state.pendingImageExistingName}</span>`;
    } else {
      el.imageDropzoneContent.textContent = "Drag a 700×700 PNG here, or click to choose one";
      el.filenameHint.textContent = "";
    }
  }

  ["dragover", "dragleave", "drop"].forEach((evt) => {
    el.imageDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      if (evt === "dragover") el.imageDropzone.classList.add("dragover");
      else el.imageDropzone.classList.remove("dragover");
    });
  });
  el.imageDropzone.addEventListener("drop", (e) => handleImageFile(e.dataTransfer.files[0]));
  el.imageDropzone.addEventListener("click", () => el.imageFileInput.click());
  el.imageFileInput.addEventListener("change", (e) => handleImageFile(e.target.files[0]));

  // ---------------------------------------------------------------------
  // SISTER PICKER
  // ---------------------------------------------------------------------
  function renderSisterPicker() {
    const others = state.cards.filter((c) => c.id !== state.editingId);
    if (!others.length) {
      el.sisterPicker.innerHTML = '<p class="empty-note">No other cards yet.</p>';
      return;
    }
    el.sisterPicker.innerHTML = "";
    others.forEach((c) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "sister-option" + (state.draftSisters.has(c.id) ? " selected" : "");
      chip.textContent = `${c.topic} (${c.id})`;
      chip.addEventListener("click", () => {
        if (state.draftSisters.has(c.id)) state.draftSisters.delete(c.id);
        else state.draftSisters.add(c.id);
        renderSisterPicker();
        updatePreview();
      });
      el.sisterPicker.appendChild(chip);
    });
  }

  // ---------------------------------------------------------------------
  // CARD LIST
  // ---------------------------------------------------------------------
  function renderCardList() {
    el.tbCardCount.textContent = state.cards.length;
    if (!state.cards.length) {
      el.cardList.innerHTML = '<p class="empty-note">No cards yet — fill the form below and save the first one.</p>';
      return;
    }
    el.cardList.innerHTML = "";
    state.cards.forEach((c) => {
      const row = document.createElement("div");
      row.className = "card-list-item" + (c.id === state.editingId ? " active" : "");
      row.innerHTML = `
        <span class="cli-id">${CardRender.escapeHtml(c.id)}</span>
        <span class="cli-topic">${CardRender.escapeHtml(c.topic)}</span>
        <button type="button" title="Edit">Edit</button>
      `;
      row.querySelector("button").addEventListener("click", () => loadCardIntoForm(c.id));
      el.cardList.appendChild(row);
    });
  }

  // ---------------------------------------------------------------------
  // FORM <-> CARD
  // ---------------------------------------------------------------------
  function clearForm() {
    state.editingId = null;
    state.draftSisters = new Set();
    state.pendingImageFile = null;
    if (state.pendingImageUrl) URL.revokeObjectURL(state.pendingImageUrl);
    state.pendingImageUrl = null;
    state.pendingImageExistingName = null;

    el.topicInput.value = "";
    el.aboutInput.value = "";
    el.formulaInput.value = "";
    el.termsList.innerHTML = "";
    el.assumptionsList.innerHTML = "";
    el.whereList.innerHTML = "";
    addTermRow();
    addSimpleRow(el.assumptionsList, "Member is prismatic");
    addSimpleRow(el.whereList, "Use when geometry and load are both known");

    el.btnDeleteCard.style.display = "none";
    el.tbCurrentId.textContent = "new card";
    renderImagePreview();
    renderSisterPicker();
    renderCardList();
    if (refreshFormulaPreview) refreshFormulaPreview();
    updatePreview();
  }

  function loadCardIntoForm(id) {
    const card = state.cards.find((c) => c.id === id);
    if (!card) return;
    state.editingId = id;
    state.draftSisters = new Set(card.sisters || []);
    state.pendingImageFile = null;
    if (state.pendingImageUrl) URL.revokeObjectURL(state.pendingImageUrl);
    state.pendingImageUrl = null;
    state.pendingImageExistingName = card.diagram || null;

    el.topicInput.value = card.topic || "";
    el.aboutInput.value = card.about || "";
    el.formulaInput.value = card.formula || "";

    el.termsList.innerHTML = "";
    (card.terms && card.terms.length ? card.terms : [{ symbol: "", meaning: "" }]).forEach((t) => addTermRow(t.symbol, t.meaning));

    el.assumptionsList.innerHTML = "";
    (card.assumptions && card.assumptions.length ? card.assumptions : [""]).forEach((a) => addSimpleRow(el.assumptionsList, "Member is prismatic", a));

    el.whereList.innerHTML = "";
    (card.whereApplied && card.whereApplied.length ? card.whereApplied : [""]).forEach((w) => addSimpleRow(el.whereList, "Use when geometry and load are both known", w));

    el.btnDeleteCard.style.display = "inline-block";
    el.tbCurrentId.textContent = id;
    renderImagePreview();
    renderSisterPicker();
    renderCardList();
    if (refreshFormulaPreview) refreshFormulaPreview();
    updatePreview();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function collectDraft() {
    return {
      topic: el.topicInput.value.trim(),
      about: el.aboutInput.value.trim(),
      formula: el.formulaInput.value.trim(),
      diagram: state.pendingImageFile
        ? state._suggestedFilename
        : state.pendingImageExistingName || null,
      terms: readTerms(),
      assumptions: readSimpleList(el.assumptionsList),
      whereApplied: readSimpleList(el.whereList),
      sisters: Array.from(state.draftSisters),
    };
  }

  function updatePreview() {
    if (!state.subject) return;
    const draft = collectDraft();
    const imageSrc = state.pendingImageUrl || null;
    try {
      el.previewScreen.innerHTML = CardRender.renderFull(draft, {
        subjectCode: state.subject.code,
        imageSrc: imageSrc,
      });
    } catch (e) {
      el.previewScreen.innerHTML = `<p style="color:#b8571e;font-size:13px;">Preview error: ${CardRender.escapeHtml(e.message)}</p>`;
    }
  }

  // live-update preview as the user types in the simple fields
  ["input"].forEach((evt) => {
    [el.topicInput, el.aboutInput, el.formulaInput].forEach((i) => i.addEventListener(evt, () => {
      renderImagePreview(); // id preview may change as topic changes
      updatePreview();
    }));
  });

  // ---------------------------------------------------------------------
  // SAVE / DELETE / EXPORT
  // ---------------------------------------------------------------------
  function syncSisterLinks(cardId, newSisterIds) {
    const newSet = new Set(newSisterIds);
    state.cards.forEach((c) => {
      if (c.id === cardId) return;
      const has = (c.sisters || []).includes(cardId);
      const should = newSet.has(c.id);
      if (should && !has) {
        c.sisters = c.sisters || [];
        c.sisters.push(cardId);
      } else if (!should && has) {
        c.sisters = c.sisters.filter((sid) => sid !== cardId);
      }
    });
  }

  function validateDraft(draft) {
    const missing = [];
    if (!draft.topic) missing.push("Topic");
    if (!draft.about) missing.push("What is this formula about");
    if (!draft.formula) missing.push("Formula");
    if (missing.length) {
      alert("Please fill in required fields before saving:\n\n" + missing.join("\n"));
      return false;
    }
    return true;
  }

  function saveCard(thenNew) {
    if (!state.subject) return;
    const draft = collectDraft();
    if (!validateDraft(draft)) return;

    const id = state.editingId || generateId(draft.topic);
    const card = Object.assign({ id }, draft, { subject: state.subject.code });

    const existingIdx = state.cards.findIndex((c) => c.id === id);
    if (existingIdx >= 0) state.cards[existingIdx] = card;
    else state.cards.push(card);

    syncSisterLinks(id, card.sisters);

    toast(existingIdx >= 0 ? `Saved ${id}` : `Created ${id}`);
    renderCardList();

    if (thenNew) {
      clearForm();
    } else {
      loadCardIntoForm(id);
    }
  }

  function deleteCard() {
    if (!state.editingId) return;
    if (!confirm(`Delete card ${state.editingId}? This can't be undone (remember to also delete the diagram file yourself).`)) return;
    const id = state.editingId;
    state.cards = state.cards.filter((c) => c.id !== id);
    state.cards.forEach((c) => {
      if (c.sisters) c.sisters = c.sisters.filter((sid) => sid !== id);
    });
    toast(`Deleted ${id}`);
    clearForm();
  }

  function exportJson() {
    if (!state.subject) return;
    const payload = {
      code: state.subject.code,
      name: state.subject.name || "",
      cards: state.cards,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.subject.code}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast(`Downloaded ${state.subject.code}.json`);
  }

  el.btnNewCard.addEventListener("click", () => {
    if (state.editingId || el.topicInput.value.trim()) {
      if (!confirm("Discard the current card and start a new one? (Save it first if you want to keep it.)")) return;
    }
    clearForm();
  });
  el.btnSaveNext.addEventListener("click", () => saveCard(true));
  el.btnSaveStay.addEventListener("click", () => saveCard(false));
  el.btnDeleteCard.addEventListener("click", deleteCard);
  el.btnExport.addEventListener("click", exportJson);

  // ---------------------------------------------------------------------
  // INIT
  // ---------------------------------------------------------------------
  refreshFormulaPreview = FormulaToolbar.create(el.toolbarMount, el.formulaInput);
  addTermRow();
  addSimpleRow(el.assumptionsList, "Member is prismatic");
  addSimpleRow(el.whereList, "Use when geometry and load are both known");

  window.addEventListener("beforeunload", (e) => {
    if (state.subject && (state.cards.length || el.topicInput.value.trim())) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
})();
