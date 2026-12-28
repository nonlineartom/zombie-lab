// Add a recovery expert without changing any of the installed strides.
// The gate learns which proprioceptive observations precede the fall.
import {read,save} from './sprint-lab.mjs';
import {runner,rng,mutate,N,zero,sense,joints,amp} from './sprint-learn.mjs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const sat=x=>Math.min(1,Math.max(0,x)),clip=x=>Math.min(1,Math.max(-1,x));
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
function features(lab){
  const {s,d,r,v}=lab;
  return [...sense(lab),s.posture().head/s.restHead*4,d.qvel[v+4]*.44,d.qpos[s.jq[1]]*1.2];
}
function fitGate(stable,unstable){
  // Separate the first unstable observations from the convex hull of the
  // previously observed sprint. Frank-Wolfe projection needs no libraries.
  const q=unstable[0].map((_,i)=>unstable.reduce((t,x)=>t+x[i],0)/unstable.length);
  let p=stable.at(-1);
  for(let k=0;k<300;k++){
    const d=q.map((x,j)=>x-p[j]);
    let support=-Infinity,best;
    for(const x of stable){const z=dot(x,d);if(z>support){support=z;best=x}}
    const edge=best.map((x,i)=>x-p[i]);
    const t=sat(dot(edge,d)/Math.max(1e-15,dot(edge,edge)));
    if(t<1e-10)break;
    p=p.map((x,i)=>x+t*edge[i]);
  }
  const w=q.map((x,i)=>x-p[i]),bias=Math.max(...stable.map(x=>dot(x,w)))+1e-8;
  const margin=dot(q,w)-bias;
  assert(margin>0);
  return {w,bias,margin};
}
function checkpoint(lab){
  const {mj,m,d,s,activity}=lab,mask=mj.mjtState.mjSTATE_INTEGRATION.value;
  const buf=new mj.DoubleBuffer(mj.mj_stateSize(m,mask));
  mj.mj_getState(m,d,buf,mask);
  const state=[...buf.GetView()];buf.delete();
  // MuJoCo's integrated state is one substep ahead of the last sensor
  // sample. Keep both so candidate trials see exactly the original input.
  const observed=['xpos','site_xpos','sensordata'].map(key=>[key,d[key].slice()]);
  const fields=['out','tall','toned'].map(key=>[key,s[key]]);
  const prior=s.prevAction.slice(),ctx=s.ctx.slice(),levels=activity();
  return ()=>{
    mj.mj_setState(m,d,state,mask);
    for(const [key,src] of observed)d[key].set(src);
    for(const [key,x] of fields)s[key]=x;
    s.prevAction.set(prior);s.ctx.set(ctx);activity(levels);
  };
}
function servo(lab,gate,weights,{decay=.997,gain=1,teacher=1,speed=1.18}){
  const {s,d,r,v,engine,action}=lab;
  let alert=0;
  const run=new Float32Array(26),x=new Float64Array(N);
  return ()=>{
    const input=features(lab);
    alert=Math.max(alert*decay,sat((dot(input,gate.w)-gate.bias)/gate.margin));
    const a=action();
    if(alert===0)return a;
    run.set(a);
    const recover=engine.act(s.observe(speed+.62*clip(weights.at(-1)),25,0));
    if(teacher!==1)for(let k=0;k<26;k++)recover[k]*=teacher;
    const R=s.pelvisR(),q=d.qpos,V=d.qvel,S=d.sensordata;
    x[0]=1;x[1]=clip(V[v]-1.4);x[2]=clip(V[v+2]);x[3]=clip(R[6]*4);
    x[4]=clip((q[r+2]-s.restPelvis+.09)*5);x[5]=clip(V[v+4]*.5);
    for(let j=0;j<2;j++){
      const side=j?-1:1,h=16+6*j,t=2+3*j,o=j?2:5;
      const p=d.xpos,f=3*(s.pelvis+11+3*j),other=3*(s.pelvis+14-3*j);
      x[6]=clip(side*R[7]*3);x[7]=clip(side*V[v+3]*.5);x[8]=clip(side*V[v+1]*2);
      x[9]=sat(S[t]/420);x[10]=sat(S[t+1]/420);x[11]=sat((S[o]+S[o+1])/420);
      x[12]=clip((p[f]-q[r])*2.3);x[13]=clip((p[f+2]-p[other+2])*4);
      x[14]=clip(q[s.jq[h+1]]-.4);x[15]=clip(q[s.jq[h+2]]*1.7);
      x[16]=clip(V[s.jv[h]]*.2);x[17]=clip(V[s.jv[h+1]]*.14);x[18]=side;
      for(let k=0;k<joints.length;k++){
        let z=0;
        for(let i=0;i<N;i++)z+=x[i]*weights[k*N+i];
        const trunk=k===6||k===7,motor=joints[k]+(trunk?0:j*(k>=8?4:6));
        recover[motor]=clip(recover[motor])+gain*(k===7?side:1)*amp[k]*Math.tanh(z)*(trunk?.5:1);
      }
    }
    for(let i=0;i<26;i++)recover[i]=run[i]+alert*(recover[i]-run[i]);
    return recover;
  };
}
export async function experiment(src,options={}){
  let {look=3,ticks=85,gate,floor=.66}=options;
  const {cfg,weights,cycle:{a}}=src,b=src.cycle.b-(options.trim??0);
  const lab=await runner({...cfg,runout:options.runout}),{s,d,r,v,spec,height}=lab,stable=[],unstable=[],stride=[];
  if(options.runout)assert.deepEqual(lab.roll(weights,src.opts.ticks),src.run);
  function step(x){
    s.setAction(x);
    for(let j=0;j<s.substeps;j++)s.step(0,0,spec.player.walk_force_cap);
  }
  lab.reset(weights);
  for(let k=0;k<=b;k++){
    stable.push(features(lab));step(lab.action());
    if(k>=a)stride.push([d.xpos.slice(),d.xquat.slice()]);
  }
  const restore=checkpoint(lab);
  for(let k=0;k<look;k++){unstable.push(features(lab));step(lab.action())}
  if(!gate)gate=fitGate(stable,unstable);
  function test(w,full=false,duration=ticks,observer){
    const act=servo(lab,gate,w,options);
    if(full){
      lab.reset(weights);
      for(let k=0;k<=b;k++){
        step(act());
        if(k>=a){
          assert.deepEqual(d.xpos,stride[k-a][0]);assert.deepEqual(d.xquat,stride[k-a][1]);
        }
      }
    }else restore();
    const x0=d.qpos[r],y0=d.qpos[r+1];
    let n=0,score=0,up=0,high=0,energy=0,worst=1,peak=0,flight=0,balance=0;
    for(let k=0;k<duration;k++){
      step(act());
      const {head,low,up:standing}=s.posture(),h=head/s.restHead,p=d.qpos[r+2]/s.restPelvis;
      const z=s.pelvisR()[8],pace=d.qvel[v],power=s.effort().power;
      if(observer)observer(lab,k);
      if(low||p<floor||z<.62||s.out>0)break;
      if(standing)up++;
      if(Math.min(height(0),height(1))>.004)flight++;
      n++;peak=Math.max(peak,power);energy+=power;worst=Math.min(worst,p);
      balance+=sat((h-.58)*4)*sat((p-.64)*5);
      high=Math.max(high,h);
      score+=1+.24*sat((p-.65)*5)+.22*sat((h-.56)*5)+.17*sat((pace-.65)/1.28)
        -.12*Math.max(0,pace-2.55)-.025*Math.max(0,power-17);
    }
    const dx=d.qpos[r]-x0,dy=d.qpos[r+1]-y0;
    score+=3*dx-4*Math.abs(dy)+.26*up+.1*flight+balance*.2;
    return {n,score,up,dx,dy,worst,peak,high,energy:energy/Math.max(1,n),flight};
  }
  return {test,gate};
}
async function continuation(check){
  const rows=check?await read('recovery'):await Promise.all(['catch-0','catch-3'].map(read));
  const all=await read('published');
  const report=[];
  for(const row of rows){
    const {weights,opts,gate}=row,src=all.find(x=>x.cfg.rig===opts.rig);
    const {test}=await experiment(src,{...opts,runout:true,gate});
    let nonFoot=0,maxY=0,endX=0;
    const result=test(weights,true,520,({s,d,r})=>{
      const {load}=s.scanContacts();
      nonFoot=Math.max(nonFoot,...load.subarray(2));
      maxY=Math.max(maxY,Math.abs(d.qpos[r+1]));endX=d.qpos[r];
    });
    assert.equal(result.n,520);
    assert(nonFoot<1&&maxY<11&&endX<24);
    report.push({rig:opts.rig,branchedBeforeEnd:(opts.trim??0)*.02,seconds:10.4,nonFoot,maxY,endX,...result});
  }
  if(check)assert.deepEqual(report,await read('continuation'));
  else{await save('recovery',rows);await save('continuation',report)}
  console.log(report);
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href&&['--verify','--publish'].includes(process.argv[2])){
  await continuation(process.argv[2]==='--verify');
}else if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [name,raw]=process.argv.slice(2),opts=JSON.parse(raw);
  const {rig,seed=85734,source,amp=.12,count=2200}=opts,src=(await read('published')).find(x=>x.cfg.rig===rig);
  const {test,gate}=await experiment(src,opts),{u,z}=rng(seed),start=performance.now();
  const init=source?(await read(source)).weights:zero(),top=[];
  assert.deepEqual(test(init),test(init,true));
  for(let j=0;j<count;j++){
    const pick=()=>top[Math.floor(u()**2*Math.min(top.length,16))]?.weights??init;
    const weights=j?mutate(u,z,u()<.06?init:pick(),u()<.1?pick():null,amp*(.19+u()**2*2.1)*(1-.83*j/count),u()<.4?3:u()<.6?7:10):init;
    const result=test(weights),row={j,weights,result,gate,opts};
    if(!top.length||result.score>top[0].result.score){
      await save(name,row);
      console.log(j,...[result.n,result.score,result.dx,result.dy,result.up,result.worst,result.flight,result.energy,(performance.now()-start)/1e3].map(x=>+x.toFixed(3)));
    }
    top.push(row);top.sort((x,y)=>y.result.score-x.result.score);top.length=Math.min(top.length,24);
  }
  assert.deepEqual(test(top[0].weights,true),top[0].result);
  console.log('exact',count,'evaluations',((performance.now()-start)/1e3).toFixed(1));
}
