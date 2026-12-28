// Search ordinary gravity-settled arrangements for a useful curriculum. Candidate
// quality is evaluated on real rollouts, with no simulation state from scoring
// carried through to the controller. All start points are outside the bodies.
import {writeFile} from 'node:fs/promises';
import {shape} from './scramble-shape.mjs';
import {pool,rand,root,read} from './scramble-lab.mjs';
const [name,opts='{}']=process.argv.slice(2);
const {seed=46,reps=12,layouts=24,h=.52,id=8,source='base/best.json'}=JSON.parse(opts);
const rng=rand(seed),pick=a=>a[Math.floor(rng()*a.length)];
const cases=Array.from({length:reps},()=>({x:-3.15-.61*rng(),y:-.06+.45*rng(),speed:1.07+.30*rng(),yaw:-.18+.28*rng(),seed:Math.floor(rng()*1e9),playerX:1.05,playerY:.05}));
const ref=(await read(source)).weights;
const setups=[];
for(let j=0;j<layouts;j++){
 const a=pick([2,5,1,3,6]),b=pick([8,8,8,5,2,3]);
 const o={rows:rng()<.8?[a]:[a,2],step:.44+.11*rng(),offset:.39+.13*rng(),sweep:.04+.22*rng(),
    cover:[b,b],near:.97+.17*rng(),pitch:70+rng()*12,spread:.14+.12*rng(),roll:pick([0,180]),stagger:rng()*.08};
 try{
   const path=name+'-'+j;
   const p=JSON.parse(opts).resume?await read(path+'.json'):await shape(o);
   const edge=Math.min(...p.geoms.map(g=>Math.min(g.a[0],(g.b??g.a)[0])-g.r));
   if(edge< -2.77||Math.max(...p.rest)>.05)continue;
   if(!JSON.parse(opts).resume)await writeFile(new URL(path+'.json',root),JSON.stringify(p,(k,v)=>typeof v==='number'?+v.toFixed(7):v));
   setups.push({j,path,o,edge});
 }catch(e){if(!e.message.includes('intersecting drop'))throw e}
}
const work=pool();
try{
  const ranking=[];
  for(const entry of setups){
    const world={bank:'../scramble/'+entry.path,h,id};
    const rows=await work.run(cases.map((cfg,j)=>({world,cfg,seconds:5.7,quick:true,weights:j%2?ref:undefined})));
    const merits=rows.map(t=>1.2*t.furthest+2.0*t.alt+3.5*t.highZ+1.3*t.seen.length+Math.min(1,t.steps/40)+2*(t.deck>5)+3*(t.hit&&t.deck>5?1:0));
    const score=.65*Math.max(...merits)+.35*merits.reduce((a,b)=>a+b)/reps;
    const index=merits.indexOf(Math.max(...merits)),t=rows[index];
    ranking.push({...entry,score,index,world,rows});
    console.log(entry.j,score.toFixed(2),t.seen.length,t.alt.toFixed(2),t.highZ.toFixed(2),t.furthest.toFixed(2),t.deck,t.hit);
  }
  ranking.sort((a,b)=>b.score-a.score);
  await writeFile(new URL(name+'.json',root),JSON.stringify({seed,source,cases,ranking}));
}finally{await work.close()}
