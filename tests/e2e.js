#!/usr/bin/env node
/* Browser check: open every view from file://, hold each page to the layout law, exercise the bench, take screenshots.
     node tests/e2e.js [screenshot-dir]
   The law, page by page, at 1280 and 390 px wide: every block in the page column runs from the column's left
   edge to its right edge (to 0.6 px); nothing is wider than the screen (390 and 360 px); no console errors or
   warnings; no request leaves file://. With reduced motion asked for, the clock starts stopped.
   Every design draws a layout plan under 400 elements; Plinth 45's eight views switch in under 10 ms, and its plan
   and circuit light each other's parts.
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
const DATA = (() => { const s = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'app', 'data.js'), 'utf8'))(s); return s.SET_DATA; })();

const ROUTES = [['home', '#/'], ['library', '#/library'], ['library-power', '#/library?t=power'], ['bench', '#/bench'], ['bench-300b', '#/bench?d=bartola-300b-se'],
  ['tubes', '#/tubes'], ['parts', '#/parts'], ['modules', '#/modules'], ['not-found', '#/nowhere']]
  .concat(DATA.designs.map(d => ['design-' + d.id, '#/design/' + d.id]))
  .concat(DATA.tubes.map(t => ['tube-' + t.id, '#/tube/' + t.id]))
  .concat(DATA.parts.slice(0, 4).map(p => ['part-' + p.id, '#/part/' + p.id]))
  .concat((DATA.modules || []).map(m => ['module-' + m.id, '#/module/' + m.id]));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const problems = [];
  const results = [];

  function watch(page) {
    const errs = [];
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', e => errs.push('page error: ' + String(e)));
    page.on('request', r => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) errs.push('request off file://: ' + u); });
    return errs;
  }
  // the layout law, measured in the page
  const LAW = () => {
    const out = [], W = window.innerWidth;
    if (document.documentElement.scrollWidth > W + 0.5) out.push(`wider than the screen: ${document.documentElement.scrollWidth} > ${W}`);
    const col = document.querySelector('main').getBoundingClientRect();
    // grid columns are narrower by design: a 12-column grid passes when its children together reach both edges
    Array.from(document.querySelectorAll('main .g12')).forEach(g => {
      const rs = Array.from(g.children).filter(c => getComputedStyle(c).display !== 'none').map(c => c.getBoundingClientRect()).filter(r => r.width > 0);
      if (!rs.length) return;
      const l = Math.min.apply(null, rs.map(r => r.left)), rt = Math.max.apply(null, rs.map(r => r.right));
      if (Math.abs(l - col.left) > 0.6 || Math.abs(rt - col.right) > 0.6) out.push(`grid row spans ${l.toFixed(1)}–${rt.toFixed(1)}, column ${col.left.toFixed(1)}–${col.right.toFixed(1)}`);
    });
    const blocks = Array.from(document.querySelectorAll('.page > *, main > *, main > section:not(.g12) > *, main > .sec:not(.g12) > *'));
    for (const el of blocks) {
      const cs = getComputedStyle(el);
      if (el.tagName === 'NOSCRIPT' || cs.display === 'none' || cs.position === 'absolute') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (Math.abs(r.left - col.left) > 0.6 || Math.abs(r.right - col.right) > 0.6)
        out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className ? '.' + el.className.split(' ').join('.') : ''} spans ${r.left.toFixed(1)}–${r.right.toFixed(1)}, column ${col.left.toFixed(1)}–${col.right.toFixed(1)}`);
    }
    return out;
  };

  async function visit(page, errs, name, url, shot) {
    const n0 = errs.length;
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector('main h1'), null, { timeout: 15000 });
    const info = await page.evaluate(() => ({
      h1: document.querySelector('main h1').textContent,
      err: document.querySelector('main .err') ? document.querySelector('main .err').textContent : null,
      svgs: document.querySelectorAll('main svg').length,
      cells: document.querySelectorAll('#d-sch g.cell').length,
      curves: !!document.querySelector('#d-cv svg'),
      closed: !!document.querySelector('#m-closed svg'),
      open: !!document.querySelector('#m-open svg'),
      openWanted: !!document.querySelector('#m-open'),
      plots: document.querySelectorAll('#m-beh svg').length,
      plan: document.querySelectorAll('#d-plan svg *').length,
      planCap: document.getElementById('d-lcap') ? document.getElementById('d-lcap').textContent : ''
    }));
    const law = await page.evaluate(LAW);
    if (shot) await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true });
    if (errs.length > n0) problems.push(`${name}: ${errs.slice(n0).join(' | ')}`);
    if (info.err) problems.push(`${name}: page shows an error: ${info.err}`);
    if (law.length) problems.push(`${name} at ${page.viewportSize().width}px: ${law.join('; ')}`);
    if (/design-/.test(name) && (info.cells < 4 || !info.curves)) problems.push(`${name}: schematic or curves missing (${info.cells} cells)`);
    if (/design-/.test(name)) {
      // every design has a plan: its own part list's, or blocks that say they are footprints only
      const rec = DATA.designs.find(d => d.id === name.replace(/^(phone\d+-)?design-/, ''));
      if (!info.plan) problems.push(`${name}: no layout plan`);
      else if (info.plan >= 400) problems.push(`${name}: the plan draws ${info.plan} elements, budget 400`);
      if (rec && !rec.layout && !/^Footprints only, not a layout\./.test(info.planCap)) problems.push(`${name}: a block plan's caption does not say it is footprints only`);
    }
    if (/module-/.test(name) && (!info.closed || (info.openWanted && !info.open))) problems.push(`${name}: closed or open drawing missing`);
    results.push(Object.assign({ name }, info));
    return info;
  }

  // desktop pass over every route; ?still= freezes the clock so screenshots repeat
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = watch(page);
  for (const [name, hash] of ROUTES) await visit(page, errs, name, BASE + '?still=0.3' + hash, true);

  // phone widths: the law again on the pages with the most in them
  for (const w of [390, 360]) {
    const phone = await browser.newPage({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2 });
    const perrs = watch(phone);
    const list = [['home', '#/'], ['library', '#/library'], ['bench', '#/bench'], ['tube-45', '#/tube/45'], ['modules', '#/modules']]
      .concat(DATA.designs.map(d => ['design-' + d.id, '#/design/' + d.id]))
      // one module page per kind
      .concat(['input-volume', 'cathode-rc', 'bartola-gyrator', 'output-transformer', 'bartola-source-follower', 'rc-decouple', 'salas-sshv2', 'coleman-filament-regulator', 'bplus-supply', 'bias-supply', 'lm317-filament', 'dc-heater-regulated'].map(id => ['module-' + id, '#/module/' + id]));
    for (const [name, hash] of list) await visit(phone, perrs, `phone${w}-${name}`, BASE + '?still=0.3' + hash, w === 390);
    await phone.close();
  }

  // reduced motion: the clock starts stopped
  const calm = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await calm.goto(BASE + '#/design/plinth-45');
  await calm.waitForSelector('#d-sch svg');
  if (await calm.evaluate(() => Kit.clock.playing)) problems.push('reduced motion: the clock is running');
  await calm.close();

  // a schematic cell opens its module; a module page's slider moves its numbers
  const mod = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const merrs = watch(mod);
  await mod.goto(BASE + '#/design/plinth-45');
  await mod.waitForSelector('#d-sch g.cell[data-key="load0"]');
  await mod.click('#d-sch g.cell[data-key="load0"]');
  await mod.waitForFunction(() => location.hash === '#/module/interstage-transformer', null, { timeout: 5000 }).catch(() => problems.push('module: clicking the C3g load did not open the interstage module'));
  await mod.goto(BASE + '#/module/cathode-rc');
  await mod.waitForSelector('#m-stats .stat');
  const v0 = await mod.textContent('#m-stats .stat .v');
  await mod.locator('#mp-r_ohm').fill('900');
  await mod.waitForFunction(v => document.querySelector('#m-stats .stat .v').textContent !== v, v0, { timeout: 5000 }).catch(() => problems.push('module: moving the resistor did not change the bias'));
  await mod.selectOption('#m-use', '1');
  await mod.waitForFunction(() => /52\.5/.test(document.querySelector('#m-stats .stat .v').textContent), null, { timeout: 5000 }).catch(() => problems.push('module: choosing the 45 did not show its 52.5 V bias'));
  // a supply: choosing the rectifier changes B+, and the rectifier lights while it conducts
  await mod.goto(BASE + '#/module/bplus-supply');
  await mod.waitForSelector('#m-stats .stat');
  const b0 = await mod.textContent('#m-stats .stat .v');
  await mod.selectOption('#mp-rect', '2');
  await mod.waitForFunction(v => document.querySelector('#m-stats .stat .v').textContent !== v, b0, { timeout: 5000 }).catch(() => problems.push('module: choosing SiC diodes did not change B+'));
  const lit = await mod.evaluate(() => new Promise(res => { const t0 = performance.now(); (function f() { if (document.querySelector('#m-open .lit')) res(true); else if (performance.now() - t0 > 4500) res(false); else requestAnimationFrame(f); })(); }));
  if (!lit) problems.push('module: no rectifier lit while it conducts');
  // a design's supplies: the tree is drawn and the hum is shown
  await mod.goto(BASE + '#/design/plinth-45');
  await mod.waitForSelector('#d-sup svg');
  if (!(await mod.evaluate(() => Array.from(document.querySelectorAll('#d-stats .stat .l')).some(e => /hum/.test(e.textContent))))) problems.push('design: Plinth 45 shows no hum');
  // the layout plan: each level and overlay has its own caption, stays under 400 elements and switches in under
  // 10 ms (the median, from the change to the redrawn plan and its words)
  const choose = (n, v) => mod.evaluate(([n, v]) => {
    const r = document.querySelector(`input[name="${n}"][value="${v}"]`); r.checked = true;
    const t0 = performance.now(); r.dispatchEvent(new Event('change', { bubbles: true })); return performance.now() - t0;
  }, [n, v]);
  const switches = [], caps = new Set();
  for (const lv of ['inside', 'top']) for (const ov of ['signal', 'hv', 'heat', 'tight']) {
    switches.push(await choose('d-level', lv), await choose('d-ov', ov));
    const s = await mod.evaluate(() => ({ n: document.querySelectorAll('#d-plan svg *').length, cap: document.getElementById('d-lcap').textContent }));
    caps.add(s.cap);
    if (s.n >= 400) problems.push(`layout: ${lv} with ${ov} draws ${s.n} elements, budget 400`);
  }
  if (caps.size !== 8) problems.push(`layout: ${caps.size} different captions for the 8 views`);
  switches.sort((a, b) => a - b);
  const switchMs = switches[switches.length >> 1];
  if (switchMs > 10) problems.push(`layout: a switch takes ${switchMs.toFixed(1)} ms (median), budget 10`);
  // pointing at a cell of the circuit lights its parts on the plan; pointing at a part reads it out and lights its cell
  await choose('d-level', 'inside'); await choose('d-ov', 'signal');
  await mod.hover('#d-sch g.cell[data-key="load1"]');
  const litParts = await mod.evaluate(() => Array.from(document.querySelectorAll('#d-plan .part.hl')).map(g => g.getAttribute('data-id')));
  if (!litParts.includes('amp.optL') || !litParts.includes('amp.optR')) problems.push(`layout: the output transformer's cell lit ${litParts.join(', ') || 'nothing'}`);
  const readOut = () => mod.evaluate(() => ({ b: document.querySelector('#d-lread b').textContent, text: document.getElementById('d-lread').textContent, cells: Array.from(document.querySelectorAll('#d-sch g.cell.hl')).map(g => g.getAttribute('data-key')) }));
  // inside the plinth the interstage transformer sits under the output transformer on the plate: pointing there
  // gives the part the level is about, and the dashed one above is found where nothing covers it
  await mod.hover('#d-plan .part[data-id="amp.interstageL"]');
  const read1 = await readOut();
  if (!/interstage/i.test(read1.b) || !read1.cells.includes('load0')) problems.push(`layout: pointing at the left interstage transformer reads "${read1.b}" and lights ${read1.cells.join(', ') || 'no cell'}`);
  await mod.locator('#d-plan .part[data-id="amp.optL"]').scrollIntoViewIfNeeded();
  const bare = await mod.evaluate(() => {
    const b = document.querySelector('#d-plan .part[data-id="amp.optL"] .fp').getBoundingClientRect();
    for (let i = 1; i < 12; i++) for (let j = 1; j < 8; j++) {
      const x = b.left + b.width * i / 12, y = b.top + b.height * j / 8, e = document.elementFromPoint(x, y);
      if (e && e.closest('.part') && e.closest('.part').getAttribute('data-id') === 'amp.optL') return { x, y };
    }
    return null;
  });
  if (!bare) problems.push('layout: no point of the dashed output transformer can be pointed at');
  else {
    await mod.mouse.move(bare.x, bare.y);
    const read2 = await readOut();
    if (!/output transformer/i.test(read2.b) || !read2.cells.includes('load1')) problems.push(`layout: pointing at the left output transformer reads "${read2.b}" and lights ${read2.cells.join(', ') || 'no cell'}`);
    if (!/\d+ V/.test(read2.text)) problems.push('layout: the output transformer\'s read-out gives no voltage');
  }
  // the keyboard reaches a part, and the 3D model is one link away
  await mod.focus('#d-plan .part[data-id="psu.rect.glass"]');
  if (!/rectifier/i.test(await mod.textContent('#d-lread b'))) problems.push('layout: focusing the rectifier did not read it out');
  if (!(await mod.$('#layout a[href="plinth45-viewer.html"]'))) problems.push('layout: no link to the 3D model');
  await mod.screenshot({ path: path.join(OUT, 'layout-picked.png'), fullPage: true });
  await mod.close();

  // bench: edit, suggest, apply, reload
  const bench = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const berrs = watch(bench);
  await bench.goto(BASE + '#/bench?d=plinth-45');
  await bench.waitForSelector('#b-out .stats');
  const gain0 = await bench.textContent('#b-out .stat .v');
  await bench.locator('.edit[data-i="1"] input[data-k="va_v"]').fill('275');
  await bench.waitForFunction(g => document.querySelector('#b-out .stat .v') && document.querySelector('#b-out .stat .v').textContent !== g, gain0, { timeout: 5000 })
    .catch(() => problems.push('bench: results did not change after editing the plate voltage'));
  const hash1 = await bench.evaluate(() => location.hash);
  if (!/^#\/bench\?s=/.test(hash1)) problems.push('bench: the address does not carry the bench state');
  await bench.click('#b-rec');
  await bench.waitForSelector('#b-map button[data-use]', { timeout: 20000 }).catch(() => problems.push('bench: operating-point lists did not appear'));
  await bench.screenshot({ path: path.join(OUT, 'bench-recommend.png'), fullPage: true });
  const use = bench.locator('#b-map button[data-use]').first();
  if (await use.count()) { await use.click(); await bench.waitForFunction(h => location.hash !== h, hash1, { timeout: 5000 }).catch(() => {}); } else problems.push('bench: no operating point to apply');
  const opOf = async (pg) => ({ va: await pg.inputValue('.edit[data-i="1"] input[data-k="va_v"]'), ia: await pg.inputValue('.edit[data-i="1"] input[data-k="ia_mA"]') });
  const applied = await opOf(bench);
  const hash2 = await bench.evaluate(() => location.hash);
  if (hash2 === hash1) problems.push('bench: applying a suggestion did not change the address');
  const again = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await again.goto(BASE + hash2);
  await again.waitForSelector('#b-out .stats');
  const reloaded = await opOf(again);
  if (reloaded.va !== applied.va || reloaded.ia !== applied.ia) problems.push(`bench: reloaded link shows ${reloaded.va} V ${reloaded.ia} mA, expected ${applied.va} V ${applied.ia} mA`);
  // the driver: its map is drawn against plate swing, not power
  await bench.click('.edit[data-i="0"] button[data-act="sel"]');
  await bench.waitForSelector('.edit[data-i="0"] button[aria-pressed="true"]');
  await bench.click('#b-rec');
  await bench.waitForSelector('#b-map button[data-use]', { timeout: 20000 }).catch(() => problems.push('bench: driver operating-point lists did not appear'));
  const driverAxis = await bench.evaluate(() => { const s = document.querySelector('#b-map svg'); return s ? s.textContent : ''; });
  if (!/plate swing/.test(driverAxis)) problems.push('bench: the driver map is not drawn against plate swing');
  await bench.screenshot({ path: path.join(OUT, 'bench-driver.png'), fullPage: true });
  // a valve straight from its page
  await bench.goto(BASE + '#/bench?t=45');
  await bench.waitForSelector('#b-out .stats', { timeout: 5000 }).catch(() => problems.push('bench: starting from a valve failed'));
  if (berrs.length) problems.push('bench: ' + berrs.join(' | '));

  await browser.close();
  console.log(results.filter(r => !/^phone/.test(r.name)).map(r => `${r.name.padEnd(34)} ${String(r.svgs).padStart(2)} svg  ${r.h1}`).join('\n'));
  console.log(`\n${results.length} page visits (1280, 390 and 360 px). Bench: edited the 45 to 275 V, applied a suggestion (${applied.va} V, ${applied.ia} mA), reload kept it (${reloaded.va} V, ${reloaded.ia} mA)`);
  console.log(`Layout: 8 views of Plinth 45, a switch in ${switchMs.toFixed(2)} ms (median); a circuit cell lit ${litParts.length} parts; pointing at a part read out "${read1.b}"`);
  console.log(`screenshots: ${OUT}`);
  if (problems.length) { console.error('\nPROBLEMS:\n  ' + problems.join('\n  ')); process.exit(1); }
  console.log('layout law held on every page; no console errors or warnings; no request left file://');
})().catch(e => { console.error(e); process.exit(1); });
