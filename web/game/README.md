# Deadweight

First person shooter built on the trained zombies. Live: https://deadweight-green.vercel.app

```sh
npm --prefix web run game:assets    # once: slim copies of the rigs, bodies and controllers (297 MB becomes 21 MB)
npm --prefix web run game           # play while developing, port 5180
npm --prefix web run game:build     # then game:preview, port 4180
```

To publish, copy `game/dist` to a folder outside the repository, then `vercel link --project deadweight` and `vercel deploy --prod` there.

- **Zombies are never animated.** A shot, shove or blast is an impulse on a rigid body (`world.ts`). A wound takes strength out of that limb's motors. The networks do the rest. Bodies are only placed when they enter.
- **The hill is 5 degrees on purpose.** None of the cast trained on slopes: at 7 the older eleven fall constantly, at 11 nobody gets up. Stairs are worse.
- The fifteen terrain zombies come over the rubble. The older eleven and the heavy ones use the clear sides and the flank gates (`waves.ts`).
- **Up to 80 at once, all fully simulated** (about 0.17 ms each per 20 ms step on an M5 Pro). The page measures the machine and sizes the next wave to it; `?crowd=40` sets the ceiling by hand. Further off they are drawn with 9,600 and then 3,000 triangles (`rig.ts`).
- **Runners** (`sprint.ts`): eleven of the cast can run, at 2 to 3 m/s. Trained with `train/hunt/sprint.zsh`, checkpoints `train/runs/keep/sprint_40M.pt` and `sprint_terrain_40M.pt`. Their muscles shorten 1.7 times faster than the body files say, at the same strength, and only while on their feet: at the original 6.5 rad/s hips nobody can run. They do not run over slabs, so a road is kept clear through the rubble.
- Made for a keyboard and mouse. There are no touch controls.
- One rule is not physics: a hand that gets within reach of your boots while you stand on something hurts, and so does the armless man when he reaches you.

Tests: `node game/test.world.mjs gates|boxes|runners|rebuild|waves-20-1-3`, and with `game:preview` running `node game/test.flow.mjs <folder> flow|drop` and `node game/test.live.mjs <folder> <wave>`.
