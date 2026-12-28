// Compare several generations on fresh starts. Report aggregate metrics
// independently of training scene difficulty.
import {pool,random} from './footing-sim.mjs';
import {readFile,writeFile} from 'node:fs/promises';
const [name,mode='']=process.argv.slice(2);
const out=new URL('../../evidence/footing/'+name+'/',import.meta.url);
const h=pool(Number(process.env.JOBS||3));
const rows=(await readFile(new URL('log.jsonl',out),'utf8')).trim().split('\n').map(JSON.parse);
const chosen=[{g:'plain',weights:[]}];
if(process.env.RECOVER)chosen.push({g:'approach',weights:rows[0].start.weights.slice(0,rows[0].start.weights.length/2)});
for(const r of rows.filter((r,i)=>i%Number(process.env.INTERVAL||5)===2||i===rows.length-1))chosen.push({g:r.g,weights:r.center});
const filtered=rows.slice().sort((a,b)=>b.best.score-a.best.score);
if(!process.env.PRESERVE)for(const r of filtered.slice(0,3))chosen.push({g:'best'+r.g,weights:r.best.weights});
const ids=(process.env.IDS||'8,6,5,7,9,0,1,2,8,8').split(',').map(Number);
const rnd=random(Number(process.env.SEED||7294842));
const n=Number(process.env.N||72);
const scenes=process.env.RECOVER?
  (await readFile(process.env.RECOVER,'utf8')).trim().split('\n').map(JSON.parse)
    .filter(r=>r.seed%4===0&&r.samples>=3&&r.support>=.04&&r.advance>.17)
    .map(({who,seed,real})=>({who,seed,real,seconds:Number(process.env.DURATION||4.6)})):
  Array.from({length:n},(_,i)=>({who:ids[i%ids.length],seed:2100000+Math.floor(rnd()*1e6),real:rnd()<.33,seconds:Number(process.env.DURATION||4)}));
const avg=v=>v.reduce((s,x)=>s+x,0)/v.length;
try{
  const summaries=[];
  for(const {g,weights} of chosen){
    const rr=await h.run(scenes.map(s=>({...s,weights})));
    const score=avg(rr.map(r=>r.stayed*8+r.win*3+2*r.up+r.upright+Math.min(1,r.advance)*.6+.5*Math.min(.9,r.relative)-.06*Math.max(0,r.power-21)-.11*Math.max(0,r.meanPower-5)-1.1*r.flight+(process.env.KEPT?r.kept*12:0)));
    const stats=Object.fromEntries(['win','stayed','kept','up','upright','across','advance','support','relative','delta','flight','power','meanPower'].map(k=>[k,avg(rr.map(r=>r[k]))]));
    summaries.push({g,weights,score,...stats});
    console.log(JSON.stringify({g,score,...stats},(k,x)=>typeof x==='number'?+x.toFixed(4):x));
  }
  await writeFile(new URL('selected'+mode+'.json',out),JSON.stringify(summaries.sort((a,b)=>b.score-a.score)[0]));
  await writeFile(new URL('selection'+mode+'.json',out),JSON.stringify(summaries));
}finally{await h.close()}
