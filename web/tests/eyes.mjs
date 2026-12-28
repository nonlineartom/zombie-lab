// Eyes on a lolling head: builds the node tree of a real rig, flops its head about and checks where the eyes point.
// node tests/eyes.mjs [rig.glb]
import fs from 'node:fs';
import * as THREE from 'three';
import { Eyes } from '../src/eyes.ts';
const file = process.argv[2] ?? '../assets/zombies/hoodie_premium/hoodie_premium_rigged.glb';
const b = fs.readFileSync(file), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
const joints = new Set(g.skins[0].joints);
const nodes = g.nodes.map((n, i) => { const o = joints.has(i) ? new THREE.Bone() : new THREE.Object3D(); o.name = n.name ?? ''; if (n.translation) o.position.set(...n.translation); if (n.rotation) o.quaternion.set(...n.rotation); if (n.scale) o.scale.set(...n.scale); return o; });
g.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => nodes[i].add(nodes[c])));
const root = new THREE.Group(); g.scenes[g.scene ?? 0].nodes.forEach((i) => root.add(nodes[i]));
root.rotation.y = Math.PI / 2; root.updateMatrixWorld(true); // as skin.ts: rig +Z -> physics +X
const eyes = new Eyes(root, new THREE.Vector3(1, 0, 0));
if (!eyes.present) { console.log('FAIL no eyes found'); process.exit(1); }
const head = nodes.find((n) => n.name === 'Head'), left = nodes.find((n) => /lefteye/i.test(n.name));
const bind = head.quaternion.clone(), eyeBind = left.quaternion.clone(), hw = head.getWorldPosition(new THREE.Vector3());
// true gaze: the rig's own forward (+Z in rig space) carried by the eye node
const eyeQ0 = left.getWorldQuaternion(new THREE.Quaternion());
const gaze = () => { left.updateWorldMatrix(true, false); return new THREE.Vector3(1, 0, 0).applyQuaternion(left.getWorldQuaternion(new THREE.Quaternion()).multiply(eyeQ0.clone().invert())); };
const parentW = head.parent.getWorldQuaternion(new THREE.Quaternion());
let bad = 0;
for (const [name, yaw, pitch, roll, reach] of [['upright', 0, 0, 0, 1], ['rolled 45', 0, 0, 45, 1], ['chin down 30', 0, 30, 0, 1], ['chin down 25, rolled 40', 0, 25, 40, 1], ['turned 35', 35, 0, 0, 1], ['head back 30', 0, -30, 0, 1], ['turned 90', 90, 0, 0, 0], ['chin down 70', 0, 70, 0, 0]]) {
  const target = new THREE.Vector3(hw.x + 3, hw.y, hw.z);
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...[roll, yaw, -pitch].map((x) => (x * Math.PI) / 180), 'YZX')); // about world x (roll), y (yaw), z (pitch)
  head.quaternion.copy(parentW).invert().multiply(turn).multiply(parentW).multiply(bind); root.updateMatrixWorld(true);
  for (let i = 0; i < 60; i++) eyes.update(target, 1 / 60);
  const p = left.getWorldPosition(new THREE.Vector3()), err = (gaze().angleTo(target.clone().sub(p).normalize()) * 180) / Math.PI;
  const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(turn), socket = (gaze().angleTo(fwd) * 180) / Math.PI;
  const ok = reach ? err < 0.5 : err > 5 && socket < 58; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} head ${name.padEnd(24)} eye off the player ${err.toFixed(1).padStart(5)} deg, turned ${socket.toFixed(0).padStart(3)} deg in its socket${reach ? '' : ' (out of reach: should hold at the edge)'}`);
}
// head shaking hard at 2 Hz: the eyes must hold
let worst = 0; head.quaternion.copy(bind);
for (let i = 0; i < 240; i++) {
  const t = i / 60, turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4 * Math.sin(12.6 * t), 0.35 * Math.sin(9 * t), 0.25 * Math.sin(12.6 * t + 1)));
  head.quaternion.copy(parentW).invert().multiply(turn).multiply(parentW).multiply(bind); root.updateMatrixWorld(true);
  eyes.update(new THREE.Vector3(hw.x + 3, hw.y, hw.z), 1 / 60); if (i > 10) worst = Math.max(worst, eyes.offTarget);
}
console.log(`${worst < 3 ? 'ok  ' : 'FAIL'} head wobbling at 2 Hz: eyes never more than ${worst.toFixed(1)} deg off the player`); if (worst >= 3) bad++;
process.exit(bad ? 1 : 0);
