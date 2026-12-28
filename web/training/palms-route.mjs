// Candidate selection uses only body-relative quantities observed as a
// raised shoulder first comes into range. A learner is selected once per
// approach. Its actions still respond to the changing contacts and body.
export function approach(s,palm,probe,load){
 const d=s.data,q=d.qpos,v=d.qvel,p=d.site_xpos,m=s.pelvisR(),r=s.rootQ,u=s.rootV;
 const g=s.groundZ,x=q[r],y=q[r+1],z=q[r+2],len=1/Math.max(.5,Math.hypot(m[0],m[3])),fx=m[0]*len,fy=m[3]*len;
 const vx=v[u],vy=v[u+1],tx=q[s.pxQ]-x,ty=q[s.pyQ]-y;
 const h=[z-g,m[6],m[7],m[8],vx*fx+vy*fy,-vx*fy+vy*fx,v[u+2],v[u+3],v[u+4],v[u+5],tx*fx+ty*fy,ty*fx-tx*fy];
 const top=(a,b)=>probe(x+a*fx-b*fy,y+a*fy+b*fx)-g;
 for(const a of [.05,.30,.55,.75])h.push(top(a,0));
 for(let side=0;side<2;side++){
   const sign=1-2*side,{map,hand:j,foot:k}=palm.sides[side];
   const handX=(p[j]-x)*fx+(p[j+1]-y)*fy,handY=(p[j+1]-y)*fx-(p[j]-x)*fy;
   const b=d.xpos;
   h.push(handX,handY*sign,p[j+2]-g,(b[k]-x)*fx+(b[k+1]-y)*fy,b[k+2]-g,load.foot[side],load.palm[side]);
   for(const m of [0,1,6,8])h.push(q[s.jq[map[m]]],v[s.jv[map[m]]]);
   for(const a of [.28,.45,.55,.75]){
     let hi=0,near=.76;
     for(let j=0;j<12;j++){
       const cross=.10+.055*j,t=top(a,sign*cross);
       hi=Math.max(t,hi);
       if(t>.29)near=Math.min(near,cross);
     }
     h.push(hi,near);
   }
 }
 return h;
}
export function selectRoute(route,h){
 const q=new Float64Array(route.layers.length);
 for(const tree of route.forest){
   let node=tree;
   while(node.length===4&&Array.isArray(node[2]))node=h[node[0]]<node[1]?node[2]:node[3];
   for(let j=0;j<q.length;j++)q[j]+=node[j];
 }
 let best=0;
 for(let j=1;j<q.length;j++)if(q[j]>q[best])best=j;
 return best;
}
