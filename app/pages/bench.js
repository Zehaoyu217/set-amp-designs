/* SET amp designs: the bench (SPEC 2.2, D9; PLAN Phase 5). A working copy of a design, a chain built from a blank
   start, or one built round a module. Click a cell of the circuit (or its chip) to change that module's numbers or
   swap it for a module with the same ports; every change re-runs the bench. Up to three variants (A, B, C) are
   compared figure by figure and overlaid on the curves, and the address carries all of them. The parts list
   comes by module, as CSV too; a setup can be kept in this browser, exported as a record and imported again.
   Needs work.js. Code licence: MIT. */
(function (root) {
  'use strict';
  var App = root.App, K = root.Kit, B = root.Bench, Ds = root.Designs, Ms = root.Modules, W = root.Work, V = root.Views, D = App.D, esc = K.esc, f = App.f;
  var KEPT = 'set-amp-designs.kept', LETTERS = ['A', 'B', 'C'];
  var LOADS = [[8, '8 Ω speaker'], [4, '4 Ω speaker'], [16, '16 Ω speaker'], [32, '32 Ω headphones'], [300, '300 Ω headphones'], [600, '600 Ω headphones']];
  var PRESETS = [[38, '38 Ω headphones'], [32, '32 Ω headphones'], [300, '300 Ω headphones'], [600, '600 Ω headphones'], [8, '8 Ω speaker'], [4, '4 Ω speaker'], [47000, '47 kΩ amplifier input'], [100000, '100 kΩ amplifier input']];
  var env = { tubes: App.tubes, modules: App.modules, parts: App.parts };
  var main = null, st = null, wiz = null, views = {}, cache = {}, E = null, frame = 0, numTimer = 0, mapSig = null, note = '', refMemo = {};

  // ------------------------------------------------------------------ state
  function cur() { return st.variants[st.cur]; }
  function levelFor(type) { return type === 'power' ? { value: 1, unit: 'W' } : type === 'headphone' ? { value: 0.2, unit: 'V' } : { value: 1, unit: 'V' }; }
  function lastTube(rec) { for (var i = rec.stages.length - 1; i >= 0; i--) if (rec.stages[i].tube) return i; return 0; }
  function tubeStages(rec) { var o = []; rec.stages.forEach(function (s, i) { if (s.tube) o.push(i); }); return o; }
  function stageName(rec, i) { var s = rec.stages[i]; return s ? s.label || 'Stage ' + (i + 1) : ''; }
  function one(rec, name) { var L = lastTube(rec); return { variants: [{ name: name || rec.name || 'This setup', rec: rec }], cur: 0, level: levelFor(rec.type), slot: 'stage' + L, si: L }; }
  function isOutput(t) { return W.outputValves(App.tubes).indexOf(t) >= 0; }
  function save() { if (st && history.replaceState) history.replaceState(null, '', '#/bench?s=' + W.encode(W.pack(st, App.raw))); }
  function link() { return location.href; }

  App.page('bench', function (m, params) {
    main = m; App.title = 'Bench'; views = {}; cache = {}; E = null; st = null; wiz = null; mapSig = null; note = '';
    if (params.s) { try { st = W.unpack(W.decode(params.s), App.raw); } catch (e) { st = null; } if (!st) note = 'The address held a bench setup this version cannot read, so the bench opened Plinth 45.'; }
    if (!st && params.t && App.tubes[params.t]) { var t = App.tubes[params.t]; if (isOutput(t)) wiz = { tube: t, module: null }; else if (W.restPoint(t)) st = one(W.lineStage(t, App.modules)); }
    if (!st && !wiz && params.m && App.modules[params.m]) wiz = { tube: null, module: App.modules[params.m] };
    if (!st && !wiz && params.blank != null) wiz = { tube: null, module: null };
    if (!st && !wiz) { var d = App.raw[params.d] || App.raw['plinth-45'] || App.raw[D.designs[0].id]; st = one(W.fromDesign(d), d.name); }
    if (wiz) wizard(); else render();
  });

  // ------------------------------------------------------------------ evaluation, cached per record and level
  function keyOf(rec) { return JSON.stringify(rec) + '|' + st.level.value + st.level.unit; }
  function evalOf(rec) {
    var k = keyOf(rec);
    if (!cache[k]) { try { cache[k] = W.evaluate(rec, env, st.level); } catch (e) { cache[k] = { error: e.message }; } }
    return cache[k];
  }
  function evalAll() {
    var keep = {}, evs = st.variants.map(function (v) { keep[keyOf(v.rec)] = true; return evalOf(v.rec); });
    Object.keys(cache).forEach(function (k) { if (!keep[k]) delete cache[k]; });
    return evs;
  }
  function refIndex() { return st.variants.length < 2 ? -1 : st.cur === 0 ? 1 : 0; }

  // ------------------------------------------------------------------ the page
  function render() {
    var v = cur(), rec = v.rec, designs = Object.keys(App.raw).map(function (k) { return App.raw[k]; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (views.map) views.map.stop();
    K.reset(); views = {}; mapSig = null;
    main.innerHTML =
      '<div><p class="kicker" id="b-kick"></p><h1 id="b-h1"></h1><p class="lede" id="b-lede"></p></div>' +
      (note ? '<p class="err">' + esc(note) + '</p>' : '') +
      '<div class="controls">' +
        '<label class="f grow">Start again from<select id="b-from"><option value="" selected>' + esc('this setup') + '</option>' +
          designs.map(function (d) { return '<option value="d:' + esc(d.id) + '">' + esc(d.name) + '</option>'; }).join('') +
          '<option value="blank">a blank chain: choose an output valve</option></select></label>' +
        '<div class="vbar">' + App.seg('b-var', 'Variant', st.variants.map(function (x, i) { return [i, LETTERS[i]]; }), st.cur) +
          '<div class="btns">' + (st.variants.length < 3 ? '<button type="button" class="btn" id="b-keep">Keep a copy as ' + LETTERS[st.variants.length] + '</button>' : '') +
          (st.variants.length > 1 ? '<button type="button" class="btn" id="b-drop">Remove ' + LETTERS[st.cur] + '</button>' : '') + '</div></div>' +
      '</div>' +
      '<div id="b-safety"></div>' +
      App.secnav([['circuit', 'Circuit'], ['curves', 'Curves'], ['ops', 'Operating point'], ['supply', 'Supply'], ['parts', 'Parts'], ['files', 'Keep and share']]) +
      '<div id="b-res" class="stack" aria-live="polite"></div>' +
      '<p class="limit" id="b-limit"></p>' +
      '<section class="sec" id="circuit"><h2>Circuit</h2>' +
        '<div class="controls"><label class="f grow">Distortion at<input type="number" id="b-level" step="any" min="0" value="' + esc(st.level.value) + '"></label>' +
          App.seg('b-unit', 'Unit', [['W', 'W into the load'], ['V', 'V rms at the load']], st.level.unit) + '</div>' +
        '<div class="fig panel" id="b-sch"></div><div id="b-tr"></div>' +
        '<div class="btns chips" id="b-chips" role="group" aria-label="Parts of the chain to change"></div>' +
        '<div class="slotp" id="b-panel"></div>' +
      '</section>' +
      '<section class="sec" id="curves"><h2>Curves</h2><div class="controls" id="b-stagesel"></div><div id="b-cv"></div></section>' +
      '<section class="sec" id="ops"><h2>Operating point</h2><p class="note" id="b-opsnote"></p>' +
        '<div class="btns"><button type="button" class="btn primary" id="b-rec"></button></div><div id="b-map" class="stack"></div></section>' +
      '<section class="sec" id="supply"><h2>Supply</h2><div id="b-supply" class="stack"></div></section>' +
      '<section class="sec" id="parts"><h2>Parts</h2><div id="b-parts" class="stack"></div>' +
        '<div class="btns"><button type="button" class="btn" id="b-csv">Download the list as CSV</button></div></section>' +
      '<section class="sec" id="files"><h2>Keep and share</h2>' +
        '<div class="controls"><label class="f grow">Name of variant ' + LETTERS[st.cur] + '<input type="text" id="b-name" value="' + esc(v.name) + '"></label>' +
          '<div class="btns"><button type="button" class="btn" id="b-keepb">Keep in this browser</button><button type="button" class="btn" id="b-export">Export the record</button><button type="button" class="btn" id="b-spice">Export a netlist (SPICE)</button>' +
          '<label class="btn" for="b-import">Import a record</label><button type="button" class="btn" id="b-copy">Copy the link</button></div></div>' +
        '<input type="file" id="b-import" class="sr" accept=".json,application/json">' +
        '<p class="note" id="b-filenote" aria-live="polite">The address holds every variant: send it, and it opens as you see it. Keep stores this setup in this browser only; export saves variant ' + LETTERS[st.cur] + ' as a design record (format 2) that import reads back. The netlist is the chain for ngspice or LTspice, with the bench\'s figures at this level in its first lines to check the simulator against.</p>' +
        '<div id="b-kept" class="stack"></div>' +
      '</section>';
    K.transport(document.getElementById('b-tr'), 'Position in the cycle');
    App.wireSecnav(main);
    wire();
    refresh({ panel: true, chips: true });
    keptList();
  }

  // what differs from the design it came from, by part of the chain: "the output's bias, the load"
  function changedWords(base, rec) {
    var out = [], add = function (w) { if (out.indexOf(w) < 0) out.push(w); };
    W.diff(base, rec).forEach(function (op) {
      var p = op[0], i = p[1];
      if (p[0] === 'stages') {
        if (p.length < 3 || base.stages.length !== rec.stages.length) { add('the stages'); return; }
        var nm = stageName(rec, i).toLowerCase(), k = p[2];
        add(k === 'va_v' || k === 'ia_mA' ? 'the ' + nm + '\'s operating point' : k === 'tube' ? 'the ' + nm + ' valve' : ['bias', 'load', 'screen', 'couple'].indexOf(k) >= 0 ? 'the ' + nm + '\'s ' + ({ bias: 'bias', load: 'plate load', screen: 'screen', couple: 'coupling' })[k] : 'the ' + nm + ' stage');
      } else if (p[0] === 'supplies') add(p.length > 1 && rec.supplies && rec.supplies[i] && base.supplies && base.supplies.length === rec.supplies.length ? 'the ' + rec.supplies[i].rail + ' supply' : 'the supplies');
      else if (p[0] === 'load') add('the load');
      else if (p[0] === 'input') add('the input');
      else if (p[0] !== 'name') add('the ' + p[0]);
    });
    return out;
  }
  function header() {
    var v = cur(), rec = v.rec, d = rec.from && App.raw[rec.from], ch = d ? changedWords(W.fromDesign(d), rec) : [];
    document.getElementById('b-kick').textContent = 'Bench' + (st.variants.length > 1 ? ', variant ' + LETTERS[st.cur] + ' of ' + st.variants.length : '');
    document.getElementById('b-h1').textContent = v.name;
    document.getElementById('b-lede').innerHTML = (d ? 'A working copy of ' + App.link('#/design/' + d.id, d.name) + (ch.length ? '; changed here: ' + esc(ch.slice(0, 4).join(', ') + (ch.length > 4 ? ' and ' + (ch.length - 4) + ' more' : '')) : ', as recorded') + '. '
                                                     : 'A chain built on the bench. ') +
      'Click a part of the circuit to change its numbers or swap it for a module with the same ports; the numbers, the drawing and the curves follow every change.';
  }

  // ------------------------------------------------------------------ everything that follows a change
  function refresh(o) {
    o = o || {};
    save();
    var evs = evalAll(), e = evs[st.cur], rec = cur().rec;
    E = e;
    header();
    if (o.chips) chips();
    if (o.panel) panel();
    if (e.error) {
      document.getElementById('b-res').innerHTML = '<div class="err">The bench cannot run this setup: ' + esc(e.error) + '. Change the plate voltage or current.</div>';
      return;
    }
    if (st.si == null || !e.chain.stages[st.si] || e.chain.stages[st.si].kind !== 'triode') st.si = lastTube(rec);
    document.getElementById('b-safety').innerHTML = safetyHtml(e);
    document.getElementById('b-res').innerHTML = st.variants.length > 1 ? compareHtml(evs) : statsHtml(e);
    var le = document.getElementById('b-limit');
    le.className = 'limit' + (e.dl.clipped ? ' at' : ''); le.innerHTML = 'Limit: ' + App.limitSentence(e.chain, e.res);
    var tr = B.trace(e.chain, e.dl.vinPk, 128), lim = e.res.maxIn.limit;
    var sctx = { design: Object.assign({}, e.n, { name: cur().name, parts: e.n.parts || [] }), chain: e.chain, res: e.res, tr: tr, atLimit: e.dl.clipped, tubes: App.tubes, parts: App.parts, modules: App.modules,
                 mode: 'sig', tap: null, sel: cellOf(st.slot), onCell: function (c) { select(c.key, true); } };
    if (!views.sch) views.sch = V.schematic(document.getElementById('b-sch'), sctx); else views.sch.update(sctx);
    stageSel(e);
    var cctx = { chain: e.chain, si: st.si, tr: tr, atLimit: e.dl.clipped, limitWhy: lim && lim.why, limitStage: lim && lim.stage, tube: App.tubes[e.chain.stages[st.si].tubeId],
                 rec: e.n.stages[st.si], ref: refFor(evs, st.si), tubeName: function (i) { return App.tubeShort(e.chain.stages[i].tubeId); } };
    if (!views.cv) views.cv = V.curves(document.getElementById('b-cv'), cctx); else views.cv.update(cctx);
    opsWords(e);
    supply(e);
    parts();
  }

  // ------------------------------------------------------------------ safety and results
  // the highest voltage: the supply model's peak with nothing drawn where a supply is modelled, else what the stages need
  function safetyHtml(e) {
    var T = e.tree && !e.tree.error ? e.tree : null, hi = App.modelPeak(T), need = null, v, words;
    e.res.stages.forEach(function (x, i) { if (x.supply && (!need || x.supply > need.v)) need = { v: x.supply, at: stageName(cur().rec, i) }; });
    if (hi && (!need || Math.abs(hi.v) >= need.v)) { v = Math.abs(hi.v); words = 'Supply model: ' + hi.where + '.'; }
    else if (need) { v = need.v; words = 'What the ' + need.at.toLowerCase() + ' stage needs, from the bench. ' + (T ? 'The modelled supplies stay below it.' : 'No supply here has a model, and a supply rises above this with nothing drawn.'); }
    // no supply has a model and the stages say nothing of theirs (a current source on each plate): the highest rail as stated
    var rail = (cur().rec.supplies || []).filter(function (x) { return typeof x.v === 'number'; }).sort(function (a, b) { return Math.abs(b.v) - Math.abs(a.v); })[0];
    if (rail && !hi && Math.abs(rail.v) > (v || 0)) { v = Math.abs(rail.v); words = 'The ' + rail.rail + ' rail as stated. No supply here has a model, and a supply rises above this with nothing drawn.'; }
    if (v == null) return '<div class="calm">No supply voltage to show.</div>';
    var hv = v > 60;
    return '<div class="' + (hv ? 'safety' : 'calm') + '"><b>Up to ' + esc(Math.round(v)) + ' V.</b> ' + esc(words) + (hv ? ' Capacitors hold this after switch-off: discharge and measure before you touch anything.' : '') + '</div>';
  }
  function levelWords() { return st.level.unit === 'W' ? App.watts(st.level.value).join(' ') : K.volts(st.level.value, 3) + ' rms'; }
  function statsHtml(e) {
    var r = e.res, dl = e.dl, z = e.chain.load.ohms, pre = e.n.type === 'preamp', w = App.watts(r.maxOut.p), T = e.tree && !e.tree.error ? e.tree : null;
    return '<div class="stats" id="b-stats">' +
      App.stat(f(r.gain, 2), '×', 'gain', f(r.gainDb, 1) + ' dB') +
      (pre ? App.stat(f(r.maxOut.vrms, 1), 'V rms', 'max before clipping', 'THD ' + App.pct(r.maxOut.thd) + ' %')
           : App.stat(w[0], w[1], 'max before clipping', 'into ' + K.ohms(z, 3) + ', THD ' + App.pct(r.maxOut.thd) + ' %')) +
      App.stat(App.pct(dl.thd), '%', 'THD ' + (dl.clipped ? 'asked for ' : 'at ') + levelWords(), 'H2 ' + App.pct(dl.h2) + ', H3 ' + App.pct(dl.h3) + ' %' + (dl.clipped ? ', past the clip' : ''), dl.clipped ? 'limit' : '') +
      App.stat(App.auto(r.zout), 'Ω', 'output impedance', pre ? '' : 'damping ' + f(z / r.zout, 1), '', Ds.outAssumed(e.n)) +
      App.stat(r.lf ? f(r.lf, 1) : '–', 'Hz', 'low −3 dB', App.lowNote(r)) +
      App.highStat(r) +
      (T ? App.humStat(T, e.chain) + App.noiseStat(T) : '') +
      App.stat(f(r.current * 1000, 0), 'mA', 'per channel', 'through all stages') + '</div>';
  }
  function value(x, v) {
    if (v == null || !isFinite(v)) return '–';
    switch (x.id) {
      case 'gain': return f(v, 1) + ' dB';
      case 'power': return App.watts(v).join(' ');
      case 'vout': return K.sig(v, 3) + ' V rms';
      case 'thd': case 'h2': return App.pct(v) + ' %';
      case 'zout': return K.ohms(v, 3);
      case 'lf': return f(v, 1) + ' Hz';
      case 'hf': return v >= 1e6 ? K.sig(v / 1e6, 3) + ' MHz' : v >= 1e3 ? K.sig(v / 1e3, 3) + ' kHz' : K.sig(v, 3) + ' Hz';
      case 'current': return f(v, 0) + ' mA';
      case 'hum': case 'noise': return App.uv(v).join(' ');
      case 'hum_mv': return App.uv(v).join(' ') + ' per mV';
      case 'highest': return Math.round(v) + ' V';
      case 'heat': return K.sig(v, 3) + ' W';
    }
    return K.sig(v, 3) + ' ' + x.unit;
  }
  function delta(x, d) {
    if (d == null || !isFinite(d)) return '–';
    var a = Math.abs(d), sg = d > 0 ? '+' : '−';
    if (x.how === 'db') return a < 0.05 ? 'same' : sg + K.sig(a, 2) + ' dB';
    if (x.how === 'rel') return a < 0.0005 ? 'same' : sg + (a < 0.1 ? K.sig(100 * a, 2) : f(100 * a, 0)) + ' %';
    var u = x.id === 'gain' ? f(a, 1) + ' dB' : x.id === 'current' ? f(a, 1) + ' mA' : x.id === 'highest' ? f(a, 0) + ' V' : K.sig(a, 2) + ' ' + x.unit;
    return a < 1e-6 || /^0(\.0+)? /.test(u) ? 'same' : sg + u;
  }
  // two or three variants: a table, each variant beside A with its difference (inside the cell on a phone)
  function compareHtml(evs) {
    var figs = evs.map(function (e) { return e.error ? [] : W.figures(e); }), rows = [];
    figs.forEach(function (fs) { fs.forEach(function (x) { if (!rows.some(function (y) { return y.id === x.id; })) rows.push(x); }); });
    var val = function (i, id) { var x = figs[i].filter(function (y) { return y.id === id; })[0]; return x ? x.v : null; };
    var head = '<tr><th>Figure</th>' + evs.map(function (e, i) {
      return '<th class="num' + (i === st.cur ? ' on' : '') + '">' + LETTERS[i] + (i === st.cur ? ' (editing)' : '') + '</th>' + (i ? '<th class="num dcol">' + LETTERS[i] + ' against A</th>' : '');
    }).join('') + '</tr>';
    var body = rows.map(function (x) {
      return '<tr><td class="words">' + esc(x.label) + '</td>' + evs.map(function (e, i) {
        if (e.error) return '<td class="num">–</td>' + (i ? '<td class="num dcol">–</td>' : '');
        var v = val(i, x.id), d = i ? W.difference(val(0, x.id), v, x.how) : null;
        return '<td class="num' + (i === st.cur ? ' on' : '') + '">' + esc(value(x, v)) + (i ? '<span class="dv">' + esc(delta(x, d)) + '</span>' : '') + '</td>' + (i ? '<td class="num dcol">' + esc(delta(x, d)) + '</td>' : '');
      }).join('') + '</tr>';
    }).join('');
    return '<div class="tw"><table class="cmp" id="b-cmp"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
      '<p class="note">' + st.variants.map(function (v, i) { return '<b>' + LETTERS[i] + '</b> ' + esc(v.name) + (evs[i].error ? ' (the bench cannot run it: ' + esc(evs[i].error) + ')' : ''); }).join('; ') +
      '. Differences are each variant against A: in dB for gain, distortion and hum, as a share for power, impedance and the low corner, plainly for current, volts and heat. Distortion at ' + esc(levelWords()) + '.</p>';
  }

  // ------------------------------------------------------------------ the curves' reference: the variant compared, at the stage that does the same job
  function refFor(evs, si) {
    var ri = refIndex(); if (ri < 0) return null;
    var re = evs[ri], rec = cur().rec; if (!re || re.error) return null;
    var mine = tubeStages(rec), theirs = tubeStages(st.variants[ri].rec), k = mine.length - 1 - mine.indexOf(si), sj = theirs[theirs.length - 1 - k];
    if (k < 0 || sj == null) return null;
    var cs = re.chain.stages[sj]; if (!cs || cs.kind !== 'triode') return null;
    var rk = keyOf(st.variants[ri].rec) + '|' + sj + '|' + LETTERS[ri];
    if (refMemo.key === rk) return refMemo.ref;
    var t = B.trace(re.chain, re.dl.vinPk, 128).trace[sj], mm = function (a) { return [Math.min.apply(null, a), Math.max.apply(null, a)]; }, v = mm(t.va), i = mm(t.ia);
    refMemo = { key: rk, ref: { name: LETTERS[ri], what: App.tubeShort(cs.tubeId) + ', ' + stageName(st.variants[ri].rec, sj).toLowerCase(), op: cs.op, Rt: cs.R + (cs.rk_ac || 0),
             vLo: v[0], vHi: v[1], iLo: i[0], iHi: i[1], harmonics: B.distortion(t.ia).harmonics } };
    return refMemo.ref;
  }
  function stageSel(e) {
    var tri = tubeStages(cur().rec), box = document.getElementById('b-stagesel');
    var sig = tri.join(',') + '|' + st.si + '|' + tri.map(function (i) { return e.chain.stages[i].tubeId; }).join(',');
    if (box.getAttribute('data-sig') === sig) return;
    box.setAttribute('data-sig', sig);
    box.hidden = tri.length < 2;
    box.innerHTML = tri.length < 2 ? '' : App.seg('b-stage', 'Stage', tri.map(function (i) { return [i, stageName(cur().rec, i) + ': ' + App.tubeShort(e.chain.stages[i].tubeId)]; }), st.si);
    App.onSeg(box, 'b-stage', function (v) { st.si = +v; select('stage' + st.si, false); });
  }

  // ------------------------------------------------------------------ cells, chips and the panel
  // E25: a parafeed coupling has a cell and a chip of its own; any other shares its plate load's
  function paraAt(i) { var s = cur().rec.stages[i]; return !!(s && s.couple && Ds.isPara(s.couple)); }
  function cellOf(key) { if (!key) return null; if (/^(bias|screen)\d+$/.test(key)) return key.replace(/^(bias|screen)/, 'stage'); if (/^couple\d+$/.test(key)) return paraAt(+key.slice(6)) ? key : key.replace('couple', 'load'); return /^supply:/.test(key) ? null : key; }
  function chipList(rec) {
    var out = [['input', 'Input']];
    rec.stages.forEach(function (s, i) {
      var nm = stageName(rec, i);
      if (!s.tube) { out.push(['stage' + i, nm]); return; }
      out.push(['stage' + i, nm + ': ' + App.tubeShort(s.tube)]);
      out.push(['load' + i, nm + ' load']);
      if (paraAt(i)) out.push(['couple' + i, nm + ' transformer']);
    });
    out.push(['out', 'Load: ' + K.ohms(rec.load.ohms, 3)]);
    (rec.supplies || []).forEach(function (x) { if (x.use) out.push(['supply:' + x.id, x.rail]); });
    return out;
  }
  function chips() {
    var box = document.getElementById('b-chips'), sel = cellOf(st.slot) || st.slot;
    box.innerHTML = chipList(cur().rec).map(function (c) { return '<button type="button" class="btn small" data-slot="' + esc(c[0]) + '" aria-pressed="' + (c[0] === sel) + '">' + esc(c[1]) + '</button>'; }).join('');
  }
  function select(key, scroll) {
    var rec = cur().rec, m = /^(stage|load|bias|screen|couple)(\d+)$/.exec(key);
    st.slot = key; st.ask = null;
    if (m && rec.stages[+m[2]] && rec.stages[+m[2]].tube) st.si = +m[2];
    refresh({ chips: true, panel: true });
    if (scroll) { var p = document.getElementById('b-panel'); if (p && p.scrollIntoView && p.getBoundingClientRect().top > root.innerHeight * 0.7) p.scrollIntoView({ behavior: K.reduced ? 'auto' : 'smooth', block: 'nearest' }); }
  }
  function clean(key) { return String(key).replace(/[^a-z0-9]+/gi, '_'); }

  function panel() {
    var box = document.getElementById('b-panel'), rec = cur().rec, key = st.slot || 'stage' + lastTube(rec), m = /^(stage|load|bias|screen|couple)(\d+)$/.exec(key), html = '';
    if (!W.slotOf(rec, key) && !(m && rec.stages[+m[2]])) key = st.slot = 'stage' + lastTube(rec);
    m = /^(stage|load|bias|screen|couple)(\d+)$/.exec(key);
    if (key === 'input') html = rec.input && rec.input.use ? group('input') : '<p class="note">No input module recorded: ' + esc((rec.input && rec.input.text) || 'the signal goes straight to the first grid') + '.</p>';
    else if (key === 'out') html = outGroup();
    else if (/^supply:/.test(key)) html = group(key) + feedsGroup(key.slice(7));
    else if (m) {
      var i = +m[2], s = rec.stages[i];
      if (!s.tube) html = group('stage' + i) + (s.couple ? group('couple' + i) : '') + '<div class="btns"><button type="button" class="btn small" data-act="rm" data-i="' + i + '">Remove this follower</button></div>';
      else if (m[1] === 'stage' || m[1] === 'bias' || m[1] === 'screen') html = valveGroup(i) + (s.bias && s.bias.use ? group('bias' + i) : '') + (s.screen && s.screen.use ? group('screen' + i) : '');
      else { var gs = [s.load && s.load.use ? group('load' + i) : '', s.couple && s.couple.use ? group('couple' + i) : '']; if (m[1] === 'couple') gs.reverse(); html = gs.join(''); }
    }
    box.innerHTML = html;
    // controls take their values here, so the slider and the number field agree
    Array.prototype.forEach.call(box.querySelectorAll('.pg[data-key]'), function (g) {
      var k = g.getAttribute('data-key'), x = W.slotOf(rec, k); if (!x || !x.slot || !x.slot.use) return;
      var mod = App.modules[x.slot.use], p = Ms.paramsFor(mod, x.slot.params), pre = 'b' + clean(k) + '-';
      (mod.params || []).forEach(function (q) { App.setParam(q, p[q.id], pre); App.assumedMark(q, pre, x.slot.assumed && x.slot.assumed[q.id]); });
    });
  }
  function groupTitle(s) {
    if (s.kind === 'input') return 'Input';
    if (s.kind === 'supply') return s.name;
    if (s.kind === 'follower') return s.name;
    return s.name + ', ' + ({ bias: 'bias', load: 'plate load', screen: 'screen', couple: s.stage === cur().rec.stages.length - 1 ? 'coupling to the load' : 'coupling to the next grid' })[s.kind];
  }
  // one module in its slot: parameters (slider and number), its part, and what it can be swapped for
  function group(key) {
    var rec = cur().rec, s = W.slotOf(rec, key), x = s && s.slot, mod = x && App.modules[x.use];
    if (!mod) return '<p class="note">No module recorded here.</p>';
    var pre = 'b' + clean(key) + '-', p = Ms.paramsFor(mod, x.params), taps = p.taps && p.taps.length ? p.taps : null;
    var qs = (mod.params || []).filter(function (q) { return !(taps && (q.id === 'ratio' || q.id === 'rs_ohm')); });
    var part = x.part && App.parts[x.part], swaps = W.swapsFor(App.modules, x.use), at = s.stage != null ? rec.stages : null;
    // E28: before a follower at the output only a wire works, and after it only a capacitor
    if (s.kind === 'couple' && (!at[s.stage].tube || (at[s.stage + 1] && at[s.stage + 1].couple && !at[s.stage + 1].tube))) swaps = [];
    var notes = [x.note, x.connection, x.copper_note, x.lp_note, x.assumed_note].filter(Boolean);
    return '<div class="pg" data-key="' + esc(key) + '"><h3>' + esc(groupTitle(s)) + ': ' + App.link('#/module/' + mod.id, mod.name) + (x.edited ? ' <span class="tag">changed here</span>' : '') + '</h3>' +
      (qs.length || taps ? '<div class="controls">' + (taps ? '<label class="f grow">Tap<select data-tap="1">' + taps.map(function (t) { return '<option value="' + esc(t.id) + '"' + (String(t.id) === String(p.tap) ? ' selected' : '') + '>' + esc(t.label || t.id) + '</option>'; }).join('') + '</select></label>' : '') +
        qs.map(function (q) { return App.paramControl(q, pre, true); }).join('') + '</div>' : '<p class="note">No numbers to set: the module is used as its designer publishes it.</p>') +
      (part || x.edited ? '<p class="small">Part: ' + (part ? App.link('#/part/' + part.id, part.name) + ' ' + (x.edited ? '<span class="tag check">to check: the slot was changed here</span>' : App.tag(part.status, 'part')) : '<span class="tag check">to choose</span>') + '</p>' : '') +
      (notes.length ? '<p class="note">' + esc(notes.join(' ')) + '</p>' : '') +
      (swaps.length ? '<div class="swapfor"><span class="lbl">Swap for</span><div class="btns">' + swaps.map(function (m2) { return '<button type="button" class="btn small" data-swap="' + esc(m2.id) + '">' + esc(m2.short || m2.name) + '</button>'; }).join('') + '</div></div>' : '') +
      '</div>';
  }
  function valveOptions(id) {
    return D.tubes.filter(function (t) { return W.restPoint(t); }).sort(function (a, b) { return App.short(a.name).localeCompare(App.short(b.name), 'en', { numeric: true }); })
      .map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === id ? ' selected' : '') + '>' + esc(App.short(t.name)) + '</option>'; }).join('');
  }
  function valveGroup(i) {
    var rec = cur().rec, s = rec.stages[i], tri = tubeStages(rec), x = E && !E.error ? E.res.stages[i] : null, L = lastTube(rec);
    var sub = x ? 'bias ' + f(x.vg, Math.abs(x.vg) < 10 ? 2 : 1) + ' V, ra ' + K.ohms(x.ra, 3) + ', µ ' + f(x.mu, 1) + ', ' + f(x.pa, 2) + ' W' + (x.paLimit ? ', ' + f(100 * x.pa / x.paLimit, 0) + ' % of its rating' : '') + (x.supply ? ', needs ' + f(x.supply, 0) + ' V' : '') : '';
    var hasFollower = rec.stages.some(function (y) { return !y.tube; });
    return '<div class="pg" data-key="stage' + i + '"><h3>' + esc(stageName(rec, i)) + ': ' + App.link('#/tube/' + s.tube, App.tubeShort(s.tube)) + '</h3>' +
      '<div class="controls"><label class="f grow">Valve<select id="b-valve">' + valveOptions(s.tube) + '</select></label>' +
        '<label class="f grow">Plate, V<input type="number" step="any" id="b-va" value="' + esc(s.va_v) + '"></label>' +
        '<label class="f grow">Current, mA<input type="number" step="any" id="b-ia" value="' + esc(s.ia_mA) + '"></label></div>' +
      '<p class="note" id="b-vsub">' + esc(sub) + '</p>' +
      '<div class="btns">' + (i === 0 ? '<button type="button" class="btn small" data-act="driver" data-i="' + i + '">Find a driver to put in front</button>' : '') +
        (i === L && !hasFollower && App.modules['bartola-source-follower'] && (tri.length > 1 || W.followable(rec) === L) ? '<button type="button" class="btn small" data-act="follower">Put a follower ' + (W.followable(rec) === L ? 'after' : 'in front of') + ' it</button>' : '') +
        (tri.length > 1 && i !== L ? '<button type="button" class="btn small" data-act="rm" data-i="' + i + '">Remove this stage</button>' : '') + '</div>' +
      '<div id="b-find" class="stack"></div></div>';
  }
  function outGroup() {
    var rec = cur().rec;
    return '<div class="pg" data-key="out"><h3>Load: ' + esc(App.loadWord(rec)) + '</h3><div class="controls">' +
      '<label class="f grow">Load, Ω<input type="number" id="b-ohms" step="any" min="0" value="' + esc(rec.load.ohms) + '"></label>' +
      '<label class="f grow">Common loads<select id="b-preset"><option value="">choose</option>' + PRESETS.map(function (p) { return '<option value="' + p[0] + '">' + esc(p[1]) + '</option>'; }).join('') + '</select></label></div>' +
      (rec.load.what ? '<p class="note">' + esc(rec.load.what) + '</p>' : '') + '</div>';
  }
  function feedsGroup(id) {
    var rec = cur().rec, fo = W.feedsOf(rec, id, App.modules, App.tubes); if (!fo) return '';
    var what = { feed: 'plate supply', filament: 'filament', heater: 'heater', bias: 'fixed bias' }[fo.field];
    return '<div class="feeds"><span class="lbl">Feeds the ' + esc(what) + ' of</span><div class="btns">' +
      (fo.could.length ? fo.could.map(function (i) { return '<button type="button" class="btn small" data-feed="' + i + '" aria-pressed="' + (fo.on.indexOf(i) >= 0) + '">' + esc(stageName(rec, i) + ': ' + App.tubeShort(rec.stages[i].tube)) + '</button>'; }).join('')
                     : '<span class="note">no stage in this chain can take it</span>') + '</div>' +
      (st.ask === id ? '<p class="note">Which stages does it feed? The bench chose the ones lit; press a stage to change it.</p>' : '') +
      '<div class="btns"><button type="button" class="btn small" data-act="rmsupply">Remove this supply</button></div></div>';
  }

  // ------------------------------------------------------------------ edits
  function edit(rec, o) { cur().rec = rec; refresh(o || {}); }
  function onFrame(fn) { cancelAnimationFrame(frame); frame = requestAnimationFrame(fn); }
  function paramOf(key, id) { var x = W.slotOf(cur().rec, key), mod = x && x.slot && App.modules[x.slot.use]; return mod ? (mod.params || []).filter(function (q) { return q.id === id; })[0] : null; }
  function wire() {
    var pnl = document.getElementById('b-panel');
    pnl.addEventListener('input', function (ev) {
      var el = ev.target, g = el.closest('.pg[data-key]'); if (!g) return;
      var key = g.getAttribute('data-key'), id = el.getAttribute('data-q');
      if (id && el.type === 'range') {
        var q = paramOf(key, id); if (!q) return;
        var v = App.fromSlider(q, +el.value), n = document.getElementById('b' + clean(key) + '-n-' + id); if (n) n.value = String(v);
        cur().rec = W.setParam(cur().rec, key, id, v);
        onFrame(function () { refresh({}); });
      } else if (id && el.type === 'number') {
        clearTimeout(numTimer); numTimer = setTimeout(function () { numberParam(el, key, id); }, 350);
      } else if (el.id === 'b-va' || el.id === 'b-ia') { clearTimeout(numTimer); numTimer = setTimeout(function () { opEdit(el); }, 350); }
      else if (el.id === 'b-ohms') { clearTimeout(numTimer); numTimer = setTimeout(function () { var v = +el.value; if (v > 0) edit(W.setParam(cur().rec, 'out', 'ohms', v), { chips: true }); }, 350); }
    });
    pnl.addEventListener('change', function (ev) {
      var el = ev.target, g = el.closest('.pg[data-key]'); if (!g) return;
      var key = g.getAttribute('data-key'), id = el.getAttribute('data-q'), q;
      if (id && el.tagName === 'SELECT') { q = paramOf(key, id); if (q) edit(W.setParam(cur().rec, key, id, q.choices[+el.value]), { panel: true }); }
      else if (id && el.type === 'number') { clearTimeout(numTimer); numberParam(el, key, id); }
      else if (el.getAttribute('data-tap')) edit(W.setParam(cur().rec, key, 'tap', el.value), { panel: true });
      else if (el.id === 'b-valve') { var si = +key.slice(5); edit(W.setValve(cur().rec, si, el.value, App.tubes), { panel: true, chips: true }); }
      else if (el.id === 'b-va' || el.id === 'b-ia') { clearTimeout(numTimer); opEdit(el); }
      else if (el.id === 'b-ohms') { clearTimeout(numTimer); var v = +el.value; if (v > 0) edit(W.setParam(cur().rec, 'out', 'ohms', v), { chips: true }); }
      else if (el.id === 'b-preset' && el.value) edit(W.setParam(cur().rec, 'out', 'ohms', +el.value), { chips: true, panel: true });
    });
    pnl.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      var g = b.closest('.pg[data-key]'), key = g ? g.getAttribute('data-key') : st.slot, rec = cur().rec;
      if (b.getAttribute('data-swap')) {
        var r = W.swap(rec, key, b.getAttribute('data-swap'), App.modules, App.tubes), bm = /^bias(\d+)$/.exec(key);
        if (bm) r = W.rebias(r, +bm[1], App.tubes);
        edit(r, { panel: true, chips: true });
      } else if (b.getAttribute('data-feed') != null) {
        var id = st.slot.slice(7), i = +b.getAttribute('data-feed'), on = b.getAttribute('aria-pressed') !== 'true', keep = st.ask;
        edit(W.setFeed(rec, id, i, on, App.modules, App.tubes), { panel: true }); st.ask = keep;
      } else if (b.getAttribute('data-act') === 'rm') {
        var o = JSON.parse(JSON.stringify(rec)), ri = +b.getAttribute('data-i');
        if (o.stages[ri].tube) o.stages.splice(ri, 1); else W.unfollow(o, ri); st.slot = 'stage' + lastTube(o); st.si = lastTube(o);
        edit(o, { panel: true, chips: true });
      } else if (b.getAttribute('data-act') === 'follower') {
        var pl = W.place(rec, 'bartola-source-follower', App.modules, App.tubes);
        if (pl.error) { document.getElementById('b-vsub').textContent = pl.error; return; }
        st.slot = pl.slot; edit(pl.rec, { panel: true, chips: true });
      } else if (b.getAttribute('data-act') === 'rmsupply') {
        var gone = st.slot.slice(7); st.slot = 'stage' + lastTube(rec); st.ask = null;
        edit(removeSupply(rec, gone), { panel: true, chips: true });
      } else if (b.getAttribute('data-act') === 'driver') findDriver(+b.getAttribute('data-i'));
    });
    document.getElementById('b-chips').addEventListener('click', function (ev) { var b = ev.target.closest('button[data-slot]'); if (b) select(b.getAttribute('data-slot'), false); });
    document.getElementById('b-level').addEventListener('input', function () { var v = +this.value; if (v > 0) { st.level.value = v; onFrame(function () { refresh({}); }); } });
    App.onSeg(main, 'b-unit', function (u) { st.level.unit = u; refresh({}); });
    App.onSeg(main, 'b-var', function (i) { st.cur = +i; st.slot = 'stage' + lastTube(cur().rec); st.si = lastTube(cur().rec); render(); });
    var keep = document.getElementById('b-keep');
    if (keep) keep.addEventListener('click', function () {
      var v = cur(), n = st.variants.length;
      st.variants.push({ name: 'Copy of ' + LETTERS[st.cur], rec: JSON.parse(JSON.stringify(v.rec)) });
      st.cur = n; render();
    });
    var drop = document.getElementById('b-drop');
    if (drop) drop.addEventListener('click', function () { st.variants.splice(st.cur, 1); st.cur = Math.max(0, st.cur - 1); render(); });
    document.getElementById('b-from').addEventListener('change', function () {
      var v = this.value; if (!v) return;
      location.hash = v === 'blank' ? '#/bench?blank' : '#/bench?d=' + v.slice(2);
    });
    document.getElementById('b-rec').addEventListener('click', startMap);
    document.getElementById('b-csv').addEventListener('click', function () { App.download(W.slug(cur().name) + '-parts.csv', W.csv(W.partsList(cur().rec, env), env), 'text/csv'); });
    files();
  }
  function numberParam(el, key, id) {
    var q = paramOf(key, id), v = +el.value; if (!q || !(el.value !== '' && isFinite(v))) return;
    App.setParam(q, v, 'b' + clean(key) + '-');
    edit(W.setParam(cur().rec, key, id, v), {});
  }
  function opEdit(el) {
    var key = el.closest('.pg[data-key]').getAttribute('data-key'), si = +key.slice(5), v = +el.value; if (!(v > 0)) return;
    var r = W.setParam(cur().rec, 'stage' + si, el.id === 'b-va' ? 'va_v' : 'ia_mA', v);
    edit(W.rebias(r, si, App.tubes), {});
    var x = E && !E.error ? E.res.stages[si] : null, sub = document.getElementById('b-vsub');
    if (sub && x) sub.textContent = 'bias ' + f(x.vg, Math.abs(x.vg) < 10 ? 2 : 1) + ' V, ra ' + K.ohms(x.ra, 3) + ', µ ' + f(x.mu, 1) + ', ' + f(x.pa, 2) + ' W' + (x.paLimit ? ', ' + f(100 * x.pa / x.paLimit, 0) + ' % of its rating' : '') + (x.supply ? ', needs ' + f(x.supply, 0) + ' V' : '');
  }
  function removeSupply(rec, id) {
    var o = JSON.parse(JSON.stringify(rec)), x = (o.supplies || []).filter(function (q) { return q.id === id; })[0]; if (!x) return o;
    o.supplies = o.supplies.filter(function (q) { return q !== x; });
    o.supplies.forEach(function (q) { if (q.from === id) { if (x.from) q.from = x.from; else delete q.from; } });
    o.stages.forEach(function (s) {
      if (s.feed === id) { if (x.from) s.feed = x.from; else delete s.feed; }
      ['filament', 'heater', 'bias'].forEach(function (k) { if (s[k] && s[k].feed === id) delete s[k].feed; });
      if (s.feeds) Object.keys(s.feeds).forEach(function (k) { if (s.feeds[k] === id) delete s.feeds[k]; });
    });
    return o;
  }

  // ------------------------------------------------------------------ the operating-point map (SPEC 4.6), linked to the curves
  function stageOpts(e, si) {
    var cs = e.chain.stages[si], o = W.sweepOpts(e.chain, si, 18), a = e.dl.alone.filter(function (x) { return x.stage === si; })[0];
    var vplate = a ? a.vinPk * cs.small.mu * cs.R / (cs.small.ra + cs.R + (cs.small.mu + 1) * (cs.rk_ac || 0)) : 0;
    o.refPower = vplate > 0 ? vplate * vplate / (2 * cs.R) : null;
    return o;
  }
  function sigOf(e, si) { var cs = e.chain.stages[si]; return [si, cs.tubeId, Math.round(cs.R), Math.round(cs.rk_ac || 0)].join('|'); }
  function opsWords(e) {
    var si = st.si, cs = e.chain.stages[si], isOut = si === lastTube(cur().rec), t = App.tubeShort(cs.tubeId);
    document.getElementById('b-opsnote').textContent = 'Sweeps the ' + t + '\'s plate voltage and current within 85 % of its plate rating, for this stage\'s own load (' + K.ohms(cs.R + (cs.rk_ac || 0), 3) +
      '), and maps ' + (isOut ? 'power before clipping' : 'plate swing before clipping') + ' against distortion at this stage\'s present level. Pointing at a mark shows its resting point on the curves.';
    document.getElementById('b-rec').textContent = 'Map operating points for the ' + t + ' (' + stageName(cur().rec, si).toLowerCase() + ')';
    if (views.map) {
      if (sigOf(e, si) !== mapSig) {
        var mb = document.getElementById('b-map');
        views.map.stop(); views.map = null; mapSig = null; mb.removeAttribute('data-state');
        mb.innerHTML = '<p class="note">The map was for the setup before the last change: map again.</p>';
      }
      else { var t2 = App.tubes[cs.tubeId]; views.map.setCurrent(B.candidateAt(t2, t2.model, cs.va, cs.ia, stageOpts(e, si))); }
    }
  }
  function startMap() {
    var e = E; if (!e || e.error) return;
    var si = st.si, cs = e.chain.stages[si], t = App.tubes[cs.tubeId], o = stageOpts(e, si);
    if (views.map) views.map.stop();
    mapSig = sigOf(e, si);
    views.map = V.opmap(document.getElementById('b-map'), { tube: t, opts: o, current: B.candidateAt(t, t.model, cs.va, cs.ia, o), isOut: si === lastTube(cur().rec),
      onHover: function (c) { if (views.cv && views.cv.ghost) views.cv.ghost(c); },
      onPick: function (c) { if (views.cv && views.cv.ghost) views.cv.ghost(null); edit(W.adopt(cur().rec, si, c, App.tubes), { panel: true }); } });
  }

  // ------------------------------------------------------------------ a driver for the first stage, found by the grid swing it must give
  function driverRun(box, need, rg, bmax, onPick, onNone) {
    var ds = W.driverSearch(App.tubes, need, rg, 9, bmax), stopped = false;
    box.innerHTML = '<p class="note" aria-live="polite">Trying drivers: 0 of ' + ds.total + ' steps.</p>';
    var p = box.firstChild, last = 0;
    (function step() {
      if (stopped || !box.isConnected) return;
      var more = ds.next();
      if (more) { if (Date.now() - last > 100) { last = Date.now(); p.textContent = 'Trying drivers: ' + ds.done() + ' of ' + ds.total + ' steps.'; } setTimeout(step, 0); return; }
      var list = ds.result().slice(0, 8);
      if (!list.length) { box.innerHTML = '<p class="note">No small valve here swings ' + K.sig(need, 3) + ' V peak at this grid within ' + Math.round(bmax) + ' V of supply.</p>'; if (onNone) onNone(box); return; }
      box.innerHTML = '<p class="note">' + list.length + ' drivers that swing the ' + K.sig(need, 3) + ' V peak this grid needs at full power with room to spare, least distortion first (those that reach full power from 2 V rms lead). ' +
        'Each runs a resistor load of three times its plate resistance at its least distorting point; a pentode runs its own sheet\'s plate resistor, its screen at the sheet\'s voltage.</p><div class="drivers">' + list.map(function (d, i) {
          return '<button type="button" class="btn drv" data-d="' + i + '"><b>' + esc(App.short(d.tube.name)) + '</b><span>gain ' + f(d.gain, 1) + ', THD ' + App.pct(d.thd) + ' % at full swing; ' +
            f(d.c.va, 0) + ' V, ' + f(d.c.ia * 1000, 1) + ' mA into ' + esc(K.ohms(d.R, 2)) + '; needs ' + f(d.supply, 0) + ' V; full power from ' + K.sig(d.sens, 2) + ' V rms</span></button>';
        }).join('') + '</div>';
      Array.prototype.forEach.call(box.querySelectorAll('button[data-d]'), function (b) { b.addEventListener('click', function () { onPick(list[+b.getAttribute('data-d')]); }); });
    })();
    return { stop: function () { stopped = true; } };
  }
  function findDriver(si) {
    var e = E; if (!e || e.error) return;
    var rec = cur().rec, cs = e.chain.stages[si], t = App.tubes[cs.tubeId], c = B.candidateAt(t, t.model, cs.va, cs.ia, W.sweepOpts(e.chain, si, 18)), rg = W.gridLeak(t);
    if (!c || !(c.vgSwing > 0)) return;
    driverRun(document.getElementById('b-find'), c.vgSwing, rg, 1.15 * W.plateSupply(rec, si), function (d) {
      st.slot = 'stage' + (si + 1); st.si = si + 1;
      edit(W.withDriver(rec, d, rg), { panel: true, chips: true });
    });
  }

  // ------------------------------------------------------------------ supply
  function supply(e) {
    var box = document.getElementById('b-supply'), T = e.tree && !e.tree.error ? e.tree : null, rec = cur().rec;
    var unmodelled = (rec.supplies || []).filter(function (x) { return !x.use; });
    var adds = Object.keys(App.modules).map(function (k) { return App.modules[k]; }).filter(function (m) { return ['supply', 'regulator', 'filament'].indexOf(m.kind) >= 0; })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
    var sig = JSON.stringify(rec.supplies || []) + '|' + JSON.stringify(rec.stages.map(function (s) { return [s.feed, s.filament, s.heater, s.bias && s.bias.feed, s.feeds, s.tube, s.va_v, s.ia_mA]; })) + '|' + (T ? T.hum.total_rms + ',' + T.hum.noise_rms : '');
    if (box.getAttribute('data-sig') === sig && (!T || views.sup)) return;
    box.setAttribute('data-sig', sig);
    box.innerHTML = (T ? '<div class="stats">' + App.supplyStats(T) + '</div><div class="fig panel" id="b-sup"></div>' +
        '<p class="note">One block per supply: the volts and current its model gives, the ripple it leaves and the heat it makes. Edged red: above 60 V. The hum is each stage\'s supply ripple, B+ and filament, carried to the output: the worst case. Swap a filament regulator (click it in the circuit) to see its ripple and noise change.</p>' + App.filamentTable(T)
      : '<p class="note">' + (e.tree && e.tree.error ? 'The supply model cannot run: ' + esc(e.tree.error) + '.' : 'No supply in this chain has a module yet, so the bench gives no hum, heat or peak voltage here.') + '</p>') +
      (unmodelled.length ? '<p class="note">As recorded, with no model yet: ' + esc(unmodelled.map(function (x) { return x.rail + (x.v != null ? ' ' + x.v + ' V' : ''); }).join(', ')) + '.</p>' : '') +
      '<div class="swapfor"><span class="lbl">Add a supply</span><div class="btns">' + adds.map(function (m) { return '<button type="button" class="btn small" data-add="' + esc(m.id) + '">' + esc(m.short || m.name) + '</button>'; }).join('') + '</div></div>';
    views.sup = null;
    if (T) views.sup = V.supplyTree(document.getElementById('b-sup'), { tree: T, design: Object.assign({}, e.n, { name: cur().name }) });
    Array.prototype.forEach.call(box.querySelectorAll('button[data-add]'), function (b) {
      b.addEventListener('click', function () {
        var pl = W.place(cur().rec, b.getAttribute('data-add'), App.modules, App.tubes);
        if (pl.error) { b.parentNode.parentNode.insertAdjacentHTML('beforeend', '<p class="note">' + esc(pl.error) + '.</p>'); return; }
        cur().rec = pl.rec; st.slot = pl.slot; st.ask = pl.ask || null;
        refresh({ panel: true, chips: true }); st.ask = pl.ask || null;
        document.getElementById('b-panel').scrollIntoView({ behavior: K.reduced ? 'auto' : 'smooth', block: 'center' });
      });
    });
  }

  // ------------------------------------------------------------------ parts, by module
  function parts() {
    var groups = W.partsList(cur().rec, env), box = document.getElementById('b-parts');
    var n = 0, open = 0;
    var rows = groups.map(function (g) {
      return '<tr class="grp"><td colspan="5">' + (g.use ? App.link('#/module/' + g.use, g.name) : esc(g.name)) + (g.where ? ' <span class="muted">(' + esc(g.where) + ')</span>' : '') + '</td></tr>' +
        g.lines.map(function (l) {
          var x = l.part && App.parts[l.part]; n++; if (l.status !== 'chosen') open++;
          return '<tr><td>' + esc(l.ref || '') + '</td><td class="words">' + esc(l.role || '') + (x ? '<span class="note">' + App.link('#/part/' + x.id, x.name) + '</span>' : l.spec ? '<span class="note">' + esc(l.spec) + '</span>' : '') + '</td>' +
            '<td class="num">' + (l.qty == null ? '–' : esc(l.qty)) + '</td><td>' + esc(l.per ? 'per ' + l.per : '') + '</td><td>' + statusTag(l.status) + '</td></tr>';
        }).join('');
    }).join('');
    box.innerHTML = '<p class="note">Each module\'s lines, counted per channel, per valve or once for the amplifier; ' + n + ' lines, ' + open + ' still to choose or to check. No prices are fetched.</p>' +
      '<div class="tw"><table class="plist" id="b-plist"><thead><tr><th>Ref</th><th>What</th><th class="num">Qty</th><th>Counted</th><th>Status</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function statusTag(s) { return s === 'chosen' ? '<span class="tag ok">chosen</span>' : s === 'to choose' ? '<span class="tag">to choose</span>' : '<span class="tag check">' + esc(s) + '</span>'; }

  // ------------------------------------------------------------------ keep, export, import
  function kept() { try { return JSON.parse(root.localStorage.getItem(KEPT) || '[]'); } catch (e) { return []; } }
  function setKept(list) { try { root.localStorage.setItem(KEPT, JSON.stringify(list)); return true; } catch (e) { return false; } }
  function keptList() {
    var box = document.getElementById('b-kept'); if (!box) return;
    var list = kept();
    box.innerHTML = list.length ? '<div class="tw"><table id="b-keptt"><thead><tr><th>Kept in this browser</th><th>Variants</th><th>When</th><th></th></tr></thead><tbody>' + list.map(function (k, i) {
      return '<tr><td class="words"><a href="#/bench?s=' + esc(k.s) + '">' + esc(k.name) + '</a></td><td>' + esc(k.n || 1) + '</td><td>' + esc(k.date) + '</td><td class="num"><button type="button" class="btn small" data-forget="' + i + '">Forget</button></td></tr>';
    }).join('') + '</tbody></table></div>' : '';
    Array.prototype.forEach.call(box.querySelectorAll('button[data-forget]'), function (b) { b.addEventListener('click', function () { var l = kept(); l.splice(+b.getAttribute('data-forget'), 1); setKept(l); keptList(); }); });
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function say(t) { var n = document.getElementById('b-filenote'); if (n) n.textContent = t; }
  function files() {
    var nm = document.getElementById('b-name');
    nm.addEventListener('change', function () { var v = nm.value.trim(); if (!v) return; cur().name = v; save(); header(); if (st.variants.length > 1) refresh({}); });
    document.getElementById('b-keepb').addEventListener('click', function () {
      var l = kept(), s = W.encode(W.pack(st, App.raw));
      l.unshift({ name: cur().name, n: st.variants.length, date: today(), s: s });
      say(setKept(l.slice(0, 30)) ? 'Kept in this browser as "' + cur().name + '", with ' + st.variants.length + ' variant' + (st.variants.length > 1 ? 's' : '') + '.' : 'This browser would not keep it (private browsing, or storage is off). The address still holds it.');
      keptList();
    });
    document.getElementById('b-export').addEventListener('click', function () {
      var r = W.exportRecord(cur().rec, cur().name, today());
      App.download(r.id + '.json', JSON.stringify(r, null, 2) + '\n', 'application/json');
      say('Exported variant ' + LETTERS[st.cur] + ' as ' + r.id + '.json, a format 2 design record marked draft.');
    });
    document.getElementById('b-spice').addEventListener('click', function () {
      if (!E || E.error || !root.Netlist) { say('The bench cannot run this setup, so there is no netlist to write.'); return; }
      var r = root.Netlist.write(cur().rec, E, { tubes: App.tubes, name: cur().name, variant: LETTERS[st.cur], date: today() });
      App.download(r.file, r.text, 'text/plain');
      say('Exported variant ' + LETTERS[st.cur] + ' as ' + r.file + ': run it with ngspice -b ' + r.file + ', or open it in LTspice, and set its Fourier lines beside the bench\'s figures in its first lines.');
    });
    document.getElementById('b-import').addEventListener('change', function () {
      var file = this.files && this.files[0], inp = this; if (!file) return;
      var rd = new FileReader();
      rd.onload = function () {
        var d = null; try { d = JSON.parse(rd.result); } catch (e) { say('That file is not JSON: ' + e.message + '.'); return; }
        var r = W.importRecord(d, env);
        if (r.errors.length) { say('Not imported: ' + r.errors.slice(0, 4).join('; ') + (r.errors.length > 4 ? '; and ' + (r.errors.length - 4) + ' more' : '') + '.'); return; }
        var v = { name: d.name || d.id || 'Imported', rec: r.rec };
        if (st.variants.length < 3) { st.variants.push(v); st.cur = st.variants.length - 1; } else st.variants[st.cur] = v;
        st.slot = 'stage' + lastTube(v.rec); st.si = lastTube(v.rec);
        render(); say('Imported "' + v.name + '" as variant ' + LETTERS[st.cur] + '.');
      };
      rd.readAsText(file); inp.value = '';
    });
    document.getElementById('b-copy').addEventListener('click', function () {
      var done = function (ok) { say(ok ? 'The link is copied: it holds every variant.' : 'Copy the address from the address bar: it holds every variant.'); };
      try { root.navigator.clipboard.writeText(link()).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
    });
  }

  // ------------------------------------------------------------------ the blank start: an output valve, its load, its point, then a driver
  function wizard() {
    App.title = 'Bench: a blank chain';
    var m = wiz.module, outs = W.outputValves(App.tubes);
    main.innerHTML = '<div><p class="kicker">Bench: a blank chain</p><h1>' + (m ? 'A chain round the ' + esc(m.short || m.name) : 'Start from an output valve') + '</h1>' +
      '<p class="lede">Choose the output valve and its load. The bench maps the valve\'s operating points into that load, then tries every small valve as its driver by the grid swing it must give.' +
        (m ? ' The ' + esc(m.name) + ' goes in where it belongs once the chain is complete.' : '') + '</p></div>' +
      (m ? '<p class="note">' + App.link('#/module/' + m.id, m.name) + ': ' + esc(m.summary || '') + '</p>' : '') +
      '<section class="sec" id="blank"><h2>Four choices</h2>' +
        '<div class="step" id="w-valve"><h3>1. Output valve</h3><div class="btns">' + outs.map(function (t) {
          return '<button type="button" class="btn" data-tube="' + esc(t.id) + '" aria-pressed="' + (wiz.tube === t) + '">' + esc(App.short(t.name)) + ' <span class="muted">' + K.sig(t.limits.pa_w, 2) + ' W</span></button>';
        }).join('') + '</div></div>' +
        '<div class="step" id="w-load" hidden><h3>2. Load, through an output transformer</h3><div class="btns">' + LOADS.map(function (l) { return '<button type="button" class="btn" data-ohms="' + l[0] + '" aria-pressed="false">' + esc(l[1]) + '</button>'; }).join('') + '</div>' +
          '<p class="note" id="w-loadnote"></p></div>' +
        '<div class="step" id="w-point" hidden><h3>3. Operating point</h3><p class="note">Click a named mark, or any point. The present point is the data sheet\'s own.</p><div id="w-map"></div></div>' +
        '<div class="step" id="w-driver" hidden><h3>4. Driver</h3><p class="note" id="w-need"></p><div id="w-drivers" class="stack"></div></div>' +
      '</section>' +
      '<div class="links"><a href="#/bench">Back to the bench</a>' + (m ? App.link('#/module/' + m.id, 'The module') : '') + '</div>';
    var map = null, run = null;
    function show(id, on) { document.getElementById(id).hidden = !on; }
    function pressed(box, attr, v) { Array.prototype.forEach.call(document.querySelectorAll('#' + box + ' button[' + attr + ']'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute(attr) === String(v))); }); }
    function toValve(t) {
      wiz.tube = t; wiz.rec = null; pressed('w-valve', 'data-tube', t.id);
      if (map) map.stop(); if (run) run.stop();
      show('w-load', true); show('w-point', false); show('w-driver', false); pressed('w-load', 'data-ohms', '');
      document.getElementById('w-loadnote').textContent = 'The transformer\'s primary is three times the ' + App.short(t.name) + '\'s plate resistance, ' + K.ohms(W.primaryFor(t), 2) + ', a usual start for a single-ended triode; its copper and inductance are typical for its size.';
      document.getElementById('w-load').scrollIntoView({ behavior: K.reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
    function toLoad(ohms) {
      var t = wiz.tube; pressed('w-load', 'data-ohms', ohms);
      if (map) map.stop(); if (run) run.stop();
      wiz.rec = W.blank(t, { ohms: ohms, modules: App.modules });
      var e = W.evaluate(wiz.rec, env, levelFor(wiz.rec.type)), cs = e.chain.stages[0], o = W.sweepOpts(e.chain, 0, 18);
      show('w-point', true); show('w-driver', false);
      map = V.opmap(document.getElementById('w-map'), { tube: t, opts: o, current: B.candidateAt(t, t.model, cs.va, cs.ia, o), isOut: true, onPick: toPoint });
      document.getElementById('w-point').scrollIntoView({ behavior: K.reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
    function toPoint(c) {
      var t = wiz.tube, rec = W.adopt(wiz.rec, 0, c), rg = W.gridLeak(t), bmax = 1.15 * W.plateSupply(rec, 0);
      wiz.point = rec; show('w-driver', true);
      document.getElementById('w-need').textContent = 'At ' + K.sig(c.va, 3) + ' V and ' + K.amps(c.ia, 3) + ' the ' + App.short(t.name) + ' gives ' + K.watts(c.pMax, 3) + ' before clipping with ' + K.sig(c.vgSwing, 3) + ' V peak at its grid, from a ' +
        K.ohms(rg, 2) + ' grid leak. Its supply is about ' + f(W.plateSupply(rec, 0), 0) + ' V, so a driver may need up to ' + f(bmax, 0) + ' V.';
      if (run) run.stop();
      run = driverRun(document.getElementById('w-drivers'), c.vgSwing, rg, bmax, function (d) { finish(W.withDriver(rec, d, rg)); }, function (box) {
        box.insertAdjacentHTML('beforeend', '<div class="btns"><button type="button" class="btn" id="w-alone">Use the output stage alone</button></div>');
        document.getElementById('w-alone').addEventListener('click', function () { finish(rec); });
      });
      document.getElementById('w-driver').scrollIntoView({ behavior: K.reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
    function finish(rec) {
      if (map) map.stop(); if (run) run.stop();
      var slot = null, ask = null, msg = '';
      if (wiz.module) {
        var pl = W.place(rec, wiz.module.id, App.modules, App.tubes);
        if (pl.error) msg = 'The ' + wiz.module.name + ' did not go in: ' + pl.error + '.'; else { rec = pl.rec; slot = pl.slot; ask = pl.ask || null; }
      }
      st = one(rec); if (slot) st.slot = slot; st.ask = ask; wiz = null; note = msg;
      save(); render(); st.ask = null;
    }
    main.querySelector('#w-valve').addEventListener('click', function (ev) { var b = ev.target.closest('button[data-tube]'); if (b) toValve(App.tubes[b.getAttribute('data-tube')]); });
    main.querySelector('#w-load').addEventListener('click', function (ev) { var b = ev.target.closest('button[data-ohms]'); if (b) toLoad(+b.getAttribute('data-ohms')); });
    App.cleanup.push(function () { if (map) map.stop(); if (run) run.stop(); });
    if (wiz.tube) toValve(wiz.tube);
  }
})(typeof self !== 'undefined' ? self : this);
