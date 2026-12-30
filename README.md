# Zombie Lab

[Project index](docs/README.md) · [Changelog](CHANGELOG.md) · [Status and limitations](STATUS.md) · [Crowd attention research](train/attention/README.md) · [Research changelog](train/attention/CHANGELOG.md)

Twenty-six zombies that hunt you through rubble, in a browser. Nothing is animated: no motion capture, no keyframes, no scripted moves. Each one is a physical body with limited muscles and a small neural network that learned to walk, fall, get up and climb.

[![Four different personalities close in on the player](evidence/hunt/Pack_hunt.jpg)](evidence/hunt/Pack_hunt.mp4)

**[Watch the pack hunt with sound](evidence/hunt/Pack_hunt.mp4)** · **[Two attackers, 235 ms apart](evidence/hunt/Join_the_rush.mp4)** · **[Download the interactive replay](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/main/evidence/hunt/Pack_replay.html)** · **[Results and controls](docs/HUNT.md)** · **[Train another pack](docs/HUNT_TRAINING.md)**

The same zombie can charge, sprint, rally its neighbours or cut across a turn. The 55-second film shows how a reshuffle changes the first attack. To explore the results without running the physics simulation, save any of these pages and open it in your browser.

| Offline view | What to try |
| --- | --- |
| [Who hits first?](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/main/evidence/hunt/Eight_draws.html) | Try layout **44** with **Keep roles** and **Surges**. Seven different zombies strike first across eight draws. Pick a hit to trace that zombie, or a personality to find the next draw it opened. All 80 layouts are included. |
| [Side-by-side replay](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/main/evidence/hunt/Pack_replay.html) | Explore 130 recorded layouts. **Edit one role** in a pack of 26 or **Swap roles** across all 24 four-zombie lineups. Step through an interception in **Clever choices** or **Pace and lead**. Use **Join the rush** to inspect three forecasts and attacks during a parry or shove recovery. |
| [Crowd replay](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/main/evidence/hunt/Pack_rush.html) | Follow the same walker through four versions of a district chase with 977 or 5,977 distant walkers. |

## See it for yourself

You need [Node 26](https://nodejs.org) and Chrome.

```sh
npm --prefix web ci
npm --prefix web run build
npm --prefix web run preview
```

Then open the **[master lab](http://localhost:4173/master.html)**. To see how the same zombie fights with four different personalities, [watch four matched attacks](evidence/hunt/Four_attacks.mp4) or open the **[attack comparison](http://localhost:4173/contact.html?body=runner&seed=69437)** and click a timeline mark.

| Hunt | What to try |
| --- | --- |
| [Ambush · 4](http://localhost:4173/master.html?scene=ambush&team=1&seed=63133726) | Watch three different attackers land hits within half a second. Try [Adaptive pack](http://localhost:4173/master.html?scene=ambush&hunt=adaptive&team=1&seed=142348737) to let a network weigh all 24 role assignments. |
| [Pack hunt · 11](http://localhost:4173/master.html?scene=hunt&seed=193824393&scatter=1) | Watch who strikes first. Press **Shift+U** to keep all eleven roles and change how the individuals behave. |
| [Full cast · 26](http://localhost:4173/master.html?scene=full-hunt&hunt=wild) | [Follow the bride with Surges on](http://localhost:4173/master.html?scene=full-hunt&hunt=wild&seed=871315127&view=close&who=12&surges=1). Press **Z** to compare ordinary pursuit. **Solo** keeps calls and gives each zombie its own timing. |
| [District · 1,000](http://localhost:4173/master.html?scene=district) | Try [6,000 with Surges](http://localhost:4173/master.html?scene=district&crowd=6000&view=wide&hunt=wild&surges=1). Amber strokes mark distant walkers accelerating towards you. **Z** switches Surges off and on. The role counts cover the 23 fully simulated bodies. |

Click a role to follow a pursuer. A ring around a tag marks a rally call. **Y** hides the tags and **Sound** lets you hear the calls. Press **U** to shuffle personalities on the same layout, **R** to repeat or **N** for a new layout. Try [a Wild pack with the same 26 roles](http://localhost:4173/master.html?scene=full-hunt&hunt=wild&seed=933271366&surges=1&view=close&who=12) and press **Shift+U**. The fast bride gets through first on the original draw. On the next draw, the one-armed man beats her to it. **Shift+U** works in Ambush and both yards.

![A tour of the master lab](evidence/cast2/Master_lab_tour.gif)

Pick a zombie, pick the ground, set how rough it is, and watch. **Play as its victim** puts you in front of it. The **Crowds** tab has the big scenes, up to 6,000 zombies. [Tour as video](evidence/cast2/Master_lab_tour.mp4).

| Key | |
| --- | --- |
| `W` `A` `S` `D`, mouse | walk and look |
| `Shift` | run: hit its chest to knock it down |
| `F` | start it on the floor and watch it get up |
| `N` / `R` | next zombie / start again |
| `C` / `V` | change camera / record |

## The cast

![Fifteen zombies crossing broken ground](evidence/cast2/New_zombies_on_rubble.gif)

**[Watch the terrain film, with sound](evidence/cast2/New_zombies_on_rubble.mp4)** (1½ minutes). The grey figure is an autopilot player barging into them.

![All 26 zombies](evidence/cast2/cast.jpg)

Bodies are measured from the 3D models: limb lengths, girth and weight come from the mesh, and muscles are scaled to a person's. So the 395 kg brute plods, the 11 kg husk scuttles, and the man with two heads has two loose necks. Eyes follow you, all four of his included.

## Learning to cross rubble

The first eleven trained on flat floors. The next fifteen also trained overnight on ground that is broken, stepped, heaped and walled, and that collapses, heaves up or gives way underfoot. Each feels the height of the ground around its feet and just ahead.

![The same zombies on the same ground, before and after](evidence/cast2/Before_and_after.gif)

Same zombie, same rubble: flat-floor training on the left, terrain training on the right. These are chosen examples; [here is the clip](evidence/cast2/Before_and_after.mp4), and here are the counts. You stand still 3 to 6 m away. Does it get to you within 30 seconds?

| | 80% difficulty, before | 80%, now | Hardest, before | Hardest, now |
| --- | --- | --- | --- | --- |
| Runner | 57% | **88%** | 46% | **82%** |
| Riot officer | 33% | **84%** | 27% | **69%** |
| Two heads | 34% | **82%** | 24% | **71%** |
| Armless man | 32% | **83%** | 18% | **75%** |

About 100 attempts each, so give or take 5 to 10 points. "Before" is the flat-floor network in today's body. At full difficulty the tallest pieces reach about 60% of hip height. [All fifteen, and how it was measured](docs/SECOND_CAST.md#results).

## The horde

![Scenes from Aftershock](evidence/cast2/Aftershock.gif)

The full cast can hunt together in the freight yard. The fifteen terrain walkers use their ground sensors on the ramps and obstacles. The original eleven also have gait data for piles, sprinting through the pack and districts of up to 6,000. District hunt uses 23 fully simulated bodies and cheaper walkers for the rest. Select **Trails** to see the walkers by personality and spot rally calls. [Aftershock, the one-minute film](evidence/mobile/Zombie-Lab-Aftershock-Phone.mp4) · [Guide to every scene](docs/PHASE_2_EXPERIMENTS.md)

## Use them in a game

The ground can be anything: a voxel world, a height map, a level that is being blown apart. A zombie only ever asks one question, which you answer:

```ts
import { Sim } from './web/src/sim.ts';

const zombie = new Sim(mujoco, bodyXml, spec, policy.simOptions);
zombie.ground = (x, y) => world.heightAt(x, y);   // metres. A ray cast downward does fine

// 50 times a second
zombie.setAction(zombie.stir(policy.act(zombie.observe(speed))));
for (let i = 0; i < zombie.substeps; i++) zombie.step(playerVx, playerVy, playerForce);
```

The feet still need real collision with your ground in MuJoCo. [web/src/terrain.ts](web/src/terrain.ts) is a complete example, moving pieces included.

## How it works

```
concept picture ─► Meshy 3D model and rig ─► rig repair (Blender)
                                                   │
                        train/bodygen.py measures the mesh ─► model/bodies/NAME.xml
                                                   │
        train/zfast: C environment on MuJoCo, 1,000 to 2,000 worlds at once, PPO
                                                   │
                      bundles/ID/policy.json ─► web/src/sim.ts, the same physics in WebAssembly
```

The network sees joint angles, touch, where you are and the ground nearby, and asks its muscles for something 50 times a second. The muscles decide what is possible: they have a peak force, and lose it the faster they move. Trainer, scoring tools and page each implement the same rules, and tests check that they agree.

| Folder | |
| --- | --- |
| `web/` | the pages: master lab, solo lab, horde |
| `train/` | body generator, trainer, scoring and filming tools |
| `model/` | generated bodies, and `characters.json`: who each zombie is |
| `bundles/` | trained networks, ready for the page |
| `assets/` | rigged 3D models |
| `tools/` | model generation, rig repair, eyes, portraits |
| `evidence/` | films, measurements and experiment records |

## What still needs work

- **Hands.** Most of them get up on their legs: hands do 4 to 9% of the push, where film zombies do 25 to 45%.
- **Tall walls** usually stop the brute and the ball.
- **The half crawler** manages gentle bumps only, and about one time in four cannot right himself within 20 seconds.
- **The one-legged soldier** never learned to stand, so she crawls.
- **The first eleven** have not been trained on rubble, and the newer fifteen still need district gait samples.

## Go further

- [The second cast](docs/SECOND_CAST.md): how the fifteen were made and trained, and what we learned
- [Lab guide](docs/LAB_GUIDE.md): every key, setting and scene
- [Training recipes](docs/PHASE_2_RECIPE_BOOK.md) and [the first night's findings](docs/PHASE_1_RECIPE_BOOK.md)
- [Phase 2 handover](HANDOVER_4.md) for the crowd and climbing work, [overnight log](CAST2_LOG.md) for the terrain work

Training needs macOS on Apple silicon and [uv](https://docs.astral.sh/uv/). Check a build with `npm --prefix web run verify:handover`.

The 3D models were generated with [Meshy](https://www.meshy.ai). Check its licence terms, and those of your plan, before publishing them.
