/* SET amp designs: the analyser (GAME.md section 28), an instrument on the bench beside a live amplifier. One green screen, six
   buttons and a level:
     Harmonics  the tone and what the amplifier adds to it, and which valve makes how much of the second harmonic;
     By level   distortion from a whisper to past the clip;
     Noise      what is there with nothing playing: the hum's lines and the hiss, against what an ear can hear;
     Bandwidth  both ends of the band;
     Power      the most it makes before the clip, into the load it has and into others;
     Figures    all of it as a maker's sheet would say it, and beside each how near the bench comes to measured amplifiers.
   The curves are Profile's, worked out from the run the bench has just made; nothing here is drawn that was not computed. When
   the build changes while it is on, the last trace stays as a faint one behind the new, as on a slow phosphor.
   Analyser.mount(el, api) with api = { run() (the live run or null), load(), tubes, drawn(), margins(), unit() ('W' or 'V'), level(), close() }
   gives { sync, show(tab), tab, press(el), input(el), shut }. Code licence: MIT. */
(function (root) {
  'use strict';
  var Pf = root.Profile, K = root.Kit, esc = K.esc;
  var TABS = [['harmonics', 'Harmonics'], ['level', 'By level'], ['noise', 'Noise'], ['response', 'Bandwidth'], ['power', 'Power'], ['figures', 'Figures']], KEEP = 'set-amp.analyser.tab';
  var X0 = 42, X1 = 350, Y0 = 34, Y1 = 170;   // the graticule on a 360 by 190 screen
  // the threshold of hearing in a silent room, dB SPL (ISO 226:2003, table 1)
  var HEAR = [[20, 78.5], [25, 68.7], [31.5, 59.5], [40, 51.1], [50, 44], [63, 37.5], [80, 31.5], [100, 26.5], [125, 22.1], [160, 17.9], [200, 14.4], [250, 11.4], [315, 8.6], [400, 6.2], [500, 4.4], [630, 3], [800, 2.2], [1000, 2.4], [1250, 3.5], [1600, 1.7], [2000, -1.3], [2500, -4.2], [3150, -6], [4000, -5.4], [5000, -1.5], [6300, 6], [8000, 12.6], [10000, 13.9], [12500, 12.3]];

  function sig(v, n) { return Number(Number(v).toPrecision(n || 2)); }
  function pct(r) { var p = 100 * r; return (p >= 9.95 ? Math.round(p) : p >= 0.995 ? p.toFixed(1) : p >= 0.01 ? Number(p.toFixed(2)) : p >= 0.001 ? Number(p.toFixed(3)) : 'under 0.001') + ' %'; }
  function watts(p) { return p < 0.001 ? sig(p * 1e6, 2) + ' µW' : p < 0.0995 ? sig(p * 1000, 2) + ' mW' : sig(p, 2) + ' W'; }
  function volts(v) { return v < 1e-6 ? 'under 1 µV' : v < 1e-3 ? sig(v * 1e6, 2) + ' µV' : v < 0.0995 ? sig(v * 1e3, 2) + ' mV' : sig(v, 2) + ' V'; }
  // the noise screen's own scale, one short mark for every other decade
  function axis(v) { var k = Math.round(Math.log10(v)); return k >= -4 ? Number(Math.pow(10, k + 3).toPrecision(1)) + ' mV' : k >= -7 ? Number(Math.pow(10, k + 6).toPrecision(1)) + ' µV' : Number(Math.pow(10, k + 9).toPrecision(1)) + ' nV'; }
  function hertz(f) { return f >= 1000 ? sig(f / 1000, 2) + ' kHz' : sig(f, 2) + ' Hz'; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function lin(a, b, x0, x1) { return function (v) { return x0 + (v - a) / (b - a) * (x1 - x0); }; }
  function log(a, b, x0, x1) { var f = lin(Math.log(a), Math.log(b), x0, x1); return function (v) { return f(Math.log(Math.max(v, 1e-30))); }; }
  function path(pts) { return pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(''); }
  function text(x, y, s, cls, end) { return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '"' + (cls ? ' class="' + cls + '"' : '') + (end ? ' text-anchor="' + end + '"' : '') + '>' + esc(s) + '</text>'; }
  function clampY(y) { return Math.max(Y0 - 2, Math.min(Y1, y)); }

  function mount(el, api) {
    var tab = 'harmonics', cur = null, old = null, part = null, timer = 0; try { var k0 = root.localStorage.getItem(KEEP); if (TABS.some(function (t) { return t[0] === k0; })) tab = k0; } catch (e) { /* no storage */ }
    // one run's curves, each worked out when it is first looked at
    function take(L) {
      var e = L.e, o = { L: L, e: e, top: e.res.maxOut.vrms, z: e.chain.load.ohms }, memo = {};
      o.at = part != null ? part : null;
      o.dist = function (v) { var k = v.toPrecision(5); if (memo.k !== k) { memo.k = k; memo.d = Pf.distortion(e, v); } return memo.d; };
      o.against = function () { return memo.a || (memo.a = Pf.against(e, 34)); };
      o.noise = function () { return memo.n || (memo.n = Pf.noise(e, { tubes: api.tubes, drawn: api.drawn() })); };
      o.response = function () { return memo.r || (memo.r = Pf.response(e, 110)); };
      o.loads = function () { var z = o.z, k = [0.25, 0.375, 0.5, 0.75, 1, 1.5, 2, 3, 4]; return memo.p || (memo.p = Pf.loads(e, k.map(function (q) { return q * z; }))); };
      o.sheet = function () { return memo.s || (memo.s = Pf.sheet(e, { tubes: api.tubes, drawn: api.drawn() })); };
      return o;
    }
    // the level looked at: what the instruments beside it use, until the fader is moved; then a share of the most, kept in dB
    function level(o) { return part == null ? Math.min(api.level(o.z), 1.12 * o.top) : o.top * Math.pow(10, part / 20); }
    function sync() { var L = api.run(); if (cur && L === cur.L) return; clearTimeout(timer); if (!L || L.error || !L.e || !L.e.res.maxOut) { cur = null; draw(); return; } old = cur; cur = take(L); draw(true); }
    function out(o, v) { return api.unit() === 'W' ? watts(v * v / o.z) : volts(v); }

    // ------------------------------------------------------------------ the screens: { svg, head, sub, words, label }
    function grid(xs, ys) { return '<path class="g" d="' + xs.map(function (x) { return 'M' + x.toFixed(1) + ' ' + Y0 + 'V' + Y1; }).join('') + ys.map(function (y) { return 'M' + X0 + ' ' + y.toFixed(1) + 'H' + X1; }).join('') + '"/>'; }
    function harmonics() {
      var y = lin(0, -100, Y0, Y1), x = function (n) { return X0 + (n - 0.5) * (X1 - X0) / 9; }, d = cur.dist(level(cur)), s = grid([], [0, -20, -40, -60, -80, -100].map(y)), i;
      [0, -40, -80].forEach(function (v) { s += text(X0 - 5, y(v) + 3.5, v ? v + '' : '0 dB', '', 'end'); });
      for (i = 1; i <= 9; i++) s += text(x(i), Y1 + 14, i === 1 ? '1 kHz' : String(i), '', 'middle');
      var stem = function (n, r, cls, dx) { var db = 20 * Math.log10(r); return db > -100 ? '<path class="' + cls + '" d="M' + (x(n) + (dx || 0)).toFixed(1) + ' ' + Y1 + 'V' + Math.max(Y0, y(db)).toFixed(1) + '"/>' : ''; };
      if (old && old.e) { var o = old.dist(Math.min(level(old), 1.12 * old.top)); o.harmonics.forEach(function (h) { s += stem(h.n, h.r, 'o', 5); }); }
      s += stem(1, 1, 'h');
      // each with its share over it, one step higher where it would run into the one before
      var by = -99; d.harmonics.forEach(function (h) { s += stem(h.n, h.r, 'h'); if (!(h.r > 3e-5 && h.n < 6)) return; var ty = y(20 * Math.log10(h.r)) - 6; if (Math.abs(ty - by) < 11) ty = by - 12; by = ty; s += text(x(h.n), ty, pct(h.r), 'v', 'middle'); });
      return { svg: s, head: pct(d.thd), sub: 'at ' + out(cur, d.vout) + (d.clipped ? ', past the clip' : ''), words: harmonicWords(d), below: makers(d), label: 'Harmonics of a 1 kHz tone at ' + out(cur, d.vout) + ': ' + d.harmonics.slice(0, 4).map(function (h) { return ['second', 'third', 'fourth', 'fifth'][h.n - 2] + ' ' + pct(h.r); }).join(', ') };
    }
    function nameOf(r) { return r.name; }
    // which valve makes the second harmonic, and which takes it away again: bars either side of a line
    function makers(d) {
      var rows = d.stages.filter(function (r) { return r.h2 > 0; }); if (rows.length < 2) return '';
      var most = Math.max.apply(null, rows.map(function (r) { return r.h2; }).concat([d.h2])), last = rows[rows.length - 1].sign || 1;
      var bar = function (name, v, plus, cls) { var w = 50 * v / most; return '<li' + (cls ? ' class="' + cls + '"' : '') + '><span>' + esc(name) + '</span><i style="--x:' + (plus ? 50 : 50 - w).toFixed(1) + '%;--w:' + w.toFixed(1) + '%"></i><b>' + esc(pct(v)) + '</b></li>'; };
      return '<div class="an-by"><h3>Second harmonic, valve by valve</h3><ul>' + rows.slice().reverse().map(function (r) { return bar(nameOf(r), r.h2, r.sign === last); }).join('') + bar('Together', d.h2, true, 'sum') + '</ul></div>';
    }
    function harmonicWords(d) {
      var rows = d.stages.slice().sort(function (a, b) { return b.h2 - a.h2; }), a = rows[0], b = rows[1], h3 = (d.harmonics[1] || {}).r || 0, s = [];
      if (d.clipped) return 'Past the clip: the tops of the wave are cut off, and every harmonic comes up with them.';
      if (!a || d.thd < 1e-6) return 'Next to nothing: less than any ear or bench could find.';
      if (b && b.sign !== a.sign && b.h2 > 0.15 * a.h2) s.push('The ' + b.name + '\'s second harmonic arrives against the ' + a.name + '\'s and takes ' + (d.h2 < 0.45 * a.h2 ? 'most' : 'some') + ' of it away.');
      else if (b && b.h2 > 0.25 * a.h2) s.push('The ' + a.name + ' makes most of it and the ' + b.name + ' adds to it.');
      else if (b) s.push('Nearly all of it is the ' + a.name + '\'s.');
      s.push(h3 < 0.15 * d.h2 ? 'It is second harmonic, an octave above the tone, with little else.' : h3 < 0.7 * d.h2 ? 'Mostly second harmonic, with some third.' : h3 < 1.5 * d.h2 ? 'The third harmonic is as large as the second.' : 'What is left is mostly third harmonic.');
      if (d.thd < 1e-4) s.push('The iron and the wiring would add more than this; they are not counted.');
      return s.join(' ');
    }
    function against() {
      var A = cur.against(), P = A.points, w = api.unit() === 'W', at = level(cur), xv = function (v) { return w ? v * v / cur.z : v; }, lo = xv(P[0].asked), hi = xv(P[P.length - 1].asked), x = log(lo, hi, X0, X1), y = log(1e-5, 0.1, Y1, Y0), xs = [], k;
      for (k = Math.ceil(Math.log10(lo) - 1e-9); Math.pow(10, k) <= hi; k++) xs.push(Math.pow(10, k));
      var s = grid(xs.map(x), [1e-5, 1e-4, 1e-3, 1e-2, 0.1].map(y)); [[1e-4, '0.01'], [1e-3, '0.1'], [1e-2, '1'], [0.1, '10 %']].forEach(function (q) { s += text(X0 - 5, y(q[0]) + 3.5, q[1], '', 'end'); });
      xs.forEach(function (v) { if (x(v) < X1 - 14) s += text(x(v), Y1 + 14, w ? watts(v) : volts(v), '', 'middle'); });
      var line = function (o, pts, f, cls) { return '<path class="' + cls + '" d="' + path(pts.filter(function (p) { return f(p) > 0; }).map(function (p) { return [Math.max(X0, Math.min(X1, x(w ? p.asked * p.asked / o.z : p.asked))), clampY(y(f(p)))]; })) + '"/>'; };
      if (old && old.e) s += line(old, old.against().points, function (p) { return p.thd; }, 'o');
      s += line(cur, P, function (p) { return p.h3; }, 'c d') + line(cur, P, function (p) { return p.thd; }, 'c');
      var d = cur.dist(at), px = Math.max(X0, Math.min(X1, x(xv(at)))), cx = x(xv(cur.top)); s += '<path class="m" d="M' + cx.toFixed(1) + ' ' + Y0 + 'V' + Y1 + '"/>' + text(cx - 5, Y0 + 11, 'clip', '', 'end') + '<circle class="p" cx="' + px.toFixed(1) + '" cy="' + clampY(y(d.thd)).toFixed(1) + '" r="4.5"/>';
      var q = P.filter(function (p) { return p.asked >= 0.1 * cur.top; })[0], z = P.filter(function (p) { return p.asked >= 0.97 * cur.top; })[0] || P[P.length - 1];
      return { svg: s, head: pct(d.thd), sub: 'at ' + out(cur, d.vout), words: 'From ' + pct(q.thd) + ' at ' + out(cur, q.asked) + ' to ' + pct(z.thd) + ' where it clips, at ' + out(cur, cur.top) + '. ' + (q.h3 < 0.3 * q.h2 && z.thd > 1.5 * q.thd ? 'It comes up evenly with the level, as a triode\'s does; the dotted line is the third harmonic.' : 'The dotted line is the third harmonic.'), label: 'Distortion against level, from ' + pct(P[0].thd) + ' at ' + out(cur, P[0].asked) + ' to ' + pct(z.thd) + ' at the clip' };
    }
    function noise() {
      var N = cur.noise(), load = api.load(), db = load && load.sensitivity ? function (v) { return Pf.spl(v, load, cur.z); } : null, x = log(20, 20000, X0, X1), hear = db ? HEAR.map(function (h) { var S = load.sensitivity, p = Math.pow(10, (h[1] - S.db) / 10) * (/mW/.test(S.per) ? 1e-3 : 1); return [h[0], Math.sqrt(p * cur.z)]; }) : null;
      var big = N.lines.reduce(function (a, q) { return Math.max(a, q.v); }, 0), up = Math.max(1e-4, big * 2, hear ? 1.5e-3 : 0), top = Math.pow(10, Math.ceil(Math.log10(up) - 1e-9)), low = top * 1e-6, y = log(low, top, Y1, Y0), ys = [], v;
      for (v = low; v <= top * 1.01; v *= 10) ys.push(v);
      var s = grid([20, 100, 1000, 10000].map(x), ys.map(y)); ys.forEach(function (q, i) { if (i && i % 2 === 0) s += text(X0 - 5, y(q) + 3.5, axis(q), '', 'end'); });
      [[100, '100 Hz'], [1000, '1 kHz'], [10000, '10 kHz']].forEach(function (q) { s += text(x(q[0]), Y1 + 14, q[1], '', 'middle'); });
      var floor = function (o, cls) { var M = o.noise(), p = [], f; for (f = 20; f <= 20001; f *= 1.12) p.push([x(f), clampY(y(Pf.floorAt(M, f)))]); return '<path class="' + cls + '" d="' + path(p) + '"/>'; }, stems = function (o, cls, dx) { return o.noise().lines.map(function (q) { return q.v > low ? '<path class="' + cls + '" d="M' + (x(q.f) + dx).toFixed(1) + ' ' + Y1 + 'V' + clampY(y(q.v)).toFixed(1) + '"/>' : ''; }).join(''); };
      if (hear) { var seen = hear.filter(function (h) { return h[1] < top * 1.2 && h[1] > low; }).map(function (h) { return [x(h[0]), clampY(y(h[1]))]; }), mid = seen[Math.round(0.42 * seen.length)]; s += '<path class="e" d="' + path(seen) + '"/>' + (mid ? text(mid[0] + 8, mid[1] - 7, 'what an ear can hear', 'et') : ''); }
      if (old && old.e) s += floor(old, 'o') + stems(old, 'o', 4);
      s += floor(cur, 'c') + stems(cur, 'h', 0); var a = db ? db(N.a) : null; return { svg: s, head: volts(N.total), sub: 'of hum and hiss with nothing playing', words: noiseWords(N, a, load), label: 'Noise with nothing playing: hum ' + volts(N.hum) + ', hiss ' + volts(N.hiss) + ', ' + volts(N.total) + ' in all' };
    }
    function noiseWords(N, a, load) {
      var p = N.parts[0], q = N.parts.filter(function (r) { return r !== p && r.v > 0.3 * (p ? p.v : 0); })[0], s = [], ear = load && load.kind === 'headphone' ? 'At the ear' : 'A metre from the speaker';
      if (p) s.push((q ? 'Loudest are ' + p.who + ' (' + volts(p.v) + ') and ' + q.who + ' (' + volts(q.v) + ').' : 'Most of it is ' + p.who + ', ' + volts(p.v) + '.'));
      if (a != null) s.push(ear + ' that is ' + (a < 0 ? 'too little to hear' : Math.round(a) + ' dB SPL as an ear weighs it, ' + (a < 20 ? 'under' : 'over') + ' a quiet room\'s 20') + '; the dashed line is what an ear can just hear in silence.');
      if (N.unknown.length) s.push('Not counted, for want of a figure: ' + N.unknown.join(', ') + '.');
      return s.join(' ');
    }
    function response() {
      var R = cur.response(), x = log(5, 200000, X0, X1), y = lin(3, -12, Y0, Y1), s = grid([10, 100, 1000, 10000, 100000].map(x), [3, 0, -3, -6, -9, -12].map(y)), line = function (o, cls) { return '<path class="' + cls + '" d="' + path(o.response().points.filter(function (p) { return p.db > -13; }).map(function (p) { return [x(p.f), clampY(y(p.db))]; })) + '"/>'; };
      [[0, '0 dB'], [-3, '-3'], [-9, '-9']].forEach(function (q) { s += text(X0 - 5, y(q[0]) + 3.5, q[1], '', 'end'); }); [[10, '10 Hz'], [100, '100 Hz'], [1000, '1 kHz'], [10000, '10 kHz'], [100000, '100 kHz']].forEach(function (q) { s += text(x(q[0]), Y1 + 14, q[1], '', 'middle'); });
      if (old && old.e) s += line(old, 'o'); s += line(cur, 'c'); [R.lf, R.hf].forEach(function (f, i) { if (f > 5 && f < 200000) s += '<circle class="p" cx="' + x(f).toFixed(1) + '" cy="' + y(-3).toFixed(1) + '" r="4"/>' + text(x(f) + (i ? -8 : 8), y(-3) + (i ? 14 : -6), hertz(f), 'v', i ? 'end' : 'start'); });
      var els = (cur.e.res.lowElements || []).slice().filter(function (q) { return q.f3 > 0; }).sort(function (a, b) { return b.f3 - a.f3; })[0], wide = R.lf ? hertz(R.lf) + ' to ' + (R.hf ? hertz(R.hf) : 'where the valves\' own capacitance is not known') : R.hf ? 'up to ' + hertz(R.hf) : 'not known';
      return { svg: s, head: R.hf ? hertz(R.hf) : R.lf ? hertz(R.lf) : 'not known', sub: R.hf && R.lf ? 'and ' + hertz(R.lf) + ' at the bottom, 3 dB down' : 'where it is 3 dB down', words: 'Flat within 3 dB from ' + wide + '.' + (els ? ' The bottom is set by ' + (cur.e.chain.stages[els.stage] && cur.e.chain.stages[els.stage].name ? 'the ' + cur.e.chain.stages[els.stage].name + '\'s ' : 'the ') + els.what.replace(/, together$/, '').replace(/, (?=[^,]*$)/, ' and ') + '.' : '') + (R.hf ? cur.e.res.step ? ' The top is what the source, through the turns, makes of the input transformer\'s windings, ' + (cur.e.chain.stages.some(root.Bench.hasTop) ? 'what the driver makes of the interstage\'s, ' : '') + 'and the valves\' own capacitance; the output transformer\'s is left out.' : cur.e.chain.stages.some(root.Bench.hasTop) ? ' The top is what the driver makes of the interstage transformer\'s windings and the next grid; the output transformer\'s is left out.' : ' The top is the valves\' own capacitance; a real transformer\'s winding falls off sooner.' : ''), label: 'Frequency response, ' + wide };
    }

    function ohm(z) { return (z >= 1000 ? sig(z / 1000, 3) + ' kΩ' : sig(z, 3) + ' Ω'); }
    function why(l) { return l ? 'the ' + (cur.e.chain.stages[l.stage].name || 'valve') + (l.why === 'grid' ? '\'s grid reaches 0 V' : ' runs out of current') : 'something gives'; }
    // the clip into other loads: watts into a speaker or headphones, volts out of a line stage
    function power() {
      var P = cur.loads(), w = api.unit() === 'W' || (api.load() || {}).kind === 'headphone', v = function (p) { return w ? p.watts : p.vout; }, say = w ? watts : volts, here = P[4], x = log(P[0].z, P[P.length - 1].z, X0 + 8, X1 - 8), most = Math.max.apply(null, P.map(v).concat(old && old.e && old.z === cur.z ? old.loads().map(v) : [])), step = Math.pow(10, Math.floor(Math.log10(most))), top; step = most / step > 5 ? 2 * step : most / step > 2 ? step : step / 2; top = Math.ceil(1.02 * most / step) * step;
      var y = lin(0, top, Y1, Y0), ys = [], q, line = function (L, cls) { return '<path class="' + cls + '" d="' + path(L.map(function (p) { return [x(p.z), y(v(p))]; })) + '"/>'; }; for (q = 0; q <= top * 1.001; q += step) ys.push(q);
      var s = grid([P[0], P[2], P[4], P[6], P[8]].map(function (p) { return x(p.z); }), ys.map(y)); ys.forEach(function (q, i) { if (i) s += text(X0 - 5, y(q) + 3.5, say(q), '', 'end'); }); [0, 2, 4, 6, 8].forEach(function (i) { s += text(x(P[i].z), Y1 + 14, ohm(P[i].z), '', 'middle'); });
      if (old && old.e && old.z === cur.z) s += line(old.loads(), 'o'); s += line(P, 'c') + '<circle class="p" cx="' + x(here.z).toFixed(1) + '" cy="' + y(v(here)).toFixed(1) + '" r="4.5"/>'; var best = P.reduce(function (a, p) { return v(p) > v(a) ? p : a; });
      return { svg: s, head: say(v(here)), sub: 'into ' + ohm(here.z) + ' before it clips, at ' + pct(here.thd), words: 'It stops where ' + why(here.limit) + '. Into half the load it makes ' + say(v(P[2])) + ', into twice ' + say(v(P[6])) + (best !== here ? '; the most is ' + say(v(best)) + ', into ' + ohm(best.z) : '') + '. ' + ((api.load() || {}).kind === 'speaker' ? 'A speaker wanders between such values over its band.' : 'The winding stays as it is.'), label: 'The most before clipping into loads from ' + ohm(P[0].z) + ' to ' + ohm(P[8].z) + ': ' + say(v(here)) + ' into ' + ohm(here.z) };
    }
    // the maker's sheet: each figure, and how far from it half of the amplifiers lie that were built and measured
    function figures() {
      var F = cur.sheet(), M = api.margins ? api.margins() : {}, kind = (api.load() || {}).kind, line = kind === 'line', near = function (k) { return M[k] ? '± ' + Math.max(1, Math.round(100 * M[k].off)) + ' %' : ''; }, rows = [
        [line ? 'Most before clipping' : 'Power before clipping', line ? volts(F.vout) : watts(F.power), near('power_w')], ['Distortion at ' + out(cur, F.at), pct(F.thd), near('thd_pct')], ['Bass, 3 dB down', F.lf ? hertz(F.lf) : 'below 5 Hz', near('lf_hz')], ['Treble, 3 dB down', F.hf ? hertz(F.hf) : 'not known', F.hf ? 'at best' : ''], ['Within 1 dB', (F.lf1 ? hertz(F.lf1) : 'below 5 Hz') + ' to ' + (F.hf1 ? hertz(F.hf1) : 'not known'), ''],
        ['Output impedance', ohm(sig(F.zout, 2)), near('zout_ohm')], line ? null : ['Damping factor', String(sig(F.damping, 2)), near('zout_ohm')], ['Gain', sig(F.gain, 3) + ' dB', near('gain_db')], ['Full output from', volts(F.sens) + ' rms in', ''], F.snr ? ['Noise under full output', Math.round(F.snr) + ' dB, A', 'at best'] : null, F.heat ? ['Heat, whole amplifier', watts(F.heat), ''] : null].filter(Boolean), h = Math.min(18, 170 / rows.length), s = '';
      rows.forEach(function (r, i) { var y = 21 + i * h; s += text(16, y, r[0], 'fl') + text(286, y, r[1], 'fv', 'end') + (r[2] ? text(346, y, r[2], 'fm', 'end') : ''); });
      return { svg: s, head: 'Figures', sub: '', words: 'Worked out from data sheets and the circuit. Half of the library\'s measured amplifiers lie within the percentages. At best: a real transformer\'s winding, and hum picked up from the mains, take from it.', below: '', link: true, label: rows.map(function (r) { return r[0] + ' ' + r[1]; }).join(', ') };
    }

    // ------------------------------------------------------------------ the front panel
    function draw(fresh) {
      var S = null, on = !!cur; if (on) try { S = { harmonics: harmonics, level: against, noise: noise, response: response, power: power, figures: figures }[tab](); } catch (e) { S = { svg: '', head: '–', sub: '', words: 'The bench gives this amplifier no such curve: ' + e.message, label: '' }; }
      var had = el.contains(document.activeElement) ? document.activeElement.getAttribute('data-an') || document.activeElement.id : null, db = on ? 20 * Math.log10(level(cur) / cur.top) : -9, lev = on && (tab === 'harmonics' || tab === 'level');
      el.innerHTML = '<div class="an-h"><h2>Analyser</h2><button type="button" class="ws-ic" data-an="close" aria-label="Put the analyser away"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg></button></div>' +
        '<div class="an-crt' + (on ? ' on' : '') + '"><svg viewBox="0 0 360 190" role="img" aria-label="' + esc(S ? S.label : 'The screen is dark') + '">' + (S ? '<g class="' + (fresh ? 'new' : '') + '">' + S.svg + '</g>' + (S.link ? '' : text(X0, 22, S.head, 'big') + text(X0 + 9 + 10.4 * S.head.length, 22, S.sub, 'sub')) : '') + '</svg></div>' +
        '<div class="an-b" role="group" aria-label="What it shows">' + TABS.map(function (t) { return '<button type="button" data-an="' + t[0] + '" aria-pressed="' + (t[0] === tab) + '"><i aria-hidden="true"></i>' + t[1] + '</button>'; }).join('') + '</div>' +
        '<label class="an-l"' + (lev ? '' : ' hidden') + '><span>Level</span><input type="range" id="an-level" min="-32" max="1" step="0.5" value="' + Math.max(-32, Math.min(1, db)).toFixed(1) + '" aria-valuetext="' + (on ? esc(out(cur, level(cur))) : '') + '"><b>' + (on ? esc(out(cur, level(cur))) : '') + '</b></label>' +
        (S && S.below || '') + '<p class="an-w">' + esc(S ? S.words : 'Switch the amplifier on and it reads what comes out.') + (S && S.link ? ' <a href="#/evidence">How sure is that?</a>' : '') + '</p>' + (old && on ? '<p class="an-o">The faint trace is the build as it was before this change.</p>' : '');
      if (had) { var f = had === 'an-level' ? document.getElementById(had) : el.querySelector('[data-an="' + had + '"]'); if (f) f.focus({ preventScroll: true }); }
    }
    // the fader: the screen follows it, the panel round it stays as it is, so it keeps the finger
    function slide(input) {
      if (!cur) return; part = Number(input.value); var S = tab === 'level' ? against() : harmonics(), v = out(cur, level(cur)), svg = el.querySelector('.an-crt svg'), by = el.querySelector('.an-by'), t = document.createElement('div');
      svg.innerHTML = '<g>' + S.svg + '</g>' + text(X0, 22, S.head, 'big') + text(X0 + 9 + 10.4 * S.head.length, 22, S.sub, 'sub'); svg.setAttribute('aria-label', S.label); input.setAttribute('aria-valuetext', v); el.querySelector('.an-l b').textContent = v; el.querySelector('.an-w').textContent = S.words; if (by) { t.innerHTML = S.below || ''; if (t.firstChild) by.replaceWith(t.firstChild); }
    }
    function show(id) { if (id && TABS.some(function (t) { return t[0] === id; })) { tab = id; try { root.localStorage.setItem(KEEP, id); } catch (e) { /* no storage */ } } draw(true); }
    function press(b) { var a = b.getAttribute('data-an'); if (a === 'close') { api.close(); return; } show(a); }
    draw();
    return { sync: sync, show: show, tab: function () { return tab; }, press: press, input: slide, forget: function () { if (old) { old = null; draw(); } }, words: function () { var p = el.querySelector('.an-w'); return p ? p.textContent : ''; }, now: function () { return cur; }, shut: function () { clearTimeout(timer); el.innerHTML = ''; } };
  }

  root.Analyser = { mount: mount, TABS: TABS, HEAR: HEAR };
})(typeof self !== 'undefined' ? self : this);
