#!/usr/bin/env node
/* Browser check: open every view from file://, hold each page to the layout law, exercise the bench, take screenshots.
     node tests/e2e.js [screenshot-dir]
   The law, page by page, at 1280 and 390 px wide: every block in the page column runs from the column's left
   edge to its right edge (to 0.6 px); nothing is wider than the screen (390 and 360 px); no console errors or
   warnings; no request leaves file://. With reduced motion asked for, the clock starts stopped.
   Every design draws a layout plan under 400 elements; Plinth 45's eight views switch in under 10 ms, and its plan
   and circuit light each other's parts.
   The bench: edits through its panel; three variants in one link that reopens the same at 1280 and 390 px; the
   operating-point map with the CPU slowed four times and no task over 50 ms; a mark shows its point on the curves and
   a click adopts it; a swap; export and import give the same figures; the parts list as CSV; a blank chain in at most
   six choices; the module and line starts.
   The Workshop (tests/e2e-workshop.js, which also runs alone): a 45 amp built from the tray by taps at 390 px and by
   keys at 1280 px, a valve dragged into its socket, a library design switched on.
   Uses Playwright from a global install (npm i -g playwright); the repository itself has no dependencies.
   Code licence: MIT. */
'use strict';
const path = require('path');
const fs = require('fs');
const { ROOT, BASE, loadPlaywright, watch, LAW, flatBench } = require('./browser.js');
const workshop = require('./e2e-workshop.js');
const bench3d = require('./e2e-bench3d.js');
const plan = require('./e2e-plan.js');

const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'tests', 'screenshots'));
const DATA = (() => { const s = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'app', 'data.js'), 'utf8'))(s); return s.SET_DATA; })();

const ROUTES = [['home', '#/'], ['library', '#/library'], ['library-power', '#/library?t=power'], ['bench', '#/bench'], ['bench-300b', '#/bench?d=bartola-300b-se'],
  ['bench-blank', '#/bench?blank'], ['bench-module', '#/bench?m=bplus-supply'], ['bench-line', '#/bench?t=c3g'], ['tubes', '#/tubes'], ['parts', '#/parts'], ['modules', '#/modules'], ['evidence', '#/evidence'], ['not-found', '#/nowhere'],
  ['workshop', '#/workshop'], ['missions', '#/workshop/missions'], ['workshop-valve', '#/workshop?valve=2a3'], ['workshop-speaker', '#/workshop?new=speaker'], ['workshop-headphone', '#/workshop?new=headphone'], ['workshop-line', '#/workshop?new=line'], ['workshop-plinth', '#/workshop?design=plinth-45'],
  ['designers', '#/designers'], ['designers-andyjevans', '#/designers?d=andyjevans'], ['designers-bartola', '#/designers?d=bartola'], ['workshop-stage', '#/workshop?stage=andyjevans:6j5-driver']]
  .concat(DATA.designs.map(d => ['design-' + d.id, '#/design/' + d.id]))
  .concat(DATA.tubes.map(t => ['tube-' + t.id, '#/tube/' + t.id]))
  .concat(DATA.parts.slice(0, 4).map(p => ['part-' + p.id, '#/part/' + p.id]))
  .concat((DATA.modules || []).map(m => ['module-' + m.id, '#/module/' + m.id]));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { chromium } = loadPlaywright();
  const browser = flatBench(await chromium.launch());
  const problems = [];
  const results = [];
  const PERSON = DATA.designs.concat(DATA.tubes).some(r => r.status === 'checked');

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
      planCap: document.getElementById('d-lcap') ? document.getElementById('d-lcap').textContent : '',
      safety: (document.querySelector('main .safety') || {}).textContent || '',
      key: (document.querySelector('.dz-key') || {}).textContent || '',
      tags: [...new Set([...document.querySelectorAll('main .tag')].map(e => e.textContent))],
      // a value or a field name that reached the page raw; a file's own name (circuit_calc.py) is words
      raw: (() => { const out = [], w = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const m = n.nodeValue.match(/\b(null|undefined|NaN|Infinity)\b|\[object|\b[a-z][a-z0-9]*_[A-Za-z0-9_]+\b(?!\.py)/); if (m) out.push(m[0] + ' in "' + n.nodeValue.trim().slice(0, 80) + '"'); } return out; })()
    }));
    const law = await page.evaluate(LAW);
    if (shot) await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true });
    if (errs.length > n0) problems.push(`${name}: ${errs.slice(n0).join(' | ')}`);
    if (info.err) problems.push(`${name}: page shows an error: ${info.err}`);
    if (info.raw.length) problems.push(`${name}: raw values on the page: ${info.raw.slice(0, 4).join('; ')}`);
    if (law.length) problems.push(`${name} at ${page.viewportSize().width}px: ${law.join('; ')}`);
    // a record reads "checked" only when a person has compared it with its source, and the three lists say who reads them
    if (!PERSON && info.tags.includes('checked')) problems.push(`${name}: a tag says "checked", and no person has checked a record`);
    // the lists say so once, and where every record stands alike no row repeats it
    if (/(^|-)(library|tubes)$/.test(name) && !(/An AI (reads each record|has read)/.test(info.key) && /(no record has it|[Nn]o person has checked one) yet/.test(info.key) === !PERSON)) problems.push(`${name}: does not say who reads the records: "${info.key}"`);
    if (/(^|-)library$/.test(name) && new Set(DATA.designs.map(d => d.status)).size === 1 && info.tags.some(t => /read twice|to check/.test(t))) problems.push(`${name}: every record stands alike, and the rows still say so one by one`);
    // one voltage is written one way: the headline's figure and the supply model's, where they are the same
    const up = +(/^Up to (\d+) V/.exec(info.safety) || [])[1], gives = +(/The supply model gives (\d+) V/.exec(info.safety) || [])[1];
    if (up && gives && up !== gives && Math.abs(gives / up - 1) < 0.005) problems.push(`${name}: the safety line says ${up} V and ${gives} V for one voltage`);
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
    const list = [['home', '#/'], ['library', '#/library'], ['workshop', '#/workshop'], ['missions', '#/workshop/missions'], ['workshop-valve', '#/workshop?valve=2a3'], ['workshop-speaker', '#/workshop?new=speaker'], ['workshop-plinth', '#/workshop?design=plinth-45'], ['bench', '#/bench'], ['bench-blank', '#/bench?blank'], ['bench-line', '#/bench?t=c3g'], ['tube-45', '#/tube/45'], ['tube-6j5', '#/tube/6j5'], ['evidence', '#/evidence'], ['modules', '#/modules'], ['designers', '#/designers'], ['workshop-stage', '#/workshop?stage=andyjevans:27-stage']]
      .concat(DATA.designs.map(d => ['design-' + d.id, '#/design/' + d.id]))
      // one module page per kind
      .concat(['input-volume', 'cathode-rc', 'bartola-gyrator', 'output-transformer', 'bartola-source-follower', 'rc-decouple', 'salas-sshv2', 'coleman-filament-regulator', 'bplus-supply', 'bias-supply', 'lm317-filament', 'crc-filament', 'dc-heater-regulated'].map(id => ['module-' + id, '#/module/' + id]));
    for (const [name, hash] of list) await visit(phone, perrs, `phone${w}-${name}`, BASE + '?still=0.3' + hash, w === 390);
    await phone.close();
  }

  // reduced motion: the clock starts stopped
  const calm = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await calm.goto(BASE + '#/design/plinth-45');
  await calm.waitForSelector('#d-sch svg');
  if (await calm.evaluate(() => Kit.clock.playing)) problems.push('reduced motion: the clock is running');
  await calm.close();

  // the library's filter says how many it shows, each row shows its amplifier as the 3D bench builds it, and a row pointed at brings it nearer
  const lib = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await lib.goto(BASE + '#/library'); await lib.waitForSelector('#l-rows .row');
  const rows0 = await lib.evaluate(async () => ({ n: document.querySelectorAll('#l-rows .row').length, said: document.getElementById('l-n').textContent, art: await Promise.all([...document.querySelectorAll('#l-rows .row')].map(async r => { const id = r.getAttribute('href').split('/').pop(), i = r.querySelector('img.amp'); if (!i) return [id, 'none']; i.loading = 'eager'; try { await i.decode(); } catch (e) { return [id, 'one that does not open']; } return [id, i.getAttribute('src') === 'assets/amps/' + id + '.webp' && i.naturalWidth === 720 && i.naturalHeight === 500 ? '' : `${i.getAttribute('src')}, ${i.naturalWidth} by ${i.naturalHeight}`]; })) }));
  if (rows0.n !== DATA.designs.length || rows0.said !== rows0.n + ' designs') problems.push(`library: ${rows0.n} rows, and it says "${rows0.said}"`);
  for (const [id, wrong] of rows0.art) if (wrong) problems.push(`library: the picture of ${id} is ${wrong}`);
  // the build works the rows out: each must read as the bench on the design's own page does
  const unlike = await lib.evaluate(() => { const f = App.f, K = Kit, say = (g, z, v, p, pre) => [f(g, 1), K.ohms(z, 3), pre ? K.volts(v, 3) : App.watts(p).join(' ')].join(', ');
    return App.D.designs.map(d => { const r = App.evalDesign(d).res, w = d.row, pre = d.type === 'preamp', a = say(r.gainDb, r.zout, r.maxOut.vrms, r.maxOut.p, pre), b = say(w.gain_db, w.zout, w.v_rms, w.p_w, pre); return a === b ? null : `${d.id} (${b}, its page ${a})`; }).filter(Boolean); });
  if (unlike.length) problems.push('library: rows that read differently from their pages: ' + unlike.join('; '));
  await lib.click('.filters button[data-t="power"]');
  const nPower = DATA.designs.filter(d => d.type === 'power').length, saidP = await lib.textContent('#l-n');
  if (saidP !== `${nPower} of ${DATA.designs.length} designs` || (await lib.getAttribute('.filters button[data-t="power"]', 'aria-pressed')) !== 'true') problems.push(`library: with Power chosen it says "${saidP}"`);
  await lib.hover('#l-rows .row'); await lib.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector('#l-rows .row img.amp')).transform).a > 1.05, null, { timeout: 4000 }).catch(() => problems.push('library: the amplifier of the row pointed at comes no nearer'));
  // the lists open at once: each worked every design out when it opened, two seconds here and eight on a phone
  for (const [hash, sel] of [['#/library?t=headphone', '#l-rows .row'], ['#/modules', '.mrow'], ['#/designers?d=bartola', '.dz-names .on']]) {
    await lib.goto(BASE); await lib.waitForSelector('.hm-hero');
    const ms = await lib.evaluate(([h, q]) => new Promise(res => { const t = performance.now(); location.hash = h; const look = () => document.querySelector(q) ? res(performance.now() - t) : setTimeout(look, 4); setTimeout(look, 0); }), [hash, sel]);
    if (ms > 700) problems.push(`${hash}: ${Math.round(ms)} ms to open`);
  }
  // a designer far down the list opens at the top of a page of their own, and the drawings' paint is on the page once
  await lib.goto(BASE + '#/designers'); await lib.waitForSelector('.dz-list .row'); await lib.locator('.dz-list .row').last().click(); await lib.waitForSelector('.dz-names .on');
  const dz1 = await lib.evaluate(() => ({ y: scrollY, paint: document.querySelectorAll('.pa-defs').length, h: document.querySelector('main h1').textContent }));
  if (dz1.y !== 0 || dz1.paint !== 1) problems.push(`designers: ${dz1.h}'s page opens ${dz1.y} px down, with ${dz1.paint} sets of paint`);
  // a design's page opens with its amplifier beside the title, a press away from the bench; a valve's page with the valve lit
  await lib.goto(BASE + '#/design/ciuffoli-845'); await lib.waitForSelector('.lit-head .d-amp img');
  const amp = await lib.evaluate(async () => { const i = document.querySelector('.lit-head .d-amp img'); await i.decode().catch(() => 0); const a = i.getBoundingClientRect(), h = document.querySelector('.lit-head h1').getBoundingClientRect(); return { w: i.naturalWidth, wide: Math.round(a.width), beside: a.left > h.left + 300 && a.top < h.bottom + 200, to: i.closest('a').getAttribute('href') }; });
  if (amp.w !== 720 || amp.wide < 360 || !amp.beside || amp.to !== '#/workshop?design=ciuffoli-845') problems.push('design page: its amplifier beside the title reads ' + JSON.stringify(amp));
  await lib.goto(BASE + '#/tube/d3a'); await lib.waitForSelector('.lit-head .pa');
  const lamp = await lib.evaluate(() => ({ n: document.querySelectorAll('.lit-head .pa').length, on: getComputedStyle(document.querySelector('.lit-head .glow')).opacity }));
  if (lamp.n !== 1 || +lamp.on < 0.95) problems.push(`#/tube/d3a: ${lamp.n} valves beside its title, glow ${lamp.on}`);
  await lib.setViewportSize({ width: 390, height: 844 });
  const nav = await lib.evaluate(() => [...document.querySelectorAll('.top nav a')].filter(a => { const r = a.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.height < 40; }).map(a => a.textContent));
  if (nav.length) problems.push('phone: links of the site out of sight or too small to tap: ' + nav.join(', '));
  await lib.close();

  // a dropper is drawn only where the record has one between two rails, and a cathode's second capacitor goes up to the feed (E26)
  const draw = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  for (const [id, dropper, words] of [['mayer-6cb5a-rc', false, []], ['mayer-6cb5a-se', true, ['feed']], ['mayer-6ge5-stereo', false, ['feed', '47 µF', '30 µF']]]) {
    await draw.goto(BASE + '#/design/' + id); await draw.waitForSelector('#d-sch svg');
    const t = await draw.evaluate(() => [...document.querySelectorAll('#d-sch text')].map(e => e.textContent));
    if (t.includes('dropper') !== dropper || words.some(w => !t.includes(w))) problems.push(`schematic of ${id}: ${t.includes('dropper') ? 'a' : 'no'} dropper, ${words.filter(w => !t.includes(w)).join(', ') || 'no words'} missing`);
  }
  await draw.close();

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
  await mod.selectOption('#m-use', { label: 'Plinth 45: Output, bias' });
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
  if (!(await mod.evaluate(() => Array.from(document.querySelectorAll('#d-stats .stat .l')).some(e => /hum/i.test(e.textContent))))) problems.push('design: Plinth 45 shows no hum');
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

  // bench (SPEC 4): edits through the panel, three variants in one link, the map under a slowed CPU, files and starts
  const pick = (pg, n, v) => pg.evaluate(([n, v]) => { const r = document.querySelector(`input[name="${n}"][value="${v}"]`); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }, [n, v]);
  const textOf = (pg, sel) => pg.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : ''; }, sel);
  const moved = (pg, sel, before, what) => pg.waitForFunction(([s, b]) => { const e = document.querySelector(s); return e && e.textContent !== b; }, [sel, before], { timeout: 8000 })
    .then(() => true, () => { problems.push('bench: ' + what); return false; });
  const mapDone = (pg, box) => pg.waitForFunction(b => /^(done|none)$/.test(document.getElementById(b).getAttribute('data-state') || ''), box, { timeout: 60000 });
  const bench = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const berrs = watch(bench);
  await bench.goto(BASE + '#/bench?d=plinth-45');
  await bench.waitForSelector('#b-stats .stat');
  if (!/^#\/bench\?s=/.test(await bench.evaluate(() => location.hash))) problems.push('bench: the address does not carry the bench state');
  // B: a copy with the 45 at 275 V, typed into the output stage's panel
  await bench.click('#b-keep');
  await bench.waitForSelector('#b-cmp');
  await bench.click('#b-chips button[data-slot="stage1"]');
  const cmp0 = await textOf(bench, '#b-cmp tbody');
  await bench.fill('#b-va', '275');
  await moved(bench, '#b-cmp tbody', cmp0, 'variant B did not change when its plate voltage was set to 275 V');
  await bench.screenshot({ path: path.join(OUT, 'bench-two-variants.png'), fullPage: true });
  // C: a copy of B with the output's bias swapped for a plain cathode resistor
  await bench.click('#b-keep');
  await bench.waitForFunction(() => document.querySelectorAll('input[name="b-var"]').length === 3);
  await bench.click('#b-chips button[data-slot="stage1"]');
  const cmp1 = await textOf(bench, '#b-cmp tbody');
  const swapBtn = '#b-panel .pg[data-key="bias1"] button[data-swap="cathode-r"]';
  if (await bench.$(swapBtn)) { await bench.click(swapBtn); await moved(bench, '#b-cmp tbody', cmp1, 'swapping C\'s bias for a cathode resistor changed no figure'); }
  else problems.push('bench: the output\'s bias offers no cathode resistor to swap for');
  const ledeC = await textOf(bench, '#b-lede');
  if (!/changed here: .*operating point/.test(ledeC) || !/bias/.test(ledeC)) problems.push(`bench: C's header does not say what changed: "${ledeC}"`);
  const cmp = await bench.evaluate(() => ({
    cols: document.querySelectorAll('#b-cmp thead th').length,
    rows: Array.from(document.querySelectorAll('#b-cmp tbody tr')).map(r => Array.from(r.querySelectorAll('td.num:not(.dcol)')).map(td => td.firstChild ? td.firstChild.textContent : '')),
    text: document.querySelector('#b-cmp tbody').textContent }));
  if (cmp.cols !== 6) problems.push(`bench: the comparison has ${cmp.cols} columns, expected 6 (figure, A, B, B against A, C, C against A)`);
  const apart = cmp.rows.filter(r => r.length === 3 && new Set(r).size === 3).length;
  if (!apart) problems.push('bench: no figure differs across A, B and C');
  const link3 = await bench.evaluate(() => location.hash);
  await bench.screenshot({ path: path.join(OUT, 'bench-variants.png'), fullPage: true });
  // the link alone reopens all three, editing C, with the same figures, at 1280 and 390 px
  for (const w of [1280, 390]) {
    const pg = await browser.newPage(w > 400 ? { viewport: { width: w, height: 900 } } : { viewport: { width: w, height: 844 }, deviceScaleFactor: 2 });
    const perr = watch(pg);
    await pg.goto(BASE + '?still=0.3' + link3);
    await pg.waitForSelector('#b-cmp');
    const again = await pg.evaluate(() => ({ n: document.querySelectorAll('input[name="b-var"]').length, cur: (document.querySelector('input[name="b-var"]:checked') || {}).value, text: document.querySelector('#b-cmp tbody').textContent }));
    if (again.n !== 3 || again.cur !== '2' || again.text !== cmp.text) problems.push(`bench: the three-variant link at ${w} px opened ${again.n} variants, editing ${again.cur}, ${again.text === cmp.text ? 'with the same figures' : 'with different figures'}`);
    const law = await pg.evaluate(LAW);
    if (law.length) problems.push(`bench with three variants at ${w}px: ${law.join('; ')}`);
    if (w < 400) {
      await pg.screenshot({ path: path.join(OUT, 'phone390-bench-variants.png'), fullPage: true });
      const pcdp = await pg.context().newCDPSession(pg);
      await pg.locator('#ops').screenshot({ path: path.join(OUT, 'phone390-bench-map-before.png') });
      await pcdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await pg.click('#b-rec');
      await pg.waitForFunction(() => { const m = document.getElementById('b-map'); return m.getAttribute('data-state') === 'done' || m.querySelectorAll('svg circle').length > 40; }, null, { timeout: 20000 }).catch(() => {});
      await pg.locator('#ops').screenshot({ path: path.join(OUT, 'phone390-bench-map-during.png') });
      await pcdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await mapDone(pg, 'b-map');
      await pg.locator('#ops').screenshot({ path: path.join(OUT, 'phone390-bench-map-after.png') });
      const law2 = await pg.evaluate(LAW);
      if (law2.length) problems.push(`bench with its map at ${w}px: ${law2.join('; ')}`);
    }
    if (perr.length) problems.push(`bench at ${w}px: ${perr.join(' | ')}`);
    await pg.close();
  }
  // the map with the CPU slowed four times: no task over 50 ms while it sweeps (it does one plate voltage per task)
  const cdp = await bench.context().newCDPSession(bench);
  await bench.evaluate(() => { window.__long = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__long.push(e.duration))).observe({ type: 'longtask' }); });
  await bench.locator('#ops').screenshot({ path: path.join(OUT, 'bench-map-before.png') });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const sweep0 = Date.now();
  await bench.click('#b-rec');
  await mapDone(bench, 'b-map');
  const sweepMs = Date.now() - sweep0;
  await bench.waitForTimeout(100);
  const longest = await bench.evaluate(() => Math.max(0, ...window.__long));
  if (longest > 50) problems.push(`bench: a ${longest.toFixed(0)} ms task while the map swept at a quarter of the CPU, budget 50`);
  const mapped = await bench.evaluate(() => ({ state: document.getElementById('b-map').getAttribute('data-state'), dots: document.querySelectorAll('#b-map svg circle').length, words: (document.querySelector('#b-map .opval') || {}).textContent || '' }));
  if (mapped.state !== 'done') problems.push(`bench: the map found no point: ${mapped.words}`);
  // the same sweep again, caught half way, for the screenshots
  await bench.click('#b-rec');
  await bench.waitForFunction(() => { const m = document.getElementById('b-map'); return m.getAttribute('data-state') === 'done' || m.querySelectorAll('svg circle').length > 40; }, null, { timeout: 20000 }).catch(() => {});
  await bench.locator('#ops').screenshot({ path: path.join(OUT, 'bench-map-during.png') });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await mapDone(bench, 'b-map');
  await bench.locator('#ops').screenshot({ path: path.join(OUT, 'bench-map-after.png') });
  // pointing at the most-power mark draws its point on the curves; clicking it adopts it
  const ring = '#b-map .opmark[data-mark~="power"] .ring';
  let adopted = null;
  if (!(await bench.$(ring))) problems.push('bench: the map has no most-power mark');
  else {
    const op0 = await bench.evaluate(() => document.getElementById('b-va').value + ' V ' + document.getElementById('b-ia').value + ' mA');
    await bench.hover(ring);
    if (await bench.evaluate(() => { const g = document.querySelector('#b-cv [id$="ghost"]'); return g ? g.childElementCount : 0; }) < 1) problems.push('bench: pointing at a map mark drew nothing on the curves');
    await bench.screenshot({ path: path.join(OUT, 'bench-ghost.png'), fullPage: true });
    await bench.click(ring);
    await bench.waitForFunction(o => document.getElementById('b-va') && document.getElementById('b-va').value + ' V ' + document.getElementById('b-ia').value + ' mA' !== o, op0, { timeout: 5000 })
      .catch(() => problems.push('bench: clicking the most-power mark did not move the operating point from ' + op0));
    adopted = await bench.evaluate(() => { const g = document.querySelector('#b-cv [id$="ghost"]'); return { va: document.getElementById('b-va').value, ia: document.getElementById('b-ia').value, ghost: g ? g.childElementCount : 0 }; });
    adopted.from = op0;
    if (adopted.ghost) problems.push('bench: the curves still show the pointed-at point after it was adopted');
  }
  // the driver's map is drawn against plate swing, not power
  await pick(bench, 'b-stage', '0');
  await bench.waitForFunction(() => /driver/i.test(document.getElementById('b-rec').textContent), null, { timeout: 5000 }).catch(() => problems.push('bench: choosing the driver stage did not move the map to it'));
  await bench.click('#b-rec');
  await mapDone(bench, 'b-map');
  if (!/plate swing/.test(await textOf(bench, '#b-map svg'))) problems.push('bench: the driver map is not drawn against plate swing');
  await bench.screenshot({ path: path.join(OUT, 'bench-driver.png'), fullPage: true });
  // export C and import it back: the same figures
  const beforeIo = await textOf(bench, '#b-cmp tbody');
  const [recDl] = await Promise.all([bench.waitForEvent('download'), bench.click('#b-export')]);
  const recFile = await recDl.path();
  const exported = JSON.parse(fs.readFileSync(recFile, 'utf8'));
  if (exported.format !== 2 || exported.status !== 'draft' || !(exported.stages || []).length || recDl.suggestedFilename() !== exported.id + '.json') problems.push('bench: the export is not a format 2 draft record named for its id');
  await bench.setInputFiles('#b-import', recFile);
  await bench.waitForFunction(() => /^Imported/.test(document.getElementById('b-filenote').textContent), null, { timeout: 5000 })
    .catch(async () => problems.push('bench: importing the exported record failed: ' + await textOf(bench, '#b-filenote')));
  if (await textOf(bench, '#b-cmp tbody') !== beforeIo) problems.push('bench: the imported record gives other figures than the one exported');
  // the parts list as CSV: a header and one row per line of the table
  const [csvDl] = await Promise.all([bench.waitForEvent('download'), bench.click('#b-csv')]);
  const csvRows = fs.readFileSync(await csvDl.path(), 'utf8').trim().split('\n');
  const listRows = await bench.evaluate(() => document.querySelectorAll('#b-plist tbody tr:not(.grp)').length);
  if (!/^module,where,ref,role,part/.test(csvRows[0]) || csvRows.length - 1 !== listRows || listRows < 10) problems.push(`bench: the CSV has ${csvRows.length - 1} rows, the parts table ${listRows}`);
  // the netlist (E11): this variant as a SPICE file, its valves as sub-circuits, the bench's figures in its first lines
  const [spDl] = await Promise.all([bench.waitForEvent('download'), bench.click('#b-spice')]);
  const sp = fs.readFileSync(await spDl.path(), 'utf8');
  if (!/-[abc]\.cir$/.test(spDl.suggestedFilename()) || !/^\.four 1000 V\(out\)$/m.test(sp) || !sp.endsWith('\n.end\n') || !/^\.subckt TUBE_/m.test(sp) ||
      !/^\* The bench, to set beside/m.test(sp) || /[^\n\x20-\x7E]/.test(sp)) problems.push('bench: the netlist is not a SPICE file with its valves, the bench\'s figures, .four and .end: ' + spDl.suggestedFilename());
  if (!/^Exported variant [ABC] as \S+\.cir/.test(await textOf(bench, '#b-filenote'))) problems.push('bench: exporting the netlist said nothing: ' + await textOf(bench, '#b-filenote'));
  await bench.click('#b-keepb');
  await bench.waitForSelector('#b-keptt tbody tr', { timeout: 3000 }).catch(() => problems.push('bench: keeping the setup in this browser listed nothing'));
  if (berrs.length) problems.push('bench: ' + berrs.join(' | '));
  await bench.close();
  // E12: the 45's Coleman regulator swapped for an LM317 current source moves the filament noise at the output
  {
    const fp = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const ferrs = watch(fp);
    await fp.goto(BASE + '#/bench?d=plinth-45');
    await fp.waitForSelector('#b-stats .stat');
    const fil0 = await textOf(fp, 'table.fil tbody');
    if (!/Coleman/.test(fil0)) problems.push(`bench: Plinth 45's filament table does not name its Coleman regulator: "${fil0.slice(0, 120)}"`);
    await fp.click('#b-chips button[data-slot="supply:fil-45"]');
    const lm = '#b-panel .pg[data-key="supply:fil-45"] button[data-swap="lm317-filament"]';
    if (await fp.$(lm)) {
      const stats0 = await textOf(fp, '#b-stats');
      await fp.click(lm);
      if (await moved(fp, 'table.fil tbody', fil0, 'swapping the 45\'s filament regulator for an LM317 changed nothing in the filament table')) {
        const fil1 = await textOf(fp, 'table.fil tbody'), stats1 = await textOf(fp, '#b-stats');
        if (!/LM317|current source/i.test(fil1)) problems.push(`bench: after the swap the filament table does not name the LM317: "${fil1.slice(0, 120)}"`);
        if (stats1 === stats0) problems.push('bench: the swap to an LM317 moved no figure in the stats');
      }
      await fp.locator('table.fil').screenshot({ path: path.join(OUT, 'bench-filament-lm317.png') });
    } else problems.push('bench: the 45\'s filament supply offers no LM317 to swap for');
    if (ferrs.length) problems.push('bench (filaments): ' + ferrs.join(' | '));
    await fp.close();
  }
  // a blank chain (and one round a module): output valve, load, point, driver: four choices, budget six; a 45 into
  // 32 ohm headphones at both widths, a 300B into an 8 ohm speaker round the Coleman regulator, and the 45 again with
  // the EF86 pentode as its driver (E8)
  const blanks = [];
  for (const [w, start, tube, ohms, driver] of [[1280, '#/bench?blank', '45', 32], [1280, '#/bench?m=coleman-filament-regulator', '300b', 8], [390, '#/bench?blank', '45', 32], [1280, '#/bench?blank', '45', 32, 'EF86']]) {
    const pg = await browser.newPage(w > 400 ? { viewport: { width: w, height: 900 } } : { viewport: { width: w, height: 844 }, deviceScaleFactor: 2 });
    const perr = watch(pg), tag = (w < 400 ? 'phone390-' : '') + (/\?m=/.test(start) ? 'bench-module' : driver ? 'bench-pentode' : 'bench-blank');
    let choices = 0;
    const choose1 = async sel => { await pg.click(sel); choices++; };
    await pg.goto(BASE + '?still=0.3' + start);
    await choose1(`#w-valve button[data-tube="${tube}"]`);
    await choose1(`#w-load button[data-ohms="${ohms}"]`);
    await mapDone(pg, 'w-map');
    await pg.screenshot({ path: path.join(OUT, tag + '-map.png'), fullPage: true });
    const law = await pg.evaluate(LAW);
    if (law.length) problems.push(`${tag} at ${w}px: ${law.join('; ')}`);
    await choose1('#w-map .opmark[data-mark~="power"] .ring');
    await pg.waitForSelector('#w-drivers button[data-d]', { timeout: 60000 });
    if (w > 400 && !/\?m=/.test(start) && !driver) await pg.screenshot({ path: path.join(OUT, tag + '-drivers.png'), fullPage: true });
    const di = driver ? await pg.evaluate(n => { const b = Array.from(document.querySelectorAll('#w-drivers button[data-d]')).find(x => x.textContent.includes(n)); return b ? b.getAttribute('data-d') : null; }, driver) : '0';
    if (di == null) { problems.push(`${tag}: no ${driver} among the drivers`); await pg.close(); continue; }
    await choose1(`#w-drivers button[data-d="${di}"]`);
    await pg.waitForSelector('#b-stats .stat', { timeout: 20000 });
    const built = await pg.evaluate(() => ({ valves: document.querySelectorAll('#b-chips button[data-slot^="stage"]').length, supplies: Array.from(document.querySelectorAll('#b-chips button[data-slot^="supply:"]')).map(b => b.textContent),
      panel: Array.from(document.querySelectorAll('#b-panel .pg[data-key]')).map(g => g.getAttribute('data-key')), safety: document.getElementById('b-safety').textContent, err: document.querySelector('main .err') ? document.querySelector('main .err').textContent : '' }));
    if (choices > 6 || built.valves !== 2 || built.err) problems.push(`${tag}: ${choices} choices gave ${built.valves} valve stages${built.err ? ': ' + built.err : ''}`);
    if (!/^Up to \d+ V\./.test(built.safety)) problems.push(`${tag}: no highest voltage shown`);
    if (/\?m=/.test(start) && !(built.supplies.length && built.panel.some(k => /^supply:/.test(k)))) problems.push(`${tag}: the Coleman regulator is not in the chain (supplies: ${built.supplies.join(', ') || 'none'})`);
    // the screen finds its own voltage through a real resistor (E30), near the 140 V its sheet runs it at
    if (driver) { const sc = await pg.evaluate(() => { const t = document.querySelector('main').textContent; return { v: +(/screen\s*(\d+) V/.exec(t) || [])[1], parts: /screen resistor/.test(t) && /screen capacitor/.test(t) }; }); if (!(Math.abs(sc.v - 140) <= 8) || !sc.parts) problems.push(`${tag}: the ${driver}'s screen shows ${JSON.stringify(sc)}`); }
    if (w > 400) await pg.screenshot({ path: path.join(OUT, tag + '-built.png'), fullPage: true });
    if (perr.length) problems.push(`${tag}: ${perr.join(' | ')}`);
    blanks.push({ tag, choices, valves: built.valves });
    await pg.close();
  }
  // a small valve opens as a line stage; an output valve opens the blank start with it chosen
  const starts = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const serrs = watch(starts);
  await starts.goto(BASE + '#/bench?t=c3g');
  await starts.waitForSelector('#b-stats .stat', { timeout: 5000 }).catch(() => problems.push('bench: starting a line stage from the C3g failed'));
  if (!/V rms/.test(await textOf(starts, '#b-stats'))) problems.push('bench: the C3g line stage gives no output voltage');
  await starts.goto(BASE + '#/bench?t=45');
  await starts.waitForSelector('#w-valve button[data-tube="45"][aria-pressed="true"]', { timeout: 5000 }).catch(() => problems.push('bench: starting from the 45 did not open the blank start with it chosen'));
  if (serrs.length) problems.push('bench starts: ' + serrs.join(' | '));
  await starts.close();

  // the Workshop played: by taps at 390 px, by keys at 1280 px, a drag, a library design switched on
  const played = await workshop.play(browser, { OUT, problems });
  const solid = await bench3d.play(browser, { OUT, problems });
  const planned = await plan.play(browser, { OUT, problems });

  await browser.close();
  console.log(results.filter(r => !/^phone/.test(r.name)).map(r => `${r.name.padEnd(34)} ${String(r.svgs).padStart(2)} svg  ${r.h1}`).join('\n'));
  console.log(`\n${results.length} page visits (1280, 390 and 360 px).`);
  console.log(`Bench: three variants in one ${link3.length}-character link, reopened alike at 1280 and 390 px; the map swept ${mapped.dots} points in ${sweepMs} ms at a quarter of the CPU, longest task ${longest.toFixed(0)} ms; ` + `the most-power mark moved ${adopted ? adopted.from + ' to ' + adopted.va + ' V ' + adopted.ia + ' mA' : '(none)'}; parts CSV ${csvRows.length - 1} rows; ${blanks.map(b => b.tag + ' in ' + b.choices + ' choices').join(', ')}`);
  console.log(`Layout: 8 views of Plinth 45, a switch in ${switchMs.toFixed(2)} ms (median); a circuit cell lit ${litParts.length} parts; pointing at a part read out "${read1.b}"`);
  console.log([played, solid, planned].join('\n'));
  console.log(`screenshots: ${OUT}`);
  if (problems.length) { console.error('\nPROBLEMS:\n  ' + problems.join('\n  ')); process.exit(1); }
  console.log('layout law held on every page; no console errors or warnings; no request left file://');
})().catch(e => { console.error(e); process.exit(1); });
