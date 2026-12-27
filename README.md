# Car Racing

A top-down arcade racer for the browser. Hold a drift, let go for a boost, and chase your own best lap. Plain HTML, CSS and
JavaScript: no build step, no libraries, no image files and no audio files. Every picture is drawn and every sound is made while
you play.

**Play:** https://alikonainofficial.github.io/Car_Racing/

![A drift on Midnight Market in the rain](docs/screenshots/midnight-market.png)

| | |
|---|---|
| ![Title](docs/screenshots/title.png) | ![Palm Bay](docs/screenshots/palm-bay.png) |
| ![Frozen Lake](docs/screenshots/frozen-lake.png) | ![Two players in Red Canyon](docs/screenshots/two-players.png) |
| ![Choosing a track](docs/screenshots/tracks.png) | ![Garage](docs/screenshots/garage.png) |

## Modes

- **Race:** three laps against five rivals, on Gentle, Normal or Fierce. Rivals use the same cars and the same rules as you. They
  are never sped up or slowed down to keep a race close.
- **Time trial:** one lap against a ghost. The ghost is your best lap or, if you like, the next medal: bronze, silver, gold or ace.
- **Cups:** four races in a row for 10, 7, 5, 3, 2 and 1 points. The Sun Cup wins gold wheels, the Moon Cup silver ones. You can
  leave a cup and come back to it later.
- **Two players:** split screen, best of three, with or without four rivals.

Eight tracks in four worlds, and each world has its own rule: a tide that floods the road, rain and puddles, ice, ramps and
shortcuts. Every track has three stars: finish in the top three, win on Normal or Fierce, and take gold in the time trial. Stars
open tracks and cars. No single star is ever required.

## Controls

| | One player | Player 1 | Player 2 | Gamepad |
|---|---|---|---|---|
| Accelerate | `↑` or `W` | `W` | `↑` | right trigger |
| Brake, reverse | `↓` or `S` | `S` | `↓` | left trigger |
| Steer | `←` `→` or `A` `D` | `A` `D` | `←` `→` | left stick or d-pad |
| Drift | `Space` or `/` | `Space` | `/` or numpad `0` | A |
| Boost | `E`, `.` or `Enter` | `E` | `.` or `Enter` | X |

`R` restarts at once, `P` or `Esc` pauses. On a gamepad that is Back and Start. In menus, use the arrow keys, `Enter` and `Esc`.

On a phone the car accelerates by itself. Steer with one thumb; drift, boost and brake with the other. Settings can swap the two.

<img src="docs/screenshots/phone.png" alt="Pine Pass on a phone, with the thumb buttons" width="260">

**Drifting:** hold Drift in a corner. The sparks turn blue, then orange, then violet. The longer you hold, the bigger the boost
when you let go. Drifts, near misses, passes and driving close behind another car all fill the tank for the boost button.

**Settings:** three volume sliders, difficulty, screen shake and steering help. If your system asks for reduced motion, there is no
shake, slow motion, speed lines or wipes.

## Saved data

Everything stays in your browser (`localStorage`). Nothing is sent anywhere.

| Key | What it holds |
|---|---|
| `arcade.racing.save2` | stars, unlocks, cup results, your car, settings |
| `arcade.racing.cup` | the cup you are in the middle of |
| `arcade.racing.lap.<track>` | your best lap on that track, as a ghost |
| `arcade.racing.plays` | how many races you have finished |

The first version of the game used `best`, `bestLap`, `bestSplits`, `ghost` and `mode`. They are left as they are. If you have an old
best time, the "1.0" paint is waiting in the garage. Clear the site data to start over.

## Files

| File | What it does |
|---|---|
| `js/tracks.js` | the eight tracks: shape, surfaces, medals |
| `js/physics.js` | how a car moves, drifts, boosts and bumps |
| `js/driver.js` | the racing line, and the rivals |
| `js/art.js`, `js/scene.js` | the cars; the ground, light, weather and everything on it |
| `js/effects.js` | sparks, smoke, speed lines, shake |
| `js/score.js`, `js/music.js`, `js/sound.js` | the tunes, the band that plays them, the engines and effects |
| `js/ghost.js` | recording, replaying and storing laps |
| `js/progress.js` | stars, unlocks, cups, saves |
| `js/ui.js`, `css/game.css` | the screens and the thumb buttons |
| `js/game.js` | the loop, the camera, the modes, what is shown while driving |
| `js/arcade-shell.js`, `css/arcade-shell.css` | the shared arcade cabinet (do not edit here) |

`PLAN.md` is the design, with the reasons for it.

## Tools

These need Node or a browser, and nothing to install:

- `node tools/test-physics.js`: tests of the handling, the rules, ghosts, saves and cups
- `node tools/check-tracks.js --races`: drives every track with every kind of driver, and checks the medal times and the races
- `tools/preview.html`: any track, any place, for looking at the art
- `tools/listen.html`: every tune, layer, engine and sound effect, with a level meter

To run the game itself, open `index.html`, or serve the folder with `python3 -m http.server`.
