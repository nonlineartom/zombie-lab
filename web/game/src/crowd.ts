// The companies on the plain, drawn by the graphics card: one draw call for each kind and distance. Every body's pose is the solver's own,
// moved here as a turn and a shift from where that body stands in the bind pose; the skin follows by the rig's own weights.
import * as T from 'three';
import type { Binding } from './world.ts';
import type { Rig } from './rig.ts';

const BODIES = 20, W = 2 * BODIES, LEVELS = 4;
interface Kind { meshes: { lod: number; mesh: T.Mesh; row: T.InstancedBufferAttribute; look: T.InstancedBufferAttribute; n: number }[]; slots: { slot: number; row: number; tone: number }[] }
const HEAD = `attribute vec4 aBody,aWeight;attribute float iRow;attribute vec4 iLook;uniform highp sampler2D poses;varying vec4 vLook;varying vec3 vAt;
vec3 turn(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec3 swap(vec3 v){return vec3(v.x,v.z,-v.y);}
vec3 carry(vec3 v,float move){vec3 o=vec3(0.);for(int i=0;i<4;i++){float w=aWeight[i];if(w>0.){int c=int(aBody[i]+.5)*2;vec4 q=texelFetch(poses,ivec2(c,int(iRow+.5)),0);o+=w*(turn(q,v)+move*texelFetch(poses,ivec2(c+1,int(iRow+.5)),0).xyz);}}return swap(o);}
`;
export class Crowd {
  private group = new T.Group(); private kinds: Kind[] = []; private data = new Float32Array(0); private tex: T.DataTexture | null = null; private plan: { row: number; slot: number; root: number; bodies: Int32Array; rest: Float32Array }[] = []; private poses = { value: null as T.Texture | null }; private xray = { value: 0 }; private low = new T.Vector3(); /** Each one's own colours. */ tone = new Float32Array(0);
  constructor(scene: T.Scene) { scene.add(this.group); }
  setXray(on: boolean) { this.xray.value = on ? 1 : 0; }
  clear() { for (const k of this.kinds) for (const m of k.meshes) { m.mesh.removeFromParent(); m.mesh.geometry.dispose(); (m.mesh.material as T.Material).dispose(); (m.mesh.customDepthMaterial as T.Material | undefined)?.dispose(); } this.kinds = []; this.plan = []; this.tex?.dispose(); this.tex = null; }
  /** `from`: the first slot that is ours. `rig`: one dressed copy of each kind, never posed, to take the skin from. */
  bind(b: Binding, from: number, rig: (id: string) => Rig) {
    this.clear(); this.tone = new Float32Array(b.slots.length); const n = b.slots.length - from; if (n <= 0) return;
    this.data = new Float32Array(4 * W * n); this.tex = new T.DataTexture(this.data, W, n, T.RGBAFormat, T.FloatType); this.tex.needsUpdate = true; this.poses.value = this.tex;
    const by = new Map<string, Kind>();
    for (let i = from; i < b.slots.length; i++) {
      const s = b.slots[i], row = i - from; let k = by.get(s.id); if (!k) { k = { meshes: [], slots: [] }; by.set(s.id, k); } k.slots.push({ slot: i, row, tone: 0 }); this.tone[i] = (i * 0.618) % 1;
      this.plan.push({ row, slot: i, root: s.bodies[0][1], bodies: Int32Array.from(s.bodies, ([, j]) => j), rest: rig(s.id).stance });
    }
    for (const [id, k] of by) { const r = rig(id); for (const part of r.cloth()) for (let lod = 0; lod < LEVELS; lod++) k.meshes.push(this.mesh(part, r, lod, k.slots.length)); this.kinds.push(k); }
  }
  private mesh(part: ReturnType<Rig['cloth']>[number], r: Rig, lod: number, count: number) {
    const names = r.info.bodies.map(([n]) => n), of = part.bones.map((bone) => { for (let o: T.Object3D | null = bone; o; o = o.parent) { const i = r.owner.get(o.name); if (i !== undefined) return i; } return 0; });
    if (!part.ready) { // positions and normals as they stand in the bind pose, in the solver's axes; weights by body
      const c = part.bind.length / 3, p = new Float32Array(3 * c), bodies = new Uint8Array(4 * c), w = new Float32Array(4 * c), sum = new Float32Array(names.length);
      for (let i = 0; i < c; i++) { p[3 * i] = part.bind[3 * i]; p[3 * i + 1] = -part.bind[3 * i + 2]; p[3 * i + 2] = part.bind[3 * i + 1]; sum.fill(0); for (let k = 0; k < 4; k++) sum[of[part.index.getComponent(i, k)] ?? 0] += part.weight.getComponent(i, k); let total = 0; for (let k = 0; k < 4; k++) { let m = 0; for (let j = 1; j < sum.length; j++) if (sum[j] > sum[m]) m = j; bodies[4 * i + k] = m; w[4 * i + k] = sum[m]; total += sum[m]; sum[m] = 0; } for (let k = 0; k < 4; k++) w[4 * i + k] /= total || 1; }
      const g = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(p, 3)); g.setIndex(part.lods[0]); g.computeVertexNormals(); part.ready = { p: g.attributes.position as T.BufferAttribute, n: part.normals ?? (g.attributes.normal as T.BufferAttribute), b: new T.BufferAttribute(bodies, 4), w: new T.BufferAttribute(w, 4) };
    }
    const g = new T.InstancedBufferGeometry(), a = part.ready, row = new T.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(T.DynamicDrawUsage), look = new T.InstancedBufferAttribute(new Float32Array(4 * count), 4).setUsage(T.DynamicDrawUsage);
    g.setIndex(part.lods[Math.min(lod, part.lods.length - 1)]); g.setAttribute('position', a.p); g.setAttribute('normal', a.n); g.setAttribute('uv', part.uv); g.setAttribute('aBody', a.b); g.setAttribute('aWeight', a.w); g.setAttribute('iRow', row); g.setAttribute('iLook', look); g.instanceCount = 0;
    const src = part.material, mat = new T.MeshStandardMaterial({ map: src.map, normalMap: lod < 2 ? src.normalMap : null, roughness: lod < 2 ? 0.82 : 1, metalness: 0, envMapIntensity: lod < 2 ? 1.3 : 0.5, color: lod < 2 ? 0xffffff : 0xc4c4c4 });
    const patch = (m: T.Material, lit: boolean) => {
      m.onBeforeCompile = (s) => {
        s.uniforms.poses = this.poses; s.uniforms.xray = this.xray; s.vertexShader = HEAD + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(carry(normal,0.));').replace('#include <begin_vertex>', 'vec3 transformed=carry(position,1.);vLook=iLook;vAt=position;');
        s.fragmentShader = `varying vec4 vLook;varying vec3 vAt;uniform float xray;float cn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 k=vec4(0.,1.,113.,114.)+dot(i,vec3(1.,113.,57.));vec4 a=fract(sin(k)*43758.5453),b=fract(sin(k+57.)*43758.5453);vec4 z=mix(a,b,f.z);vec2 y=mix(z.xz,z.yw,f.x);return mix(y.x,y.y,f.y);}\n` + (lit
          ? s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nfloat gn=cn(vAt*26.)*.65+cn(vAt*71.)*.35;if(vLook.x>0.&&gn<vLook.x)discard;diffuseColor.rgb*=mix(vec3(1.),vec3(.72+.5*vLook.z,.78+.4*fract(vLook.z*7.),.72+.5*fract(vLook.z*3.)),.75);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.008,.006),smoothstep(.62,.5,gn+.35*(1.-vLook.y))*step(vLook.y,.995)*.85);')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(vLook.x>0.)totalEmissiveRadiance+=vec3(1.,.28,.05)*smoothstep(vLook.x+.07,vLook.x,gn)*1.6;if(xray>.5){diffuseColor.rgb=vec3(.02);totalEmissiveRadiance+=mix(vec3(.4,.05,.03),vec3(.06,.3,.2),vLook.y);}')
          : s.fragmentShader.replace('void main() {', 'void main() {if(vLook.x>.3)discard;'));
      }; m.customProgramCacheKey = () => `deadweight-crowd-${lit}`;
    };
    patch(mat, true); const mesh = new T.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = lod < 3; if (lod < 2) { const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); patch(depth, false); mesh.customDepthMaterial = depth; mesh.castShadow = true; } this.group.add(mesh);
    return { lod, mesh, row, look, n: 0 };
  }
  /** P, R: every body's place and turn (w first) for this picture, in the solver's axes. */
  update(P: Float32Array, R: Float32Array, state: Uint8Array, health: Float32Array, faded: Float32Array, camera: T.PerspectiveCamera) {
    if (!this.tex) return; const d = this.data, ex = camera.position.x, ey = -camera.position.z, f = camera.getWorldDirection(this.low), fx = f.x, fy = -f.z, zoom = camera.fov / 68, near = new Uint8Array(this.plan.length); // 255: not drawn
    for (const p of this.plan) {
      const j = 3 * p.root, dx = P[j] - ex, dy = P[j + 1] - ey, far = Math.hypot(dx, dy), ahead = dx * fx + dy * fy; if (!state[p.slot] || faded[p.slot] >= 1 || (ahead < -2.5 && far > 5)) { near[p.row] = 255; continue; }
      const k = far * zoom; near[p.row] = k < 6 ? 0 : k < 16 ? 1 : k < 36 ? 2 : 3; let o = 4 * W * p.row;
      for (let b = 0; b < p.bodies.length; b++, o += 8) {
        const q = 4 * p.bodies[b], r = 7 * b, e = p.rest, w = R[q], x = R[q + 1], y = R[q + 2], z = R[q + 3], a = e[r + 3], bx = -e[r + 4], by = -e[r + 5], bz = -e[r + 6];
        const qw = w * a - x * bx - y * by - z * bz, qx = w * bx + x * a + y * bz - z * by, qy = w * by - x * bz + y * a + z * bx, qz = w * bz + x * by - y * bx + z * a; d[o] = qx; d[o + 1] = qy; d[o + 2] = qz; d[o + 3] = qw;
        const px = e[r], py = e[r + 1], pz = e[r + 2], tx = 2 * (qy * pz - qz * py), ty = 2 * (qz * px - qx * pz), tz = 2 * (qx * py - qy * px), i = 3 * p.bodies[b];
        d[o + 4] = P[i] - (px + qw * tx + qy * tz - qz * ty); d[o + 5] = P[i + 1] - (py + qw * ty + qz * tx - qx * tz); d[o + 6] = P[i + 2] - (pz + qw * tz + qx * ty - qy * tx);
      }
    }
    this.tex.needsUpdate = true;
    for (const k of this.kinds) { for (const m of k.meshes) m.n = 0; for (const s of k.slots) { const l = near[s.row]; if (l === 255) continue; for (const m of k.meshes) if (m.lod === l) { m.row.array[m.n] = s.row; (m.look.array as Float32Array).set([faded[s.slot], health[s.slot], this.tone[s.slot], 0], 4 * m.n); m.n++; } } for (const m of k.meshes) { (m.mesh.geometry as T.InstancedBufferGeometry).instanceCount = m.n; m.mesh.visible = m.n > 0; if (m.n) m.row.needsUpdate = m.look.needsUpdate = true; } }
  }
}
