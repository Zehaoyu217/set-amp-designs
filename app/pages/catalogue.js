/* SET amp designs: valves and parts, as lists and one page each. Code licence: MIT. */
(function (root) {
  'use strict';
  var App = root.App, K = root.Kit, V = root.Views, D = App.D, esc = K.esc, f = App.f, auto = App.auto;

  function kindGroup(t) {
    var k = (t.kind || '').toLowerCase();
    if (/pentode|tetrode|beam/.test(k)) return 'Pentodes and beam valves';
    if (/directly heated/.test(k) && !/indirectly/.test(k)) return (t.limits && t.limits.pa_w >= 8) || /power/.test(k) ? 'Directly heated power triodes' : 'Directly heated small triodes';
    return (t.limits && t.limits.pa_w >= 6) ? 'Indirectly heated power triodes' : 'Small-signal triodes';
  }
  var GROUPS = ['Directly heated power triodes', 'Directly heated small triodes', 'Indirectly heated power triodes', 'Small-signal triodes', 'Pentodes and beam valves'];

  App.page('tubes', function (main, params) {
    App.title = 'Valves';
    var groups = {}; D.tubes.forEach(function (t) { (groups[kindGroup(t)] = groups[kindGroup(t)] || []).push(t); });
    var html = '<div><h1>Valves and their models</h1><p class="lede">' + D.tubes.length + ' valves, each a model fitted to its own data sheet. The rows held back from the fit show how far to trust it.</p><p class="small muted dz-key">' + esc(App.howRead(D.tubes, 'the makers\' sheets', ', and compared most of the limits and capacitances with them a second time')) + '</p></div>';
    GROUPS.forEach(function (g) {
      if (!groups[g]) return;
      html += '<section><h2>' + esc(g) + '</h2><div class="rows">' + groups[g].sort(function (a, b) { return App.short(a.name).localeCompare(App.short(b.name), 'en', { numeric: true }); }).map(function (t) {
        var used = D.designs.filter(function (d) { return d.stages.some(function (s) { return s.tube === t.id; }); }).length;
        return '<a class="row pic" href="#/tube/' + esc(t.id) + '">' + App.valves([{ tube: t.id }], 0.42) + '<div><div class="name">' + esc(App.short(t.name)) + '</div><div class="by">' + esc(t.kind) + '</div></div>' +
          '<div class="nums">' + esc(App.glue(t.filament.v + ' V ' + t.filament.a + ' A; up to ' + (t.limits.va_v || '–') + ' V, ' + (t.limits.pa_w || '–') + ' W')) + '<br>' + (used ? used + ' design' + (used > 1 ? 's' : '') : 'in no design yet') + '</div>' +
          '<div class="nums">' + esc(App.glue(App.fitLine(t))) + ' ' + App.rowTag(t, D.tubes) + '</div></a>';
      }).join('') + '</div></section>';
    });
    main.innerHTML = html;
  });

  // what the sheet measures between the electrodes, in words, and what it says about them
  function capWords(t) {
    var c = t.capacitance_pF || {}, e = root.Work.isDH(t) ? 'filament' : 'cathode';
    var says = { grid_plate: 'grid to plate', grid_cathode: 'grid to cathode', grid_filament: 'grid to ' + e, plate_cathode: 'plate to cathode', plate_filament: 'plate to ' + e, input: 'input', output: 'output', heater_cathode: 'heater to cathode' };
    var list = Object.keys(says).filter(function (k) { return typeof c[k] === 'number'; }).map(function (k) { return says[k] + ' ' + c[k] + ' pF'; }).join(', ');
    return [list && K.cap(list), c.note].filter(Boolean).join('. ');
  }

  App.page('tube', function (main, params, seg) {
    var t = App.tubes[seg[1]]; if (!t) return App.notFound(main);
    App.title = App.short(t.name);
    var lim = t.limits, ds = t.datasheet;
    var facts = [['Kind', t.kind], ['Filament', t.filament.v + ' V, ' + t.filament.a + ' A' + (t.filament.supply ? ', ' + t.filament.supply : '')], ['Base', t.base || '–'],
      ['Plate, max', (lim.va_v || '–') + ' V'], [lim.pa_basis === 'row' ? 'Dissipation, highest row' : 'Dissipation, max', (lim.pa_w || '–') + ' W']];
    if (lim.ia_mA) facts.push(['Current, max', lim.ia_mA + ' mA' + (lim.ia_note ? ': ' + lim.ia_note : '')]);
    if (lim.vg2_v || lim.pg2_w) facts.push(['Screen, max', [lim.vg2_v ? lim.vg2_v + ' V' : '', lim.pg2_w ? lim.pg2_w + ' W' : ''].filter(Boolean).join(', ')]);
    if (lim.ik_mA) facts.push(['Cathode current, max', lim.ik_mA + ' mA']);
    var caps = capWords(t); if (caps) facts.push(['Capacitances', caps]);
    if (ds.convention) facts.push(['Convention', ds.convention]);
    var used = D.designs.filter(function (d) { return d.stages.some(function (s) { return s.tube === t.id; }); });
    main.innerHTML = '<div class="lit-head"><div><p class="kicker">Valve</p><h1>' + esc(t.name) + '</h1><p class="lede">' + esc(t.summary || '') + '</p></div>' + App.valves([{ tube: t.id }], 1) + '</div>' +
      '<p class="note">' + t.sources.map(function (s) { return App.ext(s.url, s.title); }).join(', ') + App.readOn(t) + ' ' + App.tag(t.status) + '</p>' +
      '<section class="g12"><div class="c8"><h2>Plate curves from the model</h2><div id="t-cv"></div></div>' +
        '<div class="c4"><h2>Facts</h2>' + App.facts(facts) + (lim.pa_note ? '<p class="small muted">About the maxima: ' + esc(lim.pa_note) + '</p>' : '') +
        '<h2>Model</h2><p class="note">' + (t.model.law === 'pentode' ? 'Koren pentode: µg2g1 ' : 'Koren: µ ') + f(t.model.mu, 3) + ', ex ' + f(t.model.ex, 3) + ', kg1 ' + f(t.model.kg1, 1) + ', kp ' + f(t.model.kp, 1) + ', kvb ' + f(t.model.kvb, 1) +
          (t.model.law === 'pentode' ? ', kg2 ' + f(t.model.kg2, 1) + '; curves at the screen\'s ' + t.model.vg2 + ' V' : '') + '</p>' +
        '<p class="note">' + esc(App.glue(App.fitLine(t))) + '</p>' + (t.model_note ? '<p class="small">' + esc(App.glue(t.model_note)) + '</p>' : '') +
        (used.length ? '<h2>Used in</h2><div class="links">' + used.map(function (d) { return App.link('#/design/' + d.id, d.name); }).join('') + '</div>' : '') +
      '</div></section>' +
      '<section><h2>How well the model matches the sheet</h2>' + (ds.fit_note ? '<p class="lede">' + (App.outOfBands(t) ? 'Outside the usual bands. ' : '') + esc(ds.fit_note) + '</p>' : '') + fitSummaryTable(t) + fitRowsTable(t) +
        (ds.notes || ds.ratings_note || ds.reading_note ? '<div class="prose small muted">' + [ds.notes, ds.ratings_note, ds.reading_note].filter(Boolean).map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>' : '') + '</section>' +
      sheetLines(t) + saidAbout(t) +
      '<div class="links"><a href="#/bench?t=' + esc(t.id) + '">Try it on the bench</a></div>';
    V.curves(document.getElementById('t-cv'), { tube: t });
  });

  // what the designers we follow report about this valve, in our words, each linking to its designer (#/designers)
  function saidAbout(t) {
    var said = root.Designers ? root.Designers.aboutTube(t.id, D.designers) : [];
    if (!said.length) return '';
    return '<section><h2>What designers report</h2><div class="reports">' + said.map(function (x) {
      return '<div class="report"><div class="about">' + esc(K.cap(x.r.about)) + '</div><p>' + esc(x.r.said) + '</p><div class="src">' +
        App.link('#/designers?d=' + x.dz.id, x.dz.name) + ', ' + App.where(x.r) + '</div></div>';
    }).join('') + '</div></section>';
  }

  // which of the record's figures a line of the sheet stands behind, in words: 'datasheet.points[0].ia_mA' is 'row 1, plate current'
  var ROWS = { points: 'row', ratings: 'output row', large: 'output row', stages: 'amplifier row', pentode_points: 'pentode row', pentode_ratings: 'pentode output row', push_pull_ab1: 'push-pull row', rc_table: 'resistance-coupled row', notes: 'note' };
  var LINE = { va: 'plate voltage', va_v: 'plate voltage', va_max_v: 'plate voltage', vg: 'grid voltage', vg2: 'screen voltage', vg2_v: 'screen voltage', ia_mA: 'plate current', ig2_mA: 'screen current', ia0_mA_per_tube: 'plate current, each', ik_mA: 'cathode current',
    pa_w: 'plate dissipation', pg2_w: 'screen dissipation', vhk_v: 'heater to cathode voltage', rg_fixed_ohm: 'grid resistor with fixed bias', rg_self_ohm: 'grid resistor with cathode bias', rg_max_ohm: 'grid resistor', rg: 'grid resistor', rg_note: 'grid resistor', pa_note: 'about the maxima',
    gm_mAV: 'transconductance', mu: 'amplification factor', mu_g2g1: 'amplification factor, grid 1 to grid 2', ra: 'plate resistance', rk_ohm: 'cathode resistor', rl: 'load', rl_plate_to_plate: 'load, plate to plate', p_w: 'power', p_out_w: 'power', thd_pct: 'distortion', h2_pct: 'second harmonic',
    peak_af_grid_v: 'peak drive', vi_eff: 'drive', vb: 'supply voltage', vout_rms: 'output', part_drive: 'at part drive', convention: 'connection', warmup_s: 'warm-up time', capacitance_pF: 'capacitance', filament_alt: 'heater, other connection',
    grid_plate: 'grid to plate', grid_cathode: 'grid to cathode', grid_filament: 'grid to cathode', plate_cathode: 'plate to cathode', plate_filament: 'plate to cathode', heater_cathode: 'heater to cathode' };
  function lineFor(p, dh) {
    return String(p || '').replace(/\bdatasheet\./g, '').replace(/\b(points|ratings|large|stages|pentode_points|pentode_ratings|push_pull_ab1|rc_table|notes)\b(?:\[([^\]]*)\])?/g, function (m, w, n) {
      var r = /^(\d+)(?:\.\.(\d+))?$/.exec(n || ''); return ROWS[w] + (!r ? 's' : r[2] ? 's ' + (+r[1] + 1) + ' to ' + (+r[2] + 1) : ' ' + (+r[1] + 1));
    }).replace(/\bfilament\.v\b/, 'filament voltage').replace(/\bfilament\.a\b/, 'filament current').replace(/\b[a-z][A-Za-z0-9_]*\b/g, function (w) { return Object.prototype.hasOwnProperty.call(LINE, w) ? LINE[w] : w; }).replace(/([a-z0-9])\.(?=[a-z])/g, '$1, ').replace(/\b(grid|plate) to cathode\b/g, dh ? '$1 to filament' : '$1 to cathode');
  }

  // every number on the page came from a line of the sheet: show those lines, as read (scans keep their OCR noise)
  function sheetLines(t) {
    var q = t.quotes || [];
    if (!q.length) return '';
    var title = function (id) { var s = t.sources.filter(function (x) { return x.id === id; })[0]; return s ? s.title : id; };
    return '<section><details class="lines"><summary>The sheet\'s own lines (' + q.length + ')</summary>' +
      q.map(function (x) {
        var how = x.read ? 'read off the image: ' + x.read.replace(/^by eye( from)?:? */, '') : x.added ? 'added by the editor: ' + x.added : '';
        return '<p class="small"><span class="muted">' + esc(K.cap(lineFor(x['for'], root.Work.isDH(t)))) + ':</span> ' + esc(x.text || '') +
          '<span class="muted"> (' + esc(title(x.source)) + (how ? ', ' + esc(how) : '') + ')</span></p>';
      }).join('') + '</details></section>';
  }

  var KIND = { current: 'plate current', screen: 'screen current', mu: 'µ', ra: 'ra', gm: 'gm', power: 'power', h2: 'second harmonic', h3: 'third harmonic',
    cathode: 'cathode current', gain: 'gain', output: 'output at the row\'s distortion' };
  function fitSummaryTable(t) {
    var pd = t.datasheet.part_drive, withDrive = t.fit.summary.some(function (g) { return g.drive != null; });
    return '<div class="tw"><table><thead><tr><th>Rows</th><th>What</th>' + (withDrive ? '<th>Drive</th>' : '') + '<th class="num">Count</th><th class="num">Mean error</th><th class="num">Mean size</th><th class="num">Worst</th></tr></thead><tbody>' +
      t.fit.summary.map(function (g) {
        var u = g.unit === 'dB' ? ' dB' : ' %';
        return '<tr><td>' + (g.use === 'fit' ? 'fitted' : 'held out') + '</td><td class="words">' + esc(KIND[g.kind] || g.kind) + '</td>' + (withDrive ? '<td>' + (g.drive != null ? esc(App.driveName(g.drive)) : '') + '</td>' : '') + '<td class="num">' + g.n + '</td><td class="num">' + (g.mean > 0 ? '+' : '') + auto(g.mean) + u + '</td><td class="num">' + auto(g.meanAbs) + u + '</td><td class="num">' + (g.worst > 0 ? '+' : '') + auto(g.worst) + u + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="note">Error is model minus sheet. For harmonics in dB, + means the model shows more distortion than the sheet.' +
        (withDrive && pd ? ' Drive is the input peak as a part of full drive, where the peak equals the grid bias. The rows below full drive come from each sheet row by the sheet\'s own rule: ' + esc(pd.rule) : '') + '</p>';
  }
  // a pentode's amplifier rows (E8): the stage as the sheet built it, and the model's cathode current, gain and output
  function ampRowsTable(t) {
    var g = {}, order = [];
    t.fit.rows.forEach(function (r) {
      if (r.at.vb == null) return;
      var k = [r.at.vb, r.at.rl, r.at.rg2, r.at.rk].join('|');
      if (!g[k]) { g[k] = { at: r.at, use: r.use }; order.push(k); }
      g[k][r.kind] = r;
    });
    var two = function (r, dec) { return r ? '<td class="num">' + f(r.sheet, dec) + '</td><td class="num">' + f(r.model, dec) + '</td>' : '<td class="num">–</td><td class="num">–</td>'; };
    return '<h3>Amplifier rows</h3><div class="tw"><table><thead><tr><th>Rows</th><th class="num">Supply</th><th class="num">Ra</th><th class="num">Rg2</th><th class="num">Rk</th>' +
      '<th class="num">Ik, sheet</th><th class="num">model</th><th class="num">Gain, sheet</th><th class="num">model</th><th class="num">Out, sheet</th><th class="num">model</th></tr></thead><tbody>' +
      order.map(function (k) {
        var x = g[k], a = x.at;
        return '<tr><td>' + (x.use === 'fit' ? 'fitted' : 'held out') + '</td><td class="num">' + a.vb + ' V</td><td class="num">' + esc(K.ohms(a.rl, 3)) + '</td><td class="num">' + (a.rg2 != null ? esc(K.ohms(a.rg2, 3)) : '–') + '</td><td class="num">' + (a.rk != null ? esc(K.ohms(a.rk, 3)) : '–') + '</td>' +
          two(x.cathode, 2) + two(x.gain, 0) + two(x.output, 1) + '</tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="note">Ik in mA, outputs in V rms. ' + esc(t.datasheet.stages_note || '') + '</p>';
  }
  function fitRowsTable(t) {
    if (t.datasheet.law === 'pentode') return ampRowsTable(t);
    var rows = t.fit.rows.filter(function (r) { return (r.kind === 'power' || r.kind === 'h2' || r.kind === 'h3') && !r.at.derived; });
    if (!rows.length) return '<p class="note">The sheet gives no power or distortion data, so the bench\'s distortion figures for the ' + esc(App.short(t.name)) + ' come from the model\'s shape alone.</p>';
    var g = {};
    rows.forEach(function (r) { var k = JSON.stringify(r.at); (g[k] = g[k] || { at: r.at, use: r.use })[r.kind] = r; });
    var fmtR = function (r) { if (!r) return '<td class="num">–</td><td class="num">–</td>'; var dec = r.unit === 'W' ? 2 : r.unit === '%' ? 2 : 1; return '<td class="num">' + f(r.sheet, dec) + '</td><td class="num">' + f(r.model, dec) + '</td>'; };
    var unitH = rows.some(function (r) { return r.unit === 'dB below'; }) ? 'dB below' : '%';
    return '<h3>Power and distortion rows</h3><div class="tw"><table><thead><tr><th>Rows</th><th class="num">Plate</th><th class="num">Grid</th><th class="num">Current</th><th class="num">Load</th><th class="num">At</th>' +
      '<th class="num">Power, sheet</th><th class="num">model</th><th class="num">H2, sheet</th><th class="num">model</th><th class="num">H3, sheet</th><th class="num">model</th></tr></thead><tbody>' +
      Object.keys(g).map(function (k) {
        var x = g[k], a = x.at;
        return '<tr><td>' + (x.use === 'fit' ? 'fitted' : 'held out') + '</td><td class="num">' + a.va + ' V</td><td class="num">' + a.vg + ' V</td><td class="num">' + (a.ia_mA != null ? a.ia_mA + ' mA' : '–') + '</td><td class="num">' + esc(K.ohms(a.rl, 3)) + '</td><td class="num">' + (a.at_p_w != null ? a.at_p_w + ' W' : a.at_h2_pct != null ? a.at_h2_pct + ' % H2' : a.at_thd_pct != null ? a.at_thd_pct + ' % total' : 'full drive') + '</td>' +
          fmtR(x.power) + fmtR(x.h2) + fmtR(x.h3) + '</tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="note">Power in watts. Harmonics ' + (unitH === '%' ? 'in % of the fundamental' : 'in dB below the fundamental') + ', the sheet\'s own unit.' +
        (rows.some(function (r) { return r.at.graphical; }) ? ' The sheet worked ' + (rows.every(function (r) { return r.at.graphical; }) ? 'these rows' : 'the rows at full drive') + ' out on its plate curves, with the load line through the zero-signal point, and the bench rates them the same way.' : '') +
        (t.datasheet.part_drive ? ' These are the sheet\'s own rows. The rows at ' + t.datasheet.part_drive.levels.map(App.driveName).join(' and ') + ' are worked out from them by the sheet\'s rule and counted in the table above.' : '') + '</p>';
  }

  App.page('parts', function (main) {
    App.title = 'Parts';
    var kinds = {}; D.parts.forEach(function (p) { (kinds[p.kind] = kinds[p.kind] || []).push(p); });
    var html = '<div><h1>Parts bank</h1><p class="lede">Facts from makers\' own sheets, where each part is used, and what named designers report about it, in our words with a link to theirs. An entry marked "to check" carries only what the designs say, until its maker\'s data is read.</p></div>';
    Object.keys(kinds).sort(function (a, b) { return a.localeCompare(b, 'en', { sensitivity: 'base' }); }).forEach(function (k) {
      html += '<section><h2>' + esc(K.cap(k)) + '</h2><div class="rows">' + kinds[k].map(function (p) {
        var used = (p.used_in || []).map(function (id) { return App.designs[id] ? App.designs[id].name : id; });
        return '<a class="row" href="#/part/' + esc(p.id) + '"><div><div class="name">' + esc(p.name) + '</div><div class="by">' + esc(p.maker || '') + '</div></div>' +
          '<div class="nums">' + (used.length ? 'in ' + esc(used.join(', ')) : 'in no design yet') + '</div>' +
          '<div class="nums">' + ((p.reports || []).length ? p.reports.length + ' designer report' + (p.reports.length > 1 ? 's' : '') + ', ' : '') + App.tag(p.status, 'part') + '</div></a>';
      }).join('') + '</div></section>';
    });
    main.innerHTML = html;
  });

  App.page('part', function (main, params, seg) {
    var p = App.parts[seg[1]]; if (!p) return App.notFound(main);
    App.title = p.name;
    var used = (p.used_in || []).map(function (did) { return App.designs[did]; }).filter(Boolean);
    var html = '<div><p class="kicker">' + esc(K.cap(p.kind)) + '</p><h1>' + esc(p.name) + '</h1><p class="lede">' + esc(p.summary || '') + '</p></div>' +
      '<p class="note">' + esc(p.maker || '') + (p.maker_url ? ', ' + App.ext(p.maker_url, 'maker') : '') + (p.sources || []).map(function (s) { return ', ' + App.ext(s.url, s.title); }).join('') + (p.checked ? '; read ' + esc(p.checked) : '') + ' ' + App.tag(p.status, 'part') + '</p>';
    if (p.module && App.modules[p.module]) html += '<div class="calm">Recorded as a module: its behaviour, the checks it passed and what designers report are on ' + App.link('#/module/' + p.module, 'its module page') + '.</div>';
    if (p.status !== 'checked') html += '<div class="calm">' + esc(p.to_check || 'Facts still to check.') + '</div>';
    html += '<section class="g12"><div class="c6"><h2>Facts</h2>' + ((p.facts || []).length ? App.facts(p.facts) : '<p class="muted">None recorded yet.</p>') + '</div>' +
      '<div class="c6"><h2>Used in</h2>' + (used.length ? '<div class="links">' + used.map(function (d) { return App.link('#/design/' + d.id, d.name); }).join('') + '</div>' : '<p class="muted">No design yet.</p>') +
      ((p.notes || []).length ? '<h2>Notes</h2><div class="prose small">' + p.notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>' : '') + '</div></section>';
    if ((p.reports || []).length) html += '<section><h2>What designers report</h2><div class="reports">' + p.reports.map(function (x) { return App.reportBox(x); }).join('') + '</div></section>';
    main.innerHTML = html;
  });
})(typeof self !== 'undefined' ? self : this);
