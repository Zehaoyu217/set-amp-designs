# SET amp designs

Single-ended triode headphone amplifier designs, with a 3D viewer for each.

## Plinth 45

A 45 output triode with a C3g driver and Lundahl transformers, in two boxes: the amplifier (270 × 240 × 162 mm) and its power box (280 × 200 × 120 mm).

- **`plinth45-viewer.html`**: the 3D viewer. One file, no network requests; download it and double-click, or open it on the website.
- `DESIGN.md`: the design in words: circuit, values, reasons, open items.
- `data/model.json`: every part as data (76 parts). The viewer draws from this and nothing else.
- `FINDINGS.md`: what looked odd in the data while building the viewer, and where the viewer departs from the brief.
- `HANDOFF.md`: the brief the viewer was built from.
- `reference/`: the design sheets as pictures and web pages, the scripts that drew them, and the first Plinth for its look.

### What the viewer does

Drag to turn, wheel or pinch to zoom, right-drag or two fingers to pan. Click a part to read about it; parts whose size is not settled carry an amber "to confirm" tag.

| Control | What it does |
|---|---|
| Home, Front, Top, Rear, Right, Inside | camera views (keys 1 to 6) |
| Open amp, Open power box | lifts the plate or the lid (O) |
| X-ray | makes the outside 15 % opaque (X) |
| Explode | slider; parts move by the offsets in the model (E) |
| Section | cuts the model along x or y |
| Power | runs the warm-up: rectifier glow, status lights, filaments, meters to 30 mA (P) |
| Signal path | dots follow the music from the RCA input to the phones jack, one channel at a time (S) |
| Dimensions, Tight spots | overall sizes; every gap under 5 mm with its size (D) |
| Turntable, Hide power box, Save picture, Reset | (T, R) |

The view, the switches and the chosen part are kept in the link, so a copied link reopens the same view.

### Checking it

Open `plinth45-viewer.html#selftest`. After two seconds it shows a result and writes it to `window.__selftest`: 76 parts built, both boxes measured from the geometry, the clash check repeated with the rule from `reference/generators/build_model.py`, zero network requests, zero errors.

### Changing it

The page is put together from `src/` by one small script (Python standard library, no packages):

```
python3 tools/inline_vendor.py            # rebuild plinth45-viewer.html
python3 tools/inline_vendor.py --fetch    # also download three.js 0.187.0 again
```

- A new position or size: edit the constants in `reference/generators/d1_45.py` (amp) or `psu.py` (power box), run `build_model.py data/model.json`, then run the script above.
- Viewer behaviour: `src/10-base.js` (light, textures, materials), `20-build.js` (one builder per kind of part), `30-view.js` (camera, picking, moving parts), `40-ui.js` (controls, power, signal path, self-test).

three.js 0.187.0 is included under its MIT licence (`vendor/three-0.187.0/LICENSE`).
