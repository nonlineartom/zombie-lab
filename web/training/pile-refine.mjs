// Local search over initial conditions. Controller parameters and applied
// actions, muscle limits and available contacts are never selected here.
import {pileLab} from './pile.mjs';
import {readFileSync} from 'node:fs';
const opts=JSON.parse(process.argv[2]||'{}'),seeds=(opts.files??['low-3114436873','low-1977272317','low-2563786481']).map(stem=>JSON.parse(readFileSync(new URL('../../evidence/pile/'+stem+'.json',import.meta.url))));
let state=opts.start??734;
function rnd(){state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;}
function jitter(){return (rnd()+rnd()+rnd()-1.5)*2}
const score=d=>d.maxUpX+1.7*d.maxLift+d.bestZ+Math.min(2,d.deckSteps*.07)+d.deckMax+(d.loaded.length>=2?.4:0)-(d.low?.3:0)
  +(opts.focus?.025*d.deckSteps+(d.hit?.45:0)-(d.low?.5:0):0);
for(const height of opts.heights??[opts.height??.48]){
 const {run,h}=await pileLab({...seeds[0],...opts,height});
 try{
  const pop=[];
  for(let i=0;i<(opts.count??75);i++){
   const start=seeds[i%seeds.length],local=pop.length>12&&rnd()<.58;
   const z=local?pop[Math.floor(rnd()**2*8)].desc:start;
   const scale=(opts.scale??1)*(local?.45:1)*(opts.focus?10**(-rnd()*6):1);
   const c={...z};
   if(i>=seeds.length){
    c.x+=scale*jitter()*.070;c.y+=scale*jitter()*.033;
    c.yaw+=scale*jitter()*.023;
    c.speed=Math.min(1.3,c.speed+scale*jitter()*.042);
    if(rnd()<.28)c.playerY+=scale*jitter()*.072;
    if(!opts.focus&&rnd()<.22)c.policy=['footing','pressure','brace'][Math.floor(rnd()*3)];
    if(opts.varyFilter)c.groundAlpha=Math.max(.01,Math.min(1,(z.groundAlpha??.55)+scale*jitter()*.3));
   }
   const d=run(c,opts.seconds??5.8,opts.screen);pop.push(d);pop.sort((a,b)=>score(b)-score(a));
   console.log(JSON.stringify(d));
   if(d.deckMax>.4&&d.deckSteps>=22&&d.hit&&d.loaded.length>1&&!d.low&&!opts.full)break;
  }
 }finally{h.dispose()}
}
