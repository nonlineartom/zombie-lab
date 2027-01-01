// Deadweight: the page. Input, camera, guns, score and picture. Every zombie pose comes from the worker, which runs the physics and the networks.
import './style.css';
import * as T from 'three';
import { nameOf } from '../../src/roster.ts';
import type { Build, FromWorker, Play, ToWorker } from './worker.ts';
import type { Binding, Event, Frame, Geom, Shot } from './world.ts';
import { wave, type Wave } from './waves.ts';
import { barrels, BARREL, baseOf, boxes, DECK, heap, hill, heapHeight, HX, start } from './level.ts';
import { at, buildYard } from './yard.ts';
import { fetchRig, Rig } from './rig.ts';
import { Fx } from './fx.ts';
import { ARMS, Hands } from './guns.ts';
import { Noise } from './noise.ts';

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E, V = T.Vector3, Q = T.Quaternion, clamp = T.MathUtils.clamp, body = document.body;
const query = new URLSearchParams(location.search), coarse = matchMedia('(pointer: coarse)').matches || query.has('touch'), low = query.has('low');
type LiveFrame = Frame & { left: number };
/** How many at once. Every one of them is fully simulated, so it is measured, not guessed: physics may take 13 of every 20 ms, and the page 12 of every 16. */
const MOST = Number(query.get('crowd')) || (low ? 30 : 80), KINDS = low ? 12 : 26; let each = 0, work = 0, drawn = MOST; const room = () => Math.max(9, Math.min(MOST, drawn, each ? Math.floor(13 / each) : 20));


// ---------- picture ----------
const EXPOSURE = 1.25;
const renderer = new T.WebGLRenderer({ canvas: $<HTMLCanvasElement>('view'), antialias: true, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = EXPOSURE; renderer.autoClear = false;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(68, 1, 0.07, 130); camera.rotation.order = 'YXZ';
const world = new T.Group(); world.rotation.x = -Math.PI / 2; scene.add(world); world.updateMatrixWorld(true);
const yard = buildYard(scene, renderer, low), fx = new Fx(scene, low), hands = new Hands(), noise = new Noise();
hands.scene.environment = scene.environment; hands.scene.environmentIntensity = 0.35;
let sharp = Math.min(devicePixelRatio, low ? 1.5 : 1.75), scale = 1;
const size = () => { renderer.setPixelRatio(sharp * scale); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }; addEventListener('resize', size); size();

// ---------- game ----------
type State = 'load' | 'title' | 'play' | 'pause' | 'over'; let state: State = 'load';
const seed = Number(query.get('seed')) || Math.floor(Math.random() * 1e6) + 1, slabs = heap(seed), rubble = heapHeight(slabs); yard.rubble(slabs);
const me = { yaw: 0, pitch: -0.06, hp: 100, hurtAt: -9, x: start.x, y: start.y, z: DECK.h, lift: 0, stride: 0, speed: 0, gun: 0, mags: ARMS.map((a) => a.mag), rest: ARMS.map((a) => a.start), bombs: 2, fireAt: 0, loadAt: 0, loading: false, aim: 0, kick: 0, bloom: 0, shake: 0, grips: 0, fall: 0, dip: 0 };
const score = { kills: 0, heads: 0, downs: 0, ups: 0, shots: 0, hits: 0 };
let plan: Wave, n = 0, gen = 0, left = 0, calm = -1, clock = 0, gone: number[] = [], building = false, xray = false, met = new Set<string>();
const keys = new Set<string>(); let firing = false, fired = false, aiming = false, shoving = false, leaping = false;
const shots: Shot[] = [], blasts: [number, number, number][] = [], lit: number[] = [], bombs: { o: T.Mesh; v: T.Vector3; t: number }[] = [];

// ---------- worker ----------
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), post = (m: ToWorker) => worker.postMessage(m);
let bind: Binding | null = null, rigs: (Rig | null)[] = [], frames: LiveFrame[] = [], simT = 0, owed = 0, asked = 0, bound: (() => void) | null = null, unbound: ((e: Error) => void) | null = null; /** One of each, ever: a second copy of somebody would stand in the yard with no body behind it. */
const stock = new Map<string, Promise<Rig>>(), made = new Map<string, Rig>(), known = new Map<string, Binding['slots'][number]>(); let told: (() => void) | null = null;
const nth = (ids: string[], i: number) => ids.slice(0, i).filter((k) => k === ids[i]).length;
const fail = (m: string) => { const e = $('error'); e.textContent = m; e.style.display = 'block'; console.error(m); };
let ready: () => void; const physics = new Promise<void>((r) => { ready = r; });
worker.onerror = (e) => fail(`The physics could not start: ${e.message}`);
worker.onmessage = ({ data }: { data: FromWorker }) => {
  if ('ready' in data) ready(); else if ('info' in data) { for (const s of data.info) known.set(s.id, s); told?.(); told = null; } else if ('error' in data) { if (unbound) { unbound(Error(data.error)); bound = unbound = null; } else fail(data.error); }
  else if ('binding' in data) { swap(data.binding); bound?.(); bound = unbound = null; }
  else { asked--; if (data.gen !== gen || !bind || bind.gen !== gen) return; for (const f of data.frames) { frames.push(f); for (const e of f.events) hear(e, f); } }
};
post({ boot: { base: new URL('lab/', location.href).href, seed } });

function rigFor(info: Binding['slots'][number], copy: number) { const key = `${info.id}#${copy}`; let r = stock.get(key); if (!r) { r = Rig.load(info, world, copy).then((rig) => { scene.add(rig.skin.root); made.set(key, rig); return rig; }); stock.set(key, r); r.catch(() => stock.delete(key)); } return r; }
const breath = () => new Promise<void>((r) => { if (document.hidden) setTimeout(r); else requestAnimationFrame(() => r()); });
/** Dress the next wave one at a time, while there is time. */
async function prepare(w: Wave) {
  const ids = w.lineup, lack = [...new Set(ids)].filter((id) => !known.has(id)); if (lack.length) { const wait = new Promise<void>((r) => { told = r; }); post({ info: lack }); await wait; }
  for (let i = 0; i < ids.length; i++) { const copy = nth(ids, i); if (stock.has(`${ids[i]}#${copy}`)) continue; await rigFor(known.get(ids[i])!, copy); await breath(); }
}
let P = new Float32Array(0), R = new Float32Array(0), homes: string[] = [], shapes: Geom[][] = [];
/** A new wave's world is ready in the worker: dress it. */
function swap(b: Binding) {
  bind = b; gen = b.gen; frames = []; simT = 0; owed = 0; P = new Float32Array(3 * b.nbody); R = new Float32Array(4 * b.nbody); homes = []; for (const r of made.values()) r.show(false);
  for (const s of b.slots) for (const [name, i] of s.bodies) homes[i] = name; shapes = b.slots.map((_, i) => b.geoms.filter((g) => g.slot === i)); rigs = b.slots.map(() => null); dead.fill(0);
  const ids = b.slots.map((s) => s.id); b.slots.forEach((s, i) => { rigFor(s, nth(ids, i)).then((r) => { if (gen !== b.gen) return; r.shapes(shapes[i], (k) => homes[k]); r.setXray(xray); r.clean(); rigs[i] = r; }).catch((e) => fail(String((e as Error).message ?? e))); });
  if (low) for (const [key, r] of made) if (!ids.includes(r.id)) { r.free(); made.delete(key); stock.delete(key); }
}
async function build(w: Wave, safe: boolean, where?: { x: number; y: number }) {
  building = true; try { await Promise.all([...new Set(w.lineup)].map((id) => fetchRig(id).then(tick)));
  const g = gen + 1, done = new Promise<void>((ok, no) => { bound = ok; unbound = no; }); const b: Build = { gen: g, wave: w, gone, safe, at: where, seed: seed * 31 + w.n }; gen = g; post({ build: b }); await done;
  { const ids = bind!.slots.map((s) => s.id); await Promise.all(bind!.slots.map((s, i) => rigFor(s, nth(ids, i)))); } $('error').style.display = 'none'; } catch (e) { gen = bind?.gen ?? 0; throw e; } finally { building = false; }
}
let loaded = 0, toLoad = 9; function tick() { if (state !== 'load') return; loaded++; $('play').textContent = `Loading ${Math.min(99, Math.round((100 * loaded) / toLoad))}%`; }

const input = () => {
  const f = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown')), s = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft')), l = Math.max(Math.hypot(f, s), 1);
  const run = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && f > 0.3 && me.aim < 0.3, v = state === 'play' ? (run ? 4.3 : me.aim > 0.3 ? 1.6 : 2.7) : 0, c = Math.cos(me.yaw), q = Math.sin(me.yaw);
  return { vx: (v * (f * c + s * q)) / l, vy: (v * (f * q - s * c)) / l, run, yaw: me.yaw, shove: shoving, jump: leaping };
};
function simulate(dt: number) {
  if (!bind || building && state === 'load') return; owed = Math.min(owed + dt, 0.12);
  const steps = Math.min(Math.floor(owed / 0.02 + 1e-6), 5); if (!steps || asked > 1) return; owed -= steps * 0.02; asked++;
  const p: Play = { gen, steps, input: input(), shots: shots.splice(0), blasts: blasts.splice(0), barrels: lit.splice(0), safe: state !== 'play' }; shoving = leaping = false; post({ play: p });
}
/** The moment to draw lies between two solver frames, a little behind the newest. */
let now: LiveFrame | null = null; const up: number[] = [], dead = new Float32Array(128), faded = new Float32Array(128);
function pose(dt: number) {
  if (!bind || !frames.length) return; const last = frames[frames.length - 1]; simT += dt; if (simT > last.t) simT = last.t; if (simT < last.t - 0.09) simT = last.t - 0.06; simT += (last.t - 0.03 - simT) * Math.min(dt * 2, 1);
  while (frames.length > 2 && frames[1].t <= simT) frames.shift(); const a = frames[0], b = frames[1] ?? a, k = b === a ? 1 : clamp((simT - a.t) / (b.t - a.t), 0, 1); now = b;
  me.x = a.x + (b.x - a.x) * k; me.y = a.y + (b.y - a.y) * k; me.z = a.z + (b.z - a.z) * k; me.speed = Math.hypot(b.vx, b.vy); me.grips = b.grips; left = last.left;
  for (let i = 0; i < bind.nbody; i++) {
    const o = 3 * i, q = 4 * i, far = Math.abs(a.pos[o] - b.pos[o]) + Math.abs(a.pos[o + 1] - b.pos[o + 1]) > 2, u = far ? 1 : k; for (let c = 0; c < 3; c++) P[o + c] = a.pos[o + c] + (b.pos[o + c] - a.pos[o + c]) * u;
    let dot = 0; for (let c = 0; c < 4; c++) dot += a.rot[q + c] * b.rot[q + c]; const s = dot < 0 ? -1 : 1; let l = 0; for (let c = 0; c < 4; c++) { R[q + c] = a.rot[q + c] * (1 - u) + s * b.rot[q + c] * u; l += R[q + c] ** 2; } l = Math.sqrt(l) || 1; for (let c = 0; c < 4; c++) R[q + c] /= l;
  }
  const eye = camera.position;
  bind.slots.forEach((s, i) => {
    const r = rigs[i]; if (!r) return; const on = b.state[i] !== 0 && a.state[i] !== 0; if (on !== r.shown) { r.show(on); if (on) r.clean(); } if (!on) return;
    for (const [name, j] of s.bodies) { const g = r.groups.get(name)!; g.position.set(P[3 * j], P[3 * j + 1], P[3 * j + 2]); g.quaternion.set(R[4 * j + 1], R[4 * j + 2], R[4 * j + 3], R[4 * j]); g.updateMatrixWorld(true); }
    const j0 = 3 * s.bodies[0][1], far = Math.hypot(P[j0] - eye.x, P[j0 + 1] + eye.z) * (camera.fov / 68), k0 = low ? 0.6 : 1; r.lod(far < 7 * k0 ? 0 : far < 15 * k0 ? 1 : 2);
    r.pose(); if (r.skin.eyes && far < 14) r.skin.eyes.update(b.state[i] === 2 ? r.skin.root.position : eye, b.state[i] === 2 ? 0 : dt); r.tint(b.limbs, 4 * i, b.state[i] === 2, b.health[i]);
    if (b.state[i] === 2) { dead[i] += dt; if (dead[i] > 3.6 || calm > 2.8) { faded[i] = Math.min(faded[i] + dt / 1.3, 1); r.fade(faded[i]); if (faded[i] < 0.9 && Math.random() < 0.5) fx.ash(at(P[3 * s.bodies[0][1]], P[3 * s.bodies[0][1] + 1], P[3 * s.bodies[0][1] + 2])); } } else dead[i] = faded[i] = 0;
  });
}

// ---------- aiming: a ray against the solver's own shapes ----------
const qa = new Q(), qb = new Q(), o1 = new V(), d1 = new V();
/** Ray in a shape's own frame. Returns distance, or Infinity. */
function shape(type: number, s: ArrayLike<number>, o: T.Vector3, d: T.Vector3, fat: number): number {
  if (type === 6) { let lo = 0, hi = Infinity; for (const [p, v, h] of [[o.x, d.x, s[0] + fat], [o.y, d.y, s[1] + fat], [o.z, d.z, s[2] + fat]]) { if (Math.abs(v) < 1e-9) { if (Math.abs(p) > h) return Infinity; continue; } const a = (-h - p) / v, b = (h - p) / v; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); } return lo <= hi ? lo : Infinity; }
  const r = s[0] + fat, h = type === 2 ? 0 : s[1]; let best = Infinity; const a = d.x * d.x + d.y * d.y, b = o.x * d.x + o.y * d.y, c = o.x * o.x + o.y * o.y - r * r;
  if (h && a > 1e-9) { const q = b * b - a * c; if (q >= 0) { const t = (-b - Math.sqrt(q)) / a; if (t > 0 && Math.abs(o.z + t * d.z) <= h) best = t; } }
  for (const e of h ? [-h, h] : [0]) { const z = o.z - e, B = o.x * d.x + o.y * d.y + z * d.z, q = B * B - (o.x * o.x + o.y * o.y + z * z - r * r); if (q >= 0) { const t = -B - Math.sqrt(q); if (t > 0) best = Math.min(best, t); } } return best;
}
/** What a bullet can hit. The cars as they are drawn: a low body with a cabin on it. */
const targets = boxes.flatMap((b) => { const base = baseOf(b); if (b.kind !== 'car') return [{ ...b, base }]; const along = b.w > b.d, L = Math.max(b.w, b.d) / 2, W = Math.min(b.w, b.d) - 0.3, c = -0.14 * L, l = 1.04 * L; return [{ ...b, base, h: 0.86 }, { ...b, base, h: 1.3, x: b.x + (along ? c : 0), y: b.y + (along ? 0 : c), w: along ? l : W, d: along ? W : l }]; });
interface Mark { t: number; slot: number; body: number; barrel: number; metal: boolean; n: T.Vector3 }
function ray(o: T.Vector3, d: T.Vector3, fat: number): Mark {
  const hit: Mark = { t: 70, slot: -1, body: -1, barrel: -1, metal: false, n: new V(0, 0, 1) }; // physics frame
  for (const b of targets) { const c = new V(b.x, b.y, b.base + b.h / 2), t = shape(6, [b.w / 2, b.d / 2, b.h / 2], o1.copy(o).sub(c), d, 0); if (t < hit.t) { const p = o.clone().addScaledVector(d, t).sub(c), e = [Math.abs(Math.abs(p.x) - b.w / 2), Math.abs(Math.abs(p.y) - b.d / 2), Math.abs(Math.abs(p.z) - b.h / 2)], k = e.indexOf(Math.min(...e)); Object.assign(hit, { t, metal: b.kind === 'container' || b.kind === 'car' || b.kind === 'mast', n: new V(k === 0 ? Math.sign(p.x) : 0, k === 1 ? Math.sign(p.y) : 0, k === 2 ? Math.sign(p.z) : 0) }); } }
  for (const s of slabs) { qb.set(-s.q[1], -s.q[2], -s.q[3], s.q[0]); const t = shape(6, s.s, o1.set(o.x - s.x, o.y - s.y, o.z - s.z).applyQuaternion(qb), d1.copy(d).applyQuaternion(qb), 0); if (t < hit.t) Object.assign(hit, { t, metal: false, n: new V(0, 0, 1) }); }
  const x1 = DECK.x1, x2 = DECK.x1 + DECK.ramp, k = DECK.h / DECK.ramp; for (const [z0, g, lo, hi] of [[DECK.h, 0, -99, x1], [DECK.h + k * x1, k, x1, x2], [0, 0, x2, 99]]) { const v = d.z + g * d.x, t = (z0 - g * o.x - o.z) / v, x = o.x + t * d.x; if (v < 0 && t > 0 && t < hit.t && x >= lo && x <= hi) Object.assign(hit, { t, metal: false, n: new V(0, 0, 1) }); }
  barrels.forEach((b, i) => { if (gone.includes(i)) return; const z = hill(b.x) + BARREL.h / 2, t = shape(3, [BARREL.r, BARREL.h / 2 - 0.2], o1.set(o.x - b.x, o.y - b.y, o.z - z), d, 0.02); if (t < hit.t) Object.assign(hit, { t, barrel: i, metal: true }); });
  if (now) shapes.forEach((list, i) => { if (!now!.state[i] || !list.length || (now!.state[i] === 2 && faded[i] > 0.3)) return; const root = 3 * bind!.slots[i].bodies[0][1], cx = P[root] - o.x, cy = P[root + 1] - o.y, cz = P[root + 2] - o.z, along = cx * d.x + cy * d.y + cz * d.z; if (along < -2 || cx * cx + cy * cy + cz * cz - along * along > 3.4) return;
    for (const g of list) { const j = g.body; qa.set(R[4 * j + 1], R[4 * j + 2], R[4 * j + 3], R[4 * j]); const c = new V(...(g.pos as [number, number, number])).applyQuaternion(qa); qb.set(g.quat[1], g.quat[2], g.quat[3], g.quat[0]).premultiply(qa).conjugate(); const t = shape(g.type === 5 ? 3 : g.type, g.size, o1.set(o.x - P[3 * j] - c.x, o.y - P[3 * j + 1] - c.y, o.z - P[3 * j + 2] - c.z).applyQuaternion(qb), d1.copy(d).applyQuaternion(qb), fat); if (t < hit.t) Object.assign(hit, { t, slot: i, body: j, barrel: -1 }); } });
  return hit;
}
const phys = (v: T.Vector3) => new V(v.x, -v.z, v.y), pan = (x: number, y: number) => { const a = Math.atan2(y - me.y, x - me.x) - me.yaw; return -Math.sin(a) * 0.8; }, near = (x: number, y: number) => 1 / (1 + (Math.hypot(x - me.x, y - me.y) / 5) ** 1.5);

function fire() {
  const a = ARMS[me.gun]; if (clock < me.fireAt || hands.busy || me.loading || state !== 'play') return; if (!me.mags[me.gun]) { noise.click(); me.fireAt = clock + 0.3; reload(); return; }
  me.mags[me.gun]--; me.fireAt = clock + a.gap; score.shots++; const o = phys(camera.position), f = new V(0, 0, -1).applyQuaternion(camera.quaternion), m = hands.muzzle(camera), wide = (a.spread + me.bloom) * (1 - 0.65 * me.aim) * (a.pellets > 1 ? 1 : 1 + 2 * Math.min(me.speed / 4, 1)); let any = false, blood = 0;
  for (let i = 0; i < a.pellets; i++) {
    const ang = Math.random() * 6.283, w = wide * Math.sqrt(Math.random()), d = f.clone().add(new V(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(w * Math.cos(ang))).add(new V(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(w * Math.sin(ang))).normalize(), pd = phys(d), h = ray(o, pd, 0.018), p = o.clone().addScaledVector(pd, h.t), q = at(p.x, p.y, p.z), far = a.pellets > 1 ? clamp(1.25 - h.t / 16, 0.25, 1) : clamp(1.3 - h.t / 60, 0.7, 1);
    if (i < 3) fx.tracer(m, q);
    if (h.slot >= 0) { any = true; shots.push({ slot: h.slot, body: h.body, p: [p.x, p.y, p.z], d: [pd.x, pd.y, pd.z], impulse: a.impulse * far, damage: a.damage * far }); if (blood++ < 4) { fx.blood(q, d.clone().multiplyScalar(-0.35), a.pellets > 1 ? 5 : 10); fx.blood(q, d, 5); } const j = h.body, lp = p.clone().sub(new V(P[3 * j], P[3 * j + 1], P[3 * j + 2])).applyQuaternion(qa.set(-R[4 * j + 1], -R[4 * j + 2], -R[4 * j + 3], R[4 * j])); rigs[h.slot]?.wound(homes[j], lp, 0.045 + 0.02 * Math.random()); if (blood === 1) noise.flesh(pan(p.x, p.y), near(p.x, p.y) + 0.25, /^head/.test(homes[j])); }
    else if (h.barrel >= 0) { lit.push(h.barrel); fx.grit(q, at(h.n.x, h.n.y, h.n.z), true); } else if (h.t < 69) { fx.grit(q, at(h.n.x, h.n.y, h.n.z), h.metal); if (i < 2) noise.ring(pan(p.x, p.y), near(p.x, p.y) + 0.1, h.metal); }
  }
  if (any) score.hits++; noise.gun(a.id); hands.fire(a.kick); fx.muzzle(m, f); me.kick += a.kick * (1 - 0.4 * me.aim); me.yaw += (Math.random() - 0.5) * a.kick * 0.35; me.bloom = Math.min(me.bloom + a.kick * 0.35, 0.03); me.shake = Math.max(me.shake, a.pellets > 1 ? 0.35 : 0.12);
  if (!me.mags[me.gun]) setTimeout(() => { if (state === 'play' && !me.mags[me.gun]) reload(); }, 380); hud();
}
function reload() { const a = ARMS[me.gun]; if (me.loading || me.mags[me.gun] === a.mag || me.rest[me.gun] <= 0 || state !== 'play') return; me.loading = true; me.loadAt = clock + a.reload; hands.reload(a.reload); noise.reload(a.reload); }
function take(i: number) { i = (i + ARMS.length) % ARMS.length; if (n < ARMS[i].from || i === me.gun) return; me.gun = i; me.loading = false; hands.take(ARMS[i].id); noise.click(0.1, 1300); hud(); }
const nextGun = (k: number) => { for (let i = 1; i <= ARMS.length; i++) { const j = (me.gun + k * i + ARMS.length * 2) % ARMS.length; if (n >= ARMS[j].from) { take(j); return; } } };
let shoveAt = -9; function shove() { if (clock - shoveAt < 0.75 || state !== 'play') return; shoveAt = clock; shoving = true; hands.shove(); noise.shove(); taught.add('shove'); }
function leap() { if (state !== 'play') return; leaping = true; taught.add('jump'); }
const shell = new T.SphereGeometry(0.05, 12, 8), shellM = new T.MeshStandardMaterial({ color: 0x39402c, roughness: 0.6 });
function toss() { if (!me.bombs || state !== 'play') return; me.bombs--; hands.toss(); const o = new T.Mesh(shell, shellM); o.castShadow = true; const f = new V(0, 0, -1).applyQuaternion(camera.quaternion); o.position.copy(camera.position).addScaledVector(f, 0.4); scene.add(o); bombs.push({ o, v: f.multiplyScalar(11.5).add(new V(0, 3.2, 0)), t: 2.1 }); noise.click(0, 3200); hud(); }
function roll(dt: number) {
  for (const b of bombs.splice(0)) {
    b.t -= dt; b.v.y -= 9.8 * dt; const p = b.o.position, step = b.v.clone().multiplyScalar(dt), x = p.x + step.x, y = -(p.z + step.z), wall = boxes.find((k) => Math.abs(x - k.x) < k.w / 2 + 0.05 && Math.abs(y - k.y) < k.d / 2 + 0.05 && p.y < baseOf(k) + k.h);
    if (wall) { const ox = Math.abs(p.x - wall.x) - wall.w / 2, oy = Math.abs(-p.z - wall.y) - wall.d / 2; if (ox > oy) b.v.x *= -0.4; else b.v.z *= -0.4; } else p.add(step);
    const floor = Math.max(hill(p.x), rubble(p.x, -p.z)) + 0.05; if (p.y < floor) { p.y = floor; if (b.v.y < -1) noise.ring(pan(p.x, -p.z), near(p.x, -p.z), true); b.v.y *= -0.36; b.v.x *= 0.62; b.v.z *= 0.62; }
    if (b.t <= 0) { blasts.push([p.x, -p.z, p.y]); b.o.removeFromParent(); } else bombs.push(b);
  }
}

// ---------- what the solver reports ----------
function hear(e: Event, f: LiveFrame) {
  const slot = 'slot' in e ? e.slot : -1, info = bind!.slots[slot], j = info ? 3 * info.bodies[0][1] : 0, x = f.pos[j], y = f.pos[j + 1], mass = info?.mass ?? 70, heavy = clamp(Math.log(mass / 50) / 2.2, 0, 1), p = info ? pan(x, y) : 0, q = info ? near(x, y) : 0, live = state === 'play';
  if (e.type === 'step') noise.step(p, q, heavy); else if (e.type === 'thud') { noise.thud(p, Math.min(q * 1.3, 1), heavy); if (q > 0.08) fx.thud(at(x, y, hill(x)), Math.min(e.force / 3, 1)); }
  else if (e.type === 'down') { if (live) score.downs++; } else if (e.type === 'up') { if (live) { score.ups++; if (Math.hypot(x - me.x, y - me.y) < 14) noise.groan(p, q, mass, 'attack'); } }
  else if (e.type === 'hurt' && live) {
    mark(e.dead); if (!e.dead) { if (Math.random() < 0.4) noise.groan(p, q + 0.1, mass, 'pain'); return; }
    score.kills++; if (e.zone === 'head') score.heads++; noise.groan(p, q + 0.1, mass, 'die'); fx.stain(at(x, y), 0.25, 0.9 + heavy); feed(nameOf(info.id), e.zone === 'head' ? 'head shot' : ''); hud();
  } else if (e.type === 'strike' && live) { if (e.damage) { hurt(e.damage * 0.8, e.x, e.y, e.kind === 'mouth'); noise.groan(p, q, mass, 'attack'); } }
  else if (e.type === 'blast') { if (e.barrel >= 0) { gone.push(e.barrel); yard.barrels[e.barrel].visible = false; } const o = at(e.x, e.y, e.z), k = near(e.x, e.y); fx.blast(o); noise.blast(pan(e.x, e.y), k); me.shake = Math.max(me.shake, 2.2 * k + 0.2); if (live && e.damage) hurt(e.damage, e.x, e.y, false); }
}
function hurt(d: number, x: number, y: number, bite: boolean) {
  if (state !== 'play') return; me.hp -= d; me.hurtAt = clock; me.shake = Math.max(me.shake, 0.5 + d / 30); noise.hurt(bite); const e = $('from'); e.style.transform = `rotate(${-(Math.atan2(y - me.y, x - me.x) - me.yaw)}rad)`; e.animate([{ opacity: 0.95 }, { opacity: 0 }], 900); hud(); if (me.hp <= 0) die();
}
function mark(kill: boolean) { const e = $('mark'); e.className = kill ? 'kill' : ''; e.animate([{ opacity: 1, transform: kill ? 'scale(1.35)' : 'scale(1)' }, { opacity: 0, transform: 'scale(.9)' }], kill ? 420 : 190); }
function feed(name: string, how: string) { const l = document.createElement('li'); l.textContent = name; if (how) { const m = document.createElement('em'); m.textContent = ` ${how}`; l.append(m); } const f = $('feed'); f.prepend(l); while (f.children.length > 5) f.lastChild!.remove(); setTimeout(() => l.remove(), 4600); }
let bannerT = 0; function banner(h: string, p: string, s: number) { const b = $('banner'); b.querySelector('h2')!.textContent = h; b.querySelector('p')!.textContent = p; b.classList.add('on'); clearTimeout(bannerT); bannerT = window.setTimeout(() => b.classList.remove('on'), s * 1000); }
function hud() {
  const a = ARMS[me.gun], hp = Math.max(0, Math.ceil(me.hp)); $('wave-n').textContent = `Wave ${n}`; $('wave-left').textContent = calm >= 0 ? 'clear' : `${left} left`; $('hp').textContent = String(hp); ($('bar').firstElementChild as HTMLElement).style.transform = `scaleX(${hp / 100})`; $('body').classList.toggle('weak', hp < 35);
  $('mag').textContent = String(me.mags[me.gun]); $('rest').textContent = Number.isFinite(me.rest[me.gun]) ? `${me.rest[me.gun]}` : '∞'; $('ammo').classList.toggle('dry', me.mags[me.gun] <= a.mag * 0.25); $('bombs').textContent = me.bombs ? `${me.bombs} ${me.bombs > 1 ? 'grenades' : 'grenade'}` : '';
  const s = $('slots'); s.replaceChildren(...ARMS.map((g, i) => { const e = document.createElement('span'); e.textContent = `${i + 1} ${g.name}`; e.className = i === me.gun ? 'on' : ''; e.hidden = n < g.from; return e; }));
}

// ---------- hints, one at a time, until each has been done ----------
const taught = new Set<string>();
function hint() {
  let t = ''; 
  if (state === 'play') {
    if (me.grips && !taught.has('held')) { t = 'It has hold of you. Shove it off with F'; } else if (me.hp > 0 && closest < 1.6 && !taught.has('shove')) t = 'F shoves. They get up again';
    else if (me.mags[me.gun] === 0 && me.rest[me.gun] > 0 && !me.loading) t = 'R to reload'; else if (n === 1 && clock - began > 5 && !taught.has('aim')) t = 'Right mouse to aim at a distance'; else if (n === 1 && clock - began > 22 && !taught.has('gun')) t = '1 and 2 change gun. G throws a grenade'; else if (n === 1 && clock - began > 38 && !taught.has('jump')) t = 'Space jumps. You can stand on crates, cars and barriers'; else if (n >= 2 && !taught.has('ray') && calm < 0 && clock - began > 8) t = 'X shows what the physics sees';
  }
  const e = $('hint'); if (t) e.textContent = t; e.classList.toggle('on', !!t);
}

// ---------- running the game ----------
function go(s: State) { state = s; body.dataset.state = s; if (s !== 'play') { firing = aiming = false; keys.clear(); } }
let lightsAt = -99; let began = 0, closest = 99;
async function begin(from: number) {
  noise.start(); taughtReset(); Object.assign(me, { yaw: 0, pitch: -0.08, hp: 100, hurtAt: -9, gun: 2, mags: ARMS.map((a) => a.mag), rest: ARMS.map((a) => (from >= a.from ? Math.min(a.max, a.start * Math.max(1, Math.round(from / 2))) : 0)), bombs: 4, loading: false, fall: 0, kick: 0, grips: 0 }); Object.assign(score, { kills: 0, heads: 0, downs: 0, ups: 0, shots: 0, hits: 0 });
  gone = []; for (const b of yard.barrels) b.visible = true; fx.clear(); hands.take('carbine'); for (const b of bombs.splice(0)) b.o.removeFromParent(); n = from - 1; calm = -1; if (coming && coming.lineup.length < planFor(from).lineup.length) coming = null; /* the title has measured this machine since */ $('feed').replaceChildren(); $('play').textContent = 'Getting ready'; try { await next(start); } catch (e) { $('play').textContent = 'Try again'; throw e; } me.fall = me.aim = 0; go('play'); hud(); if (!query.has('test') && (document.hidden || !document.hasFocus())) pause(); else lock();
}
const taughtReset = () => { if (score.kills) return; taught.clear(); };
let coming: Wave | null = null;
const planFor = (k: number) => wave(k, room(), seed, KINDS);
async function next(where: { x: number; y: number }) {
  n++; plan = coming?.n === n ? coming : planFor(n); coming = null; try { await build(plan, false, where); } catch { n--; throw Error('The connection dropped. Trying again when it is back'); } calm = -1; began = clock; lightsAt = clock; left = plan.total; for (const id of plan.lineup) met.add(id);
  const fresh = plan.fresh.filter((id) => plan.lineup.includes(id)).map(nameOf); banner(`Wave ${n}`, fresh.length ? fresh.join(', ') : 'All of them know the way by now', 4.2); noise.horn(); hud(); { const soon = [...new Set(planFor(n + 1).lineup)]; for (const id of soon) fetchRig(id).catch(() => {}); post({ fetch: soon }); }
}
function clear() {
  calm = 0; coming = planFor(n + 1); void prepare(coming).catch(() => {}); const best = Math.max(Number(localStorage.getItem('deadweight-best') ?? 0), n); localStorage.setItem('deadweight-best', String(best)); const was = ARMS.filter((a) => a.from === n + 1);
  ARMS.forEach((a, i) => { if (n + 1 >= a.from) me.rest[i] = Math.min(a.max, me.rest[i] + (a.from === n + 1 ? a.start : Math.round(a.perWave * coming!.total))); }); me.bombs = Math.min(6, me.bombs + 3); banner(`Wave ${n} held`, was.length ? `You have a ${was[0].name.toLowerCase()} now` : 'More ammunition, three more grenades', 4); hud();
}
function die() { me.hp = 0; go('over'); me.fall = 0.001; document.exitPointerLock?.(); noise.hurt(true); noise.dread(0); setTimeout(tally, 900); $('over').style.visibility = 'hidden'; }
function tally() {
  $('over').style.visibility = ''; $('over').querySelector('h2')!.textContent = `Wave ${n}`; $('over-line').textContent = score.ups ? `They went down ${score.downs} ${score.downs === 1 ? 'time' : 'times'} and got back up ${score.ups} ${score.ups === 1 ? 'time' : 'times'}, and nobody showed them how.` : 'They only had to learn to walk once.';
  const rows: [string, string][] = [['Put down for good', String(score.kills)], ['Head shots', String(score.heads)], ['Shots on target', score.shots ? `${Math.round((100 * score.hits) / score.shots)}%` : '0%'], ['Zombies met', `${met.size} of 26`], ['Best wave held', localStorage.getItem('deadweight-best') ?? '0']];
  $('tally').replaceChildren(...rows.map(([a, b]) => { const r = document.createElement('tr'); for (const t of [a, b]) { const d = document.createElement('td'); d.textContent = t; r.append(d); } return r; })); $('again').textContent = `Try wave ${n} again`; $('fresh').hidden = n === 1; $('again').focus();
}
async function title() {
  go(state === 'load' ? 'load' : 'title'); const cast = ['runner', 'bride', 'riot_officer', 'stilt_legs', 'chef', 'nurse'].slice(0, low ? 5 : 6); toLoad = cast.length + 3; gone = []; for (const b of yard.barrels) b.visible = true; fx.clear(); calm = -1; n = 0;
  await build({ n: 2, lineup: cast, fresh: [], total: cast.length, cap: cast.length, pace: 1, runs: 0 }, true, { x: start.x, y: -2 });
  asked++; post({ play: { gen, steps: 2, skip: 1150, input: { vx: 0, vy: 0, run: false, yaw: 0 }, shots: [], blasts: [], barrels: [], safe: true } }); titleT = 0; go('title'); if (!coming) { coming = wave(Math.max(1, Number(query.get('wave')) || 1), room(), seed, KINDS); const c = coming; void prepare(c).catch(() => {}); } const p = $<HTMLButtonElement>('play'); p.disabled = coarse; p.textContent = coarse ? 'Needs a mouse and keyboard' : 'Play'; const b = Number(localStorage.getItem('deadweight-best') ?? 0); $('best').textContent = b ? `Best wave held: ${b}` : 'Headphones help';
}
let titleT = 0, star = -1; const look = new V(8, 1, 0), stand = new V(1, 1.6, 2);

// ---------- input ----------
const lock = () => { try { void Promise.resolve(renderer.domElement.requestPointerLock()).catch(() => {}); } catch { /* some frames may not take the pointer: the mouse still turns the head */ } };
const pause = () => { if (state !== 'play') return; go('pause'); noise.hush(true); document.exitPointerLock?.(); }, resume = () => { if (state !== 'pause') return; noise.hush(false); go('play'); lock(); };
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && state === 'play') pause(); });
addEventListener('blur', () => { if (!query.has('test')) pause(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (!query.has('test')) pause(); noise.hush(true); } else if (state !== 'pause') noise.hush(false); });
const turn = (dx: number, dy: number, k: number) => { const s = k * (1 - 0.5 * me.aim); me.yaw -= dx * s; me.pitch = clamp(me.pitch - dy * s, -1.45, 1.45); hands.look(dx, dy); };
addEventListener('mousemove', (e) => { if (state === 'play' && Math.abs(e.movementX) < 400) turn(e.movementX, e.movementY, 0.0021); });
addEventListener('mousedown', (e) => { if (state !== 'play') return; if (!document.pointerLockElement) lock(); if (e.button === 0) firing = fired = true; if (e.button === 2) { aiming = true; taught.add('aim'); } });
addEventListener('mouseup', (e) => { if (e.button === 0) firing = false; if (e.button === 2) aiming = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (state === 'play' && Math.abs(e.deltaY) > 4 && clock > wheelAt) { wheelAt = clock + 0.25; taught.add('gun'); nextGun(Math.sign(e.deltaY)); } }, { passive: true }); let wheelAt = 0;
const ray3 = () => { xray = !xray; taught.add('ray'); body.classList.toggle('xray', xray); for (const r of rigs) r?.setXray(xray); };
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey) return; if (state === 'pause' && (e.code === 'KeyP' || e.code === 'Escape')) { resume(); return; } if (state !== 'play') return; keys.add(e.code); if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault(); if (e.repeat) return;
  if (e.code === 'KeyR') reload(); if (e.code === 'Space') leap(); if (e.code === 'KeyF' || e.code === 'KeyE') shove(); if (e.code === 'KeyG') { taught.add('gun'); toss(); } if (e.code === 'KeyQ') nextGun(1); if (e.code === 'KeyX') ray3(); if (e.code === 'KeyM') mute(); if (e.code === 'KeyP' || e.code === 'Escape') pause(); const d = /^Digit([1-3])$/.exec(e.code); if (d) { taught.add('gun'); take(Number(d[1]) - 1); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
const mute = () => { noise.mute(!noise.muted); $('mute').textContent = noise.muted ? 'Sound on' : 'Sound off'; };
const list: [string, string][] = [['WASD', 'walk'], ['Shift', 'run'], ['Space', 'jump'], ['Mouse', 'fire, right button aims'], ['F', 'shove'], ['G', 'grenade'], ['R', 'reload'], ['1 2 3', 'guns'], ['X', 'X-ray'], ['M', 'sound']];
for (const k of document.querySelectorAll('.keys')) k.replaceChildren(...list.map(([a, b]) => { const d = document.createElement('div'), t = document.createElement('dt'), s = document.createElement('dd'); t.textContent = a; s.textContent = b; d.append(t, s); return d; }));
let busy = false; const once = (f: () => Promise<void>) => async () => { if (busy) return; busy = true; try { await f(); } catch (e) { fail(String((e as Error).message ?? e)); } finally { busy = false; } };
let wanted = false; const first = once(() => begin(Math.max(1, Number(query.get('wave')) || 1))); $('play').onclick = () => { if (busy) wanted = true; else void first(); }; $('again').onclick = once(() => begin(n)); $('fresh').onclick = once(() => begin(1)); $('resume').onclick = resume; $('mute').onclick = mute; $('quit').onclick = once(async () => { noise.hush(false); noise.dread(0); $('hint').classList.remove('on'); const p = $<HTMLButtonElement>('play'); p.disabled = true; p.textContent = 'Loading'; await title(); });

// ---------- each picture ----------
let before = performance.now(), slow = 0, groanAt = 0, frameMs = 16, lastZ = 0, fallV = 0; const euler = new T.Euler(0, 0, 0, 'YXZ');
/** A softer picture if that makes it smoother. If it does not, the display or the browser sets the pace: go back to sharp and leave it. */
let trial = { t: 0, ms: 0, from: 1 }, settled = false;
function adapt(dt: number) {
  if (state !== 'play' || settled) return;
  if (trial.t > 0) { trial.t -= dt; if (trial.t <= 0 && frameMs > trial.ms * 0.9) { scale = trial.from; settled = true; size(); } return; }
  slow = frameMs > 21 ? slow + dt : Math.max(0, slow - dt); if (slow > 2 && scale > 0.5) { trial = { t: 2.5, ms: frameMs, from: scale }; scale = Math.max(0.5, scale * 0.8); slow = 0; size(); }
}
function frame(t: number) {
  requestAnimationFrame(frame); const t0 = performance.now(), raw = (t - before) / 1000; before = t; if (raw <= 0) return; const dt = Math.min(raw, 0.1); frameMs += (Math.min(raw * 1000, 50) - frameMs) * 0.04; if (state === 'pause') return;
  const pace = state === 'over' ? 0.45 : 1; clock += dt; simulate(dt * pace); pose(dt * pace); roll(dt);
  if (state === 'play') {
    if ((firing && ARMS[me.gun].auto) || fired) { if (clock >= me.fireAt && !hands.busy) { fire(); fired = false; } else if (!firing) fired = false; }
    if (me.loading && clock >= me.loadAt) { const a = ARMS[me.gun], take = Math.min(a.mag - me.mags[me.gun], me.rest[me.gun]); me.mags[me.gun] += take; me.rest[me.gun] -= take; me.loading = false; hud(); }
    if (clock - me.hurtAt > 5 && me.hp < 100) { const was = Math.ceil(me.hp); me.hp = Math.min(100, me.hp + 7 * dt); if (Math.ceil(me.hp) !== was) hud(); } if (me.grips === 0 && taught.has('shove')) taught.add('held');
    if (calm < 0 && now && left === 0 && !building && frames.length) clear(); else if (calm >= 0) { calm += dt; if (calm > 6 && !building && !busy) { void once(async () => { try { await next({ x: me.x, y: me.y }); } catch (e) { calm = 2; throw e; } })(); } }
    const say = calm >= 0 ? 'clear' : `${left} left`; if ($('wave-left').textContent !== say) hud();
  }
  closest = 99; if (now && bind) bind.slots.forEach((s, i) => { if (now!.state[i] === 1) closest = Math.min(closest, Math.hypot(P[3 * s.bodies[0][1]] - me.x, P[3 * s.bodies[0][1] + 1] - me.y)); });
  if (now && bind && clock > groanAt) { groanAt = clock + 0.35 + Math.random() * 1.1; const live = bind.slots.map((_, i) => i).filter((i) => now!.state[i] === 1); if (live.length) { const i = live[Math.floor(Math.random() * live.length)], j = 3 * bind.slots[i].bodies[0][1]; noise.groan(pan(P[j], P[j + 1]), near(P[j], P[j + 1]) + 0.06, bind.slots[i].mass, 'idle'); } noise.dread(state === 'play' ? clamp(1.2 - closest / 14, 0, 1) : 0); }

  // the camera
  me.aim += ((aiming && !me.loading ? 1 : 0) - me.aim) * (1 - Math.exp(-dt * 13)); me.kick *= Math.exp(-dt * 7); me.bloom *= Math.exp(-dt * 6); me.shake *= Math.exp(-dt * 6);
  if (state === 'play' || state === 'over') {
    const drop = (me.z - lastZ) / Math.max(dt, 0.004); if (fallV < -2 && drop > -0.6) { me.dip = Math.min(-fallV * 0.03, 0.2); noise.mine(true); noise.mine(true); } fallV = drop; lastZ = me.z; me.dip *= Math.exp(-dt * 8); const s = me.stride; me.stride += (Math.abs(drop) > 1.2 ? 0 : 1) * me.speed * dt * 2.3; if (Math.floor(s / Math.PI) !== Math.floor(me.stride / Math.PI) && me.speed > 0.6) noise.mine(me.speed > 3.2); me.lift += (Math.max(Math.max(rubble(me.x, me.y), hill(me.x)) - me.z, 0) - me.lift) * (1 - Math.exp(-dt * 9)); const go = Math.min(me.speed / 3, 1) * (1 - 0.7 * me.aim); if (state === 'over' && !building) me.fall = Math.min(1, me.fall + dt * 1.5); const fell = me.fall * me.fall * (3 - 2 * me.fall);
    camera.position.copy(at(me.x, me.y, me.z + me.lift - me.dip + 1.62 - 1.25 * fell + 0.022 * go * Math.abs(Math.cos(me.stride)))); const sh = me.shake * 0.02, w = clock * 31;
    euler.set(me.pitch + me.kick + sh * Math.sin(w) + 0.25 * fell, me.yaw - Math.PI / 2 + sh * Math.sin(w * 1.3 + 1), 0.7 * sh * Math.sin(w * 0.9) + 0.004 * go * Math.sin(me.stride) + 0.5 * fell, 'YXZ'); camera.quaternion.setFromEuler(euler); camera.fov = 68 - 34 * me.aim; camera.updateProjectionMatrix();
  } else if (now && bind) { // the title: walk backwards in front of them
    titleT += dt; let pick = -1, best = -Infinity; bind.slots.forEach((s, i) => { if (now!.state[i] !== 1 || P[3 * s.bodies[0][1]] > HX) return; const j = 3 * s.bodies[0][1]; let behind = 0; bind!.slots.forEach((o, k) => { const q = 3 * o.bodies[0][1], dx = P[q] - P[j], dy = P[q + 1] - P[j + 1]; if (k !== i && now!.state[k] === 1 && dx > -0.5 && dx < 7 && Math.abs(dy) < 2.2 + dx * 0.4) behind++; }); const worth = behind + Number(now!.up[i]) * 1.5 + (i === star ? 1.8 : 0) - Math.abs(P[j + 1]) * 0.1; if (worth > best) { best = worth; pick = i; } });
    if (pick >= 0) star = pick; const j = 3 * bind.slots[Math.max(star, 0)].bodies[0][1], c = at(P[j], P[j + 1]), wide = innerWidth > innerHeight, goal = new V(Math.max(c.x - 3.1, -HX + 2), 0, clamp(c.z + 0.5 + 0.7 * Math.sin(titleT * 0.17), -8, 8)); for (const o of [...boxes, ...barrels.map((b) => ({ x: b.x, y: b.y, w: 0.6, d: 0.6, kind: 'drum' }))]) { if (o.kind === 'wall') continue; const ox = goal.x - o.x, oz = goal.z + o.y, gx = o.w / 2 + 0.9 - Math.abs(ox), gz = o.d / 2 + 0.9 - Math.abs(oz); if (gx > 0 && gz > 0) goal.z += (oz < 0 ? -1 : 1) * gz; }
    goal.y = hill(goal.x) + 1.35; const aimAt = c.clone().add(new V(0, hill(c.x) + (wide ? 0.98 : 0.2), wide ? -1.55 : 0)), q = titleT < 0.1 ? 1 : 1 - Math.exp(-dt * 0.8); stand.lerp(goal, q); look.lerp(aimAt, q); camera.position.copy(stand); camera.fov = wide ? 44 : 62; camera.updateProjectionMatrix(); camera.lookAt(look);
    if (state === 'title' && !busy && (titleT > 75 || c.x < -11.5)) void once(title)().then(() => { if (wanted) { wanted = false; void first(); } });
  }
  const red = state === 'play' ? clamp((40 - me.hp) / 55, 0, 0.7) + clamp(0.6 - (clock - me.hurtAt) * 1.1, 0, 0.6) : state === 'over' ? 0.9 : 0; $('hit').style.opacity = red.toFixed(3); $('cross').style.setProperty('--gap', `${(5 + 900 * (ARMS[me.gun].spread * 0.45 + me.bloom) * (1 - 0.6 * me.aim)).toFixed(1)}px`);
  const lit = state === 'play' ? clock - lightsAt : 9, power = lit < 1.15 ? 0.05 : lit < 1.25 ? 0.8 : lit < 1.4 ? 0.12 : lit < 1.5 ? 1 : lit < 1.62 ? 0.3 : 1; renderer.toneMappingExposure = EXPOSURE * power; yard.mains(power); // the floodlights fail as a wave gathers
  if (calm > 5.4) renderer.toneMappingExposure = EXPOSURE * Math.max(0.05, 1 - (calm - 5.4) * 2.4);
  yard.frame(clock, camera.position, dt); const h = (innerHeight * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360)); fx.frame(dt, h); hands.frame(dt, me.stride, state === 'play' ? Math.min(me.speed / 4, 1) : 0, clamp(1 - (clock - me.hurtAt) * 3, 0, 1), innerWidth / innerHeight, me.aim);
  renderer.clear(); renderer.render(scene, camera); if (state === 'play') { renderer.clearDepth(); renderer.render(hands.scene, hands.camera); }
  if (Math.floor(clock * 4) !== Math.floor((clock - dt) * 4)) hint();
adapt(dt);
  if (now && bind) { let live = 0; for (const k of now.state) live += Number(k > 0); if (live > 4) { const e = Math.max(now.cost - 0.5, 0.2) / live; each += (e - each) * (each ? Math.min(dt * 0.4, 1) : 1); } }
  work += (performance.now() - t0 - work) * 0.03; if (state === 'play' && work > 12 && calm < 0 && drawn > 12 && clock - began > 6) { drawn = Math.max(12, Math.min(drawn, bind!.slots.length) * 0.8 | 0); work = 8; } // the next wave is smaller on a page that cannot keep up
}
if (query.has('test')) Object.assign(window, { dw: { me, score, keys, get state() { return state; }, get n() { return n; }, get left() { return left; }, get now() { return now; }, get bind() { return bind; }, get P() { return P; }, get ms() { return frameMs; }, get scale() { return scale; }, get seats() { return room(); }, get each() { return each; }, get work() { return work; }, get stock() { return made.size; }, get closest() { return closest; }, rigs: () => rigs, ghosts: () => { let n = 0; scene.traverse((o) => { if ((o as T.SkinnedMesh).isSkinnedMesh) { let v = true; for (let q: T.Object3D | null = o; q; q = q.parent) v &&= q.visible; if (v && !rigs.some((r, i) => r && now?.state[i] && r.skin.root.getObjectById(o.id))) n++; } }); return n; }, ray, phys, camera, scene, renderer, trigger: (on: boolean) => { firing = on; if (on) fired = true; }, aim: (on: boolean) => { aiming = on; }, shove, leap, toss, take, reload, ray3, hurt, calm: () => calm, asked: () => asked, kill: (i: number) => { const c = bind!.slots[i].bodies.find((b) => b[0] === 'chest')![1]; shots.push({ slot: i, body: c, p: [P[3 * c], P[3 * c + 1], P[3 * c + 2]], d: [1, 0, 0], impulse: 1, damage: 5000 }); }, lit, yard } });
hud(); requestAnimationFrame(frame); void document.fonts?.load('800 100px "Big Shoulders Stencil"');
Promise.all([physics.then(tick), title()]).catch((e) => fail(String((e as Error).message ?? e)));
