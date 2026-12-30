import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {readFile,writeFile,rename} from 'node:fs/promises';

const [file='results/focus-record.json',dest='../evidence/hunt/Pack_rush.html']=process.argv.slice(2);
const raw=await readFile(file,'utf8');
const {modes,scenes}=JSON.parse(raw);
assert.deepEqual(modes,['rally','coupled','free','scramble']);
assert.deepEqual(scenes.map(s=>s.n),[977,5977]);
for(const s of scenes){
  const {n,frames,roles,runs,target}=s;
  assert.equal(frames,71);
  assert.equal(roles.length,n);assert.ok(roles.every(i=>[0,1,2,3].includes(i)));
  assert.equal(target.length,frames);
  let start;
  for(const name of modes){
    const r=runs[name],b=gunzipSync(Buffer.from(r.values,'base64'));
    assert.equal(b.length,n*frames*6);
    const {conditional,nullConditional,local}=r.stats;
    assert.ok(nullConditional>=0&&nullConditional<=1);
    assert.ok(Math.abs(conditional-nullConditional-local)<1e-10);
    const a=new Uint16Array(b.buffer,b.byteOffset,b.byteLength/2);
    const pos=new Int16Array(2*n);
    let total=0,pairs=0,linked=0,both=0,expected=0;
    for(let j=0;j<frames;j++){
      const k=j*3*n;
      let framesA=0,framesB=0,edges=0;
      for(let i=0;i<2*n;i++){
        pos[i]+=a[k+i];assert.ok(Math.abs(pos[i])<=100*s.half+20);
      }
      if(!j){start??=pos.slice();assert.deepEqual(pos,start)}
      for(let i=0;i<n;i++){
        const v=a[k+2*n+i],other=(v&8191)-1;
        assert.ok(other<n&&i!==other);
        if(j<=5){assert.ok(!(v&8192));continue}
        if(other>=0){
          edges++;framesA+=+!!(v&8192);framesB+=+!!(a[k+2*n+other]&8192);
        }
        pairs+=+(other>=0);
        if(!(v&8192))continue;
        total++;
        if(other>=0){
          linked++;both+=+!!(a[k+2*n+other]&8192);
        }
      }
      if(edges)expected+=framesA*framesB/edges;
    }
    assert.equal(r.stats.chance,expected/pairs);
    assert.equal(r.stats.nullConditional,expected/linked);
    assert.equal(r.stats.surge,total/((frames-6)*n));
    assert.equal(r.stats.conditional,both/linked);
    assert.equal(r.stats.paired,both/pairs);
  }
}
const template=await readFile(new URL('pulse-replay.html',import.meta.url),'utf8');
assert.equal(template.split('__RECORD__').length,2);
await writeFile(dest+'.tmp',template.replace('__RECORD__',()=>raw.replaceAll('<','\\u003c')));
await rename(dest+'.tmp',dest);
console.log('Verified duration, starting positions and all speed markers. Saved',dest);
