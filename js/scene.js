/*
 * scene.js — draws the world. Defines the global SCENE.
 * Everything flat (land, sea, road, markings, shadows) is painted once, in tiles, the first time a tile is needed. Everything
 * tall (trees, houses, cliffs) is drawn every frame, leaning away from the middle of the screen, which gives depth without any
 * 3D engine. Shapes that repeat are painted once into a small picture per layer and stamped at the lean of each layer.
 *
 * SCENE.prepare(T)       decides where everything stands. SCENE.warm(T, view, ms) paints ground tiles ahead of time
 * SCENE.draw(ctx, view, cam, T, cars, t, fx, detail)   detail: 2 everything, 1 half the weather, 0 no glows either
 * Nothing in here changes the state of the race.
 */
(function (root) {
  'use strict';
  var A = root.ART, TAU = Math.PI * 2, MARGIN = 620, HIGH = 980; // HIGH: camera height; lower means more lean
  var TILE = 1024, GUT = 2, BUDGET = 13e6, MARK = 0.4, MTILE = 400;           // pixels of ground in all; the marks layer is smaller
  var LOOK = {
    sunset: { sky: ['#fff0d6', '#ffd9b0', '#d3a5c8'], glow: 'rgba(255,170,80,.34)', sun: [0.95, 0.42], shade: '#26163a', shadow: 0.40, night: 0 },
    dusk:   { sky: ['#b9a3e8', '#e59ab0', '#6a5fae'], glow: 'rgba(255,120,120,.22)', sun: [0.8, 0.6], shade: '#140e30', shadow: 0.42, night: 0.42, amb: '#7a6cc0' },
    night:  { sky: ['#ffffff', '#ffffff', '#ffffff'], glow: 'rgba(120,60,255,.10)', sun: [0.35, 0.3], shade: '#05040f', shadow: 0.5, night: 1, amb: '#8f8cdc' },
    rain:   { sky: ['#ffffff', '#ffffff', '#ffffff'], glow: 'rgba(0,160,255,.10)', sun: [0.2, 0.2], shade: '#05040f', shadow: 0.45, night: 1, amb: '#7f92d2', fall: 'rain' },
    day:    { sky: ['#fffaf0', '#eef3ff', '#cfdcf8'], glow: 'rgba(255,244,205,.10)', sun: [0.75, 0.5], shade: '#24407c', shadow: 0.30, night: 0, fall: 'snow' },
    aurora: { sky: ['#ffffff', '#ffffff', '#ffffff'], glow: 'rgba(70,255,190,.12)', sun: [0.5, 0.4], shade: '#0a1440', shadow: 0.42, night: 0.75, amb: '#6a86cc', fall: 'snow' },
    noon:   { sky: ['#fffaf0', '#fff0d8', '#ffdcb8'], glow: 'rgba(255,220,150,.26)', sun: [0.55, 0.45], shade: '#4a1a3a', shadow: 0.38, night: 0 },
    storm:  { sky: ['#ffd9a8', '#e9a070', '#a4668a'], glow: 'rgba(255,140,60,.26)', sun: [0.85, 0.35], shade: '#2a1030', shadow: 0.40, night: 0.12, amb: '#d8a890', fall: 'dust' }
  };
  var ROAD = {
    coast:  { top: '#53535f', grit: ['rgba(20,20,34,.20)', 'rgba(220,205,200,.12)'], edge: '#efe9dc', kerb: ['#f3efe6', '#d8402f'], mark: 'rgba(255,244,214,.75)', off: '#dcb27a', wall: ['#f6efe2', '#d3bfa2', '#2e9fb0'] },
    city:   { top: '#3a3b56', grit: ['rgba(8,8,20,.28)', 'rgba(150,160,220,.10)'], edge: '#8fa0d8', kerb: ['#e8e6ff', '#7a3dff'], mark: 'rgba(255,214,120,.75)', off: '#4a4b70', wall: ['#29d8ff', '#1b1c38', '#ff3d9a'] },
    snow:   { top: '#6b7488', grit: ['rgba(40,50,80,.16)', 'rgba(235,242,255,.20)'], edge: '#e8f0ff', kerb: ['#f7fbff', '#3f7fd6'], mark: 'rgba(255,190,90,.8)', off: '#dfe9fa', wall: ['#ffffff', '#c3d5f2', '#ff8a3a'] },
    desert: { top: '#8c6552', grit: ['rgba(60,24,24,.18)', 'rgba(255,214,170,.14)'], edge: '#e8c9a0', kerb: ['#f2dfc2', '#b5452c'], mark: 'rgba(255,232,196,.55)', off: '#d98f58', wall: ['#8a5a3c', '#5f3a2c', '#e9c08a'] }
  };
  var SURF = { ice: ['#a9dcf6', 'rgba(255,255,255,.6)'], puddle: ['#33559c', 'rgba(170,215,255,.5)'], sand: ['#e3b678', 'rgba(255,236,200,.4)'], snow: ['#eaf2ff', 'rgba(255,255,255,.7)'], packed: ['#b9764c', 'rgba(255,220,170,.2)'], wet: ['#34384f', 'rgba(150,190,255,.25)'] };

  // ------------------------------------------------------------------ measuring the land
  // Distance to the middle of the road on a coarse grid, so that placing hundreds of things is quick. On the coast also the
  // distance to the water line: below 0 is land.
  function survey(T) {
    if (T.far) return;
    var b = T.box, s = 20, x0 = b[0] - MARGIN, y0 = b[1] - MARGIN, w = Math.ceil((b[2] - b[0] + MARGIN * 2) / s) + 2, h = Math.ceil((b[3] - b[1] + MARGIN * 2) / s) + 2;
    var d = new Float32Array(w * h), sea = T.world === 'coast' ? new Float32Array(w * h) : null, i, j, k, m, q, x, y, dx, dy;
    for (j = 0; j < h; j++) for (i = 0; i < w; i++) {
      x = x0 + i * s; y = y0 + j * s; m = 1e18; q = 1e18;
      for (k = 0; k < T.n; k += 3) { dx = x - T.x[k]; dy = y - T.y[k]; dx = dx * dx + dy * dy; if (dx < m) m = dx; if (sea && k % 6 === 0) { dx = Math.sqrt(dx) - beach(T, k); if (dx < q) q = dx; } }
      d[j * w + i] = Math.sqrt(m); if (sea) sea[j * w + i] = q > 0 && inside(T, x, y) ? -200 : q;
    }
    function reader(f) { return function (x, y) { x = Math.max(0, Math.min(w - 1.001, (x - x0) / s)); y = Math.max(0, Math.min(h - 1.001, (y - y0) / s)); var i = x | 0, j = y | 0, u = x - i, v = y - j, p = j * w + i; return (f[p] * (1 - u) + f[p + 1] * u) * (1 - v) + (f[p + w] * (1 - u) + f[p + w + 1] * u) * v; }; }
    T.far = reader(d);
    if (!sea) return;
    T.sea = reader(sea); T.shore = []; // the water line as short pieces: x, y and the outward direction at both ends
    var cut = function (i, j, I, J) { var a = sea[j * w + i], b = sea[J * w + I], f = a / (a - b); return [x0 + (i + (I - i) * f) * s, y0 + (j + (J - j) * f) * s]; };
    for (j = 0; j < h - 1; j++) for (i = 0; i < w - 1; i++) {
      var c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], p = [];
      for (k = 0; k < 4; k++) { var u = c[k], v = c[(k + 1) % 4]; if ((sea[u[1] * w + u[0]] > 0) !== (sea[v[1] * w + v[0]] > 0)) p.push(cut(u[0], u[1], v[0], v[1])); }
      for (k = 0; k + 1 < p.length; k += 2) T.shore.push(p[k].concat(out(T, p[k]), p[k + 1], out(T, p[k + 1])));
    }
  }
  function out(T, p) { var gx = T.sea(p[0] + 16, p[1]) - T.sea(p[0] - 16, p[1]), gy = T.sea(p[0], p[1] + 16) - T.sea(p[0], p[1] - 16), l = Math.hypot(gx, gy) || 1; return [gx / l, gy / l]; }
  function beach(T, i) { return T.wall + 190 + 60 * Math.sin(i * 0.031) + 34 * Math.sin(i * 0.083 + 2); }
  function inside(T, x, y) { for (var i = 0, j = T.n - 1, on = false; i < T.n; j = i++) if ((T.y[i] > y) !== (T.y[j] > y) && x < (T.x[j] - T.x[i]) * (y - T.y[i]) / (T.y[j] - T.y[i]) + T.x[i]) on = !on; return on; }
  function clearance(T, x, y) { survey(T); return T.far(x, y) - T.wall; }

  // ------------------------------------------------------------------ ground
  function centre(T) { var p = new Path2D(); for (var i = 0; i < T.n; i += 2) p.lineTo(T.x[i], T.y[i]); p.closePath(); return p; }

  // Paints the part of the land between X0, Y0 and X1, Y1. The same random numbers are drawn for every tile, so tiles meet.
  function paintGround(T, S, c, X0, Y0, X1, Y1) {
    var b = T.box, w = b[2] - b[0] + MARGIN * 2, h = b[3] - b[1] + MARGIN * 2, R = A.rng(77 + T.n), rd = ROAD[T.world], i, k, g, mid = S.mid;
    var X = function () { return b[0] - MARGIN + R() * w; }, Y = function () { return b[1] - MARGIN + R() * h; };
    function here(x, y, r) { return x + r > X0 && x - r < X1 && y + r > Y0 && y - r < Y1; }
    function stroke(width, col, dash) { c.lineWidth = width; c.strokeStyle = col; c.setLineDash(dash || []); c.stroke(mid); c.setLineDash([]); }
    function blobs(n, cols, r0, r1, a) { c.globalAlpha = a; for (i = 0; i < n; i++) { var x = X(), y = Y(), r = r0 + R() * r1, q = (r0 + R() * r1) * 0.6, o = R() * 3; if (!here(x, y, r0 + r1)) continue; c.fillStyle = cols[i % cols.length]; c.beginPath(); c.ellipse(x, y, r, q, o, 0, TAU); c.fill(); } c.globalAlpha = 1; }
    function specks(n, cols, s) { for (i = 0; i < n; i++) { var x = X(), y = Y(), u = 1 + R() * s, v = 1 + R() * s * 0.6; if (!here(x, y, 8)) continue; c.fillStyle = cols[i % cols.length]; c.fillRect(x, y, u, v); } }
    c.lineJoin = 'round';

    if (T.world === 'coast') {
      var dusk = T.light === 'dusk';
      g = c.createLinearGradient(b[0], b[1], b[2], b[3]); g.addColorStop(0, dusk ? '#1c3f7a' : '#0f5f7c'); g.addColorStop(0.55, dusk ? '#2b6a9a' : '#1c8e9c'); g.addColorStop(1, dusk ? '#4b8fb0' : '#4fc3b4');
      c.fillStyle = g; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
      for (i = 0; i < 900; i++) { var sx = X(), sy = Y(), sw = 8 + R() * 28, sa = 0.06 + R() * 0.2; if (!here(sx, sy, 40)) continue; c.strokeStyle = 'rgba(255,230,195,' + sa + ')'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + sw / 2, sy - 4, sx + sw, sy); c.stroke(); }
      var isle = S.isle;
      [[70, 'rgba(120,220,205,.30)'], [42, 'rgba(190,240,225,.42)'], [18, 'rgba(255,250,235,.9)']].forEach(function (q) { c.lineWidth = q[0]; c.strokeStyle = q[1]; c.stroke(isle); });
      c.fillStyle = '#e6bd84'; c.fill(isle); c.fill(mid);
      c.save(); var both = new Path2D(isle); both.addPath(mid); c.clip(both); specks(9000, ['rgba(150,95,60,.16)', 'rgba(255,235,195,.28)'], 4);
      c.fillStyle = '#86a04e'; c.fill(mid); c.lineWidth = (T.wall + 74) * 2; c.strokeStyle = '#86a04e'; c.stroke(mid); c.restore();
      c.save(); c.clip(mid); blobs(110, ['#5f8a40', '#9fb45a', '#54803e'], 40, 90, 0.28); specks(26000, ['rgba(60,92,42,.30)', 'rgba(190,204,104,.32)', 'rgba(100,130,58,.35)'], 5); c.restore();
    } else if (T.world === 'city') {
      c.fillStyle = '#2a2b4a'; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
      for (var gx = Math.floor((b[0] - MARGIN) / 300) * 300; gx < b[2] + MARGIN; gx += 300) for (var gy = Math.floor((b[1] - MARGIN) / 300) * 300; gy < b[3] + MARGIN; gy += 300) { k = Math.floor(R() * 3); if (!here(gx + 150, gy + 150, 160)) continue; c.fillStyle = ['#383a62', '#33355a', '#40406c'][k]; c.fillRect(gx + 22, gy + 22, 256, 256); c.strokeStyle = 'rgba(130,140,210,.16)'; c.lineWidth = 2; c.strokeRect(gx + 30, gy + 30, 240, 240); c.fillStyle = 'rgba(255,214,130,.20)'; for (k = 0; k < 6; k++) { c.fillRect(gx + 34 + k * 40, gy - 1, 20, 2.5); c.fillRect(gx - 1, gy + 34 + k * 40, 2.5, 20); } c.fillStyle = 'rgba(200,210,255,.13)'; for (k = 0; k < 5; k++) { c.fillRect(gx + 24 + k * 0, gy - 18 + k * 8, 16, 4); c.fillRect(gx - 18 + k * 8, gy + 24, 4, 16); } }
      specks(16000, ['rgba(140,150,220,.07)', 'rgba(5,5,16,.22)'], 5);
      if (T.light === 'rain') { c.globalAlpha = 0.5; for (i = 0; i < 200; i++) { var ux = X(), uy = Y(), ur = 14 + R() * 40, uo = R() * 3; if (!here(ux, uy, 60)) continue; c.fillStyle = '#4a5c9c'; c.beginPath(); c.ellipse(ux, uy, ur, ur * 0.5, uo, 0, TAU); c.fill(); c.fillStyle = 'rgba(170,205,255,.35)'; c.beginPath(); c.ellipse(ux - ur * 0.2, uy - ur * 0.12, ur * 0.5, ur * 0.14, uo, 0, TAU); c.fill(); } c.globalAlpha = 1; }
    } else if (T.world === 'snow') {
      c.fillStyle = T.light === 'aurora' ? '#cfdcf4' : '#e6eefb'; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
      blobs(240, ['#ffffff', '#c6d6f1', '#f6faff'], 60, 170, 0.34); specks(12000, ['rgba(150,175,220,.24)', 'rgba(255,255,255,.7)'], 4);
      T.def.zones.forEach(function (z) { if (z[0] === 'ice' && z[3] <= -1 && z[4] >= 1) lake(c, T, z, R); });
    } else {
      c.fillStyle = T.light === 'storm' ? '#c9774a' : '#df9258'; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
      blobs(260, ['#eeb173', '#c46a40', '#e79f63'], 60, 180, 0.26); specks(20000, ['rgba(110,40,30,.22)', 'rgba(255,222,170,.28)'], 4);
      c.strokeStyle = 'rgba(255,220,165,.28)'; c.lineWidth = 3; for (i = 0; i < 420; i++) { var dx = X(), dy = Y(), dw = 50 + R() * 120; if (!here(dx, dy, 180)) continue; c.beginPath(); c.moveTo(dx, dy); c.quadraticCurveTo(dx + dw / 2, dy - 16, dx + dw, dy + 4); c.stroke(); }
    }
    S.under.forEach(function (f) { if (here(f.x, f.y, f.r)) { c.save(); f.paint(c); c.restore(); } });

    // verge, kerbs, road
    stroke(T.wall * 2 + 16, 'rgba(30,18,40,.25)'); stroke(T.wall * 2, rd.off);
    c.globalAlpha = 0.5; for (i = 0; i < T.n * 5; i++) { var q = Math.floor(R() * T.n), sd = (R() < 0.5 ? -1 : 1) * (T.half + R() * (T.wall - T.half)), da = R() < 0.5, px = T.x[q] - T.ty[q] * sd, py = T.y[q] + T.tx[q] * sd; if (!here(px, py, 4)) continue; c.fillStyle = da ? 'rgba(60,30,30,.25)' : 'rgba(255,245,225,.4)'; c.fillRect(px, py, 3, 2); } c.globalAlpha = 1;
    stroke(T.half * 2 + 22, rd.kerb[0]); stroke(T.half * 2 + 22, rd.kerb[1], [28, 28]); stroke(T.half * 2 - 2, rd.edge); stroke(T.half * 2 - 10, rd.top);
    c.lineWidth = T.half * 2 - 10; c.strokeStyle = c.createPattern(S.grit, 'repeat'); c.stroke(mid);
    T.def.zones.forEach(function (z) { if (z[0] !== 'tide') patch(c, T, z, R); });
    // worn racing line and centre dashes
    c.strokeStyle = 'rgba(20,14,30,.13)'; c.lineWidth = 58; c.stroke(S.worn); c.lineWidth = 30; c.stroke(S.worn);
    stroke(5, rd.mark, [36, 44]);
    if (T.light === 'rain') { c.globalAlpha = 0.5; for (i = 0; i < 260; i++) { q = Math.floor(R() * T.n); sd = (R() - 0.5) * 2 * (T.half - 34); var wl = 16 + R() * 34; px = T.x[q] - T.ty[q] * sd; py = T.y[q] + T.tx[q] * sd; if (!here(px, py, 60)) continue; c.fillStyle = 'rgba(120,160,235,.30)'; c.beginPath(); c.ellipse(px, py, wl, wl * 0.24, Math.atan2(T.ty[q], T.tx[q]), 0, TAU); c.fill(); } c.globalAlpha = 1; }
    // start line, grid boxes
    var s0 = root.TRACKS.at(T, 0, 0); c.save(); c.translate(s0.x, s0.y); c.rotate(s0.a); var cells = Math.round(T.half * 2 / 15); for (i = 0; i < 3; i++) for (var j = 0; j < cells; j++) { c.fillStyle = (i + j) % 2 ? '#1b1b26' : '#fbf7ee'; c.fillRect(i * 14, -T.half + j * T.half * 2 / cells, 14, T.half * 2 / cells + 0.5); } c.restore();
    for (i = 0; i < 6; i++) { var gp = root.TRACKS.at(T, -(60 + (i >> 1) * 110 + (i % 2) * 55) / T.len, i % 2 ? 0.42 : -0.42); c.save(); c.translate(gp.x, gp.y); c.rotate(gp.a); c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 4; c.beginPath(); c.moveTo(20, -24); c.lineTo(48, -24); c.lineTo(48, 24); c.lineTo(20, 24); c.stroke(); c.restore(); }
    T.def.ramps.forEach(function (r) { ramp(c, T, r); });
  }

  // A lake under the road, with cracks that branch and bubbles trapped in the ice
  function lake(c, T, z, R) {
    var p = root.TRACKS.at(T, (z[1] + z[2]) / 2, 0), len = (z[2] - z[1]) * T.len, g, s, k;
    c.save(); c.translate(p.x, p.y); c.rotate(p.a); g = c.createRadialGradient(0, 0, 40, 0, 0, len * 0.75); g.addColorStop(0, '#8fcdee'); g.addColorStop(1, '#bfe4f7');
    for (s = 1.08; s > 0.9; s -= 0.08) { c.fillStyle = s > 1 ? '#ffffff' : g; c.beginPath(); for (k = 0; k <= 60; k++) { var a = k / 60 * TAU, r = 1 + 0.09 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5); c.lineTo(Math.cos(a) * len * 0.60 * r * s, Math.sin(a) * len * 0.42 * r * s); } c.fill(); }
    c.restore();
    c.save(); c.translate(p.x, p.y); c.rotate(p.a);
    for (k = 0; k < 34; k++) crack(c, (R() - 0.5) * len * 0.95, (R() - 0.5) * len * 0.6, R() * TAU, 90 + R() * 110, 2.4, R, 'rgba(255,255,255,.6)');
    for (k = 0; k < 90; k++) bubble(c, (R() - 0.5) * len * 0.95, (R() - 0.5) * len * 0.6, 2 + R() * 7);
    c.restore();
  }
  function crack(c, x, y, a, len, w, R, col) {
    var n = 5; c.strokeStyle = col; c.lineCap = 'round';
    for (var i = 0; i < n; i++) { var X = x + Math.cos(a) * len / n, Y = y + Math.sin(a) * len / n; c.lineWidth = w * (1 - i / n) + 0.6; c.beginPath(); c.moveTo(x, y); c.lineTo(X, Y); c.stroke(); var f = R(), s = R() < 0.5 ? -1 : 1; if (f < 0.4 && len > 50) crack(c, X, Y, a + s * (0.5 + f), len * 0.45, w * 0.6, R, col); a += (R() - 0.5) * 0.9; x = X; y = Y; }
  }
  function bubble(c, x, y, r) { c.fillStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.2; c.stroke(); }

  // One surface that differs from the road: ice, a puddle, sand, snow or packed dirt
  function patch(c, T, z, R) {
    var col = SURF[z[0]], a = [], u, o, e = z[0] === 'packed' ? 0 : 1, lo = Math.max(z[3], e ? -0.97 : -9), hi = Math.min(z[4], e ? 0.97 : 9), N = 40, at = root.TRACKS.at, len = (z[2] - z[1]) * T.len;
    var full = lo < -0.9 && hi > 0.9;
    for (u = 0; u <= N; u++) { o = at(T, z[1] + (z[2] - z[1]) * u / N, lo > -0.9 ? lo + 0.09 * Math.sin(u * 0.9) * Math.sin(u / N * Math.PI) + (1 - Math.sin(u / N * Math.PI)) * (hi - lo) * 0.4 : lo); a.push([o.x, o.y]); }
    if (full) for (u = 1; u < 9; u++) { o = at(T, z[2] + (R() - 0.5) * 26 / T.len, lo + (hi - lo) * u / 9); a.push([o.x, o.y]); } // a ragged end
    for (u = N; u >= 0; u--) { o = at(T, z[1] + (z[2] - z[1]) * u / N, hi < 0.9 ? hi + 0.09 * Math.sin(u * 0.8) * Math.sin(u / N * Math.PI) - (1 - Math.sin(u / N * Math.PI)) * (hi - lo) * 0.4 : hi); a.push([o.x, o.y]); }
    if (full) for (u = 8; u > 0; u--) { o = at(T, z[1] + (R() - 0.5) * 26 / T.len, lo + (hi - lo) * u / 9); a.push([o.x, o.y]); }
    c.save(); c.beginPath(); a.forEach(function (v) { c.lineTo(v[0], v[1]); }); c.closePath(); c.lineJoin = 'round';
    if (z[0] === 'ice' || z[0] === 'puddle') { c.strokeStyle = z[0] === 'ice' ? 'rgba(255,255,255,.85)' : 'rgba(140,180,255,.35)'; c.lineWidth = 7; c.stroke(); }
    c.globalAlpha = 0.9; c.fillStyle = col[0]; c.fill(); c.globalAlpha = 1; c.clip();
    for (u = 0; u < 14; u++) {
      o = at(T, z[1] + (z[2] - z[1]) * R(), lo + (hi - lo) * R()); var r1 = R(), r2 = R();
      if (z[0] === 'ice') { crack(c, o.x, o.y, r1 * TAU, 60 + r2 * 90, 2.4, R, 'rgba(255,255,255,.75)'); bubble(c, o.x + r1 * 60, o.y + r2 * 40, 2 + r2 * 5); }
      else if (z[0] === 'puddle') { c.fillStyle = col[1]; c.globalAlpha = 0.35; c.beginPath(); c.ellipse(o.x, o.y, 24 + r1 * 40, 4 + r2 * 6, o.a, 0, TAU); c.fill(); c.globalAlpha = 1; }
      else { c.strokeStyle = col[1]; c.lineWidth = 3; c.beginPath(); c.moveTo(o.x, o.y); c.quadraticCurveTo(o.x + Math.cos(o.a) * 40 - Math.sin(o.a) * 8, o.y + Math.sin(o.a) * 40 + Math.cos(o.a) * 8, o.x + Math.cos(o.a) * (60 + r1 * 40), o.y + Math.sin(o.a) * (60 + r2 * 40)); c.stroke(); }
    }
    c.restore();
  }

  function ramp(c, T, r) {
    var o = root.TRACKS.at(T, r[0], (r[1] + r[2]) / 2), hw = (r[2] - r[1]) / 2 * T.half, i, g;
    c.save(); c.translate(o.x, o.y); c.rotate(o.a);
    g = c.createLinearGradient(6, 0, 46, 0); g.addColorStop(0, 'rgba(50,16,30,.5)'); g.addColorStop(1, 'rgba(50,16,30,0)'); c.fillStyle = g; c.fillRect(6, -hw, 40, hw * 2);
    g = c.createLinearGradient(-90, 0, 6, 0); g.addColorStop(0, '#a87650'); g.addColorStop(1, '#f7d8a4'); c.fillStyle = g; c.fillRect(-90, -hw, 96, hw * 2);
    c.strokeStyle = 'rgba(90,44,40,.28)'; c.lineWidth = 2; for (i = 1; i < 6; i++) { c.beginPath(); c.moveTo(-90 + i * 16, -hw); c.lineTo(-90 + i * 16, hw); c.stroke(); }
    c.fillStyle = '#5a2c28'; c.fillRect(6, -hw, 12, hw * 2); c.fillStyle = '#fff1cf'; c.fillRect(0, -hw, 6, hw * 2);
    c.fillStyle = '#c0422a'; for (i = -2; i <= 2; i++) { var y = i * hw * 0.4; c.beginPath(); c.moveTo(-66, y - 15); c.lineTo(-52, y - 15); c.lineTo(-22, y); c.lineTo(-52, y + 15); c.lineTo(-66, y + 15); c.lineTo(-38, y); c.fill(); }
    c.restore();
  }

  // ------------------------------------------------------------------ tiles
  // Which tiles can ever be seen: those near a place the camera can be.
  function layout(T, S, vw, vh) {
    var b = T.box, w = b[2] - b[0] + MARGIN * 2, h = b[3] - b[1] + MARGIN * 2, sc = 1, n, step, i, j, k, seen;
    for (;;) {
      step = (TILE - GUT * 2) / sc; S.cols = Math.ceil(w / step); S.rows = Math.ceil(h / step); seen = new Uint8Array(S.cols * S.rows); n = 0;
      for (k = 0; k < T.n; k += 4) { var m = clampCam(T, { x: T.x[k], y: T.y[k], zoom: 1 }, { w: vw, h: vh }), hw = vw / 2 + 200, hh = vh / 2 + 160;
        var i0 = Math.max(0, Math.floor((m.x - hw - S.x) / step)), i1 = Math.min(S.cols - 1, Math.floor((m.x + hw - S.x) / step)), j0 = Math.max(0, Math.floor((m.y - hh - S.y) / step)), j1 = Math.min(S.rows - 1, Math.floor((m.y + hh - S.y) / step));
        for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) if (!seen[j * S.cols + i]) { seen[j * S.cols + i] = 1; n++; } }
      if (n * TILE * TILE <= BUDGET || sc < 0.4) break; sc -= 0.02;
    }
    S.scale = sc; S.step = step; S.seen = seen; S.tiles = []; S.marks = [];
  }

  var shadeCv = null;
  function tile(T, S, i, j) {
    var id = j * S.cols + i; if (S.tiles[id]) return S.tiles[id];
    var cv = A.canvas(TILE, TILE), c = cv.getContext('2d', { alpha: false }), x = S.x + i * S.step - GUT / S.scale, y = S.y + j * S.step - GUT / S.scale, e = TILE / S.scale, W = S.look, q;
    c.scale(S.scale, S.scale); c.translate(-x, -y); c.beginPath(); c.rect(x, y, e, e); c.clip();
    c.save(); paintGround(T, S, c, x, y, x + e, y + e); c.restore();
    // shadows of everything that stands still
    q = shadeCv || (shadeCv = A.canvas(TILE, TILE)); var s = q.getContext('2d'); s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, TILE, TILE); s.scale(S.scale, S.scale); s.translate(-x, -y); s.fillStyle = s.strokeStyle = W.shade; s.lineCap = s.lineJoin = 'round';
    S.props.forEach(function (p) { var r = p.r * 1.5 + p.z; if (p.shadow && p.x + r > x && p.x - r < x + e && p.y + r > y && p.y - r < y + e) p.shadow(s, W.sun[0], W.sun[1]); });
    s.lineCap = 'butt'; s.lineWidth = 10; s.beginPath(); S.wall.forEach(function (w) { s.moveTo(w[0] + W.sun[0] * 9, w[1] + W.sun[1] * 9); s.lineTo(w[2] + W.sun[0] * 9, w[3] + W.sun[1] * 9); }); s.stroke();
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = W.shadow; c.drawImage(q, 0, 0); c.restore();
    S.over.forEach(function (f) { if (f.x + f.r > x && f.x - f.r < x + e && f.y + f.r > y && f.y - f.r < y + e) { c.save(); f.paint(c); c.restore(); } });
    return (S.tiles[id] = cv);
  }

  // Paint ahead for at most ms milliseconds. True when nothing is left to do.
  function warm(T, view, ms) {
    var S = prepare(T, view), t = performance.now();
    for (var k = 0; k < S.seen.length; k++) if (S.seen[k] && !S.tiles[k]) { tile(T, S, k % S.cols, Math.floor(k / S.cols)); if (performance.now() - t > ms) return false; }
    return true;
  }

  // Tyre marks go into see-through tiles over the ground, so that they cost nothing once they are there.
  function bakeMarks(S, list) {
    var e = MTILE, lay = {}, i, m, id;
    for (i = 0; i < list.length; i++) {
      m = list[i]; var a = Math.floor((m[0] - S.x) / e), b = Math.floor((m[1] - S.y) / e); if (a < 0 || b < 0) continue; id = a + ',' + b;
      var q = S.marks[id]; if (!q) { q = S.marks[id] = A.canvas(e * MARK + 16, e * MARK + 16); q.k = q.getContext('2d'); q.k.setTransform(MARK, 0, 0, MARK, 8 - (S.x + a * e) * MARK, 8 - (S.y + b * e) * MARK); q.k.lineWidth = 6.5; q.a = a; q.b = b; q.box = [1e9, 1e9, -1e9, -1e9]; S.marks.push(q); }
      var B = q.box; B[0] = Math.min(B[0], m[0], m[2]); B[1] = Math.min(B[1], m[1], m[3]); B[2] = Math.max(B[2], m[0], m[2]); B[3] = Math.max(B[3], m[1], m[3]);
      lay[id] = lay[id] || {}; (lay[id][m[4]] = lay[id][m[4]] || []).push(m);
    }
    for (id in lay) for (var al in lay[id]) { q = S.marks[id].k; q.strokeStyle = 'rgba(14,10,22,' + al + ')'; q.beginPath(); lay[id][al].forEach(function (m) { q.moveTo(m[0], m[1]); q.lineTo(m[2], m[3]); }); q.stroke(); }
    list.length = 0;
  }
  function wipeMarks(S) { S.marks.forEach(function (q) { q.width = q.height = 0; }); S.marks = []; }

  // ------------------------------------------------------------------ stamps
  // Small pictures, painted once at one and a half times their size and then only copied.
  var pics = {};
  function pic(key, w, h, paint) {
    if (pics[key]) return pics[key];
    var q = 1.5, cv = A.canvas(w * q, h * q), c = cv.getContext('2d'); c.scale(q, q); c.translate(w / 2, h / 2); paint(c);
    return (pics[key] = { cv: cv, w: w, h: h });
  }
  function stamp(c, p, x, y, k) { var w = p.w * k, h = p.h * k; c.drawImage(p.cv, x - w / 2, y - h / 2, w, h); }
  function glow(col) { return pic('glow' + col, 64, 64, function (c) { var g = c.createRadialGradient(0, 0, 0, 0, 0, 32); g.addColorStop(0, 'rgba(' + col + ',1)'); g.addColorStop(0.35, 'rgba(' + col + ',.52)'); g.addColorStop(0.7, 'rgba(' + col + ',.14)'); g.addColorStop(1, 'rgba(' + col + ',0)'); c.fillStyle = g; c.fillRect(-32, -32, 64, 64); }); }
  function flame() { return pic('flame', 88, 26, function (c) { [['rgba(40,120,255,.55)', 44, 12], ['rgba(80,220,255,.8)', 34, 8.5], ['rgba(255,255,255,.95)', 21, 4.6]].forEach(function (f) { c.fillStyle = f[0]; c.beginPath(); c.moveTo(42 - f[1] * 2, 0); c.quadraticCurveTo(42 - f[1] * 0.9, -f[2], 40, -f[2] * 0.8); c.quadraticCurveTo(46, 0, 40, f[2] * 0.8); c.quadraticCurveTo(42 - f[1] * 0.9, f[2], 42 - f[1] * 2, 0); c.fill(); }); }); }
  function shine(c, col, x, y, r, a) { c.globalAlpha = a; stamp(c, glow(col), x, y, r / 32); }

  // ------------------------------------------------------------------ tall things
  // Each prop: { x, y, r (footprint), z (height), shadow(ctx, sx, sy), draw(c, P, t, near) }, P(x, y, z) -> [sx, sy, scale]
  function rect(x, y, w, h, a) { var C = Math.cos(a), S = Math.sin(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { return [x + C * q[0] * w / 2 - S * q[1] * h / 2, y + S * q[0] * w / 2 + C * q[1] * h / 2]; }); }
  function poly(c, pts) { c.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); }
  function fill(c, pts, col) { c.fillStyle = col; c.beginPath(); poly(c, pts); c.fill(); }
  function smear(c, pts, sx, sy, z) { for (var i = 0; i <= 30; i++) { var f = z * i / 30; c.beginPath(); pts.forEach(function (a) { c.lineTo(a[0] + sx * f, a[1] + sy * f); }); c.fill(); } }
  function hexRgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }).join(','); }
  function star(c, x, y, r, n, inner, turn, col) { c.fillStyle = col; c.beginPath(); for (var i = 0; i < n * 2; i++) { var a = i / n / 2 * TAU + turn, q = i % 2 ? r * inner : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.fill(); }
  function faces(a, b, d) { return (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) > 4; } // is this wall turned towards us?
  function line(c, pts, w, col) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); pts.forEach(function (p) { c.lineTo(p[0], p[1]); }); c.stroke(); }

  // Letters of a script that doesn't exist: a few strokes between nine dots
  function letter(R) { var s = [], n = 3 + Math.floor(R() * 2), x = Math.floor(R() * 3), y = 0; for (var i = 0; i < n; i++) { var X = Math.floor(R() * 3), Y = Math.min(2, y + (R() < 0.6 ? 1 : 0)); if (X === x && Y === y) X = (X + 1) % 3; s.push([x / 2, y / 2, X / 2, Y / 2]); x = X; y = Y; } return s; }

  var PROP = {
    box: function (x, y, w, h, z, o) { // o: a, roof, wall, win: [lit, dark], lit: share of lit windows, trim, sign, sun
      var a = o.a || 0, q = rect(x, y, w, h, a), R = A.rng(Math.floor(x * 7 + y)), wins = [], i, tone = []; for (i = 0; i < 200; i++) wins.push(R() < o.lit);
      for (i = 0; i < 4; i++) { var j = (i + 1) % 4, nx = (q[i][0] + q[j][0]) / 2 - x, ny = (q[i][1] + q[j][1]) / 2 - y, sun = -(nx * o.sun[0] + ny * o.sun[1]) / Math.hypot(nx, ny); tone.push(A.mix(o.wall, sun > 0 ? '#ffd9a0' : '#1a1038', Math.min(0.5, Math.abs(sun) * 0.45))); }
      var ins = rect(x, y, w - 16, h - 16, a), hut = rect(x + w * 0.16, y - h * 0.12, w * 0.24, h * 0.2, a), hutCol = A.mix(o.roof, '#1a1038', 0.35), mid = A.mix(o.roof, '#1a1038', 0.16), lip = A.mix(o.roof, '#ffeccc', o.night ? 0.12 : 0.5);
      var gear = []; for (i = 0; i < (o.night ? 3 : 1); i++) { var gw = 12 + R() * 14, gx = (R() - 0.5) * (w - 50), gy = (R() - 0.5) * (h - 50); if (gx > 0 && gy < h * 0.08) gx = -gx; gear.push({ q: rect(x + Math.cos(a) * gx - Math.sin(a) * gy, y + Math.sin(a) * gx + Math.cos(a) * gy, gw, 10 + R() * 12, a) }); }
      var side0 = A.mix(o.roof, '#1a1038', 0.5), topc = A.mix(o.roof, '#ffffff', o.night ? 0.16 : 0.3), rim = A.mix(o.roof, '#1a1038', 0.1), word = o.sign ? [letter(R), letter(R), letter(R)] : null, top0 = o.crown ? letter(R) : null, lights = o.light ? [{ x: x, y: y, c: o.light[0], r: o.light[1] }] : o.night && o.trim ? [{ x: x, y: y, c: hexRgb(o.trim), r: Math.hypot(w, h) * 1.1 }] : null;
      return { kind: 'box', x: x, y: y, r: Math.hypot(w, h) / 2, z: z, lower: function (v) { z = v; }, corners: q, lights: lights, shadow: function (c, sx, sy) { smear(c, q, sx, sy, z); }, draw: function (c, P, t) {
        var top = q.map(function (a) { return P(a[0], a[1], z); }), bot = q.map(function (a) { return P(a[0], a[1], 0); }), k = 0, n, m, u, v, side = 0, best = 0, bi = -1;
        for (var i = 0; i < 4; i++) {
          var j = (i + 1) % 4; if (!faces(bot[i], bot[j], top[i])) { k += 40; continue; }
          fill(c, [bot[i], bot[j], top[j], top[i]], tone[i]);
          side = Math.abs((bot[j][0] - bot[i][0]) * (top[i][1] - bot[i][1]) - (bot[j][1] - bot[i][1]) * (top[i][0] - bot[i][0])); if (side > best) { best = side; bi = i; }
          n = Math.max(1, Math.round(Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]) / 30)); m = Math.max(1, Math.round(z / 34));
          // all lit windows of a wall are one shape, all dark ones another
          var lit = new Path2D(), off = new Path2D(), ax = q[i][0], ay = q[i][1], bx = q[j][0] - ax, by = q[j][1] - ay;
          for (v = 0; v < m; v++) { var s0 = P.s(z * (v + 0.28) / m), s1 = P.s(z * (v + 0.78) / m);
            for (u = 0; u < n; u++) { var X0 = ax + bx * (u + 0.24) / n - P.x, Y0 = ay + by * (u + 0.24) / n - P.y, X1 = ax + bx * (u + 0.76) / n - P.x, Y1 = ay + by * (u + 0.76) / n - P.y, to = wins[(k + u * m + v) % 200] ? lit : off;
              to.moveTo(P.cx + X0 * s0, P.cy + Y0 * s0); to.lineTo(P.cx + X1 * s0, P.cy + Y1 * s0); to.lineTo(P.cx + X1 * s1, P.cy + Y1 * s1); to.lineTo(P.cx + X0 * s1, P.cy + Y0 * s1); to.closePath(); } }
          k += n * m; c.fillStyle = o.win[1]; c.fill(off); c.fillStyle = o.win[0]; c.fill(lit);
        }
        if (word && bi >= 0 && best > 1400) sign(c, P, q[bi], q[(bi + 1) % 4], z, word, o.sign, t + x);
        var at = function (a) { return P(a[0], a[1], z); }, inn = ins.map(at);
        fill(c, top, lip); fill(c, [inn[1], inn[2], inn[3], top[3], top[2], top[1]], rim); fill(c, inn, mid);
        if (top0) { c.strokeStyle = o.sign || o.trim; c.lineWidth = 7; c.lineCap = 'round'; c.globalAlpha = 0.75 + 0.25 * Math.sin(t * 2.2 + x); c.beginPath(); top0.forEach(function (s) { var p = P(x + (s[0] - 0.5) * w * 0.44, y + (s[1] - 0.5) * h * 0.5, z), r = P(x + (s[2] - 0.5) * w * 0.44, y + (s[3] - 0.5) * h * 0.5, z); c.moveTo(p[0], p[1]); c.lineTo(r[0], r[1]); }); c.stroke(); c.globalAlpha = 1; c.lineCap = 'butt'; }
        else { var hb = hut.map(at), ht = hut.map(function (a) { return P(a[0], a[1], z + 16); }); c.fillStyle = side0; c.beginPath(); for (i = 0; i < 4; i++) if (faces(hb[i], hb[(i + 1) % 4], ht[i])) poly(c, [hb[i], hb[(i + 1) % 4], ht[(i + 1) % 4], ht[i]]); gear.forEach(function (g) { g.b = g.q.map(at); g.t = g.q.map(function (a) { return P(a[0], a[1], z + 9); }); poly(c, g.b); }); c.fill(); fill(c, ht, hutCol); c.fillStyle = topc; c.beginPath(); gear.forEach(function (g) { poly(c, g.t); }); c.fill(); }
        if (o.trim) { c.strokeStyle = o.trim; c.lineWidth = 2.5; c.beginPath(); poly(c, top); c.stroke(); }
      } }; },
    cabin: function (x, y, w, h, z, a, roof, wall, o) { o = o || {}; var q = rect(x, y, w, h, a), C = Math.cos(a), S = Math.sin(a), e = rect(x, y, w + 18, h + 22, a), rx = C * (w / 2 + 9), ry = S * (w / 2 + 9), up = o.up || 26, trim = A.mix(wall, '#1a1038', 0.25), chx = x + C * w * 0.2 - S * h * 0.2, chy = y + S * w * 0.2 + C * h * 0.2;
      return { kind: 'cabin', x: x, y: y, r: Math.hypot(w, h) / 2, z: z + up, lower: function (v) { var f = v / (z + up); z *= f; up *= f; }, corners: e, smoke: o.smoke ? [chx, chy, z + up + 14] : null, lights: o.dark ? null : [{ x: x, y: y, c: '255,190,90', r: 150 }], shadow: function (c, sx, sy) { smear(c, q, sx, sy, z + 10); }, draw: function (c, P) {
        var eave = e.map(function (p) { return P(p[0], p[1], z); }), bot = q.map(function (p) { return P(p[0], p[1], 0); }), top = q.map(function (p) { return P(p[0], p[1], z); }), r1 = P(x - rx, y - ry, z + up), r2 = P(x + rx, y + ry, z + up);
        for (var i = 0; i < 4; i++) { var j = (i + 1) % 4; if (faces(bot[i], bot[j], top[i])) { fill(c, [bot[i], bot[j], top[j], top[i]], wall); if (!o.dark) { var L = function (u, v) { return P(q[i][0] + (q[j][0] - q[i][0]) * u, q[i][1] + (q[j][1] - q[i][1]) * u, z * v); }; fill(c, [L(0.38, 0.3), L(0.62, 0.3), L(0.62, 0.8), L(0.38, 0.8)], '#ffd77a'); } } }
        fill(c, [top[0], top[3], r1], wall); fill(c, [top[1], top[2], r2], wall); fill(c, [eave[0], eave[1], r2, r1], roof[0]); fill(c, [eave[3], eave[2], r2, r1], roof[1]);
        if (o.stripes) { c.fillStyle = o.stripes; for (i = 0; i < 4; i++) { var u0 = i / 4 + 0.04, u1 = u0 + 0.12, lerp = function (a, b, u) { return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; }; [[eave[0], eave[1]], [eave[3], eave[2]]].forEach(function (g) { c.beginPath(); poly(c, [lerp(g[0], g[1], u0), lerp(g[0], g[1], u1), lerp(r1, r2, u1), lerp(r1, r2, u0)]); c.fill(); }); } }
        c.strokeStyle = trim; c.lineWidth = o.stripes ? 2 : 5; c.lineJoin = 'round'; c.beginPath(); poly(c, [eave[0], eave[1], r2, eave[2], eave[3], r1]); c.stroke(); line(c, [r1, r2], 2, 'rgba(70,90,140,.45)');
        if (!o.stripes) { var ch = P(chx, chy, z + up + 8), k = ch[2]; c.fillStyle = '#5a4450'; c.fillRect(ch[0] - 8 * k, ch[1] - 8 * k, 16 * k, 16 * k); c.fillStyle = '#2c2030'; c.fillRect(ch[0] - 4 * k, ch[1] - 4 * k, 8 * k, 8 * k); }
      } }; },
    palm: function (x, y, z, r, seed) {
      function fronds(c, q, cols) { for (var i = 0; i < 9; i++) { var a = i / 9 * TAU, C = Math.cos(a), S = Math.sin(a), mx = C * q * 0.5, my = S * q * 0.5; c.fillStyle = cols[i % 2]; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(mx - S * q * 0.26, my + C * q * 0.26, C * q, S * q); c.quadraticCurveTo(mx + S * q * 0.2, my - C * q * 0.2, 0, 0); c.fill(); if (cols[2]) { c.strokeStyle = cols[2]; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(C * q * 0.8, S * q * 0.8); c.stroke(); } } }
      var v = Math.floor(seed / 6 * 7), va = v / 7 * TAU / 9, low = pic('palmLow' + v, 104, 104, function (c) { c.rotate(va); fronds(c, 50, ['#23502f', '#2c6236']); }), high = pic('palmHigh' + v, 104, 104, function (c) { c.rotate(va + 0.35); fronds(c, 48, ['#3f8a3d', '#7dbb4c', 'rgba(30,80,40,.35)']); c.fillStyle = '#5d7f36'; c.beginPath(); c.arc(0, 0, 4, 0, TAU); c.fill(); });
      return { x: x, y: y, r: 16, crown: r, z: z, lower: function (v) { z = v; }, shadow: function (c, sx, sy) { c.lineWidth = 6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + sx * z, y + sy * z); c.stroke(); c.save(); c.translate(x + sx * z, y + sy * z); c.rotate(va); fronds(c, r, [c.fillStyle, c.fillStyle]); c.restore(); }, draw: function (c, P, t) {
        var a = P(x, y, 0), b = P(x, y, z), k = b[2] * r / 50, m = [(a[0] + b[0]) / 2 + 2, (a[1] + b[1]) / 2 - 2];
        c.lineCap = 'round'; line(c, [a, m, b], 11 * a[2], '#8a5a3a'); c.setLineDash([5, 5]); line(c, [a, m, b], 8 * a[2], '#a8734a'); c.setLineDash([]); c.lineCap = 'butt';
        stamp(c, low, b[0] + 2, b[1] + 4, k); stamp(c, high, b[0] + Math.sin(t * 1.3 + seed) * 2, b[1] + Math.cos(t * 1.1 + seed) * 1.2, k); } }; },
    pine: function (x, y, z, r, seed, snow) { var v = Math.floor(seed) % 3, lay = [0, 1, 2, 3, 4, 5].map(function (i) { return pic('pine' + v + i + snow, 84, 84, function (c) { var k = 40 * (1 - i / 6.4), a = v * 0.7 + i * 0.5; star(c, 0, 0, k, 9, 0.66, a, i % 2 ? '#2f6a55' : '#24564a'); star(c, -k * 0.12, -k * 0.14, k * 0.72, 9, 0.62, a, snow ? (i % 2 ? '#f4f9ff' : '#cfe0f5') : '#4d8f62'); }); });
      return { x: x, y: y, r: r * 0.7, crown: r, z: z, lower: function (v) { z = v; }, shadow: function (c, sx, sy) { for (var i = 0; i < 6; i++) star(c, x + sx * z * i / 6, y + sy * z * i / 6, r * (1 - i / 6.5), 9, 0.7, seed, c.fillStyle); }, draw: function (c, P) { for (var i = 0; i < 6; i++) { var q = P(x, y, 8 + z * i / 6); stamp(c, lay[i], q[0], q[1], q[2] * r / 40); } } }; },
    bush: function (x, y, r, cols) { var lay = [0, 1, 2].map(function (i) { return pic('bush' + cols[i] + i, 48, 48, function (c) { star(c, 0, 0, 22 * [1, 0.76, 0.46][i], 9, 0.86, i, cols[i]); }); });
      return { x: x, y: y, r: r, z: 16, shadow: function (c, sx, sy) { c.beginPath(); c.arc(x + sx * 12, y + sy * 12, r, 0, TAU); c.fill(); }, draw: function (c, P) { for (var i = 0; i < 3; i++) { var q = P(x - i * 2, y - i * 2, i * 9); stamp(c, lay[i], q[0], q[1], q[2] * r / 22); } } }; },
    rock: function (x, y, r, z, seed, cols) { var R = A.rng(seed), n = 9, sh = [], N = cols.length, i, dark = cols.map(function (q) { return A.mix(q, '#1a1038', 0.25); }), shine = A.mix(cols[N - 1], '#fff0d0', 0.35); for (i = 0; i < n; i++) sh.push(0.78 + R() * 0.32);
      function ring(k, o) { return sh.map(function (v, i) { var a = i / n * TAU; return [x + Math.cos(a) * r * v * k + o, y + Math.sin(a) * r * v * k + o]; }); }
      var rings = cols.map(function (_, i) { return ring(1 - i * 0.055, 0); }), cap = ring(0.42, -r * 0.12), inShade = sh.map(function (_, j) { return Math.cos((j + 0.5) / n * TAU) + Math.sin((j + 0.5) / n * TAU) > 0.1; });
      return { x: x, y: y, r: r, z: z, lower: function (v) { z = v; }, corners: rings[N - 1], shadow: function (c, sx, sy) { smear(c, rings[0], sx, sy, z); }, draw: function (c, P) { var last, B; for (var i = 0; i < N; i++) { B = rings[i].map(function (p) { return P(p[0], p[1], z * i / (N - 1)); });
        if (last) for (var s = 0; s < 2; s++) { c.fillStyle = s ? dark[i] : cols[i]; c.beginPath(); for (var j = 0; j < n; j++) { var m = (j + 1) % n; if (inShade[j] === !!s && (last[m][0] - last[j][0]) * (B[j][1] - last[j][1]) - (last[m][1] - last[j][1]) * (B[j][0] - last[j][0]) > 0) poly(c, [last[j], last[m], B[m], B[j]]); } c.fill(); } last = B; }
        fill(c, last, cols[N - 1]); fill(c, cap.map(function (p) { return P(p[0], p[1], z); }), shine); } }; },
    cactus: function (x, y, z) { var arms = [[-1, 0.34, 0.72], [1, 0.48, 0.86]]; return { x: x, y: y, r: 12, crown: 18, z: z, lower: function (v) { z = v; }, shadow: function (c, sx, sy) { c.lineWidth = 13; c.beginPath(); c.moveTo(x, y); c.lineTo(x + sx * z, y + sy * z); c.stroke(); c.lineWidth = 9; arms.forEach(function (a) { c.beginPath(); c.moveTo(x + sx * z * a[1], y + sy * z * a[1]); c.lineTo(x + a[0] * 16 + sx * z * a[1], y + a[0] * 5 + sy * z * a[1]); c.lineTo(x + a[0] * 16 + sx * z * a[2], y + a[0] * 5 + sy * z * a[2]); c.stroke(); }); }, draw: function (c, P) {
        var a = P(x, y, 0), b = P(x, y, z), k = b[2]; c.lineCap = c.lineJoin = 'round';
        var limb = arms.map(function (m) { return [P(x, y, z * m[1]), P(x + m[0] * 16, y + m[0] * 5, z * m[1]), P(x + m[0] * 16, y + m[0] * 5, z * m[2])]; });
        limb.forEach(function (l) { line(c, l, 12 * k, '#2f6340'); }); line(c, [a, b], 18 * k, '#2f6340'); limb.forEach(function (l) { line(c, l, 7 * k, '#4f9a5c'); }); line(c, [a, b], 12 * k, '#4b9159'); line(c, [[a[0] - 3, a[1] - 3], [b[0] - 3, b[1] - 3]], 3 * k, '#86c070');
        star(c, b[0], b[1], 6 * k, 6, 0.5, 0, '#ffd1dc'); c.lineCap = 'butt'; } }; },
    umbrella: function (x, y, a, b, z, walk) { z = z || 22; var p = pic('umb' + a + b, 48, 48, function (c) { for (var i = 0; i < 8; i++) { c.fillStyle = i % 2 ? a : b; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 22, i / 8 * TAU, (i + 1) / 8 * TAU); c.fill(); } c.strokeStyle = 'rgba(20,14,40,.25)'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 21.2, 0, TAU); c.stroke(); c.fillStyle = '#fff6e6'; c.beginPath(); c.arc(0, 0, 2.4, 0, TAU); c.fill(); });
      return { x: x, y: y, r: 22, z: z, shadow: walk ? null : function (c, sx, sy) { c.beginPath(); c.arc(x + sx * 18, y + sy * 18, 21, 0, TAU); c.fill(); }, draw: function (c, P, t) { var X = x, Y = y; if (walk) { var s = Math.sin(t * walk[2] + x); X += walk[0] * s; Y += walk[1] * s; } var q = P(X, Y, z + (walk ? Math.abs(Math.sin(t * 5 + y)) * 2 : 0)); stamp(c, p, q[0], q[1], q[2] * (walk ? 0.62 : 1)); } }; },
    stall: function (x, y, a, col) { var w = 64, h = 40, q = rect(x, y, w, h, a), C = Math.cos(a), S = Math.sin(a); return { kind: 'stall', x: x, y: y, r: 40, z: 30, corners: q, lights: [{ x: x, y: y, c: '255,190,110', r: 130 }], shadow: function (c, sx, sy) { smear(c, q, sx, sy, 30); }, draw: function (c, P) { // a striped awning on posts, with goods under it
        c.strokeStyle = '#6b4a3a'; c.lineWidth = 3; c.beginPath(); q.forEach(function (p) { var u = P(p[0], p[1], 0), v = P(p[0], p[1], 28); c.moveTo(u[0], u[1]); c.lineTo(v[0], v[1]); }); c.stroke();
        var at = function (u, v, z) { return P(x + C * (u - 0.5) * w - S * (v - 0.5) * h, y + S * (u - 0.5) * w + C * (v - 0.5) * h, z); };
        for (var i = 0; i < 6; i++) fill(c, [at(i / 6, -0.12, 24), at((i + 1) / 6 + 0.005, -0.12, 24), at((i + 1) / 6 + 0.005, 0.8, 34), at(i / 6, 0.8, 34)], i % 2 ? '#fff4e0' : col);
        for (i = 0; i < 7; i++) { var g = at(0.08 + i * 0.14, 1.02, 8); c.fillStyle = ['#ff8f4a', '#ffd35a', '#8fd06a', '#ff5f7a'][i % 4]; c.beginPath(); c.arc(g[0], g[1], 4.5 * g[2], 0, TAU); c.fill(); }
      } }; },
    lamp: function (x, y, z, col) { return { x: x, y: y, r: 6, z: z, lights: [{ x: x, y: y, c: col, r: 250 }], glow: col, shadow: null, draw: function (c, P) { var a = P(x, y, 0), b = P(x, y, z); line(c, [a, b], 5, '#454a6a'); c.fillStyle = 'rgb(' + col + ')'; c.beginPath(); c.arc(b[0], b[1], 8, 0, TAU); c.fill(); } }; },
    lighthouse: function (x, y) { var z = 230; return { kind: 'lighthouse', x: x, y: y, r: 60, z: z, keep: true, lights: [{ x: x, y: y, c: '255,236,170', r: 420 }], beam: true, shadow: function (c, sx, sy) { for (var i = 0; i < 30; i++) { c.beginPath(); c.arc(x + sx * z * i / 30, y + sy * z * i / 30, 44 - i * 0.7, 0, TAU); c.fill(); } }, draw: function (c, P) { for (var i = 0; i <= 26; i++) { var q = P(x, y, z * i / 26); c.fillStyle = i > 23 ? '#ffe9a0' : Math.floor(i / 5) % 2 ? '#d8402f' : '#fbf3e4'; c.beginPath(); c.arc(q[0], q[1], (44 - i * 0.8) * q[2], 0, TAU); c.fill(); if (i <= 23) { c.fillStyle = 'rgba(30,16,60,.12)'; c.beginPath(); c.arc(q[0] + 5, q[1] + 4, (38 - i * 0.8) * q[2], 0, TAU); c.fill(); } } q = P(x, y, z + 12); c.fillStyle = '#a92b26'; c.beginPath(); c.arc(q[0], q[1], 18 * q[2], 0, TAU); c.fill(); c.fillStyle = '#e8584a'; c.beginPath(); c.arc(q[0] - 4, q[1] - 4, 9 * q[2], 0, TAU); c.fill(); } }; },
    arch: function (x, y, a, w, z) { // a natural bridge: two pillars of rock with a layered slab across them
      var C = Math.cos(a), S = Math.sin(a), R = A.rng(Math.floor(x + y)), k, cols = ['#7d3426', '#b9573a', '#d07048', '#a04c34', '#d98352', '#ecae72'], slab = [], legs = [-1, 1].map(function (s) { return PROP.rock(x + s * C * w * 0.42, y + s * S * w * 0.42, 34, z * 0.72, Math.floor(R() * 999), ['#7d3426', '#a04c34', '#c06040', '#c96a42']); });
      for (k = 0; k < 14; k++) { var u = k / 14 * TAU, e = 0.94 + R() * 0.12, cu = Math.cos(u), su = Math.sin(u), lx = Math.sign(cu) * Math.pow(Math.abs(cu), 0.8) * (w * 0.5 + 24) * e, ly = Math.sign(su) * Math.pow(Math.abs(su), 0.62) * 30 * e; slab.push([x + C * lx - S * ly, y + S * lx + C * ly]); }
      function shrink(f) { return slab.map(function (p) { return [x + (p[0] - x) * (1 - (1 - f) * 0.3), y + (p[1] - y) * f]; }); }
      var rings = [0.9, 1, 1, 0.95, 0.9].map(shrink), cap = shrink(0.5), at = [0.6, 0.68, 0.8, 0.9, 1], dark = cols.map(function (q) { return A.mix(q, '#1a1038', 0.28); });
      return { kind: 'arch', x: x, y: y, r: w / 2 + 34, z: z, lower: function (v) { legs.forEach(function (l) { l.lower(v * 0.72); }); z = v; }, corners: slab, shadow: function (c, sx, sy) { legs.forEach(function (l) { l.shadow(c, sx, sy); }); for (var i = 0; i <= 12; i++) { var f = z * (0.62 + 0.38 * i / 12); c.beginPath(); slab.forEach(function (p) { c.lineTo(p[0] + sx * f, p[1] + sy * f); }); c.fill(); } }, draw: function (c, P, t) {
        legs.forEach(function (l) { l.draw(c, P, t); }); var last = null, B; rings.forEach(function (g, i) { B = g.map(function (p) { return P(p[0], p[1], z * at[i]); }); if (last) for (var s = 0; s < 2; s++) { c.fillStyle = s ? dark[i] : cols[i]; c.beginPath(); for (var j = 0; j < 14; j++) { var m = (j + 1) % 14, sh = Math.cos((j + 0.5) / 14 * TAU + a) + Math.sin((j + 0.5) / 14 * TAU + a) > 0.1; if (sh === !!s && (last[m][0] - last[j][0]) * (B[j][1] - last[j][1]) - (last[m][1] - last[j][1]) * (B[j][0] - last[j][0]) > 0) poly(c, [last[j], last[m], B[m], B[j]]); } c.fill(); } last = B; });
        fill(c, last, '#e09a62'); fill(c, cap.map(function (p) { return P(p[0] - 3, p[1] - 3, z); }), '#f0bd84'); } }; },
    frame: function (x, y, a, z) { // the timber head of a mine shaft, with a wheel that turns
      var q = rect(x, y, 64, 44, a), C = Math.cos(a), S = Math.sin(a); return { kind: 'frame', x: x, y: y, r: 44, z: z, lower: function (v) { z = v; }, corners: q, shadow: function (c, sx, sy) { c.lineWidth = 7; q.forEach(function (p) { c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(x + (p[0] - x) * 0.45 + sx * z, y + (p[1] - y) * 0.45 + sy * z); c.stroke(); }); c.beginPath(); c.arc(x + sx * z, y + sy * z, 22, 0, TAU); c.fill(); }, draw: function (c, P, t) {
        fill(c, q.map(function (p) { return P(x + (p[0] - x) * 0.6, y + (p[1] - y) * 0.6, 0); }), '#2a1620');
        var at = function (p, f) { return P(p[0] + (x - p[0]) * 0.55 * f, p[1] + (y - p[1]) * 0.55 * f, z * f); }; c.lineCap = 'round';
        [0.38, 0.72].forEach(function (f) { var g = q.map(function (p) { return at(p, f); }); g.push(g[0]); line(c, g, 5, '#6d4838'); }); q.forEach(function (p) { line(c, [at(p, 0), at(p, 1)], 8, '#8d6248'); line(c, [at(p, 0), at(p, 1)], 3, '#b98a62'); });
        fill(c, q.map(function (p) { return at(p, 1); }), '#a9794f'); var o = P(x, y, z + 8), k = o[2]; c.strokeStyle = '#3a2a34'; c.lineWidth = 5 * k; c.beginPath(); c.arc(o[0], o[1], 17 * k, 0, TAU); c.stroke(); c.lineWidth = 2.5 * k; c.beginPath(); for (var i = 0; i < 3; i++) { var u = t * 0.8 + i * Math.PI / 3; c.moveTo(o[0] - Math.cos(u) * 17 * k, o[1] - Math.sin(u) * 17 * k); c.lineTo(o[0] + Math.cos(u) * 17 * k, o[1] + Math.sin(u) * 17 * k); } c.stroke(); c.lineCap = 'butt'; } }; },
    pylon: function (x, y, a, z) { var C = Math.cos(a), S = Math.sin(a); return { x: x, y: y, r: 26, z: z, keep: true, shadow: function (c, sx, sy) { c.lineWidth = 8; c.beginPath(); c.moveTo(x, y); c.lineTo(x + sx * z, y + sy * z); c.stroke(); c.beginPath(); c.moveTo(x + sx * z - S * 26, y + sy * z + C * 26); c.lineTo(x + sx * z + S * 26, y + sy * z - C * 26); c.stroke(); }, draw: function (c, P) { var o = P(x, y, 0), p = P(x, y, z), l = P(x - S * 26, y + C * 26, z), r = P(x + S * 26, y - C * 26, z); c.lineCap = 'round'; line(c, [o, p], 9, '#4a5878'); line(c, [o, p], 3, '#8fa2c8'); line(c, [l, r], 8, '#e0583a'); c.lineCap = 'butt'; } }; }
  };

  // Glowing letters on the wall of a building, one brighter than the others in turn
  function sign(c, P, a, b, z, word, col, t) {
    var L = function (u, v) { return P(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, z * v); }, on = Math.floor(t * 2.4) % 4;
    fill(c, [L(0.31, 0.12), L(0.69, 0.12), L(0.69, 0.94), L(0.31, 0.94)], '#0d0a1c'); c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); poly(c, [L(0.33, 0.15), L(0.67, 0.15), L(0.67, 0.91), L(0.33, 0.91)]); c.stroke();
    c.lineCap = 'round'; word.forEach(function (g, i) { c.strokeStyle = on === i || on === 3 ? '#ffffff' : col; c.lineWidth = on === i || on === 3 ? 4 : 3; c.beginPath(); g.forEach(function (s) { var p = L(0.41 + s[0] * 0.18, 0.85 - i * 0.24 - s[1] * 0.16), q = L(0.41 + s[2] * 0.18, 0.85 - i * 0.24 - s[3] * 0.16); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); }); c.stroke(); }); c.lineCap = 'butt';
  }

  // ------------------------------------------------------------------ where everything stands
  function plan(T) {
    survey(T);
    var R = A.rng(T.n * 31 + 5), Q = A.rng(T.n * 17 + 3), b = T.box, lk = LOOK[T.light], night = lk.night > 0.6, props = [], kept = [], tries, x, y, d, i, at = root.TRACKS.at;
    var S = { x: b[0] - MARGIN, y: b[1] - MARGIN, look: lk, mid: centre(T), under: [], over: [], steam: [], stands: [], boats: [], gulls: [], weeds: [], glows: [], tiles: [], marks: [], props: props };
    function clear(x, y) { return T.far(x, y) - T.wall; }
    function free(x, y, r) { var i, q; for (i = 0; i < props.length; i++) { q = props[i]; if (Math.hypot(q.x - x, q.y - y) < q.r + r) return false; } for (i = 0; i < kept.length; i++) { q = kept[i]; if (Math.hypot(q[0] - x, q[1] - y) < q[2] + r) return false; } return true; }
    function dry(x, y, r) { return T.world !== 'coast' || T.sea(x, y) < -r; }
    function scatter(n, lo, hi, r, make, reach) { for (tries = 0; n > 0 && tries < 9000; tries++) { x = b[0] - 420 + R() * (b[2] - b[0] + 840); y = b[1] - 420 + R() * (b[3] - b[1] + 840); d = clear(x, y); if (d < lo || d > hi || !free(x, y, r) || !dry(x, y, reach == null ? 60 : reach)) continue; props.push(make(x, y, d)); n--; } }
    // The longest straight line that stays clear of the road: for a ski lift or a mine railway
    function stretch(room, most) { var best = null, bl = 300; for (var k = 0; k < 1500; k++) { var ax = b[0] - 380 + Q() * (b[2] - b[0] + 760), ay = b[1] - 380 + Q() * (b[3] - b[1] + 760), an = Q() * TAU, l = 0; if (clear(ax, ay) < room) continue; while (l < most) { var px = ax + Math.cos(an) * (l + 40), py = ay + Math.sin(an) * (l + 40); if (clear(px, py) < room || px < b[0] - 420 || px > b[2] + 420 || py < b[1] - 420 || py > b[3] + 420 || !free(px, py, 50)) break; l += 40; } if (l > bl) { bl = l; best = { x: ax, y: ay, a: an, len: l, X: ax + Math.cos(an) * l, Y: ay + Math.sin(an) * l }; } } if (best) for (k = 0; k <= best.len; k += 50) kept.push([best.x + Math.cos(best.a) * k, best.y + Math.sin(best.a) * k, 50]); return best; }

    if (T.id === 'coast-2') { var lh = at(T, 0.60, 0); for (d = 0; d < 700; d += 10) { x = lh.x + Math.sin(lh.a) * -d; y = lh.y + Math.cos(lh.a) * d; if (clear(x, y) > 130) break; x = lh.x + Math.sin(lh.a) * d; y = lh.y - Math.cos(lh.a) * d; if (clear(x, y) > 130) break; } props.push(PROP.lighthouse(x, y)); }
    // Crowds: at the start, and outside the tightest corner that is far from it
    var k0 = 0, kb = 0; for (i = 0; i < T.n; i++) { var u = i / T.n; if (u > 0.12 && u < 0.88 && Math.abs(T.k[i]) > kb) { kb = Math.abs(T.k[i]); k0 = i; } }
    crowd(0.012, 0, 300); crowd(k0 / T.n, T.k[k0] > 0 ? -1 : 1, 260);
    function crowd(u, side, len) {
      var best = null; (side ? [side, -side] : [1, -1]).forEach(function (sd) { if (best && side) return; var p = [], seats = 0; for (var row = 0; row < 3; row++) for (var k = 0; k < len / 14; k++) { var uu = u + (k * 14 - len / 2 + Q() * 5) / T.len, lat = T.wall + 24 + row * 17, o = at(T, uu, sd * lat / T.half); if (T.far(o.x, o.y) < lat - 6 || !dry(o.x, o.y, 6) || !free(o.x, o.y, 14)) continue; seats++; if (Q() < 0.14) continue; p.push({ x: o.x, y: o.y, z: 6 + row * 9, c: Math.floor(Q() * 6), f: Q() * 6, flag: Q() < 0.13 ? Math.floor(Q() * 3) + 1 : 0, a: o.a }); } if (seats > 24 && (!best || p.length > best.p.length)) best = { p: p, side: sd }; });
      if (!best) return;
      var c0 = at(T, u, best.side * (T.wall + 42) / T.half), us = []; for (var k = -len / 2 - 8; k <= len / 2 + 8; k += 14) us.push(u + k / T.len);
      us = us.filter(function (v) { var o = at(T, v, best.side * (T.wall + 60) / T.half); return T.far(o.x, o.y) > T.wall + 52 && free(o.x, o.y, 22); });
      best.p.sort(function (a, b) { return a.z - b.z; }); S.stands.push({ x: c0.x, y: c0.y, r: len / 2 + 60, p: best.p }); us.forEach(function (v) { var o = at(T, v, best.side * (T.wall + 42) / T.half); kept.push([o.x, o.y, 36]); });
      S.over.push({ x: c0.x, y: c0.y, r: len / 2 + 90, paint: function (c) { // the benches
        c.lineCap = 'butt'; [[42, 60, lk.shade, 0.35, 8], [42, 58, '#8d6a55', 1, 0], [25, 14, '#c79a72', 1, 0], [42, 14, '#d9ad82', 1, 0], [59, 14, '#ebc296', 1, 0]].forEach(function (l) { c.globalAlpha = l[3]; c.strokeStyle = T.world === 'city' ? A.mix(l[2], '#3a3f8a', l[3] < 1 ? 0 : 0.45) : l[2]; c.lineWidth = l[1]; c.beginPath(); us.forEach(function (v) { var o = at(T, v, best.side * (T.wall + l[0]) / T.half); c.lineTo(o.x + l[4] * lk.sun[0] * 2, o.y + l[4] * lk.sun[1] * 2); }); c.stroke(); }); c.globalAlpha = 1; } });
    }

    if (T.world === 'coast') {
      S.isle = new Path2D(); for (i = 0; i < T.n; i += 6) { var br = beach(T, i); S.isle.moveTo(T.x[i] + br, T.y[i]); S.isle.arc(T.x[i], T.y[i], br, 0, TAU); }
      pier(); huts();
      var pal = [['#e9745a', '#f6dfc0'], ['#4aa3a0', '#f3e7d3'], ['#d9b06a', '#f0c9a2'], ['#7a6bb0', '#f1dccb'], ['#5c86b8', '#e4d6dc'], ['#c8553d', '#ead2b8']];
      scatter(44, 96, 520, 105, function (x, y) { var q = pal[Math.floor(R() * 6)]; return PROP.box(x, y, 90 + R() * 80, 80 + R() * 60, 40 + R() * 80, { a: (R() - 0.5) * 0.5, roof: q[0], wall: q[1], win: ['#ffe08a', '#33405e'], lit: lk.night ? 0.8 : 0.35, sun: lk.sun, light: lk.night ? ['255,190,90', 170] : null }); }, 90);
      scatter(210, 26, 420, 34, function (x, y) { return PROP.palm(x, y, 70 + R() * 34, 36 + R() * 14, R() * 6); }, 24);
      scatter(230, 14, 460, 18, function (x, y) { return PROP.bush(x, y, 12 + R() * 9, ['#2f5f33', '#477f3b', '#7fae4d']); }, 50);
      scatter(46, 80, 230, 30, function (x, y) { return PROP.umbrella(x, y, ['#ef5b4c', '#2f9db3', '#f2b33d'][Math.floor(R() * 3)], '#fff4e0'); }, 24);
      for (i = 0, tries = 0; i < 7 && tries < 4000; tries++) { x = b[0] - 460 + Q() * (b[2] - b[0] + 920); y = b[1] - 460 + Q() * (b[3] - b[1] + 920); if (T.sea(x, y) < 130 || S.boats.some(function (q) { return Math.hypot(q.x - x, q.y - y) < 420; })) continue; S.boats.push({ x: x, y: y, f: Q() * 6, a: Q() * TAU, c: ['#ef5b4c', '#fff4e0', '#f2b33d', '#2f9db3'][i % 4] }); i++; }
      for (i = 0; i < 9; i++) { var gs = T.shore[Math.floor(Q() * T.shore.length)]; S.gulls.push({ x: gs[0], y: gs[1], r: 90 + Q() * 130, v: 0.25 + Q() * 0.25, f: Q() * 6, z: 110 + Q() * 70 }); }
    } else if (T.world === 'city') {
      var neon = ['#ff3d9a', '#29d8ff', '#8a5bff', '#ffb52e', '#3dffb0'], wet = T.light === 'rain';
      S.rail = { y: wet ? b[3] + T.wall + 200 : b[1] - T.wall - 200, x0: b[0] - MARGIN, x1: b[2] + MARGIN, z: 62 }; for (x = S.rail.x0; x < S.rail.x1; x += 90) kept.push([x, S.rail.y, 62]);
      if (wet) scatter(34, 34, 190, 46, function (x, y) { var n = Math.floor(R() * T.n / 3) * 3; return PROP.stall(x, y, Math.round(R() * 3) * Math.PI / 2, ['#ff5f6d', '#29b8d8', '#ffb52e', '#8a6bff'][n % 4]); });
      if (wet) for (i = 0, tries = 0; i < 46 && tries < 4000; tries++) { x = b[0] - 300 + Q() * (b[2] - b[0] + 600); y = b[1] - 300 + Q() * (b[3] - b[1] + 600); if (clear(x, y) < 42 || clear(x, y) > 260 || !free(x, y, 16)) continue; props.push(PROP.umbrella(x, y, ['#ff5f8f', '#5fd6ff', '#ffd35a', '#b58cff'][i % 4], ['#ffd9e6', '#e4f8ff', '#fff4d0', '#efe4ff'][i % 4], 16, [Q() * 26 - 13, Q() * 26 - 13, 0.4 + Q() * 0.5])); i++; }
      scatter(170, 112, 700, 112, function (x, y, d) { var trim = R() < 0.7 ? neon[Math.floor(R() * 5)] : null; return PROP.box(x, y, 120 + R() * 60, 110 + R() * 60, 44 + R() * 30 + Math.min(210, (d - 100) * 0.9) * (0.5 + R() * 0.5), { a: 0, roof: ['#4a4d84', '#3f4478', '#5a4688', '#35607f'][Math.floor(R() * 4)], wall: ['#565a9a', '#4b468a', '#3f6190', '#6a4a8c'][Math.floor(R() * 4)], win: [['#ffe08a', '#8fe6ff', '#ffb3dd'][Math.floor(R() * 3)], '#1a1b34'], lit: 0.55, trim: trim, sign: Q() < 0.5 ? neon[Math.floor(Q() * 5)] : null, crown: Q() < 0.3 && trim, sun: lk.sun, night: true }); });
      scatter(70, 84, 640, 72, function (x, y, d) { var trim = R() < 0.5 ? neon[Math.floor(R() * 5)] : null; return PROP.box(x, y, 74 + R() * 34, 70 + R() * 34, 34 + R() * 26 + Math.min(90, (d - 80) * 0.6) * R(), { a: 0, roof: ['#4a4d84', '#5a4688', '#35607f'][Math.floor(R() * 3)], wall: ['#565a9a', '#3f6190', '#6a4a8c'][Math.floor(R() * 3)], win: [['#ffe08a', '#8fe6ff', '#ffb3dd'][Math.floor(R() * 3)], '#1a1b34'], lit: 0.55, trim: trim, crown: Q() < 0.2 && trim, sun: lk.sun, night: true }); });
      scatter(150, 20, 420, 26, function (x, y) { return PROP.bush(x, y, 13 + R() * 8, ['#1c3f4a', '#24606a', '#2f8a86']); });
      for (i = 0, tries = 0; i < 12 && tries < 900; tries++) { var gu = Q(), go = at(T, gu, (Q() < 0.5 ? -1 : 1) * (T.wall + 26) / T.half); if (clear(go.x, go.y) < 20 || !free(go.x, go.y, 18)) continue; kept.push([go.x, go.y, 26]); grate(go); i++; }
    } else if (T.world === 'snow') {
      var lift = stretch(105, 1500); if (lift) { S.lift = lift; for (i = 0; i <= Math.round(lift.len / 380); i++) { d = i * lift.len / Math.round(lift.len / 380); props.push(PROP.pylon(lift.x + Math.cos(lift.a) * d, lift.y + Math.sin(lift.a) * d, lift.a, 104)); } }
      for (i = 0; i < 9; i++) trail(b[0] - 300 + Q() * (b[2] - b[0] + 600), b[1] - 300 + Q() * (b[3] - b[1] + 600), Q() * TAU, i % 3);
      scatter(26, 78, 520, 95, function (x, y) { return PROP.cabin(x, y, 110 + R() * 40, 84 + R() * 20, 26, R() * 3, ['#f7fbff', '#b9cdea'], ['#8a5438', '#a4643e', '#6f4a44'][Math.floor(R() * 3)], { smoke: true }); });
      scatter(26, 100, 640, 130, function (x, y) { return PROP.rock(x, y, 80 + R() * 50, 90 + R() * 80, Math.floor(R() * 999), ['#5f6f92', '#7384a8', '#8a9bbd', '#a9b9d6', '#e6eefb', '#ffffff']); });
      scatter(560, 14, 640, 30, function (x, y) { return PROP.pine(x, y, 66 + R() * 50, 28 + R() * 14, R() * 6, true); });
    } else {
      if (T.id === 'desert-2') { var mine = stretch(60, 900); if (mine) { S.mine = mine; rails(mine); } }
      for (i = 0, tries = 0; i < 4 && tries < 3000; tries++) { var au = Q(), ao = at(T, au, (Q() < 0.5 ? -1 : 1) * (T.wall + 165 + Q() * 70) / T.half); if (clear(ao.x, ao.y) < 140 || !free(ao.x, ao.y, 120)) continue; props.push(PROP.arch(ao.x, ao.y, ao.a + (Q() - 0.5) * 0.8, 190 + Q() * 60, 118)); i++; }
      if (T.id === 'desert-2') scatter(5, 74, 300, 70, function (x, y) { return PROP.frame(x, y, R() * 3, 84); });
      scatter(64, 110, 640, 140, function (x, y) { return PROP.rock(x, y, 70 + R() * 70, 80 + R() * 110, Math.floor(R() * 999), ['#8f3f2c', '#b9573a', '#c96a42', '#9a4630', '#d98352', '#c06040', '#ecae72']); });
      scatter(170, 18, 560, 34, function (x, y) { return PROP.rock(x, y, 16 + R() * 18, 16 + R() * 20, Math.floor(R() * 999), ['#8f4a34', '#b9683f', '#dd9a62']); });
      scatter(210, 18, 560, 24, function (x, y) { return PROP.cactus(x, y, 40 + R() * 34); });
      if (T.id === 'desert-2') scatter(12, 60, 400, 90, function (x, y) { return PROP.cabin(x, y, 110, 78, 40, R() * 3, ['#8d6248', '#6d4838'], '#a9794f'); });
      scatter(260, 12, 500, 18, function (x, y) { return PROP.bush(x, y, 9 + R() * 7, ['#7a7440', '#a09650', '#cdbb68']); });
      for (i = 0; i < 7; i++) S.weeds.push({ x: Q(), y: Q(), v: 50 + Q() * 60, f: Q() * 6 });
    }
    if (lk.night > 0.3) for (var k = 0, i2 = 0; i2 < T.n; i2 += Math.round(420 / T.ds), k++) { var o = at(T, i2 / T.n, (k % 2 ? 1 : -1) * (T.wall + 14) / T.half); if (clear(o.x, o.y) > 8) props.push(PROP.lamp(o.x, o.y, 54, T.world === 'city' ? ['255,70,170', '60,210,255', '255,190,90'][k % 3] : '255,200,120')); }

    // Planks out over the water, from a stretch of shore that has open sea in front of it
    function pier() {
      var best = null; for (i = 0; i < 400; i++) { var s = T.shore[Math.floor(Q() * T.shore.length)], n = 1; if (clear(s[0], s[1]) < 70 || clear(s[0], s[1]) > 420) continue; while (n < 9 && T.sea(s[0] + s[2] * n * 36, s[1] + s[3] * n * 36) > n * 26) n++; if (!best || n > best.n) best = { s: s, n: n }; }
      if (!best || best.n < 6) return;
      var p = best.s, a = Math.atan2(p[3], p[2]), L = 270; for (i = -60; i < L + 60; i += 40) kept.push([p[0] + p[2] * i, p[1] + p[3] * i, 40]);
      S.over.push({ x: p[0] + p[2] * L / 2, y: p[1] + p[3] * L / 2, r: L, paint: function (c) { var dx = lk.sun[0] * 14, dy = lk.sun[1] * 14; c.globalAlpha = 0.35; c.fillStyle = lk.shade; c.save(); c.translate(p[0] + dx, p[1] + dy); c.rotate(a); c.fillRect(-46, -17, L + 46, 34); c.fillRect(L - 40, -48, 88, 96); c.restore(); c.globalAlpha = 1; c.translate(p[0], p[1]); c.rotate(a);
        [[-46, -17, L + 46, 34], [L - 40, -48, 88, 96]].forEach(function (r) { c.fillStyle = '#b98a62'; c.fillRect(r[0], r[1], r[2], r[3]); c.fillStyle = '#d9b184'; for (var u = r[0]; u < r[0] + r[2] - 4; u += 8) c.fillRect(u, r[1], 6, r[3]); c.strokeStyle = '#7a5238'; c.lineWidth = 3; c.strokeRect(r[0], r[1], r[2], r[3]); }); c.fillStyle = '#5a3c30'; for (var u = 0; u < L - 40; u += 44) { c.fillRect(u, -20, 7, 7); c.fillRect(u, 13, 7, 7); } } });
      props.push(PROP.cabin(p[0] + p[2] * (L + 4), p[1] + p[3] * (L + 4), 44, 40, 22, a, ['#2f9db3', '#23788c'], '#fff4e0', { stripes: '#fff4e0', up: 16 }));
      S.boats.push({ x: p[0] + p[2] * 200 - p[3] * 60, y: p[1] + p[3] * 200 + p[2] * 60, f: 0, a: a, c: '#fff4e0', tied: true });
    }
    function huts() { var cols = [['#ef5b4c', '#c23f36'], ['#2f9db3', '#237b8f'], ['#f2b33d', '#c98a24'], ['#ec7fa6', '#c25a80'], ['#5c86b8', '#446a98']], rows = 0; for (tries = 0; rows < 4 && tries < 500; tries++) { var s = T.shore[Math.floor(Q() * T.shore.length)], ok = [], a = Math.atan2(s[2], -s[3]); for (i = -2; i <= 2; i++) { x = s[0] - s[2] * 52 - s[3] * i * 50; y = s[1] - s[3] * 52 + s[2] * i * 50; if (clear(x, y) > 66 && T.sea(x, y) < -34 && T.sea(x, y) > -75 && free(x, y, 24)) ok.push([x, y, i + 2]); } if (ok.length < 4) continue; rows++; ok.forEach(function (o) { var q = cols[(o[2] + rows) % 5]; props.push(PROP.cabin(o[0], o[1], 30, 30, 20, a + Math.PI / 2, q, '#fff4e0', { stripes: '#fff4e0', up: 13 })); }); } }
    function grate(o) { S.steam.push({ x: o.x, y: o.y, f: Q() * 9 }); S.over.push({ x: o.x, y: o.y, r: 30, paint: function (c) { c.translate(o.x, o.y); c.rotate(o.a); c.fillStyle = '#0f1022'; c.beginPath(); c.roundRect(-18, -12, 36, 24, 4); c.fill(); c.fillStyle = '#6a70a8'; for (var i = 0; i < 5; i++) c.fillRect(-14 + i * 6, -9, 3, 18); } }); }
    function trail(x, y, a, kind) { var p = [], f = Q; for (var i = 0; i < 46; i++) { a += (f() - 0.5) * 0.45; x += Math.cos(a) * 17; y += Math.sin(a) * 17; p.push([x, y, a, i % 2 ? 1 : -1]); } S.under.push({ x: p[23][0], y: p[23][1], r: 420, paint: function (c) { c.fillStyle = 'rgba(110,135,190,.5)'; p.forEach(function (q) { var C = Math.cos(q[2]), D = Math.sin(q[2]), w = kind === 0 ? 5 : 3; c.beginPath(); c.ellipse(q[0] - D * w * q[3], q[1] + C * w * q[3], kind === 1 ? 5 : 3.4, 2.6, q[2], 0, TAU); if (kind === 2) c.ellipse(q[0] + C * 7 - D * 5, q[1] + D * 7 + C * 5, 2, 2, 0, 0, TAU); c.fill(); }); } }); }
    function rails(m) { S.under.push({ x: (m.x + m.X) / 2, y: (m.y + m.Y) / 2, r: m.len / 2 + 60, paint: function (c) { c.translate(m.x, m.y); c.rotate(m.a); c.fillStyle = 'rgba(80,36,30,.35)'; c.fillRect(-20, -20, m.len + 40, 40); c.fillStyle = '#6d4838'; for (var u = 0; u < m.len; u += 17) c.fillRect(u, -15, 7, 30); c.fillStyle = '#b9a9a4'; c.fillRect(-6, -10, m.len + 12, 3); c.fillRect(-6, 7, m.len + 12, 3); c.fillStyle = '#4a2f2a'; c.fillRect(-14, -18, 9, 36); c.fillRect(m.len + 5, -18, 9, 36); } }); }

    settle(T, props);
    return S;
  }

  // Nothing tall may ever lean over the road. For every place the camera can be on a lap, look where the top of each thing
  // would appear, and make it lower until the road stays clear. What can't be made low enough goes.
  function settle(T, props) {
    var cams = [], i, j, L = T.half + 6; for (i = 0; i < T.n; i += 8) cams.push([T.x[i] + T.tx[i] * 200, T.y[i] + T.ty[i] * 170]);
    function hides(p) {
      var r = p.crown || 0, pts = p.corners || [[p.x, p.y]], near = T.far(p.x, p.y); if (near - p.r - r > L + 260) return false;
      for (var i = 0; i < cams.length; i++) { var X = p.x - cams[i][0], Y = p.y - cams[i][1]; if (Math.abs(X) > 860 || Math.abs(Y) > 500) continue; var f = p.z / (HIGH - p.z); for (var j = 0; j < pts.length; j++) { var x = pts[j][0] + (pts[j][0] - cams[i][0]) * f, y = pts[j][1] + (pts[j][1] - cams[i][1]) * f; if (T.far(x, y) - r * 0.8 < L) return true; } }
      return false;
    }
    for (i = props.length - 1; i >= 0; i--) { var p = props[i]; if (p.keep || p.glow || !hides(p)) continue; var z0 = p.z, lo = z0; while (lo > z0 * 0.45 && lo > 14) { p.z = lo *= 0.85; if (!hides(p)) break; } if (hides(p)) props.splice(i, 1); else if (p.lower) p.lower(p.z); }
  }

  // ------------------------------------------------------------------ barrier: a low wall along both sides
  function barrier(T) {
    var list = []; [-1, 1].forEach(function (s) { var run = [], i; for (i = 0; i <= T.n; i += 3) { var m = i % T.n, x = T.x[m] - T.ty[m] * T.wall * s, y = T.y[m] + T.tx[m] * T.wall * s, L = root.TRACKS.locate(T, x, y, m); if (Math.abs(L.d) < T.wall - 3) continue; run.push([x, y]); } for (i = 1; i < run.length; i++) list.push([run[i - 1][0], run[i - 1][1], run[i][0], run[i][1], i % 6 < 3]); }); return list;
  }

  var current = null;
  function prepare(T, view) {
    // vw, vh: the most of the world a camera of this shape can ever see at once; split screen looks from higher up
    var S = T.scene, far = view && view.w < 700 ? 0.58 : 0.70, vw = Math.round((view ? view.w : 1280) / far), vh = Math.round((view ? view.h : 720) / far);
    if (!S) {
      var g = A.canvas(256, 256), p = g.getContext('2d'), R = A.rng(5), i; for (i = 0; i < 1500; i++) { p.fillStyle = ROAD[T.world].grit[i % 2]; p.fillRect(R() * 256, R() * 256, 2, 2); }
      S = T.scene = plan(T); S.wall = barrier(T); S.grit = g; S.worn = new Path2D(); var L = root.DRIVER.line(T); for (i = 0; i < T.n; i += 2) S.worn.lineTo(L.x[i], L.y[i]); S.worn.closePath();
      if (S.look.night) S.lit = lightMap(T, S);
    }
    if (current !== T) { if (current && current.scene) drop(current.scene); current = T; }
    if (!(S.vw >= vw && S.vh >= vh)) { drop(S); S.vw = Math.max(vw, S.vw || 0); S.vh = Math.max(vh, S.vh || 0); layout(T, S, S.vw, S.vh); }
    else if (!S.seen) layout(T, S, S.vw, S.vh);
    return S;
  }
  // Give the memory back at once: phones allow little of it for pictures.
  function drop(S) { S.tiles.forEach(function (q) { if (q) q.width = q.height = 0; }); S.tiles = []; wipeMarks(S); }

  // All light that stands still, for the whole world, at an eighth of its size
  function lightMap(T, S) {
    var b = T.box, k = 1 / 8, cv = A.canvas((b[2] - b[0] + MARGIN * 2) * k, (b[3] - b[1] + MARGIN * 2) * k), c = cv.getContext('2d', { alpha: false }); c.fillStyle = S.look.amb; c.fillRect(0, 0, cv.width, cv.height); c.globalCompositeOperation = 'lighter';
    S.props.forEach(function (p) { if (p.lights) p.lights.forEach(function (l) { shine(c, l.c, (l.x - S.x) * k, (l.y - S.y) * k, l.r * k, T.world === 'snow' ? 0.4 : 0.72); }); });
    S.stands.forEach(function (s) { shine(c, '255,214,160', (s.x - S.x) * k, (s.y - S.y) * k, (s.r + 60) * k, 0.5); });
    return cv;
  }

  // Keep the picture inside the painted ground: near the edge of the world the car moves off centre instead.
  function clampCam(T, cam, view) {
    var b = T.box, hw = view.w / 2 / cam.zoom, hh = view.h / 2 / cam.zoom;
    cam.x = Math.max(b[0] - MARGIN + hw + 4, Math.min(b[2] + MARGIN - hw - 4, cam.x)); cam.y = Math.max(b[1] - MARGIN + hh + 4, Math.min(b[3] + MARGIN - hh - 4, cam.y)); return cam;
  }

  // ------------------------------------------------------------------ one frame
  // view: {x, y, w, h} on the canvas. cam: {x, y, zoom}. t: the clock of the scenery; race: the race clock, for the tide.
  // cars: [{x, y, z, a, shape, paint, tier, boosting, brake, steer, roll, squash, ghost, fade, trim, livery}]
  // fx: {marks, puffs, race, count, go}. detail: 2 everything, 1 half the weather and smoke, 0 no glows
  function draw(c, view, cam, T, cars, t, fx, detail) {
    var S = prepare(T, view), W = S.look, Z = cam.zoom, cx = view.x + view.w / 2, cy = view.y + view.h / 2, i, k, rd = ROAD[T.world], m0 = c.getTransform(), at = root.TRACKS.at;
    if (detail == null || detail === false) detail = 2; else if (detail === true) detail = 0;
    fx = fx || {}; var race = fx.race == null ? t : fx.race;
    function P(x, y, z) { var s = Z * HIGH / (HIGH - Math.min(z, HIGH * 0.8)); return [cx + (x - cam.x) * s, cy + (y - cam.y) * s, s]; }
    P.s = function (z) { return Z * HIGH / (HIGH - z); }; P.x = cam.x; P.y = cam.y; P.cx = cx; P.cy = cy;
    P.turn = function (c, a, k, x, y) { var C = Math.cos(a) * k, D = Math.sin(a) * k; c.setTransform(C, D, -D, C, x + m0.e, y + m0.f); }; P.back = function (c) { c.setTransform(m0); };
    function near(x, y, r) { return Math.abs(x - cam.x) * Z < view.w / 2 + r && Math.abs(y - cam.y) * Z < view.h / 2 + r; }
    function flat(x, y, w, h, cv, sx, sy, sw, sh) { c.drawImage(cv, sx, sy, sw, sh, cx + (x - cam.x) * Z, cy + (y - cam.y) * Z, w * Z, h * Z); }
    c.save(); c.beginPath(); c.rect(view.x, view.y, view.w, view.h); c.clip(); c.imageSmoothingEnabled = true;

    // ground tiles; each overlaps its neighbours by a hair, so no seam can show
    var x0 = cam.x - view.w / 2 / Z, y0 = cam.y - view.h / 2 / Z, x1 = x0 + view.w / Z, y1 = y0 + view.h / Z, i0 = Math.max(0, Math.floor((x0 - S.x) / S.step)), i1 = Math.min(S.cols - 1, Math.floor((x1 - S.x) / S.step)), j0 = Math.max(0, Math.floor((y0 - S.y) / S.step)), j1 = Math.min(S.rows - 1, Math.floor((y1 - S.y) / S.step)), g2 = GUT / S.scale;
    for (var j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
      var tx = S.x + i * S.step - g2, ty = S.y + j * S.step - g2, e = TILE / S.scale, ax = Math.max(0, Math.floor((x0 - tx) * S.scale) - 1), ay = Math.max(0, Math.floor((y0 - ty) * S.scale) - 1), bx = Math.min(TILE, Math.ceil((x1 - tx) * S.scale) + 1), by = Math.min(TILE, Math.ceil((y1 - ty) * S.scale) + 1);
      if (bx > ax && by > ay) flat(tx + ax / S.scale, ty + ay / S.scale, (bx - ax) / S.scale, (by - ay) / S.scale, tile(T, S, i, j), ax, ay, bx - ax, by - ay);
    }

    if (T.world === 'coast') shore(c, T, S, P, near, t, race, Z);
    if (S.weeds.length) weeds(c, T, S, P, near, t, W, false);
    if (S.mine) cart(c, S.mine, P, near, t, W, Z);
    // boost pads
    T.def.pads.forEach(function (q) { var o = at(T, q[0], q[1]); if (!near(o.x, o.y, 120)) return; var p = P(o.x, o.y, 0); c.save(); c.translate(p[0], p[1]); c.rotate(o.a); c.scale(Z, Z); c.fillStyle = 'rgba(12,40,70,.55)'; c.beginPath(); c.roundRect(-46, -40, 92, 80, 10); c.fill(); c.strokeStyle = 'rgba(108,244,255,.55)'; c.lineWidth = 2; c.stroke(); for (i = 0; i < 3; i++) { c.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 9 - i * 1.1 + 2)); c.fillStyle = '#6cf4ff'; var e = -26 + i * 25; c.beginPath(); c.moveTo(e + 18, 0); c.lineTo(e - 4, -28); c.lineTo(e - 17, -28); c.lineTo(e + 4, 0); c.lineTo(e - 17, 28); c.lineTo(e - 4, 28); c.fill(); } c.restore(); });

    // tyre marks: new ones are baked, then the layer is drawn
    if (fx !== S.fx) { wipeMarks(S); S.fx = fx; }
    if (fx.marks && fx.marks.length) bakeMarks(S, fx.marks);
    S.marks.forEach(function (q) { var B = q.box, mx = S.x + q.a * MTILE - 8 / MARK, my = S.y + q.b * MTILE - 8 / MARK, u0 = Math.max(x0, B[0] - 6), v0 = Math.max(y0, B[1] - 6), u1 = Math.min(x1, B[2] + 6), v1 = Math.min(y1, B[3] + 6); if (u1 <= u0 || v1 <= v0) return;
      var ax = Math.max(0, Math.floor((u0 - mx) * MARK)), ay = Math.max(0, Math.floor((v0 - my) * MARK)), bx = Math.min(q.width, Math.ceil((u1 - mx) * MARK)), by = Math.min(q.height, Math.ceil((v1 - my) * MARK)); if (bx > ax && by > ay) flat(mx + ax / MARK, my + ay / MARK, (bx - ax) / MARK, (by - ay) / MARK, q, ax, ay, bx - ax, by - ay); });

    if (T.light === 'rain' && detail > 0) reflections(c, S, cars, P, near, t, Z);
    // shadows of what moves
    c.fillStyle = W.shade; cars.forEach(function (k) { if (k.ghost || !near(k.x, k.y, 90)) return; var s = A.SHAPE[k.shape], p = P(k.x + W.sun[0] * (12 + k.z), k.y + W.sun[1] * (12 + k.z), 0); c.globalAlpha = W.shadow + 0.05; P.turn(c, k.a, Z, p[0], p[1]); c.beginPath(); c.roundRect(-s.l / 2, -s.w / 2, s.l, s.w, 10); c.fill(); }); P.back(c); c.globalAlpha = 1;
    if (S.rail) railway(c, S.rail, P, view, cam, Z, t, W, 0);
    if (T.world === 'desert') hawk(c, T, P, t, Z, W);

    if (fx.puffs) { fx.puffs.forEach(function (q, n) { if (detail < 2 && n % 2 || !near(q.x, q.y, q.r)) return; var p = P(q.x, q.y, 6); shine(c, q.c, p[0], p[1], q.r * p[2] * 1.1, q.a); }); c.globalAlpha = 1; }
    wall(c, S, P, x0 - 60, y0 - 60, x1 + 60, y1 + 60, rd, Z);

    // cars
    cars.slice().sort(function (a, b) { return a.z - b.z; }).forEach(function (k) { if (!near(k.x, k.y, 120)) return;
      if ((k.tier || k.boosting) && !k.ghost) { var hx = Math.cos(k.a), hy = Math.sin(k.a), col = k.boosting ? '90,205,255' : ['', '70,190,255', '255,160,50', '190,90,255'][k.tier]; c.globalCompositeOperation = 'lighter'; if (k.boosting) { var fl = P(k.x - hx * 40, k.y - hy * 40, k.z + 5), long = 1 + 0.16 * Math.sin(t * 47) + 0.1 * Math.sin(t * 83 + k.x); c.globalAlpha = 0.95; P.turn(c, k.a, fl[2], fl[0], fl[1]); [-9, 9].forEach(function (s) { c.drawImage(flame().cv, -84 * long, s - 13, 88 * long, 26); }); P.back(c); }
        [-12, 12].forEach(function (s) { var L = (k.boosting ? 46 : 40), p = P(k.x - hx * L - hy * s, k.y - hy * L + hx * s, k.z + 5); shine(c, col, p[0], p[1], (k.boosting ? 32 + 8 * Math.sin(t * 60) : 22) * p[2], 1); if (k.boosting) shine(c, '255,255,255', p[0] + hx * 8, p[1] + hy * 8, 12 * p[2], 0.9); }); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; }
      A.drawCar(c, k, P, k.ghost ? (k.fade == null ? 0.42 : k.fade) : 1, W.night > 0.3); });

    // sparks and rings, right on top of the cars they come from
    if (fx.rings) fx.rings.forEach(function (q) { if (!near(q.x, q.y, q.r)) return; var p = P(q.x, q.y, 4), u = q.t / q.life; c.strokeStyle = 'rgba(' + q.c + ',' + (0.85 * (1 - u)).toFixed(3) + ')'; c.lineWidth = q.w * (1 - u * 0.7) * Z; c.beginPath(); c.arc(p[0], p[1], q.r * p[2], 0, TAU); c.stroke(); });
    if (fx.sparks && fx.sparks.length) { var by = {}; fx.sparks.forEach(function (q) { if (!near(q.x, q.y, 20)) return; var p = P(q.x, q.y, q.z), l = 0.042 * p[2], to = by[q.c] || (by[q.c] = new Path2D()); to.moveTo(p[0], p[1]); to.lineTo(p[0] - q.vx * l - 1, p[1] - q.vy * l + q.vz * l * 0.4 + 1); }); c.lineCap = 'round'; for (k in by) { c.strokeStyle = 'rgba(' + k + ',.6)'; c.lineWidth = 7.5 * Z; c.stroke(by[k]); c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 2.6 * Z; c.stroke(by[k]); } c.lineCap = 'butt'; }

    // crowds, then tall things, farthest from the middle first
    S.stands.forEach(function (s) { if (near(s.x, s.y, s.r)) crowd(c, s, P, t, cars); });
    var vis = []; S.props.forEach(function (p) { if (near(p.x, p.y, p.r * 1.3 + p.z * 0.9)) { p.far = (p.x - cam.x) * (p.x - cam.x) + (p.y - cam.y) * (p.y - cam.y); vis.push(p); } });
    vis.sort(function (a, b) { return b.far - a.far; }); for (i = 0; i < vis.length; i++) vis[i].draw(c, P, t);
    if (S.weeds.length) weeds(c, T, S, P, near, t, W, true);
    if (S.rail) railway(c, S.rail, P, view, cam, Z, t, W, 1);
    if (S.lift) skiLift(c, S.lift, P, near, t);
    if (S.gulls.length) gulls(c, S, P, near, t, W);
    gantry(c, T, P, near, Z, fx);

    // light: dark worlds are multiplied by a small light map, bright ones by a gradient
    if (W.night) {
      var q = 4, lw = Math.ceil(view.w / q), lh = Math.ceil(view.h / q), lm = S.lm || (S.lm = A.canvas(lw, lh)); if (lm.width !== lw || lm.height !== lh) { lm.width = lw; lm.height = lh; S.haze = null; } var l = lm.getContext('2d', { alpha: false });
      l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.imageSmoothingEnabled = true; l.drawImage(S.lit, (x0 - S.x) / 8, (y0 - S.y) / 8, view.w / Z / 8, view.h / Z / 8, 0, 0, lw, lh); l.globalCompositeOperation = 'lighter';
      var pool = function (x, y, r, col, a) { var o = P(x, y, 0); shine(l, col, (o[0] - view.x) / q, (o[1] - view.y) / q, r * Z / q, a); };
      l.fillStyle = S.haze || (S.haze = haze(l, lw, lh, W.glow)); l.fillRect(0, 0, lw, lh);
      var beamK = T.world === 'snow' ? 0.42 : 1;
      if (T.light === 'aurora') aurora(l, lw, lh, cam, t, Z / q);
      cars.forEach(function (k) { if (k.ghost || !near(k.x, k.y, 300)) return; var hx = Math.cos(k.a), hy = Math.sin(k.a); for (i = 1; i < 5; i++) pool(k.x + hx * i * 62, k.y + hy * i * 62, 40 + i * 26, '255,240,200', (0.42 - i * 0.05) * beamK); pool(k.x, k.y, 105, '210,220,255', 0.62 * beamK); if (k.brake) pool(k.x - hx * 60, k.y - hy * 60, 60, '255,60,40', 0.6); });
      c.globalCompositeOperation = 'multiply'; c.drawImage(lm, view.x, view.y, view.w, view.h);
      c.globalCompositeOperation = 'lighter';
      if (detail > 0) { for (i = 0; i < vis.length; i++) { var v = vis[i]; if (v.glow) { var o = P(v.x, v.y, v.z); shine(c, v.glow, o[0], o[1], 50 * o[2], 0.8); } } cars.forEach(function (k) { if (!k.ghost && near(k.x, k.y, 160)) A.drawBeams(c, k, P, beamK); }); }
      S.props.forEach(function (p) { if (p.beam && near(p.x, p.y, 900)) beam(c, P, p, t, Z); });
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    } else { var m = c.createLinearGradient(view.x, view.y, view.x + view.w, view.y + view.h); m.addColorStop(0, W.sky[0]); m.addColorStop(0.5, W.sky[1]); m.addColorStop(1, W.sky[2]); c.globalCompositeOperation = 'multiply'; c.fillStyle = m; c.fillRect(view.x, view.y, view.w, view.h); c.globalCompositeOperation = 'source-over'; }
    if (detail > 0) { smoke(c, S, vis, P, near, t); if (T.light === 'noon') shimmer(c, view, cam, t); }
    if (detail > 0 && !W.night) { c.globalCompositeOperation = 'lighter'; var hz = c.createRadialGradient(view.x + 60, view.y - 60, 0, view.x + 60, view.y - 60, view.w * 0.62); hz.addColorStop(0, W.glow); hz.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = hz; c.fillRect(view.x, view.y, view.w, view.h); c.globalCompositeOperation = 'source-over'; }
    if (W.fall) weather(c, view, cam, t, W.fall, detail === 2 ? 1 : 0.5);
    c.restore();
  }

  function haze(c, w, h, col) { var g = c.createRadialGradient(15, -15, 0, 15, -15, w * 0.62); g.addColorStop(0, col.replace(/[\d.]+\)$/, function (a) { return parseFloat(a) * 2 + ')'; })); g.addColorStop(1, 'rgba(0,0,0,0)'); return g; }
  function wall(c, S, P, x0, y0, x1, y1, rd, Z) { // four shapes in all, however long the wall is
    var side = new Path2D(), top = [new Path2D(), new Path2D()], s = P.s(18); c.lineCap = 'butt';
    for (var i = 0; i < S.wall.length; i++) { var w = S.wall[i]; if (w[0] < x0 || w[0] > x1 || w[1] < y0 || w[1] > y1) continue;
      var ax = w[0] - P.x, ay = w[1] - P.y, bx = w[2] - P.x, by = w[3] - P.y, AX = P.cx + ax * s, AY = P.cy + ay * s, BX = P.cx + bx * s, BY = P.cy + by * s;
      side.moveTo(P.cx + ax * Z, P.cy + ay * Z); side.lineTo(P.cx + bx * Z, P.cy + by * Z); side.lineTo(BX, BY); side.lineTo(AX, AY); side.closePath(); var p = top[w[4] ? 0 : 1]; p.moveTo(AX, AY); p.lineTo(BX, BY); }
    c.fillStyle = rd.wall[1]; c.fill(side); c.lineWidth = 8 * Z; c.strokeStyle = rd.wall[0]; c.stroke(top[0]); c.strokeStyle = rd.wall[2]; c.stroke(top[1]);
  }

  // Foam that breathes along the water line, boats, and the wave that floods the road
  function shore(c, T, S, P, near, t, race, Z) {
    var a = 5 + 6 * Math.sin(t * 0.9), foam = new Path2D(), far = new Path2D(), any = false;
    T.shore.forEach(function (s) { if (!near(s[0], s[1], 60)) return; any = true; var w0 = Math.sin((s[0] + s[1]) * 0.02 + t * 0.7) * 5, w1 = Math.sin((s[4] + s[5]) * 0.02 + t * 0.7) * 5, p = P(s[0] + s[2] * (a + w0), s[1] + s[3] * (a + w0), 0), q = P(s[4] + s[6] * (a + w1), s[5] + s[7] * (a + w1), 0); foam.moveTo(p[0], p[1]); foam.lineTo(q[0], q[1]); p = P(s[0] + s[2] * (30 - a + w1), s[1] + s[3] * (30 - a + w0), 0); q = P(s[4] + s[6] * (30 - a + w1), s[5] + s[7] * (30 - a + w1), 0); far.moveTo(p[0], p[1]); far.lineTo(q[0], q[1]); });
    if (any) { c.lineCap = 'round'; c.strokeStyle = 'rgba(255,252,242,.85)'; c.lineWidth = 6 * Z; c.stroke(foam); c.strokeStyle = 'rgba(225,250,240,.38)'; c.lineWidth = 3 * Z; c.stroke(far); c.lineCap = 'butt'; }
    S.boats.forEach(function (b) { var u = t * 0.11 + b.f, x = b.tied ? b.x : b.x + Math.cos(u) * 70, y = b.tied ? b.y : b.y + Math.sin(u) * 46, d = b.tied ? b.a + Math.sin(t * 0.8) * 0.05 : Math.atan2(Math.cos(u) * 46, -Math.sin(u) * 70); if (!near(x, y, 90)) return; boat(c, P, x, y, d, b.c, t + b.f, S.look, !b.tied); });
    T.def.zones.forEach(function (z) { if (z[0] !== 'tide') return; var ph = race % root.PHYSICS.TIDE, reach = race <= 0 ? 0 : ph < 3.5 ? Math.min(1, ph / 0.8) : Math.max(0, 1 - (ph - 3.5) / 1.2), i, o, p, N = 36, at = root.TRACKS.at;
      var warn = ph > root.PHYSICS.TIDE - 1.2 ? (ph - root.PHYSICS.TIDE + 1.2) / 1.2 : 0; if (reach <= 0 && warn <= 0) return; if (reach <= 0) reach = 0.06 + 0.24 * warn; // the wave gathers before it breaks
      function edge(k, off) { var pts = []; for (i = 0; i <= N; i++) { var f = i / N, soft = Math.min(1, Math.sin(f * Math.PI) * 4); o = at(T, z[1] + (z[2] - z[1]) * f, -1.7 + (1.7 + z[4]) * reach * k * (0.35 + 0.65 * soft) + 0.05 * Math.sin(i * 1.1 + t * 3 + off)); p = P(o.x, o.y, 0); pts.push(p); } return pts; }
      var e = edge(1, 0), back = []; for (i = N; i >= 0; i--) { o = at(T, z[1] + (z[2] - z[1]) * i / N, -1.75); back.push(P(o.x, o.y, 0)); }
      fill(c, e.concat(back), 'rgba(60,176,190,.66)'); fill(c, edge(0.72, 2).concat(back), 'rgba(40,140,170,.35)'); c.lineJoin = 'round'; line(c, e, 7 * Z, 'rgba(255,252,240,.92)'); line(c, edge(0.86, 1), 3 * Z, 'rgba(255,252,240,.5)'); line(c, edge(0.6, 3), 3 * Z, 'rgba(255,252,240,.35)'); });
  }
  function boat(c, P, x, y, d, col, t, W, moving) {
    var C = Math.cos(d), D = Math.sin(d), tip = Math.sin(t * 1.4) * 2, at = function (u, v, z) { return P(x + C * u - D * v, y + D * u + C * v, z); };
    if (moving) [-1, 1].forEach(function (s) { fill(c, [at(20, s * 8, 0), at(-34, s * 14, 0), at(-104, s * 34, 0), at(-40, s * 9, 0)], 'rgba(255,255,255,.22)'); });
    var hull = [[44, 0], [30, -11], [8, -17], [-34, -14], [-38, 0], [-34, 14], [8, 17], [30, 11]], put = function (k, z, dx) { return hull.map(function (p) { return at(p[0] * k + (dx || 0), p[1] * k, z); }); };
    c.globalAlpha = 0.28; fill(c, hull.map(function (p) { return P(x + C * p[0] - D * p[1] + W.sun[0] * 14, y + D * p[0] + C * p[1] + W.sun[1] * 14, 0); }), W.shade); c.globalAlpha = 1;
    fill(c, put(1, 3), A.mix(col, '#1a1038', 0.35)); fill(c, put(1, 9), '#fff4e0'); fill(c, put(0.84, 9), '#c9935e'); fill(c, put(0.5, 9, -14), '#8d5d40');
    // the sail bellies out to one side, so it can be read from straight above
    var m = at(0, -26 + tip, 92), f = at(8, 0, 12), s = at(-36, 22 + tip * 3, 18), b = at(-10, 22 + tip * 3, 40), j = at(40, 2, 11); c.fillStyle = '#fffaf0'; c.beginPath(); c.moveTo(f[0], f[1]); c.quadraticCurveTo(b[0], b[1], s[0], s[1]); c.quadraticCurveTo((s[0] + m[0]) / 2, (s[1] + m[1]) / 2, m[0], m[1]); c.closePath(); c.fill();
    var u = function (p, q, k) { return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; }; fill(c, [u(f, m, 0.3), u(f, m, 0.62), u(s, m, 0.62), u(s, m, 0.3)], col); fill(c, [j, m, u(f, m, 0.12)], A.mix(col, '#ffffff', 0.35)); c.lineCap = 'round'; line(c, [f, m], 3, '#5a3c30'); line(c, [f, s], 3, '#5a3c30'); c.lineCap = 'butt';
  }
  function gulls(c, S, P, near, t, W) { S.gulls.forEach(function (g) { var u = t * g.v + g.f, x = g.x + Math.cos(u) * g.r, y = g.y + Math.sin(u) * g.r * 0.7; if (!near(x, y, 90)) return; var d = Math.atan2(Math.cos(u) * 0.7, -Math.sin(u)), flap = Math.sin(t * 7 + g.f) * (Math.sin(t * 0.6 + g.f) > 0 ? 1 : 0.15);
      function bird(o, k, col, tips) { P.turn(c, d, k, o[0], o[1]); [-1, 1].forEach(function (s) { c.fillStyle = col; c.beginPath(); c.moveTo(6, 0); c.quadraticCurveTo(5, s * 9, -2 - flap * 2, s * (19 - Math.abs(flap) * 4)); c.quadraticCurveTo(-2, s * 8, -6, 0); c.fill(); if (tips) { c.fillStyle = '#4a4560'; c.beginPath(); c.arc(-2 - flap * 2, s * (18 - Math.abs(flap) * 4), 1.8, 0, TAU); c.fill(); } }); if (tips) { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0, 0, 8, 2.6, 0, 0, TAU); c.fill(); c.fillStyle = '#ffb04a'; c.fillRect(8, -1, 3, 2); } }
      c.globalAlpha = 0.25; bird(P(x + W.sun[0] * 70, y + W.sun[1] * 70, 0), P.s(0), W.shade); c.globalAlpha = 1; bird(P(x, y, g.z), P.s(g.z) * 0.9, '#ffffff', true); P.back(c); }); }

  // The elevated railway runs outside the track. part 0: its shadow, part 1: the deck and now and then a train
  function railway(c, r, P, view, cam, Z, t, W, part) {
    if (Math.abs(r.y - cam.y) * Z > view.h / 2 + 150) return;
    var x0 = Math.max(r.x0, cam.x - view.w / 2 / Z - 60), x1 = Math.min(r.x1, cam.x + view.w / 2 / Z + 60), len = r.x1 - r.x0, gap = 5200, head = r.x0 + (t * 560) % (len + gap), i, x;
    if (!part) { var s = P(x0, r.y + W.sun[1] * r.z, 0); c.globalAlpha = W.shadow; c.fillStyle = W.shade; c.fillRect(s[0], s[1] - 24 * Z, (x1 - x0) * Z, 48 * Z); c.globalAlpha = 1; return; }
    c.fillStyle = '#2a2c52'; for (x = Math.ceil(x0 / 210) * 210; x < x1; x += 210) [-16, 16].forEach(function (d) { var a = P(x, r.y + d, 0), b = P(x, r.y + d, r.z - 8); line(c, [a, b], 11 * Z, '#34376a'); line(c, [a, b], 4 * Z, '#565a9a'); });
    var y0 = r.y - 25, y1 = r.y + 25, a = P(x0, y0, r.z), b = P(x1, y1, r.z), under = r.y > cam.y ? P(x0, y0, r.z - 12) : P(x0, y1, r.z - 12), edge = r.y > cam.y ? a[1] : b[1]; c.fillStyle = '#20224a'; c.fillRect(a[0], Math.min(edge, under[1]), b[0] - a[0], Math.abs(edge - under[1])); c.fillStyle = '#4a4e8c'; c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    c.fillStyle = '#363a70'; for (x = Math.ceil(x0 / 22) * 22; x < x1; x += 22) { var q = P(x, r.y - 20, r.z); c.fillRect(q[0], q[1], 8 * q[2], 40 * q[2]); } [-13, -4, 4, 13].forEach(function (d, i) { var u = P(x0, r.y + d, r.z); c.fillStyle = '#b8c0f0'; c.fillRect(u[0], u[1] - 1.2, b[0] - a[0], 2.4); }); c.fillStyle = '#ff3d9a'; c.fillRect(a[0], a[1] - 1.5, b[0] - a[0], 3); c.fillRect(a[0], b[1] - 1.5, b[0] - a[0], 3);
    for (i = 0; i < 5; i++) { x = head - i * 148; if (x < x0 - 160 || x > x1 + 20 || x > r.x1) continue; var Z0 = r.z + 3, Z1 = r.z + 34, B = [P(x, r.y - 15, Z0), P(x + 138, r.y - 15, Z0), P(x + 138, r.y + 15, Z0), P(x, r.y + 15, Z0)], U = [P(x, r.y - 15, Z1), P(x + 138, r.y - 15, Z1), P(x + 138, r.y + 15, Z1), P(x, r.y + 15, Z1)];
      for (var k = 0; k < 4; k++) { var n = (k + 1) % 4; if (!faces(B[k], B[n], U[k])) continue; fill(c, [B[k], B[n], U[n], U[k]], '#c9d2ff'); if (k % 2 === 0) for (var w = 0; w < 6; w++) { var L = function (u, v) { return [B[k][0] + (B[n][0] - B[k][0]) * u + (U[k][0] - B[k][0]) * v, B[k][1] + (U[k][1] - B[k][1]) * v]; }; fill(c, [L((w + 0.2) / 6, 0.35), L((w + 0.8) / 6, 0.35), L((w + 0.8) / 6, 0.8), L((w + 0.2) / 6, 0.8)], '#ffe08a'); } }
      fill(c, U, '#e9ecff'); fill(c, [0, 1, 2, 3].map(function (m) { var o = [[x + 6, -10], [x + 132, -10], [x + 132, 10], [x + 6, 10]][m]; return P(o[0], r.y + o[1], Z1); }), '#b9c2f5'); line(c, [P(x + 8, r.y, Z1), P(x + 130, r.y, Z1)], 4, '#29d8ff'); }
  }
  // Where the front of the train is now, or null. Same sum as in railway().
  function train(T, t) { var r = T.scene && T.scene.rail; return r ? { x: r.x0 + (t * 560) % (r.x1 - r.x0 + 5200), y: r.y } : null; }
  function skiLift(c, l, P, near, t) { var C = Math.cos(l.a), D = Math.sin(l.a), n = Math.round(l.len / 380); [-22, 22].forEach(function (s) { var p = []; for (var i = 0; i <= n * 4; i++) { var u = i / (n * 4) * l.len, sag = Math.abs(Math.sin(i / 4 * Math.PI)) * 10; p.push(P(l.x + C * u - D * s, l.y + D * u + C * s, 104 - sag)); } line(c, p, 2, '#3c4766'); });
    for (var i = 0, N = Math.floor(l.len / 130) * 2; i < N; i++) { var s = i % 2 ? 22 : -22, u = ((i >> 1) * 130 + (i % 2 ? t * 42 : -t * 42)) % l.len; if (u < 0) u += l.len; var x = l.x + C * u - D * s, y = l.y + D * u + C * s; if (!near(x, y, 60)) continue; var a = P(x, y, 98), b = P(x, y, 78), k = b[2]; line(c, [a, b], 2.5, '#3c4766'); P.turn(c, l.a + Math.sin(t * 1.5 + i) * 0.08, k, b[0], b[1]); c.fillStyle = '#e0583a'; c.beginPath(); c.roundRect(-7, -14, 14, 28, 4); c.fill(); c.fillStyle = '#ffd35a'; c.fillRect(-7, -11, 5, 22); if (i % 3 === 0) { c.fillStyle = '#2f62d9'; c.beginPath(); c.arc(0, -5, 5, 0, TAU); c.fill(); c.fillStyle = '#2f9d6a'; c.beginPath(); c.arc(0, 6, 5, 0, TAU); c.fill(); } P.back(c); } }
  function cart(c, m, P, near, t, W, Z) { var u = (0.5 - 0.5 * Math.cos(t * 0.22)) * (m.len - 120) + 60, C = Math.cos(m.a), D = Math.sin(m.a); for (var i = 0; i < 3; i++) { var x = m.x + C * (u - i * 46 + 46), y = m.y + D * (u - i * 46 + 46); if (!near(x, y, 60)) continue; c.globalAlpha = W.shadow; fill(c, rect(x + W.sun[0] * 14, y + W.sun[1] * 14, 40, 28, m.a).map(function (p) { return P(p[0], p[1], 0); }), W.shade); c.globalAlpha = 1;
      var q = rect(x, y, 34, 22, m.a), h = rect(x, y, 40, 28, m.a), B = q.map(function (p) { return P(p[0], p[1], 5); }), U = h.map(function (p) { return P(p[0], p[1], 22); }); for (var k = 0; k < 4; k++) { var n = (k + 1) % 4; fill(c, [B[k], B[n], U[n], U[k]], k % 2 ? '#4c4658' : '#5f586c'); } fill(c, U, '#837b90'); fill(c, rect(x, y, 33, 21, m.a).map(function (p) { return P(p[0], p[1], 21); }), '#2a1a24'); var o = P(x, y, 24), g = i === 1 ? '#6cf4d0' : '#ffc94a'; star(c, o[0], o[1], 12 * o[2], 7, 0.72, i, A.mix(g, '#7a3a20', 0.45)); star(c, o[0] - 2, o[1] - 2, 8 * o[2], 6, 0.7, i + 1, g); } }
  function weeds(c, T, S, P, near, t, W, solid) { // part 1: shadows, part 2: the rolling balls
    var b = T.box, w = b[2] - b[0] + 800, h = b[3] - b[1] + 500, p = pic('weed', 36, 36, function (c) { var R = A.rng(9); for (var i = 0; i < 16; i++) { c.strokeStyle = ['#8a5a34', '#b98048', '#6d4428'][i % 3]; c.lineWidth = 1.7; c.beginPath(); c.ellipse(0, 0, 14, 4 + R() * 9, R() * 3.2, 0, TAU); c.stroke(); } });
    S.weeds.forEach(function (q) { var x = b[0] - 400 + (q.x * w + t * q.v) % w, y = b[1] - 250 + (q.y * h + Math.sin(t * 0.3 + q.f) * 90 + t * q.v * 0.25) % h, hop = Math.abs(Math.sin(t * 2.6 + q.f)) * 18; if (!near(x, y, 40)) return; if (!solid) { var s = P(x + W.sun[0] * (10 + hop), y + W.sun[1] * (10 + hop), 0); c.globalAlpha = 0.3; c.fillStyle = W.shade; c.beginPath(); c.arc(s[0], s[1], 13 * s[2], 0, TAU); c.fill(); c.globalAlpha = 1; } else { var o = P(x, y, 10 + hop); P.turn(c, t * 5 + q.f, o[2], o[0], o[1]); c.drawImage(p.cv, -18, -18, 36, 36); P.back(c); } }); }
  function hawk(c, T, P, t, Z, W) { var b = T.box, u = t * 0.16, x = (b[0] + b[2]) / 2 + Math.cos(u) * (b[2] - b[0]) * 0.36 + Math.cos(u * 5) * 160, y = (b[1] + b[3]) / 2 + Math.sin(u) * (b[3] - b[1]) * 0.36 + Math.sin(u * 5) * 160, X = -Math.sin(u) * (b[2] - b[0]) * 0.36 - Math.sin(u * 5) * 800, Y = Math.cos(u) * (b[3] - b[1]) * 0.36 + Math.cos(u * 5) * 800, o = P(x, y, 0); c.globalAlpha = 0.26; P.turn(c, Math.atan2(Y, X), Z * 1.5, o[0], o[1]); c.fillStyle = W.shade; c.beginPath(); c.moveTo(20, 0); c.quadraticCurveTo(12, -8, 8, -14); c.quadraticCurveTo(4, -36, -10, -50); c.quadraticCurveTo(-10, -24, -10, -7); c.lineTo(-26, -9); c.lineTo(-22, 0); c.lineTo(-26, 9); c.lineTo(-10, 7); c.quadraticCurveTo(-10, 24, -10, 50); c.quadraticCurveTo(4, 36, 8, 14); c.quadraticCurveTo(12, 8, 20, 0); c.fill(); P.back(c); c.globalAlpha = 1; }

  // Small people. They bob, and jump and wave when a car comes by.
  var SHIRT = ['#ef5b4c', '#2f9db3', '#f2b33d', '#8a6bff', '#5fbf6a', '#fff4e0'];
  function crowd(c, s, P, t, cars) {
    var near = 1e9; cars.forEach(function (k) { if (!k.ghost) near = Math.min(near, Math.hypot(k.x - s.x, k.y - s.y)); }); var joy = Math.max(0, Math.min(1, (520 - near) / 260));
    s.p.forEach(function (q) { var hop = Math.abs(Math.sin(t * (2 + joy * 7) + q.f)) * (1.5 + joy * 9), a = P(q.x, q.y, q.z), o = P(q.x, q.y, q.z + 12 + hop), man = pic('man' + q.c, 20, 20, function (c) { c.fillStyle = A.mix(SHIRT[q.c], '#1a1038', 0.25); c.beginPath(); c.ellipse(0, 1, 7.5, 6, 0, 0, TAU); c.fill(); c.fillStyle = SHIRT[q.c]; c.beginPath(); c.ellipse(-0.6, 0, 6.8, 5.2, 0, 0, TAU); c.fill(); }), head = pic('head' + q.c % 3, 12, 12, function (c) { c.fillStyle = ['#5a3a2c', '#2a2030', '#a8683a'][q.c % 3]; c.beginPath(); c.arc(0, 0, 4.4, 0, TAU); c.fill(); c.fillStyle = ['#e8b48c', '#8d5a3c', '#f3cfa8'][q.c % 3]; c.beginPath(); c.arc(0.6, 0.9, 3.1, 0, TAU); c.fill(); });
      stamp(c, man, (a[0] + o[0]) / 2, (a[1] + o[1]) / 2, a[2]); stamp(c, head, o[0], o[1], o[2]);
      if (q.flag) { var h = P(q.x, q.y, q.z + 40 + hop), v = Math.sin(t * (4 + joy * 9) + q.f), k = h[2]; line(c, [o, h], 2, '#f4efe6'); c.fillStyle = ['', '#ffd35a', '#ff5f6d', '#5fe0d4'][q.flag]; c.beginPath(); c.moveTo(h[0], h[1]); c.quadraticCurveTo(h[0] + 12 * k, h[1] - 7 * v * k, h[0] + 25 * k, h[1] + 4 * v * k); c.lineTo(h[0] + 23 * k, h[1] + (14 + 5 * v) * k); c.quadraticCurveTo(h[0] + 11 * k, h[1] + (12 - 6 * v) * k, h[0], h[1] + 14 * k); c.fill(); } });
  }

  // The start gantry. Its five lamps fill up during the countdown and turn green at GO.
  function gantry(c, T, P, near, Z, fx) {
    var at = root.TRACKS.at, g0 = at(T, 0.0016, 0); if (!near(g0.x, g0.y, 260)) return;
    var e = (T.wall + 6) / T.half, ga = at(T, 0.0016, -e), gb = at(T, 0.0016, e), A0 = P(ga.x, ga.y, 0), B0 = P(gb.x, gb.y, 0), A2 = P(ga.x, ga.y, 110), B2 = P(gb.x, gb.y, 110);
    c.lineCap = 'round'; line(c, [A0, A2], 13 * Z, '#2c2e4a'); line(c, [B0, B2], 13 * Z, '#2c2e4a'); line(c, [A0, A2], 5 * Z, '#6a6e9c'); line(c, [B0, B2], 5 * Z, '#6a6e9c'); c.lineCap = 'butt'; line(c, [A2, B2], 32 * Z, '#1b1b26'); c.setLineDash([20 * Z, 20 * Z]); line(c, [A2, B2], 22 * Z, '#fbf7ee'); c.setLineDash([]);
    var count = fx.count || 0, go = fx.go != null && fx.go < 1.2, dx = (B2[0] - A2[0]), dy = (B2[1] - A2[1]), l = Math.hypot(dx, dy); dx /= l; dy /= l; var mx = (A2[0] + B2[0]) / 2, my = (A2[1] + B2[1]) / 2;
    if (!(count > 0) && !go) return;
    line(c, [[mx - dx * 88 * Z, my - dy * 88 * Z], [mx + dx * 88 * Z, my + dy * 88 * Z]], 38 * Z, '#14121d');
    for (var i = 0; i < 5; i++) { var x = mx + dx * (i - 2) * 33 * Z, y = my + dy * (i - 2) * 33 * Z, lit = go || count < 3 - i * 0.55; c.fillStyle = go ? '#5dffa0' : lit ? '#ff4a3a' : '#3a3444'; c.beginPath(); c.arc(x, y, 12 * Z, 0, TAU); c.fill(); if (lit) { c.globalCompositeOperation = 'lighter'; shine(c, go ? '80,255,150' : '255,70,50', x, y, 30 * Z, 0.7); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; } }
  }

  // Long streaks of light on the wet street: lamps, headlights and tail lights
  function reflections(c, S, cars, P, near, t, Z) {
    c.globalCompositeOperation = 'lighter'; function streak(col, x, y, w, h, a) { c.globalAlpha = a; var p = glow(col); c.drawImage(p.cv, x - w, y - h, w * 2, h * 2); }
    S.props.forEach(function (p) { if (!p.glow || !near(p.x, p.y, 160)) return; var o = P(p.x, p.y, 0), w = Math.sin(t * 3 + p.x) * 3; streak(p.glow, o[0] + w, o[1] + 60 * Z, 20 * Z, 74 * Z, 0.42); streak(p.glow, o[0] - w, o[1] + 46 * Z, 8 * Z, 60 * Z, 0.5); });
    cars.forEach(function (k) { if (k.ghost || k.z > 4 || !near(k.x, k.y, 120)) return; var C = Math.cos(k.a), D = Math.sin(k.a); [-11, 11].forEach(function (s) { var b = P(k.x - C * 44 - D * s, k.y - D * 44 + C * s, 0), f = P(k.x + C * 52 - D * s, k.y + D * 52 + C * s, 0); streak('255,50,40', b[0], b[1] + 16 * Z, 9 * Z, 34 * Z, k.brake ? 0.95 : 0.5); streak('255,236,190', f[0], f[1] + 16 * Z, 9 * Z, 34 * Z, 0.38); }); });
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  }
  function aurora(l, w, h, cam, t, k) { var bands = [['60,255,170', 0], ['70,170,255', 1.9], ['190,90,255', 3.7]]; bands.forEach(function (b, n) { for (var i = 0; i <= 9; i++) { var u = i / 9, x = u * w * 1.2 - w * 0.1, y = h * (0.5 + 0.42 * Math.sin(u * 3.4 + t * 0.12 + b[1] + cam.x * 0.0009) + 0.2 * Math.sin(u * 7 - t * 0.2 + n) - ((cam.y * 0.0006 + n * 0.33) % 1 - 0.5) * 0.5); shine(l, b[0], x, y, 190 * k * (0.8 + 0.3 * Math.sin(t * 0.7 + i + n)), 0.15); } }); l.globalAlpha = 1; }
  function beam(c, P, p, t, Z) { var o = P(p.x, p.y, p.z); for (var s = 0; s < 2; s++) { var a = t * 0.6 + s * Math.PI, len = 860 * Z, g = c.createRadialGradient(o[0], o[1], 10, o[0], o[1], len); g.addColorStop(0, 'rgba(255,240,180,.30)'); g.addColorStop(0.5, 'rgba(255,236,170,.15)'); g.addColorStop(1, 'rgba(255,240,180,0)'); c.fillStyle = g; [0.17, 0.09].forEach(function (w) { c.beginPath(); c.moveTo(o[0], o[1]); c.arc(o[0], o[1], len, a - w, a + w); c.fill(); }); } }
  function smoke(c, S, vis, P, near, t) {
    vis.forEach(function (p) { if (!p.smoke) return; for (var i = 0; i < 5; i++) { var u = (t * 0.22 + i / 5 + p.x * 0.01) % 1 * 0.92 + 0.08, o = P(p.smoke[0] + u * 44 + Math.sin(t + i) * 4, p.smoke[1] - u * 26, p.smoke[2] + u * 90); shine(c, '238,242,255', o[0], o[1], (10 + u * 30) * o[2], 0.5 * (1 - u) * Math.min(1, u * 6)); } });
    S.steam.forEach(function (g) { if (!near(g.x, g.y, 120)) return; for (var i = 0; i < 6; i++) { var u = (t * 0.3 + i / 6 + g.f) % 1, o = P(g.x + Math.sin(t * 0.8 + i * 2 + g.f) * 14 * u, g.y + u * 10, u * 120); shine(c, '176,190,255', o[0], o[1], (14 + u * 40) * o[2], 0.3 * (1 - u) * Math.min(1, u * 5)); } }); c.globalAlpha = 1;
  }
  function shimmer(c, view, cam, t) { c.lineWidth = 5; for (var n = 0; n < 9; n++) { var u = (n * 0.618 + t * 0.05) % 1, x = ((n * 311 - cam.x * 0.9) % (view.w + 400) + view.w + 400) % (view.w + 400) - 200, y = ((n * 197 - cam.y * 0.9 - t * 26) % (view.h + 80) + view.h + 80) % (view.h + 80) - 40; c.strokeStyle = 'rgba(255,246,214,' + (0.13 * Math.sin(u * Math.PI)).toFixed(3) + ')'; c.beginPath(); for (var i = 0; i <= 12; i++) c.lineTo(view.x + x + i * 22, view.y + y + Math.sin(i * 0.9 + t * 5 + n) * 4); c.stroke(); } }

  // Rain, snow or blown dust in front of everything. Places come from the clock, so nothing is stored.
  function weather(c, view, cam, t, kind, share) {
    var n = Math.round((kind === 'rain' ? 150 : kind === 'snow' ? 110 : 60) * share * view.w / 1280), md = function (a, b) { return ((a % b) + b) % b; }, lay = [];
    for (var s = 0; s < 5; s++) { var sp = 0.6 + s * 0.16, p = new Path2D(); for (var i = s; i < n; i += 5) { var u = (i * 0.61803) % 1, v = (i * 0.38197 + i * i * 0.0137) % 1, x, y;
        if (kind === 'rain') { x = view.x + md(u * view.w * 1.3 - cam.x * 1.1 * sp - t * 260 * sp, view.w * 1.2) - view.w * 0.1; y = view.y + md(v * view.h - cam.y * 1.1 * sp + t * 1500 * sp, view.h * 1.2) - view.h * 0.1; p.moveTo(x, y); p.lineTo(x - 5, y + 30 * sp); }
        else { x = view.x + md(u * view.w - cam.x * 1.15 * sp + (kind === 'snow' ? Math.sin(t + i) * 24 : t * 420 * sp), view.w * 1.1) - 20; y = view.y + md(v * view.h - cam.y * 1.15 * sp + t * (kind === 'snow' ? 90 : 60) * sp, view.h * 1.1) - 20; if (kind === 'snow') { var r = 1.4 + (i % 4) * 0.8; p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); } else { p.moveTo(x + 26 * sp, y); p.ellipse(x, y, 26 * sp, 1.6, 0.1, 0, TAU); } } }
      if (kind === 'rain') { c.strokeStyle = 'rgba(170,205,255,' + 0.26 * sp + ')'; c.lineWidth = 1.5; c.stroke(p); } else { c.fillStyle = kind === 'snow' ? 'rgba(255,255,255,' + 0.75 * sp + ')' : 'rgba(255,214,160,.30)'; c.fill(p); } }
  }

  root.SCENE = { LOOK: LOOK, ROAD: ROAD, prepare: prepare, warm: warm, draw: draw, train: train, clampCam: clampCam, clearance: clearance };
})(typeof window !== 'undefined' ? window : globalThis);
