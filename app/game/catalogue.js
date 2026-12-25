/* SET amp designs: the Workshop's bricks and recipes (GAME.md sections 7 and 8).
   Every brick comes from the data, and nothing here names a part: valves from the tubes with a fitted model; generic
   parts from data/game/components.json; named parts from a part's own "brick" block, whose values are those the
   design named there records (with its sources and assumptions); rectifiers from every part with a rectifier law;
   boards from the modules whose game block is a board; sources and loads from components.json.
   Recipes are the modules' own game blocks: slots on named studs of one plot, each slot one brick filling params.
   bricksOf() lays a record's slot out as bricks, paramsOf() turns bricks back into params, match() finds the module
   that a plot's bricks make, exactly, and the ones they could still become (ghost studs).
   In the browser window.Catalogue (after work.js and data.js); in Node require('./catalogue.js'). Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../work.js'), require('../modules.js'));
  else root.Catalogue = factory(root.Work, root.Modules);
})(typeof self !== 'undefined' ? self : this, function (W, Ms) {
  'use strict';

  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function short(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  function sig(v, n) { return Number(Number(v).toPrecision(n || 3)); }
  function by(list) { var o = {}; (list || []).forEach(function (x) { o[x.id] = x; }); return o; }

  // the studs of each plot, in the order the board draws them (GAME.md section 5)
  var PLOTS = {
    input: ['in', 'step'], bias: ['cathode', 'return', 'grid'], plate: ['plate'], screen: ['screen'], couple: ['in', 'grid'], follower: ['board'],
    feed: ['in', 'out', 'board'], bplus: ['ac', 'rect', 'c1', 's1', 'c2', 's2', 'c3'], 'bias-supply': ['ac', 'rect', 'c1', 's1', 'c2', 's2', 'c3'],
    'bias-feed': ['board'], filament: ['board', 'ac'], heater: ['board', 'ac']
  };

  // ------------------------------------------------------------------ recipes
  function recipe(m) { return m && m.game ? m.game : null; }
  function slotTypes(s) { return Array.isArray(s.brick) ? s.brick : [s.brick]; }
  // can this named part be this type of brick? Its own, or another it is also wired as (an LL1660 as a line output or an interstage)
  function partIs(p, type) { return !!(p && p.brick && (p.brick.type === type || (p.brick.also || []).some(function (a) { return a.type === type; }))); }
  function studOf(g, s) { return g.shape === 'board' ? 'board' : s.stud; }
  // a slot of a recipe whose params use this brick field, for a brick type
  function boardDials(m) {
    var g = recipe(m), der = (g && g.derive) || {};
    return (m.params || []).filter(function (p) { return der[p.id] == null; }).map(function (p) { return p.id; });
  }

  /* A record's slot ({ use, params, part, parts, ratings } or { draft: { bricks } }) as bricks:
     [{ slot, type, stud, v: { field: value }, part, rating, n (repeat count) }]. */
  function bricksOf(x, reg, partsBank) {
    if (!x) return [];
    if (x.draft) return clone(x.draft.bricks || []);
    var m = x.use && reg[x.use], g = recipe(m); if (!g) return [];
    var p = Ms.paramsFor(m, x.params || {}), out = [];
    if (g.shape === 'board') {
      var v = {}; boardDials(m).forEach(function (k) { v[k] = p[k]; });
      // a value the board would work out from the valve, set otherwise by the designer (an 01A's filament run at 200 mA): it rides on the brick
      Object.keys(g.derive || {}).forEach(function (k) { if (x.params && x.params[k] != null) v[k] = x.params[k]; });
      return [{ slot: m.id, type: 'board', module: m.id, stud: 'board', v: v, part: x.part || null, rating: null }];
    }
    var sections = g.sections ? Number(p[g.sections]) || 1 : null, partUsed = false;
    g.slots.forEach(function (s) {
      if (s.section && sections != null && s.section > sections) return;
      var type = slotTypes(s)[0], v = {};
      // a quiet param rides on the brick only when it is not the usual one (a bypass capacitor to the feed, not to ground)
      Object.keys(s.params || {}).forEach(function (param) { if ((s.quiet || []).indexOf(param) >= 0 && p[param] === Ms.defaults(m)[param]) return; v[s.params[param]] = p[param]; });
      // a part the module can do without (the resistor to ground after a dropper): there only when it has a value
      if (s.optional && Object.keys(s.params || {}).every(function (k) { return !(p[k] > 0); })) return;
      Object.keys(s.fixed || {}).forEach(function (k) { v[k] = s.fixed[k]; });   // what this place makes of the part (the second capacitor on a cathode goes up to the feed)
      var part = (x.parts && x.parts[s.id]) || null;
      // a slot's single part goes to the first brick of the part's own type
      if (!part && x.part && !partUsed && partsBank && partIs(partsBank[x.part], type)) { part = x.part; partUsed = true; }
      var rating = x.ratings && x.ratings[s.id] != null ? x.ratings[s.id] : null;
      if (s.repeat) {
        var n = Math.max(s.repeat[0], Math.min(s.repeat[1], Number(p[s.count]) || s.repeat[0]));
        // what every one of them has alike (a bias diode's drop): the design's own, or the module's
        Object.keys(s.params || {}).forEach(function (k) { var q = p[k] != null ? p[k] : m.model[k]; if (q != null) v[s.params[k]] = q; else delete v[s.params[k]]; });
        for (var i = 0; i < n; i++) out.push({ slot: s.id, type: type, stud: s.stud, v: clone(v), part: i === 0 ? part : null, rating: rating });
      } else {
        // the record keeps a transformer's windings; the shelf's own is still known by its primary and its set of taps
        var iron = type === 'output-transformer' && !part ? shelfIron(v) : null; if (iron) { v.zp_ohm = iron.zp_ohm; v.set = iron.set; }
        out.push({ slot: s.id, type: type, stud: s.stud, v: v, part: part, rating: rating });
      }
    });
    return out;
  }

  /* Bricks to the module they make on a plot. An exact match fills every slot it needs (a ladder: every slot of the
     sections it has, and the sections in order) with nothing left over; a brick fits a slot by stud and type.
     Returns { exact: { module, assign: { slotId: [bricks] } } | null, could: [{ module, missing: [slots] }] }. */
  function match(plot, bricks, reg, opts) {
    opts = opts || {};
    var exact = [], could = [];
    Object.keys(reg).sort().forEach(function (id) {
      var m = reg[id], g = recipe(m); if (!g || g.plot !== plot) return;
      // a module that needs a stud this plot does not offer (filament bias on a valve with no filament return) is out
      if (opts.studs && g.shape !== 'board' && g.slots.some(function (s) { return opts.studs.indexOf(s.stud) < 0; })) return;
      if (g.shape === 'board') {
        if (bricks.length === 1 && bricks[0].type === 'board' && bricks[0].module === id) exact.push({ module: id, assign: {} });
        else if (!bricks.length) could.push({ module: id, missing: [{ id: id, stud: 'board', brick: 'board', module: id }] });
        return;
      }
      if (bricks.some(function (b) { return b.type === 'board'; })) return;
      var assign = {}, left = [];
      bricks.forEach(function (b) {
        var s = g.slots.filter(function (q) {
          if (q.stud !== b.stud || slotTypes(q).indexOf(b.type) < 0) return false;
          if (q.repeat) return (assign[q.id] || []).length < q.repeat[1];
          return !assign[q.id];
        })[0];
        if (s) (assign[s.id] = assign[s.id] || []).push(b); else left.push(b);
      });
      if (left.length) return;
      var top = 0; g.slots.forEach(function (s) { if (assign[s.id] && s.section) top = Math.max(top, s.section); });
      if (g.sections && !top) top = 1;
      var missing = g.slots.filter(function (s) {
        if (assign[s.id]) return false;
        if ((s.section && s.section > top) || s.optional) return false;
        return !(s.repeat && s.repeat[0] === 0);
      });
      if (!missing.length) exact.push({ module: id, assign: assign, sections: top || null });
      else could.push({ module: id, missing: missing });
    });
    return { exact: exact[0] || null, ambiguous: exact.length > 1 ? exact.map(function (x) { return x.module; }) : null, could: could };
  }

  /* Bricks to a slot of the record: { use, params, parts, ratings }. base is the slot it replaces: when the module stays
     the same, everything the board does not draw (params the bricks do not set, the designer's text, notes, assumed
     flags, a part named singly) carries over as it was. A param equal to the module's own default is left out unless the
     slot it replaces wrote it, so a record keeps its shape through any number of edits. */
  var STRUCT = ['use', 'params', 'parts', 'part', 'ratings', 'draft'];
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function trimDefaults(m, p, had) {
    // a param the module marks required has no default that fits every design: a value on the board is always written
    var def = Ms.defaults(m), req = (m.params || []).filter(function (q) { return q.required; }).map(function (q) { return q.id; });
    Object.keys(p).forEach(function (k) { if (had.indexOf(k) < 0 && req.indexOf(k) < 0 && def[k] !== undefined && same(def[k], p[k])) delete p[k]; });
    return p;
  }
  function slotOf(id, assign, sections, reg, base, partsBank) {
    var m = reg[id], g = recipe(m), keep = !!(base && base.use === id), p = keep ? clone(base.params || {}) : {};
    var had = keep ? Object.keys(base.params || {}) : [], parts = {}, ratings = {};
    if (g.shape === 'board') return null;
    g.slots.forEach(function (s) {
      var bs = assign[s.id];
      if (s.optional && !(bs && bs.length)) Object.keys(s.params || {}).forEach(function (k) { delete p[k]; });
      if (!bs || !bs.length) return;
      if (s.repeat) {
        p[s.count] = bs.length;
        Object.keys(s.params || {}).forEach(function (k) { var q = bs[0].v && bs[0].v[s.params[k]]; if (q != null && (q !== m.model[k] || had.indexOf(k) >= 0)) p[k] = q; else if (q != null) delete p[k]; });
      }
      else Object.keys(s.params || {}).forEach(function (param) {
        var f = s.params[param];
        if (bs[0].v && bs[0].v[f] != null) p[param] = bs[0].v[f];
        // a quiet value goes with the brick that carried it: another in its place is an ordinary one
        else if ((s.quiet || []).indexOf(param) >= 0 && p[param] !== undefined && p[param] !== Ms.defaults(m)[param]) delete p[param];
        // nor do the taps of the transformer that was there stay with one that has none
        else if (param === 'taps' && bs[0].v && bs[0].v.ratio != null) { delete p.taps; delete p.tap; }
      });
      if (bs[0].part) parts[s.id] = bs[0].part;
      if (bs[0].rating != null) ratings[s.id] = bs[0].rating;
    });
    if (g.sections && sections) p[g.sections] = sections;
    // only a slot rebuilt from the record loses the defaults it never had: the bench reads a stage's params as given,
    // so a value placed on the board that happens to equal a default must stay (a 0.1 µF coupling capacitor)
    if (keep) trimDefaults(m, p, had);
    var x = { use: id };
    if (Object.keys(p).length || (keep && base.params)) x.params = p;
    var refs = (m.bom || []).map(function (l) { return l.ref; });
    var named = Object.keys(parts).filter(function (k) { return refs.indexOf(k) >= 0; });
    if (keep && base.part) {
      // a part named singly keeps that form; one the board cannot show (no brick of its own) travels as it is
      var k1 = named.filter(function (k) { return parts[k] === base.part && !(base.parts && base.parts[k]); })[0];
      var shown = partsBank && partsBank[base.part] && partsBank[base.part].brick;
      if (k1) { x.part = base.part; named = named.filter(function (k) { return k !== k1; }); }
      else if (!shown) x.part = base.part;
    }
    if (named.length) { x.parts = {}; named.forEach(function (k) { x.parts[k] = parts[k]; }); }
    if (Object.keys(ratings).length) x.ratings = ratings;
    if (keep) Object.keys(base).forEach(function (k) { if (STRUCT.indexOf(k) < 0) x[k] = clone(base[k]); });
    return x;
  }

  // ------------------------------------------------------------------ the bricks
  /* A generic output transformer's module params from its primary and its set of taps (the bench's own assumptions for
     a new transformer: copper 4 % of each impedance, a 15 Hz primary corner). */
  function optParams(v, loadOhms) {
    var zp = Number(v.zp_ohm) || 3500, set = v.set === 'headphone' ? [32, 300] : v.set === 'line' ? [600] : [4, 8, 16];
    var taps = set.map(function (z) { return { id: String(z), label: z + ' Ω tap', ratio: sig(Math.sqrt(zp / z), 3), rs_ohm: sig(0.04 * z, 2) }; });
    var pick = taps.slice().sort(function (a, b) { return Math.abs(Math.log(+a.id / (loadOhms || +a.id))) - Math.abs(Math.log(+b.id / (loadOhms || +b.id))); })[0];
    return { ratio: pick.ratio, rp_ohm: sig(0.04 * zp, 2), rs_ohm: pick.rs_ohm, lp_h: Math.max(5, Math.round(zp / (2 * Math.PI * 15))), taps: taps, tap: pick.id, zp_ohm: zp, set: v.set || 'speaker' };
  }

  // the shelf's output transformer by its windings: the primary and the taps optParams makes them all from, or null for one a
  // designer or a maker wound
  function shelfIron(v) {
    var ids = (v.taps || []).map(function (t) { return String(t.id); }).join(), set = { '4,8,16': 'speaker', '32,300': 'headphone', '600': 'line' }[ids], zp = v.rp_ohm > 0 ? sig(v.rp_ohm / 0.04, 3) : 0;
    if (!set || !zp) return null;
    var o = optParams({ zp_ohm: zp, set: set }, null);
    return o.lp_h === v.lp_h && o.rp_ohm === v.rp_ohm && o.taps.every(function (t, i) { return t.ratio === v.taps[i].ratio && t.rs_ohm === v.taps[i].rs_ohm; }) ? { zp_ohm: zp, set: set } : null;
  }

  /* E34: the shelf's input transformer at one of its ratios: four primaries and four secondaries of 1 : 2, as the Lundahl LL7903
     has them. The secondaries stay in series; the primaries go in series (1 : 2), in pairs (1 : 4) or side by side (1 : 8), and the
     copper, the inductance and the volts the core holds follow. */
  function stepParams(v) {
    var n = Number(v.ratio) || 4; return { ratio: n, rp_ohm: sig(448 / (n * n), 3), rs_ohm: 500, lp_h: sig(340 / (n * n), 3), ll_mH: 6.4, cs_pF: 615, rz_ohm: Number(v.rz_ohm) || 0, cz_pF: Number(v.cz_pF) || 0, v50_v: sig(39 / n, 3) };
  }

  /* E35: an interstage transformer of 1 : n for a standing current, as the Lundahl LL2746 is made: copper, leakage, losses and
     capacitance go with the turns of its secondary (its two halves side by side at 1 : 1), and a core gapped for more current has less
     inductance, 1350 H for a milliampere on that one. */
  function interParams(n, mA) { return { ratio: 1 / n, rp_ohm: 150, rs_ohm: 145 * n * n, lp_h: sig(1350 / mA, 2), damping_ohm: 0, ll_mH: 11 * n * n, cs_pF: 1440 / (n * n), loss_ohm: 2500 * n * n }; }

  function build(data) {
    var comp = (data.game && data.game.components) || { bricks: [], shelves: [], loads: [], sources: [] };
    var types = by(comp.bricks), tubes = by(data.tubes), reg = by(data.modules), parts = by(data.parts), designs = by(data.designs);
    var kinds = Ms.MODEL_KINDS || [], bricks = [];
    function simOK(m) { return !!(m && m.model && kinds.indexOf(m.model.kind) >= 0); }
    // valves: every tube with a fitted model and a rest point the bench can start from
    data.tubes.forEach(function (t) {
      var pt = t.model ? W.restPoint(t) : null, lim = t.limits || {};
      bricks.push({ key: 'valve:' + t.id, type: 'valve', tube: t.id, label: short(t.name), shelf: 'valves',
        role: t['class'] || (lim.pa_w >= 5 ? 'output' : 'small'), heating: W.isDH(t) ? 'direct' : 'indirect', law: t.model ? t.model.law : null,
        face: [lim.pa_w ? lim.pa_w + ' W plate' : null, t.model && t.model.mu ? 'μ ' + sig(t.model.mu, 2) : null].filter(Boolean).join(', '),
        sim: !!pt, why: pt ? null : t.model && ((t.datasheet || {}).points || []).length ? 'sheet points at 0 V grid only' : 'no operating point the simulator can start from yet',
        more: pt || !(t.model && ((t.datasheet || {}).points || []).length) ? null : 'Its sheet gives operating points only at 0 V on the grid, and a single-ended stage has to rest below that.' });
    });
    // generic parts
    ['top-valve', 'resistor', 'capacitor', 'link', 'choke', 'pot', 'bias-pot', 'diode', 'reference', 'winding', 'output-transformer', 'interstage-transformer', 'input-transformer', 'lab-supply', 'heater-winding'].forEach(function (id) {
      var t = types[id]; if (!t) return;
      var v = {}; (t.fields || []).forEach(function (f) { if (f.default != null) v[f.id] = f.default; });
      if (id === 'input-transformer') v = stepParams(v);
      bricks.push({ key: id, type: id, label: t.label, shelf: t.shelf, generic: true, v: v, rating: t.rating ? t.rating.default : null, sim: true });
      // the same type wound another way, ready on the shelf beside it
      (t.presets || []).forEach(function (q) { bricks.push({ key: q.key, type: id, label: q.label, shelf: t.shelf, preset: true, v: Object.assign({}, v, q.v), rating: q.rating != null ? q.rating : t.rating ? t.rating.default : null, sim: true }); });
    });
    // named parts: values from the design that records them
    data.parts.forEach(function (p) {
      var b = p.brick; if (!b || !types[b.type]) return;
      var v = null, why = null;
      if (b.values) v = clone(b.values);
      else if (b.from && designs[b.from.design]) {
        var x = W.slotOf(designs[b.from.design], b.from.slot);
        var bs = x && x.slot ? bricksOf(x.slot, reg, parts) : [];
        var pick = bs.filter(function (q) { return q.type === b.type && (!b.from.brick || q.slot === b.from.brick); })[0];
        if (pick) v = clone(pick.v);
      }
      if (!v) why = 'values not entered yet';
      // a named part's ratings stay with the part (E14 reads them there); the brick shows the one in its type's unit
      var ru = types[b.type].rating && types[b.type].rating.unit, rr = (b.ratings || []).filter(function (q) { return q.unit === ru; })[0];
      bricks.push({ key: 'part:' + p.id, type: b.type, part: p.id, label: short(p.name), maker: p.maker || null, shelf: types[b.type].shelf, v: v,
        rating: null, ratings: b.ratings || null, shows: rr ? rr.value : null, from: b.from || null, sim: !!v, why: why });
      // the same part wired as another kind of brick, with the values of the design that wires it so
      (b.also || []).forEach(function (a) {
        var y = types[a.type] && a.from && designs[a.from.design] && W.slotOf(designs[a.from.design], a.from.slot), w = y && y.slot ? bricksOf(y.slot, reg, parts).filter(function (q) { return q.type === a.type; })[0] : null;
        bricks.push({ key: 'part:' + p.id + ':' + a.type, type: a.type, part: p.id, label: short(p.name), maker: p.maker || null, shelf: (types[a.type] || {}).shelf, v: w ? clone(w.v) : null,
          rating: null, ratings: b.ratings || null, shows: rr ? rr.value : null, from: a.from || null, sim: !!w, why: w ? null : 'values not entered yet' });
      });
    });
    // rectifiers: plain silicon, and every part with a rectifier law
    bricks.push({ key: 'rect:si', type: 'rectifier', part: null, v: { part: 'si' }, label: 'Silicon diodes', shelf: 'semis', sim: true });
    data.parts.forEach(function (p) {
      var r = null; try { r = Ms.rectOf(p.id); } catch (e) { r = null; }
      if (r) bricks.push({ key: 'rect:' + p.id, type: 'rectifier', part: p.id, v: { part: p.id }, label: short(p.name), shelf: 'semis', sim: true,
        face: p.kind === 'rectifier valve' ? 'valve rectifier' : 'diodes' });
    });
    // boards
    data.modules.forEach(function (m) {
      var g = recipe(m); if (!g || g.shape !== 'board') return;
      var p = Ms.defaults(m), v = {}; boardDials(m).forEach(function (k) { v[k] = p[k]; });
      (g.dials || []).forEach(function (d) { v[d.id] = d.default; });
      bricks.push({ key: 'board:' + m.id, type: 'board', module: m.id, plot: g.plot, label: m.short || m.name, shelf: 'boards', v: v,
        sim: simOK(m), why: simOK(m) ? null : 'the simulator cannot run this model yet', third: !!(m.origin && m.origin.type === 'third-party') });
    });
    // sources and loads
    (comp.sources || []).forEach(function (s) { bricks.push({ key: 'source:' + s.id, type: 'source', source: s.id, label: s.label, shelf: 'ends', v: clone(s), sim: true }); });
    (comp.loads || []).forEach(function (l) { bricks.push({ key: 'load:' + l.id, type: 'load', load: l.id, label: l.label, shelf: 'ends', v: clone(l), sim: true }); });
    var byKey = {}; bricks.forEach(function (b) { byKey[b.key] = b; });
    return { types: types, shelves: comp.shelves || [], bricks: bricks, byKey: byKey, reg: reg, tubes: tubes, parts: parts, designs: designs,
             loads: by(comp.loads), sources: by(comp.sources), hearing: comp.hearing || null, powers: (data.game && data.game.powers) || null, layouts: (data.game && data.game.layouts) || null, bodies: (data.game && data.game.bodies) || null, simOK: simOK };
  }

  // the plots (and studs) a brick can go to, from the recipes: [{ plot, stud }]
  function fits(brick, cat) {
    if (brick.type === 'valve') return [{ plot: 'stage', stud: 'valve' }];
    if (brick.type === 'load') return [{ plot: 'load', stud: 'load' }];
    if (brick.type === 'source') return [{ plot: 'source', stud: 'source' }];
    // stand-ins the board puts in place of a module: an ideal B+, a plain heater winding
    // (on a stage's own feed it is a rail apart from the B+, as a second bench supply is)
    if (brick.type === 'lab-supply') return ['bplus', 'filament', 'heater', 'bias-supply', 'feed'].map(function (p) { return { plot: p, stud: 'board' }; });
    if (brick.type === 'heater-winding') return [{ plot: 'heater', stud: 'ac' }, { plot: 'filament', stud: 'ac' }];
    var out = [], seen = {};
    Object.keys(cat.reg).forEach(function (id) {
      var m = cat.reg[id], g = recipe(m); if (!g || !cat.simOK(m)) return;
      if (g.shape === 'board') { if (brick.type === 'board' && brick.module === id && !seen[g.plot + ':board']) { seen[g.plot + ':board'] = 1; out.push({ plot: g.plot, stud: 'board' }); } return; }
      g.slots.forEach(function (s) {
        var k = g.plot + ':' + s.stud;
        if (slotTypes(s).indexOf(brick.type) >= 0 && !seen[k]) { seen[k] = 1; out.push({ plot: g.plot, stud: s.stud }); }
      });
    });
    return out;
  }

  return { PLOTS: PLOTS, STRUCT: STRUCT, build: build, partIs: partIs, bricksOf: bricksOf, match: match, slotOf: slotOf, trimDefaults: trimDefaults, fits: fits, recipe: recipe, boardDials: boardDials, optParams: optParams, stepParams: stepParams, interParams: interParams };
});
