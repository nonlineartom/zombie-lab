import type {Binding,Frame} from './hordeWorld.ts';
import {nameOf} from './roster.ts';

type Contact=NonNullable<Frame['impacts']>[number];
type Entry={index:number;role:number;event:Contact;partner?:Contact};
type Strip=readonly {frame:Frame}[];
type Screen=(x:number,y:number,z:number)=>{x:number;y:number;visible:boolean};

function latest<T>(rows:readonly T[],match:(t:T)=>boolean){
  for(let i=rows.length-1;i>=0;i--)if(match(rows[i]))return i;
  return -1;
}
export function contacts(history:Strip){
  const entries:Entry[]=[];
  const hits:Contact[]=[];
  for(let index=0;index<history.length;index++){
    const {hunt,impacts}=history[index].frame;
    if(!hunt||!impacts)continue;
    for(const event of impacts){
      // Match the offline definition. Strictly less than 800 ms and a
      // different attacker. A shove or a hold does not start a chain.
      while(hits.length&&Math.round((event.t-hits[0].t)*1e6)>=800000)hits.shift();
      const role=hunt.roles[event.i];
      const partner=event.damage?hits[latest(hits,e=>e.i!==event.i)]:undefined;
      entries.push({index,role,event,partner});
      if(event.damage)hits.push(event);
    }
  }
  return entries;
}
export function describe(e:Contact){
  const hand=e.side===0?'Left':e.side===1?'Right':'';
  const label={
    grip:hand+' grip',hand:hand+' hand',mouth:'Bite',parry:'Parry',shove:'Shove'
  }[e.kind];
  return label+(e.damage?' −'+e.damage+' HP':'');
}

// The simulation stays at its live time. Select the pose immediately after
// each impact while preserving the original 200 Hz contact time and point.
export function huntReview(panel:HTMLElement,group:HTMLElement,binding:Binding,stage:HTMLCanvasElement,
  screen:Screen,follow:(i:number)=>void,colours:string[],titles:string[]){
  const box=document.createElement('section');
  box.id='hunt-review';box.hidden=true;box.setAttribute('aria-label','Review recent contacts');
  box.innerHTML=`<div>
    <button aria-label="Previous contact" title="Previous contact">‹</button>
    <select aria-label="Jump to a contact" id="contact-list"></select>
    <button aria-label="Next contact" title="Next contact">›</button>
  </div><div id="impact-detail" hidden>
    <span></span><button title="Follow this zombie">Follow</button>
  </div>`;
  const [previous,next,focus]=box.querySelectorAll('button');
  const select=box.querySelector('select')!;
  const detail=box.querySelector<HTMLElement>('#impact-detail')!,name=detail.querySelector('span')!;
  const pin=document.createElement('div');pin.id='impact-point';pin.hidden=true;
  group.append(pin);panel.append(box);
  let all:Entry[]=[],slot=-1,at=-1;
  const body=(i:number)=>nameOf(binding.rigs[i].id);
  let seek:(index:number)=>void;
  const ahead=()=>slot>=0?slot+1:all.findIndex(t=>t.index>at);
  const behind=()=>slot>=0?slot-1:latest(all,t=>t.index<=at);
  function draw(){
    const item=all[slot];
    detail.hidden=!item;pin.hidden=true;
    select.selectedIndex=1+slot;
    previous.disabled=behind()<0;next.disabled=ahead()<0||ahead()>=all.length;
    if(!item)return;
    const {event:e,role,partner}=item;
    box.style.setProperty('--role',colours[role]);
    const by=titles[role]+' · '+body(e.i);
    focus.setAttribute('aria-label','Follow '+body(e.i));
    const delay=partner?Math.round((e.t-partner.t)*1000)+' ms after '+body(partner.i):'';
    name.textContent=by;
    if(delay){
      const line=document.createElement('small');
      line.textContent=delay;name.append(line);
    }
    name.title=by+(delay?' · '+delay:'');
  }
  function jump(index:number){
    if(!all[index])return;
    slot=index;at=all[index].index;
    seek(at);draw();
  }
  previous.onclick=()=>{jump(behind());previous.blur()};
  next.onclick=()=>{jump(ahead());next.blur()};
  select.onchange=()=>{jump(select.selectedIndex-1);select.blur()};
  focus.onclick=()=>{if(all[slot])follow(all[slot].event.i);focus.blur()};
  return {
    open(history:Strip,go:(index:number)=>void){
      all=contacts(history);slot=-1;at=history.length-1;seek=go;box.hidden=!all.length;
      const title=new Option(all.length+(all.length===1?' contact':' contacts')+' · Jump to…');
      title.disabled=true;select.replaceChildren(title);
      for(const {event:e,role} of all){
        const label=e.t.toFixed(3)+' s · '+describe(e);
        const opt=new Option(label);
        opt.title=titles[role]+' · '+body(e.i)+' · '+label;
        select.add(opt);
      }
      draw();
    },
    scrub(index:number){
      at=index;slot=latest(all,t=>t.index===at);draw();
    },
    place(){
      const e=all[slot]?.event;
      if(!e||group.hidden){pin.hidden=true;return}
      const pt=screen(e.x,e.y,e.z);
      pin.hidden=!pt.visible||pt.x<0||pt.y<0||pt.x>stage.width||pt.y>stage.height;
      if(!pin.hidden){
        pin.style.setProperty('--role',colours[all[slot].role]);
        pin.style.left=100*pt.x/stage.width+'%';
        pin.style.top=100*pt.y/stage.height+'%';
      }
    },
    close(){box.hidden=true;pin.hidden=true;all=[];at=slot=-1;select.replaceChildren()},
  };
}
