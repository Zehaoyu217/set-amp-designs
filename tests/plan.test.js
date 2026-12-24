/* Working backwards (GAME.md section 28): the quick pass against the bench, the ways to run an output valve, whole amplifiers
   by the plan alone, a step asked again, what follows from a change of mind, the library's designs read as they stand; and what
   the bench learned for it: the short ways of the two searches and of the supplies against the long ones.
   Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
const B = require(path.join(ROOT, 'app', 'bench.js'));
const Su = require(path.join(ROOT, 'app', 'supply.js'));
const M = require(path.join(ROOT, 'app', 'modules.js'));
const W = require(path.join(ROOT, 'app', 'work.js'));
const C = require(path.join(ROOT, 'app', 'game', 'catalogue.js'));
const Bd = require(path.join(ROOT, 'app', 'game', 'board.js'));
const G = require(path.join(ROOT, 'app', 'game', 'goals.js'));
const P = require(path.join(ROOT, 'app', 'game', 'plan.js'));
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), designs = by(D.designs), modules = by(D.modules), parts = by(D.parts);
Ds.setModules(modules); M.setParts(parts);
const env = { tubes, modules, parts }, cat = C.build(D);
const ask = (r, step) => P.options(r, step, env, cat, designs);
// an empty bench with an output valve on it, as the plan's first card leaves it
function begin(id, kind, source) { const r = Bd.blank(kind || 'speaker', cat, { source: source || 'dac-2v' }), k = ask(r, 'valve').options.find(x => x.id === id); assert.ok(k, `${id} is offered for a ${kind || 'speaker'}`); const s = P.settle(r, k, cat, env, designs); assert.ok(!s.error, s.error); return s.rec; }
const whole = (id, kind, source) => { const r = P.rest(begin(id, kind, source), env, cat, designs); assert.ok(!r.stuck, `${id}: stuck at ${r.stuck}: ${r.why}`); return r; };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-12), `${what}: ${a} against ${b}`);

test('the quick pass gives a stage on a straight load the harmonics and the swing the bench gives it', () => {
  for (const [id, va, ia, zp] of [['300b', 350, 0.07, 3500], ['45', 250, 0.034, 5000], ['2a3', 250, 0.06, 2500], ['6sn7gta', 200, 0.006, 30000]]) {
    const p = tubes[id].model, op = P.pointAt(p, va, ia), v = 0.6 * Math.abs(op.vg), q = P.quick(p, op, zp, v), vs = [], n = 256; for (let k = 0; k < n; k++) vs.push(v * Math.cos(2 * Math.PI * k / n));
    const i = vs.map(x => B.loadLinePoint(p, op, zp, 0, x)), A = m => { let c = 0; i.forEach((y, k) => { c += y * Math.cos(2 * Math.PI * m * k / n); }); return 2 * c / n; };
    near(q.a, Math.abs(A(1)) * zp, 1e-4, `${id} swing`); near(q.h2, Math.abs(A(2) / A(1)), 2e-3, `${id} second harmonic`); near(q.h3, Math.abs(A(3) / A(1)), 0.02, `${id} third`);
  }
});

test('every way to run an output valve keeps it inside its sheet, into a load that suits it, on a rail a capacitor can hold', () => {
  let n = 0; for (const id of Object.keys(tubes)) {
    const t = tubes[id]; if (!t.model || t.model.law === 'pentode' || !W.restPoint(t) || !((t.limits || {}).pa_w >= 5)) continue; const list = P.ways(t, cat); if (!list.length) continue; n++;
    assert.equal(list[0].id, 'balanced', id);
    for (const { id: way, c } of list) { assert.ok(c.va * c.ia <= 0.91 * t.limits.pa_w, `${id} ${way}: ${c.va * c.ia} W`); assert.ok(c.va <= P.topVolts(t) && c.rail <= 700 && c.vg < -1, `${id} ${way}`); assert.ok(c.zp / c.ra >= 1.3 && c.zp / c.ra <= 12, `${id} ${way}: ${c.zp / c.ra} times its own resistance`); }
    const w = Object.fromEntries(list.map(x => [x.id, x.c])); if (w.power) assert.ok(w.power.p > w.balanced.p); if (w.clean) assert.ok(w.clean.low < w.balanced.low); if (w.cool) assert.ok(w.cool.share <= 0.6);
  }
  assert.ok(n >= 30, `${n} output valves`);
  // what the build worked out ahead for the row of valves is what the plan says today
  const now = P.powers(Object.assign({}, cat, { powers: null })); assert.deepEqual(JSON.parse(JSON.stringify(now)), D.game.powers);
});

test('the valves to begin from: the library\'s own first, each with what it gives', () => {
  for (const [kind, first] of [['speaker', ['45', '2a3', '300b']], ['headphone', null], ['line', ['26']]]) {
    const o = ask(Bd.blank(kind, cat), 'valve').options; assert.ok(o.length > 30, `${kind}: ${o.length}`); if (first) first.forEach(id => assert.ok(o.slice(0, 5).some(k => k.id === id), `${id} among the first for a ${kind}`));
    o.forEach(k => { const w = P.words(k, Bd.blank(kind, cat), cat); assert.ok(w.figs.length && w.why && !w.bad, `${kind} ${k.id}`); }); if (kind !== 'line') o.forEach(k => assert.ok(k.c.p > 0.05 && k.c.rail >= 120, k.id));
  }
});

test('by the plan alone, whole amplifiers that run: no part past its limit, the room asked for, no hum to hear', () => {
  const jobs = [['300b', 'speaker'], ['45', 'speaker'], ['2a3', 'speaker', 'phono-05v'], ['845', 'speaker'], ['6c33c', 'speaker'], ['el34', 'speaker', 'line-1v'], ['10', 'speaker'], ['45', 'headphone'], ['417a', 'headphone'], ['26', 'line'], ['01a', 'line'], ['6sn7gta', 'line']];
  for (const [id, kind, src] of jobs) {
    const X = whole(id, kind, src), r = X.rec, L = G.run(r, env, cat), what = `${id}, ${kind}`; assert.ok(!L.error && !L.blocked, `${what}: ${L.error || (L.blocked && L.blocked[0].text)}`);
    assert.deepEqual(L.events.filter(e => e.tier === 'fail').map(e => e.words), [], what); assert.ok(L.sp.converged, `${what} settles`); assert.equal(P.stateOf(r, cat).at, null, `${what} is all there`);
    const g = G.figures(L, r, cat), room = P.roomOf({ run: L }); if (room != null && kind !== 'line') assert.ok(room > 6 - 1.6, `${what}: the driver keeps ${room} dB`); if (g.spl != null) assert.ok(g.spl < 20, `${what}: hum at ${g.spl} dB SPL`);
    X.took.forEach(k => { const w = P.words(k, r, cat); assert.ok(w.figs.length && w.why && !w.bad, `${what}: the words of ${k.step} ${k.id}`); });
    P.stateOf(r, cat).steps.forEach(s => assert.ok(P.valueOf(r, s.id, cat), `${what}: a value for ${s.id}`)); assert.match(r.name, new RegExp({ speaker: ' amplifier$', headphone: ' headphone amp$', line: ' line stage$' }[kind]));
  }
});

test('a plan\'s card is moves a hand could make, and its figures are the bench\'s own', () => {
  let r = begin('300b'); for (const step of ['source', 'headroom']) { const o = ask(r, step).options, k = o.find(x => x.tag === 'best'); assert.ok(k, step); r = P.settle(r, k, cat, env, designs).rec; }
  assert.equal(P.stateOf(r, cat).at, 'output'); const o = ask(r, 'output'), k = P.bestOf(r, o, env, cat), by1 = G.play(r, cat, k.moves); assert.ok(!by1.error, by1.error); assert.ok(k.f.power > 5 && k.f.thd > 0.002 && k.f.thd < 0.02, `${k.f.power} W, ${k.f.thd}`);
  r = P.choose(r, k); assert.equal(P.valueOf(r, 'output', cat), '3.5 kΩ'); const q = ask(r, 'driver'); assert.ok(q.need.v > 50 && q.need.v < 110, `the 300B's grid wants ${q.need.v} V`); assert.ok(q.options.length >= 5);
  const b = P.bestOf(r, q, env, cat); q.options.forEach(x => { if (!x.f) P.play(r, x, env, cat); }); near(b.x.whole.all, b.f.thd, 0.6, 'what the quick pass expects of the whole, against the bench'); assert.ok(b.f.room > 4.4 && b.f.spare > -0.5, `${b.f.room} dB of room, ${b.f.spare} dB of gain`);
  assert.ok(q.options.some(x => x.tag === 'built' && /^As in /.test(P.words(x, r, cat).why)), 'and one that a builder has used');
  // the page's slices do the same work ahead
  const go = P.prepare(r, 'driver', env, cat); let n = 0; while (!go(2)) assert.ok(++n < 500); assert.deepEqual(ask(r, 'driver').options.map(x => x.id), q.options.map(x => x.id));
});

test('a step asked again gives the answers it gave, with the one on the bench among them, and each still whole', () => {
  for (const id of ['2a3', '45', '300b']) {
    let r = begin(id), first = null; for (let i = 0; i < 12; i++) { const S = P.stateOf(r, cat); if (!S.at) break; if (S.at === 'source' || S.at === 'headroom') { r = P.settle(r, ask(r, S.at).options.find(x => x.tag === 'best'), cat, env, designs).rec; continue; } const o = ask(r, S.at), k = P.bestOf(r, o, env, cat); if (S.at === 'driver') first = o.options.map(x => x.id); r = P.choose(r, k); }
    const again = ask(r, 'driver').options.map(x => x.id); assert.deepEqual(again, first, id);
    // another way to run it, with everything else in place: the supply is wound for it, and nothing fails that is not the valves' own limit
    for (const k of ask(r, 'output').options.filter(x => x.id !== 'power')) { P.play(r, k, env, cat); assert.ok(!k.f.error, k.f.error); assert.deepEqual(k.f.bad.map(b => b.words), [], `${id} ${k.id}`); const L = G.run(k.rec, env, cat); near(L.sp.rails.bplus.v, P.railOf(k.rec, cat), 0.03, `${id} ${k.id}: the rail it wants`); }
  }
});

test('a change of mind: more headroom or a smaller source sends the plan back to the driver, another output valve starts it over', () => {
  const r = whole('300b').rec, more = P.settle(r, ask(r, 'headroom').options.find(k => k.db === 10), cat, env, designs).rec, S = P.stateOf(more, cat); assert.equal(S.at, 'driver'); assert.ok(S.steps.find(s => s.id === 'driver').again.room > 4); assert.match(P.ask(more, 'driver', cat, null), /not 10\. What shall drive it\?$/);
  const less = P.settle(r, ask(r, 'source').options.find(k => k.id === 'phono-05v'), cat, env, designs).rec; assert.equal(P.stateOf(less, cat).at, 'driver'); const X = P.rest(less, env, cat, designs); assert.ok(!X.stuck); assert.ok(X.took[X.took.length - 1].f.spare > -0.5, 'the phono stage fills it'); assert.equal(P.stateOf(X.rec, cat).at, null, 'and it is whole again, its heaters too');
  const other = P.settle(r, ask(r, 'valve').options.find(k => k.id === '45'), cat, env, designs).rec; assert.equal(P.stateOf(other, cat).at, 'output'); assert.equal(other.name, '45 amplifier'); assert.equal(P.valueOf(other, 'supply', cat), '');
  const named = Object.assign(JSON.parse(JSON.stringify(r)), { name: 'Attic amp' }); assert.equal(P.settle(named, ask(named, 'valve').options.find(k => k.id === '45'), cat, env, designs).rec.name, 'Attic amp', 'a name the player gave stays');
  const line = P.settle(other, ask(other, 'load').options.find(k => k.load.kind === 'line'), cat, env, designs).rec; assert.equal(line.type, 'preamp'); assert.equal(line.stages.filter(s => s.tube).length, 1);
});

test('an output valve that the source fills by itself is offered no driver first', () => { const r = whole('417a', 'headphone').rec; assert.equal(P.valueOf(r, 'driver', cat), 'none'); const o = ask(r, 'driver').options; assert.equal(o[0].id, 'none'); assert.match(P.words(P.play(r, o[0], env, cat), r, cat).why, /^The 417A asks for .* and the source gives 2 V\.$/); });

test('every library design reads as a finished build, and any step of it can be asked about', () => {
  let n = 0; for (const d of D.designs) { if (d.format !== 2) continue; n++; const r = Bd.open(d, cat), S = P.stateOf(r, cat); assert.equal(S.at, null, `${d.id}: ${S.at}`); S.steps.forEach(s => assert.ok(P.valueOf(r, s.id, cat), `${d.id}: ${s.id}`)); }
  assert.ok(n >= 50);
  for (const id of ['jelabs-300b-se', 'plinth-45', 'bartola-3b7', 'millett-300b-se', 'ciuffoli-845', 'dhtrob-6n6p-parafeed']) { const r = Bd.open(designs[id], cat); for (const s of P.stateOf(r, cat).steps) { const o = ask(r, s.id); assert.ok(o.options.length || o.error || id === 'bartola-3b7', `${id} ${s.id}`); o.options.slice(0, 2).forEach(k => { if (k.moves && !['load', 'valve', 'source', 'headroom'].includes(k.step)) { P.play(r, k, env, cat); assert.ok(k.f, `${id} ${s.id} ${k.id}`); } }); } }
});

test('by hand and by the hints alone, each part handed over with the plan\'s values: they play, whatever driver is picked', () => {
  for (const [id, kind, drv] of [['45', 'speaker'], ['300b', 'speaker', '6sn7gta'], ['2a3', 'speaker', 'd3a'], ['845', 'speaker', '417a'], ['el34', 'speaker', '12at7'], ['46', 'speaker', 'd3a'], ['26', 'line'], ['6sn7gta', 'line']]) {
    let r = Bd.put(Bd.blank(kind, cat), cat, 'stage0', 'valve', cat.byKey['valve:' + id]).rec, said = 0;
    const finish = () => { for (let i = 0; i < 14; i++) { const s = (Bd.report(r, cat).find(x => x.level === 'block') || {}).step; if (!s) return; const b = JSON.parse(JSON.stringify(cat.bricks.find(q => q.type === s.type && q.sim !== false && G.belongs(q, s.key, s.stud) && (s.type === 'board' ? q.module === s.module : q.key === (s.type === 'rectifier' ? 'rect:si' : s.type))))), w = P.wants(r, env, cat, s.key, s.stud, s.type); if (w) { said++; if (w.v) b.v = Object.assign({}, b.v, w.v); if (w.rating != null) b.rating = w.rating; } const q = Bd.put(r, cat, s.key, s.stud, b); assert.ok(!q.error, q.error); r = q.rec; } };
    finish(); if (drv) { r = Bd.put(r, cat, 'new', 'valve', cat.byKey['valve:' + drv]).rec; finish(); } const L = G.run(r, env, cat), what = `${id}${drv ? ' after a ' + drv : ''}`; assert.ok(!L.error && !L.blocked, what); assert.deepEqual(L.events.filter(e => e.tier === 'fail').map(e => e.words), [], what); assert.ok(said >= 5, `${what}: ${said} parts with values`); if (kind === 'speaker') assert.ok(G.figures(L, r, cat).power > 0.5, `${what}: ${G.figures(L, r, cat).power} W`);
  }
});

test('any valve can be asked for as the driver: its card comes first, it plays, and it says where it falls short', () => {
  for (const id of ['300b', '211']) {
    let r = begin(id); r = P.choose(r, P.bestOf(r, ask(r, 'output'), env, cat)); const L = P.askable(r, env), plain = ask(r, 'driver').options.map(k => k.id); assert.ok(L.length > 50 && L.some(t => t.dh) && !L.some(t => (tubes[t.id].limits || {}).pa_w > 16)); assert.deepEqual(L.map(t => t.name), L.map(t => t.name).slice().sort((a, b) => a.localeCompare(b, 'en', { numeric: true })));
    for (const t of L.filter((_, i) => i % 7 === 0).concat(L.filter(t => ['rs242-h', '12ax7a', '6n13s', '30'].includes(t.id)))) {
      const o = P.options(r, 'driver', env, cat, designs, t.id), k = o.options[0]; assert.equal(k.x.t.id, t.id, `${t.id} is first before the ${id}`); assert.equal(k.tag, 'asked'); P.play(r, k, env, cat); assert.ok(!k.f.error, `${t.id} before the ${id}: ${k.f.error}`); assert.equal(k.rec.stages.filter(s => s.tube).map(s => s.tube).join(), t.id + ',' + id);
      const w = P.words(k, r, cat); if (k.f.room != null && k.f.room < 4.4) assert.match(w.why, /^It (gives out|can go only)/, `${t.id} before the ${id} has ${k.f.room} dB of room and says "${w.why}"`); assert.ok(o.options.length > 3 && new Set(o.options.map(x => x.x.t.id)).size === o.options.length);
    }
    assert.deepEqual(ask(r, 'driver').options.map(k => k.id), plain, 'and the plan\'s own answers are as they were');
  }
});

test('a driver that a hand has put in its socket is kept: the plan works out the rest for it', () => {
  let r = begin('2a3'); r = P.choose(r, P.bestOf(r, ask(r, 'output'), env, cat)); r = Bd.put(r, cat, 'new', 'valve', cat.byKey['valve:rs242-h']).rec; const o = ask(r, 'driver'); assert.equal(o.options[0].x.t.id, 'rs242-h');
  const X = P.rest(r, env, cat, designs); assert.ok(!X.stuck, X.stuck); assert.equal(X.rec.stages.filter(s => s.tube).map(s => s.tube).join(), 'rs242-h,2a3'); const L = G.run(X.rec, env, cat); assert.deepEqual(L.events.filter(e => e.tier === 'fail').map(e => e.words), []);
});

test('a driver chosen knowing that it falls short stays too, until more is asked of it', () => {
  let r0 = begin('300b'); r0 = P.choose(r0, P.bestOf(r0, ask(r0, 'output'), env, cat)); const last = X => { assert.ok(!X.stuck, X.stuck); return X.rec.stages.filter(s => s.tube).map(s => s.tube).slice(-2).join(); };
  for (const id of ['c3g', '417a', '12ax7a', '26', '4606']) {
    const k = P.options(r0, 'driver', env, cat, designs, id).options[0]; P.play(r0, k, env, cat); assert.match(P.words(k, r0, cat).why, /^It (gives out|can go only)/, `${id} says that it falls short`); const X = P.rest(P.choose(r0, k), env, cat, designs); assert.equal(last(X), id + ',300b', 'asked for by name'); assert.equal(P.stateOf(X.rec, cat).at, null);
    assert.equal(last(P.rest(Bd.put(r0, cat, 'new', 'valve', cat.byKey['valve:' + id]).rec, env, cat, designs)), id + ',300b', 'put in by hand');
    const more = P.settle(X.rec, ask(X.rec, 'headroom').options.find(q => q.db === 10), cat, env, designs).rec; assert.equal(P.stateOf(more, cat).at, 'driver', `${id}: more headroom asks again`);
  }
});

test('the RS242-H: its model against the maker\'s own point and curves, and drivers of its kind before the big valves', () => {
  const t = tubes['rs242-h'], q = P.pointAt(t.model, 300, 0.008); near(q.vg, -7, 0.06, 'the bias at 300 V and 8 mA'); near(q.ra, 7000, 0.12, 'its plate resistance'); assert.ok(q.mu > 21 && q.mu < 25, 'between the table\'s mu and the curves\'');
  const off = t.datasheet.points.filter(p => p.derived).map(p => Math.abs(1000 * B.plateCurrent(t.model, p.va, p.vg) / p.ia_mA - 1)); assert.ok(off.length > 40 && off.reduce((a, b) => a + b) / off.length < 0.035 && Math.max(...off) < 0.13, 'the curves');
  for (const id of ['300b', '2a3', '50', '845', 'px25', 'kt88']) { let r = begin(id); r = P.choose(r, P.bestOf(r, ask(r, 'output'), env, cat)); const k = ask(r, 'driver').options.find(x => W.isDH(x.x.t)); assert.equal(k.x.t.id, 'rs242-h', `the directly heated driver of the ${id}`); assert.ok(k.x.spare > -3); }
  assert.ok(!ask(Bd.blank('speaker', cat), 'valve').options.some(k => k.id === 'rs242-h'), 'its maker does not mean it for the output');
});

// ---------------------------------------------------------------- what the bench learned for it
test('the largest input is where a limit is met, and not a hair before', () => {
  for (const id of ['plinth-45', 'jelabs-300b-se', 'millett-300b-se', 'bartola-01a-gen2', 'jelabs-radiotron-2a3', 'dhtrob-magique']) { const ch = Ds.toChain(designs[id], tubes); B.prepare(ch); const mx = B.maxInput(ch, 64); assert.ok(mx.limit, id); assert.equal(B.limitOf(ch, B.simulate(ch, mx.vinPk * (1 - 1e-6), 32)), null, `${id}: just under`); assert.ok(B.limitOf(ch, B.simulate(ch, mx.vinPk * (1 + 1e-6), 32)), `${id}: just over`); }
});

test('a supply run the short way settles where the long way does, and climbs as high', () => {
  const cfg = { hz: 50, wave: 'ct', v_rms: 415, r_ohm: 120, rect: { law: 'valve', drop_v: 17, drop_mA: 225 }, ladder: [{ c_uF: 47 }, { l_h: 8, dcr_ohm: 68 }, { c_uF: 220 }, { l_h: 8, dcr_ohm: 68 }, { c_uF: 220 }], load: { mA: 176, cc: true } }, a = Su.ladder(cfg), b = Su.ladder(Object.assign({}, cfg, { brief: true })), c = Su.ladder(Object.assign({}, cfg, { load: { mA: 150, cc: true }, seed: a.state })), c0 = Su.ladder(Object.assign({}, cfg, { load: { mA: 150, cc: true } }));
  assert.ok(a.settled && b.settled && c.settled); a.nodes.forEach((n, i) => { near(b.nodes[i].dc, n.dc, 1e-9, `node ${i}`); near(b.nodes[i].rip_pk, n.rip_pk, 1e-6, `ripple ${i}`); near(c.nodes[i].dc, c0.nodes[i].dc, 1e-9, `node ${i} from another load's state`); }); near(b.peak.v, a.peak.v, 2e-4, 'the highest it stands at'); near(b.rect.i_pk, a.rect.i_pk, 1e-6, 'the rectifier\'s peak'); assert.ok(b.steps < a.steps / 2, `${b.steps} steps against ${a.steps}`);
  const rc = { hz: 50, wave: 'bridge', v_rms: 7, r_ohm: 0.2, rect: { law: 'diode', vf_v: 0.45, r_ohm: 0.03, n: 2 }, ladder: [{ c_uF: 10000 }, { r_ohm: 0.2 }, { c_uF: 10000 }], load: { mA: 1500, cc: true } }, d = Su.ladder(rc), e = Su.ladder(Object.assign({}, rc, { brief: true })); near(e.nodes[1].dc, d.nodes[1].dc, 1e-9, 'a filament\'s raw supply');
});

test('a stage behind a dropper it cannot start through still finds its point', () => {
  // a D3a at its sheet's 24 mA behind 27 kΩ: the first round puts its feed below zero
  const r = G.play(Bd.blank('line', cat), cat, [['stage0', 'valve', 'valve:d3a'], ['plate0', 'plate', 'resistor', { v: { value: 15000 }, rating: 5 }], ['bias0', 'cathode', 'resistor', { v: { value: 240 }, rating: 1 }], ['bias0', 'cathode', 'capacitor', { v: { value: 220 }, rating: 25 }], ['couple0', 'in', 'capacitor', { v: { value: 0.47 }, rating: 630 }], ['couple0', 'grid', 'resistor', { v: { value: 470000 }, rating: 1 }], ['feed0', 'in', 'resistor', { v: { value: 27000 }, rating: 5 }], ['feed0', 'out', 'capacitor', { v: { value: 47 }, rating: 630 }], ['bplus', 'board', 'lab-supply', { v: { value: 420 } }], ['heater', 'ac', 'heater-winding', { v: { value: 6.3 } }], ['input', 'in', 'pot', { v: { value: 50000 } }]]);
  assert.ok(!r.error, r.error); const sp = W.solvePoints(r.rec, env); assert.ok(sp.converged, `not in ${sp.rounds} rounds`); assert.ok(sp.rows[0].ia > 0.003 && sp.rows[0].ia < 0.012 && sp.rails.feed.v > 100, `${sp.rows[0].ia} A from ${sp.rails.feed.v} V`);
});
