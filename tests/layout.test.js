/* The layout plan (PLAN Phase 4 acceptance): every part of the model drawn or left out on purpose, every tight spot
   marked, every high-voltage module placed and marked, heat equal to the supply roll-up's, block plans for the
   designs without a part list, and a record that breaks the rules caught.
   Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const B = require(path.join(ROOT, 'app', 'bench.js'));
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
const M = require(path.join(ROOT, 'app', 'modules.js'));
const L = require(path.join(ROOT, 'app', 'layout.js'));
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), designs = by(D.designs), modules = by(D.modules);
Ds.setModules(modules);
M.setParts(by(D.parts));
const model = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'model.json'), 'utf8'));

function ctxOf(d) {
  const chain = Ds.toChain(d, tubes, {}); B.prepare(chain);
  return { tree: M.supplyTree(Ds.normalize(d), { tubes }), res: B.evaluate(chain), tubes, modules };
}
function planOf(d) { const n = Ds.normalize(d), c = ctxOf(d); return { n, c, P: d.layout ? L.fromModel(n, model, c) : L.blockPlan(n, c) }; }
const plinth = planOf(designs['plinth-45']);

test('the model\'s data is folded into app/data.js as it is on disk', () => {
  assert.deepEqual(D.models['data/model.json'], model);
});

test('every part of the model is drawn in a level or left out on purpose: 76 together, none in both', () => {
  const { P } = plinth;
  const drawn = P.parts.filter(p => p.level.inside || p.level.top).map(p => p.id);
  const hidden = P.hidden.map(h => h.id);
  assert.equal(model.parts.length, 76);
  assert.equal(drawn.length + hidden.length, 76, `drawn ${drawn.length}: ${drawn.join(' ')}\nhidden ${hidden.length}: ${hidden.join(' ')}`);
  assert.deepEqual(new Set(drawn.concat(hidden)), new Set(model.parts.map(p => p.id)));
  assert.equal(drawn.filter(id => hidden.includes(id)).length, 0);
  P.hidden.forEach(h => assert.ok(h.why.length > 10, h.id + ' is hidden without a reason'));
  // the levels: what stands on the plate or the shelf is dashed inside; the vent slots show what is under them
  const lv = by(P.parts);
  assert.equal(lv['amp.optL'].level.inside, 'above');
  assert.equal(lv['psu.lv3'].level.inside, 'above');
  assert.equal(lv['psu.rect.glass'].level.top, 'under');
  assert.equal(lv['amp.v45L.glass'].level.top, 'top');
  assert.equal(lv['amp.umbilical.plug'].level.inside, 'out');
});

test('every tight spot in the model is marked, in its unit, between its two parts', () => {
  const { P } = plinth, ts = model.checks.tight_spots, parts = by(P.parts), hidden = by(P.hidden);
  assert.equal(ts.length, 22);
  assert.equal(P.tight.length, 22);
  P.tight.forEach(t => {
    const u = P.units.find(x => x.id === t.unit);
    assert.ok(t.x >= u.x0 && t.x <= u.x0 + u.w && t.y >= u.y0 && t.y <= u.y0 + u.d, `${t.a}/${t.b} marked outside its box`);
    // a gap to the shelf or a bracket is still a gap: the structure is left out, the part beside it is drawn
    assert.ok((parts[t.a] || hidden[t.a]) && (parts[t.b] || hidden[t.b]), `${t.a} or ${t.b} is not in the model`);
    assert.ok(parts[t.a] || parts[t.b], `neither ${t.a} nor ${t.b} is drawn`);
  });
});

test('every high-voltage module of Plinth 45 has a placed part, marked high voltage with the most it can see', () => {
  const { P } = plinth, d = designs['plinth-45'], parts = by(P.parts);
  const used = Ds.modulesUsed(d).map(u => u.use).filter(id => modules[id].footprint.hv);
  assert.deepEqual(new Set(used), new Set(['interstage-transformer', 'output-transformer', 'bplus-supply', 'rc-decouple']));
  for (const k of P.slots.order) {
    const s = P.slots.map[k];
    if (!s.module || !modules[s.module].footprint.hv) continue;
    const placed = P.parts.filter(p => p.slots.includes(k) && p.layer !== 'exterior');
    assert.ok(placed.length, `${s.module} (${k}) has no part on the plan`);
    placed.forEach(p => assert.ok(p.hv, `${p.id} (${k}) is not marked high voltage`));
  }
  // B+ with nothing drawn is the supply model's no-load peak, on everything fed from it; in use it is lower
  const tree = plinth.c.tree, peak = tree.supplies.bplus.hv.v;
  assert.ok(Math.abs(peak - 424.26) < 5, String(peak));
  ['psu.cap0', 'amp.optL', 'amp.bcapL', 'amp.c3gL.socket', 'amp.turretR'].forEach(id => assert.ok(Math.abs(parts[id].net.hi - peak) < 1e-6, id));
  assert.ok(Math.abs(parts['amp.optL'].net.use - tree.supplies.bplus.v) < 1e-6);
  assert.ok(Math.abs(parts['amp.c3gL.socket'].net.use - tree.supplies['c3g-feed'].v) < 1e-6);
  // the 400 V capacitors on the C3g feeds can see more than their rating; the cathode side stays low
  assert.equal(parts['amp.bcapL'].over.v, 400);
  assert.ok(!parts['amp.colemanL'].hv && !parts['amp.attenuator'].hv);
  assert.ok(parts['psu.iec'].mains && parts['psu.iec'].hv && parts['psu.ft'].hv);
  // outside the boxes nothing is live, even when it belongs to a high-voltage slot
  assert.ok(!parts['amp.v45L.glass'].hv && !parts['amp.coverL'].hv);
});

test('heat on the plan equals the supply roll-up, box by box, for every design', () => {
  for (const d of D.designs) {
    const { P, c } = planOf(d);
    assert.deepEqual(P.heat.unplaced, [], d.id);
    for (const b of Object.keys(c.tree.heat.boxes)) assert.ok(Math.abs((P.heat.boxes[b] || 0) - c.tree.heat.boxes[b]) < 1e-9, `${d.id} ${b}: plan ${P.heat.boxes[b]}, roll-up ${c.tree.heat.boxes[b]}`);
    assert.ok(Math.abs(P.heat.total_w - c.tree.heat.total_w) < 1e-9, d.id);
  }
  // Plinth 45: each 45 makes its plate and filament heat in its socket cup, each Coleman its 6.75 W
  const parts = by(plinth.P.parts), st = plinth.c.tree.chain.stages[1];
  assert.ok(Math.abs(parts['amp.v45L.cup'].heat_w - (st.va * st.ia + 2.5 * 1.5)) < 1e-9);
  assert.equal(parts['amp.colemanL'].heat_w, 6.75);
  // the 45's 1.75 kΩ cathode resistor is in the roll-up now: I²R at 30 mA
  const bias = plinth.c.tree.heat.items.find(x => x.key === 'bias1');
  assert.ok(Math.abs(bias.heat_w - 2 * 1750 * st.ia * st.ia) < 1e-9);
});

test('the signal\'s line runs straight between its stops, in the record\'s order', () => {
  const { P } = plinth;
  assert.deepEqual(P.signal.stops.map(s => s.id), designs['plinth-45'].layout.signal.parts);
  const pts = P.signal.points;
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i][0] === pts[i - 1][0] || pts[i][1] === pts[i - 1][1], `slanted leg ${i}: ${pts[i - 1]} to ${pts[i]}`);
});

test('the collected designs get block plans: footprints at scale, apart, inside their box', () => {
  for (const id of ['bartola-26-gen3', 'bartola-300b-se']) {
    const { P } = planOf(designs[id]);
    assert.equal(P.kind, 'blocks', id);
    assert.ok(P.parts.length >= 8, id);
    for (const a of P.parts) {
      const u = P.units.find(x => x.id === a.unit);
      assert.ok(a.f.x0 >= u.x0 && a.f.x1 <= u.x0 + u.w && a.f.y0 >= u.y0 && a.f.y1 <= u.y0 + u.d, `${id} ${a.id} outside its box`);
      for (const b of P.parts) {
        if (a === b || a.unit !== b.unit) continue;
        const gx = Math.max(a.f.x0, b.f.x0) - Math.min(a.f.x1, b.f.x1), gy = Math.max(a.f.y0, b.f.y0) - Math.min(a.f.y1, b.f.y1);
        assert.ok(Math.max(gx, gy) >= 10 - 1e-9, `${id}: ${a.id} and ${b.id} are ${Math.max(gx, gy).toFixed(1)} mm apart`);
      }
    }
    // valves in front of their transformers, the signal from front to back
    const v = P.parts.find(p => p.id === 'stage' + (id === 'bartola-26-gen3' ? 0 : 2) + '.L'), t = P.parts.find(p => p.id === 'load' + (id === 'bartola-26-gen3' ? 0 : 2) + '.L');
    assert.ok(v.f.y1 <= t.f.y0, `${id}: the output valve is not in front of its transformer`);
  }
  // what has no module is listed, not drawn
  assert.deepEqual(planOf(designs['bartola-26-gen3']).P.missing, ['Raw HT supply']);
  // the 300B SE's supplies are modelled from its schematics (#32); only the D3a's heater supply has no module
  assert.deepEqual(planOf(designs['bartola-300b-se']).P.missing, ['D3a heater supply']);
});

test('a layout block that breaks the rules is caught', () => {
  const d0 = designs['plinth-45'];
  const bad = f => { const d = JSON.parse(JSON.stringify(d0)); f(d.layout); return L.validate(Ds.normalize(d), model, plinth.c); };
  assert.deepEqual(bad(() => {}), []);
  assert.match(bad(l => { l.place.load1 = ['amp.coverL', 'amp.coverR']; }).join(), /output-transformer.*no part inside a box/);
  assert.match(bad(l => { l.place.bplus.push('psu.lid'); }).join(), /leaves out/);
  assert.match(bad(l => { l.place.nowhere = ['amp.optL']; }).join(), /not a slot/);
  assert.match(bad(l => { l.heat['bplus.chokes'] = ['psu.choke1']; }).join(), /roles are/);
  assert.match(bad(l => { l.signal.parts.push('amp.nothing'); }).join(), /not a part of/);
  // heat with nowhere to sit is listed, never dropped
  const d = JSON.parse(JSON.stringify(d0)); delete d.layout.heat['bplus.rectifier'];
  const P = L.fromModel(Ds.normalize(d), model, plinth.c);
  assert.equal(P.heat.unplaced.length, 1);
  assert.equal(P.heat.unplaced[0].key, 'bplus.rectifier');
});
