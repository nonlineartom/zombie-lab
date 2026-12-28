// Learn how much influence to give the gaze controller under contact loads.
// Both search workers run separate 11-body worlds and the same moving pilot.
import {Worker,workerData,parentPort} from 'node:worker_threads';
import {readFile,mkdir,writeFile,appendFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import assert from 'node:assert/strict';
import {loadCast,Horde} from '../src/hordeWorld.ts';
import {random} from './attention-rollout.mjs';
import {neckSize,attentionSize} from '../src/attention.ts';
const avg=rows=>rows.reduce((s,r)=>s+r,0)/rows.length;
const cap=x=>Math.max(0,Math.min(1,x));
if(workerData){
  const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
  const h=new Horde(mj,assets,0,undefined,true,0,true);
  function run({seed,weights,seconds}){
    h.reset(seed);h.attention.reset(weights);
    const ticks=Math.round(seconds*50);
    let up=0,view=0,fit=0,power=0,velocity=0,peak=0;
    const best=h.actors.map(()=>10);
    for(let j=0;j<ticks;j++){
      h.tick();
      if(j%5!==4)continue;
      for(let i=0;i<11;i++){
        const head=h.attention.heads[i],s=head.s,a=h.actors[i];
        head.sense();
        const effort=s.effort().power;
        peak=Math.max(peak,effort);power+=effort;
        velocity+=Math.hypot(a.vx,a.vy);
        if(!a.up)continue;
        up++;
        const el=Math.asin(head.up)/.54,az=Math.atan2(head.side,head.forward)/.73;
        const d=Math.hypot(el,az);
        fit+=Math.exp(-.46*d*d);
        if(d<=1)view++;
        best[i]=Math.min(best[i],Math.hypot(a.x-h.player.x,a.y-h.player.y));
      }
    }
    assert.equal(h.pack.sims[0].warningCount(),0);
    const n=11*Math.floor(ticks/5),fight=h.fight.measure;
    return {seed,reached:h.reached.size,visible:view/n,fit:fit/n,up:up/n,damage:fight.damage,grabs:fight.latches,mouths:fight.mouths,
      speed:velocity/n,near:avg(best.map(x=>cap((2.6-x)/2.3))),ramp:h.crossedRamp.size,power:power/n,peak};
  }
  parentPort.on('message',jobs=>{
    if(!jobs){h.dispose();parentPort.close();return}
    parentPort.postMessage(jobs.map(run));
  });
}else{
  const [name,base]=process.argv.slice(2);
  const {weights:initial}=JSON.parse(await readFile(base,'utf8'));
  const fixed=initial.slice(0,neckSize);
  let center=initial.length===attentionSize?initial.slice(neckSize):Array(attentionSize-neckSize).fill(0);
  const workers=Array.from({length:2},()=>new Worker(new URL(import.meta.url),{workerData:{role:'team'}}));
  const output=new URL('../../evidence/gaze/'+name+'/',import.meta.url);
  const seed=Number(process.env.SEED??96171),gens=Number(process.env.GENS??13),seconds=Number(process.env.LEN??10.4),pop=Number(process.env.POP??10),reps=Number(process.env.REPS??2),rnd=random(seed);
  const normal=()=>Math.sqrt(-2*Math.log(1-rnd()))*Math.cos(2*Math.PI*rnd());
  const score=r=>2.7*r.visible+1.8*r.fit+.83*r.up+.55*r.near+.18*r.speed+.15*cap(r.ramp/3)+
    .24*Math.min(r.reached,3)+.35*cap(r.grabs/2)+.17*cap(r.mouths)+.56*cap(r.damage/20)-.01*Math.max(0,r.peak-28);
  await mkdir(output,{recursive:true});
  await writeFile(new URL('config.json',output),JSON.stringify({seed,gens,seconds,pop,reps,base,fixed,center}));
  try{
    for(let gen=0;gen<gens;gen++){
      const sigma=.095+.53*(1-gen/gens);
      const seeds=Array.from({length:reps},()=>Math.floor(1e5+rnd()*8e5));
      const candidates=[center];
      while(candidates.length<pop){
        const dir=center.map(()=>normal()*sigma);
        candidates.push(center.map((x,i)=>x+dir[i]));
        if(candidates.length<pop)candidates.push(center.map((x,i)=>x-dir[i]));
      }
      const jobs=candidates.flatMap(c=>seeds.map(seed=>({seed,weights:[...fixed,...c],seconds})));
      const splits=await Promise.all(workers.map((w,i)=>new Promise((resolve,reject)=>{
        w.once('error',reject);w.once('message',r=>{w.off('error',reject);resolve(r)});
        w.postMessage(jobs.filter((_,j)=>j%2===i));
      })));
      const rows=jobs.map((_,j)=>splits[j%2][Math.floor(j/2)]);
      const ranking=candidates.map((select,i)=>{
        const episodes=rows.slice(i*reps,(i+1)*reps);
        return {select,episodes,score:avg(episodes.map(score))-.045*avg(select.map(v=>v*v))};
      });
      const current=ranking[0];
      ranking.sort((a,b)=>b.score-a.score);
      const m=Math.ceil(pop*.25);
      center=center.map((x,j)=>x*.26+.74*ranking.slice(0,m).reduce((s,r,k)=>s+r.select[j]*(m-k),0)*2/m/(m+1));
      const latest={gen,weights:[...fixed,...center]};
      await writeFile(new URL('latest.json',output),JSON.stringify(latest));
      await appendFile(new URL('logs.jsonl',output),JSON.stringify({latest,current,ranking})+'\n');
      console.log(gen,...[current.score,ranking[0].score,...center].map(x=>x.toFixed(3)));
    }
  }finally{workers.forEach(w=>w.postMessage(null))}
}
