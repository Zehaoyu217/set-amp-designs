from common import *

P = "psu"
W, D = 280.0, 200.0
ZB0, ZB1, ZT = 10, 110, 120          # body bottom, body top, lid top
PT = (68, 68, 62.5)                  # HT toroid can: centre x, y(from front), r
FT = (176, 70, 40)                   # filament toroid
CHK = [(222, 8), (222, 95)]          # chokes, 51 wide x 83 deep: x0, y0
CAPS = [(140, 114), (179, 114)]      # 100 uF, 35 x 41.5
C10 = (146, 160)                     # 10 uF 31.5 x 15
TUBE = (40, 138, 169)                # 5AR4 lying: socket x0, glass end x, centre y
IEC = (8, 36)                        # x range on the rear wall
UMB = (183, 217)
JEWEL_X, TOG_X = 128, 152
SLOT_X = [34 + i * 7.5 for i in range(29)]     # 3.5 wide slots along the rear of the lid
SLOT_Y = (158, 190)


def glow_col(x):
    k = math.exp(-((x - 98) / 34) ** 2)
    a = (0x5f, 0x5e, 0x5a); b = (0xff, 0x9a, 0x3a)
    return "#" + "".join(f"{int(a[i] + (b[i] - a[i]) * k):02x}" for i in range(3))


def render():
    ob = Ob(X0=64, Y0=606, s=2.05, D=D)
    o = [defs(P)]
    cx, cy = ob.p(W / 2, D / 2, 60)
    o.append(f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="470" ry="330" fill="url(#{P}-back)"></ellipse>')
    X, Y = ob.p(W / 2, D / 2, 0)
    o.append(f'<ellipse cx="{f(X)}" cy="{f(Y+6)}" rx="370" ry="74" fill="#000000" opacity=".55" filter="url(#{P}-blur)"></ellipse>')
    for (fx, fy) in [(28, 172), (252, 172), (28, 28), (252, 28)]:
        o.append(foot(ob, P, fx, fy))
    o.append(ob.box(0, W, 0, D, ZB0, ZB1, f"url(#{P}-plinth)", "#121315", "#000", tex=f"{P}-crinkle", texop=".25", faces="fr"))
    # front inset: status + power
    g = [f'<g transform="{ob.m_front(0, ZB1)}">',
         '<rect x="104" y="30" width="72" height="42" rx="5" fill="#0d0e0f" stroke="#3a3b3e" stroke-width=".4"></rect>',
         '<rect x="108" y="30" width="64" height="2.4" fill="#3e3f43"></rect>',
         f'<circle cx="{JEWEL_X}" cy="48" r="5.6" fill="url(#{P}-alu)"></circle><circle cx="{JEWEL_X}" cy="48" r="4" fill="url(#{P}-jewel)"></circle><ellipse cx="{JEWEL_X-1.2}" cy="46.8" rx="1.2" ry=".9" fill="#ffffff" opacity=".8"></ellipse>',
         f'<rect x="{TOG_X-5.5}" y="39" width="11" height="18" rx="1.2" fill="#1c1d1f" stroke="#3b3c3f" stroke-width=".3"></rect><circle cx="{TOG_X}" cy="48" r="2.6" fill="url(#{P}-alu)"></circle>']
    for dx, dy in ((-3.7, -7.2), (3.7, -7.2), (-3.7, 7.2), (3.7, 7.2)):
        g.append(f'<circle cx="{f(TOG_X+dx)}" cy="{f(48+dy)}" r=".8" fill="url(#{P}-brass)"></circle>')
    g.append(f'<g font-family="Jost, sans-serif" font-size="3.1" letter-spacing=".45" text-anchor="middle" fill="#f1efe9"><text x="{JEWEL_X}" y="67">STATUS</text><text x="{TOG_X}" y="67">POWER</text></g>')
    g.append('<text x="140" y="90" font-family="Jost, sans-serif" font-size="3.4" letter-spacing="1.2" text-anchor="middle" fill="#8c8a84">POWER · 45 · C3g</text></g>')
    o.append("".join(g))
    # stone lid, flush with the body
    o.append(f'<g transform="{ob.m_right(W, ZT)}"><rect x="0" y="0" width="{D}" height="10" fill="#9b9a95"></rect><rect x="0" y="0" width="{D}" height="10" fill="#ffffff" filter="url(#{P}-stone)"></rect></g>')
    o.append(f'<g transform="{ob.m_front(0, ZT)}"><rect x="0" y="0" width="{W}" height="10" fill="#afaea9"></rect><rect x="0" y="0" width="{W}" height="10" fill="#ffffff" filter="url(#{P}-stone)"></rect><line x1="0" y1=".2" x2="{W}" y2=".2" stroke="#ecebe6" stroke-width=".5"></line></g>')
    t = [f'<g transform="{ob.m_top(ZT)}">',
         f'<rect x="0" y="0" width="{W}" height="{D}" fill="#c3c2bd"></rect>',
         f'<rect x="0" y="0" width="{W}" height="{D}" fill="#ffffff" filter="url(#{P}-stone)"></rect>']
    w0 = D - SLOT_Y[1]
    for sx in SLOT_X:
        t.append(f'<rect x="{f(sx)}" y="{w0}" width="3.5" height="{SLOT_Y[1]-SLOT_Y[0]}" rx="1.75" fill="{glow_col(sx)}" stroke="#dcdbd6" stroke-width=".3"></rect>')
    t.append('</g>')
    o.append("".join(t))
    X, Y = ob.p(98, 174, ZT)
    o.append(f'<ellipse cx="{f(X)}" cy="{f(Y)}" rx="92" ry="16" fill="#ff8a2a" opacity=".22" filter="url(#{P}-glow)"></ellipse>')
    b = ob.p(TOG_X, 0, ZB1 - 48); tip = ob.p(TOG_X, -11, ZB1 - 45)
    o.append(f'<line x1="{f(b[0])}" y1="{f(b[1])}" x2="{f(tip[0])}" y2="{f(tip[1])}" stroke="#0e0e0f" stroke-width="3.6" stroke-linecap="round"></line>')
    o.append(f'<line x1="{f(b[0])}" y1="{f(b[1]-1)}" x2="{f(tip[0])}" y2="{f(tip[1]-1)}" stroke="#55565a" stroke-width=".9" stroke-linecap="round"></line>')
    return "\n".join(o)


def rear_panel(k, ox, oy, labels=True, sw=.6):
    """rear elevation seen from behind (x mirrored); returns svg group, local mm, y down from the lid top"""
    mx = lambda x: W - x
    g = [f'<g transform="translate({ox} {oy}) scale({k})">',
         f'<rect x="0" y="0" width="{W}" height="10" fill="#c3c2bd" fill-opacity=".32" stroke="#c3c2bd" stroke-width="{sw}"></rect>',
         f'<rect x="0" y="10" width="{W}" height="100" fill="#232427" stroke="#8c8a84" stroke-width="{sw}"></rect>']
    for fx in (28, 252):
        g.append(f'<rect x="{fx-10}" y="110" width="20" height="10" fill="#c49d5c" fill-opacity=".6" stroke="#c49d5c" stroke-width=".5"></rect>')
    ix = mx((IEC[0] + IEC[1]) / 2)
    g.append(f'<rect x="{ix-15}" y="34" width="30" height="52" rx="2" fill="#0e0f10" stroke="#b9b6ae" stroke-width="{sw}"></rect>')
    g.append(f'<rect x="{ix-10}" y="40" width="20" height="24" rx="2" fill="#1c1d1f" stroke="#8c8a84" stroke-width=".5"></rect><rect x="{ix-9}" y="69" width="18" height="11" rx="1" fill="#2a0d0d" stroke="#8c8a84" stroke-width=".5"></rect>')
    ux = mx((UMB[0] + UMB[1]) / 2)
    g.append(f'<rect x="{ux-17.25}" y="42.75" width="34.5" height="34.5" rx="2" fill="#8c9196" fill-opacity=".35" stroke="#b9b6ae" stroke-width="{sw}"></rect><circle cx="{ux}" cy="60" r="14" fill="#101113" stroke="#b9b6ae" stroke-width="{sw}"></circle>')
    for i in range(10):
        a = 2 * math.pi * i / 10
        g.append(f'<circle cx="{f(ux+9*math.cos(a))}" cy="{f(60+9*math.sin(a))}" r="1.1" fill="#c49d5c"></circle>')
    for a in (0, 1, 2, 3):
        g.append(f'<circle cx="{f(ux+3.6*math.cos(a*1.571+.78))}" cy="{f(60+3.6*math.sin(a*1.571+.78))}" r="1.1" fill="#c49d5c"></circle>')
    g.append(f'<circle cx="140" cy="60" r="4" fill="none" stroke="#c49d5c" stroke-width="{sw}"></circle><circle cx="140" cy="60" r="1.6" fill="#c49d5c"></circle>')
    if labels:
        g.append(f'<g font-family="Jost, sans-serif" font-size="4.2" letter-spacing=".6" text-anchor="middle" fill="#e6e3dc"><text x="{ix}" y="97">MAINS · FUSE</text><text x="{ux}" y="97">TO AMP</text><text x="140" y="75">EARTH</text></g>')
    g.append('</g>')
    return "".join(g)


def page_hero():
    svg = ('<svg width="860" height="820" viewBox="0 0 860 820" role="img" aria-label="Compact power box for Plinth 45: a plain closed box, graphite crinkle body with a flush stone lid and brass feet, 280 by 200 by 120 millimetres. A row of milled slots runs along the rear of the lid; the 5AR4 rectifier lies under the left part of the row and glows through it. A small black inset on the front holds the status light and the power toggle." style="position: absolute; left: 0; top: 0">\n'
           + render() + "\n</svg>")
    rear = ('<svg width="360" height="160" viewBox="0 0 360 160" role="img" aria-label="Rear of the power box: the 14-pin connector for the cable to the amplifier, an earth post, and the mains inlet with its fuse">'
            + rear_panel(1.24, 6, 6) + '</svg>')
    panel = f"""<div style="position: absolute; left: 872px; top: 52px; width: 360px; display: flex; flex-direction: column; gap: 18px">
<div style="display: flex; flex-direction: column; gap: 10px">
<div style="font-family: 'IBM Plex Mono', monospace; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">For Plinth 45 · power supply</div>
<h1 style="margin: 0; font-size: 50px; line-height: 1; font-weight: 500; letter-spacing: 0.01em; color: #ece9e2">Power box</h1>
<p style="margin: 0; font-size: 16px; line-height: 1.5; color: #cfccc4">A plain closed box in the same materials: graphite body, flush stone lid. Everything is inside, the 5AR4 too. It lies under the slots and glows through them.</p>
</div>
<div style="display: flex; flex-direction: column; gap: 8px">
<div style="font-family: 'IBM Plex Mono', monospace; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">Rear · 1.24 : 1</div>
{rear}
</div>
{spec_grid([("Size", "280 × 200 × 120 mm"), ("Body", "graphite crinkle, 3 mm"), ("Lid", "10 mm stone, flush, slotted"), ("B+", "5AR4, C-L-C-L-C, 310 V 90 mA"), ("45 filaments", "2 × raw DC ≈ 7 V 1.5 A"), ("C3g heaters", "6.3 V DC, regulated"), ("Front", "status · power"), ("Rear", "mains · earth · to amp")], col=120)}
{swatches([("Stone", "#c3c2bd", False, False), ("Graphite", "#232427", False, True), ("Black inset", "#121315", False, True), ("Brass", "#c49d5c", True, False), ("Status", "#3fc683", True, False)])}
</div>"""
    body = f'<div style="width: 1280px; height: 820px; position: relative; overflow: hidden; background: #17181b; color: #ece9e2; font-family: Jost, \'Futura\', \'Century Gothic\', sans-serif">\n{svg}\n{panel}\n</div>'
    return page("Power box · compact", body)


# ------------------------------------------------------------------ drawings
K = 1.35
SW = .74
TOP_O = (70, 96)
INS_O = (512, 96)


def wv(y):
    return D - y


def callouts(o, origin, calls):
    o.append('<g font-family="\'IBM Plex Mono\', monospace" font-size="9" font-weight="500" text-anchor="middle">')
    for n, x, y in calls:
        cx, cy = origin[0] + K * x, origin[1] + K * wv(y)
        o.append(f'<circle cx="{f(cx)}" cy="{f(cy)}" r="7" fill="#17181b" stroke="#c49d5c" stroke-width="1"></circle><text x="{f(cx)}" y="{f(cy+3.2)}" fill="#ece9e2">{n}</text>')
    o.append('</g>')


def top_view():
    o = [f'<g transform="translate({TOP_O[0]} {TOP_O[1]}) scale({K})">']
    o.append(f'<rect x="0" y="0" width="{W}" height="{D}" rx="2" fill="#c3c2bd" fill-opacity=".14" stroke="#c3c2bd" stroke-width="{SW}"></rect>')
    for (fx, fy) in [(28, 28), (252, 28), (28, 172), (252, 172)]:
        o.append(f'<circle cx="{fx}" cy="{fy}" r="10" fill="none" stroke="#c49d5c" stroke-width=".67" stroke-dasharray="1.4 1"></circle>')
    for sx in SLOT_X:
        o.append(f'<rect x="{f(sx)}" y="{wv(SLOT_Y[1])}" width="3.5" height="{SLOT_Y[1]-SLOT_Y[0]}" rx="1.75" fill="#0b0b0c" stroke="#8c8a84" stroke-width=".5"></rect>')
    tx0, tx1, ty = TUBE
    o.append(f'<rect x="{tx0+18}" y="{wv(ty)-19}" width="{tx1-tx0-18}" height="38" rx="14" fill="#d8a46a" fill-opacity=".12" stroke="#d8a46a" stroke-width=".7" stroke-dasharray="2.4 1.4"></rect>')
    o.append(f'<rect x="{W-(IEC[0]+IEC[1])/2-15}" y="-3" width="30" height="3" fill="#8c9196" fill-opacity=".5" stroke="#b9b6ae" stroke-width=".5"></rect>'.replace(f'{W-(IEC[0]+IEC[1])/2-15}', f'{(IEC[0]+IEC[1])/2-15}'))
    o.append(f'<rect x="{(UMB[0]+UMB[1])/2-15}" y="-36" width="30" height="36" fill="#8c9196" fill-opacity=".18" stroke="#b9b6ae" stroke-width=".5" stroke-dasharray="2 1.4"></rect>')
    o.append(f'<rect x="{TOG_X-1.5}" y="{D}" width="3" height="7" fill="#8c9196" fill-opacity=".5" stroke="#b9b6ae" stroke-width=".5"></rect>')
    o.append('</g>')
    X = lambda x: TOP_O[0] + K * x
    Y = lambda w: TOP_O[1] + K * w
    o.append('<g stroke="#8c8a84" stroke-width="1" fill="none">')
    o.append(f'<line x1="{X(0)}" y1="{Y(0)-56}" x2="{X(W)}" y2="{Y(0)-56}"></line><line x1="{X(0)}" y1="{Y(0)-62}" x2="{X(0)}" y2="{Y(0)-50}"></line><line x1="{X(W)}" y1="{Y(0)-62}" x2="{X(W)}" y2="{Y(0)-50}"></line>')
    o.append(f'<line x1="{X(0)-22}" y1="{Y(0)}" x2="{X(0)-22}" y2="{Y(D)}"></line><line x1="{X(0)-28}" y1="{Y(0)}" x2="{X(0)-16}" y2="{Y(0)}"></line><line x1="{X(0)-28}" y1="{Y(D)}" x2="{X(0)-16}" y2="{Y(D)}"></line>')
    xr = X(W) + 14
    cw = [0, 10, 42, 200]
    o.append(f'<line x1="{xr}" y1="{Y(0)}" x2="{xr}" y2="{Y(D)}"></line>')
    for w in cw:
        o.append(f'<line x1="{xr-4}" y1="{f(Y(w))}" x2="{xr+4}" y2="{f(Y(w))}"></line>')
    o.append('</g>')
    o.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="11" fill="#a29f97">')
    o.append(f'<text x="{f(X(W/2)-70)}" y="{Y(0)-61}" text-anchor="middle" font-size="12">280</text>')
    o.append(f'<text x="{X(0)-30}" y="{f(Y(D/2))}" text-anchor="middle" font-size="12" transform="rotate(-90 {X(0)-30} {f(Y(D/2))})">200</text>')
    for a, b in zip(cw, cw[1:]):
        o.append(f'<text x="{xr+6}" y="{f(Y((a+b)/2)+4)}">{b-a}</text>')
    o.append('</g>')
    callouts(o, TOP_O, [(2, 98, 143)])
    return "\n".join(o)


def inside_view():
    it = "#b9b6ae"
    o = [f'<g transform="translate({INS_O[0]} {INS_O[1]}) scale({K})">']
    o.append(f'<rect x="3" y="3" width="{W-6}" height="{D-6}" fill="#1f2023"></rect>')
    o.append(f'<path d="M0 0 H{W} V{D} H0 Z M3 3 V{D-3} H{W-3} V3 Z" fill="#2a2b2f" fill-rule="evenodd" stroke="#8c8a84" stroke-width="{SW}"></path>')
    cx, cy, r = PT
    o.append(f'<circle cx="{cx}" cy="{wv(cy)}" r="{r}" fill="#8c9196" fill-opacity=".2" stroke="{it}" stroke-width="{SW}"></circle><circle cx="{cx}" cy="{wv(cy)}" r="52" fill="none" stroke="{it}" stroke-width=".4" stroke-dasharray="2 1.6"></circle><circle cx="{cx}" cy="{wv(cy)}" r="5" fill="#17181b" stroke="{it}" stroke-width=".6"></circle>')
    cx, cy, r = FT
    o.append(f'<circle cx="{cx}" cy="{wv(cy)}" r="{r}" fill="#c49d5c" fill-opacity=".14" stroke="#c49d5c" stroke-width="{SW}"></circle><circle cx="{cx}" cy="{wv(cy)}" r="14" fill="#17181b" stroke="#c49d5c" stroke-width=".6"></circle>')
    for x0, y0 in CHK:
        o.append(f'<rect x="{x0}" y="{wv(y0+83)}" width="51" height="83" rx="2" fill="#8c9196" fill-opacity=".22" stroke="{it}" stroke-width="{SW}"></rect>')
        o.append(f'<rect x="{x0+6}" y="{wv(y0+83)+14}" width="39" height="55" rx="2" fill="#c49d5c" fill-opacity=".2" stroke="#c49d5c" stroke-width=".5"></rect>')
    # LV shelf above the chokes
    o.append(f'<rect x="220" y="{wv(180)}" width="55" height="174" rx="2" fill="#2a0d0d" fill-opacity=".28" stroke="#e07a5f" stroke-width=".7" stroke-dasharray="3 2"></rect>')
    for x0, y0 in CAPS:
        o.append(f'<rect x="{x0}" y="{wv(y0+41.5)}" width="35" height="41.5" rx="2" fill="#c49d5c" fill-opacity=".18" stroke="#c49d5c" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="{C10[0]}" y="{wv(C10[1]+15)}" width="31.5" height="15" rx="2" fill="#c49d5c" fill-opacity=".18" stroke="#c49d5c" stroke-width="{SW}"></rect>')
    tx0, tx1, ty = TUBE
    o.append(f'<rect x="{tx0}" y="{wv(ty)-22}" width="4" height="44" fill="#8c9196" fill-opacity=".6" stroke="{it}" stroke-width=".5"></rect>')
    o.append(f'<rect x="{tx0+4}" y="{wv(ty)-16}" width="14" height="32" rx="2" fill="#3a2a1d" stroke="#d8a46a" stroke-width=".5"></rect>')
    o.append(f'<rect x="{tx0+18}" y="{wv(ty)-19}" width="{tx1-tx0-18}" height="38" rx="14" fill="#d8a46a" fill-opacity=".16" stroke="#d8a46a" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="{IEC[0]}" y="3" width="{IEC[1]-IEC[0]}" height="29" rx="2" fill="#8c9196" fill-opacity=".22" stroke="{it}" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="{IEC[0]-1}" y="-3" width="{IEC[1]-IEC[0]+2}" height="3" fill="#8c9196" fill-opacity=".5" stroke="{it}" stroke-width=".5"></rect>')
    o.append(f'<rect x="{UMB[0]}" y="3" width="{UMB[1]-UMB[0]}" height="30" rx="2" fill="#8c9196" fill-opacity=".22" stroke="{it}" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="{UMB[0]}" y="-3" width="{UMB[1]-UMB[0]}" height="3" fill="#8c9196" fill-opacity=".5" stroke="{it}" stroke-width=".5"></rect>')
    o.append(f'<rect x="{UMB[0]+2}" y="-36" width="{UMB[1]-UMB[0]-4}" height="33" fill="#8c9196" fill-opacity=".25" stroke="{it}" stroke-width=".5"></rect>')
    o.append(f'<circle cx="{JEWEL_X}" cy="{D-12}" r="5" fill="#3fc683" fill-opacity=".25" stroke="#3fc683" stroke-width=".7"></circle>')
    o.append(f'<rect x="{TOG_X-6.5}" y="{D-24}" width="13" height="21" rx="1" fill="#8c9196" fill-opacity=".15" stroke="{it}" stroke-width=".67"></rect><rect x="{TOG_X-1.5}" y="{D}" width="3" height="7" fill="#8c9196" fill-opacity=".5" stroke="{it}" stroke-width=".5"></rect>')
    o.append('<g stroke="#3fc683" stroke-width=".7">'
             f'<line x1="130.5" y1="{wv(68)}" x2="136" y2="{wv(68)}"></line>'
             f'<line x1="216" y1="{wv(70)}" x2="222" y2="{wv(70)}"></line>'
             f'<line x1="68" y1="{wv(150)}" x2="68" y2="{wv(130.5)}"></line><line x1="66" y1="{wv(150)}" x2="70" y2="{wv(150)}"></line><line x1="66" y1="{wv(130.5)}" x2="70" y2="{wv(130.5)}"></line></g>')
    o.append('</g>')
    X = lambda x: INS_O[0] + K * x
    Y = lambda y: INS_O[1] + K * wv(y)
    o.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="11" fill="#3fc683">'
             f'<text x="{f(X(133))}" y="{f(Y(74))}" text-anchor="middle">5</text><text x="{f(X(219))}" y="{f(Y(76))}" text-anchor="middle">6</text><text x="{f(X(72))}" y="{f(Y(137))}">19</text></g>')
    callouts(o, INS_O, [(1, 68, 68), (2, 98, 169), (3, 176, 70), (4, 247.5, 28), (4, 247.5, 160), (5, 247.5, 94), (6, 157.5, 135), (6, 196.5, 135), (6, 161.75, 167.5),
                        (7, 22, 183), (8, 140, 26), (9, 200, 182)])
    return "\n".join(o)


def front_view(ox, base):
    o = [f'<line x1="{ox-15}" y1="{base}" x2="{f(ox+K*W+20)}" y2="{base}" stroke="#6f6d68" stroke-width="1"></line>']
    o.append(f'<g transform="translate({ox} {f(base-K*ZT)}) scale({K})">')
    o.append(f'<rect x="0" y="0" width="{W}" height="10" fill="#c3c2bd" fill-opacity=".32" stroke="#c3c2bd" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="0" y="10" width="{W}" height="100" fill="#232427" stroke="#8c8a84" stroke-width="{SW}"></rect>')
    for fx in (28, 252):
        o.append(f'<rect x="{fx-10}" y="110" width="20" height="10" fill="#c49d5c" fill-opacity=".6" stroke="#c49d5c" stroke-width=".5"></rect>')
    o.append('<rect x="104" y="40" width="72" height="42" rx="4" fill="#0d0e0f" stroke="#8c8a84" stroke-width=".5"></rect>')
    o.append(f'<circle cx="{JEWEL_X}" cy="58" r="5.6" fill="#c49d5c" fill-opacity=".55"></circle><circle cx="{JEWEL_X}" cy="58" r="4" fill="#3fc683"></circle>')
    o.append(f'<rect x="{TOG_X-5.5}" y="49" width="11" height="18" rx="1" fill="#1c1d1f" stroke="#8c8a84" stroke-width=".5"></rect><line x1="{TOG_X}" y1="58" x2="{TOG_X}" y2="50" stroke="#c9cdd0" stroke-width="1.6" stroke-linecap="round"></line>')
    o.append(f'<g font-family="Jost, sans-serif" font-size="3.6" letter-spacing=".45" text-anchor="middle" fill="#e6e3dc"><text x="{JEWEL_X}" y="77.5">STATUS</text><text x="{TOG_X}" y="77.5">POWER</text></g>')
    o.append('</g>')
    Zs = lambda z: base - K * z
    xd = ox - 14
    o.append('<g stroke="#8c8a84" stroke-width="1" fill="none">')
    o.append(f'<line x1="{xd}" y1="{Zs(0)}" x2="{xd}" y2="{Zs(120)}"></line>')
    for z in (0, 10, 110, 120):
        o.append(f'<line x1="{xd-4}" y1="{f(Zs(z))}" x2="{xd+4}" y2="{f(Zs(z))}"></line>')
    xo = ox - 40
    o.append(f'<line x1="{xo}" y1="{Zs(0)}" x2="{xo}" y2="{Zs(120)}"></line><line x1="{xo-6}" y1="{Zs(0)}" x2="{xo+6}" y2="{Zs(0)}"></line><line x1="{xo-6}" y1="{Zs(120)}" x2="{xo+6}" y2="{Zs(120)}"></line></g>')
    o.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="10" fill="#a29f97" text-anchor="end"><text x="{xd-6}" y="{f(Zs(5)+3.5)}">10</text><text x="{xd-6}" y="{f(Zs(60)+3.5)}">100</text><text x="{xd-6}" y="{f(Zs(115)+3.5)}">10</text></g>')
    o.append(f'<text x="{xo-8}" y="{f(Zs(60))}" font-family="\'IBM Plex Mono\', monospace" font-size="12" fill="#a29f97" text-anchor="middle" transform="rotate(-90 {xo-8} {f(Zs(60))})">120</text>')
    return "\n".join(o)


def section_view(ox, base):
    """cut through the box seen from the right: what stands how tall inside"""
    o = [f'<line x1="{ox-15}" y1="{base}" x2="{f(ox+K*D+80)}" y2="{base}" stroke="#6f6d68" stroke-width="1"></line>']
    o.append(f'<g transform="translate({ox} {base}) scale({K} {-K})">')
    for fy in (28, 172):
        o.append(f'<rect x="{fy-10}" y="0" width="20" height="10" fill="#c49d5c" fill-opacity=".6" stroke="#c49d5c" stroke-width=".5"></rect>')
    o.append(f'<path d="M0 10 H{D} V110 H0 Z M3 13 V110 H{D-3} V13 Z" fill="#2a2b2f" fill-rule="evenodd" stroke="#8c8a84" stroke-width="{SW}"></path>')
    o.append(f'<rect x="0" y="110" width="{D}" height="10" fill="#c3c2bd" fill-opacity=".32" stroke="#c3c2bd" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="{PT[1]-PT[2]}" y="13" width="{2*PT[2]}" height="65" rx="3" fill="#8c9196" fill-opacity=".2" stroke="#b9b6ae" stroke-width="{SW}"></rect>')
    o.append(f'<circle cx="{TUBE[2]}" cy="84" r="19" fill="#d8a46a" fill-opacity=".16" stroke="#d8a46a" stroke-width="{SW}"></circle>')
    o.append(f'<rect x="8" y="13" width="83" height="51" fill="none" stroke="#b9b6ae" stroke-width=".7" stroke-dasharray="2.4 1.4"></rect><rect x="95" y="13" width="83" height="51" fill="none" stroke="#b9b6ae" stroke-width=".7" stroke-dasharray="2.4 1.4"></rect>')
    o.append(f'<rect x="6" y="68" width="174" height="2" fill="#e07a5f" fill-opacity=".7"></rect><rect x="10" y="70" width="166" height="34" fill="#2a0d0d" fill-opacity=".4" stroke="#e07a5f" stroke-width=".6" stroke-dasharray="3 2"></rect>')
    for sy in range(160, 190, 8):
        o.append(f'<rect x="{sy}" y="110" width="3.5" height="10" fill="#17181b"></rect>')
    o.append(f'<rect x="{D}" y="43" width="3" height="34.5" fill="#8c9196" fill-opacity=".5" stroke="#b9b6ae" stroke-width=".5"></rect><rect x="{D+3}" y="47" width="46" height="26" fill="none" stroke="#8c8a84" stroke-width=".67" stroke-dasharray="2.4 1.4"></rect>')
    o.append('</g>')
    Xs = lambda y: ox + K * y
    Zs = lambda z: base - K * z
    o.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="10" text-anchor="middle">'
             f'<text x="{f(Xs(50))}" y="{f(Zs(30))}" fill="#b9b6ae">toroid can</text><text x="{f(Xs(140))}" y="{f(Zs(30))}" fill="#b9b6ae">chokes</text><text x="{f(Xs(93))}" y="{f(Zs(84))}" fill="#e07a5f">shelf: low-voltage boards</text>'
             f'<text x="{f(Xs(169))}" y="{f(Zs(81))}" fill="#d8a46a">5AR4</text><text x="{f(Xs(D+26))}" y="{f(Zs(80))}" fill="#8c8a84">plug</text></g>')
    yb = base + 16
    o.append(f'<g stroke="#8c8a84" stroke-width="1" fill="none"><line x1="{Xs(0)}" y1="{yb}" x2="{Xs(D)}" y2="{yb}"></line><line x1="{Xs(0)}" y1="{yb-4}" x2="{Xs(0)}" y2="{yb+4}"></line><line x1="{Xs(D)}" y1="{yb-4}" x2="{Xs(D)}" y2="{yb+4}"></line></g>')
    o.append(f'<text x="{f(Xs(D/2))}" y="{yb+15}" font-family="\'IBM Plex Mono\', monospace" font-size="10.5" fill="#a29f97" text-anchor="middle">200</text>')
    return "\n".join(o)


def page_draw():
    svg = ['<svg style="position: absolute; left: 0; top: 0" width="910" height="820" viewBox="0 0 910 820" role="img" aria-label="Dimensioned drawings of the compact power box at 1.35 pixels per millimetre. Top view of the 280 by 200 lid with its row of slots at the rear. Inside view with the lid off: the high-voltage toroid in its can at front left, the 5AR4 lying behind it, the mains inlet in the rear left corner, the small filament toroid in the middle, the three film capacitors behind it, the two chokes on the right with the low-voltage shelf above them, and the 14-pin connector at the rear. Front view 120 tall. A section from the right showing the heights of the parts.">']
    svg += [top_view(), inside_view(), front_view(70, 716), section_view(520, 716)]
    svg.append(f'<g font-family="Jost, sans-serif" font-size="12" font-weight="500" letter-spacing="1.6" fill="#ece9e2">'
               f'<text x="70" y="400">TOP</text><text x="{INS_O[0]}" y="400">INSIDE · LID OFF</text><text x="100" y="784">FRONT</text><text x="520" y="784">SECTION · FROM THE RIGHT</text></g>')
    svg.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="11" fill="#8c8a84">'
               f'<text x="108" y="400">dashed = 5AR4 under the slots</text><text x="{INS_O[0]+150}" y="400">red dashed = shelf above the chokes</text></g>')
    svg.append('</svg>')
    items = [
        ("High-voltage transformer, toroid in a steel can", "Ø 125 × 65 · 300–0–300 V 150 mA · 5 V 3 A · 8 V 1.5 A · <span style=\"color: #e07a5f\">to order</span>"),
        ("5AR4 / GZ34, lying under the slots", "octal socket on a bracket · tube Ø 38 × 80"),
        ("Filament transformer, its own toroid", "Ø 80 × 38, 50 VA · 2 separate windings ≈ 7 V 3 A · <span style=\"color: #e07a5f\">voltage per Coleman's note</span>"),
        ("Chokes × 2, Hammond 158M", "10 H 100 mA · 83 × 51 × 51"),
        ("Low-voltage shelf above the chokes", "2 × raw DC for the Coleman regulators · C3g heater supply, 6.3 V"),
        ("B+ film capacitors", "10 µF + 2 × 100 µF 500 V"),
        ("Mains inlet with fuse", "IEC, rear left · right next to the transformer"),
        ("Status jewel and power toggle", "front inset, 72 × 42"),
        ("To the amp: MS3102A-20-27S", "14 pins · B+, 2 × filament DC, heater DC, earth"),
    ]
    panel = f"""<div style="position: absolute; left: 920px; top: 26px; width: 330px; display: flex; flex-direction: column; gap: 12px">
<div style="display: flex; flex-direction: column; gap: 6px">
<div style="font-family: 'IBM Plex Mono', monospace; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">Power box · drawings</div>
<h1 style="margin: 0; font-size: 30px; line-height: 1.05; font-weight: 500; color: #ece9e2">Power box, dimensioned</h1>
<p style="margin: 0; font-size: 13.5px; line-height: 1.4; color: #cfccc4">All views at 1.35 px = 1 mm. Green figures are clearances in mm.</p>
</div>
{numbered(items)}
<div style="font-family: 'IBM Plex Mono', monospace; font-size: 10.5px; line-height: 1.45; color: #a29f97; border-top: 1px solid #2e2f33; padding-top: 8px">Mains and AC stay on the left; smooth DC leaves on the right. The two 45 filaments each get their own winding, rectifier and capacitors. The Coleman regulators themselves sit in the amp, next to the tubes.</div>
</div>"""
    body = (f'<div style="width: 1280px; height: 820px; position: relative; overflow: hidden; background: #17181b; color: #ece9e2; font-family: Jost, \'Futura\', \'Century Gothic\', sans-serif">\n'
            + "\n".join(svg) + "\n" + panel + "\n</div>")
    return page("Power box · drawings", body)


if __name__ == "__main__":
    open("/home/claude/canvas/project/PSU-Compact.dc.html", "w").write(page_hero())
    open("/home/claude/canvas/project/PSU-Drawings.dc.html", "w").write(page_draw())
    print("written")
