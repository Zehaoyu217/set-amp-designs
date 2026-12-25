/* SET amp designs: the bench engine.
   Plain JavaScript with no dependencies. In the browser it is window.Bench; in Node, require('./bench.js').
   Code licence: MIT (see LICENSE).

   Units inside the engine: volts, amperes, ohms, henries, farads, watts.
   Data files use mA, mA/V, uF, kOhm only where a field name says so (ia_mA, gm_mAV, c_uF).

   Triode model: N. Koren, "Improved vacuum tube models for SPICE simulations", Glass Audio 8:5 (1996):
     E1 = (Va / kp) * ln(1 + exp(kp * (1/mu + Vg / sqrt(kvb + Va^2))))
     Ia = 2 * E1^ex / kg1            (E1 > 0; zero otherwise)
   Grid voltages follow the datasheet convention: measured from the mid-point of the filament. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Bench = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TAU = 2 * Math.PI;

  // ------------------------------------------------------------------ triode model
  function softplus(t) { return t > 40 ? t : (t < -40 ? Math.exp(t) : Math.log1p(Math.exp(t))); }

  /* Root of f between a and b, where fa and fb have opposite signs: Illinois (regula falsi that halves the
     stale end), stopping when the bracket is narrower than tol. It replaces the fixed-count bisections of v1:
     the same answers (checked in tests/bench.test.js against a finer bisection to 1e-7) in a fraction of
     the plate-current evaluations. */
  function illinois(f, a, b, fa, fb, tol) {
    var side = 0, x = a, fx;
    for (var it = 0; it < 200; it++) {
      x = (a * fb - b * fa) / (fb - fa);
      fx = f(x);
      if (fx === 0) return x;
      if ((fx > 0) === (fb > 0)) { b = x; fb = fx; if (side === -1) fa *= 0.5; side = -1; }
      else { a = x; fa = fx; if (side === 1) fb *= 0.5; side = 1; }
      if (Math.abs(b - a) <= tol) return x;
    }
    return x;
  }

  // cosine and sine of 2 pi m k / N, computed once per N (the same values the formulas give)
  var TABLES = {};
  function tables(N) {
    var t = TABLES[N];
    if (t) return t;
    t = { cos: new Float64Array(N), cm: [], sm: [] };
    for (var k = 0; k < N; k++) t.cos[k] = Math.cos(TAU * k / N);
    for (var m = 0; m <= 9; m++) {
      var c = new Float64Array(N), s = new Float64Array(N);
      for (var j = 0; j < N; j++) { var a = TAU * m * j / N; c[j] = Math.cos(a); s[j] = Math.sin(a); }
      t.cm.push(c); t.sm.push(s);
    }
    TABLES[N] = t;
    return t;
  }

  // p.law 'power' is the classic Ia = k (Vg + Va/mu)^n (n = 1.5 by default): kept to check hand calculations.
  function plateCurrent(p, va, vg) {
    if (!(va > 0)) return 0;
    if (p.law === 'power') { var x = vg + va / p.mu; return x > 0 ? p.k * Math.pow(x, p.n || 1.5) : 0; }
    if (p.law === 'pentode') return pentodePlate(p, va, vg, p.vg2);
    var e1 = va / p.kp * softplus(p.kp * (1 / p.mu + vg / Math.sqrt(p.kvb + va * va)));
    return e1 > 0 ? 2 * Math.pow(e1, p.ex) / p.kg1 : 0;
  }

  // ------------------------------------------------------------------ pentodes (E8): Koren's pentode form
  // The screen (grid 2) is held steady by its bypass capacitor, at p.vg2: the stage binds its own screen voltage,
  // the tube's page the sheet's. E1 = (Vg2/kp) ln(1 + exp(kp (1/mu + Vg1/Vg2))); Ia = 2 E1^ex / kg1 atan(Va/kvb);
  // Ig2 = (Vg1 + Vg2/mu)^ex / kg2. Here mu is the screen-to-grid amplification factor, the sheet's µg2g1.
  function pentodePlate(p, va, vg, vg2) {
    if (!(va > 0) || !(vg2 > 0)) return 0;
    var e1 = vg2 / p.kp * softplus(p.kp * (1 / p.mu + vg / vg2));
    return e1 > 0 ? 2 * Math.pow(e1, p.ex) / p.kg1 * Math.atan(va / p.kvb) : 0;
  }
  function screenCurrent(p, vg, vg2) {
    if (p.law !== 'pentode') return 0;
    var x = vg + Math.max(0, vg2 != null ? vg2 : p.vg2) / p.mu;
    return x > 0 ? Math.pow(x, p.ex) / p.kg2 : 0;
  }
  /* E30: where a screen settles, in volts above its cathode: fed from e volts (above the cathode too) through r ohms, its
     own current drops the rest; a voltage reference beside it (a zener, a gas tube) lets it no higher than ref. */
  function screenVolts(p, vg, e, r, ref) {
    if (!(e > 0)) return 0;
    var f = function (v) { return v - e + screenCurrent(p, vg, v) * r; }, top = r > 0 ? f(e) : 0;
    var v = top > 0 ? illinois(f, 0, e, f(0), top, 1e-12 * e) : e;
    return ref != null ? Math.max(0, Math.min(v, ref)) : v;
  }
  // the current a cathode resistor carries: the plate's, and a pentode's screen too
  function cathodeCurrent(p, va, vg) { return plateCurrent(p, va, vg) + screenCurrent(p, vg); }

  /* E17: n identical units in parallel, the two sections of a twin or separate valves, with plates, grids and cathodes
     joined. At the same voltages they pass n times one unit's current: Koren's kg1 (and a pentode's kg2) over n, the
     power law's k times n; µ stays, ra is 1/n of one unit's and gm n times. Past 0 V their grids draw n times one grid's
     current (gridDrive reads units from the model). */
  function parallelModel(p, n) {
    if (!(n > 1) || !p) return p;
    var o = {}; for (var k in p) o[k] = p[k];
    if (p.law === 'power') o.k = p.k * n; else { o.kg1 = p.kg1 / n; if (p.kg2 != null) o.kg2 = p.kg2 / n; }
    o.units = n;
    return o;
  }
  /* a valve record as a stage of n units runs it: that model, the ratings of all n together (currents and dissipations n
     times, the voltages the same, the largest grid resistor 1/n, since n grids' leakage flows in it), the capacitances n
     times. The filament stays the record's own: a twin's sections share one envelope, separate valves each have theirs.
     unit keeps the one unit's record. */
  var PER_UNIT = { pa_w: 1, ia_mA: 1, pg2_w: 1, ik_mA: 1, rg_fixed_ohm: -1, rg_self_ohm: -1, rg_max_ohm: -1 };
  function parallelTube(t, n) {
    if (!(n > 1) || !t) return t;
    var o = {}, k; for (k in t) o[k] = t[k];
    o.model = parallelModel(t.model, n);
    var L = t.limits || {}, l = {};
    for (k in L) l[k] = typeof L[k] === 'number' && PER_UNIT[k] ? (PER_UNIT[k] > 0 ? L[k] * n : L[k] / n) : L[k];
    o.limits = l;
    if (t.capacitance_pF) { var c = {}; for (k in t.capacitance_pF) c[k] = typeof t.capacitance_pF[k] === 'number' ? t.capacitance_pF[k] * n : t.capacitance_pF[k]; o.capacitance_pF = c; }
    o.units = n; o.unit = t;
    return o;
  }
  function isTwin(t) { return !!t && /\btwin\b|\bdual\b|double/i.test(t.kind || ''); }
  // how many envelopes n units take: a twin's two sections share one
  function envelopes(t, n) { n = n > 1 ? n : 1; return isTwin(t) ? Math.ceil(n / 2) : n; }
  /* One channel's valves as the bulbs they come in: [{ stages: [indices], tube, n, half }]. A stage uses its units in
     parallel, and as many again where a second valve stands on top of it (E24). A twin with a half to spare lends it to the
     next stage that takes the same valve or, for a valve of two unlike halves (the 6EM7), the other half: its record's
     other_half. half: a half is left over. */
  function bottles(stages, tubes) {
    var out = [], open = [];
    (stages || []).forEach(function (st, i) {
      var t = st.tube && tubes[st.tube], L = st.load || {}; if (!t) return;
      var u = (st.parallel > 1 ? Math.round(st.parallel) : 1) * (L.kind === 'srpp' || L.use === 'srpp-load' ? 2 : 1), odd = isTwin(t) && u % 2 === 1;
      var o = odd ? open.filter(function (q) { return t.other_half ? t.other_half === q.tube : q.tube === st.tube; })[0] : null;
      if (o) { open.splice(open.indexOf(o), 1); o.stages.push(i); o.n += (u - 1) / 2; o.half = false; return; }
      o = { stages: [i], tube: st.tube, n: envelopes(t, u), half: odd }; out.push(o); if (odd) open.push(o);
    });
    return out;
  }

  // a resistance-coupled pentode stage as a sheet tabulates it: supply vb, plate resistor rl, screen resistor rg2 from
  // the supply (bypassed), cathode resistor rk (bypassed). Its DC point, every current and voltage consistent.
  function pentodeStageDC(p, row) {
    var vb = row.vb, Ra = row.rl, Rg2 = row.rg2 || 0, Rk = row.rk || 0;
    function inner(vg) {
      var vg2 = Rg2 ? screenVolts(p, vg, vb, Rg2) : row.vg2 != null ? row.vg2 : vb;
      var q = Object.assign({}, p, { vg2: vg2 });
      var fa = function (va) { return va - vb + plateCurrent(q, va, vg) * Ra; }, ha = fa(vb);
      var va = ha > 0 ? illinois(fa, 0, vb, -vb, ha, 1e-12 * vb) : vb;
      var ia = plateCurrent(q, va, vg), ig2 = screenCurrent(p, vg, vg2);
      return { vg: vg, va: va, vg2: vg2, ia: ia, ig2: ig2, ik: ia + ig2 };
    }
    if (!Rk) return inner(0);
    var g = function (vg) { return vg + inner(vg).ik * Rk; }, lo = -1, k = 0;
    while (g(lo) > 0 && k++ < 40) lo *= 2;
    var vg = g(0) > 0 ? illinois(g, lo, 0, g(lo), g(0), 1e-12) : 0;
    return inner(vg);
  }

  // the sheet row's figures from the model: cathode current, small-signal gain into Ra || Rg1' (screen and cathode
  // bypassed), and the output at the row's total distortion (optional: it is the costly part)
  function pentodeRow(p, row, N, withOutput) {
    var dc = pentodeStageDC(p, row);
    if (!(dc.ia > 0)) return null;
    var q = Object.assign({}, p, { vg2: dc.vg2 }), s = slopes(q, dc.va, dc.vg), R = row.rg_next ? par(row.rl, row.rg_next) : row.rl;
    var out = { dc: dc, ik: dc.ik, gain: s.gm * par(s.ra, R) };
    if (withOutput && row.at_thd_pct != null) {
      var op = { va: dc.va, vg: dc.vg, ia: dc.ia }, vmax = Math.abs(dc.vg);
      var v = driveForDistortion(q, op, R, 0, 'thd', row.at_thd_pct / 100, vmax, N || 64), d = stageDrive(q, op, R, 0, v, N || 64);
      out.vo_rms = d.fund * R / Math.SQRT2; out.vin_pk = v; out.gridLimited = d.thd < row.at_thd_pct / 100 * 0.999;
    }
    return out;
  }

  // small-signal values at a point: current, transconductance, plate resistance, amplification factor
  function slopes(p, va, vg) {
    var hg = 0.005 * Math.max(1, Math.abs(vg)), ha = 0.002 * Math.max(10, va);
    var gm = (plateCurrent(p, va, vg + hg) - plateCurrent(p, va, vg - hg)) / (2 * hg);
    var ga = (plateCurrent(p, va + ha, vg) - plateCurrent(p, va - ha, vg)) / (2 * ha);
    var ra = ga > 0 ? 1 / ga : Infinity;
    return { ia: plateCurrent(p, va, vg), gm: gm, ra: ra, mu: gm * ra };
  }

  // grid voltage that gives plate current ia at plate voltage va; null when it would need a positive grid
  function gridFor(p, va, ia) {
    if (!(ia > 0) || plateCurrent(p, va, 0) < ia) return null;
    var lo = -Math.max(5, va), k = 0;
    while (plateCurrent(p, va, lo) > ia && k++ < 60) lo *= 2;
    var flo = plateCurrent(p, va, lo) - ia, fhi = plateCurrent(p, va, 0) - ia;
    if (flo >= 0) return lo;
    return illinois(function (g) { return plateCurrent(p, va, g) - ia; }, lo, 0, flo, fhi, 1e-13 * -lo);
  }

  /* plate current on the AC load line for grid signal v (relative to the bias).
     op: { va (plate to cathode), vg, ia }, R: AC load on the plate, rk: unbypassed cathode resistance; vk: the cathode
     lifted by this much besides what the plate current puts there (grid current, E16), which grid and plate both lose;
     near: a current to start from (the same sample of the run before), which saves a step or two.
     What the valve would pass less what flows falls as the current rises, so there is one root: Newton's step from the
     curves' own slopes, kept between the ends known so far. tests/bench.test.js holds it against a bisection. */
  function loadLinePoint(p, op, R, rk, v, vk, near) {
    if (p.law === 'srpp') return pairAt(p, op, rk, v, vk, p.va).i1;   // E24
    var Rt = R + rk, ia = op.ia, hi = ia + op.va / Rt, x = vk || 0, va0 = op.va - x, vg0 = op.vg + v - x, lo = 0, up = hi, known = false;
    var i = near > 0 && near < hi ? near : ia, q = SLOPE, k, f, d, n, e;
    for (k = 0; k < 80; k++) {
      e = i - ia; withSlopes(p, va0 - e * Rt, vg0 - e * rk, q); f = q.i - i; if (f === 0) return i;   // from the pivot out: into an open grid Rt is hundreds of megohms
      if (f > 0) { lo = i; known = true; } else up = i;
      d = f / (1 + q.gp * Rt + q.gm * rk); n = i + d; if (Math.abs(f) <= 3e-8 * i) return n;   // each step squares what is left
      if (!(n > lo && n < up)) {
        // below every current tried: the valve may be cut off, and then it passes none
        if (!known && n <= 0) { f = plateCurrent(p, va0 + ia * Rt, vg0 + ia * rk); if (!(f > 0)) return 0; known = true; }
        n = 0.5 * (lo + up); if (up - lo <= 1e-15 * hi) return n;
      }
      i = n;
    }
    return i;
  }
  // plate current at (va, vg) with its slopes, gm to the grid and gp to the plate, all from one pass through the valve's law
  var SLOPE = { i: 0, gm: 0, gp: 0 };
  function withSlopes(p, va, vg, q) {
    q.i = q.gm = q.gp = 0; if (!(va > 0)) return q; var e, u, sg, sp, r, i;
    if (p.law === 'power') { var x = vg + va / p.mu, m = p.n || 1.5; if (x > 0) { q.i = p.k * Math.pow(x, m); q.gm = m * q.i / x; q.gp = q.gm / p.mu; } return q; }
    if (p.law === 'pentode') {
      var g2 = p.vg2; if (!(g2 > 0)) return q; u = p.kp * (1 / p.mu + vg / g2); e = g2 / p.kp * softplus(u); if (!(e > 0)) return q;
      var a = Math.atan(va / p.kvb), c = 2 * Math.pow(e, p.ex) / p.kg1; q.i = c * a; q.gm = p.ex * q.i / e / (1 + Math.exp(-u)); q.gp = c * p.kvb / (p.kvb * p.kvb + va * va); return q;
    }
    r = Math.sqrt(p.kvb + va * va); u = p.kp * (1 / p.mu + vg / r); sp = softplus(u); e = va / p.kp * sp; if (!(e > 0)) return q;
    i = 2 * Math.pow(e, p.ex) / p.kg1; sg = 1 / (1 + Math.exp(-u)); q.i = i; q.gm = p.ex * i / e * va * sg / r; q.gp = p.ex * i / e * (sp / p.kp - va * va * vg * sg / (r * r * r)); return q;
  }

  // ------------------------------------------------------------------ grid current (E16)
  /* Past 0 V a grid conducts. Koren's SPICE triodes carry it as a diode (IS 1 nA, RS 1 ohm) in series with RGI = 2 kohm
     from grid to cathode; the bench takes the same branch, and the netlist (E11) writes it, so ngspice sees what the
     bench sees. The current leaves the source that drives the grid, of resistance rs (with the stage's own grid stopper),
     so the grid itself gets u = v - rs ig of an open-circuit drive v about the bias; and it comes back through the
     cathode, where an unbypassed rk lifts the cathode by rk ig, which grid and plate both lose (for a low-mu valve the
     plate's share is not small: a third of the grid's for a 71A). Below 0 V the diode passes nanoamps and the bench
     leaves it out. The average grid current M also moves the bias, in the steady state of a held tone: through a
     coupling capacitor, which then passes no average current, the grid leak carries it and the grid sits rg M below its
     bias (blocking); a bypassed cathode resistor, rkx of it, carries it beside the plate's and lifts the cathode by
     rkx M. The bench solves for M (gridLoaded, blockingR). */
  var GRID = { rgi: 2000, is: 1e-9, rs: 1, vt: 0.025852 };
  function gridCurrent(vgk) {
    if (!(vgk > 0)) return 0;
    /* vgk = vd + R ig with ig = is (exp(vd / vt) - 1), R = rgi + rs: in the diode's own voltage vd the left side less
       vgk is convex and rising, so Newton from a point past the root (either bound below is) comes down to it without
       overshooting; ig then from the resistor, which holds it to the last digits once the diode conducts */
    var R = GRID.rgi + GRID.rs, vt = GRID.vt, is = GRID.is, vd = Math.min(vgk, vt * Math.log1p(vgk / (R * is)));
    for (var k = 0; k < 60; k++) {
      var e = Math.exp(vd / vt), h = vd + R * is * (e - 1) - vgk, step = h / (1 + R * is * e / vt);
      vd -= step;
      if (!(step > 1e-13 * (vt + vd))) break;
    }
    var ig = (vgk - vd) / R;
    return ig > 0 ? ig : is * Math.expm1(vd / vt);
  }
  /* the grid's own signal u, the cathode's lift vk and the grid current ig, for an open-circuit drive v (about the bias)
     through rs, the cathode already lifted by vk0 (a bypassed resistor's share of the mean). In ig: the grid current
     the grid-to-cathode voltage gives, less ig, falls as ig rises; one root, between 0 and the current with none drawn. */
  function gridDrive(p, op, R, rk, v, rs, vk0) {
    rs = rs > 0 ? rs : 0; vk0 = vk0 || 0;
    var rl = rk > 0 ? rk : 0;
    var vgkAt = function (ig) {
      var u = v - rs * ig, x = vk0 + rl * ig; if (p.law === 'srpp') return op.vg + (op.c || 0) + u - pairAt(p, op, rk, u, x, p.va).c;   // a pair's cathode may carry the load's current too (E25)
      return op.vg + u - (loadLinePoint(p, op, R, rk, u, x) - op.ia) * rk - x;
    };
    var n = p.units > 1 ? p.units : 1;                  // E17: n grids in parallel draw n times one grid's current
    var g0 = n * gridCurrent(vgkAt(0));
    if (!(g0 > 0)) return { u: v, vk: vk0, ig: 0 };
    if (!(rs + rl > 0)) return { u: v, vk: vk0, ig: g0 };
    var f = function (ig) { return n * gridCurrent(vgkAt(ig)) - ig; }, fg = f(g0);
    var ig = fg < 0 ? illinois(f, 0, g0, g0, fg, 1e-10 * g0) : g0;
    return { u: v - rs * ig, vk: vk0 + rl * ig, ig: ig };
  }

  /* #20. Under drive a triode's average plate current moves, because its curves are not straight, and the circuit
     moves the average point along its DC path, not along the AC load line: the copper of a transformer or choke, or a
     plate resistor, between the supply and the plate; the resistor in the cathode that sets the bias, bypassed or not.
     A current source or gyrator holds the average current and lets the plate voltage move instead; fixed bias holds
     the grid, and diodes or a filament's held voltage hold all but the resistance the plate current itself sees. The AC
     load line then pivots on the new average point: the plate current's AC part is taken about the cycle's own
     average, which is what reaches the next stage through its capacitor or transformer.
     dc: { rp: DC resistance from the supply to the plate (Infinity: the load holds the current), rk: DC resistance in
     the cathode }. A sheet's rows are fixed bias into a transformer (FIXED_DC). The bench's netlist (E11) draws the
     same paths, which is how ngspice checks this. */
  var FIXED_DC = { rp: 0, rk: 0 };
  /* E18: how far a stage's cathode sits above ground: its bias (none, with fixed bias), and on a direct-coupled stage
     the voltage of the plate its grid is wired to as well (prepare() puts that in s.vin) */
  function cathodeV(s) { var c = s.cathode && s.cathode.kind; return c === 'fixed' ? 0 : (s.vin || 0) + Math.abs(s.vg); }
  function dcPath(s) {
    var L = s.load || {}, c = (s.cathode && s.cathode.kind) || 'bypassed', rp;
    if (L.kind === 'ccs' || L.kind === 'mu-follower') rp = Infinity;
    else if (L.kind === 'transformer') rp = L.rp || 0;
    else if (L.kind === 'choke') rp = L.dcr || 0;
    else if (L.kind === 'resistor') rp = L.r || 0;
    else if (L.kind === 'srpp') rp = s.pair ? s.pair.Rd : 0;       // E24: the valve on top
    else rp = 0;
    var ik = s.ik != null ? s.ik : s.ia, rkDc = cathodeV(s) / ik, rac = s.rk_ac || 0, rk;
    if (L.kind === 'cathode') rk = s.rkd || rkDc;   // E23: the resistor itself, not what its follower drives beside it
    else if (c === 'fixed') rk = 0;
    else if (c === 'bypassed' || (c === 'unbypassed' && (s.rk_auto || Math.abs(rac - rkDc) < 1e-6 * rkDc))) rk = rkDc;
    else rk = rac;
    return { rp: rp, rk: rk * (s.rkScale || 1) };
  }
  /* The pivot under the grid samples vs (one cycle about the bias) and the plate current at each: the point on the DC
     path where the cycle's average current is the pivot's own (or, for a load that holds the current, the plate
     voltage at which the cycle averages the set current). A step sized by the small-signal slopes, a bracket, then
     Illinois. Returns { op, i } (i: the samples at the pivot). */
  function shiftedPoint(p, op0, R, rk, vs, dc, vks, dvg) {
    if (p.law === 'srpp') return pairPoint(p, op0, rk, vs, dc, vks, dvg);   // E24
    var N = vs.length, i = new Array(N), op = dvg ? { va: op0.va, vg: op0.vg + dvg, ia: op0.ia } : op0;
    function run(o) { var sum = 0; for (var k = 0; k < N; k++) { var x = loadLinePoint(p, o, R, rk, vs[k], vks ? vks[k] : 0, i[k] > 0 ? i[k] : k ? i[k - 1] : 0); i[k] = x; sum += x; } return sum / N; }
    var d0 = run(op) - op.ia;
    if (!dc || !(Math.abs(d0) > 1e-9 * op.ia)) return { op: op, i: i };
    var sl = slopes(p, op.va, op.vg), ra = isFinite(sl.ra) && sl.ra > 0 ? sl.ra : 1e9, mu = sl.mu > 0 ? sl.mu : 0;
    var held = !isFinite(dc.rp), rkd = dc.rk || 0, rpd = held ? 0 : dc.rp || 0;
    var at = held ? function (x) { return { va: op.va + x, vg: op.vg, ia: op.ia }; }
                  : function (x) { var d = x - op.ia; return { va: op.va - (rpd + rkd) * d, vg: op.vg - rkd * d, ia: x }; };
    var f = held ? function (x) { return run(at(x)) - op.ia; }      // rises with the plate voltage
                 : function (x) { return run(at(x)) - x; };         // falls as the pivot's current rises
    var x0 = held ? 0 : op.ia, f0 = d0, lo = held ? -0.95 * op.va : 0.02 * op.ia;
    var step = held ? -d0 * (ra + R + (mu + 1) * rk) : d0 * (ra + R + (mu + 1) * rk) / (ra + rpd + (mu + 1) * rkd);
    var x1 = Math.max(lo, x0 + step), f1 = f(x1), tries = 0;
    while (f1 !== 0 && (f1 > 0) === (f0 > 0) && tries++ < 40) {
      if (x1 === lo) break;
      x0 = x1; f0 = f1; step *= 2; x1 = Math.max(lo, x0 + step); f1 = f(x1);
    }
    if (f1 === 0) return { op: at(x1), i: i };
    if ((f1 > 0) === (f0 > 0)) { var xb = Math.abs(f1) <= Math.abs(f0) ? x1 : x0; run(at(xb)); return { op: at(xb), i: i }; }
    var tol = dc.tol || 1e-9, xr = illinois(f, x0, x1, f0, f1, held ? 100 * tol * op.va : tol * op.ia);   // its last evaluation is at xr
    return { op: at(xr), i: i };
  }

  // ------------------------------------------------------------------ E24: SRPP, one triode on top of another
  /* The plate load is a second triode: its cathode stands on the lower plate through r2, its grid is wired to that plate.
     One standing current runs through both and, in r2, biases the top one. The signal leaves at the top cathode (out
     'cathode', the usual way) or at the lower plate ('plate'). Both valves drive what follows: as the lower one's current
     falls the top one's bias falls too and it passes more, and the difference goes into the load. No straight load line
     describes that, so every sample is solved with both valves' own curves: at a lower plate voltage v both currents follow
     outright, and what is left over at the output node, less what the load takes, falls as v rises.
     Its pivot (#20) has two parts: the pair's average current, which moves a bypassed cathode, and the coupling capacitor's
     voltage, which settles where the load takes no average current.
     A pair: { law, a, b (the two models), r2, out, RL, va, vg, ia (the lower valve at rest), vo and vb (the output and the
     top plate, above the lower cathode at rest), top (the upper valve at rest), up = 1 + gm2 r2, Rd (the top valve as the
     lower one's load to a steady current), zo }. Its op carries vc too, the capacitor's voltage, and c, how far the
     bypassed cathode has moved. */
  function plateFor(p, ia, vg) {   // the plate voltage at which a valve passes ia with its grid at vg; null where none does
    if (!(ia > 0)) return 0;
    var hi = 50, k = 0, fh = plateCurrent(p, hi, vg) - ia;
    while (fh < 0 && k++ < 9) { hi *= 2; fh = plateCurrent(p, hi, vg) - ia; }
    return fh < 0 ? null : fh === 0 ? hi : illinois(function (v) { return plateCurrent(p, v, vg) - ia; }, 0, hi, -ia, fh, 1e-11 * hi);
  }
  /* E25: the pair's slopes where its load goes back to an open cathode resistor rk: the three nodes (lower plate, lower
     cathode, top cathode) solved together, for a volt on the grid, a volt on the top plate and an ampere into the output.
     Returns { av, psr, zo (the output's own, unloaded), mil (the lower plate's gain about its cathode, for Miller) }. */
  function pairNodes(s1, s2, r2, plate, RL, rk) {
    function solve(gL, vg, vb, it) {   // gL: the load's conductance, from the output to the cathode
      var g1 = 1 / s1.ra, g2 = 1 / s2.ra, gr = 1 / r2, gk = 1 / rk, o = plate ? 0 : 2;
      // currents into each node, A, K and O, against [vA, vK, vO] and the drives
      var M = [[-gr - g1, s1.gm + g1, gr], [g1, -s1.gm - g1 - gk, 0], [gr + s2.gm, 0, -gr - s2.gm - g2]], R = [s1.gm * vg, -s1.gm * vg, -g2 * vb];
      M[o][o] -= gL; M[o][1] += gL; M[1][o] += gL; M[1][1] -= gL; R[o] -= it; R[1] += it;
      for (var c = 0; c < 3; c++) for (var q = c + 1; q < 3; q++) { var f = M[q][c] / M[c][c]; for (var k = c; k < 3; k++) M[q][k] -= f * M[c][k]; R[q] -= f * R[c]; }
      var v = [0, 0, 0]; for (var i = 2; i >= 0; i--) { var t = R[i]; for (var j = i + 1; j < 3; j++) t -= M[i][j] * v[j]; v[i] = t / M[i][i]; }
      return { out: v[o] - v[1], ak: v[0] - v[1] };
    }
    var a = solve(1 / RL, 1, 0, 0);
    return { av: a.out, mil: Math.abs(a.ak), psr: Math.abs(solve(1 / RL, 0, 1, 0).out), zo: solve(0, 0, 0, 1).out };
  }
  function makePair(a, b, op, r2, out, RL, rk, toK) {
    var vg2 = -op.ia * r2, va2 = plateFor(b, op.ia, vg2); if (va2 == null) return null;
    var s1 = slopes(a, op.va, op.vg), s2 = slopes(b, va2, vg2), up = 1 + s2.gm * r2, ra1 = s1.ra + (s1.mu + 1) * (rk || 0), Rd = r2 + s2.ra * up, plate = out === 'plate';
    var N3 = toK && rk > 0 ? pairNodes(s1, s2, r2, plate, RL, rk) : null;
    return { law: 'srpp', a: a, b: b, r2: r2, out: plate ? 'plate' : 'cathode', RL: RL, units: a.units, nodes: N3, va: op.va, vg: op.vg, ia: op.ia,
             vo: op.va + (plate ? 0 : op.ia * r2), vb: op.va + op.ia * r2 + va2, top: { va: va2, vg: vg2, ia: op.ia, small: s2 }, up: up, Rd: Rd,
             zo: N3 ? N3.zo : plate ? par(ra1, Rd) : par(s2.ra, (r2 + ra1) / up), R: plate ? par(Rd, RL) : r2 + up * par(s2.ra, RL),
             sl: up / ra1 + (1 + r2 / ra1) * (1 / s2.ra + 1 / RL), gd: (s1.mu + 1) / (ra1 + Rd) };
  }
  /* The pair at one grid signal u about the bias, its cathode lifted x besides what its own current puts there. from: a
     lower plate voltage to start at, the last sample's. Voltages are from the lower cathode's resting place. */
  function pairAt(p, op, rk, u, x, from) {
    var c = (op.c || 0) + (x || 0), g = op.vg + (op.c || 0) + u, vc = op.vc != null ? op.vc : p.vo, plate = p.out === 'plate', e = {};
    function low(v) {   // the lower valve's current with its plate at v
      if (!(rk > 0)) return plateCurrent(p.a, v - c, g - c);
      var f = function (i) { var q = c + rk * (i - op.ia); return plateCurrent(p.a, v - q, g - q) - i; }, f0 = f(0);
      return f0 > 0 ? illinois(f, 0, f0, f0, f(f0), 1e-13 * f0) : 0;
    }
    function atK(v) {   // E25: the load stands on the cathode, so rk carries what comes down through r2, the load's share and all
      var F = function (y) { var i = plateCurrent(p.a, v - y, g - y), o = plate ? v : v + i * p.r2; e.i1 = i; e.iL = (o - y - vc) / p.RL; return c + rk * (i + e.iL - op.ia) - y; };
      var y0 = c - rk * op.ia, f0 = F(y0), y1 = y0 + Math.max(rk * op.ia, 1e-6), f1 = F(y1), n1 = 0;
      while (f1 > 0 && n1++ < 40) { y0 = y1; f0 = f1; y1 = y0 + 2 * rk * op.ia; f1 = F(y1); }
      var y = f0 > 0 && f1 < 0 ? illinois(F, y0, y1, f0, f1, 1e-13 * p.vb) : f0 <= 0 ? y0 : y1; F(y);
      var ir = plate ? e.i1 + e.iL : e.i1, top = v + ir * p.r2, i2 = plateCurrent(p.b, p.vb - top, -ir * p.r2);
      e.v = v; e.i2 = i2; e.vo = (plate ? v : top) - y; e.c = y; e.va2 = p.vb - top; e.vg2 = -ir * p.r2;
      return i2 - ir - (plate ? 0 : e.iL);
    }
    function at(v) {
      if (p.nodes) return atK(v);
      var i1 = low(v), ir = plate ? i1 + (v - vc) / p.RL : i1, top = v + ir * p.r2, i2 = plateCurrent(p.b, p.vb - top, -ir * p.r2);
      e.v = v; e.i1 = i1; e.i2 = i2; e.vo = plate ? v : top; e.c = c + (rk > 0 ? rk * (i1 - op.ia) : 0); e.va2 = p.vb - top; e.vg2 = -ir * p.r2;
      return i2 - ir - (plate ? 0 : (top - vc) / p.RL);
    }
    // the root lies between the lower cathode and the top plate: a step from the slope at rest, a bracket, then Illinois
    var v0 = Math.min(Math.max(from, c), p.vb), f0 = at(v0), d = f0 / p.sl, v1, f1 = f0, n = 0;
    while (f1 !== 0 && (f1 > 0) === (f0 > 0) && n++ < 40) {
      if (n > 1) { v0 = v1; f0 = f1; d *= 2; }
      v1 = Math.min(Math.max(v0 + d, c), p.vb);
      if (v1 === v0) return e;             // against an end: both valves are cut off, or the lower one has no voltage left
      f1 = at(v1);
    }
    if (f1 !== 0) illinois(at, v0, v1, f0, f1, 1e-11 * p.vb);   // its last evaluation is the root's
    return e;
  }
  // the pair's pivot under one cycle of grid samples (shiftedPoint's part), with every sample's currents and voltages
  function pairPoint(p, op0, rk, vs, dc, vks, dvg) {
    var N = vs.length, r = { i: new Array(N), i2: new Array(N), vo: new Array(N), va: new Array(N), vgk: new Array(N), va2: new Array(N), vg2: new Array(N) };
    var g0 = op0.vg + (dvg || 0), op = { va: op0.va, vg: g0, ia: op0.ia, vc: p.vo, c: 0 }, rkd = dc ? dc.rk || 0 : 0, tol = dc && dc.tol || 1e-9;
    var kv = 1 + p.zo / p.RL, ki = 1 / (1 + Math.max(0, rkd - (rk || 0)) * p.gd), v = p.va;
    for (var pass = 0; pass < 60; pass++) {
      var mi = 0, mo = 0, ma = 0;
      for (var k = 0; k < N; k++) {
        var e = pairAt(p, op, rk, vs[k], vks ? vks[k] : 0, v); v = e.v;
        r.i[k] = e.i1; r.i2[k] = e.i2; r.vo[k] = e.vo; r.va[k] = e.v - e.c; r.vgk[k] = op.vg + op.c + vs[k] - e.c; r.va2[k] = e.va2; r.vg2[k] = e.vg2;
        mi += e.i1 / N; mo += e.vo / N; ma += (e.v - e.c) / N;
      }
      var di = mi - op.ia, dv = mo - op.vc; op.va = ma;
      if (!dc || (Math.abs(di) <= tol * op0.ia && Math.abs(dv) <= tol * p.vb)) break;
      op.ia += ki * di; op.vc += kv * dv; op.c = rkd * (op.ia - op0.ia); op.vg = g0 - op.c;
    }
    r.op = op; r.passes = pass + 1;
    return r;
  }

  // ------------------------------------------------------------------ harmonics
  function spectrum(x, M) {
    var N = x.length, out = [], T = tables(N);
    M = M || 9;
    for (var m = 0; m <= M; m++) {
      var c = 0, s = 0;
      if (m <= 9) { var cm = T.cm[m], sm = T.sm[m]; for (var k = 0; k < N; k++) { c += x[k] * cm[k]; s += x[k] * sm[k]; } }
      else for (var k2 = 0; k2 < N; k2++) { var a = TAU * m * k2 / N; c += x[k2] * Math.cos(a); s += x[k2] * Math.sin(a); }
      out.push(m === 0 ? c / N : 2 * Math.sqrt(c * c + s * s) / N);
    }
    return out;
  }

  // amplitude and phase of harmonic m: x[k] ~ amp * cos(2 pi m k / N + phase)
  function harmonic(x, m) {
    var N = x.length, c = 0, s = 0;
    for (var k = 0; k < N; k++) { var a = TAU * m * k / N; c += x[k] * Math.cos(a); s += x[k] * Math.sin(a); }
    return { amp: 2 * Math.sqrt(c * c + s * s) / N, phase: Math.atan2(-s, c) };
  }

  function distortion(x) {
    var a = spectrum(x, 9), f = a[1], sq = 0;
    for (var m = 2; m <= 9; m++) sq += a[m] * a[m];
    var r = { dc: a[0], fund: f, harmonics: a.slice(1).map(function (v) { return f > 0 ? v / f : 0; }) };
    r.h2 = r.harmonics[1]; r.h3 = r.harmonics[2]; r.thd = f > 0 ? Math.sqrt(sq) / f : 0;
    return r;
  }

  function cosSamples(amp, N) {
    var v = new Array(N), cs = tables(N).cos;
    for (var k = 0; k < N; k++) v[k] = amp * cs[k];
    return v;
  }

  // one stage driven with a sine of peak vpk on its grid: plate-current waveform and its harmonics, about the average
  // point its DC path moves to (dc, #20; a sheet's fixed bias into a transformer when not given; false: the load line
  // through the zero-signal point, as a sheet's graphical rating draws it). d.op is that point.
  function stageDrive(p, op, R, rk, vpk, N, dc) {
    N = N || 64;
    var vs = new Array(N), cs = tables(N).cos, imin = Infinity, imax = -Infinity;
    for (var k = 0; k < N; k++) vs[k] = vpk * cs[k];
    var sp = shiftedPoint(p, op, R, rk, vs, dc === false ? null : dc || FIXED_DC), i = sp.i;
    for (var k2 = 0; k2 < N; k2++) { if (i[k2] < imin) imin = i[k2]; if (sp.i2 && sp.i2[k2] < imin) imin = sp.i2[k2]; if (i[k2] > imax) imax = i[k2]; }
    // E24: a pair's output is not its lower current: its volts, turned round to read as a current through 1 ohm
    if (sp.vo) i = sp.vo.map(function (v) { return sp.op.vc - v; });
    var d = distortion(i);
    d.p = d.fund * d.fund * (sp.vo ? 1 / p.RL : R) / 2; d.imin = imin; d.imax = imax; d.samples = i; d.op = sp.op;
    return d;
  }

  // grid drive (peak) that gives power pTarget in R; vmax when even vmax gives less.
  // The root is found on the square root of the power, which is close to linear in the drive.
  function driveForPower(p, op, R, rk, pTarget, vmax, N, dc) {
    var rt = Math.sqrt(pTarget), ftop = Math.sqrt(stageDrive(p, op, R, rk, vmax, N, dc).p) - rt;
    if (!(ftop > 0)) return vmax;
    return illinois(function (vp) { return Math.sqrt(stageDrive(p, op, R, rk, vp, N, dc).p) - rt; }, 0, vmax, -rt, ftop, 1e-12 * vmax);
  }

  // grid drive (peak) at which a distortion measure ('h2' or 'thd', a fraction) reaches h; vmax when even vmax gives less.
  // 1930s sheets rate "undistorted power output" (U.P.O.) at 5 % second harmonic, German sheets at 5 % total
  // distortion (k, d tot): neither is the full grid swing.
  function driveForDistortion(p, op, R, rk, key, h, vmax, N, dc) {
    var lo = 0.02 * vmax, f = function (vp) { return stageDrive(p, op, R, rk, vp, N, dc)[key] - h; };
    var ftop = f(vmax), flo = f(lo);
    if (!(ftop > 0)) return vmax;
    if (!(flo < 0)) return lo;
    return illinois(f, lo, vmax, flo, ftop, 1e-9 * vmax);
  }

  // the drive a datasheet row is rated at: a stated power (at_p_w), the point where the second harmonic
  // reaches a stated level (at_h2_pct) or total distortion does (at_thd_pct), else the grid swung to its bias,
  // or to a stated part of it (drive, 0.5 for half the full-drive peak)
  /* How a row's figures were made decides how the bench reproduces them (#20). A row marked graphical was worked out
     on the sheet's plate family: the load line drawn through the zero-signal point and the currents read off it (the
     three-point method of the American tube manuals, whose "typical operation" tables, U.P.O. included, were made
     this way), so the bench does the same (false). Every other row was measured on a valve in a fixed-bias stage into
     a transformer, whose average point moves under drive (FIXED_DC): the 300B's harmonics in dB, the 45's curves
     against load, German power at a stated total distortion. Swept on the sheets of the day: the U.P.O. rows fit to
     5.7 % in power the graphical way and 8.3 % the circuit's way, and the 2A3's stated 5 % second harmonic comes back
     as 4.7 % the graphical way and 3.9 % the circuit's; the measured rows fit to 2.1 % in power the circuit's way and
     5.2 % the graphical way, the 300B's harmonics to 0.8 dB (second) and 2.3 dB (third) against 1.9 and 4.1. */
  function rowPath(L) { return L.graphical ? false : FIXED_DC; }
  function largeDrive(p, L, N) {
    var op = { va: L.va, vg: L.vg, ia: (L.ia_mA != null ? L.ia_mA / 1e3 : plateCurrent(p, L.va, L.vg)) }, dc = rowPath(L);
    var v = Math.abs(L.vg) * (L.drive != null ? L.drive : 1);
    if (L.at_p_w != null) v = driveForPower(p, op, L.rl, 0, L.at_p_w, Math.abs(L.vg) * 1.3, N, dc);
    else if (L.at_h2_pct != null) v = driveForDistortion(p, op, L.rl, 0, 'h2', L.at_h2_pct / 100, Math.abs(L.vg), N, dc);
    else if (L.at_thd_pct != null) v = driveForDistortion(p, op, L.rl, 0, 'thd', L.at_thd_pct / 100, Math.abs(L.vg), N, dc);
    var d = stageDrive(p, op, L.rl, 0, v, N, dc);
    d.vpk = v;
    return d;
  }

  // a sheet's own rule for part drive (Western Electric's, for the 300B): each row at full drive gives rows at the
  // stated parts of it, with power down as the square of the drive, the second harmonic up 20 log10 and the third
  // up 40 log10 of the drive's inverse, in dB below the fundamental. They are the sheet's arithmetic, marked derived,
  // and they count in a fit by the declared weight. Without a rule the sheet's rows come back as they are.
  function largeRows(ds) {
    var rows = ds.large || [], pd = ds.part_drive;
    if (!pd) return rows;
    var out = [];
    rows.forEach(function (L) {
      var rated = L.at_p_w != null || L.at_h2_pct != null || L.at_thd_pct != null;
      out.push(rated ? L : Object.assign({}, L, { drive: 1 }));
      if (rated) return;
      pd.levels.forEach(function (k) {
        var r = Object.assign({}, L, { drive: k, derived: true, weight: pd.weight != null ? pd.weight : 1 });
        if (L.p_w != null) r.p_w = L.p_w * k * k;
        if (L.h2_db != null) r.h2_db = L.h2_db + 20 * Math.log10(1 / k);
        if (L.h3_db != null) r.h3_db = L.h3_db + 40 * Math.log10(1 / k);
        delete r.h2_pct; delete r.h3_pct;
        out.push(r);
      });
    });
    return out;
  }

  function dbBelow(ratio) { return ratio > 0 ? -20 * Math.log10(ratio) : Infinity; }
  function fromDbBelow(db) { return Math.pow(10, -db / 20); }

  // ------------------------------------------------------------------ fitting a tube to its datasheet
  function nelderMead(f, x0, steps, iters) {
    var n = x0.length, pts = [x0.slice()], vals = [f(x0)], i, j;
    for (i = 0; i < n; i++) { var x = x0.slice(); x[i] += steps[i]; pts.push(x); vals.push(f(x)); }
    for (var it = 0; it < iters; it++) {
      var order = vals.map(function (v, k) { return k; }).sort(function (a, b) { return vals[a] - vals[b]; });
      pts = order.map(function (k) { return pts[k]; }); vals = order.map(function (k) { return vals[k]; });
      if (Math.abs(vals[n] - vals[0]) < 1e-10 * (1 + Math.abs(vals[0]))) break;
      var c = new Array(n).fill(0);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) c[j] += pts[i][j] / n;
      var xr = c.map(function (v, k) { return v + (v - pts[n][k]); }), fr = f(xr);
      if (fr < vals[0]) {
        var xe = c.map(function (v, k) { return v + 2 * (v - pts[n][k]); }), fe = f(xe);
        if (fe < fr) { pts[n] = xe; vals[n] = fe; } else { pts[n] = xr; vals[n] = fr; }
      } else if (fr < vals[n - 1]) { pts[n] = xr; vals[n] = fr; }
      else {
        var xc = c.map(function (v, k) { return v + 0.5 * (pts[n][k] - v); }), fc = f(xc);
        if (fc < vals[n]) { pts[n] = xc; vals[n] = fc; }
        else {
          for (i = 1; i <= n; i++) { pts[i] = pts[i].map(function (v, k) { return pts[0][k] + 0.5 * (v - pts[0][k]); }); vals[i] = f(pts[i]); }
        }
      }
    }
    var best = 0; for (i = 1; i <= n; i++) if (vals[i] < vals[best]) best = i;
    return { x: pts[best], f: vals[best] };
  }

  function unpack(x) { return { mu: x[0], ex: x[1], kg1: Math.exp(x[2]), kp: Math.exp(x[3]), kvb: Math.exp(x[4]) }; }

  // how far a valve's fit may be from its sheet, in per cent on average, before its record has to say why (datasheet.fit_note)
  var BANDS = { current: 5, power: 12 };

  // datasheet rows -> list of comparisons between the sheet and a model
  function compare(t, p, which) {
    var ds = t.datasheet, rows = [];
    if (p.law === 'pentode') return comparePentode(t, p, which);
    (ds.points || []).forEach(function (pt) {
      if (which && pt.use !== which && which !== 'all') return;
      var s = slopes(p, pt.va, pt.vg);
      rows.push({ kind: 'current', use: pt.use, at: pt, sheet: pt.ia_mA, model: s.ia * 1e3, unit: 'mA' });
      if (pt.mu != null) rows.push({ kind: 'mu', use: pt.use, at: pt, sheet: pt.mu, model: s.mu, unit: '' });
      if (pt.ra != null) rows.push({ kind: 'ra', use: pt.use, at: pt, sheet: pt.ra, model: s.ra, unit: 'ohm' });
      if (pt.gm_mAV != null) rows.push({ kind: 'gm', use: pt.use, at: pt, sheet: pt.gm_mAV, model: s.gm * 1e3, unit: 'mA/V' });
    });
    largeRows(ds).forEach(function (L) {
      if (which && L.use !== which && which !== 'all') return;
      var d = largeDrive(p, L, 64);
      if (L.p_w != null) rows.push({ kind: 'power', use: L.use, at: L, sheet: L.p_w, model: d.p, unit: 'W' });
      if (L.h2_db != null) rows.push({ kind: 'h2', use: L.use, at: L, sheet: L.h2_db, model: dbBelow(d.h2), unit: 'dB below' });
      if (L.h3_db != null) rows.push({ kind: 'h3', use: L.use, at: L, sheet: L.h3_db, model: dbBelow(d.h3), unit: 'dB below' });
      if (L.h2_pct != null && L.at_h2_pct == null) rows.push({ kind: 'h2', use: L.use, at: L, sheet: L.h2_pct, model: d.h2 * 100, unit: '%' });
      if (L.h3_pct != null) rows.push({ kind: 'h3', use: L.use, at: L, sheet: L.h3_pct, model: d.h3 * 100, unit: '%' });
    });
    rows.forEach(function (r) {
      r.err = r.unit === 'dB below' ? r.model - r.sheet : (r.model - r.sheet) / r.sheet;
    });
    return rows;
  }

  // a pentode's rows against its model: the static points (plate and screen current, gm, ra, µg2g1) and the sheet's
  // amplifier rows (cathode current, gain, and the output at the row's distortion), each row fitted or held out
  function comparePentode(t, p, which) {
    var ds = t.datasheet, rows = [], keep = function (u) { return !which || which === 'all' || u === which; };
    (ds.points || []).forEach(function (pt) {
      if (!keep(pt.use)) return;
      var q = Object.assign({}, p, { vg2: pt.vg2 }), s = slopes(q, pt.va, pt.vg), hg = 0.01, hs = 0.05;
      rows.push({ kind: 'current', use: pt.use, at: pt, sheet: pt.ia_mA, model: s.ia * 1e3, unit: 'mA' });
      if (pt.ig2_mA != null) rows.push({ kind: 'screen', use: pt.use, at: pt, sheet: pt.ig2_mA, model: screenCurrent(p, pt.vg, pt.vg2) * 1e3, unit: 'mA' });
      if (pt.mu_g2g1 != null) {
        var dg1 = (pentodePlate(p, pt.va, pt.vg + hg, pt.vg2) - pentodePlate(p, pt.va, pt.vg - hg, pt.vg2)) / (2 * hg);
        var dg2 = (pentodePlate(p, pt.va, pt.vg, pt.vg2 + hs) - pentodePlate(p, pt.va, pt.vg, pt.vg2 - hs)) / (2 * hs);
        rows.push({ kind: 'mu', use: pt.use, at: pt, sheet: pt.mu_g2g1, model: dg1 / dg2, unit: '' });
      }
      if (pt.ra != null) rows.push({ kind: 'ra', use: pt.use, at: pt, sheet: pt.ra, model: s.ra, unit: 'ohm' });
      if (pt.gm_mAV != null) rows.push({ kind: 'gm', use: pt.use, at: pt, sheet: pt.gm_mAV, model: s.gm * 1e3, unit: 'mA/V' });
    });
    (ds.stages || []).forEach(function (r) {
      if (!keep(r.use)) return;
      var m = pentodeRow(p, r, 64, true);
      rows.push({ kind: 'cathode', use: r.use, at: r, sheet: r.ik_mA, model: m ? m.ik * 1e3 : 0, unit: 'mA' });
      if (r.gain != null) rows.push({ kind: 'gain', use: r.use, at: r, sheet: r.gain, model: m ? m.gain : 0, unit: '' });
      if (r.vo_rms != null) rows.push({ kind: 'output', use: r.use, at: r, sheet: r.vo_rms, model: m ? m.vo_rms : 0, unit: 'V' });
    });
    rows.forEach(function (r) { r.err = (r.model - r.sheet) / r.sheet; });
    return rows;
  }

  function unpackPentode(x, vg2) { return { law: 'pentode', mu: x[0], ex: x[1], kg1: Math.exp(x[2]), kp: Math.exp(x[3]), kvb: Math.exp(x[4]), kg2: Math.exp(x[5]), vg2: vg2 }; }

  // Koren's pentode fitted to the points and the amplifier rows marked use:'fit': currents, gm, ra, µg2g1, and the
  // rows' cathode current, gain and output at their distortion. The sheet's typical screen voltage stays with the
  // model for drawing its curves.
  function fitPentode(t, opts) {
    opts = opts || {};
    var ds = t.datasheet, isFit = function (r) { return r.use === 'fit'; };
    var pts = (ds.points || []).filter(isFit), rows = (ds.stages || []).filter(isFit), r0 = pts[0] || ds.points[0];
    var muD = ds.mu || r0.mu_g2g1 || 30, vg2T = ds.vg2 || r0.vg2, sq = function (v) { return v * v; };
    var prior = ds.prior || {}, exP = prior.ex != null ? prior.ex : 1.35, exS = prior.ex_sd || 0.2, N = opts.samples || 32;
    var kpP = Math.log(prior.kp || 200), kvbP = Math.log(prior.kvb || 20);
    function cost(x) {
      var p = unpackPentode(x, vg2T);
      if (!(p.mu > 1 && p.ex > 1.0 && p.ex < 2.2)) return 1e12;
      var c = 0;
      pts.forEach(function (r) {
        var q = Object.assign({}, p, { vg2: r.vg2 }), s = slopes(q, r.va, r.vg);
        if (!(s.ia > 0)) { c += 1e4; return; }
        c += sq(Math.log(s.ia * 1e3 / r.ia_mA) / 0.04);
        if (r.ig2_mA != null) { var i2 = screenCurrent(p, r.vg, r.vg2); c += i2 > 0 ? sq(Math.log(i2 * 1e3 / r.ig2_mA) / 0.08) : 1e4; }
        if (r.gm_mAV != null) c += sq((s.gm * 1e3 - r.gm_mAV) / (0.06 * r.gm_mAV));
        if (r.ra != null) c += sq(Math.log(s.ra / r.ra) / 0.25);           // the sheet's ra is approximate
      });
      rows.forEach(function (r) {
        var m = pentodeRow(p, r, N, r.vo_rms != null);
        if (!m || !(m.ik > 0) || !(m.gain > 0)) { c += 1e4; return; }
        c += sq(Math.log(m.ik * 1e3 / r.ik_mA) / 0.05);
        if (r.gain != null) c += sq(Math.log(m.gain / r.gain) / 0.05);
        if (r.vo_rms != null) c += m.vo_rms > 0 ? sq(Math.log(m.vo_rms / r.vo_rms) / 0.10) : 1e4;
      });
      c += sq((p.mu - muD) / (0.10 * muD)) + sq((p.ex - exP) / exS) + sq((x[3] - kpP) / 1.5) + sq((x[4] - kvbP) / 1.5);
      return c;
    }
    // start: the sheet's point with a sharp cut-off, E1 ~ Vg2/mu + Vg1
    var e1 = Math.max(0.3, r0.vg2 / muD + r0.vg), at = Math.atan(r0.va / 20);
    var kg1 = 2 * Math.pow(e1, exP) * at / (r0.ia_mA / 1e3), kg2 = r0.ig2_mA ? Math.pow(e1, exP) / (r0.ig2_mA / 1e3) : 5 * kg1 / (2 * at);
    var x0 = [muD, exP, Math.log(kg1), kpP, kvbP, Math.log(kg2)], best = null;
    for (var round = 0; round < (opts.rounds || 3); round++) {
      var res = nelderMead(cost, best ? best.x : x0, [0.05 * muD, 0.08, 0.3, 0.5, 0.5, 0.3], opts.iters || 1500);
      if (!best || res.f < best.f) best = res;
    }
    var p = unpackPentode(best.x, vg2T), o = round5(p);
    o.law = 'pentode'; o.vg2 = vg2T;
    return { params: o, cost: best.f, rows: compare(t, p, 'all') };
  }

  // fit Koren parameters to the rows marked use:'fit'; rows marked use:'check' are left out and reported
  function fitTube(t, opts) {
    opts = opts || {};
    if ((t.datasheet || {}).law === 'pentode') return fitPentode(t, opts);
    var ds = t.datasheet, pts = (ds.points || []).filter(function (r) { return r.use === 'fit'; });
    var large = largeRows(ds).filter(function (r) { return r.use === 'fit'; });
    // the mu prior: the sheet's, else a point's, else gm x ra at a point (the small-signal identity), else 10
    var muD = ds.mu || pts.reduce(function (a, r) { return r.mu ? a.concat(r.mu) : a; }, [])[0] ||
      pts.reduce(function (a, r) { return r.ra && r.gm_mAV ? a.concat(r.ra * r.gm_mAV / 1e3) : a; }, [])[0] || 10;
    var prior = ds.prior || {};
    var exP = prior.ex != null ? prior.ex : 1.4, exS = prior.ex_sd || 0.15;
    var kpP = Math.log(prior.kp || 12 * muD), kpS = prior.kp_sd || 1.0;
    var kvbP = Math.log(prior.kvb || 300), kvbS = prior.kvb_sd || 1.5;
    var N = opts.samples || 32;

    function cost(x) {
      var p = unpack(x);
      if (!(p.mu > 0.2 && p.ex > 1.0 && p.ex < 2.2)) return 1e12;
      var c = 0;
      pts.forEach(function (r) {
        var s = slopes(p, r.va, r.vg);
        if (!(s.ia > 0)) { c += 1e4; return; }
        c += Math.pow(Math.log(s.ia * 1e3 / r.ia_mA) / 0.04, 2);
        if (r.mu != null) c += Math.pow((s.mu - r.mu) / (0.04 * r.mu), 2);
        if (r.ra != null) c += Math.pow((s.ra - r.ra) / (0.06 * r.ra), 2);
        if (r.gm_mAV != null) c += Math.pow((s.gm * 1e3 - r.gm_mAV) / (0.06 * r.gm_mAV), 2);
      });
      large.forEach(function (L) {
        var d = largeDrive(p, L, N), w = L.weight != null ? L.weight : 1, cl = 0;
        if (L.p_w != null) cl += Math.pow(Math.log(d.p / L.p_w) / 0.06, 2);
        if (L.h2_db != null) cl += Math.pow((dbBelow(d.h2) - L.h2_db) / 1.5, 2);
        if (L.h3_db != null) cl += Math.pow((dbBelow(d.h3) - L.h3_db) / 3, 2);
        if (L.h2_pct != null && L.at_h2_pct == null) cl += Math.pow((dbBelow(d.h2) - dbBelow(L.h2_pct / 100)) / 1.0, 2);
        if (L.h3_pct != null) cl += Math.pow((dbBelow(d.h3) - dbBelow(L.h3_pct / 100)) / 2.5, 2);
        c += w * cl;
      });
      c += Math.pow((p.mu - muD) / (0.15 * muD), 2);
      c += Math.pow((p.ex - exP) / exS, 2) + Math.pow((x[3] - kpP) / kpS, 2) + Math.pow((x[4] - kvbP) / kvbS, 2);
      return c;
    }

    // start: kg1 from the first fit point, with E1 ~ Va/mu + Vg
    var r0 = pts[0] || (ds.points || [])[0];
    var e1 = Math.max(0.5, r0.va / muD + r0.vg);
    var x0 = [muD, exP, Math.log(2 * Math.pow(e1, exP) / (r0.ia_mA / 1e3)), kpP, kvbP];
    var best = null;
    for (var round = 0; round < (opts.rounds || 3); round++) {
      var start = best ? best.x : x0;
      var res = nelderMead(cost, start, [0.05 * muD, 0.08, 0.3, 0.4, 0.6], opts.iters || 1500);
      if (!best || res.f < best.f) best = res;
    }
    var p = unpack(best.x);
    return { params: round5(p), cost: best.f, rows: compare(t, p, 'all') };
  }

  function round5(p) {
    var o = {}; Object.keys(p).forEach(function (k) { o[k] = typeof p[k] === 'number' ? Number(p[k].toPrecision(6)) : p[k]; }); return o;
  }

  // ------------------------------------------------------------------ one stage, small signal
  // stage = { tube, op:{va, vg, ia}, rk_ac, load:{kind, ...}, rNext }  (all SI)
  function acLoad(st) {
    var L = st.load, rn = st.rNext;
    switch (L.kind) {
      case 'transformer': return (L.rp || 0) + L.ratio * L.ratio * (par(L.damping, rn) + (L.rs || 0));
      case 'resistor': return par(L.r, rn);
      case 'ccs': return par(L.r_dyn || 1e6, rn);
      case 'mu-follower': return L.r_dyn || 1e6;
      case 'choke': return parX(feedZ(st), rn);
      case 'cathode': return 0;                      // E23: a cathode follower: nothing on the plate, all of it in the cathode
      case 'srpp': return st.pair.R;                 // E24: r2 and the valve on top, with what follows
      default: throw new Error('unknown load kind ' + L.kind);
    }
  }

  // a plate load by itself, at 1 kHz: what holds the standing current
  function feedZ(st) { var L = st.load; return L.kind === 'ccs' || L.kind === 'mu-follower' ? L.r_dyn || 1e6 : L.kind === 'resistor' ? L.r : L.kind === 'choke' ? TAU * 1000 * (L.l || 100) : 1e6; }

  function par(a, b) {
    if (a == null || !isFinite(a)) return b; if (b == null || !isFinite(b)) return a;
    return a * b / (a + b);
  }
  // a reactance beside a resistance: their currents are a quarter cycle apart, so they add like a right angle's sides
  function parX(x, r) { return r == null || !isFinite(r) ? x : x * r / Math.hypot(x, r); }

  // voltage at the next element, per volt of plate signal current change (signed: inverting)
  function transfer(st) { return plateTransfer(st) * (st.step || 1); }   // for a pair on an open cathode only its sign is used
  function plateTransfer(st) {
    var L = st.load, rn = st.rNext;
    if (st.toK) return -(st.R + rkOf(st));           // E25: across the valve itself, plate to cathode
    if (L.kind === 'cathode') return rkOf(st);       // E23: taken from the cathode, which follows the grid
    if (L.kind === 'srpp') return -(st.pair.out === 'plate' ? st.pair.R : st.pair.R - st.pair.r2);   // E24
    if (L.kind === 'transformer') {
      var zs = par(L.damping, rn);
      return (L.invert ? 1 : -1) * L.ratio * zs;   // v_next = -di * n * zs; invert: secondary wired the other way round
    }
    return -acLoad(st);
  }

  function outputImpedance(st, s) {
    var z = plateZ(st, s), c = paraOf(st);
    return c ? par((z + (c.rp || 0)) / (c.ratio * c.ratio) + (c.rs || 0), c.rsh) : z;   // E25: through the parafeed transformer
  }
  // the same before a parafeed transformer: what the plate (or the cathode, or the board's terminal) shows
  function plateZ(st, s) {
    // E25: returned to the cathode, the resistor there (toK) helps the valve hold the voltage across itself
    if (st.toK) return st.load.kind === 'choke' ? s.ra : 1 / (1 / s.ra + (1 + s.gm * st.toK) / (feedZ(st) + st.toK));
    var L = st.load, rae = s.ra + (s.mu + 1) * (st.rk_ac || 0);
    // E19: a volt on this plate comes back to its own grid through the tap and the driver, loopK of it
    if (st.loopK) rae /= 1 + s.mu * st.loopK;
    switch (L.kind) {
      case 'transformer': return par((rae + (L.rp || 0)) / (L.ratio * L.ratio) + (L.rs || 0), L.damping);
      case 'resistor': return par(rae, L.r);
      case 'ccs': return par(rae, L.r_dyn || 1e6);
      case 'mu-follower': return L.rout != null ? L.rout : 50;
      case 'choke': return rae;
      case 'cathode': return par(s.ra / (s.mu + 1), st.rkd);   // E23
      case 'srpp': return st.pair.zo;                // E24
      default: return rae;
    }
  }

  // ------------------------------------------------------------------ whole amplifier
  /* chain = {
       stages: [ { kind:'triode', tube:<model params>, limits, va, ia, rk_ac, load:{...}, cathode, rIn },
                 { kind:'follower', gain, rout, rIn, ia } ],
       load: { ohms, kind:'headphone'|'speaker'|'line' } }
     Each stage's rNext is the input resistance of the next stage, or the final load. */
  // E18: a stage whose plate is wired straight to the next grid
  function isDirect(s) { return !!(s && s.couple && s.couple.direct); }
  // the DC a prepared stage hands to a grid wired to it: its plate's, or its cathode's where the signal leaves there (E23)
  function outDC(s) { return s.load && s.load.kind === 'cathode' ? s.vk : (s.pair ? s.pair.vo : s.va) + s.vk; }
  /* What a stage drives: the next stage's input, its own figure or else the grid leak after the coupling capacitor;
     after the last stage the load, with any resistor after the output capacitor across it. The mid-band load and the
     low-frequency corner both take it from here (E11: the netlist round trip found the mid-band load without them). */
  /* E25: parafeed. The plate load holds the standing current (a current source, a choke, a resistor or the valve on top of
     an SRPP) and a capacitor passes the signal to a transformer that carries no DC, with its cold end on ground or back on
     the cathode. In the band the plate sees the transformer's copper and its reflected load beside the plate load; at the
     bottom the capacitor and the primary's inductance resonate, which can leave a hump there (paraFit below). */
  function paraOf(s) { return s && s.couple && s.couple.para ? s.couple : null; }
  function paraSec(chain, i) { var c = chain.stages[i].couple, nx = chain.stages[i + 1]; return par(c.rsh, nx ? (nx.rIn != null ? nx.rIn : 1e9) : chain.load.ohms); }
  function rAfterStage(chain, i) {
    var st = chain.stages, c = st[i].couple, rg = c && c.c_uF && c.rg ? c.rg : null;
    if (paraOf(st[i])) return (c.rp || 0) + c.ratio * c.ratio * ((c.rs || 0) + paraSec(chain, i));
    if (i + 1 < st.length) return st[i + 1].rIn != null ? st[i + 1].rIn : rg || 1e9;
    return rg ? par(rg, chain.load.ohms) : chain.load.ohms;
  }
  function prepare(chain) {
    var st = chain.stages;
    for (var i = 0; i < st.length; i++) {
      var s = st[i];
      s.rNext = rAfterStage(chain, i);
      // E25: the share of the plate's signal that comes out of a parafeed transformer
      var pf = paraOf(s), z2 = pf ? paraSec(chain, i) : 0; s.step = pf ? pf.ratio * z2 / s.rNext : 1;
      if (s.kind === 'triode') {
        if (s.vg == null) s.vg = gridFor(s.tube, s.va, s.ia);
        if (s.vg == null) throw new Error('stage ' + (i + 1) + ': ' + (s.ia * 1e3).toFixed(1) + ' mA at ' + s.va + ' V needs a positive grid');
        s.op = { va: s.va, vg: s.vg, ia: s.ia };
        // a pentode's screen current flows in the cathode too (E8): it sets the bias with the plate's, and in an
        // unbypassed resistor its signal adds feedback, taken as the resistor scaled by 1 + gm(screen)/gm(plate)
        s.ig2 = screenCurrent(s.tube, s.vg); s.ik = s.ia + s.ig2;
        // E18: a grid wired straight to the plate before it sits at that plate's voltage above ground
        var pr = st[i - 1];
        // E22: a grid leak that returns to a voltage holds the grid there
        s.vin = pr && pr.kind === 'triode' && isDirect(pr) ? outDC(pr) : pr && pr.couple && pr.couple.lift || 0; s.vk = cathodeV(s);
        if (s.rkRaw !== undefined) s.rk_ac = s.rkRaw;   // as the design gives it, before a parafeed return took its share (E25)
        if (s.rk_auto) s.rk_ac = s.vk / s.ik;   // unbypassed cathode resistor that sets this bias
        // E23: a cathode follower's whole load is in its cathode: the resistor there (rkd) and what it drives, side by side
        if (s.load.kind === 'cathode') { if (s.rk0 === undefined) s.rk0 = s.rk_auto ? null : s.rk_ac || null; s.rkd = s.rk0 || s.vk / s.ik; s.rk_ac = par(s.rkd, s.rNext); }
        // E24: the valve on top, at the plate voltage it needs to pass the same current
        if (s.load.kind === 'srpp') {
          s.pair = makePair(s.tube, s.load.tube || s.tube, s.op, s.load.r2, s.load.out, s.rNext, rkOf(s), !!pf && pf.to === 'cathode');
          if (!s.pair) throw new Error('stage ' + (i + 1) + ': the valve on top cannot pass ' + (s.ia * 1e3).toFixed(1) + ' mA with ' + (s.ia * s.load.r2).toFixed(1) + ' V of bias');
        }
        s.R = acLoad(s); s.toK = 0;
        /* E25: a parafeed transformer returned to the cathode hangs across the valve: its current goes round without the
           cathode resistor, which is left with what the plate load draws. The valve then sees that load beside the other
           and rk together, and only a share of rk works against its grid */
        if (pf && pf.to === 'cathode' && !s.pair && s.rk_ac > 0) {
          if (!s.rk_auto && s.rkRaw === undefined) s.rkRaw = s.rk_ac;
          s.toK = s.rk_ac;
          if (s.load.kind === 'choke') s.rk_ac = 0;   // the little it draws is a quarter cycle away, and so is what the resistor makes of it
          else { var zf = feedZ(s) + s.rk_ac, Rv = par(s.rNext, zf); s.rk_ac = Rv * s.rk_ac / zf; s.R = Rv - s.rk_ac; }
        }
        // fixed: { mu, ra } replaces the model's slopes (used to check hand calculations that assume them)
        s.small = s.fixed ? { ia: s.ia, mu: s.fixed.mu, ra: s.fixed.ra, gm: s.fixed.mu / s.fixed.ra } : slopes(s.tube, s.va, s.vg);
        s.rkScale = 1;
        if (s.ig2 > 0 && s.small.gm > 0) {
          var hs = 0.005 * Math.max(1, Math.abs(s.vg)), gm2 = (screenCurrent(s.tube, s.vg + hs) - screenCurrent(s.tube, s.vg - hs)) / (2 * hs);
          // E30: a screen held to ground, not to the cathode, works against the cathode's signal too, 1/µ as hard as the grid
          s.gm2 = gm2; s.rkScale = (1 + gm2 / s.small.gm) * (s.screen && s.screen.to === 'ground' ? 1 + 1 / s.tube.mu : 1);
        }
        s.dc = dcPath(s);
      }
    }
    for (var j = 0; j < st.length; j++) closeLoop(st, j);
    return chain;
  }
  /* E19. A driver whose plate load hangs from a tap on the next stage's transformer (tap: the share of its primary between
     the supply and the tap), not from the supply itself. The tap swings with that stage's plate, against the grid the
     driver works, so the two stages share a local loop: per volt on that grid the plate gives ap, the tap takes its share,
     and the driver hands gTop of it back. loop is the return ratio T: gain, distortion and hum inside it fall by 1 + T. */
  function closeLoop(st, i) {
    var d = st[i], o = st[i + 1]; d.loop = 0; if (o) o.loopK = 0;
    if (!(d.tap > 0) || d.kind !== 'triode' || d.pair || !o || o.kind !== 'triode' || o.load.kind !== 'transformer') return;
    var rae = d.small.ra + (d.small.mu + 1) * rkOf(d), gTop = (d.load.kind === 'transformer' ? transfer(d) : topShare(d) * rae) / (rae + d.R);
    var ap = -o.small.mu * o.R / (o.small.ra + (o.small.mu + 1) * rkOf(o) + o.R);
    d.loop = -gTop * d.tap * ap; o.loopK = gTop * d.tap;
    if (1 + d.loop < 0.05) throw new Error('stage ' + (i + 1) + ': fed from the tap in phase with the signal, the two stages would latch. Turn the coupling transformer\'s secondary round.');
  }
  // how much of a signal on the far end of a plate load reaches the plate with the valve cut off (all of it, less what the next grid leak takes)
  function topShare(s) {
    var L = s.load, z = L.kind === 'resistor' ? L.r : L.kind === 'ccs' ? L.r_dyn || 1e6 : L.kind === 'choke' ? TAU * 1000 * (L.l || 100) : null;
    return z && s.rNext > 0 && isFinite(s.rNext) ? s.rNext / (z + s.rNext) : 1;
  }
  // what the loop leaves of anything put in at stage i's plate (the driver's or the output's): 1 outside it
  function loopCut(st, i) { var T = st[i] && st[i].loop || (i > 0 && st[i - 1].loop) || 0; return 1 / (1 + T); }

  // the unbypassed cathode resistance the plate current sees: a pentode's screen current adds to it (rkScale, E8)
  function rkOf(s) { return (s.rk_ac || 0) * (s.rkScale || 1); }

  function stageGain(s) {
    if (s.kind === 'follower') return s.gain != null ? s.gain : 0.98;
    if (s.pair && s.pair.nodes) return s.pair.nodes.av * (s.step || 1);
    var m = s.small, rk = rkOf(s);
    var di = m.mu / (m.ra + (m.mu + 1) * rk + s.R);       // plate current per volt on the grid
    return di * transfer(s) / (1 + (s.loop || 0));        // and less by the loop a tap-fed driver sits in (E19)
  }

  // run a sine through the whole chain; returns waveforms per stage and the limits each stage met.
  // full: also keep every node's waveform (what trace() returns); noGrid: leave grid current out (E16), for the search
  // for the clip, which it cannot move while every limit is the grid at 0 V
  function simulate(chain, vinPk, N, full, noGrid) {
    N = N || 64;
    var v = cosSamples(vinPk * stepGain(chain), N), trace = [], dvg = 0, st = chain.stages;
    for (var si = 0; si < st.length; si++) {
      var r = st[si].loop ? runLoop(chain, si, v, dvg, N, full, noGrid) : [runStage(chain, si, v, dvg, N, full, noGrid)], l = r[r.length - 1];
      for (var q = 0; q < r.length; q++) trace.push(r[q].rec);
      v = l.out; dvg = l.dvg; si += r.length - 1;
    }
    var d = distortion(v);
    return { out: v, dist: d, trace: trace, voutPk: d.fund };
  }
  /* One stage under the grid samples v. din: how far its grid's own DC has moved (E18: the mean of the plate it is wired
     to); top: the signal on the far end of its plate load, where that is a moving tap and not a quiet supply (E19).
     Returns { rec, out, dvg }: its record, what it hands on, and how far its plate's mean has moved for a wired grid. */
  function runStage(chain, si, v, din, N, full, noGrid, top) {
    var s = chain.stages[si], rec = { gridMax: -Infinity, gridMin: Infinity, iMin: Infinity, iMax: -Infinity, igPeak: 0 }, out = new Array(N), dvg = 0, k;
    if (full) { rec.vin = v.slice(); rec.vgk = new Array(N); rec.ia = new Array(N); rec.va = new Array(N); }
    if (s.kind === 'follower') {
      var g = s.gain != null ? s.gain : 0.98;
      for (k = 0; k < N; k++) out[k] = g * v[k];
      rec.out = out;
      return { rec: rec, out: out, dvg: 0 };
    }
    // a load whose far end moves up by th is a cathode and a grid that both move down by it: the valve sees the same
    var th = null, vs = v, lift = null;
    if (top) {
      var share = s.load.kind === 'transformer' ? 1 : topShare(s);
      th = top.map(function (x) { return share * x; }); vs = v.map(function (x, n) { return x - th[n]; }); lift = th.map(function (x) { return -x; });
    }
    // the pivot its DC path moves to under this drive (#20), and the AC about it
    var tr = transfer(s), rk = rkOf(s), Rt = s.R + rk, sp = shiftedPoint(s.pair || s.tube, s.op, s.R, rk, vs, s.dc, lift, din), o = sp.op, drive = vs, vk = lift, ig = null;
    // E16: where the drive takes the grid past 0 V, its current loads the source, and through a coupling capacitor
    // it moves the bias down (blocking)
    if (!noGrid && pastZero(o, v, sp, rk)) {
      // rg: the grid leak a coupling capacitor charges through; rkx: the bypassed share of the cathode resistor
      var rs = gridSourceR(chain, si), rg = blockingR(chain, si), rkx = Math.max(0, (s.dc ? s.dc.rk : 0) - rk);
      var G = gridLoaded(s, rk, vs, rs, 0, rg, rkx, null, din, lift), M = 0;
      if ((rg !== 0 || rkx > 0) && G.mean > 0) {
        // the steady state: the mean grid current M that, with the grid rg M lower and the cathode rkx M higher, the
        // grid still draws. What it draws falls as M rises, so the mean with neither moved is past the root (behind a
        // transformer it rises, by less than M does, and the root lies further out).
        var f = function (m) { G = gridLoaded(s, rk, vs, rs, m, rg, rkx, G.o, din, lift); return G.mean - m; };
        var a = 0, fa = G.mean, b = fa, fb = f(b), n = 0;
        while (fb > 0 && n++ < 40) { a = b; fa = fb; b *= 2; fb = f(b); }
        M = fb === 0 ? b : illinois(f, a, b, fa, fb, 1e-4 * b);
        G = gridLoaded(s, rk, vs, rs, M, rg, rkx, G.o, din, lift);
      }
      sp = G.sp; o = G.o; drive = G.drive; vk = G.vk; ig = G.ig;
      rec.rs = rs; rec.blocking = Math.max(0, rg * M); rec.cathodeRise = (rk + rkx) * M;
      if (full) { rec.vsrc = v.slice(); rec.vin = drive.map(function (x, q) { return th ? x + th[q] : x; }); rec.ig = ig.slice(); }
    }
    rec.shift = o; rec.ip = sp.i;
    if (isDirect(s)) dvg = s.pair ? o.vc - s.pair.vo : (s.load.kind === 'cathode' ? 0 : o.va - s.op.va) + (s.dc ? s.dc.rk : 0) * (o.ia - s.op.ia);
    if (s.pair && full) { rec.i2 = sp.i2; rec.va2 = sp.va2; rec.vg2 = sp.vg2; }
    for (k = 0; k < N; k++) {
      var i = sp.i[k], vkk = vk ? vk[k] : 0, vgk = vgkOf(o, drive, sp, rk, vk, k);
      out[k] = (i - o.ia) * tr + (th && s.load.kind !== 'transformer' ? th[k] : 0);
      if (s.load.kind === 'cathode') out[k] += vkk;        // E23: a grid that draws current pushes it into the follower's load too
      if (s.pair) { out[k] = (sp.vo[k] - o.vc) * (s.step || 1); if (sp.i2[k] < rec.iMin) rec.iMin = sp.i2[k]; }   // E24: from both valves; either may cut off
      if (vgk > rec.gridMax) rec.gridMax = vgk; if (vgk < rec.gridMin) rec.gridMin = vgk;
      if (i < rec.iMin) rec.iMin = i; if (i > rec.iMax) rec.iMax = i;
      if (ig && ig[k] > rec.igPeak) rec.igPeak = ig[k];
      if (full) { rec.vgk[k] = vgk; rec.ia[k] = i; rec.va[k] = s.pair ? sp.va[k] : o.va - (i - o.ia) * Rt - vkk; }
    }
    rec.out = out;
    return { rec: rec, out: out, dvg: dvg };
  }
  /* E19: the tap-fed driver and the stage whose transformer feeds it, solved together. Sample by sample the tap's signal x
     must be the one the two stages make of it. Newton's step at each sample, from the slopes both valves have there,
     begun at the small-signal answer; what is left between passes is only the average points settling (#20). */
  function runLoop(chain, si, v, din, N, full, noGrid) {
    var s = chain.stages[si], nx = chain.stages[si + 1], x = new Array(N), m = new Array(N), a, b, k, pass;
    var ap = -nx.small.mu * nx.R / (nx.small.ra + (nx.small.mu + 1) * rkOf(nx) + nx.R), x1 = s.tap * ap * stageGain(s);
    var tr = transfer(s), dr = s.load.kind === 'transformer', share = dr ? 1 : topShare(s);
    // plate current's own resistance on a stage's load line at one sample: ra + (mu + 1) rk + R, with that sample's mu
    function at(st, rec, k) {
      var q = slopes(st.tube, rec.va[k], rec.vgk[k]); if (!(rec.ia[k] > 0) || !(q.ra > 0) || !isFinite(q.ra)) return null;
      return { mu: q.mu, rae: q.ra + (q.mu + 1) * rkOf(st) };
    }
    for (k = 0; k < N; k++) x[k] = x1 * v[k];
    for (pass = 0; pass < 24; pass++) {
      a = runStage(chain, si, v, din, N, true, noGrid, x); b = runStage(chain, si + 1, a.out, a.dvg, N, true, noGrid);
      var g = new Array(N), worst = 0, size = 0, ip = b.rec.ip, i0 = b.rec.shift.ia;
      for (k = 0; k < N; k++) { g[k] = -s.tap * (ip[k] - i0) * nx.R - x[k]; worst = Math.max(worst, Math.abs(g[k])); size = Math.max(size, Math.abs(x[k])); }
      if (!(worst > 1e-7 * size + 1e-12)) break;
      if (pass < 3) for (k = 0; k < N; k++) {
        var c1 = at(s, a.rec, k), c2 = at(nx, b.rec, k);
        // out per volt of the tap, then the tap's share of what the next plate makes of it
        var up = c1 ? (dr ? tr : share * c1.rae) / (c1.rae + s.R) : dr ? 0 : share, dn = c2 ? c2.mu * nx.R / (c2.rae + nx.R) : 0;
        m[k] = Math.max(0.2, 1 + s.tap * dn * up);
      }
      // a transformer hands on no average, so the tap's signal has none
      var mean = 0; for (k = 0; k < N; k++) { x[k] += g[k] / m[k]; mean += x[k] / N; }
      for (k = 0; k < N; k++) x[k] -= mean;
    }
    a.rec.top = x.slice(); a.rec.passes = pass + 1;
    return [a, b];
  }

  /* +1 when the second harmonic in x sits in phase with the fundamental (the positive half-cycle stretched),
     -1 when it is in anti-phase. An inverting stage turns +1 into -1, which is how two stages' second
     harmonics come to cancel. */
  function h2Sign(x) {
    var a = harmonic(x, 1), b = harmonic(x, 2);
    return Math.cos(b.phase - 2 * a.phase) >= 0 ? 1 : -1;
  }

  /* E10. Every node's waveform in one call (prepare or evaluate the chain first). For each stage: vin (the
     signal on its grid, about the bias), vgk (grid to cathode), ia (plate current), va (plate to cathode),
     out (what reaches the next element), each N samples over one cycle; and h2Sign, the sign of the second
     harmonic in its output as it arrives at the chain's output. The same code path as simulate(), so the
     nodes both return are identical. */
  function trace(chain, vinPk, N) {
    N = N || 64;
    var sim = simulate(chain, vinPk, N, true), st = chain.stages;
    var gs = st.map(function (s) { return stageGain(s) < 0 ? -1 : 1; });
    sim.trace.forEach(function (rec, i) {
      var sg = h2Sign(rec.out);
      for (var j = i + 1; j < st.length; j++) sg *= gs[j];
      rec.h2SignAtOutput = sg;
      var dd = distortion(rec.out);
      rec.h2 = dd.h2; rec.h3 = dd.h3; rec.peak = Math.max.apply(null, rec.out.map(Math.abs));
    });
    sim.N = N; sim.vinPk = vinPk; sim.h2Sign = h2Sign(sim.out);
    return sim;
  }

  /* E16: one stage under a drive v through rs with grid current, its mean taken as M: the grid rg M lower (blocking),
     the cathode rkx M higher. The pivot (#20) is found again on the loaded drive until it stays put (each pass moves it
     about a thirtieth of the pass before, so a move of 1e-7 leaves a few parts in a billion). from: a pivot to start
     at, the last one found for a nearby M. Returns the run, the grid's own signal, the cathode's lift and the grid
     current by sample, the current's mean and the grid's highest point. */
  function gridLoaded(s, rk, v, rs, M, rg, rkx, from, dvg, lift) {
    var gs = M ? v.map(function (x) { return x - rg * M; }) : v, vkm = M ? rkx * M : 0, sp = null, o = from, P = s.pair || s.tube;
    var at = function (n) { return vkm + (lift ? lift[n] : 0); };
    if (!o) { sp = shiftedPoint(P, s.op, s.R, rk, gs, s.dc, vkm || lift ? gs.map(function (x, n) { return at(n); }) : null, dvg); o = sp.op; }
    var drive = gs, vk = null, ig = null;
    for (var pass = 0; pass < 8; pass++) {
      var gd = gs.map(function (x, n) { return gridDrive(P, o, s.R, rk, x, rs, at(n)); });
      drive = gd.map(function (q) { return q.u; }); vk = gd.map(function (q) { return q.vk; }); ig = gd.map(function (q) { return q.ig; });
      sp = shiftedPoint(P, s.op, s.R, rk, drive, s.dc, vk, dvg);
      var still = Math.abs(sp.op.ia - o.ia) <= 1e-7 * s.op.ia && Math.abs(sp.op.va - o.va) <= 1e-7 * s.op.va && Math.abs(sp.op.vg - o.vg) <= 1e-7 * (1 + Math.abs(s.op.vg));
      o = sp.op;
      if (still) break;
    }
    var sum = 0, top = -Infinity;
    for (var k = 0; k < gs.length; k++) { sum += ig[k]; var x = vgkOf(o, drive, sp, rk, vk, k); if (x > top) top = x; }
    return { sp: sp, o: o, drive: drive, vk: vk, ig: ig, mean: sum / gs.length, vgkMax: top };
  }
  /* E34. A transformer between the source and the first grid, for gain without a valve: chain.source.step = { n (turns, up),
     rp and rs (copper, ohms), lp (primary inductance, H), ll (leakage, H, seen from the secondary), cs_pF (the windings' own
     capacitance, there too), rz with cz_pF (a resistor and a capacitor in series across the secondary, which damp the two),
     rg (what loads the secondary: the volume control, or a resistor to ground), pot (rg is the volume control),
     v50 (volts on the primary at 50 Hz where its core reaches 1 %; a core holds volts in step with the frequency) }.
     What drives the grid is then the source and the copper times the turns squared; what loads the source is rg over them. */
  function stepOf(chain) { var s = chain.source; return s && s.step && s.step.n > 0 ? s.step : null; }
  function stepZ(chain) { var t = stepOf(chain); return t ? t.n * t.n * ((chain.source.rsrc > 0 ? chain.source.rsrc : 0) + (t.rp || 0)) + (t.rs || 0) : 0; }
  function stepGain(chain) { var t = stepOf(chain); return t ? t.rg > 0 ? t.n * t.rg / (t.rg + stepZ(chain)) : t.n : 1; }
  // the resistance at the first grid with the volume control at its noisiest and slowest, half way (the source's own with it)
  function stepAtGrid(chain) { var t = stepOf(chain), z = stepZ(chain); return t.pot ? (t.rg + z) / 4 : t.rg > 0 ? par(z, t.rg) : z; }
  /* From the source to the first grid at the top of the band, against the volume control's own share: the source and the copper,
     the leakage, the windings' capacitance and the damper, and y, what the grid asks (through half the volume control). */
  function stepHigh(chain, w, y) {
    var t = stepOf(chain), h = t.pot ? t.rg / 2 : 0, one = [1, 0], u = one, yl = cA(y, [t.rg > 0 ? 1 / t.rg : 0, 0]);
    if (h) { var yw = cA(y, [1 / h, 0]); u = cS(cI(cA(one, cS(yw, h))), 2); yl = cI(cA([h, 0], cI(yw))); }
    yl = cA(yl, [0, w * (t.cs_pF || 0) * 1e-12]); if (t.rz > 0 && t.cz_pF > 0) yl = cA(yl, cI([t.rz, -1 / (w * t.cz_pF * 1e-12)]));
    return cS(cM(u, cI(cA(one, cM([stepZ(chain), w * (t.ll || 0)], yl)))), t.n);
  }
  // E16: the grid leak a coupling capacitor charges through (blocking): stage i's grid fed by the stage before through a
  // capacitor; none for a transformer, a direct coupling or the input
  function blockingR(chain, i) {
    // E34: a step-up transformer at the input, as an interstage below: the mean meets the secondary's copper alone
    var t0 = i === 0 ? stepOf(chain) : null; if (t0) return Math.min(0, (t0.rg > 0 ? par(t0.rs || 0, t0.rg) : t0.rs || 0) - gridSourceR(chain, 0) + (chain.stages[0].rgs || 0));
    var p = i > 0 && chain.stages[i - 1], c = p && p.couple;
    // E18: a grid wired to the stage before draws its mean current through that stage's resistance to a steady current,
    // which is more than to the signal: a bypassed cathode resistor counts there. What it is more by moves the grid down
    if (isDirect(p) && p.kind === 'triode') return Math.max(0, outputDC(p) - outputImpedance(p, p.small));
    // through a transformer the mean meets the secondary's copper alone: only the current's swing is carried back to the
    // driver. That is less than the signal meets, and by the difference the grid stands higher, not lower
    var L = p && p.kind === 'triode' && !(c && c.c_uF > 0) ? p.load : null;
    if (L && L.kind === 'transformer') return Math.min(0, (L.damping > 0 ? par(L.rs || 0, L.damping) : L.rs || 0) - outputImpedance(p, p.small));
    return c && c.c_uF > 0 && c.rg > 0 ? c.rg : 0;
  }
  // a stage's output resistance to a steady current: the valve over its whole cathode resistor, beside its load's DC path
  function outputDC(p) {
    var m = p.small, d = p.dc || dcPath(p), L = p.load;
    if (L.kind === 'cathode') return par(m.ra / (m.mu + 1), p.rkd);
    if (p.pair && p.pair.out !== 'plate') return par(p.pair.top.small.ra, (p.pair.r2 + m.ra + (m.mu + 1) * d.rk) / p.pair.up);   // E24
    return par(m.ra + (m.mu + 1) * d.rk, isFinite(d.rp) ? d.rp : L.r_dyn || 1e6);
  }
  // E16: whether any sample of this drive takes the grid past 0 V
  function pastZero(o, v, sp, rk) {
    for (var k = 0; k < v.length; k++) if (vgkOf(o, v, sp, rk, null, k) > 0) return true;
    return false;
  }
  // the grid against its cathode at sample k: a pair of valves gives its own (its load may stand on that cathode, E25)
  function vgkOf(o, v, sp, rk, vk, k) { return sp.vgk ? sp.vgk[k] : o.vg + v[k] - (sp.i[k] - o.ia) * rk - (vk ? vk[k] : 0); }
  /* E16: the resistance that drives stage i's grid as the drive sees it: the source's own (the bench takes the volume
     at full, where it adds none; an unknown source is ideal, as the netlist's), or the stage before with its grid leak
     across it; and the stage's own grid stopper */
  function gridSourceR(chain, i) {
    var own = chain.stages[i].rgs || 0;
    if (i === 0 && stepOf(chain)) return own + (stepOf(chain).rg > 0 ? par(stepZ(chain), stepOf(chain).rg) : stepZ(chain));   // E34: at full volume
    if (i === 0) return own + (chain.source && chain.source.rsrc > 0 ? chain.source.rsrc : 0);
    var p = chain.stages[i - 1], zo = p.kind === 'follower' ? (p.rout || 0) : outputImpedance(p, p.small);
    return own + (p.couple && p.couple.rg ? par(zo, p.couple.rg) : zo);
  }
  // the stage whose grid drew the most current in a run, how much, and how far its bias moved (E16)
  function gridOf(chain, sim) {
    var best = -1;
    for (var i = 0; i < sim.trace.length; i++) if (sim.trace[i].igPeak > 0 && (best < 0 || sim.trace[i].igPeak > sim.trace[best].igPeak)) best = i;
    if (best < 0) return null;
    var r = sim.trace[best];
    return { stage: best, peak_mA: r.igPeak * 1e3, rs: r.rs, vgkMax: r.gridMax, blocking_v: r.blocking || 0, cathode_v: r.cathodeRise || 0, wired: best > 0 && isDirect(chain.stages[best - 1]) };
  }

  // the largest input before a stage leaves class A1: grid reaching its limit, or plate current near cut-off
  function limitOf(chain, sim) {
    for (var i = 0; i < chain.stages.length; i++) {
      var s = chain.stages[i], r = sim.trace[i];
      if (s.kind !== 'triode') continue;
      var gridLimit = s.gridLimit != null ? s.gridLimit : 0;
      if (r.gridMax > gridLimit) return { stage: i, why: 'grid' };
      if (r.iMin < 0.05 * s.op.ia) return { stage: i, why: 'cut-off' };
    }
    return null;
  }

  function maxInput(chain, N) {
    var g = Math.abs(totalGain(chain)), lo = 0, hi = 1e-3;
    // grid current flows only past 0 V, so it cannot move a limit at 0 V; a limit set above it (class A2) needs it
    var ng = !chain.stages.some(function (s) { return s.gridLimit > 0; });
    // begun where the bias and the small-signal gains put it, then drawn in between a drive that keeps every limit and one that does not
    var at = function (v) { return pastLimit(chain, simulate(chain, v, 32, false, ng)); }, v0 = Infinity, a = stepGain(chain), k, f, m, side = 0;
    chain.stages.forEach(function (s) { if (s.kind === 'triode') { var up = (s.gridLimit != null ? s.gridLimit : 0) - s.op.vg; if (up > 0) v0 = Math.min(v0, up / Math.abs(a)); } a *= stageGain(s) || 1; });
    if (!(v0 > 0 && v0 < 1e4)) v0 = 1e-3;
    var fl = -1, fh = at(hi = v0); while (!(fh > 0) && hi < 1e4) { lo = hi; fl = fh; hi *= lo === v0 ? 1.1 : 2; fh = at(hi); }
    if (!lo) { m = 0.9 * hi; f = at(m); while (f > 0 && m > 1e-9) { hi = m; fh = f; m *= 0.5; f = at(m); } lo = m; fl = f; }
    for (k = 0; k < 120 && hi - lo > 1e-12 * hi; k++) {
      m = k < 60 && fh > fl ? (lo * fh - hi * fl) / (fh - fl) : 0.5 * (lo + hi); if (!(m > lo && m < hi)) m = 0.5 * (lo + hi); f = at(m);
      if (f > 0) { hi = m; fh = f; if (side === 1) fl *= 0.5; side = 1; } else { lo = m; fl = f || -1e-300; if (side === -1) fh *= 0.5; side = -1; }
    }
    var lim = limitOf(chain, simulate(chain, hi, 32, false, ng));
    return { vinPk: lo, limit: lim, gain: g };
  }
  /* How far a run is past the limits of class A1 (limitOf): over 0 past one, under it by the room left in the nearest, the grid's
     as a share of its bias, the current's as a share of what stands. It rises steadily with the drive. */
  function pastLimit(chain, sim) {
    var x = -Infinity; for (var i = 0; i < chain.stages.length; i++) {
      var s = chain.stages[i], r = sim.trace[i]; if (s.kind !== 'triode') continue;
      x = Math.max(x, (r.gridMax - (s.gridLimit != null ? s.gridLimit : 0)) / Math.max(0.1, Math.abs(s.op.vg)), 0.05 - r.iMin / s.op.ia);
    }
    return x;
  }

  function totalGain(chain) {
    return chain.stages.reduce(function (a, s) { return a * stageGain(s); }, stepGain(chain));
  }

  // ------------------------------------------------------------------ low-frequency response
  /* Each element is a first-order high-pass ('hp', corner fc) or a cathode-bypass shelf ('shelf'):
     a bypassed cathode loses its capacitor at low frequencies, so the gain falls by the depth
     D = (ra + R + (mu+1) Rk) / (ra + R) with |H|^2 = (1 + (w tau)^2) / (D^2 + (w tau)^2), tau = Rk Ck.
     A shelf shallower than 3 dB has no -3 dB frequency of its own. */
  /* E30: at the bottom of the band a screen's capacitor lets go, and the screen swings against the grid through its resistor:
     the drive falls to 1 / (1 + R gm2 / µ), gm2 the screen current per volt on the grid. A reference has no such corner. */
  function screenShelf(s) {
    var q = s.screen; if (!q || q.kind !== 'rc' || !(q.r > 0) || !(q.c_uF > 0) || !(s.gm2 > 0)) return null;
    return { what: 'screen capacitor', kind: 'shelf', tau: q.r * q.c_uF * 1e-6, depth: 1 + q.r * s.gm2 / s.tube.mu };
  }
  function lowElements(chain) {
    var out = [];
    // after the last stage's capacitor the outside load sits across its resistor; between stages the next stage's input
    function rAfter(s, i) { return rAfterStage(chain, i); }
    chain.stages.forEach(function (s, i) {
      if (s.kind !== 'triode') {
        if (s.couple && s.couple.c_uF && s.couple.rg) {
          out.push({ stage: i, what: 'coupling capacitor', kind: 'hp', fc: 1 / (TAU * s.couple.c_uF * 1e-6 * ((s.rout || 0) + rAfter(s, i))) });
        }
        return;
      }
      var L = s.load, rae = s.small.ra + (s.small.mu + 1) * rkOf(s);
      if (L.kind === 'transformer' && L.lp) {
        var rs = par(rae + (L.rp || 0), L.ratio * L.ratio * (par(L.damping, s.rNext) + (L.rs || 0)));
        out.push({ stage: i, what: 'transformer primary inductance', kind: 'hp', fc: rs / (TAU * L.lp) });
      }
      if (L.kind === 'choke' && L.l && !paraOf(s)) {   // with a parafeed transformer after it the choke is part of that element
        // E5: the choke's reactance in parallel with what follows it, against the plate: tau = L / (ra || rNext)
        out.push({ stage: i, what: 'choke inductance', kind: 'hp', fc: par(rae, s.rNext) / (TAU * L.l) });
      }
      if (s.couple && s.couple.c_uF && s.couple.rg) {
        out.push({ stage: i, what: 'coupling capacitor', kind: 'hp', fc: 1 / (TAU * s.couple.c_uF * 1e-6 * (outputImpedance(s, s.small) + rAfter(s, i))) });
      }
      if (paraOf(s) && s.couple.c_uF) {
        /* the whole stage as one element: the valve (gm, ra; a pair of them as the one they make), its plate load (Rf, or Lf
           and its copper), what stands in its cathode (rk open, Rk under Ck) and the branch through the transformer. They
           cannot be told apart at the bottom, where the capacitor and the inductance swing the load the valve sees */
        var pc = s.couple, ch5 = L.kind === 'choke', byp = !s.pair && s.cathode && s.cathode.kind === 'bypassed' && s.cathode.r && s.cathode.c_uF, ro5 = s.toK || rkOf(s), e5 = { stage: i,
          what: 'parafeed capacitor and transformer' + (ch5 ? ', with the choke' : '') + (byp ? ', with the cathode bypass' : ''), kind: 'para', back: !s.pair && pc.to === 'cathode',
          gm: s.pair ? 1 : s.small.gm, ra: s.pair ? s.pair.zo : s.small.ra, Rf: s.pair ? Infinity : ch5 ? L.dcr || 0 : feedZ(s), Lf: ch5 ? L.l || 100 : 0,
          rk: s.pair ? 0 : ro5, Rk: byp ? s.cathode.r : 0, Ck: byp ? s.cathode.c_uF * 1e-6 : 0, rp: pc.rp || 0, C: pc.c_uF * 1e-6, L: pc.lp || null, Rl: s.rNext - (pc.rp || 0) };
        out.push(e5);
        // the hump just above the corner, where neither the valve nor the load damps the resonance enough
        if (e5.L) { var fr = 1 / (TAU * Math.sqrt(e5.L * e5.C)), best = 1, at5 = null; for (var q5 = -40; q5 <= 60; q5++) { var f5 = fr * Math.pow(10, q5 / 40), g5 = lowGain2([e5], f5); if (g5 > best) { best = g5; at5 = f5; } } if (best > 1.012) e5.peak = { db: 10 * Math.log10(best), hz: at5 }; }
      }
      if (s.cathode && s.cathode.kind === 'bypassed' && s.cathode.r && s.cathode.c_uF && !(paraOf(s) && s.couple.c_uF && !s.pair)) {   // a parafeed stage has it in its own element
        var depth = 1 + (s.small.mu + 1) * s.cathode.r * (s.rkScale || 1) / (rae + s.R);   // a pentode's screen current flows there too
        out.push({ stage: i, what: 'cathode bypass capacitor', kind: 'shelf', tau: s.cathode.r * s.cathode.c_uF * 1e-6, depth: depth });
      }
      var sc = screenShelf(s); if (sc) { sc.stage = i; out.push(sc); }
      var whole = wholeStage(chain, i, out); if (whole) out.push(whole);
    });
    // E34: the input transformer's primary, across the source and its own copper, with the load on the secondary beside them
    var t = stepOf(chain); if (t && t.lp > 0) { var r0 = (chain.source.rsrc > 0 ? chain.source.rsrc : 0) + (t.rp || 0); out.push({ stage: -1, what: 'input transformer\'s primary inductance', kind: 'hp', fc: (t.rg > 0 ? par(r0, (t.rg + (t.rs || 0)) / (t.n * t.n)) : r0) / (TAU * t.lp) }); }
    // E19: the driver's transformer and the output's, both inside the tap's loop, roll off together
    chain.stages.forEach(function (s, i) {
      if (!s.loop) return;
      var at = function (n) { return out.filter(function (e) { return e.stage === n && e.kind === 'hp' && /inductance|coupling/.test(e.what); })[0]; }, a = at(i), b = at(i + 1);
      if (!b) return;
      // E31: both stages whole, their cathodes' capacitors with them: the loop is round everything they do at the bottom
      var w1 = wholeStage(chain, i, out, true), w2 = wholeStage(chain, i + 1, out, true); if (w2 && !w2.iron) w2 = null;
      out = out.filter(function (e) { return e !== a && e !== b; });
      out.push({ w1: w1 && w2 ? w1 : null, w2: w1 && w2 ? w2 : null, t: s.tap, k: Math.abs(transfer(s)), stage: i + 1, what: a ? 'the two transformers, inside the tap\'s loop' : 'transformer primary inductance, inside the tap\'s loop', kind: 'loop', f1: a ? a.fc : 0, f2: b.fc, T: s.loop });
    });
    out.forEach(function (e) {
      if (e.kind === 'hp') e.f3 = e.fc;
      else if (e.kind === 'loop' || e.kind === 'para' || e.kind === 'stage') e.f3 = lowCut([e]);
      else e.f3 = e.depth * e.depth > 2 ? Math.sqrt(e.depth * e.depth - 2) / (TAU * e.tau) : null;
    });
    return out;
  }

  /* A rise above the corner f3, where the reactances of a stage or of a tap's loop resonate and nothing damps them, over all
     the elements given: { db, hz }, or null under half a decibel (a twentieth, where a parafeed output is one of them). */
  function lowHump(els, f3) {
    if (!f3) return null;
    var best = 1, at = null; for (var q = 0; q <= 80; q++) { var f = f3 * Math.pow(10, q / 50), g = lowGain2(els, f); if (g > best) { best = g; at = f; } }
    return best > (els.some(function (e) { return e.kind === 'para' && e.peak; }) ? 1.012 : 1.122) ? { db: 10 * Math.log10(best), hz: at } : null;
  }
  /* E31: what in one stage works at the bottom of the band, solved together: its plate load (a choke's or a transformer's
     inductance falls with the frequency, and a coupling capacitor opens), its cathode's capacitor and its screen's. Taken
     apart they are each right alone; together the falling load makes the cathode capacitor let go later or sooner, and the
     product of the separate corners is up to a decibel and a half out near the corner. Made only where two or more of them
     are in one stage; a parafeed stage, a tap's loop, an SRPP pair and a cathode follower keep their own. */
  function wholeStage(chain, i, els, looped) {
    var s = chain.stages[i], L = s.load, mine = els.filter(function (e) { return e.stage === i; }), near = chain.stages[i - 1];
    if (!looped && (mine.length < 2 || s.loop || (near && near.loop))) return null;
    if (s.pair || paraOf(s) || ['transformer', 'choke', 'resistor', 'ccs', 'mu-follower'].indexOf(L.kind) < 0) return null;
    var c = s.cathode, byp = c && c.kind === 'bypassed' && c.r && c.c_uF, cap = s.couple && s.couple.c_uF && s.couple.rg, sh = screenShelf(s), q = s.screen;
    return { stage: i, kind: 'stage', what: mine.map(function (e) { return e.what; }).join(', ') + ', together',
      gm: s.small.gm, ra: s.small.ra, gm2: s.gm2 || 0, a: s.gm2 && q && q.to === 'ground' ? 1 + 1 / s.tube.mu : 1, sd: sh ? sh.depth - 1 : 0, st: sh ? sh.tau : 0,
      rk: s.rk_ac || 0, Rk: byp ? c.r : 0, Ck: byp ? c.c_uF * 1e-6 : 0,
      // the transformer: copper, inductance and the load reflected onto it; else what feeds the plate and the way on from it
      rp: L.kind === 'transformer' ? L.rp || 0 : 0, L: L.kind === 'transformer' ? L.lp || null : null, Rr: L.kind === 'transformer' ? L.ratio * L.ratio * (par(L.damping, s.rNext) + (L.rs || 0)) : 0,
      Rf: L.kind === 'resistor' ? L.r : L.kind === 'choke' ? L.dcr || 0 : L.r_dyn || 1e6, Lf: L.kind === 'choke' ? L.l || null : null,
      ro: L.kind === 'mu-follower' ? L.rout || 0 : null, C: cap ? s.couple.c_uF * 1e-6 : 0, Rn: rAfterStage(chain, i), iron: L.kind === 'transformer' };
  }
  function cA(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function cS(a, k) { return [a[0] * k, a[1] * k]; }
  /* such a stage's parts at w: Zp what its plate works into, out the voltage it hands on per ampere of plate current, Zk what
     stands in its cathode, S the screen's share; mid: with every inductance open and every capacitor closed */
  function wholeParts(e, w, mid) {
    var one = [1, 0], Zp, out;
    if (e.iron) { out = mid || !e.L ? [e.Rr, 0] : cI([1 / e.Rr, -1 / (w * e.L)]); Zp = cA(out, [e.rp, 0]); }
    else {
      var on = [e.Rn + (e.ro || 0), mid || !e.C ? 0 : -1 / (w * e.C)], Yf = e.Lf != null ? mid ? [0, 0] : cI([e.Rf, w * e.Lf]) : [1 / e.Rf, 0];
      // a gyrator or mu-follower hands on from its own terminal: what follows does not load the plate
      Zp = e.ro != null ? [e.Rf, 0] : isFinite(e.Rn) ? cI(cA(Yf, cI(on))) : cI(Yf); out = isFinite(e.Rn) ? cM(Zp, cS(cI(on), e.Rn)) : Zp;
    }
    return { Zp: Zp, out: out, Zk: cA([e.rk, 0], e.Ck && !mid ? cI([1 / e.Rk, w * e.Ck]) : [0, 0]), S: e.sd && !mid ? cS(cI([1, w * e.st]), e.sd) : [0, 0] };
  }
  // what one such stage hands on, per volt on its grid
  function wholeGain(e, w, mid) {
    var P = wholeParts(e, w, mid), one = [1, 0], G = cM(cA([e.gm, 0], cS(P.Zk, -e.gm2 / e.ra)), cI(cA(one, cS(cA(P.Zp, P.Zk), 1 / e.ra))));
    return cM(cM(G, cI(cA(cA(one, P.S), cS(cM(P.Zk, cA(G, [e.gm2, 0])), e.a)))), P.out);
  }
  /* The pair a tap joins (E19), solved whole: the driver hangs from t of the next stage's primary, and its own current comes up
     through that part of the winding, where it adds its ampere-turns to that stage's. Near the resonance the two inductances
     make in the loop, that is worth some decibels. Per volt on the driver's grid; e.k: volts on the next grid per ampere. */
  function tapGain(e, w, mid) {
    var a = e.w1, b = e.w2, D = wholeParts(a, w, mid), O = wholeParts(b, w, mid), t = e.t, mu1 = a.gm * a.ra, mu2 = b.gm * b.ra, D0 = wholeParts(a, w, true);
    var K = cS(cM(D.out, cI(D0.out)), e.k), A = cA(cA([a.ra, 0], cS(D.Zk, mu1 + 1)), D.Zp), B = cA([b.ra, 0], cS(O.Zk, mu2 + 1));
    var X = cA(cS(O.out, t), [b.rp * t, 0]), io = cM(cA(cS(K, mu2), cS(X, -1)), cI(cA(cA(B, O.out), [b.rp, 0])));   // the output's plate current per ampere of the driver's
    var id = cM([mu1, 0], cI(cA(cA(A, cA(cS(O.out, t * t), [b.rp * t, 0])), cM(io, X))));
    return cM(O.out, cM(id, cA(io, [t, 0])));
  }
  function wholeGain2(e, w, mid) { var o = wholeGain(e, w, mid); return o[0] * o[0] + o[1] * o[1]; }
  // power gain (|H|^2) of the low-frequency elements at f, relative to mid-band; a stage solved whole stands for its parts
  function lowGain2(els, f) {
    var whole = {}; if (els.length > 1) els.forEach(function (e) { if (e.kind === 'stage' || e.w1) whole[e.stage] = true; if (e.w1) whole[e.stage - 1] = true; });
    return els.reduce(function (a, e) {
      if (e.kind === 'stage') return a * wholeGain2(e, TAU * f) / wholeGain2(e, TAU * 1000, true);
      if (e.w1) { var z = cM(tapGain(e, TAU * f), cI(tapGain(e, TAU * 1000, true))); return a * (z[0] * z[0] + z[1] * z[1]); }
      if (whole[e.stage]) return a;
      if (e.kind === 'hp') { var r = e.fc / f; return a / (1 + r * r); }
      if (e.kind === 'para') return a * paraGain2(e, TAU * f) / paraGain2(e, TAU * 1000, true);
      if (e.kind === 'loop') {   // h = h1 h2 (1 + T) / (1 + T h1 h2), each hn = s / (s + wn)
        var g = 1 + e.T, u = e.f1 * e.f2 - g * f * f, w = f * (e.f1 + e.f2); return a * g * g * f * f * f * f / (u * u + w * w);
      }
      var x = TAU * f * e.tau; return a * (1 + x * x) / (e.depth * e.depth + x * x);
    }, 1);
  }

  // complex numbers as pairs: a product, an inverse
  function cM(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
  function cI(a) { var d = a[0] * a[0] + a[1] * a[1]; return [a[0] / d, -a[1] / d]; }
  /* E25: what a parafeed stage hands its transformer's load at w, squared, per volt of drive times gm: the stage solved at
     its two nodes, the plate and the cathode. Zm is the primary (its inductance beside the reflected load), Zb the branch
     (copper, capacitor and Zm), Yf the plate load's admittance, Zk what stands in the cathode. With the branch on ground
       v = Zm / (1 + Zb (1/ra + Yf) + Zk (gm + 1/ra) (1 + Zb Yf)),
     and with its cold end back on the cathode
       v = Zm (1 + Yf Zk) / (1 + Zb (1/ra + Yf) + Zk Yf (1 + Zb (gm + 1/ra))).
     mid: the middle of the band, the capacitors shorts and the inductances open. */
  function paraGain2(e, w, mid) {
    var X = e.L && !mid ? w * e.L : 0, d = e.Rl * e.Rl + X * X, Zm = X ? [X * X * e.Rl / d, X * e.Rl * e.Rl / d] : [e.Rl, 0], Zb = [e.rp + Zm[0], Zm[1] - (mid ? 0 : 1 / (w * e.C))];
    var Yf = !isFinite(e.Rf) || (mid && e.Lf) ? [0, 0] : cI([e.Rf, w * e.Lf]), x = w * e.Rk * e.Ck, Zk = e.Ck && !mid ? [e.rk + e.Rk / (1 + x * x), -e.Rk * x / (1 + x * x)] : [e.rk, 0];
    var y = 1 / e.ra, G = e.gm + y, A = cM(Zb, Yf), k = cM(Zk, e.back ? cM(Yf, [1 + G * Zb[0], G * Zb[1]]) : [G * (1 + A[0]), G * A[1]]), f = cM(Yf, Zk), nu = e.back ? cM(Zm, [1 + f[0], f[1]]) : Zm;
    var na = 1 + y * Zb[0] + A[0] + k[0], nb = y * Zb[1] + A[1] + k[1];
    return (nu[0] * nu[0] + nu[1] * nu[1]) / (na * na + nb * nb);
  }

  /* A parafeed output's bottom end by hand: a valve of resistance rs (copper and all) through c farads into a primary of l
     henries with rl reflected on it. It is a second-order high-pass, of
       f0 = 1 / (2 pi sqrt(l c (1 + rs / rl))),  Q = sqrt(l c (1 + rs / rl)) / (l / rl + rs c):
     the load damps it while c is small, the valve while c is large, and the hump is highest between the two, at
     c = l / (rs rl). Returns { f0, q, db (the hump), hz (where it stands), f3 }. */
  function paraFit(rs, rl, l, c) {
    var t = Math.sqrt(l * c * (1 + rs / rl)), q = t / (l / rl + rs * c), f0 = 1 / (TAU * t), k = 1 / (q * q), top = k < 2;
    return { f0: f0, q: q, db: top ? 20 * Math.log10(q / Math.sqrt(1 - k / 4)) : 0, hz: top ? f0 / Math.sqrt(1 - k / 2) : null, f3: f0 / Math.sqrt((2 - k + Math.sqrt((2 - k) * (2 - k) + 4)) / 2) };
  }
  /* The capacitor that keeps that hump under a decibel (Q 0.9, 0.7 dB). Two do, one on each side of the worst: the small
     one if its corner is low enough (12 Hz), which it is after a valve of low resistance; else the large one. */
  function paraCap(rs, rl, l) {
    var q2 = 0.81, a = rs * rs * q2, b = 2 * l * rs * q2 / rl - l * (1 + rs / rl), c = l * l * q2 / (rl * rl), d = b * b - 4 * a * c;
    if (!(d > 0 && b < 0)) return 0;
    var small = (-b - Math.sqrt(d)) / (2 * a); return paraFit(rs, rl, l, small).f3 <= 12 ? small : (-b + Math.sqrt(d)) / (2 * a);
  }

  // the frequency where the whole chain is 3 dB down at the low end; null when nothing rolls it off
  function lowCut(els) {
    if (!els.length || lowGain2(els, 1e-4) > 0.5) return null;
    var lo = 1e-4, hi = 1e5;
    for (var i = 0; i < 90; i++) { var m = Math.sqrt(lo * hi); if (lowGain2(els, m) < 0.5) lo = m; else hi = m; }
    return Math.sqrt(lo * hi);
  }

  // ------------------------------------------------------------------ high-frequency response (E4, E32)
  /* What the corner at the top leaves out, by name: transformer leakage and winding capacitance, a source's resistance
     that no volume control sets, and the cable are not in the records. */
  function highMissing(chain) {
    var miss = [], st = chain.stages;
    // a valve whose sheet does not give its capacitances as it is wired here (most pentodes run as triodes): by name
    st.forEach(function (s) { var w = s.kind === 'triode' && !s.cap && 'the ' + (s.name || 'valve') + "'s own capacitances"; if (w && miss.indexOf(w) < 0) miss.push(w); });
    if (st.length && st[0].kind === 'triode' && !(chain.source && (stepOf(chain) ? chain.source.rsrc > 0 : chain.source.r))) miss.push("the source's own output resistance");
    if (st.some(function (s) { return (s.load && s.load.kind === 'transformer' && !hasTop(s)) || paraOf(s); })) miss.push('transformer leakage inductance and winding capacitance');
    if (st.some(function (s) { return s.load && ((s.load.kind === 'ccs' && !s.load.c_pF) || s.load.kind === 'mu-follower'); })) miss.push("the active load's capacitance");
    if (chain.load && chain.load.ohms >= 1000) miss.push('the cable and the next input');
    return miss;
  }
  /* E32. The top of the band, solved whole. A grid's capacitance loads the plate before it, that plate has capacitances of
     its own, and through the grid-plate one the plate works back on its own grid, so the corners do not multiply. From the
     load back to the source, each stage gives at a frequency what it asks of what drives it (y, an admittance), what
     reaches the load (h) and its own plate (p), per volt at its input: three nodes at most (plate, cathode, and the
     cathode of the valve on top of an SRPP), with the valve's slopes, its sheet's capacitances and the grid stopper.
     Capacitors in the signal's way are shorts up here and transformers ideal but for their copper. The first grid is
     driven by the volume control at its worst step, a quarter of its value, or by an input transformer (E34). */
  function highGain(chain, f) {
    var st = chain.stages, w = TAU * f, nx = { y: [1 / chain.load.ohms, 0], h: [1, 0], p: [0, 0] }, rs = chain.source && chain.source.r || 0;
    for (var i = st.length - 1; i >= 0; i--) nx = highStage(st[i], st[i + 1], w, nx);
    return stepOf(chain) ? cM(nx.h, stepHigh(chain, w, nx.y)) : cM(nx.h, cI([1 + rs * nx.y[0], rs * nx.y[1]]));
  }
  /* E35: a transformer's leakage at w, seen from its secondary, with what its windings lose there as a resistor beside it: what
     keeps a real one from ringing as high as its leakage and its capacitance alone would. */
  function leak1(T, w) { return T.ll > 0 ? T.loss > 0 ? cI([1 / T.loss, -1 / (w * T.ll)]) : [0, w * T.ll] : [0, 0]; }
  function hasTop(s) { var L = s.load; return !!(L && L.kind === 'transformer' && L.ll > 0 && L.cs_pF > 0); }
  function highStage(s, next, w, nx) {
    var c = s.couple, leak = next && next.rIn != null ? next.rIn : c && !c.direct && !c.para && c.rg > 0 ? c.rg : 0, y = leak ? [nx.y[0] + 1 / leak, nx.y[1]] : nx.y, one = [1, 0], none = [0, 0];
    if (s.kind === 'follower') return { y: none, h: cS(cM(nx.h, cI([1 + (s.rout || 0) * y[0], (s.rout || 0) * y[1]])), stageGain(s)), p: none };
    var L = s.load, m = s.small, C = s.cap || {}, pf = paraOf(s), cf = L.kind === 'cathode', mu = L.kind === 'mu-follower', up = s.pair, ret = !!pf && pf.to === 'cathode', F = function (pF) { return [0, w * (pF || 0) * 1e-12]; };
    // what follows, seen from this stage's terminal (y), and how much of the terminal's signal gets there (t)
    var t = one, T = pf ? { n: pf.ratio, rp: pf.rp, rs: pf.rs, d: pf.rsh } : L.kind === 'transformer' ? { n: L.ratio, rp: L.rp, rs: L.rs, d: L.damping, ll: L.ll, cs: L.cs_pF, loss: L.loss } : null;
    if (T) {
      // back through its copper and its turns: D is the primary's impedance times the secondary's admittance, so an open winding is no trouble
      // (E35: with its leakage, the windings' losses beside that, and their capacitance, where the record has them)
      var sec = [y[0] + (T.d > 0 ? 1 / T.d : 0), y[1] + w * (T.cs || 0) * 1e-12], D = cI(cA([T.n * T.n, 0], cM(sec, cA([(T.rp || 0) + T.n * T.n * (T.rs || 0), 0], cS(leak1(T, w), T.n * T.n)))));
      y = cM(sec, D); t = cS(D, T.n * (!pf && L.invert ? -1 : 1));
    }
    var feed = L.kind === 'resistor' ? [1 / L.r, 0] : L.kind === 'ccs' ? cA([1 / (L.r_dyn || 1e6), 0], F(L.c_pF)) : mu ? [1 / (L.r_dyn || 1e6), 0] : none;
    // E19: the far end of the plate load is the tap on the next stage's primary, and swings with that stage's plate
    if (s.loop) { var back = cS(cM(t, nx.p), s.tap); if (T) { back = cI(cA(one, back)); y = cM(y, back); t = cM(t, back); } else feed = cM(feed, cA(one, cS(back, -1))); }
    if (mu) { t = cM(t, cI([1 + (L.rout != null ? L.rout : 50) * y[0], (L.rout != null ? L.rout : 50) * y[1]])); y = none; }
    // the nodes: the plate (held by the supply in a cathode follower), the cathode (on ground when bypassed), the upper cathode
    var rk = cf ? s.rkd : (s.toK || s.rk_ac || 0) * (s.rkScale || 1), n = 0, P = cf ? -1 : n++, K = rk > 0 ? n++ : -1, Q = up ? n++ : -1, G = -2, A = [], b = [];
    for (var i = 0; i < n; i++) { b.push([0, 0]); A.push([]); for (var j = 0; j < n; j++) A[i].push([0, 0]); }
    var put = function (r, q, v, k) { if (r < 0 || q === -1) return; if (q === G) b[r] = cA(b[r], cS(v, -k)); else A[r][q] = cA(A[r][q], cS(v, k)); };
    var join = function (u, v, g) { put(u, u, g, 1); put(u, v, g, -1); put(v, v, g, 1); put(v, u, g, -1); };                       // g between two nodes
    var push = function (from, to, a, k, gm) { [[from, 1], [to, -1]].forEach(function (e) { put(e[0], a, [gm, 0], e[1]); put(e[0], k, [gm, 0], -e[1]); }); };   // gm (Va - Vk) from one to the other
    join(P, K, [1 / m.ra, 0]); push(P, K, G, K, m.gm); join(P, K, F(C.cpk)); join(P, G, F(C.cgp)); join(K, G, F(C.cgk)); if (K >= 0) join(K, -1, [1 / rk, 0]);
    var out = cf ? K : up && up.out !== 'plate' ? Q : P;
    if (up) { var u2 = up.top.small; join(P, Q, [1 / up.r2, 0]); join(Q, -1, [1 / u2.ra, 0]); push(-1, Q, P, Q, u2.gm); join(P, Q, F(C.cgk)); join(P, -1, F(C.cgp)); join(Q, -1, F(C.cpk)); }
    join(P, -1, feed); join(out, ret ? K : -1, y);
    var v = cSolve(A, b), at = function (q) { return q >= 0 ? v[q] : none; }, yg = cA(cM(F(C.cgp), cA(one, cS(at(P), -1))), cM(F(C.cgk), cA(one, cS(at(K), -1))));
    var a = cI([1 + (s.rgs || 0) * yg[0], (s.rgs || 0) * yg[1]]), o = ret ? cA(at(out), cS(at(K), -1)) : at(out);
    return { y: cM(yg, a), h: cM(cM(a, o), cM(t, nx.h)), p: cM(a, at(P)) };
  }
  function cSolve(A, b) {
    var n = b.length, i, j, k;
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) { var f = cM(A[j][i], cI(A[i][i])); for (k = i; k < n; k++) A[j][k] = cA(A[j][k], cS(cM(f, A[i][k]), -1)); b[j] = cA(b[j], cS(cM(f, b[i]), -1)); }
    for (i = n - 1; i >= 0; i--) { for (j = i + 1; j < n; j++) b[i] = cA(b[i], cS(cM(A[i][j], b[j]), -1)); b[i] = cM(b[i], cI(A[i][i])); }
    return b;
  }
  // the frequency where the whole chain is 3 dB down at the top; null when no capacitance is known, or only the first
  // grid's and not what drives it
  function highCut(chain) {
    var src = chain.source && (chain.source.r > 0 || stepOf(chain));
    if (!chain.stages.some(function (s, i) { return s.kind === 'triode' && ((s.cap && (i > 0 || src)) || (s.load.kind === 'ccs' && s.load.c_pF > 0)); }) && !(stepOf(chain) && stepOf(chain).cs_pF > 0) && !chain.stages.some(hasTop)) return null;
    var g2 = function (f) { var h = highGain(chain, f); return h[0] * h[0] + h[1] * h[1]; }, half = g2(1000) / 2, lo = 1000, hi = 2000;
    while (g2(hi) > half) { lo = hi; hi *= 2; if (hi > 1e11) return null; }
    for (var i = 0; i < 40; i++) { var q = Math.sqrt(lo * hi); if (g2(q) > half) lo = q; else hi = q; }
    return Math.sqrt(lo * hi);
  }

  /* E34, E35: the rise near the top of the band where the leakage of an input or an interstage transformer rings with its windings'
     capacitance and nothing damps them: { db, hz }, or null under half a decibel. */
  function highHump(chain) {
    if (!stepOf(chain) && !chain.stages.some(hasTop)) return null; var g2 = function (f) { var h = highGain(chain, f); return h[0] * h[0] + h[1] * h[1]; }, g0 = g2(1000), best = 1, at = null;
    for (var k = 0; k <= 96; k++) { var f = 2000 * Math.pow(250, k / 96), g = g2(f) / g0; if (g > best) { best = g; at = f; } } return best > 1.122 ? { db: 10 * Math.log10(best), hz: at } : null;
  }

  // ------------------------------------------------------------------ hiss (E33)
  /* What the parts make by themselves, with nothing playing. Every resistance makes thermal noise, 4kTR in each hertz. A
     valve's current comes in electrons, which reads at its grid as the thermal noise of 2.5/gm; where a pentode's divides
     between plate and screen, of (Ia/Ik)(2.5/gm + 20 Ig2/gm²) (the Radiotron Designer's Handbook's forms). Below some
     kilohertz a valve's flicker comes on top, as 1/f: 0.5 µV at the grid over 20 Hz to 20 kHz, which with the first
     term meets Blencowe's measurements of an ECC83 and an ECC88 at eleven currents (Designing High-Fidelity Valve
     Preamps, 2016, p. 204) within 31 %, 15 % on the average; a sample can be several times worse, a valve of very high gm
     better. A volume control counts at its noisiest, half way, a quarter of its value.
     Behind an input transformer (E34) it is the volume control with the source and the copper seen through the turns.
     Left out, and said: what a current source, a gyrator or a follower board makes, and what a valve picks up.
     Each source is carried to the output by the gain after it, taken flat over the band. Returns { rows: [{ stage, who, ohms,
     white (V² a hertz), pink (V², over f), out (V rms, 20 Hz to 20 kHz) }], white, pink, out }, all at the output. */
  var KT4 = 4 * 1.380649e-23 * 300, FLICKER = 0.5e-6, HISS_HZ = 19980, HISS_LN = Math.log(1000);
  function hiss(chain) {
    var st = chain.stages, n = st.length, after = [], rows = [], w = 0, pk = 0, k; after[n] = 1;
    for (k = n - 1; k >= 0; k--) after[k] = Math.abs(stageGain(st[k])) * after[k + 1];
    function add(i, who, r, white, pink, g) { white *= g * g; pink = (pink || 0) * g * g; if (!(white > 0 || pink > 0)) return; w += white; pk += pink; rows.push({ stage: i, who: who, ohms: r, white: white, pink: pink, out: Math.sqrt(white * HISS_HZ + pink * HISS_LN) }); }
    st.forEach(function (s, i) {
      var c = s.couple, leak = c && !c.direct && !c.para && c.rg > 0 ? c.rg : 0;
      if (i === 0) { var src = chain.source || {}, r1 = stepOf(chain) ? stepAtGrid(chain) : src.r > 0 ? src.r : src.rsrc || 0; add(0, stepOf(chain) && !stepOf(chain).pot ? 'step' : 'source', r1, KT4 * r1, 0, after[0]); }
      if (s.kind !== 'triode') return;
      var m = s.small, units = s.units || 1, req = s.ig2 > 0 && s.tube.law === 'pentode' ? s.ia / (s.ia + s.ig2) * (2.5 / m.gm + 20 * s.ig2 / (m.gm * m.gm)) : 2.5 / m.gm, two = s.pair ? 2 : 1;
      add(i, 'valve', req, KT4 * req * two, FLICKER * FLICKER / HISS_LN * two / units, after[i]);
      if (s.rgs > 0) add(i, 'stopper', s.rgs, KT4 * s.rgs, 0, after[i]);
      if (s.rk_ac > 0 && s.load.kind !== 'cathode') add(i, 'cathode', s.rk_ac, KT4 * s.rk_ac, 0, after[i]);
      // a plate resistor and the next grid leak push their noise currents into what the plate node shows
      var z = outputImpedance(s, m); if (leak) z = par(z, leak);
      if (s.load.kind === 'resistor') add(i, 'plate', s.load.r, KT4 / s.load.r * z * z, 0, after[i + 1]);
      if (leak) add(i, 'leak', leak, KT4 / leak * z * z, 0, after[i + 1]);
    });
    return { rows: rows, white: w, pink: pk, out: Math.sqrt(w * HISS_HZ + pk * HISS_LN) };
  }

  // supply needed by a stage: plate voltage + cathode bias + copper drop (null when an active load sets it)
  function supplyFor(s) {
    if (s.kind !== 'triode') return null;
    var vk = s.cathode && s.cathode.kind ? cathodeV(s) : 0, L = s.load;
    if (L.kind === 'transformer') return s.va + vk + s.ia * (L.rp || 0);
    if (L.kind === 'choke') return s.va + vk + s.ia * (L.dcr || 0);
    if (L.kind === 'resistor') return s.va + vk + s.ia * L.r;
    if (L.kind === 'cathode') return s.va + vk;
    if (s.pair) return s.pair.vb + vk;
    return null;
  }

  // each stage at its operating point: what a page needs that asks nothing about drive or the ends of the band
  function stageRows(chain) {
    prepare(chain);
    return chain.stages.map(function (s) {
      if (s.kind === 'follower') return { kind: 'follower', gain: stageGain(s), zout: s.rout || 0, ia: s.ia || 0 };
      var m = s.small, c = s.cathode && s.cathode.kind;
      return {
        kind: 'triode', va: s.va, ia: s.ia, vg: s.vg, gm: m.gm, ra: m.ra, mu: m.mu,
        pa: s.va * s.ia, paLimit: s.limits && s.limits.pa_w, R: s.R, gain: stageGain(s), zout: outputImpedance(s, m),
        rk: (c === 'bypassed' || c === 'unbypassed') ? s.vk / s.ia : null, vk: s.vk, vin: s.vin, supply: supplyFor(s),
        // E24: the valve on top: its own point, its cathode above ground
        top: s.pair ? { va: s.pair.top.va, vg: s.pair.top.vg, ia: s.ia, pa: s.pair.top.va * s.ia, vk: s.vk + s.va + s.ia * s.pair.r2, ra: s.pair.top.small.ra, gm: s.pair.top.small.gm } : null
      };
    });
  }
  // the chain at rest: its stages' points and the current they draw, with nothing played
  function atRest(chain) { return { stages: stageRows(chain), current: standing(chain) }; }
  function standing(chain) { return chain.stages.reduce(function (a, s) { return a + (s.ik != null ? s.ik : (s.ia || 0)); }, 0); }
  function evaluate(chain, opts) {
    opts = opts || {};
    var stages = stageRows(chain), st = chain.stages, N = opts.samples || 64;
    var gain = Math.abs(totalGain(chain));
    var last = st[st.length - 1];
    var zout = last.kind === 'follower' ? (last.rout || 0) : outputImpedance(last, last.small);
    var mx = maxInput(chain, N);
    var top = simulate(chain, mx.vinPk, N);
    var zl = chain.load.ohms, voutMaxPk = top.voutPk;
    var els = lowElements(chain);
    // how much of each stage's bias the grid swing uses when the chain reaches its limit
    st.forEach(function (s, i) {
      if (s.kind === 'triode') stages[i].driveUse = (top.trace[i].gridMax - s.vg) / Math.abs(s.vg);
    });
    return {
      stages: stages, gain: gain, gainDb: 20 * Math.log10(gain), zout: zout,
      maxIn: { vrms: mx.vinPk / Math.SQRT2, vinPk: mx.vinPk, limit: mx.limit },
      maxOut: { vrms: voutMaxPk / Math.SQRT2, p: voutMaxPk * voutMaxPk / (2 * zl), thd: top.dist.thd, h2: top.dist.h2, h3: top.dist.h3 },
      lowElements: els, lf: lowCut(els), lowPeak: lowHump(els, lowCut(els)),
      hf: highCut(chain), highMissing: highMissing(chain), highPeak: highHump(chain),
      step: stepOf(chain) ? { n: stepOf(chain).n, v50: stepOf(chain).v50 || 0, gain: stepGain(chain), z: stepZ(chain), load: stepOf(chain).rg > 0 ? (stepOf(chain).rg + (stepOf(chain).rs || 0)) / (stepOf(chain).n * stepOf(chain).n) + (stepOf(chain).rp || 0) : null } : null,
      loop: st.map(function (s, i) { return s.loop ? { stage: i, T: s.loop, db: 20 * Math.log10(1 + s.loop), tap: s.tap } : null; }).filter(Boolean)[0] || null,
      current: standing(chain)
    };
  }

  // distortion at a given output level: vout in V rms at the load
  /* The distortion at an output level (V rms at the load). Below the clip, the drive that gives that level, found by
     scaling for the large-signal gain. Past the clip a chain whose grids draw current (E16) may never make the level
     asked, so the drive is the clip's, scaled by the level asked over the clip's own, as turning the volume up past the
     clip would; voutRms then tells what the chain makes. clip: { vinPk, voutPk }, from evaluate()'s maxIn and maxOut;
     without it, the scaling throughout. */
  function distortionAt(chain, voutRms, N, clip) {
    var g = Math.abs(totalGain(chain)), want = voutRms * Math.SQRT2, vin = want / g;
    if (clip && clip.vinPk > 0 && clip.voutPk > 0 && want > clip.voutPk) vin = clip.vinPk * want / clip.voutPk;
    else for (var i = 0; i < 4; i++) {      // correct for large-signal gain change
      var s = simulate(chain, vin, N || 64);
      if (s.voutPk <= 0) break;
      vin *= want / s.voutPk;
    }
    var fin = simulate(chain, vin, N || 64);
    var lim = limitOf(chain, fin);
    // each stage alone: a clean sine of the size that stage sees in the chain
    var alone = [], vpk = vin * stepGain(chain), st = chain.stages;
    var gs = st.map(function (s) { return stageGain(s) < 0 ? -1 : 1; });
    st.forEach(function (s, i) {
      if (s.kind === 'triode') {
        var d = stageDrive(s.pair || s.tube, s.op, s.R, rkOf(s), vpk, N || 64, s.dc);
        // the sign of this stage's own H2 as it arrives at the output (plate current, then its own inversion, then the later stages')
        var sg = h2Sign(d.samples) * (transfer(s) < 0 ? -1 : 1);
        for (var j = i + 1; j < st.length; j++) sg *= gs[j];
        alone.push({ stage: i, vinPk: vpk, h2: d.h2, h3: d.h3, thd: d.thd, h2SignAtOutput: sg });
      }
      vpk = spectrum(fin.trace[i].out, 1)[1];
    });
    return { vinRms: vin / Math.SQRT2, voutRms: fin.voutPk / Math.SQRT2, h2: fin.dist.h2, h3: fin.dist.h3, thd: fin.dist.thd, harmonics: fin.dist.harmonics, clipped: !!lim, limit: lim, alone: alone, h2Sign: h2Sign(fin.out), vinPk: vin,
             grid: gridOf(chain, fin) };
  }

  // ------------------------------------------------------------------ operating points for a tube and a load
  /* opts: { R (AC load on the plate), rk_ac, derate (fraction of the plate-dissipation limit), vaRange, iaRange,
             refPower (W in R for the distortion column), steps } */
  /* One operating point scored the way the recommender scores every point: the swing stops where the grid
     reaches 0 V or the plate current falls to 5 % of the bias current, whichever comes first. */
  /* A sweep's DC path (#20) as opts.dc gives it: FIXED_DC when absent, false for the graphical pivot, { rp, rk } as
     it stands, or rk 'self' for a cathode resistor that sets the bias, which differs at every candidate: |vg| / ik. */
  function dcAt(spec, p, vg, ia) {
    if (spec == null) return FIXED_DC;
    if (spec === false || spec.rk !== 'self') return spec;
    return { rp: spec.rp, rk: ((spec.vin || 0) + Math.abs(vg)) / (ia + screenCurrent(p, vg)) };
  }
  // a prepared stage's DC path in the form a sweep takes: a self-biasing cathode resistor follows each candidate
  function dcSpec(s) {
    var c = (s.cathode && s.cathode.kind) || 'bypassed', d = s.dc || dcPath(s);
    return { rp: d.rp, rk: c === 'bypassed' || (c === 'unbypassed' && s.rk_auto) ? 'self' : d.rk, vin: s.vin || 0 };
  }
  function candidateAt(t, p, va, ia, opts, vgKnown) {
    var lim = t.limits || {}, R = opts.R, rk = opts.rk_ac || 0;
    var vg = vgKnown != null ? vgKnown : gridFor(p, va, ia);
    if (vg == null) return null;
    var op = { va: va, vg: vg, ia: ia }, s = slopes(p, va, vg), dc = dcAt(opts.dc, p, vg, ia);
    // E24: a pair is built afresh at each candidate, its valve on top at the same current
    var pr = opts.pair ? makePair(p, opts.pair.b || p, op, opts.pair.r2, opts.pair.out, opts.pair.RL, rk) : null;
    if (opts.pair && !pr) return null;
    if (pr) R = pr.R;
    // a sweep takes the moved point to 1e-7 of the current, and searches swings on 16 points a cycle (an even count
    // samples the negative peak exactly, where cut-off is judged) before driving the swing found on 32
    if (dc) dc = { rp: dc.rp, rk: dc.rk, tol: 1e-7 };
    var drive = function (v, n) { return stageDrive(pr || p, op, R, rk, v, n || 16, dc); };
    var vClip = Math.abs(vg), full = drive(vClip, 32), moved = false;
    // a bias that moves under drive moves the swing at which the grid reaches 0 V with it: the swing v equal to the
    // moved bias, h(v) = |moved bias| - v = 0, by the secant method (three or four drives) while the current stays
    // clear of cut-off, to 0.01 % of the swing. lo: the largest swing yet clear of cut-off, with its margin, for the
    // back-off's bracket
    var h0 = Math.abs(full.op.vg) - vClip, lo = 0, flo = 0.95 * ia;
    if (full.imin > 0.05 * ia) { lo = vClip; flo = full.imin - 0.05 * ia; }
    if (h0 > 1e-4 * vClip && full.imin > 0.05 * ia) {
      var v0 = vClip, v1 = vClip + h0, d1 = drive(v1), h1 = Math.abs(d1.op.vg) - v1;
      for (var k = 0; k < 8 && d1.imin > 0.05 * ia && Math.abs(h1) > 1e-4 * v1; k++) {
        if (v1 > lo) { lo = v1; flo = d1.imin - 0.05 * ia; }
        var v2 = h1 !== h0 ? v1 - h1 * (v1 - v0) / (h1 - h0) : v1 + h1;
        if (!(v2 > 0)) break;
        v0 = v1; h0 = h1; v1 = v2; d1 = drive(v1); h1 = Math.abs(d1.op.vg) - v1;
      }
      vClip = v1; full = d1; moved = true;
    }
    if (!(full.imin > 0.05 * ia)) { // back off to the swing where the current falls to 5 % of the bias current
      if (!(lo < vClip)) { lo = 0; flo = 0.95 * ia; }
      vClip = illinois(function (vp) { return drive(vp).imin - 0.05 * ia; }, lo, vClip, flo, full.imin - 0.05 * ia, 1e-9 * vClip);
      moved = true;
    }
    if (moved) full = drive(vClip, 32);
    var ref = opts.refPower != null && opts.refPower < full.p ? stageDrive(pr || p, op, R, rk, driveForPower(pr || p, op, R, rk, opts.refPower, vClip, 32, dc), 32, dc) : null;
    return {
      va: va, ia: ia, vg: vg, ig2: screenCurrent(p, vg), pa: va * ia, paPct: va * ia / (lim.pa_w || 1), ra: s.ra, gm: s.gm, mu: s.mu,
      gain: s.mu * (opts.follower ? rk : pr && pr.out !== 'plate' ? R - pr.r2 : R) / (R + s.ra + (s.mu + 1) * rk), pMax: opts.follower ? full.fund * full.fund * rk / 2 : full.p, swing: opts.follower ? full.fund * rk : pr ? full.fund : Math.sqrt(2 * full.p * R), thdMax: full.thd, h2Max: full.h2,
      thdRef: ref ? ref.thd : null, h2Ref: ref ? ref.h2 : null, vgSwing: vClip
    };
  }

  /* The operating-point sweep as an object that runs one plate voltage per call to next(), so a page can
     spread it over several frames: while (s.next()) {...}; s.result(). recommend() runs it in one go. */
  function sweep(t, p, opts) {
    var lim = t.limits || {};
    var paMax = (lim.pa_w || 1) * (opts.derate || 0.85);
    // a pentode run as a triode is never recommended past its screen's own voltage: the two are joined
    var vaMax = Math.min(lim.va_v || 400, (p.law !== 'pentode' && lim.vg2_v) || Infinity, opts.vaMax || Infinity), iaMax = Math.min((lim.ia_mA || 1e9) / 1e3, opts.iaMax || Infinity);
    var vaMin = opts.vaMin || vaMax * 0.35;
    var nV = opts.steps || 18, out = [], a = 0, b = 0, step = 0;
    var minBias = opts.minBias != null ? opts.minBias : 1;
    // a quarter of a plate voltage's currents per step: a stage whose bias moves under drive (#20) costs several drives
    // a point, and a page gives each step one frame
    var per = Math.max(1, Math.ceil((nV + 1) / 4)), chunks = Math.ceil((nV + 1) / per);
    return {
      total: (nV + 1) * chunks, rows: nV + 1,
      candidates: out,
      done: function () { return step; },
      rowsDone: function () { return a; },
      next: function () {
        if (a > nV) return false;
        var va = vaMin + (vaMax - vaMin) * a / nV;
        var iTop = Math.min(iaMax, paMax / va), iBot = iTop * 0.3;
        for (var e = Math.min(nV, b + per - 1); b <= e; b++) {
          var ia = iBot + (iTop - iBot) * b / nV;
          var vg = gridFor(p, va, ia);
          if (vg == null || vg > -minBias) continue;
          if (lim.vg_max_neg && -vg > lim.vg_max_neg) continue;
          var c = candidateAt(t, p, va, ia, opts, vg);
          if (c) out.push(c);
        }
        step++;
        if (b > nV) { b = 0; a++; }
        return a <= nV;
      },
      result: function () { return summarise(out, opts); }
    };
  }

  function recommend(t, p, opts) {
    var s = sweep(t, p, opts);
    while (s.next()) { /* a quarter of a plate voltage per step */ }
    return s.result();
  }

  function summarise(out, opts) {
    function top(key, dir, n) {
      return out.slice().filter(function (c) { return c[key] != null; }).sort(function (x, y) { return dir * (x[key] - y[key]); }).slice(0, n || 5);
    }
    // pareto front: no other point has both more power and less distortion at the reference level
    var front = out.filter(function (c) {
      var key = c.thdRef != null ? 'thdRef' : 'thdMax';
      return !out.some(function (d) { var kd = d.thdRef != null ? 'thdRef' : 'thdMax'; return d !== c && d.pMax >= c.pMax && d[kd] <= c[key] && (d.pMax > c.pMax || d[kd] < c[key]); });
    }).sort(function (x, y) { return x.pMax - y.pMax; });
    return { candidates: out, power: top('pMax', -1), linear: top(opts.refPower != null ? 'thdRef' : 'thdMax', 1), cool: top('paPct', 1), front: front };
  }

  return {
    plateCurrent: plateCurrent, slopes: slopes, gridFor: gridFor, loadLinePoint: loadLinePoint, dcPath: dcPath, cathodeV: cathodeV, isDirect: isDirect, outDC: outDC, loopCut: loopCut, dcSpec: dcSpec, dcAt: dcAt, shiftedPoint: shiftedPoint, FIXED_DC: FIXED_DC, plateFor: plateFor, makePair: makePair, pairAt: pairAt,
    spectrum: spectrum, distortion: distortion, stageDrive: stageDrive, driveForPower: driveForPower, driveForDistortion: driveForDistortion, largeDrive: largeDrive, largeRows: largeRows,
    pentodePlate: pentodePlate, screenCurrent: screenCurrent, screenVolts: screenVolts, screenShelf: screenShelf, cathodeCurrent: cathodeCurrent, pentodeStageDC: pentodeStageDC, pentodeRow: pentodeRow,
    parallelModel: parallelModel, parallelTube: parallelTube, envelopes: envelopes, bottles: bottles,
    dbBelow: dbBelow, fromDbBelow: fromDbBelow, nelderMead: nelderMead, fitTube: fitTube, compare: compare,
    acLoad: acLoad, outputImpedance: outputImpedance, prepare: prepare, stageGain: stageGain, totalGain: totalGain, stepOf: stepOf, stepZ: stepZ, stepGain: stepGain, stepAtGrid: stepAtGrid, highHump: highHump, hasTop: hasTop,
    simulate: simulate, trace: trace, h2Sign: h2Sign, limitOf: limitOf, maxInput: maxInput, evaluate: evaluate, atRest: atRest, distortionAt: distortionAt,
    GRID: GRID, gridCurrent: gridCurrent, gridDrive: gridDrive, gridSourceR: gridSourceR,
    BANDS: BANDS, stageRows: stageRows, lowElements: lowElements, lowGain2: lowGain2, lowCut: lowCut, highGain: highGain, highCut: highCut, lowHump: lowHump, paraFit: paraFit, paraCap: paraCap, supplyFor: supplyFor,
    hiss: hiss,
    recommend: recommend, sweep: sweep, candidateAt: candidateAt, par: par,
    illinois: illinois, harmonic: harmonic
  };
});
