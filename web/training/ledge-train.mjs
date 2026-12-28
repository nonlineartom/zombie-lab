// Elitist evolutionary search over a shared bilateral motor policy. Snapshot
// before the very first nonzero input. Always re-evaluate winners from rest.
import {root,read,ledgeLab} from './ledge.mjs';
import {handFeatures,handWeights} from '../src/handSupport.ts';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [name,source,settings]=process.argv.slice(2);
const opts=JSON.parse(settings||'{}'),src=await read(source);
const {gate=.14,range=2.25,roll=2.3,seed=87121,n=620,goal='palm',init=false}=opts;
assert.equal(src.cfg.active,5,'Train the teenager in this climbing lab');
const o={...src,gate,range,allowRecovery:opts.recover,trackReach:goal==='loaded'};
const {h,branch,run,reset}=await ledgeLab(o);
let state=seed;
const u=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
const gauss=()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());
const base=init?src.weights:Array(handWeights).fill(0);
const start=branch(),end=start.t+roll;
const best=[],archive=new Map(),limit=(x,b)=>Math.min(b,Math.max(-b,x));
const high=goal==='high'||goal==='loaded';
function rate(a){
  const cost=.14*Math.max(0,a.peak-22)+.04*Math.max(0,a.force-2.8)+(a.low?1.8:0);
  if(goal==='loaded'){
    const r=a.reach;
    const support=2.4*Math.min(.39,r.peakLift)+.5*Math.min(1,a.hand.load);
    const strike=!r.accepted?0:8+4*Math.min(.25,r.accepted)*10+5*Math.min(.16,r.longest)*10+
      1.7*Math.min(1,r.impulse/3)+1.3*Math.min(1,r.best.up)-12*Math.max(0,r.best.deep-.009);
    return support+strike+15*(2.6-a.hand.gap)+2.1*a.hand.height-cost;
  }
  if(high)return 13*(2.8-a.hand.gap)+2.5*(a.hand.height-2.3)+1.1*a.hand.lift+Math.min(2,a.hand.link)+(a.hit?18:0)-cost;
  const strong=a.first&&a.startX<.20;
  const load=Math.min(.18,a.weightTime);
  const grip=Math.min(.18,a.maxGrip);
  const quality=strong?Math.min(1,load*13+grip*5):0;
  const travel=Math.min(a.maxX,.55)+1.6*a.maxZ;
  const step=Math.min(.45,a.top)+Math.min(.30,a.held);
  if(goal==='balance'){
    const brace=Math.min(1,a.driveTime/.115,a.motorNs/10,a.armJ/1.5);
    const advance=Math.min(.75,a.stableX)+Math.min(.43,a.stableHeight)+2.4*a.stableTop;
    return 2*advance+Math.min(4,a.stableCarry)*.6+Math.min(.4,a.stableDeck)*12+
      (a.stun?.15:1)*(brace*(.9+12*Math.min(.23,a.driveRise))+5*step+Math.max(0,a.clear))+
      (a.stun?-1.4:.4)-.12*Math.max(0,a.peak-21)-.10*Math.max(0,a.force-3);
  }
  if(goal==='steady'){
    const stableGrip=Math.min(1,a.driveTime/.125,a.motorNs/8,a.armJ/2.5);
    const progress=Math.min(.7,a.maxX)+Math.min(1.2,a.upright)+1.85*Math.min(1.25,a.clear);
    const push=stableGrip*(.9+13*Math.min(.22,a.driveRise)+5*Math.min(.25,a.driveTravel))+
      2*Math.min(.2,a.powered)+2.7*Math.min(.55,a.alt);
    return progress+2.5*Math.min(.65,a.maxZ)+push+.55*Math.min(3,a.loaded.length)
      +.9*Math.min(.35,a.maxKnee)+2.85*Math.min(.6,a.feet)+12*step+(a.held>.2&&a.hit?2:0)
      +(!a.stun&&a.held>.15?4:0)-.12*Math.max(0,a.peak-21)-.2*Math.max(0,a.force-3)
      -1.4*Math.min(1,a.stun*3);
  }
  if(goal==='clamber'||goal==='push'){
    const useful=Math.min(1,a.activeBest*8,a.activeNs/9);
    const raise=2.3*a.upright+2.7*a.clear+1.7*a.maxZ+Math.min(.7,a.maxX);
    const loaded=2.6*useful+8*Math.min(.17,a.activeRise)+1.8*Math.min(.34,a.activeTravel)+
      .68*Math.min(.3,a.weightTime)+.56*Math.min(.32,a.maxKnee);
    const motor=Math.min(1,a.driveTime*7,a.motorNs/16,a.armJ/4);
    const push=goal==='push'?motor*(2.2+13*Math.min(.24,a.driveRise)+5*Math.min(.3,a.driveTravel))
      +.7*Math.min(.3,a.powered)-1.65*Math.min(1,a.stun):0;
    return push+loaded+raise*(1+.38*useful)+12*step+(a.held>.20&&a.hit?4:0)
      +2.3*Math.min(.60,a.feet)+.46*a.loaded.length-.15*Math.max(0,a.peak-21)-.18*Math.max(0,a.force-2.8)
      -Math.min(.62,a.stun)*.6;
  }
  const vault=strong?Math.min(.63,a.assist)+a.maxUp+Math.min(.35,a.gripX)+1.7*Math.min(.32,a.gripUp):0;
  return 1.55*travel+1.5*quality+grip*3+3.5*vault+1.25*Math.max(-1,a.progress)+2.5*(a.standing?a.z:0)+
    quality*(8*step+2.5*vault+15*Math.min(.085,a.work)+1.1*a.alt+2*Math.min(.30,a.feet))+
    (a.hit&&a.top>.2?2:0)+step*10-cost;
}
const concise=a=>[a.maxX,a.maxZ,a.hand.gap,a.first,a.maxGrip,a.weightTime,a.gripUp,a.maxUp,a.top,a.held,a.peak,a.hit?.t].map(x=>x===undefined?'-':x.toFixed(3)).join(' ');
try{
 const t0=Date.now();
 console.log(name,'start',start.t.toFixed(3),'end',end.toFixed(3),'goal',goal);
 for(let i=0;i<n;i++){
   const pick=()=>best[Math.floor(u()**2*Math.min(best.length,10))]?.weights??base;
   const parent=i<28||u()<.044?base:(u()<.12?[...archive.values()][Math.floor(u()*archive.size)].weights:pick());
   const scale=(opts.amp??1)*(i<30?.31:.04+.21*u()**2)*(1-.68*i/n)*(i<30?1:u()<.15?2:1);
   const arms=u()<(high?.59:.28),channel=u()<.28?Math.floor(u()*10):-1;
   const group=i&&u()<.13?pick():null;
   const weights=parent.map((x,j)=>{
     const k=Math.floor(j/handFeatures);
     if(!i||channel>=0&&k!==channel||arms&&k>=4||u()<.30)return x;
     const y=group?(group[j]+x)/2:x;
     return limit(y+gauss()*scale*(j%handFeatures===0?1.6:1),3.5);
   });
   const a=start.roll(weights,end,true),score=rate(a);
   const row={cfg:o.cfg,gate,range,weights,i,score,result:a,source,opts};
   const cell=goal==='balance'?[Math.floor(a.stableX*6),Math.floor(a.stableHeight*10),Math.floor(a.driveTime*10)].join(' '):high?[Math.floor(a.hand.gap*10),Math.floor(a.hand.lift*10)].join(' '):[Math.floor(a.maxX*3),Math.floor(a.maxUp*10),Math.floor(a.maxGrip*8)].join(' ');
   if(!archive.has(cell)||archive.get(cell).score<score)archive.set(cell,row);
   if(!i||score>best[0].score){
     console.log(i,score.toFixed(4),concise(a));
     await writeFile(new URL(name+'.json',root),JSON.stringify(row));
   }
   best.push(row);best.sort((a,b)=>b.score-a.score);if(best.length>16)best.pop();
   if(i%100===99)console.log('samples',i+1,'seconds',(Date.now()-t0)/1000,'cells',archive.size);
 }
 const w=best[0];reset(w.weights);
 const plain=run(end,true);
 console.log('replayed',rate(plain),concise(plain));
 assert.deepEqual(plain,w.result);
 const full=run(Math.max(end,9));
 console.log('extended',concise(full));
 await writeFile(new URL(name+'-pool.json',root),JSON.stringify(best));
}finally{h.dispose()}
