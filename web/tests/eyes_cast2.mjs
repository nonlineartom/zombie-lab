// Eyes of the second cast on their own rigs: found, fitted into the lids, and held on the player however the head lolls. The two-headed
// man's two pairs are checked with his heads turned opposite ways.   node tests/eyes_cast2.mjs [body ...]
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Eyes } from '../src/eyes.ts';
const root = new URL('../../', import.meta.url), read = (f) => readFileSync(new URL(f, root)), DEG = Math.PI / 180;
/** Nodes, bones, skin weights and vertices of a GLB; no textures, which need a browser. */
function rig(file) {
  const b = read(file), n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const KIND = { 5121: ['readUInt8', 1, 255], 5123: ['readUInt16LE', 2, 65535], 5125: ['readUInt32LE', 4, 1], 5126: ['readFloatLE', 4, 1] }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const numbers = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], [get, bytes, top] = KIND[a.componentType], w = SIZE[a.type], step = v.byteStride ?? bytes * w, at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Float64Array.from({ length: a.count * w }, (_, k) => bin[get](at + Math.floor(k / w) * step + (k % w) * bytes) / (a.normalized ? top : 1));
  };
  const joints = new Set(g.skins[0].joints), meshes = [];
  const nodes = g.nodes.map((d, i) => { const o = joints.has(i) ? new THREE.Bone() : new THREE.Object3D(); o.name = d.name ?? ''; if (d.matrix) new THREE.Matrix4().fromArray(d.matrix).decompose(o.position, o.quaternion, o.scale); if (d.translation) o.position.set(...d.translation); if (d.rotation) o.quaternion.set(...d.rotation); if (d.scale) o.scale.set(...d.scale); return o; });
  g.nodes.forEach((d, i) => (d.children ?? []).forEach((c) => nodes[i].add(nodes[c])));
  const scene = new THREE.Group(); g.scenes[g.scene ?? 0].nodes.forEach((i) => scene.add(nodes[i]));
  g.nodes.forEach((d, i) => {
    if (d.skin === undefined) return;
    const s = g.skins[d.skin], ib = numbers(s.inverseBindMatrices);
    for (const p of g.meshes[d.mesh].primitives) {
      const geo = new THREE.BufferGeometry(), a = p.attributes;
      geo.setAttribute('position', new THREE.BufferAttribute(numbers(a.POSITION), 3));
      geo.setAttribute('skinIndex', new THREE.BufferAttribute(Uint16Array.from(numbers(a.JOINTS_0)), 4));
      geo.setAttribute('skinWeight', new THREE.BufferAttribute(numbers(a.WEIGHTS_0), 4));
      if (p.indices !== undefined) { const ix = numbers(p.indices); geo.setIndex(Array.from(ix, (v) => Math.round(v))); }
      const m = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial()); nodes[i].add(m); meshes.push(m);
      m.bind(new THREE.Skeleton(s.joints.map((j) => nodes[j]), s.joints.map((_, j) => new THREE.Matrix4().fromArray(ib, 16 * j))), new THREE.Matrix4());
    }
  });
  return { scene, meshes };
}

const all = 'riot_officer bride chef old_woman runner knuckle_brute tiny_husk stilt_legs ball armless one_leg half_crawler scythe_arm big_head two_heads'.split(' ');
let failed = 0;
for (const name of process.argv.length > 2 ? process.argv.slice(2) : all) {
  const { scene } = rig(`assets/zombies_fit/${name}/${name}_rigged.glb`), model = new THREE.Group(); model.add(scene); model.rotation.y = Math.PI / 2; model.updateMatrixWorld(true);
  const heads = []; model.traverse((o) => { if (/^Head2?$/.test(o.name)) heads.push(o); });
  const eyes = new Eyes(model, new THREE.Vector3(1, 0, 0)), found = []; model.traverse((o) => { if (/^(Left|Right)Eye$/.test(o.name)) found.push(o); });
  const want = name === 'two_heads' ? 4 : 2, at = heads[0].getWorldPosition(new THREE.Vector3()), bind = heads.map((h) => h.quaternion.clone()), parent = heads.map((h) => h.parent.getWorldQuaternion(new THREE.Quaternion()));
  const rest = found.map((e) => e.getWorldQuaternion(new THREE.Quaternion()));
  let worst = 0;
  for (const [yaw, pitch, roll] of [[0, 0, 0], [30, 0, 0], [-30, 0, 0], [0, 25, 0], [0, -25, 0], [0, 20, 35], [15, 15, -35]]) {
    heads.forEach((h, k) => { const s = k ? -1 : 1, turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(s * roll * DEG, s * yaw * DEG, -s * pitch * DEG, 'YZX')); h.quaternion.copy(parent[k]).invert().multiply(turn).multiply(parent[k]).multiply(bind[k]); });
    model.updateMatrixWorld(true); const target = new THREE.Vector3(at.x + 3, at.y, at.z);
    for (let i = 0; i < 60; i++) eyes.update(target, 1 / 60);
    model.updateMatrixWorld(true);
    found.forEach((e, i) => { const g = new THREE.Vector3(1, 0, 0).applyQuaternion(e.getWorldQuaternion(new THREE.Quaternion()).multiply(rest[i].clone().invert())); worst = Math.max(worst, g.angleTo(target.clone().sub(e.getWorldPosition(new THREE.Vector3())).normalize()) / DEG); });
  }
  const ok = found.length === want && worst < 1; if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(14)} ${found.length} eyes, never more than ${worst.toFixed(2)} deg off the player over 7 head poses`);
}
process.exit(failed ? 1 : 0);
