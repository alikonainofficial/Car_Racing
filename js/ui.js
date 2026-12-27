/*
 * ui.js — the menus drawn as page elements over the canvas. Defines the global UI.
 * UI.menu({ kicker, title, lines, rows, back })   rows: { label, value(), step(dir) } or { label, main, go() }
 * While a menu is open it takes every key before the shell can: arrows move and change, Enter or Space chooses, Esc goes back.
 */
(function (root) {
  'use strict';
  var layer = null, live = null, now = null, items = [], at = 0;
  var hold = { left: false, right: false, drift: false, boost: false, brake: false }; // what the thumbs are pressing

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function init() {
    layer = el('div', 'cr-layer'); layer.hidden = true;
    document.querySelector('.arcade-frame').appendChild(layer);
    live = el('div', 'cr-live'); live.setAttribute('aria-live', 'polite'); document.body.appendChild(live);
    window.addEventListener('keydown', key, true); // capture phase: runs before the shell's own listener
  }

  function focus(i) { at = (i + items.length) % items.length; items.forEach(function (it, j) { it.el.classList.toggle('on', j === at); }); if (items[at]) items[at].el.focus({ preventScroll: false }); }

  function key(e) {
    if (!now || e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.code, it = items[at];
    if (k === 'Tab') return;
    e.stopPropagation();
    if (/^(Arrow|Space|Enter|Escape)/.test(k)) e.preventDefault();
    Arcade.sfx._unlock();
    if (k === 'ArrowDown' || k === 'KeyS') { focus(at + 1); snd('move'); }
    else if (k === 'ArrowUp' || k === 'KeyW') { focus(at - 1); snd('move'); }
    else if ((k === 'ArrowLeft' || k === 'KeyA') && it && it.step) it.step(-1);
    else if ((k === 'ArrowRight' || k === 'KeyD') && it && it.step) it.step(1);
    else if ((k === 'Enter' || k === 'Space') && it && !e.repeat) it.pick();
    else if (now.keys && now.keys[k] && !e.repeat) now.keys[k]();
    else if ((k === 'Escape' || k === now.backKey) && now.back && !e.repeat) now.back();
  }

  function snd(n) { if (root.SOUND) root.SOUND.fx(n); }

  function menu(o) {
    now = o; items = []; layer.textContent = '';
    var box = el('div', 'cr-box'); layer.appendChild(box);
    if (o.kicker) box.appendChild(el('div', 'cr-kicker', o.kicker));
    box.appendChild(el('h1', 'cr-title', o.title));
    (o.lines || []).forEach(function (l) { box.appendChild(el('div', 'cr-line', l)); });
    (o.rows || []).forEach(function (r, i) {
      var b = el('button', r.step || r.level ? 'cr-row' : 'cr-go' + (r.main ? ' main' : '')); b.type = 'button';
      var it = { el: b };
      if (r.step || r.level) {
        var v = el('span', 'v', r.level ? '' : r.value());
        b.appendChild(el('span', 'k', r.label)); b.appendChild(el('span', 'a', '◀')); b.appendChild(v); b.appendChild(el('span', 'a', '▶'));
        if (r.level) { // a slider: 0..10, by keys, or by dragging
          v.textContent = ''; var bar = el('input', 'cr-slide'); bar.type = 'range'; bar.min = 0; bar.max = 10; bar.step = 1; bar.tabIndex = -1; bar.value = r.level(); bar.setAttribute('aria-label', r.label); v.appendChild(bar);
          bar.addEventListener('input', function () { r.set(+bar.value); }); bar.addEventListener('click', function (e) { e.stopPropagation(); focus(i); });
        }
        it.step = function (d) { if (r.level) { r.set(Math.max(0, Math.min(10, r.level() + d))); bar.value = r.level(); return; } r.step(d); v.textContent = r.value(); snd('move'); };
        it.pick = function () { it.step(1); };
        b.addEventListener('click', function (e) { focus(i); it.step(e.clientX && e.clientX < v.getBoundingClientRect().left ? -1 : 1); });
      } else { b.textContent = r.label; it.pick = function () { snd('select'); r.go(); }; b.addEventListener('click', it.pick); }
      b.addEventListener('focus', function () { if (at !== i) focus(i); });
      box.appendChild(b); items.push(it);
    });
    layer.hidden = false;
    var first = 0; (o.rows || []).forEach(function (r, i) { if (o.at ? r.key === o.at : r.main) first = i; }); if (items.length) focus(first);
  }

  function close() { now = null; items = []; if (layer) { layer.hidden = true; layer.textContent = ''; } }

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
  // A gamepad moves through a menu by pressing the matching keys.
  function nav(code) { key({ code: code, preventDefault: function () {}, stopPropagation: function () {} }); }

  root.UI = { hold: hold, touch: touch, announce: announce, nav: nav, init: init, menu: menu, close: close, open: function () { return !!now; } };
})(window);
