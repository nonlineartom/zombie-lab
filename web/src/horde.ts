import {ambushTeam} from './ambush.ts';
import {yardHunt,districtHunt,fullHunt,ambushHunt} from './huntScenes.ts';
import {huntSettings,huntView,colours,roleName} from './huntView.ts';
import './hunt.css';
import { packCard } from './packCard.ts';
import { siegeInk } from './siegeInk.ts';
import { buildView, type View } from './hordeView.ts';
import { obstacles, HX, HY } from './arena.ts';
import { district } from './district.ts';
import { nameOf } from './roster.ts';
import type { Binding, Frame, Manual } from './hordeWorld.ts';
import { measure, sampleWindow } from './measure.ts';
import { FlowClock } from './flowClock.ts';
import { brainView } from './brainView.ts';
import { readStrain, readyStrain, signalGain, strains, cells, names } from './wildCrowd.ts';
import type { ImpactData } from './impactView.ts';
import { packView } from './packView.ts';
import { swarmView } from './swarmView.ts';
import { physicalBudget, physicalBudgets } from './physicalBudget.ts';
import { climbLens, climbRuns, inclineFile, activeFile, piles } from './climbRuns.ts';
import { knockTiming } from './knockPose.ts';

const $=(id:string)=>document.getElementById(id)!;
const url=new URL(location.href),param=url.searchParams;
const stage=$('stage') as HTMLCanvasElement,map=$('map') as HTMLCanvasElement;
const ctx=map.getContext('2d')!;
const overlay=$('brains') as HTMLCanvasElement,tierInk=overlay.getContext('2d')!;
let drawTiers:ReturnType<typeof brainView>,tiersKey='';
let drawPack:ReturnType<typeof packView>|undefined,showTrails=false;
let drawSwarm:ReturnType<typeof swarmView>|undefined,showSignals=false,showArcs=false;
const modes:View[]=['track','close','eyes','wide'];
let view:Awaited<ReturnType<typeof buildView>>,binding:Binding;
const ramp=param.has('ramp')?param.get('ramp')||'hands':undefined;
const bank=inclineFile(ramp);
const activeGroup=activeFile(ramp);
const supportColor=(i:number)=>binding.rigs[i].id==='legless'?'#66eddb':binding.rigs[i].id==='mutant_arm'?'#ffbd71':'#bfbaff';
const supportName=(i:number)=>{
  const id=binding.rigs[i].id,label=id==='legless'?'Crawler':nameOf(id);
  return siege&&binding.rigs.some((r,j)=>j!==i&&r.id===id)?label+' #'+i:label;
};
const supportDots:HTMLElement[]=[];
const pileTrial=piles.find(p=>p.key===ramp||p.control===ramp);
const bare=!!ramp&&param.has('bare');
const surge=!ramp&&param.has('surge')&&!param.has('replay');
let sprintOn=surge?!param.has('walk'):param.has('burst');
const siege=surge||!ramp&&param.has('siege')&&!param.has('replay');
const requestedRigs=Number(param.get('rigs'));
const rigs=siege?(requestedRigs===47||requestedRigs===23?requestedRigs:11):0;
const directTrial=siege&&param.has('direct');
const press=siege&&param.has('press'),field=siege&&param.has('field'),mixed=rigs===23&&param.has('mixed');
const reserve=siege&&!surge;
let meter=reserve&&(param.has('meter')||param.has('burst'));
const style=param.get('style');
const profile=style==='tuck'||style==='flow'||style==='steer'?style:undefined;
const pace=siege&&(reserve||!!profile||param.has('pace')),rise=siege&&param.has('rise');
const transfer=siege&&param.has('transfer');
const replant=siege&&param.has('brace')&&!param.has('raw')&&param.has('replant');
const catchHand=replant||siege&&param.has('brace')&&!param.has('raw')&&param.has('catchHand');
const carry=catchHand||siege&&param.has('brace')&&!param.has('raw')&&param.has('carry');
const drive=siege&&(pace||param.has('drive')),clutch=siege&&(carry||transfer||rise||param.has('clutch'));
let isolatedFeet=siege&&!surge&&param.has('supports');
let looping=siege&&param.has('loop'),loadsVisible=siege&&param.has('loads');
const platform=!!ramp||param.has('platform')||siege;
const recording=!ramp&&platform&&param.has('replay');
const raw=!ramp&&!recording&&param.has('raw');
const liftTrial=!ramp&&platform&&(siege?!raw&&!param.has('brace'):param.has('lift'));
const brace=!ramp&&platform&&!recording&&!liftTrial&&param.has('brace');
const senseFeet=siege&&brace&&param.has('senseFeet');
const pressure=brace||(!ramp&&platform&&!recording&&!liftTrial&&param.has('pressure'));
let fixtures:Record<string,{seed:number;height:number;layout:unknown[];seconds?:number}>={};
let recorded:Frame[]|undefined,playhead=0;
const crowd=!platform&&param.has('crowd')?Math.max(22,Math.min(6000,Number(param.get('crowd'))|0)):0;
const near=physicalBudget(crowd,Number(param.get('near')));
const hunt=!platform?huntSettings(param):undefined;
const ambush=hunt?ambushTeam(param):undefined;
const allCast=!!hunt&&!crowd&&param.get('cast')==='all';
let packHud:ReturnType<typeof huntView>|undefined;
function preserveHunt(q:URLSearchParams){
  if(!hunt||!q.has('hunt'))return;
  q.set('hunt',hunt.mix);
  q.set('shuffle',String(hunt.shuffle));
  if(hunt.lineup)q.set('roles',hunt.lineup);else q.delete('roles');
  if(hunt.quiet)q.set('quiet','1');else q.delete('quiet');
  if(hunt.sight)q.set('sight','1');else q.delete('sight');
  if(hunt.rhythm)q.set('surges','1');else q.delete('surges');
  if(hunt.rhythm&&hunt.soloTiming&&q.get('cast')==='all')q.set('soloTiming','1');else q.delete('soloTiming');
}
const requestedStrain=!hunt&&(crowd||siege&&!directTrial)&&!param.has('uniform')?readStrain(param.get('strain')):undefined;
const strain=requestedStrain&&readyStrain(requestedStrain)?requestedStrain:undefined;
let gain=signalGain(param.get('gain'));

const swarm=!!crowd&&(!!hunt||!!strain||param.has('swarm')||crowd===6000&&!param.has('direct'));
const waves=swarm&&!param.has('uniform')&&(!!hunt||!!strain||crowd>=3000||param.has('waves'));
const expanded=waves&&crowd>=3000&&!param.has('compact');
const fight=!platform&&(!!hunt||param.has('fight'));
const autoDefense=fight&&param.has('defend'),travel=!!crowd&&param.has('travel');
const combined=fight&&autoDefense&&['attention','footing','student','variety'].every(k=>param.has(k));
const handoff=!!crowd&&param.has('handoff');
const specialists=!platform&&param.has('specialists');
if(specialists&&!crowd&&!param.has('full'))param.set('student','1');
const teamName=strain?names[strain]:directTrial?'Direct':'Packs';
const modeLabel=ambush!==undefined?'Ambush':allCast?'Full cast hunt':hunt?(crowd?'District hunt · '+crowd.toLocaleString('en-GB'):'Pack hunt'):surge?(profile==='tuck'?'Tuck through · ':'Teen sprint · ')+teamName:catchHand?'Hand catch · '+teamName:transfer||carry?'Weight transfer · '+teamName:clutch?'Teen step · '+teamName:siege?'Pile-up · '+teamName:activeGroup?'Live climb':bank?'Uneven slope':ramp?'Body ramp':platform?'Platform':crowd?(strain?(strain==='draw'||strain==='mix'?'':'Wild · ')+names[strain]+' · ':waves?'Packs · ':swarm?'Swarm · ':'Crowd · ')+crowd.toLocaleString('en-GB'):combined?'Full chase':fight?'Contact':param.has('footing')?'Footing':'Horde';
document.title='Zombie Lab · '+modeLabel;
document.querySelectorAll('.sub').forEach(el=>el.textContent='02  /  '+modeLabel);
let fps=0,frames=0,lastSample=0;
const tapped=new Set<string>();
const defense=$('defense');
if(fight) defense.hidden=false;
if(siege){
  $('stats').innerHTML='<span><b id="reach">0</b>/'+rigs+' reached</span><span><b id="climb">0</b> <span id="climb-label">lift</span></span>';
  $('tiers').hidden=false;
}
if(ramp){
  $('stats').innerHTML='<span><b id="reach">0</b> used</span><span><b id="climb">0</b> <span id="climb-label">rise</span></span>';
  if(bank)$('stats').innerHTML='<span><b id="reach">0</b> plants</span><span><b id="climb">0</b> <span id="climb-label">support</span></span>';
  if(activeGroup)$('stats').innerHTML='<span><b id="reach">0</b> foot load</span><span><b id="climb">0</b> <span id="climb-label">rise</span></span>';
  $('map').setAttribute('aria-label',activeGroup?'Overhead view of all eleven walkers':bank?'Overhead view of the climber and the slope':'Overhead view of the climber and the resting bodies');
  $('rate').textContent='0.5×';
}
if(crowd){
  $('stage').setAttribute('aria-label',crowd+' zombies in the freight district');
  $('map').setAttribute('height','320');
  $('stats').innerHTML='<span><b id="reach">'+near+'</b> physical</span><span><b id="climb">–</b> <span id="climb-label">fps</span></span>';
  $('scrub').hidden=true;
  $('pause').title='Pause or play (Space)';
  $('scale').hidden=false;
  for(const n of [100,500,1000,3000,6000]){
    const a=document.createElement('a');
    const scaled=new URL(url);
    scaled.searchParams.set('crowd',String(n));
    a.href=scaled.href;
    a.onclick=()=>{
      preserveHunt(scaled.searchParams);
      if(strain&&gain!==1)scaled.searchParams.set('gain',String(gain));else scaled.searchParams.delete('gain');
      scaled.searchParams.set('seed',String(seed));scaled.searchParams.set('view',mode);a.href=scaled.href};
    a.textContent=n>999?n/1000+'k':String(n);
    if(n===crowd)a.setAttribute('aria-current','page');
    $('scale').appendChild(a);
  }

}
let scatter=param.has('scatter'),seed=Number(param.get('seed')??(brace?32389902:pressure?85318111:platform?22133:7))>>>0, paused=false,rate=ramp?.5:1,mode:View='track';
let prev:Frame,current:Frame,queue:Frame[]=[],busy=false,elapsed=0,last=0,manual:Manual=null;
const keys=new Set<string>();
const filming=import.meta.env.DEV && param.has('film');
const probe=import.meta.env.DEV&&param.has('measure')?measure(param):null;
let timing:ReturnType<typeof sampleWindow>|undefined;
const pending:((f:Frame[])=>void)[]=[];
const flowClock=new FlowClock();
let epoch=0;
const trail:{pos:Float32Array;t:number;ids?:Uint32Array}[]=[];
// A bounded history of rendered poses for inspection only. The solver waits
// at the present while the viewer moves through these read-only snapshots.
const recent:{frame:Frame;stride:ReturnType<typeof view.stride>}[]=[];
const scrub=$('scrub') as HTMLInputElement;
let inspecting:Frame|null=null,subject=-1;
let worker:Worker;
function receive(steps:number,skip=0,restart=false){
  return new Promise<Frame[]>(resolve=>{
    pending.push(resolve);
    worker.postMessage({steps,skip,manual,gain,meter,sprintOn:sprintOn||siege&&(keys.has('ShiftLeft')||keys.has('ShiftRight')),profile:!!(probe||timing),camera:handoff&&!restart?view.cameraPacket():undefined,...(restart?{seed,scatter,hunt}:{})});
  });
}
function error(msg:string){
  $('load').hidden=false;$('status').textContent=msg;paused=true;console.error(msg);
}
window.addEventListener('unhandledrejection',e=>error(String(e.reason)));
if(filming&&param.has('node')){
  // Use the source world's bind pose. This also permits visually inspecting
  // two-body training trials without starting a second eleven-body solver.
  void fetch('./take/'+encodeURIComponent(param.get('film')!)+'/initial',{cache:'no-store'}).then(res=>res.json()).then(({binding:b,frame})=>{
    binding=b;
    if(frame.handoff){
      const h=frame.handoff;
      h.packed=Float32Array.from(h.packed);h.ids=Uint32Array.from(h.ids);
      if(h.run)h.run=Uint8Array.from(h.run);
      if(h.signals)h.signals=Uint8Array.from(h.signals);
    }
    return start(frame);
  }).catch(e=>error(String(e)));
}else if(recording){
  void import('./inspection.ts').then(m=>m.readInspection(liftTrial)).then(data=>{
    binding=data.binding;recorded=data.frames;seed=data.seed;
    playhead=6.4;rate=.5;
    $('rate').textContent='0.5×';
    return start(recorded[Math.round(playhead*50)]);
  }).catch(e=>error(String(e)));
}else{
worker=new Worker(new URL('./horde.worker.ts',import.meta.url),{type:'module'});
worker.onerror=e=>error(e.message||'Worker failed to start');
worker.onmessage=({data})=>{
  if(data.error){error(data.error);return}
  if(data.binding){binding=data.binding;return}
  if(pending.length) pending.shift()!(data.frames);
  else void start(data.frames[0]).catch(e=>error(String(e)));
};
void (async()=>{
  if(ramp){
    const response=await fetch('./ramps.json',{cache:'no-cache'});
    if(!response.ok)throw Error('Unable to load the body ramp experiments');
    fixtures=await response.json();
    if(activeGroup){
      const moving=await (await fetch('./'+activeGroup+'.json',{cache:'no-cache'})).json();
      fixtures[ramp]={height:moving.height,seed:moving.seed,layout:[],seconds:moving.seconds};
    }else if(bank){
      const incline=await (await fetch('./'+bank+'.json',{cache:'no-cache'})).json();
      // Keep the camera live through the follow-through after a late mount.
      // The paired evaluation still stops at the original nine seconds.
      const seconds=bank==='transfer-brace'||bank.startsWith('banks-')?11:incline.seconds;
      fixtures[ramp]={height:incline.height,seed:incline.seed,layout:[],seconds};
    }
    if(!Object.hasOwn(fixtures,ramp))throw Error('Unknown body ramp experiment');
    if(!param.has('seed'))seed=fixtures[ramp].seed;
  }
  worker.postMessage({seed,scatter,hunt,allCast,ambush,platform,rigs,surge,reserve,meter,profileStyle:profile,sprintOn,press,field,mixed,drive,clutch,pace,rise,transfer,carry,catchHand,replant,senseFeet,siege:siege&&!directTrial,ramp,bare,raw,crowd,swarm,waves,strain,gain,expanded,near,fight,handoff,autoDefense,travel,pressure,brace,specialists,lift:liftTrial,dense:param.has('dense'),student:!!(!platform&&(crowd||param.has('student')||specialists)&&!param.has('full')),
  attention:param.has('attention'),footing:param.has('footing'),variety:param.has('variety'),base:new URL('./lab/',url).href});
})().catch(e=>error(String(e)));
}
function resize(){
  if(filming&&param.has('cine'))view.resize(param.has('proof')?832:1920,param.has('proof')?390:900,1);
  else if(filming)view.resize(param.has('hd')?1440:1152,param.has('hd')?810:648,1);
  else if(probe){const w=Number(param.get('width')??1280);view.resize(w,Math.round(w*9/16),1)}
  else view.resize(innerWidth,innerHeight,Math.min(devicePixelRatio,1.6,Math.sqrt(2100000/(innerWidth*innerHeight))));
  if(!overlay.hidden){overlay.width=stage.width;overlay.height=stage.height}
}
function watching(value:boolean){
  const w=view.watch;
  if(value&&mode!=='track')choose('track');
  if(w.enabled!==value)view.watchSteps(value);
  const a=document.getElementById('watch'),b=document.getElementById('pairOnly');
  if(a)a.setAttribute('aria-pressed',String(value));
  if(b){b.hidden=!value;b.setAttribute('aria-pressed',String(w.isolate))}
  if(value)url.searchParams.set('watch',w.isolate?'pair':'steps');else url.searchParams.delete('watch');
}
function shareDraw(){
  if(!hunt||filming)return;
  param.set('view',mode);
  if(mode==='close'&&subject>=0)param.set('who',String(subject));else param.delete('who');
  history.replaceState(null,'',url);
  if(window.parent!==window)window.parent.postMessage('pack-draw',location.origin);
}
function choose(v:View,who=Number(param.get('who')??(surge||clutch?5:ramp?(binding.climber??0):recording&&!param.has('edge')?8:-1))){
  if(view.watch.enabled)watching(false);
  subject=v==='close' && Number.isInteger(who)&&who>=0&&who<binding.rigs.length?who:-1;
  mode=v;view.set(v,subject);
  shareDraw();
  if(ramp&&mode==='close'){
    const [pan,tilt,zoom]=climbLens(activeGroup&&param.has('focus')?'cutaway':pileTrial?.key??ramp);
    view.orbit(Number(param.get('pan')??pan),Number(param.get('tilt')??tilt));
    view.zoom(Number(param.get('zoom')??zoom));
  }
  for(const b of document.querySelectorAll<HTMLButtonElement>('button[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===mode));
}
async function start(frame:Frame){
  current=prev=frame;
  const fitted=binding.rigs.length;
  if(allCast||ambush!==undefined){
    stage.setAttribute('aria-label','All '+fitted+' zombies hunting the survivor in the freight yard');
    $('reach').nextSibling!.textContent='/'+fitted+' reached';
  }
  $('status').textContent='Fitting '+fitted+' bodies…';
  document.querySelector('progress')!.max=fitted+(crowd?binding.templates:0);
  view=await buildView(stage,binding,n=>{
    document.querySelector('progress')!.value=n;
    $('status').textContent=n<=fitted?'Fitting bodies · '+n+' / '+fitted:'Preparing crowd · '+(n-fitted)+' / '+binding.templates;
  },seed);
  if(hunt&&!filming){
    packHud=huntView(binding,stage,hunt,view.screenPoint,i=>choose('close',i),()=>{
      preserveHunt(param);
      void restart(seed);
    },!param.has('untagged'),on=>{
      if(on)param.delete('untagged');else param.set('untagged','1');
      shareDraw();
    },()=>seed,ambush);
  }
  drawTiers=brainView(binding,view);
  if(waves)drawPack=packView(binding,view);
  if(crowd)drawSwarm=swarmView(binding,view);
  resize();choose(modes.find(m=>m===param.get('view'))??(recording||ramp?'close':'track'));
  if(recording&&mode==='close'){
    const edge=param.has('edge');
    view.orbit(edge?.11:.41,edge?.02:-.125);view.zoom(edge?.42:1.18);
    view.seek({phase:0,swing:0,heading:Math.PI});
  }else if(!ramp||mode!=='close'){
    view.orbit(Number(param.get('pan')),Number(param.get('tilt')));view.zoom(Number(param.get('zoom')??1));
  }
  if(crowd&&param.has('watch')){
    view.watch.isolate=param.get('watch')==='pair';watching(true);
  }
  view.draw(prev,current,0,0);paint();
  $('load').hidden=true;
  if(filming){await film();return}
  window.addEventListener('resize',resize);controls();experiments();requestAnimationFrame(animate);
}
function controls(){
  const inspect=(index:number)=>{
    const item=recent[index];
    if(!item)return;
    scrub.value=String(index);
    inspecting=item.frame;
    $('back').textContent='−'+(current.t-inspecting.t).toFixed(2)+'s';
    view.seek(item.stride);
  };
  const play=()=>{
    paused=!paused; $('pause').innerHTML=paused?'<svg viewBox="0 0 20 20"><path d="M4 2v16l14-8z"/></svg>':'<svg viewBox="0 0 20 20"><path d="M4 3h4v14H4zm8 0h4v14h-4z"/></svg>';
    $('pause').setAttribute('aria-label',paused?'Play':'Pause');
    $('review').hidden=!paused;
    if(paused){
      scrub.max=String(Math.max(0,(recorded??recent).length-1));scrub.value=recorded?String(Math.round(playhead*50)):scrub.max;
      $('back').textContent='Paused';
      packHud?.review?.open(recent,inspect);
    }else{
      packHud?.review?.close();
      if(inspecting){view.seek(recent.at(-1)?.stride);inspecting=null}
    }
  };
  $('pause').onclick=play;
  $('live').onclick=play;
  scrub.oninput=()=>{
    if(recorded){
      playhead=Number(scrub.value)/50;trail.length=0;view.seek();
      $('back').textContent=playhead.toFixed(2)+'s';return;
    }
    inspect(Number(scrub.value));
    packHud?.review?.scrub(Number(scrub.value));
  };
  $('rate').onclick=()=>{rate=rate===1?.5:rate===.5?.25:1;$('rate').textContent=rate+'×'};
  $('new').onclick=()=>recording?location.assign('horde.html?platform'+(liftTrial?'&lift':'')+'&seed='+((seed+1)>>>0)):restart((seed+1)>>>0);
  $('log').innerHTML='<p id="numbers"></p><p>Click a zombie to follow<br>Drag to orbit · Scroll to zoom<br>1–4 cameras · Space to review<br>WASD steers · Shift runs<br>Release to resume autopilot<br>H hides controls</p><p>Starting positions</p><div class="scenario"><button id="grouped">Grouped</button> <button id="scatter">Scattered</button></div><button id="again">Replay seed</button> <a href="./">Solo lab ↗</a>';
  if(!ramp&&!siege)$('log').insertAdjacentHTML('beforeend',platform?
    '<p><a href="horde.html?platform&seed='+seed+(liftTrial?'&lift':brace?'&brace':pressure?'&pressure':'')+(raw?'':'&raw')+'">'+(raw?'Learned':'Baseline')+' ↗</a></p>':'<a href="horde.html?platform&lift&seed=22133">Platform ↗</a>');
  $('log').insertAdjacentHTML('beforeend','<div id="links"></div>');
  if(crowd){
    $('scatter').parentElement!.previousElementSibling!.remove();
    $('scatter').parentElement!.hidden=true;
    $('numbers').nextElementSibling!.innerHTML='Click a physical zombie to follow<br>Drag to orbit · Scroll to zoom<br>1–4 views · Space pauses<br>WASD steers · Shift runs<br>P shows left and right approaches ≥30°'+(swarm?'<br>F shows local sightings and reports':'')+(waves?'<br>V shows paths, pressure rings and linked shoves':'')+(strain?'<br>Signal changes local influence · R repeats this start<br>Links count follow-on shoves · Best is the longest sequence':'');
  }
  for(const [id,key] of [['parry','KeyQ'],['shove','KeyE']])$(id).onpointerdown=()=>{if(fight)tapped.add(key)};
  $('again').onclick=()=>restart(seed);
  $('grouped').onclick=()=>{scatter=false;restart(seed)};
  $('scatter').onclick=()=>{scatter=true;restart(seed)};
  layout();
  $('info').onclick=()=>{$('log').hidden=!$('log').hidden;$('info').setAttribute('aria-expanded',String(!$('log').hidden))};
  for(const b of document.querySelectorAll<HTMLButtonElement>('button[data-view]'))b.onclick=()=>choose(b.dataset.view as View);
  window.onkeydown=e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.repeat)return;
    if((e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement)&&e.code!=='Escape')return;
    if(e.code==='Space'){e.preventDefault();play()}
    if(e.code==='KeyH')$('hud').hidden=!$('hud').hidden;
    if(hunt&&e.code==='KeyU'){
      if(e.shiftKey&&!crowd)packHud?.vary();
      else $('reshuffle').click();
    }
    if(hunt&&e.code==='KeyY')$('tags').click();
    if(hunt&&e.code==='KeyO')$('relay').click();
    if(hunt&&e.code==='KeyZ')document.getElementById('surges')?.click();
    if(e.code==='KeyN')$('new').click();
    if(e.code==='KeyR')$('again').click();
    if(e.code==='KeyI')$('info').click();
    if(e.code==='KeyF')document.getElementById('signals')?.click();
    if(e.code==='KeyV')document.getElementById('pulse')?.click();
    if(e.code==='KeyL')document.getElementById(hunt?'cover-toggle':'trialLoop')?.click();
    if(e.code==='KeyP')document.getElementById('paths')?.click();
    if(e.code==='KeyB')document.getElementById('neural')?.click();
    if(e.code==='KeyJ')document.getElementById(siege?'inspectFeet':'watch')?.click();
    if(e.code==='KeyT')$('rate').click();
    if(e.code==='KeyM')document.getElementById('packCard')?.click();
    if(e.code==='KeyG')document.getElementById('pushThrough')?.click();
    if(e.code==='KeyC')choose(modes[(modes.indexOf(mode)+1)%4]);
    if(/^Digit[1-4]$/.test(e.code))choose(modes[Number(e.key)-1]);
    if(fight&&(e.code==='KeyQ'||e.code==='KeyE'))tapped.add(e.code);
    keys.add(e.code);
  };
  window.onkeyup=e=>keys.delete(e.code);
  window.onblur=()=>{keys.clear();tapped.clear()};
  let x=0,y=0,drag=0;
  stage.onpointerdown=e=>{drag=0;x=e.clientX;y=e.clientY;stage.setPointerCapture(e.pointerId)};
  stage.onpointerup=e=>{
    if(drag>5)return;
    const pick=view.pick(e.clientX/innerWidth,e.clientY/innerHeight);
    if(pick>=0)choose('close',pick);else if(mode==='close')choose('track');
  };
  stage.onpointermove=e=>{
    if(!stage.hasPointerCapture(e.pointerId))return;
    drag+=Math.hypot(x-e.clientX,y-e.clientY);
    if(mode==='wide'||mode==='eyes')choose('track');
    view.orbit((x-e.clientX)*.006,(e.clientY-y)*.006);x=e.clientX;y=e.clientY;
  };
  stage.onwheel=e=>{e.preventDefault();if(mode!=='eyes')view.zoom(Math.exp(e.deltaY*.0012))};
}
function layout(){
  $('grouped').setAttribute('aria-pressed',String(!scatter));
  $('scatter').setAttribute('aria-pressed',String(scatter));
}
function packSelector(){
    const selector=document.createElement('select');
    selector.id='strain';selector.setAttribute('aria-label','Crowd behaviour');
    selector.title='Change the learned behaviour and replay the same seed';
    if(siege)selector.add(new Option('Direct','direct',false,directTrial));
    else if(!waves)selector.add(new Option(swarm?'Even start':'Direct chase','',true,true));
    selector.add(new Option('Packs','packs',false,(waves||siege&&!directTrial)&&!strain));
    for(const key of ['mix','fever','draw',...strains] as const){
      const ready=readyStrain(key);
      const option=new Option(names[key]+(ready?'':' · training'),key,false,key===strain);
      option.disabled=!ready;selector.add(option);
    }
    const archive=document.createElement('optgroup');
    archive.label='Evolved packs · '+cells.length;
    for(const {id,links} of cells){
      const option=new Option(names[id],id,false,id===strain);
      option.title=links+' linked shove'+(links===1?'':'s')+' in 12 selection trials';
      archive.append(option);
    }
    selector.append(archive);
    return selector;
}
function experiments(){
  const select=$('experiment') as HTMLSelectElement;
  const options=[
    ['Pack hunt','horde.html?'+yardHunt],
    ['Ambush','horde.html?'+ambushHunt],
    ['Full cast hunt','horde.html?'+fullHunt],
    ['District hunt','horde.html?'+districtHunt],
    ['Horde','horde.html?seed=7'],
    ['Full chase','horde.html?fight&defend&attention&footing&variety&student&seed=972&view=close'],
    ['Contact','horde.html?fight&seed=8&view=close'],
    ['Footing','horde.html?footing&seed=1019&view=close'],
    ['Platform','horde.html?platform&lift&seed=22133&view=close&who=8&pan=.41&tilt=-.125&zoom=1.05'],
    ['Pile-up','horde.html?platform&siege&brace&dense&rigs=23&seed=4471590&strain=stampede&view=track&pan=.22&tilt=.53&zoom=.95&loop&loads'],
    ['Teen step','horde.html?platform&siege&rigs=23&mixed&dense&brace&seed=20197917&strain=tangle&view=track&pan=.35&tilt=.53&zoom=.85&clutch&rise&loads&loop'],
    ['Weight transfer','horde.html?platform&siege&rigs=23&mixed&dense&brace&seed=20197917&strain=tangle&view=track&pan=-.18&look=-.68,0&tilt=.017&zoom=.53&clutch&transfer&loads&supports&loop'],
    ['Hand catch','horde.html?platform&siege&rigs=23&mixed&dense&brace&seed=20197917&strain=tangle&view=track&pan=-1.61&look=-.65,.25&tilt=.13&zoom=.49&clutch&catchHand&loads&supports&loop'],
    ['Teen sprint','horde.html?platform&siege&surge&field&drive&pace&rigs=23&seed=9296743&strain=cell66&view=track&look=-4.60,0&pan=-.24&tilt=.58&zoom=.911&loads&loop'],
    ['Steer through','horde.html?platform&siege&surge&field&drive&pace&style=steer&rigs=23&seed=31274193&strain=cell42&view=close&who=5&pan=-.39&tilt=.55&zoom=1.15&loads&loop'],
    ['Tuck through','horde.html?platform&siege&surge&field&drive&pace&style=tuck&rigs=23&seed=31213645&strain=cell42&view=close&who=5&pan=-.46&tilt=.76&zoom=1.22&loads&loop'],
    ['Live climb','horde.html?ramp=live'],['Body ramp','horde.html?ramp=hands'],['Uneven slope','horde.html?ramp=bank'],
    ['Crowd','horde.html?crowd=1000&seed=7&view=track&forward&travel&handoff&footing&fight&defend&attention&specialists'],
    ['Packs','horde.html?crowd=6000&near=23&seed=7&swarm&waves&view=wide&zoom=.93&handoff&forward&travel&fight&defend&attention&footing&specialists'],
    ['Wild','horde.html?crowd=1000&near=23&seed=7&swarm&waves&strain='+(readyStrain('mix')?'mix':'vortex')+'&view=track&zoom=1.65&tilt=.46&travel&fight&defend&attention&footing&specialists'],
    ['Swarm','horde.html?crowd=6000&near=23&seed=7&swarm&uniform&signals&view=wide&zoom=.88&handoff&forward&travel&fight&defend&attention&footing&specialists'],
    ['Solo lab','./']
  ];
  for(const [name,href] of options)select.add(new Option(name,href,false,modeLabel.startsWith(name)));
  select.onchange=()=>location.assign(select.value);
  const variants=$('variants');
  const add=(label:string,query:string,current:boolean)=>{
    const link=document.createElement('a');link.textContent=label;
    link.href='horde.html?'+query;
    if(query.includes('seed=')){
      const refresh=()=>{
        const q=new URLSearchParams(query);
        preserveHunt(q);
        q.set('seed',String(seed));
        if(strain&&q.has('strain')&&gain!==1)q.set('gain',String(gain));
        if(ramp){
          q.set('view',mode);
          if(mode==='close'&&(!activeGroup||q.has('focus')===param.has('focus')))for(const [key,value] of Object.entries(view.deckLens))q.set(key,String(+value.toFixed(5)));
        }
        link.href='horde.html?'+q;
      };
      refresh();link.onclick=refresh;link.oncontextmenu=refresh;
    }
    if(current)link.setAttribute('aria-current','page');
    variants.appendChild(link);
    return link;
  };
  if(ramp){
    const f=fixtures[ramp];
    variants.hidden=false;
    const cm=Math.round(f.height*100);
    stage.setAttribute('aria-label',activeGroup?'Teenager climbing in a group of eleven active zombies':bank?'Teenager climbing a broken incline':(pileTrial?'Teenager':'Live climb')+' on a '+cm+' cm box with '+(binding.rigs.length-1)+' passive bodies');
    if(pileTrial||bank||activeGroup){
      const picker=document.createElement('select');
      picker.id='course';picker.setAttribute('aria-label','Choose a teenager climb');
      variants.appendChild(picker);
      for(const entry of climbRuns){
        const here=entry.key===(pileTrial?.key??ramp);
        const a=add(entry.label,'ramp='+entry.key,here);
        a.className='course-link';
        picker.add(new Option(entry.label,a.href,false,here));
      }
      picker.onchange=()=>location.assign(picker.value);
      if(pileTrial){
        const trained=pileTrial.key===ramp;
        add(trained?'Original gait':'Trained gait','ramp='+(trained?pileTrial.control:pileTrial.key)+'&seed='+seed+(bare?'&bare':''),false);
      }
    }else{
      // The older controls remain available for archived links.
      for(const [k,title] of [['wide','Five bodies'],['low','Three bodies'],['high','60 cm · Before'],['climb','60 cm · Trained'],['hands','Teen']]){
        if(!fixtures[k])continue;
        const paired=[k,ramp].every(s=>s==='climb'||s==='high');
        add(title,'ramp='+k+(paired?'&seed='+seed:'')+(bare?'&bare':''),k===ramp);
      }
    }
    const focus=activeGroup&&param.has('focus');
    if(activeGroup)add(focus?'Show all 11':'Show supports','ramp='+ramp+'&seed='+seed+(bare?'&bare':'')+(focus?'':'&focus'),false);
    const toggle=activeGroup?(bare?'Trained gait':'Original gait'):bank?(bare?'Enable trained arms':'Disable trained arms'):(bare?'Restore pile':'Remove pile');
    add(toggle,'ramp='+ramp+'&seed='+seed+(bare?'':'&bare')+(focus?'&focus':''),false);
    if(!bank&&!pileTrial&&!activeGroup)add('2.90 m ledge','platform&lift&view=close&who=8&pan=.41&tilt=-.125&zoom=1.05',false);
    $('numbers').nextElementSibling!.innerHTML=(activeGroup?'Teenager · '+(bare?'Original gait':'Trained gait')+'<br>11 active walkers · '+f.height.toFixed(2)+' m ledge':bank?'Teenager · '+(bare?'base arm control':'trained arm control'):(pileTrial?(pileTrial.key===ramp?'Teenager · Trained':'Teenager · Original'):'One active walker')+' · '+(bare?'bare box':f.layout.length+' unpowered bodies'))+
      '<br>Space pauses for review<br>Drag to orbit · Scroll to zoom<br>R repeats · N varies the start';
    $('scatter').parentElement!.previousElementSibling!.remove();
    $('scatter').parentElement!.hidden=true;
    $('new').title=activeGroup?'Change the whole group start (N)':'Vary the approach (N)';
    const reset=document.createElement('button');
    reset.textContent='Original start';reset.onclick=()=>restart(f.seed);$('links').appendChild(reset);
  }else if(siege){
    variants.hidden=false;
    stage.setAttribute('aria-label',teamName+' pack attempting the 2.90 metre platform');
    const selector=packSelector();variants.append(selector);
    const query=()=>{
      const q=new URL(location.href);
      q.searchParams.set('seed',String(seed));q.searchParams.set('view',mode);
      if(scatter)q.searchParams.set('scatter','');else q.searchParams.delete('scatter');
      return q;
    };
    selector.onchange=()=>{
      const q=query(),s=q.searchParams;
      s.delete('direct');s.delete('strain');
      if(selector.value==='direct')s.set('direct','');
      else if(readStrain(selector.value))s.set('strain',selector.value);
      location.assign(q.href);
    };
    variants.classList.add('siege');
    const option=(title:string,labels:string[],value:number,apply:(q:URLSearchParams,i:number)=>void)=>{
      const sel=document.createElement('select');
      sel.title=title;sel.setAttribute('aria-label',title);
      labels.forEach((name,i)=>sel.add(new Option(name,String(i),false,i===value)));
      sel.onchange=()=>{
        const q=query();apply(q.searchParams,sel.selectedIndex);location.assign(q.href);
      };
      variants.append(sel);
    };
    option('Starting formation',['Open','Packed','Run-up','Wide','Clustered'],scatter?3:press?4:field?2:param.has('dense')?1:0,(s,i)=>{
      for(const k of ['field','dense','scatter','press'])s.delete(k);
      if(i)s.set(['','dense','field','scatter','press'][i],'');
      s.delete('look');
    });
    option('Powered bodies',['11 bodies','23 bodies','23 · 5 crawlers','47 · 9 crawlers'],rigs===47?3:mixed?2:rigs===23?1:0,(s,i)=>{
      s.set('rigs',i===3?'47':i?'23':'11');if(i===2)s.set('mixed','');else s.delete('mixed');
    });
    option('Locomotion policy',['Lift','Brace','Original','Brace + feet'],senseFeet?3:raw?2:brace?1:0,(s,i)=>{
      for(const k of ['lift','brace','raw','pressure','senseFeet'])s.delete(k);
      if(i)s.set(i===2?'raw':'brace','');
      if(i===3)s.set('senseFeet','');
      if(i===0||i===2){s.delete('carry');s.delete('catchHand');s.delete('replant')}
    });
    const toggle=(id:string,label:string,title:string,get:()=>boolean,set:(v:boolean)=>void,key:string)=>{
      const button=document.createElement('button');
      button.id=id;button.title=title;button.textContent=label;
      const paint=()=>button.setAttribute('aria-pressed',String(get()));
      button.onclick=()=>{
        set(!get());
        if(get())url.searchParams.set(key,'');else url.searchParams.delete(key);
        history.replaceState(null,'',url.href);paint();button.blur();
      };
      paint();variants.append(button);
    };
    const ink=()=>{
      overlay.hidden=!(loadsVisible||siege||clutch||isolatedFeet);
      if(!overlay.hidden){overlay.width=stage.width;overlay.height=stage.height}
    };
    if(surge)option('Teenager running policy',['Stride','Shoulders','Sprint','Tuck through','Flow','Steer'],profile==='steer'?5:profile==='tuck'?3:profile==='flow'?4:pace?2:drive?1:0,(s,i)=>{
      s.delete('drive');s.delete('pace');s.delete('style');
      if(i>0)s.set('drive','');if(i>=2)s.set('pace','');
      if(i>=3)s.set('style',i===5?'steer':i===3?'tuck':'flow');
    });
    else option('Teenager climbing policy',['Normal','Teen step','High reach','Transfer','Group lift','Hand catch','Regain footing'],replant?6:catchHand?5:carry?4:transfer?3:rise?2:clutch?1:0,(s,i)=>{
      for(const k of ['clutch','rise','transfer','carry','catchHand','replant'])s.delete(k);
      if(i>0)s.set('clutch','');
      if(i===2)s.set('rise','');
      if(i===3)s.set('transfer','');
      if(i>=4){s.set(i===6?'replant':i===5?'catchHand':'carry','');s.delete('raw');s.delete('lift');s.set('brace','')}
    });
    toggle('pulse',surge?'Impacts':'Loads','Trace measured impacts or support contacts (V)',()=>loadsVisible,v=>{loadsVisible=v;ink()},'loads');
    if(!surge){
      view.inspectFeet(isolatedFeet);
      toggle('inspectFeet','Cutaway','Once the teenager plants a foot, show him and the bodies supporting his steps and hands (J)',
        ()=>isolatedFeet,v=>{isolatedFeet=v;view.inspectFeet(v);ink()},'supports');
    }
    toggle('trialLoop','Loop','Repeat this start after '+(surge?10:15)+' seconds (L)',()=>looping,v=>{looping=v},'loop');
    ink();
    {
      const button=document.createElement('button');
      button.id='pushThrough';
      const paint=()=>{
        button.textContent=sprintOn?'Surge on · G':'Surge off · G';
        button.setAttribute('aria-pressed',String(sprintOn));
      };
      button.title='G toggles the sprint. With it off, hold Shift for a burst. Press R for the same start.';
      button.onclick=()=>{
        sprintOn=!sprintOn;
        if(reserve){
          meter=true;url.searchParams.set('meter','');
          if(sprintOn)url.searchParams.set('burst','');else url.searchParams.delete('burst');
        }else if(sprintOn)url.searchParams.delete('walk');else url.searchParams.set('walk','');
        history.replaceState(null,'',url.href);paint();button.blur();
      };
      paint();variants.prepend(button);
    }
    const change=document.createElement('button');
    change.textContent=surge?'Pile-up':'Run-up';
    change.title=surge?'Start him inside the pack':'Start the teenager behind the pack with room to sprint';
    change.onclick=()=>{
      const q=query(),s=q.searchParams;
      s.delete('who');s.delete('burst');s.delete('meter');s.delete('walk');s.delete('look');s.set('siege','');s.delete('scatter');
      if(surge){
        s.delete('surge');s.set('view','track');s.delete('pan');s.set('tilt','.21');s.set('zoom','1.05');
      }else{
        s.set('surge','');s.set('drive','');s.set('pace','');s.delete('supports');s.set('view','close');s.set('tilt','.33');s.set('zoom','1.18');s.set('pan','.23');
      }
      location.assign(q.href);
    };
    variants.append(change);
    let resume=false;
    const condition=(surge||profile==='flow'&&transfer)?'runner':raw?'raw23':!brace?'lift23':senseFeet?mixed?'grounding23':'footing23':mixed?'mixed23':'brace23';
    packCard(variants,condition,directTrial?'direct':strain??'packs',show=>{
      if(show){resume=!paused;keys.clear();tapped.clear();if(resume)$('pause').click()}
      else if(resume&&paused)$('pause').click();
    });
    $('numbers').nextElementSibling!.innerHTML='Hold Shift to sprint · G latches effort · R repeats<br>'+'M compares 28 packs on 23 bodies<br>V toggles contacts · L toggles repeats<br>All rigs have powered joints<br>Same 2.90 m vertical face<br>Lift requires measured support<br>Change pack to compare this start<br>R repeats · N samples another';
  }else if(platform){
    $('stage').setAttribute('aria-label',recording?'Recorded trial on a 2.90 metre platform':'Live trial on a 2.90 metre platform');
    variants.hidden=false;
    add('Live','platform'+(pressure?'':'&seed='+seed)+'&view=close&who=8&pan=.41&tilt=-.125&zoom=1.05'+(liftTrial||pressure?'&lift':''),!recording&&!raw&&!pressure);
    add('Pile-up','platform&siege&seed='+seed+'&strain=draw',false);
    add('First hit','platform&replay',recording&&!liftTrial&&!param.has('edge'));
    add('Team lift','platform&replay&lift',recording&&liftTrial&&!param.has('edge'));
    add('Ledge','platform&replay&edge'+(liftTrial?'&lift':''),recording&&param.has('edge'));
    add('Pressure','platform&pressure&view=close&who=8&pan=-2.3&tilt=.10&zoom=.88',pressure&&!brace&&!raw);
    add('Brace','platform&brace&view=close&who=8&pan=-2.02&tilt=.63&zoom=.75',brace&&!raw);
    add('Body ramp','ramp=hands',false);
    $('numbers').nextElementSibling!.innerHTML=(recording?'Recorded simulation · 50 Hz<br>Space to pause and scrub<br>R plays from the start<br>N opens a new live trial':'Stationary player · 2.90 m<br>R repeats · N changes seed')+'<br>Click to follow · Drag to orbit';
    if(recording){
      $('scatter').parentElement!.previousElementSibling!.remove();
      $('scatter').parentElement!.hidden=true;
      $('new').title='Start a new live trial (N)';
    }
  }
  if(crowd){
    variants.hidden=false;
    const extras=['fight','attention','footing','full','travel','defend','brains','specialists','swarm','direct','signals','paths','pulse','waves','uniform','compact'].filter(x=>param.has(x)).map(x=>'&'+x).join('')+'&near='+near+(strain?'&strain='+strain:'')+
      (hunt?'&hunt='+hunt.mix+'&shuffle='+hunt.shuffle+(hunt.quiet?'&quiet':'')+(hunt.sight?'&sight':'')+(hunt.rhythm?'&surges':''):'');
    const change=new URL(location.href);
    change.searchParams.delete(swarm?'swarm':'direct');
    change.searchParams.set(swarm?'direct':'swarm','');
    change.searchParams.delete('signals');
    change.searchParams.delete('hunt');change.searchParams.delete('shuffle');change.searchParams.delete('quiet');change.searchParams.delete('sight');change.searchParams.delete('surges');
    change.searchParams.delete('strain');change.searchParams.delete('gain');change.searchParams.delete('pulse');
    const nextMode=document.createElement('a');
    nextMode.href=change.href;nextMode.textContent=swarm?'Direct chase':'Swarm';
    nextMode.title=swarm?'Compare the original chase from this start':'Try shared sightings and learned flanks';
    nextMode.onclick=()=>{
      change.searchParams.set('seed',String(seed));change.searchParams.set('view',mode);
      if(showArcs)change.searchParams.set('paths','');else change.searchParams.delete('paths');
      nextMode.href=change.href;
    };
    $('tiers').insertAdjacentHTML('afterend','<div id="sight" hidden></div>');
    const overlayButton=(id:string,label:string,title:string)=>{
      const button=document.createElement('button');
      button.id=id;button.textContent=label;button.title=title;
      button.setAttribute('aria-pressed','false');
      button.onclick=()=>{
        showSignals=id==='signals'&&!showSignals;
        showArcs=id==='paths'&&!showArcs;
        showTrails=id==='pulse'&&!showTrails;
        if(showSignals||showArcs||showTrails){
          if(view.mass)view.mass.inspection.on=false;
          $('neural').setAttribute('aria-pressed','false');
          overlay.width=stage.width;overlay.height=stage.height;
        }
        if(waves)$('pulse').setAttribute('aria-pressed',String(showTrails));
        overlay.hidden=!(showSignals||showArcs||showTrails);$('sight').hidden=overlay.hidden;
        if(swarm)$('signals').setAttribute('aria-pressed',String(showSignals));
        $('paths').setAttribute('aria-pressed',String(showArcs));
      };
      variants.appendChild(button);
    };
    const selector=packSelector();
    if(hunt)selector.add(new Option('District hunt','hunt',true,true),0);
    selector.onchange=()=>{
      const target=new URL(location.href),q=target.searchParams;
      if(selector.value!=='hunt')for(const k of ['hunt','shuffle','quiet','sight','surges'])q.delete(k);
      q.delete('uniform');q.delete('direct');q.set('swarm','');q.set('waves','');
      q.set('seed',String(seed));q.set('view',mode);
      if(readStrain(selector.value))q.set('strain',selector.value);
      else {q.delete('strain');q.delete('gain')}
      for(const [name,on] of [['signals',showSignals],['paths',showArcs],['pulse',showTrails]] as const){
        if(on)q.set(name,'');else q.delete(name);
      }
      location.assign(target.href);
    };
    variants.prepend(selector);
    if(strain){
      const line=document.createElement('label'),slider=document.createElement('input'),display=document.createElement('output');
      line.id='packGain';slider.type='range';slider.min='0';slider.max='150';slider.step='5';
      slider.value=String(Math.round(gain*100));slider.setAttribute('aria-label','Neighbour signal');
      line.title='Amplify local calls or set to zero to silence them. Sight, hearing and collisions stay active.';
      const changeGain=()=>{
        gain=Number(slider.value)/100;display.textContent=slider.value+'%';
        slider.setAttribute('aria-valuetext',display.textContent);
      };
      slider.oninput=changeGain;changeGain();
      slider.onpointerup=()=>slider.blur();
      slider.onchange=()=>{
        const loc=new URL(location.href);
        if(gain===1)loc.searchParams.delete('gain');else loc.searchParams.set('gain',String(gain));
        history.replaceState(null,'',loc);
        for(const a of document.querySelectorAll<HTMLAnchorElement>('#scale a,#variants a')){
          const href=new URL(a.href);if(!href.searchParams.has('strain'))continue;
          if(gain===1)href.searchParams.delete('gain');else href.searchParams.set('gain',String(gain));
          a.href=href.href;
        }
      };
      line.append('Signal',slider,display);selector.after(line);
    }
    if(waves)overlayButton('pulse','Trails','Measured paths, bursts, contacts and linked shoves (V)');
    if(swarm)overlayButton('signals','Signals','Sightings and local reports (F)');
    overlayButton('paths','Arcs','Recent movement at least 30 degrees to either side (P)');
    if(swarm){
      const other=new URL(location.href);
      other.searchParams.delete('strain');other.searchParams.delete('gain');other.searchParams.delete('pulse');
      other.searchParams.delete(waves?'waves':'uniform');
      other.searchParams.set(waves?'uniform':'waves','');
      other.searchParams.delete('compact');
      const layout=document.createElement('a');
      layout.href=other.href;layout.textContent=waves?'Even start':'Packs';
      layout.title=waves?'Compare the old ring in the original yard':'Irregular groups and scattered runners';
      layout.onclick=()=>{
        preserveHunt(other.searchParams);
        other.searchParams.set('view',mode);other.searchParams.set('seed',String(seed));layout.href=other.href;
      };
      variants.appendChild(layout);
    }
    variants.appendChild(nextMode);
    add('Fixed '+near,'crowd='+crowd+'&seed='+seed+'&view=track'+extras,!handoff).id='fixed-pool';
    add('Proximity','crowd='+crowd+'&seed='+seed+'&view=eyes&handoff&forward'+extras,handoff).id='dynamic-pool';
    const watch=document.createElement('button'),pair=document.createElement('button');
    watch.id='watch';watch.textContent='Step cam';watch.title='Follow live step-overs (J)';
    pair.id='pairOnly';pair.textContent='Isolate';pair.title='Show only the walker and the body underfoot';
    watch.onclick=()=>watching(!view.watch.enabled);
    pair.onclick=()=>{view.watch.isolate=!view.watch.isolate;watching(true)};
    variants.append(watch,pair);
    watching(view.watch.enabled);
    const budget=document.createElement('div');
    budget.id='budget';budget.textContent='Physics slots';
    for(const n of physicalBudgets){
      if(physicalBudget(crowd,n)!==n)continue;
      const a=document.createElement('a');
      const refresh=()=>{
        const u=new URL(url);
        preserveHunt(u.searchParams);
        u.searchParams.set('seed',String(seed));
        u.searchParams.set('near',String(n));u.searchParams.set('view',mode);
        a.href=u.href;
      };
      refresh();a.onclick=refresh;
      a.title='Run '+n+' physical zombies and '+(crowd-n)+' crowd walkers';
      a.textContent=String(n);
      if(near===n)a.setAttribute('aria-current','page');
      budget.appendChild(a);
    }
    $('numbers').after(budget);
  }
  const enable=(label:string,key:string)=>{
    const a=document.createElement('a');
    const target=()=>{
      const u=new URL(url);u.searchParams.has(key)?u.searchParams.delete(key):u.searchParams.set(key,'1');
      u.searchParams.set('view',mode);
      if(key==='fight'&&!u.searchParams.has(key))u.searchParams.delete('defend');
      if(key==='student'&&!u.searchParams.has(key))u.searchParams.delete('specialists');
      if(key==='specialists'&&!crowd)u.searchParams.set('student','1');
      return u.href;
    };
    a.textContent=label+(param.has(key)?' on':' off');a.href=target();
    a.onclick=()=>{a.href=target()};
    $('links').appendChild(a);
  };
  if(!platform)enable('Contact','fight');
  if(fight)enable('Auto defence','defend');
  if(!crowd&&!platform){
    enable('Head control','attention');enable('Footing','footing');enable('Compact nets','student');enable('Vary strength','variety');
  }
  if(crowd){enable('Learned turns','travel');enable('Full nets','full');enable('Head control','attention');enable('Footing','footing')}
  if(!platform&&(crowd||param.has('student')||specialists))enable('Specialists','specialists');
  if(!platform){
    const show=document.createElement('button');
    show.id='neural';show.title='Show network tiers and distances (B)';show.textContent='Brains';
    const toggle=(value:boolean)=>{
      showSignals=showArcs=showTrails=false;
      if(waves)$('pulse').setAttribute('aria-pressed','false');
      if(crowd){$('sight').hidden=true;$('paths').setAttribute('aria-pressed','false')}
      if(swarm)$('signals').setAttribute('aria-pressed','false');
      show.setAttribute('aria-pressed',String(value));
      if(view.mass)view.mass.inspection.on=value;
      overlay.hidden=!value;
      if(value){overlay.width=stage.width;overlay.height=stage.height}
      $('tiers').hidden=!(crowd||value);
    };
    (crowd?variants:$('links')).appendChild(show);
    show.onclick=()=>toggle(showSignals||showArcs||showTrails||!!overlay.hidden);
    toggle(param.has('brains'));
    if(waves&&param.has('pulse'))$('pulse').click();
    else if(crowd&&param.has('paths'))$('paths').click();
    else if(swarm&&param.has('signals'))$('signals').click();
  }
  if(!recording){
    const measureButton=document.createElement('button');
    measureButton.id='measure';measureButton.textContent='Measure 10 seconds';
    const report=document.createElement('p');
    report.id='report';report.setAttribute('role','status');
    $('numbers').after(measureButton,report);
    const cancel=(msg:string)=>{
      timing=undefined;
      measureButton.textContent='Measure 10 seconds';report.textContent=msg;
    };
    measureButton.onclick=()=>{
      if(timing){cancel('');return}
      if(paused||rate!==1){cancel('Use 1× and press Play first');return}
      const generation=epoch,camera=mode;
      measureButton.textContent='Cancel measurement';
      report.textContent='Measuring…';
      let countdown=0;
      const sample=sampleWindow(10,.3,({pixels,all:r})=>{
        cancel('');
        report.innerHTML=[
          '<b>'+r.fps.toFixed(1)+' fps</b> · '+(pixels/1e6).toFixed(2)+' MP',
          '95th frame time '+r.p95.toFixed(1)+' ms',
          (r.sim/r.wall).toFixed(2)+'× simulated time',
          r.stalled+' / '+r.frames+' frames waiting for physics',
          (r.triangles/1e6).toFixed(2)+'M triangles per frame',
          ...(crowd?[Math.round(r.visible)+' crowd models in view']:[]),
          ...(current.student?[r.compact.toFixed(1)+' compact nets on average']:[]),
          ...(r.tick?[
            '<b>Worker '+r.tick.ms.toFixed(2)+' / 20 ms</b>',
            'Motor nets '+r.tick.net.toFixed(2)+' ms',
            'Physics '+r.tick.solve.toFixed(2)+' ms',
            ...(crowd?['Crowd '+r.tick.flow.toFixed(2)+' ms']:[]),
            r.tick.over+' / '+r.tick.ticks+' ticks over budget'
          ]:[])
        ].join('<br>');
      },left=>{if(left!==countdown){countdown=left;report.textContent=left+' s remaining'}});
      timing=(now,view,frame,presented)=>{
        if(epoch!==generation||mode!==camera||rate!==1||paused||document.hidden)cancel('Measurement interrupted');
        else sample(now,view,frame,presented);
      };
    };
    document.addEventListener('visibilitychange',()=>{if(timing&&document.hidden)cancel('Measurement interrupted')});
  }
}
async function restart(s:number){
  if(recorded){
    playhead=0;trail.length=0;view.seek({phase:0,swing:0,heading:Math.PI});
    if(paused)$('pause').click();
    return;
  }
  // A stale in-flight batch must never be displayed after a reset.
  const generation=++epoch;
  seed=s;busy=true;queue=[];elapsed=0;trail.length=0;flowClock.reset();
  url.searchParams.set('seed',String(seed));url.searchParams.set('view',mode);
  if(scatter) url.searchParams.set('scatter','1');else url.searchParams.delete('scatter');
  if(hunt&&!filming)shareDraw();else history.replaceState(null,'',url);
  const [initial]=await receive(0,0,true);
  if(epoch!==generation)return;
  prev=current=initial;busy=false;last=0;trail.length=0;recent.length=0;inspecting=null;
  view.mass?.reset(s);tapped.clear();
  view.seek({phase:0,swing:0,heading:platform?Math.PI:0});
  // seek already makes the camera snap to the new body on the next draw.
  // Keep the orbit and zoom for matched comparisons across launches.
  layout();
  if(paused)$('pause').click();
}
function input():Manual{
  if(platform)return null;
  const x=Number(keys.has('KeyD'))-Number(keys.has('KeyA')),y=Number(keys.has('KeyW'))-Number(keys.has('KeyS'));
  const parry=tapped.has('KeyQ'),shove=tapped.has('KeyE');
  if(!x&&!y)return parry||shove?{vx:0,vy:0,parry,shove,assist:true}:null;
  const c=Math.cos(view.heading),s=Math.sin(view.heading);
  const speed=(keys.has('ShiftLeft')||keys.has('ShiftRight')?4.5:1.6)/Math.hypot(x,y);
  return {vx:speed*(c*x-s*y),vy:speed*(s*x+c*y),parry,shove};
}
function bufferCrowd(){
  return crowd>=3000&&rate===1&&!manual&&(mode==='wide'||mode==='track')&&
    !(import.meta.env.DEV&&param.has('unbuffered'));
}
function requestBatch(buffered:boolean){
  if(busy||queue.length>=(buffered?5:3))return;
  busy=true;tapped.clear();
  const generation=epoch;
  receive(3).then(f=>{
    if(generation!==epoch)return;
    queue.push(...f);
    busy=false;
    // A contact-heavy frame can use almost the whole 20 ms tick. Avoid
    // leaving the worker idle until another display refresh when short
    // on poses. Keep the same high-water mark, and let manual input win.
    if(buffered&&swarm&&bufferCrowd()&&!paused&&!document.hidden&&
      !keys.size&&!tapped.size&&queue.length<5)requestBatch(true);
  });
}
function animate(now:number){
  const dt=Math.min(.075,(now-(last||now))*.001);last=now;
  if(!lastSample||document.hidden){lastSample=now;frames=0}
  if(now-lastSample>=700){fps=1000*frames/(now-lastSample);frames=0;lastSample=now}
  frames++;
  manual=input();
  if(recorded){
    const advance=!paused&&!document.hidden?dt*rate:0;
    playhead+=advance;
    if(playhead>recorded.at(-1)!.t){playhead=6.4;view.seek({phase:0,swing:0,heading:Math.PI});trail.length=0}
    const cursor=playhead*50,index=Math.floor(cursor+1e-7);
    current=recorded[index];
    view.draw(current,recorded[index+1]??current,Math.max(0,cursor-index),advance);
    paint();requestAnimationFrame(animate);return;
  }
  const before=prev.t+elapsed;
  if(looping&&!paused&&!busy&&!timing&&!probe&&current.t>=(surge?10:15)){
    void restart(seed);requestAnimationFrame(animate);return;
  }
  if(ramp&&!paused&&!busy&&!timing&&!probe&&current.t>=(fixtures[ramp].seconds??(pileTrial?11:9))&&!param.has('continuous')){
    void restart(seed);requestAnimationFrame(animate);return;
  }
  if(!paused && !document.hidden){
    // Give dense, autopilot-only shots two extra poses of headroom during
    // pressure spikes. Interactive and first-person views keep the short queue.
    const buffered=bufferCrowd();
    requestBatch(buffered);
    elapsed+=flowClock.advance(dt*rate,queue.length,buffered);
    while(elapsed>=.02 && queue.length){
      elapsed-=.02;prev=current;current=queue.shift()!;
      // A slow display can skip complete solver poses. Keep every pose
      // carrying a hit or a 200 ms paired rush for the pause menu.
      const pair=current.hunt?.surges?.pairs.length&&Math.round(1000*current.t)%200===0;
      if((current.impacts?.length||pair)&&elapsed>=.02&&queue.length){
        recent.push({frame:current,stride:view.stride()});
      }
    }
    elapsed=flowClock.bound(elapsed,buffered);
  }else flowClock.reset();
  if(inspecting)view.draw(inspecting,inspecting,1,0);
  else view.draw(prev,current,elapsed/.02,Math.max(0,prev.t+elapsed-before),undefined,undefined,queue);
  if(!crowd && !paused && recent.at(-1)?.frame!==current){
    recent.push({frame:current,stride:view.stride()});
    while(current.t-recent[0].frame.t>12)recent.shift();
  }
  paint();
  const presented=prev===current?current.t:prev.t+elapsed;
  probe?.(now,view,current,presented);timing?.(now,view,current,presented);requestAnimationFrame(animate);
}
const two=(x:number)=>String(Math.floor(x)).padStart(2,'0');
let nextMap=0,nextReport=0;
function paint(){
  if($('hud').hidden){packHud?.hush();return}
  const f=inspecting??current,t=f.t;
  packHud?.update(f,subject,mode==='eyes',paused||!!inspecting,!overlay.hidden&&(!showTrails||mode==='wide'),mode==='wide');
  $('drive').textContent=paused?'Paused':manual?'Manual':autoDefense?'Auto defence':'Autopilot';
  $('time').textContent=two(t/60)+':'+two(t%60);
  $('reach').textContent=String(f.reached);$('climb').textContent=String(f.climbs);
  $('climb-label').textContent=f.climbs===1?'climb':'climbs';
  const label=(i:number)=>(f.hunt?roleName(f.hunt.roles[i])+' · ':'')+nameOf(binding.rigs[i].id);
  if(!overlay.hidden){
    if(siege){
      tierInk.clearRect(0,0,overlay.width,overlay.height);
      siegeInk(tierInk,view,binding,f,loadsVisible,clutch||isolatedFeet?5:-1,isolatedFeet);
    }else if(showTrails)drawPack?.(tierInk,f);
    else if(showSignals||showArcs)drawSwarm?.(tierInk,f,false,1,showArcs);else drawTiers(tierInk,f);
  }
  if(siege&&f.trial?.stack){
    const a=f.trial.stack;
    const b=f.surge;
    const key=[a.depth,a.peak,a.steps,b?.hits.length,b?.v.toFixed(1),b?.passed,b?.scatter,b?.enabled,a.teenPeak,Math.floor(a.both*50),a.teenBases.length,a.palmBases.length,isolatedFeet,...a.hands.map(v=>'h'+v.base+'-'+v.right),...a.plants.map(v=>v.base+'-'+v.right)].join('/');
    if(key!==tiersKey){
      tiersKey=key;
      $('tiers').innerHTML='<span>Stack '+a.depth+'</span> · peak '+a.peak+'<small>'+a.steps+' foot support'+(a.steps===1?'':'s')+'</small>'+
        (b?'<small>'+(b.enabled?'Sprint':'Walk')+' · '+Math.max(0,b.v).toFixed(1)+' m/s · '+b.hits.length+' hit'+(b.hits.length===1?'':'s')+'</small>':
        clutch||isolatedFeet?'<small>Teen hip rise '+(a.teenPeak*100).toFixed(1)+' cm</small>':'')+
        (a.both>0?'<small>Both loaded '+a.both.toFixed(2)+' s</small>':'')+
        (isolatedFeet?'<small>'+(a.teenBases.length?'Cutaway · '+(1+a.teenBases.length+a.palmBases.length)+' visible':'Awaiting foot load')+'</small>':'')+
        ((isolatedFeet||clutch)&&a.hands.length?'<small>'+a.hands.map(v=>(v.right?'R':'L')+' hand · '+supportName(v.base)).join(' / ')+'</small>':'')+
        ((isolatedFeet||clutch)&&a.plants.length?'<small>'+a.plants.map(v=>(v.right?'R':'L')+' · '+supportName(v.base)).join(' / ')+'</small>':'');
    }
  }else if(!$('tiers').hidden){
    const n=f.student?.active??0,h=handoff?f.handoff?.count:undefined;
    const down=view.mass?.stats.down??0,stepping=view.mass?.flow.steps.active??0;
    const key=n+'-'+h+'-'+down+'-'+stepping;
    if(key!==tiersKey){
      tiersKey=key;
      $('tiers').innerHTML='<span>'+(near-n)+' full</span> · <span>'+n+' compact</span>'+
        (h===undefined?'':'<small>'+h+' offscreen transfer'+(h===1?'':'s')+'</small>')+
        (view.mass?'<small>'+down+' down · '+stepping+' stepping</small>':'');
    }
  }
  $('notice').textContent=paused?'':f.over&&t-f.over.time<2.8?label(f.over.top)+' stepped over '+label(f.over.bottom):subject>=0?label(subject):'';
  if(crowd){
    $('reach').textContent=String(near);$('climb').textContent=fps?String(Math.round(fps)):'–';$('climb-label').textContent='fps';
    const icon=$('player-mark'),j=binding.player*3;
    const at=view.screenPoint(f.pos[j],f.pos[j+1],f.pos[j+2]+2.02);
    icon.hidden=view.watch.active||!(mode==='track'||mode==='wide')||!at.visible;
    if(!icon.hidden){
      icon.style.left=(100*at.x/stage.width)+'%';icon.style.top=(100*at.y/stage.height)+'%';
    }
  }
  if(f.fight){
    const fight=f.fight,event=fight.event;
    $('hp').textContent=Math.ceil(fight.hp)+' HP';
    $('hpbar').style.width=fight.hp+'%';
    $('defense').classList.toggle('busy',fight.ready>0);
    $('parry').classList.toggle('active',fight.guard>0);
    $('shove').classList.toggle('active',fight.push>0);
    if(!paused&&event&&t-event.t<1.3){
      const action={grip:'caught hold',hand:'hand impact',mouth:'mouth impact',parry:'parried',shove:'shoved back'}[event.kind];
      $('notice').textContent=label(event.i)+' · '+action+(event.damage>=.5?' −'+Math.round(event.damage):'');
    }
  }
  if(view.watch.enabled&&view.mass){
    const {walker:i,base:j,active,isolate,drift}=view.watch,{steps,rig}=view.mass.flow;
    $('notice').textContent=active?
      (isolate?'Isolated · ':'')+label(rig[i])+' over '+label(rig[j])+' · L +'+Math.round(100*steps.stepLeft[i])+
        ' cm · R +'+Math.round(100*steps.stepRight[i])+' cm · Base '+Math.round(1000*drift)+' mm':
      'Step cam · Waiting for a crossing';
  }
  if(f.trial){
    const trial=f.trial, lift=trial.bestLift;
    $('drive').textContent=recording?'Solver replay':paused?'Paused':siege?rigs+' active':raw?'Baseline':brace?'Bracing':pressure?'Pressure':liftTrial?'Team lift':'Learned';
    $('climb').textContent=Math.round(lift.lift*100)+' cm';
    $('climb-label').textContent='lift';
    const event=trial.assisted??trial.contact??trial.bearing??trial.last;
    if(event&&t-event.t<3&&!paused)$('notice').textContent=trial.assisted?label(event.i)+' reached player on '+label(event.on):label(event.i)+(trial.contact?' reached player':' on '+label(event.on));
    if(trial.strike)$('reach').textContent=String(Math.max(1,f.reached));
    const dot=$('marker'),s=trial.strike??trial.bearing;
    dot.classList.toggle('load',!trial.strike);
    dot.hidden=!s||t-s.t>.24||isolatedFeet&&!trial.strike;
    if(s&&!dot.hidden){
      const point=view.screenPoint(s.x,s.y,s.z);
      dot.style.left=(100*point.x/stage.width)+'%';dot.style.top=(100*point.y/stage.height)+'%';
    }
    if(siege&&(trial.strike||f.surge||!event||t-event.t>=3)){
      const b=f.surge;
      $('notice').textContent=paused?'':trial.strike?'Player reached':b?
        (b.down?'Went down · ':'')+b.passed+' passed · '+b.scatter+' moved ≥22 cm sideways':
        clutch?'Teenager · peak supported rise '+((trial.stack?.teenPeak??0)*100).toFixed(1)+' cm':
        '2.90 m platform · closest gap '+Math.max(0,trial.best.gap).toFixed(2)+' m';
    }else if(!event&&subject<0&&!paused)$('notice').textContent=binding.platform!.h.toFixed(2)+' m platform · '+(trial.best.gap<10?'closest '+Math.max(0,trial.best.gap).toFixed(2)+' m':binding.rigs.length+' bodies');
  }
  if(f.ascent){
    const a=f.ascent;
    $('reach').textContent=Math.round(100*a.load)+'%';
    $('climb').textContent=Math.round(100*a.best)+' cm';
    $('climb-label').textContent='peak rise';
    $('drive').textContent=paused?'Paused':bare?'Original gait':'Teenager';
    $('marker').hidden=true;
    supportDots.forEach(dot=>dot.hidden=true);
    if(a.span>0)for(const point of a.supports){
      const p=view.screenPoint(point.x,point.y,point.z);
      if(!p.visible)continue;
      let dot=supportDots[point.on];
      if(!dot){
        dot=supportDots[point.on]=document.createElement('div');
        dot.className='support-dot';
        dot.style.borderColor=supportColor(point.on);
        $('marker').after(dot);
      }
      dot.hidden=false;
      dot.style.left=(100*p.x/stage.width)+'%';dot.style.top=(100*p.y/stage.height)+'%';
    }
    $('notice').textContent=paused?'':a.span>0?a.supports.map(p=>supportName(p.on)+' '+Math.round(p.load*100)+'%').join(' + '):
      a.peak>.04?'Longest foot support · '+a.peak.toFixed(2)+' s':'11 active walkers';
  }
  if(f.pile){
    const a=f.pile,active=binding.rigs[0].root;
    const held=a.standing&&f.pos[active*3]>0;
    $('drive').textContent=paused?'Paused':Math.round(100*a.box)+' cm box';
    $('reach').textContent=String(a.loaded);
    $('climb').textContent=Math.round(a.z*100)+' cm';$('climb-label').textContent='step';
    $('notice').textContent=paused?'':held?(f.trial?.strike?'On the box · Player reached':'On the box'):
      f.trial?.strike?'Player contact':a.loaded?a.loaded+' '+(a.loaded===1?'body':'bodies')+' used':
      bare?'Bare box':(binding.rigs.length-1)+' unpowered bodies';
    if(!paused&&f.palm&&f.palm.load>.095&&!held)$('notice').textContent='Hand support · '+Math.round(f.palm.load*100)+'% weight';
    if(a.box>1.8&&!bank){
      $('drive').textContent=paused?'Paused':a.box.toFixed(2)+' m ledge';
      const impact=f.trial?.strike;
      if(impact&&!paused)$('notice').textContent=(impact.part.includes('hand')?'Hand':'Body')+' contact · '+impact.z.toFixed(2)+' m';
    }
    if(bank&&f.palm){
      $('drive').textContent=paused?'Paused':bare?'Base arms':'Trained arms';
      $('climb').textContent=f.palm.peak.toFixed(2)+' s';$('climb-label').textContent='plant';
      $('notice').textContent=paused?'':held?(f.trial?.strike?'On top · Player reached':'On top'):f.palm.load>0?
        'Hand support · '+Math.round(f.palm.load*100)+'% weight':'Teenager · '+Math.round(100*a.box)+' cm incline';
    }
  }
  const now=performance.now();
  if(!$('log').hidden&&now>=nextReport){
    nextReport=now+160;
    const count=(n:number,one:string,many=one+'s')=>n+' '+(n===1?one:many);
    $('numbers').innerHTML=[
      '<b>Run '+seed+'</b> · 200 Hz physics',
      ...(f.pile?[(bank?'Highest hand plant ':'Peak step on body ')+Math.round(f.pile.z*100)+' cm','Upright on box '+(f.pile.longest??0).toFixed(2)+' s',
        ...(f.trial?.strike?['First impact '+f.trial.strike.part.replaceAll('_',' ')+' · '+f.trial.strike.t.toFixed(3)+' s']:[])]:[]),
      ...(f.palm?['Longest palm support '+f.palm.peak.toFixed(2)+' s','Rise during support '+Math.round(100*f.palm.lift)+' cm']:[]),
      ...(view.mass?[crowd+' in district · '+Math.round(fps)+' fps', near+' brains · '+(crowd-near)+' proxies',view.mass.stats.visible+' proxies in view',count(view.mass.stats.falls,'crowd knockdown'),view.mass.stats.steer.toFixed(2)+' ms per flow step',view.mass.stats.calls+' draw calls']:[]),
      ...(f.student?[f.student.active+' compact brains · '+(near-f.student.active)+' full',f.student.eligible+' eligible · '+Math.round(100*f.student.compact/Math.max(1,f.student.decisions))+'% reduced decisions',
        ...(f.student.failed||!f.student.eligible?['Model unavailable · using full nets where needed']:[])]:[]),
      ...(handoff&&f.handoff?[count(f.handoff.count,'offscreen transfer'),mode==='track'||mode==='wide'?'Transfers paused in this view':'Transfers enabled off-camera']:[]),
      ...(f.fight?[f.fight.hands+' hand · '+f.fight.mouths+' mouth hits',f.fight.latches+' latches · '+f.fight.grips+' active',f.fight.parries+' parries · '+f.fight.shoves+' shoves']:[]),
      count(f.contacts,'player contact'), count(f.pairs,'pair collided','pairs collided'),
      ...(f.surge?['Teenager · '+(f.surge.enabled?'Sprint':'Walk'),'Peak forward '+f.surge.peak.toFixed(2)+' m/s',f.surge.hits.length+' contacts above 6 N·s',f.surge.passed+' of those behind the runner',f.surge.scatter+' moved 22 cm sideways within 0.85 s']:[]),
      ...(f.trial?.stack?['Deepest load path '+f.trial.stack.peak+' bodies','Weight-bearing pairs '+f.trial.stack.pairs,'Distinct foot supports '+f.trial.stack.steps,'Highest loaded sole contact '+Math.round(f.trial.stack.high*100)+' cm','Teen on bodies '+f.trial.stack.footTime.toFixed(2)+' s','Teen on two bodies '+f.trial.stack.both.toFixed(2)+' s','Hand support '+f.trial.stack.handTime.toFixed(2)+' s']:[]),
      ...(f.trial?['Platform '+binding.platform!.h.toFixed(2)+' m','Closest gap ~'+Math.max(0,f.trial.best.gap).toFixed(2)+' m','Highest reach '+f.trial.maxZ.toFixed(2)+' m',(f.trial.weightPairs??f.trial.supports)+' supported pairs',...((f.trial.longest??0)>0?['Longest support '+f.trial.longest.toFixed(2)+' s']:[]),f.trial.novelty+' new positions',f.trial.assisted?'Contact while supported':f.trial.strike&&f.trial.pushOff?'Hit '+Math.round(1000*(f.trial.strike.t-f.trial.pushOff.t))+' ms after support':f.trial.contact?'Player reached':'No contact yet']: [...(crowd?[]:[f.ramp+' reached the crest']), count(f.loads,'sustained load'),
      count(f.discoveries,'discovery','discoveries')+' · '+f.novelty.toFixed(0)+' pts'])
    ].join('<br>');
  }
  // Keep the camera, input and joint markers at full refresh. The inset
  // map only needs to redraw at 20 Hz, even in the 6,000-body district.
  if(now<nextMap)return;
  nextMap=now+50;
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,320,320);
  if(view.mass){
    const flow=view.mass.flow;
    const scale=160/binding.half;
    ctx.setTransform(scale,0,0,-scale,160,160);ctx.lineWidth=.6;
    ctx.fillStyle='#d6e9e0a0';
    for(let i=0;i<flow.count;i++)ctx.fillRect(flow.x[i]-.32,flow.y[i]-.32,.64,.64);
    ctx.fillStyle='#ffc788';
    for(let i=0;i<flow.count;i++)if(flow.knockdown[i]>=0)ctx.fillRect(flow.x[i]-.58,flow.y[i]-.58,1.16,1.16);
  }else{ctx.setTransform(16,0,0,-16,160,128);ctx.lineWidth=.13}
  ctx.strokeStyle='#ffffff55';if(crowd)ctx.strokeRect(-binding.half,-binding.half,2*binding.half,2*binding.half);else ctx.strokeRect(-HX,-HY,HX*2,HY*2);
  ctx.fillStyle='#dae3dc57';
  for(const b of binding.platform?[binding.platform]:crowd?district:obstacles)ctx.fillRect(b.x-b.w/2,b.y-b.d/2,b.w,b.d);
  if(!inspecting && (!trail.length || t-trail.at(-1)!.t>.11)){
    trail.push({t:f.t,pos:f.pos,ids:f.handoff?.ids});
    if(trail.length>36)trail.shift();
  }
  const path=(index:number,color:string,slot=-1)=>{
    ctx.beginPath();
    let previous=-1;
    for(const frame of trail)if(frame.t<=t){
      const id=frame.ids?.[slot]??slot,x=frame.pos[index*3],y=frame.pos[index*3+1];
      if(id!==previous)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      previous=id;
    }
    ctx.strokeStyle=color;ctx.stroke();
  };
  binding.rigs.forEach((rig,i)=>path(rig.root,'#fafcf557',i));
  path(binding.player,'#ff713ddd');
  if(f.over && t-f.over.time<3) {
    ctx.beginPath();ctx.arc(f.over.x,f.over.y,.64,0,Math.PI*2);
    ctx.strokeStyle='#ffcf83';ctx.stroke();
  }
  const mark=(index:number,r:number,color:string)=>{
    ctx.beginPath();ctx.arc(f.pos[index*3],f.pos[index*3+1],crowd?r*2.8:r,0,Math.PI*2);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#141a1a';ctx.stroke();
  };
  binding.rigs.forEach((rig,i)=>mark(rig.root,.34,i===subject?'#5cf1ef':f.hunt?colours[f.hunt.roles[i]]:f.touched[i]?'#ffc38b':'#f5f3dd'));
  mark(binding.player,.5,'#ff6429');
}
async function film(){
  // Local dev renderer only. Fixed 25 or 50 fps from the same solver. No resampling
  // of the action or wall-clock dependence when the GPU is under load.
  const sink='./take/'+encodeURIComponent(param.get('film')!);
  const n=Number(param.get('frames')??200),skip=Math.round(Number(param.get('start')??0)*50);
  const rate=Number(param.get('rate')??1);
  const step=rate*(param.has('slow')||param.has('fps50')?1:2);
  const ahead:Frame[]=[];
  // Track/wide views have no camera-driven exchanges. Buffer two genuine
  // future ticks for the same 30 Hz sampling used by the interactive view.
  const smooth=!!crowd&&!param.has('node')&&(mode==='track'||mode==='wide');
  const density=!!crowd&&param.has('density');
  const notes=import.meta.env.DEV&&hunt&&param.has('notes')?
    (await import('./huntFilm.ts')).huntFilm(binding,view.screenPoint,param):undefined;
  const drawImpacts=import.meta.env.DEV&&param.has('chain')?(await import('./impactView.ts')).showImpacts:undefined;
  const shot=import.meta.env.DEV&&notes&&param.has('audit')?
    (await import('./huntFilm.ts')).shotData(binding,current,param):undefined;
  const audio=import.meta.env.DEV&&notes&&param.has('foley')?
    (await import('./huntFilm.ts')).soundtrack(binding,view.screenPoint,stage.width,n,param.has('fps50')?50:25):undefined;
  const trailFilm=waves&&(param.has('pulse')||param.has('label'));
  const sensorFilm=!!crowd&&(param.has('signals')||param.has('paths'));
  const tracing=param.has('brains'),watchFalls=param.has('falls'),annotated=!!notes||!!drawImpacts||trailFilm||sensorFilm||density||param.has('meters')||tracing||param.has('trace')||watchFalls;
  const slate=document.createElement('canvas');
  slate.width=stage.width;slate.height=stage.height;
  const pen=slate.getContext('2d')!;
  for(let i=0;i<n;i++){
    if(smooth){
      while(ahead.length<step+2)ahead.push(...await receive(4,i===0&&ahead.length===0?skip:0));
      for(let j=0;j<step;j++)current=ahead.shift()!;
    }else current=param.has('node')?await (await fetch(sink,{cache:'no-store'})).json():(await receive(step,i===0?skip:0)).at(-1)!;
    if(current.handoff&&param.has('node')){
      current.handoff.ids=Uint32Array.from(current.handoff.ids);
      if(current.handoff.signals)current.handoff.signals=Uint8Array.from(current.handoff.signals);
      if(current.handoff.traces)current.handoff.traces=Uint8Array.from(current.handoff.traces);
      if(current.handoff.run)current.handoff.run=Uint8Array.from(current.handoff.run);
      current.handoff.packed=Float32Array.from(current.handoff.packed);
    }
    if(!i)view.seek();
    // Optional second camera tracks a persistent ID through a promotion.
    // The eye camera in film-pool still owns visibility for the simulation.
    const observer=(current.handoff as {subject?:{id:number;slot:number;index:number;x:number;y:number;walker:number}}|undefined)?.subject;
    const fly=param.has('flyin')?i/Math.max(n-1,1):undefined;
    if(view.mass){view.mass.inspection.on=!!observer&&!watchFalls||(tracing&&(fly===undefined||fly>.47));view.mass.inspection.proxy=observer?.index}
    if(view.mass&&observer&&param.has('steps')&&param.has('isolate'))view.mass.inspection.other=observer.walker;
    view.draw(current,current,1,.02*step,observer,fly,ahead);
    if(notes){
      pen.drawImage(stage,0,0);
      if(trailFilm)drawPack?.(pen,current);
      notes(pen,current);
      if(audio){
        audio.add(current,i);
        if(i===n-1){
          const res=await fetch(sink+'/audio',{method:'POST',body:await audio.mix(),
            headers:{'content-type':'application/octet-stream'}});
          if(!res.ok)throw Error('Audio rejected');
        }
      }
    }else if(view.mass&&(view.watch.enabled&&param.has('meters')||param.has('steps')&&observer&&observer.walker>=0)){
      const {flow}=view.mass,i=observer?.walker??view.watch.walker;
      pen.drawImage(stage,0,0);pen.save();
      const left=Math.round(100*flow.steps.stepLeft[i]),right=Math.round(100*flow.steps.stepRight[i]);
      pen.fillStyle='#0c1618e9';pen.beginPath();pen.roundRect(25,25,344,90,10);pen.fill();
      pen.font='bold 19px system-ui';pen.fillStyle='#e2e9ec';
      const prefix=param.has('isolate')||view.watch.active&&view.watch.isolate?'PAIR ISOLATED':crowd.toLocaleString('en-GB')+' ZOMBIES';
      pen.fillText(prefix+(param.has('layers')?'    /    PILE':'    /    FOOT LIFT'),45,58);
      if(param.has('layers')&&observer&&i>=0){
        const atop=flow.supportBase[i]===observer.index&&flow.z[i]>.0005;
        pen.font='bold 24px system-ui';pen.fillStyle=atop?'#87efd8':'#f5eacd';
        pen.fillText(atop?'SUPPORTED    +'+Math.round(flow.z[i]*100)+' cm':flow.knockdown[i]>=0?'FALLING':'APPROACH',45,95);
      }else if(i<0){
        pen.font='bold 23px system-ui';pen.fillText('WATCHING FOR A STEP',45,95);
      }else{
        pen.font='bold 25px system-ui';pen.fillStyle=left?'#87efd8':'#f5eacd';pen.fillText('L    '+left+' cm',45,95);
        pen.fillStyle=right?'#87efd8':'#f5eacd';pen.fillText('R    '+right+' cm',207,95);
      }
      pen.restore();
    }else if(drawImpacts&&view.mass&&strain){
      pen.drawImage(stage,0,0);
      drawImpacts(pen,view,(current as Frame&{impacts:ImpactData}).impacts,current.t,names[strain],crowd,param.has('slow'));
    }else if(trailFilm&&view.mass){
      pen.drawImage(stage,0,0);drawPack?.(pen,current,true,rate,!param.has('pulse'),gain);
    }else if(sensorFilm&&view.mass){
      pen.drawImage(stage,0,0);
      const alpha=fly===undefined?1:Math.max(0,Math.min(1,(.55-fly)*9));
      drawSwarm?.(pen,current,true,alpha,param.has('paths'));
    }else if(density&&view.mass){
      const {stats,flow}=view.mass;
      pen.drawImage(stage,0,0);
      pen.save();
      pen.fillStyle='#0c1618eb';pen.beginPath();pen.roundRect(26,26,382,108,10);pen.fill();
      pen.fillStyle='#eef3f3';pen.font='bold 25px system-ui';
      pen.fillText(crowd.toLocaleString('en-GB')+' ZOMBIES',46,61);
      pen.fillStyle='#b6cbc9';pen.font='600 17px system-ui';
      pen.fillText(binding.rigs.length+' ARTICULATED   /   '+flow.count.toLocaleString('en-GB')+' REDUCED',46,90);
      pen.fillStyle='#77efdb';pen.fillText(stats.down+' DOWN   /   '+flow.steps.active+' STEPPING OVER',46,116);
      pen.restore();
    }else if(watchFalls&&view.mass){
      const {stats,flow}=view.mass;
      pen.drawImage(stage,0,0);
      pen.save();
      pen.strokeStyle='#151f20';pen.lineWidth=3;
      for(let j=0;j<flow.count;j++){
        const t=flow.knockdown[j];
        if(t<0||(observer&&observer.index!==j))continue;
        const {fall,rest,rise}=knockTiming(flow.rig[j]);
        const lift=Math.max(.0,1-Math.min(t/fall,(fall+rest+rise-t)/rise));
        const point=view.screenPoint(flow.x[j],flow.y[j],.58+lift*1.45);
        if(!point.visible)continue;
        const {x,y}=point;
        const size=observer?14:10;
        pen.fillStyle=t>fall+rest?'#7ae8d5':'#ffb158';
        pen.beginPath();pen.moveTo(x,y);pen.lineTo(x-size,y-1.44*size);
        pen.lineTo(x+size,y-1.44*size);pen.closePath();pen.stroke();pen.fill();
      }
      pen.fillStyle='#0c1618ec';pen.beginPath();pen.roundRect(26,26,360,92,9);pen.fill();
      pen.font='bold 20px system-ui';pen.fillStyle='#daebe7';
      pen.fillText(crowd.toLocaleString('en-GB')+' ZOMBIES'+(observer?'    /    #'+observer.id:''),46,60);
      pen.font='bold 25px system-ui';pen.fillStyle='#ffbf76';
      pen.fillText(stats.falls+' KNOCKDOWN'+(stats.falls===1?'':'S'),46,97);
      pen.restore();
    }else if(observer){
      pen.drawImage(stage,0,0);
      const {slot,id,x,y}=observer;
      const mask=current.student?.mask??0,compact=!!(mask&(1<<slot));
      const name=slot<0?'CROWD':compact?'COMPACT NET':'FULL NET';
      const color=slot<0?'#dfebfc':compact?'#69f2da':'#ffc881';
      const k=3*binding.player,p=current.pos,d=Math.hypot(p[k]-x,p[k+1]-y);
      const h=slot<0?-1:binding.names.indexOf('head'+binding.rigs[slot].suffix);
      const pt=h<0?view.screenPoint(x,y,1.74):view.screenPoint(p[3*h],p[3*h+1],p[3*h+2]+.13);
      pen.save();
      pen.fillStyle='#0c1618ed';pen.beginPath();pen.roundRect(27,27,342,78,10);pen.fill();
      pen.font='bold 16px system-ui';pen.fillStyle='#c2d3d6';
      pen.fillText(crowd.toLocaleString('en-GB')+' ZOMBIES     /     FOLLOW  #'+id,45,55);
      pen.font='bold 23px system-ui';pen.fillStyle=color;pen.fillText(name,45,89);
      pen.textAlign='right';pen.fillStyle='#f3fbf8';pen.fillText(d.toFixed(1)+' m',350,89);
      pen.strokeStyle='#081718ec';pen.lineWidth=4;pen.fillStyle=color;
      pen.beginPath();pen.moveTo(pt.x,pt.y);pen.lineTo(pt.x-15,pt.y-25);pen.lineTo(pt.x+15,pt.y-25);pen.closePath();pen.stroke();pen.fill();
      pen.restore();
    }else if(tracing){
      pen.drawImage(stage,0,0);drawTiers(pen,current,true,fly===undefined||fly>.47);
    }else if(annotated){
      pen.drawImage(stage,0,0);
      const trial=current.trial,hit=trial?.strike,f=current.fight;
      const label=trial?(trial.assisted?'ASSISTED HIT':hit?'HAND CONTACT':trial.bearing?'WEIGHT SUPPORTED':trial.bestLift.lift?'PEAK LIFT':'2.90 M PLATFORM'):
        f?(f.guard?'PARRY   Q':f.push?'SHOVE   E':f.grips?'HELD':autoDefense?'AUTO DEFENCE':'CONTACT'):'PURSUIT';
      const value=trial?(hit?hit.z.toFixed(2)+' m':trial.bestLift.lift?Math.round(100*(trial.bearing?.lift??trial.bestLift.lift))+' cm':binding.rigs.length+' bodies'):
        f?Math.ceil(f.hp)+' HP':'';
      const pile=current.pile;
      if(current.ascent){
        const a=current.ascent;
        const detail=param.has('focus')&&!param.has('stability');
        pen.fillStyle='#0c1618ed';pen.beginPath();pen.roundRect(26,26,detail?468:398,94,10);pen.fill();
        pen.fillStyle='#d7ede8';pen.font='bold 20px system-ui';
        pen.fillText(param.has('stability')?(ramp==='balance'?'AFTER BALANCE TRAINING':'FIRST TRANSFER'):
          param.has('compare')?(bare?'ORIGINAL GAIT':'TRAINED GAIT'):
          detail?'FOOT LOAD    /    % BODY WEIGHT':'11 ACTIVE    /    TEENAGER',45,61);
        pen.font='bold 24px system-ui';
        if(detail){
          const shown=binding.rigs.map((r,i)=>i).filter(i=>['legless','mutant_arm'].includes(binding.rigs[i].id));
          for(const [slot,i] of shown.entries()){
            const value=a.supports.find(p=>p.on===i)?.load??0;
            pen.fillStyle=supportColor(i);
            pen.fillText(supportName(i).toUpperCase()+'  '+Math.round(100*value)+'%',45+slot*231,99,210);
          }
        }else{
          pen.fillStyle=a.span?'#7cf3df':'#f7e6bf';
          pen.fillText(a.span?'FOOT LOAD   '+Math.round(100*a.load)+'% BW':a.peak>.04?
            'LONGEST LOAD    '+a.peak.toFixed(2)+' s':'APPROACH',45,99);
        }
      }else if(pile&&pile.box>1.8&&!binding.banks){
        pen.fillStyle='#0c1618ed';pen.beginPath();pen.roundRect(26,26,398,94,10);pen.fill();
        pen.font='bold 20px system-ui';pen.fillStyle='#dfebe7';
        pen.fillText(pile.box.toFixed(2)+' M    /    '+(bare?'BARE LEDGE':binding.rigs.length-1+' AT REST'),45,61);
        pen.font='bold 25px system-ui';pen.fillStyle=hit?'#ffc379':'#75efd9';
        const status=hit?(hit.part.includes('hand')?'HAND':'BODY')+' CONTACT    '+hit.z.toFixed(2)+' m':
          pile.loaded?pile.loaded+' BOD'+(pile.loaded===1?'Y':'IES')+' USED':'APPROACH';
        pen.fillText(status,45,99);
      }else if(current.palm){
        const p=current.palm;
        const title=binding.banks?(param.has('compare')?(bare?'ORIGINAL ARMS':'TRAINED ARMS'):'UNEVEN SLOPE'):Math.round(100*binding.platform!.h)+' CM    /    '+(bare?'BARE BOX':(binding.rigs.length-1)+' AT REST');
        pen.fillStyle='#0c1618ed';pen.beginPath();pen.roundRect(26,26,370,94,10);pen.fill();
        pen.font='bold 20px system-ui';pen.fillStyle='#dfebe7';pen.fillText(title,45,61);
        pen.font='bold 26px system-ui';pen.fillStyle=p.load?'#75efd9':'#f7e6bf';
        const score=pile?.standing&&(pile.longest??0)>=.25?(hit&&current.t-hit.t<.45?'PLAYER REACHED':'ON THE BOX'):
          p.load>(binding.banks?0:.095)?(binding.banks&&param.has('weight')?
            'PALM LOAD    '+Math.round(p.load*100)+'% BW':'PALM SUPPORT'):
          pile?.fall&&current.t-pile.fall<2?'LOST BALANCE':p.peak>0?'LONGEST PLANT   '+p.peak.toFixed(2)+' s':
          !binding.banks&&pile?.loaded?pile.loaded+' BOD'+(pile.loaded===1?'Y':'IES')+' USED':'APPROACH';
        pen.fillText(score,45,99);
        if(binding.banks&&param.has('weight')&&p.load>0){
          pen.fillStyle='#94efe0';
          pen.fillRect(45,111,Math.min(1,p.load)*332,4);
        }
      }else if(pile){
        const passive=binding.rigs.length-1, down=pile.fall&&!pile.standing;
        const state=down?'LOST BALANCE':pile.standing&&pile.steps>10?'ON THE BOX':pile.steps?'FOOT ON BOX':
          pile.loaded?pile.loaded+' BOD'+(pile.loaded===1?'Y':'IES')+' USED':'APPROACH';
        const tag=param.has('compare')?(param.has('scramble')?'AFTER TRAINING':'BEFORE TRAINING'):
          (passive?passive+' AT REST':'BARE BOX');
        pen.fillStyle='#0c1618ef';pen.beginPath();pen.roundRect(26,26,367,95,10);pen.fill();
        pen.font='bold 22px system-ui';pen.fillStyle='#dedfd7';
        pen.fillText(Math.round(pile.box*100)+' CM   /   '+tag,46,62);
        pen.font='bold 29px system-ui';pen.fillStyle=down?'#ffd1a0':'#79ede1';
        pen.fillText(state,46,101);
      }else if(current.surge){
        const b=current.surge;
        pen.save();
        pen.fillStyle='#0b161aea';pen.beginPath();pen.roundRect(26,26,366,88,9);pen.fill();
        pen.fillStyle='#ccdfda';pen.font='bold 16px system-ui';
        pen.fillText(teamName.toUpperCase()+'    /    '+binding.rigs.length+' ACTIVE    /    '+(param.has('slow')?'0.5×':rate+'×'),45,55);
        pen.fillStyle='#82f1d2';pen.font='bold 23px system-ui';pen.fillText(b.enabled?profile==='steer'?'TEENAGER   /   STEER':profile==='tuck'?'TEENAGER   /   TUCK':profile==='flow'?'TEENAGER   /   FLOW':'TEENAGER   /   SURGE':'TEENAGER   /   WALK',45,91);
        pen.fillStyle='#0b161aea';pen.beginPath();pen.roundRect(stage.width-320,26,294,88,9);pen.fill();
        pen.textAlign='right';pen.fillStyle='#cbdddf';pen.font='bold 16px system-ui';pen.fillText('PEAK   '+b.peak.toFixed(2)+' m/s',stage.width-47,55);
        pen.fillStyle='#fff3df';pen.font='bold 22px system-ui';pen.fillText(b.hits.length+' BODY CONTACT'+(b.hits.length===1?'':'S'),stage.width-47,91);
        if(param.has('loads')){
          pen.fillStyle='#0b161aea';pen.beginPath();pen.roundRect(stage.width-320,120,294,54,9);pen.fill();
          pen.textAlign='right';pen.fillStyle='#ffca86';pen.font='bold 16px system-ui';
          pen.fillText(b.passed+' PASSED   /   '+b.scatter+' SIDEWAYS ≥22 CM',stage.width-43,153,259);
        }
        pen.restore();
        siegeInk(pen,view,binding,current,param.has('loads'));
        if(current.walkControl){
          const y=stage.height-52;
          pen.save();pen.translate(28,y);
          pen.fillStyle='#08171ced';pen.beginPath();pen.roundRect(0,-27,446,54,9);pen.fill();
          pen.strokeStyle='#fff';pen.lineWidth=2.4;pen.beginPath();pen.arc(24,0,7,0,2*Math.PI);pen.stroke();
          pen.fillStyle='#e9f2ef';pen.font='bold 16px system-ui';pen.fillText('IF HE WALKED',45,6);
          pen.fillStyle='#ffbf64';pen.beginPath();pen.arc(194,0,6,0,2*Math.PI);pen.fill();
          pen.fillText('AFTER CONTACT',212,6);
          pen.fillStyle='#c2d2ce';pen.fillText(current.t.toFixed(2)+' s',370,6);
          pen.restore();
        }
      }else if(siege&&trial){
        const best=trial.bestLift;
        const graph=trial.stack;
        const cut=param.has('reveal');
        const focusRig=param.has('observe')?Number(param.get('observe')):(clutch||param.has('compareTeen'))?5:-1;
        if(graph&&param.has('loads')){
          const right=stage.width-26;
          if(param.has('reveal')){
            pen.fillStyle='#0b161ae8';pen.beginPath();pen.roundRect(26,120,364,47,8);pen.fill();
            pen.fillStyle='#ffca86';pen.font='bold 18px system-ui';pen.textAlign='left';
            pen.fillText('CUTAWAY    /    '+param.get('reveal')!.split(',').length+' OF '+binding.rigs.length+' VISIBLE',45,151);
          }
          pen.fillStyle='#0b161ae8';pen.beginPath();pen.roundRect(right-311,120,311,47,8);pen.fill();
          pen.fillStyle='#ffca86';pen.font='bold 18px system-ui';pen.textAlign='right';
          pen.fillText(cut&&focusRig===5?'TEEN FOOT LOAD   '+Math.round(graph.teenFoot*100)+'% BW':'STACK  '+graph.depth+'     /     PEAK  '+graph.peak,right-19,151);pen.textAlign='left';
        }
        siegeInk(pen,view,binding,current,param.has('loads')&&(!cut||focusRig===5||focusRig<0),focusRig,cut&&focusRig===5,cut?new Set(param.get('reveal')!.split(',').map(Number)):undefined);
        if(cut&&focusRig===5&&graph){
          const visible=param.get('reveal')!.split(',').map(Number);
          const plants=[...graph.plants.map(p=>({...p,hand:false})),...graph.hands.map(p=>({...p,hand:true}))]
            .filter(p=>visible.includes(p.base)).sort((a,b)=>Number(a.hand)-Number(b.hand)||Number(a.right)-Number(b.right));
          for(const [line,v] of plants.entries()){
          pen.save();pen.translate(0,line*48);
          pen.fillStyle='#0b161aea';pen.beginPath();pen.roundRect(stage.width-337,174,311,43,8);pen.fill();
          pen.textAlign='right';pen.fillStyle=v.hand?'#c7bbff':v.right?'#ffcb7c':'#86ffe4';pen.font='bold 16px system-ui';
          pen.fillText((v.right?'R':'L')+(v.hand?' HAND':' FOOT')+'   /   '+supportName(v.base).toUpperCase()+'   '+Math.round(v.share*100)+'%',stage.width-45,202,272);pen.restore();
          }
        }
        const teen=!!graph&&focusRig===5;
        const first=hit?'PLAYER CONTACT':teen?'TEEN   /   PEAK SUPPORTED RISE':trial.bearing?'BEARING WEIGHT':best.lift?'PEAK SUPPORTED RISE':'NEAREST GAP';
        const measure=hit?hit.z.toFixed(2)+' m':teen?(graph.teenPeak*100).toFixed(1)+' cm':best.lift?Math.round(100*(trial.bearing?.lift??best.lift))+' cm':Math.max(0,trial.best.gap).toFixed(2)+' m';
        pen.fillStyle='#0b161aea';pen.beginPath();pen.roundRect(26,26,364,86,10);pen.fill();
        pen.fillStyle='#cfdfdd';pen.font='bold 16px system-ui';pen.fillText('2.90 M   /   '+binding.rigs.length+' ACTIVE   /   '+(rigs===47?'9 CRAWLERS':mixed?'5 CRAWLERS':brace?'BRACE':raw?'RAW':'LIFT')+'   /   '+(param.has('slow')?'0.5×':rate+'×'),45,54,326);
        pen.font='bold 25px system-ui';pen.fillStyle='#92eed8';pen.fillText(teamName.toUpperCase()+(param.has('observe')?'   /   NEW START':replant?'   /   REPLANT':catchHand?'   /   HAND CATCH':param.has('clutch')?'   /   TRAINED':param.has('compareTeen')?'   /   ORIGINAL':''),45,91,337);
        pen.fillStyle='#0b161aea';pen.beginPath();pen.roundRect(stage.width-337,26,311,86,10);pen.fill();
        pen.textAlign='right';pen.font='bold 16px system-ui';pen.fillStyle='#cfdfdd';if(teen)pen.font='bold 14px system-ui';pen.fillText(first,stage.width-46,54);
        pen.fillStyle=hit?'#ffc477':'#ffffff';pen.font='bold 25px system-ui';pen.fillText(measure,stage.width-46,91);pen.textAlign='left';
      }else if(param.has('pair')&&trial){
        pen.fillStyle='#0c1618ed';pen.beginPath();pen.roundRect(294,16,564,53,9);pen.fill();
        pen.font='bold 21px system-ui';pen.fillStyle=param.has('unbraced')?'#f1ece1':'#79ede1';
        pen.fillText(param.has('unbraced')?'WALKER ONLY':'BOTH RESPOND',312,50);
        pen.fillStyle='#f4f8f7';pen.textAlign='right';pen.fillText(trial.longest.toFixed(2)+' s  SUPPORTED',840,50);pen.textAlign='left';
      }else{
        pen.fillStyle='#0c1618dd';pen.beginPath();pen.roundRect(27,27,384,64,10);pen.fill();
        pen.font='600 21px system-ui';pen.fillStyle=hit?'#ffbd74':'#a3f3da';pen.fillText(label,46,67);
        pen.fillStyle='#f4f8f7';pen.textAlign='right';pen.fillText(value,390,67);pen.textAlign='left';
      }
      const mark=(point:{x:number;y:number;z:number},color:string)=>{
        const pt=view.screenPoint(point.x,point.y,point.z);
        if(!pt.visible)return;
        pen.beginPath();pen.arc(pt.x,pt.y,18,0,2*Math.PI);
        pen.strokeStyle='#161d1e';pen.lineWidth=5;pen.stroke();
        pen.strokeStyle=color;pen.lineWidth=3;pen.stroke();
      };
      if(current.ascent){
        if(current.ascent.span)for(const p of current.ascent.supports)mark(p,supportColor(p.on));
      }else if(pile&&pile.box>1.8){
        const brief=hit&&current.t-hit.t<.26;
        if(param.has('detail')){
          // Bottom of player_body in the simulation. The boot meshes occupy
          // only part of this cylinder. This overlay never changes contacts.
          const root=3*binding.player;
          const rim=(z:number)=>{
            pen.beginPath();
            for(let k=0;k<=48;k++){
              const angle=k*Math.PI/24;
              const p=view.screenPoint(current.pos[root]+.22*Math.cos(angle),
                current.pos[root+1]+.22*Math.sin(angle),current.pos[root+2]+z);
              if(!k)pen.moveTo(p.x,p.y);else pen.lineTo(p.x,p.y);
            }
            pen.closePath();
          };
          pen.save();rim(.15);pen.fillStyle=brief?'#ffbb5877':'#ffc8812a';pen.fill();
          pen.strokeStyle=brief?'#ffe5a9':'#ffcd7dbd';pen.lineWidth=3;pen.stroke();
          const load=brief?trial?.supportPoint:trial?.bearing;
          if(load)mark(load,'#58f6d2');
          pen.restore();
        }
        if(brief)mark(hit,'#ffcd7d');
      }else if(current.palm){
        if(current.palm.left)mark(current.palm.left,'#58f6d2');
        if(current.palm.right)mark(current.palm.right,'#58f6d2');
      }else if(hit&&current.t-hit.t<.25){
        mark(hit,'#ffcd7d');
        if(trial.supportPoint)mark(trial.supportPoint,'#66eddb');
      }else if(!hit&&trial?.bearing&&!(param.has('reveal')&&param.has('clutch')))mark(trial.bearing,'#66eddb');
    }
    const fight=current.fight,e=fight?.event;
    if(annotated&&!notes&&!drawImpacts&&!watchFalls&&fight&&e&&current.t-e.t<.64&&(!observer||observer.slot===e.i)){
      const id=current.handoff?.ids[e.i];
      const name=id===undefined?nameOf(binding.rigs[e.i].id).toUpperCase():'#'+id;
      const verb={hand:'HAND HIT',mouth:'MOUTH HIT',grip:'LATCHED',parry:'PARRIED',shove:'SHOVED'}[e.kind];
      pen.save();
      pen.font='bold 19px system-ui';pen.textAlign='right';
      const msg=name+'   '+verb+(e.damage>0?'   −'+Math.ceil(e.damage)+' HP':'');
      const w=pen.measureText(msg).width+39;
      pen.fillStyle='#0c1618ea';pen.beginPath();pen.roundRect(stage.width-w-27,27,w,52,10);pen.fill();
      pen.fillStyle=e.damage>0?'#ffbd74':'#a3f3da';pen.fillText(msg,stage.width-46,60);pen.restore();
    }
    const blob=await new Promise<Blob>(resolve=>(annotated?slate:stage).toBlob(b=>resolve(b!),'image/jpeg',param.has('cine')?.985:.93));
    const res=await fetch(sink,{method:'POST',body:blob,headers:{
      ...(shot?{'x-hunt':shot(current,i)}:{}),
      'x-crossings':String(current.climbs),'x-event':JSON.stringify(current.over??null),
      'x-strike':String(current.trial?.strike?.t??0),'x-handoffs':String(current.handoff?.count??0),
    }});
    if(!res.ok)throw Error('Frame rejected');
  }
}
