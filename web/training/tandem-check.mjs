// Can the two zombies decide independently during a complete encounter?
// Pair them with new partners, let either one lead, and keep the escapes.
import assert from 'node:assert/strict';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {join} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {TandemNet} from '../src/tandemNet.ts';
import {parity} from '../tests/tandem-net.mjs';
import {experiment,labels,moves} from './tandem-arena.mjs';
import {pairs,followers} from './tandem-sample.mjs';
import {batch} from './pack-search.mjs';
import {differences,rounded,mean} from './matched.mjs';

const read=async p=>JSON.parse(await readFile(p,'utf8'));
const modes=['immediate','fixed','paired','solo'];
const fields=['any','both','chain','damage','first','hands','bites','latches','parries','shoves',
  'exposure','delay','late','low','otherLow'];
const obj=(keys,f)=>Object.fromEntries(keys.map(k=>[k,f(k)]));
function summary(trials){
  return obj(modes,k=>obj(fields,f=>mean(trials.map(t=>t[k][f]))));
}
export function qualifies({source,overall}){
  const b=overall.immediate,t=overall.paired;
  return !source.paired.exploratory&&t.delay>=.04&&t.both>=b.both+.004&&
    t.chain>=b.chain&&t.any>=b.any-.008&&t.damage>=b.damage*.995&&t.low<=b.low+.006&&
    t.otherLow<=b.otherLow+.006&&t.first<=b.first+.04;
}
if(workerData?.type==='tandem-check'){
  const {paired,solo}=workerData.options;
  const nets={paired:new TandemNet(paired),solo:new TandemNet(solo)};
  const lab=await experiment();
  function play(t,mode){
    const counts=[0,0,0,0];
    const policy=(x,i)=>{
      const role=x.indexOf(1,32)-32;
      if(mode==='solo')x.fill(0,36);
      const option=mode==='fixed'?1:nets[mode].choose(x,role,workerData.options[mode].cost??0);
      counts[option]++;
      return option;
    };
    const r=lab.run({...t,until:185},mode==='immediate'?undefined:policy,true);
    const y=obj(labels,k=>r.y[labels.indexOf(k)]);
    return {any:+!!r.damage,both:y.both,chain:y.chain,damage:r.damage,first:r.first,...r.raw,
      exposure:+(counts.some(Boolean)),delay:+counts.slice(1).some(Boolean),late:+counts.slice(2).some(Boolean),
      low:r.low,otherLow:r.otherLow};
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>{
      const row=obj(modes,k=>play(t,k));
      if(t.replay){
        for(const mode of modes)assert.deepEqual(row[mode],play(t,mode));
      }
      return row;
    }));
  });
}
if(isMainThread&&import.meta.main){
  const [root='../scratch/tandem1',ctrl='../scratch/tandemSolo',out='results/tandem-check.json']=process.argv.slice(2);
  const smoke=!!process.env.SMOKE;
  const options={},source={};
  for(const [k,dir] of [['paired',root],['solo',ctrl]]){
    const [fit,model,probe]=await Promise.all(['outcomes','weights','tandem'].map(n=>read(join(dir,n+'.json'))));
    assert.ok(smoke||!fit.debug&&fit.peer===(k==='paired'));
    assert.equal(fit.cost,model.cost);assert.equal(model.name,'tandem');
    const error=parity(model,probe);
    source[k]={best:fit.best,error,cost:model.cost,exploratory:model.cost===null};
    options[k]=model;
  }
  const lab=batch(import.meta.url,'tandem-check',+(process.env.JOBS||5),options);
  const n=smoke?12:120,start=95370119;
  const teams=followers.slice(0,smoke?2:followers.length).map(i=>[i,(i+5)%26]);
  const all=[],groups=[];
  try{
    for(const [j,pair] of teams.entries()){
      assert.ok(!pairs.some(t=>pair.every(i=>t.pair.includes(i))));
      const jobs=Array.from({length:n},(_,k)=>({pair,seed:start+37*(n*j+k),guard:!!(k%2),
        move:moves[Math.floor(k/2)%moves.length],replay:k===0}));
      const trials=await lab.run(jobs);
      const rows=trials.map((r,k)=>({...r,...jobs[k]}));
      groups.push({pair,...summary(rows)});
      all.push(...rows);
      console.log(j+1,'/',teams.length,'complete pairs',all.length,'layouts');
    }
  }finally{await lab.close()}
  const overall=summary(all);
  const compare=other=>differences(groups,obj(fields,k=>r=>r.paired[k]-r[other][k]));
  const vs=obj(['immediate','solo','fixed'],compare);
  const b=overall.immediate,t=overall.paired;
  const eligible=!smoke&&qualifies({source,overall});
  const report={start,teams,source,eligible,n,seconds:3.7,layouts:all.length,overall,vs,groups,
    moves:obj(moves,m=>summary(all.filter(t=>t.move===m))),
    guard:summary(all.filter(t=>t.guard)),open:summary(all.filter(t=>!t.guard))};
  await writeFile(out,JSON.stringify(report,rounded)+'\n');
  console.log('Both hit',b.both,'to',t.both,'Eligible',eligible);
}
