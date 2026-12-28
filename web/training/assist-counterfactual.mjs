// Independent, uninterrupted, side-by-side physics runs. The only difference
// is enabling a second pressure response. No state is copied between worlds.
import {readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {assistSize} from '../src/assistPolicy.ts';
import {lab} from './assist-lab.mjs';

const [seed='74042973',stage='wide',cast='8,4',length='4.4']=process.argv.slice(2);
const ids=cast==='all'?Array.from({length:11},(_,i)=>i):cast.split(',').map(Number);
const scene={ids,stage,seed:+seed,base:'launch',seconds:+length};
const load=async name=>JSON.parse(await readFile('../evidence/assists/'+name+'/center.json','utf8')).weights;
const original=await load('joint1'),compression=await load('brace1');
assert.deepEqual(original,compression.slice(0,assistSize));
const worlds=await Promise.all([lab(),lab()]);
try{
 const [a,b]=await Promise.all(worlds.map((env,j)=>env.setup({...scene,weights:j?compression:original})));
 const diff=()=>a.pack.data.qpos.reduce((d,x,k)=>Math.max(d,Math.abs(x-b.pack.data.qpos[k])),0);
 const trace={scene,firstLoad:[],firstResponse:[],firstDifference:null,identicalSteps:0};
 assert.equal(diff(),0);
 const seen=new Set(),pressed=new Set();
 for(let step=0;step<Math.round(+length*50);step++){
   const before=b.time;
   for(let i=0;i<ids.length;i++){
     const load=[b.footing.activation(i,0),b.footing.activation(i,1)];
     if(Math.max(...load)>.0001&&!pressed.has(i)){
        trace.firstLoad.push({i,id:b.cast[i].id,t:before,bodyWeights:[...b.footing.load.slice(2*i,2*i+2)]});
        pressed.add(i);
     }
   }
   a.tick();b.tick();
   const delta=diff();
   if(!pressed.size)assert.equal(delta,0);
   for(let i=0;i<ids.length;i++){
     const s=b.pack.sims[i];
     if(!seen.has(i)){
       const amount=Math.max(...Array.from({length:s.nAct},(_,j)=>Math.abs(a.pack.data.ctrl[s.firstMotor+j]-b.pack.data.ctrl[s.firstMotor+j])));
       if(amount>0){
         trace.firstResponse.push({i,id:b.cast[i].id,t:before,delta:amount,pressureObserved:pressed.has(i)});
         seen.add(i);
       }
     }
   }
   if(!trace.firstDifference){
     if(delta)trace.firstDifference={from:before,to:b.time,maximum:delta};
     else trace.identicalSteps++;
   }
   for(const h of [a,b])assert.ok(!h.pack.data.xfrc_applied.some(x=>x)&&!h.pack.data.qfrc_applied.some(x=>x));
 }
 for(const h of [a,b])assert.equal(h.pack.sims[0].warningCount(),0);
 if(trace.firstDifference){
   assert.ok(trace.firstLoad[0].t<=trace.firstDifference.from);
   assert.ok(trace.firstResponse.some(u=>u.t===trace.firstDifference.from&&u.pressureObserved));
 }
 const result=h=>({lift:h.trial.bestLift,supported:h.trial.bestAssisted,strike:h.trial.strike});
 console.log(JSON.stringify({...trace,upperResponse:result(a),bothResponses:result(b)},(k,v)=>typeof v==='number'?+v.toFixed(9):v,2));
}finally{for(const env of worlds)await env.close()}
