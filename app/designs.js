/* SET amp designs: design records -> bench chains, and the author's numbers set against the bench.
   Plain JavaScript. In the browser it is window.Designs (load bench.js first); in Node, require('./designs.js').
   Code licence: MIT (see LICENSE).

   Records keep units in their field names (va_v, ia_mA, rp_ohm, lp_h, c_uF ...). The engine works in SI. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./bench.js'));
  else root.Designs = factory(root.Bench);
})(typeof self !== 'undefined' ? self : this, function (Bench) {
  'use strict';

  var TYPES = { headphone: 'Headphone amplifier', preamp: 'Line preamplifier', power: 'Power amplifier' };

  function pickTap(L, tapId) {
    var taps = L.taps || [];
    var want = tapId != null ? tapId : L.tap;
    for (var i = 0; i < taps.length; i++) if (taps[i].id === want) return taps[i];
    return taps[0];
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
    } else if (L.kind === 'resistor') out.r = L.r_ohm;
    else if (L.kind === 'ccs') out.r_dyn = L.r_dyn_ohm;
    else if (L.kind === 'mu-follower') { out.r_dyn = L.r_dyn_ohm; out.rout = L.rout_ohm; }
    else if (L.kind === 'choke') { out.l = L.l_h; out.dcr = L.dcr_ohm || 0; }
    return out;
  }

  /* design: record; tubes: { id: tube record with .model (fitted Koren parameters) }
     opts: { tap, loadOhms, stages: [{ va_v, ia_mA }] overrides per stage index } */
  function toChain(design, tubes, opts) {
    opts = opts || {};
    var over = opts.stages || [];
    var stages = design.stages.map(function (st, i) {
      var o = over[i] || {};
      if (st.kind === 'follower') {
        return { kind: 'follower', label: st.label, gain: st.gain != null ? st.gain : 0.98, rout: st.rout_ohm || 0,
                 rIn: st.rin_ohm, ia: (st.ia_mA || 0) / 1e3, couple: couple(st.couple) };
      }
      var t = tubes[o.tube || st.tube];
      if (!t || !t.model) throw new Error((design.id || 'design') + ': no fitted model for tube ' + (o.tube || st.tube));
      return {
        kind: 'triode', label: st.label, tubeId: t.id, tube: t.model, limits: t.limits,
        va: o.va_v != null ? o.va_v : st.va_v, ia: (o.ia_mA != null ? o.ia_mA : st.ia_mA) / 1e3,
        rk_ac: st.rk_ac_ohm || 0, rk_auto: !!(st.cathode && st.cathode.kind === 'unbypassed' && st.rk_ac_ohm == null),
        cathode: cathode(st.cathode), couple: couple(st.couple),
        rIn: st.rin_ohm, gridLimit: st.grid_limit_v, load: engineLoad(st.load, opts.tap)
      };
    });
    return { stages: stages, load: { ohms: opts.loadOhms || design.load.ohms } };
  }

  function cathode(c) {
    if (!c) return null;
    return { kind: c.kind, r: c.r_ohm, c_uF: c.c_uF };
  }
  function couple(c) { return c ? { c_uF: c.c_uF, rg: c.rg_ohm } : null; }

  // -------------------------------------------------------------- the author's numbers against the bench
  var TOL = {
    gain_db: { dB: 1.0 }, stage_gain_db: { dB: 1.5 }, zout_ohm: { rel: 0.15 }, power_w: { rel: 0.2 },
    thd_pct: { dB: 6 }, h2_pct: { dB: 6 }, lf_hz: { rel: 0.3 }, bias_v: { rel: 0.08 }
  };

  function benchValue(claim, design, tubes, cache) {
    var at = claim.at || {};
    var key = JSON.stringify([at.tap || null, at.load_ohms || null]);
    var ev = cache[key];
    if (!ev) {
      var ch = toChain(design, tubes, { tap: at.tap, loadOhms: at.load_ohms });
      ev = cache[key] = { chain: ch, res: Bench.evaluate(ch) };
    }
    var r = ev.res, ch2 = ev.chain;
    switch (claim.kind) {
      case 'gain_db': return r.gainDb;
      case 'stage_gain_db': return 20 * Math.log10(Math.abs(r.stages[claim.stage].gain));
      case 'zout_ohm': return r.zout;
      case 'power_w': return r.maxOut.p;
      case 'lf_hz': return r.lf;
      case 'bias_v': return r.stages[claim.stage].vg;
      case 'thd_pct': case 'h2_pct': {
        var vout = at.vout_rms != null ? at.vout_rms : Math.sqrt(at.p_w * ch2.load.ohms);
        var d = Bench.distortionAt(ch2, vout);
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

  var UNITS = { gain_db: 'dB', stage_gain_db: 'dB', zout_ohm: 'Ω', power_w: 'W', thd_pct: '%', h2_pct: '%', lf_hz: 'Hz', bias_v: 'V' };

  return { TYPES: TYPES, toChain: toChain, checkClaims: checkClaims, verdict: verdict, fmt: fmt, UNITS: UNITS, TOL: TOL, pickTap: pickTap };
});
