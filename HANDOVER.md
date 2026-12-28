# Zombie locomotion lab

**Original Phase 1 brief · 27 December 2026** · [Current handover](HANDOVER_4.md) · [Recipe book](docs/PHASE_2_RECIPE_BOOK.md)

## The job

Build a browser test in which **I can move in first person, a zombie relentlessly pursues me, and I can knock it off balance by running into it. I can step away and watch it catch itself or get back up, find its footing and come after me again.** I can do that repeatedly, from different angles, without restarting.

The zombie starts from a rigged body with no animation cycles. It must learn to operate that body through reinforcement learning (RL). Real contact determines the impact. The zombie must recover using the limbs, momentum and support it actually has after the collision. This is the point of the lab.

**Work through as many intermediate experiments as it takes.** A good walk in Python, a browser ragdoll, a recorded recovery, and a high training score are useful milestones. Completion requires the whole encounter running interactively in the browser. Use the [acceptance protocol](docs/PHASE_1_ACCEPTANCE.md) throughout development.

### What exists

- The working folder is `/Users/tom/CLAUDE/zombies`. At handover it contained no implementation, model, checkpoint or engine project. This is a separate game experiment. Work here.
- Tom has an original rigged zombie with unsatisfactory cycles. The file was absent when this brief was prepared. Check for new files first. If still missing, request the rigged source or skinned GLB and continue immediately with a human-proportioned, unanimated physics mannequin. Keep a mapping from simulation joints to render bones. Never overwrite the source. Clearly identify any outstanding model integration.
- [The original ten-page research brief](docs/Zombie-Locomotion-Research.pdf) contains 18 sources and the long-term horde design. **This handover supersedes its milestone order and target-selection advice.** Phase 1 has one zombie, one live player and one continuously known target. There is no requirement to benchmark a horde in parallel.
- No training, browser proof, benchmark or solver comparison has been run. Stack, numerical settings and test thresholds below are proposed starting points. Record what actually works. Preserve the experience and physical constraints if a different implementation works better.

## What Tom should experience

Open a local URL and click to enter first person. The zombie is already visible across a well-lit level floor with enough space to circle, back away and charge. Its gait should read clearly against the surroundings. A floor grid, contact shadows and a few distance markers make drift and weight transfer easy to see. Keep the default view free of engineering overlays.

1. Stand still. It closes the distance. Move sideways or behind it and it turns its body to pursue. Run away and it keeps trying even if it cannot catch up.
2. Meet it at walking speed. Feel resistance. It may brace, take a compensating step or lean into contact. It cannot pass through the player.
3. Back up and run shoulder-first into it. A committed check should visibly drive the zombie back. A grazing collision should tend to turn it. Its supporting foot, direction and momentum matter. The player also experiences the reaction.
4. Step clear. A light hit may need just a weight shift. A harder one can require several steps, a hand plant, or a genuine fall and rise. Change position while it is down. It must pursue the **current** player location as soon as its body allows.
5. Repeat without any cut, pose snap, invisible lift, respawn or scripted recovery. When trapped against a boundary it can stall or brace. Once space opens it must keep coming.

Use mouse look, WASD, Shift for a faster physical approach and Escape to release the pointer. A deliberate reset and a separate debug view are helpful. A shove button must never be necessary. No attacks, health, death, weapons, wandering, search, scripted scares or 6,000-agent systems are needed for this milestone.

## Build the smallest end-to-end experiment first

| Order | Build and verify | Evidence to retain |
| --- | --- | --- |
| 1 | Load a floor, dynamic player and passive articulated mannequin in a production browser build. Run into it. Confirm real contacts, inertia and visible recoil. | Launch command, collision trace and browser capture. |
| 2 | Load the same physics description in native MuJoCo. Compare short free falls, one motor at a time and paired contact runs with the browser. Freeze body conventions and control timing. | Versioned model, fixtures, joint map and first divergence report. |
| 3 | Learn balance and movement towards a changing heading from random weights. Export the very first useful checkpoint and drive the browser rig with it immediately. | Checkpoint, observation examples, predicted actions and browser chase. |
| 4 | Learn a recognisable shamble, turning, stopping under obstruction, reactive balance and re-engagement. Train against the same physical player model. | Held-out pursuit and shove trials. Include failures. |
| 5 | Learn to rise from impact-generated falls and return to walking. Combine the skills and retest unexpected contacts halfway through a recovery. | Continuous sequences from pursuit through impact, rise and renewed pursuit. |
| 6 | Finish visual rig integration, tune the experience, test the production build and package the lab. | Reproducible build and training instructions, metrics, input traces, footage and known limits. |

These are suggested checkpoints, not limits on iteration. If learning stalls, isolate the failing component, simplify it and restore it after the smaller experiment passes. Keep the best runnable browser build while improving the next one.

## Recommended architecture

Use a small TypeScript, Vite and Three.js client. Start with one authoritative MuJoCo world containing the floor, boundaries, player and zombie. Run the exported controller locally in the browser. The player should need only a browser and a served build. A Python-connected viewer is useful while debugging, but the intended deliverable should work with the trainer offline.

| Layer | Responsibility | Boundary |
| --- | --- | --- |
| Player | Convert keys and camera yaw into a bounded planar movement request. | Camera follows the simulated player. Mouse pitch never pushes the body into the ground. |
| Pursuit | Recompute a direction and desired approach speed from the live player body each control tick, even during a fall. | Supplies intent only. No code steers the pelvis by moving it. |
| Learned motor controller | Choose feasible joint targets from observations, recent actions, balance and intent. | Has no actuator on the free root. Responsible for stepping, turning, bracing and recovering. |
| Physics | Resolve motor forces, gravity, floor friction, player contacts and all body motion. | Sole owner of physical positions and velocities during play. |
| View | Convert simulated body transforms to the skinned mesh, interpolate snapshots and render the camera. | Never feed smoothed render transforms back into the solver. |

### Player and impact mechanics

Start with a finite-mass vertical capsule or rounded body with a stabilised upright orientation, free translation and a floor contact. Give it plausible human-scale mass relative to the zombie. Drive its horizontal velocity through a capped force or acceleration with finite braking and ground traction. Test a normal approach and a faster approach. Log the movement force separately from reaction forces. A controller that overwrites velocity every tick can erase the player's recoil.

The player must **physically collide** with the zombie in the same solver. A head-on run transfers momentum into the contacted body segments. An off-centre hit can rotate the torso. The grounded feet and active motors can resist. A stationary player remains solid. Make contact geometry agree with the visible bodies and check that the camera cannot move through a chest.

Do not use overlap callbacks to add knockback, trigger a stagger, change joint strength for a guaranteed fall, play a pose sequence or launch either character. Do not teleport the root, set a target orientation on the pelvis, continually cancel gravity or impose a minimum standing height. External pushes may be useful as **training perturbations**. The final physical test uses the player body alone.

### Character construction

1. Inspect scale, bind pose, hierarchy, transforms, orientation and weights. Work in metres, kilograms, seconds and radians. Document the conversion from the physics coordinate frame to the rendering frame, including quaternion component order. Test a known rotation about each axis on both sides.
2. Build a primitive-only MJCF physics model. Aim initially for about 15–18 rigid parts and 28–34 powered axes. Use a free pelvis, articulated trunk and neck, hips, knees, ankles, shoulders, elbows and usable hands. Match segment lengths, mass distribution, joint axes, ranges, damping and force limits to the character.
3. Give feet heel and toe support, and give palms, forearms, knees and trunk collision shapes suitable for pushing up from the floor. Filter impossible adjacent self-collisions while retaining contacts needed to brace. Test prone, supine and side drops with motors disabled. Fix initial penetration, bouncing or exploding joints before reward tuning.
4. Keep the render GLB separate from the physics asset. Remove animation tracks from the working copy. Convert each simulated bone's world transform through its bind offset into the render parent's local frame. Test for doubled root motion, reversed knees, floating feet, stretched shoulders and hands passing through the ground. Preserve unmapped cosmetic bones in their proper local hierarchy.

### Browser loop and transfer

Use [DeepMind's official MuJoCo WebAssembly bindings](https://github.com/google-deepmind/mujoco/blob/main/wasm/README.md), published as `@mujoco/mujoco`. Pin compatible released versions of the native engine and browser bindings. Verify APIs against the installed declaration file. Serve the WASM asset in development and in the production bundle. Start single-threaded. A dedicated worker is an option if rendering interrupts simulation. The threaded engine variant has additional cross-origin isolation requirements.

Begin with **200 Hz physics, 50 Hz decisions**, four solver steps per target. Treat these values as an experiment. Increase physics resolution if contacts or motor stiffness demand it and reproduce any change in training. Use a fixed-step accumulator independent of display refresh.

1. At a control tick read the current state, most recent completed contact information and player position. Compute the command in a stable body-relative frame. Handle zero range and near-vertical torso orientations without an undefined heading.
2. Normalise observations, run one inference, apply the same output transform and limits as in training, then hold the joint targets for the control interval. Recompute bounded motor forces and player drive each physics step. Serialise asynchronous inference so stale promises cannot overwrite newer actions.
3. After each solve, record contacts and copy the state needed for interpolation. Keep sensor sampling consistent with [MuJoCo's simulation timing](https://mujoco.readthedocs.io/en/stable/programming/simulation.html). Derived transforms and solved contacts can refer to a different instant than integrated joint positions. Refresh kinematics deliberately when needed. Do not treat a live WASM view as a saved snapshot. Release owned wrappers according to the bindings documentation.
4. Render interpolated snapshots. On pointer unlock, blur or tab suspension clear held inputs and pause cleanly. Discard wall-clock backlog on resume, log missed time and avoid a giant catch-up impulse. Check [pointer lock](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API) with real mouse input.

Use a simple deterministic float32 actor first. For a dense network a direct evaluator with exported weights is sufficient if it matches Python. [ONNX Runtime Web with WASM](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html) is another option. Compare both if inference is a bottleneck. Never silently substitute a default animation or standing pose when the model fails to load.

## Train the controller

### Start locally and keep the training route portable

Use native [MuJoCo](https://mujoco.readthedocs.io/en/stable/programming/) for rig checks, short trials and reference traces on the Mac. A custom [Gymnasium environment](https://stable-baselines3.readthedocs.io/en/master/guide/custom_env.html) and [Stable-Baselines3 PPO](https://stable-baselines3.readthedocs.io/en/master/modules/ppo.html) provide a CPU path. Prove that observations, rewards, resets, saved checkpoints and export work before costly runs.

If NVIDIA hardware is available, evaluate [mjlab](https://github.com/mujocolab/mjlab), [MuJoCo Warp](https://mujoco.readthedocs.io/en/stable/mjwarp/) and [RSL-RL](https://github.com/leggedrobotics/rsl_rl/blob/main/docs/guide/overview.rst) for parallel PPO. Use velocity-control scaffolding with our own rig, rewards and random weights. Remove inherited gait clocks, tracking references, foot schedules and automatic termination on body contact where they conflict with this task. mjlab lists macOS for evaluation only. Do useful CPU and browser work without waiting for cloud access.

Keep one observation and action specification across implementations. Validate GPU-trained checkpoints in native MuJoCo and in the browser. Different backends can disagree even with matching MJCF. Log transitions per second including optimisation, memory, wall time, solver warnings, reward components and unassisted evaluation results. Price larger runs from a pilot. No GPU rental or external asset upload is implied by this document.

### What the actor can sense and control

| Input group | Useful signals |
| --- | --- |
| Self | Joint positions and speeds, previous actions, root velocity in body axes, angular rate, projected gravity, pelvis height above floor. |
| Contact | Foot, hand, knee and torso support, slip and recent collision information available in both runtimes. |
| Goal | Player bearing as a local vector, clipped range to reachable body contact, approach speed request and relative velocity. |
| Individual | Fixed motor strength, asymmetry, delay or stiffness when trained across multiple variants. Keep these consistent across a chase. |

Measure the real dimensions. A candidate dense actor with 128 inputs, two hidden layers of 128 and 32 outputs has 37,152 parameters including biases. The roughly 73 KiB figure assumes 16-bit storage. It is a sizing example, not a quality ceiling. Begin with whatever capacity learns reliably. Use short observation history or recurrence only if necessary. Export and preserve any history across contact and mode changes.

Outputs can be bounded joint-angle targets for torque-limited spring-damper motors. At each physics step the motor applies a limited torque proportional to position error minus a damping term proportional to joint speed. Avoid duplicate damping or applying torque twice. The same neutral offsets, gains, saturation and delay must operate during training and browser use. The critic estimates future rewards during training and does not belong in the browser.

### Curriculum and rewards

1. **Balance and weight transfer.** Randomise initial lean and small disturbances. Learn stable support. If exploration fails, temporarily assist balance and anneal assistance to zero. Measure only unsupported runs. [Yu, Turk and Liu](https://arxiv.org/pdf/1801.08093#page=7) give a reference-free precedent.
2. **Pursuit.** Vary headings, speeds, starts and reversals. Score the component of the zombie's own velocity toward the player over a short rolling window. A player walking towards a motionless zombie must not win it progress reward. Reduce requested closing speed at contact to avoid endless running in place. Keep the player as the objective while blocked. Test turns from rest with the target directly behind.
3. **Character.** Start from capable locomotion. Introduce a persistent constraint such as a weak ankle, limited hip drive or delayed correction. Encourage head and upper-body commitment toward the player while leaving foot placement free. Score windowed progress so pauses and surges can work, inspired by [FreeMusco](https://arxiv.org/html/2511.14205v1). Compare matched-speed silhouettes and retain the version that looks determined, heavy and unstable while remaining controllable.
4. **Reactive balance.** Vary push point, intensity, duration, direction and time relative to foot loading. Move from isolated perturbations to contact with the real player proxy. Include glancing checks, repeated contact, being pinned and a player who retreats. Reward re-establishing useful support and resuming pursuit. Avoid rewarding the fall itself or teaching the agent to dodge all contact.
5. **Get up.** Collect actual fallen states including velocity, joint configuration and support side. Start recovery training from this distribution plus varied prone, supine, twisted and side positions. Allow hands and knees to support the body. Reward sustained stable support followed by a useful step. Never terminate just for falling during this stage. [Learning to Get Up](https://tianxintao.github.io/get_up_control/) demonstrates progressively weakening a strong learner. End with the real deployed strength.
6. **Join the skills.** Train a single conditioned controller or retain separate locomotion and rise experts if more reliable. Start each skill from states the other actually produces. Include failed rises, partial recoveries, shifts in player bearing and another bump halfway up. If switching, use measured support and posture with hysteresis. Transfer real state, limit abrupt changes of motor commands and keep intent live. No elapsed-time transition may guarantee success. [APEX](https://arxiv.org/html/2602.11143v3) provides a useful precedent for training transitions and distilling experts.

Track effort, actuator saturation, damaging impacts, joint stops, action jitter and loaded-foot slip separately. Penalise skating on a loaded foot without suppressing a trailing toe scrape. A constant upright bonus can produce statues, a progress-only score can produce dives and a blanket non-foot contact penalty can prevent rising. Change one factor per ablation and retain failure recordings. Test on held-out starts, approaches, friction and speed combinations.

### Preserve a runnable controller

Save a versioned deployment bundle containing the physical model and asset identifiers, solver settings, actuator order, gains and limits, exact observation layout, coordinate conventions, normalisation statistics and clipping, action scaling, activation functions, weights, control interval, any recurrent initial state, and test vectors. Store both the latest resumable checkpoint and the best verified export. Pin the dependency versions and record seed, configuration and training step count.

For parity, first compare the same observation vectors in Python and the browser. Then replay one short open-loop action sequence in both engines to isolate contact differences. Finally compare closed-loop behaviour across held-out trials. Contact-rich trajectories may diverge over time. Investigate the first inconsistent state or command instead of requiring identical long recordings.

## When something fails

| Symptom | First check |
| --- | --- |
| Good in training, collapses on the web | Joint permutation, sign, coordinate frame, missing input normalisation, action scaling, solver step, observation timing and stale inference. |
| Zombie slides or looks weightless | Root writes, motion inherited from the render parent, foot collision shapes, friction, contact softness, implausible motor power and loaded-foot slip. |
| Player launches it every time or passes through it | Velocity overrides, capsule mass, force cap, initial overlap, collision masks, contact duration and tunnelling. |
| It gets up from a tidy pose but fails in play | Train from recorded messy impact states with residual motion. Inspect self-collision, hand grip and the transition back to locomotion. |
| It moves like a robot or repeats a signature fall | Compare different support legs at impact, vary damage constraints and check for hidden phase schedules, memorised starts or over-strong posture rewards. |
| It lies still because the episode would have ended | Remove failure termination from recovery training and continue scoring after renewed movement. Check the browser never auto-resets a fallen agent. |

## Deliver the lab

Keep a clear separation between shared body assets and controller specifications, training and evaluation, browser code, exported inference assets and test traces. Document the real build, launch, training, resume, export and evaluation commands once they exist. Include a short status note with the best checkpoint, what passed, examples of failures and the next concrete experiment. Never report a prototype or unmeasured target as complete.

Deliver a playable browser build, the repeatable training workflow and the [test evidence](docs/PHASE_1_ACCEPTANCE.md#evidence-to-deliver). If Tom's rig is still unavailable, show the complete working proxy lab and explicitly flag the remaining art integration.

**After Phase 1**, revisit learned prone dragging, richer impairments, tiny shared controllers, and eventually 6,000 individual zombies. The research brief proposes a separate model trained on the resulting poses and displacement for distant bodies. Compressing joint commands alone leaves the physics cost intact. Keep recordings useful for that future work, but never replace the Phase 1 zombie with a pose predictor.
