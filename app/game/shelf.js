/* SET amp designs: the Workshop's shelf (GAME.md section 22): what a player has done, kept in this browser.
     { format: 1, missions: { <id>: { stars, best, at } }, sets: { <design id>: { stars, best, at } }, lit: { <tube id>: at },
       amps: [{ id, name, type, mode, build, stars, at }] }
   best and build are packed builds (GameGoals.pack): changes against the board their mode starts from. A page opened from
   file:// may lose its storage, so the shelf exports to a file and imports from one; an import merges, keeping the
   better of each.
     load(store) / save(store, shelf)     store is localStorage, or anything with getItem and setItem
     score(shelf, kind, id, n, build)     a mission's or a set's stars; keeps the best
     lightUp(shelf, rec)                  every valve that played
     keep(shelf, amp) / drop(shelf, id)   an amp on the shelf, newest first, at most CAP
     exportText(shelf) / importText(text) / merge(a, b)
   In the browser window.GameShelf; in Node require('./shelf.js'). Code licence: MIT. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GameShelf = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KEY = 'set-amp.shelf.v1', FORMAT = 1, CAP = 60, KIND = 'set-amp shelf';
  function empty() { return { format: FORMAT, missions: {}, sets: {}, lit: {}, amps: [] }; }
  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function stars(n) { n = Math.round(Number(n)); return isFinite(n) ? Math.max(0, Math.min(3, n)) : 0; }
  function time(t) { t = Number(t); return isFinite(t) && t > 0 ? t : 0; }
  function build(b) { return isObj(b) && typeof b.f === 'number' ? b : null; }
  function scores(o) {
    var out = {};
    if (isObj(o)) Object.keys(o).forEach(function (k) { var x = o[k]; if (isObj(x) && /^[\w.-]{1,80}$/.test(k)) out[k] = { stars: stars(x.stars), best: build(x.best), at: time(x.at) }; });
    return out;
  }
  // whatever arrives (storage, a file), only the shapes the shelf knows; a later format migrates here
  function migrate(o) {
    if (!isObj(o)) return null;
    if (o.format === FORMAT) return o;
    return null;
  }
  function sanitize(o) {
    o = migrate(o); if (!o) return empty();
    var sh = empty();
    sh.missions = scores(o.missions); sh.sets = scores(o.sets);
    if (isObj(o.lit)) Object.keys(o.lit).forEach(function (k) { if (/^[\w.-]{1,40}$/.test(k)) sh.lit[k] = time(o.lit[k]) || 1; });
    sh.amps = (Array.isArray(o.amps) ? o.amps : []).filter(function (a) { return isObj(a) && build(a.build); }).slice(0, CAP).map(function (a) {
      return { id: String(a.id || '').slice(0, 40) || newId(), name: String(a.name || 'An amp').slice(0, 80), type: String(a.type || '').slice(0, 20),
               mode: a.mode == null ? null : String(a.mode).slice(0, 120), build: a.build, stars: a.stars == null ? null : stars(a.stars), at: time(a.at) };
    });
    return sh;
  }
  function load(store) { try { return sanitize(JSON.parse(store.getItem(KEY) || 'null')); } catch (e) { return empty(); } }
  function save(store, sh) { try { store.setItem(KEY, JSON.stringify(sh)); return true; } catch (e) { return false; } }

  var seq = 0;
  function newId() { seq = (seq + 1) % 1e6; return Date.now().toString(36) + '-' + seq.toString(36); }
  // a mission's or a set's stars: the best is kept, and the build that earned it
  function score(sh, kind, id, n, b, at) {
    var box = kind === 'set' ? sh.sets : sh.missions, was = box[id], s = stars(n);
    if (!was || s > was.stars) box[id] = { stars: s, best: build(b), at: at || Date.now() };
    return box[id];
  }
  function best(sh, kind, id) { var x = (kind === 'set' ? sh.sets : sh.missions)[id]; return x ? x.stars : 0; }
  function lightUp(sh, rec, at) {
    var fresh = [];
    (rec && rec.stages || []).forEach(function (s) { if (s.tube && !sh.lit[s.tube]) { sh.lit[s.tube] = at || Date.now(); fresh.push(s.tube); } });
    return fresh;
  }
  function keep(sh, amp) {
    var a = { id: amp.id || newId(), name: amp.name || 'An amp', type: amp.type || '', mode: amp.mode || null, build: amp.build, stars: amp.stars == null ? null : stars(amp.stars), at: amp.at || Date.now() };
    sh.amps = [a].concat(sh.amps.filter(function (x) { return x.id !== a.id; })).slice(0, CAP);
    return a;
  }
  function drop(sh, id) { var n = sh.amps.length; sh.amps = sh.amps.filter(function (x) { return x.id !== id; }); return sh.amps.length < n; }

  function exportText(sh) { return JSON.stringify({ kind: KIND, format: FORMAT, shelf: sh }, null, 1); }
  function importText(text) {
    var o; try { o = JSON.parse(text); } catch (e) { return { error: 'This file is not a shelf: it is not JSON.' }; }
    if (!isObj(o) || o.kind !== KIND) return { error: 'This file is not a shelf from the Workshop.' };
    if (o.format !== FORMAT || !migrate(o.shelf)) return { error: 'This shelf is format ' + o.format + '; this page reads format ' + FORMAT + '.' };
    return { shelf: sanitize(o.shelf) };
  }
  // b into a: the better score of each, every valve lit, the amps of both (b's copy of one amp wins)
  function merge(a, b) {
    var out = sanitize(JSON.parse(JSON.stringify(a)));
    ['missions', 'sets'].forEach(function (box) {
      Object.keys(b[box]).forEach(function (id) { var x = b[box][id], y = out[box][id]; if (!y || x.stars > y.stars) out[box][id] = x; });
    });
    Object.keys(b.lit).forEach(function (k) { if (!out.lit[k] || b.lit[k] < out.lit[k]) out.lit[k] = b.lit[k]; });
    var ids = {}; b.amps.forEach(function (x) { ids[x.id] = true; });
    out.amps = b.amps.concat(out.amps.filter(function (x) { return !ids[x.id]; })).sort(function (x, y) { return y.at - x.at; }).slice(0, CAP);
    return out;
  }

  return { KEY: KEY, FORMAT: FORMAT, CAP: CAP, empty: empty, sanitize: sanitize, load: load, save: save, score: score, best: best, lightUp: lightUp,
           keep: keep, drop: drop, exportText: exportText, importText: importText, merge: merge };
});
