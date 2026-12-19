/* SET amp designs: SVG drawings (signal chain, plate curves, operating-point map, spectrum).
   Plain JavaScript; window.Draw. Needs window.Bench. Code licence: MIT. */
(function (root) {
  'use strict';
  var B = root.Bench;
  var C = { text: '#ece9e2', muted: '#a29f97', faint: '#6f6c66', line: '#3a3b3e', grid: '#2a2b2f', brass: '#c49d5c',
            green: '#3fc683', greenSoft: '#8fcfab', amber: '#e07a5f', blue: '#7fa6c9', panel: '#1c1d21' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n(v, d) { return (+v).toFixed(d == null ? 1 : d); }
  function T(x, y, s, a) {
    a = a || {};
    return '<text x="' + n(x) + '" y="' + n(y) + '" fill="' + (a.fill || C.muted) + '" font-size="' + (a.size || 11) + '"' +
      (a.anchor ? ' text-anchor="' + a.anchor + '"' : '') + (a.weight ? ' font-weight="' + a.weight + '"' : '') + '>' + esc(s) + '</text>';
  }
  function L(x1, y1, x2, y2, a) {
    a = a || {};
    return '<line x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) + '" stroke="' + (a.stroke || C.muted) + '" stroke-width="' + (a.w || 1.2) + '"' +
      (a.dash ? ' stroke-dasharray="' + a.dash + '"' : '') + '/>';
  }
  function niceStep(span, target) {
    var raw = span / (target || 6), p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  }
  function trimZ(t) { return t.indexOf('.') >= 0 ? t.replace(/\.?0+$/, '') : t; }
  function fmtOhm(r) { return r >= 1e6 ? trimZ(n(r / 1e6, 1)) + ' MΩ' : r >= 1000 ? trimZ(n(r / 1000, 1)) + ' kΩ' : trimZ(n(r, r < 10 ? 2 : 0)) + ' Ω'; }
  function fmtCap(uF) { return uF >= 1 ? n(uF, uF % 1 ? 1 : 0) + ' µF' : n(uF * 1000, 0) + ' nF'; }

  // ------------------------------------------------------------------ signal chain
  /* spec: design-like { input, stages[], load{ohms} }; res: Bench.evaluate result (optional); tubes: id -> record.
     Each element gets a block as wide as its widest label, so labels never run into each other.
     Connectors are straight. The drawing keeps its natural size; a narrow screen scrolls it. */
  var CW = 6.75;                                   // width of one 11 px monospace character
  function tw(s, size) { return String(s).length * CW * (size || 11) / 11; }
  function shortName(name) { return String(name).replace(/\s*\(.*\)\s*$/, ''); }

  function chain(spec, res, tubes, opts) {
    opts = opts || {};
    var y = 58, H = 132, els = [];
    function el(half, labels, draw) {
      var w = 0; labels.forEach(function (l) { if (l) w = Math.max(w, tw(l[0], l[1])); });
      els.push({ half: half, w: Math.max(2 * half, w), draw: draw });
    }
    el(5, [['IN']], function (cx, P) {
      P.push('<circle cx="' + n(cx) + '" cy="' + y + '" r="5" fill="none" stroke="' + C.text + '" stroke-width="1.3"/>');
      P.push(T(cx, y - 16, 'IN', { anchor: 'middle', fill: C.text }));
    });
    spec.stages.forEach(function (st, i) {
      var rs = res && res.stages[i], sel = opts.selected === i;
      if (st.kind === 'follower') {
        var role = st.label || 'Follower', g = 'gain ' + n(st.gain != null ? st.gain : 0.98, 2);
        el(18, [[role], [g]], function (cx, P) {
          var x0 = cx - 18;
          P.push('<path d="M' + n(x0) + ' ' + (y - 20) + ' L' + n(x0 + 36) + ' ' + y + ' L' + n(x0) + ' ' + (y + 20) + ' Z" fill="' + C.panel + '" stroke="' + (sel ? C.brass : C.text) + '" stroke-width="1.3"/>');
          P.push(T(cx - 4, y + 4, 'SF', { anchor: 'middle', size: 10 }));
          P.push(T(cx, y - 32, role, { anchor: 'middle', fill: C.text }));
          P.push(T(cx, y + 40, g, { anchor: 'middle' }));
        });
        if (st.couple) capEl(st.couple);
        return;
      }
      var t = tubes[st.tube] || { name: st.tube }, nm = shortName(t.name);
      var role2 = st.label || 'Stage ' + (i + 1), opl = n(st.va_v, 0) + ' V · ' + n(st.ia_mA, st.ia_mA < 10 ? 1 : 0) + ' mA';
      var bl = rs && rs.vg != null ? 'bias ' + n(rs.vg, Math.abs(rs.vg) < 10 ? 2 : 1) + ' V' : '';
      el(28, [[role2], [opl], [bl]], function (cx, P) {
        P.push('<circle cx="' + n(cx) + '" cy="' + y + '" r="28" fill="' + C.panel + '" stroke="' + (sel ? C.brass : C.text) + '" stroke-width="' + (sel ? 2 : 1.3) + '"/>');
        P.push(T(cx, y + 4.5, nm, { anchor: 'middle', fill: C.text, size: nm.length > 5 ? 10.5 : 13 }));
        P.push(T(cx, y - 38, role2, { anchor: 'middle', fill: C.text }));
        P.push(T(cx, y + 46, opl, { anchor: 'middle' }));
        if (bl) P.push(T(cx, y + 61, bl, { anchor: 'middle', fill: C.faint }));
      });
      loadEl(st.load || {});
      if (st.couple) capEl(st.couple);
    });
    var lw = fmtOhm(spec.load.ohms), word = opts.loadWord || '';
    el(38, [['Load'], [lw, 12], [word]], function (cx, P) {
      P.push('<rect x="' + n(cx - 38) + '" y="' + (y - 17) + '" width="76" height="34" rx="4" fill="' + C.panel + '" stroke="' + C.text + '" stroke-width="1.3"/>');
      P.push(T(cx, y + 4.5, lw, { anchor: 'middle', fill: C.text, size: 12 }));
      P.push(T(cx, y - 27, 'Load', { anchor: 'middle', fill: C.text }));
      if (word) P.push(T(cx, y + 34, word, { anchor: 'middle' }));
    });

    // lay out left to right, then draw straight connectors between neighbours
    var P = [], x = 14, pos = [];
    els.forEach(function (e) { var w = e.w + 30; pos.push(x + w / 2); x += w; });
    for (var k = 1; k < els.length; k++) P.push(L(pos[k - 1] + els[k - 1].half, y, pos[k] - els[k].half, y, { stroke: C.muted, w: 1.3 }));
    els.forEach(function (e, k) { e.draw(pos[k], P); });
    var W = Math.ceil(x + 10);
    return '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Signal chain"><title>Signal chain</title>' + P.join('') + '</svg>';

    function capEl(c) {
      var a = fmtCap(c.c_uF), b = c.rg_ohm ? fmtOhm(c.rg_ohm) + ' to grid' : '';
      el(4, [[a], [b]], function (cx, P2) {
        P2.push(L(cx - 4, y - 13, cx - 4, y + 13, { stroke: C.text, w: 1.6 }));
        P2.push(L(cx + 4, y - 13, cx + 4, y + 13, { stroke: C.text, w: 1.6 }));
        P2.push(T(cx, y + 30, a, { anchor: 'middle' }));
        if (b) P2.push(T(cx, y + 45, b, { anchor: 'middle', fill: C.faint }));
      });
    }
    function loadEl(Ld) {
      var name = partName(Ld.part);
      if (Ld.kind === 'transformer') {
        var tap = Ld.taps ? (root.Designs ? root.Designs.pickTap(Ld, opts.tap) : Ld.taps[0]) : null;
        var ratio = tap ? tap.ratio : Ld.ratio;
        var rt = (+ratio).toFixed(2).replace(/\.?0+$/, '') + ' : 1', dmp = Ld.damping_ohm ? fmtOhm(Ld.damping_ohm) + ' across' : '';
        name = name || 'Transformer';
        el(18, [[name], [rt], [dmp]], function (cx, P2) {
          var x0 = cx - 18;
          P2.push('<rect x="' + n(x0) + '" y="' + (y - 22) + '" width="10" height="44" rx="2" fill="none" stroke="' + C.text + '" stroke-width="1.3"/>');
          P2.push(L(x0 + 16, y - 26, x0 + 16, y + 26, { stroke: C.text, w: 1.3 }));
          P2.push(L(x0 + 20, y - 26, x0 + 20, y + 26, { stroke: C.text, w: 1.3 }));
          P2.push('<rect x="' + n(x0 + 26) + '" y="' + (y - 16) + '" width="10" height="32" rx="2" fill="none" stroke="' + C.text + '" stroke-width="1.3"/>');
          P2.push(T(cx, y - 36, name, { anchor: 'middle', fill: C.text }));
          P2.push(T(cx, y + 42, rt, { anchor: 'middle' }));
          if (dmp) P2.push(T(cx, y + 57, dmp, { anchor: 'middle', fill: C.faint }));
        });
        return;
      }
      var word = { 'mu-follower': 'gyrator', ccs: 'CCS', resistor: fmtOhm(Ld.r_ohm || 0), choke: (Ld.l_h || '?') + ' H' }[Ld.kind] || Ld.kind;
      var below = (Ld.kind === 'mu-follower' || Ld.kind === 'ccs') ? fmtOhm(Ld.r_dyn_ohm || 1e6) + ' dynamic' : '';
      name = name || 'Plate load';
      el(31, [[name], [word], [below]], function (cx, P2) {
        P2.push('<rect x="' + n(cx - 31) + '" y="' + (y - 15) + '" width="62" height="30" rx="4" fill="none" stroke="' + C.text + '" stroke-width="1.3"/>');
        P2.push(T(cx, y + 4, word, { anchor: 'middle', fill: C.text }));
        P2.push(T(cx, y - 25, name, { anchor: 'middle', fill: C.text }));
        if (below) P2.push(T(cx, y + 33, below, { anchor: 'middle' }));
      });
    }
    function partName(id) {
      if (!id || !opts.parts) return '';
      var p = opts.parts[id]; if (!p) return '';
      return p.name.replace(/^Lundahl /, '').replace(/ \(.*\)$/, '').replace(/^Bartola gyrator board.*/, 'Gyrator board').replace(/^Naydenov custom 300B output transformer$/, 'Naydenov OPT');
    }
  }

  // ------------------------------------------------------------------ plate curves
  /* opts: { tube (record with model, limits), op {va, vg, ia}, R, swing {imin, imax}, points [{va, ia_mA}], width, height } */
  function curves(opts) {
    var p = opts.tube.model, lim = opts.tube.limits || {};
    var W = opts.width || 640, Hh = opts.height || 400, m = { l: 54, r: 18, t: 16, b: 42 };
    var vaMax = Math.max(lim.va_v || 300, opts.op ? opts.op.va * 1.6 : 0) * 1.15;
    var iaTop = (lim.ia_mA ? lim.ia_mA / 1e3 : 0) || (lim.pa_w / (0.45 * (lim.va_v || vaMax)));
    if (opts.op) iaTop = Math.max(iaTop, opts.op.ia * 2.6);
    var iaMax = iaTop * 1.05;
    var X = function (v) { return m.l + (W - m.l - m.r) * v / vaMax; };
    var Y = function (i) { return Hh - m.b - (Hh - m.t - m.b) * i / iaMax; };
    var out = [];
    out.push('<clipPath id="pc"><rect x="' + m.l + '" y="' + m.t + '" width="' + (W - m.l - m.r) + '" height="' + (Hh - m.t - m.b) + '"/></clipPath>');
    // grid and axes
    var sx = niceStep(vaMax, 7), sy = niceStep(iaMax * 1e3, 6);
    for (var gx = 0; gx <= vaMax + 1e-9; gx += sx) { out.push(L(X(gx), m.t, X(gx), Hh - m.b, { stroke: C.grid, w: 1 })); out.push(T(X(gx), Hh - m.b + 16, n(gx, 0), { anchor: 'middle', size: 10.5 })); }
    for (var gy = 0; gy <= iaMax * 1e3 + 1e-9; gy += sy) { out.push(L(m.l, Y(gy / 1e3), W - m.r, Y(gy / 1e3), { stroke: C.grid, w: 1 })); out.push(T(m.l - 8, Y(gy / 1e3) + 3.5, n(gy, sy < 1 ? 1 : 0), { anchor: 'end', size: 10.5 })); }
    out.push(T((m.l + W - m.r) / 2, Hh - 6, 'plate voltage, V', { anchor: 'middle', size: 11 }));
    out.push('<text x="14" y="' + ((m.t + Hh - m.b) / 2) + '" fill="' + C.muted + '" font-size="11" text-anchor="middle" transform="rotate(-90 14 ' + ((m.t + Hh - m.b) / 2) + ')">plate current, mA</text>');
    // grid-voltage curves
    var bias = opts.op ? Math.abs(opts.op.vg) : (p.law === 'power' ? 20 : 50 / p.mu * 3);
    var step = niceStep(Math.max(bias, 0.5) * 2, 8), body = [], labels = [];
    for (var k = 0; k < 40; k++) {
      var vg = -k * step, pts = [], last = null;
      for (var j = 0; j <= 120; j++) {
        var va = vaMax * j / 120, ia = B.plateCurrent(p, va, vg);
        if (ia > iaMax * 1.02) { if (pts.length) break; continue; }
        pts.push(n(X(va)) + ',' + n(Y(ia))); last = [va, ia];
      }
      if (!last || last[1] < iaMax * 0.004) { if (k > 0) break; }
      if (pts.length > 1) {
        body.push('<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + (vg === 0 ? C.text : C.muted) + '" stroke-width="' + (vg === 0 ? 1.3 : 1) + '" opacity="' + (vg === 0 ? 0.9 : 0.75) + '"/>');
        var lx = Math.min(last[0], vaMax * 0.985), ly = B.plateCurrent(p, lx, vg);
        if (ly > iaMax * 0.03) labels.push({ x: X(lx) - 3, y: Math.max(m.t + 11, Y(Math.min(ly, iaMax)) - 4), top: ly >= iaMax * 0.97, text: n(vg, step < 1 ? 1 : 0) + ' V' });
      }
    }
    // label a curve only where its label clears the last one: along the top edge by width, down the right edge by height
    var lastTop = null, lastSide = null;
    labels.forEach(function (lb) {
      if (lb.top) { if (lastTop != null && lb.x - lastTop < lb.text.length * 5.9 + 8) return; lastTop = lb.x; }
      else { if (lastSide != null && Math.abs(lb.y - lastSide) < 12) return; lastSide = lb.y; }
      body.push(T(lb.x, lb.y, lb.text, { anchor: 'end', size: 9.5, fill: C.faint }));
    });
    // dissipation limit
    if (lim.pa_w) {
      var pp = [];
      for (var q = 0; q <= 120; q++) { var v2 = vaMax * (0.05 + 0.95 * q / 120), i2 = lim.pa_w / v2; if (i2 <= iaMax) pp.push(n(X(v2)) + ',' + n(Y(i2))); }
      body.push('<polyline points="' + pp.join(' ') + '" fill="none" stroke="' + C.amber + '" stroke-width="1.2" stroke-dasharray="5 4"/>');
      var vl = Math.min(vaMax * 0.9, Math.max(lim.pa_w / (iaMax * 0.75), vaMax * 0.25));
      body.push(T(X(vl) + 4, Y(lim.pa_w / vl) - 6, n(lim.pa_w, lim.pa_w < 2 ? 2 : 1) + ' W', { fill: C.amber, size: 10.5 }));
    }
    if (lim.va_v) body.push(L(X(lim.va_v), m.t, X(lim.va_v), Hh - m.b, { stroke: C.amber, w: 1, dash: '2 4' }));
    // datasheet points
    (opts.points || []).forEach(function (pt) { body.push('<circle cx="' + n(X(pt.va)) + '" cy="' + n(Y(pt.ia_mA / 1e3)) + '" r="3.4" fill="none" stroke="' + C.green + '" stroke-width="1.4"><title>data sheet: ' + pt.va + ' V, ' + pt.vg + ' V, ' + pt.ia_mA + ' mA</title></circle>'); });
    // load line, swing and operating point
    if (opts.op && opts.R) {
      var o = opts.op, R = opts.R;
      var i0 = o.ia + o.va / R, v1 = o.va + o.ia * R;
      body.push(L(X(0), Y(i0), X(v1), Y(0), { stroke: C.blue, w: 1.3 }));
      if (opts.swing) {
        var s = opts.swing, va1 = o.va - (s.imax - o.ia) * R, va2 = o.va - (s.imin - o.ia) * R;
        body.push(L(X(va1), Y(s.imax), X(va2), Y(s.imin), { stroke: C.brass, w: 3.2 }));
      }
      body.push('<circle cx="' + n(X(o.va)) + '" cy="' + n(Y(o.ia)) + '" r="5" fill="' + C.brass + '"><title>operating point: ' + n(o.va, 0) + ' V, ' + n(o.ia * 1e3, 1) + ' mA, ' + n(o.vg, 2) + ' V</title></circle>');
    }
    out.push('<g clip-path="url(#pc)">' + body.join('') + '</g>');
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="Plate curves"><title>Plate curves of the ' + esc(opts.tube.name) + '</title>' + out.join('') + '</svg>';
  }

  // ------------------------------------------------------------------ operating-point map
  /* cands: recommend().candidates; key: thd field; marks: { current: {va, ia}, front: [] } */
  function opMap(cands, key, opts) {
    opts = opts || {};
    var xf = opts.x || function (c) { return c.pMax; };
    var W = opts.width || 560, Hh = opts.height || 300, m = { l: 52, r: 16, t: 14, b: 40 };
    var xs = cands.map(xf), ys = cands.map(function (c) { return 100 * c[key]; });
    var xMax = Math.max.apply(null, xs) * 1.08, yMax = Math.max.apply(null, ys) * 1.1;
    var X = function (v) { return m.l + (W - m.l - m.r) * v / xMax; };
    var Y = function (v) { return Hh - m.b - (Hh - m.t - m.b) * v / yMax; };
    var out = [];
    var sx = niceStep(xMax, 6), sy = niceStep(yMax, 5);
    for (var gx = 0; gx <= xMax + 1e-9; gx += sx) { out.push(L(X(gx), m.t, X(gx), Hh - m.b, { stroke: C.grid, w: 1 })); out.push(T(X(gx), Hh - m.b + 16, n(gx, sx < 1 ? 1 : 0), { anchor: 'middle', size: 10.5 })); }
    for (var gy = 0; gy <= yMax + 1e-9; gy += sy) { out.push(L(m.l, Y(gy), W - m.r, Y(gy), { stroke: C.grid, w: 1 })); out.push(T(m.l - 8, Y(gy) + 3.5, n(gy, sy < 0.1 ? 2 : sy < 1 ? 1 : 0), { anchor: 'end', size: 10.5 })); }
    out.push(T((m.l + W - m.r) / 2, Hh - 6, opts.xLabel || 'power before clipping, W', { anchor: 'middle', size: 11 }));
    out.push('<text x="14" y="' + ((m.t + Hh - m.b) / 2) + '" fill="' + C.muted + '" font-size="11" text-anchor="middle" transform="rotate(-90 14 ' + ((m.t + Hh - m.b) / 2) + ')">' + esc(opts.yLabel || 'distortion, %') + '</text>');
    var front = opts.front || [];
    var fp = front.slice().sort(function (a, b) { return xf(a) - xf(b); }).map(function (c) { return n(X(xf(c))) + ',' + n(Y(100 * c[key])); });
    if (fp.length > 1) out.push('<polyline points="' + fp.join(' ') + '" fill="none" stroke="' + C.brass + '" stroke-width="1" opacity=".55"/>');
    cands.forEach(function (c, i) {
      var onF = front.indexOf(c) >= 0, hot = c.paPct;
      var col = hot > 0.8 ? C.amber : hot > 0.6 ? C.brass : C.blue;
      out.push('<circle class="opdot" data-i="' + i + '" cx="' + n(X(xf(c))) + '" cy="' + n(Y(100 * c[key])) + '" r="' + (onF ? 4.4 : 2.6) + '" fill="' + (onF ? col : 'none') + '" stroke="' + col + '" stroke-width="1.2" style="cursor:pointer">' +
        '<title>' + n(c.va, 0) + ' V, ' + n(c.ia * 1e3, 1) + ' mA, bias ' + n(c.vg, 1) + ' V: ' + (opts.xText ? opts.xText(c) : n(c.pMax, 2) + ' W') + ', ' + n(100 * c[key], 2) + ' %, ' + n(100 * c.paPct, 0) + ' % of the plate rating</title></circle>');
    });
    if (opts.current) {
      var cur = opts.current;
      out.push('<circle cx="' + n(X(xf(cur))) + '" cy="' + n(Y(100 * cur[key])) + '" r="7" fill="none" stroke="' + C.text + '" stroke-width="1.6"><title>this stage now</title></circle>');
    }
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="Operating points against distortion"><title>Operating points</title>' + out.join('') + '</svg>';
  }

  // ------------------------------------------------------------------ harmonics
  function spectrum(harm, opts) {
    opts = opts || {};
    var W = opts.width || 360, Hh = opts.height || 170, m = { l: 40, r: 10, t: 12, b: 30 };
    var floor = 120, out = [];
    var bars = harm.slice(1, 8); // H2..H8
    var bw = (W - m.l - m.r) / bars.length;
    var Y = function (db) { return m.t + (Hh - m.t - m.b) * Math.min(db, floor) / floor; };
    for (var d = 0; d <= floor; d += 20) { out.push(L(m.l, Y(d), W - m.r, Y(d), { stroke: C.grid, w: 1 })); out.push(T(m.l - 6, Y(d) + 3.5, '−' + d, { anchor: 'end', size: 10 })); }
    bars.forEach(function (r, i) {
      var db = r > 0 ? -20 * Math.log10(r) : floor, x = m.l + i * bw + bw * 0.2, y = Y(db);
      out.push('<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(bw * 0.6) + '" height="' + n(Hh - m.b - y) + '" fill="' + (i === 0 ? C.brass : C.muted) + '" opacity="' + (i === 0 ? 0.95 : 0.7) + '"><title>H' + (i + 2) + ': ' + n(100 * r, 4) + ' % (−' + n(db, 1) + ' dB)</title></rect>');
      out.push(T(x + bw * 0.3, Hh - m.b + 15, 'H' + (i + 2), { anchor: 'middle', size: 10.5 }));
    });
    out.push(T(m.l, Hh - 2, 'dB below the fundamental', { size: 10 }));
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="Harmonics"><title>Harmonics</title>' + out.join('') + '</svg>';
  }

  root.Draw = { chain: chain, curves: curves, opMap: opMap, spectrum: spectrum, esc: esc, fmtOhm: fmtOhm, fmtCap: fmtCap, shortName: shortName };
})(typeof self !== 'undefined' ? self : this);
