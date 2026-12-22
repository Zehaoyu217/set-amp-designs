/* SET amp designs: the layout plan, as numbers (SPEC 4.10, D5). window.Layout, and module.exports for the tests.
   Code licence: MIT.

   Two kinds of plan with one shape of result, so one view draws both:
   - fromModel(n, model, ctx): a design whose record names a part list (data/model.json for Plinth 45). Each part's
     footprint seen from above, sorted into two levels: "Inside" (the plate or lid lifted off; what stands on the plate
     or on a shelf is dashed) and "From above" (what you see on the desk). The record's layout block says which slot of
     the design each part belongs to, where each slot's heat is made, the order the signal meets the parts, and which
     parts are left out on purpose.
   - blockPlan(n, ctx): a design without a part list. Each module's footprint as a rectangle at scale and each valve as
     a typical bulb for its base, placed by a simple rule: the two channels side by side, the signal from front to back,
     each valve in front of its transformer, the supplies along the back or in their own box. Footprints only: it makes
     no claim to be a chassis design.
   Both read the design's computed models and no table of their own. The voltage on a part is the most its rail can
   reach: the supply tree's value with nothing drawn, carried down every supply fed from it. Its heat is its share of
   the same roll-up the Supply section shows (E7), so the plan and the supply figures cannot disagree.

   n: a normalized design (Designs.normalize). ctx: { tree: Modules.supplyTree(...) or null, res: Bench.evaluate(...),
   tubes: { id: record }, modules: { id: record } } */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Layout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var HV = 60;                               // volts: above this, or on mains, a part is high voltage (SPEC 4.1)
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function index(list) { var o = {}; (list || []).forEach(function (x) { o[x.id] = x; }); return o; }
  function bigger(a, b) { return !num(a) ? b : !num(b) ? a : Math.abs(b) > Math.abs(a) ? b : a; }
  function shortName(s) { return String(s || '').replace(/\s*\(.*\)\s*$/, ''); }

  // ------------------------------------------------------------------ footprints, seen from above, in mm
  // a box's or a lying part's footprint is { x0, y0, x1, y1 }; an upright round part adds { cx, cy, r }
  function foot(p) {
    var prof, r, lo, hi;
    if (p.shape === 'box') return { x0: p.min[0], y0: p.min[1], x1: p.max[0], y1: p.max[1] };
    if (p.shape === 'cylinder') {
      if (p.axis === 'z') return { cx: p.center[0], cy: p.center[1], r: p.r, x0: p.center[0] - p.r, x1: p.center[0] + p.r, y0: p.center[1] - p.r, y1: p.center[1] + p.r };
      if (p.axis === 'y') return { x0: p.center[0] - p.r, x1: p.center[0] + p.r, y0: Math.min(p.a0, p.a1), y1: Math.max(p.a0, p.a1) };
      return { x0: Math.min(p.a0, p.a1), x1: Math.max(p.a0, p.a1), y0: p.center[0] - p.r, y1: p.center[0] + p.r };
    }
    prof = p.profile || [[0, 0]];
    r = Math.max.apply(null, prof.map(function (q) { return q[1]; }));
    if (p.axis === 'z') return { cx: p.origin[0], cy: p.origin[1], r: r, x0: p.origin[0] - r, x1: p.origin[0] + r, y0: p.origin[1] - r, y1: p.origin[1] + r };
    lo = Math.min.apply(null, prof.map(function (q) { return q[0]; })); hi = Math.max.apply(null, prof.map(function (q) { return q[0]; }));
    if (p.axis === 'y') return { x0: p.origin[0] - r, x1: p.origin[0] + r, y0: p.origin[1] + lo, y1: p.origin[1] + hi };
    return { x0: p.origin[0] + lo, x1: p.origin[0] + hi, y0: p.origin[1] - r, y1: p.origin[1] + r };
  }
  function zRange(p) {
    if (p.shape === 'box') return [p.min[2], p.max[2]];
    if (p.shape === 'cylinder') return p.axis === 'z' ? [Math.min(p.a0, p.a1), Math.max(p.a0, p.a1)] : [p.center[1] - p.r, p.center[1] + p.r];
    var hs = p.profile.map(function (q) { return q[0]; }), r = Math.max.apply(null, p.profile.map(function (q) { return q[1]; }));
    return p.axis === 'z' ? [p.origin[2] + Math.min.apply(null, hs), p.origin[2] + Math.max.apply(null, hs)] : [p.origin[2] - r, p.origin[2] + r];
  }
  function overlap(a, b) { return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1; }
  function within(a, b) { return a.x0 >= b.x0 - 0.01 && a.x1 <= b.x1 + 0.01 && a.y0 >= b.y0 - 0.01 && a.y1 <= b.y1 + 0.01; }
  function centre(f) { return f.r != null ? [f.cx, f.cy] : [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2]; }
  function cut(a, b) { return { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) }; }
  function area(f) { return Math.max(0, f.x1 - f.x0) * Math.max(0, f.y1 - f.y0); }

  /* Which parts each level draws, and how.
     Inside: every part that is not on the outside of a box: 'in'; 'above' (dashed) when it stands on the unit's deck,
     the top plate or the power box's shelf; 'out' when it sticks out of the box (a plug).
     From above: the outside parts that rise above the underside of the unit's top and are not covered by a taller part:
     'top'; and inside parts under a vent slot in the top, dashed: 'under'. Parts the record hides are in neither. */
  function levelsOf(model, L) {
    var byId = index(model.parts), hide = hiddenOf(L), out = {};
    Object.keys(L.units).forEach(function (u) {
      var U = L.units[u], bb = model.units[u].bbox, deck = byId[U.deck], top = byId[U.top];
      var fd = deck && foot(deck), zd = deck && zRange(deck), zt = top ? zRange(top) : [Infinity, Infinity];
      // the vent slots in the top, as one region: a part at least half under it shows through
      var vs = top ? (top.cutouts || []).filter(function (c) { return c.kind === 'slot'; }) : [];
      var reg = vs.length ? { x0: Math.min.apply(null, vs.map(function (c) { return c.min[0]; })), x1: Math.max.apply(null, vs.map(function (c) { return c.max[0]; })),
                              y0: Math.min.apply(null, vs.map(function (c) { return c.min[1]; })), y1: Math.max.apply(null, vs.map(function (c) { return c.max[1]; })) } : null;
      var mine = model.parts.filter(function (p) { return p.group === u && !hide[p.id]; });
      var seen = mine.filter(function (p) { return p.layer === 'exterior' && zRange(p)[1] > zt[0] + 2; });
      mine.forEach(function (p) {
        var f = foot(p), z = zRange(p), lv = { inside: null, top: null };
        if (p.layer !== 'exterior') {
          if (f.x0 < bb.min[0] - 0.5 || f.x1 > bb.max[0] + 0.5 || f.y0 < bb.min[1] - 0.5 || f.y1 > bb.max[1] + 0.5) lv.inside = 'out';
          else if (deck && z[0] >= zd[1] - 0.5 && overlap(f, fd)) lv.inside = 'above';
          else lv.inside = 'in';
          if (reg && area(cut(f, reg)) >= 0.5 * area(f)) lv.top = 'under';
        } else if (seen.indexOf(p) >= 0 && !seen.some(function (q) { return q !== p && within(f, foot(q)) && zRange(q)[1] > z[1]; })) lv.top = 'top';
        out[p.id] = lv;
      });
    });
    return out;
  }
  function hiddenOf(L) {
    var h = {};
    (L.hide || []).forEach(function (g) { g.parts.forEach(function (id) { h[id] = g.why; }); });
    return h;
  }

  // ------------------------------------------------------------------ the design's slots and the voltage on each
  /* A slot is a place in the design a part can belong to: the input, each stage's valve (or follower), its bias and its
     load, the output, and each supply by its id. The keys match the schematic's cells: input, stage<i>, load<i>, out. */
  function slotsOf(n, ctx) {
    var mods = ctx.modules || {}, tubes = ctx.tubes || {}, map = {}, order = [];
    function add(key, o) { o.key = key; map[key] = o; order.push(key); }
    function mname(id, dflt) { var m = id && mods[id]; return m ? m.name : dflt; }
    if (n.input && n.input.use) add('input', { kind: 'input', module: n.input.use, words: 'Input: ' + mname(n.input.use, 'input') });
    n.stages.forEach(function (st, i) {
      var label = st.label || 'Stage ' + (i + 1);
      if (st.use || st.kind === 'follower') { add('stage' + i, { kind: 'follower', stage: i, module: st.use || null, words: label + ': ' + mname(st.use, 'follower') }); return; }
      var t = tubes[st.tube];
      add('stage' + i, { kind: 'valve', stage: i, module: null, tube: st.tube, words: label + ': ' + (t ? shortName(t.name) : st.tube) + ' valve' });
      if (st.bias && st.bias.use) add('bias' + i, { kind: 'bias', stage: i, module: st.bias.use, words: label + ' bias: ' + mname(st.bias.use, 'bias') });
      if (st.screen && st.screen.use) add('screen' + i, { kind: 'bias', stage: i, module: st.screen.use, words: label + ' screen: ' + mname(st.screen.use, 'screen supply') });
      if (st.load && st.load.use) add('load' + i, { kind: 'load', stage: i, module: st.load.use, words: label + ' load: ' + mname(st.load.use, 'load') });
      // E25: a parafeed transformer needs a place of its own; a coupling capacitor goes with the wiring
      var cm = st.couple && st.couple.use && mods[st.couple.use];
      if (cm && cm.model && cm.model.kind === 'parafeed') add('couple' + i, { kind: 'load', stage: i, module: st.couple.use, words: label + ' coupling: ' + cm.name });
    });
    add('out', { kind: 'out', module: null, words: 'Output' });
    (n.supplies || []).forEach(function (sp) {
      if (map[sp.id]) return;
      add(sp.id, { kind: 'supply', supply: sp.id, module: sp.use || null, words: (sp.rail || sp.id) + ' supply' + (sp.use && mods[sp.use] ? ': ' + mods[sp.use].name : '') });
    });
    return { map: map, order: order };
  }

  /* The voltage on each slot: { use, hi, rail, idle, modelled, recorded }. use: in normal running; hi: the most it can
     reach, with nothing drawn (valves cold or out), the larger of its own supply's and every supply upstream of it.
     A cathode sits at the bias voltage, a fixed-bias grid at its (negative) supply. Signal-only slots have none. */
  function netsOf(n, ctx, slots) {
    var T = ctx.tree, res = ctx.res, sups = index(n.supplies), memo = {}, mods = ctx.modules || {};
    function same(a, b) { return !num(a) || !num(b) || (a >= 0) === (b >= 0); }
    function big(a, b) { return !b || !num(b.v) ? a : !a || !num(a.v) ? b : Math.abs(b.v) > Math.abs(a.v) + 1e-9 ? b : a; }
    /* A supply, as values that carry where they come from ({ v, rail, idle }; idle: reached only with nothing drawn).
       use: in running. hi: the most anywhere on its board (a regulator's or a filter's input side joins the supply it is
       fed from). out: the most its output can reach: a rectifier ladder's no-load peak, a passive filter's feeder's with
       nothing drawn, a regulator's own setting (it regulates), a supply the record only types, its typed value. */
    function sup(id, depth) {
      if (memo[id]) return memo[id];
      var sp = sups[id]; if (!sp || depth > 8) return null;
      var m = sp.use && mods[sp.use], kind = m && m.model ? m.model.kind : null, rail = sp.rail || id;
      var o = T && T.supplies ? T.supplies[id] : null, modelled = !!(o && o.modelled), use = o && num(o.v) ? o.v : sp.v;
      if (!num(use)) { memo[id] = null; return null; }
      var up = typeof sp.from === 'string' && sups[sp.from] ? sup(sp.from, depth + 1) : null;
      var run = { v: use, rail: rail, idle: false }, own = run;
      if (o && o.hv && num(o.hv.v)) own = big(run, kind === 'rectifier-ladder' ? { v: o.hv.v, rail: rail, idle: true } : { v: o.hv.v, rail: up ? up.rail : rail, idle: false });
      var hi = up && same(up.hi.v, own.v) ? big(own, up.hi) : own;
      var out = kind === 'rectifier-ladder' ? own : kind === 'rc-decouple' && up && same(up.out.v, use) ? big(run, up.out) : run;
      memo[id] = { use: use, hi: hi, out: out, rail: rail, modelled: modelled, recorded: !modelled, regulated: /regulator|lm317|dc-heater/.test(kind || '') };
      return memo[id];
    }
    function view(x, v) { return x ? { use: x.use, hi: v.v, hiRail: v.rail, hiIdle: v.idle, rail: x.rail, modelled: x.modelled, recorded: x.recorded, regulated: x.regulated } : null; }
    function board(id) { var x = sup(id, 0); return x ? view(x, x.hi) : null; }
    // what a stage's plate (or a load, or a fixed-bias grid) sees from the supply that feeds it
    function fed(id) { var x = sup(id, 0); return x ? view(x, x.out) : null; }
    function merge(list) {
      var best = null;
      list.forEach(function (x) { if (x && (!best || Math.abs(x.hi) > Math.abs(best.hi))) best = x; });
      return best;
    }
    var out = {};
    slots.order.forEach(function (key) {
      var s = slots.map[key], st = s.stage != null ? n.stages[s.stage] : null, x = null;
      if (s.kind === 'supply') x = board(s.supply);
      else if (s.kind === 'valve' || s.kind === 'load') x = merge([st.feed ? fed(st.feed) : null]);
      else if (s.kind === 'follower') x = merge(Object.keys(st.feeds || {}).map(function (k) { return fed(st.feeds[k]); }).concat(st.feed ? [fed(st.feed)] : []));
      else if (s.kind === 'bias') {
        var m = mods[st.bias.use], grid = m && m.model && m.model.cathode === 'fixed';
        if (st.bias.feed) x = fed(st.bias.feed);
        else if (res && res.stages[s.stage] && num(res.stages[s.stage].vg)) {
          var v = grid ? res.stages[s.stage].vg : Math.abs(res.stages[s.stage].vg);
          x = { use: v, hi: v, rail: grid ? 'grid' : 'cathode', modelled: true };
        }
      }
      if (x) x.idle = num(x.use) && num(x.hi) && Math.abs(x.hi - x.use) > 0.005 * Math.abs(x.hi);
      out[key] = x;
    });
    return out;
  }
  function isHv(net, mod) { return !!((net && num(net.hi) && Math.abs(net.hi) > HV) || (mod && mod.footprint && mod.footprint.hv)); }

  // ------------------------------------------------------------------ heat: the roll-up's items, put on parts
  /* items: the supply tree's heat items ({ key, box, heat_w, by }). where(key) gives the part ids an item's heat is made
     in (or null); a supply's item may instead be split by role (rectifier, winding, series) when where(key + '.' + role)
     names parts for it; series parts take their own section's heat, in order. Everything else is split equally.
     Heat with nowhere to go is listed, never dropped. */
  function spread(items, where) {
    var parts = {}, unplaced = [];
    function add(id, w) { parts[id] = (parts[id] || 0) + w; }
    function split(w, ids) { ids.forEach(function (id) { add(id, w / ids.length); }); }
    (items || []).forEach(function (it) {
      if (!(it.heat_w > 0)) return;
      var ids = where(it.key);
      if (ids && ids.length) { split(it.heat_w, ids); return; }
      if (!it.by) { unplaced.push({ key: it.key, what: it.what, w: it.heat_w }); return; }
      Object.keys(it.by).forEach(function (role) {
        var w = it.by[role], ps = where(it.key + '.' + role), sum = Array.isArray(w) ? w.reduce(function (a, b) { return a + b; }, 0) : w;
        if (!(sum > 0)) return;
        if (!ps || !ps.length) { unplaced.push({ key: it.key + '.' + role, what: it.what + ', ' + role, w: sum }); return; }
        if (Array.isArray(w) && ps.length === w.length) w.forEach(function (x, j) { add(ps[j], x); });
        else split(sum, ps);
      });
    });
    return { parts: parts, unplaced: unplaced };
  }
  function boxTotals(parts, unitOf, boxOf) {
    var boxes = {}, total = 0;
    Object.keys(parts).forEach(function (id) { var b = boxOf[unitOf(id)] || 'amplifier'; boxes[b] = (boxes[b] || 0) + parts[id]; total += parts[id]; });
    return { boxes: boxes, total_w: total };
  }

  // the signal's order: stops at part centres (or where the record puts them), joined by straight legs
  function signalOf(stops, legs) {
    var pts = [];
    function put(q) { var pr = pts[pts.length - 1]; if (!pr || Math.abs(pr[0] - q[0]) > 0.01 || Math.abs(pr[1] - q[1]) > 0.01) pts.push(q); }
    stops.forEach(function (st, k) {
      if (k) {
        var pr = pts[pts.length - 1], leg = (legs || '').charAt(k - 1) || 'v';
        if (st.unit === stops[k - 1].unit) put(leg === 'h' ? [st.x, pr[1]] : [pr[0], st.y]);
      }
      put([st.x, st.y]);
    });
    return pts;
  }

  // ------------------------------------------------------------------ a plan from a part list
  function fromModel(n, model, ctx) {
    var L = n.layout, byId = index(model.parts), slots = slotsOf(n, ctx), nets = netsOf(n, ctx, slots), mods = ctx.modules || {};
    var lv = levelsOf(model, L), hidden = hiddenOf(L), mains = {}, ratings = L.ratings || {}, labels = L.labels || {};
    (L.mains || []).forEach(function (id) { mains[id] = true; });
    var member = {};
    Object.keys(L.place || {}).forEach(function (key) { L.place[key].forEach(function (id) { (member[id] = member[id] || []).push(key); }); });
    var boxOf = {}; Object.keys(L.units).forEach(function (u) { boxOf[u] = L.units[u].box; });
    var heat = spread(ctx.tree && ctx.tree.heat ? ctx.tree.heat.items : [], function (k) { return (L.heat || {})[k] || null; });
    var parts = model.parts.filter(function (p) { return !hidden[p.id]; }).map(function (p) {
      var keys = member[p.id] || [], f = foot(p), net = null, hv = false;
      keys.forEach(function (k) { var x = nets[k]; if (x && (!net || Math.abs(x.hi) > Math.abs(net.hi))) net = x; if (isHv(x, mods[slots.map[k] && slots.map[k].module])) hv = true; });
      var outside = p.layer === 'exterior';
      var r = ratings[p.id], over = r && net && num(net.hi) && Math.abs(net.hi) > r.v ? r : null;
      return { id: p.id, name: p.name, unit: p.group, f: f, level: lv[p.id], slots: keys, layer: p.layer, status: p.status, info: p.info || {}, material: p.material || null,
               net: outside ? null : net, hv: !outside && (hv || !!mains[p.id]), mains: !!mains[p.id], rating: r || null, over: outside ? null : over,
               heat_w: heat.parts[p.id] || 0, label: labels[p.id] || null, glyph: glyphOf(p, keys, slots, mods, L) };
    });
    var units = Object.keys(L.units).map(function (u) {
      var bb = model.units[u].bbox, U = L.units[u];
      return { id: u, name: model.units[u].name, box: U.box, x0: bb.min[0], y0: bb.min[1], w: bb.max[0] - bb.min[0], d: bb.max[1] - bb.min[1], h: bb.max[2] - bb.min[2],
               deck: U.deck_words || '', top: U.top_words || '', outline: U.outline ? foot(byId[U.outline]) : null };
    });
    var at = (L.signal && L.signal.at) || {};
    var stops = ((L.signal && L.signal.parts) || []).map(function (id, k) {
      var p = byId[id], c = at[id] || centre(foot(p));
      return { id: id, unit: p.group, x: c[0], y: c[1], words: (L.signal.words || [])[k] || p.name };
    });
    var tight = ((model.checks && model.checks.tight_spots) || []).map(function (t) {
      var fa = foot(byId[t.a]), fb = foot(byId[t.b]);
      return { a: t.a, b: t.b, gap_mm: t.gap_mm, unit: byId[t.a].group, x: (Math.max(fa.x0, fb.x0) + Math.min(fa.x1, fb.x1)) / 2, y: (Math.max(fa.y0, fb.y0) + Math.min(fa.y1, fb.y1)) / 2 };
    });
    var link = (L.link || []).map(function (c) { return { from: c.from, to: c.to, words: c.words || '' }; });
    return {
      kind: 'model', units: units, parts: parts, slots: slots, nets: nets,
      hidden: Object.keys(hidden).map(function (id) { return { id: id, why: hidden[id] }; }),
      signal: { stops: stops, legs: (L.signal && L.signal.legs) || '', points: signalOf(stops, L.signal && L.signal.legs) },
      tight: tight, link: link,
      heat: Object.assign(boxTotals(heat.parts, function (id) { return byId[id] ? byId[id].group : null; }, boxOf), { parts: heat.parts, unplaced: heat.unplaced }),
      viewer: L.viewer || null, revision: model.meta && model.meta.revision, source: L.model
    };
  }
  // a small glyph for a large part, so it reads the same as in the schematic: by its slot's module and its role
  function glyphOf(p, keys, slots, mods, L) {
    if (p.shape !== 'box') return null;
    var roles = L.roles || {};
    if (roles[p.id]) return roles[p.id];
    for (var i = 0; i < keys.length; i++) {
      var s = slots.map[keys[i]], m = s && s.module && mods[s.module];
      if (s && s.kind === 'load' && m && /transformer/.test(m.id)) return 'xfmr';
    }
    return null;
  }

  // ------------------------------------------------------------------ a block plan from module footprints
  /* A typical bulb for a valve's base, as its footprint (assumed, and said so): a block plan needs a size for every
     valve, and valve records carry the base, not the bulb. */
  var BULBS = [[/jumbo|4AZ|UT-541/i, 64], [/medium|UX4|4D|MICANOL|bayonet|S-17|G-5S/i, 52], [/octal|loctal/i, 40], [/noval|nova|9-pin|B9A/i, 24], [/7-pin/i, 20], [/4-pin|Philips/i, 50]];
  function bulb(t) {
    var b = String((t && t.base) || '');
    for (var i = 0; i < BULBS.length; i++) if (BULBS[i][0].test(b)) return BULBS[i][1];
    return 40;
  }
  var GAP = 10, EDGE = 15;                  // mm between blocks, and from blocks to the box walls

  function blockPlan(n, ctx) {
    var mods = ctx.modules || {}, tubes = ctx.tubes || {}, slots = slotsOf(n, ctx), nets = netsOf(n, ctx, slots), blocks = [], missing = [];
    function mfp(id) { var m = id && mods[id]; return m && m.footprint ? m.footprint : null; }
    function mk(key, ch, copy, unit) {
      var s = slots.map[key], fp = s.kind === 'valve' ? null : mfp(s.module), t = s.kind === 'valve' ? tubes[s.tube] : null;
      var w = t ? bulb(t) : fp.w_mm, d = t ? bulb(t) : fp.d_mm;
      return { id: key + (ch ? '.' + ch : '') + (copy != null ? '.' + (copy + 1) : ''), slot: key, ch: ch || null, unit: unit, w: w, d: d, h: t ? null : fp.h_mm, round: !!t,
               keep: t ? GAP : Math.max(GAP, fp.keep_out_mm || 0), words: s.words + (ch ? ', channel ' + ch : '') + (copy != null ? ' (' + (copy + 1) + ')' : ''),
               basis: t ? 'a typical bulb for its base (' + (t.base || 'base not recorded') + '), about ' + w + ' mm across' : 'the module\'s footprint, ' + fp.w_mm + ' × ' + fp.d_mm + ' mm' + (fp.basis ? ': ' + fp.basis : '') };
    }
    function has(key) { var s = slots.map[key]; return !!s && (s.kind === 'valve' || !!mfp(s.module)); }
    // one channel's column, front to back: each valve with its bias beside it, then its load behind it
    function column(ch) {
      var rows = [];
      n.stages.forEach(function (st, i) {
        var k = 'stage' + i;
        if (!has(k)) { if (ch === 'L') missing.push(slots.map[k] ? slots.map[k].words : 'stage ' + (i + 1)); return; }
        var row = [mk(k, ch, null, 'amp')];
        if (slots.map['bias' + i]) { if (has('bias' + i)) row.push(mk('bias' + i, ch, null, 'amp')); }
        if (slots.map['screen' + i] && has('screen' + i)) row.push(mk('screen' + i, ch, null, 'amp'));
        rows.push(row);
        if (has('load' + i)) rows.push([mk('load' + i, ch, null, 'amp')]);
        if (has('couple' + i)) rows.push([mk('couple' + i, ch, null, 'amp')]);
      });
      return rows;
    }
    var cols = [column('L'), column('R')];
    var rowW = function (r) { return r.reduce(function (a, b, j) { return a + b.w + (j ? Math.max(GAP, b.keep) : 0); }, 0); };
    var cw = Math.max.apply(null, [60].concat(cols[0].map(rowW)));
    var y = EDGE, x0s = [EDGE, EDGE + cw + 2 * GAP];
    var inBlk = has('input') ? mk('input', null, null, 'amp') : null;
    var ampW0 = EDGE + 2 * cw + 2 * GAP + EDGE;
    if (inBlk) { inBlk.x = (ampW0 - inBlk.w) / 2; inBlk.y = y; blocks.push(inBlk); y += inBlk.d + GAP; }
    var yEnd = y;
    cols.forEach(function (rows, c) {
      var yy = y;
      rows.forEach(function (r) {
        var x = x0s[c], dep = Math.max.apply(null, r.map(function (b) { return b.d; }));
        r.forEach(function (b, j) { if (j) x += Math.max(GAP, b.keep); b.x = x; b.y = yy + (dep - b.d) / 2; x += b.w; blocks.push(b); });
        yy += dep + GAP;
      });
      yEnd = Math.max(yEnd, yy);
    });
    // supplies: as many copies as the record says (one per amplifier, channel or valve), along the back or in their box
    var units = [{ id: 'amp', name: 'Amplifier', box: 'amplifier', x0: 0, y0: 0, w: ampW0, d: 0 }], byBox = { amplifier: units[0] };
    var rowsBy = { amp: { x: EDGE, y: yEnd, dep: 0, W: ampW0 } };
    (n.supplies || []).forEach(function (sp) {
      if (!has(sp.id)) { missing.push((sp.rail || sp.id) + ' supply'); return; }
      var box = sp.box || 'amplifier', U = byBox[box];
      if (!U) { U = byBox[box] = { id: 'u' + units.length, name: box.charAt(0).toUpperCase() + box.slice(1), box: box, x0: 0, y0: 0, w: ampW0, d: 0 }; units.push(U); rowsBy[U.id] = { x: EDGE, y: EDGE, dep: 0, W: ampW0 }; }
      var per = sp.per || 'amp', count = per === 'channel' ? 2 : per === 'valve' ? 2 * n.stages.filter(function (st) { return (st.filament && st.filament.feed === sp.id) || (st.heater && st.heater.feed === sp.id); }).length : 1;
      for (var c = 0; c < Math.max(1, count); c++) {
        var b = mk(sp.id, per === 'channel' ? (c ? 'R' : 'L') : null, per === 'valve' && count > 1 ? c : null, U.id), R = rowsBy[U.id];
        if (R.x > EDGE && R.x + b.w > R.W - EDGE) { R.y += R.dep + GAP; R.x = EDGE; R.dep = 0; }
        b.x = R.x; b.y = R.y; R.x += b.w + Math.max(GAP, b.keep); R.dep = Math.max(R.dep, b.d);
        if (b.x + b.w + EDGE > U.w) U.w = b.x + b.w + EDGE;
        blocks.push(b);
      }
    });
    units.forEach(function (U) {
      var mine = blocks.filter(function (b) { return b.unit === U.id; });
      U.d = Math.max.apply(null, [U.id === 'amp' ? yEnd : 0].concat(mine.map(function (b) { return b.y + b.d; }))) + EDGE;
    });
    // the heat of each roll-up item, on its slot's blocks
    var where = function (key) {
      var ids = blocks.filter(function (b) { return b.slot === key; }).map(function (b) { return b.id; });
      return ids.length ? ids : null;
    };
    var heat = spread(ctx.tree && ctx.tree.heat ? ctx.tree.heat.items : [], where);
    var boxOf = {}; units.forEach(function (U) { boxOf[U.id] = U.box; });
    var parts = blocks.map(function (b) {
      var s = slots.map[b.slot], net = nets[b.slot], m = s.module && mods[s.module];
      var f = b.round ? { cx: b.x + b.w / 2, cy: b.y + b.d / 2, r: b.w / 2, x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.d } : { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.d };
      return { id: b.id, name: b.words, unit: b.unit, f: f, level: { inside: 'in', top: null }, slots: [b.slot], layer: 'interior', status: 'block', info: { footprint: b.basis },
               net: net, hv: isHv(net, m), mains: false, rating: null, over: null, heat_w: heat.parts[b.id] || 0,
               label: blockLabel(s, mods, tubes), glyph: s.kind === 'load' && m && (/transformer/.test(m.id) || m.model.kind === 'parafeed') ? 'xfmr' : s.kind === 'valve' ? null : 'board' };
    });
    // the left channel's order: input, then each stage's valve and load, in short words
    var stops = [];
    // a valve's stop at its centre, a block's just inside its front edge (the signal comes from the front), clear of its name
    function stop(id, words) {
      var p = parts.filter(function (q) { return q.id === id; })[0]; if (!p) return;
      var c = centre(p.f), y = p.f.r != null ? c[1] : p.f.y0 + Math.min(7, (p.f.y1 - p.f.y0) / 4);
      stops.push({ id: id, unit: p.unit, x: c[0], y: y, words: words });
    }
    function low(t) { return t.charAt(0).toLowerCase() + t.slice(1); }
    if (inBlk) stop(inBlk.id, 'input');
    n.stages.forEach(function (st, i) {
      var label = low(st.label || 'stage ' + (i + 1)), s = slots.map['stage' + i];
      stop('stage' + i + '.L', s && s.kind === 'valve' ? shortName((tubes[st.tube] || {}).name || st.tube) + ' ' + label : label);
      var m = st.load && st.load.use && mods[st.load.use];
      if (m) stop('load' + i + '.L', low(m.short || m.name));
      if (slots.map['couple' + i]) stop('couple' + i + '.L', low(mods[st.couple.use].short || 'transformer'));
    });
    var area = units.reduce(function (a, U) { return a + U.w * U.d; }, 0);
    return {
      kind: 'blocks', units: units, parts: parts, slots: slots, nets: nets, hidden: [], missing: missing,
      signal: { stops: stops, legs: '', points: signalOf(stops, '') }, tight: [], link: [],
      heat: Object.assign(boxTotals(heat.parts, function (id) { var p = parts.filter(function (q) { return q.id === id; })[0]; return p && p.unit; }, boxOf), { parts: heat.parts, unplaced: heat.unplaced }),
      area_mm2: area, viewer: null
    };
  }
  function blockLabel(s, mods, tubes) {
    if (s.kind === 'valve') { var t = tubes[s.tube]; return t ? shortName(t.name) : s.tube; }
    var m = s.module && mods[s.module];
    return m ? (m.short || m.name) : s.words;
  }

  // ------------------------------------------------------------------ the record's layout block, checked
  /* Problems with a design's layout block against its model and modules, as sentences; [] when it is sound.
     The build fails on any. Rules: every id is a part of the model; a slot key names a slot of the design; a heat key
     names a slot, or a supply's role; a hidden part is never placed; every module the design uses with hv: true has a
     placed part; heat anchors sit in the box their item belongs to. */
  function validate(n, model, ctx) {
    var L = n.layout, out = [], byId = index(model.parts), slots = slotsOf(n, ctx), mods = ctx.modules || {};
    function part(id, where) { if (!byId[id]) out.push(where + ' names ' + id + ', which is not a part of ' + L.model); }
    if (!L.units) { out.push('layout needs units'); return out; }
    Object.keys(L.units).forEach(function (u) {
      var U = L.units[u];
      if (!model.units[u]) out.push('layout.units.' + u + ' is not a unit of ' + L.model);
      if (typeof U.box !== 'string') out.push('layout.units.' + u + ' needs a box name');
      ['deck', 'top'].forEach(function (k) { if (U[k]) part(U[k], 'layout.units.' + u + '.' + k); });
    });
    var hidden = hiddenOf(L);
    (L.hide || []).forEach(function (g, i) { if (typeof g.why !== 'string' || !g.why) out.push('layout.hide[' + i + '] needs a reason'); g.parts.forEach(function (id) { part(id, 'layout.hide[' + i + ']'); }); });
    Object.keys(L.place || {}).forEach(function (k) {
      if (!slots.map[k]) out.push('layout.place.' + k + ' is not a slot of the design (' + slots.order.join(', ') + ')');
      L.place[k].forEach(function (id) { part(id, 'layout.place.' + k); if (hidden[id]) out.push('layout.place.' + k + ' places ' + id + ', which layout.hide leaves out'); });
    });
    Object.keys(L.heat || {}).forEach(function (k) {
      var base = k.split('.')[0], role = k.split('.')[1];
      if (!slots.map[base]) out.push('layout.heat.' + k + ' is not a slot of the design');
      else if (role && slots.map[base].kind !== 'supply') out.push('layout.heat.' + k + ': only a supply\'s heat is split by role');
      else if (role && ['rectifier', 'winding', 'series'].indexOf(role) < 0) out.push('layout.heat.' + k + ': the roles are rectifier, winding and series');
      L.heat[k].forEach(function (id) { part(id, 'layout.heat.' + k); if (hidden[id]) out.push('layout.heat.' + k + ' puts heat on ' + id + ', which layout.hide leaves out'); });
    });
    ['mains'].forEach(function (k) { (L[k] || []).forEach(function (id) { part(id, 'layout.' + k); }); });
    Object.keys(L.ratings || {}).forEach(function (id) { part(id, 'layout.ratings'); var r = L.ratings[id]; if (!num(r.v) || typeof r.from !== 'string') out.push('layout.ratings.' + id + ' needs v and from'); });
    Object.keys(L.labels || {}).forEach(function (id) { part(id, 'layout.labels'); });
    ((L.signal && L.signal.parts) || []).forEach(function (id) { part(id, 'layout.signal'); });
    Object.keys((L.signal && L.signal.at) || {}).forEach(function (id) { part(id, 'layout.signal.at'); });
    if (out.length) return out;
    // every high-voltage module the design uses has a part on the plan, not on the outside of a box
    slots.order.forEach(function (k) {
      var s = slots.map[k], m = s.module && mods[s.module];
      if (!m || !(m.footprint && m.footprint.hv)) return;
      var ps = ((L.place || {})[k] || []).filter(function (id) { return byId[id].layer !== 'exterior'; });
      if (!ps.length) out.push('module ' + m.id + ' (' + s.words + ') carries high voltage but layout.place.' + k + ' gives it no part inside a box');
    });
    return out;
  }

  return { HV: HV, foot: foot, zRange: zRange, centre: centre, levelsOf: levelsOf, slotsOf: slotsOf, netsOf: netsOf, spread: spread,
           fromModel: fromModel, blockPlan: blockPlan, validate: validate, bulb: bulb, shortName: shortName };
});
