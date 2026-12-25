/* SET amp designs: the Workshop's world as a breadboard (GAME.md section 26). Amateurs of the 1920s screwed their
   parts to a real bread board and joined them with square bus bar in straight runs and right angles; so does this. The
   signal runs left to right along the middle, the supply stands along the back with its rail in front of it, each
   valve's plate load stands behind it and its bias in front, the filament supplies at the front edge.
   Only what is there shows, and what comes next: an empty place appears when the build needs it, when a recipe is one
   part short, when the player points at it, or when the part in hand fits it; it shows as the ghost of that part.
   Every part and place is a real button with the ids, keys and studs the page works with; the scene behind them (the
   board, the bus bars, shadows and light) is one SVG. All positions are worked out here from the record: nothing is
   measured from the page. In the browser window.Breadboard (after parts.js, board.js and views/board.js). MIT. */
(function (root) {
  'use strict';
  var K = root.Kit, esc = K.esc, P = root.PartArt, Bd = root.Board, C = root.Catalogue;
  var X0 = 326, D = 292, TOP = 50, FRONT = 556, FACE = 34, RAIL = 208, SUP = 184;   // the first valve, the pitch of a stage, the board's edges, the rail, the supply's feet
  var SUPPLY = { feed: 1, bplus: 1, 'bias-supply': 1, 'bias-feed': 1, filament: 1, heater: 1 };
  // an empty place's name on the board, in a few words
  var CAP = { 'stage.valve': 'Seat a valve', 'new.valve': 'Add a stage', 'input.in': 'Volume control', 'bias.cathode': 'Cathode resistor', 'bias.return': 'Filament return', 'bias.grid': 'Grid bias',
              'plate.plate': 'Plate load', 'couple.in': 'Coupling capacitor', 'couple.grid': 'Grid leak', 'feed.in': 'Dropper', 'feed.out': 'Decoupling', 'feed.board': 'Regulator',
              'filament.board': 'Filament supply', 'filament.ac': 'Filament winding', 'heater.board': 'Heater supply', 'heater.ac': 'Heater winding', 'bplus.ac': 'High-voltage supply', 'bplus.board': 'High-voltage supply', 'bias-supply.ac': 'Bias supply', 'bias-feed.board': 'Bias regulator', 'source.source': 'Source' };
  // after the last valve a coupling is the way out: a resistor to ground follows its capacitor, or a transformer (E25)
  function capOf(p, stud, rec, hand) {
    if (p.kind === 'couple' && p.output) return stud === 'in' ? (rec.type === 'preamp' ? 'Output capacitor' : 'Parafeed capacitor') : rec.type !== 'preamp' ? 'Output transformer' : p.para ? 'Resistor or transformer' : 'Resistor to ground';
    if (p.kind === 'screen') return !p.bricks.some(function (b) { return b.type === 'resistor'; }) ? 'Screen resistor' : hand && hand.type === 'reference' ? 'Screen to ground' : 'Screen capacitor';   // E30
    return CAP[p.kind + '.' + stud];
  }
  /* E28: a follower board in hand glows in the gap it will stand in, by the name of the valve beside it: after a line stage's last
     one, or before the output valve. { x, cap }, or null for any other part. */
  function gapFor(p, hand, rec, cat) {
    if (p.kind !== 'new' || !hand || hand.type !== 'board') return null;
    var f = Bd.followerPlace(rec), s = f.error ? null : rec.stages[f.last ? f.at - 1 : f.at], t = s && cat.tubes[s.tube]; if (f.error) return null;
    return { x: stageX(f.at - 1) + 190, cap: (f.last ? 'After ' : 'Before ') + (t ? 'the ' + String(t.name).replace(/\s*\(.*\)\s*$/, '') : 'this valve') };
  }
  function hasIron(p) { return p.bricks.some(function (b) { return b.type === 'output-transformer'; }); }
  function r(v) { return Math.round(v * 10) / 10; }
  function V() { return root.BoardView; }

  // the part an empty place is for, drawn as its ghost
  function ghostOf(p, stud, rec, cat) {
    var k = p.kind, last = p.stage === (rec.stages || []).length - 1, line = rec.type === 'preamp';
    if (k === 'stage' || k === 'new') return { type: 'valve', tube: line ? '26' : last || k !== 'new' ? '45' : '6j5' };
    if (k === 'source') return { type: 'source' };
    if (k === 'load') return { type: 'load', load: line ? 'line-47k' : rec.type === 'headphone' ? 'phones-32' : 'speaker-8' };
    if (k === 'input') return stud === 'step' ? { type: 'input-transformer', v: {} } : { type: 'pot', v: {} };
    if (k === 'plate') return last && !line ? { type: 'output-transformer', v: {} } : { type: 'resistor', v: {}, rating: 10 };
    if (k === 'screen') return p.bricks.some(function (b) { return b.type === 'resistor'; }) ? { type: 'capacitor', v: { value: 1 }, rating: 400 } : { type: 'resistor', v: {}, rating: 1 };
    if (k === 'bias') return stud === 'grid' ? { type: 'bias-pot', v: {} } : { type: 'resistor', v: {}, rating: stud === 'return' ? 10 : 2 };
    if (k === 'couple') return stud === 'grid' ? { type: p.para && !line ? 'output-transformer' : 'resistor', v: {} } : { type: 'capacitor', v: { c_uF: p.para && !line ? 10 : 0.1 } };
    if (k === 'feed') return stud === 'out' ? { type: 'capacitor', v: { c_uF: 47 }, rating: 450 } : stud === 'board' ? { type: 'board' } : { type: 'resistor', v: {}, rating: 10 };
    if (k === 'filament' || k === 'heater' || k === 'bias-feed' || k === 'follower') return stud === 'ac' ? { type: 'heater-winding', v: {} } : { type: 'board' };
    if (stud === 'board') return { type: 'lab-supply', v: {} };
    if (stud === 'ac') return { type: 'winding', v: {} };
    if (stud === 'rect') return { type: 'rectifier', v: { part: 'si' } };
    if (/^s/.test(stud)) return { type: 'choke', v: {} };
    return { type: 'capacitor', v: { c_uF: 47 }, rating: 450 };
  }

  /* Which empty places show. p: a plot; s: a stud of it; at: the keys the player is at (selected, hinted, picked). */
  function wanted(p, s, ui, blocks, seated, noB) {
    // a stage with no supply behind it asks for the high-voltage supply, not for a part of its feed
    if (noB && p.key === 'bplus' && Object.keys(blocks).some(function (k) { return /^feed\d/.test(k); })) return s.id === 'ac';
    if (noB && p.kind === 'feed' && blocks[p.key]) return false;
    if (ui.target && ui.target.key === p.key && ui.target.stud === s.id) return true;
    if (ui.hintAt && ui.hintAt.key === p.key && (!ui.hintAt.stud || ui.hintAt.stud === s.id)) return true;
    if ((p.ghosts || []).some(function (g) { return g.stud === s.id; })) return true;
    var first = (p.studs || [])[0], empty = !p.bricks.length;
    if (!empty) return false;
    if (p.kind === 'source' || p.kind === 'load' || p.kind === 'stage') return true;
    if (blocks[p.key]) return first && s.id === first.id;
    if ((p.kind === 'bias' || p.kind === 'plate' || p.kind === 'screen') && seated[p.stage]) return first && s.id === first.id;
    return false;
  }

  // ------------------------------------------------------------------ where things stand
  function stageX(i) { return X0 + i * D; }
  // E26: how many capacitors stand on a cathode before this one (its own ghost counts them all)
  function capsBefore(it) { return it.p.bricks.filter(function (b, k) { return b.type === 'capacitor' && b.stud === it.stud.id && (it.sock || k < it.n); }).length; }
  // [x, baseline] of the n-th part of a type on a stud
  function isZener(b) { return !!b && b.type === 'reference' && (b.v || {}).as === 'zener'; }   // lies flat, as a capacitor does; a gas tube stands
  function spot(p, stud, type, n) {
    var X = p.stage != null ? stageX(p.stage) : 0, k = p.kind, j = n || 0;
    if (k === 'source') return [74, 408];
    if (k === 'input') return stud === 'step' ? [146, 336] : [186, 414];   // E34: the step-up stands behind the volume control, between it and the source
    if (k === 'new') return [256, 400];
    if (k === 'stage' || k === 'follower') return [X, 402];
    // E24: the valve on top stands behind the stage's own, the resistor between them on the bar that joins the two
    if (k === 'plate' && p.bricks.some(function (b) { return b.type === 'top-valve'; })) return type === 'top-valve' ? [X + 96, 306] : [X + 74, 354];
    if (k === 'plate') return [X + 104 + j * 40, type === 'resistor' || type === 'capacitor' ? 300 : 308];
    // E30: behind its valve on the left, the resistor nearest, then what holds the screen still
    if (k === 'screen') return type === 'resistor' ? [X - 62, 292] : type === 'reference' ? [X - 122, 338] : [X - 116, 322];
    // E25: parafeed: the capacitor stands back beside the plate load, its transformer in front of it, a resistor across that at the edge
    if (k === 'couple' && hasIron(p)) return type === 'output-transformer' ? [X + 172, 504] : type === 'resistor' ? [X + 176, 542] : [X + 180, 388];
    if (k === 'couple' && type === 'output-transformer') return [X + 172, 546];
    if (k === 'couple') return stud === 'grid' ? [X + 196, 482 + j * 6] : [X + 184, 444];
    // the feed: its capacitor beside the plate load, the dropper (or a choke) clear of it on the bar that comes down from
    // the rail, and a resistor to ground, where there is one, further down the same bar
    if (k === 'feed') {
      if (type === 'board' || stud === 'board') return [X + 212, 270];
      if (type === 'link') return [X + 212, 262];
      if (stud === 'out' && type === 'resistor') return [X + 214, 350];
      return stud === 'out' || type === 'capacitor' ? [X + 172, 276] : type === 'choke' ? [X + 232, 262] : [X + 236, 252];
    }
    if (k === 'bias') {
      if (stud === 'grid') return [X + 102, 498];
      if (stud === 'return') return [X - 36, 542];
      return type === 'capacitor' ? [X + 46 + j * 54, 514] : type === 'diode' ? [X - 22 - j * 20, 486] : [X - 34 - j * 8, 486 + j * 10];
    }
    if (k === 'filament') return [X - 126, 548];
    return [0, 0];
  }

  /* The world for a record: { html, plots, w, h, shown }. ui as the page keeps it: hand, sel, target, fresh, hintAt,
     focus, report, stress, events, ov, rails, seen. */
  function render(rec, cat, ui) {
    var plots = Bd.project(rec, cat), n = (rec.stages || []).length, blocks = {}, seated = {};
    (ui.report || Bd.report(rec, cat)).forEach(function (x) { if (x.level === 'block') (blocks[x.key] = blocks[x.key] || []).push(x.text); });
    plots.forEach(function (p) { if (p.kind === 'stage' && p.bricks.length) seated[p.stage] = true; });
    var fits = ui.hand ? C.fits(ui.hand, cat) : null, items = [], shown = {}, noB = plots.some(function (p) { return p.key === 'bplus' && !p.bricks.length; });

    plots.forEach(function (p) {
      if (p.spanned) return;
      var lit = V().litOn(p, fits, ui.hand, rec).filter(function (s) { return !Bd.spoils(rec, cat, p.key, s.id, ui.hand); }), litId = {}, rep = V().replaces(p, ui.hand); lit.forEach(function (s) { litId[s.id] = s; });
      var studs = (p.studs || []).map(function (s) { return { id: s.id, label: s.label }; });
      p.bricks.forEach(function (b) { if (!studs.some(function (s) { return s.id === b.stud; })) studs.push({ id: b.stud, label: b.type === 'board' ? 'board' : b.stud, extra: true }); });
      lit.forEach(function (s) { if (!studs.some(function (q) { return q.id === s.id; })) studs.push({ id: s.id, label: s.label, virtual: s.virtual }); });
      // where one part stands and the one in hand would have its place, that part glows itself (a board for a filament's
      // winding, a resistor for a plate board): the new one's place is right behind it, out of reach
      var takes = lit.length && !/^(stage|new|source|load)$/.test(p.kind) && Bd.clears(rec, cat, p.key, lit[0].id, ui.hand) ? lit[0].id : null;
      studs.forEach(function (s) {
        var on = p.bricks.map(function (b, i) { return { b: b, n: i }; }).filter(function (x) { return x.b.stud === s.id; }), isLit = !!litId[s.id];
        // a part that would take another's place glows on that part, not beside it
        var swap = isLit && !rep && on.length ? Bd.swaps(rec, cat, p.key, s.id, ui.hand) : null;
        on.forEach(function (x, j) { items.push({ p: p, stud: s, b: x.b, n: x.n, j: j, lit: takes || (isLit && (rep || (swap && x.b.type === swap))), to: takes, art: P.sprite(x.b, cat, { small: p.kind === 'filament' || p.kind === 'heater', supply: !!SUPPLY[p.kind] || p.kind === 'bias' }) }); });
        var open = !takes && (!on.length || (isLit && !rep && !swap));
        if (open && (isLit || (!on.length && wanted(p, s, ui, blocks, seated, noB)))) {
          var gb = isLit ? ui.hand : ghostOf(p, s.id, rec, cat);
          items.push({ p: p, stud: s, ghost: gb, sock: true, lit: isLit, virtual: !!s.virtual, j: on.length, art: P.sprite(gb, cat, { small: p.kind === 'filament' || p.kind === 'heater', supply: !!SUPPLY[p.kind] || p.kind === 'bias', blank: !isLit }) });
        }
      });
    });

    // the back row: the B+ from the left, then the bias supply after it; each part takes the room it needs
    var sx = 58, order = ['ac', 'rect', 'c1', 's1', 'c2', 's2', 'c3', 'board'], supEnd = 58, railX0 = 58;
    ['bplus', 'bias-supply', 'bias-feed'].forEach(function (key) {
      var row = items.filter(function (it) { return it.p.key === key; });
      if (!row.length) return;
      row.sort(function (a, b) { return order.indexOf(a.stud.id) - order.indexOf(b.stud.id) || (a.n || 0) - (b.n || 0); });
      if (key !== 'bplus') sx += 34;
      row.forEach(function (it) { var w = it.art.w; it.x = sx + w / 2; it.y = SUP; sx += w + 12; });
      if (key === 'bplus') { supEnd = sx - 12; railX0 = supEnd - 30; }
    });
    var loadX = n ? stageX(n - 1) + D : X0;
    items.forEach(function (it) {
      if (it.x != null) return;
      if (it.p.kind === 'load') { it.x = loadX; it.y = 412; return; }
      if (it.p.kind === 'heater') { it.x = 104 + it.j * 90; it.y = 548; return; }
      var gap = it.sock ? gapFor(it.p, ui.hand, rec, cat) : null; if (gap) { it.x = gap.x; it.y = 380; it.cap = gap.cap; return; }   // its name clear of the capacitor there
      var tb = it.b || it.ghost, ty = isZener(tb) ? 'zener' : tb.type, q = spot(it.p, it.stud.id, ty, it.p.kind === 'bias' && ty === 'capacitor' ? capsBefore(it) : it.j); it.x = q[0]; it.y = q[1];
      // a ghost that joins what already stands there stands beside it
      if (it.sock && it.j && !(it.p.kind === 'bias' && ty === 'capacitor') && it.p.bricks.some(function (b) { var z = b.stud === it.stud.id ? spot(it.p, b.stud, b.type, 0) : null; return z && Math.abs(z[0] - q[0]) < 30 && Math.abs(z[1] - q[1]) < 40; })) { it.x += 52 * it.j; it.y += 14; }
    });
    items.forEach(function (it) { if (!it.lit || it.b) shown[it.p.key] = true; });

    var W = Math.max(loadX + 116, sx + 40, 820), H = FRONT + FACE + 6;
    var at = {}; items.forEach(function (it) { if (!it.sock || !it.lit) { var k = it.p.key + '.' + (it.b ? it.b.type : it.ghost.type) + '.' + it.stud.id; if (!at[k]) at[k] = it; if (!at[it.p.key]) at[it.p.key] = it; if (it.b && it.b.type === 'capacitor' && it.b.v && it.b.v.to === 'feed') at[it.p.key + '.up'] = it; } });
    var scene = board(W, rec, plots, n, loadX) + bars(rec, plots, at, n, { supEnd: supEnd, railX0: railX0, loadX: loadX }) + under(items);
    var html = '<div class="ws-board" id="ws-grid" style="width:' + W + 'px;height:' + H + 'px"><svg class="ws-scene" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true" focusable="false">' + scene + '</svg>' +
      groups(items, plots, cat, ui, blocks, rec) + '</div>';
    return { html: html, plots: plots, w: W, h: H, shown: shown, layout: null };
  }

  // ------------------------------------------------------------------ the buttons
  function groups(items, plots, cat, ui, blocks, rec) {
    var out = plots.map(function (p) {
      var mine = items.filter(function (it) { return it.p === p; }); if (!mine.length) return '';
      var bb = mine.reduce(function (a, it) { var w = it.art.w, h = it.art.h; return { x0: Math.min(a.x0, it.x - w / 2), x1: Math.max(a.x1, it.x + w / 2), y0: Math.min(a.y0, it.y - h), y1: Math.max(a.y1, it.y + 6) }; }, { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });
      var z = Math.round(Math.max.apply(null, mine.map(function (it) { return it.y; })));
      var born = ui.seen && Object.keys(ui.seen).length && !ui.seen[p.key] && mine.some(function (it) { return it.b; });
      var bl = blocks[p.key] || (p.key === 'bplus' && !p.bricks.length ? Object.keys(blocks).filter(function (k) { return /^feed\d/.test(k); }).map(function (k) { return blocks[k][0]; })[0] && ['a supply'] : null), mw = V().moduleWords(p, cat), evs = (ui.events && ui.events[p.key]) || [], ov = ui.ov && ui.ov[p.key], rail = ui.rails && ui.rails[p.key];
      var main = mine.filter(function (it) { return !it.sock; })[0] || mine[0], mx = main.x - bb.x0;
      // the worst says its words on the board; the others keep their badges, and the report has them all
      var worst = ui.events && Object.keys(ui.events).map(function (k) { return ui.events[k][0]; }).sort(function (a, b) { return (a.tier === 'fail' ? 0 : 1) - (b.tier === 'fail' ? 0 : 1); })[0];
      var tags = (evs.length && evs.indexOf(worst) >= 0 ? '<p class="ws-evw ' + evs[0].tier + '" style="left:' + r(mx) + 'px">' + V().evIcon(evs[0].tier) + '<span>' + esc(evs[0].short || evs[0].words) + '</span></p>' : '') +
        (ov ? '<p class="ws-ov" style="left:' + r(mx) + 'px' + (ov.a != null ? ';--a:' + Math.max(0, Math.min(1, ov.a)).toFixed(3) : '') + '">' + esc(ov.text) + '</p>' : '') +
        (rail ? '<p class="ws-vm" id="ws-vm-' + esc(p.key) + '" style="left:' + r(mx) + 'px" data-v="' + rail.v + '" data-hv="' + (rail.hv || rail.v) + '">' + esc((Math.abs(rail.v) >= 100 ? Math.round(rail.v) : K.sig(rail.v, 3)) + ' V') + '</p>' : '');
      return '<div class="ws-plot k-' + p.kind + (SUPPLY[p.kind] ? ' sup' : '') + (bl ? ' blocked' : '') + (p.draft ? ' draft' : '') + (evs.length ? ' ev-' + evs[0].tier : '') + (born ? ' born' : '') + (ui.flash === p.key ? ' flash' : '') + '" data-key="' + esc(p.key) + '" data-row="' + Math.round(z / 90) + '" data-col="' + Math.round(bb.x0) + '" role="group" aria-label="' +
        esc(p.label + (mw ? ', ' + mw.text : '') + (bl ? ', to do: ' + bl.join(' ') : '') + evs.map(function (x) { return '. ' + x.words; }).join('')) + '" style="left:' + r(bb.x0) + 'px;top:' + r(bb.y0) + 'px;width:' + r(bb.x1 - bb.x0) + 'px;height:' + r(bb.y1 - bb.y0) + 'px">' +
        mine.sort(function (a, b) { return a.y - b.y; }).map(function (it) { return it.sock ? sock(it, ui, bb, p, blocks, rec) : brick(it, cat, ui, bb); }).join('') + mine.map(function (it) { return it.sock ? '' : badge(it, ui, bb); }).join('') + tags + '</div>';
    });
    return out.join('');
  }
  // what a part carries against its rating, over everything that stands in front of it: when it matters, or when picked
  function badge(it, ui, bb) {
    var st = V().stressOf(ui, it.p.key, it.b), lv = st && st.level !== 'unknown' ? st.level : null, sel = ui.sel && ui.sel.key === it.p.key && ui.sel.n === it.n;
    if (!(lv === 'fail' || lv === 'warn' || (sel && lv))) return '';
    var pre = st.q !== 'margin' && lv !== 'ok' ? (lv === 'fail' || st.ratio >= 1 ? 'over: ' : 'near: ') : '';
    return '<span class="ws-sx ' + lv + (st.when === 'at switch-on' ? ' sw' : '') + '" aria-hidden="true" style="left:' + r(it.x - bb.x0) + 'px;top:' + r(it.y - bb.y0 + 6) + 'px">' + esc(pre) + esc(V().stressWords(st)) + '</span>';
  }
  function box(it, bb) { return 'left:' + r(it.x - it.art.w / 2 - bb.x0) + 'px;top:' + r(it.y - it.art.h - bb.y0) + 'px;width:' + r(it.art.w) + 'px;height:' + r(it.art.h + 6) + 'px;z-index:' + Math.round(it.y); }
  // a plot named for its only stud ("Driver screen") says it once
  function named(p, s) { return (' ' + p.label).slice(-s.label.length - 1) === ' ' + s.label; }
  function brick(it, cat, ui, bb) {
    var p = it.p, b = it.b, n = it.n, fc = V().face(b, cat), sel = ui.sel && ui.sel.key === p.key && ui.sel.n === n, fresh = ui.fresh && ui.fresh.key === p.key && ui.fresh.n === n;
    var st = V().stressOf(ui, p.key, b), lv = st && st.level !== 'unknown' ? st.level : null;
    var pr = b.type === 'valve' && ui.stress && (ui.stress[p.key] || []).filter(function (x) { return x.q === 'plate' && x.ratio != null; })[0];
    var style = box(it, bb) + (pr ? ';--heat:' + Math.max(0, Math.min(1, (pr.ratio - 0.7) / 0.5)).toFixed(3) : '');
    var where = (p.studs || []).filter(function (s) { return s.id === b.stud; })[0];
    var label = (fc.value && fc.value !== fc.name ? fc.value + ' ' : '') + fc.name + (fc.rating ? ', ' + fc.rating : '') + ', on ' + (where && p.kind !== 'stage' && !named(p, where) ? 'the ' + where.label + ' of ' : '') + p.label +
                (lv ? '. ' + (st.words || (lv === 'ok' ? (st.q === 'margin' ? 'Headroom: ' : 'Within its rating: ') + V().stressWords(st) : V().stressWords(st))) : '') + (it.lit ? '. Place the brick in hand here' : '');
    return '<button type="button" class="ws-brick t-' + b.type + (SUPPLY[p.kind] ? ' sup' : '') + (b.type === 'valve' ? ' ws-valve' : '') + (it.lit ? ' lit' : '') + (sel ? ' sel' : '') + (fresh ? ' fresh' : '') + (lv ? ' lv-' + lv : '') + (st && st.dark ? ' dark' : '') + (b.part ? ' named' : '') +
      '" id="ws-b-' + esc(p.key) + '-' + n + '" data-key="' + esc(p.key) + '" data-n="' + n + '" data-stud="' + esc(it.lit && it.to || b.stud || '') + '" style="' + style + '" aria-pressed="' + (sel ? 'true' : 'false') + '" aria-label="' + esc(label) + '">' + it.art.html + '</button>';
  }
  function sock(it, ui, bb, p, blocks, rec) {
    var s = it.stud, hint = (p.ghosts || []).filter(function (g) { return g.stud === s.id; }).map(function (g) { return g.brick.replace(/-/g, ' '); }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(' or ');
    var need = !!blocks[p.key] || !!hint, tgt = ui.target && ui.target.key === p.key && ui.target.stud === s.id;
    var label = (it.cap ? it.cap : it.virtual ? p.label + ', the whole plot' : (named(p, s) ? '' : s.label + ' of ') + p.label) + (it.lit ? '' : ': empty') + (it.lit ? '. Place the brick in hand here' : '') + (hint ? '. It still needs ' + hint : '');
    var c0 = p.kind === 'bias' && it.lit && ui.hand && ui.hand.type === 'capacitor' ? p.bricks.filter(function (b) { return b.type === 'capacitor'; })[0] || {} : null;
    var cap = it.cap || (c0 ? !c0.type ? 'Bypass capacitor' : (c0.v || {}).to === 'feed' ? 'To ground' : 'Up to the feed' : null) || capOf(p, s.id, rec, it.lit ? ui.hand : null) || (p.kind === 'load' ? 'Speaker, headphones or line' : it.virtual ? K.cap(p.label) : K.cap(s.label));
    return '<button type="button" class="ws-sock' + (it.lit ? ' lit' : '') + (it.virtual ? ' whole' : '') + (need ? ' need' : '') + (tgt ? ' tgt' : '') + '" id="ws-s-' + esc(p.key) + '-' + esc(s.id) + '" data-key="' + esc(p.key) + '" data-stud="' + esc(s.id) + '" style="' + box(it, bb) + '" aria-label="' + esc(label) + '">' +
      it.art.html + '<span class="ws-cap" aria-hidden="true">' + esc(cap) + '</span></button>';
  }

  // ------------------------------------------------------------------ the scene: board, bus bars, shadows, light
  function board(W, rec, plots, n, loadX) {
    var holes = '', x, y, a = [];
    for (y = TOP + 26; y < FRONT - 12; y += 26) for (x = 30; x < W - 20; x += 26) holes += 'M' + x + ' ' + y + 'h.01';
    a.push('<path class="bd-shadow" d="M14 ' + (FRONT + FACE - 4) + 'H' + (W - 14) + 'V' + (FRONT + FACE + 6) + 'H14Z"/>');
    a.push('<path class="bd-top" d="M22 ' + TOP + 'H' + (W - 22) + 'L' + (W - 8) + ' ' + FRONT + 'H8Z"/><path class="bd-holes" d="' + holes + '"/>');
    a.push('<path class="bd-back" d="M22 ' + TOP + 'H' + (W - 22) + '"/><rect class="bd-face" x="8" y="' + FRONT + '" width="' + (W - 16) + '" height="' + FACE + '" rx="2"/>');
    a.push('<path class="bd-brass" d="M8 ' + (FRONT + 1) + 'H' + (W - 8) + '"/>');
    // engraved names on the front edge: the build's plate, and each stage under its valve
    var name = String(rec.name || 'My amplifier'); if (name.length > 34) name = name.slice(0, 35).replace(/[\s,;:]+\S*$/, '');   // cut at a word
    var pw = Math.max(110, name.length * 8.2 + 26);
    a.push('<g class="bd-plate"><rect x="24" y="' + (FRONT + 7) + '" width="' + r(pw) + '" height="' + (FACE - 13) + '" rx="2"/><circle cx="30" cy="' + (FRONT + FACE / 2 + 0.5) + '" r="1.6"/><circle cx="' + r(18 + pw) + '" cy="' + (FRONT + FACE / 2 + 0.5) + '" r="1.6"/><text x="' + r(24 + pw / 2) + '" y="' + (FRONT + FACE / 2 + 4.6) + '" text-anchor="middle">' + esc(name) + '</text></g>');
    plots.forEach(function (p) {
      if (p.kind !== 'stage' && p.kind !== 'follower') return;
      var X = stageX(p.stage), lx = Math.max(24 + pw + 50, X);
      a.push('<text class="bd-eng" x="' + r(lx) + '" y="' + (FRONT + FACE / 2 + 4.6) + '" text-anchor="middle">' + esc(p.label) + '</text>');
    });
    return a.join('');
  }
  // a bus bar: its shadow on the board, the square bar, the light along its top edge
  function bar(cls, d) { return '<g class="w ' + cls + '"><path class="ws" d="' + d + '"/><path class="wb" d="' + d + '"/><path class="wh" d="' + d + '"/><path class="wf" pathLength="100" d="' + d + '"/></g>'; }
  function bars(rec, plots, at, n, o) {
    var cf = function (k) { return root.Work.isFollower((rec.stages || [])[k]); };   // the signal leaves at the cathode (E23)
    var out = [], has = function (k) { return at[k]; }, P0 = {}; plots.forEach(function (p) { P0[p.key] = p; });
    // the ground bus along the front edge
    out.push(bar('gnd', 'M46 ' + (FRONT - 7) + 'H' + (o.loadX + 40)));
    // the B+ rail along the back, and down into each stage's feed or plate load
    if (has('bplus') && n) {
      var last = 0, first = 1e9, drops = [];
      // where a plate load takes its supply: a resistor or a wire at its right-hand post, clear of its label, iron at its top
      var into = function (L) { var ty = (L.b || L.ghost || {}).type; return ty === 'resistor' || ty === 'link' ? 'H' + r(L.x + 40) + 'V' + r(L.y - (ty === 'link' ? 18 : 6)) : 'H' + r(L.x) + 'V' + r(L.y - L.art.h * 0.7); };
      // E30: a screen's resistor that hangs from the rail itself carries the rail out to it
      var offRail = function (z) { var q = at['screen' + z + '.resistor.screen'], f = has('feed' + z); return q && q.b && !(f && f.b && f.b.type !== 'link' && has('plate' + z) && (q.b.v || {}).from !== 'before') ? q : null; };
      for (var z0 = 0; z0 < n; z0++) { var q0 = offRail(z0); if (q0) first = Math.min(first, q0.x - 34); }
      for (var i = 0; i < n; i++) {
        var X = stageX(i), F = has('feed' + i), L = has('plate' + i), fw = P0['stage' + i];
        // a follower board that runs from the B+ itself takes it from the rail
        if (fw && fw.kind === 'follower' && has('stage' + i) && (rec.stages[i].feeds || {}).pos && P0.bplus && rec.stages[i].feeds.pos === P0.bplus.supply) { drops.push('M' + r(X) + ' ' + RAIL + 'V' + r(has('stage' + i).y - has('stage' + i).art.h + 4)); last = Math.max(last, X); first = Math.min(first, X); continue; }
        if (!F && !L) continue;
        // E19: a stage hung from the next one's transformer: its bar runs to that transformer, not to the rail
        // and a wire to the next stage's own filter node: its bar runs to the top of that stage's plate load, which hangs there
        if (F && F.b && F.b.type === 'link' && has('plate' + (P0['feed' + i].shared != null ? P0['feed' + i].shared : i + 1))) {
          var to = P0['feed' + i].shared, Lj = to != null ? has('plate' + to) : null;
          if (Lj) {
            var sy = r(F.y - 18);
            drops.push('M' + r(F.x + 40) + ' ' + sy + into(Lj) + (L ? 'M' + r(F.x - 40) + ' ' + sy + into(L) : ''));
            continue;
          }
          var Ln = has('plate' + (i + 1)), ty = r(F.y - 18);
          drops.push('M' + r(Ln.x - Ln.art.w / 2 + 6) + ' ' + ty + 'H' + r(F.x + 40) + (L ? 'M' + r(F.x - 40) + ' ' + ty + into(L) : ''));
          continue;
        }
        // a dropper or a wire lies flat: the rail comes in at its far post and leaves by the near one, clear of its value; a choke takes it from top to foot
        var ft = F && (F.b || F.ghost || {}).type, half = ft === 'resistor' ? 34 : ft === 'link' ? 40 : 0, fx = F ? F.x + half : L.x, gx = F ? F.x - half : fx, dy = half === 40 ? 18 : half ? 6 : 10;
        last = Math.max(last, fx); first = Math.min(first, fx);
        // E23: a follower's plate wire goes on to the top of its valve
        if (L && cf(i) && has('stage' + i)) drops.push('M' + r(L.x - 40) + ' ' + r(L.y - 18) + 'H' + r(X) + 'V' + r(has('stage' + i).y - has('stage' + i).art.h + 8));
        if (F && L) drops.push('M' + r(fx) + ' ' + RAIL + 'V' + (F.y - dy) + 'M' + r(gx) + ' ' + (F.y - (half ? dy : 4)) + 'V' + (L.y - 6) + 'H' + r(L.x + 40));
        else if (L) drops.push('M' + r(L.x) + ' ' + RAIL + into(L));
        else drops.push('M' + r(fx) + ' ' + RAIL + 'V' + (F.y - dy));
        var Rb = at['feed' + i + '.resistor.out']; if (Rb && F && L) drops.push('M' + r(gx) + ' ' + (L.y - 6) + 'H' + r(Rb.x - 34) + 'V' + (Rb.y - 6));
      }
      var right = Math.max(o.supEnd - 20, last);
      if (drops.length) { out.push(bar('dc', 'M' + r(o.supEnd - 24) + ' ' + (SUP - 10) + 'V' + RAIL + 'M' + r(Math.min(first, o.supEnd - 27)) + ' ' + RAIL + 'H' + r(right) + drops.join(''))); }
    }
    /* E30: a screen's bar comes down from the rail (or from where its stage's plate load hangs, after a dropper) through its
       resistor to the valve, and what holds it still takes it on to ground */
    for (var z = 0; z < n; z++) {
      var Rs = at['screen' + z + '.resistor.screen'], Hs = at['screen' + z + '.capacitor.screen'] || at['screen' + z + '.reference.screen'], Vs = has('stage' + z); if (!Rs || !Rs.b || !Vs) continue;
      var up = Hs && Hs.b && Hs.b.type === 'reference' && !isZener(Hs.b), hw = up ? 14 : isZener(Hs && Hs.b) ? 35 : 40;   // a gas tube takes both wires at its base, a flat part one at each post
      var Fz = has('feed' + z), Lz = has('plate' + z), low = Fz && Fz.b && Fz.b.type !== 'link' && Lz && (Rs.b.v || {}).from !== 'before';
      // the plate load's far end is where the dropper hands on: its right-hand post, and from there over the top of the valve
      var tz = low ? r(Lz.y - Lz.art.h - 10) : 0;
      if (has('bplus')) out.push(bar('dc', low ? 'M' + r(Lz.x + 40) + ' ' + r(Lz.y - 6) + 'V' + tz + 'H' + r(Rs.x - 34) + 'V' + r(Rs.y - 6) : 'M' + r(Rs.x - 34) + ' ' + RAIL + 'V' + r(Rs.y - 6)));
      out.push(bar('dc', 'M' + r(Rs.x + 34) + ' ' + r(Rs.y - 6) + 'V' + r(Rs.y + 40) + 'H' + r(Vs.x - 12) + (Hs && Hs.b ? 'M' + r(Rs.x + 34) + ' ' + r(Rs.y + 40) + 'H' + r(Hs.x + (up ? 0 : hw)) + (up ? '' : 'V' + r(Hs.y - 6)) : '')));
      // to ground by a lane between the input's parts (or the stage before's) and this valve's own
      if (Hs && Hs.b) out.push(bar('gnd', 'M' + r(Hs.x - hw) + ' ' + r(Hs.y - 6) + 'V' + r(Math.max(Hs.y + 12, 346)) + 'H' + r(stageX(z) - (z ? 74 : 88)) + 'V' + (FRONT - 7)));
    }
    // E20, E26: a cathode's capacitor up to the feed: its bar rises between the plate load and what follows, to where that load hangs
    for (var u = 0; u < n; u++) {
      var Cu = at['bias' + u + '.up'], Lu = has('plate' + u), Fu = has('feed' + u); if (!Cu || !Lu || !(Fu || has('bplus'))) continue;
      out.push(bar('dc', 'M' + r(Cu.x) + ' ' + r(Cu.y - Cu.art.h + 6) + 'V' + r(Cu.y - Cu.art.h - 8) + 'H' + r(stageX(u) + 158) + 'V' + (Fu && Fu.b && Fu.b.type !== 'link' ? r(Lu.y - 6) : RAIL + 'H' + r(Lu.x))));
    }
    // the signal: source, input, each valve's grid, out of its plate, through its load and coupling to the next
    var y = 414, Tin = at['input.input-transformer.step'], sig = Tin ? 'M116 ' + y + 'H124V' + (Tin.y - 6) + (has('input') === Tin ? '' : 'M176 ' + (Tin.y - 6) + 'V' + (y - 60)) : 'M116 ' + y + 'H' + (has('input') ? 152 : 290);
    if (has('input') && has('input') === Tin) sig += 'M176 ' + (Tin.y - 6) + 'V' + y + 'H' + r(stageX(0) - 26);
    else if (has('input')) sig += 'M220 ' + y + 'H' + r(stageX(0) - 26);
    for (var k = 0; k < n; k++) {
      var Xk = stageX(k), Pl = cf(k) ? null : has('plate' + k), cp = has('couple' + k), next = k < n - 1 ? stageX(k + 1) - 26 : o.loadX - 50;
      var gridY = k < n - 1 ? y : 416;
      var Rm = at['plate' + k + '.top-valve.plate'] && at['plate' + k + '.resistor.plate'];
      if (Rm && Rm.b) sig += 'M' + r(Xk + 22) + ' ' + y + 'H' + r(Rm.x - 34) + 'V' + r(Rm.y - 6) + 'M' + r(Rm.x + 34) + ' ' + r(Rm.y - 6) + 'V' + (Pl.y - 2);
      else if (Pl) sig += 'M' + r(Xk + 22) + ' ' + y + 'H' + r(Xk + 74) + 'V' + (Pl.y - 2);
      // a follower hands on straight from its own terminal
      if (!Pl && P0['stage' + k] && P0['stage' + k].kind === 'follower') sig += 'M' + r(Xk + 40) + ' ' + y + 'H' + r(cp ? Xk + 60 : next);   // or into its own capacitor (E28)
      if (cf(k)) sig += cp ? 'M' + r(Xk + 22) + ' ' + y + 'H' + r(Xk + 60) : 'M' + r(Xk + 22) + ' ' + y + 'H' + r(next);
      var Tp = at['couple' + k + '.output-transformer.grid'];
      if (cp && Tp && Tp.b && cp.stud.id === 'in') {
        // E25: down through the capacitor into the transformer, and out of its other winding; back to the cathode where it returns there
        sig += 'M' + r(Pl ? Pl.x + 30 : Xk + 60) + ' ' + (Pl ? Pl.y - 4 : y) + 'V' + (cp.y - 18) + 'H' + r(cp.x - 40) + 'M' + r(cp.x + 40) + ' ' + (cp.y - 18) + 'V' + r(Tp.y - Tp.art.h + 12) +
               'M' + r(Tp.x + Tp.art.w / 2 - 10) + ' ' + r(Tp.y - 40) + 'H' + r(next - 6) + 'V' + gridY + 'H' + r(next) + (Tp.b.v && Tp.b.v.to === 'cathode' ? 'M' + r(Xk + 6) + ' 440H' + r(Tp.x - Tp.art.w / 2 + 10) : '');
      } else if (cp && cp.stud.id === 'in') sig += 'M' + r(Pl ? Pl.x + 30 : Xk + 60) + ' ' + (Pl ? Pl.y - 4 : y) + 'V' + (cp.y - 18) + 'H' + r(cp.x - 40) + 'M' + r(cp.x + 40) + ' ' + (cp.y - 18) + 'H' + r(next - 20) + 'V' + gridY + 'H' + r(next);
      else if (Pl) sig += 'M' + r(Pl.x + 34) + ' ' + (Pl.y - 2) + 'V' + (gridY + 16) + 'H' + r(next - 20) + 'V' + gridY + 'H' + r(next);
    }
    out.push(bar('sig', sig));
    // the filaments, and the returns through the bias
    var fil = '', ret = '';
    for (var q = 0; q < n; q++) {
      var Xq = stageX(q), Fl = has('fil' + q), Bi = has('bias' + q);
      if (Fl) fil += 'M' + r(Fl.x + 34) + ' ' + (Fl.y - 12) + 'H' + r(Xq - 12) + 'V404';
      else if (has('heater') && P0['stage' + q] && P0['stage' + q].heating === 'indirect') fil += 'M' + r(has('heater').x + 40) + ' ' + (FRONT - 20) + 'H' + r(Xq - 12) + 'V404';
      if (Bi) ret += 'M' + r(Xq + 6) + ' 404V' + (Bi.y - 10) + 'M' + r(Xq + 6) + ' ' + (Bi.y - 6) + 'V' + (FRONT - 7);
    }
    if (ret) out.push(bar('gnd', ret));
    if (fil) out.push(bar('fil', fil));
    if (has('bias-supply')) { var bs = has('bias-supply'); for (var m = 0; m < n; m++) { var G = at['bias' + m + '.bias-pot.grid'] || at['bias' + m + '.board.grid']; if (G) out.push(bar('dc dash', 'M' + r(bs.x) + ' ' + (SUP + 4) + 'V' + (RAIL + 14) + 'H' + r(G.x) + 'V' + (G.y - 30))); } }
    return out.join('');
  }
  function under(items) {
    var a = [], lamps = [];
    items.forEach(function (it) {
      if (it.sock && !it.lit) { a.push('<ellipse class="sh g" cx="' + r(it.x) + '" cy="' + r(it.y - 1) + '" rx="' + r(it.art.w * 0.42) + '" ry="5"/>'); return; }
      if (it.sock) return;
      a.push('<ellipse class="sh" cx="' + r(it.x + 5) + '" cy="' + r(it.y) + '" rx="' + r(it.art.w * 0.5) + '" ry="' + (it.art.h > 80 ? 9 : 6) + '"/>');
      if (it.b && it.b.type === 'valve') lamps.push('<ellipse class="pool" cx="' + r(it.x) + '" cy="' + r(it.y - 4) + '" rx="118" ry="40" fill="url(#pa-pool)"/>');
    });
    return a.join('') + lamps.join('');
  }

  /* The board as a picture, for a set's card: the same scene and parts in one still SVG, w px wide. */
  function picture(rec, cat, w, h) {
    var out = render(rec, cat, { report: [], seen: null });
    var plots = Bd.project(rec, cat), items = [];
    plots.forEach(function (p) { p.bricks.forEach(function (b, i) { items.push({ p: p, stud: { id: b.stud }, b: b, n: i, j: 0, art: P.sprite(b, cat, { small: p.kind === 'filament' || p.kind === 'heater', supply: !!SUPPLY[p.kind] || p.kind === 'bias' }) }); }); });
    var m = /<div class="ws-board"[^>]*>(<svg class="ws-scene"[\s\S]*?<\/svg>)/.exec(out.html), inner = m ? m[1].replace(/^<svg[^>]*>|<\/svg>$/g, '') : '';
    var re = /<div class="ws-plot[^>]*style="left:([\d.-]+)px;top:([\d.-]+)px[\s\S]*?(?=<div class="ws-plot|$)/g, parts = '', g;
    while ((g = re.exec(out.html))) {
      var L = +g[1], Tt = +g[2], rb = /<button[^>]*style="left:([\d.-]+)px;top:([\d.-]+)px;width:([\d.]+)px;height:([\d.]+)px[^>]*>(<svg[\s\S]*?<\/svg>)/g, u;
      while ((u = rb.exec(g[0]))) parts += u[5].replace(/^<svg/, '<svg x="' + r(L + +u[1]) + '" y="' + r(Tt + +u[2]) + '"');
    }
    return '<svg class="ws-pic" width="' + w + '"' + (h ? ' height="' + h + '"' : '') + ' viewBox="0 0 ' + out.w + ' ' + out.h + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">' + inner + parts + '</svg>';
  }

  root.Breadboard = { ghostOf: ghostOf, render: render, picture: picture, stageX: stageX, named: named, X0: X0, D: D };
})(typeof self !== 'undefined' ? self : this);
