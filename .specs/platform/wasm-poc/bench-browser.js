#!/usr/bin/env node
/* Proof of concept, browser arm: open poc.html from file:// (no server) in Chromium, in Chromium with its
   CPU slowed four times (a stand-in for a phone), and in WebKit (Safari's engine; every browser on an iPhone
   uses it). One browser at a time. Writes results-browser.json and a screenshot of each finished page.
     NODE_PATH=<global node_modules with playwright> node bench-browser.js [screenshot folder]
   Code licence: MIT. */
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium, webkit } = require('playwright');

const here = f => path.join(__dirname, f);
const shots = process.argv[2] || null;
const ALL = 'engine,tight,fast,wasm,wasmJsMath,wasmFast,wasmJsMathFast';
const RUNS = [
  { id: 'chromium', name: 'Chromium', engine: chromium, query: `arms=${ALL}&cases=p45-output,p45-driver,300b-output&rounds=3` },
  { id: 'chromium-4x', name: 'Chromium, CPU slowed 4 times', engine: chromium, throttle: 4,
    query: 'arms=engine,fast,wasm,wasmFast&cases=p45-output&rounds=3&micro=0' },
  { id: 'webkit', name: 'WebKit', engine: webkit, query: `arms=${ALL}&cases=p45-output,p45-driver,300b-output&rounds=3` }
];

(async () => {
  const out = { when: new Date().toISOString().slice(0, 16), runs: [] };
  for (const r of RUNS) {
    const browser = await r.engine.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const messages = [];
    page.on('console', m => messages.push(m.type() + ': ' + m.text()));
    page.on('pageerror', e => messages.push('pageerror: ' + e.message));
    if (r.throttle) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: r.throttle });
    }
    const t0 = Date.now();
    await page.goto('file://' + here('poc.html') + '?auto=1&' + r.query);
    await page.waitForFunction(() => window.POC_RESULT || window.POC_ERROR, null, { timeout: 20 * 60 * 1000, polling: 1000 });
    const res = await page.evaluate(() => window.POC_RESULT || { error: window.POC_ERROR });
    res.id = r.id; res.name = r.name; res.version = browser.version(); res.wallSeconds = (Date.now() - t0) / 1000; res.messages = messages;
    if (r.throttle) res.cpuThrottle = r.throttle;
    if (shots) await page.screenshot({ path: path.join(shots, 'poc-' + r.id + '.png'), fullPage: true });
    await browser.close();
    out.runs.push(res);
    console.log(`\n${r.name} ${res.version}: ${res.error ? 'FAILED ' + res.error : 'done in ' + res.wallSeconds.toFixed(0) + ' s'}; console messages: ${messages.length}`);
    if (res.error) continue;
    const f = (v, d) => (v == null || !isFinite(v) ? '–' : v.toFixed(d));
    console.log('median ms'.padEnd(14) + res.arms.map(a => a.padStart(15)).join(''));
    for (const c of res.cases) console.log(c.id.padEnd(14) + res.arms.map(a => f(c.ms[a], 1).padStart(15)).join(''));
    for (const c of res.cases) console.log('agree ' + c.id.padEnd(8) + res.arms.filter(a => a !== 'engine').map(a => (a + ' ' + (c.agree[a].same ? c.agree[a].worst.toExponential(1) : c.agree[a].why)).padStart(15)).join('  '));
    for (const o of res.ops) console.log(`  ${f(o.ms, 1).padStart(8)} ms  ${o.what}`);
    if (res.micro) console.log(`  one plate-current call: JS ${f(res.micro.jsNsPerCall, 1)} ns, WASM from JS ${f(res.micro.wasmNsPerCall, 1)} ns`);
    console.log(`  wasm ${res.size.wasmBytes} B, decoded and instantiated in ${f(res.size.loadMs, 1)} ms`);
  }
  fs.writeFileSync(here('results-browser.json'), JSON.stringify(out, null, 1) + '\n');
})().catch(e => { console.error(e); process.exit(1); });
