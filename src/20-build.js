// ---------------------------------------------------------------- build: every part of MODEL.parts becomes a node
// All geometry is authored in the model's own axes (x right, y rear, z up, millimetres).
// One rotation on `world` turns that into three.js axes: three = (x - cx, z, cy - y).
const world = new T.Group();
world.rotation.x = -PI / 2;
const LAYOUT = MODEL.scene.default_layout;
(function () {
  const b = MODEL.units.amp.bbox, o = LAYOUT.amp_origin;
  world.position.set(-(o[0] + (b.min[0] + b.max[0]) / 2), 0, o[1] + (b.min[1] + b.max[1]) / 2);
})();
scene.add(world);
const unitG = {};
Object.keys(MODEL.units).forEach((g) => {
  const o = LAYOUT[g + '_origin'] || [0, 0, 0];
  unitG[g] = new T.Group(); unitG[g].position.set(o[0], o[1], o[2]); world.add(unitG[g]);
});

const nodes = {}, partById = {};
const live = { needles: [], tubeLights: [], filaments: [], status: {}, knob: null, toggle: null, rect: null };

function aabb(p) {                                   // bounding box of a part in its unit's axes
  if (p.shape === 'box') return [p.min, p.max];
  if (p.shape === 'cylinder') {
    const r = p.r, c = p.center;
    if (p.axis === 'z') return [[c[0] - r, c[1] - r, p.a0], [c[0] + r, c[1] + r, p.a1]];
    if (p.axis === 'x') return [[p.a0, c[0] - r, c[1] - r], [p.a1, c[0] + r, c[1] + r]];
    return [[c[0] - r, p.a0, c[1] - r], [c[0] + r, p.a1, c[1] + r]];
  }
  const hs = p.profile.map((q) => q[0]), r = Math.max.apply(null, p.profile.map((q) => q[1])), o = p.origin;
  const k = 'xyz'.indexOf(p.axis), mn = [o[0] - r, o[1] - r, o[2] - r], mx = [o[0] + r, o[1] + r, o[2] + r];
  mn[k] = o[k] + Math.min.apply(null, hs); mx[k] = o[k] + Math.max.apply(null, hs);
  return [mn, mx];
}
const centreOf = (p) => { const b = aabb(p); return [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, (b[0][2] + b[1][2]) / 2]; };

// ---- geometry helpers
function addMesh(node, geo, material, o) {
  o = o || {};
  const m = new T.Mesh(geo, material);
  m.castShadow = o.cast !== false; m.receiveShadow = o.recv !== false;
  m.userData.partId = node.userData.id;
  if (o.deco) m.userData.deco = true;
  if (o.nopick) m.userData.nopick = true;
  (o.parent || node).add(m);
  return m;
}
function boxGeo(mn, mx) {
  const w = mx[0] - mn[0], d = mx[1] - mn[1], h = mx[2] - mn[2], g = new T.BoxGeometry(w, d, h), uv = g.attributes.uv;
  const dims = [[h, d], [h, d], [w, h], [w, h], [w, d], [w, d]];   // texture coordinates in mm, so grain keeps its size
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]); }
  g.translate((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2);
  return g;
}
function place(g, axis, c) {                         // geometry built along +Y, moved onto the part's axis
  if (axis === 'z') { g.rotateX(PI / 2); g.translate(c[0], c[1], 0); }
  else if (axis === 'y') g.translate(c[0], 0, c[1]);
  else { g.rotateZ(-PI / 2); g.translate(0, c[0], c[1]); }
  return g;
}
function cylGeo(axis, c, a0, a1, r, seg, open, r2) {
  const g = new T.CylinderGeometry(r2 == null ? r : r2, r, a1 - a0, seg || 48, 1, !!open);
  g.translate(0, (a0 + a1) / 2, 0);
  return place(g, axis, c);
}
function latheGeo(axis, c, pts, seg) {               // pts: [distance along the axis, radius]
  return place(new T.LatheGeometry(pts.map((q) => new T.Vector2(Math.max(q[1], 0.001), q[0])), seg || 64), axis, c);
}
function flat(g, axis, c, h) {                       // a flat XY shape set square to the axis at distance h
  if (axis === 'z') g.translate(c[0], c[1], h);
  else if (axis === 'y') { g.rotateX(PI / 2); g.translate(c[0], h, c[1]); }
  else { g.rotateY(PI / 2); g.translate(h, c[0], c[1]); }
  return g;
}
function tubeParts(node, axis, c, a0, a1, ri, ro, material, o) {   // a ring with a real hole
  addMesh(node, cylGeo(axis, c, a0, a1, ro, 64, true), material, o);
  addMesh(node, cylGeo(axis, c, a0, a1, ri, 64, true), material, o);
  addMesh(node, flat(new T.RingGeometry(ri, ro, 64), axis, c, a0), material, o);
  addMesh(node, flat(new T.RingGeometry(ri, ro, 64), axis, c, a1), material, o);
}
function roundRect(P, x0, y0, x1, y1, r) {
  r = Math.min(r || 0, (x1 - x0) / 2, (y1 - y0) / 2);
  P.moveTo(x0 + r, y0); P.lineTo(x1 - r, y0);
  if (r) P.absarc(x1 - r, y0 + r, r, -PI / 2, 0, false);
  P.lineTo(x1, y1 - r);
  if (r) P.absarc(x1 - r, y1 - r, r, 0, PI / 2, false);
  P.lineTo(x0 + r, y1);
  if (r) P.absarc(x0 + r, y1 - r, r, PI / 2, PI, false);
  P.lineTo(x0, y0 + r);
  if (r) P.absarc(x0 + r, y0 + r, r, PI, 1.5 * PI, false);
  return P;
}
function rod(node, a, b, r, material, o) {
  const A = new T.Vector3(a[0], a[1], a[2]), B = new T.Vector3(b[0], b[1], b[2]);
  const m = addMesh(node, new T.CylinderGeometry(r, r, A.distanceTo(B), 8), material, o);
  m.position.copy(A).add(B).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return m;
}
function decal(material) {                           // thin overlays (legends, floors) that must not flicker against the surface below
  material.polygonOffset = true; material.polygonOffsetFactor = 0; material.polygonOffsetUnits = -6;
  material.clippingPlanes = clipPlanes;
  return material;
}
const outerIsLow = (p, k, v) => v < (MODEL.units[p.group].bbox.min[k] + MODEL.units[p.group].bbox.max[k]) / 2;
const pocketPlate = (group) => MODEL.parts.find((q) => q.group === group && (q.cutouts || []).some((c) => c.kind === 'pocket'));

// ---- part builders
function buildPlate(p, node) {                       // plate or lid with real pockets, holes and slots
  const x0 = p.min[0], y0 = p.min[1], z0 = p.min[2], x1 = p.max[0], y1 = p.max[1], z1 = p.max[2], cuts = p.cutouts || [];
  const pockets = cuts.filter((c) => c.kind === 'pocket'), through = cuts.filter((c) => c.kind !== 'pocket');
  const hole = (c) => {
    const P = new T.Path();
    if (c.kind === 'hole') P.absarc(c.center[0], c.center[1], c.r, 0, 2 * PI, false);
    else roundRect(P, c.min[0], c.min[1], c.max[0], c.max[1], c.kind === 'slot' ? Math.min(c.max[0] - c.min[0], c.max[1] - c.min[1]) / 2 : c.corner_r);
    return P;
  };
  const slab = (za, zb, list) => {
    const s = roundRect(new T.Shape(), x0, y0, x1, y1, 0);
    list.forEach((c) => s.holes.push(hole(c)));
    const g = new T.ExtrudeGeometry(s, { depth: zb - za, bevelEnabled: false, curveSegments: 20 });
    g.translate(0, 0, za);
    addMesh(node, g, mat(p.material, p.layer));
  };
  const depth = pockets.length ? Math.max.apply(null, pockets.map((c) => c.depth)) : 0;
  if (!depth) return slab(z0, z1, through);
  slab(z0, z1 - depth, through);
  slab(z1 - depth, z1, cuts);
  pockets.forEach((c) => {
    const g = new T.ShapeGeometry(roundRect(new T.Shape(), c.min[0], c.min[1], c.max[0], c.max[1], c.corner_r), 20);
    g.translate(0, 0, z1 - c.depth + 0.05);
    addMesh(node, g, decal(mat(c.floor_material || p.material, p.layer, 'floor')), { cast: false });
  });
}
function buildShell(p, node) {                       // hollow box: four walls and a floor, open at the top
  const x0 = p.min[0], y0 = p.min[1], z0 = p.min[2], x1 = p.max[0], y1 = p.max[1], z1 = p.max[2], w = p.wall, M = mat(p.material, p.layer);
  addMesh(node, boxGeo([x0 + w, y0 + w, z0], [x1 - w, y1 - w, z0 + p.floor]), M);
  addMesh(node, boxGeo([x0, y1 - w, z0], [x1, y1, z1]), M);
  addMesh(node, boxGeo([x0, y0 + w, z0], [x0 + w, y1 - w, z1]), M);
  addMesh(node, boxGeo([x1 - w, y0 + w, z0], [x1, y1 - w, z1]), M);
  const inset = (p.cutouts || []).find((c) => c.kind === 'inset' && c.face === 'front');
  if (!inset) { addMesh(node, boxGeo([x0, y0, z0], [x1, y0 + w, z1]), M); return; }
  const s = roundRect(new T.Shape(), x0, z0, x1, z1, 0);
  s.holes.push(roundRect(new T.Path(), inset.min[0], inset.min[1], inset.max[0], inset.max[1], inset.corner_r));
  const g = new T.ExtrudeGeometry(s, { depth: inset.depth, bevelEnabled: false, curveSegments: 16 });
  g.rotateX(PI / 2); g.translate(0, y0 + inset.depth, 0);
  addMesh(node, g, M);
  addMesh(node, boxGeo([x0, y0 + inset.depth, z0], [x1, y0 + w, z1]), M);
  const f = new T.ShapeGeometry(roundRect(new T.Shape(), inset.min[0], inset.min[1], inset.max[0], inset.max[1], inset.corner_r), 16);
  f.rotateX(PI / 2); f.translate(0, y0 + inset.depth - 0.05, 0);
  addMesh(node, f, decal(mat(inset.material || p.material, p.layer, 'floor')), { cast: false });
}
function buildTransformer(p, node) {                 // grey core with two copper-coloured coils, inside the part's box
  const d = MODEL.materials[p.material], core = plainMat(d.core, .55, .85, p.layer), wind = plainMat(d.winding, .5, .45, p.layer);
  const x0 = p.min[0], y0 = p.min[1], z0 = p.min[2], dx = p.max[0] - x0, dy = p.max[1] - y0, dz = p.max[2] - z0;
  const alongX = dx >= dy, L = alongX ? dx : dy, W = alongX ? dy : dx, cw = W * .58, off = (W - cw) / 2;
  const b = (a0, a1, w0, w1, za, zb) => alongX ? boxGeo([x0 + a0, y0 + w0, za], [x0 + a1, y0 + w1, zb]) : boxGeo([x0 + w0, y0 + a0, za], [x0 + w1, y0 + a1, zb]);
  addMesh(node, b(0, L, off, off + cw, z0, z0 + dz), core);
  const cl = L * .27, gap = L * .05;
  [[L / 2 - gap / 2 - cl, L / 2 - gap / 2], [L / 2 + gap / 2, L / 2 + gap / 2 + cl]].forEach((r) => addMesh(node, b(r[0], r[1], 0, W, z0 + dz * .1, z0 + dz * .9), wind));
}
function buildBoard(p, node) {                       // circuit board: a slab on its mounting side and some parts on it, inside the part's box
  const mn = p.min, mx = p.max, d = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], n = d.indexOf(Math.min(d[0], d[1], d[2]));
  const low = n === 2 ? true : outerIsLow(p, n, (mn[n] + mx[n]) / 2), th = 1.6, a = mn.slice(), b = mx.slice();
  if (low) b[n] = mn[n] + th; else a[n] = mx[n] - th;
  addMesh(node, boxGeo(a, b), mat(p.material, p.layer));
  const u = (n + 1) % 3, v = (n + 2) % 3, nu = clamp(Math.round(d[u] / 17), 1, 6), nv = clamp(Math.round(d[v] / 17), 1, 6);
  const cu = d[u] / nu, cv = d[v] / nv, avail = d[n] - th, r = rng(hash(p.id)), others = [0, 1, 2].filter((k) => k !== n);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const kind = r(), pos = [0, 0, 0], h = avail * (kind < .4 ? lerp(.8, 1, r()) : lerp(.2, .5, r()));
    pos[u] = mn[u] + (i + .5) * cu; pos[v] = mn[v] + (j + .5) * cv;
    const s0 = low ? mn[n] + th : mx[n] - th - h, s1 = s0 + h;
    if (kind < .65) {
      addMesh(node, cylGeo('xyz'[n], others.map((k) => pos[k]), s0, s1, Math.min(cu, cv) * lerp(.3, .42, r()), 24), plainMat(kind < .4 ? '#14161b' : '#2c2f35', .45, .2, p.layer));
    } else {
      const a2 = pos.slice(), b2 = pos.slice();
      a2[u] -= cu * .34; b2[u] += cu * .34; a2[v] -= cv * .3; b2[v] += cv * .3; a2[n] = s0; b2[n] = s1;
      addMesh(node, boxGeo(a2, b2), plainMat('#1d1e22', .6, .1, p.layer));
    }
  }
}
function buildTube(p, node) {                        // output tube: clear glass with the plate, filament, micas and getter inside
  const o = p.origin, c = [o[0], o[1]], I = p.internals, k = 'interior';
  addMesh(node, latheGeo(p.axis, c, p.profile.map((q) => [q[0] + o[2], q[1]]), 72), mat('glass', p.layer), { cast: false });
  const pm = mat(I.plate_box.material, k, 'mesh');
  pm.alphaMap = TEX.mesh; pm.alphaTest = .5;
  addMesh(node, boxGeo(I.plate_box.min, I.plate_box.max), pm);
  I.micas.forEach((m) => addMesh(node, cylGeo('z', c, m.z - .3, m.z + .3, m.r, 40), plainMat('#cfc8b4', .5, 0, k)));
  const F = I.filament, fm = mat(F.material, k, p.id), hw = F.half_width;
  live.filaments.push(fm);
  const xs = [-hw, -hw / 2, 0, hw / 2, hw], zs = [F.z0, F.z1, F.z0, F.z1, F.z0];
  for (let i = 0; i < 4; i++) rod(node, [o[0] + xs[i], F.y, zs[i]], [o[0] + xs[i + 1], F.y, zs[i + 1]], .32, fm, { cast: false });
  const zBase = o[2] + p.profile[0][0], zTop = Math.max.apply(null, I.micas.map((m) => m.z)), wire = plainMat('#7d8086', .4, .9, k);
  [-1, 1].forEach((s) => rod(node, [o[0] + s * (hw + 3.5), F.y, zBase], [o[0] + s * (hw + 3.5), F.y, zTop], .45, wire));
  const g = [];                                      // silver getter flash inside the top of the bulb
  p.profile.forEach((q, i) => {
    const z = o[2] + q[0];
    if (z < I.getter.from_z) return;
    if (!g.length && i) { const a = p.profile[i - 1], t = (I.getter.from_z - o[2] - a[0]) / (q[0] - a[0]); g.push([I.getter.from_z, lerp(a[1], q[1], t) - .6]); }
    g.push([z - .6, Math.max(q[1] - .6, 0)]);
  });
  addMesh(node, latheGeo(p.axis, c, g, 72), plainMat('#dfe3e6', .12, 1, k), { cast: false });
  const light = new T.PointLight(MODEL.materials[F.material].emissive, 0, 260, 1.7);
  light.position.set(o[0], o[1] + 14, (F.z0 + F.z1) / 2);
  node.add(light); live.tubeLights.push(light);
}
function buildRectifier(p, node) {                   // rectifier tube lying down; glows through the lid slots
  const o = p.origin, c = [o[1], o[2]], hs = p.profile.map((q) => q[0]), h0 = Math.min.apply(null, hs), h1 = Math.max.apply(null, hs);
  const R = Math.max.apply(null, p.profile.map((q) => q[1])), k = 'interior';
  addMesh(node, latheGeo(p.axis, c, p.profile.map((q) => [q[0] + o[0], q[1]]), 64), mat('glass', p.layer), { cast: false });
  addMesh(node, cylGeo('x', c, o[0] + lerp(h0, h1, .22), o[0] + lerp(h0, h1, .82), R * .52, 32, true), mat('tube_plate', k));
  const gm = mat('filament_glow', k, p.id);
  addMesh(node, cylGeo('x', c, o[0] + lerp(h0, h1, .18), o[0] + lerp(h0, h1, .86), R * .2, 16), gm, { cast: false });
  const light = new T.PointLight(MODEL.materials.filament_glow.emissive, 0, 320, 1.6);
  light.position.set(o[0] + (h0 + h1) / 2, c[0], c[1] + R + 4);
  node.add(light);
  live.rect = { mat: gm, light, sheet: null, lid: null };
  const lid = MODEL.parts.find((q) => q.group === p.group && q.shape === 'box' && q.min[2] >= c[1] && (q.cutouts || []).some((s) => s.kind === 'slot'));
  if (!lid) return;
  const slots = lid.cutouts.filter((s) => s.kind === 'slot');
  const ya = Math.min.apply(null, slots.map((s) => s.min[1])), yb = Math.max.apply(null, slots.map((s) => s.max[1]));
  const xa = o[0] + h0 - 26, xb = o[0] + h1 + 26;
  const sm = new T.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(255,150,50,1)'], [.55, 'rgba(255,110,30,.6)'], [1, 'rgba(255,90,20,0)']]), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, side: T.DoubleSide });
  sm.clippingPlanes = clipPlanes;
  const sheet = addMesh(node, new T.PlaneGeometry(xb - xa, yb - ya + 16), sm, { cast: false, recv: false, deco: true, nopick: true });
  sheet.position.set((xa + xb) / 2, (ya + yb) / 2, lid.min[2] - .6);
  live.rect.sheet = sheet; live.rect.lid = lid.id;
}
function buildMeter(p, node) {                       // panel meter: bezel, cream dial, arc scale, red needle
  const d = MODEL.materials.meter, c = p.center, f = p.face, s0 = f.scale_deg[0], s1 = f.scale_deg[1];
  tubeParts(node, 'z', c, p.a0, p.a1, f.r, p.r, plainMat(d.bezel, .35, .3, p.layer));
  const N = 256, cv = canvasOf(N, N), g = cv.getContext('2d'), px = N / 2, py = N * .75, R = N * .425;
  g.fillStyle = d.face; g.fillRect(0, 0, N, N);
  g.strokeStyle = g.fillStyle = d.ink; g.lineCap = 'butt';
  g.lineWidth = 2.5; g.beginPath(); g.arc(px, py, R, (s0 - 90) * DEG, (s1 - 90) * DEG); g.stroke();
  for (let i = 0; i < 7; i++) {
    const th = lerp(s0, s1, i / 6) * DEG, big = i % 3 === 0, len = big ? 13 : 8;
    g.lineWidth = big ? 3.5 : 2.2; g.beginPath();
    g.moveTo(px + Math.sin(th) * R, py - Math.cos(th) * R); g.lineTo(px + Math.sin(th) * (R + len), py - Math.cos(th) * (R + len)); g.stroke();
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 15px ' + getComputedStyle(document.body).fontFamily;
  g.fillText('0', px + Math.sin(s0 * DEG) * (R - 16), py - Math.cos(s0 * DEG) * (R - 16) - 12);
  g.fillText(String(f.full_scale_mA), px + Math.sin(s1 * DEG) * (R - 16), py - Math.cos(s1 * DEG) * (R - 16) - 12);
  g.font = '600 19px ' + getComputedStyle(document.body).fontFamily;
  g.fillText('mA', px, py - 34);
  const fm = finish(new T.MeshStandardMaterial({ map: tex(cv, true), roughness: .8, metalness: 0 }), p.layer, 'face');
  addMesh(node, flat(new T.CircleGeometry(f.r, 48), 'z', c, lerp(p.a0, p.a1, .4)), fm, { cast: false });
  const pivot = new T.Group();
  pivot.position.set(c[0], c[1] - f.r * .5, lerp(p.a0, p.a1, .72));
  node.add(pivot);
  addMesh(node, boxGeo([-.28, -1.5, -.1], [.28, f.r * .85, .1]), plainMat(d.needle, .5, 0, p.layer), { parent: pivot, cast: false });
  addMesh(node, cylGeo('z', [0, 0], -.15, .25, 1.7, 20), plainMat(d.bezel, .4, .3, p.layer), { parent: pivot, cast: false });
  live.needles.push({ pivot, face: f });
}
function setNeedles(mA) { live.needles.forEach((n) => { n.pivot.rotation.z = -lerp(n.face.scale_deg[0], n.face.scale_deg[1], mA / n.face.full_scale_mA) * DEG; }); }
function buildKnob(p, node) {                        // volume knob with skirt and pointer; turns in steps
  const c = p.center, d = MODEL.materials[p.material], M = mat(p.material, p.layer), spin = new T.Group(), o = { parent: spin };
  spin.position.set(c[0], c[1], 0); node.add(spin);
  addMesh(node, cylGeo('z', [0, 0], p.a0 + p.skirt_h, p.a1, p.r, 64), M, o);
  addMesh(node, cylGeo('z', [0, 0], p.a0, p.a0 + p.skirt_h, p.skirt_r, 64, false, p.r), M, o);
  const pm = plainMat(d.pointer, .5, 0, p.layer, { emissive: d.pointer, emissiveIntensity: .25 });
  addMesh(node, boxGeo([-.6, p.r * .3, p.a1 - .2], [.6, p.r * .98, p.a1 + .22]), pm, { parent: spin, cast: false });
  addMesh(node, boxGeo([-.6, p.r - .2, p.a0 + p.skirt_h + 3], [.6, p.r + .22, p.a1], [0, 0, 0]), pm, { parent: spin, cast: false });
  live.knob = { spin, part: p, index: Math.round((p.steps - 1) * .35) };
  setKnob(live.knob.index);
}
function knobAngle(i) { const k = live.knob.part; return (-k.sweep_deg / 2 + i * k.sweep_deg / (k.steps - 1)) * DEG; }
function setKnob(i) { live.knob.index = clamp(Math.round(i), 0, live.knob.part.steps - 1); live.knob.spin.rotation.z = -knobAngle(live.knob.index); }
function buildKnobTicks(p) {                         // ring of tick marks on the well floor, one per click
  const plate = pocketPlate(p.group), host = plate ? nodes[plate.id] : nodes[p.id];
  const m = /r\s*(\d+(?:\.\d+)?)/.exec((p.info && p.info.note) || ''), rt = m ? +m[1] : p.skirt_r + 3.5, half = rt + 2.5;
  const N = 512, cv = canvasOf(N, N), g = cv.getContext('2d'), s = N / (2 * half);
  g.strokeStyle = '#b9b6ae'; g.lineCap = 'round';
  for (let i = 0; i < p.steps; i++) {
    const th = knobAngle(i), big = i === 0 || i === p.steps - 1, a = (rt - (big ? 1.5 : .9)) * s, b = (rt + (big ? 1.5 : .9)) * s;
    g.lineWidth = (big ? .6 : .38) * s; g.beginPath();
    g.moveTo(N / 2 + Math.sin(th) * a, N / 2 - Math.cos(th) * a); g.lineTo(N / 2 + Math.sin(th) * b, N / 2 - Math.cos(th) * b); g.stroke();
  }
  const tm = decal(new T.MeshBasicMaterial({ map: tex(cv, true), transparent: true, depthWrite: false, toneMapped: false }));
  const mesh = addMesh(host, new T.PlaneGeometry(2 * half, 2 * half), tm, { cast: false, recv: false, deco: true, nopick: true });
  mesh.position.set(p.center[0], p.center[1], p.a0 + .12);
}
function buildStatus(p, node) {                      // status light: metal bezel and a green jewel
  const d = MODEL.materials[p.lens_material], t = p.a1 - p.a0, k = 'xyz'.indexOf(p.axis), low = outerIsLow(p, k, (p.a0 + p.a1) / 2);
  tubeParts(node, p.axis, p.center, p.a0, p.a1, p.lens_r, p.r, mat(p.material, p.layer));
  const lm = mat(p.lens_material, p.layer, p.id);
  const g = new T.SphereGeometry(p.lens_r, 28, 10, 0, 2 * PI, 0, PI / 2);
  g.scale(1, .85 * t / p.lens_r, 1);
  if (low) { g.rotateX(PI); g.translate(0, p.a0 + .9 * t, 0); } else g.translate(0, p.a0 + .1 * t, 0);
  addMesh(node, place(g, p.axis, p.center), lm, { cast: false });
  live.status[p.group] = { mat: lm, on: d.emissive_intensity_on, off: d.emissive_intensity_off };
}
function buildJack(p, node) {                        // phones jack: metal ring with a dark bore
  const k = 'xyz'.indexOf(p.axis), low = outerIsLow(p, k, (p.a0 + p.a1) / 2), t = p.a1 - p.a0;
  tubeParts(node, p.axis, p.center, p.a0, p.a1, p.bore_r, p.r, mat(p.material, p.layer));
  addMesh(node, flat(new T.CircleGeometry(p.bore_r, 32), p.axis, p.center, low ? p.a1 - .1 * t : p.a0 + .1 * t), plainMat('#050506', .7, 0, p.layer), { cast: false });
}
function buildToggle(p, node) {                      // toggle switch: plate, nut and a lever that flips
  addMesh(node, boxGeo(p.min, p.max), mat(p.material, p.layer));
  const d = [p.max[0] - p.min[0], p.max[1] - p.min[1], p.max[2] - p.min[2]];
  if (d.indexOf(Math.min(d[0], d[1], d[2])) !== 1) return;           // only a switch on a front or rear face gets a lever
  const low = outerIsLow(p, 1, (p.min[1] + p.max[1]) / 2), dir = low ? -1 : 1, yf = low ? p.min[1] : p.max[1];
  const cx = (p.min[0] + p.max[0]) / 2, cz = (p.min[2] + p.max[2]) / 2, L = p.lever.length, r = p.lever.r, steel = mat('steel', p.layer), o = { deco: true };
  addMesh(node, cylGeo('y', [cx, cz], Math.min(yf, yf + dir * 1.3), Math.max(yf, yf + dir * 1.3), r * 2.1, 6), steel, o);
  const pivot = new T.Group(); pivot.position.set(cx, yf, cz); node.add(pivot);
  addMesh(node, cylGeo('y', [0, 0], low ? -L : 0, low ? 0 : L, r * .8, 16, false, r * 1.15), steel, { parent: pivot, deco: true });
  const tip = addMesh(node, new T.SphereGeometry(r * 1.2, 16, 12), steel, { parent: pivot, deco: true });
  tip.position.set(0, dir * L, 0);
  live.toggle = { pivot, dir };
  setToggle(0);
}
function setToggle(up) { if (live.toggle) live.toggle.pivot.rotation.x = live.toggle.dir * lerp(-.42, .42, up); }
function buildCan(p, node) {                         // driver tube in its aluminium can, with print and a dark band
  const d = MODEL.materials[p.material], W = 1024, H = 512, cv = canvasOf(W, H), g = cv.getContext('2d'), r = rng(hash(p.material));
  g.fillStyle = d.color; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) { g.fillStyle = r() < .5 ? 'rgba(255,255,255,' + (.03 + r() * .07) + ')' : 'rgba(0,0,0,' + (.03 + r() * .07) + ')'; g.fillRect(r() * W, 0, 1 + r() * 2, H); }
  const plate = pocketPlate(p.group), band = /(\d+)\s*[–-]\s*(\d+)\s*mm/.exec(d.texture || '');
  if (plate && band) {
    const v0 = (plate.max[2] + +band[1] - p.a0) / (p.a1 - p.a0), v1 = (plate.max[2] + +band[2] - p.a0) / (p.a1 - p.a0);
    g.fillStyle = 'rgba(70,73,78,.9)'; g.fillRect(0, (1 - v1) * H, W, (v1 - v0) * H);
  }
  const print = /'([^']+)'[^']*'([^']+)'/.exec((p.info && p.info.note) || '');
  if (print) {
    const font = getComputedStyle(document.body).fontFamily;
    g.fillStyle = '#24262a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '500 96px ' + font; g.fillText(print[1], W / 2, H * .36);
    g.font = '500 30px ' + font; if ('letterSpacing' in g) g.letterSpacing = '7px'; g.fillText(print[2], W / 2, H * .36 + 74);
  }
  const side = finish(new T.MeshStandardMaterial({ map: tex(cv, true), roughness: d.roughness, metalness: d.metalness }), p.layer, p.material), cap = mat('aluminium', p.layer);
  const geo = new T.CylinderGeometry(p.r, p.r, p.a1 - p.a0, 64, 1, false, PI);   // seam at the back, print at the front
  geo.translate(0, (p.a0 + p.a1) / 2, 0);
  addMesh(node, place(geo, p.axis, p.center), [side, cap, cap]);
  addMesh(node, flat(new T.RingGeometry(p.r * .2, p.r * .3, 32), p.axis, p.center, p.a1 + .04), decal(plainMat('#8f9499', .4, 1, p.layer)), { cast: false, deco: true });
}
function buildToroid(p, node) {
  const rad = Math.min((p.r - p.inner_r) / 2, (p.a1 - p.a0) / 2) * .7, pts = [];
  [[p.r - rad, p.a0 + rad, -90], [p.r - rad, p.a1 - rad, 0], [p.inner_r + rad, p.a1 - rad, 90], [p.inner_r + rad, p.a0 + rad, 180]].forEach((q) => {
    for (let i = 0; i <= 6; i++) { const a = (q[2] + i * 15) * DEG; pts.push([q[1] + rad * Math.sin(a), q[0] + rad * Math.cos(a)]); }
  });
  pts.push(pts[0]);
  addMesh(node, latheGeo(p.axis, p.center, pts, 72), mat(p.material, p.layer));
}
function buildCylinder(p, node) {
  const M = mat(p.material, p.layer);
  if (p.inner_r) return p.material === 'toroid_copper' ? buildToroid(p, node) : tubeParts(node, p.axis, p.center, p.a0, p.a1, p.inner_r, p.r, M);
  // a socket cup: another part on the same axis stands inside it and reaches above it, so the cup must be hollow down to that part
  const q = p.axis === 'z' && MODEL.parts.find((s) => s.group === p.group && s.shape === 'cylinder' && s.axis === 'z' && s.center[0] === p.center[0] && s.center[1] === p.center[1] && s.r < p.r && s.a0 > p.a0 && s.a0 < p.a1 && s.a1 > p.a1);
  if (!q) { addMesh(node, cylGeo(p.axis, p.center, p.a0, p.a1, p.r), M); return; }
  const wall = 1.5;
  addMesh(node, cylGeo('z', p.center, p.a0, q.a0, p.r), M);
  tubeParts(node, 'z', p.center, q.a0, p.a1, p.r - wall, p.r, M);
  addMesh(node, flat(new T.CircleGeometry(p.r - wall, 48), 'z', p.center, q.a0 + .05), decal(plainMat(MODEL.materials.ptfe.color, .6, 0, p.layer)), { cast: false });
}
function buildInlet(p, node) {                       // mains inlet: black body with the socket and fuse drawer drawn on its outer face
  addMesh(node, boxGeo(p.min, p.max), mat(p.material, p.layer));
  const low = outerIsLow(p, 1, (p.min[1] + p.max[1]) / 2), w = p.max[0] - p.min[0], h = p.max[2] - p.min[2];
  const s = 10, cv = canvasOf(w * s, h * s), g = cv.getContext('2d'), W = w * s, H = h * s;
  g.fillStyle = '#0e0f10'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#3a3b3e'; g.lineWidth = 3; g.strokeRect(6, 6, W - 12, H - 12);
  g.fillStyle = '#050506'; g.beginPath(); g.roundRect(W * .16, H * .1, W * .68, H * .42, 18); g.fill();
  g.fillStyle = MODEL.materials.brass.color;
  [[.5, .2], [.32, .36], [.68, .36]].forEach((q) => g.fillRect(W * q[0] - 9, H * q[1] - 22, 18, 44));
  g.fillStyle = '#4a1414'; g.beginPath(); g.roundRect(W * .2, H * .62, W * .6, H * .24, 10); g.fill();
  const m = addMesh(node, new T.PlaneGeometry(w, h), decal(new T.MeshStandardMaterial({ map: tex(cv, true), roughness: .6 })), { cast: false, deco: true });
  m.position.set((p.min[0] + p.max[0]) / 2, low ? p.min[1] - .05 : p.max[1] + .05, (p.min[2] + p.max[2]) / 2);
  if (low) m.rotation.x = PI / 2; else m.rotation.set(PI / 2, 0, PI, 'ZYX');
}

function buildPart(p) {
  const node = new T.Group();
  node.userData = { id: p.id, part: p };
  nodes[p.id] = node; partById[p.id] = p;
  unitG[p.group].add(node);
  if (p.shape === 'box' && p.cutouts && !p.wall) buildPlate(p, node);
  else if (p.shape === 'box' && p.wall) buildShell(p, node);
  else if (p.material === 'iron_copper') buildTransformer(p, node);
  else if (p.material === 'pcb_red') buildBoard(p, node);
  else if (p.internals) buildTube(p, node);
  else if (p.glow) buildRectifier(p, node);
  else if (p.face) buildMeter(p, node);
  else if (p.steps) buildKnob(p, node);
  else if (p.lens_r) buildStatus(p, node);
  else if (p.bore_r) buildJack(p, node);
  else if (p.lever) buildToggle(p, node);
  else if (p.material === 'aluminium_can') buildCan(p, node);
  else if (p.shape === 'revolve') addMesh(node, latheGeo(p.axis, 'xyz'.split('').filter((a) => a !== p.axis).map((a) => p.origin['xyz'.indexOf(a)]), p.profile.map((q) => [q[0] + p.origin['xyz'.indexOf(p.axis)], q[1]])), mat(p.material, p.layer));
  else if (p.shape === 'cylinder') buildCylinder(p, node);
  else if (p.layer === 'connector' && p.material === 'black_plastic') buildInlet(p, node);
  else addMesh(node, boxGeo(p.min, p.max), mat(p.material, p.layer));
}
MODEL.parts.forEach(buildPart);
MODEL.parts.filter((p) => p.steps).forEach(buildKnobTicks);

// ---- engraved legends
function legend(text, size, color) {
  const fpx = 64, font = '600 ' + fpx + 'px ' + getComputedStyle(document.body).fontFamily, probe = canvasOf(8, 8).getContext('2d');
  probe.font = font; if ('letterSpacing' in probe) probe.letterSpacing = '6px';
  const w = Math.ceil(probe.measureText(text).width) + 24, h = Math.ceil(fpx * 1.5), cv = canvasOf(w, h), g = cv.getContext('2d');
  g.font = font; if ('letterSpacing' in g) g.letterSpacing = '6px';
  g.fillStyle = color || '#dedbd3'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 3);
  const m = new T.Mesh(new T.PlaneGeometry(size * 1.5 * w / h, size * 1.5), decal(new T.MeshBasicMaterial({ map: tex(cv, true), transparent: true, depthWrite: false, toneMapped: false })));
  m.userData.deco = true; m.userData.nopick = true;
  return m;
}
Object.keys(MODEL.units).forEach((g) => {
  const plate = pocketPlate(g), shell = MODEL.parts.find((q) => q.group === g && q.wall);
  (MODEL.units[g].legends || []).forEach((L) => {
    const m = legend(L.text, L.size, L.color), a = L.at;
    let host = null;
    if (L.on === 'well_floor' && plate) {
      const c = plate.cutouts.find((q) => q.kind === 'pocket');
      host = plate; m.position.set(a[0], a[1], plate.max[2] - c.depth + .12);
    } else if (L.on === 'plate_top' && plate) { host = plate; m.position.set(a[0], a[1], plate.max[2] + .06); }
    else if (/_front$/.test(L.on) && shell) {
      const c = (shell.cutouts || []).find((q) => q.kind === 'inset' && q.face === 'front' && a[0] >= q.min[0] && a[0] <= q.max[0] && a[1] >= q.min[1] && a[1] <= q.max[1]);
      host = shell; m.position.set(a[0], shell.min[1] + (c ? c.depth : 0) - .1, a[1]); m.rotation.x = PI / 2;
    } else if (/_rear$/.test(L.on) && shell) { host = shell; m.position.set(a[0], shell.max[1] + .1, a[1]); m.rotation.set(PI / 2, 0, PI, 'ZYX'); }
    if (host) nodes[host.id].add(m);
  });
});

// ---- cable, desk, contact shadows
const cable = (function () {
  const C = MODEL.scene.cable, end = (id) => {
    const p = partById[id], o = LAYOUT[p.group + '_origin'], b = aabb(p), c = centreOf(p);
    return new T.Vector3(o[0] + c[0], o[1] + b[1][1], o[2] + c[2]);
  };
  const A = end(C.from_), B = end(C.to), z = C.dia / 2, my = Math.max(A.y, B.y), v = (x, y, zz) => new T.Vector3(x, y, zz);
  const curve = new T.CatmullRomCurve3([A, v(A.x, A.y + 24, A.z - 2), v(A.x + 12, A.y + 78, z + 3), v(lerp(A.x, B.x, .3), my + 128, z), v(lerp(A.x, B.x, .68), my + 136, z),
    v(B.x - 6, B.y + 82, z + 3), v(B.x, B.y + 26, B.z - 3), B], false, 'catmullrom', .5);
  const m = new T.Mesh(new T.TubeGeometry(curve, 160, C.dia / 2, 14), finish(new T.MeshStandardMaterial({ color: C.color, roughness: .8, metalness: 0 }), 'cable', 'cable'));
  m.castShadow = m.receiveShadow = true;
  world.add(m);
  return m;
})();

const desk = new T.Mesh(new T.PlaneGeometry(20000, 20000), new T.MeshStandardMaterial({ color: '#1c1d21', roughness: .93, metalness: 0, envMapIntensity: .2 }));
desk.rotation.x = -PI / 2; desk.receiveShadow = true;
scene.add(desk);
(function () {                                        // the desk is a little lighter behind the amp
  const m = new T.Mesh(new T.PlaneGeometry(3400, 3400), new T.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(255,255,255,.07)'], [.5, 'rgba(255,255,255,.025)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  m.rotation.x = -PI / 2; m.position.set(60, 0, -260);
  scene.add(m);
})();
Object.keys(MODEL.units).forEach((g) => {             // soft contact shadow under each box
  const b = MODEL.units[g].bbox, w = b.max[0] - b.min[0], d = b.max[1] - b.min[1], pad = 70, N = 256, cv = canvasOf(N, N), c = cv.getContext('2d');
  const ix = N * pad / (w + 2 * pad), iy = N * pad / (d + 2 * pad);
  c.shadowColor = 'rgba(0,0,0,.95)'; c.shadowBlur = 26; c.fillStyle = 'rgba(0,0,0,.9)';
  c.fillRect(ix + 8, iy + 8, N - 2 * ix - 16, N - 2 * iy - 16);
  const m = new T.Mesh(new T.PlaneGeometry(w + 2 * pad, d + 2 * pad), new T.MeshBasicMaterial({ map: tex(cv, true), transparent: true, opacity: .75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.material.clippingPlanes = clipPlanes;
  m.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, .1);
  unitG[g].add(m);
});

scene.updateMatrixWorld(true);
const pickMeshes = [];
Object.keys(nodes).forEach((id) => nodes[id].traverse((o) => { if (o.isMesh && !o.userData.nopick) pickMeshes.push(o); }));
