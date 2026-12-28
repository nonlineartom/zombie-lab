import type {buildView} from './hordeView.ts';

export type ImpactData={actors:number[],touches:{t:number,force:number}[]};
type View=Awaited<ReturnType<typeof buildView>>;

// A numbered marker follows each actual body. Only a measured impact
// lights the next one. The observer has no connection to the controller.
export function showImpacts(ctx:CanvasRenderingContext2D,v:View,state:ImpactData,t:number,name:string,n:number,slow:boolean){
  if(!v.mass)return;
  const {actors,touches}=state,{x,y,knockdown}=v.mass.flow;
  const w=ctx.canvas.width,h=ctx.canvas.height,s=w/1280;
  const points=actors.map(i=>i<0?undefined:v.screenPoint(x[i],y[i],knockdown[i]>=.45?.5:1.55));
  const dark='#08191e',live='#86ffe3',warm='#ffb96a';
  const circle=(x:number,y:number,r:number)=>{
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
  };
  ctx.save();
  ctx.fillStyle='#06111b40';ctx.fillRect(0,0,w,h);
  ctx.lineCap='round';
  // Join only pairs with a confirmed event. The camera may rotate freely.
  for(let k=0;k<touches.length;k++){
    const a=points[k],b=points[k+1],age=t-touches[k].t;
    if(!a||!b||age<0||!a.visible||!b.visible)continue;
    ctx.globalAlpha=.3+.7*Math.max(0,1-age*1.45);
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
    ctx.strokeStyle=dark;ctx.lineWidth=9*s;ctx.stroke();
    ctx.strokeStyle=age<.48?warm:live;ctx.lineWidth=4*s;ctx.stroke();
  }
  for(let k=0;k<actors.length;k++){
    const p=points[k];if(!p?.visible)continue;
    const hot=k===touches.length,before=k<touches.length;
    const age=k>0&&touches[k-1]?t-touches[k-1].t:10;
    const color=hot?warm:before?live:'#e9f4fa';
    if(age>=0&&age<.38){
      ctx.globalAlpha=.9*(1-age/.38);circle(p.x,p.y,(18+age*73)*s);
      ctx.lineWidth=4*s;ctx.strokeStyle=warm;ctx.stroke();
    }
    ctx.globalAlpha=hot||before?1:.8;
    circle(p.x,p.y,(hot?16:14)*s);
    ctx.fillStyle=hot?color:dark;ctx.fill();
    ctx.lineWidth=2.5*s;ctx.strokeStyle=hot?dark:color;ctx.stroke();
    ctx.textBaseline='middle';ctx.textAlign='center';
    ctx.font='bold '+18*s+'px system-ui';ctx.fillStyle=hot?dark:color;
    ctx.fillText(String(k+1),p.x,p.y);
  }
  ctx.globalAlpha=1;
  ctx.scale(s,s);
  ctx.textAlign='left';ctx.textBaseline='middle';
  ctx.fillStyle='#09181ef3';ctx.beginPath();ctx.roundRect(24,23,395,84,10);ctx.fill();
  ctx.fillStyle=live;ctx.font='bold 18px system-ui';
  ctx.fillText(name.toUpperCase()+'   /   '+n.toLocaleString('en-GB')+'   /   '+(slow?'½ SPEED':'REAL TIME'),43,46);
  ctx.fillStyle='white';ctx.font='bold 22px system-ui';
  ctx.fillText(touches.length+(touches.length===1?' linked shove':' linked shoves'),43,80);
  ctx.font='bold 18px monospace';ctx.fillStyle=warm;ctx.fillText(t.toFixed(2)+' s',308,80);
  ctx.restore();
}
