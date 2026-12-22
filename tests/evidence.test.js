/* How sure the figures are (the page #/evidence): the table of what designers measured holds the bench's figures of today, the
   misses with the hits; the ngspice table was made by the engine as it is now; and the two agree with what the page says of
   them. Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.resolve(__dirname, '..'), app = f => require(path.join(ROOT, 'app', f));
const Ds = app('designs.js'), M = app('modules.js'), W = app('work.js');
globalThis.window = globalThis; app('data.js');
const D = globalThis.SET_DATA, E = D.evidence, by = l => Object.fromEntries(l.map(x => [x.id, x]));
const env = { tubes: by(D.tubes), modules: by(D.modules), parts: by(D.parts) }, designs = by(D.designs); Ds.setModules(env.modules); M.setParts(env.parts);
const med = a => { a = a.slice().sort((x, y) => x - y); return a[a.length >> 1]; };

test('every measured figure stands beside what the bench says today', () => {
  assert.ok(E.claims.length >= 40, `${E.claims.length} readings`); const again = {};
  for (const c of E.claims) { const L = again[c.d] || (again[c.d] = Ds.checkClaims(designs[c.d], env.tubes)), x = L.find(q => q.claim.kind === c.kind && q.claim.value === c.said && Number(q.bench.toPrecision(3)) === c.bench); assert.ok(x, `${c.d}: ${c.kind} ${c.said} is not what the bench gives now`); assert.ok(c.kind === 'hum_mv' || /measur/i.test(c.text), `${c.d}: "${c.text}" is no reading`); }
  // no miss is left out: every claim a record calls measured, and the bench can work out, is in the table
  for (const d of D.designs) for (const q of Ds.checkClaims(d, env.tubes)) if (/measur/i.test(q.claim.text || '') && q.bench != null && ['power_w', 'thd_pct', 'h2_pct', 'zout_ohm', 'lf_hz', 'gain_db', 'hum_mv'].includes(q.claim.kind)) assert.ok(E.claims.some(c => c.d === d.id && c.kind === q.claim.kind && c.said === q.claim.value), `${d.id}: its measured ${q.claim.kind} is missing`);
});

test('the engine has not drifted from measured amplifiers: half of the readings lie as near as the page says or nearer', () => {
  const off = k => med(E.claims.filter(c => c.kind === k && !c.bound).map(c => k === 'gain_db' ? Math.abs(c.bench - c.said) : Math.abs(Math.log(c.bench / c.said))));
  assert.ok(off('power_w') < 0.2, `power ${off('power_w')}`); assert.ok(off('thd_pct') < 0.3, `distortion ${off('thd_pct')}`); assert.ok(off('zout_ohm') < 0.15, `output impedance ${off('zout_ohm')}`); assert.ok(off('gain_db') < 1.2, `gain ${off('gain_db')} dB`); assert.ok(off('lf_hz') < 0.25, `bass ${off('lf_hz')}`);
});

test('the ngspice table is of this engine: every design, and its bench column is what the bench gives now', () => {
  const have = by(E.ngspice.rows.map(r => ({ id: r[0] + r[1], r }))); let worst = 0;
  for (const d of D.designs) {
    const top = W.evaluate(d, env, { unit: 'V', value: 0.1 }).res.maxOut.vrms;
    for (const [tag, v] of [['low', Math.min(0.2, 0.1 * top)], ['80%', 0.8 * top], ['130%', 1.3 * top]]) { const q = have[d.id + tag]; assert.ok(q, `${d.id}: no row at ${tag}`); const now = 100 * W.evaluate(d, env, { unit: 'V', value: +v.toPrecision(6) }).dl.thd, e = Math.abs(now / q.r[2] - 1); worst = Math.max(worst, e); assert.ok(e < 0.01, `${d.id} at ${tag}: ${now} % now, ${q.r[2]} % in the table; run node tools/spice.js --evidence`); }
  }
  const all = E.ngspice.rows.map(r => Math.abs(r[2] / r[3] - 1)); assert.ok(med(all) < 0.002, `half of them within ${100 * med(all)} %`); assert.ok(all.filter(x => x < 0.05).length > 0.93 * all.length);
});
