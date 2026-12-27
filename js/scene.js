/*
 * scene.js — draws the world. Defines the global SCENE. PROTOTYPE: extend it and speed it up, but keep the method.
 * Everything flat (land, sea, road, markings, shadows) is painted once into a ground picture. Everything tall (trees, houses,
 * cliffs) is drawn every frame, leaning away from the middle of the screen, which gives depth without any 3D engine.
 * SCENE.prepare(T) then SCENE.draw(ctx, view, cam, T, cars, t, fx)
 */
(function (root) {
  'use strict';
  var TAU = Math.PI * 2, MARGIN = 620, HIGH = 980; // HIGH: camera height; lower means more lean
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

  // ------------------------------------------------------------------ ground
  function path(T, off, open) { // the centreline pushed sideways; samples that would fold over on tight corners are left out
    var p = new Path2D(), first = true;
    for (var i = 0; i < T.n; i += 2) { var x = T.x[i] - T.ty[i] * off, y = T.y[i] + T.tx[i] * off; if (off && Math.abs(root.TRACKS.locate(T, x, y, i).d) < Math.abs(off) - 2) continue; if (first) { p.moveTo(x, y); first = false; } else p.lineTo(x, y); }
    if (!open) p.closePath(); return p;
  }
  function clearance(T, x, y) { var m = 1e18; for (var i = 0; i < T.n; i += 3) { var dx = x - T.x[i], dy = y - T.y[i], d = dx * dx + dy * dy; if (d < m) m = d; } return Math.sqrt(m) - T.wall; }

  function paintGround(T, W, scale) {
    var b = T.box, w = b[2] - b[0] + MARGIN * 2, h = b[3] - b[1] + MARGIN * 2, cv = root.ART.canvas(w * scale, h * scale), c = cv.getContext('2d'), R = root.ART.rng(77 + T.n), rd = ROAD[T.world], i;
    c.scale(scale, scale); c.translate(MARGIN - b[0], MARGIN - b[1]); c.lineJoin = 'round';
    var X = function () { return b[0] - MARGIN + R() * w; }, Y = function () { return b[1] - MARGIN + R() * h; }, mid = path(T, 0), g;
    function stroke(width, col, dash) { c.lineWidth = width; c.strokeStyle = col; c.setLineDash(dash || []); c.stroke(mid); c.setLineDash([]); }
    function blobs(n, cols, r0, r1, a) { for (i = 0; i < n; i++) { c.globalAlpha = a; c.fillStyle = cols[i % cols.length]; c.beginPath(); c.ellipse(X(), Y(), r0 + R() * r1, (r0 + R() * r1) * 0.6, R() * 3, 0, TAU); c.fill(); } c.globalAlpha = 1; }
    function specks(n, cols, s) { for (i = 0; i < n; i++) { c.fillStyle = cols[i % cols.length]; c.fillRect(X(), Y(), 1 + R() * s, 1 + R() * s * 0.6); } }

    if (T.world === 'coast') {
      var dusk = T.light === 'dusk';
      g = c.createLinearGradient(b[0], b[1], b[2], b[3]); g.addColorStop(0, dusk ? '#1c3f7a' : '#0f5f7c'); g.addColorStop(0.55, dusk ? '#2b6a9a' : '#1c8e9c'); g.addColorStop(1, dusk ? '#4b8fb0' : '#4fc3b4');
      c.fillStyle = g; c.fillRect(b[0] - MARGIN, b[1] - MARGIN, w, h);
      for (i = 0; i < 900; i++) { var sx = X(), sy = Y(), sw = 8 + R() * 28; c.strokeStyle = 'rgba(255,230,195,' + (0.06 + R() * 0.2) + ')'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + sw / 2, sy - 4, sx + sw, sy); c.stroke(); }
      var isle = new Path2D(); for (i = 0; i < T.n; i += 6) { var r = T.wall + 190 + 60 * Math.sin(i * 0.031) + 34 * Math.sin(i * 0.083 + 2); isle.moveTo(T.x[i] + r, T.y[i]); isle.arc(T.x[i], T.y[i], r, 0, TAU); }
      [[70, 'rgba(120,220,205,.30)'], [42, 'rgba(190,240,225,.42)'], [18, 'rgba(255,250,235,.9)']].forEach(function (q) { c.lineWidth = q[0]; c.strokeStyle = q[1]; c.stroke(isle); });
      c.fillStyle = '#e6bd84'; c.fill(isle); c.fill(mid);
      c.save(); var both = new Path2D(isle); both.addPath(mid); c.clip(both); specks(9000, ['rgba(150,95,60,.16)', 'rgba(255,235,195,.28)'], 4);
      c.fillStyle = '#86a04e'; c.fill(mid); c.lineWidth = (T.wall + 74) * 2; c.strokeStyle = '#86a04e'; c.stroke(mid); c.restore();
      c.save(); var lawn = new Path2D(mid); c.clip(lawn); blobs(110, ['#5f8a40', '#9fb45a', '#54803e'], 40, 90, 0.28); specks(26000, ['rgba(60,92,42,.30)', 'rgba(190,204,104,.32)', 'rgba(100,130,58,.35)'], 5); c.restore();
    } else if (T.world === 'city') {
      c.fillStyle = '#2a2b4a'; c.fillRect(b[0] - MARGIN, b[1] - MARGIN, w, h);
      for (var gx = Math.floor((b[0] - MARGIN) / 300) * 300; gx < b[2] + MARGIN; gx += 300) for (var gy = Math.floor((b[1] - MARGIN) / 300) * 300; gy < b[3] + MARGIN; gy += 300) { c.fillStyle = ['#383a62', '#33355a', '#40406c'][Math.floor(R() * 3)]; c.fillRect(gx + 22, gy + 22, 256, 256); c.strokeStyle = 'rgba(130,140,210,.16)'; c.lineWidth = 2; c.strokeRect(gx + 30, gy + 30, 240, 240); }
      specks(16000, ['rgba(140,150,220,.07)', 'rgba(5,5,16,.22)'], 5);
    } else if (T.world === 'snow') {
      var au = T.light === 'aurora'; c.fillStyle = au ? '#cfdcf4' : '#e6eefb'; c.fillRect(b[0] - MARGIN, b[1] - MARGIN, w, h);
      blobs(240, ['#ffffff', '#c6d6f1', '#f6faff'], 60, 170, 0.34); specks(12000, ['rgba(150,175,220,.24)', 'rgba(255,255,255,.7)'], 4);
      T.def.zones.forEach(function (z) { if (z[0] !== 'ice' || z[3] > -1 || z[4] < 1) return; var p = root.TRACKS.at(T, (z[1] + z[2]) / 2, 0), len = (z[2] - z[1]) * T.len; // a lake under the road
        c.save(); c.translate(p.x, p.y); c.rotate(p.a); g = c.createRadialGradient(0, 0, 40, 0, 0, len * 0.75); g.addColorStop(0, '#8fcdee'); g.addColorStop(1, '#bfe4f7');
        for (var s = 1.08; s > 0.9; s -= 0.08) { c.fillStyle = s > 1 ? '#ffffff' : g; c.beginPath(); for (var k = 0; k <= 60; k++) { var a = k / 60 * TAU, r = 1 + 0.09 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5); c.lineTo(Math.cos(a) * len * 0.60 * r * s, Math.sin(a) * len * 0.42 * r * s); } c.fill(); }
        c.strokeStyle = 'rgba(255,255,255,.55)'; for (k = 0; k < 40; k++) { c.lineWidth = 1 + R() * 2; var lx = (R() - 0.5) * len, ly = (R() - 0.5) * len * 0.6; c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx + (R() - 0.5) * 160, ly + (R() - 0.5) * 160); c.lineTo(lx + (R() - 0.5) * 220, ly + (R() - 0.5) * 220); c.stroke(); } c.restore(); });
    } else {
      c.fillStyle = T.light === 'storm' ? '#c9774a' : '#df9258'; c.fillRect(b[0] - MARGIN, b[1] - MARGIN, w, h);
      blobs(260, ['#eeb173', '#c46a40', '#e79f63'], 60, 180, 0.26); specks(20000, ['rgba(110,40,30,.22)', 'rgba(255,222,170,.28)'], 4);
      c.strokeStyle = 'rgba(255,220,165,.28)'; c.lineWidth = 3; for (i = 0; i < 420; i++) { var dx = X(), dy = Y(), dw = 50 + R() * 120; c.beginPath(); c.moveTo(dx, dy); c.quadraticCurveTo(dx + dw / 2, dy - 16, dx + dw, dy + 4); c.stroke(); }
    }

    // verge, kerbs, road
    stroke(T.wall * 2 + 16, 'rgba(30,18,40,.25)'); stroke(T.wall * 2, rd.off);
    c.save(); c.globalAlpha = 0.5; for (i = 0; i < T.n * 5; i++) { var q = Math.floor(R() * T.n), sd = (R() < 0.5 ? -1 : 1) * (T.half + R() * (T.wall - T.half)); c.fillStyle = R() < 0.5 ? 'rgba(60,30,30,.25)' : 'rgba(255,245,225,.4)'; c.fillRect(T.x[q] - T.ty[q] * sd, T.y[q] + T.tx[q] * sd, 3, 2); } c.restore();
    stroke(T.half * 2 + 22, rd.kerb[0]); stroke(T.half * 2 + 22, rd.kerb[1], [28, 28]); stroke(T.half * 2 - 2, rd.edge); stroke(T.half * 2 - 10, rd.top);
    var pat = root.ART.canvas(256, 256), p2 = pat.getContext('2d'); for (i = 0; i < 1500; i++) { p2.fillStyle = rd.grit[i % 2]; p2.fillRect(R() * 256, R() * 256, 2, 2); } c.lineWidth = T.half * 2 - 10; c.strokeStyle = c.createPattern(pat, 'repeat'); c.stroke(mid);
    // surfaces
    T.def.zones.forEach(function (z) { if (z[0] === 'tide') return; var col = SURF[z[0]], a = [], u, e = z[0] === 'packed' ? 0 : 1, A = Math.max(z[3], e ? -0.97 : -9), B = Math.min(z[4], e ? 0.97 : 9), N = 40;
      for (u = 0; u <= N; u++) { var o = root.TRACKS.at(T, z[1] + (z[2] - z[1]) * u / N, A > -0.9 ? A + 0.09 * Math.sin(u * 0.9) * Math.sin(u / N * Math.PI) + (1 - Math.sin(u / N * Math.PI)) * (B - A) * 0.4 : A); a.push([o.x, o.y]); }
      for (u = N; u >= 0; u--) { o = root.TRACKS.at(T, z[1] + (z[2] - z[1]) * u / N, B < 0.9 ? B + 0.09 * Math.sin(u * 0.8) * Math.sin(u / N * Math.PI) - (1 - Math.sin(u / N * Math.PI)) * (B - A) * 0.4 : B); a.push([o.x, o.y]); }
      c.save(); c.beginPath(); a.forEach(function (v) { c.lineTo(v[0], v[1]); }); c.closePath(); c.globalAlpha = 0.88; c.fillStyle = col[0]; c.fill(); c.globalAlpha = 1; c.clip(); c.strokeStyle = col[1]; c.lineWidth = 3;
      for (u = 0; u < 26; u++) { o = a[Math.floor(R() * a.length)]; c.beginPath(); c.moveTo(o[0] + R() * 80 - 40, o[1] + R() * 80 - 40); c.lineTo(o[0] + R() * 160 - 80, o[1] + R() * 160 - 80); c.stroke(); } c.restore(); });
    // worn racing line and centre dashes
    var L = root.DRIVER && root.DRIVER.line(T); if (L) { var lp = new Path2D(); for (i = 0; i < T.n; i += 2) lp.lineTo(L.x[i], L.y[i]); lp.closePath(); c.strokeStyle = 'rgba(20,14,30,.13)'; c.lineWidth = 58; c.stroke(lp); c.lineWidth = 30; c.stroke(lp); }
    stroke(5, rd.mark, [36, 44]);
    // start line, grid boxes
    var s0 = root.TRACKS.at(T, 0, 0); c.save(); c.translate(s0.x, s0.y); c.rotate(s0.a); var cells = Math.round(T.half * 2 / 15); for (i = 0; i < 3; i++) for (var j = 0; j < cells; j++) { c.fillStyle = (i + j) % 2 ? '#1b1b26' : '#fbf7ee'; c.fillRect(i * 14, -T.half + j * T.half * 2 / cells, 14, T.half * 2 / cells + 0.5); } c.restore();
    for (i = 0; i < 6; i++) { var gp = root.TRACKS.at(T, -(60 + (i >> 1) * 110 + (i % 2) * 55) / T.len, i % 2 ? 0.42 : -0.42); c.save(); c.translate(gp.x, gp.y); c.rotate(gp.a); c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 4; c.beginPath(); c.moveTo(20, -24); c.lineTo(48, -24); c.lineTo(48, 24); c.lineTo(20, 24); c.stroke(); c.restore(); }
    // ramps
    T.def.ramps.forEach(function (r) { var o = root.TRACKS.at(T, r[0], (r[1] + r[2]) / 2), hw = (r[2] - r[1]) / 2 * T.half; c.save(); c.translate(o.x, o.y); c.rotate(o.a); g = c.createLinearGradient(-90, 0, 6, 0); g.addColorStop(0, '#a87650'); g.addColorStop(1, '#f3cf98'); c.fillStyle = g; c.fillRect(-90, -hw, 96, hw * 2); c.fillStyle = '#5a2c28'; c.fillRect(6, -hw, 12, hw * 2); c.fillStyle = '#b5452c'; for (i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(-64, i * hw * 0.4 - 12); c.lineTo(-52, i * hw * 0.4 - 12); c.lineTo(-24, i * hw * 0.4); c.lineTo(-52, i * hw * 0.4 + 12); c.lineTo(-64, i * hw * 0.4 + 12); c.lineTo(-38, i * hw * 0.4); c.fill(); } c.restore(); });
    return { cv: cv, x: b[0] - MARGIN, y: b[1] - MARGIN, scale: scale, c: c };
  }

  // ------------------------------------------------------------------ tall things
  // Each prop: { x, y, r (footprint), z (height), shadow(ctx, sx, sy), draw(c, P, t) }, P(x, y, z) -> [sx, sy, scale]
  function rect(x, y, w, h, a) { var C = Math.cos(a), S = Math.sin(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { return [x + C * q[0] * w / 2 - S * q[1] * h / 2, y + S * q[0] * w / 2 + C * q[1] * h / 2]; }); }
  function fill(c, pts, col) { c.fillStyle = col; c.beginPath(); for (var i = 0; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.fill(); }
  function smear(c, pts, sx, sy, z) { for (var i = 0; i <= 30; i++) { var f = z * i / 30; c.beginPath(); pts.forEach(function (a) { c.lineTo(a[0] + sx * f, a[1] + sy * f); }); c.fill(); } }
  function hexRgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }).join(','); }
  function star(c, x, y, r, n, inner, turn, col) { c.fillStyle = col; c.beginPath(); for (var i = 0; i < n * 2; i++) { var a = i / n / 2 * TAU + turn, q = i % 2 ? r * inner : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.fill(); }

  var PROP = {
    box: function (x, y, w, h, z, o) { // o: a, roof, wall, win: [lit, dark], lit: share of lit windows, trim, sign, sun
      var q = rect(x, y, w, h, o.a || 0), R = root.ART.rng(Math.floor(x * 7 + y)), wins = []; for (var i = 0; i < 200; i++) wins.push(R() < o.lit);
      return { x: x, y: y, r: Math.hypot(w, h) / 2, z: z, light: o.light || (o.night && o.trim ? [hexRgb(o.trim), Math.hypot(w, h) * 1.1] : null), shadow: function (c, sx, sy) { smear(c, q, sx, sy, z); }, draw: function (c, P, t) {
        var top = q.map(function (a) { return P(a[0], a[1], z); }), bot = q.map(function (a) { return P(a[0], a[1], 0); }), k = 0;
        for (var i = 0; i < 4; i++) { var j = (i + 1) % 4, area = (bot[j][0] - bot[i][0]) * (top[i][1] - bot[i][1]) - (bot[j][1] - bot[i][1]) * (top[i][0] - bot[i][0]); if (area <= 4) { k += 40; continue; }
          var nx = (q[i][0] + q[j][0]) / 2 - x, ny = (q[i][1] + q[j][1]) / 2 - y, nl = Math.hypot(nx, ny), sun = -(nx * o.sun[0] + ny * o.sun[1]) / nl;
          fill(c, [bot[i], bot[j], top[j], top[i]], o.wall); c.globalAlpha = Math.min(0.5, Math.abs(sun) * 0.45); fill(c, [bot[i], bot[j], top[j], top[i]], sun > 0 ? '#ffd9a0' : '#1a1038'); c.globalAlpha = 1;
          var n = Math.max(1, Math.round(Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]) / 30)), m = Math.max(1, Math.round(z / 34));
          if (o.win) for (var a = 0; a < n; a++) for (var b = 0; b < m; b++) { var L = function (u, v) { return P(q[i][0] + (q[j][0] - q[i][0]) * u, q[i][1] + (q[j][1] - q[i][1]) * u, z * v); }; fill(c, [L((a + 0.24) / n, (b + 0.28) / m), L((a + 0.76) / n, (b + 0.28) / m), L((a + 0.76) / n, (b + 0.78) / m), L((a + 0.24) / n, (b + 0.78) / m)], o.win[wins[k++ % 200] ? 0 : 1]); }
          if (o.trim) { c.strokeStyle = o.trim; c.lineWidth = 3; c.beginPath(); c.moveTo(top[i][0], top[i][1]); c.lineTo(top[j][0], top[j][1]); c.stroke(); } }
        fill(c, top, o.roof); var ins = rect(x, y, w - 16, h - 16, o.a || 0).map(function (a) { return P(a[0], a[1], z); }); c.globalAlpha = 0.16; fill(c, ins, '#1a1038'); c.globalAlpha = o.night ? 0.12 : 0.5; fill(c, [top[0], top[1], ins[1], ins[0]], '#ffeccc'); fill(c, [top[0], top[3], ins[3], ins[0]], '#ffeccc'); c.globalAlpha = 1;
        var u = rect(x + w * 0.16, y - h * 0.12, w * 0.24, h * 0.2, o.a || 0).map(function (a) { return P(a[0], a[1], z + 10); }); fill(c, u, root.ART.mix(o.roof, '#1a1038', 0.35));
        if (o.trim) { c.strokeStyle = o.trim; c.lineWidth = 2.5; c.beginPath(); top.forEach(function (a) { c.lineTo(a[0], a[1]); }); c.closePath(); c.stroke(); }
      } }; },
    cabin: function (x, y, w, h, z, a, roof, wall) { var q = rect(x, y, w, h, a), C = Math.cos(a), S = Math.sin(a); return { x: x, y: y, r: Math.hypot(w, h) / 2, z: z + 26, light: ['255,190,90', 150], shadow: function (c, sx, sy) { smear(c, q, sx, sy, z + 10); }, draw: function (c, P) {
      var eave = rect(x, y, w + 18, h + 22, a).map(function (p) { return P(p[0], p[1], z); }), bot = q.map(function (p) { return P(p[0], p[1], 0); }), top = q.map(function (p) { return P(p[0], p[1], z); }), r1 = P(x - C * (w / 2 + 9), y - S * (w / 2 + 9), z + 26), r2 = P(x + C * (w / 2 + 9), y + S * (w / 2 + 9), z + 26);
      for (var i = 0; i < 4; i++) { var j = (i + 1) % 4; if ((bot[j][0] - bot[i][0]) * (top[i][1] - bot[i][1]) - (bot[j][1] - bot[i][1]) * (top[i][0] - bot[i][0]) > 0) { fill(c, [bot[i], bot[j], top[j], top[i]], wall); var L = function (u, v) { return P(q[i][0] + (q[j][0] - q[i][0]) * u, q[i][1] + (q[j][1] - q[i][1]) * u, z * v); }; fill(c, [L(0.38, 0.3), L(0.62, 0.3), L(0.62, 0.8), L(0.38, 0.8)], '#ffd77a'); } }
      fill(c, [top[0], top[3], r1], wall); fill(c, [top[1], top[2], r2], wall); fill(c, [eave[0], eave[1], r2, r1], roof[0]); fill(c, [eave[3], eave[2], r2, r1], roof[1]); c.strokeStyle = root.ART.mix(wall, '#1a1038', 0.25); c.lineWidth = 5; c.lineJoin = 'round'; c.beginPath(); [eave[0], eave[1], r2, eave[2], eave[3], r1].forEach(function (p) { c.lineTo(p[0], p[1]); }); c.closePath(); c.stroke(); c.strokeStyle = 'rgba(70,90,140,.45)'; c.lineWidth = 2; c.beginPath(); c.moveTo(r1[0], r1[1]); c.lineTo(r2[0], r2[1]); c.stroke(); var ch = P(x + C * w * 0.2 - S * h * 0.2, y + S * w * 0.2 + C * h * 0.2, z + 34); c.fillStyle = '#5a4450'; c.fillRect(ch[0] - 8, ch[1] - 8, 16, 16); } }; },
    palm: function (x, y, z, r, seed) { function fronds(c, X, Y, q, turn, cols) { for (var i = 0; i < 9; i++) { var a = i / 9 * TAU + turn, C = Math.cos(a), S = Math.sin(a), mx = X + C * q * 0.5, my = Y + S * q * 0.5; c.fillStyle = cols[i % 2]; c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo(mx - S * q * 0.26, my + C * q * 0.26, X + C * q, Y + S * q); c.quadraticCurveTo(mx + S * q * 0.2, my - C * q * 0.2, X, Y); c.fill(); } }
      return { x: x, y: y, r: 16, z: z, shadow: function (c, sx, sy) { c.lineWidth = 6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + sx * z, y + sy * z); c.stroke(); fronds(c, x + sx * z, y + sy * z, r, seed, [c.fillStyle, c.fillStyle]); }, draw: function (c, P, t) {
        for (var i = 0; i <= 10; i++) { var q = P(x + Math.sin(i / 4) * 3, y, z * i / 10); c.fillStyle = i % 2 ? '#8a5a3a' : '#a8734a'; c.beginPath(); c.arc(q[0], q[1], (6 - i * 0.2) * q[2], 0, TAU); c.fill(); }
        var T = P(x, y, z), sway = Math.sin(t * 1.3 + seed) * 0.05; fronds(c, T[0] + 2, T[1] + 4, r * T[2], seed, ['#23502f', '#2c6236']); fronds(c, T[0], T[1], r * T[2] * 0.94, seed + 0.35 + sway, ['#3f8a3d', '#7dbb4c']); } }; },
    pine: function (x, y, z, r, seed, snow) { return { x: x, y: y, r: r * 0.7, z: z, shadow: function (c, sx, sy) { for (var i = 0; i < 6; i++) star(c, x + sx * z * i / 6, y + sy * z * i / 6, r * (1 - i / 6.5), 9, 0.7, seed, c.fillStyle); }, draw: function (c, P) { for (var i = 0; i < 6; i++) { var q = P(x, y, 8 + z * i / 6), k = r * (1 - i / 6.4) * q[2]; star(c, q[0], q[1], k, 9, 0.66, seed + i * 0.5, i % 2 ? '#2f6a55' : '#24564a'); star(c, q[0] - k * 0.12, q[1] - k * 0.14, k * 0.72, 9, 0.62, seed + i * 0.5, snow ? (i % 2 ? '#f4f9ff' : '#cfe0f5') : '#4d8f62'); } } }; },
    bush: function (x, y, r, cols) { return { x: x, y: y, r: r, z: 16, shadow: function (c, sx, sy) { c.beginPath(); c.arc(x + sx * 12, y + sy * 12, r, 0, TAU); c.fill(); }, draw: function (c, P) { for (var i = 0; i < 3; i++) { var q = P(x - i * 2, y - i * 2, i * 9); star(c, q[0], q[1], r * [1, 0.76, 0.46][i] * q[2], 9, 0.86, i, cols[i]); } } }; },
    rock: function (x, y, r, z, seed, cols) { var R = root.ART.rng(seed), n = 9, sh = []; for (var i = 0; i < n; i++) sh.push(0.78 + R() * 0.32); function ring(k, ox) { return sh.map(function (v, i) { var a = i / n * TAU; return [x + Math.cos(a) * r * v * k + ox, y + Math.sin(a) * r * v * k + ox]; }); }
      return { x: x, y: y, r: r, z: z, shadow: function (c, sx, sy) { smear(c, ring(1, 0), sx, sy, z); }, draw: function (c, P) { var N = cols.length, last; for (var i = 0; i < N; i++) { var k = 1 - i * 0.055, zz = z * i / (N - 1), A = ring(k, 0).map(function (p) { return P(p[0], p[1], zz); });
        if (last) for (var j = 0; j < n; j++) { var m = (j + 1) % n; if ((last[m][0] - last[j][0]) * (A[j][1] - last[j][1]) - (last[m][1] - last[j][1]) * (A[j][0] - last[j][0]) > 0) { fill(c, [last[j], last[m], A[m], A[j]], cols[i]); if (Math.cos((j + 0.5) / n * TAU) + Math.sin((j + 0.5) / n * TAU) > 0.1) { c.globalAlpha = 0.25; fill(c, [last[j], last[m], A[m], A[j]], '#1a1038'); c.globalAlpha = 1; } } } last = A; }
        fill(c, last, cols[N - 1]); c.globalAlpha = 0.35; fill(c, ring(0.42, -r * 0.12).map(function (p) { return P(p[0], p[1], z); }), '#fff0d0'); c.globalAlpha = 1; } }; },
    cactus: function (x, y, z) { return { x: x, y: y, r: 12, z: z, shadow: function (c, sx, sy) { c.lineWidth = 13; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + sx * z, y + sy * z); c.stroke(); }, draw: function (c, P) { for (var i = 0; i <= 9; i++) { var q = P(x, y, z * i / 9); if (i > 3 && i < 8) [-1, 1].forEach(function (s) { var p = P(x + s * 15, y + s * 4, z * (i + 0.6) / 9); c.fillStyle = i % 2 ? '#3f7d4c' : '#4b9159'; c.beginPath(); c.arc(p[0], p[1], 6 * p[2], 0, TAU); c.fill(); }); c.fillStyle = i % 2 ? '#3f7d4c' : '#4b9159'; c.beginPath(); c.arc(q[0], q[1], 9 * q[2], 0, TAU); c.fill(); } q = P(x, y, z); star(c, q[0], q[1], 6 * q[2], 6, 0.5, 0, '#a9d47c'); } }; },
    umbrella: function (x, y, a, b) { return { x: x, y: y, r: 22, z: 22, shadow: function (c, sx, sy) { c.beginPath(); c.arc(x + sx * 18, y + sy * 18, 21, 0, TAU); c.fill(); }, draw: function (c, P) { var q = P(x, y, 22); for (var i = 0; i < 8; i++) { c.fillStyle = i % 2 ? a : b; c.beginPath(); c.moveTo(q[0], q[1]); c.arc(q[0], q[1], 22 * q[2], i / 8 * TAU, (i + 1) / 8 * TAU); c.fill(); } } }; },
    lamp: function (x, y, z, col) { return { x: x, y: y, r: 6, z: z, light: [col, 250], glow: col, shadow: function () {}, draw: function (c, P) { var a = P(x, y, 0), b = P(x, y, z); c.strokeStyle = '#454a6a'; c.lineWidth = 5; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.fillStyle = 'rgb(' + col + ')'; c.beginPath(); c.arc(b[0], b[1], 8, 0, TAU); c.fill(); } }; },
    lighthouse: function (x, y) { var z = 230; return { x: x, y: y, r: 60, z: z, light: ['255,236,170', 420], beam: true, shadow: function (c, sx, sy) { for (var i = 0; i < 30; i++) { c.beginPath(); c.arc(x + sx * z * i / 30, y + sy * z * i / 30, 44 - i * 0.7, 0, TAU); c.fill(); } }, draw: function (c, P) { for (var i = 0; i <= 26; i++) { var q = P(x, y, z * i / 26); c.fillStyle = i > 23 ? '#ffe9a0' : Math.floor(i / 5) % 2 ? '#d8402f' : '#fbf3e4'; c.beginPath(); c.arc(q[0], q[1], (44 - i * 0.8) * q[2], 0, TAU); c.fill(); if (i <= 23) { c.fillStyle = 'rgba(30,16,60,.12)'; c.beginPath(); c.arc(q[0] + 5, q[1] + 4, (38 - i * 0.8) * q[2], 0, TAU); c.fill(); } } q = P(x, y, z + 12); c.fillStyle = '#a92b26'; c.beginPath(); c.arc(q[0], q[1], 18 * q[2], 0, TAU); c.fill(); } }; }
  };

  function furnish(T) {
    var R = root.ART.rng(T.n * 31 + 5), out = [], b = T.box, lk = LOOK[T.light], night = lk.night > 0.6, tries, x, y, d;
    function free(x, y, r) { for (var i = 0; i < out.length; i++) if (Math.hypot(out[i].x - x, out[i].y - y) < out[i].r + r) return false; return true; }
    function put(p) { out.push(p); }
    function dry(x, y, d, reach) { if (T.world !== 'coast' || d < reach) return true; for (var i = 0, j = T.n - 1, inside = false; i < T.n; j = i++) if ((T.y[i] > y) !== (T.y[j] > y) && x < (T.x[j] - T.x[i]) * (y - T.y[i]) / (T.y[j] - T.y[i]) + T.x[i]) inside = !inside; return inside; }
    function scatter(n, minD, maxD, r, make) { for (tries = 0; n > 0 && tries < 9000; tries++) { x = b[0] - 420 + R() * (b[2] - b[0] + 840); y = b[1] - 420 + R() * (b[3] - b[1] + 840); d = clearance(T, x, y); if (d < minD || d > maxD || !free(x, y, r) || !dry(x, y, d, r > 60 ? 0 : 110)) continue; put(make(x, y, d)); n--; } }
    if (T.world === 'coast') {
      var pal = [['#e9745a', '#f6dfc0'], ['#4aa3a0', '#f3e7d3'], ['#d9b06a', '#f0c9a2'], ['#7a6bb0', '#f1dccb'], ['#5c86b8', '#e4d6dc'], ['#c8553d', '#ead2b8']];
      if (T.id === 'coast-2') { var lh = root.TRACKS.at(T, 0.60, 0); for (d = 0; d < 700; d += 10) { x = lh.x + Math.sin(lh.a) * -d; y = lh.y + Math.cos(lh.a) * d; if (clearance(T, x, y) > 78) break; x = lh.x + Math.sin(lh.a) * d; y = lh.y - Math.cos(lh.a) * d; if (clearance(T, x, y) > 78) break; } put(PROP.lighthouse(x, y)); }
      scatter(44, 96, 520, 105, function (x, y) { var q = pal[Math.floor(R() * 6)]; return PROP.box(x, y, 90 + R() * 80, 80 + R() * 60, 40 + R() * 80, { a: (R() - 0.5) * 0.5, roof: q[0], wall: q[1], win: ['#ffe08a', '#33405e'], lit: lk.night ? 0.8 : 0.35, sun: lk.sun, light: lk.night ? ['255,190,90', 170] : null }); });
      scatter(210, 26, 420, 34, function (x, y) { return PROP.palm(x, y, 70 + R() * 34, 36 + R() * 14, R() * 6); });
      scatter(230, 14, 460, 18, function (x, y) { return PROP.bush(x, y, 12 + R() * 9, ['#2f5f33', '#477f3b', '#7fae4d']); });
      scatter(46, 110, 230, 30, function (x, y) { return PROP.umbrella(x, y, ['#ef5b4c', '#2f9db3', '#f2b33d'][Math.floor(R() * 3)], '#fff4e0'); });
    } else if (T.world === 'city') {
      var neon = ['#ff3d9a', '#29d8ff', '#8a5bff', '#ffb52e', '#3dffb0'];
      scatter(170, 112, 700, 112, function (x, y, d) { return PROP.box(x, y, 120 + R() * 60, 110 + R() * 60, 44 + R() * 30 + Math.min(210, (d - 100) * 0.9) * (0.5 + R() * 0.5), { a: 0, roof: ['#4a4d84', '#3f4478', '#5a4688', '#35607f'][Math.floor(R() * 4)], wall: ['#565a9a', '#4b468a', '#3f6190', '#6a4a8c'][Math.floor(R() * 4)], win: [['#ffe08a', '#8fe6ff', '#ffb3dd'][Math.floor(R() * 3)], '#1a1b34'], lit: 0.55, trim: R() < 0.7 ? neon[Math.floor(R() * 5)] : null, sun: lk.sun, night: true }); });
      scatter(150, 20, 420, 26, function (x, y) { return PROP.bush(x, y, 13 + R() * 8, ['#1c3f4a', '#24606a', '#2f8a86']); });
    } else if (T.world === 'snow') {
      scatter(26, 78, 520, 95, function (x, y) { return PROP.cabin(x, y, 110 + R() * 40, 84 + R() * 20, 26, R() * 3, ['#f7fbff', '#b9cdea'], ['#8a5438', '#a4643e', '#6f4a44'][Math.floor(R() * 3)]); });
      scatter(26, 100, 640, 130, function (x, y) { return PROP.rock(x, y, 80 + R() * 50, 90 + R() * 80, Math.floor(R() * 999), ['#5f6f92', '#7384a8', '#8a9bbd', '#a9b9d6', '#e6eefb', '#ffffff']); });
      scatter(560, 14, 640, 30, function (x, y) { return PROP.pine(x, y, 66 + R() * 50, 28 + R() * 14, R() * 6, true); });
    } else {
      scatter(64, 110, 640, 140, function (x, y) { return PROP.rock(x, y, 70 + R() * 70, 80 + R() * 110, Math.floor(R() * 999), ['#8f3f2c', '#b9573a', '#c96a42', '#9a4630', '#d98352', '#c06040', '#ecae72']); });
      scatter(170, 18, 560, 34, function (x, y) { return PROP.rock(x, y, 16 + R() * 18, 16 + R() * 20, Math.floor(R() * 999), ['#8f4a34', '#b9683f', '#dd9a62']); });
      scatter(210, 18, 560, 24, function (x, y) { return PROP.cactus(x, y, 40 + R() * 34); });
      if (T.id === 'desert-2') scatter(12, 50, 400, 90, function (x, y) { return PROP.cabin(x, y, 110, 78, 40, R() * 3, ['#8d6248', '#6d4838'], '#a9794f'); });
      scatter(260, 12, 500, 18, function (x, y) { return PROP.bush(x, y, 9 + R() * 7, ['#7a7440', '#a09650', '#cdbb68']); });
    }
    if (lk.night > 0.3) for (var i = 0, k = 0; i < T.n; i += Math.round(420 / T.ds), k++) { var o = root.TRACKS.at(T, i / T.n, (k % 2 ? 1 : -1) * (T.wall + 14) / T.half); if (clearance(T, o.x, o.y) > 8) put(PROP.lamp(o.x, o.y, 76, T.world === 'city' ? ['255,70,170', '60,210,255', '255,190,90'][k % 3] : '255,200,120')); }
    return out;
  }

  // ------------------------------------------------------------------ barrier: a low wall along both sides
  function barrier(T) {
    var out = []; [-1, 1].forEach(function (s) { var run = [], i, last = null; for (i = 0; i <= T.n; i += 3) { var m = i % T.n, x = T.x[m] - T.ty[m] * T.wall * s, y = T.y[m] + T.tx[m] * T.wall * s, L = root.TRACKS.locate(T, x, y, m); if (Math.abs(L.d) < T.wall - 3) continue; run.push([x, y]); } for (i = 1; i < run.length; i++) out.push([run[i - 1], run[i], i]); }); return out;
  }

  function prepare(T, scale) {
    if (T.scene) return T.scene;
    var W = LOOK[T.light], area = (T.box[2] - T.box[0] + MARGIN * 2) * (T.box[3] - T.box[1] + MARGIN * 2), sc = scale || Math.min(1, Math.sqrt(16e6 / area)), S = { ground: paintGround(T, W, sc), props: furnish(T), wall: barrier(T), look: W };
    // shadows of everything that stands still go into the ground picture
    var sh = root.ART.canvas(S.ground.cv.width, S.ground.cv.height), c = sh.getContext('2d'); c.scale(sc, sc); c.translate(-S.ground.x, -S.ground.y); c.fillStyle = c.strokeStyle = W.shade;
    S.props.forEach(function (p) { p.shadow(c, W.sun[0], W.sun[1]); }); c.lineWidth = 10; S.wall.forEach(function (w) { c.beginPath(); c.moveTo(w[0][0] + W.sun[0] * 9, w[0][1] + W.sun[1] * 9); c.lineTo(w[1][0] + W.sun[0] * 9, w[1][1] + W.sun[1] * 9); c.stroke(); });
    var g = S.ground.c; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = W.shadow; g.drawImage(sh, 0, 0); g.restore();
    return (T.scene = S);
  }

  // Keep the picture inside the painted ground: near the edge of the world the car moves off centre instead.
  function clampCam(T, cam, view) {
    var b = T.box, hw = view.w / 2 / cam.zoom, hh = view.h / 2 / cam.zoom;
    cam.x = Math.max(b[0] - MARGIN + hw + 4, Math.min(b[2] + MARGIN - hw - 4, cam.x)); cam.y = Math.max(b[1] - MARGIN + hh + 4, Math.min(b[3] + MARGIN - hh - 4, cam.y)); return cam;
  }

  // ------------------------------------------------------------------ one frame
  // view: {x, y, w, h} on the canvas. cam: {x, y, zoom}. cars: [{x, y, z, a, shape, paint, drift, tier, boosting, ghost}]. fx: {marks, puffs}
  function draw(c, view, cam, T, cars, t, fx, low) {
    var S = prepare(T), G = S.ground, W = S.look, Z = cam.zoom, cx = view.x + view.w / 2, cy = view.y + view.h / 2, i, rd = ROAD[T.world];
    function P(x, y, z) { var s = Z * HIGH / (HIGH - Math.min(z, HIGH * 0.8)); return [cx + (x - cam.x) * s, cy + (y - cam.y) * s, s]; }
    function near(x, y, r) { return Math.abs(x - cam.x) * Z < view.w / 2 + r && Math.abs(y - cam.y) * Z < view.h / 2 + r; }
    c.save(); c.beginPath(); c.rect(view.x, view.y, view.w, view.h); c.clip();
    c.fillStyle = { coast: '#1c8e9c', city: '#1b1c30', snow: '#dfe8f8', desert: '#d98a52' }[T.world]; c.fillRect(view.x, view.y, view.w, view.h);
    var x0 = cam.x - view.w / 2 / Z, y0 = cam.y - view.h / 2 / Z, sx = (x0 - G.x) * G.scale, sy = (y0 - G.y) * G.scale; c.imageSmoothingEnabled = true;
    c.drawImage(G.cv, sx, sy, view.w / Z * G.scale, view.h / Z * G.scale, view.x, view.y, view.w, view.h);

    // moving water and the tide
    if (T.world === 'coast') T.def.zones.forEach(function (z) { if (z[0] !== 'tide') return; var ph = t % root.PHYSICS.TIDE, reach = ph < 3.5 ? Math.min(1, ph / 0.8) : Math.max(0, 1 - (ph - 3.5) / 1.2); if (reach <= 0) return; c.beginPath(); for (i = 0; i <= 30; i++) { var o = root.TRACKS.at(T, z[1] + (z[2] - z[1]) * i / 30, -1.7), p = P(o.x, o.y, 0); c.lineTo(p[0], p[1]); } for (i = 30; i >= 0; i--) { o = root.TRACKS.at(T, z[1] + (z[2] - z[1]) * i / 30, -1.7 + (1.7 + z[4]) * reach + 0.05 * Math.sin(i + t * 3)); p = P(o.x, o.y, 0); c.lineTo(p[0], p[1]); } c.closePath(); c.fillStyle = 'rgba(70,190,190,.62)'; c.fill(); c.strokeStyle = 'rgba(255,252,240,.9)'; c.lineWidth = 5 * Z; c.stroke(); });
    // boost pads
    T.def.pads.forEach(function (q) { var o = root.TRACKS.at(T, q[0], q[1]); if (!near(o.x, o.y, 120)) return; var p = P(o.x, o.y, 0); c.save(); c.translate(p[0], p[1]); c.rotate(o.a); c.scale(Z, Z); c.fillStyle = 'rgba(12,40,70,.55)'; c.beginPath(); c.roundRect(-46, -40, 92, 80, 10); c.fill(); for (i = 0; i < 3; i++) { c.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 9 - i * 1.1 + 2)); c.fillStyle = '#6cf4ff'; var e = -26 + i * 25; c.beginPath(); c.moveTo(e + 18, 0); c.lineTo(e - 4, -28); c.lineTo(e - 17, -28); c.lineTo(e + 4, 0); c.lineTo(e - 17, 28); c.lineTo(e - 4, 28); c.fill(); } c.restore(); });
    // tyre marks, car shadows
    if (fx && fx.marks) { c.lineCap = 'butt'; fx.marks.forEach(function (m) { if (!near(m[0], m[1], 40)) return; var a = P(m[0], m[1], 0), b = P(m[2], m[3], 0); c.strokeStyle = 'rgba(14,10,22,' + m[4] + ')'; c.lineWidth = 6 * Z; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }); }
    cars.forEach(function (k) { if (k.ghost || !near(k.x, k.y, 90)) return; var s = root.ART.SHAPE[k.shape], p = P(k.x + W.sun[0] * (12 + k.z), k.y + W.sun[1] * (12 + k.z), 0); c.save(); c.translate(p[0], p[1]); c.rotate(k.a); c.scale(Z, Z); c.globalAlpha = W.shadow + 0.05; c.fillStyle = W.shade; c.beginPath(); c.roundRect(-s.l / 2, -s.w / 2, s.l, s.w, 10); c.fill(); c.restore(); });
    if (fx && fx.puffs) fx.puffs.forEach(function (q) { var p = P(q.x, q.y, 6), r = q.r * p[2], g = c.createRadialGradient(p[0], p[1], 0, p[0], p[1], r); g.addColorStop(0, 'rgba(' + q.c + ',' + q.a + ')'); g.addColorStop(1, 'rgba(' + q.c + ',0)'); c.fillStyle = g; c.fillRect(p[0] - r, p[1] - r, r * 2, r * 2); });
    // barrier
    c.lineCap = 'butt'; S.wall.forEach(function (w) { if (!near(w[0][0], w[0][1], 60)) return; var a = P(w[0][0], w[0][1], 0), b = P(w[1][0], w[1][1], 0), d = P(w[1][0], w[1][1], 18), e = P(w[0][0], w[0][1], 18); fill(c, [a, b, d, e], rd.wall[1]); c.strokeStyle = w[2] % 6 < 3 ? rd.wall[0] : rd.wall[2]; c.lineWidth = 8 * Z; c.beginPath(); c.moveTo(e[0], e[1]); c.lineTo(d[0], d[1]); c.stroke(); });
    // cars
    cars.slice().sort(function (a, b) { return a.z - b.z; }).forEach(function (k) { if (!near(k.x, k.y, 120)) return;
      if (k.tier || k.boosting) { var hx = Math.cos(k.a), hy = Math.sin(k.a), col = k.boosting ? '90,205,255' : ['', '70,190,255', '255,160,50', '190,90,255'][k.tier]; c.save(); c.globalCompositeOperation = 'lighter'; [-12, 12].forEach(function (s) { var L = (k.boosting ? 52 : 40), p = P(k.x - hx * L - hy * s, k.y - hy * L + hx * s, k.z + 5), r = (k.boosting ? 30 + 8 * Math.sin(t * 60) : 20) * p[2], g = c.createRadialGradient(p[0], p[1], 0, p[0], p[1], r); g.addColorStop(0, 'rgba(' + col + ',.95)'); g.addColorStop(1, 'rgba(' + col + ',0)'); c.fillStyle = g; c.fillRect(p[0] - r, p[1] - r, r * 2, r * 2); }); c.restore(); }
      root.ART.drawCar(c, k, P, k.ghost ? (k.fade == null ? 0.42 : k.fade) : 1); });
    // tall things, farthest from the middle first
    var vis = S.props.filter(function (p) { return near(p.x, p.y, p.r * 1.3 + p.z * 0.7); }); vis.forEach(function (p) { p.far = (p.x - cam.x) * (p.x - cam.x) + (p.y - cam.y) * (p.y - cam.y); }); vis.sort(function (a, b) { return b.far - a.far; }).forEach(function (p) { p.draw(c, P, t); });
    // start gantry, above the cars
    var g0 = root.TRACKS.at(T, 0.0016, 0); if (near(g0.x, g0.y, 260)) { var ga = root.TRACKS.at(T, 0.0016, -(T.wall + 6) / T.half), gb = root.TRACKS.at(T, 0.0016, (T.wall + 6) / T.half), A = P(ga.x, ga.y, 0), B = P(gb.x, gb.y, 0), A2 = P(ga.x, ga.y, 110), B2 = P(gb.x, gb.y, 110); c.strokeStyle = '#3b3d5c'; c.lineWidth = 12 * Z; c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(A2[0], A2[1]); c.moveTo(B[0], B[1]); c.lineTo(B2[0], B2[1]); c.stroke(); c.lineWidth = 30 * Z; c.strokeStyle = '#1b1b26'; c.beginPath(); c.moveTo(A2[0], A2[1]); c.lineTo(B2[0], B2[1]); c.stroke(); c.lineWidth = 20 * Z; c.strokeStyle = '#fbf7ee'; c.setLineDash([20 * Z, 20 * Z]); c.stroke(); c.setLineDash([]); }

    // light: dark worlds are multiplied by a small light map, bright ones by a gradient
    if (W.night) {
      var q = 4, lw = Math.ceil(view.w / q), lh = Math.ceil(view.h / q), lm = S.lm || (S.lm = root.ART.canvas(lw, lh)); if (lm.width !== lw || lm.height !== lh) { lm.width = lw; lm.height = lh; } var l = lm.getContext('2d'); l.globalCompositeOperation = 'source-over'; l.fillStyle = W.amb; l.fillRect(0, 0, lw, lh); l.globalCompositeOperation = 'lighter';
      var pool = function (x, y, r, col, a) { var X = (x - view.x) / q, Y = (y - view.y) / q; r /= q; var g = l.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, 'rgba(' + col + ',' + a + ')'); g.addColorStop(1, 'rgba(' + col + ',0)'); l.fillStyle = g; l.fillRect(X - r, Y - r, r * 2, r * 2); };
      S.props.forEach(function (p) { if (p.light && near(p.x, p.y, p.light[1])) { var o = P(p.x, p.y, 0); pool(o[0], o[1], p.light[1] * Z, p.light[0], 0.62); } });
      cars.forEach(function (k) { if (k.ghost || !near(k.x, k.y, 300)) return; var hx = Math.cos(k.a), hy = Math.sin(k.a); for (i = 1; i < 5; i++) { var o = P(k.x + hx * i * 62, k.y + hy * i * 62, 0); pool(o[0], o[1], (34 + i * 22) * Z, '255,240,200', 0.36 - i * 0.05); } o = P(k.x, k.y, 0); pool(o[0], o[1], 95 * Z, '210,220,255', 0.5); });
      c.save(); c.globalCompositeOperation = 'multiply'; c.imageSmoothingEnabled = true; c.drawImage(lm, view.x, view.y, view.w, view.h); c.restore();
      c.save(); c.globalCompositeOperation = 'lighter'; if (!low) S.props.forEach(function (p) { if (p.glow && near(p.x, p.y, 120)) { var o = P(p.x, p.y, p.z), r = 46 * o[2], g = c.createRadialGradient(o[0], o[1], 0, o[0], o[1], r); g.addColorStop(0, 'rgba(' + p.glow + ',.75)'); g.addColorStop(1, 'rgba(' + p.glow + ',0)'); c.fillStyle = g; c.fillRect(o[0] - r, o[1] - r, r * 2, r * 2); }
        if (p.beam && near(p.x, p.y, 900)) { o = P(p.x, p.y, p.z); for (var s = 0; s < 2; s++) { var a = t * 0.6 + s * Math.PI, len = 760 * Z; g = c.createRadialGradient(o[0], o[1], 10, o[0], o[1], len); g.addColorStop(0, 'rgba(255,240,180,.42)'); g.addColorStop(1, 'rgba(255,240,180,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(o[0], o[1]); c.arc(o[0], o[1], len, a - 0.14, a + 0.14); c.fill(); } } }); c.restore();
    } else { var m = c.createLinearGradient(view.x, view.y, view.x + view.w, view.y + view.h); m.addColorStop(0, W.sky[0]); m.addColorStop(0.5, W.sky[1]); m.addColorStop(1, W.sky[2]); c.save(); c.globalCompositeOperation = 'multiply'; c.fillStyle = m; c.fillRect(view.x, view.y, view.w, view.h); c.restore(); }
    c.save(); c.globalCompositeOperation = 'lighter'; var hz = c.createRadialGradient(view.x + 60, view.y - 60, 0, view.x + 60, view.y - 60, view.w * 0.62); hz.addColorStop(0, W.glow); hz.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = hz; c.fillRect(view.x, view.y, view.w, view.h); c.restore();
    // weather, in front of everything; positions come from the clock, so nothing is stored
    if (W.fall && !low) { var n = W.fall === 'rain' ? 150 : W.fall === 'snow' ? 110 : 60; for (i = 0; i < n; i++) { var u = (i * 0.61803) % 1, v = (i * 0.38197 + i * i * 0.0137) % 1, sp = 0.6 + (i % 5) * 0.16, fx1, fy1, md = function (a, b) { return ((a % b) + b) % b; };
      if (W.fall === 'rain') { fx1 = md(u * view.w * 1.3 - cam.x * 1.1 * sp - t * 260 * sp, view.w * 1.2) - view.w * 0.1; fy1 = md(v * view.h - cam.y * 1.1 * sp + t * 1500 * sp, view.h * 1.2) - view.h * 0.1; c.strokeStyle = 'rgba(170,205,255,' + 0.26 * sp + ')'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(view.x + fx1, view.y + fy1); c.lineTo(view.x + fx1 - 5, view.y + fy1 + 30 * sp); c.stroke(); }
      else { var sn = W.fall === 'snow'; fx1 = md(u * view.w - cam.x * 1.15 * sp + (sn ? Math.sin(t + i) * 24 : t * 420 * sp), view.w * 1.1) - 20; fy1 = md(v * view.h - cam.y * 1.15 * sp + t * (sn ? 90 : 60) * sp, view.h * 1.1) - 20; c.fillStyle = sn ? 'rgba(255,255,255,' + 0.75 * sp + ')' : 'rgba(255,214,160,.30)'; c.beginPath(); if (sn) c.arc(view.x + fx1, view.y + fy1, 1.4 + (i % 4) * 0.8, 0, TAU); else c.ellipse(view.x + fx1, view.y + fy1, 26 * sp, 1.6, 0.1, 0, TAU); c.fill(); } } }
    c.restore();
  }

  root.SCENE = { LOOK: LOOK, ROAD: ROAD, prepare: prepare, draw: draw, clampCam: clampCam, clearance: clearance };
})(typeof window !== 'undefined' ? window : globalThis);
