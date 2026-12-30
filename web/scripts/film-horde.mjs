// Render the local game to H.264, with one JPEG per 40 ms (20 ms for fps50 or slow
// motion). Uses an isolated headless WebGL renderer. No screen or user profile access.
// node scripts/film-horde.mjs ../evidence/horde/chase.mp4 'seed=27&frames=300'
import {siegeCast} from '../src/packIntent.ts';
import {readStrain,signalGain} from '../src/wildCrowd.ts';
import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const [file,query]=process.argv.slice(2);
if(!file)throw Error('Output path required');
const params=new URLSearchParams(query),count=Number(params.get('frames')??200);
const speed=Number(params.get('rate')??1);
if(!Number.isInteger(speed)||speed<1||speed>8||speed>1&&params.has('slow'))throw Error('Invalid playback rate');
const fps=params.has('fps50')?50:25;
if(fps===50&&params.has('slow'))throw Error('Choose real time at 50 fps or half speed at 25 fps');
// Optional re-entry of player key presses for paired A/B films. Only the
// player gets input. World policy, muscle limits and RNG are untouched.
const buttons=new Map();
for(const tap of (params.get('keys')??'').split(',').filter(Boolean)){
  const [time,key]=tap.split(':');
  if(!params.has('node')||!params.has('fight')||!['q','e'].includes(key)||!(Number(time)>=0))throw Error('Expected Node contact trial with 2.10:q,2.90:e key inputs');
  buttons.set(Math.round(Number(time)*50),key);
}
let impacts,control;
if(params.has('chain')&&!params.has('node'))throw Error('Select a Node experiment to track live impacts');
function tick(){
  pool?.before();
  const button=buttons.get(world.ticks);
  world.tick(button?{vx:0,vy:0,parry:button==='q',shove:button==='e',assist:true}:null);
  impacts?.clock(world.time);
  pool?.after();
}
if(!Number.isInteger(count)||count<=0||count>2000)throw Error('Invalid frame count');
const nonce=randomUUID(),profile=await mkdtemp(join(tmpdir(),'zl-film-'));
params.set('film',nonce);
const audit=params.has('audit')?[]:null;
if(audit&&(!params.has('hunt')||!params.has('notes')))throw Error('Expected a labelled hunt');
const foley=params.has('foley');
if(foley&&(!params.has('hunt')||!params.has('notes')||params.has('node')))throw Error('Foley requires the live hunt with notes');
const pcm=join(profile,'sound.f32'),movie=foley?join(profile,'pictures.mp4'):file;
let received=false;
let n=0,renderer,encoder,vite,timeout,world,pool,binding;
let lastCrossing=0,lastTouch=0,lastTransfer=0;
try{
  // Node and the browser can differ in their last few floating-point bits.
  // To film a specific Node test, run the same solver here and stream each
  // fresh result directly to the WebGL camera. This is a dev-only endpoint.
  if(params.has('node')){
    if(params.has('pile')||params.has('mound')||params.has('scramble')||params.has('reach')||params.has('palms')){
      const kind=['pile','mound','scramble','reach','palms'].find(k=>params.has(k)),name=params.get(kind);
      if(!params.has('platform')||!/^[a-zA-Z0-9_-]+$/.test(name))throw Error('Choose a platform experiment');
      const options=JSON.parse(await readFile('../evidence/'+kind+'/'+name+'.json','utf8'));
      ({binding,world}=kind==='scramble'?await (await import('../training/scramble-live.mjs')).liveScene(options):
        kind==='palms'?await (await import('../training/palms-lab.mjs')).palmsScene(options):
        kind==='reach'?await (await import('../training/ledge.mjs')).ledgeScene(options):
        kind==='pile'?await (await import('../training/pile.mjs')).pileScene(options):
        await (await import('../training/mound.mjs')).moundScene(options));
      binding.passiveFrom=1;
    }else if(params.has('pair')){
      if(!params.has('platform')||!params.has('pressure'))throw Error('Pair is a controlled pressure test');
      const env=await (await import('../training/assist-lab.mjs')).lab();
      const ids=[8,4],stage='wide',seed=Number(params.get('seed')??74042973);
      const model=params.has('unbraced')?'joint1':'brace1';
      const {weights}=JSON.parse(await readFile('../evidence/assists/'+model+'/center.json','utf8'));
      binding=(await env.world(ids,stage)).binding();
      world=await env.setup({ids,stage,seed,base:'launch',weights});
    }else{
    const {default:loadMujoco}=await import('@mujoco/mujoco');
    const {Horde,loadCast}=await import('../src/hordeWorld.ts');
    const seed=Number(params.get('seed')??(params.has('brace')?32389902:params.has('pressure')?85318111:params.has('platform')?22133:7))>>>0;
    const cast=await loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'));
    const siege=params.has('siege')||params.has('surge'),platform=(params.has('platform')||siege)?(params.has('raw')?{}:JSON.parse(await readFile(process.env.CHECKPOINT??((siege?!params.has('brace'):params.has('lift'))?'public/lift.json':'public/platform.json'),'utf8'))):undefined;
    const reserve=siege&&!params.has('surge')&&params.has('burst');
    const style=params.get('style'),paced=reserve||style==='steer'||style==='tuck'||style==='flow'||params.has('pace');
    let sprint=params.has('surge')||reserve?JSON.parse(await readFile('public/teen-surge.json','utf8')):undefined;
    const labFile=async (key,folder,field)=>{
      const name=params.get(key);
      if(!name)return undefined;
      if(!/^[a-zA-Z0-9-]+$/.test(name))throw Error('Unknown motor file');
      return JSON.parse(await readFile('../evidence/'+folder+'/'+name+'.json','utf8'))[field];
    };
    if(sprint&&paced){
      const id=params.get('pace');
      if(id&&!/^[a-zA-Z0-9-]+$/.test(id))throw Error('Unknown stride');
      const a=JSON.parse(await readFile(id?'../evidence/surge/'+id+'.json':'public/teen-pace.json','utf8'));
      for(const k of ['boost','reflex','on','target','gain','scale'])sprint[k]=a[k];
    }
    const carry=(params.has('carry')||params.has('catchHand')||params.has('replant'))&&params.has('brace')&&!params.has('raw')?JSON.parse(await readFile(params.has('replant')?'public/teen-replant.json':params.has('catchHand')?'public/teen-catch.json':'public/teen-group.json','utf8')):null;
    if(carry)platform.weights.push(...carry.aid);
    const climb=carry?carry.layers:params.has('transfer')?JSON.parse(await readFile('public/teen-transfer.json','utf8')).layers:params.has('rise')?JSON.parse(await readFile('public/teen-rise.json','utf8')).layers:params.has('clutch')&&!params.get('clutch')?JSON.parse(await readFile('public/teen-step.json','utf8')).layers:await labFile('clutch','siege','layers');
    const reflex=(params.has('drive')||paced)&&!params.has('traffic')?JSON.parse(await readFile(style==='steer'?'public/teen-steer.json':style==='flow'?'public/teen-flow.json':style==='tuck'?'public/teen-tuck.json':'public/teen-drive.json','utf8')).weights:await labFile('traffic','surge','weights');
    if(platform&&siege)platform.monitor=true;
    if(platform&&params.has('dense'))platform.dense=true;
    if(platform&&params.has('press'))platform.press=true;
    if(platform&&params.has('field'))platform.field=true;
    const specialists=params.has('specialists');
    const student=!platform&&(params.has('student')||params.has('crowd')||specialists)&&!params.has('full')?
      [JSON.parse(await readFile('public/student.json','utf8')),...(specialists?JSON.parse(await readFile('public/specialists.json','utf8')):[])]:undefined;
    const pressure=platform&&(params.has('pressure')||params.has('brace'))&&!params.has('raw')&&!params.has('lift')?JSON.parse(await readFile(params.has('brace')?'public/brace.json':'public/pressure.json','utf8')).weights:undefined;
    const strain=readStrain(params.get('strain'));
    const count=Number(params.get('crowd')),swarm=!!strain||params.has('swarm')||count===6000&&!params.has('direct');
    const waves=swarm&&!params.has('uniform')&&(!!strain||count>=3000||params.has('waves'));
    world=new Horde(await loadMujoco(),siegeCast(cast,siege?Number(params.get('rigs')):0,params.has('mixed')),seed,platform,params.has('fight'),count,params.has('attention'),student,
      params.has('footing'),params.has('variety'),{climb,reflex,sprint,reserve,senseFeet:params.has('senseFeet')&&params.has('brace'),siege:siege&&!params.has('direct'),autoDefense:params.has('defend'),travel:params.has('travel'),
        swarm,waves,strain,expanded:waves&&count>=3000&&!params.has('compact'),near:Number(params.get('near')),
        pressure,treads:params.has('crowd'),scheduledTouch:!!count||siege});
    binding=world.binding();
    if(world.surge)world.surge.enabled=!params.has('walk');
    world.reset(seed,params.has('scatter'));
    if(reserve&&!world.surge.enabled)world.measureWalk();
    if(world.intents?.wild)world.intents.wild.gain=signalGain(params.get('gain'));
    if(params.has('crowd'))pool=await (await import('./film-pool.mjs')).filmPool(world,specialists,params.has('handoff'));
    if(pool?.pool.flow.wild)pool.pool.flow.wild.gain=signalGain(params.get('gain'));
    if(params.has('chain'))impacts=(await import('./track-impacts.mjs')).trackImpacts(pool.pool,params.get('chain'));
    }
    // Optional walk counterfactual. Solve it from the identical start before
    // filming. Read-only XY samples are delivered to the overlay, never to a policy.
    if(params.has('difference')){
      if(!world.surge||!world.surge.enabled||pool)throw Error('Select a sprint to compare');
      const {seed}=world,initial=world.pack.data.qpos.slice(),gain=world.intents?.wild?.gain;
      const restart=enabled=>{
        world.surge.enabled=enabled;world.reset(seed,params.has('scatter'));
        if(world.intents?.wild)world.intents.wild.gain=gain;
        if(!world.pack.data.qpos.every((v,i)=>v===initial[i]))throw Error('Unmatched walk start');
      };
      const skip=Math.round(Number(params.get('start')??0)*50);
      if(!(skip>=0&&skip<=30000))throw Error('Invalid starting time');
      const end=skip+count*speed*(fps===50||params.has('slow')?1:2);
      restart(false);control=[];
      for(let u=0;u<=end;u++){
        if(u)tick();
        if(u<skip)continue;
        const x=world.pack.data.xpos;
        control[u]=binding.rigs.map(({root})=>[x[root*3],x[root*3+1]]);
      }
      if(world.pack.sims[0].warningCount())throw Error('Simulation warning in the walk reference');
      restart(true);
    }
    binding.rest={pos:[...binding.rest.pos],rot:[...binding.rest.rot]};
    const skip=Math.round(Number(params.get('start')??0)*50);
    if(!(skip>=0 && skip<=30000))throw Error('Invalid starting time');
    for(let j=0;j<skip;j++)tick();
  }
  let done,fail;
  const finished=new Promise((resolve,reject)=>{done=resolve;fail=reject});
  vite=await createServer({server:{host:'127.0.0.1',port:5377,strictPort:false,hmr:false,open:false,watch:null},
    plugins:[{name:'local-film',configureServer(server){
      server.middlewares.use('/take/'+nonce,async(req,res)=>{
        if(world&&req.method==='GET'&&n<count){
          if(req.url==='/initial'){
            const f=world.frame();
            if(pool)f.handoff=pool.frame(params.get('trace'),params.get('walker'));
            res.setHeader('Cache-Control','no-store');
            res.setHeader('Content-Type','application/json');
            res.end(JSON.stringify({binding,frame:{...f,walkControl:control?.[world.ticks],pos:[...f.pos],rot:[...f.rot]}}));return;
          }
          for(let j=0;j<speed*(fps===50||params.has('slow')?1:2);j++)tick();
          const f=world.frame();
          if(pool)f.handoff=pool.frame(params.get('trace'),params.get('walker'));
          if(impacts)f.impacts=impacts.sample();
          if(control)f.walkControl=control[world.ticks];
          if(params.has('reach')||params.has('palms')){
            const a=world.report;
            if(params.has('reach'))f.palm={load:a.grip,peak:a.maxGrip,lift:a.gripUp,left:a.leftGrip,right:a.rightGrip};
            else{
              const mark=i=>{
                if(!a.plant[i])return;
                const suffix=binding.rigs[0].suffix,j=3*binding.names.indexOf((i?'r':'l')+'_hand'+suffix);
                if(j>=0)return {x:f.pos[j],y:f.pos[j+1],z:f.pos[j+2]};
              };
              f.palm={load:Math.max(...a.plant),peak:Math.max(...a.span),lift:a.riseOnHand,left:mark(0),right:mark(1)};
            }
          }
          if(world.report&&!params.has('palms'))f.pile={loaded:world.report.loaded.length,steps:world.report.deckSteps,
            z:world.report.bestZ,box:binding.platform.h,fall:world.report.low??world.report.fall,
            standing:world.pack.sims[0].posture().up&&world.pack.data.qpos[world.pack.sims[0].rootQ]>0};
          res.setHeader('Cache-Control','no-store');
          res.setHeader('Content-Type','application/json');
          res.end(JSON.stringify({...f,pos:[...f.pos],rot:[...f.rot]}));return;
        }
        if(foley&&req.url==='/audio'){
          const bytes=count*48000/fps*8;
          if(received||n!==count-1||req.method!=='POST'||req.headers.origin!==('http://'+req.headers.host)
              ||req.headers['content-type']!=='application/octet-stream'||Number(req.headers['content-length'])!==bytes){
            res.writeHead(403).end();return;
          }
          try{
            const parts=[];
            for await(const chunk of req)parts.push(chunk);
            const sound=Buffer.concat(parts);
            if(sound.length!==bytes)throw Error('Truncated audio');
            await writeFile(pcm,sound);
            received=true;
            res.end('ok');
          }catch(e){res.writeHead(500).end();fail(e)}
          return;
        }
        if(req.method!=='POST'||req.headers.origin!==('http://'+req.headers.host)||req.headers['content-type']!=='image/jpeg'||n>=count){
          res.writeHead(403).end();return;
        }
        try {
          for await(const chunk of req) if(!encoder.stdin.write(chunk))await once(encoder.stdin,'drain');
          if(audit)audit.push(JSON.parse(req.headers['x-hunt']));
          const crosses=Number(req.headers['x-crossings']);
          const contact=Number(req.headers['x-strike']),transferred=Number(req.headers['x-handoffs']);
          if(contact>lastTouch){console.log('First player impact',contact);lastTouch=contact}
          if(transferred>lastTransfer){console.log('Transfers',transferred);lastTransfer=transferred}
          if(crosses>lastCrossing){
            console.log('Crossing',req.headers['x-event']);lastCrossing=crosses;
          }
          res.end('ok');
          if(++n%50===0) console.log(n+'/'+count);
          if(n===count){encoder.stdin.end();done()}
        }catch(e){res.writeHead(500).end();fail(e)}
      });
    }}]});
  await vite.listen();
  const hd=params.has('hd'),cinema=params.has('cine');
  encoder=spawn('ffmpeg',['-nostdin','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','-','-vf','scale='+(cinema?(params.has('proof')?'832:390':'1920:900'):hd?'1280:720':'960:540')+':flags=lanczos:out_range=tv'+(cinema?':in_color_matrix=bt601:out_color_matrix=bt709':'')+',format=yuv420p','-color_range','tv','-c:v','libx264','-profile:v',cinema?'high':'baseline','-preset','fast','-crf',cinema?'14':hd?'21':'19',...cinema?['-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709']:[],'-movflags','+faststart',movie],{stdio:['pipe','ignore','inherit']});
  const exit=once(encoder,'exit');
  encoder.on('error',fail);encoder.stdin.on('error',fail);
  const page=vite.resolvedUrls.local[0]+'horde.html?'+params;
  renderer=spawn(process.env.CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ['--headless=new','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--mute-audio','--window-size=1152,648',page],{stdio:'ignore'});
  renderer.on('error',fail);renderer.on('exit',()=>fail(Error('Render process stopped')));
  timeout=setTimeout(()=>fail(Error('Stalled after '+n+' frames')),(cinema?90000:30000)+count*(cinema?1200:400));
  await finished;
  if((await exit)[0])throw Error('Encoding failed');
  if(foley){
    if(!received)throw Error('Missing hunt audio');
    const duration=count/fps,end=Math.min(.09,duration*.4);
    const fade='afade=t=in:d='+Math.min(.04,end)+',afade=t=out:st='+(duration-end).toFixed(4)+':d='+end;
    const mux=spawn('ffmpeg',['-nostdin','-loglevel','error','-y','-i',movie,'-f','f32le',
      '-ar','48000','-ac','2','-i',pcm,'-map','0:v:0','-map','1:a:0','-af',fade,
      '-c:v','copy','-c:a','aac','-b:a','160k','-movflags','+faststart',file],{stdio:'inherit'});
    if((await once(mux,'exit'))[0])throw Error('Audio mux failed');
  }
  if(audit)await writeFile(file+'.json',JSON.stringify(audit)+'\n');
  impacts?.verify();
  if(world?.burst)console.log(JSON.stringify(world.burst.stats()));
  if(world?.fight)console.log(JSON.stringify(world.fight.stats()));
  if(world?.trial)console.log({lift:world.trial.bestLift,longest:world.trial.longest,assisted:world.trial.assisted});
  if(world?.report)console.log(world.report);
  console.log(file,n/fps+'s');
}finally{
  clearTimeout(timeout);pool?.dispose();world?.dispose();renderer?.kill();encoder?.kill();
  await vite?.close();
  if(renderer&&renderer.exitCode==null&&renderer.signalCode==null)await Promise.race([once(renderer,'exit'),new Promise(r=>setTimeout(r,1500))]);
  await rm(profile,{force:true,recursive:true,maxRetries:4});
}
