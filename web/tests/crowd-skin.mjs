// node --no-wasm-tier-up tests/crowd-skin.mjs [seed] [seconds] [displayHz]
// With no display rate, sample ordinary solver contacts. Use 60 or 120
// for rendered interpolation and approach / release measurements.
import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {GroundPose} from '../src/groundPose.ts';
import {knockTiming} from '../src/knockPose.ts';
import {crossingTraces} from './crowd-skin-traces.mjs';
import {displayReport} from './crowd-skin-display.mjs';

const shoes=process.argv[2]==='shoes',bake=process.argv[2]==='bake';
const [seed=7,seconds=25,hz=0]=process.argv.slice(2).map(Number);
const env=process.env;
async function readJSON(file){
  const bytes=await readFile(file);
  return JSON.parse(file.endsWith('.gz')?gunzipSync(bytes):bytes);
}
async function writeJSON(file,data){
  const json=JSON.stringify(data);
  return writeFile(file,file.endsWith('.gz')?gzipSync(json,{level:3}):json);
}
async function collect(){
  if(bake||shoes)return {...await crossingTraces(7,0),bake,shoes};
  if(env.SKIN_TRACE)return readJSON(env.SKIN_TRACE);
  if(env.SKIN_CONTROL!=='1')return crossingTraces(seed,seconds,hz);
  assert.ok(hz,'A shadow controller requires a display rate');
  const {WithoutTransfer}=await import('./crowd-skin-transfer.mjs');
  const {test}=await crossingTraces(seed,seconds,hz,{test:n=>new WithoutTransfer(n)});
  return test;
}
const input=await collect();
if(env.SKIN_CAPTURE)await writeJSON(env.SKIN_CAPTURE,input);
if(env.SKIN_SHOTS){
  input.shots=JSON.parse(env.SKIN_SHOTS);
  assert.ok(input.displayHz&&env.SKIN_SHEET&&!shoes&&!bake);
}
assert.ok(bake||shoes||input.frames.length,'Need a longer simulation to observe a crossing');
input.leftFoot=await Promise.all(input.templates.rigs.map(async ({id})=>{
  const raw=await readFile(new URL('../public/lab/zombies/'+id+'.glb',import.meta.url));
  const glb=JSON.parse(raw.subarray(20,20+raw.readUInt32LE(12)));
  const names=glb.skins[0].joints.map(i=>glb.nodes[i].name),k=names.indexOf('LeftFoot');
  if(k>=0){
    assert.deepEqual([names[k+1],names[k+4],names[k+5]],['LeftToeBase','RightFoot','RightToeBase']);
    assert.ok(names.slice(8,k-2).every(name=>/Shoulder|Arm|Hand/.test(name)));
    assert.equal(names[k-2],'LeftUpLeg');
  }
  return k;
}));
const profile=await mkdtemp(join(tmpdir(),'zl-ik-'));
const id=randomUUID(),path='/'+id;
const server=await createServer({cacheDir:join(profile,'cache'),logLevel:'error',server:{host:'127.0.0.1',port:5462,strictPort:false,hmr:false,open:false,watch:null}});
let resolve,reject,child,timer;
server.middlewares.stack.unshift({route:'',handle:async(req,res,next)=>{
  if(req.url===path+'/input'){
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(input));return;
  }
  if(req.url===path){
    res.setHeader('Content-Type','text/html');
    res.end(`<script type="module">
      const post=data=>fetch('${path}/result',{method:'POST',body:JSON.stringify(data)});
      try{const m=await import('/tests/crowd-skin-browser.mjs');
        await post(await m.test(await (await fetch('${path}/input')).json()))}
      catch(e){await post({error:e.stack||String(e)})}
    </script>`);return;
  }
  if(req.url!==path+'/result'||req.method!=='POST'||req.headers.origin!==('http://'+req.headers.host))return next();
  let body='';for await(const b of req){body+=b;if(body.length>4e6+input.frames.length*500){res.writeHead(400).end();return}}
  try{const data=JSON.parse(body);res.writeHead(200).end();resolve(data)}catch(e){reject(e)}
}});
try{
  await server.listen();
  const result=new Promise((done,fail)=>{resolve=done;reject=fail});
  const page=server.resolvedUrls.local[0]+id;
  child=spawn(process.env.CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ['--headless=new','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking',
     '--renderer-process-limit=1','--disable-component-update','--disable-extensions','--disable-gpu-shader-disk-cache',
     '--disk-cache-size=1024','--media-cache-size=1024','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist',
     '--mute-audio','--window-size=1280,850',page],{stdio:'ignore'});
  child.on('error',reject);child.on('exit',()=>reject(Error('Renderer exited before report')));
  timer=setTimeout(()=>reject(Error('No clearance report from renderer')),30000+input.frames.length*20);
  const r=await result;
  if(r.error)throw Error(r.error);
  if(input.shots){
    assert.equal(r.shots.length,input.shots.length);
    for(const [i,data] of r.shots.entries()){
      await writeFile(env.SKIN_SHEET+'-'+i+'.jpg',Buffer.from(data,'base64'));
    }
  }else if(shoes){
    await writeFile(new URL('../src/shoeSamples.ts',import.meta.url),
      '// Generated by node tests/crowd-skin.mjs shoes. Orientation x1000, lengths in millimetres.\n'+
      'export const shoeSamples=[\n'+r.shapes.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n];\n');
    console.log('Shoe samples',r.shapes.map(a=>a.length/34));
  }else if(bake){
    assert.equal(r.border,0,'Support raster too small');
    const data=Buffer.from(r.samples).toString('base64').match(/.{1,128}/g).join('\n');
    await writeFile(new URL('../src/skinSamples.ts',import.meta.url),
      '// Generated by node tests/crowd-skin.mjs bake from the detailed WebGL meshes.\n'+
      'export const grid='+r.size+',cell='+r.metres+';\n'+
      'export const skinSamples=atob(`\n'+data+'\n`);\n');
    console.log('Wrote',r.samples.length,'bytes of sparse skin data');
  }else{
    assert.equal(r.rows.length,input.frames.length);
    const q=a=>{
      a=a.filter(Number.isFinite).sort((x,y)=>x-y);
      return [a.length,...[0,.05,.25,.5,.75,.95,1].map(f=>a[Math.round((a.length-1)*f)])];
    };
    const gp=new GroundPose(),tracks=new Map();
    const data=r.rows.flatMap((row,i)=>row.map(([floor,gap,height,hits,z,X,Y,U,V,Z,fx,fy,intervalGap],leg)=>{
      const f=input.frames[i],{walker:a,body:b}=f;
      const c=Math.cos(a.yaw),s=Math.sin(a.yaw),rig=a.rig;
      gp.set(b.rig,b.age,b.side,b.facing,b.x-a.x,b.y-a.y);
      const expected=gp.height(fx,fy,c,s,rig===10?.17:.12,rig===10?.077:.057,.129)*1000;
      let proj=-Infinity;
      if(hits)for(let k=0;k<gp.size;k+=4){
        const x=gp.samples[k],y=gp.samples[k+1],z=gp.samples[k+2],r=gp.samples[k+3];
        const d=r*r-(U-x)**2-(V-y)**2;
        if(d>0)proj=Math.max(proj,1000*(z+Math.sqrt(d)));
      }
      const key=a.id+'/'+leg,last=tracks.get(key);
      const v={t:f.t,x:a.x+X,y:a.y+Y,fx:a.x+fx,fy:a.y+fy,floor};
      let slide,nominal;
      if(last&&last.t>f.t-.05&&Math.abs(floor-last.floor)<10){
        slide=1000*Math.hypot(v.x-last.x,v.y-last.y);
        nominal=1000*Math.hypot(v.fx-last.fx,v.fy-last.fy);
      }
      tracks.set(key,v);
      return {...f,leg,floor,gap,height,hits,z,expected,proj,Z,slide,nominal,intervalGap,
        deltaMM:1000*Math.hypot(X-fx,Y-fy),forwardMM:1000*((X-fx)*c+(Y-fy)*s),lateralMM:1000*((Y-fy)*c-(X-fx)*s)};
    }));
    const hits=data.filter(d=>d.hits>12&&d.height>60);
    const stance=hits.filter(d=>d.z-1000*(d.leg?d.walker.R:d.walker.L)<23);
    const standing=r.rows.map(row=>Math.min(...row.map(([floor,gap])=>gap==null?floor:Math.min(floor,gap))));
    const settle=d=>d.body.age>knockTiming(d.body.rig).fall+.25;
    const out={frames:r.rows.length,bytes:r.tableBytes,joints:r.joints,
      display:input.displayHz?displayReport(input,r.rows):undefined,
      columns:['n','min','p5','p25','p50','p75','p95','max'],
      soleMinusRequestMM:q(data.map(d=>d.floor-d.z)),
      overlapGapMM:q(hits.map(d=>d.gap)),stanceGapMM:q(stance.map(d=>d.gap)),
      settledGapMM:q(hits.filter(settle).map(d=>d.gap)),settledStanceMM:q(stance.filter(settle).map(d=>d.gap)),
      intervalGapMM:q(hits.map(d=>d.intervalGap)),separated:hits.filter(d=>d.gap<0&&d.intervalGap>=0).length,
      nearestSupportMM:q(standing),hipMM:q(input.frames.map(x=>Math.round(1000*x.walker.H))),
      centroidErrorMM:q(data.map(d=>d.deltaMM)),
      slideMM:q(stance.filter(d=>Math.abs(d.gap)<50).map(d=>d.slide)),
      capsuleSlideMM:q(stance.filter(d=>Math.abs(d.gap)<50).map(d=>d.nominal)),
      skinMinusSphereMM:q(hits.filter(d=>Number.isFinite(d.proj)).map(d=>d.Z-d.proj)),
      skinMinusHeightMM:q(hits.map(d=>d.Z-d.expected)),
      skinMinusHeightSeriousMM:q(hits.filter(d=>d.gap< -80).map(d=>d.Z-d.expected)),
      missed:hits.filter(d=>!Number.isFinite(d.proj)).length,
      byRig:input.templates.rigs.map(({id},i)=>({id,gap:q(hits.filter(x=>x.walker.rig===i).map(d=>d.gap)),floor:q(data.filter(x=>x.walker.rig===i).map(d=>d.floor-d.z))})),
      deepest:hits.sort((a,b)=>a.intervalGap-b.intervalGap).slice(0,2)};
    if(env.SKIN_REPORT)await writeJSON(env.SKIN_REPORT,data);
    if(env.SKIN_RAW)await writeJSON(env.SKIN_RAW,r.rows);
    console.log(JSON.stringify(out,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
    assert.ok(hits.length>0);
    assert.ok(r.joints.legs>0&&r.joints.disconnect<1e-6,'Disjoint leg');
    assert.ok(r.joints.maxFlex<=148,'Over-flexed knee');
    assert.ok(data.every(x=>x.floor!=null),'Missing foot in shader output');
  }
}finally{
  clearTimeout(timer);child?.kill();
  if(child&&child.exitCode==null&&child.signalCode==null)await Promise.race([once(child,'exit'),new Promise(r=>setTimeout(r,1500))]);
  await server.close();await rm(profile,{force:true,recursive:true,maxRetries:4});
}
