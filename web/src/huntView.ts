import type {Binding,Frame} from './hordeWorld.ts';
import {ambushTeam,ambushTeams} from './ambush.ts';
import {nameOf} from './roster.ts';
import {ambushShuffle,blend,letters,lineup,personas,reassign,type Temperament} from './persona.ts';
import {huntReview,paceLabel} from './huntReview.ts';
import {HuntAudio} from './huntAudio.ts';
import {Sound} from './sound.ts';

export const colours=['#ff8877','#ffdc71','#65ebcc','#c2a1ff'];
export const titles=['Aggressive','Fast','Boisterous','Clever'];
const descriptions=[
  'Press straight in and fight at close range',
  'Close ground in bursts',
  'Call nearby pack mates into a rush',
  'Approach from the side and cut off a moving player'
];
export type HuntSettings={mix:Temperament;shuffle:number;quiet:boolean;sight?:boolean;rhythm?:boolean;soloTiming?:boolean;filmContinuous?:boolean;lineup?:string};
export function huntSettings(q:URLSearchParams):HuntSettings|undefined{
  if(!q.has('hunt'))return;
  return {mix:blend(q.get('hunt'),ambushTeam(q)!==undefined),
    // Reproduce the first comparison in the development film renderer.
    ...(import.meta.env?.DEV&&q.has('film')&&q.has('rushfilm')&&q.has('continuous')?{filmContinuous:true}:{}),
    ...(q.has('crowd')?(q.has('uniform')?{}:{rhythm:q.has('surges')}):
        q.get('cast')==='all'?{rhythm:q.has('surges'),soloTiming:q.has('surges')&&q.has('soloTiming')}:{}),
    shuffle:Number(q.get('shuffle'))>>>0,quiet:q.has('quiet'),sight:q.has('sight'),lineup:lineup(q)};
}
export function roleName(id:number){return titles[id]}
type Screen=(x:number,y:number,z:number)=>{x:number;y:number;visible:boolean};

export function huntView(binding:Binding,stage:HTMLCanvasElement,options:HuntSettings,
  screen:Screen,follow:(i:number)=>void,restart:()=>void,showTags:boolean,tagChanged:(on:boolean)=>void,seed:()=>number,team?:number){
  const hud=document.getElementById('hud')!;
  const panel=document.createElement('section');
  panel.id='hunt';panel.setAttribute('aria-label','Pack behaviour');
  panel.innerHTML=`<div>
    <select id="mix" aria-label="Pack personalities" title="Change the pack and replay this layout"></select>
    <button id="reshuffle" title="Shuffle individual personalities on this layout (U)">Shuffle</button>
    <button id="tags" title="Show or hide individual role markers (Y)">Tags</button>
    <button id="calls" title="Listen to nearby calls and contact sounds" aria-pressed="false">Sound</button>
  </div><div id="roles" aria-label="Follow a nearby zombie by personality"></div>
  <div id="listening">
    <button id="relay" title="Replay with or without responses to nearby calls (O)"></button>
    <button id="cover-toggle" title="Let the player hide. Pursuers search using sightings, local reports and cover (L)">Cover</button>
    <output id="readout" aria-live="off"></output>
  </div>`;
  const select=panel.querySelector('select')!;
  select.add(new Option('Mixed pack','mixed'));
  if(team===undefined)select.add(new Option('Wild packs','wild'));
  else{
    const adaptive=new Option('Adaptive pack','adaptive');
    adaptive.title='Weight the 24 possible role assignments using the four starting poses and traits';
    select.add(adaptive);
    const roster=document.createElement('div');
    roster.id='ambush';roster.setAttribute('aria-label','Ambush team');
    const label=document.createElement('span');
    label.textContent='Team';roster.append(label);
    const names=['Stalker','Farmer','Giant'];
    ambushTeams.forEach((ids,j)=>{
      const choice=document.createElement('button');
      choice.textContent=names[j];
      choice.title=ids.map(id=>nameOf(id)).join(' · ');
      choice.setAttribute('aria-pressed',String(j===team));
      choice.onclick=()=>{
        if(j===team)return;
        const address=new URL(location.href);
        address.searchParams.delete('roles');
        if(j)address.searchParams.set('team',String(j));else address.searchParams.delete('team');
        location.assign(address);
      };
      roster.append(choice);
    });
    panel.append(roster);
  }
  for(const single of [false,true]){
    if(!single&&team!==undefined)continue;
    const g=document.createElement('optgroup');
    g.label=single?'One personality':'Mixed with a majority';
    personas.forEach((key,i)=>g.append(new Option(single?titles[i]:'Mostly '+titles[i].toLowerCase(),
      single?key:'mostly-'+key)));
    select.append(g);
  }
  if(!binding.crowd){
    const repeat=document.createElement('optgroup');
    repeat.label='Replay this pack';
    repeat.append(new Option('Keep roles, vary behaviour','vary'));
    select.append(repeat);
  }
  const custom=new Option('Custom pack','custom');
  custom.disabled=true;
  const showChoice=()=>{
    if(options.lineup){
      if(!custom.parentElement)select.add(custom,0);
      select.value='custom';
    }else{custom.remove();select.value=options.mix}
  };
  // Keep the actual role order, including a Wild or edited cast. Only
  // change the private neural inputs. The ordinary URL can replay it.
  function vary(){
    if(binding.crowd||!current){showChoice();return}
    options.lineup=Array.from(current,r=>letters[r]).join('');
    options.shuffle=(options.shuffle+1)>>>0;
    showChoice();select.blur();restart();
  }
  showChoice();
  select.onchange=()=>{
    if(select.value==='vary'){vary();return}
    if(select.value==='custom')return;
    options.mix=select.value as Temperament;options.lineup=undefined;
    showChoice();select.blur();restart();
  };
  let current:Uint8Array|undefined,nextDraw:number|undefined;
  const button=(id:string)=>panel.querySelector<HTMLButtonElement>('#'+id)!;
  if(!binding.crowd)button('reshuffle').title+=' · Hold Shift to keep roles and vary individual behaviour (Shift+U)';
  button('reshuffle').onclick=event=>{
    if(!binding.crowd&&event.shiftKey){vary();return}
    if(personas.some(k=>k===options.mix))options.mix='mixed';
    if(options.mix==='adaptive'){
      if(nextDraw===undefined||nextDraw===options.shuffle)return;
      options.shuffle=nextDraw;nextDraw=undefined;
    }else{
      options.shuffle=team===undefined?(options.shuffle+1)>>>0:ambushShuffle(seed(),options.shuffle,
        options.lineup?current:undefined);
    }
    options.lineup=undefined;showChoice();restart();
  };
  const relay=button('relay'),sight=button('cover-toggle'),status=panel.querySelector<HTMLOutputElement>('#readout')!;
  let monitor:HTMLOutputElement|undefined,share:HTMLButtonElement|undefined;
  const yardTiming=!binding.crowd&&options.rhythm!==undefined&&binding.rigs.length===26;
  if((yardTiming||binding.crowd&&binding.waves)&&options.rhythm!==undefined){
    const row=document.createElement('div'),activate=document.createElement('button');
    row.id='rush-row';activate.id='surges';activate.textContent='Surges';
    activate.title=yardTiming?'Vary the timing and strength of rushes in the full yard (Z)':'Vary the pace of distant walkers with nearby packmates (Z)';
    monitor=document.createElement('output');monitor.id='rushing';monitor.setAttribute('aria-live','off');
    monitor.title=yardTiming?'Gold marks acceleration towards you. A mint line connects two nearby zombies rushing together.':
      'Walkers accelerating toward the player, measured over 0.8 seconds';
    const reflect=()=>{
      activate.setAttribute('aria-pressed',String(options.rhythm));
      monitor!.textContent=options.rhythm?'Measuring motion…':'Vary the pace in local groups';
    };
    activate.onclick=()=>{
      options.rhythm=!options.rhythm;
      if(yardTiming&&!options.rhythm)options.soloTiming=false;
      reflect();setListening();restart();
    };
    reflect();row.append(activate,monitor);panel.append(row);
    if(yardTiming){
      share=document.createElement('button');
      share.id='phase-share';share.setAttribute('aria-label','Share rush timing with neighbours');
      share.onclick=()=>{options.soloTiming=!options.soloTiming;reflect();setListening();restart()};
      row.append(share);
    }
    relay.title='Respond to calls and share movement rhythm with nearby walkers (O)';
  }
  const setListening=()=>{
    sight.setAttribute('aria-pressed',String(!!options.sight));
    relay.setAttribute('aria-pressed',String(!options.quiet));
    relay.textContent=options.quiet?'Relay off':'Relay on';
    if(share){
      share.hidden=!options.rhythm;
      share.disabled=options.quiet;
      const linked=!options.soloTiming&&!options.quiet;
      share.setAttribute('aria-pressed',String(linked));share.textContent=linked?'Shared':'Solo';
      share.title=options.quiet?'Turn on Relay to share timing':
        linked?'Try independent timing while keeping calls':'Share rush timing with nearby packmates';
    }
  };
  relay.onclick=()=>{options.quiet=!options.quiet;setListening();restart()};
  sight.onclick=()=>{options.sight=!options.sight;setListening();restart()};
  setListening();
  const group=document.createElement('div');
  group.id='hunt-tags';group.setAttribute('aria-hidden','true');
  const visible=(value:boolean)=>{
    button('tags').setAttribute('aria-pressed',String(value));
    showTags=value;group.hidden=!value;
  };
  visible(showTags);
  button('tags').onclick=()=>{visible(!showTags);tagChanged(showTags)};
  const sound=new Sound(.64,true);
  button('calls').onclick=()=>{
    if(sound.muted)sound.unlock();
    sound.setLevel(.64,!sound.muted);
    button('calls').setAttribute('aria-pressed',String(!sound.muted));
    if(sound.muted)sound.hush();
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)sound.hush()});
  const members:number[][]=personas.map(()=>[]);
  let selected=-1;
  const keys=personas.map((_,j)=>{
    const b=document.createElement('button');
    b.style.setProperty('--role',colours[j]);
    b.title=descriptions[j]+'. Click to follow, click again to cycle.';
    b.innerHTML='<i>'+titles[j][0]+'</i>'+titles[j]+'<output>0</output>';
    b.onclick=()=>{
      const ids=members[j];
      if(ids.length)follow(ids[(ids.indexOf(selected)+1)%ids.length]);
    };
    panel.querySelector('#roles')!.append(b);
    return b;
  });
  const edit=document.createElement('div');
  edit.id='assign';edit.hidden=true;
  edit.setAttribute('role','group');edit.setAttribute('aria-label','Change the followed personality and replay');
  const member=document.createElement('a');
  member.target='_blank';member.rel='noopener';
  edit.append(member);
  const choices=titles.map((name,j)=>{
    const choice=document.createElement('button');
    choice.style.setProperty('--role',colours[j]);
    choice.textContent=name[0];
    choice.onclick=()=>{
      if(!current||!current.length||selected<0||current[selected]===j)return;
      options.lineup=reassign(current,selected,j);
      showChoice();choice.blur();restart();
    };
    edit.append(choice);return choice;
  });
  if(!binding.crowd)panel.append(edit);
  let lastMember=-1,priorOrder='',lastSeed=-1;
  const heads=binding.rigs.map(r=>binding.names.indexOf('head'+r.suffix));
  const district=binding.crowd?document.createElement('canvas'):null;
  if(district){
    district.id='district-calls';district.hidden=true;group.append(district);
    panel.querySelector('#roles')!.setAttribute('title','Personalities in the nearby physical group');
  }
  const ink=district?.getContext('2d');
  const ns='http://www.w3.org/2000/svg';
  const links=yardTiming?document.createElementNS(ns,'svg'):null;
  const segments:SVGLineElement[]=[];
  if(links){
    links.id='rush-links';group.append(links);
    for(let i=0;i<heads.length;i++){
      const line=document.createElementNS(ns,'line');
      line.style.display='none';segments.push(line);links.append(line);
    }
  }
  const markers=heads.map(()=>{
    const tag=document.createElement('span');
    group.append(tag);return tag;
  });
  const forecast=document.createElement('div');
  forecast.id='forecast';forecast.hidden=true;
  group.append(forecast);
  hud.prepend(group);hud.append(panel);
  function mark(x:number,y:number,z:number,search=false){
    if(group.hidden)return;
    const point=screen(x,y,z);
    if(!point.visible||point.x<=0||point.x>=stage.width||point.y<=0||point.y>=stage.height)return;
    forecast.hidden=false;
    forecast.classList.toggle('search',search);
    forecast.style.left=100*point.x/stage.width+'%';
    forecast.style.top=100*point.y/stage.height+'%';
  }
  const review=binding.crowd?undefined:huntReview(panel,group,binding,stage,screen,follow,colours,titles);
  const listener=new HuntAudio(binding,sound);
  const order=heads.map((_,i)=>i);
  const placed=new Float32Array(3*heads.length);
  // In a district overview the whole articulated pool can fit under one
  // label. Use points for these bodies and show actual calling walkers.
  function calls(f:Frame){
    const traces=f.handoff?.traces;
    if(!district||!ink||!f.hunt)return;
    if(district.width!==stage.width||district.height!==stage.height){
      district.width=stage.width;district.height=stage.height;
    }
    ink.clearRect(0,0,district.width,district.height);
    const size=stage.width/Math.max(1,stage.clientWidth);
    function paint(x:number,y:number,z:number,role:number,lit:boolean){
      const p=screen(x,y,z);
      if(!p.visible||p.x<0||p.y<0||p.x>stage.width||p.y>stage.height)return;
      ink!.beginPath();ink!.arc(p.x,p.y,size*(lit?3.8:1.85),0,2*Math.PI);
      ink!.strokeStyle='#0b1519';ink!.lineWidth=size*(lit?3.6:1.8);ink!.stroke();
      if(lit){
        ink!.strokeStyle=colours[role];ink!.lineWidth=size*2;ink!.stroke();
      }else{
        ink!.fillStyle=colours[role];ink!.fill();
      }
    }
    let other=0;
    if(traces&&f.handoff){
      const xy=f.handoff.packed;
      // Draw short, high-contrast amber strokes for actual acceleration
      // toward the player. Group the path into two strokes per frame.
      if(options.rhythm){
        const n=traces.length;
        ink.beginPath();
        for(let i=0;i<n;i++)if(traces[i]&16){
          const x=xy[i],y=xy[n+i],heading=xy[2*n+i];
          const p=screen(x,y,1.26);
          if(!p.visible||p.x<0||p.y<0||p.x>stage.width||p.y>stage.height)continue;
          const a=screen(x-.88*Math.cos(heading),y-.88*Math.sin(heading),1.26);
          if(a.visible){ink.moveTo(a.x,a.y);ink.lineTo(p.x,p.y)}
        }
        ink.lineCap='round';ink.strokeStyle='#261907';ink.lineWidth=3.9*size;ink.stroke();
        ink.strokeStyle='#ffac47';ink.lineWidth=2*size;ink.stroke();
      }
      for(let i=0;i<traces.length;i++){
        if(!(traces[i]&8))continue;
        other++;paint(xy[i],xy[i+traces.length],1.7,traces[i]&3,true);
      }
    }
    for(let i=0;i<heads.length;i++){
      const k=3*heads[i];
      if(k>=0)paint(f.pos[k],f.pos[k+1],f.pos[k+2],f.hunt.roles[i],f.hunt.call[i]>.55);
    }
    return traces?other:undefined;
  }
  function update(f:Frame,subject:number,eyes:boolean,paused:boolean,obscured:boolean,wide:boolean){
    const h=f.hunt;
    if(!h)return;
    selected=subject;current=h.roles;nextDraw=h.nextDraw;
    const editing=!binding.crowd&&subject>=0&&subject<h.roles.length;
    edit.hidden=!editing;
    if(editing){
      const order=h.roles.join('');
      if(lastMember!==subject||priorOrder!==order||lastSeed!==seed()){
        lastMember=subject;priorOrder=order;
        const who=nameOf(binding.rigs[subject].id);
        const swap=team!==undefined&&new Set(h.roles).size===4;
        lastSeed=seed();
        member.textContent=(swap?'Swap':'Set')+' · '+who+'\u00a0↗';
        member.href='./contact.html?body='+encodeURIComponent(binding.rigs[subject].id)+'&seed='+lastSeed;
        member.title='Compare all four attacks by '+who+' in a separate window';
        member.setAttribute('aria-label',member.title);
        for(const [i,b] of choices.entries()){
          const active=h.roles[subject]===i;
          b.setAttribute('aria-pressed',String(active));
          const action=active?who+' is '+titles[i].toLowerCase():
            (swap?'Swap with '+nameOf(binding.rigs[h.roles.indexOf(i)].id):'Set '+who)+' and replay as '+titles[i].toLowerCase();
          b.title=action;b.setAttribute('aria-label',action);
        }
      }
    }
    for(const ids of members)ids.length=0;
    group.hidden=!showTags||eyes||obscured;
    const x=f.pos;
    const close=!district||!wide;
    if(district)district.hidden=close||group.hidden;
    const outside=close||group.hidden?undefined:calls(f);
    if(monitor&&options.rhythm&&f.handoff?.traces){
      let rising=0;
      for(const x of f.handoff.traces)rising+=(x>>4)&1;
      const text=f.t<1.2?'Measuring motion…':rising+' rushing · '+(close?'see wide view':'distant walkers');
      if(monitor.textContent!==text)monitor.textContent=text;
    }
    const surge=options.rhythm&&yardTiming?h.surges:undefined;
    if(monitor&&yardTiming&&options.rhythm){
      const n=surge?surge.pairs.length/2:0;
      const text=surge?surge.rising.reduce((a,b)=>a+b,0)+' rushing · '+n+(n===1?' pair':' pairs'):'Measuring motion…';
      if(monitor.textContent!==text)monitor.textContent=text;
    }
    let calling=0,listening=0;
    for(let i=0;i<markers.length;i++){
      const role=h.roles[i];
      members[role].push(i);
      calling+=+(h.call[i]>.55);listening+=+(h.heard[i]>.2);
    }
    if(!group.hidden){
      const priority=(i:number)=>i===subject?3:surge?.rising[i]?2:h.call[i]>.55?1:0;
      order.sort((a,b)=>priority(b)-priority(a)||a-b);
      let n=0;
      const pixel=stage.width/Math.max(1,stage.clientWidth);
      for(const i of order){
        const tag=markers[i],k=heads[i]*3;
        if(k<0||!close){tag.hidden=true;continue}
        const at=screen(x[k],x[k+1],x[k+2]+(binding.rigs[i].id==='big_head'?.58:.29));
        const r=(h.call[i]>.55?14:i===subject?12:10)*pixel;
        let skip=!at.visible||at.x<0||at.y<0||at.x>stage.width||at.y>stage.height;
        for(let j=0;j<n&&!skip;j+=3){
          const gap=placed[j+2]+r;
          skip=Math.abs(placed[j]-at.x)<gap&&Math.abs(placed[j+1]-at.y)<gap;
        }
        tag.hidden=skip;
        if(skip)continue;
        placed[n++]=at.x;placed[n++]=at.y;placed[n++]=r;
        const role=h.roles[i],initial=titles[role][0];
        if(tag.textContent!==initial){tag.textContent=initial;tag.style.setProperty('--role',colours[role])}
        tag.style.left=100*at.x/stage.width+'%';tag.style.top=100*at.y/stage.height+'%';
        tag.classList.toggle('calling',h.call[i]>.55);
        tag.classList.toggle('following',i===subject);
        if(yardTiming){
          tag.classList.toggle('rushing',!!surge?.rising[i]);
          const pace=i===subject?paceLabel(h.paceChoice,i):'';
          if(pace){
            tag.dataset.pace=pace;
            const shift=Math.max(63-at.x/pixel,Math.min(0,(stage.width-at.x)/pixel-63));
            tag.style.setProperty('--pace-offset',shift.toFixed(1)+'px');
            tag.classList.toggle('low-label',at.y/pixel<62);
          }else if(tag.dataset.pace)delete tag.dataset.pace;
        }
      }
    }
    if(links&&!group.hidden){
      let used=0;
      const pairs=surge?.pairs;
      if(pairs)for(let k=0;k<pairs.length;k+=2){
        const a=markers[pairs[k]],b=markers[pairs[k+1]];
        if(a.hidden||b.hidden)continue;
        const line=segments[used++];
        line.setAttribute('x1',a.style.left);line.setAttribute('y1',a.style.top);
        line.setAttribute('x2',b.style.left);line.setAttribute('y2',b.style.top);
        line.style.display='';
      }
      for(;used<segments.length;used++)segments[used].style.display='none';
    }
    for(let j=0;j<keys.length;j++){
      const ids=members[j],b=keys[j],n=String(ids.length);
      if(b.lastElementChild!.textContent!==n)b.lastElementChild!.textContent=n;
      b.disabled=!ids.length;
      b.setAttribute('aria-pressed',String(ids.includes(subject)));
    }
    let label=outside===undefined?calling+' calling · '+listening+' listening':
      (outside+calling)+' calls · '+calling+' near';
    let colour='#cddada';
    forecast.hidden=true;
    if(subject>=0&&subject<h.roles.length){
      const i=subject,event=f.fight?.event,role=h.roles[i];
      const plan=h.plan?.[i]??-1;
      colour=colours[role];
      if(event&&event.i===i&&f.t-event.t<.65){
        label={hand:'Hand hit',mouth:'Bite',parry:'Parried',shove:'Shoved',grip:'Grabbed player'}[event.kind];
        if(event.damage>0)label+=' · −'+event.damage+' HP';
      }else if(!h.moving[i])label='Down';
      else if(h.search?.[5*i+3]){
        const j=5*i,s=h.search;
        label=s[j+3]===1?'Searching · '+s[j+4].toFixed(1)+' s':'Roaming';
        if(s[j+3]===1)mark(s[j],s[j+1],s[j+2]+.28,true);
      }else if(plan>=0)label=['Reflex','Mixed attack','Grip attempt','Bite attempt'][plan];
      else if((h.blend?.[i]??0)>.15)label='Pursuit burst';
      else if(h.call[i]>.55)label='Calling the pack';
      else if(h.aim&&h.aim[3*i+2]>0){
        const a=h.aim,u=a[3*i],v=a[3*i+1];
        label='Forecast · '+a[3*i+2].toFixed(1)+' s ahead';
        mark(u,v,.28);
      }else if(h.route?.[i]){
        const route=h.route[i];
        label=route===1?'Checking pace':route===2?'Pushing through':route<5?'Changing course':'Braking into turn';
      }else if(h.heard[i]>.2)label='Heard a call';
      else label='Pursuit effort · '+Math.round(h.effort[i]*100)+'%';
    }
    if(status.textContent!==label)status.textContent=label;
    status.style.color=colour;
    if(paused)review?.place();
    listener.update(f,screen,stage.width,paused||document.hidden);
  }
  return {update,review,vary,hush:()=>sound.hush()};
}
