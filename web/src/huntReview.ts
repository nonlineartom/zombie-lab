import type {Binding,Frame} from './hordeWorld.ts';
import {nameOf} from './roster.ts';

type Contact=NonNullable<Frame['impacts']>[number];
type Entry={index:number;role:number;event:Contact;partner?:Contact};
type Strip=readonly {frame:Frame}[];
type Screen=(x:number,y:number,z:number)=>{x:number;y:number;visible:boolean};

export function paceLabel(p:NonNullable<Frame['hunt']>['paceChoice'],i:number){
  return p&&p.ms[i]>=0?['Usual','Soft','Full'][p.action[i]]+' at '+(p.ms[i]/1000).toFixed(1)+' s':'';
}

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
// One entry per observed pair at each 200 ms boundary. A held reading
// also appears on animation frames in between. Never count those twice.
export function rushes(history:Strip,all:Entry[]){
  const out:{index:number;ms:number;a:number;b:number;hit:number;complete:boolean}[]=[];
  const last=Math.round(1000*(history.at(-1)?.frame.t??0));
  for(const [index,{frame:f}] of history.entries()){
    const pairs=f.hunt?.surges?.pairs;
    if(!pairs?.length||f.fight?.hp===0)continue;
    const ms=Math.round(1000*f.t);
    if(ms%200)continue;
    for(let j=0;j<pairs.length;j+=2){
      const a=pairs[j],b=pairs[j+1];
      // Events use the solver clock. Exclude damage at or before the
      // sample, even when it is on the same display frame.
      let health=f.fight?.hp??100;
      const hit=all.findIndex(({event:e})=>{
        const dt=Math.round(1000*e.t)-ms;
        if(dt<=0||dt>4000||!e.damage||health<=0)return false;
        health-=e.damage;
        return e.i===a||e.i===b;
      });
      out.push({index,ms,a,b,hit,complete:ms+4000<=last||health<=0});
    }
  }
  return out;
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
  </div><div id="pair-jump" hidden>
    <select id="pair-list" aria-label="Jump to two zombies rushing together"></select>
    <button id="pair-hit" hidden></button>
  </div>`;
  const [previous,next,focus]=box.querySelectorAll('button');
  const select=box.querySelector('select')!;
  const pairRow=box.querySelector<HTMLElement>('#pair-jump')!;
  const pairList=box.querySelector<HTMLSelectElement>('#pair-list')!;
  const strike=box.querySelector<HTMLButtonElement>('#pair-hit')!;
  let pairs:ReturnType<typeof rushes>=[],pair=-1;
  const detail=box.querySelector<HTMLElement>('#impact-detail')!,name=detail.querySelector('span')!;
  const pin=document.createElement('div');pin.id='impact-point';pin.hidden=true;
  group.append(pin);panel.append(box);
  let all:Entry[]=[],slot=-1,at=-1;
  const body=(i:number)=>nameOf(binding.rigs[i].id);
  // The native menu has to fit beside the jump button on narrow displays.
  const brief:Record<string,string>={
    office_worker:'Worker',hoodie_premium:'Hoodie',hoodie_teen:'Teen',one_arm:'One-arm',
    one_leg:'Soldier',riot_officer:'Officer',knuckle_brute:'Brute',armless:'Armless'
  };
  const short=(i:number)=>brief[binding.rigs[i].id]??body(i);
  let seek:(index:number)=>void;
  const ahead=()=>slot>=0?slot+1:all.findIndex(t=>t.index>at);
  const behind=()=>slot>=0?slot-1:latest(all,t=>t.index<=at);
  function draw(){
    const item=all[slot];
    const choice=pairs[pair];
    pairList.selectedIndex=pair+1;
    pairList.title=choice?pairList.options[pair+1].title:'Jump to a measured rush by two nearby zombies';
    strike.hidden=!choice;
    if(choice){
      const e=all[choice.hit]?.event;
      strike.disabled=!e;
      strike.textContent=!e?(choice.complete?'No hit':'No hit yet'):
        slot===choice.hit?'Back to pair':'Hit +'+((Math.round(1000*e.t)-choice.ms)/1000).toFixed(3)+' s';
      strike.title=e?(slot===choice.hit?'Return to the paired rush':
        body(e.i)+' · '+describe(e)+' at '+e.t.toFixed(3)+' s'):
        choice.complete?'Neither runner dealt damage within four seconds':
        'Less than four seconds of the chase have elapsed since this rush';
    }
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
  function rush(index:number){
    if(!pairs[index])return;
    slot=-1;pair=index;at=pairs[index].index;
    seek(at);draw();
  }
  pairList.onchange=()=>{rush(pairList.selectedIndex-1);pairList.blur()};
  strike.onclick=()=>{
    const item=pairs[pair];
    if(!item||item.hit<0)return;
    if(slot===item.hit)rush(pair);
    else {slot=item.hit;at=all[slot].index;seek(at);draw()}
    strike.blur();
  };
  function jump(index:number){
    if(!all[index])return;
    pair=-1;slot=index;at=all[index].index;
    seek(at);draw();
  }
  previous.onclick=()=>{jump(behind());previous.blur()};
  next.onclick=()=>{jump(ahead());next.blur()};
  select.onchange=()=>{jump(select.selectedIndex-1);select.blur()};
  focus.onclick=()=>{if(all[slot])follow(all[slot].event.i);focus.blur()};
  return {
    open(history:Strip,go:(index:number)=>void){
      all=contacts(history);slot=-1;at=history.length-1;seek=go;
      pairs=rushes(history,all);pair=-1;
      box.hidden=!all.length&&!pairs.length;pairRow.hidden=!pairs.length;
      select.parentElement!.hidden=!all.length;
      const heading=new Option(pairs.length+(pairs.length===1?' paired rush':' paired rushes')+' · Jump to…');
      heading.disabled=true;pairList.replaceChildren(heading);
      for(const {index,ms,a,b,hit} of pairs){
        const item=new Option((ms/1000).toFixed(1)+' s · '+short(a)+' + '+short(b)+(hit>=0?' ↗':''));
        const roles=history[index].frame.hunt!.roles;
        const actor=(i:number)=>{
          const choice=paceLabel(history[index].frame.hunt?.paceChoice,i);
          return body(i)+' ('+titles[roles[i]]+(choice?', '+choice:'')+')';
        };
        item.title=actor(a)+' + '+actor(b)+(hit>=0?' · Hit within four seconds':'');
        item.value=ms+'-'+a+'-'+b;pairList.add(item);
      }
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
      at=index;slot=latest(all,t=>t.index===at);pair=latest(pairs,t=>t.index===at);draw();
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
    close(){box.hidden=true;pin.hidden=true;all=[];pairs=[];at=slot=pair=-1;select.replaceChildren();pairList.replaceChildren()},
  };
}
