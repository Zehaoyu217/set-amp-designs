/* SET amp designs: the bench's working records (SPEC 2.2, 3.5, D9).
   A working record is a format 2 design record that the bench changes. Each slot names a module with its
   parameters, so a change is a new parameter, or a swap for a module with the same kind of ports. Up to three
   variants (A, B, C) travel in the link, each as its changes against the design it started from, so a link
   stays short and opens on any device. Also here: the comparison figures, the parts list by module, and the
   blank start (an output valve, its load, an operating point, then a driver that can swing its grid).
   In the browser it is window.Work (after bench.js, designs.js, supply.js and modules.js); in Node,
   require('./work.js'). Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./bench.js'), require('./designs.js'), require('./modules.js'));
  else root.Work = factory(root.Bench, root.Designs, root.Modules);
})(typeof self !== 'undefined' ? self : this, function (B, Ds, Ms) {
  'use strict';
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function sig(v, n) { return Number(Number(v).toPrecision(n || 3)); }
  function short(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  var CIRCUIT = ['name', 'type', 'channels', 'input', 'load', 'stages', 'supplies', 'parts'];
  var BENCH_ONLY = ['edited'];

  // ------------------------------------------------------------------ a design's circuit, as a working copy
  function fromDesign(d) {
    var o = { format: 2, from: d.id };
    CIRCUIT.forEach(function (k) { if (d[k] != null) o[k] = clone(d[k]); });
    return o;
  }
  function channels(rec) { return rec.channels || 2; }

  // ------------------------------------------------------------------ changes, and the link
  /* The changes that make b from a: [path, value] sets, [path] deletes. Objects are compared key by key and
     arrays of one length index by index; an array whose length changed is set whole. */
  function diff(a, b, path, out) {
    out = out || []; path = path || [];
    if (a === b) return out;
    var oa = a !== null && typeof a === 'object', ob = b !== null && typeof b === 'object';
    if (oa && ob && Array.isArray(a) === Array.isArray(b) && (!Array.isArray(a) || a.length === b.length)) {
      Object.keys(a).forEach(function (k) { if (!(k in b)) out.push([path.concat(k)]); });
      Object.keys(b).forEach(function (k) { diff(a[k], b[k], path.concat(Array.isArray(b) ? +k : k), out); });
      return out;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push([path, clone(b)]);
    return out;
  }
  function patch(a, ops) {
    var o = clone(a);
    (ops || []).forEach(function (op) {
      var p = op[0];
      if (!p.length) { o = clone(op[1]); return; }
      var x = o;
      for (var i = 0; i < p.length - 1; i++) { if (x[p[i]] == null) x[p[i]] = typeof p[i + 1] === 'number' ? [] : {}; x = x[p[i]]; }
      if (op.length < 2) delete x[p[p.length - 1]]; else x[p[p.length - 1]] = clone(op[1]);
    });
    return o;
  }
  function b64(s) { return typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64'); }
  function unb64(t) { return typeof atob === 'function' ? decodeURIComponent(escape(atob(t))) : Buffer.from(t, 'base64').toString('utf8'); }
  function encode(o) { return b64(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function decode(t) { var s = String(t).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return JSON.parse(unb64(s)); }

  /* The bench's state for the link: { variants: [{ name, rec }], cur, level: { value, unit }, slot, si }.
     A variant from a library design is written as its changes against that design; anything else whole. */
  function pack(st, designs) {
    return {
      v: st.variants.map(function (x) {
        var d = x.rec.from && designs[x.rec.from];
        return d ? { n: x.name, f: x.rec.from, d: diff(fromDesign(d), x.rec) } : { n: x.name, r: x.rec };
      }),
      c: st.cur || 0, l: [st.level.value, st.level.unit], k: st.slot || null, s: st.si != null ? st.si : null
    };
  }
  function unpack(o, designs) {
    if (!o || !o.v) return null;
    var vs = o.v.map(function (x) {
      if (x.r) return { name: x.n, rec: x.r };
      var d = designs[x.f];
      return d ? { name: x.n, rec: patch(fromDesign(d), x.d) } : null;
    }).filter(Boolean).slice(0, 3);
    if (!vs.length) return null;
    return { variants: vs, cur: Math.max(0, Math.min(o.c || 0, vs.length - 1)), level: { value: o.l && o.l[0] > 0 ? o.l[0] : 1, unit: o.l && o.l[1] === 'V' ? 'V' : 'W' },
             slot: o.k || null, si: o.s };
  }

  // ------------------------------------------------------------------ slots: where a change can be made
  /* In the order the signal meets them, then the supplies:
     input · stage<i> (the valve, or a follower module) · bias<i> · load<i> · couple<i> · out · supply:<id> */
  function slots(rec) {
    var out = [{ key: 'input', kind: 'input', slot: rec.input && rec.input.use ? rec.input : null }];
    (rec.stages || []).forEach(function (s, i) {
      var name = s.label || 'Stage ' + (i + 1);
      if (s.use && !s.tube) {
        out.push({ key: 'stage' + i, kind: 'follower', stage: i, name: name, slot: s });
        if (s.couple) out.push({ key: 'couple' + i, kind: 'couple', stage: i, name: name, slot: s.couple });   // E28
        return;
      }
      out.push({ key: 'stage' + i, kind: 'valve', stage: i, name: name, slot: null });
      if (s.bias) out.push({ key: 'bias' + i, kind: 'bias', stage: i, name: name, slot: s.bias });
      if (s.load) out.push({ key: 'load' + i, kind: 'load', stage: i, name: name, slot: s.load });
      if (s.screen && s.screen.use) out.push({ key: 'screen' + i, kind: 'screen', stage: i, name: name, slot: s.screen });   // E30
      if (s.couple) out.push({ key: 'couple' + i, kind: 'couple', stage: i, name: name, slot: s.couple });
    });
    out.push({ key: 'out', kind: 'out', name: 'Load', slot: null });
    (rec.supplies || []).forEach(function (x) { if (x.use) out.push({ key: 'supply:' + x.id, kind: 'supply', id: x.id, name: x.rail, slot: x }); });
    return out;
  }
  function slotOf(rec, key) { return slots(rec).filter(function (s) { return s.key === key; })[0] || null; }

  function portKinds(m) { return (m.ports || []).map(function (p) { return p.kind; }).sort().join(','); }
  function feeds(m) { return (m.ports || []).map(function (p) { return p.kind; }).filter(function (k) { return !/-in$/.test(k); }).sort().join(','); }
  function polarity(m) { return m.model && m.model.polarity === 'negative' ? -1 : 1; }
  /* What can take a module's place: the same kind with the same kinds of port, and for a supply the same
     polarity. A bias may become any bias (fixed bias too), as the SPEC's example for a cathode bias has it. */
  function swapsFor(reg, use) {
    var m = reg[use]; if (!m) return [];
    return Object.keys(reg).sort().map(function (id) { return reg[id]; }).filter(function (x) {
      if (x.id === m.id || x.kind !== m.kind) return false;
      if (m.kind === 'bias') return true;
      // a filament supply's own raw DC is inside its model, whether it starts from that or from the winding (E27)
      if (m.kind === 'filament') return feeds(x) === feeds(m);
      return portKinds(x) === portKinds(m) && polarity(x) === polarity(m);
    });
  }
  // the bench changes a copy; a slot it touched carries edited: true, so the parts list asks for the part again
  function setParam(rec, key, id, v) {
    var o = clone(rec), s = slotOf(o, key); if (!s) return o;
    if (s.kind === 'valve' || (s.kind === 'follower' && (id === 'label'))) { o.stages[s.stage][id] = v; return o; }
    if (s.kind === 'out') { o.load[id] = v; return o; }
    var x = s.slot; x.params = x.params || {}; x.params[id] = v; x.edited = true;
    if (x.assumed && x.assumed[id]) { delete x.assumed[id]; if (!Object.keys(x.assumed).length) delete x.assumed; }
    return o;
  }
  function swap(rec, key, use, reg, tubes) {
    var o = clone(rec), s = slotOf(o, key), m = reg[use]; if (!s || !s.slot || !m) return o;
    var old = s.slot.params || {}, carry = {}, keep = {}, was = s.kind === 'couple' && Ds.isDirect(s.slot);
    (m.params || []).forEach(function (q) { if (old[q.id] != null) carry[q.id] = old[q.id]; });
    if (s.kind === 'couple' && reg[s.slot.use] && reg[s.slot.use].model.kind !== m.model.kind) delete carry.c_uF;   // a parafeed capacitor is tens of times a coupling one
    // a value carried across stays as assumed as it was (a raw filter taken from a table, say)
    Object.keys(s.slot.assumed || {}).forEach(function (k) { if (carry[k] != null) keep[k] = s.slot.assumed[k]; });
    ['part', 'parts', 'part_channels', 'assumed', 'connection', 'copper_note', 'lp_note', 'assumed_note', 'note', 'notes'].forEach(function (k) { delete s.slot[k]; });
    s.slot.use = use; s.slot.params = Ms.paramsFor(m, carry); s.slot.edited = true;
    if (Object.keys(keep).length) s.slot.assumed = keep;
    // E18: a coupling made direct (or no longer) moves the next cathode, and its resistor with it
    if (s.kind === 'couple' && tubes && Ds.isDirect(s.slot) !== was && o.stages[s.stage + 1] && o.stages[s.stage + 1].tube) return rebias(o, s.stage + 1, tubes);
    return o;
  }
  // a new operating point; a cathode resistor (or the fixed bias) follows it, so the bias stays the one the bench uses
  function adopt(rec, si, c, tubes) {
    var o = clone(rec), s = o.stages[si], t = tubes ? stageTube(s, tubes) : null;
    s.va_v = Math.round(c.va); s.ia_mA = Math.round(c.ia * 1e4) / 10;
    setBias(s, Math.abs(c.vg) + liftOf(o, si, tubes), c.ia + (c.ig2 || 0), Ms.filamentV(o, s, t) / 2);   // a cathode resistor carries a pentode's screen current too
    return relift(o, si, tubes);
  }
  /* half: half the filament's voltage, which lifts its mid-point (the grid's reference) above a filament-bias resistor;
     a valve that needs less bias than that cannot be filament-biased, and its resistor is left as it was */
  function setBias(s, vg, ia, half) {
    var b = s.bias; if (!b || !b.use) return;
    var p = b.params = b.params || {};
    if (b.use === 'cathode-rc' || b.use === 'cathode-r') p.r_ohm = sig(Math.max(1, vg / ia - (p.r_open_ohm > 0 ? p.r_open_ohm : 0)));
    else if (b.use === 'filament-bias' && p.filament_a) { if (!(vg > (half || 0))) return; p.r_ohm = sig((vg - (half || 0)) / (ia + p.filament_a)); }
    else if (b.use === 'fixed-bias') { var e = s.filament && s.filament.return; p.v = -Math.round((vg + (e === 'plus' ? half || 0 : e === 'minus' ? -(half || 0) : 0)) * 10) / 10; }   // see endShift
    else return;
    b.edited = true;
  }
  // a stage's valve as the stage runs it: n units in parallel (E17) as one valve with n times the current and ratings
  function stageTube(s, tubes) { var t = s && tubes[s.tube]; return t && s.parallel > 1 ? B.parallelTube(t, Math.round(s.parallel)) : t; }
  /* E28: a follower after a line stage's last valve: its gate goes on that plate by a straight wire, and the capacitor that stood
     there follows it, since its output sits at about the plate's voltage. slot: the follower's own. Taking it off gives the
     capacitor back. */
  function followLast(o, L, slot) {
    var g = o.stages[L], c = g.couple;
    if (c && !c.draft && !Ds.isDirect(c) && !Ds.isPara(c)) slot.couple = c;
    g.couple = { use: 'direct-coupling' }; o.stages.splice(L + 1, 0, slot); return o;
  }
  function unfollow(o, i) {
    var s = o.stages[i], p = o.stages[i - 1];
    if (p && Ds.isDirect(p.couple)) { if (s.couple) p.couple = s.couple; else delete p.couple; }
    o.stages.splice(i, 1); return o;
  }
  // may a follower stand after the last valve? a line stage whose plate is not its transformer's
  function followable(rec) {
    var L = -1; (rec.stages || []).forEach(function (s, i) { if (s.tube) L = i; });
    var s = L >= 0 ? rec.stages[L] : null, m = s && s.load && s.load.use && Ds.registry()[s.load.use];
    return rec.type === 'preamp' && !!s && L === rec.stages.length - 1 && !(m && m.model && m.model.load === 'transformer') && !Ds.isPara(s.couple) ? L : -1;
  }
  // E23: a stage of the record whose output is its cathode
  function isFollower(s) { var m = s && s.load && s.load.use && Ds.registry()[s.load.use]; return !!(m && m.model && m.model.load === 'cathode'); }
  // E24: the resistor between the two valves of an SRPP stage of the record; how far its output (the top cathode) sits above the lower plate
  function pairR(s) { var m = s && s.load && s.load.use && Ds.registry()[s.load.use]; if (!m || !m.model || m.model.load !== 'srpp') return null; return Ms.paramsFor(m, s.load.params || {}); }
  function pairDrop(s, ia) { var q = pairR(s); return q && q.out !== 'plate' ? (ia != null ? ia : (s.ia_mA || 0) / 1000) * Number(q.r_ohm) : 0; }
  // E22: the voltage above ground the grid leak after a stage returns to
  function returnOf(s) { var c = s && s.couple, v = c && c.params && c.params.return_v; return c && !Ds.isDirect(c) && v > 0 ? Number(v) : 0; }
  /* E18: how far above ground a stage's grid sits: the voltage of the plate it is wired straight to, at the record's own
     points (0 for any other coupling). Its cathode sits its bias above that, and its cathode resistor drops both. */
  function liftOf(rec, i, tubes) {
    var p = i > 0 && rec.stages[i - 1], t = p && p.tube && Ds.isDirect(p.couple) && tubes ? stageTube(p, tubes) : null;
    if (!t || !t.model || p.va_v == null || p.ia_mA == null) return p ? returnOf(p) : 0;
    var vg = B.gridFor(t.model, p.va_v, p.ia_mA / 1000), fixed = p.bias && p.bias.use === 'fixed-bias';
    return (isFollower(p) ? 0 : p.va_v + pairDrop(p)) + (vg == null || fixed ? 0 : Math.abs(vg)) + liftOf(rec, i - 1, tubes);
  }
  // a stage whose point moved carries the next one with it, where they are wired plate to grid
  function relift(rec, i, tubes) { return rec.stages[i + 1] && rec.stages[i + 1].tube && Ds.isDirect(rec.stages[i].couple) ? rebias(rec, i + 1, tubes) : rec; }
  // the bias set again from the stage's own plate voltage and current (after a swap, or a new valve)
  function rebias(rec, si, tubes) {
    var o = clone(rec), s = o.stages[si], t = stageTube(s, tubes); if (!t || !t.model) return o;
    var q = slopesAt(t, s.va_v, s.ia_mA / 1000); if (q) setBias(s, Math.abs(q.vg) + liftOf(o, si, tubes), s.ia_mA / 1000 + B.screenCurrent(t.model, q.vg), Ms.filamentV(o, s, t) / 2);
    return relift(o, si, tubes);
  }
  // E30: a stage's screen after its valve has changed: a pentode starts from its own sheet's voltage, a triode has none to feed
  function reScreen(s, t) { if (t && t.model && t.model.law === 'pentode') { if (s.vg2_v != null) s.vg2_v = t.model.vg2; } else { delete s.vg2_v; delete s.screen; } return s; }
  // a new valve in a stage: its data sheet's own operating point, and the bias to suit
  function setValve(rec, si, id, tubes) {
    var o = clone(rec), s = o.stages[si], t = tubes[id], pt = restPoint(t); if (!t) return o;
    s.tube = id; if (pt) { s.va_v = pt.va; s.ia_mA = pt.ia_mA * (s.parallel > 1 ? Math.round(s.parallel) : 1); }
    reScreen(s, t);
    return rebias(o, si, tubes);
  }

  // ------------------------------------------------------------------ E13: operating points from the parts (GAME.md §9)
  /* What a stage's parts do to its DC point, read from the module records' own model words, so a module added later of
     a known kind is solved with no new code: model.load (resistor, choke, transformer: a resistance in the plate's DC
     path; ccs, mu-follower: the current is set, the stage's ia_mA being the setting) and model.cathode (a resistor,
     bypassed or not; diodes; filament bias, the grid measured from the filament's mid-point, half the filament's own
     voltage above the resistor (Ms.filamentV); fixed). Null where the stage lacks a part that decides. */
  function dcOf(s, reg, tubes, rec) {
    var t = stageTube(s, tubes); if (!t || !t.model) return null;
    var L = s.load && s.load.use && reg[s.load.use], Bm = s.bias && s.bias.use && reg[s.bias.use];
    if (!L || !Bm || !L.model || !Bm.model) return null;
    var lp = Ms.paramsFor(L, s.load.params || {}), bp = Ms.paramsFor(Bm, s.bias.params || {}), lk = L.model.load, ck = Bm.model.cathode;
    var pent = t.model.law === 'pentode', Sm = pent && s.screen && s.screen.use && reg[s.screen.use], d = { t: t, pm: pent ? assignTo({}, t.model, { vg2: s.vg2_v != null ? s.vg2_v : t.model.vg2 }) : t.model, load: lk, bias: ck, rdc: 0, set: null };
    if (lk === 'resistor') d.rdc = lp.r_ohm; else if (lk === 'choke') d.rdc = lp.dcr_ohm || 0; else if (lk === 'transformer') d.rdc = lp.rp_ohm || 0;
    else if (lk === 'ccs' || lk === 'mu-follower') d.set = s.ia_mA / 1000;
    else if (lk === 'srpp') { d.r2 = Number(lp.r_ohm); d.out = lp.out; if (!(d.r2 > 0)) return null; }   // E24: the valve on top
    else if (lk !== 'cathode') return null;   // a cathode follower's plate has no resistance on its way (E23)
    if (ck === 'unbypassed' || ck === 'bypassed') d.rk = bp.r_ohm + (bp.r_open_ohm > 0 ? bp.r_open_ohm : 0);
    else if (ck === 'diodes') {   // E29: with a resistor under them, their drop is the part that does not move with the current
      var vd = bp.n * (bp.vf_v != null ? bp.vf_v : Bm.model.vf_v);
      if (bp.r_ohm > 0) { d.rk = bp.r_ohm; d.vmid = vd; } else d.vk = vd;
    }
    else if (ck === 'filament-bias') { d.rk = bp.r_ohm; d.ifil = bp.filament_a || 0; d.vmid = Ms.filamentV(rec, s, t) / 2; }
    else if (ck === 'fixed') d.vg = bp.v + endShift(rec, s, t);
    else return null;
    if (!(d.rdc >= 0) || (d.rk != null && !(d.rk >= 0))) return null;
    // E30: the screen's own parts settle its voltage with the rest; without them it is held at its sheet's
    if (Sm && Sm.model && Sm.model.kind === 'screen-feed') { var qp = Ms.paramsFor(Sm, s.screen.params || {}); d.screen = { r: Number(qp.r_ohm), ref: Sm.model.screen === 'ref' ? Number(qp.v_ref) : null, feed: Ds.screenFeed(rec, s) }; }
    return d;
  }
  /* Fixed bias is set against the end of the filament that is grounded, and a directly heated valve's curves count the grid
     from its middle: on DC half the filament's own voltage lies between the two (the record's filament.return says which
     end; none for AC, whose middle is grounded). */
  function endShift(rec, s, t) {
    var e = s && s.filament && s.filament.return;
    return t && isDH(t) && (e === 'minus' || e === 'plus') ? (e === 'plus' ? 0.5 : -0.5) * Ms.filamentV(rec, s, t) : 0;
  }
  function assignTo(o) { for (var i = 1; i < arguments.length; i++) for (var k in arguments[i]) o[k] = arguments[i][k]; return o; }
  /* One stage's point from its feed's voltage (and e, the voltage its grid is held at above ground: the plate it is wired
     straight to, E18, else 0): one unknown, the plate current, whose residual falls from the current the
     valve passes with no current yet drawn (≥ 0) to below zero once the plate is left no voltage, so a bracket always
     exists; a current-set load fixes the current and the plate voltage follows the valve. */
  function stagePoint(d, vF, e) {
    var p = d.pm, pent = p.law === 'pentode', q2 = d.screen; e = e || 0;
    // E30: the screen's voltage above the cathode from its own feed, as far as the cathode sits up
    function g2(vg, vk) { return !q2 || !(q2.v > 0) ? p.vg2 : B.screenVolts(p, vg, q2.v - vk, q2.r, q2.ref != null ? q2.ref - vk : null); }
    function gk(ia) {
      if (d.vg != null) return { vg: d.vg + e, vk: 0, vg2: pent ? g2(d.vg + e, 0) : null };
      if (d.vk != null) return { vg: e - d.vk, vk: d.vk, vg2: pent ? g2(e - d.vk, d.vk) : null };
      var vk = (ia + (d.ifil || 0)) * d.rk + (d.vmid || 0);
      if (pent) {
        // the screen's current shares the resistor: more of it lifts the cathode, which cuts it back
        var over = function (x) { return (ia + B.screenCurrent(p, e - x, g2(e - x, x)) + (d.ifil || 0)) * d.rk + (d.vmid || 0) - x; }, f0 = over(vk), hi = vk + f0;
        vk = f0 > 1e-9 ? B.illinois(over, vk, hi, f0, over(hi), 1e-9) : vk;
      }
      return { vg: e - vk, vk: vk, vg2: pent ? g2(e - vk, vk) : null };
    }
    function plateI(v, g) { return pent ? B.pentodePlate(p, v, g.vg, g.vg2) : B.plateCurrent(p, v, g.vg); }
    var ia, g, va, room = false, top2 = null;
    if (d.r2 != null) {
      /* E24: one current through both valves: each needs the plate voltage that passes it at the bias it makes (the lower
         one's cathode resistor, R2 for the top one), and with the two resistors these add up to the feed. The sum rises
         with the current. */
      var need = function (i) { var q = gk(i), a = B.plateFor(p, i, q.vg), b = B.plateFor(p, i, -i * d.r2); return a == null || b == null ? 1e6 : q.vk + a + i * d.r2 + b - vF; };
      var h2 = 1e-4, fh2 = need(h2), n2 = 0;
      while (fh2 < 0 && n2++ < 40) { h2 *= 2; fh2 = need(h2); }
      ia = vF > 0 ? B.illinois(need, 0, h2, -vF, fh2, 1e-12) : 0; g = gk(ia); va = B.plateFor(p, ia, g.vg) || 0;
      top2 = { va: B.plateFor(p, ia, -ia * d.r2) || 0, vg: -ia * d.r2, vk: g.vk + va + ia * d.r2 };
    } else if (d.set != null) {
      ia = d.set; g = gk(ia);
      var top = vF - g.vk, fv = function (v) { return plateI(v, g) - ia; };
      if (!(top > 0) || fv(top) < 0) { va = Math.max(top, 0); ia = plateI(va, g); room = true; }
      else va = B.illinois(fv, 0, top, fv(0), fv(top), 1e-10 * top);
    } else {
      var f = function (i) { var q = gk(i), v = vF - i * d.rdc - q.vk; return plateI(v, q) - i; };
      var f0 = f(0);
      if (!(f0 > 0)) ia = 0;
      else {
        var hi = 1e-3, fh = f(hi), n = 0;
        while (fh > 0 && n++ < 60) { hi *= 2; fh = f(hi); }
        ia = B.illinois(f, 0, hi, f0, fh, 1e-12);
      }
      g = gk(ia); va = vF - ia * d.rdc - g.vk;
    }
    var ig2 = pent ? B.screenCurrent(p, g.vg, g.vg2) : 0, lim = d.t.limits || {};
    return { va: va, ia: ia, vg: g.vg, vk: g.vk, ig2: ig2, vg2: g.vg2, pa: va * ia, pa_max: lim.pa_w || null, va_max: lim.va_v || null, vfeed: vF, room: room,
             iset: d.set != null ? d.set : null, top: top2 };
  }
  /* Every stage's point from the parts, with the rails under the currents the stages draw (the supply tree, drawn and
     rails only), iterated until currents and rails agree to 0.1 %. A stage whose feed has no voltage, or whose parts do
     not decide, keeps its record's point (how: 'given'). Returns { rec, rows, rails, rounds, converged }. */
  function solvePoints(rec, env, opts) {
    opts = opts || {};
    var reg = env.modules, tubes = env.tubes, o = clone(rec), st = o.stages || [], rails = {}, rows = [], rounds = 0, ok = false, err = null;
    var D = st.map(function (s) { return s.tube ? dcOf(s, reg, tubes, o) : null; }), sup = {};
    (o.supplies || []).forEach(function (x) { sup[x.id] = x; });
    var prev = st.map(function (s) { return (s.ia_mA || 0) / 1000; }), hist = [], om = st.map(function () { return 1; }), last = st.map(function () { return null; });
    function wired(s) { return Ds.isDirect(s.couple); }
    function railV(id) { var r = rails[id]; if (r && r.v != null && isFinite(r.v)) return r.v; var x = sup[id]; return x && x.v != null ? x.v : null; }
    /* Rails and currents settle geometrically, often swinging (a 7.5 kΩ dropper before a C3g: more current, a lower
       feed, less current, about −0.67 a round), so every third round each stage's current is carried to where its
       sequence is heading (Aitken's Δ²); the next round's solve then checks it. A swing that grows (the 300B SE's HT:
       its winding and chokes give about 480 Ω, and two channels draw through them, about −1.2 a round) heads to the
       same point, so a ratio below −1 is carried too; one at or above 0.95 is not (a slow drift, or one that runs off).
       Far from the point a swing can grow round after round (a fixed-bias 300B seated at its sheet's 60 mA on that HT: 145,
       2, 517, 18 mA), so a stage whose correction turns back without halving takes half steps from then on (down to a
       32nd); a step size that changes starts Aitken's three rounds again. */
    function aitken() {
      var a = hist[0], b = hist[1], c = hist[2];
      st.forEach(function (s, i) {
        if (!D[i] || a[i] == null || b[i] == null || c[i] == null) return;
        var d1 = b[i] - a[i], d2 = c[i] - b[i], r = d1 !== 0 ? d2 / d1 : 0;
        if (!(r < 0.95 && r > -20) || r === 0 || Math.abs(d2) < 1e-9) return;
        var x = c[i] + d2 * r / (1 - r); if (!(x > 0)) return;
        prev[i] = x; s.ia_mA = sig(x * 1000, 4);
      });
      hist = [];
    }
    /* The first round's supply tree is drawn at the record's own points, which can be ones the valve cannot hold (a set
       rebuilt from its bag starts its stage at the valve's rest voltage, the 2Z27L's 23 V, under the gyrator's 4 mA);
       a first round whose tree failed is not settled, however still its currents (a set current does not move), and
       the error said is the last round's, its tree drawn at the solved points. */
    /* And a stage that cannot hold its current there at all is started where it can. A set rebuilt from its bag seats a 12AT7 at
       its sheet's 99 V under a current source of 9.3 mA: with no point to draw the first supply from, nothing ever moved. */
    function held(s, i) {
      var d = D[i], va = s.va_v, ia = (s.ia_mA || 0) / 1000 / (s.parallel > 1 ? s.parallel : 1); if (!d || !d.pm || !(va > 0) || !(ia > 0)) return;
      var vg = B.gridFor(d.pm, va, ia); while (!(vg != null && vg < -0.1) && va < 1000) { va *= 1.25; vg = B.gridFor(d.pm, va, ia); }
      if (va < 1000) s.va_v = sig(va, 4);
    }
    st.forEach(held);
    var asked = null, points = function () { return st.map(function (s) { return [s.va_v, s.ia_mA, s.vg2_v]; }); };
    for (rounds = 1; rounds <= (opts.rounds || 30); rounds++) {
      err = null; asked = points();
      try { rails = hasSupplies(o) ? Ms.supplyTree(o, { tubes: tubes, railsOnly: true, drawn: true, how: 'steady' }).rails : {}; }
      catch (e) { err = e.message; rails = {}; }
      var worst = 0, lift = 0;
      rows = st.map(function (s, i) {
        // E18: the plate a grid is wired to sets that grid's voltage: the stage before is solved first, in the same round
        var e = lift, d = D[i]; lift = 0;
        if (!d) { if (s.tube) lift = wired(s) ? liftOf(o, i + 1, tubes) : returnOf(s); return s.tube ? { i: i, how: 'given' } : null; }
        var vF = s.feed ? railV(s.feed) : null;
        if (vF == null || !(vF > 0)) {
          /* A feed below nothing: the stage starts at a current its dropper cannot pass (a D3a at its sheet's 24 mA behind 27 kΩ).
             It asks for half, round after round, until its feed stands; the solve goes on from there. */
          if (vF != null && !err && prev[i] > 1e-5) { prev[i] /= 2; s.ia_mA = sig(prev[i] * 1000, 4); worst = 1; hist = []; }
          lift = wired(s) ? liftOf(o, i + 1, tubes) : returnOf(s); return { i: i, how: 'given' };
        }
        if (d.screen) d.screen.v = railV(d.screen.feed);
        var r = stagePoint(d, vF, e), step = r.ia - prev[i];
        if (d.screen && d.screen.v > 0 && r.vg2 != null) s.vg2_v = sig(r.vg2, 4);
        if (wired(s)) lift = d.load === 'cathode' ? r.vk : r.top && d.out !== 'plate' ? r.top.vk : r.va + r.vk; else lift = returnOf(s);
        r.vin = e;
        worst = Math.max(worst, Math.abs(step) / Math.max(prev[i], 1e-4));
        if (last[i] != null && step * last[i] < 0 && Math.abs(step) > Math.abs(last[i]) / 2 && om[i] > 1 / 32) { om[i] /= 2; hist = []; }
        last[i] = step; prev[i] += om[i] * step;
        s.va_v = sig(r.va, 4); s.ia_mA = sig(prev[i] * 1000, 4); if (om[i] < 1) held(s, i);   // (half way to a point, the plate voltage of the one and the current of the other need not go together)
        r.i = i; r.how = d.set != null ? 'set' : 'parts';
        return r;
      });
      if (worst < 1e-3 && !err) { ok = true; break; }
      hist.push(prev.slice()); if (hist.length === 3) { aitken(); st.forEach(held); }
    }
    // the last round's supplies once more, now with the peak their switch-on climbs to
    if (hasSupplies(o) && !err) {
      var now = points(), put = function (a) { st.forEach(function (s, i) { ['va_v', 'ia_mA', 'vg2_v'].forEach(function (k, j) { if (a[i][j] == null) delete s[k]; else s[k] = a[i][j]; }); }); };
      try { put(asked); rails = Ms.supplyTree(o, { tubes: tubes, railsOnly: true, drawn: true, how: 'brief' }).rails; } catch (e) { /* the rounds' own stand */ } put(now);
    }
    // settled: each stage at its own solved point (a half step leaves its current a hair from the last solve)
    if (ok) rows.forEach(function (r) { if (r && r.ia != null) { st[r.i].va_v = sig(r.va, 4); st[r.i].ia_mA = sig(r.ia * 1000, 4); } });
    var rv = {}; Object.keys(rails).forEach(function (k) { rv[k] = { v: rails[k].v, mA: rails[k].drawn_mA, hv: rails[k].hv ? rails[k].hv.v : null }; });
    return { rec: o, rows: rows, rails: rv, rounds: Math.min(rounds, opts.rounds || 30), converged: ok, error: err };
  }

  // ------------------------------------------------------------------ supplies and what they feed
  /* E14: what each part carries against its rating (GAME.md section 10), for a build whose points E13 has solved (sp,
     solved here when not given). A rating is the slot's own (a generic brick's, as the player gave it), else a named
     part's brick.ratings, else the valve's or the rectifier's sheet; with none the part shows "rating not known" and
     raises nothing. Supply capacitors are judged at the switch-on charge, before the valves draw (conservative), and in
     use. Parts are found by role from the model's words and the param each recipe slot sets, so a new module of a known
     kind needs no code. Returns [{ key, ref, role, q, value, rating, unit, ratio, level, when, words }], level one of
     ok, warn, fail, unknown; key is the slot key of slots(). */
  var LEVELS = { plate: [0.9, 1.1], heat: [1, 2], volts: [1, 1], current: [1, 1.5], peak: [1, 1], piv: [1, 1], cin: [1, 2] };
  function fmtV(v) { var a = Math.abs(v); return (a >= 100 ? Math.round(v) : Number(v.toPrecision(2))).toLocaleString('en-GB'); }
  function fmtW(w) { return String(w >= 10 ? Math.round(w * 10) / 10 : Number(w.toPrecision(2))); }
  function fmtOhm(r) { return r >= 1e6 ? Number((r / 1e6).toPrecision(3)) + ' MΩ' : r >= 1000 ? Number((r / 1000).toPrecision(3)) + ' kΩ' : Number(r.toPrecision(3)) + ' Ω'; }
  function refOf(m, param) {
    var g = m && m.game; if (!g || !g.slots) return null;
    for (var i = 0; i < g.slots.length; i++) { var q = g.slots[i]; if ((q.params && q.params[param] != null) || q.count === param) return q.id; }
    return null;
  }
  // a slot's rating for one of its parts, in a unit: its own, then a named part's (a singly named part is its first brick of that type)
  function ratingOf(x, m, ref, unit, parts) {
    if (x && x.ratings && x.ratings[ref] != null) return { value: Number(x.ratings[ref]), how: 'given' };
    var pid = x && x.parts && x.parts[ref], g = m && m.game;
    if (!pid && x && x.part && parts[x.part] && parts[x.part].brick && g && g.slots) {
      var bts = [parts[x.part].brick.type].concat((parts[x.part].brick.also || []).map(function (a) { return a.type; })), first = g.slots.filter(function (q) { return [].concat(q.brick).some(function (t) { return bts.indexOf(t) >= 0; }); })[0];
      if (first && first.id === ref) pid = x.part;
    }
    var p = pid && parts[pid], rs = (p && p.brick && p.brick.ratings) || [];
    for (var i = 0; i < rs.length; i++) if (rs[i].unit === unit) return { value: Number(rs[i].value), how: 'part', part: pid, fact: rs[i].fact || null };
    return null;
  }
  function stress(rec, env, sp) {
    sp = sp || solvePoints(rec, env);
    var o = sp.rec || rec, reg = env.modules || {}, tubes = env.tubes || {}, parts = env.parts || {}, out = [], st = o.stages || [], tree = {};
    try { tree = Ms.supplyTree(o, { tubes: tubes, railsOnly: true, drawn: true }).rails || {}; } catch (e) { tree = {}; }
    var sup = {}; (o.supplies || []).forEach(function (x) { sup[x.id] = x; });
    // a rail's charge at switch-on, before anything draws: the highest switch-on voltage up its chain
    function onV(id) { var v = null, n = 0, x = sup[id]; while (x && n++ < 8) { var r = tree[x.id], h = r && r.hv ? Math.abs(r.hv.v) : null; if (h != null && (v == null || h > v)) v = h; if (v == null && x.v != null) v = Math.abs(x.v); x = x.from ? sup[x.from] : null; } return v; }
    function add(key, ref, role, q, value, rating, unit, when, words) {
      var r = rating ? rating.value : null, ratio = r ? Math.abs(value) / r : null, L = LEVELS[q] || [1, 2];
      var level = ratio == null ? 'unknown' : ratio > L[1] || (L[0] === L[1] && ratio > L[0]) ? 'fail' : ratio > L[0] || (q === 'plate' && ratio >= L[0]) ? 'warn' : 'ok';
      if (q === 'volts' && ratio != null && ratio > 1) level = 'fail';
      out.push({ key: key, ref: ref, role: role, q: q, value: value, rating: r, unit: unit, ratio: ratio, level: level, when: when || 'in use',
                 rated_by: rating ? rating.how : null, part: rating && rating.part || null, words: words && (level === 'warn' || level === 'fail') ? words(level, r) : null });
    }
    // valves, and the parts around each one
    st.forEach(function (s, i) {
      // E28: a follower's output capacitor: until the valve before it conducts, that plate climbs to its feed, and the follower with it
      if (s.use && !s.tube && s.couple) {
        var fm = reg[s.couple.use], fc = fm ? refOf(fm, 'c_uF') : null, fv = fc && st[i - 1] && st[i - 1].feed ? onV(st[i - 1].feed) : null;
        if (fv != null) add('couple' + i, fc, 'coupling capacitor', 'volts', fv, ratingOf(s.couple, fm, fc, 'V', parts), 'V', 'at switch-on', function (lv, r) { return lv === 'ok' ? null : fmtV(fv) + ' V at switch-on on a ' + fmtV(r) + ' V coupling capacitor.'; });
      }
      if (!s.tube || !tubes[s.tube]) return;
      var t = stageTube(s, tubes), n = t.units || 1, nm = String(t.name || s.tube).replace(/\s*\(.*\)\s*$/, ''), row = (sp.rows || []).filter(function (r) { return r && r.i === i; })[0] || {};
      // n units in parallel (E17): their ratings are n times one's, and the words give each unit's share
      var each = n > 1 ? function (w) { return fmtW(w / n) + ' W each'; } : function (w) { return fmtW(w) + ' W'; }, nmS = n > 1 ? (['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][n] || n) + ' ' + nm + ' units' : nm, its = n > 1 ? 'the' : 'its';
      var ia = row.ia != null ? row.ia : (s.ia_mA || 0) / 1000, va = row.va != null ? row.va : s.va_v || 0, vk = row.vk != null ? row.vk : 0, ig2 = row.ig2 || 0;
      var lim = t.limits || {}, pa = row.pa != null ? row.pa : va * ia;
      var paRow = lim.pa_basis === 'row', vaRow = lim.va_basis === 'row';
      add('stage' + i, 'V', 'valve', 'plate', pa, lim.pa_w ? { value: lim.pa_w, how: paRow ? 'row' : 'sheet' } : null, 'W', 'in use', function (lv, r) {
        // a sheet that states no plate maximum: its highest operating row stands in for one, and the words say so (#30)
        if (paRow) return lv === 'fail' ? 'The ' + nmS + ' failed: ' + each(pa) + ', past the ' + fmtW(r / n) + ' W of ' + its + ' sheet\'s highest operating row (the sheet states no maximum).'
          : lv === 'warn' ? 'The ' + nmS + ' run' + (n > 1 ? '' : 's') + ' at ' + Math.round(100 * pa / r) + ' % of ' + its + ' sheet\'s highest operating row.' : null;
        return lv === 'fail' ? 'The ' + nmS + ' failed: ' + each(pa) + ' on a ' + fmtW(r / n) + ' W plate.' : lv === 'warn' ? 'The ' + nmS + ' run' + (n > 1 ? '' : 's') + ' at ' + Math.round(100 * pa / r) + ' % of ' + (n > 1 ? 'their' : 'its') + ' plate rating.' : null;
      });
      if (lim.va_v) add('stage' + i, 'V', 'valve', 'volts', va, { value: lim.va_v, how: vaRow ? 'row' : 'sheet' }, 'V', 'in use', function (lv, r) {
        return lv === 'ok' ? null : 'The ' + nmS + (n > 1 ? '\' plates sit' : '\'s plate sits') + ' at ' + fmtV(va) + ' V, over ' + (vaRow ? 'the ' + fmtV(r) + ' V of ' + its + ' sheet\'s highest operating row.' : (n > 1 ? 'their ' : 'its ') + fmtV(r) + ' V rating.');
      });
      // the cathode's current against the sheet's continuous limit (its peak is another figure, three times as high)
      var iTop = lim.ik_mA || lim.ia_mA, ik = (ia + ig2) * 1000;
      if (iTop) add('stage' + i, 'V', 'valve', 'current', ik, { value: iTop, how: 'sheet' }, 'mA', 'in use', function (lv, r) {
        return lv === 'ok' ? null : 'The ' + nmS + (n > 1 ? ' carry ' : ' carries ') + fmtV(ik) + ' mA, over the ' + fmtV(r) + ' mA ' + (n > 1 ? 'their' : 'its') + ' sheet allows.';
      });
      // a pentode run as a triode: its screen shares the plate's voltage, and may have a lower limit of its own. Builders pass it; the bench says so
      if (lim.vg2_v && t.model.law !== 'pentode') {
        add('stage' + i, 'V', 'valve\'s screen', 'volts', va, { value: lim.vg2_v, how: 'sheet' }, 'V', 'in use', function (lv, r) {
          return lv === 'ok' ? null : 'As a triode the ' + nmS + '\'s screen sits at ' + fmtV(va) + ' V with its plate, over the ' + fmtV(r) + ' V its sheet allows the screen.';
        });
        if (out[out.length - 1].level === 'fail') out[out.length - 1].level = 'warn';
      }
      // an indirectly heated valve whose cathode rides high (E18) strains the insulation round its heater, unless the heater is lifted too
      var vhk = isDH(t) ? null : Math.abs(vk - (Number(s.heater && s.heater.lift_v) || 0));
      if (vhk != null && (lim.vhk_v || row.vin > 0)) add('stage' + i, 'V', 'valve', 'volts', vhk, lim.vhk_v ? { value: lim.vhk_v, how: 'sheet' } : null, 'V', 'in use', function (lv, r) {
        return lv === 'ok' ? null : 'The ' + nmS + '\'s cathode sits ' + fmtV(vhk) + ' V from its heater, over the ' + fmtV(r) + ' V its sheet allows: lift the heater supply to meet it.';
      });
      var b = s.bias, bm = b && reg[b.use], bp = bm ? Ms.paramsFor(bm, b.params || {}) : null, cath = bm && bm.model && bm.model.cathode;
      if (bm && (cath === 'bypassed' || cath === 'unbypassed' || cath === 'filament-bias')) {
        var rk = refOf(bm, 'r_ohm'), ik = cath === 'filament-bias' ? ia + (Number(bp.filament_a) || 0) : ia + ig2, wk = ik * ik * bp.r_ohm;
        var role = cath === 'filament-bias' ? 'filament bias resistor' : 'cathode resistor';
        add('bias' + i, rk, role, 'heat', wk, ratingOf(b, bm, rk, 'W', parts), 'W', 'in use', function (lv, r) {
          return lv === 'ok' ? null : 'The ' + fmtOhm(bp.r_ohm) + ' ' + role + ' ' + (lv === 'fail' ? 'smokes: ' : 'burns ') + fmtW(wk) + ' W in a ' + fmtW(r) + ' W part.';
        });
        var ck = refOf(bm, 'c_uF'), vck = cath === 'filament-bias' ? ik * bp.r_ohm : row.vk != null ? vk : ik * bp.r_ohm;
        // E18: until the valve before it conducts, a grid wired to its plate climbs towards that plate's feed, and the cathode after it
        var von1 = row.vin > 0 && st[i - 1] && st[i - 1].feed && Ds.isDirect(st[i - 1].couple) ? onV(st[i - 1].feed) : null, sw = von1 != null && von1 > vck, vcap = sw ? von1 : vck;
        // a capacitor from the cathode to the feed (ultrapath) holds the whole feed until the valve lifts its cathode
        var up = bp.c_to === 'feed' && s.feed ? onV(s.feed) : null;
        if (ck && up != null) add('bias' + i, ck, 'ultrapath capacitor', 'volts', up, ratingOf(b, bm, ck, 'V', parts), 'V', 'at switch-on', function (lv, r) { return lv === 'ok' ? null : fmtV(up) + ' V at switch-on on a ' + fmtV(r) + ' V capacitor from the cathode to the B+.'; });
        // E26: and so does a second capacitor up to the feed beside the one to ground
        var cu = bp.c_up_uF > 0 && s.feed ? refOf(bm, 'c_up_uF') : null, vcu = cu ? onV(s.feed) : null;
        if (vcu != null) add('bias' + i, cu, 'capacitor up to the feed', 'volts', vcu, ratingOf(b, bm, cu, 'V', parts), 'V', 'at switch-on', function (lv, r) { return lv === 'ok' ? null : fmtV(vcu) + ' V at switch-on on a ' + fmtV(r) + ' V capacitor from the cathode to the B+.'; });
        if (ck && up == null) add('bias' + i, ck, 'bypass capacitor', 'volts', vcap, ratingOf(b, bm, ck, 'V', parts), 'V', sw ? 'at switch-on' : 'in use', function (lv, r) {
          return lv === 'ok' ? null : fmtV(vcap) + ' V ' + (sw ? 'at switch-on ' : '') + 'on a ' + fmtV(r) + ' V bypass capacitor' + (sw ? ': until the valve before it conducts, the wired grid pulls this cathode up towards the feed.' : '.');
        });
      }
      // E30: a pentode's screen, the parts that feed it and the reference that may hold it
      if (ig2 > 0) {
        var vg2 = row.vg2 != null ? row.vg2 : s.vg2_v != null ? s.vg2_v : t.model.vg2, wg2 = ig2 * vg2;
        if (lim.pg2_w) add('stage' + i, 'V', 'valve\'s screen', 'heat', wg2, { value: lim.pg2_w, how: 'sheet' }, 'W', 'in use', function (lv, r) { return lv === 'ok' ? null : 'The ' + nmS + '\'s screen takes ' + fmtW(wg2) + ' W, over the ' + fmtW(r) + ' W its sheet allows: give it less voltage.'; });
        if (lim.vg2_v) add('stage' + i, 'V', 'valve\'s screen', 'volts', vg2, { value: lim.vg2_v, how: 'sheet' }, 'V', 'in use', function (lv, r) { return lv === 'ok' ? null : 'The ' + nmS + '\'s screen sits at ' + fmtV(vg2) + ' V, over the ' + fmtV(r) + ' V its sheet allows.'; });
      }
      var Sx = ig2 > 0 && s.screen && s.screen.use ? s.screen : null, sm = Sx && reg[Sx.use], sfd = sm ? Ds.screenFeed(o, s) : null, vsf = sfd ? (tree[sfd] || {}).v : null, vsn = sfd ? onV(sfd) : null;
      if (sm && vsf > 0) {
        var sp3 = Ms.paramsFor(sm, Sx.params || {}), isr = Math.max(0, (vsf - vk - vg2) / sp3.r_ohm), wsr = isr * isr * sp3.r_ohm, rsn = refOf(sm, 'r_ohm'), csn = refOf(sm, 'c_uF'), vrn = refOf(sm, 'v_ref');
        add('screen' + i, rsn, 'screen resistor', 'heat', wsr, ratingOf(Sx, sm, rsn, 'W', parts), 'W', 'in use', function (lv, r) { return lv === 'ok' ? null : 'The ' + fmtOhm(sp3.r_ohm) + ' screen resistor ' + (lv === 'fail' ? 'smokes: ' : 'burns ') + fmtW(wsr) + ' W in a ' + fmtW(r) + ' W part.'; });
        if (csn && vsn != null) add('screen' + i, csn, 'screen capacitor', 'volts', vsn, ratingOf(Sx, sm, csn, 'V', parts), 'V', 'at switch-on', function (lv, r) { return lv === 'ok' ? null : fmtV(vsn) + ' V at switch-on on a ' + fmtV(r) + ' V screen capacitor: a cold screen climbs to its whole supply.'; });
        if (vrn) {
          var iz = (isr - ig2) * 1000, zen = sp3.made_of === 'zener', lo = Number(zen ? sm.model.zener_min_mA : sm.model.i_min_mA), top3 = Number(sm.model.i_max_mA);
          if (!zen && iz > top3) add('screen' + i, vrn, 'voltage reference', 'current', iz, { value: top3, how: 'sheet' }, 'mA', 'in use', function (lv, r) { return 'The reference carries ' + fmtV(iz) + ' mA, over its ' + fmtV(r) + ' mA: give it a larger resistor.'; });
          else out.push({ key: 'screen' + i, ref: vrn, role: 'voltage reference', q: 'margin', value: iz - lo, rating: 0, unit: 'mA', ratio: null, when: 'in use', level: iz < lo ? 'warn' : 'ok', dark: !zen && iz <= 0.05,
            words: iz < lo ? (iz > 0.05 ? 'Only ' + fmtV(iz) + ' mA is left for the reference, which wants ' + fmtV(lo) + (zen ? ' to hold its voltage' : ' to stay lit') : 'The resistor leaves nothing for the reference, and the screen sits below it') + ': give it a smaller resistor.' : null });
        }
      }
      var L = s.load, lm = L && reg[L.use], lp = lm ? Ms.paramsFor(lm, L.params || {}) : null, ld = lm && lm.model && lm.model.load;
      if (lm && ld === 'resistor') {
        var ra = refOf(lm, 'r_ohm'), wa = ia * ia * lp.r_ohm;
        add('load' + i, ra, 'plate resistor', 'heat', wa, ratingOf(L, lm, ra, 'W', parts), 'W', 'in use', function (lv, r) { return lv === 'ok' ? null : 'The ' + fmtOhm(lp.r_ohm) + ' plate resistor ' + (lv === 'fail' ? 'smokes: ' : 'burns ') + fmtW(wa) + ' W in a ' + fmtW(r) + ' W part.'; });
      }
      if (lm && ld === 'srpp') {
        // E24: the valve on top: the same type at its own plate voltage, its cathode half way up the supply
        var T2 = row.top, r2 = refOf(lm, 'r_ohm'), w2 = ia * ia * Number(lp.r_ohm), topN = 'The ' + nm + ' on top';
        add('load' + i, r2, 'resistor between the two valves', 'heat', w2, ratingOf(L, lm, r2, 'W', parts), 'W', 'in use', function (lv, r) { return lv === 'ok' ? null : 'The ' + fmtOhm(lp.r_ohm) + ' between the two valves ' + (lv === 'fail' ? 'smokes: ' : 'burns ') + fmtW(w2) + ' W in a ' + fmtW(r) + ' W part.'; });
        if (T2) {
          var p2 = T2.va * ia, tv = refOf(lm, 'out');
          add('load' + i, tv, 'valve on top', 'plate', p2, lim.pa_w ? { value: lim.pa_w, how: paRow ? 'row' : 'sheet' } : null, 'W', 'in use', function (lv, r) { return topN + (lv === 'fail' ? ' failed: ' + each(p2) + ' on a ' + fmtW(r / n) + ' W plate.' : ' runs at ' + Math.round(100 * p2 / r) + ' % of its ' + (paRow ? 'sheet\'s highest operating row.' : 'plate rating.')); });
          if (lim.va_v) add('load' + i, tv, 'valve on top', 'volts', T2.va, { value: lim.va_v, how: vaRow ? 'row' : 'sheet' }, 'V', 'in use', function (lv, r) { return lv === 'ok' ? null : topN + ' has ' + fmtV(T2.va) + ' V across it, over the ' + fmtV(r) + ' V its sheet allows.'; });
          var v2 = isDH(t) ? null : Math.abs(T2.vk - (Number(s.heater && s.heater.lift_v) || 0));
          if (v2 != null) add('load' + i, tv, 'valve on top', 'volts', v2, lim.vhk_v ? { value: lim.vhk_v, how: 'sheet' } : null, 'V', 'in use', function (lv, r) { return lv === 'ok' ? null : topN + ' has its cathode ' + fmtV(v2) + ' V from its heater, over the ' + fmtV(r) + ' V its sheet allows: lift the heater supply half way to meet both valves.'; });
        }
      }
      if (lm && (ld === 'choke' || ld === 'transformer')) {
        var rm = refOf(lm, ld === 'choke' ? 'l_h' : 'ratio'), role2 = ld === 'choke' ? 'plate choke' : lm.id === 'output-transformer' ? 'output transformer' : 'interstage transformer';
        add('load' + i, rm, role2, 'current', ia * 1000, ratingOf(L, lm, rm, 'mA', parts), 'mA', 'in use', function (lv, r) {
          return lv === 'ok' ? null : 'The ' + role2 + ' carries ' + Math.round(ia * 1000) + ' mA' + (lv === 'fail' ? ' and saturates: its rating is ' : ', over its ') + fmtV(r) + ' mA' + (lv === 'fail' ? '.' : ' rating.');
        });
      }
      // a current-set load (current source, gyrator) holds its current only while the valve can pass it: the volts left
      // across it are its headroom. With none left (room), it runs out of volts and the stage runs at what the valve
      // passes with the whole feed across it (#29). Nothing burns, so it warns.
      if (lm && (ld === 'ccs' || ld === 'mu-follower') && row.how === 'set' && row.vfeed != null) {
        var left = row.room ? 0 : row.vfeed - vk - va, srcN = lm.short || lm.name || 'current source', set_mA = (row.iset || ia) * 1000;
        out.push({ key: 'load' + i, ref: null, role: srcN, q: 'margin', value: left, rating: 0, unit: 'V', ratio: null, when: 'in use', hold: true,
                   level: row.room ? 'warn' : 'ok',
                   words: row.room ? 'The ' + srcN + ' is set to ' + fmtV(set_mA) + ' mA, but the ' + nm + ' passes only ' + fmtV(ia * 1000) + ' mA with the whole ' +
                     fmtV(row.vfeed - vk) + ' V feed across it. The ' + srcN + ' runs out of volts, and the stage runs at ' + fmtV(ia * 1000) + ' mA.' : null });
      }
      var c = s.couple, cm = c && reg[c.use], cc = cm ? refOf(cm, 'c_uF') : null;
      if (cc) {
        var von = s.feed ? onV(s.feed) : null;
        var cn = Ds.isPara(c) ? 'parafeed capacitor' : 'coupling capacitor';
        if (von != null) add('couple' + i, cc, cn, 'volts', von, ratingOf(c, cm, cc, 'V', parts), 'V', 'at switch-on', function (lv, r) { return lv === 'ok' ? null : fmtV(von) + ' V at switch-on on a ' + fmtV(r) + ' V ' + cn + '.'; });
      }
    });
    // supplies
    (o.supplies || []).forEach(function (x) {
      var m = x.use && reg[x.use], R = tree[x.id]; if (!m || !R) return;
      var p = Ms.paramsFor(m, x.params || {}), k = m.model && m.model.kind, key = 'supply:' + x.id;
      if (k === 'rectifier-ladder' && R.sim) {
        var S = R.sim, nol = Math.abs(S.noLoad || (R.hv && R.hv.v) || 0);
        (S.nodes || []).forEach(function (nd, j) {
          var ref = refOf(m, 'c' + (j + 1) + '_uF'), use = Math.abs(nd.dc) + Math.abs(nd.rip_pk || 0), rt = ratingOf(x, m, ref, 'V', parts);
          var on = nol >= use, v = Math.max(nol, use);
          add(key, ref, 'capacitor ' + ref, 'volts', v, rt, 'V', on ? 'at switch-on' : 'in use', function (lv, r) { return lv === 'ok' ? null : fmtV(v) + ' V ' + (on ? 'at switch-on' : 'in use') + ' on a ' + fmtV(r) + ' V capacitor (' + ref + ').'; });
        });
        (S.series || []).forEach(function (sr, j) {
          if (sr.kind === 'choke') {
            var lr = refOf(m, 'l' + (j + 1) + '_h'), mA = sr.i_dc * 1000;
            add(key, lr, 'choke ' + lr, 'current', mA, ratingOf(x, m, lr, 'mA', parts), 'mA', 'in use', function (lv, r) { return lv === 'ok' ? null : 'Choke ' + lr + ' carries ' + Math.round(mA) + ' mA' + (lv === 'fail' ? ' and saturates: its rating is ' : ', over its ') + fmtV(r) + ' mA' + (lv === 'fail' ? '.' : ' rating.'); });
          } else {
            var rr = refOf(m, 'r' + (j + 1) + '_ohm'), w = sr.heat_w;
            add(key, rr, 'resistor ' + rr, 'heat', w, ratingOf(x, m, rr, 'W', parts), 'W', 'in use', function (lv, r) { return lv === 'ok' ? null : 'Resistor ' + rr + ' ' + (lv === 'fail' ? 'smokes: ' : 'burns ') + fmtW(w) + ' W in a ' + fmtW(r) + ' W part.'; });
          }
        });
        var tr = refOf(m, 'v_ac_rms');
        if (S.winding) add(key, tr, 'winding', 'current', S.winding.i_rms * 1000, ratingOf(x, m, tr, 'mA', parts), 'mA', 'in use', function (lv, r) { return lv === 'ok' ? null : 'The winding carries ' + Math.round(S.winding.i_rms * 1000) + ' mA rms, over its ' + fmtV(r) + ' mA.'; });
        var vr = refOf(m, 'rect'), RR = null; try { RR = Ms.rectOf(p.rect); } catch (e) { RR = null; }
        if (S.rect && S.rect.i_pk != null) add(key, vr, 'rectifier', 'peak', S.rect.i_pk * 1000, RR && RR.i_peak_max ? { value: RR.i_peak_max * 1000, how: 'sheet' } : null, 'mA', 'in use', function (lv, r) { return lv === 'ok' ? null : 'The rectifier\'s peak current, ' + Math.round(S.rect.i_pk * 1000) + ' mA, is over the ' + fmtV(r) + ' mA its sheet allows.'; });
        var piv = (p.wave === 'bridge' ? 1 : 2) * Math.abs(S.vpk || 0);
        if (S.vpk) add(key, vr, 'rectifier', 'piv', piv, RR && RR.piv_max ? { value: RR.piv_max, how: 'sheet' } : null, 'V', 'in use', function (lv, r) { return lv === 'ok' ? null : 'The rectifier sees ' + fmtV(piv) + ' V in reverse, over the ' + fmtV(r) + ' V its sheet allows.'; });
        if (RR && RR.c_in_max) add(key, refOf(m, 'c1_uF'), 'first capacitor', 'cin', Number(p.c1_uF), { value: RR.c_in_max, how: 'sheet' }, 'µF', 'at switch-on', function (lv, r) { return lv === 'ok' ? null : 'C1 of ' + fmtV(Number(p.c1_uF)) + ' µF is over the ' + fmtV(r) + ' µF the rectifier\'s sheet allows.'; });
      }
      if (k === 'rc-decouple') {
        // one dropper per copy of the supply: its own current through its own resistance
        var rd = refOf(m, 'r_ohm'), cd = refOf(m, 'c_uF'), idr = ((R.drawn_mA || 0) + (R.bleed_mA || 0)) / 1000, wd = idr * idr * Number(p.r_ohm), vin = x.from ? onV(x.from) : null, vuse = Math.abs(R.v || 0);
        if (p.l_h) { var idc = idr * 1000; add(key, rd, 'choke', 'current', idc, ratingOf(x, m, rd, 'mA', parts), 'mA', 'in use', function (lv, r) { return lv === 'ok' ? null : 'The ' + (x.rail || 'feed') + ' choke carries ' + Math.round(idc) + ' mA' + (lv === 'fail' ? ' and saturates: its rating is ' : ', over its ') + fmtV(r) + ' mA' + (lv === 'fail' ? '.' : ' rating.'); }); }
        else add(key, rd, 'dropper', 'heat', wd, ratingOf(x, m, rd, 'W', parts), 'W', 'in use', function (lv, r) { return lv === 'ok' ? null : 'The ' + fmtOhm(p.r_ohm) + ' dropper ' + (lv === 'fail' ? 'smokes: ' : 'burns ') + fmtW(wd) + ' W in a ' + fmtW(r) + ' W part.'; });
        var vcd = Math.max(vin || 0, vuse), onc = (vin || 0) >= vuse;
        add(key, cd, 'decoupling capacitor', 'volts', vcd, ratingOf(x, m, cd, 'V', parts), 'V', onc ? 'at switch-on' : 'in use', function (lv, r) { return lv === 'ok' ? null : fmtV(vcd) + ' V ' + (onc ? 'at switch-on' : 'in use') + ' on a ' + fmtV(r) + ' V decoupling capacitor.'; });
      }
      var margin = R.fil ? R.fil.margin_v : R.margin_v;
      if (margin != null) out.push({ key: key, ref: null, role: m.short || m.name, q: 'margin', value: margin, rating: 0, unit: 'V', ratio: null, when: 'in use',
        level: margin < 0 ? 'warn' : 'ok', words: margin < 0 ? 'The ' + (m.short || m.name) + ' has ' + fmtW(-margin) + ' V too little at the trough.' : null });
    });
    return out;
  }
  function isDH(t) { return !!t && /directly heated/i.test(t.kind || '') && !/indirectly/i.test(t.kind || ''); }
  /* Which of a stage's feeds a supply module serves: a plate supply the stage's feed, a filament regulator its
     filament, a DC heater supply an indirectly heated valve's heater, a negative supply a fixed bias. */
  function feedField(m) {
    if (m.kind === 'filament') return m.model && m.model.kind === 'dc-heater' ? 'heater' : 'filament';
    return polarity(m) < 0 ? 'bias' : 'feed';
  }
  function feedable(s, field, tubes) {
    if (!s.tube) return false;
    var t = tubes[s.tube];
    if (field === 'filament') return isDH(t);
    if (field === 'heater') return !!t && !isDH(t);
    if (field === 'bias') return !!(s.bias && s.bias.use === 'fixed-bias');
    return true;
  }
  // E19: can stage i's plate load hang from a tap on the next stage's transformer? Only when the next stage has one
  function tapFits(rec, i, reg) { var nx = rec.stages[i + 1], m = nx && nx.tube && nx.load && reg[nx.load.use]; return !!(m && m.model && m.model.load === 'transformer' && m.model.tap); }   // an output transformer has one; an interstage does not
  function getFeed(s, field) { return field === 'feed' ? s.feed : s[field] && s[field].feed; }
  // the stages a supply feeds, and the ones it could
  function feedsOf(rec, id, reg, tubes) {
    var x = (rec.supplies || []).filter(function (q) { return q.id === id; })[0], m = x && reg[x.use]; if (!m) return null;
    var field = feedField(m), out = { field: field, on: [], could: [] };
    (rec.stages || []).forEach(function (s, i) {
      if (!feedable(s, field, tubes) || (m.model.kind === 'output-tap' && !tapFits(rec, i, reg))) return;
      out.could.push(i); if (getFeed(s, field) === id) out.on.push(i);
    });
    return out;
  }
  function setFeed(rec, id, si, on, reg, tubes) {
    var o = clone(rec), x = (o.supplies || []).filter(function (q) { return q.id === id; })[0], m = x && reg[x.use]; if (!m) return o;
    var field = feedField(m), s = o.stages[si];
    if (!s || !feedable(s, field, tubes)) return o;
    if (on) { if (field === 'feed') s.feed = id; else { s[field] = s[field] || {}; s[field].feed = id; } }
    else if (getFeed(s, field) === id) {
      if (field === 'feed') delete s.feed;
      else { delete s[field].feed; if (field !== 'bias' && !Object.keys(s[field]).length) delete s[field]; }
    }
    return o;
  }
  function freeId(rec, base) { var ids = (rec.supplies || []).map(function (q) { return q.id; }), id = base, k = 2; while (ids.indexOf(id) >= 0) id = base + '-' + k++; return id; }
  function addSupply(rec, m, o) {
    rec.supplies = rec.supplies || [];
    var x = { id: freeId(rec, o.id), rail: o.rail, use: m.id, params: Ms.paramsFor(m, o.params || {}), per: o.per || 'amp', box: o.box || 'amplifier' };
    if (o.from) x.from = o.from;
    rec.supplies.push(x);
    return x;
  }
  function lastTube(rec) { for (var i = (rec.stages || []).length - 1; i >= 0; i--) if (rec.stages[i].tube) return i; return -1; }
  function firstTube(rec) { for (var i = 0; i < (rec.stages || []).length; i++) if (rec.stages[i].tube) return i; return -1; }

  /* E30: a pentode put in a stage as its own sheet's amplifier table runs it: the row for the plate supply nearest 300 V, its
     plate and cathode resistors, and the point the bench finds for them. False where no pentode's sheet has such a table. */
  function pentodeDriver(o, i, tubes) {
    var t = Object.keys(tubes).sort().map(function (k) { return tubes[k]; }).filter(function (q) { return q.model && q.model.law === 'pentode' && ((q.datasheet || {}).stages || []).length; })[0]; if (!t) return false;
    var r = t.datasheet.stages.slice().sort(function (a, b) { return Math.abs(a.vb - 300) - Math.abs(b.vb - 300) || a.rl - b.rl; })[0], dc = B.pentodeStageDC(t.model, r), s = o.stages[i];
    s.tube = t.id; s.va_v = Math.round(dc.va); s.ia_mA = sig(dc.ia * 1000, 3); s.vg2_v = Math.round(dc.vg2); delete s.parallel;
    s.bias = { use: 'cathode-rc', params: { r_ohm: r.rk, c_uF: 100 } }; s.load = { use: 'resistor-load', params: { r_ohm: r.rl } };
    return true;
  }
  /* The parts that hold a stage's screen where it is: a resistor for the screen's own current from the stage's supply (what the
     stage needs, where it has none yet), and either a capacitor that lets go a decade under the band or a reference with 5 mA
     and a little more to itself. */
  function screenParts(s, m, tubes, o) {
    var t = tubes[s.tube], M = assignTo({}, t.model, { vg2: s.vg2_v || t.model.vg2 }), vg = B.gridFor(M, s.va_v, s.ia_mA / 1000) || -1, ig2 = B.screenCurrent(M, vg), lp = (s.load && s.load.params) || {};
    var fd = s.feed ? (o.supplies || []).filter(function (x) { return x.id === s.feed; })[0] : null, vF = fd && fd.v > 0 ? fd.v : s.va_v + s.ia_mA / 1000 * (lp.r_ohm || 0) + Math.abs(vg), left = vF - M.vg2 - Math.abs(vg);
    if (m.model.screen === 'ref') { var top = [150, 105, 90, 75].filter(function (v) { return v <= Math.max(75, M.vg2); })[0]; return Ms.paramsFor(m, { v_ref: top, r_ohm: e12(Math.max(1000, (vF - top) / (ig2 + 0.007))) }); }
    return Ms.paramsFor(m, { r_ohm: e12(Math.max(1000, left / ig2)), c_uF: 1 });
  }
  /* A chain built round one module (SPEC 2.2, "Use in a new chain"): the module goes where its kind belongs in a
     chain the blank start made (an output stage and its driver). A supply feeds what it can: a rectifier supply
     every valve, a dropper or a regulator the stages in front of the output (hung off a rectifier supply, added
     if there is none), a filament or heater supply each valve of its kind, a negative supply a fixed bias.
     Returns { rec, slot (the key to open), ask (a supply's id, so the page asks which stages it feeds) } or { error }. */
  function place(rec, use, reg, tubes) {
    var m = reg[use], o = clone(rec); if (!m) return { error: 'no module called ' + use };
    var L = lastTube(o), F = firstTube(o), dr = F < L ? F : -1;
    if (L < 0) return { error: 'there is no valve stage to put it in' };
    if (m.kind === 'input') { o.input = { use: use, params: Ms.paramsFor(m, {}) }; return { rec: o, slot: 'input' }; }
    if (m.kind === 'bias') { o = rebias(swap(o, 'bias' + L, use, reg), L, tubes); return { rec: o, slot: 'stage' + L }; }
    if (m.kind === 'screen') {
      // E30: on the pentode this chain has; one with triodes only gets a pentode for its driver
      var pi = -1; o.stages.forEach(function (s, i) { if (pi < 0 && s.tube && tubes[s.tube] && tubes[s.tube].model && tubes[s.tube].model.law === 'pentode') pi = i; });
      if (pi < 0) { if (dr < 0) return { error: 'a ' + (m.short || m.name) + ' feeds a pentode in front of the output: this chain has no stage there' }; if (!pentodeDriver(o, dr, tubes)) return { error: 'no pentode here has a sheet that says how to run it as a driver' }; pi = dr; }
      o.stages[pi].screen = { use: use, params: screenParts(o.stages[pi], m, tubes, o), edited: true };
      return { rec: o, slot: 'screen' + pi };
    }
    if (m.kind === 'plate-load') {
      var at = dr >= 0 ? dr : L;
      if (at === L && o.load && o.load.ohms < 1000) return { error: 'a ' + (m.short || m.name) + ' needs a stage in front of the output: it cannot drive ' + o.load.ohms + ' Ω' };
      o.stages[at].load = { use: use, params: Ms.paramsFor(m, {}) }; o.stages[at].load.edited = true;
      return { rec: o, slot: 'load' + at };
    }
    if (m.kind === 'coupling') {
      if (use === 'output-transformer') return { rec: o, slot: 'load' + L };
      if (m.model.kind === 'parafeed') {
        // E25: at the output. A transformer that was the plate load moves behind a capacitor that suits it, and a choke takes the current
        var q = o.stages[L], was = q.load && reg[q.load.use], ps = Ms.paramsFor(m, {}), wp = was && was.model.load === 'transformer' ? Ms.paramsFor(was, q.load.params || {}) : null;
        if (wp) { ['ratio', 'rp_ohm', 'rs_ohm', 'lp_h', 'taps', 'tap'].forEach(function (k) { if (wp[k] != null) ps[k] = wp[k]; }); q.load = { use: 'choke-load', params: Ms.paramsFor(reg['choke-load'], {}), edited: true }; }
        ps.c_uF = (paraAdvice(q, ps, o.load && o.load.ohms, tubes) || {}).uF || ps.c_uF;
        q.couple = { use: use, params: ps, edited: true };
        return { rec: o, slot: 'couple' + L };
      }
      if (dr < 0) return { error: 'a ' + (m.short || m.name) + ' joins two stages: this chain has one' };
      if (use === 'capacitor-coupling') return { rec: o, slot: 'load' + dr };
      if (m.model.kind === 'direct') {
        // E18: the plate on the next grid: its valve needs a cathode resistor to ride up on, sized for the plate's voltage
        o.stages[dr].couple = { use: use, params: {}, edited: true };
        var nb = o.stages[dr + 1]; if (nb && nb.tube && nb.bias && nb.bias.use === 'fixed-bias') o = swap(o, 'bias' + (dr + 1), 'cathode-rc', reg);
        return { rec: rebias(o, dr + 1, tubes), slot: 'load' + dr };
      }
      // an interstage transformer is the driver's plate load and couples to the output's grid itself
      o.stages[dr].load = { use: use, params: Ms.paramsFor(m, {}), edited: true }; delete o.stages[dr].couple; delete o.stages[L].rin_ohm;
      return { rec: o, slot: 'load' + dr };
    }
    if (m.kind === 'buffer' && followable(o) === L) {
      followLast(o, L, { label: 'Follower', use: use, params: Ms.paramsFor(m, {}) });
      return { rec: o, slot: 'stage' + (L + 1) };
    }
    if (m.kind === 'buffer') {
      var rg = dr >= 0 && o.stages[dr].couple && o.stages[dr].couple.params ? o.stages[dr].couple.params.rg_ohm : 470000;
      o.stages.splice(L, 0, { label: 'Follower', use: use, params: Ms.paramsFor(m, {}), rin_ohm: rg || 470000 });
      return { rec: o, slot: 'stage' + L };
    }
    if (['supply', 'regulator', 'filament'].indexOf(m.kind) < 0) return { error: 'the bench has no place for a ' + m.kind + ' module' };
    var field = feedField(m), name = function (i) { return o.stages[i].label || 'Stage ' + (i + 1); }, x;
    if (field === 'filament' || field === 'heater') {
      var which = o.stages.map(function (s, i) { return feedable(s, field, tubes) ? i : -1; }).filter(function (i) { return i >= 0; });
      if (!which.length) return { error: 'no valve in this chain has ' + (field === 'filament' ? 'a directly heated filament' : 'an indirectly heated cathode') + ' for a ' + (m.short || m.name) };
      var t0 = tubes[o.stages[which[0]].tube], fl = t0.filament || {}, p = {};
      if (field === 'filament') { if (fl.a) p.a = fl.a; if (fl.v) p.filament_v = fl.v; }
      else { var amps = which.reduce(function (a, i) { return a + ((tubes[o.stages[i].tube].filament || {}).a || 0); }, 0) * channels(o); if (fl.v) p.v_out = fl.v; if (amps) p.a = sig(amps, 2); }
      x = addSupply(o, m, { id: field === 'filament' ? 'fil' : 'heaters', rail: which.map(function (i) { return short(tubes[o.stages[i].tube].name); }).join(', ') + (field === 'filament' ? ' filaments' : ' heaters'),
        per: field === 'filament' ? 'valve' : 'amp', box: field === 'filament' ? 'amplifier' : 'power box', params: p });
      which.forEach(function (i) { o = setFeed(o, x.id, i, true, reg, tubes); });
      return { rec: o, slot: 'supply:' + x.id, ask: x.id };
    }
    if (field === 'bias') {
      if (!o.stages[L].bias || o.stages[L].bias.use !== 'fixed-bias') o = rebias(swap(o, 'bias' + L, 'fixed-bias', reg), L, tubes);
      x = addSupply(o, m, { id: 'bias', rail: 'Bias', per: 'amp', box: 'power box' });
      o = setFeed(o, x.id, L, true, reg, tubes);
      return { rec: o, slot: 'supply:' + x.id, ask: x.id };
    }
    if (m.model.kind === 'output-tap' && !(L > 0 && o.stages[L - 1].tube && tapFits(o, L - 1, reg))) return { error: 'the tap feeds a driver in front of a transformer-coupled output stage' };
    // a plate supply: a rectifier supply stands alone; a dropper or a regulator hangs off one
    var hangs = (m.ports || []).some(function (q) { return q.kind === 'dc-in'; }), from = null;
    if (hangs) {
      var base = (o.supplies || []).filter(function (q) { var b = q.use && reg[q.use]; return b && b.model && b.model.kind === 'rectifier-ladder' && polarity(b) > 0; })[0];
      if (!base && reg['bplus-supply']) { base = addSupply(o, reg['bplus-supply'], { id: 'bplus', rail: 'B+', per: 'amp', box: 'power box' }); o = setFeed(o, base.id, L, true, reg, tubes); }
      from = base ? base.id : null;
    }
    if (m.model.kind === 'output-tap') {   // E19: only the stage in front of the transformer hangs from its tap
      x = addSupply(o, m, { id: 'tap', rail: 'Output transformer\'s tap', per: 'channel', box: 'amplifier', from: from });
      return { rec: setFeed(o, x.id, L - 1, true, reg, tubes), slot: 'supply:' + x.id, ask: x.id };
    }
    x = addSupply(o, m, { id: hangs ? 'feed' : 'bplus', rail: hangs ? (dr >= 0 ? name(dr) : name(L)) + ' feed' : 'B+', per: hangs ? 'channel' : 'amp', box: hangs ? 'amplifier' : 'power box', from: from });
    o.stages.forEach(function (s, i) { if (s.tube && (!hangs || i !== L || dr < 0)) o = setFeed(o, x.id, i, true, reg, tubes); });
    return { rec: o, slot: 'supply:' + x.id, ask: x.id };
  }

  /* A small valve on its own: a line stage with a resistor load of three times its plate resistance, into the next
     amplifier's 47 kΩ, at the data sheet's own operating point. */
  function lineStage(t, reg) {
    var pt = restPoint(t), ia = pt.ia_mA / 1000, s = slopesAt(t, pt.va, ia);
    return {
      format: 2, from: null, name: 'New ' + short(t.name) + ' line stage', type: 'preamp', channels: 2,
      input: { use: 'input-volume', params: Ms.paramsFor(reg['input-volume'] || { params: [] }, {}) },
      load: { ohms: 47000 },
      stages: [{ label: 'Gain stage', tube: t.id, va_v: pt.va, ia_mA: pt.ia_mA,
        bias: { use: 'cathode-rc', params: { r_ohm: s ? sig(Math.abs(s.vg) / ia) : 1000, c_uF: 100 } },
        load: { use: 'resistor-load', params: { r_ohm: e12(3 * (s ? s.ra : 10000)) } } }]
    };
  }

  // ------------------------------------------------------------------ evaluation and the figures compared
  function hasSupplies(rec) { return (rec.supplies || []).some(function (x) { return x.use; }); }
  // opts.drawn: the supplies carry what the stages draw, not a record's own mA (the Workshop's builds, after E13);
  // opts.sourceOhms: the source's own output resistance, which grid current loads (E16)
  function evaluate(rec, env, level, opts) {
    var n = Ds.normalize(rec), ch = Ds.toChain(n, env.tubes, { sourceOhms: opts && opts.sourceOhms }), r = B.evaluate(ch);
    var zl = ch.load.ohms, vout = level.unit === 'W' ? Math.sqrt(level.value * zl) : level.value,
      dl = B.distortionAt(ch, vout, opts && opts.samples || 128, { vinPk: r.maxIn.vinPk, voutPk: r.maxOut.vrms * Math.SQRT2 });
    var tree = null;
    // any supply, a stated rail too: with no model its hum is not known, but what each mV of its ripple gives is
    if ((rec.supplies || []).length) { try { tree = Ms.supplyTree(n, { tubes: env.tubes, drawn: !!(opts && opts.drawn) }); } catch (e) { tree = { error: e.message }; } }
    return { n: n, chain: ch, res: r, dl: dl, tree: tree };
  }
  /* The figures a comparison shows, each with how a difference reads: in dB (gain, distortion, hum), as a
     share (power, impedance, corner) or plainly (volts, milliamps, watts of heat). */
  function figures(e) {
    var r = e.res, dl = e.dl, T = e.tree && !e.tree.error ? e.tree : null;
    var out = [
      { id: 'gain', label: 'gain', v: r.gainDb, unit: 'dB', how: 'abs' },
      e.n && e.n.type === 'preamp' ? { id: 'vout', label: 'most before clipping', v: r.maxOut.vrms, unit: 'V rms', how: 'rel' }
                                   : { id: 'power', label: 'most before clipping', v: r.maxOut.p, unit: 'W', how: 'rel' },
      { id: 'thd', label: 'THD at the level', v: dl.thd, unit: '%', how: 'db' },
      { id: 'h2', label: 'second harmonic', v: dl.h2, unit: '%', how: 'db' },
      { id: 'zout', label: 'output impedance', v: r.zout, unit: 'Ω', how: 'rel' },
      { id: 'lf', label: 'low −3 dB', v: r.lf || null, unit: 'Hz', how: 'rel' },
      { id: 'hf', label: 'high −3 dB (valves)', v: r.hf || null, unit: 'Hz', how: 'rel' },
      { id: 'current', label: 'current per channel', v: r.current * 1000, unit: 'mA', how: 'abs' }
    ];
    if (T) {
      if (T.hum && T.hum.total_rms != null) out.push({ id: 'hum', label: 'hum at the output', v: T.hum.missing || (T.hum.filament && T.hum.filament.unknown.length) ? null : T.hum.total_rms, unit: 'V', how: 'db' });
      // a supply with no ripple model: what each mV of ripple on it gives at the output, so two builds still compare
      if (T.hum && T.hum.missing && T.hum.per_mv > 0) out.push({ id: 'hum_mv', label: 'hum for each mV of supply ripple', v: T.hum.per_mv, unit: 'V', how: 'db' });
      // E12: the filament regulators' own noise, where a stage has a modelled filament supply
      if (T.hum && T.hum.filament && T.hum.filament.rows.some(function (r) { return r.kind !== 'ac' && r.kind !== 'crc'; })) out.push({ id: 'noise', label: 'filament noise at the output', v: T.hum.noise_rms, unit: 'V', how: 'db' });
      if (T.highest && T.highest.v != null) out.push({ id: 'highest', label: 'highest voltage', v: Math.abs(T.highest.v), unit: 'V', how: 'abs' });
      if (T.heat) out.push({ id: 'heat', label: 'heat', v: T.heat.total_w, unit: 'W', how: 'abs' });
    }
    return out;
  }
  // b against a, in the way the figure reads; null when either is missing
  function difference(a, b, how) {
    if (a == null || b == null || !isFinite(a) || !isFinite(b)) return null;
    if (how === 'db') return a > 0 && b > 0 ? 20 * Math.log10(b / a) : null;
    if (how === 'rel') return a ? (b - a) / Math.abs(a) : null;
    return b - a;
  }

  // ------------------------------------------------------------------ the parts list, by module
  // how many valves a slot serves: one per channel for a stage's own slot, or every valve a supply feeds
  function valvesFor(rec, u) {
    var ch = channels(rec);
    if (u.stage != null || u.where === 'input') return ch;
    if (u.supply == null) return ch;
    var n = 0;
    (rec.stages || []).forEach(function (s) {
      var fed = [s.feed, s.filament && s.filament.feed, s.heater && s.heater.feed, s.bias && s.bias.feed].indexOf(u.supply) >= 0 ||
                Object.keys(s.feeds || {}).some(function (k) { return s.feeds[k] === u.supply; });
      if (fed && s.tube) n++;
    });
    return n * ch;
  }
  function count(per, ch, valves) { return per === 'amp' ? 1 : per === 'valve' ? valves : ch; }
  /* Each module's lines (Modules.bom) times its rule: per stage and per channel once a channel, per valve for each
     valve it serves, per amp once. A slot's part names its first line; slot.parts names lines by their ref; a
     part that serves both channels (slot.part_channels) is counted once for them. The valves come first, and any
     part the record names that no line carries is kept at the end, so nothing the author listed is lost. */
  function partsList(rec, env) {
    var reg = env.modules, ch = channels(rec), groups = [], named = {};
    var listed = (rec.parts || []).map(function (p) { return p.part; });
    var valves = { use: null, name: 'Valves', where: '', lines: [] };
    B.bottles(rec.stages, env.tubes).forEach(function (b) {
      var t = env.tubes[b.tube], part = (rec.parts || []).filter(function (p) { var x = env.parts && env.parts[p.part]; return x && x.tube === b.tube; })[0];
      var ls = b.stages.map(function (i) { return rec.stages[i].label || ''; }).filter(Boolean), role = ls.map(function (l, i) { return i ? l.charAt(0).toLowerCase() + l.slice(1) : l; }).join(' and ');
      valves.lines.push({ ref: ls.join(', '), role: (role ? role + ' valve' : 'valve') + (b.half ? ', one half used' : ''), part: part ? part.part : null, spec: t.other_half ? short(t.name).replace(/-\d$/, '') : short(t.name), qty: ch * b.n, per: 'channel' });
    });
    if (valves.lines.length) groups.push(valves);
    Ds.modulesUsed(rec).forEach(function (u) {
      var m = reg[u.use]; if (!m) return;
      var p = Ms.paramsFor(m, u.slot.params), nv = valvesFor(rec, u), rows = [];
      Ms.bom(m, p).forEach(function (b, k) {
        if (m.model.load === 'srpp' && b.ref === 'V2') return;   // the valve on top is among the valves already
        var part = (u.slot.parts && u.slot.parts[b.ref]) || (k === 0 && u.slot.part) || b.part || null;
        var q = (b.qty == null || !isFinite(b.qty) ? 1 : b.qty) * count(b.per, ch, nv);
        if (u.slot.part_channels > 1 && part && part === u.slot.part && b.per !== 'amp' && b.per !== 'valve') q = Math.ceil(q / u.slot.part_channels);
        var same = part && rows.filter(function (r) { return r.part === part; })[0];
        if (same) { same.qty += q; same.ref += ', ' + b.ref; return; }
        rows.push({ ref: b.ref, role: b.role, part: part, spec: b.spec, qty: q, per: b.per });
      });
      groups.push({ use: u.use, name: m.name, where: u.where, edited: !!u.slot.edited, lines: rows });
    });
    groups.forEach(function (g) { g.lines.forEach(function (l) { if (l.part) named[l.part] = true; }); });
    var rest = (rec.parts || []).filter(function (p) { return !named[p.part]; });
    if (rest.length) groups.push({ use: null, name: 'Also named in the design record', where: '', lines: rest.map(function (p) { return { ref: '', role: p.role, part: p.part, spec: null, qty: p.qty || null, per: null }; }) });
    groups.forEach(function (g) {
      g.lines.forEach(function (l) {
        var x = l.part && env.parts ? env.parts[l.part] : null;
        l.status = !l.part ? 'to choose' : g.edited ? 'to check' : x && x.status !== 'checked' ? (x.status === 'to_check' ? 'to check' : x.status) : 'chosen';
        l.listed = !!(l.part && listed.indexOf(l.part) >= 0);
      });
    });
    return groups;
  }
  function csv(groups, env) {
    var q = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var rows = [['module', 'where', 'ref', 'role', 'part', 'part name', 'spec', 'qty', 'per', 'status']];
    groups.forEach(function (g) {
      g.lines.forEach(function (l) {
        var x = l.part && env && env.parts ? env.parts[l.part] : null;
        rows.push([g.name, g.where, l.ref, l.role, l.part || '', x ? x.name : '', l.spec || '', l.qty == null ? '' : l.qty, l.per || '', l.status]);
      });
    });
    return rows.map(function (r) { return r.map(q).join(','); }).join('\n') + '\n';
  }

  // ------------------------------------------------------------------ export
  function slug(s) { return String(s || 'setup').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'setup'; }
  function strip(o) {
    if (Array.isArray(o)) return o.map(strip);
    if (!o || typeof o !== 'object') return o;
    var x = {}; Object.keys(o).forEach(function (k) { if (BENCH_ONLY.indexOf(k) < 0) x[k] = strip(o[k]); });
    return x;
  }
  // a format 2 record of the circuit as it stands, marked a draft and naming the design it came from
  function exportRecord(rec, name, date) {
    var o = { format: 2, id: slug(name), name: name, status: 'draft', date: date };
    if (rec.from) o.derived_from = rec.from;
    CIRCUIT.forEach(function (k) { if (k !== 'name' && rec[k] != null) o[k] = strip(clone(rec[k])); });
    return o;
  }
  // a record read back in: its circuit, checked by the same rules the build uses
  function importRecord(d, env) {
    if (!d || d.format !== 2 || !Array.isArray(d.stages) || !d.stages.length || !d.load) return { errors: ['not a format 2 design record with stages and a load'] };
    var errors = Ms.validateDesign(d, { modules: env.modules, tubes: env.tubes, parts: env.parts });
    if (errors.length) return { errors: errors };
    var rec = { format: 2, from: null };
    CIRCUIT.forEach(function (k) { if (d[k] != null) rec[k] = clone(d[k]); });
    if (!rec.name) rec.name = d.id || 'Imported';
    try { var ch = Ds.toChain(rec, env.tubes, {}); B.evaluate(ch); } catch (e) { return { errors: ['the bench cannot run it: ' + e.message] }; }
    return { rec: rec, errors: [] };
  }

  // ------------------------------------------------------------------ the blank start
  function fitPoint(t) { var pts = (t.datasheet && t.datasheet.points) || []; return pts.filter(function (p) { return p.use === 'fit' && p.va && p.ia_mA; })[0] || pts.filter(function (p) { return p.va && p.ia_mA; })[0] || null; }
  /* Where a new stage starts: a row of the data sheet that the model can bias (some sheets fit their model at the
     zero-bias curve, which no bias holds), the fitting row first, then the highest plate voltage. Where that row leaves the
     plate under a fifth of its rating (the low end of traced curves) or past the whole of it, the sheet's own characteristic row, which gives its
     slopes, and else the row that works the plate hardest within nine tenths; a sheet whose only row is past it (the
     6AQ5-A as a triode) gives its voltage, at four fifths of the rating. */
  function restPoint(t) {
    if (!t || !t.model) return null;
    var pts = ((t.datasheet && t.datasheet.points) || []).filter(function (p) {
      if (!p.va || !p.ia_mA) return false;
      var vg = B.gridFor(t.model, p.va, p.ia_mA / 1000); return vg != null && vg < -0.5;
    });
    var lim = (t.limits || {}).pa_w, w = function (p) { return p.va * p.ia_mA / 1000; }, fit = pts.filter(function (p) { return p.use === 'fit'; });
    // samples traced off a chart are no one's operating point: the sheet's own rows go first, even those held back from
    // the fit; with none, seven tenths of its voltage and of its plate rating, on the model: bias to swing over, and room
    // under both limits
    if (lim && fit.length && fit[0].derived && !fit.some(function (p) { return !p.derived; })) {
      var own = pts.filter(function (p) { return !p.derived && w(p) >= 0.4 * lim && w(p) <= 0.9 * lim; })[0], L = t.limits || {};
      if (own) return own;
      var v7 = 0.7 * Math.min(L.va_v || Infinity, (t.model.law !== 'pentode' && L.vg2_v) || Infinity), i7 = Math.min(0.7 * lim / v7, 0.7 * (L.ik_mA || L.ia_mA || Infinity) / 1000), g7 = isFinite(v7) ? B.gridFor(t.model, v7, i7) : null;
      if (g7 != null && g7 < -0.5) return { va: Math.round(v7), vg: sig(g7, 3), ia_mA: sig(i7 * 1000, 2), derived: true, from: 'seven tenths of its plate voltage and dissipation ratings' };
    }
    var one = fit[0] || pts.sort(function (a, b) { return b.va - a.va; })[0] || null;
    if (!one || !lim || (w(one) >= 0.2 * lim && w(one) <= 1.05 * lim)) return one;
    var fair = pts.filter(function (p) { return w(p) <= 0.9 * lim; }).sort(function (a, b) { return w(b) - w(a); });
    return fair.filter(function (p) { return p.gm_mAV && w(p) >= 0.2 * lim; })[0] || fair[0] || (w(one) > lim ? { va: one.va, ia_mA: sig(800 * lim / one.va, 2) } : one);
  }
  function modelled(t) { return !!restPoint(t); }
  // output valves: triodes rated for at least 5 W at the plate; drivers: the rest
  function outputValves(tubes) { return Object.keys(tubes).map(function (k) { return tubes[k]; }).filter(function (t) { return modelled(t) && (t.limits || {}).pa_w >= 5; }).sort(byName); }
  function driverValves(tubes) { return Object.keys(tubes).map(function (k) { return tubes[k]; }).filter(function (t) { return modelled(t) && (t.limits || {}).pa_w < 5 && (t.limits || {}).pa_w > 0.4; }).sort(byName); }
  function byName(a, b) { return short(a.name).localeCompare(short(b.name), 'en', { numeric: true }); }
  var E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2, 10];
  function e12(v) { var d = Math.pow(10, Math.floor(Math.log10(v))), x = v / d, best = E12[0]; E12.forEach(function (e) { if (Math.abs(Math.log(e / x)) < Math.abs(Math.log(best / x))) best = e; }); return sig(best * d, 2); }
  function slopesAt(t, va, ia) { var vg = B.gridFor(t.model, va, ia); return vg == null ? null : Object.assign({ vg: vg }, B.slopes(t.model, va, vg)); }
  /* E25: a stage's parafeed coupling (p: the module's params) by hand, from its valve's own resistance where it rests:
     { db, hz, f3 } of the bottom end with the capacitor it has, and uF, one on the E12 series that suits the transformer. */
  function paraAdvice(s, p, ohms, tubes) {
    var t = s && s.tube && stageTube(s, tubes), q = t && t.model && s.ia_mA > 0 ? slopesAt(t, s.va_v, s.ia_mA / 1000) : null; if (!q || !p.lp_h) return null;
    var c = Ds.parafeed(p), z = ohms > 0 ? B.par(c.rsh, ohms) : c.rsh; if (!(z > 0) || !isFinite(z)) return null;
    var rs = q.ra + c.rp, rl = c.ratio * c.ratio * (z + c.rs), uF = 1e6 * B.paraCap(rs, rl, c.lp);
    return Object.assign(B.paraFit(rs, rl, c.lp, c.c_uF * 1e-6), { uF: uF > 0 ? e12(uF) : null });
  }
  /* The primary an output valve sees: three times its plate resistance at the data sheet's own point, the usual
     start for a single-ended triode, rounded to the E12 series. Copper and inductance: typical of the class. */
  function primaryFor(t) { var pt = restPoint(t), s = slopesAt(t, pt.va, pt.ia_mA / 1000); return e12(3 * (s ? s.ra : 1500)); }
  var COPPER_NOTE = 'Primary and secondary copper and the primary inductance are typical for an output transformer of this size, not a part\'s data sheet.';
  function blank(t, o) {
    o = o || {};
    var z = o.ohms || 8, raa = o.raa || primaryFor(t), pt = restPoint(t), ia = pt.ia_mA / 1000, s = slopesAt(t, pt.va, ia);
    var load = o.load || 'output-transformer', p;
    if (load === 'output-transformer') p = { ratio: sig(Math.sqrt(raa / z), 3), rp_ohm: sig(0.04 * raa, 2), rs_ohm: sig(0.04 * z, 2), lp_h: Math.max(5, Math.round(raa / (2 * Math.PI * 15))) };
    var rec = {
      format: 2, from: null, name: 'New ' + short(t.name) + ' amplifier', type: z <= 16 ? 'power' : 'headphone', channels: 2,
      input: { use: o.input || 'input-volume', params: {} },
      load: { ohms: z },
      stages: [{ label: 'Output', tube: t.id, va_v: pt.va, ia_mA: pt.ia_mA,
        bias: { use: o.bias || 'cathode-rc', params: { r_ohm: s ? sig(Math.abs(s.vg) / ia) : 1000, c_uF: 220 } },
        load: { use: load, params: p || {}, assumed_note: p ? COPPER_NOTE : undefined } }]
    };
    if (!p) delete rec.stages[0].load.assumed_note;
    rec.input.params = Ms.paramsFor((o.modules || {})[rec.input.use] || { params: [] }, {});
    if (o.modules && o.modules[rec.stages[0].bias.use] && rec.stages[0].bias.use !== 'cathode-rc') rec.stages[0].bias.params = Ms.paramsFor(o.modules[rec.stages[0].bias.use], rec.stages[0].bias.params);
    if (!p && o.modules && o.modules[load]) rec.stages[0].load.params = Ms.paramsFor(o.modules[load], {});
    return rec;
  }
  // the sweep options for a stage of a record, as the operating-point map uses them
  function sweepOpts(chain, si, steps) {
    var cs = chain.stages[si];
    // the stage's own DC path (#20): the points it offers move under drive as the built stage's will
    return { R: cs.R, rk_ac: cs.rk_ac || 0, follower: cs.load.kind === 'cathode', pair: cs.pair ? { b: cs.pair.b, r2: cs.pair.r2, out: cs.pair.out, RL: cs.pair.RL } : null, steps: steps || 18, derate: 0.85, minBias: cs.small && cs.small.mu > 20 ? 0.5 : 1, dc: B.dcSpec(cs) };
  }
  /* The supply an output stage needs: its plate voltage, its cathode bias and the drop in the transformer's copper. */
  function plateSupply(rec, si) {
    var s = rec.stages[si], vg = 0;
    var bp = s.bias && s.bias.params; if (bp && bp.r_ohm && s.bias.use !== 'fixed-bias') vg = bp.r_ohm * s.ia_mA / 1000;
    var rp = (s.load && s.load.params && s.load.params.rp_ohm) || 0;
    return s.va_v + vg + rp * s.ia_mA / 1000;
  }
  /* Drivers for an output stage that needs need volts peak at its grid: each small valve with a resistor load of
     three times its plate resistance, swept over plate voltage and current (one plate voltage per step, so a page
     can spread it over frames). A point counts if it swings 1.25 times the need and its supply (plate, resistor
     drop and bias) is at most bmax; each valve offers its least distorting such point. Valves that reach full
     power from 2 V rms come first, then by distortion at the need. */
  function driverSearch(tubes, need, rg, steps, bmax) {
    bmax = bmax || Infinity;
    var list = driverValves(tubes).map(function (t) {
      var pt = restPoint(t), s = slopesAt(t, pt.va, pt.ia_mA / 1000); if (!s) return null;
      // a triode's plate resistor is three times its ra; a pentode's (E8) is its sheet's own amplifier row's
      var pent = t.model.law === 'pentode', R = pent ? (((t.datasheet || {}).stages || [])[0] || {}).rl || 100000 : e12(3 * s.ra), Rac = R * rg / (R + rg);
      return { t: t, R: R, Rac: Rac, sw: B.sweep(t, t.model, { R: Rac, rk_ac: 0, steps: steps || 9, derate: 0.85, refPower: need * need / (2 * Rac), minBias: s.mu > 20 ? 0.5 : 1, dc: { rp: R, rk: 'self' } }) };
    }).filter(Boolean);
    var i = 0, total = list.reduce(function (a, x) { return a + x.sw.total; }, 0), done = 0;
    return {
      total: total, done: function () { return done; },
      next: function () {
        while (i < list.length && !list[i].sw.next()) i++;
        done = Math.min(total, done + 1);
        return i < list.length;
      },
      result: function () {
        return list.map(function (x) {
          var vg2 = x.t.model.law === 'pentode' ? x.t.model.vg2 : 0;
          var ok = x.sw.candidates.filter(function (c) { return c.swing >= 1.25 * need && c.thdRef != null && Math.max(c.va + c.ia * x.R, vg2) + Math.abs(c.vg) <= bmax; });
          if (!ok.length) return null;
          var c = ok.sort(function (a, b) { return a.thdRef - b.thdRef; })[0], gain = c.mu * x.Rac / (x.Rac + c.ra);
          return { tube: x.t, R: x.R, c: c, gain: gain, thd: c.thdRef, supply: Math.max(c.va + c.ia * x.R, vg2) + Math.abs(c.vg), sens: need / gain / Math.SQRT2 };
        }).filter(Boolean).sort(function (a, b) { return (a.sens > 2) - (b.sens > 2) || a.thd - b.thd; });
      }
    };
  }
  // the output stage's grid leak: the valve's own limit for cathode bias where its sheet gives one
  function gridLeak(t) { return Math.min((t.limits || {}).rg_self_ohm || 220000, 470000); }
  function withDriver(rec, d, rg) {
    var o = clone(rec), c = d.c, out = o.stages[0];
    out.rin_ohm = rg;
    var drv = { label: 'Driver', tube: d.tube.id, va_v: Math.round(c.va), ia_mA: Math.round(c.ia * 1e4) / 10,
      bias: { use: 'cathode-rc', params: { r_ohm: sig(Math.abs(c.vg) / (c.ia + (c.ig2 || 0))), c_uF: 100 } },
      load: { use: 'resistor-load', params: { r_ohm: d.R } },
      couple: { use: 'capacitor-coupling', params: { c_uF: 0.22, rg_ohm: rg } } };
    // a pentode's screen: at its sheet's voltage, held by a bypass capacitor and fed through a resistor from the supply
    if (d.tube.model.law === 'pentode') {
      drv.vg2_v = d.tube.model.vg2;
      var left = (d.supply || 0) - Math.abs(c.vg) - drv.vg2_v, ig = c.ig2 || B.screenCurrent(d.tube.model, c.vg);
      drv.screen = left > 1 && ig > 0 ? { use: 'screen-rc', params: { r_ohm: e12(left / ig), c_uF: 1 }, note: 'Sized to bring the screen to its sheet\'s ' + drv.vg2_v + ' V from the ' + Math.round(d.supply) + ' V this stage needs.' }
        : { note: 'Screen at the sheet\'s ' + drv.vg2_v + ' V, from the driver\'s supply, bypassed to the cathode.' };
    }
    o.stages.unshift(drv);
    return o;
  }

  return {
    fromDesign: fromDesign, channels: channels, diff: diff, patch: patch, encode: encode, decode: decode, pack: pack, unpack: unpack,
    slots: slots, slotOf: slotOf, swapsFor: swapsFor, setParam: setParam, swap: swap, adopt: adopt, rebias: rebias, liftOf: liftOf, tapFits: tapFits, slopesAt: slopesAt, setValve: setValve, reScreen: reScreen,
    feedField: feedField, feedsOf: feedsOf, setFeed: setFeed, place: place, lineStage: lineStage, isDH: isDH,
    dcOf: dcOf, isFollower: isFollower, followable: followable, followLast: followLast, unfollow: unfollow, isPara: Ds.isPara, bottles: B.bottles, pairR: pairR, pairDrop: pairDrop, stagePoint: stagePoint, solvePoints: solvePoints, stress: stress, stageTube: stageTube,
    hasSupplies: hasSupplies, evaluate: evaluate, figures: figures, difference: difference,
    partsList: partsList, csv: csv, exportRecord: exportRecord, importRecord: importRecord, slug: slug,
    fitPoint: fitPoint, restPoint: restPoint, paraAdvice: paraAdvice, outputValves: outputValves, driverValves: driverValves, primaryFor: primaryFor, blank: blank,
    sweepOpts: sweepOpts, driverSearch: driverSearch, plateSupply: plateSupply, gridLeak: gridLeak, withDriver: withDriver, pentodeDriver: pentodeDriver, screenParts: screenParts, e12: e12, COPPER_NOTE: COPPER_NOTE
  };
});
