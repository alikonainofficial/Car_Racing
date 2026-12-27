/* lib.js — loads the game's own driving code into Node and runs laps and races with it. Used by the other tools. */
'use strict';
const path = require('path');
['tracks', 'physics', 'driver'].forEach(f => require(path.join(__dirname, '..', 'js', f + '.js')));
const { TRACKS, PHYSICS, DRIVER } = globalThis;

// A stand-in for an ordinary person at a keyboard. Looks well ahead, decides about 8 times a second, acts 0.2 s late, and
// presses keys fully on or off. drifts: uses the drift key in clear corners, and lets go late or early at random.
function person(drifts, seed = 1) {
  const queue = []; let clock = 0, s = 0, now = { gas: true, brake: false, steer: 0, drift: false, boost: false }, r = seed * 7919 % 2147483647, hold = 0, dir = 0;
  const rnd = () => (r = r * 16807 % 2147483647) / 2147483647, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  return (c, T) => {
    clock += PHYSICS.DT; hold -= PHYSICS.DT;
    if (clock > 0.12) {
      clock = 0; const late = 0.2, f = Math.max(80, c.f), w = c.w || 0, x = c.x + c.vx * late, y = c.y + c.vy * late, a = c.a + w * late, L = DRIVER.line(T);
      const n = T.n, i = (c.i + Math.round((f * late + 70 + f * 0.42) / T.ds)) % n, e = wrap(Math.atan2(L.y[i] - y, L.x[i] - x) - a) + (rnd() - 0.5) * 0.10;
      let bend = 0, far = Math.round(f * 0.7 / T.ds); for (let j = 0; j < far; j++) bend += L.k[(c.i + Math.round(f * late / T.ds) + j) % n] * T.ds;
      const want = { gas: true, brake: false, steer: Math.abs(e) < 0.09 ? 0 : Math.sign(e), drift: false, boost: c.tank > 0.6 && Math.abs(bend) < 0.15 };
      if (Math.abs(bend) > 1.25 && f > 470) want.gas = false; if (Math.abs(bend) > 1.6 && f > 480) want.brake = !drifts;
      if (drifts) { if (hold <= 0 && Math.abs(bend) > 0.62 && f > 300 && Math.sign(bend) === Math.sign(e)) { hold = 0.45 + rnd() * 0.25; dir = Math.sign(bend); } if (hold > 0 || (now.drift && Math.abs(bend) > 0.35 && Math.sign(bend) === dir)) { want.drift = true; if (e * dir > 0.02) want.steer = dir; else if (e * dir < -0.10) want.steer = -dir; else want.steer = 0; } }
      queue.push({ at: late, i: want });
    }
    queue.forEach(q => { q.at -= PHYSICS.DT; }); while (queue.length && queue[0].at <= 0) now = queue.shift().i;
    s += (now.steer - s) * Math.min(1, PHYSICS.DT * 14); return { ...now, steer: Math.abs(s) < 0.02 ? 0 : s };
  };
}

// One standing-start time trial lap. mash: never lift, never brake, never drift.
function lap(id, car, style, mash, laps = 1, filter = null) {
  const T = TRACKS.get(id), c = PHYSICS.spawn(T, PHYSICS.CARS[car], -0.004, 0), b = DRIVER.brain(mash ? { slide: false, pace: 9, boost: 9 } : style);
  const r = { time: 0, laps: [], drifts: 0, violet: 0, walls: 0, off: 0, jumps: 0, top: 0 }; let t = 0, last = 0, n = 0;
  while (r.laps.length < laps && t < 240) {
    let input = DRIVER.think(b, c, T, t); if (filter) input = filter(c, T); if (mash) { input.gas = true; input.brake = false; }
    const a0 = c.a, evs = PHYSICS.step(c, input, T, t); c.w = Math.atan2(Math.sin(c.a - a0), Math.cos(c.a - a0)) / PHYSICS.DT;
    for (const e of evs) {
      if (e.type === 'lap') { r.laps.push(t + PHYSICS.DT - last); last = t + PHYSICS.DT; }
      if (e.type === 'driftEnd' && e.tier) r.drifts++; if (e.type === 'driftEnd' && e.tier === 3) r.violet++; if (e.type === 'wall') r.walls++; if (e.type === 'jump') r.jumps++;
    }
    t += PHYSICS.DT; n++; if (Math.abs(c.d) > T.half) r.off++; r.top = Math.max(r.top, c.f);
  }
  r.time = r.laps[0] || Infinity; r.off /= n; r.x = c.x; r.y = c.y; return r;
}

// A full race: the five rivals plus a sixth driver standing in for the player.
function race(id, level, you = {}, laps = 3) {
  const T = TRACKS.get(id), field = DRIVER.RIVALS.map(r => ({ name: r.name, car: r.car, style: DRIVER.styleFor(r, level) }));
  field.push({ name: 'You', car: 'comet', style: you });
  const cars = [], brains = [], finish = [], count = {}; let t = 0, lead = -1, changes = 0;
  field.forEach((r, i) => { const c = PHYSICS.spawn(T, PHYSICS.CARS[r.car], -(60 + (i >> 1) * 110 + (i % 2) * 55) / T.len, i % 2 ? 0.42 : -0.42); c.id = i; c.name = r.name; cars.push(c); brains.push(DRIVER.brain({ ...r.style, seed: i * 3.7 + 1 })); });
  const tally = e => { count[e.type] = (count[e.type] || 0) + 1; };
  while (finish.length < cars.length && t < 400) {
    cars.forEach((c, i) => { for (const e of PHYSICS.step(c, DRIVER.think(brains[i], c, T, t, cars), T, t)) { if (!c.ghost) tally(e); if (e.type === 'lap' && c.lap === laps) { finish.push({ name: c.name, time: t }); c.ghost = true; } } });
    const seen = cars.map(c => c.events.length); PHYSICS.interact(cars, T); cars.forEach((c, i) => c.events.slice(seen[i]).forEach(tally));
    if (!finish.length) { const a = cars.reduce((m, c, i) => c.dist > cars[m].dist ? i : m, 0); if (a !== lead) { lead = a; changes++; } }
    t += PHYSICS.DT;
  }
  return { finish, changes: changes - 1, count };
}
module.exports = { TRACKS, PHYSICS, DRIVER, lap, race, person };
