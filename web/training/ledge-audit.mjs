// Hold the pile, avatar, player and motor caps constant. Drop all corrections,
// just the arms, all palm sensor inputs, or remove the passive bodies.
import {ledgeLab,read,root} from './ledge.mjs';
import {handFeatures} from '../src/handSupport.ts';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [source='first-teen',trials='0',shard='0']=process.argv.slice(2),o=await read(source),seed=Number(shard);
assert.equal(o.cfg.active,5);
const rows=[];
const modes=Number(trials)?['trained']:['trained','original','armsOff','palmsOff','bare'];
let state=213125+seed*317111;
const u=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)*2-1;
const round=(k,x)=>typeof x==='number'?Number(x.toFixed(5)):x;
for(const mode of modes){
 const weights=o.weights.map((v,k)=>mode==='original'||mode==='armsOff'&&k<4*handFeatures||
   mode==='palmsOff'&&[10,11].includes(k%handFeatures)?0:v);
 const {reset,h,run}=await ledgeLab({...o,weights,bare:mode==='bare',audit:true});
 try{
  for(let j=0;j<Math.max(1,Number(trials));j++){
    const amp=Number(trials)?[.0002,.002,.02,.06][j%4]:0;
    const x=amp*u(),y=amp*u(),yaw=amp*u()*.37;
    Object.assign(h.fixture,{x:o.cfg.x+x,y:o.cfg.y+y,yaw:o.cfg.yaw+yaw});
    reset();const a=run(11);
    const record={source,mode,amp,x,y,yaw,box:o.cfg.height,used:a.loaded,plant:a.maxGrip,active:a.active,activeImpulse:a.activeNs,
      activeRise:a.activeRise,powered:a.powered,armJ:a.armJ,driveTime:a.driveTime,driveRise:a.driveRise,
      driveTravel:a.driveTravel,motorNs:a.motorNs,steps:a.deckSteps,standing:a.standing,stun:a.stun,held:a.held,hit:a.hit?.t,part:a.hit?.part,
      power:a.peak,motorExcess:a.peakMotor,passive:a.passive,external:a.external};
    rows.push(record);console.log(JSON.stringify(record,round));
  }
 }finally{h.dispose()}
}
await writeFile(new URL(source+'-'+(Number(trials)?'starts-'+seed:'controls')+'.json',root),JSON.stringify(rows,round,2));
