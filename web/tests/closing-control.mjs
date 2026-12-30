// The hold control must do exactly what the ordinary yard does. Check
// all bodies at every 20 ms step, including after a prior intervention.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {liveHunt} from '../src/huntPolicy.ts';
import {laboratory} from '../training/hunt-yard.mjs';
import {closingLab} from '../training/closing-lab.mjs';
import {schedule} from '../training/closing-match.mjs';

const asset=key=>readFile(new URL('../public/hunt-'+key+'.json',import.meta.url),'utf8').then(JSON.parse);
const cfg=liveHunt({mix:'mixed',quiet:false,shuffle:0},await asset('rush'),await asset('dash'),'cast');
const plain=await laboratory({...cfg,all:true,clearScatter:true});
const lab=await closingLab();
const tasks=schedule(false);
let checked=0,choices=0,contacts=0;
try{
  // Both mixtures, both spawn styles, with and without defence, including
  // fixed inputs. Reuse the same world so a stale pace or turn is visible.
  for(const id of [0,1,6,7,66,67,68,69]){
    const t=tasks[id];
    let nudges=0;
    lab.play({...t,seconds:4,choose:()=>{nudges++;return 3}});
    assert.ok(nudges);
    const poses=[],velocity=[];
    const base=plain.run({...t,trace:true,afterTick(h){
      poses.push(h.pack.data.qpos.slice());velocity.push(h.pack.data.qvel.slice());
    }});
    let count=0,frames=0;
    const hold=lab.play({...t,choose:()=>{count++;return 0},afterTick(h,k){
      assert.ok(frames===k&&poses[k].every((v,j)=>v===h.pack.data.qpos[j]),'pose '+t.seed+' step '+k);
      assert.ok(velocity[k].every((v,j)=>v===h.pack.data.qvel[j]),'velocity '+t.seed+' step '+k);
      frames++;
    }});
    assert.ok(count&&frames===50*t.seconds&&frames===poses.length);
    assert.deepEqual(base.initial,hold.initial);assert.deepEqual(base.startXY,hold.startXY);
    assert.deepEqual(base.row,hold.row);assert.deepEqual(base.pose,hold.pose);
    contacts+=base.row.events.length;
    checked+=frames;choices+=count;
    console.log('Same motion',t.seed,frames,'steps',count,'openings');
  }
}finally{plain.close();lab.close()}
console.log(checked,'steps',choices,'decisions and',contacts,'events identical with the usual approach.');
