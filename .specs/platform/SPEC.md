# SET amp designs, platform v2: specification

Status: draft for the owner's review. Written 2026-12-19 against branch `platform-v1`.
Companion files: `PLAN.md` (build order) and `prototypes/` (four pages and an index that run on the real engine and records; open `prototypes/index.html`).

This spec answers three asks from the owner:

1. Very good visualisation and animation of circuit, curves, operating points and internal layout.
2. Component-wise designs: reusable modules such as a CCS board, a common power supply, a Coleman filament regulator.
3. Whether "swasma" (later "WASIMA", "uses Rust", "better than JavaScript") is worth using for the browser app.

Everything agreed for v1 stays: public repo, MIT code and CC BY-NC-SA 4.0 content, the SET rule, a static app that works from `file://` and on a phone, every number names its source, collected designs hold facts plus our own drawing plus a link, every design shows its highest voltage, and the source rules (no diyAudio fetching).

---

## 1. Decisions for the owner

Each decision has options, a recommendation and the reason. Decisions 1 to 6 shape the build; 7 to 12 confirm design rules the prototypes already follow; 13 to 15 are findings and later proposals.

### D1. "swasma" / "WASIMA": Rust compiled to WebAssembly, or JavaScript?

**How the word was read.** No product called "swasma" or "wasima" turns up in web searches. The nearest real things are WebAssembly toolchains (SwiftWasm, Flutter's "skwasm" renderer). With the owner's later hints ("uses Rust", "to write the browser app", "better than JavaScript") the reading is: **WebAssembly (WASM), with the code written in Rust**. If the owner meant something else, this section is the one to correct.

**Options.**

| | Option | What changes |
|---|---|---|
| a | Rust for the numeric engine only, compiled to WASM, called from the present JS and SVG interface. Includes the "ngspice compiled to WASM" route for general circuit simulation. | `app/bench.js` (or its hot path) is rewritten in Rust. The interface stays as it is. |
| b | The whole app in a Rust web framework (Leptos, Dioxus, Yew, or egui). | Everything is rewritten. |
| c | Stay with plain JavaScript; fix the one slow routine by a better algorithm. | Nothing is rewritten. |

**Decision: (c), plain JavaScript, with the faster algorithm (E1). No Rust and no WebAssembly, for the engine or the interface.** This was settled by measurement. The proof of concept in `.specs/platform/wasm-poc/` translated the one slow call, the operating-point sweep, into Rust line for line. It compiled that to WebAssembly and to native code, and timed every version against today's JavaScript in Chrome, in WebKit (Safari's engine, which every iPhone browser uses) and in Node. The full results are in `wasm-poc/RESULTS.md`; open `wasm-poc/poc.html` to rerun the browser half.

| Plinth 45 output stage, "Suggest operating points" | Chrome | WebKit | Chrome, CPU slowed 4× |
|---|---|---|---|
| JavaScript, today | 622 ms | 538 ms | 2617 ms |
| **JavaScript, faster algorithm (E1)** | **33 ms** | **35 ms** | **140 ms** |
| Rust in WebAssembly, today's algorithm | 1791 ms | 1816 ms | 7545 ms |
| Rust in WebAssembly, faster algorithm | 63 ms | 63 ms | 264 ms |

Every version gives the same numbers, to 3e-7, which is the present solver's own resolution.

WebAssembly loses because this engine's time goes into `exp`, `log` and `pow`. WebAssembly has no instructions for these, so Rust brings its own versions. The browser's built-in versions, which JavaScript uses, are faster: `pow` takes 5.6 ns against 17.5 ns in Chrome. Even native Rust, which no browser can run, does the faster sweep in 30.6 ms against Chrome's 33.3 ms. The gain is in the algorithm, and that is already written and checked in JavaScript (`recommendFast` in `wasm-poc/engine-tight.js`).

This agrees with the spec author's reading before the proof of concept: (c) for now, (b) not at all. Nothing else in this spec depended on the answer, because the engine sits behind one small API (section 6.1).

Revisit only in two cases: to reuse existing native code such as ngspice (D15), or for numerics that the faster algorithm cannot bring under the page budget. Measure first with the proof of concept's harness, in Chrome and WebKit.

### D2. Modules become their own kind of record

- **Option A:** keep modules as entries in the parts bank with a `kind` (today: the Coleman regulator, the Bartola gyrator, the Bartola source follower and the Salas SSHV2 live in `data/parts/`).
- **Option B (recommended):** a new record type in `data/modules/`, with ports, parameters, a model, checks, a parts list that links into the parts bank, and a footprint. The four parts that are really modules move there; their part records stay as short stubs that point to the module, so existing links keep working.

Reason: a part is something you buy and has facts. A module is something you design with: it has ports, a model the bench runs and numbers it must reproduce. Mixing them makes both records vague.

### D3. Design records move to format 2 (designs are composed of modules)

- **Option A:** keep format 1 and let the app guess modules from free text (`"how": "5AR4 / GZ34 rectifier, then C-L-C-L-C ..."`).
- **Option B (recommended):** format 2, in which stages, supplies and filaments name the modules they use (section 4.5). `tools/build.js` converts the three format 1 records once; `Designs.toChain` keeps its signature, so the bench and its tests do not change.

Reason: supply, ripple, heat and the parts list can only be computed if the record says which module is where. Three records is a cheap moment to change the format.

### D4. Power supply and ripple are modelled in the bench, in plain JavaScript

- **Option A:** leave supplies as text (v1).
- **Option B (recommended):** a small time-stepped model of rectifier plus filter (prototype C runs one: 60 000 steps, redone on every slider move), then ripple carried to the output as hum.
- **Option C:** embed a general circuit simulator (ngspice in WASM). See D15.

Reason: the rectifier-and-ladder problem is five state variables. It does not need a general simulator, and the prototype already reproduces the hand-solved ladder to within 1 dB.

### D5. Internal layout: a 2D plan view for every design; 3D stays with Plinth 45

*Since 2026-12-22 there is a 3D bench for every design as well, built from its record with no modelling by hand (GAME.md, section 27). The plan view stays: it prints on one sheet.*

- **Option A:** 3D for every new design.
- **Option B (recommended):** every design gets a plan view (prototype D). Designs with a full part list (`data/model.json` today) draw from it; other designs get a block plan built from module footprints. The three.js viewer stays as Plinth 45's own page and is not loaded by the app.

Reason: the plan answers the building questions (signal order, where the high voltage is, heat, tight gaps), prints on one sheet and costs about 23 KB of page code. The viewer is 2.2 MB and needs a hand-built model per design.

### D6. The schematic is generated from the record, as a row of module cells; there is no schematic editor

- **Option A:** a free-form schematic editor (drag parts, draw wires).
- **Option B (recommended):** the drawing is generated: one cell per module, in signal order, each cell drawn by its module kind (prototype A). Changing the design means changing a module or a value, not moving wires.

Reason: this is what makes "try a design very quickly" true, keeps drawings consistent, and re-flows on a phone. A free editor is a large project and produces designs the bench cannot model.

### D7. Colour: keep dark and brass; give three more hues one fixed meaning each

- Brass: the signal, and the thing you chose (the one accent).
- Red (the present "amber", `#e07a5f` and its soft form): hazard only. High voltage, heat, a stage at its limit, the safety note.
- Blue (`#7fa6c9`): supply and standing (DC) current, and the load line.
- Green (`#8fcfab`): a number checked against its source, data-sheet points, clearances.

Recommendation: confirm. Wires and labels above 60 V are red in every schematic. The rule of thumb for a reader: brass is music, blue is supply, red can hurt you, green is verified.

### D8. Stay framework-free and build-free for the app

- **Option A:** adopt a JS framework and a bundler.
- **Option B (recommended):** keep classic scripts loaded by `<script src>`, with `tools/build.js` as the only build. Add files: `app/kit.js` (clock, glyphs, wires, scopes), `app/views/*.js`.

Reason: the app's state is one chain and one clock. Classic scripts are what make `file://` work in Chromium (module scripts and `fetch` do not load from `file://`). The prototypes show the visual language needs no library.

### D9. Compare versions: variants live in the link and in the browser's local storage

- **Option A:** accounts and saved designs on a server (ruled out by the static rule).
- **Option B (recommended):** a design opened in the bench can hold up to three variants (A, B, C). The link carries all of them. "Keep" stores a named setup in local storage; "Export" downloads a format 2 record; "Import" reads one.

Reason: no server, and a link remains the way to share.

### D10. Third-party boards are modelled by their published behaviour and are never drawn open

For the Coleman regulator, the Salas SSHV2 and the Bartola boards: the module record holds published facts, ratings, a behavioural model (for example "constant current, needs so many volts of headroom"), our block drawing and a link. The "open" view is only for generic circuits and our own. Recommendation: confirm. This applies the existing "never copy a schematic" rule to modules.

### D11. Glyph convention: curves inside glyphs only

Wires and connectors are straight, horizontal or vertical, with no exceptions; the prototype's `Kit.wire` logs an error for a slanted wire and the tests fail on any console error. Glyphs keep the shapes the owner's own sheets use: a circle for a valve's envelope, half-circles for a winding's turns, IEC boxes for resistors. Recommendation: confirm. The alternative (boxes for inductors too) is stricter but harder to read.

### D12. Phones: drawings are laid out again, not shrunk and not scrolled sideways

Every figure is drawn at its real pixel width (`Kit.fit`). A schematic breaks into rows, with a flag naming each net where a row ends and the same flag where the next row picks it up. Plots move their side panels underneath. Type never goes below 11 px. Recommendation: confirm; this replaces v1's sideways scrolling.

### D13. Finding: the supply model gives 330 V where the Plinth 45 record says 310 V

With three assumed values (60 Ω per half winding, a 5AR4 drop of 17 V at 225 mA, 160 Ω per choke), prototype C's model settles at 330 V and 96 mA. The record's 310 V is itself an estimate. Options: (a) read the Hammond 158M and GZ34 sheets and get the transformer maker's winding resistance, then re-run (recommended); (b) keep 310 V and note the gap. The prototype's check table shows this row as "differs" on purpose.

### D14. Finding from the plan view: 6.8 W of regulator heat 3 mm from each 45 socket cup

Each Coleman regulator burns (7 V raw − 2.5 V) × 1.5 A = 6.75 W on the plinth side wall, 3.0 mm from the 45's socket cup (`checks.tight_spots`), inside a closed plinth that already holds about 46 W. Not a decision for the platform; a point to look at in the Plinth 45 design. The plan view exists to make such things visible.

### D15. Later proposals (the owner left these out of v1)

| Proposal | Recommendation | Reason |
|---|---|---|
| In-browser general circuit simulator | **No embedded simulator. Offer "Export netlist" (a text file for ngspice or LTspice) instead.** Revisit only if D1 ends in favour of WASM and a real need appears (feedback loops, odd topologies). | The designs in scope are chains of stages. The bench models them directly and shows its sources. A general simulator adds megabytes, a second set of tube models and answers nobody has checked. An exported netlist gives an independent check at almost no cost. |
| 3D layout for new designs | Later, and only as an automatic "blocks in 3D" from footprints. | See D5. |
| Live prices | No. Keep a dated price field typed in by hand, with its source. | A static site cannot fetch prices, and sellers' terms usually forbid scraping. |
| In-app AI | No. | No server and no accounts. A "copy this design as text" button serves the same need: the owner can paste it into any assistant. |

---

## 2. Users and jobs

| Who | Wants to | Flow |
|---|---|---|
| The owner, designing | Try an idea fast: swap a valve, an operating point, a load, a supply, and see gain, power, distortion, hum, heat, highest voltage | Bench |
| A builder | Understand a design before building it: what connects to what, where the voltage is, what to buy | Design page: schematic, layout, parts list |
| A learner | See why a triode stage behaves as it does | Curves view with the moving point; schematic with scopes |
| A reader of the library | Compare known designs on equal terms, with sources | Library, design pages, the "author's numbers against the bench" table |

### 2.1 Information architecture

```
Home
Library ............ designs, filterable (type, output valve, coupling, modules used)
  Design ........... one design: Overview · Circuit · Curves · Supply · Layout · Parts · Sources
Designers .......... the designers we follow (§3.6): their designs, boards, checked stages, what waits, reports; the bar last
Bench .............. a working copy of a design, or a chain built from modules; variants A/B/C
Modules ............ the catalogue, by kind
  Module ........... closed · open (ours and generic only) · behaviour · checks · parts · used in
Tubes / Tube ....... as v1, with the curves view
Parts / Part ....... as v1; module-like parts point to their module
```

Routes stay hash-based (`#/design/plinth-45/circuit`, `#/module/bplus-valve-clclc`, `#/bench?...`). The design page becomes sections on one long page with a section list that stays in view; each section is also a route, so a link opens at the right place.

### 2.2 The main flows

**Start.** Three ways into the bench:

1. From a design: "Open in the bench" copies the record into a working chain (as v1).
2. From a module: "Use in a new chain" starts a chain with that module and the bench asks for the rest (for a supply module: "which stages does it feed?").
3. Blank: pick an output valve, then a load; the bench proposes an operating point with `Bench.recommend`, then offers driver stages that can swing the grid voltage needed.

**Change.** Click a cell in the schematic. A panel opens for that module: its parameters (sliders and number fields), and "Swap for…" listing modules with the same ports (for a cathode bias: resistor and capacitor, LED, SiC diodes, fixed bias). Every change re-runs the bench; the schematic, curves, stats and supply follow.

**Compare.** "Keep as B" freezes the present setup. Stats then show A and B side by side, as a table with a difference column; plots overlay B as a thin grey line under A's brass one (the same "reference" treatment as the pure-tone trace in prototype B). The link holds both.

**Read the result.** In this order, top to bottom: the safety line (highest voltage, computed), the stat strip (gain, power before clipping, distortion at the chosen level, output impedance, low corner, hum, current), which stage limits and why, then the drawings.

**Parts list.** Each module contributes its parts, multiplied by channels and by "one per valve" rules. The list groups by module, links each line to the parts bank, marks lines that are "to choose" or "to check", and exports as CSV. No prices are fetched.

---

## 3. The module system

### 3.1 What a module is

A module is a sub-circuit with named ports that a design can use more than once. It carries:

- **ports**: where it connects, and what each port can stand;
- **parameters**: the values a designer may change, with ranges;
- **a model**: what the bench computes for it, in one of a few model kinds the engine knows;
- **checks**: known numbers the model must reproduce before the module may be used in a recommendation;
- **a parts list** with links into the parts bank;
- **a footprint**: size, heat, whether it carries high voltage, clearance wanted;
- **reports**: what named designers say about it, in our words, with a link (same shape as in part records);
- **drawings**: a closed block always; an open view only for generic circuits and our own (D10).

### 3.2 Record schema (`data/modules/<id>.json`)

Field names keep the v1 habit of carrying their unit (`r_ohm`, `c_uF`, `l_h`, `v`, `mA`, `w`).

```json
{
  "id": "bplus-valve-clclc",
  "name": "B+ supply: valve rectifier, C-L-C-L-C",
  "kind": "supply",
  "origin": { "type": "ours" },
  "summary": "Full-wave valve rectifier into a capacitor-input filter with two chokes.",

  "ports": [
    { "id": "ac",  "kind": "ac-in",  "label": "HV winding", "centre_tapped": true, "limits": { "v_rms_max": 450 } },
    { "id": "out", "kind": "dc-out", "label": "B+" },
    { "id": "gnd", "kind": "ground", "label": "0 V" }
  ],

  "params": [
    { "id": "c1_uF",   "label": "First capacitor",  "default": 10,  "min": 4.7, "max": 47,  "limit_note": "the rectifier's data sheet caps this" },
    { "id": "l_h",     "label": "Each choke",       "default": 10,  "min": 2,   "max": 20 },
    { "id": "c_uF",    "label": "Later capacitors", "default": 100, "min": 22,  "max": 220 },
    { "id": "rectifier", "label": "Rectifier", "default": "5ar4", "choices": ["5ar4", "6by5ga", "sic-diodes"] }
  ],

  "model": {
    "kind": "rectifier-ladder",
    "rectifier": { "law": "three-halves", "v": 17, "a": 0.225 },
    "winding_r_ohm": 60,
    "choke_dcr_ohm": 160
  },
  "basis": {
    "model.rectifier":      { "status": "assumed", "note": "GZ34: 17 V at 225 mA per diode; to read from the sheet" },
    "model.winding_r_ohm":  { "status": "assumed", "note": "transformer not ordered" },
    "model.choke_dcr_ohm":  { "status": "assumed", "note": "Hammond 158M, parts bank says to check" }
  },

  "ratings": { "v_max": { "rule": "ac.v_rms * 1.414", "note": "first capacitor with no load" } },

  "checks": [
    { "kind": "ladder_attenuation_db", "between": ["c1", "c3"], "against": "hand", "tolerance": { "dB": 1 } },
    { "kind": "ripple_c1_vpp", "against": "I / (2 f C)", "bound": "below", "tolerance": { "rel": 0.4 } },
    { "kind": "dc_out_v", "value": 310, "at": { "load_mA": 90 }, "source": "plinth-45", "tolerance": { "rel": 0.05 } }
  ],

  "bom": [
    { "ref": "V1", "role": "rectifier", "spec": "5AR4 / GZ34", "qty": 1, "per": "amp" },
    { "ref": "C1", "role": "first capacitor", "spec": "film, {c1_uF} µF, 500 V or more", "qty": 1, "per": "amp" },
    { "ref": "L1, L2", "role": "chokes", "part": "hammond-158m", "qty": 2, "per": "amp" },
    { "ref": "C2, C3", "role": "later capacitors", "spec": "film, {c_uF} µF, 500 V or more", "qty": 2, "per": "amp" }
  ],

  "footprint": { "w_mm": 180, "d_mm": 120, "h_mm": 110, "mount": "chassis", "hv": true,
                 "heat_w": { "rule": "model" }, "keep_out_mm": 5 },

  "inside": { "drawer": "rectifier-ladder" },
  "reports": [],
  "status": "to_check",
  "checked": null,
  "notes": ["Capacitor ESR, mains sag and the valve's warm-up are left out."]
}
```

Rules the build enforces (`tools/build.js`):

1. **Every number in `model` has a `basis` entry**: a source id from the record's `sources`, or `"status": "assumed"` with a note. Assumed values show an "assumed" tag wherever the module's results appear (prototype C does this), a design's output impedance included when its last stage takes it from the module's own terminal (a gyrator board, a follower): `Designs.outAssumed` gives the note, and library rows, design pages, the bench and the Workshop show it.
2. **A module with a failing check is marked "differs"** and cannot be the reason for a recommendation, as with design claims in v1 (a `bench_note` can explain a known gap).
3. **`origin.type`** is `ours`, `generic` (a textbook circuit) or `third-party`. A third-party module must have `origin.designer`, `origin.url` and `origin.terms`, and must not have `inside`.
4. **Ports are typed**, and a design may only connect ports whose kinds match (section 3.5).
5. **`bom` lines** have either `part` (an id in the parts bank) or `spec` (a generic description, shown as "to choose").

Port kinds: `signal-in`, `signal-out`, `plate` (a module that loads a plate), `cathode` (a module that sits in a cathode leg), `grid` (drives a grid), `filament` (a pair), `dc-in`, `dc-out`, `ac-in`, `ground`.

Module kinds: `supply`, `regulator`, `filament`, `plate-load`, `bias`, `coupling`, `buffer`, `input`.

### 3.3 First catalogue

"Depth" is what the bench computes. "Checked against" is the known number each module must reproduce. Items marked † need a maker's sheet or note to be read first, under the source rules.

| Module | Kind | Ports | Model depth the bench needs | Checked against | Open view |
|---|---|---|---|---|---|
| **B+ supply: valve or SiC rectifier, C-L-C or C-L-C-L-C** (ours / generic) | supply | ac-in, dc-out, ground | Time-stepped: rectifier law (three-halves power for a valve, fixed drop plus resistance for SiC), winding resistance, each L with its copper, each C. Gives DC out, ripple at each node, rectifier peak current, switch-on curve, no-load peak, heat. | The same ladder solved by hand at twice mains frequency (within 1 dB); ripple at C1 below I/(2fC); Plinth 45's 310 V at 90 mA (see D13); the record's 420 V safety figure; one reference case from Duncan Munro's PSUD2, run once by the owner and stored as numbers (not as a picture). | yes |
| **Shunt regulator (Salas SSHV2 type)** (third-party) | regulator | dc-in, dc-out, ground | Behavioural: set voltage, shunt current, output impedance (Ω), minimum input above output, heat in the series and shunt halves. Ripple at its output = input ripple × rejection. | The 26 preamp record: 260 V in, 165 V out, 25 mA shunt, 6 mA load. Heat by arithmetic: (260 − 165) V × 31 mA = 2.9 W series, 165 V × 25 mA = 4.1 W shunt. Rejection and output impedance † from the designer's published figures. | no |
| **Filament regulator (Coleman type)** (third-party) | filament | dc-in (raw), filament | Behavioural: constant current into the filament, minimum raw voltage above filament voltage †, heat = (raw − filament) × current, hum injected taken as nil with a note. | Plinth 45: 2.5 V 1.5 A from 7 V raw gives 6.75 W. 26 preamp: 800 mA from 16 V raw with 8 V across the 10 Ω filament-bias resistor. Minimum headroom † from the maker's application note. | no |
| **Filament supply, LM317 type** (generic) | filament | dc-in, filament | Constant current: I = 1.25 V / R. Dropout about 3 V. Heat = (raw − filament − 1.25) × I in the regulator plus 1.25 × I in the resistor. | The LM317 data sheet's reference voltage and dropout †; for 1.5 A, R = 0.83 Ω. | yes |
| **Constant-current plate load (CCS board)** (generic: cascode of depletion MOSFETs) | plate-load | dc-in, plate | Dynamic resistance and output capacitance give the load against frequency; minimum voltage across it; heat = volts across × current. The stage's gain tends to µ, the load line goes flat. | Stage gain within 2 % of µ × R / (R + ra) with R = dynamic resistance; with a 26, gain approaches the sheet's µ of about 8. Device figures † from the MOSFET sheets. | yes |
| **Gyrator / hybrid mu-follower (Bartola board)** (third-party) | plate-load | dc-in, plate, signal-out | As v1's `mu-follower` load: dynamic resistance, output resistance, sets the plate voltage. Adds heat and minimum voltage across. | The 300B record's driver stage gain, 37 dB (already a claim in the record). The article gives no dynamic resistance; the assumed 1 MΩ and 100 Ω stay flagged. | no |
| **Source follower (Bartola board)** (third-party) | buffer | grid-side in, grid out, dc-in ± | As v1's `follower`: gain, output resistance, input resistance, standing current. Adds heat. | Output resistance against 1/gm † from the MOSFET sheet at 15 mA, plus the 330 Ω stopper. | no |
| **Cathode bias: resistor and capacitor** (generic) | bias | cathode, ground | Already in v1: bias voltage, the low-frequency shelf. Adds resistor heat and capacitor voltage rating. | Plinth 45: 1.75 kΩ × 30 mA = 52.5 V against the bench's −51.9 V; the shelf formula in `Bench.lowElements`. | yes |
| **Cathode bias: LED or SiC diodes** (generic) | bias | cathode, ground | Forward voltage at the stage current and dynamic resistance (acts as a small unbypassed resistor). | Three C3D02060 at 10 mA † from the Wolfspeed sheet against the bench's bias for a D3a at 200 V, 10 mA. | yes |
| **Fixed bias** (generic) | bias | grid return, dc-in (negative) | Bias voltage, ripple on the bias rail reaches the grid directly. | 300B record: −76 V (already a claim). | yes |
| **Interstage transformer coupling** (generic, part-specific values) | coupling | plate, dc-in, grid, ground | Already in v1: ratio, copper, primary inductance, damping. Adds leakage inductance and winding capacitance for the high-frequency corner. | Lundahl sheets: ratio and copper (in the records); frequency range † from the sheet. | yes |
| **Output transformer coupling** (generic, part-specific values) | coupling | plate, dc-in, signal-out, ground | As interstage, with taps. | Plinth 45's output impedance claims (14 Ω, 55 Ω: both agree in v1). | yes |
| **Input and volume control** (generic) | input | signal-in, signal-out | Source resistance seen by the first grid against position; with the grid's input capacitance gives a high-frequency corner. | Worst case at −6 dB position: a quarter of the pot's value. | yes |
| **Dropper and decoupler (R-C)** (generic) | supply | dc-in, dc-out, ground | Voltage drop = R × current, ripple rejection of the R-C, resistor heat. | Plinth 45: 7.5 kΩ × 13 mA = 97.5 V, 310 → 212 V against the record's 210 V. | yes |

### 3.4 Module pages and cards

Prototype C is the module page. In order:

1. Header: name, kind, ports, where used, model kind, status.
2. Safety line, computed from the model.
3. Parameters (sliders) and a stat strip.
4. **Closed**: the board glyph with its ports, as a design sees it.
5. **Open** (ours and generic only): the circuit from the shared glyphs, with a scope under each node on one clock.
6. **Behaviour**: one or two plots chosen per model kind (supply: ripple by node, switch-on; plate load: impedance against frequency and the load line it makes; bias: voltage against current).
7. **Checked against**: known number, model's number, verdict.
8. **Parts**, linked into the parts bank.
9. **What this model assumes**: every assumed value with its note.
10. Reports from designers, in our words, with links.

A **module card** (in the catalogue and in "Swap for…" lists) is not a boxed card. It is a row: the board glyph at the left, name and kind, three numbers chosen per kind, and the status tag, on a soft tint.

### 3.5 How a design composes modules (design record, format 2)

A design is a signal chain, plus supplies, plus filaments, plus a layout. Stages keep their v1 fields; what was free text becomes references.

```json
{
  "format": 2,
  "id": "plinth-45",
  "channels": 2,
  "input": { "use": "input-volume", "params": { "r_ohm": 10000 }, "part": "khozmo-attenuator" },

  "stages": [
    { "label": "Driver", "tube": "c3g", "va_v": 200, "ia_mA": 13,
      "bias": { "use": "cathode-rc", "params": { "r_ohm": 250, "c_uF": 1000 } },
      "load": { "use": "interstage-transformer", "part": "lundahl-ll1692a",
                "params": { "ratio": 3.5, "rp_ohm": 690, "rs_ohm": 49, "lp_h": 95, "damping_ohm": 15000 } },
      "heater": { "feed": "heater-6v3" },
      "feed": "c3g-feed" },
    { "label": "Output", "tube": "45", "va_v": 250, "ia_mA": 30,
      "bias": { "use": "cathode-rc", "params": { "r_ohm": 1750, "c_uF": 220 }, "part": "vishay-rh10" },
      "load": { "use": "output-transformer", "part": "lundahl-ll2765", "params": { "rp_ohm": 150, "lp_h": 64, "taps": [ ... ] } },
      "filament": { "feed": "fil-45" },
      "feed": "bplus" }
  ],

  "supplies": [
    { "id": "bplus", "use": "bplus-valve-clclc", "params": { "c1_uF": 10, "l_h": 10, "c_uF": 100 },
      "from": { "winding": "300-0-300 V, 150 mA" }, "per": "amp" },
    { "id": "c3g-feed", "use": "rc-decouple", "params": { "r_ohm": 7500, "c_uF": 100 }, "from": "bplus", "per": "channel" },
    { "id": "fil-45", "use": "coleman-filament-regulator", "params": { "a": 1.5, "raw_v": 7 }, "per": "valve" },
    { "id": "heater-6v3", "use": "dc-heater-regulated", "params": { "v": 6.3, "a": 0.75 }, "per": "amp" }
  ],

  "layout": { "model": "data/model.json",
              "nets": { "signal": ["amp.rcaL", "amp.attenuator", "amp.c3gL.socket", "amp.interstageL", "amp.v45L.cup", "amp.optL", "amp.jack32"],
                        "hv": { "amp.optL": 310, "amp.interstageL": 210 } },
              "place": { "fil-45": ["amp.colemanL", "amp.colemanR"] } }
}
```

From this the app derives, with no free text involved:

- the engine chain (as today);
- the supply tree: who feeds whom, the current in each branch, the voltage at each node, ripple at each node, hum at the output;
- **the highest voltage and where it is** (today typed by hand in `max_voltage`; the typed value stays as a check against the computed one);
- heat per module and per box;
- the parts list.

**Today's three records in the new form**

| Design | Chain | Bias | Loads and coupling | Supplies and filaments | New modules needed |
|---|---|---|---|---|---|
| Plinth 45 (ours) | input-volume → C3g → 45 | cathode-rc ×2 | interstage-transformer (LL1692A), output-transformer (LL2765, two taps) | bplus-valve-clclc → rc-decouple (C3g); coleman-filament-regulator per 45; dc-heater-regulated (C3g) | none beyond the catalogue |
| Bartola 26 preamp Gen3 | 26 | filament-bias (10 Ω in the filament return: a variant of cathode bias, unbypassed) | output-transformer used as a line output (LL2745) | raw supply (not described by the author: recorded as "260 V raw, source not given") → shunt regulator (Salas SSHV2); coleman-filament-regulator at 800 mA from 16 V | `filament-bias` as a bias module |
| Bartola 300B SE V04 | D3a → source follower → 300B | sic-diode bias (3 × C3D02060); fixed bias (−76 V) | gyrator (Bartola board) with capacitor coupling; output-transformer (Naydenov, two taps) | B+ with 6BY5GA damper diodes and film capacitors (bplus module with `rectifier: 6by5ga`; filter values not all given, so parameters are part "from the article", part "not given"); −200 V bias supply and regulator; +25 V follower supply; filament and heater regulators | `capacitor-coupling` as a coupling module; a `bias-supply` module |

Where an author does not give a value, the parameter is recorded as `"not given"` and the module's results for that design are shown as "not modelled", exactly as v1 treats claims.

---

### 3.6 Designers we follow (`data/designers/<id>.json`, added 2026-12-20)

The owner trusts a few experienced builders more than the forum at large, and wants the library to hold their proven work. A designer record holds:

- `id`, `name`, `short` (a handle such as "Bartola", or null), `summary`, `where` (places with a title and a url, null when the address is not known), `reading` (how we may read their work: robots, terms, the saved-pages rule for diyAudio);
- `match`: the names their other records go by. `Designers.gather` (app/designers.js) finds by these their designs (`designer.name` or `.org`), their boards (`origin.designer`), their parts (`maker`, or a part that carries their board) and every report in their name;
- `stages`: single stages from their posts, given as the drawing gives them (rail, plate and cathode resistors, bypass, grid leak, coupling capacitor, next grid's resistor) with their own figures in `stated` (plate to ground, current, cathode). A directly heated valve biased by a resistor in its filament's return gives `filament_bias` instead of a cathode resistor (that resistor, the filament's current and voltage, and the raw supply its regulator runs from); `stated.cathode_v` is then the filament's lower end, and the plate is measured from its mid-point. `Designers.stageRecord` makes a one-stage line record; `Designers.check` solves it from its parts (E13) and sets the bench's figures beside theirs. A stage agrees when its current and its plate voltage both land within 10 % of theirs (`Designers.TOL`): behind a high plate resistor a small step of current is a large one at the plate, so the current alone can hide a gap. The build fails a stage that does not agree and has no `bench_note`; the page tags it "differs" and shows the note under its table. Each stage opens in the Workshop at `#/workshop?stage=<designer>:<stage>`, working its point out from its parts;
- `waiting`: what of theirs is known and not collected, each with why (a model missing, short of the bar, a page to save) and, when known, its link and the facts read so far;
- `reports`: what they say about valves and parts, in our words, with where and a link (null when the thread's address is not known); `tubes` ties a report to valve pages, which show it under "What designers report";
- `sources`: the posts the stages and reports come from.

The bar for a collected design, shown at the end of `#/designers` after the designers: it was built, not only planned; it can be rebuilt from what was published (every part that sets a voltage or a current, and those voltages and currents); the bench, run from those parts, lands on the designer's own figures or the design's page says why not; and its designer has a track record of finished builds, measured figures counting for more than simulated ones. Sound opinions stay reports and never make a design. No record anywhere carries a contact address: the build fails any data file that holds one.

## 4. The visual and animation language

### 4.1 Principles (all visuals)

1. **Motion explains.** Three things move, and nothing else: marks along a wire (flow), a cursor on a waveform (phase), and a point on a curve (state). No fades for their own sake, no entrance effects.
2. **One clock.** Every moving thing on a page reads one phase, 0 to 1 over one cycle of the test tone (or one mains cycle on a supply page). This is what keeps the input sine, the point on the curves, the output trace and the scopes in step. `Kit.clock` in the prototypes: a single `requestAnimationFrame` loop, subscribers called with the phase.
3. **Static first.** Every figure must make its point with the clock stopped. With `prefers-reduced-motion` the clock starts stopped; a scrub control steps through the cycle by hand. Pressing Play is the user's own choice and is respected.
4. **Label directly.** No legends. Values sit beside their marks. Units are always written.
5. **Alignment law.** The page is one column. Every block in it runs from the column's left edge to its right edge. Narrower content sits in a 12-column grid so something always holds the right edge. No `margin: auto`, no `max-width` on blocks. The column itself is centred by padding (`padding-inline: max(28px, (100% − 1124px) / 2)`), so no block needs a margin. Spacing: 8, 16, 24, 32, 48, 64 px only.
6. **Few rules, no underlines.** Blocks are separated by space and by soft tints (`#1c1d21`, `#222327` on `#17181b`). Tables use alternating tints. Links are brass, not underlined.
7. **Straight wires.** See D11.
8. **Drawn at real size.** See D12.

### 4.2 Timing and easing

| Motion | Value | Why |
|---|---|---|
| Test-tone cycle | 3.6 s per cycle | Slow enough to follow a point by eye; fast enough to see a cycle as one thing. |
| Flow marks on a signal wire | 40 px/s, constant, linear | Direction and path only. Amplitude is the scopes' job. |
| Flow marks for standing current | 14 px/s + 1.5 px/s per mA | 30 mA visibly outruns 13 mA. Linear. |
| Rectifier marks | Opacity follows the diode current within the mains cycle | Shows that charging happens in pulses. |
| Value changes after a control moves | Immediate redraw, no tween | A tween would show values the engine never computed. |
| Section changes, panels opening | 160 ms, ease-out, opacity and 8 px shift only | The only "interface" motion; off under reduced motion. |

Nothing eases along a waveform: the point's speed along the load line is the physics.

### 4.3 The shared glyph library

One drawing per kind of part, fixed in pixels (glyphs do not scale), each with documented pins. Defined once in `Kit.G` (prototype `kit.js`), used in schematics, module views and, small, inside plan-view footprints.

| Glyph | Form | Pins | Used |
|---|---|---|---|
| Triode | circle r 28; plate bar; dashed grid; cathode bar, or an inverted V for a directly heated filament | grid left, plate top, cathode or two filament legs bottom | schematic; plan (as a circle with its name) |
| Transformer | two windings facing a two-line core | primary and secondary ends | schematic, module, plan |
| Choke | horizontal winding with a core line | two ends | module, plan |
| Winding | turns between two points | two ends, optional tap | supply |
| Capacitor | two plates | two | all three |
| Resistor | IEC box, 28 × 10 | two | schematic, module |
| Potentiometer | resistor with a wiper arrow | two plus wiper | schematic |
| Diode | triangle and bar | two | supply |
| Ground | three bars | one | schematic, module |
| Jack / terminal | ring with a dot | one | schematic, module |
| **Board** | rounded box with a second line under its top edge | ports on its edges | a closed module, in every drawing |
| Flag | pointed box with a net name | one | where a row breaks; rails |

The board's double top line is the one sign for "this is a module; it opens". The same line marks module footprints in the plan view (Coleman boards, turret boards, low-voltage boards in prototype D).

To add: pentode (for drivers), MOSFET (inside generic modules), meter, switch, fuse, LED.

### 4.4 Schematic and signal chain (prototype A)

- **Purpose.** Show the circuit, what the signal does at each node, and which stage runs out of room first. Replaces v1's centred chain drawing.
- **Data.** The design record; `Bench.evaluate`; `Bench.simulate` at the chosen level (64 samples); plate waveforms from `Bench.loadLinePoint`.
- **Encoding.** One cell per module in signal order, on alternating tints, filling the full width (cell widths 3 : 5 : 5 : 5 : 5 : 3). Signal runs left to right on fixed port heights (grids at one height, plates at another), so cells always join. B+ runs along the top. Wires above 60 V are red; voltage labels above 60 V are red. Under each cell, a scope of that module's output: one cycle, own vertical scale, peak value written at its right. Beside each grid, a headroom bar from 0 V (top) to twice the bias (bottom), with the swing in use in brass.
- **Interaction.** Level slider in dB below clipping; jack (tap) choice; "Signal" or "Standing current". In the app: click a cell to edit or swap the module (section 2.2); hover a node for its DC voltage and signal level.
- **Animation.** Brass marks flow along the signal path. Scope cursors move on the shared clock, so the two inversions are visible. Headroom ticks follow the instantaneous grid voltage. In "Standing current", blue marks run from B+ through each valve to ground, faster for more current.
- **States.** Normal. At the limit: the limiting valve's envelope, its headroom bar and its scope turn red, and the stat strip says which stage and why. Not modelled: a cell whose module has no model is drawn with its board glyph and "not modelled". Editing: the chosen cell gets a brass outline.
- **Phone.** Below 1040 px the cells go two to a row, below 620 px one to a row. Where a row ends, the wire ends in a flag naming the net ("45 grid"), and the next row starts with the same flag. The rail does the same with "B+".
- **Accessibility.** The SVG has a one-sentence label. Each cell is a focusable button named "Driver: C3g, 200 V, 13 mA, gain 11.8". The stat strip is a live region. Scope values are text, not only pictures.
- **Budget.** Static layer rebuilt in under 8 ms on a level change (about 400 elements). Per frame: 4 scope cursors and 2 ticks moved by script, flows by CSS; under 0.5 ms of script.

Still to add in the build: the meter in the cathode leg, screen-grid resistors, the second channel as a faint duplicate, capacitor-coupled and follower cells (needed for the 300B design).

### 4.5 Plate curves, load line and swing (prototype B)

- **Purpose.** Show where a stage sits, how far it swings, and why the swing is lopsided (the second harmonic).
- **Data.** `Bench.plateCurrent` for the family; `Bench.loadLinePoint` for the point (128 samples a cycle); `Bench.stageDrive` for power and harmonics; data-sheet rows from the tube record.
- **Encoding.** Grey family of curves, each labelled with its grid voltage where it leaves the plot; the 0 V curve slightly stronger. Blue AC load line, labelled with its ohms. Thick brass: the part of the line in use. Dashed red: the dissipation limit, labelled in watts. Green rings: data-sheet rows. White ring: the resting point, labelled with volts, milliamps and bias. Thin dotted cross-hairs run from the resting point into two side panels that **share the plot's axes**: plate current over time to the right, plate voltage over time below. A fourth panel holds harmonics as bars in dB below the fundamental, each labelled with its percentage.
- **Interaction.** Stage choice; grid swing as a share of the room to 0 V. In the app: drag the resting point (plate voltage and current change, the bench re-runs); drag the load line's end to change the load; pick a data-sheet ring to jump to it.
- **Animation, and how the views stay in step.** From the one clock: (1) a brass curve is drawn for the grid voltage at this instant and slides across the family; (2) the point sits where that curve crosses the load line; (3) dotted guides project the point onto both axes; (4) each side panel is a chart recorder: the newest sample is at the plot's edge on the guide, older samples are further away, 1.25 cycles are kept. Under each brass trace is a grey one: the pure tone a perfectly straight stage would give. The gap between them is the distortion; the bars are that gap by harmonic. Bars change with the swing slider, not with the phase.
- **States.** At full swing the live curve and the point turn red when the grid reaches 0 V. Cut-off limit: same, at the low-current end. A tube with no fitted model: the family is not drawn and the panel says so.
- **Phone.** The plot takes the full width; the voltage panel stays under it (the axis is still shared); the current panel and the bars move below, full width.
- **Accessibility.** Label on the SVG; the stat strip repeats every number the picture shows (resting point, load, grid swing, plate swing down and up, power, H2, H3).
- **Budget.** Per frame: one 80-point curve, two 80-point traces and their references, five attributes. Under 1 ms of script. Static rebuild under 10 ms.

### 4.6 Operating-point map

- **Purpose.** Choose an operating point: power (or swing, for a driver) against distortion, for this stage's own load.
- **Data.** `Bench.recommend`.
- **Encoding.** As v1 (a scatter, the Pareto front joined) with three changes: plate dissipation is shown by the **mark's size**, not by blue-to-red colour (colour then keeps its fixed meanings); the present point is a white ring and the front is brass; the three lists (most power, least distortion, coolest) become three labelled marks on the plot instead of boxed lists beside it.
- **Interaction.** Hover or tap a point: its values appear in a line under the plot and, linked, its resting point appears as a ghost on the curves view. Click to adopt it.
- **Animation.** While the sweep runs, points appear in the order computed (it is the computation's own progress, not decoration). Adopting a point moves the resting point on the curves view directly, with no tween.
- **States.** Sweeping (points filling in, with a count); done; no valid points (says why: for example "no point within 85 % of the rating gives 1 V of bias").
- **Phone.** Square plot at full width, values line below.
- **Budget.** Up to about 400 points as SVG circles. The sweep itself is the one slow engine call today (section 6.4). It must be sliced or made faster so the page never freezes for more than 50 ms at a time. E1 brings it to 33 ms in Chrome, but 140 ms with the CPU slowed four times, so slice it as well (one plate voltage per slice).

### 4.7 Harmonics

- **Purpose.** How much distortion and of what order.
- **Encoding.** Bars, dB below the fundamental, each labelled with a percentage; H2 brass, the rest grey (prototype B). In compare mode: A's bars with B's as outlines beside them.
- **Addition.** A "by stage" strip: H2 of each stage alone as signed bars about a centre line, then the chain's H2, so cancellation between stages is visible as bars of opposite sign. Data: `Bench.distortionAt(...).alone` plus the sign of each stage's second harmonic (engine extension E10).
- **Phone.** Full width; bars keep a 28 px minimum width.

### 4.8 Power supply and ripple (prototype C)

- **Purpose.** What B+ really is under load, how clean, how high it can get, and what it costs in heat.
- **Data.** The supply module's model (section 5, E2).
- **Encoding.** Closed block with ports. Open: winding, rectifier, ladder, with red wires. Scopes under each capacitor: ripple, own scale, peak-to-peak value in brass, DC value in red. A blue scope for rectifier current. "Ripple, node by node": a log-scale slope from C1 to the last capacitor, each step labelled in dB, with green rings for the hand calculation. "Switch-on": voltage on the first and last capacitor against time, with the no-load peak as a dashed red line.
- **Interaction.** Load current, capacitor and choke values, mains frequency. In a design: these are the design's own values, and the load is the sum of what the stages draw.
- **Animation.** One mains cycle on the clock. Blue marks pass each rectifier diode only while it conducts (twice a cycle, near the peaks) and the diode fills blue. Marks through the chokes run steadily. Scope cursors share the clock, so the reader sees C1 charge in a pulse and sag between pulses while C3 barely moves.
- **On the design page.** A "Supply" section: the supply tree as a row of module blocks (supply, dropper, regulators, filament modules), each with its output voltage, current, ripple and heat; then hum at the output as a number in the stat strip.
- **States.** A value outside a rating (first capacitor above the rectifier's limit, peak current above the rectifier's rating, a capacitor's voltage rating below the no-load peak) turns that value red with the reason. Assumed model values carry an "assumed" tag.
- **Phone.** The ladder breaks into two rows with a flag.
- **Budget.** One simulation per control change. Per frame: four cursors, two opacities, two fills.

### 4.9 Module views

Covered by 3.4 and 4.8. One rule to add: the **behaviour plot is chosen by model kind**, not designed per module, so adding a module of a known kind needs no new drawing code.

### 4.10 Internal layout, plan view (prototype D)

- **Purpose.** Answer building questions: signal order and run lengths, where the high voltage is, where heat is made, which gaps are tight.
- **Data.** For Plinth 45: `data/model.json` (76 parts; shapes projected to footprints; `checks.tight_spots`). From the design record: signal order, high-voltage nets, which module sits where. Heat: plate dissipation from `Bench.evaluate`, filament power from tube records, module heat from module models.
- **Encoding.** To scale, front at the bottom, both boxes at one scale on a wide screen, each with overall dimensions and a 50 mm scale bar. Parts below the plate are solid; parts above it (output transformers under their covers, boards on the power box's shelf) are dashed outlines. Large parts carry their small glyph and a short name. Two levels: "Inside" and "From above". One overlay at a time, so the accent colour has one meaning at a time:
  - **Signal order**: a brass line with numbered stops and flow marks. It shows order, not the wire run, and the caption says so.
  - **High voltage**: parts above 60 V or on mains are tinted red and labelled with their highest voltage.
  - **Heat**: a red circle per part whose **area** follows its watts, with the number.
  - **Tight spots**: green marks with the gap in mm.
- **Interaction.** Point, tap or Tab to a part: a line under the plan gives its name, size, notes, voltage, heat and whether its size is confirmed. In the app: selecting a module in the schematic highlights its parts in the plan, and the reverse.
- **Animation.** Flow marks on the signal line only.
- **Phone.** The boxes stack; each fills the width at its own scale with its own scale bar.
- **Accessibility.** Every part is a focusable button with its name; the read-out is a live region.
- **Budget.** About 80 parts, under 400 elements; redraw under 10 ms.

**For designs without a part list**: a **block plan**. Each module's footprint is a rectangle at scale, placed by a simple rule (signal modules in a row in signal order, supply modules in a second row or a second box, valves in front of their transformers), with the same four overlays. It makes no claim to be a chassis design; its caption says "footprints only, not a layout". It does give total area, total heat and a first look at what sits beside what.

### 4.11 3D

*Overtaken by the Workshop's 3D bench (GAME.md, section 27), which loads its own cut of three.js when it first opens.*

Keep the three.js viewer as Plinth 45's own page, linked from the design page ("Turn it round in 3D"). Do not load three.js in the app, and do not build 3D for other designs in v2 (D5). If it is wanted later, the block plan's footprints plus heights extrude into boxes with no modelling work.

---

## 5. Engine extensions

Each has the visual or module that needs it and the known number it is checked against. All are plain functions added to `app/bench.js` (or a sibling file) with tests in `tests/`.

| # | Extension | Needed by | Checked against |
|---|---|---|---|
| E1 | **Faster solves.** Replace the fixed-count bisections with a bracketing root-finder that stops at tolerance: Illinois, as in `recommendFast` in `wasm-poc/engine-tight.js`. The bisections are the grid voltage (90 steps), the load-line point (64), the clipping swing (24) and the drive for power (40). Also compute the 32-point cosine and sine tables once. Measured: the sweep is 11 to 19 times faster (Chrome 622 → 33 ms). A guarded Newton step is an alternative for the load line; it was 5.7 times faster there while drafting. | Operating-point map; everything live | **Against the same bisection run to 52 and 60 halvings: 1e-7 relative.** Measured: 2.4e-9 on power; 2.5e-8 on the C3g's distortion at the reference level, a figure of order 0.01 %. **Against today's engine: 1e-6.** Measured: 3.2e-7, which is today's 24-step resolution. Every existing test passes. |
| E2 | **Supply model**: rectifier (valve law or SiC), winding resistance, C-L ladder of any length, resistive or constant-current load; steady state and switch-on. | Supply view; highest voltage; module checks | The ladder by hand (1 dB); the I/(2fC) bound; one stored PSUD2 reference case; Plinth 45's 310 V once real choke and winding figures are in (D13). |
| E3 | **Ripple to hum.** Carry supply ripple through each stage to the output: through the plate load (divider of load against ra), through the cathode and bias network, through a dropper's rejection; sum at the jack in µV and in dB below 1 mW or 1 W. | Stat strip "hum"; supply section | Plinth 45's "about 2 µV at the jack" (DESIGN.md, section 2), by the same hand method; then against the time-stepped ripple. |
| E4 | **High-frequency corner** (its separate corners replaced by the whole chain's, E32). Input capacitance of each stage (grid-cathode plus Miller: grid-plate × (1 + gain), from `capacitance_pF` in tube records) against the source resistance driving it; transformer leakage inductance and capacitance where the sheet gives them. | Stat strip "high −3 dB" (v1 says "not modelled") | A hand calculation for Plinth 45's 45 grid (190 Ω source, 7 pF × (1 + 2.6) + 4 pF); Lundahl's stated range where given. A pentode run as a triode takes the capacitances its sheet gives for that connection; where the sheet gives only the pentode's, the record holds none, the bench names the valve among what it leaves out, and the build refuses a pentode's figure on a triode. |
| E5 | **Frequency-dependent plate loads.** A CCS or gyrator as resistance in parallel with capacitance; a choke load as inductance with copper (v1 takes a choke at 1 kHz only, where its reactance stands at a right angle to the load beside it and hardly moves the gain). | CCS and gyrator modules | Gain tends to µ; the corner at 1/(2π R C). |
| E6 | **Filament and heater arithmetic.** Raw voltage needed, regulator heat, winding current. | Filament modules; heat overlay; parts list | The figures in section 3.3. |
| E7 | **Heat and voltage roll-up.** Per module, per box; highest voltage and where. | Safety line; layout overlays | Plinth 45's typed `max_voltage` (310 V; 420 V no load). |
| E8 | **Pentode drivers.** A pentode model (Koren's pentode form) with screen current, fitted like the triodes with held-out rows. | Pentode driver stages (allowed by the SET rule; a v1 gap) | Data-sheet rows of one pentode (C3g as a pentode, or EF86), held-out rows reported as for triodes. |
| E9 | **300B model at part drive.** Refit with the Western Electric table's reduced-drive rows weighted in; report held-out error by drive level. | Trust in recommendations for the 300B | The table's own rows; the v1 note "optimistic below full drive" must become a number. |
| E10 | **One trace call.** `Bench.trace(chain, vinPk, N)` returns every node's waveform (grid, plate voltage, plate current, output) and each stage's harmonic phases. | Schematic scopes, curves view, by-stage harmonics (the prototypes compute plate waveforms themselves) | Identity with `simulate` on the nodes both return. |
| E11 | **Netlist export.** Write the chain and supply as an ngspice/LTspice netlist with the fitted Koren parameters. | D15: an independent check without embedding a simulator | Round trip on Plinth 45, run once by hand: gain within 0.1 dB, H2 within 1 dB of the bench. |
| E15 | **Drive moves the operating point.** Under drive a triode's average plate current rises. The stage's DC path (transformer or choke copper, plate resistor, cathode resistor; nothing for fixed bias; a current source holds the current and moves the plate) carries the average point, and the AC load line pivots there, not at the resting point. Recommender sweeps take the same path (a self-biasing resistor is |vg|/ik at each candidate). Sheet rows marked `graphical` (the American "typical operation" tables, worked out through the zero-signal point) keep the fixed pivot. | Distortion at high level; the power the recommender offers, which the built stage must reach; the curves view's load line | ngspice on every design at 80 % drive: H2 within 0.2 dB (the 300B SE was 1.4 dB off, H3 1.4 dB); the 300B's held-out H2 at quarter drive within 1.2 dB without the part-drive rows weighted in (4.9 dB before). |
| E16 | **Grid current past the clip.** Past 0 V a grid conducts, as in Koren's SPICE triodes: a diode (IS 1 nA, RS 1 Ω) and 2 kΩ from grid to cathode. The current leaves what drives the grid (the source's own resistance, or the stage before with its grid leak across it, and the stage's own grid stopper) and returns through the cathode, whose unbypassed resistance lifts grid and plate alike. In the steady state of a held tone its mean moves the bias: through a coupling capacitor the grid leak carries it and the grid sits lower (blocking); through a transformer it meets the secondary's copper alone, since only the swing is carried back to the driver, and the grid sits higher by the difference; a bypassed cathode resistor carries it and the cathode sits higher. Past the clip the drive is the clip's, scaled by the level asked over the clip's own, so a chain that can no longer make the level still gives a figure. The netlist (E11) writes the same branch. | Distortion and the wave past the clip: Workshop meters and report (whose grid draws how much, from what, and how far the bias moves), bench page | ngspice on every design at 130 % of the clip's drive, each run long enough for its coupling capacitors to settle (`tools/spice.js --clip-fixture`, held by `tests/netlist.test.js`): level within 0.5 dB and THD within a tenth. Measured on fifty designs: the level within 0.11 dB, THD within a third of a percent of itself on thirty, within 5 % on forty-five, and at worst 9.8 % (Ciuffoli's 845, whose EL34 changes its plate resistance during the pulse, where the bench takes it at rest). |
| E17 | **Valves in parallel.** A stage may hold n identical units (`parallel: n`, 2 to 8, with a `parallel_note` that says where the record learns it), plates, grids and cathodes joined; the stage's `ia_mA` is the total. The bench runs one unit's model passing n times its current (Koren's kg1 and kg2 over n, a power law's k times n), so µ stays, ra falls to 1/n and gm rises n times, and past 0 V the n grids draw n times one grid's current. Ratings are for all n units: plate and screen watts, plate and cathode current n times, the grid-resistor limits over n, voltages as they are. Capacitances are n times. The parts list, the heat and the heater current count bulbs (`Bench.bottles`): a twin's or a dual's two sections share one, whether one stage runs both, a stage lends its spare half to the next that takes the same valve, or the two halves are unlike and each has its own record (the 6EM7: `other_half`). The netlist (E11) writes one sub-circuit for the n units (`TUBE_3B7_X2`: KG1 over 2, RGI over 2, two grid diodes in parallel). The Workshop takes a set's pair as one brick at the designer's point; the tray keeps single valves. | Bartola's 3B7 line stage (both sections of the valve in parallel): its design page, the Workshop set, the stress words (each unit's watts against its rating) | Unit tests: twice the current at the same grid and plate, µ the same, ra half, gm twice; a pentode three times for plate and screen; the limits and capacitances. ngspice past the clip with the X2 sub-circuit, in the E16 fixture: level within 0.03 dB and THD 0.129 % against the bench's 0.129 %. |
| E18 | **Direct coupling.** The module `direct-coupling` wires a plate to the next grid. That grid then sits at the plate's voltage above ground (`vin`) and its cathode a bias above it (`vk`), so its cathode resistor, bypass capacitor, supply and heat are worked out from the whole of `vk`, and E13 solves the pair in order. There is no corner and no grid leak to charge. Under drive the first plate's average voltage moves, and the next grid's bias with it; the large cathode resistor holds the current. E14 adds two checks: the bypass capacitor at switch-on, when the grid climbs towards the feed, and the heater-to-cathode voltage (`limits.vhk_v`, less the heater's own `lift_v`). The build refuses it at an output or into fixed bias | Millett's 300B; the Loftin-White class; a valve cathode follower later | By hand; ngspice on Millett's netlist, level within 0.001 dB and H2 within 0.02 dB; the schematic's own marks: 3.1 V, about 103 and 113 V |
| E19 | **A driver fed from the output transformer's tap.** The supply module `output-tap` hangs a stage's plate load from a tap on the next stage's primary (`frac`, the share of the turns from the supply to the tap). The two stages then share a loop: return ratio T = frac × (what the driver hands on of a signal at the far end of its load) × (the next stage's gain to its plate). Gain, distortion and hum put in inside it fall by 1 + T, and the output valve looks like one of plate resistance ra / (1 + µ frac …). Under drive the bench solves the pair sample by sample with Newton's steps from each valve's local slopes; the tap's signal has no average, since a transformer passes none. Two transformers inside the loop give one second-order corner. The secondary is taken as wired for negative feedback; the other way round the stages latch | Millett's 300B | By hand (small signal, corner); ngspice with the primary wound in two parts: level within 0.001 dB, H2 within 0.02 dB, and past the clip 0.012 dB and 5.66 % against 5.61 % THD |
| E20 | **The ultrapath, a choke for a dropper, and a resistor to ground after one.** Mayer's circuits return a cathode's bypass capacitor to the stage's feed and not to ground (`c_to: "feed"` on `cathode-rc`): the same bypass for the signal, but the feed's ripple rides on the cathode and comes through at the stage's full gain, and the capacitor holds the whole feed at switch-on (E14). `lc-decouple` is the R-C feed with a choke's reactance in its series arm. A dropper may carry a resistor to ground (`bleed_ohm`), whose current the supply tree finds from the voltage it really sits at. A record with `channels: 1` is a mono block, whose supply feeds one channel | Mayer's four designs | By hand; ngspice `.ac` with 1 V on each rail in turn: 0.171 against the bench's 0.169 for the output stage, 6.62 against 6.47 for the driver, and 0.040 and 0.194 with the capacitors to ground |
| E21 | **The hum of a filament on AC.** Where a directly heated stage's filament supply is an AC winding (`ac: true`), each bit of the filament sits above or below its middle by its share of the winding's voltage, and the plate current is the average along it. With a hum pot set right the mains' own frequency cancels; the bend of the curves leaves a part at twice it, worked out from the valve's fitted model (`Supply.filamentAC`) and carried to the output like E12's. Left out: the field of the heating current and the filament's changing temperature. A claim may state a measured hum (`hum_mv`, 6 dB either way), set against the whole supply tree. The Workshop puts a winding on a filament, and refuses it under a filament bias | JE Labs' four amplifiers, Ciuffoli's 300B | By hand on the 3/2-power law; ngspice with the filament cut into 41 slices, within 0.4 %; JE Labs' measured hum on three amplifiers: 2.3 mV against "2 mV or less", 2.9 against 2.5, 6.1 against 3 to 6 |
| E22 | **A cathode resistor in two parts, and a grid leak that returns to a voltage.** `cathode-rc` may leave a part of its resistance outside the capacitor (`r_open_ohm`): that part feeds back and sets the gain, while both set the bias. `capacitor-coupling` may return its grid leak to a voltage above ground (`return_v`): the grid sits there, the cathode its bias above it, and the solve (E13), the netlist and the heater check (E14) take it as they take a wired grid (E18) | One Electron's SEA-1 | By hand; ngspice within 0.05 dB in the second harmonic at 0.1 and 1 W; the designer's measured distortion curve: 0.24 % against 0.245 at 0.1 W, 0.78 against 0.82 at 1 W |
| E23 | **A valve cathode follower.** The plate-load module `cathode-output` is a wire: the plate goes straight to the supply and the signal leaves at the cathode. It is the bench's own stage with all of its load in the cathode, the resistor and what it drives side by side, so the same solver runs it, grid current, moving average and all: gain µR / (ra + (µ + 1)R), out of ra / (µ + 1), hardly any input capacitance, the supply's ripple through as 1/µ of a signal. A grid wired to it (E18) sits at its cathode. The Workshop makes one of a straight wire on the plate, and refuses a capacitor across its resistor | JE Labs' line stage | By hand; ngspice to 0.001 dB in level, 0.01 dB in H2 and 0.1 dB in H3 from 1 to 14 V, and to five digits in the ripple of each rail |
| E24 | **SRPP: one triode on top of another.** The plate-load module `srpp-load` is a second valve of the stage's own type: its cathode stands on the lower plate through R2, its grid is that plate, and the signal leaves at its cathode (or at the lower plate). No straight load line describes it, so each sample is solved with both valves' own curves: at a lower plate voltage both currents follow outright, and what is left over at the output node falls as that voltage rises. The pivot (#20) has two parts, the pair's average current and the coupling capacitor's voltage. Small signal: the lower valve sees R2 + (1 + gm R2)(ra beside the load). The parts give the point: one current through both, each valve at the plate voltage that passes it, adding up to the feed. The stress list takes in the top valve's plate, volts and heater. The Workshop has a brick for the second valve, a lift on the heater winding, and takes a lab supply on a stage's own feed as a rail apart from the B+ | JE Labs' SRPP 2A3 and Kennedy's 45, whose distortion and gain were measured | By hand; ngspice to 0.005 dB in level and 0.04 dB in H2 and H3 below the clip, from either output, with the cathode resistor bypassed or open, and wired to the next grid; ripple within 0.05 % |
| E25 | **Parafeed: a capacitor into a transformer that carries no DC.** The coupling module `parafeed-output` follows any plate load that holds the valve's current by itself: a current source, a choke, a resistor, the valve on top of an SRPP, or a cathode follower. In the band the plate sees the primary's copper and ratio² times what follows, beside its own load; the output takes the transformer's share. The primary's cold end goes to ground or back to the cathode, where the transformer hangs across the valve and its current leaves an open cathode resistor out; an SRPP with that return is solved at its three nodes. At the bottom the capacitor, the primary's inductance, the plate load (a choke has its own) and the cathode's bypass act on one another, so the stage is one element, solved at its plate and its cathode, and the bench tells of the hump it can leave (`e.peak`). By hand it is a second-order high-pass (`paraFit`): the load damps it while the capacitor is small, the valve while it is large, and the hump is highest between the two, at L / (Rs Rl). `paraCap` picks a capacitor that keeps it under a decibel. The Workshop has an output coupling after any plate load but a transformer: a capacitor, a transformer, and a resistor across it if wanted; its report says when the capacitor does not suit the transformer | DHTRob's 76 and 6N6P line stages; parafeed output stages in the Workshop | By hand; ngspice to 0.001 dB in level and 0.02 dB in H2 below the clip, 0.02 dB in the response from 3 to 50 Hz and 0.2 % in ripple, over eleven circuits: each plate load, both returns, the cathode open, bypassed and part open. (With a 300 H choke 0.013 dB and 1.6 % are left, which is the 10 MΩ the netlist needs across its inductance.) |
| E26 | **Two capacitors on one cathode, one to ground and one up to the feed.** `c_up_uF` on `cathode-rc` is a second bypass capacitor to the stage's feed. For the signal the two add up. Of the feed's ripple the cathode takes β = up / (up + down), and on the grid that counts (µ + 1) times over against what comes down the plate load: the ripple current is r(1 − (µ + 1)β) / (ra + Z), with Z the transformer and its load, so the two cancel at β = 1 / (µ + 1), µ times as much to ground as to the feed. The bench solves the plate and the cathode together, the cathode's own impedance included, for this and for a single capacitor to the feed (E20), whose figures come 1 % closer to ngspice for it. The module's page plots the ripple against β; the second capacitor holds the whole feed at switch-on (E14). In the Workshop a second capacitor on a cathode goes up to the feed, offered only under a transformer, and the report says what the pair does to the hum and which value would cancel it | Mayer's 6GE5 amplifier | By hand; ngspice, 1 V on the output stage's rail at 100 Hz: 0.0331 against the bench's 0.0331 as drawn, 0.00176 against 0.00176 at the null, 0.137 against 0.137 with both up |
| E27 | **A filament on plain DC, with a hum pot.** The filament module `crc-filament` is a bridge, a capacitor, a resistor and a capacitor, stepped as the raw supplies of the other filament boards are (E12), with no regulator after it: the last capacitor's ripple is the filament's. With a hum pot the cathode circuit takes the filament at the wiper, w from its middle, and a bit of filament at u moves by (u − w) times the ripple. At the centroid of gm + 1/ra, a little towards the − end, every harmonic of the ripple cancels at once; what the bend of the curves leaves, at twice the ripple's frequency, is counted as for a filament on AC (E21). With no pot the cathode takes about half of it. Filament bias and bias diodes carry the filament's current themselves, and there no pot helps | DHTRob's Magique, whose 4606 runs so | By hand; the filament added up in 401 bits with the supply's own waveform on it; the module against the Magique's own parts, 4.9 V for the 4.5 marked |
| E28 | **A follower after a line stage's last valve.** A follower's stage may carry a coupling of its own (`couple` on it): its gate is wired straight to the plate before it (E18), or to a gyrator's output, and its capacitor and resistor to ground come after it. The gate takes nothing, so the valve sees its plate load alone; the output is the follower's own, and the only corner is the capacitor into what follows. At switch-on that capacitor holds the whole feed (E14). The build refuses a follower that is wired to a plate and has no capacitor, or has one with no wire. The Workshop puts the follower on by a wire and hands it the stage's capacitor, and refuses the old order: behind a capacitor the gate sits at 0 V with nothing below it to swing to | Bartola's UV-201a, which the record had the wrong way round until its second reading | By hand; ngspice to 0.002 dB in level, the same distortion to three figures below and past the clip, and 0.001 dB from 2 to 32 Hz |
| E29 | **Diodes and a resistor under one cathode.** `diode-bias` takes a resistor under its diodes (`r_ohm`): the bias is their drops and what the stage's current puts on it, and the resistor, left open, feeds back like any other. E13 solves the two together; the netlist writes a source and the resistor in series. On the board it rides on the diodes and shows on their card. With it E13 learned where fixed bias is measured from: a directly heated valve's curves count the grid from the middle of its filament, and on DC one end is grounded (the record's `filament.return`), so half the filament's voltage lies between them, 2.5 V on a 300B | Bartola's 45 SE of 2019; Bartola's and Millett's 300B, Tubelab's 2A3 | By hand; ngspice to 0.001 dB in level, the same distortion to three figures below and past the clip |
| E30 | **A pentode's screen from its own parts.** A module kind of its own (`screen`) with two members: `screen-rc`, a resistor from a supply and a capacitor to ground or the cathode, and `screen-ref`, a resistor and a voltage reference (a gas regulator tube, or zener diodes: `made_of`). They hang from the stage's own feed, or with `from: "before"` from the supply that feed is dropped from. E13 settles the screen with the stage: its supply less the resistor's drop, from a cathode that carries the screen's current too, or the reference's voltage where the resistor can hold it up. The supply tree counts what the screen's parts draw. Below its corner the capacitor lets the screen swing against the grid, and the drive falls to 1 / (1 + R gm2 / µ), gm2 being the screen current per volt on the grid. A screen held to ground works against an unbypassed cathode 1/µ as hard as the grid. Claims may give a screen's voltage (`screen_v`). The stress table judges the screen's watts and volts, its resistor, its capacitor at switch-on, and a reference that is left too little current. Left out: the supply's ripple through the resistor, and how far the screen sinks when the stage is driven hard | JE Labs' Radiotron 2A3, Millett's 813, La Luxuriante; the bench's own pentode drivers | The EF86 sheet's twelve amplifier rows from their resistors, ten within 9 % of its cathode current; JE Labs' marked voltages within 14 %; Millett's 12HG7 driver by itself, gain within 2 %; ngspice with the resistor and the capacitor in the netlist, 0.1 dB down to 20 Hz |
| E31 | **The bottom of the band, a stage at a time.** Where two or more of a stage's plate inductance, coupling capacitor, cathode capacitor and screen capacitor act together, the stage is solved as a whole (`wholeStage`) and stands for its separate corners in the total. Multiplied apart they were up to 5 dB out: a transformer's falling impedance makes its valve's cathode capacitor let go differently, and an amplifier may rise by a decibel or two before it falls. The two stages a tap joins (E19) are solved together, with the driver's own current coming up through its part of the winding. The page names the rise where it is half a decibel or more | Every design with a cathode capacitor under a transformer or a choke. Plinth 45's corner is 5.3 Hz, where the hand calculation multiplies two corners into 7.3; Millett's 300B stands 8.6 dB up near 7 Hz with the inductances on its makers' sheets | ngspice's `.ac` on every design's own netlist: within 0.1 dB where the netlist's cathode resistor is the part's, within 0.25 dB on all but one, whose model bias asks for a resistor 15 % off |
| E32 | **The top of the band, solved whole.** E4 gave each grid a corner of its own and multiplied them, which was up to 71 % too high (Kennedy's 45: 241 kHz where ngspice has 141): a grid loads the plate before it, that plate has capacitances of its own, and through the grid-plate one it works back on its own grid. `highGain` goes from the load back to the source, a stage at a time, and solves each one's plate, cathode and, in an SRPP, upper cathode with the valve's slopes, its sheet's three capacitances and its grid stopper, which E4 had left out. Followers, transformers with their copper, parafeed, current sources and a driver on the output's tap (E19) are in it; leakage inductance and the source's own resistance are not, and the page says so. Where only the first grid has a capacitance and nothing says what drives it, there is no corner to give | Stat strip "high −3 dB" on every design | The textbook's two poles and a zero for one valve, to 1e-9; with no capacitance left, the bench's own gain on all fifty designs; ngspice's `.ac` on the netlists the app writes, forty-four corners: within 0.3 % on all but JE Labs' 10 (0.9 %) and Millett's 813 (11 % at 10 MHz) |
| E33 | **Noise with nothing playing, as a spectrum.** `Bench.hiss`: every resistance makes thermal noise, 4kTR a hertz; a valve reads at its grid as 2.5/gm of it ([Electronics World, August 1965](https://www.rfcafe.com/references/electronics-world/receiver-noise-antenna-detector-august-1965-electronics-world.htm)), a pentode as (Ia/Ik)(2.5/gm + 20 Ig2/gm²); a flicker of 0.5 µV over 20 Hz to 20 kHz comes on top, as 1/f. The volume control counts at its noisiest, a quarter of its value. Each source is carried to the output by the gain after it. `Profile.noise` adds the supply's ripple line by line to its sixth harmonic, each through the feeds and the stages at its own frequency, a filament's own hum, and the filament regulators; and weighs the whole as an ear does (A, IEC 61672-1). What a current source, a gyrator or a follower board makes, and what a valve picks up, is left out and said | The Workshop's analyser, its noise screen; the plan's cards for line stages and filaments | Eleven measurements of an ECC83 and an ECC88 between 0.3 and 10 mA ([chart](https://commons.wikimedia.org/wiki/File:ECC83,_ECC88,_6J52P_noise_compared.svg), after Blencowe 2016): 15 % rms, the worst 31 %. A sample can be several times worse. `tests/profile.test.js` |
| E34 | **A step-up transformer at the input.** Two input modules, `input-transformer` (its secondary is the grid's way to ground; a resistor across it if wanted) and `input-transformer-volume` (the volume control across the secondary, never before the primary). The first grid gets the source's volts times the turns, less what the source and the copper lose times the turns squared; that same resistance drives the grid when its current flows, makes the noise, and has the windings' own capacitance to charge. The primary's inductance stands against the source at the bottom; at the top the leakage rings with the capacitance, and a resistor with a capacitor across the secondary damps it. What the core reaches 1 % at (volts at 50 Hz, from the sheet) says how low it holds: a core holds volts in step with the frequency. Its distortion is not in the figures, which are at 1 kHz | The Workshop's input, the plan's driver and "Before it" steps; three Lundahl types by name (LL7903, LL1922, LL1676). The leakage and the capacitance are not on the sheets: the LL7903's capacitance and inductance are its user Ale Moglia's simulation values, its leakage what makes the sheet's self resonance with them; the other two are worked out from the responses their sheets give, and the records say so | By hand: gain, both ends, the resistance at the grid. The sheets: the LL7903 within 0.5 dB to 60 kHz and 0.6 down at 70 (the sheet says 0.5), the LL1922 at both of its connections to 0.1 dB, the LL1676's −3 dB at 80 kHz. ngspice on three amplifiers behind one: the level to 0.1 %, H2 to 0.1 dB, the corners to 1.2 %. Moglia's 46 into a 45 behind 1 : 8: 1.04 V rms in for full output, where the article says just over 1 |
| E35 | **The top of an interstage transformer.** `interstage-transformer` may carry its leakage, what the windings lose there (a resistor beside the leakage) and its windings' capacitance, all seen from the secondary; the driver's resistance over the turns squared then has them to charge, with the next grid. A step-up of 1 : 2 makes four times the driver's resistance of it, so its treble hangs on the valve before it. A record that has none keeps saying that they are missing. With it E13 learned to keep to points a valve can hold while it takes half steps: behind a large dropper a stage of little DC resistance could end on an error instead of its point | The Workshop's 1 : 2 interstage, the plan's card and its choice of load; Lundahl's LL2746 in the parts | One set of values, 44 mH with 10 kΩ and 360 pF, for two sources: the LL2746's sheet (3 dB down at 25 kHz from 3.9 kΩ; at 18 kHz 1.4 where it says 1) and Ale Moglia's [measured 4P1L driver](https://www.bartola.co.uk/valves/2014/01/26/4p1l-ll2746-driver-test/) on it (within 1 dB from 20 Hz to 22 kHz, gain 14.4 for the 16 measured). A dip at 10 kHz that two coils made with the sheet's resistor is not in it. ngspice on four amplifiers: level to 0.15 %, H2 to 0.1 dB, corners to 1 % (3 % at the bottom of one), a ring of 10.69 dB as 10.68 |

Order of need: E10 and E1 first (visuals), then E2, E6, E7 (modules and supply), then E3, E4, E5, then E8, E9, E11. E15 came after the Workshop, from the ngspice comparison E11 made possible, and E16 after the first merge, from the same comparison past the clip. E17 came with the first collected design that needed it, Bartola's 3B7 line stage. E18 and E19 came the same way with Millett's 300B amplifier, and with them choke input in E2, checked by hand ((2√2/π) Vrms less the drops). A first capacitor that charges in less than a step stands at the winding's voltage less the drops while the rectifier conducts and is drawn down by the filter while it does not. At first any such capacitor was left out, as if it held nothing; with 2 µF behind silicon that gave 260 V where ngspice has 338, found while adding DHTRob's Magique. It now comes within 0.1 % of ngspice, half wave too, and of the same circuit stepped forty times finer. E20 came with Mayer's, E21 with JE Labs', whose hum was measured, E22 with One Electron's, whose distortion was, E23 with JE Labs' line stage, E24 with JE Labs' and Kennedy's SRPP drivers, E25 with DHTRob's parafeed line stages, E26 with Mayer's 6GE5 amplifier and E27 with DHTRob's Magique.

---

## 6. Technical architecture

### 6.1 Stack

**Stay framework-free** (D8). Files after v2:

```
index.html              loads the scripts below, in order
app/bench.js            the engine (as now; grows by E1–E10). One global: Bench.
app/supply.js           E2, E3, E6, E7. One global: Supply.
app/designs.js          records to chains (format 2), claims against the bench
app/modules.js          module registry: model kinds, port checks, parts roll-up
app/kit.js              clock, glyphs, wires, scopes, fit-to-width, formats (from prototypes/kit.js)
app/views/schematic.js  section 4.4        app/views/curves.js   4.5
app/views/opmap.js      4.6, 4.7           app/views/supply.js   4.8
app/views/layout.js     4.10               app/views/module.js   3.4
app/ui.js               routes and pages (split: the 48 KB file becomes one file per page)
app/data.js             generated: tubes, designs, parts, modules, layout models
app/style.css           tokens and the layout law (from prototypes/kit.css)
```

The engine's public surface is the contract: `evaluate`, `simulate`/`trace`, `distortionAt`, `recommend`, `candidateAt`, `plateCurrent`, `loadLinePoint`, `stageDrive`. Views call nothing else. D1 keeps the engine in JavaScript; any later engine would sit behind this surface.

Why no framework: the whole interface state is one chain, up to three variants and one clock. Views are functions from state to an SVG string plus a few per-frame attribute writes. A framework would add a build step, break `file://` unless bundled, and bring nothing the prototypes needed.

### 6.2 Rendering, per view

| View | Renderer | Why |
|---|---|---|
| Schematic, module open and closed | SVG, rebuilt on change; flows by CSS `stroke-dashoffset`; a few attributes by script per frame | Sharp text at any zoom, focusable parts, prints well. About 400 elements. |
| Curves | SVG; one path rewritten per frame | 26 static curves; the live curve is 80 points. |
| Operating-point map | SVG up to about 1 500 points; Canvas above that | 400 points today. |
| Supply plots | SVG | Under 2 000 points after thinning. |
| Layout plan | SVG | 80 parts; each must be focusable. |
| 3D | three.js, Plinth 45's page only | Already built; not loaded by the app. |

No WebGL in the app. Canvas only if a plot passes about 1 500 marks.

**Per-frame budget**: under 2 ms of script on a mid-range phone, at most 12 attribute writes per figure, no layout reads inside the frame. **Per-change budget**: static layers rebuilt in under 16 ms; engine work under 50 ms, or sliced so no single slice passes 50 ms.

### 6.3 `file://`

- Scripts are classic (`<script src>`), never modules: Chromium refuses module scripts and `fetch` from `file://`.
- Data reaches the page as generated JavaScript (`app/data.js`), never as fetched JSON. The layout prototype reads `data/model.json` through a generated `model-data.js` for this reason; in the app, `tools/build.js` folds it into `app/data.js`.
- Web workers: Chromium will not start a worker from a `file://` script URL. If background work is wanted, build the worker from a Blob of the function's source, or slice the work on the main thread. Slicing is simpler and is enough once E1 is in.
- WASM is not adopted (D1). Should it ever be, the proof of concept shows the way that works from `file://`. The bytes are inlined as base64 in a classic script and instantiated asynchronously, with no generated glue (`wasm-poc/wasm-engine.js`). Chromium will not fetch a `.wasm` file from `file://`.

### 6.4 The WASM evaluation

**Decision: JavaScript (D1).** What follows is the evaluation written before the proof of concept, then the verdict from it (`wasm-poc/RESULTS.md`). The owner's question, plainly: *for this app, is Rust compiled to WASM better than JavaScript, and where?*

#### What was measured while drafting

These were taken once, with Node 22.16 on an Apple M5 Pro, one at a time, before the proof of concept began. They are a first look; the proof of concept's numbers replace them. The scripts are scratch files and are not in the repo.

| Call (today's JS engine, Plinth 45) | Median |
|---|---|
| `Bench.simulate`, 64 samples (one frame's worth of waveforms) | 0.50 ms |
| `Bench.distortionAt`, 0.2 V rms | 3.0 ms |
| `Bench.evaluate` | 13.8 ms |
| `Bench.fitTube` for the 45 (build time only, never in the page) | 330 ms |
| `Bench.recommend`, 45, 13 steps (181 candidates) | 977 ms |
| `Bench.recommend`, 45, 18 steps (the engine's default) | 1 792 ms |

What this says:

- **Animation does not need a faster engine.** A frame has 16 ms; the waveforms for a frame take 0.5 ms, and they are computed once per level change, not per frame.
- **One call is slow enough to matter: `recommend`.** About 1 to 1.8 s with the page frozen.
- **Why it is slow.** It makes 15.9 million tube-model calls for 181 candidates (about 87 600 each): a 64-step bisection for every load-line point, inside a 32-sample cycle, inside 24- and 40-step bisections on the drive. That is an algorithm cost, not a language cost.
- **A better algorithm in JS**: a guarded Newton step solved the same 32 load-line points in 21.6 µs against 124 µs (5.7 times faster) and agreed with the bisection to 1.1e-11. Replacing the outer bisections as well should take `recommend` to well under 100 ms. (Estimate; E1 will measure it.)
- **The same loop in native Rust** (64 000 load-line points, identical arithmetic, identical result to the last digit): 203 ms against 243 to 252 ms in Node. Native code is the ceiling for WASM, so on this code the language is worth at most about 1.2 times. The time goes into `exp`, `ln`, `pow` and `sqrt`, which cost the same in any language.

#### Option (a): Rust for the engine only, compiled to WASM

| Question | Assessment |
|---|---|
| Speed where it matters | The engine is scalar floating-point maths dominated by library functions. V8 compiles that well. Expected gain from WASM: small (the native ceiling above was 1.2 times). Calls from JS into WASM are cheap, but results (waveform arrays) must be copied or shared through typed arrays. DOM and SVG work stays in JS either way. |
| Download size | A hand-written engine in Rust should be tens of kilobytes of WASM. Measured: 46 KB for the sweep alone (17 KB gzipped), 62 KB as base64. Today's `bench.js`, the whole engine, is 27 KB unminified. |
| `file://` and phones | Workable but awkward: base64-inlined bytes, classic-script glue, synchronous or promise-based start-up before first use. Phones run WASM well. |
| Build and contributors | Adds a Rust toolchain, a WASM target and a glue step to a repo whose whole build is one Node script with no packages. Either the generated file is committed (and can drift from its source) or every contributor needs Rust. The fitting step in `tools/build.js` would need the engine in Node too: one more path to keep identical. |
| Debugging | Today the bench can be stepped through in any browser's tools, in the units the records use. WASM needs source maps and DWARF tooling, and numbers are harder to inspect mid-calculation. For an engine whose value is that "every number names its source", being easy to read and step through matters. |
| What the animations need | Nothing from WASM: per-frame work is attribute writes. |
| Two engines | During any transition both must give the same answers. The existing tests make this checkable, but it is ongoing work. |

**ngspice compiled to WASM** belongs under this option. It exists: EEcircuit runs ngspice in the browser through WebAssembly and publishes its engine as a package; other builds exist. It would give general transient, AC and noise analysis. Against it, for this app: a multi-megabyte download (to be measured), inlining that for `file://`, a second set of tube models to maintain as SPICE sub-circuits beside the fitted Koren models, licences of ngspice's parts to check before bundling, and results that do not carry their sources the way the bench's do. The designs in scope are chains of stages, which the bench models directly; the supply needs five state variables, which prototype C steps in plain JS. Recommendation inside this option: **export a netlist instead of embedding ngspice** (E11, D15).

*Author's view on (a):* not justified by speed on today's evidence. It becomes worth it only if the proof of concept shows a gain that E1 cannot reach in JS, or if a later feature needs heavy numerics (for example Monte Carlo tolerance runs over thousands of chains).

#### Option (b): the whole app in a Rust web framework

| Question | Assessment |
|---|---|
| Speed where it matters | Leptos, Dioxus and Yew drive the DOM through JS bindings, so every SVG attribute write still crosses into JS. For an interface that is mostly SVG updates this is not faster than writing them in JS, and can be slower. egui draws everything itself on a canvas, which is fast but gives up the browser's text, SVG and accessibility. |
| Download size | A framework runtime plus the app, as WASM: typically hundreds of kilobytes to over a megabyte before any content, against about 200 KB for the whole of v1 unminified (to be confirmed if this option stays alive). Base64 inlining for `file://` adds a third. |
| `file://` and phones | The standard builds emit ES modules and fetch the `.wasm`: both fail from `file://` in Chromium. It can be forced (inline bytes, no-modules glue) but goes against the grain of every framework's tooling. |
| Build and contributors | A full Rust toolchain plus a framework build tool for every contributor. The present app needs a browser and, for the build, Node with no packages. |
| Debugging | Browser tools show generated DOM and WASM frames; layout and style work, which is most of this app's remaining work, gets slower to iterate on. |
| What the animations need | CSS dash offsets, SVG attribute writes and one clock. All are native to the page and need no framework. With egui they would have to be redrawn by hand each frame, and the "sharp text, focusable parts, prints well" properties of SVG are lost. |
| The owner's taste | The alignment law and the typography depend on fine control of HTML and CSS. A canvas toolkit works against that; a DOM framework only adds a layer between the designer and the page. |
| Cost | A full rewrite of a working app, to arrive where it is now. |

*Author's view on (b):* no. It solves no problem this app has and makes three of its hard rules (static, `file://`, phone) harder.

#### What "better than JavaScript" is true of

Rust and WASM are better than JS for long numeric jobs that JS engines optimise poorly (tight integer loops, SIMD, large arrays, predictable memory), for reusing existing native code (ngspice is the example), and for teams that want Rust's type system. This app's numeric work is small, floating-point and library-bound; its hard part is drawings and layout in the page.

#### Verdict

*From the proof of concept, 2026-12-19 (`wasm-poc/RESULTS.md`).* **(a) no; (b) no; (c) yes, with E1.**

- **Same algorithm:** Rust in WebAssembly takes 2.9 times as long as today's JavaScript in Chrome, 3.4 times in WebKit and 1.8 times in Node.
- **Faster algorithm:**

  | | Chrome | WebKit |
  |---|---|---|
  | JavaScript | 33 ms | 35 ms |
  | WebAssembly | 63 ms | 63 ms |
  | WebAssembly importing the browser's maths | 34.9 ms | 41 ms |

  With the browser's maths, WebAssembly draws level at best and is never ahead.
- **Ceiling:** native Rust does the faster sweep in 30.6 ms. No WebAssembly can beat that, and Chrome's JavaScript is already at 33.3 ms.
- **Cause:** 82 % of the WebAssembly sweep's time is in `pow`, `log1p` and `exp`. WebAssembly has no instructions for them. Rust's own versions, compiled to WebAssembly, are slower than the browser's, which JavaScript calls directly: `pow` takes 17.5 ns against 5.6 ns in Chrome, and 14.5 ns against 5 ns in WebKit.
- **Ruled out by measurement:** V8's baseline compiler, Rust's optimisation level, unusual arguments, and code style (JavaScript written like the Rust is as fast as today's).
- **Costs avoided:**
  - a Rust toolchain for contributors, or a committed generated file;
  - a second engine to keep identical with the one `tools/build.js` fits with;
  - harder debugging;
  - 62 KB of base64 for the sweep alone, against 27 KB for the whole JavaScript engine.
- **What it changes in this spec:**
  - E1 is measured, not estimated (section 5).
  - The sweep still needs slicing on slow phones: 140 ms with the CPU slowed four times (section 4.6).

### 6.5 Build

`tools/build.js` stays the only build, with no packages. It gains:

1. Validation of module records (section 3.2 rules) and of format 2 designs (port kinds match, every `use` exists, every `feed` exists).
2. A one-time converter from format 1 to format 2 for the three records.
3. Module checks run at build time; results stored in `app/data.js` as claims are today.
4. `data/model.json` folded into `app/data.js`.
5. A CSS check (below).

### 6.6 Tests

| Layer | What | How |
|---|---|---|
| Engine | Existing tests stay. One test per extension E1–E11 against its known number. | `node --test` |
| Records | Schema and source rules for tubes, parts, modules, designs. "Every model number has a basis." | `node --test` |
| Laws, static | No `margin: auto`, no `text-decoration: underline`, no `max-width` on blocks inside the page column, spacing values only from the ladder. | A grep-style test over `app/style.css` |
| Laws, in the browser | (1) Every direct child of the page column shares its left and right edges, to 0.6 px. (2) No horizontal overflow at 390 px and 360 px. (3) No console message of any kind: a slanted wire logs an error, so this enforces straight wires. (4) No request leaves `file://`. (5) With reduced motion, the clock is stopped on load. | Playwright, in `tests/e2e.js`. The scratch script used to check the prototypes does all five and is the model for this. |
| Visual regression | Screenshots of each view at 1280 px and 390 px with the clock frozen (`?still=0.25`, already in the prototypes' clock), compared with committed baselines. | Playwright screenshots; a small pixel comparison written in Node (PNG decoding with `zlib`, no packages); fail above 0.5 % of pixels differing by more than 8 levels; a diff image written beside the result. Baselines live in `tests/shots/` (about 30 files, under 3 MB). A baseline is updated only by a deliberate command, and the change is looked at in review. |
| Screenshot review | Before a phase is called done, a person or a fresh agent looks at every changed screenshot at both widths, checking edges first. | Checklist in `PLAN.md` |

---

## 7. Risks

| Risk | Effect | What limits it |
|---|---|---|
| Assumed values make supply results look more certain than they are | A wrong B+ or ripple figure is trusted | Every assumed value is tagged where its result appears; checks show "differs" openly (D13); a module with assumed values cannot back a recommendation. |
| Third-party modules drift toward copying | Breaks the "never copy" rule | D10: behavioural model and closed block only; build refuses `inside` on third-party modules. |
| The generated schematic cannot express a design | A collected design cannot be drawn | Cell kinds are added per coupling type; a module with no drawer falls back to its board glyph, which is always valid. The 300B design (follower, capacitor coupling, gyrator) is the test case in the plan. |
| Format 2 migration breaks claims | The "author's numbers against the bench" table changes | `Designs.toChain` keeps its output; a test compares format 1 and format 2 chains for all three designs before format 1 is removed. |
| Motion becomes noise | Violates "explains, never decorates" | Three kinds of motion only (4.1); one overlay at a time in the plan; reduced motion honoured; every figure reviewed with the clock stopped. |
| Phone layouts get long | The schematic is six screens tall at 390 px | Cells could use a shorter height when stacked; a "compact" chain strip at the top links to each cell. To design in phase 1. |
| Visual baselines churn | Reviews get noisy | Frozen clock, fixed fonts by stack, tolerance, and baselines only for 15 views × 2 widths. |
| Plan-view overlays rely on hand-entered nets | Wrong high-voltage marking is a safety matter | The nets come from the design record's module placement, not from a table in the view (as in the prototype); the build checks every module with `hv: true` is placed; the page keeps the general safety note whatever the overlay says. |
| Engine speed work (E1) changes numbers | Claims flip | Before the old solver is removed, every sweep and test must agree to 1e-6 with the present solver and to 1e-7 with a fine bisection. The proof of concept measured 3.2e-7 and 2.5e-8. |
| D1 is reopened later (for example to embed ngspice) | Rework | The engine API (6.1) is the boundary; views never touch engine internals. The proof of concept's harness measures any candidate in Chrome and WebKit first. |

---

## 8. References

Read or searched for this spec (2026-12-19):

- N. Koren, "Improved vacuum tube models for SPICE simulations", Glass Audio 8:5 (1996): the model in `app/bench.js`.
- EEcircuit, a browser circuit simulator built on ngspice through WebAssembly: `eecircuit.com`, `github.com/eelab-dev/EEcircuit`, `github.com/eelab-dev/EEcircuit-engine`; listed among ngspice's front ends at `ngspice.sourceforge.io/resources.html`. Search results only; sizes and licences are still to check.
- P. Falstad's circuit simulator (`github.com/pfalstad/circuitjs1`): the convention of moving marks for current and of a built-in scope. Search results only. The flow marks here differ on purpose: straight wires only, one colour per meaning, and speed tied to current only in the standing-current view.
- Duncan Munro's PSU Designer II (`duncanamps.com/psud2`): the reference tool for valve rectifier supplies; proposed as a stored cross-check for E2. The site's description only; the program was not run.
- wasm-bindgen discussion of embedding `.wasm` as base64 for synchronous or fetch-free loading, and MDN on `WebAssembly.instantiateStreaming`: the basis for the `file://` notes. Search results only.
- The proof of concept in `wasm-poc/` (`RESULTS.md`): Rust 1.94.1, Node 22.16.0, and Playwright 1.64.1 with headless Chromium 156 and WebKit 27.2, on an Apple M5 Pro. It is the basis for D1 and E1.

Named in the brief but not consulted: EveryCircuit, SE Amp CAD, online load-line calculators. Nothing from diyAudio was fetched.

The GZ34 rectifier drop (17 V at 225 mA) and the Hammond 158M resistance (160 Ω) used in prototype C are from memory and are marked "assumed" in the page; both must be read from the makers' sheets before the supply module is marked checked.
