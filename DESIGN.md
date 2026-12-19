# Plinth 45: the design in words

Revision 2026-12-18. This file records the design as it stands, so nothing has to be worked out again. The matching pictures are in `reference/renders/`.

## 1. What it is

A single-ended tube headphone amplifier for Grado headphones (SR325x, HP100 SE; about 38 Ω), fed by a Topping DX9 Discrete DAC at 2 V.

Two boxes:

- **Plinth 45**, the amplifier, on the desk. 270 × 240 × 162 mm.
- **Power box**, 280 × 200 × 120 mm, joined by a 14-pin cable about 1 m long.

No feedback. All class A. Lundahl transformers for the signal.

## 2. The signal path, one channel

| Step | Part | What it does | Key numbers |
|---|---|---|---|
| 1 | RCA input | music comes in from the DAC | up to 2 V |
| 2 | Volume control | Khozmo stepped attenuator, 10 kΩ, 48 steps | sits before the first tube, so the DAC can stay at a fixed 2 V |
| 3 | C3g driver tube | amplifies the voltage about 40 times | triode-connected (g2 and g3 to the anode through 100 Ω) · 200 V · 13 mA · −3.3 V bias · 250 Ω cathode resistor with 1000 µF |
| 4 | Interstage transformer | steps the voltage down 3.5 times and drives the 45's grid hard | Lundahl LL1692A/18mA, connection "Alt Q", 3.5 : 1 · 15 kΩ across the secondary |
| 5 | 45 output tube | supplies the power | 250 V · 30 mA · −52 V bias · 7.5 W of its 10 W rating · 1.75 kΩ Vishay RH-10 cathode resistor with 220 µF |
| 6 | Output transformer | matches the tube to the headphone | Lundahl LL2765/30mA · secondary wired 6 : 1 with its mid-point brought out |
| 7 | Phones jacks | 32 Ω jack = half the secondary (12 : 1) · 300 Ω jack = the whole secondary (6 : 1) | no switch |

Gain from input to the 32 Ω jack, volume at maximum:

$$A \approx 40 \times \frac{1}{3.5} \times 2.6 \times \frac{1}{12} \approx 2.5 \quad (+8\ \text{dB})$$

What that means in use:

- A 100 dB peak on the SR325x needs about 0.2 V at the jack.
- The 45 can deliver about 7 V, roughly 1 W into 38 Ω, so at normal levels it works in its straightest region: about 0.2 % second harmonic at 100 dB peaks.
- Output impedance: about 14 Ω at the 32 Ω jack, about 55 Ω at the 300 Ω jack. The 300 Ω jack has twice the gain.
- Estimated hum at the jack: about 2 µV.

Other parts per channel: 1 kΩ grid stopper on the C3g, 470 Ω grid stopper on the 45, a 7.5 kΩ 5 W resistor and 100 µF 400 V that feed the C3g from a 210 V node, 100 µF 500 V film at the output transformer, a 0–50 mA meter in the 45's cathode leg.

All values are starting points to confirm on the bench.

## 3. Why these choices

- **C3g, not D3a.** The C3g amplifies about 40 times, the D3a about 75. Grados need little voltage, so even 40 is more than enough. The D3a would add gain nobody needs, overload sooner and want more care against oscillation.
- **Step-down interstage.** It trades the C3g's spare gain for a stiff drive of the 45's grid, and it makes the C3g's own noise 3.5 times smaller at the output.
- **45, not 46.** Both work. The 46 gives 3 dB more gain and a higher output impedance (about 19 Ω against 14 Ω), and needs a 5-pin socket and 1.75 A filaments.
- **Two jacks, no switch.** Simpler and nothing to wear out.
- **Volume control in the amp.** Asked for on 17 Dec 2026. It also removes the risk of overloading the C3g with a full 2 V.

## 4. Power supply

| Supply | How | Where |
|---|---|---|
| B+ 310 V, about 90 mA | 5AR4 / GZ34 rectifier, then C-L-C-L-C: 10 µF, 10 H, 100 µF, 10 H, 100 µF. Film capacitors. Chokes Hammond 158M. | power box |
| 45 filaments, 2.5 V 1.5 A each | Rod Coleman filament regulators, one per tube | regulators in the amp, on the plinth side walls |
| Raw DC for the Coleman regulators | a separate small toroid with one winding per 45, each with its own rectifier and capacitors; about 7 V DC | power box |
| C3g heaters, 6.3 V 0.75 A DC | rectifier, capacitor, SPX regulator | power box |

High-voltage transformer, to order: 300–0–300 V 150 mA · 5 V 3 A (rectifier) · 8 V 1.5 A (C3g heater supply).

The 14-pin cable carries: B+ and its return, two filament raw-DC pairs, the heater pair, earth.

## 5. How it looks

- **Plate:** 10 mm aluminium with a stone finish, 270 × 240, overhanging the plinth by 12 mm.
- **Plinth:** graphite crinkle, 246 × 216 × 60, on four brass feet.
- **Rear row:** two black crinkle covers, 106 × 64 × 82, over the output transformers.
- **Tube row:** each 45 stands in front of its cover in a socket recessed 22 mm, so the glass tops are level with the covers. The two C3g aluminium cans stand side by side in the middle.
- **Front:** a black well across the plate, 210 × 56, with a current meter in front of each 45 and the volume knob in the centre.
- **Plinth front:** 32 Ω jack, status light, 300 Ω jack.
- **Power box:** plain closed box, graphite body, flush stone lid with a row of slots at the rear. The 5AR4 lies under the slots and glows through them. Front: status light and power toggle in a small black inset. Rear: mains inlet with fuse, earth post, 14-pin connector.

## 6. Still to confirm

| Item | What is open |
|---|---|
| Current meters | model not chosen; drawn with a Ø 40 bezel, 0–50 mA |
| Stepped attenuator | real body size; drawn Ø 50 × 50 |
| Output transformer wiring | that the LL2765 secondary can be wired 6 : 1 with a usable mid-point; check the Lundahl sheet |
| Filament transformer | exact winding voltage; take it from Rod Coleman's application note |
| High-voltage transformer | custom part, to order |
| Low-voltage boards in the power box | board sizes are placeholders |
| Status light in the amp | must be a shallow LED bezel, 8 mm or less behind the panel |

## 7. Tight spots

`data/model.json` lists every gap under 5 mm in `checks.tight_spots`. The ones to watch when building:

- meter body to phones-jack body: 2.0 mm
- attenuator body to phones-jack body: 2.7 mm
- attenuator body to status LED: 3.0 mm
- 45 socket cup to Coleman regulator board: 3.0 mm
- the two B+ capacitors in the amp, and capacitor to the rear connector: 2.0 mm

They all depend on parts whose real size is still to confirm (section 6).

## 8. Design history, short

1. Started as a paralleled-6N6P / 6H30 single-stage amp ("Plinth", direction 1 of three).
2. 17 Dec 2026: changed to 45 output tubes with a C3g driver and interstage transformer.
3. First 45 layout rejected as unbalanced; a fourth direction ("Terrace") rejected too.
4. Current layout: each channel a column (cover, 45, meter), C3g pair in the middle, recessed 45 sockets, full-width well.
5. Compact closed power box added; Coleman regulators adopted for the filaments; volume control added.
