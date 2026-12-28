// Seeded quality-diversity search over a shared, closed-loop motor residual.
// Gameplay never reads this optimiser, only the selected policy coefficients.
import {mkdir,writeFile,rename,appendFile,readFile} from 'node:fs/promises';
import {pool} from './evaluate.mjs';
import {nFeature as F,nOutput as K,nWeights} from '../src/platform.ts';
const [name='climb',src]=process.argv.slice(2);
const env=process.env,seed=+(env.SEED??1931);
let state=seed;
function random(){state=(Math.imul(1664525,state)+1013904223)|0;return (state>>>0)/4294967296}
const norm=()=>Math.sqrt(-2*Math.log(1-random()))*Math.sin(Math.PI*2*random());
const {weights:init}=src?JSON.parse(await readFile(src,'utf8')):{weights:Array(nWeights).fill(0)};
const out='../evidence/platform/'+name;
await mkdir(out,{recursive:true});
async function save(name,obj){const path=out+'/'+name+'.json';await writeFile(path+'.tmp',JSON.stringify(obj));await rename(path+'.tmp',path)}
const p=pool();
const gens=+(env.GENS??45),pop=+(env.POP??24),reps=+(env.REPS??2),seconds=+(env.SECONDS_EACH??10);
const index=+(env.WHO??-1),warm=index>=0,kind=env.GOAL??'reach';
const archive=new Map(),discoveries=new Set();
let centre=init.slice(),all=-Infinity,frontier=20,high=0,close=20;
function stats(r){
  if(r.init.length)return -100;
  const best=r.best, lift=r.bestLift, s=r.supported;
  const elevation=Math.min(.95,lift.lift);
  const supported=Math.max(0,1.95-s.gap);
  const reach=3-best.gap;
  const top=r.each.map(e=>e.gap).sort((a,b)=>a-b).slice(0,3);
  const team=3-top.reduce((a,b)=>a+b)/top.length;
  const fresh=r.novelty?1/Math.sqrt(1+(archive.get(key(r))?.seen??0)):0;
  const novel=fresh*.12+Math.min(.1,.03*r.novelty);
  const cost=Math.min(.6,Math.max(0,r.power-29)*.008)+Math.max(0,r.mean-5.8)*.035;
  const liftBonus=elevation*1.45+Math.min(.65,supported)*.50;
  const goal=r.assisted?12:r.contact?3:0;
  if(kind==='transfer'){
    // A random field is usually a miss. Reward standing, load and reduced
    // gap together, so toppling the entire cast stops looking attractive.
    const height=Math.max(0,Math.min(1,best.height-2.15));
    const upright=r.steady/r.each.length;
    return goal+novel+4.2*elevation+2.4*supported+1.25*r.progress+
      .67*reach+.42*team+.80*height+1.35*upright-cost;
  }
  const gain=(kind==='climb'?r.progress*3+2.4*supported+.17*team+.24*reach+1.4*elevation:kind==='reach'?1.6*reach+.95*team+.47*supported+.6*elevation:
    kind==='lift'?liftBonus+.58*team+.43*supported+.16*reach:
    1.7*supported+.55*team+.76*reach+1.2*elevation);
  return (kind==='hand'?3*(3-r.hand.gap)+.5*reach:gain)+novel-cost+goal;
}
const key=r=>kind==='climb'&&r.progress>0&&!r.novelty?'load-'+r.attempt.i+'-'+Math.floor(r.progress*4):r.novelty?'lift-'+r.supported.i+'-'+Math.min(5,Math.floor(r.bestLift.lift*6))+'-'+Math.floor(r.supported.gap*2):'reach-'+r.best.i+'-'+Math.floor(r.best.gap*4);
const brief=r=>({seed:r.seed,progress:r.progress,attempt:r.attempt,best:r.best,hand:r.hand,supported:r.supported,bestLift:r.bestLift,contact:r.contact,assisted:r.assisted,power:r.power,mean:r.mean,init:r.init,novelty:r.novelty});
try{
  await save('run',{seed,gens,pop,reps,seconds,index,kind,src,init});
  for(let gen=1;gen<=gens;gen++){
    const bank=[...archive.values()].filter(b=>b.r.novelty>0||b.r.best.gap<1);
    const seeds=Array.from({length:reps},()=>Math.floor(random()*50000)+(kind==='transfer'?250000:500));
    const sigma=+(env.SCALE??1)*(.5+.5*Math.cos(gen/gens*Math.PI*.65));
    const popW=[centre];
    for(let i=1;i<pop;i++){
      const from=bank.length&&random()<.28?bank[Math.floor(random()*bank.length)].weights:centre;
      const w=from.slice(),scale=sigma*(random()<.24?.29:1);
      const focus=random()<.42?1:random()<.4?2:0;
      for(let k=0;k<K;k++){
        if(focus===2&&k<4||focus===1&&k>4)continue;
        if(warm&&k>=5&&k<10)continue;
        const strength=(k<4?.50:k===4?.32:k<10?.24:.52)*scale;
        for(let j=0;j<F;j++){
          if(random()<(gen<4?.10:.24))continue;
          w[k*F+j]+=norm()*strength*(j===0?.85:j<3?1:j===3?.90:.63);
        }
      }
      popW.push(w);
    }
    const runs=await p.map(popW.flatMap(weights=>seeds.map(seed=>({seed,weights,seconds,who:index}))));
    const fitness=popW.map((weights,i)=>{
      const trials=runs.slice(i*reps,(i+1)*reps);
      const vals=trials.map(stats);return {weights,trials,score:vals.reduce((s,v)=>s+v,0)/reps};
    }).sort((a,b)=>b.score-a.score);
    const champ=fitness[0],birth={gen,weights:champ.weights,score:champ.score,trials:champ.trials.map(brief)};
    const select=Math.max(2,Math.round(pop*.19));
    const avg=centre.map((_,d)=>fitness.slice(0,select).reduce((s,e,j)=>s+e.weights[d]*(select-j),0)*2/select/(select+1));
    centre=avg.map((x,j)=>j>=nWeights?init[j]:x*.75+centre[j]*.25);
    if(champ.score>all){all=champ.score;await save('best',birth)}
    for(const {weights,trials} of fitness)for(const r of trials){
      if(r.init.length)continue;
      const k=key(r),a=archive.get(k),score=stats(r);
      const obj={gen,weights,score,r:brief(r)};
      if(!a||score>a.score)archive.set(k,{...obj,seen:(a?.seen??0)+1});
      else a.seen++;
      if(r.best.gap<frontier){frontier=r.best.gap;await save('nearest',obj)}
      if(r.bestLift.lift>high){high=r.bestLift.lift;await save('high',obj)}
      if(r.supported.gap<close){close=r.supported.gap;await save('supported',obj)}
      if(r.assisted||r.contact)await appendFile(out+'/touches.jsonl',JSON.stringify(obj)+'\n');
      if(r.novelty)discoveries.add(k);
    }
    const line={gen,seeds,score:+champ.score.toFixed(4),best:+frontier.toFixed(3),rise:+high.toFixed(3),assistedGap:+close.toFixed(3),
      grade:+Math.max(...runs.map(r=>r.progress)).toFixed(3),meanGap:+(runs.reduce((s,r)=>s+r.best.gap,0)/runs.length).toFixed(3),supported:runs.filter(r=>r.novelty).length,
      cells:discoveries.size,touch:runs.filter(r=>r.contact).length,assisted:runs.filter(r=>r.assisted).length};
    await appendFile(out+'/training.jsonl',JSON.stringify(line)+'\n');
    await appendFile(out+'/generation.jsonl',JSON.stringify(birth)+'\n');
    await save('centre',{gen,weights:centre});if(gen%5===0||gen===gens)await save('archive',[...archive]);
    console.log(JSON.stringify(line));
  }
}finally{await p.close()}
