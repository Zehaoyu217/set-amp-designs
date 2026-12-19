from common import *

P = "p45"
W, D = 270.0, 240.0          # plate
PX0, PX1, PY0, PY1 = 12, 258, 12, 228     # plinth footprint (y from front)
ZF, ZP0, ZP1 = 10, 70, 80   # feet top, plate bottom, plate top
ROW_W = 128                  # tube row, distance from rear
ROW_Y = D - ROW_W
REC = 22                     # 45 sockets sit this far below the plate top
TUBES = [("45", 65), ("c3g", 115), ("c3g", 155), ("45", 205)]
COV = [(12, 118), (152, 258)]           # OPT covers x
COV_W = (14, 78)                        # from rear
COV_H = 82
WELL = (30, 166, 210, 56)               # x, w(from rear), width, depth
METERS = [65, 205]
MR = 20
MY = 22                      # meter and knob centres, distance below the well's rear edge
JACKS = [95, 175]
KNOB = (135, 22)                         # volume knob: x, distance below the well's rear edge
SLOTS = (129.0, 133.25, 137.5)


def render():
    ob = Ob(X0=62, Y0=636, s=2.0, D=D)
    o = [defs(P)]
    cx, cy = ob.p(W / 2, D / 2, 40)
    o.append(f'<ellipse cx="{f(cx)}" cy="{f(cy-40)}" rx="470" ry="340" fill="url(#{P}-back)"></ellipse>')
    X, Y = ob.p(W / 2, D / 2, 0)
    o.append(f'<ellipse cx="{f(X)}" cy="{f(Y+6)}" rx="360" ry="78" fill="#000000" opacity=".55" filter="url(#{P}-blur)"></ellipse>')
    for (fx, fy) in [(30, 210), (240, 210), (30, 30), (240, 30)]:
        o.append(foot(ob, P, fx, fy))
    o.append(ob.box(PX0, PX1, PY0, PY1, ZF, ZP0, f"url(#{P}-plinth)", "#121315", "#000", tex=f"{P}-crinkle", texop=".25", faces="fr"))
    # two jacks on the plinth front, as on the first Plinth (local u = x, t = below z 70)
    g = [f'<g transform="{ob.m_front(PY0, ZP0)}">']
    for jx, lab in zip(JACKS, ("32 Ω", "300 Ω")):
        g.append(f'<circle cx="{jx}" cy="30" r="7.5" fill="url(#{P}-alu)"></circle><circle cx="{jx}" cy="30" r="5.2" fill="#2a2b2e"></circle><circle cx="{jx}" cy="30" r="3.3" fill="#050505"></circle>')
        g.append(f'<text x="{jx}" y="48" font-family="Jost, sans-serif" font-size="4.2" letter-spacing=".5" text-anchor="middle" fill="#e6e3dc">{lab}</text>')
    g.append(f'<circle cx="135" cy="30" r="5.2" fill="url(#{P}-alu)"></circle><circle cx="135" cy="30" r="3.7" fill="url(#{P}-jewel)"></circle><ellipse cx="133.9" cy="28.8" rx="1.1" ry=".8" fill="#ffffff" opacity=".8"></ellipse>')
    g.append(f'<text x="135" y="48" font-family="Jost, sans-serif" font-size="3.4" letter-spacing="1.2" text-anchor="middle" fill="#8c8a84">STATUS</text></g>')
    o.append("".join(g))
    # plate: sides then top
    o.append(f'<g transform="{ob.m_right(W, ZP1)}"><rect x="0" y="0" width="{D}" height="10" fill="#9b9a95"></rect><rect x="0" y="0" width="{D}" height="10" fill="#ffffff" filter="url(#{P}-stone)"></rect></g>')
    o.append(f'<g transform="{ob.m_front(0, ZP1)}"><rect x="0" y="0" width="{W}" height="10" fill="#afaea9"></rect><rect x="0" y="0" width="{W}" height="10" fill="#ffffff" filter="url(#{P}-stone)"></rect><line x1="0" y1=".2" x2="{W}" y2=".2" stroke="#ecebe6" stroke-width=".5"></line></g>')
    t = [f'<g transform="{ob.m_top(ZP1)}">',
         f'<rect x="0" y="0" width="{W}" height="{D}" fill="#c3c2bd"></rect>',
         f'<rect x="0" y="0" width="{W}" height="{D}" fill="#ffffff" filter="url(#{P}-stone)"></rect>']
    for x0, x1 in COV:
        t.append(f'<rect x="{x0-2}" y="{COV_W[0]-1}" width="{x1-x0+4}" height="{COV_W[1]-COV_W[0]+6}" fill="#000000" opacity=".3" filter="url(#{P}-soft)"></rect>')
    for sx in SLOTS:        # vent slots between the covers
        t.append(f'<rect x="{sx}" y="26" width="3.5" height="40" rx="1.75" fill="#5f5e5a" stroke="#dcdbd6" stroke-width=".3"></rect>')
    for kind, x in TUBES:
        if kind == "45":    # recessed socket: brass ring round a dark well
            t.append(f'<circle cx="{x}" cy="{ROW_W}" r="31" fill="#000000" opacity=".2" filter="url(#{P}-soft)"></circle>')
            t.append(f'<circle cx="{x}" cy="{ROW_W}" r="27.5" fill="url(#{P}-brass)"></circle><circle cx="{x}" cy="{ROW_W}" r="25" fill="#0b0b0c"></circle>')
            t.append(f'<path d="M{x-25} {ROW_W} A25 25 0 0 1 {x+25} {ROW_W}" fill="#1d1e21"></path>')
        else:
            t.append(f'<circle cx="{x}" cy="{ROW_W}" r="20" fill="#000000" opacity=".22" filter="url(#{P}-soft)"></circle>')
            t.append(f'<circle cx="{x}" cy="{ROW_W}" r="18" fill="url(#{P}-alu)"></circle><circle cx="{x}" cy="{ROW_W}" r="15.8" fill="#2a2b2e"></circle>')
    wx, ww, wl, wd = WELL
    t.append(f'<rect x="{wx}" y="{ww}" width="{wl}" height="{wd}" rx="7" fill="#121315"></rect>')
    t.append(f'<rect x="{wx+5}" y="{ww}" width="{wl-10}" height="3.2" fill="#76756f"></rect>')
    t.append(f'<rect x="{wx}" y="{ww+5}" width="2.6" height="{wd-10}" fill="#5a5954"></rect>')
    for mx in METERS:
        t.append(meter_face(mx, ww + MY, MR))
    kx, ky = KNOB[0], ww + KNOB[1]
    t.append(f'<circle cx="{kx}" cy="{ky}" r="18.5" fill="none" stroke="#efece4" stroke-width="1.5" stroke-dasharray="0.3 1.32"></circle>')
    t.append(f'<g font-family="Jost, sans-serif" font-size="3.1" letter-spacing=".45" text-anchor="middle" fill="#f1efe9">'
             f'<text x="{kx}" y="{ww+52}">VOLUME</text><text x="{METERS[0]}" y="{ww+52}">CURRENT L</text><text x="{METERS[1]}" y="{ww+52}">CURRENT R</text></g>')
    t.append(f'<text x="135" y="233" font-family="Jost, sans-serif" font-size="3.4" letter-spacing=".9" text-anchor="middle" fill="#8a8984">45 · C3g · SINGLE ENDED · 32 / 300 Ω</text>')
    t.append('</g>')
    o.append("\n".join(t))
    for x0, x1 in COV:
        o.append(cover(ob, P, x0, x1, D - COV_W[1], D - COV_W[0], ZP1, ZP1 + COV_H))
    for kind, x in TUBES:
        if kind == "45":
            o.append(tube45(ob, P, x, ROW_Y, ZP1 - REC, base=False))
        else:
            o.append(c3g(ob, P, x, ROW_Y, ZP1))
    # volume knob standing in the well
    kx, ky = KNOB[0], D - (WELL[1] + KNOB[1])
    o.append(ob.cyl(kx, ky, ZP1, ZP1 + 4, 15, "#19191a", "#19191a"))
    o.append(ob.cyl(kx, ky, ZP1 + 4, ZP1 + 18, 14, f"url(#{P}-knob)", "#232325"))
    o.append(ob.disc(kx, ky, ZP1 + 18, 13.2, fill="none", stroke="#3c3c3e", stroke_width=".8", stroke_dasharray=".8 1.2"))
    o.append(ob.disc(kx, ky, ZP1 + 18, 10.2, fill="#101011", stroke="#3c3c3e", stroke_width=".6"))
    a0, a1 = ob.p(kx, ky, ZP1 + 18), ob.p(kx - 4.6, ky + 8, ZP1 + 18)
    o.append(f'<line x1="{f(a0[0])}" y1="{f(a0[1])}" x2="{f(a1[0])}" y2="{f(a1[1])}" stroke="#f1efe9" stroke-width="1.8" stroke-linecap="round"></line>')
    return "\n".join(o)


def well_inset():
    k = 1.62
    wx, ww, wl, wd = WELL
    g = [f'<svg width="360" height="100" viewBox="0 0 360 100" role="img" aria-label="Control well in plan: a current meter at each end, each in front of its 45, and the stepped volume knob in the middle">',
         f'<g transform="translate(10 4) scale({k})">',
         f'<rect x="0" y="0" width="{wl}" height="{wd}" rx="7" fill="#121315" stroke="#3a3b3e" stroke-width=".4"></rect>']
    for mx in METERS:
        g.append(meter_face(mx - wx, MY, MR, unit="0–50 mA"))
    kx = KNOB[0] - wx
    g.append(f'<circle cx="{kx}" cy="{MY}" r="18.5" fill="none" stroke="#efece4" stroke-width="1.5" stroke-dasharray="0.3 1.32"></circle>')
    g.append(f'<circle cx="{kx}" cy="{MY}" r="14" fill="#232325"></circle><circle cx="{kx}" cy="{MY}" r="10.2" fill="#0d0d0e" stroke="#3c3c3e" stroke-width=".4"></circle><line x1="{kx}" y1="{MY}" x2="{kx-4.6}" y2="{MY-8}" stroke="#f1efe9" stroke-width=".9" stroke-linecap="round"></line>')
    g.append(f'<g font-family="Jost, sans-serif" font-size="3.1" letter-spacing=".45" text-anchor="middle" fill="#f1efe9">'
             f'<text x="{kx}" y="52">VOLUME</text><text x="{METERS[0]-wx}" y="52">CURRENT L</text><text x="{METERS[1]-wx}" y="52">CURRENT R</text></g>')
    g.append('</g></svg>')
    return "\n".join(g)


def page_hero():
    svg = (f'<svg width="860" height="820" viewBox="0 0 860 820" role="img" aria-label="Plinth 45, second version: the stone-finish plate on its graphite plinth with brass feet. Two black crinkle covers stand at the rear. In front of each cover a 45 output tube rises out of a brass-ringed recess, its top level with the covers; the two aluminium C3g cans stand side by side in the middle. A full-width black well at the front holds a current meter in front of each 45 and the volume knob in the centre. The plinth front has two phones jacks, 32 and 300 ohm, with the status light between them." style="position: absolute; left: 0; top: 0">\n'
           + render() + "\n</svg>")
    panel = f"""<div style="position: absolute; left: 872px; top: 52px; width: 360px; display: flex; flex-direction: column; gap: 20px">
<div style="display: flex; flex-direction: column; gap: 10px">
<div style="font-family: 'IBM Plex Mono', monospace; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">Direction 1 · 45 and C3g · v3</div>
<h1 style="margin: 0; font-size: 50px; line-height: 1; font-weight: 500; letter-spacing: 0.01em; color: #ece9e2">Plinth 45</h1>
<p style="margin: 0; font-size: 16px; line-height: 1.5; color: #cfccc4">Each channel is one column: cover, 45, meter. The 45s sit in recessed sockets, so their tops are level with the covers. The two C3g cans stand low in the middle, and the volume knob is back in the centre of the well.</p>
</div>
<div style="display: flex; flex-direction: column; gap: 8px">
<div style="font-family: 'IBM Plex Mono', monospace; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">Control well · 1.6 : 1</div>
{well_inset()}
</div>
{spec_grid([("Footprint", "270 × 240 mm plate"), ("Height", "162 mm, 45s level with covers"), ("Plinth", "246 × 216 × 60, graphite"), ("Covers", "crinkle, 106 × 64 × 82"), ("On the plate", "2 × 45, recessed · 2 × C3g"), ("In the plinth", "interstages, Coleman regs"), ("Meters", "2 × Ø 40, 45 plate mA"), ("Volume", "stepped attenuator, 10 kΩ"), ("Plinth front", "32 Ω · status · 300 Ω"), ("Power", "compact power box, umbilical")])}
{swatches([("Stone", "#c3c2bd", False, False), ("Graphite", "#232427", False, True), ("Crinkle", "#1c1d1f", False, True), ("Brass", "#c49d5c", True, False), ("C3g can", "#c9cdd0", True, False), ("Status", "#3fc683", True, False)])}
</div>"""
    body = f'<div style="width: 1280px; height: 820px; position: relative; overflow: hidden; background: #17181b; color: #ece9e2; font-family: Jost, \'Futura\', \'Century Gothic\', sans-serif">\n{svg}\n{panel}\n</div>'
    return page("D1 · 45 · Plinth", body)


if __name__ == "__main__":
    open("/home/claude/canvas/project/D1-45-Plinth.dc.html", "w").write(page_hero())
    print("written")
