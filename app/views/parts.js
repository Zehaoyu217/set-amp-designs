/* SET amp designs: the parts of the Workshop as objects (GAME.md section 26). Each brick is drawn as the thing it is,
   seen from the front and a little above, standing on the breadboard: glass valves in their type's outline with their
   filaments, laminated iron, cans, film capacitors, resistors in the colour bands of their value, boards, a volume
   knob, a speaker. Outlines are the typical proportions of each class, drawn for recognition, not dimensions.
   sprite(b, cat) -> { w, h, html }: an inline SVG whose origin is the middle of the part's foot, w px wide and h tall
   above it. The page colours the live parts (filament, cone, lamps) by class. defs() gives the shared gradients once.
   In the browser window.PartArt (after kit.js and catalogue.js). Code licence: MIT. */
(function (root) {
  'use strict';
  var K = root.Kit, esc = K.esc;
  function r(v) { return Math.round(v * 10) / 10; }
  function rect(x, y, w, h, rx, cls, extra) { return '<rect x="' + r(x) + '" y="' + r(y) + '" width="' + r(w) + '" height="' + r(h) + '"' + (rx ? ' rx="' + r(rx) + '"' : '') + (cls ? ' class="' + cls + '"' : '') + (extra || '') + '/>'; }
  function path(d, cls, extra) { return '<path d="' + d + '"' + (cls ? ' class="' + cls + '"' : '') + (extra || '') + '/>'; }
  function ell(cx, cy, rx, ry, cls, extra) { return '<ellipse cx="' + r(cx) + '" cy="' + r(cy) + '" rx="' + r(rx) + '" ry="' + r(ry) + '"' + (cls ? ' class="' + cls + '"' : '') + (extra || '') + '/>'; }
  function text(x, y, s, size, cls, anchor) { return '<text x="' + r(x) + '" y="' + r(y) + '" font-size="' + r(size) + '" text-anchor="' + (anchor || 'middle') + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(s) + '</text>'; }
  // text that fits a width: the print shrinks to 7.5 px, then drops its last word
  function fit(s, w, size, least) { s = String(s || ''); var u = 0.6, low = least || 7.5, z = Math.min(size, w / Math.max(1, s.length * u)); if (z < low) { z = low; var n = Math.floor(w / (z * u)); if (s.length > n) s = s.slice(0, Math.max(1, n - 1)).replace(/[\s,:]+$/, '') + '…'; } return { s: s, z: z }; }

  // a label on one line, or on two when it is long: [[line, size], ...]
  function lines(s, w, size) {
    var one = fit(s, w, size); if (one.z > 8.2 && one.s.indexOf('…') < 0) return [[one.s, one.z]];
    var ws = String(s).split(/\s+/); if (ws.length < 2) return [[one.s, one.z]];
    var best = null; for (var i = 1; i < ws.length; i++) { var a = ws.slice(0, i).join(' '), b = ws.slice(i).join(' '), m = Math.max(a.length, b.length); if (!best || m < best.m) best = { m: m, a: a, b: b }; }
    var z = Math.min(size, w / (best.m * 0.6)), fa = fit(best.a, w, Math.max(7.5, z)), fb = fit(best.b, w, Math.max(7.5, z));
    return [[fa.s, Math.min(fa.z, fb.z)], [fb.s, Math.min(fa.z, fb.z)]];
  }

  // ------------------------------------------------------------------ shared paint
  function defs() {
    var lg = function (id, a, stops) { return '<linearGradient id="' + id + '" x1="' + a[0] + '" y1="' + a[1] + '" x2="' + a[2] + '" y2="' + a[3] + '">' + stops.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"' + (s[2] != null ? ' stop-opacity="' + s[2] + '"' : '') + '/>'; }).join('') + '</linearGradient>'; };
    var rg = function (id, stops, extra) { return '<radialGradient id="' + id + '"' + (extra || '') + '>' + stops.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"' + (s[2] != null ? ' stop-opacity="' + s[2] + '"' : '') + '/>'; }).join('') + '</radialGradient>'; };
    return '<svg class="pa-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>' +
      lg('pa-glass', [0, 0, 1, 0], [[0, '#dfe8ea', 0.34], [0.12, '#dfe8ea', 0.1], [0.5, '#c9d6d9', 0.05], [0.86, '#aebdc1', 0.1], [1, '#dfe8ea', 0.3]]) +
      lg('pa-shine', [0, 0, 1, 0], [[0, '#fff', 0], [0.3, '#fff', 0.5], [1, '#fff', 0]]) +
      lg('pa-getter', [0, 0, 0, 1], [[0, '#c3c8ca', 0.75], [0.6, '#7f868a', 0.5], [1, '#5a6064', 0]]) +
      lg('pa-plate', [0, 0, 1, 0], [[0, '#2b2c2e'], [0.45, '#46484b'], [1, '#232426']]) +
      lg('pa-bake', [0, 0, 1, 0], [[0, '#0f0f10'], [0.3, '#35302c'], [0.55, '#231f1c'], [1, '#0c0c0d']]) +
      lg('pa-brass', [0, 0, 1, 0], [[0, '#6b5230'], [0.3, '#e3c48a'], [0.6, '#b98f4d'], [1, '#5c4627']]) +
      lg('pa-brassv', [0, 0, 0, 1], [[0, '#e6c98f'], [0.5, '#b98f4d'], [1, '#6b5230']]) +
      lg('pa-metal', [0, 0, 1, 0], [[0, '#4a4c50'], [0.3, '#c9ccce'], [0.55, '#8f9396'], [1, '#3c3e41']]) +
      lg('pa-blue', [0, 0, 1, 0], [[0, '#1d2a38'], [0.35, '#47637f'], [0.6, '#2f4358'], [1, '#17212c']]) +
      lg('pa-black', [0, 0, 1, 0], [[0, '#141516'], [0.35, '#3a3b3e'], [0.6, '#242528'], [1, '#101112']]) +
      lg('pa-blackv', [0, 0, 0, 1], [[0, '#3b3c40'], [0.4, '#26272a'], [1, '#161719']]) +
      lg('pa-film', [0, 0, 0, 1], [[0, '#f0d79a'], [0.35, '#d6ae62'], [1, '#8a6532']]) +
      lg('pa-carbon', [0, 0, 0, 1], [[0, '#e4d2ae'], [0.45, '#c9b083'], [1, '#8c754e']]) +
      lg('pa-ceramic', [0, 0, 0, 1], [[0, '#f1eee6'], [0.5, '#d5d0c4'], [1, '#9c978b']]) +
      lg('pa-lam', [0, 0, 0, 1], [[0, '#8a8d91'], [0.12, '#5c5f63'], [1, '#3a3c3f']]) +
      lg('pa-copper', [0, 0, 0, 1], [[0, '#d08a55'], [0.5, '#a3622f'], [1, '#6b3d1c']]) +
      lg('pa-paper', [0, 0, 0, 1], [[0, '#efe6d2'], [1, '#cfc4aa']]) +
      lg('pa-panel', [0, 0, 0, 1], [[0, '#303136'], [1, '#1b1c1f']]) +
      lg('pa-pcb', [0, 0, 0, 1], [[0, '#23272a'], [1, '#121416']]) +
      lg('pa-slate', [0, 0, 0, 1], [[0, '#3a3c41'], [0.5, '#303236'], [1, '#282a2e']]) +
      lg('pa-wood', [0, 0, 0, 1], [[0, '#3a2c22'], [0.5, '#2b2019'], [1, '#1e1611']]) +
      rg('pa-glow', [[0, '#ffd9a0', 0.95], [0.25, '#ffb05c', 0.75], [0.6, '#ff8b33', 0.28], [1, '#ff7a1f', 0]]) +
      rg('pa-gas', [[0, '#ecd4ff', 0.9], [0.3, '#b98cf0', 0.62], [0.7, '#8450d8', 0.22], [1, '#6a35c8', 0]]) +
      rg('pa-pool', [[0, '#ffb164', 0.55], [0.4, '#ff9140', 0.22], [1, '#ff7a1f', 0]]) +
      rg('pa-cone', [[0, '#101112'], [0.35, '#2b2c2f'], [0.36, '#1c1d1f'], [0.92, '#34363a'], [1, '#141516']]) +
      rg('pa-knob', [[0, '#4b4c51'], [0.7, '#2a2b2e'], [1, '#101112']], ' cx="0.38" cy="0.32" r="0.75"') +
      rg('pa-jewel', [[0, '#fff2d8'], [0.35, '#ffb95a'], [1, '#8a3f0c']], ' cx="0.4" cy="0.35" r="0.7"') +
      '</defs></svg>';
  }
  function svg(w, h, body, cls) {
    return '<svg class="pa' + (cls ? ' ' + cls : '') + '" width="' + r(w) + '" height="' + r(h + 6) + '" viewBox="' + r(-w / 2) + ' ' + r(-h) + ' ' + r(w) + ' ' + r(h + 6) + '" aria-hidden="true" focusable="false">' + body + '</svg>';
  }
  function out(w, h, body, cls) { return { w: w, h: h, html: svg(w, h, body, cls) }; }

  // ------------------------------------------------------------------ valves
  /* Outlines by class: st the shouldered bulb of the 1930s power valves; globe the round bulb of the 1920s; tube a
     straight octal or loctal envelope; mini all glass, its pins through the button (7, 9 and 12 pins, and the 6C33C);
     can a metal shell; tall a transmitting valve. [class, width, height with base, base, caps on top], as the valve's own
     sheet describes it (base in its record). Every valve in the bank is named here (tests/workshop.test.js); one
     that is not yet takes its class from its kind and size. */
  var FORM = {
    '300b': ['st', 66, 160, 'ceramic'], '2a3': ['st', 56, 140, 'bakelite'], '45': ['st', 52, 132, 'bakelite'], '50': ['st', 58, 146, 'bakelite'], '6a3': ['st', 54, 138, 'bakelite'],
    '6b4g': ['st', 54, 138, 'octal'], ad1: ['st', 56, 142, 'bakelite'], px4: ['st', 54, 140, 'bakelite'], 'rs242-h': ['st', 46, 120, 'bakelite'], px25: ['st', 62, 152, 'bakelite'], '46': ['globe', 60, 140, 'bakelite'], '71a': ['st', 50, 126, 'bakelite'],
    '10': ['globe', 58, 138, 'brass'], '801a': ['st', 54, 140, 'brass'], '01a': ['globe', 56, 124, 'brass'], '26': ['globe', 54, 122, 'bakelite'], '27': ['globe', 52, 118, 'bakelite'], '30': ['globe', 40, 100, 'bakelite'],
    '6c6': ['st', 44, 132, 'bakelite', 'cap'], '12hg7': ['mini', 36, 84], r120: ['st', 54, 146, 'octal'], '813': ['tall', 72, 196, 'brass', 'cap'], eml20a: ['st', 62, 152, 'ceramic'], '845': ['tall', 60, 178, 'brass'], '211': ['tall', 60, 178, 'brass'],
    kt88: ['tube', 54, 142, 'octal'], '6sn7gta': ['tube', 40, 104, 'octal'], '6sl7gt': ['tube', 40, 104, 'octal'], '6j5': ['tube', 38, 98, 'octal'], '6c5': ['can', 38, 92, 'octal'], '6sj7': ['can', 38, 92, 'octal'],
    '6as7g': ['st', 60, 148, 'octal'], '6080': ['tube', 46, 122, 'octal'], '6n13s': ['st', 60, 148, 'octal'], '6l6gc': ['tube', 46, 126, 'octal'], '6bl7gta': ['tube', 42, 112, 'octal'], '6ah4gt': ['tube', 42, 112, 'octal'], '6ck4': ['tube', 42, 112, 'octal'],
    '4p1l': ['tube', 40, 108, 'loctal'], '2p29l': ['tube', 36, 98, 'loctal'], '2z27l': ['tube', 36, 98, 'loctal'], '3b7': ['tube', 36, 96, 'loctal'], c3g: ['can', 40, 98, 'loctal'], '6em7': ['tube', 42, 110, 'octal'],
    '12b4a': ['mini', 30, 84], '6c4': ['mini', 24, 66], '6s4a': ['mini', 30, 86], '417a': ['mini', 28, 76], d3a: ['mini', 28, 78], e180f: ['mini', 28, 78], ef86: ['mini', 28, 76], '6au6': ['mini', 24, 64], '6aq5a': ['mini', 26, 78],
    ecc99: ['mini', 30, 92], '7044': ['mini', 30, 88], '5687': ['mini', 30, 88], '5965': ['mini', 30, 84], '12au7a': ['mini', 30, 82], '12at7': ['mini', 30, 82], '12ax7a': ['mini', 30, 82], '6922': ['mini', 28, 78], e88cc: ['mini', 28, 78], e182cc: ['mini', 30, 86], '6cg7': ['mini', 30, 84], '6dn7': ['tube', 42, 110, 'octal'],
    '56': ['st', 44, 118, 'bakelite'], '76': ['st', 44, 118, 'bakelite'], '4606': ['st', 54, 134, 'bakelite'], '6em7-1': ['tube', 42, 110, 'octal'], '6em7-2': ['tube', 42, 110, 'octal'], '6gl7': ['tube', 42, 110, 'octal'], '6n7': ['tube', 40, 104, 'octal'],
    '26a7': ['tube', 40, 96, 'octal'], el34: ['tube', 38, 126, 'octal'], '6cb5a': ['tube', 46, 130, 'octal', 'cap'], '7193': ['tube', 36, 88, 'octal', 'caps'], '6n6p': ['mini', 30, 88], '6ag9': ['mini', 34, 82], '6ge5': ['mini', 44, 100], '6c33c': ['mini', 72, 146]
  };
  function formOf(t) {
    var f = FORM[t && t.id]; if (f) return f;
    var pa = (t && t.limits && t.limits.pa_w) || 3, dh = /directly heated/.test((t && t.kind) || '') && !/indirectly/.test(t.kind);
    return dh ? ['st', pa > 20 ? 64 : 54, pa > 20 ? 158 : 134, 'bakelite'] : pa > 6 ? ['tube', 42, 112, 'octal'] : ['mini', 29, 82];
  }
  function bulb(kind, w, y0, top) {
    var a = w / 2, h = y0 - top, n = kind === 'st' ? a * 0.62 : kind === 'globe' ? a * 0.58 : a;
    if (kind === 'st') return 'M' + r(-n) + ' ' + r(y0) + 'C' + r(-n) + ' ' + r(y0 - h * 0.1) + ' ' + r(-a) + ' ' + r(y0 - h * 0.1) + ' ' + r(-a) + ' ' + r(y0 - h * 0.24) +
      'V' + r(y0 - h * 0.56) + 'C' + r(-a) + ' ' + r(y0 - h * 0.68) + ' ' + r(-a * 0.62) + ' ' + r(y0 - h * 0.7) + ' ' + r(-a * 0.6) + ' ' + r(y0 - h * 0.8) +
      'C' + r(-a * 0.6) + ' ' + r(top + h * 0.02) + ' ' + r(-a * 0.36) + ' ' + r(top) + ' 0 ' + r(top) + 'C' + r(a * 0.36) + ' ' + r(top) + ' ' + r(a * 0.6) + ' ' + r(top + h * 0.02) + ' ' + r(a * 0.6) + ' ' + r(y0 - h * 0.8) +
      'C' + r(a * 0.62) + ' ' + r(y0 - h * 0.7) + ' ' + r(a) + ' ' + r(y0 - h * 0.68) + ' ' + r(a) + ' ' + r(y0 - h * 0.56) + 'V' + r(y0 - h * 0.24) + 'C' + r(a) + ' ' + r(y0 - h * 0.1) + ' ' + r(n) + ' ' + r(y0 - h * 0.1) + ' ' + r(n) + ' ' + r(y0) + 'Z';
    if (kind === 'globe') return 'M' + r(-n) + ' ' + r(y0) + 'C' + r(-n) + ' ' + r(y0 - h * 0.12) + ' ' + r(-a) + ' ' + r(y0 - h * 0.2) + ' ' + r(-a) + ' ' + r(y0 - h * 0.5) +
      'C' + r(-a) + ' ' + r(top + h * 0.12) + ' ' + r(-a * 0.55) + ' ' + r(top) + ' 0 ' + r(top) + 'C' + r(a * 0.55) + ' ' + r(top) + ' ' + r(a) + ' ' + r(top + h * 0.12) + ' ' + r(a) + ' ' + r(y0 - h * 0.5) +
      'C' + r(a) + ' ' + r(y0 - h * 0.2) + ' ' + r(n) + ' ' + r(y0 - h * 0.12) + ' ' + r(n) + ' ' + r(y0) + 'Z';
    var c = Math.min(a, h * 0.18);   // straight sides, a domed top
    return 'M' + r(-a) + ' ' + r(y0) + 'V' + r(top + c) + 'C' + r(-a) + ' ' + r(top + c * 0.35) + ' ' + r(-a * 0.55) + ' ' + r(top) + ' 0 ' + r(top) + 'C' + r(a * 0.55) + ' ' + r(top) + ' ' + r(a) + ' ' + r(top + c * 0.35) + ' ' + r(a) + ' ' + r(top + c) + 'V' + r(y0) + 'Z';
  }
  /* a gas regulator tube: a small shouldered bulb on an octal base, a rod inside a wide cylinder, and a violet glow
     between the two while it conducts */
  function regulator(b) {
    if (b.v && b.v.as === 'zener') return zeners(b.v.value);
    var w = 40, h = 104, bh = h * 0.24, y0 = -bh + 2, top = -h, gh = y0 - top, v = b.v || {}, name = { 75: '0A3', 90: '0B3', 105: '0C3', 150: '0D3' }[v.value] || (v.value ? r(v.value) + ' V' : 'VR'), cy = y0 - gh * 0.56, ch = gh * 0.34;
    var body = '<rect x="' + r(-w * 0.36) + '" y="' + r(-bh) + '" width="' + r(w * 0.72) + '" height="' + r(bh - 1) + '" rx="3" fill="url(#pa-bake)"/>' + ell(0, -bh, w * 0.36, 3, null, ' fill="rgba(255,255,255,.09)"');
    body += '<g class="works">' + path('M0 ' + r(cy - 5) + 'V' + r(y0), 'rod') + rect(-w * 0.24, cy, w * 0.48, ch, 2, 'plate', ' fill="url(#pa-plate)"') + '</g>' +
      '<g class="fil gas"><ellipse class="glow" cx="0" cy="' + r(cy + ch * 0.5) + '" rx="' + r(w * 0.5) + '" ry="' + r(ch * 0.86) + '" fill="url(#pa-gas)"/></g>' +
      path(bulb('st', w, y0, top), 'glass', ' fill="url(#pa-glass)"') + path('M' + r(-w * 0.34) + ' ' + r(top + gh * 0.36) + 'V' + r(top + gh * 0.72), 'shine');
    var fb = fit(name, w * 0.66, 12); body += text(0, -bh / 2 + fb.z * 0.36, fb.s, fb.z, 'pa-gold');
    return out(w + 10, h, body, 'v st gas');
  }
  // zener diodes in series: three glass beads in line between two posts, their voltage above them
  function zeners(v) {
    var w = 76, y = -24, body = path('M' + (-w / 2) + ' ' + y + 'H' + (w / 2), 'lead');
    for (var i = 0; i < 3; i++) { var x = -27 + i * 20; body += rect(x, y - 5, 14, 10, 4, null, ' fill="#7b2f22"') + rect(x + 1.5, y - 5, 2.6, 10, 0, null, ' fill="#141414"') + rect(x + 5, y - 3.4, 7, 1.6, 0.8, null, ' fill="rgba(255,255,255,.35)"'); }
    return out(w + 8, 48, body + post(-w / 2 + 3) + post(w / 2 - 3) + text(0, y - 9, v ? r(v) + ' V' : 'zener', 11.5, 'pa-tag'), 'd');
  }
  function valve(b, cat) {
    var t = cat.tubes[b.tube] || {}, F = formOf(t), kind = F[0], w = F[1], h = F[2], base = F[3], dh = !!(root.Work && root.Work.isDH(t));
    var name = b.retired ? b.tube : K.short ? K.short(t.name || b.tube) : String(t.name || b.tube).replace(/\s*\(.*\)\s*$/, '');
    var bh = base === 'brass' ? h * 0.2 : base === 'ceramic' ? h * 0.17 : base === 'octal' ? h * 0.24 : base === 'loctal' ? h * 0.14 : base ? h * 0.19 : h * 0.1;
    var bw = kind === 'st' ? w * 0.72 : kind === 'globe' ? w * 0.68 : kind === 'tall' ? w * 0.82 : kind === 'mini' ? w * 1.04 : w * 0.98;
    var y0 = -bh + 2, body = '';
    // the base: bakelite, brass, ceramic; a miniature sits straight in a small ceramic socket
    var bcls = base === 'brass' ? 'url(#pa-brass)' : base === 'ceramic' ? 'url(#pa-ceramic)' : kind === 'mini' ? 'url(#pa-ceramic)' : 'url(#pa-bake)';
    body += '<rect x="' + r(-bw / 2) + '" y="' + r(-bh) + '" width="' + r(bw) + '" height="' + r(bh - 1) + '" rx="' + (kind === 'mini' ? 2 : 3) + '" fill="' + bcls + '"/>' + ell(0, -bh, bw / 2, 3, null, ' fill="rgba(255,255,255,.09)"');
    if (kind === 'can') {
      var top = -h, cw = w * 0.92;
      body += rect(-cw / 2, top + 6, cw, h - bh - 4, 4, null, ' fill="url(#pa-metal)"') + ell(0, top + 7, cw / 2, 5, null, ' fill="#a7abae"') + ell(0, top + 5, cw * 0.18, 2.4, null, ' fill="#5d6164"');
      var fc = fit(name, cw - 4, 13); body += text(0, top + (h - bh) * 0.52, fc.s, fc.z, 'pa-ink');
      body += '<g class="fil can"><ellipse class="glow" cx="0" cy="' + r(-bh - 3) + '" rx="' + r(w * 0.7) + '" ry="7" fill="url(#pa-glow)"/></g>';
      return out(w + 8, h, body, 'v can');
    }
    var glassTop = -h, G = bulb(kind === 'tall' || kind === 'mini' ? 'tube' : kind, w, y0, glassTop), gh = y0 - glassTop;
    // the works: mica spacers, the plate with its ribs, the filament or cathode seen through it
    var pw = w * (kind === 'mini' ? 0.62 : 0.56), ph = gh * (kind === 'mini' ? 0.5 : kind === 'st' ? 0.4 : 0.44), py = y0 - gh * (kind === 'st' ? 0.62 : kind === 'globe' ? 0.7 : 0.72), px = -pw / 2;
    var inner = path('M' + r(-pw * 0.62) + ' ' + r(py - 4) + 'H' + r(pw * 0.62) + 'M' + r(-pw * 0.62) + ' ' + r(py + ph + 4) + 'H' + r(pw * 0.62), 'mica') +
      path('M' + r(-pw * 0.42) + ' ' + r(py + ph + 4) + 'V' + r(y0) + 'M' + r(pw * 0.42) + ' ' + r(py + ph + 4) + 'V' + r(y0), 'rod') +
      '<rect x="' + r(px) + '" y="' + r(py) + '" width="' + r(pw) + '" height="' + r(ph) + '" rx="2" class="plate" fill="url(#pa-plate)"/>' +
      path('M' + [0.18, 0.82].map(function (u) { return r(px + pw * u) + ' ' + r(py + 1) + 'V' + r(py + ph - 1); }).join('M'), 'rib') + rect(px, py, pw, ph, 2, 'hot');
    // a directly heated valve shows its filament running up and down the plate; an indirectly heated one glows at the cathode's ends
    var fil = '', x0 = px + pw * 0.24, x1 = px + pw * 0.76, yt = py - 3, yb = py + ph + 3, strands = kind === 'mini' ? 0 : 4;
    if (dh) { var d = ''; for (var i = 0; i < strands; i++) { var xa = x0 + (x1 - x0) * i / strands, xb = x0 + (x1 - x0) * (i + 0.5) / strands; d += (i ? 'L' : 'M') + r(xa) + ' ' + r(yb) + 'L' + r(xb) + ' ' + r(yt); } d += 'L' + r(x1) + ' ' + r(yb); fil = path(d, 'wire'); }
    else fil = path('M' + r(-pw * 0.14) + ' ' + r(yb + 1) + 'V' + r(yb - 3) + 'M' + r(pw * 0.14) + ' ' + r(yb + 1) + 'V' + r(yb - 3) + 'M' + r(-pw * 0.14) + ' ' + r(yt - 1) + 'V' + r(yt + 3) + 'M' + r(pw * 0.14) + ' ' + r(yt - 1) + 'V' + r(yt + 3), 'wire heat');
    var glow = '<g class="fil">' + ell(0, py + ph * 0.5, pw * 0.95, ph * 0.72, 'glow', ' fill="url(#pa-glow)"') + fil + '</g>';
    // a metal cap on the top of the bulb: a small one is the control grid's, a transmitting valve's is its plate's
    if (F[4]) { var cw2 = kind === 'tall' ? 16 : 10; (F[4] === 'caps' ? [-w * 0.24, w * 0.24] : [0]).forEach(function (cx) { body += rect(cx - cw2 / 2, glassTop - (cx ? 4 : 7), cw2, 9, 2, null, ' fill="url(#pa-metal)"'); }); }
    var tip = kind === 'mini' ? path('M-2.4 ' + r(glassTop + 1) + 'L0 ' + r(glassTop - 4) + 'L2.4 ' + r(glassTop + 1) + 'Z', null, ' fill="rgba(210,222,226,.35)"') : '';
    body += '<g class="works">' + inner + '</g>' + glow +
      path(G, 'glass', ' fill="url(#pa-glass)"') + tip +
      // the getter's silver under the dome, and a long reflection down the left side
      '<g clip-path="inset(0)">' + ell(0, glassTop + gh * (kind === 'st' ? 0.1 : 0.08), w * (kind === 'st' ? 0.26 : 0.36), gh * 0.08, null, ' fill="url(#pa-getter)"') + '</g>' +
      path('M' + r(-w * 0.34) + ' ' + r(glassTop + gh * 0.26) + 'C' + r(-w * 0.4) + ' ' + r(glassTop + gh * 0.45) + ' ' + r(-w * 0.4) + ' ' + r(glassTop + gh * 0.62) + ' ' + r(-w * 0.33) + ' ' + r(glassTop + gh * 0.74), 'shine');
    // printed on the glass, whole: a suffix that does not fit goes first (12AX7-A reads 12AX7)
    if (kind === 'mini') { var fm = fit(name, w - 5, 11, 6.8); if (/…$/.test(fm.s)) fm = fit(name.replace(/-[A-Z]{1,3}$/, ''), w - 5, 11, 6.8); body += text(0, y0 - gh * 0.17, fm.s, fm.z, 'pa-print'); }
    else { var fb = fit(name, bw - 6, 12.5); if (/…$/.test(fb.s)) fb = fit(name, bw - 4, 12.5, 6.6); if (/…$/.test(fb.s)) fb = fit(name.replace(/-[A-Z]{1,3}$/, ''), bw - 6, 12.5); body += text(0, -bh / 2 + fb.z * 0.36, fb.s, fb.z, base === 'brass' || base === 'ceramic' ? 'pa-ink' : 'pa-gold'); }
    if (b.units > 1) body += text(0, glassTop + gh * 0.98, '× ' + b.units, 11, 'pa-gold');
    return out(w + 12, h, body, 'v ' + kind + (dh ? ' dh' : ''));
  }

  // ------------------------------------------------------------------ passives
  var BAND = ['#1b1b1b', '#6b3e1f', '#b3322a', '#c96a1f', '#d1b53a', '#3f7d43', '#34588f', '#6b4a8a', '#7d7d7d', '#e8e6e0'];
  // the four bands of a resistor's value: two digits, the power of ten, 5 % gold
  function bandsOf(v) {
    if (!(v > 0)) return null;
    var e = Math.floor(Math.log10(v)) - 1, m = Math.round(v / Math.pow(10, e)); if (m >= 100) { m = Math.round(m / 10); e++; }
    var mult = e >= 0 ? (e < 10 ? BAND[e] : null) : e === -1 ? '#c49d5c' : e === -2 ? '#b9bcbe' : null;
    return mult ? [BAND[Math.floor(m / 10)], BAND[m % 10], mult, '#c49d5c'] : null;
  }
  function ohms(v) { return K.ohms(v, 3); }
  function resistor(b) {
    var v = b.v && (b.v.value != null ? b.v.value : b.v.r_ohm), W = b.rating || 0, big = W >= 5 || (b.part && W === 0), w = big ? 92 : 72, bh = big ? 20 : 15, y = -11 - bh, body = '';
    body += path('M' + r(-w / 2) + ' ' + r(y + bh / 2) + 'H' + r(w / 2), 'lead');
    if (big) {
      body += rect(-w / 2 + 8, y, w - 16, bh, 3, null, ' fill="url(#pa-ceramic)"') + rect(-w / 2 + 8, y, 7, bh, 2, null, ' fill="url(#pa-brass)"') + rect(w / 2 - 15, y, 7, bh, 2, null, ' fill="url(#pa-brass)"');
      var f = fit(v != null ? ohms(v) + (W ? '  ' + W + ' W' : '') : '–', w - 38, 11.5); body += text(0, y + bh / 2 + f.z * 0.36, f.s, f.z, 'pa-ink');
    } else {
      body += path('M' + r(-w / 2 + 12) + ' ' + r(y + 2) + 'q0 -2 3 -2h4q3 1.6 6 1.6h' + r(w - 50) + 'q3 0 6 -1.6h4q3 0 3 2v' + r(bh - 4) + 'q0 2 -3 2h-4q-3 -1.6 -6 -1.6h-' + r(w - 50) + 'q-3 0 -6 1.6h-4q-3 0 -3 -2z', null, ' fill="url(#pa-carbon)"');
      var bands = bandsOf(v);
      if (bands) bands.forEach(function (c, i) { var x = i < 3 ? -w / 2 + 18 + i * 9 : w / 2 - 22; body += rect(x, y + 0.6, 4, bh - 1.2, 0, null, ' fill="' + c + '"'); });
    }
    body += post(-w / 2 + 3) + post(w / 2 - 3);
    if (!big) body += text(0, y - 4, v != null ? ohms(v) : '–', 11.5, 'pa-tag');
    return out(w + 8, 34 + (big ? 6 : 14), body, 'r');
  }
  // a straight run of bus bar between two posts: a plate wired to the next grid, no capacitor (E18)
  function link() {
    var w = 80;
    return out(w + 8, 34, path('M' + r(-w / 2) + ' -18H' + r(w / 2), null, ' stroke="#8a6b3e" stroke-width="5" fill="none"') + path('M' + r(-w / 2) + ' -19H' + r(w / 2), null, ' stroke="#e6c98f" stroke-width="1.6" fill="none"') +
      post(-w / 2 + 3) + post(w / 2 - 3) + text(0, -25, 'wire', 11.5, 'pa-tag'), 'l');
  }
  // a brass binding post, where leads end
  function post(x) { return rect(x - 3, -13, 6, 13, 1.5, null, ' fill="url(#pa-brass)"') + ell(x, -13, 4.4, 2, null, ' fill="#e6c98f"'); }
  function capacitor(b, supply) {
    var v = b.v && (b.v.value != null ? b.v.value : b.v.c_uF), V = b.rating, film = !(supply || v >= 4) || (V == null && v < 4), body = '';
    if (film) {
      var w = v >= 1 ? 92 : 80, bh = v >= 1 ? 26 : 21, y = -9 - bh;
      body += path('M' + r(-w / 2) + ' ' + r(y + bh / 2) + 'H' + r(w / 2), 'lead') + rect(-w / 2 + 9, y, w - 18, bh, 9, null, ' fill="url(#pa-film)"') +
        ell(-w / 2 + 13, y + bh / 2, 4, bh / 2 - 1, null, ' fill="#a9843f"') + rect(-w / 2 + 20, y + 3, w - 42, 3, 1.5, null, ' fill="rgba(255,255,255,.35)"');
      var f = fit(v != null ? K.farads(v * 1e-6, 3) : '–', w - 40, 12); body += text(2, y + bh / 2 + 4, f.s, f.z, 'pa-ink');
      return out(w + 8, 40, body + post(-w / 2 + 3) + post(w / 2 - 3), 'c film');
    }
    var cw = v >= 100 ? 46 : v >= 22 ? 42 : 36, ch = v >= 100 ? 84 : v >= 22 ? 74 : 62;
    body += rect(-cw / 2, -ch + 4, cw, ch - 4, 4, null, ' fill="url(#pa-blue)"') + ell(0, -ch + 5, cw / 2, 5, null, ' fill="#9aa3ab"') + path('M' + r(-cw * 0.2) + ' ' + r(-ch + 5) + 'H' + r(cw * 0.2) + 'M0 ' + r(-ch + 3) + 'V' + r(-ch + 7), 'vent') +
      rect(-cw / 2 + 2, -ch * 0.62, cw - 4, 2, 0, null, ' fill="#c9d2d8" opacity=".5"');
    var f1 = fit(v != null ? K.farads(v * 1e-6, 3) : '–', cw - 6, 12), f2 = V ? fit(V + ' V', cw - 8, 10) : null;
    body += text(0, -ch * 0.42, f1.s, f1.z, 'pa-print') + (f2 ? text(0, -ch * 0.42 + 13, f2.s, f2.z, 'pa-print dim') : '');
    return out(cw + 6, ch, body, 'c can');
  }
  // laminated iron: the core with its lamination lines, the winding in copper and paper, feet with their screws
  function iron(w, h, label, sub, cls) {
    var body = '', lam = '', y = -h + 4, ch = h - 12;
    for (var i = 4; i < w - 4; i += 3) lam += 'M' + r(-w / 2 + i) + ' ' + r(y + 2) + 'V' + r(y + ch - 2);
    body += rect(-w / 2 - 6, -8, w + 12, 8, 2, null, ' fill="#2a2b2e"') + ell(-w / 2, -4, 2.6, 1.6, null, ' fill="#c49d5c"') + ell(w / 2, -4, 2.6, 1.6, null, ' fill="#c49d5c"') +
      rect(-w / 2, y, w, ch, 2, null, ' fill="url(#pa-lam)"') + path(lam, 'lams') + rect(-w / 2, y, w, 3, 1, null, ' fill="rgba(255,255,255,.18)"');
    var bw = Math.min(w - 6, Math.max(w * 0.62, 50)), bh = ch * 0.74, by = y + (ch - bh) / 2;
    body += rect(-bw / 2, by, bw, bh, 5, null, ' fill="url(#pa-copper)"') + path('M' + [0.16, 0.32, 0.5, 0.68, 0.84].map(function (u) { return r(-bw / 2 + 2) + ' ' + r(by + bh * u) + 'H' + r(bw / 2 - 2); }).join('M'), 'turns') +
      rect(-bw / 2 - 2, by + bh * 0.24, bw + 4, bh * 0.52, 2, null, ' fill="url(#pa-paper)"');
    var f1 = fit(label, bw, 12.5), f2 = sub ? fit(sub, bw, 9.5) : null;
    body += text(0, by + bh * (f2 ? 0.48 : 0.56), f1.s, f1.z, 'pa-ink') + (f2 ? text(0, by + bh * 0.48 + 10.5, f2.s, f2.z, 'pa-ink dim') : '');
    return out(w + 14, h, body, 'iron ' + (cls || ''));
  }
  // E34: an input transformer: a drawn mu-metal can on a small board
  function muCan(label) {
    var w = 68, h = 40, f = fit(label, w - 14, 13);
    return out(w + 10, h + 8, rect(-w / 2 - 4, -8, w + 8, 6, 1.5, null, ' fill="#23372c"') + rect(-w / 2, -h - 4, w, h - 4, 5, null, ' fill="url(#pa-lam)"') + rect(-w / 2, -h - 4, w, h - 4, 5, null, ' fill="#a9adb2" opacity=".55"') +
      rect(-w / 2 + 2, -h - 3, w - 4, 3, 1.5, null, ' fill="rgba(255,255,255,.35)"') + rect(-w / 2, -13, w, 1.4, 0, null, ' fill="rgba(0,0,0,.35)"') + text(0, -h * 0.5, f.s, f.z, 'pa-ink'), 'iron');
  }
  function transformer(b, cat) {
    var v = b.v || {}, tap = (v.taps || []).filter(function (q) { return q.id === v.tap; })[0];
    if (b.type === 'interstage-transformer') return iron(74, 76, v.ratio != null ? '1 : ' + Math.round(100 / v.ratio) / 100 : 'interstage', 'interstage');
    if (b.type === 'input-transformer') return muCan('1 : ' + r(v.ratio || 4));
    if (b.type === 'winding') return iron(104, 98, (v.v_rms != null ? r(v.v_rms) + ' V' : 'mains'), v.wave === 'bridge' ? 'bridge' : v.wave === 'half' ? 'half wave' : 'centre tap', 'mains');
    if (b.type === 'choke') return iron(72, 70, v.l_h != null ? K.henries(v.l_h, 3) : 'choke', 'choke');
    if (b.type === 'heater-winding') return iron(66, 62, v.value != null ? r(v.value) + ' V' : 'heater', 'AC');
    return iron(104, 100, v.zp_ohm ? K.ohms(v.zp_ohm, 2) : tap && tap.ratio ? r(tap.ratio) + ' : 1' : v.ratio ? r(v.ratio) + ' : 1' : 'output', tap ? 'to ' + tap.id + ' Ω' : 'output', 'opt');
  }

  // ------------------------------------------------------------------ boards, panels, sources and loads
  // a board standing on its edge: black mask, gold pads, a heatsink where the module burns watts
  function board(label, sub, w, h, hot) {
    var body = rect(-w / 2, -h + 2, w, h - 8, 3, null, ' fill="url(#pa-pcb)"') + rect(-w / 2, -h + 2, w, 2, 1, null, ' fill="rgba(255,255,255,.14)"');
    for (var i = 0; i < 5; i++) body += ell(-w / 2 + 9 + i * (w - 18) / 4, -12, 2.6, 2.6, null, ' fill="#c49d5c"') + ell(-w / 2 + 9 + i * (w - 18) / 4, -12, 1, 1, null, ' fill="#121416"');
    if (hot) { body += rect(w / 2 - 26, -h - 4, 20, h * 0.62, 1, null, ' fill="#3f4246"'); for (var k = 0; k < 5; k++) body += rect(w / 2 - 25 + k * 4, -h - 4, 1.6, h * 0.62, 0, null, ' fill="#6d7176"'); }
    var fw = w - (hot ? 32 : 8), fx = -w / 2 + 4 + fw / 2, L = lines(label, fw - 6, 10.5), y1 = -h * 0.62 - (L.length - 1) * (sub ? 9.6 : 5), f2 = sub ? fit(sub, fw - 6, 9.5) : null;
    body += L.map(function (q, i) { return text(fx, y1 + i * (q[1] + 2), q[0], q[1], 'pa-print'); }).join('') + (f2 ? text(fx, y1 + L.length * 11.5, f2.s, f2.z, 'pa-print dim') : '') +
      path('M' + r(-w / 2 + 8) + ' ' + r(-19) + 'h' + r(w * 0.3) + 'v3h' + r(w * 0.2), 'trace');
    body += rect(-w / 2 + 4, -6, 8, 6, 1, null, ' fill="#2a2b2e"') + rect(w / 2 - 12, -6, 8, 6, 1, null, ' fill="#2a2b2e"');
    return out(w + 6, h + 4, body, 'pcb');
  }
  // on a filament or a heater it is a small one: what stands behind it stays in sight
  function labSmall(b) {
    var w = 70, h = 50, v = b.v && b.v.value, body = rect(-w / 2, -h + 2, w, h - 6, 5, null, ' fill="url(#pa-panel)"') + rect(-w / 2 + 6, -h + 8, w - 12, 21, 2.5, null, ' fill="#0a0b0c"') + text(0, -h + 23, v != null ? K.sig(v, 3) + ' V' : '–', 13, 'pa-led') +
      text(0, -10, b.stated ? 'rail' : 'lab', 9, 'pa-print dim') + ell(w / 2 - 13, -12, 3.6, 3.6, null, ' fill="#b3322a"') + ell(-w / 2 + 13, -12, 3.6, 3.6, null, ' fill="#2b2c2f" stroke="#5a5c60"');
    return out(w + 6, h, body, 'lab');
  }
  function labSupply(b) {
    var w = 122, h = 88, v = b.v && b.v.value, body = rect(-w / 2, -h + 2, w, h - 6, 6, null, ' fill="url(#pa-panel)"') + rect(-w / 2 + 4, -h + 6, w - 8, h - 14, 4, null, ' fill="#141517"');
    body += rect(-w / 2 + 12, -h + 14, w - 24, 30, 3, null, ' fill="#0a0b0c"') + text(0, -h + 36, v != null ? K.sig(v, 3) + ' V' : '–', 18, 'pa-led') +
      ell(-w / 2 + 26, -24, 7, 7, null, ' fill="url(#pa-knob)"') + path('M' + r(-w / 2 + 26) + ' -24L' + r(-w / 2 + 30) + ' -29', 'dial') +
      ell(w / 2 - 40, -22, 5.4, 5.4, null, ' fill="#b3322a"') + ell(w / 2 - 22, -22, 5.4, 5.4, null, ' fill="#2b2c2f" stroke="#5a5c60"') + text(-8, -20, b.stated ? 'rail' : 'lab', 9.5, 'pa-print dim') + rect(-w / 2 + 8, -5, 8, 5, 1, null, ' fill="#0c0d0e"') + rect(w / 2 - 16, -5, 8, 5, 1, null, ' fill="#0c0d0e"');
    return out(w + 6, h, body, 'lab');
  }
  // the volume control: a knob on a small upright panel with its engraved scale
  function knobPanel(label, w, h, k) {
    var body = rect(-w / 2, -h + 2, w, h - 4, 5, null, ' fill="url(#pa-panel)"') + rect(-w / 2, -h + 2, w, 2, 1, null, ' fill="rgba(255,255,255,.16)"'), cy = -h * 0.55, R = k || 17, d = '';
    for (var i = 0; i <= 10; i++) { var a = (-225 + 27 * i) * Math.PI / 180, q = i % 5 ? 3 : 5; d += 'M' + r(Math.cos(a) * (R + 3)) + ' ' + r(cy + Math.sin(a) * (R + 3)) + 'L' + r(Math.cos(a) * (R + 3 + q)) + ' ' + r(cy + Math.sin(a) * (R + 3 + q)); }
    body += path(d, 'ticks') + ell(0, cy + 2, R + 1, R + 1, null, ' fill="rgba(0,0,0,.45)"') + ell(0, cy, R, R, null, ' fill="url(#pa-knob)"') + ell(0, cy, R * 0.62, R * 0.62, null, ' fill="none" stroke="rgba(255,255,255,.08)"') +
      '<g class="pointer">' + path('M0 ' + r(cy - R + 2) + 'V' + r(cy - R * 0.45), 'dial') + '</g>';
    var f = fit(label, w - 6, 11); body += text(0, -7, f.s, f.z, 'pa-gold');
    return out(w + 6, h, body, 'knob');
  }
  function sourceBox(label) {
    var w = 90, h = 46, f = fit(label, w - 14, 11);
    return out(w + 6, h, rect(-w / 2, -h + 2, w, h - 6, 5, null, ' fill="url(#pa-panel)"') + rect(-w / 2, -h + 2, w, 2, 1, null, ' fill="rgba(255,255,255,.18)"') + text(0, -h + 20, f.s, f.z, 'pa-print') +
      ell(-24, -14, 4.6, 4.6, null, ' fill="url(#pa-brass)"') + ell(-24, -14, 1.8, 1.8, null, ' fill="#0c0d0e"') + ell(-10, -14, 4.6, 4.6, null, ' fill="url(#pa-brass)"') + ell(-10, -14, 1.8, 1.8, null, ' fill="#0c0d0e"') +
      ell(34, -14, 2.2, 2.2, 'lamp', ' fill="#8fcfab"') + rect(-w / 2 + 8, -4, 8, 4, 1, null, ' fill="#0c0d0e"') + rect(w / 2 - 16, -4, 8, 4, 1, null, ' fill="#0c0d0e"'), 'src');
  }
  function speaker(z) {
    var w = 116, h = 156;
    return out(w + 6, h, rect(-w / 2, -h, w, h - 4, 4, null, ' fill="url(#pa-wood)"') + rect(-w / 2, -h, w, 2, 1, null, ' fill="rgba(255,255,255,.14)"') + rect(-w / 2 + 7, -h + 8, w - 14, h - 20, 3, null, ' fill="#17120e"') +
      ell(0, -h + 32, 13, 13, null, ' fill="url(#pa-cone)"') + ell(0, -h + 32, 13, 13, null, ' fill="none" stroke="#8a6b3e"') +
      '<g class="cone">' + ell(0, -h + 92, 38, 38, null, ' fill="url(#pa-cone)"') + ell(0, -h + 92, 10, 10, null, ' fill="#0c0d0e"') + ell(0, -h + 92, 25, 25, null, ' fill="none" stroke="rgba(255,255,255,.06)"') + '</g>' + ell(0, -h + 92, 40, 40, null, ' fill="none" stroke="#b98f4d" stroke-width="2"') +
      text(0, -9, z, 11, 'pa-gold') + rect(-w / 2 + 10, -4, 10, 4, 1, null, ' fill="#0c0d0e"') + rect(w / 2 - 20, -4, 10, 4, 1, null, ' fill="#0c0d0e"'), 'load spk');
  }
  function phones(z) {
    var w = 112, h = 118;
    return out(w + 6, h, path('M-6 0V-34H6V0Z', null, ' fill="#232427"') + rect(-26, -8, 52, 8, 3, null, ' fill="url(#pa-black)"') +
      path('M-44 -52C-46 -108 46 -108 44 -52', null, ' fill="none" stroke="url(#pa-black)" stroke-width="8" stroke-linecap="round"') + path('M-42 -56C-44 -100 44 -100 42 -56', null, ' fill="none" stroke="#c49d5c" stroke-width="1.2" opacity=".7"') +
      '<g class="cone">' + rect(-54, -62, 24, 44, 10, null, ' fill="url(#pa-black)"') + rect(-35, -58, 9, 36, 4, null, ' fill="#4a3324"') + rect(30, -62, 24, 44, 10, null, ' fill="url(#pa-black)"') + rect(26, -58, 9, 36, 4, null, ' fill="#4a3324"') + '</g>' +
      text(0, -40, z, 11, 'pa-gold'), 'load phones');
  }

  /* The part as an object. ctx.supply: a part of a supply or a bias, whose larger capacitors are cans; ctx.blank: with
     nothing printed on it, for the ghost of a part still to come. */
  function sprite(b, cat, ctx) {
    var o = draw(b, cat, ctx || {}); if (ctx && ctx.blank) o = { w: o.w, h: o.h, html: o.html.replace(/<text[\s\S]*?<\/text>/g, '') };
    return o;
  }
  function draw(b, cat, ctx) {
    var v = b.v || {}, ty = b.type, m = b.module && cat.reg[b.module];
    if (ty === 'valve') return valve(b, cat);
    // E24: the valve on top of another: the stage's own type; in the bin, a plain octal with nothing printed on it
    if (ty === 'top-valve') { var tw = valve({ type: 'valve', tube: b.tube || '6sn7gta', units: 1 }, cat); return b.tube ? tw : { w: tw.w, h: tw.h, html: tw.html.replace(/<text[\s\S]*?<\/text>/g, '') }; }
    if (ty === 'resistor') return resistor(b);
    if (ty === 'link') return link();
    if (ty === 'capacitor') return capacitor(b, !!ctx.supply && !((v.value != null ? v.value : v.c_uF) < 4));
    if (ty === 'choke' || ty === 'winding' || ty === 'heater-winding' || ty === 'output-transformer' || ty === 'interstage-transformer' || ty === 'input-transformer') return transformer(b, cat);
    if (ty === 'pot') return knobPanel(v.value != null ? K.ohms(v.value, 3) : 'volume', 66, 78);
    if (ty === 'bias-pot') return knobPanel(v.value != null ? (v.value < 0 ? '−' : '') + r(Math.abs(v.value)) + ' V' : 'bias', 54, 58, 11);
    if (ty === 'lab-supply') return ctx && ctx.small ? labSmall(b) : labSupply(b);
    if (ty === 'source') { var s = cat.sources[b.source] || {}; return sourceBox(s.label || b.source || 'source'); }
    if (ty === 'load') {
      var L = cat.loads[b.load] || {}, z = K.ohms(b.own || L.ohms || 8, 3);
      return L.kind === 'headphone' ? phones(z) : L.kind === 'line' ? sourceBox('Next amplifier') : speaker(z);
    }
    if (ty === 'rectifier') {
      var rp = v.part && v.part !== 'si' ? cat.parts[v.part] : null;
      if (rp && rp.kind === 'rectifier valve') return valve({ type: 'valve', tube: '6bl7gta', retired: false, units: 1, name: rp.name }, { tubes: { '6bl7gta': { id: '6bl7gta', name: rp.name, kind: 'indirectly heated', limits: { pa_w: 12 } } } });
      return diodes();
    }
    if (ty === 'diode') return diodes(1);
    if (ty === 'reference') return regulator(b);
    if (ty === 'led' || ty === 'led-bias') return board(m ? m.short || m.name : 'LED bias', null, 62, 34);
    if (ty === 'board') {
      var name = b.retired ? b.module : m ? m.short || m.name : b.module, hot = /coleman|lm317|cv-filament|sshv2|salas|gyrator|follower/.test(b.module || ''), sub = '';
      ['filament_v', 'v_out', 'ia_mA', 'a'].forEach(function (k) { if (!sub && v[k] != null) sub = r(v[k]) + (k === 'ia_mA' ? ' mA' : k === 'a' ? ' A' : ' V'); });
      return board(name, sub, 92, 60, hot);
    }
    return board(ty.replace(/-/g, ' '), null, 74, 44);
  }
  function diodes(n) {
    var w = n === 1 ? 44 : 70, body = '', k = n === 1 ? 1 : 4, i;
    for (i = 0; i < k; i++) { var x = n === 1 ? 0 : -24 + i * 16; body += path('M' + x + ' 0V-30', 'lead') + rect(x - 4, -24, 8, 15, 2, null, ' fill="url(#pa-black)"') + rect(x - 4, -22, 8, 2.4, 0, null, ' fill="#c9ccce"'); }
    return out(w, 32, body, 'd');
  }

  root.PartArt = { sprite: sprite, defs: defs, bandsOf: bandsOf, formOf: formOf, FORM: FORM };
})(typeof self !== 'undefined' ? self : this);
