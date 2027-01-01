// The place: a field of broken ground under floodlights, seen from a rise. Drawn from the same numbers the solver uses (level.ts).
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BARREL, barrels, baseOf, boxes, DECK, hill, lookout, DEEP, GATE, gates, HX, HY, random, WALL, type Box, type Slab } from './level.ts';
import { concrete, mud, planks, sign, steel } from './tex.ts';

const V = T.Vector3; export const at = (x: number, y: number, z = 0) => new V(x, z, -y); // physics to picture
export interface Yard { group: T.Group; barrels: T.Object3D[]; rubble: (s: Slab[]) => void; mains: (k: number) => void; plain: (on: boolean) => void; frame: (t: number, eye: T.Vector3, dt: number) => void; moon: T.DirectionalLight }

export function buildYard(scene: T.Scene, renderer: T.WebGLRenderer, low: boolean): Yard {
  const group = new T.Group(); scene.add(group);
  const FOG = 0x25343a; scene.fog = new T.FogExp2(FOG, 0.021); scene.background = new T.Color(FOG);
  const pm = new T.PMREMGenerator(renderer), env = pm.fromScene(new RoomEnvironment(), 0.06).texture; scene.environment = env; scene.environmentIntensity = 0.16; pm.dispose();
  let home: T.Object3D = group; const std = (o: T.MeshStandardMaterialParameters) => new T.MeshStandardMaterial(o), add = (g: T.BufferGeometry, m: T.Material, p: T.Vector3, cast = true, parent: T.Object3D = home) => { const o = new T.Mesh(g, m); o.position.copy(p); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o; };

  // sky: a low lid of cloud, lit orange where the town is burning
  const sky = new T.Mesh(new T.SphereGeometry(230, 32, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 p;float h(vec2 v){return fract(sin(dot(v,vec2(12.9,78.2)))*43758.5);}float n(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}void main(){vec3 d=normalize(p);float e=max(d.y,0.);vec2 q=d.xz/(e+.22)*1.6;float c=n(q)*.55+n(q*2.3)*.3+n(q*5.1)*.15;vec3 lo=vec3(.145,.204,.227),hi=vec3(.05,.078,.1);float fire=pow(max(dot(normalize(d.xz+1e-4),normalize(vec2(1.,-.25))),0.),3.)*exp(-e*5.);vec3 col=mix(lo,hi,smoothstep(0.,.45,e))+(c-.4)*.11*smoothstep(0.02,.3,e)+vec3(.55,.2,.05)*fire*(.35+.5*c);gl_FragColor=vec4(pow(col,vec3(.9)),1.);}' }));
  sky.renderOrder = -1; group.add(sky);

  // ground
  const gm = std({ ...mud([13, 9]), normalScale: new T.Vector2(1.1, 1.1), envMapIntensity: 2.4 }), W = 2 * HX + 24, D = 2 * HY + 20, geo = new T.PlaneGeometry(W, D, 220, 120).rotateX(-Math.PI / 2), pos = geo.attributes.position, r = random(4);
  for (let i = 0; i < pos.count; i++) pos.setY(i, hill(pos.getX(i)) - 0.004 - 0.012 * r()); geo.computeVertexNormals(); add(geo, gm, new V(), false);

  // walls: concrete panels with a coping and wire
  const wm = std(concrete([1, 1])), cope = std({ color: 0x3a3b38, roughness: 0.9 }), uv = (g: T.BufferGeometry, sx: number, sy: number) => { const a = g.attributes.uv, n = g.attributes.normal, p = g.attributes.position; for (let i = 0; i < a.count; i++) { const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)); a.setXY(i, (nx > 0.5 ? p.getZ(i) : p.getX(i)) * sx, (ny > 0.5 ? p.getZ(i) : p.getY(i)) * sy); } return g; };
  const east = new T.Group(), wire: number[] = [], wireEast: number[] = []; group.add(east); // the east wall: down when the plain is open
  for (const b of boxes.filter((b) => b.kind === 'wall')) {
    const far = b.x > HX, home = far ? east : group;
    add(uv(new T.BoxGeometry(b.w, b.h, b.d), 0.19, 0.2), wm, at(b.x, b.y, b.h / 2), true, home); add(new T.BoxGeometry(b.w + 0.12, 0.14, b.d + 0.12), cope, at(b.x, b.y, b.h + 0.05), false, home);
    if (Math.abs(b.x) > HX + 1 || Math.abs(b.y) > HY + 1) continue;
    const long = Math.max(b.w, b.d), n = Math.floor(long * 22); let last: number[] | null = null;
    for (let i = 0; i <= n; i++) { const u = (i / n - 0.5) * long, q = (i / 22) * Math.PI * 5, a = 0.19 * Math.cos(q), c = b.h + 0.32 + 0.19 * Math.sin(q), p = b.w > b.d ? [b.x + u, c, -(b.y + a)] : [b.x + a, c, -(b.y + u)]; if (last) (far ? wireEast : wire).push(...last, ...p); last = p; }
  }
  for (const [w, home] of [[wire, group], [wireEast, east]] as const) home.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(w, 3)), new T.LineBasicMaterial({ color: 0x5b6567 })));
  // the breaches: light behind them, so whoever comes through is a shape first
  const glow = (size: number, colour: number, o: number) => { const s = new T.Sprite(new T.SpriteMaterial({ map: halo(), color: colour, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: o, fog: false })); s.scale.setScalar(size); return s; };
  const hot = std({ color: 0, emissive: 0xffb070, emissiveIntensity: 5 }), red = std({ color: 0, emissive: 0xff2a12, emissiveIntensity: 4 }), fires: { l: T.PointLight; s: T.Sprite; base: number; seed: number }[] = [];
  gates.forEach((g, i) => { const home = i < 3 ? east : group;
    const out = new V(-Math.cos(g.yaw), 0, Math.sin(g.yaw)), back = at(g.x, g.y).addScaledVector(out, DEEP * 0.34), lintel = at(g.x, g.y).addScaledVector(out, -DEEP * 0.6 - 0.25), side = Math.abs(out.x) > 0.5;
    add(new T.BoxGeometry(side ? 0.6 : GATE + 0.6, 0.5, side ? GATE + 0.6 : 0.6), cope, lintel.clone().setY(WALL - 0.05), true, home); const lamp = add(new T.BoxGeometry(0.3, 0.14, 0.3), red, lintel.clone().addScaledVector(out, -0.35).setY(WALL - 0.35), false, home); void lamp;
    const text = new T.Mesh(new T.PlaneGeometry(1.7, 0.5), new T.MeshStandardMaterial({ map: sign(['BAY 1', 'BAY 2', 'BAY 3', 'NORTH', 'SOUTH'][i], '#e9d8b0', 'rgba(0,0,0,0)'), transparent: true, roughness: 0.9 })); text.position.copy(lintel).addScaledVector(out, -0.32).setY(WALL + 0.55); text.lookAt(text.position.clone().sub(out)); home.add(text);
    if (i < 3) { const bar = add(new T.BoxGeometry(0.1, 0.22, 1.5), hot, back.clone().setY(2.5), false, east); void bar; const s = glow(7.5, 0xff9a4a, 0.5); s.position.copy(back).setY(2.4); east.add(s); }
  });
  const pool = (x: number, y: number, z: number, tx: number, ty: number, colour: number, power: number, angle: number, far: number) => { const l = new T.SpotLight(colour, power, far, angle, 0.7, 1.4); l.position.copy(at(x, y, z)); l.target.position.copy(at(tx, ty, 0)); group.add(l, l.target); lamps.push([l, power]); return l; }, lamps: [T.SpotLight, number][] = [];
  pool(HX + 3.4, 0, 3.6, 4, 0, 0xff9a52, 620, 1.05, 40); // through the breaches, towards the player

  // the plain beyond: mud to the horizon, four light towers, and the town burning behind
  const plain = new T.Group(); plain.visible = false; group.add(plain); { const g = new T.PlaneGeometry(190, 220).rotateX(-Math.PI / 2), m = gm.clone(); for (const k of ['map', 'normalMap', 'roughnessMap'] as const) { const x = gm[k]!.clone(); x.repeat.set(13, 15); x.rotation = 0.5; x.needsUpdate = true; m[k] = x; } add(g, m, at(HX + 95 + 11.5, 0, -0.03), false, plain); }
  const far: [T.SpotLight, number][] = []; for (const [x, y, tx, ty] of [[34, 27, 42, 2], [34, -27, 42, -2], [66, 40, 70, 4], [66, -40, 70, -4]]) { add(new T.CylinderGeometry(0.16, 0.3, 13, 8), std({ color: 0x2c3130, roughness: 0.7 }), at(x, y, 6.5), false, plain); const b = add(new T.BoxGeometry(1.6, 0.9, 0.3), hot, at(x, y, 13), false, plain); b.lookAt(at(tx, ty, 0)); const s = glow(9, 0xffc890, 0.8); s.position.copy(at(x, y, 13)); plain.add(s); const l = new T.SpotLight(0xffd2a4, 0, 85, 0.95, 0.8, 1.15); l.position.copy(at(x, y, 13)); l.target.position.copy(at(tx, ty, 0)); group.add(l, l.target); far.push([l, 900]); }
  let wide = false;

  // masts
  const pole = std({ color: 0x4a4f4e, roughness: 0.55, metalness: 0.7 });
  for (const b of boxes.filter((b) => b.kind === 'mast')) {
    const z = baseOf(b); add(new T.CylinderGeometry(0.1, 0.16, 7, 10), pole, at(b.x, b.y, z + 3.5)); add(new T.BoxGeometry(0.5, 0.5, 0.5), wm, at(b.x, b.y, z + 0.25)); const s = Math.sign(-b.y), head = at(b.x, b.y + 0.3 * s, z + 6.9);
    for (const k of [-0.42, 0, 0.42]) { const lamp = add(new T.BoxGeometry(0.34, 0.26, 0.14), hot, head.clone().add(new V(k, 0, 0)), false); lamp.rotation.x = 0.7 * s; }
    const g = glow(3.4, 0xffc48a, 0.75); g.position.copy(head); group.add(g); pool(b.x, b.y + 0.4 * s, z + 6.8, b.x + 1.5, b.y + 10.5 * s, 0xffd0a0, 260, 1.0, 30);
  }
  // containers, cars, barriers, crates
  const skins = [[128, 60, 34], [44, 78, 84], [116, 100, 60]].map((c, i) => std(steel(c, 60 + i, [2, 1]))), ends = [0x5a2f1d, 0x24434a, 0x5e5334], wood = std(planks()), bar = std({ ...concrete([1, 1], [150, 146, 136]) }); let ci = 0;
  for (const b of [...boxes, ...lookout]) {
    home = lookout.includes(b) ? plain : group; const z = baseOf(b), p = at(b.x, b.y, z + b.h / 2);
    if (b.kind === 'container') {
      const m = skins[ci % 3], e = std({ color: ends[ci % 3], roughness: 0.7, metalness: 0.2 }), c = add(new T.BoxGeometry(b.w, b.h, b.d), m, p); for (const [sx, sy] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) add(new T.BoxGeometry(0.16, b.h + 0.06, 0.16), e, new V(sx * (b.w / 2 - 0.05), 0, sy * (b.d / 2 - 0.05)), true, c);
      for (const s of [-1, 1]) for (const h of [-1, 1]) add(new T.BoxGeometry(b.w + 0.04, 0.16, 0.14), e, new V(0, h * (b.h / 2 - 0.04), s * (b.d / 2 - 0.04)), false, c);
      for (const d of [-0.6, -0.25, 0.25, 0.6]) add(new T.CylinderGeometry(0.03, 0.03, b.h - 0.2, 6), pole, new V(b.w / 2 + 0.05, 0, d * b.d * 0.6), false, c);
      const t = new T.Mesh(new T.PlaneGeometry(3, 0.95), new T.MeshStandardMaterial({ map: sign(['ZLAB 26', 'KEEP OUT', 'PEN 04'][ci % 3], '#d9d2be', 'rgba(0,0,0,0)'), transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 })); const s = Math.sign(-b.y); t.position.set(0, 0.25, -s * (b.d / 2 + 0.03)); t.rotation.y = s > 0 ? Math.PI : 0; c.add(t); ci++;
    } else if (b.kind === 'car') wreck(b, p.setY(z), group);
    else if (b.kind === 'barrier') {
      const len = Math.max(b.w, b.d), sh = new T.Shape([[-0.3, 0], [0.3, 0], [0.3, 0.12], [0.13, 0.36], [0.09, b.h], [-0.09, b.h], [-0.13, 0.36], [-0.3, 0.12]].map(([x, y]) => new T.Vector2(x, y)));
      const g = new T.ExtrudeGeometry(sh, { depth: len / 2 - 0.03, bevelEnabled: false }); for (const k of [-1, 0]) { const m = add(g, bar, at(b.x, b.y, z)); m.rotation.y = b.w > b.d ? Math.PI / 2 : 0; m.translateZ(k * (len / 2)); m.translateZ(0.015); }
    } else if (b.kind === 'crate') { const c = add(new T.BoxGeometry(b.w, b.h, b.d), wood, p); for (const s of [-1, 1]) add(new T.BoxGeometry(b.w + 0.05, 0.1, b.d + 0.05), std({ color: 0x4a3823, roughness: 0.95 }), new V(0, s * (b.h / 2 - 0.06), 0), false, c); }
  }
  home = group;
  // drums, and a brazier of burning rubbish on the rise
  const paint = std({ color: 0x8d1f14, roughness: 0.45, metalness: 0.35 }), band = std({ color: 0xd8a53a, roughness: 0.6 }), drums = barrels.map((b) => { const g = new T.Group(); g.position.copy(at(b.x, b.y, hill(b.x))); group.add(g); add(new T.CylinderGeometry(BARREL.r, BARREL.r, BARREL.h, 20), paint, new V(0, BARREL.h / 2, 0), true, g); for (const y of [0.02, 0.31, 0.61, 0.9]) add(new T.TorusGeometry(BARREL.r, 0.018, 6, 20).rotateX(Math.PI / 2), paint, new V(0, y, 0), false, g); add(new T.CylinderGeometry(BARREL.r + 0.004, BARREL.r + 0.004, 0.14, 20, 1, true), band, new V(0, 0.46, 0), false, g); return g; });
  const fire = (x: number, y: number, z: number, power: number, size: number) => { const l = new T.PointLight(0xff7a2a, power, 15, 1.6), s = glow(size, 0xff7a2a, 0.8); l.position.copy(at(x, y, z + 0.5)); s.position.copy(at(x, y, z + 0.15)); group.add(l, s); fires.push({ l, s, base: power, seed: x * 7.7 }); };
  add(new T.CylinderGeometry(0.34, 0.28, 0.8, 14, 1, true), std({ color: 0x2a211b, roughness: 0.9, side: T.DoubleSide }), at(-HX + 1.2, -4.4, DECK.h + 0.4)); fire(-HX + 1.2, -4.4, DECK.h + 0.85, 30, 1.7);
  const wreckFire = boxes.find((b) => b.kind === 'car' && b.x > 3)!; fire(wreckFire.x + 0.2, wreckFire.y + 0.8, 1.0, 44, 2.6);

  // moon and sky light
  const moon = new T.DirectionalLight(0xa9c9e6, 2.3); moon.position.copy(at(-10, 16, 22)); moon.target.position.copy(at(2, 0, 0)); moon.castShadow = true; const sc = moon.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 17; sc.bottom = -17; sc.near = 4; sc.far = 62; moon.shadow.mapSize.setScalar(low ? 1024 : 2560); moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.03; group.add(moon, moon.target);
  group.add(new T.HemisphereLight(0x7f9dab, 0x2a2622, 1.25));

  // drifting ash
  const N = low ? 160 : 420, ash = new Float32Array(N * 3), q = random(8); for (let i = 0; i < N; i++) ash.set([(q() - 0.5) * 26, q() * 7, (q() - 0.5) * 26], 3 * i);
  const ag = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(ash, 3)), flakes = new T.Points(ag, new T.PointsMaterial({ color: 0xa8b0ae, size: 0.022, transparent: true, opacity: 0.55, depthWrite: false })); flakes.frustumCulled = false; group.add(flakes);

  const heapGroup = new T.Group(); group.add(heapGroup); const slabM = std({ ...concrete([0.5, 0.5], [132, 130, 124]), normalScale: new T.Vector2(0.5, 0.5) }), rebar = std({ color: 0x4b2a1a, roughness: 0.9 }), chips = new T.InstancedMesh(new T.DodecahedronGeometry(0.09, 0), slabM, 700); chips.receiveShadow = true; chips.castShadow = !low; group.add(chips);
  return {
    group, barrels: drums, moon, mains(k) { for (const [l, p] of lamps) l.intensity = p * k; for (const [l, p] of far) l.intensity = wide ? p * k : 0; },
    plain(on) { wide = on; east.visible = !on; plain.visible = on; (scene.fog as T.FogExp2).density = on ? 0.0115 : 0.021; },
    rubble(slabs) {
      heapGroup.clear(); const k = random(17), m = new T.Matrix4(), e = new T.Quaternion(), s = new V(), p = new V(), c = new T.Color(); let n = 0;
      const batch = new T.InstancedMesh(new T.BoxGeometry(2, 2, 2), slabM, slabs.length); batch.castShadow = batch.receiveShadow = true; heapGroup.add(batch);
      slabs.forEach((b, i) => {
        const qz = new T.Quaternion(b.q[1], b.q[3], -b.q[2], b.q[0]); m.compose(at(b.x, b.y, b.z), qz, s.set(b.s[0], b.s[2], b.s[1])); batch.setMatrixAt(i, m); batch.setColorAt(i, c.setScalar(0.62 + 0.5 * k()).multiply(new T.Color(1, 0.97, 0.92)));
        if (k() < 0.35) for (let j = 0; j < 2; j++) { const bar = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.5, 5), rebar); bar.position.copy(at(b.x, b.y, b.z)).add(new V(b.s[0], b.s[2] - 0.05, (k() - 0.5) * b.s[1]).applyQuaternion(qz)); bar.quaternion.copy(qz).multiply(e.setFromEuler(new T.Euler(k() - 0.5, 0, Math.PI / 2 + k() * 0.8 - 0.4))); heapGroup.add(bar); }
        for (let j = 0; j < 7 && n < 700; j++) { const a = k() * 6.283, d = 0.3 + 0.9 * k(), x = b.x + d * Math.cos(a), y = b.y + d * Math.sin(a); m.compose(p.copy(at(x, y, hill(x) + 0.01)), e.setFromEuler(new T.Euler(k() * 6, k() * 6, 0)), s.setScalar(0.25 + 0.9 * k() * k())); chips.setMatrixAt(n, m); chips.setColorAt(n++, c.setScalar(0.5 + 0.5 * k())); }
      });
      chips.count = n; chips.instanceMatrix.needsUpdate = true; if (chips.instanceColor) chips.instanceColor.needsUpdate = true;
    },
    frame(t, eye, dt) {
      for (const f of fires) { const k = 0.78 + 0.13 * Math.sin(t * 11 + f.seed) + 0.09 * Math.sin(t * 23.7 + 2 * f.seed); f.l.intensity = f.base * k; (f.s.material as T.SpriteMaterial).opacity = 0.75 * k; }
      for (let i = 0; i < N; i++) { const o = 3 * i; ash[o] += dt * (0.35 + 0.2 * Math.sin(t + i)); ash[o + 1] -= dt * (0.12 + (i % 5) * 0.03); ash[o + 2] += dt * 0.25 * Math.cos(t * 0.7 + i); if (ash[o + 1] < 0) ash[o + 1] += 7; for (const a of [0, 2]) { const c = a ? eye.z : eye.x; if (ash[o + a] > c + 13) ash[o + a] -= 26; if (ash[o + a] < c - 13) ash[o + a] += 26; } }
      ag.attributes.position.needsUpdate = true; sky.position.set(eye.x, 0, eye.z);
    },
  };
}

let haloTexture: T.Texture | null = null;
export function halo() { if (haloTexture) return haloTexture; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(255,255,255,.55)'); g.addColorStop(0.4, 'rgba(255,255,255,.13)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return (haloTexture = new T.CanvasTexture(c)); }

/** A burnt-out saloon, by its outline. */
function wreck(b: Box, p: T.Vector3, parent: T.Object3D) {
  const long = Math.max(b.w, b.d), wide = Math.min(b.w, b.d), g = new T.Group(), L = long / 2, burnt = new T.MeshStandardMaterial({ color: 0x3b2c24, roughness: 0.85, metalness: 0.35 }), dark = new T.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.95 });
  const body = (pts: number[][], w: number, m: T.Material) => { const o = new T.Mesh(new T.ExtrudeGeometry(new T.Shape(pts.map(([x, y]) => new T.Vector2(x, y))), { depth: w, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }), m); o.position.z = -w / 2; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  body([[-L + 0.05, 0.28], [L - 0.05, 0.28], [L - 0.05, 0.62], [L - 0.5, 0.76], [L * 0.38, 0.82], [-L * 0.62, 0.84], [-L + 0.08, 0.78]], wide - 0.1, burnt);
  body([[L * 0.36, 0.82], [L * 0.1, 1.24], [-L * 0.45, 1.26], [-L * 0.66, 0.83]], wide - 0.34, dark); body([[L * 0.12, 1.22], [L * 0.06, 1.3], [-L * 0.42, 1.3], [-L * 0.47, 1.22]], wide - 0.3, burnt);
  for (const s of [-1, 1]) for (const e of [-1, 1]) { const w = new T.Mesh(new T.CylinderGeometry(0.29, 0.29, 0.2, 16).rotateX(Math.PI / 2), dark); w.position.set(e * L * 0.64, 0.27, s * (wide / 2 - 0.1)); w.castShadow = true; g.add(w); }
  g.position.copy(p); g.rotation.y = b.w > b.d ? 0 : Math.PI / 2; parent.add(g);
}
