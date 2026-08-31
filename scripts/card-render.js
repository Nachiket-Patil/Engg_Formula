/**
 * card-render.js
 * ---------------
 * Single source of truth for turning a Formula Card data object into HTML.
 * Used by BOTH builder.html (live phone-preview panel) and viewer.html
 * (actual revision screens), so the two can never visually drift apart.
 *
 * CARD SCHEMA
 * {
 *   id: "SOM-TOR-001",          // stable, auto-generated, never reused
 *   topic: "Torsion",
 *   about: "Relates shear stress to torque in a circular shaft.",
 *   diagram: "SOM-TOR-001.png", // filename only; resolved relative to
 *                                // data/<SUBJECT_CODE>/diagrams/ at view time
 *   formula: "\\tau = \\dfrac{Tr}{J}",   // LaTeX source
 *   terms: [ { symbol: "\\tau", meaning: "Shear stress" }, ... ],
 *   assumptions: [ "Member is prismatic", ... ],
 *   whereApplied: [ "Use when geometry and torque are both known", ... ],
 *   sisters: [ "SOM-BEN-004" ]  // array of other card IDs, auto-bidirectional
 * }
 *
 * SUBJECT FILE SCHEMA (one JSON file per subject)
 * {
 *   code: "SOM",
 *   name: "Strength of Materials",
 *   cards: [ <card>, <card>, ... ]
 * }
 */

const CardRender = (function () {

  // ---- helpers -----------------------------------------------------------

  function escapeHtml(str) {
    if (str == null) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Renders a LaTeX string to HTML via KaTeX. Falls back to escaped plain
  // text if KaTeX isn't loaded yet or the LaTeX fails to parse, so a typo
  // never breaks the whole card.
  function math(latexSrc, displayMode) {
    const src = (latexSrc || "").trim();
    if (!src) return "";
    if (typeof katex === "undefined") return escapeHtml(src);
    try {
      return katex.renderToString(src, {
        throwOnError: false,
        displayMode: !!displayMode,
      });
    } catch (e) {
      return `<span class="math-error" title="${escapeHtml(e.message)}">${escapeHtml(src)}</span>`;
    }
  }

  function listItems(arr) {
    if (!arr || !arr.length) return "";
    return arr.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  }

  function termRows(terms) {
    if (!terms || !terms.length) return "";
    return terms
      .map(
        (t) => `
        <div class="term-row">
          <span class="term-symbol">${math(t.symbol, false)}</span>
          <span class="term-arrow">&rarr;</span>
          <span class="term-meaning">${escapeHtml(t.meaning)}</span>
        </div>`
      )
      .join("");
  }

  function diagramSrc(card, subjectCode, overrideSrc) {
    if (overrideSrc) return overrideSrc; // e.g. blob: URL during Builder editing
    if (!card.diagram) return null;
    return `data/${subjectCode}/diagrams/${card.diagram}`;
  }

  // ---- FULL (complete) card ------------------------------------------------

  function renderFull(card, opts) {
    opts = opts || {};
    const subjectCode = opts.subjectCode || card.subject || "";
    const img = diagramSrc(card, subjectCode, opts.imageSrc);
    const sisters = card.sisters || [];

    return `
      <div class="fcard">
        <div class="fcard-meta">
          <span class="badge badge-subject">${escapeHtml(subjectCode)}</span>
          <span class="badge badge-topic">${escapeHtml(card.topic || "")}</span>
        </div>

        <section class="fcard-section" data-component="about">
          <h4 class="fcard-label">What is this about?</h4>
          <p class="fcard-about">${escapeHtml(card.about || "")}</p>
        </section>

        ${
          img
            ? `<section class="fcard-section" data-component="diagram">
                <h4 class="fcard-label">Diagram</h4>
                <img class="fcard-diagram" src="${img}" alt="Diagram for ${escapeHtml(card.topic || "")}">
              </section>`
            : ""
        }

        <section class="fcard-section" data-component="formula">
          <h4 class="fcard-label">Formula</h4>
          <div class="fcard-formula">${math(card.formula, true)}</div>
        </section>

        ${
          card.terms && card.terms.length
            ? `<section class="fcard-section" data-component="terms">
                <h4 class="fcard-label">Terms</h4>
                <div class="term-list">${termRows(card.terms)}</div>
              </section>`
            : ""
        }

        ${
          card.assumptions && card.assumptions.length
            ? `<section class="fcard-section assumptions-block" data-component="assumptions">
                <h4 class="fcard-label">Key assumptions</h4>
                <ul class="fcard-list">${listItems(card.assumptions)}</ul>
              </section>`
            : ""
        }

        ${
          card.whereApplied && card.whereApplied.length
            ? `<section class="fcard-section" data-component="whereApplied">
                <h4 class="fcard-label">Where / when applied</h4>
                <ul class="fcard-list">${listItems(card.whereApplied)}</ul>
              </section>`
            : ""
        }

        ${
          sisters.length
            ? `<section class="fcard-section" data-component="sisters">
                <h4 class="fcard-label">Sister / alternative</h4>
                <div class="sister-list" data-role="sister-list">
                  ${sisters
                    .map(
                      (sid) =>
                        `<button type="button" class="sister-chip" data-sister-id="${escapeHtml(sid)}">&rarr; ${escapeHtml(sid)}</button>`
                    )
                    .join("")}
                </div>
              </section>`
            : ""
        }
      </div>
    `;
  }

  // ---- RECALL (blanked) card -----------------------------------------------
  // required components mirror what actually exists on the card: a card with
  // no sister formula does not get a sister checkbox.

  function recallComponents(card) {
    const comps = [
      { key: "about", label: "What it's about" },
      { key: "formula", label: "Formula" },
    ];
    if (card.diagram) comps.push({ key: "diagram", label: "Diagram / concept" });
    if (card.terms && card.terms.length) comps.push({ key: "terms", label: "Terms" });
    if (card.assumptions && card.assumptions.length)
      comps.push({ key: "assumptions", label: "Key assumptions" });
    if (card.whereApplied && card.whereApplied.length)
      comps.push({ key: "whereApplied", label: "Where / when applied" });
    if (card.sisters && card.sisters.length)
      comps.push({ key: "sisters", label: "Sister / alternative method" });
    return comps;
  }

  function renderRecall(card, opts) {
    opts = opts || {};
    const subjectCode = opts.subjectCode || card.subject || "";
    const comps = recallComponents(card);

    const blankSection = (key, label, extra) => `
      <section class="fcard-section recall-blank" data-component="${key}">
        <h4 class="fcard-label">${label}</h4>
        <div class="blank-box">${extra || "Recall this from memory"}</div>
      </section>`;

    let html = `<div class="fcard fcard-recall">
      <div class="fcard-meta">
        <span class="badge badge-subject">${escapeHtml(subjectCode)}</span>
        <span class="badge badge-topic">${escapeHtml(card.topic || "")}</span>
      </div>`;

    comps.forEach((c) => {
      html += blankSection(c.key, c.label);
    });

    html += `
      <section class="fcard-section recall-checklist">
        <h4 class="fcard-label">Self-assessment</h4>
        <p class="recall-note">Nobody but you can check this — mark only what you genuinely recalled.</p>
        <div class="checklist" data-role="checklist">
          ${comps
            .map(
              (c) => `
            <label class="check-row">
              <input type="checkbox" data-check="${c.key}">
              <span>I remembered: ${c.label}</span>
            </label>`
            )
            .join("")}
        </div>
      </section>
    </div>`;

    return html;
  }

  return {
    escapeHtml,
    math,
    renderFull,
    renderRecall,
    recallComponents,
    diagramSrc,
  };
})();

if (typeof module !== "undefined") module.exports = CardRender;
