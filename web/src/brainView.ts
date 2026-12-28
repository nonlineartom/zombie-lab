import type { Frame, Binding } from './hordeWorld.ts';
import type { buildView } from './hordeView.ts';

type View=Awaited<ReturnType<typeof buildView>>;
const full='#ffc982',light='#66eddb',bg='#0b181ded';
export function brainView(bind:Binding,view:View){
  const heads=bind.rigs.map(r=>{
    const head=bind.names.indexOf('head'+r.suffix);
    return head>=0?head:r.root;
  });
  return function draw(pen:CanvasRenderingContext2D,frame:Frame,clip=false,labels=true){
    const {width,height}=pen.canvas,ratio=Math.min(width/950,height/560);
    pen.save();
    if(!clip)pen.clearRect(0,0,width,height);
    pen.scale(ratio,ratio);
    const mask=frame.student?.mask??0,n=frame.student?.active??0;
    const handoff=frame.handoff,j=bind.player*3;
    if(clip){
      const x=23,y=20,slot=332;
      pen.fillStyle=bg;pen.beginPath();pen.roundRect(x,y,slot,63,9);pen.fill();
      pen.fillStyle='#f2f6ed';pen.font='bold 15px system-ui';
      pen.fillText((bind.crowd||bind.rigs.length).toLocaleString('en-GB')+' ZOMBIES',x+14,y+24);
      pen.fillStyle=full;pen.fillText((bind.rigs.length-n)+' FULL',x+14,y+48);
      pen.fillStyle=light;pen.fillText(n+' COMPACT',x+92,y+48);
      pen.fillStyle='#b7c8c7';pen.fillText((bind.crowd?bind.crowd-bind.rigs.length:0)+' CROWD',x+211,y+48);
      if(bind.crowd){
        pen.textAlign='right';pen.font='600 13px system-ui';
        pen.fillText(handoff?.count?handoff.count+' TRANSFER'+(handoff.count===1?'':'S'):bind.rigs.length+' PHYSICAL',x+slot-14,y+24);
      }
    }
    const placed:{x:number;y:number}[]=[];
    const actors=heads.map((index,i)=>{
      const k=index*3,r=bind.rigs[i].root*3;
      const p=view.screenPoint(frame.pos[k],frame.pos[k+1],frame.pos[k+2]+.26);
      const d=Math.hypot(frame.pos[r]-frame.pos[j],frame.pos[r+1]-frame.pos[j+1]);
      return {i,x:p.x/ratio,y:p.y/ratio,d,visible:p.visible};
    }).sort((a,b)=>a.d-b.d);
    for(const {i,x,y,d,visible} of actors){
      if(!visible||x<10||x>width/ratio-10||y<18||y>height/ratio-14)continue;
      if(clip&&x<360&&y<100)continue;
      const compact=!!(mask&(1<<i)),color=compact?light:full;
      pen.beginPath();pen.arc(x,y,4.6,0,Math.PI*2);
      pen.fillStyle=color;pen.strokeStyle=bg;pen.lineWidth=2;pen.fill();pen.stroke();
      if(!labels||d>14||placed.length>=6||x<43||x>width/ratio-43||placed.some(p=>Math.abs(p.x-x)<92&&Math.abs(p.y-y)<32))continue;
      placed.push({x,y});
      const tag=String(handoff?.ids[i]??i).padStart(2,'0');
      pen.textAlign='center';pen.font='bold 12px Menlo,monospace';
      pen.fillStyle=bg;pen.beginPath();pen.roundRect(x-43,y-30,86,21,5);pen.fill();
      pen.fillStyle=color;pen.fillText('#'+tag+' '+d.toFixed(1)+'m',x,y-15);
    }
    pen.restore();
  };
}
