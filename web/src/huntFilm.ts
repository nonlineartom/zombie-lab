// Dev-only labels over the actual worker poses. Each pulse, strike and
// forecast comes from the snapshot being drawn. No time-based stand-ins.
import {surgeFilm} from './surgeFilm.ts';
import {Sound} from './sound.ts';
import {HuntAudio} from './huntAudio.ts';
import type {Binding,Frame} from './hordeWorld.ts';
import type {buildView} from './hordeView.ts';
import {titles,colours} from './huntView.ts';
import {nameOf} from './roster.ts';

type Screen=Awaited<ReturnType<typeof buildView>>['screenPoint'];

export function huntFilm(bind:Binding,project:Screen,param:URLSearchParams){
  if(param.has('rushfilm'))return surgeFilm(bind,project,param);
  const heads=bind.rigs.map(r=>bind.names.indexOf('head'+r.suffix));
  const count=bind.crowd||heads.length;
  const howMany=count.toLocaleString('en-GB');
  const zoomed=param.get('view')==='close',wide=param.get('view')==='wide';
  const slow=param.has('slow'),rate=+(param.get('rate')??1);
  const speed=slow?'½×':rate+'×';
  const panel=param.get('caption')||'Pack hunt';
  const split=param.has('split'),swap=param.has('swapfilm');
  const sub=param.get('detail')||'A ring marks a rally call';
  const subject=Number(param.get('who')??-1);
  const second=Number(param.get('duo')??-1);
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
    const left=split?360:0,right=1440-left;
    const header=swap?166:split?131:157;
    pen.font='550 22px system-ui';
    const titleWidth=Math.max(pen.measureText(sub).width,panel.length*22,515);
    // At district scale the physical pool can occupy a few pixels.
    // Draw real reduced callers from the snapshot, then reveal role
    // labels as soon as there is room to read them above distinct heads.
    const meter=()=>{
      const j=bind.player*3,x=f.pos[j],y=f.pos[j+1],z=f.pos[j+2];
      const p=project(x,y,z),u=project(x+1,y,z),v=project(x,y+1,z);
      return Math.max(Math.hypot(u.x-p.x,u.y-p.y),Math.hypot(v.x-p.x,v.y-p.y))/k;
    };
    const scale=bind.crowd?meter():100;
    if(tags&&f.handoff?.traces){
      const {traces,packed}=f.handoff;
      const r=Math.min(6,Math.max(2.1,.21*scale));
      pen.save();pen.globalAlpha=.85;
      for(let i=0;i<traces.length;i++){
        if(!(traces[i]&8))continue;
        const p=project(packed[i],packed[i+traces.length],1.85);
        if(!p.visible||p.y/k<150||p.y/k>floor-85)continue;
        disc(p.x/k,p.y/k,r);pen.strokeStyle=ink;pen.lineWidth=3.6;pen.stroke();
        pen.strokeStyle=colours[traces[i]&3];pen.lineWidth=1.8;pen.stroke();
      }
      pen.restore();
    }
    if(tags&&scale>19){
      const used:number[]=[];
      const order=heads.map((_,i)=>i);
      if(subject>=0)order.sort((a,b)=>+(a===subject)-+(b===subject));
      for(const i of order){
        const j=heads[i]*3;
        if(j<0||zoomed&&subject>=0&&i!==subject&&i!==second)continue;
        const p=project(f.pos[j],f.pos[j+1],f.pos[j+2]+.25),x=p.x/k,y=p.y/k-11;
        if(!p.visible||x<left+25||x>right-25||y<72||y>floor-87)continue;
        if(split?y<header:(x<75+titleWidth&&y<header)||(x>1168&&y<142))continue;
        if(bind.crowd||count>11){
          if(used.some((a,j)=>j%2===0&&(a-x)**2+(used[j+1]-y)**2<31*31))continue;
          used.push(x,y);
        }
        badge(x,y,brain.roles[i],zoomed?29:22,brain.call[i]>.55);
      }
    }
    const report=brain.search;
    const tracking=report&&subject>=0&&param.has('sight');
    const j=subject*5;
    if(tracking&&report[j+3]===1){
      const p=project(report[j],report[j+1],report[j+2]+.26);
      if(p.visible){
        const x=p.x/k,y=p.y/k;
        pen.save();disc(x,y,20);
        pen.fillStyle='#ff92473c';pen.fill();
        pen.strokeStyle='#15202a';pen.lineWidth=6;pen.stroke();
        pen.strokeStyle='#ffd9a2';pen.lineWidth=4;pen.setLineDash([10,5]);pen.stroke();
        pen.restore();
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
    if(swap){
      const matte=pen.createLinearGradient(0,0,0,208);
      matte.addColorStop(0,'#09141ae6');matte.addColorStop(.63,'#09141a99');matte.addColorStop(1,'#09141a00');
      pen.fillStyle=matte;pen.fillRect(left,0,right-left,208);
    }
    pen.shadowColor='#03090ccc';pen.shadowBlur=6;pen.shadowOffsetY=1;
    // Keep the footage open in the middle. Context and the legend live
    // at the edges so that hand and mouth contacts stay readable.
    pen.save();pen.translate(left+42,42);pen.transform(1,0,-.28,1,0,0);
    pen.fillStyle=amber;
    for(const x of [0,12,24])pen.fillRect(x,-13,8,26);
    pen.restore();
    if(split){
      // Stereo comparison is cropped to the middle half of each frame.
      const rightEdge=right-36;
      type('SAME START    /    '+howMany+' BODIES',left+90,43,17,760,muted);
      type(panel,left+37,87,36,810,paper);
      type((f.t).toFixed(1)+' s',rightEdge,43,19,700,muted,'right');
      type(fight.hp+' HP',rightEdge,86,25,780,paper,'right');
      pen.fillStyle='#526266';pen.fillRect(rightEdge-109,109,109,4);
      pen.fillStyle=amber;pen.fillRect(rightEdge-109,109,1.09*fight.hp,4);
      if(swap){
        const participant=(x:number,y:number,i:number,label:string)=>{
          const role=brain.roles[i];
          badge(x,y,role,27,false);
          type(label,x+23,y+1,22,670,paper);
        };
        participant(left+53,136,1,'Teen · '+titles[brain.roles[1]]);
        participant(left+353,136,2,'Adult · '+titles[brain.roles[2]]);
        participant(left+53,floor-43,0,'Farmer');
        participant(left+211,floor-43,3,'One-armed man');
        type(fight.hands+(fight.hands===1?' hit':' hits')+'    /    '+fight.damage+' damage',
          rightEdge,floor-42,22,750,fight.damage?amber:paper,'right');
      }else type(sub,left+40,floor-46,23,630,paper);
      pen.fillStyle='#071011';pen.fillRect(left,0,2,floor);pen.fillRect(right-2,0,2,floor);
      pen.restore();
      return;
    }
    type('ZOMBIE LAB    /    '+lo.toUpperCase()+'    /    '+howMany+(count>26?' ZOMBIES':' BODIES')+replay,90,43,17,760,muted);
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
    if(e&&f.t-e.t<.85&&(!tracking||subject===e.i)){
      const verb={hand:'Hand hit',mouth:'Bite',grip:'Grab',parry:'Parried',shove:'Shoved'}[e.kind];
      const who=nameOf(bind.rigs[e.i].id);
      const text=who+'   /   '+verb+(e.damage?'   −'+e.damage+' HP':'');
      type(text,1402,floor-49,23,750,e.damage?amber:'#aaf1d9','right');
    }else if(tracking){
      const state=report[j+3];
      const label=state===2?'Roaming':state===1?'Searching   ·   Report '+report[j+4].toFixed(1)+' s old':'Player in sight';
      type(label,1402,floor-49,22,710,state?'#ffc686':'#a3f3da','right');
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

// A shot list can be verified against the exact rendered poses. A fight
// can resolve more than one impact per frame. The counters are cumulative,
// the event is only the most recent one available to the overlay.
export function shotData(binding:Binding,initial:Frame,param:URLSearchParams){
  const subject=Number(param.get('who')??-1);
  const start=[binding.player,...binding.rigs.map(r=>r.root)].map(i=>Array.from(initial.pos.subarray(3*i,3*i+3)));
  return (f:Frame,i:number)=>{
    const h=f.hunt!,b=f.fight!;
    const aim=subject>=0&&h.aim&&h.moving[subject]&&h.aim[subject*3+2]?
      [h.aim[3*subject],h.aim[3*subject+1]]:undefined;
    return JSON.stringify({t:f.t,hp:b.hp,damage:b.damage,hands:b.hands,bites:b.mouths,grabs:b.latches,
      parries:b.parries,shoves:b.shoves,event:b.event,aim,transfers:f.handoff?.count,
      impacts:param.has('rushfilm')?(f.impacts??[]).map(e=>
        [Math.round(1000*e.t),e.i,e.kind,e.damage,Math.round(100*e.x),Math.round(100*e.y)]):undefined,
      pace:param.has('rushfilm')&&h.paceChoice?Array.from(h.paceChoice.ms,(t,j)=>[t,h.paceChoice!.action[j]]):undefined,
      surge:param.has('rushfilm')&&h.surges?{mask:h.surges.rising.reduce((a,b,i)=>a|(b<<i),0),
        speed:Array.from(h.surges.speed,v=>v<0?-1:Math.round(v*1000)),pairs:h.surges.pairs}:undefined,
      callingOutside:f.handoff?.traces?.reduce((n,t)=>n+((t>>3)&1),0),
      search:subject>=0&&h.search?[...h.search.subarray(5*subject,5*subject+5)]:undefined,
      callers:[...h.call].flatMap((v,j)=>v>.55?[j]:[]),listening:h.heard.filter(v=>v>.2).length,
      ...(i===0?{start,ids:binding.rigs.map(r=>r.id),roles:[...h.roles]}:{})},
      (_,v)=>typeof v==='number'?+v.toFixed(6):v);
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
