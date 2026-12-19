# Handoff: Plinth 45 interactive 3D viewer

Revision 2026-12-18. For Claude Code. Read this file first, then `DESIGN.md`, then `data/model.json`.

## 1. What to build

One HTML file, `plinth45-viewer.html`, that shows the headphone amplifier "Plinth 45" and its power box as a 3D model the owner can turn, zoom, open up and switch on.

The owner will use it to review the design before any metal is cut: does it look balanced, does everything fit, what is each part.

The design is finished. Do not redesign anything. Every position, size, colour and part name is already in `data/model.json`. Your job is to draw that data in 3D and make it pleasant to explore.

## 2. Hard rules

1. **One file.** `plinth45-viewer.html` holds everything: markup, styles, script, the 3D library and the model data.
2. **No build pipeline.** No npm project, no bundler, no framework. Plain HTML, CSS and JavaScript.
3. **Works offline by double-click.** It must open from `file://` and make zero network requests. No CDN, no web fonts, no `fetch` of local files.
4. **Data island.** The content of `data/model.json` sits in the page as `<script type="application/json" id="model">…</script>`. All geometry is built from it at load. Do not copy numbers into the code.
5. **three.js, vendored inline.** Download one pinned three.js release once and paste its source into the page. A small one-off script (for example `tools/inline_vendor.py`, about 20 lines, Python standard library only) may do the pasting. The viewer must not need that script to run.
6. **No hooks.** Nothing in this project may depend on Claude Code hooks.
7. **Do not invent sizes.** If a part is marked `"status": "to_confirm"` in the model, draw it at the given placeholder size and show an amber "to confirm" tag in its info panel.

Notes on rule 5, to save you time:

- Check the three.js docs for which build files the pinned release ships. Recent releases ship ES modules only.
- An inline `<script type="module">` runs from `file://` only if it imports nothing from disk. Add-ons such as `OrbitControls` import the bare name `three`, which does not resolve from `file://`.
- The simplest route: write your own small orbit, zoom and pan controller (about 150 lines) and your own soft studio lighting, and use only the three.js core.

## 3. What is in this package

| Path | What it is | Use it for |
|---|---|---|
| `HANDOFF.md` | this file | the task |
| `DESIGN.md` | the amplifier design in words: circuit, values, decisions, open items | info-panel texts, context |
| `data/model.json` | every part as data: shape, position, size, material, info text | the single source of truth |
| `reference/renders/*.png` | pictures of the five current design sheets | the look to match |
| `reference/standalone-html/*.html` | the same five sheets as plain web pages | open in a browser, zoom into the drawings |
| `reference/canvas-source/*.dc.html` | the original sheet files from the design canvas | only if you need the exact SVG |
| `reference/generators/*.py` | the Python scripts that drew the sheets and built `model.json` | to see how a number was derived; to rebuild the model if the design changes |
| `reference/earlier-plinth/` | the first Plinth (6H30 version) | style reference only; its sizes are obsolete |

The picture to match first is `reference/renders/D1-45-Plinth.png`. The viewer's opening view should look like that picture, in real 3D.

## 4. The model data

### 4.1 Units and axes

- Millimetres everywhere.
- Each unit (amp, power box) has its own origin at its front-left corner, at desk level.
- `x` runs left to right, `y` runs front to rear, `z` runs up.
- three.js mapping, per unit: `three.x = x − cx`, `three.y = z`, `three.z = cy − y`, where `cx, cy` is the centre of the unit's footprint. The front then faces `+Z`.
- `scene.default_layout` says where each unit stands on the desk.

### 4.2 Part shapes

Every entry in `parts` has `id`, `name`, `group` (`amp` or `psu`), `layer` (`exterior`, `interior` or `connector`), `shape`, `material`, `status`, `solid` and `info`.

| `shape` | Fields | Meaning |
|---|---|---|
| `box` | `min`, `max` | opposite corners `[x, y, z]` |
| `cylinder`, `axis: "z"` | `center: [x, y]`, `a0`, `a1`, `r` | upright, from `z = a0` to `z = a1` |
| `cylinder`, `axis: "y"` | `center: [x, z]`, `a0`, `a1`, `r` | lying front to rear, from `y = a0` to `y = a1` |
| `cylinder`, `axis: "x"` | `center: [y, z]`, `a0`, `a1`, `r` | lying left to right, from `x = a0` to `x = a1` |
| `revolve` | `origin: [x, y, z]`, `axis`, `profile: [[h, r], …]` | lathe shape: at distance `h` along the axis from the origin, the radius is `r` |

Extra fields you must honour:

- `wall`, `floor` on hollow boxes: build a shell, not a solid block, so the inside shows when the plate or lid is lifted.
- `cutouts` on the plate, lid and power-box body: the control well (a 7 mm deep pocket), the round holes for the sockets, the vent slots, the front inset. Cut them for real (shapes with holes, extruded). Painted-on fake holes are not acceptable for the well and the 45 recesses.
- `inner_r` on rings and the toroid.
- `internals` on the 45 tubes: plate box, M-shaped filament, mica discs, getter flash. Draw them inside the glass.
- `face` on the meters: cream dial, arc scale from −80° to +80°, 7 tick marks, red needle, "mA".
- `under` on the output transformers: they sit inside their covers and show when the cover lifts.
- `legend` and the `legends` lists: engraved text. Draw it with a canvas texture or flat text geometry.

### 4.3 Materials

`materials` gives colour, roughness and metalness for each name, plus a note on texture. Three need care:

- **stone**: pale grey with soft dark blotches and a fine light speckle. Make the texture in code (canvas or shader noise). No image files.
- **graphite_crinkle / black_crinkle**: matte black paint with a fine bump.
- **glass**: thin and clear. You must be able to see the tube's insides through it. Use real transparency (physical material with transmission), not a grey tint.

### 4.4 Checks already done

`checks.clashes` is empty: no two solid parts overlap. `checks.tight_spots` lists gaps under 5 mm. Keep both lists; the viewer shows them (section 6.9).

## 5. The scene

- A dark matte desk surface. Background `#17181b`, a little lighter behind the amp.
- The amp at the centre. The power box 70 mm to its right. A black cable, 12 mm thick, lying in a loose curve behind both, joining the two rear connectors.
- Soft studio light from the upper left, a weak fill from the right, soft contact shadows on the desk.
- Perspective camera, field of view about 30°.
- Opening view: from the front-left, slightly above, like the reference picture (azimuth about −28°, elevation about 22°).

## 6. What the owner can do in it

### 6.1 Look around

- Drag to orbit. Wheel or pinch to zoom. Right-drag or two-finger drag to pan.
- Smooth damping. Zoom limits 150 mm to 2500 mm. The camera never goes below the desk.
- Double-click a part to centre on it.
- View buttons: Home, Front, Top, Rear, Right, Inside. Each is a smooth 0.8 s camera move.

### 6.2 Pick a part

- Hover: the part gets a thin brass outline and a small name label.
- Click: an info panel opens with `name`, `info.part`, `info.size`, `info.note`, and an amber "to confirm" tag if `status` is `to_confirm`.
- A parts list at the side, grouped Amp exterior, Amp interior, Power box. Clicking a row flies the camera to the part and highlights it. If the part is hidden inside, the box opens first (6.4).

### 6.3 Explode

One slider, 0 to 1. Parts move by `exploded.offsets × slider`. Covers, tubes and knob rise; the plate rises with everything that hangs from it (`hangs_from_plate`); the power-box lid rises.

### 6.4 Open

A button "Open amp" lifts the plate 70 mm with its hanging parts, tubes and covers, so the inside of the plinth shows. "Open power box" lifts the lid. Each takes 1.2 s with ease-in-out and reverses on a second click.

### 6.5 X-ray

A toggle that makes exterior parts 15 % opaque so the interior shows without moving anything.

### 6.6 Section cut

A toggle plus a slider. A clipping plane sweeps the model along x or along y (two radio buttons). Cut faces need not be capped.

### 6.7 Power on

A switch "Power". The sequence below is a short stand-in for the real warm-up, which takes far longer.

| Time | What happens |
|---|---|
| 0.0 s | the power-box toggle flips up; the power-box status light turns green |
| 0.3 – 3.0 s | the 5AR4 glows up orange under the slots |
| 3.0 – 4.0 s | the amp's status light turns green |
| 3.0 – 5.5 s | the 45 filaments glow up; a faint warm light falls on the covers behind them |
| 3.5 – 6.0 s | both meter needles rise from 0 to 30 mA, overshoot to about 32, settle |

Power off: everything fades in 1.5 s; needles fall back to 0.

### 6.8 Signal path

A toggle "Signal path". Small bright dots travel along the music's path, one channel at a time, in a loop:

RCA input → volume control → C3g → interstage transformer → 45 → output transformer → phones jack.

Use the centres of these parts for the left channel: `amp.rcaL`, `amp.attenuator`, `amp.c3gL.can`, `amp.interstageL`, `amp.v45L.glass`, `amp.optL`, `amp.jack32`. Mirror for the right. While it runs, show X-ray so the path is visible. Label each stop with one short line from `DESIGN.md` section 2.

### 6.9 Dimensions and clearances

- A toggle "Dimensions" shows the overall sizes as thin lines with labels: amp 270 × 240 × 162, power box 280 × 200 × 120.
- A toggle "Tight spots" draws a short green line with the gap in mm for each entry in `checks.tight_spots`, and opens the unit so they show.

### 6.10 Small things

- The volume knob can be dragged; it turns in 48 clicks over 300°. It changes nothing else.
- "Turntable" toggle: slow automatic rotation, stops on any input.
- "Hide power box" toggle.
- "Save picture" button: downloads the current view as a PNG.
- "Reset" button.
- Keyboard: `1`–`6` views, `E` explode, `O` open, `X` X-ray, `P` power, `S` signal path, `D` dimensions, `T` turntable, `R` reset, `?` help.
- The state (view, toggles, selected part) is kept in the URL hash, so a link reopens the same view.

## 7. Look of the interface

- Dark, quiet, like the design sheets. Panel background `#1c1d21`, lines `#3a3b3e`, text `#ece9e2`, muted text `#a29f97`, accent brass `#c49d5c`, status green `#3fc683`, "to confirm" amber `#e07a5f`.
- Fonts: system fonts only. `"Century Gothic", "Futura", system-ui, sans-serif` for labels; `ui-monospace, "SF Mono", Menlo, Consolas, monospace` for numbers.
- Controls in one slim bar at the bottom; parts list on the left, collapsible; info panel on the right.
- Works with a mouse and with touch. Works at 1280 × 720 and on a phone held sideways.
- Real `<button>` and `<input>` elements with labels. Honour `prefers-reduced-motion`: camera moves become instant and the turntable never starts by itself.

## 8. Build order

Work in this order. Finish and check each step before the next.

1. **Skeleton.** The single HTML file with three.js inlined, the data island, an empty scene, your orbit controller. Check: opens from `file://`, no console errors, no network requests.
2. **Blocks.** Every part from `model.json` as a plain box, cylinder or lathe in a flat grey. Check: section 9.1.
3. **Cutouts and shells.** The well, the recesses, the slots, hollow plinth and power-box body.
4. **Materials and light.** Stone, crinkle, brass, aluminium, glass, shadows. Compare with `reference/renders/D1-45-Plinth.png` and `PSU-Compact.png`.
5. **Details.** Tube insides, meter faces, legends, knob pointer and tick ring, jacks, connectors, cable.
6. **Explore.** Picking, info panel, parts list, view buttons.
7. **Open, explode, X-ray, section.**
8. **Power-on, signal path.**
9. **Dimensions, tight spots, the small things.**
10. **Self-test and clean-up.**

## 9. How to know it is right

### 9.1 Self-test built into the page

Opening the file with `#selftest` runs a check and writes one JSON object to `window.__selftest` and to the console. It must report:

- `parts`: 76, and every part id from the model has an object in the scene.
- `ampBox`: `[270, 240, 162]` and `psuBox`: `[280, 200, 120]`, measured over the built geometry of the parts whose `layer` is `exterior` (the toggle lever excluded), within 0.5 mm.
- `clashes`: recomputed from the data with the same rule as `reference/generators/build_model.py`. It must be empty, and the tight-spot list must equal `checks.tight_spots`.
- `networkRequests`: 0 (from `performance.getEntriesByType("resource")`).
- `errors`: 0 console errors.
- `fps`: average frame rate over 2 s of turntable, for information.

### 9.2 Pictures

Use a headless browser to save a screenshot of each view button, of Open, of Explode at 1, and of Power on. Look at each one yourself. Compare Home with the reference picture: same proportions, same colours, covers and 45 tops level, knob in the centre of the well.

### 9.3 Acceptance list

- [ ] One file, opens by double-click, no network requests.
- [ ] All 76 parts present, at the model's positions.
- [ ] The well is a real pocket; the 45s rise out of real recesses; the slots are real openings.
- [ ] You can see the 45's plate and filament through the glass.
- [ ] Orbit, zoom and pan feel smooth with mouse and with touch.
- [ ] Every part can be picked and shows its info; "to confirm" parts show the amber tag.
- [ ] Open, Explode, X-ray and Section work on both units.
- [ ] Power on runs the sequence in 6.7 and reverses.
- [ ] Signal path runs for both channels.
- [ ] Dimensions and tight spots show the right numbers.
- [ ] The self-test passes.
- [ ] Reduced-motion setting is honoured.

## 10. Not part of this job

- No circuit simulation and no sound.
- No changes to the design. If something looks wrong or does not fit, do not fix it in the viewer. Write it in a short `FINDINGS.md` with the part ids and numbers.
- No CAD export. (A "download glTF" button is welcome only after everything above is done.)

## 11. If the design changes later

`data/model.json` is generated. To change a position or size, edit the constants in `reference/generators/d1_45.py` (amp) or `psu.py` (power box), then run `build_model.py <output path>`. It rebuilds the model and repeats the clash check. Then replace the data island in the HTML. The `__main__` blocks of the drawing scripts write to `/home/claude/canvas/project/`; change that path if you run them.
