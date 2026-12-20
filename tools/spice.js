#!/usr/bin/env node
/* SET amp designs: the bench beside ngspice (E11, SPEC D15). Each netlist is the one the bench's "Export a netlist"
   button writes; ngspice runs it, and its Fourier lines for V(out) are set beside the bench's figures.
   Needs ngspice on the PATH (brew install ngspice, apt install ngspice).
     node tools/spice.js                  every design, at a low level and at 80 % of its most before clipping
     node tools/spice.js plinth-45 ...    the designs named
     node tools/spice.js --fixture        rewrite tests/fixtures/netlist/: Plinth 45 at 0.2 V rms, its netlist and what
                                          ngspice made of it, which tests/netlist.test.js holds the bench to
   The netlists stay in a new folder under the system's temporary folder, named at the end, to open in LTspice.
   A row marked "!" is outside the SPEC's round trip (gain within 0.1 dB; H2 within 1 dB, where H2 is above -100 dB).
   No dependencies. Code licence: MIT (see LICENSE). */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
globalThis.window = globalThis;
require(path.join(ROOT, 'app/data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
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
function version() {
  try { return (/ngspice-\S+/.exec(execFileSync('ngspice', ['-v'], { encoding: 'utf8' })) || ['ngspice'])[0]; } catch (e) { return 'ngspice'; }
}
// the netlist the bench page writes for a design at a level (V rms at the load)
function exportAt(id, vrms, opts) {
  const ev = W.evaluate(designs[id], env, { unit: 'V', value: vrms });
  return N.write(designs[id], ev, Object.assign({ tubes }, opts));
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

const ids = args.filter(a => !a.startsWith('--'));
const list = ids.length ? ids : Object.keys(designs);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'set-amp-spice-'));
const pad = (s, n) => String(s).padStart(n);
console.log('design'.padEnd(28) + 'level'.padEnd(6) + pad('out V pk', 10) + pad('level dB', 10) + pad('H2 bench dB', 13) + pad('H2 diff dB', 12) + pad('H3 diff dB', 12) + '  (diff: ngspice less the bench)');
let failed = 0;
for (const id of list) {
  if (!designs[id]) { console.log(id.padEnd(28) + 'no such design'); failed++; continue; }
  const top = W.evaluate(designs[id], env, { unit: 'V', value: 0.1 }).res.maxOut.vrms;
  for (const [tag, v] of [['low', Math.min(0.2, 0.1 * top)], ['80%', 0.8 * top]]) {
    const r = exportAt(id, v, { date: today() });
    const file = path.join(dir, r.file.replace(/\.cir$/, '-' + (tag === '80%' ? '80pc' : tag) + '.cir'));
    fs.writeFileSync(file, r.text);
    const { log, f } = run(file);
    if (!f) {
      const errs = (log.match(/^.*(error|singular|timestep too small).*$/gim) || []).slice(0, 2);
      console.log(id.padEnd(28) + tag.padEnd(6) + 'ngspice printed no Fourier table' + (errs.length ? ': ' + errs.join(' | ') : '')); failed++; continue;
    }
    const lv = db(f.h[1] / r.bench.voutPk), h2b = db(r.bench.h2);
    const d2 = f.h[2] > 0 ? db(f.h[2] / f.h[1]) - h2b : NaN, d3 = f.h[3] > 0 ? db(f.h[3] / f.h[1]) - db(r.bench.h3) : NaN;
    const out = Math.abs(lv) > 0.1 || (h2b > -100 && !(Math.abs(d2) <= 1));
    console.log(id.padEnd(28) + tag.padEnd(6) + pad(r.bench.voutPk.toPrecision(4), 10) + pad(lv.toFixed(4), 10) + pad(h2b.toFixed(1), 13) +
      pad(d2.toFixed(3), 12) + pad(d3.toFixed(2), 12) + (out ? '  !' : ''));
  }
}
console.log('\nThe netlists: ' + dir);
process.exit(failed ? 1 : 0);
