// Observation only. No forecast or intended path. Amber ripples identify
// measured impacts. A short line shows how far the recipient has travelled
// at hip level in the ground plane, starting at that instant.
import type { Frame, Binding } from './hordeWorld.ts';
import type { buildView } from './hordeView.ts';
type View=Pick<Awaited<ReturnType<typeof buildView>>,'screenPoint'>;
export function siegeInk(pen:CanvasRenderingContext2D,cam:View,binding:Binding,f:Frame,loads=true,highlight=-1,isolated=false,visible?:Set<number>){
  const {surge:b,trial}=f;
  const mark=b?.i??highlight;
  const scale=Math.max(.77,Math.min(1.6,pen.canvas.width/1280));
  const point=cam.screenPoint;
  pen.save();
  pen.lineCap=pen.lineJoin='round';
  const line=(stroke:string,w=2)=>{
    pen.lineWidth=(w+3)*scale;pen.strokeStyle='#071418d8';pen.stroke();
    pen.lineWidth=w*scale;pen.strokeStyle=stroke;pen.stroke();
  };
  if(loads&&b)for(const h of b.hits){
    const age=f.t-h.t;
    if(age<0||age>1.02)continue;
    const dot=point(h.x,h.y,h.z);
    if(dot.visible&&age<.34){
      pen.globalAlpha=1-age/.34;
      pen.beginPath();pen.arc(dot.x,dot.y,(9+age*56)*scale,0,2*Math.PI);
      line('#ffbd69',2.7);
    }
    if(!h.up||age>.85)continue;
    const r=3*binding.rigs[h.i].root;
    const comparison=f.walkControl?.[h.i];
    const p=point(comparison?.[0]??h.originX,comparison?.[1]??h.originY,.11),q=point(f.pos[r],f.pos[r+1],.11);
    if(!p.visible||!q.visible||Math.hypot(p.x-q.x,p.y-q.y)<6*scale)continue;
    pen.globalAlpha=Math.min(.95,(.85-age)*5);
    const colour=comparison||h.side>=.22?'#ffbf64':'#e9eeed';
    pen.beginPath();pen.moveTo(p.x,p.y);pen.lineTo(q.x,q.y);line(colour,comparison?3:2);
    if(comparison){
      pen.beginPath();pen.arc(p.x,p.y,8*scale,0,2*Math.PI);
      pen.fillStyle='#102229';pen.fill();line('#fff',2.3);
      pen.beginPath();pen.arc(q.x,q.y,7*scale,0,2*Math.PI);pen.fillStyle='#102229';pen.fill();
    }
    pen.beginPath();pen.arc(q.x,q.y,(comparison?5:4)*scale,0,2*Math.PI);
    pen.fillStyle=colour;pen.fill();
  }
  pen.globalAlpha=1;
  if(loads&&highlight===5)for(const p of trial?.stack?.hands??[]){
    if(visible&&!visible.has(p.base))continue;
    const spot=point(p.x,p.y,p.z);if(!spot.visible)continue;
    pen.beginPath();pen.arc(spot.x,spot.y,19*scale,0,2*Math.PI);
    line('#b9b0ff',3.7);
    pen.beginPath();pen.arc(spot.x,spot.y,4*scale,0,2*Math.PI);
    pen.fillStyle='#f0ebff';pen.fill();
  }
  if(loads&&highlight===5)for(const p of trial?.stack?.plants??[]){
    if(visible&&!visible.has(p.base))continue;
    const spot=point(p.x,p.y,p.z);if(!spot.visible)continue;
    pen.beginPath();pen.arc(spot.x,spot.y,16*scale,0,2*Math.PI);
    line(p.right?'#ffcb7c':'#86ffe4',3.4);
  }
  if(loads&&!b&&!isolated)for(const link of trial?.stack?.path??[]){
    if(visible&&(!visible.has(link.top)||!visible.has(link.base)))continue;
    const mid=point(link.x,link.y,link.z);if(!mid.visible)continue;
    const [p,q]=[link.top,link.base].map(i=>{
      const j=binding.rigs[i].root*3;return point(f.pos[j],f.pos[j+1],f.pos[j+2]);
    });
    if(!p.visible||!q.visible)continue;
    pen.beginPath();pen.moveTo(p.x,p.y);pen.lineTo(mid.x,mid.y);pen.lineTo(q.x,q.y);line('#ffd198');
    pen.beginPath();pen.arc(mid.x,mid.y,7*scale,0,2*Math.PI);
    pen.fillStyle=link.sole?'#59ffe0':'#ffd198';pen.fill();
    pen.lineWidth=2*scale;pen.strokeStyle='#112229';pen.stroke();
  }
  if(mark>=0&&binding.rigs[mark]){
    const j=3*binding.names.indexOf('head'+binding.rigs[mark].suffix);
    if(j>=0){
      const p=point(f.pos[j],f.pos[j+1],f.pos[j+2]+.19);
      if(p.visible){
        pen.beginPath();pen.moveTo(p.x,p.y);pen.lineTo(p.x-10*scale,p.y-16*scale);
        pen.lineTo(p.x+10*scale,p.y-16*scale);pen.closePath();
        pen.strokeStyle='#071b1a';pen.lineWidth=4*scale;pen.stroke();pen.fillStyle='#74ffe0';pen.fill();
      }
    }
  }
  pen.restore();
}
