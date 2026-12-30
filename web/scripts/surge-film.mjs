// Two independently simulated takes. The only experimental change is
// the local timing message. Verify every published frame before pairing.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fullHunt} from '../src/huntScenes.ts';

const windows=process.env.WINDOWS==='1';
const [dir=windows?'../scratch/window-film':'../scratch/surge-film',
  dest=windows?'../evidence/hunt/Join_the_rush.mp4':'../evidence/hunt/Yard_surges.mp4',input]=process.argv.slice(2);
const raw=await readFile(input||new URL('../../evidence/hunt/Pack_replay.html',import.meta.url),'utf8');
const set=input?JSON.parse(raw):JSON.parse(raw.split('id="trials">')[1].split('</script>')[0]).sets.find(s=>s.surge&&!!s.windowed===windows);
assert.ok(set?.surge&&!!set.windowed===windows);
const env=process.env;
const run=(app,args)=>execFileSync(app,args,{stdio:'inherit'});
const ff=(...args)=>run('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
const params={zoom:+(env.ZOOM??(windows?1.11:1.44)),pan:+(env.PAN??(windows?1.72:.96)),tilt:+(env.TILT??(windows?.08:.19))};
const seconds=+(env.SECONDS_CAPTURE??6);
const lead=+(env.LEAD??2.2);
const root=resolve(dir),out=resolve(dest);
await mkdir(root,{recursive:true});
assert.ok(out.endsWith('.mp4'));
const picks=env.CASE?env.CASE.split(',').map(Number):[set.windowed?5:7];
const proof=env.PROOF==='1';
assert.ok(proof||picks.length===1);
for(const number of picks){
  const scene=set.entries[number-1];
  const {who,other,seed,mode,scatter,names}=scene;
  const frame=scene.at/1000;
  const start=proof?frame:Math.round(Math.min(scene.seconds-seconds,Math.max(0,frame-lead))*50)/50;
  const n=proof?4:Math.round(50*seconds);
  assert.ok(n>0&&start>=0&&frame>=start&&start+n/50<=scene.seconds);
  const files=[],summaries=[];
  let pose;
  for(const key of (proof?[set.modes[1]]:set.modes.slice(0,2))){
    const solo=key===set.modes[0],name=number+'-'+(solo?'solo':'shared')+(proof?'-frame':'');
    const source=scene.routes[1][key];
    const q=new URLSearchParams(fullHunt);
    for(const [k,v] of Object.entries({seed,scatter,view:'close',who,duo:other,duet:windows,hunt:mode==='wild'?'wild':'mixed',
        surges:true,soloTiming:solo,continuous:!set.windowed,frames:n,start,hd:true,slow:true,notes:true,audit:true,foley:!proof,rushfilm:true,...params})){
      if(v===false)q.delete(k);else q.set(k,v===true?'':String(v));
    }
    const file=join(root,name+'.mp4'),info=join(root,name+'.query');
    let cached=false;
    if(env.REUSE==='1'){
      try{cached=(await readFile(info,'utf8'))===q.toString()}catch(e){if(e.code!=='ENOENT')throw e}
    }
    if(!cached){
      const part=join(root,name+'-render.mp4');
      run(process.execPath,['scripts/film-horde.mjs',part,q.toString()]);
      await rename(part,file);await rename(part+'.json',file+'.json');
      await writeFile(info,q.toString());
    }
    const data=JSON.parse(await readFile(file+'.json','utf8'));
    assert.equal(data.length,n);
    pose??=data[0].start;assert.deepEqual(data[0].start,pose);
    assert.deepEqual(data[0].roles,source.roles);
    let together=0,triggered=false;
    for(const [i,d] of data.entries()){
      const ms=Math.round(1000*d.t);
      assert.equal(ms,Math.round(start*1000)+(i+1)*20);
      const damage=source.events.reduce((sum,e)=>sum+(e[0]<=ms?e[3]:0),0);
      assert.equal(d.hp,Math.max(0,100-damage));
      if(set.windowed){
        const decisions=source.offers.map(rows=>rows.findLast(o=>o[0]<ms)?.slice(0,2)??[-1,0]);
        assert.deepEqual(d.pace,decisions);
      }
      const r=source.strides[Math.floor(ms/200)];
      if(!r){assert.equal(d.surge,undefined);continue}
      const [mask,views]=r;
      assert.equal(d.surge.mask,mask);
      assert.deepEqual(d.surge.speed,views.map(v=>v?v[0]:-1));
      const pairs=[];
      for(const [j,v] of views.entries()){
        if(!(mask&(1<<j)))continue;
        const l=v[3];
        if(l>=0&&mask&(1<<l)&&(l>j||views[l][3]!==j))pairs.push(j,l);
      }
      assert.deepEqual(d.surge.pairs,pairs);
      const matched=pairs.some((j,z)=>z%2===0&&((j===who&&pairs[z+1]===other)||(j===other&&pairs[z+1]===who)));
      if(matched){
        together++;
        if(ms>=scene.at&&ms<scene.at+200)triggered=true;
      }
    }
    assert.equal(triggered,!solo);
    files.push(file);
    const recorded=source.events.filter(e=>e[0]>1000*start&&e[0]<=1000*start+n*20);
    assert.deepEqual(data.flatMap(d=>d.impacts),recorded);
    summaries.push({key,framesTogether:together,hpAtStart:data[0].hp,hpAtEnd:data.at(-1).hp,contacts:recorded});
    console.log('Verified',key,n,'frames,',together,'with both runners linked,',recorded.length,'contacts');
    if(proof)ff('-i',file,'-frames:v','1','-vf','crop=640:720:320:0','-q:v','2',join(root,name+'.jpg'));
  }
  if(proof)continue;
  const duration=n/25,part=out+'.part.mp4';
  const graph=[
    '[0:v]crop=640:720:320:0[a]','[1:v]crop=640:720:320:0[b]',
    '[a][b]hstack=inputs=2,setsar=1,setpts=PTS-STARTPTS,fade=t=out:st='+(duration-.34)+':d=0.34[v]',
    '[0:a]pan=stereo|c0=.8*c0+.09*c1|c1=.27*c1[l]',
    '[1:a]pan=stereo|c0=.27*c0|c1=.8*c1+.09*c0[r]',
    '[l][r]amix=inputs=2:normalize=0,loudnorm=I=-19:LRA=11:TP=-2,aresample=48000,apad,atrim=end_sample='+
      (1920*n)+',asetpts=N/SR/TB,afade=t=out:st='+(duration-.4)+':d=0.4[s]',
  ];
  ff('-i',files[0],'-i',files[1],'-filter_complex',graph.join(';'),'-map','[v]','-map','[s]',
    '-c:v','libx264','-preset','medium','-threads','4','-crf','19','-pix_fmt','yuv420p',
    '-c:a','aac','-b:a','160k','-ar','48000','-movflags','+faststart','-metadata',
    windows?'title=Zombie Lab | Join the rush':'title=Zombie Lab | Rushing together','-metadata','comment=Recorded from two matched 26-body trials on Apple M6',part);
  const {streams}=JSON.parse(execFileSync('ffprobe',['-v','error','-of','json','-show_streams',part]));
  const v=streams.find(x=>x.codec_type==='video'),a=streams.find(x=>x.codec_type==='audio');
  assert.equal(+v.nb_frames,n);assert.equal(v.width,1280);assert.equal(v.height,720);assert.equal(v.avg_frame_rate,'25/1');
  assert.equal(a.channels,2);assert.equal(+a.sample_rate,48000);assert.ok(Math.abs(+a.duration-duration)<.055);
  await rename(part,out);
  const decisionInfo={};
  if(set.windowed){
    decisionInfo.selector=set.learned;
    decisionInfo.names=names;
    decisionInfo.roles=scene.routes[1][set.modes[1]].roles.map(i=>['Aggressive','Fast','Boisterous','Clever'][i]);
    decisionInfo.paces=['Usual','Soft','Full'];
    decisionInfo.runs=summaries.map(({key})=>{
      const {offers,blocks}=scene.routes[1][key];
      return {key,choices:[who,other].map(j=>offers[j].map(r=>r.slice(0,2))),
        defenses:blocks.filter(b=>b.ms>start*1000&&b.ms<=(start+seconds)*1000)};
    });
  }
  const manifest={number,seed,mode,scatter,who,other,duo:[names[who],names[other]],at:frame,start,...decisionInfo,
    speed:.5,frames:n,seconds:duration,camera:params,summaries};
  await writeFile(out.replace(/\.mp4$/,'.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log('Saved',out,duration,'seconds at half speed.');
}
