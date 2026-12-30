// Follow a link from the offline draw viewer to the real lab. The
// browser decides every movement again. Keep all 26 roles pinned as
// the player steps through the eight draws, then test reset and pace.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {open} from './chrome.mjs';

const base=process.env.HUNT_URL||'http://127.0.0.1:4173';
const [file='../evidence/hunt/Eight_draws.html',choice='2']=process.argv.slice(2);
assert.ok(/^[1-9][0-9]*$/.test(choice)&&Number(choice)<=80);
async function example(){
  const app=await open(pathToFileURL(file).href+'#layout='+choice);
  try{
    await app.until('document.querySelector("#jump a")');
    assert.equal(await app.ev('start+1'),Number(choice));
    return await app.ev('({row:current,url:document.querySelector("#jump a").href})');
  }finally{await app.close()}
}
const {row,url}=await example();
const link=new URL(url);
assert.equal(link.searchParams.get('seed'),String(row.task.seed));
assert.equal(row.task.pattern,null,'Choose a layout with an evasive player');
console.log('Checking layout',choice,'on seed',row.task.seed);
const before=`window.attempts=[];
const Standard=window.Worker;
window.Worker=class extends Standard{
  constructor(...args){
    super(...args);
    this.addEventListener('message',e=>{
      for(const f of e.data.frames||[]){
        if(!f.hunt)continue;
        if(f.t===0)attempts.push({initial:[...f.pos],roles:Array.from(f.hunt.roles,r=>'afbc'[r]).join(''),hp:100,hits:[]});
        const item=attempts.at(-1);
        if(!item||item.end)continue;
        for(const v of f.impacts||[]){
          if(!item.hp||!v.damage)continue;
          const loss=Math.min(item.hp,v.damage);
          item.hp-=loss;
          item.hits.push([Math.round(v.t*1000),v.i,v.kind,loss]);
        }
        if(f.t>=15.9999)item.end=[...f.pos];
      }
    });
  }
};`;
const page=await open(base+link.pathname+link.search,{before,w:1080,h:740});
const {ev,until}=page;
const frame='document.querySelector("iframe").contentWindow';
const inside=js=>ev('(()=>{const w='+frame+',doc=w.document;'+js+'})()');
const press=(code,shift=false)=>inside('w.dispatchEvent(new w.KeyboardEvent("keydown",{code:"'+code+'",shiftKey:'+shift+'}))');
let pose,count=0;
async function compare(expected,draw,surges=true){
  count++;
  await until(frame+'.attempts?.length==='+count+'&&'+frame+'.attempts.at(-1).end',150000);
  const actual=await inside('return w.attempts.at(-1)');
  const q=new URL(await ev('location.href')).searchParams;
  pose??=actual.initial;
  assert.deepEqual(actual.initial,pose);assert.equal(actual.roles,expected.roles);
  assert.deepEqual(actual.hits,expected.hits);
  assert.equal(+q.get('shuffle'),draw);
  assert.equal(q.has('surges'),surges);
  assert.equal(q.has('scatter'),row.task.scatter);
  assert.equal(q.get('roles'),draw?row.surges.initial.roles:null);
  console.log('Draw',draw+1,surges?'surges':'usual',actual.hits.length,'hits · first',actual.hits[0]?.slice(0,3));
  return actual;
}
try{
  const seq=[row.surges.initial,...row.surges.fixed];
  let last;
  for(const [draw,saved] of seq.entries()){
    if(draw)await press('KeyU',true);
    last=await compare(saved,draw);
  }
  await press('KeyR');
  assert.deepEqual(await compare(seq[7],7),last);
  await press('KeyZ');
  await compare(row.usual.fixed[6],7,false);
  assert.deepEqual(page.logs.filter(s=>/EXCEPTION|error:/.test(s)),[]);
  console.log('All eight draws, every hit, locked roles, final poses on reset and the pace switch matched.');
}finally{await page.close()}
