/* SET amp designs: working backwards (GAME.md section 28), the hands of the plan (game/plan.js) in the Workshop. A path of
   steps, from what the amplifier plays into back to its supply, each with what stands on the bench for it now; and for the
   step at hand a row of cards, each a whole answer: its parts, what the amplifier does with them, and why. A card puts its
   parts on the bench. For a driver any other valve can be asked for by name, and its card then comes first, the load it works into chosen (an interstage transformer among them), and a step-up transformer put at the input. "Build the rest" takes the best card of every step left, one after another.
   Working a step out takes a tenth of a second to a few: it is done in slices between frames, the cards first and their
   figures as the bench plays them.
   PlanView.mount(api) with api = { rec, cat, env, designs, take(rec, kit), draw(), played() (the last card has its figures), word(text), finished(), open() } gives { sync, path,
   chips, cards, line, press(el), ask(valve), busy, close }. The page owns where they stand. Code licence: MIT. */
(function (root) {
  'use strict';
  var GP = root.GamePlan, K = root.Kit, Art = root.PartArt, esc = K.esc;
  var NAMES = { load: 'Plays into', valve: 'Output valve', source: 'Source', headroom: 'Headroom', output: 'Working point', driver: 'Driver', input: 'Input valve', supply: 'Supply', filaments: 'Filaments' };
  var LINE = { valve: 'Valve', output: 'Works into' }, CHOICE = { load: 1, valve: 1, source: 1, headroom: 1 };
  // the places a step fills, and which of its parts carries the card's name on the bench
  var PLACES = { valve: /^(new|stage)/, output: /^(plate|bias|couple)/, driver: /^(new|input)/, input: /^(new|input)/, supply: /^bplus/, filaments: /^(fil|heater)/ };
  var MAIN = { valve: { valve: 1 }, output: { 'output-transformer': 3, board: 2, choke: 2, resistor: 1 }, driver: { valve: 3, 'input-transformer': 2 }, input: { valve: 3, 'input-transformer': 3 }, supply: { valve: 3, choke: 2, winding: 1 }, filaments: { board: 2, 'heater-winding': 1, 'lt-transformer': 1 } };
  var WAIT = { output: 'Trying its working points', driver: 'Trying every small valve before it', input: 'Trying a transformer, and every small valve', supply: 'Winding the transformer', filaments: 'Trying the regulators' };

  function mount(api) {
    var key = '', st = null, shown = null, pinned = false, hot = null, o = null, timer = 0, at = 0, auto = false, dead = false, done = false, want = null, way = '';
    function rec() { return api.rec(); }
    // what the plan reads of a build: its parts and its choices, not where they stand on the bench
    function sig(r) { var g = r.game || {}; return JSON.stringify([r.type, r.channels, r.load, r.input, r.stages, r.supplies, g.source, g.load, g.plan]); }
    function name(id) { if (id === 'input' && st && st.L - st.F < 2) return GP.stepOf(rec(), api.cat) ? 'Step-up' : 'Before it'; return (st && st.kind === 'line' && LINE[id]) || NAMES[id]; }
    // the build may have changed under it: by a card, by hand, by an undo
    function sync() {
      if (dead) return; var r = rec(), k = sig(r); if (k === key && st) return;
      key = k; st = GP.stateOf(r, api.cat); if (!pinned || !st.steps.some(function (s) { return s.id === shown; })) { pinned = false; shown = st.at; }
      want = null; reset();
    }
    function reset() { clearTimeout(timer); timer = 0; o = null; at = 0; done = false; hot = null; wake(); }
    // it thinks only while its shelf is the one in front: with another open nothing is drawn afresh under a hand
    function wake() { if (shown && !auto && !o && !timer && api.open()) timer = setTimeout(open1, 40); }
    // the step's answers, then each one played, a slice at a time
    function open1(work) {
      timer = 0; if (dead || !shown || !api.open()) return; var r = rec(); work = typeof work === 'function' ? work : null;
      try { work = work || GP.prepare(r, shown, api.env, api.cat); if (!work(9)) { timer = setTimeout(function () { open1(work); }, 0); return; } } catch (e) { /* options() says what is wrong */ }
      try { o = GP.options(r, shown, api.env, api.cat, api.designs, want, shown === 'driver' ? way : ''); } catch (e) { o = { step: shown, options: [], error: e.message }; }
      o.rec = r; o.own = o.options.filter(function (k) { return k.tag === 'asked'; })[0] || null; if (want && o.own) hot = o.own.id; done = !!CHOICE[shown] || !o.options.length; if (done) mark(); api.draw();
      if (!done) timer = setTimeout(next, 0);
    }
    function next() {
      timer = 0; if (dead || !o || o.rec !== rec()) return; if (!api.open()) { o = null; return; } var k = o.options[at++];
      if (k) { if (!k.f) try { GP.play(o.rec, k, api.env, api.cat); } catch (e) { k.f = { error: e.message }; } paint(k); timer = setTimeout(next, 0); return; }
      done = true; mark(); o.options.forEach(paint); api.played();
    }
    function mark() { var b = null; if (!CHOICE[shown] && o.options.length) b = GP.bestOf(o.rec, o, api.env, api.cat); else b = o.options.filter(function (k) { return k.tag === 'best'; })[0]; o.best = b && !(b.f && b.f.error) ? b : null; o.top = o.own ? o.options.filter(function (k) { return k.tag === 'best'; })[0] : null; }

    // ------------------------------------------------------------------ the path
    function row(s) { return { id: s.id, name: name(s.id), value: s.done || s.again ? GP.valueOf(rec(), s.id, api.cat) : '', done: s.done, again: !!s.again, on: s.id === shown }; }
    function rows() { return st ? st.steps.map(row) : []; }
    function path() {
      if (!st) return ''; var left = !!st.at && st.L >= 0;
      return '<div class="ws-ph"><h2>Working backwards</h2><button type="button" class="btn small" data-plan="new">New</button></div><ol>' + rows().map(function (q) {
        return '<li class="' + (q.done ? 'done' : '') + (q.on ? ' on' : '') + (q.again ? ' again' : '') + '"><button type="button" data-pstep="' + q.id + '"' + (q.on ? ' aria-current="step"' : '') + (!q.done && q.id !== st.at ? ' disabled' : '') + '><span>' + esc(q.name) + '</span><b>' + esc(q.value || (q.on ? 'choose' : '')) + '</b></button></li>';
      }).join('') + '</ol>' + (left ? '<button type="button" class="btn" data-plan="rest">' + (auto ? 'Stop' : 'Build the rest') + '</button>' : '');
    }
    // the same on a narrow screen: a row to scroll
    function chips() {
      return '<div class="ws-chips" role="group" aria-label="Working backwards">' + rows().map(function (q) {
        return '<button type="button" class="' + (q.done ? 'done' : '') + (q.on ? ' on' : '') + '" data-pstep="' + q.id + '"' + (q.on ? ' aria-current="step"' : '') + (!q.done && q.id !== st.at ? ' disabled' : '') + ' aria-label="' + esc(q.name + (q.value ? ': ' + q.value : '')) + '">' + esc(q.value || q.name) + '</button>';
      }).join('') + '</div>';
    }

    // ------------------------------------------------------------------ the cards
    function art(k) {
      if (k.step === 'headroom') { var top = 46 - 14 * Math.pow(10, k.db / 20); return '<svg viewBox="0 0 56 56" class="ws-room" aria-hidden="true"><path class="a" d="M14 46V32M42 46V' + top.toFixed(1) + '"/><path class="b" d="M8 32h40"/></svg>'; }
      var b = k.art && api.cat.byKey[k.art.key]; if (!b) return '';
      b = JSON.parse(JSON.stringify(b)); if (k.art.v) b.v = Object.assign({}, b.v, k.art.v);
      try { return Art.sprite(b, api.cat, { supply: true }).html; } catch (e) { return ''; }
    }
    function stands(k) {   // is this the answer on the bench now?
      var r = rec(), v = GP.valueOf(r, k.step, api.cat), g = r.game || {}, P = g.plan || {}, s = st.steps.filter(function (x) { return x.id === k.step; })[0]; if (!s || !s.done) return false;
      if (k.step === 'load') return g.load === k.id; if (k.step === 'source') return g.source === k.id; if (k.step === 'headroom') return GP.headroomOf(r) === k.db;
      if (k.step === 'valve') return r.stages[st.L] && r.stages[st.L].tube === k.id; if (k.step === 'output') return P.way === (k.set || {}).way && (!k.x || P.inFilament === !!k.inFilament);
      return P.took && P.took[k.step] === k.id && !!v;
    }
    function inner(k) {
      var w = GP.words(k, rec(), api.cat), wait = !CHOICE[k.step] && !k.f, here = stands(k), own = !!o && o.own === k, best = !!o && (o.top ? o.top === k : o.best === k);
      return '<span class="ws-ka" aria-hidden="true">' + art(k) + '</span><span class="ws-kt"><b>' + esc(k.title) + '</b>' + (k.under ? '<span>' + esc(k.under) + '</span>' : '') + '</span>' +
        '<span class="ws-kf">' + (wait ? '<i></i><i></i>' : w.figs.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('')) + '</span>' +
        '<span class="ws-kw">' + (here ? '<em>On the bench.</em> ' : own ? '<em>Your choice.</em> ' : best ? '<em>' + (CHOICE[k.step] ? 'The usual.' : 'Best match.') + '</em> ' : '') + (w.bad ? '<span class="bad">' + esc(w.why) + '</span>' : esc(w.why)) + '</span>';
    }
    function cls(k) { var bad = k.f && (k.f.error || (k.f.bad || []).length); return 'ws-kit ' + (k.step === 'valve' ? 'tall ' : k.step === 'source' || k.step === 'load' ? 'tall wide ' : /^valve:|^rect:[^s]/.test((k.art || {}).key || '') ? 'tube ' : '') + (o && o.best === k ? 'best ' : '') + (stands(k) ? 'here ' : '') + (bad ? 'no' : ''); }
    function cards() {
      if (!st) return ''; wake();
      if (!shown) return '<p class="ws-kn">Every step is on the bench. Press one ' + (api.wide() ? 'at the side' : 'above') + ' to see what else would suit it, or pick any part from the shelves and make it your own.</p>';
      if (!o) return '<p class="ws-kn" role="status"><i class="ws-spin" aria-hidden="true"></i>' + esc(WAIT[shown] || 'Working it out') + '…</p>';
      if (!o.options.length) return '<p class="ws-kn">The plan has no answer for this step as the build stands. The shelves are open: put a part on by hand, and the plan goes on from there.</p>';
      var first = o.best || o.options[0]; return o.options.map(function (k) { return '<button type="button" class="' + cls(k) + '" data-kit="' + esc(k.id) + '" tabindex="' + (k === first ? 0 : -1) + '">' + inner(k) + '</button>'; }).join('') + asker();
    }
    // any other valve that could drive, by its name
    function asker() {
      if (shown !== 'driver' && shown !== 'input') return ''; var L = GP.askable(rec(), api.env), list = function (dh) { return L.filter(function (t) { return t.dh === dh; }).map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === want ? ' selected' : '') + '>' + esc(t.name + ', µ ' + t.mu) + '</option>'; }).join(''); };
      return '<label class="ws-ask"><b>Another valve</b><span>Any of ' + L.length + ': the plan works out its values and plays it.</span><select data-ask><option value="">Choose one</option><optgroup label="Directly heated">' + list(true) + '</optgroup><optgroup label="With a heater">' + list(false) + '</optgroup></select></label>' + (shown === 'driver' ? loads() : '') + stepper();
    }
    // what the driver works into: the plan's own choice, or one of the player's
    var WAYS = [['', 'The plan\'s choice'], ['resistor', 'A plate resistor'], ['ccs', 'A current source'], ['choke', 'A plate choke'], ['interstage1', 'An interstage, 1 : 1'], ['interstage2', 'An interstage, 1 : 2']];
    function loads() { return '<label class="ws-ask"><b>What it works into</b><span>' + (/^inter/.test(way) ? way === 'interstage2' ? 'Twice the swing, from four times the driver\'s resistance: it wants a valve of low resistance.' : 'A transformer for load and coupling both: no capacitor in the path.' : 'The drivers in this row are looked for under this load.') + '</span><select data-way>' + WAYS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === way ? ' selected' : '') + '>' + q[1] + '</option>'; }).join('') + '</select></label>'; }
    function into(v) { if (auto || shown !== 'driver') return; way = WAYS.some(function (q) { return q[0] === v; }) ? v : ''; var w = want; reset(); want = w; api.draw(); }
    // E34: a transformer at the input, for gain without a valve: what stands behind it is worked out again
    function stepper() {
      if (st.kind === 'line') return ''; var n = GP.stepOf(rec(), api.cat), src = api.cat.sources[(rec().game || {}).source] || {};
      return '<label class="ws-ask"><b>A step-up at the input</b><span>' + (n ? 'The source\'s ' + esc(src.v_rms) + ' V reach the first grid as ' + esc(+GP.fedBy(rec(), api.cat).v_rms.toPrecision(2)) + ' V.' : 'A transformer before the first valve: gain with no valve, for a driver of low µ.') + '</span><select data-turns><option value="0">None</option>' +
        GP.STEPS.map(function (q) { return '<option value="' + q + '"' + (q === n ? ' selected' : '') + '>1 : ' + q + (GP.wouldGive(src.v_rms ? src : { v_rms: 2, r_ohm: 100 }, q).ok ? '' : ', too much for this source') + '</option>'; }).join('') + '</select></label>';
    }
    function turns(n) {
      if (auto || !shown) return; n = Number(n) || 0; var r = rec(), q = GP.putStep(r, n, api.env, api.cat), w = want; if (q === r) return; clearTimeout(timer);
      pinned = true; api.take(q, { step: 'input', id: 'turns', title: n ? 'A step-up, 1 : ' + n : 'The step-up is off' }, true); if (w) { want = w; reset(); api.draw(); }
    }
    function ask(id) { if (auto || !shown) return; want = id || null; reset(); api.draw(); }
    // one card's figures, once it has been played, without drawing the row again under a finger
    function paint(k) { var el = Array.prototype.filter.call(document.querySelectorAll('#ws-row [data-kit]'), function (e) { return e.getAttribute('data-kit') === k.id; })[0]; if (!el) return; el.className = cls(k); el.innerHTML = inner(k); var row = el.parentNode; if (!row.contains(document.activeElement)) el.tabIndex = k === (o.best || o.options[0]) ? 0 : -1; }

    /* What the bench shows of it in light: the parts of the card under the pointer, else of the best; before there is one, the places
       this step fills. null: nothing of the plan's, the bench shows what it always does. */
    function preview() {
      if (!st || !shown || auto) return auto ? { id: 'auto', only: function () { return false; } } : null; var k = o && (o.options.filter(function (x) { return x.id === hot; })[0] || o.best), r = k && k.rec, re = PLACES[shown], M = MAIN[shown] || {};
      if (k && shown === 'valve') { if (!k.pre) { var q = GP.settle(o.rec, k, api.cat, api.env, api.designs); k.pre = q.rec || null; } r = k.pre; }
      if (!r || stands(k)) return { id: shown, only: function (key) { return !!re && re.test(key); } };
      return { id: shown + '/' + k.id, rec: r, title: k.title, main: function (c) { return M[c.type] || 0; } };
    }
    function hover(id) { if (id === hot) return false; hot = id; return true; }

    // the one line over the bench
    function line() {
      if (!st) return ''; if (auto) return '<span class="ws-pq"><span class="ws-st">Building.</span> ' + esc(st.at ? (WAIT[st.at] || 'Working it out') + '…' : '') + '</span> <button type="button" class="btn small" data-plan="rest">Stop</button>';
      if (!shown) return ''; return '<span class="ws-pq">' + esc(GP.ask(rec(), shown, api.cat, o)) + '</span>' + (st.L >= 0 && st.at && !api.wide() ? ' <button type="button" class="btn small" data-plan="rest">Build the rest</button>' : '');
    }

    // ------------------------------------------------------------------ pressing
    function take(k) {
      var r = rec(), out; if (o && o.rec !== r) return; clearTimeout(timer);
      if (CHOICE[k.step]) out = GP.settle(r, k, api.cat, api.env, api.designs); else { if (!k.f) GP.play(r, k, api.env, api.cat); if (!k.rec) { api.word(k.f && k.f.error || 'It does not go in as the build stands.'); return; } out = { rec: GP.choose(r, k) }; }
      if (out.error) { api.word(out.error); return; }
      pinned = false; api.take(out.rec, k);
    }
    // the best of every step left, each put on the bench as it is found
    function rest() {
      if (auto) { auto = false; clearTimeout(timer); key = ''; sync(); api.draw(); return; }
      auto = true; pinned = false; clearTimeout(timer); api.draw(); timer = setTimeout(step, 120);
    }
    function step() {
      if (dead || !auto) return; var r = rec(), S = GP.stateOf(r, api.cat);
      if (!S.at || S.at === 'valve') { auto = false; key = ''; sync(); api.draw(); api.finished(); return; }
      var q, k = null; try { q = GP.options(r, S.at, api.env, api.cat, api.designs); k = CHOICE[S.at] ? q.options.filter(function (x) { return S.at === 'source' ? x.id === (r.game || {}).source : x.db === GP.headroomOf(r); })[0] || q.options[0] : GP.bestOf(r, q, api.env, api.cat); } catch (e) { k = null; }
      if (!k || (!CHOICE[S.at] && !k.rec)) { auto = false; key = ''; sync(); api.draw(); api.word('The plan stops here: ' + (q && q.error || 'nothing it tried suits this build') + '.'); return; }
      o = { step: S.at, options: q.options, rec: r }; take(k); timer = setTimeout(step, CHOICE[S.at] ? 30 : 620);
    }
    function press(el) {
      var a = el.getAttribute('data-plan'), s = el.getAttribute('data-pstep'), k = el.getAttribute('data-kit');
      if (a === 'rest') { rest(); return true; } if (a === 'new') { auto = false; pinned = false; api.fresh(); return true; }
      if (auto) return true;
      if (s) { if (s === shown && s !== st.at) { pinned = false; shown = st.at; } else { pinned = s !== st.at; shown = s; } want = null; reset(); api.draw(); return true; }
      if (k && o) { var q = o.options.filter(function (x) { return x.id === k; })[0]; if (q) take(q); return true; }
      return false;
    }
    return { sync: sync, path: path, chips: chips, cards: cards, line: line, press: press, ask: ask, turns: turns, into: into, preview: preview, hover: hover, takeShown: function () { var k = o && done && (o.options.filter(function (x) { return x.id === hot; })[0] || o.best); if (k) take(k); }, step: function () { return shown; }, state: function () { return st; }, options: function () { return o; }, ready: function () { return !!o && done; }, busy: function () { return auto; }, stop: function () { if (auto) rest(); }, close: function () { dead = true; clearTimeout(timer); } };
  }

  root.PlanView = { mount: mount, NAMES: NAMES };
})(typeof self !== 'undefined' ? self : this);
