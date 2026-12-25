/* SET amp designs: the hands of the 3D bench (GAME.md section 27). Stands between the Workshop's page and the bench: it
   turns the record into a physical build (app/game/physical.js), shows it (app/views/bench3d.js), and turns what a
   finger or a mouse does there into the page's own moves: pick a part up, put it on a glowing place, open its card,
   and, what the flat board cannot do, take hold of a part and put it anywhere on either side of the deck.
   The flat board stays underneath as the page's own buttons, so the keyboard, a screen reader and the page's focus work
   as they did; what has the focus there lights up here.
   Workbench.mount(stage, api) -> { sync, live, phase, rect, litAt, act, on, close }. In the browser window.Workbench. MIT. */
(function (root) {
  'use strict';
  var KEEP = 'set-amp.bench', STEP = 2.5;
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function able() { try { var c = document.createElement('canvas'); return !!(root.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; } }
  // the player's choice of bench; 3D unless this device cannot, or the flat one was chosen
  function wanted() { var v = null; try { v = root.localStorage.getItem(KEEP); } catch (e) { /* private mode */ } if (/[?&]flat\b/.test(root.location.search)) v = 'flat'; return v !== 'flat' && !!root.Bench3D && able(); }
  function choose(flat) { try { root.localStorage.setItem(KEEP, flat ? 'flat' : '3d'); } catch (e) { /* the choice lasts for this page */ } }

  var ICON = {
    turn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12c0-3 3.6-5 8-5s8 2 8 5-3.6 5-8 5"/><path d="M15 14l-3 3 3 3"/></svg>',
    layers: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4M4 17l8 4 8-4"/></svg>',
    see: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.4-6 9-6 9 6 9 6-3.4 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/></svg>',
    box: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h18v8H3zM3 9l2.5-3h13L21 9M7 13h.01M12 13h5"/></svg>',
    whole: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg>'
  };

  // what is printed on a part: a valve's type, a named part's name, a transformer's or a choke's figures
  function short(n) { return String(n || '').replace(/\s*\(.*\)\s*$/, ''); }
  function partName(c, ct, tube) {
    var P = c.b && c.b.part && ct.parts[c.b.part], v = c.b && c.b.v || {}; if (c.type === 'valve' || c.gas) return tube(c.tube); if (P) return short(P.name); if (c.type === 'board') { var m = ct.reg[c.b.module]; return m ? m.short || m.name : c.b.module; }
    if (c.type === 'output-transformer') return v.zp_ohm ? (v.zp_ohm / 1000) + ' kΩ : ' + (v.tap || '8') + ' Ω' : 'Output'; if (c.type === 'input-transformer') return 'Step-up 1 : ' + (v.ratio || 4); if (c.type === 'interstage-transformer') return '1 : ' + (v.ratio ? +(1 / v.ratio).toPrecision(2) : 1);
    if (c.type === 'choke') return (v.l_h ? +(+v.l_h).toPrecision(3) + ' H' : 'Choke'); if (c.type === 'winding') return (v.v_rms ? Math.round(v.v_rms) + ' V' : 'Mains'); if (c.type === 'heater-winding') return (v.value || 6.3) + ' V'; if (c.type === 'lt-transformer') return 'Low voltage';
    return '';
  }

  function mount(stage, api) {
    var Ph = root.Physical, Bd = root.Board, box = document.createElement('div'), host, tags, tools, B = null, model = null, shown = null, dead = false, ghosts = [], still = /[?&]still\b/.test(root.location.search), calm = !!(root.Kit && root.Kit.reduced) || still;
    box.className = 'b3'; box.hidden = true;
    box.innerHTML = '<div class="b3-host"></div><svg class="b3-lines" aria-hidden="true"><path></path></svg><div class="b3-tags" aria-hidden="true"></div>' +
      '<div class="b3-tools" role="group" aria-label="The bench">' +
        '<button type="button" class="b3-t" data-b3="turn" aria-pressed="false" aria-keyshortcuts="U">' + ICON.turn + '<span>Turn over</span></button>' +
        '<label class="b3-t b3-lift">' + ICON.layers + '<span>Layers</span><input type="range" min="0" max="100" value="0" step="1" aria-label="Pull the layers apart"></label>' +
        '<button type="button" class="b3-t" data-b3="see" aria-pressed="false" aria-keyshortcuts="X">' + ICON.see + '<span>See through</span></button>' +
        '<button type="button" class="b3-t" data-b3="whole">' + ICON.whole + '<span>Whole amp</span></button>' +
        '<button type="button" class="b3-t" data-b3="chassis" aria-expanded="false" aria-controls="b3-panel">' + ICON.box + '<span>Chassis</span></button></div>' +
      '<div class="b3-panel" id="b3-panel" role="group" aria-label="Chassis" hidden></div><button type="button" class="btn small b3-skip" hidden>Skip</button>';
    stage.appendChild(box); host = box.querySelector('.b3-host'); tags = box.querySelector('.b3-tags'); tools = box.querySelector('.b3-tools');

    root.Bench3D.load(function () {
      if (dead) return;
      try { B = root.Bench3D.open(host, { name: nameOf, tag: tagOf, legend: function (c) { return api.tube(c.tube); }, still: calm, drawn: place, tick: beat, land: function (k) { if (api.land) api.land(k); } }); }
      catch (e) { api.flat('This browser could not start the 3D bench. Here is the flat one.'); return; }
      box.hidden = false; stage.classList.add('b3-on'); hands(); sync(); if (L && !L.error) { runs(); B.stage({ fil: 1, bplus: 1, plate: 1, sig: 1 }); } api.ready();
      document.getElementById('ws-world').addEventListener('focusin', seen);
    }, function () { api.flat('The 3D bench did not load. Here is the flat one.'); });

    // ------------------------------------------------------------------ what is printed on a part
    function cat() { return api.cat(); }
    function nameOf(c) { return partName(c, cat(), api.tube); }
    function tagOf(c) { return c.type === 'pot' ? 'Volume' : c.type === 'switch' ? 'Mains' : c.type === 'phones-jack' ? 'Phones' : c.type === 'posts' ? (c.ch === 'R' ? 'Right' : c.ch === 'L' ? 'Left' : '8 Ω') : c.type === 'rca' ? (c.out ? 'Out ' : 'In ') + (c.ch || '') : c.type === 'plug' ? (c.box ? 'To the amp' : 'Supply') : ''; }
    // a part's name in words, for the tag over it
    function words(c) {
      if (c.b) { var f = api.face(c.b); return { n: f.name, v: f.value && f.value !== f.name ? f.value : '' }; }
      return { n: { rca: c.out ? 'Output jack' : 'Input jack', posts: 'Loudspeaker posts', 'phones-jack': 'Headphone jack', inlet: 'Mains inlet', switch: 'Mains switch', 'hum-pot': 'Hum pot', 'lt-transformer': 'Low-voltage transformer', 'lab-supply': 'Supply from outside', diode: 'Silicon diode', plug: 'Umbilical' }[c.type] || 'Part', v: { L: 'left', R: 'right' }[c.ch] || (c.type === 'plug' ? c.terms.length + ' wires' : '') };
    }

    // ------------------------------------------------------------------ the build, as the record has it now
    function sync() {
      if (!B || dead) return; var rec = api.rec(), ui = api.ui();
      if (rec !== shown) { shown = rec; var was = model && model.split; model = Ph.build(rec, cat()); model.name = String(rec.name || 'My amplifier').slice(0, 30); box.classList.toggle('b3-in', !!model.inside); B.show(model); if (model.split && !was && slim()) B.focus(0); runs(); names(); panel(); }
      haunt(ui); mark(ui); face(ui); place();
    }
    // the bench shows the side the work is on: where the part in hand would go, or the part picked
    function slim() { return host.clientWidth < 620 && host.clientHeight > host.clientWidth * 0.8; }   // upright; a phone held sideways has room for both boxes
    function face(ui) {
      if (grab) return; var want = null, box = null;
      if (ui.hand) { var lit = ghosts.filter(function (g) { return g.lit; }), under = lit.filter(function (g) { return g.c.side === 'under' && !g.c.wall; }).length, best = lit.filter(function (g) { return g.sug; })[0]; if (lit.length) { want = best ? best.c.side : under * 2 > lit.length ? 'under' : 'top'; box = (best || lit[0]).c.box || 0; if (lit.some(function (g) { return (g.c.box || 0) !== box; })) box = best ? box : null; } }
      else if (ui.sel) { var c = partOf(ui.sel.key, ui.sel.n); if (c && !c.wall) want = c.side; if (c) box = c.box; }
      if (model.split && box != null && B.focus() != null && B.focus() !== box) B.focus(box);
      if (want && want !== B.side()) { turn(want); if (ui.hand && api.turned) api.turned(want); }
    }
    function turn(side) { B.turn(side || (B.side() === 'top' ? 'under' : 'top'), calm); var b = tools.querySelector('[data-b3="turn"]'), un = B.side() === 'under'; b.setAttribute('aria-pressed', String(un)); b.querySelector('span').textContent = un ? 'Right side up' : 'Turn over'; hints(); }
    function partOf(key, n) { if (!model) return null; var all = model.parts.filter(function (c) { return (c.key === key && c.n === n) || (n === 0 && (c.also || []).indexOf(key) >= 0); }); return all.filter(function (c) { return picked && picked.id === c.id && !model.mirror; })[0] || all.filter(function (c) { return c.ch !== 'R'; })[0] || all[0] || null; }

    // ------------------------------------------------------------------ places a part could go, as its ghost
    /* The page's own list of places (its buttons) says where; the ghost stands where the part would stand if it were put
       there, worked out by putting it there on a copy. */
    var ghostKey = '';
    function haunt(ui) {
      var list = Array.prototype.map.call(document.querySelectorAll('#ws-world .ws-sock'), function (el) { return { el: el, key: el.getAttribute('data-key'), stud: el.getAttribute('data-stud'), lit: el.classList.contains('lit'), sug: el.classList.contains('sug'), need: el.classList.contains('need'), tgt: el.classList.contains('tgt'), cap: (el.querySelector('.ws-cap') || {}).textContent || '' }; });
      var pv = !ui.hand && !ui.target && !ui.sel && api.preview ? api.preview() : null, plan = pv && pv.rec, k = list.map(function (g) { return g.key + g.stud + g.lit + g.sug + g.need + g.tgt; }).join('|') + '|' + (ui.hand ? ui.hand.key : '') + '|' + (ui.hand && JSON.stringify(ui.hand.v)) + '|' + (pv ? pv.id : ''); if (k === ghostKey && ghosts.rec === shown) return; ghostKey = k;
      if (ui.hand) list = list.filter(function (g) { return g.lit; });
      var out = []; list.forEach(function (g) { var c = hypo(g, ui); if (c) { g.c = c; out.push(g); } });
      if (!ui.hand) { away = {}; out.forEach(function (g) { away[g.key + '.' + g.stud] = g.c.wall ? null : g.c.side; }); }
      if (plan) out = planned(pv); else if (pv) out = out.filter(function (g) { return pv.only(g.key); });
      out.rec = shown; ghosts = out; B.ghosts(out.map(function (g) { return { id: g.key + '.' + g.stud, c: g.c, lit: g.lit, sug: g.sug, need: g.need || g.tgt, plan: g.plan }; }));
      tags.innerHTML = ''; boxTags.forEach(function (t) { tags.appendChild(t.el); }); if (probe) tags.appendChild(probe.el); out.forEach(function (g) { g.tag = document.createElement('p'); if (g.lit) { g.tag.addEventListener('click', function (ev) { ev.stopPropagation(); api.place(g.key, g.stud); }); g.tag.addEventListener('pointerenter', function () { B.over(g.key + '.' + g.stud); api.whatIf(g.key, g.stud); }); } g.tag.className = 'b3-tag gh' + (g.lit ? ' lit' : '') + (g.sug ? ' sug' : '') + (g.need ? ' need' : ''); g.tag.textContent = g.cap; if (g.cap) tags.appendChild(g.tag); }); hover = null; tip = null;
    }
    /* What a card of the plan would put on the bench: the parts of its record that are not here yet, each as a ghost where it would
       stand, both channels. One of them says the card's name. */
    function planned(pv) {
      var m, have = {}, main = null, out = [], sg = function (c) { return [c.type, c.ch, c.b ? JSON.stringify([c.b.tube, c.b.module, c.b.part, c.b.v]) : c.id].join('|'); }; try { m = Ph.arrange(pv.rec, cat(), { loose: model.loose }); } catch (e) { return out; }
      model.parts.forEach(function (c) { var k = sg(c); have[k] = (have[k] || 0) + 1; });
      m.parts.forEach(function (c) { var k = sg(c); if (have[k]) { have[k]--; return; } out.push({ key: 'plan', stud: c.id, c: c, plan: true, need: true, cap: '' }); });
      out.forEach(function (g) { if (g.c.ch !== 'R' && (!main || pv.main(g.c) > pv.main(main.c))) main = g; }); if (main) main.cap = pv.title; return out;
    }
    // is this waiting place on the side that is not in sight (what can be done without turning the amplifier over is done first)
    var away = {};
    function hidden(key, stud) { var side = away[key + '.' + stud]; return !!(B && side && !B.inside() && side !== B.side()); }
    function hypo(g, ui) {
      var rec = api.rec(), ct = cat(), p = Bd.plotByKey(rec, ct, g.key), b; if (!p) return null;
      if (p.kind === 'source' || p.kind === 'load') { var j = model.parts.filter(function (c) { return c.key === p.key && c.ch !== 'R'; })[0]; return j || null; }
      b = g.lit && ui.hand ? ui.hand : brickFor(api.ghostOf(p, g.stud, rec, ct), p); if (!b) return null;
      if (b.type === 'link') { var v = model.parts.filter(function (c) { return c.stage === p.stage && c.ch !== 'R' && c.type === 'valve'; })[0]; return v ? { marker: true, x: v.x + 34, y: v.y - 10, side: 'under', base: 0, body: { shape: 'mark', h: 10 }, r: 0, terms: [], local: [], ends: [] } : null; }
      var r = Bd.put(rec, ct, g.key, g.stud, b); if (r.error) return null;
      var m; try { m = Ph.arrange(r.rec, ct, { loose: model.loose }); } catch (e) { return null; }
      var key = p.kind === 'new' ? 'stage0' : p.key, q = Bd.plotByKey(r.rec, ct, key), n = -1; if (b.type === 'board' && p.kind === 'new') { var f = Bd.project(r.rec, ct).filter(function (z) { return z.kind === 'follower' && z.module === b.module; })[0]; if (f) { key = f.key; q = f; } }
      (q ? q.bricks : []).forEach(function (z, i) { if (z.type === b.type && (z.stud === g.stud || b.type === 'board' || b.type === 'lab-supply' || p.kind === 'stage' || p.kind === 'new')) n = i; });
      var c = m.parts.filter(function (z) { return z.key === key && z.n === n && z.ch !== 'R'; })[0] || m.parts.filter(function (z) { return z.key === key && z.type === b.type && z.ch !== 'R'; })[0]; return c || null;
    }
    function brickFor(g, p) { var ct = cat(); if (!g) return null; if (g.type === 'valve') return ct.byKey['valve:' + g.tube] || null; if (g.type === 'board') return ct.bricks.filter(function (b) { return b.type === 'board' && b.plot === p.kind && b.sim; })[0] || null; if (g.type === 'rectifier') return ct.byKey['rect:si']; return ct.byKey[g.type] || ct.bricks.filter(function (b) { return b.type === g.type && b.sim; })[0] || null; }

    // ------------------------------------------------------------------ what is picked, near its limit, or in the way
    function mark(ui) {
      var M = {}, un = null; if (!model) return;
      if (ui.sel) model.parts.forEach(function (c) { if ((c.key === ui.sel.key && c.n === ui.sel.n) || (ui.sel.n === 0 && (c.also || []).indexOf(ui.sel.key) >= 0)) { M[c.id] = 'sel'; if (!un || c.ch !== 'R') un = c; } });
      if (ui.hand) Array.prototype.forEach.call(document.querySelectorAll('#ws-world .ws-brick.lit'), function (el) { model.parts.forEach(function (c) { if (c.key === el.getAttribute('data-key') && c.n === +el.getAttribute('data-n')) M[c.id] = 'lit'; }); });
      if (ui.events) Object.keys(ui.events).forEach(function (k) { (ui.events[k] || []).forEach(function (e) { if (e.tier !== 'fail') return; model.parts.forEach(function (c) { if (c.key === k && !M[c.id] && (e.ref === 'V' ? c.type === 'valve' : c.b && c.b.slot === e.ref)) M[c.id] = 'bad'; }); }); });
      (model.bad || []).forEach(function (id) { M[id] = 'bad'; }); if (picked && picked.board) M[picked.board] = 'sel';
      B.mark(M, un);
    }

    // ------------------------------------------------------------------ tags that follow what they name
    var boxTags = [];
    function names() {
      boxTags.forEach(function (t) { t.el.remove(); }); boxTags = []; if (!model.split) return;
      ['Amplifier', 'Supply'].forEach(function (n, k) { var el = document.createElement('p'); el.className = 'b3-tag box'; el.textContent = n; el.addEventListener('click', function (ev) { ev.stopPropagation(); lookAt(B.focus() === k ? null : k); }); tags.appendChild(el); boxTags.push({ el: el, k: k }); });
    }
    function lookAt(k) { B.focus(k); panel(); place(); api.say(k == null ? 'Both boxes.' : k ? 'The supply.' : 'The amplifier.'); }
    var hover = null, tip = null, room = { t: 0, b: 0, r: 0, l: 0, w: 250 };
    function tagFor(c) { if (!tip) { tip = document.createElement('p'); tip.className = 'b3-tag tip'; tags.appendChild(tip); } var w = words(c); tip.innerHTML = '<b>' + root.Kit.esc(w.n) + '</b>' + (w.v ? ' ' + root.Kit.esc(w.v) : ''); }
    function place() {
      if (!B || !model) return; var W = host.clientWidth, H = host.clientHeight;
      function put(el, c, lit) { var s = B.screen(B.world(c)), out = s.z > 1 || s.x < -20 || s.x > W + 20 || s.y < -10 || s.y > H + 10, away = (c.side === 'under') !== (B.side() === 'under') && !c.wall; el.style.transform = 'translate(' + Math.round(clamp(s.x, 40, W - 40)) + 'px,' + Math.round(lit && s.y > 0 ? Math.max(s.y, room.t + 32) : s.y) + 'px)'; el.classList.toggle('off', out || (away && B.st.xray < 0.5)); c.shown = { x: s.x, y: s.y }; }
      ghosts.forEach(function (g) { if (g.tag) { var gm = { x: g.c.x, y: g.c.y, side: g.c.side, wall: g.c.wall, base: g.c.base, body: g.c.body }; put(g.tag, gm, true); g.at = gm.shown; } }); spread(); if (tip) { if (hover) put(tip, hover); tip.classList.toggle('off', !hover); }
      if (probe) { var pv = B.screen(new B.T.Vector3(probe.at[0], probe.at[1], -3 - probe.at[2])), pw = probe.el.offsetWidth / 2 + 6, seen = (B.side() === 'under' || B.st.xray > 0.5) && !grab; probe.el.style.transform = 'translate(' + Math.round(clamp(pv.x - 16, pw + room.l, W - room.r - pw)) + 'px,' + Math.round(clamp(pv.y - 26, room.t + probe.el.offsetHeight + 16, H - room.b - 40)) + 'px)'; probe.el.classList.toggle('off', !seen); }
      var taken = []; dimTags.forEach(function (t) { // the nearest first: a label that would lie on one already there is left out, its line stays
        var s = B.screen(new B.T.Vector3(t.at[0], t.at[1], t.at[2])), w = t.w || (t.w = t.el.offsetWidth), y = t.far ? s.y - 18 : s.y, hid = !t.far && taken.some(function (o) { return Math.abs(o.x - s.x) < (o.w + w) / 2 + 2 && Math.abs(o.y - y) < 23; }); if (!hid) taken.push({ x: s.x, y: y, w: w });
        t.el.classList.toggle('off', hid); t.el.style.transform = 'translate(' + Math.round(clamp(s.x, w / 2 + 6, W - w / 2 - 6)) + 'px,' + Math.round(s.y) + 'px)';
      });
      if (vals.length) vals.forEach(function (v) { put(v.el, v.c); });
      boxTags.forEach(function (t) { var s = B.outline(t.k), w = t.w || (t.w = t.el.offsetWidth); t.el.style.transform = 'translate(' + Math.round(clamp(s.x, room.l + w / 2 + 8, W - room.r - w / 2 - 8)) + 'px,' + Math.round(clamp(s.foot + 42, room.t + 40, H - room.b - (slim() ? 56 : 62))) + 'px)'; t.el.classList.toggle('on', B.focus() === t.k); t.el.classList.toggle('off', !!grab || !!(api.ui().hand && ghosts.length > 2)); }); if (api.moved) api.moved();
    }
    /* Three places or more are named as a technical drawing names them: in a column at each side, by height, a straight
       line from each name to its place; a name is as good to press as the place. Fewer stand over their places. */
    function spread() {
      var on = ghosts.filter(function (g) { return g.tag && g.at && !g.tag.classList.contains('off'); }), W = host.clientWidth, H = host.clientHeight, slim = W < 560, line = '', far = on.filter(function (g) { return g.lit; }).length > 2, gap = slim ? 40 : 34, top = room.t + (slim ? 8 : 14), foot = H - room.b - 24;
      box.classList.toggle('calls', far); if (!far) { box.querySelector('.b3-lines path').setAttribute('d', ''); return; }
      var mid = on.reduce(function (a, g) { return a + g.at.x; }, 0) / on.length; [-1, 1].forEach(function (s) {
        var col = on.filter(function (g) { return s < 0 ? g.at.x < mid : g.at.x >= mid; }).sort(function (a, b) { return a.at.y - b.at.y; }), n = col.length; if (!n) return; var y = Math.max(top + 14, Math.min(foot - (n - 1) * gap, col.reduce(function (a, g) { return a + g.at.y; }, 0) / n - (n - 1) * gap / 2));
        col.forEach(function (g, i) { var w = g.wide || (g.wide = g.tag.offsetWidth), x = s < 0 ? (slim ? 8 : Math.max(12, W * 0.5 - room.w - w)) + w / 2 : (slim ? W - 8 : Math.min(W - room.r - 12, W * 0.5 + room.w + w)) - w / 2, yy = y + i * gap; g.tag.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(yy + 14) + 'px)'; line += 'M' + Math.round(x - s * w / 2) + ' ' + Math.round(yy) + 'L' + Math.round(g.at.x) + ' ' + Math.round(g.at.y) + 'm-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0'; });
      }); box.querySelector('.b3-lines path').setAttribute('d', line);
    }
    /* A wire pointed at says whose it is, and while it runs its volts, its milliamperes and its wave; its whole net lights
       up. A press clips the test probe there: its tag stays, follows the wire, and moves with every value tuned. */
    var wtip = null, wtime = 0, amps = null, V = null, probe = null, tr = null, waves = {};
    function waveOn(net) { if (!L || L.error || !L.e) return null; if (!(net in waves)) { try { tr = tr || root.Bench.trace(L.e.chain, L.e.dl.vinPk, 48); waves[net] = Ph.wave(model, net, api.rec(), L, tr, cat()); } catch (e) { waves[net] = null; } } return waves[net]; }
    function volts(v) { var a = Math.abs(v); return a >= 100 ? Math.round(v) + ' V' : a >= 0.1 ? +v.toPrecision(3) + ' V' : a >= 1e-4 ? +(v * 1000).toPrecision(3) + ' mV' : +(v * 1e6).toPrecision(2) + ' µV'; }
    function told(w, i) { // a wire in words: { name, bits, wave, says }
      var q = amps && amps[i] && amps[i][0], v = V && V[w.net], bits = [], z = waveOn(w.net);
      if (v != null && w.net !== '0') bits.push((Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(1)) + ' V'); if (q && !q.sig && !q.ac && Math.abs(q.a) > 5e-5) bits.push(+(Math.abs(q.a) * 1000).toPrecision(3) + ' mA'); if (!z && q && q.ac) bits.push('alternating'); if (!z && q && q.sig) bits.push('the music');
      return { name: Ph.netWords(model, w.net, api.tube), bits: bits, wave: z, says: z ? volts(z.pp) + ' peak to peak' + (z.kind === 'music' ? ', playing ' + level() : (z.kind === 'ripple' ? ' of ripple' : '') + ' at ' + Math.round(z.hz) + ' Hz') : '' };
    }
    function level() { var l = L && L.level; return l ? +(+l.value).toPrecision(3) + ' ' + l.unit : 'the test tone'; }
    // two cycles on a small screen; behind the music, the input drawn to the same height: what is turned over, and what is bent
    function screenOf(z) {
      var W = 156, H = 54, path = function (y, pk) { var d = '', n = y.length; for (var k = 0; k <= 2 * n; k++) d += (k ? 'L' : 'M') + (k / (2 * n) * W).toFixed(1) + ' ' + (H / 2 - y[k % n] / pk * (H / 2 - 6)).toFixed(1); return d; }, pk = Math.max.apply(null, z.y.map(Math.abs)) || 1, inn = z.kind === 'music' && tr && tr.trace[0] ? tr.trace[0].vin : null;
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" height="' + H + '" aria-hidden="true"><path class="g" d="M0 ' + H / 2 + 'H' + W + 'M' + W / 4 + ' 0V' + H + 'M' + W / 2 + ' 0V' + H + 'M' + 3 * W / 4 + ' 0V' + H + '"/>' + (inn ? '<path class="in" d="' + path(inn, Math.max.apply(null, inn.map(Math.abs)) || 1) + '"/>' : '') + '<path class="w" d="' + path(z.y, pk) + '"/></svg>';
    }
    function fill(el, w, i) { var t = told(w, i), e = root.Kit.esc; el.innerHTML = '<b>' + e(t.name) + '</b>' + (t.bits.length ? ' ' + e(t.bits.join(', ')) : '') + (t.wave ? screenOf(t.wave) + '<span>' + e(t.says) + '</span>' : ''); el.classList.toggle('scope', !!t.wave); return t; }
    function wire(x, y, slack, stay) {
      var h = B.wireAt(x, y, slack), r; clearTimeout(wtime); if (!h) { if (wtip) wtip.classList.add('off'); B.net(probe ? probe.net : null); return false; }
      if (!wtip) { wtip = document.createElement('p'); wtip.className = 'b3-tag wire'; tags.appendChild(wtip); } if (!wtip.parentNode) tags.appendChild(wtip);
      if (stay && L && !L.error) { clip(h.w, h.i, h.at); wtip.classList.add('off'); return true; }
      var t = fill(wtip, h.w, h.i); r = host.getBoundingClientRect(); wtip.style.transform = 'translate(' + Math.round(clamp(x - r.left, 90, r.width - 90)) + 'px,' + Math.round(Math.max(t.wave ? 130 : 40, y - r.top - 4)) + 'px)'; wtip.classList.remove('off'); B.net(h.w.net); if (stay) { wtime = setTimeout(function () { if (wtip) wtip.classList.add('off'); if (B) B.net(null); }, 4000); api.say(wtip.textContent + '.'); } return true;
    }
    function clip(w, i, at) {
      if (!probe) { probe = { el: document.createElement('p') }; probe.el.className = 'b3-tag wire probe'; probe.el.addEventListener('click', function (ev) { ev.stopPropagation(); if (probe && Date.now() - probe.since > 450) unclip(); }); }   // (not by the click of the very tap that clipped it, when its words come up under the finger)
      probe.since = Date.now();
      probe.net = w.net; probe.at = at; if (!probe.el.parentNode) tags.appendChild(probe.el); try { root.localStorage.setItem(KNOWN, '1'); } catch (e) { /* told again next time */ } hints(); B.probe(at); B.net(w.net); var t = fill(probe.el, w, i); report(t); api.say(t.name + ': ' + t.bits.concat(t.says ? [t.says] : []).join(', ') + '.'); place();
    }
    var hint = null, KNOWN = 'set-amp.probe';
    function hints() { // until the probe has been used once
      var on = !!(L && !L.error && !probe && model && !B.filming()); try { if (root.localStorage.getItem(KNOWN)) on = false; } catch (e) { on = false; }
      if (!on) { if (hint) { hint.remove(); hint = null; } return; } if (!hint) { hint = document.createElement('p'); hint.className = 'b3-hint'; box.appendChild(hint); } var s = B.side() === 'under' ? 'Press a wire to clip the probe on it and see its wave.' + (model && model.boards.some(function (b) { return b.base > 13; }) ? ' See through shows those under the boards.' : '') : 'Turn it over and press a wire to see its wave.'; if (hint.textContent !== s) hint.textContent = s;
    }
    function report(t) { if (api.probed) api.probed(t ? { name: t.name, y: t.wave && t.wave.y, music: !!(t.wave && t.wave.kind === 'music') } : null); }
    function unclip() { if (!probe) return; probe.el.remove(); probe = null; report(null); if (B) { B.probe(null); B.net(null); } }
    // the build or its run is another: the probe stays on its wire if the wire is still there, and reads it again
    function reread() {
      if (!probe) return; if (!L || L.error || !model) { unclip(); return; } var best = null; model.wires.forEach(function (w, i) { if (w.cable || (w.net !== probe.net && w.net2 !== probe.net)) return; for (var k = 1; k < w.pts.length; k++) { var a = w.pts[k - 1], b = w.pts[k], dx = b[0] - a[0], dy = b[1] - a[1], u = clamp(((probe.at[0] - a[0]) * dx + (probe.at[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), q = [a[0] + dx * u, a[1] + dy * u, a[2] + (b[2] - a[2]) * u], d = Math.hypot(q[0] - probe.at[0], q[1] - probe.at[1]); if (!best || d < best.d) best = { d: d, w: w, i: i, at: q }; } });
      if (!best) { unclip(); return; } if (best.d > 0.5) probe.at = best.at; B.probe(probe.at); B.net(probe.net); report(fill(probe.el, best.w, best.i)); if (!probe.el.parentNode) tags.appendChild(probe.el);
    }
    // a lens over the board (volts, heat, ripple) puts its figure on each part it speaks of
    var vals = [];
    function figures(ov) { vals.forEach(function (v) { v.el.remove(); }); vals = []; if (!ov || !model) return; Object.keys(ov).forEach(function (k) { var c = model.parts.filter(function (q) { return q.key === k && q.ch !== 'R' && q.b; })[0]; if (!c || !ov[k]) return; var el = document.createElement('p'); el.className = 'b3-tag val'; el.textContent = ov[k].text; if (ov[k].a != null) el.style.setProperty('--a', clamp(ov[k].a, 0, 1).toFixed(3)); tags.appendChild(el); vals.push({ el: el, c: c }); }); place(); }

    // ------------------------------------------------------------------ electricity
    var L = null;
    function runs() {
      if (!B || !model) return; tr = null; waves = {}; if (!L || L.error) { amps = V = null; B.live(null); unclip(); hints(); return; }
      var cur = null, heat = {}, cold = {}, rows = L.stress || []; try { cur = Ph.currents(model, api.rec(), L, cat()); V = Ph.volts(model, api.rec(), L, cat()); } catch (e) { cur = V = null; } amps = cur;
      rows.forEach(function (x) { if (x.q !== 'plate' || x.ratio == null) return; model.parts.forEach(function (c) { if (c.type === 'valve' && (c.key === x.key || (c.also || []).indexOf(x.key) >= 0)) heat[c.id] = Math.max(heat[c.id] || 0, x.ratio); }); });
      B.live({ heat: heat, cold: cold, ma: Ph.draws(model, L), flow: cur ? cur.map(function (w) { return w.map(function (q) { var mA = Math.abs(q.a) * 1000, s = Math.sign(q.a); if (q.sig) return { speed: 120 * s, strength: -0.55 }; if (q.ac) return { speed: 999, strength: 0.3 }; return mA > 0.05 ? { speed: s * (12 + 24 * Math.log10(1 + mA)), strength: clamp(0.22 + 0.27 * Math.log10(1 + mA), 0, 1) } : { speed: 0, strength: 0 }; }); }) : null }); reread(); hints();
    }
    function live(run, now) { if (B && B.filming()) B.cut(); L = run; runs(); if (now === false && B) B.stage({ fil: 0, bplus: 0, plate: 0, sig: 0 }); }
    function phase(c, on) { if (!B) return; var m = { 'pw-fil': 'fil', 'pw-bplus': 'bplus', 'pw-plate': 'plate', 'pw-sig': 'sig' }[c], p = {}; if (!m) return; p[m] = on && L && !L.error ? 1 : 0; B.stage(p); }
    function beat() { return false; }

    // ------------------------------------------------------------------ hands
    var grab = null, down = null, fingers = {}, pinch = null, picked = null, holdT = 0;
    function hands() {
      var cv = B.canvas;
      box.querySelector('.b3-skip').addEventListener('click', function (ev) { ev.stopPropagation(); B.cut(); });
      cv.addEventListener('pointerdown', function (ev) {
        if (B.filming()) { B.cut(); return; }
        if (ev.button === 2) ev.preventDefault(); cv.setPointerCapture && cv.setPointerCapture(ev.pointerId); fingers[ev.pointerId] = { x: ev.clientX, y: ev.clientY }; clearTimeout(holdT);
        var ids = Object.keys(fingers); if (ids.length === 2) { if (grab) drop(true); down = null; var a = fingers[ids[0]], b = fingers[ids[1]]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: B.aim.r }; return; }
        var touch = ev.pointerType === 'touch', h = B.hit(ev.clientX, ev.clientY, touch ? 24 : 0), ui = api.ui(); down = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, t: Date.now(), hit: h, mode: ev.button === 2 || ev.button === 1 || ev.shiftKey ? 'pan' : '', touch: touch };
        var can = h && !h.ghost && !ui.hand && ev.button === 0 && !ev.shiftKey; if (can && (!touch || isPicked(h))) down.can = true; else if (can) holdT = setTimeout(function () { if (down && !down.mode) { down.can = true; if (root.navigator.vibrate) root.navigator.vibrate(12); take(down.x, down.y); } }, 320);
      });
      cv.addEventListener('pointermove', function (ev) {
        var f = fingers[ev.pointerId]; if (f) { f.x = ev.clientX; f.y = ev.clientY; }
        if (pinch) { var q = Object.keys(fingers).map(function (k) { return fingers[k]; }); if (q.length < 2) return; var d = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y), mx = (q[0].x + q[1].x) / 2, my = (q[0].y + q[1].y) / 2; B.aim.r = clamp(pinch.r * pinch.d / Math.max(20, d), 160, 2600); pan(mx - pinch.x, my - pinch.y); pinch.x = mx; pinch.y = my; B.poke(); return; }
        if (!down) { point(ev); return; } if (ev.pointerId !== down.id) return; var dx = ev.clientX - down.x, dy = ev.clientY - down.y, far = Math.hypot(ev.clientX - down.x0, ev.clientY - down.y0); down.x = ev.clientX; down.y = ev.clientY;
        if (grab) { carry(ev.clientX, ev.clientY); return; } if (!down.mode && far > (down.touch ? 9 : 5)) { clearTimeout(holdT); if (down.can) { take(down.x0, down.y0); if (grab) { carry(ev.clientX, ev.clientY); return; } } down.mode = down.mode || 'orbit'; }
        if (down.mode === 'orbit') { B.aim.th -= dx * 0.0068; B.aim.ph = clamp(B.aim.ph - dy * 0.0062, 0.06, 1.5); B.poke(); } else if (down.mode === 'pan') { pan(dx, dy); B.poke(); }
      });
      function end(ev) { delete fingers[ev.pointerId]; clearTimeout(holdT); if (pinch) { if (Object.keys(fingers).length < 2) pinch = null; down = null; return; } if (!down || ev.pointerId !== down.id) return; var d = down; down = null; if (grab) { drop(false); return; } if (!d.mode && ev.type === 'pointerup') tap(d); }
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', function (ev) { if (grab) drop(true); end(ev); }); cv.addEventListener('contextmenu', function (ev) { ev.preventDefault(); }); cv.addEventListener('pointerleave', function () { if (hover && !down) { hover = null; B.poke(); } });
      cv.addEventListener('wheel', function (ev) { ev.preventDefault(); B.aim.r = clamp(B.aim.r * Math.exp(clamp(ev.deltaY, -120, 120) * 0.0014), 160, 2600); B.poke(); }, { passive: false });
      cv.addEventListener('dblclick', function (ev) { var h = B.hit(ev.clientX, ev.clientY, 0); if (h && h.part) look(h.part); else B.frame(false); });
      tools.addEventListener('click', function (ev) { var b = ev.target.closest('[data-b3]'); if (!b) return; ev.stopPropagation(); act(b.getAttribute('data-b3')); });
      tools.querySelector('input').addEventListener('input', function (ev) { ev.stopPropagation(); B.layers(+ev.target.value / 100, calm); });
      box.querySelector('.b3-panel').addEventListener('click', choose1);
      ['change'].forEach(function (t) { tools.addEventListener(t, function (ev) { ev.stopPropagation(); }); });
      if (root.ResizeObserver) { ro = new root.ResizeObserver(function () { B.size(); B.frame(false); }); ro.observe(host); }
    }
    var ro = null;
    // the point under the fingers goes where they go: across the picture, and into it by as much more as the bench lies flat
    function pan(dx, dy) { var k = B.aim.r * 2 * Math.tan(15 * Math.PI / 180) / (host.clientHeight || 600), c = Math.cos(B.aim.th), s = Math.sin(B.aim.th), u = -dx * k, v = dy * k / Math.max(0.35, Math.cos(B.aim.ph)), d = B.dims(); B.aim.x = clamp(B.aim.x + u * c - v * s, d.x0 - 200, d.x1 + 200); B.aim.y = clamp(B.aim.y + u * s + v * c, -420, 420); }
    function look(c) { var p = B.world(c); B.aim.x = p.x; B.aim.y = c.side === 'under' ? -p.y : p.y; B.aim.r = Math.max(230, Math.min(B.aim.r, 420)); B.poke(); }
    function isPicked(h) { var ui = api.ui(); return h.part ? !!(ui.sel && h.part.key === ui.sel.key && h.part.n === ui.sel.n) || !!(picked && picked.id === h.part.id) : !!(picked && picked.board && h.board && picked.board === h.board.id); }
    function point(ev) { // a mouse passing over: name what is under it
      if (ev.pointerType === 'touch') return; var h = B.hit(ev.clientX, ev.clientY, 0), c; if (B.veiled() && !api.ui().hand && !(h && h.ghost) && B.wireAt(ev.clientX, ev.clientY, 6)) h = null; c = h && h.part || null; if (h && h.ghost) c = null; B.canvas.style.cursor = h ? (h.board || (h.part && !api.ui().hand) ? 'grab' : 'pointer') : 'default';
      if (!c && !(h && h.ghost) && !api.ui().hand) { if (wire(ev.clientX, ev.clientY, 7)) B.canvas.style.cursor = 'help'; } else if (wtip) { wtip.classList.add('off'); B.net(probe ? probe.net : null); }
      if (c === hover) return; hover = c; if (c) tagFor(c); B.over(h && h.ghost ? h.ghost : null); if (h && h.ghost) { var g = byGhost(h.ghost); if (g && g.lit) api.whatIf(g.key, g.stud); } else api.whatIf(null); B.poke();
    }
    function byGhost(id) { return ghosts.filter(function (g) { return g.key + '.' + g.stud === id; })[0]; }
    function tap(d) {
      // under a finger: the part it is on; else a wire right under it; else the part nearest it
      var ui = api.ui(), h = B.hit(d.x, d.y, 0); hover = null; if (h && !h.ghost && ((h.part && h.part.wall) || B.veiled()) && !ui.hand && L && !L.error && B.wireAt(d.x, d.y, 6)) h = null;   // while it plays, a wire by a jack is what was meant if (d.touch && !ui.hand && !(h && (h.part || h.ghost)) && B.wireAt(d.x, d.y, 9)) { if (ui.sel) api.deselect(); wire(d.x, d.y, 9, true); return; } if (d.touch && !(h && (h.part || h.ghost))) h = B.hit(d.x, d.y, 24) || h;
      // with a part in the hand the place that glows under the finger is what is meant, though something stands before it; then
      // a part it could take the place of; then the nearest place
      if (ui.hand) { var lit1 = h && h.part && document.querySelector('#ws-world .ws-brick.lit[data-key="' + h.part.key + '"][data-n="' + h.part.n + '"]'); h = B.hit(d.x, d.y, 0, true) || (lit1 ? h : B.hit(d.x, d.y, 34, true) || h); }
      if (h && h.ghost) { var g = byGhost(h.ghost); if (g) { if (g.plan) api.takePlan(); else if (ui.hand && g.lit) api.place(g.key, g.stud); else if (!ui.hand) api.target(g.key, g.stud); } return; }
      if (h && h.part) {
        var c = h.part; if (ui.hand) { var el = document.querySelector('#ws-world .ws-brick.lit[data-key="' + c.key + '"][data-n="' + c.n + '"]'); if (el) api.place(c.key, el.getAttribute('data-stud')); else api.say('It does not go there.'); return; }
        picked = { id: c.id }; if (c.n != null) { if (ui.sel && ui.sel.key === c.key && ui.sel.n === c.n) api.deselect(); else api.select(c.key, c.n); } else { if (ui.sel) api.deselect(); var w = words(c); hover = c; tagFor(c); B.poke(); api.say(w.n + '. It comes with the amplifier. Drag it to move it.'); } return;
      }
      if (h && h.board && !ui.hand && !(d.touch && wire(d.x, d.y, 10, true))) { picked = { board: h.board.id }; if (ui.sel) api.deselect(); mark(ui); api.say('Turret board. Drag it to move it with everything on it.'); return; }
      picked = null; if (!ui.hand && wire(d.x, d.y, d.touch ? 18 : 12, true)) { if (ui.sel) api.deselect(); return; } unclip(); if (ui.sel || ui.target) api.deselect(); else mark(ui);
    }

    // ------------------------------------------------------------------ arranging: take hold, carry, put down
    // a word over the bench that goes by itself
    var word = null, wordT = 0;
    function note(s) { if (!word) { word = document.createElement('p'); word.className = 'b3-word'; box.appendChild(word); } word.textContent = s; var c = document.getElementById('ws-coach'); word.style.top = (c && !c.hidden && c.offsetHeight ? c.offsetTop + c.offsetHeight + 8 : 58) + 'px'; word.classList.add('on'); clearTimeout(wordT); wordT = setTimeout(function () { word.classList.remove('on'); }, 2600); api.say(s); }
    // the record with a thing moved: where = [x, y, turn, side], or null to give it back its own place
    function moved(id, where) { var o = JSON.parse(JSON.stringify(api.rec())); o.game = o.game || {}; var b = o.game.bench = o.game.bench || {}, w = b.inside ? 'into' : 'at', a = b[w] = b[w] || {}; if (where) a[id] = where; else delete a[id]; if (!Object.keys(a).length) { delete b[w]; delete b.dense; } else if (!model.loose && !b.inside) b.dense = true; return o; }   // (dense: arranged by hand on a compact deck, which then stays compact)
    function take(x, y) {
      var h = down && down.hit; if (!h || h.ghost || (h.part && h.part.wall === 'deck')) return; var q = h.part || h.board, side = q.side === 'top' && !q.wall ? 'top' : 'under'; if (q.wall && B.side() === 'top') side = 'under';
      var p = B.onDeck(x, y, side, h.part ? (q.base || 0) : 12); if (!p) return; grab = { id: q.at, part: h.part || null, board: h.board || null, dx: q.x - p.x, dy: q.y - p.y, x: q.x, y: q.y, r: q.r || 0, side: side, box: q.box || 0, h: h.part ? (q.base || 0) : 12, ch: q.ch, wall: q.wall, w: q.w, d: q.d, last: 0 }; down.mode = 'grab'; hover = null; B.canvas.style.cursor = 'grabbing'; if (h.part) tagFor(h.part);
    }
    function carry(cx, cy) {
      var p = B.onDeck(cx, cy, grab.side, grab.h); if (!p) return; var rm = grab.part ? Ph.room(grab.part.body, grab.r) : grab.r % 180 ? [grab.d, grab.w] : [grab.w, grab.d], x = p.x + grab.dx, y = p.y + grab.dy, sn = function (v) { return Math.round(v / STEP) * STEP; };
      // a part goes over to the other box when it is nearer that one; a wall's and a turret board stay in their own
      if (model.split && grab.part && !grab.wall) { var far = model.boxes.map(function (b) { return Math.abs(x - b.x) - b.w / 2; }); grab.box = far[1] < far[0] ? 1 : 0; } var D = model.boxes[grab.box];
      x = clamp(D.x + sn(x - D.x), D.x - D.w / 2 + rm[0] / 2 + 2, D.x + D.w / 2 - rm[0] / 2 - 2); y = grab.wall ? grab.y : clamp(sn(y), -D.d / 2 + rm[1] / 2 + 2, D.d / 2 - rm[1] / 2 - 2); if (x === grab.x && y === grab.y) return; grab.x = x; grab.y = y; grab.moved = true;
      if (grab.due) return; grab.due = root.requestAnimationFrame(function () { grab && (grab.due = 0); if (grab) again(); });
    }
    // where the hand has it, in the record's words: from the middle of its box, and with two boxes which one
    function spot() { var g = grab, x = g.x - model.boxes[g.box || 0].x, o = g.ch === 'R' && !(((api.rec().game || {}).bench || {}).mirror === false) ? [-x, g.y, (360 - g.r) % 360, g.side] : [x, g.y, g.r, g.side]; if (model.split) o.push(g.box || 0); return o; }
    function again() { // the build with the part where the hand is: its wires follow
      var m; try { m = Ph.build(moved(keyOf(grab), spot()), cat()); } catch (e) { return; } model = m; m.name = api.rec().name; bad(m); B.move(m); runs(); mark(api.ui()); rule(m);
    }
    /* While a part is in the hand: how far to its neighbours, in millimetres, on the deck itself; and for a part that hears
       the mains transformer (the music's iron, the first valve) how far that is, straight across. */
    var dimTags = [];
    function rule(m) {
      dimTags.forEach(function (t) { t.el.remove(); }); dimTags = []; var c = m && grab && grab.part && m.parts.filter(function (z) { return z.id === grab.part.id; })[0]; if (!c || c.wall) { B.measure(null); return; }
      var L1 = Ph.gaps(m, c.id); B.measure(L1, c.side); L1.forEach(function (g) { tagAt(Math.round(g.mm) + ' mm', [(g.at[0] + g.at[2]) / 2, (g.at[1] + g.at[3]) / 2, c.side === 'under' ? -5 : 2], g.mm < 3); });
      var hears = c.type === 'output-transformer' || c.type === 'interstage-transformer' || (c.type === 'valve' && !c.rect && (c.stage === 0 || (c.also || []).indexOf('stage0') >= 0)), M = hears && m.parts.filter(function (z) { return z.type === 'winding' && z.kind === 'bplus' && z.box === c.box; })[0]; if (!M) return;
      var p = Ph.room(c.body, c.r), q = Ph.room(M.body, M.r), d = Math.hypot(Math.max(0, Math.abs(c.x - M.x) - (p[0] + q[0]) / 2), Math.max(0, Math.abs(c.y - M.y) - (p[1] + q[1]) / 2)); tagAt(Math.round(d) + ' mm from the mains transformer', [c.x, c.y, (c.body.h || 20) + 6], d < (c.type === 'valve' ? 40 : 12), true);
    }
    function tagAt(text, at, bad, far) { var el = document.createElement('p'); el.className = 'b3-tag dim' + (bad ? ' bad' : '') + (far ? ' far' : ''); el.textContent = text; tags.appendChild(el); dimTags.push({ el: el, at: at, far: !!far }); }
    function keyOf(g) { var mir = !(((api.rec().game || {}).bench || {}).mirror === false); return g.id + (!mir && g.ch ? ':' + g.ch : ''); }
    function bad(m) { var b = {}; Ph.clashes(m).forEach(function (q) { q.forEach(function (id) { if (id) b[id] = 1; }); }); m.bad = Object.keys(b); return m.bad.length; }
    function drop(undo) {
      var g = grab; grab = null; rule(null); B.canvas.style.cursor = 'default'; if (g.due) root.cancelAnimationFrame(g.due); if (undo || !g.moved) { shown = null; sync(); return; }
      grab = g; var x0 = g.x, y0 = g.y, rec = settle(g), far = Math.hypot(g.x - x0, g.y - y0); grab = null; if (g.full) note('No room there: it went back.'); else if (far > 4) note('Something stands there: it went ' + Math.round(far) + ' mm to the side.'); if (g.full) { shown = null; sync(); return; } var nm = g.part ? words(g.part).n : 'The turret board'; api.commit(rec, nm + ' moved.');
    }
    // where it is let go; if something stands there, the nearest free place
    function settle(g) {
      var ok = function () { var r = moved(keyOf(g), spot()), m = Ph.arrange(r, cat()), hit = Ph.clashes(m).some(function (q) { return q.some(function (id) { if (!id) return false; var c = m.parts.filter(function (z) { return z.id === id; })[0]; return g.part ? c && c.at === g.id : c && c.on && c.on.split(':')[0] === g.id; }); }); return hit ? null : r; };
      var r0 = ok(); if (r0) return r0; var x = g.x, y = g.y; for (var d = STEP; d <= 45; d += STEP) for (var a = 0; a < 16; a++) { if (g.wall && a % 8) continue; g.x = Math.round((x + d * Math.cos(a * Math.PI / 8)) / STEP) * STEP; g.y = g.wall ? y : Math.round((y + d * Math.sin(a * Math.PI / 8)) / STEP) * STEP; var r = ok(); if (r) return r; }
      g.x = x; g.y = y; g.full = true; api.say('Something stands there already.'); return moved(keyOf(g), spot());
    }
    // the picked part: turn it, send it to the other side, nudge it, give it back its own place
    function chosen() { var ui = api.ui(), c = ui.sel ? partOf(ui.sel.key, ui.sel.n) : null; if (c) return { q: c, id: c.at, board: null }; if (picked && picked.board && model) { var b = model.boards.filter(function (z) { return z.id === picked.board; })[0]; return b ? { q: b, id: b.at, board: b } : null; } if (picked && picked.id && model) { c = model.parts.filter(function (z) { return z.id === picked.id; })[0]; return c && !c.b ? { q: c, id: c.at } : null; } return null; }
    function edit(f, wordsOf) {
      var s = chosen(); if (!s) return false; var q = s.q; grab = { id: s.id, part: s.board ? null : q, board: s.board, x: q.x, y: q.y, r: q.r || 0, side: q.side, box: q.box || 0, ch: q.ch, wall: q.wall, w: q.w, d: q.d, h: 0 }; if (f(grab, q) === false) { grab = null; return false; }
      var r = settle(grab); grab = null; api.commit(r, wordsOf); return true;
    }
    /* The amplifier goes together from nothing, in a builder's order (Bench3D.film). It changes nothing in the build. */
    function canFilm() { return !!(B && model && !calm && model.parts.length >= 12); }
    function film() {
      if (!canFilm() || grab || B.filming()) return false; var P = box.querySelector('.b3-panel'), skip = box.querySelector('.b3-skip'), had = document.activeElement; if (!P.hidden) act('chassis');
      tools.querySelector('input').value = 0; tools.querySelector('[data-b3="see"]').setAttribute('aria-pressed', 'false'); if (B.side() === 'under' && !B.inside()) turn('top'); if (B.focus() != null) B.focus(null);
      if (!B.film(function () { stage.classList.remove('b3-film'); skip.hidden = true; if (model && model.split && slim()) B.focus(0); if (had && had.isConnected && document.activeElement === document.body) had.focus({ preventScroll: true }); sync(); place(); })) return false;
      stage.classList.add('b3-film'); skip.hidden = false; api.say('It goes together: the frame, the iron, the wiring, the valves. Skip ends it.'); return true;
    }
    /* Its picture, as it stands and from where it is looked at: to save, or on a phone to press and hold. */
    function photo(from) {
      var url, el = document.createElement('div'), nm = String(api.rec().name || 'My amplifier'), touch = !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches); try { url = B.picture(1800, 1250, 'image/jpeg', 0.92); } catch (e) { api.say('This browser could not take the picture.'); return; }
      el.className = 'b3-photo'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Picture of ' + nm); el.innerHTML = '<img alt="' + root.Kit.esc(nm) + ' on the bench" src="' + url + '"><div class="btns">' + (touch ? '<p>Press and hold the picture to save or send it.</p>' : '<a class="btn small primary" download="' + root.Kit.esc(nm.replace(/[^\w ]+/g, '').trim().replace(/ +/g, '-').toLowerCase() || 'amplifier') + '.jpg" href="' + url + '">Save the picture</a>') + '<button type="button" class="btn small">Close</button></div>';
      function shut() { document.removeEventListener('keydown', esc, true); el.remove(); stage.classList.remove('b3-shot'); if (from && from.isConnected) from.focus({ preventScroll: true }); } function esc(ev) { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); shut(); } } document.addEventListener('keydown', esc, true); el.addEventListener('click', function (ev) { ev.stopPropagation(); if (ev.target === el || ev.target.closest('button')) shut(); }); box.appendChild(el); stage.classList.add('b3-shot'); el.querySelector('button').focus({ preventScroll: true });
    }
    function act(a) {
      if (!B) return false; if (B.filming()) { B.cut(); if (a === 'film' || a === 'cut') return true; }
      if (a === 'film') return film(); if (a === 'cut') return false;
      if (a === 'turn' && B.inside()) return false;
      if (a === 'turn') { turn(); if (api.over) api.over(); api.say(B.side() === 'under' ? 'The underside.' : 'Right side up.'); }
      else if (a === 'see') { var on = !(B.go.xray > 0.5); B.xray(on, calm); tools.querySelector('[data-b3="see"]').setAttribute('aria-pressed', String(on)); }
      else if (a === 'whole') { B.aim.th = B.home(); if (B.focus() != null) B.focus(null); else B.frame(false); panel(); }
      else if (a === 'chassis') { var P = box.querySelector('.b3-panel'); P.hidden = !P.hidden; panel(); if (!P.hidden) { var f1 = P.querySelector('button[aria-pressed="true"]'); if (f1) f1.focus({ preventScroll: true }); } }
      else if (a === 'spin') return edit(function (g, q) { if (q.wall) return false; g.r = (g.r + 90) % 360; }, 'Turned.');
      else if (a === 'side') return edit(function (g, q) { if (q.wall || (q.body && q.body.only)) return false; g.side = g.side === 'top' ? 'under' : 'top'; }, 'On the other side.');
      else if (a === 'home') { var s = chosen(); if (!s) return false; api.commit(moved(keyOf({ id: s.id, ch: s.q.ch }), null), 'Back in its own place.'); }
      else if (/^nudge/.test(a)) { if ((chosen() || { q: {} }).q.wall === 'deck') return false; var d = { 'nudge-left': [-5, 0], 'nudge-right': [5, 0], 'nudge-up': [0, 5], 'nudge-down': [0, -5] }[a]; return edit(function (g) { var u = B.side() === 'under' ? -1 : 1; g.x += d[0]; if (!g.wall) g.y += d[1] * u; }, 'Moved.'); }
      return true;
    }
    // ------------------------------------------------------------------ the chassis: what it is made of, how big, both sides alike or not
    var FRAMES = [['walnut', 'Walnut', '#5a3926'], ['wenge', 'Wenge', '#2f1f17'], ['cherry', 'Cherry', '#8a4929'], ['oak', 'Oak', '#a9824f'], ['ebony', 'Ebony', '#1b1613'], ['aluminium', 'Aluminium', '#b9bdc1'], ['plinth', 'Plinth 45', 'linear-gradient(#cfcec9 38%, #1d1e20 38%)']], DECK = [['graphite', 'Graphite', '#474c52'], ['black', 'Black', '#1c1e21'], ['steel', 'Steel', '#b4b8bb'], ['copper', 'Copper', '#b9724a'], ['cream', 'Cream', '#c9bfa4'], ['stone', 'Stone', 'radial-gradient(circle at 30% 34%, #55544f 0 22%, transparent 23%), radial-gradient(circle at 74% 70%, #55544f 0 17%, transparent 18%), #cfcec9']];
    function lay(f) { var o = JSON.parse(JSON.stringify(api.rec())); o.game = o.game || {}; f(o.game.bench = o.game.bench || {}); return o; }
    function panel() {
      var P = box.querySelector('.b3-panel'), L = model.look, on = tools.querySelector('[data-b3="chassis"]'); on.setAttribute('aria-expanded', String(!P.hidden));
      // on a wide screen the bench makes room beside the panel
      stage.classList.toggle('b3-open', !P.hidden); room.l = P.hidden || host.clientWidth < 560 ? 0 : 316; B.inset(room.b, room.r, room.t, room.l || room.p || 0); if (P.hidden) return;
      var row = function (name, k, list, now) { return '<div class="b3-row"><span id="b3-l-' + k + '">' + name + '</span><div class="b3-sws" role="group" aria-labelledby="b3-l-' + k + '">' + list.map(function (x) { return '<button type="button" class="b3-swc" data-look="' + k + ':' + x[0] + '" aria-pressed="' + (now === x[0]) + '" aria-label="' + x[1] + '" title="' + x[1] + '" style="' + (/gradient/.test(x[2]) ? 'background:' : '--c:') + x[2] + '"></button>'; }).join('') + '</div></div>'; };
      var size = function (name, i) { var v = [model.chassis.w, model.chassis.d, model.split ? model.boxes[1].w : 0][i], lo = [model.least.w, model.least.d, model.least.w2][i]; return '<div class="b3-step"><button type="button" class="b3-pm" data-size="' + i + ':-10" aria-label="' + name + ', 10 mm less"' + (v - 10 < lo ? ' disabled' : '') + '>−</button><b>' + v + '</b><button type="button" class="b3-pm" data-size="' + i + ':10" aria-label="' + name + ', 10 mm more"' + (v >= 600 ? ' disabled' : '') + '>+</button></div>'; }, sizes = function (name, a) { return '<div class="b3-row"><span>' + name + '</span><div class="b3-dims">' + a.join('') + '</div></div>'; };
      var seg = function (name, k, list, now) { return '<div class="b3-row"><span>' + name + '</span><div class="b3-seg">' + list.map(function (x) { return '<button type="button" data-' + k + '="' + x[0] + '" aria-pressed="' + (String(now) === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div></div>'; };
      box.classList.toggle('b3-in', !!model.inside); var stone = L.frame === 'plinth';
      P.innerHTML = seg('Built', 'inside', [['0', 'On a deck'], ['1', 'In a case']], model.inside ? 1 : 0) + (model.canSplit ? seg('Supply', 'split', [['0', 'On the deck'], ['1', 'Its own box']], model.split ? 1 : 0) : '') + (model.split ? seg('Look at', 'focus', [['', 'Both'], ['0', 'Amplifier'], ['1', 'Supply']], B.focus() == null ? '' : B.focus()) : '') + row('Frame', 'frame', FRAMES, L.frame) + row('Deck', 'deck', DECK, L.deck) + (stone && model.inside ? '' : '<div class="b3-row"><span>' + (stone ? 'Front' : 'Boards') + '</span><div class="b3-seg"><button type="button" data-wide="0" aria-pressed="' + !L.wide + '">' + (stone ? 'Plain' : 'Slim') + '</button><button type="button" data-wide="1" aria-pressed="' + !!L.wide + '">' + (stone ? 'With meters' : 'Wide') + '</button></div></div>') + sizes('Size, mm', [size('Width', 0), size('Depth', 1)]) + (model.split ? sizes('Supply, mm', [size('Supply width', 2)]) : '') +
        (model.mono ? '' : '<div class="b3-row"><span>Channels</span><div class="b3-seg"><button type="button" data-mirror="1" aria-pressed="' + model.mirror + '">Mirrored</button><button type="button" data-mirror="0" aria-pressed="' + !model.mirror + '">Each its own</button></div></div>') +
        '<div class="b3-two">' + (canFilm() ? '<button type="button" class="btn small" data-b3="film">Watch it go together</button>' : '') + '<button type="button" class="btn small" data-b3="photo">Take its picture</button></div>' +
        (model.arranged ? '<button type="button" class="btn small b3-back" data-b3="tidy">Put every part back in its own place</button>' : '');
    }
    function thin(look) { if (Ph.lookOf(api.rec()).wide) look.wide = false; else delete look.wide; }
    function L0(wide) { return model.look.frame === 'plinth' ? (wide ? 'A meter before each output valve.' : 'A plain front.') : wide ? 'Wide boards.' : 'Slim boards.'; }
    function choose1(ev) {
      var b = ev.target.closest('button'); if (!b) return; ev.stopPropagation(); var v, focus = null, k = ['data-look', 'data-size', 'data-wide', 'data-mirror', 'data-inside', 'data-split', 'data-focus', 'data-b3'].filter(function (a) { return b.hasAttribute(a); })[0]; v = b.getAttribute(k); focus = '[' + k + '="' + v + '"]';
      if (k === 'data-look') { v = v.split(':'); api.commit(lay(function (g) { var k0 = g.look = g.look || {}, was = model.look; // the Plinth 45 comes as it is: stone on crinkle, the meters at its front, the supply in a box of its own
        if (v[0] === 'frame' && v[1] === 'plinth') { if (was.frame !== 'plinth') { k0.deck = 'stone'; k0.wide = true; if (model.canSplit && !g.split && !g.inside) { g.split = true; k0.two = true; } } } else if (v[0] === 'frame' && was.frame === 'plinth') { thin(k0); if (was.deck === 'stone') k0.deck = 'graphite'; if (k0.two) { delete k0.two; delete g.split; } } k0[v[0]] = v[1]; }), b.title + '.'); }
      else if (k === 'data-wide') api.commit(lay(function (g) { g.look = g.look || {}; if (+v) g.look.wide = true; else thin(g.look); }), L0(+v));
      else if (k === 'data-size') { v = v.split(':'); api.commit(lay(function (g) { var z = [model.chassis.w, model.chassis.d].concat(model.split ? [model.boxes[1].w] : (g.size || []).slice(2)); z[+v[0]] = Math.max([model.least.w, model.least.d, model.least.w2][+v[0]], z[+v[0]] + +v[1]); g.size = z; }), 'The deck is ' + (+v[0] === 1 ? 'deeper' : 'wider') + ' or not by 10 mm.'); api.say(+v[0] === 2 ? 'The supply is ' + model.boxes[1].w + ' millimetres wide.' : 'The deck is ' + model.chassis.w + ' by ' + model.chassis.d + ' millimetres.'); }
      else if (k === 'data-inside') api.commit(lay(function (g) { if (+v) { g.inside = true; if (!(g.look && g.look.frame)) (g.look = g.look || {}).frame = 'aluminium'; } else delete g.inside; delete g.size; }), +v ? 'Everything stands inside a case, with its lid off.' : 'It stands on a deck, with its wiring underneath.');
      else if (k === 'data-split') api.commit(lay(function (g) { if (+v) g.split = true; else delete g.split; }), +v ? 'The supply stands in a box of its own, joined by an umbilical of ' + (model.umbilical || []).length + ' wires.' : 'The supply is on the amplifier\'s deck.');
      else if (k === 'data-focus') { lookAt(v === '' ? null : +v); }
      else if (k === 'data-mirror') api.commit(lay(function (g) { twins(g, !!+v); }), +v ? 'The right channel follows the left.' : 'Each channel is arranged by itself.');
      else if (v === 'film') { film(); return; } else if (v === 'photo') { photo(b); return; }
      else if (v === 'tidy') api.commit(lay(function (g) { delete g[g.inside ? 'into' : 'at']; delete g.dense; }), 'Every part is back in its own place.');
      panel(); var f = box.querySelector('.b3-panel ' + focus); if (f) f.focus({ preventScroll: true });
    }
    // one place for a pair becomes two, or the left one's serves both again
    function twins(g, alike) { var w = g.inside ? 'into' : 'at', a = g[w] || {}, o = {}; Object.keys(a).forEach(function (id) { var v = a[id], ch = /:([LR])$/.exec(id), has = !ch && (model.parts.some(function (c) { return c.at === id && c.ch === 'L'; }) || model.boards.some(function (c) { return c.at === id && c.ch === 'L'; })); if (alike) { if (!ch) o[id] = v; else if (ch[1] === 'L') o[id.slice(0, -2)] = v; } else if (has) { o[id + ':L'] = v; o[id + ':R'] = [-v[0], v[1], (360 - (v[2] || 0)) % 360, v[3]].concat(v.slice(4)); } else o[id] = v; }); if (alike) delete g.mirror; else g.mirror = false; if (Object.keys(o).length) g[w] = o; else delete g[w]; }

    // what the card offers for a picked part, in the bench's own words
    function options() { var s = chosen(); if (!s || !s.q.body) return null; var c = s.q; return { spin: !c.wall, side: !c.wall && !c.body.only ? (c.side === 'top' ? 'Put it underneath' : 'Put it on top') : null, home: !!c.moved, where: c.wall === 'deck' ? 'under the well at the front' : c.wall ? 'in the ' + (c.wall === 'back' ? 'back' : 'front') : model.inside ? (c.box ? 'on the supply\'s floor' : 'on the floor of the case') + (c.on ? ', on its turret board' : '') : c.side === 'top' ? (c.box ? 'on the supply\'s deck' : 'on the deck') : (c.box ? 'under the supply\'s deck' : 'underneath') + (c.on ? ', on its turret board' : ''), size: sizeOf(c.body) }; }
    function sizeOf(b) { var r = function (v) { return Math.round(v * 10) / 10; }; return b.shape === 'valve' ? r(b.dia) + ' mm across, ' + r(b.h) + ' mm tall' : b.shape === 'axial' ? r(b.len) + ' × ' + r(b.dia) + ' mm' : b.shape === 'can' ? (b.many > 1 ? b.many + ' cans, each ' : '') + r(b.dia) + ' mm across, ' + r(b.h) + ' mm tall' : b.l && b.w && b.h ? r(b.l) + ' × ' + r(b.w) + ' × ' + r(b.h) + ' mm' : ''; }

    // the page's own buttons have the keyboard's focus: what has it shows here
    function seen(ev) { if (!B || !ev.target.matches(':focus-visible')) return; var el = ev.target, k = el.getAttribute('data-key'), c; if (el.classList.contains('ws-sock')) { B.over(k + '.' + el.getAttribute('data-stud')); return; } c = partOf(k, +el.getAttribute('data-n')); if (c) { hover = c; tagFor(c); if (!c.wall && c.side !== B.side()) turn(c.side); B.poke(); } }

    function about() { if (!model) return null; var tube = function (id) { return api.tube(id); }; tube.rec = function (id) { return cat().tubes[id]; }; return { sheet: Ph.sheet(model, tube), notes: Ph.advice(model, api.rec(), L && !L.error ? L : null, tube, function (c) { var w = words(c); return (w.v ? w.v + ' ' : '') + w.n.charAt(0).toLowerCase() + w.n.slice(1); }, V) }; }
    function point2(ids) { if (!B || !model) return; var M = {}, c = model.parts.filter(function (q) { return ids.indexOf(q.id) >= 0; })[0]; ids.forEach(function (id) { M[id] = 'bad'; }); if (c && c.side !== B.side() && !c.wall) turn(c.side); B.mark(M, null); setTimeout(function () { if (B) mark(api.ui()); }, 3200); }

    // ------------------------------------------------------------------ for the page
    function rect(key, n) { var c = partOf(key, n); if (!c || !B) return null; var s = B.screen(B.world(c)), r = B.canvas.getBoundingClientRect(), z = 26; return { left: r.left + s.x - z, right: r.left + s.x + z, top: r.top + s.y - z, bottom: r.top + s.y + z, width: 2 * z, height: 2 * z }; }
    function litAt(x, y) { if (!B) return null; var h = B.hit(x, y, 30); if (h && h.ghost) { var g = byGhost(h.ghost); if (g && g.lit) { B.over(h.ghost); return g.el; } } if (h && h.part) return document.querySelector('#ws-world .ws-brick.lit[data-key="' + h.part.key + '"][data-n="' + h.part.n + '"]'); B.over(null); return null; }
    // where each glowing or waiting place is on the screen (the tests aim by it)
    function spots() { if (!B) return []; var r = B.canvas.getBoundingClientRect(); return ghosts.map(function (g) { var w = B.world(g.c); w.z += (g.c.side === 'under' ? 1 : -1) * Math.min(20, (g.c.body.h || 10) / 2); var s = B.screen(w); return { key: g.key, stud: g.stud, lit: g.lit, cap: g.cap, x: r.left + s.x, y: r.top + s.y, side: g.c.side }; }); }
    function close() { dead = true; if (ro) ro.disconnect(); clearTimeout(holdT); if (B) B.close(); B = null; stage.classList.remove('b3-on', 'b3-open', 'b3-film', 'b3-shot'); box.remove(); }
    return { about: about, hidden: hidden, canFilm: canFilm, filming: function () { return !!(B && B.filming()); }, show: point2, spots: spots, sync: sync, live: live, phase: phase, rect: rect, litAt: litAt, act: act, options: options, figures: figures, close: close, turn: turn, inset: function (b, r, t) { room.b = b || 0; room.r = r || 0; room.t = t || 0; if (B) B.inset(b, r, t, room.l || room.p || 0); }, note: note, side: function (px) { room.p = px || 0; if (B) B.inset(room.b, room.r, room.t, room.l || room.p); }, on: function () { return !!B; }, hero: function () { if (B && (B.side() === 'top' || B.inside())) { B.aim.ph = B.inside() ? 0.72 : 1.14; B.aim.th = B.home() + 0.08; B.poke(); } }, bench: function () { return B; }, model: function () { return model; } };
  }

  root.Workbench = { mount: mount, partName: partName, wanted: wanted, choose: choose, able: able };
})(typeof self !== 'undefined' ? self : this);
