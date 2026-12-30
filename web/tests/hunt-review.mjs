import assert from 'node:assert/strict';
import {contacts,describe,rushes} from '../src/huntReview.ts';
const row=(i,t,damage=5,kind='hand',side=0)=>({i,t,kind,side,damage});
const frame=(...impacts)=>({frame:{hunt:{roles:[2,3,0,1]},impacts}});
const a=row(0,.02),b=row(1,.02),c=row(2,.815),d=row(1,1.615,12,'mouth',2);
const data=contacts([frame(a,b),frame(),frame(row(1,.30,0,'grip',1)),frame(c),frame(d)]);
assert.deepEqual(data.map(t=>t.index),[0,0,2,3,4]);
assert.deepEqual(data.map(t=>t.role),[2,3,3,0,3]);
assert.deepEqual(data.map(t=>t.partner),[undefined,a,undefined,b,undefined]);
assert.equal(describe(c),'Left hand −5 HP');
assert.equal(describe(d),'Bite −12 HP');
assert.equal(describe(data[2].event),'Right grip');
assert.equal(contacts([frame(a,row(0,.1))])[1].partner,undefined);
const measured=(t,pairs=[],hp=92,...impacts)=>({frame:{
  t,hunt:{roles:[1,1,3,2],surges:{pairs}},fight:{hp},impacts}});
const reading=[
  measured(3,[0,1,1,2],92,row(0,3)),
  measured(3.02,[0,1,1,2],92,row(3,3.015)),
  measured(3.2,[1,0],92,row(1,3.2,0,'grip')),
  measured(7,[3,2],22,row(0,7)),
  measured(7.02,[3,2],17,row(2,7.005)),
  measured(7.2,[1,2],0),
];
assert.deepEqual(rushes(reading,contacts(reading)),[
  {index:0,ms:3000,a:0,b:1,hit:3,complete:true},
  {index:0,ms:3000,a:1,b:2,hit:-1,complete:true},
  {index:2,ms:3200,a:1,b:0,hit:3,complete:true},
  {index:3,ms:7000,a:3,b:2,hit:4,complete:false},
]);
assert.deepEqual(rushes([],[]),[]);
const ended=[measured(3,[0,2],5),measured(3.02,[],0,row(1,3.005),row(2,3.015))];
assert.deepEqual(rushes(ended,contacts(ended)),[
  {index:0,ms:3000,a:0,b:2,hit:-1,complete:true},
]);
console.log('Paired rushes and the four-second contact window passed.');
console.log('Simultaneous attacks, same attacker and the 800 ms cutoff passed.');
