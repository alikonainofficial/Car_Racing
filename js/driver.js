/*
 * driver.js — the computer drivers. Defines the global DRIVER. A driver only returns the same inputs a player has.
 * line(T)            the racing line: the flattest path that fits on the road, with a speed for every point
 * think(b, c, T, t)  b is a brain from brain(style); returns { gas, brake, steer, drift, boost }
 */
(function (root) {
  'use strict';
  // Tuned by search over all eight tracks. look: aiming distance. see: how soon a corner is felt. arm: share of the plain
  // cornering limit that calls for a drift. angle: smallest corner (radians) worth one. aim, lead: drift steering gains.
  var K = { look0: 24.5, look1: 0.35, see: 0.473, arm: 1.22, angle: 0.374, end: 0.204, aim: 1.19, lead: 12.5, slide: 4.16, brake: 1220, steer: 9.27 };
  function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

  // Flatten the path by relaxing offsets from the centreline; coarse points first, then blend back.
  function line(T) {
    if (T.line) return T.line;
    var M = Math.max(60, Math.round(T.len / 60)), o = new Float64Array(M), i, k, z, lim = T.half - 30, X = [], Y = [], NX = [], NY = [], lo = [], hi = [];
    for (i = 0; i < M; i++) { var j = Math.round(i * T.n / M) % T.n; X.push(T.x[j]); Y.push(T.y[j]); NX.push(-T.ty[j]); NY.push(T.tx[j]); lo.push(-lim); hi.push(lim); }
    // keep off slow or slippery patches that leave room to pass, and drift towards boost pads
    T.def.zones.forEach(function (q) { var sf = root.PHYSICS.SURFACE[q[0]]; if (q[0] === 'packed' || (sf.top > 0.9 && sf.grip > 0.5) || (q[3] <= -1 && q[4] >= 1)) return;
      for (i = Math.floor(q[1] * M) - 3; i <= q[2] * M + 1; i++) { var m = (i + M) % M; if (q[3] <= -1) lo[m] = Math.max(lo[m], q[4] * T.half + 24); else hi[m] = Math.min(hi[m], q[3] * T.half - 24); } });
    T.def.pads.forEach(function (q) { for (i = -1; i <= 1; i++) { var m = (Math.round(q[0] * M) + i + M) % M, c = q[1] * T.half; lo[m] = Math.max(lo[m], c - 34); hi[m] = Math.min(hi[m], c + 34); } });
    for (k = 0; k < 3000; k++) for (i = 0; i < M; i++) {
      var g = function (q) { q = (q + M) % M; return [X[q] + NX[q] * o[q], Y[q] + NY[q] * o[q]]; };
      var a = g(i - 2), b = g(i - 1), c = g(i), d = g(i + 1), e = g(i + 2), h = 0.16;
      // mostly least bending, a little shortest path
      var tx = (1 - h) * (-a[0] + 4 * b[0] + 4 * d[0] - e[0]) / 6 + h * (b[0] + d[0]) / 2, ty = (1 - h) * (-a[1] + 4 * b[1] + 4 * d[1] - e[1]) / 6 + h * (b[1] + d[1]) / 2;
      o[i] = Math.max(lo[i], Math.min(hi[i], o[i] + 0.7 * ((tx - c[0]) * NX[i] + (ty - c[1]) * NY[i])));
    }
    var L = { o: new Float64Array(T.n), x: new Float64Array(T.n), y: new Float64Array(T.n), k: new Float64Array(T.n) };
    for (i = 0; i < T.n; i++) { var u = i * M / T.n, q = Math.floor(u), r = u - q, w = (1 - Math.cos(r * Math.PI)) / 2; L.o[i] = o[q % M] * (1 - w) + o[(q + 1) % M] * w; }
    for (k = 0; k < 3; k++) { var c2 = L.o.slice(); for (i = 0; i < T.n; i++) { var sum = 0; for (var z = -3; z <= 3; z++) sum += c2[(i + z + T.n) % T.n]; L.o[i] = sum / 7; } }
    for (i = 0; i < T.n; i++) { L.x[i] = T.x[i] - T.ty[i] * L.o[i]; L.y[i] = T.y[i] + T.tx[i] * L.o[i]; }
    for (i = 0; i < T.n; i++) { var p = (i + T.n - 6) % T.n, n = (i + 6) % T.n, a1 = Math.atan2(L.y[i] - L.y[p], L.x[i] - L.x[p]), a2 = Math.atan2(L.y[n] - L.y[i], L.x[n] - L.x[i]);
      L.k[i] = wrap(a2 - a1) / ((Math.hypot(L.x[i] - L.x[p], L.y[i] - L.y[p]) + Math.hypot(L.x[n] - L.x[i], L.y[n] - L.y[i])) / 2); }
    return (T.line = L);
  }

  // The tightest turn a car can hold at speed f without drifting (1 / radius).
  function hold(S, f, grip) { var w = S.turn * (1 - root.PHYSICS.FALL * Math.min(1, f / S.top)); return w * Math.min(1, 0.45 + 0.55 * grip) / Math.max(60, f); }
  function holdSpeed(S, k, grip, drift) { // the speed at which |k| can just be held
    k = Math.abs(k); if (k < 1e-5) return 2000;
    if (drift) return S.turn * 0.92 * K.slide / k;
    var A = S.turn * Math.min(1, 0.45 + 0.55 * grip); return Math.min(2000, A / (k + root.PHYSICS.FALL * A / S.top));
  }

  // pace: how late it brakes. ease: share of top speed it is content with. slide: does it drift. lane: where it likes to
  // sit on the road, -1..1. wobble: size of its line errors. boost: how full the tank must be before it is used
  function brain(style) {
    var b = { pace: 1, slide: true, lane: 0, wobble: 0, boost: 0.6, ease: 1, seed: 1, hold: 0, rev: 0, off: 0 };
    for (var k in style || {}) b[k] = style[k];
    return b;
  }

  function think(b, c, T, t, cars) {
    var L = line(T), S = c.spec, n = T.n, ds = T.ds, f = Math.max(c.f, 60), i, j;
    var out = { gas: true, brake: false, steer: 0, drift: false, boost: false };
    if (b.rev > 0) { b.rev -= 1 / 120; out.gas = false; out.brake = true; return out; }
    if (c.stuck > 0.8) { b.rev = 0.5; c.stuck = 0; }

    // move aside for a slower car ahead
    var want = b.lane * (T.half - 34) + b.wobble * Math.sin(t * 0.9 + b.seed * 2.1) * Math.sin(t * 0.37 + b.seed) * T.half;
    if (cars) for (i = 0; i < cars.length; i++) { var o = cars[i]; if (o === c) continue; var gap = o.dist - c.dist; gap -= Math.round(gap / T.len) * T.len;
      if (gap > 0 && gap < 210 && Math.abs(o.d - c.d) < 52 && c.f > o.f - 20) want += (o.d > L.o[c.i] ? -1 : 1) * 70 * (1 - gap / 260); }
    b.off += (want - b.off) * (1 / 120) * 2.5;

    // aim at a point ahead on the line
    var look = Math.round((K.look0 + f * K.look1) / ds), q = (c.i + look) % n, off = Math.max(-(T.half - 26), Math.min(T.half - 26, L.o[q] + b.off));
    var px = T.x[q] - T.ty[q] * off, py = T.y[q] + T.tx[q] * off, to = Math.atan2(py - c.y, px - c.x), head = wrap(to - c.a), vel = wrap(to - Math.atan2(c.vy, c.vx));

    // the slowest point coming up, with and without a drift
    var grip = root.PHYSICS.SURFACE[root.PHYSICS.surfaceAt(T, c.i, Math.max(-T.half, Math.min(T.half, c.d)), t)].grip, far = Math.round(f * 0.95 / ds), plain = 1e9, slid = 1e9, bend = 0;
    for (j = 0; j < far; j++) { i = (c.i + j) % n; var room = 2 * K.brake * j * ds, kk = L.k[i], v1 = holdSpeed(S, kk, grip, false), v2 = holdSpeed(S, kk, grip, true);
      plain = Math.min(plain, Math.sqrt(v1 * v1 * b.pace * b.pace + room)); slid = Math.min(slid, Math.sqrt(v2 * v2 * b.pace * b.pace + room)); }
    var near = Math.round(f * K.see / ds), sum = 0, dir;
    for (j = 0; j < near; j++) bend += L.k[(c.i + j) % n] / near;
    dir = c.drift || (bend > 0 ? 1 : -1);
    for (j = Math.round(f * 0.08 / ds); j < 90; j++) { var kj = L.k[(c.i + j) % n] * dir; if (kj < 0.0004 && j > near) break; if (kj > 0) sum += kj * ds; } // corner still to come, in radians

    if (c.drift) {
      // How fast the direction of travel must turn, and the slide angle that produces it.
      var turnBy = f * bend + vel * K.aim, slide = S.slide * (0.55 + 0.45 * grip), angle = Math.atan2(turnBy * dir, slide), now = -c.slip * dir;
      var rate = turnBy * dir + K.lead * (angle - now);
      out.steer = Math.max(-1, Math.min(1, (rate / S.turn - 0.60) / 0.42)) * dir;
      b.hold -= 1 / 120;
      out.drift = b.hold > 0 || (sum > K.end && vel * dir > -0.20);
      if (f > slid * 1.06) out.gas = false;
    } else {
      out.steer = Math.max(-1, Math.min(1, head * K.steer));
      if (b.slide && f * Math.abs(bend) > hold(S, f, grip) * f * K.arm && sum > K.angle && head * dir > 0.02 && f > 0.5 * S.top && !c.z) { out.drift = true; b.hold = 0.25; out.steer = dir; }
      var cap = b.slide ? Math.max(plain, slid) : plain;
      if (f > cap * 1.05) { out.gas = false; if (f > cap * 1.13) out.brake = true; }
    }
    // spend the tank on straights
    var str = 0; for (j = 0; j < Math.round(420 / ds); j++) str = Math.max(str, Math.abs(L.k[(c.i + j) % n]));
    out.boost = !c.drift && str < 0.0013 && c.tank > (c.boosting ? 0.01 : b.boost) && Math.abs(head) < 0.2;
    // An easier rival lifts off earlier. That is the only difference: nobody is ever given extra speed.
    if (b.ease < 1 && !c.boosting && c.f > S.top * b.ease) { out.gas = false; out.boost = false; }
    return out;
  }

  // The five rivals. styleFor() mixes in the difficulty.
  var RIVALS = [
    { id: 'nova',  name: 'Nova',  car: 'comet',   paint: '#1fb5b0', style: { lane: 0,     wobble: 0.05, boost: 0.45, ease: 1.00 } },
    { id: 'juno',  name: 'Juno',  car: 'tango',   paint: '#f4b52e', style: { lane: 0.18,  wobble: 0.10, boost: 0.30, ease: 1.00 } },
    { id: 'vex',   name: 'Vex',   car: 'falcon',  paint: '#7b57d1', style: { lane: -0.15, wobble: 0.08, boost: 0.25, ease: 0.99 } },
    { id: 'brick', name: 'Brick', car: 'mammoth', paint: '#d9643a', style: { lane: 0.05,  wobble: 0.07, boost: 0.70, ease: 0.98, slide: false } },
    { id: 'otto',  name: 'Otto',  car: 'pebble',  paint: '#8fbf4a', style: { lane: -0.10, wobble: 0.03, boost: 0.95, ease: 0.97, slide: false } }
  ];
  // Gentle rivals mostly don't drift, so a player who can't yet drift can beat them. Fierce ones drive at their limit.
  var LEVELS = { gentle: { ease: 0.90, slide: false, wobble: 0.05 }, normal: { ease: 0.86, slide: true, wobble: 0.03 }, fierce: { ease: 1, slide: true, wobble: 0 } };
  function styleFor(r, level) {
    var v = LEVELS[level], o = {}; for (var k in r.style) o[k] = r.style[k];
    o.ease = r.style.ease * v.ease; o.wobble = r.style.wobble + v.wobble; o.slide = r.style.slide !== false && v.slide;
    return o;
  }

  root.DRIVER = { RIVALS: RIVALS, LEVELS: LEVELS, styleFor: styleFor, K: K, line: line, brain: brain, think: think };
})(typeof window !== 'undefined' ? window : globalThis);
