// Cross-entropy policy search on paired episodes. Every candidate in a
// generation sees the same sampled bodies, angles, speeds and collisions.
import {readFile,writeFile,mkdir,appendFile} from 'node:fs/promises';
import {pool,random} from './attention-rollout.mjs';
import {neckSize} from '../src/attention.ts';
const [name='trial',base]=process.argv.slice(2);
const path=new URL('../../evidence/gaze/'+name+'/',import.meta.url);
await mkdir(path,{recursive:true});
const seed=Number(process.env.SEED??42431),rnd=random(seed);
const normal=()=>Math.sqrt(-2*Math.log(1-rnd()))*Math.sin(2*Math.PI*rnd());
const pop=Number(process.env.POP??14),gens=Number(process.env.GENS??32),reps=Number(process.env.REPS??11);
const seconds=Number(process.env.LEN??3.15);
const mean=xs=>xs.reduce((s,x)=>s+x,0)/xs.length;
const workers=pool(Math.min(2,Number(process.env.JOBS??2)));
const contact=process.env.CONTACT==='1';
const cap=x=>Math.min(1,Math.max(0,x));
const score=r=>{
  const motion=.055*cap(r.rollSD/.11)+.040*cap(r.pitchSD/.10);
  const effort=.09*Math.max(0,r.velocity-2.4)+.008*Math.max(0,r.maxV-8)+.009*Math.max(0,r.peak-24);
  const task=.37*cap(r.advance/.72)+.047*Math.min(r.damage,10)+.12*cap(r.latches);
  const bite=contact?(.045*Math.min(24,r.damage)+.61*cap(r.mouths)+.22*cap(r.latches)+.12*cap(r.hands/2)):0;
  return .66*r.fit+.62*r.visible+motion+task+.77*r.up-.52*r.fell-effort+bite;
};
let center=base?JSON.parse(await readFile(base,'utf8')).weights:new Array(neckSize).fill(0);
await writeFile(new URL('config.json',path),JSON.stringify({seed,pop,gens,reps,seconds,base,center,contact,scale:Number(process.env.SCALE??1)}));
let high=-1;
try{
  for(let gen=0;gen<gens;gen++){
    const spread=Number(process.env.SCALE??1)*(.045+.32*(1-gen/gens));
    const candidates=[center];
    while(candidates.length<pop){
      const change=center.map(()=>normal()*spread);
      candidates.push(center.map((x,j)=>x+change[j]));
      if(candidates.length<pop)candidates.push(center.map((x,j)=>x-change[j]));
    }
    const scenes=Array.from({length:reps},(_,i)=>({seed:Math.floor(1000+rnd()*7e5),seconds,who:(gen+i)%11,close:rnd()<(contact?.53:.39),fight:rnd()<(contact?.88:.57)}));
    const rows=await workers.run(candidates.flatMap(weights=>scenes.map(scene=>({...scene,weights}))));
    const all=candidates.map((weights,i)=>{
      const games=rows.slice(i*reps,(i+1)*reps);
      return {weights,score:mean(games.map(score))-.042*mean(weights.map(v=>v*v)),metrics:Object.fromEntries(['visible','fit','angle','pitch','roll','rollSD','velocity','advance','power','up','damage'].map(k=>[k,mean(games.map(r=>r[k]))]))};
    });
    const starter=all[0];
    all.sort((a,b)=>b.score-a.score);
    const best=all[0];
    const elites=all.slice(0,Math.ceil(.22*pop)),n=elites.length;
    center=center.map((v,j)=>.25*v+.75*elites.reduce((s,e,k)=>s+e.weights[j]*(n-k),0)*2/(n*(n+1)));
    const row={gen,scenes,starter,best,center};
    if(best.score>high){high=best.score;await writeFile(new URL('best.json',path),JSON.stringify({gen,...best}))}
    await writeFile(new URL('latest.json',path),JSON.stringify({gen,weights:center}));
    await appendFile(new URL('scores.jsonl',path),JSON.stringify(row)+'\n');
    console.log(gen,JSON.stringify({score:starter.score,...starter.metrics},(k,x)=>typeof x==='number'?+x.toFixed(3):x));
  }
}finally{workers.close()}
