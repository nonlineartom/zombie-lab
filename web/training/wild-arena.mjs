// The trainer samples completed half-second windows. Scores come from
// movement, actual contacts and goals. No points for a policy's own signals.
import { CrowdFlow } from '../src/crowdFlow.ts';
import { Knockdowns } from '../src/knockdowns.ts';
import { district } from '../src/district.ts';
import { Pursuit } from '../src/pursuit.ts';
import { feverWeights } from '../src/feverWeights.ts';
import { strains } from '../src/wildCrowd.ts';
const pool=new Map();
const unit=x=>Math.min(1,Math.max(0,x));
function arena(seed,n,layout,kind){
  const half=n>2200?74:50,key=kind+'/'+n+'/'+layout;
  if(!pool.has(key)){
    const blocks=layout===0?district:district.map(o=>layout===1?{...o,x:-o.y,y:o.x,w:o.d,d:o.w}:{...o,x:-o.x});
    const f=new CrowdFlow(n,seed,blocks,true,true,true,true,half,kind);
    f.stride.set([.83696288,.99777937,.74208093,.63295627,.27699944,2.20764518,.8381874,.5817163,3.195117,.66900456,.5005042]);
    if(pool.size>=10)pool.delete(pool.keys().next().value);
    pool.set(key,{f,blocks,down:new Knockdowns(f)});
  }
  const {blocks,f,down}=pool.get(key);
  f.reset(seed);down.reset();
  const pilot=new Pursuit(seed^0x20261228,blocks,half);pilot.flow=f;
  return {f,down,pilot};
}

// Separate evaluation for each style allows independent training and a
// cross-evaluation matrix on identical initial positions and target seeds.
export function school({seed,count:n,layout=0,style=0,hz=20,seconds=16,wild,neutral=false,causal=false},weights,observer,prepare){
  const {f,down,pilot}=arena(seed,n,layout,wild);
  const {x,y,wild:policy,contacts}=f;
  policy.nets.forEach((net,k)=>net.weights.set(policy.defaults[k]));
  if(weights)(policy.fever?.net??policy.nets[policy.nets.length===1?0:strains.indexOf(wild)]).weights.set(weights);
  if(policy.fever){
    policy.gain=1;delete policy.fever.net.run;
    if(!weights)policy.fever.net.weights.set(feverWeights);
  }
  for(const net of policy.nets){
    if(neutral)net.weights.fill(0);
    delete net.run;
  }
  f.contacts.pair=undefined;prepare?.(policy,f);
  const dt=1/hz,player={x:0,y:0,vx:0,vy:0},rate=[.88,1.2,1.45,1.8,2.25,0][style];
  const floats=()=>new Float32Array(n);
  const ox=x.slice(),oy=y.slice(),vx=floats(),vy=floats(),speed=floats(),before=floats();
  const pressure=floats(),struck=floats(),heading=floats(),sweep=floats(),previousStarts=new Int32Array(n);
  const running=new Uint8Array(n),contact=new Uint8Array(n),crossed=new Uint8Array(n);
  const started=new Int32Array(n).fill(-1000),cool=new Int32Array(n).fill(-1000);
  const companion=new Int32Array(n).fill(-1),held=new Uint16Array(n),swapped=new Int32Array(n).fill(-1000);
  const bins=new Uint32Array(4*3*3*3);
  // A launch needs a full second of prior low speed. Score the motion
  // only if the stride survives the following half second too.
  const quiet=new Uint16Array(n),candidate=new Int32Array(n).fill(-100),began=candidate.slice(),earlier=candidate.slice();
  const previous=new Int32Array(n).fill(-100),ancestry=previous.slice();
  const group=f.waves.patch,maxGroup=group.reduce((a,b)=>Math.max(a,b),0)+1;
  const moving=new Uint32Array(maxGroup),sizes=new Uint32Array(maxGroup);
  const wave=Array.from({length:5},()=>new Float32Array(maxGroup));
  let launches=0,relays=0,repeat=0,ripples=0,packetTotal=0,packetN=0,patchDelta=0,lag=0,wake=0;
  let samples=0,front=0,arrivals=0,travel=0,trapped=0,hard=0;
  let pulse=0,restart=0,dynamic=0,linked=0,shear=0,rotation=0,coast=0;
  let knots=0,release=0,meet=0,fast=0,hit=0,relief=0,load=0;
  for(let tick=1;tick<=seconds*hz;tick++){
    if(rate){
      const move=pilot.step(dt,player,[]);
      player.vx=move.vx*rate;player.vy=move.vy*rate;
      player.x+=dt*player.vx;player.y+=dt*player.vy;
    }
    prepare?.clock?.(tick*dt);
    f.step(dt,player.x,player.y);
    for(let i=0;i<n;i++){
      if(contacts.compression[i]>pressure[i])pressure[i]=contacts.compression[i];
      if(contacts.impact[i]>struck[i])struck[i]=contacts.impact[i];
    }
    if(tick%(hz/2))continue;
    const frame=tick*2/hz;previousStarts.set(started);
    for(let i=0;i<n;i++){
      before[i]=speed[i];
      const a=vx[i],b=vy[i],u=vx[i]=2*(x[i]-ox[i]),v=vy[i]=2*(y[i]-oy[i]);
      ox[i]=x[i];oy[i]=y[i];
      speed[i]=Math.sqrt(u*u+v*v);
      const angle=(a*v-b*u)/Math.max(.08,before[i]*speed[i]);
      // Integrate signed curvature. An alternating left-right twitch
      // cannot earn the reward for a sustained bend.
      heading[i]=angle;sweep[i]=sweep[i]*.79+Math.min(1,2*speed[i])*angle;
    }
    if(causal){
      previous.set(began);ancestry.set(earlier);moving.fill(0);sizes.fill(0);
      for(let i=0;i<n;i++){
        if(f.knockdown[i]>=0||f.rig[i]===4){quiet[i]=0;candidate[i]=began[i]=-100;continue}
        const s=speed[i],k=group[i];
        sizes[k]++;if(s>.42)moving[k]++;
        if(s<.185){quiet[i]++;candidate[i]=-100}
        else if(s>.46){
          if(quiet[i]>=2)candidate[i]=frame;
          quiet[i]=0;
        }else if(frame-candidate[i]>2)quiet[i]=Math.max(0,quiet[i]-1);
        if(s>.38&&frame-candidate[i]===1&&frame>6){
          const j=policy.anchor[i];
          if(frame-began[i]<18)repeat++;
          if(j>=0&&frame-previous[j]>=1&&frame-previous[j]<=4&&
            (x[i]-x[j])**2+(y[i]-y[j])**2<4.5){
            relays++;
            if(previous[j]-ancestry[j]<=4)ripples++;
            earlier[i]=previous[j];
          }else earlier[i]=-100;
          launches++;began[i]=frame;
        }
        if(frame>6&&policy.anchor[i]>=0){
          const j=policy.anchor[i];
          lag+=Math.min(1.4,4*Math.abs(s-before[i]));
          wake+=unit(10*(s-before[i])*(speed[j]-before[j]));
        }
      }
      const target=wave[frame%5];let total=0,amount=0,delta=0;
      for(let k=0;k<sizes.length;k++){
        if(sizes[k]<7)continue;
        const frac=moving[k]/sizes[k];
        if(frame>7){
          const inc=frac-target[k];total+=inc*sizes[k];delta+=sizes[k]*inc*inc;amount+=sizes[k];
        }
        target[k]=frac;
      }
      if(amount){
        packetTotal+=Math.sqrt(Math.max(0,delta/amount-(total/amount)**2));
        patchDelta+=Math.sqrt(delta/amount);packetN++;
      }
    }
    for(let i=0;i<n;i++){
      const impulse=struck[i],depth=pressure[i];struck[i]=pressure[i]=0;
      if(f.knockdown[i]>=0||f.rig[i]===4){companion[i]=-1;held[i]=running[i]=contact[i]=0;continue}
      const dx=player.x-x[i],dy=player.y-y[i],d=Math.sqrt(dx*dx+dy*dy);
      const u=vx[i],v=vy[i],s=speed[i],acc=s-before[i];
      const forward=(u*dx+v*dy)/Math.max(.1,d);
      if(!crossed[i]&&d<6&&forward>.08){arrivals++;crossed[i]=1}
      if(d>3&&d<36){
        front++;travel+=Math.max(-.46,Math.min(1.15,forward));
        trapped+=+(s<.07);
      }
      if(frame<3)continue;
      samples++;
      const j=policy.anchor[i],other=j>=0&&f.knockdown[j]<0;
      const delta=other?speed[j]-before[j]:0;
      const dist=other?Math.sqrt((x[i]-x[j])**2+(y[i]-y[j])**2):99;
      const together=dist<1.56,live=unit((s-.16)*2.6),motion=unit((s-.18)*2.9);
      const pressing=depth>.001||impulse>.16;
      hard+=+(depth>.04||s>2.6);load+=+pressing;
      const bin=27*Math.min(3,Math.floor(s*3.3))+9*(pressing?0:dist<1.12?1:2)+
        3*(acc<-.13?0:acc>.13?2:1)+(heading[i]<-.12?0:heading[i]>.12?2:1);
      bins[bin]++;
      if(!running[i]&&s>.48&&acc>.04){
        if(other&&frame-previousStarts[j]>=1&&frame-previousStarts[j]<=3&&dist<2.3)pulse++;
        if(frame-cool[i]<=8&&frame-cool[i]>=2)restart++;
        running[i]=1;started[i]=frame;
      }
      if(running[i]&&s<.20){running[i]=0;cool[i]=frame}
      dynamic+=unit(Math.abs(acc)*2.2);
      if(other){
        linked+=unit(delta*acc*13);
        const angular=((x[i]-x[j])*(v-vy[j])-(y[i]-y[j])*(u-vx[j]))/Math.max(.72,dist*dist);
        const bend=unit(Math.abs(sweep[i])*.92)*motion;
        rotation+=bend;
        shear+=bend*unit(angular*Math.sign(sweep[i])*1.85);
        coast+=bend*unit(sweep[i]*sweep[j]*1.32);
        const along=unit((u*vx[j]+v*vy[j])/.32);
        if(companion[i]===j&&together){
          held[i]++;
          if(held[i]>=3)knots+=along*motion;
          if(held[i]===3&&frame-swapped[i]<=8)meet+=motion;
        }else{
          if(held[i]>=3){
            const k=companion[i];
            if(k>=0&&((x[i]-x[k])**2+(y[i]-y[k])**2)>1.42**2){
              release+=motion;swapped[i]=frame;
            }
          }
          held[i]=+together;
        }
      }else held[i]=0;
      companion[i]=other?j:-1;
      fast+=unit((forward-.33)*1.55);
      if(pressing&&!contact[i]&&together)hit+=unit(impulse*1.28)*unit((before[i]+before[j]-.45)*1.4);
      if(!pressing&&contact[i])relief+=live*unit((forward+.1)*1.95);
      contact[i]=+pressing;
    }
    observer?.({frame,f,down,player});
  }
  let entropy=0;
  for(const q of bins)if(q){const p=q/samples;entropy-=p*Math.log(p)}
  const extra=causal?{launches:launches/samples,relays:relays/samples,ripples:ripples/samples,
    repeat:repeat/samples,lag:lag/samples,wake:wake/samples,locality:packetTotal/Math.max(1,packetN),
    oscillation:patchDelta/Math.max(1,packetN)}:{};
  return {...extra,arrival:arrivals/n,travel:travel/Math.max(1,front),stalled:trapped/Math.max(1,front),
    hard:hard/samples,fallen:down.total/n,novel:entropy/Math.log(bins.length),
    pulse:pulse/samples,restart:restart/samples,dynamic:dynamic/samples,linked:linked/samples,
    shear:shear/samples,rotation:rotation/samples,coast:coast/samples,
    knots:knots/samples,release:release/samples,meet:meet/samples,
    hit:hit/samples,relief:relief/samples,load:load/samples,fast:fast/samples};
}

// Score the same policy twice. The control has no access to neighbours'
// emitted values but keeps its own recurrent state and all sensory cues.
export function challenge(c,w){
  const blind=p=>{
    for(const net of p.nets){
      const run=net.run;
      net.run=function(){this.obs[11]=0;return run.call(this)};
    }
  };
  const natural=school(c,w),muted=school(c,w,null,blind);
  const pulse=a=>a.launches*36+a.relays*290+a.ripples*790+a.repeat*76+a.locality*5.8+a.oscillation*1.7+.81*a.linked;
  const vitality=a=>1.5*a.novel+Math.min(.6,1.95*a.travel)+a.arrival-2.2*Math.max(0,a.stalled-.39)-40*a.hard-8*a.fallen;
  const drive=pulse(natural),gain=drive-pulse(muted);
  const grade=vitality(natural)+drive+.78*gain;
  return {...natural,drive,gain,muted:pulse(muted),grade};
}
export function tuition(a,kind){
  const base=1.65*a.novel+1.7*a.travel+1.65*a.arrival-.65*a.stalled-45*a.hard-5*Math.max(0,a.fallen-.049);
  switch(kind){
    case 'echo':return base+165*a.pulse+110*a.restart+4.8*a.linked+1.35*a.dynamic;
    case 'vortex':return base+6*a.rotation+14*a.shear+19*a.coast;
    case 'tangle':return base+7.3*a.knots+162*a.release+310*a.meet+3*a.coast;
    case 'stampede':return base+4.7*a.fast+120*a.hit+81*a.relief+5*Math.min(.082,a.load);
    default:throw Error('Unknown curriculum '+kind);
  }
}
