/* Proof of concept, control arm: the same operating-point sweep as src/lib.rs, written in JavaScript the
   way the Rust is written (plain numbers, preallocated arrays, no objects in the inner loops). Comparing it
   with the WebAssembly build separates what the language buys from what the code style buys.
   Same results as recommend() in app/bench.js. Code licence: MIT. */
(function (root) {
  'use strict';
  var TAU = 2 * Math.PI, FIELDS = 16;
  var NAMES = ['va', 'ia', 'vg', 'pa', 'paPct', 'ra', 'gm', 'mu', 'gain', 'pMax', 'swing', 'thdMax', 'h2Max', 'thdRef', 'h2Ref', 'vgSwing'];

  // tube parameters as module variables, like a struct passed by reference
  var PL = false, MU = 1, EX = 1.5, KG1 = 1, KP = 1, KVB = 1, K = 0, NEXP = 1.5;

  function softplus(t) { return t > 40 ? t : (t < -40 ? Math.exp(t) : Math.log1p(Math.exp(t))); }
  function pc(va, vg) {
    if (!(va > 0)) return 0;
    if (PL) { var x = vg + va / MU; return x > 0 ? K * Math.pow(x, NEXP) : 0; }
    var e1 = va / KP * softplus(KP * (1 / MU + vg / Math.sqrt(KVB + va * va)));
    return e1 > 0 ? 2 * Math.pow(e1, EX) / KG1 : 0;
  }
  function gridFor(va, ia) {
    if (!(ia > 0) || pc(va, 0) < ia) return NaN;
    var lo = -Math.max(5, va), hi = 0, k = 0;
    while (pc(va, lo) > ia && k++ < 60) lo *= 2;
    for (var i = 0; i < 90; i++) { var m = 0.5 * (lo + hi); if (pc(va, m) > ia) hi = m; else lo = m; }
    return 0.5 * (lo + hi);
  }
  function llp(va, vg, ia, r, rk, v) {
    var rt = r + rk, lo = 0, hi = ia + va / rt;
    for (var i = 0; i < 64; i++) { var m = 0.5 * (lo + hi), d = m - ia; if (pc(va - d * rt, vg + v - d * rk) > m) lo = m; else hi = m; }
    return 0.5 * (lo + hi);
  }
  var X = new Float64Array(64), A = new Float64Array(10);
  var D_p = 0, D_thd = 0, D_h2 = 0, D_imin = 0; // result of the last drive()
  function drive(va, vg, ia, r, rk, vpk, n) {
    var imin = Infinity, k, m;
    for (k = 0; k < n; k++) { var v = llp(va, vg, ia, r, rk, vpk * Math.cos(TAU * k / n)); X[k] = v; if (v < imin) imin = v; }
    for (m = 0; m < 10; m++) {
      var c = 0, s = 0;
      for (k = 0; k < n; k++) { var a = TAU * m * k / n; c += X[k] * Math.cos(a); s += X[k] * Math.sin(a); }
      A[m] = m === 0 ? c / n : 2 * Math.sqrt(c * c + s * s) / n;
    }
    var f = A[1], sq = 0;
    for (m = 2; m < 10; m++) sq += A[m] * A[m];
    D_p = f * f * r / 2; D_thd = f > 0 ? Math.sqrt(sq) / f : 0; D_h2 = f > 0 ? A[2] / f : 0; D_imin = imin;
  }
  function driveForPower(va, vg, ia, r, rk, target, vmax, n) {
    var lo = 0, hi = vmax;
    for (var i = 0; i < 40; i++) { var m = 0.5 * (lo + hi); drive(va, vg, ia, r, rk, m, n); if (D_p < target) lo = m; else hi = m; }
    return 0.5 * (lo + hi);
  }
  function candidate(va, ia, r, rk, refP, paW, out, at) {
    var vg = gridFor(va, ia);
    if (vg !== vg) return false;
    var hg = 0.005 * Math.max(1, Math.abs(vg)), ha = 0.002 * Math.max(10, va);
    var gm = (pc(va, vg + hg) - pc(va, vg - hg)) / (2 * hg), ga = (pc(va + ha, vg) - pc(va - ha, vg)) / (2 * ha);
    var ra = ga > 0 ? 1 / ga : Infinity, mu = gm * ra;
    var vClip = Math.abs(vg);
    drive(va, vg, ia, r, rk, vClip, 32);
    if (!(D_imin > 0.05 * ia)) {
      var lo = 0, hi = vClip;
      for (var k = 0; k < 24; k++) { var m = 0.5 * (lo + hi); drive(va, vg, ia, r, rk, m, 32); if (D_imin > 0.05 * ia) lo = m; else hi = m; }
      vClip = lo; drive(va, vg, ia, r, rk, vClip, 32);
    }
    var pMax = D_p, thdMax = D_thd, h2Max = D_h2, thdRef = NaN, h2Ref = NaN;
    if (refP === refP && refP < pMax) { drive(va, vg, ia, r, rk, driveForPower(va, vg, ia, r, rk, refP, vClip, 32), 32); thdRef = D_thd; h2Ref = D_h2; }
    out[at] = va; out[at + 1] = ia; out[at + 2] = vg; out[at + 3] = va * ia; out[at + 4] = va * ia / paW;
    out[at + 5] = ra; out[at + 6] = gm; out[at + 7] = mu; out[at + 8] = mu * r / (r + ra + (mu + 1) * rk);
    out[at + 9] = pMax; out[at + 10] = Math.sqrt(2 * pMax * r); out[at + 11] = thdMax; out[at + 12] = h2Max;
    out[at + 13] = thdRef; out[at + 14] = h2Ref; out[at + 15] = vClip;
    return true;
  }
  var OUT = new Float64Array(FIELDS * 20000);
  // same arguments as recommend() in app/bench.js; returns candidates as objects, like the engine
  function recommend(t, p, opts) {
    var lim = t.limits || {};
    PL = p.law === 'power'; MU = p.mu; EX = p.ex || 1.5; KG1 = p.kg1 || 1; KP = p.kp || 1; KVB = p.kvb || 1; K = p.k || 0; NEXP = p.n || 1.5;
    var paW = lim.pa_w || 1, paMax = paW * (opts.derate || 0.85);
    var vaMax = lim.va_v || 400, iaMax = (lim.ia_mA || 1e9) / 1e3, vaMin = vaMax * 0.35;
    var nV = opts.steps || 18, r = opts.R, rk = opts.rk_ac || 0, refP = opts.refPower != null ? opts.refPower : NaN;
    var minBias = opts.minBias != null ? opts.minBias : 1, vgNeg = lim.vg_max_neg || 0, n = 0;
    for (var a = 0; a <= nV; a++) {
      var va = vaMin + (vaMax - vaMin) * a / nV, iTop = Math.min(iaMax, paMax / va), iBot = iTop * 0.3;
      for (var b = 0; b <= nV; b++) {
        var ia = iBot + (iTop - iBot) * b / nV, vg = gridFor(va, ia);
        if (vg !== vg || vg > -minBias) continue;
        if (vgNeg && -vg > vgNeg) continue;
        if (candidate(va, ia, r, rk, refP, paW, OUT, n * FIELDS)) n++;
      }
    }
    var list = [];
    for (var i = 0; i < n; i++) {
      var c = {};
      for (var j = 0; j < FIELDS; j++) c[NAMES[j]] = OUT[i * FIELDS + j];
      if (c.thdRef !== c.thdRef) { c.thdRef = null; c.h2Ref = null; }
      list.push(c);
    }
    return list;
  }

  /* ---------------------------------------------------------------- the faster algorithm, same language
     Same model and the same answers (to about 1e-9, 1e-7 where the 5 % current limit sets the swing), with
     fewer steps: Illinois (regula falsi) root finding in place of fixed-count bisection, and the 32-point
     cosine and sine tables computed once instead of on every call. */
  var N32 = 32, COS32 = new Float64Array(N32), CM = new Float64Array(10 * N32), SM = new Float64Array(10 * N32);
  (function () {
    for (var k = 0; k < N32; k++) COS32[k] = Math.cos(TAU * k / N32);
    for (var m = 0; m < 10; m++) for (var k2 = 0; k2 < N32; k2++) { var a = TAU * m * k2 / N32; CM[m * N32 + k2] = Math.cos(a); SM[m * N32 + k2] = Math.sin(a); }
  })();
  // root of f between a and b, where fa and fb have opposite signs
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
  function gridForF(va, ia) {
    if (!(ia > 0) || pc(va, 0) < ia) return NaN;
    var lo = -Math.max(5, va), k = 0;
    while (pc(va, lo) > ia && k++ < 60) lo *= 2;
    return illinois(function (g) { return pc(va, g) - ia; }, lo, 0, pc(va, lo) - ia, pc(va, 0) - ia, 1e-13 * -lo);
  }
  function llpF(va, vg, ia, r, rk, v) {
    var rt = r + rk, hi = ia + va / rt, f0 = pc(va + ia * rt, vg + v + ia * rk);
    if (!(f0 > 0)) return 0;
    return illinois(function (i) { var d = i - ia; return pc(va - d * rt, vg + v - d * rk) - i; }, 0, hi, f0, -hi, 1e-14 * hi);
  }
  function driveF(va, vg, ia, r, rk, vpk) {
    var imin = Infinity, k, m;
    for (k = 0; k < N32; k++) { var v = llpF(va, vg, ia, r, rk, vpk * COS32[k]); X[k] = v; if (v < imin) imin = v; }
    for (m = 0; m < 10; m++) {
      var c = 0, s = 0, o = m * N32;
      for (k = 0; k < N32; k++) { c += X[k] * CM[o + k]; s += X[k] * SM[o + k]; }
      A[m] = m === 0 ? c / N32 : 2 * Math.sqrt(c * c + s * s) / N32;
    }
    var f = A[1], sq = 0;
    for (m = 2; m < 10; m++) sq += A[m] * A[m];
    D_p = f * f * r / 2; D_thd = f > 0 ? Math.sqrt(sq) / f : 0; D_h2 = f > 0 ? A[2] / f : 0; D_imin = imin;
  }
  function candidateF(va, ia, r, rk, refP, paW, out, at) {
    var vg = gridForF(va, ia);
    if (vg !== vg) return false;
    var hg = 0.005 * Math.max(1, Math.abs(vg)), ha = 0.002 * Math.max(10, va);
    var gm = (pc(va, vg + hg) - pc(va, vg - hg)) / (2 * hg), ga = (pc(va + ha, vg) - pc(va - ha, vg)) / (2 * ha);
    var ra = ga > 0 ? 1 / ga : Infinity, mu = gm * ra;
    var vClip = Math.abs(vg);
    driveF(va, vg, ia, r, rk, vClip);
    if (!(D_imin > 0.05 * ia)) { // the swing where the current falls to 5 % of the bias current
      var gTop = D_imin - 0.05 * ia;
      vClip = illinois(function (vp) { driveF(va, vg, ia, r, rk, vp); return D_imin - 0.05 * ia; }, 0, vClip, 0.95 * ia, gTop, 1e-9 * vClip);
      driveF(va, vg, ia, r, rk, vClip);
    }
    var pMax = D_p, thdMax = D_thd, h2Max = D_h2, thdRef = NaN, h2Ref = NaN;
    if (refP === refP && refP < pMax) { // the drive that gives refP: the square root of power is close to linear in the drive
      var rt = Math.sqrt(refP);
      var vRef = illinois(function (vp) { driveF(va, vg, ia, r, rk, vp); return Math.sqrt(D_p) - rt; }, 0, vClip, -rt, Math.sqrt(pMax) - rt, 1e-12 * vClip);
      driveF(va, vg, ia, r, rk, vRef); thdRef = D_thd; h2Ref = D_h2;
    }
    out[at] = va; out[at + 1] = ia; out[at + 2] = vg; out[at + 3] = va * ia; out[at + 4] = va * ia / paW;
    out[at + 5] = ra; out[at + 6] = gm; out[at + 7] = mu; out[at + 8] = mu * r / (r + ra + (mu + 1) * rk);
    out[at + 9] = pMax; out[at + 10] = Math.sqrt(2 * pMax * r); out[at + 11] = thdMax; out[at + 12] = h2Max;
    out[at + 13] = thdRef; out[at + 14] = h2Ref; out[at + 15] = vClip;
    return true;
  }
  function recommendFast(t, p, opts) {
    var lim = t.limits || {};
    PL = p.law === 'power'; MU = p.mu; EX = p.ex || 1.5; KG1 = p.kg1 || 1; KP = p.kp || 1; KVB = p.kvb || 1; K = p.k || 0; NEXP = p.n || 1.5;
    var paW = lim.pa_w || 1, paMax = paW * (opts.derate || 0.85);
    var vaMax = lim.va_v || 400, iaMax = (lim.ia_mA || 1e9) / 1e3, vaMin = vaMax * 0.35;
    var nV = opts.steps || 18, r = opts.R, rk = opts.rk_ac || 0, refP = opts.refPower != null ? opts.refPower : NaN;
    var minBias = opts.minBias != null ? opts.minBias : 1, vgNeg = lim.vg_max_neg || 0, n = 0;
    for (var a = 0; a <= nV; a++) {
      var va = vaMin + (vaMax - vaMin) * a / nV, iTop = Math.min(iaMax, paMax / va), iBot = iTop * 0.3;
      for (var b = 0; b <= nV; b++) {
        var ia = iBot + (iTop - iBot) * b / nV, vg = gridForF(va, ia);
        if (vg !== vg || vg > -minBias) continue;
        if (vgNeg && -vg > vgNeg) continue;
        if (candidateF(va, ia, r, rk, refP, paW, OUT, n * FIELDS)) n++;
      }
    }
    var list = [];
    for (var i = 0; i < n; i++) {
      var c = {};
      for (var j = 0; j < FIELDS; j++) c[NAMES[j]] = OUT[i * FIELDS + j];
      if (c.thdRef !== c.thdRef) { c.thdRef = null; c.h2Ref = null; }
      list.push(c);
    }
    return list;
  }

  root.TightEngine = { recommend: recommend, recommendFast: recommendFast, plateCurrent: function (p, va, vg) { PL = false; MU = p.mu; EX = p.ex; KG1 = p.kg1; KP = p.kp; KVB = p.kvb; return pc(va, vg); }, FIELDS: FIELDS, NAMES: NAMES };
})(typeof self !== 'undefined' ? self : this);
