// Eyes turn toward the player as the skull moves. Purely visual, without
// collision geometry. Use an authored pair when available. For the ten
// original painted heads, gaze.ts fits a pair to the existing eyelids.
import * as THREE from 'three';
import {fitGaze} from './gaze.ts';

const DEG = Math.PI / 180;
/**
 * Limits keep part of the iris visible under the upper lids even when
 * the weight of the head pulls the chin down onto the chest.
 */
const SIDE = 42 * DEG, UP = 31 * DEG, DOWN = 33 * DEG;
/** Fastest turn, rad/s. Real eyes hold a target against head motion almost perfectly and jump at up to about 9 rad/s. */
const RATE = 9;

interface Skull { node: THREE.Object3D; bind: THREE.Quaternion }
interface Eye { skull: Skull; node: THREE.Object3D; bind: THREE.Quaternion; look: THREE.Vector3; lens?:THREE.Vector3 }

export class Eyes {
  private eyes: Eye[] = [];
  private forward: THREE.Vector3;
  /** Angle between the gaze and the player at the last update, degrees, worst eye: 0 while locked. */
  offTarget = 0;

  /** `model` must stand in its bind pose, facing `forward` (world), with world matrices up to date. */
  constructor(model: THREE.Object3D, forward: THREE.Vector3) {
    this.forward = forward;
    // Usually one. The two-headed man has Head and Head2, and each pair of eyes answers to its own skull.
    const skulls: Skull[] = [];
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone && /^head2?$/i.test(o.name)) skulls.push({ node: o, bind: o.getWorldQuaternion(new THREE.Quaternion()) });
    });
    skulls.sort((a, b) => a.node.name.length - b.node.name.length);
    model.traverse((o) => {
      if (/^((left|right|[lr])[ _.-]?eye(ball)?|eye(ball)?[ _.-]?(left|right|[lr]))$/i.test(o.name)) skulls.length && this.eyes.push({ skull: skulls[0], node: o, bind: o.getWorldQuaternion(new THREE.Quaternion()), look: forward.clone() });
    });
    if (!this.eyes.length) {
      for (const [i, skull] of skulls.entries()) for (const [node,lens] of fitGaze(model,skull.node,i)) {
        this.eyes.push({skull,node,lens,bind:node.getWorldQuaternion(new THREE.Quaternion()),look:forward.clone()});
      }
    }
  }

  get present() { return this.eyes.length > 0; }

  private H = new THREE.Quaternion();
  private Hi = new THREE.Quaternion();
  private q = new THREE.Quaternion();
  private parentQ = new THREE.Quaternion();
  private e = new THREE.Vector3();
  private d = new THREE.Vector3();
  private f = new THREE.Vector3();
  private side = new THREE.Vector3();
  private placed = false;

  private limit(v: THREE.Vector3, rounded: boolean) {
    v.applyQuaternion(this.Hi);
    let yaw = THREE.MathUtils.clamp(Math.atan2(v.dot(this.side), v.dot(this.forward)), -SIDE, SIDE);
    let pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(v.y, -1, 1)), -DOWN, UP);
    if (rounded) {
      // The painted openings narrow at the corners. At the horizontal limit
      // the eye can no longer also turn all the way up under the upper lid.
      const ratio = Math.max(1, Math.hypot(yaw/SIDE, pitch/(pitch>0 ? UP : DOWN)));
      yaw /= ratio; pitch /= ratio;
    }
    v.copy(this.forward).multiplyScalar(Math.cos(yaw)*Math.cos(pitch)).addScaledVector(this.side, Math.sin(yaw)*Math.cos(pitch));
    v.y += Math.sin(pitch);
    return v.applyQuaternion(this.H).normalize();
  }

  /** Call after the skeleton has been posed for this frame. `target` is the player's eye position, world. */
  update(target: THREE.Vector3, dt: number) {
    if (!this.present) return;
    this.side.set(0, 1, 0).cross(this.forward).normalize();
    this.offTarget = 0;
    let skull: Skull | null = null;
    for (const eye of this.eyes) {
      if (eye.skull !== skull) {
        skull = eye.skull;
        skull.node.updateWorldMatrix(true, false);
        skull.node.getWorldQuaternion(this.H).multiply(this.q.copy(skull.bind).invert()); // how this head has turned since the bind pose
        this.Hi.copy(this.H).invert();
      }
      const n = eye.node;
      n.updateWorldMatrix(false, false);
      this.d.copy(target).sub(n.getWorldPosition(this.e)).normalize();
      this.limit(this.f.copy(this.d),!!eye.lens);
      const angle = eye.look.angleTo(this.f), most = RATE * Math.max(dt, 0);
      if (this.placed && angle > most && angle > 1e-6 && dt > 0) {
        eye.look.lerp(this.f, most / angle).normalize();
        // A skull can be spun faster than a saccade during a fall. Carry the
        // eye with its socket rather than letting it turn through the head.
        this.limit(eye.look,!!eye.lens);
      } else eye.look.copy(this.f);
      this.offTarget = Math.max(this.offTarget, eye.look.angleTo(this.d) / DEG);
      if(eye.lens){
        this.f.copy(eye.look).applyQuaternion(this.Hi);
        eye.lens.set(this.f.dot(this.side),this.f.y,this.f.dot(this.forward));
      }
      // world orientation: the bind attitude carried by the head, then turned from "straight ahead" onto the gaze
      const straight = this.e.copy(this.forward).applyQuaternion(this.H);
      const world = this.q.setFromUnitVectors(straight, eye.look).multiply(this.H).multiply(eye.bind);
      n.quaternion.copy(n.parent!.getWorldQuaternion(this.parentQ).invert().multiply(world));
    }
    this.placed = true;
  }
}
