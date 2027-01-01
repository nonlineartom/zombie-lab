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
- **The horde slider goes to 3,000, in real time.** As many as the machine carries have real bodies (about 740 on an M5 Pro, `bodies()` in `main.ts`), one MuJoCo world and one core to each company (`herd.ts`); companies feel each other through a soft push, not true contact. The rest are the far crowd (`echo.ts`): each repeats a stretch of walking that its own kind did with its own network and body when the page loaded (`walks.ts`), seldom redrawn, and cannot fall. Whoever comes within 17 m, is shot, or is near a grenade gets a real body in the middle of his step, with the pose, speeds and last request of his network; someone far off gives one up. So not everything you see is simulated, and the slider says so. On small machines only some are in sight at once and the rest come in behind as others fall.
- **They move as packs.** They start in separate groups (`packs` in `waves.ts`) and `mind.ts` lets the lab's trained nets choose where each wants to go and how hard: sight of about 20 m and word of mouth (`swarmFlock`), the pack net that hangs back and surges (`packWeights`), the 19 wild temperaments, shared by a pack, and the flanking net. Shots and the horn are heard. These are added rules, not learned: packs hang back while the way into the yard is packed, and always drift towards it. `test.packs.mjs` maps them from above.
- **Holding real time.** Physics is about 80% of the cost and the networks about 9%, so the networks stay at 50 Hz: halving them saved 2% and made a quarter more of them fall. Instead companies are about 28 strong, over every spare core, and a core that passes 16.5 ms of its 20 takes two physics steps a tick instead of four until it has room again (`World.govern`). Walking into 450 went from 10.6 to 5.4 ms on the slowest core (M6 mini), and holds 100% at 60 fps on the M5 Pro; 1,000 holds 88 to 100%, more than that is the far crowd's business.
- **Never give a body a friction of zero.** In a pyramidal cone that is an almost infinitely stiff contact: the player in the air touched a zombie, left at 1500 m/s and took the world with him. Use `condim` 1. `World.sane` looks at every body before every step and takes out one at an impossible place or speed: a single one is compared with everybody, and running out of memory there can spoil the solver for good.
- **Runners** (`sprint.ts`): eleven of the cast can run, at 2 to 3 m/s. Trained with `train/hunt/sprint.zsh`, checkpoints `train/runs/keep/sprint_40M.pt` and `sprint_terrain_40M.pt`. Their muscles shorten 1.7 times faster than the body files say, at the same strength, and only while on their feet: at the original 6.5 rad/s hips nobody can run. They do not run over slabs, so a road is kept clear through the rubble.
- Made for a keyboard and mouse. There are no touch controls.
- One rule is not physics: a hand that gets within reach of your boots while you stand on something hurts, and so does the armless man when he reaches you.

Tests: `node game/test.world.mjs gates|boxes|runners|rebuild|waves-20-1-3`, and with `game:preview` running `node game/test.flow.mjs <folder> flow|drop` and `node game/test.live.mjs <folder> <wave>` and `node game/test.horde.mjs <folder> <count>` and `node game/test.pack.mjs <folder> <count>` (walks into the pack and watches the clock). `test.echo.mjs`, `test.walks.mjs`, `test.packs.mjs` and `test.stress.mjs` cover the far crowd; each says how at its top. `node game/bench.pack.mjs 450 15 14` says where the time goes, without a page.
