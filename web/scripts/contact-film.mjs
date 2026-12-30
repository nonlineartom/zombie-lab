// Frame-by-frame capture of the ordinary four-way lab. Pause on actual
// 5 ms contacts, with poses read from the corresponding 20 ms control step.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,writeFile,link,rename,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import loadMujoco from '@mujoco/mujoco';
import {loadCast} from '../src/hordeWorld.ts';
import {comparison} from '../src/contactRun.mjs';
import {describe} from '../src/huntReview.ts';
import {open} from '../tests/live/chrome.mjs';

const base=process.env.HUNT_URL||'http://localhost:4173';
const output=process.argv[2]||'results/Four_attacks.mp4';
const framesPerSecond=25,w=1600,h=900;
const labels=['Aggressive','Fast','Boisterous','Clever'];
const format=t=>(t/1000).toFixed(3)+' s';
const style=`
:root{font-family:system-ui;background:#0e1719}
body{grid-template-rows:77px minmax(0,1fr) 109px}
header{padding:0 32px;gap:20px;background:#0e1719}
header h1{padding:0 0 0 22px;text-transform:none;letter-spacing:-.7px;font:720 27px/1.26 system-ui;color:#f7f6f1}
#home{font-size:24px;letter-spacing:-1.2px;gap:16px}
#home i{height:25px}
.controls,#next,#lead,#help,#view,#time,#transport,.bout .expand{display:none}
#settings{font:560 17px system-ui;color:#b3c9c6;letter-spacing:.1px}
#clock{min-width:106px;text-align:right;font:700 23px Menlo,monospace;margin-left:4px;color:#fffaf3}
#rate{font:750 13px Menlo,monospace;letter-spacing:1.1px;text-transform:uppercase;color:#ffd9c6;background:#382720;border:1px solid #623e30;border-radius:5px;height:auto;padding:7px 10px}
#grid{gap:4px}
.bout{background:linear-gradient(to bottom,#030a1070,transparent 23%,transparent 68%,#08121392)}
.bout.feature{box-shadow:inset 0 0 0 5px var(--role)}
.bout .tag,.bout .intent,.bout .loss{padding:10px 14px;font-size:19px;gap:10px}
.bout .tag{left:19px;top:17px;font-size:21px}
.bout .intent{left:19px;bottom:17px;letter-spacing:-.2px;border-left-width:4px}
.tag b{font-size:17px;width:26px;height:26px}
.bout .loss{right:19px;top:17px;font-size:19px}
.bout .loss.active{color:#ffd4bc}
footer{grid-template-columns:1fr 685px;gap:34px;padding:0 37px 0 34px;background:#0e1719;border-top:1px solid #2d393c}
#moment{display:grid;gap:4px}
#moment b{font:720 14px Menlo,monospace;color:var(--tag,#9dbebb);text-transform:uppercase;letter-spacing:1.45px}
#moment span{font-weight:640;font-size:25px;letter-spacing:-.42px}
.strip{height:17px;background:linear-gradient(transparent 7px,#3b484b 7px 9px,transparent 9px)}
.strip b{width:17px;height:17px;font-size:12px;right:calc(100% + 8px)}
.strip button{height:17px}
.strip button:after{width:10px;height:12px}
.strip .hold:after{width:9px;height:9px}
.strip .guard:after{width:9px;height:9px;border-width:2px}
#lanes::after{width:2px;bottom:-3px;top:-3px}
`;

function dress(css,description){
  const id=k=>document.getElementById(k),get=k=>document.querySelector(k);
  const attach=(parent,type,name,text)=>{
    const n=document.createElement(type);parent.append(n);
    if(name)n.id=name;
    if(text)n.textContent=text;
    return n;
  };
  attach(document.head,'style',null,css);
  get('h1').textContent='One body, four attacks';
  const header=get('header');
  attach(header,'div','settings',description);
  header.append(id('rate'),id('clock'));
  const info=attach(get('footer'),'div','moment');
  get('footer').prepend(info);
  const tag=attach(info,'b'),line=attach(info,'span');
  const bouts=[...document.querySelectorAll('.bout')];
  const lanes=[...document.querySelectorAll('.strip')];
  id('grid').dispatchEvent(new WheelEvent('wheel',{deltaY:-56}));
  window.displayMoment=async(ms,focus,flag,words)=>{
    const hit=focus>=0;
    if(hit){
      const suffix=(ms/1000).toFixed(3)+' s';
      const b=[...lanes[focus].querySelectorAll('button')].find(e=>e.title.endsWith(suffix));
      if(!b)throw Error('Missing moment at '+suffix);
      b.click();
    }else{
      id('time').value=String(ms);id('time').dispatchEvent(new Event('input'));
    }
    for(const [j,b] of bouts.entries())b.classList.toggle('feature',j===focus);
    id('rate').textContent=hit?'Impact':ms===4400?'Result':'0.5× speed';
    info.style.setProperty('--tag',hit?bouts[focus].style.getPropertyValue('--role'):'#97cbc4');
    tag.textContent=flag;line.textContent=words;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    if(info.offsetHeight>94||line.offsetHeight>42)throw Error('Caption overflow');
    return {clock:id('clock').textContent,hp:bouts.map(b=>b.querySelector('.loss').textContent),
      active:bouts.map(b=>b.querySelector('.intent').textContent)};
  };
  return lanes.map(el=>[...el.querySelectorAll('button')].map(b=>b.title));
}

async function reference(settings){
  const read=f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8');
  const [mj,assets]=await Promise.all([loadMujoco(),loadCast(read,true)]);
  const lab=comparison(mj,assets);
  try{
    const {rows}=lab.run(settings);
    return rows.map(({role,damage,events})=>({role:labels[role],damage,
      events:events.map(e=>({ms:Math.round(e.t*1000),kind:e.kind,side:e.side,damage:e.damage,label:describe(e)}))}));
  }finally{lab.close()}
}
const frameName=j=>String(j).padStart(4,'0')+'.png';

async function capture(dir,query,description,rows,frames){
  const page=await open(base+'/contact.html?'+query,{w,h});
  let count=0;
  try{
    await page.until('document.getElementById("grid")?.getAttribute("aria-busy")==="false"',60000);
    assert.ok(await page.ev('document.getElementById("wait").hidden'));
    const live=await page.ev('('+dress+')('+JSON.stringify(style)+','+JSON.stringify(description)+')');
    assert.deepEqual(live,rows.map(row=>row.events.map(e=>row.role+' · '+e.label+' · '+format(e.ms))));
    await page.ev('displayMoment(0,-1,"","")');
    // A single shared orbit follows the turn in the yard. Use the lab's
    // ordinary mouse controls, leaving the motion and contact data alone.
    const mouse=(type,x,y)=>page.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:1,clickCount:1});
    await mouse('mousePressed',460,240);
    for(const item of frames){
      const {ms,role,flag,words,n}=item;
      const phase=Math.max(0,Math.min(1,(ms-720)/3220));
      const sweep=phase*phase*(3-2*phase);
      const yaw=.095+.09*(ms/4400)+1.62*sweep;
      await mouse('mouseMoved',460+(.23-yaw)/.007,229+12*sweep);
      const observed=await page.ev('displayMoment(...'+JSON.stringify([ms,role,flag,words])+')');
      assert.equal(observed.clock,format(ms));
      assert.deepEqual(observed.hp,rows.map(r=>{
        const d=r.events.reduce((a,e)=>a+(e.ms<=ms?e.damage:0),0);
        return (d?'−':'')+d+' HP';
      }));
      if(role>=0){
        assert.equal(observed.active[role],rows[role].events.find(e=>e.ms===ms).label);
        console.log(count,observed.clock,labels[role],observed.active[role]);
      }
      const first=join(dir,frameName(count++));
      const {data}=await page.send('Page.captureScreenshot',{format:'png'});
      await writeFile(first,Buffer.from(data,'base64'));
      for(let k=1;k<n;k++)await link(first,join(dir,frameName(count++)));
    }
    await page.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:235,y:241,button:'left',buttons:0});
    assert.deepEqual(page.logs,[]);
  }finally{await page.close()}
  return count;
}

const settings={id:'runner',seed:69610,motion:'drift',defend:false};
const query='body=runner&seed=69610&motion=drift&guard=0';
const description='Runner   ·   Drift   ·   Defence off   ·   69610';
const rows=await reference(settings);
const [a,f,b,c]=rows.map(r=>r.events);
const hits=events=>events.filter(e=>e.damage);
assert.deepEqual(rows.map(r=>r.damage),[26,38,29,36]);
assert.equal(Math.min(...rows.map(r=>hits(r.events)[0].ms)),1615);
assert.equal(f[0].label,'Left hand −8 HP');assert.equal(f[0].ms,1615);
assert.equal(b[0].side,0);assert.equal(b[0].kind,'hand');assert.ok(b[0].damage);
assert.equal(b[1].label,'Left grip');assert.equal(b[1].ms-b[0].ms,80);
assert.equal(a[0].label,'Bite −18 HP');
assert.equal(hits(c).length,8);assert.ok(hits(c).every(e=>e.kind==='hand'));
assert.equal(hits(c).slice(0,6).reduce((v,e)=>v+e.damage,0),28);
const highlights=[
  {ms:0,role:-1,flag:'Matched start',words:'The same Runner starts from one pose in four roles.'},
  {ms:f[0].ms,role:1,flag:'Fast   /   First contact',words:'Fast strikes first with the left hand and takes 8 HP.'},
  {ms:b[1].ms,role:2,flag:'Boisterous   /   Grip',words:'The left hand takes hold 80 ms after the hit.'},
  {ms:a[0].ms,role:0,flag:'Aggressive   /   Bite',words:'One bite takes 18 HP.'},
  {ms:hits(c)[5].ms,role:3,flag:'Clever   /   Follow-up',words:'Six hand strikes have taken 28 HP.'},
  {ms:4400,role:-1,flag:'After 4.4 seconds',words:'Clever lands eight hits. Fast deals the most damage.'},
];
const timeline=[];
for(let ms=0;ms<=4400;ms+=20){
  if(ms===4400)continue;
  if(!highlights.some(m=>m.role>=0&&m.ms===ms)){
    timeline.push({...highlights.findLast(m=>m.ms<=ms),ms,role:-1,n:1});
  }
}
for(const item of highlights.slice(1))timeline.push({...item,n:item.ms===4400?50:43});
timeline.sort((a,b)=>a.ms-b.ms);
assert.ok(timeline.every((v,i)=>i===0||v.ms>timeline[i-1].ms));
await mkdir(process.env.STILLS?output:dirname(output),{recursive:true});
if(process.env.STILLS){
  const picks=timeline.filter(r=>r.n>1||[0,1280,2000,3080].includes(r.ms));
  await capture(output,query,description,rows,picks.map(o=>({...o,n:1})));
}else{
  const temp=await mkdtemp(join(dirname(output),'contact-film-'));
  try{
    const n=await capture(temp,query,description,rows,timeline);
    const file=join(temp,'movie.mp4');
    execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-framerate',String(framesPerSecond),
      '-i',join(temp,'%04d.png'),'-an','-c:v','libx264','-threads','3','-crf','17','-preset','medium',
      '-pix_fmt','yuv420p','-movflags','+faststart',file]);
    const {streams:[v]}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',file]));
    assert.equal(v.width,w);assert.equal(v.height,h);assert.equal(+v.nb_frames,n);
    assert.equal(v.r_frame_rate,framesPerSecond+'/1');
    let frame=0;
    const moments=timeline.flatMap(t=>{
      const start=frame;frame+=t.n;
      return t.n>1?[{frame:start,frames:t.n,ms:t.ms,role:t.role,caption:t.words}]:[];
    });
    assert.equal(frame,n);
    const info={settings,query,frames:n,fps:framesPerSecond,seconds:n/framesPerSecond,
      note:'Silent. Half speed with pauses at four recorded impacts. Poses at an impact use the end of that 20 ms control step.',moments,rows};
    await writeFile(file+'.json',JSON.stringify(info,null,2)+'\n');
    await rename(file,output);await rename(file+'.json',output+'.json');
    console.log('Verified',output,n,'frames',info.seconds,'seconds and all',rows.reduce((sum,r)=>sum+r.events.length,0),'contacts.');
  }finally{await rm(temp,{recursive:true,force:true})}
}
