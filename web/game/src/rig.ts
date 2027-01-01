// One zombie as it is drawn. It wears its skin over the solver's bodies; the picture never feeds back.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Skin, type RestPose } from '../../src/skin.ts';
import type { Geom, SlotInfo } from './world.ts';

const V = T.Vector3, Q = T.Quaternion, MAX = 14;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), files = new Map<string, Promise<ArrayBuffer>>();
/** The file only, so that later waves are there when they are needed. */
export const fetchRig = (id: string) => { let p = files.get(id); if (!p) { p = fetch(`lab/zombies/${id}.glb`).then((r) => { if (!r.ok) throw Error(`${id} did not load`); return r.arrayBuffer(); }); files.set(id, p); p.catch(() => files.delete(id)); } return p; };

/** One download, one set of textures and vertices, however many of them are in the yard. */
interface Mould { scene: T.Group; lods: T.BufferAttribute[][]; bind: Float32Array[]; skinned: [T.BufferAttribute, T.BufferAttribute][]; users: number }
// `?lists=3`: browsers keep these files for days, so a new layout needs a new address.
const moulds = new Map<string, Promise<Mould>>();
function mould(id: string) {
  let m = moulds.get(id); if (m) return m;
  m = Promise.all([fetchRig(id), fetch(`lab/zombies/${id}.lod?lists=3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)]).then(async ([file, lod]) => {
    const g = await loader.parseAsync(file.slice(0), ''), lods: T.BufferAttribute[][] = [];
    if (lod) { const d = new Uint32Array(lod); let k = 1; for (let i = 0; i < d[0]; i++) { const n = [d[k], d[k + 1], d[k + 2]]; k += 3; lods.push(n.map((c) => { const a = new T.BufferAttribute(d.slice(k, k + c), 1); k += c; return a; })); } }
    return { scene: g.scene, lods, bind: [], skinned: [], users: 0 };
  }); moulds.set(id, m); m.catch(() => moulds.delete(id)); return m;
}
const plain = (a: T.BufferAttribute | T.InterleavedBufferAttribute) => { const n = a.count, out = a.array instanceof Uint8Array && !a.normalized ? new Uint8Array(4 * n) : new Float32Array(4 * n); for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) out[4 * i + c] = a.getComponent(i, c); return new T.BufferAttribute(out, 4); };
/** A body of its own on the shared vertices. Skin re-weights the neck, so each copy starts from fresh weights. */
function cast(m: Mould) {
  const o = clone(m.scene) as T.Group;
  o.traverse((c) => { const k = c as T.SkinnedMesh; if (!k.isMesh) return; const mat = k.material as T.Material; k.material = mat.clone(); if (!k.isSkinnedMesh) return; const g = new T.BufferGeometry(); g.index = k.geometry.index; for (const [n, a] of Object.entries(k.geometry.attributes)) g.setAttribute(n, n === 'skinIndex' || n === 'skinWeight' ? plain(a as T.BufferAttribute) : (a as T.BufferAttribute)); g.boundingSphere = k.geometry.boundingSphere; k.geometry = g; });
  return o;
}

const WOUND = `
float wn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 k=vec4(0.,1.,113.,114.)+dot(i,vec3(1.,113.,57.));vec4 a=fract(sin(k)*43758.5453),b=fract(sin(k+57.)*43758.5453);vec4 z=mix(a,b,f.z);vec2 y=mix(z.xz,z.yw,f.x);return mix(y.x,y.y,f.y);}
`;
export interface Cloth { bind: Float32Array; normals: T.BufferAttribute | null; index: T.BufferAttribute; weight: T.BufferAttribute; uv: T.BufferAttribute | T.InterleavedBufferAttribute; bones: T.Bone[]; lods: T.BufferAttribute[]; material: T.MeshStandardMaterial; ready?: { p: T.BufferAttribute; n: T.BufferAttribute; b: T.BufferAttribute; w: T.BufferAttribute } }
export class Rig {
  readonly id: string; readonly skin: Skin; readonly groups = new Map<string, T.Group>(); readonly info: SlotInfo;
  stance = new Float32Array(0); readonly owner = new Map<string, number>(); private wounds = Array.from({ length: MAX }, () => new T.Vector4(0, -99, 0, 0)); private next = 0; private gone = { value: 0 }; private meshes: T.SkinnedMesh[] = []; private bones: T.Mesh[] = []; private rest: Map<string, { p: T.Vector3; q: T.Quaternion }>; private xray = false; private mould: Mould; private full: (T.BufferAttribute | null)[] = []; private detail = 0;

  private constructor(info: SlotInfo, m: Mould, world: T.Group, copy: number) {
    this.mould = m; m.users++; const model = cast(m); this.info = info; this.id = info.id;
    this.rest = new Map(info.bodies.map(([n], i) => [n, { p: new V(info.restPos[3 * i], info.restPos[3 * i + 1], info.restPos[3 * i + 2]), q: new Q(info.restQuat[4 * i + 1], info.restQuat[4 * i + 2], info.restQuat[4 * i + 3], info.restQuat[4 * i]) }]));
    for (const [n] of info.bodies) { const g = new T.Group(); this.groups.set(n, g); world.add(g); }
    const swap = (v: T.Vector3) => new V(v.x, v.z, -v.y), k = info.skull, rest: RestPose = { pos: (n) => { const r = this.rest.get(n); return r ? swap(r.p) : null; }, quat: (n) => this.rest.get(n)?.q.clone() ?? null, skull: k ? { at: swap(new V(k[0], k[1], k[2])), r: k[3] } : null };
    this.skin = new Skin(model, (n) => this.groups.get(n) ?? null, world.quaternion, rest, true);
    { // where each body stands when the skin is in its bind pose (arms out), which is not the solver's rest pose (arms down): what the crowd turns from
      const G = world.quaternion, names = info.bodies.map(([n]) => n), limb = /^[lr]_/; this.stance = new Float32Array(7 * names.length); names.forEach((n, j) => { const r = this.rest.get(n)!; this.stance.set([r.p.x, r.p.y, r.p.z, r.q.w, r.q.x, r.q.y, r.q.z], 7 * j); });
      this.skin.root.updateMatrixWorld(true); const driven = (this.skin as unknown as { driven: Map<T.Bone, { body: T.Object3D; offset: T.Quaternion }> }).driven;
      for (const [bone, d] of driven) { const j = names.findIndex((n) => this.groups.get(n) === d.body); if (j < 0) continue; this.owner.set(bone.name, j); const r = this.rest.get(names[j])!, at = bone.getWorldPosition(new V()), a = new V(at.x, -at.z, at.y), q = d.offset.clone().multiply(bone.getWorldQuaternion(new Q()).invert()).multiply(G).invert(), local = limb.test(names[j]) ? new V() : a.clone().sub(r.p).applyQuaternion(r.q.clone().invert()), p = a.sub(local.applyQuaternion(q)); this.stance.set([p.x, p.y, p.z, q.w, q.x, q.y, q.z], 7 * j); }
    }
    const v = new V(), uniforms = { wounds: { value: this.wounds }, gone: this.gone };
    this.skin.root.updateMatrixWorld(true);
    this.skin.root.traverse((o) => {
      const m = o as T.SkinnedMesh; if (!m.isMesh) return; if (!m.isSkinnedMesh) { m.castShadow = false; return; }
      const at = this.meshes.length, shared = this.mould; this.meshes.push(m); const g = m.geometry, n = g.attributes.position.count;
      if (!shared.bind[at]) { const bind = (shared.bind[at] = new Float32Array(3 * n)); for (let i = 0; i < n; i++) m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).toArray(bind, 3 * i); } // where each point of the skin stands in the bind pose: wounds stay on it
      if (!shared.skinned[at]) shared.skinned[at] = [g.attributes.skinIndex as T.BufferAttribute, g.attributes.skinWeight as T.BufferAttribute]; else { g.setAttribute('skinIndex', shared.skinned[at][0]); g.setAttribute('skinWeight', shared.skinned[at][1]); } // the same for every copy: keep one
      g.setAttribute('aBind', this.binds(at)); this.full.push(g.index);
      const mat = m.material as T.MeshStandardMaterial; mat.side = T.FrontSide; if (copy) mat.color.setHSL((copy * 0.37) % 1, 0.2, 0.5 + 0.16 * Math.sin(copy * 2.3)).multiplyScalar(1.55); mat.envMapIntensity = 1.3;
      mat.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aBind;varying vec3 vBind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind=aBind;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBind;uniform vec4 wounds[${MAX}];uniform float gone;${WOUND}`)
          .replace('#include <map_fragment>', `#include <map_fragment>\nfloat gn=wn(vBind*26.)*.65+wn(vBind*71.)*.35;if(gone>0.&&gn<gone)discard;
            float soak=0.,hole=0.;for(int i=0;i<${MAX};i++){vec3 d=vBind-wounds[i].xyz;if(d.y<0.)d.y*=.42;float l=length(d),r=wounds[i].w;if(r>0.){soak=max(soak,1.-smoothstep(r*.55,r*2.1,l+gn*.05));hole=max(hole,1.-smoothstep(r*.2,r*.42,length(vBind-wounds[i].xyz)+gn*.012));}}
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.008,.006),soak*.88);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.002,.002),hole);`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.24,soak);')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(gone>0.)totalEmissiveRadiance+=vec3(1.,.28,.05)*smoothstep(gone+.07,gone,gn)*1.6;');
      };
      mat.customProgramCacheKey = () => 'deadweight-skin'; mat.needsUpdate = true;
    });
    this.show(false);
  }
  private binds(at: number) { const m = this.mould as Mould & { attrs?: T.BufferAttribute[] }; m.attrs ??= []; return (m.attrs[at] ??= new T.BufferAttribute(m.bind[at], 3)); }
  /** The skin as it stands in the bind pose, for the crowd to wear (crowd.ts). Ask before the first pose(). */
  private worn: Cloth[] | null = null;
  cloth(): Cloth[] {
    return (this.worn ??= this.meshes.map((m, i) => {
      const g = m.geometry, n = g.attributes.normal, c = n.count, out = new Float32Array(3 * c), v = new V(), turns = m.skeleton.bones.map((b, j) => new T.Matrix3().setFromMatrix4(new T.Matrix4().multiplyMatrices(b.matrixWorld, m.skeleton.boneInverses[j]).multiply(m.bindMatrix))), si = g.attributes.skinIndex; // matrixWorld cancels: the mesh is bound where it stands
      for (let k = 0; k < c; k++) { v.fromBufferAttribute(n, k).applyMatrix3(turns[si.getComponent(k, 0)]).normalize(); out[3 * k] = v.x; out[3 * k + 1] = -v.z; out[3 * k + 2] = v.y; }
      return { bind: this.mould.bind[i], normals: new T.BufferAttribute(out, 3), index: si as T.BufferAttribute, weight: g.attributes.skinWeight as T.BufferAttribute, uv: g.attributes.uv, bones: m.skeleton.bones, lods: [this.full[i]!, ...(this.mould.lods[i] ?? [])], material: m.material as T.MeshStandardMaterial };
    }));
  }
  /** 0 near, 1 and 2 further off: fewer triangles over the same skin. */
  lod(k: number) { if (k === this.detail) return; this.detail = k; this.meshes.forEach((m, i) => { m.geometry.index = k && this.mould.lods[i] ? this.mould.lods[i][k - 1] : this.full[i]; }); }
  static async load(info: SlotInfo, world: T.Group, copy = 0) { return new Rig(info, await mould(info.id), world, copy); }

  /** The solver's own shapes, for the X-ray: they are all there is to shoot at. */
  shapes(geoms: Geom[], name: (body: number) => string) {
    for (const b of this.bones) { b.removeFromParent(); b.geometry.dispose(); (b.material as T.Material).dispose(); } this.bones = [];
    for (const g of geoms) {
      const [a, b, c] = g.size, geo = g.type === 2 ? new T.SphereGeometry(a, 14, 10) : g.type === 3 ? new T.CapsuleGeometry(a, 2 * b, 5, 12).rotateX(Math.PI / 2) : g.type === 5 ? new T.CylinderGeometry(a, a, 2 * b, 14).rotateX(Math.PI / 2) : new T.BoxGeometry(2 * a, 2 * b, 2 * c);
      const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: 0x101816, emissive: 0x3fd0a0, emissiveIntensity: 0.42, roughness: 0.6 })); m.position.fromArray(g.pos); m.quaternion.set(g.quat[1], g.quat[2], g.quat[3], g.quat[0]); m.visible = this.xray; m.userData.part = name(g.body); this.groups.get(m.userData.part)?.add(m); this.bones.push(m);
    }
  }
  setXray(on: boolean) { this.xray = on; for (const b of this.bones) b.visible = on; this.show(this.shown); }
  /** Colour each limb by the strength it has left. */
  tint(limbs: ArrayLike<number>, o: number, dead: boolean, hp: number) {
    if (!this.xray) return; for (const b of this.bones) { const n = b.userData.part as string, side = n[0] === 'r' ? 1 : 0, k = dead ? 0 : /^[lr]_(upper|fore|hand)/.test(n) ? limbs[o + side] : /^[lr]_/.test(n) ? limbs[o + 2 + side] : hp; (b.material as T.MeshStandardMaterial).emissive.setHSL(0.44 * k, 0.75, dead ? 0.08 : 0.42); }
  }
  shown = false;
  show(on: boolean) { this.shown = on; this.skin.root.visible = on && !this.xray; for (const g of this.groups.values()) g.visible = on; }
  clean() { for (const w of this.wounds) w.set(0, -99, 0, 0); this.next = 0; this.gone.value = 0; for (const m of this.meshes) m.castShadow = true; }
  /** 0 whole, 1 gone to ash. */
  fade(k: number) { this.gone.value = k; if (k > 0.3) for (const m of this.meshes) m.castShadow = false; }
  /** p: on the body, in that body's own frame. */
  wound(body: string, p: T.Vector3, size: number) { const r = this.rest.get(body); if (!r) return; const w = p.clone().applyQuaternion(r.q).add(r.p); this.wounds[this.next++ % MAX].set(w.x, w.z, -w.y, size); }
  pose() { this.skin.update(); }
  free() {
    for (const g of this.groups.values()) g.removeFromParent(); for (const b of this.bones) { b.geometry.dispose(); (b.material as T.Material).dispose(); } this.skin.root.removeFromParent();
    if (--this.mould.users <= 0) { this.skin.dispose(); moulds.delete(this.id); files.delete(this.id); } else this.skin.root.traverse((o) => { const m = o as T.SkinnedMesh; if (m.isMesh) { (m.material as T.Material).dispose(); m.skeleton?.dispose(); } });
  }
}
