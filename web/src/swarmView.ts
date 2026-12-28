import type { Binding,Frame } from './hordeWorld.ts';
import type { buildView } from './hordeView.ts';

const colors=['#aebac4','#4ef5da','#ffbb59','#8a8882'];
const labels=['Searching','Report','In sight'];
const motions=['Other','Left arc','Right arc'];

// A history of measured positions. The lines end at each actor, never at
// the planner's destination. No actor can read these arrays or the camera.
export function swarmView(bind:Binding,view:Awaited<ReturnType<typeof buildView>>){
  const n=bind.crowd-bind.rigs.length;
  const xs=Array.from({length:13},()=>new Float32Array(n));
  const ys=xs.map(()=>new Float32Array(n));
  const seen=[0,0,0,0],sx=new Float32Array(n),sy=new Float32Array(n);
  const classes=new Uint8Array(n);
  const playerX=new Float32Array(xs.length),playerY=new Float32Array(xs.length);
  const trailX=new Float32Array(n),trailY=new Float32Array(n);
  let head=0,used=0,at=-10,printed='';
  return (ctx:CanvasRenderingContext2D,frame:Frame,film=false,alpha=1,pathsOnly=false)=>{
    const width=ctx.canvas.width,height=ctx.canvas.height,flow=view.mass?.flow;
    if(!film)ctx.clearRect(0,0,width,height);
    if(!flow||alpha<=0)return;
    const signals=frame.handoff?.signals??flow.swarm?.snapshot(flow);
    if(!signals&&!pathsOnly)return;
    if(frame.t<at-.01||frame.t-at>1){at=-10;used=head=0}
    if(frame.t-at>.195){
      xs[head].set(flow.x);ys[head].set(flow.y);
      playerX[head]=frame.pos[bind.player*3];playerY[head]=frame.pos[bind.player*3+1];
      at=frame.t;head=(head+1)%xs.length;used=Math.min(used+1,xs.length);
    }
    const scale=height/810;
    ctx.save();
    ctx.globalAlpha=alpha;
    ctx.fillStyle=pathsOnly?'rgba(4,14,19,.45)':'rgba(4,14,19,.32)';ctx.fillRect(0,0,width,height);
    seen.fill(0);
    const tail=(head+xs.length-used)%xs.length;
    const size=Math.max(1.8,3.8*scale);
    for(let i=0;i<n;i++){
      let state=signals?.[i]??0;
      // Angle of actual displacement from the initial bearing to the
      // player. Mark only inward-moving arcs of at least thirty degrees.
      if(pathsOnly){
        const start=(head+xs.length-Math.min(used,6))%xs.length;
        const px=playerX[start]-xs[start][i],py=playerY[start]-ys[start][i];
        const dx=flow.x[i]-xs[start][i],dy=flow.y[i]-ys[start][i];
        const dot=px*dx+py*dy,cross=px*dy-py*dx;
        state=flow.knockdown[i]>=0?3:dot>0&&dx*dx+dy*dy>.0144&&px*px+py*py>16&&
          Math.abs(cross)>.57735*dot?(cross>0?1:2):0;
      }
      classes[i]=state;seen[state]++;
      const z=flow.rig[i]===4?.57:1.74;
      const a=view.screenPoint(flow.x[i],flow.y[i],z);
      const visible=a.visible&&a.x>0&&a.y>0&&a.x<width&&a.y<height;
      sx[i]=visible?a.x:-100;sy[i]=a.y;trailX[i]=-100;
      if(!visible||used<3||state===3)continue;
      const dx=flow.x[i]-xs[tail][i],dy=flow.y[i]-ys[tail][i],d=dx*dx+dy*dy;
      if(d>.11&&d<24){
        const old=view.screenPoint(xs[tail][i],ys[tail][i],z);
        if(old.visible){trailX[i]=old.x;trailY[i]=old.y}
      }
    }
    for(let k=0;k<3;k++){
      const color=pathsOnly&&!k?'#c3ced5':colors[k];
      ctx.strokeStyle=color;ctx.fillStyle=color;
      ctx.globalAlpha=(pathsOnly?(k?.93:.32):.48)*alpha;
      ctx.lineWidth=Math.max(1,(pathsOnly&&k?2.8:1.6)*scale);
      ctx.beginPath();
      for(let i=0;i<n;i++)if(trailX[i]!==-100&&classes[i]===k){
        ctx.moveTo(trailX[i],trailY[i]);
        if(pathsOnly&&k)for(let m=2;m<used;m+=2){
          const j=(tail+m)%xs.length;
          const p=view.screenPoint(xs[j][i],ys[j][i],flow.rig[i]===4?.57:1.74);
          if(p.visible)ctx.lineTo(p.x,p.y);
        }
        ctx.lineTo(sx[i],sy[i]);
      }
      ctx.stroke();ctx.globalAlpha=alpha;
      const r=k?(pathsOnly?size*1.34:size):size*.68;
      if(!k&&pathsOnly)ctx.globalAlpha=.58*alpha;
      for(let i=0;i<n;i++)if(sx[i]!==-100&&classes[i]===k){
        ctx.fillRect(sx[i]-r*.5,sy[i]-r*.5,r,r);
      }
    }
    ctx.globalAlpha=alpha;
    const p=bind.player*3,player=view.screenPoint(frame.pos[p],frame.pos[p+1],1.85);
    if(player.visible&&film){
      ctx.lineWidth=3;ctx.strokeStyle='#13212c';ctx.fillStyle='#ff6437';
      ctx.beginPath();ctx.arc(player.x,player.y,9*scale,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.lineWidth=2;ctx.strokeStyle='white';ctx.beginPath();ctx.arc(player.x,player.y,12*scale,0,Math.PI*2);ctx.stroke();
    }
    ctx.restore();
    if(film){
      ctx.save();ctx.globalAlpha=alpha;ctx.scale(scale,scale);
      ctx.fillStyle='#0b171cec';ctx.beginPath();ctx.roundRect(24,24,pathsOnly?376:283,pathsOnly?85:161,10);ctx.fill();
      ctx.fillStyle='#f3f9f7';ctx.font='bold 21px system-ui';
      ctx.fillText(bind.crowd.toLocaleString('en-GB')+'    /    '+(bind.swarm?'SWARM':'DIRECT CHASE'),44,58);
      if(pathsOnly){
        ctx.fillStyle=colors[1];ctx.font='bold 18px system-ui';ctx.fillText('LEFT ARC',44,90);
        ctx.fillStyle=colors[2];ctx.fillText('RIGHT ARC',154,90);
        ctx.fillStyle='#dceae9';ctx.fillText('≥ 30°',298,90);
      }else{
        for(let k=0;k<3;k++){
          const top=93+k*33;
          ctx.fillStyle=colors[k];ctx.font='bold 20px system-ui';
          ctx.fillRect(44,top-12,11,11);ctx.textAlign='left';ctx.fillText(labels[k].toUpperCase(),67,top);
          ctx.textAlign='right';ctx.fillText(seen[k].toLocaleString('en-GB'),285,top);
        }
      }
      ctx.restore();
    }else{
      const box=document.getElementById('sight');
      const key=+pathsOnly+'/'+seen.join('/');
      if(box&&key!==printed){
        printed=key;
        box.innerHTML=(pathsOnly?motions:labels).map((label,k)=>'<span style="color:'+colors[k]+'">'+label+' <b>'+seen[k].toLocaleString('en-GB')+'</b></span>').join('');
      }
    }
  };
}
