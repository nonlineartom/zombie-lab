// A solver recording has no action channel or editable motion data. It can
// drive this viewer only. Live experiments use horde.worker.ts instead.
import type { Binding, Frame } from './hordeWorld.ts';

export async function readInspection(lift=false){
  const res=await fetch(lift?'lift.zlr':'first-touch.zlr',{cache:'no-cache'});
  if(!res.ok||!res.body)throw Error('Could not open the platform recording');
  const buf=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const end=new DataView(buf).getUint32(0,true)+4;
  const {v,binding,seed,events}:{v:number;binding:Binding;seed:number;events:Omit<Frame,'pos'|'rot'>[]}=
    JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,end-4)));
  const data=new Float32Array(buf.slice(end)),n=binding.names.length;
  if(v!==1||n===0||events.length*7*n!==data.length||!events.length||!binding.platform)
    throw Error('Incompatible recording');
  binding.rest={pos:Float32Array.from(binding.rest.pos),rot:Float32Array.from(binding.rest.rot)};
  const frames=events.map((f,i)=>{
    const off=i*n*7;
    if(Math.abs(f.t-.02*i)>.0001)throw Error('Missing recorded frame');
    return {...f,pos:data.subarray(off,off+n*3),rot:data.subarray(off+n*3,off+n*7)};
  });
  return {binding,seed,frames};
}
