/* SET amp designs: the supply engine. One global: Supply. Code licence: MIT.

   E2  Supply.ladder(cfg)        a rectifier (valve, or silicon / SiC diodes; full-wave centre-tapped, bridge or half-wave) into a
                                 ladder of shunt capacitors joined by chokes or resistors, stepped through time with fourth-order
                                 Runge-Kutta until it settles: DC and ripple at every node, the rectifier's current, the switch-on,
                                 the highest voltage reached, and the heat in each part.
       Supply.hand(cfg, iLoad)   the same ladder by hand at the ripple frequency (complex arithmetic), and the I/(2fC) bound.
   E6  Supply.coleman(p), Supply.lm317(p), Supply.dcHeater(p)
                                 filament and heater arithmetic: raw voltage needed, regulator heat, winding current.
   E3  Supply.hum(chain, feeds, hz, Bench)
                                 supply ripple carried through each stage to the output; Supply.handHum: the hand method of
                                 reference/generators/circuit_calc.py, line for line, for checking.
   E7  Supply.rollup(items)      heat per part and per box; the highest voltage and where it is (the items come back too).
   E12 Supply.filamentRaw(p), Supply.regulator(kind, q), Supply.filamentCentroid(…), Supply.filamentShare(c, ret),
       Supply.filamentHum(chain, fils, Bench)
                                 a directly heated valve's filament supply: the raw DC's ripple, what the regulator lets
                                 through (ripple and its own noise), where along the filament the valve listens, and both
                                 carried to the output.

   Nothing here reads records: callers pass numbers, and tag the assumed ones wherever a result is shown.
   Units: volts, amps, ohms, henries, farads inside; record-style names (c_uF, l_h, mA) at the edges. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Supply = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TAU = 2 * Math.PI;
  function now() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

  // ------------------------------------------------------------------ complex numbers as [re, im]
  function cadd(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function cmul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
  function cdiv(a, b) { var d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; }
  function cpar(a, b) { return cdiv(cmul(a, b), cadd(a, b)); }
  function cmag(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1]); }
  function zc(c, w) { return [0, -1 / (w * c)]; }
  function par(a, b) {
    if (a == null || !isFinite(a)) return b; if (b == null || !isFinite(b)) return a;
    return a * b / (a + b);
  }

  // ------------------------------------------------------------------ rectifier laws
  /* valve: Child's law through the sheet's rated point, i = k x^1.5 with k = I / V^1.5 at (drop_v, drop_mA), x the volts
     across the valve; with the winding's resistance rs in series, x + rs k x^1.5 = d is solved by Newton (it converges from
     above: the left side is convex and rising).
     diode: a fixed drop and a resistance, n diodes in each conducting path (two in a bridge).
     Each law gives the current for d volts across winding resistance plus rectifier, and the rectifier's own drop at a current. */
  function rectLaw(r, rs) {
    if (r.law === 'valve') {
      var k = (r.drop_mA / 1000) / Math.pow(r.drop_v, 1.5);
      return {
        i: function (d) {
          if (d <= 0) return 0;
          var x = d;
          for (var it = 0; it < 40; it++) {
            var sq = Math.sqrt(x), g = x + rs * k * x * sq - d, nx = x - g / (1 + 1.5 * rs * k * sq);
            if (nx <= 0) nx = x / 2;
            if (Math.abs(nx - x) < 1e-10 * (1 + x)) { x = nx; break; }
            x = nx;
          }
          return k * x * Math.sqrt(x);
        },
        drop: function (i) { return i > 0 ? Math.pow(i / k, 2 / 3) : 0; },
        zero: 0
      };
    }
    var n = r.n || 1, vf = (r.vf_v != null ? r.vf_v : 0.9) * n, rd = (r.r_ohm || 0) * n;
    return {
      i: function (d) { return d > vf ? (d - vf) / (rd + rs) : 0; },
      drop: function (i) { return i > 0 ? vf + rd * i : 0; },
      zero: vf
    };
  }

  // a ladder alternates shunt capacitors and series parts, and starts and ends with a capacitor
  function ladderParts(lad) {
    if (!lad || !lad.length || lad.length % 2 === 0) throw new Error('ladder: needs capacitor, (choke or resistor, capacitor)…');
    var C = [], S = [];
    lad.forEach(function (e, i) {
      var wantC = i % 2 === 0;
      if (wantC !== (e.c_uF != null)) throw new Error('ladder: element ' + (i + 1) + ' should be ' + (wantC ? 'a capacitor (c_uF)' : 'a choke (l_h) or a resistor (r_ohm)'));
      if (wantC) C.push(e.c_uF * 1e-6);
      else if (e.l_h) S.push({ l: e.l_h, r: e.dcr_ohm || 0 });
      else if (e.r_ohm != null) S.push({ l: 0, r: e.r_ohm });
      else throw new Error('ladder: element ' + (i + 1) + ' needs l_h or r_ohm');
    });
    return { C: C, S: S };
  }

  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function meanSq(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * a[i]; return s / a.length; }
  function pp(a) { var lo = Infinity, hi = -Infinity; for (var i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; } return hi - lo; }
  // amplitude (peak) of harmonic h over one period of samples
  function harmonic(a, h) {
    var N = a.length, c = 0, s = 0;
    for (var i = 0; i < N; i++) { var ph = TAU * h * i / N; c += a[i] * Math.cos(ph); s += a[i] * Math.sin(ph); }
    return 2 * Math.sqrt(c * c + s * s) / N;
  }

  /* ------------------------------------------------------------------ E2: the ladder, stepped through time
     cfg = { hz, wave: 'ct' (full-wave, centre-tapped: v_rms and r_ohm per half) | 'bridge' (whole winding, two diodes in
             each path) | 'half',
             v_rms, r_ohm (winding resistance, with the primary's reflected), rect: { law: 'valve', drop_v, drop_mA } |
             { law: 'diode', vf_v, r_ohm, n },
             ladder: [ {c_uF}, {l_h, dcr_ohm} | {r_ohm}, {c_uF}, … ],
             load: { mA, v } (a resistor that draws mA at v volts; v defaults to the no-load peak) | { ohm } | { mA, cc: true },
             per: steps per mains cycle (400), maxCycles (600),
             brief: leave the switch-on once its highest peak is past; seed: a state to look for the steady one from (a result's
             own state, of the same filter at nearly the same load), with no switch-on at all unless brief is asked too }
     The switch-on is stepped from rest; the steady state is then found exactly by shooting (the state one ripple period
     carries onto itself), so ripple at the last capacitor is read from a truly periodic cycle, and it is the same one wherever
     the search began: a filter fed by rectifiers has one. Should the short way not find it, the long one is taken. */
  function ladder(cfg) {
    var t0 = now();
    var hz = cfg.hz || 50, w = TAU * hz, wave = cfg.wave || 'ct', vpk = cfg.v_rms * Math.SQRT2;
    var rs = cfg.r_ohm || 0, law = rectLaw(cfg.rect || { law: 'diode' }, rs), lawI = law.i;
    var P = ladderParts(cfg.ladder), C = P.C, S = P.S, n = C.length, m = S.length;
    var Lidx = [], nl = 0, j, k;
    for (j = 0; j < m; j++) Lidx.push(S[j].l > 0 ? n + nl++ : -1);
    var N = n + nl, ld = cfg.load || {}, cc = !!ld.cc, Icc = (ld.mA || 0) / 1000;
    var RL = ld.ohm != null ? ld.ohm : (Icc > 0 ? (ld.v || vpk) / Icc : 1e12);
    // a current-source load gives way near 0 V: below a knee (2 % of the winding's peak, 1 V at least) it falls to
    // nothing in a straight line, so a supply asked for more than it can give settles low instead of having no answer
    var knee = Math.max(1, 0.02 * vpk);
    function iCC(v) { return v <= 0 ? 0 : v >= knee ? Icc : Icc * v / knee; }
    var per = cfg.per || 400, dt = 1 / hz / per, hr = wave === 'half' ? 1 : 2;
    var I = new Float64Array(Math.max(m, 1));
    /* A first capacitor that charges through the winding and the rectifier in less than a step cannot be stepped like the rest
       (silicon behind a stiff winding; or 0.1 µF, there for the rectifiers' sake). While the rectifier conducts it stands at
       the winding's voltage less the drops, which carry the filter's current and the capacitor's own, C dv/dt; while it does
       not, the filter draws it down. With next to no capacitor that is a choke-input filter: the choke's current is the
       rectifier's all the way round. With 2 µF it holds the voltage up between the peaks. */
    var rl = cfg.rect || {}, rdyn = rl.law === 'valve' ? 0.4 * rl.drop_v / (rl.drop_mA / 1000) : (rl.r_ohm || 0) * (rl.n || 1);
    var stiff = (Math.max(rs, 1) + rdyn) * C[0] < 0.4 * dt, tAt = 0, vAt = 0, iRect = 0;
    function taken(v, y) { return m ? (Lidx[0] >= 0 ? y[Lidx[0]] : (v - y[1]) / S[0].r) : cc ? iCC(v) : v / RL; }   // what the filter, or the load, draws from the first capacitor
    function front(t, y, slack) {
      var down = wave !== 'half' && Math.sin(w * t) < 0, e = src(t), de = (down ? -1 : 1) * vpk * w * Math.cos(w * t);
      var i = taken(vAt, y), off = vAt - i * (t - tAt) / C[0], id = i + C[0] * de, on = id > 0 ? e - rs * id - law.drop(id) : -Infinity;
      if (id > 0 && !(m && Lidx[0] >= 0)) for (var g = 0; g < 3; g++) { id = taken(on, y) + C[0] * de; on = e - rs * id - law.drop(Math.max(id, 0)); }   // through a resistor the draw follows the voltage itself
      if (on >= off - (slack || 0) - 1e-6 * vpk) { iRect = Math.max(id, 0); return on; }
      iRect = 0; return off;
    }
    function src(t) { var s = vpk * Math.sin(w * t); return wave === 'half' || s > 0 ? s : -s; }
    function deriv(t, y, o) {
      if (stiff) y[0] = front(t, y);
      var iin = stiff ? 0 : lawI(src(t) - y[0]);
      for (var jj = 0; jj < m; jj++) I[jj] = Lidx[jj] >= 0 ? y[Lidx[jj]] : (y[jj] - y[jj + 1]) / S[jj].r;
      var il = cc ? iCC(y[n - 1]) : y[n - 1] / RL;
      for (var kk = 0; kk < n; kk++) o[kk] = ((kk === 0 ? iin : I[kk - 1]) - (kk === n - 1 ? il : I[kk])) / C[kk];
      for (jj = 0; jj < m; jj++) if (Lidx[jj] >= 0) o[Lidx[jj]] = (y[jj] - y[jj + 1] - S[jj].r * y[Lidx[jj]]) / S[jj].l;
      if (stiff) o[0] = 0;
    }
    var k1 = new Float64Array(N), k2 = new Float64Array(N), k3 = new Float64Array(N), k4 = new Float64Array(N), yt = new Float64Array(N);
    function rk4(t, y) {
      var q; tAt = t; vAt = y[0];
      deriv(t, y, k1); for (q = 0; q < N; q++) yt[q] = y[q] + 0.5 * dt * k1[q];
      deriv(t + 0.5 * dt, yt, k2); for (q = 0; q < N; q++) yt[q] = y[q] + 0.5 * dt * k2[q];
      deriv(t + 0.5 * dt, yt, k3); for (q = 0; q < N; q++) yt[q] = y[q] + dt * k3[q];
      deriv(t + dt, yt, k4); for (q = 0; q < N; q++) y[q] += dt * (k1[q] + 2 * k2[q] + 2 * k3[q] + k4[q]) / 6;
      if (stiff) y[0] = front(t + dt, y);
    }
    // switch-on: from all at rest, until the last node's mean over a mains cycle moves by under 20 ppm for as many cycles in
    // a row as half the slowest L-C resonance lasts (at least three), so a slow swing is not mistaken for calm
    var slow = 0;
    for (j = 0; j < m; j++) if (S[j].l > 0) slow = Math.max(slow, hz * TAU * Math.sqrt(S[j].l * C[j + 1]));
    var calmNeed = Math.max(3, Math.ceil(slow / 2)), maxCycles = cfg.maxCycles || 600, minCycles = cfg.minCycles || 10;
    var y = new Float64Array(N), steps = 0;
    var on = { t: [], first: [], last: [] }, peak = { v: 0, node: 0, t: 0 }, ring = 0, acc0 = 0, accL = 0, cnt = 0, perRipple = per / hr;
    var prev = null, calm = 0, cycles = 0, s;
    var brief = !!cfg.brief, seed = cfg.seed && cfg.seed.length === N ? cfg.seed : null;
    while (cycles < maxCycles && !(seed && !brief)) {
      var sumL = 0;
      for (s = 0; s < per; s++) {
        rk4(steps * dt, y); steps++;
        acc0 += y[0]; accL += y[n - 1]; cnt++;
        if (cnt >= perRipple) { on.t.push(steps * dt); on.first.push(acc0 / cnt); on.last.push(accL / cnt); acc0 = accL = cnt = 0; }
        /* the filter's own overshoot. A tiny first capacitor swings further by itself: when the rectifier lets go, the choke
           rings with it, about the voltage of the next capacitor. That is kept apart, as ring: it is there only at the choke's
           input, for milliseconds, and a real core damps it */
        for (k = stiff && Lidx[0] >= 0 ? 1 : 0; k < n; k++) if (y[k] > peak.v) { peak.v = y[k]; peak.node = k; peak.t = steps * dt; }
        if (stiff && y[0] > ring) ring = y[0];
        sumL += y[n - 1];
      }
      cycles++;
      var mL = sumL / per;
      if (prev != null && Math.abs(mL - prev) <= 2e-5 * Math.abs(mL) + 1e-7) calm++; else calm = 0;
      if (brief && cycles >= 4 && steps * dt - peak.t > 2.5 / hz && Math.abs(mL - prev) <= 0.03 * Math.abs(mL)) break;
      prev = mL;
      if (calm >= calmNeed && cycles >= minCycles) break;
    }
    /* steady state by shooting: the state that one ripple period carries onto itself, found by Newton from where the
       switch-on left off (the Jacobian by finite differences, one period per state). A slow, lightly damped L-C swing
       would otherwise take seconds to die away, and leak into the ripple read at the last capacitor, where it is
       microvolts. */
    function period(y0) { var yy = Float64Array.from(y0); for (var q = 0; q < perRipple; q++) rk4(q * dt, yy); return yy; }
    function solve(A, b) {                        // Gaussian elimination with partial pivoting, small and dense
      var nn = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); });
      for (var c = 0; c < nn; c++) {
        var piv = c;
        for (var r = c + 1; r < nn; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
        var tmp = M[c]; M[c] = M[piv]; M[piv] = tmp;
        for (r = c + 1; r < nn; r++) { var f = M[r][c] / M[c][c]; for (var cc2 = c; cc2 <= nn; cc2++) M[r][cc2] -= f * M[c][cc2]; }
      }
      var xs = new Array(nn);
      for (r = nn - 1; r >= 0; r--) { var acc = M[r][nn]; for (c = r + 1; c < nn; c++) acc -= M[r][c] * xs[c]; xs[r] = acc / M[r][r]; }
      return xs;
    }
    var x = Float64Array.from(seed || y), resid = Infinity, iters = 0, scale = Math.max(1, vpk);
    // with nothing drawn there is no period to find: every capacitor rests at the winding's peak less the diodes' drop
    var idle = !(Icc > 0) && RL >= 1e12;
    if (idle) { for (var q0 = 0; q0 < N; q0++) x[q0] = q0 < n ? vpk - law.zero : 0; resid = 0; }
    for (iters = 0; iters < 12 && !idle; iters++) {
      var fx = period(x), F = [], q;
      for (q = 0; q < N; q++) F.push(fx[q] - x[q]);
      resid = 0; for (q = 0; q < N; q++) resid = Math.max(resid, Math.abs(F[q]) / (q < n ? scale : Math.max(1e-3, Icc || 1e-3)));
      if (resid < 1e-12) break;
      var J = [];
      for (q = 0; q < N; q++) J.push(new Array(N));
      for (var col = 0; col < N; col++) {
        var h = 1e-6 * Math.max(Math.abs(x[col]), col < n ? 1 : 1e-3), xp = Float64Array.from(x);
        xp[col] += h;
        var fp = period(xp);
        for (q = 0; q < N; q++) J[q][col] = (fp[q] - fx[q]) / h - (q === col ? 1 : 0);
      }
      var dx = solve(J, F.map(function (v) { return -v; }));
      for (q = 0; q < N; q++) x[q] += dx[q];
    }
    var settled = resid < 1e-9;
    if (!settled && (brief || seed)) { var whole = {}; for (var kw in cfg) if (kw !== 'brief' && kw !== 'seed') whole[kw] = cfg[kw]; return ladder(whole); }
    y = x; var state = Array.prototype.slice.call(x);
    // one mains cycle from the steady state, recorded from phase 0
    var rv = [], ri = [], rid = new Float64Array(per), rdrop = new Float64Array(per), rsrc = new Float64Array(per);
    for (k = 0; k < n; k++) rv.push(new Float64Array(per));
    for (j = 0; j < m; j++) ri.push(new Float64Array(per));
    for (s = 0; s < per; s++) {
      var t = s * dt;
      for (k = 0; k < n; k++) rv[k][s] = y[k];
      if (stiff) { tAt = t; vAt = y[0]; front(t, y, 2 * (rs + rdyn) * C[0] * w * vpk); }   // the slack: where the rectified wave turns at 0 V the capacitor's own current turns too, in far less than a step
      rsrc[s] = Math.max(0, src(t)); rid[s] = stiff ? iRect : lawI(src(t) - y[0]); rdrop[s] = law.drop(rid[s]);
      for (j = 0; j < m; j++) ri[j][s] = Lidx[j] >= 0 ? y[Lidx[j]] : (y[j] - y[j + 1]) / S[j].r;
      rk4(t, y);
    }
    var idPk = 0, nOn = 0, rectHeat = 0;
    for (s = 0; s < per; s++) { if (rid[s] > idPk) idPk = rid[s]; rectHeat += rid[s] * rdrop[s]; }
    for (s = 0; s < per; s++) if (rid[s] > 1e-3 * idPk) nOn++;
    var vLast = mean(rv[n - 1]), iLoad = vLast / RL, msq = meanSq(rid);
    if (cc) { iLoad = 0; for (s = 0; s < per; s++) iLoad += iCC(rv[n - 1][s]) / per; }
    if (brief || seed) for (k = stiff && Lidx[0] >= 0 ? 1 : 0; k < n; k++) for (s = 0; s < per; s++) if (rv[k][s] > peak.v) { peak.v = rv[k][s]; peak.node = k; }   // the crest it settles to counts as well
    return {
      state: state, hz: hz, ripple_hz: hz * hr, wave: wave, vpk: vpk, choke_input: nOn >= 0.98 * per, settled: settled, cycles: cycles, steps: steps, shots: iters, resid: resid,
      nodes: C.map(function (c, kk) {
        return { c_uF: c * 1e6, dc: mean(rv[kk]), pp: pp(rv[kk]), rip_pk: harmonic(rv[kk], hr), wave: rv[kk] };
      }),
      series: S.map(function (e, jj) {
        return { kind: e.l > 0 ? 'choke' : 'resistor', l_h: e.l, r_ohm: e.r, i_dc: mean(ri[jj]), heat_w: e.r * meanSq(ri[jj]), wave: ri[jj] };
      }),
      // the rectifier: current pulses over one mains cycle, peak, share of the cycle it conducts, heat in its drop
      rect: { wave: rid, src: rsrc, i_pk: idPk, i_dc: mean(rid), conduct: nOn / per, heat_w: rectHeat / per },
      // winding: one half carries each pulse in a centre-tapped winding, the whole winding both in a bridge
      winding: { i_rms: wave === 'ct' ? Math.sqrt(msq / 2) : Math.sqrt(msq), heat_w: rs * msq },
      load: { v: vLast, i: iLoad, ohm: cc ? null : RL, cc: cc },
      on: on, peak: peak, ring: ring > 1.1 * vpk ? ring : null,
      // before any valve draws current the first capacitor charges to the winding's peak, less a diode's fixed drop
      noLoad: vpk - law.zero,
      ms: now() - t0
    };
  }

  /* the same ladder by hand at the ripple frequency: impedance into each node from the load back, then node to node.
     bound_pp: the first capacitor alone feeding iLoad for a whole ripple period (I / (2fC) full-wave, I / (fC) half-wave);
     the real ripple sits under it, since the rectifier tops the capacitor up for part of the period. */
  function hand(cfg, iLoad) {
    var hz = cfg.hz || 50, hr = cfg.wave === 'half' ? 1 : 2, w = TAU * hz * hr;
    var P = ladderParts(cfg.ladder), C = P.C, S = P.S, n = C.length, ld = cfg.load || {};
    var RL = ld.cc ? Infinity : ld.ohm != null ? ld.ohm : (ld.v || cfg.v_rms * Math.SQRT2) / (ld.mA / 1000);
    function zs(e) { return [e.r, w * e.l]; }
    var Z = new Array(n);
    Z[n - 1] = isFinite(RL) ? cpar([RL, 0], zc(C[n - 1], w)) : zc(C[n - 1], w);
    for (var k = n - 2; k >= 0; k--) Z[k] = cpar(zc(C[k], w), cadd(zs(S[k]), Z[k + 1]));
    var g = [1];
    for (k = 0; k < n - 1; k++) g.push(g[k] * cmag(cdiv(Z[k + 1], cadd(zs(S[k]), Z[k + 1]))));
    return { ripple_hz: hz * hr, bound_pp: iLoad / (hr * hz * C[0]), gain: g };
  }

  /* A valve rectifier's 3/2-power law from its sheet's own typical operation (capacitor input): the drop at drop_mA that
     makes the ladder give the first row's DC output at the filter input; every other row then checks it.
     rows: [{ v_ac_rms (per anode), c_in_uF, z_ohm (Rt: winding, reflected primary and any added resistor, per anode),
     i_out_mA, v_out_dc }]. hz: the mains frequency the table was drawn up for. */
  function fitValveLaw(rows, hz, atMA) {
    var r0 = rows[0], ma = atMA || 250;
    function run(dv, r) {
      return ladder({ hz: hz, wave: 'ct', v_rms: r.v_ac_rms, r_ohm: r.z_ohm, rect: { law: 'valve', drop_v: dv, drop_mA: ma },
                      ladder: [{ c_uF: r.c_in_uF }], load: { mA: r.i_out_mA, v: r.v_out_dc } }).nodes[0].dc;
    }
    var lo = 0.2, hi = 150;
    for (var i = 0; i < 40; i++) { var mid = (lo + hi) / 2; if (run(mid, r0) > r0.v_out_dc) lo = mid; else hi = mid; }
    var dv = (lo + hi) / 2;
    return { law: { law: 'valve', drop_v: dv, drop_mA: ma }, hz: hz,
             rows: rows.map(function (r, k) {
               var v = run(dv, r);
               return { v_ac_rms: r.v_ac_rms, z_ohm: r.z_ohm, c_in_uF: r.c_in_uF, i_out_mA: r.i_out_mA, sheet: r.v_out_dc, model: v, err: (v - r.v_out_dc) / r.v_out_dc, fitted: k === 0 };
             }) };
  }

  // ------------------------------------------------------------------ E6: filaments and heaters
  /* Coleman-type regulator: a constant current into the filament. Raw volts must cover the filament, any bias resistor in
     the filament return, and the regulator's own minimum headroom (the maker's application note). */
  function coleman(p) {
    var a = p.a, fil = p.filament_v, bias = p.bias_v || 0, need = fil + bias + (p.headroom_v || 0);
    return { heat_w: (p.raw_v - fil - bias) * a, need_v: need, margin_v: p.raw_v - need, ok: p.raw_v >= need,
             filament_w: fil * a, bias_w: bias * a, winding_a: a };
  }
  /* LM317-type constant-current source: I = Vref / R; the regulator burns what the filament, any bias in its return and
     the resistor leave. */
  function lm317(p) {
    var vref = p.vref_v, a = p.a, b = p.bias_v || 0, need = p.filament_v + b + vref + p.dropout_v;
    return { r_ohm: vref / a, heat_w: (p.raw_v - p.filament_v - b - vref) * a, r_heat_w: vref * a, need_v: need,
             margin_v: p.raw_v - need, ok: p.raw_v >= need, filament_w: p.filament_v * a, winding_a: a };
  }
  /* Regulated DC heater: a bridge and one capacitor feed a regulator that holds v_out at a steady current. The bridge is
     stepped through time (E2) with a constant-current load; the regulator needs the trough of the ripple above
     v_out + dropout. */
  function dcHeater(p) {
    var s = ladder({ hz: p.hz, wave: 'bridge', v_rms: p.v_ac_rms, r_ohm: p.r_ohm || 0, rect: p.rect,
                     ladder: [{ c_uF: p.c_uF }], load: { mA: p.a * 1000, cc: true }, per: 200 });
    var node = s.nodes[0], lo = Infinity;
    for (var i = 0; i < node.wave.length; i++) if (node.wave[i] < lo) lo = node.wave[i];
    var need = p.v_out + p.dropout_v;
    return { raw_dc: node.dc, raw_pp: node.pp, trough_v: lo, need_v: need, margin_v: lo - need, ok: lo >= need,
             heat_w: (node.dc - p.v_out) * p.a, rect_heat_w: s.rect.heat_w, winding_a: s.winding.i_rms,
             heater_w: p.v_out * p.a, sim: s };
  }

  /* ------------------------------------------------------------------ E3: ripple to hum
     chain: a prepared Bench chain. feeds[i] = { v_rms: ripple (rms, at the ripple frequency) at the supply end of stage i's
     plate load, bias_v_rms: ripple on a fixed-bias rail that reaches the grid }. hz: the ripple frequency.
     A triode stage: the ripple sits at the supply end of the plate load. With a resistor, choke or current-source load the
     plate is a divider between that load and the valve (ra + (µ+1)Rk) in parallel with what follows; with a transformer the
     ripple drives current through valve and primary, and the primary's share reaches the secondary like signal.
     From the next element on it is amplified like signal (each later stage's gain). Contributions are added as magnitudes:
     the worst case, since their phases differ. */
  /* E20, E26: a capacitor from the cathode up to the feed, alone (ultrapath) or beside one to ground. The cathode rides on
     the part of the feed's ripple r that the two divide off, and on the grid that counts the other way round, (µ + 1) times
     over, against what comes down the plate load. i: the valve's ripple current; k: its cathode, at Y, the resistor and
     both capacitors; r' and Z: the plate load with what follows it, as the plate sees them.
       i (ra + Z) = r' - (µ + 1) k          k Y = i + jw Cup r
     With a transformer on the plate the two cancel at Cup / (Cup + Cdown) = 1 / (µ + 1). */
  function rideUp(s, vr, w) {
    var m = s.small, c = s.cathode, L = s.load, rn = s.rNext, open = !(rn > 0) || !isFinite(rn), Z, r1 = [1, 0], zl = null, zsec, zs2;
    if (L.kind === 'transformer') {
      zsec = par(L.damping, rn); zs2 = zsec + (L.rs || 0);
      zl = L.lp ? cpar([L.ratio * L.ratio * zs2, 0], [0, w * L.lp]) : [L.ratio * L.ratio * zs2, 0];
      Z = cadd(zl, [L.rp || 0, 0]);
    } else {
      Z = L.kind === 'resistor' ? [L.r, 0] : L.kind === 'choke' ? [L.rdc || 0, w * (L.l || 100)] : [L.r_dyn || 1e6, 0];
      if (!open) { r1 = cdiv([rn, 0], cadd([rn, 0], Z)); Z = cpar(Z, [rn, 0]); }
    }
    var q = cdiv([m.mu + 1, 0], [c.r > 0 ? 1 / c.r : 0, w * c.c_uF * 1e-6]), rides = cmul(q, [0, w * c.up_uF * 1e-6]);
    var i = cdiv([r1[0] - rides[0], r1[1] - rides[1]], cadd(cadd(Z, [m.ra + (m.mu + 1) * (s.rk_ac || 0), 0]), q));
    if (zl) return vr * cmag(i) * cmag(zl) / L.ratio * zsec / zs2;
    var down = cmul(i, Z); return vr * cmag([r1[0] - down[0], r1[1] - down[1]]);
  }
  function hum(chain, feeds, hz, B) {
    var st = chain.stages, w = TAU * hz, rows = [], total = 0, n = st.length;
    var gFrom = new Array(n + 1); gFrom[n] = 1;
    for (var k = n - 1; k >= 0; k--) gFrom[k] = Math.abs(B.stageGain(st[k])) * gFrom[k + 1];
    st.forEach(function (s, i) {
      var f = feeds[i] || {}, vr = f.v_rms || 0, row = { stage: i, feed_rms: vr, at_next: 0, out: 0, bias_out: 0 };
      if (s.kind === 'triode') {
        var m = s.small, rae = m.ra + (m.mu + 1) * (s.rk_ac || 0), L = s.load, rn = s.rNext, vNext = 0;
        var rides = vr > 0 && s.cathode && s.cathode.kind === 'bypassed' && s.cathode.up_uF > 0;
        if (rides && s.pair) {
          // a cathode whose capacitor goes to the feed (ultrapath) rides on its ripple, plate load and all: the valve sees it
          // on its grid, the other way round, at the stage's full gain
          vNext = vr * Math.abs(B.stageGain(s)) * (1 + (s.loop || 0));
        } else if (rides) vNext = rideUp(s, vr, w);
        else if (vr > 0) {
          if (L.kind === 'transformer') {
            var zsec = par(L.damping, rn), zs2 = zsec + (L.rs || 0), refl = L.ratio * L.ratio * zs2;
            var zl = L.lp ? cpar([refl, 0], [0, w * L.lp]) : [refl, 0];
            var ip = vr / cmag(cadd(cadd(zl, [L.rp || 0, 0]), [rae, 0]));
            vNext = ip * cmag(zl) / L.ratio * zsec / zs2;
          } else if (s.toK) {
            /* E25: a parafeed transformer back on an open cathode: the ripple's current comes down the plate load and out
               through the cathode resistor, which works it into the grid as well: y of admittance against the valve and
               the transformer side by side */
            var z5 = L.kind === 'resistor' ? [L.r + s.toK, 0] : L.kind === 'choke' ? [(L.rdc || 0) + s.toK, w * (L.l || 100)] : [(L.r_dyn || 1e6) + s.toK, 0];
            var y5 = (1 + m.gm * s.toK) / (z5[0] * z5[0] + z5[1] * z5[1]);
            vNext = vr * y5 * cmag(z5) / cmag([y5 * z5[0] + 1 / m.ra + 1 / rn, -y5 * z5[1]]);
          } else if (L.kind === 'cathode') vNext = vr * (s.rk_ac || 0) / rae;   // E23: on a follower's plate the ripple comes through as 1/µ of a signal on its grid
          else if (s.pair && s.pair.nodes) vNext = vr * s.pair.nodes.psr;
          else if (s.pair && s.pair.out !== 'plate') vNext = vr * par(s.pair.zo, rn) / s.pair.top.small.ra;   // E24: through the top valve's plate resistance, onto what the output node shows
          else if (s.pair) { var dp = par(rae, rn); vNext = vr * dp / (dp + s.pair.Rd); }
          else {
            var ZL = L.kind === 'resistor' ? [L.r, 0] : L.kind === 'choke' ? [L.rdc || 0, w * (L.l || 100)] : [L.r_dyn || 1e6, 0];
            var down = par(rae, rn);
            vNext = vr * down / cmag(cadd(ZL, [down, 0]));
          }
        }
        // E25: what reaches the plate goes on through the parafeed transformer (the gain above has it in already)
        if (s.step && !(rides && s.pair)) vNext *= s.step;
        // E19: what enters inside a tap's loop is held down by it (the driver's own gain, in gFrom, has the loop in it already)
        var cut = B.loopCut ? B.loopCut(st, i) : 1, held = i > 0 && st[i - 1].loop ? cut : 1;
        row.at_next = vNext * cut; row.out = vNext * gFrom[i + 1] * cut;
        if (f.bias_v_rms) row.bias_out = f.bias_v_rms * gFrom[i] * held;
      }
      total += row.out + row.bias_out;
      rows.push(row);
    });
    return { rows: rows, total_rms: total, gain_from: gFrom };
  }

  /* ------------------------------------------------------------------ E12: filament supplies, ripple and noise
     A directly heated valve's filament is its cathode. Its raw supply's ripple and its regulator's own noise move the
     filament against the grid, and the stage amplifies that like signal.

     filamentRaw(p): the raw DC before the regulator, the way Rod Coleman's application note draws it (its Table 2.2): a
     bridge into C1, then R1 and R2, one in each rail (so in series round the loop: his table's raw voltages come out
     that way), then C2; the regulator draws the filament's steady current. The winding's EMF is found so the mean at C2
     is p.raw_v, or comes from a rating (p.v_ac, at p.i_rated) to reproduce the note's own table. Its copper follows from
     the regulation p.reg at the rated current: r = reg × V_rated / I_rated, with the EMF V_rated (1 + reg).
     p = { raw_v | v_ac, a, c_uF (C1 and C2 each), r_ohm (R1 and R2 each), hz, vf_v, rd_ohm (each diode), reg, i_rated } */
  var RAWS = {}, RAW_KEYS = [];
  function filamentRaw(p) {
    var key = JSON.stringify(p);
    if (RAWS[key]) return RAWS[key];
    var hz = p.hz || 50, a = p.a, reg = p.reg != null ? p.reg : 0.1, iR = p.i_rated || 3 * a;
    var rect = { law: 'diode', vf_v: p.vf_v != null ? p.vf_v : 0.45, r_ohm: p.rd_ohm != null ? p.rd_ohm : 0.03, n: 2 }, s;
    function run(emf) {
      s = ladder({ brief: !s, seed: s ? s.state : null, hz: hz, wave: 'bridge', v_rms: emf, r_ohm: reg * emf / (1 + reg) / iR, rect: rect,
                   ladder: [{ c_uF: p.c_uF }, { r_ohm: 2 * p.r_ohm }, { c_uF: p.c_uF }], load: { mA: a * 1000, cc: true } });
      return s.nodes[1].dc;
    }
    var emf;
    if (p.v_ac != null) { emf = p.v_ac * (1 + reg); run(emf); }
    else {
      // the EMF that gives raw_v at C2, by the secant method from the peak the hand method would ask for
      var e0 = (p.raw_v + 2 * rect.vf_v + 2 * p.r_ohm * a + a / (4 * hz * p.c_uF * 1e-6)) / Math.SQRT2, e1 = 1.05 * e0;
      var f0 = run(e0) - p.raw_v, f1 = run(e1) - p.raw_v;
      for (var it = 0; it < 24 && Math.abs(f1) > 1e-5 && f1 !== f0; it++) {
        var e2 = e1 - f1 * (e1 - e0) / (f1 - f0);
        if (!(e2 > 0)) e2 = e1 / 2;
        e0 = e1; f0 = f1; e1 = e2; f1 = run(e1) - p.raw_v;
      }
      emf = e1;
    }
    var c2 = s.nodes[1], lo = Infinity;
    for (var i = 0; i < c2.wave.length; i++) if (c2.wave[i] < lo) lo = c2.wave[i];
    var r = { emf: emf, v_rated: emf / (1 + reg), r_w: reg * emf / (1 + reg) / iR, i_rated: iR, dc: c2.dc, pp: c2.pp, rip_rms: c2.rip_pk / Math.SQRT2,
              trough: lo, c1_pp: s.nodes[0].pp, ripple_hz: s.ripple_hz, winding_a: s.winding.i_rms, rect_heat_w: s.rect.heat_w,
              r_heat_w: s.series[0].heat_w, settled: s.settled, sim: s };
    RAWS[key] = r; RAW_KEYS.push(key);
    if (RAW_KEYS.length > 64) delete RAWS[RAW_KEYS.shift()];
    return r;
  }

  /* What a regulator lets through. A current source gives an AC current round the filament's loop, a voltage regulator
     an AC voltage across it: ripple at the ripple frequency, and noise over 20 Hz–20 kHz (a figure over another band is
     scaled as white noise, by the square root of the bandwidths).
     'coleman' { noise_a (published, 20 Hz–20 kHz; null where the note gives none), ripple_ok_pp (the note's limit on the
               raw ripple), raw_pp }: within that limit the measured noise is taken to hold what ripple gets through
               (ripple 0); above it the note gives nothing, and the ripple is not known (null).
     'ccs'     an LM317-type current source { vref, a, rr_db (the reference's ripple rejection), e_ref (the reference's
               noise, rms over band), band, rip_rms }: R = Vref / I holds Vref across itself against the raw ripple to
               within rr_db, so the current moves by rip × 10^(−rr/20) / R, an output resistance of R × 10^(rr/20); its
               noise current is e_ref / R.
     'cv'      an LM317-type voltage regulator { vout, vref, adj (a capacitor on the adjust pin), rr_db, e_ref, band,
               rip_rms }: the divider multiplies the reference's ripple and noise by Vout / Vref, unless the capacitor on
               the adjust pin holds both to the reference's own.
     'none'    { rip_rms }: no regulator (E27): the ripple on the last capacitor is the filament's, and nothing makes noise. */
  var AUDIO_HZ = [20, 20000];
  function bandScale(band) { return band ? Math.sqrt((AUDIO_HZ[1] - AUDIO_HZ[0]) / (band[1] - band[0])) : 1; }
  function regulator(kind, q) {
    if (kind === 'coleman') {
      var ok = q.raw_pp <= q.ripple_ok_pp;
      return { source: 'current', noise: q.noise_a, ripple: ok ? 0 : null, within: ok };
    }
    if (kind === 'none') return { source: 'voltage', ripple: q.rip_rms, noise: 0 };
    var k = bandScale(q.band), rr = Math.pow(10, -q.rr_db / 20);
    if (kind === 'ccs') { var R = q.vref / q.a; return { source: 'current', r_set: R, zout: R / rr, ripple: q.rip_rms * rr / R, noise: q.e_ref * k / R }; }
    if (kind === 'cv') { var g = q.adj ? 1 : q.vout / q.vref; return { source: 'voltage', gain: g, ripple: q.rip_rms * rr * g, noise: q.e_ref * k * g }; }
    throw new Error('regulator: unknown kind ' + kind);
  }

  /* Where along the filament the valve listens. Each bit of filament emits as the local grid-to-filament and
     plate-to-filament voltages ask: at x (0 at the negative end, 1 at the positive) the filament sits d = (x − ½) Vf
     above its middle, so the grid and plate are d lower against it there. A small voltage on that bit moves the plate
     current by gm + 1/ra, taken at the local voltages; so an AC voltage along the filament acts on the valve at the
     centroid of gm + 1/ra. Returned as the centroid's offset from the middle: negative, toward the negative end, where
     the grid is less negative and the valve emits more. tube: the bench's model (Bench.plateCurrent's p); va, vg: the
     stage's plate and grid against the filament's middle. */
  function filamentCentroid(B, tube, va, vg, vf) {
    if (!tube || !(vf > 0) || !(va > 0)) return 0;
    var n = 41, sw = 0, sx = 0, h = 0.01 * Math.max(1, Math.abs(vg));
    for (var k = 0; k < n; k++) {
      var x = k / (n - 1), d = (x - 0.5) * vf, t = k === 0 || k === n - 1 ? 0.5 : 1;
      var w = (B.plateCurrent(tube, va - d + h, vg - d + h) - B.plateCurrent(tube, va - d - h, vg - d - h)) / (2 * h);
      sw += t * w; sx += t * w * x;
    }
    return sw > 0 ? sx / sw - 0.5 : 0;
  }
  /* the share of the filament's own AC voltage that reaches the cathode, for a return (the point the cathode circuit
     takes from the filament) at its + end, its − end or a centre tap; c from filamentCentroid */
  function filamentShare(c, ret) { var a = Math.abs(c); return ret === 'centre' ? a : ret === 'minus' ? 0.5 - a : 0.5 + a; }

  /* E21. A filament heated on AC, its middle held to the cathode circuit by a hum pot (or a centre tap). A bit of filament
     at u, from -1/2 at one end to 1/2 at the other, sits u e above the middle, e being the filament's voltage at that
     moment: the grid and the plate are both u e lower against it there. The valve's current is the average along the
     filament, I(e) = mean over u of i(va - u e, vg - u e). The two halves pull opposite ways, so the mains' own frequency
     cancels; what the bend of the curves leaves moves with e squared, at twice the mains. Returned: i2, the rms plate
     current at twice the mains, and vk, the voltage at the cathode that would give the same.
     The pot is taken as set for the least hum. Left out: the field of the heating current, and the filament's
     temperature moving with it. */
  function filamentAC(B, tube, va, vg, vf, small) {
    if (!tube || !(vf > 0) || !(va > 0)) return null;
    var N = 16, M = 21, c = 0;
    for (var k = 0; k < N; k++) {
      var e = vf * Math.SQRT2 * Math.cos(TAU * k / N), s = 0;
      for (var j = 0; j < M; j++) { var u = j / (M - 1) - 0.5; s += (j === 0 || j === M - 1 ? 1 : j % 2 ? 4 : 2) / 3 * B.plateCurrent(tube, va - u * e, vg - u * e); }   // Simpson's rule
      c += s / (M - 1) * Math.cos(2 * TAU * k / N);
    }
    var i2 = Math.abs(2 * c / N) / Math.SQRT2;
    return { i2: i2, vk: small && small.gm > 0 ? i2 / (small.gm * (small.mu + 1) / small.mu) : null };
  }

  /* E27. A filament on plain DC, a rectifier and a C-R-C with no regulator, and a hum pot across it. The wiper holds one point
     of the filament, w off its middle, to the cathode circuit, and a bit of filament at u moves by (u - w) times the ripple.
     The pot is taken as set where the ripple's own frequency cancels, all its harmonics with it: at the place the valve
     listens to, the centroid of gm + 1/ra. What the bend of the curves leaves is at twice the ripple, as for a filament on
     AC. rip: the ripple across the filament, rms. Returned: w, i2 (rms plate current) and vk, as filamentAC gives them. */
  function filamentPot(B, tube, va, vg, vf, rip, small) {
    if (!tube || !(vf > 0) || !(va > 0)) return null;
    var w = filamentCentroid(B, tube, va, vg, vf), N = 16, M = 21, c = 0;
    for (var k = 0; k < N; k++) {
      var e = rip * Math.SQRT2 * Math.cos(TAU * k / N), s = 0;
      for (var j = 0; j < M; j++) { var u = j / (M - 1) - 0.5, d = u * vf + (u - w) * e; s += (j === 0 || j === M - 1 ? 1 : j % 2 ? 4 : 2) / 3 * B.plateCurrent(tube, va - d, vg - d); }
      c += s / (M - 1) * Math.cos(2 * TAU * k / N);
    }
    var i2 = Math.abs(2 * c / N) / Math.SQRT2;
    return { w: w, i2: i2, vk: small && small.gm > 0 ? i2 / (small.gm * (small.mu + 1) / small.mu) : null };
  }

  /* Each stage's filament ripple and noise, carried to the output.
     fils[i]: null (no filament supply), { missing: true, … } (its supply has no model), { kind: 'ac', vk_ac } (heated on
       AC, E21, or on plain DC with a hum pot, E27: the voltage at the cathode that gives its hum), or
       { source: 'current' | 'voltage', rip, noise (amps or volts; rip null when not known), r_fil, r_ret, share }.
     The regulator's AC current runs round the filament's loop: through the filament (r_fil = Vf / If) and, where the
     filament's return passes a bias resistor to ground (filament bias), through it too (r_ret); a voltage regulator
     sets that current through both, i = v / (r_fil + r_ret). At the cathode: v_k = i r_ret + share × i r_fil, the two
     in the same phase. A voltage at the cathode moves the plate current as (µ + 1) / µ of one at the grid, so the stage
     takes it with its own gain (any unbypassed cathode resistance included) times (µ + 1) / µ; from the next element on
     it is amplified like signal. Ripple from the stages adds as magnitudes, the worst case (it all comes from the
     mains); the regulators' noise is independent, so it adds as powers. Per channel. */
  function filamentHum(chain, fils, B) {
    var st = chain.stages, n = st.length, gFrom = new Array(n + 1), rows = [], rip = 0, nz = 0, unknown = [], missing = [];
    gFrom[n] = 1;
    for (var k = n - 1; k >= 0; k--) gFrom[k] = Math.abs(B.stageGain(st[k])) * gFrom[k + 1];
    (fils || []).forEach(function (f, i) {
      if (!f) return;
      if (f.missing) { missing.push(f); return; }
      var s = st[i], m = s.small, toOut = Math.abs(B.stageGain(s)) * (m.mu + 1) / m.mu * gFrom[i + 1] * (i > 0 && st[i - 1].loop && B.loopCut ? B.loopCut(st, i) : 1);
      var at = function (x) {
        if (x == null) return null;
        var ii = f.source === 'voltage' ? x / (f.r_fil + f.r_ret) : x, vk = ii * f.r_ret + f.share * ii * f.r_fil;
        return { i: ii, v_fil: ii * f.r_fil, v_ret: ii * f.r_ret, v_k: vk, out: vk * toOut };
      };
      var r = {};
      for (var key in f) r[key] = f[key];
      r.stage = i; r.to_out = toOut;
      if (f.vk_ac != null) { r.ripple = { v_k: f.vk_ac, out: f.vk_ac * toOut }; r.noise_at = { v_k: 0, out: 0 }; rip += r.ripple.out; rows.push(r); return; }
      r.ripple = at(f.rip); r.noise_at = at(f.noise);
      if (f.noise_range) r.noise_range_out = f.noise_range.map(function (x) { return at(x).out; });
      if (r.ripple) rip += r.ripple.out; else unknown.push(r);
      if (r.noise_at) nz += r.noise_at.out * r.noise_at.out; else unknown.push(r);
      rows.push(r);
    });
    var lo = 0, hi = 0, ranged = rows.some(function (r) { return r.noise_range_out; });
    rows.forEach(function (r) {
      var a = r.noise_range_out || (r.noise_at ? [r.noise_at.out, r.noise_at.out] : [0, 0]);
      lo += a[0] * a[0]; hi += a[1] * a[1];
    });
    return { rows: rows, ripple_rms: rip, noise_rms: Math.sqrt(nz), noise_range: ranged ? [Math.sqrt(lo), Math.sqrt(hi)] : null,
             unknown: unknown, missing: missing, gain_from: gFrom };
  }

  /* DESIGN.md's "about 2 µV at the jack" came from reference/generators/circuit_calc.py. Its method, as written there:
     ripple at C1 = 0.75 I / (f C1) peak to peak, f the ripple frequency; / 2.8 to rms; each L-C section 1 / (ω²LC − 1).
     p = { i_a, c1_uF, f, sections: [{ l_h, c_uF }] } -> the rail's ripple, rms. */
  function handRail(p) {
    var vpp = p.i_a * 0.75 / (p.f * p.c1_uF * 1e-6), r = vpp / 2.8, w = TAU * p.f;
    (p.sections || []).forEach(function (s) { r *= 1 / (w * w * s.l_h * s.c_uF * 1e-6 - 1); });
    return { c1_pp: vpp, rms: r };
  }

  // ------------------------------------------------------------------ E7: heat and voltage roll-up
  /* items: [{ what, box, heat_w, v, v_where }] -> per box heat, total, and the highest voltage (by magnitude) and where */
  function rollup(items) {
    var boxes = {}, total = 0, hi = { v: 0, where: null, what: null };
    items.forEach(function (it) {
      if (it.heat_w) { var b = it.box || 'amplifier'; boxes[b] = (boxes[b] || 0) + it.heat_w; total += it.heat_w; }
      if (it.v != null && Math.abs(it.v) > Math.abs(hi.v)) hi = { v: it.v, where: it.v_where || it.what, what: it.what };
    });
    return { boxes: boxes, total_w: total, highest: hi, items: items };
  }

  return {
    TAU: TAU, rectLaw: rectLaw, ladder: ladder, hand: hand, fitValveLaw: fitValveLaw, coleman: coleman, lm317: lm317, dcHeater: dcHeater,
    hum: hum, handRail: handRail, rollup: rollup, harmonic: harmonic,
    filamentRaw: filamentRaw, regulator: regulator, filamentCentroid: filamentCentroid, filamentShare: filamentShare, filamentAC: filamentAC, filamentPot: filamentPot, filamentHum: filamentHum,
    complex: { add: cadd, mul: cmul, div: cdiv, par: cpar, mag: cmag }
  };
});
