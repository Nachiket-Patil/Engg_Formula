(function () {
  "use strict";

  const STORAGE_KEY = "formulaMastery.subjectCodes";

  const $ = (id) => document.getElementById(id);
  const el = {
    homeScreen: $("homeScreen"),
    homeError: $("homeError"),
    subjectSelectRow: $("subjectSelectRow"),
    addSubjectInput: $("addSubjectInput"),
    addSubjectBtn: $("addSubjectBtn"),
    startBtn: $("startBtn"),
    sessionScreen: $("sessionScreen"),
    sessionExit: $("sessionExit"),
    sessionProgress: $("sessionProgress"),
    sessionModeTag: $("sessionModeTag"),
    cardStage: $("cardStage"),
    actionBar: $("actionBar"),
    summaryScreen: $("summaryScreen"),
    summaryCount: $("summaryCount"),
    summaryRepeat: $("summaryRepeat"),
    summaryHome: $("summaryHome"),
    summaryAgain: $("summaryAgain"),
  };

  // ---------------------------------------------------------------------
  // HOME STATE
  // ---------------------------------------------------------------------
  let savedCodes = [];
  let subjectCache = {}; // code -> { code, name, cards, cardsById } | 'error'
  let selectedCode = null;
  let selectedMode = "sequential";

  function loadSavedCodes() {
    try {
      savedCodes = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch (e) {
      savedCodes = [];
    }
  }
  function persistSavedCodes() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedCodes));
    } catch (e) {
      // localStorage unavailable (e.g. opened as a local file instead of
      // hosted) — the subject still works for this session, it just won't
      // be remembered next time.
    }
  }

  async function fetchSubject(code) {
    if (subjectCache[code] && subjectCache[code] !== "error") return subjectCache[code];
    try {
      const res = await fetch(`data/${code}/${code}.json`, { cache: "no-cache" });
      if (!res.ok) throw new Error("not found");
      const data = await res.json();
      const cardsById = {};
      (data.cards || []).forEach((c) => (cardsById[c.id] = c));
      const subject = { code: data.code || code, name: data.name || "", cards: data.cards || [], cardsById };
      subjectCache[code] = subject;
      return subject;
    } catch (e) {
      subjectCache[code] = "error";
      return null;
    }
  }

  async function renderSubjectList() {
    if (!savedCodes.length) {
      el.subjectSelectRow.innerHTML = '<p class="empty-note">No subjects added yet on this phone — add one below.</p>';
      updateStartButton();
      return;
    }
    el.subjectSelectRow.innerHTML = savedCodes.map((c) => `<div class="subject-row-loading" data-code="${c}">Loading ${c}&hellip;</div>`).join("");

    for (const code of savedCodes) {
      const subject = await fetchSubject(code);
      const rowEl = el.subjectSelectRow.querySelector(`[data-code="${CSS.escape(code)}"]`);
      if (!rowEl) continue;
      if (!subject) {
        rowEl.outerHTML = `
          <div class="subject-btn" style="opacity:.55;">
            <span>${code} — not found</span>
            <button type="button" class="remove-subject" data-code="${code}" style="background:none;border:none;color:var(--rust);font-size:18px;">&times;</button>
          </div>`;
      } else {
        const btn = document.createElement("div");
        btn.className = "subject-btn" + (selectedCode === code ? " selected" : "");
        btn.dataset.code = code;
        btn.innerHTML = `<span>${CardRender.escapeHtml(subject.name || subject.code)} <span class="sb-count">${subject.cards.length} cards</span></span>
          <button type="button" class="remove-subject" data-code="${code}" style="background:none;border:none;color:var(--ink-faint);font-size:18px;">&times;</button>`;
        rowEl.replaceWith(btn);
      }
    }

    el.subjectSelectRow.querySelectorAll(".subject-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        if (e.target.closest(".remove-subject")) return;
        selectedCode = btn.dataset.code;
        renderSubjectList();
      });
    });
    el.subjectSelectRow.querySelectorAll(".remove-subject").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const code = btn.dataset.code;
        savedCodes = savedCodes.filter((c) => c !== code);
        if (selectedCode === code) selectedCode = null;
        persistSavedCodes();
        renderSubjectList();
      });
    });
    updateStartButton();
  }

  function updateStartButton() {
    const ready = selectedCode && subjectCache[selectedCode] && subjectCache[selectedCode] !== "error";
    el.startBtn.disabled = !ready;
    el.startBtn.textContent = ready ? `Start ${selectedMode === "random" ? "random" : "sequential"} revision` : "Select a subject to start";
  }

  el.addSubjectBtn.addEventListener("click", () => {
    const code = el.addSubjectInput.value.trim().toUpperCase();
    if (!code) return;
    if (!savedCodes.includes(code)) {
      savedCodes.push(code);
      persistSavedCodes();
    }
    selectedCode = code;
    el.addSubjectInput.value = "";
    renderSubjectList();
  });
  el.addSubjectInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") el.addSubjectBtn.click();
  });

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      selectedMode = btn.dataset.mode;
      updateStartButton();
    });
  });

  // ---------------------------------------------------------------------
  // SESSION STATE
  // ---------------------------------------------------------------------
  let session = null;

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function startSession() {
    const subject = subjectCache[selectedCode];
    if (!subject || !subject.cards.length) {
      el.homeError.innerHTML = '<div class="home-error">This subject has no cards yet.</div>';
      return;
    }
    let ids = subject.cards.map((c) => c.id);
    if (selectedMode === "random") ids = shuffle(ids);

    session = {
      subject,
      queue: ids,
      pos: 0,
      mode: "full", // 'full' | 'recall'
      missedKeys: null,
      reviewedCount: 0,
      repeatedIds: new Set(),
      detourStack: [], // [{returnPos, returnMode, returnMissed}]
      detourCard: null,
    };

    el.homeScreen.style.display = "none";
    el.summaryScreen.style.display = "none";
    el.sessionScreen.style.display = "flex";
    renderSession();
  }

  function currentCard() {
    return session.detourCard || session.subject.cardsById[session.queue[session.pos]];
  }

  function endSession() {
    el.sessionScreen.style.display = "none";
    el.homeScreen.style.display = "flex";
    session = null;
  }

  function showSummary() {
    el.sessionScreen.style.display = "none";
    el.summaryScreen.style.display = "flex";
    el.summaryCount.textContent = session.reviewedCount;
    el.summaryRepeat.textContent = session.repeatedIds.size
      ? `${session.repeatedIds.size} card${session.repeatedIds.size === 1 ? "" : "s"} needed repetition`
      : "Every card was recalled fully on the first pass";
  }

  el.sessionExit.addEventListener("click", () => {
    if (confirm("End this revision session?")) endSession();
  });
  el.summaryHome.addEventListener("click", endSession);
  el.summaryAgain.addEventListener("click", () => {
    el.summaryScreen.style.display = "none";
    el.homeScreen.style.display = "flex";
    startSession();
  });

  // ---------------------------------------------------------------------
  // RENDER
  // ---------------------------------------------------------------------
  function renderSession() {
    const card = currentCard();
    el.sessionProgress.textContent = session.detourCard
      ? "sister card"
      : `${session.pos + 1} / ${session.queue.length}`;
    el.sessionModeTag.textContent = session.detourCard ? "" : selectedMode;

    let html = "";

    if (session.detourCard) {
      html += `<div class="detour-banner"><span>Sister card &mdash; ${CardRender.escapeHtml(card.topic)}</span><button type="button" id="detourBack">&larr; Back</button></div>`;
      html += CardRender.renderFull(card, { subjectCode: session.subject.code });
      el.cardStage.innerHTML = html;
      $("detourBack") && $("detourBack").addEventListener("click", detourBack);
      el.actionBar.innerHTML = "";
      bindSisterChips();
      return;
    }

    if (session.mode === "full") {
      if (session.missedKeys && session.missedKeys.length) {
        const labels = CardRender.recallComponents(card)
          .filter((c) => session.missedKeys.includes(c.key))
          .map((c) => c.label);
        html += `<div class="missed-banner">Review this carefully: ${labels.map(CardRender.escapeHtml).join(", ")}</div>`;
      }
      html += CardRender.renderFull(card, { subjectCode: session.subject.code });
      el.cardStage.innerHTML = html;
      if (session.missedKeys) {
        session.missedKeys.forEach((key) => {
          const sec = el.cardStage.querySelector(`[data-component="${key}"]`);
          if (sec) sec.classList.add("missed");
        });
      }
      el.actionBar.innerHTML = `<button type="button" class="action-primary" id="btnUnderstand">I understand</button>`;
      $("btnUnderstand").addEventListener("click", () => {
        session.mode = "recall";
        session.missedKeys = null;
        renderSession();
      });
    } else {
      html += CardRender.renderRecall(card, { subjectCode: session.subject.code });
      el.cardStage.innerHTML = html;
      el.actionBar.innerHTML = `<button type="button" class="action-primary" id="btnContinue">Continue</button>`;
      $("btnContinue").addEventListener("click", evaluateRecall);
    }

    bindSisterChips();
    window.scrollTo({ top: 0 });
  }

  function bindSisterChips() {
    el.cardStage.querySelectorAll(".sister-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const sid = chip.dataset.sisterId;
        const target = session.subject.cardsById[sid];
        if (!target) return;
        session.detourStack.push({ fromDetourCard: session.detourCard });
        session.detourCard = target;
        renderSession();
      });
    });
  }

  function detourBack() {
    session.detourStack.pop();
    session.detourCard = session.detourStack.length ? session.detourStack[session.detourStack.length - 1].fromDetourCard : null;
    renderSession();
  }

  function evaluateRecall() {
    const card = currentCard();
    const required = CardRender.recallComponents(card).map((c) => c.key);
    const checked = Array.from(el.cardStage.querySelectorAll('[data-check]'))
      .filter((box) => box.checked)
      .map((box) => box.dataset.check);
    const missed = required.filter((k) => !checked.includes(k));

    if (missed.length === 0) {
      session.reviewedCount++;
      advanceQueue();
    } else {
      session.repeatedIds.add(card.id);
      session.mode = "full";
      session.missedKeys = missed;
      renderSession();
    }
  }

  function advanceQueue() {
    session.pos++;
    session.mode = "full";
    session.missedKeys = null;
    if (session.pos >= session.queue.length) {
      showSummary();
    } else {
      renderSession();
    }
  }

  // ---------------------------------------------------------------------
  // INIT
  // ---------------------------------------------------------------------
  el.startBtn.addEventListener("click", startSession);

  loadSavedCodes();
  renderSubjectList();
})();
