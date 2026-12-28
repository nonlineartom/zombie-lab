// Test how fragile the selected training start is. Independently offset each
// spawn along both axes BEFORE Pack.reset. Reject any overlap, and compare
// from rest for the original weights and the trained response.
import assert from 'node:assert/strict';
import {mixedRigs} from '../src/packIntent.ts';
import {checkStart,checkEnd,encode,laboratory} from './siege.mjs';
const lab=await laboratory(),assembly=[0,1,2,3,4,5,6,7,8,9,10,...mixedRigs];
const seed=20197917;
const n=Number(process.argv[2]??8),first=Number(process.argv[3]??1);
const scene={mode:'tangle',assembly,dense:true,policy:'platform',brace:true};
const run=async fit=>{
  const h=await lab({...scene,fit});
  const reset=h.pack.reset.bind(h.pack);
  let shift;
  h.pack.reset=(x,y,p,...args)=>reset(x,y,p.map((a,i)=>({...a,x:a.x+shift[i][0],y:a.y+shift[i][1]})),...args);
  return {
    trial(offsets){
      shift=offsets;h.reset(seed);
      const hash=checkStart(h);assert.equal(h.startDraws,1);
      for(let i=0;i<650;i++)h.tick();
      checkEnd(h);
      const {teenPeak,both,teenBases,footTime,palmBases,handTime}=h.trial.stack.stats();
      return {hash,teenPeak,footTime,teenBases,both,handTime,palmBases,hit:h.trial.strike};
    },dispose:()=>h.dispose()
  };
};
const plain=await run(undefined),trained=await run('tangle-palm');
try{
  for(let index=first;index<first+n;index++){
    let u=711711+index*1919;
    const random=()=>((u=(Math.imul(u,1664525)+1013904223)>>>0)/2147483648)-1;
    const vectors=assembly.map(()=>[random(),random()]);
    for(const mm of index===1?[0,1,5,15]:[1,5,15]){
      const offsets=vectors.map(r=>r.map(x=>x*mm/1000));
      const off=plain.trial(offsets),on=trained.trial(offsets);
      assert.equal(off.hash,on.hash);
      if(!mm){
        assert.equal(on.hash,2244618747);assert(on.teenPeak>.33&&off.teenPeak<.08);
        assert(on.teenBases.length>=2&&on.palmBases.includes(19));
      }
      console.log(encode({index,mm,off,on}));
    }
  }
}finally{plain.dispose();trained.dispose()}
