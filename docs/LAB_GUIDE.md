# Lab guide: keys, scenes and the first cast

In the browser yard, eleven zombies pursue a physical player. Each has a fitted body, joints, limited muscle strength and a learned controller. The larger district uses the same physical characters nearby and cheaper walkers with shared gait samples and local contact handling for the rest of the crowd.

[Current handover](../HANDOVER_4.md) · [Recipe book](PHASE_2_RECIPE_BOOK.md) · [Live experiments](PHASE_2_EXPERIMENTS.md) · [Aftershock for phones](../evidence/mobile/Zombie-Lab-Aftershock-Phone.mp4) · [Master](../evidence/mobile/Zombie-Lab-Aftershock.mp4)

## Start it

If the lab is already running, open [the horde](http://localhost:4173/horde.html?fight&defend&attention&footing&variety&student&seed=972&view=close) or [the solo lab](http://localhost:4173/). To start an existing build, run `npm --prefix web run preview` from the project root.

For a fresh checkout use Node 26 and npm. The browser does not require Python.

```sh
npm --prefix web ci
npm --prefix web run build
npm --prefix web run verify:handover
npm --prefix web run preview
```

Open the lab in Chrome. The preview serves `web/dist` on port 4173. Leave it running while you play. Use `npm --prefix web run dev` for live development on port 5173.

## Phase 2 · Horde

[Wild draw, 6,000](http://localhost:4173/horde.html?crowd=6000&near=23&seed=81&swarm&waves&strain=draw&fight&defend&attention&footing&travel&specialists&view=track&pulse) · [Hand catch and recovery](http://localhost:4173/horde.html?platform&siege&rigs=23&mixed&dense&brace&seed=20197917&strain=tangle&clutch&replant&loads&supports&loop&view=track&pan=-1.61&look=-.65,.25&tilt=.13&zoom=.49) · [Steer through the pack](http://localhost:4173/horde.html?platform&siege&surge&field&drive&pace&style=steer&rigs=23&seed=31274193&strain=cell42&view=close&who=5&pan=-.39&tilt=.55&zoom=1.15&loads&loop)

**R** repeats a start and **N** samples another. In the sprint experiment, press **G** and then **R** to compare against walking. The [high-platform report](../evidence/siege/pack-comparison.md) separates a support chain, a hip rise, a player touch and standing on the deck.

[Run all eleven in the yard](http://localhost:4173/horde.html?seed=8&view=track). The orange player navigates on autopilot. Press `Space` to pause and scrub the last 12 seconds. Click any zombie to follow it. Press `I` for live measurements and a choice of grouped or scattered starts.

[Teenager climbing](http://localhost:4173/horde.html?ramp=hold) · [Body pile](http://localhost:4173/horde.html?ramp=hands) · [1,000 zombies](http://localhost:4173/horde.html?crowd=1000&near=23&seed=7&view=track&forward&travel&handoff&footing&fight&defend&attention&specialists) · [Watch a crossing](http://localhost:4173/horde.html?crowd=1000&near=23&seed=7&view=track&forward&travel&footing&fight&defend&attention&specialists&watch=pair)

[Phase 2 experiments and measurements](PHASE_2_EXPERIMENTS.md) · [Original yard controls and measurements](PHASE_2_HORDE.md)

## Solo keys

| Key | |
| --- | --- |
| `W` `A` `S` `D`, mouse | walk, look |
| `Shift` | run. Run into its chest to knock it down, then step back and let it get up |
| `N` | next zombie |
| `R` | start again |
| `F` | start it on the floor, to watch it get up |
| `V` | record, and stop recording |
| `C` | camera: your eyes, circling, from the side |
| `Esc` | pause, and the menu |

In the menu, `K` sends in an autopilot who runs at the zombie while you watch from outside; click the picture to take over. The rest: `P` pause, `L` film look or clean lab, `M` skin or the physics shapes under it, `J` whether the camera takes hits, `U` sound, `H` hides the menu and brings it back, `` ` `` numbers. Slow motion is under Lab.

## Pick a zombie

Use the list at the top of the menu, or `N`. Each has its own character. Open "This zombie" to change it: strength of each limb, neck, lean, reach, vigour, speed, lurch. Rest the mouse on a slider to see what it does. "Back to itself" undoes it all. The address in the browser follows your changes, so you can keep it as a bookmark.

- The **man in a hoodie** has separate eyes that stay on you while his head rolls.
- The **legless crawler** drags itself on its belly. Look down, or press `C`.
- The **builder** (146 kg) takes a proper run-up: hit one shoulder and keep `W` down.
- The **giant** (476 kg) can hardly be knocked over by one man. To see him get up, press `F`.

Under "Lab" you can give the six standard zombies another controller. **Earlier set** stands steadier and straighter and kneels to get up. **Early hands-first** scrabbles longest on hands and feet and topples easily.

The characters are in `model/characters.json`.

## Record in the solo lab

For horde footage, see [the clean MP4 and film recipes](PHASE_2_RECIPE_BOOK.md#8-film-and-export-for-a-phone).

Press `V`, play, press `V` again. The film goes to your downloads folder as `zombie-lab_DATE_TIME_ZOMBIE.mp4`: 60 pictures a second, with sound, without any text or menu. With your next key or click a `.json` of the same name follows. It holds the measurements (positions, forces, blows) on the same clock as the film. The film has the size of the browser window, so make the window as large as you need before you start.

## Clips and reports

| | |
| --- | --- |
| `NIGHT_LOG.md` | overnight Phase 1 notes, newest first |
| `evidence/clips/` | local clips from the night, `_phone` are small copies, `lab/` were recorded in the page |
| `evidence/screens/` | local stills |
| `docs/FILM_ZOMBIE_MOTION_STUDY.md` | how zombies move in films, and the numbers we aim for |
| `docs/ACCEPTANCE_RESULTS.md`, `evidence/SCOREBOARD.md` | test results from the night, each with its hour |
| `HANDOVER.md`, `HANDOVER_2.md` | the first briefs |

## Train a new controller

For new crowd behaviour and climbing, start with [the Phase 2 training recipes](PHASE_2_RECIPE_BOOK.md#7-train-without-overwriting-a-winner). They include small, verified runs for swarm variety, loaded hands, sprint steering and walking. The [overnight training notes](PHASE_1_RECIPE_BOOK.md) cover the original locomotion work.

The six standard zombies share `family_preview`, from `train/runs/keep/final2_40M.pt`. The earlier `family_0610.pt` is available in the solo selector as **Earlier set**. The five specialist bundles have the following export defaults. Their character settings come from `model/characters.json`.

| Zombie | `--id` | `--speed` | `--neck` | `--lurch` | in the page now |
| --- | --- | --- | --- | --- | --- |
| One-armed man | `one_arm_preview` | 0.8 | 0.3 | 0.6 | `one_arm_0650.pt` |
| Mutant | `mutant_arm_preview` | 0.65 | 0.5 | 0.6 | `mutant_arm_0610.pt` |
| Stalker | `lanky_stalker_preview` | 0.8 | 0.3 | 0.6 | `lanky_stalker_0650.pt` |
| Crawler | `legless_preview` | 0.2 | 0.35 | 0 | `legless_0430.pt` |
| Giant | `bloated_giant_preview` | 0.5 | 0.6 | 0.6 | `giant_g7.pt` |

A controller belongs to the exact body it learned on. Changing a file in `model/bodies/` means training again. A folder in `bundles/` that contains a file called `HIDDEN` is left out of the page.

## Physics and scale

In the powered trials, the controllers request bounded joint actions. Inspect the actual solver contacts for claims about support, shoving or climbing. The active platform lab uses up to 47 articulated characters. The 6,000-agent district uses a smaller articulated pool and local movement, contact and fall models for the rest. See [the handover](../HANDOVER_4.md) for the measured limits and how to test them.
