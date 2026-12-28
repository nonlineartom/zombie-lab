# Repeatability of the platform experiment

The development and minified worker tests used Chrome 159.0.8154.113 and Node 26.0.0 on the same Apple silicon Mac. Both load the local MuJoCo 4.2.0 solver, the same 11 controllers and public/platform.json. Each starts at tick zero, advances the solver independently and takes a sample every four 5 ms steps. The worker sends the measured arrays after finishing. No poses, actions or recorded results are supplied to the worker.

| Trial | Elapsed simulation | Float64 values compared | Result |
| --- | ---: | ---: | --- |
| [Original browser trigonometry](probe-22133-490-legacy-build.json), seed 22133 | 9.8 s | 725,698 | Diverged on reset. Browser missed by 0.726 m |
| [Production worker](probe-22133-625-build.json), seed 22133 | 12.5 s | 925,228 | All bytes identical. Right hand struck the player at 9.375 s, 159.53 N |
| [Production worker](probe-7-600-build.json), seed 7 | 12 s | 888,278 | All bytes identical. Both missed by 0.714 m |

The [initial trace](probe-22133-490-trace.json) identified a last-bit difference in spawn angle calculation. Before the fix, a quaternion component differed by 1.11 × 10⁻¹⁶ before any controller ran. The first motor difference appeared 158 decisions later. The negative control substitutes native browser atan2, sine and cosine for the three spawn functions only. It reproduces the divergence.

[spawnTrig.ts](../../web/src/spawnTrig.ts) computes the initial bearing and quaternion using bounded fdlibm polynomials and the original trainer’s multiply-add rounding. The existing controller, collision solver, initial position sampler, rewards and post-reset dynamics run unchanged. The [early polynomial comparison](trig.json) records why matching the rounding was useful. The [integrated check](current-angles.json) matched original ARM Node on six million angle evaluations.

## Reproduce

From the web directory with the local assets synced, run

```sh
node tests/platform-parity-angle.mjs wide
node tests/platform-parity.mjs 22133 625 build check
node tests/platform-parity.mjs 7 600 build check
node tests/platform-parity.mjs 22133 490 build legacy
```

The check compares all qpos, qvel, ctrl, qacc and sensordata bytes, verifies finite values and compares the first strike. The optional trace flag logs selected scalar math differences. Omit build for the development worker. The browser jobs use an isolated temporary Chrome profile and local Vite server. The CHROME environment variable can point to a different executable.

These are measured cross-runtime checks of two trajectories. They neither establish universal cross-browser determinism nor estimate how often the policy succeeds on new starts. Other transcendental functions remain native and can differ at the last bit.
