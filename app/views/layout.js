/* SET amp designs: the layout plan view (SPEC 4.10, prototype D). Views.layout(el, opts). Code licence: MIT.
   Draws a plan from Layout.fromModel or Layout.blockPlan: to scale, front at the bottom, the boxes side by side at one
   scale on a wide screen and stacked on a phone (each then at its own scale), each with its size and a 50 mm bar.
   One overlay at a time, so the accent colour has one meaning at a time:
   - signal: a brass line with numbered stops in the order the signal meets the parts, with the page clock's flow marks;
   - hv: parts that can carry more than 60 V, or mains, tinted red and labelled with the most they can see;
   - heat: a circle per part whose area follows its watts;
   - tight: green marks with the gap in mm.
   opts: { plan, level: 'inside' | 'top', ov: 'signal' | 'hv' | 'heat' | 'tight', onPick(id) }.
   Returns { set(k, v), update(plan), highlight(ids), ms() }: ms is the last redraw's time (budget: 10 ms). */
(function (root) {
  'use strict';
  var V = root.Views = root.Views || {}, K = root.Kit, G = K.G, T = K.T, C = K.C, esc = K.esc, Lay = root.Layout;
  function now() { return root.performance ? root.performance.now() : Date.now(); }
  function volts(v) { return (v < 0 ? '−' : '') + K.sig(Math.abs(v), 3) + ' V'; }
  var HEAT_MM = 3;                           // a heat circle's radius is 3 mm × √W, so its area follows the watts
  function clash(a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }
  function widest(lines) { return 6.7 * Math.max.apply(null, lines.map(function (x) { return x.length; })); }
  // a name too long for one line, broken at the space nearest its middle
  function twoLines(lab) {
    var at = -1;
    lab.replace(/ /g, function (m, i) { if (at < 0 || Math.abs(i - lab.length / 2) < Math.abs(at - lab.length / 2)) at = i; return m; });
    return at > 0 ? [lab.slice(0, at), lab.slice(at + 1)] : null;
  }

  V.layout = function (el, o) {
    var plan = o.plan, st = { level: o.level || 'inside', ov: o.ov || 'signal', sel: null, hl: {} }, byId = {}, ms = 0, fig;
    function index() { byId = {}; plan.parts.forEach(function (p) { byId[p.id] = p; }); }
    index();
    function as(p) { return st.level === 'top' ? p.level.top : p.level.inside; }
    // how far parts stick out behind a unit (plugs at the rear), in any level, so the figure keeps its height
    function rearOut(u) { var m = 0; plan.parts.forEach(function (p) { if (p.unit === u.id && (p.level.inside || p.level.top)) m = Math.max(m, p.f.y1 - (u.y0 + u.d)); }); return m; }

    function draw(W) {
      var t0 = now(), wide = W >= 760, padL = 40, padR = 16, s = '', us = [], H, U = plan.units;
      var cap = plan.kind === 'blocks' ? (wide ? 1.6 : 2.2) : Infinity, cable = wide && plan.link.length && U.length > 1;
      if (wide) {
        var gap = U.length > 1 ? 70 : 0, sumW = U.reduce(function (a, u) { return a + u.w; }, 0) + gap * (U.length - 1);
        var k = Math.min(cap, (W - padL - padR) / sumW), out = Math.max.apply(null, U.map(rearOut));
        var top = out * k + (cable ? 40 : 30), dmax = Math.max.apply(null, U.map(function (u) { return u.d; })), x = padL;
        U.forEach(function (u) { us.push({ u: u, k: k, ox: x, oy: top + (dmax - u.d) * k }); x += (u.w + gap) * k; });
        H = top + dmax * k + 40;
      } else {
        var y = 0;
        U.forEach(function (u) {
          var k = Math.min(cap, (W - padL - padR) / u.w);
          y += rearOut(u) * k + 30;
          us.push({ u: u, k: k, ox: padL, oy: y }); y += u.d * k + 48;
        });
        H = y - 8;
      }
      var at = {};
      us.forEach(function (q) {
        var u = q.u;
        q.X = function (x) { return q.ox + (x - u.x0) * q.k; };
        q.Y = function (y) { return q.oy + (u.y0 + u.d - y) * q.k; };
        at[u.id] = q;
      });

      us.forEach(function (q) {
        var u = q.u, X = q.X, Y = q.Y, x0 = X(u.x0), x1 = X(u.x0 + u.w), yt = Y(u.y0 + u.d), yb = Y(u.y0);
        s += '<rect class="unit" x="' + K.r1(x0) + '" y="' + K.r1(yt) + '" width="' + K.r1(x1 - x0) + '" height="' + K.r1(yb - yt) + '" rx="3"/>';
        if (u.outline) s += '<rect class="dim" stroke-dasharray="4 4" x="' + K.r1(X(u.outline.x0)) + '" y="' + K.r1(Y(u.outline.y1)) + '" width="' + K.r1((u.outline.x1 - u.outline.x0) * q.k) + '" height="' + K.r1((u.outline.y1 - u.outline.y0) * q.k) + '"/>';
        // its size: the width above, the depth at the left, and a 50 mm bar under the front
        s += '<path class="dim" d="M' + K.r1(x0) + ' ' + K.r1(yt - 14) + 'v8M' + K.r1(x0) + ' ' + K.r1(yt - 10) + 'H' + K.r1(x1) + 'M' + K.r1(x1) + ' ' + K.r1(yt - 14) + 'v8"/>';
        s += T(x0 + 6, yt - 16, u.name, { cls: 't-strong' }) + T(x1 - 6, yt - 16, (plan.kind === 'blocks' ? 'about ' : '') + Math.round(u.w) + ' mm', { anchor: 'end' });
        s += '<path class="dim" d="M' + K.r1(x0 - 14) + ' ' + K.r1(yt) + 'h8M' + K.r1(x0 - 10) + ' ' + K.r1(yt) + 'V' + K.r1(yb) + 'M' + K.r1(x0 - 14) + ' ' + K.r1(yb) + 'h8"/>';
        s += '<text transform="translate(' + K.r1(x0 - 16) + ' ' + K.r1((yt + yb) / 2) + ') rotate(-90)" text-anchor="middle">' + Math.round(u.d) + ' mm</text>';
        s += '<path class="dim" d="M' + K.r1(x0) + ' ' + K.r1(yb + 18) + 'h' + K.r1(50 * q.k) + 'M' + K.r1(x0) + ' ' + K.r1(yb + 14) + 'v8M' + K.r1(x0 + 50 * q.k) + ' ' + K.r1(yb + 14) + 'v8"/>' +
          T(x0 + 50 * q.k + 8, yb + 22, '50 mm · front', { cls: 't-faint' });
      });

      var hvOn = st.ov === 'hv' && st.level === 'inside', heatOn = st.ov === 'heat';
      // where heat is made (mm), so a part drawn over a heat circle (a bulb above its socket) gives its label up to it
      var hot = heatOn ? plan.parts.filter(function (p) { return p.heat_w >= 0.1; }).map(function (p) { var c = Lay.centre(p.f); return { unit: p.unit, x: c[0], y: c[1] }; }) : [];
      var list = plan.parts.filter(function (p) { return as(p) && at[p.unit]; });
      // the larger first, so where two overlap the pointer finds the smaller and every part keeps ground of its own;
      // the dashed parts above or under the level take the pointer inside their outline too, and their outlines are
      // drawn again over everything, as hidden lines are in a drawing (ghosts: no pointer, the part's state)
      list.sort(function (a, b) { return (b.f.x1 - b.f.x0) * (b.f.y1 - b.f.y0) - (a.f.x1 - a.f.x0) * (a.f.y1 - a.f.y0); });
      var ghosts = '';
      // the signal's numbered stops: a label one of them would cover moves below or above it in its part, or gives way
      var stops = st.ov === 'signal' ? plan.signal.stops.filter(function (sp) { return at[sp.unit]; }).map(function (sp) { var x = at[sp.unit].X(sp.x), y = at[sp.unit].Y(sp.y); return [x - 10, y - 10, x + 10, y + 10]; }) : [];
      var place = function (cx, y0, lines, top, bottom) {
        var tw = widest(lines), n = lines.length, box = function (y) { return [cx - tw / 2, y - 10, cx + tw / 2, y + (n - 1) * 12 + 3]; };
        var tries = [y0];
        stops.forEach(function (b) { if (clash(box(y0), b)) tries.push(b[3] + 11, b[1] - 3 - (n - 1) * 12); });
        return tries.filter(function (y) { return y - 10 >= top && y + (n - 1) * 12 + 3 <= bottom && !stops.some(function (b) { return clash(box(y), b); }); })[0];
      };
      list.forEach(function (p) {
        var q = at[p.unit], f = p.f, c = as(p), X = q.X, Y = q.Y;
        var cls = 'part' + (c === 'above' || c === 'under' ? ' hid' : c === 'top' || c === 'out' ? ' ext' : '') + (hvOn && p.hv ? ' hv' : '') + (hvOn && p.over ? ' over' : '') +
          (p.material === 'brass' ? ' brassy' : '') + (st.sel === p.id ? ' sel' : '') + (st.hl[p.id] ? ' hl' : '');
        var cx = X((f.x0 + f.x1) / 2), cy = Y((f.y0 + f.y1) / 2), w = (f.x1 - f.x0) * q.k, h = (f.y1 - f.y0) * q.k, g = '';
        var fp = f.r != null ? '<circle class="fp" cx="' + K.r1(X(f.cx)) + '" cy="' + K.r1(Y(f.cy)) + '" r="' + K.r1(f.r * q.k) + '"/>'
          : '<rect class="fp" x="' + K.r1(X(f.x0)) + '" y="' + K.r1(Y(f.y1)) + '" width="' + K.r1(w) + '" height="' + K.r1(h) + '" rx="1.5"/>';
        g += fp;
        if (c === 'above' || c === 'under') ghosts += '<g class="ghost' + cls.slice(4) + '" data-id="' + esc(p.id) + '" pointer-events="none" aria-hidden="true">' + fp + '</g>';
        var lab = p.label, heated = heatOn && (p.heat_w > 0 || hot.some(function (hc) { return hc.unit === p.unit && hc.x >= f.x0 && hc.x <= f.x1 && hc.y >= f.y0 && hc.y <= f.y1; }));
        if (c === 'under' && !heated) {
          // seen through the vent slots: its name, and where it is, when they fit
          [lab, 'under the slots'].filter(Boolean).forEach(function (ln, i, arr) { if (w > 6.7 * ln.length + 6 && (i === 0 || w > 6.7 * arr[0].length + 6)) g += T(cx, cy - 2 + i * 12, ln, { anchor: 'middle', cls: i ? 't-faint' : '' }); });
        } else if (c !== 'above' && c !== 'under' && !heated) {
          // the same glyphs as the schematic, small, so a part reads the same in both drawings
          if (p.glyph === 'board' && w > 14) g += '<path class="gl" stroke-width="1" d="M' + K.r1(X(f.x0) + 3) + ' ' + K.r1(Y(f.y1) + 4) + 'H' + K.r1(X(f.x1) - 3) + '"/>';
          if (p.glyph === 'xfmr' && h > 56) g += G.transformer(cx, cy - 30, cy - 6);
          if (p.glyph === 'cap' && h > 44) g += G.capacitor(cx, cy - 14);
          if (p.glyph === 'choke' && w > 60) g += G.choke(cx - 18, cx + 18, cy - 12);
          var yl = cy - 9, lines = lab ? lab.split('\n') : [], glyphed = p.glyph && p.glyph !== 'board';
          var fits = lab && w > widest(lines) + 6;
          if (lab && !fits && f.r == null && lines.length === 1) {
            var two = twoLines(lab);
            if (two && w > widest(two) + 6 && h > (glyphed ? 52 : 30)) { lines = two; fits = true; }
          }
          var y0 = null;
          if (lab && f.r != null && w > 30 && fits) {
            y0 = place(cx, cy + f.r * q.k * 0.5 + 6, lines, cy - f.r * q.k, cy + f.r * q.k);
            if (y0 != null) g += T(cx, y0, lab, { anchor: 'middle', cls: 't-strong' });
          } else if (lab && f.r == null && h > 20 && fits) {
            y0 = place(cx, cy + (glyphed ? 10 : 4 - (lines.length - 1) * 6), lines, Y(f.y1), Y(f.y0));
            if (y0 != null) lines.forEach(function (ln, i) { yl = y0 + i * 12; g += T(cx, yl, ln, { anchor: 'middle', cls: 't-strong' }); });
          }
          fits = fits && y0 != null;
          if (hvOn && p.hv && w > 40 && (f.r != null || h > 44)) {
            // the most it can see; a mains part with only low voltage on its other side says mains
            var hv = p.net && Math.abs(p.net.hi) > Lay.HV ? volts(p.net.hi) : p.mains ? 'mains' : p.net ? volts(p.net.hi) : 'high voltage';
            var y1 = f.r != null ? cy - 2 : (lab && fits ? yl + 13 : cy + 4);
            if (hv !== lab) g += T(cx, y1, hv, { anchor: 'middle', cls: 't-hot' });
            var rt = p.over ? 'rated ' + p.over.v : '';
            if (rt && h > 58 && w > 6.7 * rt.length + 4) g += T(cx, y1 + 13, rt, { anchor: 'middle', cls: 't-hot' });
          }
        }
        s += '<g class="' + cls + '" tabindex="0" role="button" data-id="' + esc(p.id) + '" aria-label="' + esc(p.name) + '">' + g + '</g>';
      });
      s += ghosts;

      if (heatOn) {
        // a part's circle and figure when it makes at least 0.1 W; less is in its read-out and the totals, not drawn
        var items = plan.parts.filter(function (p) { return p.heat_w >= 0.1 && at[p.unit]; }).map(function (p) {
          var q = at[p.unit], c = Lay.centre(p.f), x = q.X(c[0]), y = q.Y(c[1]);
          return { id: p.id, x: x, y: y, r: HEAT_MM * Math.sqrt(p.heat_w) * q.k, w: p.heat_w, t1: K.sig(p.heat_w, 2) + ' W', t2: (p.label || p.name).split('\n')[0] };
        });
        items.forEach(function (it) {
          s += '<circle cx="' + K.r1(it.x) + '" cy="' + K.r1(it.y) + '" r="' + K.r1(it.r) + '" fill="rgba(224,122,95,.22)" stroke="' + C.hot + '" stroke-width="1" pointer-events="none"/>';
        });
        // each label below its circle, or above, right or left of it: the first place clear of every circle and label so far
        var taken = items.map(function (it) { return { id: it.id, b: [it.x - it.r, it.y - it.r, it.x + it.r, it.y + it.r] }; });
        items.slice().sort(function (a, b) { return b.w - a.w; }).forEach(function (it) {
          var tw = 6.7 * Math.max(it.t1.length, it.t2.length), x = it.x, y = it.y, r = it.r;
          var spots = [{ x: x, y: y + r + 14, a: 'middle', b: [x - tw / 2, y + r + 3, x + tw / 2, y + r + 31] },
                       { x: x, y: y - r - 19, a: 'middle', b: [x - tw / 2, y - r - 31, x + tw / 2, y - r - 3] },
                       { x: x + r + 6, y: y - 2, a: 'start', b: [x + r + 4, y - 13, x + r + 6 + tw, y + 15] },
                       { x: x - r - 6, y: y - 2, a: 'end', b: [x - r - 6 - tw, y - 13, x - r - 4, y + 15] }];
          var sp = spots.filter(function (c) { return c.b[0] >= 0 && c.b[2] <= W && c.b[1] >= 0 && c.b[3] <= H && !taken.some(function (t) { return t.id !== it.id && clash(t.b, c.b); }); })[0] || spots[0];
          taken.push({ id: null, b: sp.b });
          s += '<g pointer-events="none">' + T(sp.x, sp.y, it.t1, { anchor: sp.a, cls: 't-hot' }) + T(sp.x, sp.y + 13, it.t2, { anchor: sp.a, cls: 't-strong' }) + '</g>';
        });
      }
      if (st.ov === 'tight' && st.level === 'inside') {
        plan.tight.forEach(function (t) {
          var q = at[t.unit]; if (!q) return;
          s += '<rect x="' + K.r1(q.X(t.x) - 3.5) + '" y="' + K.r1(q.Y(t.y) - 3.5) + '" width="7" height="7" fill="' + C.ok + '" pointer-events="none"/>' +
            '<text x="' + K.r1(q.X(t.x) + 7) + '" y="' + K.r1(q.Y(t.y) + 4) + '" style="fill:' + C.ok + '">' + K.sig(t.gap_mm, 2) + '</text>';
        });
      }
      if (st.ov === 'signal' && plan.signal.stops.length) {
        var qs = at[plan.signal.stops[0].unit];
        if (qs) {
          var pts = plan.signal.points.map(function (pt) { return [qs.X(pt[0]), qs.Y(pt[1])]; });
          s += '<polyline points="' + K.pts(pts) + '" fill="none" stroke="' + C.brass + '" stroke-width="1.5" stroke-opacity=".55" pointer-events="none"/>' + K.flow(pts, 'sig', 46);
          plan.signal.stops.forEach(function (sp, n) {
            var x = qs.X(sp.x), y = qs.Y(sp.y);
            s += '<g pointer-events="none"><circle cx="' + K.r1(x) + '" cy="' + K.r1(y) + '" r="9" fill="' + C.brass + '"/><text x="' + K.r1(x) + '" y="' + K.r1(y + 4) + '" text-anchor="middle" style="fill:#17181b;font-weight:600">' + (n + 1) + '</text></g>';
          });
        }
      }
      // the cable between the boxes: plug to plug behind them, in straight runs as everywhere
      if (cable) plan.link.forEach(function (l) {
        var a = byId[l.from], b = byId[l.to]; if (!a || !b || !at[a.unit] || !at[b.unit]) return;
        var qa = at[a.unit], qb = at[b.unit], ca = Lay.centre(a.f), cb = Lay.centre(b.f), xa = qa.X(ca[0]), xb = qb.X(cb[0]), yy = 14;
        s += K.wire([[xa, qa.Y(a.f.y1)], [xa, yy], [xb, yy], [xb, qb.Y(b.f.y1)]]).replace('class="w"', 'class="w" stroke-dasharray="6 4"') +
          T((xa + xb) / 2, yy + 16, l.words, { anchor: 'middle', cls: 't-faint' });
      });
      ms = now() - t0;
      return { h: H, svg: s, label: (plan.kind === 'blocks' ? 'Block plan, footprints only: ' : 'Plan view, drawn to scale from the part list: ') + plan.units.map(function (u) { return u.name; }).join(' and ') };
    }

    function pick(e) {
      var g = e.target.closest && e.target.closest('.part'); if (!g) return;
      var id = g.getAttribute('data-id');
      if (e.type === 'click' || e.type === 'focusin' || st.sel !== id) {
        st.sel = id;
        Array.prototype.forEach.call(el.querySelectorAll('.part, .ghost'), function (x) { x.classList.toggle('sel', x.getAttribute('data-id') === id); });
        if (o.onPick) o.onPick(id);
      }
    }
    el.addEventListener('pointerover', pick); el.addEventListener('focusin', pick); el.addEventListener('click', pick);
    fig = K.fit(el, draw);
    return {
      set: function (k, v) { st[k] = v; fig.redraw(); },
      update: function (p) { plan = p; index(); fig.redraw(); },
      highlight: function (ids) {
        st.hl = {}; (ids || []).forEach(function (id) { st.hl[id] = true; });
        Array.prototype.forEach.call(el.querySelectorAll('.part, .ghost'), function (x) { x.classList.toggle('hl', !!st.hl[x.getAttribute('data-id')]); });
      },
      redraw: function () { fig.redraw(); return ms; },
      ms: function () { return ms; }
    };
  };

  // ------------------------------------------------------------------ words for the plan, used by the page
  V.layoutNet = function (n) {
    if (!n) return '';
    if (n.rail === 'cathode') return volts(n.use) + ' at the cathode';
    if (n.rail === 'grid') return volts(n.use) + ' at the grid';
    var w = 'on ' + n.rail + ': ', src = n.recorded ? ', as recorded' : ' (supply model)';
    if (!n.idle) return w + volts(n.use) + (n.regulated ? ', regulated' : '') + src;
    return w + volts(n.use) + ' in use' + (n.regulated ? ', regulated' : '') + '; up to ' + volts(n.hi) + (n.hiRail && n.hiRail !== n.rail ? ' from ' + n.hiRail : '') +
      (n.hiIdle ? ' with nothing drawn' : '') + src;
  };
  // the line under the plan for one part: name, size and notes, what it belongs to, its voltage and heat, whether its size is settled
  V.layoutRead = function (plan, id) {
    var p = id && plan.parts.filter(function (x) { return x.id === id; })[0];
    if (!p) return '<b class="muted">No part chosen</b><span class="note">Its size, notes, voltage and heat show here.</span>';
    var bits = [], info = p.info || {};
    Object.keys(info).forEach(function (k) { if (info[k]) bits.push(esc(k) + ': ' + esc(info[k])); });
    var of = p.slots.map(function (k) { var s = plan.slots.map[k]; return s ? s.words : k; });
    if (of.length) bits.push('part of ' + esc(of.join('; ')));
    if (p.layer === 'exterior' && p.slots.length) bits.push('outside the box: not live');
    if (p.mains) bits.push('<span class="hot">on mains</span>');
    if (p.net && p.hv) bits.push('<span class="hot">' + esc(V.layoutNet(p.net)) + '</span>');
    else if (p.net) bits.push(esc(V.layoutNet(p.net)));
    if (p.over) bits.push('<span class="hot">rated ' + esc(p.over.v) + ' V (' + esc(p.over.from) + '): below the ' + esc(volts(p.net.hi)) + ' it can see</span>');
    else if (p.rating) bits.push('rated ' + esc(p.rating.v) + ' V (' + esc(p.rating.from) + ')');
    if (p.heat_w > 0) bits.push(esc(K.sig(p.heat_w, 2)) + ' W of heat, its share of the supply roll-up');
    bits.push(p.status === 'to_confirm' ? '<span class="hot">size to confirm</span>' : p.status === 'block' ? 'footprint only, not a layout' : 'size confirmed');
    return '<b>' + esc(p.name) + '</b><span class="note">' + bits.join(' · ') + '</span>';
  };
})(typeof self !== 'undefined' ? self : this);
