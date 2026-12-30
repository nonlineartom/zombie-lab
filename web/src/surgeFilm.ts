// Film overlay for the middle half of a 16:9 frame. Each side is
// rendered by a separate worker with the same physical starting poses.
import type {Binding,Frame} from './hordeWorld.ts';
import type {buildView} from './hordeView.ts';
import {colours,titles} from './huntView.ts';
import {paceLabel} from './huntReview.ts';
import {nameOf} from './roster.ts';

export function surgeFilm(bind:Binding,project:Awaited<ReturnType<typeof buildView>>['screenPoint'],q:URLSearchParams){
  const solo=q.has('soloTiming');
  const ids=[Number(q.get('who')),Number(q.get('duo'))];
  const heads=ids.map(i=>bind.names.indexOf('head'+bind.rigs[i].suffix));
  if(new Set(ids).size!==2||heads.includes(-1))throw Error('Expected two named runners');
  const paper='#fff9ed',ink='#0c171a',gold='#ffce6b',mint='#70f4d3',soft='#c8d9dc';
  // Track every damaging contact, including a hand hit and a parry
  // between the same two video frames. Keep both identities on screen.
  const hits=ids.map(()=>({time:-10,loss:0}));
  let together=-10,delay=0,reverse:boolean|undefined;
  return (ctx:CanvasRenderingContext2D,f:Frame)=>{
    const h=f.hunt!,m=h.surges,attack=f.fight!;
    const k=ctx.canvas.width/1440,height=ctx.canvas.height/k;
    ctx.save();ctx.scale(k,k);ctx.translate(360,0);
    const fill=(x:number,y:number,w:number,h:number,c:string)=>{
      ctx.fillStyle=c;ctx.fillRect(x,y,w,h);
    };
    function text(value:string,x:number,y:number,n:number,weight:number,c:string,right=false){
      ctx.font=weight+' '+n+'px system-ui';ctx.fillStyle=c;
      ctx.textAlign=right?'right':'left';ctx.textBaseline='middle';ctx.fillText(value,x,y);
    }
    function badge(x:number,y:number,r:number,i:number,ring=false){
      ctx.save();ctx.translate(x,y);
      ctx.beginPath();ctx.roundRect(-r,-r,2*r,2*r,r*.6);
      ctx.fillStyle=colours[h.roles[i]];ctx.fill();
      ctx.strokeStyle=ink;ctx.lineWidth=2.8;ctx.stroke();
      if(ring){
        ctx.beginPath();ctx.arc(0,0,r+7,0,Math.PI*2);
        ctx.lineWidth=7;ctx.stroke();ctx.lineWidth=4;ctx.strokeStyle=gold;ctx.stroke();
      }
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='900 '+1.22*r+'px system-ui';
      ctx.fillStyle=ink;ctx.fillText(titles[h.roles[i]][0],0,0);ctx.restore();
    }
    const shade=ctx.createLinearGradient(0,0,0,height);
    for(const [t,c] of [[0,'#061113f5'],[.12,'#071014dc'],[.23,'#07101400'],
      [.73,'#06111300'],[.855,'#061113ed'],[1,'#061113fc']] as const)shade.addColorStop(t,c);
    ctx.fillStyle=shade;ctx.fillRect(0,0,720,height);
    const pair=m&&m.pairs.some((i,j)=>j%2===0&&ids.includes(i)&&ids.includes(m.pairs[j+1]));
    const dots=heads.map((a,j)=>{
      const i=3*a,dz=bind.rigs[ids[j]].id==='big_head'?.60:.32;
      const p=project(f.pos[i],f.pos[i+1],f.pos[i+2]+dz),x=p.x/k-360,y=p.y/k-15;
      return {x,y,on:p.visible&&x>25&&x<695&&y>143&&y<height-166};
    });
    const [a,b]=dots;
    reverse??=a.x>b.x;
    if(pair&&a.on&&b.on){
      ctx.save();ctx.lineCap='round';ctx.setLineDash([12,10]);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
      ctx.strokeStyle=ink;ctx.lineWidth=8;ctx.stroke();
      ctx.strokeStyle=mint;ctx.lineWidth=4;ctx.stroke();ctx.restore();
    }
    for(const [j,p] of dots.entries())if(p.on)badge(p.x,p.y,17,ids[j],!!m?.rising[ids[j]]);
    ctx.save();ctx.translate(42,38);ctx.transform(1,0,-.28,1,0,0);
    for(const x of [0,11,22])fill(x,-12,7,24,'#ff8655');
    ctx.restore();
    const neural=!!h.paceChoice;
    text(neural?'NEURAL PACE    /    SAME 26 ZOMBIES':'SAME START    /    26 ZOMBIES',83,38,17,780,soft);
    text((q.has('slow')?'½×    ':'')+f.t.toFixed(2)+' s',681,38,19,690,soft,true);
    text(solo?'Solo timing':'Shared timing',36,88,41,850,paper);
    text(attack.hp+' HP',681,80,26,780,paper,true);
    fill(545,103,136,5,'#516163');fill(545,103,1.36*attack.hp,5,'#ff8655');
    if(neural&&attack.ready>.004){
      fill(398,118,287,38,'#0b1418dc');
      text('Guard ready in '+attack.ready.toFixed(2)+' s',673,137,21,720,'#ffce9f',true);
    }
    const e=attack.event;
    const events=f.impacts??[];
    let hp=100-attack.damage+events.reduce((v,a)=>v+a.damage,0);
    for(const hit of events){
      const k=ids.indexOf(hit.i),loss=Math.min(hp,hit.damage);
      if(hp<=0)break;
      hp-=loss;
      if(k<0||!loss)continue;
      const other=hits[1-k],diff=Math.round(1000*(hit.t-other.time));
      if(diff<800&&hit.t-together>1.25){delay=diff;together=hit.t}
      hits[k].time=hit.t;hits[k].loss+=loss;
    }
    ctx.shadowColor='#000b';ctx.shadowBlur=4;
    if(f.t-together<1.25)text('Both hit   ·   '+delay+' ms apart',37,height-138,24,800,mint);
    else if(e&&f.t-e.t<.84){
      const verb={hand:'Hand hit',mouth:'Bite',grip:'Grab',parry:'Parried',shove:'Shoved'}[e.kind];
      text(nameOf(bind.rigs[e.i].id)+'   ·   '+verb+(e.damage?'   −'+e.damage+' HP':''),
        37,height-138,23,750,e.damage?'#ffab7a':paper);
    }else if(pair)text('Rushing together',37,height-138,24,800,mint);
    else text('Gold rings mark a rush towards the player',37,height-138,21,600,soft);
    ctx.shadowBlur=0;
    for(const [j,i] of ids.entries()){
      const x=37+337*(reverse?1-j:j);
      const name=nameOf(bind.rigs[i].id);
      badge(x+15,height-89,15,i);
      text(name,x+41,height-89,name.length>19?20:23,760,paper);
      const value=m?.speed[i]??-1;
      if(neural){
        const label=paceLabel(h.paceChoice,i);
        text(label?'Last pace   ·   '+label:'Waiting for an opening',x,height-18,17,620,soft);
      }
      fill(x,height-47,166,6,'#425357');
      const loss=hits[j].loss;
      if(loss)fill(x,height-47,Math.min(1,loss/30)*166,6,'#ff945c');
      else if(value>=0)fill(x,height-47,Math.min(1,value/1.5)*166,6,m?.rising[i]?gold:colours[h.roles[i]]);
      text(loss?'−'+loss+' HP':value<0?'—':value.toFixed(2)+' m/s',x+306,height-44,21,700,
        loss?'#ffb187':m?.rising[i]?gold:soft,true);
    }
    fill(0,0,2,height,ink);fill(718,0,2,height,ink);ctx.restore();
  };
}
