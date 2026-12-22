#!/usr/bin/env node
/* SET amp designs: a picture of every library design as the 3D bench would build it, for the library, the design pages and
   the Workshop's sets: assets/amps/<id>.webp, the amplifier alone on a clear ground. Each is drawn from the design's own
   record by the app's own code, so it shows our layout of its circuit, not the designer's chassis. assets/amps/index.json
   keeps the fingerprint of the build each one was taken from; tests/physical.test.js says when a picture is out of date.
     node tools/shoot.js            take the pictures that are missing or out of date
     node tools/shoot.js --all      take them all again
   Needs Playwright (as the browser tests do) and works on its software renderer. Code licence: MIT. */
'use strict';
const fs = require('fs'), path = require('path');
const { ROOT, BASE, loadPlaywright } = require('../tests/browser.js');
const DIR = path.join(ROOT, 'assets/amps'), INDEX = path.join(DIR, 'index.json'), W = 720, H = 500, ALL = process.argv.includes('--all');

(async () => {
  fs.mkdirSync(DIR, { recursive: true }); const old = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX, 'utf8')) : {}, now = {};
  const browser = await loadPlaywright().chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [] }), page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.goto(BASE + '#/library'); await page.waitForFunction(() => window.App && window.Bench3D && window.Physical);
  await page.evaluate(([w, h]) => new Promise((ok, no) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px`; document.body.appendChild(d); Bench3D.load(() => { window.__cat = App.workshop.catalogue(); window.__b = Bench3D.open(d, { bare: true, still: true, name: c => Workbench.partName(c, window.__cat, App.tubeShort), legend: c => App.tubeShort(c.tube) }); ok(); }, no); }), [W, H]);
  const ids = await page.evaluate(() => App.D.designs.map(d => d.id)); let taken = 0, bytes = 0;
  for (const id of ids) {
    const file = path.join(DIR, id + '.webp'); now[id] = await page.evaluate(id => Physical.print(Physical.build(Board.open(App.raw[id], window.__cat), window.__cat)), id); if (!ALL && old[id] === now[id] && fs.existsSync(file)) continue;
    const url = await page.evaluate(([id, w, h]) => { const cat = window.__cat, B = window.__b, rec = Board.open(App.raw[id], cat), m = Physical.build(rec, cat); m.name = String(rec.name).slice(0, 30); B.aim.th = -0.52; B.aim.ph = 1.13; B.show(m, true); B.live({ flow: null, heat: {} }, true); return B.picture(w, h, 'image/webp', 0.84); }, [id, W, H]);
    if (!/^data:image\/webp/.test(url)) throw new Error('this browser does not write WebP'); fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64')); taken++;
  }
  ids.forEach(id => { bytes += fs.statSync(path.join(DIR, id + '.webp')).size; }); fs.writeFileSync(INDEX, JSON.stringify(now, null, 1) + '\n'); await browser.close();
  console.log(`${taken} pictures taken, ${ids.length} in all, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
})().catch(e => { console.error(e); process.exit(1); });
