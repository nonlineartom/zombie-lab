// A failed physics trial should report its original error after cleanup.
import assert from 'node:assert/strict';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {batch} from '../training/pack-search.mjs';

if(!isMainThread){
  parentPort.on('message',values=>{
    if(!values){
      if(workerData.options.teardown)throw Error('Failed cleanup');
      parentPort.close();return;
    }
    if(values.includes(-1))throw Error('Bad pose');
    if(values.includes(-2))process.exit(2);
    parentPort.postMessage(values.map(v=>v**2));
  });
}else{
  const start=(options={})=>batch(import.meta.url,'check',2,options);
  const p=start();
  assert.deepEqual(await p.run([1,13,7,6,2]),[1,169,49,36,4]);
  assert.deepEqual(await p.run([]),[]);
  assert.deepEqual(await p.run([4]),[16]);
  await p.close();await p.close();
  await assert.rejects(()=>p.run([1]),/Unavailable/);
  for(const [bad,message] of [[-1,/Bad pose/],[-2,/unexpectedly with code 2/]]){
    await assert.rejects(async()=>{
      const pool=start();
      try{await pool.run([3,bad,4])}finally{await pool.close()}
    },message);
  }
  await assert.rejects(()=>start({teardown:true}).close(),/Failed cleanup/);
  console.log('Training worker order, early exit, solver errors and cleanup passed');
}
