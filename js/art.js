/*
 * art.js — cars drawn as stacks of slices, and small shared drawing helpers. Defines the global ART. PROTOTYPE: extend it.
 * A slice is the car's outline at one height. Drawn on top of each other with a little perspective they read as a solid model
 * that can turn to any angle.
 */
(function (root) {
  'use strict';
  function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hex(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  // mix('#aabbcc', '#ddeeff', 0.5)
  function mix(a, b, t) { a = hex(a); b = hex(b); return '#' + [0, 1, 2].map(function (i) { return ('0' + Math.round(a[i] + (b[i] - a[i]) * t).toString(16)).slice(-2); }).join(''); }
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; }

  // l, w: length and width. deck: height of the bodywork. cab: [back, length, width] of the cabin. roof: its height
  var SHAPE = {
    comet:   { l: 78, w: 36, deck: 13, nose: 12, tail: 9,  cab: [-24, 38, 29], roof: 21, wing: 1, stripe: 1 },
    pebble:  { l: 66, w: 36, deck: 14, nose: 14, tail: 12, cab: [-25, 42, 31], roof: 25, wing: 0, stripe: 0 },
    falcon:  { l: 84, w: 37, deck: 10, nose: 16, tail: 6,  cab: [-16, 32, 25], roof: 17, wing: 2, stripe: 0 },
    tango:   { l: 80, w: 37, deck: 12, nose: 8,  tail: 7,  cab: [-26, 36, 29], roof: 20, wing: 1, stripe: 2 },
    mammoth: { l: 84, w: 42, deck: 19, nose: 9,  tail: 5,  cab: [-8, 30, 36],  roof: 31, wing: 0, stripe: 0, bed: 1 },
    volt:    { l: 76, w: 36, deck: 12, nose: 17, tail: 15, cab: [-24, 44, 27], roof: 20, wing: 0, stripe: 0, glow: 1 }
  };
  var S = 2, PAD = 8, cache = {}; // slices are drawn at double size

  function slices(shape, paint) {
    var key = shape + paint; if (cache[key]) return cache[key];
    var q = SHAPE[shape], out = [], dark = mix(paint, '#1a1030', 0.42), lite = mix(paint, '#ffffff', 0.5), deep = mix(paint, '#1a1030', 0.68), L = q.l / 2, W = q.w / 2;
    function at(z, f) { var cv = canvas((q.l + PAD * 2) * S, (q.w + PAD * 2) * S), c = cv.getContext('2d'); c.scale(S, S); c.translate(L + PAD, W + PAD); f(c); out.push({ z: z, cv: cv }); }
    function body(c, inset, col) { c.fillStyle = col; c.beginPath(); c.roundRect(-L + inset, -W + inset, q.l - inset * 2, q.w - inset * 2, [q.tail, q.nose, q.nose, q.tail]); c.fill(); }
    function box(c, col, x, y, w, h, r) { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r || 1); c.fill(); }
    var z, bottom = q.bed ? 7 : 3;
    at(2, function (c) { [[-L + 9, -W - 1], [L - 25, -W - 1], [-L + 9, W - 9], [L - 25, W - 9]].forEach(function (p) { box(c, '#14121d', p[0], p[1], 16, 10, 3); }); });
    if (q.bed) at(5, function (c) { [[-L + 7, -W - 2], [L - 27, -W - 2], [-L + 7, W - 9], [L - 27, W - 9]].forEach(function (p) { box(c, '#1c1a28', p[0], p[1], 20, 11, 4); }); });
    for (z = bottom; z < q.deck; z += 1.5) (function (z) { at(z, function (c) { body(c, z < bottom + 2 ? 1.5 : 0, z < bottom + 2 ? '#1c1826' : z < q.deck - 3 ? deep : dark); }); })(z);
    at(q.deck, function (c) {
      body(c, 0.6, paint);
      c.save(); c.beginPath(); c.roundRect(-L + 0.6, -W + 0.6, q.l - 1.2, q.w - 1.2, [q.tail, q.nose, q.nose, q.tail]); c.clip();
      c.globalAlpha = 0.55; box(c, lite, -L, -W + 1.4, q.l, 2.6); c.globalAlpha = 1;               // light from the top left
      c.globalAlpha = 0.35; box(c, dark, -L, W - 5, q.l, 5); box(c, dark, L - 9, -W, 9, q.w); c.globalAlpha = 1;
      if (q.stripe === 1) { box(c, '#fff6e6', -L, -5.5, q.l, 4); box(c, '#fff6e6', -L, 1.5, q.l, 4); }
      if (q.stripe === 2) { c.fillStyle = '#fff6e6'; c.beginPath(); c.moveTo(L - 4, -W); c.lineTo(L - 20, -W); c.lineTo(-8, W); c.lineTo(8, W); c.fill(); }
      if (q.bed) { box(c, '#2a2233', -L + 5, -W + 5, 28, q.w - 10, 3); for (var i = 0; i < 4; i++) box(c, '#40364c', -L + 8 + i * 6, -W + 7, 2, q.w - 14); }
      box(c, 'rgba(20,14,30,.3)', L - 26, -W + 5, 1.6, q.w - 10);
      c.restore();
      if (q.glow) { c.strokeStyle = '#a8fff2'; c.lineWidth = 1.6; c.beginPath(); c.roundRect(-L + 3, -W + 3, q.l - 6, q.w - 6, [12, 14, 14, 12]); c.stroke(); }
      box(c, '#fff3b8', L - 8, -W + 3.5, 6, 7, 2); box(c, '#fff3b8', L - 8, W - 10.5, 6, 7, 2);
      box(c, '#ff4a3a', -L + 0.5, -W + 3, 4, 8, 1.5); box(c, '#ff4a3a', -L + 0.5, W - 11, 4, 8, 1.5);
    });
    var x0 = q.cab[0], cl = q.cab[1], cw = q.cab[2];
    for (z = q.deck + 1; z < q.roof; z += 1.2) (function (z) { var m = (z - q.deck) / (q.roof - q.deck); at(z, function (c) { box(c, m > 0.7 ? '#2b3656' : '#1b2238', x0 + m * 5, -cw / 2 + m * 2.4, cl - m * 13, cw - m * 4.8, 6); c.globalAlpha = 0.35; box(c, '#9fc4e8', x0 + cl - 8 - m * 8, -cw / 2 + 4 + m * 2, 3, cw - 10 - m * 4, 1); }); })(z);
    at(q.roof, function (c) {
      var rx = x0 + 6, rl = cl - 16, rw = cw - 7; box(c, paint, rx, -rw / 2, rl, rw, 5);
      c.globalAlpha = 0.6; box(c, lite, rx + 2, -rw / 2 + 1, rl - 4, 2.2); c.globalAlpha = 1;
      if (q.stripe === 1) { box(c, '#fff6e6', rx, -5.2, rl, 3.6); box(c, '#fff6e6', rx, 1.6, rl, 3.6); }
      if (q.bed) for (var i = 0; i < 4; i++) box(c, '#fff3b8', rx + rl - 5, -rw / 2 + 3 + i * (rw - 6) / 4, 4, 4, 1.5);
    });
    if (q.wing) for (z = q.deck + 2; z <= q.deck + 5 + q.wing * 2; z += 1.5) (function (z, top) { at(z, function (c) { if (top) box(c, paint, -L - 2, -W - 0.5, 8, q.w + 1, 2); else { box(c, deep, -L, -W + 5, 6, 3); box(c, deep, -L, W - 8, 6, 3); } }); })(z, z > q.deck + 3 + q.wing * 2);
    out.sort(function (a, b) { return a.z - b.z; });
    return (cache[key] = { list: out, l: q.l, w: q.w, roof: q.roof });
  }

  // project(x, y, z) gives [screen x, screen y, scale]. flash: 0..1 white tint after a bump. Ghosts use alpha.
  function drawCar(c, car, project, alpha) {
    var s = slices(car.shape, car.paint);
    c.save(); c.globalAlpha = alpha == null ? 1 : alpha;
    for (var i = 0; i < s.list.length; i++) {
      var p = project(car.x, car.y, car.z + s.list[i].z), k = p[2], cv = s.list[i].cv, co = Math.cos(car.a) * k, si = Math.sin(car.a) * k;
      c.setTransform(co, si, -si, co, p[0], p[1]); c.drawImage(cv, -cv.width / 2 / S, -cv.height / 2 / S, cv.width / S, cv.height / S);
    }
    c.restore();
  }

  root.ART = { rng: rng, mix: mix, canvas: canvas, SHAPE: SHAPE, slices: slices, drawCar: drawCar,
    PAINT: { crimson: '#e8372c', teal: '#1fb5b0', amber: '#f4b52e', violet: '#7b57d1', ember: '#d9643a', lime: '#8fbf4a', ink: '#2b2d42', pearl: '#e9e4f0', rose: '#ec5f92', cobalt: '#2f62d9' } };
})(typeof window !== 'undefined' ? window : globalThis);
