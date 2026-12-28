// How the room looks. View only: reads positions, writes lights and materials.
//   film   warm key 35 degrees up from the side, cool rim from behind, haze, dark matte floor and walls, filmic tone curve
//   clean  the bright neutral lab, for judging gait
// Both have a tight key shadow that travels with the zombie, and contact shading worked out from the physics capsules
// themselves: the floor darkens exactly where a foot, hand or belly comes close to it.
import * as THREE from 'three';

export type LookName = 'film' | 'clean';
export const LOOKS: Record<LookName, string> = { film: 'Film', clean: 'Clean lab' };

const ROOM = 24; // m, floor side
const MAX_CAPSULES = 40;
const SHADOW_MAP = 4096;
const SHADOW_HALF = 7.4; // m, half side of the area the key shadow covers: 3.6 mm per texel

interface Recipe {
  toneMapping: THREE.ToneMapping; exposure: number;
  haze: number; fog: [number, number] | number; // [near, far], or the density of an exponential haze
  zenith: number; glow: number; // backdrop: overhead colour, and extra light low down on the key side
  sky: number; ground: number; ambient: number; env: number;
  key: number; keyPower: number; keyFrom: [number, number, number]; softness: number;
  rim: number; rimPower: number;
  wall: number; pool: number; // pool: how much the key falls off toward the walls, 0..1
  contact: number; // strength of the contact shading, 0..1
}
const RECIPES: Record<LookName, Recipe> = {
  film: {
    toneMapping: THREE.CustomToneMapping, exposure: 1.0,
    haze: 0x49555b, fog: 0.04, zenith: 0x10171b, glow: 0x2c251b,
    sky: 0xa9bfce, ground: 0x6b6152, ambient: 0.62, env: 0.6,
    key: 0xffd9a8, keyPower: 4.4, keyFrom: [0.46, 0.7, 0.888], softness: 3.2,
    rim: 0xacccec, rimPower: 2.9,
    wall: 0x565b56, pool: 0.62, contact: 0.95,
  },
  clean: {
    toneMapping: THREE.NoToneMapping, exposure: 1,
    haze: 0xb9c4cc, fog: [30, 70], zenith: 0xb9c4cc, glow: 0x000000,
    sky: 0xf4f7fb, ground: 0x7d8478, ambient: 1.5, env: 0,
    key: 0xfff4e2, keyPower: 2.1, keyFrom: [0.527, 0.937, 0.351], softness: 2.5,
    rim: 0xffffff, rimPower: 0,
    wall: 0x8d9a94, pool: 0, contact: 0.6,
  },
};

// Tone curve of the film look: a gentle S with a lifted toe, so dark trousers keep their folds, and highlights that roll off
// and lose colour instead of clipping. Installed once in three's own hook for custom curves.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  /* glsl */`vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
    color = mix( vec3( l ), color, 1.0 - 0.45 * smoothstep( 0.7, 4.0, l ) );             // bright light bleaches
    vec3 x = max( color, vec3( 0.0 ) ) * 0.92;
    vec3 y = ( x * ( 2.2 * x + 0.16 ) ) / ( x * ( 2.05 * x + 0.62 ) + 0.115 );            // shoulder and toe
    return clamp( y * 0.985 + vec3( 0.0042, 0.0050, 0.0058 ), 0.0, 1.0 );                 // blacks sit just above zero, slightly cool
  }`,
);

/** A small seeded generator, so the floor is the same on every visit. */
function seeded(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

function noiseCanvas(size: number, rnd: () => number, grey: (v: number) => [number, number]): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!, d = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) { const [v, a] = grey(rnd()); d.data[4 * i] = d.data[4 * i + 1] = d.data[4 * i + 2] = v; d.data[4 * i + 3] = a; }
  g.putImageData(d, 0, 0);
  return c;
}

/** Floor with a 1 m grid, heavier every 4 m, rings at 4 and 8 m, and distances from the middle that read upright from outside. */
function floorCanvas(look: LookName, size: number): HTMLCanvasElement {
  const film = look === 'film', px = size / ROOM, mid = size / 2;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = film ? '#514f4b' : '#c9cdc4'; g.fillRect(0, 0, size, size);
  const rnd = seeded(7);
  if (film) { // poured concrete: broad stains down to fine speckle
    for (const [cells, alpha] of [[5, 0.1], [13, 0.07], [90, 0.045], [420, 0.06], [1600, 0.07]] as const) {
      g.globalAlpha = alpha; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(noiseCanvas(cells, rnd, (v) => [v * 255, 255]), -px, -px, size + 2 * px, size + 2 * px);
    }
    g.globalAlpha = 1;
  }
  const p = document.createElement('canvas'); p.width = p.height = size;
  const m = p.getContext('2d')!;
  const ink = film ? (a: number) => `rgba(226,220,202,${a})` : (a: number) => `rgba(40,52,46,${a})`;
  for (let i = 1; i < ROOM; i++) {
    const major = i % 4 === 0;
    m.strokeStyle = ink(film ? (major ? 0.62 : 0.24) : major ? 0.55 : 0.2);
    m.lineWidth = px * (major ? 0.035 : 0.018);
    m.beginPath(); m.moveTo(i * px, 0); m.lineTo(i * px, size); m.moveTo(0, i * px); m.lineTo(size, i * px); m.stroke();
  }
  m.strokeStyle = film ? 'rgba(206,96,62,0.8)' : 'rgba(150,60,40,0.7)'; m.lineWidth = px * 0.05;
  for (const r of [4, 8]) { m.beginPath(); m.arc(mid, mid, r * px, 0, 7); m.stroke(); }
  m.fillStyle = ink(film ? 0.8 : 0.62); m.font = `600 ${0.34 * px}px Helvetica, Arial`; m.textAlign = 'left'; m.textBaseline = 'alphabetic';
  for (let k = 0; k < 8; k++) for (const r of k % 2 ? [4, 8] : [2, 4, 6, 8, 10]) {
    const a = (k * Math.PI) / 4;
    m.save(); m.translate(mid + r * px * Math.cos(a), mid - r * px * Math.sin(a)); m.rotate(Math.atan2(-Math.cos(a), -Math.sin(a)));
    m.fillText(`${r} m`, 0.12 * px, -0.1 * px);
    m.restore();
  }
  if (film) { // the paint has been walked on
    m.globalCompositeOperation = 'destination-out';
    for (const [cells, alpha] of [[90, 0.3], [700, 0.45]] as const) { m.globalAlpha = alpha; m.drawImage(noiseCanvas(cells, rnd, (v) => [0, Math.max(0, v - 0.45) * 460]), 0, 0, size, size); }
  }
  g.drawImage(p, 0, 0);
  p.width = p.height = 0;
  return c;
}

/** Soft boxes in a dark room, for the reflections and the wrap-around light on skin and cloth. */
function filmEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), made: THREE.Material[] = [];
  const put = (color: number, power: number, at: number[], size: number[], side: THREE.Side = THREE.FrontSide) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side }); made.push(mat);
    const mesh = new THREE.Mesh(box, mat); mesh.position.fromArray(at); mesh.scale.fromArray(size); s.add(mesh);
  };
  put(0x59666e, 0.55, [0, 4, 0], [20, 10, 20], THREE.BackSide);
  put(0x6d675c, 0.6, [0, -0.6, 0], [20, 0.4, 20]);
  put(0xffd2a0, 7, [4.6, 5.2, 8.6], [5, 3.4, 0.4]);
  put(0x9cc3ee, 5, [-8.8, 4.4, -5], [0.4, 3, 6]);
  put(0xcfdbe2, 1.4, [0, 8.6, 0], [9, 0.3, 9]);
  const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(s, 0.03).texture;
  pm.dispose(); box.dispose(); for (const m of made) m.dispose();
  return tex;
}

/** Floor and walls of one physics world. Two can exist while a zombie is loading; `drop` forgets one that is about to be freed. */
export interface Room { floor: THREE.MeshStandardMaterial; wall: () => THREE.MeshStandardMaterial; drop: () => void }

export class Look {
  name: LookName;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private key = new THREE.DirectionalLight();
  private rim = new THREE.DirectionalLight();
  private hemi = new THREE.HemisphereLight();
  private dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private env: THREE.Texture | null = null;
  private floors = new Map<LookName, THREE.CanvasTexture>();
  private detail: THREE.CanvasTexture;
  private rooms = new Set<{ floor: THREE.MeshStandardMaterial; walls: THREE.MeshStandardMaterial[] }>();
  private from = new THREE.Vector3();
  private u = {
    capA: { value: Array.from({ length: MAX_CAPSULES }, () => new THREE.Vector4()) }, // one end, radius
    capB: { value: Array.from({ length: MAX_CAPSULES }, () => new THREE.Vector4()) }, // the way to the other end, 1 / length squared
    capN: { value: 0 }, near: { value: new THREE.Vector4(1e3, 1e3, 1e3, 1e3) }, contact: { value: 1 }, pool: { value: 0 }, detail: { value: null as THREE.Texture | null }, grit: { value: 0 },
  };

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, name: LookName) {
    this.renderer = renderer; this.scene = scene; this.name = name;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const cam = this.key.shadow.camera;
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    this.key.shadow.bias = -0.00025; this.key.shadow.normalBias = 0.012;
    cam.near = 1; cam.far = 40;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { low: { value: new THREE.Color() }, high: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, toKey: { value: new THREE.Vector3(0, 0, 1) } },
      vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: /* glsl */`uniform vec3 low, high, glow, toKey; varying vec3 d;
        float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
        void main() {
          vec3 n = normalize( d ); float h = max( n.y, 0.0 );
          vec3 c = mix( low, high, 1.0 - exp( -5.0 * h ) );
          c += glow * pow( max( dot( normalize( vec2( n.x, n.z ) + 1e-5 ), normalize( toKey.xz ) ), 0.0 ), 3.0 ) * exp( -4.0 * h );
          gl_FragColor = vec4( c, 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb += ( hash( gl_FragCoord.xy ) - 0.5 ) / 170.0; // breaks up banding
        }`,
    }));
    this.dome.renderOrder = -1; this.dome.frustumCulled = false;
    const rnd = seeded(3), fine = noiseCanvas(512, rnd, (v) => [64 + 127 * v, 255]), soft = fine.getContext('2d')!;
    soft.globalAlpha = 0.5; for (const n of [40, 130]) soft.drawImage(noiseCanvas(n, rnd, (v) => [255 * v, 255]), 0, 0, 512, 512);
    this.detail = new THREE.CanvasTexture(fine);
    this.detail.wrapS = this.detail.wrapT = THREE.RepeatWrapping; this.detail.anisotropy = this.anisotropy;
    this.u.detail.value = this.detail;
    scene.add(this.key, this.key.target, this.rim, this.rim.target, this.hemi, this.dome);
    this.set(name);
  }

  get anisotropy() { return Math.min(16, this.renderer.capabilities.getMaxAnisotropy()); }

  set(name: LookName) {
    const r = RECIPES[(this.name = name)], { renderer, scene, key, rim, hemi } = this;
    renderer.toneMapping = r.toneMapping; renderer.toneMappingExposure = r.exposure;
    scene.fog = typeof r.fog === 'number' ? new THREE.FogExp2(r.haze, r.fog) : new THREE.Fog(r.haze, r.fog[0], r.fog[1]);
    if (r.env > 0) scene.environment = this.env ??= filmEnvironment(renderer); else scene.environment = null;
    scene.environmentIntensity = r.env;
    hemi.color.set(r.sky); hemi.groundColor.set(r.ground); hemi.intensity = r.ambient;
    key.color.set(r.key); key.intensity = r.keyPower; key.shadow.radius = r.softness;
    this.from.fromArray(r.keyFrom).normalize();
    rim.color.set(r.rim); rim.intensity = r.rimPower; rim.visible = r.rimPower > 0;
    const d = this.dome.material.uniforms;
    d.low.value.set(r.haze); d.high.value.set(r.zenith); d.glow.value.set(r.glow); d.toKey.value.copy(this.from);
    this.u.contact.value = r.contact; this.u.pool.value = r.pool; this.u.grit.value = name === 'film' ? 0.55 : 0;
    this.half = 0; // light moved: work the shadow box out again
    this.paintRoom();
  }

  private paintRoom() {
    if (!this.rooms.size) return;
    let t = this.floors.get(this.name);
    if (!t) {
      t = new THREE.CanvasTexture(floorCanvas(this.name, Math.min(4096, this.renderer.capabilities.maxTextureSize)));
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.anisotropy;
      this.floors.set(this.name, t);
    }
    for (const r of this.rooms) {
      if (r.floor.map !== t) { r.floor.map = t; r.floor.needsUpdate = true; }
      for (const w of r.walls) w.color.set(RECIPES[this.name].wall);
    }
  }

  /** Builds the other look's floor and shaders ahead of time, so the first switch does not stall. Call while nothing moves. */
  prepareOther(camera: THREE.Camera) {
    const now = this.name;
    this.set(now === 'film' ? 'clean' : 'film');
    const t = this.floors.get(this.name); if (t) this.renderer.initTexture(t);
    this.renderer.compile(this.scene, camera);
    this.set(now);
  }

  /** Materials of the floor and walls of a new physics world. Freeing them is the caller's job, after `drop`. */
  room(): Room {
    const r = { floor: this.grounded(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0, dithering: true, envMapIntensity: 0.7 }), true), walls: [] as THREE.MeshStandardMaterial[] };
    this.rooms.add(r); this.paintRoom();
    return {
      floor: r.floor, drop: () => { this.rooms.delete(r); },
      wall: () => { const w = this.grounded(new THREE.MeshStandardMaterial({ color: RECIPES[this.name].wall, roughness: 0.96, metalness: 0, dithering: true }), false); r.walls.push(w); return w; },
    };
  }

  /** Adds contact shading (floor only), the corner where wall meets floor, and the falling-off of the key light toward the walls. */
  private grounded(mat: THREE.MeshStandardMaterial, isFloor: boolean): THREE.MeshStandardMaterial {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uCapA: this.u.capA, uCapB: this.u.capB, uCapN: this.u.capN, uNear: this.u.near, uContact: this.u.contact, uPool: this.u.pool, uDetail: this.u.detail, uGrit: this.u.grit });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoom;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRoom = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vRoom; uniform vec4 uCapA[ ${MAX_CAPSULES} ]; uniform vec4 uCapB[ ${MAX_CAPSULES} ]; uniform int uCapN; uniform vec4 uNear; uniform float uContact, uPool, uGrit; uniform sampler2D uDetail;
        // Share of the sky over this floor point that the capsules cover: cosine times solid angle, the usual capsule occlusion.
        float openSky( vec3 p ) {
          float open = 1.0;
          if ( distance( p.xz, uNear.xy ) > 2.2 && distance( p.xz, uNear.zw ) > 0.9 ) return open; // far from both bodies: nothing to add
          for ( int i = 0; i < uCapN; i ++ ) {
            vec3 ba = uCapB[ i ].xyz, pa = p - uCapA[ i ].xyz; float r = uCapA[ i ].w;
            vec3 d = ba * clamp( dot( pa, ba ) * uCapB[ i ].w, 0.0, 1.0 ) - pa;
            float l2 = max( dot( d, d ), 1e-6 );
            open *= 1.0 - min( max( d.y, 0.0 ) * r * r / ( l2 * sqrt( l2 ) ), 1.0 );
          }
          return open;
        }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        ${isFloor ? 'diffuseColor.rgb *= 1.0 + uGrit * ( texture2D( uDetail, vRoom.xz * 1.7 ).r - 0.5 );' : ''}`)
        .replace('#include <aomap_fragment>', /* glsl */`
        float edge = ${isFloor ? `${(ROOM / 2).toFixed(1)} - max( abs( vRoom.x ), abs( vRoom.z ) )` : 'vRoom.y'};
        float corner = 1.0 - 0.45 * exp( - max( edge, 0.0 ) * 3.0 );
        float open = ${isFloor ? '1.0 - uContact * ( 1.0 - openSky( vRoom ) )' : '1.0'};
        reflectedLight.indirectDiffuse *= open * corner; reflectedLight.indirectSpecular *= open * corner;
        float near = mix( 1.0, open, 0.75 ) * mix( 1.0, corner, 0.5 ) * ( 1.0 - uPool * smoothstep( 4.5, 13.0, length( vRoom.xz ) ) );
        reflectedLight.directDiffuse *= near; reflectedLight.directSpecular *= near;`);
    };
    mat.customProgramCacheKey = () => `room-${isFloor}`;
    return mat;
  }

  private cap = 0;
  /** Contact shading for this frame: begin, then one capsule at a time in three coordinates, then done. */
  beginCapsules() { this.cap = 0; }
  capsule(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number) {
    if (this.cap >= MAX_CAPSULES || Math.min(ay, by) > 0.9) return; // too high up to darken the floor
    const x = bx - ax, y = by - ay, z = bz - az;
    this.u.capA.value[this.cap].set(ax, ay, az, r);
    this.u.capB.value[this.cap++].set(x, y, z, 1 / Math.max(x * x + y * y + z * z, 1e-6));
  }
  endCapsules() { this.u.capN.value = this.cap; }

  private half = 0;
  private c = new THREE.Vector3(); private right = new THREE.Vector3(); private up = new THREE.Vector3();
  /**
   * Once per frame: the shadow box covers the zombie, and the player's own shadow as well while that costs no sharpness.
   * It moves in whole texels, so a zombie standing still does not get a crawling shadow edge when the player walks.
   */
  follow(zombie: THREE.Vector3, player: THREE.Vector3) {
    const { key, rim, c } = this, cam = key.shadow.camera;
    const dx = player.x - zombie.x, dz = player.z - zombie.z, dist = Math.hypot(dx, dz) || 1;
    const lean = Math.min(dist / 2, SHADOW_HALF - 3); // the zombie and its shadow need about 3 m around it
    this.u.near.value.set(zombie.x, zombie.z, player.x, player.z);
    c.set(zombie.x + (dx / dist) * lean, 0.6, zombie.z + (dz / dist) * lean);
    const texel = (2 * SHADOW_HALF) / SHADOW_MAP;
    this.right.set(this.from.z, 0, -this.from.x).normalize(); this.up.crossVectors(this.from, this.right);
    const snap = (axis: THREE.Vector3) => { const v = c.dot(axis); c.addScaledVector(axis, Math.round(v / texel) * texel - v); };
    snap(this.right); snap(this.up);
    key.target.position.copy(c); key.position.copy(c).addScaledVector(this.from, 18);
    if (this.half !== SHADOW_HALF) { this.half = SHADOW_HALF; Object.assign(cam, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF }); cam.updateProjectionMatrix(); }
    rim.target.position.copy(c); rim.position.set(c.x - 6, c.y + 2.1, c.z - 5); // low, so it edges the figure and hardly reaches the floor
  }

  /** Sharper textures at grazing angles, for a freshly loaded rig. */
  dressSkin(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) for (const t of [mat.map, mat.normalMap, mat.roughnessMap]) if (t) { t.anisotropy = this.anisotropy; t.needsUpdate = true; }
    });
  }
}
