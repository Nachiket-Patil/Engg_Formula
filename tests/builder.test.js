const { JSDOM } = require("jsdom");
const path = require("path");
const fs = require("fs");

async function main() {
  const url = "file://" + path.resolve(__dirname, "../builder.html");
  const dom = await JSDOM.fromFile(path.resolve(__dirname, "../builder.html"), {
    url,
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
  });

  // stub APIs jsdom doesn't implement
  dom.window.URL.createObjectURL = () => "blob://fake";
  dom.window.URL.revokeObjectURL = () => {};
  dom.window.scrollTo = () => {};
  dom.window.alert = (m) => { throw new Error("alert() called: " + m); };
  dom.window.confirm = () => true;

  // wait for scripts (sync <script> tags) to finish executing
  await new Promise((resolve) => {
    dom.window.document.addEventListener("DOMContentLoaded", resolve);
    if (dom.window.document.readyState !== "loading") resolve();
  });
  await new Promise((r) => setTimeout(r, 200));

  const { document } = dom.window;
  const $ = (id) => document.getElementById(id);
  const fireInput = (el, val) => {
    const proto = el.tagName === "TEXTAREA" ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value");
    setter.set.call(el, val);
    el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  };
  const click = (el) => el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));

  let failures = 0;
  function assert(cond, msg) {
    if (!cond) { console.error("FAIL:", msg); failures++; }
    else console.log("ok  :", msg);
  }

  // 1. Create subject
  fireInput($("newSubjectCode"), "SOM");
  fireInput($("newSubjectName"), "Strength of Materials");
  click($("btnCreateSubject"));
  assert($("cardEditorArea").style.display === "block", "card editor area becomes visible after creating subject");
  assert($("tbSubjectCode").textContent === "SOM", "title block shows subject code");

  // 2. Fill first card (Torsion)
  fireInput($("topicInput"), "Torsion");
  fireInput($("aboutInput"), "Relates shear stress to torque in a circular shaft.");
  fireInput($("formulaInput"), "\\tau = \\dfrac{Tr}{J}");

  const termRow = document.querySelector("#termsList .dyn-row");
  fireInput(termRow.querySelector(".term-symbol-input"), "\\tau");
  fireInput(termRow.querySelector(".term-meaning-input"), "Shear stress");

  const assumptionInput = document.querySelector("#assumptionsList .dyn-row input");
  fireInput(assumptionInput, "Member is prismatic");

  const whereInput = document.querySelector("#whereList .dyn-row input");
  fireInput(whereInput, "Use when geometry and torque are both known");

  // preview should contain rendered content before saving
  assert($("previewScreen").innerHTML.includes("Torsion"), "live preview shows topic before saving");
  assert($("previewScreen").querySelector(".katex") !== null, "live preview renders KaTeX for the formula");

  click($("btnSaveNext"));
  assert(!failures, "no alert() fired during save of card 1 (validation passed)");

  const cardListItems1 = document.querySelectorAll("#cardList .card-list-item");
  assert(cardListItems1.length === 1, "card list shows 1 card after first save");
  const firstId = cardListItems1[0].querySelector(".cli-id").textContent;
  assert(/^SOM-TOR-001$/.test(firstId), `first card ID auto-generated correctly (got ${firstId})`);

  // 3. Second card (Bending), linked as sister to the first
  fireInput($("topicInput"), "Bending of Beams");
  fireInput($("aboutInput"), "Relates bending stress to bending moment.");
  fireInput($("formulaInput"), "\\sigma = \\dfrac{My}{I}");

  const sisterChips = document.querySelectorAll("#sisterPicker .sister-option");
  assert(sisterChips.length === 1, "sister picker offers the previously created card");
  click(sisterChips[0]);

  click($("btnSaveNext"));
  const cardListItems2 = document.querySelectorAll("#cardList .card-list-item");
  assert(cardListItems2.length === 2, "card list shows 2 cards after second save");

  // 4. Verify bidirectional sister link happened in-memory by reloading card 1 into the form
  const editButtons = document.querySelectorAll("#cardList .card-list-item button");
  const firstRowEditBtn = Array.from(editButtons).find((b) =>
    b.closest(".card-list-item").querySelector(".cli-id").textContent === firstId
  );
  click(firstRowEditBtn);
  const sisterSelectedNow = document.querySelectorAll("#sisterPicker .sister-option.selected");
  assert(sisterSelectedNow.length === 1, "editing card 1 shows it is now auto-linked back to card 2 (bidirectional)");

  // 5. Export shape check — capture the Blob content
  let exportedText = null;
  const OrigBlob = dom.window.Blob;
  dom.window.Blob = function (parts, opts) {
    exportedText = parts.join("");
    return new OrigBlob(parts, opts);
  };
  click($("btnExport"));
  assert(exportedText, "export produced blob content");
  const parsed = JSON.parse(exportedText);
  assert(parsed.code === "SOM", "exported JSON has correct subject code");
  assert(parsed.cards.length === 2, "exported JSON has both cards");
  assert(parsed.cards.some((c) => c.sisters.includes(parsed.cards.find((x) => x.id !== c.id).id)), "exported cards are bidirectionally linked");

  // 6. Test recall-mode rendering directly via CardRender (used identically by viewer)
  // NOTE: top-level `const` in a classic <script> is a global lexical binding,
  // not a window property (this matches real browser behavior) — so we reach
  // it via eval inside the page's own context rather than dom.window.CardRender.
  dom.window.__testCard = parsed.cards[0];
  const recallHtml = dom.window.eval("CardRender.renderRecall(window.__testCard, { subjectCode: 'SOM' })");
  assert(recallHtml.includes("Self-assessment"), "recall mode includes self-assessment checklist");
  assert(!recallHtml.includes("Shear stress"), "recall mode does NOT leak the answer (term meaning hidden)");
  assert(recallHtml.includes("SOM"), "recall mode still shows subject (never blanked)");
  assert(recallHtml.includes(parsed.cards[0].topic), "recall mode still shows topic");

  console.log(`\n${failures === 0 ? "ALL PASSED" : failures + " FAILURE(S)"}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error("TEST CRASHED:", e); process.exit(1); });
