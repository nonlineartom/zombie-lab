// Frozen comparisons, with links to a fresh physics run of each example.
type Entry={mode:string;name:string;href:string;seed:number};
type LoadStats={n:number;rise:number;four:number;step:number;reach:number};
type Group=LoadStats & {tag:string;name:string;scores:(LoadStats & Entry)[]};
type Report={n:number;tests:Group[]};
type Runs={n:number;passed:number;scatter:number;safe:number;four:number;contact:number};
type Pair={on:Runs;off:Runs};
type SprintReport=Pair & {scores:(Pair & Entry)[]};
const cell=<T extends keyof HTMLElementTagNameMap>(tag:T,text:string)=>{
  const el=document.createElement(tag);
  el.textContent=text;return el;
};
const loadSort=['rise','four','step','reach'] as const;
const runSort=['passed','scatter','safe','four'] as const;
const count=(n:number)=>n.toLocaleString('en-GB');
const runner='runner';
const report=async<T>(file:string):Promise<T>=>{
  const response=await fetch(new URL(file,location.href),{cache:'no-cache'});
  if(!response.ok)throw Error('Missing scorecard');
  return response.json();
};
export function packCard(parent:HTMLElement,current:string,active:string,freeze:(show:boolean)=>void){
  const open=cell('button','Results');open.id='packCard';open.title='Compare 28 crowd settings on the same 12 starts (M)';
  open.setAttribute('aria-haspopup','dialog');parent.append(open);
  const dialog=document.createElement('dialog');dialog.id='scores';dialog.setAttribute('aria-label','High platform results');
  document.body.append(dialog);
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.onclose=()=>{freeze(false);open.blur()};
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
  let data:Report|undefined,sprints:SprintReport|undefined,selected=current;
  let loadIndex=0,runIndex=0;
  const sheet=document.createElement('section');
  const close=cell('button','×');close.title='Close results';close.setAttribute('aria-label','Close results');close.onclick=()=>dialog.close();
  const title=cell('h2','High platform');
  const intro=cell('p','Loading the matched trials…');
  const caption=cell('p','');
  const panel=document.createElement('div');panel.className='measurements';
  const choose=cell('select','');choose.setAttribute('aria-label','Scorecard test');
  const rank=cell('select','');rank.setAttribute('aria-label','Rank packs by');
  const row=document.createElement('div');row.append(choose,rank);row.className='sorters';
  const note=cell('p','');note.className='guide';
  const scroll=document.createElement('div');scroll.className='resultsScroll';scroll.tabIndex=0;
  sheet.append(close,cell('small','ZOMBIE LAB     /     2.90 M'),title,intro,row,panel,caption,scroll,note);
  dialog.append(sheet);
  function display(stats:string[][],headers:string[],sorted:number,rows:[Entry,string[]][]){
    panel.replaceChildren();
    for(const [label,value] of stats){
      const text=cell('span',label);text.prepend(cell('b',value));panel.append(text);
    }
    const table=document.createElement('table'),hr=table.createTHead().insertRow();
    for(const [i,head] of ['Pack',...headers].entries()){
      const th=cell('th',head);th.scope='col';
      if(i===sorted+1)th.setAttribute('aria-sort','descending');
      hr.append(th);
    }
    const body=table.createTBody();
    for(const [r,fields] of rows){
      const tr=body.insertRow();
      if(r.mode===active)tr.className='current';
      const link=cell('a',r.name);
      link.href=r.href;link.title='Run '+r.name+' · seed '+r.seed;
      link.setAttribute('aria-label',link.title);
      tr.insertCell().append(link);
      for(const value of fields)tr.insertCell().textContent=value;
    }
    scroll.replaceChildren(table);scroll.scrollTop=0;
  }
  function refresh(){
    if(!data)return;
    if(sprints&&selected===runner){
      const r=sprints,sort=runSort[runIndex];
      title.textContent='Burst from the pack';
      intro.textContent=count(r.on.n)+' pairs · 23 active bodies · 15 seconds. Same position inside each pack. Only the teenager’s sprint switch changes.';
      caption.textContent='Flow / walk over 12 starts per pack. Ranked by Flow. Click a pack, then try G and R to compare.';
      const both=(p:Pair,k:keyof Runs)=>p.on[k]+' / '+p.off[k];
      const board=r.scores.slice().sort((a,b)=>b.on[sort]-a.on[sort]);
      display([['Passed',both(r,'passed')],['Sideways',both(r,'scatter')],['Stayed up',both(r,'safe')],['Player hits',both(r,'contact')]],
        ['Passed','Sideways','Up','4+'],runIndex,board.map(x=>[x,runSort.map(k=>both(x,k))]));
      note.textContent='Passed and Sideways are averages per run. Sideways counts upright zombies moving 22 cm sideways after contact. Up counts trials without a fall. 4+ counts trials with at least four linked bodies.';
      return;
    }
    const group=data.tests.find(g=>g.tag===selected)??data.tests[0];
    title.textContent='High platform';
    intro.textContent=count(data.n)+' runs · 23 powered bodies · 15 seconds each. Same starts within each roster. No extra training for the teenager in this comparison.';
    const sort=loadSort[loadIndex];
    const board=group.scores.slice().sort((a,b)=>b[sort]-a[sort]);
    caption.textContent='Counts over '+board[0].n+' starts per pack. Click a name to run its highest lift or deepest pile.';
    display([['Four or more',count(group.four)],['Foot support',count(group.step)],['Best rise',group.rise?group.rise+' cm':'—'],['Player hits',count(group.reach)]],
      ['4+','Foot','Rise','Hit'],['four','step','rise','reach'].indexOf(sort),
      board.map(r=>[r,[String(r.four),String(r.step),r.rise?r.rise.toFixed(1)+' cm':'—',String(r.reach)]]));
    note.textContent='4+ counts simultaneous chains of body weight, including low piles. Foot requires a loaded step on another body. Rise measures supported hip height above normal standing. A dash means no rise above 8.5 cm. A hit requires force on the player.';
  }
  function pick(){
    selected=choose.value;
    const sprint=selected===runner;
    const labels=sprint?['Bodies passed','Sideways movement','Stayed up','Four-body chains']:['Highest rise','Four-body chains','Foot support','Player hits'];
    rank.replaceChildren(...labels.map((v,i)=>new Option(v,(sprint?runSort:loadSort)[i])));
    rank.selectedIndex=sprint?runIndex:loadIndex;refresh();
  }
  choose.onchange=pick;
  rank.onchange=()=>{if(selected===runner)runIndex=rank.selectedIndex;else loadIndex=rank.selectedIndex;refresh()};
  open.onclick=async()=>{
    if(dialog.open)return;
    freeze(true);dialog.showModal();
    if(data)return;
    try{
      [data,sprints]=await Promise.all([report<Report>('pack-trials.json'),report<SprintReport>('pack-sprints.json').catch(()=>undefined)]);
      choose.replaceChildren();
      for(const group of data.tests)choose.add(new Option(group.name,group.tag));
      if(sprints)choose.add(new Option('Inside pack · Flow vs walk',runner));
      choose.value=selected;
      if(choose.selectedIndex<0)choose.selectedIndex=0;
      pick();
    }catch{
      data=undefined;intro.textContent='These comparison results could not be loaded. Close and reopen to retry.';
    }
  };
}
