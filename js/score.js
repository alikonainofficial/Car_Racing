/*
 * score.js — the music as data; js/music.js plays it with Web Audio. Defines the global SCORE.
 * Each tune is 8 bars of 4/4. chords: one per bar. bass: 16 sixteenths per bar, r = root, o = octave up, f = fifth, . = rest.
 * arp: order of chord notes in eighths (0 1 2, 3 = root an octave up). lead: "note:beats" per bar, "-" is a rest.
 * drums: 16 sixteenths for kick, snare, hat. final: tempo multiplier for the last lap.
 */
(function (root) {
  root.SCORE = {
    garage: { key: 'A minor', bpm: 92, final: 1, feel: 'late-night garage: warm pad, soft kick, muted pluck',
      chords: ['A2 C3 E3', 'F2 A2 C3', 'C3 E3 G3', 'G2 B2 D3', 'A2 C3 E3', 'F2 A2 C3', 'D3 F3 A3', 'E3 G#3 B3'],
      bass: 'r...r...r...r.o.', arp: '01232101',
      drums: { kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.' },
      lead: ['E4:1.5 A4:0.5 C5:2', 'B4:0.5 A4:0.5 F4:1 A4:2', 'G4:1 E4:1 G4:1 C5:1', 'B4:3 -:1', 'C5:1.5 B4:0.5 A4:1 E4:1', 'F4:1 A4:1 C5:2', 'D5:1 C5:0.5 A4:0.5 F4:2', 'G#4:1 B4:1 E5:2'] },
    coast: { key: 'E major', bpm: 118, final: 1.08, feel: 'sunset synthwave: bright saw lead, bouncing octave bass, gated snare',
      chords: ['E3 G#3 B3', 'C#3 E3 G#3', 'A2 C#3 E3', 'B2 D#3 F#3', 'E3 G#3 B3', 'G#2 B2 D#3', 'A2 C#3 E3', 'B2 D#3 F#3'],
      bass: 'r.o.r.o.r.o.r.of', arp: '02120212',
      drums: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...xx' },
      lead: ['B4:1 E5:1 G#5:1.5 F#5:0.5', 'E5:1.5 C#5:0.5 G#4:2', 'A4:0.5 C#5:0.5 E5:1 F#5:1 E5:1', 'D#5:1 F#5:1 B4:2', 'G#5:1.5 F#5:0.5 E5:1 B4:1', 'D#5:1 B4:1 G#4:2', 'C#5:0.5 E5:0.5 A5:1.5 G#5:0.5 E5:1', 'F#5:3 -:1'] },
    city: { key: 'F# minor', bpm: 128, final: 1.06, feel: 'neon night drive: dark pulsing bass, glassy arp, hard kick, distant pad',
      chords: ['F#2 A2 C#3', 'F#2 A2 C#3', 'D3 F#3 A3', 'E3 G#3 B3', 'F#2 A2 C#3', 'A2 C#3 E3', 'B2 D3 F#3', 'C#3 E#3 G#3'],
      bass: 'rrorrrorrrorrrof', arp: '01230123',
      drums: { kick: 'x...x...x...x.x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx' },
      lead: ['C#5:0.5 F#5:0.5 A5:1 G#5:1 F#5:1', 'E5:0.5 F#5:1.5 C#5:2', 'D5:1 F#5:1 A5:1.5 F#5:0.5', 'G#5:1 E5:1 B4:2', 'C#5:0.5 F#5:0.5 A5:1 C#6:1.5 B5:0.5', 'A5:1 E5:1 C#5:2', 'D5:0.5 F#5:0.5 B5:1.5 A5:0.5 F#5:1', 'E#5:1 G#5:1 C#5:1 -:1'] },
    snow: { key: 'D major', bpm: 112, final: 1.08, feel: 'crisp and airy: bells, plucked strings, light breakbeat, wide reverb',
      chords: ['D3 F#3 A3', 'A2 C#3 E3', 'B2 D3 F#3', 'G2 B2 D3', 'D3 F#3 A3', 'F#2 A2 C#3', 'G2 B2 D3', 'A2 C#3 E3'],
      bass: 'r..r..r.r..r..f.', arp: '02313202',
      drums: { kick: 'x.....x...x.....', snare: '....x.......x..x', hat: 'x.xxx.x.x.xxx.x.' },
      lead: ['A5:0.5 F#5:0.5 D5:1 A4:1 D5:1', 'E5:1.5 C#5:0.5 A4:2', 'F#5:0.5 D5:0.5 B4:1 F#5:1 E5:1', 'D5:1 B4:1 G4:2', 'A5:0.5 F#5:0.5 D5:1 A5:1.5 B5:0.5', 'A5:1 F#5:1 C#5:2', 'B4:0.5 D5:0.5 G5:1.5 F#5:0.5 D5:1', 'E5:3 -:1'] },
    desert: { key: 'E phrygian dominant', bpm: 122, final: 1.07, feel: 'dusty chase: twanging guitar-like lead, tom-heavy drums, droning bass, handclaps',
      chords: ['E3 G#3 B3', 'F3 A3 C4', 'E3 G#3 B3', 'D3 F3 A3', 'E3 G#3 B3', 'F3 A3 C4', 'D3 F3 A3', 'E3 G#3 B3'],
      bass: 'r.rr..r.r.rr..o.', arp: '00120012',
      drums: { kick: 'x..x..x.x..x..x.', snare: '....x.......x.x.', hat: 'x...x...x...x...' },
      lead: ['E5:1 F5:0.5 E5:0.5 D5:0.5 E5:0.5 B4:1', 'C5:1 A4:1 F5:1.5 E5:0.5', 'G#4:0.5 B4:0.5 E5:1 G#5:1 F5:1', 'D5:1 F5:0.5 D5:0.5 A4:2', 'B4:0.5 E5:0.5 G#5:1.5 A5:0.5 G#5:1', 'A5:1 F5:1 C5:2', 'D5:0.5 F5:0.5 A5:1 F5:1 D5:1', 'E5:3 -:1'] }
  };
})(typeof window !== 'undefined' ? window : globalThis);
