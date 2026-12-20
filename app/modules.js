/* SET amp designs: modules (SPEC 3). window.Modules in the browser (load bench.js and designs.js first);
   require('./modules.js') in Node.
   A module is a sub-circuit with typed ports, parameters, a model the bench computes, checks it must pass, a parts
   list, a footprint and designers' reports. This file knows each model kind: the numbers it gives, the plot of its
   behaviour, its safety line, the waveforms for its open view, and how its checks run. The build and the pages
   both use it, so a number on a module page is the number the build checked. Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./bench.js'), require('./designs.js'));
  else root.Modules = factory(root.Bench, root.Designs);
})(typeof self !== 'undefined' ? self : this, function (Bench, Designs) {
  'use strict';
  var TAU = 2 * Math.PI, F_TEST = 1000;

  var KINDS = { input: 'Input', bias: 'Bias', 'plate-load': 'Plate load', coupling: 'Coupling', buffer: 'Buffer', supply: 'Supply', regulator: 'Regulator', filament: 'Filament supply' };
  var KIND_ORDER = ['input', 'bias', 'plate-load', 'coupling', 'buffer', 'supply', 'regulator', 'filament'];
  var PORT_KINDS = ['signal-in', 'signal-out', 'plate', 'cathode', 'grid', 'filament', 'dc-in', 'dc-out', 'ac-in', 'ground'];
  var ORIGINS = ['ours', 'generic', 'third-party'];
  var MODEL_KINDS = ['cathode-bias', 'plate-load', 'coupling-cap', 'follower', 'input', 'rc-decouple', 'filament-regulator', 'shunt-regulator'];
  var CHECK_KINDS = ['claims', 'bias_vs_bench', 'formula', 'gain_formula'];
  var STATUS = ['checked', 'to_check'];
  /* the port a design slot joins: the module in the slot must be of one of these kinds and have one of these ports */
  var SLOTS = {
    input: { kinds: ['input'], ports: ['signal-out'], what: 'the first grid' },
    bias: { kinds: ['bias'], ports: ['cathode', 'grid'], what: 'a cathode or a grid return' },
    load: { kinds: ['plate-load', 'coupling'], ports: ['plate'], what: 'a plate' },
    couple: { kinds: ['coupling'], ports: ['grid'], what: 'the next grid' },
    follower: { kinds: ['buffer'], ports: ['grid'], what: 'the next grid' },
    feed: { ports: ['dc-out'], what: 'a DC feed' },
    filament: { ports: ['filament'], what: 'a filament' },
    heater: { ports: ['dc-out', 'filament'], what: 'a heater' }
  };

  function num(v) { return typeof v === 'number' && isFinite(v); }
  function get(o, path) { return path.split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
  function ports(m, kind) { return (m.ports || []).filter(function (p) { return !kind || p.kind === kind; }); }
  function hasPort(m, kinds) { return (m.ports || []).some(function (p) { return kinds.indexOf(p.kind) >= 0; }); }

  // ------------------------------------------------------------------ parameters, basis, parts
  function defaults(m) { var o = {}; (m.params || []).forEach(function (p) { if (p.default !== undefined) o[p.id] = p.default; }); return o; }
  // the module's defaults, then the values a design (or the page's sliders) gives
  function paramsFor(m, given) {
    var o = defaults(m);
    for (var k in (given || {})) if (given[k] !== Designs.NOT_GIVEN && given[k] != null) o[k] = given[k];
    return o;
  }
  // every number in the model, by path; an array of numbers counts as one
  function modelNumbers(m) {
    var out = [];
    (function walk(o, path) {
      for (var k in o) {
        var v = o[k], p = path + '.' + k;
        if (num(v) || (Array.isArray(v) && v.some(num))) out.push(p);
        else if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, p);
      }
    })(m.model || {}, 'model');
    return out;
  }
  function assumed(m) {
    var b = m.basis || {};
    return Object.keys(b).filter(function (k) { return b[k].status === 'assumed'; }).map(function (k) { return { path: k, value: get(m, k), note: b[k].note }; });
  }
  function sourced(m) {
    var b = m.basis || {};
    return Object.keys(b).filter(function (k) { return b[k].source; }).map(function (k) {
      var s = (m.sources || []).filter(function (x) { return x.id === b[k].source; })[0];
      return { path: k, value: get(m, k), quote: b[k].quote, source: s || { id: b[k].source } };
    });
  }
  // "{r_ohm} Ω" with r_ohm 1750 reads "1.75 kΩ"
  function subst(text, p) {
    return String(text).replace(/\{(\w+)\}( Ω)?/g, function (all, k, om) {
      if (p[k] == null) return all;
      return om ? ohms(p[k]) : fmtNum(p[k]);
    });
  }
  function ohms(r) { var a = Math.abs(r), t = function (v) { return String(Number(v.toPrecision(3))); }; return a >= 1e6 ? t(r / 1e6) + ' MΩ' : a >= 1e3 ? t(r / 1e3) + ' kΩ' : t(r) + ' Ω'; }
  function bom(m, p) {
    return (m.bom || []).map(function (b) {
      var q = typeof b.qty === 'string' ? +subst(b.qty, p) : b.qty;
      return { ref: b.ref, role: b.role, part: b.part || null, spec: b.spec ? subst(b.spec, p) : null, qty: q, per: b.per };
    });
  }
  function fmtNum(v) {
    if (!num(v)) return String(v);
    var a = Math.abs(v);
    if (a >= 1e6 && a % 1e5 === 0) return (v / 1e6) + ' M';
    if (a >= 1e4 && a % 100 === 0) return (v / 1e3) + ' k';
    return String(Number(v.toPrecision(4)));
  }

  // ------------------------------------------------------------------ the record's rules (SPEC 3.2), for the build and the tests
  function validate(m, env) {
    var e = [], where = m.id || '?';
    function bad(msg) { e.push(where + ': ' + msg); }
    ['id', 'name', 'short', 'kind', 'summary'].forEach(function (k) { if (!m[k]) bad('missing ' + k); });
    if (m.kind && !KINDS[m.kind]) bad('kind must be one of ' + Object.keys(KINDS).join(', '));
    var o = m.origin || {};
    if (ORIGINS.indexOf(o.type) < 0) bad('origin.type must be ours, generic or third-party');
    if (o.type === 'third-party') {
      if (!o.designer || !o.url || !o.terms) bad('a third-party module needs origin.designer, origin.url and origin.terms');
      if (m.inside) bad('a third-party module is never drawn open: remove inside (D10)');
    }
    var ids = {};
    (m.ports || []).forEach(function (p, i) {
      if (PORT_KINDS.indexOf(p.kind) < 0) bad('ports[' + i + '].kind "' + p.kind + '" is not a port kind');
      if (ids[p.id]) bad('two ports named ' + p.id); ids[p.id] = 1;
    });
    if (!(m.ports || []).length) bad('needs ports');
    (m.params || []).forEach(function (p, i) {
      if (!p.id || !p.label) bad('params[' + i + '] needs id and label');
      if (p.choices) { if (p.choices.indexOf(p.default) < 0) bad('params[' + i + '].default is not one of its choices'); return; }
      if (!num(p.default) || !num(p.min) || !num(p.max) || p.min > p.default || p.default > p.max) bad('params[' + i + '] needs min <= default <= max');
    });
    var mk = (m.model || {}).kind;
    if (MODEL_KINDS.indexOf(mk) < 0) bad('model.kind must be one of ' + MODEL_KINDS.join(', '));
    var b = m.basis || {}, srcIds = (m.sources || []).map(function (s) { return s.id; });
    modelNumbers(m).forEach(function (path) {
      var x = b[path];
      if (!x) bad(path + ' has no basis: give a source or mark it assumed with a note');
      else if (x.status === 'assumed') { if (!x.note) bad(path + ' is assumed without a note'); }
      else if (!x.source || srcIds.indexOf(x.source) < 0) bad(path + ': basis source "' + x.source + '" is not in sources');
      else if (!x.quote) bad(path + ': a sourced number needs the quote it rests on');
    });
    Object.keys(b).forEach(function (path) { if (get(m, path) === undefined) bad('basis names ' + path + ', which the record does not have'); });
    (m.sources || []).forEach(function (s, i) { if (!s.id || !s.url || !s.title) bad('sources[' + i + '] needs id, title and url'); });
    (m.bom || []).forEach(function (l, i) {
      if (!l.part && !l.spec) bad('bom[' + i + '] needs a part or a spec');
      if (l.part && env && env.parts && !env.parts[l.part]) bad('bom[' + i + '].part "' + l.part + '" is not in the parts bank');
      if (l.qty == null || !l.per) bad('bom[' + i + '] needs qty and per');
    });
    (m.checks || []).forEach(function (c, i) {
      if (CHECK_KINDS.indexOf(c.kind) < 0) bad('checks[' + i + '].kind must be one of ' + CHECK_KINDS.join(', '));
      if (!c.label) bad('checks[' + i + '] needs a label');
      if ((c.kind === 'claims' || c.kind === 'bias_vs_bench') && env && env.designs && !env.designs[c.design]) bad('checks[' + i + '] names an unknown design "' + c.design + '"');
      if (c.kind === 'formula' && !FORMULAS[c.formula]) bad('checks[' + i + '].formula "' + c.formula + '" is not known');
    });
    if (STATUS.indexOf(m.status) < 0) bad('status must be checked or to_check');
    (m.reports || []).forEach(function (r, i) { if (!r.by || !r.said || !r.url) bad('reports[' + i + '] needs by, said and url'); });
    if (m.example && env && env.tubes && !env.tubes[m.example.tube]) bad('example names an unknown valve "' + m.example.tube + '"');
    var fp = m.footprint || {};
    if (!num(fp.w_mm) || !num(fp.d_mm) || typeof fp.hv !== 'boolean') bad('footprint needs w_mm, d_mm and hv');
    return e;
  }

  /* a format 2 design against the registry: every slot names a module of the right kind whose ports fit what the
     slot joins; every feed names a supply that gives what is asked of it. */
  function validateDesign(d, env) {
    var e = [], where = d.__file || d.id, reg = env.modules, sup = {};
    function bad(msg) { e.push(where + ': ' + msg); }
    (d.supplies || []).forEach(function (s, i) {
      if (!s.id || !s.rail) bad('supplies[' + i + '] needs id and rail');
      if (sup[s.id]) bad('two supplies named ' + s.id); sup[s.id] = s;
    });
    function slot(x, name, at) {
      if (!x || !x.use) return null;
      var m = reg[x.use], r = SLOTS[name];
      if (!m) { bad(at + ' uses unknown module "' + x.use + '"'); return null; }
      if (r.kinds && r.kinds.indexOf(m.kind) < 0) bad(at + ': ' + x.use + ' is a ' + m.kind + ' module, which cannot be ' + name + ' (' + r.kinds.join(' or ') + ')');
      else if (!hasPort(m, r.ports)) bad(at + ': ' + x.use + ' has no ' + r.ports.join(' or ') + ' port to join ' + r.what);
      var known = (m.params || []).map(function (p) { return p.id; }).concat(m.extra_params || []);
      Object.keys(x.params || {}).forEach(function (k) { if (known.indexOf(k) < 0) bad(at + ': ' + x.use + ' has no parameter ' + k); });
      if (x.part && env.parts && !env.parts[x.part]) bad(at + ': unknown part "' + x.part + '"');
      return m;
    }
    function feed(id, name, at) {
      if (id == null) return;
      var s = sup[id];
      if (!s) { bad(at + ' is fed from "' + id + '", which is not one of the supplies'); return; }
      if (!s.use) return;                                // a supply with no module yet: described in words only
      var m = reg[s.use];
      if (m && !hasPort(m, SLOTS[name].ports)) bad(at + ' is fed from ' + id + ' (' + s.use + '), which has no ' + SLOTS[name].ports.join(' or ') + ' port');
    }
    if (d.input && d.input.use) slot(d.input, 'input', 'input');
    (d.stages || []).forEach(function (s, i) {
      var at = 'stages[' + i + ']';
      if (s.use && !s.tube) {
        slot(s, 'follower', at);
        Object.keys(s.feeds || {}).forEach(function (p) {
          var m = reg[s.use];
          if (m && !ports(m).some(function (q) { return q.id === p && q.kind === 'dc-in'; })) bad(at + ': ' + s.use + ' has no dc-in port named ' + p);
          feed(s.feeds[p], 'feed', at + '.feeds.' + p);
        });
        return;
      }
      if (env.tubes && !env.tubes[s.tube]) bad(at + ': unknown tube "' + s.tube + '"');
      slot(s.bias, 'bias', at + '.bias');
      if (!s.load || !s.load.use) bad(at + ' needs a load module');
      slot(s.load, 'load', at + '.load');
      slot(s.couple, 'couple', at + '.couple');
      feed(s.feed, 'feed', at + '.feed');
      if (s.bias && s.bias.feed) feed(s.bias.feed, 'feed', at + '.bias.feed');
      if (s.filament) feed(s.filament.feed, 'filament', at + '.filament');
      if (s.heater) feed(s.heater.feed, 'heater', at + '.heater');
    });
    (d.supplies || []).forEach(function (s, i) {
      var at = 'supplies[' + i + ']';
      if (s.use) {
        var m = reg[s.use];
        if (!m) bad(at + ' uses unknown module "' + s.use + '"');
        else if (['supply', 'regulator', 'filament'].indexOf(m.kind) < 0) bad(at + ': ' + s.use + ' is a ' + m.kind + ' module, not a supply');
        else {
          var known = (m.params || []).map(function (p) { return p.id; });
          Object.keys(s.params || {}).forEach(function (k) { if (known.indexOf(k) < 0) bad(at + ': ' + s.use + ' has no parameter ' + k); });
        }
      }
      if (s.from != null && typeof s.from === 'string') {
        if (!sup[s.from]) bad(at + ' comes from "' + s.from + '", which is not one of the supplies');
        else if (sup[s.from].use && reg[sup[s.from].use] && !hasPort(reg[sup[s.from].use], ['dc-out'])) bad(at + ' comes from ' + s.from + ', which gives no DC out');
      }
    });
    return e;
  }

  // ------------------------------------------------------------------ what a module sits in: a design's stage, or the record's example
  /* u = { label, params (as given), tube, va, ia, vg, mu, ra, gm, supplyV, loadOhms, rNext, zsrc, design, stage, example } */
  function valveAt(t, va, ia) {
    if (!t || !t.model) return null;
    var vg = Bench.gridFor(t.model, va, ia / 1000);
    if (vg == null) return null;
    var s = Bench.slopes(t.model, va, vg);
    return { vg: vg, mu: s.mu, ra: s.ra, gm: s.gm };
  }
  function exampleContext(m, tubes) {
    var x = m.example; if (!x) return null;
    var t = tubes[x.tube], v = valveAt(t, x.va_v, x.ia_mA);
    if (!v) return null;
    return { label: 'Example: ' + shortName(t.name) + ' at ' + x.va_v + ' V, ' + x.ia_mA + ' mA', example: true, params: {}, tube: t, va: x.va_v, ia: x.ia_mA / 1000,
             vg: v.vg, mu: v.mu, ra: v.ra, gm: v.gm, loadOhms: null, rNext: null, zsrc: 0, supplyV: null };
  }
  function shortName(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  /* the contexts a module is used in, from the designs; ev(d) returns { chain, res } (the page's cache, or a fresh evaluate) */
  function uses(m, designs, tubes, ev) {
    var out = [];
    designs.forEach(function (d) {
      Designs.modulesUsed(d).forEach(function (u) {
        if (u.use !== m.id) return;
        var n = Designs.normalize(d), x = { label: d.name + ' · ' + u.where, design: d, where: u.where, params: (u.slot && u.slot.params) || {}, stage: u.stage, supply: u.supply, key: u.key };
        if (u.supply != null) {
          var sp = (d.supplies || []).filter(function (s) { return s.id === u.supply; })[0] || {};
          x.supplyV = sp.v; x.mA = sp.mA;
          var from = (d.supplies || []).filter(function (s) { return s.id === sp.from; })[0];
          x.fromV = from ? from.v : null;
          // the current it carries: the stages it feeds
          var fed = n.stages.filter(function (s) { return s.feed === u.supply; });
          if (fed.length) x.mA = fed.reduce(function (a, s) { return a + (s.ia_mA || 0); }, 0);
          // the valves whose filaments it feeds
          var fil = n.stages.filter(function (s) { return s.filament && s.filament.feed === u.supply; })[0];
          if (fil) x.tube = tubes[fil.tube];
        }
        if (u.stage != null) {
          var e = ev(d), cs = e.chain.stages[u.stage], rs = e.res.stages[u.stage], st = n.stages[u.stage];
          if (cs.kind === 'triode') {
            x.tube = tubes[cs.tubeId]; x.va = cs.va; x.ia = cs.ia; x.vg = cs.vg; x.mu = rs.mu; x.ra = rs.ra; x.gm = rs.gm;
            x.rNext = cs.rNext; x.zout = rs.zout; x.supplyV = rs.supply != null ? rs.supply : feedV(d, st.feed);
            x.loadOhms = e.chain.load.ohms; x.last = u.stage === e.chain.stages.length - 1;
            if (u.key === 'couple') { x.zsrc = rs.zout; x.va = cs.va; }
            if (st.bias && st.bias.feed) { var bf = supplyById(d, st.bias.feed); x.biasRail = bf && bf.from ? feedV(d, bf.from) : bf && bf.v; }
          } else {
            x.ia = cs.ia; x.gain = cs.gain; x.rout = cs.rout;
            x.rails = Object.keys(st.feeds || {}).map(function (p) { return feedV(d, st.feeds[p]); }).filter(num);
            var nxt = e.chain.stages[u.stage + 1];
            if (nxt && nxt.kind === 'triode') { x.nextBias = nxt.vg; x.nextTube = tubes[nxt.tubeId]; }
          }
        }
        if (u.where === 'input') { x.input = true; var c0 = e0(d, ev); x.rNext = c0 && c0.rIn; }
        out.push(x);
      });
    });
    return out;
  }
  function e0(d, ev) { var e = ev(d); return e.chain.stages[0]; }
  function supplyById(d, id) { return (d.supplies || []).filter(function (x) { return x.id === id; })[0] || null; }
  function feedV(d, id) { var s = supplyById(d, id); return s ? s.v : null; }

  // ------------------------------------------------------------------ what each model kind computes
  function biasOf(m, p, ia, tube) {
    switch (m.model.cathode) {
      case 'bypassed': case 'unbypassed': return p.r_ohm * ia;
      case 'filament-bias': return p.r_ohm * ((p.filament_a || 0) + ia) + (tube && tube.filament ? tube.filament.v / 2 : 0);
      case 'diodes': return (p.n || 1) * m.model.vf_v;
      case 'fixed': return Math.abs(p.v);
    }
    return null;
  }
  // the complex impedance a plate load presents at f (ohms, [re, im])
  function cx(re, im) { return [re, im || 0]; }
  function cadd(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function cmul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
  function cdiv(a, b) { var d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; }
  function cpar(a, b) { return cdiv(cmul(a, b), cadd(a, b)); }
  function cabs(a) { return Math.hypot(a[0], a[1]); }
  function loadZ(m, p, u, f) {
    var w = TAU * f;
    switch (m.model.load) {
      case 'resistor': return cx(p.r_ohm);
      case 'choke': return cx(p.dcr_ohm || 0, w * p.l_h);
      case 'ccs': return cx(p.r_dyn_ohm);
      case 'mu-follower': return cx(p.r_dyn_ohm != null ? p.r_dyn_ohm : m.model.r_dyn_ohm);
      case 'transformer': {
        var tap = p.taps ? Designs.pickTap({ taps: p.taps, tap: p.tap }, u && u.tap) : null;
        var n = tap ? tap.ratio : p.ratio, rs = tap && tap.rs_ohm != null ? tap.rs_ohm : (p.rs_ohm || 0);
        var rl = m.id === 'interstage-transformer' ? Bench.par(p.damping_ohm, u && u.rNext) : (u && u.loadOhms) || 8;
        var refl = cx(n * n * (rl + rs));
        return cadd(cx(p.rp_ohm || 0), p.lp_h ? cpar(cx(0, w * p.lp_h), refl) : refl);
      }
    }
    return cx(NaN);
  }
  // gain from grid to plate with this load, |mu Z / (ra + Z)| (no cathode resistance)
  function plateGain(u, Z) { return u.mu * cabs(Z) / cabs(cadd(cx(u.ra), Z)); }
  var FORMULAS = {
    worst_source_ohm: function (p) { var mx = 0; for (var i = 0; i <= 1000; i++) { var a = i / 1000; mx = Math.max(mx, p.r_ohm * a * (1 - a)); } return mx; },
    v_out: function (p) { return p.v_in - p.r_ohm * p.mA / 1000; },
    heat_w: function (p) { return (p.raw_v - p.filament_v - (p.bias_v || 0)) * p.a; },
    headroom_v: function (p) { return p.raw_v - p.filament_v - (p.bias_v || 0); },
    series_heat_w: function (p) { return (p.v_in - p.v_out) * (p.shunt_mA + p.load_mA) / 1000; },
    shunt_heat_w: function (p) { return p.v_out * p.shunt_mA / 1000; }
  };

  /* the module's numbers at parameters p, in context u (a design's stage or the example; may be null).
     Each: { v, unit, label, sub, assumed } */
  function stats(m, p, u) {
    var o = [], mk = m.model.kind, A = assumed(m).map(function (a) { return a.path; });
    var isA = function (k) { return A.indexOf('model.' + k) >= 0; };
    function s(v, unit, label, sub, as) { o.push({ v: v, unit: unit, label: label, sub: sub || '', assumed: !!as }); }
    if (mk === 'cathode-bias') {
      var ia = u && u.ia != null ? u.ia : null, c = m.model.cathode;
      if (c === 'fixed') { s(-Math.abs(p.v), 'V', 'grid bias', 'from a negative supply'); if (u && u.biasRail) s(u.biasRail, 'V', 'bias rail', 'before the regulator'); }
      else if (c === 'diodes') { s(biasOf(m, p, 0), 'V', 'bias', p.n + ' × ' + m.model.vf_v + ' V', isA('vf_v')); s(0, 'Ω', 'resistance left in the cathode', 'dynamic resistance not modelled'); }
      else if (ia != null) {
        var b = biasOf(m, p, ia, u.tube);
        s(b, 'V', 'bias at ' + fmtNum(ia * 1000) + ' mA', c === 'filament-bias' ? 'from the filament mid-point' : 'R × I');
        var i2 = c === 'filament-bias' ? (p.filament_a || 0) + ia : ia;
        s(p.r_ohm * i2 * i2, 'W', 'heat in the resistor', c === 'filament-bias' ? 'filament and plate current' : '');
        if (u.vg != null) s(-Math.abs(u.vg), 'V', 'the valve needs', 'bench, ' + shortName(u.tube.name) + ' at ' + fmtNum(u.va) + ' V');
      } else s(p.r_ohm, 'Ω', 'resistor');
      if (c === 'bypassed' && p.c_uF) s(1 / (TAU * p.r_ohm * p.c_uF * 1e-6), 'Hz', 'R-C corner', '1 / 2πRC');
    } else if (mk === 'plate-load') {
      var Z = loadZ(m, p, u, F_TEST);
      s(cabs(Z), 'Ω', 'on the plate at 1 kHz', m.model.load === 'transformer' ? 'reflected load and copper' : '', m.model.load === 'mu-follower' && isA('r_dyn_ohm'));
      if (u && u.mu) s(plateGain(u, Z), '×', 'grid to plate at 1 kHz', shortName(u.tube.name) + ', µ ' + u.mu.toFixed(1) + ', ra ' + fmtNum(u.ra) + ' Ω', m.model.load === 'mu-follower' && isA('r_dyn_ohm'));
      if (m.model.load === 'transformer' && p.lp_h) s(lowCorner(m, p, u), 'Hz', 'low corner', 'primary inductance against the source');
      if (m.model.load === 'resistor' && u && u.ia) s(p.r_ohm * u.ia, 'V', 'DC drop', 'R × I, added to the supply');
      if (m.model.load === 'choke' && u && u.ia) s((p.dcr_ohm || 0) * u.ia, 'V', 'DC drop', 'copper only');
      if (m.model.load === 'mu-follower') s(m.model.rout_ohm, 'Ω', 'output resistance', 'from its OUT terminal', isA('rout_ohm'));
    } else if (mk === 'coupling-cap') {
      var rsrc = u && u.zsrc ? u.zsrc : 0;
      s(1 / (TAU * p.c_uF * 1e-6 * (p.rg_ohm + rsrc)), 'Hz', 'low −3 dB', rsrc ? 'with the stage\'s ' + fmtNum(rsrc) + ' Ω out' : 'from a low impedance');
      s(p.rg_ohm, 'Ω', 'grid leak', 'the next stage\'s input');
      if (u && u.va) s(u.va, 'V', 'DC across it', 'the plate\'s voltage');
    } else if (mk === 'follower') {
      s(m.model.gain, '×', 'gain', 'source follower', isA('gain'));
      s(m.model.rout_ohm + (p.series_ohm || 0), 'Ω', 'into the grid', fmtNum(m.model.rout_ohm) + ' Ω + ' + fmtNum(p.series_ohm || 0) + ' Ω stopper', isA('rout_ohm'));
      s(p.ia_mA, 'mA', 'standing current');
    } else if (mk === 'input') {
      if (m.model.input === 'volume') { s(p.r_ohm / 4, 'Ω', 'worst source resistance', 'at the −6 dB setting'); s(p.r_ohm, 'Ω', 'load on the source'); }
      else { s(p.r_ohm, 'Ω', 'load on the source', 'the grid leak'); s(0, 'Ω', 'added in the path', 'the source drives the grid'); }
    } else if (mk === 'rc-decouple') {
      var vo = FORMULAS.v_out(p);
      s(vo, 'V', 'out', fmtNum(p.v_in) + ' V − R × I');
      s(p.r_ohm * Math.pow(p.mA / 1000, 2), 'W', 'heat in R');
      s(rippleDb(p, 100), 'dB', 'ripple at 100 Hz', 'one R-C pole');
    } else if (mk === 'filament-regulator') {
      s(FORMULAS.heat_w(p), 'W', 'heat in the regulator', '(raw − filament − bias) × I');
      s(FORMULAS.headroom_v(p), 'V', 'headroom', 'the note asks at least ' + m.model.headroom_v + ' V');
      s(p.a, 'A', 'filament current');
    } else if (mk === 'shunt-regulator') {
      s(FORMULAS.series_heat_w(p), 'W', 'series half', '(in − out) × total current');
      s(FORMULAS.shunt_heat_w(p), 'W', 'shunt half', 'out × shunt current');
      s(p.v_in - p.v_out, 'V', 'dropped', fmtNum(p.v_in) + ' V in, ' + fmtNum(p.v_out) + ' V out');
    }
    return o;
  }
  function rippleDb(p, f) { return -20 * Math.log10(Math.hypot(1, TAU * f * p.r_ohm * p.c_uF * 1e-6)); }
  // where a transformer's primary inductance takes the stage 3 dB down: (source ∥ reflected) / (2π Lp)
  function lowCorner(m, p, u) {
    var Z = loadZ(m, p, u, 1e6), refl = cabs(cadd(Z, cx(-(p.rp_ohm || 0))));
    var src = u && u.ra ? u.ra + (p.rp_ohm || 0) : (p.rp_ohm || 0);
    return Bench.par(src || 1e-9, refl) / (TAU * p.lp_h);
  }
  function solve(f, lo, hi) {
    var flo = f(lo), fhi = f(hi);
    if (!num(flo) || !num(fhi) || flo * fhi > 0) return null;
    for (var i = 0; i < 80; i++) { var mid = (lo + hi) / 2, fm = f(mid); if (!num(fm)) return null; if (fm * flo > 0) { lo = mid; flo = fm; } else hi = mid; }
    return (lo + hi) / 2;
  }

  /* the behaviour plot(s): [{ title, x:{label, unit, log}, y:{label, unit, log}, series:[{pts, label, tone, dash}],
     marks:[{x, y, label, tone}], band:{y0, y1, label}, vline/hline:{x|y, label, tone}, note }] */
  function behaviour(m, p, u) {
    var mk = m.model.kind, out = [];
    function logspace(a, b, n) { var r = []; for (var i = 0; i < n; i++) r.push(a * Math.pow(b / a, i / (n - 1))); return r; }
    if (mk === 'cathode-bias') {
      var ia0 = u && u.ia ? u.ia : (m.model.cathode === 'fixed' ? 0.08 : 0.01), xs = [], need = [], line = [];
      for (var i = 0; i <= 60; i++) xs.push(ia0 * 2 * i / 60);
      xs.forEach(function (I) { line.push([I * 1000, biasOf(m, p, I, u && u.tube)]); });
      var pl = { title: 'Bias against current', x: { label: 'cathode current', unit: 'mA' }, y: { label: 'bias', unit: 'V', from0: true },
                 series: [{ pts: line, label: m.short, tone: 'brass' }], marks: [] };
      if (u && u.tube && u.va) {
        xs.forEach(function (I) { if (I < 0.15 * ia0) return; var vg = Bench.gridFor(u.tube.model, u.va, I); if (vg != null) need.push([I * 1000, Math.abs(vg)]); });
        pl.series.push({ pts: need, label: shortName(u.tube.name) + ' at ' + fmtNum(u.va) + ' V needs', tone: 'ok' });
        var cross = solve(function (I) { var vg = Bench.gridFor(u.tube.model, u.va, I); return vg == null ? NaN : biasOf(m, p, I, u.tube) - Math.abs(vg); }, 0.15 * ia0, 2 * ia0);
        var cmA = cross != null ? Number((cross * 1000).toPrecision(3)) : null;
        if (cross != null && Math.abs(cross / u.ia - 1) < 0.04) pl.marks.push({ x: cross * 1000, y: biasOf(m, p, cross, u.tube), label: 'settles at ' + fmtNum(cmA) + ' mA, the design\'s point', tone: 'brass' });
        else {
          pl.marks.push({ x: u.ia * 1000, y: Math.abs(u.vg), label: 'the design: ' + fmtNum(u.ia * 1000) + ' mA', tone: 'text' });
          if (cross != null) pl.marks.push({ x: cross * 1000, y: biasOf(m, p, cross, u.tube), label: 'settles at ' + fmtNum(cmA) + ' mA', tone: 'brass' });
        }
        pl.note = 'Green: the bias the valve needs for each current at ' + fmtNum(u.va) + ' V, from its model. Brass: what this module gives. Where they cross is where the stage settles.';
      }
      out.push(pl);
    } else if (mk === 'plate-load') {
      var fs = logspace(10, 1e5, 61), z = fs.map(function (f) { return [f, cabs(loadZ(m, p, u, f))]; });
      out.push({ title: 'Load on the plate', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'impedance', unit: 'Ω', log: true },
                 series: [{ pts: z, label: m.short, tone: 'brass' }], marks: [{ x: 1000, y: cabs(loadZ(m, p, u, 1000)), label: 'at 1 kHz', tone: 'text' }],
                 note: m.model.load === 'transformer' ? 'The reflected load in parallel with the primary inductance, plus the primary copper. Leakage and winding capacitance, which set the top end, come with Phase 6.' :
                       m.model.load === 'choke' ? 'An inductor\'s reactance rises with frequency; at the bottom of the band the load falls to its copper.' : 'Flat: the bench models no capacitance on this load yet (Phase 6).' });
      if (u && u.mu) {
        var g = fs.map(function (f) { return [f, 20 * Math.log10(plateGain(u, loadZ(m, p, u, f)))]; });
        out.push({ title: 'Gain, grid to plate', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'gain', unit: 'dB' },
                   series: [{ pts: g, label: shortName(u.tube.name), tone: 'brass' }], hline: { y: 20 * Math.log10(u.mu), label: 'µ = ' + u.mu.toFixed(1), tone: 'faint' },
                   note: 'µ Z / (ra + Z) with the valve\'s µ and ra at ' + fmtNum(u.va) + ' V, ' + fmtNum(u.ia * 1000) + ' mA. The higher the load against ra, the nearer the gain comes to µ.' });
      }
    } else if (mk === 'coupling-cap') {
      var rs2 = u && u.zsrc ? u.zsrc : 0, fc = 1 / (TAU * p.c_uF * 1e-6 * (p.rg_ohm + rs2));
      var h = logspace(0.5, 1000, 61).map(function (f) { return [f, -10 * Math.log10(1 + Math.pow(fc / f, 2))]; });
      out.push({ title: 'The high-pass it makes', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'level', unit: 'dB' },
                 series: [{ pts: h, label: m.short, tone: 'brass' }], marks: [{ x: fc, y: -3.01, label: fmtNum(Number(fc.toPrecision(3))) + ' Hz', tone: 'text' }],
                 note: 'One pole: C into the grid leak' + (rs2 ? ' plus the stage\'s own output resistance' : '') + '. The design\'s other low-frequency elements add their own.' });
    } else if (mk === 'input' && m.model.input === 'volume') {
      var pts = [];
      for (var k = 0; k <= 80; k++) { var db = -40 * k / 80, a = Math.pow(10, db / 20); pts.push([db, p.r_ohm * a * (1 - a)]); }
      out.push({ title: 'Source resistance the grid sees', x: { label: 'setting', unit: 'dB' }, y: { label: 'resistance', unit: 'Ω', from0: true },
                 series: [{ pts: pts, label: m.short, tone: 'brass' }], marks: [{ x: -6.02, y: p.r_ohm / 4, label: 'R / 4 at −6 dB', tone: 'text' }],
                 note: 'Fed from a low impedance, the wiper sees the two halves of the track in parallel: R a (1 − a), largest at half voltage.' });
    } else if (mk === 'rc-decouple') {
      var cur = [], mA0 = p.mA;
      for (var j = 0; j <= 40; j++) { var I2 = 2 * mA0 * j / 40; cur.push([I2, p.v_in - p.r_ohm * I2 / 1000]); }
      out.push({ title: 'Voltage out against current', x: { label: 'current', unit: 'mA' }, y: { label: 'out', unit: 'V' },
                 series: [{ pts: cur, label: m.short, tone: 'dc' }], marks: [{ x: mA0, y: FORMULAS.v_out(p), label: fmtNum(Number(FORMULAS.v_out(p).toPrecision(4))) + ' V at ' + fmtNum(mA0) + ' mA', tone: 'text' }] });
      out.push({ title: 'Ripple let through', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'level', unit: 'dB' },
                 series: [{ pts: logspace(10, 1e4, 61).map(function (f) { return [f, rippleDb(p, f)]; }), label: m.short, tone: 'dc' }],
                 marks: [{ x: 100, y: rippleDb(p, 100), label: '100 Hz', tone: 'text' }, { x: 120, y: rippleDb(p, 120), label: '120 Hz', tone: 'faint' }],
                 note: 'One pole, 1 / (2πRC). The capacitor\'s own resistance, which sets a floor, is left out.' });
    } else if (mk === 'filament-regulator') {
      var lo = p.filament_v + (p.bias_v || 0), ok = [], short = [];
      for (var r = 0; r <= 48; r++) { var raw = lo + 12 * r / 48, hw = (raw - lo) * p.a; (raw - lo >= m.model.headroom_v - 1e-9 ? ok : short).push([raw, hw]); }
      if (short.length && ok.length) short.push(ok[0]);
      out.push({ title: 'Heat against raw DC', x: { label: 'raw DC', unit: 'V' }, y: { label: 'heat', unit: 'W', from0: true },
                 series: [{ pts: short, label: 'below the minimum', tone: 'hot', dash: true }, { pts: ok, label: m.short, tone: 'brass' }],
                 band: { y0: m.model.heat_band_w[0], y1: m.model.heat_band_w[1], label: 'the note\'s ' + m.model.heat_band_w[0] + ' to ' + m.model.heat_band_w[1] + ' W' },
                 marks: [{ x: p.raw_v, y: FORMULAS.heat_w(p), label: fmtNum(p.raw_v) + ' V raw', tone: 'text' }],
                 note: 'Everything the filament' + (p.bias_v ? ' and its bias resistor do' : ' does') + ' not take becomes heat on the heatsink. Below ' + m.model.headroom_v + ' V of headroom the note says the regulator no longer regulates.' });
    } else if (mk === 'shunt-regulator') {
      var tot = p.shunt_mA + p.load_mA, se = [], sh = [];
      for (var q = 0; q <= 40; q++) { var L = tot * q / 40; se.push([L, (p.v_in - p.v_out) * tot / 1000]); sh.push([L, p.v_out * (tot - L) / 1000]); }
      out.push({ title: 'Where the heat goes', x: { label: 'load current', unit: 'mA' }, y: { label: 'heat', unit: 'W', from0: true },
                 series: [{ pts: se, label: 'series half', tone: 'dc' }, { pts: sh, label: 'shunt half', tone: 'brass' }],
                 marks: [{ x: p.load_mA, y: FORMULAS.shunt_heat_w(p), label: 'at ' + fmtNum(p.load_mA) + ' mA', tone: 'text' }],
                 note: 'The current source on top passes a fixed total; whatever the load does not take, the shunt does. So the shunt runs hottest with no load.' });
    } else if (mk === 'follower') {
      var ro = [];
      for (var t = 0; t <= 44; t++) { var sr = 2200 * t / 44; ro.push([sr, m.model.rout_ohm + sr]); }
      out.push({ title: 'Resistance driving the grid', x: { label: 'grid stopper', unit: 'Ω' }, y: { label: 'resistance', unit: 'Ω', from0: true },
                 series: [{ pts: ro, label: m.short, tone: 'brass' }], marks: [{ x: p.series_ohm || 0, y: m.model.rout_ohm + (p.series_ohm || 0), label: fmtNum(p.series_ohm || 0) + ' Ω stopper', tone: 'text' }],
                 note: 'The follower\'s own output resistance (assumed) plus the stopper after it. The stopper, not the MOSFET, sets most of it.' });
    }
    return out;
  }

  /* the safety line, from the model and where the module is used */
  function safety(m, p, us) {
    var mk = m.model.kind, vmax = function (f) { var v = 0; (us || []).forEach(function (u) { var x = f(u); if (num(x) && Math.abs(x) > Math.abs(v)) v = x; }); return v; };
    var hv = function (v) { return Math.abs(v) > 60; };
    if (mk === 'cathode-bias') {
      if (m.model.cathode === 'fixed') { var rail = vmax(function (u) { return u.biasRail; }) || p.v; return { hv: hv(rail), text: 'Negative supply: ' + fmtNum(p.v) + ' V at the grid' + (rail && rail !== p.v ? ', from a ' + fmtNum(rail) + ' V rail' : '') + '. If the bias fails the valve runs away: fit a fuse or a current limit in the cathode or filament return.' }; }
      var b = vmax(function (u) { return u.ia != null ? biasOf(m, paramsFor(m, u.params), u.ia, u.tube) : null; }) || (m.model.cathode === 'diodes' ? biasOf(m, p, 0) : null);
      return { hv: hv(b), text: (b ? 'Up to ' + fmtNum(Number(b.toPrecision(3))) + ' V across it where used. ' : '') + (hv(b) ? 'Above 60 V: treat the cathode as live. ' : 'Low voltage, but it sits under a valve on a high-voltage supply. ') + (m.model.cathode === 'filament-bias' ? 'It carries the filament current: rate it well above R × I².' : '') };
    }
    if (mk === 'plate-load' || mk === 'coupling-cap') {
      var v = vmax(function (u) { return u.supplyV || u.va; });
      return { hv: true, text: (v ? 'Up to ' + fmtNum(Number(v.toPrecision(3))) + ' V where used. ' : 'Carries the plate supply. ') + (mk === 'coupling-cap' ? 'The capacitor holds the plate\'s DC after switch-off.' : 'B+ is on it whenever the amplifier is on, and the supply capacitors hold it after switch-off.') };
    }
    if (mk === 'follower') {
      var rails = []; (us || []).forEach(function (u) { (u.rails || []).forEach(function (r) { rails.push(r); }); });
      var span = rails.length ? Math.max.apply(null, rails) - Math.min.apply(null, rails) : null;
      return { hv: true, text: rails.length ? 'Between ' + fmtNum(Math.max.apply(null, rails)) + ' V and ' + fmtNum(Math.min.apply(null, rails)) + ' V: ' + fmtNum(span) + ' V across the board.' : 'Runs between a positive rail and a high negative one.' };
    }
    if (mk === 'input') return { hv: false, text: 'Line level only. Its ground is the amplifier\'s signal ground.' };
    if (mk === 'rc-decouple') return { hv: hv(p.v_in), text: 'Carries the rail: up to ' + fmtNum(p.v_in) + ' V at its input' + (hv(p.v_in) ? ', and its capacitor holds the charge after switch-off.' : '.') };
    if (mk === 'filament-regulator') return { hv: false, text: 'Low voltage, but ' + fmtNum(Number(FORMULAS.heat_w(p).toPrecision(3))) + ' W of heat: mount it on its heatsink, away from capacitors.' + (p.bias_v ? ' With filament bias its output sits ' + fmtNum(p.bias_v) + ' V above ground.' : '') };
    if (mk === 'shunt-regulator') return { hv: true, text: 'High voltage: ' + fmtNum(p.v_in) + ' V at its input, ' + fmtNum(p.v_out) + ' V out. Its heatsinks can be live.' };
    return { hv: !!(m.footprint || {}).hv, text: '' };
  }

  // ------------------------------------------------------------------ checks (run in the build; shown on the page)
  function runChecks(m, env) {
    return (m.checks || []).map(function (c) {
      try { return runCheck(m, c, env); }
      catch (e) { return { check: c, label: c.label, verdict: 'not modelled', error: e.message, rows: [] }; }
    });
  }
  function within(model, known, tol) {
    if (!num(model) || !num(known)) return 'not modelled';
    return Math.abs(model - known) <= (tol.rel != null ? tol.rel * Math.abs(known) : tol.abs) ? 'agrees' : 'differs';
  }
  function runCheck(m, c, env) {
    var tol = c.tolerance || { rel: 0.05 }, r = { check: c, label: c.label, unit: c.unit || '', note: c.bench_note || null };
    var A = assumed(m).map(function (a) { return a.path; });
    if (c.kind === 'bias_vs_bench') {
      var d = Designs.normalize(env.designs[c.design]), st = d.stages[c.stage], t = env.tubes[st.tube];
      var raw = (env.designs[c.design].stages[c.stage].bias || {}), p = paramsFor(m, raw.params);
      var vg = Bench.gridFor(t.model, st.va_v, st.ia_mA / 1000);
      r.known = vg == null ? null : Math.abs(vg); r.model = biasOf(m, p, st.ia_mA / 1000, t); r.unit = 'V';
      r.knownWhat = 'bench, ' + shortName(t.name) + ' at ' + st.va_v + ' V, ' + st.ia_mA + ' mA'; r.modelWhat = 'this module';
      r.verdict = within(r.model, r.known, tol); r.assumed = A.length > 0;
      return r;
    }
    if (c.kind === 'claims') {
      var rows = Designs.checkClaims(env.designs[c.design], env.tubes).filter(function (x) { return c.claim_kinds.indexOf(x.claim.kind) >= 0; });
      r.rows = rows.map(function (x) { return { text: x.claim.text, known: x.claim.value, model: x.bench, unit: Designs.UNITS[x.claim.kind], verdict: x.verdict, note: x.claim.bench_note || null }; });
      var unexplained = rows.filter(function (x) { return x.verdict !== 'agrees' && !x.claim.bench_note; }).length;
      var explained = rows.filter(function (x) { return x.verdict !== 'agrees' && x.claim.bench_note; }).length;
      r.verdict = !rows.length ? 'not modelled' : unexplained || explained ? 'differs' : 'agrees';
      if (!unexplained && explained) r.note = 'The design page explains the difference.';
      r.knownWhat = 'the author'; r.modelWhat = 'bench'; r.assumed = A.length > 0;
      return r;
    }
    if (c.kind === 'formula') {
      var pf = paramsFor(m, c.at);
      r.model = FORMULAS[c.formula](pf); r.modelWhat = 'this module';
      if (c.value != null) { r.known = c.value; r.knownWhat = c.source_design ? 'the record' : 'by hand'; r.verdict = within(r.model, r.known, tol); }
      else { r.band = [c.min, c.max]; r.knownWhat = c.max != null ? 'the note: ' + c.min + ' to ' + c.max : 'the note: at least ' + c.min; r.verdict = num(r.model) && r.model >= c.min - 1e-9 && (c.max == null || r.model <= c.max + 1e-9) ? 'agrees' : 'differs'; }
      return r;
    }
    if (c.kind === 'gain_formula') {
      var tb = env.tubes[c.tube], ch = { stages: [{ kind: 'triode', tube: tb.model, limits: tb.limits, va: c.va_v, ia: c.ia_mA / 1000, rk_ac: 0, cathode: { kind: 'bypassed' }, load: { kind: 'ccs', r_dyn: c.r_dyn_ohm } }], load: { ohms: 1e15 } };
      Bench.prepare(ch);
      var s = ch.stages[0], sm = s.small;
      r.model = Math.abs(Bench.stageGain(s)); r.known = sm.mu * c.r_dyn_ohm / (c.r_dyn_ohm + sm.ra); r.unit = '×';
      r.knownWhat = 'µ R / (R + ra), µ ' + sm.mu.toFixed(2) + ', ra ' + Math.round(sm.ra) + ' Ω'; r.modelWhat = 'bench';
      r.verdict = within(r.model, r.known, tol);
      return r;
    }
    r.verdict = 'not modelled';
    return r;
  }
  // a module's verdict over its checks: a difference the record explains does not count against it
  function verdictOf(results) {
    if (!results || !results.length) return 'no checks';
    var unexplained = results.some(function (r) { return r.verdict === 'differs' && !r.note; });
    if (unexplained) return 'differs';
    return results.every(function (r) { return r.verdict === 'agrees'; }) ? 'agrees' : results.some(function (r) { return r.verdict === 'differs'; }) ? 'differs, explained' : 'partly modelled';
  }

  // ------------------------------------------------------------------ the open view's waveforms (one cycle of the test tone)
  /* nodes: [{ id, label, dc, a (samples, AC part), unit, tone }]; scale words say what was put in */
  function waves(m, p, u, N) {
    N = N || 96;
    var sin = function (amp, ph) { var a = []; for (var k = 0; k < N; k++) a.push(amp * Math.sin(TAU * k / N + (ph || 0))); return a; };
    var mk = m.model.kind, out = { nodes: [], put: '' };
    var vgAc = u && u.vg ? 0.5 * Math.abs(u.vg) : 1;
    if (mk === 'cathode-bias') {
      var ia = u && u.ia ? u.ia : 0.01, ic = 0.4 * ia, c = m.model.cathode;
      out.put = 'a signal current of ±' + fmtNum(Number((ic * 1000).toPrecision(2))) + ' mA at 1 kHz';
      out.nodes.push({ id: 'ik', label: 'cathode current', dc: ia, a: sin(ic), unit: 'A', tone: 'brass' });
      if (c === 'bypassed') {
        var Zk = cpar(cx(p.r_ohm), cx(0, -1 / (TAU * F_TEST * p.c_uF * 1e-6))), ph = Math.atan2(Zk[1], Zk[0]);
        out.nodes.push({ id: 'vk', label: 'cathode', dc: p.r_ohm * ia, a: sin(ic * cabs(Zk), ph), unit: 'V', tone: 'dc' });
      } else if (c === 'unbypassed') out.nodes.push({ id: 'vk', label: 'cathode', dc: p.r_ohm * ia, a: sin(ic * p.r_ohm), unit: 'V', tone: 'dc' });
      else if (c === 'filament-bias') out.nodes.push({ id: 'vk', label: 'filament return', dc: p.r_ohm * ((p.filament_a || 0) + ia), a: sin(ic * p.r_ohm), unit: 'V', tone: 'dc' });
      else if (c === 'diodes') out.nodes.push({ id: 'vk', label: 'cathode', dc: biasOf(m, p, ia), a: sin(0), unit: 'V', tone: 'dc' });
      else if (c === 'fixed') { out.put = 'a drive of ±' + fmtNum(Number((0.5 * Math.abs(p.v)).toPrecision(2))) + ' V'; out.nodes = [{ id: 'vg', label: 'grid', dc: -Math.abs(p.v), a: sin(0.5 * Math.abs(p.v)), unit: 'V', tone: 'brass' }, { id: 'vn', label: 'bias supply', dc: -Math.abs(p.v), a: sin(0), unit: 'V', tone: 'dc' }]; }
      return out;
    }
    if (mk === 'plate-load') {
      var Z = loadZ(m, p, u, F_TEST), ra = u && u.ra ? u.ra : 10000, mu = u && u.mu ? u.mu : 20;
      var iac = mu * vgAc / cabs(cadd(cx(ra), Z)), vp = iac * cabs(Z), ph2 = Math.atan2(Z[1], Z[0]) - Math.atan2(Z[1], ra + Z[0]);
      out.put = 'a grid drive of ±' + fmtNum(Number(vgAc.toPrecision(2))) + ' V at 1 kHz' + (u && u.tube ? ' on a ' + shortName(u.tube.name) : '');
      out.nodes.push({ id: 'g', label: 'grid', dc: u && u.vg != null ? u.vg : 0, a: sin(vgAc), unit: 'V', tone: 'brass' });
      out.nodes.push({ id: 'p', label: 'plate', dc: u && u.va ? u.va : 0, a: sin(-vp, ph2), unit: 'V', tone: 'brass' });
      if (m.model.load === 'transformer') {
        var tap = p.taps ? Designs.pickTap({ taps: p.taps, tap: p.tap }, u && u.tap) : null, n = tap ? tap.ratio : p.ratio;
        out.nodes.push({ id: 's', label: m.id === 'interstage-transformer' ? 'secondary' : 'output', dc: 0, a: sin(-vp / n, ph2), unit: 'V', tone: 'brass' });
      } else if (m.model.load === 'mu-follower') out.nodes.push({ id: 'o', label: 'OUT terminal', dc: u && u.va ? u.va : 0, a: sin(-vp, ph2), unit: 'V', tone: 'brass' });
      return out;
    }
    if (mk === 'coupling-cap') {
      var amp = u && u.va ? 0.2 * u.va : 20, fc = 1 / (TAU * p.c_uF * 1e-6 * (p.rg_ohm + (u && u.zsrc || 0))), hh = 1 / Math.hypot(1, fc / F_TEST);
      out.put = 'a plate swing of ±' + fmtNum(Number(amp.toPrecision(2))) + ' V at 1 kHz';
      out.nodes.push({ id: 'pl', label: 'plate side', dc: u && u.va ? u.va : 150, a: sin(amp), unit: 'V', tone: 'brass' });
      out.nodes.push({ id: 'gr', label: 'grid side', dc: u && u.nextBias != null ? u.nextBias : 0, a: sin(amp * hh, Math.atan(fc / F_TEST)), unit: 'V', tone: 'brass' });
      return out;
    }
    if (mk === 'input') {
      out.put = '1 V peak from the source';
      out.nodes.push({ id: 'in', label: 'input', dc: 0, a: sin(1), unit: 'V', tone: 'brass' });
      out.nodes.push({ id: 'w', label: m.model.input === 'volume' ? 'wiper at −6 dB' : 'grid', dc: 0, a: sin(m.model.input === 'volume' ? 0.5 : 1), unit: 'V', tone: 'brass' });
      return out;
    }
    if (mk === 'rc-decouple') {
      var rip = 1, at100 = Math.pow(10, rippleDb(p, 100) / 20), ph3 = -Math.atan(TAU * 100 * p.r_ohm * p.c_uF * 1e-6);
      out.put = '1 V of 100 Hz ripple on the rail, for scale; one cycle here is one ripple cycle';
      out.nodes.push({ id: 'ri', label: 'rail', dc: p.v_in, a: sin(rip), unit: 'V', tone: 'dc' });
      out.nodes.push({ id: 'ro', label: 'out', dc: FORMULAS.v_out(p), a: sin(rip * at100, ph3), unit: 'V', tone: 'dc' });
      return out;
    }
    return out;
  }

  return {
    KINDS: KINDS, KIND_ORDER: KIND_ORDER, PORT_KINDS: PORT_KINDS, SLOTS: SLOTS, FORMULAS: FORMULAS,
    defaults: defaults, paramsFor: paramsFor, modelNumbers: modelNumbers, assumed: assumed, sourced: sourced, bom: bom, fmtNum: fmtNum,
    validate: validate, validateDesign: validateDesign, uses: uses, exampleContext: exampleContext, valveAt: valveAt,
    stats: stats, behaviour: behaviour, safety: safety, waves: waves, runChecks: runChecks, verdictOf: verdictOf,
    biasOf: biasOf, loadZ: loadZ, ports: ports
  };
});
