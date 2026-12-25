/* The Workshop's engine (GAME.md phase G1): the bricks from the data, each module's recipe, every library design on
   the board and back to the same record, E13 (operating points from the parts) per design with its stated gap, E14
   (stress on every part) by hand on Plinth 45, and a 45 built brick by brick from an empty board, with the two ways it
   must fail. Run: node --test. Code licence: MIT. */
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
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), designs = by(D.designs), modules = by(D.modules), parts = by(D.parts);
Ds.setModules(modules);
M.setParts(parts);
const env = { tubes, modules, parts };
const cat = C.build(D);
const brick = key => { const b = cat.byKey[key]; assert.ok(b, 'no brick ' + key); return JSON.parse(JSON.stringify(b)); };
const sorted = o => Array.isArray(o) ? o.map(sorted) : o && typeof o === 'object' ? Object.keys(o).sort().reduce((a, k) => (a[k] = sorted(o[k]), a), {}) : o;
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= Math.abs(want) * rel, `${what}: ${got} is not within ${rel * 100} % of ${want}`);

// a board edit that must succeed
function edit(r, what) { assert.ok(!r.error, what + ': ' + r.error); return r.rec; }

test('the bricks come from the data: every valve, every named part with its values, every board', () => {
  const shelf = s => cat.bricks.filter(b => b.shelf === s);
  assert.equal(shelf('valves').filter(b => b.type === 'valve').length, D.tubes.length);
  assert.deepEqual(shelf('valves').filter(b => b.type !== 'valve').map(b => b.key), ['top-valve', 'reference'], 'and the second valve of an SRPP, and what holds a pentode\'s screen (E30)');
  for (const p of D.parts.filter(q => q.brick)) {
    const b = cat.byKey['part:' + p.id];
    assert.ok(b && b.sim, `${p.id}: ${b ? b.why : 'no brick'}`);
    assert.ok(b.v && Object.keys(b.v).length, `${p.id} has no values`);
  }
  for (const m of D.modules.filter(q => q.game && q.game.shape === 'board')) assert.ok(cat.byKey['board:' + m.id], 'no board for ' + m.id);
  for (const t of ['resistor', 'capacitor', 'choke', 'pot', 'winding', 'output-transformer', 'interstage-transformer', 'lab-supply', 'heater-winding']) assert.ok(cat.byKey[t], 'no generic ' + t);
  // a named part's values are its design's: the LL2765 as Plinth 45 wires it
  assert.equal(cat.byKey['part:lundahl-ll2765'].v.tap, '32');
  // the plots a resistor fits, from the recipes alone
  const fits = C.fits(brick('resistor'), cat).map(f => f.plot + '.' + f.stud);
  for (const f of ['bias.cathode', 'bias.return', 'plate.plate', 'screen.screen', 'couple.grid', 'input.in', 'feed.in', 'bplus.s1']) assert.ok(fits.includes(f), 'a resistor should fit ' + f);
  assert.ok(!fits.includes('plate.board'));
});

test('each module\'s own bricks make that module and no other', () => {
  for (const m of D.modules) {
    assert.ok(m.game !== undefined, m.id + ' has no game block');
    if (!m.game) continue;
    const r = C.match(m.game.plot, C.bricksOf({ use: m.id, params: {} }, cat.reg, cat.parts), cat.reg);
    assert.ok(r.exact, m.id + ' makes nothing');
    assert.equal(r.exact.module, m.id);
    assert.equal(r.ambiguous, null, m.id + ' is ambiguous');
  }
});

test('every library design opens on the board ready to switch on, and rebuilds brick by brick to the same record', () => {
  for (const d of D.designs) {
    const o = Bd.open(d, cat), plots = Bd.project(o, cat);
    assert.deepEqual(Bd.report(o, cat).filter(x => x.level === 'block'), [], d.id);
    assert.equal(plots.filter(p => p.draft).length, 0, d.id + ' has a draft');
    let n = 0;
    for (const p of plots) {
      if (!(p.module || p.lab != null) || ['stage', 'source', 'load'].includes(p.kind)) continue;
      p.bricks.forEach((b, k) => {
        const r = edit(Bd.change(o, cat, p.key, k, { v: b.v, part: b.part, rating: b.rating }), d.id + ' ' + p.key);
        assert.ok(same(r, o), `${d.id}: ${p.key} brick ${k} (${b.type}) does not rebuild to the same record`);
        n++;
      });
    }
    assert.ok(n >= 3, d.id + ' has too few bricks: ' + n);
    assert.equal(Bd.open(d, cat).game.anchored, true);
  }
});

/* E13 on every design: [design, stage, va, ia_mA] as the parts set them, within 1 %. Each gap from the record has
   its reason; a change to the engine that moves these must say why. */
const E13 = [
  // Plinth 45: the supply's winding and choke copper are assumed (D13); the record's own 310 V is an estimate
  ['plinth-45', 0, 211.3, 14.23], ['plinth-45', 1, 269.9, 32.34],
  // filament bias: the grid is measured from the filament's mid-point, half the filament's own voltage (its supply's
  // setting where the record gives one) above the resistor's top. 26 Gen3: 10 Ω × 0.806 A and half its 1.5 V put the
  // grid at −8.83 V, where the 26's sheet gives about 8.2 mA, not the author's 6 (the starved filament, the record's note)
  ['bartola-26-gen3', 0, 145.8, 8.23],
  // current-set loads (gyrators, current sources) hold the record's current; the plate sits where the valve passes it,
  // within 6 % of the record's on the valves whose models rest on their sheets' curves
  ['bartola-01a-gen2', 0, 106.0, 3.00], ['bartola-26-gen3-gyrator', 0, 141.4, 7.00], ['bartola-71a', 0, 96.1, 18.00],
  ['bartola-uv201a', 0, 114.5, 3.00], ['bartola-10y', 0, 163.1, 20.00], ['bartola-300b-se', 0, 208.3, 10.00],
  ['bartola-vt25', 0, 196.2, 20.00], ['bartola-2z27l', 0, 119.1, 4.00],
  // and on thin models, further off: the 3B7 (two sheet rows, both at 0 V) 10 % and the EML 20A (one factory point whose
  // numbers disagree) 19 % above the record's plate; the 2P29L 36 % above, its model a traced valve that runs cooler than
  // the build's (the valve's fit note)
  ['bartola-3b7', 0, 223.2, 20.00], ['bartola-eml20a', 0, 234.0, 9.63], ['bartola-2p29l', 0, 168.4, 20.00],
  // 4P1L Gen3: 15 Ω × 0.584 A and half the starved filament's 1.65 V put the grid at −9.70 V, where the 2013 trace's
  // valve, hotter than the build's (the valve's fit note), passes 41.6 mA against 34
  ['bartola-4p1l-gen3', 0, 148.3, 41.63],
  // 300B: fixed bias at the record's −76 V; the 380 V rail less the transformer's copper. 80.6 mA against the record's
  // 80 (82.0 before the 300B was refitted with its average point moving under drive, #20)
  ['bartola-300b-se', 2, 363.4, 83.73],
  // 26 Gen1 and Gen2: filament bias as Gen3 (10 Ω × 0.85 A and × 0.76 A, and half the 1.5 V), where the sheet's emission
  // gives about 8.3 and 6.8 mA against the author's 7 and 4.5 (the starved filaments, in each record's bias note)
  ['bartola-26-gen1', 0, 150.3, 8.28], ['bartola-26-gen2', 0, 132.7, 6.84],
  // 45 SE: the gyrator holds the 6J5's 7 mA, where the 6J5's model at the five LEDs' −8.71 V sits about 9 V below the
  // record's 256.9; the 45 at the record's fixed −62 V passes 35.8 mA against 34 (the record's bias claim says the bench
  // needs −64.3 V for 34), through the 2.5 kΩ decoupling resistor and the transformer's 164 Ω
  ['bartola-45-se', 0, 247.8, 7.00], ['bartola-45-se', 1, 297.2, 34.84],
  // Ciuffoli 300B: both stages self-biased from the modelled B+ of about 377 V, not the schematic's 400 V (the supply's
  // own note): the D3a at 19 mA with its plate at 186 V, the 300B at 62 mA with 62 V on its 1 kΩ
  ['ciuffoli-300b-se', 0, 200.3, 19.87], ['ciuffoli-300b-se', 1, 323.9, 66.24],
  ['ciuffoli-845', 0, 193.0, 1.672], ['ciuffoli-845', 1, 313.1, 22.01], ['ciuffoli-845', 2, 870.0, 93.17],
  // Ciuffoli D3a headphone amplifier: from the held 190 V, the middle of the schematic's 180–200 V, the D3a's model (one
  // sheet point) passes 17.2 mA against the stated 18, which it draws from about 198 V (the record's own va_note)
  ['ciuffoli-headphone-d3a', 0, 182.6, 16.82],
  // Millett 300B: every stage from the parts. The second 7044's grid is wired to the first's plate (E18), so its 9 kΩ
  // drops that plate's 99 V and the bias; it hangs from the tap (E19), 337 V. The schematic marks 3.1 V, about 113 V and
  // 12 mA there, and about 90 mA in the 300B, whose model passes 87.5 at the stated −65 V
  ['millett-300b-se', 0, 95.2, 10.52], ['millett-300b-se', 1, 221.9, 11.94], ['millett-300b-se', 2, 329.4, 98.02],
  // Mayer's 6CB5A amplifiers, from the winding down: the schematic marks 6 V and about 75 V on their 1 kΩ resistors, and
  // the text 70 to 75 mA; the bench gives 5.8 V and 69.8 mA, and in the low-cost one 4.6 V (4.5) and 73.3 mA
  ['mayer-6cb5a-se', 0, 273.3, 5.78], ['mayer-6cb5a-se', 1, 335.6, 69.74], ['mayer-6cb5a-rc', 0, 219.6, 4.60], ['mayer-6cb5a-rc', 1, 352.4, 73.30],
  // the 6AH4's point is the bench's own (no voltages are drawn); the octal preamplifier's 6GL7 runs at the stated 25 mA
  ['mayer-6ah4-line', 0, 268.5, 26.19], ['mayer-octal-line', 0, 155.4, 24.88],
  // Millett's 26A7: the current source holds 30 mA, 6.0 V on the 200 Ω as drawn; the traced valve then stands 28 V across
  // itself, about 34 V at the plates where the schematic marks about 30
  ['millett-26a7-line', 0, 28.4, 30.00],
  // JE Labs' four, from the winding down, against the voltages marked on the schematics. Simple 45: 1.3 V and 54 V on the
  // cathodes (1.5, 55). 2A3: 2.2, 65 and 54 V (2.2, 64, 50). 300B: 2.1, 102 and 73 V (2, 98, 70). 10: 3.4, 97 and 39 V
  // (3.4, 86, 39); the direct-coupled 6SN7s follow the plate before them, and their current stays within 0.4 mA
  ['jelabs-45-se', 0, 154.6, 1.34], ['jelabs-45-se', 1, 268.5, 36.23],
  ['jelabs-2a3-se', 0, 53.6, 2.17], ['jelabs-2a3-se', 1, 214.6, 2.95], ['jelabs-2a3-se', 2, 288.8, 61.43],
  ['jelabs-300b-se', 0, 92.5, 4.47], ['jelabs-300b-se', 1, 198.3, 4.34], ['jelabs-300b-se', 2, 360.4, 82.79],
  ['jelabs-10-se', 0, 85.0, 3.37], ['jelabs-10-se', 1, 230.9, 4.43], ['jelabs-10-se', 2, 423.3, 19.65],
  // the SEA-1 from its 395 V: 9.4, 13.1 and 56 V of bias where the note marks 9.5, 13.0 and 55.5; the three 2A3s' grids
  // return to 11 V (E22), and part of the 6J5's resistor stays outside its capacitor
  ['one-electron-sea1', 0, 208.0, 2.10], ['one-electron-sea1', 1, 215.5, 13.11], ['one-electron-sea1', 2, 286.6, 145.9],
  // Tubelab SE: the current source holds 12 mA, and the trimmer's 227 Ω puts the 5842 near the 175 V the author sets
  ['tubelab-se-2a3', 0, 175.4, 12.00], ['tubelab-se-2a3', 2, 292.9, 49.57],
  // JE Labs' line stage: 175.8 V on the first plate and 177.1 V on the follower's cathode (175 and 178 marked)
  ['jelabs-line', 0, 169.2, 3.02], ['jelabs-line', 1, 98.3, 7.38],
  // DHTRob: a 56 and a 71A on regulated supplies, the 5842 on a bridge with an EZ80 behind it, both halves of a 5687, a 26
  // on a plate choke, and a 6C33C with the drop of its transformer maker's 54.2 Ω
  ['dhtrob-71a-headphone', 0, 109.0, 2.71], ['dhtrob-71a-headphone', 1, 175.9, 19.58], ['dhtrob-5842-headphone', 0, 139.8, 16.62],
  ['dhtrob-unique', 0, 132.6, 28.51], ['dhtrob-replique', 0, 169.1, 6.10],
  ['dhtrob-6c33c', 0, 195.2, 19.36], ['dhtrob-6c33c', 1, 181.4, 167.1],
  // the two SRPP drivers (E24): the lower valve of each pair
  ['jelabs-srpp-2a3', 0, 147.9, 0.765], ['jelabs-srpp-2a3', 1, 266.0, 56.3], ['kennedy-45', 0, 158.6, 1.376], ['kennedy-45', 1, 239.0, 44.08],
  // DHTRob's two parafeed line stages (E25): the 76 on its current source and LED, 121.6 V against about 126 marked; the
  // lower 6N6P at its sheet's current for 330 Ω, more than the author's samples pass
  ['dhtrob-76-parafeed', 0, 121.6, 7.00], ['dhtrob-6n6p-parafeed', 0, 136.4, 14.52],
  // Millett's Jonokuchi: the driver on two LEDs, 3.6 V, passes less than the author's 1 mA; the output half as marked
  ['millett-jonokuchi', 0, 256.5, 0.724], ['millett-jonokuchi', 1, 280.1, 36.97],
  ['mayer-6ge5-stereo', 0, 194.8, 4.94], ['mayer-6ge5-stereo', 1, 293.3, 56.57],
  ['dhtrob-magique', 0, 130.8, 9.00], ['dhtrob-magique', 1, 273.6, 36.97],
  ['tubelab-sse', 0, 236.2, 9.30], ['tubelab-sse', 1, 404.9, 58.12],
  // four diodes and 560 Ω under the gyrator's 7 mA; the 45's −62 V against the + end of its filament
  ['bartola-45-se-2019', 0, 220.2, 7.00], ['bartola-45-se-2019', 2, 292.4, 37.18],
  // the three pentode drivers (E30), each screen from its own parts. JE Labs' 6C6: 160 V on its plate and 86 on its screen
  // (152 and 76 marked). The 813 on a fixed −75 V: RCA's average valve passes 73 mA there, the author's 100. La Luxuriante with
  // a 6C6 in the EF37A's place
  ['jelabs-radiotron-2a3', 0, 157.6, 1.852], ['jelabs-radiotron-2a3', 1, 272.4, 57.74],
  ['millett-813-se', 0, 262.3, 33.07], ['millett-813-se', 1, 792.0, 72.63],
  ['millett-r120-se', 0, 120.2, 2.915], ['millett-r120-se', 1, 168.4, 6.456], ['millett-r120-se', 2, 255.5, 58.42]
];
test('E13: the parts set every design\'s operating points, each with its stated gap', () => {
  for (const d of D.designs) {
    const sp = W.solvePoints(d, env);
    assert.ok(sp.converged, d.id + ' does not settle');
    assert.ok(sp.rounds <= 9, d.id + ' takes ' + sp.rounds + ' rounds');   // nine for the Magique, whose supply starts with 2 µF and gives way the most
    const rows = E13.filter(x => x[0] === d.id);
    assert.ok(rows.length, d.id + ' is not in the E13 table');
    for (const [, i, va, ia] of rows) {
      const r = sp.rows.find(x => x && x.i === i);
      assert.ok(['parts', 'set'].includes(r.how), `${d.id} stage ${i}: ${r.how}`);
      near(r.va, va, 0.01, `${d.id} stage ${i} va`);
      near(r.ia * 1000, ia, 0.01, `${d.id} stage ${i} ia`);
    }
  }
  // by hand, the 45 of Plinth 45: vk = ia·Rk, va = B+ less the transformer's copper and vk
  const sp = W.solvePoints(designs['plinth-45'], env), r = sp.rows[1], rk = 1750;
  near(r.vk, r.ia * rk, 1e-6, 'vk = ia·Rk');
  near(r.va, sp.rails.bplus.v - r.ia * 150 - r.vk, 1e-3, 'va = B+ − ia·rp − vk');
});

test('#29: a current source set past what its valve can pass warns, in words, and the stage runs at what the valve passes', () => {
  // as recorded: the 71A's FET gyrator holds 18 mA with the feed's remaining volts across it
  const d = designs['bartola-71a'], sp = W.solvePoints(d, env), r = sp.rows[0];
  const ok = W.stress(d, env, sp).find(x => x.key === 'load0' && x.q === 'margin');
  assert.equal(ok.level, 'ok');
  near(ok.value, r.vfeed - r.vk - r.va, 1e-9, 'headroom = feed less cathode and plate');
  assert.ok(ok.value > 50, `${ok.value} V across the current source`);
  // set to 200 mA: with the whole feed across it the 71A passes far less; the source runs out of volts
  const e = JSON.parse(JSON.stringify(d)); e.stages[0].ia_mA = 200;
  const sp2 = W.solvePoints(e, env), r2 = sp2.rows[0], x = W.stress(e, env, sp2).find(y => y.key === 'load0' && y.q === 'margin');
  assert.ok(r2.room && r2.ia < 0.1, `${r2.ia * 1000} mA`);
  near(r2.va + r2.vk, r2.vfeed, 1e-9, 'the whole feed across the valve');
  assert.equal(x.level, 'warn'); assert.equal(x.value, 0);
  assert.match(x.words, /^The FET gyrator is set to 200 mA, but the 71-A passes only \d+ mA with the whole \d+ V feed across it\. The FET gyrator runs out of volts, and the stage runs at \d+ mA\.$/);
});

test('E14 by hand on Plinth 45: each part against its rating, the supply capacitors at switch-on', () => {
  const d = designs['plinth-45'], sp = W.solvePoints(d, env), st = W.stress(d, env, sp);
  const at = (key, ref, q) => { const x = st.find(y => y.key === key && y.ref === ref && y.q === q); assert.ok(x, `no ${key} ${ref} ${q}`); return x; };
  const r1 = sp.rows[1], r0 = sp.rows[0];
  near(at('stage1', 'V', 'plate').value, r1.va * r1.ia, 1e-9, '45 plate');
  assert.equal(at('stage1', 'V', 'plate').level, 'ok');
  near(at('bias1', 'Rk', 'heat').value, r1.ia * r1.ia * 1750, 1e-9, 'Rk heat');
  near(at('bias1', 'Ck', 'volts').value, r1.vk, 1e-9, 'Ck volts');
  // the C3g has room with these parts; with half the resistor in its cathode it is near its plate rating: a warning, in
  // words (its 7.5 kΩ dropper keeps it from going further)
  const c3g = at('stage0', 'V', 'plate');
  near(c3g.value, r0.va * r0.ia, 1e-9, 'C3g plate'); assert.equal(c3g.level, 'ok'); assert.equal(c3g.rating, 3.5);
  const hot = JSON.parse(JSON.stringify(d)); hot.stages[0].bias.params.r_ohm = 125;
  const c = W.stress(hot, env, W.solvePoints(hot, env)).find(y => y.key === 'stage0' && y.ref === 'V' && y.q === 'plate');
  assert.equal(c.level, 'warn'); assert.match(c.words, /The C3g runs at 9\d % of its plate rating/);
  // the supply: every capacitor at the no-load charge, the rectifier's reverse voltage twice the winding's peak
  const T = M.supplyTree(sp.rec, { tubes, railsOnly: true, drawn: true }).rails.bplus.sim;
  for (const ref of ['C1', 'C2', 'C3']) { const c = at('supply:bplus', ref, 'volts'); near(c.value, T.noLoad, 1e-9, ref); assert.equal(c.when, 'at switch-on'); assert.equal(c.level, 'unknown'); }
  near(at('supply:bplus', 'V1', 'piv').value, 2 * T.vpk, 1e-9, 'PIV');
  near(at('supply:bplus', 'L1', 'current').value, T.series[0].i_dc * 1000, 1e-9, 'L1');
  assert.equal(at('supply:bplus', 'C1', 'cin').level, 'ok');
  // one 7.5 kΩ dropper per channel: its own current through it
  near(at('supply:c3g-feed', 'Rd', 'heat').value, Math.pow(r0.ia, 2) * 7500, 1e-3, 'dropper');
  // the LL2765's own rating (its sheet's heat limit) reaches the output transformer through the part
  const opt = at('load1', 'OPT', 'current');
  assert.equal(opt.rating, 180); assert.equal(opt.rated_by, 'part'); assert.equal(opt.level, 'ok');
  // a part with no rating raises nothing
  assert.ok(st.filter(x => x.level === 'unknown').every(x => x.words === null));
  // the recorded points (an anchored build): the C3g at 2.6 W of its 3.5 W
  const an = W.stress(d, env, { rec: d, rows: [] }).find(x => x.key === 'stage0' && x.q === 'plate');
  near(an.value, 2.6, 1e-9, 'C3g recorded'); assert.equal(an.level, 'ok');
});

// a 45 headphone amp from an empty board: the valve, its bias, an output transformer, a filament board, the input
function build45(rk, supply) {
  let o = Bd.blank('headphone', cat);
  const put = (key, stud, b) => { o = edit(Bd.put(o, cat, key, stud, b), key + ' ' + stud); };
  assert.equal(Bd.ready(o, cat), false);
  put('stage0', 'valve', brick('valve:45'));
  const R = brick('resistor'); R.v.value = rk; R.rating = 5; put('bias0', 'cathode', R);
  const T = brick('output-transformer'); T.v.zp_ohm = 3500; T.v.set = 'headphone'; put('plate0', 'plate', T);
  put('fil0', 'board', brick('board:coleman-filament-regulator'));
  const G = brick('resistor'); G.v.value = 100000; put('input', 'in', G);
  if (supply === 'lab') { const L = brick('lab-supply'); L.v.value = 300; put('bplus', 'board', L); }
  else {
    const w = brick('winding'); w.v.v_rms = 300; put('bplus', 'ac', w);
    put('bplus', 'rect', brick('rect:si'));
    const c1 = brick('capacitor'); c1.v.value = 47; c1.rating = supply.c1; put('bplus', 'c1', c1);
    put('bplus', 's1', brick('choke'));
    const c2 = brick('capacitor'); c2.v.value = 220; c2.rating = 450; put('bplus', 'c2', c2);
  }
  return o;
}

test('a 45 built from an empty board: placed brick by brick, ready, and simulated', () => {
  const o = build45(1800, 'lab');
  assert.equal(Bd.ready(o, cat), true);
  assert.equal(o.stages[0].bias.use, 'cathode-r');
  assert.equal(o.stages[0].load.use, 'output-transformer');
  assert.equal(o.input.use, 'input-grid-leak');
  // the filament board took the 45's own filament from the valve
  const fil = Bd.filOf(o, 0);
  assert.deepEqual([fil.use, fil.params.a, fil.params.filament_v], ['coleman-filament-regulator', 1.5, 2.5]);
  // the headphone set's tap nearest 32 Ω
  assert.equal(o.stages[0].load.params.tap, '32');
  assert.deepEqual(M.validateDesign(Object.assign({ id: 'workshop' }, o), env), [], 'the board\'s record is a valid design');
  const sp = W.solvePoints(o, env);
  assert.ok(sp.converged);
  near(sp.rows[0].vk, sp.rows[0].ia * 1800, 1e-6, 'vk');
  const e = W.evaluate(sp.rec, env, { unit: 'W', value: 0.1 }, { drawn: true });
  assert.ok(e.res.maxOut.p > 0.5, 'max power ' + e.res.maxOut.p);
});

test('a part takes the place of its like, and is not offered where it would undo a plot that works', () => {
  const of = (type, v, rating) => Object.assign(brick(type), { v, rating });
  let rec = Bd.blank('headphone', cat, {});
  rec = edit(Bd.put(rec, cat, 'stage0', 'valve', brick('valve:45')), 'the 45');
  rec = edit(Bd.put(rec, cat, 'input', 'in', brick('pot')), 'the volume control');
  rec = edit(Bd.put(rec, cat, 'bias0', 'cathode', of('resistor', { value: 220 }, 2)), '220 Ω');
  const plot = key => Bd.plotByKey(rec, cat, key), rk = () => rec.stages[0].bias.params.r_ohm;
  // a resistor dropped on the cathode's resistor swaps it, and glows on it; with the capacitor there too, it still does
  const r18 = of('resistor', { value: 1800 }, 2);
  assert.equal(Bd.swaps(rec, cat, 'bias0', 'cathode', r18), 'resistor');
  rec = edit(Bd.put(rec, cat, 'bias0', 'cathode', r18), '1.8 kΩ on 220 Ω');
  assert.equal(rk(), 1800); assert.equal(plot('bias0').bricks.length, 1);
  assert.equal(Bd.swaps(rec, cat, 'bias0', 'cathode', of('capacitor', { value: 100 }, 100)), null);
  rec = edit(Bd.put(rec, cat, 'bias0', 'cathode', of('capacitor', { value: 100 }, 100)), 'the bypass capacitor');
  rec = edit(Bd.put(rec, cat, 'bias0', 'cathode', of('resistor', { value: 1500 }, 2)), '1.5 kΩ on 1.8 kΩ');
  assert.equal(rk(), 1500); assert.equal(plot('bias0').module, 'cathode-rc');
  // a grid leak on the volume control would make nothing: not offered; nor is a resistor in a transformer's place
  assert.equal(Bd.spoils(rec, cat, 'input', 'in', r18), true);
  rec = edit(Bd.put(rec, cat, 'plate0', 'plate', brick('output-transformer')), 'the output transformer');
  assert.equal(Bd.spoils(rec, cat, 'plate0', 'plate', r18), true);
  // a real supply may start over a lab supply, a stray capacitor may not
  rec = edit(Bd.put(rec, cat, 'bplus', 'board', brick('lab-supply')), 'the lab supply');
  assert.equal(Bd.spoils(rec, cat, 'bplus', 'ac', brick('winding')), false);
  assert.equal(Bd.spoils(rec, cat, 'bplus', 'c1', of('capacitor', { value: 47 }, 450)), true);
});

test('a value placed on the board stays on the record when it equals the module\'s default', () => {
  // 0.1 µF is the coupling module's default; the bench reads a stage's params as given, so a trimmed value would drop the
  // grid leak from the driver's load and change its gain
  const build = cc => {
    let rec = Bd.blank('speaker', cat);
    const put = (key, stud, b) => { rec = edit(Bd.put(rec, cat, key, stud, b), 'put ' + b.key + ' on ' + key); };
    const val = (key, v, rating) => { const b = brick(key); b.v.value = v; if (rating != null) b.rating = rating; return b; };
    put('bplus', 'board', brick('lab-supply')); put('input', 'in', brick('pot'));
    put('stage0', 'valve', brick('valve:45')); put('fil0', 'board', brick('board:coleman-filament-regulator')); put('plate0', 'plate', brick('output-transformer'));
    put('bias0', 'cathode', val('resistor', 1500, 3)); put('bias0', 'cathode', val('capacitor', 100, 100));
    put('new', 'valve', brick('valve:6sl7gt')); put('heater', 'board', val('lab-supply', 6.3));
    put('plate0', 'plate', val('resistor', 1e5)); put('bias0', 'cathode', val('resistor', 1500)); put('bias0', 'cathode', val('capacitor', 100, 50));
    put('couple0', 'in', val('capacitor', cc, 630)); put('couple0', 'grid', val('resistor', 220000));
    return rec;
  };
  const gain = rec => { const sp = W.solvePoints(rec, env); return W.evaluate(sp.rec || rec, env, { value: 1, unit: 'W' }, { drawn: true }).res.gainDb; };
  const a = build(0.1), b = build(0.22);
  assert.equal(a.stages[0].couple.params.c_uF, 0.1);
  assert.ok(Math.abs(gain(a) - gain(b)) < 1e-6, `the coupling capacitor changed the mid-band gain: ${gain(a)} dB against ${gain(b)} dB`);
});

test('a B+ supply assembles brick by brick: a draft with ghost studs, then the module', () => {
  let o = build45(1800, 'lab');
  o = edit(Bd.remove(o, cat, 'bplus', 0), 'remove the lab supply');
  assert.equal(Bd.bplusOf(o, cat), null);
  assert.ok(Bd.report(o, cat).some(x => x.key === 'feed0' && x.level === 'block'));
  const steps = [['ac', 'winding'], ['rect', 'rect:si'], ['c1', 'capacitor'], ['s1', 'choke'], ['c2', 'capacitor']];
  steps.forEach(([stud, key], k) => {
    o = edit(Bd.put(o, cat, 'bplus', stud, brick(key)), 'B+ ' + stud);
    const p = Bd.plotByKey(o, cat, 'bplus');
    if (k < steps.length - 1) {
      assert.equal(p.draft, true, 'a draft after ' + stud);
      assert.ok(p.ghosts.some(g => g.module === 'bplus-supply'), 'a ghost of the B+ supply after ' + stud);
      assert.ok(Bd.report(o, cat).some(x => x.key === 'bplus' && x.level === 'block'));
    } else assert.equal(p.module, 'bplus-supply');
  });
  assert.equal(Bd.ready(o, cat), true);
  assert.equal(o.stages[0].feed, Bd.bplusOf(o, cat).id);
  const sp = W.solvePoints(o, env);
  assert.ok(sp.converged);
  assert.ok(sp.rails[Bd.bplusOf(o, cat).id].v > 300);
});

test('E14 fails a 45 on 220 Ω and a 400 V capacitor at switch-on, in words', () => {
  const hot = build45(220, 'lab'), sh = W.solvePoints(hot, env), s1 = W.stress(hot, env, sh).find(x => x.key === 'stage0' && x.q === 'plate');
  assert.equal(s1.level, 'fail');
  assert.match(s1.words, /^The 45 failed: \d+(\.\d)? W, past the 9\.9 W of its sheet's highest operating row \(the sheet states no maximum\)\.$/);
  assert.equal(s1.rated_by, 'row');
  const ok = build45(1800, 'lab'), s2 = W.stress(ok, env).find(x => x.key === 'stage0' && x.q === 'plate');
  assert.equal(s2.level, 'ok');
  const cap = build45(1800, { c1: 400 }), sc = W.stress(cap, env), c1 = sc.find(x => x.key.startsWith('supply:') && x.ref === 'C1' && x.q === 'volts');
  assert.equal(c1.level, 'fail'); assert.equal(c1.when, 'at switch-on');
  assert.match(c1.words, /^4\d\d V at switch-on on a 400 V capacitor \(C1\)\.$/);
  const safe = W.stress(build45(1800, { c1: 450 }), env).find(x => x.key.startsWith('supply:') && x.ref === 'C1' && x.q === 'volts');
  assert.equal(safe.level, 'ok');
});

test('edits keep what the board does not draw, re-derive on a valve swap, and answer in words', () => {
  // a designer's starved filament survives an edit elsewhere; a new valve resets it to the valve's own
  const d = Bd.open(designs['bartola-01a-gen2'], cat), fid = d.stages[0].filament.feed;
  const before = d.supplies.find(s => s.id === fid).params.a;
  const rg = Bd.plotByKey(d, cat, 'input').bricks[0];
  const o = edit(Bd.change(d, cat, 'input', 0, { v: { value: rg.v.value * 2 } }), 'grid leak');
  assert.equal(o.supplies.find(s => s.id === fid).params.a, before);
  assert.equal(o.game.anchored, false, 'a DC-path edit lets go of the recorded points');
  assert.equal(o.stages[0].filament.note, d.stages[0].filament.note);
  const o2 = edit(Bd.put(o, cat, 'stage0', 'valve', brick('valve:26')), 'a 26');
  assert.equal(o2.supplies.find(s => s.id === fid).params.a, tubes['26'].filament.a);
  // a load swap retaps the transformer, and only the tap
  let h = build45(1800, 'lab');
  const taps = JSON.stringify(h.stages[0].load.params.taps);
  h = edit(Bd.put(h, cat, 'load', 'load', brick('load:phones-300')), 'phones');
  assert.equal(h.stages[0].load.params.tap, '300');
  assert.equal(JSON.stringify(h.stages[0].load.params.taps), taps);
  assert.equal(h.type, 'headphone');
  // put then remove leaves the record as it was
  const base = build45(1800, 'lab'), ck = brick('capacitor'); ck.v.value = 220;
  const withCk = edit(Bd.put(base, cat, 'bias0', 'cathode', ck), 'Ck');
  assert.equal(withCk.stages[0].bias.use, 'cathode-rc');
  const back = edit(Bd.remove(withCk, cat, 'bias0', 1), 'remove Ck');
  assert.ok(same(back, base));
  // a brick where it does not fit is refused in words
  assert.match(Bd.put(base, cat, 'plate0', 'plate', brick('capacitor')).error, /does not go on the plate of/);
  assert.match(Bd.put(base, cat, 'input', 'in', brick('valve:45')).error, /does not go on/);
});

test('E13 and E14 on Plinth 45 stay inside the play budget', () => {
  const d = designs['plinth-45'];
  W.stress(d, env); // warm the caches as a live board would
  const t0 = process.hrtime.bigint();
  const sp = W.solvePoints(d, env); W.stress(d, env, sp);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(ms < 150, `E13 and E14 took ${ms.toFixed(0)} ms`);
});

test('a straight wire: plate to grid takes the gap alone, and the board says what the next cathode needs (E18)', () => {
  const o = Bd.open(designs['millett-300b-se'], cat), wire = cat.byKey.link, cap = Object.assign({}, cat.byKey.capacitor, { v: { value: 0.1 } }), leak = Object.assign({}, cat.byKey.resistor, { v: { value: 470000 } });
  assert.equal(Bd.plotByKey(o, cat, 'couple0').module, 'direct-coupling');
  // a capacitor over the wire is the start of the other coupling: the wire goes, and with a grid leak it is made
  assert.equal(Bd.spoils(o, cat, 'couple0', 'in', cap), false, 'a capacitor may take the wire\'s place');
  const a = Bd.put(o, cat, 'couple0', 'in', cap).rec, b = Bd.put(a, cat, 'couple0', 'grid', leak).rec;
  assert.deepEqual([Bd.plotByKey(a, cat, 'couple0').draft, Bd.plotByKey(b, cat, 'couple0').module], [true, 'capacitor-coupling']);
  // and the wire put back takes the whole gap again
  const c = Bd.put(b, cat, 'couple0', 'in', wire).rec, p = Bd.plotByKey(c, cat, 'couple0');
  assert.deepEqual([p.module, p.bricks.length], ['direct-coupling', 1]);
  assert.equal(c.game.anchored, false, 'a wire passes the plate\'s DC, so the recorded points are let go');
  // a resistor sized for a capacitor-coupled stage is far too small under a wired grid: the report says the size, in words
  const small = Bd.change(o, cat, 'bias1', 0, { v: { value: 820 } }).rec, note = Bd.report(small, cat).find(x => x.key === 'bias1' && x.level === 'note');
  assert.ok(note && /about 103 V/.test(note.text) && /near 8\.9 kΩ/.test(note.text), note && note.text);
  // fixed bias cannot hold a grid at a plate's voltage, and a wire at a line output would put it on the next amplifier
  const f = JSON.parse(JSON.stringify(o)); f.stages[1].bias = { use: 'fixed-bias', params: { v: -9 }, feed: 'bias' };
  assert.ok(Bd.report(f, cat).some(x => x.key === 'bias1' && x.level === 'block' && /fixed bias cannot hold it/.test(x.text)));
  const line = Bd.open(designs['bartola-2p29l'], cat), wired = JSON.parse(JSON.stringify(line)); wired.stages[0].couple = { use: 'direct-coupling' };
  assert.ok(Bd.report(wired, cat).some(x => x.key === 'couple0' && x.level === 'block' && /high voltage on the next amplifier/.test(x.text)));
});

test('a wire on a stage\'s feed hangs it from the next stage\'s transformer, and only from there (E19)', () => {
  const o = Bd.open(designs['millett-300b-se'], cat), wire = cat.byKey.link;
  assert.equal(Bd.plotByKey(o, cat, 'feed1').module, 'output-tap');
  // the first stage has no transformer in front of it, nor has the output stage: refused, in words, and never lit
  for (const key of ['feed0', 'feed2']) { assert.match(Bd.put(o, cat, key, 'in', wire).error, /output transformer/); assert.equal(Bd.spoils(o, cat, key, 'in', wire), true, key); }
  // taken off, the driver is fed from the B+ again; put back, it hangs from the tap, at the module's own 43 % for a plain wire
  const off = Bd.remove(o, cat, 'feed1', 0).rec; assert.equal(off.stages[1].feed, 'ht');
  const on = Bd.put(off, cat, 'feed1', 'in', wire).rec, x = on.supplies.find(s => s.id === on.stages[1].feed);
  assert.deepEqual([x.use, x.from], ['output-tap', 'ht']); assert.equal(Ds.tapOf(Ds.normalize(on), 1), 0.43);
  // with the output transformer gone the report asks for it
  const none = JSON.parse(JSON.stringify(o)); delete none.stages[2].load;
  assert.ok(Bd.report(none, cat).some(q => q.key === 'feed1' && q.level === 'block' && /that stage has none/.test(q.text)));
});

test('a wire on a stage\'s feed shares the next stage\'s filter node where there is no transformer to tap', () => {
  // JE Labs' 300B: both halves of the 6SN7 hang from one 4.7 kΩ and 47 µF, which the board shows once
  const o = Bd.open(designs['jelabs-300b-se'], cat), f0 = Bd.plotByKey(o, cat, 'feed0'), f1 = Bd.plotByKey(o, cat, 'feed1'), wire = cat.byKey.link;
  assert.deepEqual([f0.shared, f0.bricks.map(b => b.type), f0.module, f0.draft], [1, ['link'], null, false]);
  assert.deepEqual([f1.shared, f1.module, f1.bricks.length], [undefined, 'rc-decouple', 2]);
  assert.equal(Bd.plotByKey(Bd.open(designs['jelabs-2a3-se'], cat), cat, 'feed0').shared, undefined, 'the 2A3 amplifier\'s first stage has a filter of its own');
  // off: straight from the B+; on again: the same node; a resistor in its place: a feed of its own, and the driver keeps its
  const off = Bd.remove(o, cat, 'feed0', 0).rec; assert.equal(off.stages[0].feed, 'bplus'); assert.equal(Bd.plotByKey(off, cat, 'feed0').direct, true);
  const on = Bd.put(off, cat, 'feed0', 'in', wire).rec; assert.equal(on.stages[0].feed, 'driver'); assert.equal(Bd.spoils(on, cat, 'feed0', 'in', wire), true, 'a second wire changes nothing');
  const own = Bd.put(o, cat, 'feed0', 'in', Object.assign({}, cat.byKey.resistor, { v: { value: 10000 } })).rec;
  assert.notEqual(own.stages[0].feed, 'driver'); assert.equal(own.stages[1].feed, 'driver'); assert.equal(own.supplies.find(x => x.id === 'driver').params.r_ohm, 4700);
  // a stage with a dropper of its own loses it when it moves to the next one's node, and nothing else hangs in the air
  const dn = Bd.put(own, cat, 'feed0', 'out', Object.assign({}, cat.byKey.capacitor, { v: { value: 47 } })).rec, back = Bd.put(dn, cat, 'feed0', 'in', wire).rec;
  assert.equal(back.stages[0].feed, 'driver'); assert.equal(back.supplies.length, o.supplies.length);
  // with the driver's own feed taken off both run from the B+, and there is no node left to share
  const bare = Bd.remove(Bd.remove(o, cat, 'feed1', 1).rec, cat, 'feed1', 0).rec;
  assert.deepEqual(bare.stages.slice(0, 2).map(q => q.feed), ['bplus', 'bplus']); assert.match(Bd.put(bare, cat, 'feed0', 'in', wire).error, /dropper that feeds it/);
});

test('an AC winding on a filament: the valve\'s own voltage, its hum worked out, and never under a filament bias (E21)', () => {
  const o = Bd.open(designs['jelabs-300b-se'], cat), w = cat.byKey['heater-winding'], f = Bd.plotByKey(o, cat, 'fil2');
  assert.deepEqual(f.bricks.map(b => [b.type, b.stud, b.v.value]), [['heater-winding', 'ac', 5]]);
  const off = Bd.remove(o, cat, 'fil2', 0).rec; assert.ok(Bd.report(off, cat).some(x => x.key === 'fil2' && x.level === 'block' && /an AC winding/.test(x.text)));
  // the brick says 6.3 V; on a 300B it gives 5
  const on = Bd.put(off, cat, 'fil2', 'ac', w).rec, x = on.supplies.find(q => q.id === on.stages[2].filament.feed); assert.deepEqual([x.v, x.ac], [5, true]);
  assert.ok(Bd.ready(on, cat)); assert.ok(Bd.report(on, cat).some(q => q.key === 'fil2' && q.level === 'note' && /twice the mains/.test(q.text)));
  const mv = r => W.evaluate(r, env, { value: 1, unit: 'W' }).tree.hum;
  assert.ok(Math.abs(mv(on).total_rms - mv(o).total_rms) < 1e-9); assert.ok(mv(on).filament_rms > 5e-3);
  // a filament board in its place takes that hum away
  const dc = Bd.put(on, cat, 'fil2', 'board', cat.byKey['board:coleman-filament-regulator']).rec; assert.ok(mv(dc).filament_rms < 1e-4, 'DC');
  // a bias made of the filament's own current needs DC
  const b = Bd.open(designs['bartola-26-gen1'], cat), key = Bd.project(b, cat).find(p => p.kind === 'filament').key, ac = Bd.put(b, cat, key, 'ac', w).rec;
  assert.ok(Bd.report(ac, cat).some(q => q.key === 'bias0' && q.level === 'block' && /has to be DC/.test(q.text)));
});

test('values a brick carries quietly: part of a cathode resistor outside its capacitor, a grid leak to a voltage (E22)', () => {
  const o = Bd.open(designs['one-electron-sea1'], cat), v = key => Bd.plotByKey(o, cat, key).bricks.map(b => b.v);
  assert.deepEqual(v('bias0'), [{ value: 3480, open: 1000 }, { value: 470 }]); assert.deepEqual(v('couple1'), [{ value: 0.56 }, { value: 150000, to_v: 11 }]);
  assert.deepEqual(Bd.plotByKey(Bd.open(designs['plinth-45'], cat), cat, 'bias0').bricks[0].v, { value: 250 }, 'the usual resistor carries nothing');
  // a plain resistor in its place takes them away, and the bias with them
  const r = Bd.put(o, cat, 'couple1', 'grid', Object.assign({}, cat.byKey.resistor, { v: { value: 150000 } })).rec;
  assert.equal(r.stages[1].couple.params.return_v, undefined); near(W.solvePoints(r, env).rows[2].ia, 0.1305, 0.01, 'without the lift the 2A3s draw less than their 146 mA');
});

test('a follower board takes its current from the rails its recipe names', () => {
  const o = Bd.open(designs['tubelab-se-2a3'], cat); assert.deepEqual(o.stages[1].feeds, { pos: 'bplus', neg: 'bias' });
  // placed as a player would, between a driver and an output stage: from the build's own B+, and the bias supply once there is one
  let rec = Bd.blank('speaker', cat); const put = (key, stud, b) => { rec = edit(Bd.put(rec, cat, key, stud, b), 'put ' + b.key); };
  put('bplus', 'board', brick('lab-supply')); put('stage0', 'valve', brick('valve:2a3')); put('new', 'valve', brick('valve:417a')); put('new', 'valve', brick('board:tubelab-powerdrive'));
  const s = rec.stages.find(x => x.use === 'tubelab-powerdrive'); assert.deepEqual(s.feeds, { pos: rec.supplies.find(x => x.v === 300).id });
  assert.equal(Bd.put(rec, cat, 'new', 'valve', brick('board:bartola-source-follower')).error || Bd.put(rec, cat, 'new', 'valve', brick('board:bartola-source-follower')).rec.stages.find(x => x.use === 'bartola-source-follower').feeds, undefined, 'the other board brings its own supplies');
});

test('a wire for a plate load makes a cathode follower, whose cathode has to be free to move (E23)', () => {
  const o = Bd.open(designs['jelabs-line'], cat), p = Bd.plotByKey(o, cat, 'plate1'); assert.deepEqual([p.module, p.bricks.map(b => b.type)], ['cathode-output', ['link']]);
  assert.ok(Bd.ready(o, cat));
  const cap = Object.assign({}, cat.byKey.capacitor, { v: { value: 100 } }), bad = Bd.put(o, cat, 'bias1', 'cathode', cap).rec;
  assert.ok(Bd.report(bad, cat).some(x => x.key === 'bias1' && x.level === 'block' && /shorts it to ground/.test(x.text)));
  // a resistor in the wire's place, and it is an ordinary stage again; the wire back, a follower
  const r = Bd.put(o, cat, 'plate1', 'plate', Object.assign({}, cat.byKey.resistor, { v: { value: 22000 } })).rec; assert.equal(r.stages[1].load.use, 'resistor-load');
  assert.equal(Bd.put(r, cat, 'plate1', 'plate', cat.byKey.link).rec.stages[1].load.use, 'cathode-output');
  // it cannot drive a loudspeaker: the output stage still asks for its transformer
  const s = Bd.put(Bd.open(designs['jelabs-45-se'], cat), cat, 'plate1', 'plate', cat.byKey.link).rec; assert.ok(Bd.report(s, cat).some(x => x.key === 'couple1' && x.level === 'block' && /needs an output transformer/.test(x.text)));
});

test('a second valve on top of the first makes an SRPP, and the heater supply can be lifted to suit it (E24)', () => {
  const o = Bd.open(designs['jelabs-srpp-2a3'], cat), p = Bd.plotByKey(o, cat, 'plate0');
  assert.deepEqual([p.module, p.bricks.map(b => b.type + (b.tube ? ' ' + b.tube : ''))], ['srpp-load', ['top-valve 6sl7gt', 'resistor']]); assert.ok(Bd.ready(o, cat));
  // from a plain stage: the plate resistor stays as the one between the valves; the top valve off again leaves it a plate load
  const a = Bd.open(designs['jelabs-45-se'], cat), up = Bd.put(a, cat, 'plate0', 'plate', cat.byKey['top-valve']).rec; assert.equal(up.stages[0].load.use, 'srpp-load');
  assert.equal(up.stages[0].load.params.r_ohm, a.stages[0].load.params.r_ohm);
  assert.equal(Bd.remove(up, cat, 'plate0', Bd.plotByKey(up, cat, 'plate0').bricks.findIndex(b => b.type === 'top-valve')).rec.stages[0].load.use, 'resistor-load');
  // alone it makes nothing yet, and the report says what is missing
  const bare = Bd.put(Bd.remove(a, cat, 'plate0', 0).rec, cat, 'plate0', 'plate', cat.byKey['top-valve']).rec; assert.ok(Bd.report(bare, cat).some(x => x.key === 'plate0' && x.level === 'block' && /resistor/.test(x.text)));
  // the lift rides on the heater winding, for every valve with a cathode of its own; a new valve takes it over
  const h = Bd.plotByKey(o, cat, 'heater'); assert.equal(h.bricks[0].v.lift_v, 80);
  const low = Bd.change(o, cat, 'heater', 0, { v: { lift_v: 0 } }).rec; assert.equal(low.stages[0].heater.lift_v, undefined);
  assert.ok(W.stress(low, env).some(x => x.role === 'valve on top' && x.level === 'fail')); assert.ok(!W.stress(o, env).some(x => x.role === 'valve on top' && x.level === 'fail'));
  assert.equal(Bd.put(o, cat, 'stage0', 'valve', cat.byKey['valve:6sn7gta']).rec.stages[0].heater.lift_v, 80);
});

test('a capacitor and a transformer after a choke make a parafeed output (E25)', () => {
  const of = (key, v, rating) => { const b = brick(key); Object.assign(b.v = b.v || {}, v || {}); if (rating != null) b.rating = rating; return b; }, blocks = r => Bd.report(r, cat).filter(x => x.level === 'block'), at = (r, key) => Bd.plotByKey(r, cat, key);
  let r = Bd.blank('speaker', cat, { load: 'speaker-8', source: Object.keys(cat.sources)[0] });
  for (const [key, stud, b] of [['stage0', 'valve', of('valve:2a3')], ['input', 'in', of('pot')], ['bias0', 'cathode', of('resistor', { value: 750 }, 10)], ['bias0', 'cathode', of('capacitor', { value: 100 })], ['bplus', 'board', of('lab-supply', { value: 300 })], ['fil0', 'ac', of('heater-winding')]]) r = edit(Bd.put(r, cat, key, stud, b), key);
  assert.equal(at(r, 'couple0'), null, 'an output stage with no plate load has no coupling to fill');
  // a transformer on the plate: nothing more. A choke there, and a coupling opens up behind it, which the report asks for
  assert.equal(at(edit(Bd.put(r, cat, 'plate0', 'plate', of('output-transformer'))), 'couple0'), null);
  r = edit(Bd.put(r, cat, 'plate0', 'plate', of('choke', { l_h: 40, dcr_ohm: 300 })), 'choke');
  assert.deepEqual([at(r, 'couple0').output, at(r, 'couple0').para, at(r, 'couple0').studs.map(s => s.label)], [true, true, ['capacitor', 'output side']]);
  assert.deepEqual(blocks(r).map(x => x.key), ['couple0']); assert.match(blocks(r)[0].text, /after a capacitor here \(parafeed\), or on the plate itself/);
  r = edit(Bd.put(r, cat, 'couple0', 'in', of('capacitor', { value: 0.22 }, 630)), 'capacitor'); assert.match(blocks(r)[0].text, /wants an output transformer after it, to hand the music to the load\.$/); assert.deepEqual([blocks(r)[0].step.stud, blocks(r)[0].step.type], ['grid', 'output-transformer']);
  assert.equal(Bd.spoils(r, cat, 'couple0', 'grid', of('output-transformer')), false);
  r = edit(Bd.put(r, cat, 'couple0', 'grid', of('output-transformer')), 'transformer');
  assert.deepEqual([at(r, 'couple0').module, r.stages[0].couple.params.tap, blocks(r).length], ['parafeed-output', '8', 0]); assert.ok(Bd.ready(r, cat));
  // the report names a capacitor that suits the transformer, and has nothing to say once it is there
  const note = q => Bd.report(q, cat).filter(x => x.key === 'couple0' && x.level === 'note').map(x => x.text), cap = at(r, 'couple0').bricks.findIndex(b => b.type === 'capacitor'), iron = at(r, 'couple0').bricks.findIndex(b => b.type === 'output-transformer');
  assert.match(note(r)[0], /^With 0\.22 µF into this transformer the bass falls away below about 150 Hz\. About 2\.7 µF suits it better\.$/);
  const big = edit(Bd.change(r, cat, 'couple0', cap, { v: { value: 47 } })), ok = edit(Bd.change(r, cat, 'couple0', cap, { v: { value: 5.6 } })); assert.deepEqual(note(ok), []);
  assert.deepEqual(note(big), [], 'a large one leaves less than 3 dB here');
  // it runs: about the power of the same transformer on the plate, with the choke's copper taken from the feed
  const G = require(path.join(ROOT, 'app', 'game', 'goals.js')), fig = q => G.figures(G.run(q, env, cat, { value: 1, unit: 'W' }), q, cat), plain = edit(Bd.put(ok, cat, 'plate0', 'plate', of('output-transformer')));
  assert.equal(plain.stages[0].couple, undefined, 'a transformer on the plate takes the parafeed one\'s place'); assert.equal(at(plain, 'couple0'), null);
  const a = fig(ok), b = fig(plain); assert.equal(a.fails, 0); near(a.power, b.power, 0.1, 'power'); near(a.zout, b.zout, 0.01, 'output impedance'); assert.ok(a.lf < 10, `${a.lf} Hz`);
  // the primary's cold end is a choice on the transformer's card: a named part stays that part, and a new primary keeps it
  const back = edit(Bd.change(ok, cat, 'couple0', iron, { v: { to: 'cathode' } })); assert.equal(back.stages[0].couple.params.to, 'cathode');
  const two = edit(Bd.change(back, cat, 'couple0', iron, { v: { zp_ohm: 2500 } })); assert.deepEqual([two.stages[0].couple.params.to, two.stages[0].couple.params.ratio], ['cathode', 17.7]);
  const d = Bd.open(designs['dhtrob-76-parafeed'], cat), k = at(d, 'couple0').bricks.findIndex(x => x.type === 'output-transformer'), g = edit(Bd.change(d, cat, 'couple0', k, { v: { to: 'ground' } }));
  assert.equal(at(d, 'couple0').bricks[k].v.to, 'cathode'); assert.ok(at(g, 'couple0').bricks[k].part === 'lundahl-ll1930' && Ds.normalize(g).stages[0].couple.to === 'ground');
  // it goes nowhere else: not between two stages, not behind a transformer on the plate, not over an interstage's place
  const e = Bd.open(designs['jelabs-45-se'], cat); assert.ok(Bd.spoils(e, cat, 'couple0', 'grid', of('output-transformer'))); assert.match(Bd.put(e, cat, 'couple0', 'grid', of('output-transformer')).error, /at the output/);
  const l = Bd.open(designs['mayer-6ah4-line'], cat); assert.match(Bd.put(l, cat, 'couple0', 'grid', of('output-transformer')).error, /a transformer already/);
  // between two stages a lone capacitor asks for its grid leak and nothing else
  const lone = edit(Bd.remove(e, cat, 'couple0', at(e, 'couple0').bricks.findIndex(x => x.type === 'resistor'))); assert.deepEqual(at(lone, 'couple0').ghosts.map(x => x.brick), ['resistor']);
  // hints for the bass and the load go to the capacitor and the transformer where they stand
  assert.deepEqual(G.hintFor({ fig: 'lf' }, ok, cat).key, 'couple0'); assert.deepEqual([G.hintFor({ fig: 'thd' }, ok, cat).key, G.hintFor({ fig: 'thd' }, plain, cat).key], ['couple0', 'plate0']);
});

test('the shelf\'s transformer comes wound for what is plugged in: speaker, headphones or line', () => {
  const taps = kind => { let r = Bd.blank(kind, cat, { source: Object.keys(cat.sources)[0], load: { speaker: 'speaker-8', headphone: 'phones-32', line: 'line-47k' }[kind] }); r = edit(Bd.put(r, cat, 'stage0', 'valve', brick('valve:45'))); return edit(Bd.put(r, cat, 'plate0', 'plate', brick('output-transformer'))).stages[0].load.params.taps.map(t => t.id); };
  assert.deepEqual([taps('speaker'), taps('headphone'), taps('line')], [['4', '8', '16'], ['32', '300'], ['600']]);
  // on the board its card still offers the primary and the taps, and one wound to a ratio (a designer's, a maker's) becomes
  // the shelf's when one is chosen: near the primary it had, for the load that is there
  const o = Bd.open(designs['bartola-300b-se'], cat), k = o.stages.length - 1, iron = r => { const p = Bd.plotByKey(r, cat, 'plate' + k); return [p, p.bricks.findIndex(b => b.type === 'output-transformer')]; }, set = (r, ch) => edit(Bd.change(r, cat, 'plate' + k, iron(r)[1], ch));
  assert.equal(iron(o)[0].bricks[iron(o)[1]].v.zp_ohm, undefined);
  const five = set(o, { v: { zp_ohm: 5000 } }), v5 = iron(five)[0].bricks[iron(five)[1]].v; assert.deepEqual([v5.zp_ohm, v5.set, five.stages[k].load.params.ratio, five.stages[k].load.part], [5000, 'speaker', 25, undefined]);
  const ph = set(o, { v: { set: 'headphone' } }), vp = iron(ph)[0].bricks[iron(ph)[1]].v; assert.ok(vp.set === 'headphone' && vp.zp_ohm > 2000 && vp.zp_ohm < 5000, `${vp.zp_ohm} Ω`);
  // a named part brings its own windings, and leaves none of the taps that were there
  const ham = cat.byKey['part:lundahl-ll1930'], named = set(five, { v: JSON.parse(JSON.stringify(ham.v)), part: ham.part }); assert.deepEqual([named.stages[k].load.params.taps, named.stages[k].load.params.ratio], [undefined, 11.6]);
  // a mission's bag keeps the winding it was packed with, the wrong one too
  const b = Object.assign(brick('output-transformer'), { bag: 'm0' }); let r = Bd.blank('headphone', cat, { source: Object.keys(cat.sources)[0], load: 'phones-32' }); r = edit(Bd.put(r, cat, 'stage0', 'valve', brick('valve:45')));
  assert.deepEqual(edit(Bd.put(r, cat, 'plate0', 'plate', b)).stages[0].load.params.taps.map(t => t.id), ['4', '8', '16']);
});

test('bias diodes carry their own drop: an LED is not a silicon carbide diode', () => {
  const o = Bd.open(designs['dhtrob-76-parafeed'], cat), p = Bd.plotByKey(o, cat, 'bias0'); assert.deepEqual(p.bricks.map(b => [b.type, b.v.vf_v]), [['diode', 3.8]]);
  // a second one joins as its kind; setting one sets them all; the module's own 0.8 V is not written down
  const two = edit(Bd.put(o, cat, 'bias0', 'cathode', brick('diode'))); assert.deepEqual([two.stages[0].bias.params.n, two.stages[0].bias.params.vf_v], [2, 3.8]);
  const red = edit(Bd.change(two, cat, 'bias0', 1, { v: { vf_v: 1.8 } })); assert.deepEqual(Bd.plotByKey(red, cat, 'bias0').bricks.map(b => b.v.vf_v), [1.8, 1.8]);
  near(W.solvePoints(red, env).rows[0].vk, 3.6, 1e-9, 'the cathode');
  const s = edit(Bd.put(edit(Bd.put(Bd.blank('line', cat, { load: 'line-47k', source: Object.keys(cat.sources)[0] }), cat, 'stage0', 'valve', brick('valve:76'))), cat, 'bias0', 'cathode', brick('diode'))); assert.deepEqual(s.stages[0].bias.params, { n: 1 });
  // the sets that use them earn their par from the bag, the drop with them
  const G = require(path.join(ROOT, 'app', 'game', 'goals.js'));
  const led = G.setReference(designs['dhtrob-76-parafeed'], cat).rec; assert.equal(led.stages[0].bias.params.vf_v, 3.8);
  const five = G.setReference(designs['bartola-45-se'], cat).rec, w = designs['bartola-45-se'].stages.findIndex(x => x.bias && x.bias.use === 'diode-bias'); assert.equal(five.stages[w].bias.params.vf_v, designs['bartola-45-se'].stages[w].bias.params.vf_v);
});

test('a lab supply on a stage\'s own feed is a rail of its own, not one hung from the B+', () => {
  const o = Bd.open(designs['jelabs-45-se'], cat), lab = Object.assign({}, cat.byKey['lab-supply'], { v: { value: 320 } }), r = Bd.put(o, cat, 'feed0', 'board', lab).rec;
  const x = r.supplies.find(q => q.id === r.stages[0].feed); assert.deepEqual([x.v, x.from, x.ideal], [320, undefined, true]); assert.equal(Bd.plotByKey(r, cat, 'feed0').lab, 320);
  near(W.solvePoints(r, env).rails[x.id].v, 320, 1e-9, 'its own voltage'); assert.ok(W.solvePoints(r, env).rails[Bd.bplusOf(r, cat).id].mA < W.solvePoints(o, env).rails[Bd.bplusOf(o, cat).id].mA, 'and the B+ no longer carries that stage');
  // a dropper in its place runs from the B+ again
  const back = Bd.put(r, cat, 'feed0', 'in', Object.assign({}, cat.byKey.resistor, { v: { value: 10000 } })).rec, y = back.supplies.find(q => q.id === back.stages[0].feed); assert.equal(y.from, Bd.bplusOf(back, cat).id);
  // Kennedy's two regulators: two stated rails, neither from the other
  const k = Bd.open(designs['kennedy-45'], cat), f = Bd.plotByKey(k, cat, 'feed0'); assert.deepEqual([f.stated, f.lab, Bd.plotByKey(k, cat, 'bplus').lab], [true, 320, 250]);
});

test('E14: a cathode that rides on a plate: its capacitor at switch-on, and its heater', () => {
  const d = JSON.parse(JSON.stringify(designs['millett-300b-se'])); d.stages[1].bias.ratings = { Ck: 160 };
  const at = (rec, key, role, when) => W.stress(rec, env).find(x => x.key === key && x.role === role && (!when || x.when === when));
  const c = at(d, 'bias1', 'bypass capacitor'), top = M.supplyTree(d, { tubes, railsOnly: true, drawn: true }).rails.ht.hv.v;
  assert.equal(c.when, 'at switch-on'); assert.ok(Math.abs(c.value / top - 1) < 0.01, `${c.value} against the supply's ${top}`); assert.equal(c.level, 'fail'); assert.match(c.words, /until the valve before it conducts/);
  const hk = W.stress(d, env).find(x => x.key === 'stage1' && x.q === 'volts' && x.rating === 200);
  assert.ok(hk.value > 88 && hk.value < 95 && hk.level === 'ok', `cathode to heater ${hk.value} V: 108 V less the heaters' 16`);
  const low = JSON.parse(JSON.stringify(d)); low.stages[1].heater.lift_v = -150;
  assert.match(W.stress(low, env).find(x => x.key === 'stage1' && x.q === 'volts' && x.rating === 200).words, /lift the heater supply/);
});

test('E26 on the board: a second capacitor on a cathode goes up to the feed, a third takes the first one\'s place, and each comes off alone', () => {
  const cap = uF => Object.assign({}, cat.byKey.capacitor, { v: { value: uF } }), rec = Bd.open(designs['jelabs-45-se'], cat), P = r => r.stages[1].bias.params, bricks = r => Bd.plotByKey(r, cat, 'bias1').bricks.map(b => [b.type, b.v.value, b.v.to].filter(x => x != null).join(' '));
  const two = Bd.put(rec, cat, 'bias1', 'cathode', cap(30)).rec;
  assert.deepEqual(P(two), { r_ohm: 1500, c_uF: 100, c_up_uF: 30 }); assert.deepEqual(bricks(two), ['resistor 1500', 'capacitor 100', 'capacitor 30 feed']);
  assert.deepEqual(P(Bd.put(two, cat, 'bias1', 'cathode', cap(330)).rec), { r_ohm: 1500, c_uF: 330, c_up_uF: 30 }, 'a third replaces the one to ground');
  const up = Bd.remove(two, cat, 'bias1', 1).rec; assert.deepEqual(P(up), { r_ohm: 1500, c_uF: 30, c_to: 'feed' }, 'the one up stays up when the other goes');
  assert.deepEqual(P(Bd.put(up, cat, 'bias1', 'cathode', cap(220)).rec), { r_ohm: 1500, c_uF: 220, c_up_uF: 30 }, 'and the next one goes to ground');
  assert.deepEqual(P(Bd.remove(two, cat, 'bias1', 2).rec), { r_ohm: 1500, c_uF: 100 });
  // one capacitor may be turned either way; the board does not offer a second under a plate resistor, where it only lets hum in
  const turned = Bd.change(rec, cat, 'bias1', 1, { v: { to: 'feed' } }).rec; assert.equal(P(turned).c_to, 'feed'); assert.equal(Bd.rideOf(turned, 1, cat).down, 0);
  assert.equal(Bd.spoils(rec, cat, 'bias0', 'cathode', cap(30)), true); assert.equal(Bd.spoils(rec, cat, 'bias1', 'cathode', cap(30)), false);
  // the report says what the pair does to the hum and what would cancel it, and that value does
  const even = Bd.put(rec, cat, 'bias1', 'cathode', cap(100)).rec, x = Bd.rideOf(even, 1, cat), note = r => Bd.report(r, cat).filter(q => q.key === 'bias1' && q.level === 'note').map(q => q.text).join(' ');
  assert.match(note(even), new RegExp('About ' + x.need + ' µF to ground')); const nul = Bd.put(even, cat, 'bias1', 'cathode', cap(x.need)).rec; assert.equal(note(nul), '');
  const hum = r => { const T = M.supplyTree(r, { tubes }); return T.hum.rows ? T.hum.bplus_rms : T.hum.total_rms; }; assert.ok(hum(nul) < hum(rec), `${hum(nul)} against ${hum(rec)}`);
  // Mayer's own pair comes back from its bag
  assert.deepEqual(bricks(Bd.open(designs['mayer-6ge5-stereo'], cat)), ['resistor 1000', 'capacitor 47', 'capacitor 30 feed']);
  // the second one holds the whole feed at switch-on
  const st = W.stress(designs['mayer-6ge5-stereo'], env).find(q => q.key === 'bias1' && q.role === 'capacitor up to the feed'); assert.ok(st.when === 'at switch-on' && Math.abs(st.value - 495) < 2, String(st.value));
});

test('E13: a stage seated where its valve cannot hold the current set for it starts where it can', () => {
  // Tubelab's driver from its bag: a 12AT7 at its sheet's 99 V, a 9.3 mA source on its plate, and no voltage stated on the B+
  const d = JSON.parse(JSON.stringify(designs['tubelab-sse'])), want = W.solvePoints(d, env).rec.stages; d.stages[0].va_v = 99; delete d.supplies[0].v;
  assert.equal(require(path.join(ROOT, 'app', 'bench.js')).gridFor(tubes['12at7'].model, 99, 0.0093), null, 'at 99 V it would need a positive grid');
  const sp = W.solvePoints(d, env); assert.ok(sp.converged && !sp.error, String(sp.error)); sp.rec.stages.forEach((s, i) => { assert.ok(Math.abs(s.va_v / want[i].va_v - 1) < 2e-3 && Math.abs(s.ia_mA / want[i].ia_mA - 1) < 2e-3, `${s.tube} at ${s.va_v} V, ${s.ia_mA} mA`); });
});

test('E28 on the board: a follower after a line stage goes on by a wire and takes the capacitor over; taken off, it gives it back', () => {
  const o = Bd.open(designs['bartola-2p29l'], cat), was = JSON.stringify(o.stages), fw = cat.byKey['board:bartola-source-follower'], keys = r => Bd.project(r, cat).map(p => p.key);
  const on = Bd.put(o, cat, 'new', 'valve', fw).rec;
  assert.equal(on.stages[0].couple.use, 'direct-coupling'); assert.deepEqual(on.stages[1].couple, JSON.parse(was)[0].couple, 'the 220 nF and 510 kΩ stand after it now');
  assert.ok(keys(on).includes('couple1') && Bd.plotByKey(on, cat, 'couple1').label === 'Output coupling'); assert.ok(Bd.ready(on, cat), JSON.stringify(Bd.report(on, cat).filter(x => x.level === 'block')));
  const e = W.evaluate(on, env, { unit: 'V', value: 2 }), e0 = W.evaluate(o, env, { unit: 'V', value: 2 });
  near(e.res.gain, e0.res.gain * 0.98, 0.002, 'the follower\'s own gain'); assert.ok(e.res.zout > 300 && e.res.zout < 360, `its stopper sets the output: ${e.res.zout}`);
  // until the valve conducts its plate climbs to the feed, and the follower with it
  const c = W.stress(on, env).find(x => x.key === 'couple1' && x.q === 'volts'); assert.ok(c && c.when === 'at switch-on' && c.value === 240, JSON.stringify(c));
  // the other way round there is nothing to swing down to; and with no capacitor after it the plate's volts reach the next amplifier
  const says = (r, key) => (Bd.report(r, cat).find(x => x.key === key && x.level === 'block') || {}).text || '';
  const back = Bd.put(Bd.put(on, cat, 'couple0', 'in', brick('capacitor')).rec, cat, 'couple0', 'grid', brick('resistor')).rec; assert.match(says(back, 'couple0'), /by a straight wire/);
  const bare = JSON.parse(JSON.stringify(on)); delete bare.stages[1].couple; assert.match(says(bare, 'couple1'), /a capacitor and a resistor to ground go after it/);
  assert.match(Bd.put(on, cat, 'couple1', 'grid', brick('output-transformer')).error, /no transformer after a follower/);
  assert.equal(JSON.stringify(Bd.remove(on, cat, 'stage1', 0).rec.stages), was, 'taken off, the stage is as it was');
  // one follower a line stage; none after a transformer; a power amplifier still takes it before the output valve
  assert.match(Bd.put(on, cat, 'new', 'valve', fw).error, /has its follower already/);
  assert.match(Bd.followerPlace(Bd.open(designs['bartola-26-gen3'], cat)).error, /transformer/);
  assert.deepEqual(Bd.followerPlace(Bd.open(designs['bartola-45-se'], cat)), { at: 1 });
});

test('E29: diodes and a resistor under one cathode, and fixed bias against the end of the filament that is grounded', () => {
  const Bn = require(path.join(ROOT, 'app', 'bench.js')), G = require(path.join(ROOT, 'app', 'game', 'goals.js')), d = designs['bartola-45-se-2019'];
  // by hand: four 1 V drops and 7 mA through 560 Ω; the resistor is open, and into the gyrator's megohm costs the 7193 next to nothing
  const sp = W.solvePoints(d, env), r0 = sp.rows[0]; near(r0.vk, 4 + 0.007 * 560, 1e-6, 'cathode'); near(Bn.gridFor(tubes['7193'].model, r0.va, 0.007), -r0.vk, 1e-6, 'and that is its bias');
  const ch = Ds.toChain(d, tubes), e = Bn.evaluate(ch), s = ch.stages[0]; assert.equal(s.rk_ac, 560);
  near(Math.abs(e.stages[0].gain), s.small.mu * 1e6 / (s.small.ra + 1e6 + (s.small.mu + 1) * 560), 1e-9, 'gain');
  // on the board the resistor rides on the diodes, and says so on their card
  const o = Bd.open(d, cat), p = Bd.plotByKey(o, cat, 'bias0'); assert.deepEqual(p.bricks.map(b => [b.type, b.v.r_ohm]), Array(4).fill(['diode', 560])); assert.equal(p.module, 'diode-bias');
  // the grid counts from the middle of a filament, fixed bias from its grounded end: 2.5 V nearer on a 300B with the + end grounded
  const at = ret => { const q = JSON.parse(JSON.stringify(designs['bartola-300b-se'])), f = q.stages[2].filament; if (ret) f.return = ret; else delete f.return; const z = W.solvePoints(q, env).rows[2]; return Bn.gridFor(tubes['300b'].model, z.va, z.ia); };
  near(at('plus'), -73.5, 1e-4, '+ end grounded, as Bartola and Millett draw it'); near(at('minus'), -78.5, 1e-4, '− end'); near(at(null), -76, 1e-4, 'not said: the bias as it stands');
  // a set rebuilt from its bag grounds the designer's end
  assert.equal(G.setReference(designs['bartola-300b-se'], cat).rec.stages[2].filament.return, 'plus');
});

test('E27 on the board: a filament on plain DC, with its hum pot and without', () => {
  const rec = Bd.open(designs['jelabs-45-se'], cat), on = Bd.put(rec, cat, 'fil1', 'board', cat.byKey['board:crc-filament']).rec, x = on.supplies.find(s => s.use === 'crc-filament');
  assert.deepEqual([x.params.a, x.params.filament_v], [1.5, 2.5], 'the valve sets its current and voltage'); assert.equal(Bd.plotByKey(on, cat, 'fil1').module, 'crc-filament');
  const n = Bd.plotByKey(on, cat, 'fil1').bricks[0], none = Bd.change(on, cat, 'fil1', 0, { v: Object.assign({}, n.v, { pot: 'none' }) }).rec, fil = r => M.supplyTree(r, { tubes }).hum.filament_rms, note = r => Bd.report(r, cat).filter(q => q.key === 'fil1').map(q => q.text).join(' ');
  assert.ok(fil(on) < 0.2 * fil(rec), `with the pot ${fil(on)}, on AC ${fil(rec)}`); assert.ok(fil(none) > 100 * fil(on), `without ${fil(none)}`);
  assert.match(note(on), /drops out of the signal/); assert.match(note(none), /set a hum pot across the filament/);
  // a filament-bias resistor carries the filament's own current, ripple and all: no pot helps there
  const fb = JSON.parse(JSON.stringify(on)); fb.stages[1].bias = { use: 'filament-bias', params: { r_ohm: 30, filament_a: 1.5 } };
  assert.match(note(fb), /wants a cathode resistor and a hum pot/); assert.ok(!M.supplyTree(fb, { tubes }).hum.filament.rows.find(r => r.kind === 'crc').pot);
});

test('a recipe with a part it can do without, and a named part that is wired two ways', () => {
  // the resistor to ground after a dropper is on the board only where the design has one, and comes off without a draft
  const o = Bd.open(designs['mayer-6cb5a-se'], cat), f = Bd.plotByKey(o, cat, 'feed0');
  assert.deepEqual([f.module, f.bricks.map(b => b.type + '@' + b.stud)], ['rc-decouple', ['resistor@in', 'capacitor@out', 'resistor@out']]);
  const less = Bd.remove(o, cat, 'feed0', 2).rec, p = Bd.plotByKey(less, cat, 'feed0');
  assert.deepEqual([p.module, p.bricks.length], ['rc-decouple', 2]); assert.ok(!(less.supplies.find(x => x.id === 'driver').params.bleed_ohm > 0));
  assert.equal(Bd.plotByKey(Bd.open(designs['plinth-45'], cat), cat, 'feed0').bricks.length, 2, 'Plinth 45 has none');
  // a choke where the dropper was: the other recipe, not a draft
  assert.equal(Bd.plotByKey(o, cat, 'feed1').module, 'lc-decouple');
  // the LL1660 is a line output in one design and an interstage in another: a brick of its own kind for each
  const a = cat.byKey['part:lundahl-ll1660'], b = cat.byKey['part:lundahl-ll1660:interstage-transformer'];
  assert.deepEqual([a.type, b.type, b.sim, b.v.ratio], ['output-transformer', 'interstage-transformer', true, 0.8889]);
  assert.deepEqual(Bd.plotByKey(o, cat, 'plate0').bricks.map(x => [x.type, x.part]), [['interstage-transformer', 'lundahl-ll1660']]);
  // a bypass capacitor to the feed says so on the board, and holds the feed at switch-on
  const c = Bd.plotByKey(o, cat, 'bias1').bricks.find(x => x.type === 'capacitor'); assert.equal(c.v.to, 'feed');
  assert.equal(Bd.plotByKey(Bd.open(designs['plinth-45'], cat), cat, 'bias1').bricks.find(x => x.type === 'capacitor').v.to, undefined);
  const s = W.stress(designs['mayer-6cb5a-se'], env).find(x => x.key === 'bias1' && x.role === 'ultrapath capacitor');
  assert.ok(s && s.when === 'at switch-on' && s.value > 690 && s.value < 720, s && String(s.value));
});

test('E30: a pentode\'s screen on the board: a resistor, then a capacitor or a reference; a triode has none', () => {
  const at = (o, k) => Bd.plotByKey(o, cat, k), R = v => Object.assign(brick('resistor'), { v: { value: v } }), notes = o => Bd.report(o, cat).filter(x => x.key === 'screen0');
  let o = edit(Bd.put(Bd.blank('line', cat, { load: 'line-47k', source: Object.keys(cat.sources)[0] }), cat, 'stage0', 'valve', brick('valve:ef86')));
  // the valve brings the place; with nothing on it the bench holds the sheet's voltage and says so, and the build is not stopped
  assert.ok(at(o, 'screen0') && !at(o, 'screen0').bricks.length); assert.deepEqual(notes(o).map(x => x.level), ['note']); assert.match(notes(o)[0].text, /holds the EF86's screen at its sheet's 140 V/);
  // a resistor alone makes nothing yet; what is missing shows as a capacitor or a reference
  o = edit(Bd.put(o, cat, 'screen0', 'screen', R(390000))); assert.ok(at(o, 'screen0').draft); assert.deepEqual([...new Set(at(o, 'screen0').ghosts.map(g => g.brick))].sort(), ['capacitor', 'reference']); assert.equal(notes(o)[0].level, 'block');
  const rc = edit(Bd.put(o, cat, 'screen0', 'screen', Object.assign(brick('capacitor'), { v: { value: 0.47 } })));
  assert.deepEqual(rc.stages[0].screen, { use: 'screen-rc', params: { r_ohm: 390000, c_uF: 0.47 }, ratings: rc.stages[0].screen.ratings }); assert.deepEqual(notes(rc), []);
  // a reference takes the capacitor's place, and gives it back
  assert.equal(Bd.swaps(rc, cat, 'screen0', 'screen', brick('reference')), 'capacitor');
  const ref = edit(Bd.put(rc, cat, 'screen0', 'screen', brick('reference'))); assert.equal(at(ref, 'screen0').module, 'screen-ref'); assert.deepEqual(at(ref, 'screen0').bricks.map(b => b.type).sort(), ['reference', 'resistor']);
  assert.equal(at(edit(Bd.put(ref, cat, 'screen0', 'screen', brick('capacitor'))), 'screen0').module, 'screen-rc');
  // it may hang from the supply before the stage's dropper, and be made of zener diodes: both ride on the bricks
  const n = at(ref, 'screen0').bricks.findIndex(b => b.type === 'resistor'), z = 1 - n, up = edit(Bd.change(edit(Bd.change(ref, cat, 'screen0', n, { v: { from: 'before' } })), cat, 'screen0', z, { v: { as: 'zener' } }));
  assert.deepEqual([up.stages[0].screen.params.from, up.stages[0].screen.params.made_of], ['before', 'zener']);
  // another pentode keeps the parts and starts from its own sheet's voltage; a triode has no screen, and the parts go with it
  assert.equal(edit(Bd.put(rc, cat, 'stage0', 'valve', brick('valve:6c6'))).stages[0].screen.use, 'screen-rc');
  const tri = edit(Bd.put(rc, cat, 'stage0', 'valve', brick('valve:6j5'))); assert.ok(!at(tri, 'screen0') && !tri.stages[0].screen && tri.stages[0].vg2_v == null);
});

test('E30: the three pentode-driven designs as sets: the bag holds the screen\'s parts, and the build has them back as drawn', () => {
  const G = require(path.join(ROOT, 'app', 'game', 'goals.js'));
  for (const [id, use, want] of [['jelabs-radiotron-2a3', 'screen-rc', { r_ohm: 470000, c_uF: 2.8 }], ['millett-813-se', 'screen-ref', { r_ohm: 27000, v_ref: 150, made_of: 'zener' }], ['millett-r120-se', 'screen-ref', { r_ohm: 15000, v_ref: 105, from: 'before' }]]) {
    const r = G.setReference(designs[id], cat); assert.ok(!r.error, `${id}: ${r.error}`);
    const s = r.rec.stages.find(x => x.screen); assert.equal(s.screen.use, use, id); for (const k in want) assert.equal(s.screen.params[k], want[k], `${id}: ${k}`);
    const a = W.solvePoints(Object.assign({}, r.rec), env).rows, b = W.solvePoints(designs[id], env).rows; a.forEach((q, i) => { if (q && q.ia != null) assert.ok(Math.abs(q.ia / b[i].ia - 1) < 0.01, `${id} stage ${i}: ${q.ia} against ${b[i].ia}`); });
  }
});

test('every valve is drawn in the glass its sheet describes, and heated the way its base allows', () => {
  // the drawing table, read out of the browser's own file with the little of the kit it needs to load
  const g = { Kit: { esc: x => x, short: x => x, ohms: String, sig: String, cap: x => x }, Work: W };
  new Function('self', require('fs').readFileSync(path.join(ROOT, 'app', 'views', 'parts.js'), 'utf8'))(g);
  const F = g.PartArt.FORM, bad = [];
  for (const t of D.tubes) {
    const f = F[t.id], base = (t.base || '').toLowerCase(); if (!f) { bad.push(t.id + ': no shape of its own'); continue; }
    if (/octal|k8a/.test(base) && !/loctal/.test(base) && f[3] !== 'octal') bad.push(`${t.id}: an octal base (${t.base}) drawn as ${f.join(' ')}`);
    if (/miniature|noval|b9a|12-pin/.test(base) && !/octal/.test(base) && f[0] !== 'mini') bad.push(`${t.id}: pins through the glass (${t.base}) drawn as ${f.join(' ')}`);
    if (/st-1\d/.test(base) && !['st', 'globe'].includes(f[0])) bad.push(`${t.id}: an ST bulb drawn as ${f.join(' ')}`);
    if (/top cap|on the cap|on a cap|miniature caps/.test(base) !== !!f[4]) bad.push(`${t.id}: its caps (${t.base}) drawn as ${f.join(' ')}`);
    // and the flat drawing has the glass the 3D bench builds from the sheet's outline
    const body = D.game.bodies.valves[t.id]; if (!body || body.form !== f[0]) bad.push(`${t.id}: drawn as ${f[0]}, built as ${body ? body.form : 'nothing'}`);
  }
  assert.deepEqual(bad, []);
  // the American types of the 1920s and 1930s whose filament is the cathode, by their sheets: four pins, or a 46's five
  const direct = ['01a', '10', '26', '2a3', '30', '45', '46', '50', '6a3', '6b4g', '71a', '801a', '211', '845', '300b', 'px4', 'px25', 'ad1', '4606', 'eml20a', '3b7', '4p1l', '2p29l', '2z27l', '813', 'rs242-h'];
  assert.deepEqual(D.tubes.filter(t => W.isDH(t)).map(t => t.id).sort(), direct.slice().sort());
});

test('E34: a step-up transformer at the input: by itself, before a volume control or a resistor, at three ratios, and a named one that stays itself', () => {
  let r = edit(Bd.put(Bd.blank('speaker', cat), cat, 'input', 'in', brick('pot')), 'volume control'); const pot = r.input.params ? r.input.params.r_ohm : 100000;
  assert.equal(r.input.use, 'input-volume'); r = edit(Bd.put(r, cat, 'input', 'step', brick('input-transformer')), 'step-up'); assert.equal(r.input.use, 'input-transformer-volume'); assert.equal(r.input.params.ratio, 4); assert.equal(r.input.params.r_ohm, pot, 'the volume control stays');
  const P = () => Bd.plotByKey(r, cat, 'input'), at = () => P().bricks.findIndex(b => b.type === 'input-transformer');
  // its copper, inductance and what its core holds go with how the primaries are joined
  for (const [n, rp, v50] of [[2, 112, 19.5], [8, 7, 4.88]]) { r = edit(Bd.change(r, cat, 'input', at(), { v: { ratio: n } }), '1 : ' + n); assert.deepEqual([r.input.params.ratio, r.input.params.rp_ohm, r.input.params.v50_v], [n, rp, v50]); }
  r = edit(Bd.remove(r, cat, 'input', P().bricks.findIndex(b => b.type === 'pot')), 'no volume control'); assert.equal(r.input.use, 'input-transformer'); assert.ok(!Bd.report(r, cat).some(x => x.key === 'input'), 'the secondary is the grid\'s way to ground');
  r = edit(Bd.put(r, cat, 'input', 'in', Object.assign(brick('resistor'), { v: { value: 47000 } })), 'a resistor across it'); assert.deepEqual([r.input.use, r.input.params.r_ohm], ['input-transformer', 47000]);
  r = edit(Bd.remove(r, cat, 'input', at()), 'off'); assert.equal(r.input.use, 'input-grid-leak'); assert.ok(!P().ghosts.length, 'an input that is whole asks for nothing more');
  // a part by name keeps its name at each ratio it has, and becomes the shelf's at one it has not
  r = edit(Bd.put(Bd.blank('speaker', cat), cat, 'input', 'step', brick('part:lundahl-ll1922')), 'LL1922'); const it = () => P().bricks[at()]; assert.deepEqual([it().part, it().v.ratio, it().v.rp_ohm], ['lundahl-ll1922', 4, 120]);
  r = edit(Bd.change(r, cat, 'input', 0, { v: { ratio: 8 } }), '1 : 8'); assert.deepEqual([it().part, it().v.rp_ohm, it().v.v50_v], ['lundahl-ll1922', 30, 6.9]); r = edit(Bd.change(r, cat, 'input', 0, { v: { rz_ohm: 10000, cz_pF: 470 } }), 'a damper'); assert.equal(it().part, 'lundahl-ll1922');
  r = edit(Bd.change(r, cat, 'input', 0, { v: { ratio: 2 } }), '1 : 2'); assert.deepEqual([it().part, it().v.rp_ohm], [null, 112]);
  assert.match(Bd.put(r, cat, 'plate0', 'plate', brick('input-transformer')).error || '', /does not go on/, 'nowhere else');
});

test('E35: the interstage of 1 : 2 stands on the shelf beside the plain one, and the LL2746 with its sheet\'s figures', () => {
  const two = brick('interstage-transformer:2'), LL = brick('part:lundahl-ll2746'); assert.deepEqual([two.type, two.v.ratio, two.v.cs_pF, two.sim], ['interstage-transformer', 0.5, 360, true]); assert.deepEqual([LL.v.lp_h, LL.v.rp_ohm, LL.v.rs_ohm], [45, 150, 580]);
  let r = edit(Bd.put(Bd.blank('speaker', cat), cat, 'stage0', 'valve', brick('valve:45')), 'a 45'); r = edit(Bd.put(r, cat, 'new', 'valve', brick('valve:4p1l')), 'a 4P1L before it');
  for (const [b, part] of [[two, null], [LL, 'lundahl-ll2746']]) { const q = edit(Bd.put(r, cat, 'plate0', 'plate', b), b.key), at = Bd.plotByKey(q, cat, 'plate0').bricks[0]; assert.equal(q.stages[0].load.use, 'interstage-transformer'); assert.deepEqual([at.part, at.v.ratio, at.v.ll_mH], [part, 0.5, 44]); assert.ok(Bd.plotByKey(q, cat, 'couple0').spanned, 'it couples as well'); }
  // an older record says nothing of the top, and reads as it did
  assert.equal(Bd.plotByKey(Bd.open(designs['plinth-45'], cat), cat, 'plate0').bricks[0].v.ll_mH, undefined);
});
