import {huntLink} from './huntLink.ts';
import {yardHunt,districtHunt,fullHunt,ambushHunt} from './huntScenes.ts';
// The master lab: every zombie, every kind of ground and the crowd scenes on one page. The stage is the real solo or horde page in a frame, so nothing here
// can drift from what it shows. The address keeps the choice: ?zombie=runner&ground=blocks&hard=0.6&seed=3 or ?scene=wild.
import { nameOf, type Manifest } from './roster.ts';

interface Card { id: string; kg: number; m: number; motors: number; terrain: boolean; crawls: boolean }
const GROUND: [string, string][] = [['flat', 'Flat'], ['broken', 'Broken slabs'], ['blocks', 'Blocks'], ['rubble', 'Rubble'], ['walls', 'Low walls'], ['mixed', 'Everything']];
const SCENES: { id: string; name: string; what: string; q: string }[] = [
  { id: 'hunt', name: 'Pack hunt', what: 'Eleven pursuers. Shuffle their personalities or follow a runner, caller or flanker.', q: yardHunt },
  { id: 'ambush', name: 'Ambush', what: 'Four zombies start close together. Follow a different personality on each run or switch teams.', q: ambushHunt },
  { id: 'full-hunt', name: 'Full cast hunt', what: 'All 26 bodies share the yard, from the half crawler to the stilt walker.', q: fullHunt },
  { id: 'district', name: 'District hunt', what: 'Calls spread through the streets. Switch to first person to meet new attackers as you move.', q: districtHunt },
  { id: 'eleven', name: 'Eleven in pursuit', what: 'The first cast hunts one player across the yard.', q: 'fight&defend&attention&footing&variety&student&seed=972&view=close' },
  { id: 'wild', name: 'Wild draw, 6,000', what: 'Packs with different habits, evolved separately.', q: 'crowd=6000&near=23&seed=81&swarm&waves&strain=draw&fight&defend&travel&attention&footing&specialists&view=track&pulse' },
  { id: 'thousand', name: 'A thousand', what: 'Stepping over each other’s falls.', q: 'crowd=1000&near=23&seed=7&view=track&forward&travel&handoff&footing&fight&defend&attention&specialists' },
  { id: 'foot', name: 'Regain footing', what: 'The teenager climbs a pile of powered bodies at a high wall.', q: 'platform&siege&rigs=23&mixed&dense&brace&seed=20197917&strain=tangle&view=track&pan=-1.61&look=-.65,.25&tilt=.13&zoom=.49&clutch&replant&loads&supports&loop' },
  { id: 'steer', name: 'Steer through the pack', what: 'A sprint past 23 bodies, staying upright.', q: 'platform&siege&surge&field&drive&pace&style=steer&rigs=23&seed=31274193&strain=cell42&view=close&who=5&pan=-.39&tilt=.55&zoom=1.15&loads&loop' },
  { id: 'pile', name: 'Body pile', what: 'One zombie, one heap, and what its feet find.', q: 'ramp=hands' },
];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, el = (tag: string, props: object = {}, ...kids: (Node | string)[]) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const params = new URLSearchParams(location.search), frame = document.querySelector('iframe')!;
const [manifest, cards] = await Promise.all([fetch('lab/manifest.json', { cache: 'no-store' }).then((r) => r.json() as Promise<Manifest>), fetch('cast/cast.json').then((r) => r.json() as Promise<Card[]>)]);
const cast = cards.filter((c) => manifest.rigs?.includes(c.id)), byId = new Map(cast.map((c) => [c.id, c]));
const want = params.get('ground') ?? 'mixed';
const now = { zombie: byId.has(params.get('zombie') ?? '') ? params.get('zombie')! : cast[0].id, ground: GROUND.some(([g]) => g === want) ? want : 'mixed', hard: Math.min(Math.max(Number(params.get('hard') ?? 0.5) || 0.5, 0.1), 1), seed: Number(params.get('seed') ?? 3) || 3, moves: !params.has('still'), scene: SCENES.find((s) => s.id === params.get('scene'))?.id ?? '' };

const solo = () => `zombie=${now.zombie}` + (now.ground === 'flat' ? '' : `&ground=${now.ground}&hard=${now.hard}&seed=${now.seed}${now.moves ? '' : '&still'}`);
let waiting = 0, shown = '';
const draws=new Map<string,URLSearchParams>();
if(now.scene)draws.set(now.scene,params);
function crowdLink(s:typeof SCENES[number]){
  const hunt=new URLSearchParams(s.q).has('hunt');
  const link=hunt?huntLink(s.q,draws.get(s.id)??new URLSearchParams()):{query:s.q,suffix:''};
  const url='horde.html?'+link.query;
  ($('play-crowd') as HTMLAnchorElement).href=url;
  history.replaceState(null,'','?scene='+s.id+link.suffix);
  return url;
}
window.addEventListener('message',e=>{
  if(e.data!=='pack-draw'||e.origin!==location.origin||e.source!==frame.contentWindow)return;
  const s=SCENES.find(x=>x.id===now.scene);
  if(!s)return;
  const expected=new URLSearchParams(s.q),current=new URL(frame.contentWindow!.location.href);
  if(!expected.has('hunt')||!current.searchParams.has('hunt')||
    expected.has('crowd')!==current.searchParams.has('crowd')||
    expected.get('cast')!==current.searchParams.get('cast'))return;
  if(expected.has('handoff')&&!current.searchParams.has('handoff'))current.searchParams.set('fixed','1');
  draws.set(s.id,current.searchParams);
  shown=crowdLink(s);
});
/** Loading a scene is heavy: wait until the choosing pauses. */
function stage(url: string, soon = false) { clearTimeout(waiting); waiting = window.setTimeout(() => { if (url !== shown) { shown = url; frame.src = url; } }, soon ? 0 : 350); }

function paint(soon = false) {
  const c = byId.get(now.zombie)!, who = $('who'), crowd = !!now.scene;
  who.querySelector('img')!.src = `cast/${c.id}.webp`; who.querySelector('strong')!.textContent = nameOf(c.id);
  who.querySelector('span')!.textContent = `${c.m.toFixed(2)} m, ${c.kg} kg${c.crawls ? ', crawls' : ''}`;
  $('note').textContent = (manifest.characters?.[c.id] as { note?: string } | undefined)?.note ?? '';
  $('warn').textContent = now.ground !== 'flat' && !c.terrain ? 'From the first cast: trained on flat floors only, so expect stumbles here.' : c.id === 'half_crawler' && now.ground !== 'flat' && now.hard > 0.3 ? 'One arm and no legs: gentle bumps are his limit.' : '';
  ($('hard') as HTMLInputElement).value = String(now.hard); $('hard-out').textContent = `${Math.round(now.hard * 100)}%`; ($('moves') as HTMLInputElement).checked = now.moves; $('rough').hidden = now.ground === 'flat'; $('again').hidden = now.ground === 'flat';
  document.querySelectorAll<HTMLElement>('[data-ground]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ground === now.ground)));
  document.querySelectorAll<HTMLElement>('[data-zombie]').forEach((b) => b.setAttribute('aria-current', String(!crowd && b.dataset.zombie === now.zombie)));
  document.querySelectorAll<HTMLElement>('[data-scene]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scene === now.scene)));
  $('one').hidden = crowd; $('crowd').hidden = !crowd; $('cast').hidden = crowd; $('tab-one').setAttribute('aria-pressed', String(!crowd)); $('tab-crowd').setAttribute('aria-pressed', String(crowd));
  const s = SCENES.find((x) => x.id === now.scene);
  ($('play') as HTMLAnchorElement).href = `./?${solo()}`;
  if(!s)history.replaceState(null,'','?'+solo());
  stage(s ? crowdLink(s) : `./?${solo()}&watch&ui=0&hints=0&sound=0`, soon);
}

document.querySelector('.grounds')!.append(...GROUND.map(([g, label]) => { const b = el('button', { textContent: label, onclick: () => { now.ground = g; paint(); } }); b.dataset.ground = g; return b; }));
const card = (c: Card) => { const b = el('button', { title: nameOf(c.id), onclick: () => { now.zombie = c.id; paint(); } }, el('img', { src: `cast/${c.id}.webp`, alt: '', loading: 'lazy' }), nameOf(c.id)); b.dataset.zombie = c.id; return b; };
$('cast').append(el('div', { className: 'sep', textContent: 'Trained for rubble' }), ...cast.filter((c) => c.terrain).map(card), el('div', { className: 'sep', textContent: 'The first cast' }), ...cast.filter((c) => !c.terrain).map(card));
$('scenes').append(...SCENES.map((s) => { const b = el('button', { className: 'scene', onclick: () => { now.scene = s.id; paint(); } }, el('b', { textContent: s.name }), el('span', { textContent: s.what })); b.dataset.scene = s.id; return b; }));
$('hard').addEventListener('input', () => { now.hard = Number(($('hard') as HTMLInputElement).value); paint(); });
$('moves').addEventListener('change', () => { now.moves = ($('moves') as HTMLInputElement).checked; paint(); });
$('again').onclick = () => { now.seed = 1 + Math.floor(Math.random() * 999); paint(true); };
$('tab-one').onclick = () => { now.scene = ''; paint(true); }; $('tab-crowd').onclick = () => { now.scene ||= SCENES[0].id; paint(true); };
paint(true);
document.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
