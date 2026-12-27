/*
 * ui.js — the menus drawn as page elements over the canvas. Defines the global UI.
 * UI.menu({ kicker, title, lines, rows, back })   rows: { label, value(), step(dir) } or { label, main, go() }
 * While a menu is open it takes every key before the shell can: arrows move and change, Enter or Space chooses, Esc goes back.
 */
(function (root) {
  'use strict';
  var layer = null, now = null, items = [], at = 0;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function init() {
    layer = el('div', 'cr-layer'); layer.hidden = true;
    document.querySelector('.arcade-frame').appendChild(layer);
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
    if (k === 'ArrowDown' || k === 'KeyS') focus(at + 1);
    else if (k === 'ArrowUp' || k === 'KeyW') focus(at - 1);
    else if ((k === 'ArrowLeft' || k === 'KeyA') && it && it.step) it.step(-1);
    else if ((k === 'ArrowRight' || k === 'KeyD') && it && it.step) it.step(1);
    else if ((k === 'Enter' || k === 'Space') && it && !e.repeat) it.pick();
    else if ((k === 'Escape' || k === now.backKey) && now.back && !e.repeat) now.back();
  }

  function menu(o) {
    now = o; items = []; layer.textContent = '';
    var box = el('div', 'cr-box'); layer.appendChild(box);
    if (o.kicker) box.appendChild(el('div', 'cr-kicker', o.kicker));
    box.appendChild(el('h1', 'cr-title', o.title));
    (o.lines || []).forEach(function (l) { box.appendChild(el('div', 'cr-line', l)); });
    (o.rows || []).forEach(function (r, i) {
      var b = el('button', r.step ? 'cr-row' : 'cr-go' + (r.main ? ' main' : '')); b.type = 'button';
      var it = { el: b };
      if (r.step) {
        var v = el('span', 'v', r.value());
        b.appendChild(el('span', 'k', r.label)); b.appendChild(el('span', 'a', '◀')); b.appendChild(v); b.appendChild(el('span', 'a', '▶'));
        it.step = function (d) { r.step(d); v.textContent = r.value(); };
        it.pick = function () { it.step(1); };
        b.addEventListener('click', function (e) { focus(i); it.step(e.clientX && e.clientX < v.getBoundingClientRect().left ? -1 : 1); });
      } else { b.textContent = r.label; it.pick = r.go; b.addEventListener('click', r.go); }
      b.addEventListener('focus', function () { if (at !== i) focus(i); });
      box.appendChild(b); items.push(it);
    });
    layer.hidden = false;
    var first = 0; (o.rows || []).forEach(function (r, i) { if (r.main) first = i; }); if (items.length) focus(first);
  }

  function close() { now = null; items = []; if (layer) { layer.hidden = true; layer.textContent = ''; } }

  root.UI = { init: init, menu: menu, close: close, open: function () { return !!now; } };
})(window);
