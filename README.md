# Deep Count

An original 3D baseball game for phones, computers and VR headsets. Bat and pitch against the computer at Ferrywell Park, enter the home run derby, or take batting practice.

Everything in it is made up for this game: the Saltmarsh League, its four clubs, every player, the ballpark, the art and the sound.

## Play

Open `index.html` from any web server. There is no build step.

| | Phone | Keyboard and mouse | Controller | Headset |
|---|---|---|---|---|
| Aim | Drag | Mouse or arrows | Left stick | Move the bat |
| Swing | Swing, Power | Space, F | A, X | Swing the controller |
| Pick a pitch | Tap it | 1 to 4 | LB, RB | Thumbstick |
| Throw | Throw, then tap on time | Space, Space | A, A | Hold the trigger, throw, let go |
| Runners | Go, Back | R, H | Y, B | Trigger, A or X |
| Tag up on a fly | Back once, again to stay | H once, again to stay | B once, again to stay | A or X once, again to stay |
| Pick one runner | Tap him on the diamond | Tab | LB, RB | Flick a thumbstick |
| Run your fielder | Drag | Arrows or mouse | Left stick | Either thumbstick |
| Dive or jump | Dive | Space or click | RT | Trigger |
| Throw to a base | Hold it, let go in the green | Hold 1 to 4 (4 is home) | Hold B, Y, X, A | Stick toward it, hold the trigger |
| Fresh pitcher | New arm | C | LT | Press a thumbstick in |
| Pause | Pause button | Esc | Start | B or Y |

## How the field works

- While you bat, a pale ball settles on the spot in the strike zone where the pitch will cross. Settings can hide it.
- Arms wear out. The bar under the score shows the pitcher on the mound; a tired arm throws slower, breaks less and misses more. Each team has two relievers. `Match.tank` scales an arm to the length of the game.
- When the other team puts the ball in play you run the fielder yourself (`Play.user`, tuned per level by `HANDS` in `js/match.js`). On a screen time slows and the camera turns from the ball to the field. In a headset the view never moves on its own: time slows, a tall light marks the spot, and a field map floats in front of you.
- Nothing plays for you. With no input there is no swing, your fielder stands still, and whoever has the ball holds it. Your other men cover the bases.
- Your runners (`Play.boss`) run by themselves only when forced. On a loose ball the others step off and watch. `Play.order` sends or brings back one or all of them; nobody tags up or takes an extra base unless you say so. On a fly ball Back is the whole tag up: back to the base, wait, then run when the ball is caught or drops. Pressing it again means Stay, and Go turns the run back on. `tools/test/tagup.mjs` checks it over thousands of fly balls.
- A throw takes its strength from the meter (`throwPower` in `js/match.js`): soft before the green, hard and true in it, and past it the ball gets by the base and stays live. The computer throws without a meter.
- `tools/test/play.mjs` scenarios `bases` and `meter` play set balls with taps and throws; `tools/test/bases.mjs` and `wild.mjs` do it by the hundred with no picture.
- `tools/test/play.mjs` scenario `hands` counts any swing nobody asked for (`HOW`, `BAT`, `FIELD`); `tools/test/swing.mjs` shows what timing and aim are worth.

## Where things are

- `js/title.js`: the game's name, the park and the public link. The name also sits in `index.html` and `manifest.webmanifest`. Never change `SAVE_ID`.
- `js/physics.js`, `js/play.js`, `js/match.js`: the baseball itself, with no graphics in it.
- `js/game.js`: runs a game from first pitch to final out, and the cameras.
- `js/models.js`, `js/skin.js`, `js/paint.js`, `js/anim.js`: the players.
- `js/park.js`: the ballpark and the crowd.
- `js/fx.js`: the light and air. Soft shadows, volumetric fog and floodlight beams, surface noise, bumps and roughness, water light (caustics), the river's mirror and the bloom. `tools/shade.mjs` works out the players' ambient occlusion ahead of time into `assets/shade.json`.
- `js/detail.js`: noise, grass, clay, concrete and leather pictures with their normal maps (made while the game loads), the light image and the color grade.
- `assets/dusk.json`: the HDR light image that lights the park. It was recorded inside this park by `tools/hdri.mjs`; no photo or outside image is used.
- `js/screens.js`, `js/ui.js`: menus and readouts. `js/vr.js`: headset play.
- `game-accounts/`: sign-in, Home Screen steps and the Share button. Sign-in turns on once `firebase-config.js` is filled in; until then progress saves on the device.
- `assets/logo.webp`: the Deep Count badge, cut from its own artwork; the icons and the share picture use the same art.
- `tools/`: scripts that sculpted the models and test the game without a browser.

## Credits and licenses

The code, players, ballpark, sounds and pictures were made for this game. The Deep Count badge is the game's own artwork. These parts come from others, and their license texts are in `licenses/`:

- [three.js](https://threejs.org) r180, MIT license.
- Barlow and Barlow Condensed fonts, SIL Open Font License 1.1.
- Graduate font, SIL Open Font License 1.1.
- Yellowtail font, Apache License 2.0.
