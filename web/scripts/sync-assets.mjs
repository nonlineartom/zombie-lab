// Copies the shared physics model, controller spec, bodies, rigs and controllers into web/public/lab.
// A bundle folder that contains a file named HIDDEN is left out.
// LAB_PUBLIC=<folder> writes somewhere else than web/public (vite.config.ts reads the same variable), for a test build
// that leaves a running preview alone.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(web, '..');
const out = join(process.env.LAB_PUBLIC ?? join(web, 'public'), 'lab');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'model', 'lab.xml'), join(out, 'lab.xml'));
cpSync(join(root, 'spec', 'controller_spec.json'), join(out, 'controller_spec.json'));
const policy = join(root, 'bundles', 'current', 'policy.json');
const has = existsSync(policy);
if (has) cpSync(policy, join(out, 'policy.json'));
// Every exported controller is selectable in the browser; generated bodies ship beside the v1 mannequin.
const policies = [], hidden = [];
let current = null;
const bdir = join(root, 'bundles');
if (existsSync(bdir)) {
  mkdirSync(join(out, 'policies'), { recursive: true });
  if (has) current = JSON.parse(readFileSync(policy, 'utf8')).policy_id;
  for (const id of readdirSync(bdir).sort()) {
    const src = join(bdir, id, 'policy.json');
    if (id === 'current' || !existsSync(src)) continue;
    if (existsSync(join(bdir, id, 'HIDDEN'))) { hidden.push(id); continue; }
    const b = JSON.parse(readFileSync(src, 'utf8'));
    cpSync(src, join(out, 'policies', `${id}.json`));
    policies.push({ id, body: b.body ?? null, bodies: b.bodies ?? [b.body ?? 'v1'], obs_version: b.obs_version ?? 1, label: b.label ?? null, steps: b.meta?.train_steps ?? null, exported: b.meta?.exported ?? null });
  }
  if (current && !policies.some((p) => p.id === current)) {
    const next = policies.at(-1)?.id ?? null;
    console.warn(`warning: bundles/current is ${current}, which is ${hidden.includes(current) ? 'HIDDEN' : 'not in bundles/'}; the browser will start with ${next ?? 'no controller'}`);
    current = next;
  }
}
const bodiesDir = join(root, 'model', 'bodies');
if (existsSync(bodiesDir)) {
  mkdirSync(join(out, 'bodies'), { recursive: true });
  for (const f of readdirSync(bodiesDir)) if (f.endsWith('.xml')) cpSync(join(bodiesDir, f), join(out, 'bodies', f));
}
// Render rigs are copied, never modified. A generated body is drawn with the very GLB it was generated from
// (model/bodies/<name>.json, "source", relative to train/), otherwise the joints would not meet; the rest come from
// assets/zombies/<name>/<name>_rigged.glb.
const rigOf = (name) => {
  const report = join(bodiesDir, `${name}.json`), source = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')).source : null;
  const own = source ? join(root, 'train', source) : null;
  if (own && !existsSync(own)) console.warn(`warning: ${name} was generated from ${source}, which is gone; drawing it with the original rig`);
  return own && existsSync(own) ? own : join(zdir, name, `${name}_rigged.glb`);
};
const rigs = [];
const zdir = join(root, 'assets', 'zombies');
if (existsSync(zdir)) {
  mkdirSync(join(out, 'zombies'), { recursive: true });
  for (const name of readdirSync(zdir).sort()) {
    const src = rigOf(name);
    if (existsSync(src)) { cpSync(src, join(out, 'zombies', `${name}.glb`)); rigs.push(name); }
  }
}
// What each zombie is like (starting values of the panel's sliders, see web/src/traits.ts). A slip in the file must not
// keep the page from being built: then every zombie starts on the controller's own settings.
let characters = {};
const cfile = join(root, 'model', 'characters.json');
try { characters = JSON.parse(readFileSync(cfile, 'utf8')); } catch (e) { console.warn(`warning: no characters, ${cfile}: ${e.message}`); }
const plain = [...new Set(policies.flatMap((p) => p.bodies))].filter((b) => b !== 'v1' && !characters[b]);
if (plain.length) console.warn(`warning: no character for ${plain.join(', ')}`);
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ policy: has ? 'policy.json' : null, current, policies, rigs, characters, synced: new Date().toISOString() }));
console.log(`synced lab assets to ${out}: ${policies.length} controllers (default ${current ?? 'NONE'}), ${hidden.length} hidden${hidden.length ? ` (${hidden.join(', ')})` : ''}, ${rigs.length} render rigs, ${Object.keys(characters).length} characters`);
