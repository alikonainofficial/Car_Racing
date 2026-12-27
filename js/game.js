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
  var ctx = Arcade.init({ game: 'racing', title: 'Car Racing', width: W, height: H, onRestart: restart, onPauseChange: onPause });
  UI.init();
  document.documentElement.style.setProperty('--ar', W / H);

  var pick = { track: 'coast-1', mode: 'race', level: 'gentle', car: 'comet', paint: 'crimson' };
  var G = null, auto = false, hudK = 1;

  // ------------------------------------------------------------------ controls
  var KEYS = [
    { gas: ['KeyW'], brake: ['KeyS'], left: ['KeyA'], right: ['KeyD'], drift: ['Space'], boost: ['KeyE'] },
    { gas: ['ArrowUp'], brake: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], drift: ['Slash', 'Numpad0'], boost: ['Period', 'Enter'] }
  ];
  KEYS.forEach(function (s) { for (var k in s) input.capture(s[k]); });

  function on(sets, what) { return sets.some(function (s) { return s[what].some(input.isDown); }); }
  // One player may use either key set. Steering is smoothed so that a tap is a nudge and a hold is full lock.
  function read(p) {
    var sets = p.who == null ? KEYS : [KEYS[p.who]], want = (on(sets, 'right') ? 1 : 0) - (on(sets, 'left') ? 1 : 0);
    p.st += (want - p.st) * Math.min(1, DT * 14);
    return { gas: on(sets, 'gas'), brake: on(sets, 'brake'), steer: Math.abs(p.st) < 0.02 ? 0 : p.st, drift: on(sets, 'drift'), boost: on(sets, 'boost') };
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
    G.players.push(c); G.cams.push({ x: c.x, y: c.y, lx: 0, ly: 0, zoom: 1 });
  }

  function begin() {
    var T = TRACKS.get(pick.track);
    G = { T: T, mode: pick.mode, level: pick.level, laps: pick.mode === 'trial' ? 1 : 3, state: 'race', cars: [], players: [], cams: [], order: [], msgs: [], t: 0, acc: 0, clock: 0, fx: EFFECTS.create(T) };
    if (pick.mode === 'trial') addPlayer('You', pick.car, ART.PAINT[pick.paint], -0.004, 0);
    else {
      var slot = function (i) { return [-(60 + (i >> 1) * 110 + (i % 2) * 55) / T.len, i % 2 ? 0.42 : -0.42]; };
      DRIVER.RIVALS.forEach(function (r, i) { var s = slot(i), c = addCar(r.name, r.car, r.paint, s[0], s[1]), st = DRIVER.styleFor(r, pick.level); st.seed = i * 3.7 + 1; c.brain = DRIVER.brain(st); });
      var s = slot(5); addPlayer('You', pick.car, ART.PAINT[pick.paint], s[0], s[1]);
    }
    document.documentElement.style.setProperty('--page', PAGE[T.world]);
    SCENE.prepare(T); UI.close();
  }
  function start() { input.down = {}; begin(); Arcade.pause(false); }
  function restart() { if (G && G.state !== 'menu') begin(); }

  function think(c) {
    if (c.brain) return DRIVER.think(c.brain, c, G.T, G.t, G.cars);
    if (c.done || auto) return DRIVER.think(c.bot || (c.bot = DRIVER.brain({ seed: 5 * 3.7 + 1 })), c, G.T, G.t, G.cars);
    return read(c);
  }

  // One fixed step of the whole race. The order of things is the same as in tools/lib.js, so lap times match it.
  function tick() {
    G.cars.forEach(function (c) {
      c.px = c.x; c.py = c.y; c.pz = c.z; c.pa = c.a;
      PHYSICS.step(c, think(c), G.T, G.t).forEach(function (e) { if (e.type === 'lap') lapDone(c); });
    });
    PHYSICS.interact(G.cars, G.T);
    G.cars.forEach(function (c) { EFFECTS.follow(G.fx, c); c.events.forEach(function (e) { happened(c, e); }); });
    EFFECTS.age(G.fx);
    G.t += DT;
  }

  function lapDone(c) {
    if (c.done) return;
    if (c.lap >= G.laps) {
      c.done = G.t + DT; G.order.push(c);
      if (G.mode !== 'trial') c.ghost = true; // it drives on, but blocks nobody
      if (c.player) { say(c, G.mode === 'trial' ? c.done.toFixed(2) + ' s' : 'Finished ' + nth(G.order.length)); G.endAt = G.clock + 1.6; }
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
    G.clock += dt; G.acc += dt;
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
    m.lx += (c.vx * k - m.lx) * e; m.ly += (c.vy * k * 0.8 - m.ly) * e;
    var want = 1 - Math.min(1, sp / 640) * 0.20 - (c.boosting ? 0.03 : 0);
    m.zoom += (want - m.zoom) * (1 - Math.exp(-dt * 1.6));
    m.x = b.x + m.lx; m.y = b.y + m.ly;
  }

  function draw(c) {
    if (!G) return;
    var n = G.players.length, vw = W / n;
    var cars = G.cars.map(function (k) { var b = blend(k); return { x: b.x, y: b.y, z: b.z, a: b.a, shape: k.shape, paint: k.paint, tier: k.drift ? PHYSICS.tierOf(k.charge) : 0, boosting: k.boosting }; });
    G.players.forEach(function (p, i) {
      var v = { x: i * vw, y: 0, w: vw, h: H }, cam = { x: G.cams[i].x, y: G.cams[i].y, zoom: G.cams[i].zoom };
      SCENE.clampCam(G.T, cam, v); SCENE.draw(c, v, cam, G.T, cars, G.t, G.fx);
      if (G.state !== 'menu') hud(c, v, p);
    });
    if (G.state !== 'menu') map(c);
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
    var bw = 268 * Math.min(k, 1.25), bx = v.x + v.w / 2 - bw / 2, by = H - 44;
    c.fillStyle = 'rgba(18,12,30,.7)'; c.beginPath(); c.roundRect(bx, by, bw, 22, 11); c.fill();
    c.fillStyle = p.boosting ? '#fff' : p.tank >= PHYSICS.TANK_MIN ? '#5fd6ff' : '#4a6a8a'; c.beginPath(); c.roundRect(bx + 4, by + 4, Math.max(14, (bw - 8) * p.tank), 14, 7); c.fill();
    G.msgs.forEach(function (m) { if (m.c === p && (G.clock - m.at < 1.2 || p.done)) text(c, m.text, v.x + v.w / 2, portrait ? 22 + 126 * k : 64, 38 * k, m.col, 'center'); });
  }
  function map(c) {
    var T = G.T, b = T.box, k = Math.min(170 / (b[2] - b[0]), 120 / (b[3] - b[1])), ox = W - 24 - (b[2] - b[0]) * k, oy = H - 24 - (b[3] - b[1]) * k;
    if (!T.map) { T.map = new Path2D(); for (var i = 0; i < T.n; i += 4) T.map.lineTo(T.x[i], T.y[i]); T.map.closePath(); }
    c.save(); c.translate(ox, oy); c.scale(k, k); c.translate(-b[0], -b[1]); c.lineJoin = 'round';
    c.strokeStyle = 'rgba(18,12,30,.75)'; c.lineWidth = 11 / k; c.stroke(T.map); c.strokeStyle = '#f4efe6'; c.lineWidth = 5 / k; c.stroke(T.map);
    G.cars.forEach(function (q) { c.fillStyle = q.paint; c.strokeStyle = '#120c1e'; c.lineWidth = 2 / k; c.beginPath(); c.arc(q.x, q.y, (q.player ? 7 : 5) / k, 0, 7); c.fill(); c.stroke(); });
    c.restore();
  }

  // ------------------------------------------------------------------ menus
  function cycle(list, key) { return function (d) { pick[key] = list[(list.indexOf(pick[key]) + d + list.length) % list.length]; }; }
  function showMenu() {
    if (!G) begin();
    G.state = 'menu';
    var ids = TRACKS.list.map(function (d) { return d.id; });
    UI.menu({ title: 'Car Racing', rows: [
      { label: 'Go', main: true, go: start },
      { label: 'Track', value: function () { return TRACKS.get(pick.track).name; }, step: cycle(ids, 'track') },
      { label: 'Mode', value: function () { return MODE[pick.mode]; }, step: cycle(Object.keys(MODE), 'mode') },
      { label: 'Rivals', value: function () { return LEVEL[pick.level]; }, step: cycle(Object.keys(LEVEL), 'level') },
      { label: 'Car', value: function () { return PHYSICS.CARS[pick.car].name; }, step: cycle(Object.keys(PHYSICS.CARS), 'car') }
    ] });
  }
  function showResult() {
    var p = G.players[0];
    UI.menu({ kicker: G.T.name, title: G.mode === 'trial' ? p.done.toFixed(2) + ' s' : nth(place(p)) + ' of ' + G.cars.length, backKey: 'KeyM', back: showMenu,
      rows: [{ label: 'Again', main: true, go: start }, { label: 'Menu', go: showMenu }] });
  }
  function onPause(p) {
    if (!p) return;
    Arcade.ui.hideOverlay();
    if (UI.open()) { Arcade.pause(false); return; }
    var on = function () { UI.close(); Arcade.pause(false); };
    UI.menu({ title: 'Paused', backKey: 'KeyP', back: on, rows: [{ label: 'Continue', main: true, go: on }, { label: 'Start again', go: start }, { label: 'Menu', go: function () { Arcade.pause(false); showMenu(); } }] });
  }

  function fit() { var r = document.getElementById('gameCanvas').getBoundingClientRect(); hudK = Math.max(1, Math.min(1.7, 0.72 * W / Math.max(1, r.width))); }
  addEventListener('resize', fit); fit();

  // For tests: CarRacing.goto('snow-1', 'trial'), CarRacing.auto(true), CarRacing.run(10), CarRacing.debug()
  window.CarRacing = {
    debug: function () { return G; },
    goto: function (track, mode, level) { pick.track = track; if (mode) pick.mode = mode; if (level) pick.level = level; start(); return G; },
    auto: function (v) { auto = !!v; },
    run: function (s) { for (var i = 0; i < Math.round(s * 60); i++) update(1 / 60); return G; }
  };
  showMenu(); Arcade.loop(update, draw);
})();
