#!/usr/bin/env node
/* The Workshop, played in a browser from file://.
     node tests/e2e-workshop.js [screenshot-dir]      (tests/e2e.js runs it too, after the rest)
   At 390 px with a finger: a 45 speaker amp from a blank board, brick by brick. Picking a brick lights only the places
   that take it, and the first of them to try is shown above the dock; a stud tapped first turns the tray to a shelf
   with bricks that fit; a typed 1.5k reads 1.5 kΩ; switched on, the bench gives its figures (no hyphen for a minus,
   no hum from an ideal lab supply, a highest-voltage line, a regulator's headroom as headroom) and the page holds the
   layout law; the build is still there after leaving the page.
   Switched on (G3): the whole switch-on plays in about 2.5 s the first time and 400 ms after, the bench's run takes
   under 150 ms, the filaments glow, the dock shows a scope and three meters; a 220 Ω cathode resistor typed in while
   it plays fails the 45 on the board and in the top band, and 1.5k clears it.
   At 1280 px with keys only: the same amp, the same figures; + and Shift+PageUp step values; undo and redo; O cycles
   the overlays (voltage on every plot, then back to the parts).
   A 2A3 dragged with the mouse into its socket. Plinth 45 from the library switched on at its recorded points.
   No console errors or warnings in any of it.
   Code licence: MIT. */
'use strict';
const path = require('path');
const fs = require('fs');
const { ROOT, BASE, loadPlaywright, watch, LAW } = require('./browser.js');

const blocks = pg => pg.evaluate(() => Array.from(document.querySelectorAll('#ws-rep li[data-level="block"]')).map(l => l.textContent));
// the place to try first is on screen: inside the world and above the dock
const sugInView = pg => pg.waitForFunction(() => {
  const s = document.querySelector('#ws-world .sug'); if (!s) return false;
  const r = s.getBoundingClientRect(), w = document.getElementById('ws-world').getBoundingClientRect(), d = document.getElementById('ws-dock').getBoundingClientRect();
  return r.top >= 0 && r.bottom <= d.top + 0.5 && r.left >= w.left - 0.5 && r.right <= w.right + 0.5;
}, null, { timeout: 3000 }).then(() => true, () => false);
const outOf = pg => pg.evaluate(() => ({
  stats: Array.from(document.querySelectorAll('#ws-out .stat')).map(s => s.textContent),
  safety: (document.querySelector('#ws-out .safety') || {}).textContent || '',
  badges: Array.from(document.querySelectorAll('#ws-world .ws-sx')).map(s => s.textContent),
  note: (document.querySelector('#ws-out .note') || {}).textContent || '',
  err: (document.querySelector('#ws-out .err') || {}).textContent || ''
}));
// words that run past their brick, and bricks that run past their plot
const spills = pg => pg.evaluate(() => {
  const out = [], inside = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5;
  document.querySelectorAll('#ws-world .ws-brick').forEach(br => {
    const rb = br.getBoundingClientRect(), plot = br.closest('.ws-plot');
    if (plot && !inside(rb, plot.getBoundingClientRect())) out.push('brick "' + br.textContent + '" past its plot');
    br.querySelectorAll(':scope > span').forEach(s => { const r = s.getBoundingClientRect(); if (r.width > 0 && getComputedStyle(s).position !== 'absolute' && !inside(r, rb)) out.push('"' + s.textContent + '" past its brick'); });
  });
  return out;
});
// click Switch on (or off) inside the page and time it to the settled world; resolves with ms, or -1 when it never settles
const switchOn = pg => pg.evaluate(() => new Promise(res => {
  const w = document.getElementById('ws-world'), t0 = performance.now();
  let mo = null, to = 0;
  const done = () => { if (w.classList.contains('on')) { if (mo) mo.disconnect(); clearTimeout(to); res(performance.now() - t0); return true; } return false; };
  mo = new MutationObserver(done); to = setTimeout(() => { mo.disconnect(); res(-1); }, 6000);
  mo.observe(w, { attributes: true, attributeFilter: ['class'] });
  document.getElementById('ws-on').click(); done();
}));
const switchOff = pg => pg.evaluate(() => { const b = document.getElementById('ws-on'); if (b.getAttribute('aria-pressed') === 'true') b.click(); });
const hudOf = pg => pg.evaluate(() => ({
  meters: Array.from(document.querySelectorAll('#ws-hud .ws-mt')).map(m => ({ l: m.querySelector('.ws-ml').textContent, v: m.querySelector('.ws-mv').textContent, a: +getComputedStyle(m.querySelector('.ws-mb')).getPropertyValue('--a') })),
  scope: (document.querySelector('#ws-hud polyline') || { getAttribute: () => '' }).getAttribute('points').split(' ').filter(Boolean).length,
  glow: Array.from(document.querySelectorAll('#ws-world .ws-valve .ws-fil')).map(x => getComputedStyle(x).boxShadow),
  ms: App.workshop.live() ? App.workshop.live().ms : null
}));
// what a switched-on build must show, whatever the amp
function checkOut(tag, o, problems) {
  if (o.err) { problems.push(`${tag}: the bench could not run it: ${o.err}`); return; }
  if (o.stats.length < 4) problems.push(`${tag}: switched on, ${o.stats.length} figures`);
  o.stats.forEach(s => { if (/^-/.test(s)) problems.push(`${tag}: a minus written as a hyphen: ${s}`); });
  if (!/^Up to \d+ V/.test(o.safety)) problems.push(`${tag}: no highest-voltage line (${o.safety || 'none'})`);
  o.badges.forEach(b => { if (/ of 0\s[A-Za-zΩµ]/.test(b)) problems.push(`${tag}: a badge reads "${b}"`); });
  o.badges.forEach(b => { const m = b.match(/^near: ([\d.]+) of ([\d.]+)\s/); if (m && +m[1] >= +m[2]) problems.push(`${tag}: a part past its rating reads "near": ${b}`); });
}

async function play(browser, { OUT, problems }) {
  const said = [];

  // ---------------------------------------------------------------- 390 px, by taps
  {
    const pg = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const errs = watch(pg);
    await pg.goto(BASE + '?still=0.3#/workshop?new=speaker');
    await pg.waitForSelector('#ws-row .ws-tb');
    const opened = await pg.evaluate(() => { const w = document.getElementById('ws-world'); return { wide: w.scrollWidth > w.clientWidth, x: w.scrollLeft }; });
    if (opened.wide && !(opened.x > 0)) problems.push('workshop 390: the world does not open at the first thing to do');
    let taps = 0;
    const t0 = Date.now();
    const tap = async sel => { await pg.tap(sel); taps++; };
    const shelf = async id => { if (await pg.$('#ws-card [data-act="done"]')) await tap('#ws-card [data-act="done"]'); await tap('#ws-tab-' + id); };
    await tap('#ws-row [data-bk="valve:45"]');
    const lit = await pg.evaluate(() => Array.from(document.querySelectorAll('#ws-world .lit')).map(e => e.id).filter(Boolean));
    if (lit.join() !== 'ws-s-stage0-valve') problems.push('workshop 390: holding the 45 lit ' + (lit.join(', ') || 'nothing') + ', not just the empty valve socket');
    if (!(await sugInView(pg))) problems.push('workshop 390: holding the 45, its socket is not on screen above the dock');
    await pg.screenshot({ path: path.join(OUT, 'phone390-workshop-holding.png') });
    await tap('#ws-s-stage0-valve');
    await shelf('resistors'); await tap('#ws-row [data-bk="resistor"]');
    if (!(await sugInView(pg))) problems.push('workshop 390: holding a resistor, the place to try first is not on screen above the dock');
    await tap('#ws-s-bias0-cathode');
    const sub = await pg.textContent('#ws-card .ws-cn span');
    if (!/^On the cathode of /.test(sub)) problems.push(`workshop 390: the inspector says where the resistor is as "${sub}"`);
    await pg.screenshot({ path: path.join(OUT, 'phone390-workshop-inspector.png') });
    await pg.fill('#ws-f-value', '1.5k'); await pg.press('#ws-f-value', 'Enter');
    const rk = await pg.inputValue('#ws-f-value');
    if (rk !== '1.5 kΩ') problems.push(`workshop 390: 1.5k typed reads "${rk}"`);
    await shelf('capacitors'); await tap('#ws-row [data-bk="capacitor"]'); await tap('#ws-s-bias0-cathode');
    await shelf('magnetics'); await tap('#ws-row [data-bk="output-transformer"]'); await tap('#ws-s-plate0-plate');
    await shelf('boards'); await tap('#ws-row [data-bk="board:coleman-filament-regulator"]'); await tap('#ws-s-fil0-board');
    await shelf('boards'); await tap('#ws-row [data-bk="lab-supply"]'); await tap('#ws-s-bplus-board');
    // the stud first, then the brick: the tray turns to a shelf with bricks that fit
    if (await pg.$('#ws-card [data-act="done"]')) await tap('#ws-card [data-act="done"]');
    await tap('#ws-s-input-in');
    const fit = await pg.evaluate(() => ({ shelf: (document.querySelector('#ws-shelves [aria-selected="true"]') || {}).id, marked: document.querySelectorAll('#ws-row .ws-tb.fits').length }));
    if (fit.shelf !== 'ws-tab-resistors' || !fit.marked) problems.push(`workshop 390: the input's stud tapped first turned the tray to ${fit.shelf} with ${fit.marked} marked`);
    await tap('#ws-row [data-bk="resistor"]');
    await pg.fill('#ws-f-value', '100k'); await pg.press('#ws-f-value', 'Enter');
    await tap('#ws-card [data-act="done"]');
    const bl = await blocks(pg); if (bl.length) problems.push('workshop 390: still to do after the last brick: ' + bl.join(' | '));
    const first = await switchOn(pg); taps++;
    await pg.waitForSelector('#ws-out .stat', { timeout: 10000 }).catch(() => problems.push('workshop 390: switched on, no figures'));
    const ms = Date.now() - t0, o = await outOf(pg), hud = await hudOf(pg);
    if (!(first > 2000 && first < 2900)) problems.push(`workshop 390: the first switch-on settled in ${Math.round(first)} ms, not about 2.5 s`);
    if (!(hud.ms != null && hud.ms < 150)) problems.push(`workshop 390: the bench's run took ${hud.ms} ms, budget 150`);
    if (!hud.glow.length || hud.glow.some(g => g === 'none')) problems.push('workshop 390: the filament does not glow (' + hud.glow.join(', ') + ')');
    if (hud.meters.length !== 3 || hud.meters.some(m => !m.v) || !(hud.meters[0].a > 0) || hud.scope < 40) problems.push('workshop 390: the instruments read ' + JSON.stringify(hud));
    const thd = parseFloat((hud.meters[1] || {}).v);
    if (!(thd > 0.5 && thd < 20)) problems.push(`workshop 390: a 45 at 1 W reads ${(hud.meters[1] || {}).v} of distortion, not a few percent`);
    await switchOff(pg); const again = await switchOn(pg);
    if (!(again > 300 && again < 700)) problems.push(`workshop 390: switched on again, it settled in ${Math.round(again)} ms, not about 400 ms`);
    play.timing = `switch-on ${(first / 1000).toFixed(1)} s, then ${Math.round(again)} ms; the bench's run ${hud.ms} ms`;
    checkOut('workshop 390', o, problems);
    if (!/W.*into 8 Ω/.test(o.stats[0] || '')) problems.push(`workshop 390: the first figure is not watts into 8 Ω: ${o.stats[0]}`);
    const hum = o.stats.find(s => /hum at the output/.test(s)) || '';
    if (!/^None/.test(hum)) problems.push(`workshop 390: an ideal lab supply gives hum "${hum}"`);
    if (!o.badges.some(b => /V spare$/.test(b))) problems.push(`workshop 390: the Coleman regulator's headroom is not shown as headroom (${o.badges.join(', ')})`);
    // while it plays: 220 Ω under the 45 fails it, on the board and in the top band; 1.5k clears it
    await tap('#ws-b-bias0-0'); await pg.fill('#ws-f-value', '220'); await pg.press('#ws-f-value', 'Enter');
    const hot = await pg.evaluate(() => {
      const ys = (document.querySelector('#ws-hud polyline').getAttribute('points') || '').split(' ').filter(Boolean).map(p => +p.split(',')[1]);
      let flat = 1, run = 1; for (let i = 1; i < ys.length; i++) { run = Math.abs(ys[i] - ys[i - 1]) < 0.05 ? run + 1 : 1; if (run > flat) flat = run; }
      return { next: document.getElementById('ws-next').textContent, pinned: (document.querySelector('#ws-world .ws-plot[data-key="stage0"] .ws-evw.fail') || {}).textContent || '',
        listed: Array.from(document.querySelectorAll('#ws-out .ws-stress li.fail')).map(l => l.textContent),
        thd: document.querySelector('#ws-hud [data-m="thd"] .ws-mv').textContent, flat };
    });
    if (!/1 failed/.test(hot.next) || !/^The 45 failed: [\d.]+ W on a 9\.9 W plate\./.test(hot.pinned) || !hot.listed.some(x => /The 45 failed/.test(x))) problems.push('workshop 390: 220 Ω under the 45 shows ' + JSON.stringify(hot));
    if (hot.thd !== 'Clips' || hot.flat < 3) problems.push(`workshop 390: driven past its clip, the distortion meter reads "${hot.thd}" and the scope's flattest run is ${hot.flat} points`);
    await pg.screenshot({ path: path.join(OUT, 'phone390-workshop-fail.png') });
    await pg.fill('#ws-f-value', '1.5k'); await pg.press('#ws-f-value', 'Enter');
    if (await pg.$('#ws-world .ws-evw.fail')) problems.push('workshop 390: back on 1.5 kΩ, a failure is still pinned');
    await pg.screenshot({ path: path.join(OUT, 'phone390-workshop-on.png') });
    const law = await pg.evaluate(LAW);
    if (law.length) problems.push('workshop 390 (switched on): ' + law.join('; '));
    await pg.screenshot({ path: path.join(OUT, 'phone390-workshop-on-full.png'), fullPage: true });
    // the build stays when the page is left: the landing offers it, and it comes back as it was
    await pg.goto(BASE + '?still=0.3#/workshop');
    await pg.waitForSelector('.ws-start.cont', { timeout: 5000 }).catch(() => problems.push('workshop 390: the landing does not offer to continue the build'));
    if (await pg.$('.ws-start.cont')) {
      await pg.tap('.ws-start.cont');
      await pg.waitForSelector('#ws-world .ws-plot', { timeout: 5000 });
      const back = await pg.evaluate(() => { const r = App.workshop.state().rec; return r.stages.map(s => s.tube).join(); });
      if (back !== '45') problems.push(`workshop 390: the build came back with valves "${back}"`);
    }
    if (errs.length) problems.push('workshop 390: ' + errs.join(' | '));
    said.push(play.timing);
    said.push(`a 45 amp in ${taps} taps at 390 px (${(ms / 1000).toFixed(1)} s): ${(o.stats[0] || '').replace(/most before clipping.*/, '').replace(/^([−\d.]+)/, '$1 ').trim()} before clipping`);
    play.first = o.stats[0];
    await pg.close();
  }

  // ---------------------------------------------------------------- 1280 px, by keys only
  {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errs = watch(pg);
    await pg.goto(BASE + '?still=0.3#/workshop?new=speaker');
    await pg.waitForSelector('#ws-row .ws-tb');
    let keys = 0;
    const k = async key => { await pg.keyboard.press(key); keys++; };
    const active = () => pg.evaluate(() => { const a = document.activeElement; return a ? a.id || a.getAttribute('data-bk') || a.tagName : ''; });
    const toShelf = async id => {
      await pg.focus('#ws-shelves [aria-selected="true"]');
      for (let i = 0; i < 8 && (await pg.evaluate(() => document.querySelector('#ws-shelves [aria-selected="true"]').getAttribute('data-shelf'))) !== id; i++) await k('ArrowRight');
      await k('Tab');
    };
    const typeTo = async s => { await pg.keyboard.type(s); keys += s.length; };
    const arrowTo = async id => { for (let i = 0; i < 30 && (await active()) !== id; i++) await k('ArrowRight'); if ((await active()) !== id) problems.push('workshop keys: could not reach ' + id + ' (at ' + await active() + ')'); };
    await toShelf('valves'); await typeTo('45');
    if ((await active()) !== 'valve:45') problems.push('workshop keys: typing 45 on the valve shelf lands on ' + await active());
    await k('Enter');
    if ((await active()) !== 'ws-s-stage0-valve') problems.push('workshop keys: picking the 45 put the focus on ' + await active() + ', not its socket');
    await arrowTo('ws-s-stage0-valve'); await k('Enter'); await k('Escape');
    await toShelf('resistors'); await k('Enter'); await arrowTo('ws-s-bias0-cathode'); await k('Enter');
    for (let i = 0; i < 4; i++) await k('+');
    const rk = await pg.inputValue('#ws-f-value');
    if (rk !== '1.5 kΩ') problems.push(`workshop keys: the cathode resistor after four + reads "${rk}"`);
    await k('Escape');
    await toShelf('capacitors'); await k('Enter'); await arrowTo('ws-s-bias0-cathode'); await k('Enter'); await k('Escape');
    await toShelf('magnetics'); await typeTo('out'); await k('Enter'); await arrowTo('ws-s-plate0-plate'); await k('Enter'); await k('Escape');
    await toShelf('boards'); await typeTo('cole'); await k('Enter'); await arrowTo('ws-s-fil0-board'); await k('Enter'); await k('Escape');
    await pg.waitForTimeout(800); await typeTo('lab'); await k('Enter'); await arrowTo('ws-s-bplus-board'); await k('Enter'); await k('Escape');
    await toShelf('resistors'); await k('Enter'); await arrowTo('ws-s-input-in'); await k('Enter');
    await k('Shift+PageUp'); await k('Shift+PageUp');
    const rg = await pg.inputValue('#ws-f-value');
    if (rg !== '100 kΩ') problems.push(`workshop keys: the grid resistor after two Shift+PageUp reads "${rg}"`);
    const bl = await blocks(pg); if (bl.length) problems.push('workshop keys: still to do after the last brick: ' + bl.join(' | '));
    await k('p');
    await pg.waitForSelector('#ws-out .stat', { timeout: 10000 }).catch(() => problems.push('workshop keys: P showed no figures'));
    await pg.waitForSelector('#ws-world.on', { timeout: 5000 }).catch(() => problems.push('workshop keys: P never settled'));
    const o = await outOf(pg);
    checkOut('workshop keys', o, problems);
    if (o.stats[0] !== play.first) problems.push(`workshop keys: the same amp gives "${o.stats[0]}" by keys and "${play.first}" by taps`);
    await pg.screenshot({ path: path.join(OUT, 'workshop-keys-on.png'), fullPage: true });
    await k('o');
    const ov = await pg.evaluate(() => ({ on: (document.querySelector('#ws-top [data-ov][aria-pressed="true"]') || {}).textContent, chips: Array.from(document.querySelectorAll('#ws-world .ws-ov')).map(c => c.textContent) }));
    if (ov.on !== 'Voltage' || ov.chips.length < 3) problems.push('workshop keys: O shows ' + JSON.stringify(ov));
    await pg.screenshot({ path: path.join(OUT, 'workshop-overlay-voltage.png') });
    for (let i = 0; i < 5; i++) await k('o');
    if ((await pg.$$('#ws-world .ws-ov')).length) problems.push('workshop keys: six presses of O do not come back to the parts');
    const law = await pg.evaluate(LAW);
    if (law.length) problems.push('workshop keys (switched on): ' + law.join('; '));
    await k('Control+z');
    const undone = await pg.inputValue('#ws-f-value').catch(() => '(no card)');
    await k('Control+Shift+z');
    const redone = await pg.inputValue('#ws-f-value').catch(() => '(no card)');
    if (undone === rg || redone !== rg) problems.push(`workshop keys: undo gave "${undone}", redo "${redone}", from "${rg}"`);
    if (errs.length) problems.push('workshop keys: ' + errs.join(' | '));
    said.push(`the same by ${keys} keys at 1280 px`);
    await pg.close();
  }

  // ---------------------------------------------------------------- a drag with the mouse
  {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errs = watch(pg);
    await pg.goto(BASE + '?still=0.3#/workshop?new=speaker');
    await pg.waitForSelector('#ws-row .ws-tb');
    const src = await pg.locator('#ws-row [data-bk="valve:2a3"]').boundingBox();
    await pg.mouse.move(src.x + 20, src.y + 20); await pg.mouse.down(); await pg.mouse.move(src.x + 40, src.y + 10, { steps: 4 });
    await pg.locator('#ws-s-stage0-valve').scrollIntoViewIfNeeded();
    const dst = await pg.locator('#ws-s-stage0-valve').boundingBox();
    await pg.mouse.move(dst.x + dst.width / 2, dst.y + dst.height / 2, { steps: 8 });
    await pg.screenshot({ path: path.join(OUT, 'workshop-drag.png') });
    await pg.mouse.up();
    const tube = await pg.evaluate(() => App.workshop.state().rec.stages[0].tube);
    if (tube !== '2a3') problems.push('workshop drag: the 2A3 did not land in its socket (' + tube + ')');
    if (errs.length) problems.push('workshop drag: ' + errs.join(' | '));
    said.push('a 2A3 dragged into its socket');
    await pg.close();
  }

  // ---------------------------------------------------------------- a design from the library, switched on
  {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errs = watch(pg);
    await pg.goto(BASE + '?still=0.3#/workshop?design=plinth-45');
    await pg.waitForSelector('#ws-world .ws-plot');
    const bl = await blocks(pg); if (bl.length) problems.push('workshop Plinth 45: to do before switching on: ' + bl.join(' | '));
    await pg.click('#ws-on');
    await pg.waitForSelector('#ws-out .stat', { timeout: 10000 }).catch(() => problems.push('workshop Plinth 45: switched on, no figures'));
    const o = await outOf(pg);
    checkOut('workshop Plinth 45', o, problems);
    if (!/recorded operating points/.test(o.note)) problems.push('workshop Plinth 45: not run at its recorded points: ' + o.note);
    await pg.waitForSelector('#ws-world.on', { timeout: 5000 });
    const ph = await hudOf(pg);
    if (!/mW$/.test((ph.meters[0] || {}).v || '') || !/µV/.test((ph.meters[2] || {}).v || '')) problems.push('workshop Plinth 45: the instruments read ' + JSON.stringify(ph.meters));
    await pg.screenshot({ path: path.join(OUT, 'workshop-plinth-on.png'), fullPage: true });
    const law = await pg.evaluate(LAW);
    if (law.length) problems.push('workshop Plinth 45 (switched on): ' + law.join('; '));
    // its long names (a stepped attenuator, 38 ohm headphones) end in an ellipsis, at both widths
    for (const w of [1280, 390]) {
      if (w !== 1280) await pg.setViewportSize({ width: w, height: 844 });
      const sp = await spills(pg);
      if (sp.length) problems.push(`workshop Plinth 45 at ${w} px: ${sp.join('; ')}`);
    }
    if (errs.length) problems.push('workshop Plinth 45: ' + errs.join(' | '));
    said.push('Plinth 45 from the library switched on at its recorded points');
    await pg.close();
  }
  return 'Workshop: ' + said.join('; ') + '.';
}

module.exports = { play };

if (require.main === module) {
  (async () => {
    const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'tests', 'screenshots'));
    fs.mkdirSync(OUT, { recursive: true });
    const { chromium } = loadPlaywright();
    const browser = await chromium.launch();
    const problems = [];
    const line = await play(browser, { OUT, problems });
    await browser.close();
    console.log(line);
    console.log(`screenshots: ${OUT}`);
    if (problems.length) { console.error('\nPROBLEMS:\n  ' + problems.join('\n  ')); process.exit(1); }
    console.log('the Workshop played through; no console errors or warnings');
  })().catch(e => { console.error(e); process.exit(1); });
}
