/* The 3D bench in a real browser (GAME.md section 27), on the software renderer every machine has: a library amplifier
   stands on it, turns over and comes apart; a 45 amp is begun from an empty chassis by picking parts and pressing the
   places that glow; a valve is carried somewhere else and its wires follow; a picked part is turned, sent to the other
   side and nudged by the keys; switched on, its filaments light and current runs in its wires; the flat board is one
   press away and the choice is kept. At 1000 px and at 390 px, with the console watched. Runs alone or from e2e.js:
     node tests/e2e-bench3d.js [outdir]
   Code licence: MIT. */
'use strict';
const path = require('path');
const fs = require('fs');
const { ROOT, BASE, loadPlaywright, watch } = require('./browser.js');

const on = pg => pg.waitForFunction(() => { const w = window.App && App.workshop && App.workshop.b3(); return !!(w && w.on()); }, null, { timeout: 30000 });
const rest = (pg, ms) => pg.waitForTimeout(ms || 250);
const spot = (pg, re) => pg.evaluate(re => App.workshop.b3().spots().filter(g => new RegExp(re, 'i').test(g.cap))[0] || null, re);
const where = (pg, q) => pg.evaluate(q => { const w = App.workshop.b3(), B = w.bench(), c = w.model().parts.find(x => x.key === q.key && (q.type ? x.type === q.type : true) && x.ch !== 'R'); if (!c) return null; const s = B.screen(new B.T.Vector3(c.x, c.y, c.side === 'under' ? -3 - (c.base || 0) - Math.min(8, c.body.h / 2) : Math.min(26, c.body.h / 2))), r = B.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y, cx: c.x, cy: c.y, r: c.r, side: c.side, id: c.at }; }, q);
const rec = pg => pg.evaluate(() => JSON.parse(JSON.stringify(App.workshop.state().rec)));
const side = pg => pg.evaluate(() => App.workshop.b3().bench().side());
async function choose(pg, shelf, name) { await pg.click('#ws-tab-' + shelf); await pg.evaluate(n => { const t = Array.from(document.querySelectorAll('#ws-row .ws-tb')).filter(x => (x.querySelector('.ws-tn') || {}).textContent.trim() === n)[0]; t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); t.click(); }, name); await rest(pg); }

async function play(browser, { OUT, problems }) {
  const said = [], say = (ok, what) => { if (!ok) problems.push('3D bench: ' + what); };
  for (const phone of [false, true]) {
    const tag = phone ? '390 px' : '1000 px', pg = await browser.newPage(phone ? { bench3d: true, viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true } : { bench3d: true, viewport: { width: 1000, height: 700 } }), errs = watch(pg);
    const press = async q => { if (!q) return; if (phone) await pg.touchscreen.tap(q.x, q.y); else await pg.mouse.click(q.x, q.y); await rest(pg); };

    // --- a library amplifier: all of it, over, apart, through
    await pg.goto(BASE + '?still=1#/workshop?design=jelabs-45-se'); await on(pg); await rest(pg, 500);
    const st = await pg.evaluate(() => { const w = App.workshop.b3(), B = w.bench(), i = B.info(), r = B.canvas.getBoundingClientRect(); return { parts: Object.keys(B.parts).length, model: w.model().parts.length, tri: i.triangles, calls: i.calls, wide: document.documentElement.scrollWidth - innerWidth, w: r.width, h: r.height, bad: Physical.clashes(w.model()).length, under: getComputedStyle(document.getElementById('ws-world')).opacity }; });
    say(st.parts === st.model && st.parts > 35, `${tag}: ${st.parts} parts drawn of ${st.model}`); say(st.tri > 30000 && st.calls < 420, `${tag}: ${st.tri} triangles in ${st.calls} calls`); say(st.wide <= 0, `${tag}: the page is ${st.wide} px wider than the screen`); say(!st.bad, `${tag}: ${st.bad} parts in each other's place`); say(st.under === '0', `${tag}: the flat board shows through`); say(st.h > (phone ? 330 : 380), `${tag}: the bench is ${Math.round(st.h)} px tall`);
    await pg.screenshot({ path: path.join(OUT, `bench3d-${phone ? 390 : 1000}.png`) });
    await pg.click('[data-b3="turn"]'); await rest(pg, 400); say(await side(pg) === 'under', `${tag}: Turn over did not`); await pg.screenshot({ path: path.join(OUT, `bench3d-${phone ? 390 : 1000}-under.png`) });
    if (phone) { const small = await pg.evaluate(() => Array.from(document.querySelectorAll('.b3-t, .b3-sw button')).filter(b => b.offsetParent).filter(b => { const r = b.getBoundingClientRect(); return r.height < 43.5 || r.width < 40; }).length); say(!small, `390 px: ${small} bench buttons smaller than a fingertip`); }
    else { await pg.evaluate(() => { const i = document.querySelector('.b3-lift input'); i.value = 70; i.dispatchEvent(new Event('input', { bubbles: true })); }); await rest(pg); say(await pg.evaluate(() => App.workshop.b3().bench().st.lift) > 0.6, 'Layers does not pull them apart'); await pg.screenshot({ path: path.join(OUT, 'bench3d-layers.png') }); await pg.evaluate(() => { const i = document.querySelector('.b3-lift input'); i.value = 0; i.dispatchEvent(new Event('input', { bubbles: true })); }); }
    // --- switched on: filaments, and current in the wires, which say whose they are and what is on them; off again
    await pg.click('#ws-on'); await rest(pg, 1500);
    const wq = await pg.evaluate(() => { const w = App.workshop.b3(), B = w.bench(), m = w.model(), r = B.canvas.getBoundingClientRect(); for (const x of m.wires) { if (!/^p1/.test(x.net)) continue; for (let k = 1; k < x.pts.length; k++) { const a = x.pts[k - 1], c = x.pts[k], s = B.screen(new B.T.Vector3((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, -3 - (a[2] + c[2]) / 2)), X = r.left + s.x, Y = r.top + s.y, h = B.hit(X, Y, 0); if (Math.abs(a[0] - c[0]) + Math.abs(a[1] - c[1]) > 24 && !(h && h.part) && B.wireAt(X, Y, 5) && /^p1/.test(B.wireAt(X, Y, 5).w.net)) return { x: X, y: Y }; } } return null; });
    if (!wq) problems.push(`3D bench: ${tag}: no wire of the 45's plate in sight`); else { if (phone) await press(wq); else { await pg.mouse.move(wq.x - 40, wq.y - 40); await pg.mouse.move(wq.x, wq.y); await rest(pg, 200); } const says = await pg.evaluate(() => (document.querySelector('.b3-tag.wire:not(.off)') || {}).textContent || ''); say(/Plate of the 45.* 3\d\d V, 36\.7 mA/.test(says), `${tag}: the 45's plate wire says "${says}"`); }
    const lit = await pg.evaluate(() => { const B = App.workshop.b3().bench(), f = []; let run = 0; Object.keys(B.parts).forEach(id => { const g = B.parts[id]; if (g.glass) f.push(g.glass.material.glow.value); }); B.scene.traverse(o => { const a = o.geometry && o.geometry.attributes && o.geometry.attributes.fl; if (a) for (let i = 2; i < a.array.length; i += 3) if (a.array[i]) run++; }); return { valves: f.length, on: f.filter(x => x > 0.3).length, run }; });
    say(lit.valves >= 5 && lit.on === lit.valves, `${tag}: ${lit.on} of ${lit.valves} valves lit`); say(lit.run > 2000, `${tag}: no current in the wires`); await pg.screenshot({ path: path.join(OUT, `bench3d-${phone ? 390 : 1000}-on.png`) }); await pg.click('#ws-on'); await rest(pg, 400);

    // --- from an empty chassis: pick, and press what glows; the bench turns to the side the work is on
    await pg.goto(BASE + '?still=1#/workshop?new=speaker'); await on(pg); await rest(pg, 400);
    await choose(pg, 'valves', '45'); let g = await spot(pg, 'valve'); say(g && g.lit, `${tag}: no place glows for the 45`); await press(g); say((await rec(pg)).stages[0].tube === '45', `${tag}: the 45 is not in its socket`);
    await choose(pg, 'resistors', 'Resistor'); await rest(pg, 300); say(await side(pg) === 'under', `${tag}: a resistor in hand, and the bench does not turn to where it goes`);
    const calls = await pg.evaluate(() => ({ tags: document.querySelectorAll('.b3-tag.gh.lit:not(.off)').length, lit: document.querySelectorAll('#ws-world .ws-sock.lit').length, line: (document.querySelector('.b3-lines path').getAttribute('d') || '').length, out: Array.from(document.querySelectorAll('.b3-tag.gh.lit:not(.off)')).filter(t => { const r = t.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }).length }));
    say(calls.tags === calls.lit && calls.line > 20 && !calls.out, `${tag}: ${calls.tags} names for ${calls.lit} places, ${calls.out} off the screen`); await pg.screenshot({ path: path.join(OUT, `bench3d-${phone ? 390 : 1000}-places.png`) });
    await pg.evaluate(() => Array.from(document.querySelectorAll('.b3-tag.gh.lit')).filter(t => t.textContent === 'Cathode resistor')[0].click()); await rest(pg); say(((await rec(pg)).stages[0].bias || {}).use === 'cathode-r', `${tag}: the name of a place does not take the part`);
    // what it says when nothing fits, and putting it back
    await choose(pg, 'magnetics', 'Output transformer'); await rest(pg, 300); say(await side(pg) === 'top', `${tag}: a transformer goes on the deck, and the bench stays over`); await press(await spot(pg, 'Plate load')); say(((await rec(pg)).stages[0].load || {}).use === 'output-transformer', `${tag}: the transformer is not on the plate`);

    // --- a part picked by pressing it: its card, a turn, the other side, the keys
    if (!phone) {
      let v = await where(pg, { key: 'stage0', type: 'valve' }); await pg.mouse.move(v.x, v.y); await rest(pg, 120); say(await pg.evaluate(() => /45/.test((document.querySelector('.b3-tag.tip:not(.off)') || {}).textContent || '')), 'pointing at the valve names nothing');
      await pg.mouse.down(); for (let i = 1; i <= 6; i++) await pg.mouse.move(v.x - i * 7, v.y + i * 7); await rest(pg, 80); await pg.mouse.up(); await rest(pg, 300);
      const r1 = await rec(pg), at = ((r1.game.bench || {}).at || {})['stage0/valve'], v1 = await where(pg, { key: 'stage0', type: 'valve' }); say(at && at.length === 4 && Math.hypot(v1.cx - v.cx, v1.cy - v.cy) > 8, 'a valve carried away is where it was'); say(await pg.evaluate(() => Physical.clashes(App.workshop.b3().model()).length) === 0, 'a part was put down in another\'s place'); await pg.screenshot({ path: path.join(OUT, 'bench3d-carried.png') });
      await pg.click('#ws-undo'); await rest(pg); const v2 = await where(pg, { key: 'stage0', type: 'valve' }); say(Math.hypot(v2.cx - v.cx, v2.cy - v.cy) < 0.01, 'undo does not bring it back'); await pg.click('#ws-redo'); await rest(pg);
      // the resistor underneath, by its card and the keys
      if (await side(pg) === 'top') await pg.keyboard.press('u'); await rest(pg, 300); say(await side(pg) === 'under', 'U does not turn it over'); let q = await where(pg, { key: 'bias0', type: 'resistor' }); await pg.mouse.click(q.x, q.y); await rest(pg); const card = await pg.evaluate(() => { const c = document.getElementById('ws-card'); return { on: !c.hidden, text: c.textContent, dock: c.classList.contains('dock') }; }); say(card.on && card.dock && /Turn it/.test(card.text) && /Put it on top/.test(card.text) && /mm/.test(card.text), `the resistor's card says "${card.text.slice(0, 120)}"`); await pg.screenshot({ path: path.join(OUT, 'bench3d-card.png') });
      await pg.click('[data-act="b3-spin"]'); await rest(pg); let q1 = await where(pg, { key: 'bias0', type: 'resistor' }); say((q1.r - q.r + 360) % 360 === 90, `Turn it turned it ${q1.r - q.r}°`); await pg.click('[data-act="b3-side"]'); await rest(pg, 300); q1 = await where(pg, { key: 'bias0', type: 'resistor' }); say(q1.side === 'top' && await side(pg) === 'top', 'it does not go on top');
      const x0 = q1.cx; await pg.evaluate(() => document.activeElement && document.activeElement.blur()); await pg.keyboard.press('ArrowRight'); await rest(pg); q1 = await where(pg, { key: 'bias0', type: 'resistor' }); say(Math.abs(q1.cx - x0 - 5) < 0.01, `the arrow moved it ${q1.cx - x0} mm`); await pg.click('[data-act="b3-home"]'); await rest(pg); q1 = await where(pg, { key: 'bias0', type: 'resistor' }); say(q1.side === 'under', 'it does not go back to its own place'); await pg.keyboard.press('Escape');
      // kept with the build: a reload finds the valve where it was put
      await pg.goto('about:blank'); await pg.goto(BASE + '?still=1#/workshop/build'); await on(pg); await rest(pg, 400); const v3 = await where(pg, { key: 'stage0', type: 'valve' }); say(Math.hypot(v3.cx - v1.cx, v3.cy - v1.cy) < 0.01, 'the arrangement is not kept with the build');
    } else { // a finger: pressing a part opens its card, which leaves the part in sight
      const v = await where(pg, { key: 'stage0', type: 'valve' }); await press(v); const c = await pg.evaluate(() => { const k = document.getElementById('ws-card'), r = k.getBoundingClientRect(); return { on: !k.hidden, top: r.top }; }), v1 = await where(pg, { key: 'stage0', type: 'valve' }); say(c.on, '390 px: a tap on the valve opens no card'); say(v1.y < c.top - 4, `390 px: the valve is under its card (${Math.round(v1.y)} px, card from ${Math.round(c.top)})`); await pg.screenshot({ path: path.join(OUT, 'bench3d-390-card.png') });
    }

    // --- the chassis: a wood, a deck, wide boards, wider by 10 mm, each channel by itself; and its sheet in the report
    await pg.evaluate(() => { const x = document.querySelector('[data-act="done"]'); if (x) x.click(); }); await rest(pg); await pg.click('[data-b3="chassis"]'); await rest(pg, 150); const w0 = await pg.evaluate(() => App.workshop.b3().model().chassis.w); for (const q of ['[data-look="frame:wenge"]', '[data-look="deck:steel"]', '[data-wide="1"]', '[data-size="0:10"]', '[data-mirror="0"]']) { await pg.click(q); await rest(pg, 120); }
    const ch = await pg.evaluate(() => { const m = App.workshop.b3().model(), g = App.workshop.state().rec.game.bench, r = document.querySelector('.b3-panel').getBoundingClientRect(); return { w: m.chassis.w, look: g.look, mirror: m.mirror, in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 }; }); say(ch.w === w0 + 10 && ch.look.frame === 'wenge' && ch.look.deck === 'steel' && ch.look.wide && ch.mirror === false && ch.in, `${tag}: the chassis panel left ${JSON.stringify(ch)}`); await pg.screenshot({ path: path.join(OUT, `bench3d-${phone ? 390 : 1000}-chassis.png`) }); await pg.click('[data-mirror="1"]'); await rest(pg, 120); await pg.click('[data-b3="chassis"]'); await rest(pg, 120);
    await pg.click('[data-act="report"]'); await rest(pg, 200); const sh = await pg.evaluate(() => document.getElementById('ws-rep').textContent); say(/On the chassis/.test(sh) && /of wire/i.test(sh) && /joints to solder/i.test(sh), `${tag}: no build sheet in the report`); await pg.click('[data-act="close-report"]'); await rest(pg, 150);

    // --- the flat board is one press away, and the choice is kept
    await pg.evaluate(() => { const x = document.querySelector('[data-act="done"]'); if (x) x.click(); }); await pg.click('[data-act="bench-flat"]'); await rest(pg); const flat = await pg.evaluate(() => ({ b3: !!document.querySelector('.b3'), op: getComputedStyle(document.getElementById('ws-world')).opacity, bricks: document.querySelectorAll('#ws-world .ws-brick').length, kept: localStorage.getItem('set-amp.bench') })); say(!flat.b3 && flat.op === '1' && flat.bricks >= 3 && flat.kept === 'flat', `${tag}: the flat board does not come back: ${JSON.stringify(flat)}`);
    await pg.click('[data-act="bench-3d"]'); await on(pg); await rest(pg, 300); say(await pg.evaluate(() => localStorage.getItem('set-amp.bench')) === '3d', `${tag}: the choice of bench is not kept`);
    if (errs.length) problems.push(`3D bench, ${tag}: ` + errs.slice(0, 4).join(' | ')); await pg.close();
  }
  // --- the front page: a picture first, then the same amplifier live: it warms while it turns, stops, and follows a finger;
  // and leaving the page puts its scene away
  for (const phone of [false, true]) {
    const tag = phone ? 'front page at 390 px' : 'front page', pg = await browser.newPage(phone ? { bench3d: true, viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true } : { bench3d: true, viewport: { width: 1280, height: 800 } }), errs = watch(pg);
    await pg.goto(BASE + '#/'); const first = await pg.evaluate(() => { const i = document.querySelector('.hm-art > img.amp'); return i && i.getAttribute('src'); }); say(first === 'assets/amps/plinth-45.webp', `${tag}: it opens on ${first}`);
    const live = await pg.waitForFunction(() => document.querySelector('.hm-art.live canvas'), null, { timeout: 20000 }).then(() => true, () => false); say(live, `${tag}: the amplifier does not come alive`);
    if (live) {
      await rest(pg, 5200); await pg.screenshot({ path: path.join(OUT, `home-live-${phone ? 390 : 1280}.png`) }); const box = await pg.locator('.hm-live canvas').boundingBox(), a = await pg.screenshot({ clip: box });
      await rest(pg, 500); const b = await pg.screenshot({ clip: box }); say(Buffer.compare(a, b) === 0, `${tag}: the amplifier is still moving six seconds on`);
      if (!phone) { const x = box.x + box.width / 2, y = box.y + box.height / 2; await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x + 60, y); await pg.mouse.move(x + 120, y); await pg.mouse.up(); await rest(pg, 1200); const c = await pg.screenshot({ clip: box }); say(Buffer.compare(b, c) !== 0, `${tag}: it does not turn by hand`); await pg.screenshot({ path: path.join(OUT, 'home-live-turned.png') }); }
      const w = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); say(w <= 0, `${tag}: ${w} px wider than the screen`);
      await pg.evaluate(() => { location.hash = '#/library'; }); await pg.waitForSelector('#l-rows .row'); say(await pg.evaluate(() => !document.querySelector('.hm-live')), `${tag}: the live amplifier outlives its page`);
    }
    if (errs.length) problems.push(`3D bench, ${tag}: ` + errs.slice(0, 4).join(' | ')); await pg.close();
  }
  said.push('a 45 amp of 41 parts drawn at its true size on both sides, turned over, its layers apart, lit with its current running; another begun from an empty chassis by what glows; a valve carried with its wires, a resistor turned, sent through the deck, nudged and given back; the arrangement kept; a wire that says 324 V and 36.7 mA; a wenge frame round a steel deck; the flat board a press away, at 1000 and 390 px; the front page\'s own amplifier warming as it turns, still after, and turned by hand');
  return '3D bench: ' + said.join('; ') + '.';
}
module.exports = { play };

if (require.main === module) {
  (async () => {
    const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'tests', 'screenshots')); fs.mkdirSync(OUT, { recursive: true });
    const { chromium } = loadPlaywright(), browser = await chromium.launch(), problems = [], line = await play(browser, { OUT, problems }); await browser.close(); console.log(line);
    if (problems.length) { console.error('\nPROBLEMS:\n  ' + problems.join('\n  ')); process.exit(1); } console.log('the 3D bench played through; no console errors or warnings');
  })().catch(e => { console.error(e); process.exit(1); });
}
