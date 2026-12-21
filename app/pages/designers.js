/* SET amp designs: the designers we follow (data/designers), one section each: who they are, where they publish and how
   we may read them; their designs in the library, their boards and parts; stages from their posts, solved on the bench
   from their own parts and set beside their own figures, each ready to open in the Workshop; what waits and why; and
   what they report about valves and parts, in our words with a link. #/designers?d=<id> opens at one designer.
   Needs designers.js and work.js. Code licence: MIT. */
(function (root) {
  'use strict';
  var App = root.App, K = root.Kit, W = root.Work, Dz = root.Designers, esc = K.esc, f = App.f;

  function list() { return (App.D.designers || []).slice(); }
  function rawDesigns() { return Object.keys(App.raw).map(function (k) { return App.raw[k]; }); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }

  App.page('designers', function (main, params) {
    App.title = 'Designers';
    var env = { tubes: App.tubes, modules: App.modules, parts: App.parts };
    var all = list().map(function (dz) {
      var g = Dz.gather(dz, { designs: rawDesigns(), modules: App.D.modules, parts: App.D.parts });
      return { dz: dz, g: g, weight: g.designs.length * 10 + (dz.stages || []).length * 3 + g.modules.length * 2 + g.parts.length };
    }).sort(function (a, b) { return (b.weight - a.weight) || a.dz.name.localeCompare(b.dz.name); });

    var html = '<div><h1>The designers we follow</h1><p class="lede">Designers whose built, published amplifiers we collect. The bench rebuilds each circuit from its parts ' +
      'and sets the results beside the designer\'s own figures. A design joins the library only when it clears the bar at the end of this page.</p>' +
      '<p class="small muted dz-key">Library rows show the bench\'s figures. A row reads "checked" once a person has read its record against the author\'s page, and "to check" until then.</p></div>' +
      App.secnav(all.map(function (x) { return ['dz-' + x.dz.id, x.dz.short || x.dz.name]; }).concat([['bar', 'What gets in']])) +
      all.map(function (x) { return section(x.dz, x.g, env); }).join('') +
      '<section class="sec" id="bar"><h2>What gets in</h2><div class="g12"><div class="c8"><ul class="dz-bar">' +
        '<li>It was built, not only planned.</li>' +
        '<li>It can be rebuilt from what was published: every part that sets a voltage or a current, and those voltages and currents.</li>' +
        '<li>Run from those parts, the bench lands on the designer\'s own figures; where it does not, the design\'s page says why.</li>' +
        '<li>Its designer has a track record of finished builds.</li></ul></div>' +
        '<div class="c4"><p class="small muted">Measured figures count for more than simulated ones. What a designer says about sound, valves or parts stays a report, in our words with a link, and never makes a design. ' +
        'diyAudio is read here only from pages saved by hand.</p></div></div></section>';
    main.innerHTML = html;
    if (params.d && document.getElementById('dz-' + params.d)) {
      // after the router's own scroll to the top
      root.requestAnimationFrame(function () { var el = document.getElementById('dz-' + params.d); if (el) el.scrollIntoView(); });
    }
  });

  function section(dz, g, env) {
    var counts = [g.designs.length ? plural(g.designs.length, 'design') + ' in the library' : '', g.modules.length ? plural(g.modules.length, 'board') : '',
      g.parts.length ? plural(g.parts.length, 'part') : '', (dz.stages || []).length ? plural(dz.stages.length, 'stage') + ' checked' : '',
      (dz.waiting || []).length ? (dz.waiting.length) + ' waiting' : '', g.reports.length ? plural(g.reports.length, 'report') : ''].filter(Boolean);
    var h = '<section class="sec dz" id="dz-' + esc(dz.id) + '">' + (dz.short ? '<p class="kicker">' + esc(dz.short) + '</p>' : '') + '<h2>' + esc(dz.name) + '</h2>' +
      '<div class="g12"><div class="c8 dz-intro"><p class="dz-sum">' + esc(dz.summary) + '</p></div>' +
      '<div class="c4 dz-intro"><p class="note">' + dz.where.map(function (w) { return App.ext(w.url, w.title); }).join(', ') + '</p>' +
      (counts.length ? '<p class="note">' + esc(counts.join(', ')) + '</p>' : '') + '</div></div>';
    if (g.designs.length) {
      h += '<div class="dz-block"><h3>In the library</h3><div class="rows">' + g.designs.map(function (d) { return App.designs[d.id] ? App.designRow(App.designs[d.id], { by: false }) : ''; }).join('') + '</div></div>';
    }
    if (g.modules.length || g.parts.length) {
      var used = {}; g.modules.forEach(function (m) { (m.used_in || []).forEach(function (u) { used[u.design] = 1; }); });
      var nu = Object.keys(used).length;
      h += '<div class="dz-block"><h3>Boards and parts</h3><div class="links">' +
        g.modules.map(function (m) { return App.link('#/module/' + m.id, m.name); }).join('') +
        g.parts.filter(function (p) { return !p.module; }).map(function (p) { return App.link('#/part/' + p.id, p.name); }).join('') + '</div>' +
        (nu ? '<p class="small muted dz-after">' + (g.modules.length > 1 ? 'These boards are' : 'The board is') + ' in ' + plural(nu, 'library design') + '.</p>' : '') + '</div>';
    }
    if ((dz.stages || []).length) {
      h += '<div class="dz-block"><h3>Stages from their posts</h3><p class="small muted">Each stage solved on the bench from its own parts alone, beside the posted figures. It agrees when the current and the plate voltage both land within ' +
        Math.round(Dz.TOL * 100) + ' %; a stage that differs says why.</p><div class="dz-stages">' + dz.stages.map(function (st) { return stageBox(dz, st, env); }).join('') + '</div></div>';
    }
    if ((dz.waiting || []).length) {
      h += '<div class="dz-block"><h3>Waiting</h3><ul class="dz-wait">' + dz.waiting.map(function (x) {
        return '<li><span class="w-what">' + esc(x.what) + '</span><span class="w-why">' + esc(App.glue(x.why)) + (x.url ? ' ' + App.ext(x.url, /diyaudio\.com/.test(x.url) ? 'Open the thread' : 'Open the page') : '') + '</span>' +
          (x.facts ? '<span class="w-facts">' + esc(App.glue(x.facts)) + '</span>' : '') + '</li>';
      }).join('') + '</ul></div>';
    }
    if (g.reports.length) {
      // a long list shows its first few, the rest a tap away
      var first = g.reports.slice(0, 4), rest = g.reports.slice(4);
      h += '<div class="dz-block"><h3>What they report</h3><div class="reports">' + first.map(reportBox).join('') + '</div>' +
        (rest.length ? '<details class="dz-more"><summary>' + esc(rest.length + ' more report' + (rest.length > 1 ? 's' : '')) + '</summary><div class="reports">' + rest.map(reportBox).join('') + '</div></details>' : '') + '</div>';
    }
    // how the site was read and what its terms say: after the work itself, for whoever wants it
    if (dz.reading) h += '<div class="dz-block"><details class="dz-more"><summary>Sources and terms</summary><p class="small muted">' + esc(dz.reading) + '</p></details></div>';
    return h + '</section>';
  }

  function stageBox(dz, st, env) {
    var c = Dz.check(dz, st, env, W), s = st.stated, b = c.bench || {};
    var verdict = c.error ? '<span class="tag check">' + esc('the bench could not solve it') + '</span>' : c.agrees ? '<span class="tag ok">agrees</span>' : '<span class="tag check">differs</span>';
    // the label is our own constant markup; the figures are escaped
    var row = function (label, theirs, bench, unit, d) {
      return '<tr><th scope="row">' + label + '</th><td class="num">' + esc(App.auto(theirs)) + ' ' + unit + '</td><td class="num">' + (c.error ? '–' : esc(f(bench, d)) + ' ' + unit) + '</td></tr>';
    };
    return '<div class="dz-stage"><div class="dz-sh"><h4>' + esc(st.name) + '</h4> ' + verdict + '</div>' +
      '<table class="dz-cmp"><caption class="sr">' + esc(st.name + ': the posted figures beside the bench\'s, worked out from the stage\'s own parts') + '</caption>' +
        '<thead><tr><th scope="col"><span class="sr">Figure</span></th><th scope="col" class="num">Posted</th><th scope="col" class="num">Bench</th></tr></thead><tbody>' +
        row('Plate to ground', s.plate_v, b.plate_v, 'V', 1) + row('Current', s.ia_mA, b.ia_mA, 'mA', 2) + row(st.filament_bias ? "Filament's <span class=\"nw\">lower end</span>" : 'Cathode', s.cathode_v, b.cathode_v, 'V', 2) + '</tbody></table>' +
      (st.bench_note ? '<p class="small">' + esc(App.glue(st.bench_note)) + '</p>' : '') +
      '<p class="st-text">' + esc(App.glue(st.text)) + '</p>' +
      (st.used ? '<p class="small muted">' + esc(App.glue(st.used)) + '</p>' : '') +
      '<div class="links"><a href="#/workshop?stage=' + esc(dz.id + ':' + st.id) + '">Build it in the Workshop</a>' + App.link('#/tube/' + st.tube, 'The ' + App.tubeShort(st.tube)) + '</div></div>';
  }

  function reportBox(it) {
    var x = it.r, on = it.on, links = [];
    if (on) links.push(App.link('#/' + on.kind + '/' + on.id, on.name));
    (x.tubes || []).forEach(function (t) { if (App.tubes[t]) links.push(App.link('#/tube/' + t, App.tubeShort(t))); });
    var src = [esc(x.where || '')].concat(x.url ? [App.ext(x.url, 'source')] : []).filter(Boolean).join(', ');
    return '<div class="report"><div class="about">' + esc(K.cap(x.about)) + '</div><p>' + esc(x.said) + '</p><div class="src">' + src + (links.length ? '; on ' + links.join(', ') : '') + '</div></div>';
  }
})(typeof self !== 'undefined' ? self : this);
