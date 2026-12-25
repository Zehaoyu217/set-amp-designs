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
  // the bench works on the records as written (modules and their parameters); every other page reads them normalized
  var RAW = byId(D.designs);
  D.designs = D.designs.map(Ds.normalize);
  var App = root.App = {
    D: D, tubes: byId(D.tubes), parts: byId(D.parts), designs: byId(D.designs), raw: RAW, modules: MODS, models: D.models || {},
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
  /* What was done to a record, and by whom. An AI reads each design and valve from its source: once ("to check"), or a second time
     against it ("read twice"); "checked" is kept for a person who compares the two. A part's tag says whether its maker's own data has
     been read, a module's whether its sources have. */
  App.tag = function (status, kind) {
    var word = status === 'read_twice' ? 'read twice' : status !== 'checked' ? 'to check' : kind === 'part' ? 'maker\'s data' : kind === 'module' ? 'sources read' : 'checked';
    return '<span class="tag ' + (status === 'checked' || status === 'read_twice' ? 'ok' : 'check') + '">' + word + '</span>';
  };
  App.readOn = function (r) { return r.read ? '; ' + (r.status === 'checked' ? 'compared by a person ' : r.status === 'read_twice' ? 'read again ' : 'read ') + esc(r.read) : ''; };
  /* Who read a list's records. Where every record stands alike, the page says so once here and its rows carry no tag
     (App.rowTag); a mixed list explains the tags it shows. more: what else was read, for a list where that is so. */
  function alike(list) { return list.length && list.every(function (r) { return r.status === list[0].status; }) ? list[0].status : null; }
  App.rowTag = function (r, list, kind) { return alike(list) ? '' : App.tag(r.status, kind); };
  App.howRead = function (list, source, more) {
    var all = alike(list);
    if (all === 'read_twice') return 'An AI has read each of these twice: once to make its record from ' + source + ', and again to compare the two' + (more || '') + '. No person has checked one yet.';
    if (all && all !== 'checked') return 'An AI has read each of these once, from ' + source + (more || '') + '. No person has checked one yet.';
    return 'An AI reads each record from ' + source + ': "to check" means once, "read twice" that it was compared with the source a second time. "Checked" is kept for a person who does the same' +
      (list.some(function (r) { return r.status === 'checked'; }) ? '.' : '; no record has it yet.');
  };
  App.assumedTag = function (note) { return '<span class="tag assumed"' + (note ? ' title="' + esc(note) + '"' : '') + '>assumed</span>'; };
  App.verdictTag = function (v) {
    var cls = v === 'agrees' ? 'ok' : /differs/.test(v) ? 'differs' : '';
    return '<span class="tag ' + cls + '">' + esc(v === 'agrees' ? 'checks agree' : v === 'no checks' ? 'no model check yet' : v) + '</span>';
  };
  App.loadWord = function (d) { return d.type === 'power' ? 'speaker' : d.type === 'headphone' ? 'headphones' : 'next amplifier'; };
  // the high -3 dB corner (E4): valve capacitances only, saying what the records leave out
  App.highStat = function (r) {
    var short = { "the source's own output resistance": 'the source', 'transformer leakage inductance and winding capacitance': 'transformers', 'the cable and the next input': 'the cable', "the active load's capacitance": 'the active load' };
    var miss = (r.highMissing || []).map(function (m) { return short[m] || m.replace(/ own capacitances$/, ''); });
    var sub = (r.step ? 'the input transformer and valve capacitances' : 'valve capacitances') + (miss.length ? ', without ' + miss.join(', ').replace(/, ([^,]*)$/, ' and $1') : '');
    var hf = r.hf, v = '–', u = 'Hz';
    if (hf) { if (hf >= 1e6) { v = K.sig(hf / 1e6, 3); u = 'MHz'; } else if (hf >= 1e3) { v = K.sig(hf / 1e3, 3); u = 'kHz'; } else v = K.sig(hf, 3); }
    return App.stat(v, u, 'high −3 dB', sub);
  };
  // a number and its unit stay on one line: a no-break space joins them
  App.glue = function (s) { return String(s == null ? '' : s).replace(/(\d) (?=(?:µV|mV|V|µA|mA|A|mW|W|kW|dB|Hz|kHz|Ω|kΩ|MΩ|pF|nF|µF|mH|H|%|mm)(?![A-Za-z0-9]))/g, '$1\u00a0'); };
  // as: why the figure rests on an assumed value, when it does
  App.stat = function (v, unit, l, s, cls, as) {
    return '<div class="stat' + (cls ? ' ' + cls : '') + '"><div class="v">' + String(v).replace(/^-(?=[\d.])/, '\u2212') + (unit ? '<small>' + esc(unit) + '</small>' : '') + '</div><div class="l">' + esc(K.cap(l)) + '</div>' +
      (s || as ? '<div class="s">' + esc(App.glue(s || '')) + (as ? (s ? ' ' : '') + App.assumedTag(as) : '') + '</div>' : '') + '</div>';
  };
  App.watts = function (p) { return p == null ? ['–', ''] : p < 1 ? [f(p * 1000, 0), 'mW'] : [p < 10 ? f(p, 2) : f(p, 1), 'W']; };
  App.lastTriode = function (spec) { for (var i = spec.stages.length - 1; i >= 0; i--) if (spec.stages[i].kind !== 'follower') return i; return 0; };
  App.triodes = function (spec) { var o = []; spec.stages.forEach(function (s, i) { if (s.kind !== 'follower') o.push(i); }); return o; };
  // the slot that holds a design's output taps: the last plate load, or the parafeed transformer after it (E25)
  App.tapped = function (d) { var s = d.stages[App.lastTriode(d)], L = s.load || {}, c = s.couple || {}; return L.taps ? L : c.para && c.taps ? c : null; };
  App.taps = function (d) { var x = App.tapped(d); return x ? x.taps : null; };
  // the low corner's note: the hump above it, where the amplifier has one
  App.lowNote = function (r) { var h = r.lowPeak; return h ? 'up ' + f(h.db, 1) + ' dB near ' + f(h.hz, h.hz < 10 ? 1 : 0) + ' Hz' : ''; };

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
  // the same design at its operating points alone, for the pages that show a part in all its designs: no search for the
  // clip and no claims, which take the bench a hundred times as long
  App.glance = function (d) {
    var key = d.id + '|glance';
    if (!cache[key]) { var ch = Ds.toChain(d, App.tubes, {}); cache[key] = { chain: ch, res: { stages: B.stageRows(ch) } }; }
    return cache[key];
  };
  // what counts as agreeing, in words, from the tolerances the claims are judged by (Designs.TOL)
  App.agreeRule = function () {
    var T = root.Designs.TOL, pc = function (k) { return f(100 * T[k].rel, 0) + ' %'; };
    return 'An author\'s figure agrees when the bench lands within ' + T.gain_db.dB + ' dB of a gain, ' + pc('power_w') + ' of a power, ' + pc('zout_ohm') + ' of an output resistance, or a factor of ' + f(Math.pow(10, T.thd_pct.dB / 20), 0) +
      ' in distortion. Each design\'s page sets them side by side and says why where one differs.';
  };
  // the key to a design row's figures, folded away for whoever wants it
  App.figuresKey = function () {
    return '<details class="dz-more"><summary>What the figures mean</summary><p class="small muted">All are the bench\'s: the gain from the input to the load, the most the amplifier gives before it clips, and its output resistance. ' + esc(App.agreeRule()) + '</p></details>';
  };
  // a: how many of an author's n numbers agree
  App.agreeLine = function (a, n) {
    // a number that differs always has its reason on the design's page (the build refuses one that has not)
    if (a === n) return n === 1 ? 'the author\'s number agrees with the bench' : 'all ' + n + ' author numbers agree with the bench';
    return a ? a + ' of ' + n + ' author numbers agree with the bench, the other' + (n - a > 1 ? 's' : '') + ' explained' : (n === 1 ? 'the author\'s number differs' : 'the author\'s ' + n + ' numbers differ') + ' from the bench, explained';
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

  // a part of full drive in words: the input peak against the full-drive peak (the grid bias)
  App.driveName = function (k) { return k === 1 ? 'full drive' : k === 0.5 ? 'half drive' : k === 0.25 ? 'quarter drive' : Math.round(100 * k) + ' % drive'; };

  // a fit is outside the bands the site keeps to (Bench.BANDS): the static current of the rows it was fitted to, or the
  // power rows held back
  App.outOfBands = function (t) {
    return ((t.fit && t.fit.summary) || []).some(function (g) { return (g.use === 'fit' && g.kind === 'current' && g.meanAbs > root.Bench.BANDS.current) || (g.use === 'check' && g.kind === 'power' && g.meanAbs > root.Bench.BANDS.power); });
  };
  App.fitLine = function (t) {
    var s = (t.fit && t.fit.summary) || [], pick = function (use, kind) { return s.filter(function (g) { return g.use === use && g.kind === kind; })[0]; };
    var cur = pick('fit', 'current'), h2 = pick('check', 'h2'), pw = pick('check', 'power'), out = [];
    // on how much of its sheet the model stands, then how it does on what it never saw
    if (cur) out.push('fitted to ' + (cur.n === 1 ? 'one row' : cur.n + ' rows') + ' of its sheet, current within ' + auto(cur.meanAbs) + ' %' + (cur.n > 1 ? ' on average' : ''));
    var held = pick('check', 'current'); if (held && held.n > 1) out.push('held-out current ' + auto(held.meanAbs) + ' %');
    if (pw) out.push('held-out power ' + auto(pw.meanAbs) + ' %');
    if (h2) out.push('held-out H2 ' + auto(h2.meanAbs) + (h2.unit === 'dB' ? ' dB' : ' %') + (h2.drive != null ? ' at full drive' : ''));
    // where the sheet gives a rule for part drive, the smallest drive it reaches too (E9)
    var low = s.filter(function (g) { return g.use === 'check' && g.kind === 'h2' && g.drive != null && g.drive < 1; }).sort(function (a, b) { return a.drive - b.drive; })[0];
    if (low) out.push(auto(low.meanAbs) + ' dB at ' + App.driveName(low.drive) + ', by the sheet\'s own rule');
    if (t.datasheet.law === 'pentode') {
      // a pentode's own amplifier rows stand in for the power and distortion rows (E8)
      var g = pick('check', 'gain'), k = pick('check', 'cathode'), o = pick('check', 'output');
      if (g) out.push('held-out gain ' + auto(g.meanAbs) + ' %');
      if (k) out.push('held-out cathode current ' + auto(k.meanAbs) + ' %');
      if (o) out.push('held-out output at the sheet\'s distortion ' + auto(o.meanAbs) + ' %');
    } else if (!(t.datasheet.large || []).length) out.push('no distortion data on the sheet, so distortion is the model\'s shape only');
    if (App.outOfBands(t)) out.push('outside the usual bands, see the note');
    return out.join('; ') + '.';
  };

  // ------------------------------------------------------------------ supplies: the figures the design page and the bench share
  // the highest voltage a modelled supply reaches, and where
  App.modelPeak = function (T) {
    var hi = null;
    if (T && T.order) T.order.forEach(function (id) { var o = T.supplies[id]; if (o.modelled && o.hv && (!hi || Math.abs(o.hv.v) > Math.abs(hi.v))) hi = o.hv; });
    return hi;
  };
  App.uv = function (v) { return v >= 1e-3 ? [K.sig(v * 1e3, 2), 'mV'] : v >= 1e-6 ? [K.sig(v * 1e6, 2), 'µV'] : [K.sig(v * 1e9, 2), 'nV']; };
  // the hum's two parts, B+ ripple and the filaments' (E12); '' where no stage has a filament supply
  function humParts(T) {
    var F = T.hum.filament; if (!F || !F.rows.length) return '';
    return 'B+ ' + App.uv(T.hum.bplus_rms).join(' ') + ', filaments ' + (F.unknown.length ? 'not all known' : T.hum.filament_rms > 0 ? App.uv(T.hum.filament_rms).join(' ') : 'nil');
  }
  /* a supply with no ripple model: the hum is not known, but what each mV of ripple on that rail would give is; '' where
     even that is not known */
  App.humPerMv = function (T) {
    var H = T && T.hum; if (!H || !H.missing || !(H.per_mv > 0)) return '';
    var r = (H.per_mv_rails || []).map(function (x) { return 'the ' + x; });
    return 'not known: ' + App.uv(H.per_mv).join(' ') + ' for each mV of ripple on ' + (r.length ? r.join(' and ') : 'its supply') + ', which ' + (r.length > 1 ? 'have' : 'has') + ' no ripple model yet';
  };
  App.humStat = function (T, chain) {
    if (T && T.hum && T.hum.missing) return App.humPerMv(T) ? App.stat('–', '', 'hum at the output', App.humPerMv(T)) : '';
    if (!T || !T.hum || !(T.hum.total_rms > 0)) return '';
    var h = App.uv(T.hum.total_rms), parts = humParts(T);
    return App.stat(h[0], h[1], 'hum at the output', (T.hum.db_mw != null ? K.sig(T.hum.db_mw, 3) + ' dB re 1 mW into ' + K.ohms(chain.load.ohms, 3) : '') + (parts ? '; ' + parts : ', from the supply models'));
  };
  // E12: the filament regulators' own noise at the output, per channel, 20 Hz–20 kHz
  App.noiseStat = function (T) {
    var F = T && T.hum && T.hum.filament; if (!F || !F.rows.some(function (x) { return x.kind !== 'ac' && x.kind !== 'crc'; })) return '';   // a winding, or a rectifier and a C-R-C, has no regulator to make noise
    var n = App.uv(T.hum.noise_rms), r = F.noise_range;
    return App.stat(n[0], n[1], 'filament noise at the output', (r ? App.uv(r[0]).join(' ') + ' to ' + App.uv(r[1]).join(' ') + ' over the measured range; ' : '') + '20 Hz–20 kHz' +
      (F.missing.length ? '; ' + F.missing.map(function (x) { return x.label; }).join(', ') + ' not modelled' : ''));
  };
  /* E12: each directly heated stage's filament: its regulator, the raw ripple into it, what it lets into the filament,
     where the cathode takes the filament from, and what reaches the output (per channel) */
  App.filamentTable = function (T) {
    var F = T && T.hum && T.hum.filament; if (!F || !(F.rows.length + F.missing.length)) return '';
    var sv = function (v, u) { var x = App.uv(Math.abs(v)); return x[0] + ' ' + x[1].slice(0, -1) + u; };
    var ac = F.rows.filter(function (r) { return r.kind === 'ac'; }), crc = F.rows.filter(function (r) { return r.kind === 'crc'; }), dc = F.rows.length > ac.length + crc.length || F.missing.length;
    var body = F.rows.map(function (r) {
      if (r.kind === 'ac') return '<tr><td class="words">' + esc(r.label) + ', ' + esc(App.tubeShort(r.tubeId)) + '</td><td class="words">none: ' + K.sig(r.v_ac, 3) + ' V of AC, a hum pot across it</td>' +
        '<td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="words">the pot\'s wiper</td><td class="num">none</td><td class="num">' + esc(sv(r.ripple.out, 'V')) + '</td></tr>';
      var m = App.modules[r.use], u = r.source === 'voltage' ? 'V' : 'A';
      // E27: plain DC: the ripple on the last capacitor is the filament's
      if (r.kind === 'crc') return '<tr><td class="words">' + esc(r.label) + ', ' + esc(App.tubeShort(r.tubeId)) + '</td><td class="words">none: ' + (m ? App.link('#/module/' + m.id, m.short || m.name) : esc(r.use)) + '</td><td class="num">–</td><td class="num">none</td><td class="num">' + esc(sv(r.rip, 'V')) + '</td>' +
        '<td class="words">' + (r.pot ? 'the hum pot\'s wiper' : (r.ret === 'centre' ? 'centre tap' : r.ret === 'minus' ? '− end' : '+ end') + ', no pot') + '</td><td class="num">none</td><td class="num">' + esc(sv(r.ripple.out, 'V')) + '</td></tr>';
      var raw = K.sig(r.raw_pp * 1e3, 2) + ' mV' + (r.limit_pp ? (r.within ? ', under ' : ', over ') + 'its ' + K.sig(r.limit_pp * 1e3, 3) : '');
      var nin = r.noise == null ? 'not given' : sv(r.noise, u) + (r.noise_range ? ' (' + K.sig(r.noise_range[0] * 1e6, 2) + ' to ' + K.sig(r.noise_range[1] * 1e6, 2) + ' µA)' : '');
      var rin = r.rip == null ? 'not known' : r.rip > 0 ? sv(r.rip, u) : 'inside the noise';
      var ret = (r.ret === 'centre' ? 'centre tap' : r.ret === 'minus' ? '− end' : '+ end') + (r.r_ret ? ', ' + K.ohms(r.r_ret, 3) + ' of bias' : r.bias_kind === 'diodes' ? ', bias diodes' : r.ret_assumed ? ', assumed' : '');
      var nout = r.noise_at ? sv(r.noise_at.out, 'V') + (r.noise_range_out ? ' (' + sv(r.noise_range_out[0], 'V') + ' to ' + sv(r.noise_range_out[1], 'V') + ')' : '') : 'not known';
      var hout = !r.ripple ? 'not known' : r.ripple.out > 0 ? sv(r.ripple.out, 'V') : 'nil';
      return '<tr><td class="words">' + esc(r.label) + ', ' + esc(App.tubeShort(r.tubeId)) + '</td><td class="words">' + (m ? App.link('#/module/' + m.id, m.short || m.name) : esc(r.use)) + '</td>' +
        '<td class="num' + (r.limit_pp && !r.within ? ' differs' : '') + '">' + esc(raw) + '</td><td class="num">' + esc(nin) + '</td><td class="num">' + esc(rin) + '</td>' +
        '<td class="words">' + esc(ret) + '</td><td class="num">' + esc(nout) + '</td><td class="num' + (!r.ripple ? ' differs' : '') + '">' + esc(hout) + '</td></tr>';
    }).join('') + F.missing.map(function (r) {
      return '<tr><td class="words">' + esc(r.label) + ', ' + esc(App.tubeShort(r.tubeId)) + '</td><td class="words">' + esc(r.rail) + ': no model</td><td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="words">–</td><td class="num">not counted</td><td class="num">not counted</td></tr>';
    }).join('');
    return '<h3>Filaments</h3><div class="tw"><table class="fil"><thead><tr><th>Stage</th><th>Regulator</th><th class="num">Raw ripple</th><th class="num">Noise into the filament</th><th class="num">Ripple into it</th><th>Cathode return</th><th class="num">Noise at the output</th><th class="num">Hum at the output</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      (ac.length ? '<p class="note">' + (dc ? 'A filament on AC: with' : 'Per channel. With') + ' the pot set right, the mains\' own frequency cancels between the two halves of the filament. What is left comes from the valve: each half swings above and below the middle, the curves bend, and the plate current moves at twice the mains frequency. The bench works that out from the valve\'s own curves. The magnetic field of the heating current and the filament\'s changing temperature are left out.</p>' : '') +
      (crc.length ? '<p class="note">A filament on plain DC keeps the ripple its last capacitor leaves. ' + (crc.some(function (r) { return r.pot; }) ? 'With the hum pot set right the ripple\'s own frequency cancels, as the mains does on AC, and only what the bend of the curves makes of it is left. The wiper stands a little towards the − end, where the valve emits more.' : 'With no hum pot about half of it reaches the cathode, and the valve amplifies it like signal.') + '</p>' : '') +
      (!dc ? '' : '<p class="note">Per channel. Noise is the regulator\'s own over 20 Hz–20 kHz; ripple and hum come from the raw supply. A regulator\'s AC current runs round the filament\'s loop: across the filament, and with filament bias through the bias resistor in its return, which hands all of it to the cathode. Of the filament\'s own AC voltage the cathode takes about half, from the end it returns at; the valve listens a little more at the negative end, where the grid is less negative. ' +
      'Coleman figures are the note\'s measured noise, 7 µA (1 to 12 µA below 2 A); raw ripple within its limit is taken as inside that noise. LM317-type figures are class-typical, assumed. A raw supply the design does not draw takes Rod Coleman\'s Table 2.2 filter for its valve, assumed.</p>');
  };
  App.supplyStats = function (T) {
    var hi = App.modelPeak(T), out = '';
    if (hi) out += App.stat(String(Math.round(hi.v)), 'V', 'highest voltage', 'supply model: ' + hi.where, 'limit');
    if (T.hum && !T.hum.missing && T.hum.total_rms > 0) { var h = App.uv(T.hum.total_rms), parts = humParts(T); out += App.stat(h[0], h[1], 'hum at the output', parts || 'ripple at ' + K.sig(T.hum.hz || 100, 3) + ' Hz, carried through the stages'); }
    else out += App.stat('–', '', 'hum at the output', App.humPerMv(T) || 'a stage\'s supply has no ripple model yet');
    out += App.noiseStat(T);
    Object.keys(T.heat.boxes).forEach(function (b) { var w = App.watts(T.heat.boxes[b]); out += App.stat(w[0], w[1], 'heat, ' + b, b === 'amplifier' ? 'supplies placed here, valves\' plates and filaments' : 'its supplies'); });
    return out;
  };

  // ------------------------------------------------------------------ a module's parameters as controls (module pages and the bench)
  /* ids: pre + 'p-' + id is the control, pre + 'o-' + id its value, pre + 'a-' + id where an "assumed" tag goes.
     A parameter with choices is a select (the option value is the choice's index, so a number stays a number).
     With num, the value is a number field beside the slider instead of a read-out. */
  App.paramControl = function (q, pre, num) {
    var id = esc(pre + 'p-' + q.id), lab = esc(q.label) + '<span id="' + esc(pre + 'a-' + q.id) + '"></span>';
    if (q.choices) return '<label class="f grow"><span>' + lab + '</span><select id="' + id + '" data-q="' + esc(q.id) + '">' +
      q.choices.map(function (c, i) { return '<option value="' + i + '">' + esc((q.choice_labels || [])[i] || String(c)) + '</option>'; }).join('') + '</select></label>';
    if (num) return '<div class="ctl grow pc"><span class="row"><label for="' + esc(pre + 'n-' + q.id) + '">' + lab + '</label>' +
      '<span class="nf"><input type="number" step="any" id="' + esc(pre + 'n-' + q.id) + '" data-q="' + esc(q.id) + '"' + (q.min != null ? ' min="' + q.min + '"' : '') + (q.max != null ? ' max="' + q.max + '"' : '') + '>' +
      (q.unit ? '<span class="u">' + esc(q.unit) + '</span>' : '') + '</span></span>' +
      '<input type="range" id="' + id + '" data-q="' + esc(q.id) + '" min="0" max="1000" step="1" aria-label="' + esc(q.label) + '"></div>';
    return '<label class="ctl grow"><span class="row"><span>' + lab + '</span><output id="' + esc(pre + 'o-' + q.id) + '"></output></span>' +
      '<input type="range" id="' + id + '" data-q="' + esc(q.id) + '" min="0" max="1000" step="1" aria-label="' + esc(q.label) + '"></label>';
  };
  App.toSlider = function (q, v) { return q.scale === 'log' ? 1000 * Math.log(v / q.min) / Math.log(q.max / q.min) : 1000 * (v - q.min) / (q.max - q.min); };
  App.fromSlider = function (q, s) {
    var v = q.scale === 'log' ? q.min * Math.pow(q.max / q.min, s / 1000) : q.min + (q.max - q.min) * s / 1000;
    if (q.step) return Math.round(v / q.step) * q.step;
    return Number(v.toPrecision(3));
  };
  App.paramWords = function (q, v) { return q.unit === 'Ω' ? K.ohms(v, 3) : K.sig(v, 3) + (q.unit ? ' ' + q.unit : ''); };
  // show v on a parameter's controls (slider, read-out or number field) without firing their events
  App.setParam = function (q, v, pre) {
    var inp = document.getElementById(pre + 'p-' + q.id); if (!inp || v == null) return;
    if (q.choices) { var i = q.choices.map(String).indexOf(String(v)); if (i >= 0) inp.value = String(i); return; }
    if (typeof v !== 'number') return;
    inp.value = Math.max(0, Math.min(1000, App.toSlider(q, v)));
    var o = document.getElementById(pre + 'o-' + q.id); if (o) o.textContent = App.paramWords(q, v);
    var n = document.getElementById(pre + 'n-' + q.id); if (n && document.activeElement !== n) n.value = String(Number(v.toPrecision(4)));
  };
  // a value a design only guesses carries the tag while it is still the design's own value
  App.assumedMark = function (q, pre, why) { var e = document.getElementById(pre + 'a-' + q.id); if (e) e.innerHTML = why ? ' ' + App.assumedTag(why) : ''; };

  // a file made in the page (a record, a parts list), saved through the browser
  App.download = function (name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' })), a = document.createElement('a');
    a.href = url; a.download = name; a.hidden = true; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 0);
  };

  // ------------------------------------------------------------------ small shared pieces of page
  App.reportBox = function (x, by) {
    return '<div class="report"><div class="about">' + esc(K.cap(x.about)) + '</div><p>' + esc(x.said) + '</p><div class="src">' + [esc(x.by || by || ''), App.where(x)].filter(Boolean).join(', ') + '</div></div>';
  };
  // where a report was made, linked when it can be opened: "article"
  App.where = function (x) { return x.url ? App.ext(x.url, x.where || 'source') : esc(x.where || ''); };
  /* Valves in their own glass (views/parts.js), to one scale and on one line: what a design or a designer builds with
     ({ tube, units }, or { module } for a board).
     Cold until its row is pointed at. Decoration: the row says the same in words. */
  App.valves = function (list, k) {
    var Art = root.PartArt; if (!Art || !list.length) return '<div class="lineup" aria-hidden="true"></div>';
    App.paint();
    return '<div class="lineup" aria-hidden="true">' + list.map(function (v) {
      var a = v.module ? Art.sprite({ type: 'board', module: v.module }, { reg: App.modules }, {}) : Art.sprite({ type: 'valve', tube: v.tube, units: v.units }, { tubes: App.tubes }, {});
      return a.html.replace(/^(<svg[^>]*?) width="[^"]*" height="[^"]*"/, '$1 width="' + Math.round(a.w * k) + '" height="' + Math.round((a.h + 6) * k) + '"');
    }).join('') + '</div>';
  };
  // the drawings' paint (glass, brass, glow), on the page once for all of them; returns nothing to add
  App.paint = function () { if (!document.querySelector('body > .pa-defs')) document.body.insertAdjacentHTML('afterbegin', root.PartArt.defs()); return ''; };
  App.lineup = function (d, k) { return App.valves(d.stages.filter(function (s) { return s.tube; }).map(function (s) { return { tube: s.tube, units: s.parallel }; }), k || 0.5); };
  /* A library amplifier as the 3D bench would build it: our own layout of its circuit, at its true size, not its designer's
     chassis (tools/shoot.js takes the pictures from the records). */
  App.amp = function (d, cls, eager) { return '<img class="amp' + (cls ? ' ' + cls : '') + '" src="assets/amps/' + esc(d.id) + '.webp" width="720" height="500" alt=""' + (eager ? '' : ' loading="lazy"') + ' decoding="async">'; };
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
  /* a row of links that scrolls sideways when it is wider than the screen: the edge that hides more fades out
     (.more-l, .more-r), and App.showInRow brings a link into view without moving the page */
  App.scrollRow = function (el) {
    function edges() {
      var m = el.scrollWidth - el.clientWidth;
      el.classList.toggle('more-l', m > 1 && el.scrollLeft > 1);
      el.classList.toggle('more-r', m > 1 && el.scrollLeft < m - 1);
    }
    el.addEventListener('scroll', edges, { passive: true });
    edges();
    return edges;
  };
  App.showInRow = function (el, a, now) {
    if (!el || !a || el.scrollWidth <= el.clientWidth + 1) return;
    var pad = 40, x = a.offsetLeft, w = a.offsetWidth, L = el.scrollLeft, W = el.clientWidth, to = null;
    if (x < L + pad) to = Math.max(0, x - pad); else if (x + w > L + W - pad) to = Math.min(el.scrollWidth - W, x + w - W + pad);
    if (to != null) el.scrollTo({ left: to, behavior: now || K.reduced ? 'auto' : 'smooth' });
  };
  function wireSecnav(main) {
    var nav = main.querySelector('.secnav'); if (!nav || nav.getAttribute('data-wired')) return;
    nav.setAttribute('data-wired', '1');
    nav.addEventListener('click', function (ev) {
      var a = ev.target.closest('a[data-sec]'); if (!a) return;
      ev.preventDefault();
      var el = document.getElementById(a.getAttribute('data-sec')); if (el) el.scrollIntoView({ behavior: K.reduced ? 'auto' : 'smooth' });
    });
    // sections land below the bar, however many lines its links take
    var edges = App.scrollRow(nav), html = document.documentElement;
    function fit() { html.style.setProperty('--secnav-h', nav.offsetHeight + 'px'); edges(); }
    fit(); root.addEventListener('resize', fit);
    App.cleanup.push(function () { root.removeEventListener('resize', fit); html.style.removeProperty('--secnav-h'); });
    // the section in view is the last one whose top has passed just under the bar, or the last section once the page
    // ends; a link that was pressed stays lit while the page scrolls to it, until the reader scrolls (wheel, touch,
    // keys or a press: the page's own smooth scroll makes none of these)
    var links = Array.prototype.slice.call(nav.querySelectorAll('a[data-sec]')), pinned = null, raf = 0;
    function mark(id) {
      links.forEach(function (l) { var on = l.getAttribute('data-sec') === id; if (l.classList.contains('on') !== on) { l.classList.toggle('on', on); if (on) App.showInRow(nav, l); } });
    }
    function spy() {
      raf = 0;
      if (pinned) return;
      var secs = links.map(function (l) { return document.getElementById(l.getAttribute('data-sec')); }).filter(Boolean);
      if (!secs.length) return;
      var line = nav.getBoundingClientRect().bottom + 24, cur = secs[0], html = document.documentElement;
      secs.forEach(function (s) { if (s.getBoundingClientRect().top <= line) cur = s; });
      if (root.innerHeight + root.scrollY >= html.scrollHeight - 2 && secs[secs.length - 1].getBoundingClientRect().top < root.innerHeight) cur = secs[secs.length - 1];
      mark(cur.id);
    }
    function onScroll() { if (!pinned && !raf) raf = root.requestAnimationFrame(spy); }
    function release() { if (pinned) { pinned = null; onScroll(); } }
    var READER = ['wheel', 'touchstart', 'keydown', 'mousedown'];
    nav.addEventListener('click', function (ev) {
      var a = ev.target.closest('a[data-sec]'); if (!a) return;
      pinned = a.getAttribute('data-sec'); mark(pinned);
    });
    root.addEventListener('scroll', onScroll, { passive: true });
    READER.forEach(function (t) { root.addEventListener(t, release, { passive: true }); });
    spy();
    App.cleanup.push(function () {
      root.removeEventListener('scroll', onScroll);
      READER.forEach(function (t) { root.removeEventListener(t, release); });
      if (raf) root.cancelAnimationFrame(raf);
    });
  }

  App.wireSecnav = wireSecnav;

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
    var key = view + '/' + (seg[1] || '') + (view === 'designers' ? '?' + (params.d || '') : '');   // a designer's page is a page of its own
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
    document.title = (App.title ? App.title + ' – ' : '') + 'SET amp designs';
  };
  App.notFound = function (main) {
    App.title = 'Not found';
    main.innerHTML = '<div><h1>Not found</h1><p class="lede">No page here. ' + App.link('#/', 'Back to the start') + '.</p></div>';
  };
  root.addEventListener('hashchange', App.route);
  document.addEventListener('DOMContentLoaded', App.route);
})(typeof self !== 'undefined' ? self : this);
