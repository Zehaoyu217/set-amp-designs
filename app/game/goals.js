/* SET amp designs: the Workshop's goals (GAME.md phase G4, sections 4, 15, 16 and 22).
   A goal is a rule on one figure of a switched-on build: the bench's own (power, vout, thd, gain, zout, lf, hf, hum,
   noise, heat, highest) or the build's (damping, spl at the ear, reach at full volume from the source, parts, plate and
   worst as shares of a rating, fails, near). A star is a list of rules, and every star also asks that nothing fails;
   stars count from the first, and a hint caps them at two.
     Missions come from data/game/missions.json: a kind, a load and a source, a start board and a reference build written
   as moves, a bag of bricks for the tray, three stars. A set is a library design: rebuilt from its own bricks on an
   empty board, the bench's figures for the design itself, worked out from its parts, are par.
     run(rec, env, cat, level)       switch on as the Workshop does: { sp, stress, e, events, anchored, level } or { error }
     figures(run, rec, cat)          { power, thd, ... } of one run, or null
     stars(def, figs, hinted)        { n, rows: [{ words, ok, rules: [{ rule, have, ok, words, now }] }] }
     hintFor(rule, rec, cat, run)    { key, stud, words }: the plot and stud that move the figure
     play(rec, cat, moves)           apply moves: [key, stud, brick key, change], ["~", key, "stud:type", change], ["-", key, "stud:type"]
     startOf / referenceOf(mission)  the mission's boards; bagOf(mission) and setBag(design) the trays
     setStart / setStars             a set's empty board and its stars from par
     pack / unpack                   a build in a link: its changes against the board its mode starts from
   In the browser window.GameGoals (after board.js and events.js); in Node require('./goals.js'). Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../work.js'), require('./board.js'), require('./events.js'));
  else root.GameGoals = factory(root.Work, root.Board, root.GameEvents);
})(typeof self !== 'undefined' ? self : this, function (W, Bd, Ev) {
  'use strict';

  var FORMAT = 1;
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function sig(v, n) { return Number(Number(v).toPrecision(n || 2)); }
  function levelFor(type) { return type === 'power' ? { value: 1, unit: 'W' } : type === 'headphone' ? { value: 0.2, unit: 'V' } : { value: 1, unit: 'V' }; }
  function lastValve(rec) { for (var i = (rec.stages || []).length - 1; i >= 0; i--) if (rec.stages[i].tube || rec.stages[i].socket) return i; return -1; }

  // ------------------------------------------------------------------ switching on
  function ctxOf(rec, cat, level) {
    var g = rec.game || {};
    return { plots: Bd.project(rec, cat), tubes: cat.tubes, level: level, load: cat.loads[g.load], source: cat.sources[g.source] };
  }
  /* Switch on as the Workshop does: a library design opened on the board runs at its recorded points (anchored) until a
     part on its DC path changes; anything else has its operating points worked out from the parts (E13). */
  function run(rec, env, cat, level) {
    try {
      var blocks = Bd.report(rec, cat).filter(function (x) { return x.level === 'block'; });
      if (blocks.length) return { blocked: blocks };
      var anchored = !!(rec.game && rec.game.anchored), lv = level || levelFor(rec.type);
      var sp = anchored ? { rec: rec, rows: [], anchored: true, rounds: 0, converged: true } : W.solvePoints(rec, env);
      if (sp.error) return { error: sp.error };
      var src = cat.sources[(rec.game || {}).source];
      var stress = W.stress(rec, env, sp), e = W.evaluate(sp.rec || rec, env, lv, { drawn: !anchored, sourceOhms: src && src.r_ohm });
      var events = Ev.from({ sp: sp, stress: stress, e: e }, ctxOf(rec, cat, lv));
      return { sp: sp, stress: stress, e: e, events: events, anchored: anchored, level: lv };
    } catch (err) { return { error: err.message }; }
  }

  // ------------------------------------------------------------------ figures
  // what a star can judge: the bench's figures, then the build's own
  var FIGS = ['power', 'vout', 'thd', 'h2', 'gain', 'zout', 'lf', 'hf', 'current', 'hum', 'noise', 'highest', 'heat',
              'parts', 'fails', 'near', 'worst', 'plate', 'clipped', 'spl', 'damping', 'reach'];
  function figures(L, rec, cat) {
    if (!L || L.error || L.blocked || !L.e || !L.e.res) return null;
    var e = L.e, r = e.res, f = {}, g = rec.game || {}, load = cat.loads[g.load], src = cat.sources[g.source], lv = L.level || levelFor(rec.type);
    W.figures(e).forEach(function (x) { f[x.id] = x.v; });
    if (f.vout == null && r.maxOut) f.vout = r.maxOut.vrms;
    if (f.power == null && r.maxOut) f.power = r.maxOut.p;
    f.parts = Bd.project(rec, cat).reduce(function (n, p) { return n + (p.kind === 'source' || p.kind === 'load' ? 0 : p.bricks.length); }, 0);
    f.fails = (L.events || []).filter(function (x) { return x.tier === 'fail'; }).length;
    f.near = (L.stress || []).filter(function (x) { return x.level === 'warn'; }).length;
    var rated = (L.stress || []).filter(function (x) { return x.q !== 'margin' && x.ratio != null && isFinite(x.ratio); });
    f.worst = rated.length ? Math.max.apply(null, rated.map(function (x) { return x.ratio; })) : null;
    var plates = rated.filter(function (x) { return x.q === 'plate'; });
    f.plate = plates.length ? Math.max.apply(null, plates.map(function (x) { return x.ratio; })) : null;
    f.clipped = !!(e.dl && e.dl.clipped);
    f.spl = Ev.humSpl(e, { load: load });
    // the load the bench drove: a library design keeps its own (a 150 Ω headphone is not the shelf's 300 Ω)
    var z = (e.chain && e.chain.load && e.chain.load.ohms) || (load && load.ohms);
    f.damping = z && f.zout ? z / f.zout : null;
    if (src && src.v_rms && r.gain != null) {
      var vin = Math.min(src.v_rms, r.maxIn && r.maxIn.vrms != null ? r.maxIn.vrms : Infinity), vo = vin * Math.abs(r.gain);
      f.reach = lv.unit === 'W' ? (z ? vo * vo / z : null) : vo;
      // past the clip the source only drives it harder: what it reaches is never more than the most before clipping
      var top = r.maxOut ? (lv.unit === 'W' ? r.maxOut.p : r.maxOut.vrms) : null;
      if (f.reach != null && top != null) f.reach = Math.min(f.reach, top);
    }
    return f;
  }

  // ------------------------------------------------------------------ words
  function watts(p) { return p == null ? '–' : p < 1 ? (p < 0.01 ? sig(p * 1000, 2) : Math.round(p * 1000)) + ' mW' : sig(p, p < 10 ? 2 : 3) + ' W'; }
  function volts(v) { return Math.abs(v) < 1 ? sig(v * 1000, 2) + ' mV' : sig(v, 3) + ' V'; }
  function micro(v) { return v == null ? '–' : v < 1e-6 ? sig(v * 1e9, 2) + ' nV' : v < 1e-3 ? sig(v * 1e6, 2) + ' µV' : sig(v * 1e3, 2) + ' mV'; }
  function pct(x) { var p = 100 * x; return (p < 0.1 ? sig(p, 1) : p < 1 ? sig(p, 2) : sig(p, 2)) + ' %'; }
  function hz(v) { return v >= 1000 ? sig(v / 1000, 2) + ' kHz' : sig(v, 2) + ' Hz'; }
  function ohms(v) { return v >= 1000 ? sig(v / 1000, 2) + ' kΩ' : sig(v, 2) + ' Ω'; }
  var FMT = {
    power: watts, vout: function (v) { return sig(v, 3) + ' V rms'; }, thd: pct, gain: function (v) { return sig(v, 3) + ' dB'; }, zout: ohms,
    damping: function (v) { return String(sig(v, 2)); }, lf: hz, hf: hz, hum: micro, noise: micro, spl: function (v) { return Math.round(v) + ' dB SPL'; },
    heat: watts, highest: function (v) { return Math.round(v) + ' V'; }, parts: String, plate: function (v) { return Math.round(100 * v) + ' %'; },
    worst: function (v) { return Math.round(100 * v) + ' %'; }, fails: String, near: String, reach: null, clipped: function (v) { return v ? 'clips' : 'clean'; }
  };
  function fmt(fig, v, lv) {
    if (v == null || (typeof v === 'number' && !isFinite(v))) return '–';
    if (fig === 'reach') return lv && lv.unit === 'V' ? sig(v, 2) + ' V' : watts(v);
    return (FMT[fig] || String)(v);
  }
  function levelWords(lv) { return lv.unit === 'W' ? watts(lv.value) : lv.value + ' V out'; }
  /* A rule in words, for a star the data leaves without its own: "At least 1.2 W before it clips". */
  function ruleWords(rule, lv) {
    var v = rule.v, at = rule.op === '>=' ? 'at least ' : rule.op === '<=' ? 'under ' : '';
    switch (rule.fig) {
      case 'fails': return 'Nothing fails';
      case 'near': return 'No part near its rating';
      case 'power': return cap(at) + watts(v) + ' before it clips';
      case 'vout': return cap(at) + fmt('vout', v) + ' before it clips';
      case 'thd': return cap(at) + pct(v) + ' distortion at ' + levelWords(lv || { value: 1, unit: 'W' });
      case 'gain': return cap(at) + fmt('gain', v) + ' of gain';
      case 'zout': return 'Output impedance ' + at + ohms(v);
      case 'damping': return 'A damping factor of ' + sig(v, 2) + (rule.op === '>=' ? ' or more' : ' or less');
      case 'lf': return 'Bass down to ' + hz(v);
      case 'hf': return 'Treble up to ' + hz(v);
      case 'hum': return 'Hum ' + at + micro(v) + ' at the output';
      case 'spl': return 'Hum ' + at + Math.round(v) + ' dB SPL at the ear';
      case 'noise': return 'Filament noise ' + at + micro(v);
      case 'heat': return cap(at) + watts(v) + ' of heat';
      case 'highest': return 'No more than ' + Math.round(v) + ' V anywhere';
      case 'parts': return v + ' parts or fewer';
      case 'plate': return 'Every plate ' + at + Math.round(100 * v) + ' % of its rating';
      case 'worst': return 'Every part ' + at + Math.round(100 * v) + ' % of its rating';
      case 'reach': return fmt('reach', v, lv) + ' at full volume from the source';
      case 'clipped': return v ? 'Clips' : 'Clean at ' + levelWords(lv || { value: 1, unit: 'W' });
    }
    return rule.fig + ' ' + rule.op + ' ' + v;
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function starWords(star, lv) { return star.words || (star.all || []).map(function (r) { return r.any ? r.any.map(function (q) { return ruleWords(q, lv); }).join(', or ') : ruleWords(r, lv); }).join(', '); }

  // ------------------------------------------------------------------ stars
  function check(rule, f, lv) {
    if (rule.any) { var xs = rule.any.map(function (q) { return check(q, f, lv); }); return { rule: rule, any: xs, ok: xs.some(function (x) { return x.ok; }), words: xs.map(function (x) { return x.words; }).join(', or ') }; }
    var have = f ? f[rule.fig] : null, ok = false;
    if (have != null && !(typeof have === 'number' && isNaN(have))) ok = rule.op === '<=' ? have <= rule.v : rule.op === '>=' ? have >= rule.v : have === rule.v;
    return { rule: rule, have: have, ok: ok, words: rule.words || ruleWords(rule, lv), now: have == null ? 'not known' : 'now ' + fmt(rule.fig, have, lv) };
  }
  /* stars counted from the first; every star asks that nothing fails; a hint caps them at two */
  function stars(def, f, hinted, lv) {
    var rows = (def || []).map(function (s) {
      var rules = (s.all || []).map(function (r) { return check(r, f, lv); });
      return { words: starWords(s, lv), ok: !!f && f.fails === 0 && rules.every(function (x) { return x.ok; }), rules: rules, failed: !!f && f.fails > 0 };
    });
    var n = 0; while (n < rows.length && rows[n].ok) n++;
    var capped = !!hinted && n > 2; if (capped) n = 2;
    return { n: n, of: rows.length, rows: rows, hinted: !!hinted, capped: capped };
  }

  // one build against a mission: switch it on at the mission's level, read its figures, count its stars
  function score(mission, rec, env, cat, hinted) {
    var lv = levelOf(mission, rec), L = run(rec, env, cat, lv), f = figures(L, rec, cat);
    return { run: L, figs: f, stars: stars(mission.stars, f, hinted, lv), level: lv };
  }
  function rulesOf(star) { var out = []; (star.all || []).forEach(function (r) { if (r.any) out = out.concat(r.any); else out.push(r); }); return out; }

  // ------------------------------------------------------------------ hints: the plot and stud that move a figure
  function hintFor(rule, rec, cat, L) {
    if (rule.any) rule = rule.any[0];
    if (rule.hint) return rule.hint;
    var Lv = Math.max(0, lastValve(rec)), st = rec.stages || [], drv = Lv > 0, ev = (L && L.events) || [];
    var pf = st[Lv] && W.isPara(st[Lv].couple), iron = pf ? { key: 'couple' + Lv, stud: 'grid' } : { key: 'plate' + Lv, stud: 'plate' };   // where the output transformer stands (E25)
    var firstOf = function (tier) { return ev.filter(function (x) { return x.tier === tier; })[0]; };
    switch (rule.fig) {
      case 'fails': var f0 = firstOf('fail'); return f0 ? { key: f0.key, words: 'Start with what failed: ' + f0.words } : { key: 'stage' + Lv, words: 'Switch it on and read what fails.' };
      case 'near': var w0 = (L && L.stress || []).filter(function (x) { return x.level === 'warn'; })[0];
        return w0 ? { key: Ev.plotKey(w0.key, Bd.project(rec, cat)) || 'stage' + Lv, words: w0.words || 'A part sits close to its rating.' } : { key: 'stage' + Lv, words: 'Every part needs room under its rating.' };
      case 'plate': case 'worst': return { key: 'bias' + Lv, stud: 'cathode', words: 'The output valve\'s cathode resistor sets its current: more resistance, a cooler plate.' };
      case 'power': case 'vout': case 'clipped': return { key: 'bias' + Lv, stud: 'cathode', words: 'The output valve\'s bias and its plate load set how far it swings: a bypass capacitor on its cathode, or a transformer that suits it.' };
      case 'thd': return { key: iron.key, stud: iron.stud, words: 'The load the output valve sees sets its distortion: a higher primary impedance, less distortion.' };
      case 'damping': case 'zout': return { key: iron.key, stud: iron.stud, words: 'The output transformer\'s primary sets the load the valve sees, and the damping it gives.' };
      case 'hum': case 'spl': return { key: 'bplus', stud: 'c2', words: 'The B+ supply\'s capacitors and chokes filter the ripple: a choke filters without dropping the voltage.' };
      case 'noise': return { key: 'fil' + Lv, stud: 'board', words: 'The filament supply\'s own noise reaches the output: some regulators are quieter than others.' };
      case 'gain': case 'reach': return drv ? { key: 'bias0', stud: 'cathode', words: 'The driver sets the gain: a valve with more mu, or a bypass capacitor on its cathode.' }
                                            : { key: 'new', stud: 'valve', words: 'One stage cannot reach full power from the source: add a driver in front.' };
      case 'lf': if (pf) return { key: 'couple' + Lv, stud: 'in', words: 'The parafeed capacitor and its transformer\'s inductance set the bottom of the band: a bigger capacitor goes lower.' };
        return drv && st[0] && st[0].couple && (cat.reg[st[0].couple.use] || { model: {} }).model.kind === 'coupling-cap' ? { key: 'couple0', stud: 'in', words: 'The coupling capacitor and the cathode bypass capacitors set how low the bass goes: bigger is lower.' }
                                                     : { key: 'bias' + Lv, stud: 'cathode', words: 'The cathode bypass capacitor sets how low the bass goes: bigger is lower.' };
      case 'heat': return { key: 'bplus', words: 'The supply, the plates and the filaments make the heat.' };
      case 'highest': return { key: 'bplus', stud: 'ac', words: 'The winding sets the highest voltage, before the valves draw.' };
    }
    return { key: 'stage' + Lv, words: '' };
  }

  // ------------------------------------------------------------------ moves: missions written as play
  function brickFor(cat, key, ch) {
    var b = cat.byKey[key]; if (!b) return null;
    b = clone(b);
    if (ch) { if (ch.v) b.v = Object.assign({}, b.v || {}, ch.v); if ('rating' in ch) b.rating = ch.rating; if ('part' in ch) b.part = ch.part; if (ch.label) b.label = ch.label; }
    return b;
  }
  // the n-th brick of a plot on a stud ("cathode") or a stud and a type ("cathode:capacitor")
  function brickIndex(rec, cat, key, sel) {
    var p = Bd.plotByKey(rec, cat, key); if (!p) return -1;
    var bits = String(sel || '').split(':'), stud = bits[0], type = bits[1];
    for (var n = 0; n < p.bricks.length; n++) { var b = p.bricks[n]; if ((!stud || b.stud === stud) && (!type || b.type === type)) return n; }
    return -1;
  }
  function play(rec, cat, moves) {
    for (var i = 0; i < (moves || []).length; i++) {
      var m = moves[i], r;
      if (m[0] === '~' || m[0] === '-') {
        var n = brickIndex(rec, cat, m[1], m[2]);
        if (n < 0) return { error: 'move ' + (i + 1) + ': nothing on ' + m[1] + ' at ' + m[2] };
        r = m[0] === '~' ? Bd.change(rec, cat, m[1], n, m[3] || {}) : Bd.remove(rec, cat, m[1], n);
      } else {
        var b = brickFor(cat, m[2], m[3]); if (!b) return { error: 'move ' + (i + 1) + ': no brick ' + m[2] };
        r = Bd.put(rec, cat, m[0], m[1], b);
      }
      if (r.error) return { error: 'move ' + (i + 1) + ' (' + JSON.stringify(m) + '): ' + r.error };
      rec = r.rec;
    }
    return { rec: rec };
  }
  function startOf(mission, cat) {
    var rec = Bd.blank(mission.kind, cat, { load: mission.load, source: mission.source, name: mission.name });
    return play(rec, cat, mission.start || []);
  }
  function referenceOf(mission, cat) {
    var s = startOf(mission, cat); if (s.error) return s;
    return play(s.rec, cat, mission.reference || []);
  }
  function levelOf(mission, rec) { return mission && mission.level ? { value: mission.level.value, unit: mission.level.unit } : levelFor(rec.type); }
  /* the tray of a mission: its bag's bricks, each with its own values */
  function bagOf(mission, cat) {
    return (mission.bag || []).map(function (x, i) {
      var b = brickFor(cat, x.brick, x); if (!b) return null;
      b.bag = 'm' + i; b.base = x.brick; if (x.job) b.job = x.job;
      return b;
    }).filter(Boolean);
  }

  /* Where a mission's part belongs, by the job the bag gives it: a cathode resistor on a cathode, whichever valve's. The
     places of its job are the ones that glow for it; a part with no job goes wherever it fits. */
  var JOBS = { 'Cathode resistor': 'bias.cathode', 'Cathode capacitor': 'bias.cathode', 'Plate resistor': 'plate.plate', 'Plate choke': 'plate.plate', 'Output transformer': 'plate.plate', 'Current source': 'plate.', 'Grid leak': 'couple.grid', 'Coupling capacitor': 'couple.in', 'Filter capacitor': 'bplus.c', 'Filter resistor': 'bplus.s', 'Filter choke': 'bplus.s', 'Heater supply': 'heater.', 'Filament supply': 'fil.' };
  function belongs(b, key, stud) { var j = b && b.job && JOBS[b.job]; return !j || (String(key).replace(/\d+$/, '') + '.' + stud).indexOf(j) === 0; }

  // ------------------------------------------------------------------ sets: a library design, rebuilt from its bricks
  function kindOf(rec) { return rec.type === 'preamp' ? 'line' : rec.type === 'headphone' ? 'headphone' : 'speaker'; }
  /* a set's empty board: the designer's own load (a 100 kΩ attenuator, not the nearest on the shelf), and an input the
     article only describes in words, which no brick can stand for */
  function setStart(design, cat) {
    var o = Bd.open(clone(design), cat), g = o.game || {};
    var b = Bd.blank(kindOf(o), cat, { load: g.load, source: g.source, name: design.name });
    if (o.load) b.load = clone(o.load);
    if (o.channels) b.channels = o.channels;
    if (o.input && !o.input.use) b.input = clone(o.input);
    return b;
  }
  // a brick on a design's board as the tray holds it: valves, named parts and boards by their own keys, generic parts
  // with the design's values; the designer's rating, or none where the designer states none (a set is judged as its design is)
  function bagBrick(b, cat, st) {
    var key = b.type === 'valve' ? 'valve:' + b.tube : b.type === 'board' ? 'board:' + b.module : b.part && cat.byKey['part:' + b.part] ? (cat.byKey['part:' + b.part].type === b.type || !cat.byKey['part:' + b.part + ':' + b.type] ? 'part:' + b.part : 'part:' + b.part + ':' + b.type)
            : b.type === 'rectifier' ? (cat.byKey['rect:' + (b.v && b.v.part)] ? 'rect:' + b.v.part : 'rect:si') : b.type;
    var base = cat.byKey[key]; if (!base) return null;
    var x = clone(base);
    if (b.v && b.type !== 'valve') x.v = Object.assign({}, x.v || {}, b.v);
    // a designer's own transformer, unnamed in the parts bank: its ratio and copper as recorded, not the shelf's generic ones
    if (b.type === 'output-transformer' && !b.part && b.v && b.v.ratio != null && b.v.zp_ohm == null) { x.v = clone(b.v); delete x.generic; }
    if (b.type !== 'valve' && b.type !== 'board') x.rating = b.rating != null ? b.rating : null;
    if (b.part) x.part = b.part;
    if (b.stated) { x.stated = true; x.label = 'Stated rail'; }
    if (b.type === 'valve' && b.units > 1) x.units = b.units;   // E17: n units in parallel, as the design has them
    // a valve whose sheet gives no point to rest at (the 3B7's rows are all at 0 V on the grid) is seated at its designer's
    if (b.type === 'valve' && x.sim === false && st && st.va_v != null && st.ia_mA != null) { x.sim = true; x.why = null; x.more = null; x.point = { va: st.va_v, ia_mA: st.ia_mA }; }
    // which end of its filament the designer grounds, where the record says: fixed bias is set against it (Work's endShift)
    if (b.type === 'valve' && st && st.filament && st.filament.return) x.ret = st.filament.return;
    x.base = key;
    return x;
  }
  /* every brick the design has, one of each kind and value */
  function setBag(design, cat) {
    var o = Bd.open(clone(design), cat), out = [], seen = {};
    Bd.project(o, cat).forEach(function (p) {
      if (p.kind === 'source' || p.kind === 'load') return;
      p.bricks.forEach(function (b) {
        var x = bagBrick(b, cat, p.kind === 'stage' ? o.stages[p.stage] : null); if (!x) return;
        var id = x.base + JSON.stringify(x.v || {}) + (x.rating != null ? '@' + x.rating : '') + (x.stated ? 's' : '') + (x.units > 1 ? 'x' + x.units : '');
        if (seen[id]) return; seen[id] = true;
        x.bag = 's' + out.length;
        out.push(x);
      });
    });
    return out;
  }
  /* the designer's build, placed from the bag on the set's empty board as a player would: the output valve, the valves
     in front of it, the followers, then every other plot. It is what a set's three stars are checked against. */
  function setReference(design, cat) {
    var o = Bd.open(clone(design), cat), plots = Bd.project(o, cat), rec = setStart(design, cat), errs = [];
    function put(key, stud, b, st) {
      var x = bagBrick(b, cat, st); if (!x) { errs.push(key + ': no brick for ' + (b.module || b.tube || b.type)); return; }
      var r = Bd.put(rec, cat, key, stud, x); if (r.error) errs.push(key + ': ' + r.error); else rec = r.rec;
    }
    var valves = plots.filter(function (p) { return p.kind === 'stage'; }).sort(function (a, b) { return b.stage - a.stage; });
    valves.concat(plots.filter(function (p) { return p.kind === 'follower'; })).forEach(function (p, k) {
      p.bricks.forEach(function (b) { put(k === 0 ? 'stage0' : 'new', 'valve', b, p.kind === 'stage' ? o.stages[p.stage] : null); });
    });
    // a stage hung from the next one's transformer (E19) needs that transformer on the board first
    var tapped = function (p) { return p.kind === 'feed' && p.bricks.some(function (b) { return b.type === 'link'; }); }, rest = plots.filter(function (p) { return ['stage', 'follower', 'source', 'load', 'new'].indexOf(p.kind) < 0; });
    rest.filter(function (p) { return !tapped(p); }).concat(rest.filter(tapped)).forEach(function (p) {
      p.bricks.forEach(function (b) { put(p.key, b.stud, b); });
    });
    return errs.length ? { error: errs.join('; '), rec: rec } : { rec: rec };
  }
  /* par: the design's own figures, worked out from its parts as a rebuilt board is (E13), with fails where the bench's
     own operating point runs a part past its rating */
  function parOf(design, env, cat) {
    var o = Bd.open(clone(design), cat); o.game.anchored = false;
    var L = run(o, env, cat, levelFor(o.type)), f = figures(L, o, cat);
    // a par that fails says what fails, in the event's own words, for the set's card
    if (f && f.fails) f.why = ((L.events || []).filter(function (x) { return x.tier === 'fail'; })[0] || {}).words || null;
    return f;
  }
  /* a set's stars, from par: it plays; par on its main figure and distortion; par within the designer's budget (no more
     parts, no more heat). A faithful rebuild earns all three; beating par is marked apart (beats) */
  function mainOf(type) { return type === 'preamp' ? 'vout' : 'power'; }
  function setStars(par, type) {
    if (!par) return null;
    var main = mainOf(type), two = [{ fig: main, op: '>=', v: sig(par[main] * 0.95, 3) }], three = [{ fig: 'parts', op: '<=', v: par.parts }];
    if (par.thd > 0) two.push({ fig: 'thd', op: '<=', v: sig(par.thd * 1.12, 3) });
    if (par.heat > 0) three.push({ fig: 'heat', op: '<=', v: sig(par.heat * 1.05, 3) });
    return [
      { words: 'It plays and nothing fails', all: [{ fig: 'fails', op: '=', v: 0 }] },
      { words: 'Par: ' + fmt(main, par[main]) + (par.thd > 0 ? ' with ' + pct(par.thd) + ' distortion' : '') + ', or better', all: two },
      { words: 'On the designer\'s budget: ' + par.parts + ' parts' + (par.heat > 0 ? ' and ' + watts(par.heat) + ' of heat' : '') + ', or less', all: three }
    ];
  }
  // where a build beats par by a clear margin: [{ fig, words }]
  function beats(par, f, type) {
    if (!par || !f || f.fails) return [];
    var main = mainOf(type), out = [];
    if (par[main] > 0 && f[main] >= par[main] * 1.1) out.push({ fig: main, words: Math.round(100 * (f[main] / par[main] - 1)) + ' % more ' + (main === 'power' ? 'power' : 'swing') });
    if (par.thd > 0 && f.thd > 0 && f.thd <= par.thd / 1.26) out.push({ fig: 'thd', words: sig(20 * Math.log10(par.thd / f.thd), 2) + ' dB less distortion' });
    if (par.hum > 0 && f.hum != null && f.hum <= par.hum / 2) out.push({ fig: 'hum', words: (f.hum > 0 ? sig(20 * Math.log10(par.hum / f.hum), 2) + ' dB' : 'far') + ' less hum' });
    if (par.heat > 0 && f.heat > 0 && f.heat <= par.heat * 0.9) out.push({ fig: 'heat', words: Math.round(100 * (1 - f.heat / par.heat)) + ' % less heat' });
    return out;
  }

  // ------------------------------------------------------------------ a build in a link (GAME.md section 22)
  function modeId(mode) { return mode ? mode.kind + ':' + mode.id : null; }
  function modeOf(s) { if (!s) return null; var i = s.indexOf(':'); return i > 0 ? { kind: s.slice(0, i), id: s.slice(i + 1) } : null; }
  function baseOf(mode, cat, designs, missions) {
    if (!mode) return null;
    if (mode.kind === 'mission') { var m = (missions || []).filter(function (x) { return x.id === mode.id; })[0], s = m && startOf(m, cat); return s && s.rec || null; }
    if (mode.kind === 'set') return designs[mode.id] ? setStart(designs[mode.id], cat) : null;
    if (mode.kind === 'design') return designs[mode.id] ? Bd.open(clone(designs[mode.id]), cat) : null;
    if (mode.kind === 'free') return Bd.blank(mode.id, cat);
    return null;
  }
  function pack(rec, mode, hinted, cat, designs, missions) {
    var base = baseOf(mode, cat, designs, missions), o = { f: FORMAT };
    if (mode) o.m = modeId(mode);
    if (base) o.c = W.diff(base, rec); else o.r = rec;
    if (hinted) o.h = 1;
    return o;
  }
  function unpack(o, cat, designs, missions) {
    if (!o || o.f !== FORMAT) return null;
    var mode = modeOf(o.m), base = baseOf(mode, cat, designs, missions), rec = o.r || (base && o.c ? W.patch(base, o.c) : base);
    if (!rec || rec.format !== 2 || !Array.isArray(rec.stages)) return null;
    return { rec: rec, mode: mode, hinted: !!o.h };
  }

  return { FORMAT: FORMAT, FIGS: FIGS, levelFor: levelFor, levelOf: levelOf, ctxOf: ctxOf, run: run, figures: figures, fmt: fmt, ruleWords: ruleWords, starWords: starWords, stars: stars, score: score, rulesOf: rulesOf, hintFor: hintFor,
           brickFor: brickFor, play: play, startOf: startOf, referenceOf: referenceOf, bagOf: bagOf, JOBS: JOBS, belongs: belongs, setStart: setStart, setBag: setBag, setReference: setReference, bagBrick: bagBrick, parOf: parOf, setStars: setStars, beats: beats, mainOf: mainOf,
           modeId: modeId, modeOf: modeOf, baseOf: baseOf, pack: pack, unpack: unpack, watts: watts, micro: micro, pct: pct };
});
