// Release longitudinal groups from rest, each onto previously settled rigs.
// Only start position, initial orientation and membership are varied.
import {settle,heightProbe} from './mound.mjs';
import {writeFile,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const folder=new URL('../../evidence/mound/',import.meta.url);
const save=(name,o)=>writeFile(new URL(name+'.json',folder),JSON.stringify(o,(k,v)=>typeof v==='number'?+v.toFixed(7):v));
const load=async name=>JSON.parse(await readFile(new URL(name+'.json',folder),'utf8'));
export async function shape(name,o){
 const {seed=4587,h=2.9,tiers=3,width=.24,step=.66,start=-.91,tilt=73,roll=0,ids=[5,2,3,1],per=2,jitter=.05,alt=false,base,offset=0,drop=.67,course=false,turn=0}=o;
 let r=seed;
 const draw=()=>((r=(Math.imul(1664525,r)+1013904223)>>>0)/4294967296),noise=amp=>(draw()-.5)*amp;
 const p=base?await load(base):{h,ids:[],geoms:[],pos:[],rot:[],rest:[]};
 const max=(x,y,high=0)=>{
   for(const {a,b=a,r} of p.geoms){
     if(Math.min(a[0],b[0])-r>x+.97||Math.max(a[0],b[0])+r<x-1.33||Math.min(a[1],b[1])-r>y+.52||Math.max(a[1],b[1])+r<y-.52)continue;
     high=Math.max(high,Math.max(a[2],b[2])+r);
   }
   return high;
 };
 for(let n=0;n<tiers;n++){
   let xs=[start-(tiers-n-1)*step];
   if(course)xs=Array.from({length:tiers-n},(_,i)=>start-i*step);
   for(const at of xs)for(let k=0;k<per;k++){
     const id=ids[(p.ids.length)%ids.length],x=at+noise(jitter);
     const y=offset+(k-(per-1)/2)*width*2+noise(jitter);
     const a=noise(turn),b=tilt+noise(4),c=noise(roll);
     const dir=alt&&n%2===1;
     const layer=[[id,x,y,drop+max(x,y),a,dir?b-180:b,c]];
     const v=await settle(p,layer,340);
     p.rest.push(v);
   }
 }
 p.recipe=o;
 await save(name,p);
 return p;
}
export function inspect(p){
 const probe=heightProbe(p,p.h);
 let x0=Math.min(...p.geoms.map(g=>Math.min(g.a[0],(g.b||g.a)[0])-g.r));
 const rows=[];for(let j=-2;j<=2;j++){
   const row=[];for(let x=x0;x<0;x+=.10)row.push(Math.round(probe(x,j*.1)*10).toString(36).replace('0','.'));
   rows.push(row.join(''));
 }
 console.log('sleeping',p.ids.length,'vmax',Math.max(...p.rest).toFixed(3),'x0',x0.toFixed(2),'peak',Math.max(...p.geoms.map(g=>Math.max(g.a[2],(g.b||g.a)[2])+g.r)).toFixed(2),'\n'+rows.join('\n'));
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 const [name,cfg]=process.argv.slice(2);
 const p=cfg?await shape(name,JSON.parse(cfg)):await load(name);
 inspect(p);
}
