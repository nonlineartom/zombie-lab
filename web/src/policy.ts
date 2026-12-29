// Deterministic float32 MLP actor exported by train/export.py (v1) or train/zfast/export.py (v2). No critic, no sampling.
// Twin of BundleActor in train/zlab/bundle.py.
export interface BundleContext {
  layout: string[];
  /** vigour: absent from the first v2 bundles. lurch: how strongly the speed request surges and pauses (SpeedRequest in traits.ts); not an input. */
  defaults: { l_arm: number; r_arm: number; l_leg: number; r_leg: number; lean: number; reach: number; vigour?: number; neck?: number; lurch?: number };
  /** What the controller met in training. speed is before the body-size factor (Sim.speedScale). */
  trained: { speed: [number, number]; lean: [number, number]; reach: [number, number]; vigour?: [number, number]; neck?: [number, number]; limbs: boolean; min_arm: number; min_leg: number };
}

export interface PolicyBundle {
  bundle_version: number;
  policy_id: string;
  spec_version: number;
  /** Fields below marked "v2" are absent from the first controllers. */
  obs_version?: number; // v2
  terrain?: boolean | number; // how many of the last inputs are ground heights, 35 (true) or 51: see Sim.feel
  action_filter?: number; // v2
  /** Low vigour slows the muscles by up to this share (v2). */
  vig_muscle?: number;
  /** How much slower a weak leg folds and swings (v2). */
  limp_flex?: number;
  /** How long a fall knocks the strength out of it (1: 0.7 s lively to 2 s feeble), and whether it learned to live with a loose spine and slack arms (v2). */
  stun?: number;
  tone?: boolean;
  /** How much of a zombie's lean its spine has set into; above 0 also its slump to one side (v2). */
  stoop?: number;
  /** How much less the legs and the back have to give near the floor, so the arms must help it up (v2). */
  feeble?: number;
  body?: string | null; // null: the v1 mannequin, model/lab.xml
  bodies?: string[]; // v2: every body this one controller drives; all have the same motors
  context?: BundleContext; // v2
  label?: string | null;
  obs_dim: number;
  act_dim: number;
  activation: 'tanh' | 'elu' | 'relu';
  obs_mean: number[];
  obs_std: number[];
  obs_clip: number;
  layers: { in: number; out: number; w_b64: string; b_b64: string }[];
  speed_cmd: number;
  test_vectors: { obs: number[]; action: number[]; body?: string }[];
  meta: Record<string, unknown>;
}

function f32(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

export class Policy {
  id: string;
  speedCmd: number;
  private W: Float32Array[] = [];
  private B: Float32Array[] = [];
  private bufs: Float32Array[] = [];
  private mean: Float32Array;
  private std: Float32Array;
  private x: Float32Array;

  bundle: PolicyBundle;
  constructor(bundle: PolicyBundle) {
    this.bundle = bundle;
    this.id = bundle.policy_id;
    this.speedCmd = bundle.speed_cmd;
    this.mean = Float32Array.from(bundle.obs_mean);
    this.std = Float32Array.from(bundle.obs_std);
    this.x = new Float32Array(bundle.obs_dim);
    for (const l of bundle.layers) {
      const w = f32(l.w_b64), b = f32(l.b_b64);
      if (w.length !== l.in * l.out || b.length !== l.out) throw new Error('policy layer has the wrong size');
      this.W.push(w); this.B.push(b); this.bufs.push(new Float32Array(l.out));
    }
  }

  act(obs: Float32Array): Float32Array {
    const b = this.bundle, clip = b.obs_clip;
    let x = this.x;
    for (let i = 0; i < x.length; i++) {
      x[i] = Math.min(Math.max(Math.fround(Math.fround(obs[i] - this.mean[i]) / this.std[i]), -clip), clip); // float32 at each step, as numpy does it
    }
    const L = this.W.length;
    for (let l = 0; l < L; l++) {
      const w = this.W[l], bias = this.B[l], y = this.bufs[l], nin = x.length, nout = y.length;
      for (let o = 0; o < nout; o++) {
        let s = bias[o];
        const row = o * nin;
        for (let i = 0; i < nin; i++) s += w[row + i] * x[i];
        if (l < L - 1) {
          s = b.activation === 'tanh' ? Math.tanh(s) : b.activation === 'relu' ? Math.max(s, 0) : s > 0 ? s : Math.expm1(s);
        }
        y[o] = s;
      }
      x = y;
    }
    return x;
  }

  /** Physics bodies this controller drives. null is the v1 mannequin (model/lab.xml). */
  get bodies(): (string | null)[] {
    const list = this.bundle.bodies?.length ? this.bundle.bodies : [this.bundle.body ?? null];
    return list.map((b) => (b === 'v1' ? null : b));
  }

  get simOptions() {
    return { terrain: this.bundle.terrain === true ? 35 : Number(this.bundle.terrain ?? 0), obsVersion: this.bundle.obs_version ?? 1, actionFilter: this.bundle.action_filter ?? 0, vigMuscle: this.bundle.vig_muscle ?? 0, limpFlex: this.bundle.limp_flex ?? 0, stun: this.bundle.stun ?? 0, feeble: this.bundle.feeble ?? 0, contextLayout: this.bundle.context?.layout };
  }

  /** Largest absolute error against the Python outputs stored in the bundle. */
  selfTest(): number {
    let worst = 0;
    for (const t of this.bundle.test_vectors) {
      const a = this.act(Float32Array.from(t.obs));
      for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - t.action[i]));
    }
    return worst;
  }
}
