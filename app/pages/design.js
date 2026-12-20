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
    var tri = App.triodes(d);

    var html = '<div><p class="kicker">' + esc(Ds.TYPES[d.type]) + (d.ours ? ' · ours' : ' · collected') + '</p><h1>' + esc(d.name) + '</h1><p class="lede">' + esc(d.summary) + '</p></div>' +
      '<p class="note">' + esc(d.designer.name) + (d.designer.org ? ', ' + esc(d.designer.org) : '') + ' · ' + esc(d.source.version || d.date || '') + ' · ' +
        App.ext(d.source.url, d.ours ? 'design record' : 'the author\'s page') + ' · checked ' + esc(d.checked || '–') + ' ' + App.tag(d.status) + '</p>' +
      '<div class="safety"><b>Up to ' + esc(d.max_voltage.v) + ' V.</b> ' + esc(d.max_voltage.where) + ' Capacitors hold this after switch-off: discharge and measure before you touch anything.</div>' +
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
      '<section class="sec" id="supply"><h2>Supply</h2>' + supplyList(d, base.res) + '</section>' +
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
        App.stat(f(x.current * 1000, 0), 'mA', 'per channel', 'through all stages');
      var le = document.getElementById('d-limit');
      le.className = 'limit' + (st.db >= -0.01 ? ' at' : '');
      le.innerHTML = 'Limit: ' + App.limitSentence(e.chain, e.res);
      document.getElementById('d-lvo').textContent = (st.db >= -0.01 ? 'at clipping' : f(st.db, 1) + ' dB') + ' · ' + lvl + ' out';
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
    draw();
    document.getElementById('d-lv').addEventListener('input', function () { st.db = +this.value; draw(); });
    App.onSeg(main, 'd-mode', function (v) { st.mode = v; sch.mode(v); });
    App.onSeg(main, 'd-tap', function (v) { st.tap = v; e = App.evalDesign(d, v); draw(); });
    App.onSeg(main, 'd-stage', function (v) { pick(+v); });
  });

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
        '<div class="words">' + esc(s.how || '') + '</div>', true];
    });
    rows.push(['Bench', f(r.current * 1000, 0) + ' mA per channel through the stages, ' + f(2 * r.current * 1000, 0) + ' mA for two channels']);
    return App.facts(rows);
  }
  function partsList(d) {
    var rows = (d.parts || []).map(function (p) {
      var x = App.parts[p.part];
      return [p.role, App.link('#/part/' + p.part, x ? x.name : p.part) + (p.qty ? ' <span class="muted">× ' + esc(p.qty) + '</span>' : '') + (x && x.status !== 'checked' ? ' ' + App.tag(x.status) : ''), true];
    });
    return rows.length ? App.facts(rows) : '<p class="muted">No parts recorded.</p>';
  }
})(typeof self !== 'undefined' ? self : this);
