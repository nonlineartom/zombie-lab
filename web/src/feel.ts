// The player's presence in the picture. View only: nothing here feeds back into physics.
import * as THREE from 'three';
import type { Interaction } from './interaction.ts';

/**
 * How the camera takes a hit. The only input is the solver's contact force on the player body. The head is a damped mass on
 * the neck, seen from the torso, so it tips toward whatever stopped or shoved the torso and settles in about half a second.
 */
export class HeadSpring {
  on = true;
  private x = [0, 0]; private v = [0, 0]; private was = [0, 0]; // offset from the torso, physics x and y, m
  static readonly W = 15; static readonly Z = 0.6; // rad/s and damping ratio
  static readonly TILT = 0.075; static readonly SHIFT = 0.022; // most it can ever do: 4.3 degrees and 2.2 cm
  /** Once per physics step. `force` is the pair force on the ZOMBIE, N: the torso feels the opposite and the head lags behind it. */
  step(dt: number, force: ArrayLike<number>, mass: number) {
    const { W, Z } = HeadSpring;
    for (let k = 0; k < 2; k++) {
      this.was[k] = this.x[k];
      this.v[k] += (force[k] / mass - 2 * Z * W * this.v[k] - W * W * this.x[k]) * dt;
      this.x[k] += this.v[k] * dt;
    }
  }
  reset() { this.x = [0, 0]; this.v = [0, 0]; this.was = [0, 0]; }
  /** Camera offsets for this view direction: angles in radians, shifts in metres along physics x, y and z. alpha: between the last two steps. */
  view(yaw: number, alpha: number) {
    if (!this.on) return { pitch: 0, roll: 0, dx: 0, dy: 0, dz: 0 };
    const x = this.was[0] + (this.x[0] - this.was[0]) * alpha, y = this.was[1] + (this.x[1] - this.was[1]) * alpha;
    const c = Math.cos(yaw), s = Math.sin(yaw), ahead = x * c + y * s, right = x * s - y * c;
    const soft = (v: number, most: number) => most * Math.tanh(v / most);
    return {
      pitch: soft(-0.8 * ahead, HeadSpring.TILT), roll: soft(-0.6 * right, HeadSpring.TILT * 0.8),
      dx: soft(0.25 * x, HeadSpring.SHIFT), dy: soft(0.25 * y, HeadSpring.SHIFT), dz: -Math.abs(soft(0.2 * Math.hypot(x, y), HeadSpring.SHIFT)),
    };
  }
}

/**
 * A plain figure standing where the physics player is (a 1.7 m cylinder). In first person it is never drawn, only its shadow;
 * from outside it stands in for the cylinder. Its legs swing with the distance the physics body really covers.
 */
export class PlayerFigure {
  root = new THREE.Group();
  readonly feet = [new THREE.Vector3(), new THREE.Vector3()];
  private mat = new THREE.MeshStandardMaterial({ color: 0x50607a, roughness: 0.85, metalness: 0 });
  private legs: THREE.Group[] = []; private shins: THREE.Group[] = []; private arms: THREE.Group[] = [];
  private phase = 0; private swing = 0; private heading = Math.PI;
  private hands=[new THREE.Vector3(),new THREE.Vector3()];
  private readied=false;

  constructor() {
    const limb = (parent: THREE.Object3D, r0: number, len: number, at: [number, number, number]) => { // hangs down from its joint
      const g = new THREE.Group(); g.position.set(...at); parent.add(g);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r0, len - r0, 5, 12), this.mat); m.position.y = -len / 2; g.add(m);
      return g;
    };
    const solid = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => { const m = new THREE.Mesh(geo, this.mat); m.position.set(x, y, z); this.root.add(m); return m; };
    // faces +x, y up
    solid(new THREE.SphereGeometry(0.105, 20, 16), 0.02, 1.62, 0).scale.set(1, 1.2, 0.88);
    solid(new THREE.CapsuleGeometry(0.055, 0.1, 4, 10), 0, 1.47, 0);
    solid(new THREE.CapsuleGeometry(0.115, 0.22, 6, 16).rotateX(Math.PI / 2), 0, 1.31, 0);
    solid(new THREE.CapsuleGeometry(0.125, 0.24, 6, 16), 0, 1.13, 0).scale.set(0.9, 1, 1.15);
    solid(new THREE.CapsuleGeometry(0.12, 0.1, 6, 16).rotateX(Math.PI / 2), 0, 0.95, 0);
    for (const side of [-1, 1]) {
      const thigh = limb(this.root, 0.075, 0.45, [0, 0.92, 0.095 * side]), shin = limb(thigh, 0.052, 0.43, [0, -0.45, 0]);
      const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.17, 4, 10).rotateZ(Math.PI / 2), this.mat); foot.position.set(0.06, -0.425, 0); shin.add(foot);
      this.legs.push(thigh); this.shins.push(shin);
      const upper = limb(this.root, 0.045, 0.3, [0, 1.38, 0.205 * side]), fore = limb(upper, 0.036, 0.38, [0, -0.3, 0]);
      upper.rotation.x = -0.12 * side; fore.rotation.z = 0.35;
      this.arms.push(upper);
    }
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  // The horde viewer can inspect an earlier solver frame while paused.
  // Save only the display figure's stride. No player drive or physics lives here.
  stride() { return {phase:this.phase, swing:this.swing, heading:this.heading}; }
  restoreStride(s: {phase:number; swing:number; heading:number}) {
    this.phase=s.phase; this.swing=s.swing; this.heading=s.heading;this.readied=false;
  }

  /** seen: drawn as well as casting its shadow. */
  show(seen: boolean) { this.mat.colorWrite = this.mat.depthWrite = seen; }

  /** x, z: three coordinates of the physics player. vx, vy: its measured velocity (physics axes). yaw: where the person looks. */
  update(x: number, z: number, vx: number, vy: number, yaw: number, dt: number, faceThreat=false) {
    const speed = Math.hypot(vx, vy), ahead = vx * Math.cos(yaw) + vy * Math.sin(yaw);
    const want = !faceThreat&&speed > 0.25 ? Math.atan2(vy, vx) + (ahead < -0.1 * speed ? Math.PI : 0) : yaw;
    let turn = (want - this.heading) % (2 * Math.PI); if (turn > Math.PI) turn -= 2 * Math.PI; if (turn < -Math.PI) turn += 2 * Math.PI;
    this.heading += turn * (1 - Math.exp(-dt * (faceThreat?15:9)));
    const stride = 0.9 + 0.38 * speed; // m per two steps grows with speed
    this.phase += (Math.sign(ahead || 1) * speed * dt * 2 * Math.PI) / stride;
    this.swing += (Math.min(speed / 3.2, 1) * 0.62 - this.swing) * (1 - Math.exp(-dt * 10));
    this.root.position.set(x, 0, z); this.root.rotation.y = this.heading;
    let lowest = Infinity;
    for (let k = 0; k < 2; k++) {
      const p = this.phase + k * Math.PI, s = Math.sin(p) * this.swing, bend = Math.max(0, Math.cos(p)) * this.swing * 1.5 + 0.06;
      this.legs[k].rotation.z = s + 0.03; this.shins[k].rotation.z = -bend;
      this.arms[k].rotation.set(k?-.12:.12,0,-.7*s);
      this.arms[k].children[1].rotation.set(0,0,.35);
      this.feet[k].set(0.45 * Math.sin(s + 0.03) + 0.43 * Math.sin(s + 0.03 - bend), 0.92 - 0.45 * Math.cos(s + 0.03) - 0.43 * Math.cos(s + 0.03 - bend), (k ? 1 : -1) * 0.095);
      lowest = Math.min(lowest, this.feet[k].y);
    }
    this.root.position.y = -lowest + 0.035; // the lower foot stands on the floor
    this.root.updateMatrixWorld(true);
    for (const f of this.feet) this.root.localToWorld(f);
  }

  // Display only. The defence mechanics supply the palm travel and the
  // loaded point on the attacker's chest. A missed guard transmits no force.
  defend(f:ReturnType<Interaction['stats']>,near:boolean,dt:number,instant=false){
    const V=THREE.Vector3, down=new V(0,-1,0);
    const a=.30,b=.344,loaded=f.press;
    const parry=f.guard>0,shove=f.push>0;
    const target=new V();
    this.root.updateMatrixWorld(true);
    if(loaded) this.root.worldToLocal(target.set(loaded.x,loaded.z,-loaded.y));
    else if(f.pad){
      const pad=f.pad;
      target.set(pad.x*pad.reach,1.29,-pad.y*pad.reach);
      target.applyAxisAngle(new V(0,1,0),-this.heading);
    }else if(parry&&f.event?.kind==='parry'&&f.target===f.event.i){
      const e=f.event;this.root.worldToLocal(target.set(e.x,e.z,-e.y));
    }else target.set(shove?.54:parry?.30:.275,shove?1.29:parry?1.55:1.16,0);
    const clamp=THREE.MathUtils.clamp;
    for(let k=0;k<2;k++){
      const upper=this.arms[k],fore=upper.children[1],side=k?1:-1;
      const hand=this.hands[k],goal=new V();
      if(near||parry||shove){
        const depth=clamp(target.x,parry?.23:.16,.65);
        const y=clamp(target.y,parry?1.20:1.02,1.67);
        goal.set(depth,y,clamp(target.z,-.16,.16)+side*(shove?.12:parry?.09:.21));
      }else{
        goal.set(0,-b,0).applyQuaternion(fore.quaternion).add(fore.position).applyQuaternion(upper.quaternion).add(upper.position);
      }
      const snap=instant||!this.readied;
      hand.lerp(goal,snap?1:1-Math.exp(-dt*(shove||parry?32:13)));
      if(!near&&!parry&&!shove&&hand.distanceToSquared(goal)<.001)continue;
      const axis=hand.clone().sub(upper.position);
      const length=clamp(axis.length(),.23,a+b-.005);
      axis.normalize();
      // Two fixed-length segments, elbow pointing down and away from the ribs.
      const along=(a*a-b*b+length*length)/(2*length);
      const pole=new V(-.38,-1,side*.55);
      pole.addScaledVector(axis,-pole.dot(axis)).normalize();
      const elbow=axis.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      const lower=axis.multiplyScalar(length).sub(elbow).normalize();
      upper.quaternion.setFromUnitVectors(down,elbow.normalize());
      fore.quaternion.setFromUnitVectors(down,lower).premultiply(upper.quaternion.clone().invert());
    }
    this.readied=true;
  }
}
