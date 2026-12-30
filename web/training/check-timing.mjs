// Make the two exported timing comparisons independently checkable from
// a clean checkout, including strikes too close together for a video frame.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {letters} from '../src/persona.ts';
import {read} from './surge-learn.mjs';
import {archive,fetchStudy} from './surge-release.mjs';
import {verifySurges} from './surge-record.mjs';
import {verifyRecords} from './window-record.mjs';
import {fetchWindows,folder} from './window-study.mjs';

export function checkTiming({events,roles,strides},audit,policy){
  assert.equal(roles.map(j=>letters[j]).join(''),audit.roles);
  const hits=[],links=[],contacts=[];
  let hp=100;
  for(const [ms,i,kind,amount] of events){
    if(!hp)break;
    const damage=Math.min(amount,hp);
    contacts.push([ms,i,kind,damage]);
    if(!amount)continue;
    hits.push([ms,i,damage]);
    hp-=damage;
  }
  for(const [k,row] of strides.entries()){
    if(!row)continue;
    const [mask,neighbours]=row;
    for(const [i,v] of neighbours.entries()){
      if(!(mask&(1<<i)))continue;
      const j=v[3];
      if(j>=0&&(mask&(1<<j)))links.push([k,i,j]);
    }
  }
  const verified=audit.runs[policy];
  if(verified.contacts)assert.deepEqual(contacts,verified.contacts.map(row=>row.slice(0,4)));
  assert.deepEqual(hits,verified.hits);
  assert.deepEqual(links,verified.links);
  return [hits.length,links.length];
}

// The two comparison films use 20 ms of simulation per video frame.
// Cross-check the published contact logs without starting a renderer.
export function checkClip(set,clip){
  const e=set.entries[clip.number-1],{who,other}=e;
  for(const field of ['seed','mode','scatter','who','other'])assert.equal(e[field],clip[field]);
  assert.deepEqual(clip.duo,[e.names[who],e.names[other]]);
  assert.equal(clip.at*1000,e.at);
  assert.equal(clip.frames,25*clip.seconds);
  assert.equal(clip.speed,.5);
  const start=Math.round(1000*clip.start),end=start+20*clip.frames;
  assert.ok(start>=0&&end<=1000*e.seconds&&start<=e.at&&e.at<end);
  assert.deepEqual(clip.summaries.map(s=>s.key),set.modes.slice(0,2));
  for(const [i,item] of clip.summaries.entries()){
    const row=e.routes[1][item.key];
    const within=t=>t>start&&t<=end;
    const health=t=>Math.max(0,100-row.events.reduce((s,r)=>s+(r[0]<=t?r[3]:0),0));
    assert.equal(health(start+20),item.hpAtStart);
    assert.equal(health(end),item.hpAtEnd);
    assert.deepEqual(row.events.filter(r=>within(r[0])),item.contacts);
    let frames=0;
    for(let ms=start+20;ms<=end;ms+=20){
      const r=row.strides[Math.floor(ms/200)];
      if(!r||!(r[0]&(1<<who))||!(r[0]&(1<<other)))continue;
      if(r[1][who][3]===other||r[1][other][3]===who)frames++;
    }
    assert.equal(frames,item.framesTogether);
    if(set.windowed){
      assert.equal(clip.selector,set.learned);
      assert.deepEqual(clip.names,e.names);
      assert.deepEqual(clip.roles,row.roles.map(n=>['Aggressive','Fast','Boisterous','Clever'][n]));
      assert.deepEqual(clip.runs[i],{key:item.key,
        choices:[who,other].map(j=>row.offers[j].map(a=>a.slice(0,2))),
        defenses:row.blocks.filter(b=>within(b.ms))});
    }
  }
}

export function crossCheck(set,audit){
  const bySeed=new Map(audit.data.map(row=>[row.seed,row]));
  let n=0,strikes=0,rushes=0;
  for(const {seed,routes} of set.entries){
    for(const [key,moves] of Object.entries(routes[1])){
      const [a,b]=checkTiming(moves,bySeed.get(seed),key);
      n++;strikes+=a;rushes+=b;
    }
  }
  console.log(set.title,n,'chases,',strikes,'damaging contacts and',rushes,'directed rush observations.');
}
if(import.meta.main){
  const file=process.argv[2]||'../evidence/hunt/Pack_replay.html';
  const raw=await readFile(file,'utf8');
  const rows=JSON.parse(raw.split('id="trials">')[1].split('</script>')[0]);
  const pair=rows.sets.find(s=>s.surge&&!s.windowed);
  assert.ok(pair);
  checkClip(pair,await read('../evidence/hunt/Yard_surges.json'));
  verifySurges(pair,await fetchStudy());
  crossCheck(pair,await read(join(archive,'attacks.json')));
  const offers=rows.sets.find(s=>s.windowed);
  assert.ok(offers);
  checkClip(offers,await read('../evidence/hunt/Join_the_rush.json'));
  const audit=await read(join(folder,'attacks.json'));
  const n=verifyRecords(offers,await fetchWindows(),audit);
  crossCheck(offers,audit);
  console.log('Checked the selected actions by body for',n,'decisions.');
}
