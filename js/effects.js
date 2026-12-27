/*
 * effects.js — what the eye gets from what happened: tyre marks, smoke, sparks, rings, shakes and speed lines. Defines the
 * global EFFECTS. It listens to the state and events of the cars and never decides a rule. SCENE draws what is stored here.
 * Success is loud (drift tiers, near misses, passes), ordinary driving is quiet. EFFECTS.calm: reduced motion.
 */
(function (root) {
  'use strict';
  var DT = root.PHYSICS.DT;
  var DIRT = { coast: '232,200,150', city: '150,160,200', snow: '255,255,255', desert: '230,160,100' };

  var SPARK = ['', '90,205,255', '255,176,74', '208,138,255'];
  var still = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  // sparks: { x, y, z, vx, vy, vz, t, life, c }.  rings: { x, y, r, to, t, life, c, w }
  function create(T) { return { T: T, marks: [], puffs: [], sparks: [], rings: [] }; }
  function calm() { return still.matches; }

  function burst(F, x, y, z, n, col, speed, vx, vy, life) {
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, s = speed * (0.35 + Math.random() * 0.8); F.sparks.push({ x: x, y: y, z: z, vx: Math.cos(a) * s + (vx || 0), vy: Math.sin(a) * s + (vy || 0), vz: 60 + Math.random() * 130, t: 0, life: (life || 0.4) * (0.6 + Math.random() * 0.6), c: col }); }
    if (F.sparks.length > 260) F.sparks.splice(0, F.sparks.length - 260);
  }
  function ring(F, x, y, from, to, life, col, w, vx, vy) { F.rings.push({ x: x, y: y, vx: vx || 0, vy: vy || 0, r: from, from: from, to: to, t: 0, life: life, c: col, w: w || 5 }); if (F.rings.length > 24) F.rings.shift(); }

  // What a player's own screen does: shake and zoom belong to the camera m
  function shake(m, px) { if (m && !calm() && root.EFFECTS.shake) m.shake = Math.max(m.shake || 0, px); }

  function puff(F, k, a, r, col) {
    var hang = F.T.world === 'desert' && col ? 2.4 : 0.8; // dust hangs in the desert air
    F.puffs.push({ x: k.x - Math.cos(k.a) * 34 + (Math.random() - 0.5) * 22, y: k.y - Math.sin(k.a) * 34 + (Math.random() - 0.5) * 22,
      vx: k.vx * 0.2 + (Math.random() - 0.5) * 40, vy: k.vy * 0.2 + (Math.random() - 0.5) * 40, r: r, a: a, a0: a, t: 0, life: hang, c: col || '255,240,222' });
    if (F.puffs.length > 190) F.puffs.shift();
  }

  // Once per car per step, after PHYSICS.step
  function follow(F, k) {
    if (k.scrape > 0) k.scrape -= DT;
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

  // m: the camera of the player in this car, if there is one. Rivals get the same sparks, but shake nobody's screen.
  function event(F, k, e, m) {
    var C = Math.cos(k.a), S = Math.sin(k.a), bx = k.x - C * 38, by = k.y - S * 38, i;
    if (e.type === 'spark') { burst(F, bx, by, 6, m ? 12 + e.tier * 4 : 5, SPARK[e.tier], 210, k.vx * 0.7, k.vy * 0.7, 0.42); if (m) ring(F, bx, by, 8, 44 + e.tier * 10, 0.28, SPARK[e.tier], 7, k.vx * 0.8, k.vy * 0.8); }
    if (e.type === 'driftEnd' && e.tier) { burst(F, bx, by, 6, m ? 14 + e.tier * 8 : 6, SPARK[e.tier], 280, k.vx * 0.45, k.vy * 0.45, 0.5); if (m) ring(F, bx, by, 14, 72 + e.tier * 18, 0.4, SPARK[e.tier], 9, k.vx * 0.55, k.vy * 0.55); }
    if (e.type === 'boost' && m) m.kick = 1;
    if (e.type === 'pad') { ring(F, k.x, k.y, 20, 84, 0.34, '108,244,255', 8, k.vx * 0.5, k.vy * 0.5); burst(F, bx, by, 4, 12, '108,244,255', 220, k.vx * 0.4, k.vy * 0.4, 0.42); }
    if (e.type === 'wall' && !(k.scrape > 0)) {
      k.scrape = 0.09; var side = k.d > 0 ? 1 : -1, wx = k.x - F.T.ty[k.i] * side * 18, wy = k.y + F.T.tx[k.i] * side * 18, n = Math.min(24, 5 + e.hit / 16);
      burst(F, wx, wy, 8, n, '255,206,120', 170 + e.hit * 0.6, k.vx * 0.6, k.vy * 0.6, 0.45); shake(m, 2 + Math.min(3, e.hit / 110));
    }
    if (e.type === 'bump' && !(k.scrape > 0)) { k.scrape = 0.12; burst(F, (k.x + e.other.x) / 2, (k.y + e.other.y) / 2, 10, Math.min(14, 3 + e.hit / 25), '255,232,180', 130, k.vx * 0.6, k.vy * 0.6, 0.3); if (e.hit > 90) shake(m, Math.min(4, 1 + e.hit / 90)); }
    if (e.type === 'land') { var d = DIRT[F.T.world]; ring(F, k.x, k.y, 24, 104, 0.46, d, 12, k.vx * 0.5, k.vy * 0.5); for (i = 0; i < 12; i++) { var a = i / 12 * 6.283; F.puffs.push({ x: k.x + Math.cos(a) * 24, y: k.y + Math.sin(a) * 24, vx: Math.cos(a) * 120 + k.vx * 0.3, vy: Math.sin(a) * 120 + k.vy * 0.3, r: 18, a: 0.5, a0: 0.5, t: 0, life: 0.75, c: d }); } shake(m, 2.5); }
  }

  // Speed lines: thin streaks along the edges of the screen, never across the middle where the road is
  function lines(c, v, k, much, t) {
    if (much < 0.03 || calm()) return;
    var s = Math.hypot(k.vx, k.vy) || 1, dx = k.vx / s, dy = k.vy / s, R = Math.hypot(v.w, v.h) / 2, cx = v.x + v.w / 2, cy = v.y + v.h / 2, p = new Path2D();
    for (var i = 0; i < 34; i++) { var u = (t * (2.1 + (i % 5) * 0.3) + i * 0.61803) % 1, q = ((i * 0.38197) % 1 * 2 - 1) * R, along = R - u * 2 * R, x = dx * along - dy * q, y = dy * along + dx * q; if (Math.pow(x / (v.w * 0.40), 2) + Math.pow(y / (v.h * 0.40), 2) < 1) continue; var len = 46 + (i % 4) * 22; p.moveTo(cx + x, cy + y); p.lineTo(cx + x - dx * len, cy + y - dy * len); }
    c.save(); c.beginPath(); c.rect(v.x, v.y, v.w, v.h); c.clip(); c.lineCap = 'round'; c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,' + (0.6 * much).toFixed(3) + ')'; c.stroke(p); c.restore();
  }

  // Once per step
  function age(F) {
    F.sparks = F.sparks.filter(function (p) { p.t += DT; p.x += p.vx * DT; p.y += p.vy * DT; p.z += p.vz * DT; p.vz -= 620 * DT; if (p.z < 0) { p.z = 0; p.vz *= -0.4; } p.vx *= 0.985; p.vy *= 0.985; return p.t < p.life; });
    F.rings = F.rings.filter(function (p) { p.t += DT; p.x += p.vx * DT; p.y += p.vy * DT; var u = p.t / p.life; p.r = p.from + (p.to - p.from) * (1 - (1 - u) * (1 - u)); return u < 1; });
    F.puffs = F.puffs.filter(function (p) { p.t += DT; p.x += p.vx * DT; p.y += p.vy * DT; p.r += 34 * DT; p.a = p.a0 * (1 - p.t / p.life); return p.t < p.life; });
  }

  root.EFFECTS = { create: create, follow: follow, event: event, age: age, puff: puff, lines: lines, calm: calm, shake: true };
})(window);
