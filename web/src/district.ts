// 100 x 100 m container staging area. The large-crowd trial is deliberately
// separate from the eleven-body platform and ramp experiments.
import type { Obstacle } from './arena.ts';
export const district:Obstacle[]=[
  {x:-12,y:5,w:2.5,d:7.2,h:2.45,kind:'container'},
  {x:11,y:-7,w:2.5,d:7.2,h:2.45,kind:'container'},
  {x:3,y:15,w:7.5,d:.62,h:1.08,kind:'barrier'},
  {x:-5,y:-16,w:6.4,d:.56,h:1.05,kind:'barrier'},
  {x:19,y:12,w:3,d:2.4,h:1.43,kind:'crate'},
  {x:-21,y:-10,w:3.4,d:2.25,h:1.44,kind:'crate'},
  {x:24,y:-24,w:2.5,d:7.2,h:2.45,kind:'container'},
  {x:-25,y:24,w:2.5,d:7.2,h:2.45,kind:'container'},
];
export const waveHalf=74;
const perimeter=(half:number)=>[-1,1].flatMap(s=>[
  {x:0,y:s*(half+.2),w:2*half+.8,d:.4,h:3},{x:s*(half+.2),y:0,d:2*half,w:.4,h:3}
]);
export const fence=perimeter(50);
const walls=(half:number)=>[...perimeter(half),...district].map(({x,y,w,d,h},i)=>
  '<geom name="district_'+i+'" class="world" type="box" size="'+[w/2,d/2,h/2].join(' ')+'" pos="'+[x,y,h/2].join(' ')+'"/>').join('');
export const districtXml=walls(50),waveXml=walls(waveHalf);

// The near rigs need clear space for their actual limbs inside the opening.
// Scatter several small groups and individual walkers throughout that area.
export function nearPacks(ids:string[],rand:()=>number){
  const centers=Array.from({length:2+Math.floor(rand()*3)},()=>{
    const a=2*Math.PI*rand(),r=3.7+1.95*rand();
    return {x:r*Math.cos(a),y:r*Math.sin(a)};
  });
  const bodies:{x:number;y:number;yaw:number;room:number}[]=[];
  for(const id of ids){
    const room=id==='bloated_giant'?.90:id==='legless'?.80:.61;
    let pos;
    for(let attempt=0;attempt<900&&!pos;attempt++){
      const c=centers[Math.floor(rand()*centers.length)];
      const free=rand()<.13||attempt>45;
      const a=rand()*2*Math.PI,r=(free?6.18:2.27)*Math.sqrt(rand());
      const x=(free?0:c.x)+r*Math.cos(a),y=(free?0:c.y)+r*Math.sin(a);
      const distance=Math.hypot(x,y);
      if(distance<2.22+room||distance+room>6.96)continue;
      if(bodies.some(b=>(x-b.x)**2+(y-b.y)**2<(room+b.room)**2))continue;
      pos={x,y,yaw:Math.atan2(-y,-x)+(rand()-.5)*1.14,room};
    }
    if(!pos)throw Error('Unable to place the near group');
    bodies.push(pos);
  }
  return bodies;
}
