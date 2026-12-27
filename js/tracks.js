/*
 * tracks.js — the eight tracks as data, and the geometry built from them. Defines the global TRACKS.
 * Units are world pixels; a car is about 78 long and 36 wide. y grows downwards.
 *
 * pts     control points of a closed centreline, in hundreds of pixels, in race direction
 * width   road width. runoff: how far past the road edge the barrier stands
 * zones   [type, from, to, side0, side1]: from/to are fractions of the lap, side is -1 (left edge) to 1 (right edge)
 * pads    [at, side]: boost pads.  ramps: [at, side0, side1]
 * medals  time trial seconds [bronze, silver, gold, ace], written by tools/check-tracks.js --write
 */
(function (root) {
  'use strict';
  var STEP = 12; // spacing of centreline samples

  var list = [
    { id: 'coast-1', world: 'coast', name: 'Palm Bay', width: 210, runoff: 70, light: 'sunset',
      pts: [[6,20],[5,12],[7,6],[13,4],[19,5],[22,10],[27,13.5],[33,11.5],[35,6],[40,4],[44,8],[43,16],[38,21],[31,22],[26,20],[21,21],[18,26],[13,28.5],[8,26]],
      zones: [['sand',0.585,0.63,-1,-0.25]],
      pads: [[0.03,0.4],[0.17,-0.4],[0.79,0]], ramps: [], medals: [23.1, 20.4, 19.1, 18] },
    { id: 'coast-2', world: 'coast', name: 'Lighthouse Point', width: 190, runoff: 60, light: 'dusk',
      pts: [[6,14],[9,6],[17,4],[20,9],[16,14],[20,18],[27,15],[28,7],[34,4],[41,7],[42,14],[36,18],[40,24],[35,29],[25,27],[16,28],[8,25]],
      zones: [['tide',0.74,0.87,-1,0]],
      pads: [[0.02,-0.3],[0.352,0.3],[0.82,0.5]], ramps: [], medals: [26.3, 23.2, 21.8, 20.6] },
    { id: 'city-1', world: 'city', name: 'Neon Mile', width: 200, runoff: 40, light: 'night',
      pts: [[4,18],[4,9],[6,5],[11,4],[20,4],[24,6],[25,11],[29,13],[33,10],[35,5],[40,5],[42,10],[42,17],[39,20],[32,21],[28,24],[25,28],[17,29],[8,29],[4,26]],
      zones: [['puddle',0.655,0.685,-1,-0.1]],
      pads: [[0.03,-0.35],[0.17,0.35],[0.525,0],[0.82,-0.3]], ramps: [], medals: [23.2, 20.5, 19.3, 18.2] },
    { id: 'city-2', world: 'city', name: 'Midnight Market', width: 180, runoff: 36, light: 'rain',
      pts: [[5,12],[6,5],[13,4],[16,8],[13,12],[16,16],[22,15],[24,9],[28,5],[35,5],[39,9],[37,14],[31,16],[30,21],[36,23],[37,28],[31,31],[21,29],[17,23],[10,22],[5,18]],
      zones: [['puddle',0.075,0.1,0.15,1],['puddle',0.35,0.385,-1,-0.1],['puddle',0.69,0.72,0.2,1],['puddle',0.915,0.935,-1,0]],
      pads: [[0.015,0.3],[0.31,0],[0.757,-0.35]], ramps: [], medals: [27.8, 24.5, 23, 21.7] },
    { id: 'snow-1', world: 'snow', name: 'Pine Pass', width: 190, runoff: 60, light: 'day',
      pts: [[5,24],[4,15],[9,9],[16,12],[20,19],[26,20],[28,13],[24,6],[31,3],[39,6],[41,14],[37,20],[40,27],[33,30],[22,28],[13,30]],
      zones: [['ice',0.205,0.235,-1,0.1],['ice',0.455,0.5,-0.2,1],['ice',0.795,0.835,-0.1,1]],
      pads: [[0.383,0],[0.757,0.3],[0.815,-0.5]], ramps: [], medals: [26.9, 23.7, 22.2, 21] },
    { id: 'snow-2', world: 'snow', name: 'Frozen Lake', width: 250, runoff: 70, light: 'aurora',
      pts: [[4,20],[6,9],[14,4],[23,6],[27,11],[33,10],[37,5],[44,7],[46,16],[42,24],[35,27],[29,22],[22,16],[15,19],[17,26],[10,30],[5,27]],
      zones: [['ice',0.195,0.235,-1,1],['ice',0.635,0.735,-1,1],['snow',0.40,0.43,-1,-0.35]],
      pads: [[0.025,-0.4],[0.46,0.3],[0.665,0.45]], ramps: [], medals: [27.4, 24.2, 22.7, 21.4] },
    { id: 'desert-1', world: 'desert', name: 'Red Canyon', width: 210, runoff: 70, light: 'noon',
      pts: [[4,19],[5,9],[12,4],[21,4.5],[26,8.5],[32,8],[36,3],[43,5],[45,13],[40,18.5],[33,17.5],[27,14.5],[20,16.5],[21.5,23],[29,24.5],[34,22.5],[40,24],[42,30],[35,34],[26,32],[17,34],[8,31]],
      zones: [['sand',0.4365,0.4515,-1,1],['packed',0.33,0.395,1,1.7],['packed',0.735,0.775,1,1.7],['sand',0.955,0.975,-1,-0.4]],
      pads: [[0.02,0.3],[0.415,0],[0.79,-0.3]], ramps: [[0.434,-0.75,0.75],[0.88,-0.75,0.75]], medals: [34.7, 30.6, 28.7, 27.1] },
    { id: 'desert-2', world: 'desert', name: 'Old Mine Run', width: 190, runoff: 56, light: 'storm',
      pts: [[4,16],[5,6],[14,4],[22,6],[21,12],[13,12],[10,17],[15,21],[24,18],[30,12],[30,5],[37,3],[43,8],[40,15],[36,21],[41,27],[34,31],[23,28],[14,29],[5,26]],
      zones: [['sand',0.105,0.13,-1,-0.05],['sand',0.3885,0.403,-1,1],['sand',0.6,0.62,0.2,1],['packed',0.51,0.56,1,1.55]],
      pads: [[0.095,0.5],[0.37,0],[0.795,0.2]], ramps: [[0.386,-0.75,0.75]], medals: [33.9, 29.9, 28.1, 26.5] }
  ];

  // Closed centripetal Catmull-Rom through the points, then resampled at equal steps.
  function curve(pts) {
    var n = pts.length, out = [];
    for (var i = 0; i < n; i++) {
      var p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      var d = function (a, b) { return Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])); };
      var t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
      for (var k = 0; k < 40; k++) {
        var t = t1 + (t2 - t1) * k / 40, q = [0, 0];
        for (var j = 0; j < 2; j++) {
          var A1 = (t1 - t) / (t1 - t0) * p0[j] + (t - t0) / (t1 - t0) * p1[j];
          var A2 = (t2 - t) / (t2 - t1) * p1[j] + (t - t1) / (t2 - t1) * p2[j];
          var A3 = (t3 - t) / (t3 - t2) * p2[j] + (t - t2) / (t3 - t2) * p3[j];
          var B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2;
          var B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3;
          q[j] = (t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2;
        }
        out.push([q[0] * 100, q[1] * 100]);
      }
    }
    return out;
  }

  function build(def) {
    var raw = curve(def.pts), m = raw.length, acc = [0], i;
    for (i = 1; i <= m; i++) acc.push(acc[i - 1] + Math.hypot(raw[i % m][0] - raw[i - 1][0], raw[i % m][1] - raw[i - 1][1]));
    var len = acc[m], n = Math.round(len / STEP), ds = len / n;
    var T = { def: def, id: def.id, world: def.world, name: def.name, light: def.light, n: n, ds: ds, len: len, half: def.width / 2, wall: def.width / 2 + def.runoff,
      x: new Float64Array(n), y: new Float64Array(n), tx: new Float64Array(n), ty: new Float64Array(n), k: new Float64Array(n) };
    for (i = 0, m = 0; i < n; i++) {
      var s = i * ds; while (acc[m + 1] < s) m++;
      var f = (s - acc[m]) / (acc[m + 1] - acc[m]), a = raw[m], b = raw[(m + 1) % raw.length];
      T.x[i] = a[0] + (b[0] - a[0]) * f; T.y[i] = a[1] + (b[1] - a[1]) * f;
    }
    for (i = 0; i < n; i++) {
      var p = (i + n - 1) % n, q = (i + 1) % n, dx = T.x[q] - T.x[p], dy = T.y[q] - T.y[p], l = Math.hypot(dx, dy);
      T.tx[i] = dx / l; T.ty[i] = dy / l;
    }
    for (i = 0; i < n; i++) { // signed curvature over ±3 samples; + turns right on screen
      var u = (i + n - 3) % n, v = (i + 3) % n;
      T.k[i] = Math.atan2(T.tx[u] * T.ty[v] - T.ty[u] * T.tx[v], T.tx[u] * T.tx[v] + T.ty[u] * T.ty[v]) / (6 * ds);
    }
    var box = [1e9, 1e9, -1e9, -1e9];
    for (i = 0; i < n; i++) { box[0] = Math.min(box[0], T.x[i]); box[1] = Math.min(box[1], T.y[i]); box[2] = Math.max(box[2], T.x[i]); box[3] = Math.max(box[3], T.y[i]); }
    T.box = box;
    return T;
  }

  // Point at lap fraction u, side -1..1 of the road (right of travel is positive).
  function at(T, u, side) {
    var f = ((u % 1) + 1) % 1 * T.n, i = Math.floor(f) % T.n, d = (side || 0) * T.half;
    return { x: T.x[i] - T.ty[i] * d, y: T.y[i] + T.tx[i] * d, a: Math.atan2(T.ty[i], T.tx[i]), i: i };
  }

  // Nearest centreline sample, searched near a hint so that a lap can't be cut. Returns {i, d, s}.
  function locate(T, x, y, hint) {
    var n = T.n, best = -1, bd = 1e18, i, j, a = hint == null ? 0 : hint - 12, b = hint == null ? n : hint + 13;
    for (j = a; j < b; j++) { i = ((j % n) + n) % n; var dx = x - T.x[i], dy = y - T.y[i], d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    dx = x - T.x[best]; dy = y - T.y[best];
    return { i: best, d: dy * T.tx[best] - dx * T.ty[best], s: best * T.ds + dx * T.tx[best] + dy * T.ty[best] };
  }

  var cache = {};
  root.TRACKS = { list: list, STEP: STEP, build: build, at: at, locate: locate,
    get: function (id) { return cache[id] || (cache[id] = build(list.filter(function (d) { return d.id === id; })[0])); } };
})(typeof window !== 'undefined' ? window : globalThis);
