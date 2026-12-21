/* The Workshop's sounds (GAME.md section 20): a click on snap, mains hum at switch-on, and Listen.
   Listen plays a few seconds of what the build puts out, as a tone. Its harmonics come from one cycle of the bench's own
   output wave at the play level (E10), so a clean stage sounds like a clean sine and a clipped one buzzes. Its hum comes
   from the supply model: a capacitor-input ripple, close to a sawtooth at the ripple frequency (harmonics falling as
   1/n), at the hum figure's level. Its noise is white, at the noise figure's level. Hum and noise keep their true level
   against the tone; the tone plays at one fixed, safe loudness (its peak at PEAK of full scale), whatever the amp's
   real output. Hum and noise can be raised 40 dB to hear what they are like, never above the tone itself; the page
   says when they are. Hum below about 150 Hz barely comes through a phone's speaker; the words say so.
   Pure functions that return samples, tested in node (tests/sound.test.js); the page plays them with Web Audio.
   In the browser window.GameSound. Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GameSound = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TAU = 2 * Math.PI, F0 = 220, PEAK = 0.2, RAISE_DB = 40, HEAR_DB = 60, PHONE_HZ = 150, SECS = 2.5, FADE = 0.06, TABLE = 2048;

  // harmonic k of one cycle of samples: its peak amplitude and phase (one bin of a DFT)
  function harmonic(xs, k) {
    var n = xs.length, re = 0, im = 0;
    for (var i = 0; i < n; i++) { var a = TAU * k * i / n; re += xs[i] * Math.cos(a); im -= xs[i] * Math.sin(a); }
    return { a: 2 * Math.sqrt(re * re + im * im) / n, ph: Math.atan2(im, re) };
  }
  function rms(xs, from, to) {
    from = from || 0; to = to == null ? xs.length : to;
    var s = 0; for (var i = from; i < to; i++) s += xs[i] * xs[i];
    return Math.sqrt(s / Math.max(1, to - from));
  }
  function db(rel) { return rel > 0 ? 20 * Math.log10(rel) : -Infinity; }

  /* What to play, from one cycle of the output (volts), the hum at the output (V rms) and its frequency (Hz), and the
     noise at the output (V rms): every harmonic the cycle can carry, relative to the fundamental in size and phase,
     and hum and noise relative to the signal's rms. A hum or a noise of null is unknown (not modelled), not none.
     Null when the cycle carries no signal. */
  function recipe(cycle, hum, hz, noise) {
    if (!cycle || cycle.length < 8) return null;
    var n = cycle.length, mean = 0, i; for (i = 0; i < n; i++) mean += cycle[i] / n;
    var xs = []; for (i = 0; i < n; i++) xs.push(cycle[i] - mean);
    var h1 = harmonic(xs, 1), sig = rms(xs); if (!(h1.a > 1e-12) || !(sig > 0)) return null;
    var harm = [];
    for (var k = 1; k < n / 2; k++) { var h = harmonic(xs, k); harm.push({ k: k, a: h.a / h1.a, ph: h.ph - k * h1.ph }); }
    return { harm: harm, sig_rms: sig,
             hum: hum > 0 ? { hz: hz > 0 ? hz : 100, rel: hum / sig } : null, hum_unknown: hum == null,
             noise: noise > 0 ? { rel: noise / sig } : null, noise_unknown: noise == null };
  }
  /* The recipe from a run's hum tree (tree.hum, null when no supply is modelled), by the report's own rule (work.js
     figures), so Listen never plays a level the report does not show: hum is unknown when a stage's B+ supply has no
     ripple model or a filament regulator's ripple or noise is not known; noise is the filament regulators' noise (the
     only noise the model carries), known where a stage has a modelled filament supply. */
  function fromHum(cycle, H) {
    var F = H && H.filament, humKnown = !!(H && !H.missing && !(F && F.unknown && F.unknown.length)),
        noiseKnown = !!(F && F.rows && F.rows.length);
    return recipe(cycle, humKnown ? H.total_rms : null, H ? H.hz : null, noiseKnown ? H.noise_rms : null);
  }

  // one period of a sum of cosines, sampled TABLE times
  function table(parts) {
    var t = new Float64Array(TABLE + 1);
    for (var i = 0; i <= TABLE; i++) { var s = 0, x = TAU * i / TABLE; for (var j = 0; j < parts.length; j++) s += parts[j].a * Math.cos(parts[j].k * x + parts[j].ph); t[i] = s; }
    return t;
  }
  function at(t, phase) { var u = (phase - Math.floor(phase)) * TABLE, i = Math.floor(u), w = u - i; return t[i] + (t[i + 1] - t[i]) * w; }
  function fades(n, rate) {
    var m = Math.max(1, Math.round(FADE * rate));
    return function (i) { return i < m ? 0.5 - 0.5 * Math.cos(Math.PI * i / m) : i > n - 1 - m ? 0.5 - 0.5 * Math.cos(Math.PI * (n - 1 - i) / m) : 1; };
  }

  /* Listen's samples: o.rate (48000), o.secs (2.5), o.f0 (220 Hz), o.raise (dB added to hum and noise), o.random (for
     tests). The tone's peak sits at PEAK of full scale; hum and noise sit at their level against the tone's rms, never
     above it even when raised. Harmonics at or past the Nyquist frequency are left out. */
  function render(r, o) {
    o = o || {};
    var rate = o.rate || 48000, n = Math.round(rate * (o.secs || SECS)), out = new Float32Array(n);
    var f0 = o.f0 || F0, up = Math.pow(10, (o.raise || 0) / 20), rnd = o.random || Math.random;
    var keep = r.harm.filter(function (h) { return h.k * f0 < rate / 2; }), tone = table(keep);
    var pk = 0, i; for (i = 0; i < TABLE; i++) pk = Math.max(pk, Math.abs(tone[i]));
    var scale = pk > 0 ? PEAK / pk : 0, s2 = 0;
    keep.forEach(function (h) { s2 += h.a * h.a / 2; });
    var toneRms = scale * Math.sqrt(s2);
    // hum: a sawtooth's harmonics up to 8 kHz (and below the Nyquist frequency), its own rms to 1, then to its level
    var hum = null;
    if (r.hum && r.hum.rel > 0) {
      var parts = [], h2 = 0;
      for (var m = 1; m * r.hum.hz <= Math.min(8000, rate / 2 - 1) && m <= 80; m++) { parts.push({ k: m, a: 1 / m, ph: -Math.PI / 2 }); h2 += 1 / (m * m) / 2; }
      if (parts.length) hum = { hz: r.hum.hz, t: table(parts), g: Math.min(1, r.hum.rel * up) * toneRms / Math.sqrt(h2) };
    }
    // noise: the sum of two uniforms less one (a triangle, rms 1/sqrt(6): white to the ear), its rms to 1, then to its level
    var nz = r.noise && r.noise.rel > 0 ? Math.min(1, r.noise.rel * up) * toneRms * Math.sqrt(6) : 0;
    var w = fades(n, rate);
    for (i = 0; i < n; i++) {
      var x = scale * at(tone, f0 * i / rate);
      if (hum) x += hum.g * at(hum.t, hum.hz * i / rate);
      if (nz) x += nz * (rnd() + rnd() - 1);
      out[i] = Math.max(-1, Math.min(1, x * w(i)));
    }
    return out;
  }

  /* The click of a brick going home: a 3 ms tick of filtered noise over a short low knock, about 40 ms, quiet. */
  function click(o) {
    o = o || {};
    var rate = o.rate || 48000, n = Math.round(0.04 * rate), out = new Float32Array(n), rnd = o.random || Math.random, lp = 0;
    for (var i = 0; i < n; i++) {
      var t = i / rate, x = rnd() * 2 - 1; lp += 0.35 * (x - lp);
      var tick = lp * Math.exp(-t / 0.003), knock = Math.sin(TAU * 170 * t) * Math.exp(-t / 0.012);
      out[i] = 0.12 * (0.6 * tick + 0.8 * knock) * (i > n - 48 ? (n - i) / 48 : 1);
    }
    return out;
  }

  /* The mains hum of a transformer as the amp comes on: the ripple frequency and two overtones, rising in 80 ms and
     fading over o.secs (the switch-on's length), quiet. */
  function mains(o) {
    o = o || {};
    var rate = o.rate || 48000, secs = Math.max(0.3, o.secs || 1.2), hz = o.hz || 100, n = Math.round(secs * rate), out = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var t = i / rate, env = Math.min(1, t / 0.08) * Math.pow(1 - t / secs, 2);
      out[i] = 0.06 * env * (Math.sin(TAU * hz * t) + 0.5 * Math.sin(TAU * 2 * hz * t + 0.4) + 0.25 * Math.sin(TAU * 3 * hz * t + 1.1));
    }
    return out;
  }

  /* The words beside the sound: how far below the tone hum and noise sit as played, whether they can be heard, and the
     phone speaker's limit when an audible hum sits below it. */
  function words(r, raised) {
    var up = raised ? RAISE_DB : 0, said = [], quiet = [], humHeard = false;
    [['hum', r.hum], ['filament noise', r.noise]].forEach(function (p) {
      if (!p[1]) return;
      var below = Math.max(0, Math.round(-db(p[1].rel) - up));
      said.push(p[0] + ' ' + below + ' dB below the tone');
      if (below > HEAR_DB) quiet.push(p[0]); else if (p[0] === 'hum') humHeard = true;
    });
    var hu = !!r.hum_unknown, nu = !!r.noise_unknown;
    var gap = hu && nu ? 'Hum and filament noise are left out: the supplies here have no model yet.'
      : hu ? 'Hum is left out: a supply here has no ripple model yet.'
      : nu ? 'Filament noise is left out: no filament supply here has a model yet.' : '';
    if (!said.length) {
      // nothing to play beside the tone: say what is known to be none, then what is left out
      var none = !hu && !nu ? 'No hum and no filament noise reach the output.' : !hu ? 'No hum reaches the output.' : !nu ? 'No filament noise reaches the output.' : '';
      return none + (none && gap ? ' ' : '') + gap;
    }
    var s = (raised ? 'Raised ' + RAISE_DB + ' dB to hear them: ' : '') + said.join(', ') + '.';
    s = s.charAt(0).toUpperCase() + s.slice(1);
    if (quiet.length) { var q = quiet.join(' and '); s += ' ' + q.charAt(0).toUpperCase() + q.slice(1) + (quiet.length > 1 ? ' are' : ' is') + ' too quiet to hear.'; }
    if (humHeard && r.hum.hz < PHONE_HZ) s += ' Hum at ' + Math.round(r.hum.hz) + ' Hz barely comes through a phone speaker; headphones play it.';
    return s + (gap ? ' ' + gap : '');
  }

  return { F0: F0, PEAK: PEAK, RAISE_DB: RAISE_DB, HEAR_DB: HEAR_DB, PHONE_HZ: PHONE_HZ, SECS: SECS,
           harmonic: harmonic, rms: rms, db: db, recipe: recipe, fromHum: fromHum, render: render, click: click, mains: mains, words: words };
});
