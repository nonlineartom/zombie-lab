import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {reference,scenario,paths,finish} from './world.mjs';
import {measure} from './measure.mjs';
import {TrailAdvisor} from '../../../web/src/trailAdvisor.ts';
import {clearTrail} from '../../../web/src/attentionPath.ts';

const data=JSON.parse(readFileSync('evidence/hunt/attention/guidance/advisor.json','utf8'));
const net=new TrailAdvisor(data);
for(const [i,x] of data.check.x.entries()){
  const result=net.estimate(new Float32Array(x));
  assert(result.every((v,k)=>Math.abs(v-data.check.y[i][k])<1e-5));
}
const f=scenario(57001,1000),options=paths(f,57001,24);
assert(options.every(p=>clearTrail(f,p)));
assert(!clearTrail(f,{...options[0],x:Infinity}));
assert(!clearTrail(f,{...options[0],x:-10,y:5,endX:-14,endY:5}));
const before=[f.x.slice(),f.y.slice(),f.swarm.flock.seen.slice(),f.attention.focus.slice()];
const standard=net.rank(f,reference,options);
const cautious=net.rank(f,reference,options,3);
assert.equal(standard.length,24);
assert.equal(standard[0].path,options[9]);
assert(cautious[0].inward<=standard[0].inward);
assert.deepEqual(net.rank(f,reference,options.slice().reverse()),standard);
assert.deepEqual(before,[f.x,f.y,f.swarm.flock.seen,f.attention.focus]);
assert.throws(()=>net.rank(f,reference,options,NaN));
assert.throws(()=>net.rank(f,reference,options,-1));
assert.throws(()=>net.forecast(f,reference,{...options[0],level:0}));
assert.throws(()=>new TrailAdvisor({...data,inputs:data.inputs.slice(1)}));
assert.throws(()=>new TrailAdvisor({...data,weights:{}}));
const measured=measure(scenario(57001,1000),finish(f,null),before[2],standard[0].path);
assert.equal(measured.physical,35);
assert.equal(measured.outside,25);

function cli(args){
  return spawnSync(process.execPath,['train/attention/guidance/choose.mjs',...args],{encoding:'utf8'});
}
const run=cli(['--cost','3','--measure','--all']);
assert.equal(run.status,0,run.stderr);
const r=JSON.parse(run.stdout);
assert.equal(r.recommendation,4);
assert.equal(r.ranking.length,24);
assert.equal(r.measuredBestTrail.physical,72);
assert.equal(r.measuredBestTrail.outside,8);
for(const args of [['--cost','-1'],['--mix','bad'],['--walkers','0'],['--x','1000']]){
  assert.notEqual(cli(args).status,0);
}
console.log('Checked forecast parity, obstacles, ranking, immutability and measured choices at 1,000 and 6,000');
