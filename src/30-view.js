// ---------------------------------------------------------------- view: state, moving parts, camera, picking
const S = {
  explode: 0, openAmp: false, openPsu: false, xray: false, section: false, secAxis: 'x', secPos: .5,
  power: false, signal: false, dims: false, tight: false, turntable: false, hidePsu: false, selected: null, view: 'home',
};
const anim = { openAmp: 0, openPsu: 0, explodeTween: null };

// ---- which parts ride on which: the plate carries what stands on or hangs from it, the shelf carries its boards
const OFF = MODEL.exploded.offsets, extra = {}, carriers = [];
function carriedBy(c) {
  const cb = aabb(c);
  return MODEL.parts.filter((q) => {
    if (q === c || q.group !== c.group) return false;
    const b = aabb(q), x = (b[0][0] + b[1][0]) / 2, y = (b[0][1] + b[1][1]) / 2;
    return b[1][2] > cb[0][2] + .01 && x >= cb[0][0] && x <= cb[1][0] && y >= cb[0][1] && y <= cb[1][1];
  }).map((q) => q.id);
}
Object.keys(OFF).forEach((key) => {
  const id = key.split('+')[0], p = partById[id];
  if (!p) return;
  if (key.indexOf('+') < 0 && !p.cutouts) { extra[id] = OFF[key]; return; }
  const ids = carriedBy(p);
  if (pocketPlate(p.group) === p) MODEL.hangs_from_plate.forEach((h) => { if (ids.indexOf(h) < 0) ids.push(h); });
  carriers.push({ id, group: p.group, lift: OFF[key][2], ids, opens: !!p.cutouts });
});
const carrierOf = {};
carriers.forEach((c) => c.ids.forEach((id) => { carrierOf[id] = c; }));
const lidOf = {};                                    // the part that opens each unit
carriers.filter((c) => c.opens).forEach((c) => { lidOf[c.group] = c; });
function liftOf(c) {
  const open = c.opens ? (c.group === 'amp' ? anim.openAmp : anim.openPsu) : 0;
  return c.lift * Math.max(S.explode, easeInOut(open));
}
function offsetOf(id, settled) {                     // settled: where the part ends up once the open animation has finished
  let z = 0, x = 0, y = 0;
  const c = carrierOf[id] || carriers.find((k) => k.id === id);
  if (c) z += settled ? c.lift * Math.max(S.explode, c.opens && (c.group === 'amp' ? S.openAmp : S.openPsu) ? 1 : 0) : liftOf(c);
  const e = extra[id];
  if (e) { x += e[0] * S.explode; y += e[1] * S.explode; z += e[2] * S.explode; }
  return [x, y, z];
}
function applyOffsets() {
  MODEL.parts.forEach((p) => { const o = offsetOf(p.id); nodes[p.id].position.set(o[0], o[1], o[2]); });
  if (live.rect && live.rect.sheet) live.rect.sheet.visible = nodes[live.rect.lid].position.z < .5;
}

// ---- world positions
const _v = new T.Vector3();
function toWorld(group, a, out) { return unitG[group].localToWorld((out || new T.Vector3()).set(a[0], a[1], a[2])); }
function partWorld(id, settled) {
  const p = partById[id], c = centreOf(p), o = offsetOf(id, settled);
  return toWorld(p.group, [c[0] + o[0], c[1] + o[1], c[2] + o[2]]);
}
function sceneBox() {
  const box = new T.Box3();
  Object.keys(MODEL.units).forEach((g) => {
    if (g === 'psu' && S.hidePsu) return;
    const b = MODEL.units[g].bbox;
    let lift = 0;
    MODEL.parts.forEach((p) => { if (p.group === g) lift = Math.max(lift, offsetOf(p.id, true)[2]); });
    for (let i = 0; i < 8; i++) box.expandByPoint(toWorld(g, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] + lift : b.min[2]], _v));
  });
  return box;
}

// ---- X-ray and section cut
function applyXray() {
  const on = S.xray || S.signal || (S.tight && lidOf.amp);
  xrayMats.forEach((m) => {
    const b = m.userData.base;
    m.transparent = on || b.transparent; m.opacity = on ? .15 : b.opacity; m.depthWrite = !on; m.needsUpdate = true;
  });
}
const secPlane = new T.Plane();
function applySection() {
  clipPlanes.length = 0;
  if (!S.section) return;
  const b = sceneBox();
  if (S.secAxis === 'x') secPlane.set(new T.Vector3(1, 0, 0), -lerp(b.min.x - 1, b.max.x + 1, S.secPos));
  else secPlane.set(new T.Vector3(0, 0, -1), lerp(b.max.z + 1, b.min.z - 1, S.secPos));
  clipPlanes.push(secPlane);
}

// ---- camera: own orbit, zoom and pan controller with damping
const cam = { az: -28 * DEG, el: 22 * DEG, dist: 900, target: new T.Vector3(0, 70, 0) };
const goal = { az: cam.az, el: cam.el, dist: cam.dist, target: cam.target.clone() };
let camTween = null;
const DIST_MIN = 150, DIST_MAX = 2500;
function clampGoal() {
  goal.dist = clamp(goal.dist, DIST_MIN, DIST_MAX);
  goal.target.x = clamp(goal.target.x, -900, 1300); goal.target.z = clamp(goal.target.z, -900, 900); goal.target.y = clamp(goal.target.y, 0, 600);
  const lowest = Math.asin(clamp((6 - goal.target.y) / goal.dist, -.35, 1));     // the camera stays above the desk
  goal.el = clamp(goal.el, lowest, 89.4 * DEG);
}
function placeCamera() {
  const ce = Math.cos(cam.el);
  camera.position.set(cam.target.x + cam.dist * Math.sin(cam.az) * ce, cam.target.y + cam.dist * Math.sin(cam.el), cam.target.z + cam.dist * Math.cos(cam.az) * ce);
  camera.lookAt(cam.target);
  camera.near = clamp(cam.dist * .06, 6, 110); camera.far = cam.dist + 9000;
  const w = window.innerWidth, h = window.innerHeight, t = insetGoal();
  for (let i = 0; i < 4; i++) inset[i] = reducedMotion ? t[i] : lerp(inset[i], t[i], .12);
  camera.setViewOffset(w, h, -(inset[0] - inset[1]) / 2, (inset[2] - inset[3]) / 2, w, h);   // keep the model clear of the panels
}
const inset = [0, 0, 0, 0];                          // left, right, bottom, top, in pixels
function insetGoal() {
  if (window.innerWidth < 900) return [0, 0, 60, 0];
  const r = (id) => { const e = $(id); return e.hidden ? null : e.getBoundingClientRect(); }, p = r('#parts'), i = r('#info'), b = r('#bar');
  return [p && p.height > 80 ? p.right : 0, i ? window.innerWidth - i.left : 0, b ? window.innerHeight - b.top : 0, 28];
}
function updateCamera(dt, now) {
  if (camTween) {
    const t = clamp((now - camTween.t0) / camTween.dur, 0, 1), k = easeInOut(t), a = camTween.from, b = camTween.to;
    cam.az = lerp(a.az, b.az, k); cam.el = lerp(a.el, b.el, k); cam.dist = lerp(a.dist, b.dist, k); cam.target.lerpVectors(a.target, b.target, k);
    goal.az = cam.az; goal.el = cam.el; goal.dist = cam.dist; goal.target.copy(cam.target);
    if (t >= 1) camTween = null;
  } else {
    if (S.turntable) goal.az += dt * .22;
    clampGoal();
    const k = 1 - Math.exp(-dt * 11);
    cam.az = lerp(cam.az, goal.az, k); cam.el = lerp(cam.el, goal.el, k); cam.dist = lerp(cam.dist, goal.dist, k); cam.target.lerp(goal.target, k);
  }
  placeCamera();
}
function flyTo(to, instant) {
  const b = { az: to.az == null ? goal.az : to.az, el: to.el == null ? goal.el : to.el, dist: to.dist == null ? goal.dist : to.dist, target: (to.target || goal.target).clone() };
  b.dist = clamp(b.dist, DIST_MIN, DIST_MAX);
  let d = (b.az - cam.az) % (2 * PI);                // turn the short way round
  if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI;
  b.az = cam.az + d;
  if (instant || reducedMotion) {
    camTween = null; cam.az = goal.az = b.az; cam.el = goal.el = b.el; cam.dist = goal.dist = b.dist; cam.target.copy(b.target); goal.target.copy(b.target); placeCamera();
  } else camTween = { from: { az: cam.az, el: cam.el, dist: cam.dist, target: cam.target.clone() }, to: b, t0: performance.now() / 1000, dur: .8 };
}
function fitDistance(box, az, el, target) {
  const ce = Math.cos(el), back = new T.Vector3(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce);
  const right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), back).normalize(), up = new T.Vector3().crossVectors(back, right);
  if (right.lengthSq() < .5) right.set(Math.cos(az), 0, -Math.sin(az)), up.crossVectors(back, right);
  const g = insetGoal(), fw = 1 - (g[0] + g[1]) / window.innerWidth, fh = 1 - (g[2] + g[3]) / window.innerHeight;
  const tv = Math.tan(camera.fov * DEG / 2) * fh, th = Math.tan(camera.fov * DEG / 2) * camera.aspect * fw;
  let d = 0;
  for (let i = 0; i < 8; i++) {
    _v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(target);
    d = Math.max(d, _v.dot(back) + Math.abs(_v.dot(right)) / th, _v.dot(back) + Math.abs(_v.dot(up)) / tv);
  }
  return d;
}
const VIEWS = { home: [-28, 22], front: [0, 5], top: [0, 89.4], rear: [180, 10], right: [90, 10], inside: [-28, 30] };
const VIEW_KEYS = ['home', 'front', 'top', 'rear', 'right', 'inside'];
function goView(name, instant) {
  const v = VIEWS[name]; if (!v) return;
  S.view = name; S.turntable = false;
  if (name === 'inside') { S.openAmp = true; S.openPsu = true; }
  const box = sceneBox();
  const target = box.getCenter(new T.Vector3());
  const margin = 1.1;
  flyTo({ az: v[0] * DEG, el: v[1] * DEG, target, dist: fitDistance(box, v[0] * DEG, v[1] * DEG, target) * margin }, instant);
  syncUI();
}
function focusPart(id) {
  const p = partById[id], b = aabb(p), r = Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]) / 2;
  flyTo({ target: partWorld(id, true), dist: clamp(r * 7.5, 220, 1300), el: p.layer === 'interior' ? Math.max(goal.el, 38 * DEG) : goal.el });
  S.view = ''; S.turntable = false;
}

// ---- picking
const ray = new T.Raycaster(), ndc = new T.Vector2();
function pick(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(pickMeshes, false).filter((h) => {
    const p = partById[h.object.userData.partId];
    if (p.group === 'psu' && S.hidePsu) return false;
    return !S.section || secPlane.distanceToPoint(h.point) >= 0;
  });
  if (!hits.length) return null;
  const seeThrough = S.xray || S.signal || S.tight;
  const h = seeThrough ? (hits.find((k) => partById[k.object.userData.partId].layer !== 'exterior') || hits[0]) : hits[0];
  return h.object.userData.partId;
}

// ---- brass outline on hover and on the chosen part
const outlines = {}, lineHover = new T.LineBasicMaterial({ color: '#c49d5c', depthTest: false, transparent: true, opacity: .95 }), lineSel = new T.LineBasicMaterial({ color: '#f0d49a', depthTest: false, transparent: true });
function outlineOf(id) {
  if (outlines[id]) return outlines[id];
  const g = new T.Group();
  nodes[id].traverse((o) => {
    if (!o.isMesh || o.userData.nopick) return;
    const ls = new T.LineSegments(new T.EdgesGeometry(o.geometry, 28), lineHover);
    ls.renderOrder = 50;
    o.add(ls); g.userData.lines = (g.userData.lines || []).concat(ls);
  });
  return (outlines[id] = g);
}
let hovered = null;
function paintOutlines() {
  Object.keys(outlines).forEach((id) => (outlines[id].userData.lines || []).forEach((l) => { l.visible = id === hovered || id === S.selected; l.material = id === S.selected ? lineSel : lineHover; }));
}
function setHover(id, ev) {
  const label = $('#hoverLabel');
  if (id !== hovered) { hovered = id; if (id) outlineOf(id); paintOutlines(); canvas.classList.toggle('point', !!id); }
  if (id && ev) { label.textContent = partById[id].name; label.style.display = 'block'; label.style.left = (ev.clientX + 14) + 'px'; label.style.top = (ev.clientY + 14) + 'px'; }
  else label.style.display = 'none';
}
function select(id, fly) {
  S.selected = id || null;
  if (id) {
    outlineOf(id);
    const p = partById[id];
    if (fly) {
      if (p.layer === 'interior') { if (p.group === 'amp') S.openAmp = true; else S.openPsu = true; if (p.under) S.xray = true; }
      if (p.group === 'psu') S.hidePsu = false;
      applyUnits(); applyXray();
      focusPart(id);
    }
  }
  paintOutlines(); showInfo(); syncUI();
}
function applyUnits() { unitG.psu.visible = !S.hidePsu; cable.visible = !S.hidePsu; }

// ---- pointer input: mouse, touch and pen through pointer events
const pointers = new Map();
let drag = null;
function stopAuto() { S.turntable = false; camTween = null; }
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  stopAuto(); setHover(null);
  if (pointers.size === 1) {
    const id = e.button === 0 ? pick(e) : null;
    const mode = id && partById[id].steps ? 'knob' : (e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey) ? 'pan' : 'orbit';
    drag = { mode, x0: e.clientX, y0: e.clientY, moved: 0, id, knob0: live.knob ? live.knob.index : 0, t: performance.now() };
  } else if (pointers.size === 2) {
    const p = Array.from(pointers.values());
    drag = { mode: 'pinch', d0: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), dist0: goal.dist, cx: (p[0].x + p[1].x) / 2, cy: (p[0].y + p[1].y) / 2, moved: 99 };
  }
  canvas.classList.add('drag');
});
function panBy(dx, dy) {
  const s = 2 * Math.tan(camera.fov * DEG / 2) * cam.dist / canvas.clientHeight;
  const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  goal.target.addScaledVector(right, -dx * s).addScaledVector(up, dy * s);
}
canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev || !drag) { if (e.pointerType === 'mouse') setHover(pick(e), e); return; }
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  prev.x = e.clientX; prev.y = e.clientY;
  if (drag.mode === 'pinch' && pointers.size >= 2) {
    const p = Array.from(pointers.values()), d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), cx = (p[0].x + p[1].x) / 2, cy = (p[0].y + p[1].y) / 2;
    goal.dist = drag.dist0 * drag.d0 / Math.max(d, 1);
    panBy(cx - drag.cx, cy - drag.cy); drag.cx = cx; drag.cy = cy;
    S.view = ''; return;
  }
  drag.moved += Math.abs(dx) + Math.abs(dy);
  if (drag.mode === 'knob') setKnob(drag.knob0 + Math.round(((e.clientX - drag.x0) - (e.clientY - drag.y0)) / 7));
  else if (drag.mode === 'pan') { panBy(dx, dy); S.view = ''; }
  else if (drag.mode === 'orbit') { goal.az -= dx * .0052; goal.el += dy * .0052; if (drag.moved > 4) S.view = ''; }
});
function pointerEnd(e) {
  const had = pointers.delete(e.pointerId);
  if (!had) return;
  if (drag && pointers.size === 0) {
    if (drag.moved < 6 && drag.mode !== 'pinch' && e.type === 'pointerup' && e.button === 0) select(pick(e) || null, false);
    drag = null; canvas.classList.remove('drag'); touchState();
  } else if (pointers.size === 1) {
    const p = Array.from(pointers.values())[0];
    drag = { mode: 'orbit', x0: p.x, y0: p.y, moved: 99 };
  }
}
canvas.addEventListener('pointerup', pointerEnd);
canvas.addEventListener('pointercancel', pointerEnd);
canvas.addEventListener('pointerleave', () => setHover(null));
canvas.addEventListener('wheel', (e) => {
  e.preventDefault(); stopAuto();
  goal.dist *= Math.exp(clamp(e.deltaY, -240, 240) * (e.deltaMode === 1 ? .04 : .0014));
  S.view = ''; touchState();
}, { passive: false });
canvas.addEventListener('dblclick', (e) => { const id = pick(e); if (id) { select(id, false); focusPart(id); } });

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
