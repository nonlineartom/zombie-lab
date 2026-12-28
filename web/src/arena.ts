// Metres. Simulation axes +X forward, +Y left, +Z up. All dimensions here are full extents.
// The collision model, route planner and Three scene share these measurements.
export const HX = 10, HY = 8;
export interface Obstacle { x:number; y:number; w:number; d:number; h:number; kind:'container'|'barrier'|'crate' }
export const obstacles: Obstacle[] = [
  // Retaining barriers either side of the sloped vehicle inspection lane.
  {x:2.25,y: 1.44,w:5.8,d:0.38,h:1.03,kind:'barrier'},
  {x:2.25,y:-1.44,w:5.8,d:0.38,h:1.03,kind:'barrier'},
  {x:-2.45,y: 3.62,w:1.9,d:3.55,h:2.1,kind:'container'},
  {x:-2.25,y:-3.65,w:0.65,d:3.8,h:0.94,kind:'barrier'},
  {x: 2.8,y: 5.1,w:2.8,d:1.5,h:1.18,kind:'crate'},
  {x: 1.1,y:-5.25,w:1.35,d:1.35,h:1.35,kind:'crate'},
  {x: 6.75,y:-4.25,w:2.1,d:1.15,h:0.95,kind:'crate'},
  {x:-7.1,y:-4.7,w:2.3,d:1.35,h:1.2,kind:'crate'},
  {x:-6.65,y:5.1,w:2.9,d:0.65,h:1.1,kind:'barrier'},
];
const deck = 0.30, rise = 2.15, a = Math.atan2(deck,rise), thick = 0.36;
const ramp = (side: number) => ({
  x:2.25 + side * (0.75 + rise/2 - thick/2 * Math.sin(a)), y:0, z:deck/2 - thick/2 * Math.cos(a),
  w:Math.hypot(rise,deck), d:2.51, h:thick, angle:side*a,
});
export const slopes = [ramp(-1),{x:2.25,y:0,z:deck/2,w:1.5,d:2.51,h:deck,angle:0},ramp(1)];
export function groundZ(x:number,y:number) {
  return Math.abs(y) > 1.255 ? 0 : deck * Math.min(1,Math.max(0,(2.9-Math.abs(x-2.25))/rise));
}
const wall = (x:number,y:number,w:number,d:number) => ({x,y,w,d,h:2.8});
const walls = [-1,1].flatMap(s=>[wall(s*(HX+.2),0,.4,HY*2+.8),wall(0,s*(HY+.2),HX*2,.4)]);
export const arenaXml = [
  ...[...walls,...obstacles].map(b=>({...b,z:b.h/2,angle:0})), ...slopes,
].map(({x,y,w,d,h,z,angle},i)=>`<geom name="yard_${i}" class="world" type="box" size="${w/2} ${d/2} ${h/2}" pos="${x} ${y} ${z}" euler="0 ${angle} 0"/>`).join('\n');
