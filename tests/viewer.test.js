const { JSDOM } = require("jsdom");
const path = require("path");

const SOM_DATA = {
  code: "SOM",
  name: "Strength of Materials",
  cards: [
    {
      id: "SOM-TOR-001",
      topic: "Torsion",
      about: "Relates shear stress to torque in a circular shaft.",
      diagram: "SOM-TOR-001.png",
      formula: "\\tau = \\dfrac{Tr}{J}",
      terms: [{ symbol: "\\tau", meaning: "Shear stress" }],
      assumptions: ["Member is prismatic", "Material is elastic"],
      whereApplied: ["Use when torque and geometry are known"],
      sisters: ["SOM-BEN-002"],
    },
    {
      id: "SOM-BEN-002",
      topic: "Bending of Beams",
      about: "Relates bending stress to bending moment.",
      diagram: null,
      formula: "\\sigma = \\dfrac{My}{I}",
      terms: [{ symbol: "\\sigma", meaning: "Bending stress" }],
      assumptions: ["Plane sections remain plane"],
      whereApplied: ["Use when bending moment diagram is known"],
      sisters: ["SOM-TOR-001"],
    },
  ],
};

async function main() {
  const dom = await JSDOM.fromFile(path.resolve(__dirname, "../viewer.html"), {
    url: "file://" + path.resolve(__dirname, "../viewer.html"),
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
  });

  // in-memory localStorage stub (jsdom disallows real localStorage on file:// origin)
  const store = {};
  Object.defineProperty(dom.window, "localStorage", {
    value: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
  });

  dom.window.scrollTo = () => {};
  dom.window.confirm = () => true;
  dom.window.fetch = async (url) => {
    if (url === "data/SOM/SOM.json") {
      return { ok: true, json: async () => SOM_DATA };
    }
    return { ok: false };
  };

  await new Promise((resolve) => {
    dom.window.document.addEventListener("DOMContentLoaded", resolve);
    if (dom.window.document.readyState !== "loading") resolve();
  });
  await new Promise((r) => setTimeout(r, 200));

  const { document } = dom.window;
  const $ = (id) => document.getElementById(id);
  const fireInput = (elm, val) => {
    const proto = elm.tagName === "TEXTAREA" ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(elm, val);
    elm.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  };
  const click = (elm) => elm.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));

  let failures = 0;
  function assert(cond, msg) {
    if (!cond) { console.error("FAIL:", msg); failures++; }
    else console.log("ok  :", msg);
  }

  // 1. Add subject SOM
  fireInput($("addSubjectInput"), "som");
  click($("addSubjectBtn"));
  await new Promise((r) => setTimeout(r, 50));

  const subjBtn = document.querySelector(".subject-btn[data-code='SOM']");
  assert(subjBtn, "SOM subject button rendered after fetch succeeds");
  assert(subjBtn.textContent.includes("2 cards"), "subject button shows correct card count");
  click(subjBtn);
  assert(!$("startBtn").disabled, "start button enabled once a working subject is selected");

  // 2. Start sequential session
  click($("startBtn"));
  assert($("sessionScreen").style.display !== "none", "session screen visible after start");
  assert($("cardStage").innerHTML.includes("Torsion"), "first card (sequential order) is Torsion");
  assert($("cardStage").querySelector(".katex"), "formula renders via KaTeX in session view");
  assert($("cardStage").textContent.includes("Shear stress"), "full view shows the answer (terms visible)");

  // 3. I Understand -> recall mode, answers hidden
  click($("btnUnderstand"));
  assert(!$("cardStage").textContent.includes("Shear stress"), "recall mode hides the term meaning");
  assert($("cardStage").querySelectorAll('[data-check]').length === 7, "recall checklist has one box per present component (about, formula, diagram, terms, assumptions, whereApplied, sisters)");

  // 4. Leave one box unchecked -> should loop back to full view with missed banner
  const checkboxes = Array.from(document.querySelectorAll('[data-check]'));
  checkboxes.forEach((cb) => { if (cb.dataset.check !== "assumptions") cb.checked = true; });
  click($("btnContinue"));
  assert($("cardStage").querySelector(".missed-banner"), "missed banner appears when a component wasn't checked");
  assert($("cardStage").querySelector('[data-component="assumptions"]').classList.contains("missed"), "the specific missed section is visually highlighted");
  assert($("cardStage").textContent.includes("Shear stress"), "full card shown again after a miss (so user can re-study)");

  // 5. Try again, this time check everything -> should advance to card 2
  click($("btnUnderstand"));
  document.querySelectorAll('[data-check]').forEach((cb) => (cb.checked = true));
  click($("btnContinue"));
  assert($("sessionProgress").textContent.trim() === "2 / 2", "advanced to card 2 of 2 after full recall");
  assert($("cardStage").innerHTML.includes("Bending of Beams"), "second card is Bending of Beams");

  // 6. Sister card detour navigation
  const sisterChip = $("cardStage").querySelector(".sister-chip");
  assert(sisterChip, "sister chip present on card 2 (linked bidirectionally to card 1)");
  click(sisterChip);
  assert($("cardStage").querySelector(".detour-banner"), "detour banner shown when visiting a sister card");
  assert($("cardStage").innerHTML.includes("Torsion"), "detour opened the correct sister card (Torsion)");
  click($("detourBack"));
  assert($("cardStage").innerHTML.includes("Bending of Beams"), "back button returns to the original card 2, not the queue start");

  // 7. Finish the session -> summary
  click($("btnUnderstand"));
  document.querySelectorAll('[data-check]').forEach((cb) => (cb.checked = true));
  click($("btnContinue"));
  assert($("summaryScreen").style.display !== "none", "summary screen shown after last card");
  assert($("summaryCount").textContent === "2", "summary shows 2 cards reviewed");
  assert($("summaryRepeat").textContent.includes("1 card"), "summary correctly reports 1 card needed repetition");

  console.log(`\n${failures === 0 ? "ALL PASSED" : failures + " FAILURE(S)"}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error("TEST CRASHED:", e); process.exit(1); });
