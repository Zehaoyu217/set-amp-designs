/* SET amp designs: modules, as a catalogue and one page each (SPEC 3.4). Code licence: MIT.
   A module page, in order: header, safety line, parameters and the numbers they give, the board closed (as a
   design sees it), the circuit open (ours and generic only), its behaviour, the checks it passed in the build,
   its parts, what its model rests on, designers' reports, and where it is used. */
(function (root) {
  'use strict';
  var App = root.App, K = root.Kit, V = root.Views, Ms = root.Modules, D = App.D, esc = K.esc;
  var ORIGIN = { ours: 'ours', generic: 'generic circuit', 'third-party': 'third-party board' };
  var FIELD = { r_dyn_ohm: ['dynamic resistance', 'Ω'], rout_ohm: ['output resistance', 'Ω'], gain: ['gain', '×'], vf_v: ['forward voltage per diode', 'V'],
                headroom_v: ['minimum headroom', 'V'], heat_band_w: ['expected heat', 'W'], vref_v: ['reference voltage', 'V'], dropout_v: ['dropout', 'V'],
                rr_db: ['ripple rejection', 'dB'], noise_pct: ['output noise', '% of the output'], noise_band_hz: ['band of that noise figure', 'Hz'],
                psr_db: ['supply rejection', 'dB'], noise_ua_rms: ['measured noise', 'µA rms'], noise_range_ua: ['measured noise below 2 A', 'µA rms'],
                noise_max_a: ['current that noise range holds to', 'A'], ripple_ok_preamp_mv_pp: ['raw ripple it accepts for a preamp', 'mV peak to peak'],
                ripple_ok_power_mv_pp: ['raw ripple it accepts for a power stage', 'mV peak to peak'], 'raw.vf_v': ['Schottky drop per diode', 'V'],
                'raw.rd_ohm': ['Schottky resistance per diode', 'Ω'], 'raw.reg': ['filament transformer regulation', '%', 100],
                'raw.rated_x': ['filament winding rating', '× the filament current'], raw_examples: ['raw supplies in the note\'s table', ''],
                i_min_mA: ['least current to stay lit', 'mA'], i_max_mA: ['most current it may carry', 'mA'], zener_min_mA: ['least current for a zener diode', 'mA'] };
  // a basis value in its label's unit: "10 Hz to 10 kHz", "10 %", "12 rows"
  function fieldVal(v, f) {
    var unit = f[1] || '', sc = f[2] || 1;
    function one(x) { var t = Ms.fmtNum(typeof x === 'number' ? Number((x * sc).toPrecision(6)) : x); return unit ? t + (/ [kM]$/.test(t) ? '' : ' ') + unit : t; }
    if (Array.isArray(v)) return v.length && typeof v[0] === 'object' ? v.length + ' rows' : v.map(one).join(' to ');
    return one(v);
  }

  function ev(d) { return App.evalDesign(d); }
  function contexts(m) {
    var us = Ms.uses(m, D.designs, App.tubes, ev), ex = Ms.exampleContext(m, App.tubes);
    return us.concat(ex ? [ex] : []);
  }
  function statText(x) {
    var v = x.v;
    if (x.unit === 'Ω') return K.ohms(v, 3);
    if (x.unit === 'W') return K.watts(v, 3);
    if (x.unit === 'mA') return K.sig(v, 3) + ' mA';
    if (x.unit === 'Hz') return K.hertz(v, 3);
    if (x.unit === 'dB') return K.sig(v, 3) + ' dB';
    if (x.unit === '×') return K.sig(v, 3) + ' ×';
    return K.sig(v, x.unit === 'V' ? 4 : 3) + (x.unit ? ' ' + x.unit : '');
  }
  function statHtml(x) {
    var t = statText(x), sp = t.lastIndexOf(' '), num = sp > 0 ? t.slice(0, sp) : t, unit = sp > 0 ? t.slice(sp + 1) : '';
    return '<div class="stat"><div class="v">' + esc(num) + (unit ? '<small>' + esc(unit) + '</small>' : '') + '</div><div class="l">' + esc(K.cap(x.label)) + '</div>' +
      '<div class="s">' + esc(x.sub || '') + (x.assumed ? ' ' + App.assumedTag('rests on an assumed value') : '') + '</div></div>';
  }
  function originWords(m) { return ORIGIN[m.origin.type] + (m.origin.designer ? ', by ' + m.origin.designer : ''); }

  // ------------------------------------------------------------------ the catalogue
  App.page('modules', function (main) {
    App.title = 'Modules';
    var html = '<div><h1>Modules</h1><p class="lede">' + D.modules.length + ' reusable parts of a circuit: bias, plate loads, coupling, inputs and supplies. ' +
      'Each has typed ports, a model the bench computes, and checks it passed in the build. Third-party boards are recorded by their published behaviour and are never drawn open.</p></div>';
    Ms.KIND_ORDER.forEach(function (k) {
      var g = D.modules.filter(function (m) { return m.kind === k; });
      if (!g.length) return;
      html += '<section><h2>' + esc(Ms.KINDS[k]) + '</h2><div class="rows">' + g.map(row).join('') + '</div></section>';
    });
    main.innerHTML = html;
  });
  function row(m) {
    var u = contexts(m)[0] || null, p = Ms.paramsFor(m, u && u.params), st = Ms.stats(m, p, u).slice(0, 3);
    var used = (m.used_in || []).length;
    return '<a class="mrow" href="#/module/' + esc(m.id) + '">' + V.boardGlyph(m, 64, 40) +
      '<div><div class="name">' + esc(m.name) + '</div><div class="kind">' + esc(originWords(m)) + '</div></div>' +
      '<div class="nums">' + st.map(function (x) { return esc(statText(x)) + ' <span class="faint">' + esc(x.label) + '</span>'; }).join(', ') +
        '<br><span class="faint">' + esc(used ? 'in ' + used + ' place' + (used > 1 ? 's' : '') + (u ? '; shown with ' + u.label : '') : (u ? u.label : 'in no design yet')) + '</span></div>' +
      '<div class="st">' + App.tag(m.status, 'module') + ' ' + App.verdictTag(m.verdict) + (Ms.assumed(m).length ? ' ' + App.assumedTag() : '') + '</div></a>';
  }

  // ------------------------------------------------------------------ one module
  App.page('module', function (main, params, seg) {
    var m = App.modules[seg[1]];
    if (!m) return App.notFound(main);
    App.title = m.name;
    var ctxs = contexts(m), st = { ci: 0 }, open = !!(m.inside && m.origin.type !== 'third-party');
    var ctx = function () { return ctxs[st.ci] || null; };
    st.p = Ms.paramsFor(m, ctx() && ctx().params);
    var A = Ms.assumed(m), S = Ms.sourced(m), plots = Ms.behaviour(m, st.p, ctx());
    var secs = [['params', 'Numbers'], ['closed', 'Closed']].concat(open ? [['inside', 'Inside']] : []).concat(plots.length ? [['behaviour', 'Behaviour']] : [])
      .concat([['checks', 'Checks'], ['parts', 'Parts'], ['basis', 'What it rests on']]).concat((m.reports || []).length ? [['reports', 'Reports']] : []).concat([['used', 'Used in']]);

    var html = '<div><p class="kicker">' + esc(Ms.KINDS[m.kind]) + ', ' + esc(ORIGIN[m.origin.type]) + '</p><h1>' + esc(m.name) + '</h1><p class="lede">' + esc(m.summary) + '</p></div>' +
      '<p class="note">' + (m.origin.type === 'third-party' ? 'by ' + esc(m.origin.designer) + ', ' + App.ext(m.origin.url, 'where it is published') + '; ' : '') +
        'ports: ' + esc((m.ports || []).map(function (p) { return p.label; }).join(', ')) + '; model: ' + esc(m.model.kind) + (m.checked ? '; read ' + esc(m.checked) : '') + ' ' + App.tag(m.status, 'module') + ' ' + App.verdictTag(m.verdict) +
        (A.length ? ' ' + App.assumedTag(A.map(function (a) { return a.note; }).join(' ')) : '') + '</p>' +
      '<div id="m-safety"></div>' +
      App.secnav(secs) +
      '<section class="sec" id="params"><h2>Parameters and what they give</h2>' +
        '<div class="controls">' + (ctxs.length > 1 ? '<label class="f grow">Shown with<select id="m-use">' + ctxs.map(function (c, i) { return '<option value="' + i + '">' + esc(c.label) + '</option>'; }).join('') + '</select></label>'
                                                      : ctx() ? '<p class="note grow">Shown with ' + esc(ctx().label) + '.</p>' : '') +
          '<label class="f grow" id="m-tapbox" hidden>Tap<select id="m-tap"></select></label>' +
          (m.params || []).map(function (q) { return App.paramControl(q, 'm'); }).join('') + '</div>' +
        '<div class="stats" id="m-stats"></div>' +
        (ctx() && ctx().example ? '<p class="note">' + esc(m.example.note) + ' No design in the library uses this module yet.</p>' : '') +
      '</section>' +
      '<section class="sec" id="closed"><h2>Closed: as a design sees it</h2><div class="fig panel" id="m-closed"></div>' +
        '<p class="note">' + (m.origin.type === 'third-party' ? 'A third-party board is recorded by what its designer publishes about its behaviour, and is never drawn open here. Its circuit is on ' + App.ext(m.origin.url, 'the designer\'s page') + '. '
                                                             : 'The double line under the top edge marks a module: it opens below. ') +
          'Ports carry their kind; a design may only join ports whose kinds match, and the build refuses one that does not.</p></section>' +
      (open ? '<section class="sec" id="inside"><h2>Inside</h2><div class="fig panel" id="m-open"></div><div id="m-tr"></div><p class="note" id="m-put"></p></section>' : '') +
      (plots.length ? '<section class="sec" id="behaviour"><h2>Behaviour</h2><div class="g12" id="m-beh"></div></section>' : '') +
      '<section class="sec" id="checks"><h2>Checked against</h2>' + checksTable(m) + '</section>' +
      '<section class="sec" id="parts"><h2>Parts</h2><div id="m-bom"></div></section>' +
      '<section class="sec" id="basis"><h2>What its model rests on</h2>' + basis(m, S, A) + '</section>' +
      ((m.reports || []).length ? '<section class="sec" id="reports"><h2>What designers report</h2><div class="reports">' + m.reports.map(function (x) { return App.reportBox(x); }).join('') + '</div></section>' : '') +
      '<section class="sec" id="used"><h2>Used in</h2>' + usedIn(m) +
        '<div class="links"><a href="#/bench?m=' + esc(m.id) + '">Use in a new chain</a></div>' +
        (m.origin.type === 'third-party' ? '<blockquote class="terms">' + esc(m.origin.terms) + '</blockquote>' : '') +
        ((m.notes || []).length ? '<div class="prose small muted">' + m.notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>' : '') +
        ((m.sources || []).length ? '<div class="links">' + m.sources.map(function (s) { return App.ext(s.url, s.title); }).join('') + '</div>' : '') +
      '</section>';
    main.innerHTML = html;

    V.moduleClosed(document.getElementById('m-closed'), m);
    var openView = null, plotViews = [];
    if (open) K.transport(document.getElementById('m-tr'), 'Position in the cycle');

    // a transformer with taps: the tap sets the ratio and the secondary copper, so their sliders step aside
    function taps() {
      var p = st.p, box = document.getElementById('m-tapbox'), has = !!(p.taps && p.taps.length);
      box.hidden = !has;
      ['ratio', 'rs_ohm'].forEach(function (k) { var e = document.getElementById('mp-' + k); if (e) e.closest('label').hidden = has; });
      if (has) document.getElementById('m-tap').innerHTML = p.taps.map(function (t) { return '<option value="' + esc(t.id) + '"' + (String(t.id) === String(p.tap) ? ' selected' : '') + '>' + esc(t.label || t.id) + '</option>'; }).join('');
    }
    document.getElementById('m-tap').addEventListener('change', function () { st.p = Object.assign({}, st.p, { tap: this.value }); refresh(); });
    function refresh() {
      var u = ctx(), p = st.p, saf = Ms.safety(m, p, ctxs.filter(function (c) { return !c.example; }));
      var se = document.getElementById('m-safety');
      se.className = saf.hv ? 'safety' : 'calm';
      se.innerHTML = (saf.hv ? '<b>High voltage.</b> ' : '') + esc(saf.text);
      document.getElementById('m-stats').innerHTML = Ms.stats(m, p, u).map(statHtml).join('');
      // a value the design only guesses carries the tag while it is still the design's value
      (m.params || []).forEach(function (q) {
        var e = document.getElementById('ma-' + q.id), why = u && u.assumed && u.assumed[q.id];
        if (e) e.innerHTML = why && String(p[q.id]) === String((u.params || {})[q.id]) ? ' ' + App.assumedTag(why) : '';
      });
      if (open) {
        var w = Ms.waves(m, p, u);
        if (!openView) openView = V.moduleOpen(document.getElementById('m-open'), { m: m, p: p, u: u, waves: w }); else openView.update({ m: m, p: p, u: u, waves: w });
        document.getElementById('m-put').textContent = 'Drawn from the shared glyphs. Each strip is one cycle at that node, with ' + w.put + '; the dots ride the page\'s one clock. Faint: what the module sits in. Brass: signal. Blue: standing current and DC.';
      }
      var pl = Ms.behaviour(m, p, u), box = document.getElementById('m-beh');
      if (box) {
        if (plotViews.length !== pl.length) {
          box.innerHTML = pl.map(function (x, i) { return '<div class="' + (pl.length > 1 ? 'c6' : 'c12') + '"><h3>' + esc(x.title) + '</h3><div class="fig" id="m-plot' + i + '"></div><p class="note" id="m-pn' + i + '"></p></div>'; }).join('');
          plotViews = pl.map(function (x, i) { return V.plot(document.getElementById('m-plot' + i), x); });
        } else plotViews.forEach(function (v, i) { v.update(pl[i]); });
        pl.forEach(function (x, i) { document.getElementById('m-pn' + i).textContent = x.note || ''; });
      }
      document.getElementById('m-bom').innerHTML = bomTable(Ms.bom(m, p));
    }
    taps(); refresh();

    var sel = document.getElementById('m-use');
    if (sel) sel.addEventListener('change', function () {
      st.ci = +sel.value; st.p = Ms.paramsFor(m, ctx() && ctx().params);
      (m.params || []).forEach(function (q) { App.setParam(q, st.p[q.id], 'm'); });
      taps(); refresh();
    });
    (m.params || []).forEach(function (q) {
      var inp = document.getElementById('mp-' + q.id); if (!inp) return;
      App.setParam(q, st.p[q.id], 'm');
      inp.addEventListener(q.choices ? 'change' : 'input', function () {
        st.p = Object.assign({}, st.p); st.p[q.id] = q.choices ? q.choices[+inp.value] : App.fromSlider(q, +inp.value);
        if (!q.choices) document.getElementById('mo-' + q.id).textContent = App.paramWords(q, st.p[q.id]);
        refresh();
      });
    });
  });

  // ------------------------------------------------------------------ tables and lists
  function num(v, unit) {
    if (v == null || !isFinite(v)) return '–';
    return unit === 'Ω' ? K.ohms(v, 3) : unit === 'W' ? K.watts(v, 3) : K.sig(v, 4) + (unit ? ' ' + unit : '');
  }
  function checksTable(m) {
    var rs = m.results || [];
    if (!rs.length) return '<p class="muted">No known number to check it against yet. Its numbers come from the bench\'s own formulas, shown above.</p>';
    var body = '';
    rs.forEach(function (r) {
      var cls = function (v) { return v === 'agrees' ? 'agrees' : v === 'differs' ? 'differs' : 'notmod'; };
      if (r.rows) {
        body += '<tr><td class="words" colspan="4"><b>' + esc(r.label) + '</b>' + (r.note ? '<span class="note">' + esc(r.note) + '</span>' : '') + '</td></tr>';
        r.rows.forEach(function (q) {
          body += '<tr><td class="words">' + esc(q.text) + (q.note ? '<span class="note">' + esc(q.note) + '</span>' : '') + '</td><td class="num">' + esc(num(q.known, q.unit)) + '<span class="note">' + esc(r.knownWhat || 'the author') + '</span></td>' +
            '<td class="num">' + esc(num(q.model, q.unit)) + '<span class="note">' + esc(r.modelWhat || 'bench') + (r.assumed ? ', with this module' : '') + '</span></td><td class="' + cls(q.verdict) + '">' + esc(q.verdict) + (r.assumed ? ' ' + App.assumedTag('the bench uses this module\'s assumed values') : '') + '</td></tr>';
        });
        return;
      }
      // a check may be shown in a smaller unit than it is computed in (hum in µV, computed in V)
      var sc = r.scale || 1, un = r.shownUnit || r.unit, sv = function (v) { return v == null ? v : Number((v * sc).toPrecision(4)); };
      var known = r.band ? (r.band[1] != null ? sv(r.band[0]) + ' to ' + sv(r.band[1]) + ' ' + un : 'at least ' + sv(r.band[0]) + ' ' + un) : num(sv(r.known), un);
      body += '<tr><td class="words">' + esc(r.label) + (r.note ? '<span class="note">' + esc(r.note) + '</span>' : '') + '</td>' +
        '<td class="num">' + esc(known) + '<span class="note">' + esc(r.knownWhat) + '</span></td><td class="num">' + esc(num(sv(r.model), un)) + '<span class="note">' + esc(r.modelWhat) + '</span></td>' +
        '<td class="' + cls(r.verdict) + '">' + esc(r.verdict) + (r.assumed ? ' ' + App.assumedTag('this module\'s number rests on an assumed value') : '') + '</td></tr>';
    });
    return '<div class="tw"><table><thead><tr><th>Check</th><th class="num">Known</th><th class="num">Model</th><th>Verdict</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<p class="note">Run by the build against the fitted valves and the designs\' records. A module whose check differs, without a note saying why, stops the build.</p>';
  }
  function bomTable(lines) {
    if (!lines.length) return '<p class="muted">No parts listed.</p>';
    return '<div class="tw"><table><thead><tr><th>Ref</th><th>Role</th><th>Part</th><th class="num">How many</th></tr></thead><tbody>' + lines.map(function (b) {
      var p = b.part && App.parts[b.part];
      return '<tr><td>' + esc(b.ref) + '</td><td class="words">' + esc(b.role) + '</td><td class="words">' + (p ? App.link('#/part/' + p.id, p.name) + (p.status !== 'checked' ? ' ' + App.tag(p.status, 'part') : '') : esc(b.spec || '') + ' <span class="tag">to choose</span>') + '</td>' +
        '<td class="num">' + esc(b.qty) + ' per ' + esc(b.per) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  function basis(m, S, A) {
    var out = '';
    if (S.length) out += '<h3>From a source</h3>' + S.map(function (x) {
      var f = FIELD[x.path.replace(/^model\./, '')] || [x.path, ''];
      return '<p><b>' + esc(K.cap(f[0])) + ': ' + esc(fieldVal(x.value, f)) + '.</b> <span class="muted">“' + esc(x.quote) + '”' + (x.how ? ' ' + esc(x.how) : '') + '</span> ' + App.ext(x.source.url, x.source.title || x.source.id) + '</p>';
    }).join('');
    if (A.length) out += '<h3>Assumed</h3>' + A.map(function (x) {
      var f = FIELD[x.path.replace(/^model\./, '')] || [x.path, ''];
      return '<p><b>' + esc(K.cap(f[0])) + ': ' + esc(fieldVal(x.value, f)) + '</b> ' + App.assumedTag() + ' <span class="muted">' + esc(x.note) + '</span></p>';
    }).join('');
    out += rectifiers(m);
    if (!out) out = '<p class="muted">Nothing beyond its parameters: the bench\'s own formulas, with the values a design gives.</p>';
    return '<div class="prose">' + out + '</div>';
  }
  // a supply's rectifiers: each choice's law, from its own part record (a valve's fitted to its sheet, a diode's drop)
  function rectifiers(m) {
    var q = (m.params || []).filter(function (x) { return x.id === 'rect'; })[0];
    if (!q || !q.choices) return '';
    var rows = q.choices.map(function (id) {
      var p = App.parts[id], R = Ms.rectOf(id);
      if (!p || !R) return '';
      var link = App.link('#/part/' + p.id, p.name) + (p.status !== 'checked' ? ' ' + App.tag(p.status, 'part') : '');
      if (R.valve) {
        var rows2 = (p.rectifier.fit && p.rectifier.fit.rows) || (R.fit && R.fit.rows) || [], worst = 0;
        rows2.forEach(function (r) { if (!r.fitted) worst = Math.max(worst, Math.abs(r.err)); });
        // a valve whose sheet gives its drop, and no typical supply: the law goes through that
        if (!rows2.length) return '<p>' + link + ': <b>' + esc(K.sig(R.law.drop_v, 3) + ' V at ' + R.law.drop_mA + ' mA') + '</b> on a 3/2-power law through the drop its sheet gives.</p>';
        return '<p>' + link + ': <b>' + esc(K.sig(R.law.drop_v, 3) + ' V at ' + R.law.drop_mA + ' mA') + '</b> on a 3/2-power law, fitted to the first of its sheet\'s capacitor-input rows' +
          (rows2.length > 1 ? '; the other ' + (rows2.length - 1) + ' land within ' + esc(K.sig(100 * worst, 2)) + ' %' : '') + '. The sheet\'s mains frequency is not printed: taken as 50 Hz.</p>';
      }
      var dd = p.diode || {};
      return '<p>' + link + ': <b>' + esc(K.sig(R.law.vf_v, 3)) + ' V</b> forward drop per diode' + (dd.if_at_A ? ', typical at ' + esc(dd.if_at_A) + ' A' : '') + ', from its sheet.</p>';
    }).join('');
    return rows ? '<h3>Rectifiers</h3>' + rows : '';
  }
  function usedIn(m) {
    var u = m.used_in || [];
    if (!u.length) return '<p class="muted">No design in the library uses it yet.</p>';
    return '<div class="links">' + u.map(function (x) { var d = App.designs[x.design]; return App.link('#/design/' + x.design, (d ? d.name : x.design) + ': ' + x.where); }).join('') + '</div>';
  }
})(typeof self !== 'undefined' ? self : this);
