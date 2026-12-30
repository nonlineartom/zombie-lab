// Train shared hand movements on the complete encounter. Both zombies
// and the player's defence react online. Never select only the pairs that
// succeeded in closing, and never optimise a simulation force or threshold.
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {reachSize} from '../src/packReach.ts';
import {huntRandom} from '../src/huntRandom.ts';
import {search} from './pack-search.mjs';
import {experiment,moves} from './tandem-arena.mjs';
import {pairs} from './tandem-sample.mjs';

export const neutral=Array(reachSize).fill(0);
const sat=x=>Math.min(1,Math.max(0,x));
export function measure(r){
  const [a,b]=r.details,any=+(r.damage>0),both=a.hit*b.hit,chain=r.y[8];
  const [lowA,lowB]=[r.low,r.otherLow];
  const style=(z,i)=>{
    const role=r.roles[i];
    return role===0?.6*z.bite+.4*sat(z.damage/20):
      role===1?z.early:role===2?.7*z.grip+.3*z.repeat:
      .58*z.repeat+.42*z.hit*(1-z.blocked);
  };
  const shape=.5*(style(a,0)+style(b,1)),bites=a.bite+b.bite,grips=a.grip+b.grip;
  const damage=r.damage,first=r.first,low=.5*(lowA+lowB),repeat=a.repeat+b.repeat;
  const early=.5*(a.early+b.early);
  const reward=1.6*both+1.75*chain+.52*any+1.25*sat(damage/40)+.38*repeat+
    .15*bites+.17*grips+.85*shape+.68*early-4.5*low-.35*(+(lowA>.10)+ +(lowB>.10));
  return {reward,any,both,chain,first,damage,low,repeat,early,bites,grips,shape,social:r.social/r.active};
}
export function scenarios(held,step,n){
  const list=pairs.filter(t=>t.split===(held?'validation':'train')),count=held?list.length:3;
  const base=held?99601431:98216533+step*1501;
  const rng=huntRandom(base);
  const groups=Array.from({length:count},(_,j)=>list[((Math.floor(step/5)*3+j)*5+step%5)%list.length].pair);
  const shifts=groups.map(()=>Math.floor(rng()*moves.length));
  return Array.from({length:n},(_,i)=>{
    const j=i%count,k=Math.floor(i/count);
    return {pair:groups[j],seed:base+i,move:moves[(shifts[j]+k)%moves.length],
      guard:!!((k+j+Math.floor(k/moves.length)+step)%2),until:150};
  });
}
if(workerData?.type==='reach'){
  const lab=await experiment();
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    // Collate by pair so one physics world serves every perturbation.
    const out=Array(tasks.length);
    for(const group of Map.groupBy(tasks.keys(),i=>tasks[i].pair.join()).values()){
      for(const i of group){
        const t=tasks[i];
        out[i]=measure(lab.run({...t,shared:t.weights,detail:workerData.options.detail},undefined,true));
      }
    }
    parentPort.postMessage(out);
  });
}
if(isMainThread&&import.meta.main){
  const detail=!process.env.NO_PEERS;
  const held=new Set(scenarios(true,0,264).map(s=>s.pair.join()));
  assert.equal(held.size,22);
  assert.equal(new Set(Array.from({length:110},(_,i)=>scenarios(false,i+1,3)).flat().map(s=>s.pair.join())).size,110);
  await search(import.meta.url,'reach',{initial:neutral,bank:scenarios,
    defaults:{seed:+(process.env.SEED||450192),sigma:+(process.env.SIGMA||.66),
      rate:+(process.env.RATE||.57),detail},options:async cfg=>({detail:cfg.detail})});
}
