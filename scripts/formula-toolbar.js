/**
 * formula-toolbar.js
 * -------------------
 * Attaches a row of math-symbol buttons above a <textarea> holding a LaTeX
 * formula. Clicking a button inserts a snippet at the cursor; if the
 * snippet has an editable placeholder (e.g. the numerator of a fraction),
 * that placeholder is auto-selected so typing immediately replaces it —
 * the user never needs to know LaTeX syntax by heart.
 */

const FormulaToolbar = (function () {

  // Each item: label shown on the button, and a template with the editable
  // part wrapped in double-pipes ||like this|| so we can find + select it.
  const STRUCTURE_ITEMS = [
    { label: "a⁄b", title: "Fraction", template: "\\dfrac{||num||}{den}" },
    { label: "xⁿ", title: "Power / exponent", template: "^{||n||}" },
    { label: "xₙ", title: "Subscript", template: "_{||n||}" },
    { label: "√x", title: "Square root", template: "\\sqrt{||x||}" },
    { label: "∫", title: "Integral with limits", template: "\\int_{||a||}^{b} \\, dx" },
    { label: "Σ", title: "Summation with limits", template: "\\sum_{||i=1||}^{n}" },
    { label: "∂", title: "Partial derivative", template: "\\partial ||x||" },
    { label: "d/dx", title: "Derivative", template: "\\dfrac{d||y||}{dx}" },
  ];

  const SYMBOL_ITEMS = [
    { label: "τ", template: "\\tau" },
    { label: "σ", template: "\\sigma" },
    { label: "θ", template: "\\theta" },
    { label: "φ", template: "\\phi" },
    { label: "ω", template: "\\omega" },
    { label: "μ", template: "\\mu" },
    { label: "ρ", template: "\\rho" },
    { label: "ε", template: "\\epsilon" },
    { label: "δ", template: "\\delta" },
    { label: "Δ", template: "\\Delta" },
    { label: "λ", template: "\\lambda" },
    { label: "α", template: "\\alpha" },
    { label: "β", template: "\\beta" },
    { label: "π", template: "\\pi" },
    { label: "±", template: "\\pm" },
    { label: "·", template: "\\cdot" },
    { label: "∞", template: "\\infty" },
    { label: "°", template: "^{\\circ}" },
  ];

  function insertTemplate(textarea, template) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(end);

    const markerMatch = template.match(/\|\|(.*?)\|\|/);
    const plain = template.replace(/\|\|(.*?)\|\|/, "$1");

    textarea.value = before + plain + after;

    if (markerMatch) {
      const selStart = start + markerMatch.index;
      const selEnd = selStart + markerMatch[1].length;
      textarea.focus();
      textarea.setSelectionRange(selStart, selEnd);
    } else {
      const caret = start + plain.length;
      textarea.focus();
      textarea.setSelectionRange(caret, caret);
    }

    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function makeButton(item, textarea) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toolbar-btn";
    btn.textContent = item.label;
    if (item.title) btn.title = item.title;
    btn.addEventListener("click", () => insertTemplate(textarea, item.template));
    return btn;
  }

  /**
   * Builds the toolbar + live preview and inserts them into `mountEl`.
   * `textarea` is the formula input field to control.
   * Returns a function to force-refresh the preview (call after loading
   * a card so the preview matches the loaded formula immediately).
   */
  function create(mountEl, textarea) {
    const wrap = document.createElement("div");
    wrap.className = "formula-toolbar";

    const structRow = document.createElement("div");
    structRow.className = "toolbar-row";
    STRUCTURE_ITEMS.forEach((i) => structRow.appendChild(makeButton(i, textarea)));

    const symRow = document.createElement("div");
    symRow.className = "toolbar-row toolbar-row-symbols";
    SYMBOL_ITEMS.forEach((i) => symRow.appendChild(makeButton(i, textarea)));

    const preview = document.createElement("div");
    preview.className = "formula-preview";
    preview.innerHTML = '<span class="formula-preview-placeholder">Formula preview appears here</span>';

    wrap.appendChild(structRow);
    wrap.appendChild(symRow);
    wrap.appendChild(preview);
    mountEl.appendChild(wrap);

    function refresh() {
      const val = textarea.value.trim();
      if (!val) {
        preview.innerHTML = '<span class="formula-preview-placeholder">Formula preview appears here</span>';
        return;
      }
      preview.innerHTML = CardRender.math(val, true);
    }

    textarea.addEventListener("input", refresh);
    refresh();
    return refresh;
  }

  return { create };
})();
