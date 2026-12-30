// Match the four real role buttons against the offline recordings. The
// live worker emits every 5 ms impact, even between two rendered frames.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {open} from './chrome.mjs';
import {fullHunt} from '../../src/huntScenes.ts';

const html=await readFile(new URL('../../../evidence/hunt/Pack_replay.html',import.meta.url),'utf8');
const {sets}=JSON.parse(html.split('id="trials">')[1].split('</script>')[0]);
const {modes,entries}=sets.find(s=>s.single);
const scene=entries.find(s=>s.seed===327219535);
assert.ok(!scene.pattern&&!scene.scatter&&scene.who===0&&scene.mode==='hunt');
const q=new URLSearchParams(fullHunt);
q.set('seed',String(scene.seed));q.set('view','close');q.set('who','0');
const base=process.env.HUNT_URL||'http://127.0.0.1:4173';
const before=`window.edits=[];
const Standard=window.Worker;
window.Worker=class extends Standard {
  constructor(...args){
    super(...args);
    this.addEventListener('message',e=>{
      for(const f of e.data.frames||[]){
        if(!f.hunt)continue;
        if(f.t===0)edits.push({roles:[...f.hunt.roles],pose:[...f.pos],events:[]});
        const r=edits.at(-1);
        if(!r||r.done)continue;
        for(const h of f.impacts||[])r.events.push([Math.round(h.t*1000),h.i,h.kind,h.damage,Math.round(100*h.x),Math.round(100*h.y)]);
        if(f.t>=${scene.seconds}-.00001)r.done=true;
      }
    });
  }
};`;
const page=await open(base+'/horde.html?'+q,{before,w:960,h:650});
const {until,ev}=page;
try{
  let pose,n=0,contacts=0;
  for(const k of ['b','a','f','c']){
    if(n)await ev('document.querySelectorAll("#assign button")['+modes.indexOf(k)+'].click()');
    n++;
    await until('edits.length==='+n+'&&edits.at(-1).done&&!document.querySelector("#assign").hidden',180000);
    const row=await ev('edits.at(-1)'),saved=scene.routes[1][k];
    pose??=row.pose;
    assert.deepEqual(row.pose,pose);
    assert.deepEqual(row.roles,saved.roles);
    const order=row.roles.map(i=>modes[i]).join('');
    assert.equal(order,k+scene.base.slice(1));
    if(n>1)assert.equal(new URL(await ev('location.href')).searchParams.get('roles'),order);
    assert.deepEqual(row.events,saved.events);
    contacts+=row.events.length;
    console.log('Office worker',k,'first hit',row.events.find(e=>e[3])?.slice(0,4));
  }
  assert.deepEqual(page.logs.filter(s=>/EXCEPTION|error:/.test(s)),[]);
  console.log(contacts,'live contacts and all 26 roles matched the offline replay in four chases.');
}finally{await page.close()}
