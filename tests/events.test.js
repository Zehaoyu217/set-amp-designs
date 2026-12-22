/* The Workshop's events (GAME.md phase G3, section 13): each one comes from a computed quantity. A 220 Ω cathode
   resistor fails a 45; a 400 V capacitor fails at switch-on on Plinth 45's 424 V peak; one 45 stage cannot reach a
   watt from a 2 V DAC; Plinth 45 asked for a watt clips at its C3g; thin filter capacitors put hum in the listener's
   ears and Plinth 45 as built does not; a build that does not settle fails first. Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
const M = require(path.join(ROOT, 'app', 'modules.js'));
const W = require(path.join(ROOT, 'app', 'work.js'));
const C = require(path.join(ROOT, 'app', 'game', 'catalogue.js'));
const Bd = require(path.join(ROOT, 'app', 'game', 'board.js'));
const Ev = require(path.join(ROOT, 'app', 'game', 'events.js'));
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), modules = by(D.modules), parts = by(D.parts);
Ds.setModules(modules);
M.setParts(parts);
const env = { tubes, modules, parts };
const cat = C.build(D);
const brick = key => { const b = cat.byKey[key]; assert.ok(b, 'no brick ' + key); return JSON.parse(JSON.stringify(b)); };
const edit = (r, what) => { assert.ok(!r.error, what + ': ' + r.error); return r.rec; };
const LEVEL = { power: { value: 1, unit: 'W' }, headphone: { value: 0.2, unit: 'V' }, preamp: { value: 1, unit: 'V' } };

// a 45 speaker amp from an empty board, with the cathode resistor given
function the45(rk) {
  let rec = Bd.blank('speaker', cat);
  const put = (key, stud, b) => { rec = edit(Bd.put(rec, cat, key, stud, b), 'put ' + b.key + ' on ' + key); };
  const r = brick('resistor'); r.v.value = rk;
  const g = brick('resistor'); g.v.value = 1e5;
  put('stage0', 'valve', brick('valve:45')); put('bias0', 'cathode', r); put('bias0', 'cathode', brick('capacitor'));
  put('plate0', 'plate', brick('output-transformer')); put('fil0', 'board', brick('board:coleman-filament-regulator'));
  put('bplus', 'board', brick('lab-supply')); put('input', 'in', g);
  return rec;
}
function plinth() { const r = Bd.open(JSON.parse(JSON.stringify(D.designs.find(d => d.id === 'plinth-45'))), cat); return r.rec || r; }
// switch on as the Workshop does (operating points from the parts), at the type's level or the one given
function events(rec, level) {
  const sp = W.solvePoints(rec, env), stress = W.stress(rec, env, sp), lv = level || LEVEL[rec.type];
  const e = W.evaluate(sp.rec || rec, env, lv, { drawn: true }), g = rec.game || {};
  const ctx = { plots: Bd.project(rec, cat), tubes, level: lv, load: cat.loads[g.load], source: cat.sources[g.source] };
  return { list: Ev.from({ sp, stress, e }, ctx), e, ctx };
}
const ofType = (list, type) => list.filter(x => x.type === type);

test('a 220 Ω cathode resistor fails a 45: the valve, its resistor and its transformer say so', () => {
  const { list } = events(the45(220));
  const v = ofType(list, 'valve-fails');
  assert.equal(v.length, 1, JSON.stringify(list));
  assert.equal(v[0].tier, 'fail'); assert.equal(v[0].key, 'stage0');
  assert.match(v[0].words, /^The 45 failed: [\d.]+ W, past the 9\.9 W of its sheet's highest operating row \(the sheet states no maximum\)\.$/);
  assert.equal(list[0].type, 'valve-fails', 'the failure leads');
  assert.ok(ofType(list, 'part-hot').some(x => x.key === 'bias0'), 'the cathode resistor runs hot');
  assert.ok(ofType(list, 'over-current').some(x => x.key === 'plate0'), 'the output transformer carries too much');
});

test('the same 45 on 1.5 kΩ fails nothing, and a 2 V DAC cannot drive it to a watt', () => {
  const { list } = events(the45(1500));
  assert.deepEqual(list.filter(x => x.tier === 'fail'), []);
  const s = ofType(list, 'short-of-gain');
  assert.equal(s.length, 1, JSON.stringify(list));
  assert.equal(s[0].key, 'input');
  assert.match(s[0].words, /^Full volume: [\d.]+ mW of the 1 W asked\.$/);
});

test('a 400 V capacitor fails at switch-on: Plinth 45\'s B+ peaks at 424 V before the valves draw', () => {
  let rec = plinth();
  const bp = Bd.plotByKey(rec, cat, 'bplus'), c1 = bp.bricks.findIndex(b => b.type === 'capacitor' && b.stud === 'c1');
  assert.ok(c1 >= 0, 'Plinth 45 has a first capacitor');
  rec = edit(Bd.change(rec, cat, 'bplus', c1, { rating: 400 }), 'rate C1 400 V');
  const { list } = events(rec);
  const o = ofType(list, 'over-voltage');
  assert.equal(o.length, 1, JSON.stringify(list));
  assert.deepEqual([o[0].tier, o[0].key, o[0].when], ['fail', 'bplus', 'at switch-on']);
  assert.match(o[0].words, /^424 V at switch-on on a 400 V capacitor/);
  assert.equal(list[0], o[0], 'it leads the list');
});

test('Plinth 45 asked for a watt clips at the C3g, and its source cannot reach it at full volume', () => {
  const { list } = events(plinth(), { value: 1, unit: 'W' });
  const c = ofType(list, 'clipping');
  assert.equal(c.length, 1, JSON.stringify(list));
  assert.match(c[0].words, /^Clips at \d+ mW: the C3g's grid reaches 0 V first\.$/);
  assert.equal(c[0].key, 'stage0');
  assert.match(ofType(list, 'short-of-gain')[0].words, /^Full volume: \d+ mW of the 1 W asked\.$/);
});

test('hum is judged at the listener: Plinth 45 is under a quiet room, 1 µF filter capacitors are not', () => {
  const quiet = events(plinth());
  assert.ok(Ev.humSpl(quiet.e, quiet.ctx) < Ev.QUIET_DB_SPL, 'Plinth 45 hum at the ear: ' + Ev.humSpl(quiet.e, quiet.ctx));
  assert.deepEqual(ofType(quiet.list, 'hum-heard'), []);
  let rec = plinth();
  Bd.plotByKey(rec, cat, 'bplus').bricks.forEach((b, i) => { if (b.type === 'capacitor') rec = edit(Bd.change(rec, cat, 'bplus', i, { v: { value: 1 } }), 'thin C' + i); });
  const h = ofType(events(rec).list, 'hum-heard');
  assert.equal(h.length, 1);
  assert.match(h[0].words, /^Hum at your ears: \d+ dB SPL, above a quiet room\.$/);
  assert.equal(h[0].key, 'bplus');
});

test('hum that comes from AC on a filament says so, at the filament (E21)', () => {
  const o = Bd.open(D.designs.find(d => d.id === 'jelabs-300b-se'), cat), h = ofType(events(o).list, 'hum-heard');
  assert.equal(h.length, 1); assert.equal(h[0].ac, true); assert.equal(h[0].key, 'fil2');
  assert.match(h[0].words, /^Hum at your ears: 3\d dB SPL, above a quiet room\. Most of it is the AC on a filament\.$/);
  // DC on it, and what is left is the B+'s, too quiet to hear
  const dc = Bd.put(o, cat, 'fil2', 'board', cat.byKey['board:coleman-filament-regulator']).rec;
  assert.deepEqual(ofType(events(dc).list, 'hum-heard').filter(x => x.ac), []);
});

test('a build that does not settle fails before anything else', () => {
  const list = Ev.from({ sp: { converged: false, rows: [] }, stress: [{ key: 'stage0', q: 'plate', level: 'warn', when: 'in use', words: 'warm' }], e: null }, { plots: [] });
  assert.deepEqual(list.map(x => x.type), ['will-not-settle', 'plate-hot']);
  assert.equal(list[0].tier, 'fail');
});
