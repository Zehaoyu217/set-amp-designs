/* SET amp designs: a design's supplies as blocks (SPEC 4.5). Views.supplyTree(el, { tree, design }) -> { update }.
   One block per supply: its rail, the volts and the current it carries, the ripple it leaves, the heat it makes.
   Where the record says which box a supply sits in, the boxes are columns (a phone: groups, one under the other), so
   a supply that feeds across them is a line between the boxes. A supply fed from another hangs off it by a straight
   connector, and the standing current runs along it, faster where more flows. A block above 60 V is edged red.
   Numbers come from the supply models (Modules.supplyTree); a supply with no model shows the record's numbers and says
   so. Code licence: MIT. */
(function (root) {
  'use strict';
  var K = root.Kit, T = K.T;
  var Views = root.Views = root.Views || {};
  var HV = 60, BOXES = ['power box', 'amplifier'];

  // a regulator's headroom: what the raw supply leaves above the least it needs to regulate
  function marginWords(o) {
    if (o.margin_v == null || !isFinite(o.margin_v)) return '';
    return o.margin_v >= 0 ? ', ' + K.sig(o.margin_v, 2) + ' V to spare' : ', ' + K.sig(-o.margin_v, 2) + ' V short: it does not regulate';
  }
  function rippleWords(o) {
    // a filament regulator (E12): its raw supply's ripple, peak to peak, and the headroom left at the ripple's low point
    if (o.fil && o.fil.kind === 'crc') return 'ripple ' + (o.fil.raw.rip_rms >= 1 ? K.sig(o.fil.raw.rip_rms, 2) + ' V' : K.sig(o.fil.raw.rip_rms * 1e3, 2) + ' mV') + ' on the filament' + (o.fil.pot ? ', a hum pot' : '');   // E27
    if (o.fil) {
      var pp = o.fil.raw.pp, over = o.fil.reg.limit_pp && pp > o.fil.reg.limit_pp;
      return 'raw ' + (pp >= 1 ? K.sig(pp, 3) + ' V' : K.sig(pp * 1e3, 2) + ' mV') + ' pp' + (over ? ', over its limit' : '') + marginWords(o);
    }
    if (o.ripple_rms == null) return o.modelled ? 'ripple not modelled' : '';
    if (o.ripple_rms === 0) return 'DC, regulated' + marginWords(o);
    var r = o.ripple_rms, t = r >= 1 ? K.sig(r, 3) + ' V' : r >= 1e-3 ? K.sig(r * 1e3, 2) + ' mV' : r >= 1e-6 ? K.sig(r * 1e6, 2) + ' µV' : K.sig(r * 1e9, 2) + ' nV';
    return 'ripple ' + (o.ripple_bound ? 'at most ' : '') + t + (o.imposed ? ', imposed' : '');
  }
  function voltWords(o, rec) {
    var v = o.v != null && isFinite(o.v) ? o.v : rec.v, a = o.drawn_mA > 0 ? o.drawn_mA : rec.mA;
    var vs = v == null ? '' : K.sig(v, Math.abs(v) >= 100 ? 3 : 2) + ' V', as = a == null ? '' : a >= 1000 ? K.sig(a / 1000, 3) + ' A' : K.sig(a, 3) + ' mA';
    if (o.modelled) return [vs, as].filter(Boolean).join(', ');
    // no model: the volts are the record's; the current is the stages' draw when the bench knows it
    if (o.drawn_mA > 0) return [vs ? vs + ' recorded' : '', as ? as + ' drawn' : ''].filter(Boolean).join(', ');
    return [vs, as].filter(Boolean).join(', ') + ', as recorded';
  }
  function block(o, r, x, y, w, bh, boxWord) {
    var hv = Math.abs(o.v != null ? o.v : r.v || 0) > HV || (o.hv && Math.abs(o.hv.v) > HV), assumed = Object.keys(o.assumed || {}).length > 0;
    var heat = o.heat_w > 0 ? 'heat ' + K.watts(o.heat_w, 2) : '';
    // E12: the regulator's own noise into the filament (a current source's in amps, a voltage regulator's in volts)
    var nz = o.fil && o.fil.reg.noise > 0 ? 'noise ' + (function (v, u) { return v >= 1e-3 ? K.sig(v * 1e3, 2) + ' m' + u : K.sig(v * 1e6, 2) + ' µ' + u; })(o.fil.reg.noise, o.fil.reg.source === 'voltage' ? 'V' : 'A') : '';
    return '<rect class="gl-fill' + (hv ? ' hot' : '') + '" x="' + K.r1(x) + '" y="' + K.r1(y) + '" width="' + K.r1(w) + '" height="' + bh + '" rx="3"/>' +
      T(x + 12, y + 20, r.rail, { cls: 't-strong' }) + (boxWord && o.box ? T(x + w - 10, y + 20, o.box, { anchor: 'end', cls: 't-faint', size: 10 }) : '') +
      T(x + 12, y + 38, voltWords(o, r), { cls: o.modelled ? 't-dc' : null }) +
      T(x + 12, y + 55, rippleWords(o) || (r.use ? '' : r.ac ? 'AC winding' : 'no module yet'), { cls: o.margin_v < 0 || (o.fil && o.fil.reg.within === false) ? 't-hot' : 't-faint' }) +
      T(x + 12, y + 72, [heat, nz, assumed ? 'some values assumed' : ''].filter(Boolean).join(', '), { cls: 't-faint' });
  }

  Views.supplyTree = function (el, c0) {
    var c = c0;
    function draw(W) {
      var t = c.tree, d = c.design, narrow = W < 620, recs = {}, s = '', bh = 82, ids = t.order;
      (d.supplies || []).forEach(function (x) { recs[x.id] = x; });
      var boxOf = function (id) { return t.supplies[id].box || recs[id].box || ''; };
      var depth = {};
      function dep(id) { if (depth[id] != null) return depth[id]; var f = recs[id].from; depth[id] = f && recs[f] ? dep(f) + 1 : 0; return depth[id]; }
      ids.forEach(dep);
      var boxes = [];
      ids.forEach(function (id) { var b = boxOf(id); if (boxes.indexOf(b) < 0) boxes.push(b); });
      var rank = function (b) { var i = BOXES.indexOf(b); return i >= 0 ? i : b ? BOXES.length : BOXES.length + 1; };
      boxes.sort(function (a, b) { return rank(a) - rank(b); });
      var placed = boxes.length > 1 || boxes[0] !== '';
      var X = {}, Y = {}, Wd = {}, top = placed ? 30 : 8, h = 0, links = [];
      // depth first, in record order: a supply comes straight after the one that feeds it, so it can claim that row
      var seq = [], kids0 = {};
      ids.forEach(function (id) { var f = recs[id].from; if (f && recs[f]) (kids0[f] = kids0[f] || []).push(id); });
      (function walk(list) { list.forEach(function (id) { seq.push(id); walk(kids0[id] || []); }); })(ids.filter(function (id) { return !depth[id]; }));

      if (placed && !narrow) {
        // a column per box; a supply fed from another box takes its feeder's row when it is free: one straight line
        var k = boxes.length, bw = Math.min(340, (W - 32 - 56 * (k - 1)) / k), colX = function (i) { return k > 1 ? 16 + i * (W - 32 - bw) / (k - 1) : 16; };
        var used = boxes.map(function () { return {}; }), rowOf = {}, pitch = bh + 18;
        seq.forEach(function (id) {
          var col = boxes.indexOf(boxOf(id)), f = recs[id].from, want = f && rowOf[f] != null && boxes.indexOf(boxOf(f)) !== col ? rowOf[f] : null, r = 0;
          if (want != null && !used[col][want]) r = want; else while (used[col][r]) r++;
          used[col][r] = true; rowOf[id] = r;
          X[id] = colX(col) + 14; Wd[id] = bw - 14; Y[id] = top + r * pitch;
          h = Math.max(h, Y[id] + bh);
        });
        boxes.forEach(function (b, i) { s += T(colX(i) + 14, 16, b || 'not placed', { cls: 't-faint' }); });
      } else if (placed) {
        // a phone: the boxes one under the other, each named; connectors run in a lane on the left
        var y = 0;
        boxes.forEach(function (b) {
          s += T(30, y + 16, b || 'not placed', { cls: 't-faint' }); y += 26;
          seq.filter(function (id) { return boxOf(id) === b; }).sort(function (p, q) { return ids.indexOf(p) - ids.indexOf(q); }).forEach(function (id) {
            X[id] = 30; Wd[id] = W - 46; Y[id] = y; y += bh + 14;
          });
          y += 10;
        });
        h = y - 24;
      } else {
        // no boxes recorded: columns by depth, a supply's first child on its row
        var kids = {}, row = {}, n = 0, maxD = 0;
        ids.forEach(function (id) { var f = recs[id].from; if (f && recs[f]) (kids[f] = kids[f] || []).push(id); });
        var place = function (id, r) { row[id] = r; maxD = Math.max(maxD, depth[id]); (kids[id] || []).forEach(function (q, i) { place(q, narrow || i > 0 ? ++n : r); }); };
        ids.forEach(function (id) { if (!depth[id]) { place(id, n); n++; } });
        var bw2 = narrow ? 0 : Math.min(300, (W - 32 - 56 * maxD) / (maxD + 1));
        ids.forEach(function (id) {
          X[id] = narrow ? 30 + 22 * depth[id] : 16 + depth[id] * (bw2 + 56); Wd[id] = narrow ? W - 46 - 22 * depth[id] : bw2; Y[id] = 8 + row[id] * (bh + 18);
          h = Math.max(h, Y[id] + bh);
        });
      }
      // connectors under the blocks
      var lane = 0;
      ids.forEach(function (id) {
        var f = recs[id].from; if (!f || X[f] == null) return;
        var o = t.supplies[id], hv = Math.abs((t.supplies[f] || {}).v || 0) > HV ? 'hv' : '', yf = Y[f] + bh / 2, yc = Y[id] + bh / 2, pts, cross = placed && boxOf(f) !== boxOf(id);
        if (narrow || X[id] === X[f] || (Math.abs(X[id] - X[f]) < 30)) { var xl = 20 + 4 * (lane++ % 3); pts = [[X[f], yf], [xl, yf], [xl, yc], [X[id], yc]]; }
        else if (X[id] > X[f]) {
          var x1 = X[f] + Wd[f], x2 = X[id];
          pts = yf === yc ? [[x1, yf], [x2, yc]] : [[x1, yf], [(x1 + x2) / 2, yf], [(x1 + x2) / 2, yc], [x2, yc]];
        } else {
          var x3 = X[f], x4 = X[id] + Wd[id];
          pts = yf === yc ? [[x3, yf], [x4, yc]] : [[x3, yf], [(x3 + x4) / 2, yf], [(x3 + x4) / 2, yc], [x4, yc]];
        }
        s += K.wire(pts, hv) + (o.drawn_mA > 0 ? K.flow(pts, 'dc', 14 + Math.min(o.drawn_mA, 200) * 0.4) : '');
        if (cross && !narrow && pts.length === 2) s += T((pts[0][0] + pts[1][0]) / 2, yf - 8, 'between the boxes', { anchor: 'middle', cls: 't-faint', size: 10 });
        links.push(id);
      });
      ids.forEach(function (id) { s += block(t.supplies[id], recs[id], X[id], Y[id], Wd[id], bh, !placed); });
      return { h: h + 8, svg: s, label: d.name + ': supplies, ' + ids.map(function (id) { return recs[id].rail + (boxOf(id) ? ' (' + boxOf(id) + ')' : ''); }).join(', ') };
    }
    var fig = K.fit(el, draw);
    return { update: function (x) { c = x; fig.redraw(); } };
  };
})(typeof self !== 'undefined' ? self : this);
