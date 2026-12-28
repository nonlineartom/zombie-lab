// Search over the *initial* layout of sleeping bodies. The ray samples are
// an offline way to rank piles once they settle. The walker cannot see them.
import {pileLab,layouts} from './pile.mjs';
import {readFileSync} from 'node:fs';
const opts=JSON.parse(process.argv[2]||'{}');
let state=opts.start??2107;
function rand(){state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296}
function pick(a){return a[Math.floor(rand()*a.length)]}
function make(){
 if(opts.lip){
   const cluster=layouts.low.slice(),w=pick([1,-1]);
   const yaw=w*90+pick([0,0,1,-1]);
   const row=[pick([8,8,2,0,5]),-.12-.055*rand(),-w*(.07+.24*rand()),1.34,yaw,90,w*pick([80,90,95])];
   cluster.push(row);
   if(rand()<.6)cluster.push([pick([8,8,2,5]),-.12-.085*rand(),w*(.09+.19*rand()),1.99,-w*90,90,-w*pick([80,90,95])]);
   return cluster;
 }
 const cluster=[];
 // A first crosswise body turned on one shoulder beside the wall.
 const rise=pick([8,2,5,0]);
 const w=pick([1,-1]);
 cluster.push([rise,-.158,w*(-.14-.06*rand()),.46,w*90,90,w*90]);
 const anchor=pick([8,2,2,2,5]);
 cluster.push([anchor,-.46-.08*rand(),-.19+.08*rand(),.98,90,90,pick([0,0,10,-10])]);
 let top=1.42;
 if(rand()<.58){
   cluster.push([pick([2,8,5,8]),-.16-.12*rand(),.1+.13*rand(),top,-90,90,pick([0,-90])]);
   top+=.48;
 }
 const run=pick([-.97,-.89,-1.04,-.82]),splay=.233+rand()*.023;
 for(const sign of [-1,1])cluster.push([8,run,sign*splay,top,0,pick([68,72,76])]);
 return cluster;
}
function sample(h) {
 const {mj,model,data}=h.pack,id=new mj.IntBuffer(1),nrm=new mj.DoubleBuffer(3);
 try {
  const profile=[];
  for(let k=0;k<15;k++){
   const x=-1.5+.1*k;const vals=[];
   for(let j=-5;j<=5;j++) {
     const y=.05*j,dist=mj.mj_ray(model,data,[x,y,1.7],[0,0,-1],[1,1,1,1,1,1],true,-1,id,nrm);
     vals.push(dist>=0?1.7-dist:0);
   }
   vals.sort((a,b)=>a-b);profile.push([vals[2],vals[5],vals[9]]);
  }
  let error=0;
  for(let k=0;k<profile.length;k++){
    const x=-1.5+.10*k,target=Math.max(.05,(opts.height??.60)*(x+1.6)/1.7);
    const [lo,mid,hi]=profile[k];
    error+=(.25*Math.abs(lo-target)+Math.abs(mid-target)+.5*Math.abs(hi-target))*(k<10?.5:1);
    if(k>0)error+=Math.max(0,Math.abs(profile[k-1][1]-mid)-.12);
  }
  return {error,profile:profile.map(row=>row.map(v=>+v.toFixed(3)))};
 }finally{id.delete();nrm.delete()}
}
const tests=(opts.files??['low-46','low-48','low-3114436873','low-1977272317','step-high']).map(stem=>JSON.parse(readFileSync(new URL('../../evidence/pile/'+stem+'.json',import.meta.url))));
for(let i=0;i<(opts.count??40);i++){
 const layout=make(),cfg={...tests[0],layout,height:opts.height??.60};
 try{
  const {run,h,reset}=await pileLab(cfg);
  try{
   const v=sample(reset(cfg));
   const attempts=v.error<(opts.threshold??0)?tests.map(a=>run(a,6.3)):[];
   console.log(JSON.stringify({i,layout,...v,attempts}));
  }finally{h.dispose()}
 }catch(e){if(!e.message.startsWith('Initial overlaps '))throw e}
}
