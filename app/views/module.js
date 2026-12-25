/* SET amp designs: module drawings (SPEC 3.4, items 4 and 5).
     Views.boardGlyph(m, w, h)      a small closed board with port stubs, as an SVG string (catalogue rows)
     Views.moduleClosed(el, m)      the board as a design sees it: its ports on its edges, named and typed
     Views.moduleOpen(el, ctx)      the circuit inside (ours and generic modules only, D10), with a scope under
                                    each node, all on the page's one clock. ctx = { m, p, u, waves } -> { update(ctx) }
   Context the module sits in (a valve, B+, the next grid) is drawn faint; the module itself is drawn strong.
   Wires are straight. Code licence: MIT. */
(function (root) {
  'use strict';
  var K = root.Kit, G = K.G, T = K.T, C = K.C, esc = K.esc;
  var Views = root.Views = root.Views || {};
  var HV = 60;

  // ------------------------------------------------------------------ ports on the board's edges
  var SUPPLYISH = ['supply', 'regulator', 'filament'];
  function side(m, p) {
    if (p.kind === 'ground') return 'bottom';
    if (p.id === 'neg') return 'bottom';
    if (p.id === 'pos') return 'top';
    if (p.kind === 'dc-in') return SUPPLYISH.indexOf(m.kind) >= 0 ? 'left' : 'top';
    if (p.kind === 'plate') return m.kind === 'plate-load' ? 'bottom' : 'left';
    if (p.kind === 'cathode') return 'top';
    if (p.kind === 'screen') return 'right';
    if (p.kind === 'grid') return m.kind === 'bias' ? 'top' : 'right';
    if (p.kind === 'signal-in' || p.kind === 'ac-in') return 'left';
    return 'right';
  }
  function portTone(p) { return /^dc-|^ac-|filament|screen/.test(p.kind) ? 't-dc' : /^signal|grid|plate|cathode/.test(p.kind) ? 't-brass' : 't-faint'; }
  function placed(m) {
    var by = { left: [], right: [], top: [], bottom: [] };
    (m.ports || []).forEach(function (p) { by[side(m, p)].push(p); });
    return by;
  }

  Views.boardGlyph = function (m, w, h) {
    var by = placed(m), bx = 12, by0 = 8, bw = w - 24, bh = h - 16, s = '';
    s += G.board(bx, by0, bw, bh);
    var stub = function (list, f) { list.forEach(function (p, i) { var t = (i + 1) / (list.length + 1); s += f(t); }); };
    stub(by.left, function (t) { var y = by0 + bh * t; return K.line(2, y, bx, y, C.wire, 1.3); });
    stub(by.right, function (t) { var y = by0 + bh * t; return K.line(bx + bw, y, w - 2, y, C.wire, 1.3); });
    stub(by.top, function (t) { var x = bx + bw * t; return K.line(x, 1, x, by0, C.wire, 1.3); });
    stub(by.bottom, function (t) { var x = bx + bw * t; return K.line(x, by0 + bh, x, h - 1, C.wire, 1.3); });
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' + s + '</svg>';
  };

  Views.moduleClosed = function (el, m) {
    return K.fit(el, function (W) {
      var by = placed(m), narrow = W < 520, bw = Math.min(narrow ? 150 : 220, W - 200), bh = 96, bx = Math.round((W - bw) / 2), y0 = 58, s = '';
      var stub = narrow ? 34 : 56, H = y0 + bh + 62;
      s += G.board(bx, y0, bw, bh) + T(bx + bw / 2, y0 + 44, m.short, { anchor: 'middle', cls: 't-strong', size: 13 }) +
        T(bx + bw / 2, y0 + 62, m.origin.type === 'third-party' ? 'drawn closed: third-party' : 'opens below', { anchor: 'middle', cls: 't-faint', size: 10 });
      function lab(p) { return p.label + (narrow || p.label === p.kind || p.label.indexOf(p.kind) >= 0 ? '' : ' (' + p.kind + ')'); }
      // a side label that does not fit beside its stub goes over the stub, flush with the figure's edge
      by.left.forEach(function (p, i) {
        var y = y0 + bh * (i + 1) / (by.left.length + 1), t = lab(p), fits = t.length * 6.7 <= bx - stub - 12;
        s += K.wire([[bx - stub, y], [bx, y]]) + K.dot(bx - stub, y) +
          (fits ? T(bx - stub - 8, y + 4, t, { anchor: 'end', cls: portTone(p) }) : T(4, y - 10, t, { cls: portTone(p) }));
      });
      by.right.forEach(function (p, i) {
        var y = y0 + bh * (i + 1) / (by.right.length + 1), t = lab(p), fits = t.length * 6.7 <= W - 4 - (bx + bw + stub + 8);
        s += K.wire([[bx + bw, y], [bx + bw + stub, y]]) + K.dot(bx + bw + stub, y) +
          (fits ? T(bx + bw + stub + 8, y + 4, t, { cls: portTone(p) }) : T(W - 4, y - 10, t, { anchor: 'end', cls: portTone(p) }));
      });
      by.top.forEach(function (p, i) {
        var x = bx + bw * (i + 1) / (by.top.length + 1);
        s += K.wire([[x, y0 - 26], [x, y0]]) + K.dot(x, y0 - 26) + T(x, y0 - 34, lab(p), { anchor: 'middle', cls: portTone(p) });
      });
      by.bottom.forEach(function (p, i) {
        var x = bx + bw * (i + 1) / (by.bottom.length + 1);
        if (p.kind === 'ground') s += K.wire([[x, y0 + bh], [x, y0 + bh + 20]]) + G.ground(x, y0 + bh + 20);
        else s += K.wire([[x, y0 + bh], [x, y0 + bh + 26]]) + K.dot(x, y0 + bh + 26) + T(x + 10, y0 + bh + 30, lab(p), { cls: portTone(p) });
      });
      return { h: H, svg: s, label: m.name + ', closed: ports ' + (m.ports || []).map(function (p) { return p.label + ' (' + p.kind + ')'; }).join(', ') };
    });
  };

  // ------------------------------------------------------------------ the circuit inside (generic and ours)
  function fmt(v, unit) { return unit === 'A' ? K.amps(v, 3) : K.volts(v, 3); }
  function probe(x, y, label, anchor, dy) {
    return '<circle cx="' + K.r1(x) + '" cy="' + K.r1(y) + '" r="4" fill="' + C.panel + '" stroke="' + C.brass + '" stroke-width="1.6"/>' +
      T(anchor === 'end' ? x - 9 : x + 9, y + (dy != null ? dy : -8), label, { anchor: anchor === 'end' ? 'end' : null, cls: 't-brass' });
  }
  function ctx(s) { return '<g class="ctx">' + s + '</g>'; }
  // a faint valve: plate up to y-50, grid left to x-76; dh: filament legs
  function valve(x, y, o) {
    o = o || {};
    var s = G.triode(x, y, { dh: o.dh }) + K.wire([[x, y - 28], [x, y - (o.up || 46)]]) + K.wire([[x - 28, y], [x - (o.left || 70), y]]);
    if (o.plateWord !== false) s += T(x + 8, y - (o.up || 46) + 12, 'plate');
    if (o.gridWord !== false) s += T(x - (o.left || 70), y - 8, 'grid');
    return ctx(s);
  }
  var R = function (v) { return K.ohms(v, 3); };

  var DRAW = {};
  DRAW['cathode-rc'] = DRAW['cathode-r'] = function (c) {
    var withC = c.m.model.cathode === 'bypassed', up = withC && c.p.c_to === 'feed', two = withC && !up && c.p.c_up_uF > 0;
    var x = c.cx - (two && c.W < 420 ? 40 : 0), yv = 62, yk = 116, yr = 152, yg = 192, s = valve(x, yv);
    // a capacitor's foot on ground, or up to the feed (ultrapath, or a second one beside the first)
    var foot = function (xc, toFeed) { return toFeed ? K.wire([[xc, yr + 3], [xc, yr + 28], [xc + 12, yr + 28]], c.u && c.u.supplyV > HV ? 'hv' : '') + G.flag(xc + 12, yr + 28, 'feed', 1) : K.wire([[xc, yr + 3], [xc, yg]]) + G.ground(xc, yg); };
    s += K.wire([[x, yv + 28], [x, yr - 14]]) + G.resistor(x, yr) + K.wire([[x, yr + 14], [x, yg]]) + G.ground(x, yg);
    s += T(x - 12, yr + 4, R(c.p.r_ohm), { anchor: 'end' });
    if (withC) {
      s += K.wire([[x, yk], [x + 52, yk], [x + 52, yr - 3]]) + G.capacitor(x + 52, yr) + foot(x + 52, up) + K.dot(x, yk);
      s += T(x + 66, yr + 4, K.sig(c.p.c_uF, 3) + ' µF');
      if (two) s += K.wire([[x + 52, yk], [x + 122, yk], [x + 122, yr - 3]]) + G.capacitor(x + 122, yr) + foot(x + 122, true) + K.dot(x + 52, yk) + T(x + 136, yr + 4, K.sig(c.p.c_up_uF, 3) + ' µF');
    }
    s += K.flow([[x, yv + 28], [x, yg]], 'dc', 14 + (c.u && c.u.ia || 0.01) * 1500);
    return { h: 214, svg: s + probe(x, yk, 'cathode', 'end', -8) };
  };
  DRAW['filament-bias'] = function (c) {
    var x = c.cx, yv = 58, yb = 100, yf = 146, yr = 176, yg = 210, s = valve(x, yv, { dh: true });
    s += ctx(K.wire([[x - 8, yv + 28], [x - 8, yb]]) + K.wire([[x + 8, yv + 28], [x + 8, yb]]) + G.board(x - 56, yb, 112, 28) + T(x, yb + 19, 'filament supply', { anchor: 'middle', size: 11 }));
    s += K.wire([[x, yb + 28], [x, yr - 14]]) + G.resistor(x, yr) + K.wire([[x, yr + 14], [x, yg]]) + G.ground(x, yg);
    s += T(x - 12, yr + 4, R(c.p.r_ohm), { anchor: 'end' }) + T(x + 12, yr + 4, 'carries ' + K.amps((c.p.filament_a || 0) + (c.u && c.u.ia || 0), 3), { cls: 't-faint' });
    s += K.flow([[x, yb + 28], [x, yg]], 'dc', 14 + ((c.p.filament_a || 0) * 40));
    return { h: 230, svg: s + probe(x, yf, 'filament return', 'end') };
  };
  DRAW['diode-bias'] = function (c) {
    var x = c.cx, yv = 58, yk = 102, s = valve(x, yv), n = Math.max(1, Math.round(c.p.n || 1)), shown = Math.min(n, 4), y = yk;
    s += K.wire([[x, yv + 28], [x, yk]]);
    for (var k = 0; k < shown; k++) { s += K.wire([[x, y], [x, y + 6]]) + G.diodeDown(x, y + 14); y += 22; }
    if (n > shown) s += T(x + 14, y - 8, '… ' + n + ' in all', { cls: 't-faint' });
    if (c.p.r_ohm > 0) { s += K.wire([[x, y], [x, y + 6]]) + G.resistor(x, y + 20) + K.wire([[x, y + 34], [x, y + 40]]) + T(x + 14, y + 24, R(c.p.r_ohm), {}); y += 16; }   // E29
    s += K.wire([[x, c.p.r_ohm > 0 ? y + 24 : y + 6], [x, y + 24]]) + G.ground(x, y + 24) + T(x + 16, yk + 26, n + ' × ' + K.sig(c.p.vf_v != null ? c.p.vf_v : c.m.model.vf_v, 3) + ' V', {});
    s += K.flow([[x, yv + 28], [x, yk]], 'dc', 14 + (c.u && c.u.ia || 0.01) * 1500);
    return { h: y + 46, svg: s + probe(x, yk, 'cathode', 'end') };
  };
  DRAW['fixed-bias'] = function (c) {
    var x = c.cx + 40, yv = 70, xg = x - 96, s = '';
    s += ctx(G.triode(x, yv, {}) + K.wire([[x, yv - 28], [x, yv - 50]]) + T(x + 8, yv - 38, 'plate') + K.wire([[x, yv + 28], [x, 196]]) + G.ground(x, 196) +
             K.wire([[24, yv], [xg - 42, yv]]) + G.capacitor(xg - 39, yv, true) + T(24, yv - 10, 'from the driver'));
    s += K.wire([[xg - 36, yv], [x - 28, yv]]) + K.dot(xg, yv) + K.wire([[xg, yv], [xg, 110]]) + G.resistor(xg, 124) + K.wire([[xg, 138], [xg, 168], [xg + 14, 168]], Math.abs(c.p.v) > HV ? 'hv' : '');
    s += G.flag(xg + 14, 168, K.sig(-Math.abs(c.p.v), 3) + ' V', 1) + T(xg - 12, 128, 'grid return', { anchor: 'end', cls: 't-faint' });
    return { h: 214, svg: s + probe(xg, yv, 'grid', 'end', -10) + probe(xg + 70, 168, 'bias supply', null, 24) };
  };
  // E23: a cathode follower: the plate straight up to the supply, the signal out of the cathode
  DRAW['cathode-output'] = function (c) {
    var x = c.cx, yv = 96, yk = 142, yr = 172, yg = 208, xo = Math.min(c.W - 60, x + 130), rk = c.u && c.u.vk > 0 && c.u.ia > 0 ? c.u.vk / (c.u.ik || c.u.ia) : null, s = '';
    s += K.wire([[x, yv - 28], [x, 34], [x - 54, 34]], 'hv') + G.flag(x - 54, 34, 'B+' + (c.u && c.u.supplyV ? ' ' + K.sig(c.u.supplyV, 3) + ' V' : ''), -1);
    s += ctx(G.triode(x, yv, {}) + K.wire([[x - 28, yv], [x - 86, yv]]) + T(x - 86, yv - 8, 'grid') + K.wire([[x, yk], [x, yr - 14]]) + G.resistor(x, yr) + K.wire([[x, yr + 14], [x, yg]]) + G.ground(x, yg) + (rk ? T(x - 12, yr + 4, R(rk), { anchor: 'end' }) : ''));
    s += K.wire([[x, yv + 28], [x, yk], [xo, yk]]) + K.dot(x, yk) + T(xo, yk - 10, 'to what follows', { anchor: 'end' });
    s += K.flow([[x - 86, yv], [x - 28, yv]], 'sig', 40) + K.flow([[x, yk], [xo, yk]], 'sig', 40);
    return { h: 228, svg: s + probe(x, yk, 'cathode', 'end', -8) };
  };
  // E24: two triodes in series: the top one stands on the lower plate through the resistor, its grid on that plate
  DRAW['srpp-load'] = function (c) {
    var x = c.cx, yu = 76, yo = 116, yr = 138, yp = 168, yv = 206, xo = Math.min(c.W - 56, x + 140), xg = x - 58, pr = c.u && c.u.pair, atK = c.p.out !== 'plate', s = '';
    s += K.wire([[x, yu - 28], [x, 26], [x - 54, 26]], 'hv') + G.flag(x - 54, 26, 'B+' + (c.u && c.u.supplyV ? ' ' + K.sig(c.u.supplyV, 3) + ' V' : ''), -1);
    s += G.triode(x, yu, {}) + K.wire([[x, yu + 28], [x, yr - 14]], 'hv') + G.resistor(x, yr) + K.wire([[x, yr + 14], [x, yp]], 'hv') + K.dot(x, yp, 'hv') + K.wire([[x, yp], [xg, yp], [xg, yu], [x - 28, yu]], 'hv');
    s += T(x + 12, yr + 4, R(c.p.r_ohm)) + T(x + 36, yu - 4, c.u && c.u.tube ? String(c.u.tube.name).replace(/\s*\(.*\)\s*$/, '') : 'the same type', { cls: 't-strong' }) + (pr ? T(x + 36, yu + 10, K.sig(pr.top.va, 3) + ' V across', { cls: 't-faint' }) : '');
    s += ctx(G.triode(x, yv, {}) + K.wire([[x, yp], [x, yv - 28]]) + K.wire([[x - 28, yv], [x - 96, yv]]) + T(x - 96, yv - 8, 'grid') + K.wire([[x, yv + 28], [x, yv + 40]]) + T(x + 10, yv + 40, 'its bias'));
    var y = atK ? yo : yp;
    s += K.dot(x, y, 'hv') + K.wire([[x, y], [xo, y]], 'hv') + T(xo, y - 10, 'to what follows', { anchor: 'end' });
    s += K.flow([[x - 96, yv], [x - 28, yv]], 'sig', 40) + K.flow([[x, y], [xo, y]], 'sig', 40);
    return { h: 262, svg: s + probe(x + 62, y, atK ? 'top cathode' : 'lower plate', null, 18) };
  };
  function transformer(c, out) {
    var W = c.W, xt = Math.round(W * 0.5), y0 = 70, y1 = 150, xv = Math.max(90, xt - 150), s = '', hv = c.u && c.u.supplyV > HV ? 'hv' : '';
    var tap = c.p.taps ? root.Designs.pickTap({ taps: c.p.taps, tap: c.p.tap }, null) : null, n = tap ? tap.ratio : c.p.ratio;
    // B+ to the top of the primary; the valve's plate to the bottom
    s += K.wire([[xt - 10, y0], [xt - 10, 34], [xt - 64, 34]], hv) + G.flag(xt - 64, 34, 'B+' + (c.u && c.u.supplyV ? ' ' + K.sig(c.u.supplyV, 3) + ' V' : ''), -1);
    s += K.wire([[xt - 10, y1], [xt - 10, 176], [xv, 176], [xv, 186]], hv);
    s += ctx(G.triode(xv, 214, {}) + K.wire([[xv - 28, 214], [xv - 70, 214]]) + T(xv - 70, 206, 'grid'));
    s += G.transformer(xt, y0, y1) + T(xt + 16, 44, K.sig(n, 3) + ' : 1' + (tap && tap.id ? ', ' + tap.id + ' Ω tap' : ''));
    if (c.p.lp_h) s += T(xt - 18, (y0 + y1) / 2, K.sig(c.p.lp_h, 3) + ' H', { anchor: 'end', cls: 't-faint' });
    var xe = W - 48;
    if (!out) {
      var xd = xt + 64;
      s += K.wire([[xt + 10, y0], [xe, y0]]) + G.jack(xe + 7, y0) + T(xe + 7, y0 - 14, 'next grid', { anchor: 'end' });
      s += K.wire([[xt + 10, y1], [xd, y1]]) + K.wire([[xt + 10, y1], [xt + 10, y1 + 10]]) + G.ground(xt + 10, y1 + 10);
      if (c.p.damping_ohm) s += K.wire([[xd, y0], [xd, (y0 + y1) / 2 - 14]]) + G.resistor(xd, (y0 + y1) / 2) + K.wire([[xd, (y0 + y1) / 2 + 14], [xd, y1]]) + K.dot(xd, y0) + T(xd + 10, (y0 + y1) / 2 + 4, R(c.p.damping_ohm));
      s += K.flow([[xt + 10, y0], [xe, y0]], 'sig', 40);
      return { h: 246, svg: s + probe(xt - 10, 168, 'plate', 'end') + probe(Math.round((xd + xe) / 2), y0, 'secondary', null, -10) };
    }
    var xl = Math.min(xe, xt + 110), ohm = (c.u && c.u.loadOhms) || 8;
    s += K.wire([[xt + 10, y0], [xl, y0], [xl, (y0 + y1) / 2 - 14]]) + G.resistor(xl, (y0 + y1) / 2) + K.wire([[xl, (y0 + y1) / 2 + 14], [xl, y1], [xt + 10, y1]]) + K.wire([[xt + 10, y1], [xt + 10, y1 + 10]]) + G.ground(xt + 10, y1 + 10);
    s += T(xl + 12, (y0 + y1) / 2 + 4, 'load ' + R(ohm), { cls: 't-strong' }) + (c.p.damping_ohm > 0 ? T(xl + 12, (y0 + y1) / 2 + 19, 'and ' + R(c.p.damping_ohm) + ' beside it', { cls: 't-faint' }) : '');
    s += K.flow([[xt + 10, y0], [xl, y0], [xl, (y0 + y1) / 2 - 14]], 'sig', 40);
    return { h: 246, svg: s + probe(xt - 10, 168, 'plate', 'end') + probe(xl, y0, 'output') };
  }
  DRAW['interstage-transformer'] = function (c) { return transformer(c, false); };
  DRAW['output-transformer'] = function (c) { return transformer(c, true); };
  // a load between B+ (top) and the plate (bottom), the valve under it
  function plateLoad(c, body, words) {
    var x = c.cx, yp = 150, hv = c.u && c.u.supplyV > HV ? 'hv' : '', s = '';
    s += K.wire([[x, 46], [x, 30], [x - 56, 30]], hv) + G.flag(x - 56, 30, 'B+', -1);
    s += body(x, 46, yp - 12) + K.wire([[x, yp - 12], [x, yp]], hv) + K.dot(x, yp);
    s += ctx(G.triode(x, yp + 46, {}) + K.wire([[x, yp], [x, yp + 18]]) + K.wire([[x - 28, yp + 46], [x - 76, yp + 46]]) + T(x - 76, yp + 38, 'grid'));
    s += K.wire([[x, yp], [c.W - 48, yp]], hv) + G.jack(c.W - 41, yp) + T(c.W - 41, yp - 14, 'out', { anchor: 'middle' });
    s += T(x + 16, 70, words, { cls: 't-strong' });
    s += K.flow([[x, 30], [x, yp + 18]], 'dc', 14 + (c.u && c.u.ia || 0.005) * 1500) + K.flow([[x, yp], [c.W - 48, yp]], 'sig', 40);
    return { h: 230, svg: s + probe(x - 56, yp + 46, 'grid', 'end', -10) + probe(x + 40, yp, 'plate') };
  }
  DRAW['resistor-load'] = function (c) {
    return plateLoad(c, function (x, y0, y1) { var ym = (y0 + y1) / 2; return K.wire([[x, y0], [x, ym - 14]]) + G.resistor(x, ym) + K.wire([[x, ym + 14], [x, y1]]); }, R(c.p.r_ohm));
  };
  DRAW['choke-load'] = function (c) {
    return plateLoad(c, function (x, y0, y1) { return K.wire([[x, y0], [x, y0 + 14]]) + G.winding(x, y0 + 14, y1 - 14, 1) + K.wire([[x, y1 - 14], [x, y1]]) + '<path class="gl" d="M' + (x + 12) + ' ' + (y0 + 14) + 'V' + (y1 - 14) + '"/>'; }, K.sig(c.p.l_h, 3) + ' H');
  };
  DRAW['ccs-load'] = function (c) {
    return plateLoad(c, function (x, y0, y1) {
      var s = K.wire([[x, y0], [x, y0 + 2]]) + G.mosfet(x, y0 + 22) + K.wire([[x, y0 + 42], [x, y0 + 46]]) + G.mosfet(x, y0 + 66) + K.wire([[x, y0 + 86], [x, y1]]);
      s += K.wire([[x - 18, y0 + 66], [x - 30, y0 + 66], [x - 30, y1], [x, y1]]) + T(x - 34, y0 + 26, 'cascode', { anchor: 'end', cls: 't-faint' });
      return s;
    }, K.ohms(c.p.r_dyn_ohm, 3) + ' dynamic');
  };
  DRAW['capacitor-coupling'] = function (c) {
    var W = c.W, y = 86, xc = Math.round(W * 0.38), xg = Math.round(W * 0.58), s = '', bias = c.u && c.u.nextBias;
    s += G.jack(30, y) + T(30, y - 16, 'from the plate', {}) + K.wire([[37, y], [xc - 3, y]], c.u && c.u.va > HV ? 'hv' : '') + G.capacitor(xc, y, true);
    s += K.wire([[xc + 3, y], [W - 48, y]]) + G.jack(W - 41, y) + T(W - 41, y - 16, 'next grid', { anchor: 'end' }) + K.dot(xg, y);
    s += K.wire([[xg, y], [xg, y + 26]]) + G.resistor(xg, y + 40) + T(xg + 12, y + 44, R(c.p.rg_ohm));
    if (bias != null) s += K.wire([[xg, y + 54], [xg, y + 84], [xg + 14, y + 84]], Math.abs(bias) > HV ? 'hv' : '') + G.flag(xg + 14, y + 84, 'bias ' + K.sig(bias, 3) + ' V', 1);
    else s += K.wire([[xg, y + 54], [xg, y + 74]]) + G.ground(xg, y + 74);
    s += T(xc, y + 26, K.farads(c.p.c_uF * 1e-6, 3), { anchor: 'middle' });
    s += K.flow([[37, y], [xc - 3, y]], 'sig', 40) + K.flow([[xc + 3, y], [W - 48, y]], 'sig', 40);
    return { h: 200, svg: s + probe(70, y, 'plate side', null, -10) + probe(xg + 34, y, 'grid side', null, -10) };
  };
  // E30: a pentode's screen from its supply: a resistor, and what holds the screen still
  DRAW['screen-rc'] = DRAW['screen-ref'] = function (c) {
    var W = c.W, y = 86, ref = c.m.model.screen === 'ref', vf = c.u && c.u.screenFeed, lt = vf ? (W < 420 ? '' : 'supply ') + K.sig(vf, 3) + ' V' : 'supply', xa = 16 + G.flagW(lt), xv = W - (W < 420 ? 64 : 96), xs = xv - 28, sp = xs - xa;
    var xr = Math.round(xa + sp * 0.3), xn = Math.round(xa + sp * 0.62), hv = (vf || 0) > HV ? 'hv' : '', s = '';
    s += ctx(G.pentode(xv, y + 6, { id: 'scr' }) + K.wire([[xv, y - 22], [xv, y - 40]]) + T(xv + 8, y - 30, 'plate') + K.wire([[xv, y + 34], [xv, y + 52]]));
    s += G.flag(xa, y, lt, -1) + K.wire([[xa, y], [xr - 14, y]], hv) + G.resistor(xr, y, true) + K.wire([[xr + 14, y], [xs, y]], hv) + K.dot(xn, y, hv) + T(xr, y + 24, R(c.p.r_ohm), { anchor: 'middle' });
    if (ref) s += K.wire([[xn, y], [xn, y + 32]], hv) + (c.p.made_of === 'zener' ? G.zener : G.reference)(xn, y + 44) + K.wire([[xn, y + 56], [xn, y + 72]]) + G.ground(xn, y + 72) + T(xn + 18, y + 48, K.sig(c.p.v_ref, 3) + ' V');
    else s += K.wire([[xn, y], [xn, y + 39]], hv) + G.capacitor(xn, y + 42) + K.wire([[xn, y + 45], [xn, y + 72]]) + (c.p.c_to === 'cathode' ? G.flag(xn, y + 72, 'cathode', 1) : G.ground(xn, y + 72)) + T(xn + 14, y + 46, K.farads(c.p.c_uF * 1e-6, 3));
    s += K.flow([[xa, y], [xs, y]], 'dc', 14);
    return { h: 186, svg: s + probe(Math.round(xn - 22), y, 'screen', null, -12) };
  };
  // E25: parafeed: a capacitor into a transformer that carries no DC, its cold end on ground or back on the cathode
  DRAW['parafeed-output'] = function (c) {
    var W = c.W, y0 = 78, y1 = 162, ym = (y0 + y1) / 2, xc = Math.round(W * 0.25), xt = Math.round(W * 0.47), xe = W - 48, xs = Math.min(xe - 30, xt + 74), back = c.p.to === 'cathode', s = '', hv = c.u && c.u.va > HV ? 'hv' : '';
    var tap = c.p.taps ? root.Designs.pickTap({ taps: c.p.taps, tap: c.p.tap }, null) : null, n = tap ? tap.ratio : c.p.ratio;
    s += G.jack(30, y0) + T(30, y0 - 16, 'from the plate', {}) + K.wire([[37, y0], [xc - 3, y0]], hv) + G.capacitor(xc, y0, true) + K.wire([[xc + 3, y0], [xt - 10, y0]]) + T(xc, y0 + 26, K.farads(c.p.c_uF * 1e-6, 3), { anchor: 'middle' });
    s += G.transformer(xt, y0, y1) + T(xt + 6, y0 - 16, K.sig(n, 3) + ' : 1', { cls: 't-strong' });
    if (c.p.lp_h) s += T(xt - 20, ym + 14, K.sig(c.p.lp_h, 3) + ' H', { anchor: 'end', cls: 't-faint' });
    if (back) s += K.wire([[xt - 10, y1], [37, y1]]) + G.jack(30, y1) + T(30, y1 + 24, 'back to the cathode', {});
    else s += K.wire([[xt - 10, y1], [xt - 10, y1 + 12]]) + G.ground(xt - 10, y1 + 12);
    s += K.wire([[xt + 10, y0], [xe, y0]]) + G.jack(xe + 7, y0) + T(xe + 7, y0 - 16, 'to the load', { anchor: 'end' });
    s += K.wire([[xt + 10, y1], [xs, y1], [xs, y1 + 12]]) + G.ground(xs, y1 + 12);
    if (c.p.shunt_ohm > 0) s += K.dot(xs, y0) + K.wire([[xs, y0], [xs, ym - 14]]) + G.resistor(xs, ym) + K.wire([[xs, ym + 14], [xs, y1]]) + K.dot(xs, y1) + T(xs + 12, ym + 4, R(c.p.shunt_ohm));
    s += K.flow([[37, y0], [xc - 3, y0]], 'sig', 40) + K.flow([[xc + 3, y0], [xt - 10, y0]], 'sig', 40) + K.flow([[xt + 10, y0], [xe, y0]], 'sig', 40);
    return { h: 222, svg: s + probe(Math.round((37 + xc) / 2) - 8, y0, 'plate side', null, 18) + probe(xc + 14, y0, 'primary', null, -10) + probe(xe - 30, y0, 'output', 'end', 18) };
  };
  // E18: the plate wired to the next grid; the next cathode rides up on its resistor
  DRAW['direct-coupling'] = function (c) {
    var W = c.W, y = 70, xv = Math.round(W * 0.62), s = '', n = c.u && c.u.next, hv = 'hv';
    s += G.jack(30, y) + T(30, y - 16, 'from the plate', {}) + K.wire([[37, y], [xv - 28, y]], hv) + G.triode(xv, y, { id: 'dc-env' });
    s += K.wire([[xv, y - 28], [xv, 22]], hv) + T(xv + 12, 30, 'to its load', { cls: 't-faint' });
    s += K.wire([[xv, y + 28], [xv, y + 48]], hv) + G.resistor(xv, y + 62) + K.wire([[xv, y + 76], [xv, y + 92]]) + G.ground(xv, y + 92);
    s += T(xv + 14, y + 66, n ? R(n.vk / n.ik) : 'cathode resistor');
    s += K.flow([[37, y], [xv - 28, y]], 'sig', 40);
    return { h: 188, svg: s + probe(Math.round(W * 0.34), y, 'plate and next grid', null, -10) + (n ? probe(xv, y + 38, 'next cathode', 34, 0) : '') };
  };
  // E19: the driver's plate load hangs from the output transformer's tap
  DRAW['output-tap'] = function (c) {
    var W = c.W, xt = Math.round(W * 0.7), xo = xt - 10, xd = Math.max(96, Math.round(W * 0.28)), y0 = 60, y1 = 148, ym = 104, yv = 214, s = '', hv = 'hv';
    s += K.wire([[xo, y0], [xo, 30], [xo - 54, 30]], hv) + G.flag(xo - 54, 30, 'B+', -1) + G.transformer(xt, y0, y1) + K.wire([[xo, y1], [xo, yv - 28]], hv);
    s += T(xt + 22, ym + 4, 'output', { cls: 't-faint' }) + T(xt + 22, ym + 18, 'transformer', { cls: 't-faint' });
    s += K.wire([[xo, ym], [xd, ym], [xd, ym + 14]], hv) + K.dot(xo, ym, hv) + T((xo + xd) / 2, ym - 10, Math.round(100 * c.p.frac) + ' % from the B+', { anchor: 'middle', cls: 't-strong' });
    s += ctx(G.board(xd - 40, ym + 14, 80, 26) + T(xd, ym + 31, 'plate load', { anchor: 'middle', size: 11 }) + K.wire([[xd, ym + 40], [xd, yv - 28]]) + G.triode(xd, yv, { id: 'tp-d' }) +
             K.wire([[xd - 28, yv], [xd - 62, yv]]) + T(xd - 62, yv - 8, 'grid') + G.triode(xo, yv, { id: 'tp-o' }) + K.wire([[xd, ym + 60], [xo - 64, ym + 60], [xo - 64, yv], [xo - 28, yv]]) + K.dot(xd, ym + 60));
    s += K.flow([[xo, y1], [xo, yv - 28]], 'sig', 40) + K.flow([[xo, ym], [xd, ym], [xd, ym + 14]], 'sig', 40);
    return { h: 252, svg: s + probe(xd + 30, ym, 'tap', null, -10) + probe(xo, yv - 44, 'output plate', null, 6) };
  };
  DRAW['input-volume'] = function (c) {
    var W = c.W, xp = Math.round(W * 0.4), y = 70, s = '';
    s += G.jack(30, y) + T(30, y - 16, 'in', { anchor: 'middle' }) + K.wire([[37, y], [xp, y], [xp, 96]]) + G.pot(xp, 110) + K.wire([[xp, 124], [xp, 150]]) + G.ground(xp, 150);
    s += K.wire([[xp + 20, 110], [W - 48, 110]]) + G.jack(W - 41, 110) + T(W - 41, 94, 'first grid', { anchor: 'end' }) + T(xp - 12, 114, R(c.p.r_ohm), { anchor: 'end' });
    s += K.flow([[37, y], [xp, y], [xp, 96]], 'sig', 40) + K.flow([[xp + 20, 110], [W - 48, 110]], 'sig', 40);
    return { h: 172, svg: s + probe(80, y, 'input', null, -10) + probe(xp + 60, 110, 'wiper', null, -10) };
  };
  // E34: the source into the primary, the secondary up from the amplifier's ground, with its damper and what loads it
  DRAW['input-transformer'] = function (c) {
    var W = c.W, y0 = 64, y1 = 148, ym = (y0 + y1) / 2, pot = c.m.model.input === 'transformer-volume', xt = Math.round(W * 0.27), xe = W - 48, damp = c.p.rz_ohm > 0 && c.p.cz_pF > 0, xd = Math.round(W * (W < 420 ? 0.42 : 0.44)), xl = Math.round(W * (W < 420 ? 0.68 : 0.66)), s = '', any = pot || c.p.r_ohm > 0;
    s += G.jack(30, y0) + T(30, y0 - 16, 'in', { anchor: 'middle' }) + K.wire([[37, y0], [xt - 10, y0]]) + G.jack(30, y1) + T(23, y1 + 24, 'its ground', {}) + K.wire([[37, y1], [xt - 10, y1]]);
    s += G.transformer(xt, y0, y1) + T(xt, y0 - 20, '1 : ' + K.sig(c.p.ratio, 3), { anchor: 'middle', cls: 't-strong' });
    var xr = any ? xl : damp ? xd : xt + 40; s += K.wire([[xt + 10, y1], [xr, y1]]) + K.wire([[xt + 40, y1], [xt + 40, y1 + 14]]) + G.ground(xt + 40, y1 + 14);
    if (damp) s += K.dot(xd, y0) + K.wire([[xd, y0], [xd, ym - 32]]) + G.resistor(xd, ym - 18) + K.wire([[xd, ym - 4], [xd, ym + 14]]) + G.capacitor(xd, ym + 17) + K.wire([[xd, ym + 20], [xd, y1]]) + K.dot(xd, y1) + T(xd + 12, ym - 14, R(c.p.rz_ohm)) + T(xd + 12, ym + 21, K.farads(c.p.cz_pF * 1e-12, 2));
    if (pot) s += K.wire([[xt + 10, y0], [xl, y0], [xl, ym - 14]]) + G.pot(xl, ym) + K.wire([[xl, ym + 14], [xl, y1]]) + T(xl + 12, ym + 26, R(c.p.r_ohm)) + K.wire([[xl + 20, ym], [xe, ym]]) + G.jack(xe + 7, ym) + T(xe + 7, ym - 16, 'first grid', { anchor: 'end' });
    else { s += K.wire([[xt + 10, y0], [xe, y0]]) + G.jack(xe + 7, y0) + T(xe + 7, y0 - 16, 'first grid', { anchor: 'end' }); if (any) s += K.dot(xl, y0) + K.wire([[xl, y0], [xl, ym - 14]]) + G.resistor(xl, ym) + K.wire([[xl, ym + 14], [xl, y1]]) + T(xl + 12, ym + 4, R(c.p.r_ohm)); }
    s += K.flow([[37, y0], [xt - 10, y0]], 'sig', 40) + (pot ? K.flow([[xt + 10, y0], [xl, y0], [xl, ym - 14]], 'sig', 40) + K.flow([[xl + 20, ym], [xe, ym]], 'sig', 40) : K.flow([[xt + 10, y0], [xe, y0]], 'sig', 40));
    return { h: 206, svg: s + probe(62, y0, 'input', null, 18) + probe(pot ? xt + 46 : Math.round(W * 0.56), y0, pot ? 'volume control' : 'grid', null, -10) };
  };
  DRAW['input-grid-leak'] = function (c) {
    var W = c.W, y = 80, xg = Math.round(W * 0.5), s = '';
    s += G.jack(30, y) + T(30, y - 16, 'in', { anchor: 'middle' }) + K.wire([[37, y], [W - 48, y]]) + G.jack(W - 41, y) + T(W - 41, y - 16, 'first grid', { anchor: 'end' }) + K.dot(xg, y);
    s += K.wire([[xg, y], [xg, y + 26]]) + G.resistor(xg, y + 40) + K.wire([[xg, y + 54], [xg, y + 70]]) + G.ground(xg, y + 70) + T(xg + 12, y + 44, R(c.p.r_ohm));
    s += K.flow([[37, y], [W - 48, y]], 'sig', 40);
    return { h: 172, svg: s + probe(80, y, 'input', null, -10) + probe(W - 90, y, 'grid', null, -10) };
  };
  DRAW['lc-decouple'] = DRAW['rc-decouple'] = function (c) {
    // the row is laid out between the two flags, measured, so neither runs off the figure on a phone
    var W = c.W, y = 76, hv = c.p.v_in > HV ? 'hv' : '', s = '';
    var lt = 'rail ' + K.sig(c.p.v_in, 3) + ' V', rt = W < 620 ? 'stage' : 'to the stage';
    var xa = 16 + G.flagW(lt), xb = W - 16 - G.flagW(rt), sp = xb - xa;
    var xp = xa + 0.12 * sp, xr = xa + 0.36 * sp, xo = xa + 0.62 * sp, xq = xa + 0.8 * sp;
    s += G.flag(xa, y, lt, -1) + (c.p.l_h ? K.wire([[xa, y], [xr - 24, y]], hv) + G.choke(xr - 24, xr + 24, y) + K.wire([[xr + 24, y], [xb, y]], hv) : K.wire([[xa, y], [xr - 14, y]], hv) + G.resistor(xr, y, true) + K.wire([[xr + 14, y], [xb, y]], hv)) + G.flag(xb, y, rt, 1);
    s += K.dot(xo, y, hv) + K.wire([[xo, y], [xo, y + 37]], hv) + G.capacitor(xo, y + 40) + K.wire([[xo, y + 43], [xo, y + 70]]) + G.ground(xo, y + 70);
    // the resistor's value under the wire, the probes' names over it: they never meet
    if (c.p.bleed_ohm > 0) { var xg = xo + 0.11 * sp; s += K.dot(xg, y, hv) + K.wire([[xg, y], [xg, y + 26]], hv) + G.resistor(xg, y + 40) + K.wire([[xg, y + 54], [xg, y + 70]]) + G.ground(xg, y + 70) + T(xg + 12, y + 60, R(c.p.bleed_ohm)); }
    s += T(xr, y + 24, c.p.l_h ? K.sig(c.p.l_h, 3) + ' H, ' + R(c.p.r_ohm) : R(c.p.r_ohm), { anchor: 'middle' }) + T(xo + 14, y + 44, K.sig(c.p.c_uF, 3) + ' µF');
    s += K.flow([[xa, y], [xb, y]], 'dc', 14 + (c.p.mA || 1) * 1.5);
    return { h: 172, svg: s + probe(xp, y, 'rail', null, -10) + probe(xq, y, 'out', null, -10) };
  };

  // ------------------------------------------------------------------ supplies (E2): winding, rectifier, ladder
  /* the rectifier's current over one mains cycle, split by the half that carries it: the top diode (or anode) conducts
     while the winding's top end is positive, the bottom one in the other half. Each lights blue while it conducts. */
  function halves(S) {
    var a = S.rect.wave, n = a.length, top = [], bot = [];
    for (var k = 0; k < n; k++) { var first = k < n / 2; top.push(first ? a[k] : 0); bot.push(first ? 0 : a[k]); }
    return { top: top, bot: bot, all: Array.prototype.slice.call(a) };
  }
  // a winding: its primary faint (mains), its secondary strong, ends at (x+10, y0) and (x+10, y1)
  function winding(x, y0, y1, words, narrow) {
    var s = ctx(G.winding(x - 10, y0, y1, 1) + K.wire([[x - 10, y0], [x - 22, y0]]) + K.wire([[x - 10, y1], [x - 22, y1]]) + (narrow ? '' : T(x - 26, (y0 + y1) / 2 + 4, 'mains', { anchor: 'end' })));
    s += G.winding(x + 10, y0, y1, -1) + '<path class="gl" d="M' + (x - 1.5) + ' ' + y0 + 'V' + y1 + 'M' + (x + 1.5) + ' ' + y0 + 'V' + y1 + '"/>';
    return s + T(x, y1 + 26, words, { anchor: 'middle' });
  }
  // a bridge drawn as its box: ~ pins on the left at y0 and y1, + on the right at y0, − on the right at y1
  // neg: a negative supply takes its rail from the bridge's − terminal (top) and grounds the +
  function bridgeBox(x, y0, y1, id, words, neg) {
    return '<rect class="gl-fill" id="' + id + '" x="' + (x - 18) + '" y="' + (y0 - 14) + '" width="36" height="' + (y1 - y0 + 28) + '" rx="2"/>' +
      T(x, (y0 + y1) / 2 - 2, 'bridge', { anchor: 'middle', size: 10 }) + T(x, (y0 + y1) / 2 + 11, words, { anchor: 'middle', size: 10, cls: 't-faint' }) +
      T(x + 12, y0 + 4, neg ? '−' : '+', { anchor: 'middle', size: 11 }) + T(x + 12, y1 + 4, neg ? '+' : '−', { anchor: 'middle', size: 11 });
  }
  // a diode pointing left (cathode towards the winding): a negative supply's rectifier, mirrored about its own centre
  function diodeLeft(x, y, id) { return '<g transform="translate(' + (2 * x) + ' 0) scale(-1 1)">' + G.diode(x, y, id) + '</g>'; }
  DRAW['bplus-supply'] = function (c) {
    var Ms = root.Modules, W = c.W, narrow = W < 620, p = c.p, S = Ms.simOf(c.m, p), Rr = S.R || {}, s = '', pol = Ms.polOf(c.m);
    var hv = Math.max(S.noLoad, S.peak.v) > HV ? 'hv' : '';
    var yT = 72, yB = 152, ym = (yT + yB) / 2, yC = yT + 40, yG = yT + 84;
    var bridge = p.wave === 'bridge', half = p.wave === 'half', H = halves(S), part = Rr.part || {};
    var nm = part.name ? String(part.name).replace(/\s*\(.*\)\s*$/, '') : p.rect === 'si' ? 'silicon' : String(p.rect);
    var xw = narrow ? 40 : 78, xd = xw + (narrow ? 58 : 96), xj = xd + (narrow ? 30 : 46);
    var last = S.nodes[S.nodes.length - 1], out = c.m.model.out_label || 'out';
    var flagT = narrow ? (pol < 0 ? 'bias' : 'B+') : out + ' ' + K.sig(pol * last.dc, 3) + ' V';
    var xEnd = W - 16 - G.flagW(flagT), lad = Ms.ladderOf(p, c.m), step = (xEnd - xj) / (lad.length + 0.5);
    s += winding(xw, yT, yB, bridge || half ? K.sig(p.v_ac_rms, 3) + ' V' : '2 × ' + K.sig(p.v_ac_rms, 3) + ' V', narrow);
    if (bridge) {
      s += K.wire([[xw + 10, yT], [xd - 18, yT]], hv) + K.wire([[xw + 10, yB], [xd - 18, yB]], hv) + bridgeBox(xd, yT, yB, 'brg', narrow ? '' : nm, pol < 0);
      s += K.wire([[xd + 18, yT], [xj, yT]], hv) + K.wire([[xd + 18, yB], [xd + 30, yB], [xd + 30, yB + 10]]) + G.ground(xd + 30, yB + 10);
      K.light('brg', H.all);
    } else if (half) {
      // one diode from the winding's top end; the other end to ground. A negative supply's diode points back at the winding
      s += K.wire([[xw + 10, yB], [xw + 28, yB], [xw + 28, yB + 10]]) + G.ground(xw + 28, yB + 10);
      s += K.wire([[xw + 10, yT], [xd - 8, yT]], hv) + (pol < 0 ? diodeLeft(xd, yT, 'dA') : G.diode(xd, yT, 'dA')) + K.wire([[xd + 8, yT], [xj, yT]], hv) + K.dot(xj, yT, hv);
      s += T(xd, yT - 16, nm, { anchor: 'middle', cls: 't-strong' });
      K.light('dA', H.all);
    } else {
      // centre tap to ground; each end through its own diode (or anode) to C1
      s += K.wire([[xw + 10, ym], [xw + 28, ym], [xw + 28, ym + 12]]) + G.ground(xw + 28, ym + 12) + K.dot(xw + 10, ym);
      s += K.wire([[xw + 10, yT], [xd - 8, yT]], hv) + G.diode(xd, yT, 'dA') + K.wire([[xd + 8, yT], [xj, yT]], hv);
      s += K.wire([[xw + 10, yB], [xd - 8, yB]], hv) + G.diode(xd, yB, 'dB') + K.wire([[xd + 8, yB], [xj, yB], [xj, yT]], hv) + K.dot(xj, yT, hv);
      if (Rr.valve) s += '<rect class="gl" x="' + (xd - 17) + '" y="' + (yT - 20) + '" width="34" height="' + (yB - yT + 40) + '" rx="16"/>' +
        T(xd, yT - 28, nm, { anchor: 'middle', cls: 't-strong' }) + (narrow ? '' : T(xd, yB + 36, 'heater ' + K.sig(part.rectifier.filament_v, 2) + ' V ' + K.sig(part.rectifier.filament_a, 2) + ' A', { anchor: 'middle', cls: 't-faint' }));
      else s += T(xd, yT - 16, narrow ? 'SiC' : nm, { anchor: 'middle', cls: 't-strong' });
      K.light('dA', H.top); K.light('dB', H.bot);
    }
    // the ladder: capacitors down to ground, chokes (or resistors) along the top
    var probes = '', pdy = narrow ? -20 : -10;
    s += K.wire([[xj, yT], [xj + step * 0.5, yT]], hv);
    lad.forEach(function (e, k) {
      var x = xj + step * (k + 0.5), prev = xj + step * (k - 0.5), next = xj + step * (k + 1.5);
      if (e.c_uF != null) {
        var n = (k / 2) + 1;
        s += K.wire([[x, yT], [x, yC - 3]], hv) + G.capacitor(x, yC) + K.wire([[x, yC + 3], [x, yG]]) + G.ground(x, yG) + K.dot(x, yT, hv);
        s += T(x + 12, yC + 4, K.sig(e.c_uF, 3) + ' µF');
        probes += probe(x, yT, 'C' + n, null, pdy);
        if (k === lad.length - 1) s += K.wire([[x, yT], [xEnd, yT]], hv);
      } else {
        var a = x - Math.min(24, step * 0.36), b = x + Math.min(24, step * 0.36);
        s += K.wire([[prev, yT], [a, yT]], hv) + K.wire([[b, yT], [next, yT]], hv);
        if (e.l_h != null) s += G.choke(a, b, yT) + T(x, yT + 20, K.sig(e.l_h, 3) + ' H' + (narrow ? '' : ', ' + K.ohms(e.dcr_ohm, 3)), { anchor: 'middle' });
        else s += K.wire([[a, yT], [x - 14, yT]], hv) + G.resistor(x, yT, true) + K.wire([[x + 14, yT], [b, yT]], hv) + T(x, yT + 24, K.ohms(e.r_ohm, 3), { anchor: 'middle' });
      }
    });
    s += G.flag(xEnd, yT, flagT, 1);
    s += K.flow([[xj, yT], [xEnd, yT]], 'dc', 14 + Math.min(S.load.i * 1000, 250) * 0.3);
    return { h: yB + 50, svg: s + probes };
  };
  // an adjustable regulator as a current source: OUT through the set resistor to ADJ, and the filament hangs from ADJ
  DRAW['lm317-filament'] = function (c) {
    var W = c.W, narrow = W < 620, p = c.p, y = 66, s = '', vref = c.m.model.vref_v, lt = 'raw ' + K.sig(p.raw_v, 3) + ' V';
    var xa = 16 + G.flagW(lt), xr = narrow ? xa + 76 : Math.max(xa + 90, Math.round(W * 0.3)), xs = xr + (narrow ? 66 : 120), xv = xs + (narrow ? 60 : 180);
    var yA = y + 20, yN = y + 66, yF = y + 96;
    s += G.flag(xa, y, lt, -1) + K.wire([[xa, y], [xr - 34, y]]);
    s += '<rect class="gl-fill" x="' + (xr - 34) + '" y="' + (y - 20) + '" width="68" height="40" rx="2"/>' + T(xr, y + 4, 'LM317', { anchor: 'middle', cls: 't-strong' }) +
      (narrow ? '' : T(xr - 30, y - 24, 'in', { cls: 't-faint', size: 10 }) + T(xr + 30, y - 24, 'out', { anchor: 'end', cls: 't-faint', size: 10 })) + T(xr - 6, y + 34, 'adj', { anchor: 'end', cls: 't-faint', size: 10 });
    s += K.wire([[xr + 34, y], [xs, y], [xs, yN - 44]]) + G.resistor(xs, yN - 30) + K.wire([[xs, yN - 16], [xs, yN]]);
    s += K.wire([[xr, yA], [xr, yN], [xs, yN]]) + K.dot(xs, yN);
    s += narrow ? T(xs - 10, yN - 26, R(p.a > 0 ? vref / p.a : 0), { anchor: 'end' })
                : T(xs + 12, yN - 32, R(p.a > 0 ? vref / p.a : 0)) + T(xs + 12, yN - 18, vref + ' V across it', { cls: 't-faint' });
    // the filament: a directly heated valve's legs, drawn faint (what the module feeds)
    s += K.wire([[xs, yN], [xv - 8, yN], [xv - 8, yN - 10]]) + ctx(G.triode(xv, yN - 38, { dh: true }) + K.wire([[xv + 8, yN - 10], [xv + 8, yF]]) + G.ground(xv + 8, yF));
    s += T(xv + 34, yN - 34, narrow ? K.sig(p.filament_v, 2) + ' V' : 'filament ' + K.sig(p.filament_v, 3) + ' V, ' + K.sig(p.a, 3) + ' A', { cls: 't-faint' });
    s += K.flow([[xa, y], [xr - 34, y]], 'dc', 14 + p.a * 20) + K.flow([[xr + 34, y], [xs, y], [xs, yN], [xv - 8, yN]], 'dc', 14 + p.a * 20);
    return { h: yF + 22, svg: s + probe(xa + 12, y, 'raw', null, -10) + probe(xv - 8, yN, 'filament', 'end', 18) };
  };
  /* an adjustable regulator holding a voltage (E12): R1 from OUT to ADJ and R2 from ADJ to the return set it; a capacitor
     across R2, where used, keeps the divider from multiplying the reference's ripple and noise. The filament hangs from OUT. */
  DRAW['cv-filament'] = function (c) {
    var W = c.W, narrow = W < 620, p = c.p, y = 96, s = '', vout = p.filament_v + (p.bias_v || 0), lt = 'raw ' + K.sig(p.raw_v, 3) + ' V', cap = p.adj !== 'none';
    var xa = 16 + G.flagW(lt), xr = narrow ? xa + 76 : Math.max(xa + 90, Math.round(W * 0.3)), xs = xr + (narrow ? 60 : 120), xc = xs + (narrow ? 32 : 52), xv = xc + (narrow ? 46 : 150);
    var yN = y + 62, yB = y + 124, m1 = (y + yN) / 2, m2 = (yN + yB) / 2;
    s += G.flag(xa, y, lt, -1) + K.wire([[xa, y], [xr - 34, y]]);
    s += '<rect class="gl-fill" x="' + (xr - 34) + '" y="' + (y - 20) + '" width="68" height="40" rx="2"/>' + T(xr, y + 4, 'LM317', { anchor: 'middle', cls: 't-strong' }) +
      (narrow ? '' : T(xr - 30, y - 24, 'in', { cls: 't-faint', size: 10 }) + T(xr + 30, y - 24, 'out', { anchor: 'end', cls: 't-faint', size: 10 })) + T(xr - 6, y + 34, 'adj', { anchor: 'end', cls: 't-faint', size: 10 });
    // OUT along the top to the filament; R1 down to the adjust node, R2 on down to the return
    s += K.wire([[xr + 34, y], [xv - 8, y], [xv - 8, y - 10]]) + K.dot(xs, y);
    s += K.wire([[xs, y], [xs, m1 - 14]]) + G.resistor(xs, m1) + K.wire([[xs, m1 + 14], [xs, yN]]);
    s += K.wire([[xr, y + 20], [xr, yN], [xs, yN]]) + K.dot(xs, yN);
    s += K.wire([[xs, yN], [xs, m2 - 14]]) + G.resistor(xs, m2) + K.wire([[xs, m2 + 14], [xs, yB]]);
    s += T(xs - 10, m1 + 4, 'R1', { anchor: 'end' }) + T(xs - 10, m2 + 4, 'R2', { anchor: 'end' });
    if (cap) s += K.wire([[xs, yN], [xc, yN], [xc, m2 - 3]]) + G.capacitor(xc, m2) + K.wire([[xc, m2 + 3], [xc, yB]]) + K.dot(xc, yB) + T(xc + 10, m2 + 4, narrow ? 'C' : 'Cadj');
    // the filament's other leg and the return along the bottom
    s += ctx(G.triode(xv, y - 38, { dh: true })) + K.wire([[xv + 8, y - 10], [xv + 8, yB], [xs, yB]]) + G.ground(xs, yB);
    s += T(xv + (narrow ? 26 : 34), y - 34, narrow ? K.sig(p.filament_v, 2) + ' V' : 'filament ' + K.sig(p.filament_v, 3) + ' V, ' + K.sig(p.a, 3) + ' A', { cls: 't-faint' });
    if (!narrow) s += T(xs + 12, m1 + 4, K.sig(vout, 3) + ' V = ' + c.m.model.vref_v + ' V × (1 + R2 / R1)', { cls: 't-faint' });
    s += K.flow([[xa, y], [xr - 34, y]], 'dc', 14 + p.a * 20) + K.flow([[xr + 34, y], [xv - 8, y]], 'dc', 14 + p.a * 20);
    return { h: yB + 30, svg: s + probe(xa + 12, y, 'raw', null, -10) + probe(xv - 8, y, 'filament', 'end', 18) };
  };
  /* E27: a bridge, a capacitor, a resistor and a capacitor, and the filament across the last one; a hum pot across that, its
     wiper to the cathode circuit. The return runs along the bottom. */
  DRAW['crc-filament'] = function (c) {
    var Ms = root.Modules, W = c.W, narrow = W < 620, p = c.p, F = Ms.filamentOf(c.m, p), y = 84, yR = y + 84, s = '', pot = p.pot !== 'none', big = p.c_uF >= 1000 ? String(Math.round(p.c_uF)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009') + ' µF' : K.farads(p.c_uF * 1e-6, 3);
    var xw = narrow ? 30 : 78, xb = xw + (narrow ? 44 : 90), x1 = xb + (narrow ? 34 : 90), xr = x1 + (narrow ? 38 : 80), x2 = xr + (narrow ? 38 : 80), xp = x2 + (narrow ? 48 : 110), xv = Math.min(W - (narrow ? 30 : 120), xp + (narrow ? 62 : 130));
    s += winding(xw, y, yR, K.sig(F.raw.v_rated, 2) + ' V', narrow);
    s += K.wire([[xw + 10, y], [xb - 18, y]]) + K.wire([[xw + 10, yR], [xb - 18, yR]]) + bridgeBox(xb, y, yR, 'fbr', '');
    K.light('fbr', Array.prototype.slice.call(F.raw.sim.rect.wave));
    s += K.wire([[xb + 18, y], [xr - 14, y]]) + G.resistor(xr, y, true) + K.wire([[xr + 14, y], [xv - 8, y], [xv - 8, y - 10]]) + T(xr, y - 14, R(p.r_ohm), { anchor: 'middle' });
    [x1, x2].forEach(function (x, k) { s += K.dot(x, y) + K.wire([[x, y], [x, y + 39]]) + G.capacitor(x, y + 42) + K.wire([[x, y + 45], [x, yR]]) + K.dot(x, yR); });
    s += narrow ? T(x1 + 12, y + 64, '2 × ' + big) : T(x1 + 12, y + 47, big) + T(x2 + 12, y + 47, big);
    s += K.wire([[xb + 18, yR], [xv + 8, yR], [xv + 8, y - 10]]) + ctx(G.triode(xv, y - 38, { dh: true }));
    if (pot) s += K.dot(xp, y) + K.dot(xp, yR) + K.wire([[xp, y], [xp, y + 28]]) + G.resistor(xp, y + 42) + K.wire([[xp, y + 56], [xp, yR]]) + K.wire([[xp + 7, y + 42], [xp + 26, y + 42], [xp + 26, yR + 26]]) + T(xp + 32, yR + 30, narrow ? 'cathode' : 'to the cathode circuit', { cls: 't-brass' });
    s += T(xv + (narrow ? 0 : 34), y - (narrow ? 74 : 34), narrow ? K.sig(p.filament_v, 2) + ' V' : 'filament ' + K.sig(p.filament_v, 3) + ' V, ' + K.sig(p.a, 3) + ' A', { cls: 't-faint', anchor: narrow ? 'middle' : null });
    s += K.flow([[xb + 18, y], [xr - 14, y]], 'dc', 14 + p.a * 20) + K.flow([[xr + 14, y], [xv - 8, y]], 'dc', 14 + p.a * 20);
    return { h: yR + (pot ? 46 : 24), svg: s + probe(x1, y, 'first', narrow ? 'end' : null, -10) + probe(x2, y, 'filament', null, -10) };
  };
  // a bridge, one big capacitor and a low-dropout regulator, the heater across its output; the return along the bottom
  DRAW['dc-heater-regulated'] = function (c) {
    var Ms = root.Modules, W = c.W, narrow = W < 620, p = c.p, H = Ms.heaterOf(c.m, p), y = 70, yR = y + 70, s = '';
    var xw = narrow ? 34 : 78, xb = xw + (narrow ? 52 : 90), xc = xb + (narrow ? 42 : 110), xg = xc + (narrow ? 92 : 150), xh = Math.min(W - (narrow ? 30 : 170), xg + (narrow ? 96 : 170));
    var cuf = p.c_uF >= 1000 ? String(Math.round(p.c_uF)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009') + ' µF' : K.farads(p.c_uF * 1e-6, 3);
    s += winding(xw, y, yR, K.sig(p.v_ac_rms, 3) + ' V', narrow);
    s += K.wire([[xw + 10, y], [xb - 18, y]]) + K.wire([[xw + 10, yR], [xb - 18, yR]]) + bridgeBox(xb, y, yR, 'hbr', '');
    K.light('hbr', Array.prototype.slice.call(H.sim.rect.wave));
    s += K.wire([[xb + 18, y], [xg - 30, y]]) + K.dot(xc, y) + K.wire([[xc, y], [xc, y + 32]]) + G.capacitor(xc, y + 35) + K.wire([[xc, y + 38], [xc, yR]]);
    s += K.wire([[xb + 18, yR], [xh, yR]]) + K.dot(xc, yR) + K.dot(xg, yR);
    s += T(xc + 12, y + 40, cuf);
    s += '<rect class="gl-fill" x="' + (xg - 30) + '" y="' + (y - 18) + '" width="60" height="36" rx="2"/>' + T(xg, y + 4, 'LDO', { anchor: 'middle', cls: 't-strong' }) + K.wire([[xg, y + 18], [xg, yR]]);
    s += K.wire([[xg + 30, y], [xh, y], [xh, y + 21]]) + ctx(G.resistor(xh, y + 35) + (narrow ? T(xh - 12, y + 39, 'heater', { anchor: 'end' }) : T(xh + 12, y + 39, 'heater ' + K.sig(p.v_out, 3) + ' V, ' + K.sig(p.a, 3) + ' A'))) + K.wire([[xh, y + 49], [xh, yR]]);
    s += K.wire([[xc, yR], [xc, yR + 10]]) + G.ground(xc, yR + 10);
    s += K.flow([[xb + 18, y], [xg - 30, y]], 'dc', 14 + p.a * 20) + K.flow([[xg + 30, y], [xh, y], [xh, yR]], 'dc', 14 + p.a * 20);
    var pdy = narrow ? -26 : -10;
    return { h: yR + 44, svg: s + probe(xc + (narrow ? 22 : 40), y, 'capacitor', null, pdy) + probe(xh, y, 'heater', 'end', pdy) };
  };

  Views.moduleOpen = function (el, ctx0) {
    var c0 = ctx0;
    function draw(W) {
      var m = c0.m, d = DRAW[m.inside && m.inside.drawer], narrow = W < 620;
      if (!d) return { h: 40, svg: T(16, 24, 'No drawing for this module yet.', { cls: 't-faint' }) };
      var body = d({ W: W, cx: Math.round(W * (narrow ? 0.55 : 0.42)), m: m, p: c0.p, u: c0.u });
      // scopes: one per node, side by side on a wide figure, stacked on a phone
      var nodes = c0.waves.nodes, n = nodes.length, per = narrow ? 1 : n, sw = (W - 32 - 24 * (per - 1)) / per, top = body.h + 16, s = body.svg;
      nodes.forEach(function (nd, i) {
        var col = i % per, row = Math.floor(i / per), x = 16 + col * (sw + 24), y = top + row * 92, amp = 0;
        nd.a.forEach(function (v) { amp = Math.max(amp, Math.abs(v)); });
        var dc = nd.dc ? fmt(nd.dc, nd.unit) + ' ' + (nd.dcWord || (nd.unit === 'A' ? 'standing' : 'DC')) : '';
        var title = nd.label + (dc ? ', ' + dc : ''), sv = amp < 1e-9 ? 'steady' : '±' + fmt(amp, nd.unit), fits = (title.length + sv.length) * 6.7 + 16 <= sw;
        s += T(x, y + 12, title, { cls: 't-strong' }) + T(x + sw, fits ? y + 12 : y + 84, sv, { anchor: 'end', cls: nd.tone === 'dc' ? 't-dc' : 't-brass' });
        s += K.scope(x, y + 22, sw, 46, amp < 1e-9 ? nd.a.map(function () { return 0; }) : nd.a, { id: 'msc' + i, color: nd.tone === 'dc' ? C.dc : C.brass });
      });
      var rows = Math.ceil(n / per);
      return { h: top + rows * 92, svg: s, label: m.name + ', open: the circuit inside, with ' + nodes.map(function (x) { return x.label; }).join(', ') + ' over one cycle' };
    }
    var fig = K.fit(el, draw);
    return { update: function (c) { c0 = c; fig.redraw(); } };
  };
})(typeof self !== 'undefined' ? self : this);
