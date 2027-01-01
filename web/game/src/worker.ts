import loadMujoco, { type MainModule } from '@mujoco/mujoco';
import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import { assets, World, type Arrival, type Assets, type Binding, type Frame, type Input, type Shot } from './world.ts';
import { Sprint } from './sprint.ts';
import { Director, type Wave } from './waves.ts';
import { heap, setOpen } from './level.ts';
import { rehearse, type Walk } from './walks.ts';
import { controllerFor } from '../../src/roster.ts';

export interface Boot { base: string; seed: number }
export interface Build { gen: number; wave: Wave; gone: number[]; safe: boolean; open?: boolean; at?: { x: number; y: number }; seed: number }
export interface Play { gen: number; steps: number; input: Input; shots: Shot[]; blasts: [number, number, number][]; barrels: number[]; safe: boolean; skip?: number; adopt?: Arrival[]; drop?: number[]; want?: Float32Array; others?: Float32Array; mine?: [number, number] }
export type ToWorker = { boot: Boot } | { fetch: string[] } | { info: string[] } | { rehearse: string[] } | { build: Build } | { play: Play };
export type FromWorker = { ready: true } | { binding: Binding } | { info: Binding['slots'] } | { walks: Walk[] } | { frames: (Frame & { left: number })[]; gen: number } | { error: string; trace?: string } | { note: string };

let mj: MainModule, a: Assets, w: World | null = null, d: Director, seed = 1, chain: Promise<void> = Promise.resolve();
const say = (m: FromWorker, t: Transferable[] = []) => self.postMessage(m, { transfer: t });
let waiting = 0; // builds asked for and not started
async function handle(m: ToWorker) {
  if ('boot' in m) {
    seed = m.boot.seed; const get = async (u: string) => { const r = await fetch(m.boot.base + u); if (!r.ok) throw Error(`${u} did not load (${r.status})`); return r.text(); };
    const extra = (u: string) => get(u).then((t) => JSON.parse(t)).catch(() => undefined); // the sprint is a bonus: play on without it
    const [module, core, flat, rough] = await Promise.all([loadMujoco({ locateFile: (f: string) => (f.endsWith('.wasm') ? wasmUrl : f) }), assets(get), extra('sprint.json'), extra('sprint-rough.json')]);
    mj = module; a = { ...core, sprints: [flat, rough].filter(Boolean).map((b) => new Sprint(b)) }; say({ ready: true });
  } else if ('fetch' in m) { for (const id of m.fetch) { const c = controllerFor(id, a.manifest); void a.xml(id).catch(() => {}); if (c) void a.policy(c.id).catch(() => {}); } // ahead of the wave that needs them
  } else if ('info' in m) { const t = await World.build(mj, a, m.info, [], -1, 1); say({ info: t.binding.slots }); t.dispose(); // measures of bodies the page is about to dress
  } else if ('rehearse' in m) { const walks = await rehearse(mj, a, m.rehearse); say({ walks }, walks.flatMap((k) => [k.path, k.pos, k.rot, k.q, k.v, k.a].map((f) => f.buffer as ArrayBuffer)));
  } else if ('build' in m) {
    waiting--; const b = m.build; setOpen(!!b.open); const next = await World.build(mj, a, b.wave.lineup, heap(seed), b.gen, b.seed, b.gone, b.at);
    w?.dispose(); w = next; w.note = (m) => say({ note: m.slice(0, 900) }); w.safe = b.safe; d = new Director(w, b.wave, b.seed, seed); say({ binding: w.binding });
  } else {
    const p = m.play, frames: (Frame & { left: number })[] = []; if (!w || p.gen !== w.binding.gen) { say({ frames, gen: p.gen }); return; }
    w.safe = p.safe; w.others = p.others ?? null; w.want = p.want ?? null; w.mine = p.mine ?? [0, 0]; w.shoot(p.shots); if (p.drop?.length) w.yield(p.drop); if (p.adopt?.length) w.adopt(p.adopt); for (const b of p.blasts) w.blast(...b); for (const i of p.barrels) w.burst(i, 0.03);
    for (let k = 0; k < (p.skip ?? 0) && !waiting; k++) { if (k % 25 === 24) await new Promise((r) => setTimeout(r)); d.step(0.02, p.input); w.tick(p.input); w.frame(); }
    for (let k = 0; k < p.steps; k++) { d.step(0.02, p.input); w.tick(k ? { ...p.input, shove: false, jump: false } : p.input); frames.push({ ...w.frame(), left: d.left }); }
    say({ frames, gen: p.gen }, frames.flatMap((f) => [f.pos.buffer, f.rot.buffer] as Transferable[]));
  }
}
self.onmessage = ({ data }: { data: ToWorker }) => { if ('build' in data) waiting++; chain = chain.then(() => handle(data)).catch((e) => { say({ error: String((e as Error)?.message ?? e), trace: String((e as Error)?.stack ?? '').slice(0, 900) }); if ('play' in data) say({ frames: [], gen: data.play.gen }); }); };
