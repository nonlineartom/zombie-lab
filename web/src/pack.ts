// The phase-one controllers share a solver here. Only their observations, filtered motor
// requests and muscle limits are private. Every cross-body contact is a MuJoCo contact.
import type { MainModule, MjModel, MjData } from '@mujoco/mujoco';
import { yawCos, yawSin } from './spawnTrig.ts';
import { Sim, type ControllerSpec, type SimOptions, type SimSlice } from './sim.ts';

interface Member { xml: string; opts: SimOptions }
export interface Spawn { x: number; y: number; yaw: number; z?: number }

function section(xml: string, tag: string) {
  const start = xml.indexOf('<' + tag + '>'), end = xml.indexOf('</' + tag + '>');
  if (start < 0 || end < start) throw new Error('Missing generated body section: ' + tag);
  return xml.slice(start + tag.length + 2, end);
}

/** For train/bodygen.py XML only. All 11 files have the same defaults, 2 player slides
 * followed by one free root and hinges (including passive wrists), and scalar touches. */
function merge(members: Member[], geoms: string, extraBodies:string) {
  if (!members.length) throw new Error('Empty pack');
  const base = members[0].xml, world = section(base, 'worldbody');
  const header = base.slice(0, base.indexOf('<worldbody>'));
  const floor = world.match(/<geom name="floor"[^>]*\/>/)![0];
  // Keep the upright player and 75 kg total. A passive third slide and frictionless
  // world-only caster let it follow ramps under gravity. The cylinder still hits zombies.
  const player = world.slice(world.indexOf('<body name="player"'), world.indexOf('<body name="pelvis"'))
    .replace('mass="75"', 'mass="74.9"')
    .replace('<geom name="player_body"', `<joint name="player_z" type="slide" axis="0 0 1" limited="false"/>
      <geom name="caster" type="sphere" size="0.20" pos="0 0 0.20" mass="0.1"
            contype="0" conaffinity="1" priority="2" condim="1"/>
      <geom name="player_body"`);
  const drive = section(base, 'actuator').match(/<motor name="a_player_[xy]"[^>]*\/>/g);
  if (drive?.length !== 2) throw new Error('Expected the generated player drive');
  let bodies = '', contact = '', actuators = '', sensors = '', motor = 0, touch = 0;
  const slices = members.map(({ xml }, i) => {
    const suffix = '_p' + i;
    const rename = (s: string) => s.replace(/\b(name|joint|site|body1|body2)="([^"]*)"/g, '$1="$2' + suffix + '"');
    const tree = section(xml, 'worldbody'), from = tree.indexOf('<body name="pelvis"');
    if (from < 0) throw new Error('Expected a generated pelvis');
    const act = section(xml, 'actuator').replace(/<motor name="a_player_[xy]"[^>]*\/>/g, '');
    const sense = section(xml, 'sensor');
    const nAct = act.match(/<position\b/g)?.length ?? 0, nTouch = sense.match(/<touch\b/g)?.length ?? 0;
    const start = xml.match(/<key name="start" qpos="([^"]+)"/)?.[1].trim().split(/\s+/).slice(2).map(Number);
    const nq = 7 + (tree.slice(from).match(/<joint\b/g)?.length ?? 0);
    if (!nAct || !nTouch || (start && start.length !== nq)) throw new Error('Invalid body layout at index ' + i);
    bodies += rename(tree.slice(from));
    contact += rename(section(xml, 'contact'));
    actuators += rename(act);
    sensors += rename(sense);
    const slice = { suffix, firstMotor: motor, firstTouch: touch, nAct, nTouch, nq, start };
    motor += nAct; touch += nTouch;
    return slice;
  });
  // The original 20 MB arena is per world. Allow room for simultaneous falls.
  const xml = `${header.replace('memory="20M"', 'memory="48M"')}
    <worldbody>${floor}${geoms}${player}${bodies}${extraBodies}</worldbody>
    <contact>${contact}</contact>
    <actuator>${actuators}${drive.join('')}</actuator>
    <sensor>${sensors}</sensor>
  </mujoco>`;
  return { xml, slices, motor, touch };
}

export class Pack {
  readonly mj: MainModule;
  readonly model: MjModel;
  readonly data: MjData;
  readonly sims: Sim[] = [];
  private starts: (number[] | undefined)[];
  private playerZ: number;
  // mj_resetData resets qpos and qvel but does not undo the previous step's muscle
  // limits and lumbar stiffness on MjModel. They affect the very first touch sample.
  private initial: { force: Float64Array; gain: Float64Array; bias: Float64Array };

  /** Starts at the common skin bind pose. Call reset before stepping. */
  constructor(mj: MainModule, spec: ControllerSpec, members: Member[], arenaGeomsXml = '', extraBodies = '') {
    this.mj = mj;
    const { xml, slices, motor, touch } = merge(members, arenaGeomsXml, extraBodies);
    const model = this.model = mj.MjModel.from_xml_string(xml);
    const data = this.data = new mj.MjData(model);
    this.initial = {
      force: (model.actuator_forcerange as Float64Array).slice(),
      gain: (model.actuator_gainprm as Float64Array).slice(),
      bias: (model.actuator_biasprm as Float64Array).slice(),
    };
    this.starts = slices.map((s) => s.start);
    try {
      if (model.nu !== motor + 2 || model.nsensordata !== touch || model.nq !== slices.reduce((sum, s) => sum + s.nq, 3))
        throw new Error('Unexpected joints, motors or sensors in merged world');
      this.playerZ = (model.jnt_qposadr as Int32Array)[mj.mj_name2id(model, 3, 'player_z')];
      mj.mj_kinematics(model, data); // Bind at the origin without solving thousands of overlapping contacts.
      slices.forEach((s, i) => {
        const slice: SimSlice = { ...s, model, data };
        this.sims.push(new Sim(mj, slice, spec, members[i].opts));
      });
    } catch (err) {
      this.dispose();
      throw err;
    }
  }

  reset(playerX: number, playerY: number, spawns: Spawn[], playerGroundZ = 0, stableYaw = false) {
    if (spawns.length !== this.sims.length) throw new Error('Expected one spawn per body');
    (this.model.actuator_forcerange as Float64Array).set(this.initial.force);
    (this.model.actuator_gainprm as Float64Array).set(this.initial.gain);
    (this.model.actuator_biasprm as Float64Array).set(this.initial.bias);
    this.mj.mj_resetData(this.model, this.data);
    const q = this.data.qpos as Float64Array, first = this.sims[0];
    q[first.pxQ] = playerX; q[first.pyQ] = playerY; q[this.playerZ] = playerGroundZ;
    this.sims.forEach((sim, i) => {
      const { x, y, yaw, z = 0 } = spawns[i], r = sim.rootQ, key = this.starts[i];
      if (key) q.set(key, r); // legless: keep its prone start angles and height
      q[r] = x; q[r + 1] = y; q[r + 2] += z;
      const c = stableYaw ? yawCos(yaw / 2) : Math.cos(yaw / 2);
      const s = stableYaw ? yawSin(yaw / 2) : Math.sin(yaw / 2);
      const w0 = q[r+3], x0 = q[r+4], y0 = q[r+5], z0 = q[r+6];
      q[r+3] = c*w0 - s*z0; q[r+4] = c*x0 - s*y0; q[r+5] = c*y0 + s*x0; q[r+6] = c*z0 + s*w0;
      sim.groundZ = z;
      sim.beginControl(!!key);
    });
    this.mj.mj_forward(this.model, this.data);
  }

  /** One physics step, regardless of the number of controllers. */
  step(vx: number, vy: number, cap: number) {
    this.sims[0].drivePlayer(vx, vy, cap);
    for (const sim of this.sims) sim.muscleLimits();
    this.mj.mj_step(this.model, this.data);
  }

  dispose() {
    for (const sim of this.sims) sim.dispose();
    this.data.delete();
    this.model.delete();
  }
}
