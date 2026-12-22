/* The designers we follow (data/designers, app/designers.js): every collected design in the library belongs to one of
   them, their boards and reports are found by name, every stage from their posts solves from its own parts onto their
   figures (pinned here, so a change to the engine that moves them must say why), and each stage opens in the Workshop
   and plays. Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
const M = require(path.join(ROOT, 'app', 'modules.js'));
const W = require(path.join(ROOT, 'app', 'work.js'));
const C = require(path.join(ROOT, 'app', 'game', 'catalogue.js'));
const Bd = require(path.join(ROOT, 'app', 'game', 'board.js'));
const G = require(path.join(ROOT, 'app', 'game', 'goals.js'));
const Dz = require(path.join(ROOT, 'app', 'designers.js'));
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), modules = by(D.modules), parts = by(D.parts), designers = by(D.designers);
Ds.setModules(modules);
M.setParts(parts);
const env = { tubes, modules, parts };
const cat = C.build(D);
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= Math.abs(want) * rel, `${what}: ${got} is not within ${rel * 100} % of ${want}`);

test('every collected design belongs to exactly one designer we follow; their boards, parts and reports are found by name', () => {
  for (const d of D.designs.filter(x => !x.ours)) {
    const who = D.designers.filter(z => Dz.designsOf(z, [d]).length);
    assert.equal(who.length, 1, `${d.id} (${d.designer.name}) belongs to ${who.map(z => z.id).join(', ') || 'no designer we follow'}`);
  }
  const g = id => Dz.gather(designers[id], D);
  const bartola = g('bartola');
  assert.equal(bartola.designs.length, D.designs.filter(d => /Moglia/.test(d.designer.name)).length);
  assert.deepEqual(bartola.modules.map(m => m.id).sort(), ['bartola-fet-gyrator', 'bartola-gyrator', 'bartola-hv-led-reference', 'bartola-source-follower']);
  assert.ok(bartola.reports.some(x => x.on && x.on.kind === 'part' && x.on.id === 'eml-300b'), 'a report on a part, by name');
  assert.ok(bartola.reports.some(x => x.on && x.on.kind === 'design'), 'a report on a design, with no by');
  assert.deepEqual(g('coleman').modules.map(m => m.id), ['coleman-filament-regulator']);
  assert.deepEqual(g('salas').parts.map(p => p.id), ['salas-sshv2']);
  assert.deepEqual(g('ciuffoli').designs.map(d => d.id).sort(), ['ciuffoli-300b-se', 'ciuffoli-845', 'ciuffoli-headphone-d3a']);
  assert.deepEqual(g('millett').designs.map(d => d.id).sort(), ['millett-26a7-line', 'millett-300b-se', 'millett-813-se', 'millett-jonokuchi', 'millett-r120-se']);
  assert.deepEqual(g('mayer').designs.map(d => d.id).sort(), ['mayer-6ah4-line', 'mayer-6cb5a-rc', 'mayer-6cb5a-se', 'mayer-6ge5-stereo', 'mayer-octal-line']);
  assert.deepEqual(g('jelabs').designs.map(d => d.id).sort(), ['jelabs-10-se', 'jelabs-2a3-se', 'jelabs-300b-se', 'jelabs-45-se', 'jelabs-line', 'jelabs-radiotron-2a3', 'jelabs-srpp-2a3']);
  assert.deepEqual(g('kennedy').designs.map(d => d.id), ['kennedy-45']);
  assert.deepEqual(g('tubelab').designs.map(d => d.id).sort(), ['tubelab-se-2a3', 'tubelab-sse']); assert.deepEqual(g('tubelab').modules.map(m => m.id), ['tubelab-powerdrive']);
  assert.deepEqual(g('one-electron').designs.map(d => d.id), ['one-electron-sea1']);
  assert.deepEqual(g('dhtrob').designs.map(d => d.id).sort(), ['dhtrob-5842-headphone', 'dhtrob-6c33c', 'dhtrob-6n6p-parafeed', 'dhtrob-71a-headphone', 'dhtrob-76-parafeed', 'dhtrob-magique', 'dhtrob-replique', 'dhtrob-unique']);
  assert.equal(Dz.of(D.designs.find(d => d.id === 'plinth-45'), D.designers), null);
  // what they report about a valve reaches that valve's page
  const said = Dz.aboutTube('6j5', D.designers);
  assert.ok(said.length >= 2 && said.every(x => x.dz.id === 'andyjevans'));
});

/* [designer, stage, plate to ground V, current mA, cathode V] as the bench solves them from the stage's own parts, and
   whether they agree: the current and the plate voltage both within TOL of the posted ones */
const STAGES = [
  // the 6J5 at −3.1 V: the sheet's valve passes a little more than the 4.5 mA drawn, so the plate sits 3 V lower
  ['andyjevans', '6j5-driver', 117.1, 4.56, 3.10, true],
  // the 27 at −6.7 V: within 1 % of the drawing's 4.5 mA
  ['andyjevans', '27-stage', 120.8, 4.47, 6.70, true],
  // the 2P29L on filament bias, its grid at −5.3 V from the filament's mid-point: the valve Bartola traced runs cooler,
  // 10.9 mA against the drawing's 12, within TOL, but behind 15 kΩ that lifts its plate 15 V, past it: it differs (the
  // stage's bench note says why); the last figure is the filament's lower end
  ['andyjevans', '2p29l-stage', 116.8, 10.88, 4.15, false]
];
test('the stages from their posts: solved from their own parts, against the posted figures', () => {
  let n = 0;
  for (const dz of D.designers) for (const st of dz.stages || []) {
    const c = Dz.check(dz, st, env, W);
    assert.ok(!c.error, `${dz.id} ${st.id}: ${c.error}`);
    assert.ok(c.agrees || st.bench_note, `${dz.id} ${st.id}: ${c.bench.ia_mA} mA against ${st.stated.ia_mA}`);
    assert.equal(c.how, 'parts');
    const row = STAGES.find(x => x[0] === dz.id && x[1] === st.id);
    assert.ok(row, `${dz.id} ${st.id} is not in the table`);
    near(c.bench.plate_v, row[2], 0.01, `${st.id} plate`);
    near(c.bench.ia_mA, row[3], 0.01, `${st.id} current`);
    near(c.bench.cathode_v, row[4], 0.01, `${st.id} cathode`);
    assert.equal(c.agrees, row[5], `${st.id}: current ${(100 * c.off).toFixed(1)} %, plate ${(100 * c.offV).toFixed(1)} %`);
    // the cathode is the current through the stated resistor (in a filament's return, the filament's current too, at its
    // lower end), and the plate is the rail less the plate resistor's drop
    const fb = st.filament_bias;
    near(c.bench.cathode_v, fb ? (c.bench.ia_mA / 1000 + fb.filament_a) * fb.r_ohm : c.bench.ia_mA / 1000 * st.cathode_r, 1e-6, `${st.id} vk = ia·Rk`);
    near(c.bench.plate_v, st.rail_v - c.bench.ia_mA / 1000 * st.plate_r, 1e-3, `${st.id} plate = rail − ia·Ra`);
    n++;
  }
  assert.equal(n, STAGES.length);
});

test('each stage opens in the Workshop as a line stage that works its point out from its parts, and plays', () => {
  for (const dz of D.designers) for (const st of dz.stages || []) {
    const rec = Dz.stageRecord(dz, st, tubes[st.tube]);
    assert.deepEqual(M.validateDesign(rec, { modules, parts, tubes }), [], st.id);
    const o = Bd.open(rec, cat); o.game.anchored = false;
    assert.deepEqual(Bd.report(o, cat).filter(x => x.level === 'block'), [], st.id + ' is blocked on the board');
    const L = G.run(o, env, cat), f = G.figures(L, o, cat);
    assert.ok(!L.error && f && f.fails === 0, `${st.id}: ${L.error || (f && f.fails) + ' fails'}`);
    assert.ok(f.gain > 10 && f.gain < 30, `${st.id}: gain ${f.gain} dB`);
    // a build that travels in a link comes back the same
    const back = G.unpack(W.decode(W.encode(G.pack(o, { kind: 'free', id: 'line' }, false, cat, {}, []))), cat, {}, []);
    assert.equal(JSON.stringify(back.rec.stages), JSON.stringify(o.stages));
  }
});
