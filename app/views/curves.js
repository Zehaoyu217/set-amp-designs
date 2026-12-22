/* SET amp designs: the curves view (SPEC 4.5). Views.curves(el, ctx) -> { update(ctx) }.
   One valve's plate curves with its load line. In stage mode the operating point moves with the page's one
   clock, driven by the same Bench.trace the schematic draws, so both show the same instant of the same tone:
   the grid picks one curve, the point slides along the load line, and its shadows on the two axes draw the
   plate voltage and current over time, like a chart recorder. In tube mode (no trace) the view is the family
   of curves with the data sheet's own points. Code licence: MIT.

   ctx, stage mode: { chain (prepared), si (stage index), tr (Bench.trace, N = 128), atLimit, limitWhy, tube, rec,
                      ref (optional: a variant compared, { name, op, Rt, vLo, vHi, iLo, iHi, harmonics, what }) }
   ctx, tube mode:  { tube }
   ghost(c): a resting point the operating-point map points at ({ va, ia }), drawn with its load line; null clears. */
(function (root) {
  'use strict';
  var K = root.Kit, T = K.T, C = K.C, B = root.Bench;
  var Views = root.Views = root.Views || {};
  var AGE = 1.25, uid = 0, GREY = '#6f6c66';

  function short(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  function minmax(a) { var lo = Infinity, hi = -Infinity; for (var i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; } return [lo, hi]; }
  var LOADS = { transformer: 'transformer', resistor: 'resistor', ccs: 'current source', 'mu-follower': 'gyrator', choke: 'choke', cathode: 'cathode follower', srpp: 'the valve on top, near rest' };
  var ISTEPS = [0.002, 0.003, 0.004, 0.005, 0.006, 0.008, 0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1];

  // each triode stage's own second harmonic, alone, at the size of signal it sees in the chain; signed as it
  // arrives at the output, so stages whose signs differ are seen to cancel
  function aloneH2(chain, tr) {
    var st = chain.stages, sg = st.map(function (s) { return B.stageGain(s) < 0 ? -1 : 1; }), out = [];
    st.forEach(function (s, i) {
      if (s.kind !== 'triode') return;
      var vpk = B.spectrum(tr.trace[i].vin, 1)[1], d = B.stageDrive(s.pair || s.tube, s.op, s.R, s.rk_ac || 0, vpk, 128, s.dc), sign = B.h2Sign(d.samples) * sg[i];
      for (var j = i + 1; j < st.length; j++) sign *= sg[j];
      out.push({ stage: i, h2: d.h2, sign: sign });
    });
    return out;
  }

  Views.curves = function (el, ctx0) {
    var ctx = ctx0, S, geo, fig, id = 'cv' + (++uid);
    el.innerHTML = '<div class="stats" aria-live="polite"></div><figure><div class="fig panel"></div><figcaption></figcaption></figure>';
    var statsEl = el.querySelector('.stats'), figEl = el.querySelector('.fig'), capEl = el.querySelector('figcaption');
    var $ = function (k) { return document.getElementById(id + k); };

    function compute() {
      var t = ctx.tube, p = t.model, moving = !!ctx.tr;
      S = { t: t, p: p, moving: moving };
      if (moving) {
        var s = ctx.chain.stages[ctx.si], rec = ctx.tr.trace[ctx.si], rk = s.rk_ac || 0;
        S.s = s; S.op = s.op; S.Rt = s.R + rk; S.iS = rec.ia; S.vS = rec.va; S.vg = rec.vgk;
        // the average point under this drive, where the AC load line pivots: the DC path moves it off the resting point
        var sh = rec.shift; S.av = sh ? { va: sh.va, ia: sh.ia, vg: sh.vg } : s.op;
        var sp = B.spectrum(S.iS, 1), k, N = S.iS.length;
        S.iRef = []; S.vRef = [];
        for (k = 0; k < N; k++) { var f = sp[0] + sp[1] * Math.cos(K.TAU * k / N); S.iRef.push(f); S.vRef.push(S.av.va - (f - S.av.ia) * S.Rt); }
        S.d = B.distortion(S.iS);
        S.p = s.tube;
        S.pw = s.pair ? Math.pow(B.spectrum(rec.out, 1)[1], 2) / (2 * s.rNext) : sp[1] * sp[1] * s.R / 2;
        // E24: under a second valve the load is a curve, not a line: the path the pair takes over the grid's whole reach
        S.path = null;
        if (s.pair && sh) {
          S.path = []; var reach = Math.abs(sh.vg), vAt = s.pair.va;
          for (k = 0; k <= 48; k++) { var e = B.pairAt(s.pair, sh, rk, reach * (1 - 4 * k / 48), 0, vAt); vAt = e.v; S.path.push([e.v - e.c, e.i1]); }
        }
        var vr = minmax(S.vS), ir = minmax(S.iS), gr = minmax(S.vg);
        S.vLo = vr[0]; S.vHi = vr[1]; S.iLo = ir[0]; S.iHi = ir[1]; S.vgPk = (gr[1] - gr[0]) / 2;
        var R = ctx.ref;
        S.vaMax = Math.ceil(Math.max(2 * s.op.va, 1.06 * S.vHi, R ? 1.06 * R.vHi : 0) / 100) * 100;
        S.iaMax = ISTEPS.filter(function (x) { return x >= Math.max(2.3 * s.op.ia, 1.08 * S.iHi, R ? 1.08 * R.iHi : 0); })[0] || 1;
        S.alone = aloneH2(ctx.chain, ctx.tr);
        // the average point is drawn when it sits clear of the resting point: over 0.6 % of either axis
        S.shown = Math.abs(S.av.va - s.op.va) > 0.006 * S.vaMax || Math.abs(S.av.ia - s.op.ia) > 0.006 * S.iaMax;
      } else {
        // as far as the sheet's own points and well beyond, but not out to a television valve's 770 V of pulses
        var pts = t.datasheet.points || [], seen = Math.max.apply(null, pts.map(function (q) { return q.va; }).concat([0])), lim = t.limits.va_v * 0.8 || 100, vmax = seen ? Math.max(seen, Math.min(lim, 1.5 * seen)) : lim;
        var imax = Math.max.apply(null, pts.map(function (q) { return q.ia_mA / 1e3; }).concat([0.002]));
        S.vaMax = Math.ceil(Math.min(1.25 * vmax, t.limits.va_v || 1.25 * vmax) / 50) * 50;
        S.iaMax = ISTEPS.filter(function (x) { return x >= 1.8 * imax; })[0] || 1;
        var op = pts.filter(function (q) { return q.use === 'fit'; })[0] || pts[0];
        S.op = op ? { va: op.va, ia: op.ia_mA / 1e3, vg: op.vg } : { va: S.vaMax / 2, ia: S.iaMax / 3, vg: -1 };
        // some ten curves from 0 V to where the valve cuts off at the chart's right edge
        var off = B.gridFor(p, S.vaMax, 0.02 * S.iaMax); S.step = off < 0 ? K.niceStep(-off, 10) : null;
      }
    }

    function family(s, X, Y, mL, mT, pw, ph) {
      var p = S.p, bias = Math.abs(S.op.vg) || 1, step = S.step || K.niceStep(bias * 2.2, 10), lastLx = -1e9, lastLy = -1e9, n = 0, vg;
      for (vg = 0; n < 30; vg -= step, n++) {
        var d = '', exit = null, any = false;
        for (var q = 0; q <= 120; q++) {
          var va = S.vaMax * q / 120, ia = B.plateCurrent(p, va, vg);
          if (ia > S.iaMax) { var va0 = S.vaMax * (q - 1) / 120, i0 = B.plateCurrent(p, va0, vg), f = (S.iaMax - i0) / (ia - i0); exit = [X(va0 + f * (va - va0)), mT]; d += 'L' + K.r1(exit[0]) + ' ' + K.r1(mT); break; }
          d += (q ? 'L' : 'M') + K.r1(X(va)) + ' ' + K.r1(Y(ia)); if (ia > S.iaMax * 0.02) any = true;
        }
        if (!any) break;
        s.push('<path d="' + d + '" fill="none" stroke="' + (vg === 0 ? '#8d8a83' : '#55565a') + '" stroke-width="' + (vg === 0 ? 1.3 : 1) + '"/>');
        var lab = vg === 0 ? '0 V' : K.sig(vg, 3);
        if (exit) { if (exit[0] - lastLx > 30 && exit[0] < mL + pw - 96) { s.push(T(exit[0], mT - 6, lab, { anchor: 'middle', cls: vg === 0 ? '' : 't-faint' })); lastLx = exit[0]; } }
        else { var ye = Y(B.plateCurrent(p, S.vaMax, vg)); if (ye > mT + 10 && ye - lastLy > 13) { s.push(T(mL + pw - 4, ye - 4, lab, { anchor: 'end', cls: 't-faint' })); lastLy = ye; } }
      }
      s.push(T(mL + pw, mT - 6, 'grid voltage', { anchor: 'end', cls: 't-faint' }));
    }

    function draw(W) {
      var wide = W >= 760, moving = S.moving, pad = 16, mL = wide ? 60 : 46, mT = wide ? 30 : 46, s = [];
      var side = wide && moving ? Math.max(220, Math.min(320, Math.round(W * 0.27))) : 0, gapS = side ? 32 : 0;
      var pw = W - mL - gapS - side - pad, ph = wide ? Math.min(Math.round(pw * 0.62), 460) : Math.round(pw * 0.92);
      var X = function (v) { return mL + pw * v / S.vaMax; }, Y = function (i) { return mT + ph - ph * i / S.iaMax; };
      var g = { wide: wide, X: X, Y: Y, mL: mL, mT: mT, pw: pw, ph: ph };
      // axes: ticks labelled directly, a faint grid, no frame
      var vx = K.niceStep(S.vaMax, 5), ix = K.niceStep(S.iaMax * 1e3, 5), a;
      for (a = 0; a <= S.vaMax + 1e-9; a += vx) s.push(K.line(X(a), mT, X(a), mT + ph, C.grid, 1) + T(X(a), mT + ph + 16, String(+a.toPrecision(6)), { anchor: 'middle' }));
      for (a = 0; a <= S.iaMax * 1e3 + 1e-9; a += ix) s.push(K.line(mL, Y(a / 1e3), mL + pw, Y(a / 1e3), C.grid, 1) + T(mL - 8, Y(a / 1e3) + 4, String(+a.toPrecision(6)), { anchor: 'end' }));
      s.push(T(mL + pw, mT + ph + 32, 'plate voltage, V', { anchor: 'end', cls: 't-faint' }) + T(mL - (wide ? 44 : 36), mT - (wide ? 12 : 28), 'plate current, mA', { cls: 't-faint' }));
      family(s, X, Y, mL, mT, pw, ph);
      // the dissipation limit
      var pa = S.t.limits.pa_w, dd = '', first = true, q, va, ia;
      if (pa) {
        for (q = 2; q <= 120; q++) { va = S.vaMax * q / 120; ia = pa / va; if (ia > S.iaMax) continue; dd += (first ? 'M' : 'L') + K.r1(X(va)) + ' ' + K.r1(Y(ia)); first = false; }
        if (dd) s.push('<path d="' + dd + '" fill="none" stroke="' + C.hotSoft + '" stroke-width="1" stroke-dasharray="4 4"/>');
        var hv = (wide || moving ? 0.74 : 0.5) * S.vaMax;   // on a phone clear of the grid voltages at the right edge
         if (pa / hv < S.iaMax) s.push(T(X(hv), Y(pa / hv) - 8, K.sig(pa) + ' W limit', { cls: 't-hot' }));
      }
      if (S.t.limits.va_v && S.t.limits.va_v < S.vaMax) s.push(K.line(X(S.t.limits.va_v), mT, X(S.t.limits.va_v), mT + ph, C.hotSoft, 1, '4 4') + T(X(S.t.limits.va_v) - 4, mT + 14, K.sig(S.t.limits.va_v) + ' V max', { anchor: 'end', cls: 't-hot' }));
      // data-sheet points
      (S.t.datasheet.points || []).forEach(function (pt) {
        if (pt.va <= S.vaMax && pt.ia_mA / 1e3 <= S.iaMax) s.push('<circle cx="' + K.r1(X(pt.va)) + '" cy="' + K.r1(Y(pt.ia_mA / 1e3)) + '" r="3.6" fill="none" stroke="' + C.ok + '" stroke-width="1.3"><title>data sheet: ' + pt.va + ' V, ' + pt.vg + ' V, ' + pt.ia_mA + ' mA</title></circle>');
      });
      if (!moving) {
        geo = null;
        return { h: mT + ph + 44, svg: s.join(''), label: 'Plate curves of the ' + short(S.t.name) + ' from its fitted model, with the data sheet\'s own points' };
      }
      var op = S.op, av = S.av || op, yb0 = mT + ph + 46, bh = wide ? 150 : 120;
      g.yb0 = yb0; g.bh = bh;
      if (wide) { g.xs0 = mL + pw + gapS; g.sw = side; g.Yi = Y; g.hx = g.xs0; g.hy = yb0; g.hw = side; g.hh = bh; g.H = yb0 + bh + pad; }
      else {
        g.xs0 = mL; g.sw = pw; g.iy0 = yb0 + bh + 44; g.ih = 96;
        g.Yi = function (i) { return g.iy0 + g.ih - g.ih * i / S.iaMax; };
        g.hx = mL; g.hy = g.iy0 + g.ih + 44; g.hw = pw; g.hh = 120; g.H = g.hy + g.hh + 28;
      }
      // a variant compared: its load line, the part in use and its resting point, grey and under the present one
      if (ctx.ref) refLayer(s, g);
      // the load line through the average point under this drive, and the part of it in use
      var iTop = av.ia + av.va / S.Rt, vEnd = av.va + av.ia * S.Rt, x0 = 0, y0 = iTop, x1 = vEnd, y1 = 0;
      if (y0 > S.iaMax) { x0 = (iTop - S.iaMax) * S.Rt; y0 = S.iaMax; }
      if (x1 > S.vaMax) { x1 = S.vaMax; y1 = av.ia - (S.vaMax - av.va) / S.Rt; }
      if (S.path) {
        var on = S.path.filter(function (q) { return q[0] >= 0 && q[0] <= S.vaMax && q[1] <= S.iaMax; }), pd = on.map(function (q, n) { return (n ? 'L' : 'M') + K.r1(X(q[0])) + ' ' + K.r1(Y(q[1])); }).join('');
        var used = S.vS.map(function (v, n) { return [v, S.iS[n]]; }).sort(function (q, w) { return q[0] - w[0]; }), le = on[on.length - 1] || [av.va, av.ia];
        s.push('<path d="' + pd + '" fill="none" stroke="' + C.dc + '" stroke-width="1.2"/>' + T(X(le[0]) - 6, Y(le[1]) - 8, 'the path under the top valve', { anchor: 'end', cls: 't-dc' }));
        s.push('<path d="' + used.map(function (q, n) { return (n ? 'L' : 'M') + K.r1(X(q[0])) + ' ' + K.r1(Y(q[1])); }).join('') + '" fill="none" stroke="' + (ctx.atLimit ? C.hot : C.brass) + '" stroke-width="3" stroke-linejoin="round"/>');
      } else {
        s.push(K.line(X(x0), Y(y0), X(x1), Y(y1), C.dc, 1.2) + T(X(x1) - 6, Y(y1) - 8, 'load line, ' + K.ohms(S.Rt, 3), { anchor: 'end', cls: 't-dc' }));
        s.push(K.line(X(S.vLo), Y(S.iHi), X(S.vHi), Y(S.iLo), ctx.atLimit ? C.hot : C.brass, 3));
      }
      // the resting point, cross-hairs running on into both traces
      var xq = X(op.va), yq = Y(op.ia);
      s.push(K.line(xq, mT, xq, yb0 + bh, C.line, 1, '2 4') + K.line(mL, yq, wide ? g.xs0 + g.sw : mL + pw, yq, C.line, 1, '2 4'));
      s.push('<circle cx="' + K.r1(xq) + '" cy="' + K.r1(yq) + '" r="3" fill="' + C.panel + '" stroke="' + C.text + '" stroke-width="1.4"/>');
      s.push(T(xq - 8, yq + 18, K.sig(op.va) + ' V, ' + K.amps(op.ia) + ', ' + K.sig(op.vg, 3) + ' V', { cls: 't-strong', anchor: 'end' }));
      // when the drive moves the average point visibly: the straight DC path from the resting point to it, and a dot
      var xa = X(av.va), ya = Y(av.ia);
      if (S.shown) s.push(K.line(xq, yq, xa, ya, C.dc, 1.4) + '<circle cx="' + K.r1(xa) + '" cy="' + K.r1(ya) + '" r="3" fill="' + C.dc + '"/>' +
        T(xa + 8, ya - 6, 'average under drive', { cls: 't-dc' }));
      // plate voltage over time, under the plot; time runs downward
      s.push(T(mL, yb0 - 8, 'plate voltage over time', { cls: 't-strong' }) + T(mL - 8, yb0 + 10, 'now', { anchor: 'end', cls: 't-faint' }) + T(mL - 8, yb0 + bh, 'older', { anchor: 'end', cls: 't-faint' }));
      var yx = yb0 + bh - 12;
      // the swing each way from the average plate voltage under this drive
      s.push(K.line(X(S.vLo), yx, xa - 3, yx, C.muted, 1.5) + K.line(xa + 3, yx, X(S.vHi), yx, C.muted, 1.5));
      if (X(S.vHi) - X(S.vLo) < 110) s.push(T(xa, yx + 14, '−' + K.sig(av.va - S.vLo, 3) + ' / +' + K.sig(S.vHi - av.va, 3) + ' V', { anchor: 'middle' }));   // too close for two labels
      else s.push(T(X(S.vLo), yx + 14, '−' + K.sig(av.va - S.vLo, 3) + ' V', { anchor: 'middle' }) + T(X(S.vHi), yx + 14, '+' + K.sig(S.vHi - av.va, 3) + ' V', { anchor: 'middle' }));
      // plate current over time: beside the plot when wide, under it when narrow; time runs to the right
      if (wide) s.push(T(g.xs0, mT - 12, 'plate current over time', { cls: 't-strong' }) + T(g.xs0, mT + ph + 16, 'now', { cls: 't-faint' }) + T(g.xs0 + g.sw, mT + ph + 16, 'older', { anchor: 'end', cls: 't-faint' }));
      else {
        s.push(T(mL, g.iy0 - 8, 'plate current over time', { cls: 't-strong' }) + T(mL, g.iy0 + g.ih + 14, 'now', { cls: 't-faint' }) + T(mL + pw, g.iy0 + g.ih + 14, 'older', { anchor: 'end', cls: 't-faint' }));
        s.push(K.line(mL, g.Yi(op.ia), mL + pw, g.Yi(op.ia), C.line, 1, '2 4') + T(mL - 8, g.Yi(S.iaMax) + 8, K.sig(S.iaMax * 1e3), { anchor: 'end' }) + T(mL - 8, g.Yi(0), '0', { anchor: 'end' }));
      }
      // harmonics of this stage's plate current, dB below the fundamental
      var hs = S.d.harmonics, floor = 100, bw = Math.min(34, (g.hw - 40) / 4 - 10), base = g.hy + g.hh - 18, top = g.hy + 22;
      var rh = ctx.ref && ctx.ref.harmonics, bwA = rh ? Math.round(bw * 0.58) : bw, bwB = bw - bwA - 3;
      s.push(T(g.hx, g.hy - 8, 'harmonics of the plate current' + (rh ? ', ' + ctx.ref.name + ' outlined' : ''), { cls: 't-strong' }));
      [0, 40, 80].forEach(function (db) { var yy = top + (base - top) * db / floor; s.push(K.line(g.hx + 34, yy, g.hx + g.hw, yy, C.grid, 1) + T(g.hx + 28, yy + 4, db ? '−' + db : '0', { anchor: 'end', cls: 't-faint' })); });
      s.push(T(g.hx + 28, base + 4, 'dB', { anchor: 'end', cls: 't-faint' }));
      for (var h = 1; h <= 4; h++) {
        var ratio = hs[h], db = Math.min(B.dbBelow(ratio), floor), bx = g.hx + 44 + (h - 1) * ((g.hw - 44) / 4), yy = top + (base - top) * db / floor;
        s.push('<rect x="' + K.r1(bx) + '" y="' + K.r1(yy) + '" width="' + K.r1(bwA) + '" height="' + K.r1(Math.max(base - yy, 0.5)) + '" fill="' + (h === 1 ? C.brass : '#6f6c66') + '"/>');
        if (rh) { var dbB = Math.min(B.dbBelow(rh[h]), floor), yB = top + (base - top) * dbB / floor; s.push('<rect x="' + K.r1(bx + bwA + 3.5) + '" y="' + K.r1(yB + 0.5) + '" width="' + K.r1(bwB - 1) + '" height="' + K.r1(Math.max(base - yB - 1, 0.5)) + '" fill="none" stroke="#8d8a83" stroke-width="1"/>'); }
        s.push(T(bx + bw / 2, base + 14, 'H' + (h + 1), { anchor: 'middle' }) + T(bx + bwA / 2, yy - 5, K.pct(ratio, 2), { anchor: 'middle', cls: h === 1 ? 't-brass' : '' }));
      }
      // by stage: each triode's own second harmonic, signed as it reaches the output, then the whole chain
      var H = g.H;
      if (S.alone.length > 1) {
        // names in a left column, bars about a zero line, values in a right column: nothing can collide
        var y0s = H + 28, rowH = 22, n = S.alone.length + 1, maxH = Math.max.apply(null, S.alone.map(function (x) { return x.h2; }).concat([ctx.tr.dist.h2, 1e-6]));
        var nameW = 120, valW = 72, half = Math.max(60, Math.min((W - mL - nameW - valW - pad) / 2, 240)), cx = mL + nameW + half;
        s.push(T(mL, y0s - 12, 'second harmonic by stage, signed as it reaches the output', { cls: 't-strong' }));
        s.push(K.line(cx, y0s - 2, cx, y0s + n * rowH - 6, C.line, 1));
        var rows = S.alone.map(function (x) { return { name: ctx.tubeName ? ctx.tubeName(x.stage) : 'stage ' + (x.stage + 1), v: x.h2 * x.sign, sel: x.stage === ctx.si }; });
        rows.push({ name: 'whole chain', v: ctx.tr.dist.h2 * ctx.tr.h2Sign, chain: true });
        rows.forEach(function (r, k) {
          var yy = y0s + k * rowH, w = half * Math.abs(r.v) / maxH, x = r.v >= 0 ? cx : cx - w;
          s.push(T(mL, yy + 10, r.name, { cls: r.chain ? 't-strong' : r.sel ? 't-brass' : '' }));
          s.push('<rect x="' + K.r1(x) + '" y="' + K.r1(yy) + '" width="' + K.r1(Math.max(w, 0.5)) + '" height="12" fill="' + (r.chain ? C.text : r.sel ? C.brass : '#6f6c66') + '"/>');
          s.push(T(cx + half + 12, yy + 10, (r.v >= 0 ? '+' : '−') + K.pct(Math.abs(r.v), 2), { cls: r.chain ? 't-strong' : '' }));
        });
        H = y0s + n * rowH + 8;
      }
      geo = g;
      // moving layers, filled in on every frame
      s.push('<path id="' + id + 'refV" fill="none" stroke="' + C.faint + '" stroke-width="1"/><path id="' + id + 'refI" fill="none" stroke="' + C.faint + '" stroke-width="1"/>');
      s.push('<path id="' + id + 'gv" stroke="' + C.brass + '" stroke-width="1" stroke-dasharray="1 3" fill="none"/><path id="' + id + 'gh" stroke="' + C.brass + '" stroke-width="1" stroke-dasharray="1 3" fill="none"/>');
      s.push('<path id="' + id + 'live" fill="none" stroke="' + C.brass + '" stroke-width="1.6"/>');
      s.push('<path id="' + id + 'trV" fill="none" stroke="' + C.brass + '" stroke-width="1.6" stroke-linejoin="round"/><path id="' + id + 'trI" fill="none" stroke="' + C.brass + '" stroke-width="1.6" stroke-linejoin="round"/>');
      s.push('<g id="' + id + 'ghost" pointer-events="none"></g>');
      s.push('<circle id="' + id + 'pt" r="5" fill="' + C.brass2 + '" stroke="' + C.panel + '" stroke-width="1.5"/>');
      s.push('<text id="' + id + 'liveT" class="t-brass" text-anchor="end"></text>');
      return { h: H, svg: s.join(''), label: 'Plate curves of the ' + short(S.t.name) + ' with its load line, the moving operating point, plate current and plate voltage over time, and harmonics' };
    }

    function paint(ph) {
      if (!geo || !$('pt')) return;
      var g = geo, p = S.p, vgNow = K.at(S.vg, ph), i = K.at(S.iS, ph), v = K.at(S.vS, ph);
      var hot = ctx.atLimit && ctx.limitWhy === 'grid' && ctx.limitStage === ctx.si && vgNow > -0.03 * Math.abs(S.op.vg);
      var d = '', q, va, ia;
      for (q = 0; q <= 80; q++) {
        va = S.vaMax * q / 80; ia = B.plateCurrent(p, va, vgNow);
        if (ia > S.iaMax) { var va0 = S.vaMax * (q - 1) / 80, i0 = B.plateCurrent(p, va0, vgNow), f = (S.iaMax - i0) / (ia - i0); d += 'L' + K.r1(g.X(va0 + f * (va - va0))) + ' ' + K.r1(g.mT); break; }
        d += (q ? 'L' : 'M') + K.r1(g.X(va)) + ' ' + K.r1(g.Y(ia));
      }
      var live = $('live'); live.setAttribute('d', d); live.setAttribute('stroke', hot ? C.hot : C.brass);
      var px = g.X(v), py = g.Y(i);
      $('pt').setAttribute('cx', K.r1(px)); $('pt').setAttribute('cy', K.r1(py)); $('pt').setAttribute('fill', hot ? C.hot : C.brass2);
      $('gv').setAttribute('d', 'M' + K.r1(px) + ' ' + K.r1(py) + 'V' + g.yb0);
      $('gh').setAttribute('d', g.wide ? 'M' + K.r1(px) + ' ' + K.r1(py) + 'H' + g.xs0 : '');
      var lt = $('liveT'); lt.textContent = 'grid ' + K.sig(vgNow, 3) + ' V'; lt.setAttribute('x', K.r1(px - 10)); lt.setAttribute('y', K.r1(py - 10));
      var dv = '', di = '', rv = '', ri = '', M = 80;
      for (q = 0; q <= M; q++) {
        var u = AGE * q / M, phq = ph - u, yy = g.yb0 + (g.bh - 26) * u / AGE, xx = g.xs0 + g.sw * u / AGE, c = q ? 'L' : 'M';
        dv += c + K.r1(g.X(K.at(S.vS, phq))) + ' ' + K.r1(yy); rv += c + K.r1(g.X(K.at(S.vRef, phq))) + ' ' + K.r1(yy);
        di += c + K.r1(xx) + ' ' + K.r1(g.Yi(K.at(S.iS, phq))); ri += c + K.r1(xx) + ' ' + K.r1(g.Yi(K.at(S.iRef, phq)));
      }
      $('trV').setAttribute('d', dv); $('trI').setAttribute('d', di); $('refV').setAttribute('d', rv); $('refI').setAttribute('d', ri);
    }

    function stats() {
      if (!S.moving) { statsEl.innerHTML = ''; statsEl.hidden = true; capEl.textContent = 'Grey curves: plate current against plate voltage, one per grid voltage, from the fitted model. Green rings: the data sheet\'s own points. Dashed red: the dissipation and plate-voltage limits.'; return; }
      statsEl.hidden = false;
      var op = S.op, av = S.av || op, d = S.d, lim = ctx.atLimit && ctx.limitStage === ctx.si;
      function b(v, l, sub, cls) { var p = v.split(' '); return '<div class="stat' + (cls ? ' ' + cls : '') + '"><div class="v">' + K.esc(p[0]) + '<small>' + K.esc(p.slice(1).join(' ')) + '</small></div><div class="l">' + K.esc(K.cap(l)) + '</div><div class="s">' + K.esc(sub) + '</div></div>'; }
      statsEl.innerHTML =
        b(K.sig(op.va) + ' V', 'Plate', K.amps(op.ia) + ', bias ' + K.sig(op.vg, 3) + ' V') +
        b(K.ohms(S.Rt, 3), 'Load on the plate', (ctx.rec && ctx.rec.load ? LOADS[ctx.rec.load.kind] || ctx.rec.load.kind : '') + (S.s.rk_ac && !S.s.pair ? ' + cathode' : '')) +
        b('±' + K.sig(S.vgPk, 3) + ' V', 'Grid swing', lim ? (ctx.limitWhy === 'grid' ? 'the grid reaches its limit' : 'the current nears cut-off') : 'peak, grid to cathode', lim ? 'limit' : '') +
        b(K.sig(S.vHi - S.vLo, 3) + ' V', 'Plate swing', 'down ' + K.sig(av.va - S.vLo, 3) + ', up ' + K.sig(S.vHi - av.va, 3) + ' V') +
        b(K.watts(S.pw, 3), 'Power into the load', 'at this level') +
        b(K.sig(100 * d.h2, 2) + ' %', 'Second harmonic', 'H3 ' + K.pct(d.h3, 2) + ', THD ' + K.pct(d.thd, 2));
      capEl.textContent = 'Grey curves: plate current against plate voltage, one per grid voltage, from the fitted model. Blue: ' + (S.path ? 'the way this valve goes with the one on top for a load, which no straight line describes' : 'the AC load line') + '. Thick ' + (ctx.atLimit ? 'red' : 'brass') +
        ': the part of it this level uses. Dashed red: the limits. Green rings: data-sheet points.' +
        (S.shown ? ' Blue dot: the average point at this level. Drive raises the average current, the stage\'s DC path moves the point off where it rests, and the load line pivots there.' : '') +
        ' The plate swings further one way than the other' + (S.shown ? ' from that average' : '') + '; that lopsidedness is the second harmonic.' +
        (S.alone.length > 1 ? ' The strip at the bottom gives each stage\'s own second harmonic with the sign it has at the output: opposite signs cancel.' : '') +
        (ctx.ref ? ' Grey: ' + ctx.ref.name + ', the variant compared' + (ctx.ref.what ? ' (' + ctx.ref.what + ')' : '') + ', with its load line, swing and resting point; its harmonics are the outlined bars.' : '');
    }

    compute(); stats();
    fig = K.fit(figEl, draw);
    K.clock.on(paint);
    // a line through (va, ia) with slope -1/Rt, cut to the plot: [x0, y0, x1, y1] in volts and amps, or null
    function lineThrough(va, ia, Rt) {
      var iTop = ia + va / Rt, vEnd = va + ia * Rt, x0 = 0, y0 = iTop, x1 = vEnd, y1 = 0;
      if (y0 > S.iaMax) { x0 = (iTop - S.iaMax) * Rt; y0 = S.iaMax; }
      if (x1 > S.vaMax) { x1 = S.vaMax; y1 = ia - (S.vaMax - va) / Rt; }
      return x0 < x1 ? [x0, y0, x1, y1] : null;
    }
    function inPlot(va, ia) { return va >= 0 && va <= S.vaMax && ia >= 0 && ia <= S.iaMax; }
    function refLayer(s, g) {
      var R = ctx.ref, L = lineThrough(R.op.va, R.op.ia, R.Rt);
      if (L) s.push(K.line(g.X(L[0]), g.Y(L[1]), g.X(L[2]), g.Y(L[3]), GREY, 1, '5 3'));
      if (inPlot(R.vLo, R.iHi) && inPlot(R.vHi, R.iLo)) s.push(K.line(g.X(R.vLo), g.Y(R.iHi), g.X(R.vHi), g.Y(R.iLo), GREY, 3));
      if (inPlot(R.op.va, R.op.ia)) {
        // its label in the first spot beside it clear of the present point and that point's two labels (both run to
        // its left: the grid voltage above, the resting point below), the side away from the present point first
        var x = g.X(R.op.va), y = g.Y(R.op.ia), xq = g.X(S.op.va), yq = g.Y(S.op.ia), cw = 6.6;
        var words = R.name + ': ' + K.sig(R.op.va, 3) + ' V, ' + K.amps(R.op.ia, 3), w = cw * words.length;
        var opWords = K.sig(S.op.va) + ' V, ' + K.amps(S.op.ia) + ', ' + K.sig(S.op.vg, 3) + ' V';
        var taken = [[xq - 8 - cw * 13, yq - 22, xq - 8, yq - 8], [xq - 8 - cw * opWords.length, yq + 6, xq - 8, yq + 20], [xq - 7, yq - 7, xq + 7, yq + 7]];
        var away = xq <= x, spots = [[away, -8], [away, 18], [!away, -8], [!away, 18]].map(function (p) { return { a: p[0] ? 'start' : 'end', x: p[0] ? x + 8 : x - 8, y: y + p[1] }; });
        var box = function (p) { return p.a === 'start' ? [p.x, p.y - 11, p.x + w, p.y + 3] : [p.x - w, p.y - 11, p.x, p.y + 3]; };
        var hit = function (a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; };
        var at = spots.filter(function (p) { var b = box(p); return b[0] >= g.mL && b[2] <= g.mL + g.pw && b[1] >= g.mT && !taken.some(function (t) { return hit(b, t); }); })[0] || spots[0];
        s.push('<circle cx="' + K.r1(x) + '" cy="' + K.r1(y) + '" r="4" fill="' + C.panel + '" stroke="' + GREY + '" stroke-width="1.4"/>' +
          T(at.x, at.y, words, { cls: 't-faint', anchor: at.a }));
      }
    }
    function ghost(c) {
      var el2 = $('ghost'); if (!el2 || !geo) return;
      if (!c || !inPlot(c.va, c.ia)) { el2.innerHTML = ''; return; }
      var g = geo, L = lineThrough(c.va, c.ia, S.Rt), x = g.X(c.va), y = g.Y(c.ia), right = x < g.mL + g.pw - 150;
      el2.innerHTML = (L ? K.line(g.X(L[0]), g.Y(L[1]), g.X(L[2]), g.Y(L[3]), C.brass2, 1, '4 4') : '') +
        '<circle cx="' + K.r1(x) + '" cy="' + K.r1(y) + '" r="6" fill="none" stroke="' + C.brass2 + '" stroke-width="1.6" stroke-dasharray="2 2"/>' +
        T(right ? x + 10 : x - 10, y - 10, K.sig(c.va, 3) + ' V, ' + K.amps(c.ia, 3) + ', ' + K.sig(c.vg, 3) + ' V', { anchor: right ? 'start' : 'end', cls: 't-brass' });
    }
    return { update: function (c) { ctx = c; compute(); stats(); fig.redraw(); }, ghost: ghost };
  };
})(typeof self !== 'undefined' ? self : this);
