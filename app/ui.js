/* SET amp designs: the app (home, library, design pages, bench, tubes, parts).
   Plain JavaScript; needs bench.js, designs.js, data.js and draw.js loaded first. Code licence: MIT. */
(function () {
  'use strict';
  var D = window.SET_DATA, B = window.Bench, Ds = window.Designs, Dr = window.Draw, esc = Dr.esc;
  var main = document.getElementById('main');
  var tubes = byId(D.tubes), parts = byId(D.parts), designs = byId(D.designs);

  function byId(list) { var o = {}; list.forEach(function (x) { o[x.id] = x; }); return o; }
  function f(v, d) { return v == null || !isFinite(v) ? '–' : (+v).toFixed(d); }
  function auto(v) { if (v == null || !isFinite(v)) return '–'; var a = Math.abs(v); return a >= 100 ? f(v, 0) : a >= 10 ? f(v, 1) : f(v, 2); }
  function pct(r) { if (r == null || !isFinite(r)) return '–'; var p = 100 * r; return p < 0.1 ? f(p, 3) : p < 1 ? f(p, 2) : f(p, 1); }
  function watts(p) { return p == null ? '–' : p < 1 ? f(p * 1000, 0) + ' mW' : auto(p) + ' W'; }
  function volts(v) { return v == null ? '–' : (Math.abs(v) < 1 ? f(v * 1000, 0) + ' mV' : auto(v) + ' V'); }
  function ohms(r) { return r == null || !isFinite(r) ? '–' : Dr.fmtOhm(r); }
  function tubeName(id) { return tubes[id] ? tubes[id].name : id; }
  function tubeShort(id) { return Dr.shortName(tubeName(id)); }
  function chainWords(d) { return d.stages.filter(function (s) { return s.kind !== 'follower'; }).map(function (s) { return tubeShort(s.tube); }).join(' → '); }
  function link(href, text, cls) { return '<a href="' + esc(href) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(text) + '</a>'; }
  function ext(href, text) { return '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(text) + '</a>'; }
  function badge(status) { return status === 'checked' ? '<span class="badge ok">checked</span>' : '<span class="badge check">to check</span>'; }
  function loadWord(d) { return d.type === 'power' ? 'speaker' : d.type === 'headphone' ? 'headphones' : 'next amplifier'; }

  // ------------------------------------------------------------------ evaluation, cached per design
  var evalCache = {};
  function evalDesign(d) {
    if (!evalCache[d.id]) {
      var ch = Ds.toChain(d, tubes), res = B.evaluate(ch);
      evalCache[d.id] = { chain: ch, res: res, claims: Ds.checkClaims(d, tubes) };
    }
    return evalCache[d.id];
  }
  function agreeLine(claims) {
    var a = claims.filter(function (c) { return c.verdict === 'agrees'; }).length;
    return a + ' of ' + claims.length + ' author numbers agree with the bench';
  }

  // ------------------------------------------------------------------ router
  var lastView = '';
  function route() {
    var h = location.hash.replace(/^#\/?/, ''), q = '', i = h.indexOf('?');
    if (i >= 0) { q = h.slice(i + 1); h = h.slice(0, i); }
    var seg = h.split('/'), view = seg[0] || 'home';
    Array.prototype.forEach.call(document.querySelectorAll('#nav a[data-v]'), function (a) {
      var v = a.getAttribute('data-v');
      a.classList.toggle('on', v === view || (v === 'library' && view === 'design') || (v === 'tubes' && view === 'tube') || (v === 'parts' && view === 'part'));
    });
    var params = {};
    q.split('&').forEach(function (kv) { if (!kv) return; var j = kv.indexOf('='); params[decodeURIComponent(j < 0 ? kv : kv.slice(0, j))] = j < 0 ? '' : decodeURIComponent(kv.slice(j + 1)); });
    try {
      if (view === 'home') home();
      else if (view === 'library') library(params);
      else if (view === 'design') design(seg[1]);
      else if (view === 'bench') bench(params);
      else if (view === 'tubes') tubeList();
      else if (view === 'tube') tube(seg[1]);
      else if (view === 'parts') partList();
      else if (view === 'part') part(seg[1]);
      else notFound();
    } catch (e) {
      main.innerHTML = '<div class="err">Something went wrong drawing this page: ' + esc(e.message) + '</div>';
      if (window.console) console.error(e);
    }
    var key = view + '/' + (seg[1] || '');
    if (key !== lastView) { window.scrollTo(0, 0); lastView = key; }
    document.title = (pageTitle ? pageTitle + ' · ' : '') + 'SET amp designs';
  }
  var pageTitle = '';
  function notFound() { pageTitle = 'Not found'; main.innerHTML = '<h1>Not found</h1><p class="lede">No page here. ' + link('#/', 'Back to the start', 'text-link') + '.</p>'; }

  // ------------------------------------------------------------------ home
  function home() {
    pageTitle = '';
    var rows = D.designs.map(designRow).join('');
    main.innerHTML =
      '<div class="kicker">Single-ended triode amplifiers</div>' +
      '<h1>SET amp designs</h1>' +
      '<p class="lede">A library of single-ended triode designs, and a bench that works out any combination from data-sheet tube models: gain, power, output impedance, distortion, the supply it needs and its parts. Every number names its source.</p>' +
      '<div class="links"><a href="#/bench">Open the bench</a><a href="#/library">Browse the library</a><a href="#/tubes">Tubes and their models</a><a href="#/parts">Parts and what designers report</a></div>' +
      '<h3>Seed designs: one of each kind</h3><div class="rows">' + rows + '</div>' +
      '<div class="cols" style="margin-top:8px">' +
        '<section><h3>How the bench works</h3><div class="prose">' +
        '<p>Each tube is a Koren model fitted to rows of its own data sheet. Some rows are held back from the fit and used to check it, and the error on those rows is shown wherever the tube is used.</p>' +
        '<p>A sine is run through the whole chain, stage by stage, so harmonics that cancel between stages cancel here too. The chain stops where the first stage leaves class A1: a grid reaching 0 V, or plate current near cut-off.</p>' +
        '<p>For each design the bench sets its numbers beside the author\'s and says where they differ, and why when we know.</p></div></section>' +
        '<section><h3>Our first design</h3>' +
        '<a href="plinth45.html" style="display:block;border-radius:10px;overflow:hidden;background:var(--panel)"><img src="assets/plinth45-home.png" width="1280" height="720" alt="The Plinth 45 headphone amplifier in its 3D viewer" style="display:block;width:100%;height:auto"></a>' +
        '<p class="small muted" style="margin-top:10px">Plinth 45: C3g, interstage transformer, 45. ' + link('plinth45.html', 'Project page', 'text-link') + ' · ' + link('plinth45-viewer.html', '3D viewer', 'text-link') + ' · ' + link('#/design/plinth-45', 'on the bench', 'text-link') + '</p></section>' +
      '</div>' +
      '<h3>What is collected, and how</h3><div class="prose small muted">' +
      '<p>Designs come from designers\' own sites, forums and print-era classics. A collected design is recorded as facts, our own signal-chain drawing and a link: the author\'s schematics and words stay on the author\'s site, under the author\'s terms, which each page quotes. Nothing here is for commercial use.</p>' +
      '<p>A power or headphone amplifier counts as SET when its output stage is a single-ended triode, or a pentode wired as one. In a preamplifier, every gain stage is.</p></div>';
  }

  function designRow(d) {
    var e = evalDesign(d), r = e.res;
    var nums = 'gain ' + f(r.gainDb, 1) + ' dB · ' + (d.type === 'preamp' ? 'max ' + volts(r.maxOut.vrms) + ' rms' : 'max ' + watts(r.maxOut.p)) + ' · out ' + ohms(r.zout);
    return '<a class="row" href="#/design/' + esc(d.id) + '">' +
      '<div><div class="name">' + esc(d.name) + '</div><div class="by">' + esc(d.designer.name) + (d.designer.org ? ', ' + esc(d.designer.org) : '') + (d.ours ? ' <span class="badge ours">ours</span>' : '') + '</div></div>' +
      '<div><div class="kicker" style="letter-spacing:.12em">' + esc(Ds.TYPES[d.type]) + '</div><div class="chain">' + esc(chainWords(d)) + '</div></div>' +
      '<div class="nums">' + esc(nums) + '<br>' + esc(agreeLine(e.claims)) + '</div></a>';
  }

  // ------------------------------------------------------------------ library
  function library(params) {
    pageTitle = 'Library';
    var filt = params.t || 'all';
    var list = D.designs.filter(function (d) {
      return filt === 'all' || d.type === filt || (filt === 'ours' && d.ours) || (filt === 'collected' && !d.ours);
    });
    var btn = function (k, label) { return '<button data-t="' + k + '" class="' + (filt === k ? 'on' : '') + '">' + label + '</button>'; };
    main.innerHTML = '<div class="kicker">Library</div><h1>Designs</h1>' +
      '<p class="lede">' + D.designs.length + ' designs so far: one of each kind, to settle the record format before the collection widens.</p>' +
      '<div class="filters">' + btn('all', 'All') + btn('headphone', 'Headphone') + btn('preamp', 'Preamp') + btn('power', 'Power') + btn('ours', 'Ours') + btn('collected', 'Collected') + '</div>' +
      '<div class="rows">' + (list.map(designRow).join('') || '<p class="muted">None yet.</p>') + '</div>';
    Array.prototype.forEach.call(main.querySelectorAll('.filters button'), function (b) {
      b.addEventListener('click', function () { location.hash = '#/library' + (b.dataset.t === 'all' ? '' : '?t=' + b.dataset.t); });
    });
  }

  // ------------------------------------------------------------------ design page
  function design(id) {
    var d = designs[id];
    if (!d) return notFound();
    pageTitle = d.name;
    var e = evalDesign(d), r = e.res;
    var html = '<div class="kicker">' + esc(Ds.TYPES[d.type]) + (d.ours ? ' · ours' : ' · collected') + '</div>' +
      '<h1>' + esc(d.name) + '</h1><p class="lede">' + esc(d.summary) + '</p>' +
      '<div class="meta">' + esc(d.designer.name) + (d.designer.org ? ', ' + esc(d.designer.org) : '') +
        ' · ' + esc(d.source.version || d.date) + ' · ' + ext(d.source.url, d.ours ? 'design record' : 'the author\'s page') +
        ' · checked ' + esc(d.checked) + ' ' + badge(d.status) + '</div>' +
      '<div class="safety"><b>Up to ' + esc(d.max_voltage.v) + ' V.</b> ' + esc(d.max_voltage.where) + ' Capacitors hold this after switch-off: discharge and measure before you touch anything.</div>';
    html += '<h3>Signal chain, as the bench sees it</h3><figure class="chainfig">' +
      Dr.chain(d, r, tubes, { parts: parts, loadWord: loadWord(d) }) + '</figure>' +
      '<p class="small muted" style="margin-top:8px">Our own drawing from the record' + (d.ours ? '' : ': the author\'s schematic is on ' + ext(d.source.url, 'the author\'s page')) + '. Input: ' + esc(d.input || '–') + '.</p>';
    html += statStrip(d, r);
    html += '<p class="limit">' + limitSentence(e.chain, r) + '</p>';
    html += '<h3>The author\'s numbers and the bench</h3>' + claimsTable(e.claims);
    html += '<h3>Stages</h3>' + stageTable(d, e.chain, r);
    html += '<div class="cols"><section><h3>Supply</h3>' + supplyList(d, r) + '</section><section><h3>Parts</h3>' + partsList(d) + '</section></div>';
    if ((d.reports || []).length) html += '<h3>What the designer reports</h3>' + d.reports.map(function (x) { return reportBox(x, d.designer.name); }).join('');
    if ((d.notes || []).length) html += '<h3>Notes</h3><div class="prose small">' + d.notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>';
    html += '<h3>Terms</h3><blockquote class="terms">' + esc(d.terms.text) + '<div class="small" style="margin-top:6px;color:var(--faint)">' + esc(d.terms.from) + '</div></blockquote>' +
      '<p class="small muted" style="margin-top:10px">This record: facts, our drawing and a link, under CC BY-NC-SA 4.0.</p>';
    html += '<div class="links" style="margin-top:26px"><a href="#/bench?d=' + esc(d.id) + '">Open in the bench</a>' + (d.links || []).map(function (l) { return link(l.url, l.title); }).join('') + '</div>';
    main.innerHTML = html;
  }

  function statStrip(d, r) {
    var lf = r.lf;
    var cur = r.current * 1000;
    return '<div class="stats">' +
      stat(f(r.gain, 2) + '<small>×</small>', 'gain', f(r.gainDb, 1) + ' dB') +
      stat(d.type === 'preamp' ? f(r.maxOut.vrms, 1) + '<small>V rms</small>' : (r.maxOut.p < 1 ? f(r.maxOut.p * 1000, 0) + '<small>mW</small>' : f(r.maxOut.p, 1) + '<small>W</small>'), 'max before clipping', 'into ' + ohms(d.load.ohms) + ', THD ' + pct(r.maxOut.thd) + ' %') +
      stat(auto(r.zout) + '<small>Ω</small>', 'output impedance', d.type === 'preamp' ? '' : 'damping ' + f(d.load.ohms / r.zout, 1)) +
      stat(lf ? f(lf, 1) + '<small>Hz</small>' : '–', 'low −3 dB', 'high end not modelled') +
      stat(f(cur, 0) + '<small>mA</small>', 'per channel', 'through all stages') +
      '</div>';
  }
  function stat(v, l, s) { return '<div class="stat"><div class="v">' + v + '</div><div class="l">' + esc(l) + '</div>' + (s ? '<div class="s">' + esc(s) + '</div>' : '') + '</div>'; }

  function limitSentence(chain, r) {
    var lim = r.maxIn.limit;
    if (!lim) return 'No stage reaches its limit.';
    var s = chain.stages[lim.stage], who = (s.label || 'Stage ' + (lim.stage + 1)) + ' (' + tubeShort(s.tubeId) + ')';
    var why = lim.why === 'grid' ? 'its grid reaches ' + (s.gridLimit || 0) + ' V' : 'its plate current falls near cut-off';
    var others = r.stages.map(function (x, i) { return x.kind === 'triode' && i !== lim.stage ? tubeShort(chain.stages[i].tubeId) + ' at ' + f(100 * x.driveUse, 0) + ' % of its bias' : null; }).filter(Boolean);
    return 'Limit: <b>' + esc(who) + '</b> stops first, where ' + esc(why) + ', at ' + volts(r.maxIn.vrms) + ' rms in' + (others.length ? '. The other stages are then: ' + esc(others.join(', ')) : '') + '.';
  }

  function claimsTable(rows) {
    if (!rows.length) return '<p class="muted">The author gives no numbers to compare.</p>';
    var tolWord = function (c) {
      var t = c.claim.tolerance || Ds.TOL[c.claim.kind] || {};
      return t.dB != null ? '±' + t.dB + ' dB' : '±' + f(100 * t.rel, 0) + ' %';
    };
    return '<div class="tw"><table><thead><tr><th>What the author says</th><th class="num">Author</th><th class="num">Bench</th><th>Verdict</th></tr></thead><tbody>' +
      rows.map(function (c) {
        var u = Ds.UNITS[c.claim.kind], cls = c.verdict === 'agrees' ? 'agrees' : c.verdict === 'differs' ? 'differs' : 'notmod';
        var author = (c.claim.bound === 'below' ? '< ' : '') + Ds.fmt(c.claim.value, u) + ' ' + u;
        return '<tr><td class="words">' + esc(c.claim.text) + (c.claim.bench_note ? '<span class="note">' + esc(c.claim.bench_note) + '</span>' : '') + '</td>' +
          '<td class="num">' + esc(author) + '</td><td class="num">' + esc(Ds.fmt(c.bench, u) + ' ' + u) + '</td>' +
          '<td class="' + cls + '">' + esc(c.verdict) + '<span class="note">within ' + tolWord(c) + '</span></td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function stageTable(spec, chain, r) {
    return '<div class="tw"><table><thead><tr><th>Stage</th><th>Tube</th><th class="num">Plate</th><th class="num">Current</th><th class="num">Bias</th><th class="num">Dissipation</th><th class="num lc">ra</th><th class="num lc">gm</th><th class="num lc">µ</th><th class="num">AC load</th><th class="num">Gain</th><th class="num">Supply needed</th></tr></thead><tbody>' +
      spec.stages.map(function (s, i) {
        var x = r.stages[i], c = chain.stages[i];
        if (x.kind === 'follower') return '<tr><td class="words">' + esc(s.label || 'Follower') + '</td><td>follower</td><td class="num">–</td><td class="num">' + f(s.ia_mA || 0, 0) + ' mA</td><td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="num">' + ohms(s.rin_ohm) + ' in</td><td class="num">' + f(x.gain, 2) + '</td><td class="num">–</td></tr>';
        var pa = x.pa, paPct = x.paLimit ? pa / x.paLimit : null;
        return '<tr><td class="words">' + esc(s.label || 'Stage ' + (i + 1)) + '</td><td>' + link('#/tube/' + c.tubeId, tubeShort(c.tubeId)) + '</td>' +
          '<td class="num">' + f(x.va, 0) + ' V</td><td class="num">' + f(x.ia * 1000, x.ia < 0.01 ? 1 : 0) + ' mA</td>' +
          '<td class="num">' + f(x.vg, Math.abs(x.vg) < 10 ? 2 : 1) + ' V</td>' +
          '<td class="num' + (paPct > 1 ? ' differs' : '') + '">' + f(pa, 2) + ' W' + (paPct ? ' · ' + f(100 * paPct, 0) + ' %' : '') + '</td>' +
          '<td class="num">' + ohms(x.ra) + '</td><td class="num">' + f(x.gm * 1000, 2) + '</td><td class="num">' + f(x.mu, 1) + '</td>' +
          '<td class="num">' + ohms(x.R) + '</td><td class="num">' + f(Math.abs(x.gain), 2) + '</td>' +
          '<td class="num">' + (x.supply ? f(x.supply, 0) + ' V' : 'set by the load') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="small muted" style="margin-top:8px">Bias from the bench\'s tube model for the stage\'s plate voltage and current, measured from the filament mid-point or cathode. Dissipation against the tube\'s rating. gm in mA/V. Gain from grid to the next element.</p>';
  }

  function supplyList(d, r) {
    var rows = (d.supply || []).map(function (s) { return '<dt>' + esc(s.rail) + '</dt><dd>' + esc((s.v != null ? s.v + ' V' : '') + (s.mA != null ? ', ' + s.mA + ' mA' : '')) + '<div class="muted" style="font-family:var(--sans);font-size:13.5px">' + esc(s.how) + '</div></dd>'; }).join('');
    return '<dl class="facts">' + rows + '<dt>Bench</dt><dd>' + f(r.current * 1000, 0) + ' mA per channel through the stages, ' + f(2 * r.current * 1000, 0) + ' mA for two channels</dd></dl>';
  }

  function partsList(d) {
    var seen = {};
    var rows = (d.parts || []).map(function (p) {
      seen[p.part] = 1;
      var x = parts[p.part];
      return '<dt>' + esc(p.role) + '</dt><dd>' + link('#/part/' + p.part, x ? x.name : p.part, 'text-link') + (p.qty ? ' <span class="muted">× ' + p.qty + '</span>' : '') + (x && x.status !== 'checked' ? ' <span class="badge check">to check</span>' : '') + '</dd>';
    }).join('');
    return rows ? '<dl class="facts">' + rows + '</dl>' : '<p class="muted">No parts recorded.</p>';
  }

  function reportBox(x, by) {
    return '<div class="report"><div class="about">' + esc(x.about) + '</div><p>' + esc(x.said) + '</p><div class="src">' + esc(x.by || by) + ' · ' + esc(x.where) + ' · ' + ext(x.url, 'source') + '</div></div>';
  }

  // ------------------------------------------------------------------ bench
  var bs = null;            // bench state: { spec, sel, level: {value, unit}, from }
  var recCache = null;

  function encodeSpec(o) {
    var s = unescape(encodeURIComponent(JSON.stringify(o)));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeSpec(t) {
    var s = t.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return JSON.parse(decodeURIComponent(escape(atob(s))));
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function specFromDesign(d) {
    return { from: d.id, name: d.name, type: d.type, stages: clone(d.stages), load: clone(d.load), tap: null };
  }
  function defaultLevel(type) { return type === 'power' ? { value: 1, unit: 'W' } : type === 'headphone' ? { value: 0.2, unit: 'V' } : { value: 1, unit: 'V' }; }

  function bench(params) {
    pageTitle = 'Bench';
    var st = null;
    if (params.s) { try { st = decodeSpec(params.s); } catch (e) { st = null; } }
    if (!st) {
      var d = designs[params.d] || designs['plinth-45'] || D.designs[0];
      var spec = specFromDesign(d);
      st = { spec: spec, sel: lastTriode(spec), level: defaultLevel(d.type) };
    }
    bs = st; recCache = null;
    renderBench();
  }
  function lastTriode(spec) { for (var i = spec.stages.length - 1; i >= 0; i--) if (spec.stages[i].kind !== 'follower') return i; return 0; }
  function saveBench() {
    var url = '#/bench?s=' + encodeSpec(bs);
    if (history.replaceState) history.replaceState(null, '', url); else location.hash = url;
  }

  function renderBench() {
    var opts = D.designs.map(function (d) { return '<option value="' + esc(d.id) + '"' + (bs.spec.from === d.id ? ' selected' : '') + '>' + esc(d.name) + '</option>'; }).join('');
    main.innerHTML = '<div class="kicker">Bench</div><h1>Bench</h1>' +
      '<p class="lede">Start from a design, then change tubes, operating points and loads. The results follow every change, and the link in the address bar keeps this exact setup.</p>' +
      '<div class="bench-top"><label class="f">Start from<select id="b-from">' + opts + '</select></label>' +
      '<button class="btn" id="b-addfront">Add a stage in front</button><button class="btn" id="b-addfol">Add a follower before the last stage</button></div>' +
      '<div class="stages" id="b-stages"></div>' +
      '<div class="loadrow" id="b-load"></div>' +
      '<div id="b-out"></div>';
    renderEditor(); renderLoadRow(); computeBench();
    document.getElementById('b-from').addEventListener('change', function (ev) {
      var d = designs[ev.target.value]; var spec = specFromDesign(d);
      bs = { spec: spec, sel: lastTriode(spec), level: defaultLevel(d.type) }; recCache = null;
      saveBench(); renderBench();
    });
    document.getElementById('b-addfront').addEventListener('click', function () {
      var first = bs.spec.stages[0], t = tubes['d3a'] || D.tubes[0];
      var pt = t.datasheet.points[0];
      bs.spec.stages.unshift({ label: 'New stage', tube: t.id, va_v: pt.va, ia_mA: pt.ia_mA, cathode: { kind: 'bypassed' },
        load: { kind: 'resistor', r_ohm: 47000 }, couple: { c_uF: 0.47, rg_ohm: 220000 } });
      if (first && first.kind !== 'follower' && first.rin_ohm == null) first.rin_ohm = 220000;
      bs.sel = 0; recCache = null; saveBench(); renderEditor(); computeBench();
    });
    document.getElementById('b-addfol').addEventListener('click', function () {
      var at = Math.max(0, bs.spec.stages.length - 1);
      bs.spec.stages.splice(at, 0, { label: 'Follower', kind: 'follower', gain: 0.98, rout_ohm: 100, rin_ohm: 1e6, ia_mA: 10 });
      if (bs.sel >= at) bs.sel++;
      recCache = null; saveBench(); renderEditor(); computeBench();
    });
  }

  function num(k, v, label, step) {
    return '<label class="f">' + esc(label) + '<input type="number" data-k="' + k + '" value="' + (v == null ? '' : esc(v)) + '"' + (step ? ' step="' + step + '"' : ' step="any"') + '></label>';
  }
  function sel(k, v, label, options) {
    return '<label class="f">' + esc(label) + '<select data-k="' + k + '">' + options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  }

  function renderEditor() {
    var box = document.getElementById('b-stages');
    box.innerHTML = bs.spec.stages.map(function (s, i) {
      var head = '<div class="hd"><b>' + esc(s.label || 'Stage ' + (i + 1)) + '</b><span>' +
        '<button class="btn small" data-act="sel" data-i="' + i + '" title="Show this stage\'s curves and operating points">curves</button> ' +
        (bs.spec.stages.length > 1 ? '<button class="btn small" data-act="rm" data-i="' + i + '" title="Remove this stage" aria-label="Remove this stage">remove</button>' : '') + '</span></div>';
      var g;
      if (s.kind === 'follower') {
        g = num('gain', s.gain, 'Gain') + num('rout_ohm', s.rout_ohm, 'Out, Ω') + num('rin_ohm', s.rin_ohm, 'In, Ω') + num('ia_mA', s.ia_mA, 'Current, mA');
      } else {
        var L = s.load || {};
        g = sel('tube', s.tube, 'Tube', D.tubes.map(function (t) { return [t.id, t.name]; })) +
          sel('cathode.kind', (s.cathode || {}).kind || 'bypassed', 'Cathode', [['bypassed', 'bypassed'], ['unbypassed', 'unbypassed'], ['fixed', 'fixed bias'], ['filament-bias', 'filament bias'], ['diodes', 'diodes / LED']]) +
          num('va_v', s.va_v, 'Plate, V') + num('ia_mA', s.ia_mA, 'Current, mA') +
          '<div class="span2">' + sel('load.kind', L.kind, 'Plate load', [['transformer', 'transformer'], ['resistor', 'resistor'], ['ccs', 'constant current'], ['mu-follower', 'gyrator / mu-follower'], ['choke', 'choke']]) + '</div>';
        if (L.kind === 'transformer') {
          if (L.taps) g += '<div class="span2">' + sel('load.tap', L.tap, 'Tap', L.taps.map(function (t) { return [t.id, t.label]; })) + '</div>';
          else g += num('load.ratio', L.ratio, 'Ratio n : 1');
          g += num('load.rp_ohm', L.rp_ohm, 'Primary, Ω') + (L.taps ? '' : num('load.rs_ohm', L.rs_ohm, 'Secondary, Ω')) + num('load.lp_h', L.lp_h, 'Primary, H') + num('load.damping_ohm', L.damping_ohm, 'Across secondary, Ω');
        } else if (L.kind === 'resistor') g += num('load.r_ohm', L.r_ohm, 'Resistor, Ω');
        else if (L.kind === 'ccs') g += num('load.r_dyn_ohm', L.r_dyn_ohm, 'Dynamic, Ω');
        else if (L.kind === 'mu-follower') g += num('load.r_dyn_ohm', L.r_dyn_ohm, 'Dynamic, Ω') + num('load.rout_ohm', L.rout_ohm, 'Out, Ω');
        else if (L.kind === 'choke') g += num('load.l_h', L.l_h, 'Choke, H');
        if (i < bs.spec.stages.length - 1 && bs.spec.stages[i + 1].kind !== 'follower' && L.kind !== 'transformer' && L.kind !== 'mu-follower') {
          g += num('couple.c_uF', (s.couple || {}).c_uF, 'Coupling, µF') + num('couple.rg_ohm', (s.couple || {}).rg_ohm, 'Next grid leak, Ω');
        }
      }
      return '<div class="stagecard' + (bs.sel === i ? ' sel' : '') + '" data-i="' + i + '">' + head + '<div class="grid">' + g + '</div><div class="sub" id="b-sub-' + i + '"></div></div>';
    }).join('');
    box.oninput = onEdit; box.onchange = onEdit;
    box.onclick = function (ev) {
      var b = ev.target.closest('button[data-act]'); if (!b) return;
      var i = +b.dataset.i;
      if (b.dataset.act === 'rm') { bs.spec.stages.splice(i, 1); bs.sel = Math.min(bs.sel, bs.spec.stages.length - 1); if (bs.spec.stages[bs.sel].kind === 'follower') bs.sel = lastTriode(bs.spec); }
      else bs.sel = i;
      recCache = null; saveBench(); renderEditor(); computeBench();
    };
  }

  var editTimer = null;
  function onEdit(ev) {
    var el = ev.target, k = el.dataset && el.dataset.k; if (!k) return;
    var card = el.closest('.stagecard'), i = +card.dataset.i, s = bs.spec.stages[i];
    var structural = el.tagName === 'SELECT';
    if (ev.type === 'input' && structural) return;
    var v = el.tagName === 'SELECT' ? el.value : (el.value === '' ? null : +el.value);
    if (k === 'tube') {
      s.tube = v; var pt = tubes[v].datasheet.points.filter(function (p) { return p.use === 'fit'; })[0] || tubes[v].datasheet.points[0];
      s.va_v = pt.va; s.ia_mA = pt.ia_mA;
    } else if (k === 'load.kind') {
      var defs = { transformer: { ratio: 1, rp_ohm: 0, rs_ohm: 0, lp_h: 50 }, resistor: { r_ohm: 47000 }, ccs: { r_dyn_ohm: 1e6 }, 'mu-follower': { r_dyn_ohm: 1e6, rout_ohm: 100 }, choke: { l_h: 100 } };
      s.load = Object.assign({ kind: v }, defs[v]);
    } else setPath(s, k, v);
    recCache = null;
    if (structural) { saveBench(); renderEditor(); computeBench(); return; }
    clearTimeout(editTimer);
    editTimer = setTimeout(function () { saveBench(); computeBench(); }, 160);
  }
  function setPath(o, k, v) {
    var ks = k.split('.'), x = o;
    for (var j = 0; j < ks.length - 1; j++) { if (x[ks[j]] == null) x[ks[j]] = {}; x = x[ks[j]]; }
    x[ks[ks.length - 1]] = v;
  }

  function renderLoadRow() {
    var box = document.getElementById('b-load');
    var presets = [[38, '38 Ω headphones'], [32, '32 Ω headphones'], [300, '300 Ω headphones'], [8, '8 Ω speaker'], [4, '4 Ω speaker'], [47000, '47 kΩ amplifier input'], [100000, '100 kΩ amplifier input']];
    box.innerHTML = '<label class="f">Load, Ω<input type="number" id="b-ohms" class="wide" step="any" value="' + esc(bs.spec.load.ohms) + '"></label>' +
      '<label class="f">Common loads<select id="b-preset"><option value="">choose</option>' + presets.map(function (p) { return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="f">Distortion at<input type="number" id="b-level" step="any" value="' + esc(bs.level.value) + '"></label>' +
      '<label class="f">Unit<select id="b-unit"><option value="W"' + (bs.level.unit === 'W' ? ' selected' : '') + '>W into the load</option><option value="V"' + (bs.level.unit === 'V' ? ' selected' : '') + '>V rms at the load</option></select></label>';
    var go = function () { saveBench(); computeBench(); };
    document.getElementById('b-ohms').addEventListener('input', function (e) { var v = +e.target.value; if (v > 0) { bs.spec.load.ohms = v; recCache = null; clearTimeout(editTimer); editTimer = setTimeout(go, 160); } });
    document.getElementById('b-preset').addEventListener('change', function (e) { if (!e.target.value) return; bs.spec.load.ohms = +e.target.value; document.getElementById('b-ohms').value = e.target.value; recCache = null; go(); });
    document.getElementById('b-level').addEventListener('input', function (e) { var v = +e.target.value; if (v > 0) { bs.level.value = v; recCache = null; clearTimeout(editTimer); editTimer = setTimeout(go, 160); } });
    document.getElementById('b-unit').addEventListener('change', function (e) { bs.level.unit = e.target.value; recCache = null; go(); });
  }

  function computeBench() {
    var out = document.getElementById('b-out');
    var ch, r;
    try {
      ch = Ds.toChain(bs.spec, tubes, {});
      r = B.evaluate(ch);
    } catch (e) {
      out.innerHTML = '<div class="err">' + esc(e.message) + '. Change the plate voltage or current.</div>';
      return;
    }
    var zl = ch.load.ohms, vout = bs.level.unit === 'W' ? Math.sqrt(bs.level.value * zl) : bs.level.value;
    var dl = B.distortionAt(ch, vout);
    // per-stage lines in the editor cards
    r.stages.forEach(function (x, i) {
      var el = document.getElementById('b-sub-' + i); if (!el) return;
      if (x.kind === 'follower') { el.textContent = 'gain ' + f(x.gain, 2) + ', out ' + ohms(x.zout); return; }
      var paPct = x.paLimit ? x.pa / x.paLimit : null;
      el.innerHTML = 'bias ' + f(x.vg, Math.abs(x.vg) < 10 ? 2 : 1) + ' V · ra ' + ohms(x.ra) + ' · µ ' + f(x.mu, 1) + '<br>' +
        '<span class="' + (paPct > 1 ? 'differs' : '') + '">' + f(x.pa, 2) + ' W' + (paPct ? ' (' + f(100 * paPct, 0) + ' % of rating)' : '') + '</span> · gain ' + f(Math.abs(x.gain), 2);
    });
    var typ = bs.spec.type || 'headphone';
    var lvlWord = bs.level.unit === 'W' ? watts(bs.level.value) : volts(bs.level.value) + ' rms';
    var html = '<div class="stats">' +
      stat(f(r.gain, 2) + '<small>×</small>', 'gain', f(r.gainDb, 1) + ' dB') +
      stat(r.maxOut.p < 1 ? f(r.maxOut.p * 1000, 0) + '<small>mW</small>' : f(r.maxOut.p, 2) + '<small>W</small>', 'max before clipping', volts(r.maxOut.vrms) + ' rms, THD ' + pct(r.maxOut.thd) + ' %') +
      stat(auto(r.zout) + '<small>Ω</small>', 'output impedance', 'damping ' + f(zl / r.zout, 1)) +
      stat(r.lf ? f(r.lf, 1) + '<small>Hz</small>' : '–', 'low −3 dB', '') +
      stat(pct(dl.thd) + '<small>%</small>', 'THD at ' + lvlWord, 'H2 ' + pct(dl.h2) + ' · H3 ' + pct(dl.h3) + ' %' + (dl.clipped ? ' · clips' : '')) +
      stat(f(r.current * 1000, 0) + '<small>mA</small>', 'per channel', 'through all stages') +
      '</div>';
    html += '<p class="limit">' + limitSentence(ch, r) + '</p>';
    html += '<h3>Stages</h3>' + stageTable(bs.spec, ch, r);
    // each stage alone
    var alone = dl.alone.map(function (a) { return tubeShort(ch.stages[a.stage].tubeId) + ' alone: H2 ' + pct(a.h2) + ' %'; });
    html += '<p class="small muted" style="margin-top:6px">At ' + esc(lvlWord) + ': ' + esc(alone.join(' · ')) + '. Harmonics from different stages can add or cancel; the whole-chain figure above counts both.</p>';
    // curves + spectrum
    var si = bs.sel, cs = ch.stages[si];
    if (!cs || cs.kind !== 'triode') { si = lastTriode(bs.spec); cs = ch.stages[si]; }
    var t = tubes[cs.tubeId];
    var top = B.simulate(ch, Math.SQRT2 * r.maxIn.vrms, 64).trace[si];
    var tn = Dr.shortName(t.name), isOut = si === lastTriode(bs.spec);
    html += '<div class="cols" style="margin-top:10px"><section><h3>' + esc(tn) + ': plate curves, load line and swing at clipping</h3><figure class="plot wide">' +
      Dr.curves({ tube: t, op: cs.op, R: cs.R + (cs.rk_ac || 0), swing: { imin: top.iMin, imax: top.iMax }, points: t.datasheet.points }) +
      '</figure><figcaption>Blue: the AC load line. Brass: the swing at the clipping point. Dashed: the dissipation rating. Circles: data-sheet points. Model fit: ' + esc(fitLine(t)) + '</figcaption></section>' +
      '<section><h3>Harmonics at ' + esc(lvlWord) + '</h3><figure class="plot">' + Dr.spectrum(dl.harmonics) + '</figure>' +
      '<figcaption>The whole chain, H2 to H8. Brass: the second harmonic.</figcaption></section></div>';
    html += '<section class="opsec"><h3>Operating points for this ' + esc(tn) + '</h3><p class="small muted" style="max-width:760px">Sweeps plate voltage and current within ' + f(100 * 0.85, 0) + ' % of the ' + esc(tn) + '\'s dissipation rating, for this stage\'s load, and maps ' + (isOut ? 'power before clipping' : 'plate swing before clipping') + ' against distortion at this stage\'s present level.</p>' +
      '<button class="btn primary" id="b-rec">Suggest operating points</button><div id="b-recout"></div></section>';
    out.innerHTML = html;
    document.getElementById('b-rec').addEventListener('click', function () { runRecommend(ch, r, dl, si); });
    if (recCache && recCache.sel === si) showRecommend(recCache, ch, si);
  }

  function fitLine(t) {
    var s = t.fit.summary, pick = function (use, kind) { return s.filter(function (g) { return g.use === use && g.kind === kind; })[0]; };
    var cur = pick('fit', 'current'), h2 = pick('check', 'h2'), pw = pick('check', 'power');
    var parts2 = [];
    if (cur) parts2.push('static current within ' + auto(cur.meanAbs) + ' % on average');
    if (pw) parts2.push('held-out power ' + auto(pw.meanAbs) + ' %');
    if (h2) parts2.push('held-out H2 ' + auto(h2.meanAbs) + (h2.unit === 'dB' ? ' dB' : ' %'));
    if (!(t.datasheet.large || []).length) parts2.push('no distortion data on the sheet, so distortion is the model\'s shape only');
    return parts2.join('; ') + '.';
  }

  function runRecommend(ch, r, dl, si) {
    var box = document.getElementById('b-recout');
    box.innerHTML = '<p class="small muted">Working…</p>';
    setTimeout(function () {
      var cs = ch.stages[si], t = tubes[cs.tubeId];
      var a = dl.alone.filter(function (x) { return x.stage === si; })[0];
      var vplate = a ? a.vinPk * cs.small.mu * cs.R / (cs.small.ra + cs.R + (cs.small.mu + 1) * (cs.rk_ac || 0)) : 0;
      var refP = vplate > 0 ? vplate * vplate / (2 * cs.R) : null;
      var o = { R: cs.R, rk_ac: cs.rk_ac || 0, refPower: refP, steps: 13, derate: 0.85, minBias: cs.small.mu > 20 ? 0.5 : 1 };
      var rec = B.recommend(t, t.model, o);
      var cur = B.candidateAt(t, t.model, cs.va, cs.ia, o);
      recCache = { sel: si, rec: rec, cur: cur, isOut: si === lastTriode(bs.spec), refP: refP };
      showRecommend(recCache, ch, si);
    }, 20);
  }

  function showRecommend(rc, ch, si) {
    var box = document.getElementById('b-recout'); if (!box) return;
    var rec = rc.rec, cur = rc.cur, isOut = rc.isOut;
    if (!rec.candidates.length) { box.innerHTML = '<p class="muted">No operating point fits this tube\'s ratings with this load.</p>'; return; }
    var key = rc.refP != null ? 'thdRef' : 'thdMax';
    var cands = rec.candidates.filter(function (c) { return c[key] != null; });
    if (!cands.length) { box.innerHTML = '<p class="muted">No operating point within the rating reaches this stage\'s present level.</p>'; return; }
    var head = function (c) { return isOut ? (c.pMax < 1 ? f(c.pMax * 1000, 0) + ' mW' : f(c.pMax, 2) + ' W') : f(c.swing, 0) + ' V peak'; };
    // the cooler and cleaner lists keep at least half of the present power, which is 70 % of the present swing
    var floor = cur ? 0.5 * cur.pMax : 0;
    var keep = cands.filter(function (c) { return c.pMax >= floor; });
    var best = function (arr, k, dir) { return arr.slice().sort(function (x, y) { return dir * (x[k] - y[k]); }).slice(0, 3); };
    var list = function (title, arr) {
      return '<div><h4>' + esc(title) + '</h4>' + (arr.length ? '<div class="reclist">' + arr.map(function (c) {
        return '<button class="recitem" data-use="' + rec.candidates.indexOf(c) + '"><span>' + f(c.va, 0) + ' V · ' + f(c.ia * 1000, c.ia < 0.01 ? 1 : 0) + ' mA · bias ' + f(c.vg, Math.abs(c.vg) < 10 ? 1 : 0) + ' V</span>' +
          '<span class="res">' + head(c) + ' · THD ' + pct(c[key]) + ' % · ' + f(100 * c.paPct, 0) + ' % of rating</span></button>';
      }).join('') + '</div>' : '<p class="small muted">None keeps half the present headroom.</p>') + '</div>';
    };
    var yl = rc.refP != null ? 'THD at this stage\'s present level, %' : 'THD at full drive, %';
    var mapOpts = { front: rec.front.filter(function (c) { return c[key] != null; }), current: cur && cur[key] != null ? cur : null, yLabel: yl };
    if (!isOut) { mapOpts.x = function (c) { return c.swing; }; mapOpts.xLabel = 'plate swing before clipping, V peak'; mapOpts.xText = function (c) { return f(c.swing, 0) + ' V peak'; }; }
    var nowWord = cur ? 'Now: ' + f(cur.va, 0) + ' V, ' + f(cur.ia * 1000, cur.ia < 0.01 ? 1 : 0) + ' mA, ' + head(cur) + ', THD ' + pct(cur[key]) + ' %.' : '';
    box.innerHTML = '<div class="cols" style="margin-top:14px"><div><figure class="plot wide">' + Dr.opMap(cands, key, mapOpts) + '</figure>' +
      '<figcaption>Each dot is a plate voltage and current within the rating; filled dots cannot be beaten on both ' + (isOut ? 'power' : 'swing') + ' and distortion. Colour: blue cool, brass warm, red above 80 % of the rating. White ring: this stage now. Click a dot to use it.</figcaption></div>' +
      '<div class="recs"><p class="small muted" style="margin:0">' + esc(nowWord) + ' The cleaner and cooler lists keep at least ' + (isOut ? 'half the present power before clipping' : '70 % of the present swing') + '.</p>' +
      list(isOut ? 'Most power' : 'Most swing', best(cands, 'pMax', -1)) + list('Least distortion', best(keep, key, 1)) + list('Coolest', best(keep, 'paPct', 1)) + '</div></div>';
    var apply = function (c) {
      var s = bs.spec.stages[si]; s.va_v = Math.round(c.va); s.ia_mA = Math.round(c.ia * 10000) / 10;
      recCache = null; saveBench(); renderEditor(); computeBench();
    };
    Array.prototype.forEach.call(box.querySelectorAll('button[data-use]'), function (b) { b.addEventListener('click', function () { apply(rec.candidates[+b.dataset.use]); }); });
    Array.prototype.forEach.call(box.querySelectorAll('.opdot'), function (el) { el.addEventListener('click', function () { apply(cands[+el.getAttribute('data-i')]); }); });
  }

  // ------------------------------------------------------------------ tubes
  function tubeList() {
    pageTitle = 'Tubes';
    main.innerHTML = '<div class="kicker">Tubes</div><h1>Tubes and their models</h1>' +
      '<p class="lede">Each tube is a model fitted to its own data sheet. The rows held back from the fit show how far to trust it.</p>' +
      '<div class="rows">' + D.tubes.map(function (t) {
        return '<a class="row" href="#/tube/' + esc(t.id) + '"><div><div class="name">' + esc(t.name) + '</div><div class="by">' + esc(t.kind) + '</div></div>' +
          '<div class="nums">' + esc(t.filament.v + ' V ' + t.filament.a + ' A filament · up to ' + t.limits.va_v + ' V, ' + t.limits.pa_w + ' W') + '</div>' +
          '<div class="nums">' + esc(fitLine(t)) + ' ' + badge(t.status) + '</div></a>';
      }).join('') + '</div>';
  }

  function tube(id) {
    var t = tubes[id]; if (!t) return notFound();
    pageTitle = t.name;
    var lim = t.limits, ds = t.datasheet;
    var facts = [['Kind', t.kind], ['Filament', t.filament.v + ' V, ' + t.filament.a + ' A, ' + (t.filament.supply || '')], ['Base', t.base || '–'],
      ['Plate, max', lim.va_v + ' V'], ['Dissipation, max', lim.pa_w + ' W' + (lim.pa_note ? ': ' + lim.pa_note : '')]];
    if (lim.ia_mA) facts.push(['Current, max', lim.ia_mA + ' mA' + (lim.ia_note ? ': ' + lim.ia_note : '')]);
    if (t.capacitance_pF) facts.push(['Capacitances', Object.keys(t.capacitance_pF).map(function (k) { return k.replace('_', '–') + ' ' + t.capacitance_pF[k] + ' pF'; }).join(', ')]);
    facts.push(['Convention', ds.convention || '–']);
    var used = D.designs.filter(function (d) { return d.stages.some(function (s) { return s.tube === t.id; }); });
    var op = null, R = null;
    var html = '<div class="kicker">Tube</div><h1>' + esc(t.name) + '</h1><p class="lede">' + esc(t.summary) + '</p>' +
      '<div class="meta">' + t.sources.map(function (s) { return ext(s.url, s.title); }).join(' · ') + ' · checked ' + esc(t.checked) + ' ' + badge(t.status) + '</div>' +
      '<div class="cols" style="margin-top:20px"><section><h3>Plate curves from the model</h3><figure class="plot wide">' + Dr.curves({ tube: t, op: op, R: R, points: ds.points }) + '</figure>' +
      '<figcaption>Circles: the data sheet\'s own points. Dashed: the dissipation rating and the plate-voltage limit.</figcaption></section>' +
      '<section><h3>Facts</h3><dl class="facts">' + facts.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl>' +
      '<h3>Model</h3><p class="small mono">Koren: µ ' + f(t.model.mu, 3) + ' · ex ' + f(t.model.ex, 3) + ' · kg1 ' + f(t.model.kg1, 1) + ' · kp ' + f(t.model.kp, 1) + ' · kvb ' + f(t.model.kvb, 1) + '</p>' +
      '<p class="small muted">' + esc(fitLine(t)) + '</p>' +
      (t.model_note ? '<p class="small" style="max-width:560px">' + esc(t.model_note) + '</p>' : '') +
      (used.length ? '<h3>Used in</h3><div class="links">' + used.map(function (d) { return link('#/design/' + d.id, d.name); }).join('') + '</div>' : '') +
      '</section></div>';
    html += '<h3>How well the model matches the sheet</h3>' + fitSummaryTable(t) + fitRowsTable(t);
    if (ds.notes || ds.ratings_note || ds.reading_note) html += '<div class="prose small muted" style="margin-top:14px">' + [ds.notes, ds.ratings_note, ds.reading_note].filter(Boolean).map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>';
    main.innerHTML = html;
  }

  var KIND = { current: 'plate current', mu: 'µ', ra: 'ra', gm: 'gm', power: 'power', h2: 'second harmonic', h3: 'third harmonic' };
  function fitSummaryTable(t) {
    return '<div class="tw"><table><thead><tr><th>Rows</th><th>What</th><th class="num">Count</th><th class="num">Mean error</th><th class="num">Mean size</th><th class="num">Worst</th></tr></thead><tbody>' +
      t.fit.summary.map(function (g) {
        var u = g.unit === 'dB' ? ' dB' : ' %';
        return '<tr><td>' + (g.use === 'fit' ? 'fitted' : 'held out') + '</td><td class="words">' + esc(KIND[g.kind] || g.kind) + '</td><td class="num">' + g.n + '</td><td class="num">' + (g.mean > 0 ? '+' : '') + auto(g.mean) + u + '</td><td class="num">' + auto(g.meanAbs) + u + '</td><td class="num">' + (g.worst > 0 ? '+' : '') + auto(g.worst) + u + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="small muted" style="margin-top:8px">Error is model minus sheet. For harmonics in dB, + means the model shows more distortion than the sheet.</p>';
  }
  function fitRowsTable(t) {
    var rows = t.fit.rows.filter(function (r) { return r.kind === 'power' || r.kind === 'h2' || r.kind === 'h3'; });
    if (!rows.length) return '<p class="muted small" style="margin-top:14px">The sheet gives no power or distortion data, so the bench\'s distortion figures for the ' + esc(t.name) + ' come from the model\'s shape alone.</p>';
    var g = {};
    rows.forEach(function (r) { var k = JSON.stringify(r.at); (g[k] = g[k] || { at: r.at, use: r.use })[r.kind] = r; });
    var fmtR = function (r) {
      if (!r) return '<td class="num">–</td><td class="num">–</td>';
      var dec = r.unit === 'W' ? 2 : r.unit === '%' ? 2 : 1;
      return '<td class="num">' + f(r.sheet, dec) + '</td><td class="num">' + f(r.model, dec) + '</td>';
    };
    var unitH = rows.some(function (r) { return r.unit === 'dB below'; }) ? 'dB below' : '%';
    return '<h3>Power and distortion rows</h3><div class="tw"><table><thead><tr><th>Rows</th><th class="num">Plate</th><th class="num">Grid</th><th class="num">Current</th><th class="num">Load</th><th class="num">At</th>' +
      '<th class="num">Power, sheet</th><th class="num">model</th><th class="num">H2, sheet</th><th class="num">model</th><th class="num">H3, sheet</th><th class="num">model</th></tr></thead><tbody>' +
      Object.keys(g).map(function (k) {
        var x = g[k], a = x.at;
        return '<tr><td>' + (x.use === 'fit' ? 'fitted' : 'held out') + '</td><td class="num">' + a.va + ' V</td><td class="num">' + a.vg + ' V</td><td class="num">' + (a.ia_mA != null ? a.ia_mA + ' mA' : '–') + '</td><td class="num">' + ohms(a.rl) + '</td><td class="num">' + (a.at_p_w != null ? a.at_p_w + ' W' : 'full drive') + '</td>' +
          fmtR(x.power) + fmtR(x.h2) + fmtR(x.h3) + '</tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="small muted" style="margin-top:8px">Power in watts. Harmonics ' + (unitH === '%' ? 'in % of the fundamental' : 'in dB below the fundamental') + ', the sheet\'s own unit.</p>';
  }

  // ------------------------------------------------------------------ parts
  function partList() {
    pageTitle = 'Parts';
    var kinds = {};
    D.parts.forEach(function (p) { (kinds[p.kind] = kinds[p.kind] || []).push(p); });
    var html = '<div class="kicker">Parts</div><h1>Parts bank</h1>' +
      '<p class="lede">Facts from makers\' own sheets, where each part is used, and what named designers report about it, in our words with a link to theirs. Entries marked "to check" carry only what the designs say until the maker\'s data is read.</p>';
    Object.keys(kinds).sort().forEach(function (k) {
      html += '<h3>' + esc(k) + '</h3><div class="rows">' + kinds[k].map(function (p) {
        var used = (p.used_in || []).map(function (id) { return designs[id] ? designs[id].name : id; });
        return '<a class="row" href="#/part/' + esc(p.id) + '"><div><div class="name">' + esc(p.name) + '</div><div class="by">' + esc(p.maker) + '</div></div>' +
          '<div class="nums">' + (used.length ? 'in ' + esc(used.join(', ')) : 'not used yet') + '</div>' +
          '<div class="nums">' + (p.reports.length ? p.reports.length + ' designer report' + (p.reports.length > 1 ? 's' : '') + ' · ' : '') + badge(p.status) + '</div></a>';
      }).join('') + '</div>';
    });
    main.innerHTML = html;
  }

  function part(id) {
    var p = parts[id]; if (!p) return notFound();
    pageTitle = p.name;
    var used = (p.used_in || []).map(function (did) { return designs[did]; }).filter(Boolean);
    var html = '<div class="kicker">' + esc(p.kind) + '</div><h1>' + esc(p.name) + '</h1><p class="lede">' + esc(p.summary) + '</p>' +
      '<div class="meta">' + esc(p.maker) + (p.maker_url ? ' · ' + ext(p.maker_url, 'maker') : '') + (p.sources || []).map(function (s) { return ' · ' + ext(s.url, s.title); }).join('') + (p.checked ? ' · checked ' + esc(p.checked) : '') + ' ' + badge(p.status) + '</div>';
    if (p.status !== 'checked') html += '<div class="safety" style="background:var(--panel);color:var(--muted)">' + esc(p.to_check || 'Facts still to check.') + '</div>';
    html += '<div class="cols" style="margin-top:10px"><section><h3>Facts</h3>' +
      ((p.facts || []).length ? '<dl class="facts">' + p.facts.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl>' : '<p class="muted">None recorded yet.</p>') +
      '<h3>Price</h3><p class="muted small">Not checked yet.</p></section><section><h3>Used in</h3>' +
      (used.length ? '<div class="links">' + used.map(function (d) { return link('#/design/' + d.id, d.name); }).join('') + '</div>' : '<p class="muted">No design yet.</p>') +
      ((p.notes || []).length ? '<h3>Notes</h3><div class="prose small">' + p.notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>' : '') + '</section></div>';
    if (p.reports.length) html += '<h3>What designers report</h3>' + p.reports.map(function (x) { return reportBox(x); }).join('');
    main.innerHTML = html;
  }

  window.addEventListener('hashchange', route);
  route();
})();
