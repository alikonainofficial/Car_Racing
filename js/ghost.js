/*
 * ghost.js — recorded laps for the time trial: yours and the medals'. Defines the global GHOST.
 * A lap is { time, car, paint, hz, samples: [x, y, a, …], splits: [8 times] }: x and y in whole pixels, a in 1/100 rad.
 * Sample k is the car k / hz seconds after GO. splits[k] is the time at (k + 1) / 8 of the lap; the last one is the finish.
 */
(function (root) {
  'use strict';
  var HZ = 20, PARTS = 8;
  var MEDALS = [{ id: 'bronze', name: 'Bronze', icon: '🥉', paint: '#c98a52' }, { id: 'silver', name: 'Silver', icon: '🥈', paint: '#c3cede' }, { id: 'gold', name: 'Gold', icon: '🥇', paint: '#f2c64b' }, { id: 'ace', name: 'Ace', icon: '🏆', paint: '#c58bff' }];

  // 0 for no medal, then 1 bronze, 2 silver, 3 gold, 4 ace
  function medalFor(T, time) { var n = 0; T.def.medals.forEach(function (m, i) { if (time <= m) n = i + 1; }); return n; }

  // Call step(car, t) before every physics step, and done(car, t) on the finish.
  function recorder() {
    var s = [], splits = [], n = 0;
    return {
      splits: splits,
      step: function (c, t) { while (t >= n / HZ - 1e-9) { s.push(Math.round(c.x), Math.round(c.y), Math.round(c.a * 100)); n++; } },
      // Returns the number of the point just passed (0..7), or -1
      pass: function (c, T, t) { if (splits.length < PARTS && c.dist >= (splits.length + 1) / PARTS * T.len) { splits.push(+t.toFixed(3)); return splits.length - 1; } return -1; },
      // A little of the road beyond the line, so that the ghost is seen to cross it
      done: function (c, t, car, paint) {
        for (var i = 0; i < 12; i++, n++) s.push(Math.round(c.x + c.vx * (n / HZ - t)), Math.round(c.y + c.vy * (n / HZ - t)), Math.round(c.a * 100));
        return { time: +t.toFixed(3), car: car, paint: paint, hz: HZ, samples: s, splits: splits };
      }
    };
  }

  // Where a recorded car is at race time t. rate stretches the lap: above 1 plays it faster.
  function player(lap, rate) {
    rate = rate || 1;
    return {
      time: lap.time / rate, car: lap.car, paint: lap.paint, splits: lap.splits.map(function (v) { return v / rate; }),
      at: function (t) {
        var s = lap.samples, f = Math.max(0, t * rate) * lap.hz, i = Math.floor(f), j = i * 3, k = f - i;
        if (j + 5 >= s.length) return null;
        var a0 = s[j + 2] / 100, a1 = s[j + 5] / 100;
        return { x: s[j] + (s[j + 3] - s[j]) * k, y: s[j + 1] + (s[j + 4] - s[j + 1]) * k, a: a0 + Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) * k };
      }
    };
  }

  // The best computer driver takes the track once; each medal's ghost is that lap stretched to the medal's time.
  function medal(T, which) {
    if (!T.model) {
      var P = root.PHYSICS, c = P.spawn(T, P.CARS.comet, -0.004, 0), b = root.DRIVER.brain({}), r = recorder(), t = 0;
      while (c.lap < 1 && t < 120) { r.step(c, t); P.step(c, root.DRIVER.think(b, c, T, t), T, t); t += P.DT; r.pass(c, T, t); }
      T.model = r.done(c, t, 'comet', '');
    }
    var p = player(T.model, T.model.time / T.def.medals[which]);
    p.paint = MEDALS[which].paint; p.name = MEDALS[which].name; return p;
  }

  function valid(d) {
    var num = function (v) { return typeof v === 'number' && isFinite(v); };
    return !!d && num(d.time) && d.time > 0 && d.hz === HZ && Array.isArray(d.samples) && d.samples.length >= 6 && d.samples.length % 3 === 0 && d.samples.every(num) &&
      Array.isArray(d.splits) && d.splits.length === PARTS && d.splits.every(num) && !!root.PHYSICS.CARS[d.car];
  }
  function load(id) { var d = root.Arcade.store.get('lap.' + id, null); return valid(d) ? d : null; }
  function save(id, lap) { root.Arcade.store.set('lap.' + id, lap); }

  root.GHOST = { HZ: HZ, MEDALS: MEDALS, medalFor: medalFor, recorder: recorder, player: player, medal: medal, valid: valid, load: load, save: save };
})(typeof window !== 'undefined' ? window : globalThis);
