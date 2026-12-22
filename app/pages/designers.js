/* SET amp designs: the designers we follow (data/designers): #/designers lists them and says what gets a design in;
   #/designers?d=<id> is one designer's page: who they are, where they publish and how we may read them; their designs in
   the library, their boards and parts; stages from their posts, solved on the bench from their own parts and set beside
   their own figures, each ready to open in the Workshop; what waits and why; and what they report about valves and
   parts, in our words with a link.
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

    var one = all.filter(function (x) { return x.dz.id === params.d; })[0];
    if (one) { onePage(main, all, one, env); return; }
    main.innerHTML = '<div><h1>The designers we follow</h1><p class="lede">' + all.length + ' builders whose amplifiers, boards and findings are collected here. The bench, this site\'s circuit simulator, works each amplifier out from its parts ' +
      'and sets the results beside its builder\'s own figures.</p></div>' +
      '<div class="rows dz-list">' + all.map(function (x) {
        return '<a class="row pic" href="#/designers?d=' + esc(x.dz.id) + '">' + (x.g.designs.length || (x.dz.stages || []).length ? App.valves(theirs(x.dz, x.g), 0.42) : App.valves(x.g.modules.slice(0, 1).map(function (m) { return { module: m.id }; }), 0.8)) + '<div><div class="name">' + esc(x.dz.short || x.dz.name) + '</div>' + (x.dz.short && x.dz.short !== x.dz.name ? '<div class="by">' + esc(x.dz.name) + '</div>' : '') + '</div>' +
          '<div class="dz-what">' + esc(x.dz.summary) + '</div><div class="nums">' + countWords(x.dz, x.g) + '</div></a>';
      }).join('') + '</div>' +
      '<section class="sec" id="bar"><h2>What gets into the library</h2><div class="g12"><div class="c8"><ul class="dz-bar">' +
        '<li>It was built, not only planned.</li>' +
        '<li>It can be rebuilt from what was published: every part that sets a voltage or a current, and those voltages and currents.</li>' +
        '<li>Run from those parts, the bench lands on the designer\'s own figures; where it does not, the design\'s page says why.</li>' +
        '<li>Its designer has a track record of finished builds.</li></ul></div>' +
        '<div class="c4"><p class="small muted">Measured figures count for more than simulated ones. What a designer says about sound, valves or parts stays a report, in our words with a link, and never makes a design. ' +
        'diyAudio is read here only from pages saved by hand.</p></div></div></section>';
  });

  // one designer's page, with the others a tap away
  function onePage(main, all, one, env) {
    var dz = one.dz, nm = dz.short || dz.name; App.title = nm;
    main.innerHTML = '<div><p class="kicker">Designer</p><h1>' + esc(nm) + '</h1>' + (nm !== dz.name ? '<p class="dz-full">' + esc(dz.name) + '</p>' : '') + '<p class="lede">' + esc(dz.summary) + '</p>' +
      '<p class="note">' + dz.where.map(function (w) { return App.ext(w.url, w.title); }).join(', ') + '</p></div>' +
      '<nav class="dz-names" aria-label="Designers"><a href="#/designers">All designers</a>' + all.map(function (x) { return '<a href="#/designers?d=' + esc(x.dz.id) + '"' + (x === one ? ' class="on" aria-current="page"' : '') + '>' + esc(x.dz.short || x.dz.name) + '</a>'; }).join('') + '</nav>' +
      section(dz, one.g, env);
    var row = main.querySelector('.dz-names'); App.scrollRow(row); App.showInRow(row, row.querySelector('.on'), true);
  }

  // the valves a designer builds with: those of their designs (and of the stages they posted), the most used first, five
  // at most, then by size on the shelf
  function theirs(dz, g) {
    var n = {}, H = function (id) { return root.PartArt.formOf(App.tubes[id])[2]; };
    g.designs.concat([{ stages: dz.stages || [] }]).forEach(function (d) { var seen = {}; d.stages.forEach(function (s) { if (s.tube && App.tubes[s.tube] && !seen[s.tube]) { seen[s.tube] = 1; n[s.tube] = (n[s.tube] || 0) + 1; } }); });
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a] || H(b) - H(a); }).slice(0, 5).sort(function (a, b) { return H(b) - H(a); }).map(function (id) { return { tube: id }; });
  }
  // how much of a designer's work is here, each kind on a line of its own
  function countWords(dz, g) {
    return [[g.designs.length ? plural(g.designs.length, 'design') : '', g.modules.length ? plural(g.modules.length, 'board') : '', g.parts.length ? plural(g.parts.length, 'part') : ''].filter(Boolean).join(', '),
      (dz.stages || []).length ? plural(dz.stages.length, 'stage') + ' run on the bench' : '', (dz.waiting || []).length ? dz.waiting.length + ' not in yet' : '',
      g.reports.length ? plural(g.reports.length, 'report') + ' on valves and parts' : ''].filter(Boolean).map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('');
  }

  function section(dz, g, env) {
    var h = '';
    if (g.designs.length) {
      h += '<section class="sec"><h2>In the library</h2><p class="small muted dz-key">The bench, this site\'s circuit simulator, works each one out from its parts. ' + esc(App.howRead(App.D.designs, 'the author\'s page')) + '</p>' + App.figuresKey() + '<div class="rows">' + g.designs.map(function (d) { return App.designs[d.id] ? App.designRow(App.designs[d.id], { by: false }) : ''; }).join('') + '</div></section>';
    }
    if (g.modules.length || g.parts.length) {
      var used = {}; g.modules.forEach(function (m) { (m.used_in || []).forEach(function (u) { used[u.design] = 1; }); });
      var nu = Object.keys(used).length;
      h += '<section class="sec"><h2>Boards and parts</h2><div class="links">' +
        g.modules.map(function (m) { return App.link('#/module/' + m.id, m.name); }).join('') +
        g.parts.filter(function (p) { return !p.module; }).map(function (p) { return App.link('#/part/' + p.id, p.name); }).join('') + '</div>' +
        (nu ? '<p class="small muted dz-after">' + (g.modules.length > 1 ? 'These boards are' : 'The board is') + ' in ' + plural(nu, 'library design') + '.</p>' : '') + '</section>';
    }
    if ((dz.stages || []).length) {
      h += '<section class="sec"><h2>Stages from their posts</h2><p class="small muted dz-key">The bench, this site\'s circuit simulator, works each stage out from its own parts alone, beside the posted figures. A stage agrees when its current and its plate voltage both land within ' +
        Math.round(Dz.TOL * 100) + ' %; one that differs says why.</p><div class="dz-stages">' + dz.stages.map(function (st) { return stageBox(dz, st, env); }).join('') + '</div></section>';
    }
    if ((dz.waiting || []).length) {
      h += '<section class="sec"><h2>Not in the library yet</h2><p class="small muted dz-key">What each one still lacks. ' + App.link('#/designers', 'The list of designers') + ' ends with what gets into the library.</p><ul class="dz-wait">' + dz.waiting.map(function (x) {
        return '<li><span class="w-what">' + esc(x.what) + '</span><span class="w-why">' + esc(App.glue(x.why)) + (x.url ? ' ' + App.ext(x.url, /diyaudio\.com/.test(x.url) ? 'Open the thread' : 'Open the page') : '') + '</span>' +
          (x.facts ? '<span class="w-facts">' + esc(App.glue(x.facts)) + '</span>' : '') + '</li>';
      }).join('') + '</ul></section>';
    }
    if (g.reports.length) {
      // a long list shows its first few, the rest a tap away
      var first = g.reports.slice(0, 4), rest = g.reports.slice(4);
      h += '<section class="sec"><h2>What they report</h2><div class="reports">' + first.map(reportBox).join('') + '</div>' +
        (rest.length ? '<details class="dz-more"><summary>' + esc(rest.length + ' more report' + (rest.length > 1 ? 's' : '')) + '</summary><div class="reports">' + rest.map(reportBox).join('') + '</div></details>' : '') + '</section>';
    }
    // how the site was read and what its terms say: after the work itself, for whoever wants it
    if (dz.reading) h += '<details class="dz-more"><summary>Sources and terms</summary><p class="small muted">' + esc(dz.reading) + '</p></details>';
    return h;
  }

  function stageBox(dz, st, env) {
    var c = Dz.check(dz, st, env, W), s = st.stated, b = c.bench || {};
    var verdict = c.error ? '<span class="tag check">' + esc('the bench could not solve it') + '</span>' : c.agrees ? '<span class="tag ok">agrees</span>' : '<span class="tag differs">differs</span>';
    // the label is our own constant markup; the figures are escaped
    var row = function (label, theirs, bench, unit, d) {
      return '<tr><th scope="row">' + label + '</th><td class="num">' + esc(App.auto(theirs)) + ' ' + unit + '</td><td class="num">' + (c.error ? '–' : esc(f(bench, d)) + ' ' + unit) + '</td></tr>';
    };
    return '<div class="dz-stage"><div class="dz-sh"><h3>' + esc(st.name) + '</h3> ' + verdict + '</div>' +
      '<table class="dz-cmp"><caption class="sr">' + esc(st.name + ': the posted figures beside the bench\'s, worked out from the stage\'s own parts') + '</caption>' +
        '<thead><tr><th scope="col"><span class="sr">Figure</span></th><th scope="col" class="num">Posted</th><th scope="col" class="num">Bench</th></tr></thead><tbody>' +
        row('Plate to ground', s.plate_v, b.plate_v, 'V', 1) + row('Current', s.ia_mA, b.ia_mA, 'mA', 2) + row(st.filament_bias ? "Filament's <span class=\"nw\">lower end</span>" : 'Cathode', s.cathode_v, b.cathode_v, 'V', 2) + '</tbody></table>' +
      '<p class="st-text">' + esc(App.glue(st.text)) + '</p>' +
      (st.bench_note ? '<p class="small muted"><b>Why it differs.</b> ' + esc(App.glue(st.bench_note)) + '</p>' : '') +
      (st.used ? '<p class="small muted">' + esc(App.glue(st.used)) + '</p>' : '') +
      '<div class="links"><a href="#/workshop?stage=' + esc(dz.id + ':' + st.id) + '">Try it in the Workshop</a>' + App.link('#/tube/' + st.tube, 'About the ' + App.tubeShort(st.tube)) + '</div></div>';
  }

  function reportBox(it) {
    var x = it.r, on = it.on, links = [];
    if (on) links.push(App.link('#/' + on.kind + '/' + on.id, on.name));
    (x.tubes || []).forEach(function (t) { if (App.tubes[t]) links.push(App.link('#/tube/' + t, App.tubeShort(t))); });
    return '<div class="report"><div class="about">' + esc(K.cap(x.about)) + '</div><p>' + esc(x.said) + '</p><div class="src">' + [App.where(x), links.length ? 'about ' + (on ? '' : 'the ') + links.join(', ') : ''].filter(Boolean).join(', ') + '</div></div>';
  }
})(typeof self !== 'undefined' ? self : this);
