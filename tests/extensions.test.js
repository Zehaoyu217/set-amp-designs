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

test('E4: the 45 grid of Plinth 45, by hand: the C3g through the interstage against 7 pF x (1 + gain) + 4 pF', () => {
  const ch = Ds.toChain(designs['plinth-45'], tubes, {}); B.prepare(ch);
  const drv = ch.stages[0], out = ch.stages[1], L = drv.load;
  // the record's numbers: the interstage 3.5 : 1 with 690 Ω and 49 Ω of copper and 15 kΩ across its secondary
  assert.deepEqual([L.ratio, L.rp, L.rs, L.damping], [3.5, 690, 49, 15000]);
  assert.deepEqual([tubes['45'].capacitance_pF.grid_plate, tubes['45'].capacitance_pF.grid_filament], [7, 4]);
  // the driver's plate resistance at its operating point, referred through the windings; SPEC's 190 Ω left out the
  // copper (690 / 3.5² + 49 = 105 Ω) and took a lower plate resistance than the C3g has at 200 V and 13 mA
  const rs = 1 / (1 / ((drv.small.ra + 690) / (3.5 * 3.5) + 49) + 1 / 15000);
  const a = out.small.mu * out.R / (out.small.ra + out.R);
  const cin = 4 + 7 * (1 + a), fc = 1 / (TAU * rs * cin * 1e-12);
  const r = B.evaluate(ch), e = r.highElements.find(x => x.stage === 1);
  assert.ok(a > 2.5 && a < 2.9, `the 45's gain at its plate, ${a}`);
  near(e.r, rs, 1e-9, 'source resistance');
  near(e.c_pF, cin, 1e-9, 'input capacitance');
  near(e.fc, fc, 1e-9, 'corner');
  near(r.hf, fc, 1e-6, 'one element: the corner is the amplifier\'s');
  assert.ok(r.highMissing.includes('transformer leakage inductance and winding capacitance'), 'says what it leaves out');
});

test('E4: a volume control drives the first grid from a quarter of its value; cascaded poles meet where |H|² = 1/2', () => {
  const ch = Ds.toChain(designs['bartola-26-gen3'], tubes, {});
  assert.equal(ch.source.r, 100000 / 4);
  const r = B.evaluate(ch), e = r.highElements[0];
  near(e.fc, 1 / (TAU * 25000 * e.c_pF * 1e-12), 1e-9, 'the 26 grid');
  const two = Ds.toChain(designs['bartola-01a-gen2'], tubes, {});
  assert.equal(two.source, null, 'a grid leak alone: the source is not known');
  assert.equal(B.evaluate(two).hf, null);
  // the corner of two equal first-order poles: f = fc * sqrt(sqrt(2) - 1)
  ch.stages = [ch.stages[0], Object.assign({}, ch.stages[0])];
  ch.stages[0] = Object.assign({}, ch.stages[0], { couple: { c_uF: 1, rg: 1e12 } });
  B.prepare(ch);
  const r2 = B.evaluate(ch), els = r2.highElements, f = r2.hf;
  assert.equal(els.length, 2);
  // the corner the bench reports is where the two first-order poles together lose 3 dB
  near((1 + (f / els[0].fc) ** 2) * (1 + (f / els[1].fc) ** 2), 2, 1e-6, '|H|² at the corner');
  // and for two equal poles that is fc * sqrt(sqrt(2) - 1)
  const fe = els[0].fc * Math.sqrt(Math.SQRT2 - 1);
  near(2 * Math.log(1 + (fe / els[0].fc) ** 2), Math.log(2), 1e-12, 'equal poles');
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
  const R = par(par(s.small.ra, 1e10), 1e12), e = r.highElements.find(x => x.what === 'current-source capacitance');
  near(e.fc, 1 / (TAU * R * 20e-12), 1e-9, 'corner');
  assert.equal(r.highElements.length, 1);
  near(r.hf, e.fc, 1e-6, 'the only element sets the corner');
  // a current source with no capacitance given: named, not modelled
  const r0 = B.evaluate(oneStage({ use: 'ccs-load', params: { r_dyn_ohm: 1e6 } }));
  assert.equal(r0.highElements.length, 0);
  assert.ok(r0.highMissing.includes("the active load's capacitance"));
});

test('E5: a choke: its inductance against the plate and what follows gives the low corner (ra || R) / (2 pi L)', () => {
  const ch = oneStage({ use: 'choke-load', params: { l_h: 100, dcr_ohm: 1000 } }, 100000);
  const s = ch.stages[0], r = B.evaluate(ch), e = r.lowElements.find(x => x.what === 'choke inductance');
  near(e.fc, par(s.small.ra, 100000) / (TAU * 100), 1e-9, 'corner');
  near(r.lf, e.fc, 1e-3, 'the corner, the 1000 µF cathode bypass far below it moving it by a hair');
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
  assert.ok(out('bartola-uv201a'), 'the source follower\'s figure is assumed');
  // an output transformer, or the plate behind a current source: worked out from the valve, so there is nothing to say
  for (const id of ['plinth-45', 'bartola-45-se', 'bartola-26-gen3', 'bartola-71a']) assert.equal(out(id), null, id);
});
