/* SET amp designs: the Workshop (GAME.md sections 17 to 22). Build an amplifier brick by brick on a baseplate and
   switch it on: the bench solves its operating points from the parts (E13), checks every part against its rating (E14)
   and works out what it plays. Tap a brick in the tray, then a lit stud; or tap an empty stud, then a brick; or drag
   (the mouse after 6 px, a finger after a long press); or do it all from the keyboard. Every edit is a new record, so
   undo is a list of records, and the build is kept in this browser.
   Routes: #/workshop (choose a start), #/workshop?new=speaker|headphone|line, #/workshop?design=<id>, #/workshop/build,
   #/workshop?stage=<designer>:<stage> (a stage from a designer's post, from #/designers).
   Switched on (GAME.md sections 11 to 13), the world comes up in turn: filaments, B+ to its switch-on peak, plate
   current, then the signal through the stages; meters and a scope stand in the dock; overlays show one quantity on every
   plot; events pin to the parts that caused them. Sound (GAME.md section 20) is off until turned on; Listen plays when asked.
   Needs work.js, bench.js, game/catalogue.js, game/board.js, game/events.js, game/sound.js and views/board.js. Code licence: MIT. */
(function (root) {
  'use strict';
  var App = root.App, K = root.Kit, W = root.Work, Bd = root.Board, C = root.Catalogue, V = root.BoardView, Ev = root.GameEvents, G = root.GameGoals, Sh = root.GameShelf, Snd = root.GameSound, esc = K.esc, f = App.f;
  var SAVE = 'set-amp.workshop.v1';
  var E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
  var E24 = [1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
  var KINDS = { speaker: 'Speaker amp', headphone: 'Headphone amp', line: 'Line stage' };
  var env = { tubes: App.tubes, modules: App.modules, parts: App.parts };
  var cat = null, main = null, S = null, ui = null, drag = null, swallowUntil = 0, typed = { s: '', t: 0 };

  // the catalogue reads the designs as written (named parts take their values from them)
  function catalogue() {
    if (!cat) cat = C.build(Object.assign({}, App.D, { designs: Object.keys(App.raw).map(function (k) { return App.raw[k]; }) }));
    return cat;
  }
  function freshUI() { return { hand: null, sel: null, target: null, fresh: null, flash: null, focus: null, shelf: 'valves', live: null, stress: null, report: null, viaKey: false,
                                events: null, rails: null, traces: null, overlay: '', ov: null, mode: null, score: null, won: null, hintAt: null, link: null, seen: {}, more: false }; }
  function kindOf(rec) { return rec.type === 'preamp' ? 'line' : rec.type === 'headphone' ? 'headphone' : 'speaker'; }
  function levelFor(type) { return type === 'power' ? { value: 1, unit: 'W' } : type === 'headphone' ? { value: 0.2, unit: 'V' } : { value: 1, unit: 'V' }; }
  function $(id) { return document.getElementById(id); }

  // ------------------------------------------------------------------ saving (this browser only)
  function save() { try { root.localStorage.setItem(SAVE, JSON.stringify({ format: 1, rec: S.rec, mode: S.mode, at: Date.now() })); } catch (e) { /* storage may be off under file:// */ } }
  function load() {
    try { var o = JSON.parse(root.localStorage.getItem(SAVE) || 'null'); return o && o.format === 1 && o.rec && o.rec.format === 2 && (o.rec.stages || []).length ? o : null; } catch (e) { return null; }
  }
  // mode: { kind: mission | set | design | free, id, hinted }: what the board was started as, saved with it
  function start(rec, mode) {
    S = { rec: rec, past: [], future: [], last: null, mode: mode || null };
    ui = freshUI(); ui.mode = modeInfo(S.mode); if (ui.mode && ui.mode.bag) ui.shelf = 'bag';
    ui.report = Bd.report(rec, cat); save();
  }
  // the shelf (GAME.md section 22): stars, valves lit and kept amps, in this browser; a page from file:// may lose it
  var SH = null, store = { getItem: function (k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } }, setItem: function (k, v) { root.localStorage.setItem(k, v); } };
  function shelf() { if (!SH) SH = Sh.load(store); return SH; }
  function keepShelf() { return Sh.save(store, shelf()); }
  function missions() { var g = App.D.game && App.D.game.missions; return (g && g.missions) || []; }
  function missionAt(id) { var ms = missions(); for (var i = 0; i < ms.length; i++) if (ms[i].id === id) return { m: ms[i], n: i + 1, of: ms.length, next: ms[i + 1] || null }; return null; }
  function setDesigns() { return Object.keys(App.raw).map(function (k) { return App.raw[k]; }).filter(function (d) { return d.format === 2 && App.designs[d.id]; }).sort(function (a, b) { return a.name.localeCompare(b.name); }); }
  var PAR = {};
  function parFor(id) { if (!(id in PAR)) PAR[id] = App.raw[id] ? G.parOf(App.raw[id], env, cat) : null; return PAR[id]; }
  // what a mode brings to the board: a title, three stars, a bag for the tray, par; free and library builds bring none
  function modeInfo(mode) {
    if (!mode) return null;
    var o = { kind: mode.kind, id: mode.id };
    if (mode.kind === 'mission') {
      var at = missionAt(mode.id); if (!at) return null;
      o.mission = at.m; o.n = at.n; o.of = at.of; o.next = at.next; o.def = at.m.stars; o.title = at.m.name; o.level = at.m.level || null;
      o.bag = G.bagOf(at.m, cat);
    } else if (mode.kind === 'set') {
      var d = App.raw[mode.id]; if (!d) return null;
      o.design = d; o.title = d.name; o.bag = G.setBag(d, cat); o.par = parFor(d.id); o.def = G.setStars(o.par, App.designs[d.id].type);
    }
    (o.bag || []).forEach(function (b, i) { b.key = 'bag:' + i; });
    return o;
  }
  function modeOfRec() { return S.mode && S.mode.kind !== 'free' ? { kind: S.mode.kind, id: S.mode.id } : { kind: 'free', id: kindOf(S.rec) }; }
  function packNow() { return G.pack(S.rec, modeOfRec(), !!(S.mode && S.mode.hinted), cat, App.raw, missions()); }
  // the load in words: the shelf's, or a library design's own, which the bench drives
  function loadNow() {
    var b = Bd.project(S.rec, cat).filter(function (p) { return p.kind === 'load'; })[0];
    b = b && b.bricks[0]; if (!b) return '';
    return V.face(b, cat).value + (b.own ? ', the design\'s own' : '');
  }
  function levelNow(rec) { var M = ui && ui.mode; return M && M.level ? { value: M.level.value, unit: M.level.unit } : levelFor(rec.type); }

  // ------------------------------------------------------------------ routes
  function toBuild() { if (root.history && history.replaceState) history.replaceState(null, '', '#/workshop/build'); return build(); }
  App.page('workshop', function (m, params, seg) {
    main = m; catalogue();
    if (params.b != null) {   // a shared build: its changes against the board its mode starts from
      var u = null; try { u = G.unpack(W.decode(params.b), cat, App.raw, missions()); } catch (e) { u = null; }
      if (!u) return landing('That link does not hold a build this page can read.');
      start(u.rec, u.mode && u.mode.kind !== 'free' ? { kind: u.mode.kind, id: u.mode.id, hinted: u.hinted } : u.mode); return toBuild();
    }
    if (params.stage) { var sg = stageAt(params.stage); if (sg) { start(sg, { kind: 'free', id: 'line' }); return toBuild(); } }
    if (params.mission != null) { var at = missionAt(params.mission); if (at) return readyMission(at); }
    if (params.set != null && App.raw[params.set]) return readySet(App.raw[params.set]);
    if (params.play) {
      var md = G.modeOf(params.play), ms = md && md.kind === 'mission' ? missionAt(md.id) : null, sd = md && md.kind === 'set' ? App.raw[md.id] : null;
      if (ms) { start(G.startOf(ms.m, cat).rec, { kind: 'mission', id: ms.m.id }); return toBuild(); }
      if (sd) { start(G.setStart(sd, cat), { kind: 'set', id: sd.id }); return toBuild(); }
    }
    if (params.shelf) {
      var amp = shelf().amps.filter(function (a) { return a.id === params.shelf; })[0], ua = amp && G.unpack(amp.build, cat, App.raw, missions());
      if (ua) { start(ua.rec, ua.mode && ua.mode.kind !== 'free' ? { kind: ua.mode.kind, id: ua.mode.id, hinted: ua.hinted } : ua.mode); return toBuild(); }
    }
    if (params['new'] != null || params.design) {
      var d = params.design && App.raw[params.design], kn = KINDS[params['new']] ? params['new'] : 'speaker';
      start(d ? Bd.open(d, cat) : Bd.blank(kn, cat), d ? { kind: 'design', id: d.id } : { kind: 'free', id: kn });
      return toBuild();
    }
    if (seg[1] === 'build') {
      if (!S) { var sv = load(); start(sv ? sv.rec : Bd.blank('speaker', cat), sv ? sv.mode : null); }
      return build();
    }
    landing();
  });

  /* a stage from a designer's post (#/designers): on the board as a line stage that works its point out from its parts */
  function stageAt(key) {
    var k = String(key), i = k.indexOf(':'), dz = null, st = null;
    (App.D.designers || []).forEach(function (x) { if (x.id === k.slice(0, i)) dz = x; });
    ((dz && dz.stages) || []).forEach(function (x) { if (x.id === k.slice(i + 1)) st = x; });
    if (!st || !App.tubes[st.tube] || !root.Designers) return null;
    var o = Bd.open(root.Designers.stageRecord(dz, st, App.tubes[st.tube]), cat); o.game.anchored = false;
    return o;
  }

  // ------------------------------------------------------------------ the start: missions, free build, sets, the shelf
  function kindWords(type) { return type === 'preamp' ? 'line stage' : type === 'headphone' ? 'headphone amp' : 'speaker amp'; }
  function starRow(n, label) {
    var out = ''; for (var i = 0; i < 3; i++) out += starIcon(i < n);
    if (label === false) return '<span class="ws-sr" aria-hidden="true">' + out + '</span>';
    return '<span class="ws-sr" role="img" aria-label="' + esc(label || (n ? n + ' of 3 stars' : 'No stars yet')) + '">' + out + '</span>';
  }
  function modeWords(id) {
    var md = G.modeOf(id || ''); if (!md) return 'free build';
    if (md.kind === 'mission') { var at = missionAt(md.id); return at ? 'mission ' + at.n + ', ' + at.m.name : 'a mission'; }
    if (md.kind === 'set') return 'set, ' + (App.raw[md.id] ? App.raw[md.id].name : md.id);
    if (md.kind === 'design') return 'from ' + (App.raw[md.id] ? App.raw[md.id].name : 'the library');
    return 'free build, ' + (KINDS[md.id] || 'an amp').toLowerCase();
  }
  // the pieces the start page shares with the site's home: the build to continue, the missions, the free starts
  var STARTS = [['speaker', 'Speaker amp', 'A power valve and an output transformer into a 4 to 16 Ω speaker.', { type: 'load', load: 'speaker-8' }],
                ['headphone', 'Headphone amp', 'The same, wound for 32 to 300 Ω headphones.', { type: 'load', load: 'phones-32' }],
                ['line', 'Line stage', 'A small valve with a plate resistor into the next amplifier.', { type: 'load', load: 'line-47k' }]];
  function savedNow() { return S ? { rec: S.rec, mode: S.mode } : load(); }
  function nextMission(sh) { return missions().filter(function (m) { return Sh.best(sh, 'mission', m.id) < 1; })[0] || null; }
  function contCard(sv) {
    if (!sv) return '';
    var todo = Bd.report(sv.rec, cat).filter(function (x) { return x.level === 'block'; }).length, svMode = sv.mode ? modeWords(G.modeId(sv.mode)) : 'free build';
    return '<div class="ws-cont"><a class="ws-start cont" href="#/workshop/build"><span class="ws-tg">' + V.glyph({ type: 'valve', tube: firstTube(sv.rec) }, cat) + '</span>' +
      '<b>Continue: ' + esc(sv.rec.name || 'your build') + '</b><span>' + esc(cap(svMode)) + ', ' + (todo ? todo + ' to do before it switches on' : 'ready to switch on') + '</span></a></div>';
  }
  function missionList(sh) {
    var nextUp = nextMission(sh);
    return '<ol class="ws-missions">' + missions().map(function (m, k) {
      var best = Sh.best(sh, 'mission', m.id), nx = nextUp && nextUp.id === m.id;
      return '<li><a class="ws-ms' + (nx ? ' next' : '') + '" href="#/workshop?mission=' + esc(m.id) + '"><span class="ws-mnum">' + (k + 1) + '</span><span class="ws-mtx"><b>' + esc(m.name) + '</b><span>' + esc(m.teaches) + '</span></span>' +
             starRow(best, best + ' of 3 stars' + (nx ? ', next to play' : '')) + '</a></li>';
    }).join('') + '</ol>';
  }
  function startList() {
    return '<div class="ws-starts" role="list">' + STARTS.map(function (s) {
      return '<a class="ws-start" role="listitem" href="#/workshop?new=' + s[0] + '"><span class="ws-tg">' + V.glyph(s[3], cat) + '</span><b>' + esc(s[1]) + '</b><span>' + esc(s[2]) + '</span></a>';
    }).join('') + '</div>';
  }
  function landing(msg) {
    App.title = 'Workshop';
    var sv = savedNow(), sh = shelf();
    var lit = Object.keys(sh.lit).length, valves = cat.bricks.filter(function (b) { return b.type === 'valve'; }).length;
    main.innerHTML =
      '<div class="ws-hero"><h1>Build an amp</h1><p class="lede">Seat a valve, give it a bias, a load and a supply, then switch it on. ' +
        'The bench works out what it plays and what each part has to carry, from the parts you placed.</p>' + (msg ? '<p class="calm" role="alert">' + esc(msg) + '</p>' : '') + '</div>' +
      contCard(sv) +
      '<section class="ws-sec" aria-labelledby="ws-h-m"><h2 id="ws-h-m">Missions</h2><p class="lede">Eight short builds, one idea each. Every mission has three stars: the goal, a quality line and a stretch.</p>' +
        missionList(sh) + '</section>' +
      '<section class="ws-sec" aria-labelledby="ws-h-f"><h2 id="ws-h-f">Free build</h2>' + startList() + '</section>' +
      '<section class="ws-sec" aria-labelledby="ws-h-s"><h2 id="ws-h-s">Sets: the library\'s designs</h2><p class="lede">Rebuild a design from its own bricks and match its figures, or open it built and change it.</p>' +
        '<div class="ws-sets">' + setDesigns().map(function (d) {
          var n = App.designs[d.id], best = Sh.best(sh, 'set', d.id);
          return '<div class="ws-set"><a class="ws-pa" href="#/workshop?set=' + esc(d.id) + '" tabindex="-1" aria-hidden="true">' + pictureOf(d, 112, 72) + '</a><a class="ws-sn" href="#/workshop?set=' + esc(d.id) + '"><b>' + esc(d.name) + '</b><span class="chain">' + esc(App.chainWords(n)) + '</span><span>' + esc(cap(kindWords(n.type))) + '</span></a>' +
                 starRow(best) + '<a class="btn small" href="#/workshop?design=' + esc(d.id) + '" aria-label="Open ' + esc(d.name) + ' built">Open it built</a></div>';
        }).join('') + '</div></section>' +
      '<section class="ws-sec" aria-labelledby="ws-h-sh"><h2 id="ws-h-sh">Your shelf</h2>' +
        '<p class="lede">' + lit + ' of ' + valves + ' valves lit. ' + (sh.amps.length ? sh.amps.length + ' amp' + (sh.amps.length === 1 ? '' : 's') + ' kept.' : 'Keep an amp from its report and it waits here.') + '</p>' +
        (sh.amps.length ? '<ul class="ws-amps">' + sh.amps.map(function (a) {
          return '<li><a class="ws-an" href="#/workshop?shelf=' + esc(a.id) + '"><b>' + esc(a.name) + '</b><span>' + esc(cap(modeWords(a.mode))) + (a.at ? ', ' + esc(new Date(a.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })) : '') + '</span></a>' +
                 (a.stars != null ? starRow(a.stars) : '<span></span>') + '<button type="button" class="btn small" data-drop="' + esc(a.id) + '" aria-label="Take ' + esc(a.name) + ' off the shelf">Take off</button></li>';
        }).join('') + '</ul>' : '') +
        '<div class="btns"><button type="button" class="btn" data-act="export">Save the shelf to a file</button>' +
          '<label class="btn ws-file">Open a shelf or build file<input type="file" id="ws-open-file" accept=".json,application/json"></label></div>' +
        '<p class="note">The shelf lives in this browser. A page opened from a file may lose it: save it to a file to keep it, and open the file here to bring it back.</p></section>';
    main.addEventListener('click', onLand);
    main.addEventListener('change', onLandFile);
    App.cleanup.push(function () { main.removeEventListener('click', onLand); main.removeEventListener('change', onLandFile); });
  }
  function onLand(ev) {
    var t = ev.target, dr = t.closest('[data-drop]');
    if (dr) { if (Sh.drop(shelf(), dr.getAttribute('data-drop'))) keepShelf(); landing('Taken off the shelf.'); return; }
    var a = t.closest('[data-act]');
    if (a && a.getAttribute('data-act') === 'export') download('set-amp-shelf.json', Sh.exportText(shelf()));
  }
  // a shelf file merges into this one; a build file opens on the board
  function onLandFile(ev) {
    var inp = ev.target; if (inp.id !== 'ws-open-file' || !inp.files || !inp.files[0]) return;
    var rd = new root.FileReader();
    rd.onload = function () {
      var text = String(rd.result || ''), o = null; try { o = JSON.parse(text); } catch (e) { o = null; }
      if (o && o.kind === 'set-amp build') {
        var u = G.unpack(o.build, cat, App.raw, missions());
        if (!u) return landing('That file holds a build this page cannot read.');
        start(u.rec, u.mode && u.mode.kind !== 'free' ? { kind: u.mode.kind, id: u.mode.id, hinted: u.hinted } : u.mode);
        location.hash = '#/workshop/build'; return;
      }
      var r = Sh.importText(text);
      if (r.error) return landing(r.error);
      SH = Sh.merge(shelf(), r.shelf); keepShelf(); landing('Added the file\'s amps, stars and lit valves to your shelf. Where both had a score for the same build, the better one stays.');
    };
    rd.readAsText(inp.files[0]);
  }
  function download(name, text) {
    var url = root.URL.createObjectURL(new root.Blob([text], { type: 'application/json' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { root.URL.revokeObjectURL(url); }, 1000);
  }

  // ------------------------------------------------------------------ ready cards: what a mission or a set asks, before the board
  function bagStrip(bag) {
    return '<ul class="ws-bag" aria-label="In the bag">' + bag.map(function (b) {
      var fc = V.trayFace(b, cat); return '<li><span class="ws-tg">' + V.glyph(b, cat) + '</span><span><b>' + esc(fc.name) + '</b>' + (fc.line ? '<span>' + esc(fc.line) + '</span>' : '') + '</span></li>';
    }).join('') + '</ul>';
  }
  function starList(def, lv) { return '<ol class="ws-stars">' + def.map(function (s) { return '<li>' + starIcon(false) + '<span>' + esc(G.starWords(s, lv)) + '</span></li>'; }).join('') + '</ol>'; }
  function readyMission(at) {
    var m = at.m, best = Sh.best(shelf(), 'mission', m.id), lv = m.level || levelFor(m.kind === 'line' ? 'preamp' : m.kind === 'headphone' ? 'headphone' : 'power');
    App.title = m.name;
    main.innerHTML = '<div class="ws-ready"><p class="ws-kind">Mission ' + at.n + ' of ' + at.of + ': ' + esc(low(m.teaches)) + '</p><h1>' + esc(m.name) + '</h1>' +
      '<p class="lede">' + esc(m.brief) + '</p>' +
      '<p class="ws-into">Load: ' + esc(cat.loads[m.load] ? cat.loads[m.load].label : m.load) + '. Source: ' + esc(cat.sources[m.source] ? cat.sources[m.source].label : 'the source') + '.</p>' +
      // Start comes before the bag, so a phone shows it on the first screen
      starList(m.stars, lv) +
      '<div class="btns"><a class="btn primary" href="#/workshop?play=mission:' + esc(m.id) + '">Start</a>' +
        (best ? '<span class="ws-best">Your best: ' + starRow(best) + '</span>' : '') + '<a class="btn" href="#/workshop">All missions</a></div>' +
      '<h2>In the bag</h2>' + bagStrip(G.bagOf(m, cat)) + '</div>';
  }
  // a set's picture, as on the box: the design built, drawn small (BoardView.picture); drawn once per design and width
  var PICS = {};
  function pictureOf(d, w, h) {
    var k = d.id + '@' + w + 'x' + h;
    if (!(k in PICS)) { try { PICS[k] = V.picture(Bd.open(d, cat), cat, w, h); } catch (e) { PICS[k] = ''; } }
    return PICS[k];
  }
  function boxWords(d) {
    var ps = Bd.project(Bd.open(d, cat), cat), bricks = 0, valves = 0, plots = 0;
    ps.forEach(function (p) { if (p.bricks.length) plots++; p.bricks.forEach(function (b) { bricks++; if (b.type === 'valve') valves++; }); });
    return 'Built: ' + bricks + ' bricks on ' + plots + ' plots, ' + valves + ' valve' + (valves === 1 ? '' : 's') + ' a channel.';
  }
  function readySet(d) {
    var n = App.designs[d.id], par = parFor(d.id), def = G.setStars(par, n.type), best = Sh.best(shelf(), 'set', d.id), main1 = G.mainOf(n.type);
    App.title = d.name;
    main.innerHTML = '<div class="ws-ready"><p class="ws-kind">Set: a ' + esc(kindWords(n.type)) + ' from the library</p><h1>' + esc(d.name) + '</h1>' +
      '<p class="lede">' + esc(App.chainWords(n)) + '. Rebuild it from its own bricks on an empty board. Its figures, worked out from its parts, are par.</p>' +
      '<figure class="ws-box">' + pictureOf(d, 388, 220) + '<figcaption>' + esc(boxWords(d)) + '</figcaption></figure>' +
      (par ? '<div class="stats">' + App.stat(G.fmt(main1, par[main1]).split(' ')[0], G.fmt(main1, par[main1]).split(' ').slice(1).join(' '), main1 === 'power' ? 'power' : 'swing', 'before it clips') +
        (par.thd > 0 ? App.stat(App.pct(par.thd), '%', 'distortion', 'at ' + levelWords(levelFor(n.type))) : '') +
        (par.heat > 0 ? App.stat(App.watts(par.heat)[0], App.watts(par.heat)[1], 'heat', '') : '') + App.stat(String(par.parts), '', 'parts', '') + '</div>' : '') +
      (par && par.fails ? '<p class="calm">' + (par.why ? esc(par.why) + ' ' : 'On the bench\'s own operating point this design runs a part past its limit. ') + (n.par_note ? esc(n.par_note) + ' ' : '') +
        'So par fails too: rebuild it, then find what keeps it inside its limits.</p>' : '') +
      (def ? starList(def, levelFor(n.type)) : '') +
      '<div class="btns"><a class="btn primary" href="#/workshop?play=set:' + esc(d.id) + '">Rebuild it</a><a class="btn" href="#/workshop?design=' + esc(d.id) + '">Open it built</a>' +
        (best ? '<span class="ws-best">Your best: ' + starRow(best) + '</span>' : '') + '<a class="btn" href="#/workshop">All sets</a></div>' +
      '<h2>Its bricks</h2>' + bagStrip(G.setBag(d, cat)) + '</div>';
  }

  // ------------------------------------------------------------------ after a run: the stars, par, and where to go next
  function scoreBlock() {
    var M = ui.mode, sc = ui.score; if (!M || !M.def || !sc) return '';
    var n = sc.n, head = n === 3 ? 'Three stars' : n === 2 ? 'Two stars' : n === 1 ? 'One star' : 'No stars yet';
    var rows = sc.rows.map(function (r, k) {
      var on = k < n, miss = r.rules.filter(function (x) { return !x.ok; }), why = '';
      if (!on) {
        if (r.failed) why = 'Something failed: put that right first.';
        else if (sc.capped && k === 2 && r.ok) why = 'Earned, but the hint took it. Retry without one to keep it.';
        else if (miss.length) { var h = G.hintFor(miss[0].rule, S.rec, cat, ui.live), p = Bd.plotByKey(S.rec, cat, h.key); why = cap(miss.map(function (x) { return x.now; }).filter(Boolean).join(', ')) + '. It moves with ' + (p ? 'the ' + low(p.label) : 'a new stage') + '.'; }
        else if (k > n) why = 'Earn the star before it first.';
      }
      return '<li class="' + (on ? 'on' : 'miss') + '">' + starIcon(on) + '<span><b>' + esc(r.words) + '</b>' + (why ? '<span>' + esc(why) + '</span>' : '') + '</span></li>';
    }).join('');
    var acts = '';
    if (M.kind === 'mission') acts += (M.next && n >= 1 ? '<a class="btn primary" href="#/workshop?mission=' + esc(M.next.id) + '">Next: ' + esc(M.next.name) + '</a>' : n >= 1 ? '<a class="btn primary" href="#/workshop">All missions</a>' : '') +
      '<button type="button" class="btn" data-act="retry">Retry</button>';
    else acts += '<button type="button" class="btn" data-act="retry">Start again</button>';
    acts += '<button type="button" class="btn" data-act="free">Keep building</button>' + keepButtons();
    return '<div class="ws-score' + (n ? '' : ' none') + '"><h2>' + starRow(n, false) + '<span>' + esc(head) + '</span></h2>' +
      (n > (sc.was || 0) ? '<p class="ws-new">A new best for this ' + (M.kind === 'mission' ? 'mission' : 'set') + '.</p>' : '') +
      '<ol class="ws-stars">' + rows + '</ol><div class="btns">' + acts + '</div>' + linkBox() + '</div>';
  }
  function keepButtons() { return '<button type="button" class="btn" data-act="share">Share a link</button><button type="button" class="btn" data-act="keep">Keep it on the shelf</button>'; }
  function linkBox() {
    if (!ui.link) return '';
    if (ui.link.file) return '<p class="calm">The link would run past ' + 2000 + ' characters, so the build went to a file instead: open it from the Workshop\'s start page.</p>';
    return '<div class="ws-link"><label for="ws-link-url">A link to this build</label><input id="ws-link-url" type="text" readonly value="' + esc(ui.link.url) + '">' +
           '<button type="button" class="btn small" data-act="copy">' + (ui.link.copied ? 'Copied' : 'Copy') + '</button></div>';
  }
  /* par: for a set its own figures; for anything else the library's designs of the same type, each with its figures */
  function parBlock() {
    var M = ui.mode, L = ui.live; if (!L || L.error) return '';
    var mine = G.figures(L, S.rec, cat); if (!mine) return '';
    var type = S.rec.type, main1 = G.mainOf(type), rows = [];
    if (M && M.kind === 'set') rows.push({ name: 'Par: ' + M.design.name, f: M.par, mark: true });
    else if (!M || M.kind !== 'mission') setDesigns().filter(function (d) { return App.designs[d.id].type === type && d.id !== (M && M.id); }).forEach(function (d) { var p = parFor(d.id); if (p) rows.push({ name: d.name, f: p, id: d.id }); });
    if (!rows.length) return '';
    var cell = function (fig, v) { return '<td>' + esc(G.fmt(fig, v)) + '</td>'; };
    var beat = M && M.kind === 'set' ? G.beats(M.par, mine, type) : [];
    return '<div class="ws-par"><h2>' + (M && M.kind === 'set' ? 'Against par' : 'Against the library') + '</h2><div class="ws-tw"><table><thead><tr><th scope="col">Build</th><th scope="col">' + (main1 === 'power' ? 'Power' : 'Swing') + '</th><th scope="col">Distortion</th><th scope="col">Hum</th><th scope="col">Heat</th><th scope="col">Parts</th></tr></thead><tbody>' +
      '<tr class="mine"><th scope="row">This build</th>' + cell(main1, mine[main1]) + cell('thd', mine.thd) + cell('hum', mine.hum) + cell('heat', mine.heat) + cell('parts', mine.parts) + '</tr>' +
      rows.map(function (x) { return '<tr><th scope="row">' + (x.id ? '<a href="#/workshop?set=' + esc(x.id) + '">' + esc(x.name) + '</a>' : esc(x.name)) + '</th>' + cell(main1, x.f[main1]) + cell('thd', x.f.thd) + cell('hum', x.f.hum) + cell('heat', x.f.heat) + cell('parts', x.f.parts) + '</tr>'; }).join('') +
      '</tbody></table></div>' + (beat.length ? '<p class="ws-beat">Beats par: ' + esc(beat.map(function (b) { return b.words; }).join(', ')) + '.</p>' : '') +
      '<p class="note">Each figure as the bench works it out from the parts, at ' + esc(levelWords(levelNow(S.rec))) + '.</p></div>';
  }

  // ------------------------------------------------------------------ hints, retries, keeping and sharing
  function hint() {
    var M = ui.mode; if (!M || !M.def) return;
    var bl = blocksOf();
    if (bl.length) { go(bl[0].key); say('First this: ' + bl[0].text + ' That costs nothing.'); return; }
    var L = ui.live && !ui.live.error ? ui.live : run(S.rec); if (L.error) { say(L.error); return; }
    var sc = G.stars(M.def, G.figures(L, S.rec, cat), false, levelNow(S.rec)), row = sc.rows[sc.n];
    if (!row) { say('Every star is already lit.'); return; }
    var miss = row.rules.filter(function (x) { return !x.ok; })[0], h = G.hintFor(row.failed || !miss ? { fig: 'fails' } : miss.rule, S.rec, cat, L);
    S.mode.hinted = true; save(); scoreNow();
    ui.hintAt = h; renderAll(); go(h.key);
    var el = h.stud ? document.querySelector('#ws-world [data-key="' + h.key + '"][data-stud="' + h.stud + '"]') : null; if (el) el.focus({ preventScroll: true });
    alertOnce('Hint: ' + h.words + ' The third star is out of reach now; Retry brings it back.');
  }
  function retry() {
    var M = ui.mode; if (!M) return;
    if (M.kind === 'mission') start(G.startOf(M.mission, cat).rec, { kind: 'mission', id: M.id });
    else if (M.kind === 'set') start(G.setStart(M.design, cat), { kind: 'set', id: M.id });
    else return;
    build(); say('Started again from the beginning.');
  }
  function freeBuild() {
    S.mode = { kind: 'free', id: kindOf(S.rec) }; ui.mode = null; ui.score = null; ui.shelf = 'valves'; ui.hintAt = null; save();
    renderAll(); say('Free build: every shelf is open now.');
  }
  function keepIt() {
    var a = Sh.keep(shelf(), { name: S.rec.name || (ui.mode && ui.mode.title) || 'My amplifier', type: S.rec.type, mode: G.modeId(modeOfRec()), build: packNow(), stars: ui.score ? ui.score.n : null });
    say(keepShelf() ? a.name + ' is on your shelf.' : 'This browser would not keep it: save the shelf to a file from the start page.');
  }
  function share() {
    var pk = packNow(), url = location.href.split('#')[0] + '#/workshop?b=' + W.encode(pk);
    if (url.length > 2000) {
      download((S.rec.name || 'amp').replace(/[^\w-]+/g, '-').toLowerCase() + '.setamp.json', JSON.stringify({ kind: 'set-amp build', format: G.FORMAT, build: pk }, null, 1));
      ui.link = { file: true }; renderOut(); say('The link would be too long, so the build is saved as a file.'); return;
    }
    ui.link = { url: url }; renderOut();
    var inp = $('ws-link-url'); if (inp) { inp.focus(); inp.select(); }
    say('A link to this build is ready to copy.');
  }
  function copyLink() {
    var inp = $('ws-link-url'); if (!inp) return;
    var done = function () { ui.link.copied = true; renderOut(); say('Copied.'); };
    if (root.navigator && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(inp.value).then(done, function () { inp.select(); say('Select the link and copy it.'); });
    else { inp.select(); say('Select the link and copy it.'); }
  }

  function firstTube(rec) { var s = (rec.stages || []).filter(function (x) { return x.tube; }); return s.length ? s[s.length - 1].tube : '45'; }

  // ------------------------------------------------------------------ the build
  function build() {
    App.title = 'Workshop';
    main.innerHTML =
      '<div class="ws-top" id="ws-top"></div>' +
      '<div class="ws-world" id="ws-world" role="region" aria-label="The baseplate"></div>' +
      '<div class="ws-dock" id="ws-dock"><div class="ws-hud" id="ws-hud" role="group" aria-label="Instruments" hidden></div><div class="ws-card" id="ws-card" hidden></div><div class="ws-tray" id="ws-tray"></div></div>' +
      '<div class="ws-out" id="ws-out" hidden></div>' +
      '<div class="ws-rep" id="ws-rep"></div>' +
      '<p class="sr" id="ws-live" aria-live="polite"></p><p class="sr" id="ws-alert" role="alert"></p>';
    main.addEventListener('click', onClick);
    main.addEventListener('change', onChange);
    main.addEventListener('pointerdown', onDown);
    main.addEventListener('toggle', function (ev) { if (ev.target && ev.target.id === 'ws-more') ui.more = ev.target.open; }, true);
    document.body.classList.add('ws-play');
    main.addEventListener('contextmenu', function (ev) { if (ev.target.closest && ev.target.closest('.ws-tb')) ev.preventDefault(); });
    root.addEventListener('pointermove', onMove, { passive: false });
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointercancel', onCancel);
    document.addEventListener('keydown', onKey);
    $('ws-tray').addEventListener('scroll', function (ev) { if (ev.target && ev.target.id === 'ws-row') rowEnd(); }, true);
    App.cleanup.push(function () {
      root.removeEventListener('pointermove', onMove); root.removeEventListener('pointerup', onUp); root.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('keydown', onKey); endDrag(); stopSeq(); stopListen(); document.body.classList.remove('ws-play');
      if (ro) { ro.disconnect(); ro = null; }
      if (narrowQ && narrowQ.removeEventListener) narrowQ.removeEventListener('change', onNarrow);
    });
    if (narrowQ && narrowQ.addEventListener) narrowQ.addEventListener('change', onNarrow);
    ui.report = Bd.report(S.rec, cat);
    renderAll();
    // the world opens where the first thing to do is (on a phone the board is wider than the screen)
    var bl = blocksOf()[0]; if (bl) centre(bl.key);
    var g = $('ws-grid');
    if (root.ResizeObserver && g) { ro = new root.ResizeObserver(function () { redrawWires(); }); ro.observe($('ws-world')); }
  }
  var ro = null, lastWorld = null;
  // on a phone the board is one column in reading order (board.js columnLayout); the width decides it at each render,
  // and crossing it lays the board out again
  var narrowQ = root.matchMedia ? root.matchMedia('(max-width: 620px)') : null;
  function onNarrow() { if ($('ws-world')) renderWorld(); }

  function renderAll() { renderTop(); renderWorld(); renderHud(); renderCard(); renderTray(); renderOut(); renderReport(); }

  function blocksOf() { return (ui.report || []).filter(function (x) { return x.level === 'block'; }); }
  function renderTop() {
    var rec = S.rec, bl = blocksOf(), from = rec.id && rec.id !== 'workshop' && App.raw[rec.id];
    var kind = (KINDS[kindOf(rec)] || 'Amplifier').toLowerCase();
    var next;
    var ev = ui.live && !ui.live.error ? ui.live.events || [] : [];
    if (ui.live && !ui.live.error) next = '<span class="ws-st on">On.</span> ' + bestLine() + esc(liveLine()) + (ev.length ? ' <button type="button" class="btn small" data-go="' + esc(ev[0].key) + '">Show me</button>' : '') + scoreJump();
    else if (ui.live && ui.live.error) next = '<span class="ws-st err">The bench could not run it:</span> ' + esc(ui.live.error);
    else if (bl.length) { var fv = firstValve(); next = '<span class="ws-st">' + bl.length + ' to do.</span> Next: ' + esc(bl[0].text) + (fv ? ' ' + esc(fv.words) + ' ' + fv.btn : '') + ' <button type="button" class="btn small" data-go="' + esc(bl[0].key) + '">Show me</button>'; }
    else next = '<span class="ws-st ok">Ready.</span> Switch it on to test it.';
    var M = ui.mode, line = M && M.kind === 'mission' ? 'Mission ' + M.n + ' of ' + M.of + ': ' + low(M.mission.teaches) : M && M.kind === 'set' ? 'Set: rebuild it from its own bricks'
             : from ? 'From the library, a ' + kind : 'Free build, a ' + kind;
    var hintBtn = M && M.kind === 'mission' ? (S.mode.hinted ? '<button type="button" class="btn" disabled>Hint used</button>'
               : '<button type="button" class="btn" id="ws-hint" aria-describedby="ws-hint-cost">Hint</button><span class="sr" id="ws-hint-cost">A hint lights the stud that matters and costs the third star.</span>') : '';
    $('ws-top').innerHTML =
      '<div class="ws-tt"><p class="ws-kind">' + esc(line) + '</p><h1>' + esc(M && M.title || rec.name || 'My amplifier') + '</h1></div>' +
      '<div class="ws-acts"><a class="btn" href="#/workshop">Menu</a>' + hintBtn +
        '<button type="button" class="btn" id="ws-undo" aria-keyshortcuts="Control+Z"' + (S.past.length ? '' : ' disabled') + '>Undo</button>' +
        '<button type="button" class="btn" id="ws-redo" aria-keyshortcuts="Control+Shift+Z"' + (S.future.length ? '' : ' disabled') + '>Redo</button>' +
        '<button type="button" class="btn ws-snd" id="ws-snd" aria-pressed="' + (soundOn() ? 'true' : 'false') + '" aria-describedby="ws-snd-what">' + speakerIcon(soundOn()) + '<span class="ws-snd-t">Sound</span></button><span class="sr" id="ws-snd-what">A click as a brick goes home and the hum of the mains at switch-on.</span>' +
        '<button type="button" class="btn' + (bl.length ? '' : ' primary') + '" id="ws-on" aria-keyshortcuts="P" aria-pressed="' + (ui.live ? 'true' : 'false') + '">' + (ui.live ? 'Switch off' : 'Switch on') + '</button></div>' +
      goalChips() + '<p class="ws-next" id="ws-next">' + next + '</p>' + (ui.live && !ui.live.error ? overlaySwitch() : '');
    celebrate();
  }
  // a new best, said first in the status line for as long as the run that won it is on
  function bestLine() {
    var sc = ui.score; if (!sc || !(sc.n > (sc.was || 0))) return '';
    return '<b class="ws-best">' + (sc.n === 3 ? 'Three stars' : sc.n === 2 ? 'Two stars' : 'One star') + ', a new best.</b> ';
  }
  // the stars just won light up with a moment: after the switch-on sequence, or at once when an edit wins them while on
  function celebrate() {
    if (!ui.won || ui.powering) return;   // settle() calls again when the switch-on sequence ends
    Array.prototype.forEach.call(document.querySelectorAll('#ws-top .ws-goals li.won'), function (li) { li.classList.add('pop'); });
    ui.won = null;
  }
  // after a scored run, the way on from the top band: the next mission once a star is earned, else a jump to the stars
  function scoreJump() {
    var M = ui.mode, sc = ui.score; if (!M || !M.def || !sc) return '';
    if (M.kind === 'mission' && M.next && sc.n >= 1) return ' <a class="btn small primary" href="#/workshop?mission=' + esc(M.next.id) + '">Next: ' + esc(M.next.name) + '</a>';
    return ' <button type="button" class="btn small" data-act="stars">See the stars</button>';
  }
  // the three stars under the title: hollow until it plays, lit when earned
  function starIcon(on) { return '<svg class="ws-star' + (on ? ' on' : '') + '" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/></svg>'; }
  function goalChips() {
    var M = ui.mode; if (!M || !M.def) return '';
    var sc = ui.live && !ui.live.error ? ui.score : null, lv = levelNow(S.rec);
    return '<ol class="ws-goals" aria-label="Stars">' + M.def.map(function (st, k) {
      var row = sc && sc.rows[k], on = !!(sc && k < sc.n), miss = row && !on ? row.rules.filter(function (x) { return !x.ok; })[0] : null;
      var now = !row || on ? '' : row.failed ? 'something failed' : sc.capped && k === 2 && row.ok ? 'the hint took it' : miss && miss.now ? miss.now : '';
      var won = on && ui.won && k >= ui.won.from && k < ui.won.to;
      return '<li class="' + (on ? 'on' : row ? 'miss' : '') + (won ? ' won' : '') + '">' + starIcon(on) + '<span class="sr">' + (on ? 'Earned: ' : 'Star ' + (k + 1) + ': ') + '</span><span>' + esc(G.starWords(st, lv)) + '</span>' +
             (now ? '<span class="sr">, now: </span><span class="ws-now">' + esc(now) + '</span>' : '') + '</li>';
    }).join('') + '</ol>';
  }
  function liveLine() {
    var L = ui.live, e = L.e, r = e.res, pre = S.rec.type === 'preamp';
    var most = pre ? f(r.maxOut.vrms, 1) + ' V rms before it clips' : App.watts(r.maxOut.p).join(' ') + ' before it clips';
    var ev = L.events || [], fails = ev.filter(function (x) { return x.tier === 'fail'; }).length, warns = ev.length - fails;
    var count = [fails ? fails + ' failed' : '', warns ? warns + ' warning' + (warns > 1 ? 's' : '') : ''].filter(Boolean).join(', ');
    return most + ', ' + minus(f(r.gainDb, 1)) + ' dB of gain. ' + (ev.length ? cap(count) + ': ' + ev[0].words : 'Nothing failed and nothing is near its limit.');
  }

  function renderWorld() {
    var world = $('ws-world'), keep = document.activeElement && world.contains(document.activeElement) ? document.activeElement.id : null;
    ui.column = !!(narrowQ && narrowQ.matches);
    var w = V.html(S.rec, cat, ui);
    var sx = world.scrollLeft, an = anchorPlot(world), ak = an && an.getAttribute('data-key'), y0 = an ? an.getBoundingClientRect().top : 0;
    world.innerHTML = w.html;
    if (!(ui.live && !ui.live.error)) { stopSeq(); phases(false); } else if (!seq.length && !world.classList.contains('on')) phases(true);
    OVERLAYS.forEach(function (o) { if (o[0]) world.classList.toggle('ov-' + o[0], ui.overlay === o[0] && !!ui.ov); });
    world.classList.toggle('holding', !!ui.hand);
    world.scrollLeft = sx;
    lastWorld = w;
    if (w.shown) Object.keys(w.shown).forEach(function (k) { if (w.shown[k]) ui.seen[k] = 1; });
    redrawWires();
    // plots that grow in above it would push it down the page: scroll by what they added
    var a2 = ak && world.querySelector('.ws-plot[data-key="' + ak + '"]');
    if (a2) { var dy = a2.getBoundingClientRect().top - y0; if (Math.abs(dy) > 0.5) root.scrollBy(0, dy); }
    if (ui.hintAt) {
      var h = ui.hintAt, hs = h.stud ? world.querySelector('[data-key="' + h.key + '"][data-stud="' + h.stud + '"]') : null, hp = world.querySelector('.ws-plot[data-key="' + h.key + '"]');
      if (hs) hs.classList.add('hint'); else if (hp) hp.classList.add('hint');
    }
    var id = ui.focus || keep;
    if (id && $(id)) $(id).focus({ preventScroll: !ui.viaKey });
    ui.focus = null; ui.fresh = null; ui.flash = null;
  }
  // the plot to hold still: the one the player is at (just placed, selected, picked, or holding focus), else the first
  // one on the board in view
  function anchorPlot(world) {
    var x = ui.fresh || ui.sel || ui.target, q = x && world.querySelector('.ws-plot[data-key="' + x.key + '"]');
    if (q) return q;
    var a = document.activeElement; if (a && world.contains(a) && a.closest('.ws-plot:not(.ground)')) return a.closest('.ws-plot');
    var dock = $('ws-dock'), bottom = dock ? dock.getBoundingClientRect().top : root.innerHeight, ps = world.querySelectorAll('.ws-plot:not(.ground)');
    for (var i = 0; i < ps.length; i++) { var r = ps[i].getBoundingClientRect(); if (r.bottom > 0 && r.top < bottom) return ps[i]; }
    return null;
  }
  function redrawWires() { var g = $('ws-grid'); if (g && lastWorld) V.wires(g, lastWorld.plots, lastWorld.layout); }

  // ------------------------------------------------------------------ the inspector card: the brick in hand, a picked stud, or a placed brick
  function plotOf(key) { return Bd.plotByKey(S.rec, cat, key); }
  function brickAt(sel) { var p = sel && plotOf(sel.key); return p && p.bricks[sel.n] ? { p: p, b: p.bricks[sel.n] } : null; }
  function renderCard() {
    var card = $('ws-card'), keep = document.activeElement && card.contains(document.activeElement) ? document.activeElement.id : null;
    var html = '';
    if (ui.hand) html = handCard();
    else if (ui.sel && brickAt(ui.sel)) html = selCard();
    else if (ui.target) html = targetCard();
    card.hidden = !html; card.className = 'ws-card' + (ui.hand ? ' hand' : '');
    card.innerHTML = html;
    $('ws-dock').classList.toggle('inspecting', !!(ui.sel && !ui.hand));
    if (keep && $(keep)) $(keep).focus({ preventScroll: true });
  }
  function litCount() { return document.querySelectorAll('#ws-world .ws-sock.lit, #ws-world .ws-brick.lit').length; }
  function handCard() {
    var b = ui.hand, fc = V.trayFace(b, cat), n = litCount();
    return '<div class="ws-ch"><span class="ws-tg">' + V.glyph(b, cat) + '</span><div class="ws-cn"><b>' + esc(fc.name) + '</b><span>' + esc(fc.line || '') + '</span></div>' +
      '<button type="button" class="btn small" data-act="cancel">Put it back</button></div>' +
      '<p class="ws-hint">' + (n ? 'Tap a lit stud to place it: ' + n + (n === 1 ? ' place takes' : ' places take') + ' it. Arrow keys move between them, Enter places, Esc puts it back.'
                               : 'Nothing on this board takes it yet. ' + whyNot(b)) + '</p>';
  }
  function whyNot(b) {
    if (b.type === 'board' && b.plot === 'follower') return 'A follower goes between a driver and the output valve: seat two valves first.';
    if (b.type === 'board' && b.plot === 'heater') return 'A heater board feeds indirectly heated valves: seat one first.';
    if (b.type === 'board' && b.plot === 'filament') return 'A filament board feeds a directly heated valve: seat one first.';
    if (b.type === 'interstage-transformer' || b.type === 'capacitor') return 'Seat a valve first.';
    return 'Seat a valve first, then its parts have somewhere to go.';
  }
  function targetCard() {
    var p = plotOf(ui.target.key), s = p && (p.studs || []).filter(function (q) { return q.id === ui.target.stud; })[0];
    if (!p) return '';
    return '<div class="ws-ch"><div class="ws-cn"><b>' + esc(s ? cap(s.label) : p.label) + '</b><span>' + esc(p.label) + '</span></div><button type="button" class="btn small" data-act="untarget">Done</button></div>' +
      '<p class="ws-hint">Pick a brick from the tray to put here: the ones that fit are marked.</p>';
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  // a capitalised word starts lower case mid-sentence; an acronym (LM317, B+, CCS) keeps its capitals
  function low(s) { return s && /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
  function fieldsFor(x) {
    var b = x.b, t = cat.types[b.type];
    if (b.type === 'board') {
      var m = cat.reg[b.module] || {}, der = (m.game && m.game.derive) || {};
      return (m.params || []).filter(function (q) { return der[q.id] == null && b.v[q.id] != null && (typeof b.v[q.id] === 'number' || q.choices); }).map(function (q) { return { def: q, id: q.id }; })
        .concat(((m.game && m.game.dials) || []).map(function (d) { return { def: d, id: d.id }; }));
    }
    if (b.type === 'output-transformer' && !(b.v && b.v.zp_ohm)) return [];
    return ((t && t.fields) || []).map(function (q) { return { def: q, id: q.id }; });
  }
  function stepper(x, q, id) {
    var v = x.b.v[id], d = q.def, fid = 'ws-f-' + id;
    if (d.choices) return '<label class="f ws-step"><span>' + esc(d.label || id) + '</span><select id="' + fid + '" data-f="' + esc(id) + '">' +
      d.choices.map(function (c, i) { return '<option value="' + i + '"' + (String(c) === String(v) ? ' selected' : '') + '>' + esc((d.choice_labels || [])[i] || V.fieldWords(d, c)) + '</option>'; }).join('') + '</select></label>';
    return '<div class="ws-step"><label class="lbl" for="' + fid + '">' + esc(d.label || id) + '</label><div class="ws-sv">' +
      '<button type="button" class="btn" data-step="-1" data-f="' + esc(id) + '" aria-label="Lower ' + esc((d.label || id).toLowerCase()) + '">−</button>' +
      '<input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" id="' + fid + '" data-f="' + esc(id) + '" value="' + esc(V.fieldWords(d, v)) + '">' +
      '<button type="button" class="btn" data-step="1" data-f="' + esc(id) + '" aria-label="Raise ' + esc((d.label || id).toLowerCase()) + '">+</button></div></div>';
  }
  function selCard() {
    var x = brickAt(ui.sel), p = x.p, b = x.b, fc = V.face(b, cat), t = cat.types[b.type], st = ui.stress && ui.stress[p.key];
    var where = (p.studs || []).filter(function (s) { return s.id === b.stud; })[0];
    var mw = b.type === 'board' || b.type === 'lab-supply' ? null : V.moduleWords(p, cat);
    var sub = (where && p.kind !== 'stage' && p.kind !== 'source' && p.kind !== 'load' ? 'On the ' + where.label + ' of ' + p.label : p.label) + (mw ? ' (' + low(mw.text) + ')' : '');
    var head = '<div class="ws-ch"><span class="ws-tg">' + V.glyph(b, cat) + '</span><div class="ws-cn"><b>' + esc(b.part ? fc.name : b.type === 'valve' ? 'The ' + fc.name : fc.name) + '</b><span>' + esc(sub) + '</span></div>' +
      '<span class="ws-chb"><button type="button" class="btn small" data-act="remove" aria-keyshortcuts="Delete">Remove</button><button type="button" class="btn small" data-act="done">Done</button></span></div>';
    var body = '';
    if (b.type === 'valve') {
      var tb = cat.tubes[b.tube] || {}, lim = tb.limits || {}, s = S.rec.stages[p.stage] || {};
      body = '<p class="ws-facts">' + esc([fc.note, lim.pa_w ? lim.pa_w + ' W plate' + (lim.pa_basis === 'row' ? ', the sheet\'s highest row' : '') : null, lim.va_v ? lim.va_v + ' V plate' : null, tb.model && tb.model.mu ? 'μ ' + K.sig(tb.model.mu, 2) : null].filter(Boolean).join(', ')) + '</p>' +
        '<p class="ws-hint">' + esc(pointWords(p.stage, s)) + ' To swap it, pick another valve and place it on this socket.</p>';
    } else if (b.type === 'source' || b.type === 'load') {
      body = '<p class="ws-hint">' + (b.own ? esc('The design\'s own load, which the bench drives; the nearest on the shelf is ' + (cat.loads[b.load] ? cat.loads[b.load].label : b.load) + '. ') : '') + 'To change it, pick another from Sources and loads and place it here.</p>';
    } else {
      body = '<div class="ws-fields">' + fieldsFor(x).map(function (q) { return stepper(x, q, q.id); }).join('') +
        (t && t.rating ? '<label class="f ws-step"><span>Rating</span><select id="ws-f-rating" data-f="rating">' + '<option value="">' + esc(b.part && fc.rating ? 'the part\'s: ' + fc.rating : 'not given') + '</option>' +
          t.rating.choices.map(function (c) { return '<option value="' + c + '"' + (b.rating === c ? ' selected' : '') + '>' + esc(c + ' ' + t.rating.unit) + '</option>'; }).join('') + '</select></label>' : '') +
        partSelect(b) + '</div>';
      if (b.part) body += '<p class="ws-hint">' + esc(fc.name + (cat.parts[b.part].maker ? ' by ' + cat.parts[b.part].maker : '') + ': its values come from the design that records it. Change one and it becomes a generic part.') + '</p>';
    }
    var sx = st ? st.filter(function (y) { return y.ref === b.slot || (b.type === 'valve' && y.ref === 'V'); }) : [];
    if (sx.length) body += '<ul class="ws-cs">' + sx.map(function (y) {
      return '<li class="' + y.level + '">' + esc(y.words || (y.q === 'margin' ? cap(y.role) + ': ' + V.stressWords(y) + (y.hold ? ' to hold its current.' : ' at the trough.') : y.rating != null ? cap(y.role) + ': ' + V.stressWords(y) + (y.when !== 'in use' ? ' ' + y.when : '') + ', within its rating.' : cap(y.role) + ': ' + K.sig(y.value, 3) + ' ' + y.unit + ', rating not known.')) + '</li>';
    }).join('') + '</ul>';
    return head + body;
  }
  function pointWords(i, s) {
    var row = ui.live && ui.live.sp && (ui.live.sp.rows || []).filter(function (r) { return r && r.i === i; })[0];
    if (row && row.va != null) return 'Running at ' + f(row.va, 0) + ' V and ' + f(row.ia * 1000, 1) + ' mA, ' + f(row.pa, 2) + ' W on the plate.';
    if (s.va_v && s.ia_mA) return 'Starts from ' + f(s.va_v, 0) + ' V and ' + f(s.ia_mA, 1) + ' mA; switch on to see where the parts put it.';
    return '';
  }
  function partSelect(b) {
    var ps = cat.bricks.filter(function (q) { return q.part && q.type === b.type && q.sim && q.v && b.type !== 'rectifier'; });
    if (b.type === 'rectifier') ps = cat.bricks.filter(function (q) { return q.type === 'rectifier'; });
    if (!ps.length) return '';
    var cur = b.type === 'rectifier' ? (b.v && b.v.part) || 'si' : b.part || '';
    return '<label class="f ws-step"><span>' + (b.type === 'rectifier' ? 'Rectifier' : 'Part') + '</span><select id="ws-f-part" data-f="part">' +
      (b.type === 'rectifier' ? '' : '<option value="">generic</option>') +
      ps.map(function (q) { var v = b.type === 'rectifier' ? (q.part || 'si') : q.part; return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(q.label + (q.maker ? ', ' + q.maker : '')) + '</option>'; }).join('') + '</select></label>';
  }

  // ------------------------------------------------------------------ the tray
  function shelves() { return ui.mode && ui.mode.bag ? [{ id: 'bag', label: ui.mode.kind === 'set' ? 'Its bricks' : 'The bag' }] : cat.shelves; }
  function brickBy(bk) { var bag = ui.mode && ui.mode.bag || []; for (var i = 0; i < bag.length; i++) if (bag[i].key === bk) return bag[i]; return cat.byKey[bk]; }
  function shelfBricks(id) {
    if (id === 'bag') return ui.mode && ui.mode.bag || [];
    var bs = cat.bricks.filter(function (b) { return b.shelf === id; });
    if (id === 'valves') {
      var by = function (a, b) { return a.label.localeCompare(b.label, 'en', { numeric: true }); };
      return bs.filter(function (b) { return b.role === 'output'; }).sort(by).concat(bs.filter(function (b) { return b.role !== 'output'; }).sort(by));
    }
    return bs.filter(function (b) { return b.generic; }).concat(bs.filter(function (b) { return !b.generic; }));
  }
  function fitsTarget(b) {
    if (!ui.target || b.sim === false) return false;
    var p = plotOf(ui.target.key); if (!p) return false;
    return V.litOn(p, C.fits(b, cat), b, S.rec).some(function (s) { return s.id === ui.target.stud || s.virtual; });
  }
  /* The valves the library's designs of a kind use in their last stage, most used first, and how many designs: a
     newcomer's free build is offered what was built before (a design added to the library joins in by itself). */
  var PLURAL = { speaker: 'speaker amps', headphone: 'headphone amps', line: 'line stages' }, ONE = { speaker: 'speaker amp', headphone: 'headphone amp', line: 'line stage' }, libUse = {};
  function libraryValves(kind) {
    if (libUse[kind]) return libUse[kind];
    var type = kind === 'line' ? 'preamp' : kind === 'headphone' ? 'headphone' : 'power', n = {}, total = 0;
    Object.keys(App.designs || {}).forEach(function (id) {
      var d = App.designs[id], st = d && d.type === type ? (d.stages || []).filter(function (x) { return x && x.tube; }) : [];
      if (st.length) { var t = st[st.length - 1].tube; n[t] = (n[t] || 0) + 1; total++; }
    });
    return (libUse[kind] = { tubes: Object.keys(n).sort(function (a, b) { return n[b] - n[a] || (a < b ? -1 : 1); }), total: total });
  }
  // a free build with no valve yet: the valve the library's own designs of its kind use, and a button that picks it
  function firstValve() {
    if ((ui.mode && ui.mode.def) || (S.rec.stages || []).some(function (x) { return x && x.tube; })) return null;
    var kind = kindOf(S.rec), L = libraryValves(kind), b = L.tubes.length ? brickBy('valve:' + L.tubes[0]) : null;
    if (!b || b.sim === false) return null;
    var name = V.trayFace(b, cat).name;
    return { words: 'The library\'s ' + (L.total === 1 ? ONE[kind] + ' uses' : PLURAL[kind] + ' use') + ' the ' + name + (L.tubes.length > 1 ? ' most' : '') + '.',
             btn: '<button type="button" class="btn small" data-pick="' + esc(b.key) + '">Pick the ' + esc(name) + '</button>' };
  }
  // on a desktop the tray's row folds away to its shelves, to show more of the board; the choice stays in this browser
  var FOLD = 'set-amp.workshop.tray-folded';
  function folded() { try { return root.localStorage.getItem(FOLD) === '1'; } catch (e) { return false; } }
  function setFold(on) { try { root.localStorage.setItem(FOLD, on ? '1' : '0'); } catch (e) { /* private mode: the choice lasts for this page */ } }
  function toggleFold() {
    var on = !folded(); setFold(on); renderTray();
    var b = document.querySelector('#ws-tray .ws-fold'); if (b) b.focus({ preventScroll: true });
    say(on ? 'Tray folded: its shelves stay, and a shelf opens it again.' : 'Tray open.');
  }
  function renderTray() {
    var tray = $('ws-tray'), act = document.activeElement, keepBk = act && act.closest && act.closest('#ws-row') ? act.getAttribute('data-bk') : null, keepTab = act && act.closest && act.closest('#ws-shelves') ? act.getAttribute('data-shelf') : null;
    if (ui.target && !shelfBricks(ui.shelf).some(fitsTarget)) {
      var sh = shelves().filter(function (s) { return shelfBricks(s.id).some(fitsTarget); })[0]; if (sh) ui.shelf = sh.id;
    }
    var bricks = shelfBricks(ui.shelf), cur = ui.hand ? ui.hand.key : null;
    var focusIdx = Math.max(0, bricks.map(function (b) { return b.key; }).indexOf(keepBk || cur || ''));
    var grp = '', row = bricks.map(function (b, i) {
      var g = ui.shelf === 'valves' ? (b.role === 'output' ? 'Output valves' : 'Small valves') : '';
      var head = g && g !== grp ? '<span class="ws-grp" aria-hidden="true">' + esc(g) + '</span>' : ''; grp = g || grp;
      var html = V.trayBrick(b, cat, cur === b.key, i === focusIdx ? 0 : 1);
      if (ui.target && fitsTarget(b)) html = html.replace('class="ws-tb', 'class="ws-tb fits');
      return head + html;
    }).join('');
    var shelf = shelves().filter(function (s) { return s.id === ui.shelf; })[0] || {}, fold = folded() && !ui.target;
    $('ws-dock').classList.toggle('folded', fold);
    // the fold comes last, after the row, so Tab goes from a shelf to its bricks; the grid puts it beside the shelves
    tray.innerHTML = '<div class="ws-shelves" id="ws-shelves" role="tablist" aria-label="Shelves">' + shelves().map(function (s) {
        var on = s.id === ui.shelf;
        return '<button type="button" role="tab" id="ws-tab-' + esc(s.id) + '" data-shelf="' + esc(s.id) + '" aria-selected="' + on + '" aria-controls="ws-row" tabindex="' + (on ? 0 : -1) + '">' + esc(s.label) + '</button>';
      }).join('') + '</div>' +
      '<div class="ws-row" id="ws-row" role="tabpanel" aria-labelledby="ws-tab-' + esc(ui.shelf) + '" aria-label="' + esc(shelf.label || '') + '">' + row + '</div>' +
      '<button type="button" class="btn small ws-fold" data-act="fold" aria-controls="ws-row" aria-expanded="' + !fold + '" aria-keyshortcuts="T">' +
        '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>' + (fold ? 'Open the tray' : 'Fold the tray') + '</button>';
    if (keepBk && tray.querySelector('[data-bk="' + keepBk + '"]')) tray.querySelector('[data-bk="' + keepBk + '"]').focus({ preventScroll: true });
    else if (keepTab && $('ws-tab-' + keepTab)) $('ws-tab-' + keepTab).focus({ preventScroll: true });
    rowEnd();
  }
  // the shelf fades its lower row while more bricks wait below it
  function rowEnd() {
    var r = $('ws-row'); if (!r) return;
    var more = r.scrollHeight > r.clientHeight + 1;
    r.classList.toggle('more', more);
    r.classList.toggle('end', !more || r.scrollTop + r.clientHeight >= r.scrollHeight - 2);
  }

  // ------------------------------------------------------------------ switch-on: E13, E14 and the bench
  // the goals' own run (GameGoals.run), so the stars judge exactly what the instruments show
  function run(rec) {
    var t0 = Date.now(), L = G.run(rec, env, cat, levelNow(rec));
    if (L.blocked) return { error: L.blocked[0].text };
    L.ms = Date.now() - t0; return L;
  }
  // the stars of this run, the best kept on the shelf, every valve that played lit
  function scoreNow() {
    var L = ui.live; ui.score = null;
    if (!L || L.error) return;
    Sh.lightUp(shelf(), S.rec);
    var M = ui.mode;
    if (M && M.def) {
      ui.score = G.stars(M.def, G.figures(L, S.rec, cat), !!S.mode.hinted, levelNow(S.rec));
      ui.score.was = Sh.best(shelf(), M.kind, M.id);
      Sh.score(shelf(), M.kind, M.id, ui.score.n, packNow());
      // stars this run newly won: they light with a moment once the switch-on sequence settles (celebrate)
      if (ui.score.n > (ui.score.was || 0)) ui.won = { from: ui.score.was || 0, to: ui.score.n };
    }
    keepShelf();
  }
  function stressMap(rows) {
    var m = {}, plots = Bd.project(S.rec, cat);
    rows.forEach(function (x) { var k = Ev.plotKey(x.key, plots); if (k) (m[k] = m[k] || []).push(x); });
    return m;
  }
  // everything the world and the dock show of a live amp, from one run
  function maps() {
    var L = ui.live, ok = !!(L && !L.error);
    ui.stress = ok ? stressMap(L.stress) : null;
    ui.events = ok ? Ev.byPlot(L.events) : null;
    ui.rails = ok ? railsOf(L) : null;
    ui.traces = ok ? tracesOf(L) : null;
    ui.ov = ok && ui.overlay ? overlayOf(ui.overlay, L) : null;
  }
  // the B+ meter: where the rail settles and the peak it reaches at switch-on, before the valves draw
  function railsOf(L) {
    var R = L.sp && L.sp.rails && L.sp.rails.bplus, T = treeOf(L), s = T && T.supplies && T.supplies.bplus;
    var v = R ? R.v : s ? s.v : null, hv = R && R.hv ? R.hv : s && s.hv ? s.hv.v : null;
    return v == null ? null : { bplus: { v: v, hv: hv != null && Math.abs(hv) > Math.abs(v) ? hv : v } };
  }
  function treeOf(L) { var T = L && L.e && L.e.tree; return T && !T.error ? T : null; }
  // each stage's output over one cycle at the drive level (E10), for the traces on the board and the scope
  function tracesOf(L) {
    var e = L.e; if (!e || !e.dl || !e.chain || !root.Bench || !root.Bench.trace) return null;
    try {
      // past the clip the bench's own wave (E16: a grid past 0 V draws current from what drives it)
      var tr = root.Bench.trace(e.chain, e.dl.vinPk, 48), plots = Bd.project(S.rec, cat), out = { $out: tr.out };
      tr.trace.forEach(function (x, i) { var p = plots.filter(function (q) { return q.stage === i && (q.kind === 'stage' || q.kind === 'follower'); })[0]; if (p) out[p.key] = x.out; });
      return out;
    } catch (err) { return null; }
  }
  // past the clip: whose grid draws current, how much, from what, and how far that moves its bias (E16)
  function gridNote(e) {
    var g = e.dl && e.dl.clipped && e.dl.grid; if (!g) return '';
    var st = e.chain.stages[g.stage] || {}, nm = App.tubeShort(st.tubeId) || 'valve';
    var from = g.rs > 0 ? 'the ' + K.ohms(g.rs, 2) + ' that drives it' : 'a source taken as ideal, since its own resistance is not known';
    var held = [];
    if (g.blocking_v >= 0.05) held.push('the coupling capacitor charges and holds the grid ' + f(g.blocking_v, 2) + ' V lower');
    if (g.cathode_v >= 0.05) held.push('the cathode resistor carries it and sits ' + f(g.cathode_v, 2) + ' V higher');
    return '<p class="calm">Past the clip the ' + esc(nm) + '\'s grid draws current, up to ' + esc(f(g.peak_mA, 2)) + ' mA, from ' + esc(from) + '. ' +
      (held.length ? 'While the tone lasts, ' + esc(held.join(', and ')) + ', so the stage runs colder. ' : '') +
      'The bench takes the grid as Koren\'s valve models do, a diode and 2 kΩ, so the wave and the distortion show it.</p>';
  }
  function relive() {
    if (!ui.live) return;
    if (blocksOf().length) { ui.live = null; maps(); alertOnce('Switched off: ' + blocksOf()[0].text); return; }
    ui.live = run(S.rec); maps(); scoreNow();
  }
  function toggleOn() {
    if (ui.live) { ui.live = null; ui.won = null; ui.powering = false; maps(); clearHud(); say('Switched off.'); renderAll(); return; }
    var bl = blocksOf();
    if (bl.length) { alertOnce('Not yet: ' + bl.length + ' to do. ' + bl[0].text); go(bl[0].key); return; }
    ui.live = run(S.rec); maps(); scoreNow();
    ui.hand = null; ui.target = null; ui.powering = !ui.live.error;
    renderAll();
    if (!ui.live.error) { var ev0 = (ui.live.events || [])[0]; centre(ev0 ? ev0.key : lastStageKey()); blip('mains', powerUp()); }
    say(ui.live.error ? 'The bench could not run it: ' + ui.live.error : 'On. ' + liveLine() + starWordsNow());
  }
  function starWordsNow() {
    var sc = ui.score; if (!sc) return '';
    return ' ' + (sc.n === 3 ? 'Three stars.' : sc.n === 2 ? 'Two stars.' : sc.n === 1 ? 'One star.' : 'No stars yet.') + (sc.n > (sc.was || 0) ? ' A new best.' : '');
  }
  function renderOut() {
    var out = $('ws-out'), L = ui.live;
    if (!L) { out.hidden = true; out.innerHTML = ''; return; }
    out.hidden = false;
    if (L.error) { out.innerHTML = '<h2>On the bench</h2><p class="err">The bench could not run this build: ' + esc(L.error) + '</p>'; return; }
    var e = L.e, r = e.res, T = e.tree && !e.tree.error ? e.tree : null, pre = S.rec.type === 'preamp', lv = levelNow(S.rec), stats = '';
    stats += pre ? App.stat(f(r.maxOut.vrms, 1), 'V rms', 'most before clipping') : App.stat(App.watts(r.maxOut.p)[0], App.watts(r.maxOut.p)[1], 'most before clipping', 'into ' + K.ohms(e.chain.load.ohms, 3));
    stats += App.stat(minus(f(r.gainDb, 1)), 'dB', 'gain', 'from the source to the ' + App.loadWord(e.n));
    stats += App.stat(App.pct(e.dl.thd), '%', 'distortion', (e.dl.clipped ? 'past the clip, asked for ' : 'at ') + levelWords(lv), e.dl.clipped ? 'limit' : '');
    var L0 = App.lastTriode(e.chain), row = (L.sp.rows || []).filter(function (x) { return x && x.i === L0; })[0], s0 = S.rec.stages[L0] || {}, t0 = cat.tubes[s0.tube] || {};
    if (row && row.va != null) stats += App.stat(f(row.va, 0) + ' V', f(row.ia * 1000, 1) + ' mA', 'the ' + App.tubeShort(s0.tube) + '\'s point', t0.limits && t0.limits.pa_w ? f(100 * row.pa / t0.limits.pa_w, 0) + ' % of its plate rating' : '', row.pa > (t0.limits || {}).pa_w ? 'limit' : '');
    else if (s0.va_v) stats += App.stat(f(s0.va_v, 0) + ' V', f(s0.ia_mA, 1) + ' mA', 'the ' + App.tubeShort(s0.tube) + '\'s point', 'as the designer recorded it');
    if (T) stats += humStat(T, e.chain);
    // the drawer: filament noise and the expert's figures (output impedance, the two corners, the heat), the parts
    // checked against a rating, and how the bench ran
    var more = T ? App.noiseStat(T) : '';
    if (r.zout != null) more += App.stat(K.ohms(r.zout, 2).replace(/\s*Ω$/, ''), 'Ω', 'output impedance', 'damping ' + f(e.chain.load.ohms / r.zout, 1), '', root.Designs.outAssumed(e.n));
    if (r.lf != null) more += App.stat(f(r.lf, 1), 'Hz', 'low −3 dB', '');
    if (r.hf != null) more += App.highStat(r);
    if (T && T.heat) more += App.stat(App.watts(T.heat.total_w)[0], App.watts(T.heat.total_w)[1], 'heat', 'supplies, plates and filaments');
    var evs = L.events || [], rated = L.stress.filter(function (x) { return x.rating != null; }).length, unknown = L.stress.length - rated;
    var clipNote = gridNote(e);
    out.innerHTML = scoreBlock() + '<h2>On the bench</h2><div class="stats">' + stats + '</div>' + safetyLine(e) +
      (evs.length ? '<ul class="ws-stress">' + evs.map(function (x) { return '<li class="' + x.tier + '"><button type="button" data-go="' + esc(x.key) + '"><span class="ws-lv">' + V.evIcon(x.tier) + (x.tier === 'fail' ? 'Failed' : 'Warning') + '</span><span>' + esc(x.words) + '</span></button></li>'; }).join('') + '</ul>'
        : '<p class="calm">Nothing failed and nothing is near its limit.</p>') + clipNote +
      listenBlock() + parBlock() +
      '<details class="ws-more" id="ws-more"' + (ui.more ? ' open' : '') + '><summary><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5"/></svg>All figures and notes</summary>' +
        (more ? '<div class="stats">' + more + '</div>' : '') +
        '<p class="calm">' + rated + ' part' + (rated === 1 ? '' : 's') + ' checked against a rating' + (unknown ? ', ' + unknown + ' with no rating given' : '') + '.</p>' +
      '<p class="note">' + esc(L.anchored ? 'Run at the designer\'s recorded operating points. Change a part on the DC path and the bench works them out from the parts.'
        : 'Operating points worked out from the parts in ' + L.sp.rounds + ' round' + (L.sp.rounds === 1 ? '' : 's') + (L.sp.converged ? '' : ', not settled') + ', ' + L.ms + ' ms in all.') +
      (S.rec.game && S.rec.game.load ? ' Load: ' + esc(loadNow()) + '. Source: ' + esc(cat.sources[S.rec.game.source] ? cat.sources[S.rec.game.source].label : 'the source') + '.' : '') + '</p></details>' +
      '<div class="btns"><button type="button" class="btn small" data-act="replay">Replay the switch-on</button>' + (ui.mode && ui.mode.def ? '' : keepButtons()) + '</div>' + linkBox();
  }
  // hum at the output: none where every supply is ideal; a dash where a supply has no ripple model
  function humStat(T, chain) {
    var H = T.hum;
    if (!H || H.missing) return App.stat('–', '', 'hum at the output', App.humPerMv(T) || 'a supply here has no ripple model yet');
    if (H.total_rms > 0) return App.humStat(T, chain);
    var lab = Bd.project(S.rec, cat).some(function (p) { return p.lab != null && !p.stated; });
    return App.stat('None', '', 'hum at the output', lab ? 'the lab supply is ideal: it has no ripple' : 'no ripple reaches the output');
  }
  // the highest voltage in the build and where: the supply model's peak, else what the stages need (as on the bench)
  function safetyLine(e) {
    var T = e.tree && !e.tree.error ? e.tree : null, hi = App.modelPeak(T), need = 0, v, where;
    (e.res.stages || []).forEach(function (x) { if (x.supply > need) need = x.supply; });
    if (hi && Math.abs(hi.v) >= need) { v = Math.abs(hi.v); where = 'at ' + hi.where; } else { v = need; where = 'on the plates\' supply'; }
    if (!(v > 60)) return '';
    return '<p class="safety"><b>Up to ' + esc(Math.round(v)) + ' V</b> ' + esc(where) + '. Capacitors hold it after switch-off: discharge them and measure before you touch anything.</p>';
  }
  function minus(s) { return String(s).replace(/^-/, '−'); }

  // ------------------------------------------------------------------ switch-on (GAME.md section 11): filaments, B+, plates, then the signal
  var PHASES = ['pw-fil', 'pw-bplus', 'pw-plate', 'pw-sig'], seq = [], raf = 0, FULL = 'set-amp.workshop.powered';
  function stopSeq() { seq.forEach(clearTimeout); seq = []; if (raf) root.cancelAnimationFrame(raf); raf = 0; }
  function phases(on) { var w = $('ws-world'); if (!w) return; PHASES.concat(['on']).forEach(function (c) { w.classList.toggle(c, on); }); w.classList.remove('pw'); }
  // the whole sequence (about 2.5 s) the first time in a session or on Replay, 400 ms after; at once under reduced motion.
  // Returns how long it runs (ms), for the hum that goes with it.
  function powerUp(full) {
    stopSeq(); phases(false);
    if (full == null) { try { full = !root.sessionStorage.getItem(FULL); root.sessionStorage.setItem(FULL, '1'); } catch (e) { full = false; } }
    if (K.reduced) { settle(); return 0; }
    var at = full ? [150, 700, 1300, 1800, 2500] : [0, 80, 160, 260, 400], w = $('ws-world');
    w.classList.add('pw');
    PHASES.forEach(function (c, i) { seq.push(setTimeout(function () { w.classList.add(c); if (c === 'pw-bplus') countUp(at[2] - at[1], at[3] - at[2]); }, at[i])); });
    seq.push(setTimeout(settle, at[4]));
    return at[4];
  }
  function settle() { stopSeq(); phases(true); railText(1, 1); ui.powering = false; celebrate(); }
  // the B+ meter climbs to the switch-on peak, then falls back as the valves start to draw
  function countUp(up, down) {
    var t0 = root.performance.now();
    var step = function (t) { var u = (t - t0) / up, d = (t - t0 - up) / down; railText(Math.min(1, u), Math.max(0, Math.min(1, d))); raf = d < 1 ? root.requestAnimationFrame(step) : 0; };
    raf = root.requestAnimationFrame(step);
  }
  function railText(u, d) {
    Array.prototype.forEach.call(document.querySelectorAll('#ws-world .ws-vm'), function (el) {
      var v = +el.getAttribute('data-v'), hv = +el.getAttribute('data-hv'), x = d > 0 ? hv + (v - hv) * d : hv * u;
      el.textContent = (Math.abs(x) >= 100 ? Math.round(x) : K.sig(x, 3)) + ' V';
    });
  }

  // ------------------------------------------------------------------ the instruments in the dock: a scope, then power, distortion and hum
  function levelWords(lv) { return lv.unit === 'W' ? lv.value + ' W' : lv.value + ' V rms out'; }
  function humReading(L) {
    var T = treeOf(L), H = T && T.hum;
    if (!H || H.missing) return { v: '–', n: H && H.per_mv > 0 ? App.uv(H.per_mv).join(' ') + ' for each mV of ripple' : 'a supply has no ripple model', a: 0 };
    if (!(H.total_rms > 0)) return { v: 'None', n: Bd.project(S.rec, cat).some(function (p) { return p.lab != null && !p.stated; }) ? 'ideal lab supply' : 'no ripple reaches it', a: 0 };
    var spl = Ev.humSpl(L.e, G.ctxOf(S.rec, cat, levelNow(S.rec))), v = App.uv(H.total_rms).join(' ');
    if (spl != null) return { v: v, n: Math.max(0, Math.round(spl)) + ' dB SPL at the ear; the tick marks quiet, ' + Ev.QUIET_DB_SPL + ' dB', a: spl / 60, m: Ev.QUIET_DB_SPL / 60 };
    return { v: v, n: 'at the output', a: (Math.log10(H.total_rms) + 7) / 5 };
  }
  function renderHud() {
    var hud = $('ws-hud'), L = ui.live; if (!hud) return;
    if (!L || L.error) { hud.hidden = true; hud.innerHTML = ''; return; }
    var e = L.e, r = e.res, lv = levelNow(S.rec), line = S.rec.type === 'preamp', thd = e.dl ? e.dl.thd : null, clip = !!(e.dl && e.dl.clipped), hum = humReading(L), z = e.chain.load.ohms;
    // the level asked, in the meter's own unit: watts into the load, or volts out of a line stage; a decade below it to a thousand times above
    var ask = line ? lv.value : lv.unit === 'W' ? lv.value : lv.value * lv.value / z, most = line ? r.maxOut.vrms : r.maxOut.p;
    // the tick on the power meter is the level asked
    var ms = [{ id: 'power', l: line ? 'Output' : 'Power', v: line ? K.sig(most, 3) + ' V' : App.watts(most).join(' '), n: 'before clipping; the tick marks the ' + (line ? K.sig(ask, 3) + ' V' : App.watts(ask).join(' ')) + ' asked', a: (Math.log10(most / ask) + 1) / 4, m: 0.25 },
              // a hundredth of a percent to ten percent; past the clip the figure carries the grid's own current (E16), at
              // the drive that asks for the level, which the chain no longer makes
              { id: 'thd', l: 'Distortion', v: thd != null ? App.pct(thd) + ' %' : '–', n: (clip ? 'past the clip, asked for ' : 'at ') + levelWords(lv), a: thd > 0 ? Math.min(1, (Math.log10(thd * 100) + 2) / 3) : 0, hot: clip },
              { id: 'hum', l: 'Hum', v: hum.v, n: hum.n, a: hum.a, m: hum.m }];
    if (!hud.getAttribute('data-on')) {
      // the scope is the speaker too: press it to hear the wave it draws
      hud.innerHTML = '<button type="button" class="ws-scope" data-act="listen" aria-keyshortcuts="L" aria-describedby="ws-listen-what"><svg viewBox="0 0 120 44" preserveAspectRatio="none" aria-hidden="true"><path class="grid" d="M0 22H120M30 0V44M60 0V44M90 0V44"/><polyline pathLength="1" points=""/></svg>' +
          '<span class="ws-sc">' + speakerIcon(true) + '<span class="ws-sc-t">Listen</span></span></button><span class="sr" id="ws-listen-what"></span>' +
        ms.map(function (x) { return '<div class="ws-mt" data-m="' + x.id + '"><span class="ws-ml">' + esc(x.l) + '</span><b class="ws-mv"></b><span class="ws-mb" aria-hidden="true"><i></i><s></s></span><span class="ws-mn"></span></div>'; }).join('') +
        '<button type="button" class="btn small more" data-act="more">All figures</button>';
      hud.setAttribute('data-on', '1');
    }
    hud.hidden = false;
    var out = ui.traces && ui.traces.$out, pl = hud.querySelector('polyline');
    pl.setAttribute('points', out ? V.wave(out, 120, 44, 2) : '');
    hud.querySelector('#ws-listen-what').textContent = 'Plays this wave, at ' + levelWords(lv) + ', as a tone with the build\'s hum and noise at their true levels.';
    ms.forEach(function (x) {
      var el = hud.querySelector('[data-m="' + x.id + '"]'), bar = el.querySelector('.ws-mb');
      el.querySelector('.ws-mv').textContent = x.v; el.querySelector('.ws-mn').textContent = x.n; el.classList.toggle('hot', !!x.hot);
      bar.style.setProperty('--a', Math.max(0, Math.min(1, x.a || 0)).toFixed(3));
      bar.querySelector('s').hidden = x.m == null; if (x.m != null) bar.style.setProperty('--m', x.m.toFixed(3));
    });
  }
  function clearHud() { var h = $('ws-hud'); if (h) h.removeAttribute('data-on'); }

  // ------------------------------------------------------------------ sound (GAME.md section 20): off until turned on; Listen plays when asked
  var SOUND = 'set-amp.sound', audio = null, playing = null, heard = null;
  function soundOn() { try { return root.localStorage.getItem(SOUND) === '1'; } catch (e) { return false; } }
  function speakerIcon(on) {
    return '<svg class="ws-spk" viewBox="0 0 20 20" aria-hidden="true"><path class="b" d="M3 7.5h3.2L10.5 4v12L6.2 12.5H3z"/>' +
           (on ? '<path d="M13 7.2a4 4 0 0 1 0 5.6M15.3 5a7 7 0 0 1 0 10"/>' : '<path d="M13.5 7.5l5 5M18.5 7.5l-5 5"/>') + '</svg>';
  }
  function toggleSound() {
    var on = !soundOn();
    try { if (on) root.localStorage.setItem(SOUND, '1'); else root.localStorage.removeItem(SOUND); } catch (e) {}
    var b = $('ws-snd');
    if (b) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.innerHTML = speakerIcon(on) + '<span class="ws-snd-t">Sound</span>'; }
    if (on) { ctx(); blip('click'); }
    say(on ? 'Sound on: a click as a brick goes home, the mains hum at switch-on.' : 'Sound off. Listen still plays when you press it.');
  }
  // one audio context, made on the first sound (always in answer to a press, so the browser lets it play)
  function ctx() {
    if (!audio) { var A = root.AudioContext || root.webkitAudioContext; if (!A) return null; try { audio = new A(); } catch (e) { return null; } }
    if (audio.state === 'suspended' && audio.resume) audio.resume();
    // asked-for sound is media: let it play through a phone's silent switch where the browser allows it
    try { if (root.navigator && navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    return audio;
  }
  function play(what, make) {
    var c = ctx(); if (!c) return null;
    var xs = make(c.sampleRate), b = c.createBuffer(1, xs.length, c.sampleRate);
    b.getChannelData(0).set(xs);
    var s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start();
    heard = { what: what, secs: Math.round(100 * xs.length / c.sampleRate) / 100 };
    return s;
  }
  // the click on snap and the hum at switch-on: only with the sound on
  function blip(what, ms) {
    if (!soundOn()) return;
    if (what === 'click') play('click', function (rate) { return Snd.click({ rate: rate }); });
    else if (what === 'mains') {
      var T = treeOf(ui.live), hz = T && T.hum && T.hum.hz || 100;
      play('mains', function (rate) { return Snd.mains({ rate: rate, hz: hz, secs: Math.max(0.8, (ms || 0) / 1000 + 0.4) }); });
    }
  }
  /* Listen's recipe: the scope's own cycle (held flat past a grid clip, as drawn), the hum and noise at the output. A
     supply with no ripple model leaves the hum unknown, and the words say so. */
  function listenRecipe() {
    var L = ui.live, out = ui.traces && ui.traces.$out; if (!L || L.error || !out) return null;
    var T = treeOf(L);
    return Snd.fromHum(out, T && T.hum);
  }
  function listen(raised) {
    var r = listenRecipe();
    if (!r) { say('Nothing reaches the ' + App.loadWord(ui.live && ui.live.e ? ui.live.e.n : 1) + ' to listen to.'); return; }
    if (!ctx()) { say('This browser cannot play sound.'); return; }
    stopListen();
    playing = play(raised ? 'listen-raised' : 'listen', function (rate) { return Snd.render(r, { rate: rate, raise: raised ? Snd.RAISE_DB : 0 }); });
    heard.words = Snd.words(r, raised);
    var sc = document.querySelector('#ws-hud .ws-scope'); if (sc) { sc.classList.add('playing'); sc.querySelector('.ws-sc-t').textContent = raised ? 'Raised' : 'Playing'; }
    if (playing) playing.onended = function () { playing = null; endListen(); };
    say((raised ? 'Playing with hum and noise ' + Snd.RAISE_DB + ' dB louder. ' : 'Playing. ') + heard.words);
  }
  function endListen() { var sc = document.querySelector('#ws-hud .ws-scope'); if (sc) { sc.classList.remove('playing'); sc.querySelector('.ws-sc-t').textContent = 'Listen'; } }
  function stopListen() { if (playing) { try { playing.onended = null; playing.stop(); } catch (e) {} playing = null; } endListen(); }
  // the words for the report: what Listen plays, and where hum and noise sit
  function listenBlock() {
    var r = listenRecipe(); if (!r) return '';
    return '<div class="ws-listen"><p>Listen plays this build\'s own wave as a tone, at a fixed and safe loudness, with its hum and noise at their true levels. ' + esc(Snd.words(r, false)) + '</p>' +
      '<div class="btns"><button type="button" class="btn small" data-act="listen" aria-keyshortcuts="L">' + speakerIcon(true) + 'Listen</button>' +
      '<button type="button" class="btn small" data-act="listen-raised" aria-keyshortcuts="Shift+L">' + speakerIcon(true) + 'Listen with hum and noise ' + Snd.RAISE_DB + ' dB louder</button></div></div>';
  }

  // ------------------------------------------------------------------ overlays (GAME.md section 12): one quantity on every plot
  var OVERLAYS = [['', 'Parts'], ['voltage', 'Voltage'], ['current', 'Current'], ['ripple', 'Ripple'], ['heat', 'Heat'], ['noise', 'Noise']];
  function overlaySwitch() {
    return '<div class="ws-ovs" role="group" aria-labelledby="ws-ovl" aria-keyshortcuts="O"><span class="ws-ovl" id="ws-ovl">Show on the board</span>' + OVERLAYS.map(function (o) {
      var on = (ui.overlay || '') === o[0];
      return '<button type="button" class="btn" data-ov="' + o[0] + '" aria-pressed="' + on + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  function setOverlay(kind, viaKey) {
    ui.overlay = kind; maps(); renderTop(); renderWorld();
    var o = OVERLAYS.filter(function (x) { return x[0] === kind; })[0];
    say(kind ? 'Showing ' + o[1].toLowerCase() + ' on every part.' : 'Showing the parts.');
    if (viaKey === false) { var b = document.querySelector('#ws-top [data-ov="' + kind + '"]'); if (b) b.focus({ preventScroll: true }); }
  }
  // the plots that hold a rail: the B+ and its feeds, the bias supply and its regulator
  var RAILS = ['feed', 'bplus', 'bias-supply', 'bias-feed'];
  function overlayOf(kind, L) {
    var e = L.e, T = treeOf(L), st = (e && e.res && e.res.stages) || [], plots = Bd.project(S.rec, cat), out = {}, H = T && T.hum;
    var uv = function (x) { return App.uv(x).join(' '); }, mA = function (a) { return K.sig(a, 3) + ' mA'; }, sup = function (id) { return T && id ? T.supplies[id] : null; };
    var heat = {}; if (T && T.heat) (T.heat.items || []).forEach(function (x) { var k = T.supplies[x.key] ? Ev.plotKey('supply:' + x.key, plots) : x.key; if (k) heat[k] = (heat[k] || 0) + x.heat_w; });
    var filRow = function (id) { return H && H.filament ? (H.filament.rows || []).filter(function (x) { return x.supply === id; })[0] : null; };
    plots.forEach(function (p) {
      var s = p.stage != null ? st[p.stage] : null, x = sup(p.supply), t = null, a = null, tb = p.stage != null && S.rec.stages[p.stage] ? cat.tubes[S.rec.stages[p.stage].tube] : null;
      if (kind === 'voltage') {
        if (p.kind === 'stage' && s) t = f(s.va, 0) + ' V plate to cathode';
        else if (p.kind === 'bias' && s && s.vg != null) t = s.rk ? f(-s.vg, s.vg > -10 ? 2 : 1) + ' V on the cathode' : minus(f(s.vg, 1)) + ' V on the grid';
        else if (RAILS.indexOf(p.kind) >= 0 && x) t = minus(f(x.v, 0)) + ' V' + (x.hv && Math.abs(x.hv.v) > Math.abs(x.v) * 1.02 ? ', ' + minus(f(x.hv.v, 0)) + ' V at switch-on' : '');
        else if ((p.kind === 'filament' || p.kind === 'heater') && x) t = f(x.v, 1) + ' V';
      } else if (kind === 'current') {
        if (p.kind === 'stage' && s) t = mA(s.ia * 1000) + ' plate current';
        else if ((p.kind === 'feed' || p.kind === 'bplus') && x) t = mA(x.drawn_mA || x.mA) + ' drawn';
        else if (p.kind === 'filament' && tb && tb.filament) t = f(tb.filament.a, 2) + ' A through the filament';
      } else if (kind === 'ripple') {
        if (RAILS.indexOf(p.kind) >= 0 && x && x.ripple_rms != null) { t = (x.ripple_rms > 0 ? (x.ripple_bound ? 'at most ' : '') + uv(x.ripple_rms) : 'no') + ' ripple'; a = x.ripple_rms > 0 ? (Math.log10(x.ripple_rms) + 7) / 5 : 0; }
        else if (p.kind === 'filament' && filRow(p.supply)) { var fr = filRow(p.supply); t = (fr.ripple && fr.ripple.v_fil > 0 ? uv(fr.ripple.v_fil) : 'no') + ' ripple on the filament'; a = fr.ripple && fr.ripple.v_fil > 0 ? (Math.log10(fr.ripple.v_fil) + 7) / 5 : 0; }
        else if (p.kind === 'load' && H && !H.missing) { t = (H.total_rms > 0 ? uv(H.total_rms) : 'no') + ' hum at the output'; a = H.total_rms > 0 ? (Math.log10(H.total_rms) + 7) / 5 : 0; }
      } else if (kind === 'heat') {
        var rs = (ui.stress && ui.stress[p.key] || []).filter(function (y) { return (y.q === 'heat' || y.q === 'plate') && y.ratio != null; }), pl = rs.filter(function (y) { return y.q === 'plate'; })[0];
        if (p.kind === 'stage' && pl) { a = pl.ratio; t = App.watts(pl.value).join(' ') + ' on the plate, ' + Math.round(100 * a) + ' % of its rating'; }
        else if (heat[p.key] != null) {
          t = App.watts(heat[p.key]).join(' ');
          if (rs.length) { a = Math.max.apply(null, rs.map(function (y) { return y.ratio; })); t += ', ' + Math.round(100 * a) + ' % of its rating'; }
        }
      } else if (kind === 'noise') {
        var nr = p.kind === 'filament' && filRow(p.supply);
        if (nr && nr.noise_at) t = uv(nr.noise_at.v_fil) + ' on the filament, ' + uv(nr.noise_at.out) + ' at the output';
        else if (p.kind === 'load' && H && H.filament && H.filament.rows && H.filament.rows.length) t = uv(H.noise_rms) + ' filament noise at the output';
      }
      if (t) out[p.key] = { text: t, a: a };
    });
    return out;
  }

  // ------------------------------------------------------------------ the engineer's report
  function renderReport() {
    var rep = ui.report || [], el = $('ws-rep');
    el.innerHTML = '<h2>Engineer\'s report</h2>' + (rep.length ? '<ul class="ws-items">' + rep.map(function (x) {
      return '<li class="' + x.level + '" data-level="' + x.level + '"><button type="button" data-go="' + esc(x.key) + '"><span class="ws-lv">' + (x.level === 'block' ? 'To do' : 'Note') + '</span><span>' + esc(x.text) + '</span></button></li>';
    }).join('') + '</ul>' : '<p class="calm">Nothing to fix and nothing to note.</p>');
  }
  function lastStageKey() { var ps = Bd.project(S.rec, cat).filter(function (p) { return p.kind === 'stage'; }); return ps.length ? ps[ps.length - 1].key : 'source'; }
  // scroll the world sideways so a plot sits in the middle of it, without moving the page
  function centre(key) {
    var world = $('ws-world'), g = $('ws-grid'), el = g && g.querySelector('.ws-plot[data-key="' + key + '"]');
    if (!el || world.scrollWidth <= world.clientWidth) return;
    world.scrollLeft = Math.max(0, g.offsetLeft + el.offsetLeft - (world.clientWidth - el.offsetWidth) / 2);
  }
  // bring a plot into view and point at it
  function go(key) {
    var el = document.querySelector('#ws-world .ws-plot[data-key="' + key + '"]');
    if (!el) return;
    reveal(el);
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    var t = el.querySelector('.ws-sock, .ws-brick'); if (t) t.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------------ edits
  function commit(rec, coalesce) {
    var now = Date.now(), co = coalesce && S.last && S.last.key === coalesce && now - S.last.t < 1200;
    if (!co) { S.past.push(S.rec); if (S.past.length > 200) S.past.shift(); }
    S.future = []; S.rec = rec; S.last = coalesce ? { key: coalesce, t: now } : null;
    ui.hintAt = null; ui.link = null;
    save();
    ui.report = Bd.report(S.rec, cat);
    relive();
    if (ui.sel && !brickAt(ui.sel)) ui.sel = null;
  }
  function pick(bk, viaKey) {
    var b = brickBy(bk); if (!b) return;
    if (b.sim === false) { say(b.label + ': not yet. ' + (b.more || (b.why ? K.cap(b.why) + '.' : 'The simulator cannot run it.'))); return; }
    if (ui.target && fitsTarget(b)) { var tg = ui.target; ui.target = null; ui.viaKey = viaKey; place(tg.key, tg.stud, b); return; }
    if (ui.hand && ui.hand.key === bk) { cancelHand(viaKey); return; }
    ui.hand = JSON.parse(JSON.stringify(b)); ui.sel = null; ui.target = null; ui.viaKey = viaKey;
    renderWorld(); renderCard(); renderTray();
    var lit = litList(), fc = V.trayFace(b, cat), sug = suggest(lit);
    say('Holding ' + fc.name + '. ' + (lit.length ? lit.length + (lit.length === 1 ? ' place takes' : ' places take') + ' it.' + (viaKey ? ' Arrow keys move between them, Enter places, Escape puts it back.' : '') : 'Nothing on this board takes it yet.'));
    if (sug) { sug.classList.add('sug'); reveal(sug); if (viaKey) sug.focus({ preventScroll: true }); }
  }
  // the lit place to try first: one in a plot still to do, else the first in reading order
  function suggest(lit) {
    var on = function (el, c) { var p = el.closest('.ws-plot'); return !!p && p.classList.contains(c); };
    return lit.filter(function (el) { return on(el, 'blocked'); })[0] || lit.filter(function (el) { return !on(el, 'ground'); })[0] || lit[0] || null;
  }
  // bring a lit place into view, inside the world and above the dock (on a phone the dock covers the lower half)
  function reveal(el) {
    var world = $('ws-world'), dock = $('ws-dock'); if (!el || !world) return;
    var wr = world.getBoundingClientRect(), r = el.getBoundingClientRect(), how = K.reduced ? 'auto' : 'smooth';
    if (r.left < wr.left + 8 || r.right > wr.right - 8) world.scrollTo({ left: world.scrollLeft + (r.left + r.width / 2) - (wr.left + wr.width / 2), behavior: how });
    var bottom = dock ? dock.getBoundingClientRect().top : root.innerHeight;
    if (r.top < 8 || r.bottom > bottom - 8) root.scrollBy({ top: (r.top + r.height / 2) - bottom / 2, behavior: how });
  }
  function cancelHand(viaKey) {
    var bk = ui.hand && ui.hand.key; ui.hand = null;
    renderWorld(); renderCard(); renderTray(); say('Put back.');
    if (viaKey && bk) { var t = document.querySelector('#ws-row [data-bk="' + bk + '"]'); if (t) t.focus(); }
  }
  function place(key, stud, brick) {
    var b = brick || ui.hand; if (!b) return;
    var r = Bd.put(S.rec, cat, key, stud, b);
    if (r.error) { say(r.error); return; }
    var before = Bd.plotByKey(S.rec, cat, key);
    commit(r.rec); blip('click');
    ui.hand = null; ui.target = null;
    var sel = findPlaced(key, stud, b, before);
    ui.sel = sel; ui.fresh = sel; ui.focus = sel ? 'ws-b-' + sel.key + '-' + sel.n : null;
    renderAll();
    if (sel) reveal($('ws-b-' + sel.key + '-' + sel.n));
    var p = sel ? plotOf(sel.key) : plotOf(key), fc = V.trayFace(b, cat);
    var made = p && (p.module ? ' ' + p.label + ' is now ' + article(cat.reg[p.module].short || cat.reg[p.module].name) + '.' : p.draft ? ' ' + p.label + ' is unfinished: ' + ghostWords(p) : '');
    say('Placed ' + fc.name + ' on ' + (p ? p.label : key) + '.' + (made || ''));
  }
  function article(s) { s = String(s); return (/^[aeiou]/i.test(s) && !/^(one|use)/i.test(s) ? 'an ' : 'a ') + s.charAt(0).toLowerCase() + s.slice(1); }
  function ghostWords(p) { var g = (p.ghosts || []).map(function (x) { return x.brick.replace(/-/g, ' ') + ' on the ' + x.stud; }); g = g.filter(function (x, i) { return g.indexOf(x) === i; }).slice(0, 3); return g.length ? 'it still needs ' + g.join(', or ') + '.' : 'these parts make nothing the simulator knows.'; }
  // the brick just placed: on a new stage the valve moved the stages along; elsewhere the last of its type on its stud
  function findPlaced(key, stud, b, before) {
    if (key === 'new') {
      var ps = Bd.project(S.rec, cat).filter(function (p) { return (p.kind === 'stage' && p.tube === b.tube) || (p.kind === 'follower' && p.module === b.module); });
      return ps.length ? { key: ps[0].key, n: 0 } : null;
    }
    var p = plotOf(key); if (!p || !p.bricks.length) return null;
    var n = -1; p.bricks.forEach(function (q, i) { if (q.type === b.type && (q.stud === stud || b.type === 'board' || b.type === 'lab-supply' || p.kind === 'stage' || p.kind === 'source' || p.kind === 'load')) n = i; });
    return n >= 0 ? { key: key, n: n } : null;
  }
  function select(key, n, viaKey) {
    var id = 'ws-b-' + key + '-' + n;
    ui.sel = { key: key, n: n }; ui.target = null; ui.viaKey = viaKey; ui.focus = id;
    renderWorld(); renderCard(); renderTray();
    reveal($(id));   // the card may have grown the dock: keep the brick being edited above it
    var x = brickAt(ui.sel); if (x) say(V.face(x.b, cat).name + ' selected. ' + (viaKey ? 'Plus and minus change its value, Delete removes it, Escape is done.' : ''));
  }
  function deselect(viaKey) {
    var had = ui.sel; ui.sel = null; ui.target = null; renderWorld(); renderCard(); renderTray();
    if (viaKey && had) { var t = document.querySelector('#ws-row [tabindex="0"]'); if (t) t.focus(); }
  }
  function removeSel() {
    var x = brickAt(ui.sel); if (!x) return;
    var nm = V.face(x.b, cat).name, r = Bd.remove(S.rec, cat, ui.sel.key, ui.sel.n);
    if (r.error) { say(r.error); return; }
    var key = ui.sel.key; commit(r.rec); ui.sel = null;
    renderAll(); say('Removed ' + nm + '.');
    var el = document.querySelector('#ws-world .ws-plot[data-key="' + key + '"] .ws-sock, #ws-world .ws-plot[data-key="' + key + '"] .ws-brick');
    if (el) el.focus({ preventScroll: true });
  }
  function changeSel(ch, coalesce, words) {
    var r = Bd.change(S.rec, cat, ui.sel.key, ui.sel.n, ch);
    if (r.error) { say(r.error); return; }
    commit(r.rec, coalesce); renderAll();
    var x = brickAt(ui.sel); if (x && words !== false) say(words || (V.face(x.b, cat).value + (ui.live && !ui.live.error ? '. ' + liveLine() : '')));
  }
  function defOf(x, id) { var q = fieldsFor(x).filter(function (y) { return y.id === id; })[0]; return q ? q.def : null; }
  function stepSel(dir, decade, id) {
    var x = brickAt(ui.sel); if (!x) return;
    var qs = fieldsFor(x), q = id ? qs.filter(function (y) { return y.id === id; })[0] : qs.filter(function (y) { return !y.def.choices || y.def.choices.length > 1; })[0];
    if (!q) { say('Nothing to set on this brick.'); return; }
    var v = stepValue(q.def, x.b.v[q.id], dir, decade);
    if (v == null || v === x.b.v[q.id]) { say('That is the ' + (dir > 0 ? 'highest' : 'lowest') + ' it goes.'); return; }
    var ch = { v: {} }; ch.v[q.id] = v;
    changeSel(ch, ui.sel.key + ':' + ui.sel.n + ':' + q.id);
  }
  function series(name) { return name === 'E24' ? E24 : E12; }
  function stepValue(d, v, dir, decade) {
    if (d.choices) { var i = d.choices.map(String).indexOf(String(v)), j = Math.max(0, Math.min(d.choices.length - 1, (i < 0 ? 0 : i) + dir)); return d.choices[j]; }
    if (typeof v !== 'number' || !isFinite(v)) v = d['default'] != null ? d['default'] : d.min || 1;
    var nv;
    if (d.step) nv = v + dir * d.step * (decade ? 10 : 1);
    else if (decade) nv = v * Math.pow(10, dir);
    else if (d.series || d.unit === 'Ω' || d.unit === 'µF' || d.unit === 'H' || d.scale === 'log') {
      var es = series(d.series), dec = Math.pow(10, Math.floor(Math.log10(Math.abs(v)) + 1e-9)), m = v / dec, k;
      if (dir > 0) { k = es.filter(function (e) { return e > m * (1 + 1e-6); })[0]; nv = k ? k * dec : es[0] * dec * 10; }
      else { k = es.filter(function (e) { return e < m * (1 - 1e-6); }).pop(); nv = k ? k * dec : es[es.length - 1] * dec / 10; }
    } else nv = v + dir * Math.max(Math.abs(v) * 0.05, (d.max - d.min) / 100 || 1);
    nv = Number(nv.toPrecision(3));
    if (d.min != null) nv = Math.max(d.min, nv);
    if (d.max != null) nv = Math.min(d.max, nv);
    return nv;
  }
  /* a typed value in the field's unit: 1.5k, 4k7, 220, 100n (on a µF field), 10m (on henries) */
  function parseValue(s, d) {
    s = String(s || '').trim().replace(',', '.').replace(/[−–]/g, '-').replace(/\s+/g, '');
    if (d.choices) { var i = d.choices.map(function (c, k) { return String((d.choice_labels || [])[k] || c).toLowerCase(); }).indexOf(s.toLowerCase()); return i >= 0 ? d.choices[i] : null; }
    var m = /^(-?\d+)([kKMR])(\d+)/.exec(s);
    if (m) s = m[1] + '.' + m[3] + (m[2] === 'R' ? '' : m[2]);
    m = /^(-?\d*\.?\d+(?:e[-+]?\d+)?)([a-zA-Zµμ]*)/.exec(s);
    if (!m) return null;
    var x = parseFloat(m[1]), p = (m[2] || '').replace(/(ohms?|Ω|F|V|A|H|W)$/i, ''), mul = 1;
    if (d.unit === 'Ω') mul = { k: 1e3, K: 1e3, M: 1e6, meg: 1e6, m: 1e-3, '': 1, R: 1, r: 1 }[p];
    else if (d.unit === 'µF') mul = { n: 1e-3, p: 1e-6, u: 1, 'µ': 1, 'μ': 1, m: 1e3, '': 1 }[p];
    else if (d.unit === 'H') mul = { m: 1e-3, '': 1 }[p];
    else mul = { m: 1e-3, k: 1e3, '': 1 }[p];
    if (mul == null || !isFinite(x)) return null;
    var v = Number((x * mul).toPrecision(4));
    if (d.min != null && v < d.min) v = d.min;
    if (d.max != null && v > d.max) v = d.max;
    return v;
  }
  function undo() {
    if (!S.past.length) { say('Nothing to undo.'); return; }
    S.future.push(S.rec); S.rec = S.past.pop(); S.last = null; ui.hand = null; ui.target = null;
    save(); ui.report = Bd.report(S.rec, cat); relive(); if (ui.sel && !brickAt(ui.sel)) ui.sel = null; renderAll(); say('Undone.');
  }
  function redo() {
    if (!S.future.length) { say('Nothing to redo.'); return; }
    S.past.push(S.rec); S.rec = S.future.pop(); S.last = null; ui.hand = null; ui.target = null;
    save(); ui.report = Bd.report(S.rec, cat); relive(); if (ui.sel && !brickAt(ui.sel)) ui.sel = null; renderAll(); say('Redone.');
  }

  // ------------------------------------------------------------------ announcements
  function say(text) { var el = $('ws-live'); if (!el) return; el.textContent = ''; setTimeout(function () { el.textContent = text; }, 30); }
  var lastAlert = '';
  function alertOnce(text) { var el = $('ws-alert'); if (!el || text === lastAlert) { say(text); return; } lastAlert = text; el.textContent = ''; setTimeout(function () { el.textContent = text; }, 30); }

  // ------------------------------------------------------------------ input: clicks and changes
  function onClick(ev) {
    var t = ev.target, viaKey = ev.detail === 0;
    var tb = t.closest('.ws-tb');
    if (tb) { if (Date.now() < swallowUntil) return; rove(tb); pick(tb.getAttribute('data-bk'), viaKey); return; }
    var tab = t.closest('#ws-shelves [data-shelf]');
    if (tab) { ui.shelf = tab.getAttribute('data-shelf'); if (folded()) setFold(false); renderTray(); $('ws-tab-' + ui.shelf).focus({ preventScroll: true }); return; }
    var sock = t.closest('#ws-world .ws-sock');
    if (sock) {
      var key = sock.getAttribute('data-key'), stud = sock.getAttribute('data-stud');
      if (ui.hand && sock.classList.contains('lit')) { ui.viaKey = viaKey; place(key, stud); return; }
      if (ui.hand) { say('It does not go there. ' + (litList().length ? 'The lit studs take it.' : '')); return; }
      ui.target = { key: key, stud: stud }; ui.sel = null; ui.focus = sock.id;
      renderWorld(); renderCard(); renderTray();
      say((sock.getAttribute('aria-label') || '').split('.')[0] + '. Pick a brick from the tray: the ones that fit are marked.');
      if (viaKey) { var fit = document.querySelector('#ws-row .ws-tb.fits'); if (fit) { rove(fit); fit.focus(); } }
      return;
    }
    var br = t.closest('#ws-world .ws-brick');
    if (br) {
      var k = br.getAttribute('data-key'), n = +br.getAttribute('data-n');
      if (ui.hand && br.classList.contains('lit')) { ui.viaKey = viaKey; place(k, br.getAttribute('data-stud'), null); return; }
      if (ui.sel && ui.sel.key === k && ui.sel.n === n && !ui.hand) { deselect(false); return; }
      ui.hand = null; select(k, n, viaKey); return;
    }
    var ov = t.closest('#ws-top [data-ov]');
    if (ov) { setOverlay(ov.getAttribute('data-ov'), viaKey ? false : null); return; }
    var pk = t.closest('#ws-next [data-pick]');
    if (pk) { pick(pk.getAttribute('data-pick'), viaKey); return; }
    var go1 = t.closest('[data-go]');
    if (go1) { go(go1.getAttribute('data-go')); return; }
    var act = t.closest('[data-act]');
    if (act) {
      var a = act.getAttribute('data-act');
      if (a === 'cancel') cancelHand(viaKey);
      else if (a === 'done') deselect(viaKey);
      else if (a === 'untarget') { ui.target = null; renderWorld(); renderCard(); renderTray(); }
      else if (a === 'remove') removeSel();
      else if (a === 'more') { ui.more = true; var o = $('ws-more') || $('ws-out'); if (o) { o.open = true; o.scrollIntoView({ block: 'start', behavior: K.reduced ? 'auto' : 'smooth' }); } }
      else if (a === 'fold') toggleFold();
      else if (a === 'replay' && ui.live && !ui.live.error) { $('ws-world').scrollIntoView({ block: 'start', behavior: 'auto' }); clearHud(); renderHud(); powerUp(true); say('Switching on again.'); }
      else if (a === 'retry') retry();
      else if (a === 'free') freeBuild();
      else if (a === 'keep') keepIt();
      else if (a === 'share') share();
      else if (a === 'copy') copyLink();
      else if (a === 'stars') { var sb = document.querySelector('#ws-out .ws-score'); if (sb) sb.scrollIntoView({ block: 'start', behavior: K.reduced ? 'auto' : 'smooth' }); }
      else if (a === 'listen') listen(false);
      else if (a === 'listen-raised') listen(true);
      return;
    }
    var st = t.closest('[data-step]');
    if (st) {
      var dir = st.getAttribute('data-step'), fid = st.getAttribute('data-f');
      stepSel(+dir, ev.shiftKey, fid);
      // the card was drawn again: keep the focus on the same button, so it can be pressed again
      var again = main.querySelector('#ws-card [data-step="' + dir + '"][data-f="' + fid + '"]'); if (again) again.focus({ preventScroll: true });
      return;
    }
    if (t.closest('#ws-snd')) return toggleSound();
    if (t.id === 'ws-undo') return undo();
    if (t.id === 'ws-redo') return redo();
    if (t.id === 'ws-on') return toggleOn();
    if (t.id === 'ws-hint') return hint();
  }
  function onChange(ev) {
    var t = ev.target, id = t.getAttribute && t.getAttribute('data-f'); if (!id || !ui.sel) return;
    var x = brickAt(ui.sel); if (!x) return;
    if (id === 'rating') { changeSel({ rating: t.value === '' ? null : Number(t.value) }, null, 'Rating ' + (t.value === '' ? 'not given' : t.value + ' ' + cat.types[x.b.type].rating.unit) + '.'); return; }
    if (id === 'part') {
      if (x.b.type === 'rectifier') { changeSel({ v: { part: t.value }, part: t.value === 'si' ? null : t.value }); return; }
      var pb = t.value ? cat.byKey['part:' + t.value] : null;
      changeSel(pb ? { v: JSON.parse(JSON.stringify(pb.v)), part: pb.part } : { part: null }, null, pb ? pb.label + ' placed in its stead.' : 'Now a generic part.');
      return;
    }
    var d = defOf(x, id); if (!d) return;
    var v = t.tagName === 'SELECT' ? d.choices[+t.value] : parseValue(t.value, d);
    if (v == null) { say('Type a number, like ' + (d.unit === 'Ω' ? '1.5k' : d.unit === 'µF' ? '100 or 100n' : '10') + '.'); t.value = V.fieldWords(d, x.b.v[id]); return; }
    var ch = { v: {} }; ch.v[id] = v;
    ui.focus = t.id;
    changeSel(ch, null);
  }

  // ------------------------------------------------------------------ input: keys
  function litList() {
    var els = Array.prototype.slice.call(document.querySelectorAll('#ws-world .ws-sock.lit, #ws-world .ws-brick.lit'));
    var pos = function (el) { var p = el.closest('.ws-plot'); return p ? [+p.getAttribute('data-row'), +p.getAttribute('data-col')] : [0, 0]; };
    return els.map(function (el, i) { return { el: el, p: pos(el), i: i }; }).sort(function (a, b) { return a.p[0] - b.p[0] || a.p[1] - b.p[1] || a.i - b.i; }).map(function (x) { return x.el; });
  }
  function moveLit(dir) {
    var l = litList(); if (!l.length) return;
    var i = l.indexOf(document.activeElement), j = i < 0 ? 0 : (i + dir + l.length) % l.length;
    l[j].focus(); l[j].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    say((l[j].getAttribute('aria-label') || '').split('. Place')[0] + ', ' + (j + 1) + ' of ' + l.length + '.');
  }
  function rove(el) {
    var row = el.closest('#ws-row'); if (!row) return;
    Array.prototype.forEach.call(row.querySelectorAll('.ws-tb'), function (b) { b.tabIndex = b === el ? 0 : -1; });
  }
  function onKey(ev) {
    if (!main || !document.getElementById('ws-world')) return;
    var t = ev.target, typing = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName), mod = ev.ctrlKey || ev.metaKey, k = ev.key;
    if (mod && (k === 'z' || k === 'Z' || k === 'y')) { if (typing && t.tagName !== 'SELECT') return; ev.preventDefault(); if (k === 'y' || ev.shiftKey) redo(); else undo(); return; }
    if (typing) { if (k === 'Escape') { t.blur(); deselect(true); } else if (k === 'Enter' && t.tagName === 'INPUT') { ev.preventDefault(); onChange({ target: t }); } return; }
    if (mod || ev.altKey) return;
    if (k === 'Escape') {
      if (ui.hand) { ev.preventDefault(); cancelHand(true); }
      else if (ui.sel || ui.target) { ev.preventDefault(); deselect(true); }
      return;
    }
    var row = t.closest && t.closest('#ws-row');
    if (!row) typed.s = '';
    if (row) {
      var bs = Array.prototype.slice.call(row.querySelectorAll('.ws-tb')), i = bs.indexOf(t), j = -1;
      if (k === 'ArrowRight' || k === 'ArrowDown') j = Math.min(bs.length - 1, i + 1);
      else if (k === 'ArrowLeft' || k === 'ArrowUp') j = Math.max(0, i - 1);
      else if (k === 'Home') j = 0; else if (k === 'End') j = bs.length - 1;
      else if (k.length === 1 && /\S/.test(k)) {
        // type-ahead: the letters typed within 0.7 s spell the start of a brick's name; no match starts again from this letter
        var now = Date.now(), ch = k.toLowerCase(), cont = now - typed.t < 700 && typed.s;
        var labels = bs.map(function (b) { return (b.querySelector('.ws-tn') || b).textContent.toLowerCase(); });
        var find = function (q) { for (var n = 0; n < labels.length; n++) if (labels[n].indexOf(q) === 0) return n; return -1; };
        typed.t = now; typed.s = cont ? typed.s + ch : ch; j = find(typed.s);
        if (j < 0 && cont) { typed.s = ch; j = find(ch); }
      }
      if (!(k.length === 1 && /\S/.test(k))) typed.s = '';
      if (j >= 0) { ev.preventDefault(); rove(bs[j]); bs[j].focus(); bs[j].scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
      return;
    }
    if (t.closest && t.closest('#ws-shelves') && (k === 'ArrowRight' || k === 'ArrowLeft' || k === 'Home' || k === 'End')) {
      ev.preventDefault();
      var ids = cat.shelves.map(function (s) { return s.id; }), at = ids.indexOf(ui.shelf);
      at = k === 'Home' ? 0 : k === 'End' ? ids.length - 1 : (at + (k === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
      ui.shelf = ids[at]; renderTray(); $('ws-tab-' + ui.shelf).focus(); return;
    }
    if (ui.hand && /^Arrow/.test(k) && t.closest && t.closest('#ws-world')) { ev.preventDefault(); moveLit(k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1); return; }
    if (ui.sel && (k === 'Delete' || k === 'Backspace')) { ev.preventDefault(); removeSel(); return; }
    if (ui.sel && (k === '+' || k === '=' || k === 'PageUp')) { ev.preventDefault(); stepSel(1, k === 'PageUp' && ev.shiftKey); return; }
    if (ui.sel && (k === '-' || k === '_' || k === 'PageDown')) { ev.preventDefault(); stepSel(-1, k === 'PageDown' && ev.shiftKey); return; }
    if ((k === 'p' || k === 'P') && !(t.closest && t.closest('#ws-row'))) { ev.preventDefault(); toggleOn(); return; }
    if ((k === 't' || k === 'T') && !(t.closest && t.closest('#ws-row')) && root.innerWidth > 620) { ev.preventDefault(); toggleFold(); return; }
    if ((k === 'l' || k === 'L') && ui.live && !ui.live.error && !(t.closest && t.closest('#ws-row'))) { ev.preventDefault(); listen(ev.shiftKey); return; }
    if ((k === 'o' || k === 'O') && ui.live && !ui.live.error) {
      ev.preventDefault();
      var ids = OVERLAYS.map(function (o) { return o[0]; });
      setOverlay(ids[(ids.indexOf(ui.overlay || '') + (ev.shiftKey ? ids.length - 1 : 1)) % ids.length]);
    }
  }

  // ------------------------------------------------------------------ input: drag (a mouse after 6 px; a finger after a long press)
  function onDown(ev) {
    var tb = ev.target.closest && ev.target.closest('.ws-tb');
    if (!tb || ev.button > 0 || tb.getAttribute('aria-disabled') === 'true') return;
    drag = { bk: tb.getAttribute('data-bk'), x: ev.clientX, y: ev.clientY, id: ev.pointerId, touch: ev.pointerType === 'touch', on: false, el: tb, timer: 0, ghost: null, over: null };
    if (drag.touch) drag.timer = setTimeout(function () { if (drag && !drag.on) begin(drag.x, drag.y); }, 350);
  }
  function begin(x, y) {
    drag.on = true;
    var b = cat.byKey[drag.bk]; if (!b) { endDrag(); return; }
    if (!ui.hand || ui.hand.key !== drag.bk) { ui.hand = JSON.parse(JSON.stringify(b)); ui.sel = null; ui.target = null; renderWorld(); renderCard(); renderTray(); }
    var g = document.createElement('div'), fc = V.trayFace(b, cat);
    g.className = 'ws-ghost'; g.setAttribute('aria-hidden', 'true');
    g.innerHTML = '<span class="ws-tg">' + V.glyph(b, cat) + '</span><span class="ws-tn">' + esc(fc.name) + '</span>';
    document.body.appendChild(g); drag.ghost = g; moveGhost(x, y);
    document.body.classList.add('ws-dragging');
  }
  function moveGhost(x, y) { if (drag && drag.ghost) drag.ghost.style.transform = 'translate(' + Math.round(x + 12) + 'px,' + Math.round(y + 12) + 'px)'; }
  function targetAt(x, y) {
    var el = document.elementFromPoint(x, y), t = el && el.closest && el.closest('#ws-world .ws-sock.lit, #ws-world .ws-brick.lit');
    return t || null;
  }
  function onMove(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    var d = Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y);
    if (!drag.on) {
      if (drag.touch) { if (d > 10) { clearTimeout(drag.timer); drag = null; } return; }
      if (d < 6) return;
      begin(ev.clientX, ev.clientY);
    }
    ev.preventDefault();
    moveGhost(ev.clientX, ev.clientY);
    edgeScroll(ev.clientX, ev.clientY);
    var t = targetAt(ev.clientX, ev.clientY);
    if (drag.over && drag.over !== t) drag.over.classList.remove('over');
    if (t) t.classList.add('over');
    drag.over = t;
  }
  // dragging near an edge of the screen scrolls the page; near an edge of the world, the world
  function edgeScroll(x, y) {
    var H = root.innerHeight, world = $('ws-world'), r = world && world.getBoundingClientRect();
    if (y < 56) root.scrollBy(0, -14); else if (y > H - 56) root.scrollBy(0, 14);
    if (r && y > r.top && y < r.bottom) { if (x < r.left + 40) world.scrollLeft -= 14; else if (x > r.right - 40) world.scrollLeft += 14; }
  }
  function onUp(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    clearTimeout(drag.timer);
    if (!drag.on) { drag = null; return; }
    var t = targetAt(ev.clientX, ev.clientY);
    swallowUntil = Date.now() + 400;
    endDrag();
    if (t) place(t.getAttribute('data-key'), t.getAttribute('data-stud'), null);
    else say('Still holding it: tap a lit stud, or Put it back.');
  }
  function onCancel(ev) { if (drag && ev.pointerId === drag.id) { clearTimeout(drag.timer); endDrag(); } }
  function endDrag() {
    if (!drag) return;
    if (drag.ghost) drag.ghost.remove();
    if (drag.over) drag.over.classList.remove('over');
    document.body.classList.remove('ws-dragging');
    drag = null;
  }

  // for tests and the console: the record on the board, and a run of it
  // the site's home leads with the game: what to play next, the missions, the free starts
  function front() {
    catalogue();
    var sh = shelf(), sv = savedNow(), nx = nextMission(sh), at = nx ? missionAt(nx.id) : null;
    return { cont: contCard(sv), missions: missionList(sh), starts: startList(), saved: !!sv, next: nx ? { id: nx.id, name: nx.name, n: at ? at.n : 1 } : null };
  }
  App.workshop = { front: front, heard: function () { return heard; }, state: function () { return S; }, live: function () { return ui ? ui.live : null; }, run: function () { return S ? run(S.rec) : null; }, catalogue: catalogue, parseValue: parseValue, stepValue: stepValue };
})(typeof self !== 'undefined' ? self : this);
