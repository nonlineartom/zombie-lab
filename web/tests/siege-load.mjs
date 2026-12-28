// Independent checks against MuJoCo contacts, including right at the peak.
// This test never consumes the graph to choose the joint action or location.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkStart,checkEnd,laboratory,encode} from '../training/siege.mjs';
import {mixedRigs,extraRigs,bigRigs} from '../src/packIntent.ts';
import {DECK} from '../src/platform.ts';
const lab=await laboratory();
const read=async n=>JSON.parse(await readFile(new URL('../public/'+n+'.json',import.meta.url)));
const assembly=[0,1,2,3,4,5,6,7,8,9,10,...mixedRigs];
const standard=[...assembly.slice(0,11),...extraRigs];
const mixed={mode:'tangle',assembly,dense:true,policy:'platform',brace:true};
const close=(a,b,e=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=e,a+' ≠ '+b);

function independent(h){
  const {data:d,mj,model:m,sims:s}=h.pack,n=s.length;
  const body=s[0].geomBody;
  const rigs=new Map(s.map((v,i)=>[v.pelvis,i]));
  const owner=g=>rigs.get(s[0].bodyRoot[body[g]]);
  const names=Array.from(body,g=>mj.mj_id2name(m,1,g)?.replace(/_p\d+$/,'')??'');
  const force=new mj.DoubleBuffer(6),history=[];
  const k0=s[5].rootQ;
  let height=-1,highest=null,span=0,duration=0,maxChain=0,chain=null,firstTouch=null,simultaneous=0;
  const peakPower=s.map(()=>0);
  let pulses=0,steps=0,touchCount=0,handTime=0,handSpan=0,handLongest=0,armImpulse=0;
  let checkedPalm=0;
  const original=h.pack.step.bind(h.pack);
  let min=Infinity,max=-Infinity,snap=0,travel=null;
  h.pack.step=(...args)=>{
    original(...args);steps++;
    const contacts=d.contact,control=(steps%4===0),links=new Map();
    let palm=0;
    let share=0,on=-1,part='',other='',contactZ=0,dominant=0,loaded=false,atPlayer=-1;
    for(let k=0;k<d.ncon;k++){
      const c=contacts.get(k);
      try{
        if(c.dist>0)continue;
        const ga=c.geom1,gb=c.geom2,a=owner(ga),b=owner(gb);
        if(a===b)continue;
        if(a===undefined||b===undefined){
          if(body[ga]===s[0].playerBody||body[gb]===s[0].playerBody){
            mj.mj_contactForce(m,d,k,force);
            const normal=force.GetView()[0];
            if(normal>.001){
              const g=a===undefined?gb:ga;
              atPlayer=owner(g);
              firstTouch??={i:atPlayer,t:d.time,part:names[g],normal,z:c.pos[2]};touchCount++;
            }
          }
          continue;
        }
        const f=c.frame;
        if(Math.abs(f[2])<=.35||c.pos[2]<=.12)continue;
        const plus=f[2]>0,i=plus?b:a,j=plus?a:b,up=names[plus?gb:ga],base=names[plus?ga:gb];
        mj.mj_contactForce(m,d,k,force);const w=force.GetView();
        const newtons=(plus?1:-1)*(w[0]*f[2]+w[1]*f[5]+w[2]*f[8]);
        if(!(newtons>0))continue;
        const load=newtons/(s[i].totalMass*9.81);
        if(i===5&&j===19&&up==='l_hand'&&base==='chest'&&c.pos[2]>.5)palm+=load;
        if(i===8&&/thigh/.test(up)&&/head/.test(base))loaded=true;
        if(!/foot|shin|thigh|pelvis|chest/.test(up)||!/head|pelvis|chest|upper_arm|thigh|shin/.test(base))continue;
        const key=i*n+j;
        const row=links.get(key)??{sum:0,strongest:0,sole:0,z:0,i,j};
        row.sum+=load;
        if(row.strongest<load){row.strongest=load;row.z=c.pos[2]}
        if(up.includes('foot')){
          row.sole+=load;
          if(i===5){
            share+=load;
            if(load>dominant){dominant=load;part=up;other=base;contactZ=c.pos[2];on=j}
          }
        }
        links.set(key,row);
      }finally{c.delete()}
    }
    contacts.delete();
    if(atPlayer===8&&loaded)simultaneous++;
    if(palm>=.15&&s[5].posture().up){
      handTime+=s[5].dt;handSpan+=s[5].dt;handLongest=Math.max(handLongest,handSpan);
      armImpulse+=palm*s[5].totalMass*9.81*s[5].dt;
    }else handSpan=0;
    checkedPalm=palm;
    if(share>=.15&&s[5].posture().up){
      pulses++;span+=s[5].dt;duration=Math.max(duration,span);
      const z=d.qpos[k0+2]-m.qpos0[k0+2];
      if(z>height||!highest){height=z;highest={t:d.time,z,on,part,other,contactZ,share}}
    }else span=0;
    if(!control)return;
    min=Math.min(min,d.qpos[k0+2]);max=Math.max(max,d.qpos[k0+2]);
    for(const [k,l] of links)if(d.qpos[s[l.i].rootQ+2]<d.qpos[s[l.j].rootQ+2]+.08)links.delete(k);
    history.push(links);if(history.length>3)history.shift();
    for(let i=0;i<n;i++)peakPower[i]=Math.max(peakPower[i],s[i].effort().power);
    // The two free player planar drives have no MuJoCo force range.
    // All character motors must have one, and be within it.
    for(const a of s)for(let k=0;k<a.nAct;k++){
      const j=a.firstMotor+k,f=d.actuator_force[j];
      assert.equal(m.actuator_forcelimited[j],1);
      assert(f>=m.actuator_forcerange[j*2]-1e-4&&f<=m.actuator_forcerange[j*2+1]+1e-4,JSON.stringify({t:d.time,j,f,range:m.actuator_forcerange.slice(j*2,j*2+2),limited:m.actuator_forcelimited[j]}));
    }
    assert(d.xfrc_applied.every(v=>v===0)&&d.qfrc_applied.every(v=>v===0));
    if(n===23){
      const x=d.qpos[s[8].rootQ],y=d.qpos[s[8].rootQ+1],bx=d.qpos[s[18].rootQ],by=d.qpos[s[18].rootQ+1];
      const z=links.get(8*n+18);
      if(z?.sole>.15&&s[8].posture().up){
        travel??={x,y,bx,by,t:d.time,advance:0,drift:0,loaded:0};travel.loaded+=.02;
        travel.drift=Math.max(travel.drift,Math.hypot(bx-travel.bx,by-travel.by));
        travel.advance=Math.max(travel.advance,x-travel.x);
      }
    }
  };
  function tick(){
    h.tick();snap++;
    assert.equal(snap*4,steps);
    const {depth,path,hands}=h.trial.stack.stats();
    if(checkedPalm>=.15&&s[5].posture().up){
      const hand=hands.find(a=>a.base===19&&!a.right);
      assert(hand&&hand.share>=checkedPalm-1e-7);
    }
    if(path.length===0){assert.equal(depth,0);return}
    assert.equal(path.length+1,depth);assert.equal(history.length,3);
    const ids=new Set([path[0].top]);
    for(const [k,link] of path.entries()){
      assert(!ids.has(link.base));ids.add(link.base);
      const key=link.top*n+link.base;
      for(const hist of history)assert(hist.get(key)?.sum>=.15);
      const ref=history.at(-1).get(key);close(ref.sum,link.share);close(ref.z,link.z);
      assert.equal(ref.sole>=.15,link.sole);
      if(k){assert.equal(link.top,path[k-1].base);assert(link.z+.045<path[k-1].z)}
    }
    if(depth>maxChain){maxChain=depth;chain={time:h.time,ids:[...ids],z:path.map(l=>l.z)}}
  }
  function finish(){
    force.delete();h.pack.step=original;
    checkEnd(h);assert(peakPower.every(x=>x>0));assert.equal(maxChain,h.trial.stack.stats().peak);
    if(firstTouch){close(h.trial.strike.t,firstTouch.t);assert(firstTouch.z>=DECK.h+.145)}
    else assert.equal(h.trial.strike,null);
    assert(Number.isFinite(min)&&Number.isFinite(max));
    return {steps,handTime,handLongest,armImpulse,peakPower:Math.min(...peakPower),maxChain,chain,highest,duration,pulses,firstTouch,touchCount,simultaneous,travel};
  }
  return {tick,finish};
}

const cases=[
  ['Stampede',{...mixed,mode:'stampede',assembly:standard},4471590,10],
  ['Tangle',mixed,20197917,10],
  ['Step',{...mixed,climb:(await read('teen-step')).layers},20197917,10],
  ['Reach',{...mixed,climb:(await read('teen-rise')).layers},20197917,10],
  ['Transfer',{...mixed,climb:(await read('teen-transfer')).layers},20197917,10],
  ['Group',{...mixed,fit:'tangle-group'},20197917,10],
  ['Catch',{...mixed,fit:'tangle-regain'},20197917,12],
  ['Replant',{...mixed,fit:'tangle-palm'},20197917,13],
  ['Jam',{...mixed,mode:'stampede',senseFeet:true},4420697,15],
  ['Roam',{...mixed,mode:'cell59',senseFeet:true},4420697,15],
  ['FortySeven',{...mixed,mode:'fever',assembly:[...assembly.slice(0,11),...bigRigs],dense:false,press:true,senseFeet:true},4013553,11],
  ['Fever',{...mixed,mode:'fever',climb:(await read('teen-step')).layers},72476317,10],
  ['Reference',{mode:'direct',dense:false},22133,10],
];
let approach,reference;
for(const [tag,opts,seed,length] of cases.filter(c=>!process.argv[2]||c[0]===process.argv[2])){
  const h=await lab(opts);
  try{
    h.reset(seed);const start=checkStart(h);assert.equal(h.trial.h,2.9);
    const q=h.pack.data.qpos.slice(),audit=independent(h);
    for(let i=1;i<=length*50;i++){
      audit.tick();
      if(i===341&&seed===20197917){
        approach??=h.pack.data.qpos.slice();
        assert.deepEqual(h.pack.data.qpos.slice(),approach);
      }
    }
    const trace=audit.finish(),r=h.trial.stats();
    if(tag!=='Reference')assert(!trace.firstTouch&&!r.assisted);
    if(seed===20197917){
      reference??=q;assert.deepEqual(q,reference);
      if(tag==='Tangle'){close(r.stack.teenPeak,.076011);assert.equal(r.bestLift.i,-1)}
      else{
        const b=r.bestLift;
        assert.equal(b.i,5);assert.equal(b.on,15);assert.equal(trace.highest.part,'l_foot');
        assert(trace.highest.other.includes('shin'));assert(trace.duration>.44);
        close(b.lift,({Step:.312842,Reach:.329675,Transfer:.333565,Group:.341698,Catch:.332679,Replant:.332679})[tag]);close(r.stack.teenPeak,b.lift);
        if(tag==='Step'){close(b.t,8.38);assert(b.load>.76&&b.load<.77)}
      }
    }
    if(tag==='Stampede'||tag==='FortySeven'||tag==='Jam')assert.equal(trace.maxChain,5);
    if(tag==='Roam')assert.equal(trace.maxChain,3);
    if(tag==='Transfer')assert(r.stack.teenBases.length>=2);
    if(tag==='Replant'){
      assert.deepEqual(r.stack.teenBases,[15,7]);assert(r.stack.palmBases.includes(19));
      close(r.stack.footTime,3.74);close(r.stack.handTime,1.48);close(r.stack.both,.06);
      close(trace.handLongest,.49);
    }
    if(tag==='Catch'){
      assert.deepEqual(r.stack.teenBases,[15,7]);
      assert(r.stack.palmBases.includes(19));
      assert(r.stack.both>.02);assert(r.stack.handTime>.5);
      close(trace.handLongest,.55);close(trace.handTime,.745);
      close(trace.armImpulse,178.296791,.00001);
    }
    if(tag==='Fever'){assert(trace.travel.advance>.7&&trace.travel.drift<.24);close(r.bestLift.lift,.218718)}
    if(tag==='Reference'){assert.equal(trace.simultaneous,9);close(trace.firstTouch.t,9.44)}
    console.log(encode({tag,seed,start,peak:r.bestLift,teenFoot:r.stack.teenPeak,...trace}));
  }finally{h.dispose()}
}
