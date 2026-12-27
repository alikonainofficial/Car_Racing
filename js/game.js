/*
 * game.js — the state machine, the loop, the camera and the picture-in-front (HUD).
 * States: menu → race → result. Rules live in physics.js, drivers in driver.js, drawing in scene.js.
 */
(function () {
  'use strict';
  var DT = PHYSICS.DT, store = Arcade.store, input = Arcade.input;
  var FONT = '"Pixelify Sans", "Silkscreen", "Courier New", monospace';
  var PAGE = { coast: '#0d2530', city: '#12101f', snow: '#1a2740', desert: '#2b1416' };
  var LEVEL = { gentle: 'Gentle', normal: 'Normal', fierce: 'Fierce' }, MODE = { race: 'Race', trial: 'Time trial' };

  var coarse = Arcade.touch.isCoarse(), portrait = coarse && innerHeight > innerWidth;
  var W = portrait ? 720 : 1280, H = portrait ? 960 : 720;
  document.getElementById('gameCanvas').getContext('2d', { alpha: false }); // nothing shines through: cheaper to put on screen
  Arcade.init({ game: 'racing', title: 'Car Racing', width: W, height: H, onRestart: restart, onPauseChange: onPause });
  UI.init();
  document.documentElement.style.setProperty('--ar', W / H);

  var pick = { track: 'coast-1', mode: 'race', level: 'gentle', car: 'comet', paint: 'crimson', ghost: 'best' };
  var G = null, auto = false, hudK = 1, detail = 2, fixed = false, clock = 0;

  // ------------------------------------------------------------------ controls
  var KEYS = [
    { gas: ['KeyW'], brake: ['KeyS'], left: ['KeyA'], right: ['KeyD'], drift: ['Space'], boost: ['KeyE'] },
    { gas: ['ArrowUp'], brake: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], drift: ['Slash', 'Numpad0'], boost: ['Period', 'Enter'] }
  ];
  KEYS.forEach(function (s) { for (var k in s) input.capture(s[k]); });

  // Who drove last: 'touch' holds the throttle by itself. Any driving key or gamepad button takes over.
  var hands = coarse ? 'touch' : 'keys';
  addEventListener('keydown', function (e) { if (KEYS.some(function (s) { return s.gas.concat(s.left, s.right).indexOf(e.code) >= 0; })) hands = 'keys'; }, true);
  if (coarse) UI.touch(function () { hands = 'touch'; });

  // Gamepads. Standard layout: triggers drive, left stick or d-pad steers, A drifts, X boosts, Back restarts, Start pauses.
  var pads = [], padWas = {};
  function pollPads() {
    var list = navigator.getGamepads ? navigator.getGamepads() : [];
    pads = []; for (var i = 0; i < list.length; i++) if (list[i] && list[i].connected) pads.push(list[i]);
    pads.forEach(function (g) {
      var was = padWas[g.index] || {}, x = g.axes[0] || 0, y = g.axes[1] || 0, b = function (n) { return !!(g.buttons[n] && g.buttons[n].pressed); };
      var is = { up: b(12) || y < -0.6, down: b(13) || y > 0.6, left: b(14) || x < -0.6, right: b(15) || x > 0.6, a: b(0), b: b(1), back: b(8), start: b(9) };
      var hit = function (k) { return is[k] && !was[k]; };
      padWas[g.index] = is;
      if (UI.open()) { [['up', 'ArrowUp'], ['down', 'ArrowDown'], ['left', 'ArrowLeft'], ['right', 'ArrowRight'], ['a', 'Enter'], ['b', 'Escape'], ['back', 'KeyR']].forEach(function (m) { if (hit(m[0])) UI.nav(m[1]); }); if (hit('start') && Arcade.isPaused()) UI.nav('Escape'); }
      else if (hit('back')) Arcade.restart(); else if (hit('start')) Arcade.togglePause();
    });
  }
  function padInput(list) {
    var o = { gas: false, brake: false, steer: 0, drift: false, boost: false };
    list.forEach(function (g) {
      var v = function (n) { return g.buttons[n] ? g.buttons[n].value : 0; }, x = g.axes[0] || 0;
      x = Math.abs(x) < 0.15 ? 0 : (Math.abs(x) - 0.15) / 0.85 * (x < 0 ? -1 : 1);
      o.gas = o.gas || v(7) > 0.2; o.brake = o.brake || v(6) > 0.2; o.drift = o.drift || v(0) > 0.5; o.boost = o.boost || v(2) > 0.5;
      o.steer += x + (v(15) > 0.5 ? 1 : 0) - (v(14) > 0.5 ? 1 : 0);
    });
    if (o.gas || o.brake || o.steer) hands = 'pad';
    return o;
  }

  function on(sets, what) { return sets.some(function (s) { return s[what].some(input.isDown); }); }
  // One player may use either key set. Steering is smoothed so that a tap is a nudge and a hold is full lock.
  function read(p) {
    var sets = p.who == null ? KEYS : [KEYS[p.who]], g = padInput(p.who == null ? pads : pads.slice(p.who, p.who + 1)), h = p.who ? {} : UI.hold;
    var want = (on(sets, 'right') || h.right ? 1 : 0) - (on(sets, 'left') || h.left ? 1 : 0) + g.steer;
    p.st += (Math.max(-1, Math.min(1, want)) - p.st) * Math.min(1, DT * 14);
    var brake = on(sets, 'brake') || g.brake || !!h.brake;
    return { gas: on(sets, 'gas') || g.gas || (hands === 'touch' && !brake), brake: brake, steer: Math.abs(p.st) < 0.02 ? 0 : p.st, drift: on(sets, 'drift') || g.drift || !!h.drift, boost: on(sets, 'boost') || g.boost || !!h.boost };
  }

  // ------------------------------------------------------------------ a race
  function addCar(name, car, paint, u, side) {
    var c = PHYSICS.spawn(G.T, PHYSICS.CARS[car], u, side);
    c.id = G.cars.length; c.name = name; c.shape = car; c.paint = paint; c.done = 0;
    c.px = c.x; c.py = c.y; c.pz = 0; c.pa = c.a; // where it was one step ago, for blending
    G.cars.push(c); return c;
  }
  function addPlayer(name, car, paint, u, side, who) {
    var c = addCar(name, car, paint, u, side); c.st = 0; c.who = who; c.player = true;
    G.players.push(c); G.cams.push({ x: c.x, y: c.y, lx: Math.cos(c.a) * 120, ly: Math.sin(c.a) * 120, zoom: 1 });
  }

  // wait: seconds of countdown
  function begin(wait) {
    var T = TRACKS.get(pick.track);
    G = { T: T, mode: pick.mode, level: pick.level, laps: pick.mode === 'trial' ? 1 : 3, state: 'race', cars: [], players: [], cams: [], order: [], msgs: [], count: wait, t: 0, acc: 0, clock: 0, fx: EFFECTS.create(T) };
    if (pick.mode === 'trial') { addPlayer('You', pick.car, ART.PAINT[pick.paint], -0.004, 0); haunt(T); }
    else {
      var slot = function (i) { return [-(60 + (i >> 1) * 110 + (i % 2) * 55) / T.len, i % 2 ? 0.42 : -0.42]; };
      DRIVER.RIVALS.forEach(function (r, i) { var s = slot(i), c = addCar(r.name, r.car, r.paint, s[0], s[1]), st = DRIVER.styleFor(r, pick.level); st.seed = i * 3.7 + 1; c.brain = DRIVER.brain(st); });
      var s = slot(5); addPlayer('You', pick.car, ART.PAINT[pick.paint], s[0], s[1]);
    }
    document.documentElement.style.setProperty('--page', PAGE[T.world]);
    SCENE.warm(T, view(0), wait > 1 || !T.scene ? 1e9 : 0); UI.close(); document.body.classList.remove('cr-menu');
  }
  // Your best lap is the ghost. Before there is one, or if you ask for it, it is the next medal you need.
  function haunt(T) {
    var best = GHOST.load(T.id), next = Math.min(3, best ? GHOST.medalFor(T, best.time) : 0);
    G.best = best; G.next = next; G.rec = GHOST.recorder();
    if (best && pick.ghost === 'best') { G.ghost = GHOST.player(best); G.ghost.paint = ART.PAINT[best.paint] || ART.PAINT.crimson; G.ghost.name = 'Your best'; }
    else G.ghost = GHOST.medal(T, next);
  }
  function start() { input.down = {}; for (var k in UI.hold) UI.hold[k] = false; begin(3); Arcade.pause(false); }
  function restart() { if (G && G.state !== 'menu') begin(pick.mode === 'trial' ? 1 : 3); } // keys that are held stay held

  // Before GO: remember when each player last pressed the throttle. Touch drives by itself, so there the boost button counts.
  function waiting(dt) {
    G.count -= dt;
    G.players.forEach(function (p) { var i = read(p), g = hands === 'touch' ? i.boost : i.gas; if (g && !p.gasWas) p.gasAt = Math.max(0, G.count); if (!g) p.gasAt = undefined; p.gasWas = g; });
    if (G.count > 0) return;
    G.count = 0; G.go = G.clock;
    if (!auto) G.players.forEach(function (p) { p.st = 0; if (PHYSICS.launch(p, p.gasAt)) say(p, 'Perfect start', '#8affc8'); });
  }

  // The part of the canvas that player i sees
  function view(i) { var n = G ? Math.max(1, G.players.length) : 1; return { x: i * W / n, y: 0, w: W / n, h: H }; }

  function think(c) { return (c.inp = wish(c)); }
  function wish(c) {
    if (c.brain) return DRIVER.think(c.brain, c, G.T, G.t, G.cars);
    if (c.done || auto) return DRIVER.think(c.bot || (c.bot = DRIVER.brain({ seed: 5 * 3.7 + 1 })), c, G.T, G.t, G.cars);
    return read(c);
  }

  // One fixed step of the whole race. The order of things is the same as in tools/lib.js, so lap times match it.
  function tick() {
    var p0 = G.players[0];
    if (G.rec && !p0.done) G.rec.step(p0, G.t);
    G.cars.forEach(function (c) {
      c.px = c.x; c.py = c.y; c.pz = c.z; c.pa = c.a;
      PHYSICS.step(c, think(c), G.T, G.t).forEach(function (e) { if (e.type === 'lap') lapDone(c); });
      if (PHYSICS.lost(c)) PHYSICS.rescue(c, G.T);
    });
    if (G.rec && !p0.done || G.fresh) point(p0);
    PHYSICS.interact(G.cars, G.T);
    G.cars.forEach(function (c) { EFFECTS.follow(G.fx, c); pose(c); c.events.forEach(function (e) { happened(c, e); }); });
    EFFECTS.age(G.fx);
    G.t += DT;
  }

  // One of the 8 points round the lap: how far ahead of the ghost, or behind it?
  function point(p) {
    var i = G.rec.pass(p, G.T, G.t + DT); if (i < 0) return;
    var d = G.rec.splits[i] - G.ghost.splits[i];
    G.gap = { d: d, at: G.clock };
    if (G.fresh) { // the finish
      G.fresh = false; G.lap = G.rec.done(p, p.done, p.shape, pick.paint);
      G.medal = GHOST.medalFor(G.T, p.done); G.record = !G.best || p.done < G.best.time;
      if (G.record) GHOST.save(G.T.id, G.lap);
      store.bumpPlays();
    }
  }
  function signed(d) { return (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2); }

  // How the body sits: it rolls outwards in a corner, by a pixel or two, and the front wheels follow the steering
  function pose(c) {
    var i = c.inp || {}, roll = Math.max(-2, Math.min(2, (c.drift ? c.drift * -1.6 : 0) - (i.steer || 0) * c.f / 620 * 1.5));
    c.roll = (c.roll || 0) + (roll - (c.roll || 0)) * 0.08;
    var turn = c.drift ? -c.slip * 1.6 + (i.steer || 0) * 0.3 : (i.steer || 0); c.wheel = (c.wheel || 0) + (Math.max(-1, Math.min(1, turn)) - (c.wheel || 0)) * 0.14;
    c.squash = Math.max(0, (c.squash || 0) - DT / 0.22);
    c.events.forEach(function (e) { if (e.type === 'land') c.squash = 1; });
  }

  function lapDone(c) {
    if (c.done) return;
    if (c.lap >= G.laps) {
      c.done = G.t + DT; G.order.push(c);
      if (G.mode !== 'trial') c.ghost = true; // it drives on, but blocks nobody
      if (c.player) { G.fresh = G.mode === 'trial'; say(c, G.mode === 'trial' ? c.done.toFixed(2) + ' s' : 'Finished ' + nth(G.order.length)); G.endAt = G.clock + 1.6; }
    } else if (c.player) say(c, c.lap === G.laps - 1 ? 'Final lap' : 'Lap ' + (c.lap + 1));
  }

  function happened(c, e) {
    EFFECTS.event(G.fx, c, e);
    if (!c.player || c.done) return;
    if (e.type === 'driftEnd' && e.tier) say(c, ['', 'Nice', 'Great', 'Perfect'][e.tier] + ' drift', ['', '#6fd0ff', '#ffb04a', '#d08aff'][e.tier]);
    if (e.type === 'nearMiss') say(c, 'Near miss!', '#8affc8');
  }

  function say(c, text, col) { G.msgs = G.msgs.filter(function (m) { return m.c !== c; }); G.msgs.push({ c: c, text: text, col: col || '#ffd58a', at: G.clock }); }
  function nth(n) { return n + (['st', 'nd', 'rd'][n - 1] || 'th'); }
  function place(c) { return 1 + G.cars.filter(function (o) { return o !== c && (o.done ? !c.done || o.done < c.done : !c.done && o.dist > c.dist); }).length; }

  // ------------------------------------------------------------------ loop
  function update(dt) {
    if (!G || G.state === 'menu') return;
    G.clock += dt;
    if (G.count > 0) { waiting(dt); G.players.forEach(function (c, i) { follow(c, G.cams[i], dt); }); return; }
    G.acc += dt;
    while (G.acc >= DT) { tick(); G.acc -= DT; }
    G.players.forEach(function (c, i) { follow(c, G.cams[i], dt); });
    if (G.state === 'race' && G.endAt && G.clock > G.endAt) { G.state = 'result'; showResult(); }
  }

  function blend(c) { // between the last two steps, so 60, 90 and 144 Hz screens all look smooth
    var k = G.acc / DT, da = Math.atan2(Math.sin(c.a - c.pa), Math.cos(c.a - c.pa));
    return { x: c.px + (c.x - c.px) * k, y: c.py + (c.y - c.py) * k, z: c.pz + (c.z - c.pz) * k, a: c.pa + da * k };
  }

  // Look about 0.4 s of travel ahead and pull back with speed. Only the lead is eased, so the car itself never swims.
  function follow(c, m, dt) {
    var b = blend(c), sp = Math.hypot(c.vx, c.vy), k = Math.min(1, 620 / Math.max(1, sp)) * 0.40, e = 1 - Math.exp(-dt * 2.6);
    if (G.count > 0) { m.lx = Math.cos(c.a) * 120; m.ly = Math.sin(c.a) * 120; } // on the grid: show the lamps at the line
    else { m.lx += (c.vx * k - m.lx) * e; m.ly += (c.vy * k * 0.8 - m.ly) * e; }
    var want = 1 - Math.min(1, sp / 640) * 0.20 - (c.boosting ? 0.03 : 0);
    m.zoom += (want - m.zoom) * (1 - Math.exp(-dt * 1.6));
    m.x = b.x + m.lx; m.y = b.y + m.ly;
  }

  // If frames come too slowly, show less: first half the weather and smoke, then no glows.
  var slow = { n: 0, work: 0, gap: 0, last: 0 };
  function pace(work) {
    var now = performance.now(), gap = now - slow.last; slow.last = now; if (gap > 250 || fixed) { slow.n = slow.work = slow.gap = 0; return; }
    slow.n++; slow.work += work; slow.gap += gap; if (slow.n < 60) return;
    if (detail > 0 && (slow.work / 60 > 14 || slow.gap / 60 > 22)) detail--;
    slow.n = slow.work = slow.gap = 0;
  }

  function draw(c, dt) {
    var t0 = performance.now();
    pollPads();
    if (!G) return;
    if (!Arcade.isPaused()) clock += Math.min(0.05, dt || 0); // for scenery and weather; the tide goes by race time
    var n = G.players.length;
    var cars = G.cars.map(function (k) { var b = blend(k); return { x: b.x, y: b.y, z: b.z, a: b.a, shape: k.shape, paint: k.paint, tier: k.drift ? PHYSICS.tierOf(k.charge) : 0, boosting: k.boosting, brake: G.count > 0 || !!(k.inp && k.inp.brake), steer: k.wheel, roll: k.roll, squash: k.squash, blink: k.safe > 0 && Math.floor(G.clock * 8) % 2 === 1 }; }).filter(function (k) { return !k.blink; });
    var gh = G.ghost && G.state !== 'menu' && G.ghost.at(G.t); G.seen = gh || null;
    if (gh) { var q = G.players[0]; cars.unshift({ x: gh.x, y: gh.y, z: 0, a: gh.a, shape: G.ghost.car, paint: G.ghost.paint, ghost: true, fade: 0.5 * Math.min(1, Math.max(0, (Math.hypot(gh.x - q.x, gh.y - q.y) - 14) / 70)) }); }
    G.players.forEach(function (p, i) {
      var v = view(i), cam = { x: G.cams[i].x, y: G.cams[i].y, zoom: G.cams[i].zoom };
      SCENE.clampCam(G.T, cam, v); G.fx.race = G.t; G.fx.count = G.count; G.fx.go = G.clock - G.go; SCENE.draw(c, v, cam, G.T, cars, clock, G.fx, detail);
      if (G.state !== 'menu') hud(c, v, p);
    });
    if (G.state !== 'menu') map(c);
    pace(performance.now() - t0);
  }

  // ------------------------------------------------------------------ HUD
  function text(c, s, x, y, size, col, align) {
    c.font = '700 ' + size + 'px ' + FONT; c.textAlign = align || 'left'; c.textBaseline = 'alphabetic'; c.lineWidth = size / 5; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(18,12,30,.85)'; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y);
  }
  function hud(c, v, p) {
    var k = hudK, x = v.x + 24, r = v.x + v.w - 24;
    if (G.mode !== 'trial') {
      var s = String(place(p)); text(c, s, x, 22 + 50 * k, 62 * k, '#ffd58a');
      text(c, '/' + G.cars.length, x + 40 * k, 22 + 50 * k, 26 * k, '#f4efe6');
      text(c, 'Lap ' + Math.min(G.laps, p.lap + 1) + '/' + G.laps, x, 22 + 80 * k, 22 * k, '#f4efe6');
    }
    text(c, (p.done || G.t).toFixed(2), r, 22 + 24 * k, 30 * k, '#f4efe6', 'right');
    if (G.mode === 'trial') {
      text(c, G.ghost.name + ' ' + G.ghost.time.toFixed(2), r, 22 + 52 * k, 20 * k, '#d9cfe6', 'right');
      var goal = GHOST.MEDALS[G.next]; if (G.ghost.name !== goal.name && !(G.best && GHOST.medalFor(G.T, G.best.time) === 4)) text(c, goal.name + ' ' + G.T.def.medals[G.next].toFixed(2), r, 22 + 78 * k, 20 * k, goal.paint, 'right');
      if (G.gap && G.clock - G.gap.at < 1.8) text(c, signed(G.gap.d), x, 22 + 34 * k, 40 * k, G.gap.d <= 0 ? '#8affc8' : '#ff8f7a');
    }
    var bw = 268 * Math.min(k, 1.25), bx = v.x + v.w / 2 - bw / 2 - (portrait ? 60 : 0), by = H - 44;
    c.fillStyle = 'rgba(18,12,30,.7)'; c.beginPath(); c.roundRect(bx, by, bw, 22, 11); c.fill();
    c.fillStyle = p.boosting ? '#fff' : p.tank >= PHYSICS.TANK_MIN ? '#5fd6ff' : '#4a6a8a'; c.beginPath(); c.roundRect(bx + 4, by + 4, Math.max(14, (bw - 8) * p.tank), 14, 7); c.fill();
    var mid = v.x + v.w / 2, big = portrait ? 250 : 132, low = Math.sin(p.a) < -0.4 ? H - 96 : big; // on the side the cars are not heading for
    if (G.count > 0) { text(c, String(Math.ceil(G.count)), mid, low, 110, '#ffd58a', 'center'); return; }
    if (G.clock - G.go < 0.7) text(c, 'Go!', mid, low, 100, '#8affc8', 'center');
    if (p.wrong > 0.6) { text(c, 'Wrong way', mid, big, 54, '#ff8f7a', 'center'); return; }
    if (G.clock - G.go >= 0.7 && G.state === 'race') G.msgs.forEach(function (m) { if (m.c === p && (G.clock - m.at < 1.2 || p.done)) text(c, m.text, v.x + v.w / 2, portrait ? 22 + 126 * k : 64, 38 * k, m.col, 'center'); });
  }
  function map(c) {
    var T = G.T, b = T.box, k = Math.min(170 / (b[2] - b[0]), 120 / (b[3] - b[1])), ox = W - 24 - (b[2] - b[0]) * k, oy = H - 24 - (b[3] - b[1]) * k;
    if (coarse && !portrait) { ox = 24; oy = 170; } // the thumbs are at the bottom
    if (!T.map) { T.map = new Path2D(); for (var i = 0; i < T.n; i += 4) T.map.lineTo(T.x[i], T.y[i]); T.map.closePath(); }
    c.save(); c.translate(ox, oy); c.scale(k, k); c.translate(-b[0], -b[1]); c.lineJoin = 'round';
    c.strokeStyle = 'rgba(18,12,30,.75)'; c.lineWidth = 11 / k; c.stroke(T.map); c.strokeStyle = '#f4efe6'; c.lineWidth = 5 / k; c.stroke(T.map);
    if (G.seen) { c.fillStyle = 'rgba(244,239,230,.55)'; c.strokeStyle = '#120c1e'; c.lineWidth = 2 / k; c.beginPath(); c.arc(G.seen.x, G.seen.y, 5 / k, 0, 7); c.fill(); c.stroke(); }
    G.cars.forEach(function (q) { c.fillStyle = q.paint; c.strokeStyle = '#120c1e'; c.lineWidth = 2 / k; c.beginPath(); c.arc(q.x, q.y, (q.player ? 7 : 5) / k, 0, 7); c.fill(); c.stroke(); });
    c.restore();
  }

  // ------------------------------------------------------------------ menus
  function cycle(list, key) { return function (d) { pick[key] = list[(list.indexOf(pick[key]) + d + list.length) % list.length]; }; }
  function showMenu() {
    if (G && wrongShape()) { reload(); return; }
    if (!G) begin(0);
    G.state = 'menu'; document.body.classList.add('cr-menu');
    var ids = TRACKS.list.map(function (d) { return d.id; });
    UI.menu({ title: 'Car Racing', rows: [
      { label: 'Go', main: true, go: start },
      { label: 'Track', value: function () { return TRACKS.get(pick.track).name; }, step: cycle(ids, 'track') },
      { label: 'Mode', value: function () { return MODE[pick.mode]; }, step: cycle(Object.keys(MODE), 'mode') },
      { label: 'Rivals', value: function () { return LEVEL[pick.level]; }, step: cycle(Object.keys(LEVEL), 'level') },
      { label: 'Ghost', value: function () { return pick.ghost === 'best' ? 'My best lap' : 'Next medal'; }, step: cycle(['best', 'medal'], 'ghost') },
      { label: 'Car', value: function () { return PHYSICS.CARS[pick.car].name; }, step: cycle(Object.keys(PHYSICS.CARS), 'car') }
    ] });
  }
  function showResult() {
    var p = G.players[0], title = G.mode === 'trial' ? p.done.toFixed(2) + ' s' : nth(place(p)) + ' of ' + G.cars.length, lines = [];
    if (G.mode === 'trial') {
      if (G.medal) title += '  ' + GHOST.MEDALS[G.medal - 1].icon;
      lines.push(G.medal ? GHOST.MEDALS[G.medal - 1].name + ' medal' : 'No medal yet');
      if (G.record && G.best) lines.push('New best, by ' + (G.best.time - p.done).toFixed(2) + ' s'); else if (G.record) lines.push('Your first lap here'); else lines.push(signed(p.done - G.best.time) + ' s against your best');
      if (G.medal < 4) lines.push(GHOST.MEDALS[G.medal].name + ' is ' + (p.done - G.T.def.medals[G.medal]).toFixed(2) + ' s away');
    } else lines = G.cars.slice().sort(function (a, b) { return place(a) - place(b); }).map(function (c, i) { return (i + 1) + '. ' + c.name + '  ' + (c.done ? c.done.toFixed(2) : 'still racing'); });
    document.body.classList.add('cr-menu'); UI.announce(title);
    UI.menu({ kicker: G.T.name, title: title, lines: lines, keys: { KeyR: start }, backKey: 'KeyM', back: showMenu,
      rows: [{ label: 'Again', main: true, go: start }, { label: 'Menu', go: showMenu }] });
  }
  function onPause(p) {
    if (!p) return;
    Arcade.ui.hideOverlay();
    if (UI.open()) { Arcade.pause(false); return; }
    var on = function () { UI.close(); document.body.classList.remove('cr-menu'); Arcade.pause(false); };
    document.body.classList.add('cr-menu');
    UI.menu({ title: 'Paused', keys: { KeyR: function () { Arcade.restart(); } }, backKey: 'KeyP', back: on, rows: [{ label: 'Continue', main: true, go: on }, { label: 'Start again', go: start }, { label: 'Menu', go: function () { Arcade.pause(false); showMenu(); } }] });
  }

  function fit() { var r = document.getElementById('gameCanvas').getBoundingClientRect(); hudK = Math.max(1, Math.min(1.7, 0.72 * W / Math.max(1, r.width))); }
  // The canvas can't change shape once the shell has it. So when a phone is turned: pause a race, and load again from the menu.
  function turned() { fit(); if (coarse && (innerHeight > innerWidth) !== portrait) { if (G.state === 'race') Arcade.pause(true); else reload(); } }
  function reload() { try { sessionStorage.setItem('racing.pick', JSON.stringify(pick)); } catch (e) { /* private mode */ } location.reload(); }
  function wrongShape() { return coarse && (innerHeight > innerWidth) !== portrait; }
  addEventListener('resize', turned); fit();
  try { var kept = JSON.parse(sessionStorage.getItem('racing.pick')); sessionStorage.removeItem('racing.pick'); if (kept && TRACKS.list.some(function (d) { return d.id === kept.track; })) for (var kk in pick) pick[kk] = kept[kk] || pick[kk]; } catch (e) { /* nothing kept */ }

  // For tests: CarRacing.goto('snow-1', 'trial'), CarRacing.auto(true), CarRacing.run(10), CarRacing.debug()
  window.CarRacing = {
    debug: function () { return G; },
    goto: function (track, mode, level, wait) { pick.track = track; if (mode) pick.mode = mode; if (level) pick.level = level; start(); G.count = wait || 0; G.go = -9; return G; },
    auto: function (v) { auto = !!v; },
    frame: function (c) { draw(c, 0); },
    detail: function (d) { if (d != null) { detail = d; fixed = true; } return detail; },
    run: function (s) { for (var i = 0; i < Math.round(s * 60); i++) update(1 / 60); return G; }
  };
  showMenu(); Arcade.loop(update, draw);
})();
