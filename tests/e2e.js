#!/usr/bin/env node
/* Browser check: open every view from file://, fail on console errors, exercise the bench, take screenshots.
     node tests/e2e.js [screenshot-dir]
   Uses Playwright from a global install (npm i -g playwright); the repository itself has no dependencies.
   Code licence: MIT. */
'use strict';
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

function loadPlaywright() {
  try { return require('playwright'); } catch (e) {
    const root = execSync('npm root -g').toString().trim();
    return require(path.join(root, 'playwright'));
  }
}

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'tests', 'screenshots'));
const BASE = 'file://' + path.join(ROOT, 'index.html');

const ROUTES = [
  ['home', '#/'], ['library', '#/library'], ['library-power', '#/library?t=power'],
  ['design-plinth-45', '#/design/plinth-45'], ['design-26', '#/design/bartola-26-gen3'], ['design-300b', '#/design/bartola-300b-se'],
  ['bench', '#/bench'], ['bench-300b', '#/bench?d=bartola-300b-se'], ['bench-26', '#/bench?d=bartola-26-gen3'],
  ['tubes', '#/tubes'], ['tube-300b', '#/tube/300b'], ['tube-45', '#/tube/45'], ['tube-d3a', '#/tube/d3a'], ['tube-26', '#/tube/26'], ['tube-c3g', '#/tube/c3g'],
  ['parts', '#/parts'], ['part-ll2765', '#/part/lundahl-ll2765'], ['part-coleman', '#/part/coleman-filament-regulator'],
  ['not-found', '#/nowhere']
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const problems = [];
  const results = [];

  async function visit(page, name, url, shot) {
    const errs = [];
    const onConsole = m => { if (m.type() === 'error') errs.push(m.text()); };
    const onError = e => errs.push(String(e));
    page.on('console', onConsole); page.on('pageerror', onError);
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector('main h1'), null, { timeout: 15000 });
    const info = await page.evaluate(() => ({
      h1: document.querySelector('main h1').textContent,
      err: document.querySelector('main .err') ? document.querySelector('main .err').textContent : null,
      svgs: document.querySelectorAll('main svg').length,
      title: document.title
    }));
    if (shot) await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true });
    page.off('console', onConsole); page.off('pageerror', onError);
    if (errs.length) problems.push(`${name}: console errors: ${errs.join(' | ')}`);
    if (info.err) problems.push(`${name}: page shows an error: ${info.err}`);
    results.push(Object.assign({ name }, info));
    return info;
  }

  // desktop pass over every route
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  for (const [name, hash] of ROUTES) await visit(page, name, BASE + hash, true);
  await visit(page, 'plinth45-page', 'file://' + path.join(ROOT, 'plinth45.html'), true).catch(e => problems.push('plinth45.html: ' + e.message));

  // bench: edit, recommend, apply, reload
  const bench = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const berrs = [];
  bench.on('console', m => { if (m.type() === 'error') berrs.push(m.text()); });
  bench.on('pageerror', e => berrs.push(String(e)));
  await bench.goto(BASE + '#/bench?d=plinth-45');
  await bench.waitForSelector('#b-out .stats');
  const gain0 = await bench.textContent('#b-out .stat .v');
  const vaInput = bench.locator('.stagecard[data-i="1"] input[data-k="va_v"]');
  await vaInput.fill('275');
  await bench.waitForFunction(g => document.querySelector('#b-out .stat .v') && document.querySelector('#b-out .stat .v').textContent !== g, gain0, { timeout: 5000 })
    .catch(() => problems.push('bench: results did not change after editing the plate voltage'));
  const hash1 = await bench.evaluate(() => location.hash);
  if (!/^#\/bench\?s=/.test(hash1)) problems.push('bench: the address does not carry the bench state');
  await bench.click('#b-rec');
  await bench.waitForSelector('#b-recout svg', { timeout: 20000 }).catch(() => problems.push('bench: operating-point map did not appear'));
  await bench.screenshot({ path: path.join(OUT, 'bench-recommend.png'), fullPage: true });
  const use = bench.locator('#b-recout button[data-use]').first();
  if (await use.count()) {
    await use.click();
    await bench.waitForTimeout(300);
  } else problems.push('bench: no operating point to apply');
  const opOf = async (pg) => ({
    va: await pg.inputValue('.stagecard[data-i="1"] input[data-k="va_v"]'),
    ia: await pg.inputValue('.stagecard[data-i="1"] input[data-k="ia_mA"]')
  });
  const applied = await opOf(bench);
  const hash2 = await bench.evaluate(() => location.hash);
  if (hash2 === hash1) problems.push('bench: applying a suggestion did not change the address');
  const again = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await again.goto(BASE + hash2);
  await again.waitForSelector('#b-out .stats');
  const reloaded = await opOf(again);
  if (reloaded.va !== applied.va || reloaded.ia !== applied.ia) problems.push(`bench: reloaded link shows ${reloaded.va} V ${reloaded.ia} mA, expected ${applied.va} V ${applied.ia} mA`);
  // the driver stage: its map is drawn against plate swing, not power
  await bench.click('.stagecard[data-i="0"] button[data-act="sel"]');
  await bench.waitForSelector('#b-rec');
  await bench.click('#b-rec');
  await bench.waitForSelector('#b-recout svg', { timeout: 20000 }).catch(() => problems.push('bench: driver operating-point map did not appear'));
  const driverAxis = await bench.evaluate(() => { const s = document.querySelector('#b-recout svg'); return s ? s.textContent : ''; });
  if (!/plate swing/.test(driverAxis)) problems.push('bench: the driver map is not drawn against plate swing');
  await bench.screenshot({ path: path.join(OUT, 'bench-driver.png'), fullPage: true });
  if (berrs.length) problems.push('bench: console errors: ' + berrs.join(' | '));

  // phone width
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  for (const [name, hash] of [['phone-home', '#/'], ['phone-design-300b', '#/design/bartola-300b-se'], ['phone-bench', '#/bench']]) {
    await visit(phone, name, BASE + hash, true);
    const wide = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (wide) problems.push(`${name}: page is wider than the phone screen`);
  }

  await browser.close();
  console.log(results.map(r => `${r.name.padEnd(20)} ${String(r.svgs).padStart(2)} svg  ${r.h1}`).join('\n'));
  console.log(`\nbench: edited 45 plate to 275 V, applied a suggestion (${applied.va} V, ${applied.ia} mA), reload kept it (${reloaded.va} V, ${reloaded.ia} mA)`);
  console.log(`screenshots: ${OUT}`);
  if (problems.length) { console.error('\nPROBLEMS:\n  ' + problems.join('\n  ')); process.exit(1); }
  console.log('no console errors, no page errors');
})().catch(e => { console.error(e); process.exit(1); });
