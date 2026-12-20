/* Proof of concept: the workloads, the timing and the agreement check, shared by bench-node.js (Node) and
   poc.html (a browser page opened from file://). Every arm runs the same operating-point sweep:
     engine      recommend() in app/bench.js, as the app runs it today
     tight       engine-tight.js: the same algorithm written the way the Rust is written (control arm)
     fast        engine-tight.js: the same model with a faster algorithm (fewer solver steps), still JavaScript
     wasm        src/lib.rs compiled to WebAssembly
     wasmJsMath  the same WebAssembly, importing the browser's Math functions
     wasmFast, wasmJsMathFast   the faster algorithm in Rust, compiled to WebAssembly (both builds)
   Code licence: MIT. */
(function (root) {
  'use strict';

  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }); var m = s.length >> 1; return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]); }

  // the operating-point sweep exactly as the bench page asks for it: this stage's load, its present level
  function uiCase(env, designId, si, level) {
    var B = env.B, Ds = env.Ds, tubes = env.tubes;
    var ch = Ds.toChain(env.designs[designId], tubes, {});
    B.evaluate(ch);
    var dl = B.distortionAt(ch, level), cs = ch.stages[si];
    var a = dl.alone.filter(function (x) { return x.stage === si; })[0];
    var vplate = a.vinPk * cs.small.mu * cs.R / (cs.small.ra + cs.R + (cs.small.mu + 1) * (cs.rk_ac || 0));
    return { t: tubes[cs.tubeId], opts: { R: cs.R, rk_ac: cs.rk_ac || 0, refPower: vplate * vplate / (2 * cs.R), steps: 13, derate: 0.85, minBias: cs.small.mu > 20 ? 0.5 : 1 } };
  }

  // a search the app cannot offer today: every tube, four plate loads each
  function comboCases(env) {
    var out = [];
    env.D.tubes.forEach(function (t) {
      var pt = t.datasheet.points.filter(function (x) { return x.use === 'fit'; })[0] || t.datasheet.points[0];
      var s = env.B.slopes(t.model, pt.va, env.B.gridFor(t.model, pt.va, pt.ia_mA / 1000));
      [2, 3, 5, 8].forEach(function (m) {
        out.push({ t: t, opts: { R: m * s.ra, rk_ac: 0, refPower: 1e-3, steps: 9, derate: 0.85, minBias: s.mu > 20 ? 0.5 : 1 } });
      });
    });
    return out;
  }

  var WHAT = {
    'p45-output': 'Plinth 45, 45 output stage: the bench\'s "Suggest operating points" (14 x 14 grid)',
    'p45-driver': 'Plinth 45, C3g driver: the same button on the driver',
    '300b-output': '300B SE, 300B output stage at 1 W',
    'combo': 'Combination search: 5 tubes x 4 plate loads (10 x 10 grid each)'
  };
  function cases(env, ids) {
    return ids.map(function (id) {
      var list = id === 'p45-output' ? [uiCase(env, 'plinth-45', 1, 0.2)]
        : id === 'p45-driver' ? [uiCase(env, 'plinth-45', 0, 0.2)]
        : id === '300b-output' ? [uiCase(env, 'bartola-300b-se', 2, Math.sqrt(1 * 8))]
        : comboCases(env);
      return { id: id, what: WHAT[id], list: list };
    });
  }

  // the maths alone, the same loops as math_loop() in src/lib.rs: 0 exp, 1 log1p, 2 pow, 3 cos, 4 plate current
  var MATH = ['exp', 'log1p', 'pow', 'cos', 'plate current'];
  function jsMathLoop(B, which, n, p) {
    var s = 0, i, u;
    if (which === 0) for (i = 0; i < n; i++) { u = (i % 1000) * 1e-3; s += Math.exp(-20 + 25 * u); }
    else if (which === 1) for (i = 0; i < n; i++) { u = (i % 1000) * 1e-3; s += Math.log1p(150 * u); }
    else if (which === 2) for (i = 0; i < n; i++) { u = (i % 1000) * 1e-3; s += Math.pow(0.05 + 50 * u, 1.4); }
    else if (which === 3) for (i = 0; i < n; i++) { u = (i % 1000) * 1e-3; s += Math.cos(57 * u); }
    else for (i = 0; i < n; i++) { u = (i % 1000) * 1e-3; s += B.plateCurrent(p, 450 * u, -120 * ((i % 997) * 1e-3)); }
    return s;
  }

  var KEYS = ['vg', 'ra', 'gm', 'pMax', 'swing', 'thdMax', 'h2Max', 'thdRef', 'h2Ref', 'vgSwing'];
  function agree(a, b) {
    if (a.length !== b.length) return { same: false, why: 'count ' + a.length + ' vs ' + b.length, worst: Infinity };
    var worst = 0, field = '';
    for (var i = 0; i < a.length; i++) {
      for (var j = 0; j < KEYS.length; j++) {
        var k = KEYS[j], x = a[i][k], y = b[i][k];
        if (x == null && y == null) continue;
        if (x == null || y == null) return { same: false, why: k + ' missing in one arm, candidate ' + i, worst: Infinity };
        if (!isFinite(x) && !isFinite(y)) continue;
        var rel = Math.abs(x - y) / Math.max(Math.abs(x), 1e-300);
        if (rel > worst) { worst = rel; field = k; }
      }
    }
    return { same: true, worst: worst, field: field };
  }

  // env: { B, Ds, D, tubes, designs, tight, wasm, wasmJs, now }
  // cfg: { arms: [...], cases: [...], rounds, comboRounds, ops, fit, micro }
  function run(env, cfg) {
    var now = env.now, res = { arms: cfg.arms, cases: [], ops: [], micro: null };
    var ARMS = {
      engine: function (c) { return env.B.recommend(c.t, c.t.model, c.opts).candidates; },
      tight: function (c) { return env.tight.recommend(c.t, c.t.model, c.opts); },
      fast: function (c) { return env.tight.recommendFast(c.t, c.t.model, c.opts); },
      wasm: function (c) { return env.wasm.recommend(c.t, c.t.model, c.opts); },
      wasmJsMath: function (c) { return env.wasmJs.recommend(c.t, c.t.model, c.opts); },
      wasmFast: function (c) { return env.wasm.recommendFast(c.t, c.t.model, c.opts); },
      wasmJsMathFast: function (c) { return env.wasmJs.recommendFast(c.t, c.t.model, c.opts); }
    };
    var names = cfg.arms;
    cases(env, cfg.cases).forEach(function (cs) {
      var rounds = cs.id === 'combo' ? cfg.comboRounds : cfg.rounds;
      var results = {}, times = {};
      names.forEach(function (nm) { times[nm] = []; results[nm] = cs.list.map(function (c) { return ARMS[nm](c); }); }); // warm-up, kept for the check
      for (var r = 0; r < rounds; r++) {
        for (var q = 0; q < names.length; q++) { // rotate the order each round
          var nm = names[(r + q) % names.length], t0 = now();
          cs.list.forEach(function (c) { ARMS[nm](c); });
          times[nm].push(now() - t0);
        }
      }
      var flat = function (nm) { return [].concat.apply([], results[nm]); };
      var row = { id: cs.id, what: cs.what, sweeps: cs.list.length, candidates: flat(names[0]).length, ms: {}, all: times, agree: {} };
      names.forEach(function (nm) { row.ms[nm] = median(times[nm]); if (nm !== 'engine') row.agree[nm] = agree(flat('engine'), flat(nm)); });
      res.cases.push(row);
    });

    if (cfg.ops) {
      var B = env.B, Ds = env.Ds, p45 = env.designs['plinth-45'];
      var opTime = function (what, fn, n) { var ts = []; fn(); for (var i = 0; i < n; i++) { var t0 = now(); fn(); ts.push(now() - t0); } res.ops.push({ what: what, ms: median(ts) }); };
      opTime('evaluate Plinth 45 (gain, clipping point, output impedance, LF corner)', function () { B.evaluate(Ds.toChain(p45, env.tubes, {})); }, 7);
      var ch = Ds.toChain(p45, env.tubes, {}); B.evaluate(ch);
      opTime('distortion of the whole Plinth 45 chain at 0.2 V', function () { B.distortionAt(ch, 0.2); }, 7);
      opTime('one design page: every author number set against the bench', function () { Ds.checkClaims(p45, env.tubes); }, 5);
      if (cfg.fit) opTime('fit the 300B model to its data sheet (build time, not in the page)', function () { B.fitTube(env.tubes['300b'], { rounds: 3, iters: 1500, samples: 32 }); }, 3);
    }

    if (cfg.micro) {
      var p = env.tubes['45'].model, N = 1000000, s1 = 0, s2 = 0, t1, j;
      for (j = 0; j < 1000; j++) { s1 += env.B.plateCurrent(p, 250, -50 + (j % 100) * 0.1); s2 += env.wasm.plateCurrent(p.mu, p.ex, p.kg1, p.kp, p.kvb, 250, -50 + (j % 100) * 0.1); }
      t1 = now(); for (j = 0; j < N; j++) s1 += env.B.plateCurrent(p, 250, -50 + (j % 100) * 0.1); var tj = now() - t1;
      t1 = now(); for (j = 0; j < N; j++) s2 += env.wasm.plateCurrent(p.mu, p.ex, p.kg1, p.kp, p.kvb, 250, -50 + (j % 100) * 0.1); var tw = now() - t1;
      res.micro = { calls: N, jsNsPerCall: 1e6 * tj / N, wasmNsPerCall: 1e6 * tw / N, sumsAgree: Math.abs(s1 - s2) / Math.abs(s1), math: [] };
      // each maths function alone: the best of four runs of M calls, in nanoseconds a call
      var M = 2000000, best = function (fn) { var b = Infinity; for (var r = 0; r < 4; r++) { var t0 = now(), s = fn(); var dt = now() - t0; if (!isFinite(s)) throw new Error('not finite'); if (dt < b) b = dt; } return 1e6 * b / M; };
      MATH.forEach(function (name, w) {
        res.micro.math.push({
          fn: name,
          js: best(function () { return jsMathLoop(env.B, w, M, p); }),
          wasm: best(function () { return env.wasm.mathLoop(w, M, p.mu, p.ex, p.kg1, p.kp, p.kvb); }),
          wasmJsMath: best(function () { return env.wasmJs.mathLoop(w, M, p.mu, p.ex, p.kg1, p.kp, p.kvb); })
        });
      });
    }
    return res;
  }

  root.PocBench = { run: run, cases: cases, median: median, MATH: MATH };
})(typeof self !== 'undefined' ? self : this);
