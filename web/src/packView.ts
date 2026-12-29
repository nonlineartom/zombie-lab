import {colours,titles} from './huntView.ts';
import type { Binding,Frame } from './hordeWorld.ts';
import type { buildView } from './hordeView.ts';
import { cells, expertIndex, groupNames, names } from './wildCrowd.ts';

const legacyColours=['#51ffde','#c6a5ff','#ff8bbe','#a7e868'];
const experts=['Echo','Vortex','Tangle','Stampede'];
const orange='#ffae5c';
const history=23;
const point=(ctx:CanvasRenderingContext2D,x:number,y:number,r:number)=>{
  ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
};

// A spectator-only view. Reproject measured trajectories from world space
// so a panning camera cannot create movement. Discard discontinuities from
// rewinding or changing physics slots. The player never enters the score.
export function packView(bind:Binding,view:Awaited<ReturnType<typeof buildView>>){
  const n=bind.crowd-bind.rigs.length;
  const xs=Array.from({length:history},()=>new Float32Array(n)),ys=xs.map(()=>new Float32Array(n));
  const times=new Float64Array(history),valid=new Uint8Array(n),pressure=new Float32Array(n).fill(-10);
  const speed=new Float32Array(n),light=new Float32Array(n).fill(-10);
  const start=new Uint8Array(n);
  const kind=bind.strain,wild=kind==='mix'||kind==='fever'||kind==='draw';
  const weight=kind&&!wild?cells.find(v=>v.id===kind)?.group??expertIndex(kind):0;
  let head=0,at=-10,printed='',last=-10;
  return (ctx:CanvasRenderingContext2D,f:Frame,film=false,rate=1,clean=false,gain=1)=>{
    const hunt=!!f.hunt,mix=hunt||wild,palette=hunt?colours:legacyColours;
    const labels=hunt?titles:kind==='draw'?groupNames:experts;
    const name=hunt?'Pack hunt':kind?names[kind]:'Packs';
    const flow=view.mass?.flow,width=ctx.canvas.width,height=ctx.canvas.height;
    if(!film)ctx.clearRect(0,0,width,height);
    if(!flow)return;
    const size=Math.max(.6,Math.min(height/810,width/1060));
    const {x,y,knockdown}=flow,trace=f.handoff?.traces,t=f.t;
    if(t<last-.005||t-last>.91){
      at=-10;head=0;valid.fill(0);speed.fill(0);start.fill(0);pressure.fill(-10);light.fill(-10);
    }
    last=t;
    if(t-at>.148){
      const prev=(head+history-1)%history;
      for(let i=0;i<n;i++){
        if(valid[i]===0||(x[i]-xs[prev][i])**2+(y[i]-ys[prev][i])**2>1.44||knockdown[i]>=0){
          valid[i]=0;pressure[i]=light[i]=-10;speed[i]=start[i]=0;
        }
        if(valid[i]>=3){
          const j=(head+history-3)%history;
          const dx=x[i]-xs[j][i],dy=y[i]-ys[j][i];
          const v=speed[i]=Math.sqrt(dx*dx+dy*dy)/Math.max(.01,t-times[j]);
          if(v<.20)start[i]=1;
          else if(v>.48&&start[i]){start[i]=0;light[i]=t}
        }
        valid[i]=Math.min(history,valid[i]+1);
      }
      xs[head].set(x);ys[head].set(y);times[head]=at=t;head=(head+1)%history;
    }
    let hits=0,moving=0;
    const scale=n>3000?.77:1;
    ctx.save();
    if(!clean){
      ctx.fillStyle='#07111940';ctx.fillRect(0,0,width,height);
      ctx.lineCap='round';ctx.lineJoin='round';
      for(let i=0;i<n;i++){
        if(knockdown[i]>=0)continue;
        if(trace&&trace[i]&4)pressure[i]=t;
        const pressed=t-pressure[i]<.34;
        if(pressed)hits++;
        const movingNow=speed[i]>.48;
        if(movingNow)moving++;
        const z=flow.rig[i]===4?.56:1.71;
        const p=view.screenPoint(x[i],y[i],z);
        if(!p.visible||p.x<0||p.y<0||p.x>width||p.y>height)continue;
        const k=mix?(trace?.[i]??flow.wild?.type[i]??0)&3:weight;
        const bright=t-light[i]<.46;
        const color=palette[k],r=size*scale;
        if(valid[i]>2&&speed[i]>.19){
          const len=valid[i];
          ctx.strokeStyle=color;ctx.globalAlpha=movingNow?.69:.31;
          ctx.lineWidth=r*(movingNow?2.6:1.6);ctx.beginPath();ctx.moveTo(p.x,p.y);
          for(let d=1;d<=len;d+=3){
            const h=(head+history-d)%history;
            const q=view.screenPoint(xs[h][i],ys[h][i],z);
            if(!q.visible)break;
            ctx.lineTo(q.x,q.y);
          }
          ctx.stroke();
        }
        ctx.globalAlpha=movingNow||bright?1:mix?.6:.37;
        ctx.fillStyle=bright?'#fcffff':movingNow||mix?color:'#d3e3e7';
        point(ctx,p.x,p.y,(bright?5.6:movingNow?3.35:2.2)*r);ctx.fill();
        if(hunt&&trace&&(trace[i]&8)){
          ctx.strokeStyle=color;ctx.globalAlpha=.87;ctx.lineWidth=1.6*r;
          point(ctx,p.x,p.y,8*r);ctx.stroke();
        }
        if(pressed){
          ctx.globalAlpha=1;ctx.strokeStyle=orange;ctx.lineWidth=2.9*r;
          point(ctx,p.x,p.y,7.3*r);ctx.stroke();
        }
      }
      ctx.globalAlpha=1;
      // Draw only a completed relay. Its source and recipient are the
      // current bodies, so the overlay follows the scene as the camera turns.
      const route=f.handoff?.shoves?.route;
      if(route&&t>=route.t&&t-route.t<1.65){
        const age=t-route.t;
        const points=route.slots.map(i=>view.screenPoint(x[i],y[i],knockdown[i]>.46?.55:1.71));
        ctx.save();ctx.globalAlpha=Math.min(1,(1.65-age)*2.1);
        for(let i=1;i<points.length;i++){
          const a=points[i-1],b=points[i];if(!a.visible||!b.visible)continue;
          ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
          ctx.lineWidth=8*size;ctx.strokeStyle='#132023';ctx.stroke();
          ctx.lineWidth=3*size;ctx.strokeStyle=orange;ctx.stroke();
        }
        let far=0;
        for(let i=0;i<points.length;i++){
          const p=points[i];if(!p.visible)continue;
          const head=i===points.length-1;
          const near=points.some((q,j)=>i!==j&&q.visible&&Math.hypot(q.x-p.x,q.y-p.y)<21*size);
          const radius=(near?5:11)*size;
          point(ctx,p.x,p.y,radius);ctx.fillStyle=head?orange:'#0a1a22';ctx.fill();
          ctx.strokeStyle=head?'#0a1a22':orange;ctx.lineWidth=2*size;ctx.stroke();
          if(!near){
            ctx.font='bold '+14*size+'px system-ui';ctx.textBaseline='middle';ctx.textAlign='center';
            ctx.fillStyle=head?'#0a1a22':'#fff';ctx.fillText(String(i+1),p.x,p.y);
          }
          if(head&&age<.5){
            ctx.lineWidth=2.5*size;ctx.strokeStyle=orange;
            point(ctx,p.x,p.y,(16+60*age)*size);ctx.stroke();
          }
          if(!points[far].visible||p.y<points[far].y)far=i;
        }
        const tip=points[far];
        if(tip.visible){
          const left=Math.min(width-117*size,Math.max(8*size,tip.x-54*size)),top=tip.y-51*size;
          ctx.fillStyle='#091a21ed';ctx.beginPath();ctx.roundRect(left,top,108*size,29*size,7*size);ctx.fill();
          ctx.font='bold '+16*size+'px system-ui';ctx.textBaseline='middle';ctx.textAlign='center';
          ctx.fillStyle=orange;ctx.fillText((points.length-1)+' SHOVES',left+54*size,top+14.5*size);
        }
        ctx.restore();
      }
      const j=bind.player*3,p=view.screenPoint(f.pos[j],f.pos[j+1],1.93);
      if(p.visible&&film){
        point(ctx,p.x,p.y,8*size);ctx.fillStyle='#ff5727';ctx.fill();
        ctx.strokeStyle='#fffdf2';ctx.lineWidth=2.5*size;ctx.stroke();
      }
    }
    if(film){
      ctx.scale(size,size);
      ctx.fillStyle='#0c181eee';ctx.beginPath();ctx.roundRect(26,24,mix&&!clean?534:374,clean?57:100,10);ctx.fill();
      ctx.font='bold '+(name.length>9?20:24)+'px system-ui';ctx.fillStyle=palette[weight];
      ctx.fillText(name.toUpperCase(),45,61);
      if(kind==='echo'){
        ctx.font='bold 16px system-ui';ctx.fillStyle=gain===0?'#fcbb77':'#d1ece6';
        ctx.fillText(gain===0?'MUTED':Math.round(100*gain)+'%',129,60);
      }
      ctx.fillStyle='#f0f8f8';ctx.font='600 19px system-ui';
      ctx.fillText(bind.crowd.toLocaleString('en-GB')+'   /   '+(rate>1?rate+'×':'1×')+'    '+t.toFixed(1)+' s',204,60);
      if(!clean){
        ctx.font='600 18px system-ui';
        if(mix){
          const left=hunt?[45,165,225,344]:kind==='draw'?[45,134,225,310]:[45,117,204,291];
          for(let k=0;k<4;k++){ctx.fillStyle=palette[k];ctx.fillText(labels[k],left[k],101)}
        }else{
          ctx.fillStyle=palette[weight];ctx.fillText('Moving',45,101);
          ctx.fillStyle='#fff';ctx.fillText('New burst',134,101);
        }
        const col=hunt?451:mix?421:279;
        ctx.strokeStyle=orange;ctx.lineWidth=2.5;point(ctx,col-12,95,5.5);ctx.stroke();
        ctx.fillStyle=orange;ctx.fillText('Contact',col,101);
      }
    }else{
      const text=mix?'<span class="wildKey">'+labels.map((label,k)=>'<b style="color:'+palette[k]+'">'+label+'</b>').join(' ')+'</span>':
        '<div><b style="color:'+palette[weight]+'">'+moving+' moving</b> · White bursts</div>';
      const chain=f.handoff?.shoves,info=text+(hunt?'<span>Coloured rings · rally calls</span>':'')+'<span style="color:'+orange+'">○ '+hits+' recent contacts</span>'+
        (chain?'<span title="Successive shoves by distinct walkers within 1.45 seconds">Links '+chain.links+' · best '+(chain.peak||'–')+'</span>':'');
      if(info!==printed){document.getElementById('sight')!.innerHTML=info;printed=info}
    }
    ctx.restore();
  };
}
