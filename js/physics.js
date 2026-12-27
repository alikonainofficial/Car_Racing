/*
 * physics.js — every rule of driving. Defines the global PHYSICS. The game, the rivals and the checker all use it,
 * so a rival can never do anything the player can't. Fixed step: always call step() with DT.
 * No randomness and no clock in here: the same inputs always give the same race.
 */
(function (root) {
  'use strict';
  var DT = 1 / 120;
  var R = 17, NOSE = 19;               // a car is two circles of radius R, NOSE ahead of and behind its centre
  var TIERS = [0.55, 1.25, 2.2];       // seconds of charge for a blue, orange and violet spark
  var BURST = [0, 0.5, 1.05, 1.8];     // seconds of free boost each one pays
  var RISK = { tier: [0, 0.04, 0.09, 0.16], nearMiss: 0.12, slip: 0.16, pass: 0.05 }; // what fills the tank (0..1)
  var FALL = 0.62;                      // how much steering is lost at top speed: this is what makes corners matter
  var BOOST_TOP = 1.27, BOOST_ACC = 900, TANK_MIN = 0.2, TANK_USE = 0.42;

  // top: speed. acc: launch. turn: how fast it steers. grip: how fast sideways motion dies. slide: grip while drifting.
  var CARS = {
    comet:  { name: 'Comet',  top: 600, acc: 520, turn: 2.55, grip: 9.0,  slide: 2.7, charge: 1.00, mass: 1.0 },
    pebble: { name: 'Pebble', top: 582, acc: 640, turn: 2.80, grip: 10.5, slide: 3.2, charge: 0.95, mass: 0.8 },
    falcon: { name: 'Falcon', top: 624, acc: 450, turn: 2.35, grip: 9.0,  slide: 2.6, charge: 0.95, mass: 1.0 },
    tango:  { name: 'Tango',  top: 594, acc: 500, turn: 2.60, grip: 7.5,  slide: 2.3, charge: 1.25, mass: 0.95 },
    mammoth:{ name: 'Mammoth',top: 612, acc: 430, turn: 2.40, grip: 9.5,  slide: 3.0, charge: 0.90, mass: 1.7 },
    volt:   { name: 'Volt',   top: 588, acc: 720, turn: 2.60, grip: 9.0,  slide: 2.7, charge: 1.00, mass: 1.0 }
  };

  // top and grip multiply the car's own; drag is extra slowing per second while above the surface's top speed
  var SURFACE = {
    road:   { top: 1,    grip: 1 },
    wet:    { top: 1,    grip: 0.62 },
    puddle: { top: 0.86, grip: 0.45 },
    ice:    { top: 1,    grip: 0.30 },
    tide:   { top: 0.72, grip: 0.55 },
    sand:   { top: 0.60, grip: 0.70 },
    grass:  { top: 0.62, grip: 0.75 },
    snow:   { top: 0.60, grip: 0.65 },
    curb:   { top: 0.80, grip: 0.90 },
    packed: { top: 0.90, grip: 0.80 }   // a shortcut: slower than road, quicker than sand
  };
  var RUNOFF = { coast: 'sand', city: 'curb', snow: 'snow', desert: 'sand' };
  var TIDE = 8; // seconds from one wave to the next; the strip is under water for the first 3.5

  var LAUNCH = { window: 0.35, burst: 0.6 };             // a well-timed start
  var RESCUE = { stuck: 1.2, wrong: 2, safe: 1 };        // seconds before a lost car is put back, and that it is protected for

  function between(u, a, b) { return a <= b ? u >= a && u <= b : u >= a || u <= b; }

  function surfaceAt(T, i, d, t) {
    var u = i / T.n, side = d / T.half, z = T.def.zones;
    for (var j = 0; j < z.length; j++) {
      if (between(u, z[j][1], z[j][2]) && side >= z[j][3] && side <= z[j][4]) {
        if (z[j][0] === 'tide' && t % TIDE > 3.5) continue;
        return z[j][0];
      }
    }
    if (Math.abs(d) > T.half) return RUNOFF[T.world];
    return T.light === 'rain' ? 'wet' : 'road';
  }

  function spawn(T, spec, u, side) {
    var p = root.TRACKS.at(T, u, side), L = root.TRACKS.locate(T, p.x, p.y, null);
    return { spec: spec, x: p.x, y: p.y, a: p.a, vx: 0, vy: 0, z: 0, vz: 0, f: 0, l: 0, slip: 0,
      i: L.i, d: L.d, s: L.s, dist: L.s > T.len / 2 ? L.s - T.len : L.s, best: 0, lap: 0,
      drift: 0, charge: 0, burst: 0, tank: 0, boosting: false, draft: 0, near: {}, surface: 'road', stuck: 0, wrong: 0, safe: 0, wall: 0, events: [] };
  }

  function tierOf(charge) { return charge >= TIERS[2] ? 3 : charge >= TIERS[1] ? 2 : charge >= TIERS[0] ? 1 : 0; }

  // input: { gas, brake, steer: -1..1, drift, boost }. t: race time in seconds. Fills c.events with what happened.
  function step(c, input, T, t) {
    var S = c.spec, dt = DT, ev = c.events; ev.length = 0;
    var hx = Math.cos(c.a), hy = Math.sin(c.a);
    var f = c.vx * hx + c.vy * hy, l = -c.vx * hy + c.vy * hx, speed = Math.hypot(f, l);
    var air = c.z > 0 || c.vz > 0;
    c.surface = air ? 'air' : surfaceAt(T, c.i, c.d, t);
    var surf = air ? { top: 1, grip: 0 } : SURFACE[c.surface];

    // Boost: free seconds from a drift or a pad first, then the tank while the button is held.
    var was = c.boosting;
    c.boosting = false;
    if (c.burst > 0) { c.burst -= dt; c.boosting = true; }
    else if (input.boost && (was ? c.tank > 0 : c.tank >= TANK_MIN)) { c.tank = Math.max(0, c.tank - TANK_USE * dt); c.boosting = true; }
    if (c.boosting && !was) ev.push({ type: 'boost' });

    var top = S.top * (c.boosting ? surf.top * BOOST_TOP : surf.top) * (1 + 0.05 * c.draft);
    if (!air) {
      if (input.brake) { f -= (f > 0 ? 1050 : 320) * dt; if (f < -170) f = -170; }
      else if (input.gas || c.boosting) { if (speed < top) f += (S.acc + (c.boosting ? BOOST_ACC : 0)) * (1 - Math.pow(f > 0 ? speed / top : 0, 2)) * dt; }
      else f -= f * 0.7 * dt;
      // Judged on the whole speed, sideways part included, so sliding can never be a way past the top speed.
      if (speed > top) { var cut = 1 - (speed - top) / speed * (surf.top < 0.8 ? 3.4 : 2.4) * dt; f *= cut; l *= cut; }
    }

    // Off the road a slide earns nothing and a boost is weak, so cutting a corner through the sand never pays.
    // Drift: press while steering at speed; the direction is fixed until release.
    var steer = Math.max(-1, Math.min(1, input.steer || 0));
    if (!c.drift && input.drift && Math.abs(steer) > 0.25 && f > 0.42 * S.top && !air) { c.drift = steer > 0 ? 1 : -1; c.charge = 0; ev.push({ type: 'drift' }); }
    if (c.drift && (!input.drift || f < 0.3 * S.top || input.brake)) {
      var tier = input.drift || input.brake ? 0 : tierOf(c.charge);
      if (tier) { c.burst = Math.max(c.burst, BURST[tier]); c.tank = Math.min(1, c.tank + RISK.tier[tier]); }
      ev.push({ type: 'driftEnd', tier: tier }); c.drift = 0; c.charge = 0;
    }
    var rate = S.turn * Math.min(1, Math.abs(f) / 150) * (1 - FALL * Math.min(1, Math.abs(f) / S.top)) * (f < 0 ? -1 : 1);
    var w = c.drift ? c.drift * S.turn * (0.60 + 0.42 * steer * c.drift) : steer * rate;
    if (air) w *= 0.25;
    c.a += w * dt;
    if (c.a > Math.PI) c.a -= 2 * Math.PI; else if (c.a < -Math.PI) c.a += 2 * Math.PI;

    // Grip turns sideways motion into forward motion; what it can't convert is lost.
    hx = Math.cos(c.a); hy = Math.sin(c.a);
    var ox = Math.cos(c.a - w * dt), oy = Math.sin(c.a - w * dt), vx = f * ox - l * oy, vy = f * oy + l * ox;
    f = vx * hx + vy * hy; l = -vx * hy + vy * hx;
    if (!air) {
      var l1 = l * Math.exp(-(c.drift ? S.slide * (0.55 + 0.45 * surf.grip) : S.grip * surf.grip) * dt), keep = c.drift ? 0.90 : 0.80;
      f = (f < 0 ? -1 : 1) * Math.sqrt(f * f + (l * l - l1 * l1) * keep); l = l1;
    }
    c.slip = Math.atan2(l, Math.abs(f) + 1);
    if (c.drift) {
      var before = tierOf(c.charge);
      if (surf.top > 0.7) c.charge += dt * S.charge * (0.45 + 1.25 * Math.min(0.7, Math.abs(c.slip)));
      if (tierOf(c.charge) > before) ev.push({ type: 'spark', tier: tierOf(c.charge) });
    }
    c.vx = f * hx - l * hy; c.vy = f * hy + l * hx; c.f = f; c.l = l;
    c.x += c.vx * dt; c.y += c.vy * dt;

    if (air) { c.vz -= 900 * dt; c.z += c.vz * dt; if (c.z <= 0) { c.z = 0; c.vz = 0; ev.push({ type: 'land' }); } }

    // Where are we on the track? Progress only ever moves with the car, so there is nothing to cut.
    var L = root.TRACKS.locate(T, c.x, c.y, c.i), prev = c.s, ds = L.s - prev;
    if (ds > T.len / 2) ds -= T.len; else if (ds < -T.len / 2) ds += T.len;
    c.i = L.i; c.d = L.d; c.s = L.s; c.dist += ds;
    if (c.dist > c.best) { c.best = c.dist; var lap = Math.floor(c.best / T.len); if (lap > c.lap) { c.lap = lap; ev.push({ type: 'lap' }); } }

    // Barrier: slide along it. A glancing touch costs little, a head-on hit costs a lot and ends a drift.
    var lim = T.wall - R;
    if (Math.abs(c.d) > lim) {
      var sg = c.d > 0 ? 1 : -1, nx = -T.ty[c.i] * sg, ny = T.tx[c.i] * sg, over = Math.abs(c.d) - lim, out = c.vx * nx + c.vy * ny;
      c.x -= nx * over; c.y -= ny * over; c.d = sg * lim;
      if (out > 0) {
        c.vx -= nx * out * 1.35; c.vy -= ny * out * 1.35;
        var loss = 1 - Math.min(0.6, 0.012 + out / 420); c.vx *= loss; c.vy *= loss;
        var ta = Math.atan2(T.ty[c.i], T.tx[c.i]), da = Math.atan2(Math.sin(ta - c.a), Math.cos(ta - c.a));
        c.a += da * Math.min(1, out / 500);
        if (out > 60) { ev.push({ type: 'wall', hit: out }); c.wall++; if (c.drift && out > 140) { c.drift = 0; c.charge = 0; } }
      }
    }

    // Pads and ramps fire when the car crosses them.
    var pads = T.def.pads, ramps = T.def.ramps, k, at;
    function crossed(u) { at = u * T.len; var a = prev, b = prev + ds; return (a < at && b >= at) || (a < at + T.len && b >= at + T.len) || (a < at - T.len && b >= at - T.len); }
    if (!air && ds > 0) {
      for (k = 0; k < pads.length; k++) if (crossed(pads[k][0]) && Math.abs(c.d - pads[k][1] * T.half) < 44) { c.burst = Math.max(c.burst, 0.8); ev.push({ type: 'pad' }); }
      for (k = 0; k < ramps.length; k++) if (crossed(ramps[k][0]) && c.d >= ramps[k][1] * T.half && c.d <= ramps[k][2] * T.half && f > 200) { c.vz = 90 + f * 0.42; c.z = 0.01; ev.push({ type: 'jump' }); }
    }
    c.stuck = input.gas && Math.abs(c.f) < 40 ? c.stuck + dt : 0;
    c.wrong = c.vx * T.tx[c.i] + c.vy * T.ty[c.i] < -40 && Math.cos(c.a) * T.tx[c.i] + Math.sin(c.a) * T.ty[c.i] < 0 ? c.wrong + dt : 0; // facing and moving backwards
    if (c.safe > 0) c.safe -= dt;
    return ev;
  }

  // early: how long before GO the throttle was pressed, in seconds. Only a press in the last moment pays.
  function launch(c, early) { if (!(early >= 0 && early <= LAUNCH.window)) return false; c.burst = LAUNCH.burst; return true; }

  // A car that has been against a wall, or going the wrong way, for too long is put back on the road where it is: standing,
  // facing forward, and untouchable for a second.
  function lost(c) { return c.stuck >= RESCUE.stuck || c.wrong >= RESCUE.wrong; }
  function rescue(c, T) {
    c.x = T.x[c.i]; c.y = T.y[c.i]; c.a = Math.atan2(T.ty[c.i], T.tx[c.i]); c.dist += c.i * T.ds - c.s; c.s = c.i * T.ds; c.d = 0;
    c.vx = c.vy = c.f = c.l = c.slip = c.z = c.vz = c.drift = c.charge = c.burst = c.stuck = c.wrong = 0; c.boosting = false; c.safe = RESCUE.safe;
  }

  // Contacts, slipstream and near misses between cars. Call once per step after every car has moved.
  function interact(cars, T) {
    var i, j, p, q;
    for (i = 0; i < cars.length; i++) cars[i].pull = 0;
    for (i = 0; i < cars.length; i++) for (j = i + 1; j < cars.length; j++) {
      var A = cars[i], B = cars[j], dx = B.x - A.x, dy = B.y - A.y, dd = dx * dx + dy * dy;
      if (dd > 90000 || A.ghost || B.ghost || A.safe > 0 || B.safe > 0 || Math.abs(A.z - B.z) > 26) continue;
      var touched = false;
      if (dd < 5600) for (p = -1; p <= 1; p += 2) for (q = -1; q <= 1; q += 2) {
        var ax = A.x + Math.cos(A.a) * NOSE * p, ay = A.y + Math.sin(A.a) * NOSE * p, bx = B.x + Math.cos(B.a) * NOSE * q, by = B.y + Math.sin(B.a) * NOSE * q;
        var ex = bx - ax, ey = by - ay, e = Math.hypot(ex, ey);
        if (e >= 2 * R || e === 0) continue;
        touched = true; ex /= e; ey /= e;
        var ma = A.spec.mass, mb = B.spec.mass, tot = ma + mb, push = (2 * R - e);
        A.x -= ex * push * mb / tot; A.y -= ey * push * mb / tot; B.x += ex * push * ma / tot; B.y += ey * push * ma / tot;
        var rel = (A.vx - B.vx) * ex + (A.vy - B.vy) * ey;
        if (rel > 0) { var im = rel * 1.3 * ma * mb / tot; A.vx -= ex * im / ma; A.vy -= ey * im / ma; B.vx += ex * im / mb; B.vy += ey * im / mb;
          if (rel > 40) { A.events.push({ type: 'bump', hit: rel, other: B }); B.events.push({ type: 'bump', hit: rel, other: A }); } }
      }
      pair(A, B, touched, T); pair(B, A, touched, T);
    }
    for (i = 0; i < cars.length; i++) { var c = cars[i]; c.draft += ((c.pull ? 1 : 0) - c.draft) * Math.min(1, DT * (c.pull ? 2.2 : 3)); if (c.pull) c.tank = Math.min(1, c.tank + RISK.slip * DT); }
  }
  // A follows B: slipstream. A has just gone past B without touching: near miss.
  function pair(A, B, touched, T) {
    var hx = Math.cos(B.a), hy = Math.sin(B.a), dx = A.x - B.x, dy = A.y - B.y, along = dx * hx + dy * hy, side = -dx * hy + dy * hx;
    if (along < -50 && along > -260 && Math.abs(side) < 26 && A.f > 380 && B.f > 300) A.pull = 1;
    var id = B.id === undefined ? 0 : B.id, m = A.near[id];
    if (along < -45 && along > -140) A.near[id] = 1;                       // came from behind
    else if (m && touched) A.near[id] = 0;
    else if (m && along > 45) { A.near[id] = 0; if (along < 140) { A.tank = Math.min(1, A.tank + RISK.pass); A.events.push({ type: 'pass', other: B }); if (Math.abs(side) < 62 && A.f - B.f > 25) { A.tank = Math.min(1, A.tank + RISK.nearMiss); A.events.push({ type: 'nearMiss', other: B }); } } }
  }

  root.PHYSICS = { DT: DT, R: R, NOSE: NOSE, TIERS: TIERS, BURST: BURST, RISK: RISK, TANK_MIN: TANK_MIN, FALL: FALL, TIDE: TIDE, CARS: CARS, SURFACE: SURFACE, RUNOFF: RUNOFF,
    surfaceAt: surfaceAt, spawn: spawn, step: step, interact: interact, launch: launch, lost: lost, rescue: rescue, LAUNCH: LAUNCH, RESCUE: RESCUE, tierOf: tierOf };
})(typeof window !== 'undefined' ? window : globalThis);
