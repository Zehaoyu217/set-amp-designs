# SET amp designs

A game of building valve amplifiers, with a real circuit simulator and a library of real designs behind it. Build a single-ended triode amplifier part by part on a 3D bench, switch it on, and hear what it plays. Behind the game: fifty designs, a bench that works out a whole amplifier from its valves and transformers, and a bank of valves and parts where every number names its source.

![Plinth 45 on the Workshop's bench](assets/amps/plinth-45.webp)

Open `index.html` in a browser. It needs no server and no install, works from the file system, and fits a phone.

**Safety.** Valve amplifiers run at voltages that kill, and their capacitors hold that voltage after switch-off. Every design page shows its highest voltage. Nothing here replaces measuring before you touch.

## The Workshop

It opens on an empty bench with one question: which valve shall play? From there it works backwards with you. The source, and how much headroom the driver keeps; the output valve's working point and transformer; the driver and its plate load; the supply; the filaments. For each step it offers a few whole answers, with values, what the amplifier then does and why. The bench plays every one of them, so the figures are the amplifier's own, and while you look at a card its parts stand on the chassis in light. Take the cards one by one, ask for any other driver by name, choose what it works into, a 1:2 interstage transformer among them, put a step-up at the input where it falls short of gain, let it build the rest, or put any part in by hand.

Then switch it on, and the analyser shows what it does: the harmonics and which valve makes them, distortion against level, the hum and the hiss against what an ear can hear, the band, the power into other loads, and all the figures as a maker's sheet would give them, each with how near the bench comes to amplifiers that were built and measured.

There are eight missions too, one idea each, and any of the library's designs to rebuild from its own parts. The bench works a build out as it stands: what it plays, what every part has to carry, what hums, and what gives way.

It stands on a 3D bench as the thing it would be:

- **Parts at their makers' sizes**, wired terminal to terminal: valves by their pin numbers, resistors, capacitors and iron from makers' tables. A steel rule lies in front.
- **Two sides.** Roll the chassis over to work underneath, pull its layers apart, or look through the deck.
- **Arrange it as you would build it.** Carry any part anywhere on either side; its wires follow. Choose the wood, the deck and the size, and give the supply a box of its own, joined by an umbilical. Or build it all inside a case, with the lid off.
- **Switch it on.** Filaments warm, and light runs along each wire at a speed set by its own current. Clip the probe on a wire to see its volts, its milliamperes and its wave.
- **Watch it go together,** from bare boards to the last valve.

It plays with a mouse, a finger or the keyboard. A flat board is one press away, and takes over where a browser has no WebGL. How it is made: `.specs/platform/GAME.md`.

## The library

Headphone amplifiers, line preamplifiers and power amplifiers. The rule for "single-ended triode": the output stage is a single-ended triode, or a pentode wired as one; drivers may be pentodes or solid state; in a preamplifier every gain stage is a single-ended triode. No push-pull, no pentode outputs, no phono stages.

| Design | Type | By |
|---|---|---|
| Plinth 45 | headphone amplifier | ours |
| New Headphone Amplifier (D3a) | headphone amplifier | Ciuffoli |
| 71A headphone amplifier | headphone amplifier | DHTRob |
| 5842 headphone amplifier | headphone amplifier | DHTRob |
| 26 DHT preamplifier, Gen2 | line preamplifier | Bartola |
| 26 DHT preamplifier, Gen3 | line preamplifier | Bartola |
| 4P1L Siberian DHT preamplifier, Gen3 | line preamplifier | Bartola |
| 26 DHT preamplifier, Gen1 | line preamplifier | Bartola |
| 01A DHT preamplifier, Gen2 | line preamplifier | Bartola |
| 26 DHT preamplifier, Gen3 (gyrator version) | line preamplifier | Bartola |
| VT-25 DHT preamplifier with resistor filament bias (version 2) | line preamplifier | Bartola |
| 3B7 DHT preamplifier, both sections in parallel (version 1) | line preamplifier | Bartola |
| 2P29L DHT preamplifier (version 1) | line preamplifier | Bartola |
| 2Z27L DHT preamplifier (version 1) | line preamplifier | Bartola |
| UV-201A DHT preamplifier (Gen2, version 3) | line preamplifier | Bartola |
| EML 20A DHT preamplifier | line preamplifier | Bartola |
| VT-25 / 801A / 10Y DHT preamplifier with SiC filament bias (version 2) | line preamplifier | Bartola |
| 71A DHT preamplifier | line preamplifier | Bartola |
| ETF.25 line stage | line preamplifier | Millett |
| 6AH4 line stage | line preamplifier | Mayer |
| Octal line preamplifier | line preamplifier | Mayer |
| Line stage with a cathode follower | line preamplifier | JE Labs |
| Unique, a 5687 line stage | line preamplifier | DHTRob |
| Replique, a 26 line stage | line preamplifier | DHTRob |
| 76 line stage in parafeed | line preamplifier | DHTRob |
| 6N6P line stage in parafeed | line preamplifier | DHTRob |
| Reference 300B amplifier (basic version) | power amplifier | Ciuffoli |
| New 845 amplifier, version 2 | power amplifier | Ciuffoli |
| Unnecessarily Complex 300B amplifier | power amplifier | Millett |
| Jonokuchi, a 13EM7 desktop amplifier | power amplifier | Millett |
| 813 single-ended triode amplifier | power amplifier | Millett |
| La Luxuriante, an R120 amplifier | power amplifier | Millett |
| 6CB5A single-ended amplifier, transformer coupled | power amplifier | Mayer |
| Low-cost 6CB5A amplifier | power amplifier | Mayer |
| 6GE5 stereo amplifier | power amplifier | Mayer |
| 45 SE amplifier | power amplifier | Bartola |
| 45 SE amplifier, 2019 version | power amplifier | Bartola |
| 300B SE amplifier, V04 | power amplifier | Bartola |
| Simple 45/2A3 amplifier | power amplifier | JE Labs |
| Stereo SE 2A3 amplifier | power amplifier | JE Labs |
| Classic 300B amplifier | power amplifier | JE Labs |
| SE 10/VT25 amplifier | power amplifier | JE Labs |
| SRPP 2A3 amplifier | power amplifier | JE Labs |
| Radiotron SE 2A3, with a 6C6 pentode | power amplifier | JE Labs |
| 45 stereo amplifier | power amplifier | Kennedy |
| Tubelab SE amplifier, with 2A3s | power amplifier | Tubelab |
| Simple SE, with EL34s as triodes | power amplifier | Tubelab |
| SEA-1 triple 2A3 amplifier | power amplifier | One Electron |
| 6C33C amplifier | power amplifier | DHTRob |
| Magique, a 45 mono block | power amplifier | DHTRob |

A collected design's page holds facts about it, a drawing of our own, the author's numbers set against the bench, what the author reports about its sound in our words, and a link to the author's page. It never copies the author's schematic, text or pictures. Every number names its source.

## The bench

The bench takes any chain of stages (tube, plate voltage and current, cathode, plate load, transformer or coupling) and works out the gain, the power or voltage before clipping and which stage clips first, the output impedance, both ends of the band, the distortion at a level you choose, the supply each stage needs and the current it draws. It runs a sine through the whole chain sample by sample, so harmonics from different stages add or cancel as they do in the amplifier.

- **Tube models.** Each tube is a Koren triode model fitted to its own data sheet. Some sheet rows are held back from the fit; each tube's page shows how far the model misses them. The 300B model, for one, gives about 10 % less power and about 2.5 dB more second harmonic than Western Electric's table at full drive.
- **Pentode drivers.** A driver may be a pentode, run as one: its screen finds its voltage through its own resistor, or sits on a regulator tube, and its capacitor sets part of the bass. On Philips' own amplifier table for the EF86 the bench settles ten of twelve rows within 9 % of the printed current.
- **Clipping.** A stage clips where its grid reaches 0 V or its plate current falls to 5 % of the bias current.
- **Past the clip.** A grid past 0 V draws current, as in Koren's SPICE models (a diode and 2 kΩ): it loads whatever drives the grid, lifts an unbypassed cathode, and through a coupling capacitor holds the grid lower while the tone lasts (blocking). Asked for more than it can make, the chain is driven harder in proportion, as turning the volume up would. ngspice, running the netlist the bench exports, agrees with it on every design (`node tools/spice.js`).
- **The ends of the band.** Bass and treble are solved whole, not as separate corners multiplied: at the bottom each stage's transformer or choke with its coupling, cathode and screen capacitors; at the top every valve's capacitances with what drives it, its grid stopper and the stage after it. On the netlists the bench exports, ngspice agrees within 0.25 dB at the bottom of every design but one (0.9 dB), and within 0.3 % of the treble corner on 42 of the 44 whose capacitances are known. Transformer leakage and the cable are not in the records, and the page says so.
- **Hiss.** Resistors and valves make noise of their own, carried to the output by the gain after them. For an ECC83 and an ECC88 at eleven currents the bench comes within 31 % of what was measured, 15 % on the average.
- **Hum.** Each supply's ripple is worked out from its rectifier, capacitors and chokes, and carried to the output through every stage. A filament on AC adds its own hum, at twice the mains frequency, from the bend of its valve's curves; on three amplifiers whose hum the designer measured, the two together come within 3 dB.
- **Valves in parallel.** A stage can hold two or more units of one valve with plates, grids and cathodes joined, as the 3B7 line stage runs both its sections: n times the current at the same grid and plate, the same µ, 1/n the plate resistance. Ratings, grid current and capacitances count every unit, and the parts list counts envelopes.
- **Operating points.** "Suggest operating points" sweeps plate voltage and current within 85 % of the tube's dissipation rating, for the stage's own load, and maps power (or plate swing, for a driver) against distortion at the present level.
- **Links.** The address bar keeps the whole bench setup, so a link reopens it.

Before it suggests anything, the bench has to reproduce known numbers: the data sheets' own rows, and the Plinth 45 hand calculation under the same assumptions (`tests/bench.test.js`).

## Tubes and parts

`#/tubes` lists the tube models with their fit errors. `#/parts` is the parts bank: facts from makers' sheets, the designs that use each part, and what named designers report about it, in our words with a link. Parts marked "to check" carry only what the designs say until the maker's data is read.

## Records, build and tests

The records are JSON files in `data/tubes/`, `data/designs/` and `data/parts/`. One script checks them, fits the tube models, works out the figures the lists show and writes `app/data.js` (Node.js 18 or later, no packages):

```
node tools/build.js           # check the records, fit the tubes, write app/data.js
node tools/build.js --check   # fail if app/data.js is out of date
node --test                   # engine, records and the generated data
node tests/e2e.js [folder]    # every page in Chromium, with screenshots, and the Workshop played on both boards
node tools/shoot.js           # the designs' pictures, taken from the 3D bench where a layout changed
node tools/spice.js [design]  # each design's netlist through ngspice, beside the bench
```

The build refuses a design whose author's number differs from the bench unless the record says why (`bench_note`). `tests/e2e.js` needs Playwright installed globally (`npm i -g playwright`, then `npx playwright install chromium`).

The bench's "Export a netlist (SPICE)" writes the chain for ngspice or LTspice, the bench's figures at the chosen level in its first lines. `tools/spice.js` runs every design's netlist through ngspice (`brew install ngspice`, `apt install ngspice`) and prints the two side by side; `--fixture` rewrites the stored run of Plinth 45 that `tests/netlist.test.js` holds the bench to, and `--evidence` the table behind the page "How sure the figures are" (`#/evidence`), which sets every figure that designers measured on their own amplifiers beside the bench's.

To add a design, copy the closest record in `data/designs/`, change it, and run the build.

## How the records are read

An AI reads them from the designers' pages and the makers' sheets, and every page says how far that has gone: "to check" is one reading, "read twice" means that a second reader compared the record with its source and what it found was put right, "checked" that a person has done so. No record is marked checked yet. `tools/content/readings.json` logs those readings and how many planted errors the readers found (95 of 100). The valves are read once so far, except for the two things that a wrong digit makes dangerous or misleading: the limits and the capacitances of 74 of the 79 were compared a second time with the pages of the makers' sheets, and 13 records put right. The bench is a separate test: it runs each circuit from its parts and sets the result beside the author's own figures. Compare a value with its source before you build on it.

## Sources

Designers' own sites, headphone-amplifier designers and a few print-era classics, each checked for its robots file and terms before it is read. diyAudio threads come in only from pages saved by hand; nothing here fetches diyAudio.

## Licences

Code: MIT (`LICENSE`). Content (design, tube and parts records, drawings, the Plinth 45 material): CC BY-NC-SA 4.0 (`LICENSE-CONTENT.md`). three.js keeps its own MIT licence. Collected designs stay their authors'; the records hold facts and links.

## Plinth 45

A 45 output triode with a C3g driver and Lundahl transformers, in two boxes: the amplifier (270 × 240 × 162 mm) and its power box (280 × 200 × 120 mm).

- **`plinth45.html`**: the project page. **`plinth45-viewer.html`**: the 3D viewer. One file, no network requests; download it and double-click, or open it on the website.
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
