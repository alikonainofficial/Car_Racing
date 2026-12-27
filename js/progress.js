/*
 * progress.js — stars, unlocks, cups and everything that is saved. Defines the global PROGRESS.
 * One record, arcade.racing.save2, holds it all; a cup in progress is kept in arcade.racing.cup. Whatever is damaged or missing
 * is replaced by its default, piece by piece: bad data may cost a star, but never stops the game from loading.
 * The old game's keys (best, bestLap, bestSplits, ghost, mode) are only looked at, never written.
 */
(function (root) {
  'use strict';
  var NEED = { 'city-2': 2, 'snow-1': 4, 'snow-2': 4, 'desert-1': 8, 'desert-2': 8 };
  var CARS = [
    { id: 'comet', stars: 0, text: 'The all-rounder' }, { id: 'pebble', stars: 0, text: 'Small and grippy, quick away, lower top speed. The kindest to learn on' },
    { id: 'tango', stars: 3, text: 'Long slides that charge faster' }, { id: 'falcon', stars: 6, text: 'Highest top speed, slow to turn' },
    { id: 'volt', stars: 10, text: 'Electric. Fastest off the line and out of corners' }, { id: 'mammoth', stars: 14, text: 'A heavy pick-up. Shoves others aside' }
  ];
  var FEATS = { violet: 'Hold a drift until it sparks violet', near: 'Five near misses in one race', last: 'Win after being last on the final lap', gold: 'Win a gold medal', ace: 'Win an ace medal', photo: 'Finish within 0.25 s of another car' };
  var PAINTS = [{ id: 'crimson', name: 'Crimson' }, { id: 'cobalt', name: 'Cobalt' }, { id: 'rose', name: 'Rose' }, { id: 'pearl', name: 'Pearl' }, { id: 'violet', name: 'Violet', feat: 'violet' }, { id: 'lime', name: 'Lime', feat: 'near' },
    { id: 'ember', name: 'Ember', feat: 'last' }, { id: 'amber', name: 'Amber', feat: 'gold' }, { id: 'teal', name: 'Teal', feat: 'ace' }, { id: 'ink', name: 'Ink', feat: 'photo' }, { id: 'one', name: '1.0', old: true }];
  var TRIMS = [{ id: '', name: 'Plain' }, { id: 'gold', name: 'Gold', cup: 'sun' }, { id: 'silver', name: 'Silver', cup: 'moon' }];
  var CUPS = [{ id: 'sun', name: 'Sun Cup', trim: 'gold', tracks: ['coast-1', 'city-1', 'snow-1', 'desert-1'] }, { id: 'moon', name: 'Moon Cup', trim: 'silver', tracks: ['coast-2', 'city-2', 'snow-2', 'desert-2'] }];
  var POINTS = [10, 7, 5, 3, 2, 1], LEVELS = ['gentle', 'normal', 'fierce'];
  var D = null;

  function num(v, lo, hi) { return typeof v === 'number' && isFinite(v) && v >= lo && v <= hi; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function one(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
  function get(k) { return root.Arcade.store.get(k, null); }

  // Builds a sound record from whatever was found.
  function clean(raw) {
    raw = obj(raw); if (raw.v !== 2) raw = {};
    var d = { v: 2, tracks: {}, feats: [], cups: {}, car: 'comet', paint: 'crimson', trim: '', level: 'gentle', settings: {} }, t = obj(raw.tracks), s = obj(raw.settings), c = obj(raw.cups);
    root.TRACKS.list.forEach(function (q) { var r = obj(t[q.id]), st = Array.isArray(r.stars) ? r.stars : []; if (!t[q.id]) return; d.tracks[q.id] = { stars: [st[0] === true, st[1] === true, st[2] === true], place: num(r.place, 1, 6) ? Math.round(r.place) : 0, time: num(r.time, 1, 9999) ? r.time : 0 }; });
    if (Array.isArray(raw.feats)) Object.keys(FEATS).forEach(function (f) { if (raw.feats.indexOf(f) >= 0) d.feats.push(f); });
    CUPS.forEach(function (q) { if (num(c[q.id], 1, 6)) d.cups[q.id] = Math.round(c[q.id]); });
    if (LEVELS.indexOf(raw.level) >= 0) d.level = raw.level;
    ['music', 'engines', 'effects'].forEach(function (k, i) { d.settings[k] = num(s[k], 0, 1) ? s[k] : [0.8, 0.7, 0.9][i]; }); d.settings.shake = s.shake !== false; d.settings.help = s.help === true; d.settings.swap = s.swap === true;
    D = d; // carOpen and the rest look at D
    if (one(CARS, raw.car) && carOpen(raw.car)) d.car = raw.car; if (one(PAINTS, raw.paint) && paintOpen(raw.paint)) d.paint = raw.paint; if (one(TRIMS, raw.trim) && trimOpen(raw.trim)) d.trim = raw.trim;
    return d;
  }
  function load() { try { return clean(get('save2')); } catch (e) { return clean(null); } }
  function save() { root.Arcade.store.set('save2', D); }
  function data() { return D || load(); }

  function track(id) { var t = data().tracks; return t[id] || { stars: [false, false, false], place: 0, time: 0 }; }
  function stars() { var n = 0; root.TRACKS.list.forEach(function (q) { track(q.id).stars.forEach(function (s) { if (s) n++; }); }); return n; }
  function need(id) { return NEED[id] || 0; }
  function trackOpen(id) { return stars() >= need(id); }
  function carOpen(id) { return stars() >= one(CARS, id).stars; }
  function paintOpen(id) { var p = one(PAINTS, id); return p.old ? get('best') != null : !p.feat || data().feats.indexOf(p.feat) >= 0; }
  function trimOpen(id) { var t = one(TRIMS, id); return !t.cup || data().cups[t.cup] === 1; }
  function cupOpen(id) { return one(CUPS, id).tracks.every(trackOpen); }

  // Everything that is open now, as names, to tell what a result has just opened
  function open() {
    var l = []; root.TRACKS.list.forEach(function (q) { if (trackOpen(q.id)) l.push('Track: ' + q.name); }); CARS.forEach(function (c) { if (carOpen(c.id)) l.push('Car: ' + root.PHYSICS.CARS[c.id].name); });
    PAINTS.forEach(function (p) { if (paintOpen(p.id)) l.push('Paint: ' + p.name); }); TRIMS.forEach(function (t) { if (trimOpen(t.id)) l.push('Wheels: ' + t.name); }); CUPS.forEach(function (c) { if (cupOpen(c.id)) l.push(c.name); }); return l;
  }
  // Runs change(), saves, and returns { stars: [numbers of the new stars], opened: [names] }
  function record(id, change) {
    var before = open(), had = track(id).stars.slice(); if (id && !data().tracks[id]) D.tracks[id] = { stars: [false, false, false], place: 0, time: 0 };
    change(id ? D.tracks[id] : null); save(); var now = id ? track(id).stars : [], fresh = []; now.forEach(function (s, i) { if (s && !had[i]) fresh.push(i); });
    return { stars: fresh, opened: open().filter(function (n) { return before.indexOf(n) < 0; }) };
  }
  function feat(f) { if (FEATS[f] && data().feats.indexOf(f) < 0) D.feats.push(f); }

  // r: { track, place, level, feats: [names] }
  function raced(r) { return record(r.track, function (t) { t.place = t.place ? Math.min(t.place, r.place) : r.place; if (r.place <= 3) t.stars[0] = true; if (r.place === 1 && r.level !== 'gentle') t.stars[1] = true; (r.feats || []).forEach(feat); }); }
  // r: { track, time, medal: 0..4, feats }
  function timed(r) { return record(r.track, function (t) { t.time = t.time ? Math.min(t.time, r.time) : r.time; if (r.medal >= 3) { t.stars[2] = true; feat('gold'); } if (r.medal >= 4) feat('ace'); (r.feats || []).forEach(feat); }); }

  // ------------------------------------------------------------------ cups
  // A cup in progress: { id, race: 0..3, points: [six numbers, the player last], level }
  function cup() {
    var c = obj(get('cup')); if (!one(CUPS, c.id) || !num(c.race, 0, 3) || c.race % 1 || !Array.isArray(c.points) || c.points.length !== 6 || !c.points.every(function (p) { return num(p, 0, 40); })) return null;
    return { id: c.id, race: c.race, points: c.points, level: LEVELS.indexOf(c.level) >= 0 ? c.level : data().level };
  }
  function cupStart(id, level) { var c = { id: id, race: 0, points: [0, 0, 0, 0, 0, 0], level: level }; root.Arcade.store.set('cup', c); return c; }
  // places: where each of the six finished, the player last. Returns { cup, gained, over, place, got }
  function cupRace(places) {
    var c = cup(); if (!c) return null; var gained = places.map(function (p) { return POINTS[p - 1] || 0; }); c.points = c.points.map(function (v, i) { return v + gained[i]; }); c.race++;
    var me = c.points[5], place = 1 + c.points.slice(0, 5).filter(function (v) { return v > me; }).length, over = c.race > 3, got = null; // a tie goes to the player
    if (over) { got = record(null, function () { D.cups[c.id] = Math.min(D.cups[c.id] || 6, place); }); root.Arcade.store.remove('cup'); } else root.Arcade.store.set('cup', c);
    return { cup: c, gained: gained, over: over, place: place, got: got };
  }

  root.PROGRESS = { CARS: CARS, PAINTS: PAINTS, TRIMS: TRIMS, CUPS: CUPS, FEATS: FEATS, POINTS: POINTS, load: load, save: save, data: data, track: track, stars: stars, need: need, trackOpen: trackOpen, carOpen: carOpen, paintOpen: paintOpen, trimOpen: trimOpen, cupOpen: cupOpen, raced: raced, timed: timed, cup: cup, cupStart: cupStart, cupRace: cupRace, find: one };
})(typeof window !== 'undefined' ? window : globalThis);
