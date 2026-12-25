/* SET amp designs: a build as a physical thing (GAME.md section 27). The Workshop's record says which parts there are
   and what they are worth; this says where each one stands, in millimetres, and which of its terminals is wired to
   which. The 3D bench draws what comes out of here and holds no knowledge of its own.
   In four steps, each a function of the one before, so the same record always gives the same amplifier:
   - wiring(rec, cat): every part a builder would have in hand, for both channels, with its terminals and the net each
     belongs to: valves by their pins, a rectifier's two plates, a transformer's lugs, the jacks and the mains inlet
     that no recipe names but every amplifier has.
   - body(c, cat): how big it is and where its terminals are, from data/game/bodies.json (makers' sheets; a size that
     is only usual for its class says so).
   - arrange(rec, cat): a first layout, as a builder would try it: iron along the back, each valve in front of its
     transformer, the supply down the middle, small parts on turret boards beside their sockets; the right channel is
     the left one's mirror image. Whatever the player has moved (rec.game.bench) stands where it was put.
   - route(m): wires in straight runs and right angles, side by side in lanes, round the parts rather than over them.
   Axes: x to the right, y to the back, seen from above; the deck's middle is 0, 0. A terminal's z is its height off the
   deck on its own side. In the browser window.Physical; in Node require('./physical.js'). Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./board.js'), require('../work.js'), require('../modules.js'));
  else root.Physical = factory(root.Board, root.Work, root.Modules);
})(typeof self !== 'undefined' ? self : this, function (Bd, W, Ms) {
  'use strict';

  function num(v) { return typeof v === 'number' && isFinite(v); }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function up5(v) { return Math.ceil(v / 5 - 1e-9) * 5; }
  function snap(v, q) { return Math.round(v / q) * q; }
  function isTwin(t) { return /\btwin\b|\bdual\b|double/i.test((t && t.kind) || ''); }
  function isPentode(t) { return !!(t && t.model && t.model.law === 'pentode'); }
  function modOf(x, cat) { return x && x.use ? cat.reg[x.use] || null : null; }

  // ------------------------------------------------------------------ 1. which terminal is wired to which
  /* What a net is, by its name: its place in the order says which name wins when two are joined. The bench colours its
     wire as the RMA's chassis-wiring standard does (REC-108-A, 1949, as the Radiotron Designer's Handbook prints it): red
     for B+, blue plates, green grids, yellow cathodes, orange screens, brown heaters, black ground, grey for the mains.
     The standard leaves violet unused, which the bias has here; what comes in and goes out is white. */
  var ROLES = [
    ['gnd', /^0$/, 'ground'], ['mains', /^m[NLP]/, 'mains'], ['bias', /^(nb|neg)/, 'bias'], ['hvac', /^wb?\d/, 'high-voltage winding'], ['hv', /^(s\.|n\d|b\d)/, 'B+'],
    ['plate', /^(p\d|m\d|x\d|o\d)/, 'plate'], ['heat', /^(f[ab]\d|h\d|raw|hr|rf)/, 'heater'], ['cath', /^(k\d|d\d)/, 'cathode'], ['screen', /^s\d/, 'screen'],
    ['grid', /^(g\d|v\d)/, 'grid'], ['sig', /^in/, 'signal'], ['out', /^out/, 'output']
  ];
  function roleOf(net) { for (var i = 0; i < ROLES.length; i++) if (ROLES[i][1].test(net)) return ROLES[i][0]; return 'sig'; }
  function rank(net) { for (var i = 0; i < ROLES.length; i++) if (ROLES[i][1].test(net)) return i; return 99; }

  // a pin's electrodes and the unit of a twin they belong to: 'K+G3' or 'G.2' or 'F+'
  function electrodes(word) {
    var m = /^(.*?)(?:\.(\d))?$/.exec(word), s = m[1];
    return { of: s === 'F+' || s === 'F-' ? [s] : s.split('+'), unit: m[2] ? +m[2] : null };
  }
  // which half of a valve of two unlike halves a record is: the 6EM7's unit 1, or the power half
  function halfOf(t) { return !t ? null : /-1$/.test(t.id) ? 1 : /-2$/.test(t.id) || /unit No\.?\s*2|section 2|triode section of/i.test(t.kind) ? 2 : null; }

  function wiring(rec, cat) {
    var plots = Bd.project(rec, cat), by = {}, st = rec.stages || [], chs = rec.channels === 1 ? [''] : ['L', 'R'], out = [], taps = [], up = {}, seen = {}, done = {}, bodies = (cat.bodies || {}).valves || {};
    plots.forEach(function (p) { by[p.key] = p; });
    function N(n, c) { return c ? n + ':' + c : n; }
    function find(a) { while (up[a] != null) a = up[a]; return a; }
    function join(a, b) { a = find(a); b = find(b); if (a === b) return; var ra = rank(a), rb = rank(b), keep = ra !== rb ? ra < rb : (a.indexOf(':') < 0) !== (b.indexOf(':') < 0) ? a.indexOf(':') < 0 : a < b; if (keep) up[b] = a; else up[a] = b; }
    function sup(id) { return (rec.supplies || []).filter(function (x) { return x.id === id; })[0] || null; }
    function rail(id, c) { var x = sup(id); return x && x.per === 'channel' ? N('s.' + id, c) : 's.' + id; }
    // a part: p its plot, n its brick (null for one that only comes along), c its channel ('' where both share it)
    function add(p, n, c, o) {
      var b = n != null && p.bricks[n] || null, base = p.key + '/' + (o.name || b.type + (b.stud ? '@' + b.stud : '')), k = 2, id = base;
      while (seen[id + ':' + c]) id = base + '#' + k++;
      seen[id + ':' + c] = 1; delete o.name;
      var q = { id: N(id, c), at: id, key: p.key, n: n, ch: c, b: b, type: b ? b.type : o.type, kind: p.kind, stage: p.stage };
      for (var x in o) q[x] = o[x];
      if (!q.type) q.type = b.type;
      out.push(q); return q;
    }
    function each(p, f) { (p && p.bricks || []).forEach(function (b, n) { f(b, n); }); }

    // --- what every stage is made of: its grid, plate, cathode, the node its load hangs from and where its signal leaves
    var B = Bd.bplusOf(rec, cat);
    function board(i) { return !!(st[i].use && !st[i].tube && !st[i].socket); }
    function fixed(i) { return !!(st[i] && st[i].bias && st[i].bias.use === 'fixed-bias'); }
    // where a grid's leak returns: to 0 V, or to the bias pot; a follower hands its own grid's volts on, so what bounds it is the next valve's
    function cold(i, c) { while (st[i] && board(i) && i < st.length - 1) i++; return fixed(i) ? N('v' + i, c) : '0'; }
    function leaves(i, c) {
      var s = st[i], m = modOf(s.load, cat), l = m && m.model && m.model.load;
      if (board(i)) return N('o' + i, c);
      if (l === 'cathode') return N('k' + i, c);
      if (l === 'mu-follower' || (l === 'srpp' && (s.load.params || {}).out !== 'plate')) return N('m' + i, c);
      return N('p' + i, c);
    }
    function onward(i, c) { return i < st.length - 1 ? N('g' + (i + 1), c) : N('out', c); }
    st.forEach(function (s, i) {
      chs.forEach(function (c) {
        if (s.feed && sup(s.feed)) join(N('b' + i, c), rail(s.feed, c));
        if (fixed(i)) { join(N('k' + i, c), '0'); }
        // a directly heated valve's cathode is its filament: the middle of a hum pot on AC, one end of it on DC
        var t = s.tube && cat.tubes[s.tube]; if (!t || !W.isDH(t)) return;
        var f = Bd.filOf(rec, i); if (f && f.ac && !(s.bias && s.bias.use === 'filament-bias')) return;
        join(N('k' + i, c), N('fb' + i, c));
      });
    });

    // --- the way in
    var ps = by.source, pi = by.input;
    /* E34: with a transformer first, the source's own ground goes to its primary and no further, so the jack's shell stands apart
       from the chassis; the secondary drives the volume control, or the grid itself, from the amplifier's ground (or the bias) up. */
    var su = (pi && pi.bricks || []).some(function (b) { return b.type === 'input-transformer'; }), vol = (pi && pi.bricks || []).some(function (b) { return b.type === 'pot'; }), src = su ? 'ins' : 'in';
    chs.forEach(function (c) { add(ps, ps.bricks.length ? 0 : null, c, { name: 'jack', type: 'rca', terms: [['tip', N('in', c)], ['shell', su ? N('ing', c) : '0']], wall: 'back' }); });
    each(pi, function (b, n) {
      if (b.type === 'pot') { var T = []; chs.forEach(function (c) { T.push(['top' + c, N(src, c)], ['wiper' + c, N('g0', c)], ['low' + c, '0']); }); add(pi, n, '', { terms: T, wall: 'front' }); return; }
      if (b.type === 'input-transformer') { chs.forEach(function (c) { if (!vol) join(N('ins', c), N('g0', c)); add(pi, n, c, { terms: [['P1', N('in', c), 'a'], ['P2', N('ing', c), 'a'], ['S1', N('ins', c), 'b'], ['S0', vol ? '0' : cold(0, c), 'b']] }); }); return; }
      chs.forEach(function (c) { join(N(src, c), N('g0', c)); add(pi, n, c, { terms: [['a', N('g0', c)], ['b', su ? cold(0, c) : '0']] }); });
    });

    // --- valves, in the bulbs they come in: a twin's halves may serve two stages
    W.bottles(st, cat.tubes).forEach(function (bt) {
      var t = cat.tubes[bt.tube], V = bodies[bt.tube], whole = /both units in parallel/.test(t.kind || ''), per = isTwin(t) && !whole ? 2 : 1, units = [];
      bt.stages.forEach(function (i) {
        var s = st[i], m = s.parallel > 1 ? Math.round(s.parallel) : 1, u;
        for (u = 0; u < m; u++) units.push({ i: i, top: false });
        if (s.load && s.load.use === 'srpp-load') for (u = 0; u < m; u++) units.push({ i: i, top: true });
      });
      for (var k = 0; k < Math.ceil(units.length / per); k++) seat(units.slice(k * per, k * per + per));
      function seat(us) {
        var a = us[0], p = by[(a.top ? 'plate' : 'stage') + a.i], n = a.top ? p.bricks.map(function (b) { return b.type; }).indexOf('top-valve') : 0;
        chs.forEach(function (c) {
          var T = [], fil = 0, h = 0, pins = (V && V.pins) || {}, three = Object.keys(pins).some(function (q) { return pins[q] === 'HM'; }) && Object.keys(pins).filter(function (q) { return pins[q] === 'H'; }).length === 2, low = t.filament && t.filament.v < 10;
          function who(unit) {
            if (per === 1) return us[0];
            var hit = us.filter(function (x) { return halfOf(cat.tubes[st[x.i].tube]) === unit; })[0]; if (hit) return hit;
            if (us.some(function (x) { return halfOf(cat.tubes[st[x.i].tube]); })) return us.length > 1 ? us.filter(function (x) { return halfOf(cat.tubes[st[x.i].tube]) == null; })[0] || null : null;
            return us[unit === 2 ? 1 : 0] || null;
          }
          function net(e, unit) {
            var x = who(unit || 1), i, pent;
            if (e === 'F+') return N('fa' + a.i, c); if (e === 'F-') return N('fb' + a.i, c); if (e === 'F') return N((fil++ ? 'fb' : 'fa') + a.i, c);
            if (e === 'H') { h++; return three && low ? 'h1' : h % 2 ? 'h1' : 'h2'; }
            if (e === 'HM') return three && low ? 'h2' : null;
            if (e === 'S') return '0';
            if (!x) return null; i = x.i; pent = isPentode(cat.tubes[st[i].tube]);
            if (x.top) return e === 'P' ? N('b' + i, c) : e === 'G' ? N('p' + i, c) : e === 'K' ? N('m' + i, c) : null;
            if (e === 'G' || e === 'G1') return N('g' + i, c);
            if (e === 'P') return N('p' + i, c);
            if (e === 'K' || e === 'G3') return N('k' + i, c);
            if (e === 'G2') return pent ? N('s' + i, c) : N('p' + i, c);
            return null;
          }
          function role(e, unit, z) { var x = who(unit || 1); if (e.charAt(0) === 'F') return { e: /^fa/.test(z) ? 'A' : 'B', i: a.i }; return x && /^(P|K|G2)$/.test(e) ? { e: e, i: x.i, top: !!x.top } : null; }
          Object.keys(pins).forEach(function (q) { var e = electrodes(pins[q]), z = net(e.of[0], e.unit); if (z) T.push([q, z, null, role(e.of[0], e.unit, z)]); });
          [].concat((V && V.cap) || []).forEach(function (e, j) { var z = net(e, 1); if (z) T.push(['cap' + j, z, null, role(e, 1, z)]); });
          add(p, n, c, { name: 'valve', type: 'valve', tube: bt.tube, terms: T, also: us.slice(1).map(function (x) { return (x.top ? 'plate' : 'stage') + x.i; }), dh: W.isDH(t) });
        });
      }
    });

    st.forEach(function (s, i) {
      var pb = by['bias' + i], pl = by['plate' + i], pc = by['couple' + i], pg = by['screen' + i], pf = by['feed' + i], pw = by['fil' + i], t = s.tube && cat.tubes[s.tube];
      // --- a follower board
      if (board(i)) {
        var F = s.feeds || {}, src = F.pos || s.feed || (B && B.id);
        each(by['stage' + i], function (b, n) { chs.forEach(function (c) { add(by['stage' + i], n, c, { terms: [['in', N('g' + i, c)], ['out', N('o' + i, c)], ['+', src ? rail(src, c) : null], ['−', F.neg ? rail(F.neg, c) : null], ['0', '0']] }); }); });
        if (!(pc && pc.bricks.length)) chs.forEach(function (c) { join(N('o' + i, c), onward(i, c)); });
      }
      // --- the bias
      var nd = pb ? pb.bricks.filter(function (b) { return b.type === 'diode'; }).length : 0, jd = 0;
      each(pb, function (b, n) {
        var j = b.type === 'diode' ? jd++ : 0;
        chs.forEach(function (c) {
          var k = N('k' + i, c);
          if (b.type === 'capacitor') return add(pb, n, c, { terms: [['+', k], ['−', (b.v || {}).to === 'feed' ? N('b' + i, c) : '0']] });
          if (b.type === 'diode') return add(pb, n, c, { terms: [['a', j ? N('d' + i + '.' + j, c) : k], ['k', j < nd - 1 ? N('d' + i + '.' + (j + 1), c) : '0']] });
          if (b.type === 'bias-pot') return add(pb, n, c, { terms: [['neg', s.bias && s.bias.feed ? rail(s.bias.feed, c) : null], ['wiper', N('v' + i, c)], ['low', '0']] });
          return add(pb, n, c, { terms: [['a', b.stud === 'return' ? N('fb' + i, c) : k], ['b', '0']] });
        });
      });
      // --- the plate load
      var pair = pl && pl.bricks.some(function (b) { return b.type === 'top-valve'; }), tap = null;
      each(pl, function (b, n) {
        if (b.type === 'top-valve') return;
        chs.forEach(function (c) {
          var hi = N('b' + i, c), p = N('p' + i, c);
          if (b.type === 'link') { join(hi, p); return; }
          if (b.type === 'output-transformer') { add(pl, n, c, { terms: [['P1', hi, 'a'], ['P2', p, 'a'], ['S1', N('out', c), 'b'], ['S0', '0', 'b']], taps: ((b.v || {}).taps || []).length }); return; }
          if (b.type === 'interstage-transformer') { add(pl, n, c, { terms: [['P1', hi, 'a'], ['P2', p, 'a'], ['S1', onward(i, c), 'b'], ['S0', cold(i + 1, c), 'b']] }); return; }
          if (b.type === 'board') { var m = cat.reg[b.module], mu = m && m.model && m.model.load === 'mu-follower'; add(pl, n, c, { terms: [['+', hi], ['P', p]].concat(mu ? [['out', N('m' + i, c)], ['0', '0']] : []) }); return; }
          add(pl, n, c, { terms: [['a', pair && b.type === 'resistor' ? N('m' + i, c) : hi], ['b', p]] });
        });
      });
      // --- a pentode's screen
      each(pg, function (b, n) {
        chs.forEach(function (c) {
          var x = s.feed && sup(s.feed), from = (b.v || {}).from === 'before' ? (x && x.from ? rail(x.from, c) : B ? 's.' + B.id : null) : N('b' + i, c), g = N('s' + i, c);
          var gas = b.type === 'reference' && (b.v || {}).as !== 'zener';   // a gas tube: its plate on pin 5, its cathode on pin 2
          add(pg, n, c, gas ? { terms: [['5', g], ['2', '0']], gas: true, tube: (b.v || {}).value === 75 ? '0a3' : '0c3' } : { terms: b.type === 'resistor' ? [['a', from], ['b', g]] : [['+', g], ['−', '0']] });
        });
      });
      // --- on to the next grid, or out
      var iron = pc && pc.bricks.some(function (b) { return b.type === 'output-transformer'; });
      each(pc, function (b, n) {
        chs.forEach(function (c) {
          var from = leaves(i, c), to = onward(i, c);
          if (b.type === 'link') { join(from, to); return; }
          if (b.type === 'capacitor') return add(pc, n, c, { terms: [['a', from], ['b', iron ? N('x' + i, c) : to]] });
          if (b.type === 'output-transformer') return add(pc, n, c, { terms: [['P1', N('x' + i, c), 'a'], ['P2', (b.v || {}).to === 'cathode' ? N('k' + i, c) : '0', 'a'], ['S1', to, 'b'], ['S0', i < st.length - 1 ? cold(i + 1, c) : '0', 'b']], taps: ((b.v || {}).taps || []).length });
          return add(pc, n, c, { terms: [['a', to], ['b', iron || i === st.length - 1 ? '0' : cold(i + 1, c)]] });
        });
      });
      // --- its own feed: once for each supply, whoever shares it
      if (pf && pf.supply && pf.shared == null && !done[pf.supply]) {
        done[pf.supply] = 1; var x = sup(pf.supply), own = x.per === 'channel' ? chs : [''];
        each(pf, function (b, n) {
          own.forEach(function (c) {
            var o = rail(x.id, c), src = x.from ? rail(x.from, c) : B && B.id !== x.id ? 's.' + B.id : null;
            if (b.type === 'link') { chs.forEach(function (q) { taps.push([i + 1, q, rail(x.id, q), x.id]); }); return; }
            if (b.type === 'board') return add(pf, n, c, { terms: [['+', src], ['out', o], ['0', '0']] });
            if (b.type === 'lab-supply') return add(pf, n, c, { terms: [['+', o], ['−', '0']], wall: 'back' });
            return add(pf, n, c, { terms: b.stud === 'out' ? [[b.type === 'capacitor' ? '+' : 'a', o], [b.type === 'capacitor' ? '−' : 'b', '0']] : [['a', src], ['b', o]] });
          });
        });
      }
      // --- a directly heated valve's filament
      each(pw, function (b, n) {
        chs.forEach(function (c) {
          var a = N('fa' + i, c), z = N('fb' + i, c);
          if (b.type === 'heater-winding') { add(pw, n, c, { terms: [['S1', a, 'b'], ['S2', z, 'b'], ['L', 'mP', 'a'], ['N', 'mN', 'a']] }); if (t && W.isDH(t) && !(s.bias && s.bias.use === 'filament-bias')) add(pw, n, c, { name: 'hum-pot', type: 'hum-pot', aux: true, terms: [['a', a], ['w', N('k' + i, c)], ['b', z]] }); return; }
          if (b.type === 'lab-supply') return add(pw, n, c, { terms: [['+', a], ['−', z]], wall: 'back' });
          return add(pw, n, c, { terms: [['~', N('raw' + i + 'a', c), 'a'], ['~2', N('raw' + i + 'b', c), 'a'], ['+', a, 'b'], ['−', z, 'b']] });
        });
      });
    });
    // the tap on the next stage's output transformer that feeds this one (E19)
    taps.forEach(function (x) { out.forEach(function (q) { if (q.type === 'output-transformer' && q.stage === x[0] && q.ch === x[1]) q.terms.splice(1, 0, ['tap', x[2], 'a', { feed: x[3] }]); }); });

    // --- the heaters of the others
    each(by.heater, function (b, n) {
      var p = by.heater;
      if (b.type === 'heater-winding') return add(p, n, '', { terms: [['S1', 'h1', 'b'], ['S2', 'h2', 'b'], ['L', 'mP', 'a'], ['N', 'mN', 'a']] });
      if (b.type === 'lab-supply') return add(p, n, '', { terms: [['+', 'h1'], ['−', 'h2']], wall: 'back' });
      add(p, n, '', { terms: [['~', 'hr1', 'a'], ['~2', 'hr2', 'a'], ['+', 'h1', 'b'], ['−', 'h2', 'b']] });
    });

    // --- the high-voltage and the bias supplies, winding to last capacitor
    ladder(by.bplus, 'n', 'w', 1); ladder(by['bias-supply'], 'nb', 'wb', -1);
    function ladder(p, n0, w0, sign) {
      if (!p || !p.bricks.length) return;
      var id = p.supply, last = 1, wave = null, valve = null;
      p.bricks.forEach(function (b) { var m = /^s(\d)$/.exec(b.stud); if (m) last = Math.max(last, +m[1] + 1); if (b.type === 'winding') wave = (b.v || {}).wave; if (b.type === 'rectifier' && b.v && bodies[bodyId(b.v.part)]) valve = b.v.part; });
      if (id) { join(n0 + last, 's.' + id); chs.forEach(function (c) { join('s.' + id, rail(id, c)); }); }
      var ct = wave === 'ct' || wave === 'half';
      each(p, function (b, n) {
        var m = /^([cs])(\d)$/.exec(b.stud), k = m && +m[2];
        if (b.type === 'lab-supply') return add(p, n, '', { terms: sign > 0 ? [['+', 's.' + id], ['−', '0']] : [['−', 's.' + id], ['+', '0']], wall: 'back' });
        if (b.type === 'winding') return add(p, n, '', { terms: [['L', 'mP', 'a'], ['N', 'mN', 'a'], ['~', w0 + '1', 'b']].concat(wave === 'half' ? [] : [['~2', w0 + '2', 'b']], ct ? [['ct', '0', 'b']] : [], valve ? [['f1', 'rf1', 'a'], ['f2', 'rf2', 'a']] : []) });
        if (b.type === 'rectifier') return rectifier(p, n, b, n0 + '1', w0, wave, valve, sign);
        if (!m) return;
        if (m[1] === 'c') { if ((b.v || {}).value > 0) add(p, n, '', { terms: sign > 0 ? [['+', n0 + k], ['−', '0']] : [['−', n0 + k], ['+', '0']] }); return; }
        add(p, n, '', { terms: [['a', n0 + k], ['b', n0 + (k + 1)]] });
      });
    }
    function rectifier(p, n, b, top, w0, wave, valve, sign) {
      if (!valve) { add(p, n, '', { type: 'bridge', terms: wave === 'half' ? [['~', w0 + '1', 'a'], [sign > 0 ? '+' : '−', top, 'b']] : [['~', w0 + '1', 'a'], ['~2', w0 + '2', 'a'], [sign > 0 ? '+' : '−', top, 'b']].concat(wave === 'ct' ? [] : [[sign > 0 ? '−' : '+', '0', 'b']]) }); return; }
      var V = bodies[bodyId(valve)], twin = Object.keys(V.pins).some(function (q) { return /P\.2/.test(V.pins[q]); });
      for (var u = 0; u < (twin ? 1 : 2); u++) {
        var T = [], sep = Object.keys(V.pins).some(function (q) { return /^K/.test(V.pins[q]); }), f = 0;
        Object.keys(V.pins).forEach(function (q) {
          var e = electrodes(V.pins[q]), x = e.of[0], w = twin ? (e.unit === 2 ? '2' : '1') : String(u + 1);
          if (x === 'P') T.push([q, w0 + w]); else if (x === 'K') T.push([q, top]);
          else if (x === 'F' || x === 'H') { f++; if (e.of.indexOf('K') >= 0 || (!sep && f === 2)) { join('rf2', top); T.push([q, top]); } else T.push([q, sep && f === 2 ? 'rf2' : 'rf1']); }
        });
        [].concat(V.cap || []).forEach(function (e, j) { T.push(['cap' + j, w0 + (twin ? String(j + 1) : String(u + 1))]); });
        add(p, n, '', { name: 'rectifier', type: 'valve', tube: bodyId(valve), rect: true, terms: T, dh: true });
      }
      // a winding with no middle needs a way back from ground: with a valve above, two silicon diodes below (the hybrid bridge)
      if (wave === 'bridge') ['1', '2'].forEach(function (w) { add(p, null, '', { name: 'low-diode', type: 'diode', aux: true, terms: [['a', '0'], ['k', w0 + w]] }); });
    }
    each(by['bias-feed'], function (b, n) {
      var x = sup(by['bias-feed'].supply); add(by['bias-feed'], n, '', { terms: [['−', x && x.from ? 's.' + x.from : null], ['out', x ? 's.' + x.id : null], ['0', '0']] });
    });

    // --- the way out
    var po = by.load, L = po.bricks.length ? 0 : null;
    if (rec.type === 'headphone') add(po, L, '', { name: 'phones', type: 'phones-jack', terms: chs.map(function (c) { return ['tip' + c, N('out', c)]; }).concat([['sleeve', '0']]), wall: 'front' });
    else chs.forEach(function (c) { add(po, L, c, rec.type === 'preamp' ? { name: 'jack', type: 'rca', out: true, terms: [['tip', N('out', c)], ['shell', '0']], wall: 'back' } : { name: 'posts', type: 'posts', terms: [['+', N('out', c)], ['−', '0']], wall: 'back' }); });

    // --- a low-voltage transformer for the boards that make DC from AC, one winding each
    var raw = {}; out.forEach(function (q) { q.terms.forEach(function (t) { if (t[1] && /^(raw|hr)/.test(t[1])) raw[t[1]] = 1; }); });
    var rl = Object.keys(raw).sort(function (a, b) { var k = function (n) { return n.replace(/^(raw\d+)([ab])(.*)$/, '$1$3$2'); }; return k(a) < k(b) ? -1 : 1; });   // the two ends of a winding side by side
    if (rl.length) add({ key: by.heater && by.heater.bricks.length ? 'heater' : (plots.filter(function (p) { return p.kind === 'filament' && p.bricks.length; })[0] || { key: 'mains' }).key, kind: 'mains', bricks: [] }, null, '', { name: 'lt', type: 'lt-transformer', aux: true, terms: [['L', 'mP', 'a'], ['N', 'mN', 'a']].concat(rl.map(function (n, j) { return ['w' + j, n, 'b']; })) });
    // --- the mains, when anything is wound for it
    if (out.some(function (q) { return q.terms.some(function (t) { return t[1] === 'mP'; }); })) {
      var pm = { key: 'mains', kind: 'mains', bricks: [] };
      add(pm, null, '', { name: 'inlet', type: 'inlet', aux: true, terms: [['L', 'mL'], ['E', '0'], ['N', 'mN']], wall: 'back' });
      add(pm, null, '', { name: 'switch', type: 'switch', aux: true, terms: [['a', 'mL'], ['b', 'mP']], wall: 'front' });
    }
    // --- a rail the board does not draw (a follower's own supply) comes in on a connector
    var made = {}, want = {};
    out.forEach(function (q) { q.terms.forEach(function (t) { if (!t[1]) return; var f = find(t[1]); (want[f] = want[f] || []).push(q); }); });
    (rec.supplies || []).forEach(function (x) {
      var f = find('s.' + x.id); if (made[f] || !want[f] || want[f].some(function (q) { return q.type === 'lab-supply' || q.key === 'bplus' || q.key === 'bias-supply' || q.key === 'bias-feed' || (q.key || '').indexOf('feed') === 0; })) return;
      made[f] = 1; add({ key: 'rail-' + x.id, kind: 'mains', bricks: [] }, null, '', { name: 'rail', type: 'lab-supply', aux: true, label: x.rail || x.id, terms: [[x.v < 0 ? '−' : '+', f], [x.v < 0 ? '+' : '−', '0']], wall: 'back' });
    });

    // canonical nets, and a terminal with nowhere to go says so (net null)
    out.forEach(function (q) { q.terms = q.terms.map(function (t) { return { t: String(t[0]), net: t[1] ? find(t[1]) : null, side: t[2] || null, is: t[3] || null }; }); });
    return { parts: out, channels: chs, mono: rec.channels === 1, stages: st.length };
  }
  function bodyId(part) { return part === 'rca-866a' ? '866a' : part; }

  // ------------------------------------------------------------------ 2. how big each part is, and where its terminals are
  function pick(rows, at, v) { for (var i = 0; i < rows.length; i++) if (rows[i][at] >= v * 0.999) return rows[i]; return rows[rows.length - 1]; }
  /* A resistor with no rating on it takes one that carries its heat two and a half times over: the current is the stage's
     own, a filament's return carries the filament too, a supply's what the supply was built to give. */
  function wattsOf(c, rec, cat) {
    if (c.b && c.b.rating > 0) return c.b.rating;
    var v = c.b && c.b.v && c.b.v.value, s = c.stage != null ? rec.stages[c.stage] : null, i = 0, x;
    if (!(v > 0)) return 2;
    if (c.kind === 'bias' && s) { i = (s.ia_mA || 10) / 1000; if (c.b.stud === 'return') { x = Bd.filOf(rec, c.stage); i += ((s.bias && s.bias.params) || {}).filament_a || (x && x.params && x.params.a) || 0; } }
    else if (c.kind === 'plate' && s) i = (s.ia_mA || 5) / 1000;
    else if (c.kind === 'feed' && c.b.stud === 'in' && s) i = (s.ia_mA || 5) / 1000;
    else if (c.kind === 'screen') i = 0.002;
    else if (c.kind === 'bplus' || c.kind === 'bias-supply') { x = (rec.supplies || []).filter(function (q) { return q.id && /supply/.test(q.use || ''); })[0]; i = c.kind === 'bplus' && x && x.params ? (x.params.load_mA || 60) / 1000 : 0.005; }
    return Math.max(0.6, 2.5 * i * i * v);
  }
  function voltsOf(c, rec) {
    if (c.b && c.b.rating > 0) return c.b.rating;
    if (c.kind !== 'bias') return 450;
    var s = rec.stages[c.stage], r = s && s.bias && s.bias.params && s.bias.params.r_ohm;
    return r && s.ia_mA ? Math.max(16, 1.4 * r * s.ia_mA / 1000) : 63;
  }
  // a transformer's size from the power it handles: EI laminations and a stack to suit (usual sizes, no sheet behind them)
  var IRON = [[4, 48, 40, 36, 'EI48'], [12, 66, 55, 46, 'EI66'], [30, 84, 70, 56, 'EI84'], [70, 96, 80, 66, 'EI96'], [130, 108, 90, 74, 'EI108'], [240, 120, 100, 82, 'EI120'], [420, 135, 112, 92, 'EI135'], [1e9, 150, 125, 104, 'EI150']];
  // a toroid that handles what an EI transformer of this bulk does: usual sizes too, and never taller than a flat box takes
  var RINGS = [[30, 70, 32], [50, 80, 36], [80, 90, 40], [120, 95, 46], [160, 105, 50], [225, 115, 55], [300, 120, 60], [1e9, 138, 62]];
  function toroid(bulk) { var e = IRON.filter(function (q) { return q[1] * q[2] * q[3] >= bulk * 0.999; })[0] || IRON[IRON.length - 1], r = pick(RINGS, 0, Math.min(e[0], 1e6)); return { shape: 'iron', style: 'toroid', l: r[1], w: r[1], h: r[2], side: 'top', typical: true }; }
  function iron(va, style) { var r = pick(IRON, 0, va); return { shape: 'iron', style: style, l: r[1], w: r[3], h: r[2], core: r[4], typical: true }; }

  function body(c, rec, cat) {
    var D = cat.bodies || {}, P = (D.parts || {})[(c.b && c.b.part) || ''] || null, v = c.b && c.b.v || {}, r, z, C = v.value;
    if (c.type === 'valve') {
      var V = (D.valves || {})[c.tube] || { form: 'mini', dia: 22, seated: 55, base: 'noval', typical: true }, k = D.sockets[V.base];
      return { shape: 'valve', form: V.form, dia: V.dia, h: V.seated, base: V.base, cap: V.cap || null, socket: k, typical: !!V.typical, w: Math.max(V.dia, k.flange[1]), d: Math.max(V.dia, k.flange[1]), uw: k.body + 8, ud: k.body + 8, uh: 16, side: 'top', only: 'top', round: true };
    }
    if (c.type === 'resistor') {
      var w = wattsOf(c, rec, cat); z = P && P.len ? P : D.resistors.filter(function (q) { return q.w >= w * 0.999; })[0] || D.resistors[D.resistors.length - 1];
      return axial({ shape: 'axial', style: z.style === 'finned' ? 'finned' : z.style, len: z.len, dia: z.dia, wide: z.wide || z.dia, lead: z.lead, watts: P ? null : z.w });
    }
    if (c.type === 'diode') return axial({ shape: 'axial', style: 'diode', len: 9, dia: 5, lead: 1.2 });
    if (c.type === 'reference') return v.as === 'zener' ? axial({ shape: 'axial', style: 'zener', len: 28, dia: 4, lead: 0.8 }) : body({ type: 'valve', tube: c.tube }, rec, cat);
    if (c.type === 'capacitor') {
      if (c.kind === 'couple' || (C < 1.5 && c.kind !== 'bias') || (c.kind === 'bias' && C < 4.7)) {
        if (C <= 1) { r = pick(D.film, 0, C); return axial({ shape: 'axial', style: 'film', len: r[2], dia: r[1], lead: 0.8 }); }
        var grow = Math.pow(C, 1 / 3); return axial({ shape: 'axial', style: 'film', len: Math.min(80, 41.5 * Math.pow(grow, 0.8)), dia: Math.min(55, 16.5 * Math.pow(grow, 1.1)), lead: 1, typical: true });
      }
      if (c.kind === 'bias') {
        var need = voltsOf(c, rec), hit = D.axial_lytics.filter(function (q) { return q[0] >= C * 0.999 && q[1] >= need; })[0];
        if (hit) return axial({ shape: 'axial', style: 'lytic', len: hit[3], dia: hit[2], lead: 0.8, volts: hit[1] });
        r = pick(D.axial_hv, 0, Math.min(C, 100)); return axial({ shape: 'axial', style: 'lytic', len: r[2], dia: r[1], lead: 0.8, volts: need, typical: true });
      }
      if (C < 14) { r = pick(D.blocks, 0, C); return { shape: 'block', l: r[3], w: r[1], h: r[2], side: c.kind === 'feed' || c.kind === 'screen' ? 'under' : 'top', dw: r[3], dd: r[1], legs: r[3] - 4 }; }
      if (c.kind === 'feed' || c.kind === 'screen') if (C < 95) { r = pick(D.axial_hv, 0, C); return axial({ shape: 'axial', style: 'lytic', len: r[2], dia: r[1], lead: 0.8, volts: 450 }); }
      var many = Math.max(1, Math.min(4, Math.ceil(C / 700))); r = C < 95 ? [C, 22, 25] : pick(D.cans, 0, C / many);
      return { shape: 'can', dia: r[1], h: r[2], many: many, side: 'top', legs: 10 };
    }
    if (c.type === 'choke') {
      if (P) return Object.assign({ shape: 'iron', side: 'top' }, P);
      var mA = c.b && c.b.rating > 0 ? c.b.rating : c.kind === 'bplus' ? 120 : (rec.stages[c.stage] || {}).ia_mA || 30, e = (v.l_h || 10) * mA * mA * 1e-6; return Object.assign(iron(e * 170, 'open'), { side: 'top' });
    }
    if (c.type === 'output-transformer' || c.type === 'interstage-transformer') {
      if (P && P.style) return Object.assign({ shape: 'iron', side: 'top' }, P);
      var s = rec.stages[c.stage] || {}, load = (s.va_v || 200) * (s.ia_mA || 20) / 1000, t = c.type === 'interstage-transformer' ? 12 : rec.type === 'preamp' ? 10 : rec.type === 'headphone' ? 20 : 26 + 2.6 * load;
      return Object.assign(iron(t, 'potted'), { side: 'top' });
    }
    if (c.type === 'winding') { var Q = (rec.supplies || []).filter(function (q) { return q.params && q.params.v_ac_rms === v.v_rms; })[0], va = 40 + (c.kind === 'bias-supply' ? -34 : 1.6 * (v.v_rms || 300) * ((Q && Q.params.load_mA) || 80) / 1000); return Object.assign(iron(va, c.kind === 'bias-supply' ? 'open' : 'bells'), { side: 'top' }); }
    if (c.type === 'heater-winding') { var hv = v.value || 6.3; return Object.assign(iron(hv * 4 > 30 ? 30 : 12, 'open'), { side: 'top' }); }
    if (c.type === 'lt-transformer') return { shape: 'iron', style: 'toroid', l: 86, w: 86, h: 40, side: 'top', typical: true };
    if (c.type === 'board') {
      var m = cat.reg[c.b.module], f = m && m.footprint || { w_mm: 60, d_mm: 40, h_mm: 30 }, own = D.parts[c.b.module];
      return { shape: 'pcb', l: own && own.l || f.w_mm, w: own && own.w || f.d_mm, h: f.h_mm, side: 'under', module: c.b.module };
    }
    // E34: on a small board of its own with its damper beside it, as its builders mount it: 14 mm more than the can, for the terminal blocks
    if (c.type === 'input-transformer') { z = P || { l: 66, w: 32, h: 21, typical: true }; return { shape: 'pcb', l: z.l + 22, w: Math.max(z.w + 8, 40), h: z.h + 6, side: 'under', module: 'input-transformer', can: [z.l, z.w, z.h], damped: !!(v.rz_ohm > 0 && v.cz_pF > 0), typical: z.typical }; }
    if (c.type === 'bridge') return { shape: 'pcb', l: 44, w: 30, h: 14, side: 'under', module: 'bridge', typical: true };
    if (c.type === 'pot') { r = Object.assign({ shape: 'pot', gangs: 2, side: 'under', h: 44 }, P || { dia: 27, len: 30, typical: true }); r.w = r.len; r.l = r.dia; return r; }
    if (c.type === 'bias-pot') return { shape: 'trim', l: 14, w: 12, h: 10, side: 'under', typical: true };
    if (c.type === 'hum-pot') return { shape: 'humpot', dia: 20, h: 12, side: 'under', typical: true };
    if (c.type === 'rca') return { shape: 'rca', dia: 10, l: 14, w: 22, h: 14, side: 'under', typical: true };
    if (c.type === 'posts') return { shape: 'posts', l: 34, w: 24, h: 14, side: 'under', typical: true };
    if (c.type === 'phones-jack') return { shape: 'phones', l: 22, w: 30, h: 16, side: 'under', typical: true };
    if (c.type === 'inlet') return { shape: 'inlet', l: 50, w: 30, h: 28, side: 'under', typical: true };
    if (c.type === 'switch') return { shape: 'switch', l: 16, w: 28, h: 16, side: 'under', typical: true };
    if (c.type === 'lab-supply') return { shape: 'socket2', l: 28, w: 24, h: 18, side: 'under', typical: true };
    if (c.type === 'plug') { var per = perRow(c.terms.length); return { shape: 'plug', l: Math.max(30, per * 4.5 + 10), w: 30, h: 34, per: per, side: 'under', typical: true }; }
    return { shape: 'pcb', l: 40, w: 30, h: 20, side: 'under', typical: true };
  }
  // an umbilical's pins stand in rows of eight at most
  function perRow(n) { return Math.ceil(n / Math.ceil(n / 8)); }
  // a part that hangs on its two leads between two turrets: its leads reach 6 mm past the body
  function axial(b) { b.side = 'under'; b.span = Math.max(16, Math.round(b.len + (b.style === 'finned' ? 14 : 11))); b.l = b.span + 5; b.w = Math.max(b.wide || b.dia, 5); b.h = b.dia + 3; return b; }

  /* Where a body's terminals are, in its own axes, for the side it stands on: a part on the deck has them under it, one
     underneath has them beside it. The places are the same left and right, so a mirrored part needs no mirrored maker. */
  function places(c, B, side) {
    var T = c.terms, out = [], TUR = 9;
    function put(t, x, y, z) { out.push({ t: t.t, net: t.net, x: x, y: y, z: z }); }
    function row(list, x0, dx, y0, dy, z) { list.forEach(function (t, i) { var q = i - (list.length - 1) / 2; put(t, x0 + q * dx, y0 + q * dy, z); }); }
    var a = T.filter(function (t) { return t.side === 'a'; }), b = T.filter(function (t) { return t.side === 'b'; });
    if (B.shape === 'valve') {
      var k = B.socket, step = 360 / (k.places + (k.gap || 0)), R = k.circle / 2 + 3.5, deep = k.lug + (B.sunk || 0), put0 = put;
      // on its side along the floor: the circle of lugs stands upright behind its socket
      if (B.lying) put = function (t, x, y) { put0(t, x, B.w / 2 - 5, B.dia / 2 + 5 + y * 0.8); };
      T.forEach(function (t) {
        if (/^cap/.test(t.t)) { var two = [].concat(B.cap || []).length > 1; out.push({ t: t.t, net: t.net, x: two ? (+t.t.slice(3) ? -8 : 8) : 0, y: 0, z: B.h - (B.sunk || 0), cap: true }); return; }
        var n = +t.t, th; if (k.xy) { var q = k.xy[n - 1] || [0, 0]; put(t, -q[0] * 1.18, q[1] * 1.18, deep); return; }
        th = (k.gap ? n * step : (n - 0.5) * step) * Math.PI / 180; put(t, R * Math.sin(th), -R * Math.cos(th), deep);
      });
    } else if (B.shape === 'axial') { put(T[0], -B.span / 2, 0, TUR); if (T[1]) put(T[1], B.span / 2, 0, TUR); }
    else if (B.shape === 'can') row(T, 0, B.legs, side === 'under' ? B.dia / 2 + 3 : 0, 0, side === 'under' ? 5 : 8);
    else if (B.shape === 'block') row(T, 0, B.legs, 0, 0, side === 'top' ? 8 : TUR);
    else if (B.shape === 'iron') {
      var y = B.w / 2 - 9; if (side === 'under') y = B.w / 2 + 3;
      if (!a.length && !b.length) { a = T.slice(0, 1); b = T.slice(1); }
      var g = Math.min(9, (B.l - 14) / Math.max(1, Math.max(a.length, b.length) - 1)); row(a, 0, g, -y, 0, 8); row(b, 0, g, y, 0, 8);
    } else if (B.shape === 'pcb') {
      if (!a.length && !b.length) { a = T.filter(function (t) { return t.t !== 'out' && t.t !== 'P'; }); b = T.filter(function (t) { return t.t === 'out' || t.t === 'P'; }); if (!b.length) b = a.splice(1); }
      row(a, -B.l / 2 + 4.5, 0, 0, 5.1, 18); row(b, B.l / 2 - 4.5, 0, 0, 5.1, 18);
    } else if (B.shape === 'potdeck') T.forEach(function (t, i) { put(t, (i % 3 - 1) * 6, B.dia / 2 + 4, 14 + Math.floor(i / 3) * 11); });   // a volume control under the deck, its shaft up through it: a row of lugs to each gang, at its back
    else if (B.shape === 'pot') T.forEach(function (t, i) { put(t, (i % 3 - 1) * 5, -B.w / 2 + 9 + Math.floor(i / 3) * 11, 30 - B.dia / 2 - 4); });
    else if (B.shape === 'trim' || B.shape === 'humpot') row(T, 0, 5, B.shape === 'trim' ? 6 : 12, 0, 8);
    else if (B.shape === 'plug') T.forEach(function (t, i) { var r = Math.floor(i / B.per), m = Math.min(B.per, T.length - r * B.per); put(t, (i % B.per - (m - 1) / 2) * 4.5, -(B.w / 2 - 2), 20 + r * 7); });
    else if (c.wall) { var inw = c.wall === 'back' ? -1 : 1; row(T, 0, B.shape === 'posts' ? 19 : B.shape === 'inlet' ? 12 : B.shape === 'phones' ? 6 : 9, inw * (B.w / 2 - 2), 0, 27); }
    else row(T, 0, 6, 0, 0, 9);
    return out;
  }

  // ------------------------------------------------------------------ 3. a first layout
  function stamp(t) { var h = 2166136261, g = 5381; for (var i = 0; i < t.length; i++) { h = Math.imul(h ^ t.charCodeAt(i), 16777619); g = Math.imul(g, 33) ^ t.charCodeAt(i); } return (h >>> 0).toString(36) + (g >>> 0).toString(36); }
  var PRESSED = {}, HUGS = [0, 1, 2, 3, 4, 7];   // compact layouts found so far; the ways to pack the underside, tried in this order
  var EDGE = 14, STAND = 12, WALL = 4, APART = 64, RAISED = 24;    // the deck's margin, a turret board's top above the deck, a wall part's gap to its wall, two boxes' from frame to frame, a socket's plate above the floor of a case
  function turn(x, y, r) { var a = r * Math.PI / 180, c = Math.round(Math.cos(a) * 1e6) / 1e6, s = Math.round(Math.sin(a) * 1e6) / 1e6; return [x * c - y * s, x * s + y * c]; }
  // the room a part takes on its own side, turned: [w, d]
  function room(B, r) { var w = B.l || B.w || B.dia, d = B.l ? B.w : B.d || B.w || B.dia; if (B.cover) { w = B.cover[0]; d = B.cover[1]; } if (B.shape === 'can') { w = B.dia * B.many + 2 * (B.many - 1); d = B.dia; } if (B.shape === 'humpot') { w = 24; d = 22; } return Math.round(r / 90) % 2 ? [d, w] : [w, d]; }
  // what a part on the deck takes up underneath: a valve its socket, iron its two rows of lugs, a can its two
  function shade(c, x, y, r) {
    var B = c.body, o = [], q, k; function box(cx, cy, w, d) { q = turn(cx, cy, r); if (Math.round(r / 90) % 2) { k = w; w = d; d = k; } o.push({ x0: x + q[0] - w / 2, x1: x + q[0] + w / 2, y0: y + q[1] - d / 2, y1: y + q[1] + d / 2, id: c.id }); }
    if (B.shape === 'valve') box(0, 0, B.uw, B.ud);
    else if (B.shape === 'iron') { var n = Math.max(c.terms.filter(function (t) { return t.side !== 'b'; }).length, c.terms.filter(function (t) { return t.side === 'b'; }).length, 2), g = Math.min(9, (B.l - 14) / Math.max(1, n - 1)); box(0, -B.w / 2 + 9, n * g + 4, 11); box(0, B.w / 2 - 9, n * g + 4, 11); }
    else box(0, 0, 18, 12);
    return o;
  }
  function hits(a, b, gap) { return a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap; }
  function boxAt(x, y, w, d, id) { return { x0: x - w / 2, x1: x + w / 2, y0: y - d / 2, y1: y + d / 2, id: id }; }

  /* Small parts on one turret board: rows of parts side by side, the long ones first, each between its own two turrets.
     Of a few widths the squarest board wins. */
  function pack(list, more) {
    more = more || 0;
    var best = null, long = list.reduce(function (a, c) { return Math.max(a, room(c.body, 0)[0]); }, 0);
    [long, 1.35 * long, 1.8 * long, 2.2 * long, 2.8 * long].forEach(function (width) {
      var W0 = Math.max(width, 36), rows = [], rest = list.slice().sort(function (a, b) { return room(b.body, 0)[0] - room(a.body, 0)[0]; });
      while (rest.length) { var row = [], x = 0; for (var i = 0; i < rest.length; i++) { var w = room(rest[i].body, 0)[0]; if (!row.length || x + 3 + more + w <= W0) { x += (row.length ? 3 + more : 0) + w; row.push(rest[i]); rest.splice(i--, 1); } } rows.push({ list: row, w: x, d: row.reduce(function (a, c) { return Math.max(a, room(c.body, 0)[1]); }, 6) }); }
      var bw = rows.reduce(function (a, r) { return Math.max(a, r.w); }, 0) + 8, bd = rows.reduce(function (a, r) { return a + r.d + 4 + more; }, 0) + 6 - more, score = bw * bd * (1 + 0.5 * Math.abs(Math.log(bw / bd / 1.15)));
      if (!best || score < best.score) best = { score: score, rows: rows, w: up5(bw), d: up5(bd) };
    });
    var y = best.d / 2 - 5, at = {};
    best.rows.forEach(function (r) { var x = -r.w / 2; y -= r.d / 2; r.list.forEach(function (c) { var w = room(c.body, 0)[0]; at[c.id] = [Math.round((x + w / 2) * 2) / 2, Math.round(y * 2) / 2]; x += w + 3 + more; }); y -= r.d / 2 + 4 + more; });
    return { w: best.w, d: best.d, at: at };
  }
  // which turret board a small part belongs to: its stage's; a coupling goes with the grid it drives; the supply has its own
  function boardOf(c, rec) {
    if (c.ch === '' && rec.channels !== 1) return 'S';
    if (c.kind === 'bplus' || c.kind === 'bias-supply' || c.kind === 'heater' || c.kind === 'mains') return 'S';
    var i = c.stage || 0, nx = rec.stages[i + 1];
    return c.kind === 'couple' && nx && nx.tube ? i + 1 : i;
  }
  var PULL = { grid: 3, sig: 2.5, plate: 1.8, cath: 1.6, screen: 1.4, out: 1, hvac: 1, bias: 0.7, hv: 0.6, heat: 0.7, mains: 0.6, gnd: 0.08 };

  function arrange(rec, cat, opts) {
    /* Two ways to build: on a deck, with the wiring underneath; or inside a case, all of it on the floor with the lid off
       (rec.game.bench.inside), sockets on plates of their own so the wires reach their lugs. The case is the wiring's side
       of the deck and nothing else, so every part is 'under' there; `tall` says which would stand on a deck. What the
       player arranged is kept apart for each way: `at` on the deck, `into` in the case. */
    var m = wiring(rec, cat), G = (rec.game && rec.game.bench) || {}, inside = !!G.inside, at = (inside ? G.into : G.at) || {}, parts = m.parts, main = m.mono ? '' : 'L', mirror = G.mirror !== false && !m.mono;
    parts.forEach(function (c) { c.body = body(c, rec, cat); c.box = 0; c.tall = c.body.side === 'top'; if (inside) c.body = Object.assign({}, c.body, { side: 'under', only: 'under' }); }); m.inside = inside;
    // what the player's hand left for a thing: both channels alike, one place serves the two; each by itself, a place of its own
    function left(id, ch) { return (!mirror && ch ? at[id + ':' + ch] : null) || (mirror || !ch ? at[id] : null); }
    var caps = parts.filter(function (c) { return c.kind === 'bplus' && c.type === 'capacitor'; }).sort(function (a, b) { return a.b.stud < b.b.stud ? 1 : -1; }), last = caps.length > 1 ? caps[0] : null;
    parts.forEach(function (c) { c.home = c.type === 'lab-supply' || c === last ? 0 : c.terms.some(function (t) { return t.net && /^m[NLP]/.test(t.net); }) || /^(bplus|bias-supply|heater|mains)$/.test(c.kind) ? 1 : 0; });
    m.split = !!G.split && apart();
    /* The supply in a box of its own (rec.game.bench.split), as many builders have it: whatever touches the mains goes
       there, with the high-voltage supply, the bias's and the heaters'; the last capacitor stays beside the valves it
       feeds. The nets with ends in both boxes run through an umbilical, a connector in the back of each. A part the
       player carried across stands where it was put: its place says which box ([x, y, turn, side, box]). */
    function apart() {
      var seen = [{}, {}]; if (!parts.some(function (c) { return c.home; })) return false;
      parts.forEach(function (c) { var v = c.wall ? null : left(c.at, c.ch); c.box = v && v[4] != null ? v[4] : c.home; c.terms.forEach(function (t) { if (t.net) seen[c.box][t.net] = 1; }); });
      m.umbilical = Object.keys(seen[0]).filter(function (n) { return seen[1][n]; }).sort(function (a, b) { return rank(a) - rank(b) || (a < b ? -1 : 1); });
      ['plug', 'socket'].forEach(function (nm, k) { var c = { id: 'umbilical/' + nm, at: 'umbilical/' + nm, key: 'umbilical', n: null, ch: '', b: null, type: 'plug', kind: 'umbilical', wall: 'back', aux: true, box: k, home: k, terms: m.umbilical.map(function (n, i) { return { t: String(i + 1), net: n, side: null }; }) }; c.body = body(c, rec, cat); parts.push(c); });
      return true;
    }
    /* The Plinth 45's way of building (data/model.json, our first amplifier), for whatever wears its look: on the stone stand
       the valves, all in one row with the output valves outermost and sunk in wells of their own, and behind them the output
       transformers under crinkle covers, on their edges; every other transformer, choke and can that is low enough is inside.
       The volume control stands under the deck, its knob in a well at the front, between the meters. A supply of its own is
       all inside, its transformers toroids and its rectifier on its side, under a slab with slots for the warm air. */
    var LK = Object.assign({}, lookOf(rec), G.look || {}), plinth = LK.frame === 'plinth' && !inside, STRIP = plinth && LK.wide ? 60 : 0, WELL = 34, RIM = plinth ? 2 : EDGE, last1 = m.stages - 1;
    var rowGap = 14, TRY = [[0, 14], [0, 30], [1, 14], [1, 30], [2, 14], [3, 14], [4, 14], [7, 14]];   // ways to pack the underside of a plinth, [hug, the gap between the rows on the stone]: those that ever won
    // a transformer that brings out two windings for headphones has a jack for each: their names, for the front
    var tp = rec.type === 'headphone' ? ((((rec.stages || [])[last1] || {}).load || {}).params || {}).taps || [] : []; if (tp.length === 2 && tp.every(function (t) { return +t.id > 0; })) m.jacks = tp.map(function (t) { return t.id + ' Ω'; });
    if (plinth) parts.forEach(function (c) {
      var B = c.body, iron = B.shape === 'iron', out = c.type === 'output-transformer';
      if (c.type === 'pot' && STRIP) { c.wall = 'deck'; c.body = { shape: 'potdeck', dia: Math.max(B.dia, 34), gangs: B.gangs, l: Math.max(B.dia, 34) + 4, w: Math.max(B.dia, 34) + 4, h: 40, side: 'under', only: 'under' }; return; }
      if (c.wall) return;
      if (c.type === 'winding' && c.box) c.body = B = toroid(B.l * B.w * B.h);
      if (B.shape === 'valve' && c.box && (c.rect || c.gas) && B.dia <= 54) { c.body = Object.assign({}, B, { lying: true, l: B.dia + 10, w: B.h + 30, h: B.dia + 9, side: 'under', only: 'under' }); c.tall = false; return; }
      if (B.shape === 'valve' && !c.rect && !c.box && onStage(c, last1) && (B.form === 'st' || B.form === 'globe')) { c.body = Object.assign({}, B, { sunk: 22, w: Math.max(B.dia, B.socket.body) + 12, d: Math.max(B.dia, B.socket.body) + 12, uw: Math.max(B.dia, B.socket.body) + 10, ud: Math.max(B.dia, B.socket.body) + 10, uh: 38 }); return; }
      if (!c.tall) return;
      if (iron && c.box && B.h > 66 && B.w <= 66) c.body = B = Object.assign({}, B, { w: B.h, h: B.w });   // on its side in a flat box
      if ((iron && !out && B.h <= (c.box ? 66 : 62) && (c.box || (c.kind !== 'bplus' && c.kind !== 'heater'))) || (!iron && B.shape !== 'valve' && B.h <= 56)) { c.low = true; c.tall = false; return; }
      if (iron) { if (B.w > 1.5 * B.h) c.body = B = Object.assign({}, B, { w: B.h, h: B.w }); B.cover = [B.l + 9, Math.max(B.w + 9, 64), 0]; }
    });
    if (plinth) [0, 1].forEach(function (k) { var all = parts.filter(function (c) { return c.body.cover && c.box === k; }), top = all.reduce(function (a, c) { return Math.max(a, c.body.h + 6); }, 82); all.forEach(function (c) { c.body.cover[2] = top; }); });
    var tops = parts.filter(function (c) { return c.tall && !c.wall; });
    // the floor a part takes: in a case its lugs stand out beside it, and a socket has its plate
    function floor(c, r) { var q = room(c.body, r), g = inside && c.tall ? (c.body.shape === 'iron' ? [0, 12] : c.body.shape === 'can' ? [0, 10] : [2, 2]) : [0, 0]; return Math.round(r / 90) % 2 ? [q[0] + g[1], q[1] + g[0]] : [q[0] + g[0], q[1] + g[1]]; }
    function mine(ch, i, f) { return tops.filter(function (c) { return !c.box && c.ch === ch && c.stage === i && f(c); }); }
    function isIron(c) { return c.body.shape === 'iron'; } function isValve(c) { return (c.type === 'valve' && !c.rect) || !!c.gas; }

    // --- the rows of a channel, back to front, and of the supply between the channels
    function rowsOf(turned) {
      var rows = [];
      if (plinth) {   // what is covered at the back, then every valve in one row, the output valve outermost
        var own = tops.filter(function (c) { return !c.box && c.ch === main && c.stage != null; }), iron = own.filter(function (c) { return !isValve(c) && c.kind !== 'filament'; }), glass = own.filter(isValve).sort(function (a, b) { return b.stage - a.stage; });
        iron.forEach(function (c) { rows.push({ list: [c], turned: false, valve: false }); }); for (var n = 0; n < glass.length; n += 3) rows.push({ list: glass.slice(n, n + 3), turned: false, valve: true }); return rows;
      }
      for (var i = m.stages - 1; i >= 0; i--) {
        [mine(main, i, function (c) { return isIron(c) && c.kind !== 'filament' && c.kind !== 'feed'; }), mine(main, i, function (c) { return (isIron(c) && c.kind === 'feed') || (!isIron(c) && !isValve(c)); }), mine(main, i, isValve)].forEach(function (list, k) {
          if (!list.length) return;
          var last = rows[rows.length - 1], fresh = { list: list, turned: k < 2 && turned, valve: k === 2 };
          // two small valves one behind the other stand side by side instead
          if (last && last.valve && fresh.valve && span(last).w + span(fresh).w < 92) last.list = last.list.concat(list); else rows.push(fresh);
        });
      }
      return rows;
    }
    function span(r) { var w = 0, d = 0; r.list.forEach(function (c) { var q = floor(c, isIron(c) && r.turned ? 90 : 0); w += q[0] + (w ? 10 : 0); d = Math.max(d, q[1]); }); return { w: w, d: d }; }
    function middle(limit, turned, k) {
      var list = tops.filter(function (c) { return c.box === k && (k ? c.ch !== 'R' : (c.ch === '' && !(m.mono && c.stage != null && c.kind !== 'filament')) || (c.ch === main && c.kind === 'filament' && isIron(c))); }), rows = [];
      var order = function (c) { return c.type === 'winding' && c.kind === 'bplus' ? 0 : c.rect ? 1 : c.type === 'lt-transformer' || c.type === 'heater-winding' && c.kind === 'heater' ? 2 : c.type === 'choke' ? 3 : c.kind === 'filament' ? 4 : c.body.shape === 'can' || c.body.shape === 'block' ? 6 : 5; };
      list.sort(function (a, b) { return order(a) - order(b); }).forEach(function (c) {
        var pair = c.ch === main && !m.mono, tr = isIron(c) && turned, w = floor(c, tr ? 90 : 0), wide = pair ? 2 * w[0] + 10 : w[0], r = rows[rows.length - 1];
        if (r && !pair && !r.pair && r.w + 10 + wide <= limit && (order(c) !== 0)) { r.list.push(c); r.w += 10 + wide; r.d = Math.max(r.d, w[1]); }
        else rows.push({ list: [c], w: wide, d: w[1], pair: pair, turned: turned });
      });
      return rows;
    }
    // --- of a few ways to turn the iron and to fold the supply, the one that makes the best-shaped, smallest deck
    // (no smaller than such an amplifier's usual chassis, so that a build does not grow under the hand)
    // The supply's own box is as deep as the amplifier's, and as narrow as that lets it be.
    /* Two ways to lay it out. Close together (what a finished build gets, and every design of the library): below. Or with room
       to spare, on a deck that keeps its size while parts are added by hand, so that nothing jumps under a finger. A build that
       was arranged by hand stays as it was then: game.bench.dense, or for one from before there was a choice, with room. */
    var size = G.size || [0, 0], loose = inside || (opts && opts.loose != null ? opts.loose : G.loose || (Object.keys(at).length ? !G.dense : unfinished())), dz = !loose, snug = inside && !(opts && opts.loose != null ? opts.loose : G.loose || (Object.keys(at).length ? !G.dense : unfinished())); m.loose = loose && !snug;   // (snug: in a case, the same columns in the smallest one)
    function unfinished() { try { return Bd.report(rec, cat).some(function (x) { return x.level === 'block'; }); } catch (e) { return true; } }
    // the most volts between two bare ends, in hundreds and a little over: from its stages, its windings and its rails
    var MOST = Math.max(2.5, 1.12 * Math.max.apply(null, [150].concat((rec.stages || []).map(function (s) { return 1.12 * ((s.va_v || 0) + Math.abs(s.vg_v || 0)); }), parts.map(function (c) { var v = c.b && c.b.v || {}; return c.type === 'winding' ? 1.25 * (v.v_rms || 0) : c.type === 'lab-supply' ? v.value || 0 : 0; }))) / 100);
    if (dz) { var RD = pressed(); if (RD) return finish(RD); dz = false; m.loose = loose = true; }
    var plan0 = planOf(0, 0), plan1 = m.split ? planOf(1, plan0.d) : null, R0, R1;
    R0 = lay(0, plan0, Math.max(up5(plan0.w), up5(size[0])), Math.max(up5(plan1 ? plan1.d : plan0.d), up5(size[1])), false);
    R1 = plan1 && lay(1, plan1, Math.max(up5(plan1.w), up5(size[2] || 0)), R0.d, true);
    return finish(R1 ? [R0, R1] : [R0]);

    /* Close together: iron in rows across the whole deck, the widest at the back, the valves in front of it in a row or two;
       flat transformers on their edges; what is low enough inside, if that saves room; and underneath, boards on taller posts
       over the sockets. Of all the widths, rows and sides the smallest deck wins that holds everything and breaks none of the
       builder's rules (advice()): 12 mm between a signal transformer and the mains one, 40 mm from it to the first valve, 10 mm
       between an electrolytic and a valve. The search is remembered for a build whose parts are the same. */
    function pressed() {
      // an iron part has two ways to sit: on the deck on its narrowest side, inside on its flattest
      if (!plinth) parts.forEach(function (c) {
        var B = c.body, iron = B.shape === 'iron'; if (!c.tall || c.wall) return; c.poses = [B, B];
        if (iron && B.style !== 'toroid') { var a = Math.min(B.w, B.h), b = Math.max(B.w, B.h); c.poses = [b > 1.5 * a || B.w <= B.h ? Object.assign({}, B, { w: a, h: b }) : B, Object.assign({}, B, { w: b, h: a })]; }
        c.easy = !isValve(c) && B.shape !== 'valve' && c.type !== 'output-transformer' && c.type !== 'winding' && c.poses[1].h <= (iron ? 58 : 45); c.body = c.poses[0];
      });
      var RIM2 = plinth ? 2 : 8, mem = JSON.stringify([Math.round(10 * MOST), parts.map(function (c) { return [c.id, room(c.body, 0), c.body.h, c.body.cover ? 1 : 0, c.box, c.wall, c.low ? 1 : 0, c.terms.map(function (t) { return t.net; }).join()]; }), plinth, STRIP, size, m.mono]), out = [], mins = [], known; mem = stamp(mem); known = PRESSED[mem] || (cat.layouts || {})[mem];
      for (var k = 0; k < (m.split ? 2 : 1); k++) { var s = known ? known[k] : solve(k, k ? out[0].d : 0), R = s && again(k, s); if (!R && known) { known = null; s = solve(k, k ? out[0].d : 0); R = s && again(k, s); } if (!R) return null; out.push(R); mins.push(s); }
      if (!known) { var keys = Object.keys(PRESSED); if (keys.length > 160) keys.slice(0, 80).forEach(function (q) { delete PRESSED[q]; }); PRESSED[mem] = mins; }
      m.min_ = [mins[0].min[0], mins[0].min[1], mins[1] ? mins[1].min[0] : 0]; m.way = [mem, mins.map(function (s) { return { low: s.low, how: s.how, W: s.W, D: s.D, hug: s.hug, min: s.min }; })]; return out;

      function again(k, s) { lower(k, s.low); var S = shelves(k, s.W, s.how); return S && tryIn(k, { at: S.place(s.D) || [], A: [], M: [], wa: 0, wm: 0 }, s.W, s.D, false, s.hug); }
      function lower(k, ids) { if (!plinth) parts.forEach(function (c) { if (c.box === k && c.easy) { c.low = ids.indexOf(c.id) >= 0; c.body = c.poses[c.low ? 1 : 0]; } }); }
      function solve(k, deep) {
        var easy = plinth ? [] : parts.filter(function (c) { return c.box === k && c.easy; }), lows = [[]], best = null, tries = 0, wall0 = wallNeed(k), minD = k ? deep : Math.max(120, size[1] || 0), minW = Math.max(k ? 130 : 150, wall0, (k ? size[2] : size[0]) || 0);
        var cans = easy.filter(function (c) { return !isIron(c); }); if (cans.length) lows.push(cans); if (easy.length > cans.length) lows.push(easy);
        // and as many of them, the largest first or the smallest, as make the two sides equally full
        var size1 = function (c) { var q = room(c.poses[1], 0); return q[0] * (q[1] + 12) * (c.ch === main && !m.mono ? 2 : 1); }, topA = 0, lowA = 0; parts.forEach(function (c) { if (c.box !== k) return; var q = room(c.body, 0), a = q[0] * q[1]; if (c.tall && !c.wall) { topA += a; shade(c, 0, 0, 0).forEach(function (b) { lowA += (b.x1 - b.x0) * (b.y1 - b.y0) * 0.5; }); } else lowA += a * 1.2; });
        [1, -1].forEach(function (way) { var l = [], T = topA, L = lowA, heads = easy.filter(function (c) { return c.ch !== 'R' || m.mono; }).sort(function (a, b) { return way * (size1(b) - size1(a)); }); heads.forEach(function (c) { var a = size1(c); if (T - a * 0.6 < L + a) return; T -= a; L += a; easy.forEach(function (e) { if (e.at === c.at) l.push(e); }); }); if (l.length && l.length < easy.length) lows.push(l); }); lows = lows.map(function (l) { return l.map(function (c) { return c.id; }); });
        function score(w, d) { return w * d * (1 + (k ? 0 : plinth ? 2.2 : 0.9) * Math.pow(Math.log(w / d / (plinth ? 1.15 : 1.35)), 2)); }
        // first any deck that holds it all, from full ones to roomier ones; then in from every side, a step at a time
        var kinds = []; lows.forEach(function (low) { lower(k, low); var U = 0, F = 0; parts.forEach(function (c) { if (c.box !== k) return; var q = room(c.body, 0); if (!(c.tall && !c.low && !c.wall) && c.body.shape !== 'axial' && c.body.shape !== 'trim') F += (q[0] + 1) * (q[1] + (c.low ? 12 : 1)); else if (c.tall && !c.low && c.body.shape === 'valve') F += c.body.uw * c.body.ud * 0.6; if (c.tall && !c.low && !c.wall) shade(c, 0, 0, 0).forEach(function (b) { U += (b.x1 - b.x0) * (b.y1 - b.y0) * 0.5; }); else U += (q[0] + 2) * (q[1] + (c.low ? 12 : 2)) * (c.body.shape === 'axial' ? 1.25 : 1); }); ways(k).forEach(function (how) { kinds.push({ low: low, how: how, U: U, floor: F }); }); });
        function holds(q, w, d) { // (q: what is inside, and how the rest is set out)
          if (w < minW - 0.1 || (k ? d !== deep : d < minD - 0.1)) return null; lower(k, q.low); var S = shelves(k, w, q.how), at = S && S.place(d), r = null; if (!at) return null; tries++; if (q.floor > 0.86 * w * d || q.U > 1.02 * w * d) return null;
          for (var h = 0; h < HUGS.length; h++) if (tryIn(k, { at: at, A: [], M: [], wa: 0, wm: 0 }, w, d, false, HUGS[h])) return { low: q.low, how: q.how, U: q.U, floor: q.floor, W: w, D: d, hug: HUGS[h], s: score(w, d), min: [w, d] }; return r;
        }
        // for every choice of what is inside: in from the best way that holds, then the other ways where it could be smaller still, and so on until nothing gives
        lows.forEach(function (low) {
          var Q = kinds.filter(function (q) { return q.low === low; }), at = null, room0 = tries + 50, stop = function () { return tries > room0; };
          [1, 1.3, 1.65, 2.1, 2.8, 4].forEach(function (f) {
            if (at) return; var cand = []; Q.forEach(function (q) { lower(k, q.low); for (var w = up5(minW); w <= Math.max(minW, 520); w += 20) { var S = shelves(k, w, q.how); if (!S) continue; var d = k ? deep : up5(Math.max(minD, S.d, f * q.U / w)), sc; if (!k) for (var up = 0; up < 16 && !S.place(d); up++) d += 5; sc = score(w, d);   // (as deep as the rules of what stands on it want)
            if (k && (S.d > d || w * d < f * q.U)) continue; if (best && sc > 1.12 * best.s) continue; cand.push({ q: q, w: w, d: d, s: sc }); } });
            cand.sort(function (a, b) { return a.s - b.s; }); for (var i = 0; i < cand.length && i < 9 && !at && !stop(); i++) at = holds(cand[i].q, cand[i].w, cand[i].d);
          });
          for (var more = !!at; more && !stop();) {
            more = false; var from = at; (k ? [[-20, 0], [-10, 0]] : [[-20, -20], [-10, -10], [0, -20], [-20, 0], [0, -10], [-10, 0], [-30, 10], [20, -20], [-20, 10], [10, -20], [-10, 5], [5, -10], [0, -5], [-5, 0]]).forEach(function (o) { if (more || score(from.W + o[0], from.D + o[1]) >= from.s) return; var r = holds(from, from.W + o[0], from.D + o[1]); if (r) { at = r; more = true; } });
            if (!more) Q.forEach(function (q) { if (more || q.how === from.how) return; [[-10, -10], [-10, 0], [0, -10], [-20, 10], [10, -20]].forEach(function (o) { if (more || score(from.W + o[0], from.D + o[1]) >= from.s) return; var r = holds(q, from.W + o[0], from.D + o[1]); if (r) { at = r; more = true; } }); });
          }
          if (at && (!best || at.s < best.s)) best = at;
        });
        return best;
      }
      // the ways to set out what stands on the deck: iron turned or not; the output valves outermost, the drivers outermost, or a row each; the rectifier with the iron or among the valves
      function ways(k) { var o = [], glass = tops.filter(function (c) { return c.box === k && !c.low && isValve(c); }).length; [false, true].forEach(function (turn) { (plinth ? ['out'] : glass > 1 ? ['out', 'in', 'two'] : ['out']).forEach(function (v) { [false, true].forEach(function (rect) { if ((plinth && turn) || (rect && !tops.some(function (c) { return c.box === k && c.rect && !c.low; }))) return; o.push({ turn: turn, v: v, rect: rect }); }); }); }); return o; }
      function shelves(k, W1, how) {
        var inner = W1 - 2 * RIM2, G0 = 8, rows = [], list = tops.filter(function (c) { return c.box === k && !c.low && (m.mono || c.ch !== 'R'); }), iron = [], glass = [];
        function unit(c) { var r = isIron(c) && how.turn && !c.body.cover ? 90 : 0, q = room(c.body, r), pad = c.type === 'winding' && c.kind === 'bplus' ? 5 : 0; return { c: c, r: r, w: q[0] + 2 * pad, d: q[1] + 2 * pad, pair: c.ch === main && !m.mono }; }
        list.forEach(function (c) { (isValve(c) || (c.rect && how.rect) ? glass : iron).push(unit(c)); });
        function wide(u, g) { return u.pair ? 2 * u.w + g : u.w; } function full(r) { return r.list.reduce(function (a, u) { return a + wide(u, r.g) + r.g; }, -r.g); }
        function into(us, g, cls) { us.forEach(function (u) { if (bad) return; var r = rows.filter(function (q) { return q.cls === cls && full(q) + g + wide(u, g) <= inner; })[0]; if (!r) { r = { cls: cls, g: g, list: [], d: 0 }; rows.push(r); if (wide(u, g) > inner) bad = true; } r.list.push(u); r.d = Math.max(r.d, u.d); }); }
        var bad = false; iron.sort(function (a, b) { return (b.c.type === 'winding' ? 1 : 0) - (a.c.type === 'winding' ? 1 : 0) || b.d - a.d || b.w - a.w; }); into(iron, G0, 'iron');
        glass.sort(function (a, b) { return (a.pair ? 1 : 0) - (b.pair ? 1 : 0) || (how.v === 'in' ? b.c.stage - a.c.stage : a.c.stage - b.c.stage); });   // from the middle outwards
        if (how.v === 'two') { var st = {}; glass.forEach(function (u) { (st[u.c.rect ? 'r' : u.c.stage] = st[u.c.rect ? 'r' : u.c.stage] || []).push(u); }); Object.keys(st).sort().reverse().forEach(function (q) { if (q === 'r' && Object.keys(st).length > 1) return; into(q === String(m.stages - 1) && st.r ? st.r.concat(st[q]) : st[q], 10, 'glass' + q); }); if (st.r && !st[m.stages - 1] && Object.keys(st).length > 1) return null; }
        else into(glass, 10, 'glass');
        if (bad) return null; var strip = k ? 0 : STRIP, need = rows.reduce(function (a, r) { return a + r.d; }, 0) + 10 * Math.max(0, rows.length - 1) + 2 * RIM2 + strip;
        return { d: need, place: place };
        function place(D1) {
          var slack = D1 - need; if (slack < -0.01) return null; var gap = 10 + (rows.length > 1 ? Math.min(plinth ? 6 : 22, slack / (rows.length - 1)) : 0), y = D1 / 2 - RIM2 - (plinth ? 0 : Math.max(0, slack - (gap - 10) * (rows.length - 1)) / 2), at = [], cover = null;
          rows.forEach(function (r) {
            var one = r.list.filter(function (u) { return !u.pair; }), two = r.list.filter(function (u) { return u.pair; }), n = one.length + 2 * two.length, free = Math.min(34, (inner - full(r)) / Math.max(1, n - 1)), g = r.g + Math.max(0, free), yy = y - r.d / 2, sw = one.reduce(function (a, u) { return a + u.w + g; }, -g), x = -sw / 2;
            // in one channel the mains transformer goes to one end and the first valve to the other
            if (m.mono || k) one = one.slice().sort(function (a, b) { return r.cls === 'iron' ? (a.c.type === 'winding' ? 1 : 0) - (b.c.type === 'winding' ? 1 : 0) : (a.c.rect ? 9 : a.c.stage) - (b.c.rect ? 9 : b.c.stage); }); else one = one.reduce(function (a, u, i) { return i % 2 ? [u].concat(a) : a.concat([u]); }, []);
            one.forEach(function (u) { at.push({ c: u.c, x: x + u.w / 2, y: yy, r: u.r, w: u.w, d: u.d }); x += u.w + g; }); x = one.length ? sw / 2 + g : g / 2; if (!one.length && !k && r === rows[rows.length - 1] && two.length && parts.some(function (c) { return c.type === 'pot' && c.wall === 'front'; })) { var wide0 = 30 + two[0].c.body.uw / 2 - two[0].w / 2; if (wide0 > x && 2 * wide0 + full(r) - r.g <= inner) { x = wide0; g = Math.min(g, r.g + Math.max(0, (inner - full(r) - 2 * wide0 + r.g) / Math.max(1, 2 * two.length - 2))); } }
            two.forEach(function (u, i) { var xx = x + u.w / 2; if (plinth && r.cls === 'glass' && !one.length && two.length === 2 && cover) { var c0 = Math.max(cover, 1.5 * ((two[0].w + two[1].w) / 2 + 5), 3 * (two[0].w / 2 + 4)); if (c0 + two[1].w / 2 <= inner / 2) xx = i ? c0 : c0 / 3; } at.push({ c: u.c, x: -xx, y: yy, r: u.r, w: u.w, d: u.d, pair: true }); x += u.w + g; if (u.c.body.cover && u.c.type === 'output-transformer') cover = xx; });
            y -= r.d + gap;
          });
          // what is behind the walls, the volume control, jacks and sockets, wants its place to itself: no valve's socket or lug there, or the rows move as far as they can
          var topY = -1e9, lowY = 1e9; at.forEach(function (q) { topY = Math.max(topY, q.y + q.d / 2); lowY = Math.min(lowY, q.y - q.d / 2); });
          var walls = parts.filter(function (c) { return c.box === k && c.wall === 'front'; }).map(function (c) { return { c: c, x: frontX(c, W1, k), way: -1 }; }).concat(backs(W1, k).reduce(function (a, q) { return a.concat([{ c: q.c, x: q.x, way: 1 }], q.pair ? [{ c: q.c, x: -q.x, way: 1 }] : []); }, []));
          function over(way) { var by = 0; walls.forEach(function (e) { if (e.way !== way) return; var c = e.c, q0 = room(c.body, 0), edge = D1 / 2 - WALL - q0[1] - 3, zl = 30 - (c.body.dia || c.body.h) / 2 - 3; at.forEach(function (q) { if ((q.c.body.shape === 'valve' ? q.c.body.uh + 6 : 12) <= zl) return; (q.pair ? [1, -1] : [1]).forEach(function (sd) { shade(q.c, sd * q.x, q.y, q.r).forEach(function (b) { if (b.x0 < e.x + q0[0] / 2 + 3 && b.x1 > e.x - q0[0] / 2 - 3) by = Math.max(by, way > 0 ? b.y1 - edge : -edge - b.y0); }); }); }); }); return by; }
          var fore = over(1); if (fore > lowY + D1 / 2 - RIM2 - strip + 0.01) return null; if (fore) { at.forEach(function (q) { q.y -= fore; }); topY -= fore; }
          var back = over(-1); if (back > D1 / 2 - RIM2 - topY + 0.01) return null; if (back) { at.forEach(function (q) { q.y += back; }); if (over(1) > 0.01) return null; }
          // the builder's rules, on the boxes the parts stand in
          function apart(a, b) { var o = 1e9; (b.pair ? [1, -1] : [1]).forEach(function (s) { o = Math.min(o, Math.max(Math.abs(a.x - s * b.x) - (a.w + b.w) / 2, Math.abs(a.y - b.y) - (a.d + b.d) / 2)); }); return o; }
          var mains = at.filter(function (q) { return q.c.type === 'winding' && q.c.kind === 'bplus'; })[0];
          for (var i = 0; i < at.length; i++) { var q = at[i], c = q.c; if (mains && (c.type === 'output-transformer' || c.type === 'interstage-transformer') && apart(q, mains) < 7.5) return null; if (mains && isValve(c) && (c.stage === 0 || (c.also || []).indexOf('stage0') >= 0) && apart(q, mains) < 35.5) return null; if (c.body.shape === 'can') for (var j = 0; j < at.length; j++) if (at[j].c.type === 'valve' && apart(q, at[j]) < 10) return null; }
          return at;
        }
      }
    }

    function planOf(k, deep) {
      var plan = null, wallW = wallNeed(k), least = snug ? [k ? 150 : 180, k ? deep : 130] : plinth ? [k ? 220 : 234, k ? deep : 204] : k ? [200, deep] : rec.type === 'preamp' ? [270, 190] : rec.type === 'headphone' ? [290, 205] : m.mono ? [280, 220] : [340, 235];
      (k ? [false] : [false, true]).forEach(function (t1) { [false, true].forEach(function (t2) { [90, 130, 170, 220].forEach(function (limit) {
        var A = k ? [] : rowsOf(t1), M = middle(limit, t2, k), wa = 0, da = 0, wm = 0, dm = 0;
        A.forEach(function (r) { var q = span(r); r.w = q.w; r.d = q.d; wa = Math.max(wa, q.w); da += q.d + 12; });
        M.forEach(function (r) { wm = Math.max(wm, r.w); dm += r.d + 12; }); dm += shy(M, k);
        var w = (k ? wm : m.mono ? wa + (wm ? wm + 16 : 0) : 2 * wa + (wm ? wm + 32 : 24)) + 2 * RIM, d = Math.max(da, dm) - 12 + 2 * RIM + (k ? 0 : STRIP); w = Math.max(w, wallW, least[0]); d = Math.max(d, least[1]);
        var score = k ? w * d : w * d * (1 + 0.9 * Math.pow(Math.log(w / d / 1.4), 2));
        if (!plan || score < plan.score) plan = { score: score, A: A, M: M, wa: wa, wm: wm, w: w, d: d };
      }); }); });
      return plan;
    }
    /* What is along the back wall, and where: the umbilical's connector at the end nearest the other box, each channel's sockets
       from its own end, the mains and what is shared in the middle. */
    function backs(W1, box) {
      var out = [], gap = dz ? Math.max(8, 2 * MOST - 8.5) : 8, all = parts.filter(function (c) { return c.box === box && c.wall === 'back'; }), link = all.filter(function (c) { return c.type === 'plug'; })[0], xb = -W1 / 2 + 12, w = function (c) { return room(c.body, 0)[0]; };
      if (link) { out.push({ c: link, x: (box ? -1 : 1) * (W1 / 2 - 12 - link.body.l / 2) }); xb += link.body.l + gap; }
      all.filter(function (c) { return c.ch === main && !m.mono; }).sort(function (a, b) { return (a.key === 'load' ? 0 : 1) - (b.key === 'load' ? 0 : 1); }).forEach(function (c) { out.push({ c: c, x: xb + w(c) / 2, pair: true }); xb += w(c) + gap; });
      var mid = all.filter(function (c) { return c !== link && (c.ch === '' || m.mono); }); xb = -mid.reduce(function (a, c) { return a + w(c) + gap; }, -gap) / 2; mid.forEach(function (c) { out.push({ c: c, x: xb + w(c) / 2 }); xb += w(c) + gap; }); return out;
    }
    // where a thing stands along the front: the volume control in the middle, the switch at the right, the jack left of the middle
    function frontX(c, W1, box) { return c.type === 'switch' ? (plinth && box ? 13 : W1 / 2 - 30) : c.type === 'phones-jack' ? (plinth ? -40 : Math.min(-52, -W1 * 0.16)) : 0; }
    // the supply's lugs keep clear of the volume control, whose shaft a hand turns: how much of the front the middle column leaves free
    function shy(rows, k) {
      var r = rows[rows.length - 1]; if (STRIP || !r || !parts.some(function (c) { return c.box === k && c.type === 'pot'; })) return 0;
      var off = r.list.reduce(function (a, c) { return Math.min(a, isIron(c) ? (r.d - room(c.body, r.turned ? 90 : 0)[1]) / 2 + (r.turned ? 24 : 9) : r.d / 2); }, 99); return Math.max(0, 48 - off - RIM);
    }
    function wallNeed(k) { var b = 0, f = 0; parts.forEach(function (c) { if (c.box !== k) return; if (c.wall === 'back') b += (room(c.body, 0)[0] + 8) * (c.type === 'plug' ? 2 : 1); if (c.wall === 'front') f += room(c.body, 0)[0] + 20; }); return Math.max(b, f) + 24; }
    // the smallest deck everything finds a place on, from the planned one up
    function lay(k, plan, W0, D0, deep) {
      var close = plinth || snug, res = null, step = close ? 10 : 15, W2 = W0, D2 = D0; function at1(w, d) { if (!close) return tryIn(k, plan, w, d); for (var n = 0; n < TRY.length; n++) { rowGap = TRY[n][1]; var r = tryIn(k, plan, w, d, false, TRY[n][0]); if (r) return r; } return null; }
      for (var go = 0; go < (close ? 40 : 24) && !res; go++) { res = at1(W0, D0); if (!res) { if (!deep && D0 < W0 / (plinth ? 1.15 : 1.35)) D0 += step; else W0 += step; } }
      // a plinth is as small as it can be: then in again, a step at a time, from the side and from the front
      for (var less = true; close && res && less;) { less = false; [[W0, D0 - 10], [W0 - 10, D0]].forEach(function (q, n) { if (less || q[0] < W2 || q[1] < D2 || (!n && deep) || q[0] < (plinth ? 1.08 : 0.95) * q[1] && !deep) return; var r = at1(q[0], q[1]); if (r) { res = r; W0 = q[0]; D0 = q[1]; less = true; } }); }
      return res || tryIn(k, plan, W0, D0, true);
    }

    // hug: packed towards the walls, for the least room (1, 2: from the side, 3, 4: from the back or the front), where the shortest wires leave none
    function tryIn(box, plan, W1, D1, force, hug) {
      var put = {}, under = [], homes = {}, boards = [], short = 0, x0 = W1 / 2, here = parts.filter(function (c) { return c.box === box; }), link = here.filter(function (c) { return c.type === 'plug'; })[0];
      function home(net, x, y) { if (net) (homes[net] = homes[net] || []).push([x, y]); }
      function set(c, x, y, r) { put[c.id] = { x: x, y: y, r: r || 0, side: c.low ? 'under' : c.body.side }; if (c.body.side === 'top' && !c.low) shade(c, x, y, r || 0).forEach(function (b) { b.lugs = c.body.shape === 'iron'; b.z0 = 0; b.z1 = c.body.shape === 'valve' ? c.body.uh + 6 : 12; under.push(b); }); else if (c.tall) { var fl = floor(c, r || 0); under.push(boxAt(x, y, fl[0], fl[1], c.id)); } ends(c, x, y, r || 0).forEach(function (t) { home(t.net, t.x, t.y); }); }
      function ends(c, x, y, r) { return places(c, c.body, c.low ? 'under' : c.body.side).filter(function (t) { return !t.cap; }).map(function (t) { var q = turn(c.flip && c.type !== 'valve' ? -t.x : t.x, t.y, r); return { net: t.net, x: x + q[0], y: y + q[1] }; }); }
      // the right channel is the left one in a mirror
      var twin = {}; here.forEach(function (c) { if (c.ch === 'R') { c.flip = true; twin[c.at] = c; } });
      function both(c, x, y, r) { set(c, x, y, r); var t = c.ch === 'L' && twin[c.at]; if (t) set(t, -x, y, (360 - r) % 360); }

      // the two columns of valves and iron, and the supply's
      var cx = m.mono ? (plan.wm ? -(plan.wm + 16) / 2 : 0) : -(plan.wm ? plan.wm / 2 + 16 + plan.wa / 2 : 12 + plan.wa / 2), mx = m.mono && plan.wm && !box ? (plan.wa + 16) / 2 : 0, spare = W1 - 2 * RIM - (m.mono ? plan.wa + (plan.wm ? plan.wm + 16 : 0) : 2 * plan.wa + (plan.wm ? plan.wm + 32 : 24));
      if (!m.mono) cx -= spare / 4;
      if (plan.at) plan.at.forEach(function (q) { (q.pair ? both : set)(q.c, snap(q.x, 0.5), snap(q.y, 0.5), q.r); });
      else { column(plan.A, cx, both, false); column(plan.M, mx, set, true); }
      function column(rows, x, place, mid) {
        var total = rows.reduce(function (a, r) { return a + r.d; }, 0) + (mid ? shy(rows, box) : 0), strip = box ? 0 : STRIP, gap = rows.length > 1 ? Math.min(plinth || snug ? rowGap : 30, (D1 - strip - 2 * RIM - total) / (rows.length - 1)) : 0, slack = D1 - strip - 2 * RIM - total - gap * Math.max(0, rows.length - 1), y = D1 / 2 - RIM - (plinth ? Math.min(6, slack) : slack) * (plinth ? 1 : rows.length && rows[0].valve ? 0.5 : mid && plan.A.length && plan.A[0].valve ? 0.3 : 0.12);
        rows.forEach(function (r) {
          var xx = x - r.w / 2, yy = y - r.d / 2;
          r.list.forEach(function (c) {
            var ir = isIron(c) && r.turned ? 90 : 0, q = floor(c, ir);
            if (plinth && r.valve && !mid && !m.mono && !plan.wm) { var N = r.list.length, n0 = r.list.indexOf(c), even = N > 1 && Math.abs(x) * 2 / (2 * N - 1) >= (room(r.list[0].body, 0)[0] + room(r.list[1].body, 0)[0]) / 2 + 5; if (even) { place(c, snap(x * (1 - 2 * n0 / (2 * N - 1)), 0.5), snap(yy, 0.5), 0); xx += q[0] + 10; return; } }
            if (r.pair) both(c, -(q[0] / 2 + 5), yy, ir); else place(c, snap(xx + q[0] / 2, 0.5), snap(yy, 0.5), ir);
            xx += q[0] + 10;
          });
          y -= r.d + gap;
        });
      }
      // the walls: what goes out and comes in at the back, the hands at the front
      backs(W1, box).forEach(function (q) { onWall(q.c, q.x, 1, q.pair ? both : set); });
      var ff = here.filter(function (c) { return c.wall === 'front'; }); ff.forEach(function (c) { onWall(c, frontX(c, W1, box), -1, set); });
      // the volume control in the front well, and the meters' bodies beside it
      here.forEach(function (c) { if (c.wall !== 'deck') return; var y = -D1 / 2 + WELL; set(c, 0, y, 0); under.push(boxAt(0, y + 3, c.body.l + 6, c.body.w + 14, c.id)); });
      if (STRIP && !box) here.forEach(function (c) { if (c.body.sunk && put[c.id]) under.push(boxAt(put[c.id].x, -D1 / 2 + WELL, 38, 38, 'meter')); });
      function onWall(c, x, dir, place) { var q = room(c.body, 0); place(c, x, dir * (D1 / 2 - WALL - q[1] / 2), 0); var by = c.type === 'pot' ? 16 : 0; under.push(boxAt(x, dir * (D1 / 2 - q[1] / 2 - by / 2), q[0] + by, q[1] + 4 + by, c.id)); if (place === both) under.push(boxAt(-x, dir * (D1 / 2 - q[1] / 2), q[0], q[1] + 4, c.at + ':R')); }

      // close together: no socket or lug of what stands on the deck behind a jack or a control, least of all by the one a hand turns
      if (dz) { var tops1 = under.filter(function (b) { return b.z1 != null; }); if (here.some(function (c) { var p = put[c.id], q; if (!c.wall || !p) return false; q = room(c.body, 0); var b = boxAt(p.x, p.y, q[0] + 4, q[1] + 4), z = c.wall === 'deck' ? 0 : 30 - (c.body.dia || c.body.h) / 2 - 3; return tops1.some(function (t) { return t.z1 > z && hits(t, b, 0); }); })) return null; }
      // small parts: a board for each stage, and one for the supply; a single part stands on its own turrets
      var groups = {}, loose = [];
      here.forEach(function (c) { if (put[c.id] || (c.ch === 'R')) return; var sh = c.body.shape; if (sh === 'axial' || sh === 'trim' || (sh === 'block' && c.body.side === 'under')) { var g = c.ch + '/' + boardOf(c, rec); (groups[g] = groups[g] || []).push(c); } else loose.push(c); });
      Object.keys(groups).sort().forEach(function (g) { if (groups[g].length < 2) { loose.push(groups[g][0]); return; } var P = pack(groups[g], dz ? Math.max(0, Math.min(6, MOST - 5)) : 0); var nm = 'board' + (m.split && !box && g.split('/')[1] === 'S' ? 'C' : g.split('/')[1]); boards.push({ id: nm, at: nm, ch: g.split('/')[0], list: groups[g], w: P.w, d: P.d, pos: P.at }); });
      var todo = boards.map(function (b) { return { b: b, ch: b.ch, w: b.w, d: b.d }; }).concat(loose.map(function (c) { var q = room(c.body, 0), lugs = c.low ? (c.body.shape === 'iron' ? 13 : 9) : 0; return { c: c, ch: c.ch, w: q[0], d: q[1] + lugs }; }));   // (inside, a transformer's lugs stand out beside it)
      todo.sort(function (a, b) { return (a.ch === '' && !m.mono ? 1 : 0) - (b.ch === '' && !m.mono ? 1 : 0) || b.w * b.d - a.w * a.d; });
      if (hug > 4) todo.sort(function (a, b) { return Math.max(b.w, b.d) - Math.max(a.w, a.d); });
      for (var i = 0; i < todo.length; i++) { if (!fit(todo[i])) { if (!force) return null; short++; } }
      if (dz && !force && !apartEnough()) return null;
      if (snug && !force) { var mw = here.filter(function (c) { return c.type === 'winding' && c.kind === 'bplus'; })[0], v0 = here.filter(function (c) { return c.type === 'valve' && !c.rect && c.stage === 0; }); if (mw && v0.some(function (c) { var a = put[c.id], b = put[mw.id], p = room(c.body, a.r), q = room(mw.body, b.r); return Math.max(Math.abs(a.x - b.x) - (p[0] + q[0]) / 2, Math.abs(a.y - b.y) - (p[1] + q[1]) / 2) < 40.6; })) return null; }   // the first valve away from the mains transformer
      return { put: put, boards: boards, w: W1, d: D1, under: under, short: short };

      /* Bare ends of different parts, one of them at a rail's or a plate's volts, a millimetre apart for every 100 V this build has at
         most, twice that where a hand comes: what tight() asks once the volts are known. Those on one board are apart by its turrets. */
      function apartEnough() {
        var E = [], a, b, i, j; here.forEach(function (c) {
          var p = put[c.id]; if (!p) return; var B = c.body, side = B.side === 'top' && p.side === 'top' ? 'top' : 'under', on = boards.filter(function (q) { return p.on && q.at === p.on; })[0], base = on ? on.base || STAND : c.wall || side === 'top' ? 0 : c.rise != null ? c.rise : B.shape === 'pcb' ? 8 : 0;
          places(c, B, side).forEach(function (t) { if (t.cap || !t.net) return; var q = turn(c.flip && c.type !== 'valve' ? -t.x : t.x, t.y, p.r), ro = roleOf(t.net); E.push({ id: c.id, on: p.on && p.on + c.ch, net: t.net, x: p.x + q[0], y: p.y + q[1], z: t.z + base, hot: ro === 'hv' || ro === 'hvac' || ro === 'plate', hand: touched(c) }); });
        });
        for (i = 0; i < E.length; i++) for (j = i + 1; j < E.length; j++) { a = E[i]; b = E[j]; if (a.id === b.id || a.net === b.net || (!a.hot && !b.hot) || (a.on && a.on === b.on)) continue; var need = a.hand || b.hand ? 2 * MOST : MOST; if (Math.abs(a.x - b.x) > need + BARE || Math.abs(a.y - b.y) > need + BARE) continue; if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - BARE < need) return false; }
        return true;
      }
      function termsOf(q) { // its terminals in its own axes, turned later
        if (q.c) return places(q.c, q.c.body, 'under').map(function (t) { return [t.net, t.x, t.y]; });
        var l = []; q.b.list.forEach(function (c) { var o = q.b.pos[c.id]; places(c, c.body, 'under').forEach(function (t) { l.push([t.net, o[0] + t.x, o[1] + t.y]); }); }); return l;
      }
      function fit(q) {
        var T = termsOf(q).filter(function (t) { return t[0] && homes[t[0]]; }), best = null, open = {}, GAP = dz ? 3 + Math.max(0, 0.8 * (MOST - 5)) : 3, common = q.ch === '' && !m.mono, r, x, y, iron1 = q.c && q.c.body.shape === 'iron';
        // E34: what every stage makes bigger: an input transformer keeps 30 mm from the mains transformer, on the other side of the deck too
        var hum = null; if (q.c && q.c.type === 'input-transformer') here.forEach(function (c) { if (c.type !== 'winding' || c.kind !== 'bplus' || !put[c.id]) return; var f = room(c.body, put[c.id].r); hum = boxAt(put[c.id].x, put[c.id].y, f[0] + 62 - 2 * GAP, f[1] + 62 - 2 * GAP); });
        // how tall it is on its feet, and how high those may be: the box is 69 mm deep inside
        var tallQ = q.b ? q.b.list.reduce(function (a, c) { return Math.max(a, c.body.h); }, 8) + 2 : q.c.body.h + 1, feet = q.b ? STAND : q.c.body.shape === 'pcb' ? 8 : 0, rises = !dz ? [feet] : (q.b ? [STAND, 28, 40, 48] : iron1 ? [0, 14] : q.c.body.shape === 'pcb' ? [8, 17] : [0]).filter(function (z, i) { return !i || z + tallQ <= 66; });
        for (r = 0; r < 360; r += 90) {
          var w = r % 180 ? q.d : q.w, d = r % 180 ? q.w : q.d, TT = T.map(function (t) { var z = turn(t[1], t[2], r); return [homes[t[0]], z[0], z[1], PULL[roleOf(t[0])] || 1]; });
          var xa = -W1 / 2 + 5 + w / 2, xz = common || m.mono ? W1 / 2 - 5 - w / 2 : -3 - w / 2, ya = -D1 / 2 + 5 + d / 2, yz = D1 / 2 - 5 - d / 2;
          // a transformer inside may stand on spacers over the lugs of one on the deck, as in our first amplifier; and packed close,
          // a turret board on taller posts over sockets, lugs and low parts
          var over = !dz && q.c && q.c.low && q.c.body.shape === 'iron' && q.c.body.h <= 48;
          if (r > 90 && !open[r - 180]) continue;   // the same shape found no room at all
          for (var lv = 0; lv < rises.length; lv++) {
            // what is in the way at this height, then in this column: down it the packer goes from gap to gap
            var z0 = rises[lv], z1 = z0 + tallQ, inWay = under.filter(function (U) { return !((over && U.lugs) || (dz && U.z1 != null && (z0 - (q.b ? 3 : 0) >= U.z1 + 1.5 || U.z0 >= z1 + 1.5))); }).concat(hum || []), posts = dz && z0 > 13 ? under.filter(function (U) { return !(U.z0 >= z0); }) : null, k;
            for (x = xa; x <= xz + 0.01; x += 5) {
              var col = inWay.filter(function (U) { return (x - w / 2 < U.x1 + GAP && U.x0 < x + w / 2 + GAP) || (q.ch === 'L' && -x - w / 2 < U.x1 + GAP && U.x0 < -x + w / 2 + GAP); });
              for (y = ya; y <= yz + 0.01; y += 5) {
                var stop = false; for (k = 0; k < col.length; k++) if (y - d / 2 < col[k].y1 + GAP && col[k].y0 < y + d / 2 + GAP) { var past = Math.ceil((col[k].y1 + GAP + d / 2 - ya) / 5 - 1e-9) * 5 + ya; if (past > y + 5) y = past - 5; stop = true; break; } if (stop) continue;
                var cost = (common ? Math.abs(x) * 0.05 : 0) + (dz ? lv * 60 : 0);
                for (k = 0; k < TT.length; k++) { var H = TT[k][0], n = 1e9; for (var j = 0; j < H.length; j++) n = Math.min(n, Math.abs(H[j][0] - x - TT[k][1]) + Math.abs(H[j][1] - y - TT[k][2])); cost += n * TT[k][3]; if (!hug && best && cost >= best.cost) break; }
                if (hug) { var sx = x - w / 2 + W1 / 2, sy = hug % 2 ? D1 / 2 - y - d / 2 : y - d / 2 + D1 / 2; cost = (cost - lv * 60) * 0.004 + lv * 45 + ((hug - 1) % 4 < 2 ? sx * 1 + sy * 0.25 + w * 0.5 : sy * 1 + sx * 0.25 + d * 0.5); }
                if (best && cost >= best.cost) { open[r] = true; continue; }
                // what stands on taller posts has them come down at its corners
                if (posts) { for (var cn = 0; cn < 4 && !stop; cn++) { var px = x + (cn % 2 ? 1 : -1) * (w / 2 - 4), py = y + (cn > 1 ? 1 : -1) * (d / 2 - 4), P1 = boxAt(px, py, 7, 7), P2 = q.ch === 'L' ? boxAt(-px, py, 7, 7) : null; for (k = 0; k < posts.length && !stop; k++) stop = hits(P1, posts[k], 1) || !!(P2 && hits(P2, posts[k], 1)); } if (stop) continue; }
                open[r] = true; best = { cost: cost, x: x, y: y, r: r, w: w, d: d, z: z0 };
              }
            }
          }
        }
        if (!best) { if (!force) return false; best = { x: q.ch === '' ? 0 : -W1 / 4, y: 0, r: 0, w: q.w, d: q.d }; }
        if (dz) { if (q.c) { q.c.rise = best.z; if (q.c.ch === 'L' && twin[q.c.at]) twin[q.c.at].rise = best.z; } else q.b.base = best.z; }
        if (q.c) both(q.c, snap(best.x, 0.5), snap(best.y, 0.5), best.r);
        else { q.b.x = snap(best.x, 0.5); q.b.y = snap(best.y, 0.5); q.b.r = best.r; seat(q.b); }
        [boxAt(best.x, best.y, best.w, best.d, q.c ? q.c.id : q.b.id)].concat(q.ch === 'L' ? [boxAt(-best.x, best.y, best.w, best.d, (q.c ? q.c.at : q.b.at) + ':R')] : []).forEach(function (b) { if (dz) { b.z0 = best.z - (q.b ? 3 : 0); b.z1 = best.z + tallQ; if (best.z > 13) [[b.x0, b.y0], [b.x1 - 8, b.y0], [b.x0, b.y1 - 8], [b.x1 - 8, b.y1 - 8]].forEach(function (p) { under.push({ x0: p[0], x1: p[0] + 8, y0: p[1], y1: p[1] + 8, z0: 0, z1: best.z, id: b.id }); }); } under.push(b); });
        return true;
      }
      function seat(b) { b.list.forEach(function (c) { var o = turn(b.pos[c.id][0], b.pos[c.id][1], b.r); both(c, b.x + o[0], b.y + o[1], b.r); put[c.id].on = b.at; if (twin[c.at] && c.ch === 'L') put[twin[c.at].id].on = b.at; }); }
    }

    /* The places as they stand: what the player moved goes where it was put. A turret board moves with everything on it;
       a part taken off it stands on turrets of its own. With the mirror on, the right channel follows the left. */
    function cxOf(p) { return (p.wa + 16) / 2 - p.wm / 2 - 8; }
    function finish(RR) {
      var bs = [], look = Object.assign({}, lookOf(rec), G.look || {}), wall = look.wide && look.frame !== 'plinth' ? 46 : 18;
      m.boxes = RR.map(function (R, k) { return { x: k ? up5(RR[0].w / 2 + 2 * wall + APART + R.w / 2) : 0, y: 0, w: R.w, d: R.d }; });
      // a place counts in the box it was given in; one from before the boxes were parted, or after, only for what belongs to the amplifier
      function moved(id, ch, box, home) { var v = left(id, ch), own = !mirror && ch && at[id + ':' + ch]; if (!v || (m.split ? (v[4] == null ? box !== 0 || home : v[4] !== box) : v[4] != null && (v[4] || home))) return null; return ch === 'R' && !own ? { x: -v[0], y: v[1], r: (360 - (v[2] || 0)) % 360, side: v[3] } : { x: v[0], y: v[1], r: v[2] || 0, side: v[3] }; }
      RR.forEach(function (R, k) { R.boards.forEach(function (b) {
        (b.ch === 'L' ? ['L', 'R'] : ['']).forEach(function (ch) {
          var o = { id: b.at + (ch ? ':' + ch : ''), at: b.at, ch: ch, w: b.w, d: b.d, side: 'under', x: ch === 'R' ? -b.x : b.x, y: b.y, r: ch === 'R' ? (360 - b.r) % 360 : b.r, members: [], box: k }, v = moved(b.at, ch, k);
          if (v) { o.x = v.x; o.y = v.y; o.r = v.r; o.side = v.side || o.side; o.moved = true; } o.base = o.side === 'under' && b.base || STAND; (m.boards_ = m.boards_ || {})[o.id] = o.base;
          bs.push(o);
          b.list.forEach(function (c) { var id = c.at + (ch ? ':' + ch : ''), q = parts.filter(function (z) { return z.id === id; })[0]; if (!q) return; var l = b.pos[c.id], z = turn(ch === 'R' ? -l[0] : l[0], l[1], o.r); R.put[id].x = o.x + z[0]; R.put[id].y = o.y + z[1]; R.put[id].r = o.r; R.put[id].side = o.side; R.put[id].on = o.id; });
          o.x += m.boxes[k].x;
        });
      }); });
      parts.forEach(function (c) {
        var R = RR[c.box], bx = m.boxes[c.box].x, p = R.put[c.id] || { x: 0, y: 0, r: 0, side: c.body.side }, v = moved(c.at, c.ch, c.box, c.home);
        if (v) { p.x = v.x; p.y = v.y; p.r = v.r; if (v.side && !c.body.only) p.side = v.side; p.on = null; p.moved = true; }
        c.x = p.x + bx; c.y = p.y; c.r = p.r; c.side = c.wall ? 'under' : p.side; c.on = p.on || null; c.moved = !!p.moved;
        c.base = c.on ? (m.boards_ && m.boards_[c.on]) || STAND : dz && c.rise != null && !p.moved ? c.rise : c.body.shape === 'pcb' ? 8 : inside && c.body.shape === 'valve' ? RAISED : c.low && c.side === 'under' && c.body.shape === 'iron' && c.body.h <= 48 && plinth ? 13 : 0; if (inside) c.side = 'under';
        // its terminals where they really are; a part on the deck has them below it
        var below = c.side === 'under' || (c.body.side === 'top' && c.side === 'top');
        c.local = places(c, c.body, c.body.side === 'top' ? c.side : 'under'); if (c.flip && c.type !== 'valve') c.local.forEach(function (t) { t.x = -t.x; });
        c.ends = c.local.map(function (t) {
          var q = turn(t.x, t.y, c.r), e = { id: c.id + '.' + t.t, t: t.t, net: t.net, x: c.x + q[0], y: c.y + q[1], z: inside && c.body.shape === 'valve' && !t.cap ? Math.max(4, c.base - t.z) : t.z + (t.cap ? 0 : c.base), up: !t.cap && !below, box: c.box };
          if (t.cap) { var out = c.x > bx ? 1 : -1; if (+t.t.slice(3)) out = -out; e.tip = [e.x, e.y, c.body.h + 5 + c.base]; e.x = clamp(c.x + out * (Math.max(c.body.dia, c.body.socket.body + 6) / 2 + 9), bx + 9 - R.w / 2, bx + R.w / 2 - 9); e.y = c.y; e.z = inside ? 4 : 1; } return e;
        });
        if (c.on) bs.forEach(function (b) { if (b.id === c.on) b.members.push(c.id); });
      });
      // a plinth with a deep front has a meter in it before each output valve, 46 mm apart at least
      var last = (rec.stages || []).length - 1, M = look.frame === 'plinth' && look.wide && !inside ? parts.filter(function (c) { return c.type === 'valve' && !c.rect && !c.box && c.side === 'top' && onStage(c, last); }).map(function (c) { return { id: c.id, x: c.x, mA: rec.stages[last].ia_mA || 30 }; }).sort(function (a, b) { return a.x - b.x; }) : [], most = RR[0].w / 2 - 33, mid, sp;
      if (M.length > Math.floor(2 * most / 46) + 1) M = [M[0], M[M.length - 1]]; for (var mi = 1; mi < M.length; mi++) if (M[mi].x - M[mi - 1].x < 46) { mid = (M[0].x + M[M.length - 1].x) / 2; sp = Math.max(46, (M[M.length - 1].x - M[0].x) / (M.length - 1)); M.forEach(function (e, i) { e.x = mid + (i - (M.length - 1) / 2) * sp; }); break; }
      M.forEach(function (e) { e.x = clamp(e.x, -most, most); }); if (M.length) { m.meters = M; m.well = { x0: Math.min(M[0].x - 35, -34), x1: Math.max(M[M.length - 1].x + 35, 34), y0: -RR[0].d / 2, y1: -RR[0].d / 2 + 56, y: -RR[0].d / 2 + WELL }; }
      m.lane = inside && plan0.wm ? (m.mono ? cxOf(plan0) : -(plan0.wm / 2 + 8)) : 0;   // where a case has room for the ground bar: between the columns
      m.chassis = { w: RR[0].w, d: RR[0].d, h: 72, edge: EDGE }; m.boards = bs; m.short = RR.reduce(function (a, R) { return a + R.short; }, 0); m.least = dz ? { w: m.min_[0], d: m.min_[1], w2: m.min_[2] } : { w: up5(plan0.w), d: up5(plan1 ? plan1.d : plan0.d), w2: plan1 ? up5(plan1.w) : 0 }; delete m.boards_; delete m.min_; m.look = look; m.mirror = mirror; m.arranged = Object.keys(at).length;
      if (inside) m.wall = clamp(up5(parts.reduce(function (a, c) { return c.tall && c.body.shape !== 'valve' ? Math.max(a, c.body.h) : a; }, 60) + 12), 80, 140);
      // a supply that could stand in a box of its own: the player is offered it
      m.parts.forEach(function (c) { if (c.type === 'inlet') m.canSplit = true; });
      return m;
    }
  }

  /* What a build's chassis is made of until the player says otherwise: walnut round a graphite deck; the library's designs
     wear their designer's own pair, so that a shelf of them can be told apart. The choice is ours, not theirs. */
  var LOOKS = { bartola: ['cherry', 'graphite'], dhtrob: ['aluminium', 'black'], jelabs: ['oak', 'graphite'], mayer: ['ebony', 'copper'], millett: ['aluminium', 'steel'], ciuffoli: ['walnut', 'copper'], tubelab: ['walnut', 'black'], kennedy: ['oak', 'steel'], one: ['cherry', 'steel'], plinth: ['plinth', 'stone', true] };
  function lookOf(rec) { var k = LOOKS[String(rec.id || '').split('-')[0]]; return k ? Object.assign({ frame: k[0], deck: k[1] }, k[2] ? { wide: true } : {}) : { frame: 'walnut', deck: 'graphite' }; }
  // a build's fingerprint: everything a picture of it shows
  function print(m) { var t = JSON.stringify([m.chassis, m.look, m.parts.map(function (c) { return [c.id, c.x, c.y, c.r, c.side, c.body, c.b && c.b.v, c.b && c.b.part]; }), m.wires && m.wires.map(function (w) { return [w.net, w.pts]; })]), h = 2166136261; for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }

  // two parts on the same side that stand in each other's place, or over the edge: [[id, id]], for a warning
  function clashes(m) {
    var out = [], L = m.parts.filter(function (c) { return !c.wall; }).map(function (c) { var q = room(c.body, c.r); return { c: c, b: boxAt(c.x, c.y, q[0], q[1], c.id) }; });
    for (var i = 0; i < L.length; i++) {
      var a = L[i], X = m.boxes[a.c.box]; if (a.b.x0 < X.x - X.w / 2 - 0.6 || a.b.x1 > X.x + X.w / 2 + 0.6 || a.b.y0 < -X.d / 2 - 0.6 || a.b.y1 > X.d / 2 + 0.6) out.push([a.c.id, null]);
      for (var j = i + 1; j < L.length; j++) {
        var z = L[j]; if (a.c.side === z.c.side) { if (hits(a.b, z.b, -0.6) && !(a.c.side === 'under' && (a.c.base >= (z.c.base || 0) + z.c.body.h || z.c.base >= (a.c.base || 0) + a.c.body.h))) out.push([a.c.id, z.c.id]); continue; }
        // through the deck: a socket or a row of lugs under a part on the other side
        var t = a.c.side === 'top' ? a : z, u = t === a ? z : a; if (t.c.body.side === 'top' && !(u.c.base >= (t.c.body.shape === 'valve' ? t.c.body.uh + 6 : 12)) && shade(t.c, t.c.x, t.c.y, t.c.r).some(function (s) { return hits(s, u.b, -0.6); })) out.push([t.c.id, u.c.id]);
      }
    }
    return out;
  }

  /* The room round a part: from its edges straight across to the nearest thing on its side of the deck, at most one each
     way and three in all, nearest first. Underneath, the sockets and lugs of what stands on the deck count too.
     [{ mm, at: [x0, y0, x1, y1], to }] */
  function gaps(m, id, far) {
    var c = m.parts.filter(function (z) { return z.id === id; })[0], best = {}; if (!c) return []; function boxOf(z) { var q = room(z.body, z.r); return boxAt(z.x, z.y, q[0], q[1], z.id); } var b = boxOf(c);
    function put(way, mm, at, to) { if (mm < (far || 80) && (!best[way] || mm < best[way].mm)) best[way] = { mm: Math.max(0, mm), at: at, to: to }; }
    function see(o) {
      var ox = Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0), oy = Math.min(b.y1, o.y1) - Math.max(b.y0, o.y0), x = (Math.max(b.x0, o.x0) + Math.min(b.x1, o.x1)) / 2, y = (Math.max(b.y0, o.y0) + Math.min(b.y1, o.y1)) / 2;
      if (ox > 1 && oy <= 0) { if (o.y0 >= b.y1) put('back', o.y0 - b.y1, [x, b.y1, x, o.y0], o.id); else put('front', b.y0 - o.y1, [x, o.y1, x, b.y0], o.id); }
      else if (oy > 1 && ox <= 0) { if (o.x0 >= b.x1) put('right', o.x0 - b.x1, [b.x1, y, o.x0, y], o.id); else put('left', b.x0 - o.x1, [o.x1, y, b.x0, y], o.id); }
    }
    m.parts.forEach(function (z) { if (z === c || z.box !== c.box || (z.wall && c.side !== 'under')) return; if (z.side === c.side) see(boxOf(z)); else if (c.side === 'under') shade(z, z.x, z.y, z.r).forEach(see); });
    return Object.keys(best).map(function (k) { return best[k]; }).sort(function (p, q) { return p.mm - q.mm; }).slice(0, 3);
  }

  // ------------------------------------------------------------------ 4. the wires
  /* Each net's terminals are joined by the shortest tree; ground is gathered on a bar down the middle, as builders do. A
     run goes in straight lines and right angles, in lanes 2.5 mm apart: of all the ways with one or two bends it takes
     the shortest that crosses the fewest parts and does not lie on another wire. The two ends of a heater or a winding go
     together, twisted. Wires lie against the deck, and climb over a board where they must. */
  var LANE = 2.5, LOW = 3.2, LOOM = 0.45;
  function mate(net, has) {
    var m; if ((m = /^fa(\d.*)$/.exec(net)) && has['fb' + m[1]]) return 'fb' + m[1];
    if ((m = /^raw(\d+)a(.*)$/.exec(net))) return 'raw' + m[1] + 'b' + m[2];
    return { h1: 'h2', hr1: 'hr2', w1: 'w2', wb1: 'wb2' }[net] || null;
  }
  function route(m) {
    m.wires = []; m.bars = []; m.boxes.forEach(function (b, k) { routeBox(m, b, k); }); m.bar = m.bars[0];
    if (m.split) { var P = m.parts.filter(function (c) { return c.type === 'plug'; }); P[0].ends.forEach(function (e, i) { m.wires.push({ net: e.net, net2: null, role: roleOf(e.net), pair: false, cable: true, from: e.id, to: P[1].ends[i].id, ends: [e, P[1].ends[i]], pts: [] }); }); }
    return m;
  }
  function routeBox(m, box, bk) {
    var W1 = box.w, D1 = box.d, X0 = box.x, BAR = bk ? 'bar1' : 'bar', nx = Math.ceil(W1 / LANE) + 1, ny = Math.ceil(D1 / LANE) + 1, cost = new Uint8Array(nx * ny), high = new Float32Array(nx * ny), H = new Uint8Array(nx * ny), Vv = new Uint8Array(nx * ny), wires = [];
    high.fill(LOW);
    function ix(x) { return clamp(Math.round((x - X0 + W1 / 2) / LANE), 0, nx - 1); } function iy(y) { return clamp(Math.round((y + D1 / 2) / LANE), 0, ny - 1); }
    function px(i) { return i * LANE - W1 / 2 + X0; } function py(j) { return j * LANE - D1 / 2; }
    function area(b, c, z) { for (var j = iy(b.y0); j <= iy(b.y1); j++) for (var i = ix(b.x0); i <= ix(b.x1); i++) { var k = j * nx + i; cost[k] = Math.max(cost[k], c); if (z) high[k] = Math.max(high[k], z); } }
    // what is in the way underneath: a board is climbed onto, a tall part goes round
    m.boards.forEach(function (b) { if (b.side !== 'under' || b.box !== bk) return; var q = b.r % 180 ? [b.d, b.w] : [b.w, b.d]; if (b.base > 20) area(boxAt(b.x, b.y, q[0], q[1]), 6, 0); else area(boxAt(b.x, b.y, q[0], q[1]), 3, STAND + 3); });
    var here = m.parts.filter(function (c) { return c.box === bk; });
    here.forEach(function (c) {
      var q = room(c.body, c.r), b = boxAt(c.x, c.y, q[0], q[1]);
      if (c.side === 'under') area(b, c.on ? (c.base > 20 ? 6 : 7) : c.wall ? 4 : c.body.shape === 'valve' ? 3 : 9, c.on && c.base <= 20 ? STAND + 3 : 0);
      else shade(c, c.x, c.y, c.r).forEach(function (z) { area(z, c.type === 'valve' ? 5 : 2, c.body.sunk ? c.body.sunk + 5 : 0); });
    });
    var nets = {}; here.forEach(function (c) { c.ends.forEach(function (t) { if (t.net) (nets[t.net] = nets[t.net] || []).push(t); }); });

    // the bar: from behind the front wall to the last thing that needs it
    var bar = null, gs = nets['0'] || [];
    if (gs.length > 3) { var ys = gs.map(function (t) { return t.y; }), xb = X0 + (bk ? (m.inside ? box.w / 2 - 12 : 0) : m.lane), y0 = Math.max(-D1 / 2 + 34, Math.min.apply(null, ys)), y1 = Math.min(D1 / 2 - 30, Math.max.apply(null, ys)); if (y1 - y0 < 60) { y0 = Math.max(-D1 / 2 + 20, (y0 + y1) / 2 - 30); y1 = Math.min(D1 / 2 - 20, y0 + 60); } bar = { x: xb, y0: y0, y1: y1, z: 24 }; }
    m.bars[bk] = bar;

    function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
    // the shortest tree over a list of ends; from: where it grows
    function tree(list, first) {
      var inn = first ? [] : [list[0]], left = first ? list.slice() : list.slice(1), out = [];
      while (left.length) {
        var best = null;
        left.forEach(function (t, i) { if (first) { var g = first(t), d = dist(g, t); if (!best || d < best.d) best = { d: d, i: i, a: g, b: t }; } inn.forEach(function (q) { var d = dist(q, t); if (!best || d < best.d) best = { d: d, i: i, a: q, b: t }; }); });
        inn.push(left.splice(best.i, 1)[0]); out.push([best.a, best.b]);
      }
      return out;
    }
    var jobs = [], used = {};
    Object.keys(nets).forEach(function (n) {
      if (used[n]) return; var list = nets[n], z = mate(n, nets);
      if (z && nets[z]) {
        // a twisted pair: from part to part, both ends at once; what has only one of the two is wired by itself
        var A = {}, B = {}, both = []; nets[n].forEach(function (t) { var id = t.id.slice(0, t.id.lastIndexOf('.')); (A[id] = A[id] || []).push(t); }); nets[z].forEach(function (t) { var id = t.id.slice(0, t.id.lastIndexOf('.')); (B[id] = B[id] || []).push(t); });
        Object.keys(A).forEach(function (id) { if (B[id]) both.push({ x: (A[id][0].x + B[id][0].x) / 2, y: (A[id][0].y + B[id][0].y) / 2, a: A[id][0], b: B[id][0] }); });
        if (both.length > 1) {
          used[n] = used[z] = 1; tree(both).forEach(function (e) { jobs.push({ net: n, net2: z, role: roleOf(n), a: e[0], b: e[1], pair: true, len: dist(e[0], e[1]) }); });
          [[n, A, 'a'], [z, B, 'b']].forEach(function (q) { Object.keys(q[1]).forEach(function (id) { var own = q[1][id]; if (A[id] && B[id]) { for (var k = 1; k < own.length; k++) jobs.push({ net: q[0], role: roleOf(q[0]), a: own[0], b: own[k], len: dist(own[0], own[k]) }); return; } own.forEach(function (t) { var near = null; both.forEach(function (w) { var d = dist(w[q[2]], t); if (!near || d < near.d) near = { d: d, t: w[q[2]] }; }); jobs.push({ net: q[0], role: roleOf(q[0]), a: near.t, b: t, len: near.d }); }); }); });
          return;
        }
      }
      used[n] = 1; if (list.length < 2 && n !== '0') return;
      var first = n === '0' && bar ? function (t) { return { bar: true, x: bar.x, y: clamp(t.y, bar.y0, bar.y1), z: bar.z }; } : null;
      tree(list, first).forEach(function (e) { jobs.push({ net: n, role: roleOf(n), a: e[0], b: e[1], len: dist(e[0], e[1]) }); });
    });
    var ORDER = { heat: 0, hvac: 1, mains: 1, hv: 2, gnd: 3, plate: 4, cath: 5, screen: 5, bias: 5, out: 5, grid: 6, sig: 6 };
    jobs.sort(function (a, b) { return ORDER[a.role] - ORDER[b.role] || a.len - b.len; });

    /* A wire likes to run beside one that is there already, as wires do in a loom: a cell next to a parallel wire costs less
       than one alone. A grid's lead and the signal's do not: they keep to themselves, and away from what runs. */
    var shy = false;
    function run(i0, j0, i1, j1) {
      // every way with one bend or two: along then across, across then along, and with the middle leg moved
      var best = null, li = Math.min(i0, i1), hi = Math.max(i0, i1), lj = Math.min(j0, j1), hj = Math.max(j0, j1), k, pad = 14;
      function hor(j, a, b) { var c = 0, x = Math.min(a, b), y = Math.max(a, b), q = j * nx; for (; x <= y; x++) c += 1 + cost[q + x] + H[q + x] * 14 + Vv[q + x] * 0.6 + (H[q + x - nx] || H[q + x + nx] ? (shy ? 0.5 : -LOOM) : 0); return c; }
      function ver(i, a, b) { var c = 0, x = Math.min(a, b), y = Math.max(a, b), q = x * nx + i; for (; x <= y; x++, q += nx) c += 1 + cost[q] + Vv[q] * 14 + H[q] * 0.6 + (Vv[q - 1] || Vv[q + 1] ? (shy ? 0.5 : -LOOM) : 0); return c; }
      function take(c, p) { if (!best || c < best.c - 1e-9) best = { c: c, p: p }; }
      for (k = Math.max(1, li - pad); k <= Math.min(nx - 2, hi + pad); k++) { if (best && (Math.abs(k - i0) + Math.abs(k - i1) + hj - lj) * (1 - LOOM) > best.c) continue; take(hor(j0, i0, k) + ver(k, j0, j1) + hor(j1, k, i1) + (k === i0 || k === i1 ? 3 : 8), [[i0, j0], [k, j0], [k, j1], [i1, j1]]); }
      for (k = Math.max(1, lj - pad); k <= Math.min(ny - 2, hj + pad); k++) { if (best && (Math.abs(k - j0) + Math.abs(k - j1) + hi - li) * (1 - LOOM) > best.c) continue; take(ver(i0, j0, k) + hor(k, i0, i1) + ver(i1, k, j1) + (k === j0 || k === j1 ? 3 : 8), [[i0, j0], [i0, k], [i1, k], [i1, j1]]); }
      return best.p;
    }
    function mark(p) { for (var k = 1; k < p.length; k++) { var a = p[k - 1], b = p[k], x, y; if (a[1] === b[1]) for (x = Math.min(a[0], b[0]); x <= Math.max(a[0], b[0]); x++) H[a[1] * nx + x] = Math.min(9, H[a[1] * nx + x] + 1); else for (y = Math.min(a[1], b[1]); y <= Math.max(a[1], b[1]); y++) Vv[y * nx + a[0]] = Math.min(9, Vv[y * nx + a[0]] + 1); } }
    // the run in millimetres, at the height of whatever it passes over: [[x, y, z]]
    function lift(p) {
      var o = [], last = null, k, x, y;
      for (k = 1; k < p.length; k++) {
        var a = p[k - 1], b = p[k], di = Math.sign(b[0] - a[0]), dj = Math.sign(b[1] - a[1]), n = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
        for (var q = k === 1 ? 0 : 1; q <= n; q++) {
          x = a[0] + di * q; y = a[1] + dj * q; var z = high[y * nx + x];
          if (last != null && z !== last) { var bx = x - di, by = y - dj; if (!(o.length && o[o.length - 1][0] === px(bx) && o[o.length - 1][1] === py(by) && o[o.length - 1][2] === last)) o.push([px(bx), py(by), last]); o.push([px(x), py(y), z]); }
          else if (q === 0 || q === n) o.push([px(x), py(y), z]);
          last = z;
        }
      }
      return o.filter(function (v, i) { return !i || v[0] !== o[i - 1][0] || v[1] !== o[i - 1][1] || v[2] !== o[i - 1][2]; });
    }
    jobs.forEach(function (q) {
      shy = q.role === 'grid' || q.role === 'sig'; var i0 = ix(q.a.x), j0 = iy(q.a.y), i1 = ix(q.b.x), j1 = iy(q.b.y), p = run(i0, j0, i1, j1); mark(p); if (q.pair) mark(p.map(function (v) { return [Math.min(nx - 1, v[0] + 1), Math.min(ny - 1, v[1] + 1)]; }));
      wires.push({ net: q.net, net2: q.net2 || null, role: q.role, pair: !!q.pair, from: q.a.bar ? BAR : q.pair ? [q.a.a.id, q.a.b.id] : q.a.id, to: q.pair ? [q.b.a.id, q.b.b.id] : q.b.id, ends: q.pair ? [[q.a.a, q.a.b], [q.b.a, q.b.b]] : [q.a, q.b], pts: lift(p) });
    });
    m.wires = m.wires.concat(wires);
  }
  /* Where a builder would put a tie: round wires that run side by side at one height, three or more (a twisted pair counts
     for two), every 40 mm along them. Grid leads stay out of it. [{ x, y, z, w, along: 'x' | 'y' }], w across the bundle. */
  function ties(m) {
    var runs = { x: [], y: [] }, out = [], EVERY = 40, NEXT = 3.2;
    m.wires.forEach(function (w) {
      if (w.cable || w.role === 'grid' || w.role === 'sig') return;
      for (var k = 1; k < w.pts.length; k++) { var a = w.pts[k - 1], b = w.pts[k]; if (a[2] !== b[2]) continue; if (a[1] === b[1] && a[0] !== b[0]) runs.x.push({ c: a[1], lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]), z: a[2], n: w.pair ? 2 : 1 }); else if (a[0] === b[0] && a[1] !== b[1]) runs.y.push({ c: a[0], lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]), z: a[2], n: w.pair ? 2 : 1 }); }
    });
    ['x', 'y'].forEach(function (d) {
      var R = runs[d], lo = R.reduce(function (a, r) { return Math.min(a, r.lo); }, 1e9), hi = R.reduce(function (a, r) { return Math.max(a, r.hi); }, -1e9), had = [];
      for (var t = lo + 6; t < hi; t += 4) {
        var here = R.filter(function (r) { return r.lo + 5 <= t && r.hi - 5 >= t; }).sort(function (a, b) { return a.z - b.z || a.c - b.c; }), g = null;
        here.concat([null]).forEach(function (r) {
          if (r && g && r.z === g.z && r.c - g.c1 <= NEXT) { g.c1 = Math.max(g.c1, r.c); g.n += r.n; return; }
          if (g && g.n >= 3 && g.c1 > g.c0) { var c = (g.c0 + g.c1) / 2; if (!had.some(function (h) { return h.z === g.z && Math.abs(h.t - t) < EVERY && Math.abs(h.c - c) < 9; })) { had.push({ t: t, c: c, z: g.z }); out.push(d === 'x' ? { x: t, y: c, z: g.z, w: g.c1 - g.c0, along: 'x' } : { x: c, y: t, z: g.z, w: g.c1 - g.c0, along: 'y' }); } }
          g = r ? { z: r.z, c0: r.c, c1: r.c, n: r.n } : null;
        });
      }
    });
    return out;
  }
  // everything the bench needs, for a record
  function build(rec, cat, opts) { return route(arrange(rec, cat, opts)); }

  // ------------------------------------------------------------------ 5. what runs in the wires
  /* From a run of the engine (GameGoals.run), the direct current in every wire: each part passes its own from one
     terminal to another (a valve's from plate to cathode, a rectifier's from its plates to the first capacitor), and on
     a net's tree of wires what a branch hands over is the sum of what its parts put in. A net with no direct current of
     its own carries the music, from the part that drives it outward; a winding's two ends carry alternating current.
     Returns, for each wire of m.wires, one entry per strand: { a: amperes from its first end to its last, ac, sig }. */
  function onStage(c, i) { return (c.terms || []).some(function (t) { return t.is && t.is.i === i && t.is.e === 'P'; }); }
  // what each output valve draws through its plates, in milliamperes, for the meters before them: { <part id>: mA }
  function draws(m, L) {
    var o = {}, S = (L.e && L.e.chain && L.e.chain.stages) || [], i = S.length - 1, n = {}; if (i < 0) return o;
    m.parts.forEach(function (c) { if (c.type === 'valve' && !c.rect) c.terms.forEach(function (t) { if (t.is && t.is.e === 'P' && t.is.i === i && !t.is.top) n[c.ch] = (n[c.ch] || 0) + 1; }); });
    m.parts.forEach(function (c) { if (c.type === 'valve' && !c.rect && onStage(c, i)) o[c.id] = 1000 * S[i].ia * c.terms.filter(function (t) { return t.is && t.is.e === 'P' && t.is.i === i && !t.is.top; }).length / n[c.ch] * (c.ch || m.mono ? 1 : m.channels.length); }); return o;
  }
  function currents(m, rec, L, cat) {
    var ch = (L.e && L.e.chain && L.e.chain.stages) || [], st = rec.stages || [], put = {}, ac = {}, n = m.channels.length;
    function I(i) { return (ch[i] && ch[i].ia) || 0; } function G2(i) { return (ch[i] && ch[i].ig2) || 0; }
    function pass(c, from, to, amps) { var a = end(c, from), b = end(c, to); if (!a || !b || !(amps > 0)) return; put[a.id] = (put[a.id] || 0) - amps; put[b.id] = (put[b.id] || 0) + amps; }
    function end(c, t) { return c.ends.filter(function (e) { return typeof t === 'function' ? t(e) : e.t === t; })[0] || null; }
    function on(re) { return function (e) { return !!e.net && re.test(e.net); }; }
    // what a supply gives: every stage that hangs from it, straight or through another
    function drawn(id, c) { var a = 0; st.forEach(function (s, i) { if (!s.feed) return; var x = s.feed, k = 0, early = s.screen && (s.screen.params || {}).from === 'before'; while (x && k++ < 8) { if (x === id) { a += (I(i) + (early && k < 2 ? 0 : G2(i))) * (c || n < 2 ? 1 : n); break; } var q = (rec.supplies || []).filter(function (z) { return z.id === x; })[0]; x = q && q.from; } }); return a; }
    var B = Bd.bplusOf(rec, cat), all = B ? drawn(B.id) : 0, share = {};
    m.parts.forEach(function (c) { if (c.type === 'valve' && !c.rect) c.terms.forEach(function (t) { if (t.is && t.is.e === 'P') { var k = c.ch + '/' + t.is.i + (t.is.top ? 't' : ''); share[k] = (share[k] || 0) + 1; } }); });
    m.parts.forEach(function (c) {
      var i = c.stage, t = c.tube && cat.tubes[c.tube], fil = t && t.filament ? t.filament.a || 0 : 0;
      if (c.type === 'valve' && !c.rect) {
        // each of its sections: what goes in by the plate, and by a pentode's screen, leaves by the cathode; a filament is
        // its own cathode, by its middle where a hum pot holds it, else by the end that is held
        var secs = {}; c.terms.forEach(function (t) { if (t.is) { var k = t.is.i + (t.is.top ? 't' : ''); secs[k] = secs[k] || { i: t.is.i, P: [], K: [], G2: [], A: [], B: [] }; if (secs[k][t.is.e]) secs[k][t.is.e].push(end(c, t.t)); } });
        Object.keys(secs).forEach(function (q) {
          var x = secs[q], n = share[c.ch + '/' + q] || 1, a = I(x.i) / n, g = x.G2[0] && isPentode(cat.tubes[st[x.i].tube]) && !/t/.test(q) ? G2(x.i) / n : 0, hum = W.isDH(t) && x.A[0] && m.parts.some(function (z) { return z.type === 'hum-pot' && z.stage === x.i && z.ch === c.ch; });
          x.P.forEach(function (p, j) { // (two plates in one bottle share it, each with its own cathode)
            if (hum) { move(p, x.A[0], a / 2); move(p, x.B[0], a / 2); return; } var k = W.isDH(t) ? x.B[0] : x.K[j] || x.K[0]; if (!k) return; move(p, k, a); if (g) move(x.G2[j] || x.G2[0], k, g);
          });
        });
        if (fil) { var h = c.ends.filter(function (e) { return e.net && /^(f[ab]\d|h\d)/.test(e.net); }); h.forEach(function (e) { if (/^h/.test(e.net) || m.parts.some(function (q) { return q.type === 'heater-winding' && q.ends.some(function (z) { return z.net === e.net; }); })) ac[e.net] = 1; }); }
        return;
      }
      if (c.rect) { var out = c.ends.filter(on(/^(n1$|s\.)/))[0] || c.ends[c.ends.length - 1]; var done = {}; c.ends.forEach(function (e) { if (e.net && /^w/.test(e.net) && !done[e.net]) { done[e.net] = 1; move(e, out, all / 2); } }); return; }
      if (c.type === 'winding') { var w = c.ends.filter(on(/^w/)); w.forEach(function (e) { ac[e.net] = 1; if (c.kind === 'bplus') { var z = end(c, 'ct'); if (z) move(z, e, all / w.length); } }); return; }
      if (c.type === 'bridge') { var plus = end(c, '+'), minus = end(c, '−'), hot = c.ends.filter(on(/^w/)); if (c.kind === 'bplus' && plus) hot.forEach(function (e) { move(e, plus, all / hot.length); if (minus) move(minus, e, all / hot.length); }); return; }
      if (c.type === 'diode' && c.kind === 'bplus') { move(c.ends[0], c.ends[1], all / 2); return; }
      if (c.type === 'hum-pot') { pass(c, 'a', 'w', I(i) / 2); pass(c, 'b', 'w', I(i) / 2); return; }
      if (c.type === 'lab-supply') { if (c.kind === 'bplus') pass(c, '−', '+', all); else if (c.kind === 'feed') pass(c, '−', '+', drawn(sid(c), c.ch)); return; }
      if (c.type === 'output-transformer' || c.type === 'interstage-transformer') { if (c.kind === 'plate') { pass(c, 'P1', 'P2', I(i)); var tp = c.terms.filter(function (z) { return z.is && z.is.feed; })[0]; if (tp) pass(c, 'P1', 'tap', drawn(tp.is.feed, c.ch)); } return; }
      if (c.type === 'board') { if (c.kind === 'plate') pass(c, '+', 'P', I(i)); else if (c.kind === 'feed') pass(c, '+', 'out', drawn(sid(c), c.ch)); else if (c.kind === 'filament') { pass(c, '−', '+', 0); } return; }
      if (c.type === 'resistor' || c.type === 'choke' || c.type === 'diode') {
        var a0 = c.ends[0], b0 = c.ends[1]; if (!a0 || !b0) return;
        if (c.kind === 'plate') move(a0, b0, I(i)); else if (c.kind === 'bias') move(a0, b0, I(i) + G2(i)); else if (c.kind === 'screen') move(a0, b0, G2(i));
        else if (c.kind === 'feed' && c.b && c.b.stud === 'in') move(a0, b0, drawn(sid(c), c.ch)); else if (c.kind === 'bplus') move(a0, b0, all);
      }
    });
    function sid(c) { var s = st[c.stage]; return s && s.feed; }
    function netOf(c, x, w) { var q = m.parts.filter(function (z) { return z.stage === x && z.ch === c.ch && z.kind === 'plate'; })[0]; if (!q) return null; var e = w === 'p' ? q.ends.filter(function (z) { return z.t === 'P2' || z.t === 'P' || z.t === 'b'; })[0] : null; return e ? e.net : null; }
    function move(a, b, amps) { if (!(amps > 0)) return; put[a.id] = (put[a.id] || 0) - amps; put[b.id] = (put[b.id] || 0) + amps; }

    // the trees: every strand is a branch between two ends (or the bar)
    var br = {}; m.wires.forEach(function (w, i) { (w.pair ? [0, 1] : [0]).forEach(function (s) { var a = w.pair ? w.from[s] : w.from, b = w.pair ? w.to[s] : w.to, net = s ? w.net2 : w.net; (br[net] = br[net] || []).push({ i: i, s: s, a: a, b: b }); }); });
    var res = m.wires.map(function (w) { return (w.pair ? [0, 1] : [0]).map(function () { return { a: 0 }; }); }); res.over = {};
    Object.keys(br).forEach(function (net) {
      var E = br[net], at = {}; E.forEach(function (e) { (at[e.a] = at[e.a] || []).push(e); (at[e.b] = at[e.b] || []).push(e); });
      var role = roleOf(net), tone = role === 'grid' || role === 'sig' || role === 'out', alt = !!ac[net] || role === 'mains' || role === 'hvac' || /^(raw|hr|rf)/.test(net);
      // where the tree is held: the bar, the part that drives a signal, or anywhere
      var root = at.bar ? 'bar' : null; if (!root && tone) root = driver(net, at); if (!root) root = E[0].a; var seen = {}, sum0 = walk(root);
      if (!tone && !alt && Math.abs(sum0) > 1e-9) res.over[net] = sum0;   // what comes in must go out: a net that keeps any is a mistake
      function walk(v) {
        seen[v] = 1; var sum = put[v] || 0;
        (at[v] || []).forEach(function (e) { var u = e.a === v ? e.b : e.a; if (seen[u]) return; var got = walk(u), q = res[e.i][e.s]; if (tone) { q.sig = true; q.a = e.a === v ? 1 : -1; } else if (alt) { q.ac = true; q.a = 1; } else q.a = e.a === u ? got : -got; sum += got; });
        return sum;
      }
    });
    function driver(net, at) { var best = null; m.parts.forEach(function (c) { c.ends.forEach(function (e) { if (e.net !== net || !at[e.id]) return; var s = c.type === 'rca' && !c.out && /^in/.test(net) ? 9 : /^wiper/.test(e.t) ? 8 : e.t === 'S1' ? 8 : c.type === 'capacitor' && e.t === 'b' ? 7 : c.type === 'board' && e.t === 'out' ? 7 : 0; if (s && (!best || s > best.s)) best = { s: s, id: e.id }; }); }); return best && best.id; }
    return res;
  }

  // ------------------------------------------------------------------ 6. what a build says about itself
  /* The direct voltage on each net, from a run: a stage's plate, cathode and grid from its operating point, its feed from
     the supply tree, the filter's own nodes back from its end by what each choke or resistor drops. Nets it cannot know
     (a winding's, an unfinished stage's) are left out. */
  function volts(m, rec, L, cat) {
    var V = { '0': 0 }, ch = (L.e && L.e.chain && L.e.chain.stages) || [], T = (L.e && L.e.tree && L.e.tree.supplies) || {}, st = rec.stages || [];
    function set(net, v) { if (net && net !== '0' && num(v) && !num(V[net])) V[net] = v; } function at(c, re) { var e = c.ends.filter(function (x) { return re.test(x.t); })[0]; return e && e.net; }
    var lift = []; st.forEach(function (s, i) { // where each cathode sits: on its own bias, or carried up by the plate it is wired to
      var c = ch[i]; if (!c || !num(c.va)) return; var b = modOf(s.bias, cat), how = b && b.model && b.model.cathode, wired = i && modOf(st[i - 1].couple, cat), up = wired && wired.model && wired.model.kind === 'direct' && num(lift[i - 1]) ? lift[i - 1] + ch[i - 1].va : 0; lift[i] = how === 'fixed' ? 0 : up - (c.vg || 0);
    });
    m.parts.forEach(function (c) {
      if (c.type !== 'valve' || c.rect) return; [c.stage].concat((c.also || []).map(function (k) { return +/\d+$/.exec(k)[0]; })).forEach(function (i) {
        var q = ch[i], k = lift[i]; if (!q || !num(k)) return; c.ends.forEach(function (e) { if (!e.net) return; var n = e.net.split(':')[0]; if (n === 'p' + i) set(e.net, k + q.va); else if (n === 'k' + i || n === 'fb' + i) set(e.net, k); else if (n === 'g' + i) set(e.net, k + (q.vg || 0)); });
      });
    });
    // a cathode's wires beyond the valve's own pins: a hum pot's wiper, and a filament's other end, on direct current its volts higher
    m.parts.forEach(function (c) { c.ends.forEach(function (e) { var q = /^(k|fa|fb)(\d+)(:|$)/.exec(e.net || ''), t; if (!q || !num(lift[q[2]])) return; t = cat.tubes[(st[q[2]] || {}).tube]; set(e.net, lift[q[2]] + (q[1] === 'fa' && t && t.filament && !m.parts.some(function (z) { return z.type === 'heater-winding' && z.ends.some(function (y) { return y.net === e.net; }); }) ? t.filament.v : 0)); }); });
    m.parts.forEach(function (c) {
      var s = c.stage != null ? st[c.stage] : null, x;
      if (c.kind === 'plate' && s && s.feed && T[s.feed]) set((c.ends.filter(function (e) { return /^(P1|a|\+)$/.test(e.t); })[0] || {}).net, T[s.feed].v);
      if (c.kind === 'feed' && s && s.feed && T[s.feed]) { set(at(c, /^(b|out)$/), T[s.feed].v); if (c.b && c.b.stud === 'out') set(at(c, /^\+$/), T[s.feed].v); }
      if (c.type === 'lab-supply' && s && s.feed && T[s.feed] && c.kind === 'feed') set(at(c, /^\+$/), T[s.feed].v);
    });
    ['bplus', 'bias-supply'].forEach(function (kind) {
      var S = kind === 'bplus' ? Bd.bplusOf(rec, cat) : Bd.biasSupplyOf(rec, cat), v = S && T[S.id] ? T[S.id].v : S && S.v; if (!num(v)) return; var mine = m.parts.filter(function (c) { return c.kind === kind; }), I = (T[S.id] && T[S.id].drawn_mA || T[S.id] && T[S.id].mA || 0) / 1000;
      mine.forEach(function (c) { if (c.type === 'lab-supply') set(at(c, v < 0 ? /−/ : /^\+$/), v); });
      mine.filter(function (c) { return c.b && /^s\d$/.test(c.b.stud); }).sort(function (a, b) { return a.b.stud < b.b.stud ? 1 : -1; }).forEach(function (c) { var out = c.ends[1].net, inn = c.ends[0].net; set(out, v); var r = c.type === 'choke' ? (c.b.v || {}).dcr_ohm || 0 : (c.b.v || {}).value || 0; v += (v < 0 ? -1 : 1) * r * I; set(inn, v); });
      mine.forEach(function (c) { if (c.type === 'capacitor') set(at(c, v < 0 ? /−/ : /^\+$/), v); });
    });
    return V;
  }
  /* What a test probe shows on a net while the amplifier plays: one cycle in volts about its mean. The music's wires from
     the bench's trace of the run (Bench.trace(L.e.chain, L.e.dl.vinPk)): a grid's own signal; a cathode's, which is what
     its grid has more than the valve sees; a plate's, the valve's own volts on top of its cathode's; what a stage hands on.
     A filter capacitor's from the supply's simulation, its ripple. A winding's is a sine. Null where the wire stands
     still, or the bench does not know. { y, pp, hz, kind: 'music' | 'ripple' | 'ac' } */
  function wave(m, net, rec, L, tr, cat) {
    if (!net || !L || !L.e || !tr) return null; var n = net.split(':')[0], i = +(/\d+/.exec(n) || [0])[0], t = tr.trace, T = (L.e.tree && L.e.tree.supplies) || {}, st = L.e.chain.stages, role = roleOf(net), hz = 50; Object.keys(T).forEach(function (k) { if (T[k].sim && T[k].sim.hz) hz = T[k].sim.hz; });
    function pack(y, f, kind) { if (!y || !y.length) return null; var a = 0, lo = Infinity, hi = -Infinity; y.forEach(function (v) { a += v / y.length; }); y = y.map(function (v) { v -= a; lo = Math.min(lo, v); hi = Math.max(hi, v); return v; }); return hi - lo > 1e-6 && isFinite(hi) ? { y: y, pp: hi - lo, hz: f, kind: kind } : null; }
    function sine(v, f) { var y = []; for (var q = 0; q < 48; q++) y.push(v * Math.SQRT2 * Math.sin(2 * Math.PI * q / 48)); return pack(y, f, 'ac'); }
    function music(y) { return pack(y, null, 'music'); }
    function cathode(q) { var x = t[q]; return x && x.vgk ? x.vin.map(function (v, k) { return v - x.vgk[k]; }) : null; }
    function plate(q) { var x = t[q], k = cathode(q); return x && x.va && k ? x.va.map(function (v, j) { return v + k[j]; }) : null; }
    if (role === 'sig') { var up = L.e.res && L.e.res.step ? L.e.res.step.gain : 1; return /^ing/.test(n) ? null : music(t[0] && t[0].vin && (up !== 1 && !/^ins/.test(n) ? t[0].vin.map(function (v) { return v / up; }) : t[0].vin)); } if (role === 'out') return music(tr.out);
    if (role === 'grid') return /^v/.test(n) ? null : music(t[i] && t[i].vin);
    if (role === 'cath') return /^d/.test(n) ? null : music(cathode(i));
    if (role === 'plate') return music(/^[mo]/.test(n) ? t[i] && t[i].out : plate(i));
    if (role === 'heat') {
      var w = null; m.parts.forEach(function (c) { if (c.type === 'heater-winding' && c.ends.some(function (e) { return e.net === net; })) w = c; }); if (w) return sine((w.b.v || {}).value || 6.3, hz);
      return /^f/.test(n) ? music(cathode(i)) : null;   // a filament on direct current is its valve's cathode, and moves only as that does
    }
    if (role === 'hvac') { var S = Bd.bplusOf(rec, cat), p = S && S.params; return /^w\d/.test(n) && p && p.wave === 'ct' ? sine((n === 'w1' ? 1 : -1) * p.v_ac_rms, hz) : null; }
    if (role === 'hv') {
      var tap = null; m.parts.forEach(function (c) { c.terms.forEach(function (x) { if (x.t === 'tap' && x.net === net) tap = c.stage; }); }); if (tap != null && st[tap - 1] && st[tap - 1].tap) return music((plate(tap) || []).map(function (v) { return v * st[tap - 1].tap; }));
      // the simulation's nodes are the filter's capacitors in order; which one this is, its neighbours' places in the filter say
      var B = Bd.bplusOf(rec, cat), z = B && T[B.id], N = z && z.sim && z.sim.nodes, at = 0; if (!N) return null;
      m.parts.forEach(function (c) { var q = c.kind === 'bplus' && c.b && /^([cs])(\d)$/.exec(c.b.stud); if (!q) return; if (c.ends[0].net === net) at = +q[2]; else if (q[1] === 's' && c.ends[1].net === net) at = +q[2] + 1; });
      return at && N[at - 1] && N[at - 1].wave ? pack(Array.prototype.slice.call(N[at - 1].wave), z.sim.ripple_hz, 'ripple') : null;
    }
    return null;
  }
  // a net in a builder's words: 'the grid of the 45, left'
  function netWords(m, net, tube) {
    if (net === '0') return 'Ground'; var n = net.split(':')[0], side = { L: ', left', R: ', right' }[net.split(':')[1]] || '', r = roleOf(net), i = /\d+/.exec(n), v = i && m.parts.filter(function (c) { return c.type === 'valve' && !c.rect && (c.stage === +i[0] || (c.also || []).indexOf('stage' + i[0]) >= 0); })[0], nm = v ? 'the ' + tube(v.tube) : 'its stage';
    if (r === 'mains') return 'Mains'; if (r === 'hvac') return /^wb/.test(n) ? 'Bias winding' : 'High-voltage winding'; if (r === 'hv') return /^b\d/.test(n) ? 'B+ of ' + nm + side : 'B+'; if (r === 'bias') return 'Bias supply';
    if (r === 'heat') return /^h\d|^hr/.test(n) ? 'Heaters' : /^rf/.test(n) ? 'Rectifier filament' : 'Filament of ' + nm + side; if (r === 'sig') return (/^ing/.test(n) ? 'The source\'s own ground' : /^ins/.test(n) ? 'The input transformer\'s secondary' : 'Input') + side; if (r === 'out') return 'Output' + side;
    return ({ plate: 'Plate of ', grid: 'Grid of ', cath: 'Cathode of ', screen: 'Screen of ' }[r] || 'Wire of ') + nm + side;
  }
  /* Bare ends too near each other for the volts between them. IEC 60664-1 asks a millimetre of surface for every 100 V in
     a room's ordinary dust (pollution degree 2, material group III: 4 mm at 400 V, 8 at 800), and twice that where the far
     side is something a hand touches: here the volume control and the jacks. Between ends 3 mm of the distance is their
     own solder. Nearest first: [{ a, b, mm, volts, need, hand }], one for each two parts. */
  var BARE = 3; function touched(c) { return c.type === 'pot' || c.type === 'rca' || c.type === 'phones-jack'; }
  function tight(m, V) {
    var E = [], by = {}, out = []; m.parts.forEach(function (c) { c.ends.forEach(function (e) { if (e.net && !e.tip && num(V[e.net])) E.push({ c: c, e: e, v: V[e.net] }); }); });
    for (var i = 0; i < E.length; i++) for (var j = i + 1; j < E.length; j++) {
      var a = E[i], b = E[j], dv = Math.abs(a.v - b.v); if (dv < 60 || a.c === b.c || a.e.up !== b.e.up || Math.abs(a.e.x - b.e.x) > 24 || Math.abs(a.e.y - b.e.y) > 24) continue;
      var hand = touched(a.c) || touched(b.c), need = dv / 100 * (hand ? 2 : 1), mm = Math.max(0, Math.hypot(a.e.x - b.e.x, a.e.y - b.e.y, a.e.z - b.e.z) - BARE); if (mm >= need) continue;
      var k = a.c.id + '|' + b.c.id; if (!by[k] || mm - need < by[k].mm - by[k].need) by[k] = { a: a.c, b: b.c, mm: mm, volts: dv, need: need, hand: hand };
    }
    Object.keys(by).forEach(function (k) { out.push(by[k]); }); return out.sort(function (x, y) { return x.mm / x.need - y.mm / y.need; });
  }
  /* Notes on where things stand, each on a builder's rule with a source behind it. They judge nothing: a player may have a
     reason. heat: an electrolytic's life halves with every 10 °C (Nichicon's technical notes, 2-9-3), so not against a hot
     bulb. hum: transformers want distance or right angles between them (Jones, Building Valve Amplifiers; Blencowe), and
     the first valve the far end from the mains transformer (the same two). volts: bare ends and what is between them. */
  function advice(m, rec, L, tube, name, V) {
    function up(c) { return m.inside ? c.tall : c.side === 'top'; } var out = [], top = m.parts.filter(function (c) { return up(c) && c.ch !== 'R'; }), all = m.parts.filter(up), ch = (L && L.e && L.e.chain && L.e.chain.stages) || [];
    function gap(a, b) { var p = room(a.body, a.r), q = room(b.body, b.r); if (a.body.round || a.body.shape === 'can') p = [a.body.dia, a.body.dia]; if (b.body.round || b.body.shape === 'can') q = [b.body.dia, b.body.dia]; var dx = Math.max(0, Math.abs(a.x - b.x) - (p[0] + q[0]) / 2), dy = Math.max(0, Math.abs(a.y - b.y) - (p[1] + q[1]) / 2); if ((a.body.round || a.body.shape === 'can') && (b.body.round || b.body.shape === 'can')) return Math.max(0, Math.hypot(a.x - b.x, a.y - b.y) - (a.body.dia + b.body.dia) / 2); return Math.hypot(dx, dy); }
    function near(a, f) { return all.filter(function (b) { return b !== a && f(b); }).map(function (b) { return { c: b, d: gap(a, b) }; }).sort(function (x, y) { return x.d - y.d; })[0]; }
    function watts(c) { var w = 0, t = tube.rec(c.tube), q = ch[c.stage]; if (t && t.filament) w += (t.filament.v || 0) * (t.filament.a || 0); if (q && q.va && q.ia && !c.rect) w += q.va * q.ia; return w; }
    top.forEach(function (c) {
      if (c.body.shape === 'can') { var v = near(c, function (b) { return b.type === 'valve' && watts(b) >= 8; }); if (v && v.d < 10) out.push({ k: 'heat', ids: [c.id, v.c.id], text: 'The ' + name(c) + ' stands ' + Math.round(v.d) + ' mm from the ' + tube(v.c.tube) + ', which gives off about ' + Math.round(watts(v.c)) + ' W. An electrolytic lasts half as long for every 10 °C more: 10 mm or more keeps it cooler.' }); }
    });
    if (V) tight(m, V).filter(function (q) { return q.a.ch !== 'R' || q.b.ch === 'L'; }).slice(0, 3).forEach(function (q) { out.push({ k: 'volts', ids: [q.a.id, q.b.id], text: 'The bare ends of the ' + name(q.a) + ' and the ' + name(q.b) + ' are ' + (q.mm < 1 ? 'touching' : Math.round(q.mm) + ' mm apart') + ' with ' + Math.round(q.volts) + ' V between them. ' + (q.hand ? 'A hand reaches one of them, so ' : '') + Math.ceil(q.need) + ' mm is the least: a millimetre for every 100 V' + (q.hand ? ', twice over.' : '.') }); });
    if (m.split) m.parts.forEach(function (c) { if (c.box === 0 && c.ch !== 'R' && c.type !== 'plug' && c.terms.some(function (t) { return t.net && /^m[NLP]/.test(t.net); })) out.push({ k: 'mains', ids: [c.id], text: 'The ' + name(c) + ' brings the mains into the amplifier\'s box, through the umbilical. A second box is there to keep it out.' }); });
    var mains = all.filter(function (c) { return c.type === 'winding' && c.kind === 'bplus'; })[0]; if (mains) {
      top.forEach(function (c) { if ((c.type === 'output-transformer' || c.type === 'interstage-transformer') && gap(c, mains) < 12) out.push({ k: 'hum', ids: [c.id, mains.id], text: 'The ' + name(c) + ' stands ' + Math.round(gap(c, mains)) + ' mm from the mains transformer. Its hum goes from winding to winding: more room, or a quarter turn, keeps it out.' }); });
      var v1 = top.filter(function (c) { return c.type === 'valve' && !c.rect && (c.stage === 0 || (c.also || []).indexOf('stage0') >= 0); })[0]; m.parts.forEach(function (c) { if (c.type !== 'input-transformer' || c.ch === 'R' || c.box !== mains.box) return; var dn = gap(c, mains); if (dn < 30) out.push({ k: 'hum', ids: [c.id, mains.id], text: 'The input transformer is ' + Math.round(dn) + ' mm from the mains transformer. Its can keeps most of that hum out, but everything after it makes the rest bigger: it belongs beside the input, at the far end.' }); });
      if (v1 && gap(v1, mains) < 40) out.push({ k: 'hum', ids: [v1.id, mains.id], text: 'The first valve, the ' + tube(v1.tube) + ', stands ' + Math.round(gap(v1, mains)) + ' mm from the mains transformer. What it picks up there every stage after it makes bigger: it belongs at the far end.' });
    }
    return out;
  }
  // the build in figures: its deck, how many parts, how much wire, how many joints, and the longest lead to a grid
  function sheet(m, tube) {
    var mm = 0, joints = 0, long = null; m.wires.forEach(function (w) { if (w.cable) return; var l = 0; for (var k = 1; k < w.pts.length; k++) l += Math.abs(w.pts[k][0] - w.pts[k - 1][0]) + Math.abs(w.pts[k][1] - w.pts[k - 1][1]) + Math.abs(w.pts[k][2] - w.pts[k - 1][2]); w.mm = l + 14; mm += w.mm * (w.pair ? 2 : 1); if (w.role === 'grid' && (!long || w.mm > long.mm)) long = w; });
    m.parts.forEach(function (c) { c.ends.forEach(function (e) { if (e.net) joints++; }); }); return { w: m.chassis.w, d: m.chassis.d, wall: m.inside ? m.wall : null, supply: m.split ? { w: m.boxes[1].w, d: m.boxes[1].d, wires: m.umbilical.length } : null, parts: m.parts.length, wire_m: mm / 1000, joints: joints, grid: long ? { mm: long.mm, words: netWords(m, long.net, tube) } : null };
  }

  return { build: build, print: print, lookOf: lookOf, draws: draws, route: route, ties: ties, currents: currents, volts: volts, wave: wave, netWords: netWords, advice: advice, tight: tight, sheet: sheet, wiring: wiring, body: body, places: places, arrange: arrange, clashes: clashes, gaps: gaps, room: room, shade: shade, turn: turn, roleOf: roleOf, ROLES: ROLES };
});
