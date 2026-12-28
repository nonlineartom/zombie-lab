// One difficult physical start is retained across generations to measure
// exactly how often the new weight perturbations improve the same approach.
// This is a specialist test, not evidence of generalization.
import {readFile,writeFile,mkdir,appendFile} from 'node:fs/promises';
import {pool,root,rand,read} from './scramble-lab.mjs';
import {scrambleSize,features} from './scramble.mjs';
const [name,opts='{}']=process.argv.slice(2);
const {sample='run1',grade,live,seed=57122,sigma=.05,gens=55,pop=16,seconds=7.5,h,source,workers=2,continuation=false,
  weight=.1,quick=true,threshold=.11,start,policy,hand=false}=JSON.parse(opts);
const path=new URL(name+'/',root),save=(n,d)=>writeFile(new URL(n+'.json',path),JSON.stringify(d));
await mkdir(path,{recursive:true});
let cfg,world;
if(live){
 cfg=await read('../pile/'+live+'.json');
 world={...cfg,height:h??cfg.height};
 if(policy)cfg.policy=policy;
}else if(grade!==undefined){
 const d=await read('grade.json'),w=d.ranking.find(t=>t.j===grade);
 cfg=d.cases[w.index];world={...w.world};
}else{
 const item=start??JSON.parse(await readFile(new URL('../mound/'+sample+'.json',root),'utf8'));
 const {x,y,yaw,speed,seed,playerX,playerY,ground}=item;
 cfg={x,y,yaw,speed,seed,playerX,playerY,ground:ground??true,policy:policy??item.policy};
 world={bank:item.bank,h:item.h,id:item.id};
}
if(h&&!live)world.h=h;
const rng=rand(seed),bell=()=>Math.sqrt(-2*Math.log(1-rng()))*Math.sin(2*Math.PI*rng());
const cap=x=>Math.max(0,Math.min(1,x));
function reward(t){
 const lifted=.55*t.seen.length+1.4*cap(t.steps/57)+1.3*t.alt+4.6*t.highZ;
 const walk=1.85*t.furthest+.36*t.stand+(.65*t.upright)+.7*(t.fall===0)+.65*cap(t.alive/(50*seconds));
 const goal=t.seen.length>=2?(t.deck>0?1:0)+6*cap(t.deck/30)+(t.hit&&t.deck>5?3:0)+(t.hit&&t.part?.includes('hand')&&t.deck>5?2:0):0;
 const grasp=hand&&t.deck>=45&&t.upright?3+(t.part?.includes('hand')?7:0):0;
 return lifted+walk+goal+grasp-.06*Math.max(0,t.peak-22);
}
const work=pool(workers);
let init=source?(await read(source)).weights:new Array(scrambleSize).fill(0);
if(init.length===scrambleSize&&threshold!==null)init=[...init,threshold];
let elite=[{weights:init}],best=-100,found=0;
try{
 await save('init',{world,cfg,seed,sigma,gens,pop,seconds,quick,weight,threshold,hand,init});
 for(let g=1;g<=gens;g++){
   const candidates=[];
   if(g===1)candidates.push(init);
   while(candidates.length<pop){
     const parent=elite[Math.min(elite.length-1,Math.floor(elite.length*rng()**2))].weights;
     const which=rng()<.40?-1:Math.floor(rng()*5),prob=.17+.83*rng();
     const step=sigma*(.05+1.75*rng()**2)*(1-.76*(g/gens));
     const k=g===1&&!source&&threshold!==null?Math.max(.001,threshold+(rng()-.5)*.14):null;
     const z=parent.map((v,i)=>i===scrambleSize?(k??Math.max(-.1,Math.min(.4,v+bell()*step*.32)))-v:
         (which<0||Math.floor(i/features)===which)&&rng()<prob?bell()*step:0);
     candidates.push(parent.map((v,i)=>v+z[i]));
     if(candidates.length<pop)candidates.push(parent.map((v,i)=>i===scrambleSize?v+z[i]:v-z[i]));
   }
   const runs=await work.run(candidates.map(weights=>({world,cfg,seconds,quick,weights})));
   const scored=candidates.map((weights,j)=>({weights,run:runs[j],score:reward(runs[j])-weight*weights.reduce((v,x)=>v+x*x,0)/weights.length}));
   found+=scored.filter(a=>a.run.deck>=10&&a.run.seen.length>=2&&a.run.upright&&a.run.hit&&(!hand||a.run.deck>=45&&a.run.part?.includes('hand'))).length;
   elite=[...elite.filter(t=>t.run),...scored].sort((a,b)=>b.score-a.score).slice(0,4);
   const leader=elite[0];
   if(leader.score>best){
     best=leader.score;
     const entry={g,world,cfg,seconds,...leader};
     await save('film',entry);
     await appendFile(new URL('winners.jsonl',path),JSON.stringify(entry)+'\n');
   }
   const {seen,deck,hit,part,highZ,alt,peak,furthest,fall,upright}=leader.run;
   console.log(JSON.stringify({g,best,found,seen,deck,hit,part,highZ,alt,peak,furthest,fall,upright},(k,v)=>typeof v==='number'?+v.toFixed(3):v));
   if(found&&!continuation)break;
 }
}finally{await work.close()}
