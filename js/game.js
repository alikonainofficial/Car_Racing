/*
 * game.js — the state machine, the loop, the camera and the picture-in-front (HUD).
 * States: menu → race → result. Rules live in physics.js, drivers in driver.js, drawing in scene.js.
 */
(function () {
  'use strict';
  var DT = PHYSICS.DT, store = Arcade.store, input = Arcade.input;
  var FONT = '"Pixelify Sans", "Silkscreen", "Courier New", monospace';
  var PAGE = { coast: '#0d2530', city: '#12101f', snow: '#1a2740', desert: '#2b1416' };
  var LEVEL = { gentle: 'Gentle', normal: 'Normal', fierce: 'Fierce' }, MODE = { race: 'Race', trial: 'Time trial', two: 'Two players' };

  var coarse = Arcade.touch.isCoarse(), portrait = coarse && innerHeight > innerWidth;
  var W = portrait ? 720 : 1280, H = portrait ? 960 : 720;
  document.getElementById('gameCanvas').getContext('2d', { alpha: false }); // nothing shines through: cheaper to put on screen
  Arcade.init({ game: 'racing', title: 'Car Racing', width: W, height: H, onRestart: restart, onPauseChange: onPause });
  UI.init();
  document.documentElement.style.setProperty('--ar', W / H);

  var pick = { track: 'coast-1', mode: 'race', level: 'gentle', car: 'comet', paint: 'crimson', ghost: 'best', car2: 'comet', field: 'yes' };
  var match = null; // two players: { wins: [0, 0], race: 1 }
  var volume = { music: 0.8, engines: 0.7, effects: 0.9 };
  var losses = {}; // in a row, for each track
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
    var sets = p.who == null ? KEYS : [KEYS[p.who]], g = padInput(p.who == null ? pads : pads.length === 1 ? (p.who ? pads : []) : pads.slice(p.who, p.who + 1)), h = p.who ? {} : UI.hold;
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
    var c = addCar(name, car, paint, u, side); c.st = 0; c.who = who; c.player = true; c.shown = { place: 0, flip: -9, up: true, tank: 0, gain: -9, rush: 0 }; c.stats = { now: 0, drift: 0, near: 0, passes: 0, violet: false, last: false };
    G.players.push(c); G.cams.push({ x: c.x, y: c.y, lx: Math.cos(c.a) * 120, ly: Math.sin(c.a) * 120, zoom: 1 });
  }

  // wait: seconds of countdown
  function begin(wait) {
    var T = TRACKS.get(pick.track);
    G = { T: T, mode: pick.mode, level: pick.level, laps: pick.mode === 'trial' ? 1 : 3, state: 'race', cars: [], players: [], cams: [], order: [], msgs: [], count: wait, t: 0, acc: 0, clock: 0, fx: EFFECTS.create(T) };
    if (pick.mode === 'trial') { addPlayer('You', pick.car, ART.PAINT[pick.paint], -0.004, 0); haunt(T); }
    else {
      var slot = function (i) { return [-(60 + (i >> 1) * 110 + (i % 2) * 55) / T.len, i % 2 ? 0.42 : -0.42]; };
      var two = pick.mode === 'two', n = two ? (pick.field === 'yes' ? 4 : 0) : 5;
      DRIVER.RIVALS.slice(0, n).forEach(function (r, i) { var s = slot(i), c = addCar(r.name, r.car, r.paint, s[0], s[1]), st = DRIVER.styleFor(r, pick.level); st.seed = i * 3.7 + 1; c.brain = DRIVER.brain(st); });
      var s = slot(n), q = slot(n + 1); if (two) { addPlayer('Player 1', pick.car, ART.PAINT.crimson, s[0], s[1], 0); addPlayer('Player 2', pick.car2, ART.PAINT.cobalt, q[0], q[1], 1); } else addPlayer('You', pick.car, ART.PAINT[pick.paint], s[0], s[1]);
    }
    document.documentElement.style.setProperty('--page', PAGE[T.world]);
    SCENE.warm(T, view(0), wait > 1 || !T.scene ? 1e9 : 0); UI.close(); document.body.classList.remove('cr-menu'); SOUND.scene(G); SOUND.again();
  }
  // Your best lap is the ghost. Before there is one, or if you ask for it, it is the next medal you need.
  function haunt(T) {
    var best = GHOST.load(T.id), next = Math.min(3, best ? GHOST.medalFor(T, best.time) : 0);
    G.best = best; G.next = next; G.rec = GHOST.recorder();
    if (best && pick.ghost === 'best') { G.ghost = GHOST.player(best); G.ghost.paint = ART.PAINT[best.paint] || ART.PAINT.crimson; G.ghost.name = 'Your best'; }
    else G.ghost = GHOST.medal(T, next);
  }
  function showSound(back) {
    var row = function (label, key) { return { label: label, level: function () { return Math.round(volume[key] * 10); }, set: function (v) { volume[key] = v / 10; SOUND.volume(volume); if (key !== 'music') SOUND.fx(key === 'effects' ? 'tier' : 'bump', 2); } }; };
    UI.menu({ title: 'Sound', backKey: 'KeyM', back: back, rows: [row('Music', 'music'), row('Engines', 'engines'), row('Effects', 'effects'), { label: 'Done', main: true, go: back }] });
  }
  function start() { input.down = {}; for (var k in UI.hold) UI.hold[k] = false; begin(3); Arcade.pause(false); }
  function fresh() { match = { wins: [0, 0], race: 1 }; start(); }
  function restart() { if (G && G.state !== 'menu') begin(pick.mode === 'trial' ? 1 : 3); } // keys that are held stay held

  // Before GO: remember when each player last pressed the throttle. Touch drives by itself, so there the boost button counts.
  function waiting(dt) {
    var whole = Math.ceil(G.count); if (whole !== G.beep) { G.beep = whole; SOUND.fx('countdown', whole); }
    G.count -= dt;
    G.players.forEach(function (p) { var i = read(p), g = hands === 'touch' ? i.boost : i.gas; if (g && !p.gasWas) p.gasAt = Math.max(0, G.count); if (!g) p.gasAt = undefined; p.gasWas = g; });
    if (G.count > 0) return;
    G.count = 0; G.go = G.clock; SOUND.fx('go');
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
    G.cars.forEach(function (c) { EFFECTS.follow(G.fx, c); pose(c); c.events.forEach(function (e) { happened(c, e); }); if (c.player && !c.done && c.drift) c.stats.now += DT; });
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
      SOUND.finish(G.medal > 0 || G.record); if (G.medal) SOUND.fx('medal', G.medal);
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
      if (c.player) { SOUND.fx('finish', 0, side(c)); SOUND.fx('cheer'); if (G.mode !== 'trial' && G.players.every(function (p) { return p.done; })) SOUND.finish(G.players.length > 1 || G.order.length === 1); G.fresh = G.mode === 'trial'; say(c, G.mode === 'trial' ? c.done.toFixed(2) + ' s' : 'Finished ' + nth(G.order.length)); if (G.players.every(function (p) { return p.done; })) G.endAt = G.clock + 1.6; else G.endAt = G.clock + 14; } // the other player gets a little longer
    } else if (c.player) { if (c.lap === G.laps - 1) { G.banner = { c: c, at: G.clock }; SOUND.fx('finalLap', 0, side(c)); c.stats.last = place(c) === G.cars.length; } else { say(c, 'Lap ' + (c.lap + 1)); SOUND.fx('lap', 0, side(c)); } }
  }

  // A finish that is about to be decided by less than a quarter of a second: 0.6 s of slow motion as the cars cross
  function photo() {
    if (G.photo || G.mode === 'trial') return;
    var left = function (c) { return c.done ? 0 : (G.laps * G.T.len - c.dist) / Math.max(200, c.f); };
    G.players.forEach(function (p) { if (p.done || left(p) > 0.3) return; G.cars.forEach(function (o) { if (o === p) return; var a = o.done ? o.done - G.t : left(o); if (Math.abs(a - left(p)) < 0.25 && Math.min(left(p), left(o)) < 0.1) { G.photo = G.clock; SOUND.fx('slowmo'); } }); });
  }

  // On a split screen player 1 is heard on the left and player 2 on the right
  function side(c) { return G.players.length > 1 ? (c === G.players[0] ? -0.5 : 0.5) : 0; }

  function happened(c, e) {
    EFFECTS.event(G.fx, c, e, c.player && !c.done ? G.cams[G.players.indexOf(c)] : null);
    if (!c.player || c.done) return;
    SOUND.event(c, e, side(c));
    var s = c.stats;
    if (e.type === 'drift') s.now = 0;
    if (e.type === 'driftEnd' && e.tier) { s.drift = Math.max(s.drift, s.now); if (e.tier === 3) s.violet = true; }
    if (e.type === 'pass') s.passes++; if (e.type === 'nearMiss') s.near++;
    if (e.type === 'pass' || e.type === 'nearMiss' || (e.type === 'driftEnd' && e.tier)) c.shown.gain = G.clock;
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
    photo(); if (G.photo && !EFFECTS.calm()) { var since = G.clock - G.photo; if (since < 0.6) dt *= since < 0.45 ? 0.25 : 0.25 + (since - 0.45) / 0.15 * 0.75; }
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
    var b = blend(c), sp = Math.hypot(c.vx, c.vy), two = G.players.length > 1, k = Math.min(1, 620 / Math.max(1, sp)) * (two ? 0.28 : 0.40), e = 1 - Math.exp(-dt * 2.6);
    if (G.count > 0) { m.lx = Math.cos(c.a) * 120; m.ly = Math.sin(c.a) * 120; if (two && !EFFECTS.calm()) m.zoom = 0.8; } // on the grid: show the lamps at the line
    else { m.lx += (c.vx * k - m.lx) * e; m.ly += (c.vy * k * 0.8 - m.ly) * e; }
    var want = two ? 0.80 - Math.min(1, sp / 640) * 0.16 - (c.boosting ? 0.02 : 0) - (m.kick || 0) * 0.04 : 1 - Math.min(1, sp / 640) * 0.20 - (c.boosting ? 0.03 : 0) - (m.kick || 0) * 0.07, quick = m.kick > 0.2 ? 5 : 1.6;
    if (EFFECTS.calm()) m.zoom = two ? 0.7 : 0.9; else m.zoom += (want - m.zoom) * (1 - Math.exp(-dt * quick));
    m.kick = Math.max(0, (m.kick || 0) - dt / 0.4); m.shake = Math.max(0, (m.shake || 0) - dt * 16);
    m.x = b.x + m.lx; m.y = b.y + m.ly;
    // what the HUD shows runs a little behind the truth, so that a change can be seen
    var s = c.shown, now = place(c); if (now !== s.place) { if (s.place && G.t > 1) { s.flip = G.clock; s.up = now < s.place; SOUND.fx(s.up ? 'pass' : 'lose', 0, side(c)); } s.place = now; }
    s.tank += (c.tank - s.tank) * (1 - Math.exp(-dt * (c.tank < s.tank ? 30 : 5))); s.rush += ((c.boosting ? 1 : 0) - s.rush) * (1 - Math.exp(-dt * 7));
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
      if (G.cams[i].shake > 0 && !Arcade.isPaused()) { var q = G.cams[i].shake / cam.zoom; cam.x += Math.sin(G.clock * 91) * q; cam.y += Math.cos(G.clock * 77) * q; }
      SCENE.clampCam(G.T, cam, v); G.fx.race = G.t; G.fx.count = G.count; G.fx.go = G.clock - G.go; SCENE.draw(c, v, cam, G.T, cars, clock, G.fx, detail);
      if (G.state === 'race') EFFECTS.lines(c, v, p, p.shown.rush, clock);
      if (G.state !== 'menu') hud(c, v, p, i);
    });
    if (n > 1) { c.fillStyle = '#12101c'; c.fillRect(W / 2 - 3, 0, 6, H); }
    if (G.state !== 'menu') map(c);
    pace(performance.now() - t0);
    listen();
  }

  // Tell the sound what is near: the crowd (louder when a place was just won), and the train
  function listen() {
    var p = G.players[0], crowd = 0, tr = SCENE.train(G.T, clock), m = G.cams[0]; if (G.T.scene) G.T.scene.stands.forEach(function (s) { G.players.forEach(function (q) { crowd = Math.max(crowd, 1 / (1 + Math.pow(Math.hypot(s.x - q.x, s.y - q.y) / 330, 2))); }); });
    var d = tr ? Math.hypot(tr.x - 300 - m.x, tr.y - m.y) : 0;
    SOUND.frame(G, { paused: Arcade.isPaused(), hidden: document.hidden, crowd: crowd > 0.06 ? crowd : 0, joy: p.shown.up && G.clock - p.shown.flip < 2 || G.state === 'result' ? 1 : 0, train: tr ? { near: 1 / (1 + Math.pow(d / 620, 2)), x: 0 } : null });
  }

  // ------------------------------------------------------------------ HUD
  function text(c, s, x, y, size, col, align) {
    c.font = '700 ' + size + 'px ' + FONT; c.textAlign = align || 'left'; c.textBaseline = 'alphabetic'; c.lineWidth = size / 5; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(18,12,30,.85)'; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y);
  }
  function hud(c, v, p, seat) {
    var k = hudK, x = v.x + 24, r = v.x + v.w - 24;
    if (G.mode !== 'trial') {
      // the number turns over like a sign when the place changes
      var turn = Math.min(1, (G.clock - p.shown.flip) / 0.32), col = turn >= 1 ? '#ffd58a' : p.shown.up ? '#8affc8' : '#ff8f7a', squeeze = EFFECTS.calm() ? 1 : Math.max(0.08, Math.abs(Math.cos(turn * Math.PI)));
      c.save(); c.translate(0, 22 + 28 * k); c.scale(1, squeeze); text(c, String(p.shown.place || place(p)), x, 22 * k, 62 * k, col); c.restore();
      text(c, '/' + G.cars.length, x + 40 * k, 22 + 50 * k, 26 * k, '#f4efe6');
      text(c, 'Lap ' + Math.min(G.laps, p.lap + 1) + '/' + G.laps, x, 22 + 80 * k, 22 * k, '#f4efe6');
    }
    text(c, (p.done || G.t).toFixed(2), r, 22 + 24 * k, 30 * k, '#f4efe6', 'right');
    if (G.mode === 'trial') {
      text(c, G.ghost.name + ' ' + G.ghost.time.toFixed(2), r, 22 + 52 * k, 20 * k, '#d9cfe6', 'right');
      var goal = GHOST.MEDALS[G.next]; if (G.ghost.name !== goal.name && !(G.best && GHOST.medalFor(G.T, G.best.time) === 4)) text(c, goal.name + ' ' + G.T.def.medals[G.next].toFixed(2), r, 22 + 78 * k, 20 * k, goal.paint, 'right');
      if (G.gap && G.clock - G.gap.at < 1.8) text(c, signed(G.gap.d), x, 22 + 34 * k, 40 * k, G.gap.d <= 0 ? '#8affc8' : '#ff8f7a');
    }
    var bw = 268 * Math.min(k, 1.25), two = G.players.length > 1, bx = two ? (seat ? v.x + v.w - bw - 22 : v.x + 22) : v.x + v.w / 2 - bw / 2 - (portrait ? 60 : 0), by = H - 44;
    c.fillStyle = 'rgba(18,12,30,.7)'; c.beginPath(); c.roundRect(bx, by, bw, 22, 11); c.fill();
    c.fillStyle = p.boosting ? '#fff' : p.tank >= PHYSICS.TANK_MIN ? '#5fd6ff' : '#4a6a8a'; c.beginPath(); c.roundRect(bx + 4, by + 4, Math.max(14, (bw - 8) * p.tank), 14, 7); c.fill();
    var fresh = 1 - (G.clock - p.shown.gain) / 0.7; // the part just won shines, and the whole bar jumps
    if (p.tank > p.shown.tank + 0.004) { c.fillStyle = '#8affc8'; c.fillRect(bx + 4 + (bw - 8) * p.shown.tank, by + 4, (bw - 8) * (p.tank - p.shown.tank), 14); }
    if (fresh > 0) { c.strokeStyle = 'rgba(138,255,200,' + fresh.toFixed(2) + ')'; c.lineWidth = 3; var g = (1 - fresh) * 8; c.beginPath(); c.roundRect(bx - g, by - g, bw + g * 2, 22 + g * 2, 11 + g); c.stroke(); }
    var mid = v.x + v.w / 2, big = portrait ? 250 : 132, low = Math.sin(p.a) < -0.4 ? H - 96 : big; // on the side the cars are not heading for
    if (G.count > 0) { text(c, String(Math.ceil(G.count)), mid, low, 110, '#ffd58a', 'center'); return; }
    if (G.clock - G.go < 0.7) text(c, 'Go!', mid, low, 100, '#8affc8', 'center');
    if (p.wrong > 0.6) { text(c, 'Wrong way', mid, big, 54, '#ff8f7a', 'center'); return; }
    var my = portrait ? 22 + 142 * k : 64, b = G.banner && G.banner.c === p ? G.clock - G.banner.at : 9;
    if (b < 1.9 && G.state === 'race') { banner(c, mid, my, k * (v.w < 700 ? 0.8 : 1), 'Final lap', b); return; }
    if (G.clock - G.go >= 0.7 && G.state === 'race') G.msgs.forEach(function (m) { var a = G.clock - m.at; if (m.c !== p || (a > 1.2 && !p.done)) return;
      var big = EFFECTS.calm() ? 1 : a < 0.14 ? 0.6 + a / 0.14 * 0.5 : Math.max(1, 1.1 - (a - 0.14) * 1.2); c.save(); c.globalAlpha = p.done ? 1 : Math.min(1, (1.2 - a) / 0.25); c.translate(mid, my); c.scale(big, big); text(c, m.text, 0, 0, 38 * k, m.col, 'center'); c.restore(); });
  }
  // A ribbon with checkered ends that slides in and out
  function banner(c, x, y, k, s, t) {
    var slide = EFFECTS.calm() ? 0 : t < 0.2 ? Math.pow(1 - t / 0.2, 2) : t > 1.6 ? Math.pow((t - 1.6) / 0.3, 2) : 0, w = 330 * k, h = 54 * k, i, j, q = h / 4; c.save(); c.translate(x, y - 14 * k - slide * 150); c.fillStyle = 'rgba(18,12,30,.88)'; c.fillRect(-w / 2, -h / 2, w, h);
    for (i = 0; i < 3; i++) for (j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#fbf7ee' : '#1b1b26'; c.fillRect(-w / 2 + i * q, -h / 2 + j * q, q, q); c.fillRect(w / 2 - (i + 1) * q, -h / 2 + j * q, q, q); }
    text(c, s, 0, 12 * k, 36 * k, '#ffd58a', 'center'); c.restore();
  }
  function map(c) {
    var T = G.T, b = T.box, k = Math.min(170 / (b[2] - b[0]), 120 / (b[3] - b[1])), ox = W - 24 - (b[2] - b[0]) * k, oy = H - 24 - (b[3] - b[1]) * k;
    if (coarse && !portrait) { ox = 24; oy = 170; } // the thumbs are at the bottom
    if (G.players.length > 1) ox = W / 2 - (b[2] - b[0]) * k / 2; // one map for both, on the divider
    if (!T.map) { T.map = new Path2D(); for (var i = 0; i < T.n; i += 4) T.map.lineTo(T.x[i], T.y[i]); T.map.closePath(); }
    c.save(); c.translate(ox, oy); c.scale(k, k); c.translate(-b[0], -b[1]); c.lineJoin = 'round';
    c.strokeStyle = 'rgba(18,12,30,.75)'; c.lineWidth = 11 / k; c.stroke(T.map); c.strokeStyle = '#f4efe6'; c.lineWidth = 5 / k; c.stroke(T.map);
    if (G.seen) { c.fillStyle = 'rgba(244,239,230,.55)'; c.strokeStyle = '#120c1e'; c.lineWidth = 2 / k; c.beginPath(); c.arc(G.seen.x, G.seen.y, 5 / k, 0, 7); c.fill(); c.stroke(); }
    G.cars.forEach(function (q) { c.fillStyle = q.paint; c.strokeStyle = '#120c1e'; c.lineWidth = 2 / k; c.beginPath(); c.arc(q.x, q.y, (q.player ? 7 : 5) / k, 0, 7); c.fill(); c.stroke(); });
    c.restore();
  }

  // ------------------------------------------------------------------ menus
  function cycle(list, key) { return function (d) { pick[key] = list[(list.indexOf(pick[key]) + d + list.length) % list.length]; }; }
  function showMenu(at) {
    if (G && wrongShape()) { reload(); return; }
    if (!G) begin(0);
    G.state = 'menu'; document.body.classList.add('cr-menu');
    var ids = TRACKS.list.map(function (d) { return d.id; }), modes = Object.keys(MODE).filter(function (m) { return m !== 'two' || !coarse || pads.length; }), again = function (key, list) { var f = cycle(list, key); return function (d) { f(d); showMenu(key); }; };
    var two = pick.mode === 'two', race = pick.mode !== 'trial';
    UI.menu({ title: 'Car Racing', at: at, lines: two ? ['Player 1: W A S D, Space to drift, E to boost', 'Player 2: arrow keys, / to drift, . to boost', 'Gamepads work too'] : [], rows: [
      { label: 'Go', main: true, go: function () { if (pick.mode === 'two') fresh(); else start(); } },
      { label: 'Track', value: function () { return TRACKS.get(pick.track).name; }, step: cycle(ids, 'track') },
      { label: 'Mode', key: 'mode', value: function () { return MODE[pick.mode]; }, step: again('mode', modes) },
      two && { label: 'Four rivals', value: function () { return pick.field === 'yes' ? 'With' : 'Without'; }, step: cycle(['yes', 'no'], 'field') },
      race && { label: 'Rivals', value: function () { return LEVEL[pick.level]; }, step: cycle(Object.keys(LEVEL), 'level') },
      !race && { label: 'Ghost', value: function () { return pick.ghost === 'best' ? 'My best lap' : 'Next medal'; }, step: cycle(['best', 'medal'], 'ghost') },
      { label: two ? 'Player 1' : 'Car', value: function () { return PHYSICS.CARS[pick.car].name; }, step: cycle(Object.keys(PHYSICS.CARS), 'car') },
      two && { label: 'Player 2', value: function () { return PHYSICS.CARS[pick.car2].name; }, step: cycle(Object.keys(PHYSICS.CARS), 'car2') },
      { label: 'Sound', go: function () { showSound(function () { showMenu(); }); } }
    ].filter(Boolean) });
  }
  // Best of three. The race goes to whichever of the two players was ahead.
  function showMatch() {
    if (!match) match = { wins: [0, 0], race: 1 };
    var a = place(G.players[0]), b = place(G.players[1]), w = a < b ? 0 : 1; match.wins[w]++; var over = match.wins[w] === 2, n = match.race++, title = G.players[w].name + (over ? ' wins!' : ' takes race ' + n);
    var next = function () { if (over) fresh(); else start(); }; document.body.classList.add('cr-menu'); UI.announce(title + ', ' + match.wins.join(' to '));
    UI.menu({ kicker: G.T.name + ', best of three', title: title, lines: [match.wins.join(' : ')].concat(G.cars.length > 2 ? ['Player 1 came ' + nth(a) + ', Player 2 came ' + nth(b)] : []), keys: { KeyR: next }, backKey: 'KeyM', back: function () { showMenu(); },
      rows: [{ label: over ? 'Play again' : 'Race ' + match.race, main: true, go: next }, { label: 'Menu', go: function () { showMenu(); } }] });
  }
  function showResult() {
    if (G.mode === 'two') { showMatch(); return; }
    var p = G.players[0], title = G.mode === 'trial' ? p.done.toFixed(2) + ' s' : nth(place(p)) + ' of ' + G.cars.length, lines = [];
    if (G.mode === 'trial') {
      if (G.medal) title += '  ' + GHOST.MEDALS[G.medal - 1].icon;
      lines.push(G.medal ? GHOST.MEDALS[G.medal - 1].name + ' medal' : 'No medal yet');
      if (G.record && G.best) lines.push('New best, by ' + (G.best.time - p.done).toFixed(2) + ' s'); else if (G.record) lines.push('Your first lap here'); else lines.push(signed(p.done - G.best.time) + ' s against your best');
      if (G.medal < 4) lines.push(GHOST.MEDALS[G.medal].name + ' is ' + (p.done - G.T.def.medals[G.medal]).toFixed(2) + ' s away');
    } else { lines = [gap(p), best(p)].filter(Boolean).concat(G.cars.slice().sort(function (a, b) { return place(a) - place(b); }).map(function (c, i) { return (i + 1) + '. ' + c.name + '  ' + (c.done ? c.done.toFixed(2) : 'still racing'); }));
      losses[G.T.id] = place(p) === 1 ? 0 : (losses[G.T.id] || 0) + 1; }
    var rows = [{ label: 'Again', main: true, go: start }];
    if (G.mode === 'race' && G.level !== 'gentle' && losses[G.T.id] >= 2) rows.push({ label: 'Race Gentle rivals', go: function () { pick.level = 'gentle'; start(); } });
    rows.push({ label: 'Menu', go: function () { showMenu(); } });
    document.body.classList.add('cr-menu'); UI.announce(title);
    UI.menu({ kicker: G.T.name, title: title, lines: lines, keys: { KeyR: start }, backKey: 'KeyM', back: function () { showMenu(); },
      rows: rows });
  }
  // The result names the gap, and the best thing you did
  function gap(p) {
    var n = place(p), o = G.cars.filter(function (c) { return place(c) === (n === 1 ? 2 : n - 1); })[0]; if (!o) return '';
    var t = o.done ? o.done : G.t + (G.laps * G.T.len - o.dist) / Math.max(250, o.f), d = Math.abs(t - p.done); // not in yet: as it looks now
    return (o.done ? '' : 'about ') + (d < 1 ? d.toFixed(2) : d.toFixed(1)) + ' s ' + (n === 1 ? 'ahead of ' : 'behind ') + o.name;
  }
  function best(p) {
    var s = p.stats; if (s.near >= 3) return s.near + ' near misses'; if (s.drift >= 0.9) return 'Longest drift: ' + s.drift.toFixed(1) + ' s'; if (s.passes >= 2) return s.passes + ' cars passed'; if (s.near) return 'A near miss, and you kept it'; return s.drift ? 'Longest drift: ' + s.drift.toFixed(1) + ' s' : '';
  }
  function onPause(p) {
    if (!p) return;
    Arcade.ui.hideOverlay();
    if (UI.open()) { Arcade.pause(false); return; }
    paused();
  }
  function paused() {
    var on = function () { UI.close(); document.body.classList.remove('cr-menu'); Arcade.pause(false); };
    document.body.classList.add('cr-menu');
    UI.menu({ title: 'Paused', keys: { KeyR: function () { Arcade.restart(); } }, backKey: 'KeyP', back: on, rows: [{ label: 'Continue', main: true, go: on }, { label: 'Start again', go: start }, { label: 'Sound', go: function () { showSound(paused); } }, { label: 'Menu', go: function () { Arcade.pause(false); showMenu(); } }] });
  }

  // Browsers allow sound only after a key or a press.
  ['keydown', 'pointerdown'].forEach(function (n) { addEventListener(n, function () { SOUND.volume(volume); SOUND.live(); }, true); });

  function fit() { var r = document.getElementById('gameCanvas').getBoundingClientRect(); hudK = Math.max(1, Math.min(1.7, 0.72 * W / Math.max(1, r.width))); }
  // The canvas can't change shape once the shell has it. So when a phone is turned: pause a race, and load again from the menu.
  function turned() { fit(); if (coarse && (innerHeight > innerWidth) !== portrait) { if (G.state === 'race') Arcade.pause(true); else reload(); } }
  function reload() { try { sessionStorage.setItem('racing.pick', JSON.stringify(pick)); } catch (e) { /* private mode */ } location.reload(); }
  function wrongShape() { return coarse && (innerHeight > innerWidth) !== portrait; }
  addEventListener('resize', turned); fit();
  try { var kept = JSON.parse(sessionStorage.getItem('racing.pick')); sessionStorage.removeItem('racing.pick'); if (kept && TRACKS.list.some(function (d) { return d.id === kept.track; })) for (var kk in pick) pick[kk] = kept[kk] || pick[kk]; } catch (e) { /* nothing kept */ }

  // Show one effect now: tier1..3, drift1..3, boost, pad, nearMiss, pass, lose, wall, bump, land, final, photo, wrong
  function show(what) {
    var p = G.players[0], n = +what.slice(-1) || 0, o = G.cars.filter(function (c) { return c !== p; })[0] || p, kind = n ? what.slice(0, -1) : what;
    if (kind === 'final') G.banner = { c: p, at: G.clock }; else if (kind === 'photo') G.photo = G.clock; else if (kind === 'wrong') p.wrong = 1; else if (kind === 'lose') { p.shown.flip = G.clock; p.shown.up = false; }
    else { if (kind === 'nearMiss' || kind === 'pass') p.tank = Math.min(1, p.tank + 0.17); if (kind === 'pass') { p.shown.flip = G.clock; p.shown.up = true; } if (kind === 'land') p.squash = 1; if (kind === 'boost') p.burst = 1; if (kind === 'drift') p.burst = PHYSICS.BURST[n]; p.scrape = 0;
      happened(p, { type: kind === 'tier' ? 'spark' : kind === 'drift' ? 'driftEnd' : kind, tier: n, hit: 300, other: o }); }
  }

  // For tests: CarRacing.goto('snow-1', 'trial'), CarRacing.auto(true), CarRacing.run(10), CarRacing.show('photo'), CarRacing.debug()
  window.CarRacing = {
    debug: function () { return G; },
    goto: function (track, mode, level, wait, field) { if (field) { pick.field = field; match = null; } pick.track = track; if (mode) pick.mode = mode; if (level) pick.level = level; start(); G.count = wait || 0; G.go = -9; return G; },
    show: show,
    auto: function (v) { auto = !!v; },
    frame: function (c) { draw(c, 0); },
    detail: function (d) { if (d != null) { detail = d; fixed = true; } return detail; },
    run: function (s) { for (var i = 0; i < Math.round(s * 60); i++) update(1 / 60); return G; }
  };
  showMenu(); Arcade.loop(update, draw);
})();
