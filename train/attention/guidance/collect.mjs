// Store compact Float32 matrices under scratch, one shard per Node process.
import assert from 'node:assert/strict';
import {mkdirSync,openSync,writeSync,closeSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {encodePath,fields,pathFeatures} from '../../../web/src/attentionPath.ts';
import {scenario,paths,finish,diverted,reference} from './world.mjs';

const [folder,index='0',shards='4',total='320',trails='12']=process.argv.slice(2);
assert(folder&&+index>=0&&+index<+shards&&+total>0&&+trails>1);
mkdirSync(folder,{recursive:true});
const stem=join(folder,'paths-'+index),fd=openSync(stem+'.bin','w');
const schema=[...pathFeatures,'delta','inward','diverted'];
const jobs=[];
for(let k=+index;k<+total;k+=+shards){
  const seed=48001+k,n=[320,480,640,800][Math.floor(k/+shards)%4];
  const base=scenario(seed,n);
  const samples=paths(base,seed,+trails);
  const sight=base.swarm.flock.seen.slice(),control=finish(base,null);
  const matrix=new Float32Array(n*schema.length),ids=new Uint32Array(n);
  for(const path of samples){
    const flow=scenario(seed,n);
    assert.deepEqual(flow.swarm.flock.seen,sight);
    let rows=0;
    encodePath(flow,reference,path,(i,v)=>{
      matrix.set(v,rows*schema.length);
      ids[rows++]=i;
    });
    const run=finish(flow,path);
    for(let j=0;j<rows;j++){
      const i=ids[j],off=j*schema.length+fields,delta=run.end[i]-control.end[i];
      matrix[off]=delta;matrix[off+1]=Math.max(0,-delta);
      matrix[off+2]=diverted(i,n,control,run,path);
    }
    const bytes=rows*schema.length*Float32Array.BYTES_PER_ELEMENT;
    assert.equal(writeSync(fd,Buffer.from(matrix.buffer,0,bytes)),bytes);
    jobs.push({seed,n,rows});
  }
  if((k-index)/shards%8===0)console.log(seed,n,jobs.length,'paired paths');
}
closeSync(fd);
writeFileSync(stem+'.json',JSON.stringify({schema,jobs})+'\n');
