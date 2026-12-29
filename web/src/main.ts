// Zombie Lab browser client: first-person player, one MuJoCo world, learned motor controller.
// Physics owns every body position. This file only reads state for rendering and writes
// (a) motor targets from the policy and (b) the player's capped drive force.
import loadMujoco, { type MainModule } from '@mujoco/mujoco';
import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import * as THREE from 'three';
import { Terrain } from './terrain.ts';
import { Sim, type ControllerSpec } from './sim.ts';
import { Policy, type PolicyBundle } from './policy.ts';
import { Skin, type RestPose } from './skin.ts';
import { SpeedRequest, TRAIT_PARAMS, Traits, mountTraits } from './traits.ts';
import { TEST_BODY, bodiesOf, controllerFor, describe, nameOf, remarkOf, roster, type Manifest } from './roster.ts';
import { Coach, HEAVY, HUGE } from './coach.ts';
import { Autopilot, PATIENCE } from './autopilot.ts';
import { LOOKS, Look, type LookName, type Room } from './look.ts';
import { HeadSpring, PlayerFigure } from './feel.ts';
import { Sound } from './sound.ts';
import { Recorder } from './record.ts';

declare const __BUILD_ID__: string; // vite.config.ts: build time and a hash of the source
const BUILD = __BUILD_ID__;

const $ = (id: string) => document.getElementById(id)!;
const params = new URLSearchParams(location.search);
const WATCH = params.has('watch'); // spectator view: outside camera, autopilot player pressing the normal keys, reloads on a new bundle
const AUTO = params.has('auto') || WATCH; // run without pointer lock (automated checks)
const START_YAW = Math.PI, START_PITCH = -0.1; // facing the zombie, looking a little down, which puts a standing one in the middle of the frame
const FOV = 55; // vertical, degrees
/** How far in front of the zombie the player starts, m: about six seconds of its own walking, with room for a run-up. A crawler is slower than it is asked to be, and starts close. */
const startDistance = (pace: number, crawler: boolean) => (crawler ? 1.8 : Math.min(Math.max(1 + 6 * pace, 3.4), 6));

/** A physics world for one body with the controller that drives it, before it is drawn. `stale`: the body file changed after the controller was trained on it. */
interface Loaded { ground: Terrain | null; sim: Sim; body: string | null; policy: Policy | null; stale: boolean }
type Loader = (body: string | null, policy: string | null) => Promise<Loaded>;

/** Loads bodies and controllers, and checks that they fit each other. A controller is fetched and tested once. */
function loader(mj: MainModule, spec: ControllerSpec): Loader {
  const known = new Map<string, Promise<Policy>>();
  const fetchPolicy = async (id: string) => {
    const res = await fetch(`lab/policies/${id}.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`There is no controller called ${id}`);
    const p = new Policy((await res.json()) as PolicyBundle), err = p.selfTest();
    if (!(err < 1e-3)) throw new Error(`Controller ${id} failed its self-test (error ${err})`);
    return p;
  };
  const getPolicy = (id: string) => { let p = known.get(id); if (!p) { p = fetchPolicy(id); known.set(id, p); p.catch(() => known.delete(id)); } return p; };
  return async (body, pid) => {
    const name = body ?? 'mannequin';
    const [policy, xml] = await Promise.all([pid ? getPolicy(pid) : null, fetch(body ? `lab/bodies/${body}.xml` : 'lab/lab.xml', { cache: 'no-store' }).then(async (res) => { const t = await res.text(); if (!res.ok || !t.includes('<mujoco')) throw new Error(`There is no physics body called ${name}`); return t; })]);
    const ground = Terrain.from(params), sim = new Sim(mj, ground ? ground.into(xml) : xml, spec, policy?.simOptions);
    ground?.attach(sim);
    if (!policy) return { ground, sim, body, policy, stale: false };
    const b = policy.bundle;
    if (b.spec_version !== spec.spec_version || b.obs_dim !== sim.obsDim || b.act_dim !== sim.nAct) {
      sim.dispose();
      throw new Error(`Controller ${b.policy_id} does not match the ${name} physics body`);
    }
    const trained = b.meta?.model_sha256 as string | Record<string, string> | undefined;
    const want = typeof trained === 'string' ? trained : trained?.[body ?? TEST_BODY];
    let stale = false;
    if (want && crypto.subtle) { // not available over plain http from another machine
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(xml)));
      stale = Array.from(hash, (x) => x.toString(16).padStart(2, '0')).join('') !== want;
    }
    return { ground, sim, body, policy, stale };
  };
}

async function boot() {
  const [mj, spec, manifest] = await Promise.all([
    loadMujoco({ locateFile: (f: string) => (f.endsWith('.wasm') ? wasmUrl : f) }),
    fetch('lab/controller_spec.json').then((r) => r.json() as Promise<ControllerSpec>),
    fetch('lab/manifest.json', { cache: 'no-store' }).then((r) => r.json() as Promise<Manifest>),
  ]);
  const load = loader(mj, spec), want = whom(manifest, params.get('zombie') ?? params.get('body'), params.get('policy'));
  return { first: await load(want.body, want.policy), want, load, spec, manifest };
}

/** Which body, skin and controller a request means. The zombie decides; a controller named as well is used if it can drive it. */
interface Whom { zombie: string; body: string | null; rig: string | null; policy: string | null; remark: string }
function whom(m: Manifest, zombie: string | null, policy?: string | null): Whom {
  const known = m.policies ?? [], rigs = m.rigs ?? [], all = roster(m), bare = zombie === 'none' ? null : zombie;
  const asked = known.find((p) => p.id === policy), usual = known.find((p) => p.id === m.current) ?? known[0];
  let remark = policy && policy !== 'none' && !asked ? `There is no controller called ${policy}.` : '';
  let id = bare && (all.some((z) => z.id === bare) || rigs.includes(bare)) ? bare : null;
  if (bare && !id) remark = `There is no zombie called ${bare}.`;
  const skinFor = (name: string) => (rigs.includes(name) ? name : rigs.includes('office_worker') ? 'office_worker' : rigs[0] ?? null);
  if (policy === 'none') { id ??= TEST_BODY; return { zombie: id, body: id === TEST_BODY ? null : id, rig: skinFor(id), policy: null, remark: 'No controller: a limp body, motors holding the rest pose.' }; }
  if (asked) { // an old controller moves the test body, dressed as whoever was asked for
    const b = bodiesOf(asked), body = id && b.includes(id) ? id : b[0];
    return { zombie: body, body: body === TEST_BODY ? null : body, rig: skinFor(body === TEST_BODY && id ? id : body), policy: asked.id, remark };
  }
  id ??= usual ? bodiesOf(usual)[0] : TEST_BODY;
  const c = controllerFor(id, m);
  if (c) return { zombie: id, body: id === TEST_BODY ? null : id, rig: skinFor(id), policy: c.id, remark };
  return { zombie: TEST_BODY, body: null, rig: skinFor(id), policy: controllerFor(TEST_BODY, m)?.id ?? null, remark: remark || `No controller drives ${nameOf(id)} yet: this is the test body in its skin.` };
}

boot().then(run).catch((e) => {
  console.error(e);
  $('gate-msg').textContent = String(e?.message ?? e);
  $('gate-msg').className = 'err';
  if (location.search) {
    const a = document.createElement('a');
    a.href = location.pathname;
    a.textContent = 'Load the default zombie instead';
    $('gate-go').replaceChildren(a);
  }
});

function run({ first, want, load, spec, manifest }: Awaited<ReturnType<typeof boot>>) {

  // ---------- scene (physics frame is Z-up; one rotated root converts to three's Y-up) ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.06, 120);
  camera.rotation.order = 'YXZ';
  const kept = settings();
  const wantLook = params.get('look') ?? kept.look;
  const look = new Look(renderer, scene, wantLook === 'clean' ? 'clean' : 'film');
  const figure = new PlayerFigure();
  scene.add(figure.root);
  const world = new THREE.Group(); // children use MuJoCo coordinates directly
  world.rotation.x = -Math.PI / 2;
  scene.add(world);

  /** One physics world and everything drawn from it. Swapped as a whole when another zombie brings its own body. */
  interface Stage extends Loaded {
    group: THREE.Group; bodies: THREE.Group[]; mannequin: THREE.Mesh[]; playerMesh: THREE.Mesh | null;
    capsules: { body: number; a: THREE.Vector3; b: THREE.Vector3; r: number }[];
    headBody: number; bodyByName: (name: string) => THREE.Group | null; rest: RestPose; skin: Skin | null; rig: string | null; room: Room;
  }

  function buildStage(loaded: Loaded): Stage {
    const { sim } = loaded, m = sim.model, group = new THREE.Group(), names = new Map<string, number>();
    const bodies: THREE.Group[] = [], mannequin: THREE.Mesh[] = [], capsules: Stage['capsules'] = [];
    let playerMesh: THREE.Mesh | null = null;
    const room = look.room();
    for (let b = 0; b < m.nbody; b++) { const g = new THREE.Group(); group.add(g); bodies.push(g); names.set(sim.mj.mj_id2name(m, 1, b), b); }
    const gtype = m.geom_type as Int32Array, gsize = m.geom_size as Float64Array, gpos = m.geom_pos as Float64Array;
    const gquat = m.geom_quat as Float64Array, grgba = m.geom_rgba as Float32Array;
    for (let i = 0; i < m.ngeom; i++) {
      const s = [gsize[3 * i], gsize[3 * i + 1], gsize[3 * i + 2]];
      let geo: THREE.BufferGeometry;
      switch (gtype[i]) {
        case 0: geo = new THREE.PlaneGeometry(24, 24); break;
        case 2: geo = new THREE.SphereGeometry(s[0], 24, 16); break;
        case 3: geo = new THREE.CapsuleGeometry(s[0], 2 * s[1], 8, 20).rotateX(Math.PI / 2); break;
        case 5: geo = new THREE.CylinderGeometry(s[0], s[0], 2 * s[1], 28).rotateX(Math.PI / 2); break;
        case 6: geo = new THREE.BoxGeometry(2 * s[0], 2 * s[1], 2 * s[2]); break;
        default: throw new Error(`geom type ${gtype[i]} has no renderer`);
      }
      const body = sim.geomBody[i];
      const isFloor = gtype[i] === 0, isWall = body === 0 && !isFloor;
      const mat = isFloor ? room.floor : isWall ? room.wall() : new THREE.MeshStandardMaterial({ color: new THREE.Color(grgba[4 * i], grgba[4 * i + 1], grgba[4 * i + 2]), roughness: 0.8, metalness: 0 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(gpos[3 * i], gpos[3 * i + 1], gpos[3 * i + 2]);
      mesh.quaternion.set(gquat[4 * i + 1], gquat[4 * i + 2], gquat[4 * i + 3], gquat[4 * i]);
      mesh.receiveShadow = true;
      mesh.castShadow = body !== 0;
      if (body === sim.playerBody) { playerMesh = mesh; mesh.visible = false; }
      if (sim.bodyRoot[body] === sim.pelvis) {
        mannequin.push(mesh);
        // for the contact shading: the axis of the capsule in its body, and its radius
        const half = gtype[i] === 3 ? s[1] : 0, axis = new THREE.Vector3(0, 0, half).applyQuaternion(mesh.quaternion);
        if (gtype[i] === 2 || gtype[i] === 3) capsules.push({ body, a: mesh.position.clone().sub(axis), b: mesh.position.clone().add(axis), r: s[0] });
      }
      bodies[body].add(mesh);
    }
    // Rest pose of the physics body, captured once before any stepping. Not where it starts: the legless zombie starts on its belly.
    sim.restPose(6, 0);
    sim.mj.mj_kinematics(sim.model, sim.data);
    const restX = Float64Array.from(sim.data.xpos as Float64Array), restQ = Float64Array.from(sim.data.xquat as Float64Array);
    const ball = sim.mj.mj_name2id(m, 5, 'head'), three = (x: Float64Array, i: number) => [x[3 * i], x[3 * i + 2], -x[3 * i + 1]] as const; // 5: a geom; physics (x, y, z) -> three (x, z, -y)
    const rest: RestPose = {
      pos: (name) => { const i = names.get(name); return i === undefined ? null : new THREE.Vector3(restX[3 * i], restX[3 * i + 2], -restX[3 * i + 1]); },
      quat: (name) => { const i = names.get(name); return i === undefined ? null : new THREE.Quaternion(restQ[4 * i + 1], restQ[4 * i + 2], restQ[4 * i + 3], restQ[4 * i]); },
      skull: ball < 0 ? null : { at: new THREE.Vector3(...three(sim.data.geom_xpos as Float64Array, ball)), r: gsize[3 * ball] },
    };
    return { ...loaded, room, group, bodies, mannequin, playerMesh, capsules, headBody: names.get('head') ?? sim.pelvis, rest, bodyByName: (name) => bodies[names.get(name) ?? -1] ?? null, skin: null, rig: null };
  }
  function freeStage(s: Stage) {
    world.remove(s.group); s.room.drop();
    s.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); // the floor textures belong to the look and stay
    if (s.skin) { scene.remove(s.skin.root); s.skin.dispose(); }
    s.sim.dispose();
  }

  let stage = buildStage(first), sim = stage.sim, nbody = sim.model.nbody;
  world.add(stage.group);

  // ---------- which zombie ----------
  // Each zombie is its own physics body with its skin placed 1:1 and the controller that drives it. Only the first test body has
  // no skin of its own and borrows one, scaled. ?zombie=<name> picks one, ?zombie=none shows the bare physics body, ?policy=
  // names a controller other than the usual one. M toggles the skin, N goes to the next zombie.
  const people = roster(manifest), rigs = manifest.rigs ?? [];
  let policy = first.policy; // the controller of the zombie on stage
  let skinOn = params.get('zombie') !== 'none';
  let zombie = want.zombie, rigWanted = want.rig;
  const showSkin = () => {
    const on = !!stage.skin && skinOn;
    if (stage.skin) stage.skin.root.visible = on;
    for (const g of stage.mannequin) g.visible = ready && !on;
    showPlayer();
  };
  let ready = false; // the first zombie is dressed; before that nothing moves and no one can enter
  /** From outside the player is a plain figure, or with the skin off the physics cylinder. In first person only the figure's shadow is there. */
  const showPlayer = () => {
    const bare = outsideCam && !skinOn;
    if (stage.playerMesh) stage.playerMesh.visible = bare;
    figure.root.visible = !bare; figure.show(outsideCam);
  };
  let coming = zombie; // the newest choice, which may still be loading
  let ticket = 0; // only the newest choice may land, whatever order the downloads finish in
  async function put(to: Whom) {
    const mine = ++ticket;
    let next = stage, skin: Skin | null = null, note = to.remark;
    const swap = to.body !== stage.body || to.policy !== (policy?.id ?? null);
    coming = to.zombie;
    try {
      if (swap) {
        const loaded = await load(to.body, to.policy);
        if (mine !== ticket) { loaded.sim.dispose(); return; }
        next = buildStage(loaded);
      }
      if (to.rig) {
        try { skin = await Skin.load(`lab/zombies/${to.rig}.glb`, next.bodyByName, world.quaternion, next.rest, to.rig === next.body); }
        catch (e) { console.error(e); note = `Its skin did not load (${(e as Error).message}); this is the physics body`; }
      }
    } catch (e) {
      console.error(e);
      if (mine === ticket) { coming = zombie; toast(String((e as Error)?.message ?? e), 6); syncPanel(); }
      return;
    }
    if (mine !== ticket) { skin?.dispose(); if (swap) freeStage(next); return; }
    zombie = to.zombie; rigWanted = to.rig;
    if (swap) install(next);
    else if (stage.skin) { scene.remove(stage.skin.root); stage.skin.dispose(); }
    stage.skin = skin; stage.rig = skin ? to.rig : null;
    if (skin) { look.dressSkin(skin.root); scene.add(skin.root); }
    $('status').textContent = note || idleStatus();
    showSkin(); syncPanel();
  }
  /** Put another physics body in the world, from a fresh start. */
  function install(next: Stage) {
    const old = stage;
    stage = next; sim = next.sim; nbody = sim.model.nbody; policy = next.policy;
    world.add(next.group);
    sizeBuffers();
    traits = traitsFor(policy); traits?.fit(sim, next.body); traits?.apply(sim); mountPanelTraits();
    freeStage(old);
    reset(`body ${next.body ?? 'mannequin'}`);
    note('body', { body: next.body ?? TEST_BODY, policy: policy?.id ?? null, touch: sim.touchNames });
  }
  const nextZombie = () => { const ids = people.map((z) => z.id).filter((id) => id !== TEST_BODY); if (ids.length) pickZombie(ids[(ids.indexOf(coming) + 1) % ids.length]); };
  /** Another zombie, with its own controller unless one is named. Each is its own individual, so the numbers in the address change with it. */
  const pickZombie = async (name: string, pid?: string | null) => {
    const to = whom(manifest, name, pid);
    toast(`${nameOf(to.zombie)} …`, 20);
    await put(to);
    if (zombie !== to.zombie || (policy?.id ?? null) !== to.policy) return;
    toast(nameOf(zombie), 2);
    const usual = to.policy === controllerFor(to.zombie, manifest)?.id;
    link({ zombie: zombie === TEST_BODY && to.rig ? to.rig : zombie, policy: usual && zombie !== TEST_BODY ? null : to.policy ?? 'none', body: null, ...Object.fromEntries(TRAIT_PARAMS.map((k) => [k, null])), ...traits?.query() });
  };
  const toggleSkin = () => { skinOn = !skinOn; if (skinOn && !stage.skin && rigWanted) put({ zombie, body: stage.body, rig: rigWanted, policy: policy?.id ?? null, remark: '' }); else showSkin(); };

  const queryWith = (changes: Record<string, string | null>) => {
    const q = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(changes)) { if (v === null) q.delete(k); else q.set(k, v); }
    return q.toString();
  };
  /** Keep the address bar pointing at what is on screen, so it can be copied as a link. */
  const link = (changes: Record<string, string | null>) => {
    const q = queryWith(changes);
    history.replaceState(null, '', q ? `?${q}` : location.pathname);
  };

  // ---------- this individual (obs v2) ----------
  const individuals = new Map<string, Traits>(); // per controller: what was changed by hand stays with each zombie
  const traitsFor = (p: Policy | null) => {
    if (!p?.bundle.context) return null;
    let t = individuals.get(p.id);
    if (!t) { t = new Traits(p.bundle, individuals.size ? new URLSearchParams() : params, manifest.characters); individuals.set(p.id, t); } // the numbers in the address belong to the first zombie
    return t;
  };
  let traits = traitsFor(policy);
  traits?.fit(sim, stage.body);
  const request = new SpeedRequest();
  let speedAsked = policy?.speedCmd ?? 0; // m/s, what the controller is being asked for right now

  // ---------- input ----------
  const keys = { w: false, a: false, s: false, d: false, shift: false };
  let yaw = START_YAW, pitch = START_PITCH; // physics-frame yaw: facing -X, toward the zombie at the origin
  const startAt = () => startDistance(traits?.values.speed ?? policy?.speedCmd ?? 1, sim.crawler);
  let locked = false /* a person has the controls */, debugOn = params.has('debug'), outsideCam = WATCH;
  let camMode: 'first' | 'orbit' | 'side' = WATCH ? 'orbit' : 'first', autoOn = WATCH, paused = false, timeScale = 1;
  /** Turn to the zombie, wherever it is. From outside the view turns unseen: coming back to one's own eyes would show the floor or the sky. */
  const faceIt = () => {
    const [px, py] = sim.playerXY(), [zx, zy] = sim.pelvisPos(), far = Math.hypot(zx - px, zy - py);
    yaw = Math.atan2(zy - py, zx - px); pitch = sim.crawler || stats.down ? -Math.atan2(spec.player.eye_height - 0.2, Math.max(far, 0.8)) : START_PITCH;
  };
  const setCam = (mode: typeof camMode) => { if (mode === 'first' && outsideCam) faceIt(); camMode = mode; outsideCam = mode !== 'first'; showPlayer(); note('camera', { camera: mode }); };
  const clearKeys = () => { keys.w = keys.a = keys.s = keys.d = keys.shift = false; };
  const ui = $('ui');
  /** Give the keyboard back to the game. */
  const leavePanel = () => { const a = document.activeElement; if (a instanceof HTMLElement && ui.contains(a)) a.blur(); };
  const keyMap: Record<string, keyof typeof keys> = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ShiftLeft: 'shift', ShiftRight: 'shift' };
  const setPaused = (on: boolean) => { paused = on; resume(); $('status').textContent = idleStatus(); };
  const setLook = (name: LookName) => { look.set(name); document.body.dataset.look = name; keep({ look: name }); link({ look: name === 'film' ? null : name }); note('look', { look: name }); };
  const setJolt = (on: boolean) => { head.on = on; keep({ jolt: on }); };
  const setSound = (volume: number, muted: boolean) => { sound.setLevel(volume, muted); keep({ volume, muted }); };
  const actions: Record<string, () => void> = {
    KeyR: () => reset('key'),
    KeyF: () => reset('key', true, true), // to watch it get up
    KeyC: () => setCam(camMode === 'first' ? 'orbit' : camMode === 'orbit' ? 'side' : 'first'),
    KeyP: () => setPaused(!paused),
    KeyK: () => { if (!locked) knock(); }, // the autopilot does the knocking; not while a person is playing
    KeyM: () => toggleSkin(),
    KeyN: () => nextZombie(),
    KeyL: () => setLook(look.name === 'film' ? 'clean' : 'film'),
    KeyU: () => setSound(sound.level, !sound.muted),
    KeyJ: () => setJolt(!head.on),
    KeyH: () => {
      const hidden = document.body.classList.toggle('bare'), said = 'H brings the panel back';
      $('status').textContent = hidden && !locked ? said : idleStatus(); card();
      if (hidden) setTimeout(() => { if ($('status').textContent === said) $('status').textContent = idleStatus(); }, 4000);
    },
    KeyV: () => record(),
    Backquote: () => { debugOn = !debugOn; $('debug').style.display = debugOn ? 'block' : 'none'; },
  };
  addEventListener('keydown', (e) => {
    if (e.metaKey) { clearKeys(); return; } // macOS sends no keyup for a letter released while Cmd is held: it would stay down
    const move = keyMap[e.code], action = actions[e.code];
    if (!move && !action) return; // Tab, arrows, Space, Enter: the panel may use them
    if (move !== 'shift' && ui.contains(document.activeElement)) { leavePanel(); e.preventDefault(); } // game keys win over a focused slider or list
    if (move) { if (locked || AUTO || autoOn) keys[move] = true; return; }
    if (e.repeat || e.ctrlKey || e.altKey) return;
    action();
    paint();
    const button = locked && SAYS[e.code]; // the panel is hidden while playing, so say here what the key did
    if (button) toast(`${el(button).firstChild!.textContent!.trim()}${e.code === 'KeyC' && outsideCam ? ' · C for the next' : ''}`, 1.8);
  });
  const SAYS: Record<string, string> = { KeyC: 'ui-cam', KeyL: 'ui-look', KeyM: 'ui-skin', KeyU: 'ui-mute', KeyJ: 'ui-jolt' };
  addEventListener('keyup', (e) => { if (e.code in keyMap) keys[keyMap[e.code]] = false; });
  // A control used with the mouse lets go of the keyboard; one reached with Tab keeps it until a game key is pressed.
  addEventListener('pointerup', () => { if (!(document.activeElement instanceof HTMLSelectElement)) setTimeout(leavePanel, 0); });
  addEventListener('mousemove', (e) => {
    if (!locked) return;
    yaw -= e.movementX * 0.0022;
    pitch = Math.min(Math.max(pitch - e.movementY * 0.0022, -1.45), 1.45);
    const x = (2 * e.clientX) / innerWidth - 1; edge = free ? Math.sign(x) * Math.max(0, (Math.abs(x) - 0.7) / 0.3) : 0;
  });
  // Sound may only start inside a click or a key press; every one of them is a chance to start it.
  for (const kind of ['pointerdown', 'keydown'] as const) addEventListener(kind, (e) => { if (e.isTrusted) sound.unlock(); }, { capture: true });
  const gate = $('gate');
  let askedAt = -1e9; // when the last click asked for the mouse
  const grab = () => { try { Promise.resolve(renderer.domElement.requestPointerLock()).catch(() => {}); } catch { loose(); } }; // a refusal also fires pointerlockerror; some browsers do not have it at all
  const enter = () => {
    if (!ready || locked) return;
    const t = askedAt = performance.now(); grab();
    setTimeout(() => { if (!locked && askedAt === t) loose(); }, stingy ? 600 : 3500); // some never answer
  };
  document.addEventListener('pointerlockerror', () => { // browsers refuse for about a second after Esc: the click still counts for a few seconds, so ask again
    const again = !stingy && performance.now() - askedAt < 3000;
    if (again) { setTimeout(() => { if (!locked) grab(); }, 300); $(gate.style.display === 'none' ? 'status' : 'gate-go').textContent = 'One moment …'; }
    else loose();
  });
  /** A browser that will not hand over the mouse (an embedded preview, for example): play all the same. The mouse turns the head, and keeps turning it near the edge of the picture. */
  let free = false, stingy = false, edge = 0; // stingy: it has refused for good before, so do not wait long again. edge: -1 to 1, how far into the left or right border the pointer is
  function loose() {
    if (locked || !document.hasFocus()) { if (!locked) card(); return; } // it was refused because the person is elsewhere
    free = stingy = true; edge = 0; play(true);
    toast('The browser keeps the mouse. Hold it near the edge to go on turning; Esc for the menu', 6);
  }
  const letGo = () => { if (free) { free = false; play(false); } };
  addEventListener('keydown', (e) => { if (e.code === 'Escape') letGo(); });
  addEventListener('blur', letGo); // as a browser does with a mouse it has handed over
  document.addEventListener('mouseleave', () => { edge = 0; });
  gate.addEventListener('click', enter);
  renderer.domElement.addEventListener('click', () => { if (!locked) enter(); });

  document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === renderer.domElement; if (on || !free) { free = false; if (on) { stingy = false; askedAt = -1e9; } play(on); } });
  /** A person takes the controls, or lets them go. */
  function play(on: boolean) {
    locked = on;
    if (on && autoOn && !WATCH) { autoOn = false; if (camMode === 'orbit') setCam('first'); } // taking over switches the autopilot off, so that Esc pauses
    document.body.classList.toggle('playing', locked); // nothing over the picture while playing
    gate.style.display = locked || AUTO || autoOn ? 'none' : 'flex';
    if (locked) { leavePanel(); paused = false; entered = true; if (zombie !== shown) toast(nameOf(shown = zombie), 2); } else clearKeys(); // going in means playing
    card();
    $('status').textContent = idleStatus();
    if (autoOn) setCam(locked ? 'first' : 'orbit');
    resume(); paint();
  }
  addEventListener('blur', clearKeys);
  document.addEventListener('visibilitychange', () => { clearKeys(); resume(); if (document.hidden) sound.hush(); }); // no frames while hidden, so nothing else would end a groan
  // ---------- words on the screen: the title card, what to do next, short notices. None of it is in a recording ----------
  let entered = false, shown = ''; // has been in; the zombie whose name was last shown
  function card() {
    const kg = `${sim.totalMass.toFixed(0)} kg`, met = entered && zombie === shown;
    $('gate-title').textContent = entered ? 'Paused' : 'Zombie Lab';
    $('gate-who').textContent = nameOf(zombie);
    $('gate-msg').textContent = document.body.classList.contains('bare') ? 'The panel is hidden. H brings it back.' : !policy ? 'No controller: it is limp and will not come.' : met ? ''
      : sim.crawler ? 'It drags itself after you on its belly, arm over arm. Step back and watch it come.' : sim.totalMass > HUGE ? `It comes for you, slowly. At ${kg}, one man can hardly knock it over.`
      : sim.totalMass > HEAVY ? `It comes for you. At ${kg} it takes a real run-up: hit one shoulder and keep W down.` : 'It comes for you. Run into its chest and it goes down. Give it room and it gets up again.';
    $('gate-go').textContent = !ready ? 'Dressing the zombie …' : entered ? 'Click to go on' : 'Click to start';
  }
  let toastTimer = 0;
  /** A notice at the top of the picture, for a moment. */
  function toast(text: string, seconds: number) { const e = $('toast'); e.textContent = text; e.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), seconds * 1000); }
  const coach = new Coach(kept.taught ?? false);
  let hintsOn = params.get('hints') !== '0' && (kept.hints ?? true), hintText = '', orderSeen = '', orderText = '', orderFor = 0;
  /** One line at the bottom: what a newcomer could do next, or how the attack asked for is going. */
  function hint(dt: number) {
    let text = '';
    if (locked && policy) {
      const v = sim.data.qvel as Float64Array, [px, py] = sim.playerXY(), [zx, zy] = sim.pelvisPos(), was = coach.done;
      const f = A.setFromMatrixPosition(stage.bodies[stage.headBody].matrixWorld).applyMatrix4(camera.matrixWorldInverse); // the root of its neck, from the player's eyes: x right, y up, -z ahead
      const slope = f.y / Math.max(-f.z, 0.05) / Math.tan(FOV * Math.PI / 360), away = Math.abs(f.x) > Math.hypot(f.y, f.z) || f.z > 0.5 * Math.abs(f.y); // slope: 1 at the top edge of the picture, -1 at the bottom
      text = coach.step(dt, { face: outsideCam || away ? null : slope > 0.9 ? 'above' : slope < -1.1 ? 'below' : null, touching: stats.contactActive, down: stats.down, crawler: sim.crawler, distance: Math.hypot(px - zx, py - zy), speed: Math.hypot(v[sim.pxV], v[sim.pyV]), falls: stats.falls, mass: sim.totalMass });
      if (coach.done && !was) keep({ taught: true });
      if (!hintsOn) text = '';
    } else if (autoOn && !locked) {
      const kg = `${sim.totalMass.toFixed(0)} kg`, n = bot.tries, now = `${bot.order}${n}${stats.down}`;
      if (now !== orderSeen) {
        const left = orderFor; orderSeen = now; orderFor = Infinity;
        if (bot.order === 'waiting') orderText = stats.down && !sim.crawler ? 'It is down already. The charge comes when it is on its feet' : '';
        else if (bot.order === 'on') orderText = sim.crawler || !n ? '' : `Charge ${n}${n > 1 && sim.totalMass > HUGE ? `. It weighs ${kg}: one man can hardly knock it over` : n > 1 && sim.totalMass > HEAVY ? `. It weighs ${kg} and may take several` : ''}`;
        else if (bot.order === 'done') { orderText = sim.crawler ? 'It lives on the floor, so that was only a shove' : `Down, after ${n === 1 ? 'one charge' : `${n} charges`}`; orderFor = 4; bot.order = 'none'; orderSeen = `none${n}${stats.down}`; }
        else if (bot.order === 'failed') { orderText = `${PATIENCE} charges, and it still stands: it weighs ${kg}. Try a lighter one`; orderFor = 8; bot.order = 'none'; orderSeen = `none${n}${stats.down}`; }
        else orderFor = Math.min(left, 4); // no order: the last word fades
      }
      if ((orderFor -= dt) > 0) text = orderText;
    }
    if (text !== hintText) { hintText = text; const e = $('hint'); if (text) e.innerHTML = text; e.classList.toggle('on', !!text); }
  }
  const idleStatus = () => (paused ? 'Paused · press P to go on' : autoOn && !locked && !document.body.classList.contains('bare') ? 'Autopilot: it presses the same keys as you, with the same strength. Click the picture to take over' : '');
  card();
  $('status').textContent = idleStatus();
  showPlayer();
  $('debug').style.display = debugOn ? 'block' : 'none';
  if (AUTO) gate.style.display = 'none';

  // ---------- fixed-step simulation ----------
  const dt = sim.dt;
  let prevPos: Float64Array, currPos: Float64Array, prevQuat: Float64Array, currQuat: Float64Array;
  let zero: Float32Array;
  let leftQ: Float64Array, leftV: Float64Array; // positions and velocities as the solver left them
  /** Holds the page to its rule: between two physics steps nothing but the solver has moved a body or pushed on one. */
  const audit = () => {
    const d = sim.data, q = d.qpos as Float64Array, v = d.qvel as Float64Array, push = [d.xfrc_applied as Float64Array, d.qfrc_applied as Float64Array];
    if (leftQ.some((x, i) => x !== q[i]) || leftV.some((x, i) => x !== v[i])) stats.rootWrites++;
    if (push.some((a) => a.some((x) => x !== 0))) stats.nonMotorForces++;
  };
  const leave = () => { leftQ.set(sim.data.qpos as Float64Array); leftV.set(sim.data.qvel as Float64Array); };
  function sizeBuffers() {
    leftQ = new Float64Array(sim.model.nq); leftV = new Float64Array(sim.model.nv);
    prevPos = new Float64Array(nbody * 3); currPos = new Float64Array(nbody * 3);
    prevQuat = new Float64Array(nbody * 4); currQuat = new Float64Array(nbody * 4);
    zero = new Float32Array(sim.nAct);
  }
  sizeBuffers();
  const snapshot = () => {
    mj_kin();
    [prevPos, currPos] = [currPos, prevPos]; [prevQuat, currQuat] = [currQuat, prevQuat];
    currPos.set(sim.data.xpos as Float64Array); currQuat.set(sim.data.xquat as Float64Array);
  };
  const mj_kin = () => sim.mj.mj_kinematics(sim.model, sim.data);
  const stats = {
    steps: 0, simTime: 0, wallTime: 0, hookTime: 0, missedTime: 0, resets: 0, resetLog: [] as string[], controlMs: 0, physicsMs: 0,
    pairForce: new Float64Array(3), contactActive: false, eventImpulse: [0, 0, 0], lastImpulse: [0, 0, 0], lastContactT: -1, events: 0,
    frameMs: new Float32Array(600), frameI: 0, workMs: new Float32Array(600), workI: 0,
    falls: 0, rises: 0, down: false, rootWrites: 0, nonMotorForces: 0,
  };
  // The body's own posture, by the trainer's tests: a fall is the head under half its standing height, a rise is standing again.
  const watchPosture = () => {
    const p = sim.posture();
    if (!stats.down && p.low) { stats.down = true; stats.falls++; note(sim.crawler ? 'off_belly' : 'fall'); }
    else if (stats.down && p.up) { stats.down = false; stats.rises++; note(sim.crawler ? 'on_belly' : 'rise'); }
    return p;
  };

  // ---------- presence, sound, capture ----------
  const head = new HeadSpring();
  head.on = params.has('jolt') ? params.get('jolt') !== '0' : kept.jolt ?? true;
  const sound = new Sound(kept.volume ?? 0.8, params.get('sound') === '0' || (kept.muted ?? false));
  sound.attach(sim);
  const recorder = new Recorder(renderer.domElement);
  const playerMass = (sim.model.body_mass as Float64Array)[sim.playerBody];
  /** Something worth finding again in a recording. */
  const note = (type: string, more: Record<string, unknown> = {}) => recorder.event(clock, stats.simTime, type, more);
  sound.heard = (kind, strength, part) => note(`sound_${kind}`, { strength: +strength.toFixed(2), part });
  let clock = performance.now(); // when the physics step being worked on was due, on the performance.now clock
  function record() {
    if (recorder.on) { recorder.stop(); return; }
    sound.unlock(); // the key press that got here counts as the gesture
    const now = new Date(), two = (n: number) => String(n).padStart(2, '0');
    const name = `zombie-lab_${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}_${two(now.getHours())}-${two(now.getMinutes())}-${two(now.getSeconds())}_${zombie || (stage.body ?? 'mannequin')}`;
    recorder.start(name, sound.stream, {
      build: BUILD, browser: navigator.userAgent, gpu, policy: policy?.id ?? null, body: stage.body ?? TEST_BODY, zombie, skin: skinOn ? stage.rig : null,
      traits: traits ? { ...traits.values } : null, look: look.name, fov_vertical_deg: FOV, camera: camMode, camera_jolt: head.on, time_scale: timeScale,
      physics_dt: dt, control_dt: spec.control_dt, zombie_mass_kg: sim.totalMass, player_mass_kg: playerMass, touch: sim.touchNames,
    }, (c, seconds) => {
      if (!params.has('auto') || params.has('save')) Recorder.save(c);
      toast(`Saved in your downloads folder (${seconds.toFixed(0)} s)`, 5);
      $('status').textContent = `${c.name}.${c.video.type.includes('mp4') ? 'mp4' : 'webm'}, ${(c.video.size / 1e6).toFixed(0)} MB. A file of measurements (.json) follows with your next key or click`;
      setTimeout(() => { $('status').textContent = idleStatus(); }, 8000);
      showRecording(); resizeNow = true;
    }, (why) => { $('status').textContent = why; toast(why, 6); showRecording(); });
    if (recorder.on) toast(active() ? 'Recording · V stops it' : 'Recording, but nothing moves yet. Click to play, or press K', active() ? 2 : 6);
    showRecording();
  }
  const showRecording = () => { $('rec').style.display = recorder.on ? 'block' : 'none'; paint(); };
  const trace: number[][] = [];
  let vxDes = 0, vyDes = 0, cap = spec.player.walk_force_cap;

  let subStep = 0; // physics steps into the current control interval
  function reset(why: string, turn = true, floor = false) {
    const far = startAt();
    if (floor) sim.layDown(far, 0); else sim.reset(far, 0);
    stage.ground?.lay(far);
    leave();
    if (turn) { yaw = START_YAW; pitch = sim.crawler ? -Math.atan2(spec.player.eye_height, far) : START_PITCH; }
    snapshot(); snapshot();
    head.reset(); bot.reset(); orderFor = 0; coach.restart(); sound.attach(sim); stats.down = floor && !sim.crawler;
    subStep = 0; // the controller decides on the first step of a fresh start, as in training
    request.restart();
    stats.contactActive = false; stats.pairForce.fill(0);
    stats.resets++; stats.resetLog.push(`${stats.simTime.toFixed(2)}s ${why}`);
    note('reset', { why });
    acc = 0;
  }

  let tick = [0, 0, 0], tickPeak = 0; // pair impulse and highest pair force of this control interval
  /** ago: how long before the newest step of this frame, s; negative: fast-forward, with no one listening. */
  function physicsStep(ago = -1) {
    if (subStep === 0) {
      const t0 = performance.now();
      if (stage.ground) { const [x, y] = sim.pelvisPos(); stage.ground.step(spec.control_dt, [x, y]); (sim.model.body_pos as Float64Array)[3 * sim.playerBody + 2] = sim.playerGround; }
      if (traits?.dirty) traits.apply(sim); // slider changes land between control intervals
      // Without a policy the motors hold the rest pose; the on-screen status says so.
      if (traits) speedAsked = request.next(traits.values.speed, traits.values.lurch, spec.control_dt);
      sim.setAction(policy ? sim.stir(policy.act(sim.observe(speedAsked))) : zero);
      stats.controlMs += performance.now() - t0;
      const [px, py] = sim.playerXY(), [zx, zy, zz] = sim.pelvisPos();
      trace.push([stats.simTime, px, py, zx, zy, zz, Math.hypot(px - zx, py - zy), stats.pairForce[0], stats.pairForce[1], stats.pairForce[2], sim.driveForce[0], sim.driveForce[1]]);
      if (trace.length > 6000) trace.shift();
      if (recorder.on && ago >= 0) {
        const v = sim.data.qvel as Float64Array, p = sim.posture(), T = spec.control_dt;
        recorder.row(clock, [stats.simTime, px, py, v[sim.pxV], v[sim.pyV], zx, zy, zz, p.head, Math.hypot(px - zx, py - zy), tick[0] / T, tick[1] / T, tick[2] / T, tickPeak,
          stats.eventImpulse[0], stats.eventImpulse[1], stats.eventImpulse[2], speedAsked, sound.effort, p.up ? 1 : 0, Array.from(sim.data.sensordata as Float64Array)]);
      }
      tick = [0, 0, 0]; tickPeak = 0;
    }
    audit(); sim.step(vxDes, vyDes, cap); leave();
    subStep = (subStep + 1) % sim.substeps;
    stats.steps++; stats.simTime += dt;
    const touched = sim.scanContacts(), n = touched.pairContacts;
    stats.pairForce.set(touched.pair);
    for (let k = 0; k < 3; k++) tick[k] += stats.pairForce[k] * dt;
    tickPeak = Math.max(tickPeak, Math.hypot(stats.pairForce[0], stats.pairForce[1], stats.pairForce[2]));
    head.step(dt, stats.pairForce, playerMass);
    if (ago >= 0) sound.step(dt, touched, ago);
    if (n > 0) {
      if (!stats.contactActive) { stats.contactActive = true; stats.eventImpulse = [0, 0, 0]; stats.events++; note('contact'); }
      for (let k = 0; k < 3; k++) stats.eventImpulse[k] += stats.pairForce[k] * dt;
      stats.lastContactT = stats.simTime;
    } else if (stats.contactActive && stats.simTime - stats.lastContactT > 0.3) {
      stats.contactActive = false; stats.lastImpulse = stats.eventImpulse.slice();
      note('contact_end', { impulse: stats.lastImpulse.map((x) => +x.toFixed(2)) });
    }
    snapshot();
    watchPosture();
  }

  // The player when no one is playing: autopilot.ts decides which keys to hold and where to look, nothing else.
  const bot = new Autopilot();
  let botSeen = '';
  function autopilot(step: number) {
    if (!autoOn || locked) return;
    const [zx, zy] = sim.pelvisPos();
    const move = bot.step(step, { player: sim.playerXY(), zombie: [zx, zy], touching: stats.contactActive, down: stats.down, crawler: sim.crawler });
    clearKeys();
    yaw = move.yaw; keys.w = keys.shift = move.run;
  }
  setInterval(async () => {
    if (!autoOn || locked) return;
    try {
      const mf = await fetch('lab/manifest.json', { cache: 'no-store' }).then((r) => r.json());
      if (botSeen && mf.synced !== botSeen && !recorder.on) location.reload();
      if (!recorder.on) botSeen = mf.synced;
    } catch { /* server restarting */ }
  }, 5000);

  function readInput() {
    const f = (keys.w ? 1 : 0) - (keys.s ? 1 : 0), r = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
    const run = keys.shift, speed = run ? spec.player.run_speed : spec.player.walk_speed;
    cap = run ? spec.player.run_force_cap : spec.player.walk_force_cap;
    let x = f * Math.cos(yaw) + r * Math.sin(yaw), y = f * Math.sin(yaw) - r * Math.cos(yaw);
    const n = Math.hypot(x, y);
    if (n > 0) { x *= speed / n; y *= speed / n; }
    vxDes = x; vyDes = y;
  }

  let acc = 0, last = performance.now(), fresh = true, wasActive = false, resizeNow = true;
  function resume() { fresh = true; }
  const active = () => ready && (locked || AUTO || autoOn) && !paused && !document.hidden;
  function knock() { autoOn = true; paused = false; gate.style.display = 'none'; bot.attack(); $('status').textContent = idleStatus(); if (camMode === 'first' && !locked) setCam('orbit'); }

  function advance(seconds: number) { // same step path as play; used by automated checks when frames are throttled
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) { autopilot(dt); readInput(); physicsStep(); }
    stats.hookTime += n * dt;
  }

  const P = new THREE.Vector3(), Q0 = new THREE.Quaternion(), Q1 = new THREE.Quaternion(), A = new THREE.Vector3(), B = new THREE.Vector3(), Z = new THREE.Vector3();
  const unseen = new THREE.Matrix4();
  const gazeAt = new THREE.Vector3(); // the player's eyes, where a zombie with eyes of its own keeps looking
  function frame(now: number) {
    requestAnimationFrame(frame);
    const began = performance.now();
    const { bodies, skin } = stage;
    let wall = (now - last) / 1000; last = now;
    if (fresh) { wall = 0; fresh = false; } // discard time spent paused or hidden
    const going = active(), seconds = Math.min(wall, 0.1);
    clock = now;
    if (going !== wasActive) { note(going ? 'resume' : 'pause', { why: document.hidden ? 'tab hidden' : paused ? 'paused' : locked || AUTO || autoOn ? '' : 'mouse released' }); wasActive = going; }
    if (going) {
      if (wall > 0) stats.frameMs[stats.frameI++ % 600] = wall * 1000;
      if (wall > 0.1) { stats.missedTime += wall - 0.1; wall = 0.1; } // frame stall: drop the backlog, never catch up in a burst
      wall *= timeScale;
      stats.wallTime += wall;
      autopilot(wall);
      if (free) yaw -= 2.5 * edge * seconds;
      readInput();
      acc += wall;
      const t0 = performance.now();
      while (acc >= dt) { acc -= dt; clock = now - (acc / timeScale) * 1000; physicsStep(acc / timeScale); }
      clock = now;
      stats.physicsMs += performance.now() - t0;
    }
    const alpha = Math.min(acc / dt, 1);
    for (let b = 1; b < nbody; b++) {
      const g = bodies[b], i = 3 * b, j = 4 * b;
      g.position.set(prevPos[i] + (currPos[i] - prevPos[i]) * alpha, prevPos[i + 1] + (currPos[i + 1] - prevPos[i + 1]) * alpha, prevPos[i + 2] + (currPos[i + 2] - prevPos[i + 2]) * alpha);
      Q0.set(prevQuat[j + 1], prevQuat[j + 2], prevQuat[j + 3], prevQuat[j]);
      Q1.set(currQuat[j + 1], currQuat[j + 2], currQuat[j + 3], currQuat[j]);
      g.quaternion.slerpQuaternions(Q0, Q1, alpha);
    }
    const pb = bodies[sim.playerBody].position; // physics frame (x, y, z-up)
    if (outsideCam) {
      const zb = bodies[sim.pelvis].position;
      if (camMode === 'orbit') { // slow orbit around the zombie
        const a = now * 0.00012;
        const far = sim.crawler ? 3 : 4.4, high = sim.crawler ? 1.15 : 1.8; // lower and closer for the one on the floor
        // the arena's walls stand at 12 m: stay inside them, and look down from higher when that brings the camera close
        const inside = (v: number) => Math.min(Math.max(v, -11.5), 11.5), cx = inside(zb.x + far * Math.cos(a)), cz = inside(-zb.y + far * Math.sin(a)), near = Math.hypot(cx - zb.x, cz + zb.y);
        camera.position.set(cx, high + sim.groundZ + Math.max(2.6 - near, 0) * 0.9, cz);
        camera.lookAt(P.set(zb.x, sim.groundZ + (sim.crawler ? 0.2 : 0.8), -zb.y));
      } else {
        camera.position.set(Math.min((pb.x + zb.x) / 2 + 4.5, 11.5), 3.2, Math.min(-(pb.y + zb.y) / 2 + 5.5, 11.5));
        camera.lookAt(P.set((pb.x + zb.x) / 2, 0.9, -(pb.y + zb.y) / 2));
      }
    } else {
      const jolt = head.view(yaw, alpha);
      camera.position.set(pb.x + jolt.dx, spec.player.eye_height + pb.z + jolt.dz, -(pb.y + jolt.dy));
      camera.rotation.set(Math.min(Math.max(pitch + jolt.pitch, -1.5), 1.5), yaw - Math.PI / 2, jolt.roll);
    }
    const w = innerWidth, h = innerHeight; // the picture keeps its size while it is being recorded
    if (!recorder.on && (resizeNow || renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio()) || camera.aspect !== w / h)) {
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); resizeNow = false;
    }
    world.updateMatrixWorld(true);
    if (skin && skinOn) { skin.update(); skin.eyes.update(gazeAt.set(pb.x, spec.player.eye_height + pb.z, -pb.y), Math.min(wall, 0.1)); }
    const v = sim.data.qvel as Float64Array, mouth = bodies[stage.headBody].getWorldPosition(A), zp = bodies[sim.pelvis].getWorldPosition(Z);
    figure.update(pb.x, -pb.y, going ? v[sim.pxV] : 0, going ? v[sim.pyV] : 0, yaw, going ? seconds * timeScale : 0);
    look.beginCapsules();
    if (ready) for (const c of stage.capsules) { const m = bodies[c.body].matrixWorld; P.copy(c.a).applyMatrix4(m); B.copy(c.b).applyMatrix4(m); look.capsule(P.x, P.y, P.z, B.x, B.y, B.z, c.r); }
    for (const f of figure.feet) { const fx = 0.09 * Math.cos(figure.root.rotation.y), fz = -0.09 * Math.sin(figure.root.rotation.y); look.capsule(f.x - 0.3 * fx, f.y, f.z - 0.3 * fz, f.x + 1.6 * fx, f.y, f.z + 1.6 * fz, 0.042); }
    look.endCapsules();
    look.follow(zp, P.set(pb.x, 0, -pb.y));
    camera.updateMatrixWorld(); unseen.copy(camera.matrixWorld).invert();
    sound.frame(seconds, going, !!policy, zp.applyMatrix4(unseen), mouth.applyMatrix4(unseen));
    renderer.render(scene, camera);
    recorder.frame(now, stats.simTime - dt + Math.min(acc, dt)); // the moment of physics this picture shows
    if (going) stats.workMs[stats.workI++ % 600] = performance.now() - began;
    hint(going ? seconds * timeScale : 0);
    if (debugOn) $('debug').textContent = debugText();
  }

  const gpu = (() => { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); })();

  function state() {
    const [px, py] = sim.playerXY(), [zx, zy, zz] = sim.pelvisPos();
    const rank = (a: Float32Array, n: number) => Array.from(a.slice(0, Math.min(n, 600))).sort((x, y) => x - y);
    const sorted = rank(stats.frameMs, stats.frameI), work = rank(stats.workMs, stats.workI);
    const v = sim.data.qvel as Float64Array;
    return {
      build: BUILD, browser: navigator.userAgent, gpu,
      policy: policy?.id ?? null, body: stage.body, zombie, traits: traits ? { ...traits.values } : null, character: traits?.note ?? null, autopilot: { on: autoOn, phase: bot.phase, charges: bot.charges }, speedAsked, simTime: stats.simTime, wallTime: stats.wallTime, missedTime: stats.missedTime,
      realtimeRatio: stats.wallTime > 0 ? (stats.simTime - stats.hookTime) / stats.wallTime : 0, steps: stats.steps,
      player: [px, py], playerVel: [v[sim.pxV], v[sim.pyV]], pelvis: [zx, zy, zz], distance: Math.hypot(px - zx, py - zy),
      pairForce: Array.from(stats.pairForce), contactActive: stats.contactActive, contactEvents: stats.events,
      eventImpulse: stats.eventImpulse, lastImpulse: stats.lastImpulse, driveForce: sim.driveForce,
      eyesOff: stage.skin?.eyes.present ? stage.skin.eyes.offTarget : null, // degrees between its gaze and the player; null: a rig with painted eyes
      resets: stats.resets, resetLog: stats.resetLog, falls: stats.falls, rises: stats.rises, down: stats.down,
      ready, look: look.name, fov: FOV, camera: camMode, cameraJolt: head.on, recording: recorder.on,
      sound: { ready: sound.ready, muted: sound.muted, volume: sound.level, effort: sound.effort, events: { ...sound.events } },
      frameMsP50: sorted[Math.floor(sorted.length * 0.5)] ?? 0, frameMsP95: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
      workMsP50: work[Math.floor(work.length * 0.5)] ?? 0, workMsP95: work[Math.floor(work.length * 0.95)] ?? 0, // our own share of a frame, without the wait for the screen
      controlMsPerTick: stats.steps ? stats.controlMs / (stats.steps / sim.substeps) : 0,
      physicsMsPerSimSecond: stats.simTime ? stats.physicsMs / stats.simTime : 0,
      rootWrites: stats.rootWrites, nonMotorForces: stats.nonMotorForces, // physics steps that found a body moved, or a force added, by anything but the solver and the motors
    };
  }

  function debugText() {
    const s = state(), f = (x: number, n = 2) => x.toFixed(n);
    return [
      `controller   ${s.policy ?? 'NONE (passive, rest pose)'}`,
      `physics body ${stage.body ?? 'mannequin'}`,
      `render rig   ${stage.skin && skinOn ? `${stage.rig} (${stage.rig === stage.body ? '1:1 on its own body' : `scaled x${stage.skin.scale.toFixed(3)} to the physics legs`})` : 'none, physics body shown'}`,
      ...(traits ? [`this zombie  ${traits.summary()}`] : []),
      `sim / wall   ${f(s.simTime, 1)} s / ${f(s.wallTime, 1)} s  (x${f(s.realtimeRatio, 3)})`,
      `frame ms     p50 ${f(s.frameMsP50, 1)}  p95 ${f(s.frameMsP95, 1)}   work p95 ${f(s.workMsP95, 1)}   missed ${f(s.missedTime, 2)} s`,
      `cost         physics ${f(s.physicsMsPerSimSecond, 1)} ms per sim s, policy ${f(s.controlMsPerTick, 3)} ms`,
      `distance     ${f(s.distance)} m    pelvis height ${f(s.pelvis[2])} m    asked ${f(s.speedAsked)} m/s`,
      `player speed ${f(Math.hypot(s.playerVel[0], s.playerVel[1]))} m/s   drive ${f(Math.hypot(s.driveForce[0], s.driveForce[1]), 0)} N`,
      `pair force   ${f(Math.hypot(...(s.pairForce as [number, number, number])), 0)} N ${s.contactActive ? '(in contact)' : ''}`,
      `last impulse ${f(Math.hypot(...(s.lastImpulse as [number, number, number])), 0)} N s   contacts ${s.contactEvents}`,
      `falls ${s.falls}   rises ${s.rises}   resets ${s.resets}   writes to bodies ${s.rootWrites}   added forces ${s.nonMotorForces}`,
      `sound        ${s.sound.ready ? (s.sound.muted ? 'muted' : 'on') : 'waits for a click'}   effort ${f(s.sound.effort)}   ${Object.entries(s.sound.events).map(([k, n]) => `${k} ${n}`).join('  ')}`,
      `build        ${s.build}`,
    ].join('\n');
  }

  // Automation hook. It can only press the same keys and turn the same view as a person.
  (window as any).__lab = {
    state, trace: () => trace, advance, warnings: () => sim.warningCount(), reset: () => reset('hook'),
    setKeys: (k: Partial<typeof keys>) => Object.assign(keys, k), setYaw: (y: number) => { yaw = y; }, setPitch: (p: number) => { pitch = p; },
    setLook, setJolt, sound, record, capture: () => recorder.last,
    view: () => [...camera.position.toArray(), camera.rotation.x, camera.rotation.y, camera.rotation.z], // where the camera is, for checking that only contact moves it
    hideZombie: (on: boolean) => { if (stage.skin) stage.skin.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.colorWrite = m.depthWrite = !on; }); }, // for measuring the picture: its shadow stays
    rig: () => (stage.skin && skinOn ? stage.rig : null), setOutside: (on: boolean) => setCam(on ? 'side' : 'first'), knock, body: () => stage.body,
    choices: () => people.map((z) => z.id), chooseZombie: (name: string, pid?: string) => pickZombie(name, pid), hint: () => hintText, order: () => bot.order, memory: () => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, wasm: (sim.data.qpos as Float64Array).buffer.byteLength }),
    faceZombie: () => { const [px, py] = sim.playerXY(), [zx, zy] = sim.pelvisPos(); yaw = Math.atan2(zy - py, zx - px); },
  };

  // ---------- control panel ----------
  // On top what a visitor wants: who, and what to do to it. The rest is folded away, and stays as it was left.
  const fold = (id: string, title: string, inside: string) => `<details id="${id}"${(kept.open ?? []).includes(id) ? ' open' : ''}><summary>${title}</summary>${inside}</details>`;
  ui.innerHTML = `
    <label class="pick" for="ui-rig">Zombie</label><select id="ui-rig">${people.map((z) => `<option value="${z.id}">${z.name}</option>`).join('')}</select>
    <div class="who" id="ui-who"></div><div class="who note" id="ui-remark"></div>
    <div class="row btns">
      <button id="ui-play">Play</button><button id="ui-knock"></button><button id="ui-next">Next zombie <kbd>N</kbd></button>
      <button id="ui-reset">Start again <kbd>R</kbd></button><button id="ui-floor">Start it on the floor <kbd>F</kbd></button><button id="ui-rec"></button><button id="ui-cam"></button><button id="ui-auto"></button><button id="ui-horde">Horde · All 11 ↗</button>
    </div>
    ${fold('f-traits', 'This zombie: strength, neck, temper', '<div id="ui-traits"></div>')}
    ${fold('f-view', 'Picture and sound', `<div class="row btns"><button id="ui-look"></button><button id="ui-jolt"></button><button id="ui-hints"></button><button id="ui-bare">Hide this panel <kbd>H</kbd></button></div>
      <div class="row"><label for="ui-volume">Volume</label><input type="range" id="ui-volume" min="0" max="1" step="0.01" /><button id="ui-mute"></button></div>`)}
    ${fold('f-lab', 'Lab', `<div class="row"><label for="ui-policy">Controller</label><select id="ui-policy"></select></div>
      <div class="row btns"><button id="ui-skin"></button><button id="ui-speed"></button><button id="ui-pause"></button><button id="ui-debug">Numbers <kbd>\`</kbd></button></div>
      <div class="note" id="ui-note"></div>`)}`;
  for (const d of ui.querySelectorAll('details')) d.ontoggle = () => keep({ open: [...ui.querySelectorAll('details')].filter((x) => x.open).map((x) => x.id) });
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  let linkTimer = 0;
  let paintTraits: (() => void) | null = null;
  /** The sliders belong to the controller: another one may know other things about its zombie. */
  function mountPanelTraits() {
    const t = traits, host = el('ui-traits'); host.replaceChildren(); el('f-traits').hidden = !t;
    paintTraits = t && mountTraits(host, t, () => { clearTimeout(linkTimer); linkTimer = setTimeout(() => { if (t !== traits) return; link(t.query()); note('traits', { ...t.values }); }, 250); }); // browsers limit how often the address may change
  }
  mountPanelTraits();
  el<HTMLSelectElement>('ui-rig').onchange = (e) => { pickZombie((e.target as HTMLSelectElement).value); leavePanel(); };
  el<HTMLSelectElement>('ui-policy').onchange = (e) => { pickZombie(zombie === TEST_BODY && rigWanted ? rigWanted : zombie, (e.target as HTMLSelectElement).value); leavePanel(); };
  function paint() {
    const label = (id: string, text: string, key = '') => { el(id).innerHTML = `${text}${key ? ` <kbd>${key}</kbd>` : ''}`; };
    label('ui-auto', `Autopilot: ${autoOn ? 'on' : 'off'}`);
    label('ui-cam', `Camera: ${{ first: 'your eyes', orbit: 'circling', side: 'from the side' }[camMode]}`, 'C');
    label('ui-knock', sim.crawler || sim.totalMass > HUGE ? 'Run into it' : 'Knock it down', 'K');
    label('ui-skin', `Body: ${skinOn ? 'skin' : 'physics shapes'}`, 'M');
    label('ui-pause', paused ? 'Go on' : 'Pause', 'P');
    label('ui-speed', timeScale === 1 ? 'Slow motion: off' : `Slow motion: ${timeScale === 0.5 ? 'half' : 'quarter'} speed`);
    label('ui-look', `Look: ${LOOKS[look.name]}`, 'L');
    label('ui-jolt', `Camera takes hits: ${head.on ? 'on' : 'off'}`, 'J');
    label('ui-hints', `Hints: ${hintsOn ? 'on' : 'off'}`);
    label('ui-rec', recorder.on ? 'Stop recording' : 'Record', 'V');
    label('ui-mute', `Sound: ${sound.muted ? 'off' : 'on'}`, 'U');
    el<HTMLInputElement>('ui-volume').value = String(sound.level);
  }
  /** After the zombie changed: list, its description, the controllers that can drive it. */
  function syncPanel() {
    const entry = manifest.policies?.find((p) => p.id === policy?.id), all = manifest.policies ?? [], name = stage.body ?? TEST_BODY, esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const options = (list: typeof all) => list.map((p) => `<option value="${p.id}">${esc(describe(p))}</option>`).join('');
    const old = all.filter((p) => bodiesOf(p).includes(TEST_BODY)), own = name === TEST_BODY ? [] : all.filter((p) => bodiesOf(p).includes(name));
    el('ui-policy').innerHTML = `${options(own)}${old.length ? `<optgroup label="First controllers, on the test body">${options(old)}</optgroup>` : ''}<option value="none">None: limp</option>`;
    el<HTMLSelectElement>('ui-policy').value = policy?.id ?? 'none';
    el<HTMLSelectElement>('ui-rig').value = zombie;
    el('ui-who').textContent = traits?.note ?? ''; el('ui-remark').textContent = remarkOf(entry) && `Controller: ${remarkOf(entry)}`;
    el('ui-note').textContent = [
      stage.body ? `${sim.totalMass.toFixed(0)} kg. Body measured from its own skin.` : `${sim.totalMass.toFixed(0)} kg. The first test body, wearing a borrowed skin.`,
      stage.stale ? 'This body has been rebuilt since its controller was trained.' : '',
      traits && !policy!.bundle.context!.trained.limbs ? 'This controller only knows limbs at full strength.' : '',
    ].join(' ');
    paintTraits?.();
    card(); paint();
  }
  const on = (id: string, fn: () => void) => { el(id).onclick = () => { fn(); paint(); }; };
  on('ui-knock', knock);
  on('ui-auto', () => { autoOn = !autoOn; gate.style.display = locked || AUTO || autoOn ? 'none' : 'flex'; if (autoOn && camMode === 'first') setCam('orbit'); else if (!autoOn && camMode === 'orbit') setCam('first'); clearKeys(); resume(); $('status').textContent = idleStatus(); });
  on('ui-cam', actions.KeyC);
  on('ui-skin', toggleSkin);
  on('ui-pause', actions.KeyP);
  on('ui-speed', () => { timeScale = timeScale === 1 ? 0.5 : timeScale === 0.5 ? 0.25 : 1; note('time_scale', { time_scale: timeScale }); });
  on('ui-reset', () => reset('panel'));
  on('ui-floor', () => reset('panel', true, true));
  on('ui-next', nextZombie);
  on('ui-bare', actions.KeyH);
  on('ui-hints', () => { hintsOn = !hintsOn; if (hintsOn) { coach.done = false; coach.restart(); } keep({ hints: hintsOn, taught: false }); });
  on('ui-debug', actions.Backquote);
  on('ui-look', actions.KeyL);
  on('ui-jolt', actions.KeyJ);
  on('ui-rec', actions.KeyV);
  on('ui-mute', actions.KeyU);
  el<HTMLInputElement>('ui-volume').oninput = (e) => { setSound(Number((e.target as HTMLInputElement).value), false); paint(); };
  on('ui-horde', () => { location.href = './horde.html'; });
  on('ui-play', enter);
  paint();
  syncPanel();
  document.body.dataset.look = look.name;
  if (params.get('ui') === '0') document.body.classList.add('bare');

  reset('start');
  stats.resets = 0; stats.resetLog.length = 0;
  showSkin();
  requestAnimationFrame(frame);
  // Open on the finished picture: skin on, shaders built, then let time and the player in.
  (async () => {
    if (skinOn && rigWanted) await put(want);
    try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn(e); }
    ready = true;
    showSkin(); resume();
    card();
    setTimeout(() => { if (!active()) look.prepareOther(camera); }, 400); // behind the title card, where a stall does not show
  })();
}

/** Small preferences that outlive the page. Absent in private windows, where the defaults apply. */
/** taught: has knocked one down twice, so the hints rest. open: which folds of the panel. */
interface Kept { look?: string; volume?: number; muted?: boolean; jolt?: boolean; hints?: boolean; taught?: boolean; open?: string[] }
function settings(): Kept { try { return JSON.parse(localStorage.getItem('zombie-lab') ?? '{}') as Kept; } catch { return {}; } }
function keep(change: Kept) { try { localStorage.setItem('zombie-lab', JSON.stringify({ ...settings(), ...change })); } catch { /* not kept */ } }
