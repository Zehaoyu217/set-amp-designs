/* Proof of concept: loads the WebAssembly build of src/lib.rs and calls its sweep.
   The module arrives as base64 (engine-wasm.js), so a page opened from file:// needs no fetch.
   Code licence: MIT. */
(function (root) {
  'use strict';
  var FIELDS = 16;
  var NAMES = ['va', 'ia', 'vg', 'pa', 'paPct', 'ra', 'gm', 'mu', 'gain', 'pMax', 'swing', 'thdMax', 'h2Max', 'thdRef', 'h2Ref', 'vgSwing'];

  function bytesFrom(b64) {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    var s = atob(b64), u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }

  // asynchronous on purpose: browsers refuse to compile modules over a few kB synchronously on the main thread
  // imports: {} for the plain build; JSMATH for the build made with the "jsmath" feature
  var JSMATH = { env: { js_exp: Math.exp, js_log1p: Math.log1p, js_pow: Math.pow, js_cos: Math.cos, js_sin: Math.sin } };
  function load(bytes, imports) {
    return WebAssembly.instantiate(bytes, imports || {}).then(function (res) {
      var ex = res.instance.exports, cap = FIELDS * 20000, ptr = ex.alloc_f64(cap);
      // sweep: ex.recommend (bisection, as app/bench.js) or ex.recommend_fast (the faster algorithm)
      function run(sweep, t, p, opts) {
        var lim = t.limits || {};
        var n = sweep(p.law === 'power' ? 1 : 0, p.mu, p.ex || 1.5, p.kg1 || 1, p.kp || 1, p.kvb || 1, p.k || 0, p.n || 1.5,
          lim.va_v || 0, lim.pa_w || 0, lim.ia_mA || 0, lim.vg_max_neg || 0,
          opts.R, opts.rk_ac || 0, opts.refPower != null ? opts.refPower : NaN, opts.steps || 18, opts.derate || 0.85,
          opts.minBias != null ? opts.minBias : 1, ptr, cap);
        var f = new Float64Array(ex.memory.buffer, ptr, n * FIELDS), list = [];
        for (var i = 0; i < n; i++) {
          var c = {};
          for (var j = 0; j < FIELDS; j++) c[NAMES[j]] = f[i * FIELDS + j];
          if (c.thdRef !== c.thdRef) { c.thdRef = null; c.h2Ref = null; }
          list.push(c);
        }
        return list;
      }
      return {
        recommend: function (t, p, opts) { return run(ex.recommend, t, p, opts); },
        recommendFast: function (t, p, opts) { return run(ex.recommend_fast, t, p, opts); },
        plateCurrent: ex.plate_current_koren, mathLoop: ex.math_loop, size: bytes.length
      };
    });
  }

  root.WasmEngine = { load: load, bytesFrom: bytesFrom, JSMATH: JSMATH, FIELDS: FIELDS, NAMES: NAMES };
})(typeof self !== 'undefined' ? self : this);
