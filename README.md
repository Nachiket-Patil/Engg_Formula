# GATE/ESE Formula Mastery System

Two static, offline-capable web apps. No backend, no accounts, no build step.

- **builder.html** — laptop only. Create and edit Formula Cards. Produces one
  `SUBJECT.json` file per subject that you download and place in this repo yourself.
- **viewer.html** — phone, hosted on GitHub Pages. Revise cards with the
  understand → recall → self-check loop.

## First-time setup

1. Push this whole folder to a GitHub repository.
2. In the repo's **Settings → Pages**, set the source to the `main` branch, root folder.
3. GitHub gives you a URL like `https://yourname.github.io/repo-name/`.
   Open `viewer.html` at that URL on your phone (bookmark it — this is what you'll
   use daily). `builder.html` is only ever opened locally on your laptop
   (double-click the file, or open it via `file://`), it does not need to be hosted.

## Daily workflow

1. After coaching, open `builder.html` on your laptop.
2. If you're continuing a subject you've already started, drag its existing
   `SOM.json` (from `data/SOM/SOM.json` in your repo) onto the drop zone at the top.
   Starting a brand-new subject instead: fill in the short code + full name and
   click **Start this subject**.
3. Fill in the card: topic, what it's about, formula (use the toolbar buttons —
   you don't need to know LaTeX), terms, key assumptions, where/when it's applied,
   and drag in a diagram image if you have one.
4. Watch the right-hand phone preview — that's exactly what you'll see later on
   your phone.
5. Click **Save & create next card** to keep going, or **Save & keep editing**
   to stay on this card.
6. When you're done for the day, click **Download updated SOM.json**.
7. On your laptop file system, save any diagram images with the exact filename
   the Builder showed you (e.g. `SOM-TOR-001.png`) into `data/SOM/diagrams/`.
8. Copy the downloaded `SOM.json` into `data/SOM/SOM.json` in your repo,
   commit, and push.
9. On your phone, open the Viewer and revise. The first time you use a
   subject, type its short code (e.g. `SOM`) into "Add subject" — the phone
   remembers it after that.

## Data model

Each subject is one JSON file: `data/<CODE>/<CODE>.json`

```json
{
  "code": "SOM",
  "name": "Strength of Materials",
  "cards": [
    {
      "id": "SOM-TOR-001",
      "topic": "Torsion",
      "about": "Relates shear stress to torque in a circular shaft.",
      "diagram": "SOM-TOR-001.png",
      "formula": "\\tau = \\dfrac{Tr}{J}",
      "terms": [{ "symbol": "\\tau", "meaning": "Shear stress" }],
      "assumptions": ["Member is prismatic", "Material is elastic"],
      "whereApplied": ["Use when torque and geometry are both known"],
      "sisters": ["SOM-BEN-004"]
    }
  ]
}
```

Diagrams live alongside it in `data/<CODE>/diagrams/`. IDs are permanent once
created and are how sister-card links stay stable even if you reorder or edit
cards later.

## Things worth knowing

- **Builder must be opened directly from disk or from a live server** — either
  way is fine, it doesn't fetch anything over the network.
- **Viewer needs to be hosted** (GitHub Pages, or any static server) to load
  subject JSON — phones and browsers block a local page from reading local
  JSON files directly. Opening `viewer.html` by double-clicking it won't load
  your data; that's expected.
- Formulas use LaTeX under the hood (rendered with a self-hosted copy of
  KaTeX, in `vendor/katex/` — no internet needed), but the toolbar buttons in
  the Builder mean you never have to type raw LaTeX by hand.
- The Builder never silently overwrites your images or auto-manages files —
  you stay in control of what goes into the repo. It only ever hands you a
  downloaded `.json` file and tells you what to name diagram files.
- `tests/` contains headless regression tests (need Node.js + `jsdom` to run:
  `npm install jsdom` then `node tests/builder.test.js` and
  `node tests/viewer.test.js`). Not needed to use the app — only useful if you
  ask for further changes later and want to check nothing broke.
