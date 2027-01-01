// Makes the slim copy of the zombies that the game ships. Source rigs, bodies and controllers are only read.
//   node game/scripts/assets.mjs [name ...]      (default: everyone)
// The vertex count must not change: web/src/gaze.ts recognises each face by it when it fits the eyes.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, textureCompress, listTextureSlots } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..', '..'), lab = join(web, 'public', 'lab'), out = join(web, 'game', 'public', 'lab');
if (!existsSync(join(lab, 'manifest.json'))) throw Error('Run "npm run sync" first');
for (const d of ['zombies', 'bodies', 'policies']) mkdirSync(join(out, d), { recursive: true });
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const manifest = JSON.parse(readFileSync(join(lab, 'manifest.json'), 'utf8'));
const { controllerFor } = await import('../../src/roster.ts');
const count = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getAttribute('POSITION').getCount(), 0);

/** x, y, width, height to cover, and x, y to copy from; shares of the texture. */
const PATCH = { runner: [[0.2215, 0.236, 0.031, 0.037, 0.2535, 0.237]] };
/** Training notes stay at home; the page only checks these. */
const lean = (m) => ({ model_sha256: m.model_sha256, assist_level: m.assist_level });
/** Three shorter lists of triangles over the same vertices, for zombies further off: [meshes], then per mesh three counts and the indices. */
function lighter(id, doc) {
  const out = []; let meshes = 0;
  for (const m of doc.getRoot().listNodes().filter((n) => n.getSkin() && n.getMesh()).flatMap((n) => n.getMesh().listPrimitives())) {
    const index = Uint32Array.from(m.getIndices().getArray()), p = m.getAttribute('POSITION'), n = p.getCount(), pos = new Float32Array(3 * n), uv = new Float32Array(2 * n), t = m.getAttribute('TEXCOORD_0'), e = [0, 0, 0];
    for (let i = 0; i < n; i++) { p.getElement(i, e); pos.set(e, 3 * i); t.getElement(i, e); uv.set([e[0], e[1]], 2 * i); }
    let lo = Infinity, hi = -Infinity; for (const v of pos) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < pos.length; i++) pos[i] /= hi - lo;
    const cut = (share, error) => MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, uv, 2, [0.35, 0.35], null, Math.floor((index.length * share) / 3) * 3, error, [])[0], a = cut(0.24, 0.02), b = MeshoptSimplifier.simplifySloppy ? MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, uv, 2, [0.12, 0.12], null, Math.floor((index.length * 0.075) / 3) * 3, 0.06, ['Permissive', 'Prune'])[0] : a;
    const c = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, uv, 2, [0.05, 0.05], null, Math.floor((index.length * 0.022) / 3) * 3, 0.3, ['Permissive', 'Prune'])[0];
    out.push(a.length, b.length, c.length, ...a, ...b, ...c); meshes++; if (meshes === 1) console.log('  lighter', index.length / 3, a.length / 3, b.length / 3, c.length / 3);
  }
  writeFileSync(join(out_(), `${id}.lod`), Buffer.from(Uint32Array.from([meshes, ...out]).buffer));
}
const out_ = () => join(out, 'zombies');
const wanted = process.argv.slice(2), used = new Map(); let total = 0;
for (const id of manifest.rigs) {
  const policy = controllerFor(id, manifest); used.set(policy.id, policy);
  cpSync(join(lab, 'bodies', `${id}.xml`), join(out, 'bodies', `${id}.xml`));
  const to = join(out, 'zombies', `${id}.glb`);
  if ((!wanted.length && !existsSync(to)) || wanted.includes(id)) {
    const doc = await io.read(join(lab, 'zombies', `${id}.glb`)), before = count(doc);
    for (const a of doc.getRoot().listAnimations()) a.dispose();
    for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('TANGENT', null); // three derives them
    for (const [x, y, w, h, fromX, fromY] of PATCH[id] ?? []) { // a maker's logo the model generator drew on the clothes: cover it with the cloth beside it
      const tex = doc.getRoot().listMaterials()[0].getBaseColorTexture(), img = sharp(tex.getImage()), { width: N } = await img.metadata(), k = (v) => Math.round(v * N);
      const soft = await sharp({ create: { width: k(w), height: k(h), channels: 4, background: '#000f' } }).composite([{ input: Buffer.from(`<svg width="${k(w)}" height="${k(h)}"><defs><filter id="b"><feGaussianBlur stdDeviation="${k(w) * 0.07}"/></filter></defs><rect x="14%" y="14%" width="72%" height="72%" fill="#fff" filter="url(#b)"/></svg>`), blend: 'dest-in' }]).png().toBuffer();
      const cloth = await sharp(tex.getImage()).extract({ left: k(fromX), top: k(fromY), width: k(w), height: k(h) }).ensureAlpha().composite([{ input: soft, blend: 'dest-in' }]).png().toBuffer();
      tex.setImage(await sharp(tex.getImage()).composite([{ input: cloth, left: k(x), top: k(y) }]).png().toBuffer()).setMimeType('image/png');
    }
    const slot = (re) => ({ encoder: sharp, targetFormat: 'webp', slots: re });
    await doc.transform(
      prune({ keepLeaves: true, keepAttributes: true }),
      textureCompress({ ...slot(/baseColor/), resize: [1024, 1024], quality: 84 }),
      textureCompress({ ...slot(/normal/), resize: [1024, 1024], quality: 82 }),
      textureCompress({ ...slot(/metallicRoughness/), resize: [512, 512], quality: 70 }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeWeight: 12, quantizeTexcoord: 14, quantizeNormal: 10 }),
    );
    if (count(doc) !== before) throw Error(`${id}: ${before} vertices became ${count(doc)}; the eyes would be lost`);
    await io.write(to, doc);
  }
  lighter(id, await io.read(to));
  const size = statSync(to).size; total += size;
  console.log(id.padEnd(16), (size / 1024).toFixed(0).padStart(6), 'KB');
}
for (const id of used.keys()) { // test vectors are checked here, not on every visitor's phone
  const b = JSON.parse(readFileSync(join(lab, 'policies', `${id}.json`), 'utf8')); b.test_vectors = b.test_vectors.slice(0, 1); b.meta = lean(b.meta);
  writeFileSync(join(out, 'policies', `${id}.json`), JSON.stringify(b));
}
for (const f of ['sprint.json', 'sprint-rough.json']) { const from = join(web, 'game', 'sprint', f); if (!existsSync(from)) continue; const b = JSON.parse(readFileSync(from, 'utf8')); b.test_vectors = b.test_vectors.slice(0, 2); b.meta = lean(b.meta); writeFileSync(join(out, f), JSON.stringify(b)); } // the sprint
cpSync(join(lab, 'controller_spec.json'), join(out, 'controller_spec.json'));
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ policy: null, current: manifest.current, policies: [...used.values()], rigs: manifest.rigs, characters: manifest.characters }));
console.log(`${manifest.rigs.length} zombies, ${(total / 1048576).toFixed(1)} MB, ${used.size} controllers`);
