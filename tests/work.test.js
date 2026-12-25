/* The bench's working records (PLAN Phase 5 acceptance, the parts that do not need a browser): variants in the
   link, edits and swaps that keep a record valid, the parts list by module for Plinth 45, the blank start to a
   complete chain in at most six choices, export read back by import, every module placed where it belongs, the
   point a stage starts from, and the line stage.
   Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const B = require(path.join(ROOT, 'app', 'bench.js'));
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
const M = require(path.join(ROOT, 'app', 'modules.js'));
const W = require(path.join(ROOT, 'app', 'work.js'));
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), designs = by(D.designs), modules = by(D.modules), parts = by(D.parts);
Ds.setModules(modules);
M.setParts(parts);
const env = { tubes, modules, parts }, level = { value: 0.1, unit: 'W' };
const valid = rec => M.validateDesign(Object.assign({ id: 'bench' }, rec), env);
// a blank chain as the bench builds one: the valve, its load, its most-power point, the first driver offered
function blankChain(id, ohms) {
  const t = tubes[id];
  let rec = W.blank(t, { ohms, modules });
  const ch = Ds.toChain(rec, tubes, {}); B.prepare(ch);
  const c = B.recommend(t, t.model, W.sweepOpts(ch, 0, 18)).power[0];
  rec = W.adopt(rec, 0, c);
  const rg = W.gridLeak(t), ds = W.driverSearch(tubes, c.vgSwing, rg, 9, 1.15 * W.plateSupply(rec, 0));
  while (ds.next()) { /* one plate voltage at a time */ }
  return W.withDriver(rec, ds.result()[0], rg);
}

test('a design opened in the bench evaluates as the design itself does', () => {
  for (const d of D.designs) {
    const e = W.evaluate(W.fromDesign(d), env, level), ch = Ds.toChain(d, tubes, {}), r = B.evaluate(ch);
    assert.ok(Math.abs(e.res.gainDb - r.gainDb) < 1e-9, d.id);
    assert.ok(Math.abs(e.res.maxOut.p - r.maxOut.p) < 1e-9, d.id);
  }
  const f = Object.fromEntries(W.figures(W.evaluate(W.fromDesign(designs['plinth-45']), env, level)).map(x => [x.id, x.v]));
  assert.ok(Math.abs(f.highest - 424.26) < 5 && f.hum > 0 && f.heat > 60, JSON.stringify(f));
});

test('three variants travel in a short link and come back exactly', () => {
  const a = W.fromDesign(designs['plinth-45']);
  const b = W.swap(W.setParam(a, 'stage1', 'va_v', 275), 'bias1', 'fixed-bias', modules);
  const c = W.setParam(W.fromDesign(designs['bartola-300b-se']), 'out', 'ohms', 4);
  const st = { variants: [{ name: 'A', rec: b }, { name: 'B', rec: a }, { name: 'C', rec: c }], cur: 2, level, slot: 'bias1', si: 1 };
  const text = W.encode(W.pack(st, designs)), back = W.unpack(W.decode(text), designs);
  assert.ok(text.length < 1200, `${text.length} characters`);
  assert.deepEqual(back.variants, st.variants);
  assert.equal(back.cur, 2); assert.equal(back.slot, 'bias1'); assert.equal(back.si, 1);
  // a variant built from nothing travels whole
  const blank = W.blank(tubes['45'], { ohms: 32, modules });
  assert.deepEqual(W.unpack(W.decode(W.encode(W.pack({ variants: [{ name: 'A', rec: blank }], cur: 0, level }, designs))), designs).variants[0].rec, blank);
});

test('a slot swaps only for modules with the same kind of ports, and the record stays valid', () => {
  const ids = use => W.swapsFor(modules, use).map(m => m.id);
  assert.deepEqual(ids('cathode-rc'), ['cathode-r', 'diode-bias', 'filament-bias', 'fixed-bias']);
  assert.deepEqual(ids('resistor-load'), ['ccs-load', 'choke-load']);
  assert.deepEqual(ids('input-volume'), ['input-grid-leak', 'input-transformer', 'input-transformer-volume']);
  assert.deepEqual(ids('coleman-filament-regulator'), ['crc-filament', 'cv-filament', 'lm317-filament']);
  assert.deepEqual(ids('cv-filament'), ['coleman-filament-regulator', 'crc-filament', 'lm317-filament']);
  // a C-L-C B+ swaps for the C-R-C one, never for the negative bias supply
  assert.deepEqual(ids('bplus-supply'), ['bplus-rc-supply']);
  assert.ok(!ids('bplus-rc-supply').includes('bias-supply'), 'a positive supply never swaps for the negative bias supply');
  const a = W.fromDesign(designs['plinth-45']);
  for (const [key, use] of [['bias0', 'cathode-r'], ['bias1', 'diode-bias'], ['input', 'input-grid-leak'], ['supply:fil-45', 'lm317-filament'], ['supply:fil-45', 'cv-filament'], ['supply:bplus', 'bplus-rc-supply']]) {
    const r = W.swap(a, key, use, modules);
    assert.deepEqual(valid(r), [], key);
    assert.equal(W.slotOf(r, key).slot.use, use);
    W.evaluate(r, env, level);
  }
  // a swap keeps the values both modules have; an edit is a copy, and the slot says it was changed here
  const r = W.swap(a, 'bias0', 'cathode-r', modules);
  assert.equal(W.slotOf(r, 'bias0').slot.params.r_ohm, 250);
  assert.equal(W.slotOf(a, 'bias0').slot.use, 'cathode-rc');
  const e = W.setParam(a, 'load1', 'lp_h', 40);
  assert.equal(W.slotOf(e, 'load1').slot.edited, true);
  assert.equal(W.slotOf(a, 'load1').slot.params.lp_h, 64);
});

test('a new operating point brings its cathode resistor with it', () => {
  const a = W.fromDesign(designs['plinth-45']), t = tubes['45'];
  const ch = Ds.toChain(a, tubes, {}); B.prepare(ch);
  const c = B.candidateAt(t, t.model, 275, 0.03, W.sweepOpts(ch, 1));
  const r = W.adopt(a, 1, c);
  assert.equal(r.stages[1].va_v, 275); assert.equal(r.stages[1].ia_mA, 30);
  assert.ok(Math.abs(r.stages[1].bias.params.r_ohm - Math.abs(c.vg) / 0.03) / r.stages[1].bias.params.r_ohm < 0.005);
  assert.deepEqual(valid(r), []);
});

test('Plinth 45\'s parts list: the record\'s own parts with their counts, and every supply module\'s lines', () => {
  const rec = W.fromDesign(designs['plinth-45']), groups = W.partsList(rec, env);
  const lines = groups.flatMap(g => g.lines.map(l => Object.assign({ use: g.use, where: g.where }, l)));
  // the record's parts, each once, with the author's count: per channel, per valve, one stereo attenuator, two chokes
  for (const p of designs['plinth-45'].parts) {
    const got = lines.filter(l => l.part === p.part);
    assert.equal(got.length, 1, p.part);
    assert.equal(got[0].qty, p.qty, `${p.part}: ${got[0].qty}, the record says ${p.qty}`);
  }
  assert.ok(!groups.some(g => /Also named/.test(g.name)), 'every part the record names sits on a module line');
  // every line of every supply module, counted by its rule
  const want = { 'bplus-supply': { T1: 1, V1: 1, C1: 1, 'L1, L2': 2, C2: 1, C3: 1, Rb: 1 }, 'rc-decouple': { Rd: 2, Cd: 2 }, 'coleman-filament-regulator': { FR: 2 }, 'dc-heater-regulated': { 'D1-4': 1, C1: 1, U1: 1 } };
  for (const [use, refs] of Object.entries(want)) {
    const g = groups.filter(x => x.use === use);
    assert.equal(g.length, 1, use);
    assert.deepEqual(Object.fromEntries(g[0].lines.map(l => [l.ref, l.qty])), refs, use);
  }
  assert.equal(lines.filter(l => l.part === '5ar4')[0].ref, 'V1', 'the rectifier line names the valve the supply uses');
  // the valves themselves, one per channel
  assert.deepEqual(groups[0].lines.map(l => [l.spec, l.qty]), [['C3g', 2], ['45', 2]]);
  // CSV: a header, one row per line, commas quoted
  const csv = W.csv(groups, env).trim().split('\n');
  assert.equal(csv.length, 1 + lines.length);
  assert.equal(csv[0], 'module,where,ref,role,part,part name,spec,qty,per,status');
  assert.ok(csv.some(r => /^Valves,/.test(r)));
  assert.ok(csv.every(r => (r.match(/"/g) || []).length % 2 === 0));
});

test('valves are counted by the bulb: two halves of one valve, two unlike halves, a second valve on top, units in parallel', () => {
  const copy = o => JSON.parse(JSON.stringify(o)), M = require(path.join(ROOT, 'app', 'modules.js')), list = id => W.partsList(typeof id === 'string' ? designs[id] : id, env), valves = id => list(id)[0].lines.map(l => [l.role, l.spec, l.qty]);
  // JE Labs' 300B, one channel: the driver is the other half of the first stage's 6SN7; Millett's, two channels: one 7044 each
  assert.deepEqual(valves('jelabs-300b-se'), [['Input stage and driver valve', '6SN7GTA', 1], ['Output valve', '300B', 1]]);
  assert.deepEqual(valves('millett-300b-se'), [['Input stage and driver valve', '7044', 2], ['Output valve', '300B', 2]]);
  // Jonokuchi: the 6EM7's two unlike halves make a channel; the 45's driver leaves half its 6SL7 unused
  assert.deepEqual(valves('millett-jonokuchi'), [['Driver and output valve', '6EM7', 2]]); assert.deepEqual(valves('jelabs-45-se')[0], ['Driver valve, one half used', '6SL7-GT', 2]);
  // an SRPP takes both halves of a twin, and is not asked for again on its module's line; of a single triode it takes two
  assert.deepEqual(valves('jelabs-srpp-2a3')[0], ['Driver valve', '6SL7-GT', 2]); assert.ok(!list('jelabs-srpp-2a3').some(g => g.lines.some(l => /second triode/.test(l.role))));
  const s = copy(designs['jelabs-srpp-2a3']); s.stages[0].tube = '76'; assert.deepEqual(valves(s)[0], ['Driver valve', '76', 4]);
  // the heat: each bulb's filament once, three 2A3s' three times, and the plate of the valve on top
  const heat = id => { const d = designs[id], T = M.supplyTree(d, { tubes }); return k => T.heat.items.find(x => x.key === k); }, near = (a, b, m) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${m}: ${a} against ${b}`);
  let h = heat('millett-jonokuchi'); near(h('stage0').heat_w, 2 * (0.2314 + 6.3 * 0.925), 'the driver half, with the heater'); near(h('stage1').heat_w, 2 * 282 * 0.036, 'the output half, its plate alone'); assert.match(h('stage1').what, /plate$/);
  h = heat('one-electron-sea1'); const o = designs['one-electron-sea1'].stages[2]; near(h('stage2').heat_w, (o.va_v * o.ia_mA / 1000 + 3 * 2.5 * 2.5) * (designs['one-electron-sea1'].channels || 2), 'three filaments');
  const e = W.evaluate(designs['kennedy-45'], env, { unit: 'W', value: 1 }), c = e.chain.stages[0]; near(heat('kennedy-45')('stage0').heat_w, 2 * ((c.va + c.pair.top.va) * c.ia + 6.3 * 0.3), 'both plates of an SRPP');
});

test('a new stage starts at a row where its valve is at work', () => {
  const at = id => { const p = W.restPoint(tubes[id]); return [p.va, p.ia_mA]; };
  // a valve known from traced curves alone starts at seven tenths of both its ratings, never at a curve's end; the EL34, whose sheet
  // has a triode row of its own beside its curves, starts there
  assert.deepEqual([at('kt88'), at('813'), at('el34')], [[420, 70], [770, 91], [349, 70]]);
  // the sheet's class A row, not the low end of a traced curve; a valve whose first row will do keeps it
  assert.deepEqual([at('56'), at('6n6p'), at('6em7-2'), at('6em7-1')], [[250, 5], [120, 28], [150, 50], [250, 1.4]]);
  assert.deepEqual([at('45'), at('300b'), at('26')], [[180, 31], [300, 60], [90, 2.9]]);
  for (const t of Object.values(tubes)) { const p = W.restPoint(t); if (p) assert.ok(p.va * p.ia_mA / 1000 <= 1.05 * t.limits.pa_w, `${t.id} starts at ${p.va} V, ${p.ia_mA} mA on ${t.limits.pa_w} W`); }
});

test('from blank, a 45 or 300B output stage with a transformer load is a complete, modelled chain in at most six choices', () => {
  for (const [id, ohms] of [['45', 32], ['300b', 8]]) {
    const choices = [];
    choices.push('start blank');
    const t = tubes[id]; assert.ok(W.outputValves(tubes).includes(t), id + ' is offered as an output valve'); choices.push('output valve ' + id);
    let rec = W.blank(t, { load: 'output-transformer', ohms, modules }); choices.push('output transformer into ' + ohms + ' Ω');
    const ch = Ds.toChain(rec, tubes, {}); B.prepare(ch);
    const rr = B.recommend(t, t.model, W.sweepOpts(ch, 0, 18)), c = rr.power[0];
    rec = W.adopt(rec, 0, c); choices.push('operating point');
    const rg = W.gridLeak(t), ds = W.driverSearch(tubes, c.vgSwing, rg, 9, 1.15 * W.plateSupply(rec, 0));
    while (ds.next()) { /* one plate voltage at a time */ }
    const drivers = ds.result();
    assert.ok(drivers.length >= 3, `${id}: ${drivers.length} drivers offered`);
    rec = W.withDriver(rec, drivers[0], rg); choices.push('driver ' + drivers[0].tube.id);
    assert.ok(choices.length <= 6, choices.join(', '));
    // complete: an input, then each valve with a bias and a load, coupled to the next; modelled: the bench runs it
    assert.deepEqual(valid(rec), [], id);
    assert.ok(rec.input && rec.input.use);
    rec.stages.forEach(s => { assert.ok(tubes[s.tube].model, s.tube); assert.ok(s.bias.use && s.load.use); });
    assert.ok(rec.stages[0].couple && rec.stages[1].rin_ohm === rg);
    const e = W.evaluate(rec, env, level), lim = e.res.maxIn.limit;
    assert.ok(e.res.maxOut.p > 0.5 * c.pMax, `${id}: ${e.res.maxOut.p} W of the ${c.pMax} W chosen`);
    assert.equal(lim.stage, 1, `${id}: the output stage sets the limit, not its driver (${lim.why})`);
    assert.ok(drivers[0].supply <= 1.15 * W.plateSupply(rec, 1) + 1e-9);
  }
});

test('a record exported from the bench is read back by import, and anything else is refused with a reason', () => {
  const a = W.setParam(W.fromDesign(designs['plinth-45']), 'stage1', 'va_v', 260);
  const out = W.exportRecord(a, 'My Plinth 45', '2026-12-20');
  assert.equal(out.format, 2); assert.equal(out.id, 'my-plinth-45'); assert.equal(out.derived_from, 'plinth-45');
  assert.ok(!JSON.stringify(out).includes('"edited"'), 'bench-only marks stay in the bench');
  const back = W.importRecord(JSON.parse(JSON.stringify(out)), env);
  assert.deepEqual(back.errors, []);
  assert.equal(back.rec.stages[1].va_v, 260);
  assert.equal(W.evaluate(back.rec, env, level).res.gainDb.toFixed(6), W.evaluate(a, env, level).res.gainDb.toFixed(6));
  assert.match(W.importRecord({ hello: 1 }, env).errors[0], /not a format 2/);
  const bad = JSON.parse(JSON.stringify(out)); bad.stages[0].bias.use = 'no-such-module';
  assert.match(W.importRecord(bad, env).errors.join(), /unknown module/);
});

test('every module goes into a blank chain where it belongs, and the chain stays valid and runs', () => {
  for (const [id, ohms] of [['45', 32], ['300b', 8]]) {
    const base = blankChain(id, ohms), L = base.stages.length - 1, at = use => W.place(base, use, modules, tubes);
    for (const m of D.modules) {
      const r = at(m.id);
      assert.ok(!r.error, `${id}, ${m.id}: ${r.error}`);
      assert.deepEqual(valid(r.rec), [], `${id}, ${m.id}`);
      W.evaluate(r.rec, env, level);
    }
    // a filament regulator feeds the directly heated valves, a heater supply the others, and nothing else
    const kinds = base.stages.map((s, i) => [i, W.isDH(tubes[s.tube])]);
    const dh = kinds.filter(k => k[1]).map(k => k[0]), ih = kinds.filter(k => !k[1]).map(k => k[0]);
    for (const use of ['coleman-filament-regulator', 'lm317-filament']) {
      const r = at(use);
      assert.deepEqual(W.feedsOf(r.rec, r.ask, modules, tubes), { field: 'filament', on: dh, could: dh }, `${id}, ${use}`);
      for (const i of ih) assert.deepEqual(W.setFeed(r.rec, r.ask, i, true, modules, tubes), r.rec, `${id}: a filament regulator never feeds a heater`);
    }
    if (ih.length) { const r = at('dc-heater-regulated'); assert.deepEqual(W.feedsOf(r.rec, r.ask, modules, tubes), { field: 'heater', on: ih, could: ih }, id); }
    // a positive supply feeds every valve; one feed switched off is gone and the record stays valid
    const bp = at('bplus-supply'), all = base.stages.map((s, i) => i);
    assert.deepEqual(W.feedsOf(bp.rec, bp.ask, modules, tubes), { field: 'feed', on: all, could: all });
    const off = W.setFeed(bp.rec, bp.ask, 0, false, modules, tubes);
    assert.deepEqual(W.feedsOf(off, bp.ask, modules, tubes).on, all.slice(1));
    assert.deepEqual(valid(off), []);
    // a dropper hangs off a positive supply and feeds the stages in front of the output
    const rc = at('rc-decouple');
    assert.equal(rc.rec.supplies.find(x => x.id === rc.ask).from, 'bplus');
    assert.deepEqual(W.feedsOf(rc.rec, rc.ask, modules, tubes).on, all.slice(0, L));
    // the bias supply turns the output to fixed bias and feeds it
    const bs = at('bias-supply');
    assert.equal(bs.rec.stages[L].bias.use, 'fixed-bias');
    assert.deepEqual(W.feedsOf(bs.rec, bs.ask, modules, tubes), { field: 'bias', on: [L], could: [L] });
    // an interstage transformer becomes the driver's load in place of its coupling capacitor
    const it = at('interstage-transformer');
    assert.equal(it.slot, 'load0');
    assert.equal(it.rec.stages[0].load.use, 'interstage-transformer');
    assert.ok(!it.rec.stages[0].couple && it.rec.stages[L].rin_ohm == null);
    // a follower goes in front of the output
    const fo = at('bartola-source-follower');
    assert.equal(fo.rec.stages.length, base.stages.length + 1);
    assert.equal(fo.rec.stages[L].use, 'bartola-source-follower');
    assert.equal(fo.rec.stages[L + 1].tube, base.stages[L].tube);
  }
});

test('a stage starts from a data-sheet point the model biases below the grid', () => {
  // seven valves are fitted at 0 V grid, where no stage can rest: each starts from another of its own points
  for (const id of ['12au7a', '6bl7gta', '6c4', '6cg7', '6ck4', '6j5', '6sn7gta']) {
    const t = tubes[id], f = W.fitPoint(t), r = W.restPoint(t), g = B.gridFor(t.model, f.va, f.ia_mA / 1000);
    assert.ok(g == null || g > -0.5, `${id}: fitted at ${g} V`);
    assert.ok(t.datasheet.points.includes(r) && r !== f, id);
  }
  // the 3B7's sheet (a class B valve) gives points only at 0 V on the grid: no stage can start from it, and the tray says why
  const NO_REST = ['3b7'];
  for (const t of D.tubes.filter(x => x.model)) {
    const r = W.restPoint(t);
    if (NO_REST.includes(t.id)) { assert.equal(r, null, `${t.id} has no point below the grid`); continue; }
    assert.ok(r, `${t.id} has a point to start from`);
    assert.ok(B.gridFor(t.model, r.va, r.ia_mA / 1000) < -0.5, t.id);
  }
});

test('a small valve opens as a line stage into 47 kΩ, counted by the voltage it gives', () => {
  for (const id of ['c3g', '12at7', '6sn7gta', 'd3a']) {
    const rec = W.lineStage(tubes[id], modules);
    assert.equal(rec.type, 'preamp');
    assert.equal(rec.load.ohms, 47000);
    assert.deepEqual(valid(rec), [], id);
    const e = W.evaluate(rec, env, { value: 1, unit: 'V' }), f = W.figures(e).map(x => x.id);
    assert.ok(f.includes('vout') && !f.includes('power'), `${id}: ${f.join(', ')}`);
    assert.ok(e.res.gain > 10 && e.res.maxOut.vrms > 20, `${id}: gain ${e.res.gain}, ${e.res.maxOut.vrms} V rms`);
  }
});

test('a stage of little resistance behind a large dropper finds its point: half steps keep to points the valve can hold', () => {
  // a D3a on a choke, 22 kΩ from an 845's 654 V: each round of the search threw it twice as far the other way, onto a plate voltage it cannot run at
  const rec = { format: 2, id: 't', type: 'power', channels: 2, load: { ohms: 8 }, input: { use: 'input-volume', params: { r_ohm: 50000 } }, supplies: [{ id: 'b', rail: 'B+', v: 654, ideal: true }, { id: 'f', rail: 'feed', from: 'b', per: 'channel', use: 'rc-decouple', params: { r_ohm: 22000, c_uF: 47 } }, { id: 'h', rail: 'heater', v: 6.3, ac: true }],
    stages: [{ label: 'Driver', tube: 'd3a', va_v: 160, ia_mA: 22, bias: { use: 'cathode-rc', params: { r_ohm: 91, c_uF: 220 } }, load: { use: 'choke-load', params: { l_h: 100, dcr_ohm: 1500 } }, feed: 'f', heater: { feed: 'h' }, couple: { use: 'capacitor-coupling', params: { c_uF: 0.22, rg_ohm: 220000 } } }, { label: 'Output', tube: '45', va_v: 250, ia_mA: 34, bias: { use: 'cathode-rc', params: { r_ohm: 1500, c_uF: 100 } }, load: { use: 'output-transformer', params: { ratio: 25, rp_ohm: 200, rs_ohm: 0.3, lp_h: 50 } }, feed: 'b' }] };
  const sp = W.solvePoints(rec, env); assert.ok(sp.converged, `not in ${sp.rounds} rounds: ${sp.error}`); const q = sp.rows[0]; assert.ok(q.ia > 0.015 && q.ia < 0.03, `${q.ia} A`); assert.ok(Math.abs(654 - 22000 * q.ia - sp.rails.f.v) < 3, 'the feed is what the dropper leaves'); assert.ok(W.evaluate(sp.rec, env, { value: 1, unit: 'W' }).res.gain > 0);
});
