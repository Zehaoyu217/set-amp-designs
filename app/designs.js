/* SET amp designs: design records -> bench chains, and the author's numbers set against the bench.
   Plain JavaScript. In the browser it is window.Designs (load bench.js first); in Node, require('./designs.js').
   Format 2 records (designs composed of modules) need the module registry first: Designs.setModules(byId).
   Code licence: MIT (see LICENSE).

   Records keep units in their field names (va_v, ia_mA, rp_ohm, lp_h, c_uF ...). The engine works in SI. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./bench.js'));
  else root.Designs = factory(root.Bench);
})(typeof self !== 'undefined' ? self : this, function (Bench) {
  'use strict';

  var TYPES = { headphone: 'Headphone amplifier', preamp: 'Line preamplifier', power: 'Power amplifier' };

  // ------------------------------------------------------------------ format 2: designs composed of modules
  /* A format 2 record names a module in each slot ({ use, params, part }) where format 1 wrote the values out.
     normalize() gives the record back with the format 1 fields filled in from the modules, so the engine and the
     drawings read one shape. A value an author does not give is recorded as "not given" and stays out. */
  var REG = {};
  function setModules(map) { REG = map || {}; }
  function registry() { return REG; }
  function moduleOf(id, where) {
    var m = REG[id];
    if (!m) throw new Error((where ? where + ': ' : '') + 'unknown module "' + id + '"');
    return m;
  }
  var NOT_GIVEN = 'not given';
  function given(params) {
    var o = {};
    for (var k in (params || {})) if (params[k] !== NOT_GIVEN && params[k] != null) o[k] = params[k];
    return o;
  }
  function assign(o) { for (var i = 1; i < arguments.length; i++) { var a = arguments[i]; for (var k in a) if (a[k] !== undefined) o[k] = a[k]; } return o; }
  // the model's own numbers (a board's assumed dynamic resistance, say), unless the design gives its own
  function modelNumbers(m) {
    var o = {};
    for (var k in m.model) if (typeof m.model[k] === 'number') o[k] = m.model[k];
    return o;
  }
  var SLOT_KEEP = ['part', 'connection', 'note', 'notes', 'copper_note', 'lp_note', 'assumed_note'];
  function keep(slot) { var o = { use: slot.use, params: slot.params }; SLOT_KEEP.forEach(function (k) { if (slot[k] != null) o[k] = slot[k]; }); return o; }

  function normCouple(c, at) {
    var cm = moduleOf(c.use, at + '.couple'), cp = given(c.params);
    if (['coupling-cap', 'direct', 'parafeed'].indexOf(cm.model.kind) < 0) throw new Error(at + '.couple: ' + c.use + ' does not couple a plate to the next grid');
    return assign({}, keep(c), cm.model.kind === 'direct' ? { direct: true } : cm.model.kind === 'parafeed' ? assign({ para: true }, cp) : { c_uF: cp.c_uF, rg_ohm: cp.rg_ohm, return_v: cp.return_v > 0 ? cp.return_v : undefined });
  }
  function normStage(s, i, d) {
    var at = (d.id || 'design') + ' stages[' + i + ']';
    var o = assign({}, s);
    if (s.use && !s.tube) {                                   // a stage that is a module: a follower between valves, or after the last (E28)
      var fm = moduleOf(s.use, at), fp = given(s.params);
      if (fm.model.kind !== 'follower') throw new Error(at + ': ' + s.use + ' is not a follower');
      return assign(o, { kind: 'follower', gain: fm.model.gain, rout_ohm: (fm.model.rout_ohm || 0) + (fp.series_ohm || 0), ia_mA: fp.ia_mA }, s.couple ? { couple: normCouple(s.couple, at) } : {});
    }
    if (s.bias) {
      var bm = moduleOf(s.bias.use, at + '.bias'), bp = given(s.bias.params);
      o.cathode = assign({ kind: bm.model.cathode }, { r_ohm: bp.r_ohm, r_open_ohm: bp.r_open_ohm, c_uF: bp.c_uF, c_to: bp.c_to, c_up_uF: bp.c_up_uF > 0 ? bp.c_up_uF : undefined, note: s.bias.note });
      // E22: a part of a bypassed cathode resistor left outside the capacitor
      if (bm.model.cathode === 'bypassed' && bp.r_open_ohm > 0 && o.rk_ac_ohm == null) o.rk_ac_ohm = bp.r_open_ohm;
      // a bias resistor the signal current also flows in (filament bias) is unbypassed: the stage sees it
      if (bm.model.rk_ac === 'r_ohm' && o.rk_ac_ohm == null && bp.r_ohm != null) o.rk_ac_ohm = bp.r_ohm;
    }
    if (s.load) {
      var lm = moduleOf(s.load.use, at + '.load'), lp = given(s.load.params);
      if (lm.model.kind !== 'plate-load') throw new Error(at + '.load: ' + s.load.use + ' does not load a plate');
      o.load = assign({ kind: lm.model.load }, keep(s.load), modelNumbers(lm), lp);
      for (var k in o.load) if (o.load[k] === NOT_GIVEN) delete o.load[k];
    }
    if (s.screen && s.screen.use) {   // E30: a pentode's screen from its own parts
      var sm = moduleOf(s.screen.use, at + '.screen'), sq = given(s.screen.params), ref = sm.model.screen === 'ref';
      if (sm.model.kind !== 'screen-feed') throw new Error(at + '.screen: ' + s.screen.use + ' does not feed a screen');
      o.screen = assign({}, keep(s.screen), { feed: screenFeed(d, s), kind: sm.model.screen, r: sq.r_ohm, c_uF: sq.c_uF, to: !ref && sq.c_to === 'cathode' ? 'cathode' : 'ground', ref: ref ? sq.v_ref : undefined, made_of: ref ? sq.made_of || 'tube' : undefined });
    }
    if (s.couple) o.couple = normCouple(s.couple, at);
    if (s.filament && s.filament.feed) {
      var fs = supplyOf(d, s.filament.feed);
      o.filament = assign({ feed: s.filament.feed, use: fs && fs.use }, { a: fs && fs.params && fs.params.a != null ? fs.params.a : fs && fs.mA != null ? fs.mA / 1000 : undefined,
                                                                         how: fs && fs.how, note: s.filament.note, 'return': s.filament.return });
    }
    return o;
  }
  /* E30: the rail a screen's parts hang from: the one the record names, else the stage's own feed, or with from "before" the
     supply that feed is dropped from (a reference takes more current than a plate's dropper could pass). */
  function screenFeed(d, s) {
    var q = s.screen || {}, x = s.feed ? supplyOf(d, s.feed) : null;
    return q.feed || (q.params && q.params.from === 'before' && x && x.from && supplyOf(d, x.from) ? x.from : s.feed);
  }
  function supplyOf(d, id) { return (d.supplies || []).filter(function (x) { return x.id === id; })[0] || null; }

  function normalize(d) {
    if (!d || d.format !== 2 || d.normalized) return d;
    var o = assign({}, d);
    o.stages = d.stages.map(function (s, i) { return normStage(s, i, d); });
    if (d.input && d.input.use) {
      var im = moduleOf(d.input.use, (d.id || 'design') + '.input');
      o.input = assign({}, d.input, { kind: im.model.input });
    }
    o.normalized = true;
    return o;
  }
  /* The output impedance of a design whose last stage hands over from a module's own terminal (a gyrator board's
     source, a follower) is that module's figure. When its record marks the figure assumed, this gives the record's note,
     for the pages that show it; null when it is stated, or worked out from the valve and its transformer. */
  function outAssumed(d) {
    var n = normalize(d), s = n && n.stages && n.stages[n.stages.length - 1], use;
    if (!s) return null;
    use = s.kind === 'follower' ? s.use : s.load && s.load.kind === 'mu-follower' ? s.load.use : null;
    var m = use ? moduleOf(use, (d.id || 'design') + ' output') : null, b = m && m.basis && m.basis['model.rout_ohm'];
    return b && b.status === 'assumed' ? b.note || 'The board gives no output impedance; the bench assumes one.' : null;
  }
  // every module a design uses, with where: [{ use, where, slot, stage, supply }]
  function modulesUsed(d) {
    var out = [], n = normalize(d);
    if (n.input && n.input.use) out.push({ use: n.input.use, where: 'input', slot: n.input });
    (d.stages || []).forEach(function (s, i) {
      var label = s.label || 'Stage ' + (i + 1);
      if (s.use && !s.tube) out.push({ use: s.use, where: label, stage: i, slot: s });
      ['bias', 'load', 'screen', 'couple'].forEach(function (k) { if (s[k] && s[k].use) out.push({ use: s[k].use, where: label + ', ' + ({ bias: 'bias', load: 'plate load', screen: 'screen', couple: 'coupling' })[k], stage: i, slot: s[k], key: k }); });
    });
    (d.supplies || []).forEach(function (x) { if (x.use) out.push({ use: x.use, where: x.rail, supply: x.id, slot: x }); });
    return out;
  }

  function pickTap(L, tapId) {
    var taps = L.taps || [];
    var want = tapId != null ? tapId : L.tap;
    for (var i = 0; i < taps.length; i++) if (taps[i].id === want) return taps[i];
    return taps[0];
  }

  /* E19: the share of the next stage's primary, from the supply to the tap, that feeds stage i's plate load; 0 when it is
     fed from a supply like any other. */
  function tapOf(design, i) {
    var s = design.stages[i], nx = design.stages[i + 1], x = s && s.feed ? supplyOf(design, s.feed) : null, m = x && x.use && REG[x.use];
    if (!m || !m.model || m.model.kind !== 'output-tap' || !nx || !nx.load) return 0;
    var Lm = nx.load.use && REG[nx.load.use]; if (!Lm || Lm.model.load !== 'transformer' || !Lm.model.tap) return 0;
    var f = given(x.params).frac;
    if (f == null) (m.params || []).forEach(function (p) { if (p.id === 'frac') f = p.default; });
    return f > 0 && f < 1 ? f : 0;
  }

  // record load -> engine load
  function engineLoad(L, tapId) {
    var out = { kind: L.kind };
    if (L.kind === 'transformer') {
      var tap = L.taps ? pickTap(L, tapId) : null;
      out.ratio = tap ? tap.ratio : L.ratio;
      out.rp = L.rp_ohm || 0;
      out.rs = tap && tap.rs_ohm != null ? tap.rs_ohm : (L.rs_ohm || 0);
      out.lp = L.lp_h || null;
      out.damping = L.damping_ohm || null;
      out.invert = !!L.invert;
      if (L.ll_mH > 0 && L.cs_pF > 0) { out.ll = L.ll_mH / 1000; out.cs_pF = L.cs_pF; out.loss = L.loss_ohm > 0 ? L.loss_ohm : 0; }   // E35
    } else if (L.kind === 'resistor') out.r = L.r_ohm;
    else if (L.kind === 'ccs') { out.r_dyn = L.r_dyn_ohm; out.c_pF = L.c_pF || null; }
    else if (L.kind === 'mu-follower') { out.r_dyn = L.r_dyn_ohm; out.rout = L.rout_ohm; }
    else if (L.kind === 'choke') { out.l = L.l_h; out.dcr = L.dcr_ohm || 0; }
    else if (L.kind === 'srpp') { out.r2 = L.r_ohm; out.out = L.out === 'plate' ? 'plate' : 'cathode'; }   // E24: the valve on top is the stage's own type
    return out;
  }

  // the interelectrode capacitances the high-frequency corner needs (E4), as the sheet names them
  function capOf(c) {
    if (!c) return null;
    var cgp = c.grid_plate;
    var cgk = c.grid_cathode != null ? c.grid_cathode : c.grid_filament != null ? c.grid_filament : c.input;
    var cpk = c.plate_cathode != null ? c.plate_cathode : c.plate_filament != null ? c.plate_filament : c.output;
    return cgp != null ? { cgp: cgp, cgk: cgk || 0, cpk: cpk || 0 } : null;
  }
  // what drives the first grid: a volume control is worst at its half-voltage step, a quarter of its value from a 0 Ω
  // source; with no control the source's own output resistance is not known
  // E34: or a step-up transformer, driven by the source at full, with the volume control or a resistor across its secondary
  function inputSource(inp) {
    var m = inp && inp.use && REG[inp.use], how = m && m.model && m.model.kind === 'input' ? m.model.input : null;
    if (how === 'transformer' || how === 'transformer-volume') {
      var p = {}; (m.params || []).forEach(function (q) { p[q.id] = q.default; }); p = assign(p, given(inp.params)); var pot = how === 'transformer-volume';
      return { step: { n: p.ratio, rp: p.rp_ohm || 0, rs: p.rs_ohm || 0, lp: p.lp_h || 0, ll: (p.ll_mH || 0) / 1000, cs_pF: p.cs_pF || 0, rz: p.rz_ohm || 0, cz_pF: p.cz_pF || 0, rg: p.r_ohm > 0 ? p.r_ohm : 0, pot: pot && p.r_ohm > 0, v50: p.v50_v || 0 }, what: 'the input transformer' };
    }
    var r = inp && inp.use === 'input-volume' && inp.params && inp.params.r_ohm;
    return r ? { r: r / 4, what: 'the volume control at its half-voltage step' } : null;
  }

  /* design: record; tubes: { id: tube record with .model (fitted Koren parameters) }
     opts: { tap, loadOhms, stages: [{ va_v, ia_mA }] overrides per stage index } */
  function toChain(design, tubes, opts) {
    opts = opts || {};
    design = normalize(design);
    var over = opts.stages || [];
    // E19: a driver fed from the tap on the next stage's transformer. Its own transformer's secondary is wired so that
    // the loop this makes is negative feedback; the other way round the two stages would latch.
    var tapped = function (i) { return tapOf(design, i); };
    var stages = design.stages.map(function (st, i) {
      var o = over[i] || {};
      if (st.kind === 'follower') {
        return { kind: 'follower', label: st.label, gain: st.gain != null ? st.gain : 0.98, rout: st.rout_ohm || 0,
                 rIn: st.rin_ohm, ia: (st.ia_mA || 0) / 1e3, couple: couple(st.couple) };
      }
      var t = tubes[o.tube || st.tube];
      if (!t || !t.model) throw new Error((design.id || 'design') + ': no fitted model for tube ' + (o.tube || st.tube));
      // E17: n units in parallel run as one valve with n times the current, the ratings and the capacitances
      var units = st.parallel > 1 ? Math.round(st.parallel) : 1;
      t = Bench.parallelTube(t, units);
      // a pentode's screen, held by its bypass capacitor at the stage's vg2_v, else at the sheet's (E8)
      var pent = t.model.law === 'pentode', vg2 = pent ? (o.vg2_v != null ? o.vg2_v : st.vg2_v != null ? st.vg2_v : t.model.vg2) : null;
      return {
        kind: 'triode', label: st.label, tubeId: t.id, name: String(t.name || t.id).replace(/\s*\(.*$/, ''), units: units, tube: pent ? assign({}, t.model, { vg2: vg2 }) : t.model, limits: t.limits,
        screen: pent ? assign({ v: vg2 }, st.screen || {}) : null,
        va: o.va_v != null ? o.va_v : st.va_v, ia: (o.ia_mA != null ? o.ia_mA : st.ia_mA) / 1e3,
        rk_ac: st.rk_ac_ohm || 0, rk_auto: !!(st.cathode && st.cathode.kind === 'unbypassed' && st.rk_ac_ohm == null),
        cathode: cathode(st.cathode), couple: couple(st.couple, opts.tap),
        rIn: st.rin_ohm, gridLimit: st.grid_limit_v, load: tapped(i) ? assign(engineLoad(st.load, opts.tap), { invert: true }) : engineLoad(st.load, opts.tap), cap: capOf(t.capacitance_pF),
        rgs: st.grid_stopper_ohm || 0, tap: tapped(i)
      };
    });
    // the source's own output resistance, where it is known (the Workshop's sources): what grid current loads (E16)
    var src = inputSource(design.input);
    if (opts.sourceOhms > 0) src = Object.assign(src || {}, { rsrc: opts.sourceOhms });
    return { stages: stages, load: { ohms: opts.loadOhms || design.load.ohms }, source: src };
  }

  // c_uF: everything that bypasses the cathode. up_uF: what of it returns to the feed and not to ground, all of it
  // (ultrapath, E20) or a second capacitor beside the one to ground (E26)
  function cathode(c) {
    if (!c) return null;
    var feed = c.c_to === 'feed', two = c.c_up_uF > 0 && c.c_uF > 0 ? c.c_up_uF : 0, all = c.c_uF != null ? c.c_uF + two : c.c_uF;
    return { kind: c.kind, r: c.r_ohm, c_uF: all, toFeed: feed, up_uF: feed ? all : two || null };
  }
  // E18: a direct coupling is the plate itself on the next grid: no capacitor, no grid leak
  // E22: lift, the voltage above ground its grid leak returns to
  // E25: parafeed, a capacitor into a transformer that carries no DC
  function para(c, tapId) {
    var tap = c.taps ? pickTap(c, tapId) : null;
    return { para: true, c_uF: c.c_uF, ratio: tap ? tap.ratio : c.ratio, rp: c.rp_ohm || 0, rs: tap && tap.rs_ohm != null ? tap.rs_ohm : c.rs_ohm || 0, lp: c.lp_h || null, rsh: c.shunt_ohm > 0 ? c.shunt_ohm : null, to: c.to === 'cathode' ? 'cathode' : 'ground' };
  }
  function couple(c, tapId) { return c ? c.para ? para(c, tapId) : c.direct ? { direct: true } : c.return_v > 0 ? { c_uF: c.c_uF, rg: c.rg_ohm, lift: c.return_v } : { c_uF: c.c_uF, rg: c.rg_ohm } : null; }
  // is this slot of a record (format 2, or one already normalized) a direct coupling?
  function isDirect(c) { var m = c && c.use && REG[c.use]; return !!(c && (c.direct || (m && m.model && m.model.kind === 'direct'))); }
  // or a parafeed one?
  function isPara(c) { var m = c && c.use && REG[c.use]; return !!(c && (c.para || (m && m.model && m.model.kind === 'parafeed'))); }

  // -------------------------------------------------------------- the author's numbers against the bench
  var TOL = {
    gain_db: { dB: 1.0 }, stage_gain_db: { dB: 1.5 }, zout_ohm: { rel: 0.15 }, power_w: { rel: 0.2 },
    thd_pct: { dB: 6 }, stage_thd_pct: { dB: 6 }, h2_pct: { dB: 6 }, lf_hz: { rel: 0.3 }, bias_v: { rel: 0.08 }, screen_v: { rel: 0.12 }, hum_mv: { dB: 6 }
  };

  function benchValue(claim, design, tubes, cache) {
    var at = claim.at || {};
    // a driver its author measured by itself: the stages up to it, into the load given or an open grid, so that nothing
    // after it draws on it
    if (claim.kind === 'stage_thd_pct') {
      var own = toChain(design, tubes);
      own = { stages: own.stages.slice(0, claim.stage + 1), load: { ohms: at.load_ohms || 1e9 }, source: own.source };
      Bench.evaluate(own);
      return 100 * Bench.distortionAt(own, at.vout_rms, 64).thd;
    }
    var key = JSON.stringify([at.tap || null, at.load_ohms || null]);
    var ev = cache[key];
    if (!ev) {
      var ch = toChain(design, tubes, { tap: at.tap, loadOhms: at.load_ohms });
      ev = cache[key] = { chain: ch, res: Bench.evaluate(ch) };
    }
    var r = ev.res, ch2 = ev.chain;
    switch (claim.kind) {
      // small signals; or, where the author gives the input for a stated output, the gain there, less what the valves have lost by then
      case 'gain_db': {
        if (at.p_w == null && at.vout_rms == null) return r.gainDb;
        var vo = at.vout_rms != null ? at.vout_rms : Math.sqrt(at.p_w * ch2.load.ohms);
        return 20 * Math.log10(vo / Bench.distortionAt(ch2, vo, 64).vinRms);
      }
      case 'stage_gain_db': return 20 * Math.log10(Math.abs(r.stages[claim.stage].gain));
      case 'zout_ohm': return r.zout;
      case 'power_w': return r.maxOut.p;
      case 'lf_hz': return r.lf;
      // the hum needs the supplies, which the modules solve (setHum): both parts, the rails' ripple and the filaments' (E3, E12, E21)
      case 'hum_mv': { var H = HUM && HUM(design, tubes); return H && !H.missing && !(H.filament && (H.filament.unknown.length || H.filament.missing.length)) ? H.total_rms * 1e3 : null; }
      case 'bias_v': return r.stages[claim.stage].vg;
      // E30: a screen's voltage above ground, from its feed, its resistor and what the screen draws at the stage's point
      case 'screen_v': {
        var cs = ch2.stages[claim.stage], q = cs && cs.screen, fd = q && q.kind ? supplyOf(design, q.feed) : null;
        return fd && fd.v > 0 ? Bench.screenVolts(cs.tube, cs.vg, fd.v - cs.vk, q.r, q.ref != null ? q.ref - cs.vk : null) + cs.vk : null;
      }
      case 'thd_pct': case 'h2_pct': {
        var vout = at.vout_rms != null ? at.vout_rms : Math.sqrt(at.p_w * ch2.load.ohms);
        var d = Bench.distortionAt(ch2, vout, 64, { vinPk: r.maxIn.vinPk, voutPk: r.maxOut.vrms * Math.SQRT2 });
        return 100 * (claim.kind === 'thd_pct' ? d.thd : d.h2);
      }
      default: return null;
    }
  }

  function verdict(claim, bench) {
    if (bench == null || !isFinite(bench)) return 'not modelled';
    var tol = claim.tolerance || TOL[claim.kind] || { rel: 0.2 };
    var a = claim.value;
    if (claim.bound === 'below') {                     // the author gives an upper bound
      return bench <= a * (tol.dB ? Math.pow(10, tol.dB / 20) : 1 + tol.rel) ? 'agrees' : 'differs';
    }
    if (tol.dB != null) {
      var dd = (claim.kind === 'gain_db' || claim.kind === 'stage_gain_db') ? bench - a : 20 * Math.log10(bench / a);
      return Math.abs(dd) <= tol.dB ? 'agrees' : 'differs';
    }
    return Math.abs(bench - a) <= tol.rel * Math.abs(a) ? 'agrees' : 'differs';
  }

  // every claim with the bench's number and a verdict
  function checkClaims(design, tubes) {
    var cache = {};
    design = normalize(design);
    return (design.claims || []).map(function (c) {
      var b = null, err = null;
      try { b = benchValue(c, design, tubes, cache); } catch (e) { err = e.message; }
      return { claim: c, bench: b, verdict: err ? 'not modelled' : verdict(c, b), error: err };
    });
  }

  function fmt(v, unit) {
    if (v == null || !isFinite(v)) return '-';
    var a = Math.abs(v), s;
    if (unit === '%') s = a < 0.1 ? v.toFixed(3) : a < 1 ? v.toFixed(2) : v.toFixed(1);
    else if (a >= 100) s = v.toFixed(0);
    else if (a >= 10) s = v.toFixed(1);
    else s = v.toFixed(2);
    return s;
  }

  var UNITS = { gain_db: 'dB', stage_gain_db: 'dB', zout_ohm: 'Ω', power_w: 'W', thd_pct: '%', stage_thd_pct: '%', h2_pct: '%', lf_hz: 'Hz', bias_v: 'V', screen_v: 'V', hum_mv: 'mV' };
  var HUM = null; function setHum(fn) { HUM = fn; }

  return { setHum: setHum, TYPES: TYPES, toChain: toChain, inputSource: inputSource, checkClaims: checkClaims, verdict: verdict, fmt: fmt, UNITS: UNITS, TOL: TOL, pickTap: pickTap,
           setModules: setModules, registry: registry, normalize: normalize, modulesUsed: modulesUsed, outAssumed: outAssumed, isDirect: isDirect, isPara: isPara, parafeed: para, tapOf: tapOf, screenFeed: screenFeed, NOT_GIVEN: NOT_GIVEN };
});
