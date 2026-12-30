// Transfer to the stock district spawn and obstacle layout. One Node process
// times complete fixed steps without the renderer or articulated simulation.
import {cpus} from 'node:os';
import {performance} from 'node:perf_hooks';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {crowd,onset,cutoff,end} from './trial.mjs';
import {weights,seeds} from './weights.mjs';
import {district,waveHalf} from '../../../web/src/district.ts';
import {attachAttention} from '../../../web/src/crowdAttention.ts';
import {CAPACITY} from '../../../web/src/attentionTracks.ts';

const range=(x,y)=>Math.hypot(x,y);
const quantile=(v,p)=>+v.slice().sort((a,b)=>a-b)[Math.floor((v.length-1)*p)].toFixed(3);
const position=f=>[f.x.slice(),f.y.slice(),f.swarm.flock.seen.slice()];
const models=seeds.map(s=>weights(s));

function run(n,seed,mode,model,control){
  const f=crowd(n,seed,district,n===6000?waveHalf:50);
  const a=mode==='stock'?null:attachAttention(f,model,seed);
  const events=mode==='moving'?1:mode==='split'||mode==='blanket'?2:0;
  const time=[],heard=new Uint8Array(n),chose=new Uint8Array(n),direct=new Uint8Array(n);
  const active=new Uint8Array(n);
  let start,mid,peak=0,peakIndirect=0;
  for(let tick=0;tick<end;tick++){
    if(tick===onset){
      start=position(f);
      if(control)assert.deepEqual(start,control.start);
    }
    if(tick===cutoff)mid=position(f);
    const pulse=tick>=onset&&tick<=120&&tick%8===0;
    const begin=performance.now();
    if(pulse){
      for(let k=0;k<events;k++){
        const sign=k===0?1:-1;
        a.emit({key:k+1,x:sign*(4+(tick-onset)/8),y:sign*4,
          level:.98,radius:mode==='blanket'?500:26});
      }
    }
    f.step(.05,0,0);
    const elapsed=performance.now()-begin;
    if(tick>=onset&&tick<cutoff){
      time.push(elapsed);
      if(a){
        let count=0,followers=0;
        for(let i=0;i<n;i++){
          if(pulse){
            for(let j=i*CAPACITY;j<(i+1)*CAPACITY;j++)if(a.tracks.key[j])heard[i]=1;
          }
          if(a.focus[i]){
            count++;chose[i]=1;active[i]++;
            if(a.focus[i]>0)direct[i]=1;
            else followers++;
          }
        }
        peak=Math.max(peak,count);peakIndirect=Math.max(peakIndirect,followers);
      }
    }
  }
  const last=position(f);
  if(mode==='quiet'){
    assert.deepEqual(mid,control.mid);
    assert.deepEqual(last,control.last);
  }
  if(a)assert(!a.focus.some(Boolean));
  const row={n,seed,mode,fit:model?.seed??null,heard:0,unheardTurn:0,responded:0,investigated:0,
    sustainedFrames:0,seen:0,seeingTurn:0,diverted:0,divertedWithChoice:0,visibleDiverted:0,
    sideA:0,sideB:0,peak,peakIndirect,extraMetres:0,p50ms:quantile(time,.5),p95ms:quantile(time,.95)};
  for(let i=0;i<n;i++){
    assert(Number.isFinite(mid[0][i]+mid[1][i]+last[0][i]+last[1][i]+f.vx[i]+f.vy[i]));
    assert(!direct[i]||heard[i]);
    row.heard+=heard[i];row.responded+=chose[i];row.investigated+=direct[i];
    row.sustainedFrames+=+(active[i]>=20);
    row.unheardTurn+=+(chose[i]&&!heard[i]);
    row.seen+=start[2][i];row.seeingTurn+=+(start[2][i]&&chose[i]);
    if(!events)continue;
    const [u,v]=control.mid,x=mid[0][i],y=mid[1][i];
    const away=range(x,y)-range(u[i],v[i]);
    const A=range(u[i]-14,v[i]-4)-range(x-14,y-4);
    const B=events===2?range(u[i]+14,v[i]+4)-range(x+14,y+4):-Infinity;
    if(away>=.5&&Math.max(A,B)>=1){
      row.diverted++;
      row.divertedWithChoice+=chose[i];
      row.visibleDiverted+=start[2][i];
      if(A>=B)row.sideA++;else row.sideB++;
    }
    row.extraMetres+=range(last[0][i],last[1][i])-range(control.last[0][i],control.last[1][i]);
  }
  row.extraMetres=+(row.extraMetres/n).toFixed(5);
  return {start,mid,last,row};
}

const [out,count='6',base='35121']=process.argv.slice(2);
assert(out&&+count>0);
mkdirSync(out,{recursive:true});
const data={cpu:cpus()[0].model,node:process.version,hz:20,seconds:12,
  activeSteps:cutoff-onset,rows:[]};
for(const n of [1000,6000]){
  for(let j=0;j<+count;j++){
    const seed=j+(+base);
    const control=run(n,seed,'stock');
    data.rows.push(control.row);
    const quiet=run(n,seed,'quiet',models[j%3],control);
    data.rows.push(quiet.row);
    for(let i=0;i<seeds.length;i++){
      const model=models[(j+i)%3];
      for(const mode of ((i+j)%2?['moving','split']:['split','moving'])){
        data.rows.push(run(n,seed,mode,model,control).row);
      }
    }
    data.rows.push(run(n,seed,'blanket',models[j%3],control).row);
    console.log(n,seed,'complete',data.rows.length, 'runs');
    writeFileSync(join(out,'district.json'),JSON.stringify(data,null,2)+'\n');
  }
}
