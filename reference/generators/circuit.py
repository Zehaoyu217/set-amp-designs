from common import page

WIRE = "#cfccc4"
VAL = "#d8a46a"
LAB = "#ece9e2"
MUT = "#a29f97"
MONO = "'IBM Plex Mono', monospace"


class S:
    def __init__(self):
        self.o = []

    def w(self, *pts, dash=None, color=WIRE, sw=1.6):
        d = " ".join(("M" if i == 0 else "L") + f"{x} {y}" for i, (x, y) in enumerate(pts))
        da = f' stroke-dasharray="{dash}"' if dash else ""
        self.o.append(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"{da}></path>')

    def dot(self, x, y):
        self.o.append(f'<circle cx="{x}" cy="{y}" r="3.2" fill="{WIRE}"></circle>')

    def t(self, x, y, s, size=13, color=LAB, anchor="start", font=MONO, weight=None):
        wt = f' font-weight="{weight}"' if weight else ""
        self.o.append(f'<text x="{x}" y="{y}" font-family="{font}" font-size="{size}" fill="{color}" text-anchor="{anchor}"{wt}>{s}</text>')

    def rh(self, x1, x2, y, label=None, val=None, above=True):
        """horizontal resistor between x1 and x2 (box in the middle)"""
        m = (x1 + x2) / 2
        self.w((x1, y), (m - 18, y)); self.w((m + 18, y), (x2, y))
        self.o.append(f'<rect x="{m-18}" y="{y-6}" width="36" height="12" fill="#17181b" stroke="{WIRE}" stroke-width="1.6"></rect>')
        ty = y - 12 if above else y + 24
        if label:
            self.t(m, ty, label, 12, MUT, "middle")
        if val:
            self.t(m, ty - (15 if above else -15), val, 13, VAL, "middle")

    def rv(self, x, y1, y2, label=None, val=None, side=1):
        m = (y1 + y2) / 2
        self.w((x, y1), (x, m - 18)); self.w((x, m + 18), (x, y2))
        self.o.append(f'<rect x="{x-6}" y="{m-18}" width="12" height="36" fill="#17181b" stroke="{WIRE}" stroke-width="1.6"></rect>')
        a = "start" if side > 0 else "end"
        if val:
            self.t(x + side * 12, m - 2, val, 13, VAL, a)
        if label:
            self.t(x + side * 12, m + 14, label, 12, MUT, a)

    def cv(self, x, y1, y2, val=None, label=None, side=1, polar=False):
        m = (y1 + y2) / 2
        self.w((x, y1), (x, m - 4)); self.w((x, m + 4), (x, y2))
        self.o.append(f'<line x1="{x-12}" y1="{m-4}" x2="{x+12}" y2="{m-4}" stroke="{WIRE}" stroke-width="2"></line>')
        if polar:
            self.o.append(f'<path d="M{x-12} {m+7} Q{x} {m+1} {x+12} {m+7}" fill="none" stroke="{WIRE}" stroke-width="2"></path>')
        else:
            self.o.append(f'<line x1="{x-12}" y1="{m+4}" x2="{x+12}" y2="{m+4}" stroke="{WIRE}" stroke-width="2"></line>')
        a = "start" if side > 0 else "end"
        if val:
            self.t(x + side * 16, m - 1, val, 13, VAL, a)
        if label:
            self.t(x + side * 16, m + 14, label, 12, MUT, a)

    def gnd(self, x, y):
        self.w((x, y), (x, y + 8))
        for i, hw in enumerate((10, 6.5, 3)):
            self.o.append(f'<line x1="{x-hw}" y1="{y+8+i*4}" x2="{x+hw}" y2="{y+8+i*4}" stroke="{WIRE}" stroke-width="1.6"></line>')

    def coil_v(self, x, y1, y2, face=1, n=4):
        """vertical coil from y1 (top) to y2 (bottom); bumps toward face (+1 right, -1 left)"""
        h = (y2 - y1) / n
        d = f"M{x} {y1}"
        for i in range(n):
            ya, yb = y1 + i * h, y1 + (i + 1) * h
            d += f" C{x+face*13} {ya} {x+face*13} {yb} {x} {yb}"
        self.o.append(f'<path d="{d}" fill="none" stroke="{WIRE}" stroke-width="1.6"></path>')

    def coil_h(self, x1, x2, y, n=4):
        wdt = (x2 - x1) / n
        d = f"M{x1} {y}"
        for i in range(n):
            xa, xb = x1 + i * wdt, x1 + (i + 1) * wdt
            d += f" C{xa} {y-13} {xb} {y-13} {xb} {y}"
        self.o.append(f'<path d="{d}" fill="none" stroke="{WIRE}" stroke-width="1.6"></path>')

    def xfmr(self, xp, xs, y1, y2):
        self.coil_v(xp, y1, y2, +1)
        self.coil_v(xs, y1, y2, -1)
        for cx in ((xp + xs) / 2 - 3, (xp + xs) / 2 + 3):
            self.o.append(f'<line x1="{cx}" y1="{y1-4}" x2="{cx}" y2="{y2+4}" stroke="{WIRE}" stroke-width="1.6"></line>')
        self.o.append(f'<circle cx="{xp+9}" cy="{y1+3}" r="2.4" fill="{WIRE}"></circle><circle cx="{xs-9}" cy="{y1+3}" r="2.4" fill="{WIRE}"></circle>')

    def triode(self, cx, cy, r=36, dht=False):
        self.o.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#1c1d21" stroke="{WIRE}" stroke-width="1.6"></circle>')
        self.o.append(f'<line x1="{cx-14}" y1="{cy-18}" x2="{cx+14}" y2="{cy-18}" stroke="{WIRE}" stroke-width="2.4"></line>')
        self.w((cx, cy - 18), (cx, cy - r))
        self.o.append(f'<line x1="{cx-16}" y1="{cy}" x2="{cx+16}" y2="{cy}" stroke="{WIRE}" stroke-width="1.6" stroke-dasharray="4 3"></line>')
        self.w((cx - r, cy), (cx - 16, cy))
        if dht:
            self.w((cx - 9, cy + r), (cx - 9, cy + 26), (cx - 4, cy + 14), (cx, cy + 22), (cx + 4, cy + 14), (cx + 9, cy + 26), (cx + 9, cy + r))
        else:
            self.w((cx - 12, cy + 14), (cx - 12, cy + 18), (cx + 12, cy + 18), (cx + 12, cy + 14))
            self.w((cx, cy + 18), (cx, cy + r))

    def box(self, x, y, wd, ht, lines, color=WIRE):
        self.o.append(f'<rect x="{x}" y="{y}" width="{wd}" height="{ht}" rx="4" fill="#1c1d21" stroke="{color}" stroke-width="1.4"></rect>')
        for i, (s, c, sz) in enumerate(lines):
            self.t(x + wd / 2, y + 18 + i * 16, s, sz, c, "middle")


def schematic():
    s = S()
    BUS = 44
    # ---------------- B+ bus
    s.w((300, BUS), (985, BUS))
    s.t(985, BUS - 10, "B+ 310 V", 14, VAL, "end", weight="500")
    # ---------------- input
    s.o.append(f'<circle cx="44" cy="300" r="10" fill="none" stroke="{WIRE}" stroke-width="1.6"></circle><circle cx="44" cy="300" r="3" fill="{WIRE}"></circle>')
    s.t(44, 282, "IN", 13, MUT, "middle")
    s.w((44, 310), (44, 330)); s.gnd(44, 330)
    s.w((54, 300), (92, 300))
    s.rv(92, 300, 372)                       # the volume control
    s.gnd(92, 372)
    s.t(104, 358, "10 k", 13, VAL); s.t(104, 373, "volume", 12, MUT)
    s.o.append(f'<path d="M99 336 L107 331 L107 341 Z" fill="{WIRE}"></path>')
    s.w((106, 336), (120, 336), (120, 300))
    s.rh(120, 184, 300, None, "1 k")
    # ---------------- C3g
    s.triode(220, 300)
    s.t(176, 264, "C3g", 16, LAB, "end", font="Jost, sans-serif", weight="500")
    s.t(268, 350, "triode-connected", 12, MUT)
    s.t(268, 365, "g2 + g3 to the anode, 100 Ω", 12, MUT)
    s.t(268, 386, "200 V · 13 mA · −3.3 V", 13, VAL)
    s.w((220, 336), (220, 392))
    s.dot(220, 392)
    s.rv(220, 392, 462, None, "250 Ω", side=-1)
    s.w((220, 392), (262, 392))
    s.cv(262, 392, 462, "1000 µF", "or LED bias", side=1, polar=True)
    s.w((220, 462), (262, 462)); s.dot(240, 462); s.gnd(240, 462)
    # anode -> IT primary bottom
    s.w((220, 264), (220, 250), (300, 250))
    # ---------------- interstage
    s.xfmr(300, 342, 190, 250)
    s.t(321, 278, "LL1692A/18mA", 13, LAB, "middle")
    s.t(321, 294, "Alt Q · 3.5 : 1", 13, VAL, "middle")
    s.t(321, 309, "step-down", 12, MUT, "middle")
    s.w((300, 190), (300, 150)); s.dot(300, 150)
    s.rv(300, BUS, 150, "5 W", "7.5 k", side=1)
    s.w((300, 150), (256, 150))
    s.cv(256, 150, 204, None, None, polar=True)
    s.t(240, 176, "100 µF", 13, VAL, "end"); s.t(240, 191, "400 V", 12, MUT, "end")
    s.gnd(256, 204)
    s.t(310, 162, "210 V", 13, VAL)
    # secondary -> 45 grid
    s.w((342, 190), (392, 190)); s.dot(392, 190)
    s.rv(392, 190, 250, None, "15 k", side=1)
    s.t(404, 236, "damping", 12, MUT)
    s.w((342, 250), (392, 250)); s.gnd(367, 250)
    s.rh(392, 484, 190, "stopper", "470 Ω")
    # ---------------- 45
    s.triode(520, 190, r=36, dht=True)
    s.t(530, 146, "45", 16, LAB, "start", font="Jost, sans-serif", weight="500")
    s.t(600, 236, "250 V · 30 mA", 13, VAL)
    s.t(600, 252, "−52 V · 7.5 W", 13, VAL)
    s.w((511, 226), (511, 262)); s.w((529, 226), (529, 262))
    s.box(452, 262, 136, 50, [("Coleman regulator", LAB, 13), ("2.5 V 1.5 A, DC", MUT, 12)])
    s.w((520, 312), (520, 330))
    s.o.append(f'<circle cx="520" cy="348" r="17" fill="#1c1d21" stroke="{WIRE}" stroke-width="1.6"></circle>')
    s.t(520, 353, "mA", 13, LAB, "middle", font="Jost, sans-serif")
    s.t(544, 352, "meter 0–50 mA", 12, MUT)
    s.w((520, 365), (520, 392)); s.dot(520, 392)
    s.rv(520, 392, 462, "RH-10", "1.75 k", side=-1)
    s.w((520, 392), (566, 392))
    s.cv(566, 392, 462, "220 µF", "100 V", side=1, polar=True)
    s.w((520, 462), (566, 462)); s.dot(543, 462); s.gnd(543, 462)
    # anode -> OPT
    s.w((520, 154), (520, 124), (640, 124))
    s.xfmr(640, 684, 64, 124)
    s.w((640, 64), (640, BUS)); s.dot(640, BUS)
    s.t(662, 152, "LL2765/30mA", 13, LAB, "middle")
    s.t(662, 168, "5k4 : 150 Ω, tapped", 13, VAL, "middle")
    s.dot(596, BUS)
    s.cv(596, BUS, 100, None, None, polar=False)
    s.t(588, 70, "100 µF", 13, VAL, "end"); s.t(588, 85, "500 V film", 12, MUT, "end")
    s.gnd(596, 100)
    # secondary wired 6 : 1 with its mid-point brought out: two jacks, no switch
    s.w((684, 64), (796, 64)); s.w((684, 124), (708, 124)); s.gnd(708, 124)
    s.w((684, 94), (726, 94), (726, 108), (796, 108)); s.dot(684, 94)
    for jy, lab, sub in ((64, "300 Ω jack", "6 : 1 · whole"), (108, "32 Ω jack", "12 : 1 · half")):
        s.o.append(f'<circle cx="806" cy="{jy}" r="10" fill="#1c1d21" stroke="{WIRE}" stroke-width="1.6"></circle><circle cx="806" cy="{jy}" r="3" fill="{WIRE}"></circle>')
        s.t(824, jy - 2, lab, 13, LAB, font="Jost, sans-serif")
        s.t(824, jy + 13, sub, 12, VAL)
    # ---------------- supply strip
    Y = 556
    s.o.append(f'<rect x="20" y="{Y-56}" width="970" height="104" rx="8" fill="none" stroke="#3a3b3e" stroke-width="1.2" stroke-dasharray="5 4"></rect>')
    s.t(34, Y - 36, "POWER BOX · connected by the 14-pin cable", 12, MUT)
    s.coil_v(60, Y - 20, Y + 28, +1, 3); s.coil_v(88, Y - 20, Y + 28, -1, 3)
    s.o.append(f'<line x1="71" y1="{Y-24}" x2="71" y2="{Y+32}" stroke="{WIRE}" stroke-width="1.6"></line><line x1="77" y1="{Y-24}" x2="77" y2="{Y+32}" stroke="{WIRE}" stroke-width="1.6"></line>')
    s.t(60, Y + 44, "PT", 12, MUT, "middle")
    s.w((88, Y - 20), (120, Y - 20)); s.w((88, Y + 28), (120, Y + 28))
    s.box(120, Y - 26, 70, 60, [("5AR4", LAB, 14), ("GZ34", MUT, 12)])
    s.w((190, Y + 4), (240, Y + 4)); s.dot(240, Y + 4)
    s.cv(240, Y + 4, Y + 40, None, None); s.t(240, Y - 10, "10 µF", 12, VAL, "middle")
    s.coil_h(262, 322, Y + 4); s.w((240, Y + 4), (262, Y + 4)); s.t(292, Y - 14, "10 H", 12, VAL, "middle")
    s.w((322, Y + 4), (350, Y + 4)); s.dot(350, Y + 4)
    s.cv(350, Y + 4, Y + 40, None, None); s.t(350, Y - 10, "100 µF", 12, VAL, "middle")
    s.coil_h(372, 432, Y + 4); s.w((350, Y + 4), (372, Y + 4)); s.t(402, Y - 14, "10 H", 12, VAL, "middle")
    s.w((432, Y + 4), (460, Y + 4)); s.dot(460, Y + 4)
    s.cv(460, Y + 4, Y + 40, None, None); s.t(460, Y - 10, "100 µF", 12, VAL, "middle")
    for gx in (240, 350, 460):
        s.gnd(gx, Y + 40)
    s.w((460, Y + 4), (985, Y + 4), (985, BUS))
    s.t(486, Y + 30, "CLCLC, film caps", 12, MUT)
    s.box(600, Y - 30, 184, 52, [("2 × raw DC ≈ 7 V", LAB, 13), ("own toroid, a winding each", MUT, 10.5)])
    s.box(792, Y - 30, 176, 52, [("C3g heaters", LAB, 13), ("6.3 V 0.75 A DC, SPX", MUT, 11)])
    return "\n".join(s.o)


def page_circuit():
    svg = ('<svg width="1000" height="620" viewBox="0 0 1000 620" role="img" aria-label="Schematic of one channel: the input goes through a 10 k stepped volume control and a 1 k stopper to the grid of a triode-connected C3g with a 250 ohm cathode resistor and 1000 microfarad bypass. Its anode drives the primary of a Lundahl LL1692A interstage wired 3.5 to 1 step-down, fed from a 210 volt node made by a 7.5 k, 5 watt resistor and 100 microfarad capacitor from the 310 volt B plus. The interstage secondary, damped by 15 k, drives the 45 grid through 470 ohms. The 45 filament runs from a Coleman 2.5 volt DC regulator and returns through a 0 to 50 milliamp meter and a 1.75 k RH-10 resistor bypassed by 220 microfarads. The 45 anode drives a Lundahl LL2765 output transformer, 12 to 1, decoupled by 100 microfarads of film, and its secondary, wired 6 to 1 with the mid-point brought out, feeds a 300 ohm jack from the whole winding and a 32 ohm jack from the lower half. Below, the supply: power transformer, 5AR4 rectifier and a C L C L C filter of 10, 100 and 100 microfarads with two 10 henry chokes, plus a separate small transformer giving each 45 filament its own raw DC, and the regulated C3g heater supply." style="position: absolute; left: 40px; top: 160px">\n'
           + schematic() + "\n</svg>")

    def card(head, sub, accent=False):
        bd = "#c49d5c" if accent else "#3a3b3e"
        return (f'<div style="width: 136px; height: 76px; box-sizing: border-box; padding: 10px 12px; border: 1px solid {bd}; border-radius: 8px; background: #1c1d21; display: flex; flex-direction: column; justify-content: center; gap: 4px">'
                f'<div style="font-size: 15px; font-weight: 500; color: #ece9e2">{head}</div>'
                f'<div style="font-family: {MONO}; font-size: 13px; color: #d8a46a">{sub}</div></div>')
    chev = '<div style="font-size: 22px; color: #6f6d68; line-height: 76px">›</div>'
    chain = ('<div style="position: absolute; left: 1080px; top: 616px; width: 480px; display: flex; flex-direction: column; gap: 10px">'
             f'<div style="font-family: {MONO}; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">Gain, step by step · Grado SR325x, 38 Ω</div>'
             '<div style="display: flex; align-items: center; gap: 10px">'
             + card("DX9D", "2 V, then volume") + chev + card("C3g", "× 40") + chev + card("Interstage", "÷ 3.5")
             + '</div><div style="display: flex; align-items: center; gap: 10px">' + chev
             + card("45", "× 2.6") + chev + card("Output", "÷ 12") + chev + card("At the jack", "≈ × 2.5", True)
             + '</div></div>')

    rows = [
        ("C3g + 45 · this design", "≈ 2.5 × (+8 dB)", "−28 dB", "≈ 2.0 V", "≈ 14 Ω", "Best match", True),
        ("C3g + 46", "≈ 3.6 × (+11 dB)", "−31 dB", "≈ 2.0 V", "≈ 19 Ω", "Works: louder, less damping", False),
        ("D3a + 45", "≈ 4.6 × (+13 dB)", "−33 dB", "≈ 0.8 V", "≈ 14 Ω", "Too much gain, overloads below 2 V", False),
        ("D3a + 46", "≈ 6.5 × (+16 dB)", "−36 dB", "≈ 0.8 V", "≈ 19 Ω", "Not for Grados", False),
    ]
    tr = []
    for name, g, vol, clip, z, verdict, best in rows:
        c = "#ece9e2" if best else "#cfccc4"
        b = "font-weight: 500; " if best else ""
        vc = "#3fc683" if best else ("#e07a5f" if "Not" in verdict or "Too" in verdict else "#cfccc4")
        tr.append(f'<tr><th scope="row" style="{b}text-align: left; color: {c}">{name}</th>'
                  f'<td style="color: {c}">{g}</td><td style="color: {c}">{vol}</td><td style="color: {c}">{clip}</td><td style="color: {c}">{z}</td>'
                  f'<td style="color: {vc}">{verdict}</td></tr>')
    table = f"""<div style="position: absolute; left: 40px; top: 812px; width: 1520px; display: flex; flex-direction: column; gap: 10px">
<div style="font-family: {MONO}; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">Which driver, which output tube · same 3.5 : 1 interstage and 12 : 1 output in every row</div>
<table class="cmp" style="width: 1520px">
<thead><tr><th scope="col" style="width: 20%">Pairing</th><th scope="col" style="width: 15%">Gain to the jack</th><th scope="col" style="width: 17%">Volume setting for 100 dB peaks</th><th scope="col" style="width: 15%">Input overloads at</th><th scope="col" style="width: 12%">Output impedance</th><th scope="col" style="width: 21%">Verdict</th></tr></thead>
<tbody>
{chr(10).join(tr)}
</tbody>
</table>
<div style="font-family: {MONO}; font-size: 12px; line-height: 1.45; color: #a29f97">SR325x at 99.8 dB SPL per mW. “Input overloads at” is where the driver’s grid starts to draw current; the amp’s own volume control sits before that grid, so the DX9D can stay at a fixed 2 V. The 46 runs triode-strapped (g2 to anode), 250 V, 22 mA.</div>
</div>"""

    notes = [
        ("Why the C3g, not the D3a",
         "The C3g amplifies about 40 times, the D3a about 75. With Grados and a 2 V DAC even 40 is more than enough, so the D3a would only push the volume knob lower, overload sooner and need extra care against oscillation. The D3a earns its keep driving a 300B; here it would be wasted."),
        ("Why a 3.5 : 1 step-down interstage",
         "It trades the C3g’s spare gain for a very stiff drive: the 45’s grid sees about 190 Ω, and the C3g’s own noise and hum arrive 3.5 times smaller. Lundahl LL1692A/18mA wired “Alt Q” does exactly this with DC in the primary."),
        ("Why the 45 over the 46",
         "The 46 adds 3 dB of gain and raises the output impedance from about 14 to 19 Ω; it also needs a 5-pin socket and 1.75 A filaments. Both work. The 45 suits Grados a little better; the 46 is the cheaper old-stock tube."),
        ("What the 45 does at Grado levels",
         "100 dB peaks on the SR325x need only 0.2 V at the jack. The 45 can give about 7 V, so it idles in its straightest region: roughly 0.2 % second harmonic at those peaks, and up to about 1 W into 38 Ω if you ever asked."),
    ]
    nhtml = "".join(f'<div style="display: flex; flex-direction: column; gap: 4px"><div style="font-size: 16px; font-weight: 500; color: #ece9e2">{h}</div><div style="font-size: 14px; line-height: 1.45; color: #cfccc4">{b}</div></div>' for h, b in notes)
    right = f'<div style="position: absolute; left: 1080px; top: 160px; width: 480px; display: flex; flex-direction: column; gap: 16px">{nhtml}</div>'

    header = f"""<div style="position: absolute; left: 40px; top: 40px; width: 1000px; display: flex; flex-direction: column; gap: 8px">
<div style="font-family: {MONO}; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">Inside Plinth 45 · one channel</div>
<h1 style="margin: 0; font-size: 44px; line-height: 1; font-weight: 500; color: #ece9e2">45 · C3g circuit</h1>
<p style="margin: 0; font-size: 16px; line-height: 1.5; color: #cfccc4">C3g driver, step-down interstage, 45 output, Lundahl iron throughout. No feedback, all class A. Values are starting points to confirm on the bench.</p>
</div>"""

    style = """.cmp{border-collapse: separate; border-spacing: 0; overflow: clip; font-family: 'IBM Plex Mono', monospace; font-size: 13px; border: 1px solid #3a3b3e; border-radius: 8px}
.cmp th, .cmp td{padding: 9px 14px; border-bottom: 1px solid #2e2f33; text-align: left; vertical-align: top; font-weight: 400}
.cmp thead th{color: #a29f97; background: #1c1d21; font-size: 12px}
.cmp tbody tr:last-child th, .cmp tbody tr:last-child td{border-bottom: none}
.cmp tbody tr:first-child th, .cmp tbody tr:first-child td{background: #1f2a22}"""

    body = (f'<div style="width: 1600px; height: 1100px; position: relative; overflow: hidden; background: #17181b; color: #ece9e2; font-family: Jost, \'Futura\', \'Century Gothic\', sans-serif">\n'
            + header + "\n" + svg + "\n" + right + "\n" + chain + "\n" + table + "\n</div>")
    return page("45 · C3g circuit", body, w=1600, h=1100, props_extra=style)


if __name__ == "__main__":
    open("/home/claude/canvas/project/C3g-45-Circuit.dc.html", "w").write(page_circuit())
    print("written")
