// Render the actual two-body curriculum with the lab's skins, camera and lighting.
// No pose interpolation. Each video frame is one 50 Hz controller sample at 25 fps.
import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {footingWeights} from '../src/footing.ts';
import {lab} from './footing-sim.mjs';
const [file,seed='802',id='8',source='live']=process.argv.slice(2);
if(!file)throw Error('Specify a .mp4 output path');
const who=Number(id),weights=source==='live'?footingWeights:JSON.parse(await readFile(source,'utf8')).weights;
const assets=await loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'));
const template=new Horde(await loadMujoco(),{...assets,cast:[assets.cast[who],assets.cast[4]]},+seed);
const binding=template.binding();template.dispose();
const training=await lab(),frames=[],baseline=[];
const compare=!!process.env.COMPARE;
const simulate=(weights,target)=>training.run({who,seed:+seed,weights,seconds:Number(process.env.DURATION||4.6),record:f=>{
  if(f.pos.length!==binding.rest.pos.length)throw Error('Avatar layout changed');
  // Place the coordinate origin of the flat training floor in the flat, unobstructed
  // part of the display yard. One rigid transform for all actors, including the target.
  for(let i=0;i<f.pos.length;i+=3)f.pos[i]-=5.6;
  if(f.t>=Number(process.env.START||.38))target.push(f);
}});
const result=simulate(weights,frames);
if(compare)console.log('Original',simulate([],baseline));
training.close();console.log(result);
if(!result.kept||!frames.length)throw Error('Expected continuous upright travel after a verified crossing');
const route='/pair-'+randomUUID();
const camera={pan:Number(process.env.PAN||-.74),tilt:Number(process.env.TILT||-.085),zoom:Number(process.env.ZOOM||1.01)};
const markup=`<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#141515}</style>
<canvas id="stage"></canvas><script type="module">
import {buildView} from '/src/hordeView.ts';
const route=location.pathname;
try {
  const {binding,frames,baseline,camera}=await (await fetch(route+'/data')).json();
  const stage=document.getElementById('stage'),out=document.createElement('canvas');
  const split=baseline.length>0;
  out.width=split?1536:1152;out.height=split?864:648;
  const ctx=out.getContext('2d');
  async function setup(canvas){
    const view=await buildView(canvas,binding,()=>{},${+seed});
    view.resize(split?768:out.width,split?788:out.height,1);
    view.set('close',0);view.orbit(camera.pan,camera.tilt);view.zoom(camera.zoom);view.seek();
    return (f,x)=>{view.draw(f,f,1,.02);ctx.drawImage(canvas,x,split?76:0)};
  }
  const fresh=await setup(stage);
  const old=split?await setup(document.createElement('canvas')):null;
  for(let i=0;i<frames.length;i++){
    if(split){
      old(baseline[i],0);fresh(frames[i],768);
      ctx.fillStyle='#101818';ctx.fillRect(0,0,1536,76);ctx.fillRect(766,76,4,788);
      ctx.fillStyle='#eeeae0';ctx.font='600 25px Helvetica, Arial';
      ctx.fillText('Original walk',30,47);
      ctx.fillStyle='#a3e6d3';ctx.fillText('Learned footing',797,47);
      ctx.fillStyle='#dbdcd2';ctx.font='500 19px Helvetica, Arial';
      ctx.fillText('TWO-BODY TRAINING    /    0.5×',1213,46);
    }else{
      fresh(frames[i],0);
      ctx.fillStyle='#101616d9';ctx.beginPath();ctx.roundRect(25,24,301,43,7);ctx.fill();
      ctx.fillStyle='#a3e6d3';ctx.fillRect(39,39,5,13);
      ctx.fillStyle='#f4f5ed';ctx.font='600 17px Helvetica, Arial';
      ctx.fillText('TWO-BODY TRAINING',56,52);
      ctx.fillStyle='#a3e6d3';ctx.fillText('0.5×',272,52);
    }
    const blob=await new Promise(r=>out.toBlob(r,'image/jpeg',.945));
    if(!(await fetch(route,{method:'POST',body:blob})).ok)throw Error('Frame rejected');
  }
}catch(e){await fetch(route+'/error',{method:'POST',body:String(e)})}
</script>`;
const profile=await mkdtemp(join(tmpdir(),'footing-'));
let renderer,encoder,vite,timer,n=0;
try{
  let done,fail;
  const finished=new Promise((resolve,reject)=>{done=resolve;fail=reject});
  vite=await createServer({server:{host:'127.0.0.1',port:5535,strictPort:false,hmr:false,open:false,watch:null},
    plugins:[{name:'training-camera',configureServer(server){
      server.middlewares.use(route,async(req,res)=>{
        const error=req.url==='/error',data=req.url==='/data';
        if(req.method==='GET'){
          res.setHeader('Content-Type',data?'application/json':'text/html');
          res.end(data?JSON.stringify({binding,frames,baseline,camera}):markup);return;
        }
        if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host||n>=frames.length){
          res.writeHead(403).end();return;
        }
        try{
          if(error){let msg='';for await(const chunk of req)msg+=chunk;res.end('ok');fail(Error(msg));return}
          if(req.headers['content-type']!=='image/jpeg'){res.writeHead(415).end();return}
          for await(const chunk of req)if(!encoder.stdin.write(chunk))await once(encoder.stdin,'drain');
          res.end('ok');
          if(++n===frames.length){encoder.stdin.end();done()}
        }catch(e){res.writeHead(500).end();fail(e)}
      });
    }}]});
  await vite.listen();
  const size=compare?'1280:720':'960:540';
  encoder=spawn('ffmpeg',['-nostdin','-loglevel','error','-y','-threads','1','-f','image2pipe','-framerate','25','-vcodec','mjpeg','-i','-','-vf','scale='+size+':flags=lanczos,format=yuv420p','-c:v','libx264','-threads','1','-profile:v','baseline','-preset','fast','-crf','18','-movflags','+faststart',file],{stdio:['pipe','ignore','inherit']});
  const exit=once(encoder,'exit');
  encoder.on('error',fail);encoder.stdin.on('error',fail);
  renderer=spawn(process.env.CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ['--headless=new','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--mute-audio','--window-size=1152,648',vite.resolvedUrls.local[0]+route.slice(1)],{stdio:'ignore'});
  renderer.on('error',fail);renderer.on('exit',()=>fail(Error('Render process stopped')));
  timer=setTimeout(()=>fail(Error('Stalled after '+n+' frames')),40000+frames.length*300);
  await finished;
  if((await exit)[0])throw Error('Encoding failed');
  console.log(file,n/25+'s');
}finally{
  clearTimeout(timer);renderer?.kill();encoder?.kill();
  await vite?.close();
  if(renderer&&renderer.exitCode==null&&renderer.signalCode==null)await Promise.race([once(renderer,'exit'),new Promise(r=>setTimeout(r,1500))]);
  await rm(profile,{force:true,recursive:true,maxRetries:4});
}
