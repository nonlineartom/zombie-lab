// Generate a standalone paired replay. Kept separate from interactive scenes.
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {continuous,interventions,measure} from './loop.mjs';
import {sensitised,archive} from './weights.mjs';
import {decision,sample} from './trial.mjs';

// Two examples of social recruitment, then consecutive unselected starts.
const starts=[[317,86126],[317,86122],[593,86100],[883,86101]];
const data={scenes:[],arms:[...interventions,'muteOne','oneOnly','none']};
for(const [fit,seed] of starts){
  const w=sensitised(fit),scenes={};
  for(const shape of ['moving','fixed']){
    const q=continuous(48,seed,w,shape,'silent',true);
    const {sx,ex,ey,tx,ty}=q;
    const people=q.rows.map(r=>({profile:r.profile,band:r.band,
      rate:+r.rate.toFixed(3),affinity:+r.affinity.toFixed(3)}));
    const common=q.frames.slice(0,211),runs={};
    for(const mode of data.arms){
      const test=mode==='silent'?q:continuous(48,seed,w,shape,mode,true);
      const rows=measure(test,q);
      assert.equal(test.frames.length,253);
      assert.deepEqual(common,test.frames.slice(0,211));
      const held=test.rounds.map((round,j)=>{
        const stats=rows.map(()=>sample());
        for(let index=0;index<22;index++){
          const frame=test.frames[11+j*40+index];
          for(const [i,x] of frame.entries())decision(stats[i],x[2],x[3]/100,x[6],index);
        }
        const count=stats.reduce((n,s)=>n+s.held,0);
        assert.equal(count,round.held);
        return stats.map(s=>s.held);
      });
      assert.deepEqual(held[5],rows.map(r=>r.held));
      runs[mode]={frames:test.frames.slice(211),held,
        diverted:rows.map(r=>r.diverted),later:rows.map(r=>r.later),
        away:rows.map(r=>+r.away.toFixed(2)),closer:rows.map(r=>+r.closer.toFixed(2))};
    }
    const {repeat,muted}=runs;
    const pulled=people.map((p,i)=>i).filter(i=>repeat.held[5][i]&&!muted.held[5][i]);
    const ids=pulled.sort((i,j)=>{
      const score=k=>4*+(people[k].band==='quick')+3*+(people[k].profile==='social')+
        2*(repeat.diverted[k]-muted.diverted[k])+repeat.later[k]-muted.later[k];
      return score(j)-score(i);
    });
    const pick=ids[0]??people.findIndex(p=>p.band==='persistent'&&p.profile==='instigator');
    const loudest=q.loudest;
    assert(loudest>=0&&people[loudest].band==='persistent');
    scenes[shape]={seed,fit,sx,ex,ey,tx,ty,people,common,runs,loudest,pick:Math.max(0,pick)};
    console.log(seed,shape,pick,people[pick]?.profile,people[pick]?.band,
      "loudest",loudest,...["repeat","muteOne","oneOnly","none"].map(mode=>runs[mode].held[5].filter(Boolean).length),
      repeat.diverted[pick],muted.diverted[pick],repeat.held.map(a=>a.reduce((s,x)=>s+x,0)).join('/'));
  }
  data.scenes.push(scenes);
}
const payload=gzipSync(JSON.stringify(data),{level:9}).toString('base64');
const args=process.argv.slice(2);
if(args.includes('--data')){
  writeFileSync(args[args.indexOf('--data')+1],payload);
  console.log('Compressed recordings',payload.length);
}else{
  const page=readFileSync(new URL('./replay.html',import.meta.url),'utf8');
  assert.equal(page.split('__RECORDS__').length,2);
  const html=page.replace('__RECORDS__',payload);
  const path=archive+'/Repeat_memory.html';
  if(args.includes('--verify'))assert.equal(readFileSync(path,'utf8'),html);
  else writeFileSync(path,html);
  console.log('Checked',path,html.length);
}
