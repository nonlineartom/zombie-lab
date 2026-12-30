// Capture matched positions for every candidate in the first three starts
// at each scale. The viewer reads these records without running the solver.
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {district} from '../../../web/src/district.ts';
import {TrailAdvisor} from '../../../web/src/trailAdvisor.ts';
import {simple} from './measure.mjs';
import {scenario,paths,reference,finish,diverted} from './world.mjs';

const folder='evidence/hunt/attention/guidance';
const weights=JSON.parse(readFileSync(folder+'/advisor.json','utf8'));
const advisor=new TrailAdvisor(weights);
const csv=readFileSync(folder+'/candidates.csv','utf8').trimEnd().split('\n');
const header=csv.shift().split(',');
const evidence=new Map(csv.map(line=>{
  const values=line.split(',').map(Number);
  const row=Object.fromEntries(header.map((key,i)=>[key,values[i]]));
  return [row.seed+'/'+row.proposal,row];
}));
const records={district,scenes:[]};
const quant=x=>Math.round(x*100);
for(const [n,first] of [[1000,57001],[6000,58001]]){
  for(let seed=first;seed<first+3;seed++){
    const init=scenario(seed,n),sight=init.swarm.flock.seen.slice();
    const proposals=paths(init,seed,24);
    const stats=proposals.map((p,i)=>{
      const {gain,inward,value}=advisor.forecast(init,reference,p);
      const row=evidence.get(seed+'/'+i);
      assert(Math.abs(value-row.forecast)<1e-5);
      assert(Math.abs(simple(init,p).radial-row.radial)<1e-5);
      return {row,proposal:p,predGain:gain,predIn:inward};
    });
    const silent=finish(init,null);
    const scene={seed,n,half:init.half,base:Array.from(silent.mark,quant),stats};
    for(const info of stats){
      const p=info.proposal;
      const changed=finish(scenario(seed,n),p);
      const points=[],row=info.row;
      let turns=0,inward=0,value=0;
      for(let i=0;i<n;i++){
        const dx=quant(changed.mark[i])-scene.base[i];
        const dy=quant(changed.mark[i+n])-scene.base[i+n];
        const flag=diverted(i,n,silent,changed,p);
        const delta=changed.end[i]-silent.end[i];
        const pulled=+(!sight[i]&&delta<=-.5);
        turns+=flag;inward+=pulled;
        value+=sight[i]?delta:Math.min(0,delta);
        if(flag||pulled||dx||dy)points.push(i,dx,dy,flag+2*pulled);
      }
      assert.equal(turns,row.physical);assert.equal(inward,row.outside);
      assert(Math.abs(value-row.value)<1e-5);
      info.points=points;
    }
    records.scenes.push(scene);
    console.log(seed,n,'all 24 outcomes matched archived observations');
  }
}
const artifact=folder+'/District_trails.html';
const ui=readFileSync(new URL('./district.html',import.meta.url),'utf8');
assert.equal(ui.split('__DISTRICT_DATA__').length,2);
const payload=gzipSync(JSON.stringify(records),{level:9}).toString('base64');
const html=ui.replace('__DISTRICT_DATA__',payload);
if(process.argv.includes('--verify'))assert.equal(readFileSync(artifact,'utf8'),html);
else writeFileSync(artifact,html);
console.log(artifact,html.length,'characters');
