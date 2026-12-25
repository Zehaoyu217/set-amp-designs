/* SET amp designs: the parts of the 3D bench as solid things (GAME.md section 27). Each is built from the millimetres
   app/game/physical.js gives it, with its leads ending on the same terminals the wires come to: valves in their own
   bulb over their own socket, resistors with their colour bands between two turrets, cans, C-cores, end bells, boards
   with their heat sinks. Print (values, type numbers) comes from one shared sheet of text.
   A part is authored standing on its mounting face with z away from it, so the same thing stands on the deck or hangs
   under it; everything solid of one part is one mesh, its metal and its roughness carried by the vertices.
   Parts3D(THREE) -> { make(c), solid, print, glass, ... }. In the browser window.Parts3D. Code licence: MIT. */
(function (root) {
  'use strict';
  var PI = Math.PI, TUR = 9;
  // paint: colour, metal, roughness
  var M = {
    steel: ['#b4b7bb', 1, 0.36], zinc: ['#c8c9cb', 1, 0.3], bright: ['#d9dbdd', 1, 0.16], tin: ['#cfd1d2', 1, 0.34], brass: ['#c9a35c', 1, 0.26], gold: ['#d8b25e', 1, 0.24], copper: ['#c27b4c', 1, 0.34], alu: ['#c3c6c9', 1, 0.42], dull: ['#8e9195', 1, 0.5],
    lam: ['#6f7377', 0.9, 0.5], core: ['#a9adb1', 1, 0.38], anthracite: ['#232528', 0.25, 0.62], black: ['#131416', 0.1, 0.55], soft: ['#1b1c1f', 0, 0.8], rubber: ['#0f1011', 0, 0.9], bake: ['#1a1413', 0, 0.32], brown: ['#3a211a', 0, 0.36], ceramic: ['#e8e4d8', 0, 0.4], ptfe: ['#eceae4', 0, 0.55],
    mica: ['#9c9070', 0, 0.62], plate: ['#3b3d40', 0.55, 0.52], nickel: ['#8d9093', 0.9, 0.42], grid: ['#a8997a', 1, 0.4], getter: ['#c9cdd0', 1, 0.12], stem: ['#9fb0b4', 0, 0.2],
    film: ['#7fb4b0', 0, 0.42], filmend: ['#74a8a4', 0, 0.42], wound: ['#7d3f2e', 0, 0.5], woundcap: ['#8c4a37', 0, 0.5], amber: ['#d2a75a', 0, 0.3], cream: ['#e9e5da', 0, 0.38], lyticHi: ['#22385a', 0, 0.34], lyticLo: ['#5c3529', 0, 0.34], stripe: ['#cdd3d9', 0, 0.4], glassy: ['#8a3a26', 0, 0.2],
    pcb: ['#12171b', 0, 0.42], green: ['#1d5b3d', 0, 0.42], fr4: ['#17181a', 0, 0.5], block: ['#2f9a57', 0, 0.45], bluebox: ['#2f79bd', 0, 0.36], redbox: ['#a93b2d', 0, 0.36], trim: ['#2c5fb4', 0, 0.4], coil: ['#c79a4e', 0, 0.34], paper: ['#d9c49a', 0, 0.6], tape: ['#b98a3c', 0, 0.28], silicone: ['#d5531f', 0, 0.6], chip: ['#17181b', 0, 0.5], tie: ['#0c0d0e', 0, 0.6], red: ['#b8402f', 0, 0.4], white: ['#e8e6e0', 0, 0.4]
  };
  var BAND = ['#161616', '#6a3a1c', '#b5312a', '#cc6d22', '#d8bd3e', '#3f8145', '#35588f', '#6b4a8c', '#828282', '#ecebe6'];

  root.Parts3D = function (T, opt) {
    opt = opt || {}; var LOWQ = !!opt.low;
    // ---------------------------------------------------------------- one mesh from many shapes
    var tmp = new T.Matrix4(), col = new T.Color(), vec = new T.Vector3(), nm = new T.Vector3();
    function Kit() { this.p = []; this.n = []; this.c = []; this.m = []; this.i = []; }
    Kit.prototype.add = function (g, paint, mx) {
      var k = typeof paint === 'string' && M[paint] ? M[paint] : typeof paint === 'string' ? [paint, 0, 0.5] : paint, P = g.attributes.position, Q = g.attributes.normal, base = this.p.length / 3, i;
      col.set(k[0]);
      for (i = 0; i < P.count; i++) { vec.fromBufferAttribute(P, i); nm.fromBufferAttribute(Q, i); if (mx) { vec.applyMatrix4(mx); nm.transformDirection(mx); } this.p.push(vec.x, vec.y, vec.z); this.n.push(nm.x, nm.y, nm.z); this.c.push(col.r, col.g, col.b); this.m.push(k[1], k[2]); }
      if (g.index) for (i = 0; i < g.index.count; i++) this.i.push(base + g.index.getX(i)); else for (i = 0; i < P.count; i++) this.i.push(base + i);
      g.dispose(); return this;
    };
    Kit.prototype.done = function () {
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setAttribute('mr', new T.Float32BufferAttribute(this.m, 2)); g.setIndex(this.i); return g;
    };
    function seg(r) { return Math.max(8, Math.min(LOWQ ? 22 : 34, Math.round(6 + r * 1.3))); }
    // a cylinder from a to b along an axis; r2 its far radius
    function cyl(axis, x, y, a, b, r, r2, n, open) {
      var g = new T.CylinderGeometry(r2 == null ? r : r2, r, Math.abs(b - a), n || seg(r), 1, !!open); g.translate(0, (a + b) / 2, 0);
      if (axis === 'z') { g.rotateX(PI / 2); g.translate(x, y, 0); } else if (axis === 'x') { g.rotateZ(-PI / 2); g.translate(0, x, y); } else g.translate(x, 0, y);
      return g;
    }
    // a turned shape about z through (x, y): [[z, r], ...] from the bottom up
    function lathe(pts, x, y, n) { var g = new T.LatheGeometry(pts.map(function (q) { return new T.Vector2(Math.max(q[1], 0.001), q[0]); }), n || seg(Math.max.apply(null, pts.map(function (q) { return q[1]; })))); g.rotateX(PI / 2); g.translate(x || 0, y || 0, 0); return g; }
    function box(x0, y0, z0, x1, y1, z1) { var g = new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return g; }
    function rr(P, x0, y0, x1, y1, r) { r = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2); P.moveTo(x0 + r, y0); P.lineTo(x1 - r, y0); P.absarc(x1 - r, y0 + r, r, -PI / 2, 0, false); P.lineTo(x1, y1 - r); P.absarc(x1 - r, y1 - r, r, 0, PI / 2, false); P.lineTo(x0 + r, y1); P.absarc(x0 + r, y1 - r, r, PI / 2, PI, false); P.lineTo(x0, y0 + r); P.absarc(x0 + r, y0 + r, r, PI, 1.5 * PI, false); return P; }
    // a block with rounded upright corners and a small bevel along its top and bottom edges
    function slab(x0, y0, z0, x1, y1, z1, r, b) {
      b = Math.min(b == null ? 0.8 : b, (z1 - z0) / 2.5, (x1 - x0) / 4, (y1 - y0) / 4); var s = rr(new T.Shape(), x0 + b, y0 + b, x1 - b, y1 - b, Math.max(0.1, r - b));
      var g = new T.ExtrudeGeometry(s, { depth: z1 - z0 - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: LOWQ ? 1 : 2, curveSegments: LOWQ ? 3 : 5 }); g.translate(0, 0, z0 + b); return g;
    }
    // a round wire through points
    function wire(k, pts, r, paint, n) { for (var i = 1; i < pts.length; i++) { var a = new T.Vector3(pts[i - 1][0], pts[i - 1][1], pts[i - 1][2]), b = new T.Vector3(pts[i][0], pts[i][1], pts[i][2]), d = b.clone().sub(a), L = d.length(); if (L < 0.01) continue; var g = new T.CylinderGeometry(r, r, L, n || 6, 1, true), q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); tmp.compose(a.add(b).multiplyScalar(0.5), q, new T.Vector3(1, 1, 1)); k.add(g, paint, tmp); } }
    function screw(k, x, y, z, r) { k.add(cyl('z', x, y, z, z + r * 0.55, r, r * 0.86, 12), 'zinc'); k.add(box(x - r * 0.7, y - r * 0.12, z + r * 0.5, x + r * 0.7, y + r * 0.12, z + r * 0.6), 'dull'); }
    // a turret: a flange on the board, two grooves for the leads, a closed top
    function turret(k, x, y, z0, h) { var a = h || TUR, t = a - 2.2; k.add(lathe([[z0, 0], [z0, 2.4], [z0 + 0.6, 2.4], [z0 + 0.7, 1.5], [z0 + t * 0.45, 1.5], [z0 + t * 0.5, 2], [z0 + t * 0.62, 2], [z0 + t * 0.68, 1.35], [z0 + t, 1.35], [z0 + t + 0.4, 1.9], [z0 + a, 1.75], [z0 + a, 0]], x, y, 12), 'tin'); }
    function blob(k, x, y, z, r) { var g = new T.SphereGeometry(r, 8, 6); g.translate(x, y, z); k.add(g, 'tin'); }

    // ---------------------------------------------------------------- the sheet of print
    var SHEET = opt.sheet || 2048, cv = document.createElement('canvas'); cv.width = cv.height = SHEET; var ctx = cv.getContext('2d'), tex = new T.CanvasTexture(cv), sx = 2, sy = 2, rowH = 0, cells = {}, full = false;
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    var FACE = '"Avenir Next","Century Gothic",Futura,"Trebuchet MS",sans-serif';
    // a line of text (or two) in the sheet: where it lies, and how wide it is for its height
    function ink(lines, o) {
      o = o || {}; lines = [].concat(lines).filter(Boolean).map(String); if (!lines.length) return null;
      var px = o.px || 44, key = lines.join('\n') + '|' + px + '|' + (o.color || '') + '|' + (o.bg || '') + '|' + (o.weight || ''); if (cells[key]) return cells[key];
      ctx.font = (o.weight || 600) + ' ' + px + 'px ' + FACE; var w = Math.ceil(Math.max.apply(null, lines.map(function (s) { return ctx.measureText(s).width; }))) + (o.bg ? px * 0.8 : 8), h = Math.ceil(px * (o.bg ? 1.5 : 1.25) * (1 + (lines.length - 1) * 0.86));
      if (w > SHEET - 8) w = SHEET - 8; if (sx + w > SHEET - 2) { sx = 2; sy += rowH + 4; rowH = 0; } if (sy + h > SHEET - 2) { full = true; return null; }
      if (o.bg) { ctx.fillStyle = o.bg; ctx.fillRect(sx, sy, w, h); } else ctx.clearRect(sx, sy, w, h);
      ctx.fillStyle = o.color || '#e9e6de'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      lines.forEach(function (s, i) { ctx.fillText(s, sx + w / 2, sy + h * (i + 0.5) / lines.length + px * 0.04, w - 4); });
      var c = cells[key] = { u0: sx / SHEET, v0: 1 - (sy + h) / SHEET, u1: (sx + w) / SHEET, v1: 1 - sy / SHEET, a: w / h }; sx += w + 4; rowH = Math.max(rowH, h); tex.needsUpdate = true; return c;
    }
    // a full sheet is wiped, and everything printed from it made again (the bench does, before it shows the next build)
    function wipe() { ctx.clearRect(0, 0, SHEET, SHEET); sx = sy = 2; rowH = 0; cells = {}; full = false; tex.needsUpdate = true; }
    function Print() { this.p = []; this.n = []; this.t = []; this.i = []; }
    Print.prototype.quad = function (q, n, c) { var b = this.p.length / 3; q.forEach(function (v) { this.p.push(v[0], v[1], v[2]); this.n.push(n[0], n[1], n[2]); }, this); this.t.push(c.u0, c.v0, c.u1, c.v0, c.u1, c.v1, c.u0, c.v1); this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    // flat on a face: at (x, y, z), h tall, reading along dir (0 = +x) with the face's normal up
    Print.prototype.top = function (lines, x, y, z, h, o, most, spin) { var c = ink(lines, o); if (!c) return; var w = h * c.a; if (most && w > most) { h *= most / w; w = most; } var a = (spin || 0) * PI / 180, C = Math.cos(a), S = Math.sin(a), f = function (u, v) { return [x + u * C - v * S, y + u * S + v * C, z]; }; this.quad([f(-w / 2, -h / 2), f(w / 2, -h / 2), f(w / 2, h / 2), f(-w / 2, h / 2)], [0, 0, 1], c); };
    // on an upright face looking to -y (s = 1) or +y (s = -1); over: to be read with the thing turned over
    Print.prototype.front = function (lines, x, y, z, h, o, most, s, over) { var c = ink(lines, o); if (!c) return; s = s || 1; var w = h * c.a; if (most && w > most) { h *= most / w; w = most; } var a = (over ? -1 : 1) * s * w / 2, b = (over ? -1 : 1) * h / 2; this.quad([[x - a, y, z - b], [x + a, y, z - b], [x + a, y, z + b], [x - a, y, z + b]], [0, -s, 0], c); };
    // round a lying cylinder (axis x), read from above; or round a standing one, read from the front (-y)
    Print.prototype.roll = function (lines, x, y, z, r, h, o, most, spin) {
      var c = ink(lines, o); if (!c) return; var w = h * c.a; if (most && w > most) { h *= most / w; w = most; } var n = 6, half = Math.min(1.3, h / 2 / r), s = spin ? -1 : 1;
      for (var i = 0; i < n; i++) { var a0 = -half + 2 * half * i / n, a1 = a0 + 2 * half / n, v0 = c.v0 + (c.v1 - c.v0) * i / n, v1 = c.v0 + (c.v1 - c.v0) * (i + 1) / n, b = this.p.length / 3, f = function (u, a) { this.p.push(x + s * u, y + s * Math.sin(a) * r, z + Math.cos(a) * r); this.n.push(0, s * Math.sin(a), Math.cos(a)); }.bind(this); f(-w / 2, a0); f(w / 2, a0); f(w / 2, a1); f(-w / 2, a1); this.t.push(c.u0, v0, c.u1, v0, c.u1, v1, c.u0, v1); this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    };
    Print.prototype.round = function (lines, x, y, z, r, h, o, most, turned) {
      var c = ink(lines, o); if (!c) return; var w = h * c.a; if (most && w > most) { h *= most / w; w = most; } var half = Math.min(1.35, w / 2 / r), n = Math.max(3, Math.ceil(half * 8)), t0 = (turned || 0) * PI / 180;
      for (var i = 0; i < n; i++) { var a0 = -half + 2 * half * i / n, a1 = a0 + 2 * half / n, u0 = c.u0 + (c.u1 - c.u0) * i / n, u1 = c.u0 + (c.u1 - c.u0) * (i + 1) / n, b = this.p.length / 3, f = function (a, zz) { a += t0; this.p.push(x + Math.sin(a) * r, y - Math.cos(a) * r, zz); this.n.push(Math.sin(a), -Math.cos(a), 0); }.bind(this); f(a0, z - h / 2); f(a1, z - h / 2); f(a1, z + h / 2); f(a0, z + h / 2); this.t.push(u0, c.v0, u1, c.v0, u1, c.v1, u0, c.v1); this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    };
    Print.prototype.done = function () { if (!this.i.length) return null; var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(this.t, 2)); g.setIndex(this.i); return g; };

    // ---------------------------------------------------------------- the materials everything shares
    function perVertex(m) {
      m.onBeforeCompile = function (s) {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mr; varying vec2 vMR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = mr;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMR;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMR.y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.x;');
      };
      m.customProgramCacheKey = function () { return 'mr'; }; return m;
    }
    function solidMat(o) { return perVertex(new T.MeshStandardMaterial(Object.assign({ vertexColors: true, metalness: 1, roughness: 1 }, o || {}))); }
    var solid = solidMat(), print = new T.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.62, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    /* Glass without the cost of real refraction: what it reflects is added, and it darkens what is behind it only where
       the eye looks along it. */
    var glass = new T.MeshStandardMaterial({ color: 0x0a0c0d, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, envMapIntensity: 1.35 });
    glass.onBeforeCompile = function (s) { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float rim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.6);\noutgoingLight += vec3(0.55, 0.62, 0.66) * rim * 0.16;\ndiffuseColor.a = clamp(0.03 + 0.34 * rim, 0.0, 1.0);\n#include <opaque_fragment>'); };
    glass.customProgramCacheKey = function () { return 'glass'; };
    // the glass of a valve that can light up: the glow fills the bulb round the filament's height
    function bulb(z0, spread) {
      var m = glass.clone(), u = { uGlow: { value: 0 }, uAt: { value: new T.Vector2(z0, spread) }, uTint: { value: new T.Color(1, 0.43, 0.12) } };
      m.onBeforeCompile = function (s) {
        Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ = position.z;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vZ; uniform float uGlow; uniform vec2 uAt; uniform vec3 uTint;')
          .replace('#include <opaque_fragment>', 'float face = clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0); float rim = pow(1.0 - face, 2.6);\noutgoingLight += vec3(0.55, 0.62, 0.66) * rim * 0.16;\nfloat dz = (vZ - uAt.x) / uAt.y; outgoingLight += uTint * uGlow * exp(-dz * dz) * (0.05 + 0.15 * face * face);\ndiffuseColor.a = clamp(0.03 + 0.34 * rim, 0.0, 1.0);\n#include <opaque_fragment>');
      };
      m.customProgramCacheKey = function () { return 'bulb'; }; m.glow = u.uGlow; m.tint = u.uTint.value; return m;
    }

    // ---------------------------------------------------------------- valves
    var PROFILE = {
      st: [[0, 0.68], [0.08, 0.68], [0.2, 0.73], [0.36, 0.86], [0.5, 0.965], [0.585, 1], [0.64, 0.985], [0.69, 0.92], [0.735, 0.82], [0.775, 0.765], [0.84, 0.75], [0.905, 0.72], [0.95, 0.6], [0.98, 0.38], [0.995, 0.16], [1, 0]],
      globe: [[0, 0.66], [0.08, 0.67], [0.22, 0.76], [0.4, 0.9], [0.55, 0.985], [0.64, 1], [0.74, 0.965], [0.83, 0.86], [0.905, 0.67], [0.96, 0.42], [0.99, 0.18], [1, 0]],
      tube: [[0, 0.93], [0.03, 0.97], [0.1, 0.985], [0.78, 0.985], [0.85, 0.96], [0.91, 0.84], [0.955, 0.6], [0.985, 0.3], [1, 0]],
      tall: [[0, 0.8], [0.05, 0.86], [0.1, 0.97], [0.16, 1], [0.84, 1], [0.9, 0.96], [0.945, 0.82], [0.975, 0.55], [0.993, 0.25], [1, 0]],
      mini: [[0, 0.86], [0.02, 0.95], [0.06, 0.985], [0.8, 0.985], [0.86, 0.93], [0.905, 0.76], [0.935, 0.46], [0.95, 0.2], [0.975, 0.12], [1, 0.02]]
    };
    var BASES = { ux4: [26, 17.5], ux5: [24, 16.5], ux6: [24, 16.5], b4: [26, 18.5], stud4: [18, 18.5], side8: [22, 21], octal: [21, 16.4], loctal: [9, 14.6], jumbo4: [32, 24], giant7: [26, 26], noval: [0, 0], b7g: [0, 0], e9n: [0, 0], e12: [0, 0], septar7: [0, 0] };
    function valve(c, name, top) {
      var B = c.body, k = new Kit(), pr = new Print(), S = B.socket, bs = BASES[B.base] || [0, 0], R = B.dia / 2, sit = 5, zb = sit + bs[0], H = B.h + sit, gh = H - zb, out = { glass: null, fil: null, hot: null };
      // the socket's top on the deck, and its body and lugs below (the caller mirrors z for what is under the deck)
      var fl = S.flange, ceramicS = /ux|b4|stud|jumbo|giant|side|septar/.test(B.base), mini = bs[0] === 0, seat = new Kit();   // the socket is a thing of its own: it is screwed on long before the valve goes in
      if (!c.plain) seat.add(slab(-fl[0] / 2, -Math.min(fl[1], S.body * 0.7) / 2, 0, fl[0] / 2, Math.min(fl[1], S.body * 0.7) / 2, 1.2, 6, 0.3), 'zinc');
      seat.add(cyl('z', 0, 0, 0, sit, S.body / 2 + 0.6, S.body / 2 - 0.4, 32), ceramicS || mini ? 'ceramic' : 'bake'); seat.add(cyl('z', 0, 0, sit - 0.02, sit + 0.15, S.circle / 2 + 2.6, null, 28), ceramicS || mini ? 'ptfe' : 'black');
      if (!c.plain) { screw(seat, -S.screws / 2, 0, 1.2, 2.6); screw(seat, S.screws / 2, 0, 1.2, 2.6); } out.seat = seat.done();
      var under = new Kit(), ub = S.body / 2 - 1.5; under.add(cyl('z', 0, 0, -4, 6, ub, ub * 0.96, 28), ceramicS || mini ? 'ceramic' : 'bake'); under.add(cyl('z', 0, 0, 5.9, 7, S.circle * 0.2, null, 14), 'dull');
      c.ends.forEach(function (t) { if (t.cap) return; }); // lugs are drawn with the solder, where the wires meet them
      if (B.form === 'can') {
        k.add(lathe([[sit, 16.2], [sit + 5, 16.4], [sit + 6, 16.6], [sit + 7, R], [sit + 9, R], [sit + 9.6, R * 0.93], [H - 3, R * 0.93], [H - 0.8, R * 0.86], [H, R * 0.7], [H, 0]], 0, 0, 36), ['#c9cdd0', 1, 0.36]); k.add(cyl('z', 0, 0, sit + 13, sit + 17, R * 0.93 + 0.15, null, 36), ['#1b1c1e', 0.2, 0.5]); k.add(cyl('z', 0, 0, H - 0.1, H + 0.3, 4.6, null, 24), 'dull'); k.add(cyl('z', 0, 0, sit, sit + 5, 16.4, null, 30), 'bake');
        pr.round(name, 0, 0, sit + (H - sit) * 0.6, R * 0.93 + 0.12, 8, { color: '#1b1c1e', weight: 600 }, R * 1.5);
        out.solid = k.done(); out.print = pr.done(); out.under = under.done(); out.lamp = [sit + 6, R]; return out;
      }
      // the base
      if (bs[0]) {
        var metal = B.base === 'jumbo4' || B.base === 'giant7' || B.form === 'globe' && B.base === 'ux4';
        k.add(lathe([[sit, bs[1] - 1.2], [sit + 1, bs[1]], [zb - 3, bs[1]], [zb - 2.4, bs[1] - 0.4], [zb, bs[1] - 0.8], [zb, 0]], 0, 0, 36), metal ? 'brass' : B.base === 'loctal' ? 'zinc' : 'bake');
        if (B.base !== 'loctal') pr.round(name, 0, 0, sit + bs[0] * 0.52, bs[1] + 0.12, Math.min(7, bs[0] * 0.36), { color: metal ? '#2b2114' : '#d9b574' }, bs[1] * 1.9);
      }
      // the glass, and the silver the getter left inside its top
      var form = PROFILE[B.form] ? B.form : 'tube', prof = PROFILE[form].map(function (q) { return [zb - 1 + q[0] * (gh + 1), q[1] * R]; });
      if (bs[0]) prof[0][1] = prof[1][1] = Math.min(prof[1][1], bs[1] - 0.6);
      out.glass = lathe(prof, 0, 0, LOWQ ? 28 : 44);
      if (!bs[0] || B.base === 'loctal') pr.round(name, 0, 0, zb + gh * 0.17, R * 0.985 + 0.15, Math.min(5.2, R * 0.42), { color: '#e6e4dc' }, R * 1.7);
      var g0 = form === 'st' ? 0.82 : form === 'globe' ? 0.8 : form === 'mini' ? 0.8 : 0.84, gp = [], last = null;
      prof.forEach(function (q, i) { var u = PROFILE[form][i][0]; if (u < g0 || (form === 'mini' && u > 0.955)) { last = q; return; } if (!gp.length && last) { var f = (zb - 1 + g0 * (gh + 1) - last[0]) / (q[0] - last[0]); gp.push([zb - 1 + g0 * (gh + 1), last[1] + (q[1] - last[1]) * f - 0.7]); } gp.push([q[0] - 0.7, Math.max(0, q[1] - 0.7)]); });
      if (gp.length > 1) k.add(lathe(gp, 0, 0, 30), 'getter');
      // the works: a plate (two in a twin), micas, rods, the grid's side rods
      var twin = c.twin, dh = c.dh, zp0 = zb + gh * (form === 'st' ? 0.2 : form === 'globe' ? 0.22 : form === 'mini' ? 0.14 : 0.15), zp1 = zb + gh * (form === 'st' ? 0.7 : form === 'globe' ? 0.72 : form === 'mini' ? 0.74 : 0.74), rIn = R * (form === 'st' || form === 'globe' ? 0.66 : 0.86), tall = zp1 - zp0;
      var pw = Math.min(rIn * 1.5, R * (twin ? 0.62 : dh ? 1.05 : 0.95)), pd = Math.min(rIn, R * (dh ? 0.42 : 0.62)), pz0 = zp0 + (dh ? tall * 0.2 : tall * 0.13), pz1 = zp1 - (dh ? tall * 0.2 : tall * 0.13), dark = !mini || c.big;
      k.add(cyl('z', 0, 0, zp0 + 2, zp0 + 2.7, rIn, null, 24), 'mica'); k.add(cyl('z', 0, 0, zp1, zp1 + 0.7, rIn * (form === 'st' ? 0.98 : 1), null, 24), 'mica');
      var hot = new Kit(), glow = [], xs = twin ? [-R * 0.42, R * 0.42] : [0];
      xs.forEach(function (x) {
        var a = x - pw / 2, b = x + pw / 2, paint = dark ? 'plate' : 'nickel';
        // two sheets joined at the sides, so the filament shows from the ends; ribs pressed in them
        hot.add(slab(a, -pd / 2 - 0.5, pz0, b, -pd / 2, pz1, 1.2, 0.2), paint); hot.add(slab(a, pd / 2, pz0, b, pd / 2 + 0.5, pz1, 1.2, 0.2), paint);
        [a, b].forEach(function (e, i) { var s = i ? 1 : -1; hot.add(box(Math.min(e, e + s * 2.2), -0.6, pz0, Math.max(e, e + s * 2.2), 0.6, pz1), paint); hot.add(box(e - 0.35, -pd / 2, pz0, e + 0.35, -pd * 0.2, pz1), paint); hot.add(box(e - 0.35, pd * 0.2, pz0, e + 0.35, pd / 2, pz1), paint); });
        for (var q = 1; q < 4; q++) { var zr = pz0 + (pz1 - pz0) * q / 4; hot.add(box(a + 1, -pd / 2 - 0.95, zr - 0.6, b - 1, -pd / 2 - 0.4, zr + 0.6), paint); hot.add(box(a + 1, pd / 2 + 0.4, zr - 0.6, b - 1, pd / 2 + 0.95, zr + 0.6), paint); }
        // grid rods, then what glows: a directly heated valve's filament in its W, or the top of a cathode
        [-1, 1].forEach(function (s) { wire(k, [[x + s * pw * 0.3, 0, zp0 - 1], [x + s * pw * 0.3, 0, zp1 + 3]], 0.45, 'grid'); });
        if (dh) { var n = 3, f0 = zp0 + 3.6, f1 = zp1 - 2.4; for (var i = 0; i < n; i++) { var u = x - pw * 0.34 + pw * 0.68 * i / n, w2 = pw * 0.68 / n / 2; glow.push([[u, 0, f0], [u + w2, 0, f1]], [[u + w2, 0, f1], [u + 2 * w2, 0, f0]]); wire(k, [[u + w2, 0, f1], [u + w2, 0, zp1 + 3.4]], 0.3, 'nickel', 5); } }
        else { var rc = Math.max(1.3, R * 0.085); k.add(cyl('z', x, 0, pz0 - tall * 0.04, pz1 + tall * 0.04, rc, null, 12), 'nickel'); glow.push([[x, 0, pz1 + tall * 0.035], [x, 0, zp1 - 0.4]], [[x, 0, zp0 + 2.8], [x, 0, pz0 - tall * 0.035]]); }
      });
      [[-1, 0], [1, 0]].forEach(function (q) { wire(k, [[q[0] * rIn * 0.8, 0, zb - 2], [q[0] * rIn * 0.8, 0, zp1 + 1]], 0.55, 'nickel'); });
      k.add(cyl('z', 0, 0, zb - 1, zp0 - 1, Math.min(R * 0.34, 7), Math.min(R * 0.2, 4), 14), 'stem');
      var fk = new Kit(); glow.forEach(function (q) { wire(fk, q, dh ? 0.5 : Math.max(1, R * 0.06), 'brass', 6); });
      out.fil = fk.done(); out.hot = hot.done(); out.lamp = [(pz0 + pz1) / 2, Math.max(pw, tall)];
      // caps
      [].concat(B.cap || []).forEach(function (e, i, all) { var x = all.length > 1 ? (i ? -8 : 8) : 0; k.add(lathe([[H - 2.5, 0], [H - 2.5, all.length > 1 ? 3 : 4.6], [H + 6, all.length > 1 ? 3 : 4.6], [H + 6.6, all.length > 1 ? 2.4 : 4], [H + 6.6, 0]], x, 0, 16), 'zinc'); });
      out.solid = k.done(); out.print = pr.done(); out.under = under.done(); return out;
    }

    // ---------------------------------------------------------------- parts on two leads
    function ohms(v) { return v >= 1e6 ? +(v / 1e6).toPrecision(3) + ' MΩ' : v >= 1000 ? +(v / 1000).toPrecision(3) + ' kΩ' : +(+v).toPrecision(3) + ' Ω'; }
    function farads(u) { return u >= 1000 ? +(+u).toPrecision(3) + ' µF' : u >= 1 ? +(+u).toPrecision(3) + ' µF' : u >= 0.01 ? +(+u).toPrecision(3) + ' µF' : +(u * 1000).toPrecision(3) + ' nF'; }
    function bands(v) { if (!(v > 0)) return null; var e = Math.floor(Math.log10(v) + 1e-9) - 1, m = Math.round(v / Math.pow(10, e)); if (m >= 100) { m = Math.round(m / 10); e++; } var x = e >= 0 ? BAND[e] : e === -1 ? '#c9a35c' : '#c8c9cb'; return [BAND[Math.floor(m / 10)], BAND[m % 10], x || BAND[9], '#c9a35c']; }
    function axial(c, spin, z0) {
      var B = c.body, k = new Kit(), pr = new Print(), v = c.b && c.b.v || {}, val = v.value, L = B.len, D = B.dia, r = D / 2, zc = Math.max(r + 0.8, B.style === 'finned' ? r + 0.4 : 5.6), x = B.span / 2, i;
      turret(k, -x, 0, 0); turret(k, x, 0, 0);
      var lead = function (s, z) { wire(k, [[s * L / 2, 0, z], [s * (L / 2 + 1.6), 0, z], [s * (x - 1.2), 0, TUR - 2.8], [s * x, 0, TUR - 2.8]], (B.lead || 0.8) / 2, 'tin'); blob(k, s * x, 0, TUR - 2.6, 1.9); };
      if (B.style === 'finned') {
        // an aluminium body with fins, bolted down, its lugs at the ends
        k.add(slab(-L / 2, -B.wide / 2, 0, L / 2, B.wide / 2, 1.8, 0.6, 0.2), 'alu'); for (i = 0; i < 6; i++) { var y = -D * 0.5 + D * (i + 0.5) / 6, h = 2 + (D - 2) * Math.sqrt(1 - Math.pow((i - 2.5) / 3.4, 2)); k.add(box(-L / 2, y - D * 0.055, 1.6, L / 2, y + D * 0.055, h), 'gold'); } k.add(slab(-L / 2, -D * 0.4, 1.6, L / 2, D * 0.4, D * 0.72, 1, 0.3), 'gold');
        k.add(cyl('x', 0, zc, -L / 2 - 1, L / 2 + 1, r * 0.55), 'ceramic'); [-1, 1].forEach(function (s) { screw(k, s * L * 0.36, s * B.wide * 0.36, 1.8, 2.1); wire(k, [[s * (L / 2 + 0.8), 0, zc], [s * x, 0, TUR - 2.5]], 1, 'tin'); }); pr.top(val ? [ohms(val), (B.watts || 10) + ' W'] : 'wirewound', 0, 0, D + 0.05, 5, { color: '#2a2218' }, L * 0.8, spin);
        return { solid: k.done(), print: pr.done() };
      }
      lead(-1, zc); lead(1, zc);
      if (B.style === 'film') if (c.type === 'resistor') {
        k.add(roll([[-L / 2, 0], [-L / 2, r * 0.8], [-L / 2 + r * 0.5, r], [-L / 2 + L * 0.2, r], [-L / 2 + L * 0.27, r * 0.86], [L / 2 - L * 0.27, r * 0.86], [L / 2 - L * 0.2, r], [L / 2 - r * 0.5, r], [L / 2, r * 0.8], [L / 2, 0]], 0, zc), 'film');
        (bands(val) || []).forEach(function (b, n) { var at = n < 3 ? -L * 0.33 + n * L * 0.17 : L * 0.31, rr0 = Math.abs(at) > L * 0.24 ? r : r * 0.86; k.add(cyl('x', 0, zc, at - L * 0.035, at + L * 0.035, rr0 + 0.08), [b, n === 3 ? 0.8 : 0, 0.4]); });
      } else {
        var big = D > 15.5, paint = big ? 'cream' : 'amber';
        k.add(roll([[-L / 2, 0], [-L / 2, r * 0.9], [-L / 2 + 0.8, r], [L / 2 - 0.8, r], [L / 2, r * 0.9], [L / 2, 0]], 0, zc), paint); [-1, 1].forEach(function (s) { k.add(cyl('x', 0, zc, s > 0 ? L / 2 - 0.1 : -L / 2 - 0.25, s > 0 ? L / 2 + 0.25 : -L / 2 + 0.1, r * 0.82), big ? 'paper' : 'tape'); });
        if (big) [-0.28, 0.28].forEach(function (q) { tie(k, q * L, zc, r); });
        pr.roll([farads(val), (B.volts || (c.b.rating) || 630) + ' V'], 0, 0, zc, r + 0.12, Math.min(r * 1.25, 11), { color: big ? '#9c3a2b' : '#3a2a12' }, L * 0.5, spin);
      } else if (B.style === 'wound') {
        k.add(roll([[-L / 2, 0], [-L / 2, r * 0.88], [-L / 2 + 0.7, r], [L / 2 - 0.7, r], [L / 2, r * 0.88], [L / 2, 0]], 0, zc), 'wound'); [-1, 1].forEach(function (s) { k.add(cyl('x', 0, zc, s * L / 2 - (s > 0 ? L * 0.12 : 0), s * L / 2 + (s > 0 ? 0 : L * 0.12), r + 0.12), 'woundcap'); });
        pr.roll([ohms(val), (B.watts || c.b.rating || 5) + ' W'], 0, 0, zc, r + 0.12, r * 1.3, { color: '#1c0f0b' }, L * 0.7, spin);
      } else if (B.style === 'lytic') {
        var hi = (B.volts || 0) > 120, q = hi ? 'lyticHi' : 'lyticLo';
        k.add(roll([[-L / 2, 0], [-L / 2, r * 0.7], [-L / 2 + 0.5, r * 0.96], [-L / 2 + 2, r], [-L / 2 + 3.4, r], [-L / 2 + 4, r * 0.91], [-L / 2 + 5, r], [L / 2 - 0.8, r], [L / 2, r * 0.94], [L / 2, 0]], 0, zc), q);
        k.add(cyl('x', 0, zc, -L / 2 - 0.3, -L / 2 + 0.3, r * 0.72), 'rubber'); k.add(cyl('x', 0, zc, L / 2 - 0.3, L / 2 + 0.2, r * 0.8), 'alu');
        for (i = 0; i < 3; i++) { var g = box(L * 0.12 + i * L * 0.1, -0.35 * r * 0.4, zc + r - 0.05, L * 0.12 + i * L * 0.1 + L * 0.055, 0.35 * r * 0.4, zc + r + 0.12); g.translate(0, 0, 0); k.add(g, 'stripe'); }
        if (D > 14) { tie(k, -L * 0.08, zc, r); }
        pr.roll([farads(val), Math.round(B.volts || c.b.rating || 63) + ' V'], -L * 0.18, 0, zc, r + 0.12, r * 1.25, { color: '#dfe3e8' }, L * 0.42, spin);
      } else { // a rectifier or a zener
        var red = B.style === 'zener', n2 = red ? 3 : 1, w = red ? L / 3 - 2 : L; for (i = 0; i < n2; i++) { var x0 = red ? -L / 2 + i * L / 3 + 1 : -L / 2; if (i) wire(k, [[x0 - 2, 0, zc], [x0, 0, zc]], 0.4, 'tin'); k.add(cyl('x', 0, zc, x0, x0 + w, r), red ? 'glassy' : 'black'); k.add(cyl('x', 0, zc, x0 + w * 0.78, x0 + w * 0.9, r + 0.08), red ? 'black' : 'stripe'); }
      }
      return { solid: k.done(), print: pr.done() };
      // a turned shape lying along x: [[x, r], ...]
      function roll(pts, y, z) { var g = lathe(pts.map(function (p) { return [p[0], p[1]]; }), 0, 0, seg(D / 2)); g.rotateY(PI / 2); g.translate(0, y, z); return g; }
    }
    function tie(k, x, z, r) { k.add(cyl('x', 0, z, x - 1.4, x + 1.4, r + 0.55), 'tie'); k.add(box(x - 2.2, r * 0.6, z + r * 0.62, x + 2.2, r * 0.6 + 4, z + r * 0.62 + 3), 'tie'); }

    // ---------------------------------------------------------------- cans and blocks
    function can(c) {
      var B = c.body, k = new Kit(), pr = new Print(), v = c.b && c.b.v || {}, r = B.dia / 2, H = B.h, n = B.many || 1, i, each = (v.value || 0) / n;
      for (i = 0; i < n; i++) {
        var x = (i - (n - 1) / 2) * (B.dia + 2);
        k.add(lathe([[0, 0], [0, r * 0.95], [0.8, r], [3, r], [3.6, r * 0.965], [4.6, r], [H - 1.4, r], [H - 0.3, r * 0.95], [H, r * 0.86], [H, 0]], x, 0, 34), 'lyticHi'); k.add(cyl('z', x, 0, H - 0.2, H + 0.12, r * 0.84), 'alu');
        k.add(box(x - r * 0.42, -0.35, H + 0.05, x + r * 0.42, 0.35, H + 0.2), 'dull'); k.add(box(x - 0.35, -r * 0.42, H + 0.05, x + 0.35, r * 0.42, H + 0.2), 'dull');
        if (B.dia >= 29) { k.add(cyl('z', x, 0, 1.4, 7.4, r + 0.7, null, 34, true), 'zinc'); k.add(box(x + r, -3.4, 1.4, x + r + 5, 3.4, 7.4), 'zinc'); }
        k.add(cyl('z', x, 0, H * 0.3, H * 0.3 + 0.8, r + 0.06, null, 34, true), 'stripe');
        pr.round([farads(+each.toPrecision(3)), '450 V'], x, 0, H * 0.6, r + 0.15, Math.min(H * 0.3, 12), { color: '#e2e6ea' }, r * 1.7);
      }
      return { solid: k.done(), print: pr.done(), legs: [-5, 5] };
    }
    function block(c, spin) {
      var B = c.body, k = new Kit(), pr = new Print(), v = c.b && c.b.v || {}, up = c.side === 'under' || c.body.side !== 'top';
      k.add(slab(-B.l / 2, -B.w / 2, 0.6, B.l / 2, B.w / 2, B.h, 1.4, 0.6), c.kind === 'bplus' ? 'redbox' : 'bluebox'); if (up) { turret(k, -B.legs / 2, 0, 0, TUR); turret(k, B.legs / 2, 0, 0, TUR); }
      pr.top([farads(v.value), '600 V'], 0, 0, B.h + 0.06, 7, { color: '#f1efe9' }, B.l * 0.8, spin); pr.front([farads(v.value)], 0, -B.w / 2 - 0.06, B.h * 0.55, 6, { color: '#f1efe9' }, B.l * 0.8);
      return { solid: k.done(), print: pr.done() };
    }

    // ---------------------------------------------------------------- iron
    function iron(c, name, spin) {
      // a small brass plate on whichever upright face looks to the front
      function plate(z, wide) {
        var r = ((c.r || 0) % 360 + 360) % 360, g, p = new Print(), side = r % 180 ? 1 : 0, half = (side ? B.w : B.l) * wide / 2 - 2, deep = (side ? B.l : B.w) / 2 - 3; if (!name) return;
        g = slab(-half, -6.5, 0, half, 6.5, 0.9, 1, 0.2); g.rotateX(PI / 2); g.translate(0, -deep + 0.1, z); if (r) g.rotateZ(-r * PI / 180); k.add(g, ['#d0ab66', 0.45, 0.42]); p.front(name, 0, -deep - 0.95, z, 7, { color: '#2a1f10' }, half * 1.8); var q = new T.Matrix4().makeRotationZ(-r * PI / 180), v = new T.Vector3(), base = pr.p.length / 3, i;
        for (i = 0; i < p.p.length; i += 3) { v.set(p.p[i], p.p[i + 1], p.p[i + 2]).applyMatrix4(q); pr.p.push(v.x, v.y, v.z); v.set(p.n[i], p.n[i + 1], p.n[i + 2]).transformDirection(q); pr.n.push(v.x, v.y, v.z); } p.t.forEach(function (t) { pr.t.push(t); }); p.i.forEach(function (t) { pr.i.push(t + base); });
      }
      var B = c.body, k = new Kit(), pr = new Print(), l = B.l, w = B.w, h = B.h, x = l / 2, y = w / 2, i, s;
      var feet = function (dx, dy) { [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { screw(k, a * dx, b * dy, 1.6, 2.6); }); }); };
      if (B.style === 'potted') {
        k.add(slab(-x, -y, 0, x, y, 3, 3, 0.5), 'black'); k.add(slab(-x + 3, -y + 3, 2.6, x - 3, y - 3, h, 5, 1.6), 'anthracite'); feet(x - 1.8, y - 1.8); plate(h * 0.56, 0.62);
      } else if (B.style === 'bells') {
        // laminations between two end bells, four long bolts through the lot
        var t = w * 0.4; k.add(box(-x, -t / 2, 3, x, t / 2, h), 'lam'); for (i = 0; i < 9; i++) k.add(box(-x - 0.12, -t / 2 + t * (i + 0.5) / 9 - 0.25, 3, x + 0.12, -t / 2 + t * (i + 0.5) / 9 + 0.05, h + 0.12), 'anthracite');
        [-1, 1].forEach(function (q) { var a = q > 0 ? t / 2 : -y, b = q > 0 ? y : -t / 2; var g = slab(-x + 4, a, 7, x - 4, b, h - 4, 7, 3); k.add(g, 'black'); k.add(box(-x, q > 0 ? t / 2 : -t / 2 - 1.4, 3, x, q > 0 ? t / 2 + 1.4 : -t / 2, h), 'black'); });
        [[-1, 0], [1, 0]].forEach(function (q) { k.add(slab(q[0] * (x - 7) - 7, -y, 0, q[0] * (x - 7) + 7, y, 3, 2, 0.4), 'black'); });
        [[-1, 9], [1, 9], [-1, h - 5], [1, h - 5]].forEach(function (q) { k.add(cyl('y', q[0] * (x - 5), q[1], -t / 2 - 5, t / 2 + 5, 1.9, null, 10), 'zinc'); k.add(cyl('y', q[0] * (x - 5), q[1], -t / 2 - 4.4, -t / 2 - 1.4, 3.7, null, 6), 'zinc'); k.add(cyl('y', q[0] * (x - 5), q[1], t / 2 + 1.4, t / 2 + 4.4, 3.7, null, 6), 'zinc'); });
        feet(x - 7, y - 4); if ((c.r || 0) % 360 === 0) pr.front(name, 0, -y - 0.08, h * 0.52, 7, { color: '#d9b574' }, l * 0.62);
      } else if (B.style === 'open') {
        // EI laminations with the coil showing through, in a frame with two feet
        var u = w * 0.52; k.add(slab(-x, -u / 2, 2, x, u / 2, h, 0.8, 0.3), 'lam'); for (i = 0; i < 9; i++) k.add(box(-x - 0.12, -u / 2 + u * (i + 0.5) / 9 - 0.25, 2, x + 0.12, -u / 2 + u * (i + 0.5) / 9 + 0.05, h + 0.12), 'anthracite');
        k.add(slab(-l * 0.29, -y + 1, h * 0.18, l * 0.29, y - 1, h * 0.84, 5, 1.4), 'coil'); k.add(slab(-l * 0.3, -y + 0.6, h * 0.24, l * 0.3, y - 0.6, h * 0.3, 5, 0.3), 'paper'); k.add(slab(-l * 0.3, -y + 0.6, h * 0.72, l * 0.3, y - 0.6, h * 0.78, 5, 0.3), 'paper');
        k.add(slab(-x - 5, -u * 0.36, 0, x + 5, u * 0.36, 2.2, 2, 0.3), 'zinc'); [-1, 1].forEach(function (q) { screw(k, q * (x + 1.6), 0, 2.2, 2.2); }); pr.front(name, 0, -y + 0.9, h * 0.52, 6, { color: '#3a2a12' }, l * 0.5);
      } else if (B.style === 'toroid') {
        var ro = l / 2, rm = ro * 0.62, rt = Math.min(h / 2, ro * 0.38), pts = []; for (i = 0; i <= 20; i++) { var a = i / 20 * 2 * PI; pts.push([h / 2 + 1 + Math.sin(a) * h / 2 * 0.98, rm + Math.cos(a) * rt]); } k.add(lathe(pts, 0, 0, 48), 'tape');
        k.add(cyl('z', 0, 0, h, h + 2.2, ro * 0.52, ro * 0.46, 30), 'zinc'); k.add(cyl('z', 0, 0, h + 2.2, h + 6, 4.4, null, 6), 'zinc'); pr.top(name, 0, -ro * 0.3, h + 2.3, 5, { color: '#24262a' }, ro * 0.8, spin);
      } else {
        // a strip-wound C-core: two coils side by side, the cores looped through them, a strap over the top
        var cl = l * 0.94, cw2 = w * 0.43, zc = h * 0.52; k.add(slab(-x, -y, 0, x, y, 1.8, 1.5, 0.3), 'fr4');
        [-1, 1].forEach(function (q) { k.add(slab(-cl * 0.33, q * w * 0.245 - cw2 / 2, 2.4, cl * 0.33, q * w * 0.245 + cw2 / 2, h, 5, 2.2), 'tape'); k.add(slab(-cl * 0.335, q * w * 0.245 - cw2 / 2 - 0.15, 2.3, -cl * 0.27, q * w * 0.245 + cw2 / 2 + 0.15, h + 0.12, 5, 2.2), 'paper'); k.add(slab(cl * 0.27, q * w * 0.245 - cw2 / 2 - 0.15, 2.3, cl * 0.335, q * w * 0.245 + cw2 / 2 + 0.15, h + 0.12, 5, 2.2), 'paper'); });
        s = rr(new T.Shape(), -cl / 2, -w * 0.33, cl / 2, w * 0.33, 11); s.holes.push(rr(new T.Path(), -cl / 2 + l * 0.12, -w * 0.33 + w * 0.17, cl / 2 - l * 0.12, w * 0.33 - w * 0.17, 5)); var ge = new T.ExtrudeGeometry(s, { depth: h * 0.5, bevelEnabled: false, curveSegments: 6 }); ge.translate(0, 0, zc - h * 0.25); k.add(ge, 'core');
        [-1, 1].forEach(function (q) { k.add(box(q * cl / 2 - (q > 0 ? 1.2 : 0.1), -w * 0.06, zc - h * 0.27, q * cl / 2 + (q > 0 ? 0.1 : 1.2), w * 0.06, zc + h * 0.27), 'zinc'); });
        k.add(slab(-l * 0.2, -w * 0.13, h - 0.2, l * 0.2, w * 0.13, h + 0.35, 0.8, 0.1), 'white'); pr.top(name, 0, 0, h + 0.42, 6, { color: '#26282c' }, l * 0.37, spin); feet(x - 5, y - 5);
      }
      return { solid: k.done(), print: pr.done() };
    }

    // ---------------------------------------------------------------- boards
    function sink(k, x, y, z, w, h) { // a black star of fins with a transistor bolted to it
      k.add(box(x - w * 0.42, y - 1, z, x + w * 0.42, y + 1, z + h), 'soft'); for (var i = -3; i <= 3; i++) { if (!i) continue; var u = x + i * w * 0.13, s = Math.abs(i) * 1.1; [-1, 1].forEach(function (q) { var g = box(-0.6, 0, z, 0.6, w * (0.26 + 0.03 * Math.abs(i)), z + h); g.rotateZ(q > 0 ? -i * 0.16 : PI + i * 0.16); g.translate(u, y + q * 0.8, 0); k.add(g, 'soft'); }); void s; }
      k.add(box(x - 4.6, y - 5.4, z + 1.5, x + 4.6, y - 1, z + 11), 'chip'); k.add(box(x - 4.6, y - 2.1, z + 10.5, x + 4.6, y - 1, z + 16), 'zinc');
    }
    function pcb(c, name, spin, sy) {
      var B = c.body, k = new Kit(), pr = new Print(), x = B.l / 2, y = B.w / 2, z = 1.6, id = B.module || '', H = Math.max(12, B.h - 9), i, seed = 7; for (i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) >>> 0; function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
      k.add(slab(-x, -y, 0, x, y, z, 1.5, 0.15), /heater|crc|cv|lm317/.test(id) ? 'green' : 'pcb'); [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { screw(k, a * (x - 3.2), b * (y - 3.2), z, 2.2); k.add(cyl('z', a * (x - 3.2), b * (y - 3.2), -8, 0, 2.4, null, 6), 'zinc'); }); });
      // the terminal blocks the wires go into
      var ends = {}; c.ends0.forEach(function (t) { var e = t.x < 0 ? -1 : 1; (ends[e] = ends[e] || []).push(t.y); });
      Object.keys(ends).forEach(function (e) { var n = ends[e].length, half = n * 2.55; k.add(slab(+e * (x - 4.5) - 3.8, -half, z, +e * (x - 4.5) + 3.8, half, z + 8.2, 0.5, 0.3), 'block'); ends[e].forEach(function (yy) { k.add(cyl('z', +e * (x - 4.5), sy * yy, z + 8, z + 8.4, 1.8, null, 10), 'zinc'); }); });
      // E34: a drawn mu-metal can with its lid's seam, and the damper's resistor and capacitor in front of it where there is one
      if (id === 'input-transformer') {
        var cn = B.can, cy = B.w / 2 - 2 - cn[1] / 2, cx = cn[0] / 2, ch2 = cn[1] / 2; k.add(slab(-cx, cy - ch2, z, cx, cy + ch2, z + cn[2], 4, 0.9), 'dull'); k.add(slab(-cx - 0.35, cy - ch2 - 0.35, z + 1.2, cx + 0.35, cy + ch2 + 0.35, z + 3.4, 4.3, 0.3), 'nickel');
        if (B.damped) { var dy = -B.w / 2 + 3.4; k.add(cyl('x', -8, dy, z + 2.1, 4, 1.4, null, 10), 'film'); wire(k, [[-14, dy, z], [-13.4, dy, z + 2.1], [-2.6, dy, z + 2.1], [-2, dy, z]], 0.3, 'tin', 5); k.add(slab(4, dy - 1.6, z, 11, dy + 1.6, z + 6, 0.6, 0.3), 'bluebox'); }
        pr.top(name, 0, cy, z + cn[2] + 0.06, 5.2, { color: '#26282c', weight: 500 }, cn[0] * 0.8, spin); return { solid: k.done(), print: pr.done() };
      }
      if (id === 'bridge') { for (i = 0; i < 4; i++) { k.add(cyl('y', -7 + i * 5, z + 3, -5, 5, 2.6), 'black'); k.add(cyl('y', -7 + i * 5, z + 3, 3, 4, 2.7), 'stripe'); wire(k, [[-7 + i * 5, -9, z], [-7 + i * 5, -8.6, z + 3], [-7 + i * 5, 8.6, z + 3], [-7 + i * 5, 9, z]], 0.5, 'tin'); } return { solid: k.done(), print: pr.done() }; }
      var hot = /coleman|gyrator|ccs|salas|follower|heater|cv|lm317|powerdrive/.test(id), caps = /heater|crc|coleman|salas|cv|lm317/.test(id), film = /gyrator|follower|salas|reference/.test(id);
      if (hot) sink(k, x * 0.18, y * 0.42, z, Math.min(30, B.w * 0.7), H);
      if (caps) for (i = 0; i < 2; i++) { var cr = Math.min(6.2, y * 0.3); k.add(lathe([[z, cr], [z + H * 0.55, cr], [z + H * 0.6, cr * 0.85], [z + H * 0.6, 0]], -x * 0.42 + i * (cr * 2 + 2), y * 0.42, 20), 'lyticLo'); k.add(cyl('z', -x * 0.42 + i * (cr * 2 + 2), y * 0.42, z + H * 0.6, z + H * 0.6 + 0.12, cr * 0.8), 'alu'); }
      if (film) k.add(slab(-x * 0.62, y * 0.05, z, -x * 0.02, y * 0.72, z + H * 0.62, 1, 0.5), 'bluebox');
      k.add(slab(x * 0.42, -y * 0.72, z, x * 0.42 + 9.5, -y * 0.72 + 4.8, z + 10, 0.4, 0.2), 'trim'); k.add(cyl('z', x * 0.42 + 1.6, -y * 0.72 + 2.4, z + 10, z + 10.7, 1.1, null, 10), 'brass');
      for (i = 0; i < 4; i++) { var rx = -x * 0.6 + i * x * 0.26, ry = -y * 0.42; k.add(cyl('y', rx, z + 2.1, ry - 4, ry + 4, 1.5, null, 10), rnd() < 0.5 ? 'film' : 'wound'); wire(k, [[rx, ry - 6.4, z], [rx, ry - 6, z + 2.1], [rx, ry + 6, z + 2.1], [rx, ry + 6.4, z]], 0.3, 'tin', 5); }
      pr.top(name, -x * 0.1, -y * 0.86, z + 0.06, 3.6, { color: '#d9d6cc', weight: 500 }, B.l * 0.62, spin);
      return { solid: k.done(), print: pr.done() };
    }

    // ---------------------------------------------------------------- what stands in the walls (d: which way is out, -1 the front)
    function wall(c, d, label, over, deep) {   // over: its own z runs down from the deck, so its legend is read with it turned over; deep: how much thicker than 18 mm the wall is
      var B = c.body, k = new Kit(), pr = new Print(), z = 30, y = d * B.w / 2, o = y + d * (22 + (deep || 0)), i, shape = B.shape, P = c.ends0;  // y: the wall's inner face; o: its outer one
      function out(r, a, b, paint, x, n) { k.add(cyl('y', x || 0, z, Math.min(d * a, d * b) + o, Math.max(d * a, d * b) + o, r, null, n), paint); }
      if (shape === 'rca') { out(6.6, 0, 1.6, 'gold', 0, 6); out(4.1, 1.6, 9, 'gold'); k.add(cyl('y', 0, z, Math.min(o + d * 8.8, o + d * 9.2), Math.max(o + d * 8.8, o + d * 9.2), 3.1), c.ch === 'R' ? 'red' : 'white'); k.add(cyl('y', 0, z, Math.min(y, y - d * 5), Math.max(y, y - d * 5), 5, null, 6), 'gold'); }
      else if (shape === 'posts') { [-9.5, 9.5].forEach(function (x, n) { out(5.6, 0, 3, 'black', x, 6); out(5.2, 3, 15, 'gold', x, 8); out(5.4, 14.8, 16, n ? 'black' : 'red', x); k.add(cyl('y', x, z, Math.min(y, y - d * 6), Math.max(y, y - d * 6), 4, null, 6), 'gold'); }); }
      else if (shape === 'inlet') { k.add(slab2(-25, z - 14, 25, z + 14, o, o + d * 2.4), 'black'); k.add(slab2(-12, z - 9, 12, z + 9, o + d * 2.3, o + d * 2.6), 'rubber'); [[0, 3.4], [-7, -2.4], [7, -2.4]].forEach(function (q) { k.add(box(q[0] - 1, Math.min(o, o + d * 2.9), z + q[1] - 2.6, q[0] + 1, Math.max(o, o + d * 2.9), z + q[1] + 2.6), 'brass'); }); k.add(box(-21, Math.min(y, y - d * 14), z - 12, 21, Math.max(y, y - d * 14), z + 12), 'black'); [-20.5, 20.5].forEach(function (x) { k.add(cyl('y', x, z, Math.min(o + d * 2.4, o + d * 3.4), Math.max(o + d * 2.4, o + d * 3.4), 2.2), 'zinc'); }); }
      else if (shape === 'switch') { out(7.4, 0, 2.6, 'brass', -26); out(5.4, 2.4, 2.7, 'black', -26); k.add(cyl('y', -26, z, Math.min(y, y - d * 16), Math.max(y, y - d * 16), 5.4), 'black'); out(7, 0, 1.4, 'zinc', 0, 6); k.add(box(-6.5, Math.min(y, y - d * 13), z - 6.5, 6.5, Math.max(y, y - d * 13), z + 6.5), 'red'); }
      else if (shape === 'phones') { out(8.6, 0, 2.2, 'zinc'); out(4.4, 2.1, 2.5, 'rubber'); k.add(box(-9, Math.min(y, y - d * 20), z - 7, 9, Math.max(y, y - d * 20), z + 7), 'black'); }
      else if (shape === 'socket2') { out(11, 0, 2.6, 'zinc'); out(8.4, 2.4, 3, 'black'); [-4, 4].forEach(function (x) { k.add(cyl('y', x, z, Math.min(o + d * 2.8, o + d * 5), Math.max(o + d * 2.8, o + d * 5), 1.4, null, 10), 'gold'); }); k.add(cyl('y', 0, z, Math.min(y, y - d * 9), Math.max(y, y - d * 9), 9), 'black'); }
      else if (shape === 'plug') { // the umbilical's: a round connector in the wall, its mate screwed on, the cable's boot
        out(14, 0, 2, 'zinc'); out(12, 1.8, 7, 'dull', 0, 6); out(11, 6.8, 24, 'black'); out(11.6, 10, 18, 'zinc', 0, 30); out(8, 24, 38, 'rubber'); k.add(box(-B.l / 2 + 4, Math.min(y, y - d * 7), z - 13, B.l / 2 - 4, Math.max(y, y - d * 7), z + 9), 'black'); }
      else if (shape === 'pot') { // the element's cans behind the panel; the knob is drawn apart, since it turns
        var len = B.len || 30, gn = B.gangs || 2; for (i = 0; i < gn; i++) k.add(cyl('y', 0, z, Math.min(y - d * (4 + i * 11), y - d * (13 + i * 11)), Math.max(y - d * (4 + i * 11), y - d * (13 + i * 11)), B.dia / 2, null, 30), i % 2 ? 'steel' : 'alu'); k.add(box(-B.dia / 2, Math.min(y, y - d * 4), z - B.dia / 2, B.dia / 2, Math.max(y, y - d * 4), z + B.dia / 2), 'fr4'); k.add(cyl('y', 0, z, Math.min(y, o + d * 8), Math.max(y, o + d * 8), 3, null, 14), 'brass'); void len; }
      P.forEach(function (t) { k.add(box(t.x - 1.3, Math.min(t.y, y - d * 3), t.z - 0.4, t.x + 1.3, Math.max(t.y, y - d * 3), t.z + 0.4), 'tin'); });
      if (label) pr.front(label, 0, o + d * 0.12, z - 19 * 1, 4.4, { color: '#cfc9bb', weight: 500 }, 60, d < 0 ? 1 : -1, over);
      return { solid: k.done(), print: pr.done(), knob: shape === 'pot' ? [0, o + d * 2, z] : null, lever: shape === 'switch' ? [0, o + d * 1.4, z, d] : null, jewel: shape === 'switch' ? [-26, o + d * 2.6, z] : null };
      function slab2(x0, z0, x1, z1, a, b) { var g = slab(x0, z0, 0, x1, z1, Math.abs(b - a), 3, 0.4); g.rotateX(PI / 2); g.translate(0, Math.max(a, b), 0); return g; }
    }
    // a volume control under the deck, seen from below: its gangs, one behind the other, and a row of lugs to each
    function potdeck(c) {
      var B = c.body, k = new Kit(), n = B.gangs || 2, i; k.add(cyl('z', 0, 0, 0, 2.4, 9, null, 6), 'zinc'); for (i = 0; i < n; i++) { k.add(cyl('z', 0, 0, 2.4 + i * 13, 13.4 + i * 13, B.dia / 2, null, 36), i % 2 ? 'steel' : 'alu'); k.add(box(-B.dia * 0.42, B.dia / 2 - 3, 5 + i * 13, B.dia * 0.42, B.dia / 2 + 2.5, 11 + i * 13), 'fr4'); }
      c.ends0.forEach(function (t) { k.add(box(t.x - 1.2, Math.min(t.y, 0) ? t.y : B.dia / 2, t.z - 0.4, t.x + 1.2, Math.min(t.y, 0) ? -B.dia / 2 : t.y, t.z + 0.4), 'tin'); blob(k, t.x, t.y, t.z, 1.5); }); return { solid: k.done(), print: null, top: true };
    }
    function trim(c) { var B = c.body, k = new Kit(); k.add(slab(-5, -2.6, 1, 5, 2.6, 10.5, 0.5, 0.2), 'trim'); k.add(cyl('z', -3.4, 0, 10.5, 11.2, 1.1, null, 10), 'brass'); c.ends0.forEach(function (t) { turret(k, t.x, 0, 0, 5.5); }); void B; return { solid: k.done(), print: null }; }
    function humpot(c) { var B = c.body, k = new Kit(); k.add(cyl('z', 0, 0, 0, 9, B.dia / 2), 'black'); k.add(cyl('z', 0, 0, 9, 9.6, B.dia / 2 - 2), 'copper'); c.ends0.forEach(function (t) { k.add(box(t.x - 1.2, 8, 3, t.x + 1.2, 12.6, 3.6), 'tin'); }); return { solid: k.done(), print: null }; }

    return { T: T, Kit: Kit, Print: Print, ink: ink, wipe: wipe, full: function () { return full; }, used: function () { return (sy + rowH) / SHEET; }, tex: tex, solid: solid, solidMat: solidMat, print: print, glass: glass, bulb: bulb, M: M, cyl: cyl, box: box, slab: slab, lathe: lathe, rr: rr, wire: wire, screw: screw, turret: turret, blob: blob,
             valve: valve, axial: axial, can: can, block: block, iron: iron, pcb: pcb, wall: wall, potdeck: potdeck, trim: trim, humpot: humpot, ohms: ohms, farads: farads };
  };
  root.Parts3D.PAINT = M;
})(typeof self !== 'undefined' ? self : this);
