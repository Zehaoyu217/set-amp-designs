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
    if (p.kind === 'grid') return m.kind === 'bias' ? 'top' : 'right';
    if (p.kind === 'signal-in' || p.kind === 'ac-in') return 'left';
    return 'right';
  }
  function portTone(p) { return /^dc-|^ac-|filament/.test(p.kind) ? 't-dc' : /^signal|grid|plate|cathode/.test(p.kind) ? 't-brass' : 't-faint'; }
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
      function lab(p) { return p.label + (narrow || p.label === p.kind || p.label.indexOf(p.kind) >= 0 ? '' : ' · ' + p.kind); }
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
    var x = c.cx, yv = 62, yk = 116, yr = 152, yg = 192, s = valve(x, yv), withC = c.m.model.cathode === 'bypassed';
    s += K.wire([[x, yv + 28], [x, yr - 14]]) + G.resistor(x, yr) + K.wire([[x, yr + 14], [x, yg]]) + G.ground(x, yg);
    s += T(x - 12, yr + 4, R(c.p.r_ohm), { anchor: 'end' });
    if (withC) {
      s += K.wire([[x, yk], [x + 52, yk], [x + 52, yr - 3]]) + G.capacitor(x + 52, yr) + K.wire([[x + 52, yr + 3], [x + 52, yg]]) + G.ground(x + 52, yg) + K.dot(x, yk);
      s += T(x + 66, yr + 4, K.sig(c.p.c_uF, 3) + ' µF');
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
    s += K.wire([[x, y + 6], [x, y + 24]]) + G.ground(x, y + 24) + T(x + 16, yk + 26, n + ' × ' + K.sig(c.m.model.vf_v, 3) + ' V', {});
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
      return { h: 246, svg: s + probe(xt - 10, 168, 'plate', 'end') + probe(xe - 40, y0, 'secondary') };
    }
    var xl = Math.min(xe, xt + 110), ohm = (c.u && c.u.loadOhms) || 8;
    s += K.wire([[xt + 10, y0], [xl, y0], [xl, (y0 + y1) / 2 - 14]]) + G.resistor(xl, (y0 + y1) / 2) + K.wire([[xl, (y0 + y1) / 2 + 14], [xl, y1], [xt + 10, y1]]) + K.wire([[xt + 10, y1], [xt + 10, y1 + 10]]) + G.ground(xt + 10, y1 + 10);
    s += T(xl + 12, (y0 + y1) / 2 + 4, 'load ' + R(ohm), { cls: 't-strong' });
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
  DRAW['input-volume'] = function (c) {
    var W = c.W, xp = Math.round(W * 0.4), y = 70, s = '';
    s += G.jack(30, y) + T(30, y - 16, 'in', { anchor: 'middle' }) + K.wire([[37, y], [xp, y], [xp, 96]]) + G.pot(xp, 110) + K.wire([[xp, 124], [xp, 150]]) + G.ground(xp, 150);
    s += K.wire([[xp + 20, 110], [W - 48, 110]]) + G.jack(W - 41, 110) + T(W - 41, 94, 'first grid', { anchor: 'end' }) + T(xp - 12, 114, R(c.p.r_ohm), { anchor: 'end' });
    s += K.flow([[37, y], [xp, y], [xp, 96]], 'sig', 40) + K.flow([[xp + 20, 110], [W - 48, 110]], 'sig', 40);
    return { h: 172, svg: s + probe(80, y, 'input', null, -10) + probe(xp + 60, 110, 'wiper', null, -10) };
  };
  DRAW['input-grid-leak'] = function (c) {
    var W = c.W, y = 80, xg = Math.round(W * 0.5), s = '';
    s += G.jack(30, y) + T(30, y - 16, 'in', { anchor: 'middle' }) + K.wire([[37, y], [W - 48, y]]) + G.jack(W - 41, y) + T(W - 41, y - 16, 'first grid', { anchor: 'end' }) + K.dot(xg, y);
    s += K.wire([[xg, y], [xg, y + 26]]) + G.resistor(xg, y + 40) + K.wire([[xg, y + 54], [xg, y + 70]]) + G.ground(xg, y + 70) + T(xg + 12, y + 44, R(c.p.r_ohm));
    s += K.flow([[37, y], [W - 48, y]], 'sig', 40);
    return { h: 172, svg: s + probe(80, y, 'input', null, -10) + probe(W - 90, y, 'grid', null, -10) };
  };
  DRAW['rc-decouple'] = function (c) {
    // the row is laid out between the two flags, measured, so neither runs off the figure on a phone
    var W = c.W, y = 76, hv = c.p.v_in > HV ? 'hv' : '', s = '';
    var lt = 'rail ' + K.sig(c.p.v_in, 3) + ' V', rt = W < 620 ? 'stage' : 'to the stage';
    var xa = 16 + G.flagW(lt), xb = W - 16 - G.flagW(rt), sp = xb - xa;
    var xp = xa + 0.12 * sp, xr = xa + 0.36 * sp, xo = xa + 0.62 * sp, xq = xa + 0.8 * sp;
    s += G.flag(xa, y, lt, -1) + K.wire([[xa, y], [xr - 14, y]], hv) + G.resistor(xr, y, true) + K.wire([[xr + 14, y], [xb, y]], hv) + G.flag(xb, y, rt, 1);
    s += K.dot(xo, y, hv) + K.wire([[xo, y], [xo, y + 37]], hv) + G.capacitor(xo, y + 40) + K.wire([[xo, y + 43], [xo, y + 70]]) + G.ground(xo, y + 70);
    // the resistor's value under the wire, the probes' names over it: they never meet
    s += T(xr, y + 24, R(c.p.r_ohm), { anchor: 'middle' }) + T(xo + 14, y + 44, K.sig(c.p.c_uF, 3) + ' µF');
    s += K.flow([[xa, y], [xb, y]], 'dc', 14 + (c.p.mA || 1) * 1.5);
    return { h: 172, svg: s + probe(xp, y, 'rail', null, -10) + probe(xq, y, 'out', null, -10) };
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
        var dc = nd.dc ? fmt(nd.dc, nd.unit) + (nd.unit === 'A' ? ' standing' : ' DC') : '';
        s += T(x, y + 12, nd.label + (dc ? ' · ' + dc : ''), { cls: 't-strong' }) + T(x + sw, y + 12, amp < 1e-9 ? 'steady' : '±' + fmt(amp, nd.unit), { anchor: 'end', cls: nd.tone === 'dc' ? 't-dc' : 't-brass' });
        s += K.scope(x, y + 22, sw, 46, amp < 1e-9 ? nd.a.map(function () { return 0; }) : nd.a, { id: 'msc' + i, color: nd.tone === 'dc' ? C.dc : C.brass });
      });
      var rows = Math.ceil(n / per);
      return { h: top + rows * 92, svg: s, label: m.name + ', open: the circuit inside, with ' + nodes.map(function (x) { return x.label; }).join(', ') + ' over one cycle' };
    }
    var fig = K.fit(el, draw);
    return { update: function (c) { c0 = c; fig.redraw(); } };
  };
})(typeof self !== 'undefined' ? self : this);
