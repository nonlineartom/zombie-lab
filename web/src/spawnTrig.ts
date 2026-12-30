// Deterministic trigonometry for starts and player escape headings. Platform
// bearings have dx > 0. Yard starts include all quadrants, with half
// yaw bounded by 1.9. Formulas and coefficients from fdlibm, with this notice:
// Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
// Developed at SunPro, a Sun Microsystems, Inc. business.
// Permission to use, copy, modify, and distribute this software is freely
// granted, provided that this notice is preserved.

// ARM builds of the original trainer contracted floating multiply/add
// during angle calculation. Emulate the single rounding at reset so old
// training seeds also start with the same bits on other JS runtimes.
// Dekker's product split and a magnitude-ordered two-sum. Inputs here
// are bounded, near-unity polynomial terms, never arbitrary exponents.
function upper(x:number){const n=134217729*x;return n-(n-x)}
function madd(x:number,y:number,z:number){
  const p=x*y,xh=upper(x),xl=x-xh,yh=upper(y),yl=y-yh;
  const residual=(((xh*yh-p)+xl*yh)+xh*yl)+xl*yl;
  const sum=p+z,error=Math.abs(z)>=Math.abs(p)?(z-sum)+p:(p-sum)+z;
  return sum+(residual+error);
}
const odd=[.3333333333333293,.14285714272503466,.09090887133436507,
  .06661073137387531,.049768779946159324,.016285820115365782];
const even=[-.19999999999876483,-.11111110405462356,-.0769187620504483,
  -.058335701337905735,-.036531572744216916];
const sine=[.00833333333332249,-.0001984126982985795,.0000027557313707070068,
  -2.5050760253406863e-8,1.58969099521155e-10];
const cosine=[.0416666666666666,-.001388888888887411,.00002480158728947673,
  -2.7557314351390663e-7,2.087572321298175e-9,-1.1359647557788195e-11];
function polynomial(x:number,c:number[]){
  let a=c[c.length-1];
  for(let j=c.length-2;j>=0;j--)a=madd(x,a,c[j]);
  return a;
}
const high=[0.4636476090008061,Math.PI/4,0.982793723247329,Math.PI/2];
const low=[2.2698777452961687e-17,3.061616997868383e-17,1.3903311031230998e-17,6.123233995736766e-17];
export function platformBearing(y:number,x:number){
  if(x<=0)return Math.atan2(y,x);
  if(y===0)return y;
  let r=Math.abs(y/x),k=-1;
  if(r>=2.4375){r=-1/r;k=3}
  else if(r>=1.1875){r=(r-1.5)/madd(1.5,r,1);k=2}
  else if(r>=.6875){r=(r-1)/(r+1);k=1}
  else if(r>=.4375){r=(2*r-1)/(2+r);k=0}
  const t=r*r,u=t*t;
  const a=t*polynomial(u,odd),b=u*polynomial(u,even);
  const value=k<0?madd(-r,a+b,r):high[k]-(madd(r,a+b,-low[k])-r);
  return y<0?-value:value;
}
function kernelSin(x:number,tail=0){
  const t=x*x,v=x*t,s=-.16666666666666632;
  const a=polynomial(t,sine);
  if(tail===0)return madd(v,madd(t,a,s),x);
  return x-madd(-v,s,madd(t,.5*tail-v*a,-tail));
}
function kernelCos(x:number,tail=0){
  const t=x*x;
  const a=t*polynomial(t,cosine);
  const b=madd(t,a,-x*tail);
  if(Math.abs(x)<.3)return 1-(.5*t-b);
  const q=Math.abs(x)>.78125?.28125:Math.floor(Math.abs(x)*2**21)/2**23;
  return (1-q)-((.5*t-q)-b);
}
// Reduce near pi/2 with one more split. Subtracting just the normal
// low part there could discard most of the bits of a near-zero cosine.
function reduceYaw(a:number,n=1){
  let hi=a-n*1.5707963267341256,lo=n*6.077100506506192e-11;
  // For n=1 use the trainer’s high-word test around pi/2. Other
  // quadrants are sampled only at nine-degree intervals.
  if(n===1?Math.floor(a*1048576)===0x1921fb:a===n*(Math.PI/2)){
    hi-=n*6.077100506303966e-11;lo=n*2.0222662487959506e-21;
  }
  const rem=hi-lo;
  return [rem,(hi-rem)-lo] as const;
}
export function yawSin(x:number){
  const a=Math.abs(x);
  if(a<2**-27)return x;
  if(a<=Math.PI/4)return kernelSin(x);
  if(a>1.9)return Math.sin(x);
  const [rem,tail]=reduceYaw(a);
  return Math.sign(x)*kernelCos(rem,tail);
}
export function yawCos(x:number){
  const a=Math.abs(x);
  if(a<=Math.PI/4)return kernelCos(x);
  if(a>1.9)return Math.cos(x);
  const [rem,tail]=reduceYaw(a);
  return Math.abs(rem)<2**-27?-rem:-kernelSin(rem,tail);
}

/** Right and left quadrants for the yards. Angles are bounded by pi
 * before a small random heading offset. Keep signed zero at the seam. */
export function yardBearing(y:number,x:number){
  if(!x||!y)return Math.atan2(y,x);
  if(x>0)return platformBearing(y,x);
  const offset=platformBearing(Math.abs(y),-x)-1.2246467991473532e-16;
  return y<0?offset-Math.PI:Math.PI-offset;
}

// Only the pilot's forty discrete directions are needed here. Splitting
// the nearest multiple of pi/2 keeps the residual accurate on the axes.
export function escapeHeading(k:number){
  const a=k*Math.PI/20;
  if(k<=5)return [yawCos(a),yawSin(a)] as const;
  const n=Math.round(k/10);
  const [rem,tail]=reduceYaw(a,n);
  const c=kernelCos(rem,tail),s=Math.abs(rem)<2**-27?rem:kernelSin(rem,tail);
  return n===1?[-s,c]:n===2?[-c,-s]:n===3?[s,-c]:[c,s];
}

// The autopilot runs once on the first 20 ms tick, then every 100 ms.
// Precompute 1 - exp(-dt * rate) at the two trained rates. A single ulp
// here can change the force sent straight into the double-precision solver.
export function escapeBlend(dt:number,escaping:boolean){
  if(dt===.1)return escaping?.5934303402594009:.3623718483782268;
  if(dt===.02)return escaping?.164729788588728:.08606881472877181;
  return 1-Math.exp(-dt*(escaping?9:4.5));
}
