// Spectator only. Find a clear sightline to a moving shoe under pressure.
// Re-run with the given seed. No camera or steering inputs reach the pilot.
import {Horde} from '../src/hordeWorld.ts';
import {resources} from '../training/evaluate.mjs';
import {Promotion} from '../src/promotion.ts';
import {district} from '../src/district.ts';
import {readFile} from 'node:fs/promises';
const seed=+(process.argv[2]??8),duration=+(process.argv[3]??42),n=+(process.argv[4]??500);
const read=k=>readFile(new URL('../public/'+k,import.meta.url));
const [mj,assets]=await resources(),bank=await read('promotion.bin');
const bundle=[JSON.parse(await read('student.json')),...JSON.parse(await read('specialists.json'))];
const options={near:23,treads:true,autoDefense:true,travel:true,swarm:true,waves:true,expanded:n>=3000,scheduledTouch:true};
const world=new Horde(mj,assets,seed,undefined,true,n,true,bundle,true,false,options);
const pool=new Promotion(world,bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.byteLength),true);
const f=pool.flow;
world.reset(seed);pool.reset(seed);
const frames=[],scored=[];
const view=Array.from({length:16},(_,i)=>{
  const phi=i*Math.PI/8;
  return {ux:Math.sin(phi),uy:-Math.cos(phi),pan:phi-.58};
});
try{
  const span=30;
  for(let step=0;step<=duration*50;step++){
    if(step){world.tick();pool.step()}
    if(step%10)continue;
    const {player:p}=world;
    const a=Array.from(f.x,(x,i)=>({x,y:f.y[i],h:f.yaw[i],rad:f.radius[i],ok:f.knockdown[i]<0,step:f.steps.stepHip[i]>.02,dist:Math.hypot(x-p.x,f.y[i]-p.y)}));
    a.push(...world.actors.map((z,i)=>({x:z.x,y:z.y,rad:pool.near[i].radius,ok:z.up})),{x:p.x,y:p.y,ok:true,rad:.34});
    frames.push(a);if(frames.length<=span)continue;
    if(frames.length>span+1)frames.shift();
    if(step%50)continue;
    for(let i=0;i<f.count;i++){
      const k=f.rig[i];
      if(k===4||k===10||!a[i].ok||a[i].dist>12)continue;
      let back=0,side=0,travel=0,high=0,ok=true,peak=0;
      for(let j=1;j<frames.length;j++){
        const z=frames[j][i],prev=frames[j-1][i];
        if(!z.ok||!prev.ok){ok=false;break}
        const dx=z.x-prev.x,dy=z.y-prev.y,c=Math.cos(z.h),s=Math.sin(z.h);
        back+=Math.max(0,-dx*c-dy*s);side+=Math.abs(dy*c-dx*s);
        travel+=Math.hypot(dx,dy);high+=+z.step;
        peak=Math.max(peak,Math.hypot(dx,dy));
      }
      if(!ok||back+.68*side<.55||peak>.49||high>7)continue;
      const votes=new Float32Array(view.length);
      let close=0;
      for(let j=0;j<frames.length;j+=2){
        const row=frames[j],z=row[i],pen=new Float32Array(view.length);
        let near=0;
        for(let r=0;r<row.length;r++){
          if(i===r)continue;
          const b=row[r],dx=b.x-z.x,dy=b.y-z.y,d=dx*dx+dy*dy;
          if(d>20)continue;
          if(d<(b.rad+z.rad+.16)**2)near++;
          for(let q=0;q<view.length;q++){
            const {ux,uy}=view[q],along=dx*ux+dy*uy;
            if(along<.07||along>4.1)continue;
            const side=Math.abs(dx*uy-dy*ux);
            pen[q]=Math.max(pen[q],Math.min(1,Math.max(0,(b.rad+.25-side)*2))*(b.ok?1:.52));
          }
        }
        for(let q=0;q<view.length;q++){
          const {ux,uy}=view[q];
          for(const b of district)for(let dist=.5;dist<4.5;dist+=.5)
            if(Math.abs(z.x+dist*ux-b.x)<b.w/2+.2&&Math.abs(z.y+dist*uy-b.y)<b.d/2+.2)pen[q]=1;
          votes[q]+=pen[q];
        }
        if(near)close++;
      }
      if(close<5)continue;
      const best=Math.min(...votes),pan=view[votes.indexOf(best)].pan;
      const score=(back+side*.75)*Math.sqrt(close)*Math.max(.02,1-best/8);
      scored.push({score,i,k,t:step/50-6,pan,back,side,travel,high,close,peak,best});
    }
  }
  const use=[];
  for(const a of scored.sort((a,b)=>b.score-a.score)){
    if(use.some(b=>b.i===a.i))continue;
    use.push(a);if(use.length===12)break;
  }
  console.log(JSON.stringify(use,(_,v)=>typeof v==='number'?+v.toFixed(3):v,1));
}finally{pool.dispose();world.dispose()}
