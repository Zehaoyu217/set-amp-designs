"""Shared drawing helpers for the 45 / C3g artboards (house style of the canvas)."""
import math

# ---------------------------------------------------------------- colours
BG = "#17181b"; TXT = "#ece9e2"; MUTED = "#a29f97"; BODY = "#cfccc4"
LINE = "#8c8a84"; LINE2 = "#6f6d68"; STONE = "#c3c2bd"; GRAPH = "#232427"
CRINK = "#1c1d1f"; INSET = "#121315"; BRASS = "#c49d5c"; GREEN = "#3fc683"
AMBER = "#d8a46a"; ALU = "#c9cdd0"; RED = "#e07a5f"; LEGEND = "#f1efe9"


def f(v):
    """compact number"""
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def defs(p):
    """filters + gradients, ids prefixed with p"""
    return f"""<defs>
<filter id="{p}-stone" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="0.022 0.035" numOctaves="4" seed="11" result="n1"></feTurbulence>
<feColorMatrix in="n1" type="matrix" values="0 0 0 0 0.27  0 0 0 0 0.27  0 0 0 0 0.26  0 0 0 2.6 -1.18" result="blot"></feColorMatrix>
<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" result="n2"></feTurbulence>
<feColorMatrix in="n2" type="matrix" values="0 0 0 0 0.97  0 0 0 0 0.97  0 0 0 0 0.95  0 0 0 1.7 -1.02" result="spk"></feColorMatrix>
<feMerge result="m"><feMergeNode in="blot"></feMergeNode><feMergeNode in="spk"></feMergeNode></feMerge>
<feComposite in="m" in2="SourceAlpha" operator="in"></feComposite>
</filter>
<filter id="{p}-crinkle" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="9"></feTurbulence>
<feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.1 -0.58"></feColorMatrix>
<feComposite in2="SourceAlpha" operator="in"></feComposite>
</filter>
<filter id="{p}-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="16"></feGaussianBlur></filter>
<filter id="{p}-soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.5"></feGaussianBlur></filter>
<filter id="{p}-glow" x="-150%" y="-80%" width="400%" height="260%"><feGaussianBlur stdDeviation="6"></feGaussianBlur></filter>
<filter id="{p}-glow2" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="2.2"></feGaussianBlur></filter>
<linearGradient id="{p}-alu" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6c7175"></stop><stop offset=".28" stop-color="#c9cdd0"></stop><stop offset=".46" stop-color="#f3f5f6"></stop><stop offset=".62" stop-color="#b3b8bb"></stop><stop offset="1" stop-color="#5d6266"></stop></linearGradient>
<linearGradient id="{p}-can" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5f6468"></stop><stop offset=".22" stop-color="#a9aeb1"></stop><stop offset=".42" stop-color="#e4e7e8"></stop><stop offset=".58" stop-color="#b9bec1"></stop><stop offset="1" stop-color="#53585c"></stop></linearGradient>
<linearGradient id="{p}-brass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6e5228"></stop><stop offset=".4" stop-color="#c49d5c"></stop><stop offset=".55" stop-color="#ead29b"></stop><stop offset="1" stop-color="#8a6935"></stop></linearGradient>
<linearGradient id="{p}-glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#cfe2e8" stop-opacity=".34"></stop><stop offset=".18" stop-color="#ffffff" stop-opacity=".12"></stop><stop offset=".5" stop-color="#cfe2e8" stop-opacity=".05"></stop><stop offset=".82" stop-color="#ffffff" stop-opacity=".2"></stop><stop offset="1" stop-color="#cfe2e8" stop-opacity=".36"></stop></linearGradient>
<linearGradient id="{p}-getter" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#9aa3a8" stop-opacity="0"></stop><stop offset=".35" stop-color="#7d868b" stop-opacity=".55"></stop><stop offset=".7" stop-color="#d7dde0" stop-opacity=".8"></stop><stop offset="1" stop-color="#3b4045" stop-opacity=".85"></stop></linearGradient>
<linearGradient id="{p}-plates" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2b2d30"></stop><stop offset=".5" stop-color="#5d5f63"></stop><stop offset="1" stop-color="#232528"></stop></linearGradient>
<linearGradient id="{p}-bake" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#140f0b"></stop><stop offset=".45" stop-color="#4a3626"></stop><stop offset="1" stop-color="#110c09"></stop></linearGradient>
<linearGradient id="{p}-plinth" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0e10"></stop><stop offset=".22" stop-color="#232427"></stop><stop offset="1" stop-color="#1a1b1e"></stop></linearGradient>
<linearGradient id="{p}-knob" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0c0c0d"></stop><stop offset=".45" stop-color="#3b3c3f"></stop><stop offset="1" stop-color="#0a0a0b"></stop></linearGradient>
<radialGradient id="{p}-jewel" cx=".38" cy=".35" r=".7"><stop offset="0" stop-color="#c9ffe0"></stop><stop offset=".35" stop-color="#3fc683"></stop><stop offset="1" stop-color="#0b3d24"></stop></radialGradient>
<radialGradient id="{p}-back" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#2b2c31"></stop><stop offset="1" stop-color="#17181b" stop-opacity="0"></stop></radialGradient>
<radialGradient id="{p}-ember" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffb35c" stop-opacity=".95"></stop><stop offset=".55" stop-color="#ff7a1f" stop-opacity=".45"></stop><stop offset="1" stop-color="#ff7a1f" stop-opacity="0"></stop></radialGradient>
</defs>"""


# ---------------------------------------------------------------- oblique projection
class Ob:
    """x across (mm, left->right), y depth from the FRONT edge (mm, toward the rear), z up (mm).
    Screen: X = X0 + s*x + a*y ; Y = Y0 - s*z - b*y  (rear goes up-right at 35 deg, depth x0.55)."""

    def __init__(self, X0, Y0, s, kd=0.55, ang=35.0, D=240.0):
        self.X0, self.Y0, self.s, self.D = X0, Y0, s, D
        self.a = kd * s * math.cos(math.radians(ang))
        self.b = kd * s * math.sin(math.radians(ang))
        self.hk = math.sqrt(s * s + self.a * self.a)      # silhouette half-width per mm of radius

    def p(self, x, y, z):
        return (self.X0 + self.s * x + self.a * y, self.Y0 - self.s * z - self.b * y)

    def pts(self, seq):
        return " ".join(f"{f(X)},{f(Y)}" for X, Y in (self.p(*q) for q in seq))

    # group matrices: draw in mm inside the group
    def m_top(self, z):
        """local (u = x, w = distance from the REAR edge) on the plane z"""
        D = self.D
        return f"matrix({f(self.s)} 0 {f(-self.a)} {f(self.b)} {f(self.X0 + self.a * D)} {f(self.Y0 - self.s * z - self.b * D)})"

    def m_front(self, y0, ztop):
        """local (u = x, t = depth below ztop) on the plane y = y0"""
        return f"matrix({f(self.s)} 0 0 {f(self.s)} {f(self.X0 + self.a * y0)} {f(self.Y0 - self.s * ztop - self.b * y0)})"

    def m_right(self, x1, ztop):
        """local (q = depth from front, t = below ztop) on the plane x = x1"""
        return f"matrix({f(self.a)} {f(-self.b)} 0 {f(self.s)} {f(self.X0 + self.s * x1)} {f(self.Y0 - self.s * ztop)})"

    # ------------------------------------------------------------ primitives
    def ellipse_d(self, xc, yc, z, r, t0=0.0, t1=2 * math.pi, n=48, move=True):
        out = []
        for i in range(n + 1):
            t = t0 + (t1 - t0) * i / n
            X, Y = self.p(xc + r * math.cos(t), yc + r * math.sin(t), z)
            out.append(("M" if (i == 0 and move) else "L") + f"{f(X)} {f(Y)}")
        return " ".join(out)

    def disc(self, xc, yc, z, r, **attrs):
        return f'<path d="{self.ellipse_d(xc, yc, z, r)} Z"{_a(attrs)}></path>'

    def sil(self, xc, yc, z, r, side):
        """screen point of the left/right silhouette of the circle (xc,yc,z,r)"""
        X, Y = self.p(xc, yc, z)
        dy = r * self.a * self.b / self.hk
        if side > 0:
            return (X + r * self.hk, Y - dy)
        return (X - r * self.hk, Y + dy)

    def cyl(self, xc, yc, z0, z1, r, body, top, stroke=None, sw=0.6, extra=""):
        t1 = math.atan2(self.a, self.s)            # right silhouette parameter
        # front half of the bottom circle: from right silhouette (t1) going through sin<0 to left (t1-pi)
        n = 40
        pts = []
        for i in range(n + 1):
            t = t1 - math.pi * i / n
            pts.append(self.p(xc + r * math.cos(t), yc + r * math.sin(t), z0))
        topf = []
        for i in range(n + 1):
            t = t1 - math.pi + math.pi * i / n
            topf.append(self.p(xc + r * math.cos(t), yc + r * math.sin(t), z1))
        d = "M" + " L".join(f"{f(X)} {f(Y)}" for X, Y in pts + topf) + " Z"
        st = f' stroke="{stroke}" stroke-width="{f(sw)}"' if stroke else ""
        s = f'<path d="{d}" fill="{body}"{st}></path>'
        if top:
            s += f'<path d="{self.ellipse_d(xc, yc, z1, r)} Z" fill="{top}"{st}></path>'
        return s + extra

    def rev(self, xc, yc, z0, prof, **attrs):
        """outline of a solid of revolution; prof = [(z, r), ...] bottom->top, last r = 0"""
        right = [self.sil(xc, yc, z0 + z, r, +1) for z, r in prof]
        left = [self.sil(xc, yc, z0 + z, r, -1) for z, r in reversed(prof)]
        zb, rb = prof[0]
        t1 = math.atan2(self.a, self.s)
        n = 24
        arc = []
        for i in range(n + 1):                      # left silhouette -> front -> right silhouette
            t = (t1 - math.pi) + math.pi * i / n
            arc.append(self.p(xc + rb * math.cos(t), yc + rb * math.sin(t), z0 + zb))
        allp = right + left + arc
        d = "M" + " L".join(f"{f(X)} {f(Y)}" for X, Y in allp) + " Z"
        return f'<path d="{d}"{_a(attrs)}></path>'

    def box(self, x0, x1, y0, y1, z0, z1, front, right, top, stroke=None, sw=0.5, tex=None, texop=".45", faces="frt"):
        out = []
        st = f' stroke="{stroke}" stroke-width="{f(sw)}" stroke-linejoin="round"' if stroke else ""
        if "f" in faces:
            q = self.pts([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)])
            out.append(f'<polygon points="{q}" fill="{front}"{st}></polygon>')
            if tex:
                out.append(f'<polygon points="{q}" fill="#ffffff" opacity="{texop}" filter="url(#{tex})"></polygon>')
        if "r" in faces:
            q = self.pts([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)])
            out.append(f'<polygon points="{q}" fill="{right}"{st}></polygon>')
            if tex:
                out.append(f'<polygon points="{q}" fill="#ffffff" opacity="{texop}" filter="url(#{tex})"></polygon>')
        if "t" in faces:
            q = self.pts([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])
            out.append(f'<polygon points="{q}" fill="{top}"{st}></polygon>')
            if tex:
                out.append(f'<polygon points="{q}" fill="#ffffff" opacity="{texop}" filter="url(#{tex})"></polygon>')
        return "\n".join(out)


def _a(attrs):
    s = ""
    for k, v in attrs.items():
        k = k.rstrip("_").replace("_", "-")
        s += f' {k}="{v}"'
    return s


# ---------------------------------------------------------------- tube shapes
# 45, ST-14 classic envelope: 46 dia, 102 tall excluding pins (r-type). Base + glass profile, z above the plate.
P45_BASE = (0.0, 22.0, 16.5)
P45_GLASS = [(22, 13.5), (25, 16.5), (30, 19.8), (37, 22.2), (44, 23.0), (60, 23.0), (67, 22.3),
             (72, 20.5), (76, 18.0), (79.5, 16.4), (83, 15.8), (95, 15.8), (98.5, 15.0),
             (101.2, 12.6), (102.8, 8.6), (103.6, 4.0), (104, 0)]
C3G_H = 58.0      # seated can height above the plate (can 32 dia, glass 54 tall excl. pins)
C3G_R = 16.0


def tube45(ob, p, xc, yc, z, glow=True, label=None, base=True):
    """draw a 45 whose base bottom is at z; base=False hides the base (socket recessed in the plate)"""
    o = []
    b0, b1, br = P45_BASE
    if base:
        o.append(ob.cyl(xc, yc, z + b0, z + b1, br, f"url(#{p}-bake)", "#2a1f17", extra=""))
    # brass ring of the socket bezel (flat, already drawn by caller) - pins hidden
    # plate structure (box 26 wide, 8 deep, z 34-70) drawn first, then glass over it
    px0, px1 = xc - 12.5, xc + 12.5
    py0 = yc - 4
    o.append(f'<polygon points="{ob.pts([(px0, py0, z + 34), (px1, py0, z + 34), (px1, py0, z + 70), (px0, py0, z + 70)])}" fill="url(#{p}-plates)"></polygon>')
    o.append(f'<polygon points="{ob.pts([(px1, py0, z + 34), (px1, yc + 4, z + 34), (px1, yc + 4, z + 70), (px1, py0, z + 70)])}" fill="#1d1f22"></polygon>')
    o.append(f'<polygon points="{ob.pts([(px0, py0, z + 70), (px1, py0, z + 70), (px1, yc + 4, z + 70), (px0, yc + 4, z + 70)])}" fill="#4a4c50"></polygon>')
    # ribs on the plate
    for k in range(1, 5):
        xx = px0 + k * 5.0
        (X0, Y0), (X1, Y1) = ob.p(xx, py0, z + 36), ob.p(xx, py0, z + 68)
        o.append(f'<line x1="{f(X0)}" y1="{f(Y0)}" x2="{f(X1)}" y2="{f(Y1)}" stroke="#1b1c1f" stroke-width="1.1"></line>')
    if glow:
        X, Y = ob.p(xc, yc - 4.5, z + 52)
        o.append(f'<ellipse cx="{f(X)}" cy="{f(Y)}" rx="{f(ob.s*6)}" ry="{f(ob.s*16)}" fill="#ff8a2a" opacity=".42" filter="url(#{p}-glow)"></ellipse>')
        # filament hint: thin "M" in front of the plate gap
        pts = [(xc - 8, yc - 4.6, z + 37), (xc - 4, yc - 4.6, z + 66), (xc, yc - 4.6, z + 40), (xc + 4, yc - 4.6, z + 66), (xc + 8, yc - 4.6, z + 37)]
        o.append(f'<polyline points="{ob.pts(pts)}" fill="none" stroke="#ffc27a" stroke-width=".9" opacity=".75" filter="url(#{p}-glow2)"></polyline>')
        o.append(f'<polyline points="{ob.pts(pts)}" fill="none" stroke="#ffd9a8" stroke-width=".45" opacity=".9"></polyline>')
    # micas
    o.append(ob.disc(xc, yc, z + 32, 15.5, fill="#d9d3c3", opacity=".35"))
    o.append(ob.disc(xc, yc, z + 72, 14.5, fill="#d9d3c3", opacity=".35"))
    # getter flash in the dome
    dome = [(z2, r) for z2, r in P45_GLASS if z2 >= 83]
    dome = [(83, 15.8)] + dome
    o.append(ob.rev(xc, yc, z, dome, fill=f"url(#{p}-getter)"))
    # the glass
    o.append(ob.rev(xc, yc, z, P45_GLASS, fill=f"url(#{p}-glass)", stroke="#ffffff", stroke_opacity=".38", stroke_width=".8"))
    # left highlight
    A = ob.sil(xc, yc, z + 34, 20.5, -1); B = ob.sil(xc, yc, z + 66, 20.5, -1)
    o.append(f'<line x1="{f(A[0]+3)}" y1="{f(A[1])}" x2="{f(B[0]+3)}" y2="{f(B[1])}" stroke="#ffffff" stroke-opacity=".38" stroke-width="1.6" stroke-linecap="round"></line>')
    A = ob.sil(xc, yc, z + 85, 14, -1); B = ob.sil(xc, yc, z + 96, 14, -1)
    o.append(f'<line x1="{f(A[0]+2)}" y1="{f(A[1])}" x2="{f(B[0]+2)}" y2="{f(B[1])}" stroke="#ffffff" stroke-opacity=".3" stroke-width="1.2" stroke-linecap="round"></line>')
    X, Y = ob.p(xc + 2, yc, z + 104)
    o.append(f'<circle cx="{f(X)}" cy="{f(Y+2)}" r="{f(ob.s*1.1)}" fill="#dfe9ec" opacity=".55"></circle>')
    return "\n".join(o)


def c3g(ob, p, xc, yc, z, label=True):
    o = []
    o.append(ob.cyl(xc, yc, z, z + 6, 14.5, "#3a3d40", None))
    o.append(ob.cyl(xc, yc, z + 6, z + C3G_H, C3G_R, f"url(#{p}-can)", "#d4d8da", stroke="#7d8286", sw=.35))
    # rolled top rim + centre dimple
    o.append(ob.disc(xc, yc, z + C3G_H, C3G_R - 2.2, fill="none", stroke="#9aa0a4", stroke_width=".5"))
    o.append(ob.disc(xc, yc, z + C3G_H, 3.2, fill="#9aa0a4"))
    # painted band + type mark on the front
    A0 = ob.sil(xc, yc, z + 15, C3G_R, -1); A1 = ob.sil(xc, yc, z + 15, C3G_R, +1)
    B0 = ob.sil(xc, yc, z + 19, C3G_R, -1); B1 = ob.sil(xc, yc, z + 19, C3G_R, +1)
    o.append(f'<polygon points="{f(A0[0])},{f(A0[1])} {f(A1[0])},{f(A1[1])} {f(B1[0])},{f(B1[1])} {f(B0[0])},{f(B0[1])}" fill="#2f3336" opacity=".55"></polygon>')
    if label:
        # the point of the can that faces the viewer sits on the silhouette's centre line
        dyv = ob.b * C3G_R * ob.s / ob.hk
        X, Y = ob.p(xc, yc, z + 33)
        o.append(f'<text x="{f(X)}" y="{f(Y+dyv)}" font-family="Jost, sans-serif" font-size="{f(ob.s*6.2)}" font-weight="500" letter-spacing=".4" text-anchor="middle" fill="#25292c">C3g</text>')
        X, Y = ob.p(xc, yc, z + 26)
        o.append(f'<text x="{f(X)}" y="{f(Y+dyv)}" font-family="Jost, sans-serif" font-size="{f(ob.s*2.8)}" letter-spacing="1" text-anchor="middle" fill="#3b4044">SIEMENS</text>')
    A = ob.sil(xc, yc, z + 10, C3G_R - 3, -1); B = ob.sil(xc, yc, z + C3G_H - 4, C3G_R - 3, -1)
    o.append(f'<line x1="{f(A[0])}" y1="{f(A[1])}" x2="{f(B[0])}" y2="{f(B[1])}" stroke="#ffffff" stroke-opacity=".35" stroke-width="1.2" stroke-linecap="round"></line>')
    return "\n".join(o)


def cover(ob, p, x0, x1, y0, y1, z0, z1, badge=None):
    o = [ob.box(x0, x1, y0, y1, z0, z1, CRINK, "#101113", "#2c2d30", tex=f"{p}-crinkle", texop=".45")]
    # top edge highlight on the front face
    (Xa, Ya), (Xb, Yb) = ob.p(x0, y0, z1), ob.p(x1, y0, z1)
    o.append(f'<line x1="{f(Xa)}" y1="{f(Ya+.6)}" x2="{f(Xb)}" y2="{f(Yb+.6)}" stroke="#ffffff" stroke-opacity=".18" stroke-width="1"></line>')
    if badge:
        bx, bw, bz, bh = badge          # brass plate on the front face
        q = ob.pts([(bx, y0 - .2, bz), (bx + bw, y0 - .2, bz), (bx + bw, y0 - .2, bz + bh), (bx, y0 - .2, bz + bh)])
        o.append(f'<polygon points="{q}" fill="url(#{p}-brass)" opacity=".9"></polygon>')
    return "\n".join(o)


def foot(ob, p, xc, yc, z0=0, z1=10, r=10):
    return ob.cyl(xc, yc, z0, z1, r, f"url(#{p}-brass)", "#8a6935")


# ---------------------------------------------------------------- html shell
def page(title, body, w=1280, h=820, props_extra=""):
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600&amp;family=IBM+Plex+Mono:wght@400;500&amp;display=swap">
<style>
body{{margin:0}}
a{{color:#c49d5c}}a:hover{{color:#ead29b}}
{props_extra}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
renderVals() {{
return {{}};
}}
}}
</script>
</body>
</html>
"""


def swatches(items):
    out = ['<div style="display: flex; flex-wrap: wrap; gap: 12px">']
    for name, color, round_, border in items:
        rad = "9px" if round_ else "3px"
        bd = "; border: 1px solid #45464a" if border else ""
        out.append(f'<div style="display: flex; align-items: center; gap: 7px; font-size: 13px; color: #cfccc4"><div style="width: 18px; height: 18px; border-radius: {rad}; background: {color}{bd}"></div>{name}</div>')
    out.append("</div>")
    return "\n".join(out)


def spec_grid(rows, col=112):
    out = [f'<div style="display: grid; grid-template-columns: {col}px minmax(0, 1fr); column-gap: 14px; row-gap: 8px; font-family: \'IBM Plex Mono\', monospace; font-size: 13px; line-height: 1.4">']
    for k, v in rows:
        out.append(f'<div style="color: #a29f97">{k}</div><div style="color: #ece9e2">{v}</div>')
    out.append("</div>")
    return "\n".join(out)


def numbered(items, red_words=()):
    out = ['<div style="display: flex; flex-direction: column; gap: 4px">']
    for i, (head, sub) in enumerate(items, 1):
        out.append(
            f'<div style="display: grid; grid-template-columns: 22px minmax(0, 1fr); column-gap: 10px; align-items: start">'
            f'<div style="width: 18px; height: 18px; border-radius: 9px; border: 1px solid #c49d5c; font-family: \'IBM Plex Mono\', monospace; font-size: 10px; line-height: 18px; text-align: center; color: #ece9e2">{i}</div>'
            f'<div><div style="font-size: 13px; font-weight: 500; color: #ece9e2">{head}</div>'
            f'<div style="font-family: \'IBM Plex Mono\', monospace; font-size: 10.5px; line-height: 1.4; color: #a29f97">{sub}</div></div></div>')
    out.append("</div>")
    return "\n".join(out)


def meter_face(cx, cy, r, unit="mA", needle=.6):
    """a round panel meter drawn flat (local mm, y down)"""
    ra = r * .63
    py = cy + r * .33
    s = [f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="#0a0a0b" stroke="#4a4b4e" stroke-width=".5"></circle><circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r*.81)}" fill="#ece8de"></circle>']
    a1 = math.radians(80)
    s.append(f'<path d="M{f(cx-ra*math.sin(a1))} {f(py-ra*math.cos(a1))} A{f(ra)} {f(ra)} 0 0 1 {f(cx+ra*math.sin(a1))} {f(py-ra*math.cos(a1))}" fill="none" stroke="#2b2b2b" stroke-width=".45"></path>')
    for k in range(7):
        a0 = math.radians(-80 + k * 160 / 6)
        s.append(f'<line x1="{f(cx+ra*math.sin(a0))}" y1="{f(py-ra*math.cos(a0))}" x2="{f(cx+ra*1.13*math.sin(a0))}" y2="{f(py-ra*1.13*math.cos(a0))}" stroke="#2b2b2b" stroke-width=".4"></line>')
    a0 = math.radians(-80 + needle * 160)
    s.append(f'<line x1="{f(cx)}" y1="{f(py)}" x2="{f(cx+ra*.96*math.sin(a0))}" y2="{f(py-ra*.96*math.cos(a0))}" stroke="#a8322a" stroke-width=".5"></line><circle cx="{f(cx)}" cy="{f(py+.3)}" r=".9" fill="#1b1b1b"></circle>')
    s.append(f'<text x="{f(cx)}" y="{f(py+3.9)}" font-family="Jost, sans-serif" font-size="2.3" text-anchor="middle" fill="#333333">{unit}</text>')
    return "".join(s)
