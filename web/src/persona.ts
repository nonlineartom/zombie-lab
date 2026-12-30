// Identity belongs to the individual, including when a promotion changes slots.
// Each set of four gets a new shuffle. This draw never consumes physics RNG.
export const personas = ['aggressive', 'fast', 'boisterous', 'clever'] as const;
export type Persona = typeof personas[number];
export type Temperament = 'mixed' | 'wild' | Persona | `mostly-${Persona}`;
export function blend(value:string|null):Temperament{
  if(value==='wild')return value;
  for(const name of personas){
    if(value===name)return name;
    if(value==='mostly-'+name)return 'mostly-'+name as Temperament;
  }
  return 'mixed';
}

export function draw(seed: number, id: number, channel: number) {
  let x = seed ^ Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(channel + 1, 0x56674fa1);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export function persona(seed: number, id: number, type: Temperament = 'mixed'): number {
  if (type.startsWith('mostly-')) {
    // The first four retain all four roles. Three of each subsequent
    // quartet favour the chosen one, the fourth keeps its normal draw.
    if(id>=4&&(id&3)!==Math.floor(draw(seed,id>>>2,3)*4))
      return personas.indexOf(type.slice(7) as Persona);
  }else if (type !== 'mixed' && type !== 'wild') return personas.indexOf(type as Persona);
  const group = id >>> 2;
  let role = id & 3;
  for (let k = 3; k > 0; k--) {
    const other = Math.floor(draw(seed, group, k) * (k + 1));
    if (role === k) role = other;
    else if (role === other) role = k;
  }
  return role;
}
