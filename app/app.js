/* SET amp designs: the app core. window.App: data indexes, formatting, the evaluation cache and the router.
   Pages (app/pages/*.js) register with App.page(name, fn); routing starts on DOMContentLoaded, after every
   page has registered. Needs bench.js, designs.js, data.js and kit.js. Code licence: MIT. */
(function (root) {
  'use strict';
  var D = root.SET_DATA, B = root.Bench, Ds = root.Designs, K = root.Kit, esc = K.esc;
  function byId(list) { var o = {}; (list || []).forEach(function (x) { o[x.id] = x; }); return o; }
  // format 2 designs name their modules: the engine gets the registry, and every page reads one shape
  var MODS = byId(D.modules || []);
  Ds.setModules(MODS);
  // the supply models read rectifier laws and diode drops from the parts bank
  if (root.Modules && root.Modules.setParts) root.Modules.setParts(byId(D.parts));
  D.designs = D.designs.map(Ds.normalize);
  var App = root.App = {
    D: D, tubes: byId(D.tubes), parts: byId(D.parts), designs: byId(D.designs), modules: MODS, models: D.models || {},
    pages: {}, title: '', esc: esc
  };

  // ------------------------------------------------------------------ formatting
  function f(v, d) { return v == null || !isFinite(v) ? '–' : (+v).toFixed(d); }
  function auto(v) { if (v == null || !isFinite(v)) return '–'; var a = Math.abs(v); return a >= 100 ? f(v, 0) : a >= 10 ? f(v, 1) : f(v, 2); }
  function pct(r) { if (r == null || !isFinite(r)) return '–'; var p = 100 * r; return p < 0.1 ? f(p, 3) : p < 1 ? f(p, 2) : f(p, 1); }
  function short(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  App.f = f; App.auto = auto; App.pct = pct; App.short = short;
  App.tubeName = function (id) { return App.tubes[id] ? App.tubes[id].name : id; };
  App.tubeShort = function (id) { return short(App.tubeName(id)); };
  App.chainWords = function (d) { return d.stages.filter(function (s) { return s.kind !== 'follower'; }).map(function (s) { return App.tubeShort(s.tube); }).join(' → '); };
  App.link = function (href, text, cls) { return '<a href="' + esc(href) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(text) + '</a>'; };
  App.ext = function (href, text) { return href ? '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(text) + '</a>' : esc(text); };
  App.tag = function (status) { return status === 'checked' ? '<span class="tag ok">checked</span>' : '<span class="tag check">to check</span>'; };
  App.assumedTag = function (note) { return '<span class="tag assumed"' + (note ? ' title="' + esc(note) + '"' : '') + '>assumed</span>'; };
  App.verdictTag = function (v) {
    var cls = v === 'agrees' ? 'ok' : /differs/.test(v) ? 'check' : '';
    return '<span class="tag ' + cls + '">' + esc(v === 'agrees' ? 'checks agree' : v === 'no checks' ? 'no check yet' : v) + '</span>';
  };
  App.loadWord = function (d) { return d.type === 'power' ? 'speaker' : d.type === 'headphone' ? 'headphones' : 'next amplifier'; };
  App.stat = function (v, unit, l, s, cls) {
    return '<div class="stat' + (cls ? ' ' + cls : '') + '"><div class="v">' + v + (unit ? '<small>' + esc(unit) + '</small>' : '') + '</div><div class="l">' + esc(l) + '</div>' + (s ? '<div class="s">' + esc(s) + '</div>' : '') + '</div>';
  };
  App.watts = function (p) { return p == null ? ['–', ''] : p < 1 ? [f(p * 1000, 0), 'mW'] : [p < 10 ? f(p, 2) : f(p, 1), 'W']; };
  App.lastTriode = function (spec) { for (var i = spec.stages.length - 1; i >= 0; i--) if (spec.stages[i].kind !== 'follower') return i; return 0; };
  App.triodes = function (spec) { var o = []; spec.stages.forEach(function (s, i) { if (s.kind !== 'follower') o.push(i); }); return o; };
  App.taps = function (d) { var L = d.stages[App.lastTriode(d)].load || {}; return L.taps || null; };

  // ------------------------------------------------------------------ evaluation, cached per design and tap
  var cache = {};
  App.evalDesign = function (d, tap) {
    var key = d.id + '|' + (tap || '');
    if (!cache[key]) {
      var ch = Ds.toChain(d, App.tubes, tap ? { tap: tap } : {}), res = B.evaluate(ch);
      cache[key] = { chain: ch, res: res, claims: tap ? null : Ds.checkClaims(d, App.tubes) };
    }
    return cache[key];
  };
  App.agreeLine = function (claims) {
    var a = claims.filter(function (c) { return c.verdict === 'agrees'; }).length;
    return a + ' of ' + claims.length + ' author numbers agree with the bench';
  };
  // the input that gives a level `db` below the chain's clipping point (db <= 0)
  App.levelIn = function (res, db) { return res.maxIn.vinPk * Math.pow(10, db / 20); };

  App.limitSentence = function (chain, r, atLevel) {
    var lim = r.maxIn.limit;
    if (!lim) return 'No stage reaches its limit.';
    var s = chain.stages[lim.stage], who = (s.label || 'Stage ' + (lim.stage + 1)) + ' (' + App.tubeShort(s.tubeId) + ')';
    var why = lim.why === 'grid' ? 'its grid reaches ' + (s.gridLimit || 0) + ' V' : 'its plate current falls near cut-off';
    var others = r.stages.map(function (x, i) { return x.kind === 'triode' && i !== lim.stage ? App.tubeShort(chain.stages[i].tubeId) + ' at ' + f(100 * x.driveUse, 0) + ' % of its bias' : null; }).filter(Boolean);
    return '<b>' + esc(who) + '</b> stops first, where ' + esc(why) + ', at ' + esc(K.volts(r.maxIn.vinPk / Math.SQRT2, 3)) + ' rms in' +
      (others.length ? '. The other stages are then: ' + esc(others.join(', ')) : '') + '.';
  };

  App.fitLine = function (t) {
    var s = (t.fit && t.fit.summary) || [], pick = function (use, kind) { return s.filter(function (g) { return g.use === use && g.kind === kind; })[0]; };
    var cur = pick('fit', 'current'), h2 = pick('check', 'h2'), pw = pick('check', 'power'), out = [];
    if (cur) out.push('static current within ' + auto(cur.meanAbs) + ' % on average');
    if (pw) out.push('held-out power ' + auto(pw.meanAbs) + ' %');
    if (h2) out.push('held-out H2 ' + auto(h2.meanAbs) + (h2.unit === 'dB' ? ' dB' : ' %'));
    if (!(t.datasheet.large || []).length) out.push('no distortion data on the sheet, so distortion is the model\'s shape only');
    if (t.datasheet.fit_note) out.push('outside the usual bands, see the note');
    return out.join('; ') + '.';
  };

  // ------------------------------------------------------------------ small shared pieces of page
  App.reportBox = function (x, by) {
    return '<div class="report"><div class="about">' + esc(x.about) + '</div><p>' + esc(x.said) + '</p><div class="src">' + esc(x.by || by || '') + ' · ' + esc(x.where || '') + ' · ' + App.ext(x.url, 'source') + '</div></div>';
  };
  App.facts = function (rows) {
    return '<dl class="facts">' + rows.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + (x[2] ? x[1] : esc(x[1])) + '</dd>'; }).join('') + '</dl>';
  };
  /* a segmented control: options [[value, label]], name, current value */
  App.seg = function (name, legend, options, value) {
    return '<fieldset class="seg ctl"><legend>' + esc(legend) + '</legend>' + options.map(function (o) {
      return '<label><input type="radio" name="' + esc(name) + '" value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? ' checked' : '') + '><span>' + esc(o[1]) + '</span></label>';
    }).join('') + '</fieldset>';
  };
  App.onSeg = function (scope, name, fn) {
    Array.prototype.forEach.call(scope.querySelectorAll('input[name="' + name + '"]'), function (r) { r.addEventListener('change', function () { if (r.checked) fn(r.value); }); });
  };
  /* sticky section list; marks the section in view */
  App.secnav = function (items) {
    return '<nav class="secnav" aria-label="Sections">' + items.map(function (x) { return '<a href="#' + esc(x[0]) + '" data-sec="' + esc(x[0]) + '">' + esc(x[1]) + '</a>'; }).join('') + '</nav>';
  };
  function wireSecnav(main) {
    var nav = main.querySelector('.secnav'); if (!nav) return;
    nav.addEventListener('click', function (ev) {
      var a = ev.target.closest('a[data-sec]'); if (!a) return;
      ev.preventDefault();
      var el = document.getElementById(a.getAttribute('data-sec')); if (el) el.scrollIntoView({ behavior: K.reduced ? 'auto' : 'smooth' });
    });
    if (!root.IntersectionObserver) return;
    var links = nav.querySelectorAll('a[data-sec]'), io = new root.IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        Array.prototype.forEach.call(links, function (l) { l.classList.toggle('on', l.getAttribute('data-sec') === e.target.id); });
      });
    }, { rootMargin: '-40% 0px -55% 0px' });
    Array.prototype.forEach.call(links, function (l) { var s = document.getElementById(l.getAttribute('data-sec')); if (s) io.observe(s); });
    App.cleanup.push(function () { io.disconnect(); });
  }

  // ------------------------------------------------------------------ router
  App.page = function (name, fn) { App.pages[name] = fn; };
  App.cleanup = [];
  App.params = function (q) {
    var o = {};
    (q || '').split('&').forEach(function (kv) { if (!kv) return; var j = kv.indexOf('='); o[decodeURIComponent(j < 0 ? kv : kv.slice(0, j))] = j < 0 ? '' : decodeURIComponent(kv.slice(j + 1)); });
    return o;
  };
  var NAV = { design: 'library', tube: 'tubes', part: 'parts', module: 'modules' }, lastKey = '';
  App.route = function () {
    var main = document.getElementById('main');
    var h = location.hash.replace(/^#\/?/, ''), q = '', i = h.indexOf('?');
    if (i >= 0) { q = h.slice(i + 1); h = h.slice(0, i); }
    var seg = h.split('/'), view = seg[0] || 'home', params = App.params(q);
    // a hash that names a section on this page (#circuit) is not a route
    if (seg.length === 1 && view !== 'home' && !App.pages[view] && document.getElementById(view)) return;
    Array.prototype.forEach.call(document.querySelectorAll('.top nav a[data-v]'), function (a) {
      var v = a.getAttribute('data-v'); a.classList.toggle('on', v === view || NAV[view] === v);
    });
    var key = view + '/' + (seg[1] || '');
    if (key === lastKey && App.pages[view] && App.pages[view].soft) { App.pages[view].soft(params, seg); return; }
    App.cleanup.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } }); App.cleanup = [];
    K.reset();
    App.title = '';
    try {
      var fn = App.pages[view];
      if (fn) fn(main, params, seg); else App.notFound(main);
      wireSecnav(main);
    } catch (e) {
      main.innerHTML = '<div class="err">Something went wrong drawing this page: ' + esc(e.message) + '</div>';
      if (root.console) console.error(e);
    }
    if (key !== lastKey) { root.scrollTo(0, 0); lastKey = key; }
    document.title = (App.title ? App.title + ' · ' : '') + 'SET amp designs';
  };
  App.notFound = function (main) {
    App.title = 'Not found';
    main.innerHTML = '<div><h1>Not found</h1><p class="lede">No page here. ' + App.link('#/', 'Back to the start') + '.</p></div>';
  };
  root.addEventListener('hashchange', App.route);
  document.addEventListener('DOMContentLoaded', App.route);
})(typeof self !== 'undefined' ? self : this);
