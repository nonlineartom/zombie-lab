// Replaying the same eleven roles with a different private draw changes
// the opening attacker. Observe the worker's poses and impact list.
import assert from 'node:assert/strict';
import {open} from './chrome.mjs';
import {yardHunt} from '../../src/huntScenes.ts';

const base=process.env.HUNT_URL||'http://127.0.0.1:4173';
const q=new URLSearchParams(yardHunt);
q.set('scatter','1');q.set('seed','193824393');
const before=`window.runs=[];
const Standard=window.Worker;
window.Worker=class extends Standard {
  constructor(...args){
    super(...args);
    this.addEventListener('message',e=>{
      for(const f of e.data.frames||[]){
        if(!f.hunt)continue;
        if(f.t===0)runs.push({roles:[...f.hunt.roles],spawn:[...f.pos],events:[]});
        const row=runs.at(-1);
        if(!row||row.end)continue;
        for(const event of f.impacts||[])row.events.push(event);
        if(f.t>=3.9999)row.end=[...f.pos];
      }
    });
  }
};`;
const page=await open(base+'/horde.html?'+q,{before});
const {until,ev,send}=page;
async function run(i){
  await until('runs.length==='+i+'&&runs.at(-1).end&&document.querySelector("#load").hidden',65000);
  const r=await ev('runs.at(-1)');
  const first=r.events.find(e=>e.damage);
  console.log('Draw',i,r.roles.map(k=>'afbc'[k]).join(''),'first contact',first?.i,first?.kind,first?.t);
  return r;
}
try{
  const a=await run(1);
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code:'KeyU',key:'U',modifiers:8});
  const b=await run(2);
  assert.deepEqual(a.roles,b.roles);assert.deepEqual(a.spawn,b.spawn);
  assert.notDeepEqual(a.end,b.end);
  const opener=r=>{
    const hit=r.events.find(e=>e.damage);
    return [hit?.i,hit?.kind,Math.round(hit?.t*1000)];
  };
  assert.deepEqual(opener(a),[1,'hand',3450]);
  assert.deepEqual(opener(b),[8,'hand',3460]);
  const address=await ev('location.href'),opts=new URL(address).searchParams;
  assert.equal(opts.get('roles'),a.roles.map(k=>'afbc'[k]).join(''));assert.equal(opts.get('shuffle'),'1');
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code:'KeyR',key:'r'});
  const c=await run(3);assert.deepEqual(c,b);
  await send('Page.reload',{});
  const d=await run(1);assert.deepEqual(d,b);
  assert.deepEqual(page.logs.filter(s=>/EXCEPTION|error:/.test(s)),[]);
  console.log('Private draw changed motion. Roles, replay and shared link matched.');
}finally{await page.close()}
