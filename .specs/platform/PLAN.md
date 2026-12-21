# SET amp designs, platform v2: build plan

Companion to `SPEC.md`. Phases are in build order. Sizes are rough: **S** up to 1 working day, **M** 2 to 4 days, **L** 5 to 8 days, for one builder with review.

Every phase ends the same way:

1. `node tools/build.js --check` and `node --test` pass.
2. `node tests/e2e.js` passes, including the law checks (SPEC 6.6): shared left and right edges, no sideways overflow at 390 and 360 px, no console message, no request off `file://`, clock stopped under reduced motion.
3. Screenshots at 1280 px and 390 px of every changed view are looked at, edges first, with the clock stopped (`?still=0.25`) and again running. Visual baselines are updated on purpose, not by default.
4. Nothing personal, no home paths, no copied third-party drawing or text in anything committed.

## Recommended first slice

**Phase 0 plus Phase 1: the Plinth 45 design page with the new schematic and the new curves view, on the present engine and the present record.**

Why this slice:

- It is the owner's first ask (visualisation and animation) on the owner's own design.
- Prototypes A and B already run it on the real engine; the work is moving them into the app, not inventing them.
- It needs no record format change and no new model, so nothing about the numbers can go wrong.
- It fixes the v1 weakness the owner sees first (the centred chain drawing) and the phone weakness (plots that shrink or scroll).
- It puts the kit, the layout law and the visual tests in place, which every later phase uses.

The WASM question is settled: SPEC D1 keeps the engine in JavaScript, after measurement.

**A quick win beside it: E1.** `recommendFast` in `wasm-poc/engine-tight.js` is a checked faster solver. Moving it into `app/bench.js` with its tests is size S. It makes v1's "Suggest operating points" 15 to 19 times faster today: 622 → 33 ms in Chrome, 538 → 35 ms in WebKit. It needs nothing from Phases 0 to 4.

---

## Phase 0. Foundations: kit, layout law, tests

**Scope**

- `app/kit.js` from `prototypes/kit.js`: clock, glyph library, straight wires with the slant check, flows, scopes, fit-to-width, number formats.
- `app/style.css` takes the tokens and the layout law from `prototypes/kit.css`: page column by padding, 12-column grid, spacing ladder, the four hues with fixed meanings (SPEC D7). Remove `margin: auto` and block `max-width` from v1 styles.
- Engine E10: `Bench.trace` (all node waveforms in one call).
- Tests: the static CSS law test; the five in-browser law checks in `tests/e2e.js`; the screenshot comparison (frozen clock, PNG compare in plain Node) with first baselines for v1's pages.

**Acceptance**

- All v1 pages pass the edge check at 1280 and 390 px (this will fail first on the lede, the safety note, the chain figure, report boxes: fix each).
- `Bench.trace` equals `Bench.simulate` on shared nodes for all three designs.
- A deliberately slanted wire in a test page makes the e2e run fail.
- Screenshot review: every v1 page, both widths. Nothing looks different except that blocks now share both edges.

**Size** M. **Depends on** nothing.

## Phase 1. Design page: schematic and curves

**Scope**

- `app/views/schematic.js`: module cells for the kinds the three designs need: input and volume, triode stage (indirectly and directly heated; cathode resistor and capacitor, diode bias, fixed bias, filament bias), transformer coupling (interstage, output with taps), capacitor coupling, follower, active plate load as a closed board, load. Signal and standing-current views, scopes, headroom bars, limit state, flags at row breaks.
- `app/views/curves.js`: prototype B as a view: live curve, moving point, two chart-recorder panels on shared axes, harmonics, data-sheet rings, limit state. Also used on tube pages (curves only, no point when no stage is given).
- Design page becomes sections: Overview, Circuit, Curves, then the v1 sections unchanged below. Level control and tap choice shared by Circuit and Curves; one clock for the page.
- Phone: a compact chain strip that links to each cell; shorter cells when stacked.
- The by-stage harmonics strip (SPEC 4.7) if E10 gives phases cheaply; otherwise in Phase 5.

**Acceptance**

- All three designs draw with no "not modelled" cell except where the record itself lacks a value. The 300B design (gyrator, capacitor coupling, follower, fixed bias) is the hard case.
- At the clipping level, the stage the engine names as the limit is the one drawn red, for each design.
- The scope peaks equal `Bench.trace` peaks to three figures (a test reads the labels).
- Per-frame script time under 2 ms and static rebuild under 16 ms on a throttled (4×) profile.
- Screenshot review: three designs × Circuit and Curves × two widths, clock stopped at 0.25 and at the limit state; then watched running for a full cycle.

**Size** L. **Depends on** Phase 0.

## Phase 2. Module system

**Scope**

- Schema and validation for `data/modules/` (SPEC 3.2 rules, including "every model number has a basis" and "no inside view for third-party modules").
- `app/modules.js`: model kinds, port checks, parts roll-up.
- First module records. Ours and generic: cathode resistor and capacitor, LED/diode bias, fixed bias, filament bias, interstage transformer, output transformer, capacitor coupling, input and volume, dropper and decoupler. Third-party, behavioural only: Coleman filament regulator, Bartola gyrator, Bartola source follower, Salas SSHV2 (moved from `data/parts/`, with stubs left behind).
- Design record format 2 and the one-time converter; `Designs.toChain` unchanged in output.
- Module catalogue page and module page (closed view, behaviour plot by model kind, checks, parts, assumptions, reports). Open views for the generic ones.
- Schematic cells now draw from the module registry; clicking a cell opens its module.

**Acceptance**

- A test compares format 1 and format 2 chains for all three designs: identical.
- The "author's numbers against the bench" tables are unchanged, line for line.
- Each module's checks run in the build and appear on its page; a module with an assumed value shows the tag wherever its number appears.
- The build fails on: a model number with no basis; a third-party module with an `inside`; a design that joins ports of different kinds.
- Screenshot review: catalogue, four module pages (one per kind), three design pages, both widths.

**Size** L. **Depends on** Phase 1.

## Phase 3. Supply, filaments, ripple and hum

**Scope**

- `app/supply.js`: E2 (rectifier and ladder, valve and SiC), E6 (filament and heater arithmetic), E7 (heat and highest-voltage roll-up), E3 (ripple to hum at the output).
- Modules: B+ supply (valve or SiC rectifier; C-L-C and C-L-C-L-C), shunt regulator, LM317-type filament supply, regulated DC heater supply, bias supply.
- Supply view (prototype C) as the module page for supplies, and a Supply section on design pages: the supply tree as a row of blocks with voltage, current, ripple and heat at each.
- The safety line becomes computed; the typed `max_voltage` stays as a check.
- Read the makers' data needed to turn "assumed" into sourced values: GZ34 and 6BY5GA sheets, Hammond 158M, the Coleman application note, the LM317 sheet (each under the source rules: robots and terms first). Since 2026-12-20 (#34) the LM317-type reference, headroom, ripple rejection and noise come from Diotec's DI317H sheet (an LM317-type part from a maker whose site allows reading), the silicon drops from its 1N4007 curve and the Schottky slope from its 1N5822 curve. Still assumed, each with the makers' bounds in its note: the noise figure's band, the Schottky drop, the transformer regulation, the C3D02060 knee at 10 mA, the STD3LN80K5 follower and the gyrators. The owner saves the closed makers' sheets by hand (TI, onsemi, Vishay, ST, Hammond).

**Acceptance**

- The ladder agrees with the hand calculation within 1 dB for three ladders (C-L-C, C-L-C-L-C, and one with unequal values).
- Ripple at C1 sits under I/(2fC) and within 40 % of it.
- One PSUD2 reference case, run once by the owner and stored as numbers, is reproduced within the tolerance agreed when it is stored.
- Plinth 45: computed highest voltage within 2 % of the record's 420 V no-load figure; B+ at 90 mA compared with 310 V and either agreeing within 5 % or carrying a note that says why (SPEC D13).
- Hum at the jack for Plinth 45 compared with DESIGN.md's "about 2 µV" by the same hand method.
- Screenshot review: supply module page with sliders at both ends of their ranges; Supply section on three designs; both widths; then watched running for a mains cycle.

**Size** L. **Depends on** Phase 2.

## Phase 4. Layout plan view

**Scope**

- `tools/build.js` folds `data/model.json` into `app/data.js`.
- Design record `layout` block: which part ids belong to which module, signal order, optional high-voltage overrides.
- `app/views/layout.js`: prototype D as a view, with nets and heat taken from the record and the module models, not from a table in the view. Two levels, four overlays, part read-out, selection linked with the schematic.
- Block plan for designs without a part list, from module footprints.
- "Turn it round in 3D" link to the Plinth 45 viewer; three.js is not loaded by the app.

**Acceptance**

- Every part of `data/model.json` that the 3D viewer's self-test counts is either drawn or deliberately hidden (a test lists both sets; together they are 76).
- Every tight spot in `checks.tight_spots` is marked (22 today).
- Every module with `hv: true` in Plinth 45 has a placed part and is marked in the high-voltage overlay; the build fails otherwise.
- Heat totals in the plan equal the supply roll-up's totals (E7).
- The two collected designs show a block plan whose caption says "footprints only, not a layout".
- Screenshot review: Plinth 45 × two levels × four overlays × two widths; the two block plans.

**Size** M. **Depends on** Phase 2 (modules placed), Phase 3 (heat, voltages).

## Phase 5. Bench v2: build, change, compare, list

**Scope**

- Start from a design, a module or blank (SPEC 2.2). The blank flow uses `Bench.recommend` for the output stage, then proposes drivers by the grid swing needed.
- Edit in place: click a cell, change parameters, or swap for a module with the same ports.
- Variants A, B, C in the link; stats as a table with differences; overlays in plots; keep, export and import (SPEC D9).
- Operating-point map restyled (SPEC 4.6), linked to the curves view; the sweep sliced so the page stays responsive; E1 (faster solve).
- Parts list by module with CSV export.

**Acceptance**

- E1 agrees on every sweep and existing test with today's engine to 1e-6, and with a fine bisection to 1e-7 (the proof of concept measured 3.2e-7 and 2.5e-8).
- `Bench.recommend` at the default 18 steps no longer blocks the page for more than 50 ms at a stretch, also with the CPU slowed four times. Measure it in the e2e run with long-task timing.
- A link with three variants reopens all three, at 1280 and 390 px.
- From blank, a 45 or 300B output stage with a transformer load reaches a complete, modelled chain in at most six choices.
- The parts list for Plinth 45 equals the record's present `parts` plus the supply module's lines, with quantities per channel and per valve right.
- Screenshot review: bench with one and with two variants; the operating-point map before, during and after a sweep; both widths.

**Size** L. **Depends on** Phases 2 and 3. Independent of Phase 4.

## Phase 6. Engine depth

**Scope**

- E4 high-frequency corner; E5 frequency-dependent plate loads; CCS board module with its open view and behaviour plot.
- E8 pentode drivers, with one fitted pentode and held-out rows.
- E9 300B refit with reduced-drive rows; the tube page shows held-out error by drive level.
- E11 netlist export (SPEC D15).
- E15, added after the Workshop: the operating point moves under drive along the stage's DC path (SPEC section 5), checked against ngspice on every design.
- E16, added after the first merge: grid current past the clip (SPEC section 5), Koren's grid diode loading what drives it and the cathode, and its mean moving the bias (blocking), checked against ngspice on every design at 130 % of the clip.

**Acceptance**

- Each extension reproduces its known number (SPEC section 5 table).
- The 300B note "optimistic below full drive" is replaced by measured held-out errors at three drive levels.
- The exported Plinth 45 netlist, run once by hand in ngspice, gives gain within 0.1 dB and H2 within 1 dB of the bench; the result is stored as numbers in a test fixture.
- Screenshot review: CCS module page; a design with a CCS-loaded stage; the 300B tube page.

**Size** L. **Depends on** Phase 2. Can run beside Phases 4 and 5.

## Phase 7. Content: parts bank and designs

**Scope**

- The 11 stub parts get facts from makers' sheets (each source checked for robots and terms first; nothing from diyAudio except pages the owner saves by hand).
- Parts the supply module names but the bank lacks: 5AR4/GZ34, film capacitors, the HV transformer.
- Further designs, each as a format 2 record with its modules, claims and a block plan.

**Acceptance**

- No part with "to check" is used as the basis of a module's model number.
- Every new design passes the build's claim checks or carries a `bench_note`.
- Screenshot review: each new or changed part and design page, both widths.

**Size** ongoing; each design about S to M. **Depends on** Phase 2.

---

## Order and dependencies at a glance

```
0 Foundations ─► 1 Design page ─► 2 Modules ─► 3 Supply ─► 4 Layout
                                      │            └─────► 5 Bench v2
                                      ├─► 6 Engine depth
                                      └─► 7 Content (ongoing)
```

## What is deliberately not in this plan

- A Rust or WASM engine, or a Rust interface. SPEC D1 decided against both after measurement (`wasm-poc/RESULTS.md`). In every browser measured, the same Rust in WebAssembly was slower than JavaScript; the gain is in the algorithm (E1).
- An embedded circuit simulator, 3D for new designs, live prices, an in-app AI (SPEC D15).
- A schematic editor (SPEC D6).
