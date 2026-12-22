/* Working backwards in a real browser (GAME.md section 28): the Workshop opens on its one question; an amplifier is built from its
   output valve by the cards, with the pointer, a finger and the keys; a card's parts stand on the bench in light and can be
   pressed there; "Build the rest" does; the analyser opens beside the amplifier and reads what the instruments read; a change of
   mind, an undo, an older build kept on the shelf; and on fourteen shapes of screen nothing lies on anything. Runs alone or from
   e2e.js:
     node tests/e2e-plan.js [outdir]
   Code licence: MIT. */
'use strict';
const path = require('path');
const fs = require('fs');
const { ROOT, BASE, loadPlaywright, watch, LAW } = require('./browser.js');

const on = pg => pg.waitForFunction(() => { const w = window.App && App.workshop && App.workshop.b3(); return !!(w && w.on()); }, null, { timeout: 30000 });
const ready = pg => pg.waitForFunction(() => { const p = App.workshop.plan(); return !!p && p.ready(); }, null, { timeout: 30000 });
const built = pg => pg.waitForFunction(() => { const p = App.workshop.plan(); return !!p && !p.busy() && !p.state().at; }, null, { timeout: 60000 });
const rest = (pg, ms) => pg.waitForTimeout(ms || 250);
const step = pg => pg.evaluate(() => App.workshop.plan().step());
const words = pg => pg.evaluate(() => { const S = App.workshop.state().rec, c = document.getElementById('ws-coach'); return { line: c.hidden ? '' : c.textContent, name: S.name, steps: App.workshop.plan().state().steps.map(s => s.id + (s.done ? '' : '?')), tubes: S.stages.map(s => s.tube || '-').join(), todo: Board.report(S, App.workshop.catalogue()).filter(x => x.level === 'block').map(x => x.text) }; });
const analyser = pg => pg.evaluate(() => { const el = document.getElementById('ws-an'), t = q => (el.querySelector(q) || {}).textContent || ''; return { on: !el.hidden, tab: t('[aria-pressed="true"]'), head: t('.big'), sub: t('.sub'), says: t('.an-w'), old: t('.an-o'), label: (el.querySelector('.an-crt svg') || { getAttribute: () => '' }).getAttribute('aria-label'), lines: el.querySelectorAll('.an-crt .c, .an-crt .h').length, meter: document.querySelector('#ws-hud .m-thd .ws-mv').textContent }; });

async function play(browser, { OUT, problems }) {
  const said = [], say = (ok, what) => { if (!ok) problems.push('plan: ' + what); };

  // ---------------------------------------------------------------- a laptop, by the mouse, on the 3D bench
  { const pg = await browser.newPage({ bench3d: true, viewport: { width: 1280, height: 800 } }), errs = watch(pg);
    await pg.goto(BASE + '?still=1#/workshop'); await on(pg); await ready(pg); await rest(pg, 400);
    let w = await words(pg); say(w.line === 'Start at the end: which valve shall drive the speaker?' && w.steps.join() === 'load,valve?,source?,headroom?,output?,driver?,supply?,filaments?', `the Workshop opens with ${JSON.stringify(w)}`);
    const cards = await pg.evaluate(() => [...document.querySelectorAll('#ws-row .ws-kit')].map(c => c.querySelector('.ws-kt b').textContent + ' ' + c.querySelector('.ws-kf').textContent)); say(cards.length > 25 && cards.slice(0, 4).includes('300B 7.3 W') && cards.every(c => / [\d.]+ m?W$/.test(c)), `the valves to begin from read ${cards.slice(0, 6).join(', ')} and ${cards.length - 6} more`);
    await pg.click('[data-kit="300b"]'); await ready(pg); w = await words(pg); say(w.name === '300B amplifier' && w.tubes === '300b' && w.steps[2] === 'source?', `after the 300B: ${JSON.stringify(w)}`);
    for (const s of ['source', 'headroom']) { say(await step(pg) === s, `the step is ${await step(pg)}, not ${s}`); await pg.click('.ws-kit.best'); await ready(pg); }
    // its parts in light where they would go: the card pointed at, by its name on the bench; pressed there, they are taken
    await rest(pg, 300); await pg.hover('#ws-row [data-kit="cool"]'); await rest(pg, 200);
    const lit = await pg.evaluate(() => { const g = App.workshop.b3().spots(); return { tag: [...document.querySelectorAll('.b3-tag.gh')].map(t => t.textContent).filter(Boolean), n: g.length, at: g.map(x => ({ x: x.x, y: x.y })) }; }); say(lit.tag.join() === 'Cooler' && lit.n >= 4, `pointing at a card shows ${JSON.stringify(lit)}`);
    const figs = await pg.evaluate(() => [...document.querySelectorAll('#ws-row .ws-kit')].map(c => c.querySelector('.ws-kf').textContent)); say(figs.length >= 3 && figs.every(f => /W.*% at 1 W/.test(f)), `the cards of the working point read ${figs.join(' | ')}`); await pg.screenshot({ path: path.join(OUT, 'plan-1280.png') });
    await pg.mouse.move(640, 120); await pg.hover('#ws-row [data-kit="balanced"]'); await rest(pg, 200); const at = await pg.evaluate(() => { const B = App.workshop.b3(), g = B.spots().filter(x => x.side !== 'under')[0]; for (let r = 0; g && r < 70; r += 6) for (let k = 0; k < 8; k++) { const x = g.x + r * Math.cos(k * Math.PI / 4), y = g.y + r * Math.sin(k * Math.PI / 4), h = B.bench().hit(x, y, 0); if (h && h.ghost && document.elementFromPoint(x, y).className === 'b3-canvas') return { x, y }; } return null; });   // a valve may stand before it
    if (!at) problems.push('plan: no part in light on the deck'); else { await pg.mouse.click(at.x, at.y); await rest(pg, 300); w = await words(pg); say(!w.steps.includes('output?'), `pressing the part in light took nothing: ${JSON.stringify(w)}`); if (w.steps.includes('output?')) await pg.click('.ws-kit.best'); }
    await ready(pg); w = await words(pg); say(/^The 300B's grid wants \d+ V peak\. What shall drive it\?$/.test(w.line), `for the driver it asks "${w.line}"`);
    const drv = await pg.evaluate(() => [...document.querySelectorAll('#ws-row .ws-kit')].map(c => c.textContent)); say(drv.length >= 5 && drv.some(t => /As in .+, by /.test(t)) && drv.filter(t => /Best match\./.test(t)).length === 1, `the drivers read ${drv.join(' | ').slice(0, 300)}`);
    await pg.click('[data-plan="rest"]'); await built(pg); await rest(pg, 300); w = await words(pg); say(!w.todo.length && w.line.startsWith('Ready.') && w.steps.every(s => !/\?/.test(s)), `Build the rest leaves ${JSON.stringify(w)}`);

    // switched on: the analyser beside it, reading what the meters read, each screen with its curve and its sentence
    await pg.click('#ws-on'); await rest(pg, 3300); let a = await analyser(pg); say(a.on && a.tab === 'Harmonics' && a.head === a.meter && a.sub === 'at 1 W', `switched on, the analyser reads ${JSON.stringify(a)}`); say(/second harmonic/.test(a.says) && a.lines >= 3, `its harmonics say "${a.says}"`);
    const by = await pg.evaluate(() => [...document.querySelectorAll('.an-by li')].map(l => l.textContent)); say(by.length === 3 && /^300B/.test(by[0]) && /^Together/.test(by[2]), `who makes the second harmonic: ${by.join(', ')}`); await pg.screenshot({ path: path.join(OUT, 'plan-1280-analyser.png') });
    for (const [tab, name, re] of [['level', 'By level', /clips/], ['noise', 'Noise', /(Loudest|Most of it)/], ['response', 'Response', /^Flat within 3 dB from /]]) { await pg.click(`[data-an="${tab}"]`); a = await analyser(pg); say(a.tab === name && re.test(a.says) && a.lines >= 1 && a.label.length > 30, `the ${name} screen reads ${JSON.stringify(a)}`); }
    await pg.click('[data-an="harmonics"]'); await pg.evaluate(() => { const i = document.getElementById('an-level'); i.value = 1; i.dispatchEvent(new Event('input', { bubbles: true })); }); a = await analyser(pg); say(/^Past the clip/.test(a.says) && /past the clip$/.test(a.sub), `past the clip it reads ${JSON.stringify(a)}`);
    // another driver while it plays: the trace before it stays, faint; Undo brings the first one back; put away, it stays away
    await pg.click('[data-pstep="driver"]'); await ready(pg); const was = (await words(pg)).tubes; await pg.locator('.ws-kit:not(.here)').nth(1).click(); await rest(pg, 400); a = await analyser(pg); w = await words(pg); say(w.tubes !== was && /before this change/.test(a.old), `another driver leaves ${w.tubes} (was ${was}), "${a.old}"`);
    await pg.click('#ws-undo'); await rest(pg, 300); say((await words(pg)).tubes === was, 'Undo does not bring the first driver back'); await pg.click('[data-an="close"]'); await pg.click('#ws-on'); await rest(pg, 300); await pg.click('#ws-on'); await rest(pg, 1200); a = await analyser(pg); say(!a.on, 'put away, the analyser comes back by itself');
    await pg.click('.m-hum .ws-mo'); a = await analyser(pg); say(a.on && a.tab === 'Noise', `the hum meter opens ${JSON.stringify(a)}`); await pg.click('#ws-on'); await rest(pg, 300);
    // more headroom than the driver has: the plan goes back to it, and says so
    await pg.click('[data-pstep="headroom"]'); await ready(pg); await pg.click('#ws-row [data-kit="10"]'); await ready(pg); w = await words(pg); say(await step(pg) === 'driver' && /not 10\. What shall drive it\?$/.test(w.line), `10 dB asked: ${JSON.stringify(w)}`); say(await pg.evaluate(() => !!document.querySelector('.ws-path li.again')), 'the path does not mark the driver');
    // an empty bench, and the amplifier that stood there on the shelf
    await pg.click('[data-plan="new"]'); await rest(pg, 300); w = await words(pg); const shelf = await pg.evaluate(() => (JSON.parse(localStorage.getItem('set-amp.shelf.v1')) || { amps: [] }).amps.map(x => x.name)); say(w.tubes === '-' && shelf.join() === '300B amplifier', `New leaves ${w.tubes}, and on the shelf ${shelf.join()}`);
    // headphones, then the next amplifier, from the first step
    for (const [load, id, kind, name] of [['phones-300', '45', 'headphone', '45 headphone amp'], ['line-47k', '26', 'preamp', '26 line stage']]) { await pg.click('[data-pstep="load"]'); await ready(pg); await pg.click(`#ws-row [data-kit="${load}"]`); await ready(pg); if (await step(pg) !== 'valve') await pg.click('[data-pstep="valve"]'); await ready(pg); await pg.click(`#ws-row [data-kit="${id}"]`); await ready(pg); await pg.click('[data-plan="rest"]'); await built(pg);
      const r = await pg.evaluate(() => { const S = App.workshop.state().rec; return { type: S.type, name: S.name, todo: Board.report(S, App.workshop.catalogue()).filter(x => x.level === 'block').length, err: (App.workshop.run() || {}).error || '' }; }); say(r.type === kind && r.name === name && !r.todo && !r.err, `into ${load}: ${JSON.stringify(r)}`); }
    // a mission keeps a place of its own: left for the bench and taken up again, after a reload too; and the bench keeps the amplifier
    await pg.goto(BASE + '?still=1#/workshop?play=mission:first-light'); await on(pg); await pg.click('#ws-row [data-bk="bag:0"]'); await rest(pg, 300); await pg.evaluate(() => document.querySelector('#ws-s-stage0-valve').click()); await rest(pg, 200); await pg.goto(BASE + '?still=1#/workshop'); await on(pg); w = await words(pg); say(w.name === '26 line stage', `after a mission the bench holds ${w.name}`);
    await pg.goto(BASE + '?still=1#/workshop/missions'); await pg.waitForSelector('.ws-cont'); await pg.click('.ws-cont'); await on(pg); const back = () => pg.evaluate(() => { const s = App.workshop.state(); return [s.mode && s.mode.kind, s.rec.stages.map(x => x.tube).join()].join(); }); say(await back() === 'mission,45', `Continue opens ${await back()}`); await pg.reload(); await on(pg); say(await back() === 'mission,45', `a reload opens ${await back()}`);
    const law = await pg.evaluate(LAW); say(!law.length, 'the layout law: ' + law.join('; ')); say(!errs.length, 'the console: ' + errs.slice(0, 4).join(' | ')); await pg.close(); said.push('a 300B amplifier from its output valve by the cards, its parts in light, played and read on the analyser, changed, undone, kept; a headphone amp and a line stage the same way'); }

  // ---------------------------------------------------------------- a phone, by a finger
  { const pg = await browser.newPage({ bench3d: true, viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }), errs = watch(pg); let taps = 0; const tap = async q => { await pg.locator(q).first().tap(); taps++; await rest(pg, 200); };
    await pg.goto(BASE + '?still=1#/workshop?valve=45'); await on(pg); await ready(pg); await rest(pg, 300); let w = await words(pg); say(w.tubes === '45' && w.name === '45 amplifier', `the front page's 45 opens ${JSON.stringify(w)}`);
    for (let i = 0; i < 9 && await step(pg); i++) { await ready(pg); await rest(pg, 150);
      const q = await pg.evaluate(() => { const v = r => r && r.left > -1 && r.right < innerWidth + 1, b = document.querySelector('.ws-kit.best'), c = document.querySelector('.ws-chips .on'); return { best: b ? v(b.getBoundingClientRect()) : null, chip: c ? v(c.getBoundingClientRect()) : null, small: [...document.querySelectorAll('.ws-chips button, .ws-allp, #ws-coach .btn')].filter(x => x.getBoundingClientRect().height < 43.5).length }; }); say(q.best && q.chip && !q.small, `390 px, ${await step(pg)}: ${JSON.stringify(q)}`); if (await step(pg) === 'driver') await pg.screenshot({ path: path.join(OUT, 'plan-390.png') });
      await tap('.ws-kit.best'); }
    w = await words(pg); say(!w.todo.length && taps <= 7, `after ${taps} taps there is still ${w.todo.join(' ')}`); await tap('#ws-on'); await rest(pg, 3200); w = await words(pg); say(/^It plays: [\d.]+ W before it clips, [\d.]+ % at 1 W\./.test(w.line), `it plays: "${w.line}"`);
    await tap('[data-act="an-harmonics"]'); await rest(pg, 300); const m = await pg.evaluate(() => { const a = document.getElementById('ws-an').getBoundingClientRect(), c = document.querySelector('.b3-canvas').getBoundingClientRect(), d = document.getElementById('ws-dock').getBoundingClientRect(); return { left: (a.top - c.top) / innerHeight, over: a.bottom > d.top + 1, small: [...document.querySelectorAll('.an-b button')].filter(b => b.getBoundingClientRect().height < 43.5).length, text: Math.min(...[...document.querySelectorAll('.an-crt text')].map(t => t.getBoundingClientRect().height)) }; });
    say(m.left > 0.2 && !m.over && !m.small && m.text > 9, `390 px: the analyser leaves the amplifier ${Math.round(100 * m.left)} % of the height (${JSON.stringify(m)})`); await pg.screenshot({ path: path.join(OUT, 'plan-390-analyser.png') }); await tap('[data-an="close"]'); say(await pg.evaluate(() => document.getElementById('ws-an').hidden && getComputedStyle(document.getElementById('ws-tray')).display !== 'none'), '390 px: the bin does not come back');
    // all the shelves behind the last chip, and the way back
    await tap('[data-act="shelves"]'); say(await pg.evaluate(() => !!document.querySelector('#ws-row .ws-tb')), '390 px: All parts shows no parts'); await tap('#ws-tab-plan'); say(await pg.evaluate(() => !!document.querySelector('.ws-chips')), '390 px: no way back to the plan');
    const law = await pg.evaluate(LAW); say(!law.length, '390 px, the layout law: ' + law.join('; ')); say(!errs.length, '390 px, the console: ' + errs.slice(0, 4).join(' | ')); await pg.close(); said.push(`a 45 amplifier on a phone in ${taps - 4} taps`); }

  // ---------------------------------------------------------------- by the keys, on the flat board
  { const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } }), errs = watch(pg), at = () => pg.evaluate(() => { const a = document.activeElement; return a ? a.getAttribute('data-kit') || a.getAttribute('data-an') || a.id || a.tagName : ''; });
    await pg.goto(BASE + '?still=0.3#/workshop?new=headphone'); await pg.waitForSelector('#ws-row .ws-kit'); await ready(pg); await pg.focus('[data-act="shelves"]'); await pg.keyboard.press('Tab'); if (!(await pg.$('#ws-row .ws-kit:focus'))) problems.push(`plan by keys: Tab from All parts goes to ${await at()}, not to the cards`), await pg.focus('#ws-row [tabindex="0"]');
    const n0 = await at(); await pg.keyboard.press('ArrowRight'); const n1 = await at(); say(n1 !== n0 && !!n1, `the arrows do not move along the cards (${n0}, ${n1})`); await pg.keyboard.type('45'); say(await at() === '45', `typing 45 lands on ${await at()}`);
    for (let i = 0; i < 9 && await step(pg); i++) { await ready(pg); await rest(pg, 60); if (!(await pg.$('#ws-row .ws-kit:focus'))) problems.push(`plan by keys: at ${await step(pg)} the focus is on ${await at()}, not on a card`), await pg.focus('#ws-row [tabindex="0"]'); await pg.keyboard.press('Enter'); await rest(pg, 60); }
    const w = await words(pg); say(!w.todo.length && w.name === '45 headphone amp', `by keys: ${JSON.stringify(w)}`); await pg.evaluate(() => document.activeElement && document.activeElement.blur()); await pg.keyboard.press('p'); await rest(pg, 3300); let a = await analyser(pg); say(!a.on, 'over the flat board the analyser opens by itself'); await pg.keyboard.press('a'); a = await analyser(pg); say(a.on, 'A does not open the analyser'); await pg.focus('[data-an="noise"]'); await pg.keyboard.press('Enter'); a = await analyser(pg); say(a.tab === 'Noise' && await at() === 'noise', `by keys: ${a.tab}, the focus on ${await at()}`); await pg.keyboard.press('Escape'); a = await analyser(pg); say(!a.on, 'Escape does not put the analyser away');
    // on the flat board the steps are a row over the cards, and the board has the stage to itself
    const row = await pg.evaluate(() => ({ path: !document.getElementById('ws-path').hidden, steps: document.querySelectorAll('.ws-chips button').length })); say(!row.path && row.steps === 8, `the flat board shows ${JSON.stringify(row)}`); await pg.screenshot({ path: path.join(OUT, 'plan-flat.png') });
    say(!errs.length, 'by keys, the console: ' + errs.slice(0, 4).join(' | ')); await pg.close(); said.push('the same by the keys on the flat board'); }

  // ---------------------------------------------------------------- one screen after another, asking and playing
  for (const state of ['asks', 'plays']) { const pg = await browser.newPage({ bench3d: true, viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }), errs = watch(pg); await pg.goto(BASE + '?still=1#/workshop?valve=2a3'); await on(pg); await ready(pg);
    if (state === 'asks') for (let i = 0; i < 3; i++) { await pg.locator('.ws-kit.best').first().tap(); await rest(pg, 120); await ready(pg); } else { await pg.locator('[data-plan="rest"]').first().tap(); await built(pg); await pg.tap('#ws-on'); await rest(pg, 3200); if (await pg.locator('#ws-an').isHidden()) await pg.locator('.m-thd .ws-mo').tap(); }
    for (const [w, h] of [[320, 640], [360, 640], [412, 860], [600, 900], [667, 375], [844, 390], [700, 900], [768, 1024], [1000, 700], [1100, 760], [1181, 760], [1280, 720], [1440, 900], [1920, 1080]]) { await pg.setViewportSize({ width: w, height: h }); await rest(pg, 320);
      const q = await pg.evaluate(() => { const box = e => { e = document.querySelector(e); if (!e || e.offsetParent === null || getComputedStyle(e).visibility === 'hidden') return null; const r = e.getBoundingClientRect(); return r.width ? r : null; }, bad = [], over = (a, b) => { const p = box(a), q = box(b); if (p && q && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) bad.push(a + ' on ' + b); };
        document.querySelectorAll('.b3-t, .b3-sw button, .ws-bar button, .ws-bar a, .ws-coach button, .ws-path button, .an-b button, .an-h button').forEach(b => { const r = b.offsetParent && getComputedStyle(b).visibility !== 'hidden' ? b.getBoundingClientRect() : null, sc = b.closest('.ws-path, .an-panel'), s = sc && sc.getBoundingClientRect(); if (!r || !r.width || (s && (r.top < s.top - 1 || r.bottom > s.bottom + 1))) return; if (!b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) bad.push((b.textContent.trim() || b.getAttribute('aria-label')) + ' covered'); });
        [['.ws-coach', '.b3-sw'], ['.ws-coach', '.b3-tools'], ['.ws-path', '.ws-coach'], ['.ws-path', '.b3-tools'], ['.ws-path', '.b3-hint'], ['.an-panel', '.ws-coach'], ['.an-panel', '.ws-path'], ['.an-panel', '.b3-tools'], ['.an-panel', '.b3-sw'], ['.an-panel', '.ws-dock']].forEach(p => over(p[0], p[1]));
        const cut = [...document.querySelectorAll('#ws-row .ws-kit')].filter(k => { const t = k.querySelector('.ws-kw'); return k.offsetParent && (t.scrollHeight > t.clientHeight + 2 || k.scrollHeight > k.clientHeight + 2); }).map(k => k.getAttribute('data-kit')); return { bad, cut, wide: document.documentElement.scrollWidth - innerWidth }; });
      say(!q.bad.length && !q.cut.length && q.wide <= 0, `${state}, ${w} by ${h} px: ${JSON.stringify(q)}`); }
    say(!errs.length, `${state}, the console: ` + errs.slice(0, 4).join(' | ')); await pg.close(); }
  said.push('nothing lies on anything on fourteen shapes of screen');
  return 'Working backwards: ' + said.join('; ') + '.';
}

module.exports = { play };

if (require.main === module) {
  (async () => {
    const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'tests', 'screenshots')); fs.mkdirSync(OUT, { recursive: true });
    const { chromium } = loadPlaywright(), { flatBench } = require('./browser.js'), browser = flatBench(await chromium.launch()), problems = [];
    const said = await play(browser, { OUT, problems }); await browser.close(); console.log(said); if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  })().catch(e => { console.error(e); process.exit(1); });
}
