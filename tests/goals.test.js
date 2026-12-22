/* The Workshop's modes (GAME.md phase G4): every mission's start earns no star and its reference earns three, stars
   count from the first and a hint caps them at two, every library design rebuilt from its own bag on its empty board
   earns three stars against its own figures (par), a build travels in a link and comes back the same, the shelf keeps
   the best of everything and survives a file, and a build whose valve or board has left the library still opens.
   Run: node --test. Code licence: MIT. */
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
const Sh = require(path.join(ROOT, 'app', 'game', 'shelf.js'));
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), designs = by(D.designs), modules = by(D.modules), parts = by(D.parts);
Ds.setModules(modules);
M.setParts(parts);
const env = { tubes, modules, parts };
const cat = C.build(D);
const MISSIONS = D.game.missions.missions;
const mission = id => MISSIONS.find(m => m.id === id);
const clone = o => JSON.parse(JSON.stringify(o));
const played = (m, moves) => { const s = G.startOf(m, cat); assert.ok(!s.error, s.error); const p = G.play(s.rec, cat, moves); assert.ok(!p.error, p.error); return p.rec; };
const M1 = (rk, byp) => [['stage0', 'valve', 'valve:45'], ['fil0', 'board', 'board:coleman-filament-regulator'], ['plate0', 'plate', 'output-transformer', { v: { set: 'headphone' } }],
  ['bias0', 'cathode', 'resistor', { v: { value: rk }, rating: 2 }]].concat(byp ? [['bias0', 'cathode', 'capacitor', { v: { value: 100 }, rating: 100 }]] : []);

test('every mission: its start earns no star, its reference earns three, its bag is in the catalogue', () => {
  assert.equal(MISSIONS.length, 8);
  for (const m of MISSIONS) {
    const s = G.startOf(m, cat), r = G.referenceOf(m, cat);
    assert.ok(!s.error && !r.error, m.id + ': ' + (s.error || r.error));
    assert.equal(G.score(m, s.rec, env, cat).stars.n, 0, m.id + ': the start earns a star');
    const b = G.score(m, r.rec, env, cat);
    assert.equal(b.stars.n, 3, m.id + ': the reference earns ' + b.stars.n + ': ' + b.stars.rows.filter(x => !x.ok).map(x => x.words).join('; '));
    assert.equal(G.bagOf(m, cat).length, m.bag.length, m.id + ': a bag brick is missing from the catalogue');
  }
});

test('first light: the bias resistor sets the stars, a failure earns none, and the hint names the cathode', () => {
  const m = mission('first-light'), n = mv => G.score(m, played(m, mv), env, cat).stars.n;
  assert.equal(n(M1(220)), 0);           // the 45's plate at 290 % of its rating: it fails
  assert.equal(n(M1(820, true)), 0);     // 131 %: fails, though it would give 1.4 W
  assert.equal(n(M1(1800)), 2);          // cool, but 1 W before it clips
  assert.equal(n(M1(1800, true)), 3);    // the bypass: 1.6 W
  const sc = G.score(m, played(m, M1(1800)), env, cat), miss = sc.stars.rows[2].rules.find(x => !x.ok);
  assert.deepEqual([G.hintFor(miss.rule, played(m, M1(1800)), cat, sc.run).key, G.hintFor(miss.rule, null, cat, sc.run).stud], ['bias0', 'cathode']);
});

test('stars count from the first, every star asks that nothing fails, and a hint caps them at two', () => {
  const def = [{ all: [{ fig: 'power', op: '>=', v: 1 }] }, { all: [{ fig: 'thd', op: '<=', v: 0.01 }] }, { all: [{ any: [{ fig: 'hum', op: '<=', v: 1e-6 }, { fig: 'heat', op: '<=', v: 10 }] }] }];
  assert.equal(G.stars(def, { power: 2, thd: 0.02, hum: 0, heat: 5, fails: 0 }).n, 1);      // the second misses: the third does not count
  assert.equal(G.stars(def, { power: 2, thd: 0.005, hum: 1, heat: 5, fails: 0 }).n, 3);     // any of two
  assert.equal(G.stars(def, { power: 2, thd: 0.005, hum: 0, heat: 5, fails: 1 }).n, 0);     // a failure: none
  const h = G.stars(def, { power: 2, thd: 0.005, hum: 0, heat: 5, fails: 0 }, true);
  assert.deepEqual([h.n, h.capped], [2, true]);
  assert.equal(G.stars(def, null).n, 0);                                                    // an empty board
  assert.match(G.ruleWords({ fig: 'power', op: '>=', v: 1.2 }), /^At least 1\.2 W before it clips$/);
  assert.match(G.ruleWords({ fig: 'thd', op: '<=', v: 0.0003 }, { value: 1, unit: 'V' }), /^Under 0\.03 % distortion at 1 V out$/);
});

test('every library design as a set: rebuilt from its own bag on its empty board, it matches its par and earns three stars', () => {
  const failing = [];
  for (const d of D.designs) {
    if (d.format !== 2) continue;
    const par = G.parOf(d, env, cat);
    // the figures the build stored are the engine's of the day: the page reads them in place of working them out
    const kept = D.game.pars[d.id];
    for (const k of Object.keys(par)) if (typeof par[k] === 'number' && isFinite(par[k])) assert.ok(Math.abs(kept[k] - par[k]) <= 1e-4 * Math.max(1e-12, Math.abs(par[k])), `${d.id}: stored ${k} ${kept[k]}, the bench ${par[k]}`);
    assert.ok(par, d.id + ': no par');
    if (par.fails) { failing.push(d.id); continue; }
    const ref = G.setReference(d, cat);
    assert.ok(!ref.error, d.id + ': ' + ref.error);
    assert.ok(G.setStart(d, cat).stages.every(x => !x.tube && !x.use), d.id + ': the set does not start empty');
    const def = G.setStars(par, d.type), L = G.run(ref.rec, env, cat), f = G.figures(L, ref.rec, cat), s = G.stars(def, f);
    assert.equal(s.n, 3, d.id + ': the rebuild earns ' + s.n + ': ' + s.rows.filter(x => !x.ok).map(x => x.words + ' (' + x.rules.filter(r => !r.ok).map(r => r.now).join(', ') + ')').join('; '));
    const main = G.mainOf(d.type);
    assert.ok(Math.abs(f[main] - par[main]) <= 0.01 * par[main], d.id + ': rebuilt ' + main + ' ' + f[main] + ' against par ' + par[main]);
    assert.ok(G.setBag(d, cat).length > 0);
  }
  // the designs the bench runs past a limit on their own operating points: E13's stated gap on the 26 of Gen1 (about
  // 8.3 mA from its parts at the sheet's emission, where the author's under-heated filament gives 7), past the sheet's
  // highest row; the 2P29L line stage, whose model is a traced valve that runs cooler than the build's: from the parts its
  // plate sits near 168 V, past grid 2's 150 V, and takes 3.4 W of a 2 W plate (the author's own point, 2.5 W, is past it
  // too, as the record notes); the 45 SE, whose author runs the 45 at about 300 V, past its sheet's 275 V; and the 3B7 line
  // stage, whose sections sit at about 223 V from the parts, past the tentative sheet's 180 V (E17); and JE Labs' 2A3,
  // which the author runs at 17 to 18 W on purpose, on modern valves, where RCA's sheet allows 15
  assert.deepEqual(failing, ['bartola-26-gen1', 'bartola-2p29l', 'bartola-3b7', 'bartola-45-se', 'bartola-45-se-2019', 'jelabs-2a3-se']);
  assert.match(designs['jelabs-2a3-se'].par_note, /17 to 18 W/);
  const v3 = W.stress(designs['bartola-3b7'], env).find(x => x.key === 'stage0' && x.q === 'volts');
  assert.equal(v3.level, 'fail');
  assert.match(v3.words, /^The two 3B7 units' plates sit at 22\d V, over their 180 V rating\.$/);
  const v45 = W.stress(designs['bartola-45-se'], env).find(x => x.key === 'stage1' && x.q === 'volts');
  assert.equal(v45.level, 'fail');
  assert.match(v45.words, /^The 45's plate sits at 29\d V, over its 275 V rating\.$/);
  const st = W.stress(designs['bartola-26-gen1'], env), plate = st.find(x => x.key === 'stage0' && x.q === 'plate');
  assert.equal(plate.level, 'fail'); assert.equal(plate.rated_by, 'row');
  assert.match(plate.words, /^The 26 failed: 1\.2 W, past the 1\.1 W of its sheet's highest operating row \(the sheet states no maximum\)\.$/);
  // its card says what fails and why
  const d26 = designs['bartola-26-gen1'], par26 = G.parOf(d26, env, cat);
  assert.equal(par26.why, plate.words);
  assert.match(d26.par_note, /under-heats the filament, 850 mA of the rated 1\.05 A/);
  // the 26 of Gen3, whose grid E13 once measured from the filament's lower end and so failed (#30), sits 7 % past its
  // sheet's row from its own parts: a warning, and its set earns its three stars in the loop above
  const g3 = W.stress(designs['bartola-26-gen3'], env).find(x => x.key === 'stage0' && x.q === 'plate');
  assert.equal(g3.level, 'warn');
  assert.match(g3.words, /^The 26 runs at 10\d % of its sheet's highest operating row\.$/);
});

test('a build travels in a link: against the board its mode starts from, or whole, and comes back the same', () => {
  const missions = MISSIONS, m = mission('first-light'), rec = played(m, M1(1800, true));
  const a = G.pack(rec, { kind: 'mission', id: m.id }, true, cat, designs, missions);
  assert.ok(a.c && !a.r && a.h === 1 && a.f === G.FORMAT);
  const back = G.unpack(JSON.parse(JSON.stringify(a)), cat, designs, missions);
  assert.deepEqual([back.mode, back.hinted], [{ kind: 'mission', id: m.id }, true]);
  assert.equal(JSON.stringify(back.rec), JSON.stringify(rec));
  // a set's rebuild, against its empty board
  const ref = G.setReference(designs['plinth-45'], cat).rec, b = G.unpack(G.pack(ref, { kind: 'set', id: 'plinth-45' }, false, cat, designs, missions), cat, designs, missions);
  assert.equal(JSON.stringify(b.rec), JSON.stringify(ref));
  // a free build without a mode: the whole record
  const c = G.pack(rec, null, false, cat, designs, missions);
  assert.ok(c.r && !c.c);
  assert.equal(JSON.stringify(G.unpack(c, cat, designs, missions).rec), JSON.stringify(rec));
  // W.encode keeps it short enough for a link
  assert.ok(W.encode(a).length < 2000, 'a mission build makes a long link: ' + W.encode(a).length);
  assert.equal(G.unpack({ f: 99, r: rec }, cat, designs, missions), null);
});

test('the shelf keeps the best of everything, newest amps first, and survives a file', () => {
  let sh = Sh.empty();
  Sh.score(sh, 'mission', 'first-light', 2, { f: 1, c: [] }, 10);
  Sh.score(sh, 'mission', 'first-light', 1, { f: 1, c: [1] }, 20);
  assert.deepEqual([sh.missions['first-light'].stars, sh.missions['first-light'].at], [2, 10]);
  Sh.score(sh, 'mission', 'first-light', 3, { f: 1, c: [2] }, 30);
  assert.equal(sh.missions['first-light'].stars, 3);
  assert.deepEqual(Sh.lightUp(sh, { stages: [{ tube: '45' }, { use: 'x' }] }, 5), ['45']);
  assert.deepEqual(Sh.lightUp(sh, { stages: [{ tube: '45' }] }, 6), []);
  for (let i = 0; i < Sh.CAP + 5; i++) Sh.keep(sh, { name: 'amp ' + i, build: { f: 1, r: {} }, at: 100 + i });
  assert.equal(sh.amps.length, Sh.CAP);
  assert.equal(sh.amps[0].name, 'amp ' + (Sh.CAP + 4));
  assert.ok(Sh.drop(sh, sh.amps[0].id) && sh.amps.length === Sh.CAP - 1);
  // a file round trip, and a file that is not a shelf
  const back = Sh.importText(Sh.exportText(sh));
  assert.ok(!back.error);
  assert.equal(JSON.stringify(back.shelf), JSON.stringify(sh));
  assert.match(Sh.importText('{"a":1}').error, /not a shelf/);
  assert.match(Sh.importText('nonsense').error, /not JSON/);
  // merging keeps the better score of each and every valve lit
  const other = Sh.empty(); Sh.score(other, 'mission', 'first-light', 1, null, 1); Sh.score(other, 'set', 'plinth-45', 3, null, 2); Sh.lightUp(other, { stages: [{ tube: '300b' }] }, 3);
  const mg = Sh.merge(sh, other);
  assert.deepEqual([mg.missions['first-light'].stars, mg.sets['plinth-45'].stars, Object.keys(mg.lit).sort().join()], [3, 3, '300b,45']);
  // storage that holds garbage, or none at all
  const store = { v: '{"format":1,"missions":{"x":{"stars":9}},"amps":[{"name":1}]}', getItem() { return this.v; }, setItem(k, v) { this.v = v; } };
  assert.deepEqual([Sh.load(store).missions.x.stars, Sh.load(store).amps.length], [3, 0]);
  assert.deepEqual(Sh.load({ getItem() { throw new Error('off'); } }), Sh.empty());
  assert.equal(Sh.save({ setItem() { throw new Error('full'); } }, sh), false);
});

test('a build whose valve or board has left the library still opens, shows it retired and says what to do', () => {
  const rec = G.referenceOf(mission('first-light'), cat).rec, a = clone(rec);
  a.stages[0].tube = 'gone-valve';
  const st = Bd.plotByKey(a, cat, 'stage0');
  assert.deepEqual([st.bricks[0].tube, st.bricks[0].retired], ['gone-valve', true]);
  assert.ok(Bd.report(a, cat).some(x => x.level === 'block' && /gone-valve is retired/.test(x.text)));
  const r = Bd.remove(a, cat, 'stage0', 0); assert.ok(!r.error);
  assert.ok(Bd.ready(Bd.put(r.rec, cat, 'stage0', 'valve', clone(cat.byKey['valve:45'])).rec, cat));
  const b = clone(rec); b.supplies.forEach(x => { if (x.use === 'coleman-filament-regulator') x.use = 'gone-board'; });
  const fil = Bd.plotByKey(b, cat, 'fil0');
  assert.deepEqual([fil.bricks[0].module, fil.bricks[0].retired], ['gone-board', true]);
  assert.ok(Bd.report(b, cat).some(x => x.level === 'block' && /gone-board is retired/.test(x.text)));
  assert.ok(!Bd.remove(b, cat, 'fil0', 0).error);
});

test('a library design keeps its own load: the bench drives it, the board names it, damping is taken on it', () => {
  const o = Bd.open(clone(designs['ciuffoli-headphone-d3a']), cat), b = Bd.project(o, cat).find(p => p.kind === 'load').bricks[0];
  assert.deepEqual([b.load, b.own], ['phones-300', 150]);
  const f = G.figures(G.run(o, env, cat), o, cat);
  assert.ok(Math.abs(f.damping - 150 / f.zout) < 1e-9, f.damping);
  assert.equal(Bd.project(Bd.open(clone(designs['plinth-45']), cat), cat).find(p => p.kind === 'load').bricks[0].own, undefined);
});
test('a line stage takes an output coupling after its last valve, and a follower after its only valve', () => {
  let rec = Bd.blank('line', cat, { load: 'line-47k', source: 'dac-2v' });
  rec = Bd.put(rec, cat, 'stage0', 'valve', clone(cat.byKey['valve:6sn7gta'])).rec;
  const cp = Bd.plotByKey(rec, cat, 'couple0');
  assert.ok(cp && cp.output && cp.label === 'Output coupling');
  const cap = clone(cat.byKey.capacitor); cap.v = { value: 0.47 };
  rec = Bd.put(rec, cat, 'couple0', 'in', cap).rec;
  assert.ok(Bd.report(rec, cat).some(x => x.level === 'block' && /capacitor at the output wants a resistor after it, to ground/.test(x.text)));   // a capacitor alone is not yet a coupling
  const leak = clone(cat.byKey.resistor); leak.v = { value: 470000 };
  rec = Bd.put(rec, cat, 'couple0', 'grid', leak).rec;
  assert.equal(Bd.plotByKey(rec, cat, 'couple0').module, 'capacitor-coupling');
  assert.ok(Bd.report(rec, cat).every(x => !/coupling/i.test(x.text)));
  const f = Bd.put(rec, cat, 'new', 'valve', clone(cat.byKey['board:bartola-source-follower']));
  assert.ok(!f.error, f.error);
  assert.deepEqual(f.rec.stages.map(s => s.tube || s.use), ['6sn7gta', 'bartola-source-follower']);
  // a power amp's follower still needs a driver in front of the output valve
  let p = Bd.blank('speaker', cat, { load: 'speaker-8' });
  p = Bd.put(p, cat, 'stage0', 'valve', clone(cat.byKey['valve:45'])).rec;
  assert.match(Bd.put(p, cat, 'new', 'valve', clone(cat.byKey['board:bartola-source-follower'])).error, /add a driver first/);
});

/* E17: a design with two units in parallel (the 3B7's sections) is a set the player can rebuild: its bag holds the pair as
   one brick, which seats both and runs them where the design does; a single valve in that socket takes the pair out. */
test('E17: a set with units in parallel rebuilds from its bag with the pair brick, at the design\'s own point', () => {
  const d = designs['bartola-3b7'], bag = G.setBag(d, cat), v = bag.filter(b => b.type === 'valve');
  assert.equal(v.length, 1, 'one valve brick');
  assert.equal(v[0].units, 2, 'it is the pair');
  const ref = G.setReference(d, cat);
  assert.ok(!ref.error, ref.error);
  assert.equal(ref.rec.stages[0].parallel, 2, 'the rebuilt stage seats both sections');
  const a = W.solvePoints(d, env).rows[0], b = W.solvePoints(ref.rec, env).rows[0];
  assert.ok(Math.abs(b.va - a.va) <= 1e-3 * a.va && Math.abs(b.ia - a.ia) <= 1e-3 * a.ia, `rebuilt at ${b.va} V ${b.ia} A, the design at ${a.va} V ${a.ia} A`);
  const par = G.parOf(d, env, cat), f = G.figures(G.run(ref.rec, env, cat), ref.rec, cat);
  assert.ok(Math.abs(f.vout - par.vout) <= 0.01 * par.vout, `swing ${f.vout} against par ${par.vout}`);
  // the bench says what fails in words for both sections: their plates over the sheet's 180 V
  const words = (G.run(ref.rec, env, cat).events || []).map(e => e.words).join(' ');
  assert.match(words, /two 3B7 units/, words);
  // the tray's own 3B7 has no point to rest at (its sheet's rows are all at 0 V on the grid), so it stays off the board;
  // a single valve that has one, put in that socket, takes the pair out and runs at its sheet's point
  assert.match(Bd.put(ref.rec, cat, 'stage0', 'valve', G.brickFor(cat, 'valve:3b7')).error || '', /0 V grid only/);
  const r = Bd.put(ref.rec, cat, 'stage0', 'valve', G.brickFor(cat, 'valve:26'));
  assert.ok(!r.error, r.error);
  assert.equal(r.rec.stages[0].parallel, undefined, 'one valve, no pair');
  assert.equal(r.rec.stages[0].ia_mA, W.restPoint(tubes['26']).ia_mA, 'at the 26\'s own point');
});

test('a player who only follows the hints ends up with an amplifier that plays: every valve, every kind of build', () => {
  // from an empty chassis, the plain part each hint names, put where it says, until there is nothing left to do
  const plain = x => x.type === 'rectifier' ? cat.byKey['rect:si'] : x.module ? cat.byKey['board:' + x.module] : cat.byKey[x.type], jargon = /simulator knows|\b(L-C|R-C|C-R-C|C-L-C)\b|dropper|stud\b/;
  const follow = (rec, valve, most) => { for (let n = 0; n <= most; n++) { const b = Bd.report(rec, cat).find(x => x.level === 'block'); if (!b) return { rec, n }; assert.ok(!jargon.test(b.text), b.text); assert.ok(b.step, `no next part: ${b.text}`); const br = b.step.type === 'valve' ? valve : plain(b.step), r = br && Bd.put(rec, cat, b.step.key, b.step.stud, br); assert.ok(r && !r.error, `${b.text} ${JSON.stringify(b.step)}: ${r && r.error}`); rec = r.rec; } assert.fail('the hints go round in a circle'); };
  const level = { speaker: { value: 1, unit: 'W' }, headphone: { value: 0.2, unit: 'V' }, line: { value: 1, unit: 'V' } }, valves = cat.bricks.filter(b => b.type === 'valve' && b.sim !== false); let n = 0;
  for (const kind of Object.keys(level)) for (const v of valves) { const f = follow(Bd.blank(kind, cat), v, 7), run = G.run(f.rec, env, cat, level[kind]); assert.ok(!run.error && !run.blocked, `${kind}, ${v.key}: ${run.error}`); n++; }
  assert.ok(n > 200, String(n));
  // and a supply begun from its transformer is followed to its end, plot by plot
  let r = Bd.blank('speaker', cat); const seat = (k, s, b) => { const q = Bd.put(r, cat, k, s, b); assert.ok(!q.error, q.error); r = q.rec; }; seat('stage0', 'valve', cat.byKey['valve:45']); seat('bplus', 'ac', cat.byKey.winding);
  const said = []; let k = r; for (let i = 0; i < 12; i++) { const b = Bd.report(k, cat).filter(x => x.level === 'block').find(x => x.key === 'bplus'); if (!b) break; said.push(b.step.stud); k = Bd.put(k, cat, 'bplus', b.step.stud, plain(b.step)).rec; }
  assert.deepEqual(said, ['rect', 'c1', 's1', 'c2']); assert.ok(!G.run(follow(k, null, 6).rec, env, cat, level.speaker).error);
});

test('a mission\'s parts have jobs, and each job has its places', () => {
  D.game.missions.missions.forEach(m => {
    (m.bag || []).forEach(x => { if (x.job) assert.ok(G.JOBS[x.job], `${m.id}: nowhere is given for a "${x.job}"`); });
    // the build a mission is won with puts every part where its job says
    const bag = G.bagOf(m, cat); (m.reference || []).forEach(q => { if (q[0] === '~') return; const b = bag.find(x => x.base === q[2] && (!q[3] || !q[3].v || q[3].v.value == null || x.v.value === q[3].v.value)); if (b && b.job) assert.ok(G.belongs(b, q[0], q[1]), `${m.id}: ${b.job} at ${q[0]}.${q[1]}`); });
  });
  assert.ok(G.belongs({ job: 'Cathode capacitor' }, 'bias0', 'cathode') && !G.belongs({ job: 'Cathode capacitor' }, 'feed0', 'out') && G.belongs({}, 'feed0', 'out'));
});
