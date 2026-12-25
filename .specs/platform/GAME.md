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

A set starts from a blank board of the design's kind that keeps the design's load, channels and input. Its bag holds
the design's own bricks: named parts as themselves, boards as their modules with the values the designer set (a
filament current, say), a stated rail as a stated rail, and each part's rating as the designer gave it, or none where
the design states none (a default would smoke a 10 Ω filament-bias resistor the design never rated). Built back on
the board, the bricks give the design's own record again, so its figures equal par.

## 5. The baseplate

*(Its look and the layout of section 19 are replaced by the breadboard of section 26; the plots, studs and growth below are
still the model it draws.)*

The engine evaluates a chain of stages, so the board is a baseplate with fixed plots, as a Lego baseplate fixes where
studs are. Free wiring is out (section 14).

```
 SOURCE   INPUT     STAGE 1 (driver)              STAGE 2 (output)            LOAD
 [DAC]───[pot]──┬──grid ( valve ) plate──┬─couple─grid ( valve ) plate──[ OPT ]──tap──[ speaker ]
                │      bias              │               bias
                │   [cathode][return]    │           [cathode][return]
 FEEDS  ════ B+ ════╤══[dropper]══ stage 1 feed ═══════════╤══════════════ stage 2 feed
 POWER  [winding][rectifier][C1][L1|R1][C2][L2|R2][C3]    [bias winding][rectifier][C1][R1][C2] → [regulator]  (negative)
 FIL.   one filament stud per directly heated valve · one heater stud for the rest
```

- **Plots and studs.** Source, input, a plot per stage, a coupling gap between stages, an optional follower plot,
  the load, the feeds row, the power plot and the filament row. With fixed bias the power plot gains the bias supply
  and, after it, an optional bias regulator, which sits between the bias supply and the grids as a feed sits between
  the B+ and a plate (#32). Studs are typed by the port kinds the module records
  already use (`plate`, `cathode`, `grid`, `dc-in`, `dc-out`, `ac-in`, `filament`, `signal-in`, `signal-out`,
  `ground`) and named within their plot (a stage's bias plot has a `cathode` stud and, on a directly heated valve fed
  by a current-source board, a `return` stud).
- **Stages.** A valve dropped on the empty plot left of the first stage makes a new stage: up to three valve stages,
  and a follower board in the gap before the output.
- **The board grows with the build (#33).** A blank board is the signal row alone: source, input, the socket, the
  load. Seating a valve brings its bias, plate load and filament; a plate load brings its feed, and a feed the B+; fixed
  bias brings the bias supply. A plot also shows when it holds a brick, when the report asks for something on it, when
  the player is at it, and once it has shown, so the board never shrinks under the player. A brick in hand shows, faint,
  the new ground beyond the board that takes it, so a supply can still be built first. New plots rise into place, and
  the plot the player is at holds still on the screen while rows grow above it.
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
recorded points (section 9). A library design keeps its own load, which the bench drives: where it is not on the shelf
(Ciuffoli's 150 Ω headphones, a preamplifier's 100 kΩ), the shelf's nearest is its `game.load`, and the load brick
shows the design's own ohms and says so.

## 7. Recipes: bricks to modules

Each module record gains a `game` block (or `"game": null`, read as "not on the board yet"). Three shapes:

- **leaf**: slots on named studs of one plot, each slot one brick filling one param;
- **ladder**: ordered positions; a position may be a choice (`choke` or `resistor`) and a run may repeat
  (sections 1 to 2);
- **board**: one brick is the whole module, with the module's own params as its dials.

Two more keys: `spans` (a brick that claims more than one plot: transformers) and `requires` (a module that needs
another on the board: fixed bias needs a negative supply; placing the pot offers to add one). Matching is by
(plot, stud, bricks), never bricks alone.

### The 36 modules

| Module | Shape | Plot · studs | Bricks → params | Notes |
|---|---|---|---|---|
| input-volume | leaf | input | pot → `r_ohm` | the drive knob in the top band is the source level; the pot is the part |
| input-grid-leak | leaf | input | resistor → `r_ohm` | |
| cathode-r | leaf | bias · cathode | resistor R → `r_ohm` | |
| cathode-rc | leaf | bias · cathode | R → `r_ohm`; capacitor across R → `c_uF`; a second capacitor → `c_up_uF`, optional | ghost stud on a lone R: "bypass capacitor". A capacitor alone goes to ground or up to the feed, a choice on its card (`c_to`). Of two, one goes each way: the second takes the way the first leaves, a third replaces the one to ground, and the one up stays up when the other comes off. The second place is offered only under a transformer, where the pair can cancel the supply's hum (E26) |
| diode-bias | leaf | bias · cathode | diode or LED, repeated 1–6 → `n` | the brick's forward drop fills `vf_v` (the model's 0.8 V unless set); a string is all of one kind, so setting one sets them all; a designer's resistor under them (`r_ohm`, E29) rides on the diodes and shows on their card |
| filament-bias | leaf | bias · return | resistor → `r_ohm`; `filament_a` from the valve | the `return` stud exists only on a directly heated valve fed by a current-source board |
| fixed-bias | leaf, requires bias-supply | bias · grid | bias pot → `v` | |
| resistor-load | leaf | plate | resistor → `r_ohm` | |
| choke-load | leaf | plate | choke → `l_h`, `dcr_ohm` | |
| ccs-load | board | plate | current-source board; its current dial sets the stage's `ia_mA` | E13 takes the current as set |
| bartola-gyrator, bartola-fet-gyrator | board | plate | the board; current as for ccs-load | |
| cathode-output | leaf | plate | a straight wire | the valve becomes a cathode follower: its signal leaves at the cathode, so the report refuses a capacitor or fixed bias there (E23) |
| srpp-load | leaf | plate | a second valve (the stage's own type) and a resistor → `r_ohm`; `out` rides quietly on the valve | from a plain stage: the plate resistor stays as the one between the valves, and the coach says to bring it down to the cathode resistor's size (E24) |
| screen-rc | leaf | screen · screen | a resistor → `r_ohm` and a capacitor → `c_uF` | only a pentode has the plot (E30). With nothing on it the bench holds the screen at its sheet's voltage and the report says so; a resistor alone is a draft. `from` rides quietly on the resistor: this stage's supply, or the one before its dropper |
| screen-ref | leaf | screen · screen | a resistor → `r_ohm` and a voltage reference → `v_ref` | the reference and the capacitor take each other's place. It is a gas tube, which glows violet once the B+ is there, or zener diodes (`made_of`, quiet) |
| output-transformer | leaf, spans plate + load | plate | transformer → `ratio`, `rp_ohm`, `rs_ohm`, `lp_h`, `taps` | the load brick plugs into a tap; the tap picks the ratio |
| interstage-transformer | leaf, spans plate + couple | plate | transformer → `ratio`, `rp_ohm`, `rs_ohm`, `lp_h`, `damping_ohm` | takes the gap's place: no coupling capacitor, no grid leak |
| capacitor-coupling | leaf | couple | capacitor → `c_uF`; resistor to ground → `rg_ohm` | a capacitor alone leaves the next grid floating: the report says so |
| direct-coupling | leaf | couple | a straight wire | takes the gap alone: a capacitor or a grid leak there gives way to it. The report says what cathode resistor the next valve now needs, and blocks it at a line output or into fixed bias (E18) |
| parafeed-output | leaf | couple, after the last valve | capacitor → `c_uF`; output transformer → `ratio`, `rp_ohm`, `rs_ohm`, `lp_h`, `taps`; a resistor across it → `shunt_ohm`, optional | the plot is there once the plate load is no transformer; `to` rides quietly on the transformer, a choice on its card: the cold end to ground or back to the cathode. The report names a capacitor that suits the transformer where the one there does not, and a transformer put on the plate takes the whole coupling's place (E25) |
| bartola-source-follower | board | follower gap, or after a line stage's last valve | the board → `ia_mA`, `series_ohm` | after a line stage's last valve it goes on by a straight wire and takes the output capacitor over; taken off, it gives it back (E28) |
| tubelab-powerdrive | board | follower gap | the board → `ia_mA`, `series_ohm` | `feeds`: it runs from the B+ and the bias supply, and draws its current there |
| bplus-supply | ladder | power · B+ | winding → `v_ac_rms`, `r_ohm`, `wave`; rectifier → `rect`; C1, [choke or resistor, C2] × 1–2 → `c1_uF`, `l1_h` or `r1_ohm`, … | resistor sections are new params (the ladder model already takes them); `load_mA` derived |
| bplus-rc-supply | ladder | power · B+ | winding, rectifier, C1, [resistor, C2] × 1–2 | resistors in place of chokes |
| bias-supply | ladder | power · bias | winding, rectifier, C1, [resistor, C2] × 1–2 | negative |
| bartola-hv-led-reference | board | bias regulator | the board → `v_out` | its designer gives "more than 100 dB", so the ripple it passes is a bound |
| rc-decouple | leaf | feeds, between a rail and a stage | resistor → `r_ohm`; capacitor to ground → `c_uF`; a second resistor to ground → `bleed_ohm`, which the recipe can do without (`optional`) | `v_in`, `mA` derived |
| lc-decouple | leaf | feeds, between a rail and a stage | choke → `l_h`, `r_ohm`; capacitor to ground → `c_uF` | a choke dropped on the dropper makes this one |
| output-tap | leaf | feeds, a stage in front of an output transformer | a straight wire → `frac` | the same wire brick; offered only where the next stage has a transformer to tap (E19) |
| salas-sshv2 | board | feeds | the board → `v_out`, `shunt_mA` | `v_in`, `load_mA` derived |
| coleman-filament-regulator, lm317-filament, cv-filament, crc-filament | board | filament · one per directly heated valve | the board → its raw winding and filter dials; `a`, `filament_v` from the valve | the count is checked: one per valve. `crc-filament` has no regulator, and a hum pot as a choice on its card: the report says how much ripple the filament keeps and whether the pot takes it out of the signal (E27) |
| dc-heater-regulated | board | heater | the board → `v_out`; `a` from the valves | |

A wire on a feed goes to the next stage. Where that stage has an output transformer it reaches the tap (`output-tap`);
where it has none, and a dropper or a regulator of its own, the two stages share that node: the record gives both the same
feed, the board shows its parts once, on the next stage's plot, and draws the wire to the top of that stage's plate load.
A part put in the wire's place gives the stage a feed of its own again. It makes no module, so the table has no row for it.

A lab supply on a stage's feed, or a designer's stated rail there, is a supply of its own: it has no `from`, and the B+ no
longer carries that stage. A dropper or a regulator put in its place runs from the B+ again. The schematic draws such a
stage with its own rail's name, not hung from the B+.

The heater winding has a second value, how far it is lifted above ground. The record keeps it with each stage that has a
cathode (`heater.lift_v`), since it is their cathodes it has to suit; the board shows it once, on the winding.

Derived params come from elsewhere on the board, as each recipe's `derive` block names them: from the valve
(`valve.filament.a`, `valve.filament.v`, `valve.heater.v`, `valves.heater.a`), which the board fills when missing and
again when the valve changes, so a designer's starved filament survives every other edit; or from the running amp
(`drawn.mA`, `from.v`), which the bench works out when it solves.

A recipe slot may be `optional` (its part is there only where the design has it, and leaves no draft behind) and may carry
a `quiet` param, which rides on the brick only when it is not the usual one (a bypass capacitor `to` the feed). What its
place makes of a part is `fixed`: the second capacitor on a cathode goes up to the feed, and stays so when it is moved into
the first one's slot. A named part
wired two ways (an LL1660 as a line output and as an interstage) lists the second under its brick's `also`, with the design
that wires it so, and stands in the tray as each.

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
- **Valves in parallel (E17):** a set whose design runs two or more units of one valve in parallel on a stage (the
  Bartola 3B7 line stage: both sections) brings them as one brick, "3B7 × 2", at the designer's point, its rating "W
  plate each". The tray keeps single valves; putting a single valve in that socket ends the pair.
- Each brick shows its value and rating on its face. Nothing needs hover.

## 9. E13: operating points from the parts

A record names each stage's plate voltage and current; the bench moves the bias to follow them. The game runs the
other way: the parts set the point.

| Unknown | Equation | From the records |
|---|---|---|
| plate current `ia` | `Vfeed − ia·Rdc = va + vk`, `ia = plateCurrent(va, vg)` | `model.load`: resistor `r_ohm`, choke `dcr_ohm`, transformer `rp_ohm` |
| cathode `vk`, grid `vg` | resistor: `vk = (ia + ig2)·Rk`, `vg = −vk`; diodes: `vk = n·vf`; filament bias: `vk = (ia + If)·R + Vf/2`, the grid measured from the filament's mid-point, `Vf` the filament's own voltage (its supply's setting where the record states one, else the valve's rating); fixed: `vg = v`, `vk = 0` | `model.cathode` |
| current-set loads | `ia` as set; `va` from the valve law; out of room if `va + vk` exceeds the rail | `model.load`: `ccs`, `mu-follower` |
| rails | B+ from the ladder under the summed current (E2); dropper `Vin − R·I`; regulator holds `v_out` with room | the supply tree, `railsOnly` |

- Each stage is one bracketed root (the residual falls monotonically from 0 to the current that empties the plate),
  solved by the Illinois method (E1). Rails and currents iterate to 0.1 %; if they do not settle in 30 rounds the event
  is "the amp will not settle", never a hang. Every third round carries each current to where its sequence heads
  (Aitken's Δ²). A stage whose correction turns back without halving takes half steps from then on: a fixed-bias 300B
  seated at its sheet's 60 mA on a 480 Ω HT swung 145, 2, 517 and 18 mA and ran off; with half steps it settles at
  80 mA in seven rounds (#32).
- Each stage starts from its record's own point. Where the valve cannot hold its current there (a 12AT7 seated at its
  sheet's 99 V under a current source of 9.3 mA), it starts from the plate voltage where it can: with no point there was no
  first supply to draw, and the Simple SE built from its bag never got further.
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
| valve | plate dissipation, plate voltage, cathode current | E13 point against `limits.pa_w`, `limits.va_v` and the continuous current of `limits.ia_mA`, never the peak beside it. A pentode run as a triode has its screen at the plate's voltage: past `limits.vg2_v` that is a warning, as builders do it |
| supply capacitor | switch-on peak and in-use voltage | the ladder's per-node maxima over the stepped switch-on (E2 records them) |
| series choke or resistor | current, dissipation | the ladder's series currents (E2) |
| rectifier | peak current, inverse voltage | the ladder's diode current; the part's ratings |
| cathode resistor, bypass capacitor | `ik²·Rk`, `vk` | E13 |
| plate resistor, choke, transformer primary | `ia²·R`, `ia` | E13 |
| coupling capacitor | the driver's feed at switch-on (no current flows yet) | the rail's peak, marked conservative |
| dropper | `I²·R`; its capacitor sees the input rail at switch-on | supply tree |
| filament board | heat, headroom at the trough | E12 |
| current source, gyrator | the volts left across it to hold its current: a warning when the valve cannot pass the set current with the whole feed across it, and the stage then runs at what it does pass | E13 (#29) |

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
| plate hot | dissipation over 90 % of rating | warn | plate tinted red, gauge near its line | "The 300B runs at 96 % of its plate rating." A sheet that states no maximum (the 45) is rated by its highest operating row, and says so: "The 45 runs at 96 % of its sheet's highest operating row." |
| valve fails | over 110 % | fail | plate red, glass dark, an icon; the stage goes silent | "The 300B failed: 44.2 W on a 40 W plate." On a row rating: "The 45 failed: 28.9 W, past the 9.9 W of its sheet's highest operating row (the sheet states no maximum)." |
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

No free wiring, global feedback or push-pull: the engine evaluates a chain. Valves in parallel only as a set brings
them (section 8). Frequency response from
the corners only. Whatever is not simulated shows as "not simulated", never guessed.

## 15. Goals, stars, par, hints

- Goals use the bench's figure ids (`power`, `vout`, `thd` as a fraction, `h2`, `gain`, `zout`, `lf`, `hf`, `current`,
  `hum`, `noise`, `highest`, `heat`) plus the board's own: `parts` (bricks other than source and load), `fails` and
  `near` (events and parts near a limit), `worst` and `plate` (largest stress ratios), `clipped`, `spl` (hum heard at
  the load), `damping` (load over output impedance) and `reach` (the power the source itself drives the amp to,
  never past its clip). The list is `GameGoals.FIGS`; `tools/build.js` refuses a rule on any other id.
- A star is a list of rules (`fig`, `op` of `<=`, `>=` or `=`, a value; or `any` of rules). Every star also needs
  nothing failed, and stars count from the first: a third star's rules met without the second earn nothing more.
  Missions are judged at a fixed level: 1 W for speaker amps, 0.2 V for headphone amps, 1 V for line stages.
- One star for the goal, two for a quality line, three for a stretch inside the budget. Each mission ships a reference
  build that earns three stars and a start that earns none (both checked by `tools/build.js` and the unit tests on
  every engine change).
- Sets take their stars from par, the design's own figures worked out from its parts: one when it plays with nothing
  failed; two at par (the main figure at least 95 % of par, distortion at most 1.12 times par); three on the
  designer's budget (no more parts than the design, heat at most 5 % over). Beating par by a clear margin (10 % more
  power, distortion down by a quarter, hum halved, 10 % less heat) is named on the report.
- Free builds and library designs on the board are set against the library's designs of the same type ("Against the
  library"), each with its figures, the player's row tinted.
- Every missed star says which figure missed, where it stands now and which plot moves it. A hint lights the one stud
  that matters (a mission's rule may name its own) and costs the third star until Retry; while the board still has
  something to do before it switches on, the hint points there and costs nothing.

## 16. Missions (first campaign)

| # | Mission | Teaches | Bag | Stars |
|---|---|---|---|---|
| 1 | First light | bias and plate heat | into 32 Ω headphones: a 45, a Coleman board, an output transformer, 220 Ω, 820 Ω and 1.8 kΩ at 2 W, 100 µF; a lab supply and volume control built | plays; plate under 90 % of its rating; 1.2 W before it clips |
| 2 | Speaker | the load and the transformer's primary | into 8 Ω: a 300B, a constant-voltage filament board, a 3 kΩ speaker transformer and a 3.5 kΩ headphone one, 680 Ω to 1.2 kΩ at 10 W, 220 µF | plays; 5 W; damping 3 or more with under 1.5 % distortion at 1 W (1 % until the bench moved the operating point under drive, E15: the reference build's distortion at 1 W came out at 1.02 %, so the threshold moved to keep the same three-way split: 2.5 to 3.5 kΩ with 680 or 820 Ω earns three stars, 2 kΩ falls short on damping, 5 kΩ on power) |
| 3 | Quiet, please | filtering the supply | a 45 amp on a mains winding and a silicon rectifier, its ladder empty: 10 to 220 µF at 450 V, 1 kΩ at 5 W, a 10 H choke | plays; hum under 20 dB SPL at the speaker; under 10 µV with 1.5 W |
| 4 | Drive it | gain and coupling | the 45 stage built; a 5687, a 6J5, a 6SL7GT, a heater winding, plate, grid and cathode resistors, bypass and coupling capacitors | the 2 V source drives it to 1 W; to 1.5 W; 12 dB of gain |
| 5 | Bass | low-frequency corners | mission 4's amp with a 10 µF bypass and a 0.01 µF coupling capacitor; 0.047 to 1 µF at 630 V, 47 to 470 µF at 100 V | −3 dB at 40 Hz or lower; 20 Hz; 8 Hz |
| 6 | Line stage | plate loads | into 47 kΩ: a 6SN7GTA, a heater winding, 47 kΩ, a 100 H choke, a current-source board, 470 Ω and 1 kΩ, 100 µF | plays; under 0.03 % distortion; 80 V before it clips, still under 0.03 % |
| 7 | Filaments | filament supplies (E12) | mission 1's amp without its filament board; LM317, constant-voltage and Coleman boards | plays; filament noise under 10 µV; under 2 µV with 40 W of heat or less |
| 8 | Switch-on | ratings | mission 3's amp; 47 and 220 µF at 350 V and at 450 V; 1 kΩ at 1, 2 and 5 W | nothing fails at switch-on; nothing near its limit; hum under 20 dB SPL |

Every mission is judged from a 2 V source. The sweeps behind these numbers (which bags earn which stars) are in the
G4 notes below §25.

## 17. The first minute (mission 1)

- **0 s.** Ready card: "Light a 45 and play your headphones. Its cathode resistor sets its current: too little
  resistance and the plate overheats." Its three stars, its bag, Start.
- **3 s.** The board: an empty valve socket, the lab supply and volume control built, headphones on the load, the bag
  alone in the tray: a 45, a Coleman board, an output transformer, three resistors (220 Ω, 820 Ω, 1.8 kΩ, each 2 W),
  a 100 µF capacitor.
- **5 s.** The player seats the 45 (the only stud lit for it); the filament board, the transformer on the plate and a
  resistor on the cathode follow, each placement lighting the next studs.
- **20 s.** "Switch on". With 220 Ω the plate goes red and the 45 fails (28.9 W, past the 9.9 W of its sheet's highest operating row): no stars, and the
  report names the cause. With 820 Ω it plays but runs hot: one star. With 1.8 kΩ the plate sits under 90 %: two.
- **60 s.** The third star wants 1.2 W before it clips. A hint lights the cathode stud ("a capacitor across the
  cathode resistor lets the valve swing further: a bypass") and takes the third star until Retry; with the bypass,
  1.63 W and three stars, "a new best", and "Next: Speaker".

## 18. Screens and states

```
 Home ─ Build an amp ─┬─ Missions ─ ready card (goal, 2–3 rules, Start) ─┐
                      ├─ Sets ───── ready card (par, Start) ─────────────┼─ Build ⇄ Live ─ Report ─┬─ Next / Retry
                      └─ Free build: speaker | headphone | line ─────────┘          │              └─ Keep building
                                                                      Esc: menu (resume, restart, settings, exit)
```

No dead ends; one click from a report to the next run; never two dialogs over play.

## 19. Layout, HUD and input

*(Since 2026-12-21 the layout is one screen: section 26. The input rules below still hold.)*

- **The world fills the screen.** A thin top band: goal chips that tick live, stars, budget, power, drive knob,
  overlay switch, undo. A thin bottom band: the tray. The scope and meters stand on the bench beside the load.
- **Board in the DOM.** The art is SVG; every stud and brick is an HTML button laid over it (focus rings, live-region
  announcements and e2e tests need real elements).
- **The tray folds (#33).** On a desktop the tray's row folds away to its shelves (Fold the tray, or T), to show more of
  the board; a shelf opens it again, and a stud tapped first opens it for the bricks that fit. The choice stays in the
  browser. A phone keeps its own dock (below).
- **The report's drawer (#33).** Switched on, the report keeps the headline figures in view (power or swing, gain,
  distortion, the output valve's point, hum), then the safety line, what failed or is near its limit, Listen and par;
  filament noise, output impedance, the corners, the heat, the parts checked against a rating and how the bench ran
  wait in a drawer, All figures and notes, that the dock's All figures opens.
- **Inspector:** a small card at the selected brick: value dial (− and +, wheel, Shift for a decade, or type a value),
  rating, generic or named part, remove; once live, its stress gauge and its event.
- **Instruments:** simple by default (power, distortion, hum); expert adds output impedance, corners, noise, heat.
- **The next line.** Under the title, one line says how many checks are left and what to do next, with Show me. A free
  build with no valve yet names the valve the library's amps of that kind use most, with a button that picks it up
  (the 300B for a speaker amp, the 45 for a headphone amp, the 01-A for a line stage). Once a mission earns a star the
  line offers the next mission; otherwise See the stars.
- **Phone (390×844 and 360×740).** Tap a brick, then tap a lit stud (the main path); drag only from a long press, so
  scrolling the world never fights a drag. The dock at the bottom holds the instruments and then the inspector or the
  tray, never both; it is held to half the screen and scrolls inside itself, so the world keeps the other half, and
  the brick being placed or edited is scrolled into that half. The inspector's Remove sits beside Done. The top band
  is one row (Menu, Undo, Redo, Sound as an icon, Switch on); the site's own navigation hides while building and shows
  again on the start page (Menu). Wherever the pointer is coarse, game targets are at least 44 px, the Listen scope
  included.
- **No zoom to a plot, no minimap.** A world that pans both ways inside a page that scrolls traps the finger between
  two scrollers, and scrolling the brick in play into view already serves the main path.
- **Keys:** Tab to the tray, Enter picks, arrow keys move between fitting studs (announced), Enter places, Esc cancels,
  Delete removes, + and − (or Page Up and Page Down) step a value, Shift for a decade, P switches on, O cycles overlays,
  L listens once on (Shift+L with hum and noise 40 dB louder), T folds the tray, Ctrl+Z and Ctrl+Shift+Z undo and redo.
- **Live regions:** events polite; a failure that blocks switch-on assertive, once.

## 20. Look and sound

- The site's language: dark field, brass for signal, blue for standing current and DC, red for heat and danger, always
  with an icon and words. Bricks drawn from above like toy bricks: chunky, rounded, a lit top face, pins as notches
  coloured and shaped by port kind. Valves as glass with glowing filaments. The baseplate a dark chassis with a faint
  stud grid.
- A snap is a 120 ms settle. A failure gets one moment of drama (a pop, smoke), never more than three flashes a second.
- Sound is off until the Sound button turns it on (the choice is kept in this browser): a 40 ms click as a brick goes
  home, and mains hum at switch-on that swells and dies away with the power-up, at the supply's ripple frequency
  (100 Hz when none is known).
- **Listen** plays only when pressed, so it works with sound off. The scope in the instruments is its button (L), and
  the report has Listen and Listen with hum and noise 40 dB louder (Shift+L). It plays one cycle of the build's own
  output at the drive in use (48 points from `Bench.trace`, flat past a grid clip) as a 220 Hz tone for 2.5 s: every
  harmonic the cycle carries, in its own size and phase (those past half the sample rate dropped), at a fixed peak of
  a fifth of full scale whatever the amp's level, with fades at both ends. Hum plays as a sawtooth at the ripple
  frequency and the filament regulators' noise (the only noise the model carries) as random noise, each at its true
  level below the tone; raised, neither goes above the tone, and the words say raised.
- Listen plays only what the report shows. Hum is left out where the report's hum is unknown (a B+ supply with no
  ripple model, or a filament regulator whose ripple or noise is not known), and filament noise where the report has
  no noise figure (no modelled filament supply); the words say which. They give each level in dB below the tone, call
  one more than 60 dB down too quiet to hear, and say that hum under 150 Hz barely comes through a phone speaker.

## 21. Accessibility

WCAG 2.2 AA: text contrast 4.5:1, meter fills, studs and glows 3:1 against the field; visible focus; every action by
keyboard and by touch, nothing drag-only or hover-only; reduced motion honoured; colour never the only signal.

**Checked in G5** with a script of our own (no outside package): the contrast of every text against its real
background, gradients included; target sizes; names; SVG hidden from screen readers; ids; headings; overflow; a
visible focus on 70 Tab presses. Pages: the home page at 1280 and 360 px; the start page; a mission's card and a brick
in hand at 390 px; Plinth 45 switched on at 1280 px, inspected at 390 px and reflowed at 320 px. Fixed: faint text was
3.4:1, now `--faint` #908d86 (4.5:1 or better on every surface); a brick in hand dimmed the others' text to 3.9:1, now
they go flat (a plain face, no shadow) at full contrast; game buttons under 44 px on touch. Left as they are: a
disabled Undo (WCAG exempts inactive controls) and the site's 22 px navigation links, which pass the 24 px target
rule by their spacing.

## 22. Saving, sharing, versions

- The shelf lives in this browser (localStorage `set-amp.shelf.v1`), with export and import, since a page opened from
  `file://` may lose its storage. It holds each mission's and set's best stars and build, the valves lit (the first
  time each valve plays) and up to 60 kept amps, newest first. A shelf file opened on another shelf merges: the better
  stars, the earliest light, every amp.
- A share link (`#/workshop?b=`) carries `{f, m, c | r, h}`: the format, the mode, the build as changes against the
  board its mode starts from (a mission's start, a set's empty board, a design) or the whole record for a free build,
  and whether a hint was used. Mission 1's three-star build is about 1,300 characters. Links longer than 2,000
  characters fall back to a file (`kind: "set-amp build"`), opened from the start page.
- Saves, missions and links carry a `format` number; one they cannot read opens the start page with a line that says
  so. A valve or module removed later shows as a retired brick on a saved board: the build still opens, the brick
  blocks switch-on and says it is retired, and it can be taken off and the part built again.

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
`brick` values carry quotes; every mission names real figures, loads and bag bricks, its start earns no star and its
reference build earns three with the engine of the day; every set rebuilds from its own bag to three stars (a design
whose own operating point already runs a part past its rating is named instead: its par fails).

## 24. Code

| File | Holds |
|---|---|
| `app/work.js` | E13 `solvePoints`, E14 `stress` (beside the bench's record operations they use) |
| `app/game/catalogue.js` | bricks from the data: valves, parts, components, boards; fit rules |
| `app/game/board.js` | projection of a record onto plots and studs; edits as record operations; recipes, ghost studs, the engineer's report |
| `app/game/events.js` | a run's events: what failed, what is near its limit, hum heard at the load |
| `app/game/goals.js` | a switched-on run as the Workshop does it, the figures stars read, stars, words, hints; missions (start, reference, bag); sets (start, bag, reference, par, stars, beats); share links (pack, unpack) |
| `app/game/shelf.js` | the shelf: best stars, valves lit, kept amps; storage, export, import, merge |
| `app/game/sound.js` | Listen: a run's output cycle, hum and noise as a recipe (known by the report's rule), rendered as a tone; its words; the snap click and the mains hum |
| `app/views/parts.js` | every part drawn as the object it is (section 26) |
| `app/views/breadboard.js` | the board they stand on: where each plot and place is, the bus bars, shadows and light, and a still picture of any build |
| `app/views/board.js` | the words on it: a part's face and value, what a part in hand fits, stress and events, the bin's rows |
| `app/pages/workshop.js` | the page: start page, ready cards, tray, inspector, bands, goal chips, score, par, input, saving |
| `data/game/components.json`, `data/game/missions.json` | brick types, sources, loads; the campaign |

Classic scripts, as elsewhere: the app keeps working from `file://`.

## 25. Phases and checks

| Phase | Builds | Checked by |
|---|---|---|
| G1 | `game` blocks for all 24 modules, components, part `brick` blocks for the designs' parts, E13, E14, catalogue, projection and edits, engineer's report | unit: each module matches its own recipe and no two match the same (plot, stud, bricks); every design projects and rebuilds to the same slots; E13 per design with its stated gap; E14 by hand on Plinth 45 |
| G2 | the Workshop page: baseplate, tray, placing by tap, drag and keys, inspector, undo, report | e2e: a 45 amp built from a bag by taps at 390 px and by keyboard at 1280 px |
| G3 | switch-on, live instruments, overlays, events, test report | unit: 220 Ω fails a 45, a 400 V capacitor fails at switch-on; e2e: glow, meters, report; time budget |
| G4 | missions, sets, free build, stars, par, hints, shelf, share link | build and unit: each mission's start earns no star and its reference three; every set rebuilds from its bag to three stars within 1 % of par (26 Gen3 named: its par fails); links and the shelf round-trip; e2e: mission 1 by clicks (220 Ω none, a hint takes the third, Retry, three), its link scored again on a phone, the shelf file, a set's card and board |
| G5 | Listen and sound, navigation (home leads with Build an amp), design critique, accessibility review, cold review, phone pass | unit: Listen's recipe, rule, render and words, on made-up waves and three real builds; e2e: the home hero, a free build's first pick, Sound and Listen (keys, words, the live region), the phone loop at 390 and 360 px (dock, navigation, targets, Remove beside Done); layout law at 1280, 390 and 360 px; the accessibility script; one cold review |

Design notes drawn from two MIT-licensed game-design guides (hkuds/game-anything: `ga-game-design`, `ga-ux-flow`): the
knowledge-to-mechanic table, three loops, the first purposeful action inside 30 seconds, every action by key and touch,
and the cause of every failure visible when it happens.

### G4 notes

**What earns what.** Swept on the engine of the day before the missions were fixed:

- **First light.** 220 or 820 Ω: none (220 Ω fails the 45). 1.8 kΩ: two. 1.8 kΩ with the bypass: three.
- **Speaker.** A 2.5 to 3.5 kΩ speaker transformer with a bypassed 680 or 820 Ω: three. 2 kΩ: two. 5 kΩ, or the
  headphone transformer: one.
- **Quiet, please.** C-R-C or C-L-C: one or two. C-R-C-R-C: two (0.96 W, short of 1.5 W). C-L-C-L-C: three. A ladder
  that mixes a choke and a resistor in one rung is a draft and blocks.
- **Drive it.** A 6SL7GT on 100 kΩ, bypassed: three. Unbypassed, or a 6J5: two. A 5687: one. The 5687 or 6J5 with no
  bypass at all: none. One 45 stage alone from a 2 V DAC reaches about 6 mW, which is why this mission exists.
- **Bass.** 0.01 µF: none. 0.047 µF: one or two. 0.22 µF with 220 µF, or 1 µF with 47 µF: three.
- **Line stage.** A resistor load: one. A current source over 470 Ω: two. A choke over 470 Ω: three; a choke or
  current source over an unbypassed 1 kΩ also earns three.
- **Filaments.** LM317: one. Constant voltage: two. Coleman: three.
- **Switch-on.** 350 V capacitors: none. A 1 W dropper: none (it smokes). 2 W: one. 5 W with 47 µF last: two; with
  220 µF: three.

**Where a valve starts.** A valve seated in a new stage rests at a row of its own sheet (`Work.restPoint`): the row its
model is fitted to; where that leaves the plate under a fifth of its rating, as the low end of a traced curve does, the
sheet's own class A row; else the row that works the plate hardest within nine tenths of it.

**Board rules sets needed.**

- A line stage's last valve has an output coupling plot. A capacitor alone there is a draft: it needs its grid leak.
- A follower can follow a line stage's last valve: its gate straight on the plate, the output capacitor after it (E28).
  Behind the capacitor, where the game first had it, its gate sits at 0 V, and with no negative supply its output has
  nowhere to swing down to; the report says so. A power amp still needs a driver first.
- A filament bias takes its filament current from the stage's filament supply when the supply states one.
- A lab supply a design states is a stated rail, not an ideal one.

8 of 9 sets rebuild exactly to par. 26 Gen3's own operating point runs the 26 at 1.3 W on a 1.1 W plate, so its par
fails and the build names it (an E13 gap). After G5 (#30): the 1.1 W is the sheet's highest operating row, not a stated
maximum (twelve valves carry such a figure, now marked `pa_basis: "row"` and said so in words); it still counts as the
failure line, which "first light" needs. The set's card says what fails and why: the bench takes the 26 at its sheet's
emission (about 9 mA from these parts), and the author under-heats its filament, 800 mA of 1.05 A, and measured 6 mA.
It is a puzzle with an answer: 11 or 12 Ω of filament bias earns all three stars. Its HT regulator is now one per
channel, as its stated 6 mA load says, so the rebuilt board's heat matches par.

**Closed after G5 (#29).** A current source set past what its valve can pass now warns in words, on its brick and in the report, and the stage runs at what the valve passes with the whole feed across it.

**Closed after G5 (#47).** E13 measured a filament-biased grid from the filament's lower end, where the bench, the filament-bias module and every record measure it from the mid-point, half the filament's voltage higher. It now adds that half (the stage's filament supply's setting, so a starved 01A counts 1.7 V, not 2.5). Thirteen designs move, most of them toward their builders' points (the current-set 01A, UV-201A, 71A and VT-25 plates from 8 to 17 % low to within 4 %); the 3B7 and the EML 20A, on thin models, move away, as their records say. The 26 Gen3 now draws 8.2 mA, 7 % past its sheet's row (a warning), and its set earns three stars; the 26 Gen1 still fails at 1.2 W, and its card carries the note. `setBias` takes the same half off before it sizes the resistor.

### G5 notes

**Our critique.** Fixed: a mission's or a set's card puts Start above the bag; the phone's top band fits one row; the
report's headings and the inspector's labels are in sentence case, not capitals. Kept: the free-build cards, and the
board opening on the B+ plot.

**Cold review.** One run of a fresh agent (Sonnet, about 91K tokens) on 11 screenshots. Scores out of 10: game feel 5,
first minute 5, phone 4, hierarchy 6, consistency 7. Its guess of 28 to 36 px for the top band's buttons was wrong:
they measure 44 on touch. Fixed from it:

- Start on a mission's card is 44 px on touch.
- Switch off is a quiet button with a lit lamp, no longer a second brass button.
- After a score, the next line offers the next mission or the stars.
- A part near its limit gets a brass halo on the board.
- Listen's caption is brighter.
- A phone hides the site's navigation while building.
- A free build's first step names the library's valve, with a button that picks it up. A first try reordered the tray
  to put those valves first; it pushed the 2A3 out of the tray's visible row and broke the drag test, so the
  suggestion moved to the next line.

Deferred at G5, built after it (#33): the board grows plot by plot with the build (section 5); the tray folds away on
a desktop, and the report keeps its detail in a drawer (section 19); each set has a picture, its board built and drawn
small as on a Lego box (its plots, a block for each brick, a lit bulb for each valve, the board's straight wires), on its
row of the start page and on its card with the count of its bricks.

**What Listen says for the library's designs**, each at its own level:

| Design | Listen |
|---|---|
| Plinth 45 | hum 97 dB (120 Hz) and filament noise 102 dB below the tone, both too quiet to hear; second harmonic 0.10 % |
| 01A Gen2, 71A, UV-201a | filament noise 54 to 55 dB below the tone (the 71A's is about 1.7 mV at the output); hum left out |
| 26 Gen3 and its gyrator version, 10Y | filament noise 63 to 78 dB below the tone, too quiet to hear; hum left out |
| 300B SE V04 | hum 117 dB (100 Hz) and filament noise 121 dB below the tone at 1 W, both too quiet to hear; second harmonic 0.74 % |
| EML 20A | hum and filament noise left out: its supplies are stated, not modelled |

Hum is left out for seven Bartola preamps because their articles do not draw the HT supply (the 26 Gen3's is a Salas
shunt regulator, which has no ripple model; the 10Y's filament supply has no ripple figure either). Second harmonics
are the figures after E15, which moved the average point under drive (Plinth 45's was 0.08 %, the 300B's 0.54 %).

**Supplies modelled (#32).** The 300B SE V04's supplies come from its author's own schematics: the HT is a hybrid
bridge (damper diodes and fast diodes) into a C-L-C-L-C filter, 2 µF, 15 H, 150 µF, 15 H and 275 µF, set for the
article's 380 V; the bias is a bridge into R-C filters, about −242 V, and then the author's HV LED reference sets
−76 V; the filament is a Coleman regulator from a 9 V raw supply. The hum, 4.1 µV at the speaker, is the HT's 0.10 mV
of ripple through the valve's ra and the output transformer: 3.97 µV by hand against the bench's 3.96 µV. The
reference's own figure is "more than 100 dB", so its share is a bound, and a small one (0.05 µV). The damper diodes
take the GZ34's law; solid-state diodes in their place move the ripple by under 2 %. Nearly choke-input, the HT rises
toward the winding's peak, about 680 V, before the valves draw: the design's safety note says so. For the seven
preamps whose HT is not drawn the bench shows what each mV of HT ripple gives at the output instead, 1.9 µV (71A) to
175 µV (26 Gen3: its plate transformer takes the HT's ripple across its primary and steps it down 5.6 times), on the design page, the bench and the Workshop; a stated rail with no model now gets
a supply tree, so the EML 20A shows it too.

**Checked by hand (#31).** The 71A's filament noise is the Coleman note's 7 µA, a current ("ca. 7µA rms 20-20kHz"),
round the filament's loop: across the 51 Ω bias resistor whole and along the 25 Ω filament, of whose voltage the
cathode takes about half: 0.45 mV at the cathode. The stage multiplies a cathode voltage by (µ + 1) Z / (ra + Z +
(µ + 1) Rf), Z its plate load, 3.8 here: 1.7 mV at the output, within 2 % of the bench. The check found the 71A and the 10Y counting their output resistor twice,
as the coupling's grid leak and as the load; the load is now the next input, 47 kΩ assumed as for the 26 Gen3 (the
71A's gain 2.99 became 2.88). The 10Y's raw ripple, 0.22 V, comes back by hand within 10 % from the bridge's
conduction angle and the R-C filter after it. The filter is Coleman's table row for the 801A and 10Y; his rows for the
01A, 71A and 26 stay inside his 150 mV for preamps and the rest, power valves, inside his 300 mV, so the 10Y used as a
preamp wants more: 15,000 µF each brings it to 0.11 V.

**Open.** Listen repeats one cycle from the transfer curves, so the amp's frequency response does not shape the tone.
The preamps' HT supplies, when their author draws them, would let their hum play; the Salas shunt regulator needs a
ripple figure its designer publishes outside diyAudio.

## 26. Second pass: a real breadboard (2026-12-21)

The first pass was a configurator in game's clothes: parts were cards with words on them, plots were labelled panels,
empty sockets said "to do" in red, and the report stood 2,000 px below the board. Nothing on the screen looked like the
thing being built. The second pass keeps the engine, the record and the plots (sections 5 to 18) and replaces what the
player sees and touches.

**The metaphor is the word's own origin.** Amateurs of the 1920s screwed their parts to a bread board and joined them with
square bus bar in straight runs and right angles. The world is that board: slate, a brass inlay and a nameplate on its
front edge, engraved stage names, brass bar for the signal, blue for the supply, copper for the filaments, a grey ground
bus along the front.

- **Parts are drawings of the things** (`app/views/parts.js`, `PartArt.sprite`). Valves stand in their type's outline
  (shouldered, globe, tubular, miniature, metal can, transmitting) with their plate, micas and filament; iron shows its
  laminations and copper; resistors wear the colour bands of their value (or, from 5 W, print it); capacitors are cans or
  film tubes; boards, the lab supply, the volume knob, the DAC, a speaker, headphones. The value is printed on the part.
  Outlines are the class's typical proportions, for recognition, not dimensions; a new valve takes one from its kind.
- **The board grows from what is there** (`app/views/breadboard.js`). Signal left to right in the middle, the supply along
  the back with its rail, each plate load behind its valve and its bias in front, filament supplies at the front edge.
  Positions come from the record, so nothing is measured from the page and a picture of any build is the same drawing.
  An empty place shows only when the build needs it, a recipe is one part short, the player points at it, or the part in
  hand fits it; it shows as the ghost of that part, and a part in hand shows itself, glowing, in every place it fits.
- **One screen.** A slim bar (the arrow, the build, its stars, undo, sound, the report, the mains switch), the board, the
  bin with the instruments in a rack beside it. The page never scrolls. The report is a drawer at the side; a mission ends
  on a card beside the lit amplifier that says only what is still missing.
- **One voice** (`renderCoach`). A line above the board says what is in hand, the place being filled, what comes next, or
  what is over its rating. A build that runs with nothing amiss says nothing: the instruments do.
- **Know before you drop** (`whatIf`). A part over a place, or pointed at in the bin with a place picked, runs the bench on
  the build as it would be: "It would play 3.58 W, from 2.34 W, at 2.2 % distortion", or what it would strain.
- **Turn a knob, watch the needle.** Putting a part down does not stop play with a card; a tap on it opens one beside it,
  on the side away from its valve. A slide rule under the value runs along its series, and the meters, the glow and the
  warnings follow while it moves (a relief for the first pass's steppers, which stay).
- **Switch-on is the reward.** A toggle and a jewel lamp; filaments warm from brown to white-amber and light the board
  round them; the bars fill; the needle rises on a moving-coil meter whose brass tick is the level asked; the scope draws.
  A plate past its rating glows red in its glass.
- **The start page is a shelf**: the last build pictured on its board, the missions standing on a brass bar with the part
  each one teaches (`icon` in `data/game/missions.json`, so a new mission brings its own), the library as pictures of what
  was built. The home page leads with the build on the player's bench, or Plinth 45.
- **On a phone** the board keeps a size to work at and scrolls sideways; a corner button shows the whole amplifier; tuning
  docks a compact card at the foot and lifts the board until the part stands clear above it.

**A cold playtest** (one agent that had never seen it, on a laptop and a phone, 2026-12-21) scored the first minute 7,
game feel 7, feedback 6, looks 8 and the phone 5, and found one pattern: the game let a player go wrong without saying so
plainly. What changed, each pinned in the tests:

- A place where the part would undo a plot that works does not glow (`Board.spoils`), and a part dropped on its like takes
  its place (`Board.swaps`): a resistor for a resistor, a choke for a filter resistor, a transformer for any plate load.
  Every glowing place says its name, the one to try first brightest.
- A failure shows no card. The line says what is wrong in plain words and what puts it right ("The 45 is overheating:
  28.9 W on a plate that takes 9.9 W. A bigger cathode resistor cools it."), and Show me opens that part. The board says
  only the worst in words; the report keeps the sheets' own.
- The card comes when a star is won. Between stars the line names the next one and where the build stands, and any part
  still in the bag. Leaving a mission is its own button, never the way back to it.
- Switched on too soon, the line says so and the missing places pulse. Bags name their parts by the job they do (`job` in
  missions.json). Arrow keys step the slide rule one value at a time.
- A phone opens on the whole board and moves in to the first place, shows the whole amplifier when it lights, stands the
  winning card under it, and keeps the instruments on one row.

Checked: `tests/e2e-workshop.js` plays it by touch, mouse and keys at the same figures as before (1.73 W for the first 45
amp), with the page one screen tall, the preview, the slide rule, the result card beside the valve and the part clear of
its card at 390 and 360 px. On a phone slowed four times a pick takes about 40 ms and the start page, with every library
amp pictured, about 95 ms. The suggested place now prefers one the build needs, then one where the part completes a
recipe, then the stage being worked on.

## 27. The 3D bench (2026-12-22)

The board of section 26 draws an idea of each part. The brief for this one, after four photographs of real builds: a very
fine game, not a dashboard; parts at their true size, connected where they really connect; free arranging, so that a
true layout can be made; layers, a top side and an underside. The flat board stays as the other choice.

**The world is the thing itself.** The amplifier stands on a workbench: a steel deck in a hardwood frame, glass and iron on
top, the wiring under it. A 300 mm steel rule lies in front, so size is never in question. Two arms come in from the sides
and roll the amplifier over to work underneath; a slider pulls its layers apart (what stands on top, the plate with its
cut-outs, the wires, the boards and small parts, the frame) and lowers the eye to look between them; another button sees
through the deck.

**Four steps, one record** (`app/game/physical.js`, pure, tested in Node). The record on the board is the only state.

1. *Wiring.* Every part a builder would have in hand, for both channels, each terminal on its net: valves by their pin
   numbers (a triode-connected pentode's screen joins its plate; a twin's halves may serve two stages; an SRPP's second
   valve stands on the first), a rectifier's plates, lugs, jacks, the mains inlet and switch, a low-voltage transformer
   for boards that make DC, a hum pot where a filament is on AC. On all fifty library designs no net ends in one terminal.
2. *Bodies.* `data/game/bodies.json`: bulb diameters, heights above the socket and pins read from the valves' own sheets;
   resistors, capacitors, laminations and C-cores from makers' tables, each with its link. A size that is only usual for
   its class is marked `typical`. A resistor with no rating is drawn at one that carries its heat two and a half times.
3. *A first layout.* Iron along the back, each valve in front of its transformer, the supply down the middle, jacks behind,
   hands in front; small parts on turret boards, each board where its wires are shortest; the right channel is the left in
   a mirror. Of the ways to turn the iron and fold the supply the best-shaped small deck wins; if anything finds no room
   the deck grows. No part stands in another's place on any library design (tested).
4. *Wires.* The shortest tree over each net; ground gathered on a copper bar down the middle; heater and winding pairs
   twisted together; runs in straight lines and right angles, in lanes 2.5 mm apart, of all the ways with one or two bends
   the one that crosses least. A wire likes to run beside one already there, as in a loom, but a grid's lead keeps to
   itself; three or more together get a cable tie every 40 mm. Colours are the RMA's chassis-wiring standard (REC-108-A, 1949, as
   the Radiotron Designer's Handbook prints it): red B+, blue plates, green grids, yellow cathodes, orange screens, brown
   heaters, black ground, grey mains; violet, which it leaves unused, for the bias, white for what comes in and goes out.

**Arranging.** Take hold of a part and carry it: it moves in steps of 2.5 mm, its wires follow, its hole in the deck too,
and what would stand in another's place glows red and is set down in the nearest free one. While it is in the hand,
dimension lines on the deck say how far its neighbours are, and the music's iron and the first valve how far the mains
transformer is. A turret board goes with all it
carries; a part taken off it stands on turrets of its own. Its card turns it, sends it to the other side, or gives it back
its own place; the arrow keys nudge it. The right channel follows the left. The places are kept in `rec.game.bench.at`,
`{ part: [x, y, turn, side] }`, so they travel with undo, saves and share links.

**Building in it.** The page is the same page: the bin, the coach, the card, the stars. The flat board's own buttons stay
underneath, unseen, so every rule about what goes where, the keyboard and a screen reader work as before; the bench asks
them which places take the part in hand and stands that part there in light, worked out by putting it there on a copy of
the record. The amplifier turns to the side the work is on. Three places or more are named as a technical drawing names
them: in columns at the edges, a straight line to each, and the name can be pressed.

**Switched on**, everything that moves comes from the bench's run: filaments warm, a gas tube goes violet once its rail is
up, a plate past its rating reddens, the lever is up and the jewel lit, and light runs along every wire at a speed set by
its own milliamperes in the direction the current takes (from each valve's own electrodes, by Kirchhoff on each net's tree;
a test asks every net of every design to sum to nothing), to and fro on the alternating ones, outward from the part that drives it on the ones that carry the music.

**The chassis is the player's too.** A panel gives it a wood (walnut, wenge, cherry, oak, ebony) or an aluminium case with
its side vents, or the Plinth 45's stone and crinkle (section 28), a deck in six finishes, slim or wide boards, ten millimetres more or less each way, and the two channels
mirrored or each arranged by itself. The library's designs wear their designer's own pair, a choice of ours, so a shelf of
them can be told apart.

**The supply in a box of its own**, as both builds in the photographs have it (`rec.game.bench.split`). Whatever touches the
mains goes there, with the high-voltage supply, the bias's and the heaters'; the last filter capacitor stays beside the
valves it feeds. The nets with ends in both boxes run through an umbilical: a round connector in the back of each box, as
many pins as there are such nets (two to eight on the library's designs), one black hose. Each box is wired by itself, with
its own ground bar. The two stand side by side, equally deep, and turn over as one, with a bar between them. A part can be
carried from one box into the other: its place then says which (`[x, y, turn, side, box]`), its wires go through the
umbilical, and the mains brought into the amplifier's box gets a remark. A name on the bench in front of each box looks at
that one alone; on a phone the bench opens so. Tested on all fifty: 47 part, no clash, no mains in any amplifier's box,
every net whole across both. The other three have no mains transformer in their records.

**The light.** As the valves warm the room goes down, and the biggest of them throw their light on what stands round them;
turned over, the room comes up again to work by. "Take its picture" makes a portrait of the amplifier from where it is
looked at, 1800 by 1250, to save, or on a phone to press and hold.

**Inside a case**, the other way to build, as the 4P1L line stage in the photographs is: everything on the floor of a box
with its lid off (`rec.game.bench.inside`). It is the wiring's side of the deck standing on its own feet: iron with its lugs
beside it, each valve's socket raised on a plate on four posts so that its wires reach it, boards, wires and the ground bar
between them, walls as high as the iron asks. What the player arranges is kept apart for each way (`at` on a deck, `into`
in a case). It goes with the supply in a box of its own, and with aluminium unless another frame was chosen. Tested on all
fifty, in one case and in two: no clash, every net whole, every distance kept.
Its aluminium is brushed (polished, the upright sides only mirrored the dark bench and read as dark wood), its sides have
slots for the warm air, and inside a sheet of copper gauze is screwed over them.

**On every screen.** Upright on a phone the bin lies under the bench. **Held sideways** (no taller than 480 px, wider than 620)
the amplifier keeps the whole height and the bin stands at its right, two parts to a row, scrolled up and down; switched on,
the instruments stand over the bin; while a part is tuned its card takes that side and the instruments lie in the bench's
corner; the chassis panel sends the bin away while it is open. The phone may be turned while playing. Checked on six
shapes from 320 by 640 to 700 by 900 with the page turned in between: every button is what a finger meets at its middle
(at 360 px the bench switch had covered the chassis button), nothing in the header lies on anything (between 621 and 850 px
a mission's goal ran under Hint), the message that refuses shakes where it stands (on a phone it had jumped half a screen).
Where a header is short of room the line under the name gives way first, then the goal's words; its star never does.

**The film.** "Watch it go together" builds the amplifier from nothing in a builder's order: the frame closes round its
deck; sockets and iron go on, the heaviest first; it rolls over; jacks, boards and small parts go in; the wires follow,
heaters first and grids last; it rolls back and the valves are plugged in. About eleven seconds; a press, a key or Skip ends
it, and it changes nothing. It runs by itself once, for the first library amplifier a player opens, and never where
reduced motion is asked for.

**The probe.** While the amplifier runs, a wire pointed at says whose it is, its volts and milliamperes, and draws its wave
over two cycles, with the input drawn faintly behind it to the same height: what is turned over, and what is bent. A press
clips a test probe there; its reading stays, and is taken again after every change. The waves are the bench's own
(`Physical.wave`, from `Bench.trace` and the supply's simulation): a grid's signal; a cathode's, which is what its grid has
more than the valve sees; a plate's, the valve's volts on top of its cathode's; the ripple on each filter capacitor; a sine
on a winding. A wire whose wave the bench does not know shows none.

**A builder's sheet and remarks**, in the report: the deck or decks, parts, metres of wire, joints, the longest lead to a
grid; and what stands too near something, each on a rule with a source: heat on an electrolytic (Nichicon); a transformer or
the first valve beside the mains transformer (Jones, Blencowe); bare ends with too many volts between them, a millimetre
for every 100 V and twice that by anything a hand touches (IEC 60664-1's creepage at pollution degree 2, material group III:
4 mm at 400 V in Texas Instruments' [SLUP419](https://www.ti.com/lit/ml/slup419/slup419.pdf), 8 mm at 800 V). The first
layout keeps every one of them (tested on all fifty, in one box and in two). No figure is given for the hum a layout
picks up: no measurement of a mains transformer's stray field was found to rest one on.

**Pictures.** `tools/shoot.js` takes every library design's picture from the bench (`assets/amps`, 720 by 500) with the
layout's fingerprint; a test fails when one is out of date. The library, the design pages and the sets show them, and the
front page opens on a live one.

**Cost.** three.js r187, cut to what is used and minified (`tools/bundle_three.js`, 575 KB, 149 KB over the wire), loads when
the bench first opens. One mesh for the solid of each part, metal and roughness in its vertices, one sheet for all print;
drawn only while something moves. On a processor slowed four times: open in under a second, 35 ms for a carried step,
60 frames a second running.

Checked: `tests/physical.test.js` (the wiring terminal by terminal, clashes, mirrors, currents, waves, two boxes, moves,
sizes and their sources, pictures) and `tests/e2e-bench3d.js` (played with the mouse, a finger and the keys at 1000 and
390 px).

### What a cold player found (2026-12-22)

One agent that knew nothing of the game played it for about fifty presses, on a phone and a laptop, by its screen alone.
Marks: looks 9, first minute 8, handling 7, game rather than tool 6, phone 6, "tells me what to do next" 5. One moment would
have made a person stop. What changed:

- **A place behind the deck caught the finger through the metal.** From underneath, a press on "Bypass capacitor" went to
  "Decoupling" on the other side, and the amplifier went off with a page of jargon. Now only the side in sight answers; and
  with a part in the hand the place that glows wins over whatever stands in front of it.
- **The hint and the glow agree.** The recommended place is the one the hint speaks of. In a mission a part goes where its
  job in the bag says ("Cathode capacitor"), and only those places glow.
- **One next part, in plain words, and a button that hands it over.** Every "to do" names the part, what it does there and
  where it goes; "Hand me a rectifier" puts it in the hand. A test follows the hints and nothing else from an empty
  chassis, with every valve in the bin, for each of the three kinds of build: 234 amplifiers, all of them play, in six
  steps each. High voltage comes from a lab supply first, so that something plays early.
- **The side in sight first.** Of what is still to do, what can be done without turning the amplifier over comes first, as a
  builder works: valve and iron on the deck, then over, once, for everything underneath. It used to turn three times.
- **A part that switches the amplifier off says so,** and "Undo that" brings it back on.
- **Bars under the slide rule.** The bench runs the build at some twenty values and stands a bar under each: as tall as what
  the part is there for (what plays before it clips, how deep the bass goes, how quiet the supply is), green, amber or red
  by the strain that comes and goes with this part. Tuning is finding the tallest bar that is not red. The buttons step
  twice as far, and go on while held.
- **The scope on the rack follows the probe,** and Listen plays the wire it is on.
- **Nothing jumps:** every shelf of the bin has one height, the shelves have short names, the chassis panel fits a small
  window. When the amplifier turns over for a part in the hand it says why; the first valve says that two went in.

## 28. Working backwards (2026-12-22)

Asked for: the game opens in the freestyle builder; and there it recommends what to pair, from the output backwards: the output
valve, the source, the headroom, then the valve before it with its plate load, the supply, the filaments, each with its values;
and then it works out the distortion and the noise.

**The way in.** `#/workshop` is the builder. It opens the player's own build, or an empty bench with one question: which valve
shall drive the speaker? The missions, the sets and the shelf have a page of their own (`#/workshop/missions`), and a mission in
hand is kept apart from the freestyle build. When another build takes the bench, the one that stood there goes to the shelf by
itself. The front page begins with a row of output valves (`#/workshop?valve=300b`).

**The plan** (`app/game/plan.js`, `app/views/planner.js`) is a path of steps down the side of the bench and, for the step at
hand, a row of cards on the bin's first shelf. A card is a whole answer: its parts with their values, what the amplifier then
does, and why. While a card is looked at, its parts stand on the bench in light, where they would go; pressing it, or them, puts
them there. "Build the rest" takes the best card of every step left. On a phone the steps are a row to scroll. Every shelf
stays open, any part may be changed by hand, and the plan reads whatever stands there, the library's designs too. Whoever
builds part by part gets the plan's values as well: "Hand me a resistor" hands over the one this build wants, for a driver of
the player's own choosing too.

| Step | What is offered | By what rule |
|---|---|---|
| Plays into, output valve | speakers, headphones, the next amplifier; the valves the library's designs end in first | what each gives, worked out in the build |
| Source, headroom | 2 V, 1 V, 0.5 V; 0, 3, 6 or 10 dB | 6 dB unless changed. Lynn Olson asks [3 to 6 dB of a driver](http://www.nutshellhifi.com/triode4.html) |
| Working point | balanced, more power, cleaner, cooler: the transformer's primary, the cathode resistor and its capacitor | power against distortion, into about three times the plate resistance or more (SED's [application note 9](https://media.tubetown.net/info/sed-technotes/docs/appnoteNO.9.html) says two to three), the plate at four fifths of its rating |
| Driver, and a step-up transformer or one more valve before it where the source falls short | a valve on a resistor, a current source or a choke, with its bias, coupling, dropper and volume control | below |
| Supply | a valve rectifier and a choke, silicon and a choke, silicon and resistors, a lab supply | the rail the output valve then wants; filtered until the hum is 10 dB SPL or less |
| Filaments | a regulator to each, constant voltage, LM317s, AC and a hum pot | |

*How an answer is found.* A quick pass tries each valve at some two hundred points: nine samples on a straight load line, which
agrees with the bench to three figures and takes a few microseconds. The best few are built into the amplifier as it stands and played
on the bench itself, what is not built yet stood in for (a rail from outside, a regulator); so nothing is offered that the bench
has not played, and a card that would break something says what.

*A driver is judged by the whole amplifier.* A valve turns the wave over, so its second harmonic arrives against the output
valve's and takes from it. That is worth having and not to be leaned on: a speaker is 8 Ω at few of its frequencies, and where it
is 16 Ω the output valve makes about half as much while the driver makes as much as ever. So the score is the mean of the
distortion at the two loads, which favours a driver that makes a half to the whole of what the output valve does. Then: 2 to
10 dB of gain to spare, a grid it can drive to 60 kHz with a quarter of its current, a plain resistor where that does as well, a
heater rather than a filament (more so where the signal is small), and a valve that builders pair with this one or have used.

*A driver of one's own choosing.* The last card of the driver's row is a list of every valve that can drive (sixty-one, those with
a filament first). The one asked for comes first in the row: the plan finds its point, under the load it does best with, plays it,
and says so where it falls short of the room asked for. A valve that a hand has put in the driver's socket is treated the same, so
"Build the rest" builds around it, short of the headroom or not, until more is asked of it. A valve of 5 W or more is tried at a fifth of its rating too, where makers run such valves as
drivers; and the directly heated card is the best of those that leave the source no more than 3 dB short, where there is one.

*A step-up at the input* (asked for, 2026-12-25: "for driver can you add input setup transformers as addition stage?"). A
transformer before the first valve is gain with no valve and no supply, and what lets a directly heated valve of low µ drive at
all (SPEC E34). It comes in three ways. Where the driver of one's choice leaves the source short, the step "Before it" offers a
transformer first, 1 : 2, 1 : 4 or 1 : 8, the smallest that fills it leading, and then the valves: an RS242-H into a 300B wants
2.4 V, a DAC gives 2, and 1 : 2 settles it. Among the drivers stands one directly heated valve of low gain behind the step-up it
needs (a 26 behind 1 : 4 for a 45). And the last card of the row puts one at the input by hand, and every driver is then looked for
behind it: a 46 behind 1 : 8 into a 45, as Ale Moglia drew it. The plan gives it a volume control after it, large enough not to load the
source through the turns, and the damper that takes its ring away and leaves the most treble. It offers none that the source cannot
drive (its resistance times the turns squared has the windings to charge: 600 Ω at 1 : 8 ends near 7 kHz) or whose core the
source's full level takes past 1 % above 30 Hz; put in by hand all the same, the bench says which of the two it is. On the 3D bench it
is a mu-metal can on a small board under the deck, at its true size, with the source's ground kept apart from the chassis. It keeps
30 mm from the mains transformer: a rule for the player's notes and for the packer, which held on 123 layouts of planned amplifiers
with one, their decks 3 % larger.

*An interstage transformer* (asked for: "can you add 1:2 interstage trans? I heard people use it"). It is the driver's load and the
coupling in one: no capacitor in the path, nearly all of the feed on the plate, and at 1 : 2 twice the swing, for four times the
driver's resistance at the next grid. It has a card of its own in the driver's row, the best valve of low enough resistance on a
1 : 2 with the treble it leaves, and the row's list "What it works into" puts every driver on one, 1 : 1 or 1 : 2, or on a resistor,
a current source or a choke. It is never picked unasked: it is the costliest way, and it has the last word on the treble. A 4P1L
(1.3 kΩ) into a 300B holds to 41 kHz; a 6SN7 (7 kΩ) falls from 13, and the bench says so and what helps. Where a driver lets it ring,
the plan puts the lightest resistor across the secondary that calms it. Every output valve on both ratios: 78 amplifiers, all of
them play, and 156 layouts of them keep every rule.

*A change of mind.* Another working point winds the supply for its new rail and rates its capacitors again. More headroom or a
smaller source sends the plan back to the driver, and it says why. Another output valve clears what was worked out for the old one.
A supply stays under 700 V: past that no capacitor on the shelf holds its switch-on peak, so a transmitting valve gives less here
than its sheet allows; by hand one may go on.

**The analyser** (`app/views/analyser.js`, `app/profile.js`) stands beside a live amplifier: a green screen, six buttons, a
fader. It opens by itself the first time a build of the player's own is switched on where there is room, from the meters, and with A.
*Harmonics*: the tone, what the amplifier adds, and the second harmonic valve by valve, those that oppose on the other side of a
line. *By level*: distortion from 32 dB under the clip to 1 dB past it. *Noise*: with nothing playing, the hum's lines up to the
sixth and the hiss in thirds of an octave (E33), against what an ear can just hear (the threshold in
[ISO 226:2003](https://www.sis.se/api/document/preview/903933/), table 1, through the speaker's sensitivity). *Bandwidth*: both ends
of the band. *Power*: the most it makes before the clip, into the load it has and from a quarter of it to four times it, since a
speaker wanders between such values; and what gives first. *Figures*: all of it as a maker's sheet would say it, and beside each
figure how far half of the measured amplifiers in the library lie from the bench, or "at best" where something the bench leaves
out can only make it worse.
One sentence under each says what makes it. When something on the bench changes, the last trace stays as a faint one.

**What the bench learned for it.** A run took 104 ms over the fifty designs and 48 planned builds, and a page of cards is thirty
runs. Two searches now reach the same answers in fewer steps (Newton along the load line, the clip as a root of the room left
rather than a bisection of yes and no), the supplies settle from where the last round left them, and a switch-on is run only
until its peak is past: 27 ms. Of 2,898 figures none moved by more than three millionths, but for harmonics a ten-millionth of the
tone and less; ngspice stands beside it as before. Six amplifiers the plan made (a 300B, a 2A3, a 45 for speakers and one for
headphones, an 845, an EL34) went through ngspice as well: the same distortion within 0.004 of a percent, at 1 W and at four fifths
of the clip, where harmonics cancel too.

Checked: `tests/plan.test.js` (whole amplifiers by the plan alone for speakers, headphones and line stages; each step asked
again; every library design read; parts handed over one by one), `tests/profile.test.js`, and `tests/e2e-plan.js` (by the mouse, a
finger and the keys, and on fourteen shapes of screen). Every valve it offers, through three sources and three headrooms: 384
builds, all of them play with no part past its limit. On a processor slowed four times the cards of a step are all played within
half a second, and nothing holds the page for longer than a third of one.

**How sure the figures are** (`#/evidence`, `app/pages/evidence.js`; asked for: the simulated figures must be real and
creditable). A page of its own, linked from the Figures screen, the front page and the foot of every page. Its strip sets every
figure that a designer measured on an amplifier in the library over what the bench makes of the same circuit, the misses with the
hits: 47 readings, collected by the build (`evidence()` in `tools/build.js`) from the designs' own claims, so that none can be
left out by hand. Then the same fifty amplifiers in ngspice at three levels (`node tools/spice.js --evidence`, kept in
`data/evidence/ngspice.json`; a test fails when the engine moves away from it by a hundredth), the valve models against the rows
held back from their sheets, what the bench leaves out, and what other software does as well or better.

**The Plinth 45's look** (asked for: the look of the 45 amp that we saved, as an option; and, of a first version that had only
its stone and paint: "Somehow the 45 looks is not the same as we had before"). It is that amplifier's construction, from its own
measurements (`data/model.json`), for whatever build wears it. On a slab of honed stone, 10 mm thick and 12 mm over the edge of a
black crinkle body, stand the valves, all in one row, evenly spaced, the output valves outermost, each sunk 22 mm in a black well
with a brass ring; behind them the output transformers on their edges under crinkle covers (106 by 64 by 82 mm on the Plinth 45).
Every other transformer, choke and can that is low enough is inside; a transformer may stand on spacers over the lugs of one on
the deck, as in the saved amplifier. In a well at the front are a current meter for each output valve, whose needle shows what it
draws, and the volume knob between them, its control under the deck. A green light is on the front, and a jack for each winding
where the transformer brings out two. The supply has a box of its own, which choosing the look brings along: all of it inside,
its transformers toroids, its rectifier on its side, under a lid with slots, 120 mm high as the saved one is. What is too tall
for it stands on top under a cover. The deck is the smallest that holds everything: a body of 322 by 277 mm for the Plinth
45, against 246 by 216 in the drawing, whose parts stand in two layers. The front can be plain, with the knob on the front wall, and the
slab in any of the other decks' finishes; stone is a deck for the wooden frames as well. In a case the walls are the crinkle's.
The second jack's wires are not drawn. Our own Plinth 45 wears the look in the library.

**Compact by default** (asked for: "I usually like a more compact design, instead of flat layout, waste of space etc. Can you make a
broader improvement for all designs?"). The first layout set iron and valves in three columns on a deck no smaller than a usual
chassis, and everything else in one layer below: the middle one of the fifty designs had 31 % of its top and 32 % of its underside in use. A finished
build, and every design of the library, is now laid out close together (`pressed()` in `app/game/physical.js`):

- Iron in rows across the whole deck, the widest at the back, the valves in front of it in a row or two. A flat transformer
  stands on its edge; a choke or a heater transformer goes inside on its side where that saves room.
- Underneath, two layers: turret boards on taller posts (28, 40 or 48 mm) over sockets, lugs and low parts, 66 mm in all.
- Of all the widths, rows and sides, the smallest deck of a fair shape that holds everything. The library's answers are worked out by
  the build (`data.game.layouts`); a build of the player's own takes some 30 ms, up to 0.7 s for the largest.
- It keeps the rules the bench holds a player to: 12 mm between a signal transformer and the mains one, 40 mm from that to the first
  valve, 10 mm between an electrolytic and a valve, a millimetre for every 100 V between bare ends and twice that by a hand.

The library's decks are 30 % smaller in all (half of them by 31 % or more), the wire 14 % shorter; 225 layouts of amplifiers the plan
makes came out 27 to 31 % smaller, with none of the rules broken. While a build is unfinished it stays on the roomy deck, so that nothing jumps
under the hand that puts it together, and draws together when it is whole; what was arranged by hand stays on the deck it was arranged
on (`game.bench.dense`). In a case, where all of it stands on one floor, the gain is a tenth.

Some wires now lie under a board. *See through*, turned over, fades boards, transformers and sockets and leaves the wiring: every
connection can then be pressed for its wave.

