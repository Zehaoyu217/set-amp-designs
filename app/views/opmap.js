/* SET amp designs: the operating-point map (SPEC 4.6). Views.opmap(el, o) -> { stop() }.
   Sweeps a valve's plate voltage and current within its rating for one load (Bench.sweep, one plate voltage
   per slice, so the page never stalls), and maps headroom against distortion as the points arrive. Colour has
   its fixed meaning: blue is cool, brass warm, red above 80 % of the plate rating. Code licence: MIT.

   o = { tube, opts (Bench.sweep options), current (Bench.candidateAt for the stage now, or null), isOut,
         onPick(candidate) } */
(function (root) {
  'use strict';
  var K = root.Kit, T = K.T, C = K.C, B = root.Bench, esc = K.esc;
  var Views = root.Views = root.Views || {};

  Views.opmap = function (el, o) {
    var t = o.tube, key = o.opts.refPower != null ? 'thdRef' : 'thdMax', stopped = false, result = null, fig;
    var sw = B.sweep(t, t.model, o.opts);
    var xf = o.isOut ? function (c) { return c.pMax; } : function (c) { return c.swing; };
    var xLabel = o.isOut ? 'power before clipping, W' : 'plate swing before clipping, V peak';
    var xText = o.isOut ? function (c) { return c.pMax < 1 ? K.sig(c.pMax * 1000, 3) + ' mW' : K.sig(c.pMax, 3) + ' W'; } : function (c) { return K.sig(c.swing, 3) + ' V peak'; };
    el.innerHTML = '<div class="g12"><figure class="c8"><div class="fig panel"></div><figcaption></figcaption></figure><div class="c4 swap"></div></div>';
    var figEl = el.querySelector('.fig'), cap = el.querySelector('figcaption'), side = el.querySelector('.swap');

    function cands() { return sw.candidates.filter(function (c) { return c[key] != null; }); }
    function colour(c) { return c.paPct > 0.8 ? C.hot : c.paPct > 0.6 ? C.brass : C.dc; }

    function draw(W) {
      var list = cands(), front = result ? result.front.filter(function (c) { return c[key] != null; }) : [];
      var H = Math.max(240, Math.min(360, Math.round(W * 0.62))), m = { l: 52, r: 16, t: 16, b: 44 }, s = [];
      if (!list.length) return { h: H, svg: T(m.l, H / 2, sw.done() < sw.total ? 'Working…' : 'No operating point within the rating reaches this level.', { cls: 't-faint' }) };
      var xMax = Math.max.apply(null, list.map(xf).concat(o.current ? [xf(o.current)] : [])) * 1.08;
      var yMax = Math.max.apply(null, list.map(function (c) { return 100 * c[key]; }).concat(o.current && o.current[key] != null ? [100 * o.current[key]] : [])) * 1.1;
      var X = function (v) { return m.l + (W - m.l - m.r) * v / xMax; }, Y = function (v) { return H - m.b - (H - m.t - m.b) * v / yMax; };
      var sx = K.niceStep(xMax, 6), sy = K.niceStep(yMax, 5), g;
      for (g = 0; g <= xMax + 1e-9; g += sx) s.push(K.line(X(g), m.t, X(g), H - m.b, C.grid, 1) + T(X(g), H - m.b + 16, String(+g.toPrecision(4)), { anchor: 'middle' }));
      for (g = 0; g <= yMax + 1e-9; g += sy) s.push(K.line(m.l, Y(g), W - m.r, Y(g), C.grid, 1) + T(m.l - 8, Y(g) + 4, String(+g.toPrecision(3)), { anchor: 'end' }));
      s.push(T(W - m.r, H - 8, xLabel, { anchor: 'end', cls: 't-faint' }) + T(m.l - 44, m.t - 4 < 12 ? 12 : m.t - 4, 'THD, %', { cls: 't-faint' }));
      var fp = front.slice().sort(function (a, b) { return xf(a) - xf(b); });
      if (fp.length > 1) {   // the front as a staircase: straight runs only
        var d = 'M' + K.r1(X(xf(fp[0]))) + ' ' + K.r1(Y(100 * fp[0][key]));
        for (var i = 1; i < fp.length; i++) d += 'H' + K.r1(X(xf(fp[i]))) + 'V' + K.r1(Y(100 * fp[i][key]));
        s.push('<path d="' + d + '" fill="none" stroke="' + C.brass + '" stroke-width="1" opacity=".55"/>');
      }
      list.forEach(function (c) {
        var onF = front.indexOf(c) >= 0, col = colour(c);
        s.push('<circle class="opdot" data-i="' + sw.candidates.indexOf(c) + '" cx="' + K.r1(X(xf(c))) + '" cy="' + K.r1(Y(100 * c[key])) + '" r="' + (onF ? 4.4 : 2.6) + '" fill="' + (onF ? col : 'none') + '" stroke="' + col + '" stroke-width="1.2" style="cursor:pointer">' +
          '<title>' + K.sig(c.va, 3) + ' V, ' + K.amps(c.ia, 3) + ', bias ' + K.sig(c.vg, 3) + ' V: ' + xText(c) + ', THD ' + K.pct(c[key], 2) + ', ' + Math.round(100 * c.paPct) + ' % of the plate rating</title></circle>');
      });
      if (o.current && o.current[key] != null) s.push('<circle cx="' + K.r1(X(xf(o.current))) + '" cy="' + K.r1(Y(100 * o.current[key])) + '" r="7" fill="none" stroke="' + C.text + '" stroke-width="1.6"><title>this stage now</title></circle>');
      return { h: H, svg: s.join(''), label: 'Operating points of the ' + t.name + ': ' + xLabel + ' against distortion', after: bind };
    }
    function bind(e) {
      Array.prototype.forEach.call(e.querySelectorAll('.opdot'), function (c) { c.addEventListener('click', function () { o.onPick(sw.candidates[+c.getAttribute('data-i')]); }); });
    }

    function lists() {
      var all = cands();
      if (!all.length) { side.innerHTML = '<p class="muted">No operating point fits this valve\'s ratings with this load.</p>'; return; }
      var floor = o.current ? 0.5 * o.current.pMax : 0, keep = all.filter(function (c) { return c.pMax >= floor; });
      var best = function (arr, k, dir) { return arr.slice().sort(function (x, y) { return dir * (x[k] - y[k]); }).slice(0, 3); };
      var one = function (title, arr) {
        return '<h3>' + esc(title) + '</h3>' + (arr.length ? '<div class="btns">' + arr.map(function (c) {
          return '<button type="button" class="btn small" data-use="' + sw.candidates.indexOf(c) + '">' + esc(K.sig(c.va, 3) + ' V · ' + K.amps(c.ia, 3) + ' → ' + xText(c) + ', THD ' + K.pct(c[key], 2) + ', ' + Math.round(100 * c.paPct) + ' %') + '</button>';
        }).join('') + '</div>' : '<p class="note">None keeps half the present headroom.</p>');
      };
      var now = o.current ? 'Now: ' + K.sig(o.current.va, 3) + ' V, ' + K.amps(o.current.ia, 3) + ', ' + xText(o.current) + ', THD ' + K.pct(o.current[key], 2) + '.' : '';
      side.innerHTML = '<p class="note">' + esc(now) + ' The cleaner and cooler lists keep at least ' + (o.isOut ? 'half the present power' : '70 % of the present swing') + '.</p>' +
        one(o.isOut ? 'Most power' : 'Most swing', best(all, 'pMax', -1)) + one('Least distortion', best(keep, key, 1)) + one('Coolest', best(keep, 'paPct', 1));
      Array.prototype.forEach.call(side.querySelectorAll('button[data-use]'), function (b) { b.addEventListener('click', function () { o.onPick(sw.candidates[+b.dataset.use]); }); });
    }

    cap.textContent = 'Each dot is a plate voltage and current within ' + Math.round(100 * (o.opts.derate || 0.85)) + ' % of the plate rating. Filled dots cannot be beaten on both ' + (o.isOut ? 'power' : 'swing') +
      ' and distortion. Blue: cool. Brass: warm. Red: above 80 % of the rating. White ring: this stage now. Click a dot to use it.';
    side.innerHTML = '<p class="note">Working…</p>';
    fig = K.fit(figEl, draw);
    var n = 0;
    (function step() {
      if (stopped) return;
      var t0 = Date.now(), more = true;
      while (more && Date.now() - t0 < 14) more = sw.next();
      if (more) { if (++n % 3 === 0) fig.redraw(); setTimeout(step, 0); }
      else { result = sw.result(); fig.redraw(); lists(); }
    })();
    return { stop: function () { stopped = true; } };
  };
})(typeof self !== 'undefined' ? self : this);
