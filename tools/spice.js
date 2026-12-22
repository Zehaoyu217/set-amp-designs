#!/usr/bin/env node
/* SET amp designs: the bench beside ngspice (E11, SPEC D15). Each netlist is the one the bench's "Export a netlist"
   button writes; ngspice runs it, and its Fourier lines for V(out) are set beside the bench's figures.
   Needs ngspice on the PATH (brew install ngspice, apt install ngspice).
     node tools/spice.js                  every design, at a low level, at 80 % of its most before clipping, and at
                                          130 %, past the clip, where grid current flows (E16; THD set beside THD)
     node tools/spice.js plinth-45 ...    the designs named
     --evidence                           with every design: keep the table in data/evidence/, for the page #/evidence
     --jobs=n                             how many ngspice runs at once in these and --clip-fixture (default 6)
     node tools/spice.js --fixture        rewrite tests/fixtures/netlist/: Plinth 45 at 0.2 V rms, its netlist and what
                                          ngspice made of it, which tests/netlist.test.js holds the bench to
     node tools/spice.js --clip-fixture   rewrite tests/fixtures/netlist/past-clip.json: every design at 130 % of its
                                          clip, what ngspice made of it (E16), which the same tests hold the bench to
   The netlists stay in a new folder under the system's temporary folder, named at the end, to open in LTspice.
   A row marked "!" is outside the SPEC's round trip (gain within 0.1 dB; H2 within 1 dB, where H2 is above -100 dB).
   Past the clip the round trip is the level within 0.5 dB and THD within a quarter of itself. There the bench takes the
   steady state of a held tone, its coupling capacitors charged by grid current (blocking), so those runs last ten of
   the slowest coupling capacitor's time constants (0.3 s at least, 2 s at most) for ngspice to reach it too.
   No dependencies. Code licence: MIT (see LICENSE). */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
globalThis.window = globalThis;
require(path.join(ROOT, 'app/data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const B = require(path.join(ROOT, 'app/bench.js'));
const Ds = require(path.join(ROOT, 'app/designs.js'));
const Ms = require(path.join(ROOT, 'app/modules.js'));
const W = require(path.join(ROOT, 'app/work.js'));
const N = require(path.join(ROOT, 'app/netlist.js'));
Ds.setModules(by(D.modules));
Ms.setParts(by(D.parts));
const tubes = by(D.tubes), designs = by(D.designs), env = { tubes, modules: by(D.modules), parts: by(D.parts) };
const FX = path.join(ROOT, 'tests/fixtures/netlist');
const db = x => 20 * Math.log10(x);
const today = () => new Date().toISOString().slice(0, 10);

// ngspice's Fourier table for V(out): peak volts by harmonic, and its THD
function four(log) {
  const L = log.split('\n'), i = L.findIndex(l => /Fourier analysis for v\(out\)/i.test(l));
  if (i < 0) return null;
  const h = {}, thd = /THD:\s*([-+\d.eE]+)\s*%/.exec(L[i + 1] || '');
  for (let k = i + 2; k < i + 20; k++) {
    const t = (L[k] || '').trim().split(/\s+/);
    if (/^\d+$/.test(t[0]) && t.length >= 5) h[+t[0]] = +t[2];
  }
  return h[1] ? { h, thd_pct: thd ? +thd[1] : null } : null;
}
function run(file) {
  let log = '';
  try { log = execFileSync('ngspice', ['-b', file], { encoding: 'utf8', timeout: 600000, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) {
    if (e.code === 'ENOENT') { console.error('ngspice is not on the PATH: install it (brew install ngspice, apt install ngspice) and run again.'); process.exit(2); }
    log = (e.stdout || '') + (e.stderr || '');
  }
  return { log, f: four(log) };
}
// the same run without blocking, so several netlists can run at once (the comparison and the past-clip fixture)
// (now and then its first time step comes out too small: then the same netlist with 100 GΩ across each junction instead of 1 TΩ, which gives the same figures)
async function runAsync(file) {
  const a = await once(file); if (a.f || !/timestep too small/i.test(a.log)) return a;
  const again = file.replace(/\.cir$/, '-again.cir'); fs.writeFileSync(again, fs.readFileSync(file, 'utf8').replace(/^\.tran/m, '.options gmin=1e-11\n.tran')); return once(again);
}
function once(file) {
  return new Promise(resolve => execFile('ngspice', ['-b', file], { encoding: 'utf8', timeout: 600000, maxBuffer: 64 << 20 }, (e, out, err) => {
    if (e && e.code === 'ENOENT') { console.error('ngspice is not on the PATH: install it (brew install ngspice, apt install ngspice) and run again.'); process.exit(2); }
    const log = (out || '') + (err || '');
    resolve({ log, f: four(log) });
  }));
}
// run fn over items, at most n at a time, the results in the items' order
async function pool(items, n, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}
function version() {
  try { return (/ngspice-\S+/.exec(execFileSync('ngspice', ['-v'], { encoding: 'utf8' })) || ['ngspice'])[0]; } catch (e) { return 'ngspice'; }
}
// the netlist the bench page writes for a design at a level (V rms at the load)
function exportAt(id, vrms, opts) {
  const ev = W.evaluate(designs[id], env, { unit: 'V', value: vrms });
  return Object.assign(N.write(designs[id], ev, Object.assign({ tubes }, opts)), { ev });
}
// past the clip: a run long enough for the slowest coupling capacitor to settle (blocking), 0.3 s to 2 s
function settled(r) {
  // a parafeed capacitor rings with its transformer's primary: the slower of that ringing and the two time constants (E25)
  const para = B.lowElements(r.ev.chain).filter(e => e.kind === 'para' && e.L).map(e => { const rs = e.ra + (e.back ? 0 : e.gm * e.ra * e.rk) + e.rp, sum = e.L / e.Rl + rs * e.C; return Math.max(sum, 2 * e.L * e.C * (1 + rs / e.Rl) / sum); });
  const tau = Math.max(0, ...para, ...r.ev.chain.stages.map(s => s.couple && s.couple.c_uF > 0 && s.couple.rg > 0 ? s.couple.c_uF * 1e-6 * s.couple.rg : 0));
  const stop = Math.min(2, Math.max(0.3, Math.ceil(100 * tau) / 10));
  return r.text.replace(/^\.tran .*$/m, `.tran 1e-6 ${stop} ${+(stop - 0.003).toFixed(3)} 1e-6`);
}

const args = process.argv.slice(2);
if (args.includes('--fixture')) {
  const level = 0.2, opts = { date: today(), variant: 'A' };
  const r = exportAt('plinth-45', level, opts);
  fs.mkdirSync(FX, { recursive: true });
  const cir = path.join(FX, 'plinth-45.cir');
  fs.writeFileSync(cir, r.text);
  const { log, f } = run(cir);
  if (!f) { console.error('ngspice printed no Fourier table for V(out):\n' + log.slice(-3000)); process.exit(1); }
  const fx = {
    design: 'plinth-45', level_v_rms: level, opts, netlist: 'plinth-45.cir', simulator: version(),
    run: { fundamental_v_pk: f.h[1], h2_v_pk: f.h[2], h3_v_pk: f.h[3], thd_pct: f.thd_pct },
    bench: r.bench
  };
  fs.writeFileSync(path.join(FX, 'plinth-45.json'), JSON.stringify(fx, null, 2) + '\n');
  console.log(`Plinth 45 at ${level} V rms, ${fx.simulator}: level ${(db(f.h[1] / r.bench.voutPk)).toFixed(4)} dB from the bench, ` +
    `H2 ${(db(f.h[2] / f.h[1]) - db(r.bench.h2)).toFixed(3)} dB, H3 ${(db(f.h[3] / f.h[1]) - db(r.bench.h3)).toFixed(3)} dB. Written to tests/fixtures/netlist/.`);
  process.exit(0);
}

if (args.includes('--clip-fixture')) (async () => {
  const sim = version(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'set-amp-clip-'));
  // the netlists are written first, then run several at once (--jobs n, default 6); the rows keep the designs' order
  const jobs = Math.max(1, +((args.find(a => a.startsWith('--jobs=')) || '').split('=')[1]) || 6);
  const work = Object.keys(designs).map(id => {
    const top = W.evaluate(designs[id], env, { unit: 'V', value: 0.1 }).res.maxOut.vrms, level = +(1.3 * top).toPrecision(6);
    const r = exportAt(id, level, { date: today() }), text = settled(r), file = path.join(dir, id + '-130pc.cir');
    fs.writeFileSync(file, text);
    return { id, level, r, text, file };
  });
  const rows = await pool(work, jobs, async ({ id, level, r, text, file }) => {
    const { log, f } = await runAsync(file);
    if (!f) { console.error(id + ': ngspice printed no Fourier table for V(out):\n' + log.slice(-2000)); process.exit(1); }
    console.log(id.padEnd(28) + 'level ' + db(f.h[1] / r.bench.voutPk).toFixed(4) + ' dB, THD bench ' + (100 * r.bench.thd).toFixed(3) + ' %, ngspice ' + f.thd_pct.toFixed(3) + ' %');
    return { design: id, level_v_rms: level, run_s: +/^\.tran \S+ (\S+)/m.exec(text)[1],
      ngspice: { fundamental_v_pk: f.h[1], thd_pct: f.thd_pct }, bench: { voutPk: r.bench.voutPk, thd_pct: 100 * r.bench.thd } };
  });
  fs.mkdirSync(FX, { recursive: true });
  fs.writeFileSync(path.join(FX, 'past-clip.json'), JSON.stringify({ simulator: sim, date: today(),
    note: 'Every design at 130 % of its clip, driven at the clip\'s drive scaled by the level asked over the clip\'s own (E16); each run long enough for its coupling capacitors to settle.',
    rows }, null, 2) + '\n');
  console.log('Written to tests/fixtures/netlist/past-clip.json. The netlists: ' + dir);
  process.exit(0);
})(); else (async () => {
  // every netlist is written first, then run several at once (--jobs n, default 6); the rows keep the designs' order
  const jobs = Math.max(1, +((args.find(a => a.startsWith('--jobs=')) || '').split('=')[1]) || 6);
  const ids = args.filter(a => !a.startsWith('--'));
  const list = ids.length ? ids : Object.keys(designs);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'set-amp-spice-'));
  const pad = (s, n) => String(s).padStart(n);
  const work = [];
  let failed = 0;
  for (const id of list) {
    if (!designs[id]) { work.push({ id, missing: true }); continue; }
    const top = W.evaluate(designs[id], env, { unit: 'V', value: 0.1 }).res.maxOut.vrms;
    for (const [tag, v] of [['low', Math.min(0.2, 0.1 * top)], ['80%', 0.8 * top], ['130%', 1.3 * top]]) {
      const r = exportAt(id, v, { date: today() });
      const file = path.join(dir, r.file.replace(/\.cir$/, '-' + (tag === 'low' ? tag : tag.replace('%', 'pc')) + '.cir'));
      fs.writeFileSync(file, tag === '130%' ? settled(r) : r.text);
      work.push({ id, tag, r, file });
    }
  }
  const kept = [], lines = await pool(work, jobs, async ({ id, tag, r, file, missing }) => {
    if (missing) { failed++; return id.padEnd(28) + 'no such design'; }
    const { log, f } = await runAsync(file);
    if (!f) {
      const errs = (log.match(/^.*(error|singular|timestep too small).*$/gim) || []).slice(0, 2);
      failed++; return id.padEnd(28) + tag.padEnd(6) + 'ngspice printed no Fourier table' + (errs.length ? ': ' + errs.join(' | ') : '');
    }
    const lv = db(f.h[1] / r.bench.voutPk), h2b = db(r.bench.h2);
    const d2 = f.h[2] > 0 ? db(f.h[2] / f.h[1]) - h2b : NaN, d3 = f.h[3] > 0 ? db(f.h[3] / f.h[1]) - db(r.bench.h3) : NaN;
    const past = tag === '130%', thdB = 100 * r.bench.thd, thdS = f.thd_pct; kept.push([id, tag, +thdB.toPrecision(4), +(+thdS).toPrecision(4), +lv.toFixed(4)]);
    const out = past ? Math.abs(lv) > 0.5 || !(Math.abs(thdS - thdB) <= 0.25 * thdB) : Math.abs(lv) > 0.1 || (h2b > -100 && !(Math.abs(d2) <= 1));
    return id.padEnd(28) + tag.padEnd(6) + pad(r.bench.voutPk.toPrecision(4), 10) + pad(lv.toFixed(4), 10) + pad(h2b.toFixed(1), 13) +
      pad(d2.toFixed(3), 12) + pad(d3.toFixed(2), 12) + pad(thdB.toFixed(3), 13) + pad(thdS != null ? thdS.toFixed(3) : '-', 15) + (out ? '  !' : '');
  });
  console.log('design'.padEnd(28) + 'level'.padEnd(6) + pad('out V pk', 10) + pad('level dB', 10) + pad('H2 bench dB', 13) + pad('H2 diff dB', 12) + pad('H3 diff dB', 12) + pad('THD bench %', 13) + pad('THD ngspice %', 15) + '  (diff: ngspice less the bench)');
  lines.forEach(l => console.log(l));
  if (args.includes('--evidence')) {
    const order = Object.keys(designs); kept.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]) || ['low', '80%', '130%'].indexOf(a[1]) - ['low', '80%', '130%'].indexOf(b[1]));
    fs.mkdirSync(path.join(ROOT, 'data/evidence'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'data/evidence/ngspice.json'), JSON.stringify({ simulator: version(), date: today(), columns: ['design', 'level', 'THD, bench, %', 'THD, ngspice, %', 'output level, ngspice less the bench, dB'], rows: kept }).replace(/\],\[/g, '],\n[') + '\n');
    console.log('\nWritten to data/evidence/ngspice.json.');
  }
  console.log('\nThe netlists: ' + dir);
  process.exit(failed ? 1 : 0);
})();
