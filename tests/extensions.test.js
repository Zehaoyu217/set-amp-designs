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
