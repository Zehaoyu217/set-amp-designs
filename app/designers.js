/* SET amp designs: the designers we follow (data/designers). A record says who they are, where their work is published
   and how we may read it, what of theirs waits and why, stages taken from their posts, and what they report about
   valves and parts. Designers.gather finds their designs, boards, parts and reports in the other records by name.
   Designers.stageRecord turns a stage from a post into a one-stage record, and Designers.check solves it from its parts
   (E13) to set the builder's own figures beside the bench's. Works in the browser and in node. Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Designers = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // a stage agrees when the bench, from the same parts, runs it within this share of the posted current and of the
  // posted plate voltage: behind a high plate resistor a small step of current is a large one at the plate, so the
  // current alone can hide it (its cathode volts follow from the current)
  var TOL = 0.1;

  function named(dz, name) { return !!name && (dz.match || []).indexOf(name) >= 0; }
  function designsOf(dz, designs) {
    return (designs || []).filter(function (d) { return d.designer && (named(dz, d.designer.name) || named(dz, d.designer.org)); });
  }
  /* everything of theirs the other records hold: designs credited to them, boards (modules) they designed, parts they
     make or that carry their board, and every report in their name, with the record it sits on */
  function gather(dz, D) {
    var designs = designsOf(dz, D.designs);
    var modules = (D.modules || []).filter(function (m) { return m.origin && named(dz, m.origin.designer); });
    var mods = modules.map(function (m) { return m.id; });
    var parts = (D.parts || []).filter(function (p) { return named(dz, p.maker) || (p.module && mods.indexOf(p.module) >= 0); });
    var reports = [];
    designs.forEach(function (d) {
      (d.reports || []).forEach(function (r) { if (!r.by || named(dz, r.by)) reports.push({ r: r, on: { kind: 'design', id: d.id, name: d.name } }); });
    });
    (D.parts || []).forEach(function (p) {
      (p.reports || []).forEach(function (r) { if (named(dz, r.by)) reports.push({ r: r, on: { kind: 'part', id: p.id, name: p.name } }); });
    });
    (D.modules || []).forEach(function (m) {
      (m.reports || []).forEach(function (r) { if (named(dz, r.by)) reports.push({ r: r, on: { kind: 'module', id: m.id, name: m.name } }); });
    });
    (dz.reports || []).forEach(function (r) { reports.push({ r: r, on: null }); });
    return { designs: designs, modules: modules, parts: parts, reports: reports };
  }
  // the designer a design is credited to, if we follow them
  function of(design, list) {
    var g = design && design.designer; if (!g) return null;
    for (var i = 0; i < (list || []).length; i++) if (named(list[i], g.name) || named(list[i], g.org)) return list[i];
    return null;
  }
  // what designers report about one valve
  function aboutTube(id, list) {
    var out = [];
    (list || []).forEach(function (dz) { (dz.reports || []).forEach(function (r) { if ((r.tubes || []).indexOf(id) >= 0) out.push({ r: r, dz: dz }); }); });
    return out;
  }

  /* A stage from a post as a line stage the bench and the Workshop can run: the drawn rail through the plate resistor,
     cathode bias with its bypass, the grid leak at the input, and the coupling capacitor into the next grid's resistor.
     Beyond that resistor the drawing ends: the load is a grid that draws no current, 10 MΩ unless the stage says. A
     directly heated valve may instead be biased by a resistor in its filament's return (st.filament_bias), its filament
     fed by a current regulator; the drawing then gives the filament's lower end (stated.cathode_v), and the plate is
     measured from the filament's mid-point, half the filament's voltage higher. */
  function round2(v) { return Math.round(v * 100) / 100; }
  function stageRecord(dz, st, tube) {
    var s = st.stated, fil = (tube && tube.filament) || {}, dht = tube && /directly heated/.test(tube.kind || '') && !/indirectly/.test(tube.kind || '');
    var fb = st.filament_bias, mid = fb ? round2(s.cathode_v + fb.filament_v / 2) : s.cathode_v;
    var stage = {
      label: st.name, tube: st.tube, va_v: round2(s.plate_v - mid), ia_mA: s.ia_mA,
      va_note: fb ? 'From ' + dz.name + "'s drawing: the plate at " + s.plate_v + ' V and the filament from ' + s.cathode_v + ' V to ' + round2(s.cathode_v + fb.filament_v) + ' V, its mid-point near ' + mid + ' V.'
                  : 'From ' + dz.name + "'s drawing: the plate at " + s.plate_v + ' V and the cathode at ' + s.cathode_v + ' V.',
      bias: fb ? { use: 'filament-bias', params: { r_ohm: fb.r_ohm, filament_a: fb.filament_a } } : { use: 'cathode-rc', params: { r_ohm: st.cathode_r, c_uF: st.cathode_c_uF } },
      load: { use: 'resistor-load', params: { r_ohm: st.plate_r } },
      couple: { use: 'capacitor-coupling', params: { c_uF: st.couple_uF, rg_ohm: st.next_r } },
      feed: 'ht'
    };
    stage[dht ? 'filament' : 'heater'] = { feed: 'heater' };
    return {
      format: 2, id: dz.id + '-' + st.id, name: st.name + ' (' + dz.name + ')', type: 'preamp', channels: 2,
      designer: { name: dz.name, org: null, url: null },
      summary: st.text || '',
      input: { use: 'input-grid-leak', params: { r_ohm: st.grid_r } },
      load: { ohms: st.load_ohm || 1e7, assumed: true, what: st.load_what || "the next valve's grid, beyond its grid resistor, where the drawing ends: a grid that draws no current" },
      stages: [stage],
      supplies: [
        { id: 'ht', rail: 'HT', v: st.rail_v, mA: s.ia_mA, per: 'channel', how: 'The drawn ' + st.rail_v + ' V rail; its supply is not drawn.' },
        fb ? { id: 'heater', rail: 'Filament', use: 'coleman-filament-regulator', per: 'valve',
               params: { a: fb.filament_a, filament_v: fb.filament_v, raw_v: fb.raw_v, bias_v: s.cathode_v },
               how: 'A current regulator from the drawn ' + fb.raw_v + ' V raw supply, its filament at ' + fb.filament_v + ' V and ' + fb.filament_a + ' A; the raw supply\'s filter is not drawn.' }
           : { id: 'heater', rail: dht ? 'Filament' : 'Heater', v: fil.v, mA: fil.a != null ? fil.a * 1000 : null, per: 'valve', how: "The valve's own " + fil.v + ' V at ' + fil.a + ' A; its supply is not drawn.' }
      ],
      claims: [], reports: [], notes: []
    };
  }
  /* the stage solved from its parts (E13), beside the builder's figures: plate and cathode to ground (a filament-biased
     stage: the filament's lower end, where E13's cathode is its mid-point), and the current */
  function check(dz, st, env, W) {
    var rec = stageRecord(dz, st, env.tubes[st.tube]), sp, r;
    try { sp = W.solvePoints(rec, env); } catch (e) { return { rec: rec, error: e.message }; }
    r = sp && sp.rows && sp.rows[0];
    if (!r || !sp.converged) return { rec: rec, error: 'the bench does not settle on an operating point' };
    var fb = st.filament_bias, bench = { plate_v: r.va + r.vk, ia_mA: r.ia * 1000, cathode_v: fb ? r.vk - fb.filament_v / 2 : r.vk };
    var off = (bench.ia_mA - st.stated.ia_mA) / st.stated.ia_mA, offV = (bench.plate_v - st.stated.plate_v) / st.stated.plate_v;
    return { rec: rec, bench: bench, stated: st.stated, off: off, offV: offV, agrees: Math.abs(off) <= TOL && Math.abs(offV) <= TOL, how: r.how };
  }

  return { TOL: TOL, named: named, designsOf: designsOf, gather: gather, of: of, aboutTube: aboutTube, stageRecord: stageRecord, check: check };
});
