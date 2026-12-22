/* Engine and record tests. Run: node --test
   No dependencies: node:test and node:assert only. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const B = require(path.join(ROOT, 'app', 'bench.js'));
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
require(path.join(ROOT, 'app', 'modules.js'));   // a measured hum is set against the supply tree, which the modules solve
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const tubes = Object.fromEntries(D.tubes.map(t => [t.id, t]));
Ds.setModules(Object.fromEntries(D.modules.map(m => [m.id, m])));   // format 2 designs name their modules
const designs = Object.fromEntries(D.designs.map(d => [d.id, d]));

function near(actual, expected, rel, what) {
  const err = Math.abs(actual - expected) / Math.abs(expected);
  assert.ok(err <= rel, `${what}: ${actual} is ${(100 * err).toFixed(2)} % from ${expected} (allowed ${(100 * rel).toFixed(1)} %)`);
}

/* The Plinth 45 hand calculation (reference/generators/circuit_calc.py in the Plinth 45 material) assumes
   a 3/2-power law for the 45 (k = 0.34560738 mA/V^1.5, mu 3.5), fixed slopes for the C3g (mu 41, ra 2300),
   an interstage of 3.5 : 1 with 15 kOhm across its secondary and no copper, and an output transformer of
   12 : 1 with 250 Ohm and 0.9 Ohm of copper, into 38 Ohm. The bench, given the same assumptions, must give
   the same numbers. */
function handChain() {
  const ch = Ds.toChain(designs['plinth-45'], tubes, { tap: '32', loadOhms: 38 });
  const [c3g, t45] = ch.stages;
  c3g.fixed = { mu: 41, ra: 2300 };
  c3g.load = Object.assign({}, c3g.load, { ratio: 3.5, rp: 0, rs: 0, damping: 15000 });
  t45.tube = { law: 'power', k: 0.34560738e-3, mu: 3.5, n: 1.5 };
  t45.load = Object.assign({}, t45.load, { ratio: 12, rp: 250, rs: 0.9, lp: 64 });
  ch.load = { ohms: 38 };
  return ch;
}

test('the bench reproduces the Plinth 45 hand calculation under its own assumptions', () => {
  const ch = handChain();
  const r = B.evaluate(ch);
  const [s0, s1] = r.stages;
  near(s1.vg, -51.824, 0.0005, '45 bias, V');
  near(s1.ra, 1524.8, 0.001, '45 ra, ohm');
  near(s1.gm * 1000, 2.2954, 0.001, '45 gm, mA/V');
  near(Math.abs(s0.gain), 11.5695, 0.0005, 'C3g grid to 45 grid');
  // the hand calculation's 0.21513 leaves the secondary copper out of the reflected load; solved exactly it is 0.21636
  near(Math.abs(s1.gain), 0.21636, 0.001, '45 grid to the headphones');
  near(r.gain, 2.489, 0.01, 'overall gain');
  near(r.zout, 13.226, 0.002, 'output impedance at the 32 ohm tap, ohm');
  const opt = r.lowElements.filter(e => e.stage === 1 && e.kind === 'hp')[0];
  assert.ok(opt, 'the output transformer has a low-frequency corner');
  near(opt.fc, 3.33, 0.01, 'output transformer low corner, Hz');
});

test('Plinth 45 with the fitted data-sheet models: the C3g limits first, near 0.78 W', () => {
  const ch = Ds.toChain(designs['plinth-45'], tubes, {});
  const r = B.evaluate(ch);
  assert.equal(r.maxIn.limit.stage, 0, 'the C3g stage limits');
  assert.equal(r.maxIn.limit.why, 'grid', 'by its grid reaching 0 V');
  // the C3g on Telefunken's own curves (2026-12-22): at 200 V and 13 mA they want -3.34 V, with a mu of 40.4 and 3 kohm
  near(r.stages[0].vg, -3.34, 0.01, 'C3g bias against the chart, V'); near(r.stages[0].mu, 40.4, 0.01, 'its mu'); near(r.stages[0].ra, 3000, 0.05, 'its plate resistance, ohm');
  near(r.maxOut.p, 0.784, 0.03, 'power before clipping into 38 ohm, W');
  near(r.maxIn.vrms, 2.39, 0.03, 'input at the limit, V rms');
  near(r.stages[1].driveUse, 0.71, 0.05, 'share of the 45 bias used at that point');
  near(r.gainDb, 7.344, 0.01, 'gain, dB: ngspice, on the netlist the app writes');
  near(r.zout, 14.9, 0.03, 'output impedance, ohm');
  // the hand calculation multiplies the output transformer's corner by the cathode capacitor's, 7.34 Hz; the two work together
  // (E31), and ngspice has 5.42 on the netlist the app writes
  near(r.lf, 5.42, 0.01, 'low -3 dB, Hz');
  near(r.stages[0].supply, 212, 0.02, 'supply the C3g needs, V');
  near(r.stages[1].supply, 306, 0.02, 'supply the 45 needs, V');
  // H2 at 0.2 V: each stage alone, and the chain where the C3g's share cancels part of the 45's
  const dl = B.distortionAt(ch, 0.2);
  const alone = Object.fromEntries(dl.alone.map(a => [a.stage, a.h2]));
  // 0.0010 before #20; the 45 refitted with its average point moving under drive fits its sheet's distortion
  // against load better (0.12 to 0.035 points of H2) and gives 0.00117 here
  near(alone[1], 0.00117, 0.15, '45 alone, H2 fraction');
  near(alone[0], 0.00024, 0.25, 'C3g alone, H2 fraction');
  assert.ok(dl.h2 < alone[1], 'the chain has less H2 than the 45 alone');
});

test('3/2-law tube: bias, slopes and the 5 % cut-off', () => {
  const p = { law: 'power', k: 0.34560738e-3, mu: 3.5, n: 1.5 };
  const vg = B.gridFor(p, 250, 0.030);
  near(vg, -51.824, 0.0005, 'bias, V');
  near(B.plateCurrent(p, 250, vg), 0.030, 1e-6, 'current back from the bias, A');
  assert.equal(B.plateCurrent(p, 100, -40), 0, 'no current past cut-off');
});

test('every fitted tube stays within the error bands the site publishes', () => {
  const band = B.BANDS;
  for (const t of D.tubes) {
    const s = t.fit.summary;
    // a valve outside a band must say why, on its page (datasheet.fit_note), as an author claim that differs must
    const why = t.datasheet.fit_note;
    const cur = s.find(g => g.use === 'fit' && g.kind === 'current');
    assert.ok(cur && (cur.meanAbs <= band.current || why), `${t.id}: static current ${cur && cur.meanAbs} % on average, and no fit_note`);
    for (const g of s.filter(g => g.use === 'check' && g.kind === 'power')) assert.ok(g.meanAbs <= band.power || why, `${t.id}: held-out power ${g.meanAbs} %, and no fit_note`);
  }
  // the 300B's held-out H2 at every drive level. Before E9 only full drive was checked and quarter drive was 4.9 dB
  // off, because the bench held the valve's average point still under drive; with the point moving along the DC path
  // (#20) the model is within 0.6, 1.0 and 1.2 dB at full, half and quarter drive, so the band is 1.5 dB at every level
  const h2s = tubes['300b'].fit.summary.filter(g => g.use === 'check' && g.kind === 'h2');
  assert.deepEqual(h2s.map(g => g.drive), [1, 0.5, 0.25]);
  for (const h2 of h2s) assert.ok(h2.meanAbs <= 1.5, `300B held-out H2 ${h2.meanAbs} dB at drive ${h2.drive}`);
  const h2of45 = tubes['45'].fit.summary.find(g => g.use === 'check' && g.kind === 'h2');
  assert.ok(h2of45.meanAbs <= 10, `45 held-out H2 ${h2of45.meanAbs} %`);
});

test('every author number agrees with the bench, or the record says why not', () => {
  for (const d of D.designs) {
    const rows = Ds.checkClaims(d, tubes);
    assert.ok(rows.length > 0, `${d.id} has numbers to compare`);
    // the row the lists show, worked out by the build so that a page of fifty opens at once, is what the bench says today
    const r = B.evaluate(Ds.toChain(d, tubes));
    assert.deepEqual([d.row.agree, d.row.of], [rows.filter(c => c.verdict === 'agrees').length, rows.length], `${d.id}: agreement in its row`);
    for (const [k, v] of [['gain_db', r.gainDb], ['p_w', r.maxOut.p], ['v_rms', r.maxOut.vrms], ['zout', r.zout]]) near(d.row[k], v, 1e-8, `${d.id}: ${k} in its row`);
    for (const c of rows) {
      assert.ok(['agrees', 'differs', 'not modelled'].includes(c.verdict), `${d.id}: verdict ${c.verdict}`);
      if (c.verdict !== 'agrees') assert.ok(c.claim.bench_note, `${d.id}: "${c.claim.text}" ${c.verdict} without a bench_note`);
    }
  }
});

test('the recommender scores the present point the way it scores every candidate', () => {
  const ch = Ds.toChain(designs['plinth-45'], tubes, {});
  B.evaluate(ch);
  const s = ch.stages[1], t = tubes['45'];
  const o = { R: s.R, rk_ac: s.rk_ac || 0, refPower: 0.05, steps: 6, derate: 0.85 };
  const rec = B.recommend(t, t.model, o);
  assert.ok(rec.candidates.length > 10, 'the sweep finds candidates');
  for (const c of rec.candidates) {
    assert.ok(c.pa <= t.limits.pa_w * 0.85 + 1e-9, 'within the derated dissipation');
    assert.ok(c.va <= t.limits.va_v + 1e-9, 'within the plate-voltage rating');
  }
  const c = rec.candidates[Math.floor(rec.candidates.length / 2)];
  const again = B.candidateAt(t, t.model, c.va, c.ia, o);
  near(again.pMax, c.pMax, 1e-9, 'power before clipping');
  near(again.swing, Math.sqrt(2 * c.pMax * s.R), 1e-9, 'swing from power');
});

test('the generated app/data.js matches the records', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build.js'), '--check'], { cwd: ROOT, stdio: 'pipe' });
});

/* E1: the faster solver (Illinois root finding, trig tables) against the v1 engine it replaced, frozen in
   tests/reference/bench-bisection.js. Today's engine resolves the clipping swing to 24 halvings (about 3e-7),
   so it is matched to 1e-6; the same bisection run to 52 and 60 halvings is matched to 1e-7. */
const Ref = require(path.join(ROOT, 'tests', 'reference', 'bench-bisection.js'));

function sweepCase(designId, si, level) {
  const ch = Ds.toChain(designs[designId], tubes, {});
  B.evaluate(ch);
  const dl = B.distortionAt(ch, level), cs = ch.stages[si];
  const a = dl.alone.filter(x => x.stage === si)[0];
  const vplate = a.vinPk * cs.small.mu * cs.R / (cs.small.ra + cs.R + (cs.small.mu + 1) * (cs.rk_ac || 0));
  // dc: false: the load line through the zero-signal point, the v1 engine's own (the sweep's default moves the average
  // point along a fixed-bias stage's DC path, #20, which v1 never did); these tests compare the algorithms
  return { t: tubes[cs.tubeId], opts: { R: cs.R, rk_ac: cs.rk_ac || 0, refPower: vplate * vplate / (2 * cs.R), steps: 13, derate: 0.85, minBias: cs.small.mu > 20 ? 0.5 : 1, dc: false } };
}
const FIELDS = ['vg', 'ra', 'gm', 'mu', 'gain', 'pMax', 'swing', 'thdMax', 'h2Max', 'thdRef', 'h2Ref', 'vgSwing'];
function worstDiff(a, b) {
  assert.equal(a.candidates.length, b.candidates.length, 'same number of candidates');
  let worst = 0, where = '';
  a.candidates.forEach((c, i) => {
    const d = b.candidates[i];
    assert.equal(c.va, d.va); assert.equal(c.ia, d.ia);
    for (const k of FIELDS) {
      if (c[k] == null && d[k] == null) continue;
      const e = Math.abs(c[k] - d[k]) / Math.max(Math.abs(d[k]), 1e-30);
      if (e > worst) { worst = e; where = `${k} at ${c.va.toFixed(1)} V, ${(c.ia * 1e3).toFixed(2)} mA`; }
    }
  });
  return { worst, where };
}

test('E1: the faster sweep agrees with the v1 engine to 1e-6 and with a fine bisection to 1e-7', () => {
  const cases = [['plinth-45', 1, 0.2], ['plinth-45', 0, 0.2], ['bartola-300b-se', 2, Math.sqrt(8)]];
  for (const [id, si, level] of cases) {
    const { t, opts } = sweepCase(id, si, level);
    const fast = B.recommend(t, t.model, opts);
    Ref.setSteps({ clip: 24, power: 40 });
    const today = worstDiff(fast, Ref.recommend(t, t.model, opts));
    Ref.setSteps({ clip: 52, power: 60 });
    const fine = worstDiff(fast, Ref.recommend(t, t.model, opts));
    Ref.setSteps({});
    assert.ok(fast.candidates.length > 20, `${id} stage ${si}: the sweep finds candidates`);
    assert.ok(today.worst <= 1e-6, `${id} stage ${si}: ${today.worst.toExponential(2)} from the v1 engine (${today.where})`);
    assert.ok(fine.worst <= 1e-7, `${id} stage ${si}: ${fine.worst.toExponential(2)} from a fine bisection (${fine.where})`);
  }
});

test('E1: the sweep in slices gives the same candidates as one call', () => {
  const { t, opts } = sweepCase('plinth-45', 1, 0.2);
  const s = B.sweep(t, t.model, opts);
  let slices = 0;
  while (s.next()) slices++;
  assert.equal(slices + 1, s.total, 'a quarter of a plate voltage per slice');
  assert.equal(s.rowsDone(), s.rows);
  const one = B.recommend(t, t.model, opts), sliced = s.result();
  assert.deepEqual(sliced.candidates, one.candidates);
  assert.deepEqual(sliced.front.map(c => [c.va, c.ia]), one.front.map(c => [c.va, c.ia]));
});

test('E10: Bench.trace returns the nodes simulate returns, identically, for all three designs', () => {
  for (const d of D.designs) {
    const ch = Ds.toChain(d, tubes, {});
    const r = B.evaluate(ch);
    for (const vin of [0.3 * Math.SQRT2 * r.maxIn.vrms, Math.SQRT2 * r.maxIn.vrms]) {
      const sim = B.simulate(ch, vin, 64), tr = B.trace(ch, vin, 64);
      assert.deepEqual(tr.out, sim.out, `${d.id}: output`);
      sim.trace.forEach((s, i) => {
        assert.deepEqual(tr.trace[i].out, s.out, `${d.id} stage ${i}: out`);
        for (const k of ['gridMax', 'gridMin', 'iMin', 'iMax']) assert.equal(tr.trace[i][k], s[k], `${d.id} stage ${i}: ${k}`);
      });
      tr.trace.forEach((s, i) => {
        const c = ch.stages[i];
        assert.equal(s.vin.length, 64);
        if (c.kind !== 'triode') return;
        // plate current, grid and plate voltage sit on the stage's own load line, pivoting on the average point its DC
        // path moves to under this drive (#20); the cycle's average current is that point's
        const o = s.shift;
        assert.ok(o && Math.abs(s.ia.reduce((a, x) => a + x, 0) / s.ia.length - o.ia) < 1e-8 * o.ia, `${d.id} stage ${i}: the cycle averages the pivot's current`);
        // two valves in series (E24) have no load line: both sit on their own curves, and what one passes and the other does
        // not is what the output takes
        if (c.pair) {
          s.ia.forEach((ia, k) => {
            assert.ok(Math.abs(B.plateCurrent(c.tube, s.va[k], s.vgk[k]) - ia) < 1e-9 && Math.abs(B.plateCurrent(c.pair.b, s.va2[k], s.vg2[k]) - s.i2[k]) < 1e-9, `${d.id}: both valves on their curves`);
            assert.ok(Math.abs(s.i2[k] - ia - s.out[k] / c.step / c.rNext) < 1e-9, `${d.id}: the currents at the output`);   // step: through a parafeed transformer (E25)
          });
          return;
        }
        s.ia.forEach((ia, k) => {
          // a load that hangs from a tap (E19) carries the tap's signal at its far end
          assert.ok(Math.abs(s.va[k] - (o.va + (s.top ? s.top[k] : 0) - (ia - o.ia) * (c.R + (c.rk_ac || 0) * (c.rkScale || 1)))) < 1e-9 * Math.max(1, c.R * 1e-6), 'plate voltage on the load line');
          assert.ok(Math.abs(B.plateCurrent(c.tube, s.va[k], s.vgk[k]) - ia) < 1e-9 * Math.max(ia, 1e-6) + 1e-12 + 1e-14 * o.ia * c.R / c.small.ra, 'current from the model at that point');   // the last term: into an open grid the solver's own tolerance on the current is a real voltage
        });
      });
    }
  }
});

test('E10: by-stage second harmonics carry signs that explain cancellation in Plinth 45', () => {
  const ch = Ds.toChain(designs['plinth-45'], tubes, {});
  B.evaluate(ch);
  const dl = B.distortionAt(ch, 0.2);
  const [c3g, t45] = dl.alone;
  assert.equal(c3g.h2SignAtOutput, -t45.h2SignAtOutput, 'the C3g\'s H2 arrives in anti-phase with the 45\'s');
  assert.equal(dl.h2Sign, t45.h2SignAtOutput, 'the chain keeps the sign of the larger one, the 45\'s');
});

/* E17: n identical units in parallel (a twin's two sections, or separate valves), plates, grids and cathodes joined. At
   the same voltages they pass n times one unit's current: µ the same, ra 1/n, gm n times; past 0 V their grids draw n
   times one grid's current; their ratings are all n together. */
test('E17: units in parallel pass n times the current, with µ the same, ra 1/n and n times the grid current', () => {
  const t = tubes['3b7'], p = t.model, p2 = B.parallelModel(p, 2);
  for (const [va, vg] of [[90, 0], [135, -2], [202, -3.97]]) {
    near(B.plateCurrent(p2, va, vg), 2 * B.plateCurrent(p, va, vg), 1e-12, `two sections at ${va} V, ${vg} V`);
    const s1 = B.slopes(p, va, vg), s2 = B.slopes(p2, va, vg);
    near(s2.mu, s1.mu, 1e-6, 'µ'); near(s2.ra, s1.ra / 2, 1e-6, 'ra'); near(s2.gm, 2 * s1.gm, 1e-6, 'gm');
  }
  near(B.gridFor(p2, 202, 0.020), B.gridFor(p, 202, 0.010), 1e-6, 'the bias for twice the current is one unit\'s for its share');
  // a pentode: plate and screen both n times
  const q = D.tubes.find(x => x.model && x.model.law === 'pentode').model, q3 = B.parallelModel(q, 3);
  near(B.plateCurrent(q3, 250, -2), 3 * B.plateCurrent(q, 250, -2), 1e-12, 'three pentodes\' plates');
  near(B.screenCurrent(q3, -2), 3 * B.screenCurrent(q, -2), 1e-12, 'three pentodes\' screens');
  // past 0 V, from an ideal source with nothing in the cathode: exactly n times one grid's current
  const g1 = B.gridDrive(p, { va: 202, vg: -2.93, ia: 0.010 }, 1e6, 0, 4, 0, 0), g2 = B.gridDrive(p2, { va: 202, vg: -2.93, ia: 0.020 }, 1e6, 0, 4, 0, 0);
  assert.ok(g1.ig > 0, 'the grid conducts');
  near(g2.ig, 2 * g1.ig, 1e-9, 'two grids');
  // the ratings of both together, the voltages the same, the largest grid resistor halved; one envelope for a twin's two
  const t2 = B.parallelTube(t, 2), t45 = B.parallelTube(tubes['45'], 2);
  assert.equal(t2.limits.va_v, t.limits.va_v);
  near(t2.limits.pa_w, 2 * t.limits.pa_w, 1e-12, 'dissipation'); near(t2.limits.ia_mA, 2 * t.limits.ia_mA, 1e-12, 'current');
  near(t2.capacitance_pF.grid_plate, 2 * t.capacitance_pF.grid_plate, 1e-12, 'grid to plate');
  if (tubes['45'].limits.rg_fixed_ohm) near(t45.limits.rg_fixed_ohm, tubes['45'].limits.rg_fixed_ohm / 2, 1e-12, 'grid resistor');
  assert.equal(B.envelopes(t, 2), 1, 'a twin\'s two sections are one valve');
  assert.equal(B.envelopes(tubes['45'], 2), 2, 'two 45s are two valves');
  assert.equal(B.parallelTube(t, 1), t, 'one unit is the record itself');
  // the 3B7 line stage: both sections at 10 mA each, each within its 2.7 W, through the chain
  const ch = Ds.toChain(designs['bartola-3b7'], tubes), r = B.evaluate(ch), x = r.stages[0];
  assert.equal(ch.stages[0].units, 2);
  near(x.ia, 0.020, 1e-9, 'both sections');
  near(x.paLimit, 2 * t.limits.pa_w, 1e-12, 'the rating of both');
  assert.ok(x.pa / 2 < t.limits.pa_w, 'each section within its own rating');
  near(x.gm, 2 * B.slopes(p, x.va, x.vg).gm, 1e-6, 'twice one section\'s gm');
});
