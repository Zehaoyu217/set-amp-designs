/* SET amp designs: the 3D bench (GAME.md section 27). A build stands on a workbench as the thing it would be: a deck in a
   hardwood frame, valves and iron on top, the wiring underneath, every part the size its maker says and every wire
   ending on a terminal. Two arms come in from the sides and roll it over to work underneath; its layers pull apart.
   What to draw comes from app/game/physical.js, how each part looks from app/views/parts3d.js; this file is the room,
   the light, the wires, the camera and the hands. It draws only when something moves.
   Bench3D.load(then, fail) fetches three.js (app/vendor/three.js) the first time; Bench3D.open(host, opts) -> bench.
   In the browser window.Bench3D. Code licence: MIT. */
(function (root) {
  'use strict';
  var PI = Math.PI, DEG = PI / 180, PLATE = 3, waiting = null;
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function ease(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function toward(a, b, k) { return a + (b - a) * k; }

  // three.js, fetched once, when the bench is first opened
  function load(then, fail) {
    if (root.THREE) { setTimeout(function () { then(root.THREE); }, 0); return; }   // never before the caller is done, first time or not
    if (waiting) { waiting.push([then, fail]); return; }
    waiting = [[then, fail]]; var s = document.createElement('script'); s.src = 'app/vendor/three.js';
    s.onload = function () { var w = waiting; waiting = null; w.forEach(function (f) { f[0](root.THREE); }); };
    s.onerror = function () { var w = waiting; waiting = null; w.forEach(function (f) { if (f[1]) f[1](); }); };
    document.head.appendChild(s);
  }

  // chassis wiring colours, a shade quieter than the wire on the reel
  var INK = { gnd: '#2e3135', mains: '#9aa0a6', hvac: '#d06a52', hv: '#e2452f', plate: '#3b78d6', heat: '#8f5a35', heat2: '#3a3b3e', cath: '#eebd2c', screen: '#f08a2c', grid: '#36a85c', sig: '#efece3', out: '#f3f0e7', bias: '#9366d2' };

  function open(host, o) {
    var T = root.THREE, Ph = root.Physical; o = o || {};
    var small = Math.min(root.innerWidth || 1000, root.innerHeight || 1000) < 620, renderer;
    renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: !!o.bare });   // bare: the amplifier alone, on whatever the page has behind it
    renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2)); var canvas = renderer.domElement; canvas.className = 'b3-canvas'; canvas.setAttribute('aria-hidden', 'true'); host.appendChild(canvas);
    var K = root.Parts3D(T, { low: small, sheet: small ? 1024 : 2048 });

    // ------------------------------------------------------------------ the room
    var scene = new T.Scene(), BG = new T.Color('#101113'); if (!o.bare) scene.background = BG;
    var camera = new T.PerspectiveCamera(30, 1, 20, 9000);
    (function () { // soft panels in a dark room, for metal and glass to reflect
      var s = new T.Scene(), add = function (w, h, p, k, c) { var m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(p[0], p[1], p[2]); m.lookAt(0, 0, 0); s.add(m); };
      s.add(new T.Mesh(new T.BoxGeometry(14, 14, 14), new T.MeshBasicMaterial({ color: '#2a2b2f', side: T.BackSide })));
      add(5, 3.4, [-4.6, 5, 3.4], 7, '#ffe9cf'); add(2.4, 5, [6, 2.4, 1.4], 2.2, '#e2e8f4'); add(8, 1.6, [0, 5.6, -4.4], 3.2, '#ffffff'); add(9, 2.4, [0, 1.6, 6.2], 2.4, '#fff4e6'); add(5, 5, [0, 6.6, 0], 1.1, '#ffffff');
      var pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, 0.035).texture; scene.environmentIntensity = 0.85; pm.dispose();
    })();
    var key = new T.DirectionalLight('#ffe9d0', 2.7); key.position.set(-360, 760, 420); key.castShadow = true; key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.6; key.shadow.radius = 4;
    var rim = new T.DirectionalLight('#d6deef', 0.9); rim.position.set(420, 380, -520); var hemi = new T.HemisphereLight('#f3f0ea', '#26272b', 0.5); scene.add(key, key.target, rim, hemi);

    var world = new T.Group(); world.rotation.x = -PI / 2; scene.add(world);        // model axes: x right, y back, z up, millimetres
    function canvasTex(w, h, draw, rep) { var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; } return t; }
    function rnd(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
    // hardwood: long dark pores over slow bands of colour
    function wood(base, dark, light, seed, w, h) {
      return canvasTex(w || 1024, h || 128, function (g, W1, H1) {
        var r = rnd(seed), i, y; g.fillStyle = base; g.fillRect(0, 0, W1, H1);
        for (i = 0; i < 46; i++) { y = r() * H1; g.globalAlpha = 0.05 + r() * 0.11; g.strokeStyle = r() < 0.55 ? dark : light; g.lineWidth = 1 + r() * 7; g.beginPath(); g.moveTo(0, y); var a = r() * 7, f = 0.002 + r() * 0.004, p = r() * 9; for (var x = 0; x <= W1; x += 16) g.lineTo(x, y + Math.sin(x * f + p) * a); g.stroke(); }
        g.globalAlpha = 1; for (i = 0; i < 900; i++) { y = r() * H1; var x0 = r() * W1, l = 8 + r() * 46; g.globalAlpha = 0.16 + r() * 0.3; g.strokeStyle = dark; g.lineWidth = 0.5 + r() * 0.7; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + l, y + (r() - 0.5) * 1.2); g.stroke(); }
        g.globalAlpha = 1;
      }, true);
    }
    var brush = canvasTex(256, 256, function (g) { var r = rnd(5); g.fillStyle = '#c9c9c9'; g.fillRect(0, 0, 256, 256); for (var i = 0; i < 2600; i++) { var v = 170 + Math.round(r() * 80); g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',.35)'; g.fillRect(r() * 256 - 40, r() * 256, 30 + r() * 120, 1); } }, true);

    // the bench top, a pool of light on it, and a steel rule: 300 mm, so nothing needs a scale
    var bench = new T.Group(); world.add(bench);
    if (o.bare) { var catcher = new T.Mesh(new T.PlaneGeometry(4000, 4000), new T.ShadowMaterial({ opacity: 0.5 })); catcher.receiveShadow = true; bench.add(catcher); }
    else (function () {
      var t = wood('#211b18', '#0d0a09', '#352b25', 11, 1024, 1024); t.repeat.set(5, 5);
      var top = new T.Mesh(new T.PlaneGeometry(5200, 5200), new T.MeshStandardMaterial({ map: t, color: '#8d857e', roughness: 0.68, metalness: 0, envMapIntensity: 0.22 })); top.receiveShadow = true; bench.add(top);
      var fade = new T.Mesh(new T.PlaneGeometry(5200, 5200), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, map: canvasTex(512, 512, function (g) { var q = g.createRadialGradient(256, 256, 26, 256, 256, 150); q.addColorStop(0, 'rgba(16,17,19,0)'); q.addColorStop(0.4, 'rgba(16,17,19,.42)'); q.addColorStop(1, 'rgba(16,17,19,1)'); g.fillStyle = q; g.fillRect(0, 0, 512, 512); }) })); fade.position.z = 0.4; fade.renderOrder = 1; bench.add(fade); bench.fade = fade;
      var rule = canvasTex(2048, 170, function (g, W1, H1) {
        g.fillStyle = '#b9bcbf'; g.fillRect(0, 0, W1, H1); var r = rnd(3), i; for (i = 0; i < 1600; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.05)'; g.fillRect(r() * W1, r() * H1, 40 + r() * 200, 1); }
        g.fillStyle = '#17181a'; g.textAlign = 'center'; g.font = '600 34px "Avenir Next","Century Gothic",sans-serif'; var s = W1 / 312; for (i = 0; i <= 300; i++) { var x = (i + 6) * s, l = i % 10 === 0 ? 62 : i % 5 === 0 ? 46 : 30; g.fillRect(x - 0.9, 0, 1.8, l); if (i % 10 === 0 && i) g.fillText(String(i), x, 100); } g.textAlign = 'left'; g.font = '500 26px "Avenir Next","Century Gothic",sans-serif'; g.fillText('mm', 26, 148);
      });
      var rb = new T.Mesh(new T.BoxGeometry(312, 26, 1), [0, 0, 0, 0, 1, 0].map(function (q) { return q ? new T.MeshStandardMaterial({ map: rule, metalness: 0.55, roughness: 0.36 }) : new T.MeshStandardMaterial({ color: '#9ea2a6', metalness: 1, roughness: 0.4 }); })); rb.castShadow = rb.receiveShadow = true; bench.add(rb); bench.rule = rb;
    })();

    // ------------------------------------------------------------------ the chassis, and the arms that turn it
    var lift = new T.Group(), body = new T.Group(); world.add(lift); lift.add(body);   // lift: where it is held; body: its own axes, the deck's top at z = 0
    var gTop = new T.Group(), gDeck = new T.Group(), gFrame = new T.Group(), gUnder = new T.Group(), gBoards = new T.Group(), gWires = new T.Group(), gCable = new T.Group(), gLink = new T.Group(); body.add(gDeck, gFrame, gTop, gUnder, gBoards, gWires, gCable, gLink);
    var arms = new T.Group(); world.add(arms); arms.visible = false;
    // FRAME: how far the chassis reaches beyond the deck, FRONT at the front; BODY and FACE: how far its walls do, which the sockets and knobs sit in
    var PIV = -26, FRAME = 18, FRONT = 18, BODY = 18, FACE = 18, STONE = false, FOOT = 7, H0 = 72, IN = false;   // IN: built inside a case, which stands on what was the deck's outside; H0 is then its walls' height
    var deckTop = new T.MeshStandardMaterial({ color: '#474c52', metalness: 0.8, roughness: 0.46, map: brush }), deckUnder = new T.MeshStandardMaterial({ color: '#c4c8cb', metalness: 0.9, roughness: 0.4, map: brush }), deckEdge = new T.MeshStandardMaterial({ color: '#8d9195', metalness: 1, roughness: 0.4 });
    var frameMat = new T.MeshStandardMaterial({ roughness: 0.46, metalness: 0 }), grain = {};
    // what a chassis can be made of: hardwoods by their colours, or aluminium; and what the deck is finished in
    var WOODS = { walnut: ['#4b2f20', '#1d110b', '#7a5236', 21], wenge: ['#2a1b14', '#0f0906', '#5a4232', 33], oak: ['#947148', '#5a4124', '#bd9a68', 45], ebony: ['#17130f', '#070504', '#332821', 57], cherry: ['#5e3a26', '#321a0f', '#805641', 69] };
    var PALE = { steel: 1, cream: 1, stone: 1, copper: 1 };   // decks that are written on in dark
    var DECKS = { graphite: ['#474c52', 0.8, 0.46], steel: ['#b4b8bb', 0.95, 0.34], black: ['#1c1e21', 0.55, 0.5], copper: ['#b9724a', 0.95, 0.36], cream: ['#c9bfa4', 0.05, 0.55], stone: ['#ffffff', 0, 0.72] };
    /* The Plinth 45's own finishes, as this site's first amplifier wears them (src/10-base.js): honed stone, pale with dark
       blotches and light specks, 320 mm to a tile; and crinkle paint, a bump about a millimetre in grain. Made when first worn. */
    var stoneT = null, crinkM = null, SLAB = 10, OVER = 12;
    function lattice(seed, px, py) { var r = rnd(seed), g = [], i; for (i = 0; i < px * py; i++) g.push(r()); return function (x, y) { var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, a = xi % px, b = (xi + 1) % px, c = yi % py * px, d = (yi + 1) % py * px; fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy); return (g[a + c] * (1 - fx) + g[b + c] * fx) * (1 - fy) + (g[a + d] * (1 - fx) + g[b + d] * fx) * fy; }; }
    function pixels(N, f) { var t = canvasTex(N, N, function (g) { var im = g.createImageData(N, N), d = im.data, q = [0, 0, 0]; for (var i = 0; i < N * N; i++) { f(i % N / N, Math.floor(i / N) / N, q); d[4 * i] = q[0]; d[4 * i + 1] = q[1]; d[4 * i + 2] = q[2]; d[4 * i + 3] = 255; } g.putImageData(im, 0, 0); }, true); t.colorSpace = ''; return t; }
    function stoneTex() {
      if (stoneT) return stoneT; var a = new T.Color('#c3c2bd'), b = new T.Color('#454542'), l = new T.Color('#ecebe6'), n1 = lattice(11, 6, 11), n2 = lattice(23, 13, 22), n3 = lattice(37, 27, 44), n4 = lattice(41, 64, 64), r = rnd(5), k = ['r', 'g', 'b'];
      stoneT = pixels(small ? 256 : 512, function (u, v, q) { var n = n1(u * 6, v * 11) * 0.45 + n2(u * 13, v * 22) * 0.33 + n3(u * 27, v * 44) * 0.22, m = smooth(clamp((n - 0.47) / 0.1, 0, 1)) * 0.86, grit = (n4(u * 64, v * 64) - 0.5) * 0.07, s = r(); for (var i = 0; i < 3; i++) { var c = a[k[i]] + (b[k[i]] - a[k[i]]) * m + grit; if (s < 0.014) c += (l[k[i]] - c) * 0.8; else if (s < 0.02) c *= 0.6; q[i] = Math.round(255 * clamp(c, 0, 1)); } });
      stoneT.repeat.set(90 / 320, 90 / 320); return stoneT;
    }
    function crinkle() {
      if (crinkM) return crinkM; var n1 = lattice(3, 44, 44), n2 = lattice(9, 90, 90), t = pixels(256, function (u, v, q) { q[0] = q[1] = q[2] = Math.round(255 * (n1(u * 44, v * 44) * 0.65 + n2(u * 90, v * 90) * 0.35)); });
      return crinkM = new T.MeshStandardMaterial({ color: '#1b1e24', roughness: 0.88, metalness: 0.08, bumpMap: t, bumpScale: 1.6 });
    }
    function dress(L) {
      L = L || {}; STONE = L.frame === 'plinth'; var f = WOODS[L.frame] || STONE || L.frame === 'aluminium' ? L.frame : 'walnut', d = DECKS[L.deck] || DECKS.graphite, map = L.deck === 'stone' ? stoneTex() : brush;
      // a plinth: thin walls, and a slab that overhangs them by 12 mm all round
      BODY = FACE = STONE ? (IN ? 18 : 6) : L.wide ? 46 : 18; FRAME = FRONT = BODY + (STONE && !IN ? OVER : 0);
      if (deckTop.map !== map) { deckTop.map = map; deckTop.needsUpdate = true; } deckTop.color.set(d[0]); deckTop.metalness = d[1]; deckTop.roughness = d[2]; if (STONE) return f;
      // the aluminium is brushed: polished, its upright sides would only mirror the dark bench and read as dark wood
      if (f === 'aluminium') { frameMat.map = brush; frameMat.color.set('#bac4ce'); frameMat.metalness = 0.6; frameMat.roughness = 0.48; } else { frameMat.map = grain[f] || (grain[f] = wood.apply(null, WOODS[f])); frameMat.color.set('#ffffff'); frameMat.metalness = 0; frameMat.roughness = 0.46; } frameMat.needsUpdate = true; return f;
    }
    // expanded copper: one diamond to a tile of 7 by 4 mm, clear between its strands
    var gauzeM = null;
    function gauze() { return gauzeM || (gauzeM = new T.MeshStandardMaterial({ color: '#f2a478', metalness: 0.35, roughness: 0.4, transparent: true, side: T.DoubleSide, depthWrite: false, map: canvasTex(112, 64, function (g, w, h) { g.clearRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 11; g.lineJoin = 'round'; g.beginPath(); [[0, 0], [w, 0], [0, h], [w, h]].forEach(function (c) { g.moveTo(c[0] - w / 2, c[1]); g.lineTo(c[0], c[1] - h / 2); g.lineTo(c[0] + w / 2, c[1]); g.lineTo(c[0], c[1] + h / 2); g.closePath(); }); g.stroke(); }, true) })); }
    // dims: the amplifier's deck; x0 to x1 all that stands on the bench, frames and all; boxes: one deck, or the supply's beside it
    var brassM = K.solidMat(), dims = { w: 0, d: 0, x0: 0, x1: 0, cx: 0, boxes: [] };
    function clear(g) { while (g.children.length) { var c = g.children[0]; g.remove(c); c.traverse(function (m) { if (m.geometry && !m.userData.shared) m.geometry.dispose(); }); } }
    function mesh(geo, mat, cast) { var m = new T.Mesh(geo, mat); m.castShadow = cast !== false; m.receiveShadow = true; return m; }

    // the plate, with the holes that were really cut in it
    function plateOf(m) {
      (gDeck.plates || []).forEach(function (p) { gDeck.remove(p); p.geometry.dispose(); }); gDeck.plates = m.boxes.map(function (b, k) { return onePlate(m, b, k); });
    }
    function onePlate(m, box, bk) {
      var W = box.w, D = box.d, shut = bk && LID, slab = STONE && !IN && !shut, s = slab ? K.rr(new T.Shape(), box.x - W / 2 - FRAME, -D / 2 - FRONT, box.x + W / 2 + FRAME, D / 2 + FRAME, 2) : K.rr(new T.Shape(), box.x - W / 2, -D / 2, box.x + W / 2, D / 2, 3), well = slab && !bk ? m.well : null; if (well) s.holes.push(hole(well)); if (slab || shut) vents(m, box, bk).forEach(function (v) { s.holes.push(K.rr(new T.Path(), v[0] - 1.75, v[1], v[0] + 1.75, v[2], 1.7)); });
      m.parts.forEach(function (c) {
        if (c.box !== bk || (c.side !== 'top' && !c.holes)) return; var h = new T.Path();
        if (c.type === 'valve' || c.gas) { h.absarc(c.x, c.y, wide1(c), 0, 2 * PI, false); s.holes.push(h); c.ends.forEach(function (t) { if (!t.tip) return; var u = new T.Path(); u.absarc(t.x, t.y, 3, 0, 2 * PI, false); s.holes.push(u); }); }
        else if (c.body.shape === 'can') { h.absarc(c.x, c.y, Math.min(9, c.body.dia / 2 - 3), 0, 2 * PI, false); s.holes.push(h); }
        else if (c.body.shape === 'iron') Ph.shade(c, c.x, c.y, c.r).forEach(function (b) { var p = new T.Path(); K.rr(p, b.x0, b.y0, b.x1, b.y1, 4); s.holes.push(p); });
      });
      var g = new T.ExtrudeGeometry(s, { depth: PLATE - 0.5, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25, bevelSegments: 1, curveSegments: 14 }); g.translate(0, 0, -PLATE + 0.25);
      var uv = g.attributes.uv; for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 90, uv.getY(i) / 90);
      // the caps of an extrusion come first: its lower face looks down, its upper one up; painted apart
      var nz = g.attributes.normal, idx = [[], [], []], P = g.attributes.position; for (i = 0; i < P.count; i += 3) { var n = nz.getZ(i); idx[n > 0.9 ? 0 : n < -0.9 ? 1 : 2].push(i, i + 1, i + 2); }
      g.setIndex(idx[0].concat(idx[1], idx[2])); g.clearGroups(); g.addGroup(0, idx[0].length, 0); g.addGroup(idx[0].length, idx[1].length, 1); g.addGroup(idx[0].length + idx[1].length, idx[2].length, 2);
      var plate = mesh(g, shut ? [deckUnder, deckUnder, deckEdge] : [deckTop, deckUnder, deckEdge]); if (shut) gDeck.add(lid(m, box)); gDeck.add(plate); if (slab) gDeck.add(skirt(box, well)); return plate;
    }
    // how wide a valve's hole is: its socket's, or the well a sunk one stands in
    function wide1(c) { return c.body.sunk ? Math.max(c.body.dia, c.body.socket.body) / 2 + 2 : c.body.socket.hole / 2; }
    // slots for the warm air: along the back of a closed supply, and between two covers
    function vents(m, box, bk) {
      var o = [], x, C = m.parts.filter(function (c) { return c.box === bk && c.side === 'top' && c.body.cover; }).sort(function (a, b) { return a.x - b.x; }); if (bk) { if (m.parts.some(function (c) { return c.box === bk && c.side === 'top'; })) return o; for (x = -box.w / 2 + 18; x <= box.w / 2 - 17; x += 7.5) o.push([box.x + x, box.d / 2 - 38, box.d / 2 - 6]); return o; }
      if (C.length === 2 && C[1].x - C[0].x - C[0].body.cover[0] > 26) for (x = -1; x < 2; x++) o.push([(C[0].x + C[1].x) / 2 + 7.5 * x, C[0].y - 20, C[0].y + 20]); return o;
    }
    // crinkle paint on a solid of its own: its grain runs on over the edges
    function painted(g) { var P = g.attributes.position, N = g.attributes.normal, u = g.attributes.uv, i; for (i = 0; i < P.count; i++) { var x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = Math.abs(N.getX(i)), nz = Math.abs(N.getZ(i)); u.setXY(i, (nx > 0.7 ? y : x) / 36, (nz > 0.7 ? y : z) / 36); } return g; }
    var coverM = null; function coverMat() { return coverM || (coverM = crinkle().clone()); }
    function hole(b) { return K.rr(new T.Path(), b.x0, b.y0, b.x1, b.y1, 6); }
    function lid(m, box) {
      var w = box.w / 2 + BODY, d = box.d / 2 + BODY, s = K.rr(new T.Shape(), box.x - w, -d, box.x + w, d, 2); vents(m, box, 1).forEach(function (v) { s.holes.push(K.rr(new T.Path(), v[0] - 1.75, v[1], v[0] + 1.75, v[2], 1.7)); });
      var g = new T.ExtrudeGeometry(s, { depth: SLAB, bevelEnabled: false, curveSegments: 6 }), P = g.attributes.position, N = g.attributes.normal, u = g.attributes.uv, i; for (i = 0; i < P.count; i++) { var z = P.getZ(i) - SLAB; u.setXY(i, (P.getX(i) - N.getX(i) * z) / 90, (P.getY(i) - N.getY(i) * z) / 90); } g.translate(0, 0, LID - SLAB); return mesh(g, deckTop);
    }
    // the edge of the slab: ten millimetres of it, its figure running on from the top and down the side
    function skirt(box, well) {
      var x0 = box.x - box.w / 2 - FRAME - 0.3, x1 = box.x + box.w / 2 + FRAME + 0.3, y0 = -box.d / 2 - FRONT - 0.3, y1 = box.d / 2 + FRAME + 0.3, s = K.rr(new T.Shape(), x0, y0, x1, y1, 2.3); s.holes.push(K.rr(new T.Path(), box.x - box.w / 2, -box.d / 2, box.x + box.w / 2, box.d / 2, 3)); if (well) s.holes.push(hole(well));
      var g = new T.ExtrudeGeometry(s, { depth: SLAB - 0.3, bevelEnabled: false, curveSegments: 6 }), P = g.attributes.position, N = g.attributes.normal, u = g.attributes.uv, i; g.translate(0, 0, -SLAB);
      for (i = 0; i < P.count; i++) { var z = P.getZ(i); u.setXY(i, (P.getX(i) - N.getX(i) * z) / 90, (P.getY(i) - N.getY(i) * z) / 90); } return mesh(g, deckTop);
    }

    // ------------------------------------------------------------------ the meters: what each output valve draws, in a black well
    var meters = [], faces = {}, FULL = [5, 10, 20, 50, 100, 200, 300, 500, 1000];
    function face(full) {
      if (faces[full]) return faces[full]; var t = canvasTex(256, 256, function (g) {
        g.fillStyle = '#efe7d2'; g.fillRect(0, 0, 256, 256); g.translate(128, 176); g.strokeStyle = g.fillStyle = '#1d1a15'; g.textAlign = 'center'; g.font = '600 22px "Avenir Next","Century Gothic",sans-serif'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, 96, -140 * DEG, -40 * DEG); g.stroke();
        for (var i = 0; i <= 10; i++) { var a = (-140 + 10 * i) * DEG, b = i % 5 ? 104 : 112; g.beginPath(); g.moveTo(96 * Math.cos(a), 96 * Math.sin(a)); g.lineTo(b * Math.cos(a), b * Math.sin(a)); g.stroke(); if (!(i % 5)) g.fillText(String(full * i / 10), 131 * Math.cos(a), 131 * Math.sin(a) + 7); } g.font = '500 24px "Avenir Next","Century Gothic",sans-serif'; g.fillText('mA', 0, -44);
      }); return faces[full] = new T.MeshStandardMaterial({ map: t, roughness: 0.32, metalness: 0, emissive: '#ffdcaa', emissiveMap: t, emissiveIntensity: 0 });
    }
    function scale(e, mA) { var f = FULL.filter(function (q) { return q >= 1.15 * mA; })[0] || 1000; if (f !== e.full) { e.full = f; e.face.material = face(f); } }
    function dials(m) {
      meters = []; var w = STONE && !IN ? m.well : null; if (!w) return; var k = new K.Kit(), y = w.y, pr = new K.Print(), ink = { color: '#d8d4ca', weight: 600 }, pot = m.parts.filter(function (c) { return c.wall === 'deck'; })[0], i;
      k.add(K.box(w.x0 - 1, w.y0 - 1, -3.6, w.x1 + 1, w.y1 + 1, -2.2), ['#121315', 0.35, 0.55]); [[w.x0 - 1, w.y0 - 1, w.x0, w.y1 + 1], [w.x1, w.y0 - 1, w.x1 + 1, w.y1 + 1], [w.x0, w.y0 - 1, w.x1, w.y0], [w.x0, w.y1, w.x1, w.y1 + 1]].forEach(function (q) { k.add(K.box(q[0], q[1], -4.6, q[2], q[3], -3), ['#121315', 0.35, 0.55]); });
      // the hands' words, as on the saved amplifier: engraved on the floor of the well
      var L = m.meters.length; m.meters.forEach(function (q, n) { pr.top(L === 2 ? 'CURRENT ' + (n ? 'R' : 'L') : 'CURRENT', q.x, y - 27.5, -2.1, 3.3, ink, 34); }); if (pot) { pr.top('VOLUME', pot.x, y - 27.5, -2.1, 3.3, ink, 34); for (i = 0; i <= 48; i++) { var a = (-240 + i * 300 / 48 + 30) * DEG, q0 = 18.5, q1 = i % 8 ? 20 : 21.4, t = K.box(-0.17, q0, -2.25, 0.17, q1, -2.05); t.rotateZ(a + 0); t.translate(pot.x, pot.y, 0); k.add(t, 'cream'); } }
      m.meters.forEach(function (q) {
        k.add(K.lathe([[-2.3, 20], [0.2, 20], [1.4, 19], [1.4, 17.2], [0, 16.8], [0, 0]], q.x, y, 44), ['#0f1011', 0.4, 0.36]); if (!IN) k.add(K.cyl('z', q.x, y, -36, -4, 16, null, 28), 'black'); var f = new T.Mesh(new T.CircleGeometry(16.9, 44), face(50)), n = new K.Kit(), e = { id: q.id, face: f, full: 50, own: q.mA }; f.position.set(q.x, y, 0.1); f.receiveShadow = true;
        n.add(K.box(-0.3, -2.3, 0.6, 0.3, 13.6, 0.9), ['#a8322a', 0, 0.5]); n.add(K.cyl('z', 0, 0, 0.2, 1.3, 2), 'black'); e.needle = mesh(n.done(), K.solid, false); e.needle.position.set(q.x, y - 6.3, 0); e.needle.rotation.z = 50 * DEG; scale(e, q.mA); gDeck.add(f, e.needle); meters.push(e);
      });
      if (m.name) pr.top(m.name, 0, -dims.d / 2 - FRONT + 8, 0.12, 4.6, { color: '#6f6e69', weight: 600 }, 150); gDeck.add(mesh(k.done(), K.solid)); var pg = pr.done(); if (pg) { var pm = new T.Mesh(pg, K.print); pm.renderOrder = 2; gDeck.add(pm); }
    }
    // the rule lies in front, to the right of the bench's own tools; on a narrow screen a little to the left, where it is all in sight
    function ruler() { var r = bench.rule, f1 = IN ? -1 : 1; if (!r || !dims.d) return; r.position.set(f1 * (host.clientWidth > 700 ? Math.max(0, dims.w / 2 + FRAME - 156) : -40), f1 * (-dims.d / 2 - (IN ? FRAME : FRONT) - 46), 0.6); r.rotation.z = IN ? PI : 0; }
    var cupM = new T.MeshStandardMaterial({ color: '#101113', roughness: 0.55, metalness: 0.2, side: T.DoubleSide }), jewels = [], JACKS = null, LID = 0;   // LID: how far a closed supply's lid stands over the plate its parts hang from
    // the front of a plinth: a green light between the sockets; and on the supply a black inset with its light and its switch
    function stoneFront(k, np, box, bk, m) {
      var y = -box.d / 2 - BODY, z = -30, up = bk && LID ? 16 : 0, here = m.parts.filter(function (c) { return c.box === bk && c.wall === 'front'; }), sw = here.filter(function (c) { return c.type === 'switch'; })[0], word = { color: '#cfccc3', weight: 600 };
      if (sw && bk) { void up; k.add(K.slab(-36, -21, 0, 36, 21, 0.8, 5, 0.2).rotateX(PI / 2).translate(sw.x - 13, y - 0.05, z), ['#121315', 0.35, 0.5]); np.front('STATUS', sw.x - 26, y - 1, z - 14, 2.9, word, 24); np.front('POWER', sw.x, y - 1, z - 14, 2.9, word, 24); np.front('SUPPLY', box.x, y - 0.12, -H0 + 13, 3.4, { color: '#8c8a84', weight: 600 }, 60); return; }
      if (bk || sw) return; if (JACKS) { k.add(K.cyl('y', box.x + 40, z, y - 2.2, y, 8.6), 'zinc'); k.add(K.cyl('y', box.x + 40, z, y - 2.5, y - 2.1, 4.4), 'rubber'); k.add(K.box(box.x + 31, y + BODY, z - 7, box.x + 49, y + BODY + 20, z + 7), 'black'); np.front(JACKS[1], box.x + 40, y - 0.12, z - 19, 4.4, { color: '#cfc9bb', weight: 500 }, 60); }
      k.add(K.cyl('y', box.x, z, y - 1.6, y, 5.2, null, 6), 'zinc'); np.front('STATUS', box.x, y - 0.12, z - 16, 3.2, { color: '#8c8a84', weight: 600 }, 30);
      var g = new T.SphereGeometry(3.7, 20, 12, 0, 2 * PI, 0, PI / 2); g.scale(1, 0.8, 1); var j = mesh(g, new T.MeshStandardMaterial({ color: '#1f8a58', roughness: 0.18, metalness: 0, emissive: '#26d07c', emissiveIntensity: 0.05 }), false); j.rotation.x = PI; j.position.set(box.x, y - 1.6, z); gFrame.add(j); jewels.push(j);
    }
    function chassis(m) {
      IN = !!m.inside; H0 = IN ? m.wall + 3 : 72; var made = dress(m.look), D = m.chassis.d, B = m.boxes, two = B[1], x0 = -B[0].w / 2 - FRAME, x1 = B[B.length - 1].x + B[B.length - 1].w / 2 + FRAME; clear(gDeck); gDeck.plates = null; clear(gFrame); jewels = []; JACKS = STONE && !IN && m.jacks || null; LID = STONE && !IN && B[1] && !m.parts.some(function (c) { return c.box && c.side === 'top'; }) ? 40 : 0; clear(arms); clear(gLink); dims = { w: m.chassis.w, d: D, x0: x0, x1: x1, cx: (x0 + x1) / 2, boxes: B };
      plateOf(m); dials(m);
      // names engraved beside the valves and the hands on the front
      var pr = new K.Print(); m.parts.forEach(function (c) { if (c.type === 'valve' && c.side === 'top' && !IN && !STONE) { var t = o.legend ? o.legend(c) : null; if (t) pr.top(t, c.x, c.y - Math.max(c.body.dia, c.body.socket.flange[1]) / 2 - 7, 0.12, 5, { color: PALE[(m.look || {}).deck] ? '#2a2620' : '#c8b288', weight: 500 }, 70); } });
      // the output valves stand in black wells with a brass ring round each; the others have a plain ring round the socket
      if (STONE && !IN) { var rk = new K.Kit(), any = 0; m.parts.forEach(function (c) { if (c.type !== 'valve' || c.side !== 'top') return; any = 1; var r = wide1(c); if (!c.body.sunk) { r = c.body.socket.body / 2 + 1; rk.add(K.lathe([[0, r + 3.4], [1.5, r + 3.2], [1.7, r + 2.8], [1.7, r], [0, r]], c.x, c.y, 48), 'steel'); return; }
        rk.add(K.lathe([[0, r + 3], [0.7, r + 2.8], [0.9, r + 2.4], [0.9, r], [0, r]], c.x, c.y, 60), 'brass'); var cup = new T.Mesh(new T.CylinderGeometry(r, r, c.body.sunk + 1, 44, 1, true), cupM); cup.rotation.x = PI / 2; cup.position.set(c.x, c.y, -(c.body.sunk + 1) / 2 - 0.4); cup.receiveShadow = true; gDeck.add(cup); rk.add(K.cyl('z', c.x, c.y, -c.body.sunk - 2.4, -c.body.sunk - 0.6, r + 0.4, null, 44), ['#0f1012', 0.2, 0.6]); }); if (any) gDeck.add(mesh(rk.done(), K.solid)); }
      var pg = pr.done(); if (pg) { var pm = new T.Mesh(pg, K.print); pm.renderOrder = 2; gDeck.add(pm); }
      // four boards round it, mitred, standing 3 mm proud of the deck; a plinth's stop under its slab, the front one deeper. a, b: how far it runs on at either end
      var skin = STONE ? crinkle() : frameMat, sheetU = STONE ? 36 : 420, sheetV = STONE ? 36 : 78, bar = function (len, z0, z1, y, a0, b0) { var q = new T.Shape(); q.moveTo(-len / 2 - a0, y); q.lineTo(len / 2 + b0, y); q.lineTo(len / 2, 0); q.lineTo(-len / 2, 0); q.closePath(); var e = new T.ExtrudeGeometry(q, { depth: z1 - z0 - 1.6, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.8, bevelOffset: -0.8, bevelSegments: 2, curveSegments: 2 }); e.translate(0, 0, z0 + 0.8); var a = e.attributes.position, u = e.attributes.uv, nn = e.attributes.normal; for (var k = 0; k < a.count; k++) u.setXY(k, a.getX(k) / sheetU + 0.31 * len / 100, (Math.abs(nn.getZ(k)) > 0.6 ? a.getY(k) : a.getZ(k)) / sheetV); return e; }, topZ = STONE ? (IN ? 3 : -SLAB) : 3;
      var k1 = new K.Kit(), np = new K.Print(); B.forEach(function (box, bk) {
      var W = box.w, X = box.x; [[W, 0, -D / 2, PI, FACE, BODY, BODY], [W, 0, D / 2, 0, BODY, BODY, BODY], [D, -W / 2, 0, PI / 2, BODY, FACE, BODY], [D, W / 2, 0, -PI / 2, BODY, BODY, FACE]].forEach(function (q) { var b = mesh(bar(q[0], -H0 + 3, bk && LID ? LID - SLAB : topZ, q[4], q[5], q[6]), skin); b.position.set(X + q[1], q[2], 0); b.rotation.z = q[3]; b.from = [Math.sign(q[1]), Math.sign(q[2])]; b.at = [X + q[1], q[2]]; gFrame.add(b); });
      if (STONE && !IN) stoneFront(k1, np, box, bk, m);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { if (STONE && !IN) { var fx = X + q[0] * (W / 2 - 9), fy = q[1] * (D / 2 - 9); k1.add(K.slab(fx - 10, fy - 10, -H0 + 3, fx + 10, fy + 10, -H0 + 6, 3, 0.4), 'anthracite'); k1.add(K.cyl('z', fx, fy, -H0 + 3 - FOOT, -H0 + 3, 9, 10), 'brass'); k1.add(K.cyl('z', fx, fy, -H0 + 3 - FOOT - 1.4, -H0 + 3 - FOOT, 7.4), 'rubber'); return; } var x = X + q[0] * (W / 2 + BODY / 2), y = q[1] < 0 ? -D / 2 - FACE + BODY / 2 : D / 2 + BODY / 2; if (IN) { k1.add(K.cyl('z', x, y, 3, 3 + FOOT, 10, 9), 'brass'); k1.add(K.cyl('z', x, y, 3 + FOOT, 3 + FOOT + 1.4, 7.4), 'rubber'); k1.add(K.cyl('z', x, y, -H0 + 1.4, -H0 + 3, 2.8), 'zinc'); return; } k1.add(K.cyl('z', x, y, -H0 + 3 - FOOT, -H0 + 3, 9, 10), 'brass'); k1.add(K.cyl('z', x, y, -H0 + 3 - FOOT - 1.4, -H0 + 3 - FOOT, 7.4), 'rubber'); if (!STONE) K.screw(k1, x, y, 3, 2.8); });
      if (made === 'aluminium') [-1, 1].forEach(function (sd) { // slots down the sides for the warm air; in a case they are seen from within as well, behind copper gauze
        var n = Math.floor((D - 60) / 58), zc = -H0 / 2 + 3, i, j, e; if (n < 1) return;
        for (e = 0; e < (IN ? 2 : 1); e++) for (i = 0; i < n; i++) for (j = 0; j < 5; j++) k1.add(K.slab(-1.6, -19, 0, 1.6, 19, 0.5, 1.6, 0.1).rotateX(PI / 2).rotateZ((e ? -sd : sd) * PI / 2).translate(X + sd * (W / 2 + (e ? -0.15 : FRAME + 0.15)), -(n - 1) * 29 + i * 58 + (j - 2) * 8.5, zc), 'rubber');
        if (!IN) return; var l = n * 58 - 4, h = 50, g = new T.PlaneGeometry(l, h), uv = g.attributes.uv; for (i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * l / 7, uv.getY(i) * h / 4);
        g.rotateX(PI / 2).rotateZ(-sd * PI / 2).translate(X + sd * (W / 2 - 1.2), 0, zc); var net = new T.Mesh(g, gauze()); net.renderOrder = 1; gFrame.add(net);
        [-1, 1].forEach(function (a) { [-1, 1].forEach(function (c) { k1.add(K.cyl('x', a * (l / 2 - 3), zc + c * (h / 2 - 3), X + sd * (W / 2 - 1) , X + sd * (W / 2 - 2.6), 2.6), 'zinc'); }); });
      });
      // a brass plate on the front with the build's name
      var says = bk ? 'Supply' : m.name, half = bk ? 22 : 34; if (!STONE) k1.add((function () { var p = K.slab(-half, -6.5, 0, half, 6.5, 1, 1.2, 0.3); p.rotateX(PI / 2); p.translate(X - W / 2 + half + 10, -D / 2 - FACE, -H0 / 2 + 3); return p; })(), ['#d3ae68', 0.5, 0.4]); if (says && !(STONE && !IN)) np.front(says, X - W / 2 + half + 10, -D / 2 - FACE - (STONE ? 0.12 : 1.12), -H0 / 2 + 3, 6.2, { color: STONE ? '#cfc9bb' : '#2a1f10' }, 2 * half - 6, 1, IN);
      });
      gFrame.add(mesh(k1.done(), K.solid)); var ng = np.done(); if (ng) { var nm = new T.Mesh(ng, K.print); nm.renderOrder = 2; gFrame.add(nm); }
      // the arms: a foot, a column, a hand-wheel on the axle
      [-1, 1].forEach(function (sd) {
        var a = new T.Group(), k = new K.Kit(), hub = new K.Kit(), H = Math.max(D / 2 + FRONT, tall + 30) + 58; k.add(K.slab(-12, -62, 0, 12, 62, 9, 4, 1), 'anthracite'); k.add(K.slab(-5, -11, 9, 5, 11, H, 2, 0.6), 'anthracite'); k.add(K.box(-5.2, -2, 30, 5.2, 2, H - 8), 'rubber');
        hub.add(K.slab(-10, -16, -17, 10, 16, 17, 3, 1), 'steel'); hub.add(K.cyl('x', 0, 0, -sd * 27, 0, 6), 'steel'); hub.add(K.cyl('x', 0, 0, Math.min(-sd * 23, -sd * 27), Math.max(-sd * 23, -sd * 27), 14, null, 30), 'zinc');
        hub.add(K.cyl('x', 0, 0, Math.min(sd * 9, sd * 15), Math.max(sd * 9, sd * 15), 7), 'brass'); hub.add(K.cyl('x', 0, 0, Math.min(sd * 15, sd * 26), Math.max(sd * 15, sd * 26), 17, null, 24), 'brass'); hub.add(K.cyl('x', 0, 0, Math.min(sd * 25.8, sd * 26.4), Math.max(sd * 25.8, sd * 26.4), 12), 'black');
        a.add(mesh(k.done(), K.solid)); a.hub = mesh(hub.done(), K.solid); a.add(a.hub); a.side = sd; arms.add(a);
      });
      // two boxes turn over as one: a bar between them, on the same axle
      if (two && !IN) { var a0 = B[0].w / 2 + FRAME, a1 = two.x - two.w / 2 - FRAME, k2 = new K.Kit(); k2.add(K.cyl('x', 0, PIV, a0, a1, 7), 'steel'); [[a0, 1], [a1, -1]].forEach(function (q) { k2.add(K.slab(-1, -22, 0, 1, 22, 34, 0.8, 0.2).translate(q[0] + q[1], 0, PIV - 17), 'zinc'); k2.add(K.cyl('x', 0, PIV, Math.min(q[0] + q[1] * 2, q[0] + q[1] * 12), Math.max(q[0] + q[1] * 2, q[0] + q[1] * 12), 12, null, 6), 'steel'); [-14, 14].forEach(function (y) { k2.add(K.cyl('x', y, PIV, Math.min(q[0] + q[1] * 2, q[0] + q[1] * 4.5), Math.max(q[0] + q[1] * 2, q[0] + q[1] * 4.5), 3.4, null, 6), 'zinc'); }); }); gLink.add(mesh(k2.done(), K.solid)); }
      // (a case is looked at from the other side of the room: the rule, the light and the shadow go round with the eye)
      var f1 = IN ? -1 : 1; ruler(); if (bench.fade) bench.fade.position.x = dims.cx; key.position.set(dims.cx - 360 * f1, 760, 420 * f1); rim.position.set(420 * f1, 380, -520 * f1); key.target.position.x = dims.cx; scene.environmentRotation && scene.environmentRotation.set(0, IN ? PI : 0, 0);
      var reach = Math.max(x1 - x0 - 2 * FRAME, D) * 0.75 + 190, sc = key.shadow.camera; sc.left = -reach; sc.right = reach; sc.top = reach; sc.bottom = -reach; sc.near = 100; sc.far = 2200; sc.updateProjectionMatrix();
    }

    // ------------------------------------------------------------------ the parts
    var parts = {}, model = null, cache = {};
    function sig(c) { var b = c.body; return [c.type, b.shape, b.form, b.style, b.dia, b.h, b.l, b.w, b.len, b.span, b.many, c.tube, c.dh, c.twin, c.side, IN ? 1 : 0, c.r, c.flip ? 1 : 0, c.wall, c.wall ? [BODY, FACE, STONE] : STONE && !IN ? 'p' : '', c.side === 'under' && !c.on ? c.base : '', JACKS ? JACKS[0] : '', JSON.stringify(c.b && c.b.v || 0), c.b && c.b.rating, c.b && c.b.part, c.ends0.map(function (t) { return t.x + ',' + t.y + ',' + t.z; }).join(' '), c.label].join('|'); }
    function make(c) {
      var under = c.side === 'under', name = c.label || '', spin = c.r === 180 || c.r === (under ? 90 : 270) ? 180 : 0, s = c.body.shape, r; if (IN && s === 'iron') spin = 180 - spin;
      if (s === 'valve') { c.plain = STONE && !IN && !under; r = K.valve(c, name, true); } else if (s === 'axial') r = K.axial(c, spin); else if (s === 'can') r = K.can(c); else if (s === 'block') r = K.block(c, spin); else if (s === 'iron') r = K.iron(c, name, spin);
      else if (s === 'pcb') r = K.pcb(c, name, spin, 1); else if (s === 'trim') r = K.trim(c); else if (s === 'humpot') r = K.humpot(c); else if (s === 'potdeck') r = K.potdeck(c); else r = K.wall(c, c.wall === 'front' ? 1 : -1, c.type === 'phones-jack' && JACKS ? JACKS[0] : STONE && c.type === 'switch' && c.box ? '' : c.tag || '', !IN, (c.wall === 'front' ? FACE : BODY) - 18);
      // in a case a valve's socket stands on a plate of its own, raised on four posts, with its lugs in the clear underneath
      if (s === 'valve' && c.body.lying) { // on its side: its socket in an upright plate, the lugs behind it
        var lz = c.body.dia / 2 + 5, ly = c.body.w / 2 - 16, lk = new K.Kit(), lw = c.body.socket.body / 2 + 7; lk.add(K.box(-lw, ly, 0, lw, ly + 2.4, lz + lw * 0.8), 'zinc'); lk.add(K.slab(-lw, ly - 14, 0, lw, ly + 2.4, 2, 2, 0.3), 'zinc'); lk.add(K.cyl('y', 0, lz, ly - 2, ly + 7, c.body.socket.body / 2, null, 28), 'bake'); c.ends0.forEach(function (t) { lk.add(K.box(t.x - 1.2, Math.min(ly + 5, t.y), t.z - 0.4, t.x + 1.2, Math.max(ly + 5, t.y), t.z + 0.4), 'tin'); K.blob(lk, t.x, t.y, t.z, 1.6); }); r.stand = lk.done(); r.seat = null; r.lies = [ly, lz]; return r; }
      if (s === 'valve' && under) { var st0 = new K.Kit(), h0 = c.base, hw = Math.max(c.body.socket.flange[0], c.body.socket.body + 8) / 2 + 3, hd = Math.max(c.body.socket.body, c.body.socket.flange[1]) / 2 + 4; st0.add(K.slab(-hw, -hd, -2.4, hw, hd, 0, 4, 0.3), 'fr4'); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { st0.add(K.cyl('z', q[0] * (hw - 4.5), q[1] * (hd - 4.5), -h0, -2.4, 2.8, null, 6), 'zinc'); K.screw(st0, q[0] * (hw - 4.5), q[1] * (hd - 4.5), 0, 2.4); }); st0.add(K.cyl('z', 0, 0, -8, -2.4, c.body.socket.body / 2 - 1.5, null, 24), 'bake'); c.ends0.forEach(function (t) { if (t.cap) return; var z1 = t.z - h0; st0.add(K.box(t.x - 1.3, t.y - 0.3, z1, t.x + 1.3, t.y + 0.3, -2.4), 'tin'); K.blob(st0, t.x, t.y, z1 + 0.6, 1.7); }); r.stand = st0.done(); }
      // the tags the wires are soldered to, under a part that stands on the deck
      if (c.body.side === 'top' && !under) { var k = new K.Kit(); if (r.under) { var m0 = r.under; r.under2 = m0; } c.ends0.forEach(function (t) { if (t.cap) return; var z0 = s === 'valve' ? 5 + (c.body.sunk || 0) : 0; k.add(K.box(t.x - 1.3, t.y - 0.3, z0, t.x + 1.3, t.y + 0.3, t.z), 'tin'); K.blob(k, t.x, t.y, t.z - 0.6, 1.7); }); if (s === 'iron') Ph.shade({ body: c.body, terms: c.terms, id: c.id }, 0, 0, 0).forEach(function (b) { k.add(K.slab(b.x0 + 0.6, -b.y1 + 0.6, 0, b.x1 - 0.6, -b.y0 - 0.6, 1.6, 3, 0.2), 'brown'); }); r.tags = k.done(); }
      // what stands higher than its own feet has posts of its own
      if (under && !IN && !c.on && (s === 'iron' ? c.base > 5 : s === 'pcb' && c.base > 9)) { var ps = new K.Kit(), px = c.body.l / 2 - 4, py = c.body.w / 2 - 4; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { ps.add(K.cyl('z', q[0] * px, q[1] * py, -c.base, s === 'pcb' ? -7 : 1, 2.8, null, 6), 'zinc'); }); r.stand = ps.done(); }
      if (c.body.sunk && r.under && !under && !r.deep) { r.under.translate(0, 0, c.body.sunk); r.deep = true; }
      return r;
    }
    function build(c) {
      var g = new T.Group(), k = sig(c), r = cache[k] || (cache[k] = make(c)), under = c.side === 'under', big = new T.Group(); g.add(big); g.inner = big;
      var to = big; function add(geo, mat, cast, shared) { var m = mesh(geo, mat, cast); m.userData.shared = true; m.userData.id = c.id; to.add(m); return m; }
      if (r.stand) g.stand = add(r.stand, K.solid); if (r.seat) { g.seat = add(r.seat, K.solid); g.plug = to = new T.Group(); big.add(g.plug); }   // a valve in its socket
      if (r.lies) { g.plug = new T.Group(); big.add(g.plug); to = new T.Group(); to.rotation.x = PI / 2; to.position.set(0, r.lies[0], r.lies[1]); g.plug.add(to); }
      if (c.body.sunk && !under) big.position.z = -c.body.sunk;
      if (c.body.cover && !under && STONE && !IN) { var cv = c.body.cover; g.cover = add(painted(K.slab(-cv[0] / 2, -cv[1] / 2, 0, cv[0] / 2, cv[1] / 2, cv[2], 1.6, 0.8)), coverMat()); g.cover.userData.shared = false; }
      if (r.top) { // the knob on the deck, and its pointer
        var kt = new K.Kit(); kt.add(K.cyl('z', 0, 0, -2.3, 0.6, 15, 14.6, 40), ['#232325', 0.3, 0.42]); kt.add(K.cyl('z', 0, 0, 0.6, 20.6, 14, 13.8, 40), ['#232325', 0.3, 0.4]); kt.add(K.cyl('z', 0, 0, 20.6, 21.2, 13.8, 13, 40), ['#2b2b2e', 0.3, 0.36]); kt.add(K.box(-0.5, 4, 21.1, 0.5, 13, 21.4), 'white'); g.above = new T.Group(); var km = mesh(kt.done(), K.solid); km.userData.id = c.id; km.rotation.z = 50 * DEG; g.above.add(km); }
      g.solid = add(r.solid, K.solid); if (r.print) { g.print = add(r.print, K.print, false); g.print.renderOrder = 2; }
      if (r.glass) {
        g.hot = add(r.hot, K.solidMat({ emissive: '#ff3a12', emissiveIntensity: 0 })); g.fil = add(r.fil, new T.MeshStandardMaterial({ color: '#6b4a2c', metalness: 0.4, roughness: 0.5, emissive: '#ff8a2e', emissiveIntensity: 0 }), false);
        g.pool = new T.Mesh(poolGeo(), new T.MeshBasicMaterial({ map: haloTex(), color: '#ff8b3a', transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); g.pool.scale.setScalar(c.body.dia * 2.7); g.pool.position.z = 0.3; g.pool.userData.shared = true; to.add(g.pool);
        g.lamp = r.lamp[0]; if (!c.gas) { g.halo = new T.Sprite(new T.SpriteMaterial({ map: haloTex(), color: '#ff9446', transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })); g.halo.position.z = g.lamp; g.halo.scale.setScalar(Math.max(c.body.dia * 2.5, r.lamp[1] * 2.6)); g.halo.renderOrder = 5; g.halo.raycast = function () {}; to.add(g.halo); }
        g.glass = add(r.glass, K.bulb(r.lamp[0], r.lamp[1] * 0.62), false); g.glass.renderOrder = 4; if (c.gas) { g.glass.material.tint.setRGB(0.5, 0.26, 1); g.pool.material.color.set('#8a5cff'); }
      } else if (c.type === 'valve') { g.pool = null; }
      if (r.knob) { var kn = new K.Kit(), d = c.wall === 'front' ? -1 : 1; kn.add(K.cyl('y', 0, 0, Math.min(0, -18), 0, 17, 17.6, 40), STONE ? ['#1a1b1d', 0.55, 0.42] : ['#d6b26a', 0.72, 0.34]); kn.add(K.cyl('y', 0, 0, -18.4, -17.9, 15.6, 16.6, 36), STONE ? ['#222326', 0.55, 0.36] : ['#dcba74', 0.6, 0.4]); kn.add(K.box(-0.7, -18.9, 6, 0.7, -17.9, 15.4), STONE ? 'white' : 'black'); g.knob = mesh(kn.done(), K.solid); g.knob.position.set(r.knob[0], r.knob[1], r.knob[2]); g.knob.rotation.z = d < 0 ? PI : 0; g.knob.userData.shared = true; big.add(g.knob); }
      if (r.lever) { var lv = new K.Kit(); lv.add(K.cyl('y', 0, 0, -13, 0, 2, 1.5, 14), 'bright'); g.lever = mesh(lv.done(), K.solid); g.lever.position.set(r.lever[0], r.lever[1], r.lever[2]); g.lever.userData.shared = true; g.lever.rotation.set(0.42, 0, PI); big.add(g.lever); }
      if (r.jewel) { var jg = new T.SphereGeometry(4.7, 20, 12, 0, 2 * PI, 0, PI / 2); jg.scale(1, 0.8, 1); g.jewel = mesh(jg, new T.MeshStandardMaterial({ color: STONE ? '#1c5f40' : '#7a2c08', roughness: 0.18, metalness: 0, emissive: STONE ? '#26d07c' : '#ff7a1a', emissiveIntensity: 0 }), false); g.jewel.position.set(r.jewel[0], r.jewel[1], r.jewel[2]); g.jewel.userData.shared = true; big.add(g.jewel); }
      // what hangs through the deck: sockets, lugs
      if (r.tags) { g.below = new T.Group(); g.below.add(Object.assign(mesh(r.tags, K.solid), { userData: { shared: true, id: c.id } })); if (r.under) g.below.add(Object.assign(mesh(r.under, K.solid), { userData: { shared: true, id: c.id } })); g.below.rotation.set(PI, 0, 0); }
      g.c = c; g.key = k; return g;
    }
    var halo0 = null, pool0 = null;
    function haloTex() { if (!halo0) halo0 = canvasTex(128, 128, function (g) { var q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,255,255,.9)'); q.addColorStop(0.2, 'rgba(255,255,255,.5)'); q.addColorStop(0.5, 'rgba(255,255,255,.14)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }); return halo0; }
    function poolGeo() { return pool0 || (pool0 = new T.PlaneGeometry(1, 1)); }
    // a part where its place is: on the deck, or turned over beneath it, on its board or its own feet
    function stand(g, c, now) {
      var under = c.side === 'under', q = new T.Quaternion(), e = new T.Euler(); g.goal = { x: c.x, y: c.y, z: under ? -PLATE - (c.base || 0) : 0 };
      if (under) { var a = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), PI), b = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -(c.r + (c.turned ? 180 : 0)) * DEG); q.copy(a).multiply(b); } else q.setFromAxisAngle(new T.Vector3(0, 0, 1), (c.r + (c.turned ? 180 : 0)) * DEG);
      void e; g.quaternion.copy(q); if (now) g.position.set(g.goal.x, g.goal.y, g.goal.z);
    }
    function prepOne(c) {
      var below = c.side === 'under' || c.body.side === 'top'; c.turned = !!(c.flip && c.body.shape === 'axial'); c.twin = c.type === 'valve' && c.terms.filter(function (t) { return t.net && /^p/.test(t.net); }).map(function (t) { return t.net; }).filter(function (n, i, a) { return a.indexOf(n) === i; }).length > 1;
      c.ends0 = c.local.map(function (t) { return { t: t.t, x: c.turned ? -t.x : t.x, y: (below && !t.cap ? -1 : 1) * t.y, z: t.z, cap: t.cap }; }); if (c.body.shape === 'axial') c.ends0.sort(function (a, b) { return a.x - b.x; });
      if (o.name) c.label = o.name(c); if (o.tag) c.tag = o.tag(c);
    }
    function prep(m) { m.parts.forEach(prepOne); }
    function show(m, quiet, again) {
      if (film) cut();
      if (K.full() && !again) { K.wipe(); cache = {}; Object.keys(parts).forEach(function (id) { drop(parts[id]); }); parts = bench3.parts = {}; }
      prep(m); model = model || null; var was0 = IN; IN = !!m.inside; if (IN !== was0 || !model) { go.roll = st.roll = IN ? 1 : 0; st.grip = 0; flip = null; aim.th = eye.th = (IN ? PI : 0) - 0.42; aim.ph = eye.ph = IN ? 0.6 : 0.98; } var first = !model, grew = model && (IN !== was0 || model.wall !== m.wall || JSON.stringify(model.boxes) !== JSON.stringify(m.boxes) || !!(model.look || {}).wide !== !!(m.look || {}).wide || ((model.look || {}).frame === 'plinth') !== ((m.look || {}).frame === 'plinth')); if (!m.split || (model && !model.split)) focus = null; model = m; reach(); chassis(m);
      var keep = {}; m.parts.forEach(function (c) {
        keep[c.id] = 1; var g = parts[c.id], k = sig(c);
        if (g && g.key === k) { g.c = c; stand(g, c, quiet || o.still); if (g.below) { g.below.goalR = -c.r * DEG; } return; }
        var old = g ? g.position.clone() : null; if (g) drop(g); g = parts[c.id] = build(c); (c.side === 'under' ? gUnder : gTop).add(g); if (g.below) { gUnder.add(g.below); } if (g.above) { gTop.add(g.above); g.above.position.set(c.x, c.y, 0); }
        stand(g, c, true); if (o.still) return; if (old) g.position.copy(old); else if (!first && !quiet) { g.position.z += (c.side === 'under' ? -1 : 1) * 70; g.born = 1; }
      });
      Object.keys(parts).forEach(function (id) { if (!keep[id]) { drop(parts[id]); delete parts[id]; } });
      Object.keys(parts).forEach(function (id) { var g = parts[id]; if (!g.below) return; g.below.quaternion.setFromAxisAngle(new T.Vector3(1, 0, 0), PI).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -g.c.r * DEG)); });
      carryLamps(); boards(m); wires(m); if (first || grew) frame(first); picks(); reach(); marks(marked, unit); light(); poke(true); if (K.full() && !again) { quiet = true; K.wipe(); cache = {}; Object.keys(parts).forEach(function (id) { drop(parts[id]); }); parts = bench3.parts = {}; show(m, true, true); }
    }
    // the same parts, some of them somewhere else: while one is carried its wires follow it
    function move(m) {
      if (!model || m.parts.length !== model.parts.length) { show(m, true); return; } prep(m); model = m; m.parts.forEach(function (c) { var g = parts[c.id]; if (!g) return; if (g.key !== sig(c)) { g.c = c; } g.c = c; stand(g, c, true); if (g.below) g.below.quaternion.setFromAxisAngle(new T.Vector3(1, 0, 0), PI).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -c.r * DEG)); });
      plateOf(m); carryLamps(); boards(m); wires(m); picks(); marks(marked, unit); poke(true);
    }

    // ------------------------------------------------------------------ what is picked, what glows, what is in the way
    var marked = {}, unit = null, paint = { sel: K.solidMat({ emissive: '#c49d5c', emissiveIntensity: 0.26 }), lit: K.solidMat({ emissive: '#e0b970', emissiveIntensity: 0.5 }), bad: K.solidMat({ emissive: '#e8452a', emissiveIntensity: 0.6 }) }, corners = new T.Group();
    /* See through, turned over: what lies between the eye and the wires goes faint, boards on their posts, transformers, sockets,
       and the wires stay. (From above it is the deck that does.) */
    var faint = K.solidMat({ transparent: true, opacity: 0.13, depthWrite: false }), veiled = false;
    function veil() { var on = go.xray > 0.5 && go.roll > 0.5 && !IN; if (on === veiled) return; veiled = on; marks(marked, unit); poke(true); }
    function marks(M, un) {
      marked = M || {}; unit = un || null; Object.keys(parts).forEach(function (id) { var g = parts[id], m = paint[marked[id]] || (veiled && !g.c.wall && (g.c.side === 'under' || g.below) ? faint : K.solid); g.print && (g.print.visible = m !== faint); g.solid.material = m; if (g.seat) g.seat.material = m; if (g.stand) g.stand.material = m; if (g.knob) g.knob.material = m; if (g.below) g.below.children.forEach(function (q) { q.material = m; }); });
      gBoards.children.forEach(function (b) { b.material = paint[marked[b.userData.board]] || (veiled ? faint : K.solid); });
      // four brass corners on the deck round a picked part: it can be taken hold of
      clear(corners); if (corners.parent) corners.parent.remove(corners); var c = un && parts[un.id] && parts[un.id].c; if (c && !c.wall) { var q = Ph.room(c.body, c.r), x = q[0] / 2 + 5, y = q[1] / 2 + 5, k = new K.Kit(), z = c.side === 'under' ? -PLATE - (c.on ? 12.6 : 0.6) : 0.1, l = Math.min(9, x * 0.7, y * 0.7); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) { var a = s[0] * x, b = s[1] * y; k.add(K.box(Math.min(a, a - s[0] * l), b - 0.7, z, Math.max(a, a - s[0] * l), b + 0.7, z + 0.5), ['#e8c88c', 0.2, 0.4]); k.add(K.box(a - 0.7, Math.min(b, b - s[1] * l), z, a + 0.7, Math.max(b, b - s[1] * l), z + 0.5), ['#e8c88c', 0.2, 0.4]); }); var cm = new T.Mesh(k.done(), paint.lit); corners.add(cm); corners.position.set(c.x, c.y, 0); (c.side === 'under' ? gUnder : gTop).add(corners); }
      poke();
    }
    // places a part in hand could go, or that wait for one: the part itself, in light
    var ghosts = [], overId = null, glowAt = 0;
    function ghostMat(low) { var m = new T.MeshStandardMaterial({ color: '#0b0906', emissive: low ? '#d98f1f' : '#e2b96e', emissiveIntensity: 1, transparent: true, opacity: 0.3, depthWrite: false, roughness: 0.6 }); m.onBeforeCompile = function (s) { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float edge = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 1.6); diffuseColor.a = min(1.0, opacity * (' + (low ? '1.0 + 0.4' : '0.42 + 1.5') + ' * edge));\n#include <opaque_fragment>'); }; m.customProgramCacheKey = function () { return low ? 'ghost-low' : 'ghost'; }; return m; }
    function haunt(list) {
      ghosts.forEach(function (g) { if (g.group.parent) g.group.parent.remove(g.group); if (g.below) g.below.parent && g.below.parent.remove(g.below); g.mat.dispose(); }); ghosts = [];
      list.forEach(function (q) {
        var c = q.c, g = { id: q.id, c: c, lit: q.lit, sug: q.sug, need: q.need, plan: q.plan, mat: ghostMat(c.side === 'under' && !c.wall), group: new T.Group() }, add = function (geo, to) { var m = new T.Mesh(geo, g.mat); m.userData.shared = true; m.renderOrder = 6; to.add(m); };
        if (c.marker) { var k = new K.Kit(); k.add(new T.TorusGeometry(9, 1.2, 8, 30), 'brass'); add(k.done(), g.group); g.group.position.set(c.x, c.y, -PLATE - 6); gUnder.add(g.group); }
        else { if (!c.ends0) prepOne(c); var key = sig(c), r = cache[key] || (cache[key] = make(c)); add(r.solid, g.group); if (r.seat) add(r.seat, g.group); if (r.glass) add(r.glass, g.group); if (r.hot) add(r.hot, g.group); if (r.knob) { var kc = K.cyl('y', r.knob[0], r.knob[2], r.knob[1] - 18, r.knob[1], 17, null, 30); add(kc, g.group); } var rm = Ph.room(c.body, 0); if (!c.wall && Math.max(rm[0], rm[1]) < 60 && c.side === 'under') { g.small = true; var rg = new T.TorusGeometry(Math.max(rm[0], rm[1]) / 2 + 7, 1.5, 6, 40); rg.translate(0, 0, 2.5); add(rg, g.group); } stand(g.group, c, true); (c.side === 'under' ? gUnder : gTop).add(g.group); if (r.tags) { g.below = new T.Group(); add(r.tags, g.below); if (r.under) add(r.under, g.below); g.below.position.set(c.x, c.y, -PLATE); g.below.quaternion.setFromAxisAngle(new T.Vector3(1, 0, 0), PI).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -c.r * DEG)); gUnder.add(g.below); } }
        var b = c.marker ? [24, 24] : Ph.room(c.body, c.r), h = c.marker ? 16 : (c.body.h || 12) + 8, z = c.side === 'under' ? [-PLATE - (c.base || 0) - h, -PLATE] : [0, h]; g.box = new T.Box3(new T.Vector3(c.x - Math.max(b[0], 26) / 2, c.y - Math.max(b[1], 20) / 2, z[0]), new T.Vector3(c.x + Math.max(b[0], 26) / 2, c.y + Math.max(b[1], 20) / 2, z[1])); ghosts.push(g);
      }); var was = tall; reach(); if (Math.abs(tall - was) > 30) frame(false); poke();
    }
    function drop(g) { (g.parent || gTop).remove(g); if (g.above && g.above.parent) g.above.parent.remove(g.above); if (g.below && g.below.parent) g.below.parent.remove(g.below); g.traverse(function (x) { if (x.material && x.material.userData && x.material !== K.solid && x.material !== K.print && x.material !== K.glass && x.isMesh) x.material.dispose(); }); }
    // turret boards: black sheet on four standoffs
    function boards(m) {
      clear(gBoards); m.boards.forEach(function (b) {
        var k = new K.Kit(), x = b.w / 2, y = b.d / 2, h = b.side === 'under' && b.base || 12; k.add(K.slab(-x, -y, h - 2.4, x, y, h, 3, 0.3), 'fr4'); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { k.add(K.cyl('z', q[0] * (x - 4), q[1] * (y - 4), 0, h - 2.4, 2.8, null, 6), 'zinc'); K.screw(k, q[0] * (x - 4), q[1] * (y - 4), h, 2.5); });
        var g = mesh(k.done(), K.solid); g.userData.board = b.id; g.position.set(b.x, b.y, b.side === 'under' ? -PLATE : 0); g.home = g.position.z; g.quaternion.setFromAxisAngle(new T.Vector3(1, 0, 0), b.side === 'under' ? PI : 0).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), (b.side === 'under' ? -1 : 1) * b.r * DEG)); gBoards.add(g);
      });
    }

    // ------------------------------------------------------------------ the wires
    var wireMat = K.solidMat(), wireU = { uTime: { value: 0 }, uFlow: { value: 0 }, uSig: { value: 0 } }, wireMesh = null;
    (function () {
      var was = wireMat.onBeforeCompile; wireMat.onBeforeCompile = function (s) {
        was(s); s.uniforms.uTime = wireU.uTime; s.uniforms.uFlow = wireU.uFlow; s.uniforms.uSig = wireU.uSig;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 fl; varying vec3 vFl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFl = fl;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFl; uniform float uTime; uniform float uFlow; uniform float uSig;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.2 * (1.0 - vMR.x);\nfloat go = vFl.y > 900.0 ? sin(uTime * 7.0) * 6.0 : uTime * vFl.y; float q = fract((vFl.x - go) / 42.0); float pulse = smoothstep(0.0, 0.10, q) * smoothstep(0.42, 0.10, q);\ntotalEmissiveRadiance += (diffuseColor.rgb * 1.6 + vec3(0.55, 0.38, 0.16)) * pulse * abs(vFl.z) * (vFl.z < 0.0 ? uSig : uFlow);');
      }; wireMat.customProgramCacheKey = function () { return 'wire'; };
    })();
    // a polyline with its corners rounded, as points
    function soften(p, r) {
      var out = [p[0]], i, a = new T.Vector3(), b = new T.Vector3();
      for (i = 1; i < p.length - 1; i++) {
        a.subVectors(p[i - 1], p[i]); b.subVectors(p[i + 1], p[i]); var la = a.length(), lb = b.length(); if (la < 0.05 || lb < 0.05) continue; var ra = Math.min(r, la * 0.48), rb = Math.min(r, lb * 0.48); a.multiplyScalar(ra / la); b.multiplyScalar(rb / lb);
        if (Math.abs(a.clone().normalize().dot(b.clone().normalize()) + 1) < 0.003) { out.push(p[i]); continue; }
        var A = p[i].clone().add(a), B = p[i].clone().add(b); for (var t = 0; t <= 4; t++) { var u = t / 4; out.push(A.clone().multiplyScalar((1 - u) * (1 - u)).addScaledVector(p[i], 2 * u * (1 - u)).addScaledVector(B, u * u)); }
      }
      out.push(p[p.length - 1]); return out;
    }
    function sweep(buf, pts, r, color, sides, flow, bare) {
      var n = pts.length, i, s, t = new T.Vector3(), N = new T.Vector3(), B = new T.Vector3(), prev = null, u = 0, base = buf.p.length / 3, c = new T.Color(color), tin = new T.Color('#cfd1d2'), total = 0; for (i = 1; i < n; i++) total += pts[i].distanceTo(pts[i - 1]);
      for (i = 0; i < n; i++) {
        t.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize(); if (!prev) { N.set(0, 0, 1); if (Math.abs(t.z) > 0.9) N.set(1, 0, 0); } else N.copy(prev); N.addScaledVector(t, -N.dot(t)).normalize(); prev = N.clone(); B.crossVectors(t, N); if (i) u += pts[i].distanceTo(pts[i - 1]);
        var end = bare && (u < bare || total - u < bare), q = end ? tin : c, rr = end ? r * 0.62 : r;
        for (s = 0; s <= sides; s++) { var a = s / sides * 2 * PI, x = Math.cos(a), y = Math.sin(a); buf.p.push(pts[i].x + (N.x * x + B.x * y) * rr, pts[i].y + (N.y * x + B.y * y) * rr, pts[i].z + (N.z * x + B.z * y) * rr); buf.n.push(N.x * x + B.x * y, N.y * x + B.y * y, N.z * x + B.z * y); buf.c.push(q.r, q.g, q.b); buf.m.push(end ? 1 : 0, end ? 0.34 : 0.42); buf.f.push(u, 0, 0); }
      }
      for (i = 0; i < n - 1; i++) for (s = 0; s < sides; s++) { var k = base + i * (sides + 1) + s; buf.i.push(k, k + sides + 1, k + 1, k + 1, k + sides + 1, k + sides + 2); }
      flow.push([base, buf.p.length / 3]);
    }
    function under(x, y, z) { return new T.Vector3(x, y, -PLATE - z); }
    function endAt(t) { return t.bar ? under(t.x, t.y, t.z) : t.up ? new T.Vector3(t.x, t.y, t.z) : under(t.x, t.y, t.z); }
    // the run's own points, with the first and the last let go from the lane toward their terminals
    function course(w, a, b) {
      var p = w.pts.map(function (q) { return under(q[0], q[1], q[2]); }), n = p.length, d, l; if (n < 2) { p = [p[0].clone(), p[0].clone()]; n = 2; }
      d = p[1].clone().sub(p[0]); l = d.length(); if (l > 12) p[0].addScaledVector(d, 5.5 / l); d = p[n - 2].clone().sub(p[n - 1]); l = d.length(); if (l > 12) p[n - 1].addScaledVector(d, 5.5 / l);
      return [a].concat(p, [b]);
    }
    // from under the deck up through its grommet, over the bulb and down onto the cap
    function over(line, t, first) { if (!t.tip) return line; var z = t.tip[2], g = IN ? [new T.Vector3(t.x, t.y, -PLATE - 6), new T.Vector3(t.x, t.y, -PLATE - z - 9), new T.Vector3(t.tip[0], t.tip[1], -PLATE - z - 9), new T.Vector3(t.tip[0], t.tip[1], -PLATE - z + 1)] : [new T.Vector3(t.x, t.y, 4), new T.Vector3(t.x, t.y, z + 9), new T.Vector3(t.tip[0], t.tip[1], z + 9), new T.Vector3(t.tip[0], t.tip[1], z - 1)], lift = st.lift; void lift; g = soften(g, 15); return first ? g.reverse().concat(line) : line.concat(g); }
    function wires(m) {
      netMesh = null; netNow = null; clear(gWires); var buf = { p: [], n: [], c: [], m: [], f: [], i: [] }, sides = small ? 5 : 7, k = new K.Kit(); m.flows = [];
      m.wires.forEach(function (w) {
        w.span = []; if (w.cable) return;
        if (w.pair) {
          var mid = function (e) { return endAt(e[0]).add(endAt(e[1])).multiplyScalar(0.5); }, line = resample(soften(course(w, mid(w.ends[0]), mid(w.ends[1])), 6), 2.1), n = line.length, fr = frames(line), rad = 1.15, u = 0;
          [0, 1].forEach(function (s) { var pts = [], len = 0, tot = 0, i; for (i = 1; i < n; i++) tot += line[i].distanceTo(line[i - 1]); for (i = 0; i < n; i++) { if (i) len += line[i].distanceTo(line[i - 1]); var a = len / 13 * 2 * PI + s * PI, q = line[i].clone().addScaledVector(fr[i][0], Math.cos(a) * rad).addScaledVector(fr[i][1], Math.sin(a) * rad), e0 = smooth(1 - len / 9), e1 = smooth(1 - (tot - len) / 9); if (e0 > 0) q.lerp(endAt(w.ends[0][s]).add(line[i]).sub(line[0]), e0); if (e1 > 0) q.lerp(endAt(w.ends[1][s]).add(line[i]).sub(line[n - 1]), e1); pts.push(q); } sweep(buf, pts, 0.95, s ? INK.heat2 : INK[w.role], sides - 1, w.span, 2.4); }); void u;
          return;
        }
        var heavy = w.role === 'gnd' ? 1.15 : w.role === 'mains' ? 1.25 : w.role === 'sig' ? 1.35 : 1.05; sweep(buf, over(over(soften(course(w, endAt(w.ends[0]), endAt(w.ends[1])), 5), w.ends[0], true), w.ends[1], false), heavy, INK[w.role] || '#888', sides, w.span, 2.6);
      });
      if (buf.i.length) { var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(buf.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(buf.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(buf.c, 3)); g.setAttribute('mr', new T.Float32BufferAttribute(buf.m, 2)); g.setAttribute('fl', new T.Float32BufferAttribute(buf.f, 3)); g.setIndex(buf.i); wireMesh = mesh(g, wireMat); gWires.add(wireMesh); } else wireMesh = null;
      // the ground bar on its posts, and a valve cap's lead down through the deck
      m.bars.forEach(function (B) { if (!B) return; k.add(K.cyl('y', B.x, -PLATE - B.z, B.y0, B.y1, 1.7), 'copper'); for (var y = B.y0 + 8, nP = Math.max(2, Math.round((B.y1 - B.y0) / 110)), i = 0; i <= nP; i++) { var yy = y + (B.y1 - B.y0 - 16) * i / nP; k.add(K.cyl('z', B.x, yy, -PLATE - B.z, -PLATE, 2.6, null, 8), 'ptfe'); } }); umbilical(m);
      m.parts.forEach(function (c) { c.ends.forEach(function (t) { if (t.tip && !IN) k.add(K.lathe([[0, 2.3], [0.8, 4.4], [1.6, 4.2], [1.9, 2.4]], t.x, t.y, 18), 'rubber'); }); });
      // cable ties round what runs together: a black band and its little head
      Ph.ties(m).forEach(function (t) { var a = t.w / 2 + 2, z0 = -PLATE - t.z - 1.9, z1 = -PLATE - t.z + 1.9, p = ['#17181a', 0, 0.55], b = 1.15; function q(u0, v0, w0, u1, v1, w1) { if (t.along === 'x') k.add(K.box(t.x + u0, t.y + v0, w0, t.x + u1, t.y + v1, w1), p); else k.add(K.box(t.x + v0, t.y + u0, w0, t.x + v1, t.y + u1, w1), p); } q(-b, -a, z0 - 0.55, b, a, z0); q(-b, -a, z1, b, a, z1 + 0.35); q(-b, -a - 0.5, z0 - 0.55, b, -a, z1 + 0.35); q(-b, a, z0 - 0.55, b, a + 0.5, z1 + 0.35); q(-1.9, a - 2.6, z0 - 2.3, 1.9, a + 0.6, z0 - 0.4); });
      if (k.i.length) gWires.add(mesh(k.done(), K.solid)); flows();
    }
    // from the back of one box to the back of the other, black hose over all its wires
    function umbilical(m) {
      clear(gCable); if (!m.split) return; var P = m.parts.filter(function (c) { return c.type === 'plug'; }), y = m.chassis.d / 2 + BODY + 34, z = -PLATE - 30, sag = IN ? z + 13 : z - 13, a = P[0].x, b = P[1].x, buf = { p: [], n: [], c: [], m: [], f: [], i: [] };
      sweep(buf, soften([new T.Vector3(a, y, z), new T.Vector3(a, y + 48, sag), new T.Vector3(b, y + 48, sag), new T.Vector3(b, y, z)], 38), 5.4, '#1b1c1e', small ? 9 : 14, []); for (var i = 0; i < buf.m.length; i += 2) buf.m[i + 1] = 0.82;
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(buf.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(buf.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(buf.c, 3)); g.setAttribute('mr', new T.Float32BufferAttribute(buf.m, 2)); g.setIndex(buf.i); gCable.add(mesh(g, K.solid));
    }
    function resample(p, step) { var out = [p[0].clone()], carry = 0; for (var i = 1; i < p.length; i++) { var a = p[i - 1], b = p[i], l = a.distanceTo(b), at = step - carry; while (at < l) { out.push(a.clone().lerp(b, at / l)); at += step; } carry = l - (at - step); } out.push(p[p.length - 1].clone()); return out; }
    function frames(p) { var out = [], prev = null; for (var i = 0; i < p.length; i++) { var t = p[Math.min(p.length - 1, i + 1)].clone().sub(p[Math.max(0, i - 1)]).normalize(), N = prev ? prev.clone() : Math.abs(t.z) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 0, 1); N.addScaledVector(t, -N.dot(t)).normalize(); prev = N; out.push([N, new T.Vector3().crossVectors(t, N)]); } return out; }

    // ------------------------------------------------------------------ electricity
    var live = null, power = { fil: 0, bplus: 0, plate: 0, sig: 0 }, want = { fil: 0, bplus: 0, plate: 0, sig: 0 };
    /* What the engine says runs where: live.flow[net] is the current on each wire of a net, signed from its first end to
       its last; live.heat[id] how hot a plate runs against its rating. */
    function flows() {
      if (!wireMesh || !model) return; var F = wireMesh.geometry.attributes.fl, a = F.array;
      model.wires.forEach(function (w, i) { var q = live && live.flow ? live.flow[i] : null; w.span.forEach(function (s, j) { var z = q && q[j], sp = z ? z.speed : 0, st = z ? z.strength : 0; for (var v = s[0]; v < s[1]; v++) { a[v * 3 + 1] = sp; a[v * 3 + 2] = st; } }); }); F.needsUpdate = true;
    }
    function energise(L, now) { live = L; if (!L) want = { fil: 0, bplus: 0, plate: 0, sig: 0 }; else if (now) { want = { fil: 1, bplus: 1, plate: 1, sig: 1 }; Object.assign(power, want); } meters.forEach(function (e) { e.mA = L ? L.ma ? L.ma[e.id] || 0 : e.own : 0; if (e.mA) scale(e, e.mA);   /* a picture has no run: the design's own current */ }); flows(); poke(); }
    function stage(p) { want = Object.assign({}, want, p); poke(); }

    // ------------------------------------------------------------------ where everything is right now
    var st = { roll: 0, grip: 0, lift: 0, xray: 0 }, go = { roll: 0, grip: 0, lift: 0, xray: 0 }, flip = null, T0 = 0, need = true, raf = 0, last = 0, shadowDue = true, tall = 60;
    function high(c) { return c.body.cover ? c.body.cover[2] : (c.body.h || 30) - (c.side === 'top' && c.body.sunk || 0); }   // above the deck
    function reach() { tall = 40; if (model) model.parts.forEach(function (c) { if (c.side === 'top') tall = Math.max(tall, high(c) + (c.type === 'valve' ? 14 : 2)); }); ghosts.forEach(function (g) { if (g.c.side === 'top') tall = Math.max(tall, (g.c.body.h || 30) + 14); }); }
    var APART = { top: 84, wires: 30, low: 78, frame: 150 };   // millimetres, pulled right apart
    // how high the axle has to be for the lowest corner to clear the bench by a hand's breadth
    function axle(a, lifted) {
      var y = dims.d / 2 + FRONT, bot = -H0 + 3 - FOOT - 1.4 - PIV - lifted * APART.frame, up = 3 - PIV, S = Math.sin(a), C = Math.cos(a), low = 1e9, yt = dims.d / 2 - 20, up2 = tall + lifted * APART.top - PIV;
      [[-y, bot], [y, bot], [-y, up], [y, up], [-yt, up2], [yt, up2]].forEach(function (q) { low = Math.min(low, q[0] * S + q[1] * C); }); return -low + 14 * smooth(Math.min(1, a / 0.3));
    }
    function pose() {
      if (bench.rule) bench.rule.visible = !shooting && (st.roll < 0.5 || host.clientWidth > 700);   // turned over on a narrow screen there is no room for it
      var a = st.roll * PI, e = st.lift; lift.position.z = IN ? 3 + FOOT + 1.4 - PIV : axle(a, e); lift.rotation.x = a; body.position.z = -PIV;
      gTop.position.z = e * APART.top; gWires.position.z = -e * APART.wires; gUnder.position.z = 0; gFrame.position.z = gCable.position.z = gLink.position.z = -e * APART.frame; gProbe.visible = !!gProbe.on && st.roll > 0.6 && !film; gProbe.position.z = gWires.position.z; gLink.visible = st.grip > 0.01 && !IN; gLink.position.y = 190 * (1 - ease(st.grip)); gBoards.children.forEach(function (b) { b.position.z = b.home - (b.home < 0 ? e * APART.low : 0) + (b.off || 0); });
      Object.keys(parts).forEach(function (id) { var g = parts[id], c = g.c; if (g.below) g.below.position.set(g.position.x, g.position.y, -PLATE); if (c.side === 'under') g.inner.position.z = c.wall && c.wall !== 'deck' ? e * APART.frame : e * APART.low; });
      gFrame.visible = true; var ghostly = IN ? st.xray : st.xray * (1 - smooth(st.roll * 1.6)), glassy = function (m, a) { var t = ghostly > 0.01; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } m.opacity = 1 - a * ghostly; m.depthWrite = ghostly < 0.5; };   // (three.js bakes "opaque" into a material's shader: it has to be told)
      [deckTop, deckUnder, deckEdge].forEach(function (m) { glassy(m, 0.86); }); if (coverM) glassy(coverM, 0.8); if (crinkM) glassy(crinkM, 0.7);
      arms.visible = st.grip > 0.01 && !IN; arms.children.forEach(function (q) { q.position.set((q.side < 0 ? dims.x0 : dims.x1) + q.side * (27 + 150 * (1 - ease(st.grip))), 0, 0); q.hub.position.z = lift.position.z; q.hub.rotation.x = a; });
    }
    /* The valves' own light on what stands round them: a lamp in each of the biggest, a directly heated one's the brighter.
       Always as many, lit or not, so that switching on compiles nothing. */
    var lamps = []; for (var li = 0; li < (small ? 2 : 4); li++) { var lm = new T.PointLight('#ff9a4a', 0, 270, 2); body.add(lm); lamps.push(lm); }
    function carryLamps() {
      var V = Object.keys(parts).map(function (id) { return parts[id]; }).filter(function (g) { return g.glass && !g.c.gas && !g.c.rect; }).sort(function (a, b) { return (b.c.dh ? 1e6 : 0) + b.c.body.dia * b.c.body.h - (a.c.dh ? 1e6 : 0) - a.c.body.dia * a.c.body.h; });
      lamps.forEach(function (l, i) { var g = V[i]; l.g = g || null; if (!g) return; l.k = (g.c.dh ? 1 : 0.3) * Math.min(1.25, g.c.body.dia / 52); });
    }
    // the room goes down as the valves warm, and comes up again to work underneath
    function dusk(f) {
      var roll = IN ? 0 : st.roll, d = f * (1 - clamp(roll * 2.4, 0, 1)) * (o.bare ? 0.6 : 1); key.intensity = 2.7 * (1 - 0.76 * d); rim.intensity = 0.9 * (1 - 0.3 * d); hemi.intensity = 0.5 * (1 - 0.7 * d); scene.environmentIntensity = 0.85 * (1 - 0.6 * d);
      lamps.forEach(function (l) { var g = l.g, on = g && g.visible && (!g.plug || g.plug.visible); l.intensity = on ? 9800 * (1 - 0.95 * clamp(roll * 2.4, 0, 1)) * l.k * f * f * (g.fil ? Math.min(1, g.fil.material.emissiveIntensity / 6) : 1) : 0; if (on) l.position.set(g.position.x, g.position.y, g.position.z + (g.c.side === 'under' ? -1 : 1) * g.lamp); });
    }
    function light() { // filaments, plates and the glow they throw
      var any = false; Object.keys(parts).forEach(function (id) {
        var g = parts[id]; if (g.lever) { var up = live ? 1 : 0; g.lever.rotation.x = (IN ? -1 : 1) * (0.42 - 0.84 * up); if (g.jewel) g.jewel.material.emissiveIntensity = 3.2 * smooth(Math.max(power.fil, up * 0.5)); } if (!g.fil) return; var c = g.c, h = live && live.heat && live.heat[id], f = power.fil, wob = 1 + (f > 0.5 ? 0.012 * Math.sin(T0 * 7 + c.x) : 0), dh = c.dh ? 1 : 0.55, cold = live && live.cold && live.cold[id];
        if (cold) f = 0; if (c.gas) f = power.bplus; g.fil.material.emissiveIntensity = (c.dh ? 9 : 6) * f * f * wob; if (c.gas) g.fil.material.emissive.setRGB(0.6, 0.35, 1); else g.fil.material.emissive.setRGB(1, 0.2 + 0.36 * f, 0.02 + 0.13 * f); g.glass.material.glow.value = (c.dh ? 1 : 0.62) * f * f * wob; g.pool.material.opacity = 0.55 * f * f * dh; if (g.halo) { g.halo.material.opacity = (c.dh ? 0.36 : 0.2) * f * f * wob * (1 - 0.7 * clamp((IN ? 0 : st.roll) * 2, 0, 1)); g.halo.visible = f > 0.02; }
        var red = h != null ? clamp((h - 1) / 0.7, 0, 1) * power.plate : 0; g.hot.material.emissiveIntensity = red * 2.4; if (f > 0) any = true;
      }); meters.forEach(function (e) { e.needle.rotation.z = (50 - 100 * clamp((e.mA || 0) * power.plate / e.full, 0, 1.04)) * DEG; e.face.material.emissiveIntensity = 0.22 * power.fil; }); jewels.forEach(function (j) { j.material.emissiveIntensity = 0.05 + 3 * smooth(power.fil); }); dusk(power.fil); wireU.uFlow.value = power.plate; wireU.uSig.value = power.sig; return any;
    }

    // ------------------------------------------------------------------ the camera
    var eye = { keep: null, th: -0.42, ph: 0.98, r: 900, x: 0, y: 0, z: 60 }, aim = Object.assign({}, eye), inset = { r: 0, t: 0, b: 0, l: 0 };
    /* The whole amplifier in the room that is left between the message above and what lies at the foot and the side: its
       corners thrown on the picture from where the eye is, the distance that just holds them, and the aim that centres them. */
    var focus = null;   // of two boxes, the one looked at; null: both
    function frame(now, w0, h0) {
      if (!model) return; var seen = dims.boxes.filter(function (b, k) { return focus == null || k === focus; }), xa = seen[0].x - seen[0].w / 2 - FRAME, xb = seen[seen.length - 1].x + seen[seen.length - 1].w / 2 + FRAME; function mine(c) { return focus == null || (c.box || 0) === focus; } var H = h0 || host.clientHeight || 1, w = Math.max(80, (w0 || host.clientWidth || 1) - inset.r - inset.l) * 0.94, h = Math.max(80, H - inset.t - inset.b) * 0.95, D = dims.d / 2 + FRONT, un = go.roll > 0.5, k = Math.tan(camera.fov * DEG / 2) * 2 / H;
      var S = Math.sin(aim.ph), C = Math.cos(aim.ph), sn = Math.sin(aim.th), cs = Math.cos(aim.th), back = [S * sn, C, S * cs], rt = [cs, 0, -sn], uu = [-C * sn, S, -C * cs], P = [], e = go.lift, top = un ? axle(PI, e) + H0 - 3 + FOOT - 26 : 0, i, j;
      function add(x, y, z) { P.push([x, z, -y]); }
      if (IN) { [xa, xb].forEach(function (x) { [-1, 1].forEach(function (b) { add(x, b * D, 0); add(x, b * D, FOOT + H0 + 3 + e * APART.frame); if (dims.boxes[1]) add(x, D + 52, 0); }); }); model.parts.forEach(function (c) { if (c.tall && mine(c)) add(c.x, -c.y, FOOT + 6 + (c.base || 0) + (c.body.h || 30) + 8 + e * APART.low); }); ghosts.forEach(function (g) { if (mine(g.c)) add(g.c.x, -g.c.y, FOOT + 6 + (g.c.base || 0) + (g.c.body.h || 20) + 20); }); }
      else {      [xa, xb].forEach(function (x, n) { [-1, 1].forEach(function (b) { if (un) { add(x + (n ? 26 : -26), b * D, top + e * APART.frame); add(x, b * D, top - H0 - 6 - e * APART.top); } else { add(x, b * D, 0); add(x, b * D, H0 + FOOT + 4 + e * APART.frame); } }); if (dims.boxes[1]) add(x, -D - 52, 0); });   // (two boxes have their names on the bench in front of them)
      if (!un) model.parts.forEach(function (c) { if (c.side === 'top' && mine(c)) add(c.x, c.y, H0 + FOOT + high(c) + 10 + e * (APART.frame + APART.top)); }); if (!un) ghosts.forEach(function (g) { if (g.c.side === 'top' && mine(g.c)) add(g.c.x, g.c.y, H0 + FOOT + (g.c.body.h || 30) + 34); }); }
      var T3 = [(xa + xb) / 2, un && !IN ? top - 40 : 50, 0], r = 700; for (i = 0; i < 9; i++) {
        var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (j = 0; j < P.length; j++) { var v = [P[j][0] - T3[0], P[j][1] - T3[1], P[j][2] - T3[2]], dep = Math.max(60, r - (v[0] * back[0] + v[1] * back[1] + v[2] * back[2])), X = (v[0] * rt[0] + v[2] * rt[2]) / dep / k, Y = (v[0] * uu[0] + v[1] * uu[1] + v[2] * uu[2]) / dep / k; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
        var mx = (x0 + x1) / 2 * k * r, my = (y0 + y1) / 2 * k * r; T3[0] += rt[0] * mx + uu[0] * my; T3[1] += uu[1] * my; T3[2] += rt[2] * mx + uu[2] * my; r *= clamp(Math.max((x1 - x0) / w, (y1 - y0) / h), 0.6, 1.6);
      }
      aim.r = clamp(r, 200, 2800); aim.x = T3[0]; aim.y = -T3[2]; aim.z = T3[1]; if (now) Object.assign(eye, aim); poke();
    }
    function place() {
      var s = Math.sin(eye.ph), c = Math.cos(eye.ph), tx = eye.x, ty = eye.z, tz = -eye.y; camera.position.set(tx + eye.r * s * Math.sin(eye.th), ty + eye.r * c, tz + eye.r * s * Math.cos(eye.th)); camera.lookAt(tx, ty, tz);
      camera.near = Math.max(10, eye.r * 0.12); camera.far = eye.r * 5 + 1500; camera.updateProjectionMatrix();
    }
    function cover(b, r, t, l) { b = Math.max(0, Math.round(b || 0)); r = Math.max(0, Math.round(r || 0)); t = Math.max(0, Math.round(t || 0)); l = Math.max(0, Math.round(l || 0)); if (b === inset.b && r === inset.r && t === inset.t && l === inset.l) return; inset.b = b; inset.r = r; inset.t = t; inset.l = l; size(); frame(false); }
    function size() { var w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; camera.aspect = w / h; ruler(); if (inset.b || inset.r || inset.t || inset.l) camera.setViewOffset(w, h, (inset.r - inset.l) / 2, (inset.b - inset.t) / 2, w, h); else camera.clearViewOffset(); poke(); }

    // ------------------------------------------------------------------ drawing, only when something moves
    function poke(shadow) { need = true; if (shadow) shadowDue = true; if (!raf) { last = root.performance.now(); raf = root.requestAnimationFrame(tick); } }
    function tick(t) {
      raf = 0; if (dead) return; var dt = Math.min(0.05, (t - last) / 1000), moving = false; last = t; T0 += dt;
      if (film) { step(dt); moving = shadowDue = true; }
      if (flip) { flip.t += dt / (o.still ? 0.001 : 1.25); var u = clamp(flip.t, 0, 1); if (flip.to) { st.grip = clamp(u / 0.28, 0, 1); st.roll = flip.from + (1 - flip.from) * ease((u - 0.18) / 0.82); } else { st.roll = flip.from * (1 - ease(u / 0.82)); st.grip = clamp((1 - u) / 0.24, 0, 1); } moving = shadowDue = true; if (u >= 1) flip = null; }
      ['lift', 'xray'].forEach(function (k) { if (Math.abs(st[k] - go[k]) > 0.002) { st[k] = toward(st[k], go[k], 1 - Math.pow(0.0002, dt)); moving = shadowDue = true; } else st[k] = go[k]; });
      Object.keys(parts).forEach(function (id) { var g = parts[id], q = g.goal; if (!q || g.held) return; var d = Math.abs(g.position.x - q.x) + Math.abs(g.position.y - q.y) + Math.abs(g.position.z - q.z); if (d > 0.05) { var f = 1 - Math.pow(0.00002, dt); g.position.set(toward(g.position.x, q.x, f), toward(g.position.y, q.y, f), toward(g.position.z, q.z, f)); moving = shadowDue = true; } else g.position.set(q.x, q.y, q.z); });
      ['fil', 'bplus', 'plate', 'sig'].forEach(function (k) { if (Math.abs(power[k] - want[k]) > 0.003) { power[k] = toward(power[k], want[k], 1 - Math.pow(k === 'fil' ? 0.16 : 0.02, dt)); moving = true; } else power[k] = want[k]; });
      ['th', 'ph', 'r', 'x', 'y', 'z'].forEach(function (k) { var e = k === 'r' ? 0.3 : k === 'th' || k === 'ph' ? 0.0006 : 0.05; if (Math.abs(eye[k] - aim[k]) > e) { eye[k] = toward(eye[k], aim[k], 1 - Math.pow(0.00012, dt)); moving = true; } else eye[k] = aim[k]; });
      if (ghosts.length || Object.keys(marked).some(function (k) { return marked[k] === 'lit'; })) { var beat = o.still ? 0.6 : 0.5 + 0.5 * Math.sin(T0 * 3.6); ghosts.forEach(function (g) { g.mat.opacity = Math.min(1, (g.id === overId ? 0.85 : g.lit ? (g.sug ? 0.34 + 0.24 * beat : 0.22 + 0.12 * beat) : g.plan ? 0.27 : g.need ? 0.2 : 0.12) * (g.small && !g.plan ? 2 : 1)); g.mat.emissiveIntensity = g.id === overId ? 1.6 : g.lit ? 1 : 0.7; }); paint.lit.emissiveIntensity = 0.3 + 0.4 * beat; if (!o.still) moving = moving || ghosts.some(function (g) { return g.lit; }); }
      if (o.tick && o.tick(dt)) moving = true;
      wireU.uTime.value = T0; pose(); var lit = light(); place();
      if (shadowDue) { renderer.shadowMap.needsUpdate = true; shadowDue = false; } renderer.render(scene, camera); if (o.drawn) o.drawn();
      need = false; var runs = power.plate > 0.02 && live && live.flow && !o.still; void lit; if ((moving || runs) && !raf) raf = root.requestAnimationFrame(tick);
    }

    // ------------------------------------------------------------------ put together before your eyes
    /* The build once more, from nothing, in a builder's order: the frame closes round its deck; sockets and iron go on, the
       heaviest first; it turns over; jacks, boards and the small parts go in; the wires follow, heaters first and grids
       last; it turns back, and the valves are plugged in. Everything lands where it already stood: the film changes nothing.
       It takes about ten seconds; cut() ends it at once. */
    var film = null;
    function play(done) {
      if (!model || film || o.still) return false; var L = [], t = 1.15, th0 = IN ? PI : 0, was = Object.assign({}, want), tops = {}, lows = {}, plugs = {}, n, gap;
      function part(t0, dur, f, snd) { L.push({ a: t0, b: t0 + dur, f: f, snd: snd, u: -1 }); }
      function out(u) { return 1 - Math.pow(1 - u, 3); }
      function group(to, c, g) { (to[c.at + (c.box || 0)] = to[c.at + (c.box || 0)] || { size: 0, list: [] }).list.push(g); to[c.at + (c.box || 0)].size = Math.max(to[c.at + (c.box || 0)].size, (c.body.l || c.body.dia || 10) * (c.body.w || c.body.dia || 10) * (c.body.h || 10)); }
      function order(q) { return Object.keys(q).map(function (k) { return q[k]; }).sort(function (a, b) { return b.size - a.size; }); }
      Object.keys(parts).forEach(function (id) { var g = parts[id], c = g.c; g.held = true; if (g.plug) { g.plug.visible = false; group(plugs, c, g); } g.visible = false; if (g.below) g.below.visible = false; if (g.above) g.above.visible = false; group((IN ? !c.tall : c.side === 'under') ? lows : tops, c, g); });
      function drop(q, t0, dur, far, snd) { part(t0, dur, function (u) { q.list.forEach(function (g) { var e = out(u); g.visible = u > 0; if (g.below) g.below.visible = u > 0.9; if (g.above) g.above.visible = u > 0.9; g.position.set(g.goal.x, g.goal.y, g.goal.z + (g.c.side === 'under' ? -1 : 1) * far * (1 - e)); }); }, snd); }
      // the frame and the deck
      gFrame.children.forEach(function (b) { if (b.from) part(0.05, 0.85, function (u) { var e = 170 * (1 - out(u)); b.position.set(b.at[0] + b.from[0] * e, b.at[1] + b.from[1] * e, 0); }); else part(0.8, 0.1, function (u) { b.visible = u > 0; }); });
      part(0.25, 0.8, function (u) { gDeck.visible = u > 0; gDeck.position.z = 150 * (1 - out(u)); }, 'iron'); gCable.visible = false;
      // what stands on it, the largest first
      var a = order(tops); gap = Math.min(0.2, 1.8 / Math.max(1, a.length)); a.forEach(function (q, i) { drop(q, t + i * gap, 0.5, 210, 'iron'); }); t += a.length * gap + 0.55; var t1 = t;
      part(0, t1, function (u) { aim.th = eye.th = th0 - 1.05 + 0.5 * smooth(u); });
      // over; then what is underneath: boards, then all that sits on them and beside them
      if (!IN) { part(t, 0.01, function (u) { if (u > 0) bench3.turn('under'); }); t += 1.45; } var bs = gBoards.children.slice(); bs.forEach(function (b, i) { b.visible = false; part(t + i * 0.05, 0.4, function (u) { b.visible = u > 0; b.off = -130 * (1 - out(u)); }, i % 2 ? null : 'small'); }); t += bs.length * 0.05 + 0.3;
      a = order(lows); gap = Math.min(0.1, 1.7 / Math.max(1, a.length)); a.forEach(function (q, i) { drop(q, t + i * gap, 0.36, 130, 'small'); }); t += a.length * gap + 0.42;
      // the wires, in the order they are soldered
      var idx = wireMesh ? wireMesh.geometry.index.count : 0; if (wireMesh) { gWires.visible = false; part(t, 2.5, function (u) { gWires.visible = u > 0; if (wireMesh) wireMesh.geometry.setDrawRange(0, u >= 1 ? Infinity : Math.floor(idx * u / 3) * 3); }); t += 2.75; }
      // the camera comes in close while it is wired
      var near = 0; part(t1 + 1.2, t - t1 - 1.2, function (u) { aim.th = th0 - 0.5 + 0.34 * smooth(u); if (u > 0) { near = near || aim.r; aim.r = near * (1 - 0.24 * smooth(u * 2.2)); } });
      // back, and the valves
      if (!IN) { part(t, 0.01, function (u) { if (u > 0) bench3.turn('top'); }); t += 1.4; } else t += 0.3; a = order(plugs); gap = Math.min(0.26, 1.3 / Math.max(1, a.length)); a.forEach(function (q, i) { part(t + i * gap, 0.62, function (u) { var e = out(u); q.list.forEach(function (g) { g.plug.visible = u > 0; g.plug.position.z = 150 * (1 - e); g.plug.rotation.z = 0.5 * (1 - e); }); }, 'valve'); }); n = t; t += a.length * gap + 0.5;
      part(n, t - n, function (u) { gCable.visible = u > 0; aim.th = th0 - 0.16 - 0.26 * smooth(u); });
      want = { fil: 0, bplus: 0, plate: 0, sig: 0 }; Object.assign(power, want); if (go.roll) bench3.turn('top', true); st.lift = go.lift = 0; st.xray = go.xray = 0; eye.th = aim.th = th0 - 1.05; frame(true);
      film = { t: 0, end: t + 0.15, list: L, was: was, done: done || null }; step(0); poke(true); return true;
    }
    function step(dt) { film.t += dt; film.list.forEach(function (q) { var u = clamp((film.t - q.a) / (q.b - q.a), 0, 1); if (u === q.u) return; if (u >= 1 && q.u < 1 && q.snd && o.land && dt) o.land(q.snd); q.u = u; q.f(u); }); if (film && film.t >= film.end) cut(); }
    // the end, early or not: everything stands, lit as it was
    function cut() {
      if (!film) return; var f = film; film = null; Object.keys(parts).forEach(function (id) { var g = parts[id]; g.held = false; g.visible = true; g.position.set(g.goal.x, g.goal.y, g.goal.z); if (g.plug) { g.plug.visible = true; g.plug.position.z = 0; g.plug.rotation.z = 0; } if (g.below) g.below.visible = true; if (g.above) g.above.visible = true; });
      gBoards.children.forEach(function (b) { b.visible = true; b.off = 0; }); gFrame.children.forEach(function (b) { b.visible = true; if (b.from) b.position.set(b.at[0], b.at[1], 0); }); gDeck.visible = gWires.visible = gCable.visible = true; gDeck.position.z = 0; if (wireMesh) wireMesh.geometry.setDrawRange(0, Infinity);
      want = f.was; aim.th = bench3.home(); if (!IN && (go.roll || flip)) bench3.turn('top', true); else frame(false); poke(true); if (f.done) f.done();
    }

    // ------------------------------------------------------------------ what is under the finger
    var ray = new T.Raycaster(), gPick = new T.Group(), boxes = []; body.add(gPick); gPick.visible = false;
    function picks() {
      boxes = []; if (!model) return; model.parts.forEach(function (c) { var q = Ph.room(c.body, c.r), h = c.wall ? 44 : c.side === 'top' ? high(c) + (c.type === 'valve' ? 8 : 2) : (c.body.h || 10) + (c.type === 'valve' ? 8 : 2), z = c.side === 'under' ? [-PLATE - (c.base || 0) - h, -PLATE - (c.base || 0)] : [0, h]; if (c.side === 'top' && c.body.side === 'top') Ph.shade(c, c.x, c.y, c.r).forEach(function (u) { boxes.push({ c: c, low: true, b: new T.Box3(new T.Vector3(u.x0, u.y0, -PLATE - 12), new T.Vector3(u.x1, u.y1, -PLATE)) }); }); if (c.wall === 'deck') boxes.push({ c: c, up: true, b: new T.Box3(new T.Vector3(c.x - 16, c.y - 16, -3), new T.Vector3(c.x + 16, c.y + 16, 22)) }); boxes.push({ c: c, b: new T.Box3(new T.Vector3(c.x - q[0] / 2 - 1, c.y - q[1] / 2 - 1, z[0]), new T.Vector3(c.x + q[0] / 2 + 1, c.y + q[1] / 2 + 1, z[1])) }); });
      model.boards.forEach(function (b) { var q = b.r % 180 ? [b.d, b.w] : [b.w, b.d]; boxes.push({ board: b, b: new T.Box3(new T.Vector3(b.x - q[0] / 2, b.y - q[1] / 2, -PLATE - 12), new T.Vector3(b.x + q[0] / 2, b.y + q[1] / 2, -PLATE)) }); });
    }
    function rayAt(cx, cy) { var r = canvas.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1), camera); body.updateWorldMatrix(true, false); var inv = new T.Matrix4().copy(body.matrixWorld).invert(); return ray.ray.clone().applyMatrix4(inv); }
    // the part under a point of the screen, or the nearest one within a finger's width; the deck hides the other side
    // (places: only the places that glow, whatever stands in front of them: for a part in the hand)
    function hit(cx, cy, slack, places) {
      var R = rayAt(cx, cy), best = null, v = new T.Vector3(), deckT = Infinity, D = dims.d / 2, t; if ((st.xray < 0.5 || go.roll > 0.5) && Math.abs(R.direction.z) > 1e-6) { t = -R.origin.z / R.direction.z; R.at(t, v); if (t > 0 && Math.abs(v.y) < D && dims.boxes.some(function (b) { return Math.abs(v.x - b.x) < b.w / 2; })) deckT = t; }
      var up = R.direction.z > 0;   // looking up from underneath: what stands on the deck is behind it, its sockets and lugs are not
      if (!places) boxes.forEach(function (q) { if (deckT < Infinity && (!q.up && (q.board || q.low || q.c.side === 'under')) !== up) return; var p = R.intersectBox(q.b, v); if (!p) return; var d = v.distanceTo(R.origin); if (q.board) d += 6; if (!best || d < best.d) best = { d: d, q: q }; });
      ghosts.forEach(function (g) { if (!g.c.wall && deckT < Infinity && (g.c.side === 'under') !== up) return; var p = R.intersectBox(g.box, v); if (!p) return; var d = v.distanceTo(R.origin); if (d > deckT + 1 || (places && !g.lit)) return; if (g.lit) d -= 60; if (g.sug) d -= 25; if (!best || d < best.d) best = { d: d, ghost: g.id }; });
      if (!best && slack) { var gr = canvas.getBoundingClientRect(), gn = null; ghosts.forEach(function (g) { if ((g.c.side === 'under') !== (R.direction.z > 0)) return; var s = screen(g.box.getCenter(new T.Vector3())), d = Math.hypot(s.x - (cx - gr.left), s.y - (cy - gr.top)); if (d < slack * 1.3 && (!gn || d < gn.d)) gn = { d: d, ghost: g.id }; }); if (gn) best = gn; }
      if (best && best.ghost) return { ghost: best.ghost };
      if (!best && slack && !places) { var r = canvas.getBoundingClientRect(), n = null; boxes.forEach(function (q) { if (q.board) return; if ((!q.up && (q.low || q.c.side === 'under')) !== (R.direction.z > 0)) return; var s = screen(q.b.getCenter(new T.Vector3())), d = Math.hypot(s.x - (cx - r.left), s.y - (cy - r.top)); if (d < slack && (!n || d < n.d)) n = { d: d, q: q }; }); best = n; }
      return best ? (best.q.c ? { part: best.q.c } : { board: best.q.board }) : null;
    }
    // a box on the screen: its middle, its foot and its head, from the eight corners of its frame
    function outline(k) { var b = dims.boxes[k], x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; if (!b) return null; [-1, 1].forEach(function (i) { [-1, 1].forEach(function (j) { [3, -H0 - FOOT].forEach(function (z) { var s = screen(new T.Vector3(b.x + i * (b.w / 2 + FRAME), (j < 0 ? -b.d / 2 - FRONT : b.d / 2 + FRAME), z)); x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); }); }); }); return { x: (x0 + x1) / 2, x0: x0, x1: x1, top: y0, foot: y1 }; }
    function screen(v) { var r = canvas.getBoundingClientRect(), p = v.clone().applyMatrix4(body.matrixWorld).project(camera); return { x: (p.x + 1) / 2 * r.width, y: (1 - p.y) / 2 * r.height, z: p.z }; }
    // the wire nearest a point of the screen, within so many pixels, where wires are in sight; and every wire of its net in light
    function wireAt(cx, cy, slack) {
      if (!model || (go.roll < 0.5 && st.xray < 0.5 && st.lift < 0.3)) return null; var r = canvas.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, best = null, v = new T.Vector3();
      model.wires.forEach(function (w, i) { var a = null, was = null; w.pts.forEach(function (p) { v.set(p[0], p[1], -PLATE - p[2] - st.lift * APART.wires).applyMatrix4(body.matrixWorld).project(camera); var b = [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height]; if (a) { var dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y); if (d < slack && (!best || d < best.d)) best = { d: d, i: i, w: w, at: [was[0] + (p[0] - was[0]) * t, was[1] + (p[1] - was[1]) * t, was[2] + (p[2] - was[2]) * t] }; } a = b; was = p; }); });
      return best;
    }
    /* A test probe clipped to a wire at a point of it, its lead going over the frame and off the bench. It is only there
       with the wiring in sight. */
    var gProbe = new T.Group(); body.add(gProbe);
    function probe(p) {
      clear(gProbe); gProbe.on = !!p; if (!p) { poke(); return; }
      var b = dims.boxes.filter(function (x) { return Math.abs(p[0] - x.x) <= x.w / 2 + 1; })[0] || dims.boxes[0], sd = b === dims.boxes[1] || p[0] >= b.x ? 1 : -1, k = new K.Kit(), g = new T.Group(), up = new T.Vector3(0.42 * sd, -0.3, -1).normalize(), end = sd > 0 ? dims.x1 : dims.x0;
      k.add(K.cyl('z', 0, 0, 0, 8, 0.5, 1.3, 12), 'bright'); k.add(K.cyl('z', 0, 0, 7.6, 20, 1.7, 2.5, 16), 'black'); k.add(K.cyl('z', 0, 0, 20, 22, 5.2, null, 24), 'black'); k.add(K.cyl('z', 0, 0, 22, 25, 3.7, null, 20), ['#c49d5c', 0.3, 0.4]); k.add(K.cyl('z', 0, 0, 25, 66, 3.5, 3.1, 20), 'anthracite'); k.add(K.cyl('z', 0, 0, 66, 76, 2.2, 1.6, 12), 'rubber');
      g.add(mesh(k.done(), K.solid)); g.position.set(p[0], p[1], -PLATE - p[2]); g.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), up); gProbe.add(g);
      var tail = g.position.clone().addScaledVector(up, 75), buf = { p: [], n: [], c: [], m: [], f: [], i: [] }, y = p[1] - 46;
      sweep(buf, soften([tail, tail.clone().addScaledVector(up, 46), new T.Vector3(end + sd * 34, y, -H0 - 64), new T.Vector3(end + sd * 96, y - 24, -H0 + 10), new T.Vector3(end + sd * 420, y - 130, -H0 + 24)], 40), 1.7, '#2b2c2f', small ? 6 : 9, []); for (var i = 0; i < buf.m.length; i += 2) buf.m[i + 1] = 0.7;
      var q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(buf.p, 3)); q.setAttribute('normal', new T.Float32BufferAttribute(buf.n, 3)); q.setAttribute('color', new T.Float32BufferAttribute(buf.c, 3)); q.setAttribute('mr', new T.Float32BufferAttribute(buf.m, 2)); q.setIndex(buf.i); gProbe.add(mesh(q, K.solid)); poke(true);
    }
    // dimension lines on the deck, as on a drawing: a thin line, a stroke across each end; red where there is no room
    var gDims = new T.Group(), inkDim = new T.MeshBasicMaterial({ color: '#f3d9a2', transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, toneMapped: false }), inkBad = inkDim.clone(); inkBad.color.set('#ff8c74'); body.add(gDims);
    function measure(list, side) {
      clear(gDims); if (!list || !list.length) { poke(); return; } var k = new K.Kit(), r = new K.Kit(), z = side === 'under' ? -PLATE - 1.6 : 0.7;
      list.forEach(function (g) { var a = g.at, h = a[1] === a[3], q = g.mm < 3 ? r : k, w = 0.45, t = 5, s = ['#f0d59a', 0, 0.6]; function b(x0, y0, x1, y1) { q.add(K.box(Math.min(x0, x1), Math.min(y0, y1), z, Math.max(x0, x1), Math.max(y0, y1), z + 0.6), s); } if (h) { b(a[0], a[1] - w, a[2], a[1] + w); b(a[0] - w, a[1] - t, a[0] + w, a[1] + t); b(a[2] - w, a[1] - t, a[2] + w, a[1] + t); } else { b(a[0] - w, a[1], a[0] + w, a[3]); b(a[0] - t, a[1] - w, a[0] + t, a[1] + w); b(a[0] - t, a[3] - w, a[0] + t, a[3] + w); } });
      [[k, inkDim], [r, inkBad]].forEach(function (q) { if (!q[0].i.length) return; var d = new T.Mesh(q[0].done(), q[1]); d.renderOrder = 9; gDims.add(d); }); poke();
    }
    var netMesh = null, netNow = null;
    function litNet(net) {
      if (net === netNow) return; netNow = net; if (netMesh) { gWires.remove(netMesh); netMesh.geometry.dispose(); netMesh.material.dispose(); netMesh = null; }
      if (net && model) { var buf = { p: [], n: [], c: [], m: [], f: [], i: [] }; model.wires.forEach(function (w) { if (w.cable || (w.net !== net && w.net2 !== net)) return; var a = w.pair ? endAt(w.ends[0][0]).add(endAt(w.ends[0][1])).multiplyScalar(0.5) : endAt(w.ends[0]), b = w.pair ? endAt(w.ends[1][0]).add(endAt(w.ends[1][1])).multiplyScalar(0.5) : endAt(w.ends[1]); sweep(buf, soften(course(w, a, b), 5), w.pair ? 3 : 2.1, '#ffffff', 6, []); });
        if (buf.i.length) { var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(buf.p, 3)); g.setIndex(buf.i); netMesh = new T.Mesh(g, new T.MeshBasicMaterial({ color: '#ffcf7d', transparent: true, opacity: 0.55, depthWrite: false })); netMesh.renderOrder = 5; gWires.add(netMesh); } } poke();
    }
    // where a screen point falls on the deck's plane, on a side
    function onDeck(cx, cy, side, h) { var R = rayAt(cx, cy), z = side === 'under' ? -PLATE - (h || 0) : (h || 0), t = (z - R.origin.z) / R.direction.z; if (!(t > 0)) return null; return R.at(t, new T.Vector3()); }

    // the view as a picture file, w by h pixels: rendered and read in one breath; the eye goes back to where it was
    var shooting = false;
    function picture(w, h, type, q) {
      var eye0 = Object.assign({}, eye), aim0 = Object.assign({}, aim), side = inset; inset = { r: 0, t: 0, b: 0, l: 0 }; if (film) cut(); shooting = true;
      var was = [camera.aspect, renderer.getPixelRatio()]; renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.clearViewOffset(); var hw = Object.getOwnPropertyDescriptor(host, 'clientWidth'); void hw;
      frame(true, w, h); Object.assign(eye, aim); st.roll = go.roll; st.lift = go.lift; Object.assign(power, want); Object.keys(parts).forEach(function (id) { var g = parts[id]; if (g.goal) g.position.set(g.goal.x, g.goal.y, g.goal.z); }); pose(); light(); place(); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
      var url = canvas.toDataURL(type || 'image/webp', q || 0.86); renderer.setPixelRatio(was[1]); inset = side; shooting = false; Object.assign(eye, eye0); Object.assign(aim, aim0); size(); shadowDue = true; return url;
    }
    var dead = false; size();
    function close() { dead = true; if (raf) root.cancelAnimationFrame(raf); raf = 0; renderer.dispose(); if (canvas.parentNode) canvas.parentNode.removeChild(canvas); if (renderer.forceContextLoss) renderer.forceContextLoss(); }
    var bench3 = {
      canvas: canvas, picture: picture, show: show, wireAt: wireAt, probe: probe, measure: measure, net: litNet, size: size, frame: frame, poke: poke, close: close, hit: hit, veiled: function () { return veiled; }, screen: screen, onDeck: onDeck, outline: outline, live: energise, meters: function () { return meters; }, stage: stage, move: move, mark: marks, ghosts: haunt, over: function (id) { if (id !== overId) { overId = id; poke(); } }, inset: cover, parts: parts, eye: eye, aim: aim, st: st, go: go, T: T, K: K, boards: gBoards,
      model: function () { return model; }, film: play, cut: cut, filming: function () { return !!film; }, focus: function (k) { if (k === undefined) return focus; k = model && model.split ? k : null; if (k === focus) return focus; focus = k; frame(false); return focus; }, side: function () { return go.roll > 0.5 ? 'under' : 'top'; }, dims: function () { return dims; }, info: function () { return renderer.info.render; }, sheet: function () { return K.tex.image; },
      home: function () { return IN ? PI - 0.42 : -0.42; }, inside: function () { return IN; },
      turn: function (side, now) { if (IN) return; var to = side === 'under' ? 1 : 0; if (go.roll === to && !now) return; go.roll = to; if (now) { st.roll = to; st.grip = to; flip = null; shadowDue = true; } else flip = { to: to, from: st.roll, t: 0 }; veil(); aim.ph = to ? Math.min(aim.ph, 0.52) : Math.max(aim.ph, 0.9); frame(now); poke(true); },
      layers: function (e, now) { var was = go.lift; go.lift = clamp(e, 0, 1); if (was < 0.04 && go.lift >= 0.04) { eye.keep = aim.ph; } if (go.lift >= 0.04) aim.ph = Math.max(aim.ph, go.roll > 0.5 ? 0.98 : 1.2); else if (eye.keep != null) { aim.ph = eye.keep; eye.keep = null; } if (now) st.lift = go.lift; frame(now); poke(true); }, xray: function (on, now) { setTimeout(veil, 0); go.xray = on ? 1 : 0; if (now) st.xray = go.xray; poke(true); },
      world: function (c) { return new T.Vector3(c.x, c.y, c.side === 'under' ? -PLATE - (c.base || 0) - (c.body.h || 10) : (c.body.h || 10)); }, scene: scene, renderer: renderer, camera: camera
    };
    return bench3;
  }
  root.Bench3D = { load: load, open: open, INK: INK };
})(typeof self !== 'undefined' ? self : this);
