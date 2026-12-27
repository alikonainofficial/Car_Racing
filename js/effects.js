/*
 * effects.js — what the eye gets from what happened: tyre marks, smoke and dust. Defines the global EFFECTS.
 * It listens to the state and events of the cars and never decides a rule. SCENE draws what is stored here.
 */
(function (root) {
  'use strict';
  var DT = root.PHYSICS.DT;
  var DIRT = { coast: '232,200,150', city: '150,160,200', snow: '255,255,255', desert: '230,160,100' };

  function create(T) { return { T: T, marks: [], puffs: [] }; }

  function puff(F, k, a, r, col) {
    var hang = F.T.world === 'desert' && col ? 2.4 : 0.8; // dust hangs in the desert air
    F.puffs.push({ x: k.x - Math.cos(k.a) * 34 + (Math.random() - 0.5) * 22, y: k.y - Math.sin(k.a) * 34 + (Math.random() - 0.5) * 22,
      vx: k.vx * 0.2 + (Math.random() - 0.5) * 40, vy: k.vy * 0.2 + (Math.random() - 0.5) * 40, r: r, a: a, a0: a, t: 0, life: hang, c: col || '255,240,222' });
    if (F.puffs.length > 190) F.puffs.shift();
  }

  // Once per car per step, after PHYSICS.step
  function follow(F, k) {
    if ((k.drift || Math.abs(k.slip) > 0.22) && k.f > 200 && !k.z) {
      var hx = Math.cos(k.a), hy = Math.sin(k.a), w = [-14, 14].map(function (s) { return [k.x - hx * 26 - hy * s, k.y - hy * 26 + hx * s]; });
      if (k.tr) w.forEach(function (p, i) { if (Math.hypot(p[0] - k.tr[i][0], p[1] - k.tr[i][1]) > 14) { F.marks.push([k.tr[i][0], k.tr[i][1], p[0], p[1], 0.34]); k.tr[i] = p; } });
      else k.tr = w;
      if (F.marks.length > 1400) F.marks.splice(0, 60);
      if (Math.random() < 0.28) { if (F.T.world === 'snow' || F.T.world === 'desert') puff(F, k, 0.45, 15, DIRT[F.T.world]); else puff(F, k, F.T.light === 'rain' ? 0.24 : 0.36, 15, F.T.light === 'rain' ? '170,200,255' : null); }
    } else k.tr = null;
    var off = Math.abs(k.d) > F.T.half || k.surface === 'sand' || k.surface === 'packed' || k.surface === 'snow';
    if (off && k.f > 160 && !k.z && Math.random() < 0.3) puff(F, k, 0.42, 17, DIRT[F.T.world]);
    else if ((k.surface === 'puddle' || k.surface === 'tide') && k.f > 160 && Math.random() < 0.4) puff(F, k, 0.4, 14, '205,235,255');
  }

  function event(F, k, e) {
    if (e.type === 'land') for (var i = 0; i < 10; i++) puff(F, k, 0.5, 26, DIRT[F.T.world]);
  }

  // Once per step
  function age(F) {
    F.puffs = F.puffs.filter(function (p) { p.t += DT; p.x += p.vx * DT; p.y += p.vy * DT; p.r += 34 * DT; p.a = p.a0 * (1 - p.t / p.life); return p.t < p.life; });
  }

  root.EFFECTS = { create: create, follow: follow, event: event, age: age, puff: puff };
})(window);
