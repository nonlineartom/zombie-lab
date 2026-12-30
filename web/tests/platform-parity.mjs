// Compare local native Node solver and an isolated browser worker at each 20 ms decision.
import {createServer,build} from 'vite';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {probe} from './platform-parity-common.mjs';
import {loadCast} from '../src/hordeWorld.ts';
import loadMujoco from '@mujoco/mujoco';
const legacy=process.argv.includes('legacy'),production=process.argv.includes('build');
const seed=Number(process.argv[2]??22133),steps=Number(process.argv[3]??490),trace=process.argv.includes('trace');
if(!Number.isInteger(seed)||!Number.isInteger(steps)||steps<1||steps>1200)throw Error('Check seed and tick count');
const nonce='/test/'+randomUUID();
const read=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const lift=process.argv.includes('lift');
const [mj,assets,trial]=await Promise.all([loadMujoco(),loadCast(f=>read('lab/'+f)),read(lift?'lift.json':'platform.json').then(JSON.parse)]);
const node=probe(mj,assets,trial,seed,steps,trace);
const profile=await mkdtemp(join(tmpdir(),'zl-parity-'));
let renderer,vite,timeout;
try{
  let done,fail;
  const finished=new Promise((resolve,reject)=>{done=resolve;fail=reject});
  let entry='/tests/platform-parity-worker.mjs';
  const files=new Map();
  // Negative control. Only the browser returns to pre-fix built-in trig.
  // The ordinary run builds the exact same sources as the live laboratory.
  const spawnPlugin={name:'native-spawn-control',enforce:'pre',transform(_source,id){
    if(legacy&&id.endsWith('/src/spawnTrig.ts'))
      return `export const platformBearing=Math.atan2, yardBearing=Math.atan2, yawCos=Math.cos, yawSin=Math.sin;
        export const escapeHeading=k=>[Math.cos(k*Math.PI/20),Math.sin(k*Math.PI/20)];
        export const escapeBlend=(dt,fast)=>1-Math.exp(-dt*(fast?9:4.5));`;
  }};
  if(production){
    const built=await build({configFile:false,publicDir:false,plugins:[spawnPlugin],logLevel:'error',build:{target:'es2022',write:false,rollupOptions:{input:'tests/platform-parity-worker.mjs'}}});
    for(const out of built.output){
      files.set('/'+out.fileName,out.type==='asset'?out.source:out.code);
      if(out.type==='chunk'&&out.isEntry)entry='/'+out.fileName;
    }
    if(entry.startsWith('/tests/'))throw Error('No worker entry');
  }
  vite=await createServer({server:{host:'127.0.0.1',port:5448,strictPort:false,hmr:false,open:false,watch:null},cacheDir:join(profile,'cache'),
    plugins:[spawnPlugin,{name:'local-numerics',configureServer(server){
      server.middlewares.use((req,res,next)=>{
        if(!files.has(req.url))return next();
        res.setHeader('Content-Type',req.url.endsWith('.wasm')?'application/wasm':'application/javascript');
        res.end(files.get(req.url));
      });
      server.middlewares.use(nonce,async(req,res)=>{
        if(req.method==='GET'&&req.url==='/'){
          res.setHeader('Content-Type','text/html');res.end(`<!doctype html><script type="module">
            const worker=new Worker('${entry}',{type:'module'});
            const report=data=>fetch('${nonce}',{method:'POST',body:data});
            worker.onerror=e=>report(JSON.stringify({error:e.message+' '+e.filename+' '+e.lineno}));
            worker.onmessage=async({data})=>{
              const {all,...rest}=data;
              await report(JSON.stringify(rest));
              if(all)await report(all.buffer);
            }
            worker.postMessage(${JSON.stringify({seed,steps,trace,lift})});
          </script>`);return;
        }
        if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host||Number(req.headers['content-length']??0)>node.all.byteLength+2e6) {res.writeHead(403).end();return}
        try{
          const chunks=[];for await(const c of req)chunks.push(c);
          const bytes=Buffer.concat(chunks);
          if(req.headers['content-type']?.startsWith('text/plain')){
            const v=JSON.parse(bytes.toString());
            if(v.error)fail(Error(v.error));else remote=v;
          }else{
            remote.all=new Float64Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
            done(remote);
          }
          res.end('ok');
        }catch(e){res.writeHead(500).end();fail(e)}
      })
    }}]});
  let remote;
  await vite.listen();
  renderer=spawn(process.env.CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ['--headless=new','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-gpu','--mute-audio',vite.resolvedUrls.local[0]+nonce.slice(1)],{stdio:'ignore'});
  renderer.on('error',fail);renderer.on('exit',()=>fail(Error('Browser stopped')));
  timeout=setTimeout(()=>fail(Error('Stalled')),30000);
  const browser=await finished;
  if(browser.all.length!==node.all.length)throw Error('Mismatched lengths');
  const compare=(a,b)=>Object.keys(a).map(n=>{
    const first=a[n].findIndex((v,i)=>JSON.stringify(v)!==JSON.stringify(b[n][i]));
    return first<0?null:{n,first,node:a[n][first],browser:b[n][first]};
  }).filter(Boolean);
  const exact=Buffer.from(browser.all.buffer).equals(Buffer.from(node.all.buffer));
  const report={seed,steps,entry,legacy,exact,scalarSamples:node.all.length,diffSamples:compare(node.sampled,browser.sampled),diffCalls:compare(node.calls,browser.calls),fields:{},node:node.stats,browser:browser.stats};
  let k=0;
  for(const [key,n] of Object.entries(node.fields)){
    const diffs=[];
    for(let i=0;i<=steps;i++){
      const offset=i*node.size+k;
      let max=0,arg=0;
      for(let j=0;j<n;j++){
        const d=Math.abs(node.all[offset+j]-browser.all[offset+j]);
        if(d>max){max=d;arg=j}
      }
      diffs.push({tick:i,max,index:arg,node:node.all[offset+arg],browser:browser.all[offset+arg]});
    }
    const thresholds=[0,1e-13,1e-8,1e-4,1e-2,.10];
    report.fields[key]=thresholds.map(limit=>diffs.find(x=>x.max>limit)??null);
    k+=n;
  }
  if(trace)console.log('Early differences',report.diffSamples,report.diffCalls);
  console.log('Identical binary solver state',exact,node.all.length);
  for(const [k,ds] of Object.entries(report.fields))ds[0]&&console.log(k,ds[0],ds.map(x=>x?.tick));
  for(const which of ['node','browser'])console.log(which,report[which].strike,report[which].best.gap);
  await writeFile('../evidence/parity/probe-'+seed+'-'+steps+(trace?'-trace':'')+(legacy?'-legacy':'')+(lift?'-lift':'')+(production?'-build':'')+'.json',JSON.stringify(report,null,2));
  if(process.argv.includes('check')){
    if(!exact||!node.all.every(Number.isFinite)||JSON.stringify(node.stats.strike)!==JSON.stringify(browser.stats.strike))
      process.exitCode=1;
  }
}finally{
  clearTimeout(timeout);renderer?.kill();await vite?.close();
  if(renderer&&renderer.exitCode==null&&renderer.signalCode==null)await Promise.race([once(renderer,'exit'),new Promise(r=>setTimeout(r,1500))]);
  await rm(profile,{force:true,recursive:true,maxRetries:5});
}
