/* SET amp designs: the bench. Start from a design (or a valve), change valves, operating points and loads;
   the drawing, curves and numbers follow every change, and the address keeps the exact setup. Code licence: MIT. */
(function (root) {
  'use strict';
  var App = root.App, K = root.Kit, B = root.Bench, Ds = root.Designs, V = root.Views, D = App.D, esc = K.esc, f = App.f, auto = App.auto;
  var bs = null, timer = null, views = {};

  function encodeSpec(o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function decodeSpec(t) { var s = t.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return JSON.parse(decodeURIComponent(escape(atob(s)))); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function specFromDesign(d) { return { from: d.id, name: d.name, type: d.type, stages: clone(d.stages), load: clone(d.load), tap: null, input: d.input ? clone(d.input) : '' }; }
  function defaultLevel(type) { return type === 'power' ? { value: 1, unit: 'W' } : type === 'headphone' ? { value: 0.2, unit: 'V' } : { value: 1, unit: 'V' }; }
  function fitPoint(t) { var pts = t.datasheet.points || []; return pts.filter(function (p) { return p.use === 'fit' && p.va && p.ia_mA; })[0] || pts.filter(function (p) { return p.va && p.ia_mA; })[0]; }
  function specFromTube(t) {
    var pt = fitPoint(t), power = (t.limits.pa_w || 0) >= 5, ra = pt && pt.ra ? pt.ra : 2000;
    var rl = power ? Math.max(2 * ra, 1500) : 0;
    return { from: null, name: 'New: ' + App.short(t.name), type: power ? 'power' : 'preamp', tap: null, input: '',
      stages: [{ label: App.short(t.name), tube: t.id, va_v: pt ? pt.va : 200, ia_mA: pt ? pt.ia_mA : 10, cathode: { kind: power ? 'fixed' : 'bypassed' },
        load: power ? { kind: 'transformer', ratio: Math.round(10 * Math.sqrt(rl / 8)) / 10, rp_ohm: 0, rs_ohm: 0, lp_h: 20 } : { kind: 'resistor', r_ohm: Math.round(4 * ra / 1000) * 1000 || 47000 } }],
      load: { ohms: power ? 8 : 100000 } };
  }
  function save() { var url = '#/bench?s=' + encodeSpec(bs); if (history.replaceState) history.replaceState(null, '', url); }

  App.page('bench', function (main, params) {
    App.title = 'Bench';
    var st = null;
    if (params.s) { try { st = decodeSpec(params.s); } catch (e) { st = null; } }
    if (!st && params.t && App.tubes[params.t]) { var sp = specFromTube(App.tubes[params.t]); st = { spec: sp, sel: 0, level: defaultLevel(sp.type) }; }
    if (!st) { var d = App.designs[params.d] || App.designs['plinth-45'] || D.designs[0], sp2 = specFromDesign(d); st = { spec: sp2, sel: App.lastTriode(sp2), level: defaultLevel(d.type) }; }
    bs = st; views = {};
    render(main);
  });

  function render(main) {
    var opts = D.designs.map(function (d) { return '<option value="' + esc(d.id) + '"' + (bs.spec.from === d.id ? ' selected' : '') + '>' + esc(d.name) + '</option>'; }).join('');
    main.innerHTML = '<div><p class="kicker">Bench</p><h1>Bench</h1><p class="lede">Start from a design, then change valves, operating points and loads. The drawing, the curves and the numbers follow every change, and the address keeps this exact setup.</p></div>' +
      '<div class="controls"><label class="f grow">Start from<select id="b-from">' + (bs.spec.from ? '' : '<option value="" selected>' + esc(bs.spec.name || 'this setup') + '</option>') + opts + '</select></label>' +
        '<div class="btns"><button type="button" class="btn" id="b-addfront">Add a stage in front</button><button type="button" class="btn" id="b-addfol">Add a follower before the last stage</button></div></div>' +
      '<div class="fig panel" id="b-sch"></div><div id="b-tr"></div>' +
      '<section><h2>Stages</h2><div class="rows" id="b-stages"></div></section>' +
      '<div class="controls" id="b-load"></div>' +
      '<div id="b-out"></div>' +
      '<section class="sec" id="b-curves"><h2>Curves</h2><div id="b-cv"></div></section>' +
      '<section class="sec" id="b-ops"><h2>Operating points</h2><p class="note" id="b-opsnote"></p><div class="btns"><button type="button" class="btn primary" id="b-rec">Suggest operating points</button></div><div id="b-map"></div></section>';
    K.transport(document.getElementById('b-tr'), 'Position in the cycle');
    editor(); loadRow(); compute();
    document.getElementById('b-from').addEventListener('change', function (ev) {
      var d = App.designs[ev.target.value]; if (!d) return; var spec = specFromDesign(d);
      bs = { spec: spec, sel: App.lastTriode(spec), level: defaultLevel(d.type) }; save(); views = {}; K.reset(); render(main);
    });
    document.getElementById('b-addfront').addEventListener('click', function () {
      var first = bs.spec.stages[0], t = App.tubes['d3a'] || D.tubes[0], pt = fitPoint(t);
      bs.spec.stages.unshift({ label: 'New stage', tube: t.id, va_v: pt.va, ia_mA: pt.ia_mA, cathode: { kind: 'bypassed' }, load: { kind: 'resistor', r_ohm: 47000 }, couple: { c_uF: 0.47, rg_ohm: 220000 } });
      if (first && first.kind !== 'follower' && first.rin_ohm == null) first.rin_ohm = 220000;
      bs.sel = 0; bs.spec.from = null; changed(true);
    });
    document.getElementById('b-addfol').addEventListener('click', function () {
      var at = Math.max(0, bs.spec.stages.length - 1);
      bs.spec.stages.splice(at, 0, { label: 'Follower', kind: 'follower', gain: 0.98, rout_ohm: 100, rin_ohm: 1e6, ia_mA: 10 });
      if (bs.sel >= at) bs.sel++;
      bs.spec.from = null; changed(true);
    });
    document.getElementById('b-rec').addEventListener('click', suggest);
  }
  function changed(structural) {
    if (views.map) { views.map.stop(); views.map = null; document.getElementById('b-map').innerHTML = ''; }
    save();
    if (structural) editor();
    clearTimeout(timer);
    timer = setTimeout(compute, structural ? 0 : 140);
  }

  // ------------------------------------------------------------------ the stage editor
  function num(k, v, label) { return '<label class="f">' + esc(label) + '<input type="number" step="any" data-k="' + k + '" value="' + (v == null ? '' : esc(v)) + '"></label>'; }
  function sel(k, v, label, options) { return '<label class="f">' + esc(label) + '<select data-k="' + k + '">' + options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>'; }
  function editor() {
    var box = document.getElementById('b-stages'), tubeOpts = D.tubes.slice().sort(function (a, b) { return App.short(a.name).localeCompare(App.short(b.name), 'en', { numeric: true }); }).map(function (t) { return [t.id, App.short(t.name)]; });
    box.innerHTML = bs.spec.stages.map(function (s, i) {
      var head = '<div class="hd"><b>' + esc(s.label || 'Stage ' + (i + 1)) + '</b><span class="btns">' +
        (s.kind === 'follower' ? '' : '<button type="button" class="btn small" data-act="sel" data-i="' + i + '"' + (bs.sel === i ? ' aria-pressed="true"' : '') + '>' + (bs.sel === i ? 'showing its curves' : 'show its curves') + '</button>') +
        (bs.spec.stages.length > 1 ? '<button type="button" class="btn small" data-act="rm" data-i="' + i + '" aria-label="Remove ' + esc(s.label || 'this stage') + '">remove</button>' : '') + '</span></div>';
      var g;
      if (s.kind === 'follower') g = num('gain', s.gain, 'Gain') + num('rout_ohm', s.rout_ohm, 'Out, Ω') + num('rin_ohm', s.rin_ohm, 'In, Ω') + num('ia_mA', s.ia_mA, 'Current, mA');
      else {
        var L = s.load || {};
        g = sel('tube', s.tube, 'Valve', tubeOpts) +
          sel('cathode.kind', (s.cathode || {}).kind || 'bypassed', 'Cathode', [['bypassed', 'bypassed'], ['unbypassed', 'unbypassed'], ['fixed', 'fixed bias'], ['filament-bias', 'filament bias'], ['diodes', 'diodes'], ['led', 'LED']]) +
          num('va_v', s.va_v, 'Plate, V') + num('ia_mA', s.ia_mA, 'Current, mA') +
          sel('load.kind', L.kind, 'Plate load', [['transformer', 'transformer'], ['resistor', 'resistor'], ['ccs', 'constant current'], ['mu-follower', 'gyrator / mu-follower'], ['choke', 'choke']]);
        if (L.kind === 'transformer') {
          if (L.taps) g += sel('load.tap', L.tap, 'Tap', L.taps.map(function (t) { return [t.id, t.label]; })); else g += num('load.ratio', L.ratio, 'Ratio n : 1');
          g += num('load.rp_ohm', L.rp_ohm, 'Primary, Ω') + (L.taps ? '' : num('load.rs_ohm', L.rs_ohm, 'Secondary, Ω')) + num('load.lp_h', L.lp_h, 'Primary, H') + num('load.damping_ohm', L.damping_ohm, 'Across secondary, Ω');
        } else if (L.kind === 'resistor') g += num('load.r_ohm', L.r_ohm, 'Resistor, Ω');
        else if (L.kind === 'ccs') g += num('load.r_dyn_ohm', L.r_dyn_ohm, 'Dynamic, Ω');
        else if (L.kind === 'mu-follower') g += num('load.r_dyn_ohm', L.r_dyn_ohm, 'Dynamic, Ω') + num('load.rout_ohm', L.rout_ohm, 'Out, Ω');
        else if (L.kind === 'choke') g += num('load.l_h', L.l_h, 'Choke, H');
        if (i < bs.spec.stages.length - 1 && bs.spec.stages[i + 1].kind !== 'follower' && L.kind !== 'transformer' && L.kind !== 'mu-follower')
          g += num('couple.c_uF', (s.couple || {}).c_uF, 'Coupling, µF') + num('couple.rg_ohm', (s.couple || {}).rg_ohm, 'Next grid leak, Ω');
      }
      return '<div class="edit" data-i="' + i + '">' + head + '<div class="grid">' + g + '</div><p class="note" id="b-sub-' + i + '"></p></div>';
    }).join('');
    box.oninput = onEdit; box.onchange = onEdit;
    box.onclick = function (ev) {
      var b = ev.target.closest('button[data-act]'); if (!b) return;
      var i = +b.dataset.i;
      if (b.dataset.act === 'rm') { bs.spec.stages.splice(i, 1); bs.sel = Math.min(bs.sel, bs.spec.stages.length - 1); if (bs.spec.stages[bs.sel].kind === 'follower') bs.sel = App.lastTriode(bs.spec); bs.spec.from = null; }
      else bs.sel = i;
      changed(true);
    };
  }
  function onEdit(ev) {
    var el = ev.target, k = el.dataset && el.dataset.k; if (!k) return;
    var card = el.closest('.edit'), i = +card.dataset.i, s = bs.spec.stages[i], structural = el.tagName === 'SELECT';
    if (ev.type === 'input' && structural) return;
    var v = structural ? el.value : (el.value === '' ? null : +el.value);
    if (k === 'tube') { s.tube = v; var pt = fitPoint(App.tubes[v]); if (pt) { s.va_v = pt.va; s.ia_mA = pt.ia_mA; } }
    else if (k === 'load.kind') {
      var defs = { transformer: { ratio: 1, rp_ohm: 0, rs_ohm: 0, lp_h: 50 }, resistor: { r_ohm: 47000 }, ccs: { r_dyn_ohm: 1e6 }, 'mu-follower': { r_dyn_ohm: 1e6, rout_ohm: 100 }, choke: { l_h: 100 } };
      s.load = Object.assign({ kind: v }, defs[v]);
    } else setPath(s, k, v);
    bs.spec.from = null;
    changed(structural);
  }
  function setPath(o, k, v) { var ks = k.split('.'), x = o; for (var j = 0; j < ks.length - 1; j++) { if (x[ks[j]] == null) x[ks[j]] = {}; x = x[ks[j]]; } x[ks[ks.length - 1]] = v; }

  function loadRow() {
    var box = document.getElementById('b-load');
    var presets = [[38, '38 Ω headphones'], [32, '32 Ω headphones'], [300, '300 Ω headphones'], [8, '8 Ω speaker'], [4, '4 Ω speaker'], [47000, '47 kΩ amplifier input'], [100000, '100 kΩ amplifier input']];
    box.innerHTML = '<label class="f grow">Load, Ω<input type="number" id="b-ohms" step="any" value="' + esc(bs.spec.load.ohms) + '"></label>' +
      '<label class="f grow">Common loads<select id="b-preset"><option value="">choose</option>' + presets.map(function (p) { return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="f grow">Distortion at<input type="number" id="b-level" step="any" value="' + esc(bs.level.value) + '"></label>' +
      '<label class="f grow">Unit<select id="b-unit"><option value="W"' + (bs.level.unit === 'W' ? ' selected' : '') + '>W into the load</option><option value="V"' + (bs.level.unit === 'V' ? ' selected' : '') + '>V rms at the load</option></select></label>';
    document.getElementById('b-ohms').addEventListener('input', function (e) { var v = +e.target.value; if (v > 0) { bs.spec.load.ohms = v; changed(false); } });
    document.getElementById('b-preset').addEventListener('change', function (e) { if (!e.target.value) return; bs.spec.load.ohms = +e.target.value; document.getElementById('b-ohms').value = e.target.value; changed(false); });
    document.getElementById('b-level').addEventListener('input', function (e) { var v = +e.target.value; if (v > 0) { bs.level.value = v; changed(false); } });
    document.getElementById('b-unit').addEventListener('change', function (e) { bs.level.unit = e.target.value; changed(false); });
  }

  // ------------------------------------------------------------------ results
  var last = null;
  function compute() {
    var out = document.getElementById('b-out'); if (!out) return;
    var ch, r;
    try { ch = Ds.toChain(bs.spec, App.tubes, bs.spec.tap ? { tap: bs.spec.tap } : {}); r = B.evaluate(ch); }
    catch (e) { out.innerHTML = '<div class="err">' + esc(e.message) + '. Change the plate voltage or current.</div>'; return; }
    var zl = ch.load.ohms, vout = bs.level.unit === 'W' ? Math.sqrt(bs.level.value * zl) : bs.level.value, dl = B.distortionAt(ch, vout, 128);
    r.stages.forEach(function (x, i) {
      var el = document.getElementById('b-sub-' + i); if (!el) return;
      if (x.kind === 'follower') { el.textContent = 'gain ' + f(x.gain, 2) + ', out ' + K.ohms(x.zout, 3); return; }
      var paPct = x.paLimit ? x.pa / x.paLimit : null;
      el.innerHTML = 'bias ' + f(x.vg, Math.abs(x.vg) < 10 ? 2 : 1) + ' V · ra ' + esc(K.ohms(x.ra, 3)) + ' · µ ' + f(x.mu, 1) + ' · gain ' + f(Math.abs(x.gain), 2) + ' · <span class="' + (paPct > 1 ? 'differs' : '') + '">' + f(x.pa, 2) + ' W' + (paPct ? ', ' + f(100 * paPct, 0) + ' % of its rating' : '') + '</span>';
    });
    var lvl = bs.level.unit === 'W' ? App.watts(bs.level.value).join(' ') : K.volts(bs.level.value, 3) + ' rms', w = App.watts(r.maxOut.p);
    out.innerHTML = '<div class="stats">' +
      App.stat(f(r.gain, 2), '×', 'gain', f(r.gainDb, 1) + ' dB') + App.stat(w[0], w[1], 'max before clipping', K.volts(r.maxOut.vrms, 3) + ' rms, THD ' + App.pct(r.maxOut.thd) + ' %') +
      App.stat(auto(r.zout), 'Ω', 'output impedance', 'damping ' + f(zl / r.zout, 1)) + App.stat(r.lf ? f(r.lf, 1) : '–', 'Hz', 'low −3 dB', '') +
      App.stat(App.pct(dl.thd), '%', 'THD at ' + lvl, 'H2 ' + App.pct(dl.h2) + ' · H3 ' + App.pct(dl.h3) + ' %' + (dl.clipped ? ' · clips' : ''), dl.clipped ? 'limit' : '') +
      App.stat(f(r.current * 1000, 0), 'mA', 'per channel', 'through all stages') + '</div>' +
      '<p class="limit' + (dl.clipped ? ' at' : '') + '">Limit: ' + App.limitSentence(ch, r) + '</p>' + App.stageTable(bs.spec, ch, r);
    // the drawing and the curves, at the level asked for
    var si = bs.sel; if (!ch.stages[si] || ch.stages[si].kind !== 'triode') si = App.lastTriode(bs.spec);
    var tr = B.trace(ch, dl.vinPk, 128), lim = r.maxIn.limit;
    var ctx = { design: { name: bs.spec.name || 'this setup', type: bs.spec.type || 'headphone', stages: bs.spec.stages, load: bs.spec.load, parts: [], input: bs.spec.input || '' },
      chain: ch, res: r, tr: tr, atLimit: dl.clipped, tubes: App.tubes, parts: App.parts, mode: 'sig', tap: bs.spec.tap, sel: 'stage' + si,
      onCell: function (c) { if (c.stage != null && ch.stages[c.stage].kind === 'triode') { bs.sel = c.stage; changed(true); } },
      si: si, tube: App.tubes[ch.stages[si].tubeId], rec: bs.spec.stages[si], limitWhy: lim && lim.why, limitStage: lim && lim.stage,
      tubeName: function (i) { return App.tubeShort(ch.stages[i].tubeId); } };
    if (!views.sch) views.sch = V.schematic(document.getElementById('b-sch'), ctx); else views.sch.update(ctx);
    if (!views.cv) views.cv = V.curves(document.getElementById('b-cv'), ctx); else views.cv.update(ctx);
    var cs = ch.stages[si], isOut = si === App.lastTriode(bs.spec);
    document.getElementById('b-opsnote').textContent = 'Sweeps the ' + App.tubeShort(cs.tubeId) + '\'s plate voltage and current within 85 % of its plate rating, for this stage\'s load, and maps ' +
      (isOut ? 'power before clipping' : 'plate swing before clipping') + ' against distortion at this stage\'s present level.';
    last = { ch: ch, r: r, dl: dl, si: si, isOut: isOut };
  }

  function suggest() {
    if (!last) return;
    var ch = last.ch, si = last.si, cs = ch.stages[si], t = App.tubes[cs.tubeId];
    var a = last.dl.alone.filter(function (x) { return x.stage === si; })[0];
    var vplate = a ? a.vinPk * cs.small.mu * cs.R / (cs.small.ra + cs.R + (cs.small.mu + 1) * (cs.rk_ac || 0)) : 0;
    var o = { R: cs.R, rk_ac: cs.rk_ac || 0, refPower: vplate > 0 ? vplate * vplate / (2 * cs.R) : null, steps: 13, derate: 0.85, minBias: cs.small.mu > 20 ? 0.5 : 1 };
    if (views.map) views.map.stop();
    views.map = V.opmap(document.getElementById('b-map'), { tube: t, opts: o, current: B.candidateAt(t, t.model, cs.va, cs.ia, o), isOut: last.isOut,
      onPick: function (c) { var s = bs.spec.stages[si]; s.va_v = Math.round(c.va); s.ia_mA = Math.round(c.ia * 10000) / 10; bs.spec.from = null; changed(true); } });
  }
})(typeof self !== 'undefined' ? self : this);
