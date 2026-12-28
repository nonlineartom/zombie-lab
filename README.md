# Zombie Lab

In the browser yard, eleven zombies pursue a physical player. Each has a fitted body, joints, limited muscle strength and a learned controller. The larger district uses the same physical characters nearby and cheaper walkers with shared gait samples and local contact handling for the rest of the crowd.

## Start it

```bash
npm --prefix /Users/tom/CLAUDE/zombies/web run preview
```

Open <http://localhost:4173> in Chrome and click the picture. `Ctrl` + `C` in the terminal stops it. If the command says it "found another Vite preview process", the lab is already running: just open the page.

## Phase 2 · Horde

[Run all eleven in the yard](http://localhost:4173/horde.html?seed=8&view=track). The orange player navigates on autopilot. Press `Space` to pause and scrub the last 12 seconds. Click any zombie to follow it. Press `I` for live measurements and a choice of grouped or scattered starts.

[Teenager climbing](http://localhost:4173/horde.html?ramp=hold) · [Body pile](http://localhost:4173/horde.html?ramp=hands) · [1,000 zombies](http://localhost:4173/horde.html?crowd=1000&near=23&seed=7&view=track&forward&travel&handoff&footing&fight&defend&attention&specialists) · [Watch a crossing](http://localhost:4173/horde.html?crowd=1000&near=23&seed=7&view=track&forward&travel&footing&fight&defend&attention&specialists&watch=pair)

[Phase 2 experiments and measurements](docs/PHASE_2_EXPERIMENTS.md) · [Original yard controls and measurements](docs/PHASE_2_HORDE.md)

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

## Record

Press `V`, play, press `V` again. The film goes to your downloads folder as `zombie-lab_DATE_TIME_ZOMBIE.mp4`: 60 pictures a second, with sound, without any text or menu. With your next key or click a `.json` of the same name follows. It holds the measurements (positions, forces, blows) on the same clock as the film. The film has the size of the browser window, so make the window as large as you need before you start.

## Clips and reports

| | |
| --- | --- |
| `NIGHT_LOG.md` | what was done and where things stand, newest first |
| `evidence/clips/` | clips from the night; `_phone` are small copies, `lab/` were recorded in the page |
| `evidence/screens/` | stills |
| `docs/FILM_ZOMBIE_MOTION_STUDY.md` | how zombies move in films, and the numbers we aim for |
| `docs/ACCEPTANCE_RESULTS.md`, `evidence/SCOREBOARD.md` | test results from the night, each with its hour |
| `HANDOVER.md`, `HANDOVER_2.md` | the first briefs |

## Train a new controller

A controller is the network that moves a body. The six ordinary zombies share one; the other five have their own. Start from the last good one, which also brings its training settings along. They are kept in `train/runs/keep/`.

```bash
cd /Users/tom/CLAUDE/zombies/train
zsh start.sh my_run --init runs/keep/family_0610.pt --reset-std 0.2 --level 0.02 \
    --bodies office_worker,nurse,builder,hoodie_teen,farmer,hoodie_premium
tail -f runs/my_run.log          # own: share of falls it gets up from; t_up: seconds that takes
kill $(cat runs/my_run.pid)      # stops it; it saves first
```

`--env '{"name": value}'` changes a training setting. The settings are explained in `NIGHT_LOG.md`. Long runs belong on ogma (`ssh ogma`, folder `~/zombie-lab`, same commands).

Do not trust the log alone. Judge the run as the page would play it, 20 real falls each:

```bash
zsh trial.sh runs/my_run/latest.pt "office_worker nurse"
```

## Put it in the page

```bash
cp runs/my_run/latest.pt runs/keep/my_run.pt
.venv/bin/python -m zfast.export runs/keep/my_run.pt --id family_preview --label "Standard zombies" \
    --speed 0.7 --neck 0.3 --lurch 0.5 --make-current
cd ../web && npm test && npm run build
```

Then reload the page. To go back, export the older file from `runs/keep/` again. For the zombies with their own controller, leave out `--make-current` and use:

| Zombie | `--id` | `--speed` | `--neck` | `--lurch` | in the page now |
| --- | --- | --- | --- | --- | --- |
| One-armed man | `one_arm_preview` | 0.8 | 0.3 | 0.6 | `one_arm_0610.pt` |
| Mutant | `mutant_arm_preview` | 0.65 | 0.5 | 0.6 | `mutant_arm_0610.pt` |
| Stalker | `lanky_stalker_preview` | 0.8 | 0.3 | 0.6 | `lanky_stalker_0610.pt` |
| Crawler | `legless_preview` | 0.2 | 0.35 | 0 | `legless_0430.pt` |
| Giant | `bloated_giant_preview` | 0.5 | 0.6 | 0.6 | `giant_g4.pt` |

A controller belongs to the exact body it learned on. Changing a file in `model/bodies/` means training again. A folder in `bundles/` that contains a file called `HIDDEN` is left out of the page.

## The rule

Physics owns every position. The page may only ask the muscles to pull and push the player with a limited force. No animation, no invisible shoves, no snapping into a pose. The page checks this at every physics step and shows the count under "Numbers" ("writes to bodies", "added forces": both must be 0).
