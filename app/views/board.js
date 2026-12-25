/* SET amp designs: the words on the Workshop's board (GAME.md sections 5, 10 and 13): a part's face (its value, rating
   and note), what the part in hand fits, the module a plot makes, stress and events in words, a wave as points, and the
   parts bin's rows. The board itself is drawn by views/breadboard.js from the parts of views/parts.js.
   In the browser window.BoardView (after kit.js, catalogue.js and board.js). Code licence: MIT. */
(function (root) {
  'use strict';
  var K = root.Kit, esc = K.esc;

  function short(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  function sig(v, n) { return K.sig(v, n || 3); }

  // ------------------------------------------------------------------ values in words
  // a field's value in its own unit: resistances, capacitances and inductances in their usual prefixes
  function fieldWords(f, v) {
    if (v == null || v === '') return '–';
    if (f && f.choices) { var i = f.choices.map(String).indexOf(String(v)); if (i >= 0 && f.choice_labels) return f.choice_labels[i]; }
    if (typeof v !== 'number') return String(v);
    var u = f && f.unit;
    if (u === 'Ω') return K.ohms(v, 3);
    if (u === 'µF') return K.farads(v * 1e-6, 3);
    if (u === 'H') return K.henries(v, 3);
    if (u === 'V' && v < 0) return '−' + sig(-v) + ' V';
    return sig(v) + (u ? ' ' + u : '');
  }
  function typeOf(cat, b) { return cat.types[b.type] || null; }
  function fieldOf(t, id) { return t && (t.fields || []).filter(function (f) { return f.id === id; })[0] || null; }
  function ratingWords(cat, b) {
    var t = typeOf(cat, b), u = t && t.rating && t.rating.unit;
    if (b.rating != null && u) return sig(b.rating) + ' ' + u;
    if (b.part && cat.parts[b.part] && cat.parts[b.part].brick) {
      var rs = (cat.parts[b.part].brick.ratings || []).filter(function (r) { return !u || r.unit === u; })[0];
      if (rs) return sig(rs.value) + ' ' + rs.unit;
    }
    return '';
  }
  /* A brick's face: { name, value, rating, note }. b is a brick on the board (a projection's brick) or in the tray. */
  function face(b, cat) {
    var t = typeOf(cat, b), v = b.v || {}, part = b.part && cat.parts[b.part];
    var name = part ? short(part.name) : t ? t.label : b.type, value = '', note = '';
    if (b.type === 'valve') {
      var tb = cat.tubes[b.tube] || {}, lim = tb.limits || {};
      if (b.retired) return { name: b.tube, value: b.tube, rating: '', note: 'retired' };
      // E17: n units in parallel, the sections of a twin or separate valves; the rating is each unit's
      var nu = b.units > 1 ? b.units : 1, nmv = short(tb.name || b.tube) + (nu > 1 ? ' × ' + nu : '');
      return { name: nmv, value: nmv, rating: lim.pa_w ? sig(lim.pa_w, 2) + ' W plate' + (nu > 1 ? ' each' : '') : '',
               note: (tb.filament && root.Work && root.Work.isDH(tb) ? 'directly heated' : 'indirectly heated') + (nu > 1 ? ', ' + nu + ' in parallel' : '') };
    }
    if (b.type === 'source') { var s = cat.sources[b.source] || {}; return { name: 'Source', value: s.label || b.source, rating: '', note: s.r_ohm ? K.ohms(s.r_ohm, 2) + ' out' : '' }; }
    if (b.type === 'load') { var L = cat.loads[b.load] || {}; return { name: L.kind === 'line' ? 'Next amplifier' : L.kind === 'headphone' ? 'Headphones' : 'Speaker', value: b.own ? (L.kind === 'line' ? 'Next amplifier' : L.kind === 'headphone' ? 'Headphones' : 'Speaker') + ', ' + K.ohms(b.own, 3) : L.label || b.load, rating: '', note: '' }; }
    if (b.type === 'board') {
      if (b.retired) return { name: b.module, value: b.module, rating: '', note: 'retired' };
      var m = cat.reg[b.module] || {}, ps = m.params || [], dials = ((m.game && m.game.dials) || []);
      var shown = dials.map(function (d) { return v[d.id] != null ? fieldWords(d, v[d.id]) : null; })
        .concat(ps.filter(function (q) { return v[q.id] != null && typeof v[q.id] === 'number' && /^(filament_v|a|v_out|ia_mA|v_in)$/.test(q.id); }).map(function (q) { return fieldWords(q, v[q.id]); }))
        .filter(Boolean).slice(0, 2);
      return { name: m.short || m.name || b.module, value: m.short || m.name || b.module, rating: shown.join(', '), note: m.origin && m.origin.type === 'third-party' ? 'third-party design' : '' };
    }
    if (b.type === 'lab-supply') return { name: b.stated ? 'Stated rail' : 'Lab supply', value: v.value != null ? sig(v.value) + ' V' : '–', rating: '', note: (b.stated ? 'the designer\'s voltage' : 'ideal') + (v.lift_v > 0 ? ', lifted ' + sig(v.lift_v) + ' V above ground' : '') };
    if (b.type === 'heater-winding') return { name: 'Heater winding', value: v.value != null ? sig(v.value) + ' V AC' : '–', rating: '', note: v.lift_v > 0 ? 'lifted ' + sig(v.lift_v) + ' V above ground' : '' };
    if (b.type === 'top-valve') { var tt = b.tube && cat.tubes[b.tube]; return { name: tt ? short(tt.name) + ' on top' : t.label, value: tt ? short(tt.name) + ' on top' : 'the stage\'s own type', rating: '', note: '' }; }
    if (b.type === 'rectifier') {
      var rp = v.part && v.part !== 'si' ? cat.parts[v.part] : null;
      return { name: 'Rectifier', value: rp ? short(rp.name) : 'Silicon diodes', rating: '', note: rp && rp.kind === 'rectifier valve' ? 'valve' : '' };
    }
    if (b.type === 'output-transformer') {
      var tap = (v.taps || []).filter(function (q) { return q.id === v.tap; })[0];
      value = v.zp_ohm ? K.ohms(v.zp_ohm, 3) + (tap ? ' : ' + tap.id + ' Ω' : '') : tap && tap.ratio ? sig(tap.ratio) + ' : 1, ' + (tap.label || tap.id + ' Ω tap').replace(/:.*$/, '') : v.ratio ? sig(v.ratio) + ' : 1' : '–';
    } else if (b.type === 'choke') value = fieldWords(fieldOf(t, 'l_h'), v.l_h) + (v.dcr_ohm != null ? ', ' + K.ohms(v.dcr_ohm, 2) : '');
    else if (b.type === 'winding') value = (v.v_rms != null ? sig(v.v_rms) + ' V' : '–') + (v.wave === 'bridge' ? ' bridge' : v.wave === 'half' ? ' half wave' : ' CT');
    else if (b.type === 'interstage-transformer') value = v.ratio == null ? '–' : v.ratio < 0.95 ? '1 : ' + sig(1 / v.ratio, 2) : sig(v.ratio) + ' : 1';
    else if (b.type === 'input-transformer') { value = '1 : ' + sig(v.ratio || 4); note = v.rz_ohm > 0 && v.cz_pF > 0 ? 'damped by ' + K.ohms(v.rz_ohm, 3) + ' and ' + sig(v.cz_pF) + ' pF' : 'no damper'; }
    else if (b.type === 'diode') value = v.vf_v != null ? sig(v.vf_v) + ' V drop' : 'diode';
    else if (b.type === 'link') { value = v.frac != null ? 'to the ' + Math.round(100 * v.frac) + ' % tap' : b.share ? 'to the next supply' : 'wire'; }
    else if (t && t.fields && t.fields.length) value = fieldWords(t.fields[0], v[t.fields[0].id]);
    if (b.type === 'capacitor' && v.to === 'feed') note = 'up to the feed, not to ground';
    if (b.type === 'diode' && v.r_ohm > 0) note = K.ohms(v.r_ohm, 3) + ' under them to ground';
    if (b.type === 'resistor' && v.open > 0) note = K.ohms(v.open, 3) + ' more outside the capacitor';
    if (b.type === 'resistor' && v.from === 'before') note = 'from the supply before the stage\'s dropper';
    if (b.type === 'reference') note = v.as === 'zener' ? 'zener diodes in series' : { 75: '0A3', 90: '0B3', 105: '0C3', 150: '0D3' }[v.value] || 'gas tube';
    if (b.type === 'resistor' && v.to_v > 0) note = 'to +' + sig(v.to_v) + ' V, not to ground';
    if (part && part.maker) note = part.maker + (b.type === 'input-transformer' ? ', ' + note : '');
    if (b.type === 'output-transformer' && v.damping_ohm > 0) note += (note ? ', ' : '') + K.ohms(v.damping_ohm, 3) + ' across its secondary';
    if (b.type === 'output-transformer' && v.to === 'cathode') note += (note ? ', ' : '') + 'returned to the cathode';
    return { name: name, value: value, rating: ratingWords(cat, b), note: note };
  }

  // ------------------------------------------------------------------ what the brick in hand can go on
  /* The studs of plot p lit for the brick in hand: [{ id, label, virtual }] (a board or a lab supply takes a whole plot:
     a virtual "board" stud where the plot lists none). */
  function litOn(p, fits, hand, rec) {
    if (!hand || !fits || p.spanned) return [];
    var kind = p.kind === 'new' ? 'stage' : p.kind, out = [];
    if (p.kind === 'new' && hand.type === 'board') {
      return fits.some(function (f) { return f.plot === 'follower'; }) && !root.Board.followerPlace(rec).error ? [{ id: 'valve', label: 'follower', virtual: false }] : [];
    }
    if (p.kind === 'follower') return [];
    // a new stage only once every socket is filled: the first valve goes in the empty socket
    if (p.kind === 'new' && (rec.stages || []).some(function (s) { return s.socket; })) return [];
    (p.studs || []).forEach(function (s) { if (fits.some(function (f) { return f.plot === kind && f.stud === s.id; })) out.push({ id: s.id, label: s.label, virtual: false }); });
    var whole = fits.some(function (f) { return f.plot === kind && f.stud === 'board'; });
    if (whole && !(p.studs || []).some(function (s) { return s.id === 'board'; })) out.push({ id: 'board', label: 'the whole plot', virtual: true });
    return out;
  }
  // bricks that a new brick replaces rather than joins: one valve, one source, one load, one board or supply
  function replaces(p, hand) { return p.kind === 'stage' || p.kind === 'new' || p.kind === 'source' || p.kind === 'load' || (hand && (hand.type === 'board' || hand.type === 'link' || hand.type === 'lab-supply' || hand.type === 'heater-winding')); }

  // ------------------------------------------------------------------ the world as HTML
  function moduleWords(p, cat) {
    if (p.stated) return { cls: 'ws-pm', text: 'stated by the designer' };
    if (p.lab != null) return { cls: 'ws-pm', text: 'lab supply' };
    if (p.draft) return { cls: 'ws-pm draft', text: 'unfinished' };
    if (p.module) {
      var m = cat.reg[p.module], t = m ? (m.short || m.name) : p.module;
      // where the short name only repeats the plot's label, the rest of the full name says which recipe it is
      if (t.toLowerCase() === String(p.label).toLowerCase()) t = (m && m.name && m.name.split(': ')[1]) || 'built';
      return { cls: 'ws-pm made', text: t };
    }
    if (p.kind === 'feed' && p.direct) return { cls: 'ws-pm', text: 'straight from the B+' };
    if (p.shared != null) return { cls: 'ws-pm', text: 'shares the next stage\'s supply' };
    if (p.kind === 'bias-feed' && p.direct) return { cls: 'ws-pm', text: 'straight from the bias supply' };
    return null;
  }
  function evIcon(tier) {
    return tier === 'fail' ? '<svg class="ws-evg" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 1h4l3 3v4l-3 3H4L1 8V4Z"/><path class="m" d="M4.4 4.4l3.2 3.2M7.6 4.4l-3.2 3.2"/></svg>'
                           : '<svg class="ws-evg" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.2 11.2 10.6H.8Z"/><path class="m" d="M6 4.6v3M6 8.9v.1"/></svg>';
  }
  // samples of one cycle -> polyline points across w x h, scaled to the peak, repeated n times
  function wave(xs, w, h, n) {
    n = n || 1; var pk = 0; xs.forEach(function (x) { if (Math.abs(x) > pk) pk = Math.abs(x); });
    var all = []; for (var k = 0; k < n; k++) all = all.concat(xs);
    var m = all.length, pad = 2;
    return all.map(function (x, i) { return (w * i / (m - 1)).toFixed(1) + ',' + (h / 2 - (pk ? x / pk : 0) * (h / 2 - pad)).toFixed(1); }).join(' ');
  }
  function stressOf(ui, key, b) {
    var S = ui.stress && ui.stress[key]; if (!S) return null;
    var hit = S.filter(function (x) { return x.ref === b.slot || (b.type === 'valve' && x.ref === 'V') || (b.type === 'board' && S.length && !S.some(function (y) { return y.ref === b.slot; })); });
    if (!hit.length) return null;
    var rank = { fail: 3, warn: 2, ok: 1, unknown: 0 };
    return hit.slice().sort(function (a, c) { return rank[c.level] - rank[a.level] || (c.ratio || 0) - (a.ratio || 0); })[0];
  }
  function stressWords(x) {
    if (!x || x.rating == null) return '';
    var f = function (v) { return Math.abs(v) >= 100 ? String(Math.round(v)) : sig(v, 2); };
    // a regulator's or current source's margin is its headroom: what it has to spare, or how much it is short
    if (x.q === 'margin') return x.value >= 0 ? f(x.value) + '\u00a0' + x.unit + ' spare' : f(-x.value) + '\u00a0' + x.unit + ' short';
    // a value just past its rating is told apart from it: 10.2 of 10 W
    var a = f(x.value), b = f(x.rating); return (a === b && x.value !== x.rating ? sig(x.value, 3) : a) + ' of ' + b + '\u00a0' + x.unit;
  }
  // ------------------------------------------------------------------ the tray
  function trayFace(b, cat) {
    if (b.job) { var o = trayFace(Object.assign({}, b, { job: null }), cat), n = b.type === 'board' ? o.name + (o.line && !/^board/.test(o.line) ? ', ' + o.line : '') : o.line; return { name: b.job, line: n }; }
    if (b.type === 'valve') return { name: b.label, line: (b.face || '').replace(' W plate', ' W') || (b.role === 'output' ? 'output valve' : 'small valve') };
    if (b.generic) {
      var t = cat.types[b.type], f = t && t.fields && t.fields[0], fc = face(b, cat);
      if (b.type === 'link') return { name: t.label, line: b.v && b.v.frac != null ? 'to a tap' : 'a direct join' };
      if (b.type === 'top-valve') return { name: t.label, line: 'same type, for an SRPP' };
      if (b.type === 'heater-winding' && b.v && b.v.lift_v > 0) return { name: t.label, line: fieldWords(f, b.v[f.id]) + ', lifted ' + sig(b.v.lift_v) + ' V' };
      return { name: t ? t.label : b.label, line: [f ? fieldWords(f, b.v[f.id]) : '', fc.rating].filter(Boolean).join(', ') || (t && t.note ? 'set it on the board' : '') };
    }
    if (b.type === 'board') return { name: b.label, line: b.third ? 'board, third-party design' : 'board' };
    if (b.type === 'rectifier') return { name: b.label, line: b.face || 'rectifier' };
    if (b.type === 'source' || b.type === 'load') return { name: b.label, line: b.type === 'source' ? 'source' : b.v && b.v.kind === 'line' ? 'next amplifier' : b.v && b.v.kind };
    var fc2 = face(b, cat);
    return { name: b.label, line: [b.maker, b.preset ? fc2.rating : fc2.value, b.shows != null ? fc2.rating : ''].filter(Boolean).join(', ') };
  }
  function trayBrick(b, cat, on, idx) {
    var f = trayFace(b, cat), off = b.sim === false;
    return '<button type="button" class="ws-tb t-' + esc(b.type) + (off ? ' off' : '') + '" data-bk="' + esc(b.key) + '" tabindex="' + (idx === 0 ? 0 : -1) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
           (off ? ' aria-disabled="true"' : '') + ' aria-label="' + esc(f.name + (f.line ? ', ' + f.line : '') + (off ? '. Not yet. ' + (b.more || K.cap(b.why || 'the simulator cannot run it') + '.') : '')) + '">' +
           '<span class="ws-tg">' + root.PartArt.sprite(b, cat, { supply: true }).html + '</span><span class="ws-tn">' + esc(f.name) + '</span><span class="ws-tl">' + esc(off ? b.why || '' : f.line || '') + '</span></button>';
  }

  root.BoardView = { face: face, moduleWords: moduleWords, wave: wave, evIcon: evIcon, fieldWords: fieldWords, litOn: litOn, replaces: replaces, trayBrick: trayBrick, trayFace: trayFace, stressWords: stressWords, stressOf: stressOf };
})(typeof self !== 'undefined' ? self : this);
