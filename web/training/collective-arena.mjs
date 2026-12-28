// Measure whole moving neighbourhoods in two overlapping spatial grids.
// The policy never sees these grids, centres or scores.
import {school} from './wild-arena.mjs';
const unit=x=>Math.min(1,Math.max(0,x));
export function collective(c,w,record,prepare){
  const cells=20,each=cells*cells,m=each*2;
  const length=c.seed%3===0?10:c.seed%3===1?12:14;
  const array=()=>new Float64Array(m);
  const sx=array(),sy=array(),vx=array(),vy=array(),items=array(),stride=array();
  const spin=array(),trace=array(),xx=array(),xy=array(),yy=array(),hold=array();
  const fx=new Float32Array(c.count),fy=fx.slice(),ox=fx.slice(),oy=fy.slice();
  const bins=new Uint16Array(c.count*2);
  let sample=0,curl=0,flow=0,turning=0,lasting=0,recordSize=0,remote=0;
  const sampleSchool=({frame,f,player})=>{
    const {x,y}=f;
    items.fill(0);sx.fill(0);sy.fill(0);vx.fill(0);vy.fill(0);stride.fill(0);
    spin.fill(0);trace.fill(0);xx.fill(0);xy.fill(0);yy.fill(0);
    for(let i=0;i<c.count;i++){
      const a=fx[i]=2*(x[i]-ox[i]),b=fy[i]=2*(y[i]-oy[i]);
      ox[i]=x[i];oy[i]=y[i];
      if(f.knockdown[i]>=0||f.rig[i]===4||frame===1)continue;
      for(let j=0;j<2;j++){
        const k=bins[2*i+j]=j*each+(10+Math.floor(x[i]/length+j*.5))+cells*(10+Math.floor(y[i]/length+j*.5));
        items[k]++;sx[k]+=x[i];sy[k]+=y[i];vx[k]+=a;vy[k]+=b;
        stride[k]+=Math.sqrt(a*a+b*b);
      }
    }
    if(frame<4)return;
    for(let k=0;k<m;k++){
      if(!items[k])continue;
      const q=1/items[k];sx[k]*=q;sy[k]*=q;vx[k]*=q;vy[k]*=q;
    }
    for(let i=0;i<c.count;i++){
      if(f.knockdown[i]>=0||f.rig[i]===4)continue;
      for(let j=0;j<2;j++){
        const k=bins[2*i+j];if(items[k]<7)continue;
        const a=x[i]-sx[k],b=y[i]-sy[k],u=fx[i]-vx[k],v=fy[i]-vy[k];
        const d=Math.sqrt(a*a+b*b);
        spin[k]+=(a*v-b*u)/Math.max(d,.85);
        trace[k]+=Math.sqrt(u*u+v*v);xx[k]+=a*a;yy[k]+=b*b;xy[k]+=a*b;
      }
    }
    for(let k=0;k<m;k++){
      const n=items[k];if(n<7){hold[k]=0;continue}
      // Subtract translation and suppress lines of walkers slipping past
      // one another. A pack needs width, agreement and relative motion.
      const area=Math.sqrt(Math.max(0,xx[k]*yy[k]-xy[k]*xy[k]));
      const spread=unit(area/(n*2.1))*unit(2.35*area/Math.max(1,xx[k]+yy[k]));
      const order=spin[k]/Math.max(.44*n,trace[k]);
      const power=unit(stride[k]/n*1.53)*unit(trace[k]/n*1.78);
      const sharing=unit((n-4)/12);
      const q=order*spread*power*sharing;
      hold[k]=hold[k]*.71+q*.29;
      const sustained=unit(q*hold[k]*3.6);
      curl+=q*q*n;flow+=sustained*n;
      const far=(player.x-sx[k])**2+(player.y-sy[k])**2>65;
      if(far)remote+=sustained*n;
      if(Math.abs(q)>.39)turning+=n;
      if(Math.abs(hold[k])>.34&&q*hold[k]>.13){
        lasting+=n;recordSize=Math.max(recordSize,n);
        if(record)record({t:frame*.5,x:sx[k],y:sy[k],k,n,order,hold:hold[k],q,far});
      }
    }
    sample+=2*c.count;
  };
  const base=school(c,w,sampleSchool,prepare);
  const a={curl:curl/sample,flow:flow/sample,turning:turning/sample,
    lasting:lasting/sample,remote:remote/sample,largest:recordSize};
  const grade=base.novel+1.4*base.travel+2*base.arrival-.5*base.stalled-45*base.hard-5*base.fallen+
    54*a.curl+24*a.flow+35*a.lasting+16*a.remote+3*a.turning+2*base.coast;
  return {...base,...a,grade};
}
