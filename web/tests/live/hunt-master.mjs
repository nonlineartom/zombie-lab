// Verify the real master -> horde frame -> full-screen handoff and an
// independent reload of the shared draw. The page keeps the camera's
// subject, the formation and the seed. The simulation starts at t=0.
import assert from 'node:assert/strict';
import {open} from './chrome.mjs';
import {huntLink} from '../../src/huntLink.ts';
import {yardHunt,districtHunt} from '../../src/huntScenes.ts';

const attack=new URLSearchParams('hunt=other&film=x&crowd=6000&cast=all&node&seed=oops&who=7&near=404&uniform&fixed');
const clean=new URLSearchParams(huntLink(yardHunt,attack).query);
assert.equal(clean.get('hunt'),'mixed');
for(const key of ['film','node','crowd','cast','who','handoff','near','uniform','fixed'])assert.ok(!clean.has(key));
assert.equal(clean.get('seed'),'972');
const custom=new URLSearchParams(huntLink(districtHunt,attack).query);
assert.equal(custom.get('crowd'),'6000');
assert.equal(custom.get('near'),'23');
assert.ok(custom.has('uniform')&&!custom.has('waves')&&!custom.has('handoff')&&!custom.has('forward'));
const fixed=huntLink(districtHunt,new URLSearchParams('fixed&near=17&uniform&hunt=wild'));
assert.equal(new URLSearchParams(fixed.query).get('near'),'17');
assert.deepEqual(huntLink(districtHunt,new URLSearchParams(fixed.suffix)),fixed);

const base=process.env.HUNT_URL||'http://127.0.0.1:4173';
const page=await open(base+'/master.html?scene=hunt',{w:1440,h:900});
const {ev,until,send}=page;
const inner='document.querySelector("iframe").contentDocument';
const loaded=async (mode,n)=>{
  await until('location.search.includes("scene='+mode+'")&&'+inner+'.querySelector("#load")?.hidden&&'+
    inner+'.querySelectorAll("#hunt-tags span").length==='+n,60000);
};
const full=async()=>new URL(await ev('document.querySelector("#play-crowd").href'));
const inside=async js=>ev('(()=>{const doc='+inner+';'+js+'})()');
const click=async selector=>inside('doc.querySelector('+JSON.stringify(selector)+').click()');
const toggle=async (selector,query)=>{await click(selector);await until('location.search.includes('+JSON.stringify(query)+')')};
try{
  await loaded('hunt',11);
  await inside('let m=doc.querySelector("#mix");m.value="wild";m.dispatchEvent(new Event("change"))');
  await until('location.search.includes("hunt=wild")');
  await toggle('#reshuffle','shuffle=1');
  await toggle('#relay','quiet=1');
  await toggle('#tags','untagged=1');
  await toggle('#cover-toggle','sight=1');
  await toggle('#new','seed=973');
  await toggle('#roles button:first-child','view=close');
  await until('!'+inner+'.querySelector("#assign").hidden');
  await toggle('#assign button:nth-of-type(3)','roles=');
  await until(inner+'.querySelector("#assign button:nth-of-type(3)").getAttribute("aria-pressed")==="true"');
  const url=await full(),want=await ev('location.href');
  assert.equal(url.pathname,'/horde.html');
  for(const field of ['hunt','shuffle','quiet','untagged','sight','view','who','seed','roles']){
    const value=new URL(want).searchParams.get(field);
    assert.ok(value);
    assert.equal(url.searchParams.get(field),value);
  }
  await ev('document.querySelector("[data-scene=ambush]").click()');
  await loaded('ambush',4);
  assert.equal((await full()).searchParams.get('cast'),'ambush');
  await toggle('#ambush button:nth-of-type(2)','team=1');
  await loaded('ambush',4);
  assert.equal((await full()).searchParams.get('team'),'1');
  // A held-out farmer layout. Pin the network's roles via Shift-click,
  // then confirm the shared query preserves both the order and new draw.
  await send('Page.navigate',{url:base+'/master.html?scene=ambush&hunt=adaptive&team=1&seed=142348737'});
  await loaded('ambush',4);
  await until(inner+'.querySelector("#mix")?.value==="adaptive"&&'+inner+'.querySelector("#time").textContent>="00:01"');
  assert.equal((await full()).searchParams.get('hunt'),'adaptive');
  await inside('doc.querySelector("#reshuffle").dispatchEvent(new MouseEvent("click",{shiftKey:true}))');
  await until('location.search.includes("roles=bfac")&&location.search.includes("shuffle=1")');
  assert.equal((await full()).searchParams.get('roles'),'bfac');
  await send('Page.reload',{});
  await loaded('ambush',4);
  await until(inner+'.querySelector("#mix")?.value==="custom"&&'+inner+'.querySelector("#time").textContent>="00:01"');
  assert.equal((await full()).searchParams.get('hunt'),'adaptive');
  await click('#reshuffle');
  await until('!location.search.includes("roles=")&&'+inner+'.querySelector("#mix").value==="adaptive"');
  assert.notEqual((await full()).searchParams.get('shuffle'),'1');
  await ev('document.querySelector("[data-scene=full-hunt]").click()');
  await loaded('full-hunt',26);
  assert.equal((await full()).searchParams.get('cast'),'all');
  await toggle('#surges','surges=1');
  await toggle('#phase-share','soloTiming=1');
  assert.equal((await full()).searchParams.get('soloTiming'),'1');
  await send('Page.reload',{});
  await loaded('full-hunt',26);
  await until(inner+'.querySelector("#phase-share")?.textContent==="Solo"');
  assert.equal((await full()).searchParams.get('surges'),'1');
  await click('#phase-share');
  await until('!location.search.includes("soloTiming=")');
  assert.equal(await inside('return doc.querySelector("#phase-share").textContent'),'Shared');
  await click('#surges');
  await until('!location.search.includes("surges=")');
  assert.ok(!(await full()).searchParams.has('surges'));
  await ev('document.querySelector("[data-scene=district]").click()');
  await loaded('district',23);
  assert.equal((await full()).searchParams.get('crowd'),'1000');
  assert.ok((await full()).searchParams.has('handoff'));
  await toggle('#surges','surges=1');
  await until(inner+'.querySelector("#rushing").textContent.includes("rushing")',60000);
  assert.equal((await full()).searchParams.get('surges'),'1');
  await toggle('#fixed-pool','fixed=1');
  await loaded('district',23);
  assert.ok(!(await full()).searchParams.has('handoff'));
  await toggle('#budget a:nth-of-type(2)','near=17');
  await loaded('district',17);
  assert.equal((await full()).searchParams.get('near'),'17');
  assert.equal((await full()).searchParams.get('surges'),'1');
  await click('#dynamic-pool');
  await until('location.search.includes("view=eyes")&&!location.search.includes("fixed=")',60000);
  await loaded('district',17);
  assert.ok((await full()).searchParams.has('handoff'));
  assert.equal(await inside('return doc.querySelector("#surges").getAttribute("aria-pressed")'),'true');
  await click('#surges');
  await until('!location.search.includes("surges=")');
  assert.ok(!(await full()).searchParams.has('surges'));
  await send('Page.navigate',{url:want});
  await loaded('hunt',11);
  await until(inner+'.querySelector("#mix")?.value==="custom"');
  await until(inner+'.querySelector("#assign button:nth-of-type(3)").getAttribute("aria-pressed")==="true"');
  assert.equal((await full()).href,url.href);
  assert.equal(await inside('return doc.querySelector("#relay").getAttribute("aria-pressed")'),'false');
  assert.equal(await inside('return doc.querySelector("#tags").getAttribute("aria-pressed")'),'false');
  await send('Page.navigate',{url:url.href});
  await until('document.querySelector("#load")?.hidden&&document.querySelector("#mix")?.value==="custom"',60000);
  await until('document.querySelector("#assign button:nth-of-type(3)").getAttribute("aria-pressed")==="true"');
  assert.equal(await ev('new URL(location.href).searchParams.get("who")'),url.searchParams.get('who'));
  assert.equal(await ev('document.querySelector("#relay").getAttribute("aria-pressed")'),'false');
  assert.equal(await ev('document.querySelector("#cover-toggle").getAttribute("aria-pressed")'),'true');
  console.log('Master, all four hunts, full-screen link and reload passed',want);
}finally{await page.close()}
