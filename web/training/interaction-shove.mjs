// Match all starts and compare the 0.35 s after E to the unguarded branch.
// Report separation along the attack axis, including each participant's share.
import {experiment} from './interaction-rollout.mjs';
const [n='7',defense='shove']=process.argv.slice(2);
const lab=await experiment();
let tested=0,back=0,sep=0,changes=[];
for(let who=0;who<11;who++)for(let k=0;k<Number(n);k++){
  const task={seed:880100+57*k+who,who,seconds:4,trace:true};
  const q=lab.run(task),r=lab.run({...task,defense});
  const hit=r.events.find(e=>e.kind==='shove'||e.kind==='parry');
  if(!hit)continue;
  const frame=Math.floor((hit.t+.35)*50);
  if(frame>=q.frames.length)continue;
  const a=q.frames[frame],b=r.frames[frame];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
  const source=q.frames[Math.floor(hit.t*50)];
  const norm=[(source[4]-source[1])/source[6],(source[5]-source[2])/source[6]];
  const zombie=dot(norm,[a[1]-b[1],a[2]-b[2]]);
  const player=dot(norm,[b[4]-a[4],b[5]-a[5]]);
  const gap=zombie+player;
  sep+=gap;back+=zombie;tested++;changes.push(gap);
  console.log(JSON.stringify({seed:task.seed,id:r.id,defense,t:hit.t,zombie,player,gap,base:q.damage,end:r.damage,peak:r.power,blocked:r.shoves},(k,x)=>typeof x==='number'?+x.toFixed(5):x));
}
lab.close();
console.error({tested,displacement:back/tested,separation:sep/tested,median:changes.sort((a,b)=>a-b)[Math.floor(changes.length*.5)]});
