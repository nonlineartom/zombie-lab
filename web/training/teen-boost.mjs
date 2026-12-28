// Search initial conditions for a physically supported reach at a high
// platform. No policy changes during this stage. Only the hoodie teenager
// is powered. A second, independent run evolves motor corrections.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {root,read,ledgeLab} from './ledge.mjs';
const [name,options='{}']=process.argv.slice(2);
const {shape='ribs',policy='brace',height=2.16,count=180,seconds=6.6,recover=false,rng=782999,source='first-teen'}=JSON.parse(options);
const shapes={
 // Legs extending across the approach offer low, yieldable footholds.
 rail:[[2,-.44,.71,.48,90,90],[2,-.44,-.55,1.05,-90,90]],
 heels:[[6,-.35,-.63,.56,-90,90],[0,-.44,1.07,1.16,92,90,15]],
 knee:[[2,-.33,.16,.51,90,90],[0,-.47,-.67,1.14,-90,90,22]],
 hips:[[6,-.33,-.09,.49,-90,90],[4,-.36,.89,1.13,87,90,15]],
 spine:[[2,-.33,-.08,.52,90,90],[2,-.98,.12,1.21,0,77],[6,-.97,-.32,1.88,0,77]],
 cross:[[2,-.40,-.41,.51,-90,90],[2,-.41,.27,1.08,90,90,5]],
 shelf:[[2,-.25,-.08,.55,90,90],[0,-.83,.16,1.14,-90,90],[6,-.38,.17,1.73,-90,90,85]],
 twist:[[0,-.29,-.09,.57,90,90],[6,-.57,.10,1.21,-90,90,85],[2,-.32,-.27,1.87,92,90,-92]],
 shallow:[[2,-.465,-.12,.54,90,90],[6,-.77,.15,1.15,-90,90]],
 flat:[[6,-.33,.02,.52,-90,90],[0,-.41,-.19,1.11,90,90,84]],
 road:[[2,-.42,.02,.6,-90,90],[0,-.96,.21,1.21,0,75],[2,-.91,-.24,1.88,-2,73],[6,-.26,.12,2.52,90,90,78]],
 ribs:[[2,-.44,-.03,.52,90,90],[0,-1.03,-.21,1.14,0,79],[6,-1.03,.21,1.86,0,79]],
 long:[[6,-.47,.02,.56,-90,90],[2,-1.01,.21,1.14,0,78],[2,-1.01,-.22,1.83,0,78]],
 stack:[[2,-.48,-.16,.53,90,90],[0,-.91,-.24,1.11,0,80],[6,-.98,.24,1.72,0,78],[2,-.27,.12,2.29,-90,90,81]],
 wide:[[9,-.60,.02,.65,90,90],[0,-1.06,-.20,1.33,0,76],[6,-1.06,.20,1.99,0,76]],
 low:[[2,-.48,-.16,.35,90,90],[8,-1.03,-.23,.8,0,75],[8,-1.03,.23,.8,0,75]]
};
const cfg={...(await read(source)).cfg,active:5,policy,layout:shapes[shape],height,playerX:.30};
assert.ok(cfg.layout&&height>1.8);
const opts={cfg,range:1.26,gate:.047,allowRecovery:.22};
const {h,reset,result}=await ledgeLab(opts);
const {sims:[s],data:d}=h.pack;
assert.equal(h.cast[0].id,'hoodie_teen');
let state=rng;
const u=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
const jitter=()=>2*(u()+u()+u()-1.5);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const arm=['l','r'].map(side=>3*s.mj.mj_name2id(s.model,1,side+'_upper_arm'+s.suffix));
assert.ok(arm.every(x=>x>=0));
const top=[],niche=new Map(),start=Date.now();
try{
 for(let i=0;i<count;i++){
   const n=i>13&&u()<.72;
   const parent=n?(u()<.21?[...niche.values()][Math.floor(u()*niche.size)]:top[Math.floor(u()**1.75*10)]):null;
   const launch=parent?{...parent.cfg}:{...cfg};
   if(i&&!parent){
     launch.x=-3.12-u()*1.45;launch.playerY=(u()-.5)*.32;launch.y=(u()-.5)*.76;
     launch.yaw=(launch.playerY-launch.y)*.305+jitter()*.085;
     launch.speed=.69+u()*.65;
   }else if(parent){
     const r=.06+u()**2;
     launch.x=clamp(launch.x+r*jitter()*.15,-4.7,-3);
     launch.y=clamp(launch.y+r*jitter()*.08,-.55,.55);
     launch.yaw+=r*jitter()*.045;launch.playerY=clamp(launch.playerY+r*jitter()*.06,-.4,.4);
     launch.speed=clamp(launch.speed+r*jitter()*.09,.57,1.45);
   }
   Object.assign(h.fixture,launch);
   reset();
   let best=-2.2,carry,close=-1.6;
   while(h.time<seconds-.004){
     h.tick();
     const p=d.xpos,r=s.rootQ,z=d.qpos[r+2]-s.restPelvis,x=d.qpos[r],up=s.pelvisR()[8];
     const support=h.trial.previous[0];
     if(!recover&&(s.out||h.report.low&&h.time>h.report.low+.18)||h.trial.strike)break;
     if(s.out)continue;
     if(up>.65&&z>-.13)close=Math.max(close,x);
     if(x< -1.6||up<.43||support<.10||z<.03)continue;
     for(const j of arm){
       const dist=Math.hypot(Math.max(0,Math.hypot(p[j]-launch.playerX,p[j+1]-launch.playerY)-.22),Math.max(0,height+.15-p[j+2]));
       // Clearances from the shoulder admit many different hand actions.
       const value=2.9*(1.75-dist)+1.0*z+.26*Math.min(1,support)+.19*up;
       if(value>best){best=value;carry={dist,x,z,t:h.time,support,up,shoulder:p[j+2]}}
     }
   }
   const a=result();
   const score=best+.76*close+.31*clamp(a.loaded.length,0,3)+.55*a.maxZ-.06*clamp(a.peak-21,0,12);
   const row={cfg:launch,gate:opts.gate,range:opts.range,score,carry,i,rng,shape,z:a.maxZ,load:a.bestZ,hand:a.hand,used:a.loaded};
   const cell=carry?[Math.floor(carry.dist*8),Math.floor(carry.z*12),a.loaded.join('/')].join('-'):'none';
   if(!niche.has(cell)||score>niche.get(cell).score)niche.set(cell,row);
   top.push(row);top.sort((a,b)=>b.score-a.score);if(top.length>15)top.pop();
   if(row===top[0]){
     console.log(i,score.toFixed(3),JSON.stringify(carry),a.loaded);
     await writeFile(new URL(name+'.json',root),JSON.stringify(row));
   }
   if(i%40===39)console.log('samples',i+1,'cells',niche.size,Math.round((Date.now()-start)/1000)+'s');
 }
 await writeFile(new URL(name+'-pool.json',root),JSON.stringify({top,variety:[...niche.values()]}));
}finally{h.dispose()}
