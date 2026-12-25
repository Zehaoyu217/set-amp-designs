/* SET amp designs: the schematic view (SPEC 4.4). Views.schematic(el, ctx) -> { update(ctx) }.
   The circuit as a row of module cells in signal order, generated from the design record; a test tone from
   Bench.trace drives one scope per cell, all on the page's one clock. Code licence: MIT.

   ctx = { design, chain, res, tr (Bench.trace at the chosen level), atLimit, tubes, parts, modules, mode ('sig'|'dc'),
           tap, sel (selected cell key or null), onCell(cell), cellOpens (input, load and follower cells open their module) } */
(function (root) {
  'use strict';
  var K = root.Kit, G = K.G, T = K.T, C = K.C;
  var Views = root.Views = root.Views || {};

  // fixed port heights: the B+ rail, plates and grids, so cells always join
  var H = 520, YR = 76, YP = 190, YG = 262, YK = 308, YS = 456, GAP = 16, HV = 60;   // YK: a follower's cathode, where its signal leaves (E23)
  function isCF(st) { return !!(st && st.load && st.load.kind === 'cathode'); }
  function isPara(st) { return !!(st && st.couple && st.couple.para); }   // E25: a cell of its own for the capacitor and the transformer

  function short(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  function isDH(t) { return /directly heated/i.test(t.kind || '') && !/indirectly/i.test(t.kind || ''); }
  function isPentode(t) { return (t.datasheet || {}).law === 'pentode'; }   // run as one: a triode-connected one, or the triode half of a triode-pentode, is drawn as a triode
  function peak(a) { var m = 0; for (var i = 0; i < a.length; i++) if (Math.abs(a[i]) > m) m = Math.abs(a[i]); return m; }
  function hvCls(v) { return Math.abs(v) > HV ? 'hv' : ''; }

  // ------------------------------------------------------------------ cells from the record
  function cellsOf(ctx) {
    var d = ctx.design, ch = ctx.chain, cells = [], st = d.stages;
    cells.push({ kind: 'source', u: root.Bench.stepOf(ch) ? 4 : 3, key: 'input', mod: d.input && d.input.use });
    st.forEach(function (s, i) {
      if (s.kind === 'follower') cells.push({ kind: 'follower', u: 4, stage: i, key: 'stage' + i, mod: s.use });
      else {
        cells.push({ kind: 'valve', u: 5, stage: i, key: 'stage' + i });
        cells.push({ kind: 'load', u: 5, stage: i, key: 'load' + i, mod: s.load && s.load.use });
        if (isPara(ch.stages[i])) cells.push({ kind: 'para', u: 4, stage: i, key: 'couple' + i, mod: s.couple && s.couple.use });
      }
    });
    cells.push({ kind: 'out', u: 3, key: 'out' });
    // net names between cells, for flags where a row breaks
    var name = function (i) { var c = ch.stages[i]; return c.kind === 'follower' ? (st[i].label || 'follower') : short(ctx.tubes[c.tubeId].name); };
    for (var k = 0; k < cells.length - 1; k++) {
      var a = cells[k], b = cells[k + 1];
      a.net = b.kind === 'valve' ? name(b.stage) + ' grid' : b.kind === 'load' || b.kind === 'para' ? name(b.stage) + (isCF(ch.stages[b.stage]) ? ' cathode' : ' plate') : b.kind === 'follower' ? name(b.stage) + ' in' : 'output';
    }
    return cells;
  }

  function layout(cells, W) {
    var n = cells.length, per = W >= 1040 ? Math.ceil(n / Math.ceil(n / 6)) : W >= 620 ? 2 : 1, out = [], y = 0;
    for (var i = 0; i < n; i += per) {
      var row = cells.slice(i, i + per), units = row.reduce(function (a, c) { return a + c.u; }, 0), x = 0;
      row.forEach(function (c, j) {
        var w = j === row.length - 1 ? W - x : Math.round(W * (per > 2 ? c.u / units : 1 / row.length));
        out.push({ c: c, i: i + j, x: x, y: y, w: w, first: j === 0, last: j === row.length - 1, row: Math.floor(i / per) });
        x += w;
      });
      y += H + GAP;
    }
    return { cells: out, h: y - GAP, per: per };
  }

  // ------------------------------------------------------------------ the view
  Views.schematic = function (el, ctx0) {
    var ctx = ctx0, cells, fig, nodes, paintList = [];

    // node waveforms: input, each plate, each output
    function computeNodes() {
      var tr = ctx.tr, ch = ctx.chain;
      nodes = { input: tr.trace[0].vin }; if (ctx.res && ctx.res.step) nodes.input = nodes.input.map(function (v) { return v / ctx.res.step.gain; });   // E34: at the jack, before the turns
      ch.stages.forEach(function (s, i) {
        var t = tr.trace[i];
        if (isCF(s)) nodes['plate' + i] = t.out;
        else if (s.pair) nodes['plate' + i] = t.va.map(function (x) { return x - t.shift.va; });   // E24: the valve on top is no straight load: the plate's own samples
        else if (s.kind === 'triode') nodes['plate' + i] = t.ia.map(function (x, k) { return (t.top ? t.top[k] : 0) - (x - t.shift.ia) * s.R; });   // about the plate's own average, which drive moves (#20)
        nodes['out' + i] = t.out;
        if (isPara(s)) nodes['pre' + i] = t.out.map(function (x) { return x / s.step; });   // before the parafeed transformer
        nodes['grid' + i] = t.vin;
      });
    }

    function hotStage(i) { return ctx.atLimit && ctx.res.maxIn.limit && ctx.res.maxIn.limit.stage === i; }

    function inPort(cell, yy) {
      if (cell.i === 0 || !cell.first) return { x: 0, s: '' };
      var name = cells[cell.i - 1].net, w = name.length * 6.7 + 18;
      return { x: w, s: G.flag(w, yy, name, -1) };
    }
    function outPort(cell, yy) {
      if (!cell.last || cell.i === cells.length - 1) return { x: cell.w, s: '' };
      var name = cell.c.net, w = name.length * 6.7 + 18;
      return { x: cell.w - w, s: G.flag(cell.w - w, yy, name, 1) };
    }
    // the B+ rail through a cell, with flags where a row breaks it
    function rail(cell, from, to, v) {
      var s = '', x0 = from, x1 = to, cls = hvCls(v);
      if (from === 0 && cell.first && cell.i > firstRailCell) { x0 = 44; s += G.flag(44, YR, 'B+', -1); }
      if (to === cell.w && cell.last) { x1 = cell.w - 44; s += G.flag(x1, YR, 'B+', 1); }
      if (x1 > x0) s += K.wire([[x0, YR], [x1, YR]], cls);
      return { x0: x0, x1: x1, s: s };
    }
    var firstRailCell = 0, railV = 0;
    /* A stage whose feed does not come from the supply that feeds the last valve has a rail of its own: it is drawn with
       that rail's name, not hung from the B+ through a dropper that is not there. */
    function rootOf(i) { var S = {}, st = ctx.design.stages[i], n = 0; (ctx.design.supplies || []).forEach(function (q) { S[q.id] = q; }); var x = st && st.feed ? S[st.feed] : null; while (x && x.from && S[x.from] && n++ < 9) x = S[x.from]; return x || null; }
    // the voltage the record gives a rail
    function feedOf(id) { var f = id && (ctx.design.supplies || []).filter(function (q) { return q.id === id; })[0]; return f && f.v > 0 ? f.v : null; }
    // does this stage hang from that supply itself, with nothing in between? then no dropper is drawn, whatever its own figures leave over
    function onRoot(i) { var st = ctx.design.stages[i], f = st && st.feed && (ctx.design.supplies || []).filter(function (q) { return q.id === st.feed; })[0]; return !!f && !f.from; }
    function ownRail(i) {
      var n = ctx.chain.stages.length - 1; while (n > 0 && ctx.chain.stages[n].kind !== 'triode') n--;
      var a = rootOf(i), b = rootOf(n); return a && b && a.id !== b.id ? a : null;
    }

    // text clipped to a width in px (mono 11 px is about 6.7 px a character)
    function clip(s, w, px) { s = String(s || ''); var n = Math.max(3, Math.floor(w / ((px || 11) * 0.61))); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
    function scopeStrip(cell, name, a, id, hot) {
      var v = '±' + K.volts(peak(a), 3), w = cell.w - 32, narrow = (name.length + v.length + 2) * 6.7 > w;
      return (narrow ? T(16, YS - 14, clip(name, w), { cls: 't-strong' }) + T(16, YS, v, { cls: hot ? 't-hot' : '' })
                     : T(16, YS, name, { cls: 't-strong' }) + T(cell.w - 16, YS, v, { anchor: 'end', cls: hot ? 't-hot' : '' })) +
        K.scope(16, YS + 8, w, 40, a, { id: id, color: hot ? C.hot : C.brass });
    }
    var cellW = 200;
    function head(title, sub) { return T(16, 28, clip(title, cellW - 24, 13), { cls: 't-strong', size: 13 }) + (sub ? T(16, 44, clip(sub, cellW - 24), { cls: 't-faint' }) : ''); }

    // ---------------------------------------------------------------- input
    function drawSource(cell) {
      var W = cell.w, d = ctx.design, xp = Math.round(W * 0.5), s = '', out = outPort(cell, YG);
      if (ctx.chain && root.Bench.stepOf(ctx.chain)) return drawStep(cell);
      var inp = d.input || '', words = typeof inp === 'string' ? inp : (inp.text || ''), vol, r;
      if (typeof inp === 'object' && inp.use) { vol = inp.kind === 'volume'; r = vol && inp.params && inp.params.r_ohm ? K.ohms(inp.params.r_ohm, 3) : ''; }
      else { vol = /pot|volume|attenuat/i.test(words); var m = words.match(/(\d+(?:\.\d+)?)\s*k\s*(?:Ω|ohm)/i); r = m ? m[1] + ' kΩ' : ''; }
      if (vol) {
        s += K.wire([[29, 230], [xp, 230], [xp, YG - 14]]) + K.wire([[xp, YG + 14], [xp, YG + 36]]) + K.wire([[xp + 20, YG], [out.x, YG]]) + out.s;
        s += G.jack(22, 230) + G.pot(xp, YG) + G.ground(xp, YG + 36);
        if (r) s += T(xp - 12, YG - 2, r, { anchor: 'end' });
        s += T(xp - 12, YG + 12, 'volume', { anchor: 'end', cls: 't-faint' });
        s += K.flow([[29, 230], [xp, 230], [xp, YG - 14]], 'sig', 40) + K.flow([[xp + 20, YG], [out.x, YG]], 'sig', 40);
      } else {
        s += K.wire([[29, YG], [out.x, YG]]) + out.s + G.jack(22, YG) + K.flow([[29, YG], [out.x, YG]], 'sig', 40);
      }
      s += T(22, (vol ? 230 : YG) - 18, 'IN', { anchor: 'middle', cls: 't-strong' });
      s += head('Input', vol ? 'volume control' : 'line in');
      s += scopeStrip(cell, 'input', nodes.input, 'sc-in', false);
      return s;
    }

    // E34: the input transformer, its secondary from the ground (or the bias) up, with the volume control across it or none
    function drawStep(cell) {
      var W = cell.w, t = root.Bench.stepOf(ctx.chain), xt = Math.round(W * 0.36), xp = Math.round(W * 0.68), y0 = t.pot ? YG - 44 : YG, y1 = y0 + 76, s = '', out = outPort(cell, YG);
      s += K.wire([[29, y0], [xt - 10, y0]]) + G.jack(22, y0) + K.wire([[29, y1], [xt - 10, y1]]) + G.jack(22, y1) + G.transformer(xt, y0, y1) + T(xt, y0 - 16, '1 : ' + K.sig(t.n, 3), { anchor: 'middle' });
      if (t.pot) s += K.wire([[xt + 10, y0], [xp, y0], [xp, YG - 14]]) + G.pot(xp, YG) + K.wire([[xp, YG + 14], [xp, y1 + 12]]) + K.wire([[xt + 10, y1], [xp, y1]]) + K.dot(xp, y1) + G.ground(xp, y1 + 12) + K.wire([[xp + 20, YG], [out.x, YG]]) + out.s + T(xp + 8, YG - 22, K.ohms(t.rg, 3)) + K.flow([[xt + 10, y0], [xp, y0], [xp, YG - 14]], 'sig', 40) + K.flow([[xp + 20, YG], [out.x, YG]], 'sig', 40);
      else s += K.wire([[xt + 10, YG], [out.x, YG]]) + out.s + K.wire([[xt + 10, y1], [xt + 10, y1 + 12]]) + G.ground(xt + 10, y1 + 12) + K.flow([[xt + 10, YG], [out.x, YG]], 'sig', 40);
      s += K.flow([[29, y0], [xt - 10, y0]], 'sig', 40) + T(22, y0 - 18, 'IN', { anchor: 'middle', cls: 't-strong' }) + head('Input', t.pot ? 'step-up, volume' : 'step-up');
      return s + scopeStrip(cell, 'input', nodes.input, 'sc-in', false);
    }

    // ---------------------------------------------------------------- a valve stage
    function drawValve(cell) {
      var W = cell.w, i = cell.c.stage, st = ctx.chain.stages[i], rec = ctx.design.stages[i], r = ctx.res.stages[i], t = ctx.tubes[st.tubeId];
      var dh = isDH(t), x = Math.round(W * 0.56), cf = isCF(st), s = '', inn = inPort(cell, YG), out = outPort(cell, cf ? YK : YP);
      var hot = hotStage(i), xs = x - 58, cath = (rec.cathode || {}).kind || 'bypassed';
      var pA = [[x, YG - 28], [x, YP], [out.x, YP]], vS = r.supply != null ? r.supply : railV, drop = cf && railV - vS > 10 && !onRoot(i);
      // E23: a cathode follower's plate goes straight up to the supply
      if (cf) pA = [[x, YG - 28], [x, drop ? 124 : cell.i > firstRailCell ? YR : 112]];
      // grid: stopper (if the record has one), fixed-bias feed
      if (rec.grid_stopper_ohm && xs - 14 > inn.x + 6) {
        s += K.wire([[inn.x, YG], [xs - 14, YG]]) + K.wire([[xs + 14, YG], [x - 28, YG]]) + G.resistor(xs, YG, true) + T(xs, YG - 12, K.ohms(rec.grid_stopper_ohm), { anchor: 'middle' });
      } else s += K.wire([[inn.x, YG], [x - 28, YG]]);
      s += inn.s + K.wire(pA, hvCls(cf ? vS : st.va)) + out.s;
      if (cf) {
        if (cell.i <= firstRailCell) s += G.flag(x, 112, 'B+', 1); else s += K.dot(x, YR, hvCls(railV));
        if (drop) s += K.wire([[x, YR], [x, 96]], hvCls(railV)) + G.resistor(x, 110) + T(x + 12, 114, 'dropper', { cls: 't-faint' });
        s += T(x - 8, YP - 14, K.sig(vS, 3) + ' V', { anchor: 'end', cls: vS > HV ? 't-hot' : '' });
      }
      // cathode network; a directly heated valve has its filament supply first
      var yj = YG + 46, sub = '', fil = rec.filament || {};
      if (dh) {
        s += K.wire([[x - 8, YG + 28], [x - 8, YG + 52]]) + K.wire([[x + 8, YG + 28], [x + 8, YG + 52]]);
        var fl = fil.use === 'coleman-filament-regulator' || /coleman/i.test(fil.how || '') ? 'Coleman reg.' : 'filament', fw = Math.max(88, fl.length * 7.4 + 16);
        s += G.board(x - fw / 2, YG + 52, fw, 30) + T(x, YG + 71, fl, { anchor: 'middle', cls: 't-strong' });
        sub = T(x + fw / 2 + 6, YG + 63, K.sig(t.filament.v) + ' V', {}) + T(x + fw / 2 + 6, YG + 76, K.sig(fil.a || t.filament.a) + ' A', {});
        s += K.wire([[x, YG + 82], [x, YG + 96]]); yj = YG + 96;
      } else s += K.wire([[x, YG + 28], [x, yj]]);
      var yr = yj + 30, yb = yj + 62, rk = (rec.cathode || {}).r_ohm, kOut = [[x, yj], [out.x, yj]];
      if (cf && yj !== YK) kOut = [[x, yj], [x + 30, yj], [x + 30, YK], [out.x, YK]];
      if (cf) s += K.wire(kOut) + K.dot(x, yj);
      if (cath === 'bypassed' || cath === 'filament-bias' || cath === 'unbypassed') {
        s += K.wire([[x, yj], [x, yr - 14]]) + K.wire([[x, yr + 14], [x, yb + 8]]) + G.resistor(x, yr) + G.ground(x, yb + 8);
        // a part of the resistor left outside the capacitor (E22) is told with it
        var ro = (rec.cathode || {}).r_open_ohm;
        if (rk != null) s += T(x - 12, yr + (ro > 0 ? -3 : 4), (ro > 0 ? K.ohms(ro) + ' open +' : K.ohms(rk)), { anchor: 'end' }) + (ro > 0 ? T(x - 12, yr + 11, K.ohms(rk), { anchor: 'end' }) : '');
        if (cath === 'bypassed' && (rec.cathode || {}).c_uF) {
          var cu = rec.cathode.c_up_uF > 0 && !(st.cathode && st.cathode.toFeed) ? rec.cathode.c_up_uF : 0, xc = x + (cu ? 26 : 34);
          // the capacitor back to the resistor's foot, or up to the feed (ultrapath)
          if (st.cathode && st.cathode.toFeed) s += K.wire([[x, yj], [x + 34, yj], [x + 34, yr - 3]]) + K.wire([[x + 34, yr + 3], [x + 34, yr + 22], [x + 46, yr + 22]], hvCls(300)) + K.dot(x, yj) + G.capacitor(x + 34, yr) + G.flag(x + 46, yr + 22, 'feed', 1);
          else s += K.wire([[x, yj], [xc, yj], [xc, yr - 3]]) + K.wire([[xc, yr + 3], [xc, yb], [x, yb]]) + K.dot(x, yj) + K.dot(x, yb) + G.capacitor(xc, yr);
          s += cu ? T(xc + 7, yr + 20, K.sig(rec.cathode.c_uF) + ' µF') : T(xc + 14, yr + 4, K.sig(rec.cathode.c_uF) + ' µF');
          // E26: a second one from the cathode up to the feed
          if (cu) s += K.wire([[xc, yj], [x + 82, yj], [x + 82, yr - 3]]) + K.dot(xc, yj) + K.wire([[x + 82, yr + 3], [x + 82, yb + 26], [x + 72, yb + 26]], hvCls(300)) + G.capacitor(x + 82, yr) + G.flag(x + 72, yb + 26, 'feed', -1) + T(x + 75, yr - 10, K.sig(cu) + ' µF', { anchor: 'end' });
        }
        if (cath === 'filament-bias') s += T(x + 12, yr + 18, 'filament bias', { cls: 't-faint' });
      } else if (cath === 'diodes' || cath === 'led') {
        var bq = (rec.bias && rec.bias.params) || {}, nAll = cath === 'led' ? 1 : bq.n || 3, nd = Math.min(3, nAll), y = yj;
        var led = cath === 'led' || bq.vf_v >= 1.5;   // only an LED drops that much at a few milliamperes
        for (var k = 0; k < nd; k++) { s += K.wire([[x, y], [x, y + 6]]) + G.diodeDown(x, y + 14, { led: led }); y += 22; }
        // E29: a resistor under them, left open
        if (bq.r_ohm > 0) s += K.wire([[x, y], [x, y + 4]]) + G.resistor(x, y + 18) + K.wire([[x, y + 32], [x, y + 38]]) + G.ground(x, y + 38) + T(x + 12, y + 22, K.ohms(bq.r_ohm, 3));
        else s += K.wire([[x, y + 6], [x, yb + 8]]) + G.ground(x, yb + 8);
        s += T(x + (led ? 24 : 14), yj + 18, (nAll > 1 ? nAll + ' ' : '') + (led ? 'LED' : 'diode') + (nAll > 1 ? 's' : ''), { cls: 't-faint' }) + (bq.vf_v ? T(x + (led ? 24 : 14), yj + 31, K.sig(nAll * bq.vf_v, 3) + ' V', { cls: 't-faint' }) : '');
      } else {   // fixed bias: cathode or filament straight to ground; the bias reaches the grid
        s += K.wire([[x, yj], [x, yb + 8]]) + G.ground(x, yb + 8) + T(x + 12, yj + 22, 'fixed bias', { cls: 't-faint' });
      }
      s += sub;
      s += (isPentode(t) ? G.pentode : G.triode)(x, YG, { dh: dh, id: 'env' + i });
      // a pentode's screen (E8): its lead leaves the glyph at (x-28, YG-6) and rises into the free space left of the plate wire
      if (isPentode(t) && st.screen) {
        var sq = st.screen, v2 = sq.v + (sq.kind ? r.vk || 0 : 0), xs2 = x - 36, ys2 = sq.kind ? YG - 62 : YG - 40, hc2 = hvCls(v2), lab2 = K.sig(v2, 3) + ' V', hot2 = { anchor: 'end', cls: v2 > HV ? 't-hot' : '' };
        s += K.wire([[x - 28, YG - 6], [xs2, YG - 6], [xs2, ys2]], hc2) + K.dot(xs2, ys2);
        if (sq.kind) {
          // E30: up through its resistor to what feeds it, and across to the capacitor or the reference that holds it
          var xc2 = xs2 - 34, vf2 = feedOf(sq.feed);
          s += K.wire([[xs2, ys2], [xs2, ys2 - 14]], hc2) + G.resistor(xs2, ys2 - 28) + K.wire([[xs2, ys2 - 42], [xs2, ys2 - 58]], hvCls(vf2 || v2)) + G.flag(xs2, ys2 - 58, vf2 ? K.sig(vf2, 3) + ' V' : 'supply', -1) + T(xs2 - 12, ys2 - 26, K.ohms(sq.r, 3), { anchor: 'end' });
          if (sq.kind === 'ref') s += K.wire([[xs2, ys2], [xc2, ys2], [xc2, ys2 + 4]], hc2) + (sq.made_of === 'zener' ? G.zener : G.reference)(xc2, ys2 + 16) + G.ground(xc2, ys2 + 28) + T(xs2 - 8, ys2 - 5, 'held at ' + K.sig(sq.ref, 3) + ' V', hot2);
          else {
            var toK2 = sq.to === 'cathode';
            s += K.wire([[xs2, ys2], [xc2, ys2], [xc2, ys2 + 11]], hc2) + G.capacitor(xc2, ys2 + 14) + (toK2 ? K.wire([[xc2, ys2 + 17], [xc2, ys2 + 26]]) + G.flag(xc2, ys2 + 26, 'cathode', -1) : K.wire([[xc2, ys2 + 17], [xc2, ys2 + 24]]) + G.ground(xc2, ys2 + 24) + T(xc2 - 12, ys2 + 18, K.farads(sq.c_uF * 1e-6, 2), { anchor: 'end' }));
            s += T(xs2 - 8, ys2 - 5, 'screen ' + lab2, hot2);
          }
        } else s += T(xs2 - 6, ys2 - 2, 'screen', { anchor: 'end', cls: 't-faint' }) + T(xs2 - 6, ys2 + 11, lab2, hot2);
      }
      // E17: n units in parallel are drawn as one valve marked × n, with each unit's share of the heat
      var nu = st.units > 1 ? st.units : 1;
      s += T(x + 34, YG - 4, short(t.name) + (nu > 1 ? ' × ' + nu : ''), { cls: 't-strong', size: 13 }) + T(x + 34, YG + 10, K.amps(st.ia)) +
        T(x + 34, YG + 23, K.watts(r.pa / nu, 2) + (nu > 1 ? ' each' : ''), { cls: hot ? 't-hot' : 't-faint' });
      s += cf ? T(out.x - 6, yj + 16, K.sig(r.vk, 3) + ' V', { anchor: 'end', cls: r.vk > HV ? 't-hot' : '' }) : T(out.x - 6, YP - 7, K.sig(st.va, 3) + ' V', { anchor: 'end', cls: st.va > HV ? 't-hot' : '' });
      s += head(rec.label || 'Stage ' + (i + 1), 'gain ' + K.sig(Math.abs(r.gain), 3) + ' ×');
      // headroom bar: 0 V at the top, twice the bias at the bottom; the brass part is the swing in use
      var bx = Math.max(10, x - 106), by0 = YG + 18, by1 = YG + 50, bias = st.op.vg, g = nodes['grid' + i], sw = peak(g);
      var Yv = function (v) { return by0 + (by1 - by0) * (v / (2 * bias)); };
      s += K.line(bx, by0, bx, by1, C.line, 3) + K.line(bx, Yv(Math.min(0, bias + sw)), bx, Yv(Math.max(2 * bias, bias - sw)), hot ? C.hot : C.brass, 3);
      s += T(bx + 8, by0 + 4, '0 V', { cls: hot ? 't-hot' : '' }) + T(bx + 8, by1 + 4, K.sig(2 * bias, 3) + ' V', { cls: 't-faint' });
      s += '<path id="hb' + i + '" d="M' + (bx - 5) + ' 0h10" stroke="' + C.text + '" stroke-width="1.5"/>';
      var vgk = ctx.tr.trace[i].vgk;
      paintList.push(function (ph) {
        var e = document.getElementById('hb' + i); if (!e) return;
        e.setAttribute('transform', 'translate(0 ' + K.r1(Yv(K.at(vgk, ph))) + ')');
      });
      // motion
      s += K.flow([[inn.x, YG], [x - 28, YG]], 'sig', 40) + K.flow(cf ? kOut : pA, 'sig', 40);
      s += K.flow([[x, cf ? pA[1][1] : YP], [x, yb + 8]], 'dc', 14 + st.ia * 1500);
      s += scopeStrip(cell, short(t.name) + (cf ? ' cathode' : ' plate'), nodes['plate' + i], 'sc-p' + i, hot);
      return s;
    }

    // a cell's title from its module; a module whose model rests on an assumed value says so where its numbers show
    function modTitle(L, fallback) { var m = L && L.use && ctx.modules && ctx.modules[L.use]; return m ? m.short : fallback; }
    function assumedIn(id) { var m = id && ctx.modules && ctx.modules[id]; if (!m || !m.basis) return false; for (var k in m.basis) if (m.basis[k].status === 'assumed') return true; return false; }

    // the first triode reached from stage i through followers only, if it is fixed-biased: its bias voltage
    function biasFlag(i) {
      var st = ctx.design.stages;
      for (var j = i + 1; j < st.length; j++) {
        if (st[j].kind === 'follower') continue;
        return (st[j].cathode || {}).kind === 'fixed' ? ctx.chain.stages[j].op.vg : null;
      }
      return null;
    }

    // ---------------------------------------------------------------- a plate load and its coupling
    /* E23: what follows a cathode follower: no load of its own, its coupling capacitor and the resistor after it */
    function drawFromCathode(cell) {
      var W = cell.w, i = cell.c.stage, rec = ctx.design.stages[i], c = rec.couple, last = i === ctx.chain.stages.length - 1, inn = inPort(cell, YK), pf = isPara(ctx.chain.stages[i]), yo = pf ? YP : YG, out = outPort(cell, yo), s = inn.s + out.s;
      var xc = Math.max(inn.x + 26, Math.round(W * 0.3)), xm = xc + 26, xr = Math.min(out.x - 22, xm + 26), sig;
      if (c && c.c_uF && !pf) {
        s += K.wire([[inn.x, YK], [xc - 3, YK]]) + G.capacitor(xc, YK, true) + K.wire([[xc + 3, YK], [xm, YK], [xm, YG], [out.x, YG]]) + T(xc, YK + 26, K.farads(c.c_uF * 1e-6, 2), { anchor: 'middle' });
        if (c.rg_ohm) s += K.wire([[xr, YG], [xr, YG + 16]]) + G.resistor(xr, YG + 30) + K.dot(xr, YG) + K.wire([[xr, YG + 44], [xr, YG + 56]]) + G.ground(xr, YG + 56) + T(xr + 12, YG + 34, K.ohms(c.rg_ohm));
      } else s += K.wire([[inn.x, YK], [xm, YK], [xm, yo], [out.x, yo]]);
      sig = [[inn.x, YK], [xm, YK], [xm, yo], [out.x, yo]];
      s += drawRailThrough(cell);
      s += head(pf ? 'Cathode output' : c && c.c_uF ? 'Coupling' : c && c.direct ? 'Direct coupling' : 'Output', 'from the cathode') + K.flow(sig, 'sig', 40);
      return s + scopeStrip(cell, pf ? 'to the transformer' : last ? 'at the output' : cell.c.net, nodes[(pf ? 'pre' : 'out') + i], (pf ? 'sc-a' : 'sc-o') + i, hotStage(i));
    }
    function drawLoad(cell) {
      if (isCF(ctx.chain.stages[cell.c.stage])) return drawFromCathode(cell);
      var W = cell.w, i = cell.c.stage, st = ctx.chain.stages[i], rec = ctx.design.stages[i], L = rec.load || {}, EL = st.load;
      var last = i === ctx.chain.stages.length - 1, pf = isPara(st), s = '', inn = inPort(cell, YP), out = outPort(cell, pf ? YP : YG);
      var x = Math.round(W * 0.42), supply = ctx.res.stages[i].supply, part = ctx.parts[L.part], bf = biasFlag(i);
      var vTop = supply != null ? supply : railV, hc = hvCls(vTop);
      s += inn.s;
      // the B+ rail across the cell, and the feed down to this load
      var own = ownRail(i), ownName = own ? clip(own.rail || 'own supply', 86) : '';
      var rr = own ? { x0: 0, x1: 0, s: drawRailThrough(cell) } : rail(cell, cell.first && cell.i > firstRailCell ? 0 : x - 10, cell.w, railV);
      s += rr.s;
      var feedX = x - 10, dropper = !own && supply != null && railV - supply > 10 && !onRoot(i);
      // E19: a load that hangs from the next stage's transformer, and the transformer it hangs from
      var tapFed = st.tap > 0, tapsOut = i > 0 && ctx.chain.stages[i - 1].tap > 0;
      var feed = function (yTop, labelY, yd) {   // yd: where a dropper stands between the rail and the load's top
        var f = '';
        if (tapFed) return K.wire([[feedX, 102], [feedX, yTop]], hc) + G.flag(feedX, 102, 'output tap', -1) + (supply != null ? T(feedX + 8, labelY || yTop - 4, K.sig(supply, 3) + ' V', { cls: supply > HV ? 't-hot' : '' }) : '');
        if (own) return K.wire([[feedX, 98], [feedX, yTop]], hc) + G.flag(feedX, 98, ownName, 1) + (supply != null ? T(feedX - 6, labelY || yTop - 4, K.sig(supply, 3) + ' V', { anchor: 'end', cls: supply > HV ? 't-hot' : '' }) : '');
        if (dropper) {
          yd = yd || 110; f += K.wire([[feedX, YR], [feedX, yd - 14]], hvCls(railV)) + G.resistor(feedX, yd) + K.wire([[feedX, yd + 14], [feedX, yTop]], hc);
          f += T(feedX + 12, yd + 4, 'dropper', { cls: 't-faint' });
        } else f += K.wire([[feedX, YR], [feedX, yTop]], hc);
        f += K.dot(feedX, YR, hvCls(railV));
        if (supply != null) f += T(feedX - 6, labelY || yTop - 4, K.sig(supply, 3) + ' V', { anchor: 'end', cls: supply > HV ? 't-hot' : '' });
        return f;
      };
      var title, subt = '', sig = [], dcPath;
      var gridEnd = function (xg, pathFrom) {   // coupling capacitor, then the next grid's resistor to ground or to the bias supply
        var c = rec.couple, g = '';
        if (pf) {   // E25: on along the plate line: the capacitor and the transformer have the next cell
          var z = pathFrom[pathFrom.length - 1], run = pathFrom.concat(z[1] === YP ? [[out.x, YP]] : [[z[0], YP], [out.x, YP]]);
          sig.push(run); return K.wire(run, hvCls(st.va));
        }
        if (c && c.c_uF) {
          var xc = Math.min(xg, out.x - 60);
          /* the run to the capacitor ends where the capacitor drops: in a narrow cell xc sits left of xg, so the
             last horizontal leg is shortened to xc (or, past its start, a horizontal jog is added), never a slanted drop */
          var lead = pathFrom.slice(), a = lead[lead.length - 1], b = lead[lead.length - 2];
          if (a[0] !== xc) {
            if (b && b[1] === a[1] && xc >= Math.min(a[0], b[0]) && xc <= Math.max(a[0], b[0])) lead[lead.length - 1] = [xc, a[1]];
            else lead.push([xc, a[1]]);
          }
          var pin = lead.concat([[xc, (YP + YG) / 2 - 3]]);
          // route: cap drawn vertical on the way down to the grid line
          g = K.wire(pin) + G.capacitor(xc, (YP + YG) / 2) + K.wire([[xc, (YP + YG) / 2 + 3], [xc, YG], [out.x, YG]]);
          g += T(xc + 14, (YP + YG) / 2 + 4, K.farads(c.c_uF * 1e-6, 2));
          if (c.rg_ohm) {
            var xr = Math.min(out.x - 24, xc + 46);
            g += K.wire([[xr, YG], [xr, YG + 16]]) + G.resistor(xr, YG + 30) + K.dot(xr, YG);
            // the bias flag points into this cell where the next one has no room for it
            if (bf != null) { var bw2 = 'bias ' + K.sig(bf, 3) + ' V'; g += K.wire([[xr, YG + 44], [xr, YG + 64]], hvCls(bf)) + G.flag(xr, YG + 64, bw2, xr + G.flagW(bw2) > cell.w ? -1 : 1); }
            else g += K.wire([[xr, YG + 44], [xr, YG + 56]]) + G.ground(xr, YG + 56);
            g += T(xr - 10, YG + 34, K.ohms(c.rg_ohm), { anchor: 'end' });
          }
          sig.push(pin);
          sig.push([[xc, (YP + YG) / 2 + 3], [xc, YG], [out.x, YG]]);
        } else {
          g += K.wire(pathFrom.concat([[pathFrom[pathFrom.length - 1][0], YG], [out.x, YG]]));
          sig.push(pathFrom.concat([[pathFrom[pathFrom.length - 1][0], YG], [out.x, YG]]));
        }
        return g;
      };

      if (EL.kind === 'transformer') {
        var y0 = 142, y1 = YP;
        s += K.wire([[inn.x, YP], [x - 10, YP]], hvCls(st.va)) + feed(y0, 124);
        // decoupling capacitor at the top of the primary
        var xc2 = Math.max(inn.x + 8, x - 52);
        if (xc2 < x - 24 && !tapFed) s += K.wire([[feedX, 130], [xc2, 130], [xc2, 137]], hc) + G.capacitor(xc2, 140) + K.wire([[xc2, 143], [xc2, 152]]) + G.ground(xc2, 152) + K.dot(feedX, 130, hc);
        var xr2 = Math.min(out.x - 26, x + 96), xd = x + 40;
        s += K.wire([[x + 10, y0], [xr2, y0], [xr2, YG], [out.x, YG]]);
        if (bf != null) s += K.wire([[x + 10, y1], [x + 10, y1 + 30]], hvCls(bf)) + G.flag(x + 10, y1 + 30, 'bias ' + K.sig(bf, 3) + ' V', 1);
        else s += K.wire([[x + 10, y1], [x + 10, y1 + 18]]) + G.ground(x + 10, y1 + 18);
        if (EL.damping) {
          s += K.wire([[xd, y0], [xd, y0 + 10]]) + K.wire([[xd, y1 - 10], [xd, y1], [x + 10, y1]]) + K.dot(xd, y0) + K.dot(x + 10, y1);
          s += '<rect class="gl-fill" x="' + (xd - 5) + '" y="' + (y0 + 10) + '" width="10" height="28"/>' + T(xd + 10, y0 + 28, K.ohms(EL.damping), {});
        }
        s += G.transformer(x, y0, y1);
        if (tapsOut) { var yt = y0 + 0.68 * (y1 - y0); s += K.wire([[x - 10, yt], [x - 26, yt]], hc) + K.dot(x - 10, yt, hc) + G.flag(x - 26, yt, 'to the driver', -1); }
        title = modTitle(L, last ? 'Output transformer' : 'Interstage');
        var tap = L.taps ? (root.Designs.pickTap(L, ctx.tap) || {}) : null;
        subt = (part ? short(part.name).replace(/^Lundahl /, '') + ', ' : '') + K.sig(EL.ratio, 3) + ' : 1' + (tap && tap.id ? ', ' + tap.id + ' Ω tap' : '');
        if (EL.lp) s += T(x - 16, YP + 16, K.sig(EL.lp, 3) + ' H', { anchor: 'end', cls: 't-faint' });
        sig.push([[inn.x, YP], [x - 10, YP]]); sig.push([[x + 10, y0], [xr2, y0], [xr2, YG], [out.x, YG]]);
        dcPath = [[feedX, YR], [feedX, y0]];
      } else if (EL.kind === 'resistor' || EL.kind === 'choke') {
        var yt = dropper ? 144 : 120;   // under a dropper there is room for both, one above the other
        s += K.wire([[inn.x, YP], [x, YP]], hvCls(st.va)) + K.dot(x, YP, hvCls(st.va));
        feedX = x; s += dropper ? feed(yt - 14, yt - 19, 97) : feed(yt - 14);
        if (EL.kind === 'resistor') { s += G.resistor(x, yt) + K.wire([[x, yt + 14], [x, YP]], hvCls(st.va)); s += T(x + 12, yt + 4, K.ohms(EL.r, 3)); }
        else { s += G.winding(x, yt - 14, yt + 26, 1) + K.wire([[x, yt + 26], [x, YP]], hvCls(st.va)) + T(x + 16, yt + 8, K.sig(EL.l, 3) + ' H'); }
        title = modTitle(L, EL.kind === 'resistor' ? 'Plate resistor' : 'Choke load');
        subt = pf ? 'parafeed' : rec.couple ? rec.couple.direct ? 'wired to the next grid' : 'capacitor coupled' : '';
        s += gridEnd(x + 60, [[x, YP], [x + 60, YP]]);
        sig.unshift([[inn.x, YP], [x, YP]]);
        dcPath = [[feedX, YR], [feedX, YP]];
      } else if (EL.kind === 'srpp') {
        /* E24: the valve on top. Its cathode stands on the lower plate through the resistor, its grid goes to that plate; the
           signal leaves at its cathode (or at the lower plate). A dropper lies on its side beside the plate lead: there is
           no height left for it above. */
        var yu = 128, yo = 158, pr = st.pair, tn = ctx.tubes[st.tubeId], atK = pr.out !== 'plate', xg2 = x - 42, vo = ctx.res.stages[i].top.vk;
        s += K.wire([[inn.x, YP], [x, YP]], hvCls(st.va)) + K.dot(x, YP, hvCls(st.va)) + K.dot(xg2, YP, hvCls(st.va));
        s += K.wire([[xg2, YP], [xg2, yu], [x - 28, yu]], hvCls(st.va)) + K.wire([[x, yu + 28], [x, yo + 2]], hvCls(vo)) + G.resistor(x, yo + 16) + K.wire([[x, yo + 30], [x, YP]], hvCls(st.va));
        if (dropper) {
          var xd2 = x + 62;
          s += K.wire([[xd2, YR], [xd2, 91], [x + 44, 91]], hvCls(railV)) + K.dot(xd2, YR, hvCls(railV)) + G.resistor(x + 30, 91, true) + K.wire([[x + 16, 91], [x, 91], [x, yu - 28]], hc) + T(xd2 + 7, 95, 'dropper', { cls: 't-faint' });
        } else if (own) s += K.wire([[x, 88], [x, yu - 28]], hc) + G.flag(x, 88, ownName, 1);
        else s += K.wire([[x, YR], [x, yu - 28]], hvCls(railV)) + K.dot(x, YR, hvCls(railV));
        if (supply != null) s += T(x - 8, 95, K.sig(supply, 3) + ' V', { anchor: 'end', cls: supply > HV ? 't-hot' : '' });
        s += G.triode(x, yu, { dh: isDH(tn) });
        s += T(x + 34, yu - 1, short(tn.name), { cls: 't-strong', size: 12 }) + T(x + 34, yu + 12, K.sig(pr.top.va, 3) + ' V across', { cls: 't-faint' }) + T(x + 12, yo + 20, K.ohms(EL.r2, 3));
        if (atK) s += K.dot(x, yo, hvCls(vo));
        title = modTitle(L, 'SRPP'); subt = atK ? 'out of the top cathode' : 'out of the lower plate';
        var yFrom = atK ? yo : YP;
        s += gridEnd(x + 62, [[x, yFrom], [x + 62, yFrom]]);
        sig.unshift(atK ? [[inn.x, YP], [x, YP], [x, yo]] : [[inn.x, YP], [x, YP]]);
        dcPath = [[x, YR], [x, YP]];
      } else {   // active loads: a closed board (D10: third-party boards are never drawn open)
        var gy = EL.kind === 'mu-follower', bw = Math.min(96, W - 60), bxx = x - bw / 2, byy = 104;
        s += K.wire([[inn.x, YP], [x, YP], [x, byy + 56]], hvCls(st.va));
        feedX = x; s += feed(byy);
        s += G.board(bxx, byy, bw, 56) + T(x, byy + 26, gy ? 'gyrator' : 'CCS', { anchor: 'middle', cls: 't-strong' }) +
          T(x, byy + 42, clip(part ? short(part.name).split(' ').slice(0, 2).join(' ') : (gy ? 'active load' : 'current source'), bw - 10, 10), { anchor: 'middle', cls: 't-faint', size: 10 });
        title = modTitle(L, gy ? 'Gyrator load' : 'Constant-current load');
        subt = (gy ? 'signal from its OUT' : 'gain near µ') + (assumedIn(L.use) ? ', assumed' : '');
        var from = gy ? [[bxx + bw, byy + 28], [Math.min(out.x - 70, bxx + bw + 24), byy + 28]] : [[x, YP], [x + 50, YP]];
        s += gridEnd(from[1][0] + (gy ? 0 : 0), from);
        sig.unshift([[inn.x, YP], [x, YP], [x, byy + 56]]);
        dcPath = [[feedX, YR], [feedX, byy]];
      }
      s += head(title, subt) + out.s;
      // motion
      sig.forEach(function (p) { s += K.flow(p, 'sig', 40); });
      if (dcPath) s += K.flow(dcPath, 'dc', 14 + st.ia * 1500);
      if (rr.x1 > rr.x0) s += K.flow([[rr.x1, YR], [rr.x0, YR]], 'dc', 14 + ctx.res.current * 1500);
      var nm = pf ? 'to the transformer' : last ? 'at the output' : cell.c.net;
      s += scopeStrip(cell, nm, nodes[(pf ? 'pre' : 'out') + i], (pf ? 'sc-a' : 'sc-o') + i, hotStage(i));
      return s;
    }

    // ---------------------------------------------------------------- a parafeed capacitor and its transformer (E25)
    function drawPara(cell) {
      var W = cell.w, i = cell.c.stage, st = ctx.chain.stages[i], e = st.couple, L = ctx.design.stages[i].couple || {}, part = ctx.parts[L.part], last = i === ctx.chain.stages.length - 1;
      var inn = inPort(cell, YP), out = outPort(cell, YG), y0 = YP, y1 = YP + 54, x = Math.max(inn.x + 74, Math.round(W * 0.44)), xc = Math.round((inn.x + x - 10) / 2), xd = x + 38, xr = Math.min(out.x - 18, x + 92), hc = hvCls(st.va), s = inn.s + out.s + drawRailThrough(cell);
      s += K.wire([[inn.x, YP], [xc - 3, YP]], hc) + G.capacitor(xc, YP, true) + K.wire([[xc + 3, YP], [x - 10, YP]]) + T(xc, YP + 26, K.farads(e.c_uF * 1e-6, 2), { anchor: 'middle' });
      s += G.transformer(x, y0, y1) + (e.lp ? T(x - 18, y1 - 2, K.sig(e.lp, 3) + ' H', { anchor: 'end', cls: 't-faint' }) : '');
      // the cold end of the primary: ground, or back round the valve to its cathode
      s += e.to === 'cathode' ? K.wire([[x - 10, y1], [x - 10, y1 + 18], [x - 26, y1 + 18]]) + G.flag(x - 26, y1 + 18, 'cathode', -1) : K.wire([[x - 10, y1], [x - 10, y1 + 18]]) + G.ground(x - 10, y1 + 18);
      s += K.wire([[x + 10, y0], [xr, y0], [xr, YG], [out.x, YG]]) + K.wire([[x + 10, y1], [x + 10, y1 + 18]]) + G.ground(x + 10, y1 + 18);
      if (e.rsh) s += K.wire([[xd, y0], [xd, y0 + 13]]) + G.resistor(xd, y0 + 27) + K.wire([[xd, y0 + 41], [xd, y1], [x + 10, y1]]) + K.dot(xd, y0) + K.dot(x + 10, y1) + T(xd + 9, y0 + 31, K.ohms(e.rsh, 3));
      s += head(modTitle(L, 'Parafeed'), (part ? short(part.name).replace(/^Lundahl /, '') + ', ' : '') + K.sig(e.ratio, 3) + ' : 1');
      s += K.flow([[inn.x, YP], [xc - 3, YP]], 'sig', 40) + K.flow([[xc + 3, YP], [x - 10, YP]], 'sig', 40) + K.flow([[x + 10, y0], [xr, y0], [xr, YG], [out.x, YG]], 'sig', 40);
      return s + scopeStrip(cell, last ? 'at the output' : cell.c.net, nodes['out' + i], 'sc-o' + i, hotStage(i));
    }

    // ---------------------------------------------------------------- a follower between stages, or after the last (E28: with its capacitor)
    function drawFollower(cell) {
      var W = cell.w, i = cell.c.stage, rec = ctx.design.stages[i], st = ctx.chain.stages[i], s = '', inn = inPort(cell, YG), out = outPort(cell, YG);
      var c = rec.couple && rec.couple.c_uF ? rec.couple : null, rl = c && c.rg_ohm ? K.ohms(c.rg_ohm) : '';
      // the box between the flags of a broken row, with room for the capacitor, the resistor and its value
      var x0 = inn.x ? inn.x + 10 : 18, x1 = c ? Math.min(out.x - 54, W - 62 - rl.length * 6.6) : out.x - (out.x < W ? 10 : 18);
      var bw = Math.min(110, x1 - x0), bx = Math.round((x0 + x1 - bw) / 2), xc = bx + bw + 24, xr = xc + 26;
      s += K.wire([[inn.x, YG], [bx, YG]]) + inn.s + out.s;
      if (c) {
        s += K.wire([[bx + bw, YG], [xc - 3, YG]]) + G.capacitor(xc, YG, true) + K.wire([[xc + 3, YG], [out.x, YG]]) + T(xc, YG - 16, K.farads(c.c_uF * 1e-6, 2), { anchor: 'middle' });
        if (c.rg_ohm) s += K.wire([[xr, YG], [xr, YG + 16]]) + G.resistor(xr, YG + 30) + K.dot(xr, YG) + K.wire([[xr, YG + 44], [xr, YG + 56]]) + G.ground(xr, YG + 56) + T(xr + 12, YG + 34, rl);
      } else s += K.wire([[bx + bw, YG], [out.x, YG]]);
      s += G.board(bx, YG - 32, bw, 64) + T(bx + bw / 2, YG - 8, 'follower', { anchor: 'middle', cls: 't-strong' }) +
        T(bx + bw / 2, YG + 8, rec.device || 'MOSFET', { anchor: 'middle', cls: 't-faint', size: 10 }) + T(bx + bw / 2, YG + 22, K.amps(st.ia || 0), { anchor: 'middle', cls: 't-faint', size: 10 });
      var rr = rail(cell, 0, cell.w, railV); s += rr.s;
      s += head(rec.label || 'Follower', 'gain ' + K.sig(st.gain != null ? st.gain : 0.98, 2) + ' ×, out ' + K.ohms(st.rout || 0, 2) + (assumedIn(rec.use) ? ', assumed' : ''));
      s += K.flow([[inn.x, YG], [bx, YG]], 'sig', 40) + K.flow([[bx + bw, YG], [out.x, YG]], 'sig', 40);
      if (rr.x1 > rr.x0) s += K.flow([[rr.x1, YR], [rr.x0, YR]], 'dc', 14 + ctx.res.current * 1500);
      s += scopeStrip(cell, cell.c.net, nodes['out' + i], 'sc-o' + i, false);
      return s;
    }

    // a valve cell carries the rail across when a load to its right feeds from it
    function drawRailThrough(cell) {
      if (cell.i < firstRailCell) return '';
      var rr = rail(cell, 0, cell.w, railV);
      return rr.s + (rr.x1 > rr.x0 ? K.flow([[rr.x1, YR], [rr.x0, YR]], 'dc', 14 + ctx.res.current * 1500) : '');
    }

    // ---------------------------------------------------------------- the load at the output
    function drawOut(cell) {
      var W = cell.w, d = ctx.design, xj = Math.round(W * 0.42), xl = Math.round(W * 0.72), s = '', inn = inPort(cell, YG);
      s += K.wire([[inn.x, YG], [xj - 7, YG]]) + inn.s + K.wire([[xj + 7, YG], [xl, YG], [xl, YG + 26]]) + K.wire([[xl, YG + 54], [xl, YG + 70]]);
      s += G.jack(xj, YG) + G.resistor(xl, YG + 40) + G.ground(xl, YG + 70);
      var what = d.type === 'power' ? 'speaker' : d.type === 'headphone' ? 'headphones' : 'next amplifier';
      s += T(xj, YG - 16, ctx.tap ? ctx.tap + ' Ω jack' : 'out', { anchor: 'middle' }) + T(xl - 12, YG + 44, K.ohms(ctx.chain.load.ohms, 3), { anchor: 'end', cls: 't-strong' });
      s += K.flow([[inn.x, YG], [xj - 7, YG]], 'sig', 40) + K.flow([[xj + 7, YG], [xl, YG], [xl, YG + 26]], 'sig', 40);
      s += head('Load', what);
      if (!cell.first) { s += K.wire([[0, YR], [12, YR]], hvCls(railV)) + G.flag(12, YR, 'supply', 1); }
      var dist = ctx.tr.dist;
      s += T(16, YS, 'distortion', { cls: 't-strong' }) + T(16, YS + 18, 'H2 ' + K.pct(dist.h2, 2), { cls: 't-brass' }) + T(16, YS + 34, 'H3 ' + K.pct(dist.h3, 2)) + T(16, YS + 50, 'THD ' + K.pct(dist.thd, 2), { cls: 't-faint' });
      return s;
    }

    // ---------------------------------------------------------------- assemble
    function draw(W) {
      paintList = [];
      cells = cellsOf(ctx);
      // the rail starts at the first plate load and runs to the right edge
      firstRailCell = 0; for (var q = 0; q < cells.length; q++) if (cells[q].kind === 'load' && !ownRail(cells[q].stage)) { firstRailCell = q; break; }
      railV = Math.max.apply(null, ctx.res.stages.map(function (x, k) { return ownRail(k) ? 0 : x.supply || 0; }).concat([0]));
      var lay = layout(cells, W), s = '';
      lay.cells.forEach(function (cell) {
        var k = cell.c.kind, body;
        cellW = cell.w;
        if (k === 'source') body = drawSource(cell);
        else if (k === 'valve') body = (cell.i > firstRailCell ? drawRailThrough(cell) : '') + drawValve(cell);
        else if (k === 'load') body = drawLoad(cell);
        else if (k === 'para') body = drawPara(cell);
        else if (k === 'follower') body = drawFollower(cell);
        else body = drawOut(cell);
        var sel = ctx.sel != null && ctx.sel === cell.c.key;
        var label = cellLabel(cell);
        s += '<g class="cell' + (sel ? ' sel' : '') + '" data-key="' + cell.c.key + '" transform="translate(' + cell.x + ' ' + cell.y + ')"' +
          (ctx.onCell ? ' tabindex="0" role="button" aria-label="' + K.esc(label) + '"' : '') + '>' +
          (cell.i % 2 ? '' : '<rect class="cellbg" x="0" y="0" width="' + cell.w + '" height="' + H + '"/>') +
          '<rect class="cellsel" x="1" y="1" width="' + (cell.w - 2) + '" height="' + (H - 2) + '" rx="4"/>' + body + '</g>';
      });
      return { h: lay.h, svg: s, label: 'Schematic of ' + ctx.design.name + ', one channel: ' + lay.cells.map(cellLabel).join('; '),
               after: function (e) {
                 e.firstChild.setAttribute('class', 'mode-' + (ctx.mode || 'sig'));
                 if (ctx.onCell) bind(e);
                 paint(K.clock.phase);
               } };
    }

    function cellLabel(cell) {
      var c = cell.c, i = c.stage;
      if (c.kind === 'source') return 'input' + (c.mod && ctx.modules && ctx.modules[c.mod] ? ': ' + ctx.modules[c.mod].name + (ctx.onCell && ctx.cellOpens ? ' (opens the module)' : '') : '');
      if (c.kind === 'out') return 'load, ' + K.ohms(ctx.chain.load.ohms, 3);
      var st = ctx.chain.stages[i], rec = ctx.design.stages[i];
      var mod = c.mod && ctx.modules && ctx.modules[c.mod], opens = mod && ctx.onCell && ctx.cellOpens ? ' (opens the module)' : '';
      if (c.kind === 'follower') return (rec.label || 'follower') + ', gain ' + K.sig(st.gain != null ? st.gain : 0.98, 2) + (rec.couple && rec.couple.c_uF ? ', then ' + K.farads(rec.couple.c_uF * 1e-6, 2) : '') + opens;
      if (c.kind === 'valve') return (rec.label || 'stage') + ': ' + short(ctx.tubes[st.tubeId].name) + ', ' + K.sig(st.va, 3) + ' V, ' + K.amps(st.ia) + ', gain ' + K.sig(Math.abs(ctx.res.stages[i].gain), 3);
      if (c.kind === 'para') return (rec.label || 'stage') + ' coupling: ' + (mod ? mod.name : 'parafeed') + opens;
      return (rec.label || 'stage') + ' load: ' + (mod ? mod.name : st.load.kind) + opens;
    }

    function bind(e) {
      Array.prototype.forEach.call(e.querySelectorAll('g.cell'), function (g) {
        var go = function () {
          var key = g.getAttribute('data-key'), c = cells.filter(function (x) { return x.key === key; })[0];
          if (c) ctx.onCell(c);
        };
        g.addEventListener('click', go);
        g.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
        if (ctx.onHover) {
          var on = function () { var key = g.getAttribute('data-key'); ctx.onHover(cells.filter(function (x) { return x.key === key; })[0] || null); };
          var off = function () { ctx.onHover(null); };
          g.addEventListener('pointerenter', on); g.addEventListener('focus', on);
          g.addEventListener('pointerleave', off); g.addEventListener('blur', off);
        }
      });
    }

    function paint(ph) {
      for (var i = 0; i < paintList.length; i++) paintList[i](ph);
      ctx.chain.stages.forEach(function (s, i) {
        var env = document.getElementById('env' + i);
        if (env) env.style.stroke = hotStage(i) ? C.hot : '';
      });
    }

    computeNodes();
    fig = K.fit(el, draw);
    K.clock.on(paint);
    return {
      update: function (c) { ctx = c; computeNodes(); fig.redraw(); },
      mode: function (m) { ctx.mode = m; var svg = el.querySelector('svg'); if (svg) svg.setAttribute('class', 'mode-' + m); }
    };
  };
})(typeof self !== 'undefined' ? self : this);
