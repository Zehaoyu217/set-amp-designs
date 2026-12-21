/* SET amp designs: the Workshop's world (GAME.md sections 5, 19 and 20). The baseplate is a grid of plots in the order
   of the circuit: the supplies along the top, each stage's feed and plate load above its valve, the signal left to
   right through the middle, bias below the valve, filaments and heaters at the bottom. Every stud and brick is a real
   button (focus, touch and tests need real elements); wires are straight lines drawn behind the plots, brass for the
   signal, blue for the supplies, grey for the returns. A brick's face shows its value and its rating; a valve reads as
   glass. Nothing here edits the record: the page does that through window.Board.
   In the browser window.BoardView (after kit.js, catalogue.js and board.js). Code licence: MIT. */
(function (root) {
  'use strict';
  var K = root.Kit, G = K.G, esc = K.esc, Bd = root.Board, C = root.Catalogue;

  var SUPPLY = { feed: 1, bplus: 1, 'bias-supply': 1, 'bias-feed': 1, filament: 1, heater: 1 };
  var ROW = { bplus: 1, 'bias-supply': 1, feed: 2, plate: 3, bias: 5, filament: 6, heater: 6 };
  var SIGNAL = { source: 1, input: 1, 'new': 1, stage: 1, follower: 1, couple: 1, load: 1 };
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
    if (b.type === 'lab-supply') return { name: b.stated ? 'Stated rail' : 'Lab supply', value: v.value != null ? sig(v.value) + ' V' : '–', rating: '', note: b.stated ? 'the designer\'s voltage' : 'ideal' };
    if (b.type === 'heater-winding') return { name: 'Heater winding', value: v.value != null ? sig(v.value) + ' V AC' : '–', rating: '', note: '' };
    if (b.type === 'rectifier') {
      var rp = v.part && v.part !== 'si' ? cat.parts[v.part] : null;
      return { name: 'Rectifier', value: rp ? short(rp.name) : 'Silicon diodes', rating: '', note: rp && rp.kind === 'rectifier valve' ? 'valve' : '' };
    }
    if (b.type === 'output-transformer') {
      var tap = (v.taps || []).filter(function (q) { return q.id === v.tap; })[0];
      value = v.zp_ohm ? K.ohms(v.zp_ohm, 3) + (tap ? ' : ' + tap.id + ' Ω' : '') : v.ratio ? sig(v.ratio) + ' : 1' + (tap ? ', ' + tap.id + ' Ω tap' : '') : '–';
    } else if (b.type === 'choke') value = fieldWords(fieldOf(t, 'l_h'), v.l_h) + (v.dcr_ohm != null ? ', ' + K.ohms(v.dcr_ohm, 2) : '');
    else if (b.type === 'winding') value = (v.v_rms != null ? sig(v.v_rms) + ' V' : '–') + (v.wave === 'bridge' ? ' bridge' : v.wave === 'half' ? ' half wave' : ' CT');
    else if (b.type === 'interstage-transformer') value = v.ratio != null ? sig(v.ratio) + ' : 1' : '–';
    else if (b.type === 'diode') value = 'diode';
    else if (t && t.fields && t.fields.length) value = fieldWords(t.fields[0], v[t.fields[0].id]);
    if (part && part.maker) note = part.maker;
    return { name: name, value: value, rating: ratingWords(cat, b), note: note };
  }

  // ------------------------------------------------------------------ glyphs (the kit's, drawn small)
  function svg(w, h, body, vb) { return '<svg class="ws-g" width="' + w + '" height="' + h + '" viewBox="' + (vb || '0 0 ' + w + ' ' + h) + '" aria-hidden="true" focusable="false">' + body + '</svg>'; }
  function glyph(b, cat) {
    var ty = b.type, L = b.load && cat.loads[b.load];
    if (ty === 'resistor') return svg(36, 20, '<path class="gl" d="M1 10H4M32 10H35"/>' + G.resistor(18, 10, true));
    if (ty === 'capacitor') return svg(36, 20, '<path class="gl" d="M1 10H15M21 10H35"/>' + G.capacitor(18, 10, true));
    if (ty === 'choke') return svg(36, 20, G.choke(4, 32, 15));
    if (ty === 'pot' || ty === 'bias-pot') return svg(36, 32, G.pot(12, 16));
    if (ty === 'diode' || ty === 'rectifier') return svg(36, 20, '<path class="gl" d="M1 10H10M25 10H35"/>' + G.diode(18, 10));
    if (ty === 'output-transformer' || ty === 'interstage-transformer' || ty === 'winding') return svg(36, 28, G.transformer(18, 2, 26));
    if (ty === 'heater-winding') return svg(36, 28, G.winding(14, 2, 26, 1) + '<path class="gl" d="M20 2V26"/>');
    if (ty === 'board') return svg(36, 24, G.board(3, 3, 30, 18));
    if (ty === 'lab-supply') return svg(36, 24, G.board(3, 3, 30, 18) + '<path class="gl" d="M10 14h6M13 11v6M21 14h6"/>');
    if (ty === 'source') return svg(36, 20, G.jack(10, 10) + '<path class="gl" d="M17 10H35"/>');
    if (ty === 'load') return L && L.kind === 'line' ? svg(36, 20, '<path class="gl" d="M1 10H19"/>' + G.jack(26, 10)) : L && L.kind === 'headphone' ? svg(36, 34, G.phones(18, 15)) : svg(36, 34, G.speaker(14, 17));
    if (ty === 'valve') { var t = cat.tubes[b.tube]; return svg(30, 30, G.triode(28, 28, { dh: !!(t && root.Work && root.Work.isDH(t)) }), '-2 -2 60 60'); }
    return '';
  }

  // ------------------------------------------------------------------ layout: where each plot sits on the grid
  /* Columns follow the signal: source, input, the new-stage plot, each stage with its coupling after it, the load.
     Rows: 1 supplies, 2 feeds, 3 plate loads, 4 the signal, 5 bias, 6 filaments and heaters. The bias regulator sits
     in the feeds row under the bias supply's end, in the load's column, where no stage has a feed. */
  function layout(plots) {
    var place = {}, col = 0;
    plots.forEach(function (p) { if (SIGNAL[p.kind]) place[p.key] = { col: ++col, row: 4, span: 1 }; });
    var n = Math.max(col, 2), stageCol = function (i) { return place['stage' + i] ? place['stage' + i].col : 1; };
    var bs = plots.some(function (p) { return p.key === 'bias-supply'; });
    plots.forEach(function (p) {
      if (place[p.key]) return;
      if (p.stage != null && ROW[p.kind]) place[p.key] = { col: stageCol(p.stage), row: ROW[p.kind], span: 1 };
      else if (p.key === 'bplus') place[p.key] = { col: 1, row: 1, span: bs ? Math.max(1, Math.ceil(n * 0.6)) : n };
      else if (p.key === 'bias-supply') { var c0 = Math.max(2, Math.ceil(n * 0.6) + 1); place[p.key] = { col: Math.min(c0, n), row: 1, span: Math.max(1, n - Math.min(c0, n) + 1) }; }
      else if (p.key === 'bias-feed') place[p.key] = { col: n, row: 2, span: 1 };
      else if (p.key === 'heater') {
        var first = n; plots.forEach(function (q) { if (q.kind === 'stage' && place[q.key]) first = Math.min(first, place[q.key].col); });
        place[p.key] = { col: 1, row: 6, span: Math.max(1, first - 1) };
      }
    });
    // rows with no plot take no room (a growing board starts as the signal row alone): number the used rows from 1
    var used = [];
    Object.keys(place).forEach(function (k) { if (used.indexOf(place[k].row) < 0) used.push(place[k].row); });
    used.sort(function (a, b) { return a - b; });
    Object.keys(place).forEach(function (k) { place[k].row = used.indexOf(place[k].row) + 1; });
    return { cols: n, rows: used.length, place: place };
  }
  /* On a phone the board is one column in reading order: the signal chain from the source down, each stage followed
     by its own plots (plate load, feed, bias, filament), then the supplies. Every plot spans the screen, so nothing
     hides off to the side; a plot that grows in comes in below the stage it belongs to. */
  var AFTER_STAGE = ['plate', 'feed', 'bias', 'fil'], SUPPLY_ORDER = ['bplus', 'bias-supply', 'bias-feed', 'heater'];
  function columnLayout(plots) {
    var by = {}, order = [], took = {};
    plots.forEach(function (p) { by[p.key] = p; });
    var add = function (k) { if (by[k] && !took[k]) { took[k] = 1; order.push(k); } };
    plots.forEach(function (p) {
      if (!SIGNAL[p.kind]) return;
      add(p.key);
      if (p.kind === 'stage') AFTER_STAGE.forEach(function (k) { add(k + p.stage); });
    });
    SUPPLY_ORDER.forEach(add);
    plots.forEach(function (p) { add(p.key); });
    var place = {};
    order.forEach(function (k, i) { place[k] = { col: 1, row: i + 1, span: 1 }; });
    return { cols: 1, rows: order.length, place: place, column: true };
  }

  // ------------------------------------------------------------------ the board grows with the build
  /* Which plots show (GAME.md section 5): the signal row from the start; a stage's bias and plate load once its valve
     is seated (its filament comes with the valve); its feed once it has a plate load; the B+ once a feed shows. A plot
     also shows when it holds a brick, when the report asks for something on it, when the player is at it (selected,
     hinted, picked or just placed), and once it has shown in this build, so the board never shrinks under the player.
     The page adds the plots the brick in hand fits, faintly, as new ground. ui.seen: { key: 1 }. */
  function grown(plots, ui, blocks) {
    var has = {}, seated = {}, at = {}, seen = ui.seen || {}, show = {};
    plots.forEach(function (p) { if (p.bricks.length) { has[p.key] = true; if (p.kind === 'stage') seated[p.stage] = true; } });
    [ui.sel, ui.fresh, ui.hintAt, ui.target].forEach(function (x) { if (x && x.key) at[x.key] = true; });
    if (ui.flash) at[ui.flash] = true;
    plots.forEach(function (p) {
      var k = p.kind, rule = k === 'bias' || k === 'plate' ? !!seated[p.stage] : k === 'feed' ? !!has['plate' + p.stage] : k !== 'bplus';
      show[p.key] = rule || !!has[p.key] || !!blocks[p.key] || !!seen[p.key] || !!at[p.key];
    });
    if (plots.some(function (p) { return p.kind === 'feed' && show[p.key]; })) show.bplus = true;
    return show;
  }

  // ------------------------------------------------------------------ what the brick in hand can go on
  /* The studs of plot p lit for the brick in hand: [{ id, label, virtual }] (a board or a lab supply takes a whole plot:
     a virtual "board" stud where the plot lists none). */
  function litOn(p, fits, hand, rec) {
    if (!hand || !fits || p.spanned) return [];
    var kind = p.kind === 'new' ? 'stage' : p.kind, out = [];
    if (p.kind === 'new' && hand.type === 'board') {
      var vs = (rec.stages || []).filter(function (s) { return s.tube; }).length;
      return fits.some(function (f) { return f.plot === 'follower'; }) && vs >= 2 ? [{ id: 'valve', label: 'follower', virtual: false }] : [];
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
  function replaces(p, hand) { return p.kind === 'stage' || p.kind === 'new' || p.kind === 'source' || p.kind === 'load' || (hand && (hand.type === 'board' || hand.type === 'lab-supply' || hand.type === 'heater-winding')); }

  // ------------------------------------------------------------------ the world as HTML
  var KINDNAME = { input: 'input', bias: 'bias', plate: 'plate load', couple: 'coupling', feed: 'feed', filament: 'filament', heater: 'heaters', bplus: 'B+ supply', 'bias-supply': 'bias supply', 'bias-feed': 'bias regulator' };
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
    if (p.kind === 'bias-feed' && p.direct) return { cls: 'ws-pm', text: 'straight from the bias supply' };
    return null;
  }
  function clamp(x) { return Math.max(0, Math.min(1, x || 0)); }
  function volts(v) { return (Math.abs(v) >= 100 ? Math.round(v) : sig(v, 3)) + ' V'; }
  // a plate gauge over the glass: the needle turns from -60 to +60 degrees with --a; the red arc starts at 90 % of the rating
  function gauge() {
    var r = 15, cx = 20, cy = 19, at = function (u) { var t = (-150 + 120 * u) * Math.PI / 180; return (cx + r * Math.cos(t)).toFixed(2) + ' ' + (cy + r * Math.sin(t)).toFixed(2); };
    return '<span class="ws-gauge" aria-hidden="true"><svg viewBox="0 0 40 22"><path class="ga" d="M' + at(0) + 'A' + r + ' ' + r + ' 0 0 1 ' + at(1) + '"/>' +
      '<path class="gz" d="M' + at(0.72) + 'A' + r + ' ' + r + ' 0 0 1 ' + at(1) + '"/><line class="gn" x1="20" y1="19" x2="20" y2="6"/></svg></span>';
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
    return f(x.value) + ' of ' + f(x.rating) + '\u00a0' + x.unit;
  }
  function brickHTML(p, b, n, cat, ui, lit) {
    var fc = face(b, cat), sel = ui.sel && ui.sel.key === p.key && ui.sel.n === n, fresh = ui.fresh && ui.fresh.key === p.key && ui.fresh.n === n;
    var st = stressOf(ui, p.key, b), lv = st && st.level !== 'unknown' ? st.level : null;
    // a valve's plate against its rating: the gauge's needle (full sweep at 125 %) and the glass's heat (from 70 %)
    var pr = b.type === 'valve' && ui.stress && (ui.stress[p.key] || []).filter(function (x) { return x.q === 'plate' && x.ratio != null; })[0];
    var vstyle = pr ? ' style="--a:' + clamp(pr.ratio / 1.25).toFixed(3) + ';--heat:' + clamp((pr.ratio - 0.7) / 0.5).toFixed(3) + '"' : '';
    var cls = 'ws-brick t-' + b.type + (SUPPLY[p.kind] ? ' sup' : '') + (b.type === 'valve' ? ' ws-valve' + (fc.note === 'directly heated' ? ' dh' : '') : '') +
              (lit ? ' lit' : '') + (sel ? ' sel' : '') + (fresh ? ' fresh' : '') + (lv ? ' lv-' + lv : '') + (b.part ? ' named' : '');
    var where = (p.studs || []).filter(function (s) { return s.id === b.stud; })[0];
    var label = (fc.value && fc.value !== fc.name ? fc.value + ' ' : '') + fc.name + (fc.rating ? ', ' + fc.rating : '') + ', on ' + (where && p.kind !== 'stage' ? 'the ' + where.label + ' of ' : '') + p.label +
                (lv ? '. ' + (st.words || (lv === 'ok' ? (st.q === 'margin' ? 'Headroom: ' : 'Within its rating: ') + stressWords(st) : stressWords(st))) : '') + (lit ? '. Place the brick in hand here' : '');
    var body = b.type === 'valve'
      ? '<span class="ws-glass" aria-hidden="true"><span class="ws-fil"></span></span>' + (pr ? gauge() : '') + '<span class="ws-bv">' + esc(fc.value) + '</span><span class="ws-br">' + esc(fc.rating) + '</span>'
      : glyph(b, cat) + '<span class="ws-bv">' + esc(fc.value || fc.name) + '</span>' + (fc.rating ? '<span class="ws-br">' + esc(fc.rating) + '</span>' : '') +
        (b.part ? '<span class="ws-bn">' + esc(fc.name) + '</span>' : '');
    var pre = st && st.q !== 'margin' && (lv === 'fail' || lv === 'warn') ? (lv === 'fail' || st.ratio >= 1 ? 'over: ' : 'near: ') : '';
    var badge = lv ? '<span class="ws-sx ' + lv + (st.when === 'at switch-on' ? ' sw' : '') + '">' + esc(pre) + esc(stressWords(st)) + '</span>' : '';
    return '<button type="button" class="' + cls + '" id="ws-b-' + esc(p.key) + '-' + n + '" data-key="' + esc(p.key) + '" data-n="' + n + '" data-stud="' + esc(b.stud || '') + '"' + vstyle +
           (sel ? ' aria-pressed="true"' : ' aria-pressed="false"') + ' aria-label="' + esc(label) + '">' + body + badge + '</button>';
  }
  function sockHTML(p, s, ui, lit, ghosts, empty) {
    var hint = ghosts.length ? ghosts.join(' or ') : '';
    var label = (s.virtual ? p.label + ', the whole plot' : s.label + ' of ' + p.label) + (empty ? ': empty' : '') + (lit ? '. Place the brick in hand here' : '') + (hint ? '. It still needs ' + hint : '');
    var foc = ui.focus === 'ws-s-' + p.key + '-' + s.id;
    return '<button type="button" class="ws-sock' + (lit ? ' lit' : '') + (s.virtual ? ' whole' : '') + (foc ? ' tgt' : '') + '" id="ws-s-' + esc(p.key) + '-' + esc(s.id) + '" data-key="' + esc(p.key) + '" data-stud="' + esc(s.id) + '" aria-label="' + esc(label) + '">' +
           '<span class="ws-plus" aria-hidden="true"></span>' + (hint ? '<span class="ws-gh">' + esc(hint) + '</span>' : '') + '</button>';
  }
  function plotHTML(p, cat, ui, fits, rec, blocks, pos, grow) {
    var style = 'grid-column:' + pos.col + (pos.span > 1 ? ' / span ' + pos.span : '') + ';grid-row:' + pos.row;
    var mw = moduleWords(p, cat), bl = blocks[p.key];
    var cls = 'ws-plot k-' + p.kind + (SUPPLY[p.kind] ? ' sup' : '') + (bl ? ' blocked' : '') + (p.draft ? ' draft' : '') + (p.module || p.lab != null || p.stated ? ' made' : '') + (ui.flash === p.key ? ' flash' : '') +
              (grow === 'ground' ? ' ground' : grow === 'born' ? ' born' : '');
    var evs = (ui.events && ui.events[p.key]) || [], rail = ui.rails && ui.rails[p.key], ov = ui.ov && ui.ov[p.key], tr = ui.traces && ui.traces[p.key];
    var head = '<div class="ws-ph"><span class="ws-pl">' + esc(p.label) + '</span>' + (mw ? '<span class="' + mw.cls + '">' + esc(mw.text) + '</span>' : '') + (bl ? '<span class="ws-todo">to do</span>' : '') +
      (rail ? '<span class="ws-vm" id="ws-vm-' + esc(p.key) + '" data-v="' + rail.v + '" data-hv="' + (rail.hv || rail.v) + '">' + esc(volts(rail.v)) + '</span>' : '') + '</div>' +
      (evs.length ? '<p class="ws-evw ' + evs[0].tier + '">' + evIcon(evs[0].tier) + '<span>' + esc(evs[0].words) + (evs.length > 1 ? ' And ' + (evs.length - 1) + ' more.' : '') + '</span></p>' : '') +
      (ov ? '<p class="ws-ov"' + (ov.a != null ? ' style="--a:' + clamp(ov.a).toFixed(3) + '"' : '') + '>' + esc(ov.text) + '</p>' : '');
    var trace = tr ? '<svg class="ws-tr" viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden="true" style="--d:' + (120 * (p.stage || 0)) + 'ms"><polyline points="' + wave(tr, 100, 26, 2) + '"/></svg>' : '';
    if (p.spanned) return '<div class="' + cls + '" data-key="' + esc(p.key) + '" role="group" aria-label="' + esc(p.label) + '" style="' + style + '">' + head + '<p class="ws-span">The interstage transformer joins these stages.</p></div>';
    var lit = litOn(p, fits, ui.hand, rec), litIds = lit.map(function (s) { return s.id; }), rep = replaces(p, ui.hand);
    var studs = (p.studs || []).map(function (s) { return { id: s.id, label: s.label, virtual: false }; });
    // bricks on a stud the plot does not list (a board on a plate) get a group of their own
    p.bricks.forEach(function (b) { if (!studs.some(function (s) { return s.id === b.stud; })) studs.push({ id: b.stud, label: b.type === 'board' ? 'board' : b.stud, virtual: true }); });
    lit.forEach(function (s) { if (!studs.some(function (q) { return q.id === s.id; })) studs.push(s); });
    var body = studs.map(function (s) {
      var on = p.bricks.map(function (b, n) { return { b: b, n: n }; }).filter(function (x) { return x.b.stud === s.id; });
      var isLit = litIds.indexOf(s.id) >= 0;
      var ghosts = []; (p.ghosts || []).forEach(function (g) { if (g.stud === s.id) { var w = g.brick.replace(/-/g, ' '); if (ghosts.indexOf(w) < 0) ghosts.push(w); } });
      var bricks = on.map(function (x) { return brickHTML(p, x.b, x.n, cat, ui, isLit && rep); }).join('');
      // an empty stud always shows its socket; a filled one shows another only when the brick in hand joins it
      var sock = !on.length || (isLit && !rep) ? sockHTML(p, s, ui, isLit, on.length ? [] : ghosts, !on.length) : '';
      if (s.virtual && !on.length && !isLit) return '';
      var lbl = p.kind === 'stage' || p.kind === 'new' || p.kind === 'source' || p.kind === 'load' ? '' : '<span class="ws-sl">' + esc(K.cap(s.label)) + '</span>';
      return '<div class="ws-stud' + (isLit ? ' lit' : '') + '" data-stud="' + esc(s.id) + '">' + lbl + '<div class="ws-on">' + bricks + sock + '</div></div>';
    }).join('');
    var cls2 = cls + (evs.length ? ' ev-' + evs[0].tier : '');
    return '<div class="' + cls2 + '" data-key="' + esc(p.key) + '" data-row="' + pos.row + '" data-col="' + pos.col + '" role="group" aria-label="' + esc(p.label + (mw ? ', ' + mw.text : '') + (bl ? ', to do: ' + bl.join(' ') : '') + evs.map(function (x) { return '. ' + x.words; }).join('')) + '" style="' + style + '">' + head + '<div class="ws-studs">' + body + '</div>' + trace + '</div>';
  }
  /* The world for record rec: { html, plots, layout }. ui: { hand (a brick), sel: { key, n }, fresh, flash, focus,
     stress: { plot key: [E14 rows] }, report } */
  function html(rec, cat, ui) {
    var all = Bd.project(rec, cat), blocks = {};
    (ui.report || Bd.report(rec, cat)).forEach(function (x) { if (x.level === 'block') (blocks[x.key] = blocks[x.key] || []).push(x.text); });
    var fits = ui.hand ? C.fits(ui.hand, cat) : null;
    // the board as far as the build has grown, and the plots the brick in hand fits beyond it (ui.whole: all of it)
    var show = ui.whole ? null : grown(all, ui, blocks), seen = ui.seen || {}, first = !Object.keys(seen).length;
    var plots = all.filter(function (p) { return !show || show[p.key] || (fits && litOn(p, fits, ui.hand, rec).length); });
    var lay = ui.column ? columnLayout(plots) : layout(plots);
    var cells = plots.map(function (p) {
      var grow = show && !show[p.key] ? 'ground' : show && !first && !seen[p.key] ? 'born' : '';
      return lay.place[p.key] ? plotHTML(p, cat, ui, fits, rec, blocks, lay.place[p.key], grow) : '';
    });
    // in one column the cells go in reading order; on the grid their place says where they sit
    if (lay.column) cells = plots.map(function (p, i) { return { i: i, row: lay.place[p.key] ? lay.place[p.key].row : 1e9 }; })
      .sort(function (a, b) { return a.row - b.row; }).map(function (x) { return cells[x.i]; });
    // equal columns at least --ws-col wide: the grid fills the world, and scrolls inside it when the columns need more
    var n = lay.cols, style = lay.column ? 'grid-template-columns:minmax(0,1fr)'
      : 'grid-template-columns:repeat(' + n + ',minmax(var(--ws-col),1fr));min-width:calc(' + n + ' * var(--ws-col) + ' + (n - 1) + ' * var(--s2))';
    return { html: '<div class="ws-grid' + (lay.column ? ' col' : '') + '" id="ws-grid" style="' + style + '">' + cells.join('') + '</div>', plots: plots, layout: lay, shown: show };
  }

  // ------------------------------------------------------------------ wires: straight lines behind the plots
  function boxes(grid) {
    var o = {};
    Array.prototype.forEach.call(grid.querySelectorAll('.ws-plot[data-key]:not(.ground)'), function (el) { o[el.getAttribute('data-key')] = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }; });
    return o;
  }
  function cx(r) { return r.x + r.w / 2; }
  function cy(r) { return r.y + r.h / 2; }
  function r1(v) { return Math.round(v * 2) / 2; }
  // from inside a (at the x nearest b's centre it spans) across and down into b: two straight segments at most
  function elbow(a, b, dx) {
    var tx = cx(b) + (dx || 0), x0 = Math.max(a.x + 12, Math.min(a.x + a.w - 12, tx));
    return 'M' + r1(x0) + ' ' + r1(cy(a)) + (x0 !== tx ? 'H' + r1(tx) : '') + 'V' + r1(cy(b));
  }
  function wires(grid, plots, lay) {
    var old = grid.querySelector('svg.ws-wires'); if (old) old.remove();
    var B = boxes(grid), W = grid.scrollWidth, H = grid.scrollHeight, out = [];
    function path(cls, d) { if (d) out.push('<path class="ws-w ' + cls + '" d="' + d + '"/>'); }
    if (lay.column) {
      columnWires(B, plots, lay, W, path);
      grid.insertAdjacentHTML('afterbegin', '<svg class="ws-wires" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true" focusable="false">' + out.join('') + '</svg>');
      return;
    }
    var row = plots.filter(function (p) { return SIGNAL[p.kind] && B[p.key]; }).sort(function (a, b) { return lay.place[a.key].col - lay.place[b.key].col; });
    row.forEach(function (a, k) {
      var b = row[k + 1]; if (!b) return;
      var A = B[a.key], Bb = B[b.key], P = a.kind === 'stage' ? B['plate' + a.stage] : null;
      // a valve's signal leaves at its plate: up through its load, across, and down into what follows
      if (P) path('sig', 'M' + r1(cx(A)) + ' ' + r1(cy(A)) + 'V' + r1(cy(P)) + 'H' + r1(cx(Bb)) + 'V' + r1(cy(Bb)));
      else path('sig', 'M' + r1(cx(A)) + ' ' + r1(cy(A)) + 'H' + r1(cx(Bb)));
    });
    var bp = B.bplus, bsp = B['bias-supply'], bf = B['bias-feed'], heat = B.heater;
    if (bsp && bf) path('dc dash', elbow(bsp, bf));
    plots.forEach(function (p) {
      if (p.kind !== 'stage' || !B[p.key]) return;
      var S = B[p.key], F = B['feed' + p.stage], P = B['plate' + p.stage], Bi = B['bias' + p.stage], Fl = B['fil' + p.stage];
      if (bp && F) path('dc', elbow(bp, F));
      if (F && P) path('dc', 'M' + r1(cx(F)) + ' ' + r1(cy(F)) + 'V' + r1(cy(P)));
      if (Bi) path('gnd', 'M' + r1(cx(S)) + ' ' + r1(cy(S)) + 'V' + r1(cy(Bi)));
      if (Fl) path('fil', 'M' + r1(cx(S) + 24) + ' ' + r1(cy(S)) + 'V' + r1(cy(Fl)));
      if (heat && p.heating === 'indirect') path('fil', elbow(heat, S, 24));
      if ((bf || bsp) && Bi && rowBias(plots, p.stage)) path('dc dash', elbow(bf || bsp, Bi, -24));
    });
    var svg = '<svg class="ws-wires" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true" focusable="false">' + out.join('') + '</svg>';
    grid.insertAdjacentHTML('afterbegin', svg);
  }
  function rowBias(plots, i) { var b = plots.filter(function (p) { return p.key === 'bias' + i; })[0]; return !!(b && b.module === 'fixed-bias'); }
  /* One column: a brass spine in the left gutter joins the signal plots, with a short tick into each, so a stage's own
     plots (load, feed, bias, filament) sit visibly off the signal path; a blue spine in the right gutter joins the B+
     to each feed. Straight lines only. */
  function columnWires(B, plots, lay, W, path) {
    var at = function (p) { return lay.place[p.key].row; };
    var sig = plots.filter(function (p) { return SIGNAL[p.kind] && B[p.key]; }).sort(function (a, b) { return at(a) - at(b); });
    if (sig.length > 1) {
      var xs = 5;
      path('sig', 'M' + xs + ' ' + r1(cy(B[sig[0].key])) + 'V' + r1(cy(B[sig[sig.length - 1].key])));
      sig.forEach(function (p) { var b = B[p.key]; path('sig', 'M' + xs + ' ' + r1(cy(b)) + 'H' + r1(b.x)); });
    }
    var feeds = plots.filter(function (p) { return /^feed\d+$/.test(p.key) && B[p.key]; });
    if (B.bplus && feeds.length) {
      var xr = W - 5, ys = feeds.map(function (p) { return cy(B[p.key]); }).concat([cy(B.bplus)]);
      path('dc', 'M' + xr + ' ' + r1(Math.min.apply(null, ys)) + 'V' + r1(Math.max.apply(null, ys)));
      feeds.concat([{ key: 'bplus' }]).forEach(function (p) { var b = B[p.key]; path('dc', 'M' + xr + ' ' + r1(cy(b)) + 'H' + r1(b.x + b.w)); });
    }
  }

  // ------------------------------------------------------------------ a set's picture, as on the box
  /* The design built, drawn small: its plots where the board puts them, a block for each brick (a lit bulb for each
     valve), and the board's straight wires behind them, brass for the signal, blue for the supplies, grey for the
     returns. rec: a record on the board (Board.open). Returns SVG markup w px wide and, given h, in a w x h frame with the
     board centred in it (rows of cards stay even); its words go in the caller's text. */
  function picture(rec, cat, w, h) {
    var plots = Bd.project(rec, cat).filter(function (p) { return p.bricks.length || p.kind === 'stage'; }), lay = layout(plots);
    var CW = 30, CH = 22, GX = 6, GY = 8, W = lay.cols * CW + (lay.cols - 1) * GX, H = lay.rows * CH + (lay.rows - 1) * GY;
    var box = {}, out = [], f = function (v) { return Math.round(v * 10) / 10; };
    plots.forEach(function (p) { var q = lay.place[p.key]; if (q) box[p.key] = { x: (q.col - 1) * (CW + GX), y: (q.row - 1) * (CH + GY), w: q.span * CW + (q.span - 1) * GX, h: CH }; });
    var mid = function (b) { return [b.x + b.w / 2, b.y + b.h / 2]; };
    // the wires: along the signal row, and up and down each stage's column
    var row = plots.filter(function (p) { return SIGNAL[p.kind] && box[p.key]; }).sort(function (a, b) { return box[a.key].x - box[b.key].x; });
    if (row.length > 1) { var a0 = mid(box[row[0].key]), a1 = mid(box[row[row.length - 1].key]); out.push('<path class="w sig" d="M' + f(a0[0]) + ' ' + f(a0[1]) + 'H' + f(a1[0]) + '"/>'); }
    plots.forEach(function (p) {
      if (p.kind !== 'stage' || !box[p.key]) return;
      var c = mid(box[p.key]), up = ['feed', 'plate'].map(function (k) { return box[k + p.stage]; }).filter(Boolean), down = ['bias', 'fil'].map(function (k) { return box[k + p.stage]; }).filter(Boolean);
      var top = box.bplus && (box['feed' + p.stage] || box['plate' + p.stage]) ? box.bplus : up[0];
      if (top) out.push('<path class="w dc" d="M' + f(c[0]) + ' ' + f(top.y + top.h / 2) + 'V' + f(c[1]) + '"/>');
      if (down.length) out.push('<path class="w gnd" d="M' + f(c[0]) + ' ' + f(c[1]) + 'V' + f(down[down.length - 1].y + CH / 2) + '"/>');
    });
    // the plots, and a block for each brick along the bottom of its plot
    plots.forEach(function (p) {
      var b = box[p.key]; if (!b) return;
      out.push('<rect class="pp' + (SUPPLY[p.kind] ? ' sup' : '') + '" x="' + f(b.x) + '" y="' + f(b.y) + '" width="' + f(b.w) + '" height="' + CH + '" rx="3"/>');
      var valves = p.bricks.filter(function (x) { return x.type === 'valve'; }), rest = p.bricks.filter(function (x) { return x.type !== 'valve'; });
      valves.forEach(function (x, i) { var cx = b.x + b.w / 2 + (i - (valves.length - 1) / 2) * 12; out.push('<circle class="glow" cx="' + f(cx) + '" cy="' + f(b.y + CH / 2) + '" r="8.5"/><circle class="bulb" cx="' + f(cx) + '" cy="' + f(b.y + CH / 2) + '" r="5"/>'); });
      var n = Math.min(rest.length, Math.max(1, Math.floor((b.w - 6) / 7))), x0 = b.x + (b.w - (n * 7 - 2)) / 2;
      for (var i = 0; i < n; i++) out.push('<rect class="bk' + (SUPPLY[p.kind] ? ' sup' : '') + '" x="' + f(x0 + i * 7) + '" y="' + f(b.y + CH - 9) + '" width="5" height="5" rx="1"/>');
    });
    h = h || Math.round(w * (H + 8) / (W + 8));
    return '<svg class="ws-pic" width="' + w + '" height="' + h + '" viewBox="-4 -4 ' + (W + 8) + ' ' + (H + 8) + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">' + out.join('') + '</svg>';
  }

  // ------------------------------------------------------------------ the tray
  function trayFace(b, cat) {
    if (b.type === 'valve') return { name: b.label, line: (b.face || '').replace(' W plate', ' W') || (b.role === 'output' ? 'output valve' : 'small valve') };
    if (b.generic) {
      var t = cat.types[b.type], f = t && t.fields && t.fields[0], fc = face(b, cat);
      return { name: t ? t.label : b.label, line: [f ? fieldWords(f, b.v[f.id]) : '', fc.rating].filter(Boolean).join(', ') || (t && t.note ? 'set it on the board' : '') };
    }
    if (b.type === 'board') return { name: b.label, line: b.third ? 'board, third-party design' : 'board' };
    if (b.type === 'rectifier') return { name: b.label, line: b.face || 'rectifier' };
    if (b.type === 'source' || b.type === 'load') return { name: b.label, line: b.type === 'source' ? 'source' : b.v && b.v.kind === 'line' ? 'next amplifier' : b.v && b.v.kind };
    var fc2 = face(b, cat);
    return { name: b.label, line: [b.maker, fc2.value, b.shows != null ? fc2.rating : ''].filter(Boolean).join(', ') };
  }
  function trayBrick(b, cat, on, idx) {
    var f = trayFace(b, cat), off = b.sim === false;
    return '<button type="button" class="ws-tb t-' + esc(b.type) + (off ? ' off' : '') + '" data-bk="' + esc(b.key) + '" tabindex="' + (idx === 0 ? 0 : -1) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
           (off ? ' aria-disabled="true"' : '') + ' aria-label="' + esc(f.name + (f.line ? ', ' + f.line : '') + (off ? '. Not yet. ' + (b.more || K.cap(b.why || 'the simulator cannot run it') + '.') : '')) + '">' +
           '<span class="ws-tg">' + glyph(b, cat) + '</span><span class="ws-tn">' + esc(f.name) + '</span><span class="ws-tl">' + esc(off ? b.why || '' : f.line || '') + '</span></button>';
  }

  root.BoardView = { face: face, moduleWords: moduleWords, wave: wave, evIcon: evIcon, fieldWords: fieldWords, glyph: glyph, layout: layout, grown: grown, picture: picture, html: html, wires: wires, litOn: litOn, trayBrick: trayBrick, trayFace: trayFace, stressWords: stressWords, SUPPLY: SUPPLY };
})(typeof self !== 'undefined' ? self : this);
