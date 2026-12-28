import type * as T from 'three';
import { district } from './district.ts';
import { CrowdFlow } from './crowdFlow.ts';
import { Knockdowns } from './knockdowns.ts';
import { knockBank } from './knockPose.ts';
import { buildMassRenderer } from './massRenderer.ts';
import { loadSprints } from './sprintBank.ts';
import type { Binding } from './hordeWorld.ts';
import type { PromotionFrame } from './promotion.ts';
import { CrowdBlend, type CrowdSnapshot } from './crowdBlend.ts';

export async function distant(renderer:T.WebGLRenderer,scene:T.Scene,bind:Binding,seed:number,progress:(n:number)=>void){
  const [poses,knocks]=await Promise.all(['crowd-walk.bin','crowd-knock.bin'].map(async file=>{
    const response=await fetch(file);
    if(!response.ok)throw Error('Missing '+file);
    return new Float32Array(await response.arrayBuffer());
  }));
  const [version,n,count,dt]=poses;
  const end=bind.rigs[bind.templates]?.root??bind.names.length;
  if(version!==1||n!==end||poses.length!==4+n*7*count)throw Error('Rebuild crowd-walk.bin for this cast');
  // Duplicate physics slots can reuse the original set of GPU stride tables.
  const templates={...bind,names:bind.names.slice(0,end),rigs:bind.rigs.slice(0,bind.templates)};
  const frames=Array.from({length:count},(_,i)=>{
    const offset=4+i*7*n;
    return {t:dt*i,pos:poses.subarray(offset,offset+3*n),rot:poses.subarray(offset+3*n,offset+7*n)};
  });
  const flow=new CrowdFlow(bind.crowd-bind.rigs.length,seed,district,bind.travel,true,bind.swarm,bind.waves,bind.half,bind.strain);
  const falls=new Knockdowns(flow),blend=new CrowdBlend(flow);
  const sprints=await loadSprints(templates,frames);
  const draw=await buildMassRenderer(renderer,scene,templates,frames,flow.count,knockBank(knocks),n=>progress(bind.rigs.length+n),sprints);
  flow.stride.set(draw.stride);
  const near=bind.rigs.map(r=>({x:0,y:0,radius:r.id==='bloated_giant'?.65:r.id==='legless'?.65:.40}));
  let last=0,time=0;
  const stats={visible:0,near:0,mid:0,far:0,triangles:0,calls:0,steer:0,steps:0,handoffs:0,down:0,falls:0,tableBytes:draw.tableBytes};
  const inspection:{on:boolean;proxy?:number;other?:number;highlight?:number}={on:false};
  return {flow,falls,stats,inspection,reset(s:number){last=time=0;draw.reset();blend.reset();flow.reset(s);falls.reset();stats.down=stats.falls=0},
    sample(t:number,player:T.Vector3,roots:T.Vector3[],packet?:PromotionFrame,next?:PromotionFrame,queued?:readonly CrowdSnapshot[]){
      time=t;
      if(packet){
        packet=blend.sample(flow,t,packet,next,queued);
        last=packet.steps;
        stats.steer=packet.steer;stats.steps=packet.steps;stats.handoffs=packet.count;
        stats.down=packet.down;stats.falls=packet.falls;
        return;
      }
      for(let i=0;i<near.length;i++){near[i].x=roots[i].x;near[i].y=roots[i].y}
      const start=performance.now();let n=0;
      while(last+1/30<=t+1e-6){
        flow.step(1/30,player.x,player.y,near);last+=1/30;n++;
      }
      if(n){const cost=(performance.now()-start)/n;stats.steer+=(cost-stats.steer)*(stats.steps?.075:1);stats.steps+=n}
      stats.down=falls.down;stats.falls=falls.total;
    },
    render(camera:T.Camera){
      Object.assign(stats,draw.update(camera,flow,inspection,time));
    }};
}
