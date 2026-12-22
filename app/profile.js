/* SET amp designs: an amplifier's profiles (SPEC E33, GAME.md section 28), what the analyser draws, worked out from one run of
   the bench (Work.evaluate or GameGoals.run):
     distortion(e, vout)  the harmonics at a level, in the output and of each stage by itself, with their signs;
     against(e)           distortion from a thousandth of full power to past the clip;
     noise(e)             the noise with nothing playing, as a spectrum: the hum's lines from the supply and the filaments,
                          the hiss of valves and resistors (Bench.hiss), the filament regulators; and what of it an ear
                          at the listening place would notice (A-weighted, IEC 61672);
     response(e)          gain against frequency, both ends of the band;
     loads(e, list)       the most it makes before the clip into other loads on the same winding: a speaker is 8 ohms at few of
                          its frequencies;
     sheet(e, opts)       its figures, as a maker's sheet would list them.
   All plain data; every level in volts rms at the load unless it says so.
   In the browser it is window.Profile (after bench.js, supply.js and modules.js); in Node, require('./profile.js').
   Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./bench.js'), require('./supply.js'), require('./modules.js'));
  else root.Profile = factory(root.Bench, root.Supply, root.Modules);
})(typeof self !== 'undefined' ? self : this, function (B, Su, Ms) {
  'use strict';
  function db(r) { return 20 * Math.log10(r); }
  function clip(e) { var r = e.res; return { vinPk: r.maxIn.vinPk, voutPk: r.maxOut.vrms * Math.SQRT2 }; }
  function ohms(e) { return e.chain.load.ohms; }

  // ------------------------------------------------------------------ distortion
  /* At vout: { vout, watts, thd, harmonics: [{ n, r }] from the second (r against the fundamental), stages: [{ stage, name, h2, h3, thd,
     sign }], cancels }. sign: which way a stage's own second harmonic arrives at the output; two stages of opposite signs take from
     one another, and cancels is by how much of the larger. */
  function distortion(e, vout) {
    var d = B.distortionAt(e.chain, vout, 128, clip(e)), st = e.chain.stages, H = d.harmonics || [];
    var rows = (d.alone || []).map(function (a) { return { stage: a.stage, name: st[a.stage].name || st[a.stage].label || 'Stage ' + (a.stage + 1), h2: a.h2, h3: a.h3, thd: a.thd, sign: a.h2SignAtOutput }; });
    var plus = 0, minus = 0; rows.forEach(function (r) { if (r.sign > 0) plus += r.h2; else minus += r.h2; });
    return { vout: d.voutRms, asked: vout, watts: d.voutRms * d.voutRms / ohms(e), thd: d.thd, clipped: d.clipped, limit: d.limit, harmonics: H.map(function (r, i) { return { n: i + 1, r: Math.abs(r) }; }).slice(1, 10),
             h2: d.h2, h3: d.h3, stages: rows, cancels: Math.min(plus, minus) / Math.max(plus, minus, 1e-12) };
  }
  // from a thousandth of full power (30 dB down) to 1 dB past the clip: [{ vout, watts, thd, h2, h3 }]
  function against(e, n) {
    var top = e.res.maxOut.vrms, out = [], N = n || 26, k;
    for (k = 0; k < N; k++) { var v = top * Math.pow(10, (-32 + 33 * k / (N - 1)) / 20), d = B.distortionAt(e.chain, v, 64, clip(e)); out.push({ vout: d.voutRms, asked: v, watts: d.voutRms * d.voutRms / ohms(e), thd: d.thd, h2: d.h2, h3: d.h3, clipped: d.clipped }); }
    return { points: out, top: { vout: top, watts: e.res.maxOut.p } };
  }

  // ------------------------------------------------------------------ noise
  /* What an ear makes of a tone at f, against 1 kHz (A-weighting, IEC 61672-1): a factor on the voltage. */
  function aWeight(f) { var q = f * f, a = 12194 * 12194 * q * q / ((q + 20.6 * 20.6) * Math.sqrt((q + 107.7 * 107.7) * (q + 737.9 * 737.9)) * (q + 12194 * 12194)); return a * 1.2589; }
  // power of a spectrum white + pink / f through a weighting, over the audio band
  function over(white, pink, g) { var s = 0, n = 240, a = Math.log(20), b = Math.log(20000), h = (b - a) / n; for (var i = 0; i <= n; i++) { var f = Math.exp(a + h * i), w = g(f); s += (i && i < n ? 1 : 0.5) * (white * f + pink) * w * w * h; } return s; }
  /* { lines: [{ f, v, what }], white, pink (hiss densities at the output, V² a hertz and V²), reg (the regulators' noise, V rms, as white), hum, hiss,
       total (V rms), a (A-weighted), parts: [{ who, v }] the loudest first, unknown: [what is not known] }.
     The supply's lines come from its own stepped wave, harmonic by harmonic, each carried through the feeds and the stages at its
     own frequency; a filament on AC adds its line at twice the mains. */
  function noise(e, opts) {
    opts = opts || {}; var T = e.tree && !e.tree.error ? e.tree : null, H = B.hiss(e.chain), lines = [], unknown = [], k;
    if (T && T.hum) {
      var hz = T.hum.hz || 100, b0 = T.hum.bplus_rms || 0, fh = T.hum.filament, ac = fh ? fh.ripple_rms || 0 : 0;
      if (b0 > 0) {
        lines.push({ f: hz, v: b0, what: 'supply' });
        for (k = 2; k <= 6; k++) { var v = 0; try { v = lineAt(e, k, hz * k, opts); } catch (err) { v = 0; } if (v > 0) lines.push({ f: hz * k, v: v, what: 'supply' }); }
      }
      if (ac > 0) lines.push({ f: hz, v: ac, what: 'filament' });
      if (T.hum.missing) unknown.push('the ripple of a supply with no model');
      if (fh && fh.unknown && fh.unknown.length) unknown.push('a filament supply\'s noise');
    } else unknown.push('the supply');
    if (e.chain.stages.some(function (s) { return s.load && (s.load.kind === 'ccs' || s.load.kind === 'mu-follower'); })) unknown.push('the active plate loads\' own noise');
    var hum = Math.sqrt(lines.reduce(function (a, x) { return a + x.v * x.v; }, 0)), reg = T && T.hum && T.hum.noise_rms > 0 ? T.hum.noise_rms : 0, rw = reg * reg / 19980;
    var flat = function () { return 1; }, sum = over(H.white + rw, H.pink, flat) + hum * hum, a = over(H.white + rw, H.pink, aWeight) + lines.reduce(function (q, x) { var w = aWeight(x.f); return q + x.v * x.v * w * w; }, 0);
    var names = { source: 'the volume control', valve: null, stopper: 'a grid stopper', cathode: 'a cathode resistor', plate: 'a plate resistor', leak: 'a grid leak' };
    var parts = H.rows.map(function (r) { return { who: r.who === 'valve' ? 'the ' + (e.chain.stages[r.stage].name || 'valve') : r.who === 'source' && !(e.chain.source && e.chain.source.r > 0) ? 'the source' : names[r.who], stage: r.stage, v: r.out, kind: 'hiss' }; });
    if (reg) parts.push({ who: 'the filament regulators', v: reg, kind: 'reg' });
    if (hum) { var fl = lines.filter(function (x) { return x.what === 'filament'; })[0], sv = Math.sqrt(hum * hum - (fl ? fl.v * fl.v : 0)); if (sv > 0) parts.push({ who: 'the supply\'s ripple', v: sv, kind: 'hum' }); if (fl) parts.push({ who: 'the AC on a filament', v: fl.v, kind: 'hum' }); }
    parts.sort(function (x, y) { return y.v - x.v; });
    return { lines: lines, white: H.white, pink: H.pink, reg: reg, hum: hum, hiss: H.out, total: Math.sqrt(sum), a: Math.sqrt(a), parts: parts, unknown: unknown, hz: T && T.hum ? T.hum.hz : null };
  }
  // the supply's hum at the output from the k-th harmonic of its ripple
  function lineAt(e, k, f, opts) {
    var n = e.n, R = Ms.supplyTree(n, { tubes: opts.tubes, drawn: opts.drawn !== false, railsOnly: true, nth: k }).rails;
    var feeds = n.stages.map(function (s) { var q = R[s.feed], b = s.bias && s.bias.feed && R[s.bias.feed]; return { v_rms: q && q.ripple_rms || 0, bias_v_rms: b && b.ripple_rms || 0 }; });
    return Su.hum(e.chain, feeds, f, B).total_rms;
  }
  // the hiss and the regulators' noise at f, in V rms for a third of an octave, about the band over which an ear gathers noise into one loudness
  function floorAt(N, f) { var bw = f * (Math.pow(2, 1 / 6) - Math.pow(2, -1 / 6)); return Math.sqrt((N.white + N.reg * N.reg / 19980 + N.pink / f) * bw); }
  /* How loud a voltage at the load is where the listener sits, in dB SPL: the load's sensitivity, dB for a watt at a metre or for a
     milliwatt at the ear (GameEvents.humSpl's rule). */
  function spl(v, load, z) { var S = load && load.sensitivity; if (!S || !(v > 0)) return null; var p = v * v / (z || load.ohms); return S.db + 10 * Math.log10(p / (/mW/.test(S.per) ? 1e-3 : 1)); }

  // ------------------------------------------------------------------ response
  // [{ f, db }] from 5 Hz to 200 kHz, against 1 kHz
  function response(e, n) {
    var els = e.res.lowElements || [], N = n || 80, out = [], h = function (f) { var q = B.highGain(e.chain, f); return Math.sqrt(q[0] * q[0] + q[1] * q[1]); }, h1 = h(1000), l1 = els.length ? B.lowGain2(els, 1000) : 1, known = e.res.hf != null;
    for (var k = 0; k < N; k++) { var f = 5 * Math.pow(40000, k / (N - 1)); out.push({ f: f, db: 10 * Math.log10((els.length ? B.lowGain2(els, f) : 1) / l1) + (known ? db(h(f) / h1) : 0) }); }
    return { points: out, lf: e.res.lf, hf: e.res.hf, missing: e.res.highMissing || [] };
  }

  // ------------------------------------------------------------------ power into other loads, and the figures
  // the same amplifier with z ohms on its output: { z, vout, watts, thd (at the clip), limit }
  function into(e, z) { var ch = JSON.parse(JSON.stringify(e.chain)); ch.load.ohms = z; B.prepare(ch); var r = B.evaluate(ch); return { z: z, vout: r.maxOut.vrms, watts: r.maxOut.p, thd: r.maxOut.thd, limit: r.maxIn.limit }; }
  function loads(e, list) { return list.map(function (z) { return into(e, z); }); }
  // where the response has fallen by dB, on either side of 1 kHz: [low, high], null where it does not within 5 Hz to 200 kHz
  function edges(R, drop) {
    var P = R.points, at = function (from, step) { for (var i = from; P[i + step]; i += step) { var a = P[i], b = P[i + step]; if (a.db >= -drop && b.db < -drop) { var u = (a.db + drop) / (a.db - b.db); return Math.exp(Math.log(a.f) + u * Math.log(b.f / a.f)); } } return null; }, mid = 0;
    P.forEach(function (p, i) { if (Math.abs(Math.log(p.f / 1000)) < Math.abs(Math.log(P[mid].f / 1000))) mid = i; }); return [at(mid, -1), at(mid, 1)];
  }
  /* { power, vout, limit: { name, why }, lf, hf, lf1, hf1 (the band 1 dB down), zout, damping, gain (dB), sens (V rms in for full
     output), thd (at level vout), snr (dB, full output over the A-weighted noise), heat, highest }. */
  function sheet(e, opts) {
    var r = e.res, z = ohms(e), R = response(e, 160), e1 = edges(R, 1), N = noise(e, opts), T = e.tree && !e.tree.error ? e.tree : null, L = r.maxIn.limit;
    return { power: r.maxOut.p, vout: r.maxOut.vrms, ohms: z, limit: L ? { name: e.chain.stages[L.stage].name || 'a valve', why: L.why } : null, lf: r.lf || null, hf: r.hf || null, lf1: e1[0], hf1: r.hf != null ? e1[1] : null, zout: r.zout, damping: r.zout > 0 ? z / r.zout : null,
             gain: r.gainDb, sens: r.maxIn.vrms, thd: e.dl.thd, at: e.dl.voutRms, snr: N.a > 0 ? db(r.maxOut.vrms / N.a) : null, heat: T && T.heat ? T.heat.total_w : null, highest: T && T.highest && T.highest.v != null ? Math.abs(T.highest.v) : null };
  }

  return { distortion: distortion, against: against, into: into, loads: loads, edges: edges, sheet: sheet, noise: noise, response: response, aWeight: aWeight, floorAt: floorAt, spl: spl, db: db };
});
