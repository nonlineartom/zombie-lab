# Smaller policies for four more bodies

[Try the crowd with the specialised policies](http://localhost:4173/horde.html?crowd=1000&near=23&seed=7&view=eyes&handoff&forward&travel&fight&defend&attention&footing&specialists). Press B to see which controller is active. The six ordinary walkers share a [compact policy](README.md). These four have different movements, input statistics or joint layouts. Each uses its own distilled weights.

The selector measures horizontal distance to the actual player. An ordinary walker or crawler enters the compact tier at 3 m and returns to full control inside 2.2 m. The other three enter at 4 m and return inside 3.2 m. Unstable posture, elevated ground, a fall or a recent collision keeps the full network active. The hold after a collision lasts 20 decisions (0.4 s). Invalid or stale exports fall back to the original policy. [Runtime checks](../../web/src/student.ts) include checkpoint identity and normalisation.

## Matched trials

Each row below links to 100 paired seeds per condition beginning at seed 516731. Times are median microseconds for a single forward pass of each network on this machine. Both paths used the same WebAssembly SIMD engine. The walking speeds compare the original policy with the automatic selector.

| Body | Original → compact coefficients | Inference µs | Walk speed m/s |
| --- | ---: | ---: | ---: |
| [Mutant](reduced_mutant_arm/test-516731.json) | 150,554 → 50,714 | 16.20 → 5.85 | 0.519 → 0.518 |
| [Crawler](reduced_legless/test-516731.json) | 88,846 → 28,766 | 10.05 → 3.72 | 0.164 → 0.165 |
| [Giant](reduced_bloated_giant/test-516731.json) | 150,554 → 50,714 | 16.44 → 5.92 | 0.343 → 0.341 |
| [One-armed walker](robust_one_arm/test-516731.json) | 148,761 → 65,561 | 17.80 → 8.05 | 0.755 → 0.761 |

| Passes out of 400 | Original | Automatic |
| --- | ---: | ---: |
| Nine-second walk | 400 | 399 |
| Catch a stationary player | 395 | 395 |
| Catch a manoeuvring player | 270 | 274 |
| Remain standing after a bump | 392 | 392 |
| Yield to a charge and return | 299 | 300 |
| Rise | 400 | 400 |

The giant never satisfied the displacement requirement in the charge test with either controller. The [stalker candidate](robust_lanky_stalker/test-516731.json) fell on 50 ordinary walks compared with 41 for the original. It is excluded. The stalker retains its full controller. Each detailed actor still pays the cost of full physics. See [handoffs](../promotion/specialist/README.md) for the separate method of distributing a limited number of physical slots.

## Reproduce

Training writes experiment files under this directory. These commands assume the lab environment and teacher bundles are installed. To check only the shipped weights run the final two commands from the web directory.

```sh
cd train
.venv/bin/python student_distill.py --name reduced_mutant_arm --teacher mutant_arm_preview --hidden 192,128 --walk-focus --threads 2
.venv/bin/python student_distill.py --name reduced_legless --teacher legless_preview --hidden 144,112 --walk-focus --threads 2
.venv/bin/python student_distill.py --name reduced_bloated_giant --teacher bloated_giant_preview --hidden 192,128 --walk-focus --threads 2
.venv/bin/python student_distill.py --name robust_one_arm --teacher one_arm_preview --hidden 224,160 --seed 3763 --walk-focus --threads 2
cd ../web
for run in reduced_mutant_arm reduced_legless reduced_bloated_giant robust_one_arm
do
  base=../evidence/student/$run
  node --no-wasm-tier-up tests/student.mjs "$base/round5.json" 100 "$base/test-516731.json" teacher,hybrid 516731
done
node --no-wasm-tier-up scripts/export-specialists.mjs --check
node --no-wasm-tier-up tests/specialists.mjs
```

Remove `--check` to rebuild the bundle after reviewing a fresh evaluation. The export check compares the packaged coefficients with the archived final rounds. Retraining may produce different coefficients or timestamps.
