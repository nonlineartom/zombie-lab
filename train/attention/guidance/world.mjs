import assert from 'node:assert/strict';
import {district,waveHalf} from '../../../web/src/district.ts';
import {CAPACITY} from '../../../web/src/attentionTracks.ts';
import {attachAttention} from '../../../web/src/crowdAttention.ts';
import {clearTrail} from '../../../web/src/attentionPath.ts';
import {crowd,onset,cutoff,rng} from '../profiles/trial.mjs';
import {seeds,weights} from '../profiles/weights.mjs';

const models=seeds.map(s=>weights(s));
export const reference={x:0,y:0};
export const at=160;
export function scenario(seed,n,fit=seed%3,ref=reference,options={}){
  const flow=crowd(n,seed,district,n>3000?waveHalf:50);
  attachAttention(flow,models[fit],seed,options);
  for(let t=0;t<onset;t++)flow.step(.05,ref.x,ref.y);
  return flow;
}

// A test set of possible locations and extents. Paths
// crossing geometry are ineligible for every selector.
export function paths(flow,seed,n,ref=reference){
  const random=rng(Math.imul(seed,1723897)+5123),phase=random()*2*Math.PI;
  const options=[];
  for(let k=0;k<500&&options.length<n;k++){
    const theta=phase+2.39996323*k,r=4+random()*13,len=7.5+random()*4;
    const end=theta+(random()-.5)*1.8;
    const x=ref.x+r*Math.cos(theta),y=ref.y+r*Math.sin(theta);
    const radius=[10,14,19,26][Math.floor(4*random())];
    const p={x,y,endX:x+len*Math.cos(end),endY:y+len*Math.sin(end),radius,level:.98};
    if(clearTrail(flow,p))options.push(p);
  }
  assert.equal(options.length,n);
  return options;
}

export function finish(flow,path,ref=reference){
  const n=flow.count;
  const mark=new Float32Array(2*n),end=new Float32Array(n),heard=new Uint8Array(n);
  for(let t=onset;t<at;t++){
    if(t===cutoff){mark.set(flow.x);mark.set(flow.y,n)}
    if(path&&t<=120&&t%8===0){
      const a=(t-onset)/80;
      flow.attention.emit({key:1,x:path.x*(1-a)+path.endX*a,y:path.y*(1-a)+path.endY*a,
        radius:path.radius,level:path.level});
      const {key}=flow.attention.tracks;
      for(let i=0;i<n;i++){
        for(let k=i*CAPACITY;k<(i+1)*CAPACITY;k++)if(key[k])heard[i]=1;
      }
    }
    flow.step(.05,ref.x,ref.y);
  }
  for(let i=0;i<n;i++)end[i]=Math.hypot(flow.x[i]-ref.x,flow.y[i]-ref.y);
  assert(end.every(Number.isFinite));
  return {mark,end,heard};
}

export function diverted(i,n,control,run,p,ref=reference){
  const x=run.mark[i],y=run.mark[n+i],u=control.mark[i],v=control.mark[n+i];
  return +(Math.hypot(x-ref.x,y-ref.y)-Math.hypot(u-ref.x,v-ref.y)>=.5&&
    Math.hypot(u-p.endX,v-p.endY)-Math.hypot(x-p.endX,y-p.endY)>=1);
}
