/* G3: the Workshop's events (GAME.md section 13). Every event comes from a computed quantity, none from a guess:
   E14's stress rows (a plate past its rating, a part over its voltage, heat or current, a regulator short at the
   trough), E13's convergence, and the bench at the drive level (clipping, short of gain, hum at the listener).
     GameEvents.from(run, ctx) -> [{ type, tier, key, words, when }]
       run: { sp (E13), stress (E14 rows), e (W.evaluate) }
       ctx: { plots (Board.project), tubes, level: { value, unit }, load: { ohms, kind, sensitivity }, source: { v_rms } }
     tier: fail or warn. key: the plot it pins to. when: at switch-on, in use, or playing (with the signal on).
   Sorted: failures first; within a tier, what happens at switch-on first.
   Code licence: MIT. */
(function (root) {
  'use strict';

  // E14's quantity and level -> the event's type
  var TYPES = { plate: { warn: 'plate-hot', fail: 'valve-fails' }, heat: { warn: 'part-hot', fail: 'smoke' }, volts: { warn: 'over-voltage', fail: 'over-voltage' },
    current: { warn: 'over-current', fail: 'saturates' }, peak: { warn: 'rectifier', fail: 'rectifier' }, piv: { warn: 'rectifier', fail: 'rectifier' },
    cin: { warn: 'rectifier', fail: 'rectifier' }, margin: { warn: 'drops-out', fail: 'drops-out' } };
  var WHEN = { 'at switch-on': 0, 'in use': 1, playing: 2 };
  // a quiet room, at the listener (GAME.md section 13)
  var QUIET_DB_SPL = 20;

  function sig(v, n) { return Number(Number(v).toPrecision(n || 2)); }
  function power(p) { return p < 1 ? (p < 0.01 ? sig(p * 1000, 2) : Math.round(p * 1000)) + ' mW' : sig(p, p < 10 ? 2 : 3) + ' W'; }
  function volts(v) { return sig(v, v < 1 ? 2 : 3) + ' V'; }
  function tubeName(id, tubes) { var t = tubes && tubes[id]; return String((t && t.name) || id || 'valve').replace(/\s*\(.*\)\s*$/, ''); }

  // an E14 row's key (stageN, biasN, loadN, supply:<id>, ...) -> the plot it shows on
  function plotKey(key, plots) {
    if (/^load\d+$/.test(key)) return 'plate' + key.slice(4);
    if (/^supply:/.test(key)) { var id = key.slice(7), p = (plots || []).filter(function (q) { return q.supply === id; })[0]; return p ? p.key : null; }
    return key;
  }
  function stagePlot(i, plots) {
    var p = (plots || []).filter(function (q) { return q.stage === i && (q.kind === 'stage' || q.kind === 'follower'); })[0];
    return p ? p.key : 'stage' + i;
  }

  function fromStress(rows, plots) {
    var out = [];
    (rows || []).forEach(function (x) {
      if (x.level !== 'warn' && x.level !== 'fail') return;
      var t = TYPES[x.q] || { warn: 'part-warn', fail: 'part-fails' }, key = plotKey(x.key, plots);
      if (!key) return;
      out.push({ type: t[x.level], tier: x.level, key: key, when: x.when || 'in use', words: x.words || (x.role + ': ' + sig(x.value, 3) + ' ' + x.unit + ' on a ' + sig(x.rating, 3) + ' ' + x.unit + ' rating.'), q: x.q, ratio: x.ratio });
    });
    return out;
  }

  // the drive asks past the chain's limit: it clips at the stage that limits
  function clipping(e, ctx) {
    var dl = e && e.dl, r = e && e.res; if (!dl || !dl.clipped || !r || !r.maxOut) return null;
    var lim = dl.limit || (r.maxIn && r.maxIn.limit) || {}, i = lim.stage != null ? lim.stage : 0, st = e.chain && e.chain.stages[i] || {};
    var nm = tubeName(st.tubeId || st.tube && st.tube.id, ctx.tubes), at = ctx.level && ctx.level.unit === 'W' ? power(r.maxOut.p) : volts(r.maxOut.vrms);
    var gl = st.gridLimit != null ? st.gridLimit : 0;
    var why = lim.why === 'cut-off' ? 'the ' + nm + ' runs into cut-off first.' : 'the ' + nm + '\'s grid reaches ' + (gl === 0 ? '0 V' : 'its limit') + ' first.';
    return { type: 'clipping', tier: 'warn', key: stagePlot(i, ctx.plots), when: 'playing', words: 'Clips at ' + at + ': ' + why };
  }

  // the source at full scale (volume full up) gives less than the level asked, before anything clips
  function shortOfGain(e, ctx) {
    var r = e && e.res, src = ctx.source, lv = ctx.level, z = ctx.load && ctx.load.ohms || (e && e.chain && e.chain.load && e.chain.load.ohms);
    if (!r || !src || !src.v_rms || !lv || !(r.gain != null)) return null;
    if (r.maxIn && r.maxIn.vrms != null && src.v_rms >= r.maxIn.vrms) return null;
    var vout = src.v_rms * Math.abs(r.gain), got, asked, short;
    if (lv.unit === 'W') { if (!z) return null; var p = vout * vout / z; short = p < lv.value * 0.999; got = power(p); asked = power(lv.value); }
    else { short = vout < lv.value * 0.999; got = volts(vout); asked = volts(lv.value); }
    if (!short) return null;
    return { type: 'short-of-gain', tier: 'warn', key: 'input', when: 'playing', words: 'Full volume: ' + got + ' of the ' + asked + ' asked.' };
  }

  /* E34: an input transformer that the source does not suit. Its core holds volts in step with the frequency, so a strong source at
     full level takes it past 1 % in the bass; a weak one, its resistance times the turns squared, cannot charge the windings and
     the treble goes; and one with nothing to damp it rings just above the band. */
  function steps(e, ctx) {
    var r = e && e.res, t = r && r.step, src = ctx.source, out = []; if (!r) return out; if (!t) return out.concat(inter(e, ctx));
    var add = function (w) { out.push({ type: 'step-up', tier: 'warn', key: 'input', when: 'playing', words: w }); }, f1 = src && src.v_rms && t.v50 > 0 ? 50 * src.v_rms / t.v50 : 0, s = e.chain.source, z = t.z, cs = s.step.cs_pF, top = cs > 0 && z > 0 ? 1e12 / (2 * Math.PI * z * cs) : Infinity;
    if (f1 > 30) add('At the source\'s full ' + volts(src.v_rms) + ' the input transformer\'s core is past 1 % distortion below ' + sig(f1) + ' Hz: a smaller step holds lower.');
    if (top < 20000) add('Behind 1 : ' + sig(t.n) + ' the source\'s ' + sig(s.rsrc || 0) + ' Ω drives the grid as ' + sig(z / 1000) + ' kΩ, and the treble falls from about ' + sig(top / 1000) + ' kHz: a smaller step, or a stronger source.');
    else if (r.highPeak && r.highPeak.db > 3) add('The input transformer rings: ' + sig(r.highPeak.db) + ' dB up near ' + sig(r.highPeak.hz / 1000) + ' kHz. A damper across its secondary, a resistor and a capacitor in series, takes it down.');
    return out.concat(inter(e, ctx));
  }
  /* E35: an interstage transformer that its driver does not suit: too much resistance behind it, times the turns up squared, and its
     windings and the next grid take the treble; too little, and nothing damps it. */
  function inter(e, ctx) {
    var out = [], st = e.chain && e.chain.stages || [], r = e.res; st.forEach(function (s, i) {
      var L = s.load, nx = st[i + 1], c = nx && nx.cap; if (!L || L.kind !== 'transformer' || !(L.ll > 0 && L.cs_pF > 0) || !nx || !r.stages[i]) return; var z = r.stages[i].zout, pF = L.cs_pF + (c ? c.cgk + c.cgp * (1 + Math.abs(r.stages[i + 1].gain) * (nx.load && nx.load.kind === 'transformer' ? nx.load.ratio || 1 : 1)) : 0), top = 1e12 / (2 * Math.PI * z * pF), up = L.ratio > 0 ? 1 / L.ratio : 1, nm = tubeName(s.tubeId, ctx.tubes);
      if (top < 20000 && r.hf && r.hf < 20000) out.push({ type: 'interstage', tier: 'warn', key: 'plate' + i, when: 'playing', words: 'Through the interstage\'s 1 : ' + sig(up) + ' the ' + nm + ' drives the next grid as ' + sig(z / 1000) + ' kΩ, and the treble falls from about ' + sig(r.hf / 1000) + ' kHz: ' + (up > 1.2 ? '1 : 1, or a' : 'a') + ' driver of lower resistance.' });
      else if (!r.step && r.highPeak && r.highPeak.db > 3) out.push({ type: 'interstage', tier: 'warn', key: 'plate' + i, when: 'playing', words: 'The interstage transformer rings: ' + sig(r.highPeak.db) + ' dB up near ' + sig(r.highPeak.hz / 1000) + ' kHz. A resistor across its secondary takes it down.' });
    });
    return out;
  }

  // hum at the listener: the load's sensitivity plus the hum's power, judged against a quiet room
  function humSpl(e, ctx) {
    var T = e && e.tree, H = T && !T.error && T.hum, L = ctx.load;
    if (!H || H.missing || !(H.total_rms > 0) || !L || !L.sensitivity || !L.ohms || (L.kind !== 'speaker' && L.kind !== 'headphone')) return null;
    var p = H.total_rms * H.total_rms / L.ohms, ref = /mW/.test(L.sensitivity.per) ? 1e-3 : 1;
    return L.sensitivity.db + 10 * Math.log10(p / ref);
  }
  function humHeard(e, ctx) {
    var spl = humSpl(e, ctx); if (spl == null || spl <= QUIET_DB_SPL) return null;
    var H = e.tree.hum, fil = (H.filament_rms || 0) > (H.bplus_rms || 0) && H.filament && H.filament.rows && H.filament.rows[0];
    var key = fil ? plotKey('supply:' + fil.supply, ctx.plots) || 'bplus' : 'bplus';
    var plain = !!(fil && fil.kind === 'crc');   // E27: a filament on plain DC
    return { type: 'hum-heard', tier: 'warn', key: key, when: 'playing', spl: spl, ac: !!(fil && fil.kind === 'ac'), plain: plain, pot: plain && !!fil.pot,
             words: 'Hum at your ears: ' + Math.round(spl) + ' dB SPL, above a quiet room.' + (fil && fil.kind === 'ac' ? ' Most of it is the AC on a filament.' : plain ? ' Most of it is the ripple on a filament.' : '') };
  }

  function from(run, ctx) {
    ctx = ctx || {};
    var out = [], sp = run && run.sp, e = run && run.e;
    if (sp && sp.converged === false) out.push({ type: 'will-not-settle', tier: 'fail', key: 'bplus', when: 'at switch-on', words: 'The supply and the valves do not agree on a point.' });
    out = out.concat(fromStress(run && run.stress, ctx.plots));
    [clipping(e, ctx), shortOfGain(e, ctx), humHeard(e, ctx)].concat(steps(e, ctx)).forEach(function (x) { if (x) out.push(x); });
    var tier = { fail: 0, warn: 1 };
    return out.map(function (x, i) { x.n = i; return x; }).sort(function (a, b) { return tier[a.tier] - tier[b.tier] || WHEN[a.when] - WHEN[b.when] || a.n - b.n; })
      .map(function (x) { delete x.n; return x; });
  }
  function byPlot(events) { var m = {}; (events || []).forEach(function (x) { (m[x.key] = m[x.key] || []).push(x); }); return m; }

  var api = { from: from, byPlot: byPlot, plotKey: plotKey, humSpl: humSpl, QUIET_DB_SPL: QUIET_DB_SPL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GameEvents = api;
})(typeof self !== 'undefined' ? self : this);
