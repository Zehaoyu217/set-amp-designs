/* Supplies (PLAN Phase 3 acceptance): the time-stepped rectifier and ladder (E2) against a valve's sheet, against the
   same ladder by hand, and against Plinth 45's record; ripple carried to hum (E3); filament supplies (E6); heat (E7).
   Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const S = require(path.join(ROOT, 'app', 'supply.js'));
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
const M = require(path.join(ROOT, 'app', 'modules.js'));
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), designs = by(D.designs), modules = by(D.modules);
Ds.setModules(modules);
M.setParts(by(D.parts));

const db = r => 20 * Math.log10(r);
const GZ34 = read('data/parts/gz34.json');
const capRows = p => p.rectifier.typical.filter(r => r.input === 'capacitor' && Number.isFinite(r.z_ohm));
const law = S.fitValveLaw(capRows(GZ34), 50).law;
// Plinth 45's B+ as its record gives it
const plinth = { hz: 60, wave: 'ct', v_rms: 300, r_ohm: 100, rect: law,
                 ladder: [{ c_uF: 10 }, { l_h: 10, dcr_ohm: 160 }, { c_uF: 100 }, { l_h: 10, dcr_ohm: 160 }, { c_uF: 100 }], load: { mA: 90, cc: true } };

test('a valve rectifier\'s law, fitted to its sheet\'s first row, lands within 2 % on every other row (GZ34)', () => {
  const f = S.fitValveLaw(capRows(GZ34), 50);
  assert.equal(f.rows.length, 6);
  for (const r of f.rows) assert.ok(Math.abs(r.err) < 0.02, `${r.v_ac_rms} V row: sheet ${r.sheet} V, model ${r.model.toFixed(1)} V`);
  assert.ok(f.law.drop_v > 5 && f.law.drop_v < 30, `drop at 250 mA ${f.law.drop_v} V`);
});

test('ripple node to node agrees with the same ladder solved by hand, within 1 dB (three ladders)', () => {
  const ladders = {
    'C-L-C': [{ c_uF: 22 }, { l_h: 5, dcr_ohm: 100 }, { c_uF: 47 }],
    'C-L-C-L-C (Plinth 45)': plinth.ladder,
    'C-R-C-L-C, unequal': [{ c_uF: 47 }, { r_ohm: 1000 }, { c_uF: 100 }, { l_h: 8, dcr_ohm: 220 }, { c_uF: 220 }]
  };
  for (const [name, lad] of Object.entries(ladders)) {
    const cfg = Object.assign({}, plinth, { ladder: lad, load: { mA: 60, cc: true } }), r = S.ladder(cfg), h = S.hand(cfg, r.load.i);
    assert.ok(r.settled, `${name}: the periodic steady state was not reached`);
    for (let k = 1; k < r.nodes.length; k++) {
      const model = db(r.nodes[k].rip_pk / r.nodes[0].rip_pk), hand = db(h.gain[k]);
      assert.ok(Math.abs(model - hand) < 1, `${name}, C1 to C${k + 1}: stepped ${model.toFixed(2)} dB, hand ${hand.toFixed(2)} dB`);
    }
  }
});

test('the steady state does not depend on how long the switch-on ran', () => {
  const a = S.ladder(Object.assign({}, plinth, { minCycles: 10 })), b = S.ladder(Object.assign({}, plinth, { minCycles: 40 }));
  a.nodes.forEach((n, k) => {
    assert.ok(Math.abs(n.dc / b.nodes[k].dc - 1) < 1e-6, `C${k + 1} DC ${n.dc} against ${b.nodes[k].dc}`);
    assert.ok(Math.abs(n.rip_pk / b.nodes[k].rip_pk - 1) < 1e-3, `C${k + 1} ripple ${n.rip_pk} against ${b.nodes[k].rip_pk}`);
  });
});

test('ripple on C1 sits under I / (2fC) and within 40 % of it', () => {
  const r = S.ladder(plinth), h = S.hand(plinth, r.load.i), pp = r.nodes[0].pp;
  assert.ok(pp < h.bound_pp && pp > 0.6 * h.bound_pp, `C1 ${pp.toFixed(1)} V pp, bound ${h.bound_pp.toFixed(1)} V`);
});

test('Plinth 45 against its record: highest voltage within 2 % of 420 V, B+ near 310 V or explained, hum by the hand method', () => {
  const res = M.runChecks(modules['bplus-supply'], { designs, tubes });
  const one = re => res.find(r => re.test(r.label));
  const hv = one(/highest voltage/);
  assert.equal(hv.verdict, 'agrees');
  assert.ok(Math.abs(hv.model / 420 - 1) < 0.02, `highest ${hv.model} V`);
  const bp = one(/B\+ at 90 mA/);
  assert.ok(bp.verdict === 'agrees' || bp.note, `B+ ${bp.model} V differs from 310 V with no note`);
  const hum = one(/hum at the 32/);
  assert.equal(hum.verdict, 'agrees', `hand-method hum ${hum.model}`);
  assert.ok(hum.model > 1.4e-6 && hum.model < 2.6e-6, `hand-method hum ${(hum.model * 1e6).toFixed(2)} µV against "about 2 µV"`);
  assert.equal(one(/GZ34/).verdict, 'agrees');
});

test('a design\'s supply tree: voltages, the hum at the jack, heat per box and the highest voltage', () => {
  const t = M.supplyTree(designs['plinth-45'], { tubes });
  const b = t.supplies.bplus;
  assert.ok(b.modelled && b.v > 300 && b.v < 345, `B+ ${b.v}`);
  assert.ok(b.ripple_rms > 1e-5 && b.ripple_rms < 2e-4, `ripple on the last capacitor ${b.ripple_rms}`);
  assert.ok(t.supplies['c3g-feed'].v < b.v, 'the C3g feed sits below B+');
  assert.ok(t.hum.total_rms > 1e-6 && t.hum.total_rms < 6e-6, `hum ${(t.hum.total_rms * 1e6).toFixed(2)} µV`);
  assert.equal(t.hum.missing, false);
  assert.ok(t.heat.boxes['power box'] > 5 && t.heat.boxes.amplifier > 20, JSON.stringify(t.heat.boxes));
  assert.ok(Math.abs(t.highest.v / 424.26 - 1) < 0.01, `highest ${t.highest.v}`);
});

// swapping one filament regulator for another moves the heat between parts, not out of the amplifier: both drop the raw
// supply to the filament at the same current, and one regulator per valve means two in a stereo amplifier
test('a filament supply counts every regulator it stands for, whichever regulator it is, and says its headroom', () => {
  const d = JSON.parse(JSON.stringify(designs['plinth-45']));
  const col = M.supplyTree(d, { tubes }).supplies['fil-45'];
  assert.ok(Math.abs(col.heat_w - 2 * (7 - 2.5) * 1.5) < 1e-9, `Coleman heat ${col.heat_w}`);
  // headroom is counted at the low point of the raw supply's ripple (the note's rule), a little under the mean's
  const trough = col.fil.raw.trough;
  assert.ok(trough < 7 && trough > 6.8, `trough ${trough}`);
  assert.ok(Math.abs(col.margin_v - (trough - 2.5 - 3.5)) < 1e-9, `Coleman headroom past its 3.5 V ${col.margin_v}`);
  const sp = d.supplies.find(x => x.id === 'fil-45');
  sp.use = 'lm317-filament'; sp.params = { a: 1.5, filament_v: 2.5, raw_v: 7 }; delete sp.assumed;
  const lm = M.supplyTree(d, { tubes }).supplies['fil-45'];
  assert.ok(Math.abs(lm.heat_w - col.heat_w) < 1e-9, `LM317 heat ${lm.heat_w} against the Coleman's ${col.heat_w}`);
  assert.ok(Math.abs(lm.margin_v - (lm.fil.raw.trough - 2.5 - 1.25 - 3)) < 1e-9, `LM317 margin ${lm.margin_v}`);
  sp.params.raw_v = 6.5;
  assert.ok(M.supplyTree(d, { tubes }).supplies['fil-45'].margin_v < 0, 'a raw supply below filament + Vref + dropout is short');
});

test('filament supplies by hand: Coleman heat, LM317 set resistor and margin, a DC heater\'s trough', () => {
  const c = S.coleman({ a: 1.5, filament_v: 2.5, raw_v: 7, headroom_v: 2.5 });
  assert.equal(c.heat_w, 6.75); assert.equal(c.margin_v, 2);
  const l = S.lm317({ a: 1.5, filament_v: 2.5, raw_v: 8, vref_v: 1.25, dropout_v: 3 });
  assert.ok(Math.abs(l.r_ohm - 0.8333) < 1e-3); assert.equal(l.heat_w, 6.375); assert.equal(l.margin_v, 1.25);
  const h = S.dcHeater({ hz: 50, v_ac_rms: 8, r_ohm: 0.3, rect: { law: 'diode', vf_v: 0.9, r_ohm: 0, n: 2 }, c_uF: 10000, a: 0.75, v_out: 6.3, dropout_v: 0.6 });
  const peak = 8 * Math.SQRT2 - 2 * 0.9;
  assert.ok(h.raw_dc < peak && h.raw_dc > peak - 1.5, `raw ${h.raw_dc.toFixed(2)} V under ${peak.toFixed(2)} V`);
  assert.ok(h.trough_v < h.raw_dc && h.ok, `trough ${h.trough_v.toFixed(2)} V, needs ${h.need_v} V`);
});

test('every supply parameter at both ends of its range solves: settled, finite, quick', () => {
  for (const m of D.modules.filter(x => ['rectifier-ladder', 'dc-heater', 'lm317-ccs'].includes(x.model.kind))) {
    const base = M.paramsFor(m, {}), cases = [base];
    for (const q of m.params) (q.choices || [q.min, q.max]).forEach(v => cases.push(Object.assign({}, base, { [q.id]: v })));
    for (const p of cases) {
      const where = `${m.id} ${JSON.stringify(p)}`, t0 = Date.now();
      const st = M.stats(m, p, null), beh = M.behaviour(m, p, null), w = M.waves(m, p, null);
      assert.ok(st.every(x => Number.isFinite(x.v)) && w.nodes.every(n => Number.isFinite(n.dc)), where);
      assert.ok(beh.every(b => b.series.every(s => s.pts.every(pt => Number.isFinite(pt[0]) && Number.isFinite(pt[1])))), where + ': a plot point is not finite');
      if (m.model.kind === 'rectifier-ladder') assert.ok(M.simOf(m, p).settled, where + ': not settled');
      assert.ok(Date.now() - t0 < 3000, where + ': slow');
    }
  }
});

test('a supply asked for more current than it can give settles low and says so', () => {
  const m = modules['bplus-supply'], p = M.paramsFor(m, { v_ac_rms: 150, r_ohm: 400, dcr_ohm: 600, load_mA: 300 });
  const S = M.simOf(m, p);
  assert.ok(S.settled, 'not settled');
  assert.ok(S.load.i < 0.3 && S.nodes[S.nodes.length - 1].dc < 20, `gives ${(S.load.i * 1000).toFixed(0)} mA at ${S.nodes[S.nodes.length - 1].dc.toFixed(1)} V`);
  assert.ok(M.stats(m, p, null).some(x => x.label === 'current it can give'), 'no stat says the supply falls short');
  const b = modules['bias-supply'], q = M.paramsFor(b, {});
  assert.ok(M.simOf(b, q).nodes[2].dc > 80, 'the bias rail at its defaults');
  assert.ok(M.stats(b, q, null)[0].v < -80, 'a negative rail reads negative');
});

// ------------------------------------------------------------------ E12: filament ripple and noise
test('the raw filament supply gives Rod Coleman\'s Table 2.2 raw DC within 7 % for every valve in the bank, and solves for a raw voltage', () => {
  const m = modules['coleman-filament-regulator'], rw = m.model.raw;
  let n = 0;
  m.model.raw_examples.forEach(x => {
    const id = x.valves.find(v => tubes[v]); if (!id || !(x.a_rated || x.va)) return;
    const r = S.filamentRaw({ v_ac: x.v_ac, i_rated: x.a_rated || x.va / x.v_ac, reg: rw.reg, vf_v: rw.vf_v, rd_ohm: rw.rd_ohm, a: tubes[id].filament.a, c_uF: x.c_uF, r_ohm: x.r_ohm, hz: 50 });
    assert.ok(r.settled, id + ' settled');
    assert.ok(Math.abs(r.dc - x.raw_v) / x.raw_v < 0.07, `${id}: ${r.dc.toFixed(2)} V against the table's ${x.raw_v} V`);
    assert.ok(r.trough < r.dc && r.pp > 0 && r.c1_pp > r.pp, `${id}: C2 smoother than C1`);
    n++;
  });
  assert.ok(n >= 6, `${n} rows checked`);
  const b = S.filamentRaw({ raw_v: 16, a: 0.8, c_uF: 10000, r_ohm: 0.33, hz: 50 });
  assert.ok(Math.abs(b.dc - 16) < 1e-3, `solved raw ${b.dc}`);
});

test('regulators by hand: an LM317 current source, a constant-voltage regulator with and without its adjust capacitor, the Coleman within and over its limit', () => {
  const e = 0.003 / 100 * 1.25, band = [10, 10000];
  const c = S.regulator('ccs', { vref: 1.25, a: 1.5, rr_db: 80, e_ref: e, band, rip_rms: 0.05 });
  assert.ok(Math.abs(c.r_set - 1.25 / 1.5) < 1e-12 && Math.abs(c.zout - 8333.33) < 0.01, `R ${c.r_set}, Zout ${c.zout}`);
  assert.ok(Math.abs(c.ripple - 0.05 * 1e-4 / (1.25 / 1.5)) < 1e-15, `ripple current ${c.ripple}`);
  assert.ok(Math.abs(c.noise - 37.5e-6 * Math.SQRT2 / (1.25 / 1.5)) < 1e-12, `noise current ${c.noise}`);
  const v1 = S.regulator('cv', { vout: 2.5, vref: 1.25, adj: true, rr_db: 80, e_ref: e, band, rip_rms: 0.05 });
  const v0 = S.regulator('cv', { vout: 2.5, vref: 1.25, adj: false, rr_db: 80, e_ref: e, band, rip_rms: 0.05 });
  assert.equal(v1.source, 'voltage');
  assert.ok(Math.abs(v1.noise - 37.5e-6 * Math.SQRT2) < 1e-12 && Math.abs(v0.noise - 2 * v1.noise) < 1e-12, `noise ${v1.noise}, ${v0.noise}`);
  assert.ok(Math.abs(v1.ripple - 5e-6) < 1e-15 && Math.abs(v0.ripple - 1e-5) < 1e-15, `ripple ${v1.ripple}, ${v0.ripple}`);
  const ok = S.regulator('coleman', { noise_a: 7e-6, ripple_ok_pp: 0.15, raw_pp: 0.1 }), over = S.regulator('coleman', { noise_a: 7e-6, ripple_ok_pp: 0.15, raw_pp: 0.2 });
  assert.equal(ok.ripple, 0); assert.equal(ok.within, true);
  assert.equal(over.ripple, null); assert.equal(over.within, false); assert.equal(over.noise, 7e-6);
});

test('where the valve listens along its filament: a little toward the negative end, and the share each return takes', () => {
  const d = designs['plinth-45'], chain = Ds.toChain(d, tubes); const B = require(path.join(ROOT, 'app', 'bench.js')); B.prepare(chain);
  const s = chain.stages[1], c = S.filamentCentroid(B, s.tube, s.va, s.vg, 2.5);
  assert.ok(c < 0 && c > -0.05, `45 centroid ${c}`);
  // emission that does not change along the filament listens at its middle
  const flat = { plateCurrent: (p, va, vg) => 1e-3 * (va / 10 + vg) + 0.05 };
  assert.ok(Math.abs(S.filamentCentroid(flat, {}, 250, -50, 2.5)) < 1e-9);
  assert.ok(Math.abs(S.filamentShare(-0.02, 'plus') - 0.52) < 1e-12 && Math.abs(S.filamentShare(-0.02, 'minus') - 0.48) < 1e-12 && Math.abs(S.filamentShare(-0.02, 'centre') - 0.02) < 1e-12);
});

test('filament ripple and noise to the output by hand: current and voltage sources, a bias resistor in the loop, two stages', () => {
  const B = { stageGain: s => s.g };
  const chain = { stages: [{ small: { mu: 9 }, g: -8 }, { small: { mu: 3 }, g: 0.5 }] };
  const f0 = { source: 'current', rip: 0, noise: 7e-6, r_fil: 17, r_ret: 20, share: 0.46 };
  const f1 = { source: 'voltage', rip: 5e-6, noise: 53e-6, r_fil: 1.6, r_ret: 0, share: 0.51 };
  const H = S.filamentHum(chain, [f0, f1], B);
  const out0 = 7e-6 * (20 + 0.46 * 17) * 8 * (10 / 9) * 0.5, out1 = 53e-6 * 0.51 * 0.5 * (4 / 3);
  assert.ok(Math.abs(H.rows[0].noise_at.out - out0) < 1e-15, `stage 1 noise ${H.rows[0].noise_at.out} against ${out0}`);
  assert.ok(Math.abs(H.rows[1].noise_at.out - out1) < 1e-15, `stage 2 noise ${H.rows[1].noise_at.out} against ${out1}`);
  assert.ok(Math.abs(H.noise_rms - Math.hypot(out0, out1)) < 1e-15, 'noise adds as powers');
  assert.ok(Math.abs(H.ripple_rms - 5e-6 * 0.51 * 0.5 * (4 / 3)) < 1e-15, 'ripple adds as magnitudes');
  assert.ok(Math.abs(H.rows[0].noise_at.v_ret - 7e-6 * 20) < 1e-15, 'the bias resistor carries the whole loop current');
  assert.ok(S.filamentHum(chain, [{ missing: true, label: 'x' }, null], B).missing.length === 1);
});

test('Plinth 45: the Coleman, an LM317 current source and a constant-voltage regulator give the filament noise the hand figures give', () => {
  const base = designs['plinth-45'], run = use => {
    const d = JSON.parse(JSON.stringify(base)); d.supplies.find(x => x.id === 'fil-45').use = use; return M.supplyTree(d, { tubes }).hum;
  };
  const col = run('coleman-filament-regulator'), lm = run('lm317-filament'), cv = run('cv-filament');
  const r = col.filament.rows[0], k = r.to_out * r.share * r.r_fil;
  assert.equal(r.ret, 'plus'); assert.equal(r.ret_assumed, true); assert.equal(r.r_ret, 0);
  assert.ok(Math.abs(col.noise_rms - 7e-6 * k) < 1e-15, `Coleman ${col.noise_rms}`);
  assert.ok(Math.abs(lm.noise_rms - 37.5e-6 * Math.SQRT2 / (1.25 / 1.5) * k) / lm.noise_rms < 1e-9, `LM317 ${lm.noise_rms}`);
  assert.ok(Math.abs(cv.noise_rms - 37.5e-6 * Math.SQRT2 / r.r_fil * k) / cv.noise_rms < 1e-9, `constant voltage ${cv.noise_rms}`);
  assert.ok(col.noise_rms < cv.noise_rms && cv.noise_rms < lm.noise_rms, 'quietest to noisiest: Coleman, constant voltage, LM317');
  assert.ok(Math.abs(col.bplus_rms - lm.bplus_rms) < 1e-15 && Math.abs(lm.bplus_rms - cv.bplus_rms) < 1e-15, 'the B+ hum does not move');
  assert.equal(col.filament_rms, 0);
  assert.ok(lm.filament_rms > 0 && Math.abs(lm.total_rms - lm.bplus_rms - lm.filament_rms) < 1e-15, 'hum is B+ and filament together');
});

test('filament bias hands the regulator\'s whole noise current to the cathode through its resistor (Bartola 71A)', () => {
  const r = M.supplyTree(designs['bartola-71a'], { tubes }).hum.filament.rows[0];
  assert.equal(r.ret, 'minus'); assert.equal(r.r_ret, 51); assert.equal(r.ret_assumed, false);
  assert.ok(r.noise_at.v_ret > 4 * r.share * r.noise_at.v_fil, `through Rf ${r.noise_at.v_ret} against across the filament ${r.share * r.noise_at.v_fil}`);
});

test('a Coleman fed more ripple than its note allows leaves the hum not known, and the bench figure is blank (Bartola 10Y)', () => {
  const W = require(path.join(ROOT, 'app', 'work.js'));
  const T = M.supplyTree(designs['bartola-10y'], { tubes }), F = T.hum.filament;
  assert.equal(F.unknown.length, 1); assert.equal(F.rows[0].within, false);
  assert.ok(F.rows[0].raw_pp > 0.15, `raw ripple ${F.rows[0].raw_pp}`);
  assert.ok(T.hum.noise_rms > 0, 'its noise is still the note\'s');
  const e = W.evaluate(designs['bartola-10y'], { tubes, modules, parts: by(D.parts) }, { unit: 'V', value: 1 });
  const fig = id => W.figures(e).find(x => x.id === id);
  assert.equal(fig('hum').v, null, 'hum figure blank');
  assert.ok(fig('noise').v > 0, 'noise figure shown');
});

test('every filament regulator in the library regulates at the low point of its raw ripple', () => {
  Object.values(designs).forEach(d => {
    const T = M.supplyTree(d, { tubes });
    Object.entries(T.supplies).forEach(([id, o]) => { if (o.fil && o.fil.kind !== 'crc') assert.ok(o.margin_v >= 0, `${d.id} ${id}: ${o.margin_v.toFixed(3)} V at the trough`); });
  });
});

/* #31: two figures checked by hand. */
test('by hand: the 71A\'s filament noise is the note\'s 7 µA, a current, through Rf and half the filament, times the stage\'s cathode gain', () => {
  const col = modules['coleman-filament-regulator'];
  assert.match(col.basis['model.noise_ua_rms'].quote, /7µA rms 20-20kHz/, 'the note gives a current, over the audio band');
  const T = M.supplyTree(designs['bartola-71a'], { tubes }), m = T.chain.stages[0].small;
  const i = 7e-6, Rf = 51, rFil = 5 / 0.2;
  // the regulator's current runs round the loop: across Rf whole, and along the filament, of whose voltage the cathode
  // takes about half
  const vk = i * (Rf + 0.5 * rFil);
  // a voltage at the cathode, Rf unbypassed: (µ+1) Z / (ra + Z + (µ+1) Rf), Z the plate's load: the FET stack alone (the
  // module's 1 MΩ), which hands the signal on from its own terminal, 100 Ω, to R6 510 kΩ and the next input (47 kΩ assumed)
  const Z = 1e6, next = 1 / (1 / 510e3 + 1 / 47e3);
  const out = vk * (m.mu + 1) * Z / (m.ra + Z + (m.mu + 1) * Rf) * next / (next + 100);
  assert.ok(Math.abs(T.hum.noise_rms / out - 1) < 0.02, `bench ${T.hum.noise_rms} against by hand ${out}`);
  assert.ok(out > 1.5e-3 && out < 1.9e-3, `about 1.7 mV: ${out}`);
});

test('by hand: the 10Y\'s raw ripple, from the bridge\'s conduction angle and the R-C filter after it', () => {
  const T = M.supplyTree(designs['bartola-10y'], { tubes }), raw = T.supplies['fil-10y'].fil.raw;
  const I = 1.22, C = 10000e-6, R = 2 * 0.22, f = 100;
  // the bridge charges C1 for 2θ of each half cycle: I π Rs / Vpk = sin θ − θ cos θ (Rs: winding and two diodes;
  // the winding's EMF and copper are the inputs that give the schematic's 20 V)
  const Rs = raw.r_w + 2 * 0.03, Vpk = raw.emf * Math.SQRT2 - 2 * 0.45, k = I * Math.PI * Rs / Vpk;
  let th = 0.6;
  for (let n = 0; n < 50; n++) th -= (Math.sin(th) - th * Math.cos(th) - k) / (th * Math.sin(th));
  const d = 2 * th / Math.PI, c1 = I * (1 - d) / (f * C);
  assert.ok(Math.abs(raw.c1_pp / c1 - 1) < 0.1, `C1: bench ${raw.c1_pp} against by hand ${c1}`);
  // C1's ripple as a triangle rising for d of the cycle; its first three harmonics through R and C2
  let pp = 0;
  for (let n = 1; n <= 3; n++) {
    const a = c1 * Math.abs(Math.sin(Math.PI * n * d)) / (Math.PI * Math.PI * n * n * d * (1 - d));
    pp += 2 * a / Math.hypot(1, 2 * Math.PI * n * f * R * C);
  }
  assert.ok(Math.abs(raw.pp / pp - 1) < 0.1, `C2: bench ${raw.pp} against by hand ${pp}`);
  assert.ok(raw.pp > 0.15, 'over the note\'s 100 to 150 mV for a preamp');
});

test('Rod Coleman\'s own Table 2.2 filters meet his ripple limits: preamp valves inside 150 mV, the rest inside 300 mV', () => {
  const m = modules['coleman-filament-regulator'].model, rw = m.raw, pre = ['01a', '71a', '26'], seen = [];
  m.raw_examples.forEach(x => x.valves.forEach(v => {
    const t = tubes[v]; if (!t || !t.filament) return;
    // a row without its winding's current: the module's own rule, three times the filament's
    const iR = x.a_rated || (x.va ? x.va / x.v_ac : rw.rated_x * t.filament.a);
    const q = S.filamentRaw({ v_ac: x.v_ac, i_rated: iR, reg: rw.reg, vf_v: rw.vf_v, rd_ohm: rw.rd_ohm, a: t.filament.a, c_uF: x.c_uF, r_ohm: x.r_ohm, hz: 50 });
    const lim = pre.includes(v) ? m.ripple_ok_preamp_mv_pp : m.ripple_ok_power_mv_pp;
    assert.ok(q.pp * 1000 <= lim, `${v}: ${(q.pp * 1000).toFixed(0)} mV against ${lim}`);
    seen.push(v);
  }));
  assert.ok(seen.length >= 10, seen.join(' '));
  // the 801A's row, the one the 10Y design takes, is a power valve's: over the preamp limit at the 10Y's current
  const x = m.raw_examples.find(e => e.valves.includes('801a'));
  const q = S.filamentRaw({ v_ac: x.v_ac, i_rated: x.a_rated, reg: rw.reg, vf_v: rw.vf_v, rd_ohm: rw.rd_ohm, a: 1.22, c_uF: x.c_uF, r_ohm: x.r_ohm, hz: 50 });
  assert.ok(q.pp * 1000 > m.ripple_ok_preamp_mv_pp, `${q.pp}`);
});

/* #32: the supplies a design draws, modelled from its own schematics, so its hum is known; where a design does not
   describe a supply, what each mV of ripple on it gives at the output. */
test('by hand: the 300B SE\'s hum is its HT ripple through the valve\'s ra and the output transformer; the bias reference adds a bound', () => {
  const W = require(path.join(ROOT, 'app', 'work.js'));
  const e = W.evaluate(designs['bartola-300b-se'], { tubes, modules, parts: by(D.parts) }, { unit: 'W', value: 1 });
  const T = e.tree, H = T.hum, s = e.res.stages[2], L = e.chain.stages[2].load, RL = e.chain.load.ohms, ht = T.supplies.hv;
  assert.equal(H.missing, false);
  assert.ok(Math.abs(ht.v - 380) < 2, `HT ${ht.v} V, the article's 380 V`);
  // the ripple drives a current round the valve's ra, the primary's copper and the load reflected through the turns ratio
  const n = L.ratio, i = ht.ripple_rms / (s.ra + L.rp + n * n * (RL + L.rs)), hand = n * i * RL;
  assert.ok(Math.abs(H.rows[2].out / hand - 1) < 0.02, `output stage: model ${H.rows[2].out}, hand ${hand}`);
  // the reference passes the raw bias rail's ripple less its designer's "more than 100 dB": the most it can be
  const raw = T.supplies['bias-200'], ref = T.supplies['bias-reg'];
  assert.equal(ref.v, -76); assert.equal(ref.ripple_bound, true); assert.equal(H.bound, true);
  assert.ok(Math.abs(ref.ripple_rms / (raw.ripple_rms * 1e-5) - 1) < 1e-9, 'reference ripple is the raw ripple less 100 dB');
  assert.ok(H.rows[2].bias_out < 0.05 * H.total_rms, `bias share ${H.rows[2].bias_out} of ${H.total_rms}`);
  assert.ok(H.total_rms > 2e-6 && H.total_rms < 8e-6, `hum ${H.total_rms} V`);
  // nearly choke-input, its first capacitor rises toward the winding's peak before the valves draw
  assert.ok(Math.abs(T.highest.v) > 600, `highest ${T.highest.v} V`);
});

test('the 300B SE\'s damper diodes, modelled with the GZ34\'s law: solid-state diodes in their place move the HT ripple by under 2 %', () => {
  const d = JSON.parse(JSON.stringify(designs['bartola-300b-se'])), hv = d.supplies.find(x => x.id === 'hv');
  const a = M.supplyTree(d, { tubes }).supplies.hv;
  hv.params.rect = 'wolfspeed-c3d02060';   // the SiC diode the design's bias and follower supplies use
  const b = M.supplyTree(d, { tubes }).supplies.hv;
  assert.ok(b.v > a.v, `diodes drop less: ${b.v} V against ${a.v} V`);
  assert.ok(Math.abs(b.ripple_rms / a.ripple_rms - 1) < 0.02, `ripple ${b.ripple_rms} against ${a.ripple_rms}`);
});

test('a design that does not describe its HT: the hum is not known, but each mV of ripple on the HT gives what 1 mV imposed there gives', () => {
  const W = require(path.join(ROOT, 'app', 'work.js'));
  const undescribed = ['bartola-01a-gen2', 'bartola-26-gen3', 'bartola-26-gen3-gyrator', 'bartola-71a', 'bartola-eml20a', 'bartola-uv201a', 'bartola-10y'];
  undescribed.forEach(id => {
    const d = designs[id], T = M.supplyTree(d, { tubes }), H = T.hum;
    assert.equal(H.missing, true, `${id}: hum missing`);
    assert.deepEqual(H.per_mv_rails, ['HT'], `${id}: rails ${H.per_mv_rails}`);
    // the same HT with 1 mV imposed: the B+ part of its hum is the figure
    const ht = d.supplies.find(x => x.rail === 'HT').id, U = M.supplyTree(d, { tubes, rails: { [ht]: 1e-3 } }).hum;
    assert.equal(U.missing, false, `${id}: imposed`);
    assert.ok(Math.abs(U.bplus_rms / H.per_mv - 1) < 0.05, `${id}: per mV ${H.per_mv}, imposed ${U.bplus_rms}`);
    const e = W.evaluate(d, { tubes, modules, parts: by(D.parts) }, { unit: 'V', value: 1 }), f = W.figures(e);
    assert.equal(f.find(x => x.id === 'hum').v, null, `${id}: hum figure blank`);
    assert.ok(Math.abs(f.find(x => x.id === 'hum_mv').v / H.per_mv - 1) < 1e-9, `${id}: per-mV figure`);
  });
});

test('switch-on: a choke and its capacitors ring past the winding\'s peak, and resistance ahead of them stops it, as ngspice has them; with nothing drawn they rest at the peak', () => {
  // Ciuffoli's 845: 680 V, 50 µF, 8 H (36 Ω), 110 µF, 188 kΩ across it. ngspice's highest on the first capacitor (2026-12-22)
  const run = (r, load) => S.ladder({ hz: 50, wave: 'bridge', v_rms: 680, r_ohm: r, rect: { law: 'diode', vf_v: 0.97, r_ohm: 0, n: 2 }, ladder: [{ c_uF: 50 }, { l_h: 8, dcr_ohm: 36 }, { c_uF: 110 }], load });
  for (const [r, ng] of [[40, 1374.8], [135, 966.0]]) { const q = run(r, { ohm: 188000 }); assert.ok(Math.abs(q.peak.v / ng - 1) < 0.01, `${r} Ω: ${q.peak.v} V against ${ng}`); assert.ok(q.settled && q.nodes[1].dc < 962); }
  // nothing drawn at all: no period to find, and an answer all the same (a build with a supply and no valves yet)
  for (const r of [40, 135]) { const q = run(r, { mA: 0, cc: true }); assert.ok(q.settled && Math.abs(q.nodes[0].dc - q.noLoad) < 0.01 && Math.abs(q.nodes[1].dc - (680 * Math.SQRT2 - 1.94)) < 0.01, `${r} Ω: ${q.nodes[1].dc}`); }
});

test('a page\'s highest voltage is never below the peak of a winding its supplies name', () => {
  // Mayer's octal preamplifier said 325 V, its B+ in use, where the choke-input filter on its 500 V winding climbs to 700 with the valves out
  for (const d of D.designs) {
    const T = M.supplyTree(d, { tubes }); let shown = d.max_voltage.v, peak = 0, from = '';
    (T.order || []).forEach(id => { const o = T.supplies[id]; if (o.modelled && o.hv) shown = Math.max(shown, Math.abs(o.hv.v)); });
    (d.supplies || []).forEach(s => {
      const t = String(s.how || '');
      for (const m of t.matchAll(/(\d{3,4})(?:-0-\d{3})? V(?: rms)?( a side| centre-tapped| centre tap)?/g)) {
        if (!/winding|a side|taps|centre-tap/i.test(t.slice(m.index, m.index + 60))) continue;
        const v = +m[1] * (/centre-tapped|centre tap/.test(t.slice(m.index, m.index + 60)) && !/-0-|a side/.test(m[0]) ? 0.5 : 1) * Math.SQRT2;
        if (v > peak) { peak = v; from = m[0]; }
      }
    });
    assert.ok(shown >= 0.95 * peak, `${d.id}: the page says up to ${Math.round(shown)} V, and ${from} peaks at ${Math.round(peak)}`);
  }
});
