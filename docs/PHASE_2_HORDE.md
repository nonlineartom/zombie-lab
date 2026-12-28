# Phase 2 · Horde

This page records the initial eleven-body yard experiments. See [current experiments](PHASE_2_EXPERIMENTS.md) for climbing, close contact, crowd budgets, step-overs and phone clips.

[Grouped chase](http://localhost:4173/horde.html?seed=8&view=track) · [Scattered chase](http://localhost:4173/horde.html?seed=27&scatter=1&view=wide) · [Solo lab](http://localhost:4173/)

The orange player chooses escape directions from local clearance, predicted threats, momentum and recent travel. All eleven zombies pursue from the start. A catch records physical contact and the chase continues.

| Control | Action |
| --- | --- |
| Click a zombie, drag, scroll | Follow, orbit, zoom |
| 1–4 or C | Track, close, player, yard |
| Space | Pause and inspect the previous 12 seconds. Resume returns to live action. |
| T | Full, half or quarter speed |
| I or H | Open measurements and spawn options, or hide the display |
| R or N | Restart the seed or try the next one |
| WASD and Shift | Take over and run. Release movement keys for autopilot. |

## How it works

- `web/src/pack.ts` combines the eleven bodies and a single player in one MuJoCo model. The solver runs at 200 Hz in `horde.worker.ts`. Each zombie's original policy drives its muscles at 50 Hz. No retraining or changes to the motor limits. The player uses an upright physical collider with powered horizontal motion and vertical travel under gravity.
- `arena.ts` defines shared terrain and obstacles for navigation, physics and rendering. Two slopes connect a raised lane 30 cm above the floor. `yard.ts` and `hordeView.ts` render the scene.
- `pursuit.ts` evaluates routes around obstacles and local congestion at 10 Hz. Each zombie selects a steering target for its existing controller. Contact forces determine whether a body can squeeze through, topple, step across or get stuck.
- A contextual bandit updates shared preferences for passing left, pushing through or passing right. Forward progress matters. A new passing side and sector scores 1, a new catch sector scores 3 and a verified step over a new ordered pair scores 8. Repeated discoveries earn no extra bonus. Preferences reset each run. These tests establish that rewards affect decisions. They do not establish a higher catch rate.
- `hordeWorld.ts` tracks support separately from successful crossings. A shin or foot must bear weight on a downed torso for at least four samples, peaking at 25% of the upper zombie's weight or more. The upper zombie must start behind, cross near the centre, advance over 43 cm and pass the lower body's centre of mass while upright. A fall immediately afterwards is possible.

## Evidence

[Full chase](../evidence/horde/first-chase.mp4) · [Teen and crawler](../evidence/horde/scramble.mp4) · [Farmer and stalker](../evidence/horde/farmer-and-stalker.mp4) · [Flanking](../evidence/horde/flank.mp4) · [Player camera](../evidence/horde/pov.mp4)

In 86 grouped runs of 16–17 seconds (seeds 0–85), at least one zombie contacted the player in every run. A zombie reached the raised lane in 84. Three crossings met the support and travel criteria. These are rare physical outcomes. Deliberate, repeatable climbing remains open.

| Seed | Time | Upper body | Lower body | Peak support in body weights |
| --- | --- | --- | --- | --- |
| 7 | 8.66 s | Stalker | Crawler | 1.39 |
| 8 | 4.38 s | Teen | Crawler | 0.43 |
| 81 | 10.72 s | Farmer | Stalker | 0.84 |

The [run logs](../evidence/horde/) also include three two-minute grouped and three one-minute scattered runs. Some pursuers can spend a long time down or pinned. Seeds reproduce starting conditions. Small differences across JS engines can change collisions. For the farmer and flanking clips, the WebGL renderer used snapshots from the Node solver that generated the measurements.

## Rebuild and verify

Run from the project root. Skip preview if the server is already running.

```sh
cd web
npm run build
npm test
npm run test:horde
node tests/horde.mjs 120 7,8,27
SCATTER=1 node tests/horde.mjs 60 7,8,27
npm run preview
```

The horde tests check route clearance, solo and combined sensor and motor parity, reset, terrain traversal, contacts, finite states, solver warnings and crossing fixtures. For offline video, see `web/scripts/film-horde.mjs`.
