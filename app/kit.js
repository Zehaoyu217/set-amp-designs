/* SET amp designs: the drawing kit. window.Kit. Plain JavaScript, no dependencies. Code licence: MIT.
   Grown from .specs/platform/prototypes/kit.js.

   What is in here:
   - one clock: every moving thing on a page reads the same phase, so views stay in step;
   - the glyph library: one drawing per kind of part, used in schematics, module views and layout plans;
   - wires that refuse to be anything but horizontal or vertical;
   - small scopes (one cycle of a waveform with a cursor on the shared phase);
   - drawings made at the figure's real pixel width, so type never shrinks on a phone. */
(function (root) {
  'use strict';

  var C = { bg: '#17181b', panel: '#1c1d21', tint: '#26272c', line: '#3a3b3e', grid: '#2a2b2f', text: '#ece9e2', muted: '#a29f97',
            faint: '#6f6c66', brass: '#c49d5c', brass2: '#d9b574', hot: '#e07a5f', hotSoft: '#e8a58f', dc: '#7fa6c9', ok: '#8fcfab', wire: '#b9b6ae' };
  var TAU = 2 * Math.PI;

  /* sentence case for a label written in lower case; symbols (ra, rp, gm, µ) and names stay as written */
  function cap(s) { s = String(s == null ? '' : s); return /^[a-z]/.test(s) && !/^(ra|rp|gm|mu)(\W|$)/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function r1(v) { return String(Math.round(v * 10) / 10); }
  function pts(p) { return p.map(function (q) { return r1(q[0]) + ',' + r1(q[1]); }).join(' '); }

  // ------------------------------------------------------------------ numbers with units
  function sig(v, n) { if (!isFinite(v)) return '-'; if (v === 0) return '0'; var s = Number(v.toPrecision(n || 3)); return String(s); }
  function volts(v, n) { var a = Math.abs(v); return a >= 1 ? sig(v, n) + ' V' : a >= 1e-3 ? sig(v * 1e3, n) + ' mV' : sig(v * 1e6, n) + ' µV'; }
  function amps(i, n) { var a = Math.abs(i); return a >= 1 ? sig(i, n) + ' A' : sig(i * 1e3, n) + ' mA'; }
  function ohms(r, n) { return r >= 1e6 ? sig(r / 1e6, n) + ' MΩ' : r >= 1e3 ? sig(r / 1e3, n) + ' kΩ' : sig(r, n) + ' Ω'; }
  function watts(p, n) { return Math.abs(p) >= 1 ? sig(p, n) + ' W' : sig(p * 1e3, n) + ' mW'; }
  function pct(x, n) { return sig(100 * x, n || 2) + ' %'; }
  function farads(c, n) { return c >= 1e-6 ? sig(c * 1e6, n) + ' µF' : c >= 1e-9 ? sig(c * 1e9, n) + ' nF' : sig(c * 1e12, n) + ' pF'; }
  function henries(l, n) { return l >= 1 ? sig(l, n) + ' H' : sig(l * 1e3, n) + ' mH'; }
  function hertz(f, n) { return f >= 1000 ? sig(f / 1000, n) + ' kHz' : sig(f, n) + ' Hz'; }

  // ------------------------------------------------------------------ text and wires
  function T(x, y, s, o) {
    o = o || {};
    return '<text x="' + r1(x) + '" y="' + r1(y) + '"' + (o.cls ? ' class="' + o.cls + '"' : '') + (o.anchor ? ' text-anchor="' + o.anchor + '"' : '') +
      (o.size ? ' style="font-size:' + o.size + 'px"' : '') + (o.id ? ' id="' + o.id + '"' : '') + '>' + esc(s) + '</text>';
  }
  /* A wire is a list of points. Every run must be horizontal or vertical: the drawing law is checked here,
     so a slanted connector is a console error, not a matter of taste. */
  function orth(p, what) {
    for (var i = 1; i < p.length; i++) {
      if (Math.abs(p[i][0] - p[i - 1][0]) > 0.05 && Math.abs(p[i][1] - p[i - 1][1]) > 0.05) console.error('slanted ' + what + ': ' + JSON.stringify(p));
    }
  }
  function wire(p, cls) { orth(p, 'wire'); return '<polyline class="w' + (cls ? ' ' + cls : '') + '" points="' + pts(p) + '"/>'; }
  function dot(x, y, cls) { return '<circle class="jn' + (cls ? ' ' + cls : '') + '" cx="' + r1(x) + '" cy="' + r1(y) + '" r="2.4"/>'; }
  /* Moving marks along a path. kind: 'sig' (brass) or 'dc' (blue). speed in px per second: for standing current
     it is proportional to the current, so 30 mA visibly moves faster than 13 mA. */
  function flow(p, kind, speed, id) {
    orth(p, 'flow');
    return '<polyline class="flow ' + kind + '"' + (id ? ' id="' + id + '"' : '') + ' style="--dur:' + (14 / Math.max(speed, 1)).toFixed(3) + 's" points="' + pts(p) + '"/>';
  }
  function line(x1, y1, x2, y2, stroke, w, dash) {
    return '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '" stroke="' + stroke + '" stroke-width="' + (w || 1) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
  }

  // ------------------------------------------------------------------ glyph library
  /* Each glyph is drawn about (x, y) and documents its pins. Curves live inside glyphs only (a valve's envelope,
     a winding's turns); whatever joins two glyphs is a straight wire. Sizes are fixed in px: glyphs do not scale. */
  var G = {};
  // resistor: IEC box. vertical pins (x, y-14) (x, y+14); horizontal pins (x-14, y) (x+14, y)
  G.resistor = function (x, y, horiz) {
    return horiz ? '<rect class="gl-fill" x="' + r1(x - 14) + '" y="' + r1(y - 5) + '" width="28" height="10"/>'
                 : '<rect class="gl-fill" x="' + r1(x - 5) + '" y="' + r1(y - 14) + '" width="10" height="28"/>';
  };
  // capacitor: two plates. vertical pins (x, y-3) (x, y+3); horizontal pins (x-3, y) (x+3, y)
  G.capacitor = function (x, y, horiz) {
    return horiz ? '<path class="gl" d="M' + r1(x - 3) + ' ' + r1(y - 9) + 'v18M' + r1(x + 3) + ' ' + r1(y - 9) + 'v18"/>'
                 : '<path class="gl" d="M' + r1(x - 9) + ' ' + r1(y - 3) + 'h18M' + r1(x - 9) + ' ' + r1(y + 3) + 'h18"/>';
  };
  // winding: turns from (x, y0) to (x, y1), bulging to side (+1 right, -1 left)
  G.winding = function (x, y0, y1, side) {
    var n = Math.max(2, Math.round((y1 - y0) / 12)), r = (y1 - y0) / n / 2, d = 'M' + r1(x) + ' ' + r1(y0);
    for (var i = 0; i < n; i++) d += 'a' + r1(r) + ' ' + r1(r) + ' 0 0 ' + (side > 0 ? 1 : 0) + ' 0 ' + r1(2 * r);
    return '<path class="gl" d="' + d + '"/>';
  };
  // choke: a horizontal winding from (x0, y) to (x1, y), turns upward, with a core line above
  G.choke = function (x0, x1, y) {
    var n = Math.max(3, Math.round((x1 - x0) / 12)), r = (x1 - x0) / n / 2, d = 'M' + r1(x0) + ' ' + r1(y);
    for (var i = 0; i < n; i++) d += 'a' + r1(r) + ' ' + r1(r) + ' 0 0 1 ' + r1(2 * r) + ' 0';
    return '<path class="gl" d="' + d + '"/><path class="gl" d="M' + r1(x0) + ' ' + r1(y - r - 4) + 'H' + r1(x1) + '"/>';
  };
  // transformer: primary at x-10, secondary at x+10, core between. pins p (x-10, y0|y1), s (x+10, y0|y1)
  G.transformer = function (x, y0, y1) {
    return G.winding(x - 10, y0, y1, 1) + G.winding(x + 10, y0, y1, -1) +
      '<path class="gl" d="M' + r1(x - 1.5) + ' ' + r1(y0) + 'V' + r1(y1) + 'M' + r1(x + 1.5) + ' ' + r1(y0) + 'V' + r1(y1) + '"/>';
  };
  /* triode, radius 28. pins: grid (x-28, y), plate (x, y-28);
     indirectly heated: cathode (x, y+28); directly heated (dh): filament legs (x-8, y+28) and (x+8, y+28).
     o.plateDy: how far above the centre the plate is drawn (12; a pentode raises it to make room for its grids) */
  G.triode = function (x, y, o) {
    o = o || {};
    var py = y - (o.plateDy || 12);
    var s = '<circle class="gl-fill" cx="' + r1(x) + '" cy="' + r1(y) + '" r="28"' + (o.id ? ' id="' + o.id + '"' : '') + '/>';
    s += '<path class="gl" d="M' + r1(x - 13) + ' ' + r1(py) + 'h26M' + r1(x) + ' ' + r1(py) + 'V' + r1(y - 28) + '"/>';                     // plate
    s += '<path class="gl" stroke-dasharray="5 4" d="M' + r1(x - 17) + ' ' + r1(y) + 'h34"/><path class="gl" d="M' + r1(x - 28) + ' ' + r1(y) + 'h11"/>'; // grid
    if (o.dh) s += '<path class="gl" d="M' + r1(x - 8) + ' ' + r1(y + 28) + 'V' + r1(y + 22) + 'L' + r1(x) + ' ' + r1(y + 10) + 'L' + r1(x + 8) + ' ' + r1(y + 22) + 'V' + r1(y + 28) + '"/>';
    else s += '<path class="gl" d="M' + r1(x - 11) + ' ' + r1(y + 12) + 'h22M' + r1(x) + ' ' + r1(y + 12) + 'V' + r1(y + 28) + '"/>';
    return s;
  };
  // rectifier diode pointing right: pins (x-8, y) and (x+8, y)
  G.diode = function (x, y, id) {
    return '<path class="gl-fill"' + (id ? ' id="' + id + '"' : '') + ' d="M' + r1(x - 7) + ' ' + r1(y - 7) + 'L' + r1(x + 6) + ' ' + r1(y) + 'L' + r1(x - 7) + ' ' + r1(y + 7) + 'Z"/>' +
      '<path class="gl" d="M' + r1(x + 7) + ' ' + r1(y - 7) + 'v14"/>';
  };
  // ground: pin (x, y)
  G.ground = function (x, y) {
    return '<path class="gl" d="M' + r1(x - 9) + ' ' + r1(y) + 'h18M' + r1(x - 6) + ' ' + r1(y + 4) + 'h12M' + r1(x - 3) + ' ' + r1(y + 8) + 'h6"/>';
  };
  // terminal or jack: pin anywhere on the ring of radius 7
  G.jack = function (x, y) {
    return '<circle class="gl-fill" cx="' + r1(x) + '" cy="' + r1(y) + '" r="7"/><circle cx="' + r1(x) + '" cy="' + r1(y) + '" r="2.2" fill="' + C.text + '"/>';
  };
  // potentiometer: vertical resistor with a wiper from the right. pins (x, y-14) (x, y+14), wiper (x+20, y)
  G.pot = function (x, y) {
    return G.resistor(x, y) + '<path class="gl" d="M' + r1(x + 20) + ' ' + r1(y) + 'H' + r1(x + 8) + 'M' + r1(x + 12) + ' ' + r1(y - 4) + 'L' + r1(x + 7) + ' ' + r1(y) + 'L' + r1(x + 12) + ' ' + r1(y + 4) + '"/>';
  };
  /* board: a module drawn closed. A second line under the top edge marks "this is a module, open it".
     x, y is the top-left corner. Text is the caller's. */
  G.board = function (x, y, w, h, o) {
    o = o || {};
    return '<rect class="gl-fill" x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(w) + '" height="' + r1(h) + '" rx="3"' + (o.id ? ' id="' + o.id + '"' : '') + '/>' +
      '<path class="gl" stroke-width="1" d="M' + r1(x + 3) + ' ' + r1(y + 4) + 'H' + r1(x + w - 3) + '"/>';
  };
  // a net flag at a wire's end: "this wire goes on at the flag with the same name"
  G.flagW = function (text) { return text.length * 6.7 + 18; };   // the whole flag, point included: lay rows out with it
  G.flag = function (x, y, text, side) {
    var w = text.length * 6.7 + 12;
    return side < 0 ? '<path class="gl" stroke-width="1" d="M' + r1(x) + ' ' + r1(y) + 'l-6 -8h' + r1(-w) + 'v16h' + r1(w) + 'z"/>' + T(x - 10, y + 4, text, { anchor: 'end' })
                    : '<path class="gl" stroke-width="1" d="M' + r1(x) + ' ' + r1(y) + 'l6 -8h' + r1(w) + 'v16h' + r1(-w) + 'z"/>' + T(x + 10, y + 4, text);
  };

  // pentode: the grids in their order from the cathode up: control grid (pin (x-28, y), as a triode's), screen grid
  // (pin left, (x-28, y-6)), suppressor (tied to the cathode inside), then the plate. Other pins as a triode's
  G.pentode = function (x, y, o) {
    o = o || {};
    var s = G.triode(x, y, { dh: o.dh, id: o.id, plateDy: 16 });
    s += '<path class="gl" stroke-dasharray="3 3" d="M' + r1(x - 15) + ' ' + r1(y - 6) + 'h30"/><path class="gl" d="M' + r1(x - 28) + ' ' + r1(y - 6) + 'h13"/>';
    s += '<path class="gl" stroke-dasharray="1.5 3" d="M' + r1(x - 13) + ' ' + r1(y - 11) + 'h26"/>';
    return s;
  };
  // n-channel MOSFET, drain at the top (x, y-20), source at the bottom (x, y+20), gate at the left (x-18, y)
  G.mosfet = function (x, y) {
    return '<path class="gl" d="M' + r1(x - 18) + ' ' + r1(y) + 'H' + r1(x - 9) + 'M' + r1(x - 9) + ' ' + r1(y - 10) + 'V' + r1(y + 10) +
      'M' + r1(x - 5) + ' ' + r1(y - 12) + 'V' + r1(y + 12) + 'M' + r1(x - 5) + ' ' + r1(y - 8) + 'H' + r1(x) + 'V' + r1(y - 20) +
      'M' + r1(x - 5) + ' ' + r1(y + 8) + 'H' + r1(x) + 'V' + r1(y + 20) + '"/>';
  };
  // a diode pointing down: anode (x, y-8), cathode (x, y+8)
  G.diodeDown = function (x, y, o) {
    o = o || {};
    return '<path class="gl-fill"' + (o.id ? ' id="' + o.id + '"' : '') + ' d="M' + r1(x - 7) + ' ' + r1(y - 7) + 'L' + r1(x + 7) + ' ' + r1(y - 7) + 'L' + r1(x) + ' ' + r1(y + 6) + 'Z"/>' +
      '<path class="gl" d="M' + r1(x - 7) + ' ' + r1(y + 7) + 'h14"/>' + (o.led ? '<path class="gl" stroke-width="1" d="M' + r1(x + 9) + ' ' + r1(y - 2) + 'l5 -5M' + r1(x + 9) + ' ' + r1(y + 3) + 'l5 -5"/>' : '');
  };
  // a voltage reference, drawn as a gas regulator tube: anode above, cold cathode below, a dot for the gas. pins (x, y-12) (x, y+12)
  G.reference = function (x, y) {
    return '<circle class="gl-fill" cx="' + r1(x) + '" cy="' + r1(y) + '" r="12"/><path class="gl" d="M' + r1(x) + ' ' + r1(y - 12) + 'V' + r1(y - 5) + 'M' + r1(x - 6) + ' ' + r1(y - 5) + 'h12M' + r1(x) + ' ' + r1(y + 12) + 'V' + r1(y + 8) + '"/>' +
      '<circle class="gl" cx="' + r1(x) + '" cy="' + r1(y + 5) + '" r="3" fill="none"/><circle cx="' + r1(x + 6.5) + '" cy="' + r1(y + 1) + '" r="1.4" fill="' + C.wire + '"/>';
  };
  // the same job done by zener diodes, cathode up. pins (x, y-12) (x, y+12)
  G.zener = function (x, y) {
    return '<path class="gl-fill" d="M' + r1(x - 7) + ' ' + r1(y + 6) + 'L' + r1(x + 7) + ' ' + r1(y + 6) + 'L' + r1(x) + ' ' + r1(y - 5) + 'Z"/><path class="gl" d="M' + r1(x) + ' ' + r1(y - 12) + 'V' + r1(y - 5) + 'M' + r1(x - 10) + ' ' + r1(y - 2) + 'L' + r1(x - 7) + ' ' + r1(y - 5) + 'H' + r1(x + 7) + 'L' + r1(x + 10) + ' ' + r1(y - 8) + 'M' + r1(x) + ' ' + r1(y + 6) + 'V' + r1(y + 12) + '"/>';
  };
  // meter: a circle with an M. pins (x, y-11) (x, y+11)
  G.meter = function (x, y) {
    return '<circle class="gl-fill" cx="' + r1(x) + '" cy="' + r1(y) + '" r="11"/>' + T(x, y + 4, 'mA', { anchor: 'middle', size: 9 });
  };
  // a line-level source or a next amplifier as a terminal pair is just G.jack; a speaker as a box and cone
  G.speaker = function (x, y) {
    return '<path class="gl-fill" d="M' + r1(x - 6) + ' ' + r1(y - 8) + 'h7v16h-7z"/><path class="gl" d="M' + r1(x + 1) + ' ' + r1(y - 8) + 'L' + r1(x + 11) + ' ' + r1(y - 16) + 'V' + r1(y + 16) + 'L' + r1(x + 1) + ' ' + r1(y + 8) + '"/>';
  };
  // headphones: a band over two cups, centred on x; y is the top of the cups
  G.phones = function (x, y) {
    return '<path class="gl" d="M' + r1(x - 10) + ' ' + r1(y + 3) + 'V' + r1(y - 3) + 'A10 10 0 0 1 ' + r1(x + 10) + ' ' + r1(y - 3) + 'V' + r1(y + 3) + '"/>' +
      '<path class="gl-fill" d="M' + r1(x - 13) + ' ' + r1(y) + 'h6v11h-6zM' + r1(x + 7) + ' ' + r1(y) + 'h6v11h-6z"/>';
  };

  // ------------------------------------------------------------------ the clock
  /* One phase for the page, 0..1 over one cycle of the test tone. Everything that moves subscribes.
     With prefers-reduced-motion the clock starts stopped; the scrub control still steps through the cycle. */
  var reduced = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var q = (root.location && root.location.search || '').match(/[?&]still=([0-9.]+)/);
  var clock = { phase: q ? +q[1] : 0.12, playing: !reduced && !q, period: 3600, subs: [], keep: [], still: !!q };
  // subscribe: fn(phase) on every frame while playing and on every set(); returns the function that unsubscribes.
  // Page subscriptions are dropped by clock.clear() when the page changes; keep: true survives it.
  clock.on = function (fn, keep) {
    clock.subs.push(fn); if (keep) clock.keep.push(fn); fn(clock.phase);
    return function () { clock.off(fn); };
  };
  clock.off = function (fn) { var i = clock.subs.indexOf(fn); if (i >= 0) clock.subs.splice(i, 1); };
  clock.clear = function () { clock.subs = clock.keep.slice(); clock.ui = null; };
  clock.emit = function () { for (var i = 0; i < clock.subs.length; i++) clock.subs[i](clock.phase); if (clock.ui) clock.ui(); };
  clock.set = function (p) { clock.phase = ((p % 1) + 1) % 1; clock.emit(); };
  clock.play = function (on) {
    clock.playing = on; clock.last = null;
    root.document.documentElement.classList.toggle('paused', !on);
    if (clock.ui) clock.ui();
  };
  function frame(ts) {
    if (clock.playing) {
      if (clock.last != null) { clock.phase = (clock.phase + Math.min(ts - clock.last, 100) / clock.period) % 1; clock.emit(); }
      clock.last = ts;
    }
    root.requestAnimationFrame(frame);
  }
  if (root.requestAnimationFrame) root.requestAnimationFrame(frame);
  if (root.document) root.document.documentElement.classList.toggle('paused', !clock.playing);

  // play / pause and a scrub control, written into el
  function transport(el, label) {
    el.innerHTML = '<button class="btn" type="button" aria-pressed="false"></button>' +
      '<label class="ctl grow"><span class="row"><span>' + esc(label || 'Position in the cycle') + '</span><output></output></span>' +
      '<input type="range" min="0" max="1" step="0.005" aria-label="' + esc(label || 'Position in the cycle') + '"></label>';
    el.classList.add('controls');
    var b = el.querySelector('button'), r = el.querySelector('input'), o = el.querySelector('output');
    b.addEventListener('click', function () { clock.play(!clock.playing); });
    r.addEventListener('input', function () { clock.play(false); clock.set(+r.value); });
    clock.ui = function () {
      b.textContent = clock.playing ? 'Pause' : 'Play'; b.setAttribute('aria-pressed', String(clock.playing));
      if (root.document.activeElement !== r) r.value = clock.phase;
      o.textContent = Math.round(clock.phase * 360) + '°';
    };
    clock.ui();
  }

  // ------------------------------------------------------------------ scopes
  /* One cycle of a waveform in a w x h strip, drawn from the engine's samples (sample k is the value at phase k/N).
     The cursor rides the shared clock. o: { id, color, ref (a second, faint waveform), zero (draw the zero line) } */
  var scopes = {};
  function at(samples, phase) {
    var N = samples.length, u = (((phase % 1) + 1) % 1) * N, k = Math.floor(u), f = u - k;
    return samples[k % N] * (1 - f) + samples[(k + 1) % N] * f;
  }
  function scope(x, y, w, h, samples, o) {
    o = o || {};
    var N = samples.length, lo = Infinity, hi = -Infinity, i;
    for (i = 0; i < N; i++) { if (samples[i] < lo) lo = samples[i]; if (samples[i] > hi) hi = samples[i]; }
    if (o.symmetric !== false) { var m = Math.max(Math.abs(lo), Math.abs(hi)) || 1; lo = -m; hi = m; }
    if (o.range) { lo = o.range[0]; hi = o.range[1]; }
    if (hi - lo < 1e-12) { hi += 1; lo -= 1; }
    var X = function (ph) { return x + w * ph; }, Y = function (v) { return y + h - h * (v - lo) / (hi - lo); };
    function path(a) { var d = ''; for (var k = 0; k <= N; k++) d += (k ? 'L' : 'M') + r1(X(k / N)) + ' ' + r1(Y(a[k % N])); return d; }
    var s = '';
    if (o.zero !== false && lo < 0 && hi > 0) s += line(x, Y(0), x + w, Y(0), C.line, 1);
    if (o.ref) s += '<path d="' + path(o.ref) + '" fill="none" stroke="' + C.faint + '" stroke-width="1"/>';
    s += '<path d="' + path(samples) + '" fill="none" stroke="' + (o.color || C.brass) + '" stroke-width="1.5" stroke-linejoin="round"/>';
    if (o.id) {
      s += '<circle id="' + o.id + '" r="3.2" fill="' + (o.color || C.brass) + '" stroke="' + C.panel + '" stroke-width="1"/>';
      scopes[o.id] = { X: X, Y: Y, a: samples };
    }
    return s;
  }
  /* light(id, samples): the element with this id is lit (class "lit") while its samples, one cycle of them on the
     page's clock, stand above half their peak: a diode while it conducts, a rectifier while it charges C1 */
  var lights = {};
  function light(id, samples) {
    var hi = 0; for (var i = 0; i < samples.length; i++) hi = Math.max(hi, Math.abs(samples[i]));
    lights[id] = { a: samples, on: hi * 0.25 };
    return '';
  }
  clock.on(function (ph) {
    if (!root.document) return;
    for (var id in scopes) {
      var e = root.document.getElementById(id); if (!e) { delete scopes[id]; continue; }
      e.setAttribute('cx', r1(scopes[id].X(ph))); e.setAttribute('cy', r1(scopes[id].Y(at(scopes[id].a, ph))));
    }
    for (var lid in lights) {
      var g = root.document.getElementById(lid); if (!g) { delete lights[lid]; continue; }
      var L = lights[lid], v = Math.abs(L.a[Math.floor((((ph % 1) + 1) % 1) * L.a.length) % L.a.length]);
      g.classList.toggle('lit', L.on > 0 && v > L.on);
    }
  }, true);

  // ------------------------------------------------------------------ drawing at the real width
  /* draw(width) returns { h, svg }. The figure is redrawn when its width changes, at 1 px per unit:
     on a phone the drawing is laid out again for the narrow width, it is not shrunk. */
  var observers = [];
  function fit(el, draw) {
    var last = -1;
    function go() {
      var w = Math.floor(el.clientWidth); if (!w || w === last) return; last = w;
      var d = draw(w);
      el.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + Math.ceil(d.h) + '" viewBox="0 0 ' + w + ' ' + Math.ceil(d.h) + '" role="img"' +
        (d.label ? ' aria-label="' + esc(d.label) + '"' : '') + '>' + d.svg + '</svg>';
      if (d.after) d.after(el);
      clock.emit();
    }
    go();
    if (root.ResizeObserver) { var ro = new root.ResizeObserver(go); ro.observe(el); observers.push(ro); }
    else root.addEventListener('resize', go);
    return { redraw: function () { last = -1; go(); }, width: function () { return last; } };
  }
  // drop every page-level subscription and observer (the app calls this when the page changes)
  function reset() {
    clock.clear();
    observers.forEach(function (o) { o.disconnect(); }); observers = [];
    for (var id in scopes) delete scopes[id];
    for (var lid in lights) delete lights[lid];
  }

  function niceStep(span, target) {
    var raw = span / (target || 6), p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  }

  root.Kit = { C: C, TAU: TAU, esc: esc, cap: cap, r1: r1, pts: pts, sig: sig, volts: volts, amps: amps, ohms: ohms, watts: watts, pct: pct,
               farads: farads, henries: henries, hertz: hertz,
               T: T, wire: wire, dot: dot, flow: flow, line: line, G: G, clock: clock, transport: transport, scope: scope, at: at, light: light,
               fit: fit, reset: reset, niceStep: niceStep, reduced: reduced };
})(typeof self !== 'undefined' ? self : this);
