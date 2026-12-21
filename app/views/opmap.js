/* SET amp designs: the operating-point map (SPEC 4.6). Views.opmap(el, o) -> { stop(), setCurrent(c), done() }.
   Sweeps a valve's plate voltage and current within its rating for one load (Bench.sweep, one plate voltage per
   slice, so the page never stalls) and maps power before clipping (or plate swing, for a driver) against
   distortion as the points arrive. A mark's size is its share of the plate rating, so colour keeps its fixed
   meanings: brass marks the points nothing beats on both counts, the white ring is the stage now, and three
   labelled marks name the most power, the least distortion and the coolest. Point at a mark for its values (and,
   through onHover, its resting point as a ghost on the curves); click it to use it. Code licence: MIT.

   o = { tube, opts (Bench.sweep options), current (Bench.candidateAt for the stage now, or null), isOut,
         onPick(candidate), onHover(candidate or null) } */
(function (root) {
  'use strict';
  var K = root.Kit, T = K.T, C = K.C, B = root.Bench, esc = K.esc;
  var Views = root.Views = root.Views || {};
  var GREY = '#6f6c66', REDRAW_MS = 120, HIT = 14;

  Views.opmap = function (el, o) {
    var t = o.tube, key = o.opts.refPower != null ? 'thdRef' : 'thdMax', stopped = false, finished = false, result = null;
    var sw = B.sweep(t, t.model, o.opts), geo = null, hot = null, marks = [], lastType = 'mouse', fig;
    var name = String(t.name || '').replace(/\s*\(.*\)\s*$/, '');
    var xf = o.isOut ? function (c) { return c.pMax; } : function (c) { return c.swing; };
    var xLabel = o.isOut ? 'power before clipping, W' : 'plate swing before clipping, V peak';
    var xText = o.isOut ? function (c) { return K.watts(c.pMax, 3) + ' before clipping'; } : function (c) { return K.sig(c.swing, 3) + ' V peak of swing'; };
    var derate = Math.round(100 * (o.opts.derate || 0.85));
    el.innerHTML = '<figure class="opmap"><div class="fig panel"></div><p class="note opval" aria-live="polite"></p><figcaption></figcaption></figure>';
    var figEl = el.querySelector('.fig'), val = el.querySelector('.opval'), cap = el.querySelector('figcaption');

    function has(c) { return c[key] != null; }
    function cands() { return sw.candidates.filter(has); }
    function rOf(c) { return 1.6 + 4.6 * Math.sqrt(Math.max(0, Math.min(1, c.paPct))); }
    function words(c) {
      return K.sig(c.va, 3) + ' V · ' + K.amps(c.ia, 3) + ' · bias ' + K.sig(c.vg, 3) + ' V: ' + xText(c) + ', THD ' + K.pct(c[key], 2) +
        (key === 'thdRef' ? ' at this stage\'s present level' : ' at full swing') + ', ' + Math.round(100 * c.paPct) + ' % of the plate rating.';
    }
    // the three named marks; a point that is two of them carries both names
    function pickMarks() {
      var all = cands(); if (!all.length) return [];
      var cur = o.current && has(o.current) ? o.current : null, floor = cur ? (o.isOut ? 0.5 : 0.7) * xf(cur) : 0;
      var keep = all.filter(function (c) { return xf(c) >= floor; }); if (!keep.length) keep = all;
      var best = function (arr, score) { return arr.reduce(function (a, c) { return score(c) < score(a) ? c : a; }); };
      var out = [];
      [[best(all, function (c) { return -xf(c); }), o.isOut ? 'most power' : 'most swing', 'power'],
       [best(keep, function (c) { return c[key]; }), 'least distortion', 'clean'],
       [best(keep, function (c) { return c.paPct; }), 'coolest', 'cool']].forEach(function (m) {
        var same = out.filter(function (x) { return x.c === m[0]; })[0];
        if (same) { same.words += ', ' + m[1]; same.ids.push(m[2]); } else out.push({ c: m[0], words: m[1], ids: [m[2]] });
      });
      return out;
    }
    function emptyWords() {
      if (!finished) return 'Mapping…';
      if (!sw.candidates.length) return 'No plate voltage and current within ' + derate + ' % of the ' + name + '\'s plate rating gives at least ' + (o.opts.minBias || 1) + ' V of bias.';
      return 'None of the ' + sw.candidates.length + ' points within the rating reaches this stage\'s present level without clipping.';
    }

    function draw(W) {
      var list = cands(), front = result ? result.front.filter(has) : [], phone = W < 620;
      var H = phone ? W : Math.max(280, Math.min(420, Math.round(W * 0.42))), m = { l: 52, r: 20, t: 28, b: 44 }, s = [];
      geo = null; marks = finished ? pickMarks() : [];
      if (!list.length) return { h: 120, svg: T(m.l, 64, emptyWords(), { cls: 't-faint' }), label: 'Operating points of the ' + name + ': ' + emptyWords() };
      var cur = o.current && has(o.current) ? o.current : null;
      var xMax = Math.max.apply(null, list.map(xf).concat(cur ? [xf(cur)] : [])) * 1.08;
      var yMax = Math.max.apply(null, list.map(function (c) { return 100 * c[key]; }).concat(cur ? [100 * cur[key]] : [])) * 1.12;
      var X = function (v) { return m.l + (W - m.l - m.r) * v / xMax; }, Y = function (v) { return H - m.b - (H - m.t - m.b) * v / yMax; };
      var sx = K.niceStep(xMax, phone ? 4 : 6), sy = K.niceStep(yMax, 5), g;
      for (g = 0; g <= xMax + 1e-9; g += sx) s.push(K.line(X(g), m.t, X(g), H - m.b, C.grid, 1) + T(X(g), H - m.b + 16, String(+g.toPrecision(4)), { anchor: 'middle' }));
      for (g = 0; g <= yMax + 1e-9; g += sy) s.push(K.line(m.l, Y(g), W - m.r, Y(g), C.grid, 1) + T(m.l - 8, Y(g) + 4, String(+g.toPrecision(3)), { anchor: 'end' }));
      s.push(T(W - m.r, H - 8, xLabel, { anchor: 'end', cls: 't-faint' }) + T(8, 16, 'THD, %', { cls: 't-faint' }));
      var fp = front.slice().sort(function (a, b) { return xf(a) - xf(b); });
      if (fp.length > 1) {   // the front as a staircase: straight runs only
        var d = 'M' + K.r1(X(xf(fp[0]))) + ' ' + K.r1(Y(100 * fp[0][key]));
        for (var i = 1; i < fp.length; i++) d += 'H' + K.r1(X(xf(fp[i]))) + 'V' + K.r1(Y(100 * fp[i][key]));
        s.push('<path d="' + d + '" fill="none" stroke="' + C.brass + '" stroke-width="1" opacity=".55"/>');
      }
      // grey outlines first, the front over them; a mark's area is its share of the plate rating
      list.forEach(function (c) { if (front.indexOf(c) < 0) s.push('<circle cx="' + K.r1(X(xf(c))) + '" cy="' + K.r1(Y(100 * c[key])) + '" r="' + K.r1(rOf(c)) + '" fill="none" stroke="' + GREY + '" stroke-width="1"/>'); });
      front.forEach(function (c) { s.push('<circle cx="' + K.r1(X(xf(c))) + '" cy="' + K.r1(Y(100 * c[key])) + '" r="' + K.r1(rOf(c)) + '" fill="' + C.brass + '"/>'); });
      // labels: each in the spot around its point that covers the fewest points, front runs, rings and labels already
      // placed, inside the plot (11 px mono: about 6.6 px a character); while the sweep runs, "now" stays under its ring
      var runs = [], taken = [];
      for (var j = 1; j < fp.length; j++) {
        var xa = X(xf(fp[j - 1])), xb = X(xf(fp[j])), ya = Y(100 * fp[j - 1][key]), yb = Y(100 * fp[j][key]);
        runs.push([xa, ya - 1, xb, ya + 1], [xb - 1, Math.min(ya, yb), xb + 1, Math.max(ya, yb)]);
      }
      var cx = cur ? X(xf(cur)) : 0, cy = cur ? Y(100 * cur[key]) : 0;
      if (cur) taken.push([cx - 9, cy - 9, cx + 9, cy + 9]);
      marks.forEach(function (k) { k.x = X(xf(k.c)); k.y = Y(100 * k.c[key]); taken.push([k.x - 11, k.y - 11, k.x + 11, k.y + 11]); });
      function box(p, n) { var w = 6.6 * n; return [p.a === 'start' ? p.x : p.a === 'end' ? p.x - w : p.x - w / 2, p.y - 10, p.a === 'start' ? p.x + w : p.a === 'end' ? p.x : p.x + w / 2, p.y + 3]; }
      function hit(a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }
      function cost(b) {
        if (b[0] < m.l + 2 || b[2] > W - m.r || b[1] < m.t - 8 || b[3] > H - m.b) return Infinity;
        var n = 0;
        list.forEach(function (c) { var px = X(xf(c)), py = Y(100 * c[key]), r = rOf(c); if (hit(b, [px - r, py - r, px + r, py + r])) n += front.indexOf(c) >= 0 ? 2 : 1; });
        runs.forEach(function (q) { if (hit(b, q)) n += 2; });
        taken.forEach(function (q) { if (hit(b, q)) n += 50; });
        return n;
      }
      function spot(x, y, r, text, first) {
        var best = null, n = text.length;
        [0, 14].forEach(function (d) {
          [[x, y + r + 14 + d, 'middle'], [x + r + 2 + d, y + r + 10, 'start'], [x + r + 4 + d, y + 4, 'start'], [x + r + 2 + d, y - r - 2, 'start'],
           [x, y - r - 5 - d, 'middle'], [x - r - 2 - d, y - r - 2, 'end'], [x - r - 4 - d, y + 4, 'end'], [x - r - 2 - d, y + r + 10, 'end']].forEach(function (q, i) {
            var p = { x: q[0], y: q[1], a: q[2] }, c = cost(box(p, n)) + (i === first ? -0.5 : 0) + d / 28;
            if (!best || c < best.c) best = { x: p.x, y: p.y, a: p.a, c: c };
          });
        });
        if (!isFinite(best.c)) best = { x: x, y: y + r + 14, a: 'middle' };
        taken.push(box(best, n));
        return best;
      }
      if (cur) {
        var nw = finished ? spot(cx, cy, 8, 'now', 0) : { x: cx, y: cy + 22, a: 'middle' };
        s.push('<circle cx="' + K.r1(cx) + '" cy="' + K.r1(cy) + '" r="8" fill="none" stroke="' + C.text + '" stroke-width="1.6"/>' + T(nw.x, nw.y, 'now', { anchor: nw.a, cls: 't-strong' }));
      }
      // the three named marks: focusable, labelled where they cover least, kept inside the plot
      marks.forEach(function (k) {
        var at = spot(k.x, k.y, 10, k.words, 1);
        s.push('<g class="opmark" data-mark="' + k.ids.join(' ') + '" tabindex="0" role="button" aria-label="' + esc(k.words + ': ' + words(k.c) + ' Press Enter to use it.') + '">' +
          '<circle class="ring" cx="' + K.r1(k.x) + '" cy="' + K.r1(k.y) + '" r="10" fill="' + C.panel + '" fill-opacity="0" stroke="' + C.brass2 + '" stroke-width="1.6"/>' +
          T(at.x, at.y, k.words, { anchor: at.a, cls: 't-brass' }) + '</g>');
      });
      s.push('<circle class="ophl" r="9" fill="none" stroke="' + C.brass2 + '" stroke-width="1.6" visibility="hidden" pointer-events="none"/>');
      geo = { X: X, Y: Y, list: list };
      return { h: H, svg: s.join(''), label: 'Operating points of the ' + name + ': ' + xLabel + ' against distortion. ' + list.length + ' points.', after: bind };
    }

    // hover, tap and click: the nearest point within reach; a first tap on a touch screen shows, the second uses
    function nearest(ev) {
      if (!geo) return null;
      var svg = figEl.querySelector('svg'), b = svg.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top, best = null, bd = HIT * HIT;
      geo.list.forEach(function (c) { var dx = geo.X(xf(c)) - x, dy = geo.Y(100 * c[key]) - y, d2 = dx * dx + dy * dy; if (d2 < bd) { bd = d2; best = c; } });
      return best;
    }
    function show(c) {
      hot = c;
      var hl = figEl.querySelector('.ophl');
      if (hl) {
        if (c && geo) { hl.setAttribute('cx', K.r1(geo.X(xf(c)))); hl.setAttribute('cy', K.r1(geo.Y(100 * c[key]))); hl.setAttribute('visibility', 'visible'); }
        else hl.setAttribute('visibility', 'hidden');
      }
      val.textContent = c ? words(c) + (lastType === 'touch' ? ' Tap again to use it.' : ' Click to use it.') : state();
      if (o.onHover) o.onHover(c);
    }
    function bind(e) {
      var svg = e.querySelector('svg'); if (!svg) return;
      svg.addEventListener('pointerdown', function (ev) { lastType = ev.pointerType || 'mouse'; });
      svg.addEventListener('pointermove', function (ev) { if (ev.pointerType === 'touch') return; var c = nearest(ev); if (c !== hot) show(c); });
      svg.addEventListener('pointerleave', function () { if (hot) show(null); });
      svg.addEventListener('click', function (ev) {
        var mk = ev.target.closest && ev.target.closest('.opmark'), c = mk ? markOf(mk) : nearest(ev);
        if (!c) return;
        if (lastType === 'touch' && hot !== c) { show(c); return; }
        o.onPick(c);
      });
      Array.prototype.forEach.call(svg.querySelectorAll('.opmark'), function (g) {
        g.addEventListener('focus', function () { show(markOf(g)); });
        g.addEventListener('blur', function () { show(null); });
        g.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); o.onPick(markOf(g)); } });
      });
    }
    function markOf(g) { var id = (g.getAttribute('data-mark') || '').split(' ')[0]; return (marks.filter(function (k) { return k.ids.indexOf(id) >= 0; })[0] || {}).c || null; }

    function state() {
      var n = cands().length;
      if (!finished) return 'Mapping: plate voltage ' + Math.min(sw.rowsDone() + 1, sw.rows) + ' of ' + sw.rows + ', ' + n + ' points so far.';
      if (!n) return emptyWords();
      var fr = result.front.filter(has).length;
      return n + ' points, ' + fr + ' that no other beats on both ' + (o.isOut ? 'power' : 'swing') + ' and distortion. Point at a mark for its values; click it to use it.';
    }

    cap.textContent = 'Each mark is a plate voltage and current within ' + derate + ' % of the ' + name + '\'s plate rating, for this stage\'s own load; its size is its share of the rating. ' +
      'Brass: the points nothing beats on both ' + (o.isOut ? 'power' : 'swing') + ' and distortion, joined as a staircase. White ring: the stage now. ' +
      (key === 'thdRef' ? 'Distortion is at this stage\'s present level.' : 'Distortion is at full swing.');
    val.textContent = state();
    fig = K.fit(figEl, draw);
    var last = Date.now();
    (function step() {
      if (stopped) return;
      var more = sw.next();          // a quarter of a plate voltage per slice
      if (more) {
        if (Date.now() - last > REDRAW_MS) { last = Date.now(); fig.redraw(); val.textContent = state(); }
        setTimeout(step, 0);
      } else {
        finished = true; result = sw.result(); fig.redraw(); val.textContent = state();
        el.setAttribute('data-state', cands().length ? 'done' : 'none');
      }
    })();
    el.setAttribute('data-state', 'sweeping');
    return {
      stop: function () { stopped = true; if (o.onHover) o.onHover(null); },
      setCurrent: function (c) { o.current = c; hot = null; if (finished) { fig.redraw(); val.textContent = state(); } },
      done: function () { return finished; }
    };
  };
})(typeof self !== 'undefined' ? self : this);
