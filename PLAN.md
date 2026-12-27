# Car Racing: revamp plan

Repo: `alikonainofficial/Car_Racing` · Live: `https://alikonainofficial.github.io/Car_Racing/` · Storage id: `racing` · Default branch: `master`

This plan replaces the November 2026 `PLAN.md`. It comes with a starter kit: tested driving rules, eight tracks, computer rivals, prototype art for four worlds, music data and tools. Build the game around the kit. Do not start those parts again from zero.

## 1. The game in one paragraph

A top-down arcade racer in a smooth miniature world. Six small cars, eight tracks, four places with their own light, weather and music. Corners are the game: hold a slide through one and it pays you a burst of speed, longer slides pay more, and a slide held too long puts you in the sand. Close calls and tucking in behind a rival fill a boost tank to spend when you choose. A race takes a minute, a time trial lap takes 20 seconds, and one key starts you again.

### Decisions already made

| Topic | Decision |
|---|---|
| View | From above, close to the car, with the camera looking ahead. Tall things lean outward for depth. North stays up |
| Art | Smooth miniature world (not pixel art), drawn entirely in code. No image files in the game |
| Driving | Pure driving: drift, slipstream, near misses, boost pads, ramps. No weapons, no pick-up items |
| Modes | Race against five rivals, Cups, Time Trial with ghosts, and two-player split screen |
| First release | 4 worlds, 2 tracks each: Sunset Coast, Neon City, Snow Pass, Desert Canyon |
| Audio | All music, engines, ambience and effects made with Web Audio. No audio files |
| Tech | Plain static site on GitHub Pages. See section 3 |

### Removed on purpose

- **The old track.** Its square tiles are the reason the map looks dull.
- **The seven 2020 images**, including the "trees" that are skulls on white squares.
- **Flag checkpoints.** Barriers now line the whole road, so a lap cannot be cut and nothing needs checking.

## 2. What is wrong today

| Finding, from playing the live build and driving its code with a script | Fixed by |
|---|---|
| A lap takes about 9.7 s and a full time trial about 30 s, on the only track | 8 tracks with best laps of 18 to 27 s |
| Never lifting the throttle, and hitting six walls, costs only about 0.1 s a lap | Never drifting or braking now costs 13 to 25% |
| Nobody to race alone, and two cars drive through each other | Five rivals, contact, slipstream |
| Cars are 64×32 but collide as a 20 px box, so they overlap walls | Collision shapes that match the car |
| Engine buzz and beeps, no music | Adaptive music, engines, tyres, ambience |
| On a 390 px phone the car is 28×14 px | A portrait view with cars about twice that size |

## 3. Rules for the codebase

1. Static site. No bundler, npm, ES modules, CDN, web fonts or network requests beyond the repo's own files. Plain scripts, one global each.
2. `js/arcade-shell.js` and `css/arcade-shell.css` are shared by seven repos. **Never edit them.** Override with more specific selectors in `css/game.css`, loaded *before* `css/arcade-shell.css`.
3. All text uses the shell's pixel stack: `"Pixelify Sans", "Silkscreen", "Courier New", monospace`. That includes overlay lines and buttons, which the shell sets in a sans font.
4. `js/physics.js` is the only place where driving rules live. The player, rivals, ghosts and tools all call it. If a rule changes, change it there, add a test, and re-run both tools.
5. **Rivals never cheat.** They return the same five inputs as a player and drive the same cars. No extra speed, no teleporting, no speeding up when the player leads.
6. Everything must be original: no real car makes, logos, tracks or tunes, and nothing copied from other games.
7. No new features beyond this plan. Section 13 lists what comes later.

### Shell facts to rely on

- Pass `width` and `height` to `Arcade.init`. The shell keeps them for pointer mapping, so the canvas cannot be resized afterwards.
- The shell owns `R` (restart), `P` and `Esc` (pause), and pauses by itself when the tab is hidden. `onRestart` must do nothing outside a race.
- While an overlay with an action is up, the shell uses `Space` and `Enter` for it. Clear held inputs when a race starts.
- While paused, `update` stops but `draw` keeps running. `update` receives at most 50 ms.
- `Arcade.sfx.context()` returns the AudioContext. The shell's mute only affects its own sounds, so the game's audio must check `Arcade.sfx.isMuted()` itself.
- The shell sets `image-rendering: pixelated` on the canvas. Override it to `auto`: this art is smooth.
- The shell's particles are in canvas coordinates and ignore the camera. Use the game's own. `fx.shake` is capped at 12, `fx.hitstop` at 120 ms.

## 4. The starter kit

| File | State | What to do with it |
|---|---|---|
| `js/tracks.js` | Finished, checked | 8 tracks, geometry, medal times. Use as is |
| `js/physics.js` | Finished, 22 tests | Use as is. Fixed step of 1/120 s |
| `js/driver.js` | Finished, tuned | Racing line, rivals, three difficulties. Use as is |
| `js/score.js` | Music data, bar lengths checked | Play it with a new `js/music.js` |
| `js/art.js` | Prototype: 6 cars as stacked slices | Extend: brake lights, liveries |
| `js/scene.js` | Prototype: 4 worlds, 8 light moods, weather | Extend and speed up |
| `tools/check-tracks.js` | Finished | Run after any track, physics or driver change. `--write` updates medals, `--races` runs the field, `--people` times a stand-in for an ordinary player |
| `tools/test-physics.js` | 22 tests, all passing | Add a test for every rule bug found |
| `tools/preview.html` | Bare playable preview of everything | Compare against it; keep in the repo |
| `docs/look/*.png` | Reference pictures | The visual bar. The game must look at least this good |

### Files after the revamp

```
index.html            css/game.css   css/arcade-shell.css (unchanged)
js/arcade-shell.js (unchanged)
js/tracks.js  js/physics.js  js/driver.js  js/score.js  js/art.js  js/scene.js
js/effects.js  js/ghost.js  js/sound.js  js/music.js  js/progress.js  js/ui.js  js/game.js
tools/lib.js  tools/check-tracks.js  tools/test-physics.js  tools/preview.html
docs/look/*.png  README.md  PLAN.md
```

Delete `js/track.js`, `js/car.js` and the whole `images/` folder. `js/ghost.js` and `js/game.js` are rewritten.

## 5. How driving works

Already implemented in `js/physics.js`. This section explains it.

- **Corners.** Steering fades to 38% at top speed, so a fast car runs wide. You can lift, brake, or drift.
- **Drift.** Hold drift while steering above 42% of top speed. The direction is fixed until release; steering now tightens or widens the slide. The car travels a little slower than it would straight.
- **Drift boost.** Sparks turn blue, orange, then violet as the slide is held. Letting go pays 0.5, 1.05 or 1.8 s of boost. Braking, or a hard hit, loses it.
- **Tank.** Fills from slipstream, passes, near misses and clean drifts. Hold boost to spend it. It needs 20% to start and lasts about 2.4 s when full.
- **Slipstream.** Sitting close behind a car gives up to 5% more speed and fills the tank.
- **Off the road.** Sand, grass and snow are slow, weaken a boost, and stop a drift from charging, so cutting through them never pays. The one exception is marked: packed-dirt shortcuts in the desert.
- **Barriers.** A glancing touch costs little; a head-on hit costs a lot. Nobody can leave the track.
- **Pads** give 0.8 s of boost. **Ramps** throw the car over soft sand if it is fast enough.

Two loopholes were found and closed while building this: boosting along the sand, and circling in a slide to go past top speed. Tests guard both. Be suspicious of any change that makes the check tool's laps suddenly faster.

### Worlds

| | Sunset Coast | Neon City | Snow Pass | Desert Canyon |
|---|---|---|---|---|
| Tracks | Palm Bay (sunset), Lighthouse Point (dusk) | Neon Mile (night), Midnight Market (rain) | Pine Pass (day), Frozen Lake (aurora) | Red Canyon (noon), Old Mine Run (dust storm) |
| Its own rule | **The tide** floods half the road for 3.5 s of every 8 at Lighthouse Point | **Rain and puddles**: slides run longer | **Ice**: hardly any grip | **Ramps** and **shortcuts** |
| Teaches | Drifting | Precision | Smoothness | Boldness |

### Tracks, as measured

"Never drifts" is a perfect driver who holds the throttle and never brakes or slides. "Ordinary player" is the middle of 15 tries by a simulated keyboard player with a 0.2 s reaction time who does drift.

| Track | Length | Best | Never drifts | Ordinary player | Bronze | Silver | Gold | Ace |
|---|---|---|---|---|---|---|---|---|
| Palm Bay | 12,001 | 18.00 | +13% | 19.76 | 23.1 | 20.4 | 19.1 | 18.0 |
| Lighthouse Point | 13,569 | 20.52 | +25% | 26.47 | 26.3 | 23.2 | 21.8 | 20.6 |
| Neon Mile | 12,244 | 18.12 | +20% | 20.70 | 23.2 | 20.5 | 19.3 | 18.2 |
| Midnight Market | 13,494 | 21.64 | +22% | 25.07 | 27.8 | 24.5 | 23.0 | 21.7 |
| Pine Pass | 13,435 | 20.94 | +18% | 24.12 | 26.9 | 23.7 | 22.2 | 21.0 |
| Frozen Lake | 13,781 | 21.36 | +14% | 24.00 | 27.4 | 24.2 | 22.7 | 21.4 |
| Red Canyon | 17,502 | 27.07 | +13% | 29.57 | 34.7 | 30.6 | 28.7 | 27.1 |
| Old Mine Run | 16,855 | 26.44 | +24% | 30.30 | 33.9 | 29.9 | 28.1 | 26.5 |

Gold cannot be won without drifting or braking on any track; the check tool fails if that changes. These are simulated drivers. If real people find a medal unfair, change the multipliers in `check-tracks.js`, run `--write`, and say so in the commit.

### Cars

All six are within 3% of each other over the eight tracks, so the choice is about taste.

| Car | Character | Unlocked by |
|---|---|---|
| Comet | The all-rounder | Start |
| Pebble | Small, grippy, quick away, lower top speed. The kindest to learn on | Start |
| Tango | Long slides that charge faster | 3 stars |
| Falcon | Highest top speed, slow to turn | 6 stars |
| Volt | Electric. Fastest off the line and out of corners | 10 stars |
| Mammoth | Heavy pick-up. Shoves others aside | 14 stars |

### Rivals

| Rival | Drives | Personality |
|---|---|---|
| Nova | Comet | Clean lines, no mistakes. The one to beat |
| Juno | Tango | Slides everything, spends boost early |
| Vex | Falcon | Hides in your slipstream, then pounces |
| Brick | Mammoth | Never drifts. Hard to move |
| Otto | Pebble | Never drifts, never crashes, always there |

*Gentle*: they do not drift, so a player who cannot yet drift can win. *Normal*: Nova, Juno and Vex drift but lift early; Brick and Otto trail. *Fierce*: everybody at the limit, with four cars often finishing within about 3 s.

## 6. How it should feel

The aim is "one more go", built on skill, close finishes and quick restarts.

**First minute.** The title appears over a live race driven by the rivals on Palm Bay. One key and you are on the grid. No tutorial screens. In the first race only, three short prompts appear when needed: "Hold up to go", "Hold Space in a corner to drift", "Let go for a boost". A first race uses Gentle rivals.

**Restart.** `R` restarts at once: under 300 ms in a time trial with a one-second countdown, and a three-second countdown in a race. Never a confirmation, never a load.

**Start boost.** Pressing the throttle in the last 0.35 s before GO gives 0.6 s of boost. Holding it from the beginning gives nothing.

**Camera.** Looks ahead by about 0.4 s of travel, pulls back from 1.0 to 0.8 as speed rises, and pulls back a little more during a boost. Eased, never jerky. Always pass it through `SCENE.clampCam`.

**Feedback follows success.** Drift tiers, near misses, passes, medals and new bests get rich effects. Ordinary driving stays quiet.

| Moment | Effect |
|---|---|
| Drift tier reached | Spark colour changes, a rising note, a small pop |
| Drift boost | Flame, brief zoom-out, speed lines at the edges, "Nice", "Great" or "Perfect" |
| Near miss | A whoosh past the ear, "Near miss!", the tank bar jumps |
| Pass | Position number flips with a tick |
| Wall hit | Sparks, 2–5 px shake by force, scrape sound. No spin-outs |
| Landing | Dust ring, thump, tiny squash |
| Final lap | A banner, and the music steps up |
| Photo finish (under 0.25 s) | 0.6 s of slow motion as the cars cross |

**Losing well.** The result screen names the gap ("0.4 s behind Nova") and the best thing you did (longest drift, near misses). After two losses in a row on a track, offer Gentle rivals as a plain button. No teasing.

**Getting stuck.** After 1.2 s against a wall, or 2 s driving the wrong way, the car is put back on the line facing forward and cannot be hit for one second. A "Wrong way" sign shows first.

**Do not add:** daily streaks, random rewards, countdown offers, fake near-wins, or nagging to return.

## 7. Modes and progress

**Race.** 3 laps, six cars, you start last. Difficulty is a choice on the track screen.

**Time Trial.** One lap from a standing start. Your ghost is your best lap; before you have one, or if you choose, it is the ghost of the next medal you need. Record a medal ghost by running `DRIVER` through `PHYSICS` once when the track loads, then play it back stretched to the medal's time. Live difference to the ghost at 8 points round the lap: green ahead, coral behind.

**Cups.** Four races in a row, points 10, 7, 5, 3, 2, 1. *Sun Cup*: Palm Bay, Neon Mile, Pine Pass, Red Canyon. *Moon Cup*: Lighthouse Point, Midnight Market, Frozen Lake, Old Mine Run. A cup opens when its four tracks are open. Leaving in the middle keeps your place.

**Two players.** Split screen, side by side. Best of three races of 3 laps, with or without four rivals. Everything is open here, even on a first visit.

**Stars.** Three per track, 24 in all, in any order:
1. Finish in the top three (any difficulty).
2. Win on Normal or Fierce.
3. Gold in the time trial.

**Opening tracks.** Both coast tracks and Neon Mile are open from the start. Midnight Market opens at 2 stars, both snow tracks at 4, both desert tracks at 8.

**Garage.** Cars from stars (section 5). Ten paints exist in `ART.PAINT`; four are open at the start and six are earned by feats: a violet drift; five near misses in one race; a win after being last on the final lap; a gold medal; an ace medal; a photo finish. Two trims: gold wheels for the Sun Cup, silver for the Moon Cup. **"1.0" livery** for people who finished a time trial in the old version (`arcade.racing.best` exists): brick red with a small skull on the roof, a nod to the old trees. Paint never changes speed.

## 8. Art direction

Match `docs/look/`. The prototype already sets the method; keep it.

- **Method.** Everything flat is painted once into a ground picture, shadows included. Tall things are drawn every frame, leaning away from the middle of the screen. Cars are stacks of slices.
- **Contrast order.** Cars brightest, then road edges, pads and sparks, then the road, then scenery. The road must be readable at a glance in all eight moods.
- **Nothing hides the road.** Tall things stand far enough back that they never lean over it. Text and the map never cover the player's car.
- **Shape as well as colour.** Pads have arrows, ice has cracks, puddles shine, and rivals differ in car shape as well as paint.

Work to add to the prototype:

1. **Speed first** (see below).
2. **Cars:** brake lights, front wheels that turn, body roll of 1–2 px in corners, a squash on landing, headlights at night, the "1.0" livery and cup trims.
3. **Coast:** foam that breathes along the shore, sailing boats, gulls with shadows, beach huts, a pier; the lighthouse beam sweeping the road at Lighthouse Point.
4. **City:** an elevated train that passes now and then, animated signs in an invented script, steam from grates, reflections of lamps and cars on the wet road in Midnight Market, umbrellas and market stalls.
5. **Snow:** smoke from chimneys, a ski lift, animal tracks, snow thrown up by tyres, the aurora as slow bands of light at Frozen Lake, cracks and trapped bubbles in the ice.
6. **Desert:** rock arches beside the road, tumbleweed, mine carts and timber frames in Old Mine Run, heat shimmer, dust trails that hang in the air, a hawk's shadow.
7. **Crowds** at the start and at one great corner per track: small bobbing figures with flags that wave as cars pass.
8. **Start gantry** with lights that count down.
9. **Screens:** title, track choice, garage and results are drawn over a live scene in the same style, not as plain web forms. The garage shows the car turning slowly.
10. **Moving between screens:** a 300 ms wipe made of a checkered edge.

**Speed budget.** 8 ms per frame on an ordinary laptop, 14 ms on a mid-range phone, 12 ms for split screen. In a headless browser with no graphics card, the prototype takes about 18 to 24 ms a frame at 1280×720, so this needs real work:
- Cut the ground picture into tiles of 1024 px and draw only those in view. Keep the total under 16 million pixels, which is close to the limit on iPhones.
- Draw each tree, bush and rock once into a small picture per type and lean step, then stamp it.
- Keep the light map at quarter size, and cache pools that do not move.
- Bake tyre marks into a layer over the ground instead of redrawing them.
- If the average over 60 frames passes 14 ms, lower the detail automatically: halve weather and puffs, then drop glows.

**Reduced motion:** no shake, no slow motion, no speed lines, a fixed zoom of 0.9, plain cuts instead of wipes. Flashes never repeat more than 3 times a second.

## 9. Audio direction

### Engine (`js/sound.js`, `js/music.js`)

- Own gains for music, engines, effects and ambience, into one compressor, into the destination. Start on the first key or pointer press.
- Follow the shell's mute by checking `Arcade.sfx.isMuted()` in `draw`, with a 100 ms ramp.
- A look-ahead scheduler: a 25 ms timer schedules notes 120 ms ahead on `currentTime`. Never schedule from `requestAnimationFrame`.
- Fade music to 35% while paused and to silence when the tab is hidden.

### Music (`js/score.js` has the notes)

| Tune | Key, tempo | Character |
|---|---|---|
| Garage (menus) | A minor, 92 | Warm pad, soft kick, muted pluck |
| Coast | E major, 118 | Bright synthwave: saw lead, bouncing octave bass, gated snare |
| City | F# minor, 128 | Dark pulsing bass, glassy arpeggio, hard kick |
| Snow | D major, 112 | Bells, plucked strings, light breakbeat, wide reverb |
| Desert | E Phrygian dominant, 122 | Twanging lead, tom-heavy drums, drone, handclaps |

Layers join and leave on bar lines, always in time:

| Layer | Plays when |
|---|---|
| Bass, kick and hat | Always |
| Arpeggio | You are at racing speed |
| Snare and pad | From the second lap, or within 1 s of a rival |
| Lead | You are in the top three, or ahead of the ghost. It rests every third loop |
| Riser and extra percussion | Final lap, when the tempo also rises by the tune's `final` value |

Drifting closes a low-pass filter on the music slightly; the boost opens it with a sweep. A win resolves to the home chord with a flourish. The second track of each world uses the same tune with a different lead sound and half the drums in the first loop, so it does not feel like a repeat.

### Engines, tyres and the rest

- **Engines.** Two detuned oscillators and filtered noise, five simulated gears so the pitch climbs and drops. Each car has its own character: Mammoth low and rough, Falcon high, **Volt a rising electric whine with no gear changes.** Rivals are quieter, panned by position, with a little Doppler as they pass.
- **Tyres.** A squeal that follows the slide angle; a dull version for snow, a hiss for sand and wet road.
- **Effects.** Countdown, GO, drift tiers 1–3, boost, pad, near miss, pass, bump (by force), wall scrape, jump wind, landing, splash, ice crackle, lap, final lap, medal (four sizes), star, unlock, menu move and select. Vary pitch by ±4%.
- **Ambience.** Coast: surf and gulls. City: rain, distant traffic, a train. Snow: wind, a far dog, creaking ice. Desert: wind, insects, a rattle. The crowd swells near the grandstand and when the player passes for position.

Settings has separate sliders for music, engines and effects. Before calling audio finished, render each tune and a 10-second race mix through `OfflineAudioContext` and confirm that the peak stays below 0.95 and no layer is silent. Then ask the owner to listen: taste cannot be tested by a script.

## 10. Screens, controls and saved data

**Layout.** The game overrides the shell's 960 px limit: `.arcade-stage` grows to fit the window at 16:9, up to 1440 px wide. The page takes the world's dark colour. Hide the shell's HUD strip and draw the game's own on the canvas: position and lap top left, time top right, tank bottom centre, map bottom right. Split screen shares one map on the divider. Everything must fit a 1280×800 window without scrolling.

**Phones.** Landscape uses the same view. Portrait with a coarse pointer starts with a 720×960 view so the car stays large. If the orientation changes between races, save and reload; during a race, pause first.

| Action | One player | Player 1 | Player 2 | Touch | Gamepad |
|---|---|---|---|---|---|
| Go, brake | Up, Down or W, S | W, S | Up, Down | Automatic; small brake button | Right, left trigger |
| Steer | Left, Right or A, D | A, D | Left, Right | Two large buttons under the left thumb | Left stick or d-pad |
| Drift | Space or `/` | Space | `/` or Numpad 0 | Large button under the right thumb | A |
| Boost | E or `.` | E | `.` or Enter | Button above drift | X |
| Restart, pause | R, P or Esc | R, P or Esc | | Buttons | Back, Start |

Never bind Shift, Ctrl, Alt or Meta: five presses of Shift open a Windows prompt, and Ctrl+W closes the tab. Smooth key steering as the preview does (rate 14 per second). Many keyboards drop keys when six are held, so two-player shows "Gamepads work too". Menus work by keyboard alone with visible focus. Announce results in an `aria-live` region.

**Settings:** three volumes, difficulty, screen shake, steering help (off by default: pulls gently towards the racing line; medals still count, described plainly), and swap sides for touch.

**Saved data** through `Arcade.store`:

| Key | Value |
|---|---|
| `arcade.racing.save2` | `{ v: 2, tracks: { "coast-1": { stars: [true, false, false], place, time } }, feats: [], cups: {}, car, paint, trim, level, settings: {} }` |
| `arcade.racing.cup` | A cup in progress: `{ id, race, points }` |
| `arcade.racing.lap.<track>` | Best lap: `{ time, car, paint, hz: 20, samples: [x, y, a, …], splits: [8 numbers] }`, integers as in the old ghost |
| `arcade.racing.plays` | Races and time trials finished |

Leave the old `best`, `bestLap`, `bestSplits`, `ghost` and `mode` keys untouched. Damaged or missing data must never stop the game from loading.

**Sharing.** The result screen has a Copy button:

```
🏎️ Car Racing · Neon Mile · 1st of 6 (Fierce) · best lap 18.9 s
🏎️ Car Racing · Palm Bay · 19.04 s · 🥇 gold
```

## 11. Code structure

- **`game.js`** owns the state machine (title, tracks, garage, countdown, race, result, cup table) and the loop. It adds `dt` to an accumulator and runs `PHYSICS.step` for every car, then `PHYSICS.interact`, in fixed steps of `PHYSICS.DT`. It draws positions blended between the last two steps, so 60, 90 and 144 Hz screens all look smooth.
- **`c.events`** says what happened in a step. `effects.js` and `sound.js` listen to events; they never decide rules. `step` clears the list, and `interact` adds to it afterwards.
- **`scene.js`** draws a state. It never changes one. `SCENE.draw` takes a view rectangle, so split screen is two calls.
- **`progress.js`** owns saves, stars and unlocks. **`ui.js`** owns DOM menus, touch buttons and announcements.
- Race time starts at GO; pass it to `step`, because the tide depends on it. Weather and scenery movement may use the drawing clock.
- A finished car keeps driving under `DRIVER` with `ghost` set, so it does not block others.
- Start positions: a time trial starts from `PHYSICS.spawn(T, spec, -0.004, 0)`; the six-car grid formula is in `race()` in `tools/lib.js`. Medal times depend on both.
- `DRIVER.line(T)` takes a moment the first time. Build the line and the ground behind the wipe, or while the player is in a menu.
- Expose `window.CarRacing.debug()`, `goto(track, mode)` and `auto(true)` (the driver takes the wheel) for testing.

## 12. Build order

Work on branch `revamp`. One commit per step, message `Step N: …`. After each step, run both tools, play the changed part in a real browser at 1280×800 and 390×844, and check the console for errors.

**Step 1: Foundations.** Add the kit. New `index.html` and `css/game.css`. Race on any track with the prototype art, fixed-step loop, blended drawing, camera, HUD. Delete the old files.
*Done when:* with `auto(true)`, all 8 tracks finish a 3-lap race with six cars, and lap times match the check tool to 0.05 s in a time trial.

**Step 2: Racing properly.** Countdown and start boost, positions, laps, finish order, wrong way, unsticking, pause, instant restart, touch and gamepad controls.
*Done when:* `R` returns control in under 300 ms in a time trial, and a race can be won by touch alone.

**Step 3: Time trial.** Ghost recording and playback, medal ghosts, differences, medals.
*Done when:* a medal ghost crosses the line within 0.05 s of its medal time on every track, and the player's ghost survives a reload.

**Step 4: Art.** Speed work first, then the list in section 8.
*Done when:* every track matches or beats its picture in `docs/look/`, inside the speed budget. **Stop and show the owner before going on.**

**Step 5: Effects and feel.** `effects.js`, everything in the section 6 table, reduced motion.
*Done when:* each event in the table can be triggered on demand and seen, and none hides the road.

**Step 6: Two players.** Split screen, both key sets, gamepads, best of three.
*Done when:* both cars can accelerate, steer and drift at the same time, inside the split-screen budget.

**Step 7: Sound.** Engines, tyres, effects, ambience, adaptive music, mixing, sliders.
*Done when:* the offline render checks pass, mute silences everything, and layers change only on bar lines. **Stop and ask the owner to listen before going on.**

**Step 8: Progress.** Title, track choice, garage, stars, unlocks, cups, results, sharing, saves, the "1.0" livery.
*Done when:* a fresh player can reach the desert without needing any single star, a cup survives a reload, and corrupted save data still loads the title.

**Step 9: Polish and ship.** First-minute prompts, wipes, keyboard-only pass, phone pass, README rewrite (modes, controls, tools, saved data), new page title and description, screenshots in `docs/screenshots/`.
*Done when:* the full checklist below passes.

### Final checklist

- [ ] `node tools/test-physics.js` and `node tools/check-tracks.js --races` both exit 0
- [ ] All 8 tracks raced and time-trialled in a browser, at all three difficulties
- [ ] `arcade-shell.js` and `arcade-shell.css` are byte-for-byte unchanged
- [ ] No image or audio files are loaded, and no request leaves the site
- [ ] No console errors on desktop or phone size
- [ ] The road is readable at speed in all eight moods, including Midnight Market
- [ ] Mute, sliders, pause and tab switching all behave
- [ ] Playable by keyboard alone, by touch alone and by gamepad alone
- [ ] Speed budget met on Midnight Market, in split screen and on a phone-sized view
- [ ] All text uses the pixel stack
- [ ] Old saved data does not break the new game, and unlocks the "1.0" livery

## 13. Later, not now

- **Reverse and mirror** versions of all eight tracks.
- **More worlds:** harbour, volcano, orbital station. Each needs one new rule.
- **Ghosts by link:** a friend's lap packed into a web address, with no server.
- **Track editor** with shareable codes. `tracks.js` already stores a track as a few points.
- **A camera that turns with the car**, as a setting.
- **Portfolio card:** replace `src/assets/arcade/carracing.png` and the line "Race a friend, head to head." in the portfolio repo once this ships.

## 14. Why this design: the research behind it

| Finding | What it led to |
|---|---|
| Reviewers credit Trackmania's instant restart for its "one more go" pull. [GameWatcher](https://www.gamewatcher.com/trackmania-turbo/review), [God is a Geek](https://godisageek.com/reviews/trackmania-review/) | `R` in under 300 ms, one-lap time trials |
| PolyTrack, a browser time-trial racer built on ghosts and quick restarts, has over 590,000 votes on one portal. [CrazyGames](https://www.crazygames.com/cn/game/polytrack) | Medal ghosts, live differences |
| In Mario Kart, a longer drift earns a longer boost. [Kotaku](https://kotaku.com/everything-you-didn-t-know-about-drifting-in-mario-kart-1819196173) | Three drift tiers |
| Burnout rewarded reckless driving with boost. [Traxion](https://traxion.gg/?p=106478) | The tank: near misses, slipstream, passes |
| Balancing help improved races for experts and novices in one study, but critics say hidden catch-up devalues good driving. [Cechanowicz et al. 2014](https://unpaywall.org/10.1145%2F2658537.2658701), [Cheat Code Central](https://www.cheatcc.com/articles/why-mario-kart-s-rubber-band-ai-feels-rigged-not-just-hard/) | Slipstream and chosen difficulty; no cheating rivals |
| Micro Machines stood out for giving each track its own environment. [AutoGuide](https://cdn-fastly.autoguide.com/auto/featured-articles/video-game-throwback-micro-machines-revolutionary-simplicity-44628184) | Eight moods, one rule per world |
| Out Run's designer stressed wide roads, scenery and a choice of music. [Wikipedia](https://en.wikipedia.org/wiki/Out_Run) | Wide roads, a tune per world |
| In a 1,699-person experiment, feedback tied to success raised motivation, while louder feedback alone lowered it. [Kao et al. 2024](https://publikationen.bibliothek.kit.edu/1000171104/152952099) | Rich effects only for achievements |
| Feeling capable, free and connected each predicted enjoyment and future play. [Ryan, Rigby and Przybylski 2006](https://www.rochester.edu/warner/lida/wp-content/uploads/2022/11/02bfe513dd59366750000000.pdf) | Medals, stars in any order, split screen, sharing |
| A wider view and a higher camera raise perceived speed; strong motion blur lowers it. [Holm et al. 2017](https://eudl.eu/pdf/10.1007/978-3-319-55834-9_14) | The camera pulls back with speed; no blur |
| Motion blur did not change enjoyment in another racing study. [Sharan et al. 2013](https://people.csail.mit.edu/lavanya/motionblur.html) | Frame time spent on scenery instead |
| A top-down racer's team limited camera turns and zooms because they confuse players. [Game Developer](https://gamedeveloper.com/game-platforms/let-s-talk-about-top-down-view-camera-system-for-a-racing-game) | North stays up; gentle zoom only |
