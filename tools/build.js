#!/usr/bin/env node
/* SET amp designs: build app/data.js from the records in data/.
     node tools/build.js           validate, fit every tube, write app/data.js
     node tools/build.js --check   the same, but write nothing: fail if app/data.js is stale, a record is
                                   invalid, or a design's claim disagrees with the bench without a bench_note
     --jobs=n                      fit n valves at once, each in a worker thread (default 6; 1 fits them in turn).
                                   The fit has no randomness, so app/data.js is the same either way.
   No dependencies. Code licence: MIT (see LICENSE). */
'use strict';
const fs = require('fs');
const path = require('path');
const { Worker, isMainThread, parentPort } = require('worker_threads');

const ROOT = path.resolve(__dirname, '..');
const Bench = require(path.join(ROOT, 'app/bench.js'));
const Designs = require(path.join(ROOT, 'app/designs.js'));
const Modules = require(path.join(ROOT, 'app/modules.js'));
const Layout = require(path.join(ROOT, 'app/layout.js'));

const CHECK = process.argv.includes('--check');
const JOBS = Math.max(1, +((process.argv.find(a => a.startsWith('--jobs=')) || '').split('=')[1]) || 6);
const errors = [];
let DESIGNERS = [];
function fail(where, msg) { errors.push(`${where}: ${msg}`); }

function readDir(dir) {
  const full = path.join(ROOT, 'data', dir);
  return fs.readdirSync(full).filter(f => f.endsWith('.json')).sort().map(f => {
    const file = `data/${dir}/${f}`;
    let rec, text = '';
    try { text = fs.readFileSync(path.join(full, f), 'utf8'); rec = JSON.parse(text); }
    catch (e) { fail(file, 'not valid JSON: ' + e.message); return null; }
    // records are public: they never carry anyone's contact address
    const mail = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/);
    if (mail) fail(file, `holds an email address (${mail[0].replace(/^.*@/, '…@')}): records never carry contact addresses`);
    if (rec.id !== f.replace(/\.json$/, '')) fail(file, `id "${rec.id}" does not match the file name`);
    rec.__file = file;
    return rec;
  }).filter(Boolean);
}

const num = v => typeof v === 'number' && isFinite(v);
const STATUS = ['checked', 'to_check'];
// a design's or a valve's: read once by an AI from its source, compared with it a second time, or compared by a person; with the day it was last read
const READ = ['to_check', 'read_twice', 'checked'];
const READINGS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'content', 'readings.json'), 'utf8')).readings;
function checkRead(w, r) {
  if (!READ.includes(r.status)) fail(w, `status must be one of ${READ}`);
  if (r.checked !== undefined) fail(w, 'the day it was read goes in "read"');
  if (r.read != null ? !/^\d{4}-\d\d-\d\d$/.test(r.read) : r.status !== 'to_check') fail(w, 'read must be the day it was last read, as 2026-12-22');
  // no record says more than was done: the log of readings must hold it, for that day and by that kind of reader
  const who = { read_twice: 'ai', checked: 'person' }[r.status];
  if (who && !READINGS.some(x => x.who === who && x.day === r.read && x.records.includes(r.id))) fail(w, `status ${r.status}, but tools/content/readings.json lists no such reading of it on ${r.read}`);
}
const LOADS = ['transformer', 'resistor', 'ccs', 'mu-follower', 'choke', 'cathode', 'srpp'];
const CATHODES = ['bypassed', 'unbypassed', 'fixed', 'diodes', 'filament-bias', 'led'];
const CLAIMS = Object.keys(Designs.UNITS);

// ------------------------------------------------------------------ validation
const CAPS = ['grid_plate', 'grid_cathode', 'grid_filament', 'plate_cathode', 'plate_filament', 'input', 'output', 'heater_cathode', 'note'];
function checkTube(t) {
  const w = t.__file;
  for (const k of ['name', 'kind', 'summary']) if (!t[k]) fail(w, `missing ${k}`);
  if (!t.limits || !num(t.limits.va_v) || !num(t.limits.pa_w)) fail(w, 'limits.va_v and limits.pa_w must be numbers');
  checkRead(w, t);
  if (!Array.isArray(t.sources) || !t.sources.length || t.sources.some(s => !s.url)) fail(w, 'needs sources with urls');
  // its capacitances, by names the bench, the netlist and the page all know; a pentode run as a triode has the triode's, or none
  const caps = t.capacitance_pF || {};
  Object.keys(caps).forEach(k => { if (!CAPS.includes(k)) fail(w, `capacitance_pF.${k} is not a name anything reads: ${CAPS.join(', ')}`); else if (k !== 'note' && !(caps[k] === null || (num(caps[k]) && caps[k] > 0))) fail(w, `capacitance_pF.${k} must be a number of pF, or null`); });
  if (num(caps.grid_plate) && caps.grid_plate < 1 && (t.datasheet || {}).law !== 'pentode') fail(w, `capacitance_pF.grid_plate ${caps.grid_plate} is a pentode's: as a triode the screen joins the plate`);
  const ds = t.datasheet || {};
  if (!Array.isArray(ds.points) || !ds.points.length) fail(w, 'datasheet.points is empty');
  (ds.points || []).forEach((p, i) => {
    if (!num(p.va) || !num(p.vg) || !num(p.ia_mA)) fail(w, `points[${i}] needs va, vg, ia_mA`);
    if (!['fit', 'check'].includes(p.use)) fail(w, `points[${i}].use must be fit or check`);
  });
  (ds.large || []).forEach((L, i) => {
    if (!num(L.va) || !num(L.vg) || !num(L.rl)) fail(w, `large[${i}] needs va, vg, rl`);
    if (!['fit', 'check'].includes(L.use)) fail(w, `large[${i}].use must be fit or check`);
  });
  // a pentode (E8): its screen voltage at every point, and the sheet's amplifier rows as the stage sees them
  if (ds.law != null && ds.law !== 'pentode') fail(w, `datasheet.law ${ds.law} is not known`);
  if (ds.law === 'pentode') {
    if (!num(ds.vg2)) fail(w, 'a pentode needs datasheet.vg2, the screen voltage its curves are drawn at');
    (ds.points || []).forEach((p, i) => { if (!num(p.vg2)) fail(w, `points[${i}] needs vg2, the screen voltage`); });
    (ds.stages || []).forEach((r, i) => {
      if (!num(r.vb) || !num(r.rl) || !num(r.ik_mA)) fail(w, `stages[${i}] needs vb, rl and ik_mA`);
      if (!num(r.rg2) && !num(r.vg2)) fail(w, `stages[${i}] needs rg2 (the screen resistor) or vg2`);
      if (!['fit', 'check'].includes(r.use)) fail(w, `stages[${i}].use must be fit or check`);
    });
  } else if (ds.stages) fail(w, 'amplifier rows (datasheet.stages) are read for pentodes only');
  if (!(ds.points || []).some(p => p.use === 'fit')) fail(w, 'no point marked use: fit');
  if (ds.part_drive) {
    const pd = ds.part_drive, ids = (t.sources || []).map(s => s.id);
    if (!Array.isArray(pd.levels) || !pd.levels.length || pd.levels.some(k => !num(k) || !(k > 0 && k < 1))) fail(w, 'part_drive.levels must be parts of full drive, between 0 and 1');
    if (pd.weight != null && !(num(pd.weight) && pd.weight >= 0)) fail(w, 'part_drive.weight must be a number, 0 or more');
    if (!ids.includes(pd.source)) fail(w, `part_drive.source ${pd.source} is not among the sources`);
    if (!(t.quotes || []).some(q => q.for === 'datasheet.part_drive')) fail(w, 'part_drive needs the sheet\'s own words in quotes (for: datasheet.part_drive)');
  }
}

function checkDesign(d0, tubes, parts, modules) {
  const w = d0.__file;
  let d = d0;
  if (d0.format === 2) {
    // slots and ports first (SPEC 3.2 rule 4); then the v1 rules on the record as the engine sees it
    const before = errors.length;
    Modules.validateDesign(d0, { modules, parts, tubes }).forEach(e => errors.push(e));
    if (errors.length > before) return;
    try { d = Designs.normalize(d0); } catch (e) { fail(w, e.message); return; }
    if (!Array.isArray(d0.supplies)) fail(w, 'needs supplies');
  } else if (d0.format != null) fail(w, `format ${d0.format} is not known`);
  for (const k of ['name', 'summary']) if (!d[k]) fail(w, `missing ${k}`);
  if (!Designs.TYPES[d.type]) fail(w, `type must be one of ${Object.keys(Designs.TYPES)}`);
  checkRead(w, d);
  if (!d.source || !d.source.url) fail(w, 'needs source.url');
  if (!d.terms || !d.terms.text) fail(w, 'needs terms.text (the author\'s terms, or ours)');
  if (!d.max_voltage || !num(d.max_voltage.v)) fail(w, 'needs max_voltage.v');
  if (!d.load || !num(d.load.ohms)) fail(w, 'needs load.ohms');
  if (!Array.isArray(d.stages) || !d.stages.length) { fail(w, 'needs stages'); return; }
  d.stages.forEach((s, i) => {
    const at = `${w} stages[${i}]`;
    // a follower's gate behind a capacitor has a resistor to the voltage it sits at; one wired straight to a plate (E28) has none
    if (s.kind === 'follower') { if (!num(s.rin_ohm) && !(i > 0 && Designs.isDirect(d.stages[i - 1].couple))) fail(at, 'follower needs rin_ohm'); return; }
    if (!tubes[s.tube]) fail(at, `unknown tube "${s.tube}"`);
    if (!num(s.va_v) || !num(s.ia_mA)) fail(at, 'needs va_v and ia_mA');
    // E17: n units in parallel; ia_mA is all of them together
    if (s.parallel != null && !(Number.isInteger(s.parallel) && s.parallel >= 2 && s.parallel <= 8)) fail(at, 'parallel must be a whole number of units, 2 to 8');
    if (s.parallel != null && !s.parallel_note) fail(at, 'parallel needs parallel_note: what is joined, in the author\'s words');
    if (s.cathode && !CATHODES.includes(s.cathode.kind)) fail(at, `cathode.kind must be one of ${CATHODES}`);
    const L = s.load || {};
    if (!LOADS.includes(L.kind)) fail(at, `load.kind must be one of ${LOADS}`);
    if (L.kind === 'transformer' && !num(L.ratio) && !(L.taps || []).length) fail(at, 'transformer needs ratio or taps');
    if (L.part && !parts[L.part]) fail(at, `unknown part "${L.part}"`);
  });
  (d.parts || []).forEach(p => { if (!parts[p.part]) fail(w, `unknown part "${p.part}"`); });
  (d.claims || []).forEach((c, i) => {
    if (!CLAIMS.includes(c.kind)) fail(w, `claims[${i}].kind must be one of ${CLAIMS}`);
    if (!num(c.value)) fail(w, `claims[${i}].value must be a number`);
    if (!c.text) fail(w, `claims[${i}] needs the author's words in text`);
  });
}

function checkPart(p, modules) {
  const w = p.__file;
  if (p.module != null && !(modules || {})[p.module]) fail(w, `module "${p.module}" is not in data/modules`);
  for (const k of ['name', 'kind', 'summary']) if (!p[k]) fail(w, `missing ${k}`);
  if (!STATUS.includes(p.status)) fail(w, `status must be one of ${STATUS}`);
  if (p.status === 'checked' && (!(p.facts || []).length || !(p.sources || []).length)) fail(w, 'a checked part needs facts and sources');
  (p.reports || []).forEach((r, i) => { if (!r.by || !r.said || !r.url) fail(w, `reports[${i}] needs by, said and url`); });
}

// ------------------------------------------------------------------ fitting
function sig(v, n) { return num(v) ? Number(v.toPrecision(n)) : v; }

// one line per use and kind, and per drive level where the sheet gives a rule for part drive (E9)
function summarise(rows) {
  const groups = {};
  rows.forEach(r => {
    const unit = r.unit === 'dB below' ? 'dB' : '%', drive = r.at.drive;
    const k = `${r.use}|${r.kind}|${drive == null ? '' : drive}`;
    (groups[k] = groups[k] || Object.assign({ use: r.use, kind: r.kind, unit, errs: [] }, drive == null ? {} : { drive })).errs.push(unit === 'dB' ? -r.err : 100 * r.err);
  });
  // dB rows are turned round so that + means the model shows MORE distortion than the sheet
  return Object.values(groups).map(g => {
    const n = g.errs.length, mean = g.errs.reduce((a, b) => a + b, 0) / n;
    const meanAbs = g.errs.reduce((a, b) => a + Math.abs(b), 0) / n, worst = g.errs.reduce((a, b) => Math.abs(b) > Math.abs(a) ? b : a, 0);
    const o = { use: g.use, kind: g.kind, unit: g.unit, n, mean: sig(mean, 3), meanAbs: sig(meanAbs, 3), worst: sig(worst, 3) };
    if (g.drive != null) o.drive = g.drive;
    return o;
  }).sort((a, b) => rank(a) - rank(b));
}
// fitted rows before held-out ones, then the kinds in the page's order, then full drive down to the smallest part
const KINDS = ['current', 'screen', 'mu', 'ra', 'gm', 'power', 'h2', 'h3', 'cathode', 'gain', 'output'];
function rank(g) {
  const k = KINDS.indexOf(g.kind);
  return (g.use === 'fit' ? 0 : 1000) + (k < 0 ? KINDS.length : k) * 10 + (g.drive == null ? 0 : Math.round(10 * (1 - g.drive)));
}

// one valve's fit, with its rows as the valve's page shows them
function fitOne(t) {
  const f = Bench.fitTube(t, { rounds: 3, iters: 1500, samples: 32 });
  const rows = f.rows.map(r => {
    const at = {};
    for (const k of ['va', 'vg', 'vg2', 'ia_mA', 'vb', 'rl', 'rg2', 'rk', 'rg_next', 'at_p_w', 'at_h2_pct', 'at_thd_pct', 'graphical', 'drive', 'derived']) if (r.at[k] != null) at[k] = r.at[k];
    return { kind: r.kind, use: r.use, at, sheet: r.sheet, model: sig(r.model, 4), unit: r.unit, err: sig(r.err, 4) };
  });
  const out = Object.assign({}, t);
  delete out.__file;
  out.model = f.params;
  out.fit = { cost: sig(f.cost, 4), summary: summarise(rows), rows };
  return out;
}
// every valve, JOBS at a time in worker threads that each take the next valve when free; the results keep the records' order
function fitAll(tubes) {
  const n = Math.min(JOBS, tubes.length);
  if (n <= 1) return Promise.resolve(tubes.map(fitOne));
  return new Promise((resolve, reject) => {
    const out = new Array(tubes.length);
    let next = 0, done = 0;
    const give = w => { if (next < tubes.length) { const i = next++; w.postMessage({ i, t: tubes[i] }); } else w.terminate(); };
    for (let k = 0; k < n; k++) {
      const w = new Worker(__filename);
      w.on('message', ({ i, fitted }) => { out[i] = fitted; if (++done === tubes.length) resolve(out); give(w); });
      w.on('error', reject);
      give(w);
    }
  });
}

// ------------------------------------------------------------------ main
async function main() {
  const tubesL = readDir('tubes'), designsL = readDir('designs'), partsL = readDir('parts'), modulesL = readDir('modules'), designersL = readDir('designers');
  const byId = l => Object.fromEntries(l.map(x => [x.id, x]));
  const tubeIds = byId(tubesL), partIds = byId(partsL), moduleIds = byId(modulesL), designIds = byId(designsL);
  tubesL.forEach(checkTube);
  partsL.forEach(p => checkPart(p, byId(modulesL)));
  Modules.setParts(partIds);
  modulesL.forEach(m => Modules.validate(m, { parts: partIds, tubes: tubeIds, designs: designIds }).forEach(e => errors.push(`${m.__file}: ${e.replace(/^[^:]*: /, '')}`)));
  Designs.setModules(moduleIds);
  designsL.forEach(d => checkDesign(d, tubeIds, partIds, moduleIds));
  designersL.forEach(dz => checkDesigner(dz, tubeIds, partIds));
  if (errors.length) return finish();

  const tubes = await fitAll(tubesL);
  const tubeMap = byId(tubes);

  // a part is used in a design when the design lists it, a slot names it, or a module the design uses carries it
  const partsIn = d => {
    const n = Designs.normalize(d), set = new Set((d.parts || []).map(x => x.part));
    if (n.input && n.input.part) set.add(n.input.part);
    n.stages.forEach(s => ["bias", "load", "couple"].forEach(k => { if (s[k] && s[k].part) set.add(s[k].part); Object.values((s[k] && s[k].parts) || {}).forEach(x => set.add(x)); }));
    (d.supplies || []).forEach(x => { if (x.part) set.add(x.part); Object.values(x.parts || {}).forEach(y => set.add(y)); });
    Designs.modulesUsed(d).forEach(u => (moduleIds[u.use].bom || []).forEach(b => { if (b.part) set.add(b.part); }));
    return set;
  };
  const parts = partsL.map(p => {
    const o = Object.assign({}, p); delete o.__file;
    o.used_in = designsL.filter(d => partsIn(d).has(p.id)).map(d => d.id);
    // a rectifier valve's law, fitted once here to its own sheet's capacitor-input rows (E2); the pages read it back
    if (p.rectifier && !p.rectifier.law) {
      const R = Modules.rectOf(p.id);
      if (R && R.fit) {
        o.rectifier = Object.assign({}, p.rectifier, {
          law: { law: 'valve', drop_v: sig(R.law.drop_v, 5), drop_mA: R.law.drop_mA },
          fit: { hz: R.fit.hz, rows: R.fit.rows.map(r => ({ v_ac_rms: r.v_ac_rms, z_ohm: r.z_ohm, c_in_uF: r.c_in_uF, i_out_mA: r.i_out_mA, sheet: r.sheet, model: sig(r.model, 4), err: sig(r.err, 3), fitted: r.fitted })) }
        });
        R.fit.rows.forEach(r => { if (!r.fitted && Math.abs(r.err) > 0.03) fail(p.__file, `the fitted law misses the sheet's ${r.v_ac_rms} V row by ${(100 * r.err).toFixed(1)} %`); });
      }
    }
    return o;
  });

  // every module's checks, against the fitted valves and the designs (SPEC 3.2 rule 2)
  const modules = modulesL.map(m => {
    const o = Object.assign({}, m); delete o.__file;
    const res = Modules.runChecks(m, { designs: designIds, tubes: tubeMap });
    res.forEach((r, i) => {
      if (r.verdict === 'differs' && !r.note) fail(m.__file, `checks[${i}] (${r.label}) differs: model ${Designs.fmt(r.model)}, known ${Designs.fmt(r.known)}, and has no bench_note`);
      if (r.verdict === 'not modelled') fail(m.__file, `checks[${i}] (${r.label}) could not run${r.error ? ': ' + r.error : ''}`);
    });
    o.results = res.map(r => {
      const x = { label: r.label, kind: r.check.kind, verdict: r.verdict, unit: r.unit || '', known: sig(r.known, 5), model: sig(r.model, 5), knownWhat: r.knownWhat || '', modelWhat: r.modelWhat || '' };
      if (r.band) x.band = r.band;
      if (r.scale) { x.scale = r.scale; x.shownUnit = r.shownUnit; }
      if (r.note) x.note = r.note;
      if (r.assumed) x.assumed = true;
      if (r.rows) x.rows = r.rows.map(q => ({ text: q.text, known: sig(q.known, 5), model: sig(q.model, 5), unit: q.unit, verdict: q.verdict, note: q.note || undefined }));
      return x;
    });
    o.verdict = Modules.verdictOf(res);
    o.used_in = [];
    designsL.forEach(d => Designs.modulesUsed(d).forEach(u => { if (u.use === m.id) o.used_in.push({ design: d.id, where: u.where }); }));
    return o;
  });

  // part lists a design's layout draws from (data/model.json for Plinth 45), read once and folded into app/data.js
  const models = {};
  const modelOf = (file, by) => {
    if (models[file] !== undefined) return models[file];
    try { models[file] = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8')); }
    catch (e) { fail(by, `layout.model ${file}: ${e.message}`); models[file] = null; }
    return models[file];
  };
  const order = { headphone: 0, preamp: 1, power: 2 };
  const designs = designsL.slice().sort((a, b) => (order[a.type] - order[b.type]) || a.name.localeCompare(b.name)).map(d => {
    const o = Object.assign({}, d); delete o.__file;
    // every claim must agree with the bench, or say why it does not
    const claims = Designs.checkClaims(o, tubeMap);
    claims.forEach((c, i) => {
      if (c.verdict === 'differs' && !c.claim.bench_note) {
        fail(d.__file, `claims[${i}] (${c.claim.kind} ${c.claim.value}) differs from the bench (${Designs.fmt(c.bench)}) and has no bench_note`);
      }
    });
    // what its row in the lists says, worked out here: a page of fifty designs need not run the bench fifty times (to nine
    // figures, so that the page rounds it once, as it does the bench's own)
    const r = Bench.evaluate(Designs.toChain(o, tubeMap));
    o.row = { gain_db: sig(r.gainDb, 9), p_w: sig(r.maxOut.p, 9), v_rms: sig(r.maxOut.vrms, 9), zout: sig(r.zout, 9), agree: claims.filter(c => c.verdict === 'agrees').length, of: claims.length };
    // the supplies the design builds from modules (E2, E3, E7): they must solve, and the typed highest voltage must agree
    let tree = null;
    if (d.format === 2 && (d.supplies || []).length) {
      try { tree = Modules.supplyTree(Designs.normalize(d), { tubes: tubeMap }); } catch (e) { tree = null; if ((d.supplies || []).some(s => s.use)) fail(d.__file, 'its supplies do not solve: ' + e.message); }
    }
    if (tree && tree.highest && d.max_voltage && num(d.max_voltage.v) && (d.supplies || []).some(s => s.use && moduleIds[s.use] && ['rectifier-ladder', 'dc-heater', 'lm317-ccs'].includes(moduleIds[s.use].model.kind))) {
      const rel = (tree.highest.v - d.max_voltage.v) / d.max_voltage.v;
      if (Math.abs(rel) > 0.05 && !d.max_voltage.bench_note) fail(d.__file, `max_voltage ${d.max_voltage.v} V, but its supplies reach ${tree.highest.v.toFixed(0)} V (${tree.highest.where}) and it has no bench_note`);
    }
    // the layout plan (Phase 4): a design with a part list draws from it, any other gets a block plan. Its record must be
    // sound, every part drawn or left out on purpose, and the plan's heat per box the supply roll-up's to the milliwatt
    if (d.format === 2) {
      const n = Designs.normalize(d), chain = Designs.toChain(d, tubeMap, {});
      Bench.prepare(chain);
      const ctx = { tree, res: Bench.evaluate(chain), tubes: tubeMap, modules: moduleIds };
      let plan = null;
      if (d.layout) {
        const model = modelOf(d.layout.model, d.__file);
        if (model) {
          const bad = Layout.validate(n, model, ctx);
          bad.forEach(e => fail(d.__file, e));
          if (!bad.length) {
            plan = Layout.fromModel(n, model, ctx);
            const loose = plan.parts.filter(p => !p.level.inside && !p.level.top).map(p => p.id);
            if (loose.length) fail(d.__file, `layout: ${loose.join(', ')} ${loose.length > 1 ? 'are' : 'is'} neither drawn in a level nor in layout.hide`);
          }
        }
      } else plan = Layout.blockPlan(n, ctx);
      if (plan) {
        plan.heat.unplaced.forEach(u => fail(d.__file, `layout: ${u.what} makes ${u.w.toFixed(2)} W with no part to sit on: add layout.heat["${u.key}"]`));
        if (tree) Object.keys(tree.heat.boxes).forEach(b => {
          if (Math.abs((plan.heat.boxes[b] || 0) - tree.heat.boxes[b]) > 1e-3) fail(d.__file, `layout: ${(plan.heat.boxes[b] || 0).toFixed(3)} W in the ${b} on the plan, ${tree.heat.boxes[b].toFixed(3)} W in the supply roll-up`);
        });
      }
    }
    return o;
  });

  // the Workshop's own data (GAME.md): brick types, sources and loads; the campaign
  const gameFile = f => { const p = path.join(ROOT, 'data/game', f); if (!fs.existsSync(p)) return null; try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { fail('data/game/' + f, 'not valid JSON: ' + e.message); return null; } };
  const game = { components: gameFile('components.json'), missions: gameFile('missions.json'), bodies: gameFile('bodies.json') };
  // the designers we follow: each stage from their posts, solved from its parts, must land on their own figures
  const Work = require(path.join(ROOT, 'app/work.js')), Dz = require(path.join(ROOT, 'app/designers.js'));
  const designers = designersL.map(dz => {
    const o = Object.assign({}, dz); delete o.__file;
    (dz.stages || []).forEach((st, i) => {
      const c = Dz.check(dz, st, { tubes: tubeMap, modules: moduleIds, parts: partIds }, Work);
      if (c.error) return fail(dz.__file, `stages[${i}] (${st.name}): ${c.error}`);
      if (!c.agrees && !st.bench_note) fail(dz.__file, `stages[${i}] (${st.name}): from its parts the bench runs it at ${c.bench.ia_mA.toFixed(2)} mA (${(100 * c.off).toFixed(0)} % from the stated ${st.stated.ia_mA} mA) and ${c.bench.plate_v.toFixed(1)} V at the plate (${(100 * c.offV).toFixed(0)} % from ${st.stated.plate_v} V), and it has no bench_note`);
    });
    return o;
  });
  DESIGNERS = designers;
  const data = { format: 2, tubes, designs, parts, modules, models, game, designers };
  checkGame(data);
  const text = '/* Generated by tools/build.js from the records in data/. Do not edit by hand.\n' +
               '   Content: CC BY-NC-SA 4.0 (LICENSE-CONTENT.md). */\n' +
               'window.SET_DATA = ' + JSON.stringify(data, null, 1) + ';\n';
  const out = path.join(ROOT, 'app/data.js');
  if (CHECK) {
    const old = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    if (old !== text) fail('app/data.js', 'is out of date: run node tools/build.js');
  } else if (!errors.length) {
    fs.writeFileSync(out, text);
  }
  return finish(tubes, designs, parts, modules);
}

/* The Workshop's release checks (GAME.md section 23): every module plays on the board or says it does not ("game": null);
   recipes name real params, plots, studs and brick fields, and each makes its own module and no other; every part's
   brick has a known type and values from a design slot that holds them, and its ratings point at its own facts; every
   design opens on the board with nothing missing and rebuilds, brick by brick, to the same record. */
function checkGame(data) {
  const W = require(path.join(ROOT, 'app/work.js')), C = require(path.join(ROOT, 'app/game/catalogue.js')), Bd = require(path.join(ROOT, 'app/game/board.js'));
  const comp = data.game.components, cw = 'data/game/components.json';
  if (!comp) { fail(cw, 'is missing'); return; }
  const byId = l => Object.fromEntries(l.map(x => [x.id, x]));
  const types = byId(comp.bricks || []), shelves = (comp.shelves || []).map(s => s.id);
  (comp.bricks || []).forEach(b => { if (!shelves.includes(b.shelf)) fail(cw, `brick type ${b.id}: shelf "${b.shelf}" is not a shelf`); });
  (comp.loads || []).forEach(l => { if (!['speaker', 'headphone', 'line'].includes(l.kind) || !num(l.ohms)) fail(cw, `load ${l.id} needs a kind (speaker, headphone or line) and ohms`); });
  (comp.sources || []).forEach(s => { if (!num(s.v_rms) || !num(s.r_ohm)) fail(cw, `source ${s.id} needs v_rms and r_ohm`); });
  const DERIVE = ['valve.filament.a', 'valve.filament.v', 'valve.heater.a', 'valve.heater.v', 'valves.heater.a', 'drawn.mA', 'from.v'];
  const DIALS = ['stage.ia_mA'], SHAPES = ['leaf', 'ladder', 'board'];
  data.modules.forEach(m => {
    const w = `data/modules/${m.id}.json`, g = m.game;
    if (g === null) return;
    if (!g || typeof g !== 'object') { fail(w, 'needs a game block (GAME.md section 7), or "game": null to stay off the board'); return; }
    if (!C.PLOTS[g.plot]) fail(w, `game.plot "${g.plot}" is not a plot (${Object.keys(C.PLOTS).join(', ')})`);
    if (!SHAPES.includes(g.shape)) fail(w, `game.shape must be one of ${SHAPES.join(', ')}`);
    const params = (m.params || []).map(p => p.id).concat(m.extra_params || []), refs = (m.bom || []).map(l => l.ref), studs = C.PLOTS[g.plot] || [];
    if (g.shape !== 'board') {
      if (!(g.slots || []).length) fail(w, 'game.slots is empty');
      (g.slots || []).forEach((s, i) => {
        const at = `game.slots[${i}] (${s.id})`, kinds = [].concat(s.brick);
        if (!refs.includes(s.id)) fail(w, `${at}: a slot's id is a bom ref (${refs.join(', ')})`);
        if (!studs.includes(s.stud)) fail(w, `${at}: stud "${s.stud}" is not on the ${g.plot} plot (${studs.join(', ')})`);
        kinds.forEach(t => { if (!types[t]) fail(w, `${at}: brick type "${t}" is not in components.json`); });
        Object.keys(s.params || {}).forEach(k => {
          if (!params.includes(k)) fail(w, `${at}: "${k}" is not a param of the module`);
          const f = s.params[k];
          if (!kinds.some(t => types[t] && ((types[t].fields || []).some(x => x.id === f) || (types[t].carries || []).includes(f)))) fail(w, `${at}: no ${kinds.join(' or ')} brick has a field "${f}"`);
        });
        if (s.repeat && !params.includes(s.count)) fail(w, `${at}: count "${s.count}" is not a param`);
        if (s.section != null && !g.sections) fail(w, `${at}: a section, but no game.sections param`);
      });
      if (g.sections && !params.includes(g.sections)) fail(w, `game.sections "${g.sections}" is not a param`);
    }
    Object.keys(g.derive || {}).forEach(k => {
      if (!params.includes(k)) fail(w, `game.derive: "${k}" is not a param`);
      if (!DERIVE.includes(g.derive[k])) fail(w, `game.derive.${k}: "${g.derive[k]}" is not worked out by the board or the bench (${DERIVE.join(', ')})`);
    });
    (g.dials || []).forEach(d => { if (!DIALS.includes(d.to)) fail(w, `game.dials ${d.id}: a dial sets ${DIALS.join(', ')}, not "${d.to}"`); });
    (g.spans || []).forEach(p => { if (!C.PLOTS[p] && !['load', 'source', 'stage'].includes(p)) fail(w, `game.spans: "${p}" is not a plot`); });
  });
  if (errors.length) return;
  const cat = C.build(data);
  data.modules.forEach(m => {
    const g = m.game; if (!g) return;
    const r = C.match(g.plot, C.bricksOf({ use: m.id, params: {} }, cat.reg, cat.parts), cat.reg);
    if (!r.exact || r.exact.module !== m.id) fail(`data/modules/${m.id}.json`, `its own bricks make ${r.exact ? r.exact.module : 'nothing'} on the ${g.plot} plot`);
    else if (r.ambiguous) fail(`data/modules/${m.id}.json`, `the same bricks make ${r.ambiguous.join(' and ')}: give one a different stud or brick`);
  });
  data.parts.forEach(p => {
    const b = p.brick, w = `data/parts/${p.id}.json`; if (!b) return;
    if (!types[b.type]) { fail(w, `brick.type "${b.type}" is not a brick type`); return; }
    const k = cat.byKey['part:' + p.id];
    if (!k || !k.sim) fail(w, `brick: ${k ? k.why : 'not built'}${b.from ? ` (from ${b.from.design} ${b.from.slot}${b.from.brick ? ' ' + b.from.brick : ''})` : ''}`);
    if (b.values && !(b.quotes || []).length) fail(w, 'brick.values need the sheet\'s own words in brick.quotes');
    const facts = (p.facts || []).map(f => Array.isArray(f) ? f[0] : f && f.label);
    (b.ratings || []).forEach((r, i) => {
      if (!num(r.value) || !r.unit) fail(w, `brick.ratings[${i}] needs a value and a unit`);
      if (!facts.includes(r.fact)) fail(w, `brick.ratings[${i}]: "${r.fact}" is not one of the part's facts`);
    });
  });
  const sorted = o => Array.isArray(o) ? o.map(sorted) : o && typeof o === 'object' ? Object.keys(o).sort().reduce((a, k) => (a[k] = sorted(o[k]), a), {}) : o;
  data.designs.forEach(d => {
    const w = `data/designs/${d.id}.json`;
    if (d.format !== 2) return;
    if (W.slots(d).some(s => s.slot && s.slot.use && cat.reg[s.slot.use] && cat.reg[s.slot.use].game === null)) return;
    let o; try { o = Bd.open(d, cat); } catch (e) { fail(w, 'does not open on the board: ' + e.message); return; }
    const plots = Bd.project(o, cat), same = JSON.stringify(sorted(o));
    plots.filter(p => p.draft).forEach(p => fail(w, `on the board, its ${p.key} makes no module`));
    Bd.report(o, cat).filter(x => x.level === 'block').forEach(x => fail(w, `on the board: ${x.text}`));
    plots.forEach(p => {
      if (!(p.module || p.lab != null) || ['stage', 'source', 'load'].includes(p.kind)) return;
      p.bricks.forEach((b, n) => {
        const r = Bd.change(o, cat, p.key, n, { v: b.v, part: b.part, rating: b.rating });
        if (r.error || JSON.stringify(sorted(r.rec)) !== same) fail(w, `the board does not rebuild its ${p.key} (${b.type} ${b.slot}) to the same record`);
      });
    });
  });
  checkMissions(data, cat, byId);
  checkSets(data, cat, byId);
  // the compact chassis of every design, found once here (app/game/physical.js, pressed()), so that a page has not to search for it
  { const Ph = require(path.join(ROOT, 'app/game/physical.js')), Bd = require(path.join(ROOT, 'app/game/board.js')); data.game.layouts = {}; data.designs.forEach(d => { const m = Ph.arrange(Bd.open(d, cat), cat); if (m.way) data.game.layouts[m.way[0]] = m.way[1]; else if (!m.inside) fail(`data/designs/${d.id}.json`, 'no compact chassis holds it'); }); }
  data.evidence = evidence(data, byId);
}
/* Sets (GAME.md section 4): each design rebuilt from its own bag on its empty board earns three stars against its own
   figures. A design the bench runs past a rating on its own operating point (an E13 gap) is said, not refused.
   The figures go into the data (game.pars): the Workshop sets every build beside the library's, and working all of them
   out on the page would cost each switch-on more with every design collected. */
function checkSets(data, cat, byId) {
  data.game.powers = cat.powers = require(path.join(ROOT, 'app/game/plan.js')).powers(Object.assign({}, cat, { powers: null }));   // what each output valve gives in the plan's first way (GAME.md section 28)
  const W = require(path.join(ROOT, 'app/work.js')), G = require(path.join(ROOT, 'app/game/goals.js')), env = { tubes: byId(data.tubes), modules: byId(data.modules), parts: byId(data.parts) };
  data.designs.forEach(d => {
    const w = `data/designs/${d.id}.json`;
    if (d.format !== 2 || W.slots(d).some(s => s.slot && s.slot.use && cat.reg[s.slot.use] && cat.reg[s.slot.use].game === null)) return;
    const par = G.parOf(d, env, cat);
    if (par) (data.game.pars = data.game.pars || {})[d.id] = JSON.parse(JSON.stringify(par, (k, v) => typeof v === 'number' ? Number(v.toPrecision(7)) : v));
    if (!par) return fail(w, 'as a set: the bench gives it no figures, so it has no par');
    if (par.fails) return console.log(`  set ${d.id}: the bench runs it past a rating on its own operating point, so its par fails (${par.fails})`);
    const ref = G.setReference(d, cat);
    if (ref.error) return fail(w, `as a set: its own bricks do not rebuild it on an empty board: ${ref.error}`);
    const f = G.figures(G.run(ref.rec, env, cat), ref.rec, cat), s = G.stars(G.setStars(par, d.type), f);
    if (s.n !== 3) fail(w, `as a set: rebuilt from its bag it earns ${s.n} of three stars against its own figures: ${s.rows.filter(r => !r.ok).map(r => r.words + ' (' + r.rules.filter(x => !x.ok).map(x => x.now).join(', ') + ')').join('; ')}`);
  });
}
/* How sure the figures are (the page #/evidence): what designers measured on their own amplifiers beside the bench, claim by claim,
   those the bench misses with the rest; how far the valve models are from their sheets; and the table tools/spice.js --evidence
   keeps of every design in ngspice. A claim counts as measured when its record says so; hum figures are all readings. bound: the
   designer gives a limit ("less than"), not a reading. */
function evidence(data, byId) {
  const Ds = require(path.join(ROOT, 'app/designs.js')), tubes = byId(data.tubes), KINDS = ['power_w', 'thd_pct', 'h2_pct', 'zout_ohm', 'lf_hz', 'gain_db', 'hum_mv'], claims = [], sheet = {}, med = a => { a = a.slice().sort((x, y) => x - y); return a[a.length >> 1]; };
  data.designs.forEach(d => Ds.checkClaims(d, tubes).forEach(c => {
    const t = c.claim.text || ''; if (!KINDS.includes(c.claim.kind) || c.bench == null || !(c.claim.kind === 'hum_mv' || /measur/i.test(t))) return;
    claims.push({ d: d.id, kind: c.claim.kind, said: c.claim.value, bench: Number(c.bench.toPrecision(3)), bound: /less than|<|or less/i.test(t) || undefined, text: t });
  }));
  data.tubes.forEach(t => ((t.fit && t.fit.summary) || []).forEach(q => { if (['current', 'power', 'h2'].includes(q.kind)) { const k = q.use + ' ' + q.kind; (sheet[k] = sheet[k] || []).push(q.meanAbs); } }));
  Object.keys(sheet).forEach(k => { sheet[k] = { valves: sheet[k].length, median: Number(med(sheet[k]).toPrecision(2)) }; });
  const f = path.join(ROOT, 'data/evidence/ngspice.json'); let spice = null; try { spice = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { fail('data/evidence/ngspice.json', 'missing or not JSON: run node tools/spice.js --evidence (it needs ngspice)'); return null; }
  const have = new Set(spice.rows.map(r => r[0])); data.designs.forEach(d => { if (!have.has(d.id)) fail('data/evidence/ngspice.json', `has no row for ${d.id}: run node tools/spice.js --evidence`); });
  return { claims, sheet, ngspice: spice };
}
/* The campaign (GAME.md sections 16 and 23): every mission names real loads, sources, bricks and figures; played with the
   engine of the day, its start earns no star and its reference earns all three. */
function checkMissions(data, cat, byId) {
  const mf = data.game.missions, mw = 'data/game/missions.json';
  if (!mf) return;
  const G = require(path.join(ROOT, 'app/game/goals.js')), env = { tubes: byId(data.tubes), modules: byId(data.modules), parts: byId(data.parts) }, seen = {};
  if (mf.format !== G.FORMAT) fail(mw, `format ${mf.format}: this build reads format ${G.FORMAT}`);
  (mf.missions || []).forEach((m, i) => {
    const at = `mission ${m.id || i + 1}`;
    if (!m.id || seen[m.id]) fail(mw, `${at}: needs an id of its own`);
    seen[m.id] = true;
    if (!m.name || !m.brief || !m.teaches) fail(mw, `${at}: needs a name, a brief and what it teaches`);
    if (!['speaker', 'headphone', 'line'].includes(m.kind)) fail(mw, `${at}: kind must be speaker, headphone or line`);
    if (!cat.loads[m.load]) fail(mw, `${at}: load "${m.load}" is not in components.json`);
    if (m.source && !cat.sources[m.source]) fail(mw, `${at}: source "${m.source}" is not in components.json`);
    if (m.level && (!num(m.level.value) || !['W', 'V'].includes(m.level.unit))) fail(mw, `${at}: level needs a value in W or V`);
    (m.bag || []).forEach((b, j) => { if (!cat.byKey[b.brick]) fail(mw, `${at}: bag[${j}] "${b.brick}" is not a brick in the catalogue`); });
    if ((m.stars || []).length !== 3) fail(mw, `${at}: needs three stars`);
    (m.stars || []).forEach((s, j) => G.rulesOf(s).forEach(r => {
      if (!G.FIGS.includes(r.fig)) fail(mw, `${at}: star ${j + 1}: "${r.fig}" is not a figure (${G.FIGS.join(', ')})`);
      if (!['<=', '>=', '='].includes(r.op) || !num(r.v)) fail(mw, `${at}: star ${j + 1}: a rule needs an op (<=, >= or =) and a number`);
    }));
    if (errors.length) return;
    const s0 = G.startOf(m, cat), s3 = G.referenceOf(m, cat);
    if (s0.error) return fail(mw, `${at}: its start does not build: ${s0.error}`);
    if (s3.error) return fail(mw, `${at}: its reference does not build: ${s3.error}`);
    const a = G.score(m, s0.rec, env, cat), b = G.score(m, s3.rec, env, cat);
    if (a.stars.n !== 0) fail(mw, `${at}: its start earns ${a.stars.n} star${a.stars.n > 1 ? 's' : ''} before anything is placed`);
    if (b.stars.n !== 3) {
      const miss = b.stars.rows.filter(r => !r.ok).map(r => r.words + ' (' + r.rules.filter(x => !x.ok).map(x => x.now).join(', ') + ')');
      fail(mw, `${at}: its reference earns ${b.stars.n} of three stars${b.run.blocked ? ': ' + b.run.blocked[0].text : b.run.error ? ': ' + b.run.error : ''}${miss.length ? '; missed: ' + miss.join('; ') : ''}`);
    }
  });
}

/* a designer we follow (data/designers): who, where and how we read them, stages from their posts, what waits, reports */
function checkDesigner(dz, tubeIds, partIds) {
  const w = dz.__file, str = v => typeof v === 'string' && v.trim().length > 0, url = v => v === null || (typeof v === 'string' && /^https?:\/\//.test(v));
  for (const k of ['name', 'summary', 'reading']) if (!str(dz[k])) fail(w, `missing ${k}`);
  if (!/^\d{4}-\d\d-\d\d$/.test(dz.read)) fail(w, 'read must be the day their pages were last read');
  if (!Array.isArray(dz.match) || dz.match.some(x => !str(x))) fail(w, 'match must be a list of the names their records go by');
  if (!Array.isArray(dz.where) || !dz.where.length || dz.where.some(x => !str(x.title) || !url(x.url))) fail(w, 'where: each place needs a title and a url (null when the address is not known)');
  const src = (dz.sources || []).map(x => x.id);
  (dz.sources || []).forEach((x, i) => { if (!str(x.id) || !str(x.title) || !url(x.url)) fail(w, `sources[${i}] needs id, title and url (or null)`); });
  (dz.stages || []).forEach((st, i) => {
    const at = `stages[${i}]`;
    if (!str(st.id) || !str(st.name) || !str(st.text)) fail(w, `${at} needs id, name and text`);
    if (!tubeIds[st.tube]) fail(w, `${at}: no valve "${st.tube}"`);
    // a directly heated valve may be biased by a resistor in its filament's return instead of a cathode resistor
    const fb = st.filament_bias;
    for (const k of ['rail_v', 'plate_r', 'grid_r', 'couple_uF', 'next_r'].concat(fb ? [] : ['cathode_r'])) if (!num(st[k]) || st[k] <= 0) fail(w, `${at}: ${k} must be a positive number`);
    if (fb) for (const k of ['r_ohm', 'filament_a', 'filament_v', 'raw_v']) if (!num(fb[k]) || fb[k] <= 0) fail(w, `${at}: filament_bias.${k} must be a positive number`);
    if (st.cathode_c_uF != null && !num(st.cathode_c_uF)) fail(w, `${at}: cathode_c_uF must be a number or left out`);
    const s = st.stated || {};
    for (const k of ['plate_v', 'ia_mA', 'cathode_v']) if (!num(s[k])) fail(w, `${at}: stated.${k} must be a number (the builder's own figure)`);
    if (!src.includes(st.source)) fail(w, `${at}: source "${st.source}" is not in sources`);
  });
  (dz.waiting || []).forEach((x, i) => {
    if (!str(x.what) || !str(x.why)) fail(w, `waiting[${i}] needs what and why`);
    if (x.url != null && !url(x.url)) fail(w, `waiting[${i}].url is not a link`);
    if (x.source != null && !src.includes(x.source)) fail(w, `waiting[${i}]: source "${x.source}" is not in sources`);
  });
  (dz.reports || []).forEach((r, i) => {
    if (!str(r.about) || !str(r.said) || !str(r.where)) fail(w, `reports[${i}] needs about, said and where`);
    if (!url(r.url == null ? null : r.url)) fail(w, `reports[${i}].url is not a link`);
    (r.tubes || []).forEach(t => { if (!tubeIds[t]) fail(w, `reports[${i}]: no valve "${t}"`); });
    (r.parts || []).forEach(p => { if (!partIds[p]) fail(w, `reports[${i}]: no part "${p}"`); });
  });
}

function finish(tubes, designs, parts, modules) {
  if (errors.length) {
    console.error(errors.map(e => '  ' + e).join('\n'));
    console.error(`${errors.length} problem${errors.length > 1 ? 's' : ''}.`);
    process.exit(1);
  }
  console.log(`${CHECK ? 'checked' : 'built'}: ${tubes.length} tubes, ${designs.length} designs, ${parts.length} parts, ${modules.length} modules, ${(DESIGNERS || []).length} designers`);
  modules.forEach(m => console.log(`  module ${m.id.padEnd(28)} ${m.verdict}${m.results.length ? ' (' + m.results.map(r => r.verdict).join(', ') + ')' : ''}`));
  tubes.forEach(t => {
    const s = t.fit.summary.filter(g => g.use === 'check' || g.kind === 'current');
    console.log(`  ${t.id.padEnd(5)} ${s.map(g => `${g.use}:${g.kind} ${g.meanAbs}${g.unit === 'dB' ? ' dB' : ' %'}`).join(', ')}`);
  });
}

// the main thread builds; a worker thread fits the valves it is given (fitAll)
if (isMainThread) main().catch(e => { console.error(e); process.exit(1); });
else parentPort.on('message', ({ i, t }) => parentPort.postMessage({ i, fitted: fitOne(t) }));
