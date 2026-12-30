// Identity belongs to the individual, including when a promotion changes slots.
// Each set of four gets a new shuffle. This draw never consumes physics RNG.
export const personas = ['aggressive', 'fast', 'boisterous', 'clever'] as const;
export type Persona = typeof personas[number];
export type Temperament = 'mixed' | 'wild' | 'adaptive' | Persona | `mostly-${Persona}`;
export function blend(value:string|null,four=false):Temperament{
  if(four&&value==='adaptive')return value;
  if(!four&&value==='wild')return value;
  for(const name of personas){
    if(value===name)return name;
    if(!four&&value==='mostly-'+name)return 'mostly-'+name as Temperament;
  }
  return 'mixed';
}

export function draw(seed: number, id: number, channel: number) {
  let x = seed ^ Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(channel + 1, 0x56674fa1);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export function roleSeed(seed:number,shuffle=0){
  return seed^Math.imul(shuffle,0xc2b2ae35);
}

// A four-body pack has just 24 possible deals. Skip repeated assignments
// on Shuffle so every body in the ambush gets a new job. The saved link
// carries the accepted draw and can always be opened directly.
export function ambushShuffle(seed:number,current:number,prior?:ArrayLike<number>){
  const before=roleSeed(seed,current);
  if(prior&&new Set(Array.from(prior)).size!==4)prior=undefined;
  for(let next=(current+1)>>>0;;next=(next+1)>>>0){
    const after=roleSeed(seed,next);
    if(personas.every((_,id)=>(prior?.[id]??persona(before,id))!==persona(after,id)))return next;
  }
}

// Compact shareable role order. It is bound to a fixed cast. Transferring
// district slots keep their own identities instead of accepting overrides.
export const letters='afbc';
export function lineup(q:URLSearchParams,scene=q){
  if(scene.has('crowd'))return;
  const text=q.get('roles')?.toLowerCase();
  const n=scene.get('cast')==='ambush'?4:scene.get('cast')==='all'?26:11;
  if(text?.length===n&&/^[afbc]+$/.test(text))return text;
}
export function reassign(roles:ArrayLike<number>,id:number,to:number){
  const values=Array.from(roles);
  if(id<0||id>=values.length||!Number.isInteger(id)||!Number.isInteger(to)||to<0||to>=4||
    !values.every(k=>Number.isInteger(k)&&k>=0&&k<4))throw Error('Invalid role edit');
  // A balanced ambush swaps the two roles, preserving one of each.
  // Deliberately uniform packs and the larger casts allow direct edits.
  if(values.length===4&&new Set(values).size===4)values[values.indexOf(to)]=values[id];
  values[id]=to;
  return values.map(v=>letters[v]).join('');
}

export function persona(seed: number, id: number, type: Temperament = 'mixed'): number {
  if (type.startsWith('mostly-')) {
    // The first four retain all four roles. Three of each subsequent
    // quartet favour the chosen one, the fourth keeps its normal draw.
    if(id>=4&&(id&3)!==Math.floor(draw(seed,id>>>2,3)*4))
      return personas.indexOf(type.slice(7) as Persona);
  }else if (type !== 'mixed' && type !== 'wild' && type !== 'adaptive') return personas.indexOf(type as Persona);
  const group = id >>> 2;
  let role = id & 3;
  for (let k = 3; k > 0; k--) {
    const other = Math.floor(draw(seed, group, k) * (k + 1));
    if (role === k) role = other;
    else if (role === other) role = k;
  }
  return role;
}
