// Build a stationary lab fixture from ordinary bodies settled by gravity.
// Place each body above all previous contacts. Only serialized solved poses
// become the terrain, with no ramps, pads or smoothed collision geometry.
import {settle} from './mound.mjs';
import {inspect} from './mound-shape.mjs';
import {writeFile} from 'node:fs/promises';
import {root} from './scramble-lab.mjs';
import {pathToFileURL} from 'node:url';

export async function shape(o){
  const {h=2.9,rows=[9,2],step=.49,offset=.46,sweep=.11,
    tiers=[],cover=[8,8],near=1.02,spread=.225,pitch=75,roll=0,stagger=0}=o;
  const p={h,ids:[],geoms:[],pos:[],rot:[],rest:[],recipe:o,drops:[]};
  const peak=()=>Math.max(0,...p.geoms.map(g=>Math.max(g.a[2],g.b?.[2]??0)+g.r));
  async function add(id,x,y,a,b,c=0){
    const start=[id,x,y,peak()+(Math.abs(b-90)>5?.85:.51),a,b,c];
    p.drops.push(start);
    p.rest.push(await settle(p,[start],490));
  }
  for(let j=0;j<rows.length;j++){
    const sign=(j&1)?-1:1;
    await add(rows[j],-offset-step*j,-sign*sweep,sign*90,90);
  }
  for(const [id,x,y,yaw=90,tilt=90,rotate=0] of tiers)await add(id,x,y,yaw,tilt,rotate);
  for(let i=0;i<cover.length;i++)await add(cover[i],-near-(i%2)*stagger,(2*i-cover.length+1)*spread,0,pitch,roll);
  return p;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [name,cfg='{}']=process.argv.slice(2);
  const p=await shape(JSON.parse(cfg));
  inspect(p);
  await writeFile(new URL(name+'.json',root),JSON.stringify(p,(k,v)=>typeof v==='number'?+v.toFixed(7):v));
}
