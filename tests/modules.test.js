/* Modules and design format 2 (PLAN Phase 2 acceptance): format 1 and format 2 give the same chains and the same
   claim tables; the build's rules catch a number with no basis, an open third-party board and mismatched ports;
   each module's checks run. Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const B = require(path.join(ROOT, 'app', 'bench.js'));
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
const M = require(path.join(ROOT, 'app', 'modules.js'));
const records = dir => Object.fromEntries(fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.json'))
  .map(f => { const r = JSON.parse(fs.readFileSync(path.join(ROOT, dir, f), 'utf8')); return [r.id, r]; }));
const clone = o => JSON.parse(JSON.stringify(o));

globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const tubes = Object.fromEntries(D.tubes.map(t => [t.id, t]));         // fitted
const modules = records('data/modules'), parts = records('data/parts'), designs = records('data/designs');
const format1 = records('tests/fixtures/format1');
Ds.setModules(modules);
M.setParts(Object.fromEntries(D.parts.map(p => [p.id, p])));     // the rectifier laws, as the build fitted them

// the designs that were migrated from format 1 keep a twin in tests/fixtures/format1; designs born in format 2 have none
test('format 1 and format 2 give identical chains, for every migrated design and every tap', () => {
  for (const id of Object.keys(format1)) assert.ok(designs[id], `${id} has a format 1 twin but no design`);
  for (const id of Object.keys(format1)) {
    assert.equal(designs[id].format, 2, `${id} is not format 2`);
    const L = format1[id].stages.map(s => s.load || {}).find(l => l.taps);
    for (const tap of [undefined].concat(L ? L.taps.map(t => t.id) : [])) {
      // the input's source resistance (E4) comes from an input module, which format 1 wrote as words: left out here
      const noSource = c => { delete c.source; return c; };
      assert.deepEqual(noSource(Ds.toChain(designs[id], tubes, { tap })), noSource(Ds.toChain(format1[id], tubes, { tap })), `${id} tap ${tap}`);
    }
  }
});

test('the author\'s numbers against the bench are unchanged, line for line', () => {
  for (const id of Object.keys(format1)) {
    const row = c => [c.claim.text, c.claim.value, c.bench, c.verdict];
    assert.deepEqual(Ds.checkClaims(designs[id], tubes).map(row), Ds.checkClaims(format1[id], tubes).map(row), id);
  }
});

test('every module and every design passes the rules as recorded', () => {
  const env = { parts, tubes, designs, modules };
  for (const m of Object.values(modules)) assert.deepEqual(M.validate(m, env), [], m.id);
  for (const d of Object.values(designs)) assert.deepEqual(M.validateDesign(d, env), [], d.id);
});

test('the rules catch a model number with no basis, and a sourced number with no quote', () => {
  const m = clone(modules['bartola-gyrator']);
  delete m.basis['model.r_dyn_ohm'];
  assert.match(M.validate(m, {}).join('\n'), /model\.r_dyn_ohm has no basis/);
  const c = clone(modules['coleman-filament-regulator']);
  delete c.basis['model.headroom_v'].quote;
  assert.match(M.validate(c, {}).join('\n'), /model\.headroom_v: a sourced number needs the quote/);
  const a = clone(modules['diode-bias']);
  delete a.basis['model.vf_v'].note;
  assert.match(M.validate(a, {}).join('\n'), /assumed without a note/);
});

test('the rules refuse to draw a third-party board open (D10)', () => {
  const m = clone(modules['coleman-filament-regulator']);
  m.inside = { drawer: 'coleman' };
  assert.match(M.validate(m, {}).join('\n'), /never drawn open/);
  for (const x of Object.values(modules)) if (x.origin.type === 'third-party') assert.equal(x.inside, undefined, x.id);
});

test('the rules refuse a design that joins ports of different kinds', () => {
  const env = { parts, tubes, modules };
  const d = clone(designs['plinth-45']);
  d.stages[1].load.use = 'cathode-rc';                      // a bias module has no plate port
  assert.match(M.validateDesign(d, env).join('\n'), /cathode-rc is a bias module, which cannot be load/);
  const e = clone(designs['plinth-45']);
  e.stages[1].filament.feed = 'c3g-feed';                   // an R-C dropper gives DC, not a filament supply
  assert.match(M.validateDesign(e, env).join('\n'), /fed from c3g-feed \(rc-decouple\), which has no filament port/);
  const f = clone(designs['bartola-300b-se']);
  f.stages[0].couple.use = 'input-volume';                  // an input is not a coupling
  assert.match(M.validateDesign(f, env).join('\n'), /input-volume is a input module, which cannot be couple/);
  const g = clone(designs['bartola-26-gen3']);
  g.stages[0].feed = 'fil-26';                              // a filament regulator gives no DC feed
  assert.match(M.validateDesign(g, env).join('\n'), /fed from fil-26 \(coleman-filament-regulator\), which has no dc-out port/);
  const h = clone(designs['plinth-45']);
  h.stages[0].bias.params.r_kohm = 1;                       // a parameter the module does not have
  assert.match(M.validateDesign(h, env).join('\n'), /cathode-rc has no parameter r_kohm/);
});

test('a parameter its module marks required has no silent default', () => {
  const env = { parts, tubes, modules };
  // the Coleman regulator's 2.5 V filament default suits a 2A3 or a 45, not a 01A: without the record's 3.4 V the
  // supply box and the regulator's heat were the 2A3's
  const d = clone(designs['bartola-uv201a']);
  delete d.supplies[1].params.filament_v;
  assert.match(M.validateDesign(d, env).join('\n'), /coleman-filament-regulator needs filament_v \(Filament voltage\)/);
  // a guess is allowed when the record gives it and says why
  const e = clone(designs['bartola-71a']);
  assert.ok(e.supplies[1].assumed.raw_v && e.supplies[1].params.raw_v === 18.6);
  assert.deepEqual(M.validateDesign(e, env), []);
  // only the Coleman regulator and the two screen supplies (E30) mark any so far
  for (const m of Object.values(modules)) for (const q of m.params || []) if (q.required) assert.ok(['coleman-filament-regulator', 'screen-rc', 'screen-ref'].includes(m.id), m.id + ': ' + q.id);
});

test('module checks run and give the numbers the plan names', () => {
  const env = { designs, tubes };
  const byLabel = (id, re) => M.runChecks(modules[id], env).find(r => re.test(r.label));
  const k = byLabel('cathode-rc', /1\.75 kΩ/);
  assert.equal(k.model, 52.5);                              // 1.75 kΩ × 30 mA
  assert.ok(Math.abs(k.known - 52.0) < 0.1, `bench bias ${k.known}`); // 51.9 V before the 45's refit with its average point moving under drive (#20)
  assert.equal(byLabel('coleman-filament-regulator', /Plinth 45: a 45/).model, 6.75);
  assert.equal(byLabel('rc-decouple', /7\.5 kΩ/).model, 212.5);
  const s = M.runChecks(modules['salas-sshv2'], env);
  assert.ok(Math.abs(s[0].model - 2.945) < 1e-9 && Math.abs(s[1].model - 4.125) < 1e-9);
  const g = byLabel('ccs-load', /26/);
  assert.ok(Math.abs(g.model / g.known - 1) < 0.02, 'CCS stage gain within 2 % of µR/(R + ra)');
  for (const m of Object.values(modules)) for (const r of M.runChecks(m, env)) assert.notEqual(r.verdict, 'not modelled', `${m.id}: ${r.label}: ${r.error || ''}`);
});

test('parts lists fill in their parameters; assumed values are listed with their notes', () => {
  const b = M.bom(modules['cathode-rc'], M.paramsFor(modules['cathode-rc'], { r_ohm: 1750, c_uF: 220 }));
  assert.equal(b[0].spec, '1.75 kΩ, rated at least twice its heat');
  assert.equal(M.bom(modules['diode-bias'], M.paramsFor(modules['diode-bias'], { n: 3 }))[0].qty, 3);
  const a = M.assumed(modules['bartola-gyrator']);
  assert.deepEqual(a.map(x => [x.path, x.value]), [['model.r_dyn_ohm', 1e6], ['model.rout_ohm', 100]]);
  assert.ok(a.every(x => x.note));
});
