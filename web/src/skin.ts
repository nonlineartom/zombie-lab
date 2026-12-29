// View-only skinning: drives a rigged GLB from simulated body transforms. Nothing here feeds back into physics.
// Each mapped bone takes the WORLD rotation of its physics body times a fixed bind offset, so the rig's own
// local bone axes never matter. Unmapped bones (clavicles, toes, head tips, hands without a wrist) keep their bind-local pose.
// The GLB's embedded clip is never played.
import * as THREE from 'three';
import { Eyes } from './eyes.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * sim body -> [render bone, child bone used to measure the bind direction, rest direction of the sim body (physics frame)].
 * No direction: the bone keeps its bind attitude when the physics body is at rest. That is right for the feet, because
 * the rigs stand flat on their soles in the bind pose as the physics feet do at rest.
 */
export const JOINT_MAP: Record<string, [string, string | null, [number, number, number] | null]> = {
  pelvis: ['Hips', null, null],
  chest: ['Spine02', 'neck', [0, 0, 1]],
  head: ['neck', 'head_end', [0, 0, 1]],
  l_upper_arm: ['LeftArm', 'LeftForeArm', [0, 0, -1]],
  l_forearm: ['LeftForeArm', 'LeftHand', [0, 0, -1]],
  r_upper_arm: ['RightArm', 'RightForeArm', [0, 0, -1]],
  r_forearm: ['RightForeArm', 'RightHand', [0, 0, -1]],
  l_hand: ['LeftHand', null, [0, 0, -1]], // only bodies with a powered wrist have these two
  r_hand: ['RightHand', null, [0, 0, -1]],
  l_thigh: ['LeftUpLeg', 'LeftLeg', [0, 0, -1]],
  l_shin: ['LeftLeg', 'LeftFoot', [0, 0, -1]],
  l_foot: ['LeftFoot', null, null],
  r_thigh: ['RightUpLeg', 'RightLeg', [0, 0, -1]],
  r_shin: ['RightLeg', 'RightFoot', [0, 0, -1]],
  r_foot: ['RightFoot', null, null],
};
const DEG = Math.PI / 180;
/**
 * How far the drawn forearm and hand turn inward about their length from the bind pose, where the palms face the thighs.
 * The physics wrist bends about the axis across the body. With the palms at the thighs that would bend the hand toward its
 * little finger, and lean on the floor with the edge of the hand; turned like this it flexes, hangs and plants like a wrist.
 */
const PRONE: Record<string, number> = { forearm: 46 * DEG, hand: 71 * DEG };
/** Share of a hand's extra turn (settleHands) that the forearm takes, so the wrist is not wrung. */
const FOREARM_SHARE = 0.68;
/** Most the drawn head may leave the physics head, and only while it hangs well over: together under 2 cm and 5 degrees. */
const EASE_OUT = 0.009, EASE_BACK = 3.6 * DEG;

const Z = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0); // along a physics body; up in the drawn world
const HINGE = new THREE.Vector3(0,-1,0); // both elbows and both wrists, in the limb frame

/** Rest pose of the physics body, three frame for positions, physics frame for rotations. skull: the ball the physics head is made of. */
export interface RestPose { pos: (body: string) => THREE.Vector3 | null; quat: (body: string) => THREE.Quaternion | null; skull: { at: THREE.Vector3; r: number } | null }

interface Turn { roll:number; bend:number }
interface Driven { bone: THREE.Bone; body: THREE.Object3D; offset: THREE.Quaternion; turn?: Turn }
interface Hand {
  upper:THREE.Object3D; lower:THREE.Object3D; body:THREE.Object3D; palm:THREE.Vector3;
  hand:Turn; forearm:Turn; arm:Turn; humerus:number; length:number; reach:number;
  bone:THREE.Bone; side:'left'|'right'; fingers?:Fingers;
}
type Mark = {x:number;y:number;z:number};
type Palms = {left?:Mark;right?:Mark};
type Stone = {pos:readonly number[];size:readonly number[];quat:readonly number[]};
type Fingers = {
  bone:THREE.Bone; axis:THREE.Vector3; points:THREE.Vector3[];
  stone?:Stone; distance:number; inside:number; weight:number; turn:number; bend:number; ready:number;
};

// Only the rigid, horizontal stone tops in the incline experiments are eligible.
// Coordinates in the skin use +Y up, the measured box and contact use +Z up.
function topDistance(p:THREE.Vector3,s:Stone){
  const {pos:c,size:r}=s;
  return Math.hypot(Math.max(0,Math.abs(p.x-c[0])-r[0]),Math.max(0,Math.abs(p.z+c[1])-r[1]),p.y-c[2]-r[2]);
}

export class Skin {
  root = new THREE.Group();
  scale = 1;
  private bones: THREE.Bone[] = [];
  private driven = new Map<THREE.Bone, Driven>();
  private worldQ = new Map<THREE.Object3D, THREE.Quaternion>();
  private hips!: THREE.Bone;
  private hipsOffset = new THREE.Vector3(); // pelvis-local (three-frame rest axes) vector from pelvis origin to Hips bone
  private pelvis!: THREE.Object3D;
  /** Only on a body generated from this rig: the neck takes half of the bend and the skull sits exactly on the physics head. */
  private neck: { bone: THREE.Bone; head: THREE.Bone; body: THREE.Object3D; chest: THREE.Object3D; bind: THREE.Quaternion; at: THREE.Vector3 } | null = null;
  private qg: THREE.Quaternion;
  private qgInv: THREE.Quaternion;

  /**
   * bodyOf: physics body name -> the Object3D that carries its interpolated world transform (null if the body lacks it).
   * qg: physics-to-three frame rotation. rest: the physics rest pose. exact: the physics body was generated from this
   * very rig, so the rig is placed 1:1 on it; otherwise the rig is scaled so its hip height matches the physics legs.
   */
  static async load(url: string, bodyOf: (name: string) => THREE.Object3D | null, qg: THREE.Quaternion, rest: RestPose, exact: boolean): Promise<Skin> {
    const gltf = await new GLTFLoader().loadAsync(url);
    return new Skin(gltf.scene, bodyOf, qg, rest, exact);
  }

  constructor(model: THREE.Object3D, bodyOf: (name: string) => THREE.Object3D | null, qg: THREE.Quaternion, rest: RestPose, exact: boolean) {
    this.qg = qg.clone();
    this.qgInv = qg.clone().invert();
    const root = this.root;
    root.add(model);
    root.rotation.y = Math.PI / 2; // rig faces +Z; the physics zombie faces +X
    let mesh: THREE.SkinnedMesh | null = null;
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) { mesh = m; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; }
      else if (m.isMesh) { m.frustumCulled = false; m.receiveShadow = true; } // eyes, lashes, hair: carried by the head bone
    });
    if (!mesh) throw new Error('rig has no skinned mesh');
    this.bones = (mesh as THREE.SkinnedMesh).skeleton.bones;
    const byName = new Map(this.bones.map((b) => [b.name, b]));
    const need = (n: string) => { const b = byName.get(n); if (!b) throw new Error(`rig has no bone ${n}`); return b; };
    const pos = (b: THREE.Object3D) => b.getWorldPosition(new THREE.Vector3());
    const pelvisRest = rest.pos('pelvis')!;

    root.updateMatrixWorld(true);
    const lt = rest.pos('l_thigh'), rt = rest.pos('r_thigh');
    const legs = byName.has('LeftUpLeg') && byName.has('RightUpLeg') && lt && rt;
    if (!exact && legs) {
      // Uniform scale so the rig's hip height equals the physics hip height, then centre the hips.
      const simHip = (lt!.y + rt!.y) / 2;
      const hipMid = () => pos(need('LeftUpLeg')).add(pos(need('RightUpLeg'))).multiplyScalar(0.5);
      this.scale = simHip / hipMid().y;
      root.scale.setScalar(this.scale);
      root.updateMatrixWorld(true);
      const mid = hipMid();
      root.position.set(pelvisRest.x - mid.x, simHip - mid.y, pelvisRest.z - mid.z);
    } else {
      // 1:1: put the rig's Hips bone on the physics pelvis.
      const hips = pos(need('Hips')); // measured before the root moves
      root.position.copy(pelvisRest).sub(hips);
    }
    root.updateMatrixWorld(true);

    const palmLengths = new Map<string,number>();
    for (const [bodyName, [boneName, childName, simDir]] of Object.entries(JOINT_MAP)) {
      const bone = byName.get(boneName), body = bodyOf(bodyName), qr = rest.quat(bodyName);
      if (!bone || !body || !qr) continue; // a missing limb on either side is simply not driven
      const align = new THREE.Quaternion();
      // The physics head of a generated body was measured from the rig as it stands, so it keeps its bind attitude, as the
      // feet do. Lining up the neck bone instead tipped the drawn head back by the slope of that bone (6 degrees on the office
      // worker, 20 on the mutant) and put it 2 to 3 cm off the ball that takes the contacts.
      if (simDir && !(exact && bodyName === 'head')) {
        // Bind direction of the bone: toward its child; a stump has no child, so continue the line from its parent.
        const child = childName ? byName.get(childName) : null;
        // A hand with a capsule of its own is laid along it by its flesh: the wrist bone runs near the back of the hand, 2 to 4 cm off.
        const flesh = exact && bodyName.endsWith('_hand') ? middle(model, boneName) : null;
        const bind = flesh ? flesh.sub(pos(bone)) : child ? pos(child).sub(pos(bone)) : pos(bone).sub(pos(bone.parent!));
        if (flesh) palmLengths.set(boneName,bind.length());
        const local = new THREE.Vector3(...simDir).applyQuaternion(qr); // rest direction of the body, physics frame
        const sim = new THREE.Vector3(local.x, local.z, -local.y).normalize(); // physics (x,y,z) -> three (x,z,-y)
        // A body generated from this rig keeps the rig's own hunch: its trunk line runs from the chest joint to the neck joint.
        const chest = rest.pos('chest'), neck = rest.pos('head');
        if (exact && bodyName === 'chest' && chest && neck) sim.copy(neck).sub(chest).normalize();
        if (bind.lengthSq() > 1e-10) align.setFromUnitVectors(sim, bind.normalize());
      }
      const simCorr = align.multiply(this.qg).multiply(qr); // physics body orientation that corresponds to the bind pose
      const offset = simCorr.invert().multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
      // Turn the palms: see PRONE. The turn is about the limb's own axis, so the round capsule underneath is not left.
      const roll = exact && bodyOf(`${bodyName[0]}_hand`) ? PRONE[bodyName.slice(2)] : undefined;
      if (roll) offset.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), bodyName[0] === 'r' ? roll : -roll));
      this.driven.set(bone, { bone, body, offset });
    }
    if (exact) {
      for (const [side, name] of [[1, 'Right'], [-1, 'Left']] as const) {
        const hand = this.driven.get(byName.get(`${name}Hand`)!), forearm = this.driven.get(byName.get(`${name}ForeArm`)!);
        const upper = this.driven.get(byName.get(`${name}Arm`)!);
        if (!hand || !forearm || !upper) continue;
        hand.turn = { roll:0, bend:0 }; forearm.turn = { roll:0, bend:0 }; upper.turn = {roll:0,bend:0};
        const at = 90 * DEG + PRONE.hand; // the palm looks across the body in the bind pose, then turns with PRONE
        this.hands.push({upper:upper.body,lower:forearm.body,body:hand.body,bone:hand.bone,side:side<0?'left':'right',
          palm:new THREE.Vector3(Math.cos(at),side*Math.sin(at),0),hand:hand.turn,forearm:forearm.turn,
          arm:upper.turn,humerus:pos(upper.bone).distanceTo(pos(forearm.bone)),
          length:pos(forearm.bone).distanceTo(pos(hand.bone)),reach:palmLengths.get(hand.bone.name)??.08});
      }
      if (!legs) { const s = dressStump(model, need('Hips'), pelvisRest); this.stump = s.bone; this.hem = s; }
    }
    const neck = byName.get('neck'), skull = byName.get('Head'), headBody = bodyOf('head'), chestBody = bodyOf('chest'), joint = rest.pos('head'), headRest = rest.quat('head');
    if (exact && neck && skull && skull.parent === neck && headBody && chestBody && joint && headRest && this.driven.has(neck)) {
      const d = this.driven.get(neck)!, turned = this.qg.clone().multiply(headRest); // physics head at rest, world
      this.driven.delete(neck);
      this.driven.set(skull, { bone: skull, body: d.body, offset: turned.clone().invert().multiply(skull.getWorldQuaternion(new THREE.Quaternion())) });
      this.neck = { bone: neck, head: skull, body: headBody, chest: chestBody, bind: neck.quaternion.clone(), at: pos(skull).sub(joint).applyQuaternion(turned.invert()) };
      this.headToNeck.copy(skull.quaternion).invert();
      if (rest.skull) model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) softenNeck(o as THREE.SkinnedMesh, rest.skull!); });
    }
    this.eyes = new Eyes(this.root, new THREE.Vector3(1, 0, 0)); // the rig stands in its bind pose here, facing physics +X
    this.hips = need('Hips');
    this.pelvis = bodyOf('pelvis')!;
    this.hipsOffset.copy(pos(this.hips)).sub(pelvisRest).applyQuaternion(this.qgInv);
  }

  /** Frees the GPU memory of this rig (about 12 MB of textures and mesh each). */
  dispose() {
    this.root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      m.skeleton?.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) { (v as THREE.Texture).dispose(); ((v as THREE.Texture).image as ImageBitmap | undefined)?.close?.(); }
        mat.dispose();
      }
    });
  }

  eyes: Eyes;
  private q = new THREE.Quaternion();
  private r = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private c = new THREE.Vector3();
  private headToNeck = new THREE.Quaternion(); // from the skull bone back to the neck bone as they stand in the bind pose

  private hands: Hand[] = [];
  private stones: readonly Stone[] = [];
  private gripTime?: number;
  private stump: THREE.Bone | null = null;
  private hem = { long: 0.16, thick: 0.085 }; // how far the flesh hangs below the hips, and half its thickness

  /** Once, in bind pose. Other modes keep the original skeleton and hand solve. */
  setHandholds(stones:readonly Stone[]) {
    this.stones=stones.filter(s=>Math.abs(s.quat[0])>.999999);
    if(this.stones.length)for(const h of this.hands)h.fingers??=knuckles(this.root,h.bone);
  }

  // Signed motion about the actual MuJoCo hinge. Relative rotations avoid treating
  // shoulder rotation, whole-body roll or an inverted fall as a backward elbow.
  private hinge(parent:THREE.Object3D,child:THREE.Object3D) {
    const q=parent.getWorldQuaternion(this.q).invert().multiply(child.getWorldQuaternion(this.r));
    return Math.atan2(-2*q.y*q.w, q.w*q.w-q.y*q.y);
  }

  /**
   * A hand is a round capsule to the physics and three times as wide as it is thick to the eye. On the floor it is turned about
   * its own length until palm or back lies flat, whichever is nearer; standing on edge it sank in by half its width.
   */
  private settleHands(dt:number,a?:Palms,b?:Palms,mix=0) {
    for (const { upper, lower, body, palm, hand, forearm, arm, humerus, length, reach,side,fingers } of this.hands) {
      const elbow=this.hinge(upper,lower),wrist=this.hinge(lower,body);
      body.getWorldQuaternion(this.q);
      const along = this.a.copy(Z).applyQuaternion(this.q), height = body.getWorldPosition(this.b).y - reach * along.y;
      const floor = 1 - THREE.MathUtils.smoothstep(height, 0.05, 0.15);
      let near=floor;
      if(fingers){
        const middle=this.p.copy(this.b).addScaledVector(along,-reach);
        const tip=this.c.copy(this.b).addScaledVector(along,-1.6*reach);
        fingers.distance=Infinity;
        fingers.stone=undefined;
        fingers.inside=fingers.weight=0;
        for(const s of this.stones){
          const distance=Math.min(topDistance(this.b,s),topDistance(middle,s),topDistance(tip,s));
          if(distance>=fingers.distance)continue;
          fingers.distance=distance;
          fingers.stone=s;
          const margin=Math.min(s.size[0]-Math.abs(tip.x-s.pos[0]),s.size[1]-Math.abs(tip.z+s.pos[1]));
          fingers.inside=THREE.MathUtils.smoothstep(margin,0,.022);
          const matches=(m?:Mark)=>!!m&&Math.abs(m.z-s.pos[2]-s.size[2])<.025&&
            Math.abs(m.x-s.pos[0])<s.size[0]+.012&&Math.abs(m.y-s.pos[1])<s.size[1]+.012;
          fingers.weight=(matches(a?.[side])?1-mix:0)+(matches(b?.[side])?mix:0);
        }
        near=Math.max(floor,(1-THREE.MathUtils.smoothstep(fingers.distance,.09,.2))*
          THREE.MathUtils.smoothstep(-wrist,0,.45));
      }
      // Passive wrists can drive through the soft joint stops during impacts.
      // Retarget the excess bend only. Leave more range over a planted palm.
      const free = (19+26*near)*DEG, span=(31-6*near)*DEG;
      const excess = Math.max(0,Math.abs(wrist)-free);
      // Limit the shift at the centre of a long hand before applying the final stop.
      const correction = Math.min(.032/reach,excess-span*Math.tanh(excess/span));
      const bend = Math.sign(wrist)*Math.min(70*DEG,Math.abs(wrist)-correction);
      // Keep the bearing from elbow to palm centre by sharing a few degrees
      // with the forearm. Keep elbows on their anatomical side of straight.
      const bearing = (angle:number)=>Math.atan2(reach*Math.sin(angle),length+reach*Math.cos(angle));
      const share = THREE.MathUtils.clamp(bearing(wrist)-bearing(bend),-4*DEG,4*DEG);
      const flex=THREE.MathUtils.clamp(elbow+share,0,140*DEG);
      arm.bend=0;
      if (elbow!==flex || wrist!==bend) {
        // In the common hinge plane, align the corrected shoulder-to-palm ray
        // with the measured one. Fade near a fully folded arm to avoid a singularity.
        const a=humerus+length*Math.cos(elbow)+reach*Math.cos(elbow+wrist);
        const b=length*Math.sin(elbow)+reach*Math.sin(elbow+wrist);
        const c=humerus+length*Math.cos(flex)+reach*Math.cos(flex+bend);
        const d=length*Math.sin(flex)+reach*Math.sin(flex+bend);
        arm.bend=THREE.MathUtils.clamp(Math.atan2(b*c-a*d,a*c+b*d),-5*DEG,5*DEG)
          *THREE.MathUtils.smoothstep(a*a+b*b,.004,.023);
      }
      hand.roll=0;
      if(floor>0){
        const flat = this.b.copy(UP).addScaledVector(along, -along.y), level = THREE.MathUtils.smoothstep(flat.length(), 0.2, 0.5); // a hand hanging straight down has no flat side to choose
        const n = this.c.copy(palm).applyQuaternion(this.q);
        const turn = Math.atan2(this.p.crossVectors(n, flat).dot(along), n.dot(flat));
        // Continuous, bounded roll towards the nearest face, including when edge-on.
        hand.roll = .5*Math.sin(2*turn)*floor*level;
      }
      if(fingers){
        // Turn the palm, not the back of the hand, onto a raised grip.
        // Unwind the bind pronation gradually on approach. The forearm
        // takes most of this turn, keeping the relative wrist twist small.
        const upside=this.c.copy(palm).applyQuaternion(this.q).y;
        const engage=(1-THREE.MathUtils.smoothstep(fingers.distance,.055,.13))*
          THREE.MathUtils.smoothstep(upside,-.17,.03)*THREE.MathUtils.smoothstep(-wrist,.01,.24);
        if(dt>.2||fingers.distance>.16||upside<-.44)fingers.ready=0;
        fingers.ready=Math.max(engage,fingers.ready,fingers.weight);
        const release=(1-THREE.MathUtils.smoothstep(fingers.distance,.09,.16))*
          THREE.MathUtils.smoothstep(upside,-.44,-.14);
        if(!floor)hand.roll=(side==='left'?1:-1)*(170+6*fingers.inside)*DEG*release*fingers.ready;
        fingers.turn+=THREE.MathUtils.clamp(hand.roll-fingers.turn,-10.5*dt,10.5*dt);
        hand.roll=fingers.turn;
        // With the tips over the top, bias the corrected shoulder ray towards
        // the wrist instead of the palm centre. Leave an edge hook alone.
        const plant=fingers.ready*fingers.inside*(1-THREE.MathUtils.smoothstep(fingers.distance,.037,.070));
        const lean=THREE.MathUtils.clamp(.14*(bend-wrist),-3*DEG,3*DEG);
        arm.bend=THREE.MathUtils.clamp(arm.bend+plant*lean,-5*DEG,5*DEG);
      }
      forearm.bend=arm.bend+flex-elbow;
      hand.bend=forearm.bend+bend-wrist;
      forearm.roll = FOREARM_SHARE * hand.roll;
    }
  }

  // The fingers extend beyond the end of the hand capsule. Let the stone
  // push them back at the knuckles. Only a loaded hand closes a small gap.
  private press(fingers:Fingers,dt:number){
    const {bone,axis,points,stone,distance,weight}=fingers;
    bone.quaternion.identity();
    if(!stone)return;
    const {pos:c,size:r}=stone;
    const fade=(1-THREE.MathUtils.smoothstep(distance,.108,.19))*
      THREE.MathUtils.smoothstep(Math.abs(fingers.turn),1.5,2.5);
    let angle=0;
    for(let j=0;j<5&&fade>0;j++){
      bone.updateWorldMatrix(j===0,false);
      let gap=Infinity;
      for(const sample of points){
        const p=this.p.copy(sample).applyMatrix4(bone.matrixWorld);
        const d=Math.max(Math.abs(p.x-c[0])-r[0],Math.abs(p.z+c[1])-r[1],p.y-c[2]-r[2]);
        if(d<gap)gap=d;
      }
      // A damped step towards zero signed gap along the measured finger.
      const next=THREE.MathUtils.clamp(angle-6*(gap+.003*weight),-6*DEG*weight,35*DEG);
      if(Math.abs(next-angle)<.001)break;
      angle=next;
      bone.quaternion.setFromAxisAngle(axis,angle*fade);
    }
    fingers.bend+=THREE.MathUtils.clamp(angle*fade-fingers.bend,-7*dt,7*dt);
    bone.quaternion.setFromAxisAngle(axis,fingers.bend);
  }

  /** Lay the stump along the floor when the pelvis would drive it in. */
  private trail(pelvis: THREE.Object3D) {
    const { long: LONG, thick: THICK } = this.hem, A = Math.hypot(LONG, THICK);
    const down = this.a.set(0, 0, -1).applyQuaternion(pelvis.getWorldQuaternion(this.q)), height = pelvis.getWorldPosition(this.p).y;
    const dip = Math.asin(THREE.MathUtils.clamp(-down.y, -1, 1)), most = Math.asin(THREE.MathUtils.clamp(height / A, 0, 1)) - Math.atan2(THICK, LONG);
    const axis = this.b.crossVectors(down, UP), stump = this.stump!, hips = this.worldQ.get(this.hips)!;
    const bend = height >= A || axis.lengthSq() < 1e-4 ? 0 : THREE.MathUtils.clamp(dip - most, 0, 70 * DEG);
    this.r.setFromAxisAngle(axis.normalize(), bend).multiply(hips); // stump attitude, world
    stump.quaternion.copy(this.q.copy(hips).invert().multiply(this.r));
  }

  /** Call after the physics body objects have their world matrices for this frame. */
  update(a?:Palms,b?:Palms,mix=0,time?:number) {
    const parentOfHips = this.hips.parent!;
    parentOfHips.updateWorldMatrix(true, false);
    this.pelvis.getWorldQuaternion(this.q);
    this.pelvis.getWorldPosition(this.p).add(this.hipsOffset.clone().applyQuaternion(this.q));
    this.hips.position.copy(parentOfHips.worldToLocal(this.p));
    const delta=time===undefined||this.gripTime===undefined?1:time-this.gripTime;
    const dt=delta<0||delta>.2?1:delta;
    this.gripTime=time;
    this.settleHands(dt,a,b,mix);
    for (const bone of this.bones) {
      const parent = bone.parent!;
      let pq = this.worldQ.get(parent);
      if (!pq) { pq = parent.getWorldQuaternion(new THREE.Quaternion()); if (parent === parentOfHips) this.worldQ.set(parent, pq); }
      let wq = this.worldQ.get(bone);
      if (!wq) { wq = new THREE.Quaternion(); this.worldQ.set(bone, wq); }
      const d = this.driven.get(bone);
      if (d) {
        d.body.getWorldQuaternion(wq);
        if (d.turn?.bend) wq.multiply(this.r.setFromAxisAngle(HINGE,d.turn.bend));
        if (d.turn?.roll) wq.multiply(this.r.setFromAxisAngle(Z,d.turn.roll));
        wq.multiply(d.offset);
        bone.quaternion.copy(pq).invert().multiply(wq);
      } else {
        if (bone === this.neck?.bone) { // half way from the chest to the head
          this.neck.body.getWorldQuaternion(this.q).multiply(this.driven.get(this.neck.head)!.offset).multiply(this.headToNeck);
          bone.quaternion.copy(this.neck.bind).slerp(this.r.copy(pq).invert().multiply(this.q), 0.5);
        }
        wq.copy(pq).multiply(bone.quaternion);
      }
    }
    if(this.stones.length)for(const {fingers} of this.hands)if(fingers)this.press(fingers,dt);
    if (this.stump) this.trail(this.pelvis);
    if (this.neck) { // the skull goes where the physics head is, not where half a bend would leave it
      const { bone, head, body, chest, at } = this.neck;
      bone.updateWorldMatrix(true, false);
      this.p.copy(at).applyMatrix4(body.matrixWorld);
      // The physics lets a hanging chin or cheek press a little way into the chest. Ease the drawn head out of the clothes there.
      const over = this.a.set(0, 0, 1).applyQuaternion(body.getWorldQuaternion(this.q)), up = this.b.set(0, 0, 1).applyQuaternion(chest.getWorldQuaternion(this.q));
      const ahead = this.c.set(1, 0, 0).applyQuaternion(this.q).dot(over) / Math.max(Math.sin(over.angleTo(up)), 1e-6); // 1 nodding, 0 to the side, -1 tipped back: nothing in the way there
      const ease = THREE.MathUtils.smoothstep(over.angleTo(up) / DEG, 25, 50) * THREE.MathUtils.smoothstep(ahead, -0.7, 0);
      if (ease > 0) {
        const axis = this.c.crossVectors(over, up).normalize();
        over.addScaledVector(up, -over.dot(up)).normalize().add(up).normalize(); // out of the chest: half the way the head leans, half up
        this.p.addScaledVector(over, EASE_OUT * ease);
        this.q.setFromAxisAngle(axis, EASE_BACK * ease).multiply(this.worldQ.get(head)!);
        head.quaternion.copy(this.r.copy(this.worldQ.get(bone)!).invert().multiply(this.q));
      }
      head.position.copy(bone.worldToLocal(this.p));
    }
  }
}

/**
 * Share a bend of the neck between three bones, so a head hanging 50 degrees over does not pinch the throat.
 * The rigger's weights say how far each vertex goes with the head, 0 to 1 (a); the vertex keeps that share, but reaches it
 * through the half-turned neck bone: head a*a, neck 2a(1-a), trunk (1-a)*(1-a).
 * On the neckless rigs (builder, mutant, giant) the rigger tied much of the skull to the chest (teeth 0.6, ears 0.4), so the
 * face melted as the head turned. There a is first raised until the skull itself, the vertices round the physics head, has 1.
 */
function softenNeck(mesh: THREE.SkinnedMesh, skull: { at: THREE.Vector3; r: number }) {
  const g = mesh.geometry, si = g.attributes.skinIndex as THREE.BufferAttribute, sw = g.attributes.skinWeight as THREE.BufferAttribute, names = mesh.skeleton.bones.map((b) => b.name);
  const head = names.indexOf('Head'), neck = names.indexOf('neck');
  if (head < 0 || neck < 0) return;
  const withHead = new Set(['Head', 'head_end', 'headfront', 'neck'].map((n) => names.indexOf(n)));
  const share = new Float32Array(si.count), inSkull: number[] = [], v = new THREE.Vector3();
  mesh.updateWorldMatrix(true, false);
  for (let i = 0; i < si.count; i++) {
    let a = 0, all = 0;
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); all += w; if (withHead.has(si.getComponent(i, k))) a += w; }
    share[i] = a = all > 0 ? a / all : 0;
    if (a < 0.25) continue;
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
    if (v.distanceTo(skull.at) < 1.2 * skull.r && v.y > skull.at.y - 0.5 * skull.r) inSkull.push(a);
  }
  inSkull.sort((x, y) => x - y);
  const full = inSkull.length > 50 ? inSkull[Math.floor(inSkull.length * 0.05)] : 1;
  for (let i = 0; i < si.count; i++) {
    if (!share[i]) continue;
    const a = Math.min(share[i] / full, 1) ** (1 + 2.6 * (1 - full)), b = 1 - a; // the power keeps shoulders and straps, which had a little of it, where they were
    const trunk = [0, 1, 2, 3].map((k) => [si.getComponent(i, k), sw.getComponent(i, k)]).filter(([j, w]) => w > 0 && !withHead.has(j)).sort((x, y) => y[1] - x[1]).slice(0, 2);
    const sum = trunk.reduce((n, [, w]) => n + w, 0), rest = trunk.map(([j, w]) => [j, (w / sum) * b * b]);
    while (rest.length < 2) rest.push([head, 0]);
    si.setXYZW(i, head, neck, rest[0][0], rest[1][0]);
    sw.setXYZW(i, sum > 0 ? a * a : 1, sum > 0 ? 2 * a * b : 0, rest[0][1], rest[1][1]);
  }
  si.needsUpdate = sw.needsUpdate = true;
}

/**
 * What hangs below the hips of the legless rig is dead flesh the physics knows nothing of: 20 cm that went straight into the
 * floor whenever the pelvis pitched down in a pull. It gets a bone of its own, which gives way to the floor and trails.
 */
function dressStump(model: THREE.Object3D, hips: THREE.Bone, at: THREE.Vector3): { bone: THREE.Bone; long: number; thick: number } {
  const top = at.y, drop: number[] = [], deep: number[] = [];
  const stump = new THREE.Bone();
  stump.name = 'Stump';
  hips.add(stump);
  stump.updateWorldMatrix(true, false);
  const v = new THREE.Vector3(), meshes: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  for (const mesh of meshes) {
    const old = mesh.skeleton, from = old.bones.indexOf(hips), to = old.bones.length;
    const si = mesh.geometry.attributes.skinIndex as THREE.BufferAttribute, sw = mesh.geometry.attributes.skinWeight as THREE.BufferAttribute;
    mesh.updateWorldMatrix(true, false);
    for (let i = 0; i < si.count; i++) {
      const low = 1 - THREE.MathUtils.smoothstep(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).y, top - 0.09, top + 0.01);
      if (low <= 0) continue;
      if (low >= 1) { drop.push(top - v.y); deep.push(Math.abs(v.x - at.x)); } // the drawn zombie faces +X here
      let k = 0, spare = 0;
      for (let c = 1; c < 4; c++) if (sw.getComponent(i, c) < sw.getComponent(i, spare)) spare = c;
      while (k < 4 && !(si.getComponent(i, k) === from && sw.getComponent(i, k) > 0)) k++;
      if (k === 4) continue;
      const w = sw.getComponent(i, k);
      if (low >= 1 || spare === k) { si.setComponent(i, k, to); continue; }
      sw.setComponent(i, k, w * (1 - low));
      si.setComponent(i, spare, to); sw.setComponent(i, spare, w * low + sw.getComponent(i, spare));
    }
    si.needsUpdate = sw.needsUpdate = true;
    mesh.bind(new THREE.Skeleton([...old.bones, stump], [...old.boneInverses, old.boneInverses[from].clone()]), mesh.bindMatrix);
    mesh.updateMatrixWorld(true); // bind() leaves the mesh thinking it stands at the origin until this
  }
  // The first crawler's measures are the least; a thicker or longer trunk has its own.
  const high = (a: number[], least: number) => Math.max(a.sort((x, y) => x - y)[Math.floor(0.97 * a.length)] ?? 0, least);
  return { bone: stump, long: high(drop, 0.16), thick: high(deep, 0.085) };
}

// This hand is a single weighted bone in the original mesh. Split its
// distal weights over one knuckle hinge, retaining the original bind pose.
function knuckles(model:THREE.Object3D,hand:THREE.Bone):Fingers|undefined {
  const wrist=hand.getWorldPosition(new THREE.Vector3());
  const flesh=middle(model,hand.name);
  if(!flesh)return;
  const along=flesh.sub(wrist),length=along.length();
  along.normalize();
  const bone=new THREE.Bone(),points:THREE.Vector3[]=[];
  bone.name=hand.name+'Fingers';
  bone.position.copy(hand.worldToLocal(wrist.clone().addScaledVector(along,.73*length)));
  hand.add(bone);
  bone.updateWorldMatrix(true,false);
  const toLocal=bone.matrixWorld.clone().invert();
  const axis=along.clone().cross(UP).transformDirection(toLocal);
  const v=new THREE.Vector3();
  model.traverse(o=>{
    const m=o as THREE.SkinnedMesh;
    if(!m.isSkinnedMesh)return;
    const old=m.skeleton,from=old.bones.indexOf(hand),to=old.bones.length;
    if(from<0)return;
    const {skinIndex:si,skinWeight:sw}=m.geometry.attributes;
    for(let i=0;i<si.count;i++){
      let k=0,spare=0;
      while(k<4&&!(si.getComponent(i,k)===from&&sw.getComponent(i,k)>.5))k++;
      if(k===4)continue;
      m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld);
      const t=v.sub(wrist).dot(along)/length;
      const part=THREE.MathUtils.smoothstep(t,.46,.96);
      if(!part)continue;
      if(part===1)points.push(v.add(wrist).applyMatrix4(toLocal).clone());
      for(let j=1;j<4;j++)if(sw.getComponent(i,j)<sw.getComponent(i,spare))spare=j;
      const w=sw.getComponent(i,k);
      if(part===1||spare===k)si.setComponent(i,k,to);
      else{
        si.setComponent(i,spare,to);
        sw.setComponent(i,k,w*(1-part));
        sw.setComponent(i,spare,w*part+sw.getComponent(i,spare));
      }
    }
    const inverse=bone.matrix.clone().invert().multiply(old.boneInverses[from]);
    m.bind(new THREE.Skeleton([...old.bones,bone],[...old.boneInverses,inverse]),m.bindMatrix);
    m.updateMatrixWorld(true);
  });
  return {axis,bone,points,distance:Infinity,inside:0,weight:0,turn:0,bend:0,ready:0};
}

/** Middle of the skin that follows one bone, world, as the model stands. Null if there is none. */
function middle(model: THREE.Object3D, bone: string): THREE.Vector3 | null {
  const sum = new THREE.Vector3(), v = new THREE.Vector3();
  let n = 0;
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, b = m.skeleton.bones.findIndex((x) => x.name === bone);
    for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === b && sw.getComponent(i, k) > 0.7) { sum.add(m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld)); n++; }
  });
  return n > 20 ? sum.multiplyScalar(1 / n) : null;
}
