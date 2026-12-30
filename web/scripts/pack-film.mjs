// Render each take in a private browser and join only completed frames.
// Reproduce a selected camera test with TAKE=... and a fresh work folder.
// Set REUSE=1 to reuse matching inputs after an interrupted render.
import {readFile,writeFile,mkdir,rename,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {ambushHunt,yardHunt,fullHunt,districtHunt} from '../src/huntScenes.ts';

const swap=process.env.ROLE_SWAP==='1';
const [folder=swap?'../scratch/swap-film':'../scratch/pack-film',
  movie=swap?'../evidence/hunt/Role_swap.mp4':'../evidence/hunt/Pack_hunt.mp4']=process.argv.slice(2);
await mkdir(folder,{recursive:true});
const work=resolve(folder),output=resolve(movie);
const side={start:0,seed:120681374,team:1,zoom:.86,pan:-.39,tilt:.2,split:true,swapfilm:true};
const takes=swap?[
  ['first',ambushHunt,200,{...side,roles:'abfc',caption:'Before the swap'}],
  ['second',ambushHunt,200,{...side,roles:'afbc',caption:'After the swap'}],
]:[
  ['open',fullHunt,150,{start:.64,caption:'Wild packs',detail:'The ring marks a call to nearby zombies.',hunt:'wild'}],
  ['ambush',ambushHunt,145,{seed:63133726,team:1,start:.04,zoom:.72,pan:.58,tilt:.11,
    caption:'Four against one',detail:'Three zombies strike in less than half a second.'}],
  ['first',yardHunt,160,{seed:7952009,scatter:true,start:.08,zoom:.9,pan:-.63,tilt:.27,split:true,
    caption:'First draw',detail:'The fast mutant lands a bite.'}],
  ['second',yardHunt,160,{seed:7952009,scatter:true,start:.08,zoom:.9,pan:-.63,tilt:.27,split:true,shuffle:1,
    caption:'Reshuffled',detail:'The farmer gets the first hit.'}],
  ['runner',yardHunt,115,{view:'close',who:2,seed:7604367,scatter:true,start:1.84,pan:1.32,tilt:.055,zoom:1.04,
    caption:'Closing the gap',detail:'The fast nurse catches up to the giant.'}],
  ['cut',yardHunt,130,{view:'close',who:7,seed:7601555,scatter:true,start:7.18,pan:1.66,tilt:.28,zoom:1.31,forecast:true,
    caption:'Reading the turn',detail:'The diamond marks a predicted escape route.'}],
  ['cover',yardHunt,157,{view:'close',who:3,seed:43402298,scatter:true,start:4.86,pan:2.38,tilt:.49,zoom:.97,sight:true,duet:true,
    caption:'Behind cover',detail:'The dashed ring marks the farmer’s best guess.'}],
  ['catch',yardHunt,115,{view:'close',who:3,duo:5,seed:7601296,scatter:true,start:5.26,slow:true,pan:1.13,tilt:.16,zoom:.8,
    caption:'Grab and strike',detail:'The caller grabs as the farmer swings.'}],
  ['bite',fullHunt,105,{view:'close',who:20,seed:107037920,scatter:true,start:7.56,slow:true,pan:-.62,tilt:.105,zoom:.74,duet:true,
    caption:'Head first',detail:'An armless zombie has to land a bite.'}],
  ['defence',yardHunt,125,{view:'eyes',seed:7601148,scatter:true,start:10.96,
    caption:'Inside the pack',detail:'The player parries at close range.'}],
  ['district',districtHunt,180,{crowd:6000,start:.04,hunt:'wild',sweep:true,flyin:true,rate:2,
    caption:'Calls in the district',detail:'Rings mark calls across the crowd.'}],
];
const selected=(process.env.TAKE??'').split(',').filter(Boolean);
// Compare captions with the browser snapshots, never a separate Node
// simulation. Different native math libraries can alter late collisions.
function audit(t){
  const {rows,name,events,query,n}=t,q=new URLSearchParams(query);
  const first=rows[0],last=rows.at(-1),who=Number(q.get('who'));
  const dt=(q.has('slow')?.02:.04)*Number(q.get('rate')||1);
  const start=Math.round(Number(q.get('start'))*50)/50;
  const high=fn=>Math.max(...rows.map(fn));
  const hits=events.filter(e=>e.damage);
  const roles=['aggressive','fast','boisterous','clever'];
  assert.ok(first.roles.length===first.ids.length);
  assert.equal(first.start.length,first.ids.length+1);
  for(const [i,r] of rows.entries()){
    assert.ok(Math.abs(r.t-(start+(i+1)*dt))<.00001,name+' frame time');
    assert.equal(r.hp,Math.max(0,100-r.damage));
    if(i)assert.ok(r.damage>=rows[i-1].damage);
    assert.ok(r.callers.every(j=>j>=0&&j<first.ids.length));
  }
  if(swap){
    assert.deepEqual(first.ids,['farmer','hoodie_teen','hoodie_premium','one_arm']);
    assert.equal(first.hp,100);assert.equal(last.t,8);
    if(name==='first'){
      assert.deepEqual(first.roles,[0,2,1,3]);
      assert.equal(last.hp,100);assert.equal(hits.length,0);
    }else{
      assert.deepEqual(first.roles,[0,1,2,3]);
      assert.equal(last.hp,77);assert.equal(last.hands,4);
      assert.deepEqual(hits.map(e=>[e.t,e.i,e.damage]),[[4.125,0,3],[4.635,0,10],[5.245,0,6],[5.375,3,4]]);
    }
  }else switch(name){
    case 'open':
      assert.equal(first.roles.length,26);assert.equal(new Set(first.roles).size,4);
      assert.equal(q.get('hunt'),'wild');assert.ok(rows.some(f=>f.callers.length&&f.listening));
      break;
    case 'ambush':
      assert.equal(first.roles.length,4);assert.equal(new Set(first.roles).size,4);
      assert.ok(hits.some(a=>new Set(hits.filter(e=>e.t>=a.t&&e.t<a.t+.5).map(e=>e.i)).size>=3));
      break;
    case 'first':
      assert.equal(first.ids[hits[0]?.i],'mutant_arm');assert.equal(first.roles[hits[0].i],1);
      assert.equal(hits[0].kind,'mouth');break;
    case 'second':
      assert.equal(first.ids[hits[0]?.i],'farmer');break;
    case 'runner':
      assert.equal(first.ids[who],'nurse');assert.equal(first.roles[who],1);
      assert.ok(hits.some(e=>e.i===who));assert.ok(hits.some(e=>first.ids[e.i]==='bloated_giant'));break;
    case 'cut':
      assert.equal(first.roles[who],3);assert.ok(rows.filter(f=>f.aim).length>=25);break;
    case 'cover':
      assert.equal(first.ids[who],'farmer');assert.ok(rows.filter(f=>f.search?.[3]===1).length>=25);
      assert.equal(last.search[3],0);break;
    case 'catch':
      assert.equal(first.ids[who],'farmer');assert.equal(first.roles[who],0);
      assert.ok(events.some(e=>e.kind==='grip'&&first.roles[e.i]===2&&e.i===Number(q.get('duo'))&&
        hits.some(h=>h.i===who&&h.t>=e.t&&h.t-e.t<.08)));break;
    case 'bite':
      assert.equal(first.ids[who],'armless');
      assert.ok(hits.some(e=>e.i===who&&e.kind==='mouth'));break;
    case 'defence':
      assert.equal(q.get('view'),'eyes');assert.ok(last.parries>first.parries);break;
    case 'district':
      assert.equal(+q.get('crowd'),6000);assert.equal(first.roles.length,23);
      assert.ok(high(f=>f.callingOutside)>0);break;
    default:throw Error('Missing shot check '+name);
  }
  const stats=f=>({time:f.t,hp:f.hp,hands:f.hands,bites:f.bites,grabs:f.grabs,parries:f.parries,shoves:f.shoves});
  return {name,query,frames:n,from:stats(first),to:stats(last),
    cast:first.ids.map((id,i)=>[id,roles[first.roles[i]]]),
    maxCallers:high(f=>f.callers.length),maxListening:high(f=>f.listening),
    maxOutside:first.callingOutside===undefined?undefined:high(f=>f.callingOutside),
    forecastFrames:rows.filter(f=>f.aim).length,searchFrames:rows.filter(f=>f.search?.[3]===1).length,
    events:events.map(({frame,t,i,kind,damage})=>({frame,t,i,kind,damage}))};
}
const items=[];
function run(bin,args){execFileSync(bin,args,{stdio:'inherit'})}
function probe(file){
  return JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',file],{encoding:'utf8'})).streams;
}
function valid(file,frames){
  const streams=probe(file),v=streams.find(t=>t.codec_type==='video'),a=streams.find(t=>t.codec_type==='audio');
  assert.ok(v&&a&&v.width===1280&&v.height===720&&v.r_frame_rate==='25/1');
  assert.equal(Number(v.nb_frames),frames);
  assert.equal(Number(a.sample_rate),48000);assert.equal(a.channels,2);
  assert.ok(Math.abs(+a.duration-frames/25)<.055);
}
for(const [name,scene,n,patch] of takes){
  if(selected.length&&!selected.includes(name))continue;
  const q=new URLSearchParams(scene);
  for(const [k,v] of Object.entries({frames:n,hd:true,notes:true,foley:true,audit:true,...patch})){
    if(v===false)q.delete(k);else q.set(k,v===true?'':String(v));
  }
  const file=join(work,name+'.mp4'),log=join(work,name+'.query');
  const query=q.toString();
  let same=false;
  if(process.env.REUSE==='1'){
    try {same=(await readFile(log,'utf8')).trim()===query&&(await stat(file)).size>0&&(await stat(file+'.json')).size>0}
    catch(e){if(e.code!=='ENOENT')throw e}
  }
  if(!same){
    console.log('Rendering',name,query);
    const temp=join(work,name+'.part.mp4');
    run(process.execPath,['scripts/film-horde.mjs',temp,query]);
    valid(temp,n);await rename(temp,file);await rename(temp+'.json',file+'.json');await writeFile(log,query+'\n');
  }else valid(file,n);
  const rows=JSON.parse(await readFile(file+'.json','utf8'));
  assert.equal(rows.length,n);
  const begin=Number(q.get('start'));
  const events=rows.flatMap(({event:e},i)=>e&&e.t>=begin&&e.t!==rows[i-1]?.event?.t?[{frame:i,...e}]:[]);
  console.log(name,'HP',rows[0].hp,rows.at(-1).hp,'events',events.map(e=>[e.t,e.kind,e.i,e.damage].join('/')).join(' '));
  items.push({file,n,name,rows,events,query});
}
if(selected.length)assert.equal(items.length,selected.length);
else{
  const chapters=items.map(audit);
  const pair=items.filter(t=>t.name==='first'||t.name==='second').map(t=>t.rows[0]);
  assert.deepEqual(pair[0].ids,pair[1].ids);
  assert.deepEqual(pair[0].start,pair[1].start);
  assert.notDeepEqual(pair[0].roles,pair[1].roles);
  const ff=['-y','-nostdin','-loglevel','error',...items.flatMap(t=>['-i',t.file])];
  const filters=[],ordered=[];
  let frames=0;
  for(let j=0;j<items.length;j++){
    const {name,n}=items[j],seconds=n/25;
    chapters[j].movieStart=(name==='second'?frames-n:frames)/25;
    if(name==='second')continue;
    const i=ordered.length;
    if(name==='first'){
      assert.equal(items[j+1].n,n);
      filters.push('['+j+':v]crop=640:720:320:0[L]','['+(j+1)+':v]crop=640:720:320:0[R]',
        '[L][R]hstack=inputs=2,setsar=1,setpts=PTS-STARTPTS[v'+i+']',
        '['+j+':a]pan=stereo|c0=.8*c0+.1*c1|c1=.29*c1[A]',
        '['+(j+1)+':a]pan=stereo|c0=.29*c0|c1=.8*c1+.1*c0[B]',
        '[A][B]amix=inputs=2:normalize=0,atrim=duration='+seconds+',asetpts=PTS-STARTPTS[a'+i+']');
    }else{
      filters.push('['+j+':v]setsar=1,setpts=PTS-STARTPTS[v'+i+']',
        '['+j+':a]atrim=duration='+seconds+',asetpts=PTS-STARTPTS[a'+i+']');
    }
    ordered.push('[v'+i+'][a'+i+']');frames+=n;
  }
  filters.push(ordered.join('')+'concat=n='+ordered.length+':v=1:a=1[all][room]',
    '[all]fade=t=out:st='+(frames/25-.48)+':d=0.48[out]',
    '[room]loudnorm=I=-19:LRA=11:TP=-2,aresample=48000,apad,atrim=end_sample='+(frames*1920)+',asetpts=N/SR/TB,afade=t=out:st='+(frames/25-.56)+':d=0.56[sound]');
  const temp=output+'.part.mp4';
  run('ffmpeg',[...ff,'-filter_complex',filters.join(';'),'-map','[out]','-map','[sound]',
    '-codec:v','libx264','-preset','medium','-crf','20','-pix_fmt','yuv420p','-threads','5',
    '-codec:a','aac','-b:a','160k','-ar','48000','-movflags','+faststart',
    '-metadata',swap?'title=Zombie Lab | Two roles swapped':'title=Zombie Lab | Wild packs','-metadata','comment=Simulated in the browser on Apple M6',temp]);
  valid(temp,frames);await rename(temp,output);
  const report={fps:25,frames,seconds:frames/25,sound:48000,splitStart:pair[0].start,
    notes:'The browser reports cumulative counts and the latest event on each captured frame. Several impacts can resolve between frames. The comparison starts from equal player and pelvis coordinates.',
    chapters};
  await writeFile(output+'.json',JSON.stringify(report,null,2)+'\n');
  console.log('Verified',output,frames,'frames',frames/25,'seconds');
}
