/* SET amp designs: the plan (GAME.md section 28). An amplifier worked out backwards, as its builders do: the output
   valve first, then what plays into it and how much room the driver keeps, and from those the plate load and the bias,
   the valve before it, the supply and the filaments. Each step offers a few whole answers (kits): the parts with their
   values, what they make the amplifier do, and why.
   How an answer is found: a quick pass over thousands of working points (nine points on a straight load line, which
   agrees with the bench to three figures), then the best few built into the amplifier as it stands and run on the bench
   itself (E13, E14 and the simulation), so that nothing is offered that the bench has not played. What is not built yet
   is stood in for while it runs: a rail from outside, a regulator for a filament.
   A kit is a list of moves as the missions write them ([plot, stud, brick, values]), so a player can place its parts by
   hand one at a time, or take them all.
   In the browser it is window.GamePlan (after bench.js, work.js, modules.js, profile.js, game/board.js and game/goals.js); in Node,
   require('./game/plan.js'). Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../bench.js'), require('../work.js'), require('../modules.js'), require('./board.js'), require('./goals.js'), require('../profile.js'), require('../designs.js'), require('./catalogue.js'));
  else root.GamePlan = factory(root.Bench, root.Work, root.Modules, root.Board, root.GameGoals, root.Profile, root.Designs, root.Catalogue);
})(typeof self !== 'undefined' ? self : this, function (B, W, Ms, Bd, G, Pf, Ds, C) {
  'use strict';
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function sig(v, n) { return Number(Number(v).toPrecision(n || 3)); }
  function short(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function db(r) { return 20 * Math.log10(r); }
  function par(a, b) { return a * b / (a + b); }
  function series(list, v, up) {   // the nearest value of a series, or the next one up
    var d = Math.pow(10, Math.floor(Math.log10(v) + 1e-9)), x = v / d, best = null;
    list.concat([10]).forEach(function (e) { if (up ? best == null && e >= x * 0.999 : best == null || Math.abs(Math.log(e / x)) < Math.abs(Math.log(best / x))) best = e; });
    return sig((best == null ? 10 : best) * d, 3);
  }
  var E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2], E24 = [1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1], E6 = [1, 1.5, 2.2, 3.3, 4.7, 6.8];
  // the smallest rating on the shelf that is at least what is asked
  function rate(cat, type, need) { var c = ((cat.types[type] || {}).rating || {}).choices || []; for (var i = 0; i < c.length; i++) if (c[i] >= need) return c[i]; return c.length ? c[c.length - 1] : null; }

  // ------------------------------------------------------------------ the quick pass: a valve on a straight load
  var COS = []; for (var n0 = 0; n0 <= 7; n0++) { COS[n0] = []; for (var k0 = 0; k0 <= 8; k0++) COS[n0][k0] = Math.cos(n0 * k0 * Math.PI / 8); }
  // the plate current at grid voltage g, on the load line R through the resting point op { va, ia, vg, ra }
  function onLine(p, op, R, g, i0) {
    var h = function (i) { var v = op.va - (i - op.ia) * R; return B.plateCurrent(p, v > 0.5 ? v : 0.5, g) - i; };
    var a = i0, fa = h(a), b = a + fa / (1 + R / (op.ra || 2000)), fb = h(b), k = 0, near = Math.min(1e-7, 0.01 / R);   // (to a hundredth of a volt on a load that is nearly open)
    while (Math.abs(b - a) > near && k++ < 14) { var d = fb - fa; if (!d) break; var c = b - fb * (b - a) / d; if (!(c > 0)) c = 1e-9; a = b; fa = fb; b = c; fb = h(b); }
    return b;
  }
  /* A stage driven v volts peak at its grid: { a: swing in R (V peak), p: watts in R, h2, h3, thd, imin }. The point is held
     still (the bench moves it a little under drive), which is all a first pass needs. */
  function quick(p, op, R, v) {
    var y = [], i = op.ia, k, n;
    for (k = 4; k >= 0; k--) { i = onLine(p, op, R, op.vg + v * COS[1][k], i); y[k] = i; }
    for (i = op.ia, k = 5; k <= 8; k++) { i = onLine(p, op, R, op.vg + v * COS[1][k], i); y[k] = i; }
    var A = [], d = 0; for (n = 0; n <= 7; n++) { var s = y[0] + COS[n][8] * y[8]; for (k = 1; k < 8; k++) s += 2 * y[k] * COS[n][k]; A[n] = s / 8; if (n > 1) d += A[n] * A[n]; }
    var a1 = Math.abs(A[1]);
    return { a: a1 * R, p: a1 * a1 * R / 2, h2: Math.abs(A[2]) / a1, h3: Math.abs(A[3]) / a1, thd: Math.sqrt(d) / a1, imin: y[8] };
  }
  // as far as it goes: until the grid reaches 0 V, or the current falls to a twentieth of its rest
  function clip(p, op, R) {
    var v = Math.abs(op.vg), q = quick(p, op, R, v), k;
    if (!(q.imin >= 0.05 * op.ia)) { var lo = 0, hi = v; for (k = 0; k < 9; k++) { var m = (lo + hi) / 2; if (quick(p, op, R, m).imin >= 0.05 * op.ia) lo = m; else hi = m; } v = lo; q = quick(p, op, R, v); }
    q.v = v; return q;
  }
  // driven until it gives a volts peak: { v, thd, h2, … }
  function giving(p, op, R, a, gain) { var v = a / gain, q = quick(p, op, R, v); v *= a / q.a; q = quick(p, op, R, v); q.v = v; return q; }
  function pointAt(p, va, ia) { var vg = B.gridFor(p, va, ia); if (vg == null) return null; var s = B.slopes(p, va, vg); return { va: va, ia: ia, vg: vg, ra: s.ra, mu: s.mu, gm: s.gm }; }
  // the most volts a valve may have on its plate; a pentode run as a triode has its screen there as well
  function topVolts(t) { var L = t.limits || {}; return Math.min(L.va_v || 400, (t.model && t.model.law !== 'pentode' && L.vg2_v) || Infinity); }
  function modelled(t) { return !!(t && t.model && t.model.law !== 'pentode' && W.restPoint(t)); }

  // ------------------------------------------------------------------ the output valve: its points and its transformer
  /* The plan keeps a supply under 700 V: past that no capacitor on the shelf holds a rail's switch-on peak, and what is
     dangerous becomes unforgiving. A transmitting valve gives less than its sheet there, and the player may go on by hand. */
  var TOP_RAIL = 700, IRON = 1.08;   // IRON: the shelf's transformers add 4 % of each impedance in copper (Catalogue.optParams)
  function primaries(cat) { var f = ((cat.types['output-transformer'] || {}).fields || []).filter(function (q) { return q.id === 'zp_ohm'; })[0]; return (f && f.choices) || [2500, 3500, 5000]; }
  function outputPoints(t, cat) {
    var p = t.model, L = t.limits || {}, pt = W.restPoint(t), r0 = pointAt(p, pt.va, pt.ia_mA / 1000), top = topVolts(t), out = [], pa = L.pa_w || 10;
    var iTop = Math.min((L.ia_mA || 1e6) / 1000, 0.29);   // the shelf's transformers go to 300 mA
    primaries(cat).forEach(function (zp) {
      if (zp < 1.4 * r0.ra || zp > 9 * r0.ra) return;
      for (var a = 0; a <= 11; a++) {
        var va = 0.975 * top * (0.42 + 0.58 * a / 11);
        [0.4, 0.5, 0.6, 0.68, 0.76, 0.84, 0.9].forEach(function (q) {
          var ia = q * pa / va; if (ia > 0.95 * iTop) return;
          var op = pointAt(p, va, ia); if (!op || op.vg > -1.5 || (L.vg_max_neg && -op.vg > L.vg_max_neg)) return;
          var rail = va - op.vg + ia * 0.04 * zp; if (rail > TOP_RAIL) return;
          var R = IRON * zp, c = clip(p, op, R), i1 = c.a / R; if (!(c.v > 0.5)) return;
          out.push({ zp: zp, va: va, ia: ia, vg: op.vg, ra: op.ra, mu: op.mu, share: q, p: i1 * i1 * zp / 2, thd: c.thd, low: quick(p, op, R, c.v / 2).thd, need: c.v, rail: rail });
        });
      }
    });
    return out;
  }
  function most(list, score) { var best = null, top = -Infinity; list.forEach(function (x) { var s = score(x); if (s > top) { top = s; best = x; } }); return best; }
  /* The ways to run it. Balanced: the most power for its distortion, into a load of about three times the valve's resistance
     (less than that lets the speaker ring), the plate at four fifths of its rating or under and no higher than the sheet's
     own examples or six sevenths of its limit. More power: the plate near both limits. Cleaner: the least distortion at a
     quarter of its power, keeping half the most. Cooler: six tenths of the rating, for valves that should last. */
  var KNOWN = { ways: [], points: {}, n: 0 };   // worked out once: a valve's ways, and what each valve can swing
  function ways(t, cat) { for (var i = 0; i < KNOWN.ways.length; i++) if (KNOWN.ways[i].t === t) return KNOWN.ways[i].list; var list = waysOf(t, cat); KNOWN.ways.push({ t: t, list: list }); if (KNOWN.ways.length > 200) KNOWN.ways.shift(); return list; }
  /* What every output valve gives in the plan's first way, for the row of valves to begin from: the build works it out ahead
     (data.game.powers), since all of them take half a second. { <valve>: { p, rail, zp, va, ia, share } or 0 }. */
  function powers(cat) { var o = {}; Object.keys(cat.tubes).forEach(function (id) { var t = cat.tubes[id], c = modelled(t) && (t.limits || {}).pa_w >= 1 ? (ways(t, cat)[0] || {}).c : null; o[id] = c ? { p: sig(c.p, 4), rail: Math.round(c.rail), zp: c.zp, va: sig(c.va, 4), ia: sig(c.ia, 4), share: sig(c.share, 3) } : 0; }); return o; }
  function waysOf(t, cat) {
    var all = outputPoints(t, cat); if (!all.length) return [];
    var usual = Math.max(0.86 * topVolts(t), 1.02 * W.restPoint(t).va), damp = function (x) { var z = x.zp / x.ra; return z < 3 ? Math.pow(z / 3, 0.7) : 1; };
    var fair = function (x) { return damp(x) * x.p / (1 + Math.pow(x.thd / 0.07, 2)); }, upTo = function (q) { return function (x) { return x.share <= q && x.va <= usual; }; };
    var bal = most(all.filter(upTo(0.8)), fair) || most(all, fair), list = [{ id: 'balanced', c: bal }];
    var pow = most(all, function (x) { return Math.pow(damp(x), 0.5) * x.p / (1 + Math.pow(x.thd / 0.1, 4)); }), clean = most(all.filter(upTo(0.85)).filter(function (x) { return x.p >= 0.5 * bal.p; }), function (x) { return -x.low; }),
      cool = most(all.filter(upTo(0.6)), fair);
    if (pow && pow.p > 1.08 * bal.p) list.push({ id: 'power', c: pow });
    if (clean && clean.low < 0.85 * bal.low) list.push({ id: 'clean', c: clean });
    if (cool && cool.p < bal.p) list.push({ id: 'cool', c: cool });
    return list;
  }

  // ------------------------------------------------------------------ the valve before it
  function leakFor(t) { var L = t.limits || {}, m = Math.min(L.rg_self_ohm || L.rg_max_ohm || 220000, 470000), best = 47000; [47000, 100000, 150000, 220000, 330000, 470000].forEach(function (r) { if (r <= m * 1.001) best = r; }); return best; }
  // a valve that may drive another: a triode (or a pentode wired as one) of up to 16 W, not one unlike half of another bottle
  function mayDrive(t, out, need) { return modelled(t) && (t.limits || {}).pa_w <= (need < 12 ? 6 : 16) && (!t.other_half || (out && t.other_half === out.id)); }
  /* Every way one valve can swing need volts peak into the next grid leak rg with room for h times that, from a feed of at most
     vmax: on a plate resistor (feeds from two thirds of vmax up, resistors from two to seven times its own resistance), under a
     current source, or under a choke, whose plate may swing past its own supply; a valve of 5 W or more also at a fifth of its
     rating, where the makers of such valves run them as drivers. Each kind of load gives its cleanest point:
     { t, load, r, v (feed), va, ia, vg, gain, thd, room, sens }. */
  function driverPoints(t, need, h, vmax, rg) {
    var k = [t.id, sig(need, 5), sig(h, 4), Math.round(vmax), Math.round(rg)].join('/'), q = KNOWN.points[k]; if (q && q.t === t) return q.list.map(function (x) { return Object.assign({}, x); });
    var list = swings(t, need, h, vmax, rg); if (++KNOWN.n > 900) { KNOWN.points = {}; KNOWN.n = 0; } KNOWN.points[k] = { t: t, list: list }; return list.map(function (x) { return Object.assign({}, x); });
  }
  function swings(t, need, h, vmax, rg) {
    var p = t.model, L = t.limits || {}, pt = W.restPoint(t), r0 = pointAt(p, pt.va, pt.ia_mA / 1000), pa = (L.pa_w || 1), cool = pa >= 5 ? [0.2] : [], iTop = 0.9 * (L.ia_mA || 1e6) / 1000, top = topVolts(t), best = {};
    if (!r0) return [];
    // n: the turns up of an interstage transformer, whose plate then swings so much less
    function take(kind, r, v, op, R, n) {
      if (!op || op.vg > -0.6 || op.va > 0.97 * top || op.va * op.ia > 0.8 * pa || op.ia > iTop || (L.vg_max_neg && -op.vg > L.vg_max_neg)) return;
      var nd = need / (n || 1), c = clip(p, op, R); if (!(c.a >= h * nd)) return;
      var g = op.mu * R / (R + op.ra), q = giving(p, op, R, nd, g), as = kind + (n || '');
      // half a thousandth is as clean as any ear or most benches can tell: there the cooler point wins, and the one whose grid sits deeper
      var cost = (q.thd + 5e-4) * (1 + 0.25 * op.va * op.ia / pa) * (1 + 0.5 * Math.max(0, 1 + op.vg / 2));
      if (!best[as] || cost < best[as].cost) best[as] = { t: t, load: kind, n: n || 0, r: r, v: v, va: op.va, ia: op.ia, vg: op.vg, ra: op.ra, mu: op.mu, gm: op.gm, gain: need / q.v, thd: q.thd, h2: q.h2, room: db(c.a / nd), sens: q.v / Math.SQRT2, need: need, cost: cost };
    }
    [1, 0.86, 0.72].forEach(function (fv) {
      var V = Math.round(fv * vmax / 5) * 5;
      [2, 3, 4.5, 7].forEach(function (k) {
        var Rp = series(E12, k * r0.ra), R = par(Rp, rg); if (Rp < 1000) return;
        [0.28, 0.36, 0.44, 0.52, 0.6, 0.68].forEach(function (x) {
          var ia = x * V / Rp, va = V * (1 - x), op = null; if (va > top * 1.2) return;
          for (var j = 0; j < 3; j++) { op = pointAt(p, va, ia); if (!op) return; va = V * (1 - x) + op.vg; if (!(va > 10)) return; }
          take('resistor', Rp, V, pointAt(p, va, ia), R);
        });
      });
      var Rs = par(rg, 1e6);
      cool.concat([0.3, 0.45, 0.6, 0.72]).forEach(function (q) { for (var a = 0; a < 7; a++) { var va = Math.min(top, V) * (0.3 + 0.1 * a), ia = Math.min(q * pa / va, 0.9 * iTop, 0.04); if (va + h * need + 25 > V || ia < 0.0005) continue; take('ccs', null, V, pointAt(p, va, ia), Rs); } });
    });
    // the choke: all of the feed but its copper's drop and the bias is on the plate
    if (r0.ra <= 12000) cool.concat([0.35, 0.5, 0.65, 0.78]).forEach(function (q) { [1, 0.85, 0.7].forEach(function (fv) { var va = Math.min(top, 0.94 * vmax) * fv, ia = Math.min(q * pa / va, 0.9 * iTop, 0.026), op = pointAt(p, va, ia); if (!op || ia < 0.002) return; take('choke', null, Math.ceil((va - op.vg + ia * CHOKE.dcr) / 5) * 5, op, par(rg, 3e5)); }); });
    // E35: an interstage transformer, 1 : 1 or 1 : 2, takes the feed as a choke does; nothing loads it but its damper
    if (r0.ra <= 12000) [1, 2].forEach(function (n) { cool.concat([0.35, 0.5, 0.65, 0.78]).forEach(function (q) { [1, 0.85, 0.7].forEach(function (fv) { var va = Math.min(top, 0.94 * vmax) * fv, ia = Math.min(q * pa / va, 0.9 * iTop, 0.05), op = pointAt(p, va, ia); if (!op || ia < 0.002) return; take('interstage', null, Math.ceil((va - op.vg + ia * 150) / 5) * 5, op, 4e5 / (n * n), n); }); }); });
    return Object.keys(best).map(function (k) { return best[k]; });
  }
  /* What the amplifier behind a driver makes by itself at the level its distortion is read at: { h2 (the second harmonic, with the
     sign it has against the first stage's own), rest (what is not second harmonic), all, s (that level against the fullest) }. */
  function behind(T) {
    var d = T.run && T.run.e && T.run.e.dl, r = T.run && T.run.e.res, al = d && d.alone || []; if (!al.length || !r.maxOut) return null;
    var one = al[0].h2SignAtOutput || 1, h2 = al.reduce(function (a, x) { return a + (x.h2SignAtOutput || 1) * one * x.h2; }, 0); return { h2: h2, rest: Math.sqrt(Math.max(0, d.thd * d.thd - h2 * h2)), all: d.thd, s: Math.min(1, d.voutRms / r.maxOut.vrms) };
  }
  /* The whole amplifier's distortion with the driver x before it: a valve turns the wave over, so its second harmonic arrives against
     the next one's and takes from it. That is worth having but not to be leaned on: a speaker is 8 Ω at few of its frequencies, and
     where it is twice that the output valve makes about half as much and the driver no less. So a driver is judged by the mean of
     the two, which is lowest for one that makes a half to the whole of what the output valve does. */
  function withDriver(x, R) {
    if (!R) return { all: x.thd, counts: x.thd }; var d = x.h2 * R.s, whole = function (k) { var h = k * R.h2 - d, r = k * R.rest; return Math.sqrt(h * h + r * r); };
    return { all: whole(1), counts: (whole(1) + whole(0.5)) / 2 };
  }
  /* The valves that can: need, in volts peak at the next grid; h, the headroom as a factor; vsrc, what the source gives at full,
     in volts rms; R, what is behind it. Ranked by the distortion of the whole, with a mark against a stage that leaves the source
     short or wastes a great deal of it (more gain than is wanted is more noise). */
  function driverSearch(env, need, h, vmax, rg, vsrc, out, pF, built, R) {
    var list = [];
    Object.keys(env.tubes).forEach(function (id) {
      var t = env.tubes[id]; if (!mayDrive(t, out, need)) return;
      driverPoints(t, need, h, vmax, rg).forEach(function (x) { list.push(judge(x, t, need, vsrc, pF, built, R)); });
    });
    return list.sort(function (a, b) { return a.score - b.score; });
  }
  function judge(x, t, need, vsrc, pF, built, R) {
    var id = t.id; x.spare = db(vsrc / x.sens); x.top = reach(x, pF);
    // a third of a percent is as fine as fitted curves can tell two valves apart: under that, the rest decides
    x.whole = withDriver(x, R); x.behind = R ? R.all : null; var s = (x.whole.counts + 0.003) * fitness(x.spare);
    if (x.top) { if (x.top.hz < 60000) s *= 60000 / x.top.hz; if (x.top.share > 0.25) s *= x.top.share / 0.25; }
    if (W.isDH(t)) s *= need < 12 ? 2 : 1.25;                    // a filament supply of its own, and where the signal is small its hum and its ringing
    if (need < 12) s *= 1 + 0.12 * Math.max(0, ((t.limits || {}).pa_w || 1) - 2.5);   // a small valve does for a small signal
    if (x.load === 'ccs') s *= 1.1;                              // a board of its own, where a resistor would do as well
    if (x.load === 'interstage') { s *= 1.8; if (x.top && x.top.hz < 20000) s *= Math.pow(20000 / x.top.hz, 2); }   // costly too, and it has the last word on the treble
    if (x.load === 'choke') s *= 2;                              // a costly part that picks up hum: where nothing else swings enough
    if (built && built[id]) s *= built[id].here ? 0.7 : Math.max(0.75, Math.pow(0.93, built[id].used));   // builders have paired them, or have driven with it, and the more of them the better
    x.score = s; return x;
  }
  /* A valve that somebody asks for by name, whatever the search thinks of it: under the load it does best with, with the room asked
     for or else as much as it has. */
  function asked(t, q, need, h, vsrc, built, R, way) {
    var a = [h, h / 1.4, 1, 0.5], l = []; for (var i = 0; i < a.length && !l.length; i++) l = driverPoints(t, need, a[i], q.vmax, q.rg).filter(function (x) { return way ? isWay(x, way) : usual(x); });
    if (!l.length && way) return asked(t, q, need, h, vsrc, built, R, null);
    if (!l.length) l = [byHand(null, null, q, t, 'resistor', false)];
    l.forEach(function (x) { if (x.thd == null) { var R0 = par(x.r, q.rg), g = giving(t.model, x, R0, Math.min(need, 0.9 * clip(t.model, x, R0).a), x.mu * R0 / (R0 + x.ra)); x.thd = g.thd; x.h2 = g.h2; x.gain = x.mu * R0 / (R0 + x.ra); x.sens = need / x.gain / Math.SQRT2; } judge(x, t, need, vsrc, q.pF, built, R); });
    return l.sort(function (x, y) { return x.score - y.score; })[0] || null;
  }
  /* Is this point under the load asked for? way: '' for any, 'resistor', 'ccs', 'choke', 'interstage1' or 'interstage2'
     An interstage is costly and has the last word on the treble: offered on a card of its own, never picked unasked. */
  function isWay(x, way) { return !way || x.load + (x.n || '') === way; }
  function usual(x) { return x.load !== 'interstage'; }
  // the valves one may ask for: every triode the bench can work out, of up to 16 W
  function askable(rec, env) {
    var L = lastTube(rec), out = L >= 0 ? env.tubes[rec.stages[L].tube] : null;
    return Object.keys(env.tubes).map(function (id) { return env.tubes[id]; }).filter(function (t) { return mayDrive(t, out, 99); }).map(function (t) { return { id: t.id, name: short(t.name), dh: W.isDH(t), mu: sig(t.model.mu, 2) }; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'en', { numeric: true }); });
  }
  /* What the library's designs put before an output valve: { <valve>: { here: [designs that pair the two], load, used } }, from the
     designs' own records; used counts every design that runs it as a small valve, line stages too. */
  function builtWith(designs, out) {
    var o = {};
    Object.keys(designs || {}).forEach(function (id) {
      var d = designs[id], st = (d.stages || []).filter(function (s) { return s && s.tube; }), L = st.length - 1, n = d.type === 'preamp' ? L + 1 : L;
      for (var i = 0; i < n; i++) {
        var q = o[st[i].tube] = o[st[i].tube] || { here: null, load: null, used: 0 }; q.used++;
        if (d.type !== 'preamp' && i === L - 1 && st[L].tube === out) { var u = (st[i].load || {}).use || ''; (q.here = q.here || []).push(d); q.load = q.load || (/resistor/.test(u) ? 'resistor' : /interstage/.test(u) ? 'interstage' + Math.round(1 / (((st[i].load || {}).params || {}).ratio || 1)) : /choke|transformer/.test(u) ? 'choke' : 'ccs'); }
      }
    });
    return o;
  }
  // a plate choke as the shelf has them: 100 H for some 30 mA, 1.5 kΩ of copper
  var CHOKE = { l: 100, dcr: 1500, mA: 30 };
  /* What the next grid asks of a driver besides volts: its capacitance (grid to plate counts once more for each volt of gain) has
     to be charged through the driver's own resistance and by its own current. The corner in Hz, and the share of the driver's
     current that a full swing at 20 kHz takes; null where the valve's sheet gives no capacitances. */
  function gridLoad(t, gain) { var c = t && t.capacitance_pF; if (!c || c.grid_plate == null) return null; return ((c.grid_filament != null ? c.grid_filament : c.grid_cathode) || 0) + c.grid_plate * (1 + gain); }
  function reach(x, pF) {
    // through an interstage: its driver's resistance over the turns, with its own copper, into its own windings as well
    if (x.load === 'interstage') { var I = C.interParams(x.n, 18), rz = x.n * x.n * (x.ra + I.rp_ohm) + I.rs_ohm, c = (pF || 60) + I.cs_pF; return { hz: 1e12 / (2 * Math.PI * rz * c), share: 2 * Math.PI * 20000 * c * 1e-12 * x.need * x.n / x.ia }; }
    if (!pF) return null; var ro = x.load === 'resistor' ? par(x.ra, x.r) : x.ra; return { hz: 1e12 / (2 * Math.PI * ro * pF), share: 2 * Math.PI * 20000 * pF * 1e-12 * x.need / x.ia }; }
  // how well the gain suits the source: best with 2 to 10 dB in hand
  function fitness(spare) { return spare < -0.5 ? 4 + 0.6 * -spare : spare < 2 ? 1 + 0.12 * (2 - spare) : spare > 10 ? 1 + 0.05 * (spare - 10) : 1; }

  // ------------------------------------------------------------------ kits: parts as moves
  function M(plot, stud, key, v, rating) { var ch = {}; if (v) ch.v = v; if (rating != null) ch.rating = rating; return [plot, stud, key, ch]; }
  function wipe(rec, cat, key) {
    for (var k = 0; k < 12; k++) { var p = Bd.plotByKey(rec, cat, key); if (!p || !p.bricks.length) return rec; var r = Bd.remove(rec, cat, key, p.bricks.length - 1); if (r.error) return rec; rec = r.rec; }
    return rec;
  }
  function apply(rec, kit, cat) {
    var o = rec; (kit.clear || []).forEach(function (k) { o = wipe(o, cat, k); });
    var r = G.play(o, cat, kit.moves || []); if (r.error) return r;
    if (kit.set) { r.rec = clone(r.rec); r.rec.game = r.rec.game || {}; r.rec.game.plan = Object.assign({}, r.rec.game.plan, kit.set); }
    return r;
  }
  function planOf(rec) { return (rec.game && rec.game.plan) || {}; }
  function headroomOf(rec) { var h = planOf(rec).headroom; return h == null ? 6 : h; }
  function kindOf(rec) { return rec.type === 'preamp' ? 'line' : rec.type === 'headphone' ? 'headphone' : 'speaker'; }
  function lastTube(rec) { for (var i = (rec.stages || []).length - 1; i >= 0; i--) if (rec.stages[i].tube) return i; return -1; }
  function firstTube(rec) { for (var i = 0; i < (rec.stages || []).length; i++) if (rec.stages[i].tube) return i; return -1; }
  // ------------------------------------------------------------------ a transformer at the input (E34)
  /* Gain without a valve: the source into its primary, the volume control across its secondary. The shelf's goes 1 : 2, 1 : 4 or 1 : 8. */
  var STEPS = [2, 4, 8];
  function stepAt(rec, cat) { var p = Bd.plotByKey(rec, cat, 'input'); return p ? p.bricks.map(function (b) { return b.type; }).indexOf('input-transformer') : -1; }
  function stepOf(rec, cat) { var i = stepAt(rec, cat); return i < 0 ? 0 : Number(Bd.plotByKey(rec, cat, 'input').bricks[i].v.ratio) || 0; }
  // the record with one of n, or (n 0) without any; what else stands at the input stays
  function withStep(rec, cat, n) {
    var i = stepAt(rec, cat), r; if (!n) r = i < 0 ? { rec: rec } : Bd.remove(rec, cat, 'input', i);
    else if (i >= 0) r = Bd.change(rec, cat, 'input', i, { v: { ratio: n } }); else { var b = clone(cat.byKey['input-transformer']); b.v.ratio = n; r = Bd.put(rec, cat, 'input', 'step', b); }
    return r.error ? rec : r.rec;
  }
  // the source as the first grid finds it: its volts, and those the turns make of them
  function fedBy(rec, cat) {
    var s = sourceOf(rec, cat), x = stepOf(rec, cat) ? Ds.inputSource(rec.input) : null;
    return x && x.step ? Object.assign({}, s, { v_rms: s.v_rms * B.stepGain({ source: Object.assign({ rsrc: s.r_ohm }, x) }), from: s.v_rms, step: x.step.n }) : s;
  }
  /* E35: a resistor across an interstage's secondary where a driver of low resistance lets it ring: the lightest that takes the
     rise under a decibel and a half. */
  function calm(rec, cat, i, run) {
    var c = clone(run.e.chain), L; B.prepare(c); L = c.stages[i] && c.stages[i].load; if (!L || !B.hasTop(c.stages[i])) return rec; var pick = 0, h = B.highHump(c); if (!h || h.db <= 1.5) return rec;
    [220000, 150000, 100000, 68000, 47000, 33000, 22000, 15000].some(function (r) { L.damping = r; h = B.highHump(c); pick = r; return !h || h.db <= 1.5; });
    var q = Bd.change(rec, cat, 'plate' + i, 0, { v: { damping_ohm: pick } }); return q.error ? rec : q.rec;
  }
  /* What the shelf's 1 : n would make of the source, into a volume control of 100 kΩ: { v } in volts, and ok, whether the treble
     stays: the source's resistance times the turns squared has the windings' capacitance to drive. */
  function wouldGive(src, n) {
    var p = C.stepParams({ ratio: n }), ch = { source: { rsrc: src.r_ohm, step: { n: n, rp: p.rp_ohm, rs: p.rs_ohm, rg: 100000 } } }; return { v: src.v_rms * B.stepGain(ch), ok: 1e12 / (2 * Math.PI * B.stepZ(ch) * p.cs_pF) >= 20000 && 50 * src.v_rms / p.v50_v <= 30 };
  }
  // the ratios that bring the source to v volts rms, with spare dB over it
  function enough(src, v, spare) { return STEPS.filter(function (n) { var g = wouldGive(src, n); return g.ok && db(g.v / v) >= spare; }); }
  // the input's transformer changed by hand while the plan is open: with a driver there, its volume control and its damper follow
  function putStep(rec, n, env, cat) {
    var o = withStep(rec, cat, n), T; if (lastTube(o) - firstTube(o) < 1 || !filled(o, cat, 'input')) return o;
    T = trial(o, env, cat); if (T.error) return o; var q = setPot(o, cat, potMoves(o, cat, T.run)); if (!q.error) o = q.rec; if (!n) return o; T = trial(o, env, cat); return T.error ? o : damp(o, cat, T.run);
  }
  /* Its damper: a resistor and a capacitor across the secondary, of the shelf's, that take its ring down to half a decibel and
     leave the most treble, the capacitor no larger than that is worth; none where nothing rings. Worked out on the chain as it was just run. */
  function damp(rec, cat, run) {
    var i = stepAt(rec, cat), ch = run && run.e && run.e.chain; if (i < 0 || !ch || !B.stepOf(ch)) return rec;
    var c = clone(ch), t; B.prepare(c); t = B.stepOf(c); t.rz = t.cz_pF = 0; var h0 = B.highHump(c), best = { rz: 0, cz: 0, s: 0 };
    if (h0 && h0.db > 1) {
      var F = {}; cat.types['input-transformer'].fields.forEach(function (f) { F[f.id] = f.choices; }); var C1 = t.cs_pF || 100, z0 = Math.sqrt(t.ll / (C1 * 1e-12)); best = null;
      F.rz_ohm.forEach(function (r) { if (r < 0.3 * z0 || r > 3 * z0) return; F.cz_pF.forEach(function (q) { if (q < 0.7 * C1 || q > 8 * C1) return; t.rz = r; t.cz_pF = q; var h = B.highHump(c), top = B.highCut(c) || 1e5, s1 = (h ? h.db - 0.5 : 0) * 4 - Math.log(top) + 0.3 * Math.log(q / C1); if (!best || s1 < best.s) best = { rz: r, cz: q, s: s1 }; }); });
      if (!best) best = { rz: 0, cz: 0 };
    }
    var v = Bd.plotByKey(rec, cat, 'input').bricks[i].v; if (Number(v.rz_ohm || 0) === best.rz && Number(v.cz_pF || 0) === best.cz) return rec;
    var r = Bd.change(rec, cat, 'input', i, { v: { rz_ohm: best.rz, cz_pF: best.cz } }); return r.error ? rec : r.rec;
  }
  function sourceOf(rec, cat) { var s = cat.sources[(rec.game || {}).source]; return s && s.v_rms ? s : { v_rms: 2, r_ohm: 100 }; }

  /* A cathode resistor and its capacitor for a point: the resistor on the E24 series at twice the watts it sheds, the capacitor so
     that the cathode holds still down to f0. */
  function biasMoves(cat, key, op, Rac, f0) {
    var rk = series(E24, -op.vg / op.ia), zk = par(rk, (op.ra + Rac) / (op.mu + 1)), c = series(E6, clamp(1e6 / (2 * Math.PI * (f0 || 4) * zk), 10, 1000), true);
    return [M(key, 'cathode', 'resistor', { value: rk }, rate(cat, 'resistor', 2 * op.ia * op.ia * rk)), M(key, 'cathode', 'capacitor', { value: c }, rate(cat, 'capacitor', -1.35 * op.vg))];
  }
  function outputKit(rec, cat, way, c, L) {
    var t = cat.tubes[rec.stages[L].tube], set = kindOf(rec) === 'headphone' ? 'headphone' : 'speaker', name = short(t.name);
    var id = way.id, title = { balanced: 'Balanced', power: 'More power', clean: 'Cleaner', cool: 'Cooler' }[id] || 'Balanced';
    return { step: 'output', id: id, title: title, art: { key: 'output-transformer', v: { zp_ohm: c.zp, set: set } }, tag: id === 'balanced' ? 'best' : null, clear: ['plate' + L, 'bias' + L],
      moves: [M('plate' + L, 'plate', 'output-transformer', { zp_ohm: c.zp, set: set }, rate(cat, 'output-transformer', 1.15e3 * c.ia))].concat(biasMoves(cat, 'bias' + L, c, IRON * c.zp)),
      set: { way: id, share: sig(c.share, 2), rail: Math.round(c.rail) }, c: c, name: name };
  }


  // ------------------------------------------------------------------ the driver's kit
  var PEAK = 1.36;   // before the valves draw, a rail climbs to the winding's peak: at most this much over its working volts
  function volts(v) { return (Math.abs(v) >= 100 ? Math.round(v) : sig(v, 2)) + ' V'; }
  function ohms(v) { return v >= 1e6 ? sig(v / 1e6, 3) + ' MΩ' : v >= 1000 ? sig(v / 1000, 3) + ' kΩ' : sig(v, 3) + ' Ω'; }
  function mA(i) { return (i < 0.01 ? sig(i * 1000, 2) : Math.round(i * 1000)) + ' mA'; }
  // the volume control: the largest whose own resistance (a quarter of it, at worst) still passes 80 kHz into the first grid
  /* behind a step-up also large enough that the source, which sees it over the turns squared, is not loaded: ten times its own
     resistance and a kilohm at least, up to 100 kΩ */
  function potFor(cat, t, gain, n, rs) {
    if (n) { var pot = potFor(cat, t, gain), want = Math.min(100000, n * n * Math.max(1000, 10 * (rs || 100))), all = (((cat.types.pot || {}).fields || [])[0] || {}).choices || [50000]; return Math.max(pot, all.filter(function (r) { return r >= want; })[0] || 100000); }
    var pF = gridLoad(t, gain), c = (((cat.types.pot || {}).fields || [])[0] || {}).choices || [50000], best = 10000;
    if (!pF) return 50000;
    c.forEach(function (r) { if (r <= 100000 && 1e12 / (2 * Math.PI * (r / 4) * pF) >= 80000) best = r; }); return best;
  }
  /* x: a point from driverPoints; k: the stage it feeds. Where that stage is the first, the valve goes in a new socket before it and
     the numbers after it move up by one; where a valve stands before it already, it takes that one's place. rail: the B+ the
     feed is dropped from. */
  function driverKit(rec, cat, x, k, rail) {
    var has = k > 0, d = has ? k - 1 : 0, t = x.t, R = x.load === 'resistor' ? par(x.r, x.rg) : x.load === 'interstage' ? 1e5 : par(x.rg, x.load === 'ccs' ? 1e6 : 3e5), ro = x.load === 'resistor' ? par(x.ra, x.r) : x.ra, moves = [], clear = [];
    if (has) clear = ['couple' + d, 'feed' + d, 'plate' + d, 'bias' + d];
    moves.push(M(has ? 'stage' + d : 'new', 'valve', 'valve:' + t.id));
    if (x.load === 'resistor') moves.push(M('plate' + d, 'plate', 'resistor', { value: x.r }, rate(cat, 'resistor', 2 * x.ia * x.ia * x.r)));
    else if (x.load === 'ccs') moves.push(M('plate' + d, 'board', 'board:ccs-load', { current: sig(x.ia * 1000, 2) }));
    else if (x.load === 'interstage') { var mA0 = rate(cat, 'interstage-transformer', 1100 * x.ia); moves.push(M('plate' + d, 'plate', 'interstage-transformer', C.interParams(x.n, mA0), mA0)); }
    else moves.push(M('plate' + d, 'plate', 'choke', { l_h: CHOKE.l, dcr_ohm: CHOKE.dcr }, CHOKE.mA));
    moves = moves.concat(biasMoves(cat, 'bias' + d, x, R, 5));
    // the capacitor between: 3 Hz into the grid leak; it holds the driver's whole feed at switch-on
    if (x.load !== 'interstage') moves.push(M('couple' + d, 'in', 'capacitor', { value: series(E6, 1e6 / (2 * Math.PI * 3 * (x.rg + ro)), true) }, rate(cat, 'capacitor', PEAK * rail)), M('couple' + d, 'grid', 'resistor', { value: x.rg }, 1));
    // a dropper of its own: the rail's ripple goes through it, and the driver's share of the voltage is lost in it
    var rd = series(E12, Math.max(1000, (rail - x.v) / x.ia)), cd = 47;
    moves.push(M('feed' + d, 'in', 'resistor', { value: rd }, rate(cat, 'resistor', 2 * x.ia * x.ia * rd)), M('feed' + d, 'out', 'capacitor', { value: cd }, rate(cat, 'capacitor', PEAK * rail)));
    var load = x.load === 'interstage' ? 'an interstage transformer' : x.load === 'resistor' ? 'a ' + ohms(x.r) + ' plate resistor' : x.load === 'ccs' ? 'a current source' : 'a plate choke';
    return { step: 'driver', id: t.id + '-' + x.load + (x.n || ''), title: short(t.name), under: x.load === 'interstage' ? '1 : ' + x.n + ' interstage' : x.load === 'resistor' ? ohms(x.r) : x.load === 'ccs' ? 'current source' : 'plate choke', art: { key: 'valve:' + t.id }, clear: clear, moves: moves, x: x, load: load, d: d };
  }
  // the volume control for whatever valve now comes first
  function potMoves(rec, cat, run) {
    var i = firstTube(rec); if (i < 0) return []; var t = cat.tubes[rec.stages[i].tube], e = run && run.e, s = e && e.chain && e.chain.stages[i], g = s ? Math.abs(B.stageGain(s)) * (s.load && s.load.kind === 'transformer' ? s.load.ratio || 1 : 1) : 10;
    return [M('input', 'in', 'pot', { value: potFor(cat, t, g, stepOf(rec, cat), sourceOf(rec, cat).r_ohm) })];
  }
  // the volume control put in, in the place of what drove the grid before; a transformer in front of it stays
  function setPot(rec, cat, pm) {
    var o = rec, p = Bd.plotByKey(o, cat, 'input'); for (var i = p.bricks.length - 1; i >= 0; i--) if (p.bricks[i].stud !== 'step') { var r = Bd.remove(o, cat, 'input', i); if (!r.error) o = r.rec; } return G.play(o, cat, pm);
  }

  // ------------------------------------------------------------------ the filaments and heaters
  /* One board to each directly heated valve and one winding for the rest. way: 'coleman' (a current source made for filaments),
     'lm317', 'cv' (a constant voltage) or 'ac' (a winding and a hum pot). Each board's raw supply is set just high enough for its
     regulator to hold at the ripple's trough. */
  function filamentMoves(rec, cat, way) {
    var moves = [], clear = [], ids = { coleman: 'coleman-filament-regulator', lm317: 'lm317-filament', cv: 'cv-filament' }, warm = [];
    (rec.stages || []).forEach(function (s, i) {
      var t = s.tube && cat.tubes[s.tube]; if (!t) return;
      if (!W.isDH(t)) { warm.push(t); return; }
      clear.push('fil' + i); var F = t.filament || {}, n = s.parallel > 1 ? s.parallel : 1, a = (F.a || 1) * n, v = F.v || 2.5;
      if (way === 'ac') { moves.push(M('fil' + i, 'ac', 'heater-winding', { value: v })); return; }
      var id = a > (way === 'lm317' ? 1.4 : way === 'cv' ? 2.9 : 3.4) ? null : ids[way];
      // more current than these regulators pass: rectified, filtered and with a hum pot, which holds its hum down to a tenth of AC's
      if (!id) { moves.push(a <= 5 ? M('fil' + i, 'board', 'board:crc-filament', { c_uF: 47000, r_ohm: sig(clamp(0.6 / a, 0.05, 1), 1) }) : M('fil' + i, 'ac', 'heater-winding', { value: v })); return; }
      var c = series([1, 1.5, 2.2, 3.3, 4.7, 6.8], clamp(a * 10000, 4700, 47000), true), rr = sig(clamp(0.2 / a, 0.05, 0.5), 1), drop = way === 'coleman' ? 3.5 : 3;
      moves.push(M('fil' + i, 'board', 'board:' + id, { raw_v: Math.ceil(2 * (v + drop + 0.9 + a / (200 * c * 1e-6))) / 2, raw_c_uF: c, raw_r_ohm: rr }));
    });
    if (warm.length) { clear.push('heater'); moves.push(M('heater', 'ac', 'heater-winding', { value: (warm[0].filament || {}).v || 6.3 })); }
    return { moves: moves, clear: clear, direct: (rec.stages || []).filter(function (s) { return s.tube && W.isDH(cat.tubes[s.tube]); }).length, warm: warm.length };
  }

  // ------------------------------------------------------------------ a line stage's one valve
  /* What a line stage has to give: the 2 V rms that fills most power amplifiers, and the headroom over it. Its valve may work
     under a gyrator (a current source whose output is as stiff as a follower), a current source, a plain resistor, a choke, or
     into an output transformer; a directly heated one takes its bias in the filament's return where that is possible, as most
     of the library's do. */
  var LINE_V = 2, LEAK = 470000;
  function linePoints(t, h, RL) {
    var p = t.model, L = t.limits || {}, need = LINE_V * Math.SQRT2, top = topVolts(t), vmax = Math.min(320, 1.15 * top + 60), pt = W.restPoint(t), r0 = pt && pointAt(p, pt.va, pt.ia_mA / 1000), out = [];
    if (!r0) return out;
    driverPoints(t, need, h, vmax, par(RL, LEAK)).filter(usual).forEach(function (x) { out.push(x); });
    driverPoints(t, need, h, vmax, 1e7).filter(function (x) { return x.load === 'ccs'; }).forEach(function (x) { out.push(Object.assign({}, x, { load: 'gyrator' })); });
    var best = null;
    [5000, 7000, 10000, 15000, 25000].forEach(function (zp) {
      if (zp < 2.5 * r0.ra) return; var n = Math.sqrt(zp / 600), R = n * n * par(RL, LEAK);
      [0.4, 0.55, 0.7].forEach(function (q) { [0.55, 0.7, 0.85, 0.95].forEach(function (fv) {
        var va = fv * top, ia = Math.min(q * (L.pa_w || 1) / va, 0.9 * (L.ia_mA || 1e6) / 1000, 0.028), op = pointAt(p, va, ia); if (!op || op.vg > -0.8 || ia < 0.002) return;
        var c = clip(p, op, R); if (!(c.a >= h * need * n)) return; var d = giving(p, op, R, need * n, op.mu * R / (R + op.ra));
        if (!best || d.thd < best.thd) best = { t: t, load: 'transformer', zp: zp, v: Math.ceil((va - op.vg + 0.04 * zp * ia) / 5) * 5, va: va, ia: ia, vg: op.vg, ra: op.ra, mu: op.mu, gm: op.gm, thd: d.thd, h2: d.h2, gain: need / d.v, room: db(c.a / (need * n)), sens: d.v / Math.SQRT2, need: need };
      }); });
    });
    if (best) out.push(best);
    return out;
  }
  function lineKit(rec, cat, x, L, plain) {
    var t = x.t, F = t.filament || {}, moves = [], clear = ['couple' + L, 'plate' + L, 'bias' + L], k = 'plate' + L, bias = -x.vg, a = F.a || 0, vf = F.v || 0;
    var R = x.load === 'resistor' ? par(x.r, 43000) : x.load === 'transformer' ? x.zp / 600 * 43000 : x.load === 'gyrator' ? 1e6 : 43000;
    if (x.load === 'resistor') moves.push(M(k, 'plate', 'resistor', { value: x.r }, rate(cat, 'resistor', 2 * x.ia * x.ia * x.r)));
    else if (x.load === 'choke') moves.push(M(k, 'plate', 'choke', { l_h: CHOKE.l, dcr_ohm: CHOKE.dcr }, CHOKE.mA));
    else if (x.load === 'transformer') moves.push(M(k, 'plate', 'output-transformer', { zp_ohm: x.zp, set: 'line' }, rate(cat, 'output-transformer', 1.15e3 * x.ia)));
    else moves.push(M(k, 'board', x.load === 'gyrator' ? 'board:bartola-gyrator' : 'board:ccs-load', { current: sig(x.ia * 1000, 2) }));
    var rf = W.isDH(t) && a ? (bias - vf / 2) / (x.ia + a) : 0, inFil = !plain && rf >= 1 && a <= 2 && Math.pow(x.ia + a, 2) * rf <= 12;
    if (inFil) {
      var vb = sig(bias - vf / 2, 3), c = series(E6, clamp(a * 10000, 4700, 47000), true);
      clear.push('fil' + L);
      moves = [M('fil' + L, 'board', 'board:coleman-filament-regulator', { raw_v: Math.ceil(2 * (vf + vb + 3.5 + 0.9 + a / (200 * c * 1e-6))) / 2, bias_v: vb, raw_c_uF: c, raw_r_ohm: sig(clamp(0.2 / a, 0.05, 0.5), 1) }),
        M('bias' + L, 'return', 'resistor', { value: series(E24, rf) }, rate(cat, 'resistor', 1.8 * Math.pow(x.ia + a, 2) * rf))].concat(moves);
    } else moves = moves.concat(biasMoves(cat, 'bias' + L, x, R, 4));
    if (x.load !== 'transformer') moves.push(M('couple' + L, 'in', 'capacitor', { value: series(E6, 1e6 / (2 * Math.PI * 3 * 43000), true) }, rate(cat, 'capacitor', PEAK * x.v)), M('couple' + L, 'grid', 'resistor', { value: LEAK }, 0.5));
    var words = { resistor: ['A plain resistor', ohms(x.r)], ccs: ['A current source', mA(x.ia)], gyrator: ['A gyrator', mA(x.ia)], choke: ['A plate choke', CHOKE.l + ' H'], transformer: ['A line transformer', ohms(x.zp) + ' : 600 Ω'] }[x.load];
    return { step: 'output', id: x.load + (inFil ? '-filament' : ''), title: words[0], under: words[1] + (W.isDH(t) ? inFil ? ', bias in the filament' : ', a cathode capacitor' : ''), art: x.load === 'resistor' ? { key: 'resistor', v: { value: x.r } } : x.load === 'choke' ? { key: 'choke', v: { l_h: CHOKE.l, dcr_ohm: CHOKE.dcr } } : x.load === 'transformer' ? { key: 'output-transformer', v: { zp_ohm: x.zp, set: 'line' } } : { key: x.load === 'gyrator' ? 'board:bartola-gyrator' : 'board:ccs-load' },
      clear: clear, moves: moves, set: { way: x.load, rail: x.v }, x: x, inFilament: inFil };
  }
  function lineOptions(rec, env, cat) {
    var L = lastTube(rec), t = cat.tubes[rec.stages[L].tube], h = Math.pow(10, headroomOf(rec) / 20), rank = ['transformer', 'gyrator', 'resistor', 'ccs', 'choke'];
    var kits = []; linePoints(t, h, (rec.load || {}).ohms || 47000).sort(function (a, b) { return rank.indexOf(a.load) - rank.indexOf(b.load); }).forEach(function (x) {
      var k = lineKit(rec, cat, x, L); kits.push(k); if (k.inFilament && (x.load === 'gyrator' || x.load === 'transformer')) kits.push(lineKit(rec, cat, x, L, true));
    });
    return kits.slice(0, 7);
  }
  /* Of a line stage's ways the quietest leads, with a mark against an output that a cable or the next input would load, and against
     distortion anyone could measure. */
  function lineRank(k) { var f = k.f; if (!f || f.error || f.bad.length) return 1e9; return 20 * Math.log10(f.quiet || 1e-6) + (f.zout > 2500 ? 4 * Math.log(f.zout / 2500) / Math.LN2 : 0) + (f.thd > 5e-4 ? 6 * Math.log(f.thd / 5e-4) / Math.LN2 : 0) + (k.id === 'choke' ? 4 : 0); }

  // ------------------------------------------------------------------ playing it
  function filled(rec, cat, key) { var p = Bd.plotByKey(rec, cat, key); return !!(p && p.bricks.length); }
  /* The rail the output valve wants with the parts now on it: where its plate sheds the share of its rating the plan runs it
     at (four fifths, unless a way was picked), the bias being what its cathode resistor then drops. */
  function railOf(rec, cat) {
    var L = lastTube(rec), s = L >= 0 ? rec.stages[L] : null, t = s && cat.tubes[s.tube], P0 = planOf(rec); if (!t || !t.model) return null;
    if (kindOf(rec) === 'line') { var pt = W.restPoint(t); return P0.rail || (pt ? Math.min(300, Math.round(1.5 * pt.va)) : null); }
    var rk = s.bias && s.bias.params && s.bias.params.r_ohm, vf = s.bias && s.bias.use === 'fixed-bias' ? Math.abs(s.bias.params.v) : 0, rp = (s.load && s.load.params && (s.load.params.rp_ohm || s.load.params.dcr_ohm)) || 0;
    if (!rk && !vf) return P0.rail || null;
    var n = s.parallel > 1 ? s.parallel : 1, pa = (P0.share || 0.8) * ((t.limits || {}).pa_w || 10), top = topVolts(t), lo = pa / top, hi = Math.min(pa / 40, 3), f = function (i) { var vg = B.gridFor(t.model, pa / i, i); return vg == null ? 1 : vg + (vf || i * n * rk); };
    if (f(lo) >= 0) hi = lo; else for (var k = 0; k < 40; k++) { var m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
    var ia = hi, va = pa / ia; return Math.round(Math.min(va, 0.975 * top) + (vf ? 0 : ia * n * rk) + ia * n * rp);
  }
  /* The amplifier as it stands, run on the bench, what is not built yet stood in for: a rail from outside at rail volts, a
     filament board or a heater winding where a valve has none, a volume control. { rec, run, figs } or { error }. */
  function trial(rec, env, cat, rail) {
    var o = rec, put = function (m) { var q = G.play(o, cat, [m]); if (!q.error) o = q.rec; };
    if (!filled(o, cat, 'input')) put(M('input', 'in', 'pot', { value: 100000 }));
    if (!filled(o, cat, 'bplus')) put(M('bplus', 'board', 'lab-supply', { value: rail || railOf(rec, cat) || 300 }));
    filamentMoves(o, cat, 'coleman').moves.forEach(function (m) { if (!filled(o, cat, m[0])) put(m); });
    var L = G.run(o, env, cat); if (L.error || L.blocked) return { error: L.error || L.blocked[0].text, rec: o };
    return { rec: o, run: L, figs: G.figures(L, o, cat) };
  }
  // the first valve's grid at the amplifier's full output: V peak it needs, and what the source has to spare over it, in dB
  function needOf(T, src) { var r = T.run.e.res, v = r.maxIn && r.maxIn.vinPk; return { v: v, rms: v / Math.SQRT2, spare: db(src.v_rms * Math.SQRT2 / v) }; }
  /* How much further than the output valve asks each stage before it can go, in dB: what it swings when its own grid reaches 0 V
     against what it swings when the amplifier is at its fullest. */
  function roomOf(T) {
    var e = T.run.e, st = e.chain.stages, v = e.res.maxIn && e.res.maxIn.vinPk, out = null; if (!v || st.length < 2) return null;
    var tr = B.trace(e.chain, v, 32).trace;
    for (var i = 0; i < st.length - 1; i++) {
      var c = st[i], q = T.run.sp.rows[i]; if (c.kind !== 'triode' || c.pair || !q || q.va == null) continue;
      var p = c.tube, op = { va: q.va, ia: q.ia, vg: q.vg, ra: c.small.ra }, T1 = c.load.kind === 'transformer' ? Math.abs(B.stageGain(c)) * (c.small.ra + (c.small.mu + 1) * (c.rk_ac || 0) + c.R) / (c.small.mu * c.R) : 1, a = clip(p, op, c.R).a * T1, w = B.spectrum(tr[i].out, 1)[1], r = db(a / w);   // (a transformer hands on its plate's swing times its turns)
      if (out == null || r < out) out = r;
    }
    return out;
  }

  // ------------------------------------------------------------------ the supply
  /* The kinds a builder chooses between; each rectifier valve with the most current and the largest first capacitor it is asked
     for here. The winding is found by running the ladder until the rail stands where the output valve wants it. */
  var RECTS = [{ id: 'ez80', mA: 80, c1: 33, v: 330 }, { id: '5y3gt', mA: 115, c1: 10, v: 420 }, { id: 'gz34', mA: 225, c1: 47, v: 520 }, { id: '5u4gb', mA: 265, c1: 33, v: 540 }, { id: '5r4gy', mA: 225, c1: 4.7, v: 760 }];
  // a filter choke for a current: henries, copper and rating, as the catalogues' own go
  function chokeFor(i) { return i <= 0.045 ? { l: 20, dcr: 390, mA: 50 } : i <= 0.12 ? { l: 10, dcr: 150, mA: 150 } : i <= 0.16 ? { l: 10, dcr: 100, mA: 200 } : i <= 0.25 ? { l: 8, dcr: 68, mA: 300 } : i <= 0.42 ? { l: 5, dcr: 39, mA: 500 } : { l: 4, dcr: 25, mA: 750 }; }
  function supplyParams(o) {
    var p = { rect: o.rect, wave: 'ct', hz: o.hz || 50, sections: o.sections, v_ac_rms: o.v, r_ohm: o.r, c1_uF: o.c1, load_mA: o.mA };
    for (var k = 1; k <= o.sections; k++) { if (o.kind === 'rc') p['r' + k + '_ohm'] = o.rs; else p['l' + k + '_h'] = o.l; p['c' + (k + 1) + '_uF'] = o.c; }
    if (o.kind !== 'rc') p.dcr_ohm = o.dcr; return p;
  }
  function supplySolve(cat, o, rail) {
    o.rail = rail; var m = cat.reg[o.kind === 'rc' ? 'bplus-rc-supply' : 'bplus-supply'], S = null, k; o.v = clamp(Math.round(rail / 1.15 / 5) * 5, 100, 1200); if (!m) return null;
    for (k = 0; k < 7; k++) { S = Ms.simOf(m, supplyParams(o), 'steady'); var v = S.load.v, nv = clamp(Math.round(o.v * (1 + 0.95 * (rail - v) / v) / 5) * 5, 100, 1200); if (nv === o.v) break; o.v = nv; }
    o.out = S.load.v; o.peak = S.noLoad; return o;
  }
  // a supply's parts as moves
  function supplyMoves(cat, o) {
    var vr = 1.04 * Math.max(o.peak || 0, o.out), cap = function (stud, uF) { return M('bplus', stud, 'capacitor', { value: uF }, rate(cat, 'capacitor', vr)); };
    var mv = [M('bplus', 'ac', 'winding', { v_rms: o.v, r_ohm: o.r, wave: 'ct', hz: o.hz || 50 }, rate(cat, 'winding', 1.4 * o.mA)), M('bplus', 'rect', 'rect:' + o.rect), cap('c1', o.c1)];
    for (var k = 1; k <= o.sections; k++) {
      if (o.kind === 'rc') mv.push(M('bplus', 's' + k, 'resistor', { value: o.rs }, rate(cat, 'resistor', 2e-6 * o.mA * o.mA * o.rs))); else mv.push(M('bplus', 's' + k, 'choke', { l_h: o.l, dcr_ohm: o.dcr }, o.lmA));
      mv.push(cap('c' + (k + 1), o.c));
    }
    return mv;
  }
  function supplyKinds(rail, total) {
    var L = chokeFor(total), mA0 = sig(total * 1000, 3), base = { mA: mA0, l: L.l, dcr: L.dcr, lmA: L.mA, sections: 1, c: 100 }, out = [];
    var tube = RECTS.filter(function (q) { return mA0 <= q.mA && rail <= q.v; })[0], big = rail > 480 ? 47 : 100;
    var r = function (reg) { return series(E12, clamp(reg * rail / total, 10, 390)); };
    if (tube) out.push(Object.assign({}, base, { id: 'valve', rect: tube.id, kind: 'choke', r: Math.max(r(0.045), tube.id === 'ez80' ? 150 : 56), c1: tube.c1, c: big }));
    out.push(Object.assign({}, base, { id: 'choke', rect: 'si', kind: 'choke', r: r(0.04), c1: rail > 480 ? 22 : 47, c: big }));
    out.push(Object.assign({}, base, { id: 'rc', rect: 'si', kind: 'rc', r: r(0.04), c1: big, c: rail > 480 ? 100 : 220, sections: 2, rs: series(E12, clamp((total < 0.12 ? 0.045 : 0.02) * rail / total, 22, 1000)) }));
    return out;
  }

  // ------------------------------------------------------------------ the steps, and what each offers
  function nameOf(cat, id) { var t = cat.tubes[id]; return t ? short(t.name) : id; }
  // the valves and what stands on them, as a number: whether the plan's last word on them still holds
  function stamp(rec) { var s = JSON.stringify((rec.stages || []).map(function (q) { return [q.tube, q.parallel, q.bias, q.load, q.couple]; })), h = 5381; for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h; }
  /* What the driver on the bench no longer does: the headroom was raised, or a smaller source plugged in, since it was picked.
     { room } or { need } or null; only while the valves are as the plan left them. A driver that the player chose knowing that it
     falls short (now.fine: the headroom asked for then) lacks nothing until more is asked of it. */
  function lacks(rec, cat) {
    var w = planOf(rec).now, L = lastTube(rec); if (!w || L < 1 || kindOf(rec) === 'line' || w.of !== stamp(rec)) return null;
    if (w.room != null && w.room < headroomOf(rec) - 1.5 && !(w.fine >= headroomOf(rec))) return { room: w.room };
    return short_(rec, cat, w) && L - firstTube(rec) < 2 && !(planOf(rec).said || {}).more ? { need: needNow(rec, cat, w) } : null;
  }
  // what the build asked of the source when it was last played (now.need), with the input's transformer as it stands since (E34)
  function needNow(rec, cat, w) { return w.need * (w.step || 1) / (stepOf(rec, cat) || 1); }
  function short_(rec, cat, w) { return !!(w && w.need) && w.of === stamp(rec) && db(sourceOf(rec, cat).v_rms / needNow(rec, cat, w)) < -0.5; }
  function counts(rec, cat) { var m = {}; Bd.project(rec, cat).forEach(function (p) { m[p.key] = p.bricks.length; }); return m; }
  /* Where the build stands, from the output backwards. steps: [{ id, done }]; at: the first not done. The source and the headroom
     have usual values, so they are done once the player has said so (game.plan.said) or the plan has gone past them. */
  function stateOf(rec, cat) {
    var L = lastTube(rec), F = firstTube(rec), said = planOf(rec).said || {}, steps = [], kind = kindOf(rec), n = counts(rec, cat), has = function (keys) { return keys.every(function (k) { return n[k] > 0; }); }, add = function (id, done) { steps.push({ id: id, done: !!done }); };
    add('load', true); add('valve', L >= 0);
    if (L < 0) return { kind: kind, L: L, F: F, steps: steps.concat(['source', 'headroom', 'output'].concat(kind === 'line' ? [] : ['driver'], ['supply', 'filaments']).map(function (id) { return { id: id, done: false }; })), at: 'valve' };
    var iron = (rec.stages[L].load || {}).use === 'output-transformer', out = has(['plate' + L, 'bias' + L].concat(kind === 'line' && !iron ? ['couple' + L] : [])), sup = n.bplus > 0, before = L > 0;
    add('source', said.source || before || out || sup); add('headroom', said.headroom || before || out || sup); add('output', out);
    // a follower board is whole by itself, and an interstage transformer couples as well as loads
    var full = function (k) { var s = rec.stages[k] || {}; return !!s.use || (has(['plate' + k, 'bias' + k]) && ((s.load || {}).use === 'interstage-transformer' || n['couple' + k] > 0)); };
    var lack = before && lacks(rec, cat); if (kind !== 'line') { add('driver', !lack && (said.alone || (before ? full(L - 1) : out && sup))); if (lack) steps[steps.length - 1].again = lack; }
    var up = kind !== 'line' && stepOf(rec, cat); if (kind !== 'line' && (L - F > 1 || said.more || up)) add('input', (L - F > 1 && full(F)) || (up && (L === F || !short_(rec, cat, planOf(rec).now))));
    add('supply', sup);
    var need = false; (rec.stages || []).forEach(function (s, i) { var t = s.tube && cat.tubes[s.tube]; if (t && !(n[W.isDH(t) ? 'fil' + i : 'heater'] > 0)) need = true; });
    add('filaments', !need);
    var at = steps.filter(function (x) { return !x.done; })[0];
    return { kind: kind, L: L, F: F, steps: steps, at: at ? at.id : null };
  }
  /* What stands on the bench for a step now, in a few words, read off the parts themselves: whoever put them there. */
  function valueOf(rec, id, cat) {
    var L = lastTube(rec), F = firstTube(rec), kind = kindOf(rec), g = rec.game || {}, b = function (key) { var p = Bd.plotByKey(rec, cat, key); return p && p.bricks.length ? p : null; }, load = function (k) {
      var p = b('plate' + k), q = p && p.bricks[0]; if (!q) return '';
      return q.type === 'resistor' ? ohms(q.v.value) : q.type === 'choke' ? 'choke' : q.type === 'link' ? 'follower' : q.type === 'output-transformer' ? q.v.zp_ohm ? ohms(q.v.zp_ohm) : 'transformer' : q.type === 'interstage-transformer' ? 'interstage' + (q.v.ratio ? ' 1 : ' + sig(1 / q.v.ratio, 2) : '') : q.type === 'top-valve' ? 'SRPP' : /ccs/.test(q.module || '') ? 'current source' : /gyrator/.test(q.module || '') ? 'gyrator' : 'board';
    };
    if (id === 'load') { var l = cat.loads[g.load]; return l ? l.label : ''; }
    if (id === 'source') { var s = cat.sources[g.source]; return s ? s.label : ''; }
    if (id === 'headroom') return headroomOf(rec) + ' dB';
    if (L < 0) return '';
    if (id === 'valve') return nameOf(cat, rec.stages[L].tube) + (rec.stages[L].parallel > 1 ? ' × ' + rec.stages[L].parallel : '');
    if (id === 'output') return load(L);
    if (id === 'input' && L - F < 2) return stepOf(rec, cat) ? '1 : ' + stepOf(rec, cat) : '';
    if (id === 'driver' || id === 'input') { var k = id === 'driver' ? L - 1 : F, st = rec.stages[k]; while (id === 'driver' && k > F && st && !st.tube) st = rec.stages[--k]; if (!st || k >= L || k < 0) return id === 'driver' && b('plate' + L) && (planOf(rec).said && planOf(rec).said.alone || b('bplus')) ? 'none' : ''; return nameOf(cat, st.tube) + (load(k) ? ', ' + load(k) : '') + (id === 'input' && stepOf(rec, cat) ? ', after 1 : ' + stepOf(rec, cat) : ''); }
    if (id === 'supply') { var p = b('bplus'); if (!p) return ''; var r = p.bricks.filter(function (q) { return q.type === 'rectifier'; })[0]; if (!r) return p.bricks[0].v && p.bricks[0].v.value ? volts(p.bricks[0].v.value) : 'a rail'; return r.part || (r.v && r.v.part !== 'si') ? short(((cat.parts || {})[r.part || r.v.part] || {}).name || 'valve') : 'silicon'; }
    if (id === 'filaments') { var kinds = {}; (rec.stages || []).forEach(function (s, i) { if (!s.tube) return; var q = W.isDH(cat.tubes[s.tube]) ? b('fil' + i) : null, x = q && q.bricks[0]; if (x) kinds[x.type === 'heater-winding' ? 'AC' : /coleman/.test(x.module) ? 'regulators' : /lm317/.test(x.module) ? 'LM317s' : 'DC'] = 1; }); var ks = Object.keys(kinds); return ks.length ? ks.join(' and ') : b('heater') ? 'heaters' : ''; }
    return '';
  }

  // all it makes with nothing playing, as an ear weighs it (V rms at the load)
  function quietOf(T, cat) { try { return Pf.noise(T.run.e, { tubes: cat.tubes }); } catch (e) { return { a: null, hum: null }; } }
  // figures every kit carries once it has been played
  function played(T, rec, cat) {
    if (T.error) return { error: T.error };
    var N = quietOf(T, cat), g = T.figs, src = sourceOf(rec, cat), n = needOf(T, src); if (kindOf(rec) === 'line') n.spare = db(src.v_rms * Math.pow(10, g.gain / 20) / LINE_V);   // a line stage is asked for 2 V, not for all it can do
    var bad = (T.run.events || []).filter(function (e) { return e.tier === 'fail'; }), warn = (T.run.events || []).filter(function (e) { return e.tier === 'warn' && e.id !== 'short'; });
    return { power: g.power, vout: g.vout, thd: g.thd, spare: n.spare, need: n.rms, room: roomOf(T), hum: g.hum, noise: g.noise, spl: g.spl, hf: g.hf, lf: g.lf, zout: g.zout, gain: g.gain, heat: g.heat, highest: g.highest, plate: g.plate, bad: bad, warn: warn, current: g.current, quiet: N.a, line: N.hum };
  }

  function outputOptions(rec, env, cat) {
    var L = lastTube(rec), t = cat.tubes[rec.stages[L].tube]; if (kindOf(rec) === 'line') return lineOptions(rec, env, cat);
    return ways(t, cat).map(function (w) { return outputKit(rec, cat, w, w.c, L); });
  }
  /* The valve before stage k, five or six ways: the best by the plan's own reckoning; the best on a plain resistor; what the
     library's designs put before this output valve; a directly heated one; and the next best of other types. */
  function driverSetting(rec, env, cat, more) {
    var F = firstTube(rec), L = lastTube(rec), base = rec; if (!more && F < L) base = dropBefore(rec, cat, L);
    // on a rail from outside, whatever supply stands on the bench, so that the question asked again finds the answers it found before
    // and with no transformer at the input: what the grid itself wants
    var T = trial(withStep(wipe(base, cat, 'bplus'), cat, 0), env, cat); if (T.error) return { error: T.error }; var k = firstTube(base);
    var t = cat.tubes[base.stages[k].tube], out = cat.tubes[base.stages[lastTube(base)].tube], src = fedBy(rec, cat), n = needOf(T, src), rail = railOf(base, cat), h = Math.pow(10, headroomOf(rec) / 20);
    var gain = Math.abs(B.stageGain(T.run.e.chain.stages[k])), pF = gridLoad(t, T.run.e.chain.stages[k].load.kind === 'transformer' ? gain * (T.run.e.chain.stages[k].load.ratio || 1) : gain);
    if (!(rail > 0)) rail = T.run.sp && T.run.sp.rails && T.run.sp.rails.bplus ? T.run.sp.rails.bplus.v : 300;
    return { base: base, T: T, k: k, t: t, out: out, src: src, n: n, rail: rail, h: h, pF: pF, rg: leakFor(t), vmax: 0.95 * rail };
  }
  /* The slow part of a step, a little at a time, so that a page stays in hand while it thinks: a function to call until it says
     true, each time for about ms milliseconds. options() then finds the work done. */
  function prepare(rec, step, env, cat) {
    if (step !== 'driver' && step !== 'input') return function () { return true; };
    var q = null, ids = null, i = 0; return function (ms) {
      var t0 = Date.now(); if (!q) { q = driverSetting(rec, env, cat, step === 'input'); if (q.error) return true; ids = Object.keys(env.tubes).filter(function (id) { return mayDrive(env.tubes[id], q.out, q.n.v); }); return false; }
      while (i < ids.length) { driverPoints(env.tubes[ids[i++]], q.n.v, q.h, q.vmax, q.rg); if (Date.now() - t0 >= ms) return i >= ids.length; } return true;
    };
  }
  function driverOptions(rec, env, cat, designs, more, want, way) {
    var q0 = driverSetting(rec, env, cat, more); if (q0.error) return { error: q0.error, options: [] };
    var T = q0.T, base = q0.base, k = q0.k, out = q0.out, src = q0.src, n = q0.n, rail = q0.rail, h = q0.h, pF = q0.pF, rg = q0.rg, built = builtWith(designs, out.id);
    var list = driverSearch(env, n.v, h, q0.vmax, rg, src.v_rms, out, pF, built, behind(T)); list.forEach(function (x) { x.rg = rg; }); var under = list.filter(function (x) { return isWay(x, way); }); if (under.length) list = under; var all = list; if (!way && list.some(usual)) list = list.filter(usual);
    // the one on the bench now is among them, whatever its place
    var cur0 = more ? null : rec.stages[lastTube(rec) - 1], use0 = cur0 && cur0.tube ? ((cur0.load || {}).use || '') : '', kind0 = /resistor/.test(use0) ? 'resistor' : /ccs/.test(use0) ? 'ccs' : /choke/.test(use0) ? 'choke' : /interstage/.test(use0) ? 'interstage' : null, n0 = kind0 === 'interstage' ? Math.round(1 / ((cur0.load.params || {}).ratio || 1)) : 0, now0 = kind0 ? all.filter(function (x) { return x.t.id === cur0.tube && x.load === kind0 && (x.n || 0) === n0; })[0] : null;
    // a valve asked for by name comes first, and so does one that a hand has put in the socket with nothing on its plate yet
    var hand = !want && !more && cur0 && cur0.tube && !kind0 && lastTube(rec) > firstTube(rec) ? cur0.tube : null, call = env.tubes[want || hand], mine = call && modelled(call) ? asked(call, q0, n.v, h, src.v_rms, built, behind(T), way) : null; if (mine) mine.rg = rg;
    var pick = [], seen = {}, own = mine ? 1 : 0, take = function (x, tag) { if (!x || pick.length >= (tag === 'iron' ? 7 : 6) + own || seen[x.t.id]) return; seen[x.t.id] = 1; x.tag = tag; pick.push(x); };
    if (mine) take(mine, 'asked'); take(list[0], 'best'); take(list.filter(function (x) { return x.load === 'resistor' && !seen[x.t.id]; })[0], 'plain');
    all.filter(function (x) { var q = built[x.t.id]; return q && q.here && isWay(x, q.load) && (x.load !== 'interstage' || x.spare > -4); }).concat(list.filter(function (x) { return built[x.t.id] && built[x.t.id].here; })).forEach(function (x) { if (pick.length < 4 + own) take(x, 'built'); });
    // the directly heated one: first among those that leave the source no more than 3 dB short
    var dh = list.filter(function (x) { return W.isDH(x.t); }); take(dh.filter(function (x) { return x.spare > -3; })[0] || dh[0], 'direct');
    // E34: and one of too little gain by itself, behind the smallest step-up that fills it
    if (!more && !stepOf(rec, cat)) { var up = null; dh.forEach(function (x) {
      if (x.spare > -0.5 || seen[x.t.id]) return; var s = enough(src, x.sens, 1)[0]; if (!s) return;
      var y = judge(Object.assign({}, x), x.t, n.v, wouldGive(src, s).v, pF, built, behind(T)); y.step = s; y.score *= 1 + 0.05 * s; if (!up || y.score < up.score) up = y; }); take(up, 'step'); }
    // E35: one on an interstage transformer, where one of low enough resistance fits
    if (!more && !way) take(all.filter(function (x) { return x.load === 'interstage' && x.spare > -1 && x.top && x.top.hz >= 20000 && !seen[x.t.id]; })[0], 'iron');
    list.forEach(function (x) { if (x.spare > -1 && pick.length < 6 + own) take(x, null); }); list.forEach(function (x) { if (pick.length < 4) take(x, null); });
    if (now0 && pick.indexOf(now0) < 0) { var twin = pick.filter(function (x) { return x.t.id === now0.t.id; })[0]; if (twin) pick.splice(pick.indexOf(twin), 1, now0); else pick.splice(1, 0, now0); }
    pick.forEach(function (x) { if (built[x.t.id] && built[x.t.id].here) { x.here = built[x.t.id].here; x.alike = isWay(x, built[x.t.id].load); } });
    var kits = pick.map(function (x) { var from = x.step ? withStep(base, cat, x.step) : base, q = driverKit(from, cat, x, k, rail); q.tag = x.tag; q.base = from; if (x.step) { q.id += '-step'; q.under = '1 : ' + x.step + ' step-up, ' + q.under; } if (more) q.step = 'input'; return q; });
    // an output valve that the source fills by itself wants nothing before it
    if (!more && n.spare > -0.5) kits.unshift({ step: 'driver', id: 'none', title: 'No driver', under: 'the source does it', art: { key: 'source:' + (rec.game || {}).source }, tag: 'best', clear: [], moves: [], base: base, alone: true });
    // E34: what is short of gain by a little needs no valve for it: a transformer, the smallest that fills it first
    if (more) {
      var ups = enough(sourceOf(rec, cat), n.rms, -0.3).filter(function (s) { return s > stepOf(rec, cat); }).slice(0, 2).map(function (s, i) {
        return { step: 'input', id: 'step-' + s, title: 'Step-up, 1 : ' + s, under: 'a transformer, no valve', art: { key: 'input-transformer', v: { ratio: s } }, tag: i ? null : 'best', clear: [], moves: [], base: withStep(rec, cat, s), up: s };
      });
      if (ups.length) { kits.forEach(function (q) { if (q.tag === 'best') q.tag = null; }); kits = kits.slice(0, own).concat(ups, kits.slice(own)); }
    }
    return { need: n, k: k, base: base, h: h, rail: rail, options: kits, src: src };
  }
  // the record without the stages before stage L, so that another driver can be tried in their place
  function dropBefore(rec, cat, L) {
    var o = rec; for (var i = 0; i < 4 && firstTube(o) < lastTube(o); i++) {
      var F = firstTube(o); ['couple', 'feed', 'plate', 'bias', 'screen', 'fil'].forEach(function (k) { o = wipe(o, cat, k + F); });
      var r = Bd.remove(o, cat, 'stage' + F, 0); if (r.error) break; o = r.rec;
      if (firstTube(o) > 0 || (o.stages[0] && !o.stages[0].tube)) { o = clone(o); while (o.stages.length > 1 && !o.stages[0].tube) o.stages.splice(0, 1); }
    }
    return o;
  }
  /* The supply on the bench made to give what the output valve now wants: its winding wound for it (a rail from outside is simply
     set), its choke and winding rated for the current, a winding with more resistance where the rectifier's peaks are too high,
     and every capacitor rated for the peak it then climbs to. */
  function refit(rec, env, cat) {
    var o = rec, want = railOf(o, cat), k, R = null; if (!(want > 0) || !filled(o, cat, 'bplus')) return o;
    for (k = 0; k < 7; k++) {
      var T = trial(o, env, cat); if (T.error) return o; R = T.run.sp.rails.bplus; if (!R || !(R.v > 0)) break;
      var bs = Bd.plotByKey(o, cat, 'bplus').bricks, w = -1, did = false, set = function (n, ch) { var r = Bd.change(o, cat, 'bplus', n, ch); if (!r.error) { o = r.rec; did = true; } };
      bs.forEach(function (b, n) { if (w < 0 && (b.type === 'lab-supply' || (b.type === 'winding' && b.v && b.v.v_rms))) w = n; }); if (w < 0) return o;
      if (Math.abs(R.v / want - 1) >= 0.02) set(w, { v: bs[w].type === 'lab-supply' ? { value: Math.round(want) } : { v_rms: clamp(Math.round(bs[w].v.v_rms * want / R.v / 5) * 5, 50, 1200) } });
      else (T.run.stress || []).forEach(function (q) {
        if (q.key !== 'supply:bplus' || q.level !== 'fail') return; var n = -1; bs.forEach(function (b, m) { if (b.slot === q.ref) n = m; }); if (n < 0) return;
        if (bs[n].type === 'rectifier') { if (q.q === 'peak' && bs[w].v.r_ohm) set(w, { v: { r_ohm: series(E12, 1.15 * bs[w].v.r_ohm, true) } }); }
        else if (q.ratio > 1 && bs[n].rating) { var up = rate(cat, bs[n].type, 1.02 * q.ratio * bs[n].rating); if (up > bs[n].rating) set(n, { rating: up }); }
      });
      if (!did) break;
    }
    var top = R && (R.hv && R.hv.v || R.hv); return top ? holdUp(o, cat, Math.abs(top), true) : o;
  }

  function supplyOptions(rec, env, cat) {
    var T = trial(wipe(rec, cat, 'bplus'), env, cat), rail = railOf(rec, cat); if (T.error) return { error: T.error, options: [] };
    var total = (rec.channels || 2) * T.figs.current / 1000;
    var list = supplyKinds(rail, total).map(function (o) { supplySolve(cat, o, rail); return { step: 'supply', id: o.id, o: o, clear: ['bplus'], moves: supplyMoves(cat, o), art: { key: 'rect:' + o.rect }, title: o.rect === 'si' ? 'Silicon diodes' : nameOf(cat, o.rect) === o.rect ? short((cat.parts[o.rect] || {}).name || o.rect) : nameOf(cat, o.rect), under: o.kind === 'rc' ? 'two resistors' : 'a choke' }; });
    list.push({ step: 'supply', id: 'lab', clear: ['bplus'], moves: [M('bplus', 'board', 'lab-supply', { value: rail })], art: { key: 'lab-supply' }, title: 'Lab supply', under: 'to hear it first' });
    list[0].tag = 'best'; return { rail: rail, total: total, options: list };
  }
  function filamentOptions(rec, env, cat) {
    var dh = filamentMoves(rec, cat, 'coleman').direct, list = [], add = function (id, title, under, art) { var q = filamentMoves(rec, cat, id); list.push({ step: 'filaments', id: id, title: title, under: under, art: art, clear: q.clear, moves: q.moves }); };
    if (dh) { add('coleman', 'Current regulators', 'one to each filament', { key: 'board:coleman-filament-regulator' }); add('cv', 'Constant voltage', 'one to each filament', { key: 'board:cv-filament' }); add('lm317', 'LM317s', 'set as current sources', { key: 'board:lm317-filament' }); add('ac', 'AC and a hum pot', 'a winding each', { key: 'heater-winding' }); }
    else add('ac', 'A heater winding', 'AC for every heater', { key: 'heater-winding' });
    list[0].tag = 'best'; return { options: list };
  }
  /* What a step offers: { step, options: [kit], … }. Each kit has yet to be played: play(kit) puts it into the amplifier, runs it and
     adds its figures, one at a time, so that a page can show them as they come. want: for a driver or an input valve, one asked for
     by name (askable() lists them), which then comes first; way: the load it shall work into, any where there is none. */
  function options(rec, step, env, cat, designs, want, way) {
    if (step === 'load') return { step: step, options: loadKits(rec, cat) };
    if (step === 'valve') return { step: step, options: valveKits(rec, env, cat, designs) };
    if (step === 'source') return { step: step, options: sourceKits(rec, cat) };
    if (step === 'headroom') return { step: step, options: headroomKits() };
    if (step === 'output') return { step: step, options: outputOptions(rec, env, cat) };
    if (step === 'driver' || step === 'input') return Object.assign({ step: step }, driverOptions(rec, env, cat, designs, step === 'input', want, way));
    if (step === 'supply') return Object.assign({ step: step }, supplyOptions(rec, env, cat));
    if (step === 'filaments') return Object.assign({ step: step }, filamentOptions(rec, env, cat));
    return { step: step, options: [] };
  }
  /* The capacitors that hang from the rail, rated for the peak this supply lets it climb to before the valves draw: more behind a
     rectifier with a large drop, which has little of it then. */
  function holdUp(rec, cat, peak, own) {
    var o = rec, p0 = own && Bd.plotByKey(o, cat, 'bplus'); (p0 ? p0.bricks : []).forEach(function (b, n) { if (b.type !== 'capacitor' || !(b.rating < 1.03 * peak)) return; var r = Bd.change(o, cat, 'bplus', n, { rating: rate(cat, 'capacitor', 1.03 * peak) }); if (!r.error) o = r.rec; }); (rec.stages || []).forEach(function (s, i) { [['feed' + i, 'out:capacitor'], ['couple' + i, 'in:capacitor']].forEach(function (w) {
      var p = Bd.plotByKey(o, cat, w[0]), b = p && p.bricks.filter(function (q) { return q.type === 'capacitor' && q.stud === w[1].split(':')[0]; })[0]; if (!b || !(b.rating < 1.03 * peak)) return;
      var r = G.play(o, cat, [['~', w[0], w[1], { rating: rate(cat, 'capacitor', 1.03 * peak) }]]); if (!r.error) o = r.rec;
    }); }); return o;
  }
  function warmAll(rec, cat) { return (rec.stages || []).every(function (s, i) { var t = s.tube && cat.tubes[s.tube]; return !t || filled(rec, cat, W.isDH(t) ? 'fil' + i : 'heater'); }); }
  function play(rec, kit, env, cat) {
    var r = apply(kit.base || rec, kit, cat); if (r.error) { kit.f = { error: r.error }; return kit; }
    kit.rec = r.rec; kit.has = stepOf(r.rec, cat);
    // a finished build keeps its valves warm: another valve in it gets the same kind of heat
    if (kit.step !== 'filaments' && kit.step !== 'supply' && warmAll(rec, cat) && !warmAll(kit.rec, cat)) { var fm = filamentMoves(kit.rec, cat, (planOf(rec).took || {}).filaments || 'coleman'), fr = G.play(kit.rec, cat, fm.moves.filter(function (m) { return !filled(kit.rec, cat, m[0]); })); if (!fr.error) kit.rec = fr.rec; }
    if (kit.step === 'driver' || kit.step === 'input' || (kit.step === 'output' && kindOf(rec) === 'line')) { var T0 = trial(kit.rec, env, cat); if (!T0.error) { var pm = potMoves(kit.rec, cat, T0.run), q = setPot(kit.rec, cat, pm); if (!q.error) { kit.pot = pm[0]; kit.rec = q.rec; } if (stepOf(kit.rec, cat)) { var T1 = trial(withStep(kit.rec, cat, stepOf(kit.rec, cat)), env, cat); if (!T1.error) kit.rec = damp(kit.rec, cat, T1.run); } } }
    if (kit.x && kit.x.load === 'interstage' && kit.d != null) { var T2 = trial(kit.rec, env, cat); if (!T2.error) kit.rec = calm(kit.rec, cat, kit.d, T2.run); }
    if (kit.step === 'supply' && kit.o) kit.rec = holdUp(kit.rec, cat, kit.o.peak); else if (kit.step !== 'filaments' && kit.step !== 'supply') kit.rec = refit(kit.rec, env, cat);
    var T = trial(kit.rec, env, cat); kit.f = played(T, kit.rec, cat);
    // a rectifier asked for more than its sheet's peak gets a winding with more resistance
    if (kit.step === 'supply' && kit.o) for (var e = 0; e < 3 && !kit.f.error && kit.f.bad.some(function (q) { return /rectifier's peak current/.test(q.words); }); e++) { kit.o.r = series(E12, 1.15 * kit.o.r, true); supplySolve(cat, kit.o, kit.o.rail); kit.moves = supplyMoves(cat, kit.o); r = apply(kit.base || rec, kit, cat); if (r.error) break; kit.rec = holdUp(r.rec, cat, kit.o.peak); kit.f = played(trial(kit.rec, env, cat), kit.rec, cat); }
    // a supply is filtered until its hum is well under a quiet room's 20 dB SPL: larger capacitors first, then a second choke
    if (kit.step === 'supply' && kit.o) for (var g = 0; g < 4 && !kit.f.error && (kit.f.spl > 10 || (kindOf(rec) === 'line' && kit.f.line > 1.5e-5)); g++) {
      var o = kit.o; if (o.c < 200 && g < 1) o.c = 220; else if (o.sections < 2) o.sections = 2; else if (o.kind === 'rc' && o.sections < 3) o.sections = 3; else if (o.c < 400 && o.rail < 400) o.c = 470; else break;
      supplySolve(cat, o, o.rail); kit.moves = supplyMoves(cat, o); r = apply(kit.base || rec, kit, cat); if (r.error) break; kit.rec = holdUp(r.rec, cat, o.peak); kit.f = played(trial(kit.rec, env, cat), kit.rec, cat);
    }
    return kit;
  }
  // may a played kit lead? nothing fails, nothing of its own is over its limit, and a driver keeps about the headroom it was asked for
  function clean(k) { return !!k.f && !(k.f.warn || []).some(function (e) { return !/^(hum|clip|short)/.test(e.id || '') && !/^(Hum at|Clips at|Flat at|Full volume)/.test(e.words || ''); }); }
  function sound(rec, k) { return !!k.f && !k.f.error && !k.f.bad.length && !(k.f.room != null && k.step === 'driver' && k.f.room < headroomOf(rec) - 1.5); }
  /* A played kit taken: its record, and what follows from it: a driver that leaves the source short asks for one more valve before
     it; the source and the headroom are settled once anything is built on them. */
  function choose(rec, kit) {
    var o = clone(kit.rec), P0 = o.game.plan = Object.assign({}, o.game.plan), said = P0.said = Object.assign({ source: 1, headroom: 1 }, P0.said), fine = kit.step === 'driver' ? (kit.tag === 'asked' ? headroomOf(o) : null) : (P0.now || {}).fine;
    if (P0.headroom == null) P0.headroom = 6;
    P0.took = Object.assign({}, P0.took); P0.took[kit.step] = kit.id; if (kit.step === 'output') P0.inFilament = !!kit.inFilament;
    if (kindOf(o) !== 'line' && kit.f && kit.f.spare != null) P0.now = { of: stamp(o), room: kit.f.room == null ? null : sig(kit.f.room, 3), need: sig(kit.f.need, 4), step: kit.has || 0 };   // what the driver can do, for when more is asked of it
    if (P0.now && fine != null) P0.now.fine = fine;
    if (kit.step === 'driver') { if (kit.f && kit.f.spare < -0.5) said.more = 1; else delete said.more; if (kit.alone) said.alone = 1; else delete said.alone; }
    return o;
  }
  // the best of a step's kits: the plan's first that is sound
  function bestOf(rec, o, env, cat) {
    if (o.step === 'output' && kindOf(rec) === 'line') { o.options.forEach(function (k) { if (!k.f) play(rec, k, env, cat); }); o.options.sort(function (a, b) { return lineRank(a) - lineRank(b); }); }
    // what somebody asked for by name, or put in its socket by hand, stays unless a part would fail
    var own = o.options.filter(function (k) { return k.tag === 'asked'; })[0]; if (own) { if (!own.f) play(rec, own, env, cat); if (own.f && !own.f.error && !own.f.bad.length) return own; }
    for (var i = 0; i < o.options.length; i++) { var k = o.options[i]; if (!k.f) play(rec, k, env, cat); if (sound(rec, k) && clean(k)) return k; }
    for (i = 0; i < o.options.length; i++) if (sound(rec, o.options[i])) return o.options[i];
    return o.options.filter(function (k) { return k.f && !k.f.error && !k.f.bad.length; })[0] || o.options[0] || null;
  }
  /* The rest of the amplifier, each step by its best kit: { rec, took: [kit] }. */
  function rest(rec, env, cat, designs) {
    var took = [], o = rec, guard = 0;
    while (guard++ < 12) {
      var S = stateOf(o, cat), at = S.at; if (!at || at === 'valve') break;
      if (at === 'source' || at === 'headroom') { o = clone(o); var P0 = o.game.plan = Object.assign({}, o.game.plan); P0.said = Object.assign({}, P0.said); P0.said[at] = 1; if (at === 'headroom' && P0.headroom == null) P0.headroom = 6; continue; }
      var q = options(o, at, env, cat, designs), k = q.options.length ? bestOf(o, q, env, cat) : null; if (!k || !k.rec) return { rec: o, took: took, stuck: at, why: q.error || (k && k.f && k.f.error) || 'nothing fits' };
      took.push(k); o = choose(o, k);
    }
    return { rec: o, took: took };
  }

  // ------------------------------------------------------------------ the first steps, and the words
  /* The valves to begin from. For a speaker or headphones: every output valve that has a way to run, with what it gives; for a line
     stage, every valve that can swing it. Those the library's designs end in come first, the most used leading. */
  function valveKits(rec, env, cat, designs) {
    var kind = kindOf(rec), line = kind === 'line', type = line ? 'preamp' : kind === 'headphone' ? 'headphone' : 'power', used = {}, L = lastTube(rec), key = L >= 0 ? 'stage' + L : 'stage' + Math.max(0, (rec.stages || []).length - 1), out = [];
    Object.keys(designs || {}).forEach(function (id) { var d = designs[id], st = (d.stages || []).filter(function (s) { return s && s.tube; }); if (st.length) { var t = st[st.length - 1].tube, q = used[t] = used[t] || { here: 0, all: 0 }; q.all++; if (d.type === type) q.here++; } });
    Object.keys(env.tubes).forEach(function (id) {
      var t = env.tubes[id], c = null, u = used[id] || { here: 0, all: 0 }; if (!modelled(t)) return;
      if (line) { if ((t.limits || {}).pa_w > 16 && !u.here) return; } else { if ((!((t.limits || {}).pa_w >= 5) || t['class'] === 'small') && !u.here) return;   // (a maker may say that a large valve is not meant for the output)
        c = cat.powers && id in cat.powers ? cat.powers[id] : (ways(t, cat)[0] || {}).c; if (!c || c.rail < 120 || c.p < (kind === 'speaker' ? 0.5 : 0.1)) return; }
      out.push({ step: 'valve', id: id, title: short(t.name), art: { key: 'valve:' + id }, used: u, c: c, t: t, clear: [], moves: [M(key, 'valve', 'valve:' + id)] });
    });
    return out.sort(function (a, b) { return b.used.here - a.used.here || b.used.all - a.used.all || (b.c ? b.c.p : 0) - (a.c ? a.c.p : 0) || (a.title < b.title ? -1 : 1); });
  }
  function loadKits(rec, cat) { return Object.keys(cat.loads).map(function (id) { var q = cat.loads[id]; return { step: 'load', id: id, title: q.label, art: { key: 'load:' + id }, clear: [], moves: [M('load', 'load', 'load:' + id)], load: q }; }); }
  function sourceKits(rec, cat) { return Object.keys(cat.sources).map(function (id) { var q = cat.sources[id]; return { step: 'source', id: id, title: q.label, art: { key: 'source:' + id }, clear: [], moves: [M('source', 'source', 'source:' + id)], src: q, tag: id === (rec.game || {}).source ? 'best' : null }; }); }
  var ROOM = [{ db: 0, title: 'Just enough' }, { db: 3, title: '3 dB' }, { db: 6, title: '6 dB' }, { db: 10, title: '10 dB' }];
  function headroomKits() { return ROOM.map(function (q) { return { step: 'headroom', id: String(q.db), title: q.title, db: q.db, clear: [], moves: [], set: { headroom: q.db }, tag: q.db === 6 ? 'best' : null }; }); }
  // a build is called after its output valve, until the player calls it something else
  function named(o, cat) {
    var L = lastTube(o), P0 = o.game.plan; if (L < 0 || !(!o.name || /^My (amplifier|line stage|headphone amp)$/.test(o.name) || o.name === P0.named || o.id !== 'workshop')) return;   // a library design with another output valve is not that design any more
    o.name = P0.named = nameOf(cat, o.stages[L].tube) + { line: ' line stage', headphone: ' headphone amp', speaker: ' amplifier' }[kindOf(o)];
  }
  /* A point for a driver that somebody chose: as the plan would run it; where it cannot go so far, with less room; where it cannot at
     all, simply inside its sheet. With no dropper before it, its plate resistor holds what the dropper would have. */
  function byHand(rec, cat, q, t, kind, fed) {
    var y = null, h = [q.h, q.h / 1.4, 1, 0.5]; for (var i = 0; i < 4 && !y; i++) y = driverPoints(t, q.n.v, h[i], q.vmax, q.rg).filter(function (x) { return x.load === kind; })[0] || null;
    if (!y) { var pt = W.restPoint(t), va = Math.min(pt.va, 0.75 * topVolts(t), 0.6 * q.vmax), ia = Math.min(pt.ia_mA / 1000, 0.5 * ((t.limits || {}).pa_w || 1) / va), op = pointAt(t.model, va, ia) || pointAt(t.model, va, ia / 2); y = { t: t, load: 'resistor', v: q.vmax, va: op.va, ia: op.ia, vg: op.vg, ra: op.ra, mu: op.mu, need: q.n.v, r: 0 }; }
    y.rg = q.rg; if (y.load === 'resistor' && (!fed || !y.r)) { y.v = q.rail; y.r = series(E12, (q.rail - y.va + y.vg) / y.ia); } return y;
  }
  /* The values the plan would give a part that a player puts in by hand, one at a time: { v, rating } for a brick of that type at
     that place, or null where it has no say. */
  function wants(rec, env, cat, key, stud, type) {
    var m = /^(plate|bias|couple|feed)(\d+)$/.exec(key), L = lastTube(rec), F = firstTube(rec), t = L >= 0 ? cat.tubes[rec.stages[L].tube] : null, moves = [], use = m && rec.stages[+m[2]] ? ((rec.stages[+m[2]].load || {}).use || '') : '', kind = /ccs/.test(use) ? 'ccs' : /gyrator/.test(use) ? 'gyrator' : /choke/.test(use) ? 'choke' : /transformer/.test(use) ? 'transformer' : 'resistor', pick = function (list) { return list.filter(function (x) { return x.load === kind; })[0] || list[0]; };
    if (!t || !modelled(t)) return null;
    try {
      if (key === 'bplus') { var rail = railOf(rec, cat); return type === 'lab-supply' && rail ? { v: { value: rail }, rating: null } : null; }
      if (/^(fil|heater)/.test(key)) moves = filamentMoves(rec, cat, 'coleman').moves;
      else if (key === 'input') { var T = trial(rec, env, cat); moves = potMoves(rec, cat, T.error ? null : T.run); if (type === 'input-transformer' && !T.error && !stepOf(rec, cat)) { var sm = enough(sourceOf(rec, cat), needOf(T, sourceOf(rec, cat)).rms, -0.3)[0]; moves = [M('input', 'step', 'input-transformer', { ratio: sm || 4 })]; } }
      else if (m && +m[2] === L && kindOf(rec) === 'line') { var x = pick(linePoints(t, Math.pow(10, headroomOf(rec) / 20), (rec.load || {}).ohms || 47000)); if (x) moves = lineKit(rec, cat, x, L, true).moves; }
      else if (m && +m[2] === L) { var w = ways(t, cat)[0]; if (w) moves = outputKit(rec, cat, w, w.c, L).moves; }
      else if (m && L - F === 1 && +m[2] === F) { var q = driverSetting(rec, env, cat, false); if (!q.error) moves = driverKit(q.base, cat, byHand(rec, cat, q, cat.tubes[rec.stages[F].tube], kind, filled(rec, cat, 'feed' + F)), q.k, q.rail).moves; }
    } catch (e) { return null; }
    var hit = moves.filter(function (z) { return z[0] === key && z[1] === stud && (cat.byKey[z[2]] || {}).type === type; })[0]; return hit ? { v: hit[3].v || null, rating: hit[3].rating == null ? null : hit[3].rating } : null;
  }
  // a step that is a choice, not a set of parts: taken without a run
  function settle(rec, kit, cat, env, designs) {
    var r, was = kindOf(rec), to = kit.load && kit.load.kind;
    // another kind of amplifier: an empty bench of that kind, with the valve and the source kept where they suit it
    if (kit.step === 'load' && to !== was) {
      var L = lastTube(rec), id = L >= 0 ? rec.stages[L].tube : null, nw = Bd.blank(to, cat, { load: kit.id, source: (rec.game || {}).source }); if (rec.game && rec.game.bench && rec.game.bench.look) nw.game.bench = { look: clone(rec.game.bench.look) };
      nw.game.plan = { headroom: headroomOf(rec), said: { source: ((planOf(rec).said || {}).source) } }; if (to !== 'line' && was !== 'line' && rec.name && rec.name !== planOf(rec).named && !/^My /.test(rec.name)) nw.name = rec.name;
      var v = id && env ? valveKits(nw, env, cat, designs).filter(function (q) { return q.id === id; })[0] : null; r = v ? apply(nw, v, cat) : { rec: nw }; if (r.error) r = { rec: nw }; else if (v) { r.rec.game.plan = Object.assign({}, r.rec.game.plan); named(r.rec, cat); } return r;
    }
    /* another output valve: what stood on it was worked out for the old one; the valves before it stay, to be looked at again */
    if (kit.step === 'valve' && lastTube(rec) >= 0) { var k = lastTube(rec); kit = Object.assign({}, kit, { clear: ['plate' + k, 'bias' + k, 'couple' + k, 'fil' + k, 'feed' + k, 'bplus'] }); }
    r = apply(rec, kit, cat); if (r.error) return r;
    var o = r.rec, P0 = o.game.plan = Object.assign({}, o.game.plan); P0.said = Object.assign({}, P0.said);
    if (kit.step === 'valve') { if (P0.headroom == null) P0.headroom = 6; delete P0.said.alone; delete P0.said.more; named(o, cat); } else P0.said[kit.step] = 1;
    return { rec: o };
  }

  function watts(p) { return p < 0.1 ? Math.round(p * 1000) + ' mW' : sig(p, 2) + ' W'; }
  function pct(x) { var p = 100 * x; return (p < 0.01 ? 'under 0.01' : p < 0.1 ? sig(p, 1) : sig(p, 2)) + ' %'; }
  function micro(v) { return v < 1e-6 ? 'under 1 µV' : v < 1e-3 ? Math.round(v * 1e6) + ' µV' : sig(v * 1e3, 2) + ' mV'; }
  function dB(v) { return Math.round(v) + ' dB'; }
  function person(d) { return (d.designer && (d.designer.name || d.designer)) || null; }
  /* What a kit's card says: figs, a few figures of the whole amplifier with it in; why, a sentence. Both only from what was worked out. */
  function words(kit, rec, cat) {
    var f = kit.f && !kit.f.error ? kit.f : null, kind = kindOf(rec), at = kind === 'speaker' ? ' at 1 W' : kind === 'headphone' ? ' at 0.2 V' : ' at 1 V', L = lastTube(rec), out = L >= 0 ? nameOf(cat, rec.stages[L].tube) : '', figs = [], why = '';
    var bad = kit.f && (kit.f.error || (kit.f.bad[0] && kit.f.bad[0].words)); if (bad) return { figs: [], why: bad, bad: true };
    if (kit.step === 'valve') {
      if (kit.c) figs.push(watts(kit.c.p)); else figs.push('µ ' + sig(kit.t.model.mu, 2));
      why = (W.isDH(kit.t) ? 'Directly heated' : 'Indirectly heated') + (kit.used.here ? '\n' + (kit.used.here === 1 ? 'one design' : kit.used.here + ' designs') : '');
    } else if (kit.step === 'load') { why = kit.load.kind === 'line' ? 'A line stage, or preamplifier.' : kit.load.kind === 'headphone' ? 'A headphone amplifier.' : 'A speaker amplifier.';
    } else if (kit.step === 'source') { why = kit.src.note || ''; }
    else if (kit.step === 'headroom') { figs.push('× ' + sig(Math.pow(10, kit.db / 20), 2)); why = { 0: 'The driver gives out with the output valve.', 3: 'The driver gives out just after the output valve.', 6: 'Twice the swing asked: the output valve gives out first.', 10: 'Three times the swing: for a valve driven hard.' }[kit.db];
      if (kind === 'line') why = { 0: 'It stops where the next amplifier is full.', 3: 'A little over what fills the next amplifier.', 6: 'Twice what fills the next amplifier.', 10: 'Three times what fills the next amplifier.' }[kit.db]; }
    else if (kit.step === 'output' && kit.c) {
      if (f) figs.push(watts(f.power), pct(f.thd) + at); else figs.push(watts(kit.c.p));
      kit.under = ohms(kit.c.zp) + ', ' + volts(kit.c.va) + ', ' + mA(kit.c.ia);
      why = { balanced: 'Into ' + sig(kit.c.zp / kit.c.ra, 2) + ' times its own resistance, at ' + Math.round(100 * kit.c.share) + ' % of its rating.', power: 'At ' + Math.round(100 * kit.c.share) + ' % of its rating, on ' + volts(kit.c.rail) + ': more heat, a shorter life.', clean: 'The least distortion at low levels, for ' + watts(kit.c.p) + '.', cool: 'At ' + Math.round(100 * kit.c.share) + ' % of its rating: it lasts.' }[kit.id] || '';
    } else if (kit.step === 'output') {
      if (f) figs.push(micro(f.quiet || 0) + ' of noise', ohms(Math.round(f.zout)) + ' out');
      why = kit.x.load === 'transformer' ? 'Lowers the noise and the output resistance together.' : kit.x.load === 'gyrator' ? 'The valve sees almost no load and the output is stiff.' : kit.x.load === 'ccs' ? 'The valve sees almost no load.' : kit.x.load === 'choke' ? 'The plate gets nearly the whole supply.' : 'Nothing but a resistor on its plate.';
    } else if (kit.alone) { if (f) figs.push(pct(f.thd) + at, dB(f.spare) + ' spare gain'); why = 'The ' + out + ' asks for ' + volts(L >= 0 && f ? sourceOf(rec, cat).v_rms * Math.pow(10, -f.spare / 20) : 0) + ' and the source gives ' + volts(sourceOf(rec, cat).v_rms) + '.';
    } else if (kit.up) {
      if (f) figs.push(pct(f.thd) + at, f.spare >= 0 ? dB(f.spare) + ' spare gain' : dB(-f.spare) + ' short');
      why = 'No valve, no supply' + (f && f.hf ? '; treble to ' + (f.hf > 1e5 ? 'over 100' : sig(f.hf / 1000, 2)) + ' kHz.' : '.');
    } else if (kit.step === 'driver' || kit.step === 'input') {
      if (f) figs.push(pct(f.thd) + at, f.spare >= 0 ? dB(f.spare) + ' spare gain' : 'wants ' + volts(kit.x.step ? f.need : kit.x.sens) + ' in');
      // the same valve under another load is not that design's driver
      var here = kit.x.here && kit.x.here[0], as = function (q) { return (kit.x.alike ? 'As in ' : 'The driver of ') + q.name + (person(q) ? ', by ' + person(q) : '') + '.'; };
      var lim = f && f.room != null && f.room < headroomOf(rec) - 1.5 && kit.step === 'driver';
      why = lim ? (f.room < 0 ? 'It gives out before the ' + out + ' does.' : f.room < 1 ? 'It gives out when the ' + out + ' does.' : 'It can go only ' + dB(f.room) + ' further than the ' + out + ' asks.') : kit.tag === 'built' && here ? as(here) : f && f.spare < -0.5 ? 'Low gain: a step-up transformer or one more valve goes before it.' : kit.x.step ? 'Directly heated, of low gain: the transformer makes up for it.' : kit.tag === 'iron' ? (kit.x.n > 1 ? 'No coupling capacitor, and ' + (kit.x.n === 2 ? 'twice' : kit.x.n + ' times') + ' the swing' : 'No coupling capacitor') + (f && f.hf ? '; treble to ' + sig(f.hf / 1000, 2) + ' kHz.' : '.') : kit.tag === 'direct' ? 'Directly heated: its filament wants a supply of its own.' : here ? as(here) : takes(kit, rec, cat);
    } else if (kit.step === 'supply') {
      if (f) figs.push(kit.id === 'lab' ? 'no hum' : f.spl != null ? (f.spl < 0 ? 'hum too low to hear' : 'hum ' + dB(f.spl) + ' SPL') : f.line != null ? 'hum ' + micro(f.line) : 'hum not known', Math.round(f.heat) + ' W of heat');
      why = kit.id === 'lab' ? 'An ideal rail from outside, to try the rest first.' : kit.o.rect === 'si' ? (kit.o.kind === 'rc' ? 'No choke; its resistors burn a little.' : 'The full rail at once, and little heat.') : 'Its heater brings the rail up slowly.';
    } else if (kit.step === 'filaments') {
      if (f) figs.push(f.quiet != null ? micro(f.quiet) + ' of noise' : 'noise not known', Math.round(f.heat) + ' W of heat');
      why = { coleman: 'Each holds its filament\'s current steady.', cv: 'A plain regulated voltage.', lm317: 'Cheap; its own noise gets into the filament.', ac: kit.title === 'A heater winding' ? 'The usual way for heaters.' : 'The simplest: the pot cancels the mains\' own note, not its octave.' }[kit.id] || '';
    }
    return { figs: figs, why: why };
  }
  // what a driver does to the harmonics of what follows it: takes from them, leaves them alone, or adds its own
  function takes(kit, rec, cat) {
    var w = kit.x.whole, L = lastTube(rec), out = nameOf(cat, rec.stages[L].tube), r = w && kit.x.behind ? w.all / kit.x.behind : 1;
    return r < 0.45 ? 'Its second harmonic takes away most of the ' + out + '\'s.' : r < 0.85 ? 'Its second harmonic takes away some of the ' + out + '\'s.' : r > 1.15 ? 'It adds distortion of its own.' : 'Clean: it adds next to nothing of its own.';
  }
  // what a step asks, in a sentence; o: its options
  function ask(rec, step, cat, o) {
    var L = lastTube(rec), F = firstTube(rec), out = L >= 0 ? nameOf(cat, rec.stages[L].tube) : '', first = F >= 0 ? nameOf(cat, rec.stages[F].tube) : '', kind = kindOf(rec), src = sourceOf(rec, cat);
    if (step === 'load') return 'What shall it play into?';
    if (step === 'valve') return kind === 'line' ? 'Start at the end: which valve shall play?' : 'Start at the end: which valve shall drive the ' + (kind === 'headphone' ? 'headphones' : 'speaker') + '?';
    if (step === 'source') return 'What plays into it?';
    if (step === 'headroom') return kind === 'line' ? 'How far past the 2 V that fills the next amplifier shall it go?' : 'How much further than the ' + out + ' asks shall its driver be able to go?';
    if (step === 'output') return kind === 'line' ? 'What shall the ' + out + ' work into?' : 'How hard shall the ' + out + ' work?';
    if (step === 'driver') { var lk = lacks(rec, cat); if (lk) return lk.room != null ? 'The ' + nameOf(cat, rec.stages[L - 1].tube || rec.stages[F].tube) + ' can go ' + dB(lk.room) + ' further than the ' + out + ' asks, not ' + headroomOf(rec) + '. What shall drive it?' : 'It wants ' + volts(lk.need) + ' in and the source gives ' + volts(src.v_rms) + '. What shall drive the ' + out + '?'; }
    if (step === 'driver') return 'The ' + out + '\'s grid wants ' + (o && o.need ? volts(o.need.v) + ' peak' : 'a swing') + '. What shall drive it?';
    if (step === 'input') return 'The ' + first + ' wants ' + (o && o.need ? volts(o.need.rms) : 'more') + ' and the source gives ' + (stepOf(rec, cat) ? volts(fedBy(rec, cat).v_rms) + ' behind its transformer' : volts(src.v_rms)) + '. What goes before it?';
    if (step === 'supply') return 'It wants ' + (o && o.rail ? volts(o.rail) + ' at ' + mA(o.total) : 'high voltage') + '. Where from?';
    if (step === 'filaments') return 'Last, the heat: what shall feed the ' + ((o && o.options && o.options.length > 1) ? 'filaments' : 'heaters') + '?';
    return 'It is all there. Switch it on.';
  }

  return {
    quick: quick, clip: clip, giving: giving, pointAt: pointAt, outputPoints: outputPoints, ways: ways, driverPoints: driverPoints, driverSearch: driverSearch, leakFor: leakFor, topVolts: topVolts, mayDrive: mayDrive, builtWith: builtWith, gridLoad: gridLoad,
    prepare: prepare, powers: powers, apply: apply, wipe: wipe, refit: refit, lacks: lacks, stamp: stamp, planOf: planOf, headroomOf: headroomOf, outputKit: outputKit, driverKit: driverKit, filamentMoves: filamentMoves, railOf: railOf, trial: trial, needOf: needOf, roomOf: roomOf, potMoves: potMoves, stateOf: stateOf, options: options, askable: askable, play: play, sound: sound, clean: clean, choose: choose, settle: settle, words: words, ask: ask, valueOf: valueOf, lineOptions: lineOptions, linePoints: linePoints, bestOf: bestOf, rest: rest, wants: wants, supplyKinds: supplyKinds, supplySolve: supplySolve, supplyMoves: supplyMoves, potFor: potFor, stepOf: stepOf, withStep: withStep, putStep: putStep, wouldGive: wouldGive, enough: enough, fedBy: fedBy, damp: damp, STEPS: STEPS, biasMoves: biasMoves, rate: rate, series: series, E12: E12, E24: E24, E6: E6, fitness: fitness, db: db
  };
});
