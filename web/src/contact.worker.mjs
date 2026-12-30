import loadMujoco from '@mujoco/mujoco';
import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import {loadCast} from './hordeWorld.ts';
import {comparison} from './contactRun.mjs';

async function start(base){
  const read=async file=>{
    const r=await fetch(new URL('lab/'+file,base));
    if(!r.ok)throw Error('Could not load '+file);
    return r.text();
  };
  const [mj,assets]=await Promise.all([
    loadMujoco({locateFile:file=>file.endsWith('.wasm')?wasmUrl:file}),loadCast(read,true)]);
  return comparison(mj,assets);
}
let experiment;
self.onmessage=async({data})=>{
  const {request,base}=data;
  try{
    const lab=await(experiment??=start(base));
    const result=lab.run(data);
    const transfer=result.rows.flatMap(r=>r.frames.flatMap(f=>[f.pos.buffer,f.rot.buffer]));
    // The bind pose is cached in the worker and must survive this transfer.
    self.postMessage({request,...result},{transfer});
  }catch(e){self.postMessage({request,error:String(e)})}
};
