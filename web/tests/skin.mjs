// The drawn body against the physics body it covers, on every rig in assets/zombies_fit: the skull stays on the physics head however
// the neck bends and keeps its shape, the hands lie along their capsules, the legless stump gives way to the floor.   node tests/skin.mjs [body ...]
import loadMujoco from '@mujoco/mujoco';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Sim } from '../src/sim.ts';
import { Skin } from '../src/skin.ts';

const root = new URL('../../', import.meta.url), read = (f) => readFileSync(new URL(f, root)), DEG = Math.PI / 180;
const mj = await loadMujoco(), spec = JSON.parse(read('spec/controller_spec.json').toString());
let failed = 0;
const check = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); };

/** Nodes, bones, skin weights and vertices of a GLB; no textures, which need a browser. */
function rig(file) {
  const b = read(file), n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const KIND = { 5121: ['readUInt8', 1, 255], 5123: ['readUInt16LE', 2, 65535], 5125: ['readUInt32LE', 4, 1], 5126: ['readFloatLE', 4, 1] }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const numbers = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], [get, bytes, top] = KIND[a.componentType], w = SIZE[a.type], step = v.byteStride ?? bytes * w, at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Float32Array.from({ length: a.count * w }, (_, k) => bin[get](at + Math.floor(k / w) * step + (k % w) * bytes) / (a.normalized ? top : 1));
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
      const m = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial()); nodes[i].add(m); meshes.push(m);
      m.bind(new THREE.Skeleton(s.joints.map((j) => nodes[j]), s.joints.map((_, j) => new THREE.Matrix4().fromArray(ib, 16 * j))), new THREE.Matrix4());
    }
  });
  return { scene, meshes };
}

const wanted = process.argv.slice(2), names = readdirSync(new URL('model/bodies/', root)).filter((f) => f.endsWith('.xml')).map((f) => f.slice(0, -4)).filter((b) => (!wanted.length || wanted.includes(b)) && existsSync(new URL(`assets/zombies_fit/${b}/${b}_rigged.glb`, root)));
for (const name of names) {
  const sim = new Sim(mj, read(`model/bodies/${name}.xml`).toString(), spec), m = sim.model, d = sim.data;
  const world = new THREE.Group(); world.rotation.x = -Math.PI / 2;
  const bodies = new Map(), id = (kind, n) => mj.mj_name2id(m, kind, n);
  for (let b = 0; b < m.nbody; b++) { const o = new THREE.Group(); world.add(o); bodies.set(mj.mj_id2name(m, 1, b), o); }
  /** Rest pose with some joints turned (radians); then every body where the physics puts it. */
  const pose = (turn = {}, whole) => {
    sim.restPose(6, 0);
    for (const [j, v] of Object.entries(turn)) { const i = id(3, j); if (i >= 0) d.qpos[m.jnt_qposadr[i]] = v; }
    whole?.(m.jnt_qposadr[Array.from(m.jnt_type).indexOf(0)]);
    mj.mj_kinematics(m, d);
    let b = 0; for (const o of bodies.values()) { o.position.set(d.xpos[3 * b], d.xpos[3 * b + 1], d.xpos[3 * b + 2]); o.quaternion.set(d.xquat[4 * b + 1], d.xquat[4 * b + 2], d.xquat[4 * b + 3], d.xquat[4 * b]); b++; }
    world.updateMatrixWorld(true);
  };
  pose();
  const head = id(5, 'head'), r = m.geom_size[3 * head], x = d.geom_xpos, at = new THREE.Vector3(x[3 * head], x[3 * head + 2], -x[3 * head + 1]);
  const q = new Map([...bodies].map(([n, o]) => [n, o.quaternion.clone()])), p = new Map([...bodies].map(([n, o]) => [n, o.getWorldPosition(new THREE.Vector3())]));
  const { scene, meshes } = rig(`assets/zombies_fit/${name}/${name}_rigged.glb`);
  const skin = new Skin(scene, (n) => bodies.get(n) ?? null, world.quaternion, { pos: (n) => p.get(n)?.clone() ?? null, quat: (n) => q.get(n)?.clone() ?? null, skull: { at, r } }, true);
  const v = new THREE.Vector3(), draw = () => { skin.update(); skin.root.updateMatrixWorld(true); };
  const each = (f) => meshes.forEach((s) => { for (let i = 0; i < s.geometry.attributes.position.count; i++) f(s, i, s.getVertexPosition(i, v).applyMatrix4(s.matrixWorld)); });
  const share = (s, i, bone) => { let w = 0; for (let k = 0; k < 4; k++) if (s.skeleton.bones[s.geometry.attributes.skinIndex.getComponent(i, k)].name === bone) w += s.geometry.attributes.skinWeight.getComponent(i, k); return w; };

  // skull: vertices round the physics head as the rig was measured (its bind pose, before anything is drawn), carried rigidly by
  // that head, against where they are drawn
  const H = bodies.get('head'), H0 = H.matrixWorld.clone().invert(), skull = [];
  each((s, i, w) => { if (w.distanceTo(at) < 1.15 * r && w.y > at.y - 0.5 * r && share(s, i, 'Head') > 0.3) skull.push([s, i, w.clone().applyMatrix4(H0)]); });
  let off = 0, size = 0, tilt = 0; const Q0 = skin.root.getObjectByName('Head').getWorldQuaternion(new THREE.Quaternion()), B0 = H.getWorldQuaternion(new THREE.Quaternion());
  for (const turn of [{}, { neck_y: 55 * DEG }, { neck_y: -40 * DEG }, { neck_x: 45 * DEG }, { neck_z: 60 * DEG }, { neck_y: 40 * DEG, neck_x: -35 * DEG, neck_z: 25 * DEG }]) {
    pose(turn); draw();
    const drawn = skull.map(([s, i]) => s.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(s.matrixWorld)), true_ = skull.map(([, , l]) => l.clone().applyMatrix4(H.matrixWorld));
    const mid = (a) => a.reduce((c, w) => c.add(w), new THREE.Vector3()).multiplyScalar(1 / a.length), spread = (a, c) => Math.sqrt(a.reduce((n, w) => n + w.distanceToSquared(c), 0) / a.length), a = mid(drawn), b = mid(true_);
    off = Math.max(off, a.distanceTo(b)); size = Math.max(size, Math.abs(spread(drawn, a) / spread(true_, b) - 1));
    const moved = H.getWorldQuaternion(new THREE.Quaternion()).multiply(B0.clone().invert()).multiply(Q0); tilt = Math.max(tilt, moved.angleTo(skin.root.getObjectByName('Head').getWorldQuaternion(new THREE.Quaternion())) / DEG);
  }
  let text = `skull within ${(100 * off).toFixed(1)} cm and ${tilt.toFixed(1)} degrees of the physics head, size within ${(100 * size).toFixed(1)}%`, ok = skull.length > 100 && off < Math.max(0.02, 0.12 * r) && tilt < 5 && size < 0.04;

  // hands: the middle of the flesh on the axis of the capsule
  pose(); draw(); let aside = 0, hands = 0;
  for (const [body, bone] of [['r_hand', 'RightHand'], ['l_hand', 'LeftHand']]) {
    const o = bodies.get(body); if (!o) continue;
    const c = new THREE.Vector3(); let n = 0; each((s, i, w) => { if (share(s, i, bone) > 0.7) { c.add(w); n++; } });
    c.multiplyScalar(1 / n); o.worldToLocal(c); aside = Math.max(aside, Math.hypot(c.x, c.y)); hands++;
  }
  text += `; ${hands} hands within ${(100 * aside).toFixed(1)} cm of their capsules`; ok &&= aside < 0.015;

  // stump: belly down, hips pitched into the floor as in a pull
  if (!bodies.has('l_thigh') && !bodies.has('r_thigh')) {
    pose({}, (a) => { const e = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 52 * DEG); d.qpos[a + 2] = Math.max(0.105, m.geom_size[3 * id(5, 'pelvis')] + 0.011); d.qpos.set([e.w, e.x, e.y, e.z], a + 3); }); draw();
    let low = 9; each((s, i, w) => { if (share(s, i, 'Head') < 0.1 && ['LeftHand', 'RightHand', 'LeftForeArm', 'RightForeArm'].every((b) => share(s, i, b) < 0.1)) low = Math.min(low, w.y); });
    text += `; stump ${(-100 * low).toFixed(1)} cm into the floor with the hips 38 degrees down`; ok &&= low > -0.05;
  }
  check(ok, `${name.padEnd(15)}${text}`);
  sim.dispose();
}
process.exit(failed ? 1 : 0);
