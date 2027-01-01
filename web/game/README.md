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
- One rule is not physics: a hand that gets within reach of your boots while you stand on something hurts, and so does the armless man when he reaches you.

Tests: `node game/test.world.mjs gates|boxes|rebuild|waves-20-1-3`, and with `game:preview` running `node game/test.flow.mjs <folder> flow|drop|portrait|small|landscape` and `node game/test.live.mjs <folder> <wave>`.
