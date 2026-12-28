import {settle} from './mound.mjs';
import {writeFile} from 'node:fs/promises';
import {inspect} from './mound-shape.mjs';
const dir=new URL('../../evidence/mound/',import.meta.url);
export async function assemble(o={}){
 const {name='A',seed=83834,layers=2,step=.53,base=3,edge=.43,span=1.08,ids=[2,0,5],startTilt=72,skid=.23,top=8,offset=.15,roll=0,flat=false,twist=5,stepSlope=1.1,h=2.9,phase=.07}=o;
 const p={h,ids:[],pos:[],rot:[],geoms:[],rest:[],recipe:o};
 let r=seed;
 const draw=()=>((r=(Math.imul(1664525,r)+1013904223)>>>0)/4294967296),noise=a=>a*(draw()-.5);
 const under=(x,radius=.57)=>{
    let hi=0;
    for(const {r,a,b=a} of p.geoms)
      if(Math.min(a[0],b[0])-r<=x+radius&&Math.max(a[0],b[0])+r>=x-radius)hi=Math.max(hi,Math.max(a[2],b[2])+r);
    return hi;
 };
 for(let t=0;t<layers;t++){
   const row=[];
   for(let j=0;j<Math.max(1,base-Math.round(t*stepSlope));j++){
     const sign=draw()>.5?1:-1;
     const x=-edge-j*step-(t%2)*phase+noise(.017);
     row.push([ids[Math.floor(draw()*ids.length)],x,sign*(-offset+noise(.09)),under(x)+.47,sign*90+noise(twist),90+noise(4),noise(roll)]);
   }
   p.rest.push(await settle(p,row));
 }
 if(!flat){
  // Two long, prone bodies drape over the upper row.
  const v=under(-1.1,2.9),b=startTilt+noise(3);
  const pair=[-1,1].map(side=>[top,-span+noise(.03),side*skid,v+.84,noise(2),b+noise(1.5)]);
  p.rest.push(await settle(p,pair));
 }
 return p;
}
const [n='0',count='4',cfg='{}']=process.argv.slice(2);
for(let k=+n;k<+n+Number(count);k++){
 const o={name:'bed'+k,seed:13871+1133*k,base:2+k%3,layers:1+k%3,roll:(k%5)*4,step:.57+.02*(k%4),edge:.37+.03*(k%6),skid:.221+.022*(k%3),startTilt:77-4*(k%3),...JSON.parse(cfg)};
 try{
  const p=await assemble(o);
  console.log(o.name);inspect(p);
  await writeFile(new URL(o.name+'.json',dir),JSON.stringify(p,(k,v)=>typeof v==='number'?+v.toFixed(7):v));
 }catch(e){console.log(o.name,'skip',e.message)}
}
