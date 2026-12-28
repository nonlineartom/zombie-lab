import { knockOffsets } from './knockShapes.ts';
// Shared timing for the flow balance model and the measured pose traces.
// Clock values are seconds. Compression can slow progress through the middle
// part of an actual recovery without pausing a fall or floating a character.
const timings=[
  [.79,1.24,2.70],[.84,1.08,2.77],[.74,1.05,2.44],[.82,1.35,2.95],
  [0,0,0], // The crawler is already prone.
  [.71,.92,2.12],[.76,.98,2.32],[.79,1.22,2.54],
  [.87,1.06,2.26],[.84,1.29,3.02],[1.02,1.67,3.67]
].map(([fall,rest,rise])=>({fall,rest,rise}));
export function knockTiming(rig:number){return timings[rig]}
export type KnockShape={ax:number;ay:number;bx:number;by:number;r:number};
const radii=[.216,.221,.199,.216,0,.207,.209,.24,.167,.259,.44];
// Capsule endpoints in world axes, relative to the movement disk. Callers
// can reuse one object per active contact. A negative age is a normal walk.
export function fillKnockShape(out:KnockShape,rig:number,age:number,side:number,yaw:number){
  if(age<0||rig===4)return false;
  const w=knockBlend(rig,age)*.01;
  if(w<.0005)return false;
  const p=knockFrame(rig,side,age),base=4*(rig*knockSides.length*knockLength+Math.floor(p));
  const u=p-Math.floor(p),v=1-u,a=knockOffsets;
  const ax=v*a[base]+u*a[base+4],ay=v*a[base+1]+u*a[base+5];
  const bx=v*a[base+2]+u*a[base+6],by=v*a[base+3]+u*a[base+7];
  const c=w*Math.cos(yaw),s=w*Math.sin(yaw);
  out.ax=c*ax-s*ay;out.ay=s*ax+c*ay;
  out.bx=c*bx-s*by;out.by=s*bx+c*by;
  out.r=radii[rig];
  return true;
}
export const segments=[10,8,22] as const;
export const knockLength=1+segments.reduce((a,b)=>a+b,0);
export const knockSides=[0,-1,1,2] as const;
export function knockFrame(rig:number,side:number,age:number){
  const {fall,rest,rise}=timings[rig],a=age-fall,b=a-rest;
  const t=a<0?segments[0]*age/fall:b<0?segments[0]+segments[1]*a/rest:
    segments[0]+segments[1]+segments[2]*Math.min(1,b/rise);
  return knockLength*(side===-1?1:side===1?2:side===2?3:0)+Math.min(knockLength-1.0001,t);
}
export function knockBlend(rig:number,age:number){
  const {fall,rest,rise}=timings[rig];
  const t=Math.max(0,Math.min(1,age/.16,(fall+rest+rise-age)/.28));
  return t*t*(3-2*t);
}

export interface KnockTrace {n:number;poses:Float32Array}
export function knockBank(data:Float32Array){
  if(data[0]!==1||data[1]!==timings.length||data[2]!==knockSides.length||data[3]!==knockLength)
    throw Error('Incompatible knockdown pose bank');
  let j=4;
  const result=timings.map((t,i)=>{
    const n=data[j++];
    if(!Number.isInteger(n)||n<0||n>80||!!n!==!!t.fall)throw Error('Bad knockdown rig '+i);
    const poses=data.subarray(j,j+=n*7*knockLength*knockSides.length);
    return {n,poses};
  });
  if(j!==data.length)throw Error('Incomplete knockdown pose bank');
  return result;
}
