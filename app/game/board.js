/* SET amp designs: the Workshop's board (GAME.md sections 5 to 7).
   The board's state is a format 2 design record, the same shape as the library's; plots and bricks are a projection of
   its slots through the modules' recipes, and every edit returns a new record. Nothing the board does not draw is lost
   (credits, the designer's text, notes, assumed flags, stated voltages travel as they are), undo is a list of records,
   and a library design opens on the board by projection alone. A plot whose bricks make no module yet holds them as a
   draft: { draft: { bricks } } in the slot's place; the engineer's report names it, and the build does not switch on.
   A supply with no module is a stated rail (the designer's voltage) or, built here, a lab supply: ideal, no ripple.
   In the browser window.Board (after catalogue.js); in Node require('./board.js'). Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../work.js'), require('../modules.js'), require('./catalogue.js'));
  else root.Board = factory(root.Work, root.Modules, root.Catalogue);
})(typeof self !== 'undefined' ? self : this, function (W, Ms, C) {
  'use strict';

  var STRUCT = C.STRUCT, POS = ['id', 'rail', 'per', 'box', 'from', 'game'];
  var GENERIC = ['Stage', 'Output', 'Driver', 'Input stage', 'Gain stage'];
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function short(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  function sig(v, n) { return Number(Number(v).toPrecision(n || 3)); }
  function sup(rec, id) { return (rec.supplies || []).filter(function (x) { return x.id === id; })[0] || null; }
  function freeId(rec, base) { var ids = (rec.supplies || []).map(function (q) { return q.id; }), id = base, k = 2; while (ids.indexOf(id) >= 0) id = base + '-' + k++; return id; }
  function tubeOf(rec, i, cat) { var s = rec.stages[i]; return s && s.tube ? cat.tubes[s.tube] || null : null; }
  function isDH(t) { return !!t && W.isDH(t); }
  function isPentode(t) { return !!(t && t.model && t.model.law === 'pentode'); }
  function lastValve(rec) { for (var i = (rec.stages || []).length - 1; i >= 0; i--) if (rec.stages[i].tube || rec.stages[i].socket) return i; return -1; }
  function modOf(x, cat) { return x && x.use ? cat.reg[x.use] || null : null; }
  function stageFromKey(key) { var m = /(\d+)$/.exec(key); return m ? +m[1] : null; }

  // ------------------------------------------------------------------ opening
  /* An empty board for a kind of amplifier: one valve socket, the load plugged in, nothing else.
     kind: 'speaker', 'headphone' or 'line'. */
  function blank(kind, cat, opts) {
    opts = opts || {};
    var L = cat.loads[opts.load || (kind === 'line' ? 'line-47k' : kind === 'headphone' ? 'phones-32' : 'speaker-8')];
    return {
      format: 2, id: 'workshop', name: opts.name || (kind === 'line' ? 'My line stage' : kind === 'headphone' ? 'My headphone amp' : 'My amplifier'),
      type: kind === 'line' ? 'preamp' : kind === 'headphone' ? 'headphone' : 'power', channels: 2,
      game: { source: opts.source || 'dac-2v', load: L ? L.id : null },
      load: { ohms: L ? L.ohms : 8, what: L ? L.label : '' },
      stages: [{ label: kind === 'line' ? 'Gain stage' : 'Output', socket: true }],
      supplies: []
    };
  }
  // the load brick; a library design keeps its own load, which the bench drives, and the shelf's nearest stands for it
  function loadBrick(rec, cat) {
    var g = rec.game || {}, L = cat.loads[g.load], z = rec.load && rec.load.ohms, b = { slot: 'Z', type: 'load', stud: 'load', load: g.load };
    if (L && z && Math.abs(L.ohms - z) > 1e-9 * z) b.own = z;
    return b;
  }
  /* A library design on the board: the record as it is, with the source and the load it was built for plugged in, and
     anchored: it runs at its recorded operating points until a part on the DC path changes (GAME.md section 9). */
  function open(rec, cat) {
    var o = clone(rec), g = o.game = o.game || {}, kind = o.type === 'preamp' ? 'line' : o.type === 'headphone' ? 'headphone' : 'speaker';
    if (!g.source) g.source = Object.keys(cat.sources)[0] || null;
    if (!g.load) {
      var z = o.load && o.load.ohms, best = null;
      Object.keys(cat.loads).forEach(function (id) {
        var L = cat.loads[id]; if (L.kind !== kind) return;
        var d = z ? Math.abs(Math.log(L.ohms / z)) : 0; if (!best || d < best.d) best = { id: id, d: d };
      });
      g.load = best ? best.id : null;
      if (o.load == null && best) o.load = { ohms: cat.loads[best.id].ohms, what: cat.loads[best.id].label };
    }
    if (g.anchored == null) g.anchored = true;
    return o;
  }

  // ------------------------------------------------------------------ where each plot's slot lives
  // the plot a supply stands on: its own mark, its module's recipe, or (a stated rail) where it sits in the chain
  function plotOfSupply(x, cat) { if (!x) return null; if (x.game && x.game.plot) return x.game.plot; var m = modOf(x, cat); return m && m.game ? m.game.plot : null; }
  // the B+: up the last valve's feed chain to a B+ supply or a stated rail at the root; else any supply on the B+ plot
  function bplusOf(rec, cat) {
    var L = lastValve(rec), s = L >= 0 ? rec.stages[L] : null, x = s && s.feed ? sup(rec, s.feed) : null, n = 0;
    while (x && n++ < 8) {
      var pl = plotOfSupply(x, cat);
      if (pl === 'bplus' || (!pl && !x.from)) return x;
      x = x.from ? sup(rec, x.from) : null;
    }
    return (rec.supplies || []).filter(function (q) { return plotOfSupply(q, cat) === 'bplus'; })[0] || null;
  }
  // the bias supply: up a fixed-bias grid's feed chain to a bias supply or a stated rail at the root; else any on its plot
  function biasFeeds(rec) { return (rec.stages || []).map(function (s) { return s.bias && s.bias.feed; }).filter(Boolean); }
  function biasSupplyOf(rec, cat) {
    var ids = biasFeeds(rec);
    for (var k = 0; k < ids.length; k++) {
      var x = sup(rec, ids[k]), n = 0;
      while (x && n++ < 8) {
        var pl = plotOfSupply(x, cat);
        if (pl === 'bias-supply' || (!pl && !x.from)) return x;
        x = x.from ? sup(rec, x.from) : null;
      }
    }
    return (rec.supplies || []).filter(function (x) { return plotOfSupply(x, cat) === 'bias-supply'; })[0] || null;
  }
  // a regulator between the bias supply and the fixed-bias grids, if it has one (a voltage reference)
  function biasFeedOf(rec, cat) {
    var BS = biasSupplyOf(rec, cat), ids = biasFeeds(rec);
    return (rec.supplies || []).filter(function (x) { return ids.indexOf(x.id) >= 0 && plotOfSupply(x, cat) === 'bias-feed'; })[0]
        || (BS ? (rec.supplies || []).filter(function (x) { return x.from === BS.id && plotOfSupply(x, cat) === 'bias-feed'; })[0] : null)
        || (rec.supplies || []).filter(function (x) { return plotOfSupply(x, cat) === 'bias-feed'; })[0] || null;
  }
  // a stage's own feed: a dropper or a regulator between the B+ and its plate, if it has one
  function feedOf(rec, i, cat) {
    var s = rec.stages[i]; if (!s || !s.feed) return null;
    var x = sup(rec, s.feed), B = bplusOf(rec, cat);
    return !x || (B && x.id === B.id) ? null : x;
  }
  // the next valve's stage after i (a follower between two valves is passed over), or -1
  function nextValve(rec, i) { for (var k = i + 1; k < (rec.stages || []).length; k++) if (rec.stages[k].tube || rec.stages[k].socket) return k; return -1; }
  /* Two stages on one filter node: this stage's feed is the next valve's too. The board shows its parts once, on the next
     stage's plot, and a straight wire on this one. Returns the stage it shares with, or -1. */
  function sharesFeed(rec, i, cat) {
    var j = nextValve(rec, i), a = feedOf(rec, i, cat), b = j >= 0 ? feedOf(rec, j, cat) : null;
    return a && b && a.id === b.id && !W.tapFits(rec, i, cat.reg) ? j : -1;
  }
  function filOf(rec, i) { var s = rec.stages[i]; return s && s.filament && s.filament.feed ? sup(rec, s.filament.feed) : null; }
  function heaterOf(rec, cat) {
    var id = null; (rec.stages || []).forEach(function (s, i) { var t = tubeOf(rec, i, cat); if (t && !isDH(t) && s.heater && s.heater.feed) id = id || s.heater.feed; });
    return id ? sup(rec, id) : null;
  }
  // how far above ground the heater supply sits: the stages carry it, since it is their cathodes it has to suit (E24)
  function heaterLift(rec, cat) { var v = 0; (rec.stages || []).forEach(function (s, i) { var t = tubeOf(rec, i, cat); if (t && !isDH(t) && s.heater && Number(s.heater.lift_v)) v = Number(s.heater.lift_v); }); return v; }
  function setLift(o, cat, v) { (o.stages || []).forEach(function (s, i) { var t = tubeOf(o, i, cat); if (!t || isDH(t) || !s.heater) return; if (v) s.heater.lift_v = v; else delete s.heater.lift_v; }); }
  function supplyFor(o, cat, key) {
    var i = stageFromKey(key);
    return key === 'bplus' ? bplusOf(o, cat) : key === 'bias-supply' ? biasSupplyOf(o, cat) : key === 'bias-feed' ? biasFeedOf(o, cat) : key === 'heater' ? heaterOf(o, cat)
         : /^feed\d/.test(key) ? feedOf(o, i, cat) : /^fil\d/.test(key) ? filOf(o, i) : null;
  }

  // ------------------------------------------------------------------ the projection
  function studLabel(kind, id, output) {
    if (kind === 'couple' && output) return id === 'in' ? 'capacitor' : 'output side';   // after the last valve: a resistor to ground, or a transformer (E25)
    var L = { cathode: 'cathode', 'return': 'filament return', grid: 'grid', plate: 'plate', in: 'in', board: 'board', ac: 'winding',
              rect: 'rectifier', c1: 'first capacitor', s1: 'choke or resistor', c2: 'second capacitor', s2: 'choke or resistor', c3: 'third capacitor' };
    if (kind === 'couple') return id === 'in' ? 'coupling capacitor or a wire' : 'grid leak';
    if (kind === 'feed') return id === 'in' ? 'dropper, or a wire to the next stage' : id === 'out' ? 'decoupling capacitor' : 'regulator, or a supply of its own';
    if (kind === 'bias-feed') return 'regulator';
    if (kind === 'screen') return 'screen';
    if (kind === 'input') return id === 'step' ? 'step-up transformer' : 'volume or grid leak';
    if (kind === 'bias' && id === 'grid') return 'grid bias';
    return L[id] || id;
  }
  // a supply with no module: a stated rail or a lab supply (one brick), or an AC winding
  function statedBricks(x) {
    if (x.ac) return [{ slot: 'W', type: 'heater-winding', stud: 'ac', v: { value: x.v } }];
    return [{ slot: 'LAB', type: 'lab-supply', stud: 'board', v: { value: x.v }, stated: !x.ideal }];
  }
  function plotOfSlot(kind, x, cat, label, extra, studs) {
    var stated = !!(x && !x.use && !x.draft && x.v != null), gone = !!(x && x.use && !cat.reg[x.use]), at = studs || C.PLOTS[kind] || [];
    // a module the library no longer has: one retired board on the plot, the build still opens
    var bricks = gone ? [{ slot: 'X', type: 'board', stud: at.indexOf('board') >= 0 ? 'board' : at[0], module: x.use, retired: true }]
               : stated ? statedBricks(x) : C.bricksOf(x, cat.reg, cat.parts), m = modOf(x, cat), ghosts = [];
    if (!stated && !gone && bricks.length) {
      C.match(kind, bricks, cat.reg, { studs: studs }).could.forEach(function (c) {
        // E25: a parafeed transformer belongs at the output, after a plate load that carries the valve's current
        var pfm = cat.reg[c.module].model.kind === 'parafeed';
        if (kind === 'input') return;   // E34: a volume control wants no transformer before it, nor a transformer a control after it: each is whole without
        if (kind === 'couple' && (pfm ? !(extra && extra.output && extra.para) : !!(extra && extra.loud))) return;
        c.missing.forEach(function (s) { ghosts.push({ module: c.module, slot: s.id, stud: s.stud, brick: Array.isArray(s.brick) ? s.brick[0] : s.brick, name: cat.reg[c.module].short || cat.reg[c.module].name }); });
      });
    }
    var o = { kind: kind, label: label, module: m ? m.id : null, draft: !!(x && x.draft), stated: stated && !x.ideal, lab: stated ? x.v : null,
              bricks: bricks, ghosts: ghosts,
              studs: (studs || C.PLOTS[kind] || []).map(function (id) { return { id: id, label: studLabel(kind, id, extra && extra.output), filled: bricks.some(function (b) { return b.stud === id; }) }; }) };
    for (var k in extra) o[k] = extra[k];
    return o;
  }

  /* The record as plots, in drawing order: [{ key, kind, label, stage, studs, bricks, module, draft, stated, ghosts }].
     A plot's bricks are what the board draws; its studs are where bricks can go. */
  function project(rec, cat) {
    var out = [], st = rec.stages || [], g = rec.game || {};
    out.push({ key: 'source', kind: 'source', label: 'Source', source: g.source || null, studs: [{ id: 'source', label: 'source', filled: !!g.source }],
               bricks: g.source ? [{ slot: 'SRC', type: 'source', stud: 'source', source: g.source }] : [], ghosts: [] });
    out.push(plotOfSlot('input', rec.input || null, cat, 'Input', { key: 'input' }));
    if (st.length < 4) out.push({ key: 'new', kind: 'new', label: 'Add a stage', bricks: [], ghosts: [], studs: [{ id: 'valve', label: 'a valve, or a follower board', filled: false }] });
    st.forEach(function (s, i) {
      var nm = s.label || 'Stage ' + (i + 1);
      if (s.use && !s.tube && !s.socket) {
        out.push(plotOfSlot('follower', { use: s.use, params: s.params, part: s.part }, cat, nm, { key: 'stage' + i, stage: i }));
        // E28: after the last valve its output sits at the plate's voltage, and its capacitor comes next
        if (i === st.length - 1) out.push(plotOfSlot('couple', s.couple || null, cat, 'Output coupling', { key: 'couple' + i, stage: i, output: true }));
        return;
      }
      var t = tubeOf(rec, i, cat), gone = !!(s.tube && !t);   // a valve the library no longer has: shown retired, the build still opens
      out.push({ key: 'stage' + i, kind: 'stage', stage: i, label: nm, tube: s.tube || null, heating: t ? (isDH(t) ? 'direct' : 'indirect') : null, ghosts: [],
                 bricks: t || gone ? [{ slot: 'V', type: 'valve', stud: 'valve', tube: s.tube, units: s.parallel > 1 ? Math.round(s.parallel) : undefined, retired: gone || undefined }] : [], studs: [{ id: 'valve', label: 'valve socket', filled: !!t || gone }] });
      // a filament return stud where the filament can carry the bias: a directly heated valve
      var bstuds = ['cathode', 'grid'].concat(isDH(t) || (s.bias && s.bias.use === 'filament-bias') ? ['return'] : []);
      out.push(plotOfSlot('bias', s.bias || null, cat, nm + ' bias', { key: 'bias' + i, stage: i }, bstuds));
      var plate = plotOfSlot('plate', s.load || null, cat, nm + ' plate load', { key: 'plate' + i, stage: i });
      // a board's dials show the stage values they set; the valve on top is the stage's own type (E24)
      plate.bricks.forEach(function (b) {
        if (b.type === 'top-valve' && s.tube) b.tube = s.tube;
        if (b.type !== 'board') return; var gm = cat.reg[b.module] && cat.reg[b.module].game;
        ((gm && gm.dials) || []).forEach(function (d) { if (d.to === 'stage.ia_mA' && s.ia_mA != null) b.v[d.id] = s.ia_mA; });
      });
      out.push(plate);
      // E30: a pentode's screen has parts of its own
      if (isPentode(t) || (s.screen && (s.screen.use || s.screen.draft))) out.push(plotOfSlot('screen', s.screen || null, cat, nm + ' screen', { key: 'screen' + i, stage: i }));
      // between stages a coupling; after a line stage's last valve an optional output coupling, as many preamps have. A
      // power or headphone stage has one once its plate load is no transformer: a parafeed output (E25)
      var pf = holdsDC(s, cat), outCouple = i === st.length - 1 && !!(t || gone) && (rec.type === 'preamp' || !!s.couple || pf);
      if (i < st.length - 1 || outCouple) {
        var lm = s.load && s.load.use && cat.reg[s.load.use], spans = lm && lm.game && lm.game.spans;
        if (spans && spans.indexOf('couple') >= 0) out.push({ key: 'couple' + i, kind: 'couple', stage: i, label: outCouple ? 'Output coupling' : 'Coupling', spanned: true, bricks: [], studs: [], ghosts: [] });
        else out.push(plotOfSlot('couple', s.couple || null, cat, outCouple ? 'Output coupling' : 'Coupling', { key: 'couple' + i, stage: i, output: outCouple || undefined, para: (outCouple && pf) || undefined, loud: (outCouple && rec.type !== 'preamp') || undefined }));
      }
      var f = feedOf(rec, i, cat), sh = sharesFeed(rec, i, cat), fp = plotOfSlot('feed', sh >= 0 ? null : f, cat, nm + ' supply', { key: 'feed' + i, stage: i, supply: f ? f.id : null, direct: !f && !!s.feed });
      if (sh >= 0) {
        fp.shared = sh; fp.bricks = [{ slot: 'W', type: 'link', stud: 'in', v: {}, share: true }];
        fp.studs.forEach(function (q) { if (q.id === 'in') q.filled = true; });
      }
      out.push(fp);
      if (isDH(t)) { var fl = filOf(rec, i); out.push(plotOfSlot('filament', fl, cat, short(t.name) + ' filament', { key: 'fil' + i, stage: i, supply: fl ? fl.id : null })); }
    });
    if (st.some(function (s, i) { var t = tubeOf(rec, i, cat); return t && !isDH(t); })) {
      var H = heaterOf(rec, cat), hp = plotOfSlot('heater', H, cat, 'Heaters', { key: 'heater', supply: H ? H.id : null }), up = heaterLift(rec, cat);
      hp.lift = up; hp.bricks.forEach(function (b) { if (up && (b.type === 'heater-winding' || b.type === 'lab-supply')) b.v.lift_v = up; });
      out.push(hp);
    }
    out.push({ key: 'load', kind: 'load', label: 'Load', load: g.load || null, ohms: rec.load ? rec.load.ohms : null, ghosts: [],
               bricks: g.load ? [loadBrick(rec, cat)] : [], studs: [{ id: 'load', label: 'speaker, headphones or the next amplifier', filled: !!g.load }] });
    var B = bplusOf(rec, cat);
    out.push(plotOfSlot('bplus', B, cat, 'B+ supply', { key: 'bplus', supply: B ? B.id : null }));
    var BS = biasSupplyOf(rec, cat);
    if (BS || st.some(function (s) { return s.bias && s.bias.use === 'fixed-bias'; })) {
      out.push(plotOfSlot('bias-supply', BS, cat, 'Bias supply', { key: 'bias-supply', supply: BS ? BS.id : null }));
      // between the bias supply and the grids an optional regulator, as the B+ has its feeds
      var BF = biasFeedOf(rec, cat);
      out.push(plotOfSlot('bias-feed', BF, cat, 'Bias regulator', { key: 'bias-feed', supply: BF ? BF.id : null, direct: !BF && !!BS }));
    }
    out.forEach(function (p, k) { p.order = k; });
    return out;
  }
  function plotByKey(rec, cat, key) { return project(rec, cat).filter(function (p) { return p.key === key; })[0] || null; }

  // ------------------------------------------------------------------ derived values
  /* Values that come from elsewhere on the board, as each recipe's derive block names them. They are filled when missing
     and again when what they come from changes (force: { stage index: true, heaters: true }); a recorded value stays
     while its source stays, so a designer's starved filament survives every other edit. drawn.mA and from.v are the
     bench's to work out when it runs. */
  function sourceOf(path, o, i, cat) {
    var t = i != null ? tubeOf(o, i, cat) : null, f = t && t.filament;
    if (path === 'valve.filament.a' || path === 'valve.heater.a') return f ? f.a : null;
    if (path === 'valve.filament.v' || path === 'valve.heater.v') return f ? f.v : null;
    if (path === 'valves.heater.a') {
      var a = 0; W.bottles(o.stages, cat.tubes).forEach(function (b) { var u = cat.tubes[b.tube]; if (u && !isDH(u) && u.filament) a += b.n * (u.filament.a || 0) * (o.channels || 2); });
      return a || null;
    }
    return null;
  }
  /* fil: the stage's filament supply, for a slot that carries the filament's own current (a filament bias): what that
     supply runs, which a designer may set below the sheet's, always wins over the sheet */
  var FROM_FIL = { 'valve.filament.a': 'a', 'valve.filament.v': 'filament_v' };
  function fill(x, m, o, i, cat, forced, fil) {
    var d = m && m.game && m.game.derive; if (!d || !x) return;
    Object.keys(d).forEach(function (k) {
      var fk = fil && fil.params && FROM_FIL[d[k]], fv = fk ? fil.params[fk] : null;
      if (fv != null) { x.params = x.params || {}; x.params[k] = sig(fv, 3); return; }
      var v = sourceOf(d[k], o, i, cat); if (v == null) return;
      if (forced || !x.params || x.params[k] == null) { x.params = x.params || {}; x.params[k] = sig(v, 3); }
    });
  }
  function derive(o, cat, force) {
    force = force || {};
    var firstIDH = null;
    (o.stages || []).forEach(function (s, i) {
      var t = tubeOf(o, i, cat); if (!t) return;
      if (!isDH(t) && firstIDH == null) firstIDH = i;
      var f = isDH(t) ? filOf(o, i) : null; if (f && f.use) fill(f, cat.reg[f.use], o, i, cat, force[i]);
      if (s.bias && s.bias.use) fill(s.bias, cat.reg[s.bias.use], o, i, cat, force[i], f && f.use ? f : null);
    });
    var H = heaterOf(o, cat); if (H && H.use) fill(H, cat.reg[H.use], o, firstIDH, cat, force.heaters);
    // a follower board that runs from the amplifier's own rails draws its current there (its recipe says which)
    (o.stages || []).forEach(function (s) {
      var m = s.use && !s.tube && cat.reg[s.use], g = m && m.game && m.game.feeds; if (!g) return;
      var at = { bplus: bplusOf(o, cat), 'bias-supply': biasSupplyOf(o, cat) }, F = {};
      Object.keys(g).forEach(function (k) { if (at[g[k]]) F[k] = at[g[k]].id; });
      if (Object.keys(F).length) s.feeds = F; else delete s.feeds;
    });
    return o;
  }

  // ------------------------------------------------------------------ writing a plot back
  function getSlot(o, cat, key) {
    var i = stageFromKey(key), s = i != null ? o.stages[i] : null;
    if (key === 'input') return o.input || null;
    if (/^bias\d/.test(key)) return s.bias || null;
    if (/^plate\d/.test(key)) return s.load || null;
    if (/^screen\d/.test(key)) return s.screen && (s.screen.use || s.screen.draft) ? s.screen : null;
    if (/^couple\d/.test(key)) return s.couple || null;
    if (/^stage\d/.test(key)) return s.use && !s.tube ? { use: s.use, params: s.params, part: s.part } : null;
    var x = supplyFor(o, cat, key); if (!x) return null;
    if (x.draft) return { draft: x.draft };
    if (!x.use) return null;
    var y = {}; Object.keys(x).forEach(function (k) { if (POS.indexOf(k) < 0) y[k] = x[k]; }); return y;
  }
  function boardSlot(id, b, cat, old) {
    var m = cat.reg[id], g = m.game, keep = !!(old && old.use === id), own = (m.params || []).map(function (q) { return q.id; });
    var p = keep ? clone(old.params || {}) : {}, had = keep ? Object.keys(old.params || {}) : [];
    Object.keys(b.v || {}).forEach(function (k) { if (own.indexOf(k) >= 0) p[k] = b.v[k]; });
    if (keep) C.trimDefaults(m, p, had);
    var x = { use: id };
    if (Object.keys(p).length || (keep && old.params)) x.params = p;
    if (b.part) x.part = b.part;
    if (keep) Object.keys(old).forEach(function (k) { if (STRUCT.indexOf(k) < 0) x[k] = clone(old[k]); });
    var dials = {}; (g.dials || []).forEach(function (d) { if (b.v && b.v[d.id] != null) dials[d.to] = b.v[d.id]; });
    return { slot: x, dials: dials };
  }
  // a plot's bricks back into the record: the module they make, a draft when they make none, nothing when empty
  function writeBricks(o, cat, key, bricks, force) {
    var p = plotByKey(o, cat, key), studs = p && p.studs ? p.studs.map(function (s) { return s.id; }) : null, old = getSlot(o, cat, key);
    var r = C.match(p.kind, bricks, cat.reg, { studs: studs }), x = null, dials = null;
    if (!bricks.length) x = null;
    else if (r.exact && cat.reg[r.exact.module].game.shape === 'board') { var bs = boardSlot(r.exact.module, bricks[0], cat, old); x = bs.slot; dials = bs.dials; }
    else if (r.exact) x = C.slotOf(r.exact.module, r.exact.assign, r.exact.sections, cat.reg, old, cat.parts);
    else x = { draft: { bricks: bricks } };
    setSlot(o, cat, key, x);
    if (dials && /^plate\d/.test(key)) Object.keys(dials).forEach(function (to) { if (to === 'stage.ia_mA') o.stages[stageFromKey(key)].ia_mA = dials[to]; });
    return derive(o, cat, force);
  }
  // put a slot (or nothing) where a plot keeps it, making, changing or removing the supply it is
  function setSlot(o, cat, key, x) {
    var i = stageFromKey(key), s = i != null ? o.stages[i] : null;
    if (key === 'input') { if (x) o.input = x; else delete o.input; return; }
    if (/^bias\d/.test(key)) {
      var fb = s.bias && s.bias.feed;
      if (!x) { delete s.bias; return; }
      s.bias = x;
      if (x.use === 'fixed-bias') { var BS = biasFeedOf(o, cat) || biasSupplyOf(o, cat); if (BS) s.bias.feed = BS.id; else if (fb) s.bias.feed = fb; }
      return;
    }
    if (/^screen\d/.test(key)) { if (x) s.screen = x; else delete s.screen; return; }
    if (/^plate\d/.test(key)) {
      if (!x) { delete s.load; return; }
      s.load = x;
      var lm = cat.reg[x.use], sp = lm && lm.game && lm.game.spans;
      if ((sp && sp.indexOf('couple') >= 0) || (lm && lm.model && lm.model.load === 'transformer' && W.isPara(s.couple))) delete s.couple;   // a transformer on the plate takes the parafeed one's place
      return;
    }
    if (/^couple\d/.test(key)) { if (x) s.couple = x; else delete s.couple; return; }
    if (/^stage\d/.test(key)) { if (x) { s.use = x.use; if (x.params) s.params = x.params; else delete s.params; if (x.part) s.part = x.part; } return; }
    var plot = key === 'bplus' ? 'bplus' : key === 'bias-supply' ? 'bias-supply' : key === 'bias-feed' ? 'bias-feed' : key === 'heater' ? 'heater' : /^feed/.test(key) ? 'feed' : 'filament';
    var cur = supplyFor(o, cat, key), reg = plot === 'bias-supply' ? biasFeedOf(o, cat) : null;
    if (!x) { if (cur) unlink(o, cur); return; }
    var y;
    if (cur && x.use && cur.use === x.use) { y = clone(cur); STRUCT.forEach(function (k) { delete y[k]; }); }
    else if (cur) { y = {}; POS.forEach(function (k) { if (cur[k] != null) y[k] = clone(cur[k]); }); }
    else y = { id: freeId(o, { bplus: 'bplus', 'bias-supply': 'bias', 'bias-feed': 'bias-reg', heater: 'heaters', feed: 'feed', filament: 'fil' }[plot]),
               rail: railName(o, cat, plot, i), per: plot === 'feed' ? 'channel' : plot === 'filament' ? 'valve' : 'amp',
               box: plot === 'feed' || plot === 'filament' ? 'amplifier' : 'power box', game: { plot: plot } };
    Object.keys(x).forEach(function (k) { if (x[k] != null) y[k] = clone(x[k]); });
    if (cur) o.supplies = o.supplies.map(function (q) { return q.id === cur.id ? y : q; }); else (o.supplies = o.supplies || []).push(y);
    // wire it in
    if (plot === 'bplus') {
      o.stages.forEach(function (q) { if ((q.tube || q.socket) && !q.feed) q.feed = y.id; });
      o.supplies.forEach(function (q) { if (q.id !== y.id && plotOfSupply(q, cat) === 'feed' && !q.from && (q.use || q.draft)) q.from = y.id; });
    }
    if (plot === 'feed') {
      // a dropper or a regulator runs from the B+; a lab supply or a stated rail there is a supply of its own
      if (!y.use && !y.draft && y.v != null) delete y.from;
      else if (!y.from) { var B = bplusOf(o, cat); if (B && B.id !== y.id) y.from = B.id; }
      if (!cur) s.feed = y.id;
    }
    if (plot === 'filament') s.filament = Object.assign(s.filament || {}, { feed: y.id });
    if (plot === 'heater') o.stages.forEach(function (q, k) { var t = tubeOf(o, k, cat); if (t && !isDH(t)) q.heater = Object.assign(q.heater || {}, { feed: y.id }); });
    // a new bias supply feeds the regulator if there is one, else the grids; a new regulator runs from the bias supply
    if (plot === 'bias-supply' && reg) { if (!reg.from) reg.from = y.id; }
    else if (plot === 'bias-supply') o.stages.forEach(function (q) { if (q.bias && q.bias.use === 'fixed-bias') q.bias.feed = y.id; });
    if (plot === 'bias-feed' && !cur) {
      var BS = biasSupplyOf(o, cat); if (BS && BS.id !== y.id) y.from = BS.id;
      o.stages.forEach(function (q) { if (q.bias && q.bias.use === 'fixed-bias') q.bias.feed = y.id; });
    }
  }
  // take a stage off the node it shares: it runs from the B+ until it has a feed of its own
  function unshare(o, i, cat) { var B = bplusOf(o, cat); if (B) o.stages[i].feed = B.id; else delete o.stages[i].feed; }
  function unlink(o, cur) {
    o.supplies = o.supplies.filter(function (q) { return q.id !== cur.id; });
    o.stages.forEach(function (q) {
      if (q.feed === cur.id) { if (cur.from) q.feed = cur.from; else delete q.feed; }
      if (q.filament && q.filament.feed === cur.id) delete q.filament;
      if (q.heater && q.heater.feed === cur.id) delete q.heater;
      if (q.bias && q.bias.feed === cur.id) { if (cur.from) q.bias.feed = cur.from; else delete q.bias.feed; }
    });
    o.supplies.forEach(function (q) { if (q.from === cur.id) delete q.from; });
  }
  function railName(o, cat, plot, i) {
    if (plot === 'bplus') return 'B+';
    if (plot === 'bias-supply') return 'Bias';
    if (plot === 'bias-feed') return 'Fixed bias';
    if (plot === 'heater') return 'Heaters';
    var s = o.stages[i], t = tubeOf(o, i, cat), nm = t ? short(t.name) : (s && s.label) || 'Stage';
    return plot === 'filament' ? nm + ' filament' : nm + ' feed';
  }
  // the slot that holds a stage's output transformer: its plate load, or the parafeed coupling after it (E25), or null
  function outputIron(s) { return s && s.couple && W.isPara(s.couple) ? s.couple : s && s.load && s.load.use === 'output-transformer' ? s.load : null; }
  // E25: is the plate load one that carries the valve's current by itself, so that a parafeed transformer may follow it?
  function holdsDC(s, cat) { var m = modOf(s && s.load, cat), l = m && m.model && m.model.load; return !!l && l !== 'transformer'; }
  // why an output transformer cannot go on this coupling, or null
  function notPara(rec, cat, p, brick) {
    if (p.kind !== 'couple' || brick.type !== 'output-transformer') return null;
    if (!rec.stages[p.stage].tube && rec.stages[p.stage].use) return 'The bench has no transformer after a follower yet: a capacitor and a resistor to ground go here.';
    if (!p.output) return 'An output transformer goes at the output, after the last valve.';
    if (p.para) return null;
    return rec.stages[p.stage].load ? 'The plate has a transformer already. One after a capacitor (parafeed) needs a choke, a resistor or a current source on the plate, to carry the valve\'s current.' : 'Give the plate its load first: a choke, a resistor or a current source, to carry the valve\'s current. The transformer then goes after a capacitor (parafeed).';
  }
  // the output transformer's tap follows the load plugged into it (taps carry their own ratio and copper)
  function retap(o) {
    var L = lastValve(o), s = L >= 0 ? o.stages[L] : null, x = outputIron(s);
    if (!x || !o.load || !x.params || !(x.params.taps || []).length) return;
    var z = o.load.ohms, ohm = function (t) { return Number(t.ohms || t.z_ohm || t.id) || null; };
    var best = x.params.taps.filter(ohm).sort(function (a, b) { return Math.abs(Math.log(ohm(a) / z)) - Math.abs(Math.log(ohm(b) / z)); })[0];
    if (best && best.id !== x.params.tap) x.params.tap = best.id;
  }
  function relabel(o) {
    var vs = o.stages.map(function (s, k) { return s.tube || s.socket ? k : -1; }).filter(function (k) { return k >= 0; }), last = vs[vs.length - 1];
    vs.forEach(function (k, n) {
      var s = o.stages[k]; if (s.label && GENERIC.indexOf(s.label) < 0) return;
      s.label = k === last ? (o.type === 'preamp' ? 'Gain stage' : 'Output') : n === 0 && vs.length > 2 ? 'Input stage' : 'Driver';
    });
  }
  // an edit on the DC path lets go of a library design's recorded operating points
  function unanchor(o, key, type) {
    if (!o.game || !o.game.anchored) return;
    if (key === 'source' || key === 'load' || (/^couple\d/.test(key) && type !== 'link')) return;   // a wire passes the plate's DC (E18)
    if (type === 'capacitor' && /^(bias|feed)\d/.test(key)) return;
    o.game.anchored = false;
  }

  // ------------------------------------------------------------------ edits
  /* Put a brick on a plot's stud. brick: a catalogue brick, or a copy with its own v, part, rating.
     Returns { rec } or { error } in words (a brick that does not fit there). */
  /* Where a follower board can stand: { at, last }, before the output valve, or after a line stage's last valve (E28), whose
     output it is then; { error } in words where it cannot. */
  function followerPlace(rec) {
    var L = lastValve(rec), last = W.followable(rec);
    if (L < 0) return { error: 'A follower follows a valve: seat one first.' };
    if (last === L) return { at: L + 1, last: true };
    if (L < 1) return { error: rec.type !== 'preamp' ? 'A follower sits between a driver and the output stage: add a driver first.' : L < rec.stages.length - 1 ? 'This line stage has its follower already.' : 'The transformer is this stage\'s output already: a follower goes after a plate.' };
    return { at: L };
  }
  function madeAt(rec, cat, key) { var p = plotByKey(rec, cat, key); return !!(p && (p.module || p.lab != null)); }
  // the types of part that do the same job on a stud: one takes the other's place
  function rivals(kind, stud, type) {
    // a transformer takes any plate load's place, but a resistor or a choke never a transformer's: that is not what the
    // player with a small part in hand means to do
    var r = kind === 'plate' ? (/transformer/.test(type) ? ['resistor', 'choke', 'output-transformer', 'interstage-transformer'] : ['resistor', 'choke']) : stud === 's1' || stud === 's2' || (kind === 'feed' && stud === 'in') ? ['resistor', 'choke']
          : kind === 'bias' && stud === 'cathode' && type !== 'capacitor' ? ['resistor', 'diode'] : kind === 'screen' && type !== 'resistor' ? ['capacitor', 'reference'] : [type];
    return r.indexOf(type) >= 0 ? r : [type];
  }
  /* A wire on a stage's feed goes to the next stage: to the tap on its output transformer (E19) or, where it has none, to
     the filter node that feeds it, which the two then share. With neither there the wire goes nowhere. */
  function shareable(rec, cat, i) {
    var j = nextValve(rec, i), f = j >= 0 && !W.tapFits(rec, i, cat.reg) ? feedOf(rec, j, cat) : null, m = f && modOf(f, cat);
    return f && !(m && m.model && m.model.kind === 'output-tap') ? j : -1;   // a tap serves the stage right before its transformer
  }
  function noEnd(rec, cat, p, brick) { return p.kind === 'feed' && brick.type === 'link' && !W.tapFits(rec, p.stage, cat.reg) && shareable(rec, cat, p.stage) < 0; }
  /* Would this part undo a plot that works? A finished module (or a supply that stands) turned into parts that make
     nothing: the board does not offer the place. A winding over a lab supply is the start of a real supply, and may. */
  function spoils(rec, cat, key, stud, brick) {
    var p = plotByKey(rec, cat, key);
    if (p && (noEnd(rec, cat, p, brick) || notPara(rec, cat, p, brick))) return true;
    if (p && p.shared != null) return brick.type === 'link';   // any part may take the wire's place; another wire changes nothing
    if (!p || !p.bricks.length || p.kind === 'source' || p.kind === 'load' || p.kind === 'stage' || p.kind === 'new') return false;
    if (!(p.module || p.lab != null) || (p.lab != null && brick.type === 'winding')) return false;
    // E26: a second capacitor on a cathode goes up to the feed, which only helps under a transformer
    if (p.kind === 'bias' && stud === 'cathode' && brick.type === 'capacitor' && p.bricks.some(function (b) { return b.type === 'capacitor'; })) {
      var up = modOf(rec.stages[p.stage].load, cat); if (!up || !up.model || up.model.load !== 'transformer') return true;
    }
    // a capacitor over a straight wire is the start of the other coupling, and may
    if (p.bricks[0].type === 'link' && brick.type === 'capacitor') return false;
    var r = put(rec, cat, key, stud, brick); return !!r.error || !madeAt(r.rec, cat, key);
  }
  // would it take the place of a part already on the stud? the type of the one that goes, or null
  function swaps(rec, cat, key, stud, brick) {
    var p = plotByKey(rec, cat, key), rv = p ? rivals(p.kind, stud, brick.type) : [], old = p && p.bricks.filter(function (b) { return b.stud === stud && rv.indexOf(b.type) >= 0; })[0];
    if (!old || p.lab != null || brick.type === 'board') return null;
    var r = put(rec, cat, key, stud, brick), q = r.rec && plotByKey(r.rec, cat, key);
    return q && q.module && q.bricks.length <= p.bricks.length ? old.type : null;
  }
  // would it have the plot to itself, the one part there now gone? a board for a winding, a resistor for a board
  function clears(rec, cat, key, stud, brick) {
    var p = plotByKey(rec, cat, key); if (!p || p.bricks.length !== 1) return false;
    var r = put(rec, cat, key, stud, brick), q = r.rec && plotByKey(r.rec, cat, key);
    return !!q && q.bricks.length === 1;
  }
  function put(rec, cat, key, stud, brick) {
    var p = plotByKey(rec, cat, key); if (!p) return { error: 'There is no ' + key + ' on this board.' };
    var o = clone(rec), i = stageFromKey(key);
    if (brick.sim === false) return { error: brick.label + ': ' + (brick.why || 'the simulator cannot run it yet') + '.' };
    if (p.kind === 'source') { if (brick.type !== 'source') return { error: 'Only a source plugs in here.' }; o.game = o.game || {}; o.game.source = brick.source; return { rec: o }; }
    if (p.kind === 'load') {
      if (brick.type !== 'load') return { error: 'Only a speaker, headphones or the next amplifier plug in here.' };
      var L = cat.loads[brick.load]; o.game = o.game || {}; o.game.load = L.id; o.load = { ohms: L.ohms, what: L.label };
      o.type = L.kind === 'line' ? 'preamp' : L.kind === 'headphone' ? 'headphone' : 'power';
      retap(o); return { rec: o };
    }
    if (p.kind === 'new' || p.kind === 'stage') {
      if (brick.type === 'board' && p.kind === 'new' && cat.reg[brick.module] && cat.reg[brick.module].game.plot === 'follower') {
        var fw = followerPlace(o); if (fw.error) return { error: fw.error };
        var fs = { label: 'Follower', use: brick.module }, fp = boardSlot(brick.module, brick, cat, null).slot.params; if (fp) fs.params = fp;
        if (fw.last) W.followLast(o, fw.at - 1, fs); else o.stages.splice(fw.at, 0, fs);
        unanchor(o, key, 'board');
        return { rec: derive(o, cat) };
      }
      if (brick.type !== 'valve') return { error: 'Only a valve goes in a socket.' };
      // E17: a brick of n units in parallel (from a set's bag) sets the stage's count; a single valve clears it. A set's
      // valve whose sheet gives no point to rest at brings its designer's point (the stage's, for all its units)
      var units = brick.units > 1 ? Math.round(brick.units) : 1;
      var t = cat.tubes[brick.tube], pt = brick.point ? { va: brick.point.va, ia_mA: brick.point.ia_mA / units } : W.restPoint(t), s, was = null, force = { heaters: true };
      if (p.kind === 'new') { s = { label: 'Stage', socket: true }; o.stages.unshift(s); i = 0; relabel(o); var B = bplusOf(o, cat); if (B) s.feed = B.id; }
      else { s = o.stages[i]; was = s.tube ? cat.tubes[s.tube] : null; }
      var wasUnits = s.parallel > 1 ? Math.round(s.parallel) : 1;
      s.tube = t.id; delete s.socket; if (!was || was.id !== t.id) W.reScreen(s, t);
      if (units > 1) s.parallel = units; else delete s.parallel;
      if (pt && (!was || was.id !== t.id || wasUnits !== units)) { s.va_v = pt.va; s.ia_mA = pt.ia_mA * units; }
      // the heater or filament it needs is wired to what the board already has
      if (isDH(t)) { delete s.heater; if (brick.ret) s.filament = Object.assign(s.filament || {}, { 'return': brick.ret }); } else { delete s.filament; var H = heaterOf(o, cat), lv = heaterLift(o, cat); if (H) s.heater = { feed: H.id }; if (H && lv) s.heater.lift_v = lv; }
      force[i] = true; unanchor(o, key, 'valve');
      return { rec: derive(o, cat, force) };
    }
    if (brick.type === 'lab-supply' || brick.type === 'heater-winding') {
      var ok = C.fits(brick, cat).some(function (f) { return f.plot === p.kind; });
      if (!ok) return { error: brick.label + ' does not go on the ' + p.label + '.' };
      // a lab supply is ideal; a designer's stated rail (from a set's bag) stays the designer's voltage
      // a winding on a filament gives that filament's own voltage (E21), whatever the brick was set to
      var fv = p.kind === 'filament' ? (tubeOf(o, i, cat) || {}).filament : null, wv = fv && fv.v && !brick.bag ? fv.v : brick.v.value;
      setSlot(o, cat, key, brick.type === 'lab-supply' ? (brick.stated ? { v: brick.v.value } : { v: brick.v.value, ideal: true }) : { v: wv, ac: true });
      if (p.kind === 'heater' && brick.v.lift_v != null) setLift(o, cat, Number(brick.v.lift_v) || 0);
      unanchor(o, key, brick.type);
      return { rec: derive(o, cat) };
    }
    var fit = C.fits(brick, cat).some(function (f) { return f.plot === p.kind && f.stud === (brick.type === 'board' ? 'board' : stud); });
    if (!fit) {
      var sl = (p.studs.filter(function (q) { return q.id === stud; })[0] || { label: stud }).label;
      return { error: (brick.label || brick.type) + ' does not go on the ' + sl + ' of ' + p.label + '.' };
    }
    var np = notPara(rec, cat, p, brick); if (np) return { error: np };
    if (noEnd(rec, cat, p, brick)) return { error: 'A wire here goes to the next stage: to the tap on its output transformer, or to the dropper that feeds it. Put one of those in first.' };
    if (p.kind === 'feed' && brick.type === 'link' && !W.tapFits(rec, i, cat.reg)) {
      var own = feedOf(o, i, cat), to = feedOf(o, shareable(rec, cat, i), cat);
      if (own && own.id !== to.id) unlink(o, own);
      o.stages[i].feed = to.id; unanchor(o, key, 'link');
      return { rec: derive(o, cat) };
    }
    if (p.shared != null) unshare(o, i, cat);   // a part in the wire's place: the stage gets a feed of its own
    var nb = { slot: null, type: brick.type, stud: brick.type === 'board' ? 'board' : stud, v: clone(brick.v || {}), part: brick.part || null, rating: brick.rating != null ? brick.rating : null };
    if (brick.module) nb.module = brick.module;
    // the shelf's transformer comes wound for the load that is plugged in: speaker, headphones or line (a mission's bag keeps its own)
    if (brick.type === 'output-transformer' && brick.generic) nb.v = C.optParams(!brick.bag && o.type !== 'power' && nb.v.set === 'speaker' ? Object.assign(nb.v, { set: o.type === 'preamp' ? 'line' : 'headphone' }) : brick.v, o.load ? o.load.ohms : null);
    if (brick.type === 'input-transformer' && brick.generic) nb.v = C.stepParams(nb.v);
    // a part joins what is there (a stated rail gives way to it)
    // a board takes the plot alone, and so does a straight wire: nothing else belongs between that plate and that grid
    var wire = p.bricks.some(function (b) { return b.type === 'link'; }), loose = p.bricks.filter(function (b) { return b.type !== 'board' && b.type !== 'link'; });
    // E26: a second capacitor on a cathode takes the way the first one leaves, up to the feed or down to ground, and a third
    // the place of the one to ground; the recipe wants the one to ground first
    var ck = p.kind === 'bias' && nb.stud === 'cathode' && nb.type === 'capacitor' ? loose.filter(function (b) { return b.stud === 'cathode' && b.type === 'capacitor'; }) : [], up = ck.filter(function (b) { return (b.v || {}).to === 'feed'; })[0];
    if (up) { delete nb.v.to; loose = loose.filter(function (b) { return ck.indexOf(b) < 0; }); } else if (ck.length) nb.v.to = 'feed';
    var bricks = brick.type === 'board' || brick.type === 'link' || p.lab != null ? [nb] : loose.concat(up ? [nb, up] : [nb]);
    unanchor(o, key, wire ? 'link' : brick.type);
    var joined = writeBricks(clone(o), cat, key, bricks), rv = rivals(p.kind, nb.stud, brick.type);
    // where joining makes nothing, a part of the same job already on the stud gives way: a resistor for a resistor, a
    // choke for a filter resistor, one plate load for another
    if (brick.type !== 'board' && p.lab == null && !madeAt(joined, cat, key) && loose.some(function (b) { return b.stud === nb.stud && rv.indexOf(b.type) >= 0; })) {
      var swapped = writeBricks(clone(o), cat, key, loose.filter(function (b) { return !(b.stud === nb.stud && rv.indexOf(b.type) >= 0); }).concat([nb]));
      if (madeAt(swapped, cat, key)) joined = swapped;
    }
    o = joined;
    if (brick.type === 'output-transformer') retap(o);
    return { rec: o };
  }
  // take the n-th brick off a plot (a valve leaves its socket empty; an empty stage that is not the last goes)
  function remove(rec, cat, key, n) {
    var p = plotByKey(rec, cat, key); if (!p) return { error: 'There is no ' + key + ' on this board.' };
    var o = clone(rec), i = stageFromKey(key);
    if (p.kind === 'source' || p.kind === 'load') { if (o.game) delete o.game[p.kind]; return { rec: o }; }
    unanchor(o, key, p.bricks[n] ? p.bricks[n].type : null);
    if (p.shared != null) { unshare(o, i, cat); return { rec: derive(o, cat) }; }
    if (p.kind === 'follower') { W.unfollow(o, i); return { rec: derive(o, cat) }; }
    if (p.kind === 'stage') {
      var s = o.stages[i], was = s.tube ? cat.tubes[s.tube] : null;
      if (!s.bias && !s.load && !s.couple && o.stages.length > 1) { o.stages.splice(i, 1); relabel(o); }
      else { delete s.tube; s.socket = true; delete s.va_v; delete s.ia_mA; }
      return { rec: derive(o, cat, { heaters: !!(was && !isDH(was)) }) };
    }
    if (p.lab != null || (p.kind === 'heater' && p.bricks[0] && p.bricks[0].type === 'heater-winding')) { setSlot(o, cat, key, null); return { rec: derive(o, cat) }; }
    return { rec: writeBricks(o, cat, key, p.bricks.filter(function (b, k) { return k !== n; })) };
  }
  // change the n-th brick of a plot: { v: { field: value }, rating, part }
  function change(rec, cat, key, n, ch) {
    var p = plotByKey(rec, cat, key); if (!p || !p.bricks[n]) return { error: 'There is nothing there to change.' };
    var o = clone(rec), b = clone(p.bricks[n]);
    if (p.kind === 'source' || p.kind === 'load' || p.kind === 'stage' || p.shared != null) return { error: 'Swap it for another instead.' };
    if (p.lab != null || b.type === 'heater-winding') {
      var x = supplyFor(o, cat, key), v = ch.v && ch.v.value;
      if (v != null && v !== x.v) { x.v = v; unanchor(o, key, b.type); }
      if (ch.v && ch.v.lift_v != null && p.kind === 'heater') setLift(o, cat, Number(ch.v.lift_v) || 0);
      return { rec: o };
    }
    var moved = false, was = b.v && b.v.ratio;
    if (ch.part && ch.part !== b.part && ch.v && b.type === 'output-transformer') ['taps', 'tap', 'zp_ohm', 'set'].forEach(function (k) { delete b.v[k]; });   // another transformer has windings of its own
    if (ch.v) Object.keys(ch.v).forEach(function (k) { if (JSON.stringify(b.v[k]) !== JSON.stringify(ch.v[k])) moved = true; b.v[k] = ch.v[k]; });
    if (b.type === 'output-transformer' && ch.v && (ch.v.zp_ohm != null || ch.v.set != null) && moved) {
      // one wound to a ratio becomes the shelf's: the primary it had, near enough, and taps for what is plugged in
      var back = b.v.to, z0 = o.load ? o.load.ohms : null, t0 = (b.v.taps || []).filter(function (t) { return t.id === b.v.tap; })[0] || b.v;
      if (b.v.zp_ohm == null) { var zp0 = t0.ratio * t0.ratio * (Number(t0.ohms || t0.id) || z0 || 8); b.v.zp_ohm = cat.types[b.type].fields[0].choices.slice().sort(function (x, y) { return Math.abs(Math.log(x / zp0)) - Math.abs(Math.log(y / zp0)); })[0]; }
      if (b.v.set == null) b.v.set = o.type === 'preamp' ? 'line' : o.type === 'headphone' ? 'headphone' : 'speaker';
      b.v = C.optParams(b.v, z0); if (back) b.v.to = back;
    }
    // E34: an input transformer wired for another ratio: the same part, its primaries joined another way, where it has that one
    var stays = ['to', 'rz_ohm', 'cz_pF'];
    if (b.type === 'input-transformer' && ch.v && ch.v.ratio != null && Number(ch.v.ratio) !== was && !('part' in ch)) {
      var own = b.part && cat.parts[b.part] && cat.parts[b.part].brick, way = ((own && own.ways) || []).filter(function (w) { return w.ratio === Number(ch.v.ratio); })[0];
      b.v = way ? Object.assign({}, b.v, way) : C.stepParams(b.v); if (way) stays.push('ratio');
    }
    if ('rating' in ch) b.rating = ch.rating;
    if ('part' in ch) b.part = ch.part;
    // a named part keeps its own values: a changed value makes it a generic part again (where it is wired to is not one of them)
    else if (moved && b.part && Object.keys(ch.v).some(function (k) { return stays.indexOf(k) < 0; })) b.part = null;
    if (moved) unanchor(o, key, b.type);
    var bricks = p.bricks.slice(); bricks[n] = b;
    if (b.type === 'diode') bricks = bricks.map(function (q) { return q.type === 'diode' ? Object.assign({}, q, { v: clone(b.v) }) : q; });   // a string of diodes is all of one kind
    return { rec: writeBricks(o, cat, key, bricks) };
  }

  // ------------------------------------------------------------------ the engineer's report
  /* A plot begun and not finished: the one part it wants next, and what that part does there, in plain words. Of the
     modules it could become the one with the fewest parts still missing; its first missing part is the next. */
  var WANTS = {
    'bplus.ac': 'The high-voltage supply needs its power transformer: everything else in it comes after that.',
    'bplus.rect': 'The high-voltage supply needs a rectifier after its transformer: it turns the alternating current into direct.',
    'bplus.c1': 'The high-voltage supply needs its first capacitor, after the rectifier: it fills in between the pulses.',
    'bplus.s1': 'The high-voltage supply needs a choke or a resistor after its first capacitor, to hold back the ripple.',
    'bplus.c2': 'The high-voltage supply needs a capacitor after the choke or resistor: it takes away what ripple is left.',
    'bplus.s2': 'The high-voltage supply needs a second choke or resistor between its last two capacitors.',
    'bplus.c3': 'The high-voltage supply needs one more capacitor at its end.',
    'bias-supply.ac': 'The bias supply needs its own small transformer to start from.', 'bias-supply.rect': 'The bias supply needs a rectifier after its transformer.',
    'bias-supply.c1': 'The bias supply needs its first capacitor, after the rectifier.', 'bias-supply.s1': 'The bias supply needs a resistor after its first capacitor.',
    'bias-supply.c2': 'The bias supply needs a capacitor after that resistor.', 'bias-supply.s2': 'The bias supply needs a second resistor.', 'bias-supply.c3': 'The bias supply needs one more capacitor at its end.',
    'feed.in': 'What stands on %s\'s own supply does nothing by itself: it wants a resistor or a choke in front of it. Or take it off.',
    'feed.out': '%s\'s own supply wants a capacitor after its resistor or choke, to ground.',
    'bias.cathode': 'The capacitor at %s\'s cathode wants a resistor beside it: the resistor sets the valve\'s current.',
    'bias.return': '%s\'s bias wants a resistor in its filament\'s return.', 'bias.grid': '%s wants a bias control at its grid.',
    'couple.in': 'The resistor on the next grid wants a capacitor in front of it, to bring the music over from the plate.',
    'couple.grid': 'The capacitor to the next grid wants a resistor after it, from that grid to ground.',
    'couple.grid.output-transformer': 'The capacitor at the output wants an output transformer after it, to hand the music to the load.',
    'couple.grid.resistor.out': 'The capacitor at the output wants a resistor after it, to ground.',
    'screen.screen.resistor': '%s\'s screen wants the resistor that feeds it.',
    'screen.screen.capacitor': '%s\'s screen has its resistor and wants a capacitor beside it, to hold it still.',
    'screen.screen.reference': '%s\'s screen has its resistor and wants something to hold it still: a gas tube or a zener.',
    'plate.plate.top-valve': '%s\'s plate load is not finished: the resistor wants a second valve on top of it.',
    'plate.plate': '%s\'s plate load is not finished: the upper valve wants the resistor under it.'
  };
  function unfinished(p, name) {
    var by = {}, best = null; p.ghosts.forEach(function (x) { (by[x.module] = by[x.module] || []).push(x); });
    Object.keys(by).forEach(function (m) { if (!best || by[m].length < best.length) best = by[m]; });
    if (!best) return { text: p.label + ': these parts do not work together. Take one of them off.', step: null };
    // a choke before a resistor where either will do: it holds back more and drops less
    var x = best[0], choke = p.ghosts.some(function (q) { return q.stud === x.stud && q.brick === 'choke' && by[q.module].length === best.length; }), k = p.kind + '.' + x.stud, w = (p.output && WANTS[k + '.' + x.brick + '.out']) || WANTS[k + '.' + x.brick] || WANTS[k];
    return { text: w ? cap(w.replace('%s', name)) : p.label + ' wants ' + (/^[aeiou]/.test(x.brick) ? 'an ' : 'a ') + x.brick.replace(/-/g, ' ') + ' next.', step: { key: p.key, stud: x.stud, type: choke && p.kind === 'bplus' ? 'choke' : x.brick } };
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  /* What stops the build from switching on (block), and what deserves a look (note), plot by plot, in words:
     [{ key, level, text, step }]. No block means the build can switch on. step: the part that would settle a block and
     where it goes, { key, stud, type } (module, for a board), where one part would. */
  function report(rec, cat) {
    var out = [], st = rec.stages || [], plots = project(rec, cat), L = lastValve(rec), g = rec.game || {};
    function add(key, level, text, step) { out.push({ key: key, level: level, text: text, step: step ? { key: step.key || key, stud: step.stud, type: step.type, module: step.module || null } : null }); }
    if (!st.some(function (s) { return s.tube; })) add(L >= 0 ? 'stage' + L : 'new', 'block', 'Seat a valve in the socket.', { stud: 'valve', type: 'valve' });
    plots.forEach(function (p) {
      p.bricks.forEach(function (b) {
        if (b.retired && b.type !== 'valve') add(p.key, 'block', p.label + ': the ' + b.module + ' is retired, no longer in the library. Take it off and build this part again.');
      });
      if (!p.draft) return;
      var tp = p.stage != null ? tubeOf(rec, p.stage, cat) : null, u = unfinished(p, tp ? 'the ' + short(tp.name) : p.stage != null ? 'this stage' : p.label); add(p.key, 'block', u.text, u.step);
    });
    st.forEach(function (s, i) {
      if (s.use && !s.tube) { followed(rec, i, cat, add); return; }
      var t = tubeOf(rec, i, cat), nm = t ? 'The ' + short(t.name) : s.label || 'Stage ' + (i + 1);
      if (!t) {
        if (s.tube) add('stage' + i, 'block', 'The ' + s.tube + ' is retired, no longer in the library. Seat another valve in its socket.');
        else if (st.some(function (q) { return q.tube; })) add('stage' + i, 'block', (s.label || 'This stage') + ' has an empty socket.');
        return;
      }
      // E30: a pentode's screen with no parts of its own is held where its sheet has it, which no amplifier does by itself
      var tp = tubeOf(rec, i, cat); if (isPentode(tp) && !(s.screen && (s.screen.use || s.screen.draft))) add('screen' + i, 'note', 'The bench holds the ' + short(tp.name) + '\'s screen at its sheet\'s ' + sig(tp.model.vg2) + ' V. In an amplifier a resistor from the supply feeds it, and a capacitor or a regulator tube holds it still.');
      if (!s.bias) add('bias' + i, 'block', nm + ' has no bias: it would draw current until it failed. Put a resistor on its cathode.', { stud: 'cathode', type: 'resistor' });
      // E23: a valve with a wire for a plate load gives its signal from the cathode, which has to be free to move
      if (W.isFollower(s) && s.bias && s.bias.use) {
        var fc = modOf(s.bias, cat), fk = fc && fc.model && fc.model.cathode;
        if (fk === 'bypassed') add('bias' + i, 'block', nm + ' gives its signal from the cathode, and the capacitor there shorts it to ground: take the capacitor off.');
        else if (fk !== 'unbypassed') add('bias' + i, 'block', nm + ' gives its signal from the cathode, so the cathode needs a resistor to ground to move on.');
      }
      if (!s.load) add('plate' + i, 'block', nm + ' has no plate load' + (i === L && rec.type !== 'preamp' ? ': an output transformer.' : ': a resistor, a choke or a current source.'), { stud: 'plate', type: i === L && rec.type !== 'preamp' ? 'output-transformer' : 'resistor' });
      // a resistor there is most likely a plate load by mistake; a choke or a current source is the start of a parafeed output (E25)
      else if (i === L && rec.type !== 'preamp' && s.load.use && !outputIron(s) && !(s.couple && s.couple.draft)) {
        var z8 = rec.load ? rec.load.ohms + ' Ω' : 'the load', ld8 = (cat.reg[s.load.use].model || {}).load;
        if (ld8 === 'resistor') add('plate' + i, 'block', 'The output stage needs an output transformer to drive ' + z8 + '.', { stud: 'plate', type: 'output-transformer' });
        else add('couple' + i, 'block', 'The output stage needs an output transformer to drive ' + z8 + ': after a capacitor here (parafeed), or on the plate itself.');
      }
      if (i === L && W.isPara(s.couple) && s.load && s.load.use && !holdsDC(s, cat)) add('couple' + i, 'block', 'Two output transformers, one on the plate and one after the capacitor: take one of them off.');
      else if (i === L && W.isPara(s.couple)) paraFit(rec, i, cat, add);
      rides(rec, i, cat, add);
      var lm = s.load && cat.reg[s.load.use], spans = lm && lm.game && lm.game.spans;
      if (i < L && !(spans && spans.indexOf('couple') >= 0) && !s.couple) add('couple' + i, 'block', nm + '\'s plate is not joined to the next grid: a coupling capacitor and a grid leak, a straight wire, or an interstage transformer.', { stud: 'in', type: 'capacitor' });
      if (isWired(s, cat)) wired(rec, i, cat, add);
      var fd = feedOf(rec, i, cat), fm = modOf(fd, cat);
      if (fm && fm.model && fm.model.kind === 'output-tap' && !W.tapFits(rec, i, cat.reg)) add('feed' + i, 'block', nm + ' hangs from the next stage\'s output transformer, and that stage has none. Give it one, or feed this stage from the B+.');
      if (!s.feed && !(plots.some(function (q) { return q.key === 'bplus' && q.draft; }))) add('feed' + i, 'block', nm + ' has no high voltage yet. A lab supply is the quickest, and it plays at once; a real one can take its place later.', { key: 'bplus', stud: 'board', type: 'lab-supply' });
      if (isDH(t) && !filOf(rec, i)) add('fil' + i, 'block', nm + '\'s filament has no supply: put a filament board on it, or an AC winding.', { stud: 'board', type: 'board', module: 'coleman-filament-regulator' });
      var fw = isDH(t) ? filOf(rec, i) : null;
      if (fw && fw.ac && s.bias && s.bias.use === 'filament-bias') add('bias' + i, 'block', nm + '\'s bias comes from the filament\'s own current through a resistor, which has to be DC: put a filament board there, or a resistor on its cathode.');
      else if (fw && fw.ac) add('fil' + i, 'note', nm + '\'s filament is on AC, with a hum pot across it set for the least hum. What is left the bench works out: twice the mains frequency, from the valve\'s own curves.');
      // E27: a filament on plain DC keeps its ripple: the pot takes it out of the signal, where there is one
      var fx = fw && modOf(fw, cat);
      if (fx && fx.model && fx.model.kind === 'filament-crc') {
        var fp = Ms.paramsFor(fx, fw.params || {}), fr = Ms.filamentOf(fx, fp), mv = sig(1000 * fr.reg.ripple, 2), loop = s.bias && (modOf(s.bias, cat) || { model: {} }).model.cathode, inR = loop === 'filament-bias' || loop === 'diodes';
        add('fil' + i, 'note', nm + '\'s filament keeps ' + mv + ' mV of ripple with no regulator' + (inR ? ', and the bias in its return puts more of it on the cathode: this supply wants a cathode resistor and a hum pot.' : fr.pot ? '. The hum pot across it is set where that drops out of the signal.' : ', and about half of it is in the signal: set a hum pot across the filament.'));
      }
      if (!isDH(t) && !(s.heater && s.heater.feed)) add('heater', 'block', nm + '\'s heater has no supply: a heater winding or a heater board.', { stud: 'ac', type: 'heater-winding' });
      if (s.bias && s.bias.use === 'fixed-bias' && !s.bias.feed) add('bias-supply', 'block', 'Fixed bias needs a negative supply: build the bias supply, from its winding on.', { key: 'bias-supply', stud: 'ac', type: 'winding' });
    });
    var BF = biasFeedOf(rec, cat); if (BF && !BF.from) add('bias-supply', 'block', 'The bias regulator has nothing to run from: build the bias supply.');
    if (!rec.input) add('input', 'block', 'The first grid needs a path to ground: a volume control, or a resistor.', { stud: 'in', type: 'pot' });
    if (!g.load) add('load', 'block', 'Nothing is plugged in at the output: a speaker, headphones or the next amplifier.');
    // an output transformer's nearest tap far from the load: the valve sees a different load than the transformer was wound for
    var os = L >= 0 ? st[L] : null, ox = outputIron(os), op = ox && ox.params;
    if (op && op.taps && op.taps.length && rec.load && rec.load.ohms && rec.type !== 'preamp') {   // a line input of tens of kilohms is a light load on any winding, and meant to be
      var tp = op.taps.filter(function (q) { return q.id === op.tap; })[0] || op.taps[0], tz = Number(tp.ohms || tp.z_ohm || tp.id);
      if (tz && Math.abs(Math.log(rec.load.ohms / tz)) > Math.log(2)) {
        var zp = tp.ratio ? tp.ratio * tp.ratio * rec.load.ohms : null;
        add((ox === os.load ? 'plate' : 'couple') + L, 'note', 'The output transformer\'s nearest tap is ' + tz + ' Ω, into ' + rec.load.ohms + ' Ω' + (zp ? ': the valve sees about ' + (zp >= 1000 ? sig(zp / 1000, 2) + ' kΩ' : Math.round(zp) + ' Ω') : '') + '.');
      }
    }
    var B = bplusOf(rec, cat); if (B && B.ideal) add('bplus', 'note', 'The lab supply is ideal: no ripple, no sag and no switch-on peak.');
    var H = heaterOf(rec, cat); if (H && H.ac) add('heater', 'note', 'Heaters on an AC winding: their hum is not modelled.');
    if (g.anchored) add('stage' + Math.max(L, 0), 'note', 'This build runs at the designer\'s recorded operating points until you change a part on the DC path.');
    return out;
  }
  /* E20, E26: a cathode's capacitor up to the feed, alone or beside one to ground. left: the feed's ripple the stage hands on,
     against the same capacitance all to ground (under an output or interstage transformer); need: the capacitor to ground
     that would cancel it, μ times the one up. Null where there is none. */
  function rideOf(rec, i, cat) {
    var s = rec.stages[i], t = s && tubeOf(rec, i, cat), m = s && modOf(s.bias, cat), l = s && modOf(s.load, cat);
    if (!t || !l || !l.model || !m || !m.model || m.model.cathode !== 'bypassed') return null;
    var p = Ms.paramsFor(m, s.bias.params || {}), feed = p.c_to === 'feed', up = (feed ? p.c_uF : 0) + (p.c_up_uF > 0 ? p.c_up_uF : 0), down = feed ? 0 : p.c_uF, iron = l.model.load === 'transformer';
    var q = up > 0 ? W.slopesAt(t, s.va_v, (s.ia_mA || 0) / 1000) : null; if (!q || !(q.mu > 0)) return null;
    return { name: short(t.name), up: up, down: down, iron: iron, left: iron ? Math.abs(1 - (q.mu + 1) * up / (up + down)) : null, need: iron ? sig(q.mu * up, 2) : null };
  }
  function rides(rec, i, cat, add) {
    var x = rideOf(rec, i, cat); if (!x) return;
    if (!x.iron) add('bias' + i, 'note', 'The capacitor from the ' + x.name + '\'s cathode up to its feed lets the supply\'s ripple in there. With no transformer on the plate it belongs to ground.');
    else if (!x.down) add('bias' + i, 'note', 'The ' + x.name + '\'s cathode capacitor goes up to the feed, and the feed\'s ripple comes in with it, about ' + sig(x.left, 2) + ' times what one to ground lets through' + (x.need <= 470 ? '. A second capacitor to ground of about ' + x.need + ' µF, the valve\'s μ times the first, would cancel it.' : ': that feed has to be very clean.'));
    else if (x.left >= 0.25) add('bias' + i, 'note', 'The two capacitors on the ' + x.name + '\'s cathode ' + (x.left > 1.15 ? 'let ' + sig(x.left, 2) + ' times the supply\'s hum through' : x.left > 0.9 ? 'leave the supply\'s hum as it was' : 'take away only part of the supply\'s hum') + '. About ' + x.need + ' µF to ground, the valve\'s μ times the one up to the feed, would cancel it.');
  }
  /* E25: does the parafeed capacitor suit its transformer? A note where the bass falls away early or stands up in a tall
     hump before it falls, with one that does better. */
  function paraFit(rec, i, cat, add) {
    var s = rec.stages[i], p = Object.assign({}, Ms.defaults(cat.reg[s.couple.use]), s.couple.params || {}), A = W.paraAdvice(s, p, rec.load && rec.load.ohms, cat.tubes);
    if (!A || !A.uF || !(A.f3 > 30 || A.db > 3)) return;
    add('couple' + i, 'note', 'With ' + sig(p.c_uF, 2) + ' µF into this transformer the bass ' + (A.db > 3 ? 'stands up about ' + sig(A.db, 2) + ' dB near ' + sig(A.hz, 2) + ' Hz before it falls' : 'falls away below about ' + sig(A.f3, 2) + ' Hz') + '. About ' + sig(A.uF, 2) + ' µF suits it better.');
  }
  /* E28: a follower at the output: its gate straight on the plate, its capacitor after it. The other way round the gate sits at
     0 V, and with no negative supply the output has nowhere to swing down to. Between two valves it is the capacitor first. */
  function followed(rec, i, cat, add) {
    var s = rec.stages[i], pr = rec.stages[i - 1], end = i === rec.stages.length - 1, c = modOf(s.couple, cat);
    if (!pr || !pr.tube) return;
    if (end && !isWired(pr, cat)) add('couple' + (i - 1), 'block', 'A follower at the output has its gate on the plate itself, by a straight wire. Behind a capacitor it sits at 0 V, with no negative supply to swing down to.');
    if (end && !(c && c.model && c.model.kind === 'coupling-cap') && !(s.couple && s.couple.draft)) add('couple' + i, 'block', 'The follower\'s output sits at about the plate\'s voltage: a capacitor and a resistor to ground go after it.');
    if (!end && isWired(pr, cat)) add('couple' + (i - 1), 'block', 'A straight wire here puts the plate\'s voltage on the grid behind the follower: use a capacitor and a grid leak.');
  }
  // E18: is this stage's plate wired straight to what follows?
  function isWired(s, cat) { var m = modOf(s && s.couple, cat); return !!(m && m.model && m.model.kind === 'direct'); }
  /* What a straight wire asks of the stage after it: its grid sits at the plate's voltage, so its cathode has to ride up
     on a resistor that drops that and its own bias. */
  function wired(rec, i, cat, add) {
    var nx = rec.stages[i + 1], t = tubeOf(rec, i, cat), u = nx ? tubeOf(rec, i + 1, cat) : null;
    if (!nx) { add('couple' + i, 'block', 'A straight wire at the output puts the plate\'s high voltage on the next amplifier. Use a capacitor and a grid leak there.'); return; }
    if (!u || !nx.bias || !nx.bias.use) return;
    var m = cat.reg[nx.bias.use], c = m && m.model && m.model.cathode, nm = 'The ' + short(u.name);
    if (c === 'fixed') { add('bias' + (i + 1), 'block', nm + '\'s grid is wired to the ' + short(t.name) + '\'s plate, far above 0 V: fixed bias cannot hold it there. Give its cathode a resistor to ride up on.'); return; }
    if (c !== 'bypassed' && c !== 'unbypassed') return;
    var lift = W.liftOf(rec, i + 1, cat.tubes), q = W.slopesAt(u, nx.va_v, (nx.ia_mA || 0) / 1000), r = nx.bias.params && nx.bias.params.r_ohm;
    if (!(lift > 0) || !q || !(nx.ia_mA > 0) || !r) return;
    var need = (lift + Math.abs(q.vg)) / (nx.ia_mA / 1000);
    if (r < need / 1.3) add('bias' + (i + 1), 'note', nm + '\'s grid sits at the plate before it, about ' + Math.round(lift) + ' V, and its cathode rides above that: a resistor near ' + sig(need / 1000, 2) + ' kΩ gives it ' + sig(nx.ia_mA, 2) + ' mA.');
  }
  function ready(rec, cat) { return !report(rec, cat).some(function (x) { return x.level === 'block'; }); }

  return { blank: blank, open: open, project: project, plotByKey: plotByKey, put: put, spoils: spoils, swaps: swaps, clears: clears, remove: remove, change: change, report: report, ready: ready, rideOf: rideOf, followerPlace: followerPlace,
           derive: derive, bplusOf: bplusOf, feedOf: feedOf, heaterOf: heaterOf, filOf: filOf, biasSupplyOf: biasSupplyOf, biasFeedOf: biasFeedOf,
           plotOfSupply: plotOfSupply, relabel: relabel, sharesFeed: sharesFeed };
});
