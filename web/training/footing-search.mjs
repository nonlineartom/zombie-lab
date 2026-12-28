// Cross-entropy search with paired exposure to each physical scene.
// All action signs, relative contributions, limb selection and feedback learned.
import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises';
import {pool,random} from './footing-sim.mjs';
import {footingSize} from '../src/footing.ts';
const [name,source]=process.argv.slice(2);
const out=new URL('../../evidence/footing/'+name+'/',import.meta.url);
await mkdir(out,{recursive:true});
const {JOBS=3,SEED=726412,GENS=32,REPS=8,POP=18,SCALE=1,IDS='8,8,8,8,5,6,9,7',DURATION=3.8,REAL=.18,CAUTION=1}=process.env;
const p=pool(+JOBS),randomSeed=+SEED,rnd=random(randomSeed);
const normal=()=>Math.sqrt(-2*Math.log(1-rnd()))*Math.cos(2*Math.PI*rnd());
const bodies=IDS.split(',').map(Number);
const avg=items=>items.reduce((s,x)=>s+x,0)/items.length;
const recovery=process.env.RECOVER;
const size=recovery?2*footingSize:process.env.LANDING?footingSize:process.env.BALANCE?80:55;
let center=source?JSON.parse(await readFile(source,'utf8')).weights:Array(size).fill(0);
const bank=[];
if(recovery){
  if(center.length!==footingSize)throw Error('Expected a trained approach model');
  center=[...center,...Array(footingSize).fill(0)];
  const rr=(await readFile(recovery,'utf8')).trim().split('\n').map(JSON.parse)
    .filter(r=>r.seed%4!==0&&r.samples>=3&&r.support>=.04&&r.advance>.17);
  bank.push(rr.filter(r=>r.win),rr.filter(r=>!r.win),rr.filter(r=>r.kept));
}
if(center.length!==size){
  const n=center.length/5;
  center=Array.from({length:5},(_,i)=>[...center.slice(n*i,n*(i+1)),...Array(size/5-n).fill(0)]).flat();
}
await writeFile(new URL('start.json',out),JSON.stringify({JOBS,SEED,GENS,REPS,POP,SCALE,IDS,DURATION,REAL,CAUTION,size,center,
  recovery,preserve:!!process.env.PRESERVE}));
function reward(r){
  const over=r.win*3.6+r.stayed*4.2+r.win*Math.min(1,Math.max(0,r.tail)*1.8);
  const load=Math.min(1,r.crossImpulse/.045)*.64+Math.min(1,r.samples/5)*.32+Math.min(.28,r.lift)*3.7;
  const across=Math.min(1,r.advance/.6)*1.45+.28*r.across+.42*Math.max(0,.39-r.best);
  const move=.55*Math.max(-1,Math.min(.95,r.relative))+.40*Math.min(1,r.safeTravel*.5);
  const failure=(1-r.up)*1.4+(1-r.upright)*3.7;
  const cost=.07*Math.max(0,r.power-20)+.14*Math.max(0,r.meanPower-5)+r.flight;
  if(recovery){
    const stable=Math.min(1,r.after)*2+Math.min(1,r.coast)*2+Math.min(.6,r.landing)*2;
    const onward=r.win*(3.5+stable+Math.min(1,Math.max(0,r.tail))*r.up*3);
    if(process.env.PRESERVE){
      const stance=Math.min(1,r.after*1.3)+Math.min(1,r.landing*1.8)+Math.min(1,r.settled*1.6);
      return 5*r.kept+1.5*r.stayed+onward+2.8*stance+3*r.past+1.8*r.carries+1.1*r.centered+
        1.4*r.high+.7*across+.35*load+move-CAUTION*(failure+cost);
    }
    return 14*r.kept+5*r.stayed+onward+2.2*Math.min(1,r.settled)+3*r.past+1.5*r.carries+
      .75*r.centered+1.4*r.high+across+.45*load+move-CAUTION*(failure+cost);
  }
  if(process.env.LANDING){
    const onward=r.win*(1+Math.min(1,r.coast)*4+Math.min(1,Math.max(0,r.tail))*r.up*2);
    return 9*r.stayed+onward+2.6*Math.min(1,r.settled)+2.9*r.past+1.4*r.carries+1.5*r.centered+
      1.6*r.high+2.8*r.rise+.6*across+.55*load+move-CAUTION*(failure+cost);
  }
  if(process.env.BALANCE)return 8*r.stayed+1.3*r.win+3.1*r.settled+2.8*r.past+1.9*r.carries+1.6*r.centered+
    1.5*r.high+3.2*r.rise+.55*across+.55*load+move-CAUTION*(failure+cost);
  return over+load+across+move-CAUTION*(failure+cost);
}
let high=-1000;
try{for(let g=0;g<+GENS;g++){
  const scale=SCALE*(.035+.17*Math.pow(1-g/GENS,.67));
  const candidates=[center];
  while(candidates.length<+POP){
    const u=size!==55&&rnd()>=.58?2.65:1;
    const noise=center.map((_,j)=>recovery&&j<footingSize?0:normal()*scale*u*(size===120&&j%24>=16?2:1));
    candidates.push(center.map((x,i)=>x+noise[i]));
    if(candidates.length<+POP)candidates.push(center.map((x,i)=>x-noise[i]));
  }
  const scenes=Array.from({length:+REPS},(_,i)=>{
    if(!recovery)return {who:bodies[(i+g)%bodies.length],seed:Math.floor(1e6*rnd())+1000,real:rnd()<+REAL,seconds:+DURATION};
    const choices=bank[process.env.PRESERVE&&i===0?2:i%2],{who,seed,real}=choices[Math.floor(rnd()*choices.length)];
    return {who,seed,real,seconds:+DURATION};
  });
  const trials=await p.run(candidates.flatMap(weights=>scenes.map(s=>({...s,weights}))));
  const rows=candidates.map((weights,j)=>{
    const rr=trials.slice(j*REPS,(j+1)*REPS);
    return {weights,score:avg(rr.map(reward))-.24*avg(weights.map(x=>x*x)),summary:Object.fromEntries(['win','stayed','settled','past','up','across','advance','support','lift','relative','delta','flight','power','meanPower'].map(k=>[k,avg(rr.map(r=>r[k]))]))};
  });
  const start=rows[0];
  rows.sort((a,b)=>b.score-a.score);
  const n=Math.ceil(POP*.22),k=rows.slice(0,n);
  center=center.map((x,i)=>x*.25+.75*k.reduce((s,val,j)=>s+(n-j)*val.weights[i],0)*2/(n*(n+1)));
  const best=rows[0],info={g,scenes,best,center,start};
  if(best.score>high){high=best.score;await writeFile(new URL('best.json',out),JSON.stringify({g,...best,scenes}))}
  await writeFile(new URL('latest.json',out),JSON.stringify({g,weights:center}));
  await appendFile(new URL('log.jsonl',out),JSON.stringify(info)+'\n');
  console.log(JSON.stringify({g,base:start.score,score:best.score,passes:trials.reduce((s,r)=>s+r.win,0),saved:trials.reduce((s,r)=>s+r.stayed,0),...best.summary},(key,v)=>typeof v==='number'?+v.toFixed(3):v));
}}finally{await p.close()}
