import loadMujoco from '@mujoco/mujoco';
import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import {loadCast} from '../src/hordeWorld.ts';
import {probe} from './platform-parity-common.mjs';
self.onmessage=async({data:{seed,steps,trace,lift}})=>{
  try{
    const [mj,assets,trial]=await Promise.all([
      loadMujoco({locateFile:(f)=>f.endsWith('.wasm')?wasmUrl:f}),
      loadCast(f=>fetch('/lab/'+f).then(r=>r.text())),
      fetch(lift?'/lift.json':'/platform.json',{cache:'no-cache'}).then(r=>r.json())
    ]);
    const result=probe(mj,assets,trial,seed,steps,trace,true);
    self.postMessage(result,[result.all.buffer]);
  }catch(e){self.postMessage({error:String(e.stack??e)})}
};
