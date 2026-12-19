# Plinth 45 viewer: handoff package

Start here.

1. `HANDOFF.md` is the task for Claude Code: build a one-file interactive 3D viewer of the amplifier and its power box.
2. `DESIGN.md` is the amplifier design in words: circuit, values, reasons, open items.
3. `data/model.json` is every part as data (76 parts): shape, position, size, material and info text. It is the single source of truth for the 3D model.
4. `reference/` holds the design material the model was made from:
   - `renders/`: PNG pictures of the five current design sheets
   - `standalone-html/`: the same sheets as plain web pages you can open and zoom
   - `canvas-source/`: the original sheet files from the design canvas
   - `generators/`: the Python scripts that drew the sheets, did the circuit sums (`circuit_calc.py`) and built `model.json` (`build_model.py`)
   - `earlier-plinth/`: the first Plinth, for its look only; its sizes are obsolete

How to start in Claude Code: unzip this folder into an empty project folder and say

> Read HANDOFF.md, DESIGN.md and data/model.json, then build plinth45-viewer.html as HANDOFF.md describes. Work through the build order in section 8 and show me a screenshot after steps 2, 4 and 8.
