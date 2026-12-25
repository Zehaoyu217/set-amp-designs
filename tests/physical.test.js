/* The build as a physical thing (GAME.md section 27, app/game/physical.js): on every library design each terminal is
   wired to where the circuit says, no part stands in another's place, every net's wires reach all of it, and the
   current in each wire is the one the bench works out; what the player moves stays moved and its wires follow. And the
   table of true sizes: every valve in the bank with its pins, and no size without its source or the word that it is
   only usual. Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const app = f => require(path.join(ROOT, 'app', f));
const Ds = app('designs.js'), M = app('modules.js'), W = app('work.js'), C = app('game/catalogue.js'), Bd = app('game/board.js'), G = app('game/goals.js'), Ph = app('game/physical.js');
globalThis.window = globalThis;
app('data.js');
const D = globalThis.SET_DATA, by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), designs = by(D.designs), modules = by(D.modules), parts = by(D.parts);
Ds.setModules(modules); M.setParts(parts);
const env = { tubes, modules, parts }, cat = C.build(D), bodies = cat.bodies;
const open = id => Bd.open(designs[id], cat);
const all = Object.keys(designs);
const level = r => r.type === 'power' ? { value: 1, unit: 'W' } : r.type === 'headphone' ? { value: 0.2, unit: 'V' } : { value: 1, unit: 'V' };
const part = (m, id) => m.parts.find(c => c.id === id);

// the pieces a net's wires leave it in: one when every end is reached
function pieces(m, net) {
  const up = {}, find = a => { while (up[a] && up[a] !== a) a = up[a]; return a; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) up[a] = b; };
  m.wires.forEach(w => { if (w.pair) { join(w.from[0], w.to[0]); join(w.from[1], w.to[1]); } else join(w.from, w.to); });
  return new Set(m.parts.flatMap(c => c.ends.filter(e => e.net === net).map(e => find(e.id)))).size;
}

test('every library design stands on a chassis: nothing in another part\'s place, every net wired through, every end a real place', () => {
  for (const id of all) {
    const m = Ph.build(open(id), cat), nets = {};
    m.parts.forEach(c => c.ends.forEach(e => { assert.ok([e.x, e.y, e.z].every(Number.isFinite), `${id}: ${e.id} is nowhere`); if (e.net) (nets[e.net] = nets[e.net] || []).push(e.id); }));
    assert.equal(m.short, 0, `${id}: ${m.short} parts found no room`);
    assert.deepEqual(Ph.clashes(m), [], `${id}: parts in each other's place`);
    Object.keys(nets).forEach(n => { assert.ok(nets[n].length > 1, `${id}: ${nets[n][0]} is wired to nothing (${n})`); assert.equal(pieces(m, n), 1, `${id}: the wires leave net ${n} in ${pieces(m, n)} pieces`); });
    m.parts.filter(c => !c.wall).forEach(c => { const q = Ph.room(c.body, c.r), b = m.boxes[c.box]; assert.ok(Math.abs(c.x - b.x) + q[0] / 2 <= b.w / 2 + 0.6 && Math.abs(c.y) + q[1] / 2 <= b.d / 2 + 0.6, `${id}: ${c.id} hangs over the edge`); });
    assert.ok(m.chassis.w <= 520 && m.chassis.d <= 420, `${id}: a chassis of ${m.chassis.w} × ${m.chassis.d} mm`);
  }
});

test('the wiring is the circuit\'s: Plinth 45, terminal by terminal', () => {
  const m = Ph.wiring(open('plinth-45'), cat), net = (id, t) => part(m, id).terms.find(x => x.t === t).net;
  // the C3g's plate and screen (it runs as a triode) go to the interstage transformer, whose other winding drives the 45's grid
  assert.equal(net('stage0/valve:L', '3'), net('plate0/interstage-transformer@plate:L', 'P2')); assert.equal(net('stage0/valve:L', '4'), net('stage0/valve:L', '3'));
  assert.equal(net('plate0/interstage-transformer@plate:L', 'S1'), net('stage1/valve:L', '3')); assert.equal(net('plate0/interstage-transformer@plate:L', 'S0'), '0');
  // the 45: plate on pin 2 to the output transformer, filament on 1 and 4 from its own regulator, the cathode resistor from its negative end
  assert.equal(net('stage1/valve:L', '2'), net('plate1/output-transformer@plate:L', 'P2')); assert.equal(net('fil1/board@board:L', '+'), net('stage1/valve:L', '1')); assert.equal(net('fil1/board@board:L', '−'), net('stage1/valve:L', '4'));
  assert.equal(net('bias1/resistor@cathode:L', 'a'), net('stage1/valve:L', '4')); assert.equal(net('bias1/resistor@cathode:L', 'b'), '0');
  // the 5AR4: a plate to each end of the winding, its cathode to the first capacitor; the C3g's dropper hangs from the last
  assert.equal(net('bplus/rectifier', '4'), net('bplus/winding@ac', '~')); assert.equal(net('bplus/rectifier', '6'), net('bplus/winding@ac', '~2')); assert.equal(net('bplus/rectifier', '8'), net('bplus/capacitor@c1', '+'));
  assert.equal(net('feed0/resistor@in:L', 'a'), net('bplus/capacitor@c3', '+')); assert.equal(net('plate1/output-transformer@plate:L', 'P1'), net('bplus/choke@s2', 'b'));
  // two channels, one volume control, one jack for the headphones
  assert.notEqual(net('stage0/valve:L', '6'), net('stage0/valve:R', '6')); assert.equal(net('input/pot@in', 'wiperL'), net('stage0/valve:L', '6')); assert.equal(net('load/phones', 'tipR'), net('plate1/output-transformer@plate:R', 'S1'));
  // a twin's two halves serve two stages from one bulb; an SRPP's second valve stands on the first; a grid on its cap
  const j = Ph.wiring(open('jelabs-300b-se'), cat), v = part(j, 'stage0/valve'); assert.deepEqual(v.also, ['stage1']); assert.ok(v.terms.some(t => t.net.startsWith('p0')) && v.terms.some(t => t.net.startsWith('p1')));
  assert.ok(part(Ph.wiring(open('jelabs-radiotron-2a3'), cat), 'stage0/valve:L').terms.some(t => t.t === 'cap0' && t.net.startsWith('g0')));
});

test('the right channel is the left one in a mirror', () => {
  for (const id of ['plinth-45', 'jelabs-45-se', 'bartola-300b-se', 'millett-r120-se']) {
    const m = Ph.arrange(open(id), cat);
    m.parts.filter(c => c.ch === 'L').forEach(c => { const r = part(m, c.at + ':R'); assert.ok(r, `${id}: ${c.at} has no right-hand twin`); assert.ok(Math.abs(c.x + r.x) < 0.01 && c.y === r.y && c.side === r.side, `${id}: ${c.at} at ${c.x}, ${c.y} and ${r.x}, ${r.y}`); });
  }
});

test('the current in each wire is what the bench works out', () => {
  for (const id of all) {
    const rec = open(id), L = G.run(rec, env, cat, level(rec)); if (L.blocked) continue;
    const m = Ph.build(rec, cat), cur = Ph.currents(m, rec, L, cat), ia = L.e.chain.stages.map(s => s.ia || 0);
    cur.forEach((w, i) => w.forEach(q => assert.ok(Number.isFinite(q.a), `${id}: wire ${i} carries ${q.a}`)));
    // into each stage's plate net comes the stage's own current, on one wire of it at least (paralleled valves share it)
    ia.forEach((a, i) => { if (!(a > 0) || !rec.stages[i].tube) return; const seen = m.wires.map((w, k) => [w, cur[k][0]]).filter(([w]) => new RegExp('^p' + i + '(:L)?$').test(w.net)).map(([, q]) => Math.abs(q.a)); if (seen.length) assert.ok(seen.some(x => Math.abs(x - a) < 1e-9 + a * 1e-6), `${id}: stage ${i} draws ${(a * 1000).toFixed(2)} mA, its plate wires carry ${seen.map(x => (x * 1000).toFixed(2))}`); });
  }
  // Plinth 45: both channels' 13 and 30 mA leave the last filter choke, 86 in all
  const rec = open('plinth-45'), L = G.run(rec, env, cat, level(rec)), m = Ph.build(rec, cat), cur = Ph.currents(m, rec, L, cat), out = [];
  m.wires.forEach((w, i) => { if (w.net === part(m, 'bplus/choke@s1').ends[1].net) out.push(Math.abs(cur[i][0].a)); }); assert.ok(out.some(a => Math.abs(a - 0.086) < 1e-6), `the first choke hands on ${out}`);
});

test('a part goes where the player puts it, its twin with it, and its wires follow', () => {
  const rec = open('jelabs-45-se'), m0 = Ph.build(rec, cat), v0 = part(m0, 'stage1/valve:L'); rec.game.bench = { dense: true, at: { 'stage1/valve': [v0.x + 10, v0.y - 20, 90, 'top'] } };
  const m = Ph.build(rec, cat), v = part(m, 'stage1/valve:L'), r = part(m, 'stage1/valve:R'); assert.deepEqual([v.x, v.y, v.r, v.moved], [v0.x + 10, v0.y - 20, 90, true]); assert.deepEqual([r.x, r.y, r.r], [-v.x, v.y, 270]);
  m.parts.flatMap(c => c.ends).filter(e => e.net).forEach(e => assert.equal(pieces(m, e.net), 1)); const same = m.parts.filter(c => !c.moved && c.ch === 'L').every(c => { const q = part(m0, c.id); return q.x === c.x && q.y === c.y; }); assert.ok(same, 'the others stay where they were');
  // a small part taken off its turret board stands on its own feet; on the deck its terminals are on top
  rec.game.bench.at['bias1/resistor@cathode'] = [-60, -90, 0, 'top']; const n = Ph.build(rec, cat), q = part(n, 'bias1/resistor@cathode:L'); assert.equal(q.on, null); assert.equal(q.side, 'top'); assert.ok(q.ends.every(e => e.up));
  // a valve does not go underneath, whatever a link says
  rec.game.bench.at['stage1/valve'][3] = 'under'; assert.equal(part(Ph.build(rec, cat), 'stage1/valve:L').side, 'top');
  // a board moves with all it carries
  const b = m0.boards.find(x => x.ch === 'L'), rec2 = open('jelabs-45-se'); rec2.game.bench = { at: { [b.at]: [b.x + 5, b.y, b.r, 'under'] } }; const m2 = Ph.arrange(rec2, cat); b.members.forEach(id => assert.ok(Math.abs(part(m2, id).x - part(m0, id).x - 5) < 1e-9, id));
  // two things in one place are said to clash; given back, the build is as it was
  rec.game.bench.at = { 'stage1/valve': [part(m0, 'stage0/valve:L').x, part(m0, 'stage0/valve:L').y, 0, 'top'] }; assert.ok(Ph.clashes(Ph.arrange(rec, cat)).length); delete rec.game.bench;
  assert.equal(JSON.stringify(Ph.build(rec, cat)), JSON.stringify(m0), 'the same record always gives the same amplifier');
});

test('an unfinished build stands too, from an empty chassis up', () => {
  for (const kind of ['speaker', 'headphone', 'line']) { const m = Ph.build(Bd.blank(kind, cat), cat); assert.ok(m.parts.length >= 3 && m.chassis.w >= 250, kind); }
  let rec = Bd.blank('speaker', cat); const put = (key, stud, b) => { const r = Bd.put(rec, cat, key, stud, JSON.parse(JSON.stringify(cat.byKey[b]))); assert.ok(!r.error, r.error); rec = r.rec; const m = Ph.build(rec, cat); assert.deepEqual(Ph.clashes(m), []); return m; };
  put('stage0', 'valve', 'valve:45'); put('bias0', 'cathode', 'resistor'); put('plate0', 'plate', 'output-transformer'); put('bplus', 'ac', 'winding'); const m = put('bplus', 'rect', 'rect:gz34'); assert.ok(part(m, 'bplus/rectifier'));
});

test('the table of true sizes: every valve and rectifier in the bank, its pins, and where each size comes from', () => {
  const src = new Set(bodies.sources.map(s => s.id)); bodies.sources.forEach(s => assert.match(s.url, /^https?:/, s.id));
  for (const t of D.tubes) {
    const b = bodies.valves[t.id]; assert.ok(b, `${t.id} has no size`); assert.ok(b.dia >= 15 && b.dia <= 70 && b.seated >= 30 && b.seated <= 200, `${t.id}: ${b.dia} × ${b.seated} mm`); assert.ok(bodies.sockets[b.base], `${t.id}: no socket ${b.base}`);
    const e = Object.values(b.pins).concat([].concat(b.cap || [])).join(' '), dh = W.isDH(t); assert.ok(/\bP/.test(e) && /\bG/.test(e), `${t.id}: no plate or grid among ${e}`); assert.ok(dh ? /\bF/.test(e) : /\bK/.test(e) && /\bH/.test(e), `${t.id}: ${dh ? 'no filament' : 'no cathode and heater'} among ${e}`);
    assert.ok(Object.keys(b.pins).every(n => +n >= 1 && +n <= bodies.sockets[b.base].places), `${t.id}: a pin its socket has not`); if (b.typical) assert.ok(b.note, `${t.id}: a size that is only usual says why`);
  }
  D.parts.filter(p => p.rectifier && p.rectifier.law && p.rectifier.law.law === 'valve' || /rectifier valve/.test(p.kind)).forEach(p => assert.ok(bodies.valves[p.id === 'rca-866a' ? '866a' : p.id], `${p.id} has no size`));
  const check = (x, what) => { assert.ok(x.from || x.typical || x.l, `${what}: no source, and does not say it is only usual`); if (x.from) assert.ok(src.has(x.from), `${what}: ${x.from} is not a source`); };
  bodies.resistors.forEach((r, i) => check(r, 'resistor ' + i)); Object.keys(bodies.sockets).forEach(k => check(bodies.sockets[k], k)); Object.keys(bodies.parts).forEach(k => { check(bodies.parts[k], k); assert.ok(parts[k] || modules[k], k + ' is in neither bank'); });
  // the sheets' own words, spot by spot
  assert.deepEqual([bodies.valves['45'].dia, bodies.valves['45'].seated], [46, 103.2]); assert.deepEqual(bodies.valves['300b'].pins, { 1: 'F+', 2: 'P', 3: 'G', 4: 'F-' }); assert.equal(bodies.valves['6sn7gta'].pins[2], 'P.2'); assert.equal(bodies.valves['12ax7a'].pins[9], 'HM');
});

test('volts on the nets, notes on the layout, and the build in figures', () => {
  const tube = id => tubes[id].name.replace(/\s*\(.*/, ''); tube.rec = id => tubes[id];
  const rec = open('jelabs-300b-se'), L = G.run(rec, env, cat, level(rec)), m = Ph.build(rec, cat), V = Ph.volts(m, rec, L, cat), P = L.e.chain.stages;
  // the 300B's plate stands on its cathode's own bias; the second 6SN7 is wired to the first's plate and rides above it; the rail is the supply's
  const net = (id, t) => part(m, id).ends.find(e => e.t === t).net, near = (a, b, w) => assert.ok(Math.abs(a - b) < 0.6, `${w}: ${a}, not ${b}`);
  near(V[net('stage2/valve', '2')], P[2].va - P[2].vg, 'the 300B\'s plate'); near(V[net('stage0/valve', '1')], P[0].va - P[0].vg, 'the second half\'s grid, wired to the first\'s plate'); near(V[net('bplus/capacitor@c2', '+')], L.e.tree.supplies.bplus.v, 'the last capacitor'); assert.ok(V[net('bplus/capacitor@c1', '+')] > V[net('bplus/capacitor@c2', '+')] + 5, 'the choke drops some'); assert.equal(V['0'], 0);
  assert.equal(Ph.netWords(m, net('stage2/valve', '3'), tube), 'Grid of the 300B'); assert.equal(Ph.netWords(m, '0', tube), 'Ground');
  // what the bench lays out by itself breaks none of the builder's rules it holds others to
  for (const id of all) { const r = open(id), run = G.run(r, env, cat, level(r)); if (run.blocked) continue; const x = Ph.build(r, cat), v = Ph.volts(x, r, run, cat); assert.deepEqual(Ph.advice(x, r, run, tube, c => c.type, v).map(a => a.text), [], id); Object.keys(v).forEach(n => assert.ok(Number.isFinite(v[n]), `${id}: ${n}`)); }
  // a capacitor pushed against the 300B, and a transformer against the mains one, are remarked on
  const v2 = part(m, 'stage2/valve'), c1 = part(m, 'bplus/capacitor@c1'); rec.game.bench = { dense: true, at: { 'bplus/capacitor@c1': [v2.x + (v2.body.dia + c1.body.dia) / 2 + 3, v2.y, 0, 'top'] } }; assert.ok(Ph.advice(Ph.build(rec, cat), rec, L, tube, c => c.type).some(a => a.k === 'heat' && /3 mm from the 300B/.test(a.text)));
  const mains = part(m, 'bplus/winding@ac'), opt = part(m, 'plate2/output-transformer@plate'); rec.game.bench = { dense: true, at: { 'plate2/output-transformer@plate': [mains.x - (Ph.room(mains.body, mains.r)[0] + Ph.room(opt.body, opt.r)[0]) / 2 - 2, opt.y, opt.r, 'top'] } }; assert.ok(Ph.advice(Ph.build(rec, cat), rec, L, tube, c => c.type).some(a => a.k === 'hum'));
  const s = Ph.sheet(m, tube); assert.equal(s.parts, m.parts.length); assert.ok(s.wire_m > 2 && s.wire_m < 25 && s.joints > 60 && s.grid.mm > 20);
});

test('bare ends keep the distance their volts ask for, and a part in the hand says how far its neighbours are', () => {
  // a millimetre for every 100 V, twice that by what a hand touches: in every first layout, in one box and in two
  for (const id of all) for (const split of [false, true]) { const r = open(id); r.game = r.game || {}; r.game.bench = { split }; const run = G.run(r, env, cat, level(r)); if (run.blocked) continue; const m = Ph.build(r, cat); assert.deepEqual(Ph.tight(m, Ph.volts(m, r, run, cat)).map(q => `${q.a.id} and ${q.b.id}, ${q.mm.toFixed(1)} mm for ${q.volts.toFixed(0)} V`), [], id); }
  // the last capacitor brought to the front, over the volume control: said, with twice the distance
  const r = open('jelabs-45-se'), run = G.run(r, env, cat, level(r)), m0 = Ph.build(r, cat), pot = part(m0, 'input/pot@in'), tube = x => x; tube.rec = x => tubes[x];
  r.game.bench = { dense: true, at: { 'bplus/capacitor@c2': [10, pot.y + 12, 0, 'top'] } }; const m = Ph.build(r, cat), V = Ph.volts(m, r, run, cat), t = Ph.tight(m, V)[0]; assert.ok(t.hand && t.need > 6 && t.mm < t.need, JSON.stringify([t.mm, t.need])); assert.ok(Ph.advice(m, r, run, tube, c => c.type, V).some(n => n.k === 'volts' && /twice over/.test(n.text)));
  // distances: edge to edge, straight across, nearest first
  const v = part(m0, 'stage1/valve:L'), g = Ph.gaps(m0, v.id), w = Ph.room(v.body, v.r); assert.ok(g.length && g.every((x, i) => !i || g[i - 1].mm <= x.mm)); g.forEach(x => { const o = part(m0, x.to), q = Ph.room(o.body, o.r), dx = Math.abs(o.x - v.x) - (q[0] + w[0]) / 2, dy = Math.abs(o.y - v.y) - (q[1] + w[1]) / 2; assert.ok(Math.abs(Math.max(dx, dy) - x.mm) < 1e-6, `${x.to}: ${x.mm}, not ${Math.max(dx, dy)}`); assert.ok(Math.abs(Math.hypot(x.at[2] - x.at[0], x.at[3] - x.at[1]) - x.mm) < 1e-6); });
});

test('ties go round wires that run together, and never round a grid lead', () => {
  let n = 0;
  for (const id of all) {
    const m = Ph.build(open(id), cat), T = Ph.ties(m); n += T.length;
    T.forEach(t => {
      let held = 0; m.wires.forEach(w => { for (let k = 1; k < w.pts.length; k++) { const a = w.pts[k - 1], b = w.pts[k], x = t.along === 'x', across = x ? 1 : 0, on = x ? 0 : 1; if (a[2] !== t.z || b[2] !== t.z || a[across] !== b[across] || a[on] === b[on]) continue; if (Math.abs(a[across] - (x ? t.y : t.x)) > t.w / 2 + 1e-6 || t[x ? 'x' : 'y'] < Math.min(a[on], b[on]) || t[x ? 'x' : 'y'] > Math.max(a[on], b[on])) continue; assert.ok(w.role !== 'grid' && w.role !== 'sig' || t.w > 0, id); held += w.pair ? 2 : 1; } });
      assert.ok(held >= 3, `${id}: a tie round ${held} wires`);
    });
    T.forEach((t, i) => T.slice(i + 1).forEach(u => assert.ok(t.along !== u.along || t.z !== u.z || Math.hypot(t.x - u.x, t.y - u.y) > 8.9, `${id}: two ties in one place`)));
  }
  assert.ok(n > 100, `${n} ties on ${all.length} designs`);
});

test('each channel arranged by itself', () => {
  const rec = open('jelabs-45-se'), v = part(Ph.arrange(rec, cat), 'stage1/valve:R'); rec.game.bench = { mirror: false, at: { 'stage1/valve:R': [v.x - 15, v.y - 10, 0, 'top'] } };
  const m = Ph.build(rec, cat), l = part(m, 'stage1/valve:L'), r = part(m, 'stage1/valve:R'); assert.deepEqual([r.x, r.y], [v.x - 15, v.y - 10]); assert.equal(l.moved, false);
});

test('what comes in goes out: on every net of every design, in one box and in two', () => {
  let runs = 0;
  for (const id of all) for (const split of [false, true]) {
    const r = open(id); r.game = r.game || {}; r.game.bench = { split };
    const run = G.run(r, env, cat, level(r)); if (run.blocked || run.error) continue; runs++;
    assert.deepEqual(Ph.currents(Ph.build(r, cat), r, run, cat).over, {}, `${id}${split ? ', two boxes' : ''}: amperes that vanish or come from nowhere`);
  }
  assert.equal(runs, 2 * all.length);
});

test('the supply in a box of its own', () => {
  const whole = [], own = [], alone = id => { const r = open(id); r.game.bench = {}; return r; };
  for (const id of all) {
    // built so by its designer, and opened so: Plinth 45, and two whose authors say that the supply has its own box
    if (Ph.build(open(id), cat).split) own.push(id);
    const r = open(id), one = Ph.build(alone(id), cat); r.game = r.game || {}; r.game.bench = { split: true }; const m = Ph.build(r, cat); assert.ok(!one.split, id);
    // where nothing is wound for the mains there is no supply to put apart, and none is offered
    assert.equal(!!m.split, !!one.canSplit, id); if (!m.split) { whole.push(id); continue; }
    assert.equal(m.short, 0, `${id}: no room for ${m.short}`); assert.deepEqual(Ph.clashes(m), [], id); assert.equal(m.parts.length, one.parts.length + 2, id); assert.equal(m.boxes[0].d, m.boxes[1].d, id);
    m.parts.forEach(c => { if (c.box === 0) assert.ok(!c.ends.some(e => e.net && Ph.roleOf(e.net) === 'mains'), `${id}: the mains reaches ${c.id}, in the amplifier's box`); });
    new Set(m.parts.flatMap(c => c.ends.map(e => e.net)).filter(Boolean)).forEach(n => assert.equal(pieces(m, n), 1, `${id}: ${n} is in pieces`));
    // each box is wired by itself: only the umbilical goes from one to the other
    const box = Object.fromEntries(m.parts.flatMap(c => c.ends.map(e => [e.id, c.box]))); m.wires.forEach(w => { const a = [].concat(w.from).concat(w.to).filter(x => box[x] != null).map(x => box[x]); assert.equal(new Set(a).size, w.cable ? 2 : 1, `${id}: a wire of ${w.net}`); });
    // the last capacitor stays with the valves; its leads are the ones that must be short
    const caps = m.parts.filter(c => c.kind === 'bplus' && c.type === 'capacitor'); if (caps.length > 1) assert.equal(caps.filter(c => c.box === 0).length, 1, id);
  }
  assert.deepEqual(whole, ['ciuffoli-headphone-d3a', 'millett-26a7-line', 'millett-813-se']); assert.deepEqual(own.sort(), ['dhtrob-replique', 'jelabs-line', 'plinth-45']);
  // a part carried across stands there, and its wires go through the umbilical; back in one box that place counts no more
  const r = open('jelabs-45-se'); r.game.bench = { split: true }; const a = Ph.build(r, cat), k = part(a, 'bplus/choke@s1'); assert.equal(k.box, 1);
  r.game.bench.dense = true; r.game.bench.at = { 'bplus/choke@s1': [0, -60, 0, 'top', 0] }; const b = Ph.build(r, cat), k2 = part(b, 'bplus/choke@s1'); assert.deepEqual([k2.box, k2.x, k2.y], [0, 0, -60]); assert.ok(b.umbilical.includes('n1') && !a.umbilical.includes('n1'), 'the choke\'s other end has to cross now');
  delete r.game.bench.split; const c = Ph.build(r, cat); assert.deepEqual([part(c, 'bplus/choke@s1').x, part(c, 'bplus/choke@s1').y], [part(Ph.build(open('jelabs-45-se'), cat), 'bplus/choke@s1').x, part(Ph.build(open('jelabs-45-se'), cat), 'bplus/choke@s1').y]);
  // the mains carried into the amplifier's box gets a builder's remark
  r.game.bench = { split: true, at: { 'fil1/heater-winding@ac': [80, -90, 0, 'top', 0] } }; const tube = id => id; tube.rec = id => tubes[id]; assert.ok(Ph.advice(Ph.build(r, cat), r, null, tube, x => x.type).some(n => n.k === 'mains'));
});

test('everything inside a case, on its floor: iron, valves on raised plates, boards and wires', () => {
  for (const id of all) for (const split of [false, true]) {
    const r = open(id); r.game = r.game || {}; r.game.bench = { inside: true, split }; const m = Ph.build(r, cat); assert.deepEqual(Ph.clashes(m), [], id); assert.equal(m.short, 0, id); assert.ok(m.parts.every(c => c.side === 'under'), `${id}: something stands on the outside`);
    m.parts.filter(c => c.type === 'valve').forEach(c => { assert.ok(c.base >= 20, `${id}: no room under the socket of ${c.id}`); c.ends.forEach(e => { if (!e.tip) assert.ok(e.z > 0 && e.z < c.base, `${id}: ${e.id} at ${e.z} mm, its plate at ${c.base}`); }); });
    const run = G.run(r, env, cat, level(r)); if (run.blocked) continue; assert.deepEqual(Ph.currents(m, r, run, cat).over, {}, id); assert.deepEqual(Ph.tight(m, Ph.volts(m, r, run, cat)), [], id);
  }
});

test('the Plinth 45\'s look is the saved amplifier\'s construction: its own design wears it, and any build can', () => {
  assert.deepEqual(Ph.lookOf(open('plinth-45')), { frame: 'plinth', deck: 'stone', wide: true }); assert.equal(Ph.lookOf(open('jelabs-300b-se')).frame, 'oak');
  // our first amplifier as data/model.json has it: two covers of 106 by 64 by 82 mm at the back, the 45s outside and the C3gs inside in one row, sunk 22 mm; a closed supply
  const m = Ph.build(open('plinth-45'), cat), top = m.parts.filter(c => c.side === 'top'), at = (t, s) => part(m, `stage${s}/valve:${t}`), cov = top.filter(c => c.body.cover); assert.equal(top.length, 6, 'four valves and two covers on the stone'); assert.ok(top.every(c => !c.box), 'nothing on the supply');
  assert.deepEqual(cov.map(c => c.body.cover.map(Math.round)), [[106, 64, 82], [106, 64, 82]]); assert.ok(cov.every(c => c.y - c.body.cover[1] / 2 > at('L', 1).y + 28), 'the covers stand behind the valves'); assert.equal(new Set(['L', 'R'].flatMap(c => [at(c, 0).y, at(c, 1).y])).size, 1, 'one row');
  const x = [at('L', 1).x, at('L', 0).x, at('R', 0).x, at('R', 1).x]; assert.ok(x.every((v, i) => !i || v > x[i - 1]) && Math.abs((x[1] - x[0]) - (x[2] - x[1])) < 1.5, `evenly spaced: ${x}`); assert.ok(at('L', 1).body.sunk === 22 && !at('L', 0).body.sunk); assert.deepEqual(m.jacks, ['32 Ω', '300 Ω']);
  const pot = m.parts.find(c => c.type === 'pot'); assert.equal(pot.wall, 'deck'); assert.ok(pot.x === 0 && pot.y > m.well.y0 && pot.y < m.well.y1, 'the volume control is in the well'); assert.ok(m.boxes[0].w * m.boxes[0].d <= 74000 && m.boxes[0].w / m.boxes[0].d < 1.7, `no bigger than it must be: ${m.boxes[0].w} by ${m.boxes[0].d}`);
  for (const id of all) for (const split of [false, true]) {
    const rec = open(id), B = rec.game.bench = Object.assign({}, rec.game.bench, { look: { frame: 'plinth', deck: 'stone', wide: true } }); if (split) B.split = true; else delete B.split; const m = Ph.build(rec, cat), tag = `${id}, ${split ? 'two boxes' : 'one'}`, M = m.meters || [], last = rec.stages.length - 1;
    assert.equal(m.short, 0, `${tag}: no room`); assert.deepEqual(Ph.clashes(m), [], `${tag}: in each other's place`); const nets = new Set(m.parts.flatMap(c => c.ends.map(e => e.net).filter(Boolean))); for (const n of nets) if (!m.split) assert.equal(pieces(m, n), 1, `${tag}: net ${n}`);
    m.parts.forEach(c => { if (c.side === 'top' && c.body.shape === 'iron') assert.ok(c.body.cover && c.body.cover[2] >= c.body.h + 5.9, `${tag}: ${c.id} has no cover over it`); if (c.side === 'under' && !c.wall) assert.ok(c.body.h + (c.base || 0) <= 69, `${tag}: ${c.id} hangs out of the bottom`); });
    const out = m.parts.filter(c => c.type === 'valve' && !c.rect && !c.box && c.side === 'top' && c.terms.some(t => t.is && t.is.i === last && t.is.e === 'P')); assert.equal(M.length, out.length, `${tag}: ${M.length} meters for ${out.length} output valves`);
    M.forEach((q, i) => { assert.ok(Math.abs(q.x) <= m.chassis.w / 2 - 33 + 0.1, `${tag}: a meter hangs over the edge`); if (i) assert.ok(q.x - M[i - 1].x > 45.9, `${tag}: two meters ${q.x - M[i - 1].x} mm apart`); });
    if (split) continue; const L = G.run(rec, env, cat, level(rec)); if (L.error || !M.length) continue; const mA = Ph.draws(m, L), ia = 1000 * L.e.chain.stages[last].ia; near1(M.reduce((a, q) => a + mA[q.id], 0), ia * m.channels.length, `${id}: the meters together`);
  }
  const rec = open('plinth-45'); rec.game.bench = { look: { wide: false } }; const plain = Ph.build(rec, cat); assert.equal(plain.meters, undefined); assert.equal(plain.parts.find(c => c.type === 'pot').wall, 'front', 'without a well the knob is on the front'); rec.game.bench = { inside: true }; assert.equal(Ph.build(rec, cat).meters, undefined, 'none in a case');
  function near1(a, b, what) { assert.ok(Math.abs(a - b) <= 1e-6 * b, `${what}: ${a} mA against ${b}`); }
});

test('a valve in a bridge has silicon under it', () => {
  // six of the library's supplies are hybrid bridges: without the lower two diodes the winding has no way back from ground
  const m = Ph.build(open('mayer-6cb5a-rc'), cat), low = m.parts.filter(c => c.type === 'diode' && c.kind === 'bplus'); assert.equal(low.length, 2);
  low.forEach((c, i) => assert.deepEqual(c.ends.map(e => e.net), ['0', 'w' + (i + 1)])); assert.equal(Ph.build(open('jelabs-45-se'), cat).parts.filter(c => c.type === 'diode' && c.kind === 'bplus').length, 0, 'a centre tap needs none');
});

test('what a probe shows on each wire is what the bench worked out', () => {
  const B = app('bench.js'), near = (a, b, t, w) => assert.ok(Math.abs(a / b - 1) < t, `${w}: ${a}, not ${b}`);
  for (const id of all) {
    const r = open(id), run = G.run(r, env, cat, level(r)), m = Ph.build(r, cat), tr = B.trace(run.e.chain, run.e.dl.vinPk, 48), on = n => Ph.wave(m, n, r, run, tr, cat), nets = [...new Set(m.parts.flatMap(c => c.ends.map(e => e.net)).filter(Boolean))];
    nets.forEach(n => { assert.ok(Ph.ROLES.some(x => x[1].test(n)), `${id}: nothing says what ${n} is`); const w = on(n); if (w) { assert.ok(w.pp > 0 && isFinite(w.pp) && Math.abs(w.y.reduce((a, b) => a + b, 0) / w.y.length) < w.pp * 1e-6, `${id}: ${n}`); if (['gnd', 'mains', 'bias'].includes(Ph.roleOf(n))) assert.fail(`${id}: a wave on ${n}`); } });
    // the output carries the level that is played, unless the amplifier clips before it
    const out = nets.find(n => Ph.roleOf(n) === 'out'), ohms = run.e.chain.load.ohms; if (out && !run.e.dl.clipped) near(on(out).pp / (2 * Math.SQRT2), r.type === 'power' ? Math.sqrt(1 * ohms) : level(r).value, 0.03, `${id}: the output`);
    // from a plate through a capacitor to the next grid: the same wave on both, and upside down against the input after one stage
    const p0 = nets.find(n => /^p0/.test(n)), g0 = nets.find(n => /^g0/.test(n)); if (p0 && g0 && on(p0)) { const a = on(g0).y, b = on(p0).y, dot = a.reduce((s, x, i) => s + x * b[i], 0); assert.ok(dot < 0, `${id}: the first plate does not turn the wave over`); }
    // the filter's last capacitor has the ripple the supply is reported with
    const S = Bd.bplusOf(r, cat), T = S && run.e.tree.supplies[S.id], caps = m.parts.filter(c => c.kind === 'bplus' && c.type === 'capacitor'); if (T && T.sim && caps.length) { const w = on(caps[caps.length - 1].ends[0].net); assert.ok(w && w.kind === 'ripple' && w.hz === T.ripple_hz, `${id}: no ripple on the last capacitor`); near(w.pp, T.sim.nodes[T.sim.nodes.length - 1].pp, 0.02, `${id}: its ripple`); }
  }
  // the numbers of one, by hand: 1 W into 8 Ω is 8 V from top to bottom; the 45 swings 25 times that through 5 kΩ : 8 Ω, and its copper's share
  const r = open('jelabs-45-se'), run = G.run(r, env, cat, level(r)), m = Ph.build(r, cat), tr = B.trace(run.e.chain, run.e.dl.vinPk, 48), pp = n => Ph.wave(m, n, r, run, tr, cat).pp; near(pp('out:L'), 8, 0.02, 'out'); near(pp('p1:L'), 208, 0.02, 'the 45\'s plate'); near(pp('g1:L'), pp('p0:L'), 0.01, 'through the coupling capacitor'); near(pp('fa1:L'), 2.5 * 2 * Math.SQRT2, 1e-3, '2.5 V of filament'); assert.equal(Ph.wave(m, 'k1:L', r, run, tr, cat), null, 'a bypassed cathode stands still');
  near(Ph.volts(m, r, run, cat)['k1:L'], 54.5, 0.01, 'the cathode behind its hum pot');
});

test('it is quick enough to follow a finger', () => {
  all.forEach(id => Ph.build(open(id), cat)); const t = process.hrtime.bigint(); all.forEach(id => Ph.build(open(id), cat)); const ms = Number(process.hrtime.bigint() - t) / 1e6 / all.length;
  assert.ok(ms < 60, `${ms.toFixed(1)} ms for a build on average`);
});

test('every kind of net has its wire colour', () => {
  assert.equal(Ph.roleOf('0'), 'gnd'); assert.equal(Ph.roleOf('g1:L'), 'grid'); assert.equal(Ph.roleOf('p0:R'), 'plate'); assert.equal(Ph.roleOf('s.bplus'), 'hv'); assert.equal(Ph.roleOf('s0:L'), 'screen'); assert.equal(Ph.roleOf('fa1:L'), 'heat'); assert.equal(Ph.roleOf('mP'), 'mains');
  const view = fs.readFileSync(path.join(ROOT, 'app/views/bench3d.js'), 'utf8'); Ph.ROLES.forEach(r => assert.ok(new RegExp('\\b' + r[0] + ": '#").test(view), 'no colour for ' + r[0]));
});

test('every library design has its picture, taken from the build it is now (tools/shoot.js)', () => {
  const dir = path.join(ROOT, 'assets/amps'), index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  for (const id of all) { const f = path.join(dir, id + '.webp'); assert.ok(fs.existsSync(f), `${id}: no picture`); assert.ok(fs.statSync(f).size < 90000, `${id}: a picture of ${fs.statSync(f).size} bytes`); assert.equal(index[id], Ph.print(Ph.build(open(id), cat)), `${id}: its picture is out of date: node tools/shoot.js`); }
  assert.deepEqual(fs.readdirSync(dir).filter(f => /webp$/.test(f)).map(f => f.replace('.webp', '')).sort(), all.slice().sort(), 'pictures of designs that are no longer there');
});

test('E34: an input transformer on the bench: the source\'s ground stays apart, its can keeps away from the mains transformer', () => {
  for (const [id, use] of [['jelabs-45-se', 'input-transformer-volume'], ['jelabs-300b-se', 'input-transformer'], ['mayer-6cb5a-se', 'input-transformer']]) for (const split of [false, true]) {
    const rec = open(id); rec.input = { use, params: { ratio: 4, rp_ohm: 28 } }; rec.game.bench = { split }; const m = Ph.build(rec, cat), T = m.parts.filter(c => c.type === 'input-transformer'), jack = ch => m.parts.find(c => c.type === 'rca' && !c.out && c.ch === ch), net = (c, t) => c.ends.find(e => e.t === t).net;
    assert.equal(T.length, m.mono ? 1 : 2, id); assert.deepEqual(Ph.clashes(m), [], id);
    T.forEach(c => { assert.equal(c.side, 'under'); const j = jack(c.ch); assert.equal(net(c, 'P1'), j.ends[0].net); assert.equal(net(c, 'P2'), j.ends[1].net); assert.notEqual(net(c, 'P2'), '0', 'the jack\'s shell is not the chassis'); assert.equal(net(c, 'S0'), '0'); assert.notEqual(net(c, 'S1'), net(c, 'P1')); });
    const grid = m.parts.find(c => c.type === 'valve' && !c.rect && c.stage === 0), pot = m.parts.find(c => c.type === 'pot'); if (use === 'input-transformer') assert.ok(!pot && grid.ends.some(e => e.net === net(T[0], 'S1')), 'straight to the grid'); else assert.ok(pot.ends.some(e => e.net === net(T[0], 'S1')), 'to the volume control');
    const mains = m.parts.find(c => c.type === 'winding' && c.kind === 'bplus'); T.filter(c => mains && c.box === mains.box).forEach(c => { const p = Ph.room(c.body, c.r), q = Ph.room(mains.body, mains.r), dx = Math.max(0, Math.abs(c.x - mains.x) - (p[0] + q[0]) / 2), dy = Math.max(0, Math.abs(c.y - mains.y) - (p[1] + q[1]) / 2); assert.ok(Math.hypot(dx, dy) >= 30, `${id}: ${Math.hypot(dx, dy)} mm`); });
  }
});
