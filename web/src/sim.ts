// Zombie Lab physics + controller conventions. TypeScript twin of train/zlab/core.py.
// Runs in the browser and in Node (parity tests). Keep the two files in step; spec/controller_spec.json documents both.
import type { MainModule, MjModel, MjData } from '@mujoco/mujoco';

export interface ControllerSpec {
  spec_version: number;
  physics_dt: number;
  substeps: number;
  control_dt: number;
  zombie: { n_act: number; q0: number[] };
  player: {
    eye_height: number;
    kv: number;
    walk_speed: number;
    walk_force_cap: number;
    run_speed: number;
    run_force_cap: number;
  };
  observation: { dim: number; clip: number };
}

const OBJ_BODY = 1, OBJ_JOINT = 3, OBJ_GEOM = 5, OBJ_SITE = 6, OBJ_ACTUATOR = 19, OBJ_SENSOR = 20, OBJ_KEY = 24;

/** Conventions that differ between controllers; both come from the policy bundle. */
export interface SimOptions {
  /** 1: the first controllers. 2: touch in body weights, plus context values appended (see `ctx`). */
  obsVersion?: number;
  /** How many ground heights the controller feels after the usual inputs: 0, 35 or 51 (Sim.feel). */
  terrain?: number;
  /** Obs v2: names of the context values, in the order this controller expects (bundle.context.layout). */
  contextLayout?: string[];
  /** Low-pass on the action: applied = f * previous + (1 - f) * new. 0 turns it off. */
  actionFilter?: number;
  /** How much low vigour slows the muscles: top speed x (1 - vigMuscle (1 - vigour)). The neck is left alone. */
  vigMuscle?: number;
  /** How much slower the weaker leg folds and swings once he is on his feet (hip and knee flexors only): top speed x max(1 - limpFlex x how much weaker it is than the other leg, 0.2). It still pushes at normal speed. */
  limpFlex?: number;
  /** How long a fall knocks the strength out of it: 0 not at all, 1 from 0.7 s (lively) to 2 s (feeble), then 0.8 s to come back. */
  stun?: number;
  /** How much less the legs and the back have to give near the floor (0 to 1). */
  feeble?: number;
}

/** One generated body's contiguous motor and touch channels in a Pack's shared world. */
export interface SimSlice {
  model: MjModel;
  data: MjData;
  suffix: string;
  firstMotor: number;
  firstTouch: number;
  nAct: number;
  nTouch: number;
}
/** Order of the four limb strengths everywhere: context vector, setContext, UI. */
export const LIMBS = ['l_arm', 'r_arm', 'l_leg', 'r_leg'] as const;
/** The context of core.py today. The first obs v2 bundles have no vigour; each bundle carries its own layout. */
export const CONTEXT_LAYOUT = [...LIMBS, 'neck', 'lean', 'reach', 'vigour', 'rest_pelvis_z', 'rest_head_z', 'log_mass_over_70'];

export const SCAN_X = [-0.35, 0, 0.2, 0.4, 0.62, 0.9, 1.25], SCAN_Y = [-0.45, -0.2, 0, 0.2, 0.45];
/** Parts of the zombie that make their own noise on the floor. Trunk is everything that is not a limb. */
export const PARTS = ['l_foot', 'r_foot', 'l_hand', 'r_hand', 'l_leg', 'r_leg', 'l_arm', 'r_arm', 'trunk'] as const;
/** What the solver found in the last physics step. Refilled in place by Sim.scanContacts. */
export interface ContactReport {
  /** World-frame force of the player on the zombie, N. The player gets the opposite. */
  pair: Float64Array;
  pairContacts: number;
  /** Per part (order of PARTS): vertical force from the floor, N, and power lost to sliding on it, W. */
  load: Float64Array;
  rub: Float64Array;
}

export class Sim {
  mj: MainModule;
  model: MjModel;
  data: MjData;
  spec: ControllerSpec;
  nAct: number;
  obsDim: number;
  substeps: number;
  dt: number;
  pelvis: number;
  playerBody: number;
  rootQ: number;
  rootV: number;
  pxQ: number; pyQ: number; pxV: number; pyV: number;
  actPx: number; actPy: number;
  readonly suffix: string;
  readonly firstMotor: number;
  readonly firstTouch: number;
  /** Local terrain datum. Only the inputs and posture tests are floor-relative. Never changes a body position. */
  groundZ = 0;
  /** Height of the ground at a point, m. Set it wherever the floor is not flat: a terrain controller feels ahead with it, and every height is taken from it. */
  ground: ((x: number, y: number) => number) | null = null;
  /** Ground under the player, smoothed. */
  playerGround = 0;
  private feels = 0; private feelers: number[] = []; private feltAt = -1; private felt = new Float64Array(51); private scanK = 1; private legged = true;
  private playerZ: number;
  private moving_!: Int32Array; private groundLoad = new Map<number, number>();
  /** Normal force on each piece of uneven ground at the last scanContacts, N. */
  eachGroundLoad(f: (geom: number, force: number) => void) { this.groundLoad.forEach((v, g) => f(g, v)); }
  jq: Int32Array; jv: Int32Array;
  lo: Float64Array; hi: Float64Array; q0: Float64Array; scale: Float64Array;
  nTouch: number;
  playerRefZ: number;
  prevAction: Float64Array;
  geomBody: Int32Array;
  bodyRoot: Int32Array;
  /** Names of the touch sensors, in sensordata order. */
  readonly touchNames: string[];
  /** Keyframe "start" of this body: how it lies or stands before it first moves. -1: the rest pose. */
  readonly startKey: number;
  private headRef: number;
  private chest: number;
  private restHead: number;
  private restPelvis: number;
  private geomPart: Int8Array;
  readonly contacts: ContactReport = { pair: new Float64Array(3), pairContacts: 0, load: new Float64Array(PARTS.length), rub: new Float64Array(PARTS.length) };
  private f6: any;
  /** How long it has lain still and how long it has been moving again (control intervals), and whether its motors are being stirred: see stir(). */
  private still = 0;
  private moving = 0;
  stirring = false;
  /** Seconds with the head low after which the twitch comes whether it moves or not, until it is up: frees one wedged against a wall. 0: never. Not for one that barely can rise (the giant: it undoes his heave). Per zombie: `stir` in model/characters.json. */
  stirAfter = 0;
  private lowFor = 0;
  private R = new Float64Array(9);
  private obs: Float32Array;
  /** last player drive force (N), world x/y */
  driveForce: [number, number] = [0, 0];
  obsVersion: number;
  actionFilter: number;
  vigMuscle: number;
  limpFlex: number;
  stun: number;
  feeble: number;
  /** Dead weight, see tone(): share of its stiffness the spine keeps on its feet, and how slack its arms hang until the player is near. */
  spine = 1;
  slack = 0;
  /** The spine has set bent: forward, and to the left (rad). */
  stoop = 0;
  side = 0;
  /** Seconds of a knock-out still to run, and whether it was standing. */
  out = 0;
  private tall = false;
  private toned = -1;
  private own: number[] = [1, 1, 1, 1, 1];
  private overall = 1;
  private lumbar: number[] = [];
  private bend: number[] = [];
  private gain0: Float64Array;
  private bias0: Float64Array;
  totalMass: number;
  /** limb of each motor: -1 trunk, 0 left arm, 1 right arm, 2 left leg, 3 right leg, 4 neck */
  limb: Int8Array;
  hasLimb: boolean[];
  private force0: Float64Array;
  /** Peak torque of each motor right now (strengths applied), and the joint speed at which its muscle has no force left (0: no such limit). */
  private limit: Float64Array;
  private wmax: Float64Array;
  private hasMuscle = false;
  /** 1 for the hip and knee motors that fold a leg (their positive angle folds it). */
  private flexor: Uint8Array;
  /** By limb: how much weaker this leg is than the other, as last set; 0 for arms and neck. */
  private weaker = [0, 0, 0, 0, 0];
  /** obs v2: strength of the four limbs, lean (rad), reach (0-1), vigour (0-1), rest pelvis height, rest head height, log(mass / 70); order in ctxLayout */
  ctx: Float64Array;
  readonly ctxLayout: readonly string[];

  constructor(mj: MainModule, xml: string | SimSlice, spec: ControllerSpec, opts: SimOptions = {}) {
    this.mj = mj;
    this.spec = spec;
    this.obsVersion = opts.obsVersion ?? 1;
    this.actionFilter = opts.actionFilter ?? 0;
    this.vigMuscle = opts.vigMuscle ?? 0;
    this.limpFlex = opts.limpFlex ?? 0;
    this.stun = opts.stun ?? 0;
    this.feeble = opts.feeble ?? 0;
    if (this.obsVersion !== 1 && this.obsVersion !== 2) throw new Error(`observation version ${this.obsVersion} is not supported`);
    this.ctxLayout = this.obsVersion === 2 ? opts.contextLayout ?? CONTEXT_LAYOUT : [];
    const strange = this.ctxLayout.filter((k) => !CONTEXT_LAYOUT.includes(k));
    if (strange.length) throw new Error(`This page is older than the controller: it does not know ${strange.join(', ')}`);
    this.ctx = new Float64Array(this.ctxLayout.length);
    const slice = typeof xml === 'string' ? null : xml;
    this.model = typeof xml === 'string' ? mj.MjModel.from_xml_string(xml) : xml.model;
    this.data = slice?.data ?? new mj.MjData(this.model);
    this.suffix = slice?.suffix ?? '';
    this.firstMotor = slice?.firstMotor ?? 0;
    this.firstTouch = slice?.firstTouch ?? 0;
    const m = this.model;
    this.dt = spec.physics_dt;
    if (Math.abs(m.opt.timestep - this.dt) > 1e-12) throw new Error('model timestep does not match controller spec');
    this.substeps = spec.substeps;
    this.nAct = slice?.nAct ?? m.nu - 2;
    this.nTouch = slice?.nTouch ?? m.nsensordata;
    this.feels = opts.terrain ?? 0;
    this.obsDim = 18 + 3 * this.nAct + this.nTouch + this.ctx.length + this.feels;
    const id = (type: number, name: string) => {
      const i = mj.mj_name2id(m, type, name);
      if (i < 0) throw new Error(`model has no ${name}`);
      return i;
    };
    this.pelvis = id(OBJ_BODY, 'pelvis' + this.suffix);
    this.playerBody = id(OBJ_BODY, 'player');
    const qadr = m.jnt_qposadr as Int32Array, dadr = m.jnt_dofadr as Int32Array;
    const root = id(OBJ_JOINT, 'root' + this.suffix), jx = id(OBJ_JOINT, 'player_x'), jy = id(OBJ_JOINT, 'player_y');
    this.playerZ = slice ? qadr[id(OBJ_JOINT, 'player_z')] : -1;
    this.rootQ = qadr[root]; this.rootV = dadr[root];
    this.pxQ = qadr[jx]; this.pyQ = qadr[jy]; this.pxV = dadr[jx]; this.pyV = dadr[jy];
    this.actPx = id(OBJ_ACTUATOR, 'a_player_x'); this.actPy = id(OBJ_ACTUATOR, 'a_player_y');
    const n = this.nAct;
    this.jq = new Int32Array(n); this.jv = new Int32Array(n);
    this.lo = new Float64Array(n); this.hi = new Float64Array(n);
    this.q0 = new Float64Array(n); this.scale = new Float64Array(n);
    const trn = m.actuator_trnid as Int32Array, range = m.jnt_range as Float64Array;
    for (let i = 0; i < n; i++) {
      const j = trn[2 * (this.firstMotor + i)];
      this.jq[i] = qadr[j]; this.jv[i] = dadr[j];
      this.lo[i] = range[2 * j]; this.hi[i] = range[2 * j + 1];
      this.scale[i] = Math.max(Math.abs(this.lo[i] - this.q0[i]), Math.abs(this.hi[i] - this.q0[i]));
    }
    this.playerRefZ = (m.site_pos as Float64Array)[3 * id(OBJ_SITE, 'player_ref') + 2];
    this.prevAction = new Float64Array(n);
    this.geomBody = Int32Array.from(m.geom_bodyid as Int32Array);
    this.bodyRoot = Int32Array.from(m.body_rootid as Int32Array);
    this.moving_ = Int32Array.from(m.body_mocapid as Int32Array);
    this.f6 = new mj.DoubleBuffer(6);
    this.obs = new Float32Array(this.obsDim);
    this.totalMass = (m.body_subtreemass as Float64Array)[this.pelvis];
    this.limb = new Int8Array(n).fill(-1);
    this.legged = Array.from({ length: n }, (_, i) => mj.mj_id2name(m, OBJ_ACTUATOR, this.firstMotor + i)).some((s) => /^a_[lr]_knee/.test(s));
    this.feelers = ['l', 'r'].map((s) => mj.mj_name2id(m, this.legged ? OBJ_BODY : OBJ_SITE, this.legged ? `${s}_foot${this.suffix}` : `${s}_hand_touch${this.suffix}`)).filter((k) => k >= 0);
    this.scanK = this.legged ? Math.min(Math.max((m.qpos0 as Float64Array)[this.rootQ + 2], 0.55), 1.5) : 0.8;
    this.flexor = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const name = mj.mj_id2name(m, OBJ_ACTUATOR, this.firstMotor + i), side = name.slice(2, 4);
      if (/neck/.test(name)) this.limb[i] = 4;
      if (/lumbar/.test(name)) { this.lumbar.push(i); this.bend.push(/_y/.test(name) ? 1 : /_x/.test(name) ? 2 : 0); }
      if (/_hip_y|_knee/.test(name)) this.flexor[i] = 1;
      if (side === 'l_' || side === 'r_') this.limb[i] = (/shoulder|elbow|wrist/.test(name) ? 0 : 2) + (side === 'r_' ? 1 : 0);
    }
    this.hasLimb = LIMBS.map((_, k) => this.limb.includes(k));
    const original = (v: Float64Array) => v.slice(this.firstMotor * (v.length / m.nu), (this.firstMotor + n) * (v.length / m.nu));
    this.force0 = original(m.actuator_forcerange as Float64Array);
    this.gain0 = original(m.actuator_gainprm as Float64Array); this.bias0 = original(m.actuator_biasprm as Float64Array);
    this.limit = Float64Array.from({ length: n }, (_, i) => this.force0[2 * i + 1]);
    const nu = m.nuser_actuator as number, user = m.actuator_user as Float64Array;
    this.wmax = Float64Array.from({ length: n }, (_, i) => (nu > 0 ? user[(this.firstMotor + i) * nu] : 0));
    this.hasMuscle = this.wmax.some((w) => w > 0);
    this.touchNames = Array.from({ length: this.nTouch }, (_, i) => {
      const name = mj.mj_id2name(m, OBJ_SENSOR, this.firstTouch + i);
      return this.suffix ? name.slice(0, -this.suffix.length) : name;
    });
    this.startKey = m.nkey > 0 ? mj.mj_name2id(m, OBJ_KEY, 'start') : -1;
    this.geomPart = new Int8Array(m.ngeom).fill(-1);
    for (let g = 0; g < m.ngeom; g++) {
      if (this.bodyRoot[this.geomBody[g]] !== this.pelvis) continue;
      const name = mj.mj_id2name(m, OBJ_GEOM, g) ?? '', side = name.slice(0, 2);
      const part = side !== 'l_' && side !== 'r_' ? 'trunk' : side + (/foot|toe|heel/.test(name) ? 'foot' : /hand/.test(name) ? 'hand' : /thigh|shin|leg/.test(name) ? 'leg' : 'arm');
      this.geomPart[g] = PARTS.indexOf(part as (typeof PARTS)[number]);
    }
    this.headRef = id(OBJ_SITE, 'head_ref' + this.suffix);
    this.chest = id(OBJ_BODY, 'chest' + this.suffix);
    if (!slice) mj.mj_forward(m, this.data); // Pack has already computed the whole bind pose.
    this.restHead = (this.data.site_xpos as Float64Array)[3 * this.headRef + 2];
    this.restPelvis = (m.qpos0 as Float64Array)[this.rootQ + 2];
    if (this.obsVersion === 2) {
      const headRest = this.restHead, pelvisRest = this.restPelvis;
      this.tell({ ...Object.fromEntries(LIMBS.map((k, i) => [k, Number(this.hasLimb[i])])), neck: 0.3, lean: 0.3, reach: 0.5, vigour: 0.5, rest_pelvis_z: pelvisRest, rest_head_z: headRest, log_mass_over_70: Math.log(this.totalMass / 70) });
    }
  }

  /** Frees the WASM memory of this world. The object is unusable afterwards. */
  dispose() {
    this.f6.delete();
    if (this.suffix) return; // shared model and data are owned by Pack
    this.data.delete();
    this.model.delete();
  }

  /** Requested speeds are drawn relative to body size in training (env_reset in train/zfast/zenv.c): multiply the trained range by this. */
  get speedScale(): number {
    return Math.sqrt(this.hasLimb[2] || this.hasLimb[3] ? (this.model.qpos0 as Float64Array)[this.rootQ + 2] : 0.35);
  }

  /** Strengths (order of LIMBS, then the neck; 1 = full) as real motor torque limits. */
  setStrengths(limbs: ArrayLike<number>, overall = 1) {
    this.own = Array.from({ length: 5 }, (_, k) => limbs[k] ?? 1); this.overall = overall; this.toned = -1;
    this.limits(limbs, overall);
  }

  private limits(limbs: ArrayLike<number>, overall: number) {
    const range = this.model.actuator_forcerange as Float64Array;
    this.weaker = Array.from({ length: 5 }, (_, k) => (k === 2 || k === 3 ? Math.max((limbs[5 - k] ?? 1) - (limbs[k] ?? 1), 0) : 0));
    for (let i = 0; i < this.nAct; i++) {
      const s = this.limb[i] >= 0 ? limbs[this.limb[i]] ?? 1 : 1;
      this.limit[i] = this.force0[2 * i + 1] * overall * s;
      range[2 * (this.firstMotor + i)] = this.force0[2 * i] * overall * s;
      range[2 * (this.firstMotor + i) + 1] = this.force0[2 * i + 1] * overall * s;
    }
  }

  /**
   * Dead weight. Twin of tone (zenv.c) and Lab.tone (core.py); once per control interval, just before the controller looks (observe calls it).
   * A fall knocks the strength out of it for a while. On its feet the spine is loose, and the arms hang dead until the player is near.
   * On the floor both are as before, so it can get up. Motor strength and stiffness only: nothing here touches the body.
   */
  private tone(unaware=false) {
    if (this.crawler || (this.spine >= 1 && this.slack <= 0 && this.stun <= 0 && this.feeble === 0 && this.out <= 0) || this.toned === this.data.time) return;
    this.toned = this.data.time;
    const vk = this.ctxLayout.indexOf('vigour'), h = ((this.data.site_xpos as Float64Array)[3 * this.headRef + 2] - this.groundZ) / this.restHead, p = ((this.data.qpos as Float64Array)[this.rootQ + 2] - this.groundZ) / this.restPelvis;
    if (this.out > 0) this.out = Math.max(this.out - this.substeps * this.dt, 0);
    if (h > 0.8 && p > 0.8) this.tall = true;
    else if (this.tall && h < 0.5) {
      this.tall = false;
      if (this.stun > 0) this.out = 0.8 + this.stun * (0.7 + 1.3 * (1 - (vk >= 0 ? this.ctx[vk] : 0.5)));
    }
    this.loosen(unaware);
  }

  private loosen(unaware=false) {
    const q = this.data.qpos as Float64Array, m = this.model, unit = (v: number) => Math.min(Math.max(v, 0), 1), stand = unit(((q[this.rootQ + 2] - this.groundZ) / this.restPelvis - 0.7) / 0.15);
    const g = this.out <= 0 ? 1 : this.out >= 0.8 ? 0.08 : 1 - (0.92 * this.out) / 0.8;
    const far = (unaware ? 1 : unit((Math.hypot(q[this.pxQ] - q[this.rootQ], q[this.pyQ] - q[this.rootQ + 1]) - 1.3) / 0.6)) * stand, arm = 1 - this.slack * far;
    this.tell({ l_arm: this.own[0] * arm, r_arm: this.own[1] * arm });
    this.limits([this.own[0] * arm, this.own[1] * arm, this.own[2], this.own[3], this.own[4]], this.overall * g);
    if (this.feeble !== 0) for (let i = 0; i < this.nAct; i++) if (this.limb[i] === -1 || this.limb[i] === 2 || this.limb[i] === 3) this.limit[i] *= 1 - this.feeble * (1 - stand); // near the floor legs and back have less to give, so the arms must help it up
    const k = 1 - (1 - this.spine) * stand, gain = m.actuator_gainprm as Float64Array, bias = m.actuator_biasprm as Float64Array, ng = gain.length / m.nu, nb = bias.length / m.nu;
    this.lumbar.forEach((i, n) => {
      const j = this.firstMotor + i;
      bias[nb * j] = this.gain0[ng * i] * k * stand * [0, this.stoop, -this.side][this.bend[n]];
      gain[ng * j] = this.gain0[ng * i] * k;
      bias[nb * j + 1] = this.bias0[nb * i + 1] * k; bias[nb * j + 2] = this.bias0[nb * i + 2] * k;
    });
  }

  /** The state of a trainer's zombie (zs_peek), for the parity test. */
  takeTone(misc: ArrayLike<number>) {
    this.own[0] = misc[8]; this.own[1] = misc[9]; this.spine = misc[10]; this.slack = misc[11]; this.tall = misc[13] > 0; this.stun = misc[14]; this.stoop = misc[15]; this.side = misc[16]; this.feeble = misc[17];
    this.out = misc[12]; this.toned = -1;
    if (!this.crawler) this.loosen();
  }

  /**
   * Muscle: full torque when still or lengthening, falling in a straight line to nothing at wmax while shortening, so no joint can
   * snap. Twin of Lab.muscle_limits (core.py) and muscle_limits (zenv.c). Runs before every physics step.
   */
  muscleLimits() {
    if (!this.hasMuscle) return;
    const range = this.model.actuator_forcerange as Float64Array, v = this.data.qvel as Float64Array;
    const vk = this.ctxLayout.indexOf('vigour'), slow = vk >= 0 ? 1 - this.vigMuscle * (1 - this.ctx[vk]) : 1;
    // The stiff leg of a stroke: tone comes with standing on it. Down on the floor the leg folds as before, so getting up is not touched.
    const stiff = this.limpFlex * Math.min(Math.max((((this.data.qpos as Float64Array)[this.rootQ + 2] - this.groundZ) / this.restPelvis - 0.7) / 0.15, 0), 1);
    for (let i = 0; i < this.nAct; i++) {
      let w = this.wmax[i] > 0 ? v[this.jv[i]] / (this.wmax[i] * (this.limb[i] === 4 ? 1 : slow)) : 0;
      range[2 * (this.firstMotor + i)] = -this.limit[i] * (w < 0 ? Math.max(1 + w, 0) : 1);
      if (w > 0 && this.flexor[i]) w /= Math.max(1 - stiff * this.weaker[this.limb[i]], 0.2); // the weaker leg folds and swings slowly, but pushes at normal speed
      range[2 * (this.firstMotor + i) + 1] = this.limit[i] * (w > 0 ? Math.max(1 - w, 0) : 1);
    }
  }

  /** Writes named context values; names this controller has no input for are left out. */
  private tell(values: Record<string, number>) {
    this.ctxLayout.forEach((k, i) => { if (k in values) this.ctx[i] = values[k]; });
  }

  /** Limb strengths, lean (rad), reach (0-1), vigour (0-1) and neck strength (0-1): told to the controller; strengths also set the motors. Obs v2 only. Survives reset(). */
  setContext(limbs: ArrayLike<number>, lean: number, reach: number, vigour = 0.5, neck = 1, spine = 1, slack = 0, stoop = 0, side = 0) {
    if (this.obsVersion !== 2) return;
    this.spine = spine; this.slack = slack; this.stoop = stoop; this.side = side;
    const s = LIMBS.map((_, k) => (this.hasLimb[k] ? limbs[k] : 0));
    this.tell({ ...Object.fromEntries(LIMBS.map((k, i) => [k, s[i]])), neck, lean, reach, vigour });
    this.setStrengths([...s, this.ctxLayout.includes('neck') ? neck : 1]);
  }

  /** Fresh start: the body's own "start" keyframe where it has one (the legless zombie lies on its belly), else the rest pose. */
  reset(playerX: number, playerY: number) { this.place(playerX, playerY, this.startKey); }

  /**
   * A fresh start on the floor instead of on its feet: dropped limp from knee height, lying on its back, front or side, its strength coming back after
   * a moment as after any fall. Setting the scene, like reset(); from here on physics alone moves it.
   */
  layDown(playerX: number, playerY: number) {
    this.reset(playerX, playerY);
    if (this.crawler) return;
    const q = this.data.qpos as Float64Array, r = this.rootQ, roll = [-Math.PI / 2, Math.PI / 2, 0.9][Math.floor(Math.random() * 3)], turn = Math.random() * 2 * Math.PI;
    const cp = Math.cos(roll / 2), sp = Math.sin(roll / 2), cy = Math.cos(turn / 2), sy = Math.sin(turn / 2);
    q[r + 3] = cy * cp; q[r + 4] = -sy * sp; q[r + 5] = cy * sp; q[r + 6] = sy * cp; // turned about the vertical, then tipped over
    q[r + 2] = 0.45 * this.restPelvis + 0.12;
    for (let i = 0; i < this.nAct; i++) q[this.jq[i]] = Math.min(Math.max(0.2 + 0.25 * (Math.random() * 2 - 1), this.lo[i]), this.hi[i]);
    this.mj.mj_forward(this.model, this.data);
    let low = Infinity; const x = this.data.geom_xpos as Float64Array, s = this.model.geom_size as Float64Array;
    for (let g = 0; g < this.model.ngeom; g++) if (this.bodyRoot[this.geomBody[g]] === this.pelvis) low = Math.min(low, x[3 * g + 2] - Math.max(s[3 * g], s[3 * g + 1]));
    q[r + 2] += 0.03 - low; // clear of the floor
    for (let i = 0; i < this.nAct; i++) this.prevAction[i] = Math.min(Math.max((q[this.jq[i]] - this.q0[i]) / this.scale[i], -1), 1);
    this.out = 1.8; this.toned = -1;
    this.mj.mj_forward(this.model, this.data);
  }

  /** The pose all joint angles are measured from, whatever the body starts in. Skins are bound to it. */
  restPose(playerX: number, playerY: number) { this.place(playerX, playerY, -1); }

  private place(playerX: number, playerY: number, key: number) {
    if (this.suffix) throw new Error('Reset the shared world with Pack.reset()');
    if (key >= 0) this.mj.mj_resetDataKeyframe(this.model, this.data, key);
    else this.mj.mj_resetData(this.model, this.data);
    const q = this.data.qpos as Float64Array;
    q[this.pxQ] = playerX; q[this.pyQ] = playerY;
    this.beginControl(key >= 0);
    this.mj.mj_forward(this.model, this.data);
  }

  /** Reset this controller's memory after the world owner sets its starting pose. */
  beginControl(fromKey: boolean) {
    const q = this.data.qpos as Float64Array;
    // As in training (env_reset in train/zfast/zenv.c): the controller is told it was already asking for the pose it starts in.
    for (let i = 0; i < this.nAct; i++) this.prevAction[i] = fromKey ? Math.min(Math.max((q[this.jq[i]] - this.q0[i]) / this.scale[i], -1), 1) : 0;
    this.driveForce = [0, 0];
    this.still = this.moving = this.lowFor = 0; this.stirring = false;
    this.tall = false; this.out = 0; this.toned = -1;
  }

  /** No legs: it lives on its belly, and falling over means nothing. */
  get crawler(): boolean { return !this.legged; } // no motor called knee: the one-legged soldier has a leg and drags herself all the same

  /**
   * Posture by the trainer's own tests (bookkeeping in train/zfast/zenv.c). up: standing, not kneeling; for a crawler, belly
   * to the floor. low: head under half its standing height; for a crawler, off its belly.
   */
  posture(): { up: boolean; low: boolean; head: number } {
    const d = this.data, x = d.xmat as Float64Array, c = 9 * this.chest;
    const head = (d.site_xpos as Float64Array)[3 * this.headRef + 2] - this.groundZ;
    const unit = (v: number) => Math.min(Math.max(v, 0), 1);
    if (this.crawler) {
      const up = unit((-x[c + 6] - 0.2) / 0.5) * unit((0.72 - x[c + 8]) / 0.3) > 0.6;
      return { up, low: !up, head };
    }
    const hn = head / this.restHead, pn = ((d.qpos as Float64Array)[this.rootQ + 2] - this.groundZ) / this.restPelvis;
    return { up: hn > 0.72 && pn > 0.72 && x[9 * this.pelvis + 8] > 0.7, low: hn < 0.5, head };
  }

  /** How hard the motors work: share of their torque limits in use (0 to 1), and mechanical power, W per kg of body. */
  effort(): { hold: number; power: number } {
    const f = this.data.actuator_force as Float64Array, v = this.data.qvel as Float64Array;
    let used = 0, all = 0, watts = 0;
    for (let i = 0; i < this.nAct; i++) { const torque = f[this.firstMotor + i]; used += Math.abs(torque); all += this.force0[2 * i + 1]; watts += Math.abs(torque * v[this.jv[i]]); }
    return { hold: all > 0 ? used / all : 0, power: watts / this.totalMass };
  }

  /** Row-major pelvis rotation from the qpos quaternion (same maths as mju_quat2Mat). */
  pelvisR(): Float64Array {
    const q = this.data.qpos as Float64Array, o = this.rootQ + 3;
    const w = q[o], x = q[o + 1], y = q[o + 2], z = q[o + 3];
    const R = this.R;
    R[0] = w * w + x * x - y * y - z * z; R[1] = 2 * (x * y - w * z); R[2] = 2 * (x * z + w * y);
    R[3] = 2 * (x * y + w * z); R[4] = w * w - x * x + y * y - z * z; R[5] = 2 * (y * z - w * x);
    R[6] = 2 * (x * z - w * y); R[7] = 2 * (y * z + w * x); R[8] = w * w - x * x - y * y + z * z;
    return R;
  }

  get standingHead(){return this.restHead}
  get standingPelvis(){return this.restPelvis}
  /** Optional absolute pursuit target. Never changes the real player's body, velocity or contact distance for tone. */
  /**
   * The ground under and ahead of it, toward the player: 7 x 5 heights relative to a smoothed height under the body, spaced by leg length.
   * Twin of t_sense (zenv.c) and Lab.feel (core.py). In a game, `ground` is a downward ray or a height-map lookup.
   */
  private feel(tx: number, ty: number) {
    const h = this.ground, d = this.data, q = d.qpos as Float64Array; if (!h) { this.felt.fill(0); return; }
    const x = q[this.rootQ], y = q[this.rootQ + 1], five = (a: number, b: number) => 0.2 * (h(a, b) + h(a + 0.15, b) + h(a - 0.15, b) + h(a, b + 0.15) + h(a, b - 0.15));
    if (this.feltAt !== d.time) {
      const first = this.feltAt < 0 || d.time < this.feltAt;
      this.groundZ += (five(x, y) - this.groundZ) * (first ? 1 : 0.2); this.playerGround += (five(tx, ty) - this.playerGround) * (first ? 1 : 0.15); this.feltAt = d.time;
    }
    const n = Math.max(Math.hypot(tx - x, ty - y), 1e-6), dx = (tx - x) / n, dy = (ty - y) / n; let i = 0;
    for (const u of SCAN_X) for (const v of SCAN_Y) this.felt[i++] = h(x + this.scanK * (u * dx - v * dy), y + this.scanK * (u * dy + v * dx)) - this.groundZ;
    if (this.feels <= 35) return;
    // and closer: 2 x 4 heights from each foot forward, or each hand of a body that crawls
    const at = (this.legged ? d.xpos : d.site_xpos) as Float64Array; this.felt.fill(0, 35);
    this.feelers.forEach((id, k) => { for (let j = 0; j < 8; j++) {
      const u = 0.12 * (j >> 1) * this.scanK, v = (j % 2 ? 0.07 : -0.07) * this.scanK;
      this.felt[35 + 8 * k + j] = h(at[3 * id] + u * dx - v * dy, at[3 * id + 1] + u * dy + v * dx) - this.groundZ;
    } });
  }

  observe(speedCmd: number, targetX?: number, targetY?: number, targetGround?: number, report?: {vx:number;vy:number}): Float32Array {
    { const q = this.data.qpos as Float64Array; if (this.ground) this.feel(targetX ?? q[this.pxQ], targetY ?? q[this.pyQ]); }
    if (this.obsVersion === 2) this.tone(!!report);
    const d = this.data, q = d.qpos as Float64Array, v = d.qvel as Float64Array, s = d.sensordata as Float64Array;
    const R = this.pelvisR(), o = this.obs, n = this.nAct, c = this.spec.observation.clip;
    const rq = this.rootQ, rv = this.rootV;
    const tl = (x: number, y: number, z: number, k: number) => R[k] * x + R[3 + k] * y + R[6 + k] * z; // (R^T v)[k]
    const touchUnit = this.obsVersion === 1 ? 700.0 : this.totalMass * 9.81;
    let i = 0;
    for (let k = 0; k < 3; k++) o[i++] = tl(0, 0, -1, k);
    o[i++] = q[rq + 2] - this.groundZ;
    for (let k = 0; k < 3; k++) o[i++] = tl(v[rv], v[rv + 1], v[rv + 2], k);
    for (let k = 0; k < 3; k++) o[i++] = v[rv + 3 + k] * 0.25;
    for (let k = 0; k < n; k++) o[i++] = q[this.jq[k]] - this.q0[k];
    for (let k = 0; k < n; k++) o[i++] = v[this.jv[k]] * 0.1;
    for (let k = 0; k < n; k++) o[i++] = this.prevAction[k];
    for (let k = 0; k < this.nTouch; k++) o[i++] = Math.min(s[this.firstTouch + k] / touchUnit, 3.0);
    const tx = (targetX ?? q[this.pxQ]) - q[rq], ty = (targetY ?? q[this.pyQ]) - q[rq + 1];
    const tz = this.playerRefZ + (targetGround ?? (this.playerZ >= 0 ? q[this.playerZ] : this.ground ? this.playerGround : 0)) - q[rq + 2];
    const hd = Math.hypot(tx, ty), nrm = Math.max(Math.sqrt(tx * tx + ty * ty + tz * tz), 1e-6);
    for (let k = 0; k < 3; k++) o[i++] = tl(tx / nrm, ty / nrm, tz / nrm, k);
    o[i++] = Math.min(Math.max(hd - 0.45, 0), 8) / 8;
    const rx = (report?.vx ?? v[this.pxV]) - v[rv], ry = (report?.vy ?? v[this.pyV]) - v[rv + 1], rz = -v[rv + 2];
    for (let k = 0; k < 3; k++) o[i++] = tl(rx, ry, rz, k) * 0.3;
    o[i++] = speedCmd;
    if (this.obsVersion === 2) for (let k = 0; k < this.ctx.length; k++) o[i++] = this.ctx[k];
    for (let k = 0; k < this.feels; k++) o[i++] = (k < 35 ? 2 : 4) * Math.min(Math.max(this.felt[k], -1), 1);
    if (i !== this.obsDim) throw new Error(`observation has ${i} values, spec says ${this.obsDim}`);
    for (let k = 0; k < i; k++) o[k] = Math.min(Math.max(o[k], -c), c);
    return o;
  }

  /**
   * Call on the controller's output, once per control interval. Without the noise it was trained with, a controller can settle into a pose on the
   * floor and hold it for good. When the body has lain still for 0.6 s with its head under 0.6 of standing height, the motor requests get a random
   * twitch until it has been moving for 0.6 s. Motor requests only: nothing here touches the body. Twin of Lab.stir (core.py).
   */
  stir(action: Float32Array, random: () => number = Math.random): Float32Array {
    const d = this.data, v = d.qvel as Float64Array, r = this.rootV;
    const low = (d.site_xpos as Float64Array)[3 * this.headRef + 2] - this.groundZ < 0.6 * this.restHead;
    let s = 0;
    for (let i = 0; i < this.nAct; i++) s += v[this.jv[i]] ** 2;
    if (Math.sqrt(s / this.nAct) < 0.35 && Math.hypot(v[r], v[r + 1], v[r + 2]) < 0.12) { this.still++; this.moving = 0; }
    else if (++this.moving > 5) this.still = 0;
    if (low && this.still >= 30) this.stirring = true;
    if (this.stirring && (this.moving >= 30 || !low)) { this.stirring = false; this.still = 0; }
    this.lowFor = low && !this.crawler && this.out <= 0 ? this.lowFor + 1 : 0;
    if (!this.stirring && !(this.stirAfter > 0 && this.lowFor > this.stirAfter / this.spec.control_dt)) return action;
    return action.map((a) => a + 0.3 * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()));
  }

  /** Motor targets for one control interval. prevAction keeps the filtered action, which is what the next observation reports. */
  setAction(action: ArrayLike<number>) {
    const ctrl = this.data.ctrl as Float64Array, f = this.actionFilter;
    for (let i = 0; i < this.nAct; i++) {
      let a = Math.min(Math.max(action[i], -1), 1);
      if (f > 0) a = f * this.prevAction[i] + (1 - f) * a;
      this.prevAction[i] = a;
      ctrl[this.firstMotor + i] = Math.min(Math.max(this.q0[i] + a * this.scale[i], this.lo[i]), this.hi[i]);
    }
  }

  /** One physics step with the player drive law applied first. */
  step(vxDes: number, vyDes: number, cap: number) {
    if (this.suffix) throw new Error('Step the shared world with Pack.step()');
    this.drivePlayer(vxDes, vyDes, cap);
    this.muscleLimits();
    this.mj.mj_step(this.model, this.data);
  }

  drivePlayer(vxDes: number, vyDes: number, cap: number) {
    const d = this.data, v = d.qvel as Float64Array, ctrl = d.ctrl as Float64Array;
    let fx = this.spec.player.kv * (vxDes - v[this.pxV]);
    let fy = this.spec.player.kv * (vyDes - v[this.pyV]);
    const n = Math.hypot(fx, fy);
    if (n > cap) { fx *= cap / n; fy *= cap / n; }
    ctrl[this.actPx] = fx; ctrl[this.actPy] = fy;
    this.driveForce = [fx, fy];
  }

  playerXY(): [number, number] {
    const q = this.data.qpos as Float64Array;
    return [q[this.pxQ], q[this.pyQ]];
  }

  pelvisPos(): [number, number, number] {
    const q = this.data.qpos as Float64Array;
    return [q[this.rootQ], q[this.rootQ + 1], q[this.rootQ + 2]];
  }

  /** World-frame force the player applies to the zombie right now (N), from solver contacts. */
  pairForceOnZombie(out: Float64Array): number {
    out[0] = out[1] = out[2] = 0;
    const d = this.data, ncon = d.ncon;
    if (ncon === 0) return 0;
    const contacts = d.contact;
    let count = 0;
    for (let i = 0; i < ncon; i++) {
      const c = contacts.get(i)!;
      const b1 = this.geomBody[c.geom1], b2 = this.geomBody[c.geom2];
      const p1 = b1 === this.playerBody, p2 = b2 === this.playerBody;
      const z1 = this.bodyRoot[b1] === this.pelvis, z2 = this.bodyRoot[b2] === this.pelvis;
      if ((p1 && z2) || (p2 && z1)) {
        this.mj.mj_contactForce(this.model, d, i, this.f6);
        const f = this.f6.GetView() as Float64Array, fr = c.frame as Float64Array;
        const sgn = z2 ? 1 : -1;
        for (let k = 0; k < 3; k++) out[k] += sgn * (fr[k] * f[0] + fr[3 + k] * f[1] + fr[6 + k] * f[2]);
        count++;
      }
      c.delete();
    }
    contacts.delete();
    return count;
  }

  /** One pass over the contacts of the last step: the player's push, and what each part of the zombie does to the floor. */
  scanContacts(): ContactReport {
    const r = this.contacts, d = this.data, ncon = d.ncon;
    r.pair.fill(0); r.load.fill(0); r.rub.fill(0); r.pairContacts = 0; this.groundLoad.clear();
    if (ncon === 0) return r;
    const contacts = d.contact, cvel = d.cvel as Float64Array, com = d.subtree_com as Float64Array, floor = 0;
    for (let i = 0; i < ncon; i++) {
      const c = contacts.get(i)!, g1 = c.geom1, g2 = c.geom2;
      const z1 = this.geomPart[g1] >= 0, z2 = this.geomPart[g2] >= 0;
      if (z1 !== z2) {
        const sgn = z2 ? 1 : -1, zg = z2 ? g2 : g1, other = this.geomBody[z2 ? g1 : g2];
        const onPlayer = other === this.playerBody;
        const piece = !onPlayer && this.moving_[other] >= 0; // a piece of uneven ground (terrain.ts) is floor too
        if (onPlayer || other === floor || piece) {
          this.mj.mj_contactForce(this.model, d, i, this.f6);
          const f = this.f6.GetView() as Float64Array, fr = c.frame as Float64Array;
          const F = (k: number) => sgn * (fr[k] * f[0] + fr[3 + k] * f[1] + fr[6 + k] * f[2]); // on the zombie, world frame
          if (piece) this.groundLoad.set(z2 ? g1 : g2, (this.groundLoad.get(z2 ? g1 : g2) ?? 0) + f[0]);
          if (onPlayer) { for (let k = 0; k < 3; k++) r.pair[k] += F(k); r.pairContacts++; }
          else {
            const part = this.geomPart[zg], p = c.pos as Float64Array, b = 6 * this.geomBody[zg], o = 3 * this.pelvis;
            const x = p[0] - com[o], y = p[1] - com[o + 1], z = p[2] - com[o + 2]; // cvel is taken about the centre of mass of the whole zombie
            const vx = cvel[b + 3] + cvel[b + 1] * z - cvel[b + 2] * y, vy = cvel[b + 4] + cvel[b + 2] * x - cvel[b] * z, vz = cvel[b + 5] + cvel[b] * y - cvel[b + 1] * x;
            r.load[part] += F(2);
            const t1 = fr[3] * vx + fr[4] * vy + fr[5] * vz, t2 = fr[6] * vx + fr[7] * vy + fr[8] * vz;
            r.rub[part] += Math.abs(f[1] * t1 + f[2] * t2);
          }
        }
      }
      c.delete();
    }
    contacts.delete();
    return r;
  }

  /** Solver warning total. The binding's warning vector must not be deleted (doing so aborts the module), so call this sparingly. */
  warningCount(): number {
    const w = this.data.warning;
    let n = 0;
    for (let i = 0; i < w.size(); i++) n += w.get(i)!.number;
    return n;
  }
}
