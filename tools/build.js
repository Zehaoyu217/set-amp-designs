#!/usr/bin/env node
/* SET amp designs: build app/data.js from the records in data/.
     node tools/build.js           validate, fit every tube, write app/data.js
     node tools/build.js --check   the same, but write nothing: fail if app/data.js is stale, a record is
                                   invalid, or a design's claim disagrees with the bench without a bench_note
   No dependencies. Code licence: MIT (see LICENSE). */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const Bench = require(path.join(ROOT, 'app/bench.js'));
const Designs = require(path.join(ROOT, 'app/designs.js'));
const Modules = require(path.join(ROOT, 'app/modules.js'));
const Layout = require(path.join(ROOT, 'app/layout.js'));

const CHECK = process.argv.includes('--check');
const errors = [];
function fail(where, msg) { errors.push(`${where}: ${msg}`); }

function readDir(dir) {
  const full = path.join(ROOT, 'data', dir);
  return fs.readdirSync(full).filter(f => f.endsWith('.json')).sort().map(f => {
    const file = `data/${dir}/${f}`;
    let rec;
    try { rec = JSON.parse(fs.readFileSync(path.join(full, f), 'utf8')); }
    catch (e) { fail(file, 'not valid JSON: ' + e.message); return null; }
    if (rec.id !== f.replace(/\.json$/, '')) fail(file, `id "${rec.id}" does not match the file name`);
    rec.__file = file;
    return rec;
  }).filter(Boolean);
}

const num = v => typeof v === 'number' && isFinite(v);
const STATUS = ['checked', 'to_check'];
const LOADS = ['transformer', 'resistor', 'ccs', 'mu-follower', 'choke'];
const CATHODES = ['bypassed', 'unbypassed', 'fixed', 'diodes', 'filament-bias', 'led'];
const CLAIMS = Object.keys(Designs.UNITS);

// ------------------------------------------------------------------ validation
function checkTube(t) {
  const w = t.__file;
  for (const k of ['name', 'kind', 'summary']) if (!t[k]) fail(w, `missing ${k}`);
  if (!t.limits || !num(t.limits.va_v) || !num(t.limits.pa_w)) fail(w, 'limits.va_v and limits.pa_w must be numbers');
  if (!STATUS.includes(t.status)) fail(w, `status must be one of ${STATUS}`);
  if (!Array.isArray(t.sources) || !t.sources.length || t.sources.some(s => !s.url)) fail(w, 'needs sources with urls');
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
  if (!STATUS.includes(d.status)) fail(w, `status must be one of ${STATUS}`);
  if (!d.source || !d.source.url) fail(w, 'needs source.url');
  if (!d.terms || !d.terms.text) fail(w, 'needs terms.text (the author\'s terms, or ours)');
  if (!d.max_voltage || !num(d.max_voltage.v)) fail(w, 'needs max_voltage.v');
  if (!d.load || !num(d.load.ohms)) fail(w, 'needs load.ohms');
  if (!Array.isArray(d.stages) || !d.stages.length) { fail(w, 'needs stages'); return; }
  d.stages.forEach((s, i) => {
    const at = `${w} stages[${i}]`;
    if (s.kind === 'follower') { if (!num(s.rin_ohm)) fail(at, 'follower needs rin_ohm'); return; }
    if (!tubes[s.tube]) fail(at, `unknown tube "${s.tube}"`);
    if (!num(s.va_v) || !num(s.ia_mA)) fail(at, 'needs va_v and ia_mA');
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

function fitAll(tubes) {
  return tubes.map(t => {
    const f = Bench.fitTube(t, { rounds: 3, iters: 1500, samples: 32 });
    const rows = f.rows.map(r => {
      const at = {};
      for (const k of ['va', 'vg', 'vg2', 'ia_mA', 'vb', 'rl', 'rg2', 'rk', 'rg_next', 'at_p_w', 'at_h2_pct', 'at_thd_pct', 'drive', 'derived']) if (r.at[k] != null) at[k] = r.at[k];
      return { kind: r.kind, use: r.use, at, sheet: r.sheet, model: sig(r.model, 4), unit: r.unit, err: sig(r.err, 4) };
    });
    const out = Object.assign({}, t);
    delete out.__file;
    out.model = f.params;
    out.fit = { cost: sig(f.cost, 4), summary: summarise(rows), rows };
    return out;
  });
}

// ------------------------------------------------------------------ main
function main() {
  const tubesL = readDir('tubes'), designsL = readDir('designs'), partsL = readDir('parts'), modulesL = readDir('modules');
  const byId = l => Object.fromEntries(l.map(x => [x.id, x]));
  const tubeIds = byId(tubesL), partIds = byId(partsL), moduleIds = byId(modulesL), designIds = byId(designsL);
  tubesL.forEach(checkTube);
  partsL.forEach(p => checkPart(p, byId(modulesL)));
  Modules.setParts(partIds);
  modulesL.forEach(m => Modules.validate(m, { parts: partIds, tubes: tubeIds, designs: designIds }).forEach(e => errors.push(`${m.__file}: ${e.replace(/^[^:]*: /, '')}`)));
  Designs.setModules(moduleIds);
  designsL.forEach(d => checkDesign(d, tubeIds, partIds, moduleIds));
  if (errors.length) return finish();

  const tubes = fitAll(tubesL);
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
    Designs.checkClaims(o, tubeMap).forEach((c, i) => {
      if (c.verdict === 'differs' && !c.claim.bench_note) {
        fail(d.__file, `claims[${i}] (${c.claim.kind} ${c.claim.value}) differs from the bench (${Designs.fmt(c.bench)}) and has no bench_note`);
      }
    });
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

  const data = { format: 2, tubes, designs, parts, modules, models };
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

function finish(tubes, designs, parts, modules) {
  if (errors.length) {
    console.error(errors.map(e => '  ' + e).join('\n'));
    console.error(`${errors.length} problem${errors.length > 1 ? 's' : ''}.`);
    process.exit(1);
  }
  console.log(`${CHECK ? 'checked' : 'built'}: ${tubes.length} tubes, ${designs.length} designs, ${parts.length} parts, ${modules.length} modules`);
  modules.forEach(m => console.log(`  module ${m.id.padEnd(28)} ${m.verdict}${m.results.length ? ' (' + m.results.map(r => r.verdict).join(', ') + ')' : ''}`));
  tubes.forEach(t => {
    const s = t.fit.summary.filter(g => g.use === 'check' || g.kind === 'current');
    console.log(`  ${t.id.padEnd(5)} ${s.map(g => `${g.use}:${g.kind} ${g.meanAbs}${g.unit === 'dB' ? ' dB' : ' %'}`).join(', ')}`);
  });
}

main();
