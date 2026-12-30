import {contactView,recent,type Run} from './contactView.ts';
import {nameOf,roster,type Manifest} from './roster.ts';
import {colours,titles} from './huntView.ts';
import {describe} from './huntReview.ts';
import type {Hit} from './interaction.ts';

const $=(id:string)=>document.getElementById(id)!;
const body=$('body') as HTMLSelectElement,motion=$('motion') as HTMLSelectElement;
const lead=$('lead') as HTMLSelectElement;
const scrub=$('time') as HTMLInputElement,clock=$('clock'),grid=$('grid'),wait=$('wait');
const scene=contactView($('canvas') as HTMLCanvasElement);
const worker=new Worker(new URL('./contact.worker.mjs',import.meta.url),{type:'module'});
const params=new URL(location.href),query=params.searchParams;
let focus=-1,request=0,time=0,rate=.5,playing=true,points=true,dirty=true,previous=0;
let run:Run|undefined,seed=Number(query.get('seed')??69437)>>>0,defend=query.get('guard')!=='0';
let marked:(Hit&{side:number})|undefined;
const clamp=(n:number,low:number,high:number)=>Math.max(low,Math.min(n,high));
const clip=(t:number)=>clamp(t,0,run?.duration??0);
const fixed=(t:number)=>Math.round(t*1000)/1000;
const roles=titles.map((name,i)=>{
  const element=document.createElement('button');
  element.className='bout';element.style.setProperty('--role',colours[i]);
  element.setAttribute('aria-label','Enlarge '+name.toLowerCase()+' approach');
  element.innerHTML='<span class="tag"><b>'+name[0]+'</b>'+name+'</span>'+
    '<span class="loss"></span><span class="intent"></span><span class="expand">⤢</span>';
  grid.append(element);
  let startX=0,startY=0,x=0,y=0,dragging=false;
  element.onpointerdown=e=>{
    if(e.button||!e.isPrimary)return;
    element.setPointerCapture(e.pointerId);startX=x=e.clientX;startY=y=e.clientY;dragging=false;
  };
  element.onpointermove=e=>{
    if(!element.hasPointerCapture(e.pointerId))return;
    if(Math.hypot(e.clientX-startX,e.clientY-startY)>3)dragging=true;
    if(dragging){scene.orbit(e.clientX-x,e.clientY-y);dirty=true}
    x=e.clientX;y=e.clientY;
  };
  element.onclick=e=>{if(!dragging||!e.detail)expand(focus===i?-1:i);element.blur();dragging=false};
  const strip=document.createElement('div');
  strip.className='strip';strip.style.setProperty('--role',colours[i]);
  $('lanes').append(strip);
  return {element,strip,intent:element.querySelector('.intent')!,loss:element.querySelector('.loss')!};
});
let regions:DOMRect[]=[];
function layout(){
  scene.resize();regions=roles.map(o=>o.element.getBoundingClientRect());dirty=true;
}
new ResizeObserver(layout).observe(grid);
function expand(index:number){
  focus=index;grid.classList.toggle('single',index>=0);
  for(const [i,{element}] of roles.entries()){
    element.hidden=index>=0&&index!==i;
    element.setAttribute('aria-label',focus===i?'Compare all four approaches':'Enlarge '+titles[i].toLowerCase()+' approach');
    element.querySelector('.expand')!.textContent=focus===i?'⊞':'⤢';
  }
  layout();
}
function play(value:boolean){
  if(value&&time>=clip(Infinity))time=0;
  marked=undefined;playing=value;dirty=true;
  $('play').setAttribute('aria-label',value?'Pause':'Play');
  $('play').querySelector('path')!.setAttribute('d',value?'M4 3h4v14H4zm8 0h4v14h-4z':'M4 2v16l14-8z');
}
function seek(t:number,event?:typeof marked){
  play(false);time=clip(t);marked=event;
}
const path:{role:number;event:Hit&{side:number};button:HTMLButtonElement}[]=[];
const back=$('back') as HTMLButtonElement,ahead=$('ahead') as HTMLButtonElement;
function step(dir:number){
  let i=path.findIndex(item=>item.event===marked);
  if(i<0){
    // Include every simultaneous event when stepping from the playhead.
    i=dir>0?-1:path.length;
    while(path[i+dir]&&(path[i+dir].event.t-clip(time))*dir<=1e-6)i+=dir;
  }
  return path[i+dir];
}
back.onclick=()=>step(-1)?.button.click();
ahead.onclick=()=>step(1)?.button.click();
function annotate(data:Run){
  path.length=0;
  for(const [i,b] of data.rows.entries()){
    const lane=roles[i].strip;
    lane.innerHTML='<b>'+titles[i][0]+'</b>';
    for(const event of b.events){
      const button=document.createElement('button');
      button.className=event.damage?'hit':event.kind==='grip'?'hold':'guard';
      button.style.left=100*event.t/data.duration+'%';
      button.title=titles[i]+' · '+describe(event)+' · '+event.t.toFixed(3)+' s';
      button.setAttribute('aria-label',button.title);
      button.onclick=()=>{
        if(focus>=0&&focus!==i)expand(i);
        seek(event.t,event);button.blur();
      };
      path.push({role:i,event,button});lane.append(button);
    }
  }
  path.sort((a,b)=>a.event.t-b.event.t||a.role-b.role);
}
function update(data:Run){
  const t=clip(time);
  // Paused event marks show the end of the tick in which the contact
  // resolved. The readout retains the more precise physics timestamp.
  const cursor=clamp(marked?Math.ceil(t*50-1e-6):t*50,0,data.rows[0].frames.length-1);
  scene.paint(data,cursor,regions,points,marked);
  for(const [i,row] of data.rows.entries()){
    const {loss,intent}=roles[i],f=row.frames[Math.floor(cursor+1e-7)];
    const e=recent(row,t,marked);
    const planned=['Reflex','Mixed reach','Grip attempt','Bite attempt'][f.plan];
    let label=f.fight.grips?'Holding':!f.up?'Down':planned??'Closing in';
    if(e&&t>=e.t-1e-6&&t-e.t<.42)label=describe(e);
    if(intent.textContent!==label)intent.textContent=label;
    const lost=row.events.reduce((n,hit)=>n+(hit.t<=t+1e-6?hit.damage:0),0);
    const value=(lost?'−':'')+lost+' HP';
    if(loss.textContent!==value)loss.textContent=value;
    loss.classList.toggle('active',!!lost);
  }
  back.disabled=!step(-1);ahead.disabled=!step(1);
  const index=path.findIndex(item=>item.event===marked);
  for(const item of path){
    const current=item.event===marked;
    if(current!==item.button.hasAttribute('aria-current')){
      if(current)item.button.setAttribute('aria-current','true');
      else item.button.removeAttribute('aria-current');
    }
  }
  const label=index<0?path.length+' contacts':titles[path[index].role][0]+' · '+(index+1)+' / '+path.length;
  if($('which').textContent!==label)$('which').textContent=label;
  clock.textContent=t.toFixed(3)+' s';scrub.value=String(1000*t);
  $('timeline').style.setProperty('--at',100*t/data.duration+'%');
  dirty=false;
}
function frame(now:number){
  const dt=previous?Math.min(.12,(now-previous)/1000):0;previous=now;
  if(run&&wait.hidden&&!document.hidden){
    if(playing){
      time+=dt*rate;
      if(time>run.duration+.64)time=0;
    }
    if(dirty||playing)update(run);
  }
  requestAnimationFrame(frame);
}
function error(message:string){
  grid.setAttribute('aria-busy','false');wait.textContent=message;wait.hidden=false;
}
function submit(){
  const id=body.value;
  if(!id)return;
  $('defend').setAttribute('aria-pressed',String(defend));
  grid.setAttribute('aria-busy','true');
  wait.textContent='Running four matched approaches…';wait.hidden=false;
  for(const [key,value] of Object.entries({body:id,motion:motion.value,seed,guard:+defend})){
    query.set(key,String(value));
  }
  if(lead.value)query.set('lead',lead.value);else query.delete('lead');
  history.replaceState(null,'',params);
  document.title=nameOf(id)+' · Attack comparison · Zombie Lab';
  worker.postMessage({request:++request,base:location.href,id,motion:motion.value,seed,defend,lead:lead.value});
}
worker.onerror=e=>error(e.message||'The simulation worker could not start.');
worker.onmessage=async({data}:{data:Run&{request:number;error?:string}})=>{
  if(data.request!==request)return;
  if(data.error){error(data.error);return}
  try{
    wait.textContent='Fitting '+nameOf(data.binding.id).toLowerCase()+'…';
    await scene.prepare(data);
    if(data.request!==request)return;
    lead.disabled=!data.binding.canLead;
    lead.title=lead.disabled?'Needs an upright gait and two working hands':'Experimental hand preference for these four approaches only';
    if(lead.disabled){lead.value='';query.delete('lead');history.replaceState(null,'',params)}
    run=data;annotate(data);scrub.max=String(Math.round(1000*data.duration));
    $('start').textContent='Start '+seed+' · '+(lead.value?'Hand trial':'Matched pace')+' · '+data.duration.toFixed(1)+' s';
    grid.setAttribute('aria-busy','false');wait.hidden=true;
    time=previous=0;layout();play(true);update(data);
  }catch(e){if(data.request===request)error(String(e))}
};
grid.onwheel=e=>{e.preventDefault();scene.zoom(e.deltaY);dirty=true};
$('points').onclick=()=>{points=!points;$('points').setAttribute('aria-pressed',String(points));dirty=true};
$('reset').onclick=()=>{scene.reset();expand(-1)};
$('play').onclick=()=>play(!playing);
$('restart').onclick=()=>{time=0;play(true)};
$('rate').onclick=()=>{rate=rate===1?.25:rate*2;$('rate').textContent=rate+'×'};
$('next').onclick=()=>{seed=(seed+1)>>>0;submit()};
$('defend').onclick=()=>{defend=!defend;submit()};
body.onchange=()=>{body.blur();submit()};
motion.onchange=()=>{motion.blur();submit()};
lead.onchange=()=>{lead.blur();submit()};
scrub.oninput=()=>seek(+scrub.value*.001);
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.target instanceof HTMLSelectElement)return;
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)play(!playing)}
  if(e.code==='Escape')expand(-1);
  if(e.code==='BracketLeft')back.click();
  if(e.code==='BracketRight')ahead.click();
  if(e.code==='KeyN'&&!e.repeat)$('next').click();
  if(e.code==='KeyR')$('restart').click();
  if(e.code==='KeyG'&&!e.repeat)$('defend').click();
  if(e.code==='ArrowRight'||e.code==='ArrowLeft'){
    e.preventDefault();seek(fixed(clip(time)+(e.code==='ArrowRight'?.02:-.02)));
  }
  if(/^Digit[1-4]$/.test(e.code)){
    const i=Number(e.code.slice(-1))-1;expand(i===focus?-1:i);
  }
});
async function start(){
  const manifest:Manifest=await(await fetch('lab/manifest.json')).json();
  for(const z of roster(manifest)){
    if(manifest.rigs?.includes(z.id))body.add(new Option(z.name,z.id));
  }
  lead.value=query.get('lead')??'';if(!lead.value)lead.value='';
  body.value=query.get('body')??'runner';if(!body.value)body.value='runner';
  motion.value=query.get('motion')??'drift';if(!motion.value)motion.value='drift';
  submit();requestAnimationFrame(frame);
}
start().catch(e=>error(String(e)));
