"""Builds data/model.json for the 3D viewer from the same constants the 2D drawings use,
then checks the parts for collisions. Units: mm. Axes per unit: x left->right, y front->rear, z up from the desk."""
import json, math, sys
import d1_45 as A
import psu as S
from common import P45_GLASS, P45_BASE, C3G_H, C3G_R
from d4 import P5AR4

parts = []
def box(id, name, group, layer, mn, mx, material, info=None, status="confirmed", solid=True, **kw):
    parts.append(dict(id=id, name=name, group=group, layer=layer, shape="box", min=mn, max=mx, material=material, status=status, solid=solid, info=info or {}, **kw))
def cyl(id, name, group, layer, axis, c, a0, a1, r, material, info=None, status="confirmed", solid=True, **kw):
    """axis 'z': c=[x,y], spans z a0..a1 ; axis 'x': c=[y,z], spans x a0..a1 ; axis 'y': c=[x,z], spans y a0..a1"""
    parts.append(dict(id=id, name=name, group=group, layer=layer, shape="cylinder", axis=axis, center=c, a0=a0, a1=a1, r=r, material=material, status=status, solid=solid, info=info or {}, **kw))
def rev(id, name, group, layer, axis, origin, profile, material, info=None, status="confirmed", **kw):
    parts.append(dict(id=id, name=name, group=group, layer=layer, shape="revolve", axis=axis, origin=origin, profile=profile, material=material, status=status, solid=True, info=info or {}, **kw))

D = A.D
yf = lambda w: D - w            # the drawings measure some things from the rear edge
wx, ww, wl, wd = A.WELL
ROW = D - A.ROW_W               # y of the tube row = 112
CTRL = D - (ww + A.MY)          # y of the meter / knob row

# ------------------------------------------------------------------ AMP exterior
for i, (fx, fy) in enumerate([(30, 30), (240, 30), (30, 210), (240, 210)]):
    cyl(f"amp.foot{i+1}", "Foot, brass", "amp", "exterior", "z", [fx, fy], 0, 10, 10, "brass", dict(size="Ø 20 × 10", note="M4 into the base"))
box("amp.plinth", "Plinth body", "amp", "exterior", [12, 12, 10], [258, 228, 70], "graphite_crinkle",
    dict(size="246 × 216 × 60", note="hollow: 4 mm walls, 3 mm floor; interior x 16–254, y 16–224, z 13–70"), solid=False, wall=4, floor=3)
box("amp.plate", "Top plate", "amp", "exterior", [0, 0, 70], [270, 240, 80], "stone",
    dict(size="270 × 240 × 10", note="aluminium, stone finish; overhangs the plinth by 12 mm all round"), solid=False,
    cutouts=[dict(kind="pocket", name="control well", min=[wx, yf(ww + wd)], max=[wx + wl, yf(ww)], depth=7, corner_r=7, floor_material="black_anodised")]
           + [dict(kind="hole", name="45 socket recess", center=[x, ROW], r=25) for k, x in A.TUBES if k == "45"]
           + [dict(kind="hole", name="C3g socket", center=[x, ROW], r=15.8) for k, x in A.TUBES if k == "c3g"]
           + [dict(kind="slot", name="vent slot", min=[sx, yf(66)], max=[sx + 3.5, yf(26)]) for sx in A.SLOTS])
for i, (x0, x1) in enumerate(A.COV):
    s = "L" if i == 0 else "R"
    box(f"amp.cover{s}", f"Output transformer cover {s}", "amp", "exterior", [x0, yf(A.COV_W[1]), 80], [x1, yf(A.COV_W[0]), 80 + A.COV_H], "black_crinkle",
        dict(size="106 × 64 × 82", note="lifts off in the exploded view"), solid=False)
    box(f"amp.opt{s}", f"Output transformer {s}", "amp", "interior", [(x0 + x1) / 2 - 48.5, 194 - 27.5, 80], [(x0 + x1) / 2 + 48.5, 194 + 27.5, 156], "iron_copper",
        dict(part="Lundahl LL2765/30mA", size="97 × 55 × 76", note="wired 6:1 with the mid-point brought out: 300 Ω jack = whole secondary, 32 Ω jack = half. Confirm on the Lundahl sheet."), status="to_confirm", under=f"amp.cover{s}")
for k, x in A.TUBES:
    s = "L" if x < 135 else "R"
    if k == "45":
        z0 = 80 - A.REC
        cyl(f"amp.v45{s}.ring", f"Brass ring round the 45 recess {s}", "amp", "exterior", "z", [x, ROW], 79.6, 80.2, 27.5, "brass", solid=False, inner_r=25)
        cyl(f"amp.v45{s}.base", f"45 base {s}", "amp", "exterior", "z", [x, ROW], z0, z0 + 22, 16.5, "bakelite", solid=False)
        rev(f"amp.v45{s}.glass", f"45 output triode {s}", "amp", "exterior", "z", [x, ROW, z0], [[z, r] for z, r in P45_GLASS], "glass",
            dict(part="type 45, ST-14 bulb", size="Ø 46 × 104 on its base; 82 shows above the plate", note="250 V · 30 mA · −52 V · 7.5 W. Socket recessed 22 mm."),
            internals=dict(plate_box=dict(min=[x - 12.5, ROW - 4, z0 + 34], max=[x + 12.5, ROW + 4, z0 + 70], material="tube_plate"),
                           filament=dict(kind="M", z0=z0 + 37, z1=z0 + 66, half_width=8, y=ROW, material="filament_glow"),
                           micas=[dict(z=z0 + 32, r=15.5), dict(z=z0 + 72, r=14.5)], getter=dict(from_z=z0 + 83)))
        cyl(f"amp.v45{s}.cup", f"45 socket cup {s}", "amp", "interior", "z", [x, ROW], 33, 70, 25, "steel", dict(part="UX4 ceramic socket in a Ø 50 cup", note="hangs from the plate; vent holes"))
    else:
        cyl(f"amp.c3g{s}.ring", f"C3g socket ring {s}", "amp", "exterior", "z", [x, ROW], 79.6, 80.2, 18, "aluminium", solid=False, inner_r=15.8)
        cyl(f"amp.c3g{s}.base", f"C3g base {s}", "amp", "exterior", "z", [x, ROW], 80, 86, 14.5, "dark_metal", solid=False)
        cyl(f"amp.c3g{s}.can", f"C3g driver {s}", "amp", "exterior", "z", [x, ROW], 86, 80 + C3G_H, C3G_R, "aluminium_can",
            dict(part="Siemens C3g, triode-connected", size="can Ø 32 × 58", note="200 V · 13 mA · −3.3 V. Print 'C3g' and 'SIEMENS' on the can."), solid=False)
        cyl(f"amp.c3g{s}.socket", f"C3g socket {s}", "amp", "interior", "z", [x, ROW], 45, 70, 17, "ptfe", dict(part="PTFE loctal socket"))
for i, mx in enumerate(A.METERS):
    s = "L" if i == 0 else "R"
    cyl(f"amp.meter{s}", f"Current meter {s}", "amp", "exterior", "z", [mx, CTRL], 73, 75, A.MR, "meter",
        dict(part="panel meter, 0–50 mA", size="Ø 40 bezel", note="reads the 45's plate current; needle rests at 30 mA when the amp is on. Model not chosen yet."), status="to_confirm", solid=False,
        face=dict(r=A.MR * .81, scale_deg=[-80, 80], full_scale_mA=50, idle_mA=30, legend=f"CURRENT {s}"))
    cyl(f"amp.meter{s}.body", f"Meter body {s}", "amp", "interior", "z", [mx, CTRL], 38, 70, 16, "black_plastic", status="to_confirm")
cyl("amp.knob", "Volume knob", "amp", "exterior", "z", [A.KNOB[0], CTRL], 73, 98, 14, "black_knob",
    dict(part="Khozmo stepped attenuator, 10 kΩ, stereo, 48 steps", note="turns in 48 clicks; pointer line on top; ring of 48 tick marks (r 18.5) on the well floor"), solid=False, skirt_r=15, skirt_h=4, steps=48, sweep_deg=300, legend="VOLUME")
cyl("amp.attenuator", "Stepped attenuator body", "amp", "interior", "z", [A.KNOB[0], CTRL], 20, 70, 25, "brass_dark",
    dict(part="Khozmo stepped attenuator", size="drawn Ø 50 × 50", note="real body size not confirmed"), status="to_confirm")
for jx, lab in zip(A.JACKS, ("32 Ω", "300 Ω")):
    s = lab.split()[0]
    cyl(f"amp.jack{s}", f"Phones jack {lab}", "amp", "exterior", "y", [jx, 40], 10.5, 12, 7.5, "aluminium", dict(part="Neutrik NJ3FP6C", note=f"{lab} output"), solid=False, bore_r=3.3, legend=lab)
    box(f"amp.jack{s}.body", f"Jack body {lab}", "amp", "interior", [jx - 13, 16, 24.5], [jx + 13, 46, 55.5], "black_plastic", dict(size="26 × 31 × 30 deep"))
cyl("amp.status", "Status light", "amp", "exterior", "y", [135, 40], 10.5, 12, 5.2, "aluminium", dict(note="green LED fed from the C3g heater supply"), solid=False, lens_r=3.7, lens_material="jewel_green", legend="STATUS")
cyl("amp.status.body", "Status LED body", "amp", "interior", "y", [135, 40], 16, 24, 4, "black_plastic", dict(note="must be a shallow bezel, 8 mm or less behind the panel: the attenuator is right behind it"))
# ------------------------------------------------------------------ AMP interior
for s, x0 in (("L", 17), ("R", 180)):
    box(f"amp.interstage{s}", f"Interstage transformer {s}", "amp", "interior", [x0, yf(79), 13], [x0 + 73, yf(18), 66], "iron_copper",
        dict(part="Lundahl LL1692A/18mA, Alt Q", size="73 × 61 × 53", note="3.5:1 step-down; core turned 90° to the output transformer above it"))
for s, x0 in (("L", 99), ("R", 136)):
    box(f"amp.bcap{s}", f"B+ capacitor {s}", "amp", "interior", [x0, yf(89.5), 13], [x0 + 35, yf(48), 63], "film_cap", dict(part="100 µF 500 V film (WIMA DC-LINK)", size="35 × 41.5 × 50"))
box("amp.umbilical", "Umbilical connector", "amp", "connector", [118, yf(46), 20], [152, yf(16), 54], "connector_metal", dict(part="MS3102A-20-27P, 14 pins", note="B+, 2 × filament raw DC, C3g heater DC, earth"))
cyl("amp.umbilical.plug", "Umbilical plug", "amp", "connector", "y", [135, 37], 228, 278, 15, "connector_metal", solid=False)
for s, x in (("L", 105), ("R", 165)):
    cyl(f"amp.rca{s}", f"RCA input {s}", "amp", "connector", "y", [x, 40], yf(40), 230, 6, "brass", dict(note="shielded cable to the volume control and back to the C3g grid"))
for s, x0 in (("L", 17), ("R", 233)):
    box(f"amp.coleman{s}", f"Coleman filament regulator {s}", "amp", "interior", [x0, yf(224), 14], [x0 + 20, yf(124), 51], "pcb_red",
        dict(part="Rod Coleman DHT filament regulator, 2.5 V 1.5 A", size="board 100 × 37, standing on edge", note="transistors bolted to the side wall as heatsink"))
for s, x0 in (("L", 84), ("R", 164)):
    box(f"amp.turret{s}", f"Turret board {s}", "amp", "interior", [x0, yf(190), 16], [x0 + 22, yf(150), 32], "pcb_red", dict(size="22 × 40", note="bias and decoupling parts for one channel"))
amp_legends = [dict(text="CURRENT L", on="well_floor", at=[A.METERS[0], yf(ww + 52)], size=3.1), dict(text="VOLUME", on="well_floor", at=[135, yf(ww + 52)], size=3.1),
               dict(text="CURRENT R", on="well_floor", at=[A.METERS[1], yf(ww + 52)], size=3.1),
               dict(text="45 · C3g · SINGLE ENDED · 32 / 300 Ω", on="plate_top", at=[135, 7], size=3.4, color="#8a8984"),
               dict(text="32 Ω", on="plinth_front", at=[A.JACKS[0], 22], size=4.2), dict(text="300 Ω", on="plinth_front", at=[A.JACKS[1], 22], size=4.2),
               dict(text="STATUS", on="plinth_front", at=[135, 22], size=3.4, color="#8c8a84")]

# ------------------------------------------------------------------ POWER BOX
for i, (fx, fy) in enumerate([(28, 28), (252, 28), (28, 172), (252, 172)]):
    cyl(f"psu.foot{i+1}", "Foot, brass", "psu", "exterior", "z", [fx, fy], 0, 10, 10, "brass")
box("psu.body", "Power box body", "psu", "exterior", [0, 0, 10], [280, 200, 110], "graphite_crinkle", dict(size="280 × 200 × 100", note="hollow: 3 mm walls and floor"), solid=False, wall=3, floor=3,
    cutouts=[dict(kind="inset", name="front control inset", face="front", min=[104, 38], max=[176, 80], depth=2, corner_r=5, material="black_anodised")])
box("psu.lid", "Lid", "psu", "exterior", [0, 0, 110], [280, 200, 120], "stone", dict(size="280 × 200 × 10", note="flush with the body; lifts off in the exploded view"), solid=False,
    cutouts=[dict(kind="slot", name="vent slot", min=[round(sx, 2), S.SLOT_Y[0]], max=[round(sx + 3.5, 2), S.SLOT_Y[1]]) for sx in S.SLOT_X])
cyl("psu.status", "Status light", "psu", "exterior", "y", [S.JEWEL_X, 62], 0, 1.5, 5.6, "aluminium", solid=False, lens_r=4, lens_material="jewel_green", legend="STATUS")
box("psu.toggle", "Power toggle", "psu", "exterior", [S.TOG_X - 5.5, 0, 53], [S.TOG_X + 5.5, 1.5, 71], "black_anodised", dict(note="lever sticks out 11 mm; up = on"), solid=False, lever=dict(length=11, r=1.7), legend="POWER")
cx, cy, r = S.PT
cyl("psu.pt", "High-voltage transformer", "psu", "interior", "z", [cx, cy], 13, 78, r, "steel_can",
    dict(part="custom toroid in a steel can", size="Ø 125 × 65", note="300–0–300 V 150 mA · 5 V 3 A · 8 V 1.5 A. To be ordered."), status="to_confirm")
cx, cy, r = S.FT
cyl("psu.ft", "Filament transformer", "psu", "interior", "z", [cx, cy], 13, 51, r, "toroid_copper",
    dict(part="50 VA toroid, two separate secondaries", size="Ø 80 × 38", note="about 7 V 3 A per winding, one winding per 45. Exact voltage from Rod Coleman's application note."), status="to_confirm", inner_r=14)
for i, (x0, y0) in enumerate(S.CHK):
    box(f"psu.choke{i+1}", f"Choke {i+1}", "psu", "interior", [x0, y0, 13], [x0 + 51, y0 + 83, 64], "iron_copper", dict(part="Hammond 158M", size="83 × 51 × 51", note="10 H 100 mA; the amp draws about 90 mA"))
box("psu.shelf", "Low-voltage shelf", "psu", "interior", [220, 6, 68], [275, 180, 70], "aluminium", dict(note="carries the three low-voltage boards above the chokes"))
for i, (nm, y0) in enumerate((("Raw DC board, 45 filament L", 10), ("Raw DC board, 45 filament R", 68), ("C3g heater supply, 6.3 V DC", 126))):
    box(f"psu.lv{i+1}", nm, "psu", "interior", [222, y0, 70], [273, y0 + 52, 104], "pcb_red", dict(size="about 51 × 52, parts up to 34 tall", note="rectifier, 2 × 10 000 µF" + (" and SPX regulator" if i == 2 else "")), status="to_confirm")
for i, (x0, y0) in enumerate(S.CAPS):
    box(f"psu.cap{i+1}", f"B+ capacitor {i+2}", "psu", "interior", [x0, y0, 13], [x0 + 35, y0 + 41.5, 63], "film_cap", dict(part="100 µF 500 V film"))
box("psu.cap0", "B+ capacitor 1", "psu", "interior", [S.C10[0], S.C10[1], 13], [S.C10[0] + 31.5, S.C10[1] + 15, 39], "film_cap", dict(part="10 µF 500 V film"))
tx0, tx1, ty = S.TUBE
box("psu.rect.bracket", "Rectifier socket bracket", "psu", "interior", [tx0, ty - 22, 13], [tx0 + 4, ty + 22, 106], "steel")
cyl("psu.rect.socket", "Octal socket", "psu", "interior", "x", [ty, 84], tx0 + 4, tx0 + 18, 16, "bakelite")
rev("psu.rect.glass", "5AR4 / GZ34 rectifier", "psu", "interior", "x", [tx0 + 18 - 20, ty, 84], [[z, r] for z, r in P5AR4 if z <= 100] + [[100, 0]], "glass",
    dict(part="5AR4 / GZ34", size="Ø 38 × 80", note="lies under the slots and glows through them; warms up slowly, so B+ rises gently"), glow=True)
box("psu.iec", "Mains inlet with fuse", "psu", "connector", [S.IEC[0], 171, 34], [S.IEC[1], 200, 86], "black_plastic", dict(part="IEC C14 inlet with fuse drawer"))
box("psu.umbilical", "Connector to the amp", "psu", "connector", [S.UMB[0], 170, 43], [S.UMB[1], 200, 77], "connector_metal", dict(part="MS3102A-20-27S, 14 pins"))
cyl("psu.umbilical.plug", "Umbilical plug", "psu", "connector", "y", [(S.UMB[0] + S.UMB[1]) / 2, 60], 200, 250, 15, "connector_metal", solid=False)
cyl("psu.earth", "Earth post", "psu", "connector", "y", [140, 60], 200, 208, 4, "brass", solid=False)
psu_legends = [dict(text="STATUS", on="body_front", at=[S.JEWEL_X, 43], size=3.1), dict(text="POWER", on="body_front", at=[S.TOG_X, 43], size=3.1),
               dict(text="POWER · 45 · C3g", on="body_front", at=[140, 20], size=3.4, color="#8c8a84"),
               dict(text="MAINS · FUSE", on="body_rear", at=[(S.IEC[0] + S.IEC[1]) / 2, 23], size=4.2), dict(text="TO AMP", on="body_rear", at=[(S.UMB[0] + S.UMB[1]) / 2, 23], size=4.2), dict(text="EARTH", on="body_rear", at=[140, 45], size=4.2)]

materials = {
 "stone": dict(color="#c3c2bd", roughness=.75, metalness=0, texture="procedural: soft dark blotches (#454542, low-frequency noise, ~35% coverage) plus fine light speckle; honed stone / terrazzo look", edge_light="#ecebe6"),
 "graphite_crinkle": dict(color="#232427", roughness=.9, metalness=.1, texture="fine crinkle-paint bump, grain about 1 mm"),
 "black_crinkle": dict(color="#1c1d1f", roughness=.95, metalness=0, texture="crinkle-paint bump, grain about 1 mm"),
 "black_anodised": dict(color="#121315", roughness=.5, metalness=.6),
 "brass": dict(color="#c49d5c", roughness=.3, metalness=1), "brass_dark": dict(color="#8a6935", roughness=.45, metalness=1),
 "aluminium": dict(color="#c9cdd0", roughness=.3, metalness=1), "aluminium_can": dict(color="#c9cdd0", roughness=.35, metalness=1, texture="lightly brushed, vertical; dark band at 15–19 mm above the plate"),
 "steel": dict(color="#8c9196", roughness=.5, metalness=.9), "steel_can": dict(color="#8c9196", roughness=.5, metalness=.9), "dark_metal": dict(color="#3a3d40", roughness=.5, metalness=.8),
 "connector_metal": dict(color="#8c9196", roughness=.4, metalness=1),
 "glass": dict(color="#cfe2e8", transmission=.95, roughness=.03, ior=1.5, thickness=1, opacity=.3, note="thin clear glass; silver getter flash inside the top dome"),
 "bakelite": dict(color="#3a2a1d", roughness=.5, metalness=0), "tube_plate": dict(color="#4a4c50", roughness=.6, metalness=.7),
 "filament_glow": dict(color="#ffd9a8", emissive="#ff8a2a", emissive_intensity_on=2.5, emissive_intensity_off=0),
 "jewel_green": dict(color="#3fc683", emissive="#3fc683", emissive_intensity_on=1.5, emissive_intensity_off=.05, transmission=.4),
 "meter": dict(bezel="#0a0a0b", face="#ece8de", ink="#2b2b2b", needle="#a8322a"),
 "black_knob": dict(color="#232325", roughness=.4, metalness=.3, pointer="#f1efe9"), "black_plastic": dict(color="#0e0f10", roughness=.6, metalness=0),
 "iron_copper": dict(core="#8c9196", winding="#c49d5c", note="grey C-core with two copper-coloured coils"), "toroid_copper": dict(color="#c49d5c", roughness=.6, metalness=.3),
 "film_cap": dict(color="#c49d5c", roughness=.6, metalness=0, note="box film capacitor; any calm colour"), "pcb_red": dict(color="#5a1a1a", roughness=.7, metalness=0), "ptfe": dict(color="#e8e6e0", roughness=.6, metalness=0),
}
model = dict(
 meta=dict(name="Plinth 45 + compact power box", units="mm", revision="2026-12-18",
           axes="per unit: x = left to right, y = front to rear, z = up from the desk. Origin = front-left corner at desk level.",
           threejs_mapping="three.x = x - cx, three.y = z, three.z = cy - y   (so the front faces +Z; cx, cy = centre of the unit's footprint)",
           status_values=dict(confirmed="size from a datasheet or fixed by the design", to_confirm="placeholder size or part not chosen yet: show an amber 'to confirm' tag in the info panel")),
 units=dict(amp=dict(name="Plinth 45", bbox=dict(min=[0, 0, 0], max=[270, 240, 162]), legends=amp_legends),
            psu=dict(name="Power box", bbox=dict(min=[0, 0, 0], max=[280, 200, 120]), legends=psu_legends)),
 scene=dict(desk="matte dark surface, y = 0", default_layout=dict(amp_origin=[0, 0, 0], psu_origin=[340, 20, 0], note="power box 70 mm to the right of the amp; it can also be hidden"),
            cable=dict(name="Umbilical cable", dia=12, color="#151617", from_="amp.umbilical.plug", to="psu.umbilical.plug", shape="loose curve lying on the desk behind both boxes", real_length="about 1 m")),
 materials=materials, parts=parts,
 profiles=dict(v45_glass=dict(note="[height above the bottom of the base, radius]; revolve round the tube axis", points=[[z, r] for z, r in P45_GLASS], base=dict(z0=P45_BASE[0], z1=P45_BASE[1], r=P45_BASE[2])),
               v5ar4_glass=dict(note="[distance from the bottom of the base, radius]; the base (0–20, r 16) is inside the socket", points=[[z, r] for z, r in P5AR4])),
 exploded=dict(note="offsets in mm at explode = 1; move linearly with the slider",
               offsets={"amp.coverL": [0, 0, 110], "amp.coverR": [0, 0, 110], "amp.v45L.glass": [0, 0, 150], "amp.v45R.glass": [0, 0, 150], "amp.v45L.base": [0, 0, 150], "amp.v45R.base": [0, 0, 150],
                        "amp.c3gL.can": [0, 0, 120], "amp.c3gR.can": [0, 0, 120], "amp.c3gL.base": [0, 0, 120], "amp.c3gR.base": [0, 0, 120], "amp.knob": [0, 0, 60],
                        "amp.plate+everything_hanging_from_it": [0, 0, 70], "psu.lid": [0, 0, 90], "psu.shelf+lv_boards": [0, 0, 45]}),
 hangs_from_plate=["amp.v45L.cup", "amp.v45R.cup", "amp.c3gL.socket", "amp.c3gR.socket", "amp.meterL.body", "amp.meterR.body", "amp.attenuator"],
)

# ------------------------------------------------------------------ collision check (the viewer's self-test must repeat this)
def aabb(p):
    if p["shape"] == "box": return p["min"], p["max"]
    if p["shape"] == "cylinder":
        r = p["r"]; c = p["center"]
        if p["axis"] == "z": return [c[0] - r, c[1] - r, p["a0"]], [c[0] + r, c[1] + r, p["a1"]]
        if p["axis"] == "x": return [p["a0"], c[0] - r, c[1] - r], [p["a1"], c[0] + r, c[1] + r]
        return [c[0] - r, p["a0"], c[1] - r], [c[0] + r, p["a1"], c[1] + r]
    return None
def gap(a, b):
    """exact for box-box; for z-cylinder vs box / z-cylinder uses the true round footprint"""
    (a0, a1), (b0, b1) = aabb(a), aabb(b)
    if a1[2] <= b0[2] or b1[2] <= a0[2]: return None       # separated in height
    def foot(p):
        if p["shape"] == "cylinder" and p["axis"] == "z": return ("c", p["center"], p["r"])
        m0, m1 = aabb(p); return ("b", m0[:2], m1[:2])
    fa, fb = foot(a), foot(b)
    if fa[0] == "c" and fb[0] == "c": return math.dist(fa[1], fb[1]) - fa[2] - fb[2]
    if fa[0] == "b" and fb[0] == "b":
        dx = max(fb[1][0] - fa[2][0], fa[1][0] - fb[2][0]); dy = max(fb[1][1] - fa[2][1], fa[1][1] - fb[2][1])
        return max(dx, dy) if max(dx, dy) < 0 else math.hypot(max(dx, 0), max(dy, 0))
    if fa[0] == "b": fa, fb = fb, fa
    c, r = fa[1], fa[2]; px = min(max(c[0], fb[1][0]), fb[2][0]); py = min(max(c[1], fb[1][1]), fb[2][1])
    return math.dist(c, [px, py]) - r
solids = [p for p in parts if p["solid"] and aabb(p)]
allowed = {frozenset(q) for q in [("psu.shelf", "psu.lv1"), ("psu.shelf", "psu.lv2"), ("psu.shelf", "psu.lv3"), ("psu.rect.bracket", "psu.rect.socket")]}
clash, tight = [], []
for i, a in enumerate(solids):
    for b in solids[i + 1:]:
        if a["group"] != b["group"] or frozenset((a["id"], b["id"])) in allowed: continue
        if a.get("under") or b.get("under"): continue
        g = gap(a, b)
        if g is None: continue
        if g < -0.01: clash.append((a["id"], b["id"], round(g, 1)))
        elif g < 5: tight.append((a["id"], b["id"], round(g, 1)))
model["checks"] = dict(clearance_rule="no two solid parts of one unit may overlap; gaps under 5 mm are listed as tight spots", clashes=clash,
                       tight_spots=[dict(a=a, b=b, gap_mm=g) for a, b, g in tight])
json.dump(model, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(len(parts), "parts;", len(solids), "solid"); print("CLASHES:", clash); print("TIGHT (<5 mm):"); [print("  ", t) for t in tight]
