// ---------------------------------------------------------------- ui: panels, power, signal path, dimensions, state, self-test
const SELFTEST = /selftest/.test(location.hash);

// ---- labels that follow points of the model
const labelBox = $('#labels');
let labels = [];
function addLabel(set, cls, posFn) {
  const el = document.createElement('div'); el.className = cls; labelBox.appendChild(el);
  const L = { set, el, posFn }; labels.push(L); return L;
}
function clearLabels(set) { labels = labels.filter((L) => { if (L.set !== set) return true; L.el.remove(); return false; }); }
const _p = new T.Vector3();
function updateLabels() {
  const w = window.innerWidth, h = window.innerHeight;
  labels.forEach((L) => {
    const v = L.posFn();
    if (!v) { L.el.style.display = 'none'; return; }
    _p.copy(v).project(camera);
    if (_p.z > 1 || Math.abs(_p.x) > 1.1 || Math.abs(_p.y) > 1.1) { L.el.style.display = 'none'; return; }
    L.el.style.display = '';
    L.el.style.transform = 'translate(-50%,-50%) translate(' + ((_p.x + 1) / 2 * w).toFixed(1) + 'px,' + ((1 - _p.y) / 2 * h).toFixed(1) + 'px)';
  });
}
function lineSet(group, pts, color) {
  const g = new T.BufferGeometry().setFromPoints(pts.map((q) => new T.Vector3(q[0], q[1], q[2])));
  const l = new T.LineSegments(g, new T.LineBasicMaterial({ color, depthTest: false, transparent: true }));
  l.renderOrder = 60; l.visible = false; unitG[group].add(l);
  return l;
}

// ---- dimensions: overall sizes from MODEL.units
const dimLines = {};
Object.keys(MODEL.units).forEach((g) => {
  const b = MODEL.units[g].bbox, mn = b.min, mx = b.max, o = 18, t = 4, z = 1;
  dimLines[g] = lineSet(g, [
    [mn[0], mn[1] - o, z], [mx[0], mn[1] - o, z], [mn[0], mn[1] - o - t, z], [mn[0], mn[1] - o + t, z], [mx[0], mn[1] - o - t, z], [mx[0], mn[1] - o + t, z],
    [mx[0] + o, mn[1], z], [mx[0] + o, mx[1], z], [mx[0] + o - t, mn[1], z], [mx[0] + o + t, mn[1], z], [mx[0] + o - t, mx[1], z], [mx[0] + o + t, mx[1], z],
    [mn[0] - o, mn[1], mn[2]], [mn[0] - o, mn[1], mx[2]], [mn[0] - o - t, mn[1], mn[2]], [mn[0] - o + t, mn[1], mn[2]], [mn[0] - o - t, mn[1], mx[2]], [mn[0] - o + t, mn[1], mx[2]],
  ], '#d9d5cc');
});
function rebuildDims() {
  clearLabels('dim');
  Object.keys(MODEL.units).forEach((g) => {
    const shown = S.dims && !(g === 'psu' && S.hidePsu);
    dimLines[g].visible = shown;
    if (!shown) return;
    const b = MODEL.units[g].bbox, mn = b.min, mx = b.max, o = 18, sz = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    [[[(mn[0] + mx[0]) / 2, mn[1] - o, 1], sz[0]], [[mx[0] + o, (mn[1] + mx[1]) / 2, 1], sz[1]], [[mn[0] - o, mn[1], (mn[2] + mx[2]) / 2], sz[2]]].forEach((q) => {
      addLabel('dim', 'dim', () => toWorld(g, q[0], _v)).el.textContent = String(q[1]);
    });
    addLabel('dim', 'dim', () => toWorld(g, [(mn[0] + mx[0]) / 2, mx[1], mx[2] + 34], _v)).el.textContent = MODEL.units[g].name + '  ' + sz.join(' × ') + ' mm';
  });
}

// ---- clearance rule, the same as reference/generators/build_model.py
function ruleBox(p) { return p.shape === 'revolve' ? null : aabb(p); }
function foot(p) { if (p.shape === 'cylinder' && p.axis === 'z') return { c: p.center, r: p.r }; const b = aabb(p); return { a: [b[0][0], b[0][1]], b: [b[1][0], b[1][1]] }; }
function gapOf(a, b) {
  const A = aabb(a), B = aabb(b);
  if (A[1][2] <= B[0][2] || B[1][2] <= A[0][2]) return null;          // separated in height
  let fa = foot(a), fb = foot(b);
  if (fa.c && fb.c) return Math.hypot(fa.c[0] - fb.c[0], fa.c[1] - fb.c[1]) - fa.r - fb.r;
  if (!fa.c && !fb.c) {
    const dx = Math.max(fb.a[0] - fa.b[0], fa.a[0] - fb.b[0]), dy = Math.max(fb.a[1] - fa.b[1], fa.a[1] - fb.b[1]), m = Math.max(dx, dy);
    return m < 0 ? m : Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  }
  if (!fa.c) { const t = fa; fa = fb; fb = t; }
  const px = clamp(fa.c[0], fb.a[0], fb.b[0]), py = clamp(fa.c[1], fb.a[1], fb.b[1]);
  return Math.hypot(fa.c[0] - px, fa.c[1] - py) - fa.r;
}
const ALLOWED = ['psu.shelf|psu.lv1', 'psu.shelf|psu.lv2', 'psu.shelf|psu.lv3', 'psu.rect.bracket|psu.rect.socket'];
function clearanceCheck() {
  const solids = MODEL.parts.filter((p) => p.solid && ruleBox(p)), clash = [], tight = [], r1 = (g) => Math.round(g * 10) / 10;
  for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) {
    const a = solids[i], b = solids[j];
    if (a.group !== b.group || ALLOWED.indexOf(a.id + '|' + b.id) >= 0 || ALLOWED.indexOf(b.id + '|' + a.id) >= 0 || a.under || b.under) continue;
    const g = gapOf(a, b);
    if (g === null) continue;
    if (g < -0.01) clash.push({ a: a.id, b: b.id, gap_mm: r1(g) });
    else if (g < 5) tight.push({ a: a.id, b: b.id, gap_mm: r1(g) });
  }
  return { clash, tight };
}

// ---- tight spots: a short green line across each gap in MODEL.checks.tight_spots
function gapSegment(a, b) {
  const A = aabb(a), B = aabb(b), z = (Math.max(A[0][2], B[0][2]) + Math.min(A[1][2], B[1][2])) / 2, fa = foot(a), fb = foot(b);
  if (fa.c && fb.c) {
    const d = Math.hypot(fb.c[0] - fa.c[0], fb.c[1] - fa.c[1]) || 1, ux = (fb.c[0] - fa.c[0]) / d, uy = (fb.c[1] - fa.c[1]) / d;
    return [[fa.c[0] + ux * fa.r, fa.c[1] + uy * fa.r, z], [fb.c[0] - ux * fb.r, fb.c[1] - uy * fb.r, z]];
  }
  if (!fa.c && !fb.c) {
    const ax = (k) => fb.a[k] > fa.b[k] ? [fa.b[k], fb.a[k]] : fa.a[k] > fb.b[k] ? [fa.a[k], fb.b[k]] : [(Math.max(fa.a[k], fb.a[k]) + Math.min(fa.b[k], fb.b[k])) / 2, (Math.max(fa.a[k], fb.a[k]) + Math.min(fa.b[k], fb.b[k])) / 2];
    const x = ax(0), y = ax(1);
    return [[x[0], y[0], z], [x[1], y[1], z]];
  }
  const cy = fa.c ? fa : fb, bx = fa.c ? fb : fa, px = clamp(cy.c[0], bx.a[0], bx.b[0]), py = clamp(cy.c[1], bx.a[1], bx.b[1]);
  const d = Math.hypot(px - cy.c[0], py - cy.c[1]) || 1;
  return [[cy.c[0] + (px - cy.c[0]) / d * cy.r, cy.c[1] + (py - cy.c[1]) / d * cy.r, z], [px, py, z]];
}
const tightLines = {}, tightSegs = [];
(function () {
  const pts = {};
  MODEL.checks.tight_spots.forEach((t) => {
    const a = partById[t.a], b = partById[t.b];
    if (!a || !b) return;
    const s = gapSegment(a, b);
    (pts[a.group] = pts[a.group] || []).push(s[0], s[1]);
    tightSegs.push({ group: a.group, mid: [(s[0][0] + s[1][0]) / 2, (s[0][1] + s[1][1]) / 2, s[0][2]], gap: t.gap_mm });
  });
  Object.keys(pts).forEach((g) => { tightLines[g] = lineSet(g, pts[g], '#3fc683'); });
})();
function rebuildTight() {
  clearLabels('gap');
  Object.keys(tightLines).forEach((g) => { tightLines[g].visible = S.tight && !(g === 'psu' && S.hidePsu); });
  if (!S.tight) return;
  tightSegs.forEach((s) => {
    if (s.group === 'psu' && S.hidePsu) return;
    addLabel('gap', 'gap', () => toWorld(s.group, s.mid, _v)).el.textContent = s.gap.toFixed(1);
  });
}

// ---- power-on sequence (a short stand-in for the real warm-up)
const pw = { t: 0, fade: 0, tog: 0 };
const IDLE_MA = live.needles.length ? live.needles[0].face.idle_mA : 0;
const GLOW = MODEL.materials.filament_glow;
function updatePower(dt) {
  if (S.power) { pw.t = reducedMotion ? 10 : pw.t + dt; pw.fade = 1; }
  else { pw.fade = reducedMotion ? 0 : Math.max(0, pw.fade - dt / 1.5); if (pw.fade === 0) pw.t = 0; }
  const t = pw.t, f = pw.fade, target = S.power ? 1 : 0;
  pw.tog = reducedMotion ? target : pw.tog + clamp(target - pw.tog, -dt / .12, dt / .12);
  setToggle(pw.tog);
  const rect = smooth((t - .3) / 2.7) * f, ampOn = smooth((t - 3) / 1) * f, fil = smooth((t - 3) / 2.5) * f, u = clamp((t - 3.5) / 2.5, 0, 1);
  setNeedles(IDLE_MA * (1 - Math.exp(-6 * u) * Math.cos(7 * u)) * f);
  const st = live.status;
  if (st.psu) st.psu.mat.emissiveIntensity = lerp(st.psu.off, st.psu.on, S.power ? 1 : f);
  if (st.amp) st.amp.mat.emissiveIntensity = lerp(st.amp.off, st.amp.on, ampOn);
  live.filaments.forEach((m) => { m.emissiveIntensity = lerp(GLOW.emissive_intensity_off, GLOW.emissive_intensity_on, fil); });
  live.tubeLights.forEach((l) => { l.intensity = fil * 1500; });
  if (live.rect) {
    live.rect.mat.emissiveIntensity = lerp(GLOW.emissive_intensity_off, GLOW.emissive_intensity_on, rect);
    live.rect.light.intensity = rect * 5200;
    if (live.rect.sheet) live.rect.sheet.material.opacity = rect * .85;
  }
}

// ---- signal path: bright dots along the music's way, one channel at a time
const STOP_TEXT = [
  ['RCA input', 'music comes in from the DAC, up to 2 V'],
  ['Volume control', 'stepped attenuator, 10 kΩ, 48 steps'],
  ['C3g driver', 'amplifies the voltage about 40 times'],
  ['Interstage transformer', 'steps down 3.5 : 1 and drives the 45’s grid'],
  ['45 output tube', 'supplies the power, at 250 V and 30 mA'],
  ['Output transformer', 'matches the tube to the headphone'],
  ['Phones jack', ['32 Ω jack = half the secondary, 12 : 1', '300 Ω jack = the whole secondary, 6 : 1']],
];
const PATH_L = ['amp.rcaL', 'amp.attenuator', 'amp.c3gL.can', 'amp.interstageL', 'amp.v45L.glass', 'amp.optL', 'amp.jack32'];
function mirrorId(id) {                              // the same part on the other side of the unit
  const p = partById[id], b = MODEL.units[p.group].bbox, c = centreOf(p), mx = b.min[0] + b.max[0] - c[0];
  const q = MODEL.parts.find((s) => { if (s.group !== p.group || s.shape !== p.shape) return false; const k = centreOf(s); return Math.abs(k[0] - mx) < .6 && Math.abs(k[1] - c[1]) < .6 && Math.abs(k[2] - c[2]) < .6; });
  return q ? q.id : id;
}
const PATHS = [PATH_L.filter((id) => partById[id]), PATH_L.filter((id) => partById[id]).map(mirrorId)];
const sig = { time: 0, chan: -1, group: new T.Group(), dots: [], line: null, labels: [] };
(function () {
  const dm = new T.MeshBasicMaterial({ color: '#ffe2a6', depthTest: false, transparent: true, toneMapped: false });
  for (let i = 0; i < 7; i++) { const d = new T.Mesh(new T.SphereGeometry(2.6 - i * .22, 12, 8), dm); d.renderOrder = 70; sig.group.add(d); sig.dots.push(d); }
  sig.line = new T.Line(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(PATH_L.length * 3), 3)), new T.LineBasicMaterial({ color: '#c49d5c', depthTest: false, transparent: true, opacity: .55 }));
  sig.line.renderOrder = 65; sig.line.frustumCulled = false;
  sig.group.add(sig.line); sig.group.visible = false; scene.add(sig.group);
})();
function signalLabels() {
  clearLabels('stop');
  if (!S.signal) return;
  const ch = Math.max(sig.chan, 0), ids = PATHS[ch], unit = MODEL.units[partById[ids[0]].group], ub = unit.bbox;
  sig.labels = ids.map((id, i) => {
    const L = addLabel('stop', 'stop', () => partWorld(id).add(_v.set(0, 14, 0))), b = document.createElement('b'), s = document.createElement('span'), t = STOP_TEXT[i][1];
    b.textContent = (i + 1) + '. ' + STOP_TEXT[i][0];
    s.textContent = Array.isArray(t) ? t[ch] : t;
    L.el.appendChild(b); L.el.appendChild(s);
    return L;
  });
  addLabel('stop', 'stop cap', () => toWorld(partById[ids[0]].group, [(ub.min[0] + ub.max[0]) / 2, ub.max[1], ub.max[2] + 46], _v)).el.textContent = 'Signal path, ' + (ch ? 'right' : 'left') + ' channel';
}
function updateSignal(dt) {
  sig.group.visible = S.signal;
  if (!S.signal) { sig.chan = -1; return; }
  const DUR = 4.4;
  sig.time += dt;
  const chan = Math.floor(sig.time / DUR) % 2, u = (sig.time % DUR) / DUR;
  if (chan !== sig.chan) { sig.chan = chan; signalLabels(); }
  const pts = PATHS[chan].map((id) => partWorld(id)), len = [0], pos = sig.line.geometry.attributes.position;
  pts.forEach((q, i) => { pos.setXYZ(i, q.x, q.y, q.z); if (i) len.push(len[i - 1] + q.distanceTo(pts[i - 1])); });
  pos.needsUpdate = true;
  const total = len[len.length - 1], head = clamp(reducedMotion ? 1 : u * 1.2, 0, 1) * total;
  let active = 0;
  len.forEach((l, i) => { if (l <= head + .5) active = i; });
  (sig.labels || []).forEach((L, i) => L.el.classList.toggle('on', i === active));
  sig.dots.forEach((d, k) => {
    const s = reducedMotion ? (k + .5) / sig.dots.length : u * 1.2 - k * .028;
    if (s < 0 || s > 1) { d.visible = false; return; }
    const at = s * total; let i = 1;
    while (i < len.length - 1 && len[i] < at) i++;
    d.visible = true;
    d.position.lerpVectors(pts[i - 1], pts[i], (at - len[i - 1]) / Math.max(len[i] - len[i - 1], 1e-6));
  });
}

// ---- info panel and parts list
function showInfo() {
  const box = $('#info'), body = $('#infoBody'), p = S.selected && partById[S.selected];
  if (!p) { box.hidden = true; return; }
  box.hidden = false; body.textContent = '';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; body.appendChild(e); return e; };
  el('h2', '', p.name); el('div', 'id', p.id);
  const dl = document.createElement('dl'); body.appendChild(dl);
  const row = (k, v, num) => { if (!v) return; const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; if (num) dd.className = 'num'; dl.appendChild(dt); dl.appendChild(dd); };
  row('Part', p.info.part); row('Size', p.info.size, true); row('Note', p.info.note);
  row('Material', p.material.replace(/_/g, ' ')); row('Where', MODEL.units[p.group].name + ', ' + p.layer);
  if (p.status === 'to_confirm') el('div', 'tag', 'to confirm');
}
(function () {
  const list = $('#partsList');
  [['Amp exterior', (p) => p.group === 'amp' && p.layer === 'exterior'], ['Amp interior', (p) => p.group === 'amp' && p.layer !== 'exterior'], ['Power box', (p) => p.group === 'psu']].forEach((grp) => {
    const h = document.createElement('h3'); h.textContent = grp[0]; list.appendChild(h);
    MODEL.parts.filter(grp[1]).forEach((p) => {
      const b = document.createElement('button'); b.dataset.id = p.id; b.textContent = p.name;
      if (p.status === 'to_confirm') { const i = document.createElement('i'); i.textContent = ' ●'; i.title = 'to confirm'; b.appendChild(i); }
      b.addEventListener('click', () => { select(p.id, true); touchState(); });
      list.appendChild(b);
    });
  });
  if (window.innerWidth < 900 || window.innerHeight < 520) $('#parts').classList.add('closed');
  $('#partsToggle').addEventListener('click', () => {
    const closed = $('#parts').classList.toggle('closed');
    $('#partsToggle').setAttribute('aria-expanded', String(!closed)); $('#partsToggle').textContent = closed ? 'Parts ▸' : 'Parts ▾';
  });
  if ($('#parts').classList.contains('closed')) { $('#partsToggle').setAttribute('aria-expanded', 'false'); $('#partsToggle').textContent = 'Parts ▸'; }
})();

// ---- controls
function syncUI() {
  const press = (id, on, attr) => $(id).setAttribute(attr || 'aria-pressed', String(!!on));
  press('#openAmp', S.openAmp); press('#openPsu', S.openPsu); press('#xray', S.xray); press('#section', S.section);
  press('#power', S.power, 'aria-checked'); press('#signal', S.signal); press('#dims', S.dims); press('#tight', S.tight);
  press('#turntable', S.turntable); press('#hidePsu', S.hidePsu);
  $('#explode').value = S.explode; $('#secPos').value = S.secPos;
  document.querySelectorAll('input[name=secAxis]').forEach((r) => { r.checked = r.value === S.secAxis; });
  document.querySelectorAll('#bar [data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === S.view)));
  document.querySelectorAll('#partsList button').forEach((b) => { if (b.dataset.id === S.selected) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
}
function applyAll() { applyUnits(); applyXray(); applySection(); rebuildDims(); rebuildTight(); signalLabels(); paintOutlines(); showInfo(); syncUI(); }
function toggle(key) {
  S[key] = !S[key];
  if (key === 'tight' && S.tight) S.openPsu = true;
  if (key === 'turntable' && S.turntable) { camTween = null; S.view = ''; }
  if (key === 'signal') { sig.time = 0; sig.chan = -1; }
  applyAll();
  if ((key === 'hidePsu' || key === 'openAmp' || key === 'openPsu' || key === 'tight') && S.view) goView(S.view);
  touchState();
}
function tweenExplode(to) {
  if (reducedMotion) { S.explode = to; syncUI(); if (S.view) goView(S.view); return touchState(); }
  anim.explodeTween = { from: S.explode, to, t: 0 };
  if (S.view) { const keep = S.explode; S.explode = to; goView(S.view); S.explode = keep; }
  touchState();
}
function savePicture() {
  renderer.render(scene, camera);
  const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = 'plinth45.png';
  document.body.appendChild(a); a.click(); a.remove();
}
const DEFAULTS = JSON.parse(JSON.stringify(S)), KNOB0 = live.knob ? live.knob.index : 0;
function reset() {
  Object.assign(S, JSON.parse(JSON.stringify(DEFAULTS)));
  anim.explodeTween = null; if (live.knob) setKnob(KNOB0);
  hovered = null; applyAll(); goView('home'); touchState();
}
function showHelp(on) { $('#help').hidden = !on; if (on) $('#helpClose').focus(); else canvas.focus(); }
[['#openAmp', 'openAmp'], ['#openPsu', 'openPsu'], ['#xray', 'xray'], ['#section', 'section'], ['#power', 'power'], ['#signal', 'signal'], ['#dims', 'dims'], ['#tight', 'tight'], ['#turntable', 'turntable'], ['#hidePsu', 'hidePsu']]
  .forEach((q) => $(q[0]).addEventListener('click', () => toggle(q[1])));
document.querySelectorAll('#bar [data-view]').forEach((b) => b.addEventListener('click', () => { goView(b.dataset.view); applyAll(); touchState(); }));
$('#explode').addEventListener('input', (e) => { anim.explodeTween = null; S.explode = +e.target.value; touchState(); });
$('#explode').addEventListener('change', () => { if (S.view) goView(S.view); });
$('#secPos').addEventListener('input', (e) => { S.secPos = +e.target.value; if (!S.section) S.section = true; applySection(); syncUI(); touchState(); });
document.querySelectorAll('input[name=secAxis]').forEach((r) => r.addEventListener('change', () => { S.secAxis = r.value; applySection(); touchState(); }));
$('#save').addEventListener('click', savePicture);
$('#reset').addEventListener('click', reset);
$('#helpBtn').addEventListener('click', () => showHelp(true));
$('#helpClose').addEventListener('click', () => showHelp(false));
$('#help').addEventListener('click', (e) => { if (e.target.id === 'help') showHelp(false); });
$('#infoClose').addEventListener('click', () => { select(null); touchState(); });
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = e.target && e.target.tagName, k = e.key.toLowerCase();
  if (tag === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'radio') return;
  if (k === 'escape') { if (!$('#help').hidden) showHelp(false); else select(null); return; }
  if (k === '?' || (k === '/' && e.shiftKey)) { showHelp($('#help').hidden); return; }
  if (!$('#help').hidden) return;
  if (k >= '1' && k <= '6') { goView(VIEW_KEYS[+k - 1]); applyAll(); touchState(); return; }
  const map = { x: 'xray', p: 'power', s: 'signal', d: 'dims', t: 'turntable' };
  if (map[k]) toggle(map[k]);
  else if (k === 'e') tweenExplode(S.explode > .5 ? 0 : 1);
  else if (k === 'o') { const on = !(S.openAmp && S.openPsu); S.openAmp = S.openPsu = on; applyAll(); touchState(); }
  else if (k === 'r') reset();
});

// ---- state in the URL hash, so a link reopens the same view
const FLAGS = { oa: 'openAmp', op: 'openPsu', x: 'xray', p: 'power', s: 'signal', d: 'dims', ts: 'tight', tt: 'turntable', hp: 'hidePsu' };
let hashTimer = 0;
function touchState() { if (SELFTEST) return; clearTimeout(hashTimer); hashTimer = setTimeout(writeHash, 250); }
function writeHash() {
  const q = [], n = (v) => +v.toFixed(1);
  if (S.view) { if (S.view !== 'home') q.push('v=' + S.view); }
  else q.push('c=' + [n(goal.az / DEG), n(goal.el / DEG), n(goal.dist), n(goal.target.x), n(goal.target.y), n(goal.target.z)].join(','));
  if (S.explode) q.push('e=' + +S.explode.toFixed(2));
  Object.keys(FLAGS).forEach((k) => { if (S[FLAGS[k]]) q.push(k + '=1'); });
  if (S.section) q.push('sec=' + S.secAxis + +S.secPos.toFixed(3));
  if (S.selected) q.push('sel=' + encodeURIComponent(S.selected));
  if (live.knob && live.knob.index !== KNOB0) q.push('k=' + live.knob.index);
  try { history.replaceState(null, '', q.length ? '#' + q.join('&') : location.pathname + location.search); } catch (err) { /* some browsers refuse on file:// */ }
}
function readHash() {
  const h = location.hash.replace(/^#/, '');
  let camSet = null;
  h.split('&').forEach((kv) => {
    const i = kv.indexOf('='), k = i < 0 ? kv : kv.slice(0, i), v = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
    if (FLAGS[k]) S[FLAGS[k]] = v === '1';
    else if (k === 'v' && VIEWS[v]) S.view = v;
    else if (k === 'c') { const a = v.split(',').map(Number); if (a.length === 6 && a.every(isFinite)) camSet = a; }
    else if (k === 'e') S.explode = clamp(+v || 0, 0, 1);
    else if (k === 'sec') { S.section = true; S.secAxis = v[0] === 'y' ? 'y' : 'x'; S.secPos = clamp(+v.slice(1) || 0, 0, 1); }
    else if (k === 'sel' && partById[v]) S.selected = v;
    else if (k === 'k' && live.knob) setKnob(+v || 0);
  });
  if (reducedMotion) S.turntable = false;
  anim.openAmp = S.openAmp ? 1 : 0; anim.openPsu = S.openPsu ? 1 : 0;
  if (S.power) pw.t = 10;
  if (S.selected) outlineOf(S.selected);
  applyAll();
  if (camSet) { S.view = ''; flyTo({ az: camSet[0] * DEG, el: camSet[1] * DEG, dist: camSet[2], target: new T.Vector3(camSet[3], camSet[4], camSet[5]) }, true); syncUI(); }
  else goView(S.view || 'home', true);
}

// ---- self-test (open the page with #selftest)
function measure(group) {
  const box = new T.Box3(), inv = new T.Matrix4().copy(unitG[group].matrixWorld).invert(), m = new T.Matrix4(), b = new T.Box3();
  MODEL.parts.filter((p) => p.group === group && p.layer === 'exterior').forEach((p) => nodes[p.id].traverse((o) => {
    if (!o.isMesh || o.userData.deco) return;
    o.geometry.computeBoundingBox();
    box.union(b.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)));
  }));
  const s = box.getSize(new T.Vector3());
  return [s.x, s.y, s.z].map((v) => Math.round(v * 100) / 100);
}
let frames = 0;
function selftest() {
  Object.assign(S, JSON.parse(JSON.stringify(DEFAULTS))); anim.openAmp = anim.openPsu = 0;
  applyAll(); applyOffsets(); scene.updateMatrixWorld(true);
  const want = (g) => { const b = MODEL.units[g].bbox; return [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]]; };
  const missing = MODEL.parts.filter((p) => { let n = 0; if (nodes[p.id]) nodes[p.id].traverse((o) => { if (o.isMesh) n++; }); return !n; }).map((p) => p.id);
  const chk = clearanceCheck(), key = (t) => t.a + '|' + t.b + '|' + t.gap_mm.toFixed(1);
  const ampBox = measure('amp'), psuBox = measure('psu'), near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= .5);
  const res = {
    parts: MODEL.parts.length, partsBuilt: MODEL.parts.length - missing.length, missing,
    ampBox, psuBox, ampBoxWanted: want('amp'), psuBoxWanted: want('psu'),
    clashes: chk.clash, tightSpots: chk.tight.length, tightSpotsMatchModel: JSON.stringify(chk.tight.map(key)) === JSON.stringify(MODEL.checks.tight_spots.map(key)),
    networkRequests: performance.getEntriesByType('resource').length, errors: errors.length, errorList: errors.slice(0, 5), three: T.REVISION, fps: null,
  };
  goView('home', true); S.turntable = true;
  const f0 = frames, t0 = performance.now();
  setTimeout(() => {
    res.fps = Math.round((frames - f0) / ((performance.now() - t0) / 1000) * 10) / 10;
    S.turntable = false; goView('home', true);
    res.errors = errors.length; res.errorList = errors.slice(0, 5);
    res.networkRequests = performance.getEntriesByType('resource').length;
    res.pass = res.partsBuilt === res.parts && near(ampBox, res.ampBoxWanted) && near(psuBox, res.psuBoxWanted) && !res.clashes.length && res.tightSpotsMatchModel && !res.networkRequests && !res.errors;
    window.__selftest = res;
    console.log('SELFTEST ' + JSON.stringify(res));
    const box = $('#info'), body = $('#infoBody'); box.hidden = false; body.textContent = '';
    const h = document.createElement('h2'); h.textContent = 'Self-test: ' + (res.pass ? 'pass' : 'FAIL'); h.style.color = res.pass ? 'var(--green)' : 'var(--amber)'; body.appendChild(h);
    const pre = document.createElement('pre'); pre.style.cssText = 'white-space:pre-wrap;font:10.5px var(--mono);margin:8px 0 0'; pre.textContent = JSON.stringify(res, null, 1); body.appendChild(pre);
  }, 2000);
}

// ---- frame loop
let lastT = performance.now() / 1000;
function frame(ms) {
  const now = ms / 1000, dt = clamp(now - lastT, 0, .05); lastT = now;
  ['openAmp', 'openPsu'].forEach((k) => { const g = S[k] ? 1 : 0; anim[k] = reducedMotion ? g : anim[k] + clamp(g - anim[k], -dt / 1.2, dt / 1.2); });
  if (anim.explodeTween) {
    const e = anim.explodeTween; e.t += dt / .8;
    S.explode = lerp(e.from, e.to, easeInOut(e.t)); $('#explode').value = S.explode;
    if (e.t >= 1) { S.explode = e.to; anim.explodeTween = null; touchState(); }
  }
  applyOffsets(); updatePower(dt); updateCamera(dt, now); camera.updateMatrixWorld(); updateSignal(dt); updateLabels();
  renderer.render(scene, camera);
  frames++;
  requestAnimationFrame(frame);
}
resize();
readHash();
if (SELFTEST) selftest();
requestAnimationFrame(frame);
window.__viewer = { S, goView, toggle, select, tweenExplode, three: T.REVISION, screenOf: (id) => { const v = partWorld(id).project(camera); return [(v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight]; }, knob: () => live.knob.index };
