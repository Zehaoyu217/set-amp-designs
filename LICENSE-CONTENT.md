# Content licence

The content of this repository is licensed under the Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International licence (CC BY-NC-SA 4.0): <https://creativecommons.org/licenses/by-nc-sa/4.0/>.

You may share and adapt it for non-commercial purposes if you credit it, link the licence, say what you changed, and share your adaptation under the same licence. Credit it as: *SET amp designs, https://github.com/Zehaoyu217/set-amp-designs, CC BY-NC-SA 4.0*.

## What counts as content

- The design, tube and parts records in `data/designs/`, `data/tubes/` and `data/parts/`, and the data built from them in `app/data.js`.
- The signal-chain drawings and figures the site draws from those records.
- The Plinth 45 material: `DESIGN.md`, `FINDINGS.md`, `HANDOFF.md`, `data/model.json`, `assets/`, and the sheets, renders and canvas sources in `reference/`.

## What is code instead

The code is under the MIT licence in `LICENSE`: `app/*.js` other than `app/data.js`, `app/style.css`, `src/`, `tools/`, `tests/`, `reference/generators/`, `index.html` and `plinth45.html`. `plinth45-viewer.html` is built from `src/` (MIT), three.js (see below) and `data/model.json` (content).

## What neither licence covers

- `vendor/three-0.187.0/`: three.js, under its own MIT licence in that folder.
- What a record attributes to someone else. A collected design's record holds facts about a published design, a description and a drawing of our own, and a link to the author's page. The author's own text, schematics and pictures stay theirs and are not copied here. Where a record quotes an author's terms of use, the quote is theirs.
- Numbers read from makers' data sheets are facts; each record names the sheet it read.
