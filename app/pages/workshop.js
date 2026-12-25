/* SET amp designs: the Workshop (GAME.md sections 17 to 22). Build an amplifier brick by brick on a baseplate and
   switch it on: the bench solves its operating points from the parts (E13), checks every part against its rating (E14)
   and works out what it plays. Tap a brick in the tray, then a lit stud; or tap an empty stud, then a brick; or drag
   (the mouse after 6 px, a finger after a long press); or do it all from the keyboard. Every edit is a new record, so
   undo is a list of records, and the build is kept in this browser.
   Routes: #/workshop (the freestyle builder: the player's own build, else an empty bench), #/workshop?valve=<id>&kind=…, ?new=
   speaker|headphone|line, ?design=<id>, ?stage=<designer>:<stage> (a stage from a designer's post, from #/designers), ?shelf=<id>,
   ?b=<a shared build>, #/workshop/build (what is on the bench now); #/workshop/missions (the missions, the sets, the shelf), #/workshop/resume (the one begun),
   ?mission=<id>, ?set=<id> (their cards), ?play=<mode>.
   Switched on (GAME.md sections 11 to 13), the world comes up in turn: filaments, B+ to its switch-on peak, plate
   current, then the signal through the stages; meters and a scope stand in the dock; overlays show one quantity on every
   plot; events pin to the parts that caused them. Sound (GAME.md section 20) is off until turned on; Listen plays when asked.
   Needs work.js, bench.js, game/catalogue.js, game/board.js, game/events.js, game/sound.js and views/board.js. Code licence: MIT. */
(function (root) {
  'use strict';
  var App = root.App, K = root.Kit, W = root.Work, Bd = root.Board, C = root.Catalogue, V = root.BoardView, BB = root.Breadboard, Art = root.PartArt, Ev = root.GameEvents, G = root.GameGoals, Sh = root.GameShelf, Snd = root.GameSound, Wb = root.Workbench, GP = root.GamePlan, Pv = root.PlanView, An = root.Analyser, esc = K.esc, f = App.f;
  var SAVE = 'set-amp.workshop.v1', PLAY = 'set-amp.workshop.play.v1';   // the freestyle build, and the mission or set last played
  var E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
  var E24 = [1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
  var KINDS = { speaker: 'Speaker amp', headphone: 'Headphone amp', line: 'Line stage' };
  var env = { tubes: App.tubes, modules: App.modules, parts: App.parts };
  var b3 = null;   // the 3D bench over the board (GAME.md section 27), when it is the one in use
  var plan = null;   // working backwards (GAME.md section 28), in a freestyle build
  var an = null, ANSHUT = 'set-amp.analyser.shut';   // the analyser beside a live amplifier, and whether the player last put it away
  var cat = null, main = null, S = null, ui = null, drag = null, swallowUntil = 0, typed = { s: '', t: 0 };

  // the catalogue reads the designs as written (named parts take their values from them)
  function catalogue() {
    if (!cat) cat = C.build(Object.assign({}, App.D, { designs: Object.keys(App.raw).map(function (k) { return App.raw[k]; }) }));
    return cat;
  }
  function freshUI() { return { drawer: false, result: false, hand: null, sel: null, target: null, fresh: null, flash: null, focus: null, shelf: 'valves', live: null, stress: null, report: null, viaKey: false,
                                events: null, rails: null, traces: null, overlay: '', ov: null, mode: null, score: null, won: null, hintAt: null, link: null, seen: {}, more: false }; }
  function kindOf(rec) { return rec.type === 'preamp' ? 'line' : rec.type === 'headphone' ? 'headphone' : 'speaker'; }
  function levelFor(type) { return type === 'power' ? { value: 1, unit: 'W' } : type === 'headphone' ? { value: 0.2, unit: 'V' } : { value: 1, unit: 'V' }; }
  function $(id) { return document.getElementById(id); }

  // ------------------------------------------------------------------ saving (this browser only)
  function played(mode) { return !!mode && (mode.kind === 'mission' || mode.kind === 'set'); }
  function save() { try { root.localStorage.setItem(played(S.mode) ? PLAY : SAVE, JSON.stringify({ format: 1, rec: S.rec, mode: S.mode, at: Date.now() })); } catch (e) { /* storage may be off under file:// */ } }
  function load(slot) {
    try { var o = JSON.parse(root.localStorage.getItem(slot || SAVE) || 'null'); return o && o.format === 1 && o.rec && o.rec.format === 2 && (o.rec.stages || []).length ? o : null; } catch (e) { return null; }
  }
  // the one of the two that was on the bench last; and a mission that an older version left in the freestyle build's place, moved to its own
  function latest() { var a = load(), b = load(PLAY); return a && b ? ((b.at || 0) > (a.at || 0) ? b : a) : a || b; }
  function sorted() { var o = load(); if (o && played(o.mode)) try { if (!load(PLAY)) root.localStorage.setItem(PLAY, JSON.stringify(o)); root.localStorage.removeItem(SAVE); } catch (e) { /* no storage */ } }
  // mode: { kind: mission | set | design | free, id, hinted }: what the board was started as, saved with it
  function start(rec, mode) {
    S = { rec: rec, past: [], future: [], last: null, mode: mode || null };
    ui = freshUI(); ui.mode = modeInfo(S.mode); ui.shelf = ui.mode && ui.mode.bag ? 'bag' : GP && Pv && (!S.mode || S.mode.kind === 'free') ? 'plan' : 'valves';
    ui.report = Bd.report(rec, cat); save();
  }
  /* The freestyle bench holds one build. When another takes it, the player's own that stood there goes to the shelf by itself: not
     a board barely begun, a library design nobody changed, or one that is on the shelf already. */
  var aside = null;
  function setAside() {
    var o = S && !played(S.mode) ? { rec: S.rec, mode: S.mode } : load(); aside = null; if (!o || played(o.mode)) return;
    var n = Bd.project(o.rec, cat).reduce(function (a, p) { return a + (p.kind === 'source' || p.kind === 'load' ? 0 : p.bricks.length); }, 0), md = o.mode && o.mode.kind !== 'free' ? { kind: o.mode.kind, id: o.mode.id } : { kind: 'free', id: kindOf(o.rec) }; if (n < 6) return;
    var pk = G.pack(o.rec, md, false, cat, App.raw, missions()), js = JSON.stringify(pk), name = o.rec.name || 'My amplifier'; if (md.kind === 'design' && pk.c && JSON.stringify(G.pack(Bd.open(App.raw[md.id], cat), md, false, cat, App.raw, missions())) === js) return;
    if (shelf().amps.some(function (a) { return JSON.stringify(a.build) === js; })) return;
    Sh.keep(shelf(), { name: name, type: o.rec.type, mode: G.modeId(md), build: pk, stars: null }); if (keepShelf()) aside = name;
  }
  // the shelf (GAME.md section 22): stars, valves lit and kept amps, in this browser; a page from file:// may lose it
  var SH = null, store = { getItem: function (k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } }, setItem: function (k, v) { root.localStorage.setItem(k, v); } };
  function shelf() { if (!SH) SH = Sh.load(store); return SH; }
  function keepShelf() { return Sh.save(store, shelf()); }
  function missions() { var g = App.D.game && App.D.game.missions; return (g && g.missions) || []; }
  function missionAt(id) { var ms = missions(); for (var i = 0; i < ms.length; i++) if (ms[i].id === id) return { m: ms[i], n: i + 1, of: ms.length, next: ms[i + 1] || null }; return null; }
  function setDesigns() { return Object.keys(App.raw).map(function (k) { return App.raw[k]; }).filter(function (d) { return d.format === 2 && App.designs[d.id]; }).sort(function (a, b) { return a.name.localeCompare(b.name); }); }
  // each library design's own figures, which the build worked out (data.game.pars); one it does not hold is worked out here
  var PAR = {};
  function parFor(id) { var P = App.D.game && App.D.game.pars; if (!(id in PAR)) PAR[id] = P && P[id] ? P[id] : App.raw[id] ? G.parOf(App.raw[id], env, cat) : null; return PAR[id]; }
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
    main = m; catalogue(); sorted();
    if (params.b != null) {   // a shared build: its changes against the board its mode starts from
      var u = null; try { u = G.unpack(W.decode(params.b), cat, App.raw, missions()); } catch (e) { u = null; }
      if (!u) return landing('That link does not hold a build this page can read.');
      setAside(); start(u.rec, u.mode && u.mode.kind !== 'free' ? { kind: u.mode.kind, id: u.mode.id, hinted: u.hinted } : u.mode); return toBuild();
    }
    if (params.stage) { var sg = stageAt(params.stage); if (sg) { setAside(); start(sg, { kind: 'free', id: 'line' }); return toBuild(); } }
    if (params.mission != null) { var at = missionAt(params.mission); if (at) return readyMission(at); }
    if (params.set != null && App.raw[params.set]) return readySet(App.raw[params.set]);
    if (params.play) {
      var md = G.modeOf(params.play), ms = md && md.kind === 'mission' ? missionAt(md.id) : null, sd = md && md.kind === 'set' ? App.raw[md.id] : null;
      if (ms) { start(G.startOf(ms.m, cat).rec, { kind: 'mission', id: ms.m.id }); return toBuild(); }
      if (sd) { start(G.setStart(sd, cat), { kind: 'set', id: sd.id }); return toBuild(); }
    }
    if (params.shelf) {
      var amp = shelf().amps.filter(function (a) { return a.id === params.shelf; })[0], ua = amp && G.unpack(amp.build, cat, App.raw, missions());
      if (ua) { setAside(); start(ua.rec, ua.mode && ua.mode.kind !== 'free' ? { kind: ua.mode.kind, id: ua.mode.id, hinted: ua.hinted } : ua.mode); return toBuild(); }
    }
    // an output valve picked on the front page: the plan begins with it
    if (params.valve != null && App.tubes[params.valve]) {
      var kv = KINDS[params.kind] ? params.kind : 'speaker', r0 = Bd.blank(kv, cat), k0 = GP && GP.options(r0, 'valve', env, cat, App.raw).options.filter(function (k) { return k.id === params.valve; })[0], s0 = k0 && GP.settle(r0, k0, cat, env, App.raw);
      setAside(); start(s0 && !s0.error ? s0.rec : r0, { kind: 'free', id: kv }); return toBuild();
    }
    if (params['new'] != null || params.design) {
      var d = params.design && App.raw[params.design], kn = KINDS[params['new']] ? params['new'] : 'speaker';
      setAside(); start(d ? Bd.open(d, cat) : Bd.blank(kn, cat), d ? { kind: 'design', id: d.id } : { kind: 'free', id: kn });
      fresh = !!d; return toBuild();
    }
    if (seg[1] === 'build') {
      if (!S) { var sv = latest(); start(sv ? sv.rec : Bd.blank('speaker', cat), sv ? sv.mode : { kind: 'free', id: 'speaker' }); }
      return build();
    }
    if (seg[1] === 'resume') { var on = savedNow(); if (on) { start(on.rec, on.mode); return toBuild(); } return landing(); }
    if (seg[1] === 'missions') return landing();
    /* The Workshop itself is the freestyle builder: the build in hand, else an empty bench and the question which valve shall
       play. A mission or a set begun keeps a place of its own, on the page of missions. */
    if (!S || played(S.mode)) { var fr = load(); start(fr ? fr.rec : Bd.blank('speaker', cat), fr ? fr.mode : { kind: 'free', id: 'speaker' }); }
    build();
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
  // the pieces the page of missions shares with the site's home: the build to continue, the missions, the free starts
  var STARTS = [['speaker', 'Speaker amp', 'A power valve and an output transformer into a 4 to 16 Ω speaker.', { type: 'load', load: 'speaker-8' }],
                ['headphone', 'Headphone amp', 'The same, wound for 32 to 300 Ω headphones.', { type: 'load', load: 'phones-32' }],
                ['line', 'Line stage', 'A small valve with a plate resistor into the next amplifier.', { type: 'load', load: 'line-47k' }]];
  function savedNow() { return S && played(S.mode) ? { rec: S.rec, mode: S.mode } : load(PLAY); }
  function nextMission(sh) { return missions().filter(function (m) { return Sh.best(sh, 'mission', m.id) < 1; })[0] || null; }
  function contCard(sv) {
    if (!sv) return '';
    var todo = Bd.report(sv.rec, cat).filter(function (x) { return x.level === 'block'; }).length, svMode = sv.mode ? modeWords(G.modeId(sv.mode)) : 'free build';
    var pic = ''; try { pic = BB.picture(sv.rec, cat, 560); } catch (e) { /* an old save the board cannot draw: its words are enough */ }
    return '<a class="ws-cont" href="#/workshop/resume">' + (pic ? '<span class="ws-cpic">' + pic + '</span>' : '') +
      '<span class="ws-ctx"><b>Continue: ' + esc(sv.rec.name || 'your build') + '</b><span>' + esc(cap(svMode)) + ', ' + (todo ? todo + ' to do before it switches on' : 'ready to switch on') + '</span></span></a>';
  }
  function missionList(sh) {
    App.paint();
    var nextUp = nextMission(sh);
    return '<ol class="ws-missions">' + missions().map(function (m, k) {
      var best = Sh.best(sh, 'mission', m.id), nx = nextUp && nextUp.id === m.id;
      var icon = m.icon || { type: 'valve', tube: '45' };
      return '<li' + (best ? ' class="won"' : '') + '><a class="ws-ms' + (nx ? ' next' : '') + '" href="#/workshop?mission=' + esc(m.id) + '"><span class="ws-mart" aria-hidden="true">' + Art.sprite(icon, cat, { supply: true }).html + '</span><span class="ws-mtx"><span class="ws-mnm"><span class="ws-mnum">' + (k + 1) + '</span> <b>' + esc(m.name) + '</b></span><span>' + esc(m.teaches) + '</span></span>' +
             starRow(best, best + ' of 3 stars' + (nx ? ', next to play' : '')) + '</a></li>';
    }).join('') + '</ol>';
  }
  function startList() {
    return '<div class="ws-starts" role="list">' + STARTS.map(function (s) {
      return '<a class="ws-start" role="listitem" href="#/workshop?new=' + s[0] + '"><span class="ws-tg">' + Art.sprite(s[3], cat, {}).html + '</span><b>' + esc(s[1]) + '</b><span>' + esc(s[2]) + '</span></a>';
    }).join('') + '</div>';
  }
  // the output valves the library's designs end in most, each with what the plan's first way gets out of it: one to begin with
  function valveRow(n) {
    if (!GP) return ''; var o = GP.options(Bd.blank('speaker', cat), 'valve', env, cat, App.raw).options;
    return '<div class="ws-lineup" role="list">' + o.slice(0, n).map(function (k) { var w = GP.words(k, Bd.blank('speaker', cat), cat); return '<a role="listitem" href="#/workshop?valve=' + esc(k.id) + '"><span class="ws-tg">' + Art.sprite(cat.byKey[k.art.key], cat, {}).html + '</span><b>' + esc(k.title) + '</b><span>' + esc(w.figs[0] || '') + '</span></a>'; }).join('') + '</div>';
  }
  function startHere(sh) {
    var nx = nextMission(sh); if (!nx) return '';
    var at = missionAt(nx.id), n = at ? at.n : 1;
    return '<div class="btns"><a class="btn primary" href="#/workshop?mission=' + esc(nx.id) + '">' + (n === 1 ? 'Start here: mission 1, ' : 'Play mission ' + n + ': ') + esc(low(nx.name)) + '</a></div>';
  }
  // the library's designs as sets; and the shelf, which goes before them once something stands on it
  function setsOf(sh) {
    return '<section class="ws-sec" aria-labelledby="ws-h-s"><h2 id="ws-h-s">Sets: the library\'s designs</h2><p class="lede">Rebuild a design from its own bricks and match its figures, or open it built and change it.</p>' +
        '<div class="ws-sets">' + setDesigns().map(function (d) {
          var n = App.designs[d.id], best = Sh.best(sh, 'set', d.id);
          return '<div class="ws-set"><a class="ws-pa" href="#/workshop?set=' + esc(d.id) + '" tabindex="-1" aria-hidden="true">' + App.amp(d) + '</a><div class="ws-setl"><a class="ws-sn" href="#/workshop?set=' + esc(d.id) + '"><b>' + esc(d.name) + '</b><span><span class="chain">' + esc(App.chainWords(n)) + '</span> ' + esc(kindWords(n.type)) + '</span></a>' +
                 '<div class="ws-setf">' + starRow(best) + '<a class="btn small" href="#/workshop?design=' + esc(d.id) + '" aria-label="Open ' + esc(d.name) + ' built">Open it built</a></div></div></div>';
        }).join('') + '</div></section>';
  }
  function shelfOf(sh, lit, valves) {
    return '<section class="ws-sec" aria-labelledby="ws-h-sh"><h2 id="ws-h-sh">Your shelf</h2>' +
        '<p class="lede">' + lit + ' of ' + valves + ' valves lit. ' + (sh.amps.length ? sh.amps.length + ' amp' + (sh.amps.length === 1 ? '' : 's') + ' kept.' : 'Keep an amp from its report and it waits here. One of your own comes here by itself when another takes the bench.') + '</p>' +
        (sh.amps.length ? '<ul class="ws-amps">' + sh.amps.map(function (a) {
          return '<li><a class="ws-an" href="#/workshop?shelf=' + esc(a.id) + '"><b>' + esc(a.name) + '</b><span>' + esc(cap(modeWords(a.mode))) + (a.at ? ', ' + esc(new Date(a.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })) : '') + '</span></a>' +
                 (a.stars != null ? starRow(a.stars) : '<span></span>') + '<button type="button" class="btn small" data-drop="' + esc(a.id) + '" aria-label="Take ' + esc(a.name) + ' off the shelf">Take off</button></li>';
        }).join('') + '</ul>' : '') +
        '<div class="btns"><button type="button" class="btn" data-act="export">Save the shelf to a file</button>' +
          '<label class="btn ws-file">Open a shelf or build file<input type="file" id="ws-open-file" accept=".json,application/json"></label></div>' +
        '<p class="note">The shelf lives in this browser. A page opened from a file may lose it: save it to a file to keep it, and open the file here to bring it back.</p></section>';
  }
  function landing(msg) {
    App.title = 'Missions and sets';
    var sv = savedNow(), sh = shelf();
    var lit = Object.keys(sh.lit).length, valves = cat.bricks.filter(function (b) { return b.type === 'valve'; }).length;
    main.innerHTML = App.paint() +
      '<div class="ws-hero"><h1>Missions and sets</h1><p class="lede">Short builds that each teach one thing, and the library\'s designs to rebuild from their own parts. ' +
        'For an amplifier of your own, <a href="#/workshop">the bench</a> is always open.</p>' + startHere(sh) + (msg ? '<p class="calm" role="alert">' + esc(msg) + '</p>' : '') + '</div>' +
      contCard(sv) +
      '<section class="ws-sec" aria-labelledby="ws-h-m"><h2 id="ws-h-m">Missions</h2><p class="lede">Eight short builds, one idea each. Every mission has three stars: the goal, a quality line and a stretch.</p>' +
        missionList(sh) + '</section>' +
      (sh.amps.length ? shelfOf(sh, lit, valves) + setsOf(sh) : setsOf(sh) + shelfOf(sh, lit, valves));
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
      var fc = V.trayFace(b, cat); return '<li><span class="ws-tg">' + Art.sprite(b, cat, { supply: true }).html + '</span><span><b>' + esc(fc.name) + '</b>' + (fc.line ? '<span>' + esc(fc.line) + '</span>' : '') + '</span></li>';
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
        (best ? '<span class="ws-best">Your best: ' + starRow(best) + '</span>' : '') + '<a class="btn" href="#/workshop/missions">All missions</a></div>' +
      '<h2>In the bag</h2>' + bagStrip(G.bagOf(m, cat)) + '</div>';
  }
  // a set's picture, as on the box: the design built, drawn small (BoardView.picture); drawn once per design and width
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
      '<figure class="ws-box">' + App.amp(d, '', true) + '<figcaption>' + esc(boxWords(d)) + '</figcaption></figure>' +
      (par ? '<div class="stats">' + App.stat(G.fmt(main1, par[main1]).split(' ')[0], G.fmt(main1, par[main1]).split(' ').slice(1).join(' '), main1 === 'power' ? 'power' : 'swing', 'before it clips') +
        (par.thd > 0 ? App.stat(App.pct(par.thd), '%', 'distortion', 'at ' + levelWords(levelFor(n.type))) : '') +
        (par.heat > 0 ? App.stat(App.watts(par.heat)[0], App.watts(par.heat)[1], 'heat', '') : '') + App.stat(String(par.parts), '', 'parts', '') + '</div>' : '') +
      (par && par.fails ? '<p class="calm">' + (par.why ? esc(par.why) + ' ' : 'On the bench\'s own operating point this design runs a part past its limit. ') + (n.par_note ? esc(n.par_note) + ' ' : '') +
        'So par fails too: rebuild it, then find what keeps it inside its limits.</p>' : '') +
      (def ? starList(def, levelFor(n.type)) : '') +
      '<div class="btns"><a class="btn primary" href="#/workshop?play=set:' + esc(d.id) + '">Rebuild it</a><a class="btn" href="#/workshop?design=' + esc(d.id) + '">Open it built</a>' +
        (best ? '<span class="ws-best">Your best: ' + starRow(best) + '</span>' : '') + '<a class="btn" href="#/workshop/missions">All sets</a></div>' +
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
    var on1 = '<button type="button" class="btn' + (n < 3 ? ' primary' : '') + '" data-act="close-result">' + (n < 3 ? 'Keep improving it' : 'Stay here') + '</button>', nxt = M.kind !== 'mission' ? '' : M.next && n >= 1 ? '<a class="btn' + (n === 3 ? ' primary' : '') + '" href="#/workshop?mission=' + esc(M.next.id) + '">Next: ' + esc(M.next.name) + '</a>' : n >= 1 ? '<a class="btn' + (n === 3 ? ' primary' : '') + '" href="#/workshop/missions">All missions</a>' : '';
    acts += (n === 3 ? nxt + on1 : on1 + nxt) + '<button type="button" class="btn" data-act="retry">' + (M.kind === 'mission' ? 'Start it over' : 'Start again') + '</button>' + keepButtons() +
      '<button type="button" class="btn" data-act="free">Leave the ' + (M.kind === 'mission' ? 'mission' : 'set') + ', keep this amp</button>';
    return '<div class="ws-score' + (n ? '' : ' none') + '"><h2>' + starRow(n, false) + '<span>' + esc(head) + '</span></h2>' +
      (n > (sc.was || 0) ? '<p class="ws-new">A new best for this ' + (M.kind === 'mission' ? 'mission' : 'set') + '.</p>' : '') +
      '<ol class="ws-stars">' + rows + '</ol><div class="btns">' + acts + '</div>' + linkBox() + '</div>';
  }
  // the same, on the card over the board: only the stars not won say why, since the bar shows them all
  function resultCard(r, pre, e) {
    var full = scoreBlock(); if (!full) return '';
    var d = document.createElement('div'); d.innerHTML = full;
    Array.prototype.forEach.call(d.querySelectorAll('.ws-stars li.on'), function (li) { li.remove(); });
    var ol = d.querySelector('.ws-stars'); if (ol && !ol.children.length) ol.remove();
    var lk = d.querySelector('#ws-link-url'), lb = d.querySelector('label[for="ws-link-url"]'); if (lk) lk.id = 'ws-link-url-r'; if (lb) lb.setAttribute('for', 'ws-link-url-r');
    var figs = r ? '<p class="ws-figs"><b>' + esc(pre ? f(r.maxOut.vrms, 1) + ' V' : App.watts(r.maxOut.p).join(' ')) + '</b> before it clips, <b>' + esc(App.pct(e.dl.thd)) + ' %</b> distortion</p>' : '';
    var h = d.querySelector('h2'); if (h) h.insertAdjacentHTML('afterend', figs);
    return d.innerHTML;
  }
  function keepButtons() { return '<button type="button" class="btn" data-act="share">Share a link</button><button type="button" class="btn" data-act="keep">Keep it on the shelf</button>'; }
  function linkBox() {
    if (!ui.link) return '';
    if (ui.link.file) return '<p class="calm">The link would run past ' + 2000 + ' characters, so the build went to a file instead: open it from the page of missions and sets, at your shelf.</p>';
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
    setAside(); S.mode = { kind: 'free', id: kindOf(S.rec) }; ui.mode = null; ui.score = null; ui.shelf = GP && Pv && wide() ? 'plan' : 'valves'; ui.hintAt = null; if (ui.result) showResult(false); save(); if (planned() && !plan) plan = Pv.mount(planApi());
    renderAll(); say('Free build: every shelf is open now.');
  }
  function keepIt() {
    var a = Sh.keep(shelf(), { name: S.rec.name || (ui.mode && ui.mode.title) || 'My amplifier', type: S.rec.type, mode: G.modeId(modeOfRec()), build: packNow(), stars: ui.score ? ui.score.n : null });
    say(keepShelf() ? a.name + ' is on your shelf.' : 'This browser would not keep it: save the shelf to a file from the page of missions and sets.');
  }
  function share() {
    var pk = packNow(), url = location.href.split('#')[0] + '#/workshop?b=' + W.encode(pk);
    if (url.length > 2000) {
      download((S.rec.name || 'amp').replace(/[^\w-]+/g, '-').toLowerCase() + '.setamp.json', JSON.stringify({ kind: 'set-amp build', format: G.FORMAT, build: pk }, null, 1));
      ui.link = { file: true }; renderOut(); say('The link would be too long, so the build is saved as a file.'); return;
    }
    ui.link = { url: url }; renderOut(); if (ui.result) showResult(true);
    var inp = linkField(); if (inp) { inp.focus(); inp.select(); }
    say('A link to this build is ready to copy.');
  }
  function linkField() { return (ui.result && $('ws-link-url-r')) || $('ws-link-url'); }
  function copyLink() {
    var inp = linkField(); if (!inp) return;
    var done = function () { ui.link.copied = true; renderOut(); if (ui.result) showResult(true); say('Copied.'); };
    if (root.navigator && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(inp.value).then(done, function () { inp.select(); say('Select the link and copy it.'); });
    else { inp.select(); say('Select the link and copy it.'); }
  }

  function firstTube(rec) { var s = (rec.stages || []).filter(function (x) { return x.tube; }); return s.length ? s[s.length - 1].tube : '45'; }

  // ------------------------------------------------------------------ the build
  function build() {
    App.title = 'Workshop';
    main.innerHTML =
      App.paint() + '<div class="ws-bar" id="ws-top"></div>' +
      '<div class="ws-stage" id="ws-stage"><div class="ws-world" id="ws-world" role="region" aria-label="The breadboard"></div>' +
        '<div class="b3-sw" id="ws-which" role="group" aria-label="Which bench"><button type="button" data-act="bench-3d" aria-pressed="false">3D<span> bench</span></button><button type="button" data-act="bench-flat" aria-pressed="true">Flat<span> board</span></button></div>' +
        '<button type="button" class="ws-ic ws-whole" id="ws-whole" data-act="whole" aria-pressed="false" aria-label="See the whole board"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 3H3v4.5M12.5 3H17v4.5M7.5 17H3v-4.5M12.5 17H17v-4.5"/></svg></button>' +
        '<nav class="ws-path" id="ws-path" aria-label="Working backwards" hidden></nav>' +
        '<div class="ws-coach" id="ws-coach" hidden></div>' +
        '<section class="an-panel" id="ws-an" aria-label="Analyser" hidden></section>' +
        '<div class="ws-card" id="ws-card" hidden></div>' +
        '<div class="ws-result" id="ws-result" role="dialog" aria-label="Result" hidden></div></div>' +
      '<div class="ws-dock" id="ws-dock"><div class="ws-tray" id="ws-tray"></div>' +
        '<div class="ws-rack" id="ws-rack"><div class="ws-hud" id="ws-hud" role="group" aria-label="Instruments"></div><div class="ws-lens" id="ws-lens" hidden></div></div></div>' +
      '<aside class="ws-drawer" id="ws-drawer" aria-label="Engineer\'s report" hidden><div class="ws-drh"><button type="button" class="btn small ws-snd2" data-act="sound">Sound on or off</button><button type="button" class="btn small" data-act="close-report">Close</button></div>' +
        '<div class="ws-out" id="ws-out" hidden></div><div class="ws-rep" id="ws-rep"></div></aside>' +
      '<p class="sr" id="ws-live" aria-live="polite"></p><p class="sr" id="ws-alert" role="alert"></p>';
    main.addEventListener('click', onClick);
    main.addEventListener('change', onChange);
    main.addEventListener('input', function (ev) { if (ev.target.classList && ev.target.classList.contains('ws-rule')) onRule(ev.target); else if (an && ev.target.id === 'an-level') an.input(ev.target); });
    main.addEventListener('change', function (ev) { if (ev.target.classList && ev.target.classList.contains('ws-rule')) endRule(); });
    main.addEventListener('pointerdown', onDown);
    main.addEventListener('pointerover', onHover); main.addEventListener('focusin', onHover);
    main.addEventListener('toggle', function (ev) { if (ev.target && ev.target.id === 'ws-more') ui.more = ev.target.open; }, true);
    document.body.classList.add('ws-play');
    main.addEventListener('contextmenu', function (ev) { if (ev.target.closest && ev.target.closest('.ws-tb')) ev.preventDefault(); });
    root.addEventListener('pointermove', onMove, { passive: false });
    root.addEventListener('pointerup', onUp); root.addEventListener('pointerup', letGo);
    root.addEventListener('pointercancel', onCancel); root.addEventListener('pointercancel', letGo);
    document.addEventListener('keydown', onKey);
    $('ws-tray').addEventListener('scroll', function (ev) { if (ev.target && ev.target.id === 'ws-row') rowEnd(); }, true);
    App.cleanup.push(function () {
      root.removeEventListener('pointermove', onMove); root.removeEventListener('pointerup', onUp); root.removeEventListener('pointercancel', onCancel); root.removeEventListener('pointerup', letGo); root.removeEventListener('pointercancel', letGo); letGo(); clearTimeout(zoneT);
      document.removeEventListener('keydown', onKey); endDrag(); stopSeq(); clearTimeout(intro); intro = 0; stopListen(); document.body.classList.remove('ws-play');
      if (ro) { ro.disconnect(); ro = null; }
      if (b3) { b3.close(); b3 = null; }
      if (plan) { plan.close(); plan = null; }
      if (an) { an.shut(); an = null; } main.classList.remove('analysing');
      if (narrowQ && narrowQ.removeEventListener) narrowQ.removeEventListener('change', onNarrow);
    });
    if (narrowQ && narrowQ.addEventListener) narrowQ.addEventListener('change', onNarrow);
    ui.report = Bd.report(S.rec, cat);
    if (planned()) plan = Pv.mount(planApi());
    if (aside) { var kept = aside; aside = null; setTimeout(function () { var t = kept + ' is on your shelf.'; say(t); if (b3 && b3.note) b3.note(t); }, 900); }
    if (Wb && Wb.wanted()) bench3(true);
    renderAll();
    // the world opens where the first thing to do is (on a phone the board is wider than the screen)
    var bl = blocksOf()[0]; if (bl) centre(bl.key);
    if (!b3 && narrowQ && narrowQ.matches && !K.reduced && !/still=/.test(location.search)) { wholeBoard(true, null, true); intro = setTimeout(function () { intro = 0; if (ui.whole1 && !ui.live && $('ws-fit')) wholeBoard(false, bl ? bl.key : null, true); }, 1500); }
    if (root.ResizeObserver) { ro = new root.ResizeObserver(resized); ro.observe($('ws-world')); }
  }
  function lastValve(rec) { var t = null; (rec.stages || []).forEach(function (s) { if (s.tube) t = s.tube; }); return t; }
  /* What the plan asks of the page: the build, and to put a card's parts on the bench. Each card is one step back for Undo. */
  function planApi() {
    return {
      rec: function () { return S.rec; }, cat: cat, env: env, designs: App.raw, wide: wide, open: planning,
      take: function (rec, kit) {
        var first = kit.step === 'valve' && S.rec.channels !== 1 && !(S.rec.stages || []).some(function (x) { return x && x.tube; }), key = document.activeElement && document.activeElement.closest && !!document.activeElement.closest('#ws-row, #ws-path');
        // another output valve, or another kind of amplifier, is another amplifier: a finished one goes to the shelf first
        var kept = null; if (kit.step === 'valve' && lastValve(S.rec) !== kit.id || kindOf(rec) !== kindOf(S.rec)) { setAside(); kept = aside; aside = null; }
        // and what is not whole yet cannot stay on
        if (ui.live && Bd.report(rec, cat).some(function (x) { return x.level === 'block'; })) { ui.live = null; ui.powering = false; maps(); clearHud(); }
        commit(rec); blip('click'); ui.hand = ui.sel = ui.target = null; ui.twin = first && !!b3; ui.planFocus = key && !plan.busy(); if (S.mode && S.mode.kind === 'free') S.mode.id = kindOf(rec);
        renderAll(); say(kit.id === 'turns' ? kit.title + '.' : kit.title + (kit.under ? ', ' + kit.under : '') + ', on the bench.' + (kept ? ' ' + kept + ' is on your shelf.' : '')); if (kept && b3 && b3.note) b3.note(kept + ' is on your shelf.');
      },
      fresh: function () { setAside(); var kept = aside; aside = null; var nw = Bd.blank(kindOf(S.rec), cat, { load: (S.rec.game || {}).load, source: (S.rec.game || {}).source }); commit(nw); ui.live = null; maps(); ui.hand = ui.sel = ui.target = null; ui.shelf = 'plan'; if (S.mode && S.mode.kind !== 'free') S.mode = { kind: 'free', id: kindOf(nw) }; save(); renderAll(); say('An empty bench. Undo brings the last amplifier back.' + (kept ? ' ' + kept + ' is on your shelf too.' : '')); if (kept && b3 && b3.note) b3.note(kept + ' is on your shelf.'); },
      draw: function () { if (!planning()) return; var a = document.activeElement, id = a && a.closest && a.closest('#ws-row') ? a.getAttribute('data-kit') : null; renderTray(); if (id) { var c = document.querySelector('#ws-row [data-kit="' + id + '"]') || document.querySelector('#ws-row .ws-kit'); if (c) { c.focus({ preventScroll: true }); rove(c); } }
        // the valve asked for by name: its card is the first, brought into sight and in hand
        if (ui.askFocus && plan.options()) { ui.askFocus = false; var own = plan.options().own, c3 = own && document.querySelector('#ws-row [data-kit="' + own.id + '"]'); $('ws-row').scrollLeft = $('ws-row').scrollTop = 0; if (c3) { c3.focus({ preventScroll: true }); rove(c3); } }
        renderCoach(); if (b3) b3.sync(); }, played: function () { if (!planning()) return; toBest(); rowEnd(); renderCoach(); if (b3) b3.sync(); }, word: function (t) { alertOnce(t); if (b3 && b3.note) b3.note(t); },
      finished: function () { blip('click'); renderAll(); say('It is all there. Switch it on.'); }
    };
  }
  /* The 3D bench over the board, or away again. The board stays underneath as the page's buttons: the keyboard, a screen
     reader and every rule about what goes where work through them, and the bench asks the same questions of them. */
  function bench3(on) {
    if (on && !b3) b3 = Wb.mount($('ws-stage'), {
      rec: function () { return S.rec; }, cat: catalogue, ui: function () { return ui; }, tube: function (id) { return App.tubeShort(id) || id; }, face: function (b) { return V.face(b, cat); }, ghostOf: BB.ghostOf, say: say,
      select: function (key, n) { select(key, n, false); }, deselect: function () { deselect(false); }, place: function (key, stud) { ui.viaKey = false; place(key, stud, null); },
      target: function (key, stud) { ui.target = { key: key, stud: stud }; ui.sel = null; renderWorld(); renderCard(); renderTray(); }, whatIf: function (key, stud) { if (key && ui.hand) whatIf(key, stud, ui.hand); else if (!ui.target) hideIf(); },
      commit: function (rec, words) { commit(rec, 'bench'); renderAll(); say(words); }, ready: function () { which(); if (b3) b3.figures(ui.ov); placeCard(); if (fresh) { fresh = false; firstFilm(); } renderCoach(); }, land: function (k) { landed(k); }, turned: function (side) { ui.turned = side; }, over: function () { renderCoach(); }, probed: function (p) { ui.probe = p; scopeFace(); }, flat: function (why) { bench3(false); say(why); },
      preview: function () { return planning() && plan && !ui.live ? plan.preview() : null; }, takePlan: function () { if (plan) plan.takeShown(); }
    });
    else if (!on && b3) { b3.close(); b3 = null; fitWorld(); placeCard(); }
    if (b3) b3.live(ui.live); which(); if (plan && $('ws-row')) { renderTray(); renderCoach(); }
  }
  // the first library amplifier a player ever opens goes together in front of them; after that it is a button's work
  var fresh = false, FILM = 'set-amp.film', tock = 0;
  function firstFilm() { try { if (root.localStorage.getItem(FILM)) return; if (b3 && b3.act('film')) root.localStorage.setItem(FILM, '1'); } catch (e) { /* private mode: no first time to remember */ } }
  function landed(k) { var t = Date.now(); if (t - tock < (k === 'small' ? 120 : 60)) return; tock = t; blip('click'); }
  function which() { var g = $('ws-which'); if (!g) return; var on = !!b3; g.hidden = !(Wb && Wb.able()); Array.prototype.forEach.call(g.children, function (x) { x.setAttribute('aria-pressed', String((x.getAttribute('data-act') === 'bench-3d') === on)); }); }
  /* The room for the board changed: on a phone the tray makes way for a part's card, and the board grows with it. The part
     being tuned moves as it grows, so it is brought back into view. */
  function resized() {
    var was = kNow; fitWorld(); placeCard();
    var b = ui && ui.sel && !ui.whole1 && Math.abs(kNow - was) > 0.005 && $('ws-b-' + ui.sel.key + '-' + ui.sel.n); if (b) reveal(b, true);
  }
  var ro = null, lastWorld = null;
  // a phone (or a narrow window): the board scrolls sideways at a size to work at, and a card docks at the bottom
  var narrowQ = root.matchMedia ? root.matchMedia('(max-width: 620px)') : null;
  function onNarrow() { if ($('ws-world')) { renderWorld(); placeCard(); } }

  function renderAll() { if (plan) plan.sync(); renderTop(); renderWorld(); renderHud(); renderLens(); renderCard(); renderTray(); renderOut(); renderReport(); }

  /* What is still to do. On the 3D bench what can be done on the side in sight comes first, as a builder works: the deck is
     filled before the amplifier is turned over. */
  function blocksOf() {
    var bl = (ui.report || []).filter(function (x) { return x.level === 'block'; }); if (bl.length < 2 || !(b3 && b3.on())) return bl;
    var far = bl.filter(function (x) { return x.step && b3.hidden(x.step.key, x.step.stud); }); return far.length ? bl.filter(function (x) { return far.indexOf(x) < 0; }).concat(far) : bl;
  }
  /* The one voice over the board: the part in hand, the place being filled, else what comes next, or what went wrong.
     A build that runs with nothing amiss says nothing: the instruments do. */
  function nextLine() {
    var bl = blocksOf(), L = ui.live, ev = L && !L.error ? L.events || [] : [];
    if (L && L.error) return '<span class="ws-st err">The bench could not run it:</span> ' + esc(L.error);
    if (L) {
      if (ev.length) { var fx = fixFor(ev[0]), bagged = ev[0].tier === 'fail' ? '' : leftInBag(); return '<span class="ws-st ' + (ev[0].tier === 'fail' ? 'err' : 'warn') + '">' + esc(plain(ev[0])) + '</span> ' + esc(bagged || fx.text) + ' <button type="button" class="btn small" data-fix="0">Show me</button>' + (ev[0].tier === 'fail' ? '' : scoreJump()); }
      var sl = starLine(); return sl || scoreJump() ? bestLine() + esc(sl) + scoreJump() : playsLine();
    }
    if (planning() && plan && !ui.nudge) { var pw = plan.line(); if (pw) return pw; }
    if (ui.nudge) return '<span class="ws-st err">' + esc(ui.nudge) + '</span> ' + esc(bl.length ? bl[0].text : '') + (ui.broke ? ' <button type="button" class="btn small primary" data-act="undo-on">Undo that</button>' : '') + (bl.length ? helpFor(bl[0]) : '');
    if (bl.length) { var fv = firstValve(); return '<span class="ws-st">Next.</span> ' + (ui.twin ? 'Two went in, one for each channel. ' : '') + esc(bl[0].text) + (fv ? ' ' + esc(fv.words) + ' ' + fv.btn : '') + helpFor(bl[0]); }
    return '<span class="ws-st ok">Ready.</span> Switch it on to test it.' + (b3 && b3.canFilm() ? ' <button type="button" class="btn small" data-act="b3-film">Watch it go together</button>' : '');
  }
  // a build of the player's own that plays: what it makes, and the way to its distortion and its noise
  function playsLine() {
    if (ui.powering || ui.mode && ui.mode.def || !An || an && !$('ws-an').hidden) return ''; var e = ui.live.e, r = e && e.res; if (!r || !r.maxOut || !e.dl) return '';
    return '<span class="ws-pq"><span class="ws-st ok">It plays:</span> ' + esc((S.rec.type === 'preamp' ? f(r.maxOut.vrms, 1) + ' V' : App.watts(r.maxOut.p).join(' ')) + ' before it clips, ' + App.pct(e.dl.thd) + ' % at ' + levelWords(levelNow(S.rec)) + '.') + '</span> <button type="button" class="btn small" data-act="an-harmonics">Distortion and noise</button>';
  }
  /* The part a hint names, to hand over: the plain one of its kind; in a mission the bag's, where the bag leaves no choice
     (choosing is what a mission is for). */
  function handFor(x) {
    var s = x && x.step, bag = ui.mode && ui.mode.bag, seen = {}, L; if (!s || (s.type === 'valve' && !bag)) return null;
    L = (bag || cat.bricks).filter(function (b) {
      if (b.type !== s.type || b.sim === false || !G.belongs(b, s.key, s.stud) || !(bag || (s.type === 'board' ? b.module === s.module : b.key === (s.type === 'rectifier' ? 'rect:si' : s.type)))) return false;
      var k = JSON.stringify([b.tube, b.module, b.v, b.rating]); if (seen[k]) return false; seen[k] = 1; return !Bd.put(S.rec, cat, s.key, s.stud, b).error;
    });
    return L.length === 1 ? L[0] : null;
  }
  function helpFor(x) { var b = handFor(x); return (b ? ' <button type="button" class="btn small" data-hand="' + esc(b.key) + '">Hand me ' + esc(article(low(V.trayFace(b, cat).name))) + '</button>' : '') + ' <button type="button" class="btn small" data-go="' + esc(x.key) + '">Show me</button>'; }
  function renderCoach() {
    var c = $('ws-coach'), h = ui.hand ? handCard() : ui.target ? targetCard() : ''; if (!c) return;
    if (!h) {
      h = nextLine();
      // a loose part just put down has a value to choose; the bag's parts are the choice already
      var x = ui.placed && !(ui.mode && ui.mode.bag) && brickAt(ui.placed);
      if (x && fieldsFor(x).length) h += ' <button type="button" class="btn small" data-act="tune">Set the ' + esc(low(V.face(x.b, cat).name)) + '</button>';
      if (h) h = '<p class="ws-next" id="ws-next">' + h + '</p>';
    }
    c.hidden = !h || !!ui.result; c.className = 'ws-coach' + (ui.hand ? ' hand' : ui.target ? ' target' : '') + (ui.nudge && !ui.live ? ' nudge' : ''); c.innerHTML = h;
    if (narrowQ && narrowQ.matches && lastWorld) fitWorld();
  }
  function renderTop() {
    var rec = S.rec, bl = blocksOf(), from = rec.id && rec.id !== 'workshop' && App.raw[rec.id];
    var kind = (KINDS[kindOf(rec)] || 'Amplifier').toLowerCase();
    var M = ui.mode, line = M && M.kind === 'mission' ? 'Mission ' + M.n + ' of ' + M.of + ': ' + low(M.mission.teaches) : M && M.kind === 'set' ? 'Set: rebuild it from its own bricks'
             : from ? 'From the library, a ' + kind : 'Free build, a ' + kind;
    var hintBtn = M && M.kind === 'mission' ? (S.mode.hinted ? '<button type="button" class="btn" disabled>Hint used</button>'
               : '<button type="button" class="btn" id="ws-hint" aria-describedby="ws-hint-cost">Hint</button><span class="sr" id="ws-hint-cost">A hint lights the stud that matters and costs the third star.</span>') : '';
    var alarms = ui.live && !ui.live.error ? (ui.live.events || []).length : 0, on = !!ui.live;
    $('ws-top').innerHTML =
      '<a class="ws-back" href="#/workshop/missions" aria-label="Leave the bench for the missions and sets"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2 3.5 6l4 4"/></svg></a>' +
      '<div class="ws-tt"><h1>' + esc(M && M.title || rec.name || 'My amplifier') + '</h1><p class="ws-kind">' + esc(line) + '</p></div>' +
      '<div class="ws-goalcard" id="ws-goals">' + goalChips() + '</div>' +
      '<div class="ws-acts">' + hintBtn +
        '<button type="button" class="ws-ic" id="ws-undo" aria-label="Undo" aria-keyshortcuts="Control+Z"' + (S.past.length ? '' : ' disabled') + '><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4 3.5 8l4 4M3.8 8H12a4.5 4.5 0 0 1 0 9H8"/></svg></button>' +
        '<button type="button" class="ws-ic" id="ws-redo" aria-label="Redo" aria-keyshortcuts="Control+Shift+Z"' + (S.future.length ? '' : ' disabled') + '><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12.5 4 4 4-4 4M16.2 8H8a4.5 4.5 0 0 0 0 9h4"/></svg></button>' +
        '<button type="button" class="ws-ic ws-snd" id="ws-snd" aria-pressed="' + (soundOn() ? 'true' : 'false') + '" aria-label="Sound" aria-describedby="ws-snd-what">' + speakerIcon(soundOn()) + '</button><span class="sr" id="ws-snd-what">A click as a brick goes home and the hum of the mains at switch-on.</span>' +
        '<button type="button" class="btn ws-rpt" data-act="report" aria-keyshortcuts="R" aria-expanded="' + !!ui.drawer + '" aria-label="Report' + (alarms ? ', ' + alarms + (alarms === 1 ? ' thing' : ' things') + ' to look at' : '') + '"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 4h10v13H5zM8 4V2.5h4V4M8 8.5h4M8 11.5h4"/></svg><span class="ws-rpt-t">Report</span>' + (alarms ? '<span class="ws-badge">' + alarms + '</span>' : '') + '</button>' +
        '<button type="button" class="ws-switch' + (bl.length || on ? '' : ' ready') + '" id="ws-on" aria-keyshortcuts="P" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + (on ? 'Switch off' : 'Switch on') + '"><span class="ws-jewel" aria-hidden="true"></span><span class="ws-tog" aria-hidden="true"><i></i></span><span class="ws-swt">' + (on ? 'Switch off' : 'Switch on') + '</span><span class="ws-swm" aria-hidden="true">Mains</span></button></div>';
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
    Array.prototype.forEach.call(document.querySelectorAll('#ws-goals .ws-goals li.won'), function (li) { li.classList.add('pop'); });
    ui.won = null;
  }
  // after a scored run, the way on from the top band: the next mission once a star is earned, else a jump to the stars
  function scoreJump() {
    var M = ui.mode, sc = ui.score; if (!M || !M.def || !sc) return '';
    if (M.kind === 'mission' && M.next && sc.n >= 1) return ' <a class="btn small primary" href="#/workshop?mission=' + esc(M.next.id) + '">Next: ' + esc(M.next.name) + '</a>';
    return ' <button type="button" class="btn small" data-act="result">See the stars</button>';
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
      var nxt1 = k === (sc ? Math.min(2, sc.n) : 0);
      return '<li class="' + (on ? 'on' : row ? 'miss' : '') + (won ? ' won' : '') + (nxt1 && !on ? ' nx' : '') + '" title="' + esc(G.starWords(st, lv)) + '">' + starIcon(on) + '<span class="sr">' + (on ? 'Earned: ' : 'Star ' + (k + 1) + ': ') + '</span><span>' + esc(G.starWords(st, lv)) + '</span>' +
             (now ? '<span class="sr">, now: </span><span class="ws-now">' + esc(now) + '</span>' : '') + '</li>';
    }).join('') + '</ol>';
  }
  function renderLens() {
    var el = $('ws-lens'), on = ui.live && !ui.live.error; el.hidden = !on; el.innerHTML = on ? overlaySwitch() : '';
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
    var was = {}; Array.prototype.forEach.call(world.querySelectorAll('.ws-brick'), function (el) { was[el.id] = el.getBoundingClientRect(); });
    var sx = world.scrollLeft, grew = lastWorld ? kNow : 0, w = BB.render(S.rec, cat, ui);
    world.innerHTML = '<div class="ws-fit" id="ws-fit">' + w.html + '</div>';
    lastWorld = w; fitWorld();
    if (!(ui.live && !ui.live.error)) { stopSeq(); phases(false); } else if (!seq.length && !world.classList.contains('on')) phases(true);
    OVERLAYS.forEach(function (o) { if (o[0]) world.classList.toggle('ov-' + o[0], ui.overlay === o[0] && !!ui.ov); }); world.classList.toggle('lens', !!(ui.overlay && ui.ov));
    world.classList.toggle('holding', !!ui.hand);
    world.scrollLeft = sx;
    Object.keys(w.shown).forEach(function (k) { ui.seen[k] = 1; });
    // the parts that moved (a stage joined, a supply grew) slide to their new places
    if (grew && Math.abs(grew - kNow) < 0.01 && !K.reduced && world.animate) Array.prototype.forEach.call(world.querySelectorAll('.ws-brick:not(.fresh)'), function (el) {
      var a = was[el.id], z = el.getBoundingClientRect(); if (!a) return; var dx = a.left - z.left, dy = a.top - z.top;
      if (Math.abs(dx) + Math.abs(dy) > 2) el.animate([{ transform: 'translate(' + dx / kNow + 'px,' + dy / kNow + 'px)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
    if (ui.hand) {
      // a mission's part has its job: the places of that job glow, and no others while there is one
      var lit0 = ui.mode && ui.mode.kind === 'mission' ? litList() : [], own = lit0.filter(function (el) { return G.belongs(ui.hand, el.getAttribute('data-key'), el.getAttribute('data-stud')); }); if (own.length) lit0.forEach(function (el) { if (own.indexOf(el) < 0) el.classList.remove('lit'); });
      var sg = suggest(litList()); if (sg) sg.classList.add('sug');
    }
    if (ui.hintAt) {
      var h = ui.hintAt, hs = h.stud ? world.querySelector('[data-key="' + h.key + '"][data-stud="' + h.stud + '"]') : null, hp = world.querySelector('.ws-plot[data-key="' + h.key + '"]');
      if (hs) hs.classList.add('hint'); else if (hp) hp.classList.add('hint');
    }
    var id = ui.focus || keep;
    if (id && $(id)) $(id).focus({ preventScroll: !ui.viaKey });
    ui.focus = null; ui.fresh = null; ui.flash = null;
    if (b3) b3.sync();
  }
  // a phone sees the whole amplifier at once, small; a tap on a part, or on the button, goes back to working size
  var intro = 0;
  function wholeBoard(on, key, quiet) {
    if (intro && !quiet) { clearTimeout(intro); intro = 0; }
    ui.whole1 = !!on; var b = $('ws-whole'); if (b) { b.setAttribute('aria-pressed', String(!!on)); b.setAttribute('aria-label', on ? 'Back to working size' : 'See the whole board'); }
    fitWorld(); if (!on && (key || ui.sel)) centre(key || ui.sel.key);
    if (on && !quiet) say('The whole board. A part tapped goes back to working size.');
  }
  // the board at the size that fits: the whole of it on a desktop; on a phone as tall as the room, scrolling sideways
  var kNow = 1;
  function fitWorld() {
    var world = $('ws-world'), f = $('ws-fit'); if (!world || !f || !lastWorld) return;
    var ch = world.clientHeight, cw = world.clientWidth; if (!ch || !cw) return;
    // the coach line stands above the board: leave it its room
    var coach = $('ws-coach'), narrow = !!(narrowQ && narrowQ.matches), head = narrow ? (coach && !coach.hidden ? Math.min(96, coach.offsetHeight + 12) : 10) : 34, k = narrow && ui.whole1 ? Math.min((cw - 8) / lastWorld.w, (ch - head - 4) / lastWorld.h) : narrow ? Math.max(0.6, Math.min(1.05, (ch - head - 4) / lastWorld.h)) : Math.max(0.5, Math.min(1.5, (ch - head - 8) / lastWorld.h, (cw - 24) / lastWorld.w));
    // a phone with the result card up: the lit amplifier stands in the room above it
    var res = $('ws-result'), wr = narrow && ui.result && res && !res.hidden ? world.getBoundingClientRect() : null;
    if (wr) { var room = res.getBoundingClientRect().top - wr.top - 12; if (room > 120) { ch = room; k = Math.min((cw - 8) / lastWorld.w, (room - 8) / lastWorld.h); head = 4; } }
    kNow = k; f.style.setProperty('--k', k.toFixed(4)); f.style.width = Math.round(lastWorld.w * k) + 'px'; f.style.height = Math.round(lastWorld.h * k) + 'px';
    f.style.marginTop = Math.round(Math.max(head, (ch - lastWorld.h * k) * (narrow ? 0.5 : 0.72))) + 'px';
  }

  // ------------------------------------------------------------------ the inspector card: the brick in hand, a picked stud, or a placed brick
  function plotOf(key) { return Bd.plotByKey(S.rec, cat, key); }
  function brickAt(sel) { var p = sel && plotOf(sel.key); return p && p.bricks[sel.n] ? { p: p, b: p.bricks[sel.n] } : null; }
  function renderCard() {
    var card = $('ws-card'), keep = document.activeElement && card.contains(document.activeElement) ? document.activeElement.id : null;
    var html = '';
    if (!ui.hand && ui.sel && brickAt(ui.sel)) html = selCard();
    card.hidden = !html; renderCoach();
    card.innerHTML = html;
    main.classList.toggle('inspecting', !!(ui.sel && !ui.hand));
    placeCard(); if (html) zones();
    if (keep && $(keep)) $(keep).focus({ preventScroll: true });
  }
  // the card of a selected part stands beside it: to the right where there is room, else to the left; on a phone it docks
  function placeCard() {
    var card = $('ws-card'), stage = $('ws-stage'), slim = !!(narrowQ && narrowQ.matches);
    // over the 3D bench it stands at the side (at the foot on a phone), and the picture makes room for it
    if (b3 && b3.on()) { card.style.left = card.style.top = ''; card.classList.toggle('dock', !slim); var A = $('ws-an'), ao = !!an && !A.hidden, low1 = slim && ao && card.hidden; b3.inset(low1 ? A.offsetHeight + 6 : slim && !card.hidden ? card.offsetHeight : 58, slim ? 0 : ao ? A.offsetWidth + 16 : !card.hidden ? card.offsetWidth + 16 : 0, coachRoom()); if (plan) sidePath(); return; }
    if (!card || card.hidden) return; card.classList.remove('dock');
    card.style.left = card.style.top = ''; if (ui.hand || !ui.sel) return;
    var b = $('ws-b-' + ui.sel.key + '-' + ui.sel.n), st = stage.getBoundingClientRect(); if (!b) return;
    // on a phone the card docks at the foot, and the board lifts until the part it tunes stands clear above it
    if (narrowQ && narrowQ.matches) {
      var f = $('ws-fit'), over = b.getBoundingClientRect().bottom + 14 - card.getBoundingClientRect().top;
      if (f && over > 0) f.style.marginTop = Math.round((parseFloat(f.style.marginTop) || 0) - over) + 'px';
      return;
    }
    var r = b.getBoundingClientRect(), cw = card.offsetWidth, ch = card.offsetHeight, m = /(\d+)$/.exec(ui.sel.key), vb = m && $('ws-b-stage' + m[1] + '-0'), vr = vb && vb !== b && vb.getBoundingClientRect();
    // on the side away from its valve, so the glass stays in sight while the value moves
    var left = vr && r.left + r.width / 2 <= vr.left + vr.width / 2 && r.left - cw - 18 > st.left + 12, x = left ? r.left - cw - 18 : r.right + 18, y = r.top + r.height / 2 - ch * 0.4;
    if (x + cw > st.right - 12) x = r.left - cw - 18;
    if (x < st.left + 12) x = Math.min(st.right - cw - 12, Math.max(st.left + 12, r.left));
    card.style.left = Math.round(x - st.left) + 'px';
    card.style.top = Math.round(Math.max(12, Math.min(st.height - ch - 12, y - st.top))) + 'px';
  }
  function coachRoom() { var c = $('ws-coach'); return c && !c.hidden ? Math.min(110, c.offsetHeight + 14) : 16; }
  function litCount() { return document.querySelectorAll('#ws-world .ws-sock.lit, #ws-world .ws-brick.lit').length; }
  function handCard() {
    var b = ui.hand, fc = V.trayFace(b, cat), n = litCount(), to = sugName(); if (to === low(fc.name)) to = '';   // its own name again says nothing new
    return '<div class="ws-ch"><div class="ws-cn"><b>' + esc(fc.name) + '</b><span>' + (n ? 'Put it on ' + (n > 1 ? 'a' : 'the') + ' glowing place' + (to ? ': ' + esc(to) + (n > 1 ? ' first' : '') : '') + '.' + (ui.turned ? ui.turned === 'under' ? ' It goes underneath, so the amplifier turned over.' : ' It stands on top, so the amplifier turned back.' : '') : 'Nothing on the board takes it yet. ' + esc(whyNot(b))) + '</span></div>' +
      '<button type="button" class="btn small" data-act="cancel">Put it back</button></div><p class="ws-if" id="ws-if" aria-live="polite" hidden></p>';
  }
  function sugName() { var s = document.querySelector('#ws-world .lit.sug .ws-cap') || document.querySelector('#ws-world .ws-brick.lit.sug'); return s ? low(s.classList.contains('ws-cap') ? s.textContent : 'this socket') : ''; }
  function whyNot(b) {
    if (b.type === 'board' && b.plot === 'follower') return Bd.followerPlace(S.rec).error || 'A follower goes between a driver and the output valve, or after a line stage\'s last valve.';
    if (b.type === 'board' && b.plot === 'heater') return 'A heater board feeds indirectly heated valves: seat one first.';
    if (b.type === 'board' && b.plot === 'filament') return 'A filament board feeds a directly heated valve: seat one first.';
    if (b.type === 'interstage-transformer' || b.type === 'capacitor') return 'Seat a valve first.';
    return 'Seat a valve first, then its parts have somewhere to go.';
  }
  function targetCard() {
    var p = plotOf(ui.target.key), s = p && (p.studs || []).filter(function (q) { return q.id === ui.target.stud; })[0];
    if (!p) return '';
    return '<div class="ws-ch"><div class="ws-cn"><b>' + esc(s ? cap(s.label) : p.label) + '</b><span>' + esc(p.label) + '. The parts that fit are first in the bin.</span></div><button type="button" class="btn small" data-act="untarget">Done</button></div>' +
      '<p class="ws-if" id="ws-if" aria-live="polite" hidden></p>';
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  // a capitalised word starts lower case mid-sentence; an acronym (LM317, B+, CCS) keeps its capitals
  function low(s) { return s && /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
  function twoCaps(x) { return x.b.type === 'capacitor' && !!x.p && x.p.kind === 'bias' && x.p.bricks.filter(function (b) { return b.type === 'capacitor'; }).length > 1; }
  function fieldsFor(x) {
    var b = x.b, t = cat.types[b.type];
    if (b.type === 'board') {
      var m = cat.reg[b.module] || {}, der = (m.game && m.game.derive) || {};
      return (m.params || []).filter(function (q) { return der[q.id] == null && b.v[q.id] != null && (typeof b.v[q.id] === 'number' || q.choices); }).map(function (q) { return { def: q, id: q.id }; })
        .concat(((m.game && m.game.dials) || []).map(function (d) { return { def: d, id: d.id }; }));
    }
    // a field with "on" belongs to some plots only (the heaters' lift, where a parafeed primary returns)
    // two capacitors on a cathode go one each way (E26): neither has a choice left
    return ((t && t.fields) || []).filter(function (q) { return (!q.on || (x.p && q.on.indexOf(x.p.kind) >= 0)) && !(q.id === 'to' && twoCaps(x)); }).map(function (q) { return { def: q, id: q.id }; });
  }
  function stepper(x, q, id) {
    var v = x.b.v[id], d = q.def, fid = 'ws-f-' + id;
    // a value that is none of the choices (a transformer wound to a ratio has no primary of the shelf's) stands first, as it is
    if (d.choices) return '<label class="f ws-step"><span>' + esc(d.label || id) + '</span><select id="' + fid + '" data-f="' + esc(id) + '">' +
      (v == null && x.b.type === 'output-transformer' && id !== 'to' ? '<option value="" selected>as wound</option>' : '') +
      d.choices.map(function (c, i) { return '<option value="' + i + '"' + (String(c) === String(v) ? ' selected' : '') + '>' + esc((d.choice_labels || [])[i] || V.fieldWords(d, c)) + '</option>'; }).join('') + '</select></label>';
    return '<div class="ws-step"><label class="lbl" for="' + fid + '">' + esc(d.label || id) + '</label><div class="ws-sv">' +
      '<button type="button" class="btn" data-step="-1" data-f="' + esc(id) + '" aria-label="Lower ' + esc((d.label || id).toLowerCase()) + '">−</button>' +
      '<input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" id="' + fid + '" data-f="' + esc(id) + '" value="' + esc(V.fieldWords(d, v)) + '">' +
      '<button type="button" class="btn" data-step="1" data-f="' + esc(id) + '" aria-label="Raise ' + esc((d.label || id).toLowerCase()) + '">+</button></div></div>';
  }
  // the values a field can take around where it is, on its series: the scale of the slide rule
  function ladder(d, v) {
    var lo = [], hi = [], x = v, y, i; if (typeof v !== 'number' || d.choices) return null;
    for (i = 0; i < 36; i++) { y = stepValue(d, x, -1); if (y == null || y === x || !(y < x)) break; lo.unshift(y); x = y; }
    x = v; for (i = 0; i < 36; i++) { y = stepValue(d, x, 1); if (y == null || y === x || !(y > x)) break; hi.push(y); x = y; }
    return { at: lo.length, vals: lo.concat([v], hi) };
  }
  function rule(x, q) {
    var L = ladder(q.def, x.b.v[q.id]); if (!L || L.vals.length < 4) return '';
    var n = L.vals.length - 1;
    return '<input type="range" class="ws-rule" id="ws-r-' + esc(q.id) + '" data-rule="' + esc(q.id) + '" min="0" max="' + n + '" step="1" value="' + L.at + '" aria-label="' + esc((q.def.label || q.id) + ', slide rule') + '" aria-valuetext="' + esc(V.fieldWords(q.def, x.b.v[q.id])) + '" aria-describedby="ws-zs">' +
      '<div class="ws-scale" aria-hidden="true"><i class="ws-zones" data-zones="' + esc(q.id) + '"></i>' + marksOf(L.vals).map(function (k) { return '<span style="--p:' + (k / n).toFixed(4) + '">' + esc(V.fieldWords(q.def, L.vals[k])) + '</span>'; }).join('') + '</div><p class="ws-zs" id="ws-zs"></p>';
  }
  // the marks under it: the decades it runs through, or where those are too few its quarters
  function marksOf(vs) {
    var out = [], n = vs.length - 1; vs.forEach(function (v, i) { var e = v > 0 ? Math.log10(v) : 0.5; if (Math.abs(e - Math.round(e)) < 1e-6) out.push(i); });
    return out.length > 1 ? out : [0, Math.round(n / 3), Math.round(2 * n / 3), n];
  }
  /* What the rule's values would do. The bench runs the build at some fifteen of them, one at a time once the card has
     settled, and stands a bar under each: its colour is the strain (green none, amber near a limit, red past it), its
     height what the part is there for: what the amplifier plays before it clips, or how deep the bass goes for a capacitor
     in the signal's way, or how quiet it is for a part of the supply. So tuning is finding the tallest bar that is not
     red. What was worked out stays while nothing else in the build changes. */
  var AIMS = { power: 'more it plays', lf: 'deeper the bass', hum: 'quieter it is' };
  function aimOf(x) { return SUPPLYISH.test(x.p.kind) ? 'hum' : (x.b.type === 'capacitor' && /^(couple|bias)$/.test(x.p.kind)) || (x.p.kind === 'couple' && x.b.type === 'resistor') ? 'lf' : 'power'; }
  var SUPPLYISH = /^(bplus|feed|screen)$/;
  var zoneT = 0, zone = { key: '', at: {} }, TONE = { ok: '#6fb08b', warn: '#c9923f', fail: '#c2402f' };
  function zones(now) {
    clearTimeout(zoneT); var el = document.querySelector('#ws-card .ws-zones'), x = el && ui.sel && brickAt(ui.sel); if (!x || blocksOf().length) return;
    var id = el.getAttribute('data-zones'), q = fieldsFor(x).filter(function (y) { return y.id === id; })[0], L = q && ladder(q.def, x.b.v[id]); if (!L) return;
    var rec0 = S.rec, sel = { key: ui.sel.key, n: ui.sel.n }, with1 = function (v) { var ch = { v: {} }; ch.v[id] = v; return Bd.change(rec0, cat, sel.key, sel.n, ch); }, bare = with1(L.vals[0] === x.b.v[id] ? L.vals[1] : L.vals[0]), n = L.vals.length - 1, at = [], k, i = 0;
    // (the same build but for this value: known by the record with the value taken out)
    var key = bare.error ? '' : sel.key + sel.n + id + JSON.stringify(bare.rec).replace(new RegExp('"' + id + '":[^,}]*|"value":[^,}]*', 'g'), ''); if (key !== zone.key) zone = { key: key, at: {} };
    // every other value near where the rule stands, one in six further off; and the same ones wherever it stands, so that a
    // step to the side asks for a few more, not for all
    for (k = 0; k <= n; k++) { var ab = q.def.step ? Math.round(L.vals[k] / q.def.step) : L.vals[k] > 0 ? Math.round(24 * Math.log10(L.vals[k])) : k, gap = n < 16 ? 1 : Math.abs(k - L.at) <= 9 ? 2 : 6; if (((ab % gap) + gap) % gap === 0) at.push(k); } if (at.length < 3) return;
    if (!now && at.some(function (j) { return !zone.at[L.vals[j]]; })) { zoneT = setTimeout(function () { zones(true); }, 380); return; }
    (function one() {
      if (S.rec !== rec0 || !el.isConnected || !key) return;
      while (i < at.length && zone.at[L.vals[at[i]]]) i++;
      if (i >= at.length) { paintZones(el, L, at, q.def); return; }
      var v = L.vals[at[i]], r = with1(v), R1 = r.error ? { error: r.error } : run(r.rec), ev = R1.events || [], fg = R1.error ? null : G.figures(R1, r.rec, cat);
      // (too little gain and a hum one can hear are no strain on anything)
      zone.at[v] = { dead: !!R1.error, ev: ev.filter(function (e) { return e.type !== 'short-of-gain' && e.type !== 'hum-heard'; }).map(function (e) { return e.tier + ' ' + [e.type, e.q, e.key, e.ref].join('.'); }), f: fg && { power: fg.power != null ? fg.power : fg.vout, lf: fg.lf, hum: fg.hum } }; i++; zoneT = setTimeout(one, 16);
    })();
  }
  function paintZones(el, L, at, d) {
    var n = L.vals.length - 1, runs = [], cur = null, x = brickAt(ui.sel), aim = x ? aimOf(x) : 'power', Z = at.map(function (k) { return zone.at[L.vals[k]]; });
    // a strain that is there at every value is another part's: only what comes and goes with this one colours its bars
    var always = Z[0].ev.filter(function (e) { return Z.every(function (z) { return z.ev.indexOf(e) >= 0; }); }); Z.forEach(function (z) { var own = z.ev.filter(function (e) { return always.indexOf(e) < 0; }); z.c = z.dead || own.some(function (e) { return /^fail/.test(e); }) ? 'fail' : own.length ? 'warn' : 'ok'; });
    if (aim !== 'power' && Z.every(function (z) { return !z.f || !(z.f[aim] > 0); })) aim = 'power';
    var up = aim === 'power', ys = Z.map(function (z) { var v = z.f && z.f[aim]; return v > 0 ? up ? v : Math.log(v) : null; }), real = ys.filter(function (v) { return v != null; }), hi = Math.max.apply(null, real), lo = Math.min.apply(null, real), wide = Math.max(hi - lo, 1);
    el.innerHTML = at.map(function (k, i) { var y = ys[i], h = y == null ? 0 : up ? y / hi : 1 - (y - lo) / wide * 0.92, a = i ? (at[i - 1] + k) / 2 : k - (at[1] - k) / 2, b = i < at.length - 1 ? (k + at[i + 1]) / 2 : k + (k - at[i - 1]) / 2; a = Math.max(0, a); b = Math.min(n, b); return '<i style="left:' + (a / n * 100).toFixed(2) + '%;width:calc(' + ((b - a) / n * 100).toFixed(2) + '% - 1.5px);height:' + (3 + 23 * Math.max(0, h)).toFixed(1) + 'px;background:' + TONE[Z[i].c] + '"></i>'; }).join('');
    Z.forEach(function (z, i) { if (cur && cur.c === z.c) cur.b = i; else runs.push(cur = { c: z.c, a: i, b: i }); }); el.classList.add('on');
    var good = runs.filter(function (r) { return r.c === 'ok'; }).sort(function (a, b) { return (b.b - b.a) - (a.b - a.a); })[0], near = !good && runs.filter(function (r) { return r.c === 'warn'; })[0], w = $('ws-zs'), say1 = function (r) { var a = V.fieldWords(d, L.vals[at[r.a]]), b = V.fieldWords(d, L.vals[at[r.b]]), lo = r.a === 0, hi = r.b === at.length - 1; return lo && hi ? null : lo ? 'up to ' + b : hi ? 'from ' + a + ' up' : a === b ? 'near ' + a : 'from ' + a + ' to ' + b; }; if (!w) return;
    w.textContent = (good ? (always.length ? 'It puts no strain on anything ' : 'Nothing is strained ') + (say1(good) || 'at any of these') + '.' : near ? 'It plays, near a limit, ' + (say1(near) || 'at any of these') + '.' : 'None of these puts it right: something else has to change.') + (good || near ? ' The taller the bar, the ' + AIMS[aim] + '.' : '');
  }
  var ruling = null, ruleRaf = 0;
  // the rule moves: the new value on the record and the board at once, the meters with it; the card is drawn again on release
  function onRule(el) {
    var x = brickAt(ui.sel); if (!x) return;
    var id = el.getAttribute('data-rule'), q = fieldsFor(x).filter(function (y) { return y.id === id; })[0]; if (!q) return;
    if (!ruling) ruling = { id: id, L: ladder(q.def, x.b.v[id]), key: ui.sel.key, n: ui.sel.n };
    var v = ruling.L.vals[+el.value]; if (v == null) return;
    var inp = $('ws-f-' + id); if (inp) inp.value = V.fieldWords(q.def, v); el.setAttribute('aria-valuetext', V.fieldWords(q.def, v));
    ruling.v = v; if (ruleRaf) return;
    ruleRaf = root.requestAnimationFrame(function () {
      ruleRaf = 0; if (!ruling || !ui.sel) return;
      var ch = { v: {} }; ch.v[ruling.id] = ruling.v;
      var r = Bd.change(S.rec, cat, ui.sel.key, ui.sel.n, ch); if (r.error) return;
      commit(r.rec, ui.sel.key + ':' + ui.sel.n + ':' + ruling.id); renderTop(); renderWorld(); placeCard(); renderHud(); renderCoach();
    });
  }
  function endRule() {
    if (!ruling) return;
    // a key fires its step and its release together: put the step on the record before the card is drawn again
    if (ruleRaf) { root.cancelAnimationFrame(ruleRaf); ruleRaf = 0; if (ruling.v != null && ui.sel) { var ch = { v: {} }; ch.v[ruling.id] = ruling.v; var r = Bd.change(S.rec, cat, ui.sel.key, ui.sel.n, ch); if (!r.error) commit(r.rec, ui.sel.key + ':' + ui.sel.n + ':' + ruling.id); } }
    ruling = null; renderAll(); say(ui.live && !ui.live.error ? liveLine() : 'Set.'); }
  function selCard() {
    var x = brickAt(ui.sel), p = x.p, b = x.b, fc = V.face(b, cat), t = cat.types[b.type], st = ui.stress && ui.stress[p.key];
    var mw = b.type === 'board' || b.type === 'lab-supply' ? null : V.moduleWords(p, cat);
    var sub = p.label + (mw ? ' (' + low(mw.text) + ')' : '');
    var head = '<div class="ws-ch"><span class="ws-tg">' + Art.sprite(b, cat, { supply: true }).html + '</span><div class="ws-cn"><b>' + esc(b.part ? fc.name : b.type === 'valve' ? 'The ' + fc.name : fc.name) + '</b><span>' + esc(sub) + '</span></div>' +
      '<button type="button" class="ws-ic ws-x" data-act="done" aria-label="Done"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg></button></div>';
    var body = '';
    if (b.type === 'valve') {
      var tb = cat.tubes[b.tube] || {}, lim = tb.limits || {}, s = S.rec.stages[p.stage] || {};
      body = '<p class="ws-facts">' + esc([fc.note, lim.pa_w ? lim.pa_w + ' W plate' + (lim.pa_basis === 'row' ? ', the sheet\'s highest row' : '') : null, lim.va_v ? lim.va_v + ' V plate' : null, tb.model && tb.model.mu ? 'μ ' + K.sig(tb.model.mu, 2) : null].filter(Boolean).join(', ')) + '</p>' +
        '<p class="ws-hint">' + esc(pointWords(p.stage, s)) + ' To swap it, pick another valve and place it on this socket.</p>';
    } else if (b.type === 'source' || b.type === 'load') {
      body = '<p class="ws-hint">' + (b.own ? esc('The design\'s own load, which the bench drives; the nearest on the shelf is ' + (cat.loads[b.load] ? cat.loads[b.load].label : b.load) + '. ') : '') + 'To change it, pick another from Source and load and place it here.</p>';
    } else {
      var qs = fieldsFor(x), q0 = qs.filter(function (q) { return !q.def.choices; })[0];
      body = '<div class="ws-fields">' + qs.map(function (q) { return stepper(x, q, q.id) + (q === q0 ? rule(x, q) : ''); }).join('') +
        (t && t.rating && !(p.kind === 'couple' && b.type === 'output-transformer') ? '<label class="f ws-step"><span>Rating</span><select id="ws-f-rating" data-f="rating">' + '<option value="">' + esc(b.part && fc.rating ? 'the part\'s: ' + fc.rating : 'not given') + '</option>' +
          t.rating.choices.map(function (c) { return '<option value="' + c + '"' + (b.rating === c ? ' selected' : '') + '>' + esc(c + ' ' + t.rating.unit) + '</option>'; }).join('') + '</select></label>' : '') +
        partSelect(b) + '</div>';
      if (twoCaps(x)) body += '<p class="ws-hint">' + (b.v.to === 'feed' ? 'This one goes up to the stage\'s feed, the other to ground.' : 'This one goes to ground, the other up to the stage\'s feed.') + ' Under an output transformer the two can cancel the supply\'s hum: the one to ground then has μ times as much.</p>';
      if (b.part) body += '<p class="ws-hint">' + esc(fc.name + (cat.parts[b.part].maker ? ' by ' + cat.parts[b.part].maker : '') + ': its values come from the design that records it. Change one and it becomes a generic part.') + '</p>';
    }
    var sx = st ? st.filter(function (y) { return y.ref === b.slot || (b.type === 'valve' && y.ref === 'V') || (b.type === 'board' && !st.some(function (q) { return q.ref === b.slot; })); }) : [];
    if (sx.length) body += '<ul class="ws-cs">' + sx.map(function (y) {
      return '<li class="' + y.level + '">' + esc(y.words || (y.q === 'margin' ? cap(y.role) + ': ' + V.stressWords(y) + (y.hold ? ' to hold its current.' : ' at the trough.') : y.rating != null ? cap(y.role) + ': ' + V.stressWords(y) + (y.when !== 'in use' ? ' ' + y.when : '') + ', within its rating.' : cap(y.role) + ': ' + K.sig(y.value, 3) + ' ' + y.unit + ', rating not known.')) + '</li>';
    }).join('') + '</ul>';
    var bo = b3 && b3.on() && b3.options();
    if (bo) body += '<p class="ws-facts b3-at">' + esc(cap(bo.where)) + (bo.size ? '. ' + esc(bo.size) : '') + '.</p>';
    body += '<div class="btns">' + (bo && bo.spin ? '<button type="button" class="btn small" data-act="b3-spin" aria-keyshortcuts="G">Turn it</button>' : '') + (bo && bo.side ? '<button type="button" class="btn small" data-act="b3-side" aria-keyshortcuts="B">' + esc(bo.side) + '</button>' : '') + (bo && bo.home ? '<button type="button" class="btn small" data-act="b3-home">Back to its own place</button>' : '') +
      '<button type="button" class="btn small" data-act="remove" aria-keyshortcuts="Delete">Remove</button></div>';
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

  // ------------------------------------------------------------------ what went wrong, in plain words, and what to turn
  function rowOf(ev) { return (ui.stress && ui.stress[ev.key] || []).filter(function (y) { return y.q === ev.q; }).sort(function (a, b) { return (b.ratio || 0) - (a.ratio || 0); })[0]; }
  function plain(ev) {
    var x = rowOf(ev), i = /(\d+)$/.exec(ev.key), st = i && S.rec.stages[+i[1]], nm = st && st.tube && App.tubeShort(st.tube), v = function (q, u) { return K.sig(q, q >= 10 ? 3 : 2) + ' ' + u; };
    if (x && x.rating != null && nm && ev.q === 'plate') return ev.tier === 'fail' ? 'The ' + nm + ' is overheating: ' + v(x.value, 'W') + ' on a plate that takes ' + v(x.rating, 'W') + '.' : 'The ' + nm + ' runs hot: ' + v(x.value, 'W') + ' of the ' + v(x.rating, 'W') + ' its plate takes.';
    if (/from its heater|'s screen (takes|sits)/.test(ev.words)) return ev.words;   // a cathode riding high (E18) or a pentode's screen (E30), not the plate
    if (x && x.rating != null && nm && ev.q === 'volts' && /^stage/.test(ev.key)) return 'The ' + nm + ' has ' + v(x.value, 'V') + ' on its plate; it takes ' + v(x.rating, 'V') + '.';
    if (x && x.rating != null && ev.q === 'heat') return cap('the ' + low(x.role || 'part')) + (ev.tier === 'fail' ? ' is cooking: ' : ' is near its limit: ') + v(x.value, 'W') + ' in a ' + v(x.rating, 'W') + ' part.';
    return ev.words.replace(/^Full volume: (.+) of the (.+) asked\.$/, 'At full volume it reaches $1, short of the $2 asked.');
  }
  // what to change for it, and where that is on the board
  function fixFor(ev) {
    var i = /(\d+)$/.exec(ev.key), n = i ? i[1] : null, bias = n != null && plotOf('bias' + n), has = function (t) { return !!bias && bias.bricks.some(function (b) { return b.type === t; }); };
    if (/'s screen (takes|sits)/.test(ev.words) && !/^As a triode/.test(ev.words)) return { text: 'A larger resistor to that screen brings it down.', key: 'screen' + n, type: 'resistor' };
    if (ev.q === 'current' && /^stage/.test(ev.key) && has('resistor')) return { text: 'A bigger cathode resistor brings it down.', key: 'bias' + n, type: 'resistor' };
    if (ev.q === 'plate' || (ev.q === 'current' && n != null)) return has('resistor') ? { text: 'A bigger cathode resistor cools it.', key: 'bias' + n, type: 'resistor' } : has('bias-pot') ? { text: 'More bias cools it.', key: 'bias' + n, type: 'bias-pot' } : { text: 'Less current cools it.', key: 'plate' + n };
    if (/from its heater/.test(ev.words)) return plotOf('heater') ? { text: 'Lift the heater supply towards that cathode.', key: 'heater' } : { text: 'A lower plate voltage in the stage before it brings the cathode down.', key: 'plate' + (n - 1) };
    // E24: two valves on one current share the supply evenly when each has the same bias to work on
    if (/on top has .* across it/.test(ev.words)) {
      var sp = S.rec.stages[n] || {}, pr = root.Work.pairR(sp), rk = sp.bias && sp.bias.params && sp.bias.params.r_ohm;
      return pr && rk && pr.r_ohm > 2 * rk ? { text: 'Make the resistor between the two valves about as big as the cathode resistor, ' + K.ohms(rk, 2) + ', and they share the supply.', key: 'plate' + n, type: 'resistor' } : { text: 'A lower supply would ease it.', key: 'bplus' };
    }
    if (ev.q === 'volts' && /^stage/.test(ev.key)) return { text: 'A lower supply would ease it.', key: 'bplus' };
    if (ev.q === 'heat') return { text: 'Give it a higher rating.', key: ev.key, ref: rowOf(ev) && rowOf(ev).ref };
    if (ev.type === 'short-of-gain') return S.rec.stages.length > 1 || has('capacitor') ? { text: 'It wants a driver in front, one with more gain, or a step-up transformer at the input.', key: 'stage0' } : { text: 'It wants more gain: a capacitor across the cathode resistor, or a driver in front.', key: 'bias0' };
    // E26: a capacitor up to the feed that lets more of the ripple in than the filter leaves
    var rd = ev.type === 'hum-heard' && !ev.ac && !ev.plain ? S.rec.stages.map(function (s, k) { var x = Bd.rideOf(S.rec, k, cat); return x && (!x.iron || x.left > 1.5) ? { k: k, x: x } : null; }).filter(Boolean)[0] : null;
    if (rd) return { text: rd.x.iron && rd.x.need <= 470 ? 'Its ripple comes in through the capacitor up to the feed: about ' + rd.x.need + ' µF from that cathode to ground cancels it.' : 'Its ripple comes in through the capacitor from the cathode up to the feed: take that one to ground.', key: 'bias' + rd.k, type: 'capacitor' };
    if (ev.type === 'hum-heard' && ev.plain) return { text: ev.pot ? 'Bigger capacitors on that filament, or a regulator board, quiet it.' : 'A hum pot across that filament, or a regulator board, takes it away.', key: ev.key };
    if (ev.type === 'hum-heard') return ev.ac ? { text: 'A filament board there, which gives DC, takes it away.', key: ev.key } : { text: 'Bigger filter capacitors, or a choke, quiet it.', key: 'bplus' };
    return { text: '', key: ev.key };
  }
  // a part of the bag the build has none of: a newcomer's usual missing star
  function leftInBag() {
    var M = ui.mode, on = {}, b; if (!M || !M.bag || M.kind !== 'mission') return '';
    var ps = Bd.project(S.rec, cat); ps.forEach(function (p) { p.bricks.forEach(function (x) { on[x.type] = 1; }); });
    b = M.bag.filter(function (x) { return !on[x.type]; })[0]; if (!b) return '';
    var g = null; ps.forEach(function (p) { (p.ghosts || []).forEach(function (q) { if (!g && [].concat(q.brick).join().indexOf(b.type) >= 0) g = { p: p, stud: q.stud }; }); });
    return 'Still in the bag: ' + low(V.trayFace(b, cat).name) + (g ? '. It goes by the ' + (g.stud === 'cathode' ? 'cathode resistor' : low(g.p.label)) : '') + '.';
  }
  // the next star not yet won, and where the build stands on it
  function starLine() {
    var M = ui.mode, sc = ui.score; if (!M || !M.def || !sc || sc.n >= 3) return '';
    var st = M.def[sc.n], row = sc.rows[sc.n], miss = row && !row.ok ? row.rules.filter(function (x) { return !x.ok && x.now; })[0] : null;
    return 'Next star: ' + low(G.starWords(st, levelNow(S.rec))) + (miss ? '; now ' + miss.now : '') + '. ' + leftInBag();
  }

  // ------------------------------------------------------------------ what a part would do, before it is put down
  /* The bench runs the build as it would be with the part in that place: what it would play and what it would strain,
     or what would still be missing. Asked for while a part is over a place, or pointed at in the bin for a picked one. */
  var ifT = 0;
  function hideIf() { clearTimeout(ifT); var el = $('ws-if'); if (el) { el.hidden = true; el.textContent = ''; } }
  function whatIf(key, stud, brick) {
    clearTimeout(ifT); if (!brick || !$('ws-if')) return;
    ifT = setTimeout(function () {
      var el = $('ws-if'), r, w; if (!el) return;
      try { r = Bd.put(S.rec, cat, key, stud, JSON.parse(JSON.stringify(brick))); } catch (e) { r = { error: e.message }; }
      if (r.error) { hideIf(); return; }
      w = ifWords(r.rec); el.hidden = false; el.className = 'ws-if ' + w.tone; el.textContent = w.text;
    }, 60);
  }
  function mostOf(e, rec) { return rec.type === 'preamp' ? f(e.res.maxOut.vrms, 1) + ' V rms' : App.watts(e.res.maxOut.p).join(' '); }
  function ifWords(rec) {
    var bl = Bd.report(rec, cat).filter(function (x) { return x.level === 'block'; });
    if (bl.length) return { tone: '', text: bl.length < blocksOf().length ? 'One step nearer: ' + (bl.length === 1 ? 'then one thing to do.' : 'then ' + bl.length + ' things to do.') : 'It fits; ' + (bl.length === 1 ? 'one thing' : bl.length + ' things') + ' still to do.' };
    var L = run(rec); if (L.error) return { tone: 'bad', text: 'The bench could not run it: ' + L.error };
    var now = ui.live && !ui.live.error ? mostOf(ui.live.e, S.rec) : '', most = mostOf(L.e, rec), fail = (L.events || []).filter(function (x) { return x.tier === 'fail'; })[0];
    if (fail) return { tone: 'bad', text: 'It would play ' + most + ', but ' + low(fail.words) };
    return { tone: 'good', text: 'It would play ' + most + (now && now !== most ? ', from ' + now : '') + ', at ' + App.pct(L.e.dl.thd) + ' % distortion.' };
  }

  // ------------------------------------------------------------------ the tray
  function planned() { return !!(GP && Pv && !(ui.mode && ui.mode.bag)); }
  function planning() { return planned() && ui.shelf === 'plan'; }
  // the path stands beside the 3D bench where there is room; on the flat board and on narrow screens its steps are a row over the cards
  function wide() { return !!b3 && root.innerWidth > 980 && root.innerHeight > 480; }
  function shelves() { return planned() ? [{ id: 'plan', label: 'For this build' }].concat(cat.shelves) : ui.mode && ui.mode.bag ? [{ id: 'bag', label: ui.mode.kind === 'set' ? 'Its bricks' : 'The bag' }] : cat.shelves; }
  function brickBy(bk) { var bag = ui.mode && ui.mode.bag || []; for (var i = 0; i < bag.length; i++) if (bag[i].key === bk) return bag[i]; return cat.byKey[bk]; }
  function shelfBricks(id) {
    if (id === 'plan') return [];
    if (id === 'bag') return ui.mode && ui.mode.bag || [];
    var bs = cat.bricks.filter(function (b) { return b.shelf === id; });
    if (id === 'valves') {
      var by = function (a, b) { return a.label.localeCompare(b.label, 'en', { numeric: true }); };
      return bs.filter(function (b) { return b.role === 'output'; }).sort(by).concat(bs.filter(function (b) { return b.type === 'valve' && b.role !== 'output'; }).sort(by), bs.filter(function (b) { return b.type !== 'valve'; }));
    }
    return bs.filter(function (b) { return b.generic; }).concat(bs.filter(function (b) { return !b.generic; }));
  }
  function fitsTarget(b) {
    if (!ui.target || b.sim === false) return false;
    var p = plotOf(ui.target.key); if (!p) return false;
    return V.litOn(p, C.fits(b, cat), b, S.rec).some(function (s) { return s.id === ui.target.stud || s.virtual; });
  }
  /* The valves the library's designs of a kind use in their last stage, most used first (our own design's ahead of
     others used as often), those that lead (one, or all that share the first place), and how many designs: a newcomer's
     free build is offered what was built before (a design added to the library joins in by itself). */
  var PLURAL = { speaker: 'speaker amps', headphone: 'headphone amps', line: 'line stages' }, ONE = { speaker: 'speaker amp', headphone: 'headphone amp', line: 'line stage' }, libUse = {};
  function libraryValves(kind) {
    if (libUse[kind]) return libUse[kind];
    var type = kind === 'line' ? 'preamp' : kind === 'headphone' ? 'headphone' : 'power', n = {}, own = {}, total = 0;
    Object.keys(App.designs || {}).forEach(function (id) {
      var d = App.designs[id], st = d && d.type === type ? (d.stages || []).filter(function (x) { return x && x.tube; }) : [];
      if (st.length) { var t = st[st.length - 1].tube; n[t] = (n[t] || 0) + 1; if (d.ours) own[t] = 1; total++; }
    });
    var tubes = Object.keys(n).sort(function (a, b) { return n[b] - n[a] || (own[b] || 0) - (own[a] || 0) || (a < b ? -1 : 1); });
    return (libUse[kind] = { tubes: tubes, lead: tubes.filter(function (t) { return n[t] === n[tubes[0]]; }), total: total });
  }
  // a free build with no valve yet: the valve the library's own designs of its kind use, and a button that picks it
  function firstValve() {
    if ((ui.mode && ui.mode.def) || (S.rec.stages || []).some(function (x) { return x && x.tube; })) return null;
    var kind = kindOf(S.rec), L = libraryValves(kind), b = L.tubes.length ? brickBy('valve:' + L.tubes[0]) : null;
    if (!b || b.sim === false) return null;
    var name = V.trayFace(b, cat).name;
    // several used as often: say so, rather than call one of them the most used
    var names = L.lead.slice(0, 4).map(function (t) { var x = brickBy('valve:' + t); return 'the ' + (x ? V.trayFace(x, cat).name : t.toUpperCase()); });
    var which = L.lead.length === 1 ? 'the ' + name + (L.tubes.length > 1 ? ' most' : '') : names.slice(0, -1).join(', ') + (L.lead.length > 4 ? ', ' : ' or ') + names[names.length - 1] + (L.lead.length > 4 ? ' and others' : '');
    return { words: 'The library\'s ' + (L.total === 1 ? ONE[kind] + ' uses' : PLURAL[kind] + ' use') + ' ' + which + '.',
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
    // the row is drawn afresh with every pick: the same shelf in the same order keeps its place
    var was = $('ws-row'), order = ui.shelf + '|' + (ui.target ? ui.target.key + '.' + ui.target.stud : ''), hold = was && ui.trayOrder === order ? [was.scrollLeft, was.scrollTop] : null; ui.trayOrder = order;
    var bricks = shelfBricks(ui.shelf), cur = ui.hand ? ui.hand.key : null, fitting = {};
    if (ui.target) {
      bricks.forEach(function (b) { if (fitsTarget(b)) fitting[b.key] = 1; });
      var used = ui.target.key === 'new' || /^stage/.test(ui.target.key) ? libraryValves(kindOf(S.rec)).tubes : [], at = function (b) { var i = used.indexOf(b.tube); return i < 0 ? 99 : i; };
      bricks = bricks.map(function (b, i) { return { b: b, i: i }; }).sort(function (a, z) { return (fitting[z.b.key] || 0) - (fitting[a.b.key] || 0) || (a.b.type === 'valve' && z.b.type === 'valve' ? at(a.b) - at(z.b) : 0) || a.i - z.i; }).map(function (x) { return x.b; });
    }
    var focusIdx = Math.max(0, bricks.map(function (b) { return b.key; }).indexOf(keepBk || cur || ''));
    var grp = '', row = bricks.map(function (b, i) {
      var g = ui.shelf === 'valves' && !ui.target ? (b.type === 'top-valve' ? 'For an SRPP' : b.role === 'output' ? 'Output valves' : 'Small valves') : '';
      var head = g && g !== grp ? '<span class="ws-grp" aria-hidden="true">' + esc(g) + '</span>' : ''; grp = g || grp;
      var html = V.trayBrick(b, cat, cur === b.key, i === focusIdx ? 0 : 1);
      if (ui.target) html = html.replace('class="ws-tb', 'class="ws-tb ' + (fitting[b.key] ? 'fits' : 'nofit'));
      return head + html;
    }).join('');
    var shelf = shelves().filter(function (s) { return s.id === ui.shelf; })[0] || {}, pl = planning() && plan, fold = folded() && !ui.target && !pl;
    if (pl) row = plan.cards();
    $('ws-dock').classList.toggle('folded', fold); $('ws-dock').classList.toggle('plan', !!pl);
    // the fold comes last, after the row, so Tab goes from a shelf to its bricks; the grid puts it beside the shelves
    // on a narrow screen the plan's steps stand where the shelves do, with the shelves behind the last of them
    tray.innerHTML = pl && !wide() ? '<div class="ws-shelves steps">' + plan.chips() + '<button type="button" data-act="shelves" class="ws-allp">All parts</button></div><div class="ws-row plan" id="ws-row" role="group" aria-label="For this build">' + row + '</div>'
     : '<div class="ws-shelves" id="ws-shelves" role="tablist" aria-label="Shelves">' + shelves().map(function (s) {
        var on = s.id === ui.shelf;
        return '<button type="button" role="tab" id="ws-tab-' + esc(s.id) + '" data-shelf="' + esc(s.id) + '" aria-selected="' + on + '" aria-controls="ws-row" tabindex="' + (on ? 0 : -1) + '">' + esc(s.label) + '</button>';
      }).join('') + '</div>' +
      '<div class="ws-row' + (pl ? ' plan' : '') + '" id="ws-row" role="tabpanel" aria-labelledby="ws-tab-' + esc(ui.shelf) + '" aria-label="' + esc(shelf.label || '') + '">' + row + '</div>' +
      '<button type="button" class="btn small ws-fold" data-act="fold" aria-controls="ws-row" aria-expanded="' + !fold + '" aria-keyshortcuts="T" title="' + (fold ? 'Open the tray' : 'Fold the tray') + '">' +
        '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg><span>' + (fold ? 'Open the tray' : 'Fold the tray') + '</span></button>';
    if (hold) { $('ws-row').scrollLeft = hold[0]; $('ws-row').scrollTop = hold[1]; }
    if (keepBk && tray.querySelector('[data-bk="' + keepBk + '"]')) tray.querySelector('[data-bk="' + keepBk + '"]').focus({ preventScroll: true });
    else if (keepTab && $('ws-tab-' + keepTab)) $('ws-tab-' + keepTab).focus({ preventScroll: true });
    if (pl) { var on1 = tray.querySelector('.ws-chips .on'), sc1 = on1 && on1.closest('.ws-shelves'); if (sc1) sc1.scrollLeft = on1.offsetLeft - sc1.offsetLeft - 60; toBest(); }
    rowEnd(); renderPath();
  }
  // the step's best card into sight, once, unless the row has been moved by hand; and the focus on it when the keys took the last one
  function toBest() {
    var kb = document.querySelector('#ws-row .ws-kit.best'), rw = $('ws-row'), at = plan.step(); if (kb && at !== ui.planAt && rw.scrollLeft < 8 && rw.scrollTop < 8) { rw.scrollLeft = Math.max(0, kb.offsetLeft - rw.offsetLeft - 44); rw.scrollTop = Math.max(0, kb.offsetTop - rw.offsetTop - 44); } ui.planAt = kb ? at : null;
    if (ui.planFocus && plan.ready()) { ui.planFocus = false; var c1 = kb || document.querySelector('#ws-row .ws-kit'); if (c1) { c1.focus({ preventScroll: true }); rove(c1); } }
  }
  // with the analyser on the right, a part's card stands on the left, where the path was
  function sidePath() { var on = !$('ws-path').hidden, card = $('ws-card'), side = an && !$('ws-an').hidden && !card.hidden && wide(); b3.side(side ? card.offsetWidth + 16 : on ? 236 : 0); }
  // the plan's path, at the side of the bench where there is room for it
  function renderPath() {
    var el = $('ws-path'), show = !!plan && planned() && wide() && !(ui.sel && an && !$('ws-an').hidden), was = !el.hidden, keep = el.contains(document.activeElement) ? document.activeElement.getAttribute('data-pstep') || document.activeElement.getAttribute('data-plan') : null;
    el.hidden = !show; el.innerHTML = show ? plan.path() : ''; $('ws-stage').classList.toggle('pathed', show); if (keep) { var k = el.querySelector('[data-pstep="' + keep + '"], [data-plan="' + keep + '"]'); if (k) k.focus({ preventScroll: true }); }
    if (b3 && show !== was) { sidePath(); placeCard(); }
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
    if (ok) (L.events || []).forEach(function (x) { x.short = plain(x); });
    ui.events = ok ? Ev.byPlot(L.events) : null;
    ui.rails = ok ? railsOf(L) : null;
    ui.traces = ok ? tracesOf(L) : null;
    ui.ov = ok && ui.overlay ? overlayOf(ui.overlay, L) : null;
    if (b3) { b3.live(ok ? L : null); b3.figures(ui.ov); }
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
    if (g.blocking_v >= 0.05) held.push(g.wired ? 'the plate it is wired to sinks and holds the grid ' + f(g.blocking_v, 2) + ' V lower' : 'the coupling capacitor charges and holds the grid ' + f(g.blocking_v, 2) + ' V lower');
    if (g.cathode_v >= 0.05) held.push('the cathode resistor carries it and sits ' + f(g.cathode_v, 2) + ' V higher');
    return '<p class="calm">Past the clip the ' + esc(nm) + '\'s grid draws current, up to ' + esc(f(g.peak_mA, 2)) + ' mA, from ' + esc(from) + '. ' +
      (held.length ? 'While the tone lasts, ' + esc(held.join(', and ')) + ', so the stage runs colder. ' : '') +
      'The bench takes the grid as Koren\'s valve models do, a diode and 2 kΩ, so the wave and the distortion show it.</p>';
  }
  function relive() {
    if (!ui.live) return;
    if (blocksOf().length) { ui.live = null; ui.broke = true; ui.nudge = 'That switched it off.'; maps(); alertOnce('Switched off: ' + blocksOf()[0].text); return; }
    ui.live = run(S.rec); maps(); scoreNow();
  }
  function toggleOn() {
    if (ui.live) { ui.live = null; ui.won = null; ui.powering = false; maps(); clearHud(); say('Switched off.'); renderAll(); return; }
    var bl = blocksOf();
    if (bl.length) {
      ui.nudge = 'Not yet: ' + (bl.length === 1 ? 'one thing' : bl.length + ' things') + ' to do first.'; alertOnce(ui.nudge + ' ' + bl[0].text); renderCoach();
      Array.prototype.forEach.call(document.querySelectorAll('#ws-world .ws-sock.need'), function (el) { el.classList.remove('want'); void el.offsetWidth; el.classList.add('want'); }); return;
    }
    ui.live = run(S.rec); maps(); scoreNow();
    ui.hand = null; ui.target = null; ui.sel = null; ui.placed = null; ui.powering = !ui.live.error;
    renderAll();
    if (!ui.live.error) { if (b3) b3.hero(); else if (narrowQ && narrowQ.matches) wholeBoard(true, null, true); blip('mains', powerUp()); }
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
    if (r.lf != null) more += App.stat(f(r.lf, 1), 'Hz', 'low −3 dB', App.lowNote(r));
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
  // the phase classes stand on the page too, for the rack beside the bin
  function phase(c, on) { if (b3) b3.phase(c, on); var w = $('ws-world'); if (w) w.classList.toggle(c, on); if (main) main.classList.toggle(c, on); }
  function phases(on) { if (!$('ws-world')) return; PHASES.concat(['on']).forEach(function (c) { phase(c, on); }); phase('pw', false); }
  // the whole sequence (about 2.5 s) the first time in a session or on Replay, 400 ms after; at once under reduced motion.
  // Returns how long it runs (ms), for the hum that goes with it.
  function powerUp(full) {
    stopSeq(); phases(false);
    if (full == null) { try { full = !root.sessionStorage.getItem(FULL); root.sessionStorage.setItem(FULL, '1'); } catch (e) { full = false; } }
    if (K.reduced) { settle(); return 0; }
    var at = full ? [150, 700, 1300, 1800, 2500] : [0, 80, 160, 260, 400], w = $('ws-world');
    phase('pw', true);
    PHASES.forEach(function (c, i) { seq.push(setTimeout(function () { phase(c, true); if (c === 'pw-bplus') countUp(at[2] - at[1], at[3] - at[2]); }, at[i])); });
    seq.push(setTimeout(settle, at[4]));
    return at[4];
  }
  function settle() { stopSeq(); phases(true); railText(1, 1); var first = ui.powering; ui.powering = false; celebrate(); if (an && !$('ws-an').hidden) an.sync(); else if (first && planned() && anRoom() && ui.live && !ui.live.error) { var shut = false; try { shut = !!root.localStorage.getItem(ANSHUT); } catch (e) { /* no storage */ } if (!shut) analyse(); } if (first) renderCoach(); if (first && ui.mode && ui.mode.def && ui.score && ui.score.n) showResult(true); }
  // after a switch-on in a mission or a set: the stars and the figures on a card over the board; the board stays in view
  function showResult(on) {
    var el = $('ws-result'); if (!el) return; if (on) stowAn(); ui.result = !!on; el.hidden = !on; if (!on) { el.innerHTML = ''; renderCoach(); fitWorld(); return; }
    var L = ui.live, e = L && L.e, r = e && e.res, pre = S.rec.type === 'preamp';
    el.innerHTML = '<button type="button" class="ws-ic ws-x" data-act="close-result" aria-label="Close"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg></button>' + resultCard(r, pre, e) ;
    renderCoach(); fitWorld(); el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  }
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
  /* The analyser (views/analyser.js): beside a live amplifier, opened from the meters, and by itself the first time a build of the
     player's own is switched on where there is room for both. */
  function analyse(tab) {
    var el = $('ws-an'); if (!An || !el || !ui.live || ui.live.error) return; if (ui.result) showResult(false);   // one of the two at a time beside the amplifier
    if (!an) an = An.mount(el, { run: function () { return ui.live && !ui.live.error && !ui.powering ? ui.live : null; }, load: function () { var l = cat.loads[(S.rec.game || {}).load]; return l || null; }, tubes: App.tubes, margins: App.margins, drawn: function () { return !(ui.live && ui.live.anchored); }, unit: function () { return kindOf(S.rec) === 'speaker' ? 'W' : 'V'; },
      level: function (z) { var lv = levelNow(S.rec); return lv.unit === 'W' ? Math.sqrt(lv.value * z) : lv.value; }, close: function () { stowAn(true); } });
    var was = !el.hidden; el.hidden = false; main.classList.add('analysing'); if (tab) an.show(tab); an.sync(); if (!was) { if (ui.sel) deselect(false); placeCard(); renderPath(); renderCoach(); } try { root.localStorage.removeItem(ANSHUT); } catch (e) { /* no storage */ }
  }
  function stowAn(asked) { var el = $('ws-an'); if (!an || !el || el.hidden) return; el.hidden = true; main.classList.remove('analysing'); if (asked) { try { root.localStorage.setItem(ANSHUT, '1'); } catch (e) { /* no storage */ } } placeCard(); renderPath(); renderCoach(); }
  function anRoom() { return !!b3 && root.innerWidth >= 1100 && root.innerHeight >= 600; }
  function renderHud() {
    if (an && !$('ws-an').hidden) { if (ui.live && !ui.live.error || anRoom()) an.sync(); else stowAn(); }
    var hud = $('ws-hud'), L = ui.live; if (!hud) return;
    if (!L || L.error) { if (!hud.firstChild || hud.getAttribute('data-on')) { hud.removeAttribute('data-on'); hud.innerHTML = rackFace([{ id: 'power', l: S.rec.type === 'preamp' ? 'Output' : 'Power' }, { id: 'thd', l: 'Distortion' }, { id: 'hum', l: 'Hum' }], true); } hud.classList.add('off'); return; }
    hud.classList.remove('off');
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
      hud.innerHTML = rackFace(ms, false);
      hud.setAttribute('data-on', '1');
    }
    scopeFace();
    hud.querySelector('#ws-listen-what').textContent = 'Plays this wave, at ' + levelWords(lv) + ', as a tone with the build\'s hum and noise at their true levels.';
    ms.forEach(function (x) {
      var el = hud.querySelector('[data-m="' + x.id + '"]'), bar = el.querySelector('.ws-mb');
      el.querySelector('.ws-mv').textContent = x.v; el.querySelector('.ws-mn').textContent = x.n; el.classList.toggle('hot', !!x.hot);
      bar.style.setProperty('--a', Math.max(0, Math.min(1, x.a || 0)).toFixed(3)); el.style.setProperty('--a', Math.max(0, Math.min(1, x.a || 0)).toFixed(3));
      bar.querySelector('s').hidden = x.m == null; if (x.m != null) bar.style.setProperty('--m', x.m.toFixed(3));
    });
  }
  // the scope: the output's wave, or the wire's the probe is on
  function scopeFace() {
    var sc = document.querySelector('#ws-hud .ws-scope'); if (!sc || !ui.live || ui.live.error) return; var p = ui.probe && ui.probe.y ? ui.probe : null, out = p ? p.y : ui.traces && ui.traces.$out;
    sc.querySelector('polyline').setAttribute('points', out ? V.wave(out, 120, 44, 2) : ''); sc.classList.toggle('probe', !!p); sc.title = p ? p.name : ''; if (!playing) sc.querySelector('.ws-sc-t').textContent = p ? p.music ? 'Listen here' : 'Probe' : 'Listen';
  }
  // the rack's face: the scope (press it to hear the wave), the wattmeter, distortion and hum; dark until it is on
  function rackFace(ms, off) {
    return '<button type="button" class="ws-scope"' + (off ? ' disabled' : ' data-act="listen"') + ' aria-keyshortcuts="L" aria-describedby="ws-listen-what"><svg viewBox="0 0 120 44" preserveAspectRatio="none" aria-hidden="true"><path class="grid" d="M0 22H120M30 0V44M60 0V44M90 0V44"/><polyline pathLength="1" points="' + (off ? '0,22 120,22' : '') + '"/></svg>' +
        '<span class="ws-sc">' + speakerIcon(!off) + '<span class="ws-sc-t">Listen</span></span></button><span class="sr" id="ws-listen-what">' + (off ? 'Once it is switched on: plays the build\'s own wave.' : '') + '</span>' +
      ms.map(function (x) { var an1 = An && !off && (x.id === 'thd' || x.id === 'hum'); return '<div class="ws-mt m-' + x.id + (an1 ? ' opens' : '') + '" data-m="' + x.id + '">' + (an1 ? '<button type="button" class="ws-mo" data-act="an-' + (x.id === 'thd' ? 'harmonics' : 'noise') + '" aria-label="' + (x.id === 'thd' ? 'Distortion' : 'Hum and noise') + ' on the analyser"></button>' : '') + (x.id === 'power' ? needle() : '') + '<span class="ws-ml">' + esc(x.l) + '</span><b class="ws-mv">' + (off ? '–' : '') + '</b><span class="ws-mb" aria-hidden="true"><i></i><s hidden></s></span><span class="ws-mn"></span></div>'; }).join('');
  }
  // a moving-coil meter's face: a scale over a decade below the level asked to a thousand times above, the tick at the
  // level asked, and the needle
  function needle() {
    var at = function (u, r) { var t = (-145 + 110 * u) * Math.PI / 180; return (50 + r * Math.cos(t)).toFixed(1) + ' ' + (60 + r * Math.sin(t)).toFixed(1); }, d = '';
    for (var i = 0; i <= 8; i++) d += 'M' + at(i / 8, 44) + 'L' + at(i / 8, i % 2 ? 40 : 37);
    return '<span class="ws-nd" aria-hidden="true"><svg viewBox="0 0 100 62"><path class="nf" d="M4 62V20Q50 -8 96 20V62Z"/><path class="ns" d="M' + at(0, 44) + 'A44 44 0 0 1 ' + at(1, 44) + '"/><path class="nt" d="' + d + '"/><path class="na" d="M' + at(0.25, 49) + 'L' + at(0.25, 36) + '"/><g class="nn"><path d="M50 60V19"/></g><circle class="nh" cx="50" cy="60" r="5"/></svg></span>';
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
    if (ui.probe && ui.probe.music) return Snd.recipe(ui.probe.y, 0, null, 0);   // with the probe on a wire of the music's: that wire's wave alone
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
  function endListen() { var sc = document.querySelector('#ws-hud .ws-scope'); if (sc) { sc.classList.remove('playing'); sc.querySelector('.ws-sc-t').textContent = ui && ui.probe && ui.probe.music ? 'Listen here' : 'Listen'; } }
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
    }).join('') + '</div><select class="ws-ovsel" id="ws-ovsel" aria-label="Show on the board">' + OVERLAYS.map(function (o) { return '<option value="' + o[0] + '"' + ((ui.overlay || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
  }
  function setOverlay(kind, viaKey) {
    ui.overlay = kind; maps(); renderLens(); renderWorld();
    var o = OVERLAYS.filter(function (x) { return x[0] === kind; })[0];
    say(kind ? 'Showing ' + o[1].toLowerCase() + ' on every part.' : 'Showing the parts.');
    if (viaKey === false) { var b = document.querySelector('#ws-lens [data-ov="' + kind + '"]'); if (b) b.focus({ preventScroll: true }); }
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

  // ------------------------------------------------------------------ the engineer's report, in a drawer at the side
  function openDrawer(on) {
    var d = $('ws-drawer'); if (!d) return; ui.drawer = !!on; d.hidden = !on; main.classList.toggle('drawn', !!on);
    var b = main.querySelector('[data-act="report"]'); if (b) b.setAttribute('aria-expanded', String(!!on));
    if (on) { d.scrollTop = 0; var c = d.querySelector('[data-act="close-report"]'); if (c) c.focus({ preventScroll: true }); } else if (b && document.activeElement && (d.contains(document.activeElement) || document.activeElement === document.body)) b.focus({ preventScroll: true });
  }
  function renderReport() {
    var rep = ui.report || [], el = $('ws-rep');
    el.innerHTML = '<h2>Engineer\'s report</h2>' + (rep.length ? '<ul class="ws-items">' + rep.map(function (x) {
      return '<li class="' + x.level + '" data-level="' + x.level + '"><button type="button" data-go="' + esc(x.key) + '"><span class="ws-lv">' + (x.level === 'block' ? 'To do' : 'Note') + '</span><span>' + esc(x.text) + '</span></button></li>';
    }).join('') + '</ul>' : '<p class="calm">Nothing to fix and nothing to note.</p>') + onChassis();
  }
  // the build as a thing (the 3D bench): how big, how much wire, how many joints; and a builder's notes on where things stand
  function onChassis() {
    var a = b3 && b3.on() ? b3.about() : null, z = a && a.sheet; if (!z || z.parts < 6) return '';
    return '<h2>On the chassis</h2><div class="stats">' + App.stat(z.w + ' × ' + z.d, 'mm', (z.supply ? 'the amplifier\'s ' : 'the ') + (z.wall ? 'case, ' + z.wall + ' mm high' : 'deck')) + (z.supply ? App.stat(z.supply.w + ' × ' + z.supply.d, 'mm', 'the supply\'s, joined by ' + z.supply.wires + ' wires') : '') + App.stat(String(z.parts), '', 'parts, for ' + (S.rec.channels === 1 ? 'one channel' : 'both channels')) + App.stat(f(z.wire_m, 1), 'm', 'of wire') + App.stat(String(z.joints), '', 'joints to solder') + '</div>' +
      (z.grid ? '<p class="note">The longest lead to a grid is ' + Math.round(z.grid.mm) + ' mm: ' + esc(low(z.grid.words)) + '. A grid lead picks up whatever is near it, so short is good.</p>' : '') +
      (a.notes.length ? '<ul class="ws-items">' + a.notes.map(function (n) { return '<li class="note" data-level="note"><button type="button" data-b3show="' + esc(n.ids.join(',')) + '"><span class="ws-lv">Note</span><span>' + esc(n.text) + '</span></button></li>'; }).join('') + '</ul>' : '<p class="calm">Nothing stands too near the heat or the mains transformer.</p>');
  }
  function lastStageKey() { var ps = Bd.project(S.rec, cat).filter(function (p) { return p.kind === 'stage'; }); return ps.length ? ps[ps.length - 1].key : 'source'; }
  // scroll the world sideways so a plot sits in the middle of it (on a phone; a desktop shows the whole board)
  function centre(key, smooth) {
    var world = $('ws-world'), el = world && world.querySelector('.ws-plot[data-key="' + key + '"]');
    if (!el || world.scrollWidth <= world.clientWidth + 1) return;
    var w = world.getBoundingClientRect(), r = el.getBoundingClientRect();
    world.scrollTo({ left: world.scrollLeft + (r.left + r.width / 2) - (w.left + w.width / 2), behavior: smooth && !K.reduced ? 'smooth' : 'auto' });
  }
  // bring a plot into view and point at it
  function go(key) {
    var el = document.querySelector('#ws-world .ws-plot[data-key="' + key + '"]') || (/^feed/.test(key) && document.querySelector('#ws-world .ws-plot[data-key="bplus"]'));
    if (!el) return;
    if (ui.drawer) openDrawer(false);
    if (ui.result) showResult(false);
    reveal(el);
    var sk = el.querySelector('.ws-sock');
    if (sk && !ui.live) { ui.target = { key: sk.getAttribute('data-key'), stud: sk.getAttribute('data-stud') }; ui.sel = null; ui.hand = null; ui.focus = sk.id; renderWorld(); renderCard(); renderTray(); el = document.querySelector('#ws-world .ws-plot[data-key="' + el.getAttribute('data-key') + '"]') || el; }
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    var t = el.querySelector('.ws-sock, .ws-brick'); if (t) t.focus({ preventScroll: true });
  }
  function showFix() {
    var ev = ui.live && (ui.live.events || [])[0]; if (!ev) return;
    var fx = fixFor(ev), p = plotOf(fx.key), n = -1; if (p) p.bricks.forEach(function (b, i) { if (n < 0 && (fx.ref ? b.slot === fx.ref : !fx.type || b.type === fx.type)) n = i; });
    if (p && n >= 0 && fieldsFor({ p: p, b: p.bricks[n] }).length) select(fx.key, n, false); else go(p ? fx.key : ev.key);
  }

  // ------------------------------------------------------------------ edits
  function commit(rec, coalesce) {
    var now = Date.now(), co = coalesce && S.last && S.last.key === coalesce && now - S.last.t < 1200;
    if (!co) { S.past.push(S.rec); if (S.past.length > 200) S.past.shift(); }
    S.future = []; S.rec = rec; S.last = coalesce ? { key: coalesce, t: now } : null;
    ui.hintAt = null; ui.link = null; ui.placed = null; ui.nudge = ''; ui.broke = ui.twin = false; if (ui.result) showResult(false);
    save();
    ui.report = Bd.report(S.rec, cat);
    relive();
    // the third star won while it plays (a part turned or swapped): a breath, then the card
    if (ui.live && ui.score && ui.score.n === 3 && ui.score.was < 3) setTimeout(function () { if (!ruling && ui.live && ui.score && ui.score.n === 3) showResult(true); }, 900);
    if (ui.sel && !brickAt(ui.sel)) ui.sel = null;
  }
  function pick(bk, viaKey, own) {
    var b = brickBy(bk); if (!b) return;
    if (b.sim === false) { say(b.label + ': not yet. ' + (b.more || (b.why ? K.cap(b.why) + '.' : 'The simulator cannot run it.'))); return; }
    if (ui.target && fitsTarget(b)) { var tg = ui.target; ui.target = null; ui.viaKey = viaKey; place(tg.key, tg.stud, b); return; }
    if (ui.hand && ui.hand.key === bk) { cancelHand(viaKey); return; }
    ui.hand = JSON.parse(JSON.stringify(b)); ui.sel = null; ui.target = null; ui.viaKey = viaKey; ui.turned = null;
    if (own) { if (own.v) ui.hand.v = Object.assign({}, ui.hand.v, own.v); if (own.rating != null) ui.hand.rating = own.rating; }
    renderWorld(); renderCard(); renderTray();
    var lit = litList(), fc = V.trayFace(b, cat), sug = document.querySelector('#ws-world .lit.sug') || suggest(lit);
    say('Holding ' + fc.name + '. ' + (lit.length ? lit.length + (lit.length === 1 ? ' place takes' : ' places take') + ' it.' + (viaKey ? ' Arrow keys move between them, Enter places, Escape puts it back.' : '') : 'Nothing on this board takes it yet.'));
    if (sug) { reveal(sug); if (viaKey) sug.focus({ preventScroll: true }); }
  }
  // the lit place to try first: the one the hint speaks of, then the ones after it; one the build still needs; then where the part completes a recipe one part short; then a
  // place by the last part put down; then an empty place before one that already holds something; then reading order
  function suggest(lit) {
    var on = function (el, c) { var p = el.closest('.ws-plot'); return !!p && p.classList.contains(c); }, near = S.lastKey ? S.lastKey.replace(/^[a-z-]+/, '') : null;
    var steps = blocksOf().map(function (x) { return x.step; }).filter(Boolean).map(function (s) { return s.key + '.' + s.stud; });
    var score = function (el) {
      var p = el.closest('.ws-plot'), k = p ? p.getAttribute('data-key') : '', st = /\d+$/.exec(k), next = steps.indexOf(k + '.' + el.getAttribute('data-stud'));
      return (next >= 0 ? 900 - 30 * next : 0) + (on(el, 'blocked') ? 8 : 0) + (el.classList.contains('need') ? 4 : 0) + (near && st && st[0] === near ? 2 : 0) + (p && !p.querySelector('.ws-brick') ? 1 : 0);
    };
    return lit.map(function (el, i) { return { el: el, v: score(el), i: i }; }).sort(function (a, b) { return b.v - a.v || a.i - b.i; }).map(function (x) { return x.el; })[0] || null;
  }
  // bring a place into view by moving the board sideways; nothing else moves
  function reveal(el, now) {
    var world = $('ws-world'); if (!el || !world) return;
    var wr = world.getBoundingClientRect(), r = el.getBoundingClientRect(), pad = Math.min(70, wr.width * 0.12);
    if (r.left < wr.left + pad || r.right > wr.right - pad) world.scrollTo({ left: world.scrollLeft + (r.left + r.width / 2) - (wr.left + wr.width / 2), behavior: K.reduced || now ? 'auto' : 'smooth' });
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
    var first = b.type === 'valve' && S.rec.channels !== 1 && !(S.rec.stages || []).some(function (x) { return x && x.tube; });
    commit(r.rec); S.lastKey = key; blip('click'); ui.twin = first && !!b3;
    ui.hand = null; ui.target = null;
    var sel = findPlaced(key, stud, b, before);
    ui.sel = null; ui.fresh = sel; ui.placed = sel; ui.focus = sel ? 'ws-b-' + sel.key + '-' + sel.n : null;
    renderAll();
    if (sel) reveal($('ws-b-' + sel.key + '-' + sel.n));
    var p = sel ? plotOf(sel.key) : plotOf(key), fc = V.trayFace(b, cat);
    var made = p && (p.module ? ' ' + p.label + ' is now ' + article(cat.reg[p.module].short || cat.reg[p.module].name) + '.' : p.draft ? ' ' + ((blocksOf().filter(function (x) { return x.key === p.key; })[0] || {}).text || p.label + ' is not finished.') : '');
    say('Placed ' + fc.name + ' on ' + (p ? p.label : key) + '.' + (made || ''));
  }
  function article(s) { s = String(s); return (/^[aeiou]/i.test(s) && !/^(one|use)/i.test(s) ? 'an ' : 'a ') + s.charAt(0).toLowerCase() + s.slice(1); }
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
    if (ui.whole1) wholeBoard(false, key);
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
    var v = stepValue(q.def, x.b.v[q.id], dir, decade), d0 = q.def; if (v != null && !decade && !d0.choices && !d0.step && (d0.series || /^(Ω|µF|H)$/.test(d0.unit) || d0.scale === 'log')) v = stepValue(d0, v, dir);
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
    if (tb) { if (Date.now() < swallowUntil) return; if (ui.whole1) wholeBoard(false); rove(tb); pick(tb.getAttribute('data-bk'), viaKey); return; }
    var ab = an && t.closest('[data-an]'); if (ab) { an.press(ab); return; }
    var pb = plan && t.closest('[data-plan], [data-pstep], [data-kit]');
    if (pb) { if (ui.shelf !== 'plan') { ui.shelf = 'plan'; ui.hand = ui.target = null; renderCard(); renderTray(); } plan.press(pb); return; }
    var tab = t.closest('#ws-shelves [data-shelf]');
    if (tab) { ui.shelf = tab.getAttribute('data-shelf'); if (folded()) setFold(false); renderTray(); renderCoach(); var tb1 = $('ws-tab-' + ui.shelf) || document.querySelector('.ws-chips .on, .ws-allp'); if (tb1) tb1.focus({ preventScroll: true }); return; }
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
    var ov = t.closest('#ws-lens [data-ov]');
    if (ov) { setOverlay(ov.getAttribute('data-ov'), viaKey ? false : null); return; }
    var hd = t.closest('[data-hand]');
    // handed over with the values this build wants, where the plan can say
    if (hd) { ui.target = null; ui.hand = null; var hb = brickBy(hd.getAttribute('data-hand')), hs = (blocksOf()[0] || {}).step; pick(hd.getAttribute('data-hand'), viaKey, hb && hs && planned() ? GP.wants(S.rec, env, cat, hs.key, hs.stud, hb.type) : null); return; }
    var pk = t.closest('[data-pick]');
    if (pk) { pick(pk.getAttribute('data-pick'), viaKey); return; }
    if (t.closest('[data-fix]')) { showFix(); return; }
    var sh3 = t.closest('[data-b3show]');
    if (sh3 && b3) { openDrawer(false); b3.show(sh3.getAttribute('data-b3show').split(',')); return; }
    var go1 = t.closest('[data-go]');
    if (go1) { go(go1.getAttribute('data-go')); return; }
    var act = t.closest('[data-act]');
    if (act) {
      var a = act.getAttribute('data-act');
      if (a === 'cancel') cancelHand(viaKey);
      else if (a === 'report') openDrawer(!ui.drawer);
      else if (a === 'whole') wholeBoard(!ui.whole1);
      else if (a === 'close-report') openDrawer(false);
      else if (a === 'sound') toggleSound();
      else if (a === 'result') showResult(true);
      else if (a === 'close-result') { showResult(false); $('ws-on').focus({ preventScroll: true }); }
      else if (a === 'done') deselect(viaKey);
      else if (a === 'tune' && ui.placed) { select(ui.placed.key, ui.placed.n, viaKey); ui.placed = null; }
      else if (a === 'untarget') { ui.target = null; renderWorld(); renderCard(); renderTray(); }
      else if (a === 'remove') removeSel();
      else if (a === 'more') { ui.more = true; openDrawer(true); var o = $('ws-more'); if (o) o.open = true; }
      else if (/^an-/.test(a)) analyse(a.slice(3));
      else if (a === 'fold') toggleFold();
      else if (a === 'shelves') { ui.shelf = 'valves'; renderTray(); renderCoach(); var tv = $('ws-tab-valves'); if (tv) tv.focus({ preventScroll: true }); }
      else if (a === 'undo-on') { undo(); if (!ui.live && !blocksOf().length) toggleOn(); }
      else if (a === 'bench-3d') { Wb.choose(false); bench3(true); }
      else if (a === 'bench-flat') { Wb.choose(true); bench3(false); renderWorld(); }
      else if (/^b3-/.test(a) && b3) { b3.act(a.slice(3)); renderCard(); }
      else if (a === 'replay' && ui.live && !ui.live.error) { openDrawer(false); showResult(false); clearHud(); renderHud(); powerUp(true); say('Switching on again.'); }
      else if (a === 'retry') retry();
      else if (a === 'free') freeBuild();
      else if (a === 'keep') keepIt();
      else if (a === 'share') share();
      else if (a === 'copy') copyLink();
      else if (a === 'stars') showResult(true);
      else if (a === 'listen') listen(false);
      else if (a === 'listen-raised') listen(true);
      return;
    }
    var st = t.closest('[data-step]');
    if (st) {
      var dir = st.getAttribute('data-step'), fid = st.getAttribute('data-f');
      if (heldFor) { heldFor = 0; return; } stepSel(+dir, ev.shiftKey, fid);
      // the card was drawn again: keep the focus on the same button, so it can be pressed again
      var again = main.querySelector('#ws-card [data-step="' + dir + '"][data-f="' + fid + '"]'); if (again) again.focus({ preventScroll: true });
      return;
    }
    if (t.closest('#ws-snd')) return toggleSound();
    if (t.closest('#ws-undo')) return undo();
    if (t.closest('#ws-redo')) return redo();
    if (t.closest('#ws-on')) return toggleOn();
    if (t.closest('#ws-hint')) return hint();
  }
  // a part pointed at in the bin with a place picked, or a glowing place pointed at with a part in hand: what it would do
  function onHover(ev) {
    var kt = plan && ev.target.closest && ev.target.closest('[data-kit]'); if (kt && ev.pointerType !== 'touch' && plan.hover(kt.getAttribute('data-kit')) && b3) b3.sync();   // its parts, in light
    var t = ev.target, tb = t.closest && t.closest('#ws-row .ws-tb'), sk = t.closest && t.closest('#ws-world .ws-sock.lit, #ws-world .ws-brick.lit');
    if (tb && ui.target) { var b = brickBy(tb.getAttribute('data-bk')); if (b && fitsTarget(b)) whatIf(ui.target.key, ui.target.stud, b); else hideIf(); }
    else if (sk && ui.hand && !drag) whatIf(sk.getAttribute('data-key'), sk.getAttribute('data-stud'), ui.hand);
  }
  function onChange(ev) { if (plan && ev.target.hasAttribute && ev.target.hasAttribute('data-ask')) { ui.askFocus = true; plan.ask(ev.target.value); return; } if (plan && ev.target.hasAttribute && ev.target.hasAttribute('data-turns')) { plan.turns(ev.target.value); return; } if (plan && ev.target.hasAttribute && ev.target.hasAttribute('data-way')) { plan.into(ev.target.value); return; }
    if (ev.target.classList && ev.target.classList.contains('ws-rule')) return;
    if (ev.target.id === 'ws-ovsel') { setOverlay(ev.target.value); return; }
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
    var v = t.tagName === 'SELECT' ? (t.value === '' ? null : d.choices[+t.value]) : parseValue(t.value, d);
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
    Array.prototype.forEach.call(row.querySelectorAll('.ws-tb, .ws-kit'), function (b) { b.tabIndex = b === el ? 0 : -1; });
  }
  function onKey(ev) {
    if (!main || !document.getElementById('ws-world')) return;
    var t = ev.target, typing = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName), mod = ev.ctrlKey || ev.metaKey, k = ev.key;
    if (mod && (k === 'z' || k === 'Z' || k === 'y')) { if (typing && t.tagName !== 'SELECT') return; ev.preventDefault(); if (k === 'y' || ev.shiftKey) redo(); else undo(); return; }
    if (typing) { if (k === 'Escape') { t.blur(); deselect(true); } else if (k === 'Enter' && t.tagName === 'INPUT') { ev.preventDefault(); onChange({ target: t }); } return; }
    if (mod || ev.altKey) return;
    if (b3 && b3.filming()) { if (k !== 'Tab' && k !== 'Shift') { if (!(t.closest && t.closest('.b3-skip'))) ev.preventDefault(); b3.act('cut'); } return; }
    if (k === 'Escape') {
      if (ui.result) { ev.preventDefault(); showResult(false); return; }
      if (ui.drawer) { ev.preventDefault(); openDrawer(false); return; }
      if (ui.hand) { ev.preventDefault(); cancelHand(true); }
      else if (ui.sel || ui.target) { ev.preventDefault(); deselect(true); }
      else if (t.closest && t.closest('#ws-an')) { ev.preventDefault(); stowAn(true); var mo = document.querySelector('.ws-mo'); if (mo) mo.focus(); }
      // from a part just put down, back to the bin for the next one
      else if (t.closest && t.closest('#ws-world')) { ev.preventDefault(); var bin = document.querySelector('#ws-row [tabindex="0"]'); if (bin) bin.focus(); }
      return;
    }
    var row = t.closest && t.closest('#ws-row');
    if (!row) typed.s = '';
    if (row) {
      var bs = Array.prototype.slice.call(row.querySelectorAll('.ws-tb, .ws-kit')), i = bs.indexOf(t), j = -1;
      if (k === 'ArrowRight' || k === 'ArrowDown') j = Math.min(bs.length - 1, i + 1);
      else if (k === 'ArrowLeft' || k === 'ArrowUp') j = Math.max(0, i - 1);
      else if (k === 'Home') j = 0; else if (k === 'End') j = bs.length - 1;
      else if (k.length === 1 && /\S/.test(k)) {
        // type-ahead: the letters typed within 0.7 s spell the start of a brick's name; no match starts again from this letter
        var now = Date.now(), ch = k.toLowerCase(), cont = now - typed.t < 700 && typed.s;
        var labels = bs.map(function (b) { return (b.querySelector('.ws-tn, .ws-kt b') || b).textContent.toLowerCase(); });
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
      var ids = shelves().map(function (s) { return s.id; }).filter(function (id) { return id !== 'plan' || wide(); }), at = ids.indexOf(ui.shelf);   // where the plan takes the whole row it is opened by a press, not passed through
      at = k === 'Home' ? 0 : k === 'End' ? ids.length - 1 : (at + (k === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
      ui.shelf = ids[at]; renderTray(); renderCoach(); $('ws-tab-' + ui.shelf).focus(); return;
    }
    if (ui.hand && /^Arrow/.test(k) && t.closest && t.closest('#ws-world')) { ev.preventDefault(); moveLit(k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1); return; }
    if (ui.sel && (k === 'Delete' || k === 'Backspace')) { ev.preventDefault(); removeSel(); return; }
    // the 3D bench: U turns it over, X sees through the deck; a picked part moves by the arrows, G turns it, B sends it to the other side
    if (b3 && b3.on() && !(t.closest && t.closest('#ws-row, #ws-shelves'))) {
      var bk3 = { u: 'turn', x: 'see', g: 'spin', b: 'side' }[k.toLowerCase()] || (ui.sel && !ui.hand ? { ArrowLeft: 'nudge-left', ArrowRight: 'nudge-right', ArrowUp: 'nudge-up', ArrowDown: 'nudge-down' }[k] : null);
      if (bk3) { ev.preventDefault(); b3.act(bk3); if (/spin|side|nudge/.test(bk3)) renderCard(); return; }
    }
    if (ui.sel && (k === '+' || k === '=' || k === 'PageUp')) { ev.preventDefault(); stepSel(1, k === 'PageUp' && ev.shiftKey); return; }
    if (ui.sel && (k === '-' || k === '_' || k === 'PageDown')) { ev.preventDefault(); stepSel(-1, k === 'PageDown' && ev.shiftKey); return; }
    if ((k === 'p' || k === 'P') && !(t.closest && t.closest('#ws-row'))) { ev.preventDefault(); toggleOn(); return; }
    if ((k === 'r' || k === 'R') && !(t.closest && t.closest('#ws-row'))) { ev.preventDefault(); openDrawer(!ui.drawer); return; }
    if ((k === 't' || k === 'T') && !(t.closest && t.closest('#ws-row')) && root.innerWidth > 620) { ev.preventDefault(); toggleFold(); return; }
    if ((k === 'a' || k === 'A') && ui.live && !ui.live.error && An) { ev.preventDefault(); if (an && !$('ws-an').hidden) stowAn(true); else analyse(); return; }
    if ((k === 'l' || k === 'L') && ui.live && !ui.live.error && !(t.closest && t.closest('#ws-row'))) { ev.preventDefault(); listen(ev.shiftKey); return; }
    if ((k === 'o' || k === 'O') && ui.live && !ui.live.error) {
      ev.preventDefault();
      var ids = OVERLAYS.map(function (o) { return o[0]; });
      setOverlay(ids[(ids.indexOf(ui.overlay || '') + (ev.shiftKey ? ids.length - 1 : 1)) % ids.length]);
    }
  }

  // ------------------------------------------------------------------ input: drag (a mouse after 6 px; a finger after a long press)
  // a value's button held down goes on stepping, a little faster than one can press
  var held = 0, heldFor = 0;
  function holdStep(st) {
    var dir = +st.getAttribute('data-step'), fid = st.getAttribute('data-f'); letGo(); heldFor = 0;
    held = setTimeout(function again() { heldFor++; stepSel(dir, false, fid); held = setTimeout(again, 120); }, 420);
  }
  function letGo() { clearTimeout(held); held = 0; if (heldFor) setTimeout(function () { heldFor = 0; }, 60); }
  function onDown(ev) {
    var sb = ev.button === 0 && ev.target.closest && ev.target.closest('[data-step]'); if (sb) { holdStep(sb); return; }
    var tb = ev.target.closest && ev.target.closest('.ws-tb');
    if (!tb || ev.button > 0 || tb.getAttribute('aria-disabled') === 'true') return;
    drag = { bk: tb.getAttribute('data-bk'), x: ev.clientX, y: ev.clientY, id: ev.pointerId, touch: ev.pointerType === 'touch', on: false, el: tb, timer: 0, ghost: null, over: null };
    if (drag.touch) drag.timer = setTimeout(function () { if (drag && !drag.on) begin(drag.x, drag.y); }, 350);
  }
  function begin(x, y) {
    drag.on = true;
    var b = brickBy(drag.bk); if (!b) { endDrag(); return; }
    if (!ui.hand || ui.hand.key !== drag.bk) { ui.hand = JSON.parse(JSON.stringify(b)); ui.sel = null; ui.target = null; renderWorld(); renderCard(); renderTray(); }
    var g = document.createElement('div');
    g.className = 'ws-ghost'; g.setAttribute('aria-hidden', 'true');
    var art = Art.sprite(b, cat, { supply: true }); drag.w = art.w * kNow; drag.h = art.h * kNow;
    g.innerHTML = art.html; g.style.setProperty('--k', kNow.toFixed(3)); g.style.width = drag.w + 'px'; g.style.height = drag.h + 'px';
    document.body.appendChild(g); drag.ghost = g; moveGhost(x, y);
    document.body.classList.add('ws-dragging');
  }
  // the part follows the pointer, and jumps home when it is over a place that takes it
  function moveGhost(x, y) {
    if (!drag || !drag.ghost) return; var o = drag.over, r = o && !(b3 && b3.on()) && o.getBoundingClientRect();
    var gx = r ? r.left + r.width / 2 - drag.w / 2 : x - drag.w / 2, gy = r ? r.bottom - 6 * kNow - drag.h : y - drag.h * 0.72;
    drag.ghost.style.transform = 'translate(' + Math.round(gx) + 'px,' + Math.round(gy) + 'px)';
  }
  function targetAt(x, y) {
    if (b3 && b3.on()) { var w = $('ws-stage').getBoundingClientRect(); return x > w.left && x < w.right && y > w.top && y < w.bottom ? b3.litAt(x, y) : null; }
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
    edgeScroll(ev.clientX, ev.clientY);
    var t = targetAt(ev.clientX, ev.clientY);
    if (drag.over !== t) {
      if (drag.over) drag.over.classList.remove('over');
      if (t) { t.classList.add('over'); whatIf(t.getAttribute('data-key'), t.getAttribute('data-stud'), ui.hand); } else hideIf();
      if (drag.ghost) { drag.ghost.classList.toggle('home', !!t); drag.ghost.classList.toggle('in3d', !!t && !!b3); }
    }
    drag.over = t; moveGhost(ev.clientX, ev.clientY);
  }
  // dragging near an edge of the world scrolls it
  function edgeScroll(x, y) {
    var world = $('ws-world'), r = world && world.getBoundingClientRect();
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
    var sh = shelf(), sv = S && !played(S.mode) ? S : (sorted(), load()), nx = nextMission(sh), at = nx ? missionAt(nx.id) : null; if (sv && ( !(sv.rec.stages || []).some(function (s) { return s.tube; }))) sv = null;
    return { save: sv ? { rec: sv.rec, name: sv.rec.name || 'your build' } : null, valves: valveRow(8), missions: missionList(sh), starts: startList(), saved: !!sv, next: nx ? { id: nx.id, name: nx.name, n: at ? at.n : 1 } : null };
  }
  App.workshop = { b3: function () { return b3; }, plan: function () { return plan; }, front: front, heard: function () { return heard; }, state: function () { return S; }, live: function () { return ui ? ui.live : null; }, run: function () { return S ? run(S.rec) : null; }, catalogue: catalogue, parseValue: parseValue, stepValue: stepValue };
})(typeof self !== 'undefined' ? self : this);
