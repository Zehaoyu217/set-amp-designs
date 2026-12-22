/* SET amp designs: the start page and the library. Code licence: MIT. */
(function (root) {
  'use strict';
  var App = root.App, K = root.Kit, Ds = root.Designs, D = App.D, esc = K.esc, f = App.f;

  // a library row: the design and its record's status, the bench's figures and how many of the author's agree. Under the
  // designer's own heading the byline only repeats it: { by: false } leaves it out
  function designRow(d, opts) {
    var r = d.row, w = App.watts(r.p_w), as = Ds.outAssumed(d);   // the bench's figures, worked out by the build
    var nums = esc(App.glue('gain ' + f(r.gain_db, 1) + ' dB, ' + (d.type === 'preamp' ? 'max ' + K.volts(r.v_rms, 3) + ' rms' : 'max ' + w.join(' ')) + ', ')) + '<span class="nw">' + esc('output ' + K.ohms(r.zout, 3)) + (as ? ' ' + App.assumedTag(as) : '') + '</span>';
    var by = opts && opts.by === false ? '' : '<div class="by">' + esc(d.designer.name) + (d.designer.org ? ', ' + esc(d.designer.org) : '') + (d.ours ? ' <span class="tag ours">ours</span>' : '') + '</div>';
    return '<a class="row pic" href="#/design/' + esc(d.id) + '">' + App.lineup(d) +
      '<div><div class="name">' + esc(d.name) + ' ' + App.rowTag(d, D.designs) + '</div>' + by + '</div>' +
      '<div><p class="kicker">' + esc(Ds.TYPES[d.type]) + '</p><div class="chain">' + esc(App.chainWords(d)) + '</div></div>' +
      '<div class="nums">' + nums + '<br>' + esc(r.of ? App.agreeLine(r.agree, r.of) : 'no author numbers to compare') + '</div></a>';
  }
  App.designRow = designRow;

  // the hero: one small board drawn with the site's own symbols. The 45 glows; the signal runs from the source through
  // the valve and its transformer to the headphones, and the supply feeds the transformer. Decoration: the words say it.
  // the hero is an amplifier on the Workshop's own board, lit: the build on the player's bench, else Plinth 45
  function heroArt(rec) {
    var cat = App.workshop.catalogue(), d = App.raw['plinth-45'] || App.raw[Object.keys(App.raw)[0]];
    try { return App.paint() + root.Breadboard.picture(rec || root.Board.open(d, cat), cat, 620); } catch (e) { return ''; }
  }

  App.page('home', function (main) {
    var n = D.designs.length, nt = D.tubes.length, np = D.parts.length, nm = (D.modules || []).length;
    var kinds = {}; D.designs.forEach(function (d) { kinds[d.type] = (kinds[d.type] || 0) + 1; });
    var feat = ['plinth-45'].concat(D.designs.filter(function (d) { return !d.ours; }).map(function (d) { return d.id; })).filter(function (id, i, a) { return App.designs[id] && a.indexOf(id) === i; }).slice(0, 5);
    var ws = App.workshop && App.workshop.front ? App.workshop.front() : null, nx = ws && ws.next;
    var go = nx ? (nx.n === 1 ? 'Start the first mission' : 'Play mission ' + nx.n + ': ' + nx.name) : 'Open the Workshop';
    main.innerHTML =
      '<div class="hm-hero"><div class="hm-copy"><h1>Build a valve amp, brick by brick</h1>' +
        '<p class="lede">Seat a valve, give it a bias, a load and a supply, then switch it on. The bench works out what it plays and what every part has to carry, from the parts you placed: speaker amps, headphone amps and line stages.</p>' +
        '<div class="btns">' + (ws && ws.save ? '<a class="btn primary" href="#/workshop/build">Continue: ' + esc(ws.save.name) + '</a>' : '') +
          '<a class="btn' + (ws && ws.save ? '' : ' primary') + '" href="' + (nx ? '#/workshop?mission=' + esc(nx.id) : '#/workshop') + '">' + esc(go) + '</a><a class="btn" href="#/workshop">All missions and sets</a></div></div>' +
        '<div class="hm-art" aria-hidden="true">' + heroArt(ws && ws.save && ws.save.rec) + '</div></div>' +
      (ws ? '<section class="hm-sec" aria-labelledby="hm-m"><h2 id="hm-m">Missions</h2><p class="lede">Eight short builds, one idea each. Every mission has three stars: the goal, a quality line and a stretch.</p>' + ws.missions + '</section>' +
        '<section class="hm-sec" aria-labelledby="hm-f"><h2 id="hm-f">Or build freely</h2>' + ws.starts + '</section>' : '') +
      '<section class="hm-sec" aria-labelledby="hm-l"><h2 id="hm-l">The library and the bench</h2>' +
        '<p class="lede">A library of single-ended triode designs, and a bench that works out any combination from data-sheet valve models: gain, power, output impedance, distortion, the supply it needs and its parts. Every number names its source.</p>' +
        '<div class="stats">' + App.stat(String(n), '', 'designs', ['headphone', 'preamp', 'power'].map(function (k) { return (kinds[k] || 0) + ' ' + Ds.TYPES[k].toLowerCase(); }).join(', ')) +
          App.stat(String(nt), '', 'valves', 'each fitted to its sheet') + App.stat(String(np), '', 'parts', 'facts and reports') + (nm ? App.stat(String(nm), '', 'modules', 'reusable boards') : '') + '</div>' +
        '<div class="links"><a href="#/bench">Open the bench</a><a href="#/library">Browse the library</a><a href="#/tubes">Valves and their models</a><a href="#/parts">Parts and what designers report</a>' + (nm ? '<a href="#/modules">Modules</a>' : '') + '</div></section>' +
      '<section class="hm-sec" aria-labelledby="hm-d"><h2 id="hm-d">A few designs</h2><div class="rows">' + feat.map(function (id) { return designRow(App.designs[id]); }).join('') + '</div></section>' +
      '<section class="g12"><div class="c6 hm-sec"><h2>How the bench works</h2><div class="prose">' +
        '<p>Each valve is a Koren model fitted to rows of its own data sheet. Some rows are held back from the fit and used to check it, and the error on those rows is shown wherever the valve is used.</p>' +
        '<p>A sine is run through the whole chain, stage by stage, so harmonics that cancel between stages cancel here too. The chain stops where the first stage leaves class A1: a grid reaching 0 V, or plate current near cut-off.</p>' +
        '<p>Driven past that, a grid draws current, as in Koren\'s SPICE models: it loads whatever drives the grid, and through a coupling capacitor it holds the grid lower while the tone lasts. ngspice, running the same circuit, agrees with the bench on every design.</p>' +
        '<p>Every design page draws its circuit from the record and animates it with the bench\'s own waveforms, so what moves on the screen is what the numbers say.</p></div></div>' +
        '<div class="c6 hm-sec"><h2>Our first design</h2><a href="plinth45.html" class="panel fig" style="display:block"><img src="assets/plinth45-home.png" width="1280" height="720" alt="The Plinth 45 headphone amplifier in its 3D viewer" style="display:block;width:100%;height:auto"></a>' +
        '<p class="note">Plinth 45: C3g, interstage transformer, 45. Its ' + App.link('plinth45.html', 'project page') + ', its ' + App.link('plinth45-viewer.html', '3D viewer') + ' and ' + App.link('#/design/plinth-45', 'its page in the library') + '.</p></div></section>' +
      '<section class="hm-sec" aria-labelledby="hm-c"><h2 id="hm-c">What is collected, and how</h2><div class="prose muted">' +
        '<p>Designs come from designers\' own sites and print-era classics. A collected design is recorded as facts, our own drawing and a link: the author\'s schematics and words stay on the author\'s site, under the author\'s terms, which each page quotes. Nothing here is for commercial use.</p>' +
        '<p>A power or headphone amplifier counts as SET when its output stage is a single-ended triode, or a pentode wired as one. In a preamplifier, every gain stage is.</p></div></section>';
  });

  App.page('library', function (main, params) {
    App.title = 'Library';
    var st = { t: params.t || 'all', q: params.q || '', v: params.v || '' };
    var outs = {}; D.designs.forEach(function (d) { var i = App.lastTriode(d); outs[d.stages[i].tube] = 1; });
    var outOpts = Object.keys(outs).sort(function (a, b) { return App.tubeShort(a).localeCompare(App.tubeShort(b)); });
    var btn = function (k, label) { return '<button type="button" data-t="' + k + '"' + (st.t === k ? ' class="on"' : '') + '>' + label + '</button>'; };
    var ours = D.designs.filter(function (d) { return d.ours; }).length;
    main.innerHTML = '<div><h1>Designs</h1><p class="lede">' + (D.designs.length - ours) + ' amplifiers from ' + App.link('#/designers', 'the designers we follow') + ', and ' + (ours === 1 ? 'one' : ours) + ' of our own. The bench, this site\'s circuit simulator, works each one out from its parts and sets the results beside its author\'s.</p>' +
        '<p class="small muted dz-key">' + esc(App.howRead(D.designs, 'the author\'s page')) + '</p>' + App.figuresKey() + '</div>' +
      '<div class="controls"><div class="f"><span>Kind</span><div class="filters" role="group" aria-label="Kind">' + btn('all', 'All') + btn('headphone', 'Headphone') + btn('preamp', 'Preamp') + btn('power', 'Power') + '</div></div>' +
        '<label class="f grow">Output valve<select id="l-v"><option value="">any</option>' + outOpts.map(function (id) { return '<option value="' + esc(id) + '"' + (st.v === id ? ' selected' : '') + '>' + esc(App.tubeShort(id)) + '</option>'; }).join('') + '</select></label>' +
        '<label class="f grow">Search<input type="text" id="l-q" value="' + esc(st.q) + '" placeholder="name, designer or valve"></label></div>' +
      '<div><p class="small muted" id="l-n" role="status"></p><div class="rows dz-after" id="l-rows"></div></div>';
    function render() {
      var q = st.q.toLowerCase();
      var list = D.designs.filter(function (d) {
        if (!(st.t === 'all' || d.type === st.t)) return false;
        if (st.v && d.stages[App.lastTriode(d)].tube !== st.v) return false;
        return !q || (d.name + ' ' + d.designer.name + ' ' + (d.designer.org || '') + ' ' + App.chainWords(d)).toLowerCase().indexOf(q) >= 0;
      });
      document.getElementById('l-n').textContent = list.length === D.designs.length ? list.length + ' designs' : list.length + ' of ' + D.designs.length + ' designs';
      document.getElementById('l-rows').innerHTML = list.map(designRow).join('') || '<p class="muted">No design matches. Clear the search, or choose another kind or valve.</p>';
      Array.prototype.forEach.call(main.querySelectorAll('.filters button'), function (b) { var on = b.dataset.t === st.t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      var qs = [st.t !== 'all' ? 't=' + st.t : '', st.v ? 'v=' + encodeURIComponent(st.v) : '', st.q ? 'q=' + encodeURIComponent(st.q) : ''].filter(Boolean).join('&');
      if (history.replaceState) history.replaceState(null, '', '#/library' + (qs ? '?' + qs : ''));
    }
    render();
    Array.prototype.forEach.call(main.querySelectorAll('.filters button'), function (b) { b.addEventListener('click', function () { st.t = b.dataset.t; render(); }); });
    document.getElementById('l-v').addEventListener('change', function () { st.v = this.value; render(); });
    document.getElementById('l-q').addEventListener('input', function () { st.q = this.value; render(); });
  });
})(typeof self !== 'undefined' ? self : this);
