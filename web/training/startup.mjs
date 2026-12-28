// Each worker owns its MuJoCo instance. V8 can strand concurrent instances
// of the same large WASM module during cold startup. Serialize just the
// initialization, then run all physics jobs in parallel.
import {workerData} from 'node:worker_threads';
const lock=new Int32Array(new SharedArrayBuffer(4));
export const workerOptions=extra=>({workerData:{...extra,startup:lock}});
export async function initialize(job){
  const gate=workerData?.startup;
  if(!gate)return job();
  while(Atomics.compareExchange(gate,0,0,1)!==0){
    if(Atomics.wait(gate,0,1,30000)==='timed-out')throw Error('Timed out initializing solver');
  }
  try{return await job()}
  finally{Atomics.store(gate,0,0);Atomics.notify(gate,0,1)}
}
