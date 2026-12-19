from common import *

P = "pt4"
W, D = 320.0, 290.0
ZLO = 80.0                  # lower deck (stone top)
ZHI = 142.0                 # upper deck (stone top)
YSTEP = 150.0               # riser face, from the front
TUBE_Y = 100.0
TUBES = [("c3g", 30), ("45", 80), ("45", 240), ("c3g", 290)]
OPT = [(16, 80), (240, 304)]
OPT_Y = (166, 272)
OPT_H = 82
RECT = (160.0, 218.0)
METERS = [141, 179]
P5AR4 = [(20, 14), (23, 17), (27, 18.6), (31, 19), (96, 19), (102, 17.5), (106, 15), (109, 11), (111, 6), (112, 0)]


def tube5ar4(ob, p, xc, yc, z):
    o = [ob.cyl(xc, yc, z, z + 20, 16, f"url(#{p}-bake)", "#2a1f17")]
    for dx in (-8.5, 8.5):
        x0, x1 = xc + dx - 6, xc + dx + 6
        y0 = yc - 3
        o.append(f'<polygon points="{ob.pts([(x0, y0, z + 44), (x1, y0, z + 44), (x1, y0, z + 84), (x0, y0, z + 84)])}" fill="url(#{p}-plates)"></polygon>')
        o.append(f'<polygon points="{ob.pts([(x1, y0, z + 44), (x1, yc + 3, z + 44), (x1, yc + 3, z + 84), (x1, y0, z + 84)])}" fill="#1d1f22"></polygon>')
    X, Y = ob.p(xc, yc - 4, z + 64)
    o.append(f'<ellipse cx="{f(X)}" cy="{f(Y)}" rx="{f(ob.s*9)}" ry="{f(ob.s*14)}" fill="#ff8a2a" opacity=".3" filter="url(#{p}-glow)"></ellipse>')
    o.append(ob.disc(xc, yc, z + 40, 17, fill="#d9d3c3", opacity=".3"))
    o.append(ob.disc(xc, yc, z + 88, 17, fill="#d9d3c3", opacity=".3"))
    dome = [(94, 19)] + [(a, b) for a, b in P5AR4 if a > 94]
    o.append(ob.rev(xc, yc, z, dome, fill=f"url(#{p}-getter)", opacity=".8"))
    o.append(ob.rev(xc, yc, z, P5AR4, fill=f"url(#{p}-glass)", stroke="#ffffff", stroke_opacity=".38", stroke_width=".8"))
    A = ob.sil(xc, yc, z + 32, 17, -1); B = ob.sil(xc, yc, z + 94, 17, -1)
    o.append(f'<line x1="{f(A[0]+3)}" y1="{f(A[1])}" x2="{f(B[0]+3)}" y2="{f(B[1])}" stroke="#ffffff" stroke-opacity=".36" stroke-width="1.5" stroke-linecap="round"></line>')
    return "\n".join(o)


def meter_front(cx, cy, r=18, label=None, needle=.6, lw=.45):
    """a meter drawn in a front-plane group (local u right, t down)"""
    s = [f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#0a0a0b" stroke="#4a4b4e" stroke-width=".5"></circle><circle cx="{cx}" cy="{cy}" r="{f(r*.81)}" fill="#ece8de"></circle>']
    s.append(f'<path d="M{f(cx-11.1)} {f(cy+1.8)} A11.3 11.3 0 0 1 {f(cx+11.1)} {f(cy+1.8)}" fill="none" stroke="#2b2b2b" stroke-width="{lw}"></path>')
    for k in range(7):
        a0 = math.radians(-80 + k * 160 / 6)
        s.append(f'<line x1="{f(cx+11.3*math.sin(a0))}" y1="{f(cy+3.6-11.3*math.cos(a0))}" x2="{f(cx+12.7*math.sin(a0))}" y2="{f(cy+3.6-12.7*math.cos(a0))}" stroke="#2b2b2b" stroke-width=".4"></line>')
    a0 = math.radians(-80 + needle * 160)
    s.append(f'<line x1="{cx}" y1="{cy+6}" x2="{f(cx+10.8*math.sin(a0))}" y2="{f(cy+6-10.8*math.cos(a0))}" stroke="#a8322a" stroke-width=".5"></line><circle cx="{cx}" cy="{f(cy+6.3)}" r=".9" fill="#1b1b1b"></circle>')
    s.append(f'<text x="{cx}" y="{f(cy+10)}" font-family="Jost, sans-serif" font-size="2.3" text-anchor="middle" fill="#333333">mA</text>')
    return "".join(s)


def render():
    ob = Ob(X0=40, Y0=704, s=1.75, D=D)
    o = [defs(P)]
    cx, cy = ob.p(W / 2, D / 2, 90)
    o.append(f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="480" ry="360" fill="url(#{P}-back)"></ellipse>')
    X, Y = ob.p(W / 2, D / 2, 0)
    o.append(f'<ellipse cx="{f(X)}" cy="{f(Y+6)}" rx="380" ry="84" fill="#000000" opacity=".55" filter="url(#{P}-blur)"></ellipse>')
    for (fx, fy) in [(30, 260), (290, 260), (30, 30), (290, 30)]:
        o.append(foot(ob, P, fx, fy))
    # body: rear (tall) block, then front (low) block
    o.append(ob.box(12, 308, YSTEP, 278, 10, ZHI - 10, f"url(#{P}-plinth)", "#121315", "#000", tex=f"{P}-crinkle", texop=".25", faces="fr"))
    o.append(ob.box(12, 308, 12, YSTEP, 10, ZLO - 10, f"url(#{P}-plinth)", "#121315", "#000", tex=f"{P}-crinkle", texop=".25", faces="fr"))
    # plinth front controls (local u = x, t below z 70)
    fc = [f'<g transform="{ob.m_front(12, ZLO-10)}">']
    fc.append(f'<circle cx="122" cy="31" r="5.6" fill="url(#{P}-alu)"></circle><circle cx="122" cy="31" r="4" fill="url(#{P}-jewel)"></circle><ellipse cx="120.9" cy="29.8" rx="1.1" ry=".8" fill="#ffffff" opacity=".8"></ellipse>')
    fc.append(f'<circle cx="160" cy="31" r="7.5" fill="url(#{P}-alu)"></circle><circle cx="160" cy="31" r="5.2" fill="#2a2b2e"></circle><circle cx="160" cy="31" r="3.3" fill="#050505"></circle>')
    fc.append(f'<rect x="192.5" y="22" width="11" height="18" rx="1.2" fill="#121315" stroke="#3b3c3f" stroke-width=".3"></rect><circle cx="198" cy="31" r="2.6" fill="url(#{P}-alu)"></circle>')
    for dx, dy in ((-3.7, -7.2), (3.7, -7.2), (-3.7, 7.2), (3.7, 7.2)):
        fc.append(f'<circle cx="{f(198+dx)}" cy="{f(31+dy)}" r=".8" fill="url(#{P}-brass)"></circle>')
    fc.append('<g font-family="Jost, sans-serif" font-size="3.9" letter-spacing="1.1" text-anchor="middle" fill="#e6e3dc"><text x="122" y="48">STATUS</text><text x="160" y="48">PHONES</text><text x="198" y="48">LOAD</text></g>')
    fc.append('<g font-family="Jost, sans-serif" font-size="2.8" text-anchor="middle" fill="#a29f97"><text x="198" y="19.5">300 Ω</text><text x="198" y="44">32 Ω</text></g>')
    fc.append('</g>')
    o.append("".join(fc))
    # lower plate
    o.append(f'<g transform="{ob.m_right(W, ZLO)}"><rect x="0" y="0" width="{YSTEP}" height="10" fill="#9b9a95"></rect><rect x="0" y="0" width="{YSTEP}" height="10" fill="#ffffff" filter="url(#{P}-stone)"></rect></g>')
    o.append(f'<g transform="{ob.m_front(0, ZLO)}"><rect x="0" y="0" width="{W}" height="10" fill="#afaea9"></rect><rect x="0" y="0" width="{W}" height="10" fill="#ffffff" filter="url(#{P}-stone)"></rect><line x1="0" y1=".2" x2="{W}" y2=".2" stroke="#ecebe6" stroke-width=".5"></line></g>')
    # top of the lower plate: draw in a top group whose local w runs from the plate's rear (y = YSTEP)
    obl = Ob(ob.X0, ob.Y0, ob.s, D=YSTEP)
    t = [f'<g transform="{obl.m_top(ZLO)}">',
         f'<rect x="0" y="0" width="{W}" height="{YSTEP}" fill="#c3c2bd"></rect>',
         f'<rect x="0" y="0" width="{W}" height="{YSTEP}" fill="#ffffff" filter="url(#{P}-stone)"></rect>',
         f'<rect x="0" y="0" width="{W}" height="9" fill="#000000" opacity=".28" filter="url(#{P}-soft)"></rect>']
    tw = YSTEP - TUBE_Y
    for kind, x in TUBES:
        if kind == "45":
            t.append(f'<circle cx="{x}" cy="{tw}" r="26" fill="#000000" opacity=".22" filter="url(#{P}-soft)"></circle><circle cx="{x}" cy="{tw}" r="22" fill="url(#{P}-brass)"></circle><circle cx="{x}" cy="{tw}" r="19.6" fill="#2a2b2e"></circle>')
        else:
            t.append(f'<circle cx="{x}" cy="{tw}" r="20" fill="#000000" opacity=".22" filter="url(#{P}-soft)"></circle><circle cx="{x}" cy="{tw}" r="18" fill="url(#{P}-alu)"></circle><circle cx="{x}" cy="{tw}" r="15.8" fill="#2a2b2e"></circle>')
    for sx in (153, 158.25, 163.5):
        t.append(f'<rect x="{sx}" y="{tw-14}" width="3.5" height="28" rx="1.75" fill="#5f5e5a" stroke="#dcdbd6" stroke-width=".3"></rect>')
    t.append(f'<text x="160" y="{YSTEP-8}" font-family="Jost, sans-serif" font-size="3.4" letter-spacing=".9" text-anchor="middle" fill="#8a8984">45 · C3g · INTERSTAGE · SINGLE ENDED</text>')
    t.append('</g>')
    o.append("".join(t))
    # the step face (riser) with the meter panel
    r = [f'<g transform="{ob.m_front(YSTEP-.3, 128)}">',
         f'<rect x="112" y="0" width="96" height="44" rx="4" fill="#121315" stroke="#3a3b3e" stroke-width=".4"></rect>',
         f'<rect x="116" y="0" width="88" height="2.6" fill="#3e3f43"></rect>']
    for mx in METERS:
        r.append(meter_front(mx, 19))
    r.append(f'<g font-family="Jost, sans-serif" font-size="3.1" letter-spacing=".45" text-anchor="middle" fill="#f1efe9"><text x="{METERS[0]}" y="41.5">CURRENT L</text><text x="{METERS[1]}" y="41.5">CURRENT R</text></g>')
    r.append('</g>')
    o.append("".join(r))
    # upper plate
    o.append(f'<g transform="{ob.m_right(W, ZHI)}"><rect x="{YSTEP-6}" y="0" width="{D-YSTEP+6}" height="10" fill="#9b9a95"></rect><rect x="{YSTEP-6}" y="0" width="{D-YSTEP+6}" height="10" fill="#ffffff" filter="url(#{P}-stone)"></rect></g>')
    o.append(f'<g transform="{ob.m_front(YSTEP-6, ZHI)}"><rect x="0" y="0" width="{W}" height="10" fill="#afaea9"></rect><rect x="0" y="0" width="{W}" height="10" fill="#ffffff" filter="url(#{P}-stone)"></rect><line x1="0" y1=".2" x2="{W}" y2=".2" stroke="#ecebe6" stroke-width=".5"></line></g>')
    u = [f'<g transform="{ob.m_top(ZHI)}">',
         f'<rect x="0" y="0" width="{W}" height="{D-YSTEP+6}" fill="#c3c2bd"></rect>',
         f'<rect x="0" y="0" width="{W}" height="{D-YSTEP+6}" fill="#ffffff" filter="url(#{P}-stone)"></rect>']
    for x0, x1 in OPT:
        u.append(f'<rect x="{x0-2}" y="{D-OPT_Y[1]-1}" width="{x1-x0+4}" height="{OPT_Y[1]-OPT_Y[0]+6}" fill="#000000" opacity=".3" filter="url(#{P}-soft)"></rect>')
    rx, ry = RECT
    rw = D - ry
    u.append(f'<circle cx="{rx}" cy="{rw}" r="24" fill="#000000" opacity=".22" filter="url(#{P}-soft)"></circle><circle cx="{rx}" cy="{rw}" r="21" fill="url(#{P}-brass)"></circle><circle cx="{rx}" cy="{rw}" r="18.6" fill="#2a2b2e"></circle>')
    for sx in (110, 116, 122, 194.5, 200.5, 206.5):
        u.append(f'<rect x="{sx}" y="{rw-22}" width="3.5" height="44" rx="1.75" fill="#5f5e5a" stroke="#dcdbd6" stroke-width=".3"></rect>')
    u.append('</g>')
    o.append("".join(u))
    for x0, x1 in OPT:
        o.append(cover(ob, P, x0, x1, OPT_Y[0], OPT_Y[1], ZHI, ZHI + OPT_H))
    o.append(tube5ar4(ob, P, rx, ry, ZHI))
    for kind, x in TUBES:
        o.append(tube45(ob, P, x, TUBE_Y, ZLO) if kind == "45" else c3g(ob, P, x, TUBE_Y, ZLO))
    b = ob.p(198, 12, 39); tip = ob.p(198, 1, 42)
    o.append(f'<line x1="{f(b[0])}" y1="{f(b[1])}" x2="{f(tip[0])}" y2="{f(tip[1])}" stroke="#0e0e0f" stroke-width="3.4" stroke-linecap="round"></line>')
    return "\n".join(o)


def step_inset():
    k = 1.9
    g = ['<svg width="360" height="108" viewBox="0 0 360 108" role="img" aria-label="The step face and the front, about twice size: on the black step panel a current meter for each 45; below it on the body front the status light, the phones jack and the LOAD toggle for 32 or 300 ohm phones">',
         f'<g transform="translate(10 4) scale({k})">',
         '<rect x="0" y="0" width="96" height="44" rx="4" fill="#121315" stroke="#3a3b3e" stroke-width=".4"></rect>']
    for mx in METERS:
        g.append(meter_front(mx - 112, 19))
    g.append(f'<g font-family="Jost, sans-serif" font-size="3.1" letter-spacing=".45" text-anchor="middle" fill="#f1efe9"><text x="{METERS[0]-112}" y="41.5">CURRENT L</text><text x="{METERS[1]-112}" y="41.5">CURRENT R</text></g>')
    g.append('<text x="48" y="-1.2" font-family="IBM Plex Mono, monospace" font-size="2.4" text-anchor="middle" fill="#8c8a84"></text>')
    ox = 104
    g.append(f'<rect x="{ox}" y="0" width="78" height="44" rx="2" fill="#232427" stroke="#3a3b3e" stroke-width=".4"></rect>')
    g.append(f'<circle cx="{ox+14}" cy="20" r="5.6" fill="#cfd3d6"></circle><circle cx="{ox+14}" cy="20" r="4" fill="#3fc683"></circle><circle cx="{ox+12.9}" cy="18.9" r=".9" fill="#ffffff" opacity=".8"></circle>')
    g.append(f'<circle cx="{ox+39}" cy="20" r="7.5" fill="#cfd3d6"></circle><circle cx="{ox+39}" cy="20" r="5.2" fill="#2a2b2e"></circle><circle cx="{ox+39}" cy="20" r="3.3" fill="#050505"></circle>')
    g.append(f'<rect x="{ox+59.5}" y="11" width="11" height="18" rx="1.2" fill="#121315" stroke="#3b3c3f" stroke-width=".3"></rect>')
    for dx, dy in ((-3.7, -7.2), (3.7, -7.2), (-3.7, 7.2), (3.7, 7.2)):
        g.append(f'<circle cx="{f(ox+65+dx)}" cy="{f(20+dy)}" r=".9" fill="#c49d5c"></circle>')
    g.append(f'<rect x="{ox+63.6}" y="13" width="2.8" height="7.5" rx="1.4" fill="#0e0e0f" stroke="#55565a" stroke-width=".3"></rect>')
    g.append(f'<g font-family="Jost, sans-serif" font-size="3.1" letter-spacing=".45" text-anchor="middle" fill="#f1efe9"><text x="{ox+14}" y="38">STATUS</text><text x="{ox+39}" y="38">PHONES</text><text x="{ox+65}" y="38">LOAD</text></g>')
    g.append(f'<g font-family="Jost, sans-serif" font-size="2.6" text-anchor="middle" fill="#a29f97"><text x="{ox+65}" y="8.5">300 Ω</text><text x="{ox+65}" y="32.6">32 Ω</text></g>')
    g.append(f'<g font-family="IBM Plex Mono, monospace" font-size="2.6" text-anchor="middle" fill="#8c8a84"><text x="48" y="51.5">step face</text><text x="{ox+39}" y="51.5">body front</text></g>')
    g.append('</g></svg>')
    return "\n".join(g)


def page_hero():
    svg = ('<svg width="860" height="820" viewBox="0 0 860 820" role="img" aria-label="Direction 4, Terrace: one graphite body that steps up at the back, with two stone decks. On the low front deck stand the two C3g cans and the two 45 tubes in one row; on the raised rear deck stand the two crinkle-black output transformer covers with the 5AR4 rectifier between them. The black step face between the decks carries a current meter for each 45, facing the listener. The body front holds the status light, the phones jack and a LOAD toggle; brass feet." style="position: absolute; left: 0; top: 0">\n'
           + render() + "\n</svg>")
    panel = f"""<div style="position: absolute; left: 872px; top: 40px; width: 360px; display: flex; flex-direction: column; gap: 18px">
<div style="display: flex; flex-direction: column; gap: 10px">
<div style="font-family: 'IBM Plex Mono', monospace; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">Direction 4 · new</div>
<h1 style="margin: 0; font-size: 50px; line-height: 1; font-weight: 500; letter-spacing: 0.01em; color: #ece9e2">Terrace</h1>
<p style="margin: 0; font-size: 16px; line-height: 1.5; color: #cfccc4">One box on two levels. The glass stands low at the front; the iron stands on the raised deck behind it; the meters face you from the step in between. Everything is in this one box, so there is no power box and no cable.</p>
</div>
<div style="display: flex; flex-direction: column; gap: 8px">
<div style="font-family: 'IBM Plex Mono', monospace; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">Step and front · 1.9 : 1</div>
{step_inset()}
</div>
{spec_grid([("Footprint", "320 × 290 mm"), ("Height", "254 to the 5AR4 · 224 covers"), ("Low deck", "10 mm stone, top at 80"), ("High deck", "10 mm stone, top at 142"), ("Body", "graphite, steps up 62 mm"), ("Low deck holds", "2 × 45 · 2 × C3g"), ("High deck holds", "2 × LL2765 · 5AR4"), ("Inside", "toroidal PT in a can, 2 chokes, 2 × LL1692A"), ("Meters", "2 × Ø 36 on the step"), ("Front", "status · phones · LOAD 32/300 Ω")], col=120)}
{swatches([("Stone", "#c3c2bd", False, False), ("Graphite", "#232427", False, True), ("Crinkle", "#1c1d1f", False, True), ("Brass", "#c49d5c", True, False), ("C3g can", "#c9cdd0", True, False), ("Status", "#3fc683", True, False)])}
</div>"""
    body = f'<div style="width: 1280px; height: 820px; position: relative; overflow: hidden; background: #17181b; color: #ece9e2; font-family: Jost, \'Futura\', \'Century Gothic\', sans-serif">\n{svg}\n{panel}\n</div>'
    return page("D4 · Terrace", body)


if __name__ == "__main__":
    open("/home/claude/canvas/project/D4-Terrace.dc.html", "w").write(page_hero())
    print("written")
