// Quality-diversity search with a feedback layer for left and right legs.
// A whole population sees the same randomly drawn field per generation.
// Archive bonuses depend on new physical outcomes, never intent or action size.
import {mkdir,writeFile,rename,appendFile,readFile} from 'node:fs/promises';
import {pool} from './evaluate.mjs';
import {nWeights as base} from '../src/platform.ts';
import {IN,OUT,EXTRA} from '../src/loadPolicy.ts';
const [name,src,who]=process.argv.slice(2),env=process.env;
const out='../evidence/platform/'+name;
await mkdir(out,{recursive:true});
async function save(n,obj){
  const path=out+'/'+n+'.json';await writeFile(path+'.tmp',JSON.stringify(obj));await rename(path+'.tmp',path);
}
let state=+(env.SEED??1028);
const random=()=>((state=(Math.imul(1664525,state)+1013904223)|0)>>>0)/4294967296;
const norm=()=>Math.sqrt(-2*Math.log(1-random()))*Math.sin(Math.PI*2*random());
const draw=a=>a[Math.floor(random()*a.length)];
const gens=+(env.GENS??100),pop=+(env.POP??24),reps=+(env.REPS??2),seconds=+(env.LENGTH??6),dense=!!env.DENSE;
const {weights:init}=JSON.parse(await readFile(src,'utf8'));
let center=init.length>base?init:[...init,...Array(EXTRA).fill(0)];
let maxGrade=0,maxHeight=0,minGap=10,minAssisted=10,best=-10;
const bins=new Map();
function tag(r){
 const s=r.attempt;
 return s.i<0?'low':'load/'+s.i+'/'+s.on+'/'+Math.min(10,Math.floor(5*(s.lift+.4)))+'/'+Math.floor(s.gap*2);
}
function value(r){
  if(r.init.length)return -100;
  const e=r.attempt,b=r.supported,key=tag(r),known=bins.get(key)?.visits??0;
  const discovery=Math.min(.38,r.progress)*.42/Math.sqrt(1+known)+Math.min(.15,r.novelty*.05);
  const support=r.progress*2.1+Math.max(0,2-b.gap)*.96+r.bestLift.lift*3;
  const proximity=.21*(2.6-r.best.gap)+.22*Math.min(1,r.progress*3)*Math.max(0,2-e.gap);
  const control=Math.max(0,r.power-30)*.006+Math.max(0,r.mean-6)*.05;
  return (r.assisted?18:r.contact?6:0)+support+discovery+proximity-control;
}
const p=pool();
const brief=r=>({seed:r.seed,progress:r.progress,attempt:r.attempt,best:r.best,bestLift:r.bestLift,supported:r.supported,
  contact:r.contact,assisted:r.assisted,power:r.power,mean:r.mean,init:r.init,novelty:r.novelty});
try{
  await save('run',{src,gens,pop,reps,who,seconds,seed:state,dense});
  for(let gen=1;gen<=gens;gen++){
    const bank=Array.from(bins.values()).sort((a,b)=>b.score-a.score);
    const keep=bank.slice(0,Math.max(3,Math.ceil(bank.length*.32)));
    const inputs=Array.from({length:reps},()=>Math.floor(random()*1e7)+100000);
    const cast=who?who.split(',').map(Number):-1;
    const genomes=[center];
    const scale=+(env.SCALE??.55);
    while(genomes.length<pop){
      const source=bank.length&&random()<.41?draw(random()<.24?bank:keep).weights:center;
      const child=[...source],change=random();
      const amount=scale*(change<.2?.09:change<.5?.31:change<.8?.62:1);
      const prob=.12+.77*random(),limb=random();
      for(let k=0;k<OUT;k++){
        if((limb<.33&&k>=5)||(limb>.77&&k<5))continue;
        for(let j=0;j<IN;j++)if(random()<prob){
          child[base+k*IN+j]+=norm()*amount*(j===0?.3:j===1?.55:j===14?.35:j<6?.72:1);
        }
      }
      if(random()<.27){
        for(let k=0;k<base;k++)if(random()<.23)child[k]+=norm()*amount*.9;
      }
      genomes.push(child);
    }
    const rows=await p.map(genomes.flatMap(weights=>inputs.map(seed=>({who:cast,seed,weights,seconds}))));
    const ranked=genomes.map((weights,i)=>{
      const runs=rows.slice(i*reps,(i+1)*reps);
      const scores=runs.map(value);
      return {weights,runs,score:scores.reduce((a,b)=>a+b,0)/reps};
    }).sort((a,b)=>b.score-a.score);
    const elite=ranked.slice(0,Math.round(pop*.21));
    center=center.map((x,k)=>.32*x+.68*elite.reduce((s,v,j)=>s+v.weights[k]/(j+2),0)/elite.reduce((s,v,j)=>s+1/(j+2),0));
    if(ranked[0].score>best){
      best=ranked[0].score;
      await save('best',{gen,dense,weights:ranked[0].weights,score:best,runs:ranked[0].runs.map(brief)});
    }
    for(const {weights,runs} of ranked)for(const r of runs){
      if(r.init.length)continue;
      const obj={gen,dense,weights,score:value(r),r:brief(r)};
      const key=tag(r),old=bins.get(key);
      if(!old||obj.score>old.score)bins.set(key,{...obj,visits:1+(old?.visits??0)});
      else old.visits++;
      if(r.progress>maxGrade){maxGrade=r.progress;await save('grade',obj)}
      if(r.bestLift.lift>maxHeight){maxHeight=r.bestLift.lift;await save('high',obj)}
      if(r.best.gap<minGap){minGap=r.best.gap;await save('nearest',obj)}
      if(r.supported.gap<minAssisted){minAssisted=r.supported.gap;await save('supported',obj)}
      if(r.contact)await appendFile(out+'/touches.jsonl',JSON.stringify(obj)+'\n');
    }
    await save('center',{gen,dense,weights:center});
    if(gen%10===0||gen===gens)await save('archive',[...bins.values()].sort((a,b)=>b.score-a.score).slice(0,120));
    const line={gen,inputs,best,maxGrade,maxHeight,minGap,minAssisted,bins:bins.size,progress:rows.reduce((t,r)=>t+r.progress,0)/rows.length,
      supports:rows.filter(r=>r.novelty).length,hits:rows.filter(r=>r.contact).length,invalid:rows.filter(r=>r.init.length).length};
    console.log(JSON.stringify(line,(k,v)=>typeof v==='number'?+v.toFixed(4):v));
  }
}finally{await p.close()}
