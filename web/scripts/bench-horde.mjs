// Measure an uninterrupted real-time animation, including the worker, UI,
// visible instances and shadows. Frame submission intervals are not GPU times.
// Example: node scripts/bench-horde.mjs 'crowd=6000&view=wide&seconds=20'
import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
const work=process.argv.slice(2);
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:5382,strictPort:false,hmr:false,open:false,watch:null}});
let resolve,reject,path;
server.middlewares.stack.unshift({route:'',handle:async(req,res,next)=>{
  if(req.url!==path||req.method!=='POST'||req.headers.origin!==('http://'+req.headers.host))return next();
  let s='';
  for await(const b of req){s+=b;if(s.length>80000){res.writeHead(400).end();return}}
  try{const data=JSON.parse(s);res.writeHead(200).end();resolve(data)}catch(e){reject(e)}
}});
try{
  await server.listen();
  for(const query of work){
    const params=new URLSearchParams(query),nonce=randomUUID();
    path='/measure/'+nonce;params.set('measure',nonce);
    const profile=await mkdtemp(join(tmpdir(),'zl-bench-'));
    let child,timer,errors='';
    // Keep the isolated renderer's errors available if a worker stops
    // before the final measurement. Bound the buffer for long runs.
    const failed=reason=>Error(reason+' for '+query+(errors?'\n'+errors:''));
    try{
      const result=new Promise((done,fail)=>{resolve=done;reject=fail});
      const page=server.resolvedUrls.local[0]+'horde.html?'+params;
      child=spawn(process.env.CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        ['--headless=new','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--mute-audio','--enable-logging=stderr','--window-size=1280,850',page],{stdio:['ignore','ignore','pipe']});
      child.stderr.setEncoding('utf8');
      child.stderr.on('data',part=>{
        for(const line of part.split('\n'))if(/CONSOLE|Context lost|GpuProcess|WebGL|FATAL|Out of memory|signal 11/i.test(line))
          errors=(errors+line+'\n').slice(-2600);
      });
      child.on('error',reject);child.on('exit',()=>reject(failed('Renderer exited before report')));
      timer=setTimeout(()=>reject(failed('No timings from renderer')),75000+1500*Number(params.get('seconds')??20));
      const r=await result;
      if(!r?.all?.sim||!r.all.tick?.ticks||r.all.sim<.05*r.all.wall)
        throw failed('Incomplete simulation timings');
      console.log(JSON.stringify({query,...r},(k,v)=>typeof v==='number'?+v.toFixed(3):v));
    }finally{
      clearTimeout(timer);child?.kill();
      if(child&&child.exitCode==null&&child.signalCode==null)await Promise.race([once(child,'exit'),new Promise(r=>setTimeout(r,1500))]);
      await rm(profile,{force:true,recursive:true,maxRetries:4});
    }
  }
}finally{await server.close()}
