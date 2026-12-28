// A person at the keyboard: real key, click and mouse events, real pointer lock. It reads the page's own readout to know what a person
// would see (where the zombie is, whether they touch) and never calls anything on the page that acts.
import { open, sleep } from './chrome.mjs';
export { sleep };
const KEY = { f: ['KeyF', 'f', 70], w: ['KeyW', 'w', 87], a: ['KeyA', 'a', 65], s: ['KeyS', 's', 83], d: ['KeyD', 'd', 68], shift: ['ShiftLeft', 'Shift', 16], v: ['KeyV', 'v', 86], r: ['KeyR', 'r', 82], n: ['KeyN', 'n', 78], h: ['KeyH', 'h', 72], c: ['KeyC', 'c', 67], k: ['KeyK', 'k', 75], u: ['KeyU', 'u', 85] };
const SEEN = `(()=>{const s=__lab.state(),v=__lab.view();return {t:s.simTime,p:s.player,pv:s.playerVel,z:s.pelvis,d:s.distance,down:s.down,touch:s.contactActive,contacts:s.contactEvents,falls:s.falls,rises:s.rises,resets:s.resets,yaw:v[4]+Math.PI/2,pitch:v[3],impulse:s.lastImpulse}})()`;
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const toZ = (s) => Math.atan2(s.z[1] - s.p[1], s.z[0] - s.p[0]);

export async function person(url, options = {}) {
  const t = await open(url, options), held = new Set(); let mx = 640, my = 360;
  const key = (k, type) => { const [code, name, vk] = KEY[k]; return t.send('Input.dispatchKeyEvent', { type, code, key: name, windowsVirtualKeyCode: vk, modifiers: held.has('shift') ? 8 : 0 }); };
  const p = {
    t, shot: t.shot, ev: t.ev, close: t.close, logs: t.logs, low: false,
    ready: () => t.until('window.__lab && __lab.state().ready', 60000),
    state: () => t.ev('__lab.state()'), seen: () => t.ev(SEEN),
    async hold(...ks) { for (const k of [...held]) if (!ks.includes(k)) { held.delete(k); await key(k, 'keyUp'); } for (const k of ks) if (!held.has(k)) { held.add(k); await key(k, 'keyDown'); } },
    async tap(k) { await key(k, 'keyDown'); await sleep(50); await key(k, 'keyUp'); },
    async click(x, y) { mx = x; my = y; for (const type of ['mousePressed', 'mouseReleased']) await t.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); },
    async mouse(dx, dy) { const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 120)); for (let i = 0; i < n; i++) { mx += dx / n; my += dy / n; await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my }); } },
    /** One hand movement toward a bearing and a height, at most `most` rad. */
    async look(s, bearing, pitch, most = 0.3) {
      const e = Math.min(Math.max(wrap(bearing - s.yaw), -most), most), u = Math.min(Math.max(pitch - s.pitch, -0.12), 0.12);
      if (Math.abs(e) > 0.012 || Math.abs(u) > 0.02) await p.mouse((-e / 0.0022) * 0.8, (-u / 0.0022) * 0.5);
    },
    async enter() { for (let i = 0; i < 5; i++) { await p.click(700, 300); await sleep(300); if (await t.ev('!!document.pointerLockElement')) return; await sleep(900); } throw new Error('the page did not take the mouse'); },
    /** Holds keys and looks about 30 times a second. decide(s, seconds) returns { keys, look, pitch }, or null when done. */
    async act(seconds, decide, log = null) {
      const t0 = performance.now(); let s;
      for (;;) {
        const now = (performance.now() - t0) / 1000; s = await p.seen(); log?.push(s); if (now > seconds) break;
        const a = decide(s, now); if (!a) break;
        await p.hold(...(a.keys ?? [])); await p.look(s, a.look ?? toZ(s), a.pitch ?? p.eyeLine(s), a.most); await sleep(12);
      }
      await p.hold(); return s;
    },
    /** Where a person looks: its face from afar, the body on the floor when it is down. */
    eyeLine: (s) => (p.low || s.down ? -Math.atan2(1.62 - 0.25, Math.max(s.d - (p.low ? 0.4 : 0), 0.6)) * 0.82 : s.d > 1.6 ? -0.1 : -0.1 - 0.1 * (1.6 - s.d)),
    watch: (sec, until = () => false, log) => p.act(sec, (s, t) => (until(s, t) ? null : {}), log),
    /** Steps back facing it, to a distance, bending inward near a wall. */
    room: (dist, run = false, log) => p.act(7, (s) => {
      if (s.d >= dist) return null;
      const back = toZ(s) + Math.PI, near = Math.hypot(s.p[0] + 2 * Math.cos(back), s.p[1] + 2 * Math.sin(back)) > 8.5, side = wrap(Math.atan2(-s.p[1], -s.p[0]) - toZ(s));
      const k = near ? [side > 0 ? 'a' : 'd', ...(Math.abs(side) > Math.PI / 2 ? ['s'] : [])] : ['s']; return { keys: run ? [...k, 'shift'] : k };
    }, log),
    /** Runs (or walks) into it and lets go `press` seconds after contact. offset: metres left of its middle. */
    async hit({ run = true, offset = 0, press = 0.15, max = 4, stop = () => false } = {}, log = []) {
      const n0 = (await p.seen()).contacts; let c = null, at = null;
      await p.act(max, (s, t) => { if (c === null && s.contacts > n0) { c = t; at = s; } if ((c !== null && t - c >= press) || stop(s)) return null; return { keys: run ? ['w', 'shift'] : ['w'], look: toZ(s) + Math.atan2(offset, Math.max(s.d, 0.4)) }; }, log);
      return at; // what was seen at contact, or null for a miss
    },
  };
  return p;
}
