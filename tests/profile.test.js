/* An amplifier's profiles (SPEC E33, GAME.md section 28): its harmonics and who makes them, distortion against level, the noise
   with nothing playing against what was measured, and both ends of the band. Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
const B = require(path.join(ROOT, 'app', 'bench.js'));
const M = require(path.join(ROOT, 'app', 'modules.js'));
const C = require(path.join(ROOT, 'app', 'game', 'catalogue.js'));
const Bd = require(path.join(ROOT, 'app', 'game', 'board.js'));
const G = require(path.join(ROOT, 'app', 'game', 'goals.js'));
const Pf = require(path.join(ROOT, 'app', 'profile.js'));
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), designs = by(D.designs), modules = by(D.modules), parts = by(D.parts);
Ds.setModules(modules); M.setParts(parts);
const env = { tubes, modules, parts }, cat = C.build(D);
const run = id => { const L = G.run(Bd.open(designs[id], cat), env, cat); assert.ok(!L.error && !L.blocked, id); return L; };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-12), `${what}: ${a} against ${b}`);

test('E33: a valve\'s own noise meets the measured ones', () => {
  // read off the chart Wikimedia Commons keeps of the measurements in Blencowe, Designing High-Fidelity Valve Preamps (2016), p. 204:
  // anode mA, noise at the grid in µV over 20 Hz to 20 kHz. File:ECC83,_ECC88,_6J52P_noise_compared.svg, public domain
  const read = { '12ax7a': [150, [[0.3, 1.21], [0.5, 1], [1, 0.78], [2, 0.69], [3, 0.72]]], e88cc: [90, [[0.6, 0.92], [1, 0.73], [2, 0.6], [3, 0.575], [5, 0.61], [10, 0.745]]] }; let n = 0, s = 0;
  for (const id in read) for (const [ma, uv] of read[id][1]) {
    const t = tubes[id], p = t.model; let va = read[id][0], vg = null; while ((vg = B.gridFor(p, va, ma / 1000)) == null && va < 400) va += 10;
    const ch = { load: { ohms: 1e6 }, stages: [{ kind: 'triode', name: id, tube: p, va, ia: ma / 1000, vg, cathode: { kind: 'fixed' }, load: { kind: 'resistor', r: 100000 } }] }; B.prepare(ch);
    const row = B.hiss(ch).rows.find(x => x.who === 'valve'), g = Math.abs(B.stageGain(ch.stages[0])), r = row.out / g * 1e6 / uv; assert.ok(r > 0.75 && r < 1.35, `${id} at ${ma} mA: ${(row.out / g * 1e6).toFixed(2)} µV against ${uv}`); s += Math.log(r) ** 2; n++;
  }
  assert.ok(Math.sqrt(s / n) < 0.17, `rms ${Math.sqrt(s / n)}`);
});

test('the harmonics are the bench\'s, and valve by valve they add up with their signs', () => {
  for (const id of ['plinth-45', 'jelabs-300b-se', 'ciuffoli-300b-se', 'jelabs-2a3-se', 'bartola-26-gen1']) {
    const L = run(id), e = L.e, v = 0.1 * e.res.maxOut.vrms, d = Pf.distortion(e, v), s = Math.abs(d.stages.reduce((a, r) => a + r.sign * r.h2, 0));
    assert.deepEqual(d.harmonics.map(h => h.n), [2, 3, 4, 5, 6, 7, 8, 9].slice(0, d.harmonics.length)); near(d.harmonics[0].r, d.h2, 1e-9, `${id}: the first is the second harmonic`); near(d.vout, v, 1e-4, `${id}: at the level asked`);
    near(s, d.h2, 0.06, `${id}: the stages' second harmonics, signed, against the whole's`); assert.ok(d.cancels >= 0 && d.cancels <= 1);
  }
  const two = Pf.distortion(run('plinth-45').e, 0.2); assert.equal(two.stages.length, 2); assert.equal(two.stages[0].sign, -two.stages[1].sign, 'the C3g works against the 45'); assert.ok(two.cancels > 0);
});

test('against level: up with the level, and past the clip much more', () => {
  const e = run('jelabs-300b-se').e, A = Pf.against(e, 20), p = A.points; assert.equal(p.length, 20); near(A.top.vout, e.res.maxOut.vrms, 1e-12, 'the clip');
  assert.ok(p[0].thd < p[10].thd && p[10].thd < p[19].thd); assert.ok(p[19].clipped && !p[15].clipped); near(p[10].thd, Pf.distortion(e, p[10].asked).thd, 1e-3, 'one of them asked by itself');
});

test('the noise adds up, an ear weighs it, and the louder part is named first', () => {
  for (const id of ['jelabs-300b-se', 'plinth-45', 'bartola-26-gen1', 'mayer-6ah4-line']) {
    const L = run(id), N = Pf.noise(L.e, { tubes, drawn: !L.anchored }); near(N.total ** 2, N.hum ** 2 + N.hiss ** 2 + N.reg ** 2, 0.01, `${id}: hum, hiss and regulators`); assert.ok(N.a < N.total && N.a > 0, `${id}: weighed, ${N.a} of ${N.total}`);
    assert.ok(N.parts.length && N.parts.every((q, i) => !i || q.v <= N.parts[i - 1].v)); if (L.e.tree && L.e.tree.hum && !L.e.tree.hum.missing && L.e.tree.hum.bplus_rms > 0) { near(N.lines[0].v, L.e.tree.hum.bplus_rms, 1e-9, `${id}: the first line is the tree's own hum`); assert.equal(N.lines[1].f, 2 * N.lines[0].f); }
  }
  // IEC 61672-1: 0 dB at 1 kHz, -19.1 at 100 Hz, +1.0 at 4 kHz, -2.5 at 10 kHz
  for (const [f, db] of [[1000, 0], [100, -19.1], [4000, 1], [10000, -2.5]]) assert.ok(Math.abs(Pf.db(Pf.aWeight(f)) - db) < 0.1, `${f} Hz: ${Pf.db(Pf.aWeight(f))}`);
  near(Pf.spl(Math.sqrt(8), cat.loads['speaker-8'], 8), cat.loads['speaker-8'].sensitivity.db, 1e-9, 'a watt at a metre');
});

test('the band\'s two ends are the bench\'s own', () => {
  const e = run('jelabs-300b-se').e, R = Pf.response(e, 200), at = f => { let i = 0; while (R.points[i + 1].f < f) i++; const a = R.points[i], b = R.points[i + 1], u = Math.log(f / a.f) / Math.log(b.f / a.f); return a.db + u * (b.db - a.db); };
  assert.ok(Math.abs(at(1000)) < 0.02); if (R.lf > 5) assert.ok(Math.abs(at(R.lf) + 3) < 0.15, `${at(R.lf)} dB at ${R.lf} Hz`); if (R.hf && R.hf < 2e5) assert.ok(Math.abs(at(R.hf) + 3) < 0.15, `${at(R.hf)} dB at ${R.hf} Hz`);
});

test('the most it makes into other loads: at its own load the bench\'s own clip, and elsewhere what a build with that load gives', () => {
  const e = run('jelabs-300b-se').e, z = e.chain.load_ohm || e.dl.p && e.dl.voutRms ** 2 / e.dl.p || 8, own = Pf.into(e, z); near(own.vout, e.res.maxOut.vrms, 1e-3, 'its own clip'); near(own.watts, own.vout ** 2 / z, 1e-9, 'watts are volts squared over ohms');
  const L = Pf.loads(e, [z / 4, z / 2, z, 2 * z, 4 * z]); assert.deepEqual(L.map(p => p.z), [z / 4, z / 2, z, 2 * z, 4 * z]); assert.ok(L.every((p, i) => p.watts > 0 && (!i || p.vout > L[i - 1].vout)), 'more volts into more ohms'); assert.ok(L[4].watts < L[2].watts && L[0].watts < L[2].watts, 'and most power somewhere between');
  // a triode into its transformer: the power into 2z by hand, from the source's own volts and resistance. The clip at the grid is the same drive, so
  // the volts at the load rise by the divider alone, near enough
  const r = e.res.zout, want = L[2].vout * (2 * z / (2 * z + r)) / (z / (z + r)); near(L[3].vout, want, 0.08, 'twice the load, by the divider');
});

test('the sheet says what the bench says, and its narrower band lies inside the wider one', () => {
  for (const id of ['jelabs-300b-se', 'plinth-45', 'mayer-6ah4-line']) {
    const L = run(id), e = L.e, F = Pf.sheet(e, { tubes, drawn: !L.anchored }), r = e.res; near(F.vout, r.maxOut.vrms, 1e-12, id); near(F.gain, r.gainDb, 1e-12, id); near(F.zout, r.zout, 1e-12, id); assert.ok(F.sens * 10 ** (F.gain / 20) >= F.vout * 0.99, id); near(F.sens * 10 ** (F.gain / 20), F.vout, 0.2, `${id}: what goes in times the gain is what comes out, but for what the gain sags by at the clip`);
    if (F.lf && F.lf1) assert.ok(F.lf1 > F.lf, `${id}: 1 dB down at ${F.lf1} Hz, 3 dB at ${F.lf}`); if (F.hf && F.hf1) assert.ok(F.hf1 < F.hf); assert.ok(F.snr > 60, `${id}: ${F.snr} dB`);
  }
  // a single pole at 10 Hz is 1 dB down at 19.65 Hz and 3 dB down at 10.02
  const one = { points: Array.from({ length: 400 }, (_, i) => { const f = 2 * 1.03 ** i; return { f, db: -10 * Math.log10(1 + (10 / f) ** 2) }; }) }; near(Pf.edges(one, 1)[0], 19.65, 0.005, 'one pole, 1 dB'); near(Pf.edges(one, 3)[0], 10.02, 0.005, 'one pole, 3 dB'); assert.equal(Pf.edges(one, 1)[1], null);
});
