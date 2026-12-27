/*
 * music.js — plays the tunes in score.js with Web Audio. Defines the global MUSIC.
 * MUSIC.create(ctx, out) returns a player. It works on a live AudioContext and on an OfflineAudioContext alike, because every
 * note is given its time in advance: pump(until) schedules all sixteenths before that moment.
 * Layers (arp, snare, lead, final) are only wishes: the player takes them over on the next bar line, so nothing is ever out of time.
 */
(function (root) {
  'use strict';
  var STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function hz(n) { var m = /^([A-G])(#|b)?(\d)$/.exec(n); return 440 * Math.pow(2, (STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + m[3] * 12 - 57) / 12); }

  // How each tune sounds. lead2 is the lead of the world's second track.
  var KIT = {
    garage: { bass: 'warm', arp: 'muted', lead: 'soft', lead2: 'soft', kick: 0.32, kickHard: 0, snare: 'brush', pad: 0.030, wet: 0.35, gain: 0.95 },
    coast: { bass: 'saw', arp: 'square', lead: 'super', lead2: 'reed', kick: 0.50, kickHard: 0.3, snare: 'gated', pad: 0.026, wet: 0.28, gain: 0.90 },
    city: { bass: 'pulse', arp: 'glass', lead: 'neon', lead2: 'glide', kick: 0.58, kickHard: 1, snare: 'tight', pad: 0.026, wet: 0.24, gain: 0.86 },
    snow: { bass: 'pluck', arp: 'string', lead: 'bell', lead2: 'flute', kick: 0.42, kickHard: 0.1, snare: 'brush', pad: 0.028, wet: 0.55, gain: 1.02 },
    desert: { bass: 'low', arp: 'guitar', lead: 'twang', lead2: 'oud', kick: 0.46, kickHard: 0.2, snare: 'clap', pad: 0.022, wet: 0.26, gain: 0.92, toms: true, drone: true }
  };

  function create(ctx, out) {
    var LOW = 0.70, ARP = 2.0, SNARE = 1.35; // balance between the layers, set by measured loudness
    var tone = ctx.createBiquadFilter(), level = ctx.createGain(), rev = ctx.createConvolver(), revIn = ctx.createGain(), echo = ctx.createDelay(1), back = ctx.createGain(), echoIn = ctx.createGain();
    tone.type = 'lowpass'; tone.frequency.value = 9500; tone.Q.value = 0.6; level.gain.value = 1; tone.connect(level); level.connect(out);
    rev.buffer = room(ctx, 1.9); revIn.connect(rev); rev.connect(tone); echo.delayTime.value = 0.3; back.gain.value = 0.32; echoIn.connect(echo); echo.connect(back); back.connect(echo); echo.connect(tone);
    var noise = hiss(ctx, 1.5), now = null, M = { log: [], filter: tone };

    // ------------------------------------------------------------ one note
    // o: type, f, t, d (length), v (loudness), a (attack), r (release), cut: [from, to] for a closing filter, q, det, wet, eko, slide, vib
    function note(o) {
      var g = ctx.createGain(), t = o.t, end = t + o.d, r = o.r || 0.06, last = g, n = o.det ? 2 : 1, osc = [], i;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v, t + (o.a || 0.004));
      if (o.fall) g.gain.setTargetAtTime(o.v * 0.12, t + (o.a || 0.004), o.fall); g.gain.setTargetAtTime(0, end, r / 3);
      if (o.cut) { var f = ctx.createBiquadFilter(); f.type = o.band ? 'bandpass' : 'lowpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(o.cut[0], t); f.frequency.exponentialRampToValueAtTime(Math.max(40, o.cut[1]), t + (o.cut[2] || o.d)); f.connect(g); last = f; }
      for (i = 0; i < n; i++) { var s = ctx.createOscillator(); s.type = o.type || 'sine'; if (o.slide) { s.frequency.setValueAtTime(o.f * o.slide, t); s.frequency.exponentialRampToValueAtTime(o.f, t + 0.06); } else s.frequency.setValueAtTime(o.f, t); s.detune.value = n > 1 ? (i ? o.det : -o.det) : 0; s.connect(last); osc.push(s); }
      if (o.fm) { var m = ctx.createOscillator(), mg = ctx.createGain(); m.frequency.value = o.f * o.fm[0]; mg.gain.setValueAtTime(o.f * o.fm[1], t); mg.gain.exponentialRampToValueAtTime(1, t + o.fm[2]); m.connect(mg); osc.forEach(function (s) { mg.connect(s.frequency); }); osc.push(m); }
      if (o.vib) { var l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.4; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(o.vib, t + Math.min(0.35, o.d)); l.connect(lg); osc.forEach(function (s) { lg.connect(s.detune); }); osc.push(l); }
      osc.forEach(function (s) { s.start(t); s.stop(end + r * 1.8 + 0.02); }); send(g, o);
    }
    function send(g, o) { g.connect(now.gain); if (o.wet) { var w = ctx.createGain(); w.gain.value = o.wet; g.connect(w); w.connect(now.wet); } if (o.eko) { var e = ctx.createGain(); e.gain.value = o.eko; g.connect(e); e.connect(now.eko); } }
    function puff(o) { // noise through a filter. o: t, d, v, type, f, to, q, hold, wet
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; f.type = o.type || 'highpass'; f.Q.value = o.q || 0.8; f.frequency.setValueAtTime(o.f, o.t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, o.t + o.d);
      g.gain.setValueAtTime(0, o.t); if (o.rise) g.gain.exponentialRampToValueAtTime(o.v, o.t + o.d); else { g.gain.linearRampToValueAtTime(o.v, o.t + 0.002); if (o.hold) g.gain.setValueAtTime(o.v * 0.8, o.t + o.hold); g.gain.exponentialRampToValueAtTime(0.0008, o.t + o.d); }
      if (o.rise) { g.gain.cancelScheduledValues(o.t); g.gain.setValueAtTime(0.001, o.t); g.gain.exponentialRampToValueAtTime(o.v, o.t + o.d); g.gain.linearRampToValueAtTime(0, o.t + o.d + 0.03); }
      s.connect(f); f.connect(g); s.start(o.t, (o.t * 0.37) % 1); s.stop(o.t + o.d + 0.05); send(g, o);
    }
    function drop(t, f0, f1, d, v, wet) { var s = ctx.createOscillator(), g = ctx.createGain(); s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + d * 0.45); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0008, t + d); s.connect(g); s.start(t); s.stop(t + d + 0.02); send(g, { wet: wet }); }

    // ------------------------------------------------------------ instruments
    var DRUM = {
      kick: function (t, k) { drop(t, 120 + k.kickHard * 70, 44, 0.30 - k.kickHard * 0.05, k.kick * 0.80); if (k.kickHard > 0.2) puff({ t: t, d: 0.018, v: 0.10 * k.kickHard, type: 'bandpass', f: 2600 }); },
      hat: function (t, k, open) { puff({ t: t, d: open ? 0.11 : 0.045, v: 0.07, f: 7600 }); },
      snare: function (t, k) {
        if (k.snare === 'gated') { puff({ t: t, d: 0.20, hold: 0.15, v: 0.20 * SNARE, type: 'bandpass', f: 1700, q: 0.5, wet: 0.5 }); drop(t, 230, 160, 0.13, 0.20); }
        else if (k.snare === 'clap') [0, 0.012, 0.026].forEach(function (d, i) { puff({ t: t + d, d: i === 2 ? 0.15 : 0.02, v: 0.24 * SNARE, type: 'bandpass', f: 1250, q: 1.4, wet: 0.4 }); });
        else if (k.snare === 'brush') { puff({ t: t, d: 0.13, v: 0.15 * SNARE, type: 'bandpass', f: 3200, q: 0.5, wet: 0.4 }); drop(t, 210, 170, 0.09, 0.10); }
        else { puff({ t: t, d: 0.14, v: 0.24 * SNARE, type: 'highpass', f: 1500, wet: 0.25 }); drop(t, 250, 170, 0.11, 0.24); }
      },
      tom: function (t, f, v) { drop(t, f * 1.7, f, 0.30, v, 0.2); }
    };
    function bass(k, f, t, d) {
      if (k.bass === 'warm') note({ type: 'triangle', f: f, t: t, d: d * 1.7, v: 0.30 * LOW, a: 0.012, cut: [700, 300], r: 0.12 });
      else if (k.bass === 'saw') note({ type: 'sawtooth', f: f, t: t, d: d * 0.8, v: 0.22 * LOW, cut: [1500, 260, 0.16], q: 3, r: 0.05 });
      else if (k.bass === 'pulse') note({ type: 'sawtooth', f: f, t: t, d: d * 0.7, v: 0.20 * LOW, cut: [1150, 180, 0.13], q: 7, det: 7, r: 0.04 });
      else if (k.bass === 'pluck') note({ type: 'triangle', f: f, t: t, d: d * 1.4, v: 0.32 * LOW, fall: 0.16, r: 0.1 });
      else note({ type: 'sawtooth', f: f, t: t, d: d * 0.9, v: 0.23 * LOW, cut: [850, 200, 0.2], q: 4, slide: 0.94, r: 0.06 });
    }
    function arp(k, f, t, d) {
      var wet = k.wet * 0.6;
      if (k.arp === 'muted') note({ type: 'triangle', f: f, t: t, d: 0.09, v: 0.11 * ARP, cut: [1900, 500], fall: 0.05, wet: wet, eko: 0.25 });
      else if (k.arp === 'square') note({ type: 'square', f: f, t: t, d: d * 0.5, v: 0.050 * ARP, cut: [3600, 900], fall: 0.07, wet: wet, eko: 0.30 });
      else if (k.arp === 'glass') note({ type: 'sine', f: f, t: t, d: 0.20, v: 0.085 * ARP, fm: [3.01, 2.2, 0.12], fall: 0.08, wet: wet, eko: 0.35 });
      else if (k.arp === 'string') { note({ type: 'triangle', f: f, t: t, d: 0.22, v: 0.10 * ARP, fall: 0.07, wet: wet }); note({ type: 'sawtooth', f: f * 2, t: t, d: 0.05, v: 0.028 * ARP, cut: [5200, 1200], wet: wet }); }
      else note({ type: 'sawtooth', f: f, t: t, d: 0.08, v: 0.14 * ARP, band: true, cut: [1500, 800], q: 1.6, wet: wet });
    }
    function lead(k, which, f, t, d) {
      var w = k.wet, l = d * 0.92;
      if (which === 'soft') note({ type: 'triangle', f: f, t: t, d: l, v: 0.105, a: 0.03, r: 0.2, vib: 6, wet: w, eko: 0.2 });
      else if (which === 'super') note({ type: 'sawtooth', f: f, t: t, d: l, v: 0.072, a: 0.012, det: 9, cut: [5200, 2400], r: 0.14, vib: 7, wet: w, eko: 0.28 });
      else if (which === 'reed') note({ type: 'square', f: f, t: t, d: l, v: 0.062, a: 0.02, cut: [2300, 1300], q: 2, r: 0.12, vib: 9, wet: w, eko: 0.3 });
      else if (which === 'neon') note({ type: 'square', f: f, t: t, d: l, v: 0.058, a: 0.008, det: 6, cut: [3800, 1500], q: 3, r: 0.1, vib: 8, wet: w, eko: 0.32 });
      else if (which === 'glide') note({ type: 'sawtooth', f: f, t: t, d: l, v: 0.080, a: 0.02, slide: 0.89, cut: [2800, 1100], q: 4, r: 0.14, vib: 12, wet: w, eko: 0.32 });
      else if (which === 'bell') { note({ type: 'sine', f: f, t: t, d: Math.max(0.5, l), v: 0.125, fm: [3.5, 2.6, 0.35], fall: 0.34, r: 0.4, wet: w, eko: 0.18 }); note({ type: 'sine', f: f * 2, t: t, d: 0.3, v: 0.035, fall: 0.1, wet: w }); }
      else if (which === 'flute') { note({ type: 'sine', f: f, t: t, d: l, v: 0.125, a: 0.05, r: 0.16, vib: 12, wet: w }); note({ type: 'triangle', f: f * 2, t: t, d: l, v: 0.022, a: 0.05, r: 0.12, vib: 12, wet: w }); }
      else if (which === 'twang') { note({ type: 'sawtooth', f: f, t: t, d: Math.min(l, 0.9), v: 0.135, slide: 0.965, cut: [4200, 700, 0.3], q: 3, fall: 0.26, r: 0.14, vib: 10, wet: w, eko: 0.3 }); }
      else { note({ type: 'triangle', f: f, t: t, d: Math.min(l, 0.7), v: 0.15, slide: 0.97, fall: 0.2, r: 0.1, vib: 14, wet: w, eko: 0.2 }); note({ type: 'sawtooth', f: f, t: t, d: 0.10, v: 0.055, cut: [2600, 700], wet: w }); }
    }
    function chord(k, names, t, d, v, a) { names.forEach(function (n) { note({ type: 'sawtooth', f: hz(n), t: t, d: d, v: v, a: a == null ? 0.25 : a, r: 0.5, det: 8, cut: [900, 1500], wet: k.wet }); }); }

    // ------------------------------------------------------------ one sixteenth
    function sixteenth(S, t) {
      var q = S.score, k = S.kit, s = S.i % 16, bar = Math.floor(S.i / 16) % 8, loop = Math.floor(S.i / 128), names, i;
      if (s === 0) { // the only place where layers and tempo may change
        var old = JSON.stringify(S.on); S.on = Object.assign({}, S.wish); S.bpm = q.bpm * (S.on.final ? q.final : 1); echo.delayTime.setValueAtTime(Math.min(0.95, 45 / S.bpm), t);
        if (JSON.stringify(S.on) !== old) M.log.push({ t: t, bar: Math.floor(S.i / 16), step: s, on: S.on });
      }
      var on = S.on, d = 15 / S.bpm, thin = S.second && loop === 0; names = q.chords[bar].split(' ');
      if (on.bass) {
        var b = q.bass[s], f = hz(names[0]) / 2; if (f < 38) f *= 2; if (b !== '.') bass(k, b === 'o' ? f * 2 : b === 'f' ? f * 1.5 : f, t, d);
        if (q.drums.kick[s] === 'x' && (!thin || s % 8 === 0)) DRUM.kick(t, k); if (q.drums.hat[s] === 'x' && (!thin || s % 8 === 4 || s % 4 === 2 && s > 8)) DRUM.hat(t, k, s === 14);
        if (k.drone && s === 0) { note({ type: 'sawtooth', f: hz('E2'), t: t, d: d * 15.5, v: 0.050, a: 0.12, r: 0.3, cut: [320, 420], det: 5 }); note({ type: 'triangle', f: hz('B2'), t: t, d: d * 15.5, v: 0.040, a: 0.2, r: 0.3 }); }
        if (k.toms && !thin && (s === 6 || s === 11 || (bar % 4 === 3 && s > 11))) DRUM.tom(t, s === 6 ? 96 : s === 11 ? 128 : 170 - (s - 12) * 22, 0.20);
      }
      if (on.arp && s % 2 === 0) { i = +q.arp[s / 2]; arp(k, hz(names[i % 3]) * (i === 3 ? 4 : 2), t, d * 2); }
      if (on.snare) { if (q.drums.snare[s] === 'x' && !(thin && s % 8 !== 4)) DRUM.snare(t, k); if (s === 0) chord(k, names, t, d * 15, k.pad); }
      if (on.lead && s === 0 && loop % 3 !== 2) { var at = t; q.lead[bar].split(' ').forEach(function (n) { n = n.split(':'); var len = n[1] * 60 / S.bpm; if (n[0] !== '-') lead(k, S.second ? k.lead2 : k.lead, hz(n[0]), at, len); at += len; }); }
      if (on.final) {
        puff({ t: t, d: 0.03, v: s % 4 === 0 ? 0.05 : 0.026, f: 5200, type: 'bandpass', q: 1 }); if (bar % 4 === 3 && s >= 12) DRUM.tom(t, 210 - (s - 12) * 28, 0.20);
        if (bar === 7 && s === 0) puff({ t: t, d: d * 15.6, v: 0.075, type: 'bandpass', f: 400, to: 5200, q: 2, rise: true, wet: 0.3 }); if (bar === 0 && s === 0) puff({ t: t, d: 1.3, v: 0.12, f: 4200, wet: 0.4 });
      }
      S.i++; S.next = t + d;
    }

    // ------------------------------------------------------------ the player
    // name: a tune in SCORE. o: { second: the world's second track, at: start time, wish: layers from the start }
    M.play = function (name, o) {
      o = o || {}; M.stop(0.5); var t = o.at == null ? ctx.currentTime + 0.06 : o.at, g = ctx.createGain(), w = ctx.createGain(), e = ctx.createGain(); g.gain.value = KIT[name].gain; g.connect(tone); w.connect(revIn); e.connect(echoIn);
      now = { name: name, score: root.SCORE[name], kit: KIT[name], gain: g, wet: w, eko: e, second: !!o.second, i: 0, next: t, on: {}, wish: Object.assign({ bass: true, arp: false, snare: false, lead: false, final: false }, o.wish), bpm: root.SCORE[name].bpm, live: true };
    };
    M.stop = function (fade) { if (!now) return; var t = ctx.currentTime, s = now; [s.gain, s.wet, s.eko].forEach(function (n) { n.gain.setTargetAtTime(0, t, (fade || 0.05) / 4); }); s.live = false; if (ctx.state === 'running') setTimeout(function () { s.gain.disconnect(); s.wet.disconnect(); s.eko.disconnect(); }, (fade || 0.05) * 1000 + 400); now = null; };
    M.want = function (l) { if (now) for (var k in l) now.wish[k] = !!l[k]; };
    M.pump = function (until) { if (!now || !now.live) return; if (ctx.currentTime > now.next + 0.3) now.next = ctx.currentTime + 0.05; /* after a sleep */ while (now && now.live && now.next < until) sixteenth(now, now.next); };
    M.name = function () { return now ? now.name : null; }; M.live = function () { return !!(now && now.live); };
    // Drifting closes the filter a little; the boost sweeps it open.
    M.mood = function (drift, boost, t) { var f = boost ? 17000 : drift ? 4200 : 9500; if (f !== M.f) { M.f = f; tone.frequency.setTargetAtTime(f, t, boost ? 0.10 : 0.18); tone.Q.setTargetAtTime(boost ? 2.2 : 0.6, t, 0.08); } };
    // On the next beat the tune comes home: a run up the chord, then the chord itself.
    M.finish = function (win) {
      if (!now || !now.live) return 0; var S = now, beat = 60 / S.bpm, t = S.next, names = S.score.chords[0].split(' '), k = S.kit; while (S.i % 4) { S.i++; t += beat / 4; } S.live = false;
      if (win) { [0, 1, 2, 3, 4, 5].forEach(function (i) { lead(k, k.lead, hz(names[i % 3]) * (i < 3 ? 2 : 4), t + i * beat / 4, i === 5 ? 1.6 : beat / 4); }); t += beat * 1.25; }
      chord(k, names, t, 1.8, 0.055, 0.02); bass(k, hz(names[0]) / 2 < 38 ? hz(names[0]) : hz(names[0]) / 2, t, 0.9); DRUM.kick(t, k); puff({ t: t, d: 1.5, v: win ? 0.15 : 0.06, f: 4200, wet: 0.5 }); return t + 2.6 - ctx.currentTime;
    };
    M.state = function () { return now && { name: now.name, i: now.i, on: now.on, wish: now.wish, bpm: now.bpm, next: now.next }; };
    return M;
  }

  // White noise with a fixed seed, so that two renders are the same
  function hiss(ctx, s) { var b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * s), ctx.sampleRate), d = b.getChannelData(0), r = 1234567; for (var i = 0; i < d.length; i++) { r = r * 16807 % 2147483647; d[i] = r / 1073741823.5 - 1; } return b; }
  function room(ctx, s) { var b = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * s), ctx.sampleRate); for (var c = 0; c < 2; c++) { var d = b.getChannelData(c), r = 7919 + c * 104729, low = 0; for (var i = 0; i < d.length; i++) { r = r * 16807 % 2147483647; var u = i / d.length, w = (r / 1073741823.5 - 1) * Math.pow(1 - u, 2.6); low += (w - low) * (0.75 - 0.5 * u); d[i] = low * 0.5; } } return b; }

  root.MUSIC = { create: create, hz: hz, hiss: hiss, KIT: KIT };
})(typeof window !== 'undefined' ? window : globalThis);
