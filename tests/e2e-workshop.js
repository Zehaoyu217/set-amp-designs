#!/usr/bin/env node
/* The Workshop, played in a browser from file://.
     node tests/e2e-workshop.js [screenshot-dir]      (tests/e2e.js runs it too, after the rest)
   At 390 px with a finger: a 45 speaker amp from a blank board, part by part. Picking a part lights only the places
   that take it, and the one to try first is on screen; a part put down stays put, and a tap on it opens its card; a stud
   tapped first turns the bin to a shelf with parts that fit; a typed 1.5k reads 1.5 kΩ; switched on, the bench gives its
   figures (no hyphen for a minus, no hum from an ideal lab supply, a highest-voltage line, a regulator's headroom as
   headroom) and the page holds the layout law; the build is still there after leaving the page.
   Switched on (G3): the whole switch-on plays in about 2.5 s the first time and 400 ms after, the bench's run takes
   under 150 ms, the filaments glow, the dock shows a scope and three meters; a 220 Ω cathode resistor typed in while
   it plays fails the 45 on the board and in the top band, and 1.5k clears it.
   At 1280 px with keys only: the same amp, the same figures; + and Shift+PageUp step values; undo and redo; O cycles
   the overlays (voltage on every plot, then back to the parts).
   A 2A3 dragged with the mouse into its socket. Plinth 45 from the library switched on at its recorded points.
   Modes (G4): the start page lists eight missions, the free starts and the sets; a broken link says so. Mission 1 from its
   card: only its bag on the tray; 220 ohms earns no star, a hint lights the valve and takes the third star, Retry gives
   it back, the reference build earns three and offers the next mission; its link opens and scores the same on a phone;
   Keep building sets it against the library's headphone amps; the shelf keeps it, saves to a file, takes it off and
   opens the file again. The Plinth 45 set's card shows par, and Rebuild it opens a board with only its bricks.
   Polish (G5): the home page leads with the first mission and holds the layout law at 1280, 390 and 360 px. Sound is off
   until turned on; the scope is the Listen button (and L, and Shift+L for hum and noise 40 dB louder), its words give
   hum and noise against the tone; on, the sound switch clicks, the mains hum plays at switch-on and the choice is kept.
   A part tuned on a switched-on build at 390 and 360 px stands clear above its card, with at least 40 % of the screen
   left to the board, and the site's own header steps aside while building (the arrow brings it back). After the cold review: a free build's
   next step names the valve the library's own designs of its kind use, and one press picks it; three stars put Next in
   the top band, and the switch goes quiet.
   Second pass (GAME.md section 26): one screen, nothing scrolls the page; a blank breadboard shows the signal path and the
   ghosts of what it needs, and a part in hand lights every place it fits, without moving the socket on the screen; a
   part pointed at says what it would do before it is put down; the slide rule moves the meters; a mission ends on a card
   beside the lit amp; the bin folds; the report opens as a drawer; each set has a picture, on its card and its page.
   No console errors or warnings in any of it.
   Code licence: MIT. */
'use strict';
const path = require('path');
const fs = require('fs');
const { ROOT, BASE, loadPlaywright, watch, LAW, flatBench, shelves } = require('./browser.js');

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
  // the report's own note (how the points were found), not a par table's
  note: (document.querySelector('#ws-more .note') || document.querySelector('#ws-out .note') || {}).textContent || '',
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
  glow: Array.from(document.querySelectorAll('#ws-world .ws-valve .glow')).map(x => +getComputedStyle(x).opacity),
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
    await pg.waitForSelector('#ws-row .ws-kit'); await pg.tap('[data-act="shelves"]'); await pg.waitForSelector('#ws-row .ws-tb');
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
    if (await pg.$('#ws-card:not([hidden])')) problems.push('workshop 390: putting a part down opens its card over the board');
    await tap('#ws-b-bias0-0');
    const sub = await pg.textContent('#ws-card .ws-cn span');
    if (!/^Output bias \(cathode resistor\)$/.test(sub)) problems.push(`workshop 390: the inspector says where the resistor is as "${sub}"`);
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
    await tap('#ws-row [data-bk="resistor"]'); await tap('#ws-b-input-0');
    await pg.fill('#ws-f-value', '100k'); await pg.press('#ws-f-value', 'Enter');
    await tap('#ws-card [data-act="done"]');
    const bl = await blocks(pg); if (bl.length) problems.push('workshop 390: still to do after the last brick: ' + bl.join(' | '));
    const first = await switchOn(pg); taps++;
    await pg.waitForSelector('#ws-out .stat', { state: 'attached', timeout: 10000 }).catch(() => problems.push('workshop 390: switched on, no figures'));
    const ms = Date.now() - t0, o = await outOf(pg), hud = await hudOf(pg);
    if (!(first > 2000 && first < 2900)) problems.push(`workshop 390: the first switch-on settled in ${Math.round(first)} ms, not about 2.5 s`);
    if (!(hud.ms != null && hud.ms < 150)) problems.push(`workshop 390: the bench's run took ${hud.ms} ms, budget 150`);
    if (!hud.glow.length || hud.glow.some(g => !(g > 0.5))) problems.push('workshop 390: the filament does not glow (' + hud.glow.join(', ') + ')');
    if (hud.meters.length !== 3 || hud.meters.some(m => !m.v) || !(hud.meters[0].a > 0) || hud.scope < 40) problems.push('workshop 390: the instruments read ' + JSON.stringify(hud));
    const thd = parseFloat((hud.meters[1] || {}).v);
    if (!(thd > 0.5 && thd < 20)) problems.push(`workshop 390: a 45 at 1 W reads ${(hud.meters[1] || {}).v} of distortion, not a few percent`);
    await switchOff(pg); const again = await switchOn(pg);
    if (!(again > 300 && again < 700)) problems.push(`workshop 390: switched on again, it settled in ${Math.round(again)} ms, not about 400 ms`);
    play.timing = `switch-on ${(first / 1000).toFixed(1)} s, then ${Math.round(again)} ms; the bench's run ${hud.ms} ms`;
    checkOut('workshop 390', o, problems);
    if (!/W.*into 8\sΩ/.test(o.stats[0] || '')) problems.push(`workshop 390: the first figure is not watts into 8 Ω: ${o.stats[0]}`);
    const hum = o.stats.find(s => /hum at the output/i.test(s)) || '';
    if (!/^None/.test(hum)) problems.push(`workshop 390: an ideal lab supply gives hum "${hum}"`);
    await tap('#ws-b-fil0-0'); const spare = await pg.textContent('#ws-card .ws-cs'); await tap('#ws-card [data-act="done"]');
    if (!/V spare/.test(spare)) problems.push(`workshop 390: the Coleman regulator's headroom is not shown as headroom (${spare})`);
    // while it plays: 220 Ω under the 45 fails it, on the board and in the top band; 1.5k clears it
    await tap('#ws-b-bias0-0'); await pg.fill('#ws-f-value', '220'); await pg.press('#ws-f-value', 'Enter');
    const hot = await pg.evaluate(() => {
      const ys = (document.querySelector('#ws-hud polyline').getAttribute('points') || '').split(' ').filter(Boolean).map(p => +p.split(',')[1]);
      let flat = 1, run = 1; for (let i = 1; i < ys.length; i++) { run = Math.abs(ys[i] - ys[i - 1]) < 0.05 ? run + 1 : 1; if (run > flat) flat = run; }
      return { next: document.getElementById('ws-next').textContent, pinned: (document.querySelector('#ws-world .ws-plot[data-key="stage0"] .ws-evw.fail') || {}).textContent || '',
        listed: Array.from(document.querySelectorAll('#ws-out .ws-stress li.fail')).map(l => l.textContent),
        thd: document.querySelector('#ws-hud [data-m="thd"] .ws-mv').textContent, thdHot: document.querySelector('#ws-hud [data-m="thd"]').classList.contains('hot'),
        thdNote: document.querySelector('#ws-hud [data-m="thd"] .ws-mn').textContent, grid: (Array.from(document.querySelectorAll('#ws-out p.calm')).map(p => p.textContent).find(t => /grid draws current/.test(t)) || ''), flat };
    });
    // in plain words on the board and in the line above it, with what cools it; the report keeps the sheet's own words
    if (!/^The 45 is overheating: [\d.]+ W on a plate that takes 9\.9 W\. A bigger cathode resistor cools it\./.test(hot.next) || !/^The 45 is overheating: [\d.]+ W/.test(hot.pinned) || !hot.listed.some(x => /The 45 failed/.test(x))) problems.push('workshop 390: 220 Ω under the 45 shows ' + JSON.stringify(hot));
    // E16: past the clip the meter gives the bench's figure, grid current and all, marked hot; the report says whose grid
    // draws how much, from what
    if (!/^[\d.]+ %$/.test(hot.thd) || !hot.thdHot || !/^past the clip/.test(hot.thdNote) || !/^Past the clip the 45's grid draws current, up to [\d.]+ mA, from the [\d.]+ k?Ω that drives it\./.test(hot.grid))
      problems.push(`workshop 390: driven past its clip, the distortion meter reads "${hot.thd}" (${hot.thdHot ? 'hot' : 'not hot'}, "${hot.thdNote}") and the report says "${hot.grid}"`);
    await pg.screenshot({ path: path.join(OUT, 'phone390-workshop-fail.png') });
    await pg.fill('#ws-f-value', '1.5k'); await pg.press('#ws-f-value', 'Enter');
    if (await pg.$('#ws-world .ws-evw.fail')) problems.push('workshop 390: back on 1.5 kΩ, a failure is still pinned');
    await pg.screenshot({ path: path.join(OUT, 'phone390-workshop-on.png') });
    const law = await pg.evaluate(LAW);
    if (law.length) problems.push('workshop 390 (switched on): ' + law.join('; '));
    await pg.screenshot({ path: path.join(OUT, 'phone390-workshop-on-full.png'), fullPage: true });
    // the build stays when the page is left: the front page offers it, and the Workshop opens on it as it was
    await pg.goto(BASE + '?still=0.3#/'); await pg.waitForSelector('.hm-hero');
    const offer = await pg.evaluate(() => (document.querySelector('.hm-hero .btns a.primary') || {}).textContent); if (offer !== 'Continue: My amplifier') problems.push(`workshop 390: the front page offers "${offer}"`);
    await pg.goto(BASE + '?still=0.3#/workshop'); await pg.waitForSelector('#ws-world .ws-plot', { timeout: 5000 });
    const back = await pg.evaluate(() => App.workshop.state().rec.stages.map(s => s.tube).join()); if (back !== '45') problems.push(`workshop 390: the build came back with valves "${back}"`);
    if (errs.length) problems.push('workshop 390: ' + errs.join(' | '));
    said.push(play.timing);
    said.push(`a 45 amp in ${taps} taps at 390 px (${(ms / 1000).toFixed(1)} s): ${(o.stats[0] || '').replace(/most before clipping.*/i, '').replace(/^([−\d.]+)/, '$1 ').trim()} before clipping`);
    play.first = o.stats[0];
    await pg.close();
  }

  // ---------------------------------------------------------------- 1280 px, by keys only
  {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errs = watch(pg);
    await pg.goto(BASE + '?still=0.3#/workshop?new=speaker');
    await shelves(pg);
    let keys = 0;
    const k = async key => { await pg.keyboard.press(key); keys++; };
    const active = () => pg.evaluate(() => { const a = document.activeElement; return a ? a.id || a.getAttribute('data-bk') || a.tagName : ''; });
    const toShelf = async id => {
      await pg.focus('#ws-shelves [aria-selected="true"]');
      for (let i = 0; i < 9 && (await pg.evaluate(() => document.querySelector('#ws-shelves [aria-selected="true"]').getAttribute('data-shelf'))) !== id; i++) await k('ArrowRight');
      await k('Tab');
    };
    const typeTo = async s => { await pg.keyboard.type(s); keys += s.length; };
    const arrowTo = async id => { for (let i = 0; i < 30 && (await active()) !== id; i++) await k('ArrowRight'); if ((await active()) !== id) problems.push('workshop keys: could not reach ' + id + ' (at ' + await active() + ')'); };
    await toShelf('valves'); await typeTo('45');
    if ((await active()) !== 'valve:45') problems.push('workshop keys: typing 45 on the valve shelf lands on ' + await active());
    await k('Enter');
    if ((await active()) !== 'ws-s-stage0-valve') problems.push('workshop keys: picking the 45 put the focus on ' + await active() + ', not its socket');
    await arrowTo('ws-s-stage0-valve'); await k('Enter'); await k('Escape');
    await toShelf('resistors'); await k('Enter'); await arrowTo('ws-s-bias0-cathode'); await k('Enter'); await k('Enter');   // put it down, then open its card
    for (let i = 0; i < 2; i++) await k('+');   // two steps of the series at a time: 1, 1.2, 1.5
    const rk = await pg.inputValue('#ws-f-value');
    if (rk !== '1.5 kΩ') problems.push(`workshop keys: the cathode resistor after two + reads "${rk}"`);
    await k('Escape');
    await toShelf('capacitors'); await k('Enter'); await arrowTo('ws-s-bias0-cathode'); await k('Enter'); await k('Escape');
    await toShelf('magnetics'); await typeTo('out'); await k('Enter'); await arrowTo('ws-s-plate0-plate'); await k('Enter'); await k('Escape');
    await toShelf('boards'); await typeTo('cole'); await k('Enter'); await arrowTo('ws-s-fil0-board'); await k('Enter'); await k('Escape');
    await pg.waitForTimeout(800); await typeTo('lab'); await k('Enter'); await arrowTo('ws-s-bplus-board'); await k('Enter'); await k('Escape');
    await toShelf('resistors'); await k('Enter'); await arrowTo('ws-s-input-in'); await k('Enter'); await k('Enter');
    await k('Shift+PageUp'); await k('Shift+PageUp');
    const rg = await pg.inputValue('#ws-f-value');
    if (rg !== '100 kΩ') problems.push(`workshop keys: the grid resistor after two Shift+PageUp reads "${rg}"`);
    const bl = await blocks(pg); if (bl.length) problems.push('workshop keys: still to do after the last brick: ' + bl.join(' | '));
    await k('p');
    await pg.waitForSelector('#ws-out .stat', { state: 'attached', timeout: 10000 }).catch(() => problems.push('workshop keys: P showed no figures'));
    await pg.waitForSelector('#ws-world.on', { timeout: 5000 }).catch(() => problems.push('workshop keys: P never settled'));
    const o = await outOf(pg);
    checkOut('workshop keys', o, problems);
    if (o.stats[0] !== play.first) problems.push(`workshop keys: the same amp gives "${o.stats[0]}" by keys and "${play.first}" by taps`);
    await pg.screenshot({ path: path.join(OUT, 'workshop-keys-on.png'), fullPage: true });
    await k('o');
    const ov = await pg.evaluate(() => ({ on: (document.querySelector('#ws-lens [data-ov][aria-pressed="true"]') || {}).textContent, chips: Array.from(document.querySelectorAll('#ws-world .ws-ov')).map(c => c.textContent) }));
    if (ov.on !== 'Voltage' || ov.chips.length < 3) problems.push('workshop keys: O shows ' + JSON.stringify(ov));
    await pg.screenshot({ path: path.join(OUT, 'workshop-overlay-voltage.png') });
    for (let i = 0; i < 5; i++) await k('o');
    if ((await pg.$$('#ws-world .ws-ov')).length) problems.push('workshop keys: six presses of O do not come back to the parts');
    const law = await pg.evaluate(LAW);
    if (law.length) problems.push('workshop keys (switched on): ' + law.join('; '));
    await k('Control+z');
    // the grid resistor as the build holds it (switching on closes the card)
    const rgOf = () => pg.evaluate(() => { const i = App.workshop.state().rec.input; return i && i.params ? i.params.r_ohm : null; });
    const undone = await rgOf();
    await k('Control+Shift+z');
    const redone = await rgOf();
    if (undone === 1e5 || redone !== 1e5) problems.push(`workshop keys: undo gave "${undone}", redo "${redone}", from "${rg}"`);
    if (errs.length) problems.push('workshop keys: ' + errs.join(' | '));
    said.push(`the same by ${keys} keys at 1280 px`);
    await pg.close();
  }

  // ---------------------------------------------------------------- a drag with the mouse
  {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errs = watch(pg);
    await pg.goto(BASE + '?still=0.3#/workshop?new=speaker');
    await shelves(pg);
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
    await pg.waitForSelector('#ws-out .stat', { state: 'attached', timeout: 10000 }).catch(() => problems.push('workshop Plinth 45: switched on, no figures'));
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
  // ---------------------------------------------------------------- G4: a mission for its stars, a hint, a link, the shelf, a set
  {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errs = watch(pg);
    const scoreOf = p => p.evaluate(() => {
      const s = document.querySelector('#ws-out .ws-score'); if (!s) return null;
      return { head: s.querySelector('h2').textContent, lit: s.querySelectorAll('h2 .ws-star.on').length, best: (s.querySelector('.ws-new') || {}).textContent || '',
        rows: Array.from(s.querySelectorAll('.ws-stars li')).map(l => l.className + ': ' + l.textContent), acts: Array.from(s.querySelectorAll('.btns .btn')).map(b => b.textContent),
        chips: Array.from(document.querySelectorAll('#ws-top .ws-goals li')).map(l => l.className) };
    });
    const put = async (bk, stud) => {
      if (await pg.$('#ws-card [data-act="done"]')) await pg.click('#ws-card [data-act="done"]');
      await pg.click(`#ws-row [data-bk="${bk}"]`); await pg.click(stud);
    };
    const routed = (sel, words) => pg.waitForFunction(([s, w]) => { const e = document.querySelector(s); return !!e && e.textContent === w; }, [sel, words], { timeout: 5000 }).then(() => true, () => false);
    await pg.goto(BASE + '?still=0.3#/workshop/missions');
    await pg.waitForSelector('.ws-missions');
    const land = await pg.evaluate(() => ({
      missions: Array.from(document.querySelectorAll('.ws-missions .ws-mtx b')).map(b => b.textContent), next: (document.querySelector('.ws-ms.next .ws-mtx b') || {}).textContent,
      starts: document.querySelectorAll('.ws-starts > *').length, sets: document.querySelectorAll('.ws-sets .ws-set').length, heads: Array.from(document.querySelectorAll('.ws-sec h2')).map(h => h.textContent) }));
    if (land.missions.length !== 8 || land.next !== 'First light' || land.starts || land.sets < 9 || land.heads.length !== 3) problems.push('workshop G4: the page of missions shows ' + JSON.stringify(land));
    // a link that holds no build says so on the start page
    await pg.goto(BASE + '?still=0.3#/workshop?b=not-a-build');
    if (!(await routed('.ws-hero [role="alert"]', 'That link does not hold a build this page can read.'))) problems.push('workshop G4: a broken link does not say so on the start page');

    // mission 1: its card, then a board with only its bag
    await pg.goto(BASE + '?still=0.3#/workshop?mission=first-light');
    if (!(await routed('.ws-ready h1', 'First light'))) problems.push('workshop G4: no card for mission 1');
    const card = await pg.evaluate(() => ({ stars: document.querySelectorAll('.ws-ready .ws-stars li').length, bag: document.querySelectorAll('.ws-ready .ws-bag li').length, go: (document.querySelector('.ws-ready .btn.primary') || {}).textContent }));
    if (card.stars !== 3 || card.bag !== 7 || card.go !== 'Start') problems.push('workshop G4: the card for mission 1 shows ' + JSON.stringify(card));
    await pg.click('.ws-ready .btn.primary');
    await pg.waitForSelector('#ws-row .ws-tb');
    const top = await pg.evaluate(() => ({ kind: document.querySelector('#ws-top .ws-kind').textContent, chips: document.querySelectorAll('#ws-top .ws-goals li').length,
      tabs: Array.from(document.querySelectorAll('#ws-shelves [role=tab]')).map(t => t.textContent).join(), bricks: Array.from(document.querySelectorAll('#ws-row .ws-tb')).map(b => b.dataset.bk).join() }));
    if (!/^Mission 1 of 8: /.test(top.kind) || top.chips !== 3 || top.tabs !== 'The bag' || top.bricks !== 'bag:0,bag:1,bag:2,bag:3,bag:4,bag:5,bag:6') problems.push('workshop G4: mission 1 opens with ' + JSON.stringify(top));
    // switched on too soon, it says what is missing where the player looks
    await pg.click('#ws-on');
    const soon = await pg.evaluate(() => (document.querySelector('#ws-coach.nudge') || {}).textContent || '');
    if (!/^Not yet: /.test(soon)) problems.push('workshop playtest: switched on too soon, the line above the board reads "' + soon + '"');
    // 220 ohms under the 45 smokes it: no stars, all three chips missed. A resistor in hand never glows on the volume
    // control: a part is not offered where it would undo what works
    await put('bag:0', '#ws-s-stage0-valve'); await put('bag:1', '#ws-s-fil0-board'); await put('bag:2', '#ws-s-plate0-plate');
    await pg.click('#ws-row [data-bk="bag:3"]');
    const trap = await pg.evaluate(() => ({ lit: Array.from(document.querySelectorAll('#ws-world .lit')).map(e => e.dataset.key + '.' + e.dataset.stud), sug: (document.querySelector('#ws-world .lit.sug') || { dataset: {} }).dataset.key }));
    if (trap.lit.some(x => /^input|^bplus/.test(x)) || trap.sug !== 'bias0') problems.push('workshop playtest: a resistor in hand glows on ' + trap.lit.join(' ') + ', first ' + trap.sug);
    await pg.click('#ws-s-bias0-cathode');
    const bl = await blocks(pg); if (bl.length) problems.push('workshop G4 mission 1: still to do: ' + bl.join(' | '));
    await switchOn(pg);
    await pg.waitForSelector('#ws-out .ws-score', { state: 'attached', timeout: 10000 }).catch(() => {});
    if (await pg.isVisible('#ws-result')) problems.push('workshop playtest: a failure brings up the result card over the board');
    const s0 = await scoreOf(pg);
    if (!s0 || s0.head !== 'No stars yet' || s0.lit || s0.chips.map(c => c.split(' ')[0]).join() !== 'miss,miss,miss') problems.push('workshop G4 mission 1: 220 Ω scores ' + JSON.stringify(s0));
    // a hint lights the place that matters and costs the third star
    await pg.click('#ws-hint');
    await pg.waitForFunction(() => /^Hint: /.test(document.getElementById('ws-alert').textContent), null, { timeout: 3000 }).catch(() => {});
    const hn = await pg.evaluate(() => ({ lit: Array.from(document.querySelectorAll('#ws-world .hint')).map(e => e.dataset.key).join(), used: (document.querySelector('#ws-top .btn[disabled]') || {}).textContent, said: document.getElementById('ws-alert').textContent }));
    if (hn.lit !== 'stage0' || hn.used !== 'Hint used' || !/^Hint: .*The 45 failed/.test(hn.said)) problems.push('workshop G4 mission 1: the hint shows ' + JSON.stringify(hn));
    // put right without a retry: two stars, the third taken by the hint
    if (await pg.$('#ws-card [data-act="done"]')) await pg.click('#ws-card [data-act="done"]');
    // a resistor dropped on a resistor takes its place
    await pg.click('#ws-row [data-bk="bag:5"]'); await pg.click('#ws-b-bias0-0');
    const swap = await pg.evaluate(() => { const b = App.workshop.state().rec.stages[0].bias; return b && b.params ? b.params.r_ohm : JSON.stringify(b); });
    if (swap !== 1800) problems.push('workshop playtest: 1.8 kΩ dropped on 220 Ω leaves ' + swap);
    const left = await pg.evaluate(() => (document.getElementById('ws-coach') || {}).textContent || '');
    if (!/Still in the bag: cathode capacitor/.test(left)) problems.push('workshop playtest: with the capacitor still in the bag the line reads "' + left + '"');
    await put('bag:6', '#ws-s-bias0-cathode');
    await routed('#ws-out .ws-score h2', 'Two stars');
    const s1 = await scoreOf(pg);
    if (!s1 || s1.head !== 'Two stars' || !/the hint took it/.test(s1.rows[2] || '')) problems.push('workshop G4 mission 1: put right after a hint, it scores ' + JSON.stringify(s1));
    // Retry: the mission's own start, the hint back
    await pg.click('#ws-top [data-act="report"]'); await pg.click('#ws-out [data-act="retry"]');
    await pg.waitForSelector('#ws-hint', { timeout: 3000 }).catch(() => problems.push('workshop G4 mission 1: Retry does not give the hint back'));
    const tubes = await pg.evaluate(() => App.workshop.state().rec.stages.filter(s => s.tube).length);
    if (tubes) problems.push('workshop G4 mission 1: Retry left ' + tubes + ' valve(s) on the board');
    // the reference build: three stars, a new best, the next mission offered
    await put('bag:0', '#ws-s-stage0-valve'); await put('bag:1', '#ws-s-fil0-board'); await put('bag:2', '#ws-s-plate0-plate'); await put('bag:5', '#ws-s-bias0-cathode'); await put('bag:6', '#ws-s-bias0-cathode');
    if (await pg.$('#ws-card [data-act="done"]')) await pg.click('#ws-card [data-act="done"]');
    await switchOn(pg);
    await pg.waitForSelector('#ws-out .ws-score', { state: 'attached', timeout: 10000 }).catch(() => {});
    const s3 = await scoreOf(pg);
    if (!s3 || s3.head !== 'Three stars' || s3.lit !== 3 || !/^A new best/.test(s3.best) || s3.acts[0] !== 'Next: Speaker') problems.push('workshop G4 mission 1: its reference build scores ' + JSON.stringify(s3));
    // the moment: once the switch-on settles, only the star just won (the third; two were kept) lights with a pop, and the
    // status line says the new best first
    const won = await pg.evaluate(() => ({ pop: Array.from(document.querySelectorAll('#ws-top .ws-goals li')).map(l => l.classList.contains('pop') ? 1 : 0).join(''),
      best: (document.querySelector('#ws-next .ws-best') || {}).textContent || '' }));
    if (won.pop !== '001' || won.best !== 'Three stars, a new best.') problems.push('workshop G5: a new best shows as ' + JSON.stringify(won));
    // G5: the way on is in the top band too, beside the board; on, the switch is quiet and brass is left for Next
    const top3 = await pg.evaluate(() => ({ next: (document.querySelector('#ws-next a.btn.primary') || {}).textContent || '', on: getComputedStyle(document.getElementById('ws-on')).backgroundColor }));
    if (top3.next !== 'Next: Speaker' || top3.on === 'rgb(196, 157, 92)') problems.push('workshop G5: after three stars the top band reads ' + JSON.stringify(top3));
    let law = await pg.evaluate(LAW); if (law.length) problems.push('workshop G4 mission 1 (three stars): ' + law.join('; '));
    await pg.screenshot({ path: path.join(OUT, 'workshop-mission-stars.png'), fullPage: true });
    // the result stands beside the amp it judges, not over it, and says only what is still missing
    const rc = await pg.evaluate(() => { const c = document.getElementById('ws-result'), v = document.querySelector('#ws-world .ws-valve').getBoundingClientRect(), r = c.getBoundingClientRect(); return { on: !c.hidden, head: (c.querySelector('h2') || {}).textContent, rows: c.querySelectorAll('.ws-stars li').length, over: r.left < v.right && r.top < v.bottom && r.bottom > v.top }; });
    if (!rc.on || rc.head !== 'Three stars' || rc.rows || rc.over) problems.push('workshop result card: ' + JSON.stringify(rc));
    // a link, then the shelf
    await pg.click('#ws-result [data-act="share"]');
    const url = await pg.inputValue('#ws-link-url-r');
    if (!(url.length < 2000) || !/#\/workshop\?b=/.test(url)) problems.push(`workshop G4: the share link runs ${url.length} characters`);
    await pg.click('#ws-result [data-act="keep"]');
    const kept = await pg.evaluate(() => { try { return JSON.parse(localStorage.getItem('set-amp.shelf.v1')); } catch (e) { return null; } });
    if (!kept || kept.amps.length !== 1 || !kept.missions['first-light'] || kept.missions['first-light'].stars !== 3 || !kept.lit['45']) problems.push('workshop G4: the shelf holds ' + JSON.stringify(kept));
    // keep building: every shelf opens, and the build stands against the library's headphone amps
    await pg.click('#ws-result [data-act="free"]');
    await routed('#ws-out .ws-par h2', 'Against the library');
    const fr = await pg.evaluate(() => ({ tabs: document.querySelectorAll('#ws-shelves [role=tab]').length, chips: document.querySelectorAll('#ws-top .ws-goals li').length,
      par: (document.querySelector('#ws-out .ws-par h2') || {}).textContent, rows: Array.from(document.querySelectorAll('#ws-out .ws-par tbody th')).map(t => t.textContent) }));
    if (fr.tabs < 5 || fr.chips || fr.par !== 'Against the library' || fr.rows[0] !== 'This build' || !fr.rows.includes('Plinth 45')) problems.push('workshop G4: Keep building shows ' + JSON.stringify(fr));
    // the link opens the same mission and build on a phone, where it scores the same
    {
      const ph = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const e2 = watch(ph);
      await ph.goto(url);
      await ph.waitForSelector('#ws-row .ws-tb');
      const sh = await ph.evaluate(() => ({ kind: document.querySelector('#ws-top .ws-kind').textContent, tubes: App.workshop.state().rec.stages.map(s => s.tube).join(), blocks: document.querySelectorAll('#ws-rep li[data-level="block"]').length }));
      if (!/^Mission 1 of 8/.test(sh.kind) || sh.tubes !== '45' || sh.blocks) problems.push('workshop G4: the link opens ' + JSON.stringify(sh));
      await switchOn(ph);
      await ph.waitForSelector('#ws-out .ws-score', { state: 'attached', timeout: 10000 }).catch(() => {});
      const s4 = await scoreOf(ph);
      if (!s4 || s4.head !== 'Three stars') problems.push('workshop G4: the linked build scores ' + JSON.stringify(s4 && s4.head) + ' on a phone');
      law = await ph.evaluate(LAW); if (law.length) problems.push('workshop G4 link at 390 px: ' + law.join('; '));
      // the result and the analyser take turns beside the amplifier
      await ph.waitForSelector('#ws-result:not([hidden])', { timeout: 5000 }).catch(() => problems.push('workshop G4 link: no result card')); await ph.evaluate(() => document.querySelector('.m-thd .ws-mo').click()); const turn = await ph.evaluate(() => [document.getElementById('ws-result').hidden, document.getElementById('ws-an').hidden].join()); if (turn !== 'true,false') problems.push('workshop G4 link: with the analyser open the result is ' + turn);
      if (e2.length) problems.push('workshop G4 link: ' + e2.join(' | '));
      await ph.close();
    }
    // a set: the card shows par; Rebuild it opens a board with no valves and only the design's bricks, and no hint
    await pg.goto(BASE + '?still=0.3#/workshop?set=plinth-45');
    if (!(await routed('.ws-ready h1', 'Plinth 45'))) problems.push('workshop G4: no card for the Plinth 45 set');
    const sc = await pg.evaluate(() => ({ stats: document.querySelectorAll('.ws-ready .stat').length, stars: Array.from(document.querySelectorAll('.ws-ready .ws-stars li')).map(l => l.textContent), bricks: document.querySelectorAll('.ws-ready .ws-bag li').length }));
    if (sc.stats < 3 || sc.stars.length !== 3 || !/^Par: /.test(sc.stars[1] || '') || sc.bricks < 10) problems.push('workshop G4: the Plinth 45 card shows ' + JSON.stringify(sc));
    law = await pg.evaluate(LAW); if (law.length) problems.push('workshop G4 set card: ' + law.join('; '));
    await pg.click('.ws-ready .btn.primary');
    await pg.waitForSelector('#ws-row .ws-tb');
    const sb = await pg.evaluate(() => ({ kind: document.querySelector('#ws-top .ws-kind').textContent, tabs: Array.from(document.querySelectorAll('#ws-shelves [role=tab]')).map(t => t.textContent).join(),
      tubes: App.workshop.state().rec.stages.filter(s => s.tube).length, hint: !!document.getElementById('ws-hint'), chips: document.querySelectorAll('#ws-top .ws-goals li').length }));
    if (sb.kind !== 'Set: rebuild it from its own bricks' || sb.tabs !== 'Its bricks' || sb.tubes || sb.hint || sb.chips !== 3) problems.push('workshop G4: Rebuild it opens ' + JSON.stringify(sb));
    // the start page: three stars on mission 1, the next one marked, the amp on the shelf; saved to a file, taken off, opened again
    await pg.goto(BASE + '?still=0.3#/workshop/missions');
    await pg.waitForSelector('.ws-amps li', { timeout: 5000 }).catch(() => problems.push('workshop G4: the kept amp is not on the shelf'));
    const ls = await pg.evaluate(() => ({ m1: document.querySelector('.ws-missions li:first-child .ws-sr').getAttribute('aria-label'), next: (document.querySelector('.ws-ms.next .ws-mtx b') || {}).textContent, amps: document.querySelectorAll('.ws-amps li').length }));
    const name1 = await pg.evaluate(() => { const li = document.querySelector('.ws-amps li'), b = li && li.querySelector('.ws-an b'), r = b && b.getBoundingClientRect(), q = li && li.getBoundingClientRect(); return !!r && r.height > 10 && r.top >= q.top && r.bottom <= q.bottom; }); if (!name1) problems.push('workshop G4: the shelf does not show the kept amp\'s name');
    if (ls.m1 !== '3 of 3 stars' || ls.next !== 'Speaker' || ls.amps !== 1) problems.push('workshop G4: after mission 1 the start page shows ' + JSON.stringify(ls));
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-act="export"]')]);
    const chunks = []; for await (const c of await dl.createReadStream()) chunks.push(c);
    const text = Buffer.concat(chunks).toString('utf8'); let saved = null; try { saved = JSON.parse(text); } catch (e) { saved = null; }
    if (!saved || saved.kind !== 'set-amp shelf' || saved.shelf.amps.length !== 1) problems.push('workshop G4: the shelf file reads ' + text.slice(0, 120));
    await pg.click('.ws-amps [data-drop]');
    await pg.waitForFunction(() => !document.querySelector('.ws-amps li'), null, { timeout: 3000 }).catch(() => problems.push('workshop G4: Take off left the amp on the shelf'));
    await pg.setInputFiles('#ws-open-file', { name: 'set-amp-shelf.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await pg.waitForFunction(() => document.querySelectorAll('.ws-amps li').length === 1, null, { timeout: 3000 }).catch(() => problems.push('workshop G4: opening the shelf file did not bring the amp back'));
    law = await pg.evaluate(LAW); if (law.length) problems.push('workshop G4 start page: ' + law.join('; '));
    await pg.screenshot({ path: path.join(OUT, 'workshop-start.png'), fullPage: true });
    if (errs.length) problems.push('workshop G4: ' + errs.join(' | '));
    said.push('mission 1 for three stars (220 Ω none, a hint takes the third, Retry gives it back), its link scored again on a phone, the shelf saved, taken off and opened, a set card and its board');
    await pg.close();
  }
  // ---------------------------------------------------------------- G5: the home leads with the game; sound and Listen; a phone's dock
  {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errs = watch(pg);
    await pg.goto(BASE + '?still=0.3#/');
    await pg.waitForSelector('.hm-hero h1');
    const hero = await pg.evaluate(() => {
      const h = document.querySelector('.hm-hero'), a = h.querySelector('.btns a.primary'), art = h.querySelector('.hm-art');
      return { h1: h.querySelector('h1').textContent, go: a ? a.textContent : '', href: a ? a.getAttribute('href') : '', art: !!(art && art.querySelector('img.amp[src="assets/amps/plinth-45.webp"]')), hidden: art ? art.getAttribute('aria-hidden') : null, h1s: document.querySelectorAll('main h1').length };
    });
    if (hero.h1 !== 'Build a valve amp, from its output valve back' || hero.go !== 'Start building' || hero.href !== '#/workshop' || !hero.art || hero.hidden !== 'true' || hero.h1s !== 1)
      problems.push('home: the hero reads ' + JSON.stringify(hero));
    for (const w of [1280, 390, 360]) {
      if (w !== 1280) await pg.setViewportSize({ width: w, height: w === 390 ? 844 : 740 });
      const law = await pg.evaluate(LAW); if (law.length) problems.push(`home at ${w} px: ${law.join('; ')}`);
    }
    await pg.screenshot({ path: path.join(OUT, 'home-360.png') });
    await pg.setViewportSize({ width: 1280, height: 900 });
    await pg.screenshot({ path: path.join(OUT, 'home-1280.png') });
    // a row of output valves to begin with, each with its watts and a way in; and the first mission further down
    const line = await pg.evaluate(() => [...document.querySelectorAll('.ws-lineup a')].map(a => [a.getAttribute('href'), a.querySelector('b').textContent, a.lastElementChild.textContent].join(' ')));
    if (line.length !== 8 || !line.includes('#/workshop?valve=300b 300B 7.3 W') || line.some(x => !/ [\d.]+ W$/.test(x))) problems.push('home: the output valves to begin with read ' + JSON.stringify(line));
    await pg.click('.ws-ms');
    await pg.waitForFunction(() => { const e = document.querySelector('.ws-ready h1'); return !!e && e.textContent === 'First light'; }, null, { timeout: 5000 })
      .catch(() => problems.push('home: the first mission did not open its card'));
    await pg.goto(BASE + '?still=0.3#/'); await pg.waitForSelector('.hm-hero h1'); await pg.click('.hm-hero .btns a.primary');
    await pg.waitForSelector('#ws-row .ws-kit', { timeout: 5000 }).catch(() => problems.push('home: Start building did not open the bench'));

    // a free build with no valve yet: the next step names the valve the library's own designs of its kind use (every one of
    // them where several are used as often, our own design's first), and one press picks it, lighting the socket
    for (const kind of ['speaker', 'headphone']) {
      await pg.goto(BASE + '?still=0.3#/workshop?new=' + kind); await shelves(pg);
      await pg.waitForSelector('#ws-next [data-pick]');
      const want = await pg.evaluate(k => {
        const n = {}, own = {}, ds = SET_DATA.designs.filter(d => d.type === (k === 'speaker' ? 'power' : 'headphone'));
        ds.forEach(d => { const t = d.stages.filter(x => x.tube).pop().tube; n[t] = (n[t] || 0) + 1; if (d.ours) own[t] = true; });
        const top = Math.max(...Object.values(n)), lead = Object.keys(n).filter(t => n[t] === top);
        return { names: lead.map(t => App.tubeShort(t)), picks: (lead.some(t => own[t]) ? lead.filter(t => own[t]) : lead).map(t => 'valve:' + t), one: lead.length === 1, many: Object.keys(n).length > 1 };
      }, kind);
      const t = await pg.evaluate(() => ({ next: document.getElementById('ws-next').textContent, pick: document.querySelector('#ws-next [data-pick]').getAttribute('data-pick') }));
      const said = want.names.slice(0, 4).every(x => t.next.includes('the ' + x)) && /The library's (speaker|headphone) amps? uses? the /.test(t.next) && / most\./.test(t.next) === (want.one && want.many);
      if (!said || !want.picks.includes(t.pick)) problems.push(`workshop G5: a free ${kind} amp's next step reads ` + JSON.stringify(t) + ', wanted ' + JSON.stringify(want));
      await pg.click('#ws-next [data-pick]');
      const held = await pg.evaluate(() => { const h = document.querySelector('#ws-row .ws-tb[aria-pressed="true"]'); return { bk: h ? h.getAttribute('data-bk') : null, lit: document.querySelectorAll('#ws-world .ws-sock.lit').length }; });
      if (held.bk !== t.pick || held.lit < 1) problems.push(`workshop G5: picking the ${kind} amp's valve holds ` + JSON.stringify(held));
    }
    // the tray keeps its place when a brick far along the row is picked (it is drawn afresh with every pick)
    await pg.goto(BASE + '?still=0.3#/workshop?design=jelabs-srpp-2a3');
    await pg.waitForSelector('#ws-world .ws-plot');
    const kept = await pg.evaluate(() => { const e = document.querySelector('#ws-row [data-bk="top-valve"]'); e.scrollIntoView({ block: 'nearest', inline: 'center' }); const was = document.getElementById('ws-row').scrollLeft; e.click(); return [was, document.getElementById('ws-row').scrollLeft]; });
    if (!(kept[0] > 500) || Math.abs(kept[1] - kept[0]) > 2) problems.push('workshop: the tray moved when a brick was picked: ' + kept.join(' to '));
    // E24: the heater winding carries the lift the SRPP's top cathode needs, and shows it on its card
    await pg.keyboard.press('Escape');
    await pg.evaluate(() => { const b = [...document.querySelectorAll('#ws-world [data-key="heater"]')].find(x => /winding/i.test(x.getAttribute('aria-label') || '')); if (b) b.click(); });
    const lift = await pg.evaluate(() => { const i = document.getElementById('ws-f-lift_v'); return i ? i.value : null; });
    if (lift !== '80 V') problems.push('workshop: the heaters\' lift on the card reads ' + lift);
    // E25: a parafeed output by clicks. The transformer comes off a 45's plate and a choke goes on; the coupling behind it
    // opens up and asks for a capacitor, then for a transformer; its card has the primary, the taps and the cold end
    await pg.goto(BASE + '?still=0.3#/workshop?design=jelabs-45-se');
    await pg.waitForSelector('#ws-b-plate1-0');
    const say = () => pg.evaluate(() => ({ line: document.getElementById('ws-coach').innerText, caps: [...document.querySelectorAll('#ws-world .ws-sock .ws-cap')].map(e => e.textContent), sug: (document.querySelector('#ws-world .lit.sug') || { id: '' }).id }));
    const take = async (shelf, bk) => { await pg.click('#ws-tab-' + shelf); await pg.evaluate(b => { const e = document.querySelector(`#ws-row [data-bk="${b}"]`); e.scrollIntoView({ block: 'nearest', inline: 'center' }); e.click(); }, bk); };
    await pg.click('#ws-b-plate1-0'); await pg.click('#ws-card [data-act="remove"]');
    await take('magnetics', 'choke'); await pg.click('#ws-s-plate1-plate');
    let pf = await say(); if (!/after a capacitor here \(parafeed\), or on the plate itself/.test(pf.line) || pf.caps.join() !== 'Parafeed capacitor') problems.push('workshop E25: with a choke on the output plate: ' + JSON.stringify(pf));
    await take('capacitors', 'capacitor'); pf = await say(); if (pf.sug !== 'ws-s-couple1-in') problems.push('workshop E25: a capacitor in hand is offered first at ' + pf.sug);
    await pg.click('#ws-s-couple1-in'); pf = await say(); if (!/wants an output transformer after it/.test(pf.line) || pf.caps.join() !== 'Output transformer') problems.push('workshop E25: with the capacitor in: ' + JSON.stringify(pf));
    await take('magnetics', 'output-transformer'); pf = await say(); if (pf.sug !== 'ws-s-couple1-grid') problems.push('workshop E25: a transformer in hand is offered first at ' + pf.sug);
    await pg.click('#ws-s-couple1-grid'); pf = await say(); if (!/^Ready\./.test(pf.line)) problems.push('workshop E25: the parafeed output is not ready: ' + JSON.stringify(pf));
    await pg.click('#ws-b-couple1-1');
    const card5 = () => pg.evaluate(() => { const v = id => { const e = document.getElementById(id); return e ? e.options[e.selectedIndex].textContent : null; }; return [v('ws-f-zp_ohm'), v('ws-f-set'), v('ws-f-to'), !!document.getElementById('ws-f-rating')].join(' | '); });
    if (await card5() !== '3.5 kΩ | speaker: 4, 8, 16 Ω | to ground | false') problems.push('workshop E25: the transformer\'s card reads ' + await card5());
    await pg.selectOption('#ws-f-to', { label: 'back to the cathode' }); await pg.selectOption('#ws-f-zp_ohm', { label: '5 kΩ' });
    const par5 = await pg.evaluate(() => { const c = App.workshop.state().rec.stages[1].couple; return [c.use, c.params.to, c.params.ratio, c.params.tap].join(' '); });
    if (await card5() !== '5 kΩ | speaker: 4, 8, 16 Ω | back to the cathode | false' || par5 !== 'parafeed-output cathode 25 8') problems.push('workshop E25: a 5 kΩ primary back on the cathode leaves ' + await card5() + ', ' + par5);
    await switchOn(pg);
    const on5 = await pg.evaluate(() => { const L = App.workshop.live(); return L && !L.error ? L.e.res.maxOut.p : JSON.stringify(L && L.error); });
    if (!(on5 > 1.2 && on5 < 2.6)) problems.push('workshop E25: the parafeed 45 gives ' + on5 + ' W');
    await pg.screenshot({ path: path.join(OUT, 'workshop-parafeed.png') });
    // E26: a second capacitor on the output cathode goes up to the feed. It is offered there, by that name, and not under the
    // driver's plate resistor; its card says which way each goes, and one left alone has the choice
    await pg.goto(BASE + '?still=0.3#/workshop?design=jelabs-45-se');
    await pg.waitForSelector('#ws-b-bias1-1');
    const bias6 = () => pg.evaluate(() => JSON.stringify(App.workshop.state().rec.stages[1].bias.params));
    await take('capacitors', 'capacitor');
    const lit6 = await pg.evaluate(() => [...document.querySelectorAll('#ws-world .ws-sock.lit')].filter(e => /^ws-s-bias/.test(e.id)).map(e => e.id + ': ' + e.querySelector('.ws-cap').textContent).join());
    if (lit6 !== 'ws-s-bias1-cathode: Up to the feed') problems.push('workshop E26: a capacitor in hand is offered at the cathodes as ' + lit6);
    await pg.click('#ws-s-bias1-cathode');
    if (await bias6() !== '{"r_ohm":1500,"c_uF":100,"c_up_uF":100}') problems.push('workshop E26: the second capacitor leaves ' + await bias6());
    await pg.click('#ws-b-bias1-2');
    const card6 = () => pg.evaluate(() => { const t = document.getElementById('ws-f-to'); return (t ? t.options[t.selectedIndex].textContent : 'no choice') + ' | ' + [...document.querySelectorAll('#ws-card .ws-hint')].map(e => e.textContent).join(' '); });
    if (!/^no choice \| This one goes up to the stage's feed, the other to ground\./.test(await card6())) problems.push('workshop E26: its card reads ' + await card6());
    await pg.click('#ws-b-bias1-1'); await pg.click('#ws-card [data-act="remove"]'); await pg.click('#ws-b-bias1-1');
    if (!/^up to the feed \(ultrapath\) \|/.test(await card6()) || await bias6() !== '{"r_ohm":1500,"c_uF":100,"c_to":"feed"}') problems.push('workshop E26: the one left reads ' + await card6() + ', ' + await bias6());
    await switchOn(pg);
    const hum6 = () => pg.evaluate(() => { const L = App.workshop.live(); return L && !L.error ? 1e3 * L.e.tree.hum.bplus_rms : null; }), up6 = await hum6(); await pg.click('#ws-b-bias1-1');
    await pg.selectOption('#ws-f-to', { label: 'to ground' }); const down6 = await hum6();
    if (!(up6 > 3 * down6) || !(down6 > 0)) problems.push(`workshop E26: B+ hum ${up6} mV with the capacitor up, ${down6} with it to ground`);
    // E27: a filament on plain DC in place of its AC winding: quiet with the hum pot, loud without, and the board says why
    await take('boards', 'board:crc-filament'); await pg.click('#ws-b-fil1-0');
    const fil7 = () => pg.evaluate(() => { const L = App.workshop.live(), F = L && !L.error && L.e.tree.hum.filament.rows.find(r => r.kind === 'crc'); return F ? 1e3 * F.ripple.out : null; });
    const with7 = await fil7(); await pg.click('#ws-b-fil1-0'); await pg.selectOption('#ws-f-pot', { label: 'none' }); const without7 = await fil7();
    if (!(with7 >= 0 && with7 < 0.1) || !(without7 > 5)) problems.push(`workshop E27: the filament's hum is ${with7} mV with the pot and ${without7} without`);
    const say7 = await pg.evaluate(() => { const e = document.querySelector('#ws-world [data-key="fil1"].ws-plot'); return e ? e.getAttribute('aria-label') : ''; });
    if (!/Most of it is the ripple on a filament/.test(say7)) problems.push('workshop E27: without the pot the filament says ' + say7);
    await pg.screenshot({ path: path.join(OUT, 'workshop-filament-dc.png') });
    // E28: a follower on a line stage: it glows on the board's own place, goes on by a wire, takes the output capacitor over, and
    // plays with its own output impedance; taken off, the stage is as it was
    await pg.goto(BASE + '?still=0.3#/workshop?design=bartola-2p29l'); await pg.waitForSelector('#ws-world .ws-plot');
    const chain8 = () => pg.evaluate(() => App.workshop.state().rec.stages.map(s => (s.tube || s.use) + '/' + ((s.couple || {}).use || 'none')).join(' '));
    await take('boards', 'board:bartola-source-follower');
    const lit8 = await pg.evaluate(() => [...document.querySelectorAll('#ws-world .lit')].map(e => e.id).join());
    if (lit8 !== 'ws-s-new-valve') problems.push('workshop E28: a follower in hand lights ' + lit8);
    // it glows where it will stand, after the valve and short of the next amplifier, and says so
    const gap8 = await pg.evaluate(() => { const x = id => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left, r.right]; }; const g = x('ws-s-new-valve'), v = x('ws-b-stage0-0'), l = x('ws-b-load-0'); return [g[0] > v[1] && g[1] < l[0] + 6, document.querySelector('#ws-s-new-valve .ws-cap').textContent].join(); });
    if (gap8 !== 'true,After the 2P29L') problems.push('workshop E28: the follower\'s place is ' + gap8);
    await pg.click('#ws-s-new-valve');
    if (await chain8() !== '2p29l/direct-coupling bartola-source-follower/capacitor-coupling') problems.push('workshop E28: the chain is ' + await chain8());
    if (!(await pg.$('#ws-b-couple1-0')) || !(await pg.$('#ws-b-couple0-0'))) problems.push('workshop E28: the wire or the output capacitor is not drawn');
    await switchOn(pg);
    const z8 = await pg.evaluate(() => { const L = App.workshop.live(); return L && !L.error ? L.e.res.zout : JSON.stringify(L && L.error); });
    if (!(z8 > 300 && z8 < 360)) problems.push('workshop E28: the follower gives ' + z8 + ' Ω out');
    await pg.screenshot({ path: path.join(OUT, 'workshop-follower.png') });
    await pg.click('#ws-b-stage1-0'); await pg.click('#ws-card [data-act="remove"]');
    if (await chain8() !== '2p29l/capacitor-coupling') problems.push('workshop E28: taken off, the chain is ' + await chain8());
    // E30: a pentode's screen has its own two places. Its capacitor comes out, a voltage reference goes in, and the coach, the
    // glass and the card say what the 470 kΩ leaves of it; fed from before the stage's dropper it is hung from the B+
    await pg.goto(BASE + '?still=0.3#/workshop?design=jelabs-radiotron-2a3'); await pg.waitForSelector('#ws-b-screen0-1');
    const scr9 = () => pg.evaluate(() => { const x = App.workshop.state().rec.stages[0].screen || {}; return x.use + ' ' + JSON.stringify(x.params || null); });
    const names9 = await pg.evaluate(() => [0, 1].map(n => document.getElementById('ws-b-screen0-' + n).getAttribute('aria-label')).join(' | '));
    if (names9 !== '470 kΩ Resistor, on Driver screen | 2.8 µF Capacitor, on Driver screen') problems.push('workshop E30: the screen\'s parts are called ' + names9);
    await pg.click('#ws-b-screen0-1'); await pg.click('#ws-card [data-act="remove"]');
    const line9 = () => pg.evaluate(() => document.getElementById('ws-coach').textContent);
    if (!/screen has its resistor and wants a capacitor beside it/.test(await line9())) problems.push('workshop E30: without its capacitor the coach says ' + await line9());
    await take('valves', 'reference');
    const lit9 = await pg.evaluate(() => [...document.querySelectorAll('#ws-world .lit')].map(e => e.id + ': ' + (e.querySelector('.ws-cap') || {}).textContent).join());
    if (lit9 !== 'ws-s-screen0-screen: Screen to ground') problems.push('workshop E30: a reference in hand lights ' + lit9);
    await pg.click('#ws-s-screen0-screen');
    if (await scr9() !== 'screen-ref {"r_ohm":470000,"v_ref":105,"made_of":"tube"}') problems.push('workshop E30: the reference leaves ' + await scr9());
    await switchOn(pg);
    const gas9 = () => pg.evaluate(async () => { await new Promise(r => setTimeout(r, 400)); const L = App.workshop.live(), g = document.querySelector('#ws-world .ws-brick .gas .glow'); return { glow: g ? getComputedStyle(g).opacity : null, said: [...document.querySelectorAll('.ws-evw')].map(e => e.textContent).join(' '), vg2: L && !L.error ? L.sp.rows[0].vg2 + L.sp.rows[0].vk : null }; });
    const out9 = await gas9();
    if (out9.glow !== '0' || !/leaves nothing for the reference, and the screen sits below it/.test(out9.said) || !(out9.vg2 < 90)) problems.push('workshop E30: behind 470 kΩ the reference: ' + JSON.stringify(out9));
    await pg.click('#ws-b-screen0-0'); await pg.fill('#ws-f-value', '15k'); await pg.press('#ws-f-value', 'Enter');
    const on9 = await gas9();
    if (on9.glow !== '1' || /reference/.test(on9.said) || Math.abs(on9.vg2 - 105) > 1e-6) problems.push('workshop E30: behind 15 kΩ the reference: ' + JSON.stringify(on9));
    await pg.selectOption('#ws-f-from', { label: 'the supply before its dropper' });
    if (await scr9() !== 'screen-ref {"r_ohm":15000,"v_ref":105,"made_of":"tube","from":"before"}') problems.push('workshop E30: fed from before the dropper it reads ' + await scr9());
    await pg.screenshot({ path: path.join(OUT, 'workshop-screen.png') });
    // every place that glows can be tapped: nothing stands over its middle (a plate board, or an AC winding, once hid the place of
    // the part that would replace it); and a tap on the part that gives way puts the new one there
    for (const id of ['bartola-26-gen3-gyrator', 'jelabs-45-se', 'kennedy-45', 'jelabs-radiotron-2a3']) {
      await pg.goto(BASE + '?still=0.3#/workshop?design=' + id); await pg.waitForSelector('#ws-world .ws-plot');
      for (const [sh, bk] of [['valves', 'reference'], ['resistors', 'resistor'], ['capacitors', 'capacitor'], ['magnetics', 'choke'], ['magnetics', 'output-transformer'], ['magnetics', 'heater-winding'], ['magnetics', 'winding'], ['boards', 'board:crc-filament'], ['boards', 'board:salas-sshv2']]) {
        await take(sh, bk); await pg.waitForTimeout(80);
        const under = await pg.evaluate(() => [...document.querySelectorAll('#ws-world .lit')].map(e => { e.scrollIntoView({ block: 'center', inline: 'center' }); const q = e.getBoundingClientRect(), h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2), t = h && h.closest('button'); return t === e ? null : e.id + ' under ' + (t ? t.id : h && h.tagName); }).filter(Boolean));
        if (under.length) problems.push('workshop: with a ' + bk + ' in hand on ' + id + ', out of reach: ' + under.join(', '));
        await pg.keyboard.press('Escape');
      }
    }
    // no bar on any design's board runs through a part's value: a resistor or a wire takes it at one post and hands it on at the other
    for (const id of await pg.evaluate(() => SET_DATA.designs.map(d => d.id))) {
      await pg.goto(BASE + '?still=0.3#/workshop?design=' + id); await pg.waitForSelector('#ws-world .ws-plot');
      const crossed = await pg.evaluate(() => {
        const sv = document.querySelector('#ws-grid .ws-scene'), m = sv.getScreenCTM(), at = (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f], segs = [], out = [];
        sv.querySelectorAll('g.w path.wb').forEach(p => { let x = 0, y = 0; p.getAttribute('d').replace(/([MHV])\s*(-?[\d.]+)(?:[ ,](-?[\d.]+))?/g, (q, k, a, b) => { const nx = k === 'V' ? x : +a, ny = k === 'H' ? y : k === 'V' ? +a : +b; if (k !== 'M') segs.push([at(x, y), at(nx, ny)]); x = nx; y = ny; }); });
        document.querySelectorAll('#ws-world .ws-brick.t-resistor text, #ws-world .ws-brick.t-link text, #ws-world .ws-brick.t-reference text').forEach(t => {
          const r = t.getBoundingClientRect(); if (r.width < 4 || t.closest('.gas')) return;
          if (segs.some(([a, b]) => Math.min(a[0], b[0]) < r.right - 1 && Math.max(a[0], b[0]) > r.left + 1 && Math.min(a[1], b[1]) < r.bottom - 3 && Math.max(a[1], b[1]) > r.top + 3)) out.push(t.closest('.ws-brick').id + ' "' + t.textContent + '"');
        });
        return { n: segs.length, out };
      });
      if (crossed.out.length || crossed.n < 6) problems.push(`workshop: on ${id}'s board ${crossed.n} bars, through a value: ${crossed.out.join(', ')}`);
    }
    await pg.goto(BASE + '?still=0.3#/workshop?design=bartola-26-gen3-gyrator'); await pg.waitForSelector('#ws-b-plate0-0');
    await take('magnetics', 'choke'); await pg.click('#ws-b-plate0-0');
    const gave = await pg.evaluate(() => App.workshop.state().rec.stages[0].load.use); if (gave !== 'choke-load') problems.push('workshop: a choke tapped onto the gyrator board leaves ' + gave);
    // sound: off until turned on; Listen plays when asked, its words say where hum and noise sit
    await pg.goto(BASE + '?still=0.3#/workshop?design=plinth-45');
    await pg.waitForSelector('#ws-world .ws-plot');
    const heard = () => pg.evaluate(() => App.workshop.heard());
    const snd0 = await pg.evaluate(() => ({ pressed: document.getElementById('ws-snd').getAttribute('aria-pressed'), name: document.getElementById('ws-snd').getAttribute('aria-label') }));
    if (snd0.pressed !== 'false' || snd0.name !== 'Sound') problems.push('workshop G5: the sound switch starts ' + JSON.stringify(snd0));
    await pg.click('#ws-on');
    await pg.waitForSelector('#ws-world.on', { timeout: 8000 });
    if (await heard()) problems.push('workshop G5: a sound played with the sound off: ' + JSON.stringify(await heard()));
    const sc = await pg.evaluate(() => { const b = document.querySelector('#ws-hud .ws-scope'); return b ? { tag: b.tagName, text: b.textContent, how: document.getElementById(b.getAttribute('aria-describedby')).textContent, key: b.getAttribute('aria-keyshortcuts'), h: b.getBoundingClientRect().height } : null; });
    if (!sc || sc.tag !== 'BUTTON' || sc.text !== 'Listen' || !/^Plays this wave, at .+ true levels\.$/.test(sc.how) || sc.key !== 'L' || sc.h < 44) problems.push('workshop G5: the scope as a Listen button: ' + JSON.stringify(sc));
    await pg.click('#ws-hud .ws-scope');
    let h = await heard();
    const playing = await pg.evaluate(() => ({ cls: document.querySelector('#ws-hud .ws-scope').className, t: document.querySelector('#ws-hud .ws-sc-t').textContent }));
    if (!h || h.what !== 'listen' || h.secs !== 2.5 || !/^Hum \d+ dB below the tone, filament noise \d+ dB below the tone\. Hum and filament noise are too quiet to hear\.$/.test(h.words)) problems.push('workshop G5: Listen played ' + JSON.stringify(h));
    if (!/\bplaying\b/.test(playing.cls) || playing.t !== 'Playing') problems.push('workshop G5: the scope while it plays: ' + JSON.stringify(playing));
    const lis = await pg.evaluate(() => { const b = document.querySelector('#ws-out .ws-listen'); return b ? { p: b.querySelector('p').textContent, btns: Array.from(b.querySelectorAll('.btn')).map(x => x.textContent) } : null; });
    if (!lis || !/^Listen plays this build's own wave as a tone, .+ Hum \d+ dB below the tone/.test(lis.p) || lis.btns.join('|') !== 'Listen|Listen with hum and noise 40 dB louder') problems.push('workshop G5: the report\'s Listen: ' + JSON.stringify(lis));
    await pg.click('#ws-top [data-act="report"]'); await pg.click('#ws-out [data-act="listen-raised"]');
    h = await heard();
    if (!h || h.what !== 'listen-raised' || !/^Raised 40 dB to hear them: hum \d+ dB below the tone/.test(h.words) || !/phone speaker/.test(h.words)) problems.push('workshop G5: Listen raised played ' + JSON.stringify(h));
    // the live region is written a moment later, so a screen reader hears it as new
    await pg.waitForFunction(() => /^Playing with hum and noise 40 dB louder\. Raised 40 dB/.test(document.getElementById('ws-live').textContent), null, { timeout: 2000 })
      .catch(async () => problems.push('workshop G5: Listen raised says ' + await pg.evaluate(() => document.getElementById('ws-live').textContent)));
    // by keys: L plays, Shift+L plays raised
    await pg.evaluate(() => document.activeElement && document.activeElement.blur());
    await pg.keyboard.press('l'); h = await heard();
    if (!h || h.what !== 'listen') problems.push('workshop G5: L played ' + JSON.stringify(h));
    await pg.keyboard.press('Shift+L'); h = await heard();
    if (!h || h.what !== 'listen-raised') problems.push('workshop G5: Shift+L played ' + JSON.stringify(h));
    // the sound switch: a click to say it is on, the mains hum at switch-on, kept for the next visit
    await pg.keyboard.press('Escape');
    await pg.click('#ws-snd');
    const snd1 = await pg.evaluate(() => ({ pressed: document.getElementById('ws-snd').getAttribute('aria-pressed'), kept: localStorage.getItem('set-amp.sound') }));
    h = await heard();
    if (snd1.pressed !== 'true' || snd1.kept !== '1' || !h || h.what !== 'click') problems.push('workshop G5: Sound on: ' + JSON.stringify(snd1) + ' ' + JSON.stringify(h));
    await switchOff(pg); await pg.waitForSelector('#ws-world:not(.on)', { timeout: 3000 });
    await pg.click('#ws-on'); await pg.waitForSelector('#ws-world.on', { timeout: 8000 });
    h = await heard();
    if (!h || h.what !== 'mains' || !(h.secs >= 0.8)) problems.push('workshop G5: switched on with the sound on: ' + JSON.stringify(h));
    await pg.reload(); await pg.waitForSelector('#ws-snd');
    if ((await pg.getAttribute('#ws-snd', 'aria-pressed')) !== 'true') problems.push('workshop G5: the sound switch was not kept');
    await pg.click('#ws-snd');
    if ((await pg.getAttribute('#ws-snd', 'aria-pressed')) !== 'false' || (await pg.evaluate(() => localStorage.getItem('set-amp.sound'))) !== null) problems.push('workshop G5: Sound did not switch off');
    if (errs.length) problems.push('workshop G5: ' + errs.join(' | '));
    await pg.close();
    said.push('the home leads into the bench; sound stays off until turned on, Listen plays the build\'s wave with its hum and noise at their true levels and 40 dB louder');
  }
  // a part edited on a switched-on build at 390 and 360 px: the world keeps half the screen, the brick stays above the dock
  for (const w of [390, 360]) {
    const pg = await browser.newPage({ viewport: { width: w, height: w === 390 ? 844 : 740 }, isMobile: true, hasTouch: true });
    const errs = watch(pg);
    await pg.goto(BASE + '?still=0.3#/workshop?design=plinth-45');
    await pg.waitForSelector('#ws-world .ws-plot');
    await pg.tap('#ws-on');
    await pg.waitForSelector('#ws-world.on', { timeout: 8000 });
    // the build takes the screen: the site's links step aside (they are on the Workshop's start page, behind Menu)
    if ((await pg.evaluate(() => getComputedStyle(document.querySelector('.top')).display)) !== 'none') problems.push(`workshop G5 at ${w} px: the site's header still sits above the build`);
    const lw = await pg.evaluate(() => { const b = document.querySelector('#ws-hud .ws-scope').getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; });
    if (lw.h < 44 || lw.w < 44) problems.push(`workshop G5 at ${w} px: the Listen scope is ${lw.w} by ${lw.h} px`);
    const b = await pg.$('#ws-world .ws-plot[data-key="bias1"] .ws-brick') || await pg.$('#ws-world .ws-brick');
    await b.scrollIntoViewIfNeeded(); await b.tap();
    await pg.waitForSelector('#ws-card .ws-fields', { timeout: 3000 }).catch(() => problems.push(`workshop G5 at ${w} px: no inspector`));
    await pg.waitForFunction(() => { const s = document.querySelector('#ws-world .ws-brick.sel'), d = document.getElementById('ws-card'), b = s && s.getBoundingClientRect(); return !!s && b.bottom <= d.getBoundingClientRect().top + 0.5 && b.top >= document.getElementById('ws-top').getBoundingClientRect().bottom; }, null, { timeout: 3000 })
      .catch(() => problems.push(`workshop G5 at ${w} px: the part being tuned is not clear above its card`));
    const m = await pg.evaluate(() => {
      const H = innerHeight, d = document.getElementById('ws-card').getBoundingClientRect(), wr = document.getElementById('ws-world').getBoundingClientRect();
      return { share: (Math.max(0, Math.min(d.top, wr.bottom) - Math.max(0, wr.top))) / H, remove: !!document.querySelector('#ws-card [data-act="remove"]') };
    });
    if (m.share < 0.4 || !m.remove) problems.push(`workshop G5 at ${w} px: tuning, the board has ${Math.round(100 * m.share)} % of the screen` + (m.remove ? '' : ', no Remove'));
    const law = await pg.evaluate(LAW); if (law.length) problems.push(`workshop G5 at ${w} px (inspecting): ${law.join('; ')}`);
    await pg.screenshot({ path: path.join(OUT, `workshop-inspect-${w}.png`) });
    // from the whole board a part at its far end is picked: the tray makes way, the board grows, and the part is still in view
    await pg.tap('#ws-card [data-act="done"]'); await pg.tap('#ws-whole'); await pg.waitForTimeout(300); await pg.tap('#ws-b-plate1-0');
    await pg.waitForFunction(() => { const s = document.querySelector('#ws-world .ws-brick.sel'), b = s && s.getBoundingClientRect(); return !!s && s.dataset.key === 'plate1' && b.left >= 0 && b.right <= innerWidth && b.bottom <= document.getElementById('ws-card').getBoundingClientRect().top + 0.5; }, null, { timeout: 3000 })
      .catch(async () => problems.push(`workshop G5 at ${w} px: a part picked from the whole board is not in view: ` + JSON.stringify(await pg.evaluate(() => { const s = document.querySelector('#ws-world .ws-brick.sel'), b = s && s.getBoundingClientRect(); return b ? [s.dataset.key, Math.round(b.left), Math.round(b.right), Math.round(b.bottom)] : null; }))));
    await pg.click('#ws-top a[href="#/workshop/missions"]');
    await pg.waitForSelector('.ws-missions');
    if ((await pg.evaluate(() => getComputedStyle(document.querySelector('.top')).display)) === 'none') problems.push(`workshop G5 at ${w} px: the arrow leads to a start page without the site's header`);
    if (errs.length) problems.push(`workshop G5 at ${w} px: ` + errs.join(' | '));
    await pg.close();
  }
  said.push('a part tuned on a phone at 390 and 360 px stands clear above its card');

  // ---------------------------------------------------------------- after G5: the board grows, the tray folds, a drawer, pictures
  {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errs = watch(pg);
    const plots = () => pg.evaluate(() => Array.from(document.querySelectorAll('#ws-world .ws-plot')).map(e => e.dataset.key + (e.classList.contains('ground') ? '~' : '')).join(' '));
    await pg.goto(BASE + '?still=0.3#/workshop?new=speaker');
    await shelves(pg);
    const p0 = await plots();
    if (p0 !== 'source input stage0 load') problems.push(`workshop grows: a blank board shows ${p0}, not the signal path alone`);
    await pg.click('#ws-tab-capacitors'); await pg.click('#ws-row [data-bk="capacitor"]');
    const p1 = await plots();
    const lit1 = await pg.evaluate(() => Array.from(document.querySelectorAll('#ws-world .ws-sock.lit')).map(e => e.dataset.key));
    if (!lit1.includes('bplus') || !lit1.includes('feed0')) problems.push(`workshop grows: a capacitor in hand lights ${lit1.join(' ')}, not the places it fits (${p1})`);
    await pg.keyboard.press('Escape');
    if ((await plots()) !== p0) problems.push('workshop grows: putting the capacitor back leaves new ground on the board');
    await pg.click('#ws-tab-valves'); await pg.click('#ws-row [data-bk="valve:300b"]');
    const top = () => pg.evaluate(() => document.querySelector('#ws-world .ws-plot[data-key="stage0"]').getBoundingClientRect().top);
    const y0 = await top(); await pg.click('#ws-s-stage0-valve'); const y1 = await top(), p2 = await plots();
    if (!['bias0', 'plate0', 'fil0', 'bplus'].every(k => p2.split(' ').includes(k))) problems.push(`workshop grows: seating the 300B shows ${p2}`);
    if (Math.abs(y1 - y0) > 1) problems.push(`workshop grows: the board grew and the socket moved ${Math.round(y1 - y0)} px on the screen`);
    // the tray folds to its shelves, a shelf opens it, T folds it again
    await pg.click('#ws-tray .ws-fold');
    const f = await pg.evaluate(() => ({ on: document.getElementById('ws-dock').classList.contains('folded'), row: getComputedStyle(document.getElementById('ws-row')).display, exp: document.querySelector('.ws-fold').getAttribute('aria-expanded') }));
    if (!f.on || f.row !== 'none' || f.exp !== 'false') problems.push(`workshop fold: folding left the dock ${JSON.stringify(f)}`);
    await pg.click('#ws-tab-resistors');
    if (await pg.evaluate(() => document.getElementById('ws-dock').classList.contains('folded'))) problems.push('workshop fold: a shelf does not open the tray');
    await pg.keyboard.press('t');
    if (!(await pg.evaluate(() => document.getElementById('ws-dock').classList.contains('folded')))) problems.push('workshop fold: T does not fold the tray');
    await pg.keyboard.press('t');
    // switched on, the report's headline figures stay in view and the rest wait in a drawer that All figures opens
    await pg.goto(BASE + '?still=0.3#/workshop?design=plinth-45'); await pg.waitForSelector('#ws-world .ws-plot');
    await pg.click('#ws-on'); await pg.waitForSelector('#ws-out .stat', { state: 'attached', timeout: 10000 });
    const r = await pg.evaluate(() => ({ head: document.querySelectorAll('#ws-out > .stats .stat').length, more: document.querySelectorAll('#ws-more .stat').length, open: document.getElementById('ws-more').open }));
    if (r.head < 4 || r.head > 6 || !r.more || r.open) problems.push(`workshop drawer: ${r.head} figures in view, ${r.more} in the drawer, ${r.open ? 'open' : 'closed'} at first`);
    await pg.click('#ws-top [data-act="report"]');
    if (!(await pg.isVisible('#ws-out .stat'))) problems.push('workshop report: the Report button does not open the drawer');
    await pg.keyboard.press('Escape');
    if (await pg.isVisible('#ws-out .stat')) problems.push('workshop report: Escape does not close the drawer');
    // one screen: the page itself never scrolls while building
    const scr = await pg.evaluate(() => [document.documentElement.scrollHeight, innerHeight]);
    if (scr[0] > scr[1] + 1) problems.push(`workshop: the game page is ${scr[0]} px tall in a ${scr[1]} px window`);
    // tune: a tap opens the card, the slide rule moves the value and the meter while the amp plays
    await pg.click('#ws-b-bias1-0');
    const tune = await pg.evaluate(async () => {
      const el = document.querySelector('#ws-card .ws-rule'); if (!el) return null;
      const mv = () => document.querySelector('#ws-hud [data-m="power"] .ws-mv').textContent, v0 = document.getElementById('ws-f-value').value, p0 = mv();
      el.value = Math.max(0, +el.value - 5); el.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 400));
      const out = { v0, p0, v1: document.getElementById('ws-f-value').value, p1: mv(), said: el.getAttribute('aria-valuetext') };
      el.dispatchEvent(new Event('change', { bubbles: true })); return out;
    });
    if (!tune || tune.v0 === tune.v1 || tune.p0 === tune.p1 || tune.said !== tune.v1) problems.push('workshop slide rule: ' + JSON.stringify(tune));
    // and by keys: each arrow is one value along its series, the rule keeping the focus
    await pg.focus('#ws-card .ws-rule'); const rv0 = await pg.inputValue('#ws-f-value');
    await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(120); const rv1 = await pg.inputValue('#ws-f-value');
    await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(120); const rv2 = await pg.inputValue('#ws-f-value');
    if (rv1 === rv0 || rv2 === rv1 || !(await pg.evaluate(() => document.activeElement.classList.contains('ws-rule')))) problems.push(`workshop slide rule by keys: ${rv0}, ${rv1}, ${rv2}`);
    await pg.keyboard.press('Escape');
    // know before you drop: a place picked, a part pointed at in the bin
    await pg.goto(BASE + '?still=0.3#/workshop?new=speaker'); await pg.waitForSelector('#ws-s-stage0-valve');
    await pg.click('#ws-s-stage0-valve'); await pg.waitForSelector('#ws-row .ws-tb'); await pg.hover('#ws-row [data-bk="valve:300b"]');
    await pg.waitForFunction(() => { const e = document.getElementById('ws-if'); return !!e && !e.hidden && /still to do|nearer/.test(e.textContent); }, null, { timeout: 3000 })
      .catch(async () => problems.push('workshop preview: ' + await pg.evaluate(() => (document.getElementById('ws-if') || {}).textContent)));
    // a set's picture, on its row and on its card
    await pg.goto(BASE + '#/workshop/missions'); await pg.waitForSelector('.ws-set');
    const pics = await pg.evaluate(async () => { const im = Array.from(document.querySelectorAll('.ws-set img.amp')); im.forEach(i => { i.loading = 'eager'; }); await Promise.all(im.map(i => i.decode().catch(() => {}))); return [document.querySelectorAll('.ws-set').length, im.filter(i => i.naturalWidth === 720).length]; });
    if (!pics[0] || pics[0] !== pics[1]) problems.push(`workshop pictures: ${pics[1]} of ${pics[0]} sets have one`);
    await pg.goto(BASE + '#/workshop?set=plinth-45'); await pg.waitForSelector('.ws-ready');
    if (!(await pg.evaluate(() => { const i = document.querySelector('.ws-box img.amp'); return i && i.decode().then(() => i.naturalWidth > 0, () => false); }))) problems.push('workshop pictures: the Plinth 45 set\'s card shows no picture');
    if (errs.length) problems.push('workshop after G5: ' + errs.join(' | '));
    await pg.close();
  }
  said.push('a blank breadboard shows the signal path and what it needs, the stage held still on the screen; the bin folds to its shelves; the report opens as a drawer; the slide rule moves the meters; a part pointed at says what it would do; each set has a picture');
  return 'Workshop: ' + said.join('; ') + '.';
}

module.exports = { play };

if (require.main === module) {
  (async () => {
    const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'tests', 'screenshots'));
    fs.mkdirSync(OUT, { recursive: true });
    const { chromium } = loadPlaywright();
    const browser = flatBench(await chromium.launch());
    const problems = [];
    const line = await play(browser, { OUT, problems });
    await browser.close();
    console.log(line);
    console.log(`screenshots: ${OUT}`);
    if (problems.length) { console.error('\nPROBLEMS:\n  ' + problems.join('\n  ')); process.exit(1); }
    console.log('the Workshop played through; no console errors or warnings');
  })().catch(e => { console.error(e); process.exit(1); });
}
