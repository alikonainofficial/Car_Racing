/*
 * check-tracks.js — proves every track is sound and measures it. Run after any change to tracks, physics or drivers.
 *   node tools/check-tracks.js            check everything; exits 1 on any problem
 *   node tools/check-tracks.js --write    also recompute the medal times in js/tracks.js
 *   node tools/check-tracks.js --people   also time a stand-in for an ordinary keyboard player, 15 tries each
 *   node tools/check-tracks.js --races    also run the field on every track at all three difficulties
 */
'use strict';
const fs = require('fs'), path = require('path'), { TRACKS, PHYSICS, DRIVER, lap, race, person } = require('./lib.js');
const MEDAL = { bronze: 1.28, silver: 1.13, gold: 1.06, ace: 1 }, write = process.argv.includes('--write'), races = process.argv.includes('--races');
const bad = [], f2 = v => v.toFixed(2), up = v => Math.ceil(v * 10) / 10;
let src = fs.readFileSync(path.join(__dirname, '../js/tracks.js'), 'utf8');
console.log('track      name               length  tightest  neighbours   best    mash    cost   drifts  walls  medals (bronze silver gold ace)');
for (const def of TRACKS.list) {
  const T = TRACKS.get(def.id), fail = m => bad.push(def.id + ': ' + m);
  let k = 0, gap = Infinity;
  for (let i = 0; i < T.n; i++) k = Math.max(k, Math.abs(T.k[i]));
  for (let i = 0; i < T.n; i += 2) for (let j = i + 2; j < T.n; j += 2) if (Math.min(j - i, T.n - j + i) * T.ds > 900) gap = Math.min(gap, Math.hypot(T.x[i] - T.x[j], T.y[i] - T.y[j]));
  if (1 / k < T.half + 4) fail('a corner is tighter than the road is wide');
  if (gap < 2 * T.wall + 10) fail('two stretches of road are too close: ' + Math.round(gap));
  if (T.len < 11000 || T.len > 19000) fail('length ' + Math.round(T.len));
  for (const z of def.zones) if (z[1] >= z[2] || z[3] >= z[4] || !PHYSICS.SURFACE[z[0]]) fail('bad zone ' + z);
  const best = lap(def.id, 'comet', {}), mash = lap(def.id, 'comet', {}, true), again = lap(def.id, 'comet', {});
  if (best.x !== again.x || best.y !== again.y) fail('the same lap twice gave two results');
  if (!isFinite(best.time)) fail('the driver cannot finish a lap');
  if (def.ramps.length && !best.jumps) fail('nobody takes the jump');
  const medals = [MEDAL.bronze, MEDAL.silver, MEDAL.gold, MEDAL.ace].map(m => up(best.time * m));
  if (mash.time < medals[2]) fail('gold can be won without drifting or braking');
  if (write) src = src.replace(new RegExp("(id: '" + def.id + "'[\\s\\S]*?ramps: \\[.*?\\])(, medals: \\[[^\\]]*\\])? }"), '$1, medals: [' + medals.join(', ') + '] }');
  else if (JSON.stringify(def.medals) !== JSON.stringify(medals)) fail('medals are out of date; run with --write');
  console.log(def.id.padEnd(10), def.name.padEnd(18), String(Math.round(T.len)).padStart(6), String(Math.round(1 / k)).padStart(9), String(Math.round(gap)).padStart(11), f2(best.time).padStart(7), f2(mash.time).padStart(7),
    ('+' + ((mash.time / best.time - 1) * 100).toFixed(0) + '%').padStart(7), String(best.drifts).padStart(8), String(best.walls).padStart(6), ' ', medals.join('  '));
}
if (write) { fs.writeFileSync(path.join(__dirname, '../js/tracks.js'), src); console.log('medals written'); }
console.log('\ncar       ' + TRACKS.list.map(d => d.id.padStart(9)).join('') + '    total');
for (const id of Object.keys(PHYSICS.CARS)) { const t = TRACKS.list.map(d => lap(d.id, id, {}).time); console.log(id.padEnd(10) + t.map(v => f2(v).padStart(9)).join('') + f2(t.reduce((a, b) => a + b)).padStart(9)); if (t.some(v => !isFinite(v))) bad.push(id + ' cannot finish every track'); }
if (process.argv.includes('--people')) for (const def of TRACKS.list) { const row = [false, true].map(drifts => { const t = []; for (let s = 1; s <= 15; s++) t.push(lap(def.id, 'comet', {}, false, 1, person(drifts, s)).time); t.sort((a, b) => a - b); return (drifts ? 'drifting' : 'not drifting') + ': best ' + f2(t[0]) + ', middle ' + f2(t[7]); }); console.log(def.id.padEnd(9), row.join(' | '), '| medals', def.medals.join(' ')); }
if (races) for (const def of TRACKS.list) for (const level of Object.keys(DRIVER.LEVELS)) {
  const r = race(def.id, level); if (r.finish.length < 6) bad.push(def.id + ' ' + level + ': only ' + r.finish.length + ' cars finished');
  console.log(def.id.padEnd(9), level.padEnd(7), r.finish.map(f => f.name + ' ' + f.time.toFixed(1)).join(', '), '| lead changes', r.changes, '| wall hits', r.count.wall || 0);
}
if (bad.length) { console.log('\nPROBLEMS\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('\nAll tracks are sound.');
