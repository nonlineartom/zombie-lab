// Black-box verification of the shipped worker. Run npm run build first.
// Compare every output bone to the same initial condition in Node, then
// repeat in the same worker to check that replay clears all controller state.
import {preview} from 'vite';
import {readFile,readdir,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {resources} from '../training/evaluate.mjs';
import {activeFile,inclineFile} from '../src/climbRuns.ts';
import {BodyRamp} from '../src/bodyRamp.ts';
import assert from 'node:assert/strict';
const read=async name=>JSON.parse(await readFile(new URL('../dist/'+name+'.json',import.meta.url)));
const entry=(await readdir('dist/assets')).find(s=>/^horde\.worker-.*\.js$/.test(s));
if(!entry)throw Error('Build the web project before running this check');
const [mj,assets]=await resources(),fixtures=await read('ramps'),length=process.argv[2]==='--siege'?750:550;
const requests=process.argv.slice(2).length?process.argv.slice(2):['hands','walk','hands-bare'];
const cases=[];
if(requests[0]==='--siege'){
  const {siegeCase}=await import('./siege-cases.mjs');
  for(const name of requests.slice(1))cases.push(await siegeCase(name,mj,assets,read,length));
  assert(cases.length);
}else for(const u of requests){
  const [ramp,b]=u.split('-'),bare=!!b,bank=inclineFile(ramp),group=activeFile(ramp);
  const cfg=bank?await read(bank):group?await read(group):fixtures[ramp],seed=cfg.seed;
  const pressure=['brace','pressure'].includes(cfg.policy)?(await read(cfg.policy)).weights:undefined;
  const scramble=cfg.scramble?(await read('scramble')).weights:undefined;
  const h=group?new (await import('../src/activeClimb.ts')).ActiveClimb(mj,assets,cfg,bare,
    (await read('platform')).weights,(await read(cfg.base)).weights):bank?new (await import('../src/incline.ts')).Incline(mj,assets,cfg,bare):new BodyRamp(mj,assets,cfg,bare,{pressure,scramble});
  const poses=[],loads=[];
  try{
    h.reset(seed);
    for(let t=0;t<=length;t++){
      const f=h.frame();
      poses.push(...f.pos,...f.rot);
      if(f.ascent)loads.push([f.ascent.supportMask,f.ascent.supports]);
      if(t<length)h.tick();
    }
    const {pile,palm,trial,ascent}=h.frame();
    cases.push({ramp,bare,seed,expected:Float32Array.from(poses),loads,pile,palm,ascent,hit:trial?.strike?.t});
  }finally{h.dispose()}
}
const endpoint='/test-'+randomUUID();
const inputs=cases.flatMap(({ramp,bare,seed,request})=>[request??{ramp,bare,seed},{...(request??{seed,ramp,bare}),repeat:true}]);
const page=`<!doctype html><script>
const requests=${JSON.stringify(inputs)};let i=0,w,t,pose=[],loads=[];
const fail=msg=>fetch('${endpoint}',{method:'POST',body:JSON.stringify({error:String(msg)})});
function start(){
 const {repeat,...trial}=requests[i];
 if(!repeat){
   if(w)w.terminate();
   w=new Worker('/assets/${entry}',{type:'module'});
   w.onerror=e=>fail(e.message);
   w.onmessage=receive;
 }
 t=-1;pose=[];loads=[];
 w.postMessage(repeat?{seed:trial.seed,meter:trial.meter,sprintOn:trial.sprintOn}:{base:location.origin+'/lab/',...trial});
}
async function receive({data:f}){
 if(f.error)return fail(f.error);
 if(!f.frames)return;
 for(const frame of f.frames){pose.push(...frame.pos,...frame.rot);if(frame.ascent)loads.push([frame.ascent.supportMask,frame.ascent.supports]);if(frame.trial?.stack)loads.push([frame.trial.stack,frame.surge??null]);t++}
 if(t<${length})return w.postMessage({steps:Math.min(20,${length}-t)});
 const {pile,palm,trial,ascent}=f.frames.at(-1);
 await fetch('${endpoint}',{method:'POST',body:JSON.stringify({i,pile,palm,ascent,loads,hit:trial?.strike?.t})});
 await fetch('${endpoint}',{method:'POST',body:new Float32Array(pose).buffer});
 if(++i<requests.length)start();
}
start();
</script>`;
const profile=await mkdtemp(join(tmpdir(),'zl-ramp-'));
let srv,child,timer,pass,fail;
const done=new Promise((res,rej)=>{pass=res;fail=rej});
const records=[];
try{
  srv=await preview({preview:{host:'127.0.0.1',port:5394,strictPort:false,open:false},logLevel:'error',
    plugins:[{name:'shipped-worker',configurePreviewServer(s){
      let result;
      s.middlewares.use(endpoint,async(req,res)=>{
        if(req.method==='GET'){res.setHeader('Content-Type','text/html');res.end(page);return}
        if(req.headers.origin!=='http://'+req.headers.host){res.writeHead(403).end();return}
        const chunks=[];for await(const b of req)chunks.push(b);
        const buffer=Buffer.concat(chunks);res.end('ok');
        try{
          if(req.headers['content-type']?.startsWith('text/plain')){
            result=JSON.parse(buffer.toString());
            if(result.error)fail(Error(result.error));
          }else{
            assert.equal(result.i,records.length);
            const got=new Float32Array(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.length));
            const ref=cases[Math.floor(result.i/2)];
            assert.equal(got.length,ref.expected.length);
            const diff=got.findIndex((x,j)=>x!==ref.expected[j]);
            const status=result.loads.findIndex((v,j)=>JSON.stringify(v)!==JSON.stringify(ref.loads[j]));
            const {loads,...summary}=result;
            const record={...inputs[result.i],...summary,loadFrames:loads.length,firstLoadDifference:status,compared:got.length,firstDifference:diff};
            console.log(JSON.stringify(record));records.push(record);
            if(records.length===inputs.length)pass();
          }
        }catch(err){fail(err)}
      });
    }}]});
  const url=srv.resolvedUrls.local[0]+endpoint.slice(1);
  child=spawn(process.env.CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ['--headless=new','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-gpu','--mute-audio',url],{stdio:'ignore'});
  child.on('error',fail);child.on('exit',()=>fail(Error('Renderer stopped')));
  timer=setTimeout(()=>fail(Error('Timeout waiting for shipped worker')),Math.max(70000,inputs.length*16000));
  await done;
  for(const r of records){
    assert.equal(r.firstDifference,-1);assert.equal(r.firstLoadDifference,-1);
    const ref=cases[Math.floor(r.i/2)];
    assert.equal(r.loadFrames,ref.loads.length);
    assert.equal(r.pile?.longest,ref.pile?.longest);assert.deepEqual(r.ascent,ref.ascent?JSON.parse(JSON.stringify(ref.ascent)):undefined);assert.equal(r.palm?.peak,ref.palm?.peak);assert.equal(r.hit,ref.hit);
  }
}finally{
  clearTimeout(timer);child?.kill();
  if(child&&child.exitCode===null&&child.signalCode===null)await Promise.race([once(child,'exit'),new Promise(r=>setTimeout(r,1200))]);
  await srv?.close();await rm(profile,{force:true,recursive:true,maxRetries:3});
}
