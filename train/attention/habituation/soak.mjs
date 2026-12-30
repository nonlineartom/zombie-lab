// Compare the same evidence after six and one hundred inspections.
// Nothing is inferred from the number of elapsed simulation steps.
import assert from 'node:assert/strict';
import {sensitised,seeds} from './weights.mjs';
import {group,A,B} from './trial.mjs';

for(const fit of seeds){
  const {a,m}=group(3,902,sensitised(fit),{rate:.96});
  m.assign(1,.02);
  const features=new Float32Array(17);
  features[2]=.95;features[4]=.72;features[5]=.85;
  const pulse=(i,key,t,signature=A)=>{
    for(let j=0;j<11;j++)a.hear(i,{key,x:5,y:4,level:.85,signature});
    const k=a.tracks.find(i,key,t);
    assert(k>=0);
    const result=m.score(i,k,0,0,0,features);
    return {used:m.comparisons[k],result:result?Array.from(result):[0,0,0]};
  };
  let t=0;
  const history=[];
  for(let j=0;j<100;j++){
    const current=[];
    for(let i=0;i<3;i++){
      const state=pulse(i,j+1,t);
      assert.equal(state.used,Math.min(6,j));
      assert(a.reject(i,j+1));
      current.push(state);
    }
    history.push(current);
    a.advance(8);t+=8;
  }
  // Walkers 0 and 1 now receive six true confirmations. Walker 2
  // hears only a different signature at the same place for six bouts.
  const reversal=[];
  for(let j=0;j<6;j++){
    const step=[];
    for(let i=0;i<3;i++){
      const state=pulse(i,101+j,t,i===2?B:A);
      assert.equal(state.used,6);
      step.push(state);
      if(i===2)assert(a.reject(i,101+j));else assert(a.confirm(i,101+j));
    }
    reversal.push(step);
    a.advance(8);t+=8;
  }
  for(let i=0;i<2;i++){
    for(let j=6;j<100;j++)assert.deepEqual(history[j][i],history[6][i]);
    assert.deepEqual(history[6][i],reversal[0][i]);
  }
  const confirmed=pulse(0,107,t),displaced=pulse(2,107,t);
  assert(confirmed.result[2]>.7);
  assert(reversal[0][0].result[2]<-.7);
  assert(Math.abs(displaced.result[2])<.08);
  assert(Math.abs(displaced.result[0])<.08);
  console.log(JSON.stringify({fit,after6:history[6][0].result[2],
    after100:reversal[0][0].result[2],afterSixFinds:confirmed.result[2],
    afterSixUnrelated:displaced.result[2]}));
}
