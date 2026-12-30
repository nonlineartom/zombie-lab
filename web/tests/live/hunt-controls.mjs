// Drive the real yard through Chrome keyboard events. Observe the worker
// requests and the resolved poses independently, including a paused seek.
import assert from 'node:assert/strict';
import {open,sleep} from './chrome.mjs';
import {ambushHunt} from '../../src/huntScenes.ts';
const before=`
window.replays=[];
window.inputs=[];
const StandardWorker=window.Worker;
window.Worker=class extends StandardWorker{
  constructor(...args){
    super(...args);
    this.addEventListener('message',({data})=>{
      if(data.binding)window.playerIndex=data.binding.player*3;
      for(const f of data.frames||[]){
        const p=window.playerIndex;
        if(f.t===0)replays.push({start:[...f.pos],roles:[...f.hunt.roles],ticks:0});
        const state=replays.at(-1);
        if(!state)continue;
        state.ticks++;
        state.cover ||= !!f.hunt.search;
        if(state.ticks===51)state.one=[...f.pos,...f.rot,...f.hunt.roles,...f.hunt.call];
        window.pose={t:f.t,x:f.pos[p],y:f.pos[p+1],vx:f.vx,vy:f.vy,ready:f.fight.ready};
        state.guard ||= f.fight.guard>0;
        state.push ||= f.fight.push>0;
      }
    });
  }
  postMessage(data,...args){
    if(data.steps>0)inputs.push({t:window.pose?.t??0,manual:data.manual});
    return super.postMessage(data,...args);
  }
};`;
const base=process.env.HUNT_URL||'http://127.0.0.1:4173';
const page=await open(base+'/horde.html?'+ambushHunt,{w:1280,h:720,before});
const {send,ev,until}=page;
const down=(code,key)=>send('Input.dispatchKeyEvent',{type:'keyDown',code,key});
const up=(code,key)=>send('Input.dispatchKeyEvent',{type:'keyUp',code,key});
const tap=async (code,key)=>{await down(code,key);await up(code,key)};
const drive=name=>until('document.querySelector("#drive").textContent==="'+name+'"');
try{
  await until('document.querySelector("#load")?.hidden&&replays[0]?.one',60000);
  await drive('Auto defence');
  await tap('KeyR','r');
  await until('replays[1]?.one');
  assert.deepEqual(await ev('replays[0].one'),await ev('replays[1].one'),'first second diverged');
  await down('KeyD','d');
  await drive('Manual');
  await until('inputs.some(i=>Math.abs(Math.hypot(i.manual?.vx,i.manual?.vy)-1.6)<.0001)');
  await until('pose.ready===0');
  const start=await ev('pose');
  await tap('KeyQ','q');
  await until('inputs.some(i=>i.manual?.parry)&&replays[1].guard');
  await down('ShiftLeft','Shift');
  await down('KeyW','w');
  await until('inputs.some(i=>Math.abs(Math.hypot(i.manual?.vx,i.manual?.vy)-4.5)<.0001)');
  await until('pose.ready===0&&pose.t>'+String(start.t+.64));
  await tap('KeyE','e');
  await until('inputs.some(i=>i.manual?.shove)&&replays[1].push');
  await up('ShiftLeft','Shift');
  await up('KeyW','w');
  await up('KeyD','d');
  await drive('Auto defence');
  const end=await ev('pose');
  assert.ok(Math.hypot(end.x-start.x,end.y-start.y)>.1,'no player motion');
  await tap('Space',' ');
  await drive('Paused');
  await until('!document.querySelector("#review").hidden&&+document.querySelector("#scrub").max>3');
  await ev('let s=document.querySelector("#scrub");s.value=0;s.dispatchEvent(new Event("input"))');
  await until('document.querySelector("#back").textContent.startsWith("−")');
  await sleep(200);
  const paused=await ev('pose');
  await sleep(260);assert.deepEqual(await ev('pose'),paused);
  await tap('KeyR','r');
  await until('replays[2]?.one');
  assert.deepEqual(await ev('replays[0].one'),await ev('replays[2].one'),'seek or player input leaked into replay');
  await tap('KeyL','l');
  await until('replays[3]?.one&&replays[3]?.cover&&location.search.includes("sight=1")');
  assert.deepEqual(await ev('replays[3].start'),await ev('replays[0].start'),'cover changed initial layout');
  await tap('KeyL','l');
  await until('replays[4]?.one&&!location.search.includes("sight=")');
  assert.equal(await ev('replays[4].cover'),false);
  assert.deepEqual(await ev('replays[4].one'),await ev('replays[0].one'),'search remained active');
  assert.deepEqual(page.logs.filter(s=>/EXCEPTION|error:/.test(s)),[]);
  console.log('Walk, diagonal sprint, parry, shove, autopilot, seek and exact one-second pose replay passed.');
}finally{await page.close()}
