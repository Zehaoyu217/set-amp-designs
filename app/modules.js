/* SET amp designs: modules (SPEC 3). window.Modules in the browser (load bench.js, designs.js and supply.js first);
   require('./modules.js') in Node.
   A module is a sub-circuit with typed ports, parameters, a model the bench computes, checks it must pass, a parts
   list, a footprint and designers' reports. This file knows each model kind: the numbers it gives, the plot of its
   behaviour, its safety line, the waveforms for its open view, and how its checks run. The build and the pages
   both use it, so a number on a module page is the number the build checked. Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./bench.js'), require('./designs.js'), require('./supply.js'));
  else root.Modules = factory(root.Bench, root.Designs, root.Supply);
})(typeof self !== 'undefined' ? self : this, function (Bench, Designs, Supply) {
  'use strict';
  var TAU = 2 * Math.PI, F_TEST = 1000;

  var KINDS = { input: 'Input', bias: 'Bias', 'plate-load': 'Plate load', screen: 'Screen supply', coupling: 'Coupling', buffer: 'Buffer', supply: 'Supply', regulator: 'Regulator', filament: 'Filament and heater supply' };
  var KIND_ORDER = ['input', 'bias', 'plate-load', 'screen', 'coupling', 'buffer', 'supply', 'regulator', 'filament'];
  var PORT_KINDS = ['signal-in', 'signal-out', 'plate', 'cathode', 'grid', 'screen', 'filament', 'dc-in', 'dc-out', 'ac-in', 'ground'];
  var ORIGINS = ['ours', 'generic', 'third-party'];
  var MODEL_KINDS = ['cathode-bias', 'plate-load', 'screen-feed', 'coupling-cap', 'direct', 'parafeed', 'follower', 'input', 'rc-decouple', 'output-tap', 'filament-regulator', 'shunt-regulator',
                     'rectifier-ladder', 'lm317-ccs', 'dc-heater', 'cv-regulator', 'filament-crc', 'reference'];
  var CHECK_KINDS = ['claims', 'bias_vs_bench', 'formula', 'gain_formula', 'supply', 'spice'];
  var STATUS = ['checked', 'to_check'];
  /* the port a design slot joins: the module in the slot must be of one of these kinds and have one of these ports */
  var SLOTS = {
    input: { kinds: ['input'], ports: ['signal-out'], what: 'the first grid' },
    bias: { kinds: ['bias'], ports: ['cathode', 'grid'], what: 'a cathode or a grid return' },
    load: { kinds: ['plate-load', 'coupling'], ports: ['plate'], what: 'a plate' },
    screen: { kinds: ['screen'], ports: ['screen'], what: 'a pentode\'s screen' },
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
      return { path: k, value: get(m, k), quote: b[k].quote, how: b[k].how || null, source: s || { id: b[k].source } };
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
    // when: a line for a part only some designs have, there when that parameter is not 0
    return (m.bom || []).filter(function (b) { return !b.when || (p && p[b.when] > 0); }).map(function (b) {
      var q = typeof b.qty === 'string' ? +subst(b.qty, p) : b.qty;
      // a line may take its part from a parameter (the rectifier the page has chosen, say)
      var part = b.part || (b.part_param && p && p[b.part_param] != null && PARTS[p[b.part_param]] ? p[b.part_param] : null);
      return { ref: b.ref, role: b.role, part: part, spec: b.spec ? subst(b.spec, p) : null, qty: q, per: b.per };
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
      if (l.part_param) {
        var pp = (m.params || []).filter(function (q) { return q.id === l.part_param; })[0];
        if (!pp) bad('bom[' + i + '].part_param names ' + l.part_param + ', which is not a parameter');
        else if (!l.spec) (pp.choices || [pp.default]).forEach(function (c) { if (env && env.parts && !env.parts[c]) bad('bom[' + i + '] takes its part from ' + l.part_param + ', whose choice "' + c + '" is not in the parts bank, and has no spec'); });
      } else if (!l.part && !l.spec) bad('bom[' + i + '] needs a part or a spec');
      if (l.part && env && env.parts && !env.parts[l.part]) bad('bom[' + i + '].part "' + l.part + '" is not in the parts bank');
      if (l.qty == null || !l.per) bad('bom[' + i + '] needs qty and per');
    });
    (m.checks || []).forEach(function (c, i) {
      if (CHECK_KINDS.indexOf(c.kind) < 0) bad('checks[' + i + '].kind must be one of ' + CHECK_KINDS.join(', '));
      if (!c.label) bad('checks[' + i + '] needs a label');
      if ((c.kind === 'claims' || c.kind === 'bias_vs_bench' || c.kind === 'spice') && env && env.designs && !env.designs[c.design]) bad('checks[' + i + '] names an unknown design "' + c.design + '"');
      if (c.kind === 'spice' && (!(c.vout_rms > 0) || !num(c.h2_db) || !c.run)) bad('checks[' + i + '] needs vout_rms, h2_db and the run it comes from');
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
      // a parameter the module marks required has no default that fits every design: give it, or say why the guess
      (m.params || []).forEach(function (p) {
        if (p.required && (x.params || {})[p.id] == null && !x.assumed_note) bad(at + ': ' + x.use + ' needs ' + p.id + ' (' + (p.label || p.id) + '), or an assumed_note saying why its default stands');
      });
      if (x.part && env.parts && !env.parts[x.part]) bad(at + ': unknown part "' + x.part + '"');
      partLinks(x, m, at);
      return m;
    }
    // parts named line by line (slot.parts: { bom ref: part id }), and a part that serves both channels
    function partLinks(x, m, at) {
      var refs = (m.bom || []).map(function (b) { return b.ref; });
      Object.keys(x.parts || {}).forEach(function (r) {
        if (refs.indexOf(r) < 0) bad(at + '.parts names ' + r + ', which is not a line of ' + m.id + "'s parts (" + refs.join(', ') + ')');
        else if (env.parts && !env.parts[x.parts[r]]) bad(at + '.parts.' + r + ': unknown part "' + x.parts[r] + '"');
      });
      if (x.part_channels != null && !(x.part_channels >= 2 && x.part_channels % 1 === 0)) bad(at + '.part_channels must be a whole number of channels, 2 or more');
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
        /* E28: a follower after a line stage's last valve has its gate wired to that plate, and the capacitor after it. Between a
           driver and an output valve it is the other way: the capacitor first, and the grid straight on the follower. */
        var fc = slot(s.couple, 'couple', at + '.couple'), fp = d.stages[i - 1], fw = fp && fp.couple && Designs.isDirect(fp.couple), cap = fc && fc.model && fc.model.kind === 'coupling-cap';
        if (fc && !cap) bad(at + '.couple: only a capacitor may follow a follower');
        if (fw && !cap) bad(at + ': its gate is wired straight to a plate, so its output needs a capacitor (couple)');
        if (cap && !fw) bad(at + '.couple: a capacitor after a follower whose gate is not wired straight to a plate');
        return;
      }
      if (env.tubes && !env.tubes[s.tube]) bad(at + ': unknown tube "' + s.tube + '"');
      slot(s.bias, 'bias', at + '.bias');
      if (!s.load || !s.load.use) bad(at + ' needs a load module');
      slot(s.load, 'load', at + '.load');
      // E30: only a valve run as a pentode has a screen to feed
      if (s.screen && s.screen.use) {
        slot(s.screen, 'screen', at + '.screen');
        if (env.tubes && env.tubes[s.tube] && (env.tubes[s.tube].datasheet || {}).law !== 'pentode') bad(at + '.screen: the bench does not run the ' + env.tubes[s.tube].name + ' as a pentode');
        feed(s.screen.feed, 'feed', at + '.screen.feed');
      }
      var cm = slot(s.couple, 'couple', at + '.couple');
      // E18: a grid wired to a plate sits at its voltage, so the next cathode needs a resistor (or diodes) to ride up on
      if (cm && cm.model && cm.model.kind === 'direct') {
        var nx = d.stages[i + 1], nb = nx && nx.bias && nx.bias.use && reg[nx.bias.use];
        if (!nx) bad(at + '.couple: a direct coupling at the output would put the plate\'s DC on the load');
        else if (nx.tube && nb && nb.model && nb.model.cathode === 'fixed') bad(at + '.couple: the next valve has fixed bias; wired straight to a plate, its cathode needs a resistor to ride up on');
      }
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
          if (s.part && env.parts && !env.parts[s.part]) bad(at + ': unknown part "' + s.part + '"');
          partLinks(s, m, at);
          (m.params || []).forEach(function (p) {
            if (p.required && (s.params || {})[p.id] == null) bad(at + ': ' + s.use + ' needs ' + p.id + ' (' + (p.label || p.id) + '): give it, or give a guess and mark it assumed with the reason');
          });
          // a value the design guesses says so, with a reason, and names one of its parameters (SPEC 3.2 rule 1)
          Object.keys(s.assumed || {}).forEach(function (k) {
            if (known.indexOf(k) < 0) bad(at + '.assumed names ' + k + ', which is not a parameter of ' + s.use);
            else if (typeof s.assumed[k] !== 'string' || !s.assumed[k]) bad(at + '.assumed.' + k + ' needs the reason, in words');
          });
        }
      } else if (s.assumed) bad(at + ' has assumed values but no module to put them in');
      if (s.box != null && (typeof s.box !== 'string' || !s.box)) bad(at + '.box must name the box it sits in');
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
             vg: v.vg, mu: v.mu, ra: v.ra, gm: v.gm, loadOhms: null, rNext: null, zsrc: 0, supplyV: null, screenFeed: x.feed_v || null, vk: Math.abs(v.vg) };
  }
  function shortName(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  /* the contexts a module is used in, from the designs; ev(d) returns { chain, res } (the page's cache, or a fresh evaluate) */
  function uses(m, designs, tubes, ev) {
    var out = [];
    designs.forEach(function (d) {
      Designs.modulesUsed(d).forEach(function (u) {
        if (u.use !== m.id) return;
        var n = Designs.normalize(d), x = { label: d.name + ': ' + u.where, design: d, where: u.where, params: (u.slot && u.slot.params) || {}, stage: u.stage, supply: u.supply, key: u.key };
        if (u.supply != null) {
          var sp = (d.supplies || []).filter(function (s) { return s.id === u.supply; })[0] || {};
          x.supplyV = sp.v; x.mA = sp.mA; x.assumed = sp.assumed || {}; x.box = sp.box || null;
          var from = (d.supplies || []).filter(function (s) { return s.id === sp.from; })[0];
          x.fromV = from ? from.v : null;
          // the current it carries: the stages it feeds
          var fed = n.stages.filter(function (s) { return s.feed === u.supply; });
          // E19: the loop a tap closes: its ratio, and the output impedance with it and without
          if (m.model && m.model.kind === 'output-tap' && fed.length) {
            var fi = n.stages.indexOf(fed[0]), el = ev(d), c1 = el.chain.stages[fi], c2 = el.chain.stages[fi + 1];
            if (c1 && c1.loop && c2) {
              var zq = Object.assign({}, c2, { loopK: 0 });
              x.loop = { T: c1.loop, frac: c1.tap, driver: tubes[c1.tubeId], output: tubes[c2.tubeId], zout: Bench.outputImpedance(c2, c2.small), zopen: Bench.outputImpedance(zq, c2.small),
                         zAt: function (f) { zq.loopK = c2.loopK * f / c1.tap; return Bench.outputImpedance(zq, c2.small); } };
            }
          }
          if (fed.length) x.mA = fed.reduce(function (a, s) { return a + (s.ia_mA || 0); }, 0);
          // the valves whose filaments it feeds
          var fil = n.stages.filter(function (s) { return s.filament && s.filament.feed === u.supply; })[0];
          // the point the valve runs at says where along its filament it listens (E27)
          if (fil && m.model && m.model.kind === 'filament-crc') { var fe = ev(d), fc = fe.chain.stages[n.stages.indexOf(fil)]; x.heats = { tube: tubes[fil.tube], va: fc.va, vg: fc.vg, small: fc.small }; }
          if (fil) { x.tube = tubes[fil.tube]; x.power = n.type !== 'preamp' && n.stages.indexOf(fil) === n.stages.length - 1; }
        }
        if (u.stage != null) {
          var e = ev(d), cs = e.chain.stages[u.stage], rs = e.res.stages[u.stage], st = n.stages[u.stage];
          if (cs.kind === 'triode') {
            x.tube = tubes[cs.tubeId]; x.va = cs.va; x.ia = cs.ia; x.ik = cs.ik; x.vg = cs.vg; x.mu = rs.mu; x.ra = rs.ra; x.gm = rs.gm; x.pair = cs.pair || null; x.gain = Math.abs(rs.gain); x.top = rs.top || null;
            x.vfil = filamentV(d, st, x.tube);
            x.rNext = cs.rNext; x.zout = rs.zout; x.supplyV = rs.supply != null ? rs.supply : feedV(d, st.feed);
            x.loadOhms = e.chain.load.ohms; x.last = u.stage === e.chain.stages.length - 1;
            if (cs.screen) { x.pm = cs.tube; x.screen = { v: cs.screen.v, ig2: cs.ig2 }; x.screenFeed = feedV(d, st.screen && st.screen.feed || st.feed); }
            x.vk = cs.vk; x.vin = cs.vin || 0; x.lifted = !!(cs.vin && !Bench.isDirect(e.chain.stages[u.stage - 1]));
            if (u.key === 'couple') {
              x.zsrc = rs.zout; x.va = cs.va;
              var nd = e.chain.stages[u.stage + 1];
              if (Bench.isDirect(cs) && nd && nd.kind === 'triode') x.next = { tube: tubes[nd.tubeId], vg: nd.vg, vk: nd.vk, vin: nd.vin, ia: nd.ia, ik: nd.ik };
              if (cs.couple && cs.couple.para) x.para = paraWith(e.chain, u.stage);
            }
            if (u.key === 'bias' && cs.cathode && cs.cathode.kind === 'bypassed' && !cs.pair && cs.load) { x.iron = cs.load.kind === 'transformer'; x.ride = rideWith(e.chain, u.stage); }
            if (st.bias && st.bias.feed) { var bf = supplyById(d, st.bias.feed); x.biasRail = bf && bf.from ? feedV(d, bf.from) : bf && bf.v; }
          } else {
            x.ia = cs.ia; x.gain = cs.gain; x.rout = cs.rout;
            x.rails = Object.keys(st.feeds || {}).map(function (p) { return feedV(d, st.feeds[p]); }).filter(num);
            var nxt = e.chain.stages[u.stage + 1];
            if (nxt && nxt.kind === 'triode') { x.nextBias = nxt.vg; x.nextTube = tubes[nxt.tubeId]; }
            // E28: the capacitor after it holds about the plate its gate is wired to
            if (u.key === 'couple') { var pv = e.chain.stages[u.stage - 1]; x.zsrc = cs.rout || 0; x.rNext = cs.rNext; x.loadOhms = e.chain.load.ohms; x.last = u.stage === e.chain.stages.length - 1; x.va = pv && pv.kind === 'triode' ? pv.va + pv.vk : null; }
          }
        }
        // what a supply works out from the design round it (the rail it hangs from, the current it carries), where the record leaves it out
        var dv = u.supply != null && m.game && m.game.derive;
        if (dv) Object.keys(dv).forEach(function (k) { var v = dv[k] === 'from.v' ? x.fromV : dv[k] === 'drawn.mA' ? x.mA : null; if (num(v) && x.params[k] == null) { var q = {}; for (var o1 in x.params) q[o1] = x.params[o1]; q[k] = Number(v.toPrecision(3)); x.params = q; } });
        if (u.where === 'input') { x.input = true; var c0 = e0(d, ev); x.rNext = c0 && c0.rIn; }
        out.push(x);
      });
    });
    return out;
  }
  function e0(d, ev) { var e = ev(d); return e.chain.stages[0]; }
  function humpAt(u, p, k) { var e = u.para(Object.assign({}, p, { c_uF: p.c_uF * k })).e; return e && e.peak ? e.peak.db : 0; }
  /* E25: a parafeed coupling where a design uses it, solved again with other values of its own: a function of the module's
     parameters that gives { s: the stage, e: the element it makes at the bottom of the band, zout }. */
  function paraWith(chain, i) {
    return function (p) {
      var ch = Object.assign({}, chain, { stages: chain.stages.map(function (s, k) { return Object.assign({}, s, k === i ? { couple: Designs.parafeed(p) } : {}); }) });
      Bench.prepare(ch);
      return { s: ch.stages[i], zout: Bench.outputImpedance(ch.stages[i], ch.stages[i].small), e: Bench.lowElements(ch).filter(function (x) { return x.stage === i && x.kind === 'para'; })[0] || null };
    };
  }
  /* E26: the cathode's capacitors where a design uses them, solved again with other values: the ripple the stage hands on
     from 1 V on its feed, against the same capacitance all to ground. */
  function rideWith(chain, i) {
    var at = function (r, down, up) {
      var c = Object.assign({}, chain.stages[i].cathode, { r: r, c_uF: down + up, up_uF: up || null, toFeed: !down });
      var ch = Object.assign({}, chain, { stages: chain.stages.map(function (s, k) { return k === i ? Object.assign({}, s, { cathode: c }) : s; }) });
      return Supply.hum(ch, ch.stages.map(function (s, k) { return { v_rms: k === i ? 1 : 0 }; }), 100, Bench).rows[i].at_next;
    };
    return function (r, down, up) { return at(r, down, up) / at(r, down + up, 0); };
  }
  // what of a cathode's capacitance goes to ground, and what up to the feed
  function capsOf(p) { var up = p.c_to === 'feed'; return { down: up ? 0 : p.c_uF, up: (up ? p.c_uF : 0) + (p.c_up_uF > 0 ? p.c_up_uF : 0) }; }
  /* E30: what a pentode's screen settles at with these parts, in the stage the module sits in: v above its cathode, the
     screen's own current i, what its resistor passes (ir) and what is left for the reference beside it (iref), and the
     capacitor's corner. Null where there is no pentode or no feed to work from. */
  function screenAt(m, p, u) {
    var M = u && (u.pm || (u.tube && u.tube.model)); if (!M || M.law !== 'pentode' || !(u.screenFeed > 0) || u.vg == null) return null;
    var vk = u.vk || 0, ref = m.model.screen === 'ref' ? p.v_ref - vk : null, v = Bench.screenVolts(M, u.vg, u.screenFeed - vk, p.r_ohm, ref), h = 0.005 * Math.max(1, Math.abs(u.vg));
    var o = { v: v, i: Bench.screenCurrent(M, u.vg, v), ir: (u.screenFeed - vk - v) / p.r_ohm, gm2: (Bench.screenCurrent(M, u.vg + h, v) - Bench.screenCurrent(M, u.vg - h, v)) / (2 * h) };
    if (ref != null) o.iref = o.ir - o.i;
    else { o.shelf = Bench.screenShelf({ screen: { kind: 'rc', r: p.r_ohm, c_uF: p.c_uF }, gm2: o.gm2, tube: M }); var q = o.shelf; o.f3 = q && q.depth * q.depth > 2 ? Math.sqrt(q.depth * q.depth - 2) / (TAU * q.tau) : null; }
    return o;
  }
  // what a screen's parts take from their feed: the screen's own current, or with a reference all that the resistor passes
  function screenDraw(cs, vF) { var q = cs.screen; return q && q.kind === 'ref' && q.r > 0 && vF > 0 ? Math.max(cs.ig2, (vF - q.ref) / q.r) : cs.ig2; }
  function supplyById(d, id) { return (d.supplies || []).filter(function (x) { return x.id === id; })[0] || null; }
  /* A directly heated valve's filament voltage as its stage runs it: the setting of the supply that feeds its filament,
     where the design gives one (a starved filament: the 01A at 3.4 V, the 4P1L at 1.65 V), else the valve's rating. The
     grid is measured from the filament's mid-point (bench.js), half this above a filament-bias resistor's top. */
  function filamentV(d, st, tube) {
    var f = d && st && st.filament && st.filament.feed ? supplyById(d, st.filament.feed) : null;
    if (f && f.params && num(f.params.filament_v)) return f.params.filament_v;
    return tube && tube.filament && num(tube.filament.v) ? tube.filament.v : 0;
  }
  function feedV(d, id) { var s = supplyById(d, id); return s ? s.v : null; }

  // ------------------------------------------------------------------ supplies (E2, E6): rectifier laws, ladders, solves
  var PARTS = {}, LAWS = {};
  function setParts(map) { PARTS = map || {}; LAWS = {}; SIMS = {}; SIM_KEYS = []; }
  function capRows(p) { return ((p.rectifier || {}).typical || []).filter(function (r) { return r.input === 'capacitor' && num(r.z_ohm) && num(r.c_in_uF); }); }
  /* a rectifier part's law: a valve's fitted to its own sheet's typical capacitor-input rows (the build stores the fit;
     a part that comes without is fitted here), a diode's fixed drop from its forward voltage */
  function rectOf(id) {
    if (LAWS[id]) return LAWS[id];
    var p = PARTS[id]; if (!p) return null;
    var r = null;
    if (p.rectifier && p.rectifier.law) r = { law: p.rectifier.law, fit: p.rectifier.fit || null };
    else if (capRows(p).length) { var f = Supply.fitValveLaw(capRows(p), num(p.rectifier.typical_hz) ? p.rectifier.typical_hz : 50); r = { law: f.law, fit: f }; }
    else if (p.diode && num(p.diode.vf_v_typ)) r = { law: { law: 'diode', vf_v: p.diode.vf_v_typ, r_ohm: 0 }, fit: null };
    if (!r) return null;
    var rr = p.rectifier || {};
    r.part = p; r.valve = r.law.law === 'valve';
    // a single-anode valve (an 866-A): a full-wave supply takes two, and both filaments' heat
    r.heater_w = (num(rr.filament_v) && num(rr.filament_a) ? rr.filament_v * rr.filament_a : 0) * (rr.single ? 2 : 1);
    r.i_peak_max = num(rr.i_peak_max_mA) ? rr.i_peak_max_mA / 1000 : null;
    r.c_in_max = num(rr.c_in_max_uF) ? rr.c_in_max_uF : null;
    r.piv_max = num(rr.piv_max_v) ? rr.piv_max_v : p.diode && num(p.diode.vrrm_v) ? p.diode.vrrm_v : null;
    LAWS[id] = r;
    return r;
  }
  // a supply's sign: B+ is positive, a bias supply says "negative" in its model
  function polOf(m) { return m && m.model && m.model.polarity === 'negative' ? -1 : 1; }
  // what C1 does at idle, in words: a B+ supply idles while the valves warm up; a bias supply before its load is joined
  function idleWords(m) { return polOf(m) < 0 ? 'with nothing drawn' : 'before the valves draw current'; }
  // the ladder the parameters describe: C1, then per section a choke (or a resistor) and the next capacitor.
  // m is optional: a module whose model fixes its series elements (a bias supply's resistors) says so there
  function ladderOf(p, m) {
    var lad = [{ c_uF: p.c1_uF }], n = Number(p.sections) || 1, ser = p.series || (m && m.model.series) || 'choke';
    for (var k = 1; k <= n; k++) {
      lad.push(ser === 'resistor' ? { r_ohm: p['r' + k + '_ohm'] } : { l_h: p['l' + k + '_h'], dcr_ohm: p.dcr_ohm });
      lad.push({ c_uF: p['c' + (k + 1) + '_uF'] });
    }
    return lad;
  }
  function supplyCfg(m, p) {
    // a rectifier from the parts bank, or a plain diode at the forward voltage the module's model states
    var R = rectOf(p.rect) || (num(m.model.vf_v) ? { law: { law: 'diode', vf_v: m.model.vf_v, r_ohm: 0 } } : null);
    if (!R) throw new Error('no rectifier law for part "' + p.rect + '"');
    var law = {}; for (var k in R.law) law[k] = R.law[k];
    if (law.law === 'diode') law.n = p.wave === 'bridge' ? 2 : 1;
    var load = m.model.load === 'resistor' ? { ohm: p.load_kohm * 1000 } : { mA: p.load_mA, cc: true };
    return { hz: Number(p.hz) || 50, wave: p.wave || 'ct', v_rms: p.v_ac_rms, r_ohm: p.r_ohm, rect: law, ladder: ladderOf(p, m), load: load };
  }
  function boundWords(p) { return p.wave === 'half' ? 'I / (fC)' : 'I / (2fC)'; }
  // the load in words: the current asked, or a resistance and the current it draws
  function loadWords(m, p, S) {
    if (m.model.load === 'resistor') return fmtNum(Number((S.load.i * 1000).toPrecision(3))) + ' mA into ' + fmtNum(p.load_kohm) + ' kΩ';
    return fmtNum(p.load_mA) + ' mA';
  }
  // one solve per set of values: a page asks several times for the same numbers
  var SIMS = {}, SIM_KEYS = [], STATES = {}, STATE_KEYS = [];
  /* how: 'steady', what it settles to (the search for the operating points asks round after round, each time at a slightly other
     current, and each looks from where the last one settled); 'brief', the highest peak of its switch-on too; without it the
     whole switch-on. A deeper answer serves for a shallower question. */
  function simOf(m, p, how) {
    var cfg = supplyCfg(m, p), key = JSON.stringify(cfg), was = SIMS[key], deep = how === 'steady' ? 0 : how === 'brief' ? 1 : 2;
    if (was && was.deep >= deep) return was;
    // the same filter at nearly the same current and winding: its state, every capacitor's voltage in proportion to the winding's
    var kin = JSON.stringify([cfg.hz, cfg.wave, cfg.r_ohm, cfg.rect, cfg.ladder, !!cfg.load.cc]), st = STATES[kin], ask = {}, k, nc = cfg.ladder.filter(function (x) { return x.c_uF != null; }).length; for (k in cfg) ask[k] = cfg[k];
    var near = deep < 2 && st && cfg.load.cc && Math.abs(st.mA - cfg.load.mA) <= 0.5 * cfg.load.mA && Math.abs(st.v / cfg.v_rms - 1) <= 0.25; if (deep < 2) { if (near) ask.seed = st.y.map(function (y, i) { return i < nc ? y * cfg.v_rms / st.v : y; }); ask.brief = deep === 1 || !near; }
    var r = Supply.ladder(ask); r.deep = deep === 0 && !near ? 1 : deep;
    r.cfg = cfg; r.hand = Supply.hand(cfg, r.load.i); r.R = rectOf(p.rect);
    if (r.settled && cfg.load.cc) { if (!STATES[kin]) { STATE_KEYS.push(kin); if (STATE_KEYS.length > 24) delete STATES[STATE_KEYS.shift()]; } STATES[kin] = { y: r.state, mA: cfg.load.mA, v: cfg.v_rms }; }
    if (!was) { SIM_KEYS.push(key); if (SIM_KEYS.length > 32) delete SIMS[SIM_KEYS.shift()]; }
    SIMS[key] = r; return r;
  }
  // volts, millivolts or microvolts, as a stat: [value, unit]
  function vScale(v) { var a = Math.abs(v); return a >= 1 ? [v, 'V'] : a >= 1e-3 ? [v * 1e3, 'mV'] : [v * 1e6, 'µV']; }
  function heaterOf(m, p) {
    var R = rectOf(p.rect) || { law: { law: 'diode', vf_v: m.model.vf_v, r_ohm: 0 } }, law = {};
    for (var k in R.law) law[k] = R.law[k];
    if (law.law === 'diode') { law.n = 2; if (!p.rect) law.vf_v = m.model.vf_v; }
    return Supply.dcHeater({ hz: Number(p.hz) || 50, v_ac_rms: p.v_ac_rms, r_ohm: p.r_ohm, rect: law, c_uF: p.c_uF, a: p.a, v_out: p.v_out, dropout_v: m.model.dropout_v });
  }
  /* E12: a filament module's raw supply (Supply.filamentRaw: Rod Coleman's Table 2.2 layout, the winding set to give
     raw_v) and what its regulator lets through into the filament. power: the valve is an output stage, where the
     Coleman note allows twice the raw ripple. need_v: the least the regulator needs at its input; margin_v: the
     raw supply's trough above that (the note measures the input at the low point of the ripple). */
  var FIL_KINDS = { 'filament-regulator': 'coleman', 'lm317-ccs': 'ccs', 'cv-regulator': 'cv', 'filament-crc': 'crc' };
  function filamentOf(m, p, power) {
    var mm = m.model, kind = FIL_KINDS[mm.kind]; if (!kind) return null;
    var rw = mm.raw || {}, bias = p.bias_v || 0, R, need, e = mm.noise_pct != null ? mm.noise_pct / 100 * mm.vref_v : null;
    // E27: no regulator: the last capacitor is the filament's own supply, and one resistor stands between the two
    if (kind === 'crc') {
      var rc = Supply.filamentRaw({ raw_v: p.filament_v + bias, a: p.a, c_uF: p.c_uF, r_ohm: p.r_ohm / 2, hz: Number(p.hz) || 50, vf_v: rw.vf_v, rd_ohm: rw.rd_ohm, reg: rw.reg, i_rated: (rw.rated_x || 3) * p.a });
      return { kind: kind, raw: rc, reg: Supply.regulator('none', { rip_rms: rc.rip_rms }), need_v: null, margin_v: null, power: !!power, pot: p.pot !== 'none', r_fil: p.filament_v / p.a, heat_w: rc.r_heat_w + rc.rect_heat_w };
    }
    var raw = Supply.filamentRaw({ raw_v: p.raw_v, a: p.a, c_uF: p.raw_c_uF, r_ohm: p.raw_r_ohm, hz: Number(p.hz) || 50,
                                   vf_v: rw.vf_v, rd_ohm: rw.rd_ohm, reg: rw.reg, i_rated: (rw.rated_x || 3) * p.a });
    if (kind === 'coleman') {
      var lim = (power ? mm.ripple_ok_power_mv_pp : mm.ripple_ok_preamp_mv_pp) / 1000, inRange = p.a < mm.noise_max_a;
      R = Supply.regulator('coleman', { noise_a: inRange ? mm.noise_ua_rms * 1e-6 : null, ripple_ok_pp: lim, raw_pp: raw.pp });
      R.limit_pp = lim; R.noise_range = inRange ? [mm.noise_range_ua[0] * 1e-6, mm.noise_range_ua[1] * 1e-6] : null;
      need = p.filament_v + bias + mm.headroom_v;
    } else if (kind === 'ccs') {
      R = Supply.regulator('ccs', { vref: mm.vref_v, a: p.a, rr_db: mm.rr_db, e_ref: e, band: mm.noise_band_hz, rip_rms: raw.rip_rms });
      need = p.filament_v + bias + mm.vref_v + mm.dropout_v;
    } else {
      R = Supply.regulator('cv', { vout: p.filament_v + bias, vref: mm.vref_v, adj: p.adj !== 'none', rr_db: mm.rr_db, e_ref: e, band: mm.noise_band_hz, rip_rms: raw.rip_rms });
      need = p.filament_v + bias + (num(p.dropout_v) ? p.dropout_v : mm.dropout_v);   // a low-dropout regulator's own figure, where the design gives it
    }
    return { kind: kind, raw: raw, reg: R, need_v: need, margin_v: raw.trough - need, power: !!power, r_fil: p.filament_v / p.a };
  }
  // amps or volts, as words: 7 µA, 38 µV
  function small(v, unit) { var a = Math.abs(v); return a >= 1 ? fmtNum(Number(v.toPrecision(3))) + ' ' + unit : a >= 1e-3 ? fmtNum(Number((v * 1e3).toPrecision(2))) + ' m' + unit : a >= 1e-6 ? fmtNum(Number((v * 1e6).toPrecision(2))) + ' µ' + unit : fmtNum(Number((v * 1e9).toPrecision(2))) + ' n' + unit; }
  function anyAssumed(u, keys) { var a = (u && u.assumed) || {}; return keys.some(function (k) { return a[k]; }); }

  // ------------------------------------------------------------------ what each model kind computes
  /* vfil: the filament's own voltage as its stage runs it (filamentV), where the stage is known; else the valve's rating */
  function biasOf(m, p, ia, tube, vfil) {
    switch (m.model.cathode) {
      case 'bypassed': case 'unbypassed': return (p.r_ohm + (p.r_open_ohm > 0 ? p.r_open_ohm : 0)) * ia;
      case 'filament-bias': return p.r_ohm * ((p.filament_a || 0) + ia) + (num(vfil) ? vfil : filamentV(null, null, tube)) / 2;
      // a design's own diodes (LEDs) may give their drop; E29: and a resistor under them adds its own
      case 'diodes': return (p.n || 1) * (num(p.vf_v) ? p.vf_v : m.model.vf_v) + (p.r_ohm > 0 ? p.r_ohm * (ia || 0) : 0);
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
      case 'cathode': return cx(0);
      case 'srpp': return cx(u && u.pair ? u.pair.R : NaN);
      case 'transformer': {
        var tap = p.taps ? Designs.pickTap({ taps: p.taps, tap: p.tap }, u && u.tap) : null;
        var n = tap ? tap.ratio : p.ratio, rs = tap && tap.rs_ohm != null ? tap.rs_ohm : (p.rs_ohm || 0);
        var rl = m.id === 'interstage-transformer' ? Bench.par(p.damping_ohm, u && u.rNext) : Bench.par(p.damping_ohm > 0 ? p.damping_ohm : null, (u && u.loadOhms) || 8);
        var refl = cx(n * n * (rl + rs));
        return cadd(cx(p.rp_ohm || 0), p.lp_h ? cpar(cx(0, w * p.lp_h), refl) : refl);
      }
    }
    return cx(NaN);
  }
  // E23: a cathode follower where it is used: its load, gain and output resistance, at another load if one is given
  function followerOf(u, rl) {
    if (!u || !u.mu || !(u.vk > 0) || !(u.ia > 0)) return null;
    var rk = u.vk / (u.ik || u.ia), r = rl || Bench.par(rk, u.rNext);
    return { rk: rk, rl: r, gain: u.mu * r / (u.ra + (u.mu + 1) * r), zout: Bench.par(u.ra / (u.mu + 1), rk) };
  }
  // E24: an SRPP pair where it is used, driving another load: its gain from the lower grid to the output (rk: what is left open in the cathode)
  function pairGain(u, rl) {
    var a = u.pair; if (!a) return null;
    var out = a.out === 'plate' ? Bench.par(a.Rd, rl) : a.up * Bench.par(a.top.small.ra, rl), R = a.out === 'plate' ? out : a.r2 + out;
    var open = Math.max(0, u.mu * (a.out === 'plate' ? a.R : a.R - a.r2) / u.gain - u.ra - a.R);   // (mu + 1) times it, from the gain the stage has
    return u.mu * out / (u.ra + open + R);
  }
  // gain from grid to plate with this load, |mu Z / (ra + Z)| (no cathode resistance)
  function plateGain(u, Z) { return u.mu * cabs(Z) / cabs(cadd(cx(u.ra), Z)); }
  /* E34: an input transformer by itself, or where a design uses it: p, its parameters; rs, the source's resistance; load, what its
     secondary drives (the module's own resistor or volume control). The bench's own chain with a bare grid after it. */
  function stepChain(m, p, rs, cg_pF) {
    var v = m.model.input === 'transformer-volume', c = { source: { rsrc: rs, step: { n: p.ratio, rp: p.rp_ohm || 0, rs: p.rs_ohm || 0, lp: p.lp_h || 0, ll: (p.ll_mH || 0) / 1000, cs_pF: (p.cs_pF || 0) + (cg_pF || 0), rz: p.rz_ohm || 0, cz_pF: p.cz_pF || 0, rg: p.r_ohm > 0 ? p.r_ohm : 0, pot: v && p.r_ohm > 0, v50: p.v50_v || 0 } }, stages: [], load: { ohms: 1e9 } };
    c.db = function (f) { var h = Bench.highGain(c, f), h1 = Bench.highGain(c, 1000), e = Bench.lowElements(c); return 10 * Math.log10((h[0] * h[0] + h[1] * h[1]) / (h1[0] * h1[0] + h1[1] * h1[1]) * (e.length ? Bench.lowGain2(e, f) : 1)); };
    return c;
  }
  function stepTop(c) { var f = 1000; while (f < 1e6 && c.db(f) > -3.01) f *= 1.02; return f < 1e6 ? f : null; }
  /* E35: an interstage transformer's level at f against 1 kHz, from a driver of rs ohms into a grid of cg_pF. */
  function interDb(p, rs, cg_pF, f) {
    var at = function (g) { var w = TAU * g, n = p.ratio, d = p.damping_ohm > 0 ? 1 / p.damping_ohm : 0, b = w * ((p.cs_pF || 0) + cg_pF) * 1e-12, L = (p.ll_mH || 0) * w / 1000, k = p.loss_ohm > 0 ? p.loss_ohm : 1e12, r = (rs + (p.rp_ohm || 0)) / (n * n) + (p.rs_ohm || 0) + L * L * k / (L * L + k * k), x = L * k * k / (L * L + k * k); return -20 * Math.log10(Math.hypot(1 + r * d - x * b, r * b + x * d)); };
    return at(f) - at(1000);
  }
  function isStep(m) { return !!(m && m.model && /^transformer/.test(m.model.input || '')); }
  var STEP_FROM = 100;   // a digital source's output, ohms, where no design says what drives it
  var FORMULAS = {
    step_source_ohm: function (p, m) { return Bench.stepZ(stepChain(m, p, STEP_FROM)); },
    // E35: an interstage's level at 25 kHz against 1 kHz, from a source of 3.9 kΩ into 50 pF, as the LL2746's sheet has it
    it_top_db: function (p, m) { return interDb(p, 3900, 50, 25000); },
    step_top_db: function (p, m) { return stepChain(m, p, 600).db(70000); },
    worst_source_ohm: function (p) { var mx = 0; for (var i = 0; i <= 1000; i++) { var a = i / 1000; mx = Math.max(mx, p.r_ohm * a * (1 - a)); } return mx; },
    v_out: function (p) { return (p.v_in - p.r_ohm * p.mA / 1000) / (1 + (p.bleed_ohm > 0 ? p.r_ohm / p.bleed_ohm : 0)); },
    ripple_db: function (p) { return rippleDb(p, 100); },
    heat_w: function (p) { return (p.raw_v - p.filament_v - (p.bias_v || 0)) * p.a; },
    headroom_v: function (p) { return p.raw_v - p.filament_v - (p.bias_v || 0); },
    series_heat_w: function (p) { return (p.v_in - p.v_out) * (p.shunt_mA + p.load_mA) / 1000; },
    shunt_heat_w: function (p) { return p.v_out * p.shunt_mA / 1000; },
    lm317_r_ohm: function (p, m) { return m.model.vref_v / p.a; },
    // E12: the raw supply's trough less the filament and its bias: what the regulator has to work with at the worst moment
    trough_headroom_v: function (p, m) { var F = filamentOf(m, p); return F.raw.trough - p.filament_v - (p.bias_v || 0); },
    // E12: a regulator's noise into the filament, 20 Hz–20 kHz: a current source's in µA, a voltage regulator's in µV
    ccs_noise_ua: function (p, m) { return filamentOf(m, p).reg.noise * 1e6; },
    cv_noise_uv: function (p, m) { return filamentOf(m, p).reg.noise * 1e6; },
    // E27: what a given winding (v_ac at i_rated) leaves on the filament after the bridge and the C-R-C
    crc_v_out: function (p, m) { var rw = m.model.raw; return Supply.filamentRaw({ v_ac: p.v_ac, i_rated: p.i_rated, a: p.a, c_uF: p.c_uF, r_ohm: p.r_ohm / 2, hz: Number(p.hz) || 50, vf_v: rw.vf_v, rd_ohm: rw.rd_ohm, reg: rw.reg }).dc; }
  };

  /* the module's numbers at parameters p, in context u (a design's stage or the example; may be null).
     Each: { v, unit, label, sub, assumed } */
  function stats(m, p, u) {
    var o = [], mk = m.model.kind, A = assumed(m).map(function (a) { return a.path; });
    var isA = function (k) { return A.indexOf('model.' + k) >= 0; };
    function s(v, unit, label, sub, as) { o.push({ v: v, unit: unit, label: label, sub: sub || '', assumed: !!as }); }
    if (mk === 'cathode-bias') {
      // the current in the cathode: the plate's, and a pentode's screen current too (E8)
      var ia = u && (u.ik != null ? u.ik : u.ia != null ? u.ia : null), c = m.model.cathode;
      if (c === 'fixed') { s(-Math.abs(p.v), 'V', 'grid bias', 'from a negative supply'); if (u && u.biasRail) s(u.biasRail, 'V', 'bias rail', 'before the regulator'); }
      else if (c === 'diodes') {
        s(biasOf(m, p, ia), 'V', p.r_ohm > 0 && ia != null ? 'bias at ' + fmtNum(ia * 1000) + ' mA' : 'bias', p.n + ' × ' + (num(p.vf_v) ? p.vf_v : m.model.vf_v) + ' V' + (p.r_ohm > 0 ? ' and ' + fmtNum(p.r_ohm) + ' Ω' : ''), !num(p.vf_v) && isA('vf_v'));
        s(p.r_ohm > 0 ? p.r_ohm : 0, 'Ω', 'resistance left in the cathode', p.r_ohm > 0 ? 'the resistor; the diodes\' own is not modelled' : 'dynamic resistance not modelled');
      }
      else if (ia != null) {
        var b = biasOf(m, p, ia, u.tube, u.vfil);
        s(b, 'V', (u.vin ? 'across it at ' : 'bias at ') + fmtNum(ia * 1000) + ' mA', c === 'filament-bias' ? 'from the filament mid-point' : 'R × I');
        var i2 = c === 'filament-bias' ? (p.filament_a || 0) + ia : ia;
        s(p.r_ohm * i2 * i2, 'W', 'heat in the resistor', c === 'filament-bias' ? 'filament and plate current' : '');
        if (u.vg != null) {
          if (u.vin) s(u.vk, 'V', 'its cathode sits at', (u.lifted ? 'where its grid leak returns, ' : 'the plate before it, ') + fmtNum(Number(u.vin.toPrecision(3))) + ' V, plus the bias');
          s(-Math.abs(u.vg), 'V', 'the valve needs', 'bench, ' + shortName(u.tube.name) + ' at ' + fmtNum(u.va) + ' V');
        }
      } else s(p.r_ohm, 'Ω', 'resistor');
      if (c === 'bypassed' && p.c_uF) {
        var Cs = capsOf(p); s(1 / (TAU * p.r_ohm * (Cs.down + Cs.up) * 1e-6), 'Hz', 'R-C corner', '1 / 2πRC' + (Cs.down && Cs.up ? ', with both capacitors' : ''));
        // E26: what the capacitor up to the feed does to the feed's ripple
        if (Cs.up && u && u.ride) s(u.ride(p.r_ohm, Cs.down, Cs.up), '×', 'the feed\'s ripple through this stage', 'against all of it to ground' + (u.iron ? '; ' + fmtNum(Number((u.mu * Cs.up).toPrecision(2))) + ' µF to ground cancels it' : ''));
      }
    } else if (mk === 'plate-load' && m.model.load === 'cathode') {
      // E23: what the valve makes of the resistor in its cathode, with what follows across it
      var f3 = followerOf(u);
      if (f3) {
        s(f3.gain, '×', 'grid to cathode', shortName(u.tube.name) + ', µ ' + u.mu.toFixed(1) + ', into ' + (f3.rl >= 1000 ? fmtNum(Number((f3.rl / 1000).toPrecision(3))) + ' kΩ' : fmtNum(Math.round(f3.rl)) + ' Ω'));
        s(f3.zout, 'Ω', 'output resistance', 'ra / (µ + 1), with the resistor beside it');
        s(u.vk, 'V', 'the cathode sits at', u.vin ? 'its bias above the grid, which is wired to ' + fmtNum(Number(u.vin.toPrecision(3))) + ' V' : 'its bias');
      } else s(1, '×', 'at most', 'a cathode follower gives no voltage gain');
    } else if (mk === 'plate-load' && m.model.load === 'srpp') {
      // E24: the pair as the design runs it
      if (u && u.pair) {
        s(u.gain, '×', 'grid to output', 'two ' + shortName(u.tube.name) + ' units, µ ' + u.mu.toFixed(1) + ', into ' + (u.rNext >= 1000 ? fmtNum(Number((u.rNext / 1000).toPrecision(3))) + ' kΩ' : fmtNum(Math.round(u.rNext)) + ' Ω'));
        s(u.pair.zo, 'Ω', 'output resistance', u.pair.out === 'plate' ? 'at the lower plate' : 'at the top cathode');
        s(u.top.va, 'V', 'across the top valve', 'and ' + fmtNum(Number(u.va.toPrecision(3))) + ' V across the lower one, at ' + fmtNum(Number((u.ia * 1000).toPrecision(2))) + ' mA');
        s(u.top.vk, 'V', 'the top cathode sits at', 'lift the heater supply towards half of it');
      } else s(p.r_ohm, 'Ω', 'between the two valves', 'the bias of the top one');
    } else if (mk === 'plate-load') {
      var Z = loadZ(m, p, u, F_TEST);
      s(cabs(Z), 'Ω', 'on the plate at 1 kHz', m.model.load === 'transformer' ? 'reflected load and copper' : '', m.model.load === 'mu-follower' && isA('r_dyn_ohm'));
      if (u && u.mu) s(plateGain(u, Z), '×', 'grid to plate at 1 kHz', shortName(u.tube.name) + ', µ ' + u.mu.toFixed(1) + ', ra ' + fmtNum(u.ra) + ' Ω', m.model.load === 'mu-follower' && isA('r_dyn_ohm'));
      if (m.model.load === 'transformer' && p.lp_h) s(lowCorner(m, p, u), 'Hz', 'low corner', 'primary inductance against the source');
      if (m.model.load === 'resistor' && u && u.ia) s(p.r_ohm * u.ia, 'V', 'DC drop', 'R × I, added to the supply');
      if (m.model.load === 'choke' && u && u.ia) s((p.dcr_ohm || 0) * u.ia, 'V', 'DC drop', 'copper only');
      if (m.model.load === 'mu-follower') s(m.model.rout_ohm, 'Ω', 'output resistance', 'from its OUT terminal', isA('rout_ohm'));
    } else if (mk === 'screen-feed') {
      // E30: where the screen settles with these parts, and what the capacitor or the reference makes of it
      var Q = screenAt(m, p, u);
      if (Q) {
        s(Q.v + (u.vk || 0), 'V', 'the screen sits at', shortName(u.tube.name) + ', ' + fmtNum(Number(Q.v.toPrecision(3))) + ' V above its cathode');
        s(Q.i * 1000, 'mA', 'screen current', 'beside ' + fmtNum(Number((u.ia * 1000).toPrecision(3))) + ' mA in the plate');
        if (Q.iref != null) s(Math.max(0, Q.iref) * 1000, 'mA', 'left for the reference', Q.iref > 0 ? p.made_of === 'zener' ? 'it holds the screen while a milliampere or so is left' : 'it holds the screen while enough is left to keep it lit' : 'none: the resistor leaves the screen below it');
        s(Q.ir * Q.ir * p.r_ohm, 'W', 'heat in the resistor', 'R × I²');
        if (Q.f3) s(Q.f3, 'Hz', 'low −3 dB', 'below it the screen swings against the grid, and ' + fmtNum(Number((20 * Math.log10(Q.shelf.depth)).toPrecision(2))) + ' dB of the gain goes');
      } else s(p.r_ohm, 'Ω', 'from the supply to the screen', m.model.screen === 'ref' ? 'its reference at ' + fmtNum(p.v_ref) + ' V' : 'with ' + fmtNum(p.c_uF) + ' µF beside the screen');
    } else if (mk === 'coupling-cap') {
      var rsrc = u && u.zsrc ? u.zsrc : 0;
      s(1 / (TAU * p.c_uF * 1e-6 * (p.rg_ohm + rsrc)), 'Hz', 'low −3 dB', rsrc ? 'with the stage\'s ' + fmtNum(rsrc) + ' Ω out' : 'from a low impedance');
      s(p.rg_ohm, 'Ω', 'grid leak', 'the next stage\'s input');
      if (u && u.va) s(u.va, 'V', 'DC across it', 'the plate\'s voltage');
    } else if (mk === 'direct') {
      // E18: what the plate's own DC does to the stage after it
      if (u && u.next) {
        s(u.next.vin, 'V', 'the next grid sits at', 'the plate, straight across');
        s(u.next.vk, 'V', 'the next cathode rides at', shortName(u.next.tube.name) + ', its bias above the grid');
        s(u.next.vk / u.next.ik, 'Ω', 'its cathode resistor', 'that voltage over ' + fmtNum(Number((u.next.ik * 1000).toPrecision(3))) + ' mA');
      } else if (u && u.va) s(u.va, 'V', 'on the next grid', 'the plate\'s voltage');
      s(0, 'Hz', 'low −3 dB', 'none of its own: it passes DC');
    } else if (mk === 'parafeed') {
      // E25: the stage solved again with these values
      var P5 = u && u.para ? u.para(p) : null;
      if (P5) {
        s(P5.s.rNext, 'Ω', 'what the plate sees', 'the ratio squared times what follows it, and the copper');
        s(P5.s.step, '×', 'plate to output', 'one over the ratio, less what the copper takes');
        s(P5.zout, 'Ω', 'output impedance', 'the stage\'s own through the transformer' + (p.shunt_ohm > 0 ? ', beside the ' + ohms(p.shunt_ohm) + ' across it' : ''));
        if (P5.e && P5.e.f3) s(P5.e.f3, 'Hz', 'low −3 dB', 'capacitor, inductance and the valve\'s own resistance together');
        if (P5.e && P5.e.L) s(P5.e.peak ? P5.e.peak.db : 0, 'dB', 'hump in the bass', P5.e.peak ? 'near ' + fmtNum(Number(P5.e.peak.hz.toPrecision(2))) + ' Hz; a ' + (humpAt(u, p, 1.3) < P5.e.peak.db ? 'larger' : 'smaller') + ' capacitor takes it down' : 'none');
        if (u.va) s(u.va + (p.to === 'cathode' ? 0 : u.vk || 0), 'V', 'DC across the capacitor', p.to === 'cathode' ? 'plate to cathode' : 'plate to ground');
      } else if (p.lp_h) s(1 / (TAU * Math.sqrt(p.lp_h * p.c_uF * 1e-6)), 'Hz', 'resonance', 'the capacitor against the primary inductance');
    } else if (mk === 'follower') {
      s(m.model.gain, '×', 'gain', 'source follower', isA('gain'));
      s(m.model.rout_ohm + (p.series_ohm || 0), 'Ω', 'into the grid', fmtNum(m.model.rout_ohm) + ' Ω + ' + fmtNum(p.series_ohm || 0) + ' Ω stopper', isA('rout_ohm'));
      s(p.ia_mA, 'mA', 'standing current');
    } else if (mk === 'input' && isStep(m)) {
      var c34 = stepChain(m, p, STEP_FROM, 100), hz34 = p.v50_v > 0 ? 50 * 2 / p.v50_v : null, load34 = p.r_ohm > 0 ? (p.r_ohm + p.rs_ohm) / (p.ratio * p.ratio) + p.rp_ohm : null, top34 = stepTop(c34);
      s(Bench.stepGain(c34), '×', 'the volts', fmtNum(Number((20 * Math.log10(Bench.stepGain(c34))).toPrecision(3))) + ' dB, from ' + STEP_FROM + ' Ω');
      s(Bench.stepZ(c34), 'Ω', 'what drives the grid', fmtNum(p.ratio) + '² times the source\'s ' + STEP_FROM + ' Ω and the copper');
      if (load34) s(load34, 'Ω', 'load on the source', m.model.input === 'transformer-volume' ? 'the volume control over ' + fmtNum(p.ratio) + '²' : 'the resistor over ' + fmtNum(p.ratio) + '²');
      if (top34) s(top34, 'Hz', 'high −3 dB', 'with 100 pF of grid after it');
      if (hz34) s(hz34, 'Hz', 'where its core reaches 1 %', 'from a source of 2 V; lower, it distorts more');
    } else if (mk === 'input') {
      if (m.model.input === 'volume') { s(p.r_ohm / 4, 'Ω', 'worst source resistance', 'at the −6 dB setting'); s(p.r_ohm, 'Ω', 'load on the source'); }
      else { s(p.r_ohm, 'Ω', 'load on the source', 'the grid leak'); s(0, 'Ω', 'added in the path', 'the source drives the grid'); }
    } else if (mk === 'rc-decouple') {
      var vo = FORMULAS.v_out(p);
      var ib = p.bleed_ohm > 0 ? vo / p.bleed_ohm : 0;
      s(vo, 'V', 'out', fmtNum(p.v_in) + ' V − R × I' + (ib ? ', with ' + fmtNum(Number((ib * 1000).toPrecision(3))) + ' mA in the resistor to ground' : ''));
      s(p.r_ohm * Math.pow(p.mA / 1000 + ib, 2), 'W', p.l_h ? 'heat in the choke' : 'heat in R');
      s(rippleDb(p, 100), 'dB', 'ripple at 100 Hz', p.l_h ? 'one L-C section' : 'one R-C pole');
      if (p.l_h) s(1 / (TAU * Math.sqrt(p.l_h * p.c_uF * 1e-6)), 'Hz', 'resonance', '1 / 2π√(LC): it filters from well above this');
    } else if (mk === 'output-tap') {
      // E19: the loop the tap closes round the driver and the output stage
      s(p.frac * 100, '%', 'share of the primary', 'between the supply and the tap', u && u.assumed && u.assumed.frac);
      if (u && u.loop) {
        s(20 * Math.log10(1 + u.loop.T), 'dB', 'feedback', 'round the ' + shortName(u.loop.driver.name) + ' and the ' + shortName(u.loop.output.name));
        s(u.loop.zout, 'Ω', 'output impedance', 'against ' + fmtNum(Number(u.loop.zopen.toPrecision(2))) + ' Ω with the driver on the supply');
      }
    } else if (mk === 'filament-regulator') {
      // E12: the raw supply's trough and ripple, and the noise the note measured
      var Fc = filamentOf(m, p, u && u.power), aRc = anyAssumed(u, ['raw_c_uF', 'raw_r_ohm']) || isA('raw.reg');
      s(FORMULAS.heat_w(p), 'W', 'heat in the regulator', '(raw − filament − bias) × I');
      s(Fc.raw.trough - p.filament_v - (p.bias_v || 0), 'V', 'headroom at the trough', 'the note asks at least ' + m.model.headroom_v + ' V at the low point of the ripple', aRc);
      var rpc = vScale(Fc.raw.pp);
      s(rpc[0], rpc[1], 'raw ripple', 'peak to peak into it; the note allows ' + fmtNum(Fc.reg.limit_pp * 1000) + ' mV for ' + (Fc.power ? 'a power stage' : 'a preamp'), aRc);
      if (Fc.reg.noise != null) s(Fc.reg.noise * 1e6, 'µA', 'noise into the filament', 'measured at 1.2 A, 20 Hz–20 kHz (1 to 12 µA below 2 A); ' + small(Fc.reg.noise * Fc.r_fil, 'V') + ' across it');
      s(p.a, 'A', 'filament current');
    } else if (mk === 'rectifier-ladder') {
      var S = simOf(m, p), nd = S.nodes, last = nd[nd.length - 1], pol = polOf(m), Rr = S.R;
      var aOut = anyAssumed(u, ['r_ohm', 'dcr_ohm', 'hz', 'v_ac_rms']), aRip = anyAssumed(u, ['r_ohm', 'dcr_ohm', 'hz']);
      s(pol * last.dc, 'V', m.model.out_label || 'out', 'at ' + loadWords(m, p, S) + ', steady state', aOut);
      if (m.model.load !== 'resistor' && S.load.i < 0.98 * p.load_mA / 1000) s(S.load.i * 1000, 'mA', 'current it can give', 'asked ' + fmtNum(p.load_mA) + ' mA: the ladder drops more than the winding gives');
      var rr = vScale(last.rip_pk / Math.SQRT2);
      s(rr[0], rr[1], 'ripple at the last capacitor', 'rms, ' + fmtNum(S.ripple_hz) + ' Hz', aRip);
      s(pol * Math.max(S.noLoad, S.peak.v), 'V', 'highest voltage', 'C1 ' + idleWords(m));
      if (S.ring) s(pol * S.ring, 'V', 'at the choke\'s input, at switch-on', 'for some milliseconds: it rings with a first capacitor this small when the rectifier lets go. Real cores damp it');
      s(S.rect.i_pk * 1000, 'mA', 'rectifier peak current', Rr && Rr.i_peak_max ? 'its sheet allows ' + fmtNum(Rr.i_peak_max * 1000) + ' mA' : 'per pulse', aRip);
      var heat = S.rect.heat_w + (Rr ? Rr.heater_w : 0) + S.winding.heat_w + S.series.reduce(function (a, x) { return a + x.heat_w; }, 0);
      s(heat, 'W', 'heat in the supply', 'rectifier' + (Rr && Rr.heater_w ? ' and its heater' : '') + ', ' + (ladderOf(p, m)[1].r_ohm != null ? 'resistors' : 'chokes') + ', winding copper', aOut);
    } else if (mk === 'lm317-ccs') {
      var L3 = Supply.lm317({ a: p.a, filament_v: p.filament_v, bias_v: p.bias_v, raw_v: p.raw_v, vref_v: m.model.vref_v, dropout_v: m.model.dropout_v });
      var Fl = filamentOf(m, p, u && u.power), aRl = anyAssumed(u, ['raw_c_uF', 'raw_r_ohm']) || isA('raw.reg');
      s(L3.r_ohm, 'Ω', 'set resistor', 'Vref / I = ' + m.model.vref_v + ' V / ' + fmtNum(p.a) + ' A', isA('vref_v'));
      s(L3.heat_w, 'W', 'heat in the regulator', '(raw − filament' + (p.bias_v ? ' − bias' : '') + ' − Vref) × I', isA('vref_v'));
      s(Fl.margin_v, 'V', 'margin at the trough', 'the raw supply\'s low point against filament' + (p.bias_v ? ' + bias' : '') + ' + Vref + dropout', isA('dropout_v') || aRl);
      s(Fl.reg.noise * 1e6, 'µA', 'noise into the filament', 'the reference\'s noise over the set resistor, 20 Hz–20 kHz; ' + small(Fl.reg.noise * Fl.r_fil, 'V') + ' across it', isA('noise_pct') || isA('noise_band_hz'));
      s(Fl.reg.ripple * 1e6, 'µA', 'ripple into the filament', small(Fl.raw.rip_rms, 'V') + ' rms of raw ripple over its ' + ohms(Fl.reg.zout) + ' output resistance', isA('rr_db') || aRl);
    } else if (mk === 'cv-regulator') {
      var Fv = filamentOf(m, p, u && u.power), aRv = anyAssumed(u, ['raw_c_uF', 'raw_r_ohm']) || isA('raw.reg'), gv = Fv.reg.gain;
      s(FORMULAS.heat_w(p), 'W', 'heat in the regulator', '(raw − out) × I, out ' + fmtNum(p.filament_v + (p.bias_v || 0)) + ' V');
      s(Fv.margin_v, 'V', 'margin at the trough', 'the raw supply\'s low point against its output + dropout', isA('dropout_v') || aRv);
      var vnv = vScale(Fv.reg.noise), vrv = vScale(Fv.reg.ripple);
      s(vnv[0], vnv[1], 'noise at its output', (gv > 1.0001 ? 'the reference\'s × ' + fmtNum(Number(gv.toPrecision(3))) + ', no capacitor on the adjust pin' : 'the reference\'s own, the adjust pin bypassed') + '; 20 Hz–20 kHz', isA('noise_pct') || isA('noise_band_hz'));
      s(vrv[0], vrv[1], 'ripple at its output', small(Fv.raw.rip_rms, 'V') + ' rms raw, less ' + m.model.rr_db + ' dB' + (gv > 1.0001 ? ', × ' + fmtNum(Number(gv.toPrecision(3))) : ''), isA('rr_db') || aRv);
      s(Fv.reg.noise / (Fv.r_fil + (p.bias_v ? p.bias_v / p.a : 0)) * 1e6, 'µA', 'noise current', 'through the filament\'s ' + ohms(Fv.r_fil) + (p.bias_v ? ' and the bias resistor' : ''), isA('noise_pct') || isA('noise_band_hz'));
    } else if (mk === 'filament-crc') {
      var Fp = filamentOf(m, p), aRp = isA('raw.reg'), vrp = vScale(Fp.reg.ripple);
      s(Fp.raw.v_rated, 'V', 'winding it asks for', 'rms, one rated ' + fmtNum(Number(Fp.raw.i_rated.toPrecision(2))) + ' A', aRp);
      s(vrp[0], vrp[1], 'ripple on the filament', 'rms, ' + fmtNum(Fp.raw.ripple_hz) + ' Hz; ' + small(Fp.raw.c1_pp, 'V') + ' peak to peak on the first capacitor', aRp);
      s(p.r_ohm * p.a, 'V', 'dropped in the resistor', 'R × I');
      s(Fp.heat_w, 'W', 'heat', 'the resistor ' + small(Fp.raw.r_heat_w, 'W') + ', the diodes ' + small(Fp.raw.rect_heat_w, 'W'), aRp);
      var h0 = u && u.heats;
      if (h0 && h0.tube.model) {
        var cp0 = Supply.filamentCentroid(Bench, h0.tube.model, h0.va, h0.vg, p.filament_v), pt0 = Supply.filamentPot(Bench, h0.tube.model, h0.va, h0.vg, p.filament_v, Fp.reg.ripple, h0.small);
        var vkp = vScale(p.pot === 'none' ? Supply.filamentShare(cp0, 'plus') * Fp.reg.ripple : pt0 && pt0.vk != null ? pt0.vk : 0);
        s(vkp[0], vkp[1], 'left in the signal', 'at the ' + shortName(h0.tube.name) + '\'s cathode, ' + (p.pot === 'none' ? 'with no pot' : 'the pot set right'));
      }
    } else if (mk === 'dc-heater') {
      var H = heaterOf(m, p), aH = anyAssumed(u, ['c_uF', 'r_ohm']);
      s(H.raw_dc, 'V', 'raw DC', 'mean, at ' + fmtNum(p.a) + ' A', aH);
      s(H.margin_v, 'V', 'margin at the trough', 'trough ' + fmtNum(Number(H.trough_v.toPrecision(3))) + ' V against ' + fmtNum(p.v_out) + ' V + dropout', aH || isA('dropout_v'));
      s(H.heat_w, 'W', 'heat in the regulator', '(raw − out) × I', aH);
    } else if (mk === 'reference') {
      s(p.v_out, 'V', 'what it sets', 'from its reference');
      s(-m.model.psr_db, 'dB', 'ripple let through', (m.model.psr_at_least ? 'at most: the designer gives "more than ' + m.model.psr_db + ' dB"' : 'the designer\'s figure'));
    } else if (mk === 'shunt-regulator') {
      s(FORMULAS.series_heat_w(p), 'W', 'series half', '(in − out) × total current');
      s(FORMULAS.shunt_heat_w(p), 'W', 'shunt half', 'out × shunt current');
      s(p.v_in - p.v_out, 'V', 'dropped', fmtNum(p.v_in) + ' V in, ' + fmtNum(p.v_out) + ' V out');
    }
    return o;
  }
  // one R-C pole, or with a choke in place of the resistor an L-C pair (its copper the R)
  function rippleDb(p, f) { var w = TAU * f, c = p.c_uF * 1e-6; return -20 * Math.log10(Math.hypot(1 - w * w * (p.l_h || 0) * c, w * p.r_ohm * c)); }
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

  // E12: the raw DC into a filament regulator over one mains cycle, against the least the regulator needs
  function rawPlot(m, p, F) {
    var w1 = F.raw.sim.nodes[0].wave, w2 = F.raw.sim.nodes[1].wave, N = w2.length, hz = Number(p.hz) || 50, c1 = [], c2 = [], lim = F.reg.limit_pp;
    for (var q = 0; q <= N; q += 4) { var k = q % N; c1.push([1000 * q / N / hz, w1[k]]); c2.push([1000 * q / N / hz, w2[k]]); }
    return { title: 'Raw DC over one mains cycle', x: { label: 'time', unit: 'ms' }, y: { label: 'raw DC', unit: 'V' },
             series: [{ pts: c1, label: 'C1', tone: 'brass', dash: true }, { pts: c2, label: 'C2', tone: 'dc' }],
             hline: { y: F.need_v, label: 'needs ' + fmtNum(Number(F.need_v.toPrecision(3))) + ' V', tone: 'hot' },
             note: 'The bridge tops C1 up near each peak and the filament drains it between; R1 and R2 with C2 smooth what reaches the regulator: ' +
                   small(F.raw.pp, 'V') + ' peak to peak' + (lim ? ', against the ' + fmtNum(lim * 1000) + ' mV the note allows ' + (F.power ? 'a power stage' : 'a preamp') : '') +
                   '. The regulator needs the low point above the line.' };
  }

  /* the behaviour plot(s): [{ title, x:{label, unit, log}, y:{label, unit, log}, series:[{pts, label, tone, dash}],
     marks:[{x, y, label, tone}], band:{y0, y1, label}, vline/hline:{x|y, label, tone}, note }] */
  function behaviour(m, p, u) {
    var mk = m.model.kind, out = [];
    function logspace(a, b, n) { var r = []; for (var i = 0; i < n; i++) r.push(a * Math.pow(b / a, i / (n - 1))); return r; }
    if (mk === 'cathode-bias') {
      var ia0 = u && u.ia ? u.ia : (m.model.cathode === 'fixed' ? 0.08 : 0.01), xs = [], need = [], line = [];
      for (var i = 0; i <= 60; i++) xs.push(ia0 * 2 * i / 60);
      xs.forEach(function (I) { line.push([I * 1000, biasOf(m, p, I, u && u.tube, u && u.vfil)]); });
      // E18: under a direct-coupled grid the part drops the plate's voltage and the bias
      var up = u && u.vin ? u.vin : 0;
      var pl = { title: up ? 'Cathode voltage against current' : 'Bias against current', x: { label: 'cathode current', unit: 'mA' }, y: { label: up ? 'cathode' : 'bias', unit: 'V', from0: true },
                 series: [{ pts: line, label: m.short, tone: 'brass' }], marks: [] };
      if (u && u.tube && u.va) {
        xs.forEach(function (I) { if (I < 0.15 * ia0) return; var vg = Bench.gridFor(u.tube.model, u.va, I); if (vg != null) need.push([I * 1000, up + Math.abs(vg)]); });
        pl.series.push({ pts: need, label: shortName(u.tube.name) + ' at ' + fmtNum(u.va) + ' V needs', tone: 'ok' });
        var cross = solve(function (I) { var vg = Bench.gridFor(u.tube.model, u.va, I); return vg == null ? NaN : biasOf(m, p, I, u.tube, u.vfil) - up - Math.abs(vg); }, 0.15 * ia0, 2 * ia0);
        var cmA = cross != null ? Number((cross * 1000).toPrecision(3)) : null;
        if (cross != null && Math.abs(cross / u.ia - 1) < 0.04) pl.marks.push({ x: cross * 1000, y: biasOf(m, p, cross, u.tube, u.vfil), label: 'settles at ' + fmtNum(cmA) + ' mA, the design\'s point', tone: 'brass' });
        else {
          pl.marks.push({ x: u.ia * 1000, y: up + Math.abs(u.vg), label: 'the design: ' + fmtNum(u.ia * 1000) + ' mA', tone: 'text' });
          if (cross != null) pl.marks.push({ x: cross * 1000, y: biasOf(m, p, cross, u.tube, u.vfil), label: 'settles at ' + fmtNum(cmA) + ' mA', tone: 'brass' });
        }
        pl.note = (up ? 'Green: the plate the grid is wired to, ' + fmtNum(Number(up.toPrecision(3))) + ' V, plus the bias the valve needs for each current at ' : 'Green: the bias the valve needs for each current at ') + fmtNum(u.va) + ' V, from its model. Brass: what this module gives. Where they cross is where the stage settles.' +
          (up ? ' The steep crossing holds the current: a few volts of bias hardly move it.' : '');
      }
      out.push(pl);
      // E26: the feed's ripple comes down through the transformer and, through a capacitor, onto the cathode: the two oppose
      if (m.model.cathode === 'bypassed' && u && u.ride && u.iron && p.c_uF) {
        var Cq = capsOf(p), all = Cq.down + Cq.up, sh = [], nul = 1 / (u.mu + 1);
        for (var q = 0; q <= 100; q++) sh.push([q, u.ride(p.r_ohm, all * (1 - q / 100), all * q / 100)]);
        out.push({ title: 'The feed\'s ripple through the stage', x: { label: 'of the capacitance, up to the feed', unit: '%' }, y: { label: 'against all to ground', unit: '×', from0: true },
                   series: [{ pts: sh, label: fmtNum(all) + ' µF in all', tone: 'brass' }],
                   marks: [{ x: 100 * Cq.up / all, y: u.ride(p.r_ohm, Cq.down, Cq.up), label: 'the design', tone: 'text' }, { x: 100 * nul, y: u.ride(p.r_ohm, all * (1 - nul), all * nul), label: 'cancels, near 1 / (µ + 1)', tone: 'ok' }],
                   note: 'A capacitor from the cathode up to the feed puts part of the feed\'s ripple on the cathode, against the ripple that comes down through the transformer. With µ times as much to ground as to the feed, here ' + fmtNum(Number(u.mu.toPrecision(2))) + ' times, the two cancel. All of it up to the feed lets the most through.' });
      }
    } else if (mk === 'plate-load' && m.model.load === 'cathode') {
      var F3 = followerOf(u);
      if (F3) {
        var rls = logspace(100, 1e6, 61);
        out.push({ title: 'Level against the load it drives', x: { label: 'load beside its resistor', unit: 'Ω', log: true }, y: { label: 'level', unit: 'dB' },
                   series: [{ pts: rls.map(function (r) { return [r, 20 * Math.log10(followerOf(u, Bench.par(F3.rk, r)).gain)]; }), label: shortName(u.tube.name), tone: 'brass' }],
                   marks: isFinite(u.rNext) && u.rNext <= 1e6 && u.rNext >= 100 ? [{ x: u.rNext, y: 20 * Math.log10(F3.gain), label: 'the design', tone: 'text' }] : [],
                   note: 'The same valve in the middle of the band. With ' + fmtNum(Number(F3.zout.toPrecision(3))) + ' Ω of its own it hardly notices a load until that load comes near it; the current it can give runs out sooner.' });
      }
    } else if (mk === 'plate-load' && m.model.load === 'srpp') {
      if (u && u.pair) {
        var rlx = logspace(1000, 1e6, 61), dbg = function (r) { return 20 * Math.log10(pairGain(u, r)); };
        out.push({ title: 'Gain against the load it drives', x: { label: 'load', unit: 'Ω', log: true }, y: { label: 'gain', unit: 'dB' },
                   series: [{ pts: rlx.map(function (r) { return [r, dbg(r)]; }), label: shortName(u.tube.name) + ' SRPP', tone: 'brass' },
                            { pts: rlx.map(function (r) { var R = Bench.par(100000, r); return [r, 20 * Math.log10(u.mu * R / (u.ra + (u.mu * (u.pair.out === 'plate' ? u.pair.R : u.pair.R - u.pair.r2) / u.gain - u.ra - u.pair.R) + R))]; }), label: 'on 100 kΩ', tone: 'faint' }],
                   marks: isFinite(u.rNext) && u.rNext <= 1e6 && u.rNext >= 1000 ? [{ x: u.rNext, y: dbg(u.rNext), label: 'the design', tone: 'text' }] : [],
                   note: 'The same valve in the middle of the band, on the pair and on a plain 100 kΩ plate resistor. The pair keeps its gain into heavier loads.' });
      }
    } else if (mk === 'plate-load') {
      var fs = logspace(10, 1e5, 61), z = fs.map(function (f) { return [f, cabs(loadZ(m, p, u, f))]; });
      out.push({ title: 'Load on the plate', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'impedance', unit: 'Ω', log: true },
                 series: [{ pts: z, label: m.short, tone: 'brass' }], marks: [{ x: 1000, y: cabs(loadZ(m, p, u, 1000)), label: 'at 1 kHz', tone: 'text' }],
                 note: m.model.load === 'transformer' ? 'The reflected load in parallel with the primary inductance, plus the primary copper. ' + (p.ll_mH > 0 && p.cs_pF > 0 ? 'Its leakage and its windings\' capacitance set the top of the band, below.' : 'Its leakage and its windings\' capacitance, which set the top of the band, are not on record.') :
                       m.model.load === 'choke' ? 'An inductor\'s reactance rises with frequency; at the bottom of the band the load falls to its copper.' : 'Flat: the bench models no capacitance on this load yet (Phase 6).' });
      if (m.id === 'interstage-transformer' && p.ll_mH > 0 && p.cs_pF > 0) {
        out.push({ title: 'What the driver\'s resistance does to the top', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'level', unit: 'dB' },
                   series: [[1500, 'brass'], [4000, 'dc'], [8000, 'faint']].map(function (q) { return { pts: logspace(1000, 200000, 91).map(function (f) { return [f, Math.max(-18, interDb(p, q[0], 50, f))]; }), label: fmtNum(q[0]) + ' Ω', tone: q[1] }; }), marks: [],
                   note: 'From valves of 1500, 4000 and 8000 Ω into 50 pF of grid. ' + (p.ratio < 1 ? 'A step-up of 1 : ' + fmtNum(Number((1 / p.ratio).toPrecision(2))) + ' makes ' + fmtNum(Number((1 / (p.ratio * p.ratio)).toPrecision(2))) + ' times that of it at the grid, with the windings\' own ' + fmtNum(p.cs_pF) + ' pF to charge: it wants a driver of low resistance.' : 'The lower the driver\'s resistance, the further the top goes, until nothing damps the leakage any more.') });
      }
      if (u && u.mu) {
        var g = fs.map(function (f) { return [f, 20 * Math.log10(plateGain(u, loadZ(m, p, u, f)))]; });
        out.push({ title: 'Gain, grid to plate', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'gain', unit: 'dB' },
                   series: [{ pts: g, label: shortName(u.tube.name), tone: 'brass' }], hline: { y: 20 * Math.log10(u.mu), label: 'µ = ' + u.mu.toFixed(1), tone: 'faint' },
                   note: 'µ Z / (ra + Z) with the valve\'s µ and ra at ' + fmtNum(u.va) + ' V, ' + fmtNum(u.ia * 1000) + ' mA. The higher the load against ra, the nearer the gain comes to µ.' });
      }
    } else if (mk === 'screen-feed') {
      var S0 = screenAt(m, p, u);
      if (S0 && S0.shelf) {
        // the bottom of the band with this capacitor, and with a tenth of it
        var fs0 = logspace(0.5, 1000, 81), shelf = function (k) { var e = Object.assign({}, S0.shelf, { tau: S0.shelf.tau * k }); return fs0.map(function (f) { return [f, 10 * Math.log10(Bench.lowGain2([e], f))]; }); };
        out.push({ title: 'What the screen capacitor leaves of the bass', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'level', unit: 'dB' },
                   series: [{ pts: shelf(1), label: fmtNum(p.c_uF) + ' µF', tone: 'brass' }, { pts: shelf(0.1), label: fmtNum(Number((p.c_uF / 10).toPrecision(3))) + ' µF', tone: 'faint' }],
                   marks: S0.f3 && S0.f3 > 0.5 ? [{ x: S0.f3, y: -3.01, label: fmtNum(Number(S0.f3.toPrecision(3))) + ' Hz', tone: 'text' }] : [],
                   note: 'The capacitor holds the screen still while the grid swings. Where it lets go, the screen falls as the grid rises and takes ' + fmtNum(Number((20 * Math.log10(S0.shelf.depth)).toPrecision(2))) + ' dB of the gain with it.' });
      }
      if (S0) {
        // where the screen settles against the voltage of its feed
        var refV = m.model.screen === 'ref', vs = [], F0 = u.screenFeed, at0 = function (V) { var z = screenAt(m, p, Object.assign({}, u, { screenFeed: V })); return z ? z.v + (u.vk || 0) : 0; };
        for (var iv = 1; iv <= 60; iv++) vs.push(F0 * 1.4 * iv / 60);
        out.push({ title: refV ? 'The reference holds the screen' : 'The screen against its supply', x: { label: 'supply', unit: 'V' }, y: { label: 'screen', unit: 'V', from0: true },
                   series: [{ pts: vs.map(function (V) { return [V, at0(V)]; }), label: m.short, tone: 'brass' }],
                   marks: [{ x: F0, y: at0(F0), label: 'the design', tone: 'text' }],
                   note: refV ? 'With the grid held where it is. Below the knee the resistor no longer feeds the reference, and the screen follows the supply.' : 'With the grid held where it is. A screen draws more as it rises, so the resistor takes up part of any change in the supply.' });
      }
    } else if (mk === 'coupling-cap') {
      var rs2 = u && u.zsrc ? u.zsrc : 0, fc = 1 / (TAU * p.c_uF * 1e-6 * (p.rg_ohm + rs2));
      var h = logspace(0.5, 1000, 61).map(function (f) { return [f, -10 * Math.log10(1 + Math.pow(fc / f, 2))]; });
      out.push({ title: 'The high-pass it makes', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'level', unit: 'dB' },
                 series: [{ pts: h, label: m.short, tone: 'brass' }], marks: [{ x: fc, y: -3.01, label: fmtNum(Number(fc.toPrecision(3))) + ' Hz', tone: 'text' }],
                 note: 'One pole: C into the grid leak' + (rs2 ? ' plus the stage\'s own output resistance' : '') + '. The design\'s other low-frequency elements add their own.' });
    } else if (mk === 'parafeed' && u && u.para) {
      // E25: the bottom of the band with this capacitor, half of it and twice of it; then the hump against the capacitor
      var P0 = u.para(p), fp = logspace(1, 1000, 91), withC = function (k) { return u.para(Object.assign({}, p, { c_uF: p.c_uF * k })).e; };
      var lineOf = function (e) { return fp.map(function (f) { return [f, 10 * Math.log10(Bench.lowGain2([e], f))]; }).filter(function (q) { return q[1] > -24; }); };
      if (P0.e) {
        out.push({ title: 'The bottom of the band', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'level', unit: 'dB' },
                   series: [{ pts: lineOf(withC(0.5)), label: fmtNum(Number((p.c_uF / 2).toPrecision(2))) + ' µF', tone: 'faint', dash: true }, { pts: lineOf(withC(2)), label: fmtNum(Number((p.c_uF * 2).toPrecision(2))) + ' µF', tone: 'faint' },
                            { pts: lineOf(P0.e), label: fmtNum(p.c_uF) + ' µF', tone: 'brass' }],
                   marks: P0.e.f3 ? [{ x: P0.e.f3, y: -3.01, label: fmtNum(Number(P0.e.f3.toPrecision(2))) + ' Hz', tone: 'text' }] : [],
                   note: 'This stage by itself, 0 dB in the middle of the band. The capacitor and the primary\'s ' + fmtNum(p.lp_h) + ' H resonate at ' + fmtNum(Number((1 / (TAU * Math.sqrt(p.lp_h * p.c_uF * 1e-6))).toPrecision(2))) + ' Hz: below that the level falls away fast, and the less damping there is the higher it stands just above.' });
        if (P0.e.L) {
          var hump = logspace(1 / 12, 12, 49).map(function (k) { return [p.c_uF * k, humpAt(u, p, k)]; });
          out.push({ title: 'The hump against the capacitor', x: { label: 'parafeed capacitor', unit: 'µF', log: true }, y: { label: 'hump', unit: 'dB', from0: true },
                     series: [{ pts: hump, label: fmtNum(p.lp_h) + ' H primary', tone: 'brass' }], marks: [{ x: p.c_uF, y: P0.e.peak ? P0.e.peak.db : 0, label: 'the design', tone: 'text' }],
                     note: 'How far the bass stands above the middle of the band. The load damps it while the capacitor is small, the valve\'s own resistance while it is large; between the two neither does.' });
        }
      }
    } else if (mk === 'input' && isStep(m)) {
      var src34 = [[STEP_FROM, 'brass'], [600, 'dc'], [2000, 'faint']].map(function (q) { var c = stepChain(m, p, q[0], 100); return { pts: logspace(5, 200000, 91).map(function (f) { return [f, Math.max(-18, c.db(f))]; }), label: q[0] + ' Ω', tone: q[1] }; });
      out.push({ title: 'What the source\'s resistance does', x: { label: 'frequency', unit: 'Hz', log: true }, y: { label: 'level', unit: 'dB' }, series: src34, marks: [],
                 note: 'From a source of ' + STEP_FROM + ', 600 and 2000 Ω into 100 pF of grid. The turns multiply it by ' + fmtNum(p.ratio * p.ratio) + ', and it drives the windings\' own ' + fmtNum(p.cs_pF) + ' pF: a weak source loses the treble. A strong one leaves the leakage to ring with it, which a resistor and a capacitor across the secondary take down.' });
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
                 note: (p.l_h ? 'Twice as steep as an R-C pole above its resonance, and hardly any voltage lost.' : 'One pole, 1 / (2πRC).') + ' The capacitor\'s own resistance, which sets a floor, is left out.' });
    } else if (mk === 'output-tap' && u && u.loop) {
      var Lp = u.loop, fb = [], zo = [];
      for (var ft = 0; ft <= 30; ft++) { var fx = 0.6 * ft / 30; fb.push([100 * fx, 20 * Math.log10(1 + Lp.T * fx / Lp.frac)]); zo.push([100 * fx, Lp.zAt(fx)]); }
      out.push({ title: 'Feedback against where the tap sits', x: { label: 'share of the primary', unit: '%' }, y: { label: 'feedback', unit: 'dB', from0: true },
                 series: [{ pts: fb, label: 'the loop', tone: 'brass' }], marks: [{ x: 100 * p.frac, y: 20 * Math.log10(1 + Lp.T * p.frac / Lp.frac), label: 'the design', tone: 'text' }],
                 note: 'At 0 % the driver hangs from the supply and there is no loop. The nearer the tap sits to the plate, the more of the output swing comes back.' });
      out.push({ title: 'Output impedance against where the tap sits', x: { label: 'share of the primary', unit: '%' }, y: { label: 'output impedance', unit: 'Ω', from0: true },
                 series: [{ pts: zo, label: shortName(Lp.output.name), tone: 'brass' }], marks: [{ x: 100 * p.frac, y: Lp.zAt(p.frac), label: 'the design', tone: 'text' }],
                 note: 'The loop holds the plate against the load, so the valve looks like one of lower plate resistance.' });
    } else if (mk === 'filament-regulator') {
      var lo = p.filament_v + (p.bias_v || 0), ok = [], short = [];
      for (var r = 0; r <= 48; r++) { var raw = lo + 12 * r / 48, hw = (raw - lo) * p.a; (raw - lo >= m.model.headroom_v - 1e-9 ? ok : short).push([raw, hw]); }
      if (short.length && ok.length) short.push(ok[0]);
      out.push({ title: 'Heat against raw DC', x: { label: 'raw DC', unit: 'V' }, y: { label: 'heat', unit: 'W', from0: true },
                 series: [{ pts: short, label: 'below the minimum', tone: 'hot', dash: true }, { pts: ok, label: m.short, tone: 'brass' }],
                 band: { y0: m.model.heat_band_w[0], y1: m.model.heat_band_w[1], label: 'the note\'s ' + m.model.heat_band_w[0] + ' to ' + m.model.heat_band_w[1] + ' W' },
                 marks: [{ x: p.raw_v, y: FORMULAS.heat_w(p), label: fmtNum(p.raw_v) + ' V raw', tone: 'text' }],
                 note: 'Everything the filament' + (p.bias_v ? ' and its bias resistor do' : ' does') + ' not take becomes heat on the heatsink. Below ' + m.model.headroom_v + ' V of headroom the note says the regulator no longer regulates.' });
      out.push(rawPlot(m, p, filamentOf(m, p, u && u.power)));
    } else if (mk === 'rectifier-ladder') {
      var S2 = simOf(m, p), nd2 = S2.nodes, pol2 = polOf(m), ticks = nd2.map(function (x, k) { return { v: k + 1, label: 'C' + (k + 1) }; });
      var rip = nd2.map(function (x, k) { return [k + 1, x.rip_pk / Math.SQRT2]; });
      var handM = nd2.map(function (x, k) { return { x: k + 1, y: nd2[0].rip_pk / Math.SQRT2 * S2.hand.gain[k], label: k ? 'hand ' + (20 * Math.log10(S2.hand.gain[k] / S2.hand.gain[k - 1])).toFixed(0) + ' dB' : 'by hand', tone: 'ok' }; });
      out.push({ title: 'Ripple, node by node', x: { label: 'capacitor', ticks: ticks }, y: { label: 'ripple, rms', unit: 'V', log: true },
                 series: [{ pts: rip, label: 'stepped', tone: 'dc' }], marks: handM,
                 note: 'Ripple at ' + fmtNum(S2.ripple_hz) + ' Hz on each capacitor, from the time-stepped supply; green rings: the same ladder solved by hand, node to node. C1 is ' + fmtNum(Number(nd2[0].pp.toPrecision(3))) + ' V peak to peak, under the ' + fmtNum(Number(S2.hand.bound_pp.toPrecision(3))) + ' V of ' + boundWords(p) + '.' });
      var on = S2.on, f2 = on.first.map(function (v, k) { return [on.t[k], pol2 * Math.max(0, v)]; }), l2 = on.last.map(function (v, k) { return [on.t[k], pol2 * Math.max(0, v)]; });
      out.push({ title: 'Switch-on', x: { label: 'time', unit: 's' }, y: { label: 'voltage', unit: 'V', from0: true },
                 series: [{ pts: f2, label: 'C1', tone: 'dc' }, { pts: l2, label: 'C' + nd2.length, tone: 'brass' }],
                 hline: { y: pol2 * S2.noLoad, label: 'no-load ' + fmtNum(Math.round(pol2 * S2.noLoad)) + ' V', tone: 'hot' },
                 note: pol2 < 0 ? 'From rest, with the load drawing from the start. With nothing drawn, C1 charges to the winding\'s peak: the dashed line.'
                                : 'From rest, with the stages drawing current from the start. Before the valves warm up they draw nothing, and C1 rises to the winding\'s peak: the dashed line, the highest voltage in the amplifier.' });
      var sweep = [], marks3 = [];
      // out against the current drawn: a bias supply's network is a resistance, so the sweep steps it the other way
      var rl = m.model.load === 'resistor';
      [0.4, 0.6, 0.8, 1, 1.25, 1.5, 1.8].forEach(function (k) {
        var q = {}; for (var kk in p) q[kk] = p[kk];
        if (rl) q.load_kohm = p.load_kohm / k; else q.load_mA = p.load_mA * k;
        var r3 = simOf(m, q); sweep.push([r3.load.i * 1000, pol2 * r3.nodes[r3.nodes.length - 1].dc]);
      });
      marks3.push({ x: S2.load.i * 1000, y: pol2 * nd2[nd2.length - 1].dc, label: fmtNum(Math.round(pol2 * nd2[nd2.length - 1].dc)) + ' V at ' + fmtNum(Number((S2.load.i * 1000).toPrecision(3))) + ' mA', tone: 'text' });
      out.push({ title: 'Output against load', x: { label: 'load current', unit: 'mA' }, y: { label: 'out', unit: 'V' },
                 series: [{ pts: sweep, label: m.short, tone: 'dc' }], marks: marks3,
                 note: 'The winding\'s copper, the rectifier\'s drop and the ' + (ladderOf(p, m)[1].r_ohm != null ? 'filter resistors' : 'chokes\' copper') + ' all take more as the current rises.' });
    } else if (mk === 'lm317-ccs' || mk === 'cv-regulator') {
      var cv3 = mk === 'cv-regulator', lo3 = p.filament_v + (p.bias_v || 0) + (cv3 ? 0 : m.model.vref_v), ok3 = [], sh3 = [];
      for (var r4 = 0; r4 <= 48; r4++) { var raw4 = lo3 + 10 * r4 / 48, hw4 = (raw4 - lo3) * p.a; (raw4 - lo3 >= (cv3 && num(p.dropout_v) ? p.dropout_v : m.model.dropout_v) - 1e-9 ? ok3 : sh3).push([raw4, hw4]); }
      if (sh3.length && ok3.length) sh3.push(ok3[0]);
      out.push({ title: 'Heat against raw DC', x: { label: 'raw DC', unit: 'V' }, y: { label: 'heat in the regulator', unit: 'W', from0: true },
                 series: [{ pts: sh3, label: 'below dropout', tone: 'hot', dash: true }, { pts: ok3, label: m.short, tone: 'brass' }],
                 marks: [{ x: p.raw_v, y: Math.max(0, (p.raw_v - lo3) * p.a), label: fmtNum(p.raw_v) + ' V raw', tone: 'text' }],
                 note: cv3 ? 'The regulator takes all of the raw voltage above its output. Below the dropout it stops regulating.'
                           : 'The set resistor always takes Vref × I; the regulator takes the rest of the raw voltage above the filament. Below the dropout it stops regulating.' });
      out.push(rawPlot(m, p, filamentOf(m, p, u && u.power)));
    } else if (mk === 'filament-crc') {
      var F7 = filamentOf(m, p), c1w = F7.raw.sim.nodes[0].wave, c2w = F7.raw.sim.nodes[1].wave, N7 = c1w.length, w1 = [], w2 = [];
      for (var q7 = 0; q7 < N7; q7 += 4) { var t7 = 1000 * q7 / N7 / (Number(p.hz) || 50); w1.push([t7, c1w[q7]]); w2.push([t7, c2w[q7]]); }
      out.push({ title: 'The two capacitors over one mains cycle', x: { label: 'time', unit: 'ms' }, y: { label: 'DC', unit: 'V' },
                 series: [{ pts: w1, label: 'C1', tone: 'faint' }, { pts: w2, label: 'C2, the filament', tone: 'dc' }],
                 note: 'The bridge tops C1 up near each peak and the filament drains it between. The resistor and C2 smooth it to ' + small(F7.raw.pp, 'V') + ' peak to peak across the filament. Bigger capacitors or more resistance leave less, and the resistor then asks for more volts from the winding.' });
      var h1 = u && u.heats;
      if (h1 && h1.tube.model) {
        var cw = Supply.filamentCentroid(Bench, h1.tube.model, h1.va, h1.vg, p.filament_v), pw = [], rp7 = F7.reg.ripple;
        for (var q8 = 0; q8 <= 100; q8++) pw.push([q8, 1e3 * Math.abs(q8 / 100 - 0.5 - cw) * rp7]);
        out.push({ title: 'Where the hum pot\'s wiper stands', x: { label: 'along the filament, from its − end', unit: '%' }, y: { label: 'ripple in the signal', unit: 'mV', from0: true },
                   series: [{ pts: pw, label: shortName(h1.tube.name), tone: 'brass' }],
                   marks: [{ x: 100 * (0.5 + cw), y: 0, label: 'the ripple cancels', tone: 'ok' }, { x: 100, y: 1e3 * (0.5 - cw) * rp7, label: 'no pot, + end', tone: 'text' }],
                   note: 'The cathode circuit takes the filament at the wiper. On one side of it the ripple lifts the filament, on the other it lowers it, and where the two weigh the same it drops out of the signal: a little towards the − end, where the grid is less negative and the valve emits more.' });
      }
    } else if (mk === 'dc-heater') {
      var H2 = heaterOf(m, p), wv = H2.sim.nodes[0].wave, N2 = wv.length, raw2 = [];
      for (var q2 = 0; q2 < N2; q2 += 4) raw2.push([1000 * q2 / N2 / (Number(p.hz) || 50), wv[q2]]);
      out.push({ title: 'Raw DC over one mains cycle', x: { label: 'time', unit: 'ms' }, y: { label: 'raw DC', unit: 'V' },
                 series: [{ pts: raw2, label: 'capacitor', tone: 'dc' }],
                 hline: { y: p.v_out + m.model.dropout_v, label: 'needs ' + fmtNum(Number((p.v_out + m.model.dropout_v).toPrecision(3))) + ' V', tone: 'hot' },
                 note: 'The bridge tops the capacitor up near each peak; between peaks the heater current drains it. The regulator needs the trough above its output plus its dropout.' });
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
  /* the safety line, with true minus signs for the voltages below ground */
  function safety(m, p, us) {
    var r = safety0(m, p, us);
    if (r && r.text) r.text = r.text.replace(/(^|[\s(,:])-(?=\d)/g, '$1\u2212');
    return r;
  }
  function safety0(m, p, us) {
    var mk = m.model.kind, vmax = function (f) { var v = 0; (us || []).forEach(function (u) { var x = f(u); if (num(x) && Math.abs(x) > Math.abs(v)) v = x; }); return v; };
    var hv = function (v) { return Math.abs(v) > 60; };
    if (mk === 'cathode-bias') {
      if (m.model.cathode === 'fixed') { var rail = vmax(function (u) { return u.biasRail; }) || p.v; return { hv: hv(rail), text: 'Negative supply: ' + fmtNum(p.v) + ' V at the grid' + (rail && rail !== p.v ? ', from a ' + fmtNum(rail) + ' V rail' : '') + '. If the bias fails the valve runs away: fit a fuse or a current limit in the cathode or filament return.' }; }
      var b = vmax(function (u) { return u.ia != null ? biasOf(m, paramsFor(m, u.params), u.ia, u.tube, u.vfil) : null; }) || (m.model.cathode === 'diodes' ? biasOf(m, p, 0) : null);
      var cu = m.model.cathode === 'bypassed' ? vmax(function (u) { return capsOf(paramsFor(m, u.params)).up > 0 ? u.supplyV : null; }) : 0;   // E20, E26
      return { hv: hv(b), text: (b ? 'Up to ' + fmtNum(Number(b.toPrecision(3))) + ' V across it where used. ' : '') + (hv(b) ? 'Above 60 V: treat the cathode as live. ' : 'Low voltage, but it sits under a valve on a high-voltage supply. ') + (m.model.cathode === 'filament-bias' ? 'It carries the filament current: rate it well above R × I².' : '') + (cu ? 'A capacitor up to the feed holds all of it at switch-on, up to ' + fmtNum(Math.round(cu)) + ' V where used: rate it for that.' : '') };
    }
    if (mk === 'direct') {
      var vd = vmax(function (u) { return u.next ? u.next.vk : null; }), vs0 = vmax(function (u) { return u.supplyV; });
      return { hv: true, text: (vd ? 'The next cathode sits at up to ' + fmtNum(Number(vd.toPrecision(3))) + ' V where used: check the valve\'s heater-to-cathode rating. ' : 'It lifts the next cathode to the plate\'s voltage: check the valve\'s heater-to-cathode rating. ') +
        'Until the first valve conducts, the next grid and cathode climb towards ' + (vs0 ? 'its ' + fmtNum(Math.round(vs0)) + ' V feed' : 'its feed') + ': rate the cathode capacitor for that.' };
    }
    if (mk === 'parafeed') {
      var v5 = vmax(function (u) { return u.supplyV || u.va; });
      return { hv: true, text: 'The capacitor holds the plate\'s DC, and until the valve conducts the whole supply' + (v5 ? ': up to ' + fmtNum(Number(v5.toPrecision(3))) + ' V where used' : '') + '. Rate it for that. It keeps the charge after switch-off, and one that leaks puts it on the transformer.' };
    }
    if (mk === 'screen-feed') {
      var vf5 = vmax(function (u) { return u.screenFeed; });
      return { hv: true, text: 'Until the valve warms up it draws nothing, and ' + (m.model.screen === 'ref' ? 'the resistor and the reference stand between the screen and the whole supply' : 'the screen and its capacitor climb to the whole supply') + (vf5 ? ': up to ' + fmtNum(Number(vf5.toPrecision(3))) + ' V where used.' : '.') +
        (m.model.screen === 'ref' ? ' Take the reference out and the screen climbs to it.' : ' Rate the capacitor for that. It keeps the charge after switch-off.') };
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
    if (mk === 'input' && isStep(m)) return { hv: false, text: 'Line level only. Its secondary\'s cold end is on the amplifier\'s signal ground; the source\'s ground can stay apart, and the can goes to the chassis.' };
    if (mk === 'input') return { hv: false, text: 'Line level only. Its ground is the amplifier\'s signal ground.' };
    if (mk === 'output-tap') return { hv: true, text: 'The tap carries the output stage\'s supply, and swings with its plate: tens of volts of signal on top of the B+.' };
    if (mk === 'rc-decouple') return { hv: hv(p.v_in), text: 'Carries the rail: up to ' + fmtNum(p.v_in) + ' V at its input' + (hv(p.v_in) ? ', and its capacitor holds the charge after switch-off.' : '.') };
    if (mk === 'filament-regulator') return { hv: false, text: 'Low voltage, but ' + fmtNum(Number(FORMULAS.heat_w(p).toPrecision(3))) + ' W of heat: mount it on its heatsink, away from capacitors.' + (p.bias_v ? ' With filament bias its output sits ' + fmtNum(p.bias_v) + ' V above ground.' : '') };
    if (mk === 'shunt-regulator') return { hv: true, text: 'High voltage: ' + fmtNum(p.v_in) + ' V at its input, ' + fmtNum(p.v_out) + ' V out. Its heatsinks can be live.' };
    if (mk === 'reference') return { hv: true, text: 'Runs from the raw bias rail, a high voltage below ground, and sets ' + fmtNum(p.v_out) + ' V. If it fails, the output valve loses its bias: measure the bias before the valves are in.' };
    if (mk === 'rectifier-ladder') {
      var S = simOf(m, p), pol = polOf(m), top = Math.max(S.noLoad, S.peak.v), Rr = S.R, extra = [];
      if (Rr && Rr.i_peak_max && S.rect.i_pk > Rr.i_peak_max) extra.push('The rectifier\'s peak current, ' + fmtNum(Math.round(S.rect.i_pk * 1000)) + ' mA, is above the ' + fmtNum(Rr.i_peak_max * 1000) + ' mA its sheet allows.');
      if (Rr && Rr.c_in_max && p.c1_uF > Rr.c_in_max) extra.push('C1 is above the ' + fmtNum(Rr.c_in_max) + ' µF its sheet allows.');
      return { hv: top > 60, v: pol * top, text: 'Up to ' + fmtNum(Math.round(pol * top)) + ' V: C1 charges to the winding\'s peak ' + idleWords(m) + '; ' + fmtNum(Math.round(pol * S.nodes[S.nodes.length - 1].dc)) + ' V in use. The capacitors hold it after switch-off: fit a bleeder, and measure before you touch.' + (extra.length ? ' ' + extra.join(' ') : '') };
    }
    if (mk === 'lm317-ccs') return { hv: false, text: 'Low voltage, but ' + fmtNum(Number(Supply.lm317({ a: p.a, filament_v: p.filament_v, bias_v: p.bias_v, raw_v: p.raw_v, vref_v: m.model.vref_v, dropout_v: m.model.dropout_v }).heat_w.toPrecision(3))) + ' W in the regulator: mount it on a heatsink.' };
    if (mk === 'filament-crc') return { hv: false, text: 'Low voltage, but ' + fmtNum(Number((p.r_ohm * p.a * p.a).toPrecision(2))) + ' W in the resistor and current pulses of several amperes in the diodes. Nothing limits the current: a cold filament draws much more than its running current at switch-on, and with the valve out the capacitors charge to the winding\'s peak, about ' + fmtNum(Number((filamentOf(m, p).raw.emf * Math.SQRT2).toPrecision(2))) + ' V: rate them for that.' };
    if (mk === 'cv-regulator') return { hv: false, text: 'Low voltage, but ' + fmtNum(Number(FORMULAS.heat_w(p).toPrecision(3))) + ' W in the regulator: mount it on a heatsink. Holding a voltage, it lets a cold filament draw more than its running current at switch-on, until the regulator\'s own current limit holds it.' };
    if (mk === 'dc-heater') { var H = heaterOf(m, p); return { hv: false, text: 'Low voltage. ' + fmtNum(Number(H.heat_w.toPrecision(3))) + ' W in the regulator and a large capacitor charged to ' + fmtNum(Number((H.raw_dc).toPrecision(3))) + ' V: it can deliver a heavy current into a short.' }; }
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
    if (c.kind === 'spice') {
      // a run of the netlist the app writes for a design, against the bench at the same output
      var ch0 = Designs.toChain(env.designs[c.design], env.tubes); Bench.prepare(ch0);
      r.model = 20 * Math.log10(Bench.distortionAt(ch0, c.vout_rms).h2); r.known = c.h2_db; r.unit = 'dB';
      r.knownWhat = c.run; r.modelWhat = 'bench'; r.verdict = Math.abs(r.model - r.known) <= (c.tol_db || 0.1) ? 'agrees' : 'differs';
      return r;
    }
    if (c.kind === 'bias_vs_bench' && m.model.kind === 'direct') {
      // E18: the resistor under the next cathode, against the plate's voltage and the bias the bench says it has to drop
      var dd = Designs.normalize(env.designs[c.design]), n1 = dd.stages[c.stage + 1], chD = Designs.toChain(env.designs[c.design], env.tubes); Bench.prepare(chD);
      r.known = chD.stages[c.stage + 1].vk; r.model = (n1.cathode && n1.cathode.r_ohm) * n1.ia_mA / 1000; r.unit = 'V';
      r.knownWhat = 'bench, the plate and the bias above it'; r.modelWhat = 'the record\'s resistor times its current'; r.verdict = within(r.model, r.known, tol);
      return r;
    }
    if (c.kind === 'bias_vs_bench') {
      var d = Designs.normalize(env.designs[c.design]), st = d.stages[c.stage], t = env.tubes[st.tube];
      var raw = (env.designs[c.design].stages[c.stage].bias || {}), p = paramsFor(m, raw.params);
      var vg = Bench.gridFor(t.model, st.va_v, st.ia_mA / 1000), chB = Designs.toChain(env.designs[c.design], env.tubes); Bench.prepare(chB);
      r.known = vg == null ? null : Math.abs(vg) + (chB.stages[c.stage].vin || 0); r.model = biasOf(m, p, st.ia_mA / 1000, t, filamentV(d, st, t)); r.unit = 'V';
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
      r.model = FORMULAS[c.formula](pf, m); r.modelWhat = 'this module';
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
    if (c.kind === 'supply') return supplyCheck(m, c, r, tol, env);
    r.verdict = 'not modelled';
    return r;
  }
  /* supply checks: rect_table (the rectifier's own sheet rows), ladder_hand (node to node against the hand ladder, in dB),
     ripple_bound (C1 under I/(2fC) and within 40 % of it), v_out and highest_v (against a design's record), hum_hand (a design's
     hum by the hand method of reference/generators/circuit_calc.py) */
  function supplyCheck(m, c, r, tol, env) {
    var p = paramsFor(m, c.at || (c.design ? designSupply(env, c.design, c.supply).params : {}));
    if (c.design && c.at && c.supply) p = paramsFor(m, Object.assign({}, designSupply(env, c.design, c.supply).params, c.at));
    if (c.measure === 'rect_table') {
      var R = rectOf(p.rect);
      r.rows = (R && R.fit ? R.fit.rows : []).map(function (x) {
        return { text: '2 × ' + x.v_ac_rms + ' V rms, ' + x.z_ohm + ' Ω, ' + x.c_in_uF + ' µF, ' + x.i_out_mA + ' mA' + (x.fitted ? ' (fitted)' : ''), known: x.sheet, model: x.model, unit: 'V', verdict: within(x.model, x.sheet, tol) };
      });
      r.verdict = !r.rows.length ? 'not modelled' : r.rows.every(function (x) { return x.verdict === 'agrees'; }) ? 'agrees' : 'differs';
      r.knownWhat = 'the sheet'; r.modelWhat = 'stepped'; return r;
    }
    if (c.measure === 'raw_table') {
      // E12: the note's own raw supplies, from its transformer ratings and filters, against the raw DC it prints
      var rw = m.model.raw || {};
      r.rows = (m.model.raw_examples || []).filter(function (x) { return x.v_ac && x.a_rated && env.tubes[x.valves[0]]; }).map(function (x) {
        var t = env.tubes[x.valves[0]], q = Supply.filamentRaw({ v_ac: x.v_ac, i_rated: x.a_rated, reg: rw.reg, vf_v: rw.vf_v, rd_ohm: rw.rd_ohm, a: t.filament.a, c_uF: x.c_uF, r_ohm: x.r_ohm, hz: 50 });
        return { text: x.valves.map(function (v) { return v.toUpperCase(); }).join(', ') + ' at ' + fmtNum(t.filament.a) + ' A: ' + fmtNum(x.v_ac) + ' V ' + fmtNum(x.a_rated) + ' A winding, ' + fmtNum(x.c_uF) + ' µF, 2 × ' + fmtNum(x.r_ohm) + ' Ω',
                 known: x.raw_v, model: q.dc, unit: 'V', verdict: within(q.dc, x.raw_v, tol) };
      });
      r.verdict = !r.rows.length ? 'not modelled' : r.rows.every(function (x) { return x.verdict === 'agrees'; }) ? 'agrees' : 'differs';
      r.knownWhat = 'the note\'s table'; r.modelWhat = 'stepped'; r.assumed = true; return r;
    }
    var S = simOf(m, p);
    if (c.measure === 'ladder_hand') {
      var g0 = S.nodes[0].rip_pk;
      r.rows = S.nodes.slice(1).map(function (x, k) {
        var sim = 20 * Math.log10(x.rip_pk / g0), hd = 20 * Math.log10(S.hand.gain[k + 1]);
        return { text: 'C1 to C' + (k + 2), known: hd, model: sim, unit: 'dB', verdict: Math.abs(sim - hd) <= (tol.abs_db || 1) ? 'agrees' : 'differs' };
      });
      r.verdict = r.rows.every(function (x) { return x.verdict === 'agrees'; }) ? 'agrees' : 'differs';
      r.knownWhat = 'by hand'; r.modelWhat = 'stepped'; return r;
    }
    if (c.measure === 'ripple_bound') {
      r.known = S.hand.bound_pp; r.model = S.nodes[0].pp; r.unit = 'V';
      r.knownWhat = boundWords(p); r.modelWhat = 'stepped, peak to peak';
      r.verdict = r.model <= r.known && r.model >= 0.6 * r.known ? 'agrees' : 'differs'; return r;
    }
    if (c.measure === 'v_out') {
      var nd = S.nodes[S.nodes.length - 1];
      r.known = c.value; r.model = (polOf(m)) * nd.dc; r.unit = 'V'; r.knownWhat = 'the record'; r.modelWhat = 'stepped';
      r.verdict = within(r.model, r.known, tol); r.assumed = Object.keys(designSupply(env, c.design, c.supply).assumed || {}).length > 0; return r;
    }
    if (c.measure === 'highest_v') {
      r.known = c.value; r.model = (polOf(m)) * Math.max(S.noLoad, S.peak.v); r.unit = 'V'; r.knownWhat = 'the record'; r.modelWhat = 'no-load peak';
      r.verdict = within(r.model, r.known, tol); return r;
    }
    if (c.measure === 'hum_hand') {
      var d = env.designs[c.design], h = c.hand, rail = Supply.handRail({ i_a: h.i_mA / 1000, c1_uF: h.c1_uF, f: h.f_hz, sections: h.sections });
      var T = supplyTree(d, { tubes: env.tubes, tap: c.tap, rails: (function () { var o = {}; o[c.supply] = rail.rms; return o; })() });
      r.known = c.value * 1e-6; r.model = T.hum.bplus_rms; r.unit = 'V'; r.scale = 1e6; r.shownUnit = 'µV';
      r.knownWhat = c.known_what || 'DESIGN.md'; r.modelWhat = 'hand method, ' + h.c1_uF + ' µF, ' + h.i_mA + ' mA, ' + h.f_hz + ' Hz';
      r.verdict = within(r.model, r.known, tol); return r;
    }
    r.verdict = 'not modelled'; return r;
  }
  function designSupply(env, id, sid) {
    var d = env.designs[id]; if (!d) throw new Error('unknown design ' + id);
    var sp = (d.supplies || []).filter(function (x) { return x.id === sid; })[0];
    if (!sp) throw new Error(id + ' has no supply ' + sid);
    return sp;
  }

  /* ------------------------------------------------------------------ a design's supply tree (E2, E3, E6, E7)
     Each supply computed with the design's values: a module that models it gives volts, ripple and heat; a supply fed from
     another passes its ripple on through its own filter; the current each carries comes from the stages it feeds (both
     channels for a supply shared by the amplifier). Then the hum at the output and the heat per box, and the highest
     voltage and where. opts: { tubes, tap, rails: { supplyId: ripple rms } to impose a ripple (the hand method), nth: which
     harmonic of the ripple the rails carry } */
  // opts.how: how much of each supply's switch-on is run (simOf); 'brief' unless it says 'steady'
  function supplyTree(d, opts) {
    opts = opts || {};
    // a resistor to ground after a dropper draws by the voltage it sits at, which is not known until the tree is solved:
    // one pass with the record's own figure (or none) finds it, and this one uses it
    if (!opts.vhint && ((d.supplies || []).some(function (x) { return x.params && x.params.bleed_ohm > 0; }) || (d.stages || []).some(function (x) { return x.screen && x.screen.use && x.screen.params && x.screen.params.v_ref > 0; }))) {
      var first = supplyTree(d, { tubes: opts.tubes, tap: opts.tap, drawn: opts.drawn, railsOnly: true, how: opts.how, vhint: {} }).rails, hint = {};
      Object.keys(first).forEach(function (k) { hint[k] = first[k].v; });
      opts = Object.assign({}, opts, { vhint: hint });
    }
    var n = Designs.normalize(d), tubes = opts.tubes, REG = Designs.registry();
    var chain = Designs.toChain(d, tubes, { tap: opts.tap }); Bench.prepare(chain);
    // opts.railsOnly: the rails alone, for the operating-point solve (E13), which runs this many times; opts.drawn: every
    // rectifier supply carries what the stages draw, not the record's own mA
    var res = opts.railsOnly ? null : Bench.atRest(chain), ch = d.channels || 2, out = {}, sup = {};   // a mono block (channels: 1) feeds one
    (d.supplies || []).forEach(function (sp) { sup[sp.id] = sp; });
    // current: what the stages on each feed draw, per channel, and what the supplies fed from it pass on
    function own(id) {
      var a = 0;
      n.stages.forEach(function (st, i) {
        var cs = chain.stages[i];
        if (st.feed === id) a += cs.ia || 0;
        if (st.feeds) Object.keys(st.feeds).forEach(function (k) { if (st.feeds[k] === id && k === 'pos') a += cs.ia || 0; });
        // a pentode's screen draws too, from the feed its own parts hang from (E30), else from the plate's
        if (cs.ig2 > 0 && (st.screen && st.screen.feed || st.feed) === id) a += screenDraw(cs, opts.vhint && num(opts.vhint[id]) ? opts.vhint[id] : sup[id].v);
      });
      return a;
    }
    function current(id) {
      var sp = sup[id], per = sp.per || 'amp', a = own(id) * (per === 'channel' ? 1 : ch);
      Object.keys(sup).forEach(function (k) { var x = sup[k]; if (x.from === id && x.use !== 'coleman-filament-regulator') { var bl = x.params && x.params.bleed_ohm, vb = opts.vhint && num(opts.vhint[k]) ? opts.vhint[k] : x.v, c2 = current(k) + (bl > 0 && num(vb) ? vb / bl : 0); a += (x.per === 'channel' && per !== 'channel') ? c2 * ch : c2; } });
      return a;
    }
    var hz0 = 50;
    // how many of a supply the amplifier has: one per valve it feeds (in both channels), one per channel, or one
    function count(sp, id) {
      if (sp.per === 'valve') return n.stages.filter(function (st) { return (st.filament && st.filament.feed === id) || (st.heater && st.heater.feed === id); }).length * ch;
      return sp.per === 'channel' ? ch : 1;
    }
    // a filament supply that feeds an output stage (of anything but a preamp) is held to the Coleman note's power-stage ripple
    function powerFed(id) {
      var last = n.stages.length - 1;
      return n.type !== 'preamp' && n.stages.some(function (st, i) { return i === last && st.filament && st.filament.feed === id; });
    }
    function solve(id) {
      if (out[id]) return out[id];
      var sp = sup[id], m = sp.use && REG[sp.use], o = { id: id, rail: sp.rail, use: sp.use || null, box: sp.box || null, v: sp.v, mA: sp.mA, per: sp.per || 'amp', assumed: sp.assumed || {}, modelled: false, ripple_rms: null, heat_w: 0, hv: null };
      o.drawn_mA = current(id) * 1000;
      var from = sp.from && sup[sp.from] ? solve(sp.from) : null;
      if (m) {
        var p = paramsFor(m, sp.params), mk = m.model.kind;
        if (mk === 'rectifier-ladder') {
          if (sp.mA == null || opts.drawn) p.load_mA = Math.round(o.drawn_mA * 100) / 100;
          var S = simOf(m, p, opts.how || 'brief'), last = S.nodes[S.nodes.length - 1], pol = polOf(m), Rr = S.R;
          o.v = pol * last.dc; o.ripple_rms = last.rip_pk / Math.SQRT2; o.ripple_hz = S.ripple_hz; hz0 = S.hz; o.modelled = true;
          // opts.nth: the ripple's second, third … harmonic in place of its first, for the noise profile's lines (E33)
          if (opts.nth > 1) { o.ripple_hz *= opts.nth; o.ripple_rms = Supply.harmonic(last.wave, Math.round(o.ripple_hz / S.hz)) / Math.SQRT2; }
          o.heat_w = S.rect.heat_w + (Rr ? Rr.heater_w : 0) + S.winding.heat_w + S.series.reduce(function (a, x) { return a + x.heat_w; }, 0);
          // where that heat is made, for the layout plan: the rectifier (its plates and, for a valve, its heater), the winding's copper, each series part
          o.heat_by = { rectifier: S.rect.heat_w + (Rr ? Rr.heater_w : 0), winding: S.winding.heat_w, series: S.series.map(function (x) { return x.heat_w; }) };
          o.hv = { v: pol * Math.max(S.noLoad, S.peak.v), where: 'the first filter capacitor of ' + sp.rail + ', ' + idleWords(m) };
          o.inUse = pol * last.dc; o.sim = S;
        } else if (mk === 'rc-decouple') {
          var vin = from ? from.v : (p.v_in || sp.v), ia = o.drawn_mA / 1000, per2 = sp.per === 'channel' ? 1 : ch;
          // gb: a resistor to ground after it, which draws its own share through the dropper
          var iR = sp.per === 'channel' ? ia : ia / per2, gb = p.bleed_ohm > 0 ? 1 / p.bleed_ohm : 0;
          o.v = (vin - p.r_ohm * iR) / (1 + p.r_ohm * gb); iR += o.v * gb;
          o.heat_w = (p.r_ohm * iR * iR + o.v * o.v * gb) * (sp.per === 'channel' ? ch : 1); o.modelled = true; o.bleed_mA = o.v * gb * 1000;
          if (from && from.ripple_rms != null) {
            var w = Supply.TAU * (from.ripple_hz || 2 * hz0), zl = iR > 0 ? o.v / iR : 1e12, zc = [0, -1 / (w * p.c_uF * 1e-6)];
            var z = Supply.complex.par([zl, 0], zc), H = Supply.complex.mag(Supply.complex.div(z, Supply.complex.add([p.r_ohm, w * (p.l_h || 0)], z)));   // l_h: a choke for the dropper
            o.ripple_rms = from.ripple_rms * H; o.ripple_hz = from.ripple_hz;
          }
          o.hv = { v: vin, where: sp.rail + (p.l_h ? ' choke' : ' dropper') + ', at its input' };
        } else if (mk === 'output-tap') {
          // E19: the tap on the next stage's primary: below that stage's supply by its share of the copper, which carries both plates' current
          var ti = n.stages.map(function (st, i) { return st.feed === id ? i : -1; }).filter(function (i) { return i >= 0; })[0], tn = ti != null ? chain.stages[ti + 1] : null, fr = p.frac;
          var cu = tn && tn.load && tn.load.kind === 'transformer' ? tn.load.rp * fr * (tn.ia + chain.stages[ti].ia) : 0;
          o.v = (from ? from.v : sp.v) - cu; o.modelled = true;
          if (from && from.ripple_rms != null) { o.ripple_rms = from.ripple_rms; o.ripple_hz = from.ripple_hz; }
        } else if (FIL_KINDS[mk]) {
          /* a filament regulator (E6, E12): the heat counts every regulator of this supply, (raw − filament − bias) × I
             each, whatever the kind; the raw supply's ripple and its trough; what the regulator lets into the filament.
             ripple_rms stays 0: nothing here feeds a plate. */
          var F = filamentOf(m, p, powerFed(id));
          o.fil = F; o.params = p; o.v = p.filament_v; o.ripple_rms = 0; o.modelled = true; o.margin_v = F.margin_v;
          o.heat_w = (F.kind === 'crc' ? F.heat_w : FORMULAS.heat_w(p)) * count(sp, id);   // E27: with no regulator, the resistor's and the diodes'
        } else if (mk === 'dc-heater') {
          var H2 = heaterOf(m, p); o.v = p.v_out; o.heat_w = (H2.heat_w + H2.rect_heat_w) * count(sp, id); o.ripple_rms = 0; o.modelled = true; o.margin_v = H2.margin_v;
        } else if (mk === 'reference') {
          /* a regulator its designer rates by its rejection (#32): the ripple of the supply it runs from, held down by that;
             "more than" makes what it passes the most it can be (ripple_bound) */
          o.v = p.v_out; o.modelled = true;
          if (from && from.ripple_rms != null) {
            o.ripple_rms = from.ripple_rms * Math.pow(10, -m.model.psr_db / 20); o.ripple_hz = from.ripple_hz;
            o.ripple_bound = !!m.model.psr_at_least;
          }
          o.hv = from && num(from.v) ? { v: from.v, where: sp.rail + ' reference, at its input' } : null;
        } else if (mk === 'shunt-regulator') {
          o.v = p.v_out; o.heat_w = (FORMULAS.series_heat_w(p) + FORMULAS.shunt_heat_w(p)) * count(sp, id); o.modelled = true;
          o.hv = { v: p.v_in, where: sp.rail + ' regulator, at its input' };
        }
      }
      // an ideal rail (the Workshop's lab supply): its stated voltage, no ripple, no sag
      if (!m && sp.ideal && num(sp.v)) { o.ripple_rms = 0; o.modelled = true; o.ideal = true; }
      if (opts.rails && opts.rails[id] != null) { o.ripple_rms = opts.rails[id]; o.ripple_hz = 120; o.imposed = true; }
      if (!o.hv && num(o.v) && Math.abs(o.v) > 60) o.hv = { v: o.v, where: sp.rail };
      out[id] = o;
      return o;
    }
    Object.keys(sup).forEach(solve);
    if (opts.railsOnly) return { rails: out };
    // hum: the ripple on each stage's feed, carried to the output (E3)
    var feeds = n.stages.map(function (st) {
      var f = st.feed ? out[st.feed] : null, b = st.bias && st.bias.feed ? out[st.bias.feed] : null;
      return { v_rms: f && f.ripple_rms != null ? f.ripple_rms : 0, missing: !!(st.feed && (!f || f.ripple_rms == null)),
               bias_v_rms: b && b.ripple_rms != null ? b.ripple_rms : 0 };
    });
    var rhz = 0; Object.keys(out).forEach(function (k) { if (out[k].ripple_hz) rhz = out[k].ripple_hz; });
    var hum = Supply.hum(chain, feeds, rhz || 100, Bench);
    hum.missing = feeds.some(function (f) { return f.missing; });
    hum.hz = rhz || null;
    /* #32: where a stage's B+ has no ripple model the hum is not known, but the stages' own rejection is: what 1 mV rms of
       ripple on each such B+ (in phase, the worst case) gives at the output. It needs nothing from the supply. */
    if (hum.missing) {
      var unit = feeds.map(function (f) { return { v_rms: f.missing ? 1e-3 : 0, bias_v_rms: 0 }; });
      hum.per_mv = Supply.hum(chain, unit, rhz || 100, Bench).total_rms;
      hum.per_mv_rails = n.stages.map(function (st, i) { return feeds[i].missing ? (sup[st.feed] ? sup[st.feed].rail : st.feed) : null; })
        .filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    }
    // a ripple the bench can only bound (a regulator rated "more than" its rejection) makes the hum a bound too
    hum.bound = n.stages.some(function (st) { var b = st.bias && st.bias.feed && out[st.bias.feed], f = st.feed && out[st.feed]; return !!((b && b.ripple_bound) || (f && f.ripple_bound)); });
    /* E12: each directly heated stage's filament, from its supply's regulator to the output. The cathode circuit takes the
       filament where its current returns: through a bias resistor or diodes to ground (filament bias: the negative end,
       the resistor in the loop), else where the record says, else at FILAMENT +, as the Coleman note wires a cathode
       resistor or fixed bias (its raw supply floats, so the loop's current stays out of the cathode resistor). */
    var fils = n.stages.map(function (st, i) {
      var cs = chain.stages[i], fid = st.filament && st.filament.feed;
      if (!fid || cs.kind !== 'triode') return null;
      var o = out[fid], t = tubes[st.tube], row = { supply: fid, rail: o ? o.rail : fid, label: st.label || 'Stage ' + (i + 1), tube: t ? t.name : st.tube, tubeId: st.tube };
      // E21: heated on AC through a hum pot: the hum its own valve makes of the filament's voltage, at twice the mains
      if (sup[fid] && sup[fid].ac && t && t.filament) {
        var vac = num(sup[fid].v) ? sup[fid].v : t.filament.v, A = Supply.filamentAC(Bench, cs.tube, cs.va, cs.vg, vac, cs.small);
        row.kind = 'ac'; row.v_ac = vac; row.i2 = A ? A.i2 : 0; row.vk_ac = A && A.vk != null ? A.vk : 0;
        return row;
      }
      if (!o || !o.fil) { row.missing = true; return row; }
      var bm = st.bias && st.bias.use && REG[st.bias.use], bc = bm && bm.model && bm.model.kind === 'cathode-bias' ? bm.model.cathode : null;
      var inLoop = bc === 'filament-bias' || bc === 'diodes', ret = st.filament.return || (inLoop ? 'minus' : 'plus');
      var vf = o.params.filament_v, c = Supply.filamentCentroid(Bench, cs.tube, cs.va, cs.vg, vf), R = o.fil.reg;
      row.use = o.use; row.kind = o.fil.kind; row.source = R.source; row.rip = R.ripple; row.noise = R.noise; row.noise_range = R.noise_range || null;
      row.r_fil = vf / o.params.a; row.r_ret = bc === 'filament-bias' ? paramsFor(bm, st.bias.params).r_ohm : 0; row.bias_kind = bc;
      row.ret = ret; row.ret_assumed = !st.filament.return && !inLoop; row.c = c; row.share = Supply.filamentShare(c, ret);
      // E27: a hum pot across a filament on plain DC takes the ripple's own frequency out; what is left is counted as an AC filament's is
      if (o.fil.pot && !inLoop) { var Pt = Supply.filamentPot(Bench, cs.tube, cs.va, cs.vg, vf, R.ripple, cs.small); row.pot = true; row.ret = 'pot'; row.ret_assumed = false; row.vk_ac = Pt && Pt.vk != null ? Pt.vk : 0; }
      row.raw_pp = o.fil.raw.pp; row.limit_pp = R.limit_pp || null; row.within = R.within;
      return row;
    });
    var FH = Supply.filamentHum(chain, fils, Bench);
    hum.bplus_rms = hum.total_rms; hum.filament = FH; hum.filament_rms = FH.ripple_rms; hum.noise_rms = FH.noise_rms;
    hum.total_rms = hum.bplus_rms + FH.ripple_rms;
    if (!hum.hz && FH.rows.some(function (r) { return r.kind === 'ac'; })) hum.hz = 2 * hz0;
    var vref = Math.sqrt(1e-3 * chain.load.ohms);
    hum.db_mw = hum.total_rms > 0 ? 20 * Math.log10(hum.total_rms / vref) : null;
    // heat (E7): each supply's own, and the valves' plates and filaments, per box
    var items = Object.keys(out).map(function (k) { var o = out[k]; return { key: k, what: o.rail, box: o.box || 'amplifier', heat_w: o.heat_w, by: o.heat_by || null, v: o.hv ? o.hv.v : null, v_where: o.hv ? o.hv.where : null }; });
    // each bulb's filament is counted once, at the first stage it serves (a twin's halves may serve two); the plates
    // include the valve on top of a stage (E24)
    var bulbs = {}; Bench.bottles(n.stages, tubes).forEach(function (b) { var t = tubes[b.tube]; bulbs[b.stages[0]] = t && t.filament ? b.n * t.filament.v * t.filament.a : 0; });
    n.stages.forEach(function (st, i) {
      var cs = chain.stages[i]; if (cs.kind !== 'triode') return;
      var t = tubes[st.tube], fil = bulbs[i];
      items.push({ key: 'stage' + i, what: (t ? t.name : st.tube) + (fil == null ? ' plate' : ' plate and filament'), box: 'amplifier', heat_w: ch * ((cs.va + (cs.pair ? cs.pair.top.va : 0)) * cs.ia + (fil || 0)) });
      // the bias part's own heat: a cathode resistor carries the stage's current, and a resistor in the filament
      // return the filament's current too (I²R from its value); bias diodes drop the bias voltage at the stage's
      // current. Fixed bias makes none.
      var bm = st.bias && st.bias.use && REG[st.bias.use], bc = bm && bm.model && bm.model.kind === 'cathode-bias' ? bm.model.cathode : null, x = res.stages[i];
      if (bc && bc !== 'fixed' && x && num(x.vg)) {
        var bp = paramsFor(bm, st.bias.params), ib = cs.ia + (bc === 'filament-bias' ? (bp.filament_a || 0) : 0);
        items.push({ key: 'bias' + i, what: (st.label || 'Stage ' + (i + 1)) + ' bias', box: 'amplifier', heat_w: ch * (num(bp.r_ohm) ? (bp.r_ohm + (bp.r_open_ohm > 0 ? bp.r_open_ohm : 0)) * ib * ib : Math.abs(x.vg) * ib) });
      }
    });
    var roll = Supply.rollup(items);
    return { supplies: out, order: Object.keys(sup), hum: hum, heat: roll, highest: roll.highest, current_mA: res.current * 1000, chain: chain };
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
        var Zk = cpar(cx(p.r_ohm), cx(0, -1 / (TAU * F_TEST * (capsOf(p).down + capsOf(p).up) * 1e-6))), ph = Math.atan2(Zk[1], Zk[0]);
        out.nodes.push({ id: 'vk', label: 'cathode', dc: p.r_ohm * ia, a: sin(ic * cabs(Zk), ph), unit: 'V', tone: 'dc' });
      } else if (c === 'unbypassed') out.nodes.push({ id: 'vk', label: 'cathode', dc: p.r_ohm * ia, a: sin(ic * p.r_ohm), unit: 'V', tone: 'dc' });
      else if (c === 'filament-bias') out.nodes.push({ id: 'vk', label: 'filament return', dc: p.r_ohm * ((p.filament_a || 0) + ia), a: sin(ic * p.r_ohm), unit: 'V', tone: 'dc' });
      else if (c === 'diodes') out.nodes.push({ id: 'vk', label: 'cathode', dc: biasOf(m, p, ia), a: sin(p.r_ohm > 0 ? ic * p.r_ohm : 0), unit: 'V', tone: 'dc' });
      else if (c === 'fixed') { out.put = 'a drive of ±' + fmtNum(Number((0.5 * Math.abs(p.v)).toPrecision(2))) + ' V'; out.nodes = [{ id: 'vg', label: 'grid', dc: -Math.abs(p.v), a: sin(0.5 * Math.abs(p.v)), unit: 'V', tone: 'brass' }, { id: 'vn', label: 'bias supply', dc: -Math.abs(p.v), a: sin(0), unit: 'V', tone: 'dc' }]; }
      return out;
    }
    if (mk === 'plate-load' && m.model.load === 'cathode') {
      var F3 = followerOf(u) || { gain: 0.95 };
      out.put = 'a signal of ±5 V on the grid at 1 kHz' + (u && u.tube ? ', a ' + shortName(u.tube.name) : '');
      out.nodes.push({ id: 'g', label: 'grid', dc: u && u.vin ? u.vin : 0, a: sin(5), unit: 'V', tone: 'brass' });
      out.nodes.push({ id: 'p', label: 'cathode', dc: u && u.vk ? u.vk : 0, a: sin(5 * F3.gain), unit: 'V', tone: 'brass' });
      return out;
    }
    if (mk === 'plate-load' && m.model.load === 'srpp') {
      var ga = u && u.gain ? u.gain : 30;
      out.put = 'a grid drive of ±' + fmtNum(Number(vgAc.toPrecision(2))) + ' V at 1 kHz' + (u && u.tube ? ' on two ' + shortName(u.tube.name) + ' units' : '');
      out.nodes.push({ id: 'g', label: 'grid', dc: u && u.vin ? u.vin : 0, a: sin(vgAc), unit: 'V', tone: 'brass' });
      out.nodes.push({ id: 'p', label: 'output', dc: u && u.pair ? (u.vk || 0) + u.pair.vo : 0, a: sin(-vgAc * ga), unit: 'V', tone: 'brass' });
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
    if (mk === 'output-tap') {
      out.put = 'a swing of ±100 V on the output valve\'s plate at 1 kHz';
      out.nodes.push({ id: 'tp', label: 'tap', dc: u && u.fromV ? u.fromV : 330, a: sin(100 * p.frac), unit: 'V', tone: 'brass' });
      out.nodes.push({ id: 'op', label: 'output plate', dc: u && u.fromV ? u.fromV : 330, a: sin(100), unit: 'V', tone: 'brass' });
      return out;
    }
    if (mk === 'direct') {
      var ad = u && u.va ? 0.2 * u.va : 20, dcd = u && u.next ? u.next.vin : u && u.va ? u.va : 100;
      out.put = 'a plate swing of ±' + fmtNum(Number(ad.toPrecision(2))) + ' V at 1 kHz';
      out.nodes.push({ id: 'pl', label: 'plate and next grid', dc: dcd, a: sin(ad), unit: 'V', tone: 'brass' });
      if (u && u.next) out.nodes.push({ id: 'vk', label: 'next cathode', dc: u.next.vk, a: sin(0), unit: 'V', tone: 'dc' });
      return out;
    }
    if (mk === 'parafeed') {
      var P6 = u && u.para ? u.para(p) : null, amp6 = u && u.va ? 0.2 * u.va : 20, vk6 = u && u.vk || 0;
      out.put = 'a plate swing of ±' + fmtNum(Number(amp6.toPrecision(2))) + ' V at 1 kHz';
      out.nodes.push({ id: 'pl', label: 'plate side', dc: u && u.va ? u.va + vk6 : 150, a: sin(amp6), unit: 'V', tone: 'brass' });
      out.nodes.push({ id: 'pr', label: 'primary', dc: p.to === 'cathode' ? vk6 : 0, a: sin(amp6), unit: 'V', tone: 'brass' });
      out.nodes.push({ id: 'se', label: 'output', dc: 0, a: sin(amp6 * (P6 ? P6.s.step : 1 / p.ratio)), unit: 'V', tone: 'brass' });
      return out;
    }
    if (mk === 'screen-feed') {
      var Q7 = screenAt(m, p, u), g7 = u && u.vg ? 0.25 * Math.abs(u.vg) : 0.5, z7 = Q7 && Q7.shelf ? p.r_ohm / Math.hypot(1, TAU * F_TEST * Q7.shelf.tau) : 0;
      out.put = '±' + fmtNum(Number(g7.toPrecision(2))) + ' V on the control grid at 1 kHz';
      out.nodes.push({ id: 'g2', label: 'screen', dc: Q7 ? Q7.v + (u.vk || 0) : 100, a: sin(Q7 ? Q7.gm2 * g7 * z7 : 0, Math.PI / 2), unit: 'V', tone: 'dc' });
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
      if (isStep(m)) { var g34 = Bench.stepGain(stepChain(m, p, STEP_FROM)); out.nodes.push({ id: 'w', label: m.model.input === 'transformer-volume' ? 'volume control' : 'grid', dc: 0, a: sin(g34), unit: 'V', tone: 'brass' }); return out; }
      out.nodes.push({ id: 'w', label: m.model.input === 'volume' ? 'wiper at −6 dB' : 'grid', dc: 0, a: sin(m.model.input === 'volume' ? 0.5 : 1), unit: 'V', tone: 'brass' });
      return out;
    }
    if (mk === 'rectifier-ladder') {
      var S = simOf(m, p), pol = polOf(m), per = S.rect.wave.length;
      var pick = function (a) { var o = [], mean = 0; for (var k = 0; k < N; k++) o.push(a[Math.floor(k * per / N)]); o.forEach(function (v) { mean += v / N; }); return { dc: mean, a: o.map(function (v) { return v - mean; }) }; };
      out.put = 'one mains cycle at ' + fmtNum(S.hz) + ' Hz, at ' + loadWords(m, p, S);
      var ir = pick(S.rect.wave);
      out.nodes.push({ id: 'id', label: 'rectifier', dc: ir.dc, a: ir.a, unit: 'A', tone: 'dc', dcWord: 'mean' });
      S.nodes.forEach(function (x, k) { var w = pick(x.wave); out.nodes.push({ id: 'c' + (k + 1), label: 'C' + (k + 1), dc: pol * w.dc, a: w.a.map(function (v) { return pol * v; }), unit: 'V', tone: 'dc' }); });
      return out;
    }
    if (mk === 'dc-heater') {
      var H = heaterOf(m, p), per2 = H.sim.rect.wave.length;
      var pick2 = function (a) { var o = [], mean = 0; for (var k = 0; k < N; k++) o.push(a[Math.floor(k * per2 / N)]); o.forEach(function (v) { mean += v / N; }); return { dc: mean, a: o.map(function (v) { return v - mean; }) }; };
      out.put = 'one mains cycle at ' + fmtNum(Number(p.hz) || 50) + ' Hz, at ' + fmtNum(p.a) + ' A';
      var i2 = pick2(H.sim.rect.wave), c2 = pick2(H.sim.nodes[0].wave);
      out.nodes.push({ id: 'id', label: 'bridge', dc: i2.dc, a: i2.a, unit: 'A', tone: 'dc', dcWord: 'mean' });
      out.nodes.push({ id: 'c', label: 'capacitor', dc: c2.dc, a: c2.a, unit: 'V', tone: 'dc' });
      out.nodes.push({ id: 'o', label: 'heater', dc: p.v_out, a: c2.a.map(function () { return 0; }), unit: 'V', tone: 'dc' });
      return out;
    }
    if (mk === 'filament-crc') {
      var Fw = filamentOf(m, p), node7 = function (k) { var a = Fw.raw.sim.nodes[k].wave, n7 = a.length, me = 0, o7 = [], z; for (z = 0; z < n7; z++) me += a[z] / n7; for (z = 0; z < N; z++) o7.push(a[Math.floor(z * n7 / N)] - me); return { dc: me, a: o7 }; }, a1 = node7(0), a2 = node7(1);
      out.put = 'one mains cycle at ' + fmtNum(Number(p.hz) || 50) + ' Hz, at ' + fmtNum(p.a) + ' A';
      out.nodes.push({ id: 'c1', label: 'first capacitor', dc: a1.dc, a: a1.a, unit: 'V', tone: 'dc' });
      out.nodes.push({ id: 'fil', label: 'filament', dc: a2.dc, a: a2.a, unit: 'V', tone: 'dc' });
      return out;
    }
    if (mk === 'lm317-ccs' || mk === 'cv-regulator') {
      // E12: the raw supply's own ripple, and the share of it the regulator lets onto the filament
      var F = filamentOf(m, p, u && u.power), wv = F.raw.sim.nodes[1].wave, per3 = wv.length, mean3 = 0, o3 = [];
      for (var k3 = 0; k3 < N; k3++) o3.push(wv[Math.floor(k3 * per3 / N)]);
      o3.forEach(function (v) { mean3 += v / N; });
      var ac3 = o3.map(function (v) { return v - mean3; });
      // across the filament: a current source's ripple current through it, or a voltage regulator's ripple voltage
      var kf = F.raw.rip_rms > 0 ? (F.reg.source === 'current' ? F.reg.ripple * F.r_fil : F.reg.ripple * F.r_fil / (F.r_fil + (p.bias_v ? p.bias_v / p.a : 0))) / F.raw.rip_rms : 0;
      out.put = 'one mains cycle at ' + fmtNum(Number(p.hz) || 50) + ' Hz, at ' + fmtNum(p.a) + ' A';
      out.nodes.push({ id: 'raw', label: 'raw DC (C2)', dc: mean3, a: ac3, unit: 'V', tone: 'dc' });
      out.nodes.push({ id: 'fil', label: 'filament', dc: p.filament_v, a: ac3.map(function (v) { return v * kf; }), unit: 'V', tone: 'dc' });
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

  // an author's measured hum is set against the whole supply tree's (Designs.checkClaims)
  Designs.setHum(function (d, tubes) { try { return supplyTree(d, { tubes: tubes }).hum; } catch (e) { return null; } });

  return {
    KINDS: KINDS, KIND_ORDER: KIND_ORDER, PORT_KINDS: PORT_KINDS, SLOTS: SLOTS, FORMULAS: FORMULAS,
    defaults: defaults, paramsFor: paramsFor, modelNumbers: modelNumbers, assumed: assumed, sourced: sourced, bom: bom, fmtNum: fmtNum,
    validate: validate, validateDesign: validateDesign, uses: uses, exampleContext: exampleContext, valveAt: valveAt,
    stats: stats, behaviour: behaviour, safety: safety, waves: waves, runChecks: runChecks, verdictOf: verdictOf,
    biasOf: biasOf, filamentV: filamentV, loadZ: loadZ, ports: ports, setParts: setParts, rectOf: rectOf, simOf: simOf, ladderOf: ladderOf, supplyTree: supplyTree, polOf: polOf,
    heaterOf: heaterOf, vScale: vScale, filamentOf: filamentOf, MODEL_KINDS: MODEL_KINDS
  };
});
