// 16 independent output rows at a time, preserving each dot product's exact
// addition order. This also shares the packed weights across all actors using
// one Policy. Like Policy.act, output scratch is valid until the next call.
// See tests/fastPolicy.c for the entire kernel and how to rebuild these bytes.
import type { Policy } from '../../web/src/policy.ts';

const KERNEL = 'AGFzbQEAAAABCQFgBX9/f39/AAMCAQAFAwEAAQYHAX8BQYAICwcSAgZtZW1vcnkCAAVkZW5zZQAACsgEAcUEBAJ/CHsCfwF7AkAgBEEBSA0AQQAhBQJAIANBAEoNAANAIAIgAP0ABAD9CwQAIAJB8ABqIABB8ABq/QAEAP0LBAAgAkHgAGogAEHgAGr9AAQA/QsEACACQdAAaiAAQdAAav0ABAD9CwQAIAJBwABqIABBwABq/QAEAP0LBAAgAkEwaiAAQTBq/QAEAP0LBAAgAkEgaiAAQSBq/QAEAP0LBAAgAkEQaiAAQRBq/QAEAP0LBAAgAEGAAWohACACQYABaiECIARBf2oiBA0ADAILCwNAIABBgAFqIQYgAP0ABHAhByAA/QAEYCEIIAD9AARQIQkgAP0ABEAhCiAA/QAEMCELIAD9AAQgIQwgAP0ABBAhDSAA/QAEACEOIAEhDyADIRADQCAOIA/9CgMAIhEgBv0ABAD98gH98AEhDiAHIBEgBkHwAGr9AAQA/fIB/fABIQcgCCARIAZB4ABq/QAEAP3yAf3wASEIIAkgESAGQdAAav0ABAD98gH98AEhCSAKIBEgBkHAAGr9AAQA/fIB/fABIQogCyARIAZBMGr9AAQA/fIB/fABIQsgDCARIAZBIGr9AAQA/fIB/fABIQwgDSARIAZBEGr9AAQA/fIB/fABIQ0gD0EIaiEPIAZBgAFqIgAhBiAQQX9qIhANAAsgAiAH/QsEcCACIAj9CwRgIAIgCf0LBFAgAiAK/QsEQCACIAv9CwQwIAIgDP0LBCAgAiAN/QsEECACIA79CwQAIAJBgAFqIQIgBUEBaiIFIARHDQALCws=';
const TILE = 16;

type Engine = { act(obs: Float32Array): Float32Array };
type Dense = (weights: number, x: number, y: number, inputs: number, tiles: number) => void;
const engines = new WeakMap<Policy, Engine>();
let kernel: WebAssembly.Module | undefined;

function bytes(encoded: string) {
  const s = atob(encoded), array = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) array[i] = s.charCodeAt(i);
  return array;
}

function accelerate(policy: Policy): Engine {
  kernel ??= new WebAssembly.Module(bytes(KERNEL));
  const wasm = new WebAssembly.Instance(kernel);
  const dense = wasm.exports.dense as Dense;
  const memory = wasm.exports.memory as WebAssembly.Memory;
  const b = policy.bundle;
  const mean = Float32Array.from(b.obs_mean), std = Float32Array.from(b.obs_std);
  const lanes = Math.ceil(Math.max(b.obs_dim, ...b.layers.map(l => l.out)) / TILE) * TILE;
  let count = 2 * lanes;
  const layers = b.layers.map(l => {
    const start = count, tiles = Math.ceil(l.out / TILE);
    count += (l.in + 1) * tiles * TILE;
    return { start, tiles, inputs: l.in, outputs: l.out };
  });
  const pages = Math.ceil(count * 8 / 65536);
  if (pages > memory.buffer.byteLength / 65536) memory.grow(pages - memory.buffer.byteLength / 65536);
  const all = new Float64Array(memory.buffer), x = all.subarray(0, lanes), y = all.subarray(lanes, lanes * 2);
  const result = new Float32Array(b.act_dim);
  b.layers.forEach((l, k) => {
    const w = new Float32Array(bytes(l.w_b64).buffer), bias = new Float32Array(bytes(l.b_b64).buffer);
    for (let o = 0; o < l.out; o++) {
      const index = layers[k].start + Math.floor(o / TILE) * (l.in + 1) * TILE + o % TILE;
      all[index] = bias[o];
      for (let i = 0; i < l.in; i++) all[index + (i + 1) * TILE] = w[o * l.in + i];
    }
  });
  return {
    act(obs: Float32Array) {
      for (let i = 0; i < b.obs_dim; i++) {
        const v = Math.fround(Math.fround(obs[i] - mean[i]) / std[i]);
        x[i] = Math.fround(Math.min(Math.max(v, -b.obs_clip), b.obs_clip));
      }
      for (let k = 0; k < layers.length; k++) {
        const { start, inputs, outputs, tiles } = layers[k];
        dense(start * 8, x.byteOffset, y.byteOffset, inputs, tiles);
        if (k === layers.length - 1) {
          for (let o = 0; o < outputs; o++) result[o] = y[o];
        } else {
          for (let o = 0; o < outputs; o++) {
            const v = y[o];
            x[o] = Math.fround(b.activation === 'tanh' ? Math.tanh(v) : b.activation === 'relu' ? Math.max(v, 0) : v > 0 ? v : Math.expm1(v));
          }
        }
      }
      return result;
    },
  };
}

/** Identical call contract to Policy.act. Lack of SIMD, CSP restrictions,
 * insufficient memory or a single mismatched self-test uses the original. */
export function createFastPolicy(policy: Policy): Engine {
  const prior = engines.get(policy);
  if (prior) return prior;
  let engine: Engine = policy;
  try {
    const candidate = accelerate(policy);
    const match = policy.bundle.test_vectors.every(t => {
      const obs = Float32Array.from(t.obs), ref = policy.act(obs), output = candidate.act(obs);
      return ref.length === output.length && ref.every((v, i) => Object.is(v, output[i]));
    });
    if (match) engine = candidate;
  } catch { /* This optimization is optional. */ }
  engines.set(policy, engine);
  return engine;
}
