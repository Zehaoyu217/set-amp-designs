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
             per: steps per mains cycle (400), maxCycles (600) }
     The switch-on is stepped from rest; the steady state is then found exactly by shooting (the state one ripple period
     carries onto itself), so ripple at the last capacitor is read from a truly periodic cycle. */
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
    function src(t) { var s = vpk * Math.sin(w * t); return wave === 'half' ? (s > 0 ? s : 0) : (s < 0 ? -s : s); }
    function deriv(t, y, o) {
      var iin = lawI(src(t) - y[0]);
      for (var jj = 0; jj < m; jj++) I[jj] = Lidx[jj] >= 0 ? y[Lidx[jj]] : (y[jj] - y[jj + 1]) / S[jj].r;
      var il = cc ? iCC(y[n - 1]) : y[n - 1] / RL;
      for (var kk = 0; kk < n; kk++) o[kk] = ((kk === 0 ? iin : I[kk - 1]) - (kk === n - 1 ? il : I[kk])) / C[kk];
      for (jj = 0; jj < m; jj++) if (Lidx[jj] >= 0) o[Lidx[jj]] = (y[jj] - y[jj + 1] - S[jj].r * y[Lidx[jj]]) / S[jj].l;
    }
    var k1 = new Float64Array(N), k2 = new Float64Array(N), k3 = new Float64Array(N), k4 = new Float64Array(N), yt = new Float64Array(N);
    function rk4(t, y) {
      var q;
      deriv(t, y, k1); for (q = 0; q < N; q++) yt[q] = y[q] + 0.5 * dt * k1[q];
      deriv(t + 0.5 * dt, yt, k2); for (q = 0; q < N; q++) yt[q] = y[q] + 0.5 * dt * k2[q];
      deriv(t + 0.5 * dt, yt, k3); for (q = 0; q < N; q++) yt[q] = y[q] + dt * k3[q];
      deriv(t + dt, yt, k4); for (q = 0; q < N; q++) y[q] += dt * (k1[q] + 2 * k2[q] + 2 * k3[q] + k4[q]) / 6;
    }
    // switch-on: from all at rest, until the last node's mean over a mains cycle moves by under 20 ppm for as many cycles in
    // a row as half the slowest L-C resonance lasts (at least three), so a slow swing is not mistaken for calm
    var slow = 0;
    for (j = 0; j < m; j++) if (S[j].l > 0) slow = Math.max(slow, hz * TAU * Math.sqrt(S[j].l * C[j + 1]));
    var calmNeed = Math.max(3, Math.ceil(slow / 2)), maxCycles = cfg.maxCycles || 600, minCycles = cfg.minCycles || 10;
    var y = new Float64Array(N), steps = 0;
    var on = { t: [], first: [], last: [] }, peak = { v: 0, node: 0, t: 0 }, acc0 = 0, accL = 0, cnt = 0, perRipple = per / hr;
    var prev = null, calm = 0, cycles = 0, s;
    while (cycles < maxCycles) {
      var sumL = 0;
      for (s = 0; s < per; s++) {
        rk4(steps * dt, y); steps++;
        acc0 += y[0]; accL += y[n - 1]; cnt++;
        if (cnt >= perRipple) { on.t.push(steps * dt); on.first.push(acc0 / cnt); on.last.push(accL / cnt); acc0 = accL = cnt = 0; }
        for (k = 0; k < n; k++) if (y[k] > peak.v) { peak.v = y[k]; peak.node = k; peak.t = steps * dt; }
        sumL += y[n - 1];
      }
      cycles++;
      var mL = sumL / per;
      if (prev != null && Math.abs(mL - prev) <= 2e-5 * Math.abs(mL) + 1e-7) calm++; else calm = 0;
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
    var x = Float64Array.from(y), resid = Infinity, iters = 0, scale = Math.max(1, vpk);
    for (iters = 0; iters < 12; iters++) {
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
    y = x;
    // one mains cycle from the steady state, recorded from phase 0
    var rv = [], ri = [], rid = new Float64Array(per), rdrop = new Float64Array(per), rsrc = new Float64Array(per);
    for (k = 0; k < n; k++) rv.push(new Float64Array(per));
    for (j = 0; j < m; j++) ri.push(new Float64Array(per));
    for (s = 0; s < per; s++) {
      var t = s * dt;
      for (k = 0; k < n; k++) rv[k][s] = y[k];
      rsrc[s] = src(t); rid[s] = lawI(rsrc[s] - y[0]); rdrop[s] = law.drop(rid[s]);
      for (j = 0; j < m; j++) ri[j][s] = Lidx[j] >= 0 ? y[Lidx[j]] : (y[j] - y[j + 1]) / S[j].r;
      rk4(t, y);
    }
    var idPk = 0, nOn = 0, rectHeat = 0;
    for (s = 0; s < per; s++) { if (rid[s] > idPk) idPk = rid[s]; rectHeat += rid[s] * rdrop[s]; }
    for (s = 0; s < per; s++) if (rid[s] > 1e-3 * idPk) nOn++;
    var vLast = mean(rv[n - 1]), iLoad = vLast / RL, msq = meanSq(rid);
    if (cc) { iLoad = 0; for (s = 0; s < per; s++) iLoad += iCC(rv[n - 1][s]) / per; }
    return {
      hz: hz, ripple_hz: hz * hr, wave: wave, vpk: vpk, settled: settled, cycles: cycles, steps: steps, shots: iters, resid: resid,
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
      on: on, peak: peak,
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
  /* LM317-type constant-current source: I = Vref / R; the regulator burns what the filament and the resistor leave. */
  function lm317(p) {
    var vref = p.vref_v, a = p.a, need = p.filament_v + vref + p.dropout_v;
    return { r_ohm: vref / a, heat_w: (p.raw_v - p.filament_v - vref) * a, r_heat_w: vref * a, need_v: need,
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
  function hum(chain, feeds, hz, B) {
    var st = chain.stages, w = TAU * hz, rows = [], total = 0, n = st.length;
    var gFrom = new Array(n + 1); gFrom[n] = 1;
    for (var k = n - 1; k >= 0; k--) gFrom[k] = Math.abs(B.stageGain(st[k])) * gFrom[k + 1];
    st.forEach(function (s, i) {
      var f = feeds[i] || {}, vr = f.v_rms || 0, row = { stage: i, feed_rms: vr, at_next: 0, out: 0, bias_out: 0 };
      if (s.kind === 'triode') {
        var m = s.small, rae = m.ra + (m.mu + 1) * (s.rk_ac || 0), L = s.load, rn = s.rNext, vNext = 0;
        if (vr > 0) {
          if (L.kind === 'transformer') {
            var zsec = par(L.damping, rn), zs2 = zsec + (L.rs || 0), refl = L.ratio * L.ratio * zs2;
            var zl = L.lp ? cpar([refl, 0], [0, w * L.lp]) : [refl, 0];
            var ip = vr / cmag(cadd(cadd(zl, [L.rp || 0, 0]), [rae, 0]));
            vNext = ip * cmag(zl) / L.ratio * zsec / zs2;
          } else {
            var ZL = L.kind === 'resistor' ? [L.r, 0] : L.kind === 'choke' ? [L.rdc || 0, w * (L.l || 100)] : [L.r_dyn || 1e6, 0];
            var down = par(rae, rn);
            vNext = vr * down / cmag(cadd(ZL, [down, 0]));
          }
        }
        row.at_next = vNext; row.out = vNext * gFrom[i + 1];
        if (f.bias_v_rms) row.bias_out = f.bias_v_rms * gFrom[i];
      }
      total += row.out + row.bias_out;
      rows.push(row);
    });
    return { rows: rows, total_rms: total, gain_from: gFrom };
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
    complex: { add: cadd, mul: cmul, div: cdiv, par: cpar, mag: cmag }
  };
});
