/* SET amp designs: a design's page. The circuit drawn from the record and animated by the bench's own
   waveforms, the curves of any stage at the same level, the author's numbers beside the bench's, supply,
   parts and sources. Code licence: MIT. */
(function (root) {
  'use strict';
  var App = root.App, K = root.Kit, B = root.Bench, Ds = root.Designs, V = root.Views, esc = K.esc, f = App.f, auto = App.auto;

  App.page('design', function (main, params, seg) {
    var d = App.designs[seg[1]];
    if (!d) return App.notFound(main);
    App.title = d.name;
    var taps = App.taps(d), st = { tap: taps ? (d.stages[App.lastTriode(d)].load.tap || taps[0].id) : null, db: -3, mode: 'sig', si: App.lastTriode(d) };
    var base = App.evalDesign(d), e = base, r = e.res, claims = base.claims;
    var tri = App.triodes(d), tree0 = treeOf(d, st.tap);
    st.tree = tree0;

    var html = '<div><p class="kicker">' + esc(Ds.TYPES[d.type]) + (d.ours ? ' · ours' : ' · collected') + '</p><h1>' + esc(d.name) + '</h1><p class="lede">' + esc(d.summary) + '</p></div>' +
      '<p class="note">' + esc(d.designer.name) + (d.designer.org ? ', ' + esc(d.designer.org) : '') + ' · ' + esc(d.source.version || d.date || '') + ' · ' +
        App.ext(d.source.url, d.ours ? 'design record' : 'the author\'s page') + ' · checked ' + esc(d.checked || '–') + ' ' + App.tag(d.status) + '</p>' +
      safetyLine(d, tree0) +
      App.secnav([['circuit', 'Circuit'], ['curves', 'Curves'], ['numbers', 'Numbers'], ['supply', 'Supply'], ['parts', 'Parts'], ['sources', 'Sources']]) +
      '<div class="stats" id="d-stats"></div>' +
      // circuit
      '<section class="sec" id="circuit"><h2>Circuit</h2>' +
        '<div class="controls">' +
          '<label class="ctl grow"><span class="row"><span>Level, below clipping</span><output id="d-lvo"></output></span><input id="d-lv" type="range" min="-30" max="0" step="0.5" value="' + st.db + '" aria-label="Level below clipping, dB"></label>' +
          App.seg('d-mode', 'Show', [['sig', 'Signal'], ['dc', 'Standing current']], st.mode) +
          (taps ? App.seg('d-tap', 'Output tap', taps.map(function (t) { return [t.id, t.label]; }), st.tap) : '') +
        '</div>' +
        '<div class="fig panel" id="d-sch"></div>' +
        '<div id="d-tr"></div>' +
        '<p class="limit" id="d-limit"></p>' +
        '<p class="note">Our own drawing from the record, one channel' + (d.ours ? '' : '; the author\'s schematic is on ' + App.ext(d.source.url, 'the author\'s page')) + '. Each strip under a cell is one cycle of the test tone at that point, from the bench; the dot rides the page\'s one clock. ' +
          'Brass: signal. Blue: standing current, faster where more flows. Red: above 60 V, or a stage at its limit. Click a valve for its curves; click the input, a load or a follower to open its module. Input: ' + esc(inputWords(d) || '–') + '.</p>' +
        modulesList(d) +
      '</section>' +
      // curves
      '<section class="sec" id="curves"><h2>Curves</h2>' +
        (tri.length > 1 ? '<div class="controls">' + App.seg('d-stage', 'Stage', tri.map(function (i) { return [i, (d.stages[i].label || 'Stage ' + (i + 1)) + ' · ' + App.tubeShort(d.stages[i].tube)]; }), st.si) + '</div>' : '') +
        '<div id="d-cv"></div>' +
      '</section>' +
      // numbers
      '<section class="sec" id="numbers"><h2>The author\'s numbers and the bench</h2>' + claimsTable(claims) +
        '<h3>Stages</h3>' + stageTable(d, base.chain, base.res) + '</section>' +
      // supply
      '<section class="sec" id="supply"><h2>Supply</h2>' +
        (tree0 ? '<div class="stats" id="d-sstats"></div><div class="fig panel" id="d-sup"></div>' +
          '<p class="note">One block per supply: the volts and current its model gives, the ripple it leaves (rms) and the heat it makes, and the box it sits in. ' +
          'A supply fed from another hangs off it; the blue marks are the standing current, faster where more flows. Edged red: above 60 V. ' +
          'The hum is each stage\'s supply ripple carried to the output the way signal is, and added as magnitudes: the worst case.</p><h3>As recorded</h3>' : '') +
        supplyList(d, base.res) + '</section>' +
      // parts
      '<section class="sec" id="parts"><h2>Parts</h2>' + partsList(d) + '</section>' +
      // sources
      '<section class="sec" id="sources"><h2>Sources and terms</h2>' +
        ((d.reports || []).length ? '<div class="reports">' + d.reports.map(function (x) { return App.reportBox(x, d.designer.name); }).join('') + '</div>' : '') +
        ((d.notes || []).length ? '<div class="prose small">' + d.notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>' : '') +
        '<blockquote class="terms">' + esc(d.terms.text) + '<div class="note">' + esc(d.terms.from) + '</div></blockquote>' +
        '<p class="note">This record: facts, our drawing and a link, under CC BY-NC-SA 4.0.</p>' +
        '<div class="links"><a href="#/bench?d=' + esc(d.id) + '">Open in the bench</a>' + (d.links || []).map(function (l) { return App.link(l.url, l.title); }).join('') + '</div>' +
      '</section>';
    main.innerHTML = html;
    K.transport(document.getElementById('d-tr'), 'Position in the cycle');

    var sch = null, cv = null;
    function ctx() {
      var tr = B.trace(e.chain, App.levelIn(e.res, st.db), 128), atLimit = st.db >= -0.01, lim = e.res.maxIn.limit;
      return { design: d, chain: e.chain, res: e.res, tr: tr, atLimit: atLimit, tubes: App.tubes, parts: App.parts, modules: App.modules, cellOpens: true, mode: st.mode, tap: st.tap, sel: 'stage' + st.si,
               onCell: function (c) {
                 if (c.mod && App.modules[c.mod]) { location.hash = '#/module/' + c.mod; return; }
                 if (c.kind === 'valve' || c.kind === 'load') { pick(c.stage); document.getElementById('curves').scrollIntoView({ behavior: K.reduced ? 'auto' : 'smooth' }); }
               },
               si: st.si, tube: App.tubes[e.chain.stages[st.si].tubeId], rec: d.stages[st.si], limitWhy: lim && lim.why, limitStage: lim && lim.stage,
               tubeName: function (i) { return App.tubeShort(e.chain.stages[i].tubeId); } };
    }
    function stats() {
      var x = e.res, c = ctx(), lim = x.maxIn.limit, wp = App.watts(x.maxOut.p);
      var dist = c.tr.dist, lvl = d.type === 'power' || d.type === 'headphone' ? App.watts(Math.pow(c.tr.voutPk, 2) / (2 * e.chain.load.ohms)).join(' ') : K.volts(c.tr.voutPk / Math.SQRT2, 3) + ' rms';
      document.getElementById('d-stats').innerHTML =
        App.stat(f(x.gain, 2), '×', 'gain', f(x.gainDb, 1) + ' dB') +
        (d.type === 'preamp' ? App.stat(f(x.maxOut.vrms, 1), 'V rms', 'max before clipping', 'THD ' + App.pct(x.maxOut.thd) + ' %') : App.stat(wp[0], wp[1], 'max before clipping', 'into ' + K.ohms(e.chain.load.ohms, 3) + ', THD ' + App.pct(x.maxOut.thd) + ' %')) +
        App.stat(auto(x.zout), 'Ω', 'output impedance', d.type === 'preamp' ? '' : 'damping ' + f(e.chain.load.ohms / x.zout, 1)) +
        App.stat(x.lf ? f(x.lf, 1) : '–', 'Hz', 'low −3 dB', 'high end not modelled') +
        App.stat(App.pct(dist.thd), '%', 'THD at this level', lvl + ' · H2 ' + App.pct(dist.h2) + ' %', st.db >= -0.01 ? 'limit' : '') +
        App.stat(f(x.current * 1000, 0), 'mA', 'per channel', 'through all stages') +
        humStat(st.tree, e.chain);
      var le = document.getElementById('d-limit');
      le.className = 'limit' + (st.db >= -0.01 ? ' at' : '');
      le.innerHTML = 'Limit: ' + App.limitSentence(e.chain, e.res);
      document.getElementById('d-lvo').textContent = (st.db >= -0.01 ? 'at clipping' : f(st.db, 1) + ' dB') + ' · ' + lvl + ' out';
    }
    var sup = null;
    function supply() {
      var T = st.tree; if (!T) return;
      document.getElementById('d-sstats').innerHTML = supplyStats(T, e.chain);
      if (!sup) sup = V.supplyTree(document.getElementById('d-sup'), { tree: T, design: d }); else sup.update({ tree: T, design: d });
    }
    function draw() {
      var c = ctx();
      if (!sch) sch = V.schematic(document.getElementById('d-sch'), c); else sch.update(c);
      if (!cv) cv = V.curves(document.getElementById('d-cv'), c); else cv.update(c);
      stats();
    }
    function pick(i) {
      st.si = i;
      Array.prototype.forEach.call(main.querySelectorAll('input[name="d-stage"]'), function (r) { r.checked = +r.value === i; });
      draw();
    }
    draw(); supply();
    document.getElementById('d-lv').addEventListener('input', function () { st.db = +this.value; draw(); });
    App.onSeg(main, 'd-mode', function (v) { st.mode = v; sch.mode(v); });
    App.onSeg(main, 'd-tap', function (v) { st.tap = v; e = App.evalDesign(d, v); st.tree = treeOf(d, v); draw(); supply(); });
    App.onSeg(main, 'd-stage', function (v) { pick(+v); });
  });

  // ------------------------------------------------------------------ supplies (E2, E3, E7)
  // the supply tree from the design's modules; null for a design that has no supplies to show
  function treeOf(d, tap) {
    if (!(d.supplies || []).length || !root.Modules || !root.Modules.supplyTree) return null;
    try { return root.Modules.supplyTree(d, { tubes: App.tubes, tap: tap }); } catch (err) { if (root.console) root.console.warn('supply tree: ' + err.message); return null; }
  }
  // the highest voltage a modelled supply reaches, and where
  function modelPeak(T) {
    var hi = null;
    if (T) T.order.forEach(function (id) { var o = T.supplies[id]; if (o.modelled && o.hv && (!hi || Math.abs(o.hv.v) > Math.abs(hi.v))) hi = o.hv; });
    return hi;
  }
  // the safety line: the record's highest voltage and where, and the supply model's when it has one; the higher leads
  function safetyLine(d, T) {
    var mv = d.max_voltage, hi = modelPeak(T), v = hi && Math.abs(hi.v) > Math.abs(mv.v) ? hi.v : mv.v;
    var near = hi && Math.abs(hi.v / mv.v - 1) <= 0.05;
    var words = hi && Math.abs(hi.v / mv.v - 1) > 0.005 ? (near ? ' The supply model gives ' + K.sig(hi.v, 3) + ' V.' : ' The supply model gives ' + K.sig(hi.v, 3) + ' V: ' + hi.where + '.') : '';
    return '<div class="safety"><b>Up to ' + esc(Math.round(v)) + ' V.</b> ' + esc(mv.where + words) + ' Capacitors hold this after switch-off: discharge and measure before you touch anything.</div>';
  }
  function uv(v) { return v >= 1e-3 ? [K.sig(v * 1e3, 2), 'mV'] : v >= 1e-6 ? [K.sig(v * 1e6, 2), 'µV'] : [K.sig(v * 1e9, 2), 'nV']; }
  function humStat(T, chain) {
    if (!T || !T.hum || T.hum.missing || !(T.hum.total_rms > 0)) return '';
    var h = uv(T.hum.total_rms);
    return App.stat(h[0], h[1], 'hum at the output', (T.hum.db_mw != null ? K.sig(T.hum.db_mw, 3) + ' dB re 1 mW into ' + K.ohms(chain.load.ohms, 3) : '') + ', from the supply models');
  }
  function supplyStats(T, chain) {
    var hi = modelPeak(T), out = '';
    if (hi) out += App.stat(K.sig(hi.v, 3), 'V', 'highest voltage', 'supply model: ' + hi.where, 'limit');
    if (T.hum && !T.hum.missing && T.hum.total_rms > 0) { var h = uv(T.hum.total_rms); out += App.stat(h[0], h[1], 'hum at the output', 'ripple at ' + K.sig(T.hum.hz || 100, 3) + ' Hz, carried through the stages'); }
    else out += App.stat('–', '', 'hum at the output', 'a stage\'s supply has no ripple model yet');
    Object.keys(T.heat.boxes).forEach(function (b) { var w = App.watts(T.heat.boxes[b]); out += App.stat(w[0], w[1], 'heat, ' + b, b === 'amplifier' ? 'supplies placed here, valves\' plates and filaments' : 'its supplies'); });
    return out;
  }

  // ------------------------------------------------------------------ tables and lists
  function claimsTable(rows) {
    if (!rows || !rows.length) return '<p class="muted">The author gives no numbers to compare.</p>';
    var tolWord = function (c) { var t = c.claim.tolerance || Ds.TOL[c.claim.kind] || {}; return t.dB != null ? '±' + t.dB + ' dB' : '±' + f(100 * t.rel, 0) + ' %'; };
    return '<div class="tw"><table><thead><tr><th>What the author says</th><th class="num">Author</th><th class="num">Bench</th><th>Verdict</th></tr></thead><tbody>' +
      rows.map(function (c) {
        var u = Ds.UNITS[c.claim.kind], cls = c.verdict === 'agrees' ? 'agrees' : c.verdict === 'differs' ? 'differs' : 'notmod';
        var author = (c.claim.bound === 'below' ? '< ' : '') + Ds.fmt(c.claim.value, u) + ' ' + u;
        return '<tr><td class="words">' + esc(c.claim.text) + (c.claim.bench_note ? '<span class="note">' + esc(c.claim.bench_note) + '</span>' : '') + '</td>' +
          '<td class="num">' + esc(author) + '</td><td class="num">' + esc(c.bench == null ? '–' : Ds.fmt(c.bench, u) + ' ' + u) + '</td>' +
          '<td class="' + cls + '">' + esc(c.verdict) + '<span class="note">within ' + tolWord(c) + '</span></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  App.stageTable = stageTable;
  function stageTable(spec, chain, r) {
    return '<div class="tw"><table><thead><tr><th>Stage</th><th>Valve</th><th class="num">Plate</th><th class="num">Current</th><th class="num">Bias</th><th class="num">Dissipation</th><th class="num lc">ra</th><th class="num lc">gm</th><th class="num lc">µ</th><th class="num">AC load</th><th class="num">Gain</th><th class="num">Supply needed</th></tr></thead><tbody>' +
      spec.stages.map(function (s, i) {
        var x = r.stages[i], c = chain.stages[i];
        if (x.kind === 'follower') return '<tr><td class="words">' + esc(s.label || 'Follower') + '</td><td>follower</td><td class="num">–</td><td class="num">' + f(s.ia_mA || 0, 0) + ' mA</td><td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="num">' + esc(K.ohms(s.rin_ohm || 0, 3)) + ' in</td><td class="num">' + f(x.gain, 2) + '</td><td class="num">–</td></tr>';
        var paPct = x.paLimit ? x.pa / x.paLimit : null;
        return '<tr><td class="words">' + esc(s.label || 'Stage ' + (i + 1)) + '</td><td>' + App.link('#/tube/' + c.tubeId, App.tubeShort(c.tubeId)) + '</td>' +
          '<td class="num">' + f(x.va, 0) + ' V</td><td class="num">' + f(x.ia * 1000, x.ia < 0.01 ? 1 : 0) + ' mA</td>' +
          '<td class="num">' + f(x.vg, Math.abs(x.vg) < 10 ? 2 : 1) + ' V</td>' +
          '<td class="num' + (paPct > 1 ? ' differs' : '') + '">' + f(x.pa, 2) + ' W' + (paPct ? ' · ' + f(100 * paPct, 0) + ' %' : '') + '</td>' +
          '<td class="num">' + esc(K.ohms(x.ra, 3)) + '</td><td class="num">' + f(x.gm * 1000, 2) + '</td><td class="num">' + f(x.mu, 1) + '</td>' +
          '<td class="num">' + esc(K.ohms(x.R, 3)) + '</td><td class="num">' + f(Math.abs(x.gain), 2) + '</td>' +
          '<td class="num">' + (x.supply ? f(x.supply, 0) + ' V' : 'set by the load') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="note">Bias from the bench\'s valve model for the stage\'s plate voltage and current, from the filament mid-point or cathode. Dissipation against the valve\'s rating. gm in mA/V. Gain from grid to the next element.</p>';
  }
  function inputWords(d) { var i = d.input; return typeof i === 'string' ? i : i ? i.text : ''; }
  // every module the design uses, where, and whether its numbers rest on an assumed value
  function modulesList(d) {
    var us = Ds.modulesUsed(d);
    if (!us.length) return '';
    return '<h3>Modules in this design</h3><div class="mods">' + us.map(function (u) {
      var m = App.modules[u.use]; if (!m) return '';
      var a = root.Modules.assumed(m);
      return '<p class="small"><span class="muted">' + esc(u.where) + '</span> · ' + App.link('#/module/' + m.id, m.name) + (a.length ? ' ' + App.assumedTag(a.map(function (x) { return x.note; }).join(' ')) : '') +
        (m.verdict && /differs/.test(m.verdict) ? ' ' + App.verdictTag(m.verdict) : '') + '</p>';
    }).join('') + '</div>';
  }
  function supplyList(d, r) {
    var rows = (d.supplies || d.supply || []).map(function (s) {
      var m = s.use && App.modules[s.use];
      return [s.rail, esc((s.v != null ? s.v + ' V' : '') + (s.mA != null ? ', ' + s.mA + ' mA' : '')) + (m ? ' · ' + App.link('#/module/' + m.id, m.short) : '') +
        (s.from && typeof s.from === 'string' ? ' <span class="muted">from ' + esc(((d.supplies || []).filter(function (x) { return x.id === s.from; })[0] || {}).rail || s.from) + '</span>' : '') +
        '<div class="words">' + esc(s.how || '') + '</div>' + assumedWords(s, m), true];
    });
    rows.push(['Bench', f(r.current * 1000, 0) + ' mA per channel through the stages, ' + f(2 * r.current * 1000, 0) + ' mA for two channels']);
    return App.facts(rows);
  }
  function assumedWords(s, m) {
    var a = s.assumed || {}, ks = Object.keys(a);
    if (!ks.length || !m) return '';
    return '<div class="words small">' + ks.map(function (k) {
      var q = (m.params || []).filter(function (x) { return x.id === k; })[0], v = (s.params || {})[k];
      var vt = v == null ? '' : q && q.choices && q.choice_labels ? q.choice_labels[q.choices.map(String).indexOf(String(v))] || String(v) : v + (q && q.unit ? ' ' + q.unit : '');
      return App.assumedTag() + ' ' + esc((q ? q.label : k) + (vt ? ' ' + vt : '') + ': ' + a[k]);
    }).join('<br>') + '</div>';
  }
  function partsList(d) {
    var rows = (d.parts || []).map(function (p) {
      var x = App.parts[p.part];
      return [p.role, App.link('#/part/' + p.part, x ? x.name : p.part) + (p.qty ? ' <span class="muted">× ' + esc(p.qty) + '</span>' : '') + (x && x.status !== 'checked' ? ' ' + App.tag(x.status) : ''), true];
    });
    return rows.length ? App.facts(rows) : '<p class="muted">No parts recorded.</p>';
  }
})(typeof self !== 'undefined' ? self : this);
