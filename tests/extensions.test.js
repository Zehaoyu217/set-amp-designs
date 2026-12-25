// Engine extensions of Phase 6 (SPEC section 5), each against its known number.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const B = require(path.join(ROOT, 'app', 'bench.js'));
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), designs = by(D.designs);
Ds.setModules(by(D.modules));
const near = (a, b, rel, msg) => assert.ok(Math.abs(a / b - 1) <= rel, `${msg}: ${a} against ${b}`);
const TAU = 2 * Math.PI;

/* One valve by hand, its cathode on ground: from Rs through its stopper into Cgk, with Cgp from grid to plate and Cpk
   beside the plate's Rp = ra || R. The textbook's two poles and a zero, |H| over its value at the bottom. */
function oneValve(m, C, R, rs, f) {
  const [gk, gp, pk] = C.map(x => x * 1e-12), Rp = 1 / (1 / m.ra + 1 / R), w = TAU * f;
  const re = 1 - w * w * rs * Rp * (gk * gp + gk * pk + gp * pk), im = w * (rs * (gk + gp * (1 + m.gm * Rp)) + Rp * (gp + pk));
  return Math.hypot(1, w * gp / m.gm) / Math.hypot(re, im);
}
test('E4, E32: one valve\'s top by hand: the volume control and the stopper into its grid, Miller\'s share and the plate\'s own', () => {
  const seen = [];
  for (const [id, C] of [['ciuffoli-headphone-d3a', [7.3, 2.7, 3.1]], ['bartola-26-gen3', [2.8, 8.1, 2.5]], ['dhtrob-71a-headphone', null]]) {
    const ch = Ds.toChain(designs[id], tubes, {}), r = B.evaluate(ch), s = ch.stages[0]; if (ch.stages.length > 1) continue;
    const rs = ch.source.r + s.rgs, h0 = B.highGain(ch, 1e-3), c = s.cap;
    if (C) assert.deepEqual([c.cgk, c.cgp, c.cpk], C, id + ' capacitances');
    // the volume control at its half-voltage step: a quarter of its value
    assert.equal(ch.source.r, designs[id].input.params.r_ohm / 4);
    for (const f of [2e4, 1e5, 3e6]) { const h = B.highGain(ch, f); near(Math.hypot(h[0], h[1]) / Math.hypot(h0[0], h0[1]), oneValve(s.small, [c.cgk, c.cgp, c.cpk], s.R, rs, f), s.rk_ac ? 1e-3 : 1e-9, `${id} at ${f} Hz`); }   // the 26 has 10 Ω of filament bias in its cathode
    near(oneValve(s.small, [c.cgk, c.cgp, c.cpk], s.R, rs, r.hf), Math.SQRT1_2 * oneValve(s.small, [c.cgk, c.cgp, c.cpk], s.R, rs, 1000), 1e-3, id + ': the corner is where it is 3 dB down'); seen.push(id);
  }
  assert.ok(seen.length >= 2, seen.join());
  const r = B.evaluate(Ds.toChain(designs['plinth-45'], tubes, {})); assert.ok(r.highMissing.includes('transformer leakage inductance and winding capacitance'), 'says what it leaves out');
  // a grid leak alone: what drives the only grid is not known, and there is no corner to give
  const two = Ds.toChain(designs['bartola-01a-gen2'], tubes, {}); assert.equal(two.source, null); assert.equal(B.evaluate(two).hf, null);
});
test('E32: the whole chain\'s top: the bench\'s own gain at the bottom, and ngspice\'s corner on the netlists the app writes', () => {
  for (const d of D.designs) {   // every kind of stage in the library: with no capacitance left it is the mid-band gain (a board's own output resistance, which that leaves out, is under 0.3 %)
    const ch = Ds.toChain(d, tubes, {}), r = B.evaluate(ch); ch.source = null; const h = B.highGain(ch, 1e-6);
    near(Math.hypot(h[0], h[1]), r.gain, ch.stages.some(s => s.load && s.load.kind === 'mu-follower') ? 3e-3 : 3e-4, d.id + ' in the band');
  }
  // kHz, .ac (2026-12-22), the volume control at half voltage. The separate corners multiplied were up to 71 % too high
  const ng = { 'plinth-45': 362.60, 'kennedy-45': 140.83, 'jelabs-2a3-se': 62.044, 'jelabs-45-se': 35.412, 'jelabs-line': 39.458, 'jelabs-srpp-2a3': 28.394, 'jelabs-radiotron-2a3': 30.311, 'dhtrob-6n6p-parafeed': 199.08, 'dhtrob-magique': 636.45,
               'millett-300b-se': 131.64, 'millett-jonokuchi': 23.426, 'millett-r120-se': 219.61, 'one-electron-sea1': 44.109, 'mayer-octal-line': 140.76, 'tubelab-sse': 136.70, 'tubelab-se-2a3': 72.957, 'ciuffoli-845': 27.979, 'ciuffoli-headphone-d3a': 32.172, 'bartola-26-gen3': 78.611 };
  for (const id in ng) near(B.evaluate(Ds.toChain(designs[id], tubes, {})).hf / 1e3, ng[id], 0.002, id);
  near(B.evaluate(Ds.toChain(designs['jelabs-10-se'], tubes, {})).hf / 1e3, 69.897, 0.01, 'JE Labs\' 10');
});

test('E4: a pentode run as a triode has the capacitances its sheet gives for that, or none, and then the bench says so', () => {
  const gives = { d3a: ['grid_plate', 2.7, 'grid_cathode', 7.3, 'plate_cathode', 3.1], '6au6': ['grid_plate', 2.6, 'grid_filament', 3.2, 'plate_filament', 1.2], '6sj7': ['grid_plate', 2.8, 'grid_filament', 3.4, 'plate_filament', 11], '6cg7': ['grid_plate', 4, 'grid_cathode', 2.3, 'plate_cathode', 2.2] };
  Object.entries(gives).forEach(([id, c]) => { for (let i = 0; i < c.length; i += 2) assert.equal(tubes[id].capacitance_pF[c[i]], c[i + 1], id + ' ' + c[i]); });
  // the 0.4 pF of a 6AQ5's plate is what its screen leaves; on the plate that screen adds what the sheet does not split out
  D.tubes.filter(t => t.model.law !== 'pentode').forEach(t => { const g = (t.capacitance_pF || {}).grid_plate; assert.ok(g == null || g >= 1, `${t.id}: ${g} pF grid to plate on a triode`); });
  ['6aq5a', '6l6gc', 'e180f', '26a7'].forEach(id => assert.ok(tubes[id].capacitance_pF.grid_plate === null && /does not split out/.test(tubes[id].capacitance_pF.note), id));
  const d = JSON.parse(JSON.stringify(designs['ciuffoli-headphone-d3a'])), with_ = B.evaluate(Ds.toChain(d, tubes, {})); d.stages[0].tube = 'e180f'; const none = B.evaluate(Ds.toChain(d, tubes, {}));
  assert.ok(with_.hf > 3e4 && none.hf === null && none.highMissing.includes("the E180F's own capacitances"), JSON.stringify(none.highMissing));
  // the library's own case: the EL34 of the Simple SE is named, and the 12AT7 before it is worked out
  const sse = B.evaluate(Ds.toChain(designs['tubelab-sse'], tubes, {})); assert.deepEqual(sse.highMissing.filter(x => /own capacitances/.test(x)), ["the EL34's own capacitances"]);
});

test('E14: a valve is held to its sheet\'s continuous cathode current, and as a triode a pentode to its screen\'s voltage, which warns', () => {
  // the sheets give a peak beside the average: 105, 150 and 175 mA here, which no limit may be
  assert.deepEqual(['6s4a', '6dn7', '6em7', '6em7-2', '6922', 'e88cc', '6ah4gt'].map(id => tubes[id].limits.ia_mA), [30, 50, 50, 50, 20, 20, 60]);
  const rec = (tube, va, ia, rk) => ({ format: 2, id: 't', name: 't', type: 'preamp', channels: 1, load: { ohms: 1e5 }, supplies: [{ id: 'ht', rail: 'HT', v: va }], stages: [{ label: 'A', tube, va_v: va, ia_mA: ia, feed: 'ht', bias: { use: 'cathode-rc', params: { r_ohm: rk, c_uF: 100 } }, load: { use: 'choke-load', params: { l_h: 20, dcr_ohm: 0 } } }] });
  const env = { modules: by(D.modules), tubes, parts: by(D.parts) }, rows = r => W.stress(r, env, W.solvePoints(r, env)).filter(x => x.key === 'stage0');
  const hot = rows(rec('6s4a', 160, 40, 20)), cur = hot.find(x => x.q === 'current');
  assert.ok(cur.value > 32 && cur.level === 'warn' && /^The 6S4-A carries \d+ mA, over the 30 mA its sheet allows\.$/.test(cur.words), JSON.stringify(cur));
  const d3 = rows(rec('d3a', 200, 18, 110)), scr = d3.find(x => x.role === "valve's screen");
  assert.ok(scr.level === 'warn' && scr.rating === 180 && /^As a triode the D3a's screen sits at/.test(scr.words) && d3.find(x => x.role === 'valve' && x.q === 'volts').level === 'ok', JSON.stringify(scr));
  assert.equal(rows(rec('d3a', 160, 18, 110)).find(x => x.role === "valve's screen").level, 'ok');
  // nothing is recommended past either
  const seen = [], sw = B.sweep(tubes.d3a, tubes.d3a.model, { rl: 10000 }); while (sw.next()) { /* one plate voltage a call */ } sw.candidates.forEach(c => seen.push(c.va)); assert.ok(seen.length > 20 && Math.max(...seen) <= 180 + 1e-9, `${seen.length} points, up to ${Math.max(...seen)} V`);
});

// one 6SN7 stage built from a format 2 record, for the plate-load tests
function oneStage(load, loadOhms) {
  const rec = { format: 2, id: 'e5', name: 'E5', type: 'preamp', load: { ohms: loadOhms || 1e12 },
    stages: [{ label: 'Stage', tube: '6sn7gta', va_v: 200, ia_mA: 8, bias: { use: 'cathode-rc', params: { r_ohm: 1000, c_uF: 1000 } }, load }] };
  const ch = Ds.toChain(rec, tubes, {}); B.prepare(ch); return ch;
}
const par = (a, b) => a * b / (a + b);

test('E5: a current source: the gain tends to mu, and its capacitance gives a corner at 1/(2 pi R C)', () => {
  const ch = oneStage({ use: 'ccs-load', params: { r_dyn_ohm: 1e10, c_pF: 20 } });
  const s = ch.stages[0], r = B.evaluate(ch);
  near(Math.abs(r.stages[0].gain), s.small.mu, 1e-3, 'gain against mu');
  // beside the valve's own at the plate, its grid held by a source of no resistance
  const R = par(par(s.small.ra, 1e10), 1e12); near(r.hf, 1 / (TAU * R * (20 + 4 + 0.7) * 1e-12), 1e-3, 'corner');
  // a current source with no capacitance given: named, not modelled
  const r0 = B.evaluate(oneStage({ use: 'ccs-load', params: { r_dyn_ohm: 1e6 } }));
  assert.equal(r0.hf, null); assert.ok(r0.highMissing.includes("the active load's capacitance"));
});

test('E5: a choke: its inductance against the plate and what follows gives the low corner (ra || R) / (2 pi L)', () => {
  const at = dcr => { const ch = oneStage({ use: 'choke-load', params: { l_h: 100, dcr_ohm: dcr } }, 100000), r = B.evaluate(ch); return { s: ch.stages[0], r, e: r.lowElements.find(x => x.what === 'choke inductance') }; };
  const { s, r, e } = at(1);
  near(e.fc, par(s.small.ra, 100000) / (TAU * 100), 1e-9, 'corner');
  assert.ok(r.lf < e.fc && r.lf > 0.96 * e.fc, `the 1000 µF at the cathode lets go late against a falling load, and takes the corner down a little: ${r.lf} under ${e.fc}`);
  // the whole stage by hand, with 1 Ω and with a kilohm of copper in the choke (E31): |Z / (ra + Z + (µ + 1) Zk)| at 1 / √2 of
  // its middle, Z the choke and its copper beside the 100 kΩ, Zk the cathode's 1 kΩ beside its 1000 µF
  for (const dcr of [1, 1000]) {
    const k = at(dcr), m = k.s.small, h = f => {
      const y = TAU * f * 100, d = (dcr + 100000) ** 2 + y * y, re = 100000 * (dcr * (dcr + 100000) + y * y) / d, im = 100000 * 100000 * y / d, q = TAU * f * 1000 * 1000e-6, z = 1000 / (1 + q * q);
      return Math.hypot(re, im) / Math.hypot(re + m.ra + (m.mu + 1) * z, im - (m.mu + 1) * z * q);
    };
    near(h(k.r.lf) / (100000 / (100000 + m.ra)), Math.SQRT1_2, 1e-4, `${dcr} Ω of copper`);
  }
});

// ------------------------------------------------------------------ E9: the 300B at part drive
test('E9: rows below full drive follow Western Electric\'s own rule, row by row', () => {
  const ds = {
    large: [
      { va: 200, vg: -42, ia_mA: 30, rl: 2000, p_w: 3.0, h2_db: 20, h3_db: 31, use: 'fit' },
      { va: 250, vg: -55, ia_mA: 30, rl: 2000, p_w: 4.9, h2_db: 18, h3_db: 27, use: 'check' },
      { va: 250, vg: -55, ia_mA: 30, rl: 2000, at_p_w: 2, h2_pct: 3, use: 'check' }
    ],
    part_drive: { levels: [0.5, 0.25], weight: 0.5 }
  };
  const rows = B.largeRows(ds);
  // each full-drive row, then its two derived rows; a row rated at a stated power is kept as it is
  assert.equal(rows.length, 7);
  assert.deepEqual(rows.map(r => r.drive), [1, 0.5, 0.25, 1, 0.5, 0.25, undefined]);
  // P = Pm (Eg/Egm)², F2 = F2m + 20 log10(Egm/Eg), F3 = F3m + 40 log10(Egm/Eg)
  const [full, half, quarter] = rows;
  assert.ok(Math.abs(half.p_w - 0.75) < 1e-12 && Math.abs(quarter.p_w - 0.1875) < 1e-12);
  assert.ok(Math.abs(half.h2_db - (20 + 20 * Math.log10(2))) < 1e-12 && Math.abs(quarter.h2_db - (20 + 20 * Math.log10(4))) < 1e-12);
  assert.ok(Math.abs(half.h3_db - (31 + 40 * Math.log10(2))) < 1e-12 && Math.abs(quarter.h3_db - (31 + 40 * Math.log10(4))) < 1e-12);
  assert.ok(!full.derived && half.derived && quarter.derived && half.weight === 0.5);
  assert.deepEqual(rows.slice(3, 6).map(r => r.use), ['check', 'check', 'check']);
  assert.equal(rows[6], ds.large[2]);
  // without a rule the sheet's rows come back untouched
  assert.equal(B.largeRows({ large: ds.large }), ds.large);
});

test('E9: a row at part drive swings that part of the grid bias', () => {
  const p = tubes['300b'].model, L = { va: 300, vg: -61, ia_mA: 60, rl: 3400 };
  const full = B.largeDrive(p, L, 64), half = B.largeDrive(p, Object.assign({ drive: 0.5 }, L), 64);
  assert.equal(full.vpk, 61);
  assert.equal(half.vpk, 30.5);
  assert.ok(half.p < full.p / 3 && half.h2 < full.h2);
});

test('E9: the 300B reports held-out error at full, half and quarter drive, and meets part drive on its own', () => {
  const t = tubes['300b'], s = t.fit.summary;
  for (const kind of ['power', 'h2', 'h3']) {
    assert.deepEqual(s.filter(g => g.use === 'check' && g.kind === kind).map(g => [g.drive, g.n]), [[1, 18], [0.5, 18], [0.25, 18]], kind);
  }
  const q = s.find(g => g.use === 'check' && g.kind === 'h2' && g.drive === 0.25);
  assert.ok(q.meanAbs <= 1.5, `quarter-drive H2 ${q.meanAbs} dB`);
  // refit without the derived rows counting (weight 0, as before E9). The v1 bench was 4.9 dB optimistic here and
  // needed the rows weighted in; with the valve's average point moving under drive (#20), the model meets Western
  // Electric's rule at quarter drive on its own, and weighting the rows in moves it by a fraction of a dB
  const t0 = JSON.parse(JSON.stringify(t));
  t0.datasheet.part_drive = Object.assign({}, t0.datasheet.part_drive, { weight: 0 });
  const f0 = B.fitTube(t0, { rounds: 3, iters: 1500, samples: 32 });
  const e0 = f0.rows.filter(r => r.use === 'check' && r.kind === 'h2' && r.at.drive === 0.25).map(r => r.err);
  const alone = e0.reduce((a, b) => a + Math.abs(b), 0) / e0.length;
  assert.equal(e0.length, 18);
  assert.ok(alone <= 1.5, `quarter-drive H2 without the rows weighted in: ${alone.toFixed(2)} dB`);
  assert.ok(Math.abs(alone - q.meanAbs) <= 0.5, `weighting moves quarter-drive H2 from ${alone.toFixed(2)} to ${q.meanAbs} dB`);
  // the note carries the numbers and the reason, not the old claim
  assert.ok(!/cannot match full drive and part drive/.test(t.model_note), 'the old claim is gone');
  assert.match(t.model_note, /1\.2 dB at quarter drive/);
  assert.match(t.model_note, /4\.9 dB less second harmonic at quarter drive because it held the valve's average point still/);
});

// ------------------------------------------------------------------ E8: a pentode driver (the EF86)
test('E8: Koren\'s pentode laws, and a stage that binds its screen voltage', () => {
  const p = { law: 'pentode', mu: 38, ex: 1.3, kg1: 2000, kp: 1e4, kvb: 15, kg2: 3000 };
  // a sharp cut-off: E1 is Vg2/mu + Vg1, the plate current 2 E1^ex / kg1 atan(Va/kvb), the screen's E1^ex / kg2
  const e1 = 140 / 38 - 2, ia = 2 * Math.pow(e1, 1.3) / 2000 * Math.atan(250 / 15);
  assert.ok(Math.abs(B.pentodePlate(p, 250, -2, 140) / ia - 1) < 1e-6);
  assert.ok(Math.abs(B.screenCurrent(p, -2, 140) / (Math.pow(e1, 1.3) / 3000) - 1) < 1e-6);
  // plateCurrent reads the bound screen voltage; the cathode carries both currents
  const q = Object.assign({ vg2: 140 }, p);
  assert.equal(B.plateCurrent(q, 250, -2), B.pentodePlate(p, 250, -2, 140));
  assert.ok(Math.abs(B.cathodeCurrent(q, 250, -2) - (B.pentodePlate(p, 250, -2, 140) + B.screenCurrent(p, -2, 140))) < 1e-15);
  // a triode has no screen current
  assert.equal(B.screenCurrent(tubes['6j5'].model, -8), 0);
});

test('E8: each Philips amplifier row solves to a consistent DC point', () => {
  const t = tubes.ef86, p = t.model;
  for (const r of t.datasheet.stages) {
    const dc = B.pentodeStageDC(p, r);
    assert.ok(Math.abs(dc.vg + dc.ik * r.rk) < 1e-6, `Vb ${r.vb}: grid against the cathode resistor`);
    assert.ok(Math.abs(dc.va - (r.vb - dc.ia * r.rl)) < 1e-6, `Vb ${r.vb}: plate against the plate resistor`);
    assert.ok(Math.abs(dc.vg2 - (r.vb - dc.ig2 * r.rg2)) < 1e-6, `Vb ${r.vb}: screen against the screen resistor`);
    assert.ok(dc.ia > 0 && dc.ig2 > 0 && dc.ig2 < dc.ia, `Vb ${r.vb}: the plate takes most of the current`);
  }
});

test('E8: the EF86 is fitted like the triodes, with held-out rows reported', () => {
  const t = tubes.ef86, s = t.fit.summary, held = k => s.find(g => g.use === 'check' && g.kind === k);
  assert.equal(t.model.law, 'pentode');
  assert.equal(t.model.vg2, 140);
  for (const k of ['cathode', 'gain', 'output']) assert.equal(held(k).n, 6, k);
  // the bands these numbers sit in (the build measured 9.4 %, 2.4 % and 6.3 %); the two 100 V rows, whose plates sit
  // below 10 V in Koren's soft knee, carry most of the cathode-current error
  assert.ok(held('cathode').meanAbs <= 12, `held-out cathode current ${held('cathode').meanAbs} %`);
  assert.ok(held('gain').meanAbs <= 5, `held-out gain ${held('gain').meanAbs} %`);
  assert.ok(held('output').meanAbs <= 10, `held-out output ${held('output').meanAbs} %`);
  const at100 = t.fit.rows.filter(r => r.kind === 'cathode' && r.at.vb === 100).map(r => r.err);
  assert.ok(at100.every(e => e < -0.3), 'the model\'s cathode current is low at 100 V, as its note says');
  assert.match(t.model_note, /100 V/);
});

test('E8: an EF86 stage in a chain: the screen current in its cathode, gain gm x (ra || R)', () => {
  const d = {
    id: 'ef86-test', name: 'test', type: 'preamp', load: { ohms: 100000 },
    stages: [{ label: 'Driver', tube: 'ef86', va_v: 100, ia_mA: 1.5, vg2_v: 120, cathode: { kind: 'unbypassed' },
      load: { kind: 'resistor', r_ohm: 100000 }, couple: { c_uF: 1, rg_ohm: 470000 } }]
  };
  const ch = Ds.toChain(d, tubes, {}); B.prepare(ch);
  const s = ch.stages[0];
  assert.equal(s.tube.vg2, 120);
  assert.ok(s.ig2 > 0 && Math.abs(s.ik - (s.ia + s.ig2)) < 1e-15);
  // the resistor that sets this bias carries both currents
  assert.ok(Math.abs(s.rk_ac - Math.abs(s.vg) / s.ik) < 1e-9);
  // with the cathode bypassed the gain is gm (ra || R); unbypassed, the screen's signal current adds feedback
  const gm = s.small.gm, ra = s.small.ra, R = s.R, rk = s.rk_ac * s.rkScale;
  assert.ok(s.rkScale > 1);
  const expect = gm * ra * R / (ra + R) / (1 + gm * rk * (1 + 1 / s.small.mu) * ra / (ra + R));
  const g = Math.abs(B.stageGain(s)), plain = s.small.mu * R / (ra + (s.small.mu + 1) * rk + R);   // a plate-loaded stage inverts
  assert.ok(Math.abs(g / plain - 1) < 1e-9, `${g} against ${plain}`);
  assert.ok(Math.abs(g / expect - 1) < 1e-6, `${g} against ${expect}`);
});

// E16: grid current past the clip, as Koren's SPICE triodes take it
test('E16: the grid is Koren\'s diode and 2 kΩ: no current at or below 0 V, and the diode law to the last digits', () => {
  const G = B.GRID, R = G.rgi + G.rs;
  assert.deepEqual([G.rgi, G.is, G.rs], [2000, 1e-9, 1]);
  assert.equal(B.gridCurrent(0), 0);
  assert.equal(B.gridCurrent(-5), 0);
  for (const v of [1e-3, 0.1, 0.5, 1, 5, 20, 100]) {
    const ig = B.gridCurrent(v);
    near(G.vt * Math.log1p(ig / G.is) + ig * R, v, 1e-9, 'the diode law at ' + v + ' V');
  }
  // well past the knee the resistor sets it: at 10 V the diode keeps about 0.4 V
  near(B.gridCurrent(10), (10 - 0.398) / 2001, 1e-3, 'at 10 V');
});

test('E16: the grid current loads what drives the grid and lifts an unbypassed cathode', () => {
  const ch = Ds.toChain(designs['plinth-45'], tubes, {}); B.prepare(ch);
  const s = ch.stages[1], v = Math.abs(s.op.vg) + 5;     // a drive 5 V past 0 V on the 45's grid
  const a = B.gridDrive(s.tube, s.op, s.R, 0, v, 0);
  assert.equal(a.u, v, 'an ideal source keeps its drive');
  near(a.ig, B.gridCurrent(5), 1e-12, 'all 5 V across the grid');
  const b = B.gridDrive(s.tube, s.op, s.R, 0, v, 1000);
  near(b.u + 1000 * b.ig, v, 1e-12, 'through 1 kΩ: u + rs ig = v');
  assert.ok(b.ig < a.ig, 'less current through 1 kΩ');
  // 20 Ω, a filament-bias resistor's size (500 Ω would take the 45's grid back below 0 V through its plate current)
  const c = B.gridDrive(s.tube, s.op, s.R, 20, v, 0);
  assert.ok(c.ig > 0 && c.ig < a.ig, 'less current with the cathode lifted');
  near(c.vk, 20 * c.ig, 1e-12, 'the cathode lifted by rk ig');
  // the grid's own resistance: the stage's grid stopper, with what drives it (the input taken as ideal)
  assert.equal(B.gridSourceR(ch, 0), 1000);
  assert.ok(B.gridSourceR(ch, 1) > 470);
});

test('E16: in the steady state the grid leak carries the mean grid current, so the grid sits rg x mean(ig) lower', () => {
  const ch = Ds.toChain(designs['bartola-45-se'], tubes, {}), r = B.evaluate(ch);
  const tr = B.trace(ch, 1.3 * r.maxIn.vinPk, 128), i = tr.trace.findIndex(x => x.blocking > 0), rec = tr.trace[i];
  assert.ok(i > 0, 'a stage fed through a capacitor blocks');
  const rg = ch.stages[i - 1].couple.rg, mean = rec.ig.reduce((a, b) => a + b, 0) / rec.ig.length;
  near(rec.blocking, rg * mean, 1e-3, 'the grid\'s shift against rg x mean(ig)');
  assert.ok(rec.blocking > 10, `the 45's grid held ${rec.blocking} V lower at 130 % of the clip's drive`);
});

test('E16: past the clip the drive is the clip\'s, scaled by the level asked over the clip\'s own', () => {
  const ch = Ds.toChain(designs['bartola-45-se'], tubes, {}), r = B.evaluate(ch);
  const clip = { vinPk: r.maxIn.vinPk, voutPk: r.maxOut.vrms * Math.SQRT2 };
  const d = B.distortionAt(ch, 2 * r.maxOut.vrms, 64, clip);
  near(d.vinPk, 2 * clip.vinPk, 1e-12, 'twice the clip\'s drive');
  assert.ok(d.clipped && d.voutRms < 2 * r.maxOut.vrms, `asked for twice the clip, it makes ${d.voutRms} V rms`);
  assert.ok(d.grid && d.grid.peak_mA > 0 && d.grid.blocking_v > 0, 'and says whose grid drew how much');
});

test('an output taken from a board whose output impedance is assumed says so; one worked out does not', () => {
  const out = id => Ds.outAssumed(designs[id]);
  // a gyrator board's own terminal, and a source follower: the articles give no output impedance for either
  assert.match(out('bartola-26-gen3-gyrator'), /no output impedance/);
  assert.match(out('bartola-2p29l'), /no output impedance/);
  assert.match(out('bartola-71a'), /no output impedance/, 'the 71A\'s FET stack is wired as a gyrator, its output above the resistor');
  assert.ok(out('bartola-uv201a'), 'the source follower\'s figure is assumed');
  // an output transformer, or the plate behind a current source: worked out from the valve, so there is nothing to say
  for (const id of ['plinth-45', 'bartola-45-se', 'bartola-26-gen3', 'millett-26a7-line']) assert.equal(out(id), null, id);
});

// ---------------------------------------------------------------- E18 and E19: Millett's 300B amplifier
const millett = () => { const ch = Ds.toChain(designs['millett-300b-se'], tubes, {}); B.prepare(ch); return ch; };

test('E18: a grid wired to a plate sits at its voltage, and the next cathode a bias above it', () => {
  const [v1, v2] = millett().stages;
  // by hand: the first plate is va plus the drop in its own cathode resistor
  near(v2.vin, v1.va + Math.abs(v1.vg), 1e-12, 'the second grid');
  near(v2.vk, v2.vin + Math.abs(v2.vg), 1e-12, 'the second cathode');
  // the schematic marks about 103 V and 113 V, and 9 kΩ under the second cathode
  near(v2.vin, 103, 0.01, 'the schematic\'s 103 V'); near(v2.vk, 113, 0.01, 'its 113 V'); near(v2.vk / v2.ia, 9000, 0.015, 'its 9 kΩ');
  near(v2.dc.rk, v2.vk / v2.ia, 1e-12, 'the DC path has the whole resistor in it');
  near(B.supplyFor(v2), v2.va + v2.vk + v2.ia * v2.load.rp, 1e-12, 'the supply carries the cathode\'s voltage too');
  // no capacitor: no corner of its own, no grid leak to charge, and the source it sees is the plate's own
  assert.ok(!B.lowElements(millett()).some(e => e.stage === 0), 'no corner at the wire');
  near(B.stageGain(v1), -v1.small.mu * v1.R / (v1.small.ra + (v1.small.mu + 1) * v1.rk_ac + v1.R), 1e-12, 'the first gain, into an open grid');
  assert.ok(v1.R / 22000 > 0.999, 'nothing but the 22 kΩ loads it');
});

test('E18: the driver\'s average plate voltage moves the next grid, and the big cathode resistor holds its current', () => {
  const ch = millett(), a = B.simulate(ch, 0.35, 64), [r1, r2] = a.trace, [v1, v2] = ch.stages;
  // the first plate's mean moves with the mean current through its 22 kΩ
  const dv = -(r1.shift.ia - v1.op.ia) * v1.load.r;
  near((r1.shift.va - v1.op.va) + v1.dc.rk * (r1.shift.ia - v1.op.ia), dv, 1e-6, 'the plate\'s shift');
  // and the second stage's average point answers to it: vgk = bias + that shift − Rk times its own shift in current
  near(r2.shift.vg - v2.op.vg, dv - v2.dc.rk * (r2.shift.ia - v2.op.ia), 1e-6, 'the second grid\'s shift');
  assert.ok(Math.abs(r2.shift.ia / v2.op.ia - 1) < 0.02, 'under 2 % in the current');
});

test('E19: a driver fed from the output transformer\'s tap: gain, output impedance and hum, by hand', () => {
  const ch = millett(), [, d, o] = ch.stages;
  // the loop: the tap is half the output plate's swing, and the driver hands R / (ra + R) of it on to an open grid
  // (its load is 1 GΩ here, so the 800 Ω of the interstage's copper is a millionth of it)
  const g = d.R / (d.small.ra + d.R), ap = o.small.mu * o.R / (o.small.ra + o.R), T = 0.5 * g * ap;
  near(d.loop, T, 1e-5, 'loop ratio'); assert.ok(20 * Math.log10(1 + T) > 8.4 && 20 * Math.log10(1 + T) < 8.6, 'about 8.5 dB');
  near(B.stageGain(d), d.small.mu * g / (1 + T), 1e-5, 'the driver\'s gain, held down by it');
  // a volt on the output plate comes back as half a volt on its grid: the valve looks like ra / (1 + mu / 2)
  const n2 = o.load.ratio * o.load.ratio, z = (o.small.ra / (1 + o.small.mu * 0.5 * g) + o.load.rp) / n2 + o.load.rs;
  near(B.outputImpedance(o, o.small), z, 1e-5, 'output impedance');
  // fed from the supply instead, the same amplifier has the loop's gain back and nearly twice the output impedance
  const plain = JSON.parse(JSON.stringify(designs['millett-300b-se'])); plain.stages[1].feed = 'ht';
  const a = B.evaluate(ch), b = B.evaluate(Ds.toChain(plain, tubes, {}));
  near(b.gain / a.gain, 1 + T, 1e-5, 'gain'); assert.ok(b.zout / a.zout > 1.8 && b.loop == null, 'and the impedance');
  // the drive that gives the same output is larger by the loop, and it stays an amplifier: H2 at 1 W under 1 %
  const da = B.distortionAt(ch, Math.sqrt(8)); assert.ok(da.h2 > 0.006 && da.h2 < 0.009, 'H2 at 1 W ' + da.h2);
});

test('E19: sample by sample the tap\'s signal is the one the two stages make of it', () => {
  const ch = millett(), [, d, o] = ch.stages;
  for (const v of [0.1, 0.5, 0.9]) {                      // the last one past the clip
    const t = B.trace(ch, v, 64), rd = t.trace[1], ro = t.trace[2];
    let worst = 0, size = 0;
    for (let k = 0; k < 64; k++) {
      const tap = -0.5 * (ro.ia[k] - ro.shift.ia) * o.R;                    // half the output primary's swing
      worst = Math.max(worst, Math.abs(tap - rd.top[k])); size = Math.max(size, Math.abs(tap));
      // and the driver's own load line, hung from it (past the clip its grid current lifts its cathode as well)
      if (v < 0.6) near(rd.va[k] + 1000, rd.shift.va + rd.top[k] - (rd.ia[k] - rd.shift.ia) * d.R + 1000, 1e-9, 'the driver\'s plate');
    }
    assert.ok(worst <= 2e-7 * size, `at ${v} V: ${worst} of ${size}`);
    assert.ok(rd.passes <= (v > 0.6 ? 24 : 6), `${rd.passes} passes at ${v} V`);
  }
});

test('E18 and E19 against ngspice, on the netlist the app writes for Millett\'s amplifier (2026-12-21)', () => {
  const ch = millett(), db = x => 20 * Math.log10(x);
  for (const [vout, h2, h3] of [[2, -45.55, -85.37], [5, -37.63, -66.21]]) {
    const r = B.distortionAt(ch, vout);
    assert.ok(Math.abs(db(r.h2) - h2) < 0.05, `H2 at ${vout} V: ${db(r.h2)}`); assert.ok(Math.abs(db(r.h3) - h3) < 0.6, `H3 at ${vout} V: ${db(r.h3)}`);
  }
});

test('E19, E31: two transformers in one loop, solved whole: lower than either alone, and with ngspice\'s hump at the bottom', () => {
  const ch = millett(), els = B.lowElements(ch), e = els.find(x => x.kind === 'loop'), r = B.evaluate(millett());
  assert.ok(e && e.w1 && e.w2, 'one element for both stages'); assert.ok(e.f3 < e.f1 && e.f3 < e.f2, `${e.f3} under ${e.f1} and ${e.f2}`); near(r.lf, 4.83, 0.005, 'ngspice, Hz');
  // ngspice's .ac on the netlist the app writes for this amplifier, dB from 1 kHz (2026-12-22)
  for (const [hz, db] of [[3, -17.30], [5, -1.81], [7, 8.53], [10, 3.84], [20, 0.77], [50, 0.12]]) assert.ok(Math.abs(10 * Math.log10(B.lowGain2(els, hz) / B.lowGain2(els, 1000)) - db) < 0.06, `${hz} Hz`);
  assert.ok(Math.abs(r.lowPeak.db - 8.58) < 0.05 && Math.abs(r.lowPeak.hz - 7) < 0.1, JSON.stringify(r.lowPeak));
});

test('E31: what works together at the bottom of one stage is solved together: ngspice, on the netlists the app writes', () => {
  // dB from 1 kHz (2026-12-22). A netlist's cathode resistor is the one that gives the bench's own bias, a few per cent from the part
  const runs = { 'plinth-45': [0.03, [3, -10.06], [5, -3.59], [7, -1.72], [10, -0.80], [20, -0.19], [50, -0.03]], 'mayer-6ah4-line': [0.1, [5, -7.76], [7, -2.80], [10, 1.38], [20, 1.32], [50, 0.24]],
                 'jelabs-2a3-se': [0.15, [5, -14.77], [7, -8.90], [10, -4.08], [20, -0.46], [50, -0.03]], 'jelabs-radiotron-2a3': [0.2, [5, -16.42], [7, -10.05], [10, -4.72], [20, -0.59], [50, -0.04]],
                 'dhtrob-magique': [0.05, [5, -9.73], [7, -5.86], [10, -3.22], [20, -0.89], [50, -0.15]], 'millett-jonokuchi': [0.05, [5, -19.44], [10, -9.79], [20, -4.01], [50, -0.85]] };
  for (const [id, [tol, ...pts]] of Object.entries(runs)) {
    const r = B.evaluate(Ds.toChain(designs[id], tubes, {})), sep = r.lowElements.filter(e => e.kind !== 'stage'), db = (els, f) => 10 * Math.log10(B.lowGain2(els, f) / B.lowGain2(els, 1000));
    for (const [hz, want] of pts) assert.ok(Math.abs(db(r.lowElements, hz) - want) <= tol, `${id}, ${hz} Hz: ${db(r.lowElements, hz)} against ${want}`);
    assert.ok(Math.max(...pts.map(([hz, want]) => Math.abs(db(sep, hz) - want))) > 5 * tol, `${id}: the separate corners multiplied are further out`);
  }
  // the first line stage has one element only, and nothing to put together
  assert.ok(!B.evaluate(Ds.toChain(designs['bartola-01a-gen2'], tubes, {})).lowElements.some(e => e.kind === 'stage'));
});

// ------------------------------------------------------------------ E30: a pentode's screen from its own parts
const modules = by(D.modules), parts = by(D.parts), M = require(path.join(ROOT, 'app', 'modules.js'));
test('E30: the screen settles with the stage: the EF86 sheet\'s amplifier rows, from their resistors', () => {
  const env = { modules, tubes }; let good = 0;
  for (const r of tubes.ef86.datasheet.stages) {
    const rec = { format: 2, id: 't', name: 't', type: 'preamp', channels: 1, load: { ohms: r.rg_next }, supplies: [{ id: 'ht', rail: 'HT', v: r.vb }],
      stages: [{ label: 'A', tube: 'ef86', va_v: 100, ia_mA: 1, feed: 'ht', bias: { use: 'cathode-rc', params: { r_ohm: r.rk, c_uF: 50 } }, load: { use: 'resistor-load', params: { r_ohm: r.rl } }, screen: { use: 'screen-rc', params: { r_ohm: r.rg2, c_uF: 0.5 } }, couple: { use: 'capacitor-coupling', params: { c_uF: 1, rg_ohm: 1e7 } } }] };
    const S = W.solvePoints(rec, env), q = S.rows[0], dc = B.pentodeStageDC(tubes.ef86.model, r);
    assert.ok(S.converged && Math.abs(q.vg2 - (r.vb - q.vk - q.ig2 * r.rg2)) < 1e-6, 'the screen: its supply less the drop in its resistor, from the cathode');
    near(q.ia, dc.ia, 0.015, 'the plate current the row solver finds'); near(S.rec.stages[0].vg2_v, q.vg2, 1e-3, 'and the record carries the screen on');
    if (Math.abs((q.ia + q.ig2) * 1e3 / r.ik_mA - 1) < 0.09) good++;
    // held at the sheet's 140 V instead, the same stage is far out on most rows
  }
  assert.equal(good, 10, 'ten of the twelve rows within 9 % of Philips\' cathode current (the two at 100 V are the model\'s known weakness)');
});

test('E30: JE Labs\' Radiotron 2A3 settles near the voltages on its schematic, from its parts alone', () => {
  const s = W.solvePoints(designs['jelabs-radiotron-2a3'], { modules, tubes, parts }), [a, b] = s.rows;
  for (const [what, is, marked, tol] of [['6C6 plate', a.va + a.vk, 152, 0.06], ['6C6 screen', a.vg2 + a.vk, 76, 0.14], ['6C6 cathode', a.vk, 2.4, 0.05], ['2A3 plate', b.va + b.vk, 320, 0.02], ['2A3 bias', b.vk, 52, 0.03]]) assert.ok(Math.abs(is / marked - 1) < tol, `${what}: ${is.toFixed(1)} V, marked ${marked}`);
});

test('E30: the screen\'s capacitor holds the bass: its corner by hand, and ngspice with a small one', () => {
  const d = JSON.parse(JSON.stringify(designs['jelabs-radiotron-2a3'])); d.stages[0].screen.params.c_uF = 0.1;
  const r = B.evaluate(Ds.toChain(d, tubes, {})), ch = Ds.toChain(d, tubes, {}); B.prepare(ch); const s = ch.stages[0], e = B.screenShelf(s);
  near(e.tau, 470000 * 0.1e-6, 1e-12); near(e.depth, 1 + 470000 * s.gm2 / s.tube.mu, 1e-12, 'the drive below it: 1 / (1 + R gm2 / µ)');
  near(s.gm2, tubes['6c6'].model.ex * s.ig2 / (s.vg + s.screen.v / s.tube.mu), 1e-3, 'the screen current\'s slope against the grid');
  // ngspice's .ac with 0.1 µF at the screen, dB from 1 kHz (2026-12-22)
  for (const [hz, want] of [[20, -5.90], [50, -1.53], [100, -0.43]]) assert.ok(Math.abs(10 * Math.log10(B.lowGain2(r.lowElements, hz) / B.lowGain2(r.lowElements, 1000)) - want) < 0.1, `${hz} Hz`);
  assert.equal(B.screenShelf({ screen: { kind: 'ref', r: 15000 }, gm2: 1e-3, tube: { mu: 20 } }), null, 'a reference has no corner');
});

test('E30: a reference holds the screen, takes what its resistor passes from the rail it hangs from, and says when it goes out', () => {
  const env = { modules, tubes, parts }, d = designs['millett-r120-se'], S = W.solvePoints(d, env), q = S.rows[0], bp = S.rails.bplus;
  near(q.vg2 + q.vk, 105, 1e-9, 'an 0C3'); assert.equal(Ds.screenFeed(d, d.stages[0]), 'bplus', 'from the B+, before the stage\'s own dropper');
  // both channels: the plates, and 13 mA in each 15 kΩ, the 26 mA the schematic marks
  const T = M.supplyTree(S.rec, { tubes, railsOnly: true, drawn: true }).rails, plates = S.rows.filter(Boolean).reduce((a, r) => a + r.ia, 0), each = (T.bplus.v - 105) / 15000;
  assert.ok(Math.abs(2 * each * 1000 - 26) < 0.5, `${2 * each * 1000} mA in the two`); near(T.bplus.drawn_mA, 2000 * (plates + each), 0.01, 'and the supply carries it');
  // a resistor too large leaves it nothing: the screen sits below, and the stress table says so
  const big = JSON.parse(JSON.stringify(d)); big.stages[0].screen.params.r_ohm = 330000; const B2 = W.solvePoints(big, env), w = W.stress(big, env, B2).find(x => x.key === 'screen0' && x.role === 'voltage reference');
  assert.ok(B2.rows[0].vg2 + B2.rows[0].vk < 100 && w.level === 'warn' && w.dark && /leaves nothing for the reference/.test(w.words), JSON.stringify(w));
  const lit = W.stress(d, env, S).find(x => x.key === 'screen0' && x.role === 'voltage reference'); assert.equal(lit.level, 'ok'); assert.equal(lit.dark, false); assert.ok(lit.value > 6 && lit.value < 8.5, `${lit.value} mA over the 5 it needs`);
  // only a valve run as a pentode has a screen to feed
  const bad = JSON.parse(JSON.stringify(d)); bad.stages[1].screen = { use: 'screen-ref', params: { r_ohm: 15000, v_ref: 105 } };
  assert.match(M.validateDesign(bad, env).join('\n'), /does not run the 6SN7GTA as a pentode/);
});

test('E30: Millett\'s 12HG7 driver by itself, against the author\'s own measurements', () => {
  // 4 kΩ from 400 V, the screen held at 150 V, 50 Ω open in the cathode, into 100 kΩ
  const rec = { format: 2, id: 't', name: 't', type: 'preamp', channels: 1, load: { ohms: 100000 }, supplies: [{ id: 'ht', rail: 'HT', v: 400 }], stages: [{ label: 'A', tube: '12hg7', va_v: 250, ia_mA: 34, feed: 'ht', bias: { use: 'cathode-r', params: { r_ohm: 50 } }, load: { use: 'resistor-load', params: { r_ohm: 4000 } }, screen: { use: 'screen-ref', params: { r_ohm: 20000, v_ref: 150, made_of: 'zener' } }, couple: { use: 'capacitor-coupling', params: { c_uF: 10, rg_ohm: 1e7 } } }] };
  const S = W.solvePoints(rec, { modules, tubes }), q = S.rows[0], ch = Ds.toChain(S.rec, tubes, {}), r = B.evaluate(ch);
  near(q.ia * 1e3, 34.4, 0.04, 'mA in the plate'); near(q.ig2 * 1e3, 5.6, 0.09, 'mA in the screen'); near(Math.abs(r.gain), 40, 0.02, 'gain');
  for (const [v, pct] of [[10, 0.26], [50, 1.2], [100, 5]]) { const t = 100 * B.distortionAt(ch, v, 64).thd; assert.ok(t < pct && t > pct / 2, `${v} V: ${t.toFixed(2)} % against ${pct} % measured`); }
});

test('a choke-input filter: the average of the rectified wave less the drops, by hand; a small first capacitor stepped finely agrees', () => {
  const S = require(path.join(ROOT, 'app', 'supply.js'));
  const cfg = { hz: 60, wave: 'ct', v_rms: 420, r_ohm: 40, rect: { law: 'diode', vf_v: 15, r_ohm: 0 },
                ladder: [{ c_uF: 0.1 }, { l_h: 5, dcr_ohm: 45 }, { c_uF: 40 }, { l_h: 5, dcr_ohm: 45 }, { c_uF: 140 }], load: { mA: 240, cc: true } };
  const r = S.ladder(cfg), hand = 2 * Math.SQRT2 / Math.PI * 420 - 15 - 0.24 * (40 + 45 + 45);
  assert.ok(r.choke_input && r.settled); near(r.nodes[2].dc, hand, 2e-4, '(2√2/π) Vrms − drop − I ΣR');
  near(r.rect.i_dc, 0.24, 1e-4, 'the rectifiers carry the load, without a break'); assert.equal(r.rect.conduct, 1);
  const fine = S.ladder(Object.assign({}, cfg, { per: 20000, maxCycles: 60 }));   // at 20,000 steps a cycle the 0.1 µF is stepped like the rest
  near(fine.nodes[2].dc, r.nodes[2].dc, 1e-3, 'the same output'); near(fine.nodes[2].rip_pk, r.nodes[2].rip_pk, 0.02, 'and the same ripple');
  // at switch-on the choke's input rings with it past the winding's peak: kept apart from the filter's own overshoot
  assert.ok(r.ring > 1.4 * 420 * Math.SQRT2 && r.peak.node > 0, `ring ${r.ring}, peak ${JSON.stringify(r.peak)}`); near(r.ring, fine.peak.v, 0.04, 'as the fine steps have it');
});

test('a first capacitor of a few µF behind silicon holds the voltage up between the peaks: ngspice, and the same stepped finely', () => {
  const S = require(path.join(ROOT, 'app', 'supply.js')), base = { hz: 50, wave: 'ct', v_rms: 300, r_ohm: 5, rect: { law: 'diode', vf_v: 1.2, r_ohm: 0 }, load: { mA: 45, cc: true } };
  const lc = c1 => [{ c_uF: c1 }, { l_h: 10, dcr_ohm: 200 }, { c_uF: 136 }], run = o => S.ladder(Object.assign({}, base, o));
  // ngspice (2026-12-21), full wave: 346.99 V and 337.98 V, 168.2 V peak to peak on the first; half wave: 150.28, 141.26 and 533.5
  const f = run({ ladder: lc(2) }); near(f.nodes[0].dc, 346.99, 1e-3, 'first capacitor'); near(f.nodes[1].dc, 337.98, 1e-3, 'after the choke'); near(f.nodes[0].pp, 168.2, 5e-3, 'its swing'); assert.ok(f.settled && !f.choke_input);
  const h = run({ ladder: lc(2), wave: 'half' }); near(h.nodes[0].dc, 150.28, 5e-3, 'half wave'); near(h.nodes[1].dc, 141.26, 5e-3, 'after the choke'); near(h.nodes[0].pp, 533.5, 5e-3, 'its swing, below ground too');
  // in between, and into a resistor: against 16,000 steps a cycle
  for (const [ladder, name] of [[lc(0.5), '0.5 µF'], [[{ c_uF: 2 }, { r_ohm: 1000 }, { c_uF: 136 }], 'C-R-C'], [[{ c_uF: 2 }], 'one capacitor']]) {
    const a = run({ ladder }), b = run({ ladder, per: 16000, maxCycles: 60, minCycles: 3 }), z = a.nodes.length - 1;
    near(a.nodes[z].dc, b.nodes[z].dc, 2e-3, name + ': the output'); near(a.nodes[z].rip_pk, b.nodes[z].rip_pk, 0.02, name + ': its ripple'); near(a.rect.i_pk, b.rect.i_pk, 0.03, name + ': the rectifier\'s peak'); near(a.winding.i_rms, b.winding.i_rms, 0.03, name + ': the winding\'s current');
  }
});

// ---------------------------------------------------------------- Mayer's circuits: a choke feed, a bleeder, the ultrapath
const Ms = require(path.join(ROOT, 'app', 'modules.js')), W = require(path.join(ROOT, 'app', 'work.js')), Sup = require(path.join(ROOT, 'app', 'supply.js'));
Ms.setParts(by(D.parts));

test('a dropper with a resistor to ground after it, and a choke in a dropper\'s place, by hand', () => {
  const d = designs['mayer-6cb5a-se'], T = Ms.supplyTree(d, { tubes }).supplies, ch = Ds.toChain(d, tubes); B.prepare(ch);
  const [i1, i2] = ch.stages.map(s => s.ia), up = T.channel.v;
  // 6.8 kΩ from the channel's B+ with 22 kΩ to ground: the divider first, then the driver's current through the two side by side
  near(T.driver.v, up * 22 / 28.8 - i1 * 6800 * 22000 / 28800, 1e-9, 'the driver\'s feed');
  near(T.driver.bleed_mA, 1000 * T.driver.v / 22000, 1e-12, 'what the 22 kΩ draws');
  // the channel's choke carries both valves and that resistor, and drops only its copper
  near(T.channel.v, T.bplus.v - 80 * (i1 + i2 + T.driver.v / 22000), 1e-5, 'the channel\'s B+');
  // ripple through 20 H and 30 µF at 100 Hz: 1 / |1 − ω²LC| with the load across the capacitor changing it by under 1 %
  const w = TAU * 100; near(T.channel.ripple_rms / T.bplus.ripple_rms, 1 / (w * w * 20 * 30e-6 - 1), 0.01, 'the choke\'s filtering');
});

test('ultrapath: a cathode tied to its feed by a capacitor lets the feed\'s ripple through at the stage\'s full gain', () => {
  const at = (to, st) => { const d = JSON.parse(JSON.stringify(designs['mayer-6cb5a-se'])); d.stages.forEach(s => { s.bias.params.c_to = to; });
    const ch = Ds.toChain(d, tubes); B.prepare(ch); return [Sup.hum(ch, ch.stages.map((s, i) => ({ v_rms: i === st ? 1 : 0 })), 100, B).total_rms, ch.stages]; };
  // by hand: the cathode rides on the ripple, so the valve sees all of it on its grid
  const [u1, st] = at('feed', 1), [u0] = at('feed', 0);
  near(u1, Math.abs(B.stageGain(st[1])), 0.02, 'the output stage'); near(u0, Math.abs(B.stageGain(st[0]) * B.stageGain(st[1])), 0.03, 'the driver');
  // ngspice, .ac at 100 Hz with 1 V on each rail in turn (2026-12-21): 0.1706 and 6.618, and 0.0402 and 0.1942 to ground
  near(u1, 0.1706, 2e-3, 'ngspice'); near(u0, 6.618, 0.02, 'ngspice'); near(at('ground', 1)[0], 0.0402, 0.02, 'ngspice, to ground'); near(at('ground', 0)[0], 0.1942, 0.04, 'ngspice, to ground');
});

test('E26: one capacitor from the cathode to ground and one up to the feed: the ripple they let through, and where it cancels', () => {
  const at = (p, st) => { const d = JSON.parse(JSON.stringify(designs['mayer-6ge5-stereo'])); Object.assign(d.stages[1].bias.params, p);
    const ch = Ds.toChain(d, tubes); B.prepare(ch); return [Sup.hum(ch, ch.stages.map((s, i) => ({ v_rms: i === st ? 1 : 0 })), 100, B).total_rms, ch.stages[1], d]; };
  // ngspice, .ac at 100 Hz with 1 V on the output stage's rail, on the netlists the app writes (2026-12-21)
  const [asDrawn, s1] = at({}, 1); near(asDrawn, 0.03314, 2e-3, 'as Mayer draws it, 47 µF and 30 µF');
  near(at({ c_uF: 77, c_up_uF: 0 }, 1)[0], 0.03333, 5e-3, 'both to ground'); near(at({ c_uF: 77, c_up_uF: 0, c_to: 'feed' }, 1)[0], 0.1373, 2e-3, 'both up to the feed'); near(at({ c_uF: 132 }, 1)[0], 0.001762, 5e-3, '132 µF and 30 µF');
  // by hand: the valve's current from a ripple r is r (1 − (µ + 1) β) / (ra + Z), β the share up to the feed: none at β = 1 / (µ + 1)
  const mu = s1.small.mu, nul = at({ c_uF: 30 * mu }, 1)[0]; assert.ok(nul < 0.05 * asDrawn, `${nul} at µ times the 30 µF, ${asDrawn} as drawn`);
  near(asDrawn / at({ c_uF: 77, c_up_uF: 0 }, 1)[0], Math.abs(1 - (mu + 1) * 30 / 77), 0.01, 'the hand formula');
  // both bypass the cathode for the signal, and the netlist has both
  assert.equal(s1.cathode.c_uF, 77); assert.equal(s1.cathode.up_uF, 30);
  const N = require(path.join(ROOT, 'app', 'netlist.js')), rec = at({}, 1)[2], txt = N.write(rec, W.evaluate(rec, { tubes, modules: by(D.modules), parts: by(D.parts) }, { unit: 'V', value: 1 }), { tubes }).text;
  assert.match(txt, /^CK2 k2 0 0\.000047$/m); assert.match(txt, /^CU2 k2 rail2 0\.00003$/m);
});

test('E27: a filament on plain DC: the hum pot takes the ripple\'s own frequency out, and what is left, by adding up the filament', () => {
  const d = designs['dhtrob-magique'], T = Ms.supplyTree(d, { tubes }), row = T.hum.filament.rows.find(r => r.kind === 'crc'), F = T.supplies['fil-4606'].fil;
  const ch = Ds.toChain(d, tubes); B.prepare(ch); const s = ch.stages[0], w = F.raw.sim.nodes[1].wave, dc = F.raw.sim.nodes[1].dc, N = w.length, M = 401;
  // the filament's current with the supply's own waveform on it, the wiper a share p along from the − end: every bit adds its own
  const amp = (p, h) => { let c = 0, q = 0; for (let k = 0; k < N; k++) { const e = w[k] - dc; let i = 0; for (let j = 0; j < M; j++) { const u = j / (M - 1) - 0.5, v = u * 4.5 + (u - (p - 0.5)) * e; i += (j && j < M - 1 ? 1 : 0.5) * B.plateCurrent(s.tube, s.va - v, s.vg - v) / (M - 1); } c += i * Math.cos(TAU * h * k / N); q += i * Math.sin(TAU * h * k / N); } return Math.SQRT2 * Math.hypot(c, q) / N; };
  const gk = s.small.gm * (s.small.mu + 1) / s.small.mu, best = 0.5 + Sup.filamentCentroid(B, s.tube, s.va, s.vg, 4.5);
  assert.ok(best > 0.4 && best < 0.5, `the wiper stands ${best} along, towards the − end`); assert.ok(amp(best, 2) < 2e-3 * amp(1, 2), 'at 100 Hz it cancels');
  near(amp(1, 2) / gk, (1 - best) * F.raw.rip_rms, 0.01, 'with no pot, the share from the + end'); near(amp(best, 4) / gk, row.vk_ac, 0.6, 'what is left at 200 Hz');
  assert.ok(row.pot && row.ripple.out < 1e-4 && row.noise_at.out === 0);
  // without the pot the same supply hums a thousand times louder
  const bare = JSON.parse(JSON.stringify(d)); bare.supplies.find(x => x.id === 'fil-4606').params.pot = 'none';
  const loud = Ms.supplyTree(bare, { tubes }).hum.filament.rows.find(r => r.kind === 'crc'); assert.ok(loud.ripple.out > 500 * row.ripple.out && !loud.pot, `${loud.ripple.out} against ${row.ripple.out}`);
});

test('a gain given at a stated output is checked there, where the valves have lost some of it', () => {
  const c = Ds.checkClaims(designs['dhtrob-magique'], tubes).find(x => x.claim.kind === 'gain_db'), ch = Ds.toChain(designs['dhtrob-magique'], tubes); B.prepare(ch);
  const q = B.distortionAt(ch, Math.sqrt(20), 64); near(c.bench, 20 * Math.log10(Math.sqrt(20) / q.vinRms), 1e-9, 'volts out over volts in at 2.5 W');
  assert.ok(c.bench < B.evaluate(ch).gainDb - 0.5 && c.verdict === 'agrees', String(c.bench));
});

test('a mono block\'s supply feeds one channel', () => {
  const d = designs['mayer-6cb5a-rc'], T = Ms.supplyTree(d, { tubes, railsOnly: true, drawn: true }).rails, two = Ms.supplyTree(Object.assign({}, d, { channels: 2 }), { tubes, railsOnly: true, drawn: true }).rails;
  near(T.bplus.drawn_mA, 77.5, 1e-9, 'one 6CB5A and its driver'); near(two.bplus.drawn_mA, 155, 1e-9, 'two of each'); assert.ok(two.bplus.v < T.bplus.v - 20, 'and it sags for it');
});

test('Mayer\'s circuits against ngspice, on the netlists the app writes (2026-12-21)', () => {
  const db = x => 20 * Math.log10(x);
  for (const [id, v, h2, h3] of [['mayer-6cb5a-se', 2, -50.68, -68.56], ['mayer-6cb5a-se', 6, -38.39, -47.49], ['mayer-6cb5a-rc', 6, -51.44, -46.44]]) {
    const ch = Ds.toChain(designs[id], tubes); B.prepare(ch); const r = B.distortionAt(ch, v);
    assert.ok(Math.abs(db(r.h2) - h2) < 0.08, `${id} at ${v} V: H2 ${db(r.h2)}`); assert.ok(Math.abs(db(r.h3) - h3) < 0.08, `${id} at ${v} V: H3 ${db(r.h3)}`);
  }
});

test('E21: a filament on AC: the hum the valve\'s own curves make of it, at twice the mains', () => {
  // the 3/2-power law by hand: i = k (Vg + Va/µ)^1.5 bends by i'' = 0.75 i ((1 + 1/µ) / E)², the mean of u² along the filament
  // is 1/12, and e² moves at twice the mains with half its peak: i2 = i'' Vf² / (24 √2) rms
  const p = { law: 'power', k: 1e-4, mu: 4, n: 1.5 }, va = 300, vg = -50, E = vg + va / p.mu, i = p.k * Math.pow(E, 1.5), vf = 1;
  near(Sup.filamentAC(B, p, va, vg, vf).i2, 0.75 * i * Math.pow((1 + 1 / p.mu) / E, 2) * vf * vf / (24 * Math.SQRT2), 0.004, 'by hand');
  // ngspice, the filament cut into 41 slices, each a small valve with its cathode at its own voltage (2026-12-21); nothing at 60 Hz
  for (const [id, ng] of [['jelabs-300b-se', 224.7], ['jelabs-2a3-se', 52.3], ['jelabs-10-se', 73.9]]) {
    const ch = Ds.toChain(designs[id], tubes); B.prepare(ch); const s = ch.stages[2], t = tubes[designs[id].stages[2].tube];
    near(Sup.filamentAC(B, s.tube, s.va, s.vg, t.filament.v, s.small).i2 * 1e6, ng, 0.01, id + ' against ngspice');
  }
  // carried to the output with the rails' ripple, it lands on what JE Labs measured on three amplifiers: 2 mV or less, 2.5 mV, and 3 to 6 mV
  const mv = id => Ms.supplyTree(designs[id], { tubes }).hum;
  const h45 = mv('jelabs-45-se'), h2a3 = mv('jelabs-2a3-se'), h300 = mv('jelabs-300b-se');
  near(h45.total_rms * 1e3, 2.28, 0.01, '45'); near(h2a3.total_rms * 1e3, 2.91, 0.01, '2A3'); near(h300.total_rms * 1e3, 6.15, 0.01, '300B');
  for (const h of [h45, h2a3, h300]) { assert.equal(h.filament.rows[0].kind, 'ac'); near(h.total_rms, h.bplus_rms + h.filament_rms, 1e-12, 'both parts'); assert.equal(h.noise_rms, 0); }
  // the claims carry it, with 6 dB either way for wiring and the pot
  const c = Ds.checkClaims(designs['jelabs-2a3-se'], tubes).find(x => x.claim.kind === 'hum_mv'); assert.equal(c.verdict, 'agrees'); near(c.bench, 2.91, 0.01, 'the claim');
});

test('E22: a cathode resistor in two parts, and a grid leak that returns to a voltage (the SEA-1)', () => {
  const ch = Ds.toChain(designs['one-electron-sea1'], tubes); const ev = B.evaluate(ch), [a, , o] = ch.stages;
  // the 1 kΩ outside the capacitor feeds back; the 3.48 kΩ under it does not
  assert.equal(a.rk_ac, 1000); near(Math.abs(ev.stages[0].gain), a.small.mu * a.R / (a.small.ra + a.R + (a.small.mu + 1) * 1000), 1e-12, 'the 6J5\'s gain by hand');
  const e = ev.lowElements.find(x => x.stage === 0 && x.kind === 'shelf');
  near(e.depth, 1 + (a.small.mu + 1) * 3480 / (a.small.ra + (a.small.mu + 1) * 1000 + a.R), 1e-12, 'its shelf: only the bypassed part comes back');
  // the output grids sit at 11 V, and the filaments their bias above that
  assert.equal(o.vin, 11); near(o.vk, 11 + Math.abs(o.vg), 1e-12, 'the filaments');
  const W = require(path.join(ROOT, 'app', 'work.js')), sp = W.solvePoints(designs['one-electron-sea1'], { modules: by(D.modules), tubes, parts: by(D.parts) }), r = sp.rows[2];
  near(r.vk, 460 * r.ia, 1e-9, 'the 460 Ω drops the lift and the bias'); near(r.vk + r.vg, 11, 1e-9, 'the grid at 11 V');
  // ngspice on the netlist the app writes (2026-12-21): H2 and H3 at 0.1 W, 1 W and 9 W
  const db = x => 20 * Math.log10(x);
  for (const [v, h2, h3, tol] of [[0.894, -52.33, -81.11, 0.1], [2.83, -42.27, -60.90, 0.1], [8.5, -32.09, -39.98, 0.6]]) {
    const q = B.distortionAt(ch, v, 64, { vinPk: ev.maxIn.vinPk, voutPk: ev.maxOut.vrms * Math.SQRT2 });
    assert.ok(Math.abs(db(q.h2) - h2) < tol && Math.abs(db(q.h3) - h3) < tol, `${v} V: H2 ${db(q.h2)}, H3 ${db(q.h3)}`);
  }
  // and the designer's own analyser: 0.245 % at 0.1 W and 0.82 % at 1 W, the bench within 6 % of both
  for (const [w, pct] of [[0.1, 0.245], [1, 0.82]]) near(100 * B.distortionAt(ch, Math.sqrt(8 * w)).thd, pct, 0.06, `THD measured at ${w} W`);
});

test('E23: a cathode follower: the load moved into the cathode (JE Labs\' line stage)', () => {
  const ch = Ds.toChain(designs['jelabs-line'], tubes), ev = B.evaluate(ch), [a, f] = ch.stages, m = f.small, rk = f.vk / f.ia, rl = 1 / (1 / rk + 1 / 1e6 + 1 / 1e5);   // rk: the resistor that gives the bench's bias, 23.7 kΩ for the record's 24
  // by hand: µ R / (ra + (µ + 1) R) into the resistor, the output's 1 MΩ and the next amplifier; out of ra / (µ + 1) beside the resistor
  near(ev.stages[1].gain, m.mu * rl / (m.ra + (m.mu + 1) * rl), 1e-12, 'gain'); assert.ok(ev.stages[1].gain > 0, 'it does not invert');
  near(rk, 24000, 0.02, 'the resistor'); near(ev.zout, 1 / ((m.mu + 1) / m.ra + 1 / rk), 1e-12, 'output impedance');
  // the grid sits at the plate before it, the cathode its bias above that, and the supply sees both
  near(f.vk, a.va + a.vk + Math.abs(f.vg), 1e-12, 'its cathode'); near(ev.stages[1].supply, f.va + f.vk, 1e-12, 'the supply it needs');
  // ngspice on the netlist the app writes (2026-12-21): levels to 0.001 dB, H2 and H3; and .ac with 1 V on each rail in turn
  const db = x => 20 * Math.log10(x);
  for (const [v, h2, h3] of [[1, -57.59, -112.19], [5, -43.60, -84.25], [10, -37.56, -72.12]]) {
    const q = B.distortionAt(ch, v); assert.ok(Math.abs(db(q.h2) - h2) < 0.05 && Math.abs(db(q.h3) - h3) < 0.2, `${v} V: H2 ${db(q.h2)}, H3 ${db(q.h3)}`);
  }
  const hum = i => Sup.hum(ch, ch.stages.map((s, k) => ({ v_rms: k === i ? 1 : 0 })), 1000, B).total_rms;
  near(hum(0), 0.23819, 1e-4, 'ripple on the first rail'); near(hum(1), 0.04495, 1e-3, 'ripple on the follower\'s plate');
  // from the parts: 176 V on the first plate and 177 V on the second cathode, where the schematic marks 175 and 178
  const W = require(path.join(ROOT, 'app', 'work.js')), sp = W.solvePoints(designs['jelabs-line'], { modules: by(D.modules), tubes, parts: by(D.parts) });
  near(sp.rows[0].va + sp.rows[0].vk, 175.8, 0.003, 'the plate'); near(sp.rows[1].vk, 177.1, 0.003, 'the cathode');
  // wired on to another grid it hands on its cathode, not its plate
  const d = JSON.parse(JSON.stringify(designs['jelabs-line'])); d.stages[1].couple = { use: 'direct-coupling' }; d.stages.push({ label: 'Output', tube: '6sn7gta', va_v: 90, ia_mA: 4, bias: { use: 'cathode-r', params: { r_ohm: 45000 } }, load: { use: 'cathode-output' }, feed: 'stage' });
  const c3 = Ds.toChain(d, tubes); B.prepare(c3); near(c3.stages[2].vin, c3.stages[1].vk, 1e-12, 'the next grid'); near(W.liftOf(d, 2, tubes), c3.stages[1].vk, 1e-9, 'and the solver agrees');
});
test('E24: SRPP, one triode on top of another (JE Labs\' and Kennedy\'s drivers)', () => {
  const W = require(path.join(ROOT, 'app', 'work.js')), env = { modules: by(D.modules), tubes, parts: by(D.parts) }, db = x => 20 * Math.log10(x), copy = o => JSON.parse(JSON.stringify(o));
  const ch = Ds.toChain(designs['jelabs-srpp-2a3'], tubes), ev = B.evaluate(ch), s = ch.stages[0], a = s.small, u = s.pair.top.small, r2 = 2200, up = 1 + u.gm * r2;
  // by hand: the lower valve sees r2 and, above it, what the output node shows, (1 + gm2 r2) times over; so does the output
  const z = up / (1 / u.ra + 1 / 470000), out = 1 / (1 / u.ra + up / (r2 + a.ra));
  near(ev.stages[0].gain, -a.mu * z / (a.ra + r2 + z), 1e-12, 'gain'); near(ev.stages[0].zout, out, 1e-12, 'output impedance');
  near(ev.stages[0].supply, s.vk + s.va + s.ia * r2 + s.pair.top.va, 1e-12, 'one current through both, and the supply it needs');
  assert.ok(Math.abs(B.plateCurrent(s.tube, s.pair.top.va, -s.ia * r2) / s.ia - 1) < 1e-9, 'the top valve passes it on the bias r2 makes');
  // two equal valves on equal resistors share the supply equally
  const eq = W.stagePoint(W.dcOf(copy(designs['kennedy-45']).stages[0], env.modules, tubes, designs['kennedy-45']), 320, 0);
  near(eq.top.va, eq.va, 1e-9, 'half each'); near(eq.vk + eq.va + eq.ia * 1000 + eq.top.va, 320, 1e-9, 'and all of it');
  // ngspice on the netlist the app writes (2026-12-21), both amplifiers, and the output taken from the lower plate instead
  const plate = copy(designs['kennedy-45']); plate.stages[0].load.params.out = 'plate';
  for (const [d, rows] of [[designs['jelabs-srpp-2a3'], [[0.5, -50.63, -76.22], [2, -38.03, -51.81], [5.5, -24.72, -31.22]]], [designs['kennedy-45'], [[0.73, -42.71, -63.58], [3, -30.27, -38.69]]], [plate, [[0.73, -42.95, -62.87], [3, -30.82, -37.79]]]]) {
    const c = Ds.toChain(d, tubes); B.evaluate(c);
    for (const [v, h2, h3] of rows) { const q = B.distortionAt(c, v); assert.ok(Math.abs(db(q.h2) - h2) < 0.1 && Math.abs(db(q.h3) - h3) < 0.1, `${d.id} ${v} V: H2 ${db(q.h2)}, H3 ${db(q.h3)}`); }
  }
  // the ripple of its rail, .ac with 1 V on it: from the top cathode and from the lower plate
  const hum = d => { const c = Ds.toChain(d, tubes); B.prepare(c); return Sup.hum(c, c.stages.map((x, k) => ({ v_rms: k === 0 ? 1 : 0 })), 1000, B).total_rms; };
  near(hum(designs['kennedy-45']), 0.044081, 1e-3, 'ripple'); near(hum(plate), 0.034608, 1e-3, 'ripple, lower plate');
  // from the parts, JE Labs' marks: 1.6 V on the cathode, 300 V at the top plate
  const sp = W.solvePoints(designs['jelabs-srpp-2a3'], env); near(sp.rows[0].vk, 1.68, 0.01, 'cathode'); near(sp.rails.driver.v, 299.1, 0.002, 'top plate');
  // a grid wired to it sits at the top cathode, and the solver agrees
  const w = copy(designs['kennedy-45']); w.stages[0].couple = { use: 'direct-coupling' }; w.stages[1] = { label: 'Out', tube: '6sn7gta', va_v: 120, ia_mA: 4, bias: { use: 'cathode-r', params: { r_ohm: 40000 } }, load: { use: 'cathode-output' }, feed: 'driver' };
  const cw = Ds.toChain(w, tubes); B.prepare(cw); near(cw.stages[1].vin, cw.stages[0].vk + cw.stages[0].va + 1.3, 1e-6, 'the next grid'); near(W.liftOf(w, 1, tubes), cw.stages[1].vin, 1e-9, 'liftOf');
  // the top cathode against its heater: over the 6SL7's 90 V with the heaters on the ground, inside it with them lifted
  const st = copy(designs['jelabs-srpp-2a3']), hk = r => W.stress(r, env).filter(x => x.role === 'valve on top' && x.rating === 90)[0];
  assert.equal(hk(st).level, 'ok'); delete st.stages[0].heater.lift_v; assert.equal(hk(st).level, 'fail'); assert.match(hk(st).words, /lift the heater supply half way/);
});
// a 2A3 into a loudspeaker by parafeed: a 40 H choke on the plate, 5.6 µF into a 3500 : 8 Ω transformer of 37 H
const para2a3 = more => { const d = { format: 2, id: 'para-2a3', type: 'power', input: { use: 'input-volume' }, load: { ohms: 8 }, supplies: [{ id: 'b', rail: 'B+', v: 300 }], stages: [{ label: 'Output', tube: '2a3', va_v: 239.794, ia_mA: 57.339, feed: 'b',
  bias: { use: 'cathode-rc', params: { r_ohm: 750, c_uF: 100 } }, load: { use: 'choke-load', params: { l_h: 40, dcr_ohm: 300 } }, couple: { use: 'parafeed-output', params: { c_uF: 5.6, ratio: 20.9, rp_ohm: 140, rs_ohm: 0.32, lp_h: 37 } } }] }; if (more) more(d.stages[0]); return d; };
test('E25: parafeed, a capacitor into a transformer that carries no DC (DHTRob\'s 76 and 6N6P line stages)', () => {
  const W = require(path.join(ROOT, 'app', 'work.js')), copy = o => JSON.parse(JSON.stringify(o)), db = x => 20 * Math.log10(x), par = (a, b) => a * b / (a + b);
  const d = designs['dhtrob-76-parafeed'], ch = Ds.toChain(d, tubes), ev = B.evaluate(ch), s = ch.stages[0], q = s.small, n = 11.6;
  // by hand: the plate sees the copper and n² times the 470 Ω beside the 47 kΩ, beside the current source's own megohm
  const sec = par(470, 47000), refl = 1220 + n * n * (8 + sec), R = par(refl, 1e6), step = n * sec / refl;
  near(ev.stages[0].gain, -q.mu * R / (q.ra + R) * step, 1e-9, 'gain'); near(ev.stages[0].zout, par((par(q.ra, 1e6) + 1220) / (n * n) + 8, 470), 1e-9, 'output impedance');
  // the bottom, by hand: a second-order high-pass, for the valve and its source as one resistance
  const e = ev.lowElements.find(x => x.kind === 'para'), F = B.paraFit(par(q.ra, 1e6) + 1220, refl - 1220, 290, 2.2e-6);
  near(ev.lf, F.f3, 1e-4, 'corner'); near(e.peak.db, F.db, 0.01, 'hump'); near(e.peak.hz, F.hz, 0.03, 'and where it stands');
  // the hump is highest at l / (rs rl), and paraCap keeps it under a decibel on the side whose corner is low enough
  const hump = (rs, rl, l, c) => B.paraFit(rs, rl, l, c).db, rs = 1200, rl = 17000, worst = 300 / (rs * rl);
  assert.ok(hump(rs, rl, 300, worst) > hump(rs, rl, 300, worst / 2) && hump(rs, rl, 300, worst) > hump(rs, rl, 300, worst * 2));
  near(hump(rs, rl, 300, B.paraCap(rs, rl, 300)), 0.688, 1e-3, 'the small one'); assert.ok(B.paraCap(rs, rl, 300) < worst, 'after a valve of low resistance the small one goes low enough');
  near(hump(8500, 63700, 290, B.paraCap(8500, 63700, 290)), 0.688, 1e-3, 'the large one'); assert.ok(B.paraCap(8500, 63700, 290) > 290 / (8500 * 63700), 'after one of high resistance only the large one does');
  // ngspice on the netlist the app writes (2026-12-21): distortion, the response at the bottom, the ripple of the rail
  const stage = f => { const c = copy(d); f(c.stages[0]); return c; }, open = x => { x.bias = { use: 'cathode-r', params: { r_ohm: 560 } }; };
  const low = [3, 5, 8, 12, 20], runs = [
    ['as drawn', d, -47.30, -41.29, [-10.52, -0.83, 2.11, 1.22, 0.47], 0.000545, 1.1702],
    ['an open 560 Ω in the cathode, the transformer back on it', stage(open), -47.37, -41.36, [-10.52, -0.79, 2.15, 1.23, 0.47], 0.001218, 1.1607],
    ['the same, the transformer on the ground', stage(x => { open(x); x.couple.params.to = 'ground'; }), -48.34, -42.37, [-11.51, -4.80, -1.54, -0.54, -0.16], 0.001112, 1.0235],
    ['a 22 kΩ plate resistor', stage(x => { open(x); x.load = { use: 'resistor-load', params: { r_ohm: 22000 } }; }), -41.51, -34.34, [-10.41, 1.01, 3.87, 1.82, 0.65], 0.03302, 0.7103],
    ['a second 76 on top, out of its cathode', stage(x => { x.load = { use: 'srpp-load', params: { r_ohm: 560 } }; open(x); }), null, null, null, 0.04238, 0.6544],
    ['and out of the lower plate', stage(x => { x.load = { use: 'srpp-load', params: { r_ohm: 560, out: 'plate' } }; open(x); }), -42.24, -34.92, [-10.41, 1.32, 4.19, 1.92, 0.67], 0.03842, 0.6338]];
  for (const [what, x, h1, h25, resp, rip, gain] of runs) {
    const c = Ds.toChain(x, tubes), r = B.evaluate(c); near(Math.abs(r.gain), gain, 1e-3, what + ', gain');
    if (h1) for (const [v, h2] of [[1, h1], [2.5, h25]]) assert.ok(Math.abs(db(B.distortionAt(c, v).h2) - h2) < 0.03, `${what}, ${v} V: H2 ${db(B.distortionAt(c, v).h2)}`);
    if (resp) low.forEach((f, i) => assert.ok(Math.abs(10 * Math.log10(B.lowGain2(r.lowElements, f)) - resp[i]) < 0.02, `${what}, ${f} Hz: ${10 * Math.log10(B.lowGain2(r.lowElements, f))}`));
    near(Sup.hum(c, [{ v_rms: 1 }], 1000, B).total_rms, rip, 2e-3, what + ', ripple');
  }
});
test('E25: a parafeed output stage: a choke on the plate, the cathode\'s capacitor and the parafeed one together', () => {
  const db = x => 20 * Math.log10(x), low = [3, 5, 8, 12, 20, 50];
  for (const [what, d, resp] of [['the transformer on the ground', para2a3(), [-29.70, -11.75, -2.49, 0.83, 1.12, 0.24]], ['back on the cathode', para2a3(s => { s.couple.params.to = 'cathode'; }), [-31.71, -13.57, 0.39, 2.37, 1.24, 0.22]],
    ['back on a cathode with 100 Ω of it open', para2a3(s => { s.couple.params.to = 'cathode'; s.bias.params = { r_ohm: 650, r_open_ohm: 100, c_uF: 100 }; }), [-31.85, -15.87, -1.30, 1.99, 1.06, 0.19]],
    ['a current source for the choke', para2a3(s => { s.couple.params.to = 'cathode'; s.load = { use: 'ccs-load', params: { r_dyn_ohm: 200000 } }; }), [-20.29, -10.77, -2.19, 1.41, 1.00, 0.18]]]) {
    const c = Ds.toChain(d, tubes), r = B.evaluate(c);
    low.forEach((f, i) => assert.ok(Math.abs(10 * Math.log10(B.lowGain2(r.lowElements, f)) - resp[i]) < 0.02, `${what}, ${f} Hz: ${10 * Math.log10(B.lowGain2(r.lowElements, f))}`));
    assert.equal(r.lowElements.length, 1, 'one element for the stage: its parts cannot be told apart at the bottom');
    if (r.stages[0].kind === 'triode' && d.stages[0].load.use === 'choke-load') for (const [v, h2, h3] of [[1, -45.47, -71.02], [4, -32.71, -46.03]]) { const q = B.distortionAt(c, v); assert.ok(Math.abs(db(q.h2) - h2) < 0.03 && Math.abs(db(q.h3) - h3) < 0.05, `${what}, ${v} V: ${db(q.h2)}, ${db(q.h3)}`); }
  }
  // the output tap picks the ratio there too
  const t = para2a3(s => { s.couple.params.taps = [{ id: '8', ratio: 20.9, rs_ohm: 0.32 }, { id: '16', ratio: 14.8, rs_ohm: 0.64 }]; s.couple.params.tap = '8'; }), g = tap => { const c = Ds.toChain(t, tubes, { tap }); B.prepare(c); return c.stages[0].couple.ratio; };
  assert.deepEqual([g('8'), g('16')], [20.9, 14.8]);
});
test('E5: a choke beside a load is a reactance: it hardly moves the middle of the band', () => {
  // DHTRob's 26 on its choke, against ngspice (2026-12-21): H2 −84.76 dB at 1 V and −76.80 at 2.5 V
  const c = Ds.toChain(designs['dhtrob-replique'], tubes), db = x => 20 * Math.log10(x); B.evaluate(c);
  for (const [v, h2] of [[1, -84.76], [2.5, -76.80]]) assert.ok(Math.abs(db(B.distortionAt(c, v).h2) - h2) < 0.03, `${v} V: ${db(B.distortionAt(c, v).h2)}`);
  const s = c.stages[0], X = TAU * 1000 * s.load.l; near(s.R, s.rNext * X / Math.hypot(s.rNext, X), 1e-12, 'load');
});
test('Millett\'s Jonokuchi: the 6EM7\'s two halves, against what the author measured and against ngspice', () => {
  const c = Ds.toChain(designs['millett-jonokuchi'], tubes), r = B.evaluate(c), db = x => 20 * Math.log10(x), thd = (v, z) => { const k = Ds.toChain(designs['millett-jonokuchi'], tubes, z ? { loadOhms: z } : {}); B.evaluate(k); return 100 * B.distortionAt(k, v).thd; }, par = (a, b) => a * b / (a + b);
  // the plate sees the 100 Ω that stays across the secondary beside the loudspeaker, and the part of the cathode resistor left open
  near(c.stages[1].R, 280 + 31.6 * 31.6 * (par(100, 8) + 0.3), 1e-9, 'load'); assert.equal(c.stages[1].rk_ac, 330);
  // measured: 1.3 % at 1 W, 0.28 % at 1 V into 150 Ω and 0.5 % into 32 Ω, each with 10 Ω beside the headphones
  near(thd(Math.sqrt(8)), 1.3, 0.05, '1 W'); near(thd(1, par(150, 10)), 0.28, 0.25, '150 Ω'); near(thd(1, par(32, 10)), 0.5, 0.15, '32 Ω');
  // ngspice on the netlist the app writes (2026-12-21)
  for (const [v, h2, h3] of [[0.5, -53.33, -72.22], [2.72, -40.65, -41.62]]) { const q = B.distortionAt(c, v); assert.ok(Math.abs(db(q.h2) - h2) < 0.25 && Math.abs(db(q.h3) - h3) < 0.05, `${v} V: H2 ${db(q.h2)}, H3 ${db(q.h3)}`); }
  assert.ok(r.maxOut.p > 2.2 && r.maxOut.p < 3, `${r.maxOut.p} W before the grid`);
});

// ---------------------------------------------------------------- E28: a follower after a line stage's last valve
test('E28: a follower wired straight to a plate, its capacitor after it: Bartola\'s UV-201a line stage', () => {
  const ch = Ds.toChain(designs['bartola-uv201a'], tubes), r = B.evaluate(ch), [g, f] = ch.stages, par = (a, b) => a * b / (a + b);
  assert.ok(B.isDirect(g) && f.kind === 'follower' && f.couple.c_uF === 0.22 && f.couple.rg === 510000);
  // by hand: a MOSFET's gate takes nothing, so the 01A sees the gyrator's own megohm, with its 25 Ω of filament bias open
  near(Math.abs(r.stages[0].gain), g.small.mu * 1e6 / (g.small.ra + 1e6 + (g.small.mu + 1) * 25), 1e-9, 'gain at the plate');
  assert.equal(r.zout, 20, 'the follower\'s own');
  assert.equal(r.lowElements.length, 1); assert.equal(r.lowElements[0].stage, 1);
  near(r.lf, 1 / (2 * Math.PI * 0.22e-6 * (20 + par(510e3, 100e3))), 1e-6, 'the only corner is the capacitor after it');
  // ngspice, .ac on the netlist the bench writes
  for (const [hz, db] of [[1.995, -12.966], [3.981, -7.575], [7.943, -3.396], [15.849, -1.132], [31.623, -0.313]]) near(10 * Math.log10(B.lowGain2(r.lowElements, hz) / B.lowGain2(r.lowElements, 1000)), db, 0.003, hz + ' Hz');
});

// ---------------------------------------------------------------- E34: a step-up transformer at the input
const stepped = (id, use, params) => { const d = JSON.parse(JSON.stringify(designs[id])); d.input = { use, params }; return d; };
// a large mu-metal type (the LL7903's figures) at 1 : n
const turns = (n, more) => Object.assign({ ratio: n, rp_ohm: 448 / n / n, rs_ohm: 500, lp_h: 340 / n / n, ll_mH: 6.4, cs_pF: 615, rz_ohm: 0, cz_pF: 0, v50_v: 39 / n }, more);
test('E34: the first grid gets the source\'s volts times the turns, through the source and the copper times the turns squared', () => {
  const plain = Ds.toChain(stepped('jelabs-45-se', 'input-grid-leak', { r_ohm: 100000 }), tubes, { sourceOhms: 600 }), r0 = B.evaluate(plain);
  const c = Ds.toChain(stepped('jelabs-45-se', 'input-transformer', turns(4, { r_ohm: 100000 })), tubes, { sourceOhms: 600 }), r = B.evaluate(c), z = 16 * (600 + 28) + 500, up = 4 * 1e5 / (1e5 + z);
  near(r.step.z, z, 1e-12, 'what drives the grid'); near(r.gain / r0.gain, up, 1e-12, 'gain'); near(r0.maxIn.vinPk / r.maxIn.vinPk, up, 1e-9, 'so much less in for the same clip'); near(r.maxOut.vrms, r0.maxOut.vrms, 1e-9, 'and the same out');
  const v = 0.7 * r.maxOut.vrms, a = B.distortionAt(c, v), b = B.distortionAt(plain, v); near(a.thd, b.thd, 1e-9, 'distortion'); near(a.alone[0].vinPk, b.alone[0].vinPk, 1e-9, 'the first valve swings as far'); near(a.vinRms * up, b.vinRms, 1e-9, 'from less');
  // past the clip the grid's current meets that resistance, as it does the source's own without one
  near(B.gridSourceR(c, 0), 1 / (1 / z + 1e-5) + (c.stages[0].rgs || 0), 1e-12, 'at the grid');
  // the noise of it: the resistance at the grid; behind a volume control half way, a quarter of the two together
  const hiss = (use, p) => { const q = Ds.toChain(stepped('jelabs-45-se', use, p), tubes, { sourceOhms: 100 }); B.prepare(q); return B.hiss(q).rows[0]; }, z1 = 16 * 128 + 500; const w = hiss('input-transformer', turns(4)); assert.equal(w.who, 'step'); near(w.ohms, z1, 1e-12, 'open'); near(hiss('input-transformer-volume', turns(4, { r_ohm: 50000 })).ohms, (50000 + z1) / 4, 1e-12, 'with a volume control');
});
test('E34: its two ends: the inductance against the source, the leakage and the windings\' capacitance against the turns', () => {
  // the transformer alone, its secondary open but for a damper: a second-order low-pass, by hand
  for (const [n, rs, rz, cz] of [[2, 600, 30000, 400], [4, 100, 0, 0], [8, 100, 10000, 1000]]) {
    const ch = { source: { rsrc: rs, step: { n, rp: 448 / n / n, rs: 500, lp: 340 / n / n, ll: 0.0064, cs_pF: 615, rz, cz_pF: cz } }, stages: [], load: { ohms: 1e12 } }, R = n * n * rs + 948;
    for (const f of [1000, 20000, 50000, 80000, 200000]) {
      const w = TAU * f, C = 615e-12, q = rz ? w * cz * 1e-12 : 0, g = rz ? q * q * rz / (1 + q * q * rz * rz) : 0, bz = rz ? q / (1 + q * q * rz * rz) : 0, G = 1e-12 + g, S = w * C + bz, X = w * 0.0064;   // 1 + (R + jX)(G + jS)
      const h = B.highGain(ch, f); near(Math.hypot(h[0], h[1]), n / Math.hypot(1 + R * G - X * S, R * S + X * G), 1e-9, `1 : ${n} at ${f} Hz`);
    }
    const e = B.lowElements(ch)[0]; assert.equal(e.stage, -1); near(e.fc, (rs + 448 / n / n) / (TAU * 340 / n / n), 1e-12, 'the bottom');
  }
  // the LL7903's sheet: from 600 Ω at 1 : 2 with 30 kΩ and 400 pF across it, within 0.5 dB to 70 kHz; the bench is 0.6 down there
  const m = modules['input-transformer']; const at = f => { const ch = { source: { rsrc: 600, step: { n: 2, rp: 112, rs: 500, ll: 0.0064, cs_pF: 615, rz: 30000, cz_pF: 400 } }, stages: [], load: { ohms: 1e12 } }, h = B.highGain(ch, f), g = B.highGain(ch, 1000); return 20 * Math.log10(Math.hypot(...h) / Math.hypot(...g)); };
  for (const f of [5000, 20000, 40000, 60000]) assert.ok(Math.abs(at(f)) < 0.5, `${f} Hz: ${at(f)} dB`); assert.ok(Math.abs(at(70000)) < 0.6, `70 kHz: ${at(70000)} dB`); assert.ok(m.checks.length >= 2);
  // the LL1922's sheet, from 600 Ω into 47 kΩ: 1 dB down at 50 kHz at 1 : 4, 2 dB at 35 kHz at 1 : 8; the LL1676's into 10 kΩ: 3 dB at 80 kHz
  const part = (id, n, rg, f) => { const w = parts[id].brick.ways.find(x => x.ratio === n), ch = { source: { rsrc: 600, step: { n, rp: w.rp_ohm, rs: w.rs_ohm, ll: w.ll_mH / 1000, cs_pF: w.cs_pF, rg } }, stages: [], load: { ohms: 1e12 } }; return 20 * Math.log10(Math.hypot(...B.highGain(ch, f)) / Math.hypot(...B.highGain(ch, 1000))); };
  near(part('lundahl-ll1922', 4, 47000, 50000), -1, 0.1, 'LL1922, 1 : 4'); near(part('lundahl-ll1922', 8, 47000, 35000), -2, 0.05, 'LL1922, 1 : 8'); near(part('lundahl-ll1676', 2, 10000, 80000), -3, 0.05, 'LL1676'); assert.ok(Math.abs(part('lundahl-ll1676', 2, 10000, 40000)) < 0.5);
});
test('E34: whole amplifiers behind one, against ngspice on the netlists the app writes', () => {
  // (2026-12-25: .four at 0.7 of the clip, .ac with the volume control half way)
  const db = x => 20 * Math.log10(x);
  for (const [id, use, p, rs, out, h2, h3, low, high] of [
    ['jelabs-45-se', 'input-transformer-volume', turns(2, { r_ohm: 100000 }), 100, 3.6841, -29.97, -40.45, 35.10, 87258],
    ['jelabs-45-se', 'input-transformer-volume', turns(4, { r_ohm: 50000, rz_ohm: 3300, cz_pF: 1000 }), 100, 3.6826, -29.97, -40.46, 35.10, 33942],
    ['mayer-6cb5a-se', 'input-transformer', turns(4, { r_ohm: 47000 }), 600, 8.4940, null, null, 15.32, 33170]]) {
    const c = Ds.toChain(stepped(id, use, p), tubes, { sourceOhms: rs }), r = B.evaluate(c), q = B.distortionAt(c, 0.7 * r.maxOut.vrms, 128), what = `${id} 1 : ${p.ratio}`;
    near(q.voutRms * Math.SQRT2, out, 2e-3, what + ', out'); if (h2) { assert.ok(Math.abs(db(q.h2) - h2) < 0.12, `${what}, H2 ${db(q.h2)}`); assert.ok(Math.abs(db(q.h3) - h3) < 0.05, `${what}, H3 ${db(q.h3)}`); } near(r.lf, low, 5e-3, what + ', bottom'); near(r.hf, high, 0.015, what + ', top');
  }
});
test('E34: Ale Moglia\'s 46 into a 45 behind a 1 : 8, whose article says that just over 1 V rms drives it full', () => {
  const d = stepped('bartola-45-se', 'input-transformer', turns(8, { rz_ohm: 220000, cz_pF: 390 }));   // the schematic's values, a simulation sheet: no design of the library, but its author's figures
  Object.assign(d.stages[0], { tube: '46', va_v: 217.6, ia_mA: 30, bias: { use: 'cathode-rc', params: { r_ohm: 910, c_uF: 45, c_to: 'feed' } }, load: { use: 'interstage-transformer', params: { ratio: 1, rp_ohm: 150, rs_ohm: 145, lp_h: 45, damping_ohm: 220000 } } }); delete d.stages[0].couple; d.stages[1].va_v = 300.2;
  const c = Ds.toChain(d, tubes, { sourceOhms: 100 }), r = B.evaluate(c); assert.ok(r.maxIn.vrms > 1 && r.maxIn.vrms < 1.1, `${r.maxIn.vrms} V rms in for all of it`); near(r.step.gain * Math.abs(r.stages[0].gain), 40, 0.12, 'to the 45\'s grid: "closer to 40"'); assert.ok(r.maxOut.p > 2 && r.maxOut.p < 2.6, `${r.maxOut.p} W`); near(r.lf, 11, 0.2, 'the bottom');
});

// ---------------------------------------------------------------- E35: the top of an interstage transformer
const coupled = (id, stage, load) => { const d = JSON.parse(JSON.stringify(designs[id])); d.input = { use: 'input-grid-leak', params: { r_ohm: 100000 } }; Object.assign(d.stages[0], stage, { load: { use: 'interstage-transformer', params: load } }); delete d.stages[0].couple; return d; };
const LL2746 = { ratio: 0.5, rp_ohm: 150, rs_ohm: 580, lp_h: 45, damping_ohm: 0, ll_mH: 44, cs_pF: 360, loss_ohm: 10000 };
test('E35: a 1 : 2 interstage with one set of values, against its maker\'s sheet and against the one test published of it, to which they were fitted', () => {
  // the sheet: from 3.9 kΩ into 50 pF, 10 kΩ across half the primary (160 kΩ at the secondary): 3 dB down at 15 Hz and at 25 kHz, within 1 dB from 22 Hz to 18 kHz
  const at = (rs, CL, damp, f) => { const n = 0.5, w = TAU * f, L = 0.044 * w, k = 1e4, r = (rs + 150) / (n * n) + 580 + L * L * k / (L * L + k * k), x = L * k * k / (L * L + k * k), b = w * (360 + CL) * 1e-12; return -20 * Math.log10(Math.hypot(1 + r / damp - x * b, r * b + x / damp)); };
  assert.ok(Math.abs(at(3900, 50, 160000, 25000) - at(3900, 50, 160000, 1000) + 3) < 0.25); assert.ok(at(3900, 50, 160000, 18000) - at(3900, 50, 160000, 1000) > -1.4); near((3900 + 150) / (TAU * 45), 15, 0.05, 'the bottom');
  // the bench's own solution of that ladder, behind a valve
  const d = { format: 2, id: 'rig', type: 'power', load: { ohms: 1e9 }, input: { use: 'input-grid-leak', params: { r_ohm: 100000 } }, supplies: [], stages: [{ label: 'Driver', tube: '4p1l', va_v: 160, ia_mA: 30, bias: { use: 'filament-bias', params: { r_ohm: 15 } }, load: { use: 'interstage-transformer', params: Object.assign({}, LL2746, { cs_pF: 360 + 175, damping_ohm: 51700 }) } }] };
  const c = Ds.toChain(d, tubes, { sourceOhms: 100 }), r = B.evaluate(c), h = f => { const q = B.highGain(c, f); return 10 * Math.log10((q[0] * q[0] + q[1] * q[1]) * B.lowGain2(r.lowElements, f)); };
  // Ale Moglia's 4P1L at 160 V and 30 mA on it, 150 to 200 pF of leads, 3.23 kΩ across half the primary (read off the chart in the article of 26 January 2014)
  near(r.gain, 16, 0.12, 'gain, "approximately 16"'); for (const [f, dB] of [[20, -0.88], [30, -0.42], [50, -0.2], [100, -0.1], [5000, 0.12], [10000, 0.36], [15000, 0.62], [20000, 0.70], [22000, 0.62]]) assert.ok(Math.abs(h(f) - h(1000) - dB) < 1, `${f} Hz: ${(h(f) - h(1000)).toFixed(2)} dB, measured ${dB}`);
});
test('E35: whole amplifiers with one, against ngspice on the netlists the app writes; a record without one is as it was', () => {
  const db = x => 20 * Math.log10(x);
  for (const [what, d, out, h2, h3, low, high, peak] of [
    ['4P1L into a 45', coupled('jelabs-45-se', { tube: '4p1l', va_v: 200, ia_mA: 25, bias: { use: 'filament-bias', params: { r_ohm: 20 } } }, LL2746), 3.8769, -30.49, -47.48, 35.91, 41281, [0.68, 17811]],
    ['a 6N13S that lets it ring', coupled('jelabs-45-se', { tube: '6n13s', va_v: 100, ia_mA: 60, bias: { use: 'cathode-rc', params: { r_ohm: 300, c_uF: 470 } } }, Object.assign({}, LL2746, { loss_ohm: 0 })), 3.8686, -29.83, -45.77, 35.10, 58990, [10.69, 37649]]]) {
    const c = Ds.toChain(d, tubes, { sourceOhms: 100 }), r = B.evaluate(c), q = B.distortionAt(c, 0.7 * r.maxOut.vrms, 128); near(q.voutRms * Math.SQRT2, out, 3e-3, what + ', out'); assert.ok(Math.abs(db(q.h2) - h2) < 0.15 && Math.abs(db(q.h3) - h3) < 0.25, `${what}: ${db(q.h2)}, ${db(q.h3)}`);
    near(r.lf, low, 0.012, what + ', bottom'); near(r.hf, high, 0.01, what + ', top'); assert.ok(Math.abs(r.highPeak.db - peak[0]) < 0.05, `${what}: ${r.highPeak.db} dB up`); near(r.highPeak.hz, peak[1], 0.02, what + ', where');
  }
  for (const id of ['plinth-45', 'millett-300b-se', 'mayer-6cb5a-se']) { const c = Ds.toChain(designs[id], tubes), r = B.evaluate(c); assert.ok(!c.stages.some(B.hasTop) && r.highPeak === null && r.highMissing.some(x => /leakage/.test(x)), `${id}: what its record does not have is said, not guessed`); }
});
