// Inspect true world-space supports at the wall, never infer these from frame overlap.
import {resources,makeTrial} from './evaluate.mjs';
import {readFile} from 'node:fs/promises';
const [model,seed,actor,start,end]=process.argv.slice(2);
const ck=JSON.parse(await readFile(model,'utf8'));
const [mj,assets]=await resources();
const w=await makeTrial(mj,assets);
w.reset(Number(seed??ck.r.seed),false,ck.weights);
const {pack:p,trial:t}=w,i=Number(actor??8),s=p.sims[i];
const xyz=(j)=>Array.from(s.data.geom_xpos.slice(j*3,j*3+3)).map(x=>+x.toFixed(2));
const limbs=['l_foot_in','r_foot_in','r_hand','l_hand'].map(k=>mj.mj_name2id(p.model,5,k+s.suffix));
const print=(p)=>p.map(x=>x.toFixed(2)).join(' ');
for(let k=0;k<Number(end??10)*50;k++){
  w.tick();
  if(w.time<Number(start??0)||k%Number(process.env.STRIDE??5)!==4%Number(process.env.STRIDE??5))continue;
  const j=i*11,loads=t.core.slice(j,j+11).map((v,idx)=>v>.03?idx+'='+v.toFixed(2)+'@'+t.heights[j+idx].toFixed(2):'').filter(Boolean);
  console.log(w.time.toFixed(2),print(s.pelvisPos()),'feet/hand',...limbs.map(g=>g<0?'null':print(xyz(g))),loads.join(' '));
}
console.log(t.bestLift,t.best);
