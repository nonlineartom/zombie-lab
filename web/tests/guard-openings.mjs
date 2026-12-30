import assert from 'node:assert/strict';
import {guardOpenings,guardReport,contactTrace} from '../training/guard-openings.mjs';

const trial=[{i:0,kind:'shove',t:.52,readyAt:1.26,damage:0},
  ...Array.from({length:7},(_,i)=>({i,kind:'mouth',damage:23,t:.91+.1*i}))];
const traced=contactTrace(trial,true);
assert.deepEqual(traced.contacts[0],[520,0,'shove',0,1260]);
assert.deepEqual(traced.hits.at(-1),[1310,4,8]);
assert.deepEqual(contactTrace(trial,false),{hits:traced.hits});
const task={seed:0,guard:true,seconds:16,mode:'hunt',pattern:null};
const links=[[17,0,1],[17,1,0],[28,0,2]];
const contacts=[
  [3900,0,'parry',0,4250],
  [3900,1,'hand',3],  // same instant
  [4000,0,'hand',6],  // the original attacker
  [4010,1,'grip',0],
  [4015,1,'hand',4],
  [4200,2,'mouth',13],
  [4250,3,'hand',4],  // guard ready again
  [5010,2,'shove',0,5600],
  [5560,0,'mouth',17],
  [15400,3,'shove',0,16100], // end of chase cuts recovery short
  [15500,1,'hand',3]
];
const hits=contacts.filter(c=>c[3]).map(([t,i,,hp])=>[t,i,hp]);
const run={contacts,hits,links};
const rows=guardOpenings(run,task);
assert.equal(rows.length,2);
assert.deepEqual(rows.map(x=>x.losses),[contacts.slice(4,6),[contacts[8]]]);
const clipped={contacts:[[500,1,'shove',0,1210],[720,2,'hand',1]],hits:[[720,2,1]]};
assert.equal(guardOpenings(clipped,task)[0].losses.length,1);
function reject(f){
  const c=structuredClone(run);
  f(c);
  assert.throws(()=>guardOpenings(c,task));
}
reject(c=>c.contacts[0][4]=4170);
reject(c=>c.contacts[0][4]=4299);
reject(c=>c.contacts[7][4]=6120);
reject(c=>c.contacts[6]=[4245,3,'parry',0,4745]);
reject(c=>c.hits[0][2]++);
reject(c=>c.contacts[2][3]=95);
assert.throws(()=>guardOpenings(run,{...task,guard:false}));
const roles='afbc'.repeat(6)+'af';
const runs={usual:run,model:run,private:run,simple:run,individual:run,previous:run};
const idle={contacts:[],hits:[],links:[]};
const blank=Object.fromEntries(Object.keys(runs).map(k=>[k,idle]));
const tasks=[task,{...task,seed:1,pattern:'ramp',mode:'wild'},{...task,seed:2,guard:false}];
const report=guardReport(tasks.map(({seed})=>({seed,roles,runs:seed===0?runs:blank})),tasks);
assert.equal(report.all.n,2);
assert.equal(report.automatic.n,1);
assert.equal(report.commands.n,1);
assert.equal(report.wild.means.model.breach,0);
assert.deepEqual(report.mixed.means.model,{blocks:2,openings:2,breach:1,hp:34,total:50,pair:1});
assert.equal(report.counts.simple.order.aggressive.fast,1);
assert.equal(report.counts.model.order.boisterous.aggressive,1);
assert.equal(report.counts.model.roles.fast.extraHP,4);
assert.equal(report.counts.private.roles.boisterous.extraHP,13);
assert.equal(report.modelVsUsual.hp.lo,0);
console.log('Parries, shoves, real recovery times, role order and same-step exclusions passed.');
