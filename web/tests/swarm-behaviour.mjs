// SWARM_CAPSULES=1 node --no-wasm-tier-up tests/swarm-behaviour.mjs all 6000 30 2051,3204,4417
// Both runs base + swarm. All adds a neutral net with the exact same
// starting headings, local observations and shared route planner.
// Hold the recorded player and the 11 full-body tracks fixed so differences
// in steering do not accidentally change the task. No model inputs enter
// the scoring. Only accepted positions contribute to the motion metrics.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import {canStep} from '../src/crowdContacts.ts';
import {district} from '../src/district.ts';
import {knockFrame,knockBlend} from '../src/knockPose.ts';
const read=ext=>readFileSync(new URL('../../evidence/travel/actors-holdout.'+ext,import.meta.url));
const trace=read('f32'),meta=JSON.parse(read('json'));
const track=new Float32Array(trace.buffer,trace.byteOffset,trace.length/4);
const [mode='both',size='6000',duration='30',which=meta.seeds.join(',')]=process.argv.slice(2);
const seeds=which.split(',').map(Number);
const count=Number(size),n=count-meta.radii.length,hz=meta.hz,dt=1/hz,ticks=hz*Number(duration);
assert.ok(['both','all','base','swarm','neutral'].includes(mode)&&seeds.length&&seeds.every(v=>meta.seeds.includes(v)));
assert.ok(Number.isInteger(count)&&n>1&&Number.isInteger(Number(duration))&&ticks<=meta.ticks&&ticks>=4*hz);
const pct=(a,b)=>100*a/Math.max(1,b);
const q=(a,p)=>a[Math.min(a.length-1,Math.floor(p*a.length))];
const mean=a=>a.reduce((acc,x)=>acc+x,0)/a.length;
const sq=(x,y)=>x*x+y*y;
const vec=(Type=Float32Array)=>new Type(n);
const bin=(x,y)=>Math.floor(x*.5+26)+52*Math.floor(y*.5+26);
const neighbours=[-53,-52,-51,-1,0,1,51,52,53];
// Segment versus radius-expanded district rectangles. No dependence on the
// routing implementation, its grid, field or line-of-sight flag.
function clear(x,y,px,py,r){
  const dx=px-x,dy=py-y;
  for(const b of district){
    const u=b.w*.5+r,v=b.d*.5+r;
    if(Math.min(x,px)>b.x+u||Math.max(x,px)<b.x-u||Math.min(y,py)>b.y+v||Math.max(y,py)<b.y-v)continue;
    const ax=dx?(b.x-u-x)/dx:-Infinity,bx=dx?(b.x+u-x)/dx:Infinity;
    const ay=dy?(b.y-v-y)/dy:-Infinity,by=dy?(b.y+v-y)/dy:Infinity;
    if(Math.max(Math.min(ax,bx),Math.min(ay,by))<=Math.min(Math.max(ax,bx),Math.max(ay,by)))return false;
  }
  return true;
}

// Optional on-project pose audit. Interpolate the measured gait and
// knockdown endpoints, including vertical lift, then intersect actual core
// capsules. Use the same 5 Hz sampling as the archived 1,000 rig audit.
const checkPoses=process.env.SWARM_CAPSULES==='1';
const bank=checkPoses?await (await import('../scripts/crowd-geometry.mjs')).crowdGeometry():[];
for(const r of bank)r.core=r.parts.map((p,i)=>({...p,j:6*i})).filter(p=>p.group===0);
const unit=v=>Math.max(0,Math.min(1,v));
function penetration(p,i,q,j){
  const dx=p[i]-q[j],dy=p[i+1]-q[j+1],dz=p[i+2]-q[j+2],r=p[i+6]+q[j+6];
  const ux=p[i+3],uy=p[i+4],uz=p[i+5],vx=q[j+3],vy=q[j+4],vz=q[j+5];
  if(Math.abs(dx)>r+Math.abs(ux)+Math.abs(vx)||Math.abs(dy)>r+Math.abs(uy)+Math.abs(vy)||
      Math.abs(dz)>r+Math.abs(uz)+Math.abs(vz))return 0;
  const uu=ux*ux+uy*uy+uz*uz,vv=vx*vx+vy*vy+vz*vz,uv=ux*vx+uy*vy+uz*vz;
  const ud=ux*dx+uy*dy+uz*dz,vd=vx*dx+vy*dy+vz*dz,det=uu*vv-uv*uv;
  let u=det>1e-13?unit((uv*vd-vv*ud)/det):0;
  const v=vv>1e-12?unit((vd+uv*u)/vv):0;
  if(v===0||v===1)u=uu>1e-12?unit((uv*v-ud)/uu):0;
  const d=sq(dx+u*ux-v*vx,dy+u*uy-v*vy)+(dz+u*uz-v*vz)**2;
  return d<r*r?r-Math.sqrt(d):0;
}
function capsuleAudit(f){
  const head=new Int32Array(36*36),next=vec(Int32Array),extent=vec(Float64Array);
  const delta=[0,1,-1,36,-36,35,-35,37,-37];
  const bodies=Array.from(f.rig,k=>new Float64Array(bank[k].core.length*7));
  const totals={samples:0,core:0,coreUpright:0,coreOver100:0,worstMm:0};
  function sample(){
    head.fill(-1);totals.samples++;
    for(let i=0;i<n;i++){
      const k=f.rig[i],rig=bank[k],out=bodies[i],x=f.x[i],y=f.y[i],age=f.knockdown[i];
      const frame=f.phase[i]*(rig.walk.length-1),index=Math.floor(frame),t=frame-index;
      const lo=rig.walk[index],hi=rig.walk[index+1];
      let yaw=f.yaw[i],mix=0,from,to,alpha=0,z=f.z[i];
      if(age<0)z+=f.steps.stepHip[i];
      else{
        const frame=knockFrame(k,f.knockSide[i],age),j=Math.floor(frame);
        from=rig.knocks[j];to=rig.knocks[j+1];alpha=frame-j;
        mix=knockBlend(k,age);
        const d=f.knockYaw[i]-yaw;
        yaw+=mix*Math.atan2(Math.sin(d),Math.cos(d));
      }
      const c=Math.cos(yaw),s=Math.sin(yaw);
      let at=0,r=0;
      for(const p of rig.core){
        for(let l=0;l<6;l++){
          const j=p.j+l,a=lo[j]+(hi[j]-lo[j])*t;
          out[at+l]=mix?a+mix*(from[j]+(to[j]-from[j])*alpha-a):a;
        }
        for(let l=at;l<=at+3;l+=3){
          const dx=out[l],dy=out[l+1];
          r=Math.max(r,p.rad+Math.sqrt(sq(dx,dy)));
          out[l]=x+c*dx-s*dy;out[l+1]=y+s*dx+c*dy;out[l+2]+=z;
        }
        for(let l=at;l<at+3;l++)out[l+3]-=out[l];
        out[at+6]=p.rad;at+=7;
      }
      assert.ok(r<1.6);
      const h=Math.floor(18+x/3.2)+36*Math.floor(18+y/3.2);
      for(const shift of delta)for(let j=head[h+shift];j>=0;j=next[j]){
        if(sq(x-f.x[j],y-f.y[j])>(r+extent[j])**2)continue;
        const other=bodies[j];
        let d=0;
        for(let a=0;a<out.length;a+=7)for(let b=0;b<other.length;b+=7)d=Math.max(d,penetration(out,a,other,b));
        totals.worstMm=Math.max(totals.worstMm,d*1000);
        if(d>.04){
          totals.core++;
          if(age<0&&f.knockdown[j]<0)totals.coreUpright++;
          if(d>.10)totals.coreOver100++;
        }
      }
      extent[i]=r;next[i]=head[h];head[h]=i;
    }
  }
  return {sample,totals};
}

// Integration counterfactual. The two targets take different paths, one
// close enough for a lunge. The wall stays between both and all 22 walkers.
// Removing the wall must produce a response to that same pair of paths.
function sightCheck(){
  for(const hidden of [true,false]){
    const make=()=>{
      const f=new CrowdFlow(22,777,hidden?[{x:0,y:0,w:.60,d:40}]:[],true,true,true);
      for(let i=0;i<f.count;i++)f.adopt(i,-1.03-(i%5)*1.6,-3.2+1.6*Math.floor(i/5),.38,0,0,0);
      return f;
    };
    const a=make(),b=make();
    let diverged=false;
    for(let t=0;t<4*hz;t++){
      a.step(dt,.98,-1+t*dt);
      b.step(dt,7,3-t*dt);
      diverged||=a.x.some((x,i)=>x!==b.x[i]||a.y[i]!==b.y[i]||a.yaw[i]!==b.yaw[i]);
      if(hidden){
        assert.ok(!a.swarm.flock.seen.some(Boolean)&&!b.swarm.flock.seen.some(Boolean));
        assert.ok(!diverged,'Occluded target changed accepted motion');
      }
    }
    assert.equal(diverged,!hidden,'Open-sight control did not respond');
  }
  // The last observer saw the player one tick ago. Both paths now lie
  // behind the corner. The stale visual memory must not allow an exact
  // facing update, or a change of gait across the unseen 3 m boundary.
  for(const [px,initial,left,right] of [[.70,-.13,-.196,-.24],[1.765,-.524,-.57,-.63]]){
    const make=()=>{
      const f=new CrowdFlow(11,777,[{x:0,y:-2,w:.6,d:4}],true,true,true);
      for(let i=0;i<10;i++)f.adopt(i,-20-(i%3)*1.6,1.6*Math.floor(i/3),.38,0,0,0);
      f.adopt(10,-1.02,.5,0,0,0,0);
      f.step(dt,px,initial);
      assert.equal(f.swarm.flock.seen[10],1);
      return f;
    };
    const a=make(),b=make();
    // The segment's height at the far edge of the obstacle must be below 0.
    for(const y of [left,right])assert.ok(a.y[10]+(.3-a.x[10])*(y-a.y[10])/(px-a.x[10])<0);
    for(let t=0;t<6;t++){
      a.step(dt,px,left);b.step(dt,px,right);
      for(const field of ['x','y','yaw','vx','vy'])assert.equal(a[field][10],b[field][10],
        'A recent sighting leaked a hidden target into '+field+' at tick '+(t+1));
    }
  }
}
if(mode!=='base')sightCheck();

function run(seed,arm){
  const swarm=arm!=='base';
  const f=new CrowdFlow(n,seed,district,true,true,swarm);
  assert.equal(!!f.swarm,swarm,'Requested swarm flag failed to select a distinct controller');
  if(arm==='neutral')f.swarm.net.weights.fill(0);
  if(arm==='swarm'&&process.env.SWARM_MODEL){
    const name=process.env.SWARM_MODEL;
    assert.match(name,/^flock-[a-z0-9-]+$/);
    const {weights}=JSON.parse(readFileSync(new URL('../../evidence/swarm/'+name+'.json',import.meta.url)));
    assert.equal(weights.length,f.swarm.net.weights.length);
    f.swarm.net.weights.set(weights);
  }
  const audit=checkPoses?capsuleAudit(f):undefined;
  if(audit)f.stride.set(bank.map(r=>r.loop.distance));
  const falls=new Knockdowns(f),{x,y,radius,restRadius,knockdown,floorHeight}=f;
  const near=meta.radii.map(radius=>({x:0,y:0,radius}));
  const start=meta.seeds.indexOf(seed)*meta.ticks*meta.dim;
  const times=[],bins=new Int32Array(52**2),next=vec(Int32Array);
  const low=vec(Uint8Array),gx=vec(),gy=vec(),stepping=vec(Int32Array).fill(-1),sx=vec(),sy=vec(),lift=vec();
  const crossed=vec(Uint8Array),entered=vec(Uint8Array),front=vec(Uint8Array);
  const hx=Array.from({length:5},()=>x.slice()),hy=Array.from({length:5},()=>y.slice());
  const ox=x.slice(),oy=y.slice(),nx=vec(),ny=vec(),oldX=vec(),oldY=vec(),side=vec(Int8Array);
  // Components of same-side, parallel neighbours. A few isolated actors
  // changing their heading cannot create a coherent group by themselves.
  const component=vec(Int32Array),members=vec(Int32Array);
  function root(i){
    while(i!==component[i]){component[i]=component[component[i]];i=component[i]}
    return i;
  }
  function join(a,b){
    a=root(a);b=root(b);
    if(a===b)return;
    if(members[a]<members[b]){const c=b;b=a;a=c}
    component[b]=a;members[a]+=members[b];
  }
  let grouped=0,largest=0;
  const cells=new Uint16Array(20**2),peaks=[];
  let wall=0,pair=0,player=0,owner=0,hard=0,drift=0,prone=0,attempts=0,cross=0;
  let depth=0,deep=0,sampled=0,press=0,close=0,cover=0;
  let frames=0,movers=0,direct=0,away=0,advance=0,lateral=0,soloFlank=0;
  let adjacent=0,agreement=0,sameSide=0,turnSamples=0,reversal=0,turn=0;
  let shadow=0,escape=0,closeOff=0,hiddenAdvance=0,hidden=0;
  let lead=0,opportunities=0,pack=0,stalled=0;
  // The second half of each trace excludes the influence of the starting
  // orientation. At 9–18 m a clear ray is within every rig's sight radius.
  let midMoving=0,midDirect=0,midProgress=0,midCount=0,midPairs=0,midSame=0,lateMoving=0,lateDirect=0;
  const mid=vec(Uint8Array);
  let goalX=track[start],goalY=track[start+1];
  // Score six-second detours against a stationary copy of the target at the
  // start of each window. A player running clear cannot award the detour.
  const detour=vec(Uint8Array),ax=x.slice(),ay=y.slice();
  let destX=goalX,destY=goalY;
  function assessRoutes(k,px,py){
    if(k%(6*hz))return;
    for(let i=0;i<n;i++){
      const a=x[i],b=y[i],r=restRadius[i];
      if(k&&detour[i]){
        shadow++;
        const gain=Math.sqrt(sq(ax[i]-destX,ay[i]-destY))-Math.sqrt(sq(a-destX,b-destY));
        if(gain>.35&&sq(a-ax[i],b-ay[i])>.64&&knockdown[i]<0&&clear(a,b,destX,destY,r))escape++;
      }
      const d2=sq(a-px,b-py);
      detour[i]=+(knockdown[i]<0&&d2>36&&d2<35**2&&!clear(a,b,px,py,r));
      ax[i]=a;ay[i]=b;
    }
    destX=px;destY=py;
  }
  assessRoutes(0,goalX,goalY);

  function heading(k,px,py){
    const look=k-hz+Math.round(hz*1.5)-1;
    const goalLater=start+look*meta.dim;
    bins.fill(-1);cells.fill(0);members.fill(0);
    for(let i=0;i<n;i++){
      const a=ox[i],b=oy[i],u=x[i]-a,v=y[i]-b,spd=Math.sqrt(sq(u,v));
      ox[i]=x[i];oy[i]=y[i];
      const dx=goalX-a,dy=goalY-b,d=Math.sqrt(sq(dx,dy));
      const priorX=oldX[i],priorY=oldY[i];
      oldX[i]=oldY[i]=0;
      if(knockdown[i]>=0)continue;
      const cell=Math.min(19,Math.floor((x[i]+50)/5))+20*Math.min(19,Math.floor((y[i]+50)/5));
      cells[cell]++;
      if(k<=2*hz||d<5||d>45)continue;
      const radial=(dx*u+dy*v)/d,tangent=(dx*v-dy*u)/d;
      if(!clear(a,b,goalX,goalY,restRadius[i])){
        hidden++;hiddenAdvance+=radial;
        if(spd<.12)closeOff++;
        continue;
      }
      // At medium ranges, measure signed travel towards the player's actual
      // future side. Strictly radial travel has zero credit even on a hit.
      if(look<ticks&&d<16){
        const future=(dx*(track[goalLater+1]-goalY)-dy*(track[goalLater]-goalX))/d;
        if(Math.abs(future)>.6){lead+=Math.sign(future)*tangent;opportunities++}
      }
      if(d<9)continue;
      frames++;advance+=radial;lateral+=Math.abs(tangent);
      mid[i]=+(d<=18&&k>ticks*.5);
      if(mid[i]){midCount++;midProgress+=radial}
      if(spd<.12){stalled++;continue}
      movers++;
      const dot=radial/spd;
      if(dot>Math.cos(Math.PI/12))direct++;
      if(k>ticks*.5){
        lateMoving++;if(dot>Math.cos(Math.PI/12))lateDirect++;
        if(mid[i]){midMoving++;if(dot>Math.cos(Math.PI/12))midDirect++}
      }
      if(dot<0)away++;
      const flanking=dot<Math.cos(Math.PI/6)&&dot>0;
      side[i]=flanking?Math.sign(tangent):0;
      if(flanking)soloFlank++;
      nx[i]=u/spd;ny[i]=v/spd;
      if(priorX||priorY){
        const q=priorX*nx[i]+priorY*ny[i];
        turnSamples++;
        if(q<0)reversal++;
        turn+=Math.acos(Math.min(1,Math.max(-1,q)));
      }
      oldX[i]=nx[i];oldY[i]=ny[i];
      component[i]=i;members[i]=1;
      const binId=bin(a,b);
      for(const offset of neighbours)for(let j=bins[binId+offset];j>=0;j=next[j]){
        if(sq(a-startX[j],b-startY[j])>4)continue;
        const cosine=nx[i]*nx[j]+ny[i]*ny[j];
        adjacent++;agreement+=cosine;
        const same=side[i]&&side[i]===side[j];
        if(same){sameSide++;if(cosine>=.8)join(i,j)}
        if(mid[i]&&mid[j]){midPairs++;if(same)midSame++}
      }
      next[i]=bins[binId];bins[binId]=i;
      startX[i]=a;startY[i]=b;
    }
    for(let i=0;i<n;i++)if(component[i]===i&&members[i]>=5){
      grouped+=members[i];largest=Math.max(largest,members[i]);
    }
    let peak=0;
    for(const c of cells){if(c>peak)peak=c;pack+=c*(c-1)}
    peaks.push(peak);
    goalX=px;goalY=py;
  }
  const startX=vec(),startY=vec();
  function observe(k,px,py){
    bins.fill(-1);
    let sectors=0;
    const hx0=hx[(k/3)%5],hy0=hy[(k/3)%5];
    const prev=start+Math.max(0,k-1-Math.floor(hz/2))*meta.dim;
    const tx=px-track[prev],ty=py-track[prev+1],motion=Math.sqrt(tx*tx+ty*ty);
    for(let i=0;i<n;i++){
      const a=x[i],b=y[i],r=radius[i],dx=a-px,dy=b-py;
      assert.ok(Number.isFinite(a+b+f.yaw[i])&&f.phase[i]>=0&&f.phase[i]<1);
      wall=Math.max(wall,Math.abs(a)+r-50,Math.abs(b)+r-50);
      for(const o of district)wall=Math.max(wall,Math.min(o.w*.5+r-Math.abs(a-o.x),o.d*.5+r-Math.abs(b-o.y)));
      if(!floorHeight[i]){
        const d=sq(dx,dy);
        player=Math.max(player,r+.22-Math.sqrt(d));
        for(const p of near)if(Math.abs(a-p.x)<1.5&&Math.abs(b-p.y)<1.5){
          owner=Math.max(owner,r+p.radius-Math.sqrt(sq(a-p.x,b-p.y)));
        }
        if(knockdown[i]<0&&d<3.5**2){
          if(k>8*hz){
            sectors|=1<<(Math.min(11,Math.floor((Math.atan2(dy,dx)+Math.PI)*6/Math.PI)));
            press++;if(d<1.6**2)close++;
          }
          if(!entered[i]&&d<2.25**2){
            entered[i]=1;
            if(motion>.2&&(dx*tx+dy*ty)>.35*Math.sqrt(d)*motion&&sq(a-hx0[i],b-hy0[i])>.01)front[i]=1;
          }
        }
      }
      const c=bin(a,b);
      for(const off of neighbours)for(let j=bins[c+off];j>=0;j=next[j]){
        const dd=sq(a-x[j],b-y[j]),rest=restRadius[i]+restRadius[j];
        if(dd>=rest*rest)continue;
        if(f.supportBase[i]===j||f.supportBase[j]===i||f.edgeStep[i]===j||f.edgeStep[j]===i)continue;
        if((floorHeight[i]&&canStep(f,j,i))||(floorHeight[j]&&canStep(f,i,j)))continue;
        const dist=Math.sqrt(dd),over=r+radius[j]-dist;
        if(over>.001)hard++;
        if(rest-dist>.04)deep++;
        pair=Math.max(pair,over);depth=Math.max(depth,rest-dist);
      }
      next[i]=bins[c];bins[c]=i;
    }
    hx0.set(x);hy0.set(y);
    if(k>8*hz){sampled++;for(let m=sectors;m;m&=m-1)cover++}
  }
  for(let k=1;k<=ticks;k++){
    const j=start+(k-1)*meta.dim,px=track[j],py=track[j+1];
    for(let i=0;i<near.length;i++){
      near[i].x=track[j+2+2*i];near[i].y=track[j+3+2*i];
    }
    const t=performance.now();f.step(dt,px,py,near);
    if(k>60)times.push(performance.now()-t);
    for(let i=0;i<n;i++){
      if(floorHeight[i]){
        if(!low[i]){low[i]=1;gx[i]=x[i];gy[i]=y[i];prone++}
        drift=Math.max(drift,sq(x[i]-gx[i],y[i]-gy[i]));
      }else low[i]=0;
      const j=f.stepOver[i];
      if(stepping[i]!==j){
        stepping[i]=j;
        if(j>=0){sx[i]=x[i];sy[i]=y[i];lift[i]=0;crossed[i]=0;attempts++}
      }
      if(j<0||crossed[i])continue;
      lift[i]=Math.max(lift[i],f.steps.stepLeft[i],f.steps.stepRight[i]);
      if((x[i]-x[j])*(sx[i]-x[j])+(y[i]-y[j])*(sy[i]-y[j])<0&&sq(x[i]-sx[i],y[i]-sy[i])>.65**2&&lift[i]>.16){
        cross++;crossed[i]=1;
      }
    }
    if(k%3===0)observe(k,px,py);
    if(k%hz===0)heading(k,px,py);
    if(audit&&k%(hz/5)===0)audit.sample();
    assessRoutes(k,px,py);
  }
  times.sort((a,b)=>a-b);
  const out={seed,count,mode:arm,seconds:ticks/hz,
    movement:{frames,movers,straightPct:pct(direct,movers),awayPct:pct(away,movers),sidePct:pct(soloFlank,movers),
      stillPct:pct(stalled,frames),progressMps:advance/frames,lateralMps:lateral/frames,
      turnDeg:turn/turnSamples*180/Math.PI,reversalsPct:pct(reversal,turnSamples)},
    late:{movers:lateMoving,straightPct:pct(lateDirect,lateMoving),within18Movers:midMoving,
      within18StraightPct:pct(midDirect,midMoving),within18ProgressMps:midProgress/Math.max(1,midCount),
      within18Pairs:midPairs,within18FlankPct:pct(midSame,midPairs)},
    flock:{pairs:adjacent,cosine:agreement/adjacent,sameFlankPct:pct(sameSide,adjacent),
      groupedPct:pct(grouped,movers),largest,avgPeakPer25m2:mean(peaks),neighboursPer25m2:pack/(n*peaks.length)},
    paths:{blocked:shadow,detours:escape,detourPct:pct(escape,shadow),hiddenProgressMps:hiddenAdvance/hidden,hiddenStillPct:pct(closeOff,hidden)},
    pressure:{inside35:press/Math.max(1,sampled),inside16:close/Math.max(1,sampled),coveragePct:pct(cover,12*sampled),
      entrants:entered.reduce((a,b)=>a+b),aheadEntrants:front.reduce((a,b)=>a+b),leadMps:lead/Math.max(1,opportunities),opportunities},
    physics:{falls:falls.total,prone,attempts,cross,groundDriftMm:Math.sqrt(drift)*1000,wallMm:wall*1000,pairMm:pair*1000,
      playerMm:player*1000,ownerMm:owner*1000,over1mm:hard,maxRestOverlapMm:depth*1000,restOver40mm:deep},
    capsules:audit?.totals,
    ms:{avg:mean(times),p50:q(times,.5),p95:q(times,.95),p99:q(times,.99),worst:times.at(-1)}};
  console.log(JSON.stringify(out,(_,v)=>typeof v==='number'?+v.toFixed(5):v));
  return out;
}
const reports=[];
for(const [i,seed] of seeds.entries()){
  const arms=mode==='all'?['base','neutral','swarm']:mode==='both'?['base','swarm']:[mode];
  for(let a=0;a<arms.length;a++)reports.push(run(seed,arms[(a+i)%arms.length]));
}
for(const {physics:p} of reports){
  assert.ok(Math.max(p.wallMm,p.playerMm,p.ownerMm,p.pairMm)<1,'More than 1 mm rigid proxy penetration');
  assert.ok(p.groundDriftMm<1,'A settled body drifted over 1 mm');
}
