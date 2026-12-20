# Workshop: build an amp like a game

Design for the game mode of SET amp designs, version 2 (2026-12-20). Version 1 was reviewed cold the same day; this
version takes its findings: the record is the board, recipes in three shapes, a per-part stress model (E14) before any
failure event, anchored points for sets, overlays and a budget for tension, and a first mission built from a bag.

The owner's brief:

> "i can't play this like i play with lego" · "make it like playing a game" · "a game like people build a city, build a
> bridge etc... but here it is build an amp" · "and play by component wise" · "and it will simulate its output" · "also
> not just as headphone, can be speaker amp too" · "make sure you design this game properly" · "so in the future for
> example we release more components, etc, it can still do"

Working title: **Workshop**. The verb on every button: **Build**.

## 0. Pitch

Build a single-ended valve amplifier part by part on a baseplate, switch it on, and watch, read and hear what each
choice does: speaker amps, headphone amps and line stages, every number from the same engine as the bench.

| Game | What we take |
|---|---|
| Lego | studs: a brick fits where its pins fit; sets with a bag of bricks; free build |
| Poly Bridge | build, then test; stress shown on every member; failure is a show, and cheap to retry |
| City builders | utilities flow along networks (B+, filaments) and overlays show one quantity at a time; a budget |
| Kerbal Space Program (the hangar) | parts bin by category; an engineer's report lists what is missing before launch |
| Shenzhen I/O | fixed sockets on a board; a verification scope; your score against par |

## 1. Experience targets

Moments a player should be able to retell, each one a rule of amp design met in play:

1. "I put a 220 Ω resistor under the 45 and the plate went cherry red, so I tried 1.8 kΩ and it lit gold."
2. "It hummed until I put a choke in the supply; the ripple overlay went from red to blue along the B+ line."
3. "I swapped the Coleman for an LM317 and the noise needle jumped."
4. "My 300B gave 8 W into the 8 Ω tap but only 5 W into the 4 Ω tap with the same speaker."
5. "I rebuilt Bartola's 71A, then beat its distortion with less heat."

## 2. Knowledge → mechanic

Every rule here is one the engine computes; none is decoration. The last column names the engine output behind it.

| Rule | Object handled | Decision | Misconception in play | Feedback | Engine |
|---|---|---|---|---|---|
| Bias sets the current; a plate sheds only so much heat | cathode resistor, diodes, bias pot | power and low distortion against plate heat | too small a resistor | plate glows red in proportion; past 110 % the valve fails; heat overlay | E13 point, plate rating |
| The valve sees the speaker through the transformer | output transformer, the tap the load plugs into | power against distortion against damping | wrong ratio or tap | power and distortion meters; flat tops on one side | `power`, `thd`, `zout` |
| A stage swings only so far; gain must be staged | driver valve, its load, coupling, input pot | full power from the source | weak driver | "full volume: 0.4 W of 2 W"; the limiting stage marked | `gain`, clipping limit |
| The supply must hold its voltage and carry little ripple | winding, rectifier, capacitors, chokes or resistors | quiet B+ against heat, part count, switch-on peak | one small capacitor | ripple overlay along the rails; trace rides on ripple; hum needle | supply tree (E2, E3) |
| Every part has a rating; switch-on is the worst moment | capacitor voltage, resistor wattage, choke current | a smaller part against margin | 400 V capacitor on a 424 V node | the part bulges or smokes at switch-on | E14 (new) |
| Capacitors set the bass corner | coupling and bypass capacitors | bass against size | 10 nF into 100 kΩ | response strip falls at the low end | `lf` |
| A directly heated filament is in the signal path | filament board: Coleman, LM317, constant voltage | quiet against heat | regulator into a filament-bias resistor | noise needle and noise overlay | E12 |
| Output impedance meets the headphone or speaker | tap, valve, stage choice | damping against power | high output impedance into 32 Ω | damping read-out at the load | `zout` |

## 3. Loops

- **Core loop:** read the goal → pick a part → place it or turn its value → switch on → the amp answers on the board
  → read which goal ticked and why.
- **Moment loop (seconds):** pick a brick → the studs it fits light → drop: it snaps with a click → while the amp is
  live, dragging a value dial moves the trace, glow and needles continuously, with a ghost of the previous trace and,
  in a set, the par trace.
- **Run loop (minutes):** build, switch on, read the test report, fix, earn stars. The report shows the near miss
  ("0.93 W of 1 W, 7 % short; the 45 runs at 72 % of its plate rating: room to run hotter") and names the part
  behind each missed star.
- **Meta loop (hours):** the shelf: amps you built, valves you have lit ("31 of 52"), sets rebuilt, stars per mission.
  New valves, parts and designs released later join these collections by themselves.

Tension comes from a **budget**: every build shows its heat (W) and its part count, both computed already. Missions
set limits on them; par designs show theirs. The best answer is never just "the biggest part".

## 4. Modes

| Mode | What it is | Content from |
|---|---|---|
| Missions | a short campaign, one rule per mission, later ones combine; one to three stars | `data/game/missions.json` |
| Sets | every design in the library, playable: open it built and mod it, or empty with its bag of bricks; its own figures are par | the design records |
| Free build | speaker, headphone or line stage; every shelf; optional challenges drawn from a set's figures ("match the 71A with less heat") | the whole catalogue |

## 5. The baseplate

The engine evaluates a chain of stages, so the board is a baseplate with fixed plots, as a Lego baseplate fixes where
studs are. Free wiring is out (section 14).

```
 SOURCE   INPUT     STAGE 1 (driver)              STAGE 2 (output)            LOAD
 [DAC]───[pot]──┬──grid ( valve ) plate──┬─couple─grid ( valve ) plate──[ OPT ]──tap──[ speaker ]
                │      bias              │               bias
                │   [cathode][return]    │           [cathode][return]
 FEEDS  ════ B+ ════╤══[dropper]══ stage 1 feed ═══════════╤══════════════ stage 2 feed
 POWER  [winding][rectifier][C1][L1|R1][C2][L2|R2][C3]    [bias winding][rectifier][C1][R1][C2]  (negative)
 FIL.   one filament stud per directly heated valve · one heater stud for the rest
```

- **Plots and studs.** Source, input, a plot per stage, a coupling gap between stages, an optional follower plot,
  the load, the feeds row, the power plot and the filament row. Studs are typed by the port kinds the module records
  already use (`plate`, `cathode`, `grid`, `dc-in`, `dc-out`, `ac-in`, `filament`, `signal-in`, `signal-out`,
  `ground`) and named within their plot (a stage's bias plot has a `cathode` stud and, on a directly heated valve fed
  by a current-source board, a `return` stud).
- **Stages.** A valve dropped on the empty plot left of the first stage makes a new stage: up to three valve stages,
  and a follower board in the gap before the output.
- **One channel drawn, two built.** A "×2" badge sits on every per-channel part; supplies count both channels and
  one board per directly heated valve. The parts list carries the counts.

## 6. The record is the board

The board's state **is** a format-2 design record, the same shape as the library's. Bricks are a projection of the
record's slots through the recipes (section 7); a plot whose bricks make no module yet keeps them in the slot's place
as `{ "draft": { "bricks": [...] } }`, which the engineer's report names and which blocks switch-on. Every edit
(`Board.put`, `remove`, `change` in `app/game/board.js`) returns a new record, so:

- nothing the game does not draw is lost: credits, terms, notes, `assumed` flags, feeds, parts links travel as they
  are;
- undo and redo are a history of records; everything else (points, figures, stress, events) is recomputed;
- "Open on the bench", "Export the record" and the parts list work on any build, unchanged;
- a library design opens on the board by projection, with no conversion step.

What the projection needs beyond today's records, all optional fields on a slot:
`parts: { <recipe slot id>: <part id> }` (already used for supplies) for named bricks (a slot that names its one part
singly, `part`, keeps that form), and `ratings: { <recipe slot id>: <number> }` for the rating a generic brick was given,
in its type's unit (W, V or mA). A param equal to the module's default is not written unless the record had it or the
module marks it required, so a record keeps its shape through any number of edits; the build checks that every
library design rebuilds, brick by brick, to the same record.

A supply with no module is a **stated rail** (the designer's voltage, as several library designs give it) or a **lab
supply** the player puts down (`"ideal": true`: no ripple, no sag, no switch-on peak). Both show as one brick. On the
record a new supply carries `game.plot`, so a feed built before its B+ is never taken for one. The record also carries
`game: { source, load, anchored }`: what is plugged in at each end, and whether it still runs at a library design's
recorded points (section 9).

## 7. Recipes: bricks to modules

Each module record gains a `game` block (or `"game": null`, read as "not on the board yet"). Three shapes:

- **leaf**: slots on named studs of one plot, each slot one brick filling one param;
- **ladder**: ordered positions; a position may be a choice (`choke` or `resistor`) and a run may repeat
  (sections 1 to 2);
- **board**: one brick is the whole module, with the module's own params as its dials.

Two more keys: `spans` (a brick that claims more than one plot: transformers) and `requires` (a module that needs
another on the board: fixed bias needs a negative supply; placing the pot offers to add one). Matching is by
(plot, stud, bricks), never bricks alone.

### The 24 modules

| Module | Shape | Plot · studs | Bricks → params | Notes |
|---|---|---|---|---|
| input-volume | leaf | input | pot → `r_ohm` | the drive knob in the top band is the source level; the pot is the part |
| input-grid-leak | leaf | input | resistor → `r_ohm` | |
| cathode-r | leaf | bias · cathode | resistor R → `r_ohm` | |
| cathode-rc | leaf | bias · cathode | R → `r_ohm`; capacitor across R → `c_uF` | ghost stud on a lone R: "bypass capacitor" |
| diode-bias | leaf | bias · cathode | diode or LED, repeated 1–6 → `n` | the brick's forward voltage fills a new `vf_v` param (default the model's 0.8 V) |
| filament-bias | leaf | bias · return | resistor → `r_ohm`; `filament_a` from the valve | the `return` stud exists only on a directly heated valve fed by a current-source board |
| fixed-bias | leaf, requires bias-supply | bias · grid | bias pot → `v` | |
| resistor-load | leaf | plate | resistor → `r_ohm` | |
| choke-load | leaf | plate | choke → `l_h`, `dcr_ohm` | |
| ccs-load | board | plate | current-source board; its current dial sets the stage's `ia_mA` | E13 takes the current as set |
| bartola-gyrator, bartola-fet-gyrator | board | plate | the board; current as for ccs-load | |
| output-transformer | leaf, spans plate + load | plate | transformer → `ratio`, `rp_ohm`, `rs_ohm`, `lp_h`, `taps` | the load brick plugs into a tap; the tap picks the ratio |
| interstage-transformer | leaf, spans plate + couple | plate | transformer → `ratio`, `rp_ohm`, `rs_ohm`, `lp_h`, `damping_ohm` | takes the gap's place: no coupling capacitor, no grid leak |
| capacitor-coupling | leaf | couple | capacitor → `c_uF`; resistor to ground → `rg_ohm` | a capacitor alone leaves the next grid floating: the report says so |
| bartola-source-follower | board | follower gap | the board → `ia_mA`, `series_ohm` | |
| bplus-supply | ladder | power · B+ | winding → `v_ac_rms`, `r_ohm`, `wave`; rectifier → `rect`; C1, [choke or resistor, C2] × 1–2 → `c1_uF`, `l1_h` or `r1_ohm`, … | resistor sections are new params (the ladder model already takes them); `load_mA` derived |
| bias-supply | ladder | power · bias | winding, rectifier, C1, [resistor, C2] × 1–2 | negative |
| rc-decouple | leaf | feeds · between a rail and a stage | resistor → `r_ohm`; capacitor to ground → `c_uF` | `v_in`, `mA` derived |
| salas-sshv2 | board | feeds | the board → `v_out`, `shunt_mA` | `v_in`, `load_mA` derived |
| coleman-filament-regulator, lm317-filament, cv-filament | board | filament · one per directly heated valve | the board → its raw winding and filter dials; `a`, `filament_v` from the valve | the count is checked: one per valve |
| dc-heater-regulated | board | heater | the board → `v_out`; `a` from the valves | |

Derived params come from elsewhere on the board, as each recipe's `derive` block names them: from the valve
(`valve.filament.a`, `valve.filament.v`, `valve.heater.v`, `valves.heater.a`), which the board fills when missing and
again when the valve changes, so a designer's starved filament survives every other edit; or from the running amp
(`drawn.mA`, `from.v`), which the bench works out when it solves.

## 8. Bricks: the tray

| Shelf | Bricks | Source |
|---|---|---|
| Valves | every valve with a fitted model; output (plate rating 5 W or more, or the record's own `class`) and small | `data/tubes` |
| Resistors | generic: E12/E24 value, wattage 0.5–10 W; bank resistors with values | `data/game/components.json`, `data/parts` |
| Capacitors | generic film or electrolytic: µF, voltage rating; bank capacitors | same |
| Magnetics | chokes, output and interstage transformers, windings | same |
| Rectifiers and diodes | rectifier valves, diodes, LEDs, bridges | `data/parts` (rectifier laws), components |
| Boards | the board modules of section 7 | `data/modules` |
| Sources and loads | DAC (2 V), speaker (4, 8, 16 Ω), headphones (32, 300, 600 Ω), next amp (47 kΩ) | components |

- **Generic brick:** a type with dials and a rating choice, defined in `data/game/components.json` (pins, dial
  ranges and steps, rating choices, art key).
- **Named brick:** a bank part whose record carries a `brick` block: `{ "type", "from": { "design", "slot", "brick" },
  "ratings": [{ "value", "unit", "fact" }] }`. Its values are those of the design that records the part, with that
  record's sources and assumptions; a part with no design behind it gives `values` with the sheet's words in `quotes`.
  Each rating names the fact it comes from. A part without a `brick` block shows as "values not entered yet" and
  cannot be placed. A brick type lists what its bricks carry beyond the player's dials in `carries` (an output
  transformer's ratio and taps, a rectifier's part), so the build can check every recipe against real fields.
- **Lab supply and heater winding:** stand-ins for a whole supply, so a first build can skip the power plot.
- Each brick shows its value and rating on its face. Nothing needs hover.

## 9. E13: operating points from the parts

A record names each stage's plate voltage and current; the bench moves the bias to follow them. The game runs the
other way: the parts set the point.

| Unknown | Equation | From the records |
|---|---|---|
| plate current `ia` | `Vfeed − ia·Rdc = va + vk`, `ia = plateCurrent(va, vg)` | `model.load`: resistor `r_ohm`, choke `dcr_ohm`, transformer `rp_ohm` |
| cathode `vk`, grid `vg` | resistor: `vk = (ia + ig2)·Rk`, `vg = −vk`; diodes: `vk = n·vf`; filament bias: `vk = (ia + If)·R`; fixed: `vg = v`, `vk = 0` | `model.cathode` |
| current-set loads | `ia` as set; `va` from the valve law; out of room if `va + vk` exceeds the rail | `model.load`: `ccs`, `mu-follower` |
| rails | B+ from the ladder under the summed current (E2); dropper `Vin − R·I`; regulator holds `v_out` with room | the supply tree, `railsOnly` |

- Each stage is one bracketed root (the residual falls monotonically from 0 to the current that empties the plate),
  solved by the Illinois method (E1). Rails and currents iterate to 0.1 %; if they do not settle in 30 rounds the event
  is "the amp will not settle", never a hang.
- **Anchored sets.** A library design opens at its recorded points, so its figures equal the library page's. The first
  change to a part on the DC path switches the build to points from parts, with a one-time note naming the gap
  ("with the original parts the 45 would sit at 262 V 33 mA, not the recorded 250 V 30 mA: the supply's winding is
  assumed").
- Acceptance: listed per design in the test, not "each design whose supply is complete"; designs with assumed windings
  or gyrators carry their measured gap.
- Budget: E13 with the evaluation within 150 ms on a desktop and 600 ms at four times slower CPU, measured in the e2e
  on Plinth 45 and on the 26 gyrator design. While a dial is dragged only points and figures update; distortion follows
  on release.

## 10. E14: stress on every part

Failure events need a quantity per part; today only the valve's plate has one. E14 computes, for each brick of a
solved build, what it carries against its rating:

| Part | Quantity | How |
|---|---|---|
| valve | plate dissipation, plate voltage | E13 point against `limits.pa_w`, `limits.va_v` |
| supply capacitor | switch-on peak and in-use voltage | the ladder's per-node maxima over the stepped switch-on (E2 records them) |
| series choke or resistor | current, dissipation | the ladder's series currents (E2) |
| rectifier | peak current, inverse voltage | the ladder's diode current; the part's ratings |
| cathode resistor, bypass capacitor | `ik²·Rk`, `vk` | E13 |
| plate resistor, choke, transformer primary | `ia²·R`, `ia` | E13 |
| coupling capacitor | the driver's feed at switch-on (no current flows yet) | the rail's peak, marked conservative |
| dropper | `I²·R`; its capacitor sees the input rail at switch-on | supply tree |
| filament board | heat, headroom at the trough | E12 |

A generic brick's rating is the one the player gave it; a named brick's comes from its `brick.ratings`; a part with no
rating shows "rating not known" and raises no event.

## 11. Switch-on: what the simulation shows

1. Mains switch: a click.
2. Filaments ramp: directly heated glow orange, heaters dull red.
3. B+ rises to its switch-on peak, then settles as the valves draw. Parts over their rating fail here.
4. Plate current needles rise; a plate past its rating glows red in proportion.
5. Signal: the source plays 1 kHz at the drive level. The trace flows through the stages (brass), the scope draws the
   output, the meters settle.
6. Events pin to the parts that caused them, then list in the top band.

The full sequence (about 2.5 s) plays the first time in a session; later switch-ons take 400 ms, the full one stays on
a button. Under reduced motion the settled state shows at once. After switch-on the amp stays live.

## 12. Overlays

One quantity at a time, drawn along the rails and on every part, the city builder's layers:

| Overlay | Shows | Engine |
|---|---|---|
| Voltage | each node's DC, and the switch-on peak on supply parts | E13, E14 |
| Current | each branch, as flowing dots in proportion | E13, supply tree |
| Ripple | ripple on each rail, from red to blue as it is filtered | supply tree (E2, E3) |
| Heat | each part's dissipation against its rating | E14 |
| Noise | where filament and supply noise enters and how much reaches the load | E12 |

## 13. Events

Every event comes from a computed quantity; none from a guess.

| Event | Trigger | Tier | In the world | Words |
|---|---|---|---|---|
| plate hot | dissipation over 90 % of rating | warn | plate tinted red, gauge near its line | "The 45 runs at 96 % of its plate rating." |
| valve fails | over 110 % | fail | plate red, glass dark, an icon; the stage goes silent | "The 45 failed: 13.1 W on a 9.9 W plate." |
| over voltage | a part's voltage over its rating (E14) | fail | the part bulges, an icon | "424 V at switch-on on a 400 V capacitor." |
| part hot | dissipation over rating; over twice: smoke | warn, fail | browned body, smoke | "The 7.5 kΩ dropper burns 6 W in a 5 W part." |
| clipping | the drive asks past the chain's limit | warn | the limiting stage marked; flat tops | "Flat at 1.2 W: the C3g's grid reaches 0 V first." |
| short of gain | full drive gives less than the goal | warn | drive knob at its stop | "Full volume: 0.4 W of the 2 W asked." |
| hum heard | hum at the listener over 20 dB SPL | warn | ripple on the trace, hum needle | "Hum at your ears: 26 dB SPL, above a quiet room." |
| regulator drops out | filament board margin below 0 | warn | the board's lamp amber | "The Coleman has 0.4 V too little at the trough." |
| will not settle | E13 does not converge | fail | the power lamp blinks twice | "The supply and the valves do not agree on a point." |
| missing link | no bias, load, coupling, feed or supply; a floating grid; a filament without a board | blocks switch-on | the empty stud pulses | the engineer's report names it |

Hum and noise are judged at the listener: SPL = the load's sensitivity + 10·log10(power). Load bricks carry a typical
sensitivity (speaker 90 dB/W at 1 m, headphones 100 dB/mW), shown as assumed and editable. The engine treats a speaker
as a plain resistance, so its impedance swings are not in the results; the report says so.

## 14. Out of scope

No free wiring, global feedback, push-pull or paralleled valves: the engine evaluates a chain. Frequency response from
the corners only. Whatever is not simulated shows as "not simulated", never guessed.

## 15. Goals, stars, par, hints

- Goals use the bench's figure ids (`power`, `thd`, `hum`, `noise`, `zout`, `gain`, `lf`, `hf`, `heat`, `highest`) plus
  part count and "no failures".
- One star for the goal, two for a quality line, three for a stretch inside the budget. Each mission ships a reference
  build (a record) that earns three stars; an empty board earns none (both tested on every engine change).
- Par: the library designs of the same type and load, with their figures, on the report.
- Every missed star says which figure missed and which part moves it. A hint lights the one stud that matters and
  costs the third star.

## 16. Missions (first campaign)

| # | Mission | Teaches | Bag |
|---|---|---|---|
| 1 | First light | bias and plate heat | a 45, an output transformer, 32 Ω headphones, three resistors, a capacitor; the power plot built |
| 2 | Speaker | load and tap | a 300B, a transformer with 4 and 8 Ω taps, an 8 Ω speaker, bias parts |
| 3 | Quiet, please | supply filtering | a working amp, an empty supply ladder, capacitors, a choke, resistors; a heat limit |
| 4 | Drive it | gain staging, coupling | a driver valve, its load, coupling parts; the output stage built |
| 5 | Bass | low-frequency corners | coupling and bypass capacitors of several sizes |
| 6 | Line stage | plate loads | a small valve, a resistor, a choke, a current-source board; 47 kΩ load |
| 7 | Filaments | E12 | Coleman, LM317 and constant-voltage boards |
| 8 | Switch-on | ratings | capacitors of several voltages, droppers of several wattages |

## 17. The first minute (mission 1)

- **0 s.** Ready card: "Light a 45 and play your headphones. Its cathode resistor sets its current: too little and
  the plate overheats." Start.
- **3 s.** The board: an empty valve socket glowing, the power plot built, the bag in the tray: a 45, an output
  transformer, headphones, three resistors (220 Ω, 820 Ω, 1.8 kΩ, each with its wattage), a capacitor.
- **5 s.** The player seats the 45 (the only stud lit for it). The plate stud lights for the transformer, the
  transformer's tap for the headphones, the cathode stud for a resistor: each placement lights the next studs.
- **20 s.** The power switch lights: "Switch on". With 1.8 kΩ the 45 glows gold and the headphones play: one star.
  With 220 Ω the plate goes red and the valve fails; the report names the cause; Undo is one click.
- **60 s.** Second star: under 5 % distortion at 100 mW. The ghost stud beside the resistor reads "bypass capacitor".

## 18. Screens and states

```
 Home ─ Build an amp ─┬─ Missions ─ ready card (goal, 2–3 rules, Start) ─┐
                      ├─ Sets ───── ready card (par, Start) ─────────────┼─ Build ⇄ Live ─ Report ─┬─ Next / Retry
                      └─ Free build: speaker | headphone | line ─────────┘          │              └─ Keep building
                                                                      Esc: menu (resume, restart, settings, exit)
```

No dead ends; one click from a report to the next run; never two dialogs over play.

## 19. Layout, HUD and input

- **The world fills the screen.** A thin top band: goal chips that tick live, stars, budget, power, drive knob,
  overlay switch, undo. A thin bottom band: the tray. The scope and meters stand on the bench beside the load.
- **Board in the DOM.** The art is SVG; every stud and brick is an HTML button laid over it (focus rings, live-region
  announcements and e2e tests need real elements).
- **Inspector:** a small card at the selected brick: value dial (− and +, wheel, Shift for a decade, or type a value),
  rating, generic or named part, remove; once live, its stress gauge and its event.
- **Instruments:** simple by default (power, distortion, hum); expert adds output impedance, corners, noise, heat.
- **Phone (390×844).** Tap a brick, then tap a lit stud (the main path); drag only from a long press, so scrolling the
  world never fights a drag. Tapping a plot zooms to it; a minimap shows the whole amp and the engineer's report. Only
  one sheet open at a time: tray, inspector or report. The world keeps at least half the screen. Targets at least 44 px.
- **Keys:** Tab to the tray, Enter picks, arrow keys move between fitting studs (announced), Enter places, Esc cancels,
  Delete removes, + and − (or Page Up and Page Down) step a value, Shift for a decade, P switches on, O cycles overlays,
  Ctrl+Z and Ctrl+Shift+Z undo and redo.
- **Live regions:** events polite; a failure that blocks switch-on assertive, once.

## 20. Look and sound

- The site's language: dark field, brass for signal, blue for standing current and DC, red for heat and danger, always
  with an icon and words. Bricks drawn from above like toy bricks: chunky, rounded, a lit top face, pins as notches
  coloured and shaped by port kind. Valves as glass with glowing filaments. The baseplate a dark chassis with a faint
  stud grid.
- A snap is a 120 ms settle. A failure gets one moment of drama (a pop, smoke), never more than three flashes a second.
- Sound is off until turned on: a click on snap, mains hum at switch-on, and **Listen**: a tone rendered with the
  build's own harmonics, hum and noise at their true relative levels and a fixed safe loudness. Hum below about 150 Hz
  may not come through a phone speaker; Listen says so, and offers hum raised 40 dB, labelled as raised, for training.

## 21. Accessibility

WCAG 2.2 AA: text contrast 4.5:1, meter fills, studs and glows 3:1 against the field; visible focus; every action by
keyboard and by touch, nothing drag-only or hover-only; reduced motion honoured; colour never the only signal.

## 22. Saving, sharing, versions

- The shelf lives in this browser (localStorage), with export and import, since a page opened from `file://` may lose
  its storage.
- A share link carries the build as the bench's links do (changes against a design, or the whole record), with a
  `format` number; links longer than 2,000 characters fall back to a file.
- Saves, missions and links carry a `format` number and migrate. A valve, part or module removed later shows as
  "retired" on a saved board, and the build still opens.

## 23. Extensibility: what a release needs

| Released later | Added as | Code change |
|---|---|---|
| a valve | `data/tubes/<id>.json` with a fitted model of a known law (optional `class`) | none: Valves shelf and the "valves lit" collection, by id |
| a part | `data/parts/<id>.json` with a `brick` block of a known type | none |
| a module the engine can model | `data/modules/<id>.json` with ports and a `game` block over existing plots, studs and brick types | none |
| a design | `data/designs/<id>.json` | none: a set, its figures par; "view only" if a slot's module has `"game": null` |
| a mission | an entry in `data/game/missions.json` with its reference record | none |
| a new brick type, stud kind, plot, model law or model kind | art and fit rules, engine, tests | yes, engine first |

`tools/build.js` refuses a release that breaks these: every module has a `game` block or `"game": null`; slots name
real params, plots, studs and brick types; every design projects onto the board or is marked view only; every part's
`brick` values carry quotes; every mission names real figures and loads and its reference build earns three stars
with the engine of the day.

## 24. Code

| File | Holds |
|---|---|
| `app/work.js` | E13 `solvePoints`, E14 `stress` (beside the bench's record operations they use) |
| `app/game/catalogue.js` | bricks from the data: valves, parts, components, boards; fit rules |
| `app/game/board.js` | projection of a record onto plots and studs; edits as record operations; recipes, ghost studs, the engineer's report |
| `app/game/play.js` | switch-on, events, overlays, goals, stars, par, hints |
| `app/views/board.js` | the baseplate's SVG art, bricks, glow, overlays, instruments |
| `app/pages/workshop.js` | the page: tray, inspector, bands, input, sound, saving |
| `data/game/components.json`, `data/game/missions.json` | brick types, sources, loads; the campaign |

Classic scripts, as elsewhere: the app keeps working from `file://`.

## 25. Phases and checks

| Phase | Builds | Checked by |
|---|---|---|
| G1 | `game` blocks for all 24 modules, components, part `brick` blocks for the designs' parts, E13, E14, catalogue, projection and edits, engineer's report | unit: each module matches its own recipe and no two match the same (plot, stud, bricks); every design projects and rebuilds to the same slots; E13 per design with its stated gap; E14 by hand on Plinth 45 |
| G2 | the Workshop page: baseplate, tray, placing by tap, drag and keys, inspector, undo, report | e2e: a 45 amp built from a bag by taps at 390 px and by keyboard at 1280 px |
| G3 | switch-on, live instruments, overlays, events, test report | unit: 220 Ω fails a 45, a 400 V capacitor fails at switch-on; e2e: glow, meters, report; time budget |
| G4 | missions, sets, free build, stars, par, hints, shelf, share link | each mission's reference earns three stars, an empty board none |
| G5 | Listen, navigation (home leads with Build an amp), design critique, accessibility review, cold review, phone pass | findings fixed; e2e and layout law at 1280, 390 and 360 px |

Design notes drawn from two MIT-licensed game-design guides (hkuds/game-anything: `ga-game-design`, `ga-ux-flow`): the
knowledge-to-mechanic table, three loops, the first purposeful action inside 30 seconds, every action by key and touch,
and the cause of every failure visible when it happens.
