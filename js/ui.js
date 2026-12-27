/*
 * ui.js — the screens over the canvas: menus, title, track choice, cups, garage, results; thumb buttons; announcements.
 * Defines the global UI. It shows what game.js hands it and calls back; it never touches the race or the saved data.
 * While a screen is open it takes every key before the shell can. Arrows go to the nearest thing in that direction (or change a
 * row's value), Enter or Space chooses, Esc goes back. Everything reachable by mouse is reachable by keys and by gamepad.
 */
(function (root) {
  'use strict';
  var layer = null, live = null, now = null, items = [], at = 0, frames = 0;
  var hold = { left: false, right: false, drift: false, boost: false, brake: false }; // what the thumbs are pressing

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function put(box, tag, cls, text) { var e = el(tag, cls, text); box.appendChild(e); return e; }
  function snd(n, k) { if (root.SOUND) root.SOUND.fx(n, k); }

  function init() {
    layer = el('div', 'cr-layer'); layer.hidden = true;
    document.querySelector('.arcade-frame').appendChild(layer);
    cloth = el('div', 'cr-wipe'); put(cloth, 'i'); document.querySelector('.arcade-frame').appendChild(cloth);
    live = el('div', 'cr-live'); live.setAttribute('aria-live', 'polite'); document.body.appendChild(live);
    window.addEventListener('keydown', key, true); // capture phase: runs before the shell's own listener
  }

  function focus(i, quiet) {
    if (!items[i]) return; var moved = i !== at; at = i; items.forEach(function (it, j) { it.el.classList.toggle('on', j === at); });
    items[at].el.focus({ preventScroll: true }); items[at].el.scrollIntoView({ block: 'nearest' }); if (items[at].see) items[at].see(); if (moved && !quiet) snd('move');
  }
  // The nearest thing up, down, left or right of this one; at the edge, up and down come round again.
  function go(dx, dy) {
    var a = items[at].el.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, best = -1, bd = 1e9, far = -1, fd = -1;
    items.forEach(function (it, i) { if (i === at || it.el.offsetParent === null) return; var r = it.el.getBoundingClientRect(), x = r.left + r.width / 2 - ax, y = r.top + r.height / 2 - ay, along = x * dx + y * dy;
      // something that isn't level with this one, or not above or below it, is only a last resort
      var aside = dx ? (Math.abs(y) < (r.height + a.height) / 2 - 4 ? 0 : 900 + Math.abs(y)) : Math.max(0, Math.abs(x) - (r.width + a.width) / 2 + 8); if (along > 6) { var d = along + aside * 3; if (d < bd) { bd = d; best = i; } } else if (dy && -along - aside * 0.5 > fd) { fd = -along - aside * 0.5; far = i; } });
    if (best < 0) best = far; if (best >= 0) focus(best);
  }

  function key(e) {
    if (!now || e.ctrlKey || e.metaKey || e.altKey) return;
    if (busy) { if (e.code !== 'Tab') { e.stopPropagation(); e.preventDefault(); } return; }
    var k = e.code, it = items[at];
    if (k === 'Tab') { setTimeout(function () { items.forEach(function (q, i) { if (q.el === document.activeElement && i !== at) focus(i); }); }, 0); return; }
    e.stopPropagation();
    if (/^(Arrow|Space|Enter|Escape)/.test(k)) e.preventDefault();
    Arcade.sfx._unlock();
    if (!it) return;
    if (k === 'ArrowDown' || k === 'KeyS') go(0, 1);
    else if (k === 'ArrowUp' || k === 'KeyW') go(0, -1);
    else if (k === 'ArrowLeft' || k === 'KeyA') { if (it.step) it.step(-1); else go(-1, 0); }
    else if (k === 'ArrowRight' || k === 'KeyD') { if (it.step) it.step(1); else go(1, 0); }
    else if ((k === 'Enter' || k === 'Space')) { if (!e.repeat) it.pick(); }
    else if (e.repeat) return;
    else if (now.keys && now.keys[k]) now.keys[k]();
    else if ((k === 'Escape' || k === now.backKey) && now.back) now.back();
    else if (now.any && !/^(Shift|Control|Alt|Meta|Caps|F\d)/.test(k) && k !== 'Escape') now.any();
  }

  // Opens a screen. o: { cls, back, backKey, keys, any }. build(box) fills it; add(), row() and go-buttons register what can be chosen.
  function screen(o, build) {
    now = o; items = []; at = -1; frames++; layer.textContent = ''; layer.className = 'cr-layer ' + (o.cls || ''); layer.hidden = false; layer.scrollTop = 0;
    var box = put(layer, 'div', 'cr-box'), first = build(box) || 0; if (typeof first === 'object') first = items.indexOf(first); if (items.length) focus(Math.max(0, first), true);
  }
  function add(e, o) { var it = { el: e, pick: o.pick, step: o.step, see: o.see }; items.push(it); e.addEventListener('focus', function () { var i = items.indexOf(it); if (i >= 0 && i !== at) focus(i); }); return it; }
  function button(box, label, pick, cls) { var b = put(box, 'button', 'cr-go ' + (cls || ''), label); b.type = 'button'; var f = function () { snd('select'); pick(); }; b.addEventListener('click', f); return add(b, { pick: f }); }
  // r: { label, value(), step(d) } or { label, level(), set(0..10) }
  function row(box, r) {
    var b = put(box, 'button', 'cr-row'), v, bar, it; b.type = 'button'; put(b, 'span', 'k', r.label); put(b, 'span', 'a', '◀'); v = put(b, 'span', 'v'); put(b, 'span', 'a', '▶');
    if (r.level) { bar = put(v, 'input', 'cr-slide'); bar.type = 'range'; bar.min = 0; bar.max = 10; bar.step = 1; bar.tabIndex = -1; bar.value = r.level(); bar.setAttribute('aria-label', r.label); bar.addEventListener('input', function () { r.set(+bar.value); }); bar.addEventListener('click', function (e) { e.stopPropagation(); focus(items.indexOf(it), true); }); } else v.textContent = r.value();
    function step(d) { if (r.level) { r.set(Math.max(0, Math.min(10, r.level() + d))); bar.value = r.level(); return; } r.step(d); v.textContent = r.value(); snd('move'); }
    b.addEventListener('click', function (e) { focus(items.indexOf(it), true); step(e.clientX && e.clientX < v.getBoundingClientRect().left ? -1 : 1); });
    it = add(b, { step: step, pick: function () { step(1); } }); it.redraw = function () { if (!r.level) v.textContent = r.value(); }; return it;
  }

  // A plain list. o: { kicker, title, lines, rows, back … }
  function menu(o) {
    screen({ cls: 'cr-plain', back: o.back, backKey: o.backKey, keys: o.keys }, function (box) {
      var first = 0; if (o.kicker) put(box, 'div', 'cr-kicker', o.kicker); put(box, 'h1', 'cr-title', o.title); (o.lines || []).forEach(function (l) { put(box, 'div', 'cr-line', l); });
      (o.rows || []).forEach(function (r) { var it = r.step || r.level ? row(box, r) : button(box, r.label, r.go, r.main ? 'main' : ''); if (o.at ? r.key === o.at : r.main) first = it; }); return first;
    });
  }
  // A 300 ms wipe with a checkered edge. change() runs while everything is covered, and the wipe waits for it, so slow work hides here.
  var busy = false, cloth = null;
  function wipe(change) {
    if (busy) return; if (root.EFFECTS && EFFECTS.calm()) { change(); return; }
    busy = true; cloth.className = 'cr-wipe in'; // in: 150 ms
    setTimeout(function () { try { change(); } finally { requestAnimationFrame(function () { setTimeout(function () { busy = false; cloth.className = 'cr-wipe out'; setTimeout(function () { if (!busy) cloth.className = 'cr-wipe'; }, 170); }, 0); }); } }, 160);
  }
  function close() { now = null; items = []; frames++; if (layer) { layer.hidden = true; layer.textContent = ''; } }

  // ------------------------------------------------------------------ small pictures
  function star(box, on, cls) { var s = put(box, 'span', 'cr-star' + (on ? ' got' : '') + (cls ? ' ' + cls : ''), '★'); s.setAttribute('aria-hidden', 'true'); return s; }
  function canvas(box, w, h, cls) { var c = put(box, 'canvas', cls), q = Math.min(2, root.devicePixelRatio || 1); c.width = w * q; c.height = h * q; c.setAttribute('aria-hidden', 'true'); var g = c.getContext('2d'); g.scale(q, q); return { el: c, g: g, w: w, h: h, q: q }; }
  // The course of a track, as a road with a kerb and its start line
  function course(p, T, open) {
    var g = p.g, b = T.box, k = Math.min((p.w - 26) / (b[2] - b[0]), (p.h - 26) / (b[3] - b[1])); g.save(); g.translate(p.w / 2, p.h / 2); g.scale(k, k); g.translate(-(b[0] + b[2]) / 2, -(b[1] + b[3]) / 2); g.beginPath(); for (var i = 0; i < T.n; i += 5) g.lineTo(T.x[i], T.y[i]); g.closePath(); g.lineJoin = 'round';
    [['rgba(14,8,26,.45)', 13], [open ? '#fff6e6' : 'rgba(255,246,230,.45)', 9], [open ? '#4a4660' : 'rgba(74,70,96,.6)', 5]].forEach(function (l, i) { g.save(); if (!i) g.translate(3 / k, 3 / k); g.strokeStyle = l[0]; g.lineWidth = l[1] / k; g.stroke(); g.restore(); });
    g.strokeStyle = '#ffd58a'; g.lineWidth = 4 / k; g.beginPath(); g.moveTo(T.x[0] - T.ty[0] * 9 / k, T.y[0] + T.tx[0] * 9 / k); g.lineTo(T.x[0] + T.ty[0] * 9 / k, T.y[0] - T.tx[0] * 9 / k); g.stroke(); g.restore();
  }
  // A car seen from a little to one side, k times its size
  function drawCar(p, look, a, k, dx, dy) {
    var g = p.g, cx = p.w / 2 + dx, cy = p.h / 2 + dy, q = p.q, P = function (x, y, z) { var s = 980 / (980 - z * 2.2); return [p.w / 2 + (cx - p.w / 2 + x * k) * s, p.h / 2 + (cy - p.h / 2 + y * k) * s, k * s]; };
    P.turn = function (c, a, s, x, y) { c.setTransform(Math.cos(a) * s * q, Math.sin(a) * s * q, -Math.sin(a) * s * q, Math.cos(a) * s * q, x * q, y * q); }; P.back = function (c) { c.setTransform(q, 0, 0, q, 0, 0); };
    var s = ART.SHAPE[look.shape], o = P(5, 6, 0); g.globalAlpha = 0.4; g.fillStyle = '#0c0716'; P.turn(g, a, k, o[0], o[1]); g.beginPath(); g.roundRect(-s.l / 2, -s.w / 2, s.l, s.w, 9); g.fill(); P.back(g); g.globalAlpha = 1;
    ART.drawCar(g, { x: 0, y: 0, z: 0, a: a, shape: look.shape, paint: look.paint, livery: look.livery, trim: look.trim }, P, 1);
  }
  // Runs draw(seconds) for every picture until another screen opens
  function animate(draw) { var mine = frames, t0 = performance.now(), calm = root.EFFECTS && EFFECTS.calm(); (function step(t) { if (frames !== mine) return; draw(calm ? 0.6 : Math.max(0, (t || t0) - t0) / 1000); if (!calm) requestAnimationFrame(step); })(t0); }

  // ------------------------------------------------------------------ title
  // o: { fresh, stars, rows: [{ label, note, go, main }], any }
  function title(o) {
    screen({ cls: 'cr-titlescreen', any: o.any }, function (box) {
      var h = put(box, 'h1', 'cr-logo'); h.setAttribute('aria-label', 'Car Racing'); put(h, 'span', '', 'Car'); put(h, 'span', '', 'Racing'); put(box, 'div', 'cr-check'); var first = 0, l = put(box, 'div', 'cr-list');
      o.rows.forEach(function (r) { var it = button(l, r.label, r.go, r.main ? 'main' : ''); if (r.note) put(it.el, 'small', '', r.note); if (r.main) first = it; });
      put(box, 'div', 'cr-foot', o.foot); return first;
    });
  }

  // ------------------------------------------------------------------ choosing a track
  // o: { tracks: [{ T, open, need, stars, place, time, medal }], at, look(id), rows(id): [rows], race, trial, back, stars }
  function tracks(o) {
    screen({ cls: 'cr-tracks', back: o.back, backKey: 'KeyM' }, function (box) {
      var top = put(box, 'div', 'cr-bar'); put(top, 'h1', 'cr-head', 'Choose a track'); var tot = put(top, 'div', 'cr-total'); star(tot, true); put(tot, 'span', '', o.stars + ' of 24');
      var grid = put(box, 'div', 'cr-grid'), panel = put(box, 'div', 'cr-panel'), info = put(panel, 'div', 'cr-info'), acts = put(panel, 'div', 'cr-acts'), chosen = null, cards = [], first = null, goRace = null;
      o.tracks.forEach(function (t) {
        var b = put(grid, 'button', 'cr-card ' + t.T.world + (t.open ? '' : ' shut')); b.type = 'button'; course(canvas(b, 150, 84, 'cr-map'), t.T, t.open); put(b, 'span', 'n', t.T.name); var s = put(b, 'span', 's');
        if (t.open) { t.stars.forEach(function (x) { star(s, x); }); if (t.medal) put(s, 'i', 'cr-medal m' + t.medal); } else { put(s, 'b', '', t.need + ' '); star(s, true); put(s, 'b', '', ' to open'); }
        b.setAttribute('aria-label', t.T.name + (t.open ? ', ' + t.stars.filter(Boolean).length + ' of 3 stars' : ', opens at ' + t.need + ' stars'));
        var see = function () { if (chosen !== t) { chosen = t; cards.forEach(function (c) { c.el.classList.toggle('sel', c === it); }); show(t); } }, pick = function () { see(); if (t.open) { snd('select'); focus(items.indexOf(goRace), true); } else snd('lose'); };
        b.addEventListener('click', function () { focus(items.indexOf(it), true); if (!t.open) snd('lose'); }); b.addEventListener('dblclick', function () { if (t.open) o.race(); }); var it = add(b, { pick: pick, see: see }); it.el = b; cards.push(it); if (t.T.id === o.at) first = it;
      });
      goRace = button(acts, 'Race', function () { if (chosen.open) o.race(); }, 'main'); var goTrial = button(acts, 'Time trial', function () { if (chosen.open) o.trial(); }), extra = o.rows.map(function (r) { return row(acts, r); }); button(acts, 'Back', o.back, 'low');
      function show(t) {
        o.look(t.T.id); info.textContent = ''; put(info, 'h2', '', t.T.name); goRace.el.classList.toggle('off', !t.open); goTrial.el.classList.toggle('off', !t.open); extra.forEach(function (r) { r.redraw(); });
        if (!t.open) { put(info, 'p', '', 'Opens at ' + t.need + ' stars. You have ' + o.stars + '.'); return; }
        put(info, 'p', '', o.rule[t.T.id]); [['Finish in the top three', t.place ? 'best: ' + t.place + (['st', 'nd', 'rd'][t.place - 1] || 'th') : ''], ['Win on Normal or Fierce', ''], ['Gold in the time trial', t.time ? 'best: ' + t.time.toFixed(2) + ' s' : '']].forEach(function (w, i) { var l = put(info, 'div', 'cr-want'); star(l, t.stars[i]); put(l, 'span', '', w[0]); if (w[1]) put(l, 'small', '', w[1]); });
        var m = put(info, 'div', 'cr-medals'); ['Bronze', 'Silver', 'Gold', 'Ace'].forEach(function (n, i) { var x = put(m, 'span', t.medal > i ? 'got' : ''); put(x, 'i', 'cr-medal m' + (i + 1)); put(x, 'b', '', t.T.def.medals[i].toFixed(1)); x.setAttribute('aria-label', n + ' ' + t.T.def.medals[i] + ' seconds'); });
      }
      return first || cards[0];
    });
  }

  // ------------------------------------------------------------------ cups
  // o: { cups: [{ name, tracks: [{T, open}], open, best, going: { race, place } | null, ends: name of the cup this would replace, go }], back, row }
  function cups(o) {
    screen({ cls: 'cr-cups', back: o.back, backKey: 'KeyM' }, function (box) {
      put(box, 'h1', 'cr-head', 'Cups'); put(box, 'p', 'cr-line', 'Four races in a row. 10, 7, 5, 3, 2 and 1 points. Win one for its wheels.'); var two = put(box, 'div', 'cr-pair'), first = null;
      o.cups.forEach(function (c) {
        var b = put(two, 'button', 'cr-cup ' + c.id + (c.open ? '' : ' shut')); b.type = 'button'; put(b, 'h2', '', c.name); var l = put(b, 'span', 'cr-four'); c.tracks.forEach(function (t, i) { var q = put(l, 'span', 'cr-card ' + t.T.world + (t.open ? '' : ' shut') + (c.going && i < c.going.race ? ' done' : '')); course(canvas(q, 118, 66, 'cr-map'), t.T, t.open); put(q, 'span', 'n', t.T.name); });
        put(b, 'b', 'cr-what', c.going ? 'Go on with race ' + (c.going.race + 1) + ' of 4' : c.open ? c.ends ? 'Start (gives up the ' + c.ends + ')' : (c.best ? 'Your best: ' + c.best + (['st', 'nd', 'rd'][c.best - 1] || 'th') : 'Start') : 'Opens when its four tracks are open');
        var pick = function () { if (!c.open) { snd('lose'); return; } snd('select'); c.go(); }, it = add(b, { pick: pick }); b.addEventListener('click', pick); if (!first && c.open || c.going) first = it;
      });
      var low = put(box, 'div', 'cr-list'); row(low, o.row); button(low, 'Back', o.back, 'low'); return first;
    });
  }

  // ------------------------------------------------------------------ garage
  // o: { cars, paints, trims: [{ id, name, open, how, text }], now(): { car, paint, trim }, look(car, paint, trim), choose(kind, id), back, stats }
  function garage(o) {
    screen({ cls: 'cr-garage', back: o.back, backKey: 'KeyM' }, function (box) {
      var stage = put(box, 'div', 'cr-stage'), pic = canvas(stage, 460, 330, 'cr-turn'), name = put(stage, 'h2', ''), say = put(stage, 'p', ''), bars = put(stage, 'div', 'cr-bars'), side = put(box, 'div', 'cr-side'), seen = o.now(), first = null; put(side, 'h1', 'cr-head', 'Garage');
      var meters = Object.keys(o.stats.comet).map(function (k) { var l = put(bars, 'div', ''); put(l, 'span', '', k); return { k: k, i: put(put(l, 'span', 'm'), 'i') }; });
      function section(label, kind, list, face) {
        put(side, 'h3', '', label); var g = put(side, 'div', 'cr-pick ' + kind);
        list.forEach(function (x) { var b = put(g, 'button', 'cr-chip' + (x.open ? '' : ' shut')); b.type = 'button'; b.setAttribute('aria-label', x.name + (x.open ? '' : ', locked. ' + x.how)); face(b, x); var it = add(b, { see: function () { seen = o.now(); seen[kind] = x.id; tell(kind, x); }, pick: function () { focus(items.indexOf(it), true); if (!x.open) { snd('lose'); return; } o.choose(kind, x.id); snd('select'); mark(); tell(kind, x); } }); b.addEventListener('click', it.pick); x.b = b; if (kind === 'car' && x.id === seen.car) first = it; });
      }
      section('Car', 'car', o.cars, function (b, x) { var p = canvas(b, 84, 52); drawCar(p, o.look(x.id, o.now().paint, ''), -0.35, 0.8, 0, 2); put(b, 'span', '', x.name); });
      section('Paint', 'paint', o.paints, function (b, x) { b.style.setProperty('--c', o.look('comet', x.id, '').paint); if (x.id === 'one') put(b, 'span', '', '1.0'); });
      section('Wheels', 'trim', o.trims, function (b, x) { put(b, 'span', '', x.name); });
      button(side, 'Done', o.back, 'main');
      function mark() { var n = o.now(); [['car', o.cars], ['paint', o.paints], ['trim', o.trims]].forEach(function (q) { q[1].forEach(function (x) { x.b.classList.toggle('sel', x.id === n[q[0]]); }); }); }
      function tell(kind, x) { name.textContent = x.name + (kind === 'paint' ? ' paint' : kind === 'trim' ? ' wheels' : ''); say.textContent = x.open ? x.text || (x.id === o.now()[kind] ? 'On your car' : 'Press to use it') : 'Locked. ' + x.how; say.className = x.open ? '' : 'how'; meters.forEach(function (m) { m.i.style.width = o.stats[seen.car][m.k] + '%'; }); }
      mark(); animate(function (t) { var g = pic.g, w = pic.w, h = pic.h, i; g.clearRect(0, 0, w, h); // a turntable with a checkered rim
        var cx = w / 2 - 14, cy = h / 2 + 30; g.fillStyle = 'rgba(8,5,16,.5)'; g.beginPath(); g.ellipse(cx + 12, cy + 16, 172, 128, 0, 0, 7); g.fill(); g.fillStyle = '#2f2948'; g.beginPath(); g.ellipse(cx, cy, 172, 128, 0, 0, 7); g.fill(); for (i = 0; i < 36; i++) { g.strokeStyle = i % 2 ? '#fbf7ee' : '#1b1b26'; g.lineWidth = 13; g.beginPath(); g.ellipse(cx, cy, 163, 120, 0, i / 36 * 6.2832 + t * 0.4, (i + 1) / 36 * 6.2832 + t * 0.4); g.stroke(); } g.fillStyle = '#463d68'; g.beginPath(); g.ellipse(cx, cy, 153, 111, 0, 0, 7); g.fill();
        drawCar(pic, o.look(seen.car, seen.paint, seen.trim), t * 0.4 - 0.5, 2.9, -14, 30); });
      return first;
    });
  }

  // ------------------------------------------------------------------ results
  // o: { kicker, title, medal, lines, table: [{ place, name, paint, note, gained, me }], stars: { had, fresh }, opened: [names], rows, keys, back }
  function result(o) {
    screen({ cls: 'cr-result', back: o.back, backKey: 'KeyM', keys: o.keys }, function (box) {
      var first = 0; put(box, 'div', 'cr-kicker', o.kicker); var h = put(box, 'h1', 'cr-title', o.title); if (o.medal) h.insertBefore(el('i', 'cr-medal big m' + o.medal), h.firstChild);
      (o.lines || []).forEach(function (l) { put(box, 'div', 'cr-line', l); });
      if (o.stars) { var s = put(box, 'div', 'cr-won'); o.stars.now.forEach(function (on, i) { var f = o.stars.fresh.indexOf(i); star(s, on, f >= 0 ? 'fresh' : '').style.animationDelay = (0.25 + f * 0.35) + 's'; if (f >= 0) { var mine = frames; setTimeout(function () { if (mine === frames) snd('star'); }, 300 + f * 350); } }); }
      if (o.opened && o.opened.length) { var u = put(box, 'div', 'cr-opened'); o.opened.forEach(function (n) { put(u, 'span', '', n); }); var m2 = frames; setTimeout(function () { if (m2 === frames) snd('unlock'); }, 700 + (o.stars ? o.stars.fresh.length * 350 : 0)); }
      if (o.table) { var t = put(box, 'table', 'cr-table'); o.table.forEach(function (r) { var l = put(t, 'tr', r.me ? 'me' : ''); put(l, 'td', 'p', r.place); var c = put(l, 'td', 'c'); put(c, 'i', '').style.background = r.paint; put(l, 'td', 'n', r.name); if (r.gained != null) put(l, 'td', 'g', '+' + r.gained); put(l, 'td', 't', r.note); }); }
      var b = put(box, 'div', 'cr-list wide'); o.rows.forEach(function (r) { var it = button(b, r.label, r.go, r.main ? 'main' : ''); if (r.main) first = it; }); return first;
    });
  }

  // Buttons for thumbs. The steering pad follows the finger, so sliding from left to right works without lifting.
  // press(what) is told about every touch, so that the game knows a thumb is driving.
  function touch(press) {
    var box = document.querySelector('.arcade-touch'), pad = el('div', 'cr-steer'), L = el('div', 'cr-t left', '◀'), R = el('div', 'cr-t right', '▶'), right = el('div', 'cr-thumb');
    pad.appendChild(L); pad.appendChild(R); box.appendChild(pad); box.appendChild(right);
    function steer(e) { var r = pad.getBoundingClientRect(), x = e.clientX < r.left + r.width / 2; hold.left = x; hold.right = !x; show(); }
    function show() { L.classList.toggle('down', hold.left); R.classList.toggle('down', hold.right); }
    function hands(node, down, up) {
      node.addEventListener('pointerdown', function (e) { e.preventDefault(); Arcade.sfx._unlock(); try { node.setPointerCapture(e.pointerId); } catch (x) { /* already lifted */ } down(e); });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { node.addEventListener(n, up); });
      node.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    hands(pad, function (e) { steer(e); press('steer'); }, function () { hold.left = hold.right = false; show(); });
    pad.addEventListener('pointermove', function (e) { if (hold.left || hold.right) steer(e); });
    [['boost', 'Boost'], ['brake', 'Brake'], ['drift', 'Drift']].forEach(function (b) {
      var n = el('div', 'cr-t ' + b[0], b[1]); right.appendChild(n);
      hands(n, function () { hold[b[0]] = true; n.classList.add('down'); press(b[0]); }, function () { hold[b[0]] = false; n.classList.remove('down'); });
    });
    var bar = el('div', 'cr-tools');
    [['Restart', '↻', Arcade.restart], ['Pause', '❚❚', Arcade.togglePause]].forEach(function (t) { var n = el('button', 'cr-tool', t[1]); n.type = 'button'; n.setAttribute('aria-label', t[0]); n.addEventListener('click', function () { n.blur(); t[2](); }); bar.appendChild(n); });
    box.appendChild(bar);
  }
  function announce(s) { live.textContent = s; }
  // A gamepad moves through a screen by pressing the matching keys.
  function nav(code) { key({ code: code, preventDefault: function () {}, stopPropagation: function () {} }); }

  root.UI = { hold: hold, touch: touch, announce: announce, nav: nav, init: init, menu: menu, title: title, tracks: tracks, cups: cups, garage: garage, result: result, wipe: wipe, close: close, open: function () { return !!now; } };
})(window);
