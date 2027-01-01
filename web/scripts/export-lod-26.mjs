// Export flat-ground 26-body LOD pose bank, stride-loop metadata, and Phase 1
// promotion handoff bank straight from engine_export/policies/ without touching
// web/public/crowd-walk.bin or evidence/promotion/promotion.bin.
// Usage (from web/): node scripts/export-lod-26.mjs [../engine_export]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import loadMujoco from '@mujoco/mujoco';
import { Pack } from '../src/pack.ts';
import { Policy } from '../src/policy.ts';
import { Traits } from '../src/traits.ts';
import { createFastPolicy } from '../src/fastPolicy.ts';

const exportRoot = resolve(process.argv[2] ?? '../engine_export');
const labRoot = resolve('public/lab');
const CRAWLERS = new Set(['legless', 'one_leg', 'half_crawler']);

function selectGait(id, root, limit, playerIdx, restZ, frames) {
  const base = root * 3;
  const last = frames.length - 1;
  if (last < 4) throw Error('Too few frames for ' + id);
  const hz = last / (frames[last].t - frames[0].t);
  const difference = (a, b) => {
    const dx = a.pos[base] - b.pos[base];
    const dy = a.pos[base + 1] - b.pos[base + 1];
    let score = 0;
    for (let i = root; i < limit; i++) {
      if (i === playerIdx) continue;
      const j = i * 3, k = i * 4;
      const x = a.pos[j] - b.pos[j] - dx;
      const y = a.pos[j + 1] - b.pos[j + 1] - dy;
      const z = a.pos[j + 2] - b.pos[j + 2];
      const dot = a.rot[k] * b.rot[k] + a.rot[k + 1] * b.rot[k + 1] + a.rot[k + 2] * b.rot[k + 2] + a.rot[k + 3] * b.rot[k + 3];
      score += x * x + y * y + z * z + 0.05 * (1 - Math.abs(dot));
    }
    return score / Math.max(1, limit - root);
  };
  const crawler = CRAWLERS.has(id);
  const floor = crawler ? 0 : restZ * 0.7;
  let best = Infinity, loop;
  for (let start = 1; start < last - 2; start++) {
    let low = 0;
    for (let end = start + 1; end < Math.min(last, start + 34); end++) {
      if (frames[end].pos[base + 2] < floor) low++;
      const seconds = (end - start) / hz;
      if (end - start < Math.min(7, last - 2) || seconds < 0.68) continue;
      const a = frames[start], b = frames[end];
      const dx = b.pos[base] - a.pos[base];
      const dy = b.pos[base + 1] - a.pos[base + 1];
      const cost = difference(a, b)
        + 0.35 * (difference(frames[start - 1], frames[end - 1]) + difference(frames[start + 1], frames[end + 1]))
        + 100 * low + 0.01 * Math.max(0, 0.7 - frames[start].t) + 0.002 * Math.abs(seconds - 1.2)
        + Math.max(0, (crawler ? 0.05 : 0.22) - dx / seconds) ** 2 + dy * dy * 0.014;
      if (cost < best) {
        best = cost;
        loop = { start, end, dx, dy, seconds, distance: Math.max(Math.hypot(dx, dy), crawler ? 0.08 : 0.21), cost, lowFrames: low };
      }
    }
  }
  if (!loop) throw Error('No usable stride loop for ' + id);
  return loop;
}

const [mj, manifest, spec, characters] = await Promise.all([
  loadMujoco(),
  readFile(resolve(exportRoot, 'manifest.json'), 'utf8').then(JSON.parse),
  readFile(resolve(labRoot, 'controller_spec.json'), 'utf8').then(JSON.parse),
  readFile(resolve(exportRoot, 'bodies/characters.json'), 'utf8').then(JSON.parse),
]);

const entries = manifest.bodies;
if (!Array.isArray(entries) || entries.length !== 26) {
  throw Error(`Expected 26 bodies in manifest.json, got ${entries?.length}`);
}

const policyCache = new Map();
async function getPolicy(policyId) {
  if (!policyCache.has(policyId)) {
    const raw = JSON.parse(await readFile(resolve(exportRoot, 'policies', policyId, 'policy.json'), 'utf8'));
    const p = new Policy(raw);
    if (!(p.selfTest() < 1e-3)) throw Error(`Bad policy selfTest for ${policyId}`);
    policyCache.set(policyId, p);
  }
  return policyCache.get(policyId);
}

const cast = await Promise.all(entries.map(async (e) => ({
  id: e.id,
  policyId: e.locomotion_policy,
  xml: await readFile(resolve(exportRoot, 'bodies', `${e.id}.xml`), 'utf8'),
  policy: await getPolicy(e.locomotion_policy),
})));

const samples = 120, step = 5;
const dt = step * spec.control_dt;
const loopsMeta = [];
const promoOut = [86, 2, cast.length];

const perBodyFrames = [];
let totalBodies = 1; // world body 0
for (let chunkStart = 0; chunkStart < cast.length; chunkStart += 6) {
  const chunk = cast.slice(chunkStart, chunkStart + 6);
  const pack = new Pack(mj, spec, chunk.map(z => ({ xml: z.xml, opts: z.policy.simOptions })));
  const engines = chunk.map(z => createFastPolicy(z.policy));
  const sims = pack.sims;
  const starts = sims.map((_, i) => ({ x: 0, y: 4 * (i - Math.floor(chunk.length / 2)), yaw: 0 }));
  pack.reset(30, 0, starts);
  const speed = sims.map((s, i) => {
    const t = new Traits(chunk[i].policy.bundle, new URLSearchParams(), characters);
    t.fit(s, chunk[i].id); t.apply(s); return t.values.speed;
  });
  const { model, data } = pack;
  const bodyRanges = sims.map((s, i) => ({
    start: s.pelvis,
    end: sims[i + 1]?.pelvis ?? model.nbody,
    qStart: s.rootQ,
    qSize: (sims[i + 1]?.rootQ ?? model.nq) - s.rootQ,
    vStart: s.rootV,
    vSize: (sims[i + 1]?.rootQ ?? model.nq) - s.rootQ - 1,
    nAct: s.nAct,
    playerIdx: s.player ?? -1,
  }));
  const restZ = sims.map(s => data.qpos[s.rootQ + 2]);
  const framesPos = Array.from({ length: samples }, () => new Float32Array(model.nbody * 3));
  const framesRot = Array.from({ length: samples }, () => new Float32Array(model.nbody * 4));
  const framesQ = Array.from({ length: samples }, () => new Float32Array(model.nq));
  const framesV = Array.from({ length: samples }, () => new Float32Array(model.nv));
  const framesPrev = Array.from({ length: samples }, () => sims.map(s => Float32Array.from(s.prevAction)));
  const travel = new Array(chunk.length).fill(0);

  for (let t = 1; t <= samples * step; t++) {
    for (const [i, s] of sims.entries()) {
      s.setAction(engines[i].act(s.observe(speed[i], 18, starts[i].y)));
    }
    for (let k = 0; k < spec.substeps; k++) pack.step(0, 0, spec.player.walk_force_cap);
    if (t % step === 0) {
      const f = t / step - 1;
      framesPos[f].set(data.xpos);
      framesRot[f].set(data.xquat);
      framesQ[f].set(data.qpos);
      framesV[f].set(data.qvel);
      for (const [i, s] of sims.entries()) {
        framesPrev[f][i].set(s.prevAction);
        if (f === samples - 1) travel[i] = s.pelvisPos()[0];
      }
    }
  }
  if (sims[0].warningCount() !== 0) {
    throw Error(`MuJoCo warnings (${sims[0].warningCount()}) in chunk starting ${chunk[0].id}`);
  }

  for (let i = 0; i < chunk.length; i++) {
    const z = chunk[i];
    const br = bodyRanges[i];
    const localCount = br.end - br.start;
    const frames = Array.from({ length: samples }, (_, f) => ({
      pos: framesPos[f].subarray(br.start * 3, br.end * 3),
      rot: framesRot[f].subarray(br.start * 4, br.end * 4),
      t: f * dt,
    }));
    const loop = selectGait(z.id, 0, localCount, br.playerIdx >= br.start ? br.playerIdx - br.start : -1, restZ[i], frames);
    const nominal = loop.distance / (dt * (loop.end - loop.start));
    const trace = [];
    const pStart = frames[loop.start].pos;
    for (let f = loop.start; f < loop.end; f++) {
      const u = (f - loop.start) / (loop.end - loop.start);
      const cur = frames[f].pos;
      trace.push(
        cur[0] - pStart[0] - u * loop.dx,
        cur[1] - pStart[1] - u * loop.dy,
        ...framesQ[f].subarray(br.qStart + 2, br.qStart + br.qSize),
        ...framesV[f].subarray(br.vStart, br.vStart + br.vSize),
        ...framesPrev[f][i],
      );
    }
    promoOut.push(z.id.length, ...Array.from(z.id, c => c.charCodeAt(0)), br.qSize, br.nAct, loop.end - loop.start, loop.distance, nominal, ...trace);
    perBodyFrames.push({ id: z.id, localCount, frames });
    totalBodies += localCount;
    loopsMeta.push({
      id: z.id,
      policy: z.policyId,
      crawler: CRAWLERS.has(z.id),
      bodyCount: localCount,
      qSize: br.qSize,
      nAct: br.nAct,
      travelM: Number(travel[i].toFixed(3)),
      start: loop.start,
      end: loop.end,
      frames: loop.end - loop.start,
      seconds: Number(loop.seconds.toFixed(3)),
      distanceM: Number(loop.distance.toFixed(3)),
      dx: Number(loop.dx.toFixed(3)),
      dy: Number(loop.dy.toFixed(3)),
      nominalSpeed: Number(nominal.toFixed(3)),
      bearingRad: Number((-Math.atan2(loop.dy, loop.dx)).toFixed(4)),
      seamCost: Number(loop.cost.toFixed(5)),
      lowFrames: loop.lowFrames,
    });
    console.log(`${z.id.padEnd(16)} ${CRAWLERS.has(z.id) ? 'CRAWL' : 'WALK '} travel=${travel[i].toFixed(2)}m loop=[${loop.start},${loop.end}] dist=${loop.distance.toFixed(3)}m v=${nominal.toFixed(3)}m/s cost=${loop.cost.toFixed(4)} low=${loop.lowFrames}`);
  }
  pack.dispose();
}

const stride = totalBodies * 7;
const walkOut = new Float32Array(4 + stride * samples);
walkOut.set([1, totalBodies, samples, dt]);
for (let f = 0; f < samples; f++) {
  const base = 4 + f * stride;
  walkOut[base + totalBodies * 3] = 1;
  let bOff = 1;
  for (const pb of perBodyFrames) {
    walkOut.set(pb.frames[f].pos, base + bOff * 3);
    walkOut.set(pb.frames[f].rot, base + totalBodies * 3 + bOff * 4);
    bOff += pb.localCount;
  }
}
if (!walkOut.every(Number.isFinite)) throw Error('Non-finite value in crowd-walk-26.bin');
if (!promoOut.every(Number.isFinite)) throw Error('Non-finite value in promotion-26.bin');

const lodDir = resolve(exportRoot, 'lod');
await mkdir(lodDir, { recursive: true });
await writeFile(resolve(lodDir, 'crowd-walk-26.bin'), walkOut);
await writeFile(resolve(lodDir, 'promotion-26.bin'), Float32Array.from(promoOut));
await writeFile(resolve(lodDir, 'gait-loops-26.json'), JSON.stringify({
  version: 1,
  bodyCount: cast.length,
  totalLinks: totalBodies,
  samples,
  dt,
  crawlers: [...CRAWLERS],
  loops: loopsMeta,
}, null, 2));
console.log(`Wrote LOD bank: crowd-walk-26.bin (${walkOut.byteLength} B), promotion-26.bin (${promoOut.length * 4} B), gait-loops-26.json`);
