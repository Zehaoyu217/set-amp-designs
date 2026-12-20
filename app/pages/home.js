/* SET amp designs: the start page and the library. Code licence: MIT. */
(function (root) {
  'use strict';
  var App = root.App, K = root.Kit, Ds = root.Designs, D = App.D, esc = K.esc, f = App.f;

  function designRow(d) {
    var e = App.evalDesign(d), r = e.res, w = App.watts(r.maxOut.p);
    var nums = 'gain ' + f(r.gainDb, 1) + ' dB · ' + (d.type === 'preamp' ? 'max ' + K.volts(r.maxOut.vrms, 3) + ' rms' : 'max ' + w.join(' ')) + ' · out ' + K.ohms(r.zout, 3);
    return '<a class="row" href="#/design/' + esc(d.id) + '">' +
      '<div><div class="name">' + esc(d.name) + '</div><div class="by">' + esc(d.designer.name) + (d.designer.org ? ', ' + esc(d.designer.org) : '') + (d.ours ? ' <span class="tag ours">ours</span>' : '') + '</div></div>' +
      '<div><p class="kicker">' + esc(Ds.TYPES[d.type]) + '</p><div class="chain">' + esc(App.chainWords(d)) + '</div></div>' +
      '<div class="nums">' + esc(nums) + '<br>' + esc(e.claims.length ? App.agreeLine(e.claims) : 'no author numbers to compare') + ' ' + App.tag(d.status) + '</div></a>';
  }
  App.designRow = designRow;

  App.page('home', function (main) {
    var n = D.designs.length, nt = D.tubes.length, np = D.parts.length, nm = (D.modules || []).length;
    var kinds = {}; D.designs.forEach(function (d) { kinds[d.type] = (kinds[d.type] || 0) + 1; });
    var feat = ['plinth-45'].concat(D.designs.filter(function (d) { return !d.ours; }).map(function (d) { return d.id; })).filter(function (id, i, a) { return App.designs[id] && a.indexOf(id) === i; }).slice(0, 5);
    main.innerHTML =
      '<div class="g12"><div class="c8"><p class="kicker">Single-ended triode amplifiers</p><h1>SET amp designs</h1>' +
        '<p class="lede">A library of single-ended triode designs, and a bench that works out any combination from data-sheet valve models: gain, power, output impedance, distortion, the supply it needs and its parts. Every number names its source.</p></div>' +
        '<div class="c4 stats">' + App.stat(String(n), '', 'designs', ['headphone', 'preamp', 'power'].map(function (k) { return (kinds[k] || 0) + ' ' + Ds.TYPES[k].toLowerCase(); }).join(' · ')) +
          App.stat(String(nt), '', 'valves', 'each fitted to its sheet') + App.stat(String(np), '', 'parts', 'facts and reports') + (nm ? App.stat(String(nm), '', 'modules', 'reusable boards') : '') + '</div></div>' +
      '<div class="links"><a href="#/bench">Open the bench</a><a href="#/library">Browse the library</a><a href="#/tubes">Valves and their models</a><a href="#/parts">Parts and what designers report</a>' + (nm ? '<a href="#/modules">Modules</a>' : '') + '</div>' +
      '<section><h2>A few designs</h2><div class="rows">' + feat.map(function (id) { return designRow(App.designs[id]); }).join('') + '</div></section>' +
      '<section class="g12"><div class="c6"><h2>How the bench works</h2><div class="prose">' +
        '<p>Each valve is a Koren model fitted to rows of its own data sheet. Some rows are held back from the fit and used to check it, and the error on those rows is shown wherever the valve is used.</p>' +
        '<p>A sine is run through the whole chain, stage by stage, so harmonics that cancel between stages cancel here too. The chain stops where the first stage leaves class A1: a grid reaching 0 V, or plate current near cut-off.</p>' +
        '<p>Every design page draws its circuit from the record and animates it with the bench\'s own waveforms, so what moves on the screen is what the numbers say.</p></div></div>' +
        '<div class="c6"><h2>Our first design</h2><a href="plinth45.html" class="panel fig" style="display:block"><img src="assets/plinth45-home.png" width="1280" height="720" alt="The Plinth 45 headphone amplifier in its 3D viewer" style="display:block;width:100%;height:auto"></a>' +
        '<p class="note">Plinth 45: C3g, interstage transformer, 45. ' + App.link('plinth45.html', 'Project page') + ' · ' + App.link('plinth45-viewer.html', '3D viewer') + ' · ' + App.link('#/design/plinth-45', 'its page') + '</p></div></section>' +
      '<section><h2>What is collected, and how</h2><div class="prose muted">' +
        '<p>Designs come from designers\' own sites and print-era classics. A collected design is recorded as facts, our own drawing and a link: the author\'s schematics and words stay on the author\'s site, under the author\'s terms, which each page quotes. Nothing here is for commercial use.</p>' +
        '<p>A power or headphone amplifier counts as SET when its output stage is a single-ended triode, or a pentode wired as one. In a preamplifier, every gain stage is.</p></div></section>';
  });

  App.page('library', function (main, params) {
    App.title = 'Library';
    var st = { t: params.t || 'all', q: params.q || '', v: params.v || '' };
    var outs = {}; D.designs.forEach(function (d) { var i = App.lastTriode(d); outs[d.stages[i].tube] = 1; });
    var outOpts = Object.keys(outs).sort(function (a, b) { return App.tubeShort(a).localeCompare(App.tubeShort(b)); });
    var btn = function (k, label) { return '<button type="button" data-t="' + k + '"' + (st.t === k ? ' class="on"' : '') + '>' + label + '</button>'; };
    main.innerHTML = '<div><p class="kicker">Library</p><h1>Designs</h1><p class="lede">' + D.designs.length + ' designs. Each one\'s circuit is drawn from its record and checked by the bench against the author\'s own numbers.</p></div>' +
      '<div class="controls"><div class="filters"><span class="lbl">Kind</span>' + btn('all', 'All') + btn('headphone', 'Headphone') + btn('preamp', 'Preamp') + btn('power', 'Power') + btn('ours', 'Ours') + btn('collected', 'Collected') + '</div>' +
        '<label class="f grow">Output valve<select id="l-v"><option value="">any</option>' + outOpts.map(function (id) { return '<option value="' + esc(id) + '"' + (st.v === id ? ' selected' : '') + '>' + esc(App.tubeShort(id)) + '</option>'; }).join('') + '</select></label>' +
        '<label class="f grow">Search<input type="text" id="l-q" value="' + esc(st.q) + '" placeholder="name, designer or valve"></label></div>' +
      '<div class="rows" id="l-rows"></div>';
    function render() {
      var q = st.q.toLowerCase();
      var list = D.designs.filter(function (d) {
        if (!(st.t === 'all' || d.type === st.t || (st.t === 'ours' && d.ours) || (st.t === 'collected' && !d.ours))) return false;
        if (st.v && d.stages[App.lastTriode(d)].tube !== st.v) return false;
        return !q || (d.name + ' ' + d.designer.name + ' ' + (d.designer.org || '') + ' ' + App.chainWords(d)).toLowerCase().indexOf(q) >= 0;
      });
      document.getElementById('l-rows').innerHTML = list.map(designRow).join('') || '<p class="muted">No design matches.</p>';
      Array.prototype.forEach.call(main.querySelectorAll('.filters button'), function (b) { b.classList.toggle('on', b.dataset.t === st.t); });
      var qs = [st.t !== 'all' ? 't=' + st.t : '', st.v ? 'v=' + encodeURIComponent(st.v) : '', st.q ? 'q=' + encodeURIComponent(st.q) : ''].filter(Boolean).join('&');
      if (history.replaceState) history.replaceState(null, '', '#/library' + (qs ? '?' + qs : ''));
    }
    render();
    Array.prototype.forEach.call(main.querySelectorAll('.filters button'), function (b) { b.addEventListener('click', function () { st.t = b.dataset.t; render(); }); });
    document.getElementById('l-v').addEventListener('change', function () { st.v = this.value; render(); });
    document.getElementById('l-q').addEventListener('input', function () { st.q = this.value; render(); });
  });
})(typeof self !== 'undefined' ? self : this);
