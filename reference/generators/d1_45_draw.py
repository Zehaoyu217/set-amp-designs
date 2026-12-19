from common import *
from d1_45 import W, D, WELL, METERS, MR, TUBES, COV, COV_W, COV_H, ROW_W, REC, JACKS, SLOTS, KNOB, MY

K = 1.4
SW = .72
TOP_O = (70, 92)
INS_O = (512, 92)
FR_X, FR_BASE = 70, 738
RT_X, RT_BASE = 500, 738


def g_open(o):
    return f'<g transform="translate({o[0]} {o[1]}) scale({K})">'


def prof45_side(xc, z0, glass_only=False):
    """closed outline (x, z) of the 45 seen from the side; z0 = bottom of its base"""
    b0, b1, br = P45_BASE
    gl = P45_GLASS
    left = [(xc - r, z0 + z) for z, r in gl]
    right = [(xc + r, z0 + z) for z, r in reversed(gl)]
    if glass_only:
        return left + right
    return [(xc - br, z0 + b0), (xc - br, z0 + b1)] + left + right + [(xc + br, z0 + b1), (xc + br, z0 + b0)]


def callouts(o, origin, calls):
    o.append('<g font-family="\'IBM Plex Mono\', monospace" font-size="9" font-weight="500" text-anchor="middle">')
    for n, x, w in calls:
        cx, cy = origin[0] + K * x, origin[1] + K * w
        o.append(f'<circle cx="{f(cx)}" cy="{f(cy)}" r="7" fill="#17181b" stroke="#c49d5c" stroke-width="1"></circle><text x="{f(cx)}" y="{f(cy+3.2)}" fill="#ece9e2">{n}</text>')
    o.append('</g>')


def top_view():
    o = [g_open(TOP_O)]
    o.append(f'<rect x="0" y="0" width="{W}" height="{D}" rx="2" fill="#c3c2bd" fill-opacity=".14" stroke="#c3c2bd" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="12" y="12" width="246" height="216" fill="none" stroke="#8c8a84" stroke-width="{SW}" stroke-dasharray="3 2"></rect>')
    for x in (105, 165):
        o.append(f'<rect x="{x-5}" y="-25" width="10" height="25" fill="#c49d5c" fill-opacity=".18" stroke="#c49d5c" stroke-width=".5" stroke-dasharray="2 1.4"></rect>')
    o.append(f'<rect x="120" y="-38" width="30" height="38" fill="#8c9196" fill-opacity=".18" stroke="#b9b6ae" stroke-width=".5" stroke-dasharray="2 1.4"></rect>')
    for (fx, fy) in [(30, 30), (240, 30), (30, 210), (240, 210)]:
        o.append(f'<circle cx="{fx}" cy="{fy}" r="10" fill="none" stroke="#c49d5c" stroke-width=".67" stroke-dasharray="1.4 1"></circle>')
    for x0, x1 in COV:
        o.append(f'<rect x="{x0}" y="{COV_W[0]}" width="{x1-x0}" height="{COV_W[1]-COV_W[0]}" fill="#1c1d1f" stroke="#8c8a84" stroke-width="{SW}"></rect>')
    for sx in SLOTS:
        o.append(f'<rect x="{sx}" y="26" width="3.5" height="40" rx="1.75" fill="#0b0b0c" stroke="#8c8a84" stroke-width=".5"></rect>')
    for kind, x in TUBES:
        if kind == "45":
            o.append(f'<circle cx="{x}" cy="{ROW_W}" r="27.5" fill="none" stroke="#c49d5c" stroke-width=".6"></circle><circle cx="{x}" cy="{ROW_W}" r="25" fill="#0b0b0c" stroke="#8c8a84" stroke-width=".5"></circle>')
            o.append(f'<circle cx="{x}" cy="{ROW_W}" r="23" fill="#d8a46a" fill-opacity=".22" stroke="#d8a46a" stroke-width="{SW}"></circle>')
        else:
            o.append(f'<circle cx="{x}" cy="{ROW_W}" r="18" fill="none" stroke="#c9cdd0" stroke-width=".5"></circle>')
            o.append(f'<circle cx="{x}" cy="{ROW_W}" r="16" fill="#ece8de" fill-opacity=".22" stroke="#c9cdd0" stroke-width="{SW}"></circle>')
    wx, ww, wl, wd = WELL
    o.append(f'<rect x="{wx}" y="{ww}" width="{wl}" height="{wd}" rx="5" fill="#0b0b0c" stroke="#8c8a84" stroke-width="{SW}"></rect>')
    for mx in METERS:
        o.append(f'<circle cx="{mx}" cy="{ww+MY}" r="{MR}" fill="#121315" stroke="#8c8a84" stroke-width=".5"></circle><circle cx="{mx}" cy="{ww+MY}" r="{MR*.81}" fill="#ece8de" fill-opacity=".22"></circle>')
    o.append(f'<circle cx="{KNOB[0]}" cy="{ww+KNOB[1]}" r="18.5" fill="none" stroke="#efece4" stroke-width="1.6" stroke-dasharray=".4 2.3"></circle>')
    o.append(f'<circle cx="{KNOB[0]}" cy="{ww+KNOB[1]}" r="14" fill="#3b3c3f" stroke="#8c8a84" stroke-width=".5"></circle><line x1="{KNOB[0]}" y1="{ww+KNOB[1]}" x2="{KNOB[0]-5}" y2="{ww+KNOB[1]-9}" stroke="#f1efe9" stroke-width=".9" stroke-linecap="round"></line>')
    o.append('</g>')
    X = lambda x: TOP_O[0] + K * x
    Y = lambda w: TOP_O[1] + K * w
    o.append('<g stroke="#8c8a84" stroke-width="1" fill="none">')
    o.append(f'<line x1="{X(0)}" y1="{Y(0)-62}" x2="{X(W)}" y2="{Y(0)-62}"></line><line x1="{X(0)}" y1="{Y(0)-68}" x2="{X(0)}" y2="{Y(0)-56}"></line><line x1="{X(W)}" y1="{Y(0)-68}" x2="{X(W)}" y2="{Y(0)-56}"></line>')
    o.append(f'<line x1="{X(0)-22}" y1="{Y(0)}" x2="{X(0)-22}" y2="{Y(D)}"></line><line x1="{X(0)-28}" y1="{Y(0)}" x2="{X(0)-16}" y2="{Y(0)}"></line><line x1="{X(0)-28}" y1="{Y(D)}" x2="{X(0)-16}" y2="{Y(D)}"></line>')
    chain_w = [0, 14, 78, 103, 153, 166, 222, 240]
    xr = X(W) + 14
    o.append(f'<line x1="{xr}" y1="{Y(0)}" x2="{xr}" y2="{Y(D)}"></line>')
    for w in chain_w:
        o.append(f'<line x1="{xr-4}" y1="{f(Y(w))}" x2="{xr+4}" y2="{f(Y(w))}"></line>')
    chain_x = [0, 65, 115, 155, 205, 270]
    yb = Y(D) + 16
    o.append(f'<line x1="{X(0)}" y1="{yb}" x2="{X(W)}" y2="{yb}"></line>')
    for x in chain_x:
        o.append(f'<line x1="{f(X(x))}" y1="{yb-4}" x2="{f(X(x))}" y2="{yb+4}"></line>')
    o.append('</g>')
    o.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="11" fill="#a29f97">')
    o.append(f'<text x="{f(X(W/2)-60)}" y="{Y(0)-67}" text-anchor="middle" font-size="12">270</text>')
    o.append(f'<text x="{X(0)-30}" y="{f(Y(D/2))}" text-anchor="middle" font-size="12" transform="rotate(-90 {X(0)-30} {f(Y(D/2))})">240</text>')
    for a, b in zip(chain_w, chain_w[1:]):
        o.append(f'<text x="{xr+6}" y="{f(Y((a+b)/2)+4)}">{b-a}</text>')
    for a, b in zip(chain_x, chain_x[1:]):
        o.append(f'<text x="{f(X((a+b)/2))}" y="{yb+15}" text-anchor="middle">{b-a}</text>')
    o.append('</g>')
    callouts(o, TOP_O, [(1, 65, 128), (1, 205, 128), (2, 115, 128), (2, 155, 128), (3, 65, 46), (3, 205, 46), (5, 65, 188), (5, 205, 188), (6, 135, 188)])
    return "\n".join(o)


def inside_view():
    it = "#b9b6ae"
    o = [g_open(INS_O)]
    o.append(f'<rect x="0" y="0" width="{W}" height="{D}" rx="2" fill="none" stroke="#6f6d68" stroke-width="{SW}" stroke-dasharray="3 2"></rect>')
    o.append(f'<rect x="16" y="16" width="238" height="208" fill="#1f2023"></rect>')
    o.append(f'<path d="M12 12 H258 V228 H12 Z M16 16 V224 H254 V16 Z" fill="#2a2b2f" fill-rule="evenodd" stroke="#8c8a84" stroke-width="{SW}"></path>')
    for (fx, fy) in [(30, 30), (240, 30), (30, 210), (240, 210)]:
        o.append(f'<circle cx="{fx}" cy="{fy}" r="10" fill="none" stroke="#6f6d68" stroke-width=".5" stroke-dasharray="1.4 1.4"></circle>')
    for x0, x1 in COV:
        o.append(f'<rect x="{x0}" y="{COV_W[0]}" width="{x1-x0}" height="{COV_W[1]-COV_W[0]}" fill="none" stroke="#6f6d68" stroke-width=".5" stroke-dasharray=".8 1.6"></rect>')
    wx, ww, wl, wd = WELL
    o.append(f'<rect x="{wx}" y="{ww}" width="{wl}" height="{wd}" rx="5" fill="none" stroke="#6f6d68" stroke-width=".5" stroke-dasharray=".8 1.6"></rect>')
    # on the floor (solid): interstages under the covers
    for x0 in (17, 180):
        o.append(f'<rect x="{x0}" y="18" width="73" height="61" rx="2" fill="#8c9196" fill-opacity=".22" stroke="{it}" stroke-width="{SW}"></rect>')
        o.append(f'<rect x="{x0+6}" y="24" width="27" height="49" rx="2" fill="#c49d5c" fill-opacity=".2" stroke="#c49d5c" stroke-width=".5"></rect>')
        o.append(f'<rect x="{x0+40}" y="24" width="27" height="49" rx="2" fill="#c49d5c" fill-opacity=".2" stroke="#c49d5c" stroke-width=".5"></rect>')
    for x0 in (99, 136):      # B+ caps
        o.append(f'<rect x="{x0}" y="48" width="35" height="41.5" rx="2" fill="#c49d5c" fill-opacity=".18" stroke="#c49d5c" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="118" y="16" width="34" height="30" rx="2" fill="#8c9196" fill-opacity=".22" stroke="{it}" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="118" y="9" width="34" height="3" fill="#8c9196" fill-opacity=".5" stroke="{it}" stroke-width=".5"></rect>')
    o.append(f'<rect x="120" y="-38" width="30" height="47" fill="#8c9196" fill-opacity=".25" stroke="{it}" stroke-width=".5"></rect>')
    for x in (105, 165):
        o.append(f'<rect x="{x-6}" y="16" width="12" height="24" rx="2" fill="#c49d5c" fill-opacity=".18" stroke="#c49d5c" stroke-width=".67"></rect>')
        o.append(f'<rect x="{x-8}" y="10" width="16" height="2" fill="#c49d5c" fill-opacity=".5" stroke="#c49d5c" stroke-width=".5"></rect>')
        o.append(f'<rect x="{x-5}" y="-25" width="10" height="35" fill="#c49d5c" fill-opacity=".25" stroke="#c49d5c" stroke-width=".5"></rect>')
    # Coleman regulators standing along the side walls, transistors bolted to the wall
    for x0, tx in ((17, 14.6), (233, 252.8)):
        o.append(f'<rect x="{x0}" y="124" width="20" height="100" rx="1.5" fill="#2a0d0d" stroke="{it}" stroke-width=".5"></rect>')
        o.append(f'<rect x="{tx}" y="139" width="2.6" height="10" fill="#8c9196"></rect><rect x="{tx}" y="199" width="2.6" height="10" fill="#8c9196"></rect>')
    for x0 in (84, 164):      # turret boards, one per channel
        o.append(f'<rect x="{x0}" y="150" width="22" height="40" rx="1.5" fill="#2a0d0d" stroke="{it}" stroke-width=".5"></rect>')
        for k in range(4):
            o.append(f'<circle cx="{x0+6}" cy="{156+k*9.3}" r="1.3" fill="#c49d5c"></circle><circle cx="{x0+16}" cy="{156+k*9.3}" r="1.3" fill="#c49d5c"></circle>')
    o.append(f'<circle cx="135" cy="221" r="4" fill="#3fc683" fill-opacity=".25" stroke="#3fc683" stroke-width=".67"></circle>')
    for jx in JACKS:
        o.append(f'<rect x="{jx-13}" y="194" width="26" height="30" rx="1.5" fill="#c49d5c" fill-opacity=".18" stroke="#c49d5c" stroke-width=".67"></rect>')
        o.append(f'<rect x="{jx-14}" y="228" width="28" height="2.5" fill="#0e0f10" stroke="#c49d5c" stroke-width=".5"></rect>')
    # hanging from the plate (dashed)
    for kind, x in TUBES:
        if kind == "45":
            o.append(f'<circle cx="{x}" cy="{ROW_W}" r="25" fill="#d8a46a" fill-opacity=".1" stroke="#d8a46a" stroke-width="{SW}" stroke-dasharray="2.4 1.4"></circle>')
        else:
            o.append(f'<circle cx="{x}" cy="{ROW_W}" r="17" fill="#c9cdd0" fill-opacity=".08" stroke="#c9cdd0" stroke-width="{SW}" stroke-dasharray="2.4 1.4"></circle>')
    for mx in METERS:
        o.append(f'<circle cx="{mx}" cy="{ww+MY}" r="16" fill="#c49d5c" fill-opacity=".1" stroke="#c49d5c" stroke-width="{SW}" stroke-dasharray="2.4 1.4"></circle>')
    o.append(f'<circle cx="{KNOB[0]}" cy="{ww+KNOB[1]}" r="25" fill="#c49d5c" fill-opacity=".14" stroke="#c49d5c" stroke-width=".9" stroke-dasharray="2.4 1.4"></circle><circle cx="{KNOB[0]}" cy="{ww+KNOB[1]}" r="3" fill="#c49d5c"></circle>')
    o.append('<g stroke="#3fc683" stroke-width=".67">')
    o.append('<line x1="90" y1="68" x2="99" y2="68"></line><line x1="90" y1="66" x2="90" y2="70"></line><line x1="99" y1="66" x2="99" y2="70"></line>')
    o.append('<line x1="37" y1="191" x2="49" y2="191"></line><line x1="37" y1="189" x2="37" y2="193"></line><line x1="49" y1="189" x2="49" y2="193"></line>')
    o.append('<line x1="65" y1="79" x2="65" y2="103"></line><line x1="63" y1="79" x2="67" y2="79"></line><line x1="63" y1="103" x2="67" y2="103"></line>')
    o.append('</g></g>')
    X = lambda x: INS_O[0] + K * x
    Y = lambda w: INS_O[1] + K * w
    o.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="11" fill="#3fc683">'
             f'<text x="{f(X(94.5))}" y="{f(Y(64))}" text-anchor="middle">9</text>'
             f'<text x="{f(X(43))}" y="{f(Y(187.5))}" text-anchor="middle">12</text>'
             f'<text x="{f(X(69))}" y="{f(Y(94))}">24</text></g>')
    callouts(o, INS_O, [(4, 53, 48), (4, 216, 48), (6, 135, 178), (7, 135, 212), (8, 27, 172), (8, 243, 172), (9, 116, 76), (9, 154, 76), (10, 95, 170), (10, 175, 170),
                        (11, 95, 209), (11, 175, 209), (12, 105, 28), (12, 165, 28), (13, 135, 31), (14, 30, 30)])
    return "\n".join(o)


def front_view():
    o = []
    Zs = lambda z: FR_BASE - K * z
    Xs = lambda x: FR_X + K * x
    o.append(f'<line x1="{FR_X-15}" y1="{FR_BASE}" x2="{FR_X+K*W+20}" y2="{FR_BASE}" stroke="#6f6d68" stroke-width="1"></line>')
    o.append(f'<g transform="translate({FR_X} {FR_BASE}) scale({K} {-K})">')
    for fx in (30, 240):
        o.append(f'<rect x="{fx-10}" y="0" width="20" height="10" fill="#c49d5c" fill-opacity=".6" stroke="#c49d5c" stroke-width=".5"></rect>')
    for x0, x1 in COV:
        o.append(f'<rect x="{x0}" y="80" width="{x1-x0}" height="{COV_H}" fill="#1c1d1f" stroke="#8c8a84" stroke-width="{SW}"></rect>')
    for kind, x in TUBES:
        if kind == "45":
            pts = " ".join(f"{f(a)},{f(b)}" for a, b in prof45_side(x, 80 - REC, glass_only=True))
            o.append(f'<polygon points="{pts}" fill="#d8a46a" fill-opacity=".2" stroke="#d8a46a" stroke-width="{SW}"></polygon>')
            o.append(f'<rect x="{x-12.5}" y="{80-REC+34}" width="25" height="36" fill="#4a4c50"></rect>')
            o.append(f'<rect x="{x-25}" y="33" width="50" height="37" fill="none" stroke="#d8a46a" stroke-width=".6" stroke-dasharray="2.4 1.4"></rect>')
        else:
            o.append(f'<rect x="{x-14.5}" y="80" width="29" height="6" fill="#3a3d40"></rect>')
            o.append(f'<rect x="{x-16}" y="86" width="32" height="{C3G_H-6}" rx="1.5" fill="#c9cdd0" fill-opacity=".3" stroke="#c9cdd0" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="12" y="10" width="246" height="60" fill="#232427" fill-opacity=".86" stroke="#8c8a84" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="0" y="70" width="{W}" height="10" fill="#c3c2bd" fill-opacity=".32" stroke="#c3c2bd" stroke-width="{SW}"></rect>')
    for jx in JACKS:
        o.append(f'<circle cx="{jx}" cy="40" r="5.6" fill="#050505" stroke="#c9cdd0" stroke-width=".67"></circle>')
    o.append(f'<circle cx="135" cy="40" r="3.7" fill="#3fc683" stroke="#c9cdd0" stroke-width=".6"></circle>')
    o.append(f'<path d="M121 80 V96.5 Q121 98 122.5 98 H147.5 Q149 98 149 96.5 V80 Z" fill="#3b3c3f" stroke="#8c8a84" stroke-width=".5"></path>')
    o.append('</g>')
    o.append(f'<g font-family="Jost, sans-serif" font-size="8" letter-spacing=".5" fill="#e6e3dc" text-anchor="middle"><text x="{f(Xs(JACKS[0]))}" y="{f(Zs(22))}">32 Ω</text><text x="{f(Xs(JACKS[1]))}" y="{f(Zs(22))}">300 Ω</text></g>')
    o.append('<g stroke="#8c8a84" stroke-width="1" fill="none">')
    xd = FR_X - 14
    o.append(f'<line x1="{xd}" y1="{Zs(0)}" x2="{xd}" y2="{Zs(162)}"></line>')
    for z in (0, 10, 70, 80, 162):
        o.append(f'<line x1="{xd-4}" y1="{f(Zs(z))}" x2="{xd+4}" y2="{f(Zs(z))}"></line>')
    xo = FR_X - 40
    o.append(f'<line x1="{xo}" y1="{Zs(0)}" x2="{xo}" y2="{Zs(162)}"></line><line x1="{xo-6}" y1="{Zs(0)}" x2="{xo+6}" y2="{Zs(0)}"></line><line x1="{xo-6}" y1="{Zs(162)}" x2="{xo+6}" y2="{Zs(162)}"></line>')
    xg = Xs(135)
    o.append(f'<line x1="{f(xg)}" y1="{Zs(98)}" x2="{f(xg)}" y2="{Zs(138)}"></line><line x1="{f(xg-3)}" y1="{Zs(138)}" x2="{f(xg+3)}" y2="{Zs(138)}"></line>')
    xc = Xs(W) + 12
    o.append(f'<line x1="{f(xc)}" y1="{Zs(58)}" x2="{f(xc)}" y2="{Zs(80)}"></line><line x1="{f(xc-4)}" y1="{Zs(58)}" x2="{f(xc+4)}" y2="{Zs(58)}"></line><line x1="{f(xc-4)}" y1="{Zs(80)}" x2="{f(xc+4)}" y2="{Zs(80)}"></line>')
    o.append('</g>')
    o.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="10" fill="#a29f97" text-anchor="end">')
    for a, b in zip((0, 10, 70, 80), (10, 70, 80, 162)):
        o.append(f'<text x="{xd-6}" y="{f((Zs(a)+Zs(b))/2+3.5)}">{b-a}</text>')
    o.append('</g>')
    o.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="10" fill="#a29f97"><text x="{f(xg+5)}" y="{f(Zs(146))}" text-anchor="middle">58</text><text x="{f(xc+6)}" y="{f(Zs(69)+3.5)}">22</text></g>')
    o.append(f'<text x="{xo-8}" y="{f(Zs(81))}" font-family="\'IBM Plex Mono\', monospace" font-size="12" fill="#a29f97" text-anchor="middle" transform="rotate(-90 {xo-8} {f(Zs(81))})">162</text>')
    return "\n".join(o)


def right_view():
    o = []
    Zs = lambda z: RT_BASE - K * z
    Xs = lambda y: RT_X + K * y
    o.append(f'<line x1="{RT_X-15}" y1="{RT_BASE}" x2="{RT_X+K*300}" y2="{RT_BASE}" stroke="#6f6d68" stroke-width="1"></line>')
    o.append(f'<g transform="translate({RT_X} {RT_BASE}) scale({K} {-K})">')
    for fy in (30, 210):
        o.append(f'<rect x="{fy-10}" y="0" width="20" height="10" fill="#c49d5c" fill-opacity=".6" stroke="#c49d5c" stroke-width=".5"></rect>')
    o.append(f'<rect x="12" y="10" width="216" height="60" fill="#232427" stroke="#8c8a84" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="0" y="70" width="{D}" height="10" fill="#c3c2bd" fill-opacity=".32" stroke="#c3c2bd" stroke-width="{SW}"></rect>')
    o.append(f'<rect x="{D-COV_W[1]}" y="80" width="{COV_W[1]-COV_W[0]}" height="{COV_H}" fill="#1c1d1f" stroke="#8c8a84" stroke-width="{SW}"></rect>')
    yc = D - ROW_W
    pts = " ".join(f"{f(a)},{f(b)}" for a, b in prof45_side(yc, 80 - REC, glass_only=True))
    o.append(f'<polygon points="{pts}" fill="#d8a46a" fill-opacity=".2" stroke="#d8a46a" stroke-width="{SW}"></polygon>')
    o.append(f'<rect x="{yc-4}" y="{80-REC+34}" width="8" height="36" fill="#4a4c50"></rect>')
    o.append(f'<rect x="{yc-25}" y="33" width="50" height="37" fill="#d8a46a" fill-opacity=".08" stroke="#d8a46a" stroke-width=".7" stroke-dasharray="2.4 1.4"></rect>')
    o.append(f'<rect x="{D-79}" y="13" width="61" height="53" fill="#8c9196" fill-opacity=".1" stroke="#b9b6ae" stroke-width=".8" stroke-dasharray="2.4 1.4"></rect>')
    o.append(f'<rect x="{D-224}" y="14" width="100" height="37" fill="#2a0d0d" fill-opacity=".5" stroke="#b9b6ae" stroke-width=".7" stroke-dasharray="2.4 1.4"></rect>')
    ky = D - (WELL[1] + KNOB[1])
    o.append(f'<path d="M{ky-14} 80 V96.5 Q{ky-14} 98 {ky-12.5} 98 H{ky+12.5} Q{ky+14} 98 {ky+14} 96.5 V80 Z" fill="#3b3c3f" stroke="#8c8a84" stroke-width=".5"></path>')
    o.append(f'<rect x="{ky-25}" y="20" width="50" height="50" fill="#c49d5c" fill-opacity=".08" stroke="#c49d5c" stroke-width=".7" stroke-dasharray="2.4 1.4"></rect>')
    o.append(f'<rect x="{D-12}" y="34" width="25" height="12" fill="#c49d5c" fill-opacity=".3" stroke="#c49d5c" stroke-width=".5"></rect>')
    o.append(f'<rect x="{D-9}" y="24" width="50" height="26" fill="none" stroke="#8c8a84" stroke-width=".67" stroke-dasharray="2.4 1.4"></rect>')
    o.append('</g>')
    o.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="10" text-anchor="middle"><text x="{f(Xs(D+18))}" y="{f(Zs(56))}" fill="#8c8a84">plug</text>'
             f'<text x="{f(Xs(D-48.5))}" y="{f(Zs(36))}" fill="#b9b6ae">interstage</text><text x="{f(Xs(D-150))}" y="{f(Zs(18))}" fill="#b9b6ae">regulator</text><text x="{f(Xs(49))}" y="{f(Zs(56))}" fill="#c49d5c">volume</text><text x="{f(Xs(yc))}" y="{f(Zs(54))}" fill="#d8a46a">socket cup</text></g>')
    o.append('<g stroke="#8c8a84" stroke-width="1" fill="none">')
    yb = RT_BASE + 16
    for a in (0, 12, 228, 240):
        o.append(f'<line x1="{f(Xs(a))}" y1="{yb-4}" x2="{f(Xs(a))}" y2="{yb+4}"></line>')
    o.append(f'<line x1="{Xs(0)}" y1="{yb}" x2="{Xs(240)}" y2="{yb}"></line>')
    o.append(f'<line x1="{f(Xs(246))}" y1="{yb}" x2="{f(Xs(290))}" y2="{yb}" stroke-dasharray="3 3"></line><line x1="{f(Xs(290))}" y1="{yb-4}" x2="{f(Xs(290))}" y2="{yb+4}"></line>')
    o.append('</g>')
    o.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="10.5" fill="#a29f97" text-anchor="middle">'
             f'<text x="{f(Xs(6))}" y="{yb+15}">12</text><text x="{f(Xs(120))}" y="{yb+15}">216 plinth · 240 plate</text><text x="{f(Xs(234))}" y="{yb+15}">12</text><text x="{f(Xs(268))}" y="{yb+15}">≈ 50</text></g>')
    return "\n".join(o)


def page_draw():
    svg = ['<svg width="910" height="820" viewBox="0 0 910 820" role="img" aria-label="Dimensioned drawings of Plinth 45, second version, at 1.4 pixels per millimetre. Top view of the 270 by 240 plate: covers at the rear, a 45 in a recessed socket in front of each cover, the two C3g cans in the middle, the full-width well in front with the meters and the volume knob. Inside view with the plate removed: an interstage transformer under each cover, the two B plus capacitors between them, the Coleman filament regulators standing along the side walls, the volume attenuator hanging under the knob, small turret boards beside it and the two phones jacks at the front. Front view 162 tall. Right view with the hidden interstage, regulator and socket cup.">']
    svg += [top_view(), inside_view(), front_view(), right_view()]
    svg.append(f'<g font-family="Jost, sans-serif" font-size="12" font-weight="500" letter-spacing="1.6" fill="#ece9e2">'
               f'<text x="70" y="478">TOP</text><text x="{INS_O[0]}" y="478">INSIDE · PLATE REMOVED</text><text x="100" y="800">FRONT</text><text x="{RT_X}" y="800">RIGHT</text></g>')
    svg.append(f'<g font-family="\'IBM Plex Mono\', monospace" font-size="11" fill="#8c8a84">'
               f'<text x="108" y="478">dashed outline = plinth below</text><text x="{INS_O[0]+206}" y="478">dashed = hangs from the plate</text>'
               f'<text x="160" y="800">dashed = socket cups below the plate</text><text x="562" y="800">dashed = hidden parts</text></g>')
    svg.append('</svg>')
    svg[0] = svg[0].replace('<svg ', '<svg style="position: absolute; left: 0; top: 0" ', 1)
    items = [
        ("45 output triode, socket recessed 22", "glass 82 above the plate · UX4 socket in a Ø 50 cup"),
        ("C3g driver, triode-connected", "can Ø 32 × 58 · PTFE loctal socket"),
        ("Lundahl LL2765/30mA output", "97 × 55 × 76 under a 106 × 64 × 82 cover"),
        ("Lundahl LL1692A/18mA interstage", "73 × 61 × 53 · 3.5:1 · under its channel's cover"),
        ("Current meters, 45 plate current", "Ø 40 bezel · 0–50 mA · <span style=\"color: #e07a5f\">part to choose</span>"),
        ("Volume: Khozmo stepped attenuator, 10 kΩ", "stereo, 48 steps · <span style=\"color: #e07a5f\">body drawn Ø 50 × 50, confirm</span>"),
        ("Status light", "plinth front, centre · shallow LED bezel, ≤ 8 deep"),
        ("Coleman filament regulators × 2", "2.5 V 1.5 A · 100 × 37, on edge, side walls"),
        ("B+ capacitors", "2 × 100 µF 500 V film, one per channel"),
        ("Turret boards, one per channel", "22 × 40 · bias and decoupling parts"),
        ("Phones jacks, 32 Ω and 300 Ω", "Neutrik NJ3FP6C · 26 × 31 · ≈ 30 deep"),
        ("RCA inputs L / R", "shielded cable to the volume control and back"),
        ("Umbilical, MS3102A-20-27P", "14 pins · plug ≈ 50 behind"),
        ("Feet, brass", "Ø 20 × 10 · M4 into the base"),
    ]
    panel = f"""<div style="position: absolute; left: 920px; top: 26px; width: 330px; display: flex; flex-direction: column; gap: 12px">
<div style="display: flex; flex-direction: column; gap: 6px">
<div style="font-family: 'IBM Plex Mono', monospace; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #a29f97">Direction 1 · 45 · drawings · v3</div>
<h1 style="margin: 0; font-size: 30px; line-height: 1.05; font-weight: 500; color: #ece9e2">Plinth 45, dimensioned</h1>
<p style="margin: 0; font-size: 13.5px; line-height: 1.4; color: #cfccc4">All views at 1.4 px = 1 mm. Green figures are clearances in mm.</p>
</div>
{numbered(items)}
<div style="font-family: 'IBM Plex Mono', monospace; font-size: 10.5px; line-height: 1.45; color: #a29f97; border-top: 1px solid #2e2f33; padding-top: 8px">Each interstage sits 24 mm behind its 45 socket, core turned 90° to the output core above it.</div>
</div>"""
    body = (f'<div style="width: 1280px; height: 820px; position: relative; overflow: hidden; background: #17181b; color: #ece9e2; font-family: Jost, \'Futura\', \'Century Gothic\', sans-serif">\n'
            + "\n".join(svg) + "\n" + panel + "\n</div>")
    return page("D1 · 45 · Drawings", body)


if __name__ == "__main__":
    open("/home/claude/canvas/project/D1-45-Drawings.dc.html", "w").write(page_draw())
    print("written")
