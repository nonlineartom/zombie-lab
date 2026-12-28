# Zombie Lab: handover 2 (27 Dec 2026, end of day 1 of building)

This is a historical snapshot. Continue from the [Phase 2 handover](HANDOVER_4.md) and [recipe book](docs/PHASE_2_RECIPE_BOOK.md).

Read `HANDOVER.md` (the original brief), `docs/PHASE_1_ACCEPTANCE.md` and `STATUS.md` first. This file says where the build stopped, what is measured, what failed, and how to carry on. Nothing is training right now: every run on both machines was stopped on purpose and all checkpoints are on the laptop.

There is no git repository. Tom has not asked for one; do not commit or push unless asked.

## 1. Where it stands in one paragraph

The standard zombie meets the core Phase 1 loop in simulation and in the browser: it pursues, takes real contact from a 75 kg physical player, falls or catches itself, gets up with no script, and pursues again, repeatedly, with no reset. Any rigged GLB can be turned into a physics body automatically, and all ten rigs (five standard, five wildcards) have bodies. Of the wildcards, only the legless one has a working controller (it drags itself to the player). The four legged wildcards did **not** learn to stand up in this session; that is the first open job.

## 2. Measured results (and where the evidence is)

Standard body (`model/lab.xml`, v1 mannequin, 70.5 kg, 25 motors), controller `combo_e_132M` (= `bundles/current`):

| Test | Result | Evidence |
| --- | --- | --- |
| Random fallen starts, real strength | upright at end 30/30 | `train/getup_probe.py runs/seed/combo_e_132M` |
| Walking bump, 20 trials | 0 falls, 20 renewed pursuit, median 3.0 s | `evidence/encounters_combo_e.json` |
| Running frontal, 20 | 8 falls, 12 saves, 8/8 rose, 20/20 renewed pursuit, median 2.4 s | same |
| Running offset, 20 | 8 falls, 8 rose, 20/20 renewed pursuit | same |
| Running graze, 20 | 9 falls, 9 rose, 20/20 renewed pursuit | same |
| Browser, production build, 39 s continuous | 5 autopilot charges, 0 falls, back in contact after each, 0 resets, 0 solver warnings | run by hand through `window.__lab`, not saved |

Earlier controller `combo_d_24M` (no shove training): running frontal 20 falls / 20 rose; browser 5 charges, 4 falls, 4 rose and returned to contact, 0 resets (`evidence/encounters_combo_d_24M.json`). It falls more, so it is the better one for *watching* a get-up in the browser.

Native vs browser physics parity, rig checks, the first walker's results: see `STATUS.md` and `evidence/`.

Wildcards:

| Body | Mass | Motors | State |
| --- | --- | --- | --- |
| legless | 27 kg | 13 | `wild_legless` (76M steps): reached a stationary player within 0.75 m in 9 of 10 trials from 2–7 m, the tenth ended at 0.8 m. Rights itself poorly (ends "upright" 2/10; upright is not really meaningful for it). |
| one_arm | 75 kg | 24 | `wgetup_one_arm` 48M steps at 2x strength: 0/20 stand. Plateau: does the splits with torso up (final head 1.01 m, needs 1.16). |
| lanky_stalker | 31 kg | 25 | `wgetup_lanky_stalker` 46M: 0/20. Props itself on one arm, legs flat. |
| bloated_giant | 438 kg | 25 | `wgetup_bloated_giant` 48M: 0/20. Sits. Mean max head height 4.07 m in the probe: something launches it (contact blow-up or a huge self-collision impulse). Treat this body as suspect until explained. |
| mutant_arm | 66 kg | 25 | `wgetup_mutant_arm` 48M: 0/20. Sits. |

Videos of each plateau: `evidence/wgetup_<body>.mp4`. Short walk-stage runs on the current bodies (about 4M steps, stand 10–18 s, barely walk) are in `train/runs/wild_<body>/`. Runs on the older, over-heavy bodies are in `train/runs/old_heavy_wild_*` and are not comparable.

## 3. Not done, known wrong, or unverified

- **Legged wildcards cannot stand up or walk usefully.** See section 6 for what to try.
- **Arms in the get-up.** Tom's note: "he's not using his arms to get up, they are just stuck behind him". A reward for hands carrying weight while down was added before `combo_e`; nobody has looked at whether `combo_e` actually uses its arms. Not checked whether the skin also misrepresents the arms (compare with `M` in the browser).
- **Knees.** Tom's note: "he's not bending his knees". Knee and forward-lean rewards were added. In a straight walk the right knee now peaks about 72–75 degrees, the left about 12: it walks with a stiff left leg. Not fixed.
- **Tom's design direction, not started:** hands with real weight that do the work (blunt damage, pushing up), and asymmetry in everything (dead left side, one side stronger, rocking forward). `model/lab_v2.xml` is an untrained draft with wrists and 1 kg hands; it is not wired into anything. Per-zombie traits as real motor limits, fed to the controller as observations, is the plan in `STATUS.md`.
- **Body masses are a judgement.** Rule in `train/bodygen.py`: 800 kg/m^3 up to a reference volume of 0.030 x height^2, 450 kg/m^3 beyond. The giant fails `body_check.py` (tips forward within 1 s when only holding its rest pose). The one_arm skeleton is a fit by another agent, not measured from its mesh.
- **Standard rigs still share the v1 mannequin.** Bodies exist for nurse, office_worker, builder, hoodie_teen and farmer (`model/bodies/`), but no controller was trained on them.
- **Peak contact force** between player and zombie was once measured at 10.7 kN for one step (stiff contact). Not softened. Player force caps (320 N walk, 650 N run) are untuned guesses.
- **No person has played it with mouse look.** No uncut acceptance capture, no results table in the acceptance format. Phase 1 is not accepted; do not report it as complete.
- **Skin under deformation** (prone, deep crouch, wildcards) has only been glanced at.
- Citations in the research PDF from 2025–2026 were never verified.

## 4. How to run things

Machines: the laptop (18 cores; disk was 98% full earlier, 19 GB free at stop) and **ogma** (`ssh ogma`, 12 cores, always on, lab mirrored at `~/zombie-lab` by rsync; `uv` and `node` live in `/opt/homebrew/bin`, which is not on the non-interactive PATH, so call them by full path). The mirror on ogma has current `zlab/`, `train.py`, `getup_probe.py` and `model/bodies`; rsync anything else you change.

Browser (already built; a preview server may still be running on port 4173):

```bash
npm --prefix web run build
```

```bash
npm --prefix web run preview
```

Open `http://localhost:4173/?watch=1` for the spectator view. The panel picks any exported controller (wildcards load their own body and skin), skin, camera, autopilot, pause, slow motion, reset, readout and "Knock it down". Keys: WASD, Shift run, C camera, M skin/physics body, N next skin, P pause, K knock down, R reset, backquote readout. URL: `?policy=<bundle id>|none`, `?zombie=<rig>|none`, `?body=<name>` (with `policy=none`), `?auto=1`, `?debug=1`. `window.__lab` exposes `state()`, `advance(seconds)`, `knock()`, `warnings()` and friends for automated checks; it presses the same keys a person does.

Training (from `train/`, Python via uv):

```bash
uv run python train.py --run NAME --stage walk|recover|getup [--body BODY] [--init runs/x/latest] [--strength 2.0 --strength-final 1.0] [--env '{"p_fallen_start":0.5,"push":false,"charge":false}'] --workers N --per-worker 8
```

Runs write `runs/NAME/{latest.zip, latest_vecnorm.pkl, ckpt_*, progress.jsonl, config.json}`; I started them with `nohup`, logging to `runs/NAME.log`, pid in `runs/NAME.pid`. About 2.5k steps/s per worker.

Measure and ship:

```bash
uv run python getup_probe.py runs/NAME/latest [--body BODY] [--strength S] [--video out.mp4]
```

```bash
uv run python encounter_eval.py runs/NAME/latest --trials 20 --json ../evidence/x.json
```

```bash
uv run python export.py runs/NAME/latest --id BUNDLE_ID [--body BODY] [--label "text"] [--make-current]
```

`evaluate.py` (pursuit) and `encounter_eval.py` only support the v1 body; they need a `--body` argument before they can score wildcards. `refresh_browser.sh` re-exports and rebuilds, but it points at run names (`wcombo_<body>`) that do not exist yet; edit it to match whatever you train.

Bodies:

```bash
uv run python bodygen.py ../assets/zombies/NAME/NAME_rigged.glb
```

```bash
uv run python body_check.py NAME
```

Regenerating a body invalidates every checkpoint trained on it.

## 5. How the pieces fit (things that are easy to break)

- One MuJoCo 4.2.0 model file is used unchanged by the trainer and by the browser (official WASM build). `train/zlab/core.py` and `web/src/sim.ts` are twins: observation layout, action transform and player drive law must stay identical. Observation size is `18 + 3 x motors + touch sensors`; every actuator except the two player motors is a zombie motor, in model order.
- `spec/controller_spec.json` still describes only the v1 body (25 motors, 103 observations). Generated bodies follow the same rules with their own counts; the spec file does not say so.
- Environment thresholds scale with the body (`hk`, `pk` in `train/zlab/env.py`); they are exactly 1 on the v1 body, so v1 checkpoints stay valid. A body with no legs is a "crawler": standing terms are switched off.
- The curriculum that worked on v1: `getup` from random init with motor strength annealed 2.0 -> 1.0 (broke through at about 40M steps), then `recover` with `p_fallen_start 0.5` and no disturbance, then `recover` with shoves (`push_scale 0.6`) and player charges. The reward history and why earlier attempts failed are in `STATUS.md`.
- Browser binding trap: calling `.delete()` on `data.warning` (or other embind vectors of structs) aborts the WASM module.
- Skinning is view-only (`web/src/skin.ts`): each mapped bone takes its physics body's world rotation times a bind offset; missing limbs are skipped; a rig on its own generated body is placed 1:1, otherwise scaled by hip height.
- Files I did not create and did not modify: `HANDOVER.md`, `docs/`, `tools/`, everything under `assets/zombies/`.

## 6. Suggested next steps, in order

1. **Get a legged wildcard standing.** The static-pose plateau is the same failure the v1 body showed before its reward was fixed, but 48M steps at 2x strength did not break it here. Things to try, cheapest first: (a) start from the body's own walk checkpoint instead of random init, in `recover` with `p_fallen_start` raised gradually from 0.1; (b) check motor authority: torque scale is derived from mass x hip height and may be too low for knees and hips on these proportions (lanky 0.57x, mutant 0.76x), so test strength 3–4x before blaming the reward; (c) fallen-start heights and the "is up" threshold both scale from rest height, check they are sane per body; (d) explain the giant's 4 m launches first, it may be a self-collision between belly and thighs.
2. Add `--body` to `evaluate.py` and `encounter_eval.py` so wildcards get the same scorecard as v1.
3. Look at `combo_e_132M` in slow motion with the skin off: arms during get-up, left knee. Then decide rewards.
4. Arms-and-asymmetry stage (Tom's direction) on the v1-style body: wire `lab_v2.xml`, traits as motor limits plus observations, retrain through the same three stages.
5. Train the five standard rigs on their own generated bodies instead of the shared mannequin.
6. Acceptance: Tom plays with mouse look; uncut capture; results table per `docs/PHASE_1_ACCEPTANCE.md`.

Tom asked whether SSH access to a B200 machine would help. Answer given: yes. Its CPU cores speed up the current trainer with no code change; using the GPU itself needs a port of the physics to a GPU backend (MJX or MuJoCo Warp), then a fine-tune and re-evaluation on CPU MuJoCo because the browser runs the CPU engine. Not started; no access yet.
