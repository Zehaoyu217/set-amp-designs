/* The Workshop's sounds (GAME.md section 20): Listen's tone carries the build's own harmonics at a fixed safe peak,
   with hum and noise at their true level against it (or 40 dB up when asked, never above the tone), harmonics past
   the Nyquist frequency left out, fades at both ends, and words that say how far down hum and noise sit; the click
   and the mains hum stay short and quiet. Then two real builds through the bench: Plinth 45 (hum and noise far
   below the tone) and Bartola's 71A (no hum, filament-bias noise about 55 dB down).
   Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const Snd = require(path.join(ROOT, 'app', 'game', 'sound.js'));
const TAU = 2 * Math.PI;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, (what || '') + ': ' + a + ' not within ' + tol + ' of ' + b);
const cycle = (n, f) => Array.from({ length: n }, (_, i) => f(TAU * i / n));
// a repeatable random for the noise
function seeded(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const RATE = 48000, MID = [Math.round(0.2 * RATE), Math.round(2.2 * RATE)];
const peak = (xs, a, b) => { let p = 0; for (let i = a; i < b; i++) p = Math.max(p, Math.abs(xs[i])); return p; };

test('one bin of the DFT gives a harmonic\'s size and phase', () => {
  const h = Snd.harmonic(cycle(48, x => 2 * Math.cos(3 * x + 0.3)), 3);
  near(h.a, 2, 1e-9, 'size'); near(h.ph, 0.3, 1e-9, 'phase');
});

test('a recipe keeps the shape: harmonics relative to the fundamental, hum and noise relative to the signal', () => {
  const xs = cycle(48, x => 5 + Math.sin(x) + 0.01 * Math.sin(2 * x));   // a DC offset, a sine, 1 % second harmonic
  const r = Snd.recipe(xs, 0.01, 120, 0.001);
  near(r.harm[0].a, 1, 1e-12); near(r.harm[1].a, 0.01, 1e-9, 'second');
  assert.ok(r.harm.slice(2).every(h => h.a < 1e-9), 'nothing past the second');
  assert.equal(r.harm.length, 23);
  near(r.sig_rms, Math.sqrt((1 + 1e-4) / 2), 1e-9, 'signal rms leaves out the DC');
  near(r.hum.rel, 0.01 / r.sig_rms, 1e-12); assert.equal(r.hum.hz, 120); near(r.noise.rel, 0.001 / r.sig_rms, 1e-12);
  assert.equal(Snd.recipe(cycle(48, () => 3), 0.01, 120, 0), null, 'no signal, no tone');
  assert.equal(Snd.recipe(xs, 0, null, 0).hum, null);
  assert.equal(Snd.recipe(xs, 1e-3, null, 0).hum.hz, 100, 'a hum with no frequency given plays at 100 Hz');
});

test('the tone plays at the fixed peak with fades at both ends, whatever the amp\'s level', () => {
  for (const amp of [0.01, 1, 40]) {
    const r = Snd.recipe(cycle(48, x => amp * Math.sin(x)), 0, null, 0), xs = Snd.render(r, { rate: RATE });
    assert.equal(xs.length, Math.round(Snd.SECS * RATE));
    near(peak(xs, MID[0], MID[1]), Snd.PEAK, 1e-3, 'peak at ' + amp + ' V');
    near(Snd.rms(xs, MID[0], MID[1]), Snd.PEAK / Math.SQRT2, 1e-3, 'rms');
    assert.equal(xs[0], 0); assert.ok(Math.abs(xs[xs.length - 1]) < 1e-6);
  }
});

test('a clipped wave keeps its harmonics and buzzes; past the Nyquist frequency they are left out', () => {
  const clip = cycle(48, x => Math.max(-0.6, Math.min(0.6, Math.sin(x)))), r = Snd.recipe(clip, 0, null, 0);
  assert.ok(r.harm[2].a > 0.05, 'a strong third');
  // at 4 kHz the Nyquist frequency is 2 kHz: 220 Hz times 9 stays, times 10 goes
  const lo = Snd.render(r, { rate: 4000, secs: 1 }), hi = Snd.render({ harm: r.harm.filter(h => h.k <= 9) }, { rate: 4000, secs: 1 });
  let d = 0; for (let i = 0; i < lo.length; i++) d = Math.max(d, Math.abs(lo[i] - hi[i]));
  assert.ok(d < 1e-6, 'only the harmonics below 2 kHz: ' + d);
});

test('hum and noise sit at their true level against the tone, 40 dB up when raised, never above the tone', () => {
  const sine = cycle(48, x => Math.sin(x)), sig = Math.SQRT1_2;
  const base = Snd.render(Snd.recipe(sine, 0, null, 0), { rate: RATE });
  const part = (hum, noise, raise) => {
    const xs = Snd.render(Snd.recipe(sine, hum, 100, noise), { rate: RATE, raise, random: seeded(7) });
    return Snd.rms(xs.map((v, i) => v - base[i]), MID[0], MID[1]) / Snd.rms(base, MID[0], MID[1]);
  };
  near(part(0.1 * sig, 0), 0.1, 0.002, 'hum at -20 dB');
  near(part(0.05 * sig, 0), 0.05, 0.001, 'hum at -26 dB');
  near(part(0, 0.1 * sig), 0.1, 0.004, 'noise at -20 dB');
  near(part(1e-4 * sig, 0, Snd.RAISE_DB), 1e-2, 2e-4, 'hum at -80 dB raised to -40');
  near(part(0, 1e-4 * sig, Snd.RAISE_DB), 1e-2, 4e-4, 'noise at -80 dB raised to -40');
  near(part(0.5 * sig, 0, Snd.RAISE_DB), 1, 0.02, 'raised hum stops at the tone\'s own level');
});

test('the words say how far down hum and noise sit, when they cannot be heard, and the phone speaker\'s limit', () => {
  const sig = 1, r = { hum: { hz: 120, rel: Math.pow(10, -97 / 20) / sig }, noise: { rel: Math.pow(10, -102 / 20) } };
  assert.equal(Snd.words(r, false), 'Hum 97 dB below the tone, filament noise 102 dB below the tone. Hum and filament noise are too quiet to hear.');
  assert.equal(Snd.words(r, true), 'Raised 40 dB to hear them: hum 57 dB below the tone, filament noise 62 dB below the tone. Filament noise is too quiet to hear. Hum at 120 Hz barely comes through a phone speaker; headphones play it.');
  assert.equal(Snd.words({ hum: null, noise: { rel: Math.pow(10, -55 / 20) } }, false), 'Filament noise 55 dB below the tone.');
  assert.equal(Snd.words({ hum: null, noise: null }, false), 'No hum and no filament noise reach the output.');
  // what the report does not know is left out, and said
  assert.equal(Snd.words({ hum: null, hum_unknown: true, noise: null, noise_unknown: true }, false), 'Hum and filament noise are left out: the supplies here have no model yet.');
  assert.equal(Snd.words({ hum: null, noise: null, noise_unknown: true }, false), 'No hum reaches the output. Filament noise is left out: no filament supply here has a model yet.');
  assert.equal(Snd.words({ hum: null, hum_unknown: true, noise: null }, false), 'No filament noise reaches the output. Hum is left out: a supply here has no ripple model yet.');
  assert.ok(!/phone/.test(Snd.words({ hum: { hz: 300, rel: 0.01 }, noise: null }, false)), 'a 300 Hz hum gets through a phone');
});

test('from a hum tree, hum is unknown wherever the report shows it unknown; noise is the known part', () => {
  const c = cycle(48, t => Math.sin(t)), sig = Snd.rms(c);
  const known = { missing: false, total_rms: 1e-3, hz: 120, noise_rms: 2e-4, filament: { rows: [{ stage: 0 }], unknown: [], missing: [] } };
  const k = Snd.fromHum(c, known);
  assert.equal(k.hum_unknown, false); assert.equal(k.hum.hz, 120);
  near(k.hum.rel, 1e-3 / sig, 1e-12, 'hum'); near(k.noise.rel, 2e-4 / sig, 1e-12, 'noise');
  const bplus = Snd.fromHum(c, Object.assign({}, known, { missing: true }));
  assert.equal(bplus.hum, null); assert.equal(bplus.hum_unknown, true, 'a B+ supply with no ripple model');
  near(bplus.noise.rel, 2e-4 / sig, 1e-12, 'noise still plays');
  const fil = Snd.fromHum(c, Object.assign({}, known, { filament: { unknown: [{ stage: 0 }], missing: [] } }));
  assert.equal(fil.hum, null); assert.equal(fil.hum_unknown, true, 'a filament regulator whose ripple is not known');
  const none = Snd.fromHum(c, null);
  assert.equal(none.hum_unknown, true); assert.equal(none.noise, null); assert.equal(none.noise_unknown, true, 'no supply modelled: noise unknown too');
  const nofil = Snd.fromHum(c, Object.assign({}, known, { filament: { rows: [], unknown: [], missing: [] } }));
  assert.equal(nofil.noise_unknown, true, 'no modelled filament supply: the report shows no noise figure'); assert.equal(nofil.hum_unknown, false);
  assert.equal(Snd.fromHum(c, Object.assign({}, known, { total_rms: 0, noise_rms: 0 })).hum_unknown, false, 'known and zero is none');
});

test('the click and the mains hum are short, quiet and start and end near silence', () => {
  const c = Snd.click({ rate: RATE, random: seeded(3) }), m = Snd.mains({ rate: RATE, hz: 120, secs: 2.5 });
  assert.equal(c.length, Math.round(0.04 * RATE)); assert.ok(peak(c, 0, c.length) <= 0.2);
  assert.ok(Math.abs(c[c.length - 1]) < 0.01);
  assert.equal(m.length, Math.round(2.5 * RATE)); assert.ok(peak(m, 0, m.length) <= 0.12);
  assert.equal(m[0], 0); assert.ok(Math.abs(m[m.length - 1]) < 1e-6);
});

test('real builds: Plinth 45 plays hum and noise far below the tone, the 71A only its filament-bias noise, a build whose supplies are only stated neither', () => {
  globalThis.window = globalThis;
  const Ds = require(path.join(ROOT, 'app', 'designs.js')), M = require(path.join(ROOT, 'app', 'modules.js'));
  const C = require(path.join(ROOT, 'app', 'game', 'catalogue.js')), Bd = require(path.join(ROOT, 'app', 'game', 'board.js')), G = require(path.join(ROOT, 'app', 'game', 'goals.js'));
  require(path.join(ROOT, 'app', 'data.js'));
  const B = require(path.join(ROOT, 'app', 'bench.js')), D = globalThis.SET_DATA, by = l => Object.fromEntries(l.map(x => [x.id, x]));
  const tubes = by(D.tubes), modules = by(D.modules), parts = by(D.parts); Ds.setModules(modules); M.setParts(parts);
  const env = { tubes, modules, parts }, cat = C.build(D), designs = by(D.designs);
  const listen = (id, d) => {
    const rec = Bd.open(d || designs[id], cat), L = G.run(rec, env, cat, G.levelFor(rec.type));
    assert.ok(!L.error && !L.blocked, id + ' runs');
    const H = L.e.tree ? L.e.tree.hum : null, tr = B.trace(L.e.chain, L.e.dl.vinPk, 48);
    return Snd.fromHum(tr.out, H);
  };
  const p = listen('plinth-45');
  assert.equal(p.hum.hz, 120);
  assert.ok(Snd.db(p.hum.rel) < -80 && Snd.db(p.noise.rel) < -80, 'Plinth 45: hum ' + Snd.db(p.hum.rel).toFixed(1) + ' dB, noise ' + Snd.db(p.noise.rel).toFixed(1) + ' dB');
  assert.ok(p.harm[1].a < 0.01, 'a clean second harmonic under 1 %');
  assert.match(Snd.words(p, false), /Hum and filament noise are too quiet to hear\.$/);
  assert.match(Snd.words(p, true), /^Raised 40 dB to hear them: hum \d+ dB below the tone/);
  const b = listen('bartola-71a');
  assert.equal(b.hum, null); assert.equal(b.hum_unknown, true, 'the 71A\'s B+ supply has no ripple model: hum unknown, not none');
  const nb = Snd.db(b.noise.rel); assert.ok(nb > -65 && nb < -45, '71A filament-bias noise ' + nb.toFixed(1) + ' dB');
  assert.equal(Snd.words(b, false), 'Filament noise ' + Math.round(-nb) + ' dB below the tone. Hum is left out: a supply here has no ripple model yet.');
  const xs = Snd.render(b, { rate: RATE });
  assert.ok(xs.every(Number.isFinite)); near(peak(xs, MID[0], MID[1]), Snd.PEAK, 0.01, '71A peak');
  // supplies stated, not modelled: the report shows neither figure
  const bare = JSON.parse(JSON.stringify(designs['bartola-eml20a'])); bare.supplies.forEach(x => { delete x.use; delete x.params; delete x.assumed; });
  const e = listen('bartola-eml20a, its supplies only stated', bare);
  assert.equal(e.hum_unknown, true); assert.equal(e.noise_unknown, true);
  assert.equal(Snd.words(e, false), 'Hum and filament noise are left out: the supplies here have no model yet.');
});
