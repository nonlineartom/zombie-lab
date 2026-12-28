// Population-based reinforcement learning for the local swarm decisions.
// One set of weights serves every actor. Antithetic perturbations play the
// same geometries and escape attempts. The development seeds never enter
// the gradient. Only the independent tests use recorded lab trajectories.
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {swarmInputs,swarmHidden,swarmSize} from '../src/swarmNet.ts';
import {rngFor,play,score} from './swarm-arena.mjs';
import {surge} from './shock-arena.mjs';
import {outbreak} from './fever-arena.mjs';
import {collective} from './collective-arena.mjs';
import {school,tuition,challenge} from './wild-arena.mjs';
import {hunt,packScore} from './pack-arena.mjs';
import assert from 'node:assert/strict';
const vec=()=>new Float32Array(swarmSize);
if(!isMainThread){
  parentPort.on('message',({spec,w})=>{
    const wild=spec[0].wild;
    if(spec[0].shocks){
      const outcomes=spec.map(c=>surge(c,w));
      parentPort.postMessage({outcomes,grades:outcomes.map(a=>a.grade)});return;
    }
    if(wild==='fever'){
      const outcomes=spec.map(c=>outbreak(c,w));
      parentPort.postMessage({outcomes,grades:outcomes.map(a=>a.grade)});return;
    }
    if(spec[0].mill){
      const outcomes=spec.map(c=>collective(c,w));
      parentPort.postMessage({outcomes,grades:outcomes.map(a=>a.grade)});return;
    }
    if(spec[0].causal){
      const outcomes=spec.map(c=>challenge(c,w));
      parentPort.postMessage({outcomes,grades:outcomes.map(a=>a.grade)});return;
    }
    if(wild){
      const outcomes=spec.map(c=>school(c,w));
      parentPort.postMessage({outcomes,grades:outcomes.map(a=>tuition(a,wild))});return;
    }
    const packs=!!spec[0].packs;
    const outcomes=spec.map(c=>packs?hunt(c,w):play(c,w));
    parentPort.postMessage({outcomes,grades:outcomes.map(packs?packScore:score)});
  });
}else{
  const [id='flock1',json='{}']=process.argv.slice(2),args=JSON.parse(json);
  const {threads=8,iters=160,pairs=16,seed=19877811,prior,lr=.039,sigma=.18,large=false,ingress=false,pilot=false,packs=false,pulses=false,wild,causal=false,mill=false,shocks=false}=args;
  assert.ok(threads>0&&threads<=12&&pairs>=3&&iters>0);
  await mkdir('results',{recursive:true});
  const start=Date.now();
  const workers=Array.from({length:threads},()=>new Worker(new URL(import.meta.url)));
  let episodes=0,actions=0,seconds=0;
  const batch=async(jobs)=>{
    let index=0;
    const result=[];
    async function run(worker){
      while(index<jobs.length){
        const j=index++,job=jobs[j];
        result[j]=await new Promise((ok,fail)=>{
          const done=v=>{worker.off('error',fail);ok(v)};
          worker.once('message',done);worker.once('error',fail);worker.postMessage(job);
        });
        const repeats=causal?2:1;
        episodes+=repeats*job.spec.length;
        for(const a of job.spec){actions+=repeats*Math.floor(a.count*(a.seconds-1/a.hz)*5);seconds+=repeats*a.seconds}
      }
    }
    await Promise.all(workers.map(run));
    return result;
  };
  const rng=rngFor(seed),normal=()=>Math.sqrt(-2*Math.log(1-rng()))*Math.cos(6.283185307179586*rng());
  const reward=grades=>grades.reduce((a,b)=>a+b,0)/grades.length;
  const policy=vec(),m=vec(),v=vec();
  if(prior)policy.set(JSON.parse(await readFile('results/'+prior+'.json','utf8')).weights);
  else for(let i=0;i<swarmInputs*swarmHidden;i++)policy[i]=normal()*.31;
  if(causal&&!prior){
    // Initial diversity includes both excitation and slower inhibition.
    // Every coefficient is then free to change, including all signs.
    assert.equal(wild,'echo');
    const row=(j,entries)=>{for(const [k,v] of entries)policy[j*swarmInputs+k]=v};
    row(0,[[0,-.17],[2,.12],[5,.03],[8,.10],[11,1.42],[12,.57],[13,-2.55]]);
    row(1,[[0,-.15],[2,.11],[6,.21],[11,.87],[12,1.24],[13,-2.21]]);
    const y=swarmInputs*swarmHidden;
    policy[y+2*(swarmHidden+1)]=1.51;policy[y+2*(swarmHidden+1)+1]=1.86;
    policy[y+4*(swarmHidden+1)]=1.79;policy[y+4*(swarmHidden+1)+1]=1.18;
  }
  const test=Array.from({length:12},(_,j)=>({seed:398350+j*45983,style:j%5,layout:j%3,hz:30,count:[216,450,864,216][j%4],seconds:14}));
  if(large)for(let k=0;k<8;k++)test.push({
    seed:77082711+k*1673,style:k%5,layout:k%3,hz:30,
    count:[1200,2400,4000,5989][k%4],seconds:15
  });
  if(packs)for(const t of test){
    t.packs=true;t.seconds=22;t.hz=20;
  }
  if(pulses){
    assert.ok(packs&&large);
    for(let i=0;i<test.length;i++){
      const q=test[i];q.pulses=true;q.seconds=i<12?32:47;
      if(i%3===1)q.style=5;
    }
  }
  if(ingress)for(const t of test)t.ingress=true;
  if(pilot){
    assert.ok(ingress&&large,'Pilot trials use the encounter curriculum and a large crowd');
    for(let i=0;i<test.length;i++)if(i>=12||i%3===0)test[i].pilot=true;
  }
  if(wild){
    for(let k=0;k<test.length;k++){
      const a=test[k];a.wild=wild;a.seconds=k<12?18:22;
      if(k%3===1)a.style=5;
    }
  }
  if(wild==='fever')for(let k=0;k<test.length;k++){
    const a=test[k];a.count=[317,612,1002,2012][k%4];a.seconds=24;
  }
  if(shocks)for(let k=0;k<test.length;k++){
    const a=test[k];a.shocks=true;a.count=[318,610,1024,2320][k%4];a.seconds=32;
  }
  if(mill)for(let k=0;k<test.length;k++){
    const a=test[k];a.mill=true;a.count=[197,441,733,1413][k%4];a.seconds=23;
  }
  if(causal)for(let k=0;k<test.length;k++){
    const a=test[k];a.causal=true;a.count=[164,283,512,968][k%4];a.seconds=23;
  }
  let peak=-Infinity,champion;
  const dev=async(iter,weights)=>{
    const r=await batch(test.map(c=>({spec:[c],w:weights})));
    const scores=r.map(a=>a.grades[0]),grade=large?.32*reward(scores.slice(0,12))+.68*reward(scores.slice(12)):reward(scores);
    const stats=Object.fromEntries(Object.keys(r[0].outcomes[0]).map(k=>[k,+reward(r.map(a=>a.outcomes[0][k]).filter(Number.isFinite)).toFixed(5)]));
    const elapsed=(Date.now()-start)*.001;
    const row={iter,grade,stats,scores,elapsed,episodes,actions,seconds};
    console.log('dev',JSON.stringify(row));
    if(grade>peak){
      peak=grade;champion={...row,weights:[...weights]};
      const dest='results/'+id+'.json';
      await writeFile(dest+'.tmp',JSON.stringify({id,args,seed,...champion}));
      await rename(dest+'.tmp',dest);
    }
  };
  try{
    console.log('run',id,JSON.stringify({iters,pairs,threads,seed,lr,sigma,large,prior,wild,causal,mill,shocks}));
    await dev(0,policy);
    for(let j=0;j<iters;j++){
      const rate=lr*(1-.78*j/iters),step=sigma*(1-.70*j/iters);
      const spec=Array.from({length:large?3:2},(_,k)=>{
        const dense=large&&k===2;
        const count=dense?[1200,2400,5989,1200][j%4]:[128,200,320,512,200,320,128][(j+k*3)%7];
        if(wild==='fever')return {wild,seed:Math.floor(rng()*2e9)+1300000,
          count:[279,529,360,1150,411,726,310,518][(j+4*k)%8],
          seconds:19+(j+k)%7,hz:20,style:(j+3*k)%6,layout:(j+k)%3};
        if(shocks)return {wild,shocks,seed:Math.floor(rng()*2e9)+1300000,
          count:[215,567,337,293,461,912][(j+3*k)%6],seconds:28+(j+k)%8,hz:(j+k)%8===0?30:20,
          style:k===0&&j%2===0?5:(j+3*k)%6,layout:(j+k)%3};
        if(mill)return {wild,mill,seed:Math.floor(rng()*2e9)+1300000,
          count:[227,521,344,291,430,728][(j+3*k)%6],
          seconds:17+(j+k)%6,hz:20,style:(j+2*k)%6,layout:(j+k)%3};
        if(causal)return {wild,causal,seed:Math.floor(rng()*2e9)+1300000,
          count:[134,256,344,189,238,445][(j+3*k)%6],
          seconds:18+(j+k)%4,hz:20,style:(j+2*k)%6,layout:(j+k)%3};
        if(wild)return {wild,seed:Math.floor(rng()*2e9)+1300000,
          count:dense?[860,1170,820,2400,980,1140,1350,1740][j%8]:[154,238,321,470][(j+k)%4],
          seconds:dense?19:14+(j+k)%5,hz:(j+k)%7===0?30:20,style:(j+3*k)%6,layout:(j+k)%3};
        if(pulses)return {packs,pulses,seed:Math.floor(rng()*2e9)+1300000,
          count:dense?[1370,2430,1170,3600,1750,5977,1500,2680][j%8]:[226,468,638,370][(j+k)%4],
          seconds:dense?42+(j%4):29+(j+k)%7,hz:20,style:k===0?5:(j+k)%3===0?5:(j+3*k)%5,layout:(j+k)%3};
        if(packs)return {packs,seed:Math.floor(rng()*2e9)+1300000,
          count:dense?[1170,2430,1170,3600,1170,5977,1350,2680][j%8]:[156,420,648,250][(j+k)%4],
          seconds:dense?21:14+(j+k)%6,hz:20,style:(j+k)%5,layout:(j+k)%3};
        return {ingress,pilot:pilot&&(dense||k===0&&j%2===0),seed:Math.floor(rng()*2e9)+1300000,seconds:dense?15:10+(j+k)%5,hz:dense||j%6===4?30:20,
          count,style:(j+3*k)%5,layout:(j+k)%3};
      });
      const dir=Array.from({length:pairs},()=>vec().map(()=>normal()));
      const jobs=[];
      for(const a of dir)for(const s of [1,-1])jobs.push({spec,w:policy.map((x,i)=>x+s*step*a[i])});
      const grades=(await batch(jobs)).map(v=>v.grades);
      // Rank each scenario within a generation. High baseline rewards in
      // a crowded scene cannot swamp a smaller or more difficult layout.
      const credit=new Float32Array(pairs);
      for(let k=0;k<spec.length;k++){
        const order=jobs.map((_,i)=>i).sort((a,b)=>grades[a][k]-grades[b][k]);
        for(let i=0;i<order.length;){
          let end=i+1;
          while(end<order.length&&grades[order[end]][k]===grades[order[i]][k])end++;
          const rank=(i+end-1)/(order.length-1)-1;
          while(i<end){const a=order[i++];credit[a>>1]+=(a%2?-1:1)*rank*(wild&&large?(k===2?.46:.27):large?(k===2?.64:.18):1/spec.length)}
        }
      }
      for(let i=0;i<policy.length;i++){
        let g=0;
        for(let u=0;u<pairs;u++)g+=dir[u][i]*credit[u]/pairs;
        m[i]=m[i]*.87+g*.13;v[i]=v[i]*.98+.02*g*g;
        policy[i]=Math.max(-3,Math.min(3,policy[i]*.9996+rate*(m[i]/(1-.87**(j+1)))/Math.sqrt(v[i]/(1-.98**(j+1))+1e-6)));
      }
      if(j%3===0)console.log('train',j+1,reward(grades.map(reward)).toFixed(4),episodes,Math.round((Date.now()-start)*.001));
      if(j===0||(j+1)%8===0||j+1===iters)await dev(j+1,policy);
      if((j+1)%24===0&&champion.iter<j-20)policy.set(champion.weights);
    }
    console.log('complete',JSON.stringify({iter:champion.iter,peak,episodes,actions,seconds,elapsed:(Date.now()-start)*.001}));
  }finally{await Promise.all(workers.map(w=>w.terminate()))}
}
