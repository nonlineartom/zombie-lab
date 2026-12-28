// Summarize matched trials. Keep misses and failures in the report.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [suffix='final',...tasks]=process.argv.slice(2);
const avg=(a,f=x=>x)=>a.length?a.reduce((s,x)=>s+f(x),0)/a.length:null;
const sd=(a,f)=>{const m=avg(a,f);return Math.sqrt(avg(a,r=>(f(r)-m)**2))};
const mid=(a,f)=>{const s=a.map(f).sort((x,y)=>x-y),k=s.length>>1;return (s[k]+s[s.length-1-k])*.5};
const results={};
function stats(task,runs){
  if(task==='queue'){
    const pairs=runs.filter(pair=>pair.every(r=>r.impact!==null));
    const out={placements:runs.length,bothContact:pairs.length,largerImpulse:pairs.filter(([a,b])=>b.impulse>a.impulse).length};
    for(const [i,k] of ['weak','strong'].entries()){
      const all=runs.map(pair=>pair[i]),rs=pairs.map(pair=>pair[i]);
      out[k]={contacts:all.filter(r=>r.impact!==null).length,passes:rs.filter(r=>r.pass).length,
        impulse:avg(rs,r=>r.impulse),allImpulse:avg(all,r=>r.impulse),lateral:avg(rs,r=>Math.abs(r.lateral)),time:avg(rs,r=>r.contactTime),
        rearTravel:avg(rs,r=>r.rearTravel),frontTravel:avg(rs,r=>r.frontTravel),side:avg(rs,r=>Math.abs(r.frontSide))};
    }
    return out;
  }
  if(task==='push'){
    const pairs=runs.filter(pair=>pair.every(r=>r.advance!==null)),c=pairs.flat();
    const all=runs.flat().filter(r=>r.advance!==null);
    return {placements:runs.length,contacts:all.length,bothContact:pairs.length,strongerLed:c.filter(r=>r.advance>0).length,
      strongestPairMean:pairs.filter(pair=>avg(pair,r=>r.advance)>0).length,
      midpointCM:avg(c,r=>r.advance*100),allContactMidCM:avg(all,r=>r.advance*100),
      strongTravel:avg(c,r=>r.strongDistance),weakTravel:avg(c,r=>r.weakDistance),
      strongUp:avg(c,r=>+r.strongUp),weakUp:avg(c,r=>+r.weakUp),
      impulse:avg(c,r=>r.impulse)};
  }
  const data={};
  for(const [index,status] of [[0,'fixed'],[1,'varied']]){
    const rs=runs.map(pair=>pair[index]);
    data[status]={n:rs.length,up:avg(rs,r=>r.up),power:avg(rs,r=>r.power)};
    const out=data[status];
    if(task==='rise'||task==='walk'){
      out.peakMedian=mid(rs,r=>r.peak);out.peakMax=Math.max(...rs.map(r=>r.peak));
      out.completed=rs.filter(r=>r.standing).length;
      out.duration=avg(rs,r=>r.seconds);out.speed=avg(rs,r=>r.speed);out.speedSD=sd(rs,r=>r.speed);
      out.minSpeed=Math.min(...rs.map(r=>r.speed));out.maxSpeed=Math.max(...rs.map(r=>r.speed));
    }else{
      out.reached=avg(rs,r=>r.reached);out.contacts=avg(rs,r=>r.contacts);out.collided=avg(rs,r=>r.pairs);
      if(task==='contact')for(const k of ['damage','hands','mouths','latches'])out[k]=avg(rs,r=>r[k]);
    }
  }
  return data;
}
for(const task of tasks.length?tasks:['walk','rise','push','queue','yard','contact']){
  const path=new URL('../../evidence/individual/'+task+'-'+suffix+'.jsonl',import.meta.url);
  const lines=(await readFile(path,'utf8')).trim().split('\n').map(l=>JSON.parse(l));
  if(task==='queue')for(const r of lines)Object.assign(r,{task,vary:r.strong,id:r.rear+' behind '+r.front});
  const pairs=[];
  for(let k=0;k<lines.length;k+=2){
    const first=lines[k],second=lines[k+1];
    assert.equal(first.task,task);assert.equal(second.task,task);
    assert.equal(first.seed,second.seed);assert.equal(first.id,second.id);
    assert.ok(task==='push'?first.highLeft&&!second.highLeft:!first.vary&&second.vary);
    pairs.push([first,second]);
  }
  const ids=[...new Set(lines.map(r=>r.id).filter(Boolean))];
  const total=stats(task,pairs),each=Object.fromEntries(ids.map(id=>[id,stats(task,pairs.filter(pair=>pair[0].id===id))]));
  if(task==='walk')for(const k of ['fixed','varied'])total[k].withinBodySD=avg(Object.values(each),b=>b[k].speedSD);
  results[task]={total,each};
}
console.log(JSON.stringify(results,(k,v)=>typeof v==='number'?+v.toFixed(5):v,2));
