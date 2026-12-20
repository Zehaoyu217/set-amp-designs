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
      if (s.use && !s.tube) { out.push({ key: 'stage' + i, kind: 'follower', stage: i, name: name, slot: s }); return; }
      out.push({ key: 'stage' + i, kind: 'valve', stage: i, name: name, slot: null });
      if (s.bias) out.push({ key: 'bias' + i, kind: 'bias', stage: i, name: name, slot: s.bias });
      if (s.load) out.push({ key: 'load' + i, kind: 'load', stage: i, name: name, slot: s.load });
      if (s.couple) out.push({ key: 'couple' + i, kind: 'couple', stage: i, name: name, slot: s.couple });
    });
    out.push({ key: 'out', kind: 'out', name: 'Load', slot: null });
    (rec.supplies || []).forEach(function (x) { if (x.use) out.push({ key: 'supply:' + x.id, kind: 'supply', id: x.id, name: x.rail, slot: x }); });
    return out;
  }
  function slotOf(rec, key) { return slots(rec).filter(function (s) { return s.key === key; })[0] || null; }

  function portKinds(m) { return (m.ports || []).map(function (p) { return p.kind; }).sort().join(','); }
  function polarity(m) { return m.model && m.model.polarity === 'negative' ? -1 : 1; }
  /* What can take a module's place: the same kind with the same kinds of port, and for a supply the same
     polarity. A bias may become any bias (fixed bias too), as the SPEC's example for a cathode bias has it. */
  function swapsFor(reg, use) {
    var m = reg[use]; if (!m) return [];
    return Object.keys(reg).sort().map(function (id) { return reg[id]; }).filter(function (x) {
      if (x.id === m.id || x.kind !== m.kind) return false;
      if (m.kind === 'bias') return true;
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
  function swap(rec, key, use, reg) {
    var o = clone(rec), s = slotOf(o, key), m = reg[use]; if (!s || !s.slot || !m) return o;
    var old = s.slot.params || {}, carry = {}, keep = {};
    (m.params || []).forEach(function (q) { if (old[q.id] != null) carry[q.id] = old[q.id]; });
    // a value carried across stays as assumed as it was (a raw filter taken from a table, say)
    Object.keys(s.slot.assumed || {}).forEach(function (k) { if (carry[k] != null) keep[k] = s.slot.assumed[k]; });
    ['part', 'parts', 'part_channels', 'assumed', 'connection', 'copper_note', 'lp_note', 'assumed_note', 'note', 'notes'].forEach(function (k) { delete s.slot[k]; });
    s.slot.use = use; s.slot.params = Ms.paramsFor(m, carry); s.slot.edited = true;
    if (Object.keys(keep).length) s.slot.assumed = keep;
    return o;
  }
  // a new operating point; a cathode resistor (or the fixed bias) follows it, so the bias stays the one the bench uses
  function adopt(rec, si, c) {
    var o = clone(rec), s = o.stages[si];
    s.va_v = Math.round(c.va); s.ia_mA = Math.round(c.ia * 1e4) / 10;
    setBias(s, Math.abs(c.vg), c.ia + (c.ig2 || 0));   // a cathode resistor carries a pentode's screen current too
    return o;
  }
  function setBias(s, vg, ia) {
    var b = s.bias; if (!b || !b.use) return;
    var p = b.params = b.params || {};
    if (b.use === 'cathode-rc' || b.use === 'cathode-r') p.r_ohm = sig(vg / ia);
    else if (b.use === 'filament-bias' && p.filament_a) p.r_ohm = sig(vg / (ia + p.filament_a));
    else if (b.use === 'fixed-bias') p.v = -Math.round(vg * 10) / 10;
    else return;
    b.edited = true;
  }
  // the bias set again from the stage's own plate voltage and current (after a swap, or a new valve)
  function rebias(rec, si, tubes) {
    var o = clone(rec), s = o.stages[si], t = s && tubes[s.tube]; if (!t || !t.model) return o;
    var q = slopesAt(t, s.va_v, s.ia_mA / 1000); if (q) setBias(s, Math.abs(q.vg), s.ia_mA / 1000 + B.screenCurrent(t.model, q.vg));
    return o;
  }
  // a new valve in a stage: its data sheet's own operating point, and the bias to suit
  function setValve(rec, si, id, tubes) {
    var o = clone(rec), s = o.stages[si], t = tubes[id], pt = restPoint(t); if (!t) return o;
    s.tube = id; if (pt) { s.va_v = pt.va; s.ia_mA = pt.ia_mA; }
    return rebias(o, si, tubes);
  }

  // ------------------------------------------------------------------ supplies and what they feed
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
  function getFeed(s, field) { return field === 'feed' ? s.feed : s[field] && s[field].feed; }
  // the stages a supply feeds, and the ones it could
  function feedsOf(rec, id, reg, tubes) {
    var x = (rec.supplies || []).filter(function (q) { return q.id === id; })[0], m = x && reg[x.use]; if (!m) return null;
    var field = feedField(m), out = { field: field, on: [], could: [] };
    (rec.stages || []).forEach(function (s, i) {
      if (!feedable(s, field, tubes)) return;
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
    if (m.kind === 'plate-load') {
      var at = dr >= 0 ? dr : L;
      if (at === L && o.load && o.load.ohms < 1000) return { error: 'a ' + (m.short || m.name) + ' needs a stage in front of the output: it cannot drive ' + o.load.ohms + ' Ω' };
      o.stages[at].load = { use: use, params: Ms.paramsFor(m, {}) }; o.stages[at].load.edited = true;
      return { rec: o, slot: 'load' + at };
    }
    if (m.kind === 'coupling') {
      if (use === 'output-transformer') return { rec: o, slot: 'load' + L };
      if (dr < 0) return { error: 'a ' + (m.short || m.name) + ' joins two stages: this chain has one' };
      if (use === 'capacitor-coupling') return { rec: o, slot: 'load' + dr };
      // an interstage transformer is the driver's plate load and couples to the output's grid itself
      o.stages[dr].load = { use: use, params: Ms.paramsFor(m, {}), edited: true }; delete o.stages[dr].couple; delete o.stages[L].rin_ohm;
      return { rec: o, slot: 'load' + dr };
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
    // a plate supply: a rectifier supply stands alone; a dropper or a regulator hangs off one
    var hangs = (m.ports || []).some(function (q) { return q.kind === 'dc-in'; }), from = null;
    if (hangs) {
      var base = (o.supplies || []).filter(function (q) { var b = q.use && reg[q.use]; return b && b.model && b.model.kind === 'rectifier-ladder' && polarity(b) > 0; })[0];
      if (!base && reg['bplus-supply']) { base = addSupply(o, reg['bplus-supply'], { id: 'bplus', rail: 'B+', per: 'amp', box: 'power box' }); o = setFeed(o, base.id, L, true, reg, tubes); }
      from = base ? base.id : null;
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
  function evaluate(rec, env, level) {
    var n = Ds.normalize(rec), ch = Ds.toChain(n, env.tubes, {}), r = B.evaluate(ch);
    var zl = ch.load.ohms, vout = level.unit === 'W' ? Math.sqrt(level.value * zl) : level.value, dl = B.distortionAt(ch, vout, 128);
    var tree = null;
    if (hasSupplies(rec)) { try { tree = Ms.supplyTree(n, { tubes: env.tubes }); } catch (e) { tree = { error: e.message }; } }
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
      // E12: the filament regulators' own noise, where a stage has a modelled filament supply
      if (T.hum && T.hum.filament && T.hum.filament.rows.length) out.push({ id: 'noise', label: 'filament noise at the output', v: T.hum.noise_rms, unit: 'V', how: 'db' });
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
    (rec.stages || []).forEach(function (s) {
      if (!s.tube) return;
      var t = env.tubes[s.tube], part = (rec.parts || []).filter(function (p) { var x = env.parts && env.parts[p.part]; return x && x.tube === s.tube; })[0];
      valves.lines.push({ ref: s.label || '', role: (s.label ? s.label + ' valve' : 'valve'), part: part ? part.part : null, spec: t ? short(t.name) : s.tube, qty: ch, per: 'channel' });
    });
    if (valves.lines.length) groups.push(valves);
    Ds.modulesUsed(rec).forEach(function (u) {
      var m = reg[u.use]; if (!m) return;
      var p = Ms.paramsFor(m, u.slot.params), nv = valvesFor(rec, u), rows = [];
      Ms.bom(m, p).forEach(function (b, k) {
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
     zero-bias curve, which no bias holds), the fitting row first, then the highest plate voltage. */
  function restPoint(t) {
    if (!t || !t.model) return null;
    var pts = ((t.datasheet && t.datasheet.points) || []).filter(function (p) {
      if (!p.va || !p.ia_mA) return false;
      var vg = B.gridFor(t.model, p.va, p.ia_mA / 1000); return vg != null && vg < -0.5;
    });
    return pts.filter(function (p) { return p.use === 'fit'; })[0] || pts.sort(function (a, b) { return b.va - a.va; })[0] || null;
  }
  function modelled(t) { return !!restPoint(t); }
  // output valves: triodes rated for at least 5 W at the plate; drivers: the rest
  function outputValves(tubes) { return Object.keys(tubes).map(function (k) { return tubes[k]; }).filter(function (t) { return modelled(t) && (t.limits || {}).pa_w >= 5; }).sort(byName); }
  function driverValves(tubes) { return Object.keys(tubes).map(function (k) { return tubes[k]; }).filter(function (t) { return modelled(t) && (t.limits || {}).pa_w < 5 && (t.limits || {}).pa_w > 0.4; }).sort(byName); }
  function byName(a, b) { return short(a.name).localeCompare(short(b.name), 'en', { numeric: true }); }
  var E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2, 10];
  function e12(v) { var d = Math.pow(10, Math.floor(Math.log10(v))), x = v / d, best = E12[0]; E12.forEach(function (e) { if (Math.abs(Math.log(e / x)) < Math.abs(Math.log(best / x))) best = e; }); return sig(best * d, 2); }
  function slopesAt(t, va, ia) { var vg = B.gridFor(t.model, va, ia); return vg == null ? null : Object.assign({ vg: vg }, B.slopes(t.model, va, vg)); }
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
    return { R: cs.R, rk_ac: cs.rk_ac || 0, steps: steps || 18, derate: 0.85, minBias: cs.small && cs.small.mu > 20 ? 0.5 : 1 };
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
      return { t: t, R: R, Rac: Rac, sw: B.sweep(t, t.model, { R: Rac, rk_ac: 0, steps: steps || 9, derate: 0.85, refPower: need * need / (2 * Rac), minBias: s.mu > 20 ? 0.5 : 1 }) };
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
    if (d.tube.model.law === 'pentode') { drv.vg2_v = d.tube.model.vg2; drv.screen = { note: 'Screen at the sheet\'s ' + d.tube.model.vg2 + ' V, fed through a resistor from the driver\'s supply and bypassed to the cathode.' }; }
    o.stages.unshift(drv);
    return o;
  }

  return {
    fromDesign: fromDesign, channels: channels, diff: diff, patch: patch, encode: encode, decode: decode, pack: pack, unpack: unpack,
    slots: slots, slotOf: slotOf, swapsFor: swapsFor, setParam: setParam, swap: swap, adopt: adopt, rebias: rebias, setValve: setValve,
    feedField: feedField, feedsOf: feedsOf, setFeed: setFeed, place: place, lineStage: lineStage, isDH: isDH,
    hasSupplies: hasSupplies, evaluate: evaluate, figures: figures, difference: difference,
    partsList: partsList, csv: csv, exportRecord: exportRecord, importRecord: importRecord, slug: slug,
    fitPoint: fitPoint, restPoint: restPoint, outputValves: outputValves, driverValves: driverValves, primaryFor: primaryFor, blank: blank,
    sweepOpts: sweepOpts, driverSearch: driverSearch, plateSupply: plateSupply, gridLeak: gridLeak, withDriver: withDriver, e12: e12, COPPER_NOTE: COPPER_NOTE
  };
});
