// Held-out seeds with matched placements, conditions and routes.
// Average-action controls preserve mean effort and handedness, without
// any ability to react to the other walkers.
import assert from 'node:assert/strict';
import {outbreak} from '../training/fever-arena.mjs';
import {surge} from '../training/shock-arena.mjs';
import {collective} from '../training/collective-arena.mjs';
import {school,tuition} from '../training/wild-arena.mjs';
import {strains} from '../src/wildCrowd.ts';
import {SwarmNet} from '../src/swarmNet.ts';
const [wild,scope='quick']=process.argv.slice(2);
assert.ok(strains.includes(wild)||wild==='mix'||wild==='fever');
const ids=wild==='fever'?[4]:wild==='mix'?[0,1,2,3]:[strains.indexOf(wild)];
const means=[...strains,'fever'].map(()=>({cnt:0,acc:new Float64Array(5)}));
const calibrate=policy=>{
  for(const i of ids){
    const obj=means[i],net=i===4?policy.fever.net:policy.nets[i];
    net.run=function(){
      const a=SwarmNet.prototype.run.call(this);
      obj.cnt++;for(let k=0;k<a.length;k++)obj.acc[k]+=a[k];
      return a;
    };
  }
};
for(let i=0;i<3;i++)school({wild,seed:871035+721*i,count:[276,711,1230][i],layout:i,style:5-2*i,seconds:19},null,null,calibrate);
for(const i of ids){const obj=means[i];assert.ok(obj.cnt>0);obj.acc=obj.acc.map(a=>a/obj.cnt)}
const constant=policy=>{
  for(const i of ids){
    const net=i===4?policy.fever.net:policy.nets[i];net.action.set(means[i].acc);
    net.run=function(){return this.action};
  }
};
const quiet=policy=>{
  if(policy.fever){policy.gain=0;return}
  for(const i of ids)policy.nets[i].run=function(){
    this.obs[11]=0;
    return SwarmNet.prototype.run.call(this);
  };
};
const modes=wild==='fever'?{mix:p=>{p.fever.net.weights.fill(0)},constant,quiet,live:undefined}:{base:undefined,constant,quiet,live:undefined};
const scoreModel=wild==='fever'?outbreak:wild==='vortex'?collective:wild==='stampede'?surge:school;
const cases=scope==='full'?12:scope==='large'?3:3;
const rows={};
for(let i=0;i<cases;i++){
  const cfg={wild,causal:wild==='echo',seed:4203767+16759*i,layout:i%3,style:[5,0,3,1,5,2,4][i%7],hz:30,
    count:scope==='large'?5977:[477,977,1361,520,2400,5977][i%6],
    seconds:scope==='large'?44:scope==='full'?31:18};
  const out={};
  for(const [mode,prepare] of Object.entries(modes)){
    const r=scoreModel({...cfg,neutral:mode==='base'},null,null,prepare);
    const scores=Object.fromEntries(strains.map(k=>[k+'Score',tuition(r,k)]));
    for(const v of Object.values(r))assert.ok(Number.isFinite(v));
    out[mode]={...r,...scores};
    (rows[mode]??=[]).push(out[mode]);
  }
  console.log(JSON.stringify({cfg,out}));
}
const avg=xs=>Object.fromEntries(Object.keys(xs[0]).map(k=>[k,+((xs.reduce((a,row)=>a+row[k],0)/xs.length).toFixed(6))]));
const summary=Object.fromEntries(Object.entries(rows).map(([k,row])=>[k,avg(row)]));
console.log(JSON.stringify({wild,cases,summary,means:ids.map(i=>[...means[i].acc])}));
