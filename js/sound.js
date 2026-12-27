/*
 * sound.js — engines, tyres, effects, ambience and the mixing desk. Defines the global SOUND. js/music.js plays the tunes.
 * SOUND.desk(ctx) builds everything on a live or an offline audio context. SOUND.live() starts the live one after the first key
 * or press. The game calls SOUND.event() when something happens and SOUND.frame() for every picture; nothing here decides a rule.
 */
(function (root) {
  'use strict';
  // Every car has its own voice. f: idle pitch, wave: loudness of the harmonics, rough: how much it lopes, top: brightness
  var ENGINE = {
    comet:   { f: 58, wave: [1, 0.7, 0.55, 0.32, 0.26, 0.16, 0.12, 0.08], rough: 0.10, top: 2300, noise: 0.05, v: 1 },
    pebble:  { f: 76, wave: [1, 0.35, 0.8, 0.2, 0.42, 0.1, 0.22, 0.06], rough: 0.05, top: 2700, noise: 0.03, v: 1.0 },
    tango:   { f: 66, wave: [1, 0.85, 0.3, 0.5, 0.2, 0.28, 0.1, 0.14], rough: 0.16, top: 2500, noise: 0.06, v: 0.95 },
    falcon:  { f: 92, wave: [0.8, 1, 0.75, 0.6, 0.42, 0.3, 0.24, 0.18], rough: 0.03, top: 3900, noise: 0.05, v: 1.12 },
    mammoth: { f: 38, wave: [1, 0.9, 0.8, 0.5, 0.45, 0.3, 0.2, 0.15], rough: 0.42, top: 1300, noise: 0.13, v: 1.08 },
    volt:    { f: 170, wave: [1, 0.05, 0.22, 0.02, 0.06], rough: 0, top: 6000, noise: 0.02, v: 0.60, electric: true }
  };
  var GEARS = [0, 0.20, 0.38, 0.57, 0.77, 1.12];
  var AIR = { coast: { sea: 1, gull: 1 }, city: { street: 1 }, snow: { wind: 1, dog: 1 }, desert: { wind: 0.6, bugs: 1 } };

  function desk(ctx) {
    var D = { ctx: ctx }, out = ctx.createGain(), comp = ctx.createDynamicsCompressor(), trim = ctx.createGain(), noise = root.MUSIC.hiss(ctx, 2);
    comp.threshold.value = -15; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.16; trim.gain.value = 0.60; out.connect(comp); comp.connect(trim); trim.connect(ctx.destination);
    function bus(v) { var g = ctx.createGain(); g.gain.value = v; g.connect(out); return g; }
    var B = { music: bus(1), engines: bus(1), effects: bus(1), ambience: bus(1) }, vol = { music: 0.8, engines: 0.7, effects: 0.9 };
    var duck = ctx.createGain(); duck.connect(B.music); D.music = root.MUSIC.create(ctx, duck); D.out = out; D.bus = B;
    function set(p, v, t, s) { p.setTargetAtTime(v, t, s == null ? 0.03 : s); }

    // ------------------------------------------------------------ building blocks
    function pan(x, to) { if (!ctx.createStereoPanner) return to; var p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, x || 0)); p.connect(to); return p; }
    function wobble() { return 0.96 + Math.random() * 0.08; } // no two sounds quite alike
    function tone(to, o) { // f, to, d, v, type, t, a, det
      var s = ctx.createOscillator(), g = ctx.createGain(), t = o.t, k = o.k || 1; s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f * k, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to * k, t + o.d); if (o.det) s.detune.value = o.det;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v, t + (o.a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0007, t + o.d); s.connect(g); g.connect(to); s.start(t); s.stop(t + o.d + 0.02);
    }
    function wind(to, o) { // filtered noise: f, to, d, v, type, q, t, a
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = o.t, a = o.a || 0.003; s.buffer = noise; s.loop = true; f.type = o.type || 'bandpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(o.f, t); if (o.mid) { f.frequency.exponentialRampToValueAtTime(o.mid, t + o.d * 0.45); f.frequency.exponentialRampToValueAtTime(o.to, t + o.d); } else if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v, t + a); g.gain.exponentialRampToValueAtTime(0.0007, t + o.d); s.connect(f); f.connect(g); g.connect(to); s.start(t, Math.random() * 1.5); s.stop(t + o.d + 0.02);
    }
    function loop(type, f, q, to) { var s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(to); s.start(); return { s: s, f: b.frequency, q: b.Q, g: g.gain, b: b, stop: function () { s.stop(); g.disconnect(); } }; }

    // ------------------------------------------------------------ effects: name, n (size or number), pan -1..1, time
    var FX = {
      countdown: function (o, t, n, k) { tone(o, { f: 440, d: 0.16, v: 0.26, type: 'square', t: t }); tone(o, { f: 220, d: 0.2, v: 0.22, t: t }); },
      go: function (o, t) { [880, 1108, 1320].forEach(function (f, i) { tone(o, { f: f, d: 0.5, v: 0.15, type: i ? 'triangle' : 'square', t: t }); }); wind(o, { f: 900, to: 5000, d: 0.4, v: 0.18, t: t, a: 0.05 }); },
      tier: function (o, t, n, k) { var f = [0, 523, 659, 880][n]; tone(o, { f: f * 0.75, to: f, d: 0.10, v: 0.16, type: 'triangle', t: t, k: k }); tone(o, { f: f, d: 0.24, v: 0.20, type: 'triangle', t: t + 0.07, k: k }); if (n > 1) tone(o, { f: f * 1.5, d: 0.26, v: 0.10, t: t + 0.12, k: k }); if (n > 2) tone(o, { f: f * 2, d: 0.34, v: 0.10, t: t + 0.17, k: k }); },
      boost: function (o, t, n, k) { n = n || 1; wind(o, { f: 300, mid: 2600, to: 700, d: 0.4 + n * 0.14, v: 0.30, q: 0.8, t: t, a: 0.03 }); tone(o, { f: 90, to: 240, d: 0.3 + n * 0.1, v: 0.20, type: 'sawtooth', t: t, a: 0.02, k: k }); tone(o, { f: 70, to: 40, d: 0.22, v: 0.30, t: t }); },
      pad: function (o, t, n, k) { [0, 1, 2].forEach(function (i) { tone(o, { f: 440 * Math.pow(1.5, i), d: 0.12, v: 0.13, type: 'square', t: t + i * 0.045, k: k }); }); wind(o, { f: 800, to: 3800, d: 0.34, v: 0.18, t: t, a: 0.04 }); },
      nearMiss: function (o, t, n, k) { var p = o; if (ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.setValueAtTime(-0.8 * (n || 1), t); p.pan.linearRampToValueAtTime(0.8 * (n || 1), t + 0.3); p.connect(o); } wind(p, { f: 420, mid: 3000, to: 500, d: 0.38, v: 0.42, q: 1.6, t: t, a: 0.09 }); tone(o, { f: 988, d: 0.09, v: 0.09, type: 'triangle', t: t + 0.18, k: k }); tone(o, { f: 1319, d: 0.16, v: 0.09, type: 'triangle', t: t + 0.25, k: k }); },
      pass: function (o, t, n, k) { tone(o, { f: 1250, d: 0.035, v: 0.16, type: 'square', t: t, k: k }); tone(o, { f: 1670, d: 0.06, v: 0.16, type: 'square', t: t + 0.055, k: k }); },
      lose: function (o, t, n, k) { tone(o, { f: 620, d: 0.05, v: 0.10, type: 'triangle', t: t, k: k }); tone(o, { f: 465, d: 0.09, v: 0.10, type: 'triangle', t: t + 0.06, k: k }); },
      bump: function (o, t, n, k) { var h = Math.min(1, (n || 100) / 320); tone(o, { f: 170, to: 60, d: 0.14 + h * 0.08, v: 0.20 + h * 0.28, t: t, k: k }); wind(o, { f: 1500, to: 500, d: 0.08 + h * 0.08, v: 0.12 + h * 0.24, q: 0.7, t: t }); tone(o, { f: 610, d: 0.09, v: 0.03 + h * 0.06, type: 'square', t: t, k: k }); },
      scrape: function (o, t, n, k) { var h = Math.min(1, (n || 100) / 320); wind(o, { f: 2700, to: 1700, d: 0.17 + h * 0.12, v: 0.12 + h * 0.20, q: 2.6, t: t }); [1140, 1730, 2390].forEach(function (f) { tone(o, { f: f, to: f * 0.94, d: 0.12 + h * 0.1, v: 0.018 + h * 0.022, type: 'sawtooth', t: t, k: k }); }); if (h > 0.4) tone(o, { f: 120, to: 48, d: 0.2, v: 0.36 * h, t: t }); },
      jump: function (o, t) { wind(o, { f: 350, mid: 1500, to: 600, d: 0.62, v: 0.24, q: 0.9, t: t, a: 0.16 }); tone(o, { f: 210, to: 460, d: 0.24, v: 0.10, type: 'triangle', t: t }); },
      land: function (o, t, n, k) { tone(o, { f: 130, to: 42, d: 0.26, v: 0.55, t: t, k: k }); wind(o, { f: 700, to: 200, d: 0.24, v: 0.30, type: 'lowpass', t: t }); },
      splash: function (o, t) { wind(o, { f: 3200, to: 700, d: 0.42, v: 0.30, q: 0.5, t: t }); wind(o, { f: 900, to: 300, d: 0.3, v: 0.2, type: 'lowpass', t: t + 0.03 }); },
      ice: function (o, t) { for (var i = 0; i < 9; i++) { var u = t + Math.pow(Math.random(), 1.5) * 0.36; wind(o, { f: 3000 + Math.random() * 5000, d: 0.022 + Math.random() * 0.02, v: 0.14 + Math.random() * 0.14, q: 5, t: u }); } tone(o, { f: 1900, to: 900, d: 0.10, v: 0.06, t: t }); },
      lap: function (o, t) { tone(o, { f: 784, d: 0.16, v: 0.17, type: 'triangle', t: t }); tone(o, { f: 1175, d: 0.34, v: 0.17, type: 'triangle', t: t + 0.11 }); },
      finalLap: function (o, t) { [784, 988, 1175, 1568].forEach(function (f, i) { tone(o, { f: f, d: i === 3 ? 0.6 : 0.13, v: 0.16, type: 'square', t: t + i * 0.1 }); tone(o, { f: f / 2, d: i === 3 ? 0.6 : 0.13, v: 0.12, type: 'triangle', t: t + i * 0.1 }); }); },
      finish: function (o, t) { wind(o, { f: 1200, to: 300, d: 0.7, v: 0.2, t: t, a: 0.02 }); tone(o, { f: 523, d: 0.5, v: 0.14, type: 'triangle', t: t }); tone(o, { f: 784, d: 0.6, v: 0.14, type: 'triangle', t: t + 0.12 }); },
      medal: function (o, t, n) { var run = [523, 659, 784, 1047, 1319, 1568].slice(0, 2 + (n || 1)); run.forEach(function (f, i) { var last = i === run.length - 1; tone(o, { f: f, d: last ? 0.8 + n * 0.15 : 0.16, v: 0.15, type: 'triangle', t: t + i * 0.12 }); tone(o, { f: f * 1.005, d: last ? 0.8 : 0.14, v: 0.05, type: 'sawtooth', t: t + i * 0.12 }); if (last && n > 2) { tone(o, { f: f * 1.25, d: 1, v: 0.10, type: 'triangle', t: t + i * 0.12 }); tone(o, { f: f * 1.5, d: 1.1, v: 0.10, type: 'triangle', t: t + i * 0.12 }); } }); if (n > 3) for (var i = 0; i < 8; i++) tone(o, { f: 2093 * Math.pow(1.122, (i * 5) % 8), d: 0.12, v: 0.05, t: t + 0.9 + i * 0.06 }); },
      star: function (o, t, n, k) { [1047, 1319, 1568, 2093].forEach(function (f, i) { tone(o, { f: f, d: i === 3 ? 0.5 : 0.10, v: 0.13, t: t + i * 0.06, k: k }); tone(o, { f: f * 2, d: 0.08, v: 0.04, t: t + i * 0.06, k: k }); }); },
      unlock: function (o, t) { tone(o, { f: 196, d: 0.10, v: 0.24, type: 'square', t: t }); wind(o, { f: 2400, d: 0.05, v: 0.24, q: 3, t: t }); [392, 494, 587, 784].forEach(function (f, i) { tone(o, { f: f, d: i === 3 ? 0.7 : 0.14, v: 0.15, type: 'triangle', t: t + 0.14 + i * 0.09 }); }); },
      move: function (o, t, n, k) { tone(o, { f: 520, d: 0.05, v: 0.10, type: 'triangle', t: t, k: k }); },
      select: function (o, t, n, k) { tone(o, { f: 520, d: 0.06, v: 0.14, type: 'triangle', t: t, k: k }); tone(o, { f: 780, d: 0.12, v: 0.14, type: 'triangle', t: t + 0.055, k: k }); },
      cheer: function (o, t) { [700, 1050, 1500].forEach(function (f, i) { wind(o, { f: f, to: f * 1.2, d: 1.3, v: 0.16, q: 1.4, t: t + i * 0.02, a: 0.25 }); }); },
      slowmo: function (o, t) { wind(o, { f: 2200, to: 160, d: 0.7, v: 0.30, q: 1.2, t: t, a: 0.03 }); tone(o, { f: 160, to: 45, d: 0.7, v: 0.30, t: t }); },
      gull: function (o, t, n, k) { [0, 0.24, 0.44].forEach(function (d, i) { tone(o, { f: 1500 - i * 90, to: 1050 - i * 60, d: 0.2, v: 0.045, type: 'triangle', t: t + d, k: k, a: 0.03 }); }); },
      dog: function (o, t, n, k) { [0, 0.28].forEach(function (d) { tone(o, { f: 420, to: 230, d: 0.12, v: 0.05, type: 'sawtooth', t: t + d, k: k, a: 0.01 }); wind(o, { f: 800, to: 500, d: 0.10, v: 0.05, q: 2, t: t + d }); }); },
      creak: function (o, t, n, k) { tone(o, { f: 240, to: 95, d: 0.9, v: 0.09, type: 'sawtooth', t: t, k: k, a: 0.2 }); tone(o, { f: 730, to: 380, d: 0.7, v: 0.03, t: t + 0.05, k: k, a: 0.1 }); },
      rattle: function (o, t) { for (var i = 0; i < 16; i++) wind(o, { f: 5200, d: 0.028, v: 0.05 * Math.sin((i + 1) / 17 * Math.PI) + 0.008, q: 2.5, t: t + i * 0.045 }); }
    };
    // How much each effect is lifted, set by measured loudness so that rewards are heard over the music
    var LIFT = { countdown: 1.7, go: 1.5, tier: 2.9, boost: 2.3, pad: 2.4, nearMiss: 3.2, pass: 3.2, lose: 2.8, bump: 1.6, scrape: 1.8, jump: 3.2, land: 1.25, splash: 2.2, ice: 4.5, lap: 2.7, finalLap: 1.3, finish: 2.2, medal: 1.4, star: 2.4, unlock: 1.9, move: 1.8, select: 1.8, cheer: 2.2, slowmo: 1.3, gull: 1.3, dog: 1.2, creak: 1.1, rattle: 1.6 };
    var last = {};
    function fx(name, n, x, t) { t = t == null ? ctx.currentTime + 0.005 : t; if (!FX[name]) return; if (last[name] != null && t - last[name] < 0.045 && t >= last[name]) return; last[name] = t; var air = /gull|dog|creak|rattle|cheer/.test(name); var up = ctx.createGain(); up.gain.value = (LIFT[name] || 1) * (name === 'scrape' && n < 200 ? 2 : name === 'tier' && n < 3 ? 1.25 : 1); up.connect(air ? B.ambience : B.effects); FX[name](pan(x, up), t, n, wobble()); }

    // ------------------------------------------------------------ engines
    function engine(shape, rival) {
      var q = ENGINE[shape], im = new Float32Array(q.wave.length + 1); q.wave.forEach(function (v, i) { im[i + 1] = v; });
      var w = ctx.createPeriodicWave(new Float32Array(im.length), im), a = ctx.createOscillator(), b = ctx.createOscillator(), mix = ctx.createGain(), low = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(), n = loop('bandpass', 400, 0.8, low), bg = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      a.setPeriodicWave(w); if (q.electric) b.type = 'triangle'; else b.setPeriodicWave(w); a.frequency.value = q.f; b.frequency.value = q.f; b.detune.value = 9; bg.gain.value = q.electric ? 0.25 : 0.7; low.type = 'lowpass'; low.frequency.value = 500; low.Q.value = 1; mix.gain.value = 0.30; g.gain.value = 0; lfo.frequency.value = q.f / 2; lg.gain.value = q.rough * 0.30;
      a.connect(mix); b.connect(bg); bg.connect(mix); lfo.connect(lg); lg.connect(mix.gain); mix.connect(low); low.connect(g); g.connect(p); p.connect(B.engines); a.start(); b.start(); lfo.start(); var gear = 0;
      return {
        // r: speed as a share of the top speed. gas 0..1. v: loudness. x: -1..1 left to right. dop: pitch change as it passes
        set: function (t, r, gas, v, x, dop, boost) {
          r = Math.max(0, Math.min(1.35, r)); while (gear < 4 && r > GEARS[gear + 1]) { gear++; shift(t, v); } while (gear > 0 && r < GEARS[gear] - 0.05) gear--;
          var u = Math.max(0, Math.min(1.15, (r - GEARS[gear]) / (GEARS[gear + 1] - GEARS[gear]))), f = q.electric ? q.f * (1 + r * 5.2) : q.f * (gear === 0 ? 0.95 + 1.5 * u : 1.45 + 0.08 * gear + (0.95 + gear * 0.05) * u); f *= (dop || 1) * (boost ? 1.06 : 1);
          set(a.frequency, f, t, 0.035); set(b.frequency, f * (q.electric ? 1.502 : 1), t, 0.035); set(lfo.frequency, f / 2, t, 0.05); set(low.frequency, q.top * (0.22 + 0.5 * gas + 0.3 * Math.min(1, r)) * (boost ? 1.35 : 1), t, 0.05); set(n.f, f * 5, t); set(n.g, q.noise * (0.4 + gas) * (1 + r) * 1.6, t);
          set(g.gain, v * q.v * (0.42 + 0.42 * gas + 0.16 * Math.min(1, r)), t, 0.05); if (p.pan) set(p.pan, Math.max(-1, Math.min(1, x || 0)), t, 0.05); this.pitch = f; this.gear = gear;
        },
        stop: function (t) { set(g.gain, 0, t, 0.04); [a, b, lfo, n.s].forEach(function (s) { s.stop(t + 0.3); }); }
      };
      function shift(t) { if (q.electric) return; mix.gain.cancelScheduledValues(t); mix.gain.setTargetAtTime(0.12, t, 0.012); mix.gain.setTargetAtTime(0.30, t + 0.07, 0.03); if (!rival) wind(B.engines, { f: 900, to: 400, d: 0.05, v: 0.05, t: t }); }
    }

    // ------------------------------------------------------------ tyres: a squeal that follows the slide, or what the ground makes of it
    function tyres(x) { var o = pan(x, B.effects), s = loop('bandpass', 1050, 7, o), h = loop('highpass', 2600, 0.5, o), l = loop('lowpass', 420, 0.7, o); return { set: function (t, slip, speed, ground) {
      var m = Math.min(1, Math.max(0, Math.abs(slip) - 0.10) / 0.45) * Math.min(1, speed / 320), roll = Math.min(1, speed / 500), soft = /snow|ice|grass/.test(ground), hissy = /sand|packed|wet|puddle|tide/.test(ground), dry = !soft && !hissy && ground !== 'air';
      set(s.g, dry ? m * 1.15 : ground === 'wet' ? m * 0.30 : 0, t, 0.04); set(s.f, 880 + m * 420 + speed * 0.25, t, 0.05); set(h.g, (hissy ? 0.012 * roll + m * 0.055 : 0) * (ground === 'packed' ? 0.6 : 1), t, 0.05); set(l.g, soft ? 0.15 * roll + m * 0.62 : /sand|packed/.test(ground) ? 0.20 * roll : 0, t, 0.05); }, stop: function () { s.stop(); h.stop(); l.stop(); } }; }

    // ------------------------------------------------------------ the air of a place
    function air(world, light) {
      var q = AIR[world] || {}, L = [], next = {}, sea = q.sea && loop('lowpass', 520, 0.4, B.ambience), foam = q.sea && loop('bandpass', 1900, 0.5, B.ambience), street = q.street && loop('lowpass', 150, 0.6, B.ambience), rain = light === 'rain' && loop('highpass', 3400, 0.3, B.ambience), wn = q.wind && loop('bandpass', 480, 2.2, B.ambience), rail = q.street && loop('bandpass', 260, 0.9, B.ambience), people = [loop('bandpass', 720, 1.6, B.ambience), loop('bandpass', 1350, 1.8, B.ambience)], bug = null, bg = null;
      [sea, foam, street, rain, wn, rail].concat(people).forEach(function (n) { if (n) L.push(n); });
      if (q.bugs) { bug = ctx.createOscillator(); bg = ctx.createGain(); bug.type = 'triangle'; bug.frequency.value = 4100; bg.gain.value = 0; bug.connect(bg); bg.connect(B.ambience); bug.start(); }
      function now(name, t, lo, hi, n) { if (next[name] == null) next[name] = t + lo * Math.random(); if (t >= next[name]) { next[name] = t + lo + Math.random() * (hi - lo); fx(name, n, Math.random() * 1.6 - 0.8, t); } }
      return {
        // crowd 0..1: how near the grandstand is. train: { near 0..1, x }
        set: function (t, crowd, joy, train) {
          if (sea) { var w = 0.5 + 0.5 * Math.sin(t * 1.02) * Math.sin(t * 0.37 + 1); set(sea.g, 0.10 + 0.13 * w, t, 0.3); set(foam.g, 0.012 + 0.045 * w * w, t, 0.3); now('gull', t, 5, 13); }
          if (street) set(street.g, 0.30 + 0.08 * Math.sin(t * 0.5), t, 0.4); if (rain) set(rain.g, 0.021 + 0.005 * Math.sin(t * 0.9), t, 0.3);
          if (rail) { var clack = 0.6 + 0.4 * Math.sin(t * 34); set(rail.g, train ? train.near * 0.5 * clack : 0, t, 0.02); }
          if (wn) { set(wn.f, 430 + 190 * Math.sin(t * 0.43) + 90 * Math.sin(t * 1.13), t, 0.3); set(wn.g, (light === 'storm' ? 0.30 : 0.15) * q.wind * (0.7 + 0.3 * Math.sin(t * 0.31)), t, 0.4); }
          if (q.dog) { now('dog', t, 14, 30); if (light === 'aurora') now('creak', t, 7, 16); }
          if (bug) { set(bg.gain, light === 'storm' ? 0.001 : 0.009 * Math.max(0, Math.sin(t * 38)) * (0.6 + 0.4 * Math.sin(t * 0.7)), t, 0.004); now('rattle', t, 9, 22); }
          people.forEach(function (n, i) { set(n.g, crowd * (0.07 + 0.12 * joy) * (0.85 + 0.15 * Math.sin(t * (3.1 + i * 1.7))), t, 0.12); });
        },
        stop: function () { L.forEach(function (n) { n.stop(); }); if (bug) { bug.stop(); bg.disconnect(); } }
      };
    }

    // ------------------------------------------------------------ one picture of the game
    var E = [], TY = [], place = null, scene = null, said = {};
    D.scene = function (S, t) { // S: { T, cars, players } — a new race or a new background
      E.forEach(function (e) { e.stop(t); }); TY.forEach(function (y) { y.stop(); }); if (place && (!scene || scene.T !== S.T)) { place.stop(); place = null; }
      E = S.cars.map(function (c) { return engine(c.shape, !c.player); }); TY = S.players.map(function (p, i) { return tyres(S.players.length > 1 ? (i ? 0.5 : -0.5) : 0); }); if (!place) place = air(S.T.world, S.T.light); scene = S; said = {};
    };
    // o: { quiet: the cars make no sound (menus), crowd, joy, train }
    D.frame = function (t, o) {
      if (!scene) return; var S = scene, two = S.players.length > 1, me = S.players;
      S.cars.forEach(function (c, i) {
        var k = me.indexOf(c), gas = c.inp && (c.inp.gas || c.boosting) ? 1 : 0, r = Math.abs(c.f) / c.spec.top, v = 0, x = 0, dop = 1; if (o.rev != null) { r = o.rev * 0.16; gas = o.rev; }
        if (k >= 0) { v = 0.44; x = two ? (k ? 0.45 : -0.45) : 0; } else { var best = 1e9, m = null; me.forEach(function (p) { var d = Math.hypot(c.x - p.x, c.y - p.y); if (d < best) { best = d; m = p; } }); var dx = c.x - m.x, dy = c.y - m.y, away = ((c.vx - m.vx) * dx + (c.vy - m.vy) * dy) / Math.max(40, best); v = 0.21 / (1 + Math.pow(best / 230, 2)); x = dx / 520; dop = Math.max(0.86, Math.min(1.16, 1 - away / 2600)); }
        E[i].set(t, r, gas, o.quiet ? 0 : v, x, dop, c.boosting);
      });
      me.forEach(function (p, i) { TY[i].set(t, o.quiet ? 0 : p.slip, o.quiet ? 0 : p.f, p.surface); var x = two ? (i ? 0.5 : -0.5) : 0;
        if (said[i] !== p.surface && !o.quiet) { if (/puddle|tide/.test(p.surface) && !/puddle|tide/.test(said[i] || '') && p.f > 200) fx('splash', 0, x, t); if (p.surface === 'ice' && said[i] !== 'ice') fx('ice', 0, x, t); said[i] = p.surface; } });
      place.set(t, o.crowd || 0, o.joy || 0, o.train);
    };
    // What happened to a car. side: which ear a player on a split screen gets it in
    D.event = function (c, e, side, t) {
      var x = side || 0, type = e.type;
      if (type === 'spark') fx('tier', e.tier, x, t); else if (type === 'boost') fx('boost', 1, x, t); else if (type === 'pad') fx('pad', 0, x, t); else if (type === 'wall') fx('scrape', e.hit, x, t); else if (type === 'bump') fx('bump', e.hit, x, t); else if (type === 'jump' || type === 'land') fx(type, 0, x, t); 
      else if (type === 'nearMiss') { var s = e.other ? ((e.other.x - c.x) * -Math.sin(c.a) + (e.other.y - c.y) * Math.cos(c.a) > 0 ? 1 : -1) : 1; fx('nearMiss', s, x, t); }
    };
    D.level = function (master, music, t, s) { set(out.gain, master, t, s == null ? 0.033 : s); set(duck.gain, music, t, 0.12); };
    D.volume = function (v, t) { for (var k in v) vol[k] = v[k]; set(B.music.gain, vol.music * 1.0, t, 0.02); set(B.engines.gain, vol.engines, t, 0.02); set(B.effects.gain, vol.effects, t, 0.02); set(B.ambience.gain, vol.effects * 0.9, t, 0.02); };
    D.fx = fx; D.engine = engine; D.tyres = tyres; D.air = air; D.names = Object.keys(FX); D.volume({}, 0); out.gain.value = 1; return D;
  }

  // ------------------------------------------------------------------ the live desk
  var S = { desk: null, timer: 0, home: 0, vol: null, scene: null };
  function live() {
    if (S.desk) return S.desk; var ctx = root.Arcade.sfx.context(); if (!ctx) return null;
    S.desk = desk(ctx); if (S.vol) S.desk.volume(S.vol, ctx.currentTime); if (S.scene) S.desk.scene(S.scene, ctx.currentTime);
    S.timer = setInterval(function () { S.desk.music.pump(ctx.currentTime + 0.12); }, 25); return S.desk;
  }
  // Which layers the race asks for. The player takes them over at the next bar line.
  function layers(G) {
    var p = G.players[0], close = false, near, i; G.players.forEach(function (q) { G.cars.forEach(function (o) { if (o !== q && !o.done && Math.abs(o.dist - q.dist) < Math.max(200, q.f)) close = true; }); });
    var seen = G.mode === 'trial' && G.seen ? Math.hypot(G.seen.x - p.x, G.seen.y - p.y) < Math.max(200, p.f) : false, place = 9; G.players.forEach(function (q) { place = Math.min(place, q.shown.place || 9); });
    return { arp: G.players.some(function (q) { return q.f > 0.62 * q.spec.top; }), snare: p.lap >= 1 || close || seen, lead: G.mode === 'trial' ? !G.gap || G.gap.d <= 0 : place <= 3, final: G.laps > 1 && G.players.some(function (q) { return q.lap >= G.laps - 1; }) };
  }
  // Called for every picture, paused or not. G: the race. o: { paused, hidden, crowd, joy, train }
  function frame(G, o) {
    var D = S.desk; if (!D) return; var ctx = D.ctx, t = ctx.currentTime, M = D.music, want = G.state === 'race' ? G.T.world : 'garage';
    var off = root.Arcade.sfx.isMuted() || o.hidden, quiet = G.state === 'menu' || o.paused;
    D.level(off ? 0 : 1, o.paused ? 0.35 : 1, t);
    if (G.state === 'race' && G.count > 0) { if (M.name() && M.name() !== want) M.stop(0.6); }          // the tune starts on GO
    else if (t > S.home) { var second = want !== 'garage' && /-2$/.test(G.T.id); if (M.name() !== want || S.second !== second || !M.live()) { S.second = second; M.play(want, { second: second, wish: want === 'garage' ? { arp: true, snare: true, lead: true } : {} }); } }
    if (G.state === 'race' && !(G.count > 0)) { M.want(layers(G)); M.mood(G.players[0].drift, G.players[0].boosting, t); } else M.mood(0, 0, t);
    D.frame(t, { quiet: quiet, rev: G.count > 0 && G.state === 'race' ? (G.players[0].gasWas ? 1 : 0.15) : null, crowd: o.crowd, joy: o.joy, train: o.train });
  }
  function scene(G) { S.scene = G; if (S.desk) S.desk.scene(G, S.desk.ctx.currentTime); }
  function event(c, e, side) { if (S.desk) S.desk.event(c, e, side); }
  function fx(name, n, x) { if (S.desk && !root.Arcade.sfx.isMuted()) S.desk.fx(name, n, x); }
  function finish(win) { if (S.desk) S.home = S.desk.ctx.currentTime + Math.max(0.5, S.desk.music.finish(win)); }
  function again() { S.home = 0; }
  if (root.document) root.document.addEventListener('visibilitychange', function () { if (root.document.hidden && S.desk) S.desk.level(0, 1, S.desk.ctx.currentTime); }); // no pictures are drawn in a hidden tab, so frame() can't do it
  function volume(v) { S.vol = Object.assign(S.vol || {}, v); if (S.desk) S.desk.volume(S.vol, S.desk.ctx.currentTime); }

  root.SOUND = { desk: desk, ENGINE: ENGINE, live: live, frame: frame, scene: scene, event: event, fx: fx, finish: finish, again: again, volume: volume, layers: layers, state: S };
})(typeof window !== 'undefined' ? window : globalThis);
