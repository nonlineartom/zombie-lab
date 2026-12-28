# Exact CPU inference for the horde

The deployed engine lives in [fastPolicy.ts](../../web/src/fastPolicy.ts). No model retraining or changes to the motion controller were required. The same kernel serves the original policies and the optional compact student. Each JavaScript realm compiles one WebAssembly module and each distinct policy object owns one packed matrix and scratch buffer. Repeated uses of a family policy share that buffer.

## Why precision survives

The source weights, bias and normalized input components are already float32. Hidden activations round to float32 before the next layer. The new kernel keeps weights at this original precision in memory and widens adjacent pairs into float64 registers on use. Products of two finite float32 values require at most 48 significant bits, well within the 53 significant bits and exponent range of a float64. The product is therefore exact in a double. A fused multiply-add and a multiply followed by an add round the same way. The accumulator visits columns in the original order. Each SIMD lane computes a different output.

The first call checks for relaxed SIMD. Environments without it retain the original portable SIMD implementation. If WebAssembly fails entirely or an embedded action vector differs even by one bit, the engine uses the original JavaScript policy. The startup check and automatic selector remain independent. The selector still restores full controllers at contact and during recovery.

## Paired measurements

[Raw results](run.log) were collected on one Apple M5 Pro CPU thread with Node 26.0.0. Times are milliseconds. Network medians use 24 warmed blocks of real observations from the physics solver, alternating engine order. The six-student row fixes all six eligible walkers to the smaller policy so both engines see identical work.

| Work per decision | Previous SIMD | Compact SIMD | Reduction |
| --- | ---: | ---: | ---: |
| Eleven full policies | 0.3184 | 0.2205 | 30.7% |
| Six students and five specialists | 0.2124 | 0.1489 | 29.9% |
| One family network | 0.0236 | 0.0189 | 20.1% |
| One student | 0.0084 | 0.0072 | 13.6% |
| Full horde tick including physics, mean | 2.2989 | 2.1732 | 5.5% |
| Adaptive horde tick including physics, mean | 2.3195 | 2.2221 | 4.2% |

The last two rows include navigation, sensing, contacts and four physics steps, with no rendering or browser messaging. Each row compares identical controllers, changing only the inference implementation. The adaptive row uses the actual distance and stability selector, which chose a student for 4,819 of 24,750 actions. Different controller choices change trajectories and contact costs, so compare across columns within each row. Timings vary with competing work and cache state.

After precomputing layer addresses at load time, a [repeat on the deployed source](run-final.log) kept the physical trajectories identical. Under higher background load, eleven full inferences took 0.468 to 0.312 ms and the six-student group took 0.297 to 0.188 ms. Mean complete tick savings were 7.9% with full controllers and 6.4% with the selector. Both runs support a roughly one-third cut in inference cost on this runtime.

WASM linear memory across the six original policies plus one student falls from **7.00 to 3.69 MiB** including scratch and page rounding. This is one allocation category. The model JSON, JavaScript reference policy, physics and renderer use separate memory.

## Validation

- Both SIMD implementations reproduced the JavaScript outputs in 5,500 evaluations of 2,750 recorded observations, once with the original roster and once with the six eligible student substitutions.
- Seeds 7, 10 and 27 ran from reset for 15 seconds each, with and without adaptive student selection. Every qpos, qvel and ctrl value matched exactly over 4,500 paired ticks. Zero solver warnings.
- The independent regression covers all 13 exported policies, additional ReLU and tanh cases, large inputs, module reuse, output mismatch, and fallbacks with relaxed SIMD or all WebAssembly disabled.

## Reproduction

Run from `web/` with a Node build supporting native TypeScript stripping.

```sh
node tests/emitDense.mjs
node tests/fastPolicyParity.mjs
node tests/fastPolicy.mjs
node tests/studentSelector.mjs
node ../evidence/kernel/run.mjs
```

[base.ts](base.ts) freezes the original implementation for the paired comparison. The [emitter](../../web/tests/emitDense.mjs) returns the exact bytes checked into the live engine without requiring a C toolchain. The previous kernel is described by [fastPolicy.c](../../web/tests/fastPolicy.c).

## Alternatives and runtime limits

Tested output tiles between 8 and 64, one to four columns per loop, float32 versus float64 weight storage, and multiply-add versus separate arithmetic. The 16-row compact path consistently improved both families and supports the student’s 176-neuron layer without padding. A 32-row path was slightly faster on some large-model runs, but pads the first student layer to 192. The live code retains one 16-row layout to keep one compiled module and consistent packing.

This Mac’s standalone JavaScriptCore reported that relaxed SIMD was unavailable. Its [separate process tests](jsc-final.log) passed the full recorded observation set on the existing SIMD fallback. The [alternative portable compact layout](jsc-independent.log) was slower than the original layout on that runtime, so it was left out. The compact memory and timing gains are specific to engines supporting the new kernel. A browser’s frame rate also depends on rendering, physics load, scene density and thermal conditions.

For an independent Apple JavaScriptCore check, the following use the local system CLI. These commands do not open a browser.

```sh
node ../evidence/kernel/stream.mjs
ONLY=stock node ../evidence/kernel/jsc.mjs
ONLY=native node ../evidence/kernel/jsc.mjs
```
