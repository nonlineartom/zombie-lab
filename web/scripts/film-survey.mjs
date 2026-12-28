// Inspect solved body positions to plan camera framings. No camera feeds the solver.
import {readFile,writeFile} from 'node:fs/promises';
import {Horde} from '../src/hordeWorld.ts';
import {resources} from '../training/evaluate.mjs';
import {laboratory} from '../training/siege.mjs';
import {extraRigs,mixedRigs,bigRigs} from '../src/packIntent.ts';
import {BodyRamp} from '../src/bodyRamp.ts';
import {Incline} from '../src/incline.ts';
import {inclineFile} from '../src/climbRuns.ts';
const [mj,a]=await resources(),create=await laboratory(),read=async f=>JSON.parse(await readFile('public/'+f+'.json'));
const tests=[
 ['ward',827,10,{fight:true,defend:true}],['run',972,12,{fight:true,defend:true,attention:true,variety:true,footing:true,student:true}],
 ['boots',1019,12,{footing:true}],['nurse',1851345005,15,{footing:true}],
 ['face',81,9,{fight:true,attention:true,footing:true,variety:true}],['pursuit',7,12,{fight:true,defend:true,attention:true,footing:true}],
 ['hands',0,10],['boost',0,10],['push',0,10],['hold',0,10],['steady',0,10],['catch',0,10],
 ['split',31107686,9,{mode:'cell42',sprint:'flow'}],['drive',31274193,9,{mode:'cell42',sprint:'steer'}],['tuck',31213645,9,{mode:'cell42',sprint:'tuck'}],
 ['wave',4420697,10,{mode:'draw',sprint:'flow',reserve:true,mixed:true,fit:'tangle-mantle',senseFeet:true,brace:true}],
 ['lift',22133,11,{mode:'direct',open:true}],['transfer',20197917,13,{mode:'tangle',mixed:true,fit:'tangle-palm',brace:true}],
 ['chain',4420697,10,{mode:'stampede',mixed:true,brace:true,senseFeet:true}],['jam',4013553,10,{mode:'fever',big:true,brace:true,press:true,senseFeet:true}]
];
for(const [name,seed,seconds,o] of tests){
 if(process.argv[2]&&!process.argv.slice(2).includes(name))continue;
 const bank=inclineFile(name);
 let h;
 if(!o){
   const r=bank?await read(bank):(await read('ramps'))[name];
   h=bank?new Incline(mj,a,r,false):new BodyRamp(mj,a,r,false,{pressure:r.policy&&['brace','pressure'].includes(r.policy)?(await read(r.policy)).weights:undefined,scramble:r.scramble?(await read('scramble')).weights:undefined});
   h.reset(r.seed);
 }else if(o.mode){
   const assembly=o.open?undefined:[0,1,2,3,4,5,6,7,8,9,10,...(o.big?bigRigs:o.mixed?mixedRigs:extraRigs)];
   h=await create({...o,assembly,dense:!o.open&&!o.press&&(!o.sprint||o.reserve),field:o.sprint&&!o.reserve,policy:o.brace?'platform':'lift',surge:o.sprint,reflex:o.sprint?(await read('teen-'+o.sprint)).weights:undefined});
   if(h.surge){h.surge.net={...h.surge.net,...await read('teen-pace')};h.surge.enabled=true}
   h.reset(seed);
 }else{
   h=new Horde(mj,a,seed,undefined,o.fight,0,o.attention,o.student?[await read('student')]:undefined,o.footing,o.variety,{autoDefense:o.defend});h.reset(seed);
 }
 const b=h.binding();
 const names=b.rigs.map(r=>r.id);
 const ind=b.rigs.map(r=>[r.root,...['head','l_hand','r_hand','l_foot','r_foot'].map(p=>b.names.indexOf(p+r.suffix))]);
 const record=[],events=[];
 let prior=0;
 for(let j=0;j<=seconds*50;j++){
   if(j)h.tick();
   if(j%5)continue;
   const f=h.frame(),pos=i=>i<0?null:Array.from(f.pos.subarray(i*3,i*3+3),v=>+v.toFixed(3)),yaw=i=>{
     const [w,x,y,z]=f.rot.slice(i*4,i*4+4);
     return +Math.atan2(2*(x*y+w*z),1-2*(y*y+z*z)).toFixed(2);
   };
   if(f.fight?.event?.t>prior){events.push(f.fight.event);prior=f.fight.event.t}
   record.push({p:pos(b.player),b:ind.map(ids=>[...ids.map(pos),yaw(ids[1])])});
 }
 const info={names,seed,events,over:h.climbs,hit:h.trial?.strike,record};
 await writeFile('../evidence/showcase/preview/'+name+'.json',JSON.stringify(info)+'\n');
 console.log(name,events.map(e=>[e.i,e.kind,e.t.toFixed(2)]),h.climbs?.length,info.hit?.t);
 h.dispose()
}
