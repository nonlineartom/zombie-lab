// Blood, dust, sparks, smoke, stains and tracers. Pools of fixed size; nothing is allocated while playing.
import * as T from 'three';
import { blot } from './tex.ts';
import { hill } from './level.ts';
import { halo } from './yard.ts';

const V = T.Vector3, rnd = (a = 1, b = 0) => b + (a - b) * Math.random();
interface Bit { p: T.Vector3; v: T.Vector3; age: number; life: number; size: number; grow: number; drag: number; fall: number; c: T.Color; a: number; stain: number }
class Puffs {
  bits: Bit[] = []; mesh: T.Points; private n: number; private pos: Float32Array; private col: Float32Array; private siz: Float32Array;
  constructor(scene: T.Scene, n: number, map: T.Texture, blending: T.Blending) {
    this.n = n; this.pos = new Float32Array(3 * n); this.col = new Float32Array(4 * n); this.siz = new Float32Array(n);
    const g = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(this.pos, 3)).setAttribute('tint', new T.BufferAttribute(this.col, 4)).setAttribute('size', new T.BufferAttribute(this.siz, 1));
    this.mesh = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending, uniforms: { map: { value: map }, h: { value: 800 } }, vertexShader: 'attribute vec4 tint;attribute float size;uniform float h;varying vec4 c;void main(){c=tint;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(size*h/-m.z,600.);}', fragmentShader: 'uniform sampler2D map;varying vec4 c;void main(){gl_FragColor=vec4(c.rgb,c.a*texture2D(map,gl_PointCoord).a);if(gl_FragColor.a<.004)discard;\n#include <colorspace_fragment>\n}' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  add(p: T.Vector3, v: T.Vector3, o: Partial<Bit>) { if (this.bits.length >= this.n) this.bits.shift(); this.bits.push({ p: p.clone(), v: v.clone(), age: 0, life: 0.6, size: 0.05, grow: 0, drag: 1, fall: 9.8, c: new T.Color(1, 1, 1), a: 1, stain: 0, ...o }); }
  frame(dt: number, height: number, land?: (b: Bit) => void) {
    (this.mesh.material as T.ShaderMaterial).uniforms.h.value = height; let k = 0;
    this.bits = this.bits.filter((b) => { b.age += dt; b.v.multiplyScalar(Math.exp(-b.drag * dt)); b.v.y -= b.fall * dt; b.p.addScaledVector(b.v, dt); const g = hill(b.p.x); if (b.p.y < g + 0.01 && b.fall > 0) { if (b.stain && land) land(b); return false; } return b.age < b.life; });
    for (const b of this.bits) { const f = 1 - b.age / b.life; b.p.toArray(this.pos, 3 * k); this.col.set([b.c.r, b.c.g, b.c.b, b.a * Math.min(1, f * 2)], 4 * k); this.siz[k++] = b.size + b.grow * b.age; }
    const g = this.mesh.geometry; g.setDrawRange(0, k); for (const n of ['position', 'tint', 'size']) g.attributes[n].needsUpdate = true;
  }
}
export class Fx {
  private soft: Puffs; private bright: Puffs; private stains: T.InstancedMesh; private at = 0; private pools: { i: number; p: T.Vector3; r: number; to: number; turn: number; c: T.Color }[] = []; private m = new T.Matrix4(); private q = new T.Quaternion(); private lines: { o: T.Mesh; t: number }[] = []; private flash: T.PointLight; private MAX: number;
  constructor(scene: T.Scene, low: boolean) {
    this.soft = new Puffs(scene, low ? 220 : 520, blot(3, 0.25), T.NormalBlending); this.bright = new Puffs(scene, low ? 120 : 260, halo(), T.AdditiveBlending); this.MAX = low ? 90 : 220;
    this.stains = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: blot(12, 0.8), transparent: true, depthWrite: false, roughness: 0.22, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), this.MAX); this.stains.frustumCulled = false; this.stains.receiveShadow = true; this.stains.count = 0; this.stains.renderOrder = 1; scene.add(this.stains);
    for (let i = 0; i < 8; i++) { const o = new T.Mesh(new T.CylinderGeometry(0.006, 0.012, 1, 4, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); o.visible = false; scene.add(o); this.lines.push({ o, t: 9 }); }
    this.flash = new T.PointLight(0xffa860, 0, 18, 1.5); scene.add(this.flash);
  }
  private put(i: number, p: T.Vector3, r: number, turn: number, c: T.Color) { const slope = p.x > -11 && p.x < 13 ? -0.0914 : 0; this.q.setFromEuler(new T.Euler(0, turn, slope, 'ZYX')); this.stains.setMatrixAt(i, this.m.compose(new V(p.x, hill(p.x) + 0.012 + i * 0.00002, p.z), this.q, new V(r, 1, r))); this.stains.setColorAt(i, c); this.stains.instanceMatrix.needsUpdate = true; if (this.stains.instanceColor) this.stains.instanceColor.needsUpdate = true; }
  stain(p: T.Vector3, r: number, grow = 0, c = new T.Color(0.13, 0.008, 0.006)) { const i = this.at++ % this.MAX; this.stains.count = Math.min(this.at, this.MAX); const turn = rnd(6.28); this.pools = this.pools.filter((k) => k.i !== i); this.put(i, p, r, turn, c); if (grow) this.pools.push({ i, p: p.clone(), r, to: grow, turn, c }); }
  blood(p: T.Vector3, d: T.Vector3, n: number) {
    for (let i = 0; i < n; i++) this.soft.add(p, d.clone().multiplyScalar(rnd(3.5, 0.3)).add(new V(rnd(1.3, -1.3), rnd(2.2, -0.2), rnd(1.3, -1.3))), { life: rnd(1.1, 0.5), size: rnd(0.07, 0.015), grow: 0.02, drag: 0.8, c: new T.Color(0.11, 0.004, 0.004), stain: Math.random() < 0.3 ? rnd(0.3, 0.07) : 0 });
    this.soft.add(p, d.clone().multiplyScalar(0.7), { life: 0.35, size: 0.12, grow: 1.1, fall: 0.5, drag: 3, c: new T.Color(0.16, 0.012, 0.01), a: 0.55 });
  }
  grit(p: T.Vector3, n: T.Vector3, metal: boolean) {
    for (let i = 0; i < 7; i++) this.soft.add(p, n.clone().multiplyScalar(rnd(2.4, 0.4)).add(new V(rnd(1, -1), rnd(1.6), rnd(1, -1))), { life: rnd(0.7, 0.3), size: rnd(0.04, 0.012), c: new T.Color(0.2, 0.18, 0.15) });
    this.soft.add(p, n.clone().multiplyScalar(0.6), { life: 0.7, size: 0.1, grow: 0.9, fall: -0.2, drag: 2, c: new T.Color(0.24, 0.22, 0.19), a: 0.4 });
    if (metal) for (let i = 0; i < 9; i++) this.bright.add(p, n.clone().multiplyScalar(rnd(4, 1)).add(new V(rnd(2.5, -2.5), rnd(3, -1), rnd(2.5, -2.5))), { life: rnd(0.35, 0.1), size: 0.035, c: new T.Color(1, 0.62, 0.25) });
  }
  tracer(a: T.Vector3, b: T.Vector3) { const l = this.lines.find((k) => k.t > 0.05) ?? this.lines[0], far = a.distanceTo(b); if (far < 2) return; l.t = 0; l.o.visible = true; l.o.position.copy(a); l.o.lookAt(b); l.o.scale.set(1, 1, far); }
  thud(p: T.Vector3, k: number) { for (let i = 0; i < 5; i++) this.soft.add(p.clone().add(new V(rnd(0.3, -0.3), 0.05, rnd(0.3, -0.3))), new V(rnd(0.8, -0.8), rnd(0.5), rnd(0.8, -0.8)), { life: rnd(0.9, 0.4), size: 0.12, grow: 0.7, fall: -0.05, drag: 2.2, c: new T.Color(0.13, 0.115, 0.095), a: 0.28 * k }); }
  ash(p: T.Vector3) { for (let i = 0; i < 3; i++) this.bright.add(p.clone().add(new V(rnd(0.5, -0.5), rnd(0.3), rnd(0.5, -0.5))), new V(rnd(0.2, -0.2), rnd(1, 0.3), rnd(0.2, -0.2)), { life: rnd(1.4, 0.5), size: 0.035, fall: -0.4, c: new T.Color(1, 0.35, 0.08) }); }
  blast(p: T.Vector3) {
    this.flash.position.copy(p).add(new V(0, 0.8, 0)); this.flash.intensity = 900;
    for (let i = 0; i < 26; i++) { const d = new V(rnd(1, -1), rnd(1, -0.1), rnd(1, -1)).normalize(); this.bright.add(p, d.clone().multiplyScalar(rnd(7, 1)), { life: rnd(0.42, 0.15), size: rnd(1.5, 0.5), grow: 2, fall: -1, drag: 5, c: new T.Color(1, 0.42, 0.1), a: 0.9 }); this.soft.add(p, d.clone().multiplyScalar(rnd(4, 0.8)), { life: rnd(3, 1.2), size: rnd(0.9, 0.3), grow: 1.1, fall: -0.7, drag: 2.4, c: new T.Color().setScalar(rnd(0.055, 0.015)), a: 0.75 }); }
    for (let i = 0; i < 40; i++) this.bright.add(p, new V(rnd(9, -9), rnd(9, 1), rnd(9, -9)), { life: rnd(1.3, 0.4), size: 0.05, drag: 0.6, c: new T.Color(1, 0.55, 0.2) });
    for (let i = 0; i < 24; i++) this.soft.add(p, new V(rnd(7, -7), rnd(7, 1), rnd(7, -7)), { life: 2, size: rnd(0.11, 0.03), drag: 0.3, c: new T.Color(0.07, 0.06, 0.05) });
    this.stain(p, 3.6, 0, new T.Color(0.012, 0.011, 0.01));
  }
  muzzle(p: T.Vector3, d: T.Vector3) { this.flash.position.copy(p); this.flash.intensity = Math.max(this.flash.intensity, 60); this.soft.add(p, d.clone().multiplyScalar(1.4), { life: 0.5, size: 0.07, grow: 0.7, fall: -0.5, drag: 3, c: new T.Color(0.3, 0.29, 0.27), a: 0.2 }); }
  frame(dt: number, height: number) {
    this.soft.frame(dt, height, (b) => this.stain(b.p, b.stain)); this.bright.frame(dt, height); this.flash.intensity *= Math.exp(-dt * 16); if (this.flash.intensity < 0.05) this.flash.intensity = 0;
    for (const l of this.lines) { l.t += dt; if (l.t > 0.06) l.o.visible = false; else (l.o.material as T.MeshBasicMaterial).opacity = 0.5 * (1 - l.t / 0.06); }
    this.pools = this.pools.filter((k) => { k.r += (k.to - k.r) * (1 - Math.exp(-dt * 0.5)); this.put(k.i, k.p, k.r, k.turn, k.c); return k.to - k.r > 0.03; });
  }
  clear() { this.at = 0; this.stains.count = 0; this.pools = []; }
}
