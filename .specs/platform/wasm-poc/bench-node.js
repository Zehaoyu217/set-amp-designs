#!/usr/bin/env node
/* Proof of concept, Node arm: run the shared workloads in Node (V8, the engine inside Chrome), plus the same
   Rust compiled natively, and write results-node.json.
     ./build.sh && node bench-node.js
   Code licence: MIT. */
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { performance } = require('perf_hooks');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const B = require(path.join(ROOT, 'app', 'bench.js'));
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const tight = require('./engine-tight.js').TightEngine;
const WasmEngine = require('./wasm-engine.js').WasmEngine;
const PocBench = require('./bench-core.js').PocBench;
const here = f => path.join(__dirname, f);

// the native build takes the sweeps as plain numbers: 18 per sweep
function nativeArgs(list) {
  const a = [];
  for (const c of list) {
    const p = c.t.model, lim = c.t.limits || {}, o = c.opts;
    a.push(p.law === 'power' ? 1 : 0, p.mu, p.ex || 1.5, p.kg1 || 1, p.kp || 1, p.kvb || 1, p.k || 0, p.n || 1.5,
      lim.va_v || 0, lim.pa_w || 0, lim.ia_mA || 0, lim.vg_max_neg || 0,
      o.R, o.rk_ac || 0, o.refPower != null ? o.refPower : NaN, o.steps || 18, o.derate || 0.85, o.minBias != null ? o.minBias : 1);
  }
  return a.map(String);
}

(async () => {
  const plain = new Uint8Array(fs.readFileSync(here('engine.wasm')));
  const jsm = new Uint8Array(fs.readFileSync(here('engine-jsmath.wasm')));
  const t0 = performance.now();
  const wasm = await WasmEngine.load(plain);
  const loadMs = performance.now() - t0;
  const wasmJs = await WasmEngine.load(jsm, WasmEngine.JSMATH);
  const env = {
    B, Ds, D, tight, wasm, wasmJs, now: () => performance.now(),
    tubes: Object.fromEntries(D.tubes.map(t => [t.id, t])),
    designs: Object.fromEntries(D.designs.map(d => [d.id, d]))
  };
  const caseIds = ['p45-output', 'p45-driver', '300b-output', 'combo'];
  const cfg = { arms: ['engine', 'tight', 'fast', 'wasm', 'wasmJsMath', 'wasmFast', 'wasmJsMathFast'], cases: caseIds, rounds: 5, comboRounds: 2, ops: true, fit: true, micro: true };
  const res = PocBench.run(env, cfg);

  // the same sweeps in Rust compiled for this machine (not possible in a browser), both algorithms
  for (const cs of PocBench.cases(env, caseIds)) {
    const row = res.cases.find(r => r.id === cs.id);
    const js = [].concat(...cs.list.map(c => B.recommend(c.t, c.t.model, c.opts).candidates));
    const sumP = js.reduce((s, c) => s + c.pMax, 0);
    for (const [arm, mode] of [['native', '0'], ['nativeFast', '1']]) {
      const out = execFileSync(here('native-bench'), [mode, cs.id === 'combo' ? '2' : '5'].concat(nativeArgs(cs.list))).toString().trim().split(' ');
      row.ms[arm] = +out[0];
      row.agree[arm] = { same: +out[1] === js.length, worst: Math.abs(+out[2] - sumP) / sumP, field: 'sum of pMax' };
    }
  }

  // the maths alone, natively
  const p45 = env.tubes['45'].model;
  const nat = execFileSync(here('native-bench'), ['2', '2000000', p45.mu, p45.ex, p45.kg1, p45.kp, p45.kvb].map(String)).toString().trim().split(' ');
  res.micro.math.forEach((m, i) => { m.native = +nat[i]; });

  const gz = f => zlib.gzipSync(fs.readFileSync(f), { level: 9 }).length;
  res.env = { runtime: 'node ' + process.version, cpu: os.cpus()[0].model, cores: os.cpus().length, load1: os.loadavg()[0], when: new Date().toISOString().slice(0, 16) };
  res.size = {
    wasmBytes: plain.length, wasmGzip: gz(here('engine.wasm')), wasmJsMathBytes: jsm.length,
    engineJsBytes: fs.statSync(path.join(ROOT, 'app', 'bench.js')).size, engineJsGzip: gz(path.join(ROOT, 'app', 'bench.js')),
    wasmInstantiateMs: loadMs
  };
  fs.writeFileSync(here('results-node.json'), JSON.stringify(res, null, 1) + '\n');

  const f = (v, d) => (v == null ? '–' : v.toFixed(d));
  const arms = cfg.arms.concat(['native', 'nativeFast']);
  console.log(`${res.env.runtime} on ${res.env.cpu} (${res.env.cores} cores), load ${f(res.env.load1, 2)}\n`);
  console.log('median ms per sweep set'.padEnd(16) + arms.map(a => a.padStart(12)).join('') + '   candidates');
  for (const c of res.cases) console.log(c.id.padEnd(16) + arms.map(a => f(c.ms[a], 1).padStart(12)).join('') + String(c.candidates).padStart(13));
  console.log('\nworst relative difference from the engine');
  for (const c of res.cases) console.log(c.id.padEnd(16) + arms.filter(a => a !== 'engine').map(a => { const g = c.agree[a]; return a + ' ' + (g.same ? g.worst.toExponential(1) : g.why); }).join('   '));
  console.log('\nother engine work (JavaScript, today)');
  for (const o of res.ops) console.log(`  ${f(o.ms, 1).padStart(8)} ms  ${o.what}`);
  const m = res.micro;
  console.log(`\none plate-current call: JavaScript ${f(m.jsNsPerCall, 1)} ns, WebAssembly called from JavaScript ${f(m.wasmNsPerCall, 1)} ns`);
  console.log('\nnanoseconds a call, inside each runtime'.padEnd(18) + ['js', 'wasm', 'wasmJsMath', 'native'].map(a => a.padStart(12)).join(''));
  for (const r of m.math) console.log(r.fn.padEnd(18) + ['js', 'wasm', 'wasmJsMath', 'native'].map(a => f(r[a], 2).padStart(12)).join(''));
  console.log(`size: wasm ${res.size.wasmBytes} B (${res.size.wasmGzip} B gzip); app/bench.js ${res.size.engineJsBytes} B (${res.size.engineJsGzip} B gzip); instantiate ${f(res.size.wasmInstantiateMs, 1)} ms`);
})().catch(e => { console.error(e); process.exit(1); });
