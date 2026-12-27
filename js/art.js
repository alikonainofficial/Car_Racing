/*
 * art.js — cars drawn as stacks of slices, and small shared drawing helpers. Defines the global ART.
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
  var BRICK = '#b5402c', TRIM = { gold: '#ffcf4a', silver: '#dfe8f6' };
  var S = 2, cache = {}; // slices are drawn at double size

  // livery '1.0': the old game's brick red with its skull on the roof
  function slices(shape, paint, livery) {
    if (livery === '1.0') paint = BRICK;
    var key = shape + paint + (livery || ''); if (cache[key]) return cache[key];
    var q = SHAPE[shape], out = [], dark = mix(paint, '#1a1030', 0.42), lite = mix(paint, '#ffffff', 0.5), deep = mix(paint, '#1a1030', 0.68), L = q.l / 2, W = q.w / 2;
    // box: the part of the slice that has anything in it; small pictures are quicker to turn and copy
    function at(z, f, b) { b = b || [-L - 4, -W - 4, q.l + 8, q.w + 8]; var cv = canvas(b[2] * S, b[3] * S), c = cv.getContext('2d'); c.scale(S, S); c.translate(-b[0], -b[1]); f(c); out.push({ z: z, cv: cv, x: b[0], y: b[1], w: cv.width / S, h: cv.height / S }); }
    function body(c, inset, col) { c.fillStyle = col; c.beginPath(); c.roundRect(-L + inset, -W + inset, q.l - inset * 2, q.w - inset * 2, [q.tail, q.nose, q.nose, q.tail]); c.fill(); }
    function box(c, col, x, y, w, h, r) { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r || 1); c.fill(); }
    var z, bottom = q.bed ? 7 : 3;
    at(2, function (c) { [[-L + 9, -W - 1.5], [-L + 9, W - 8.5]].forEach(function (p) { box(c, '#14121d', p[0], p[1], 16, 10, 3); }); });
    if (q.bed) at(5, function (c) { [[-L + 7, -W - 2.5], [-L + 7, W - 8.5]].forEach(function (p) { box(c, '#1c1a28', p[0], p[1], 20, 11, 4); }); });
    for (z = bottom; z < q.deck; z += 2.4) (function (z) { at(z, function (c) { body(c, z < bottom + 2 ? 1.5 : 0, z < bottom + 2 ? '#1c1826' : z < q.deck - 3 ? deep : dark); }); })(z);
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
    for (z = q.deck + 1; z < q.roof; z += 1.8) (function (z) { var m = (z - q.deck) / (q.roof - q.deck); at(z, function (c) { box(c, m > 0.7 ? '#2b3656' : '#1b2238', x0 + m * 5, -cw / 2 + m * 2.4, cl - m * 13, cw - m * 4.8, 6); c.globalAlpha = 0.35; box(c, '#9fc4e8', x0 + cl - 8 - m * 8, -cw / 2 + 4 + m * 2, 3, cw - 10 - m * 4, 1); }, [x0 - 1, -cw / 2 - 1, cl + 2, cw + 2]); })(z);
    at(q.roof, function (c) {
      var rx = x0 + 6, rl = cl - 16, rw = cw - 7; box(c, paint, rx, -rw / 2, rl, rw, 5);
      c.globalAlpha = 0.6; box(c, lite, rx + 2, -rw / 2 + 1, rl - 4, 2.2); c.globalAlpha = 1;
      if (q.stripe === 1 && !livery) { box(c, '#fff6e6', rx, -5.2, rl, 3.6); box(c, '#fff6e6', rx, 1.6, rl, 3.6); }
      if (livery === '1.0') skull(c, rx + rl / 2, 0, Math.min(rl, rw) / 2 - 2);
      if (q.bed && !livery) for (var i = 0; i < 4; i++) box(c, '#fff3b8', rx + rl - 5, -rw / 2 + 3 + i * (rw - 6) / 4, 4, 4, 1.5);
    }, [x0 + 4, -cw / 2, cl - 10, cw]);
    if (q.wing) for (z = q.deck + 2; z <= q.deck + 5 + q.wing * 2; z += 2) (function (z, top) { at(z, function (c) { if (top) box(c, paint, -L - 2, -W - 0.5, 8, q.w + 1, 2); else { box(c, deep, -L, -W + 5, 6, 3); box(c, deep, -L, W - 8, 6, 3); } }, [-L - 3, -W - 2, 12, q.w + 4]); })(z, z > q.deck + 3 + q.wing * 2);
    out.sort(function (a, b) { return a.z - b.z; });
    return (cache[key] = { list: out, l: q.l, w: q.w, roof: q.roof });
  }
  function skull(c, x, y, r) {
    c.save(); c.translate(x, y); c.rotate(Math.PI / 2); c.fillStyle = '#fff6e6'; c.beginPath(); c.arc(0, -r * 0.18, r * 0.72, 0, 7); c.fill(); c.beginPath(); c.roundRect(-r * 0.42, r * 0.2, r * 0.84, r * 0.62, r * 0.16); c.fill();
    c.fillStyle = '#2a1620'; [-1, 1].forEach(function (s) { c.beginPath(); c.arc(s * r * 0.3, -r * 0.14, r * 0.2, 0, 7); c.fill(); }); c.fillRect(-r * 0.05, r * 0.12, r * 0.1, r * 0.16); [-0.2, 0, 0.2].forEach(function (u) { c.fillRect(u * r - 0.4, r * 0.5, 0.9, r * 0.32); }); c.restore();
  }

  // Small parts that move or light up by themselves, painted once
  var parts = {};
  function part(key, w, h, paint) { if (parts[key]) return parts[key]; var cv = canvas(w * S, h * S), c = cv.getContext('2d'); c.scale(S, S); c.translate(w / 2, h / 2); paint(c); return (parts[key] = { cv: cv, w: w, h: h }); }
  function wheel(big, trim) { return part('wheel' + big + trim, 26, 16, function (c) { c.fillStyle = big ? '#1c1a28' : '#14121d'; c.beginPath(); c.roundRect(big ? -10 : -8, -5, big ? 20 : 16, 10, 3); c.fill(); rim(c, trim, 0, 0); }); }
  function rim(c, trim, x, y) { if (!TRIM[trim]) return; c.fillStyle = TRIM[trim]; c.fillRect(x - 4.5, y - 5, 9, 10); c.fillStyle = '#fffbe8'; c.fillRect(x - 1, y - 5, 2, 10); }
  function lamps(q) { if (q.wing) return part('stopWing' + q.l + q.w, q.l + 16, q.w + 16, function (c) { [-q.w / 2 + 1, q.w / 2 - 11].forEach(function (y) { c.fillStyle = '#ff3a26'; c.beginPath(); c.roundRect(-q.l / 2 - 2, y, 4.5, 10, 1.5); c.fill(); c.fillStyle = '#ffe3c8'; c.fillRect(-q.l / 2 - 1, y + 2, 1.8, 6); }); });
    return part('stop' + q.l + q.w, q.l + 16, q.w + 16, function (c) { [-q.w / 2 + 3, q.w / 2 - 11].forEach(function (y) { c.fillStyle = '#ff2a1c'; c.beginPath(); c.roundRect(-q.l / 2 - 0.5, y - 0.5, 6, 9, 2); c.fill(); c.fillStyle = '#ffd9b8'; c.beginPath(); c.roundRect(-q.l / 2 + 1, y + 1.5, 2.6, 5, 1); c.fill(); }); }); }
  function cone() { return part('cone', 240, 130, function (c) { var g = c.createLinearGradient(-120, 0, 110, 0); g.addColorStop(0, 'rgba(255,240,196,.62)'); g.addColorStop(0.4, 'rgba(255,238,196,.2)'); g.addColorStop(1, 'rgba(255,238,196,0)'); c.fillStyle = g; for (var i = 0; i < 16; i++) { c.globalAlpha = 0.105; c.beginPath(); c.moveTo(-120, -4); c.quadraticCurveTo(-10, -9 - i * 2.4, 116, -12 - i * 3.4); c.lineTo(116, 12 + i * 3.4); c.quadraticCurveTo(-10, 9 + i * 2.4, -120, 4); c.fill(); } }); }
  function spot(col) { return part('spot' + col, 40, 40, function (c) { var g = c.createRadialGradient(0, 0, 0, 0, 0, 20); g.addColorStop(0, 'rgba(' + col + ',.95)'); g.addColorStop(1, 'rgba(' + col + ',0)'); c.fillStyle = g; c.fillRect(-20, -20, 40, 40); }); }

  // project(x, y, z) gives [screen x, screen y, scale]; its turn() and back(), where it has them, keep a shaken picture shaken.
  // car: { x, y, z, a, shape, paint } and, if known, steer -1..1, roll (px at the roof), squash 0..1, brake, trim, livery
  function drawCar(c, car, project, alpha) {
    var s = slices(car.shape, car.paint, car.livery), q = SHAPE[car.shape], co = Math.cos(car.a), si = Math.sin(car.a), i, a = alpha == null ? 1 : alpha;
    var sq = car.squash || 0, tall = 1 - 0.38 * sq, wide = 1 + 0.07 * sq, roll = car.roll || 0, lit = false;
    var turn = project.turn || function (c, a, k, x, y) { c.setTransform(Math.cos(a) * k, Math.sin(a) * k, -Math.sin(a) * k, Math.cos(a) * k, x, y); };
    function put(p, u, v, z, a) { var X = car.x + co * u - si * v, Y = car.y + si * u + co * v, o = project(X, Y, car.z + z * tall); turn(c, a, o[2] * wide, o[0], o[1]); c.drawImage(p.cv, -p.w / 2, -p.h / 2, p.w, p.h); }
    c.save(); c.globalAlpha = a;
    var W = wheel(q.bed ? 1 : 0, car.trim || ''), wx = q.l / 2 - 17, wy = q.w / 2 - 3;
    [-1, 1].forEach(function (d) { put(W, wx, d * wy, 2, car.a + (car.steer || 0) * 0.42); if (car.trim) put(W, -q.l / 2 + 17, d * wy, 2, car.a); });
    for (i = 0; i < s.list.length; i++) {
      var z = s.list[i].z, cv = s.list[i].cv, v = roll * z / q.roof;
      if (car.brake && !lit && !q.wing && z > q.deck) { lit = true; put(lamps(q), 0, roll * q.deck / q.roof, q.deck, car.a); }
      var p = project(car.x - si * v, car.y + co * v, car.z + z * tall); turn(c, car.a, p[2] * wide, p[0], p[1]); c.drawImage(cv, s.list[i].x, s.list[i].y, s.list[i].w, s.list[i].h);
    }
    if (car.brake && q.wing) { v = q.deck + 5 + q.wing * 2; put(lamps(q), 0, roll * v / q.roof, v, car.a); }
    if (car.brake) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = a * 0.5; [-1, 1].forEach(function (d) { put(spot('255,50,30'), -q.l / 2 - 2, d * (q.w / 2 - 6), q.deck, car.a); }); }
    if (project.back) project.back(c);
    c.restore();
  }

  // Headlights and tail lights in the dark; drawn over the darkness, with colours that add up
  function drawBeams(c, car, project, strength) {
    var q = SHAPE[car.shape], co = Math.cos(car.a), si = Math.sin(car.a); if (!project.turn) return;
    function put(p, u, v, k) { var o = project(car.x + co * u - si * v, car.y + si * u + co * v, car.z + 6); project.turn(c, car.a, o[2] * k, o[0], o[1]); c.drawImage(p.cv, -p.w / 2, -p.h / 2, p.w, p.h); }
    c.globalAlpha = 0.75 * (strength || 1); put(cone(), q.l / 2 + 116, 0, 1);
    [-1, 1].forEach(function (d) { c.globalAlpha = 0.9; put(spot('255,240,200'), q.l / 2 - 5, d * (q.w / 2 - 7), 0.62); c.globalAlpha = car.brake ? 1 : 0.55; put(spot('255,60,40'), -q.l / 2 + 2, d * (q.w / 2 - 7), car.brake ? 1.1 : 0.55); });
    project.back(c); c.globalAlpha = 1;
  }

  root.ART = { BRICK: BRICK, rng: rng, mix: mix, canvas: canvas, SHAPE: SHAPE, slices: slices, drawCar: drawCar, drawBeams: drawBeams,
    PAINT: { crimson: '#e8372c', teal: '#1fb5b0', amber: '#f4b52e', violet: '#7b57d1', ember: '#d9643a', lime: '#8fbf4a', ink: '#2b2d42', pearl: '#e9e4f0', rose: '#ec5f92', cobalt: '#2f62d9' } };
})(typeof window !== 'undefined' ? window : globalThis);
