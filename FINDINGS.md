# Findings

Things noticed in the design data while building the viewer. Nothing here was changed in `data/model.json`; the viewer draws the data as given. Each item says what the viewer does.

## In the model data

1. **Explode offset of the knob is smaller than the plate's.**
   `exploded.offsets["amp.knob"]` is 60 mm and the plate's is 70 mm. Read as absolute lifts, the knob (bottom at z 73) would end 10 mm inside the lifted plate.
   The viewer adds the plate's lift to every part that rides on the plate, so the knob ends 60 mm above the plate, the covers 110 mm, the 45s 150 mm and the C3g cans 120 mm.

2. **Power-box status light and toggle stop short of the inset floor.**
   `psu.status` and `psu.toggle` run from y 0 to y 1.5. The front inset of `psu.body` is 2 mm deep, so its floor is at y 2.0 and both parts hang 0.5 mm in front of it.
   Drawn as given.

3. **Two different shapes for the 5AR4 glass.**
   `psu.rect.glass.profile` ends `[96, 19], [100, 0]` (a flat end 80 mm from the socket). `profiles.v5ar4_glass` has a rounded dome that ends at 112.
   The viewer uses the part's own profile. With the longer profile the tip would reach x 150 in the power box; that is still clear of the capacitors.

4. **The 45 socket cup is a solid cylinder in the data.**
   `amp.v45L.cup` and `amp.v45R.cup` are solid, z 33 to 70, but the 45 base starts at z 58 inside them.
   The viewer hollows the cup down to z 58 so the 22 mm recess is real.

5. **The parts that stand on the plate are not listed.**
   `hangs_from_plate` names the seven parts under the plate. The covers, output transformers, tubes, rings, meters and knob are not named anywhere as moving with it.
   The viewer treats every amp part whose top is above the plate's underside as riding on the plate.

6. **The allowed overlaps are only in the generator.**
   `build_model.py` skips four pairs in the clash check (the shelf with its three boards, the rectifier bracket with its socket). `model.json` does not carry that list.
   The self-test repeats the same four pairs in code. If the generator's list changes, change `ALLOWED` in `src/40-ui.js` too.

7. **Interstage transformer direction.**
   The note says the core is turned 90° to the output transformer above it. The data gives only a box, so the viewer draws the core along the box's longer side for both; the direction shown is not meaningful.

## Where the viewer departs from HANDOFF.md

1. **Tight spots and the open amp (HANDOFF 6.9).**
   Nine of the amp's fourteen tight spots are between a part that hangs from the plate and a part in the plinth. Lifting the plate moves one side of each gap, so the gap shown would be wrong.
   "Tight spots" therefore lifts the power-box lid, as asked, but shows the amp in X-ray with the plate down.

2. **How far "Open power box" lifts the lid (HANDOFF 6.4).**
   No distance is given. The viewer uses the lid's exploded offset, 90 mm.

3. **Source layout (HANDOFF rule 5).**
   three.js 0.187.0 ships as two ES modules and no single-file build. `tools/inline_vendor.py` wraps both in plain functions, so the page uses one classic script and a global `THREE`.
   The same script also pastes `data/model.json` and the viewer source from `src/` into the page. `plinth45-viewer.html` itself needs nothing else to run.

4. **Not done.** The optional glTF download.

## Sizes still to confirm

Twelve parts carry `"status": "to_confirm"` and show the amber tag: both output transformers, both current meters and their bodies, the attenuator body, the high-voltage and filament transformers, and the three low-voltage boards.

DESIGN.md section 7 says the tight spots it lists all depend on parts whose size is still to confirm. Two of them do not, by the data: the 45 socket cup to the Coleman board (3.0 mm) and the B+ capacitors to each other and to the rear connector (2.0 mm) involve only parts marked `confirmed`.
