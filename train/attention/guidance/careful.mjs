// Prospective check of a single higher cost after the 24-path comparison.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {TrailAdvisor} from '../../../web/src/trailAdvisor.ts';
import {scenario,paths,finish} from './world.mjs';
import {simple,measure} from './measure.mjs';

const [folder,index='0',shards='4']=process.argv.slice(2);
const weights='evidence/hunt/attention/guidance/advisor.json';
const advisor=new TrailAdvisor(JSON.parse(readFileSync(weights,'utf8')));
const locations=[{x:0,y:0},{x:-4,y:1},{x:2,y:-3}];
mkdirSync(folder,{recursive:true});
for(const [n,first,count] of [[1000,61001,120],[6000,62001,72]]){
  for(let k=+index;k<count;k+=+shards){
    const seed=first+k,ref=locations[k%locations.length];
    const fit=Math.floor(k/3)%3;
    const build=()=>scenario(seed,n,fit,ref);
    const flow=build(),options=paths(flow,seed,24,ref);
    const sight=flow.swarm.flock.seen.slice(),seen=sight.reduce((s,x)=>s+x,0);
    const byRule=options.map(path=>({path,...simple(flow,path,ref)})).sort((a,b)=>b.radial-a.radial);
    const standard=advisor.rank(flow,ref,options);
    const careful=advisor.rank(flow,ref,options,3);
    assert.throws(()=>advisor.rank(flow,ref,options,-1));
    assert(standard[0].inward+1e-7>=careful[0].inward);
    const silent=finish(flow,null,ref),cache=new Map();
    const results={};
    for(const [key,list] of Object.entries({radial:byRule,standard,careful})){
      const p=list[0].path,idx=options.indexOf(p);
      assert(idx>=0);
      if(!cache.has(idx))cache.set(idx,measure(build(),silent,sight,p,ref));
      results[key]={idx,...cache.get(idx)};
    }
    writeFileSync(join(folder,seed+'.json'),JSON.stringify({seed,n,seen,fit,ref,results})+'\n');
    if(Math.floor(k/+shards)%6===0)console.log(seed,n,'tested',cache.size,'unique choices');
  }
}
