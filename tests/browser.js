/* Shared by the browser checks (tests/e2e.js, tests/e2e-workshop.js): Playwright from a global install, a watcher for
   console errors and requests that leave file://, and the layout law measured in a page.
   Code licence: MIT. */
'use strict';
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'file://' + path.join(ROOT, 'index.html');

function loadPlaywright() {
  try { return require('playwright'); } catch (e) {
    const root = execSync('npm root -g').toString().trim();
    return require(path.join(root, 'playwright'));
  }
}

// console errors and warnings, page errors, and any request that leaves file://
function watch(page) {
  const errs = [];
  // (a WebGL driver's remarks on its own speed are not the page's)
  page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/GL Driver Message .*Performance/.test(m.text())) errs.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => errs.push('page error: ' + String(e)));
  page.on('request', r => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) errs.push('request off file://: ' + u); });
  return errs;
}

// the checks written for the flat board play on it; the 3D bench has checks of its own (tests/e2e-bench3d.js)
function flatBench(browser) {
  const make = browser.newPage.bind(browser);
  browser.newPage = async o => { const p = await make(o); if (!(o && o.bench3d)) await p.addInitScript(() => { try { if (!localStorage.getItem('set-amp.bench')) localStorage.setItem('set-amp.bench', 'flat'); } catch (e) { /* no storage: the page falls back on its own */ } }); return p; };
  return browser;
}

/* A build of the player's own opens on the plan's cards (GAME.md section 28), which have checks of their own (tests/e2e-plan.js).
   The checks that build by hand go on to the shelves: behind "All parts" on a narrow screen, else the shelf of valves. */
async function shelves(page) {
  await page.waitForSelector('#ws-row .ws-tb, #ws-row .ws-kit, #ws-row .ws-kn');
  if (await page.$('.ws-dock.plan')) { const all = await page.$('[data-act="shelves"]'); await page.evaluate(sel => document.querySelector(sel).click(), all ? '[data-act="shelves"]' : '#ws-tab-valves'); }
  await page.waitForSelector('#ws-row .ws-tb');
}

// the layout law, measured in the page (page.evaluate(LAW)): [] when it holds
function LAW() {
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
}

module.exports = { ROOT, BASE, loadPlaywright, watch, LAW, flatBench, shelves };
