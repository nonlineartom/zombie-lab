// Identity belongs to the individual, including when a promotion changes slots.
// Each set of four gets a new shuffle. This draw never consumes physics RNG.
export const personas = ['aggressive', 'fast', 'boisterous', 'clever'] as const;
export type Persona = typeof personas[number];
export type Temperament = 'mixed' | Persona;

export function draw(seed: number, id: number, channel: number) {
  let x = seed ^ Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(channel + 1, 0x56674fa1);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export function persona(seed: number, id: number, type: Temperament = 'mixed'): number {
  if (type !== 'mixed') return personas.indexOf(type);
  const group = id >>> 2;
  let role = id & 3;
  for (let k = 3; k > 0; k--) {
    const other = Math.floor(draw(seed, group, k) * (k + 1));
    if (role === k) role = other;
    else if (role === other) role = k;
  }
  return role;
}
