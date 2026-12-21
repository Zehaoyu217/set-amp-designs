/* SET amp designs: a plain line plot, for a module's behaviour (SPEC 3.4, item 6). Views.plot(el, spec) -> { update(spec) }.
   Labels sit on the lines (no legend), ticks are faint, there is no box. Drawn at the figure's real width.
   spec = { x: { label, unit, log, ticks: [{ v, label }] }, y: { label, unit, log, from0, minSpan },
            series: [{ pts: [[x, y]], label, tone, dash }], marks: [{ x, y, label, tone }],
            band: { y0, y1, label }, hline: { y, label, tone }, note }
   tones: brass (signal, the module), dc (supply), ok (checked against a source or a valve model), hot (a limit),
   faint, text. Code licence: MIT. */
(function (root) {
  'use strict';
  var K = root.Kit, T = K.T, C = K.C;
  var Views = root.Views = root.Views || {};
  var TONE = { brass: C.brass, dc: C.dc, ok: C.ok, hot: C.hot, faint: C.faint, text: C.text };

  function decades(lo, hi) {
    var out = [];
    for (var e = Math.floor(Math.log10(lo) + 1e-9); e <= Math.ceil(Math.log10(hi) - 1e-9); e++) out.push(Math.pow(10, e));
    return out;
  }
  function linear(lo, hi) {
    var st = K.niceStep(hi - lo, 5), out = [];
    for (var v = Math.ceil(lo / st - 1e-9) * st; v <= hi + st * 1e-6; v += st) out.push(Math.abs(v) < st * 1e-9 ? 0 : v);
    return out;
  }
  // dec: decimals the tick step needs on a linear axis, so neighbouring ticks never read the same.
  // A log axis in volts, amps or watts reads with SI prefixes (100µ, 1m, 10), so eight decades stay short.
  var SMALL = { V: 1, A: 1, W: 1, H: 1, F: 1, s: 1 };
  function si(v) {
    var a = Math.abs(v);
    if (a >= 1e3) return K.sig(v / 1e3, 3) + 'k';
    if (a >= 1 || a === 0) return K.sig(v, 3);
    if (a >= 1e-3 - 1e-15) return K.sig(v * 1e3, 3) + 'm';
    if (a >= 1e-6 - 1e-18) return K.sig(v * 1e6, 3) + 'µ';
    return K.sig(v * 1e9, 3) + 'n';
  }
  function tick(v, unit, dec, log) {
    var a = Math.abs(v), s;
    if (unit === 'Ω' || unit === 'Hz') s = a >= 1e6 ? K.sig(v / 1e6, 3) + 'M' : a >= 1e3 ? K.sig(v / 1e3, 3) + 'k' : K.sig(v, 3);
    else if (log && SMALL[unit]) s = si(v);
    else if (dec != null) s = (Math.abs(v) < Math.pow(10, -dec) / 2 ? 0 : v).toFixed(dec);
    else s = K.sig(v, 3);
    return s;
  }
  function decimals(t) { return t.length > 1 ? Math.max(0, -Math.floor(Math.log10(t[1] - t[0]) + 1e-9)) : null; }
  // minSpan: a linear axis spans at least this (default a tenth of its largest value), so a flat line looks flat
  function range(vals, log, from0, minSpan) {
    var lo = Infinity, hi = -Infinity;
    vals.forEach(function (v) { if (isFinite(v) && (!log || v > 0)) { if (v < lo) lo = v; if (v > hi) hi = v; } });
    if (!isFinite(lo)) { lo = log ? 1 : 0; hi = log ? 10 : 1; }
    if (log) {
      if (hi / lo < 10) { var m = Math.sqrt(hi * lo); lo = m / 4; hi = m * 4; }
      return [Math.pow(10, Math.floor(Math.log10(lo) + 1e-9)), Math.pow(10, Math.ceil(Math.log10(hi) - 1e-9))];
    }
    if (from0) lo = Math.min(0, lo), hi = Math.max(0, hi);
    if (hi - lo < 1e-12) { hi += Math.abs(hi) * 0.1 + 1; lo -= from0 ? 0 : Math.abs(lo) * 0.1 + 1; }
    var ms = Math.max(minSpan || 0, 0.1 * Math.max(Math.abs(lo), Math.abs(hi)));
    if (hi - lo < ms) { var mid = (hi + lo) / 2; lo = mid - ms / 2; hi = mid + ms / 2; }   // from0 already spans zero, so never lands here
    var pad = (hi - lo) * 0.08;
    if (!(from0 && lo === 0)) lo -= pad;
    if (!(from0 && hi === 0)) hi += pad;
    var st = K.niceStep(hi - lo, 5);
    return [from0 && lo >= 0 ? 0 : Math.floor(lo / st) * st, from0 && hi <= 0 ? 0 : Math.ceil(hi / st) * st];
  }

  Views.plot = function (el, spec0) {
    var spec = spec0;
    function draw(W) {
      var narrow = W < 520, H = narrow ? 220 : 250, L = 52, R = narrow ? 12 : 132, TOP = 26, B = 40;
      var xs = [], ys = [];
      spec.series.forEach(function (s) { s.pts.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); }); });
      (spec.marks || []).forEach(function (m) { xs.push(m.x); ys.push(m.y); });
      if (spec.band) ys.push(spec.band.y0, spec.band.y1);
      if (spec.hline) ys.push(spec.hline.y);
      var xr = spec.x.log ? [Math.min.apply(null, xs.filter(function (v) { return v > 0; })), Math.max.apply(null, xs)] : [Math.min.apply(null, xs), Math.max.apply(null, xs)];
      var yr = range(ys, spec.y.log, spec.y.from0, spec.y.minSpan);
      // named ticks (C1, C2, C3): the axis is a row of places, so the first and last stand in from the edges
      if (spec.x.ticks && !spec.x.log) { var tv = spec.x.ticks.map(function (t) { return t.v; }); xr = [Math.min(xr[0], Math.min.apply(null, tv)) - 0.3, Math.max(xr[1], Math.max.apply(null, tv)) + 0.3]; }
      var X = spec.x.log ? function (v) { return L + (W - L - R) * Math.log(v / xr[0]) / Math.log(xr[1] / xr[0]); } : function (v) { return L + (W - L - R) * (v - xr[0]) / (xr[1] - xr[0] || 1); };
      var Y = spec.y.log ? function (v) { return TOP + (H - TOP - B) * (1 - Math.log(v / yr[0]) / Math.log(yr[1] / yr[0])); } : function (v) { return TOP + (H - TOP - B) * (1 - (v - yr[0]) / (yr[1] - yr[0])); };
      var s = '';
      // band and reference line under everything
      if (spec.band) {
        var b0 = Y(Math.min(spec.band.y1, yr[1])), b1 = Y(Math.max(spec.band.y0, yr[0]));
        s += '<rect x="' + L + '" y="' + K.r1(b0) + '" width="' + K.r1(W - L - R) + '" height="' + K.r1(b1 - b0) + '" fill="' + C.ok + '" fill-opacity="0.07"/>';
        s += T(L + 6, b0 + 14, spec.band.label, { cls: 't-ok' });
      }
      // ticks: y on the left, x along the bottom; a faint grid line at each y tick
      var yt = spec.y.log ? decades(yr[0], yr[1]) : linear(yr[0], yr[1]), yd = spec.y.log ? null : decimals(yt);
      yt.forEach(function (v) { s += K.line(L, Y(v), W - R, Y(v), C.grid, 1) + T(L - 8, Y(v) + 4, tick(v, spec.y.unit, yd, spec.y.log), { anchor: 'end', cls: 't-faint' }); });
      var xt = spec.x.ticks ? spec.x.ticks : (spec.x.log ? decades(xr[0], xr[1]) : linear(xr[0], xr[1])).map(function (v) { return { v: v }; });
      var xd = spec.x.log || spec.x.ticks ? null : decimals(xt.map(function (t) { return t.v; }));
      xt.forEach(function (t) { var x = X(t.v); if (x < L - 0.5 || x > W - R + 0.5) return; s += K.line(x, H - B, x, H - B + 4, C.line, 1) + T(x, H - B + 17, t.label != null ? t.label : tick(t.v, spec.x.unit, xd, spec.x.log), { anchor: 'middle', cls: 't-faint' }); });
      s += K.line(L, H - B, W - R, H - B, C.line, 1);
      s += T(L - 8, 12, spec.y.label + (spec.y.unit ? ', ' + spec.y.unit : ''), { cls: 't-faint' });
      s += T(W - R, H - 6, spec.x.label + (spec.x.unit ? ', ' + spec.x.unit : ''), { anchor: 'end', cls: 't-faint' });
      // series, each labelled at its right end; the reference line's label takes its place among them
      var ends = [];
      if (spec.hline) {
        var hy = Y(spec.hline.y);
        s += '<path d="M' + L + ' ' + K.r1(hy) + 'H' + (W - R) + '" stroke="' + (TONE[spec.hline.tone] || C.faint) + '" stroke-dasharray="4 4" stroke-width="1"/>';
        if (spec.hline.label) ends.push({ x: W - R - 2, ly: narrow ? hy - 6 : hy + 4, label: spec.hline.label, tone: 'faint' });
      }
      spec.series.forEach(function (se) {
        var d = '', last = null, prev = null;
        se.pts.forEach(function (p) {
          if (!isFinite(p[1]) || (spec.y.log && p[1] <= 0)) return;
          var px = X(p[0]), py = Math.max(TOP - 8, Math.min(H - B, Y(p[1])));
          d += (d ? 'L' : 'M') + K.r1(px) + ' ' + K.r1(py); prev = last; last = [px, py];
        });
        if (!d) return;
        s += '<path d="' + d + '" fill="none" stroke="' + (TONE[se.tone] || C.brass) + '" stroke-width="' + (se.tone === 'brass' ? 2 : 1.5) + '"' + (se.dash ? ' stroke-dasharray="5 4"' : '') + ' stroke-linejoin="round"/>';
        if (!se.label || !last) return;
        // on a phone the label sits over the line's end, inside the plot: a falling line would cross it,
        // so it rises by the line's fall across the label's width
        var ly = last[1] + 4;
        if (narrow) {
          var k = prev && last[0] > prev[0] ? Math.max(0, (last[1] - prev[1]) / (last[0] - prev[0])) : 0;
          ly = Math.max(TOP + 4, last[1] - 8 - k * se.label.length * 6.7);
        }
        ends.push({ x: last[0], ly: ly, label: se.label, tone: se.tone });
      });
      // end labels: keep them 14 px apart
      ends.sort(function (a, b) { return a.ly - b.ly; });
      for (var i = 1; i < ends.length; i++) if (ends[i].ly - ends[i - 1].ly < 14) ends[i].ly = ends[i - 1].ly + 14;
      ends.forEach(function (e) {
        var cls = e.tone === 'ok' ? 't-ok' : e.tone === 'dc' ? 't-dc' : e.tone === 'hot' ? 't-hot' : e.tone === 'faint' ? 't-faint' : 't-brass';
        s += narrow ? T(W - R, e.ly, e.label, { anchor: 'end', cls: cls }) : T(e.x + 8, e.ly, e.label, { cls: cls });
      });
      // marks: a ring and its words; a label that would sit on another goes under its point instead
      var boxes = [];
      (spec.marks || []).forEach(function (m) {
        if (!isFinite(m.x) || !isFinite(m.y)) return;
        var mx = X(m.x), my = Y(m.y), col = TONE[m.tone] || C.text, right = mx < L + (W - L - R) * 0.62, w = m.label.length * 6.7;
        var x0 = right ? mx + 10 : mx - 10 - w, ly = my - 8;
        var hit = function (y) { return boxes.some(function (b) { return x0 < b[0] + b[2] && x0 + w > b[0] && y - 11 < b[1] + 3 && y + 3 > b[1] - 11; }); };
        if (hit(ly)) ly = my + 18;
        if (hit(ly)) ly = my - 24;
        boxes.push([x0, ly, w]);
        s += '<circle cx="' + K.r1(mx) + '" cy="' + K.r1(my) + '" r="4.5" fill="' + C.panel + '" stroke="' + col + '" stroke-width="1.8"/>';
        s += T(right ? mx + 10 : mx - 10, ly, m.label, { anchor: right ? null : 'end', cls: m.tone === 'brass' ? 't-brass' : m.tone === 'faint' ? 't-faint' : 't-strong' });
      });
      return { h: H, svg: s, label: (spec.title || 'Plot') + ': ' + spec.y.label + ' against ' + spec.x.label };
    }
    var fig = K.fit(el, draw);
    return { update: function (sp) { spec = sp; fig.redraw(); } };
  };
})(typeof self !== 'undefined' ? self : this);
