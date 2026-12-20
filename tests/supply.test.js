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
  assert.ok(Math.abs(col.margin_v - (7 - 2.5 - 3.5)) < 1e-9, `Coleman headroom past its 3.5 V ${col.margin_v}`);
  const sp = d.supplies.find(x => x.id === 'fil-45');
  sp.use = 'lm317-filament'; sp.params = { a: 1.5, filament_v: 2.5, raw_v: 7 }; delete sp.assumed;
  const lm = M.supplyTree(d, { tubes }).supplies['fil-45'];
  assert.ok(Math.abs(lm.heat_w - col.heat_w) < 1e-9, `LM317 heat ${lm.heat_w} against the Coleman's ${col.heat_w}`);
  assert.ok(Math.abs(lm.margin_v - (7 - 2.5 - 1.25 - 3)) < 1e-9, `LM317 margin ${lm.margin_v}`);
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
