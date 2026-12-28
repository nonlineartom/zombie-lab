// The motion comes from an uninterrupted MuJoCo rollout. Score one complete
// stride for suitability as a repeated sample only after the trial ends.
import {runner,mutate,rng,sense,delta2} from './sprint-learn.mjs';
import {read,save} from './sprint-lab.mjs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const sat=x=>Math.max(0,Math.min(1,x));
const dt=.02;
export async function evaluate(cfg,{ticks=185,flight=.026,close=1,goal=2.08,margin=5,stand=0,pressure=0}={}){
  const lab=await runner(cfg),{d,s}=lab;
  const bank=n=>new Float64Array(ticks*n);
  const X=bank(45),Q=bank(60),H=bank(2),W=bank(1),U=bank(1),T=bank(1),F=bank(1);
  const record=({k,L,R,p})=>{
    X.set(d.xpos.subarray(3*s.pelvis),k*45);Q.set(d.xquat.subarray(4*s.pelvis),k*60);
    H[k*2]=L;H[k*2+1]=R;W[k]=p;U[k]=s.pelvisR()[8];
    T[k]=s.posture().head/s.restHead;
    const f=d.sensordata;
    F[k]=(f[2]+f[3]+f[5]+f[6])/(s.totalMass*9.81);
  };
  function seam(a,b){
    const dx=X[b*45]-X[a*45],dy=X[b*45+1]-X[a*45+1];
    let dist=0,peak=0,feet=0,v=0,angle=0;
    for(let h=0;h<15;h++){
      let d2=0,dv=0,q=0;
      for(let k=0;k<3;k++){
        const i=a*45+h*3+k,j=b*45+h*3+k;
        d2+=(X[j]-X[i]-(k===0?dx:k===1?dy:0))**2;
        dv+=(X[j+45]-X[j-45]-X[i+45]+X[i-45])**2;
      }
      for(let k=0;k<4;k++)q+=Q[a*60+h*4+k]*Q[b*60+h*4+k];
      dist+=d2;peak=Math.max(peak,d2);v+=dv;
      if(h===11||h===14)feet=Math.max(feet,d2);
      angle+=1-Math.min(1,Math.abs(q));
    }
    const stride=Math.hypot(dx,dy);
    return {a,b,dx,dy,stride,pace:stride/((b-a)*dt),rms:Math.sqrt(dist/15),max:Math.sqrt(peak),
      feet:Math.sqrt(feet),angle:Math.sqrt(8*angle/15),v:Math.sqrt(v/15)/(2*dt)};
  }
  function trial(weights){
    const run=lab.roll(weights,ticks,record),c=run.contacts;
    let score=-20+run.n/ticks+run.steps*.2,cycle=null;
    for(let k=2;k<c.length;k++){
      const [a,side]=c[k-2],[m,s1,l1,t1]=c[k-1],[b,s2,l2,t2]=c[k];
      if(side!==s2||s1===side||Math.min(m-a,b-m)<10||Math.max(m-a,b-m)>26||b+margin>=run.n)continue;
      let l=0,r=0,up=1,power=0,peak=0,h=0,head=1,unload1=0,unload2=0;
      for(let i=a;i<b;i++){
        l=Math.max(l,H[2*i]);r=Math.max(r,H[2*i+1]);up=Math.min(up,U[i]);
        power+=W[i];peak=Math.max(peak,W[i]);h+=X[i*45+2];
        head=Math.min(head,T[i]);
        if(i<m)unload1+=sat(1-F[i]*1.5);
        else unload2+=sat(1-F[i]*1.5);
      }
      power/=b-a;h/=b-a;
      const air=sat(l1/flight)+sat(l2/flight)+1.8*sat(Math.min(l1,l2)/flight)
        +.40*(sat(t1/4)+sat(t2/4))+.25*sat(Math.min(t1,t2)/3);
      const effort=.09*Math.max(0,power-11)+.025*Math.max(0,peak-40);
      const base=air+pressure*(sat(unload1/4)+sat(unload2/4)+sat(Math.min(unload1,unload2)/3))
        +.42*sat(Math.min(l,r)/.15)-effort-stand*Math.max(0,.753-head)
        -5*Math.max(0,.91-up)-3*Math.max(0,s.restPelvis-.09-h)
        -.037*Math.abs(2*m-a-b)+.06*sat((run.n-b)/15);
      // Compare phase-equivalent cuts in the two stances. Keep both
      // weight transfers inside the candidate and both ends on the ground.
      for(let ia=0;ia<=6;ia++)for(let e=-1;e<=1;e++){
        const x=a+ia,y=b+ia+e;
        if(y+1>=run.n||y<b||H[2*x+side]>.001||H[2*y+side]>.001)continue;
        const z=seam(x,y),err=6*z.rms+1.5*z.max+1.6*z.feet+.75*z.angle+.31*z.v;
        const rank=base-2.6*Math.max(0,goal-z.pace)-.9*Math.max(0,z.pace-2.35)
          -2.7*Math.max(0,1.82-z.pace)-.4*Math.abs(z.dy)-close*err;
        if(rank>score){
          score=rank;
          cycle={...z,side,m,l1,l2,t1,t2,l,r,up,power,peak,err,air};
        }
      }
    }
    return {score,cycle,run};
  }
  return {lab,trial,X,Q,H,W,U,T};
}
export async function fitReflex(cfg,base,width,src){
  assert(cfg.boost&&!cfg.reflex);
  const env=await runner(cfg),rows=[];
  env.roll(base,src.opts.ticks,({k})=>{if(k>=src.cycle.a-9&&k<src.cycle.b)rows.push(sense(env))});
  const units=[rows.at(-1)];
  while(units.length<24){
    let max=0,next;
    for(const x of rows){
      const d=Math.min(...units.map(y=>delta2(x,y)));
      if(d>max){max=d;next=x}
    }
    if(max<.20*width)break;
    units.push(next);
  }
  cfg.reflex={units,width,base};
}
function refine(u,z,w,sigma){
  const weights=w.slice();
  for(let k=0,n=1+Math.floor(4*u()**3);k<n;k++){
    const i=Math.floor(u()*(w.length/26))*26;
    const [a,b]=[[0,6],[6,14],[14,20],[20,26],[0,26]][Math.floor(u()*5)];
    for(let j=a;j<b;j++)if(u()<.57)weights[i+j]=Math.max(-.75,Math.min(.75,weights[i+j]+sigma*z()));
  }
  return weights;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [name,raw]=process.argv.slice(2),opts=JSON.parse(raw);
  const {source,seed=3456,amp=.04,count=1600,boost,width}=opts,src=await read(source),{cfg,weights:w}=src;
  if(boost){assert(!cfg.boost);cfg.boost={base:w,threshold:boost}}
  if(opts.lean!==undefined)cfg.lean=opts.lean;
  if(width)await fitReflex(cfg,w,width,src);
  const init=width?Array(26*cfg.reflex.units.length).fill(0):boost?w.map(()=>0):w;
  const {trial}=await evaluate(cfg,opts),top=[],archive=new Map(),start=performance.now(),{u,z}=rng(seed);
  for(let j=0;j<count;j++){
    const pick=()=>top[Math.floor(u()**2*Math.min(top.length,12))]?.weights??init;
    const from=!j||u()<.03?init:u()<.14?[...archive.values()][Math.floor(u()*archive.size)].weights:pick();
    const sigma=amp*(.07+u()**2*1.7)*(1-.8*j/count);
    const weights=!j?init:cfg.reflex?refine(u,z,from,sigma):mutate(u,z,from,u()<.10?pick():null,sigma,u()<.63?3:u()<.8?7:10);
    const {score,cycle:c,run}=trial(weights),row={j,weights,score,cycle:c};
    if(c){
      const key=[Math.floor(c.pace*5),Math.round(c.air),Math.floor(c.err*2),c.side].join('_');
      if(!archive.has(key)||score>archive.get(key).score)archive.set(key,row);
    }else if(!archive.size)archive.set('-',row);
    if(!top.length||score>top[0].score){
      await save(name,{...row,opts,cfg,run});
      console.log(j,...[score,c?.a,c?.b,c?.pace,c?.l1*1e3,c?.l2*1e3,c?.t1,c?.t2,c?.rms*1e3,c?.max*1e3,c?.v,c?.power,(performance.now()-start)/1e3].map(v=>+Number(v).toFixed(3)));
    }
    if(!top.some(row=>row.score===score)){
      top.push(row);top.sort((x,y)=>y.score-x.score);top.length=Math.min(top.length,20);
    }
  }
  assert.deepEqual(trial(top[0].weights).cycle,top[0].cycle);
  console.log('exact',count,archive.size,'outcomes',((performance.now()-start)/1e3).toFixed(1));
}
