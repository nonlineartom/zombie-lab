// Dev-only labels over the actual worker poses. Each pulse, strike and
// forecast comes from the snapshot being drawn. No time-based stand-ins.
import {Sound} from './sound.ts';
import {HuntAudio} from './huntAudio.ts';
import type {Binding,Frame} from './hordeWorld.ts';
import type {buildView} from './hordeView.ts';
import {titles,colours} from './huntView.ts';
import {nameOf} from './roster.ts';

type Screen=Awaited<ReturnType<typeof buildView>>['screenPoint'];

export function huntFilm(bind:Binding,project:Screen,param:URLSearchParams){
  const heads=bind.rigs.map(r=>bind.names.indexOf('head'+r.suffix));
  const count=bind.crowd||heads.length;
  const howMany=count.toLocaleString('en-GB');
  const zoomed=param.get('view')==='close',wide=param.get('view')==='wide';
  const slow=param.has('slow'),rate=+(param.get('rate')??1);
  const speed=slow?'½×':rate+'×';
  const panel=param.get('caption')||'Pack hunt';
  const sub=param.get('detail')||'A ring marks a rally call';
  const subject=Number(param.get('who')??-1);
  const amber='#ff8757',paper='#f6f5ee',muted='#c0d0d0',ink='#0b1417';
  const tags=!param.has('untagged')&&!wide&&param.get('view')!=='eyes';
  const lo=param.get('view')==='eyes'?'Player view':count>26?'District':'Freight yard';
  const replay=param.has('take')?'    /    '+param.get('take')?.toUpperCase():'';
  return (pen:CanvasRenderingContext2D,f:Frame)=>{
    const brain=f.hunt,fight=f.fight;
    if(!brain||!fight)throw Error('Hunt annotation requires a live pack');
    const w=pen.canvas.width,h=pen.canvas.height,k=w/1440;
    const floor=h/k;
    const disc=(x:number,y:number,r:number)=>{
      pen.beginPath();pen.arc(x,y,r,0,Math.PI*2);
    };
    const box=(x:number,y:number,w:number,h:number,r:number)=>{
      pen.beginPath();pen.roundRect(x,y,w,h,r);
    };
    const type=(value:string,x:number,y:number,size:number,weight:number,fill:string,align:CanvasTextAlign='left')=>{
      pen.font=weight+' '+size+'px system-ui';pen.textAlign=align;pen.textBaseline='middle';
      pen.fillStyle=fill;pen.fillText(value,x,y);
    };
    const badge=(x:number,y:number,role:number,n:number,pulse:boolean)=>{
      const colour=colours[role];
      if(pulse){
        disc(x,y,n*.94);pen.strokeStyle=ink;pen.lineWidth=6;pen.stroke();
        pen.strokeStyle=colour;pen.lineWidth=3;pen.stroke();
      }
      box(x-n/2,y-n/2,n,n,n*.27);
      pen.fillStyle=colour;pen.fill();
      pen.strokeStyle=ink;pen.lineWidth=2.2;pen.stroke();
      type(titles[role][0],x,y,n*.63,900,ink,'center');
    };
    pen.save();pen.scale(k,k);
    const shade=pen.createLinearGradient(0,0,0,floor);
    for(const [t,c] of [[0,'#070f12ee'],[.105,'#070f1288'],[.22,'#070f1200'],
      [.78,'#070f1200'],[.915,'#070f127e'],[1,'#070f12ed']] as const)shade.addColorStop(t,c);
    pen.fillStyle=shade;pen.fillRect(0,0,1440,floor);
    if(tags){
      const order=heads.map((_,i)=>i);
      if(subject>=0)order.sort((a,b)=>+(a===subject)-+(b===subject));
      for(const i of order){
        const j=heads[i]*3;
        if(j<0||zoomed&&subject>=0&&i!==subject)continue;
        const p=project(f.pos[j],f.pos[j+1],f.pos[j+2]+.25),x=p.x/k,y=p.y/k-11;
        if(!p.visible||x<20||x>1420||y<75||y>floor-79||x<585&&y<155||x>1170&&y<136)continue;
        badge(x,y,brain.roles[i],zoomed?29:22,brain.call[i]>.55);
      }
    }
    if(param.has('forecast')&&brain.aim){
      const a=brain.aim;
      for(let i=0;i<heads.length;i++){
        if((subject>=0&&subject!==i)||a[i*3+2]===0||!brain.moving[i])continue;
        const p=project(a[i*3],a[i*3+1],.25);
        if(!p.visible)continue;
        pen.save();pen.translate(p.x/k,p.y/k);pen.rotate(Math.PI/4);
        pen.fillStyle='#30224d99';pen.fillRect(-9,-9,18,18);
        pen.strokeStyle=colours[3];pen.lineWidth=3;pen.strokeRect(-9,-9,18,18);pen.restore();
      }
    }
    pen.shadowColor='#03090ccc';pen.shadowBlur=6;pen.shadowOffsetY=1;
    // Keep the footage open in the middle. Context and the legend live
    // at the edges so that hand and mouth contacts stay readable.
    pen.save();pen.translate(42,42);pen.transform(1,0,-.28,1,0,0);
    pen.fillStyle=amber;
    for(const x of [0,12,24])pen.fillRect(x,-13,8,26);
    pen.restore();
    type('ZOMBIE LAB    /    '+lo.toUpperCase()+'    /    '+howMany+' BODIES'+replay,90,43,17,760,muted);
    type(panel,38,85,38,800,paper);
    type(sub,39,123,22,550,paper);
    type(speed+'      '+Math.floor(f.t/60).toString().padStart(2,'0')+'∶'+(f.t%60).toFixed(1).padStart(4,'0'),
      1400,40,19,670,muted,'right');
    type('Player     '+fight.hp+' HP',1400,79,25,750,paper,'right');
    pen.fillStyle='#506064';pen.fillRect(1210,103,190,5);
    pen.fillStyle=amber;pen.fillRect(1210,103,1.9*fight.hp,5);
    pen.shadowBlur=3;
    for(const [i,x] of [53,263,387,596].entries()){
      badge(x,floor-48,i,28,false);
      type(titles[i],x+25,floor-48,22,700,paper);
    }
    const e=fight.event;
    if(e&&f.t-e.t<.85){
      const verb={hand:'Hand hit',mouth:'Bite',grip:'Grab',parry:'Parried',shove:'Shoved'}[e.kind];
      const who=nameOf(bind.rigs[e.i].id);
      const text=who+'   /   '+verb+(e.damage?'   −'+e.damage+' HP':'');
      type(text,1402,floor-49,23,750,e.damage?amber:'#aaf1d9','right');
    }else if(bind.crowd){
      type(heads.length+' articulated  ·  '+(count-heads.length).toLocaleString('en-GB')+' reduced',
        1402,floor-49,20,620,muted,'right');
    }else{
      const calling=brain.call.filter(v=>v>.55).length,listening=brain.heard.filter(v=>v>.2).length;
      type(calling+' calling   ·   '+listening+' listening',1402,floor-49,21,640,muted,'right');
    }
    pen.restore();
  };
}

// Feed a private audio graph at video time. Slow GPU frames and encoding
// stalls cannot shift a call away from the decision that triggered it.
export function soundtrack(bind:Binding,project:Screen,width:number,n:number,fps:number){
  const length=n*48000/fps,ctx=new OfflineAudioContext(2,length,48000);
  const audio=Sound.forFilm(ctx),listener=new HuntAudio(bind,audio);
  return {
    add(f:Frame,i:number){audio.cue(i/fps);listener.update(f,project,width,false)},
    async mix(){
      const buffer=await ctx.startRendering(),out=new Float32Array(2*length);
      for(let c=0;c<2;c++){
        const samples=buffer.getChannelData(c);
        for(let j=0;j<length;j++)out[2*j+c]=samples[j];
      }
      if(!out.every(Number.isFinite))throw Error('Non-finite audio');
      return out.buffer;
    }
  };
}
