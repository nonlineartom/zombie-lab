// Profile tuples are horizontal run, rise along the face and a vertical
// discontinuity at the lower edge, in metres. All faces are actual boxes.
export const grades={
  // Broader uphill walks, with lips and steeper sections at different distances.
  long:[[.46,.055,0],[.56,.093,.012],[.49,.081,.014],[.53,.087,.01],[.42,.066,.012]],
  banks:[[.57,.067,0],[.56,.134,.012],[.52,.078,.01],[.52,.132,.012],[.52,.071,.01]],
  switch:[[.55,.06,0],[.36,.108,.007],[.68,.079,.008],[.35,.099,.01],[.51,.075,.008]],
  scallop:[[.5,.051,0],[.23,.104,.01],[.51,.064,.009],[.48,.068,.009],[.22,.094,.008],[.51,.068,.009]],
  path:[[.62,.075,0],[.51,.083,.008],[.56,.058,.008],[.24,.104,.008],[.54,.074,.008]],
  gulch:[[.66,.067,0],[.48,.095,.011],[.51,.07,.015],[.22,.113,.008],[.45,.059,.009]],
  narrow:[[.71,.081,0],[.34,.089,.011],[.55,.074,.009],[.156,.092,.008],[.56,.061,.009]],
  lowstep:[[.72,.076,0],[.5,.071,.011],[.53,.085,.009],[.143,.081,.009],[.62,.064,.009]],
  upstart:[[.48,.052,0],[.24,.101,.011],[.55,.064,.009],[.48,.084,.009],[.61,.079,.013]],
  // Narrow worn sill and a sharper rise between two longer shallow faces.
  bridle:[[.49,.044,0],[.19,.107,.01],[.47,.075,.012]],
  slot:[[.47,.051,0],[.15,.107,.009],[.53,.068,.012]],
  drift:[[.5,.06,0],[.20,.127,.01],[.45,.086,.013]],
  ravel:[[.53,.068,0],[.21,.144,.011],[.51,.084,.014]],
  shingle:[[.48,.061,0],[.24,.112,.013],[.23,.085,.011],[.38,.072,.009]],
  cutback:[[.49,.066,0],[.20,.126,.009],[.42,.075,.012],[.38,.062,.009]],
  shoulder:[[.52,.066,0],[.27,.131,.012],[.41,.076,.009],[.37,.052,.008]],
  rubble:[[.43,.055,0],[.175,.137,.016],[.33,.065,.015]],
  toe:[[.44,.074,0],[.18,.15,.014],[.34,.076,.012]],
  paving:[[.46,.052,0],[.24,.13,.014],[.44,.081,.014]],
  brokenLip:[[.42,.075,0],[.22,.176,.022],[.31,.082,.025]],
  trough:[[.42,.09,.015],[.25,.19,.012],[.37,.062,.018]],
  ledge:[[.47,.075,.015],[.23,.18,.023],[.38,.085,.022]],
  stepper:[[.39,.06,0],[.26,.204,.02],[.38,.068,.02]],
  rise:[[.50,.09,0],[.31,.236,.02],[.49,.12,.025]],
  heap:[[.53,.10,0],[.31,.24,.02],[.52,.13,.022]],
  crest:[[.55,.10,0],[.26,.223,.013],[.47,.075,.017]],
  crawl:[[.62,.10,0],[.29,.245,.016],[.52,.091,.027]],
  split:[[.51,.11,0],[.30,.215,.024],[.50,.11,.018]],
  cut:[[.51,.12,0],[.38,.16,.01],[.31,.25,.027],[.44,.09,.018]],
  edge:[[.48,.085,0],[.38,.14,.016],[.28,.23,.03],[.42,.12,.022]],
  talus:[[.51,.07,0],[.41,.18,.03],[.34,.24,.032],[.44,.11,.025]],
  slab:[[.56,.09,0],[.39,.21,.045],[.28,.235,.032],[.43,.09,.022]],
  spill:[[.56,.09,0],[.44,.17,.025],[.30,.25,.02],[.50,.12,.014]],
  crumbled:[[.5,.08,0],[.6,.16,.025],[.53,.21,.04],[.46,.14,.025]],
  channel:[[.44,.08,0],[.46,.14,.025],[.35,.29,.032],[.39,.09,.035]],
  shelf:[[.44,.10,0],[.43,.14,.02],[.29,.238,.02],[.40,.115,.015]],
  gully:[[.46,.09,0],[.38,.24,.035],[.29,.205,.025],[.52,.10,.015]],
  broken:[[.50,.08,0],[.49,.21,.055],[.47,.27,.035],[.48,.12,.075]],
  notch:[[.50,.07,0],[.47,.23,.042],[.45,.18,.028],[.35,.13,.045]],
  ridge:[[.54,.15,.015],[.45,.35,.08],[.40,.19,.070],[.47,.16,.06]],
  quarry:[[.5,.08,0],[.6,.16,.025],[.53,.21,.04],[.46,.14,.025]],
  mild:[[.56,.17,0],[.62,.29,.035],[.56,.28,.025]],
  slope:[[.58,.24,0],[.60,.42,.05],[.54,.29,.035]],
  rough:[[.46,.12,0],[.47,.38,.065],[.46,.22,.09],[.44,.32,.045]],
  wall:[[.41,.13,.01],[.52,.54,.075],[.48,.32,.07],[.45,.39,.055]],
  crag:[[.41,.125,0],[.42,.40,.12],[.38,.31,.09],[.44,.32,.14]],
  short:[[.54,.19,0],[.46,.40,.058],[.38,.16,.054]],
  sheer:[[.40,.15,0],[.54,.69,.11],[.44,.41,.07]],
  triple:[[.39,.05,.055],[.43,.09,.185],[.38,.08,.18],[.40,.09,.175]],
  incline:[[1.55,.91,0]],
  steep:[[1.55,1.30,0]]
};
export function terrain({grade='rough',scale=1,width=4.6,lip=0,rocks}={}){
 const faces=Array.isArray(grade)?grade:grades[grade];
 if(!faces||!faces.length)throw Error('Unknown grade '+grade);
 const origin=-faces.reduce((x,[dx])=>x+dx,0);
 let x=origin,z=0;
 const slabs=faces.map(([dx,rise,step=0],i)=>{
   const dz=rise*scale,lip=step*scale;
   if(!(dx>0&&dz>=0&&lip>=0))throw Error('Invalid bank');
   const length=Math.hypot(dx,dz),sn=dz/length,cs=dx/length,angle=Math.atan2(dz,dx);
   const tilt=-angle/2,q=Math.cos(tilt),t=Math.sin(tilt);
   z+=lip;
   // Extend the lower face into the ground or beneath the next box.
   // Thickness is capped to keep the lower bank from jutting through the upper.
   const thick=Math.min(.24,Math.max(.07,z*.5+.05));
   const pos=[x+dx/2+sn*thick,0,z+dz/2-cs*thick];
   const size=[length/2,width/2,thick],quat=[q,0,t,0];
   const slab={name:'bank_'+i,pos,size,quat,x,z,dx,dz,angle};
   x+=dx;z+=dz;
   return slab;
 });
 const h=z+lip;
 const surface=(px,py)=>{
   if(px>=0&&px<=3.6&&Math.abs(py)<=2.3)return h;
   if(px<origin||px>=0||Math.abs(py)>width/2)return 0;
   for(let i=slabs.length-1;i>=0;i--){
      const a=slabs[i];if(px>=a.x)return a.z+a.dz*(px-a.x)/a.dx;
   }
   return 0;
 };
 const banks=slabs.map(({name,pos,size,quat})=>({name,pos,size,quat}));
 for(const [i,a] of slabs.entries())if(a.z>.025){
   const h=a.z-.005;
   banks.push({name:'support_'+i,pos:[a.x+a.dx/2,0,h/2],size:[a.dx/2,width/2,h/2],quat:[1,0,0,0]});
 }
 const stones=[],edges=[];
 // Broad broken shoulders on some grades. Every stone is rendered from
 // the exact centre and dimensions used for collision and sensing.
 const blocks={
   rubble:[[-.605,1,.205,.45,.70,.74]],
   toe:[[-.655,1,.27,.44,.69,.82]],
   paving:[[-.78,1,.265,.59,.68,.9]],
   brokenLip:[[-.64,1,.22,.48,.74,.76]],
   trough:[[-.715,1,.22,.48,.64,.685]],
   ledge:[[-.69,1,.25,.55,.68,.84]],
   stepper:[[-.72,1,.26,.5,.62,.81],[-.27,-1,.38,.39,.57,.42]],
   rise:[[-.87,1,.237,.52,.65,.855]],
   heap:[[-.91,-1,.25,.57,.65,.91]],
   crest:[[-.84,1,.275,.57,.68,.935]],
   crawl:[[-.96,-1,.207,.54,.74,.84]],
   split:[[-.92,-1,.225,.48,.64,.82],[-.64,1,.29,.47,.69,1.0]],
   cut:[[-1.13,-1,.245,.45,.63,.885]],
   edge:[[-.96,1,.246,.50,.76,.89]],
   talus:[[-1.04,-1,.285,.49,.72,.947],[-.43,-1,.35,.35,.64,.96]],
   slab:[[-1.18,1,.25,.42,.56,.85],[-.62,1,.325,.48,.71,.96]],
   spill:[[-1.33,-1,.24,.44,.72,.91],[-.55,1,.32,.51,.65,1.04]],
   crumbled:[[-1.55,1,.23,.52,.74,.82],[-1.27,-1,.22,.54,.66,.94],[-.84,1,.24,.44,.58,.99],[-.51,-1,.21,.43,.70,1.03]],
   channel:[[-1.1,-1,.26,.44,.67,.88],[-.76,1,.26,.41,.72,.99],[-.4,-1,.29,.37,.55,1.05]],
   shelf:[[-1.08,1,.26,.45,.68,.83],[-.83,-1,.27,.52,.56,.98],[-.39,1,.25,.38,.54,1.1]],
   gully:[[-1.06,1,.235,.48,.65,.92],[-.74,-1,.23,.52,.52,1.04],[-.28,1,.27,.45,.57,1.16]],
   broken:[[-1.39,-1,.215,.39,.58,.62],[-1.03,1,.235,.39,.53,.79],[-.58,-1,.25,.43,.58,.90]],
   notch:[[-1.42,1,.205,.45,.59,.55],[-1.26,-1,.23,.38,.45,.64],[-.84,1,.245,.49,.52,.73],[-.6,-1,.27,.34,.67,.81]],
   ridge:[[-1.48,-1,.24,.46,.65,.70],[-1.28,1,.28,.52,.47,.58],[-.85,1,.22,.25,.61,.89],[-.61,-1,.26,.47,.54,1.12]],
   quarry:[[-1.55,1,.23,.52,.74,.61],[-1.27,-1,.22,.54,.66,.72],[-.84,1,.24,.44,.58,.78],[-.51,-1,.21,.43,.70,.86]],
 };
 for(const [px,sign,inner,length,w,h0,rise=0] of rocks??blocks[grade]??[]){
    if(!(length>0&&w>0&&h0>0))throw Error("Invalid stone on "+grade);
    const y=sign*(inner+w/2),high=h0*scale;
    if(rise>0){
       // Rise along the shoulder. The thin top slab intersects a solid base
       // at its upper end so no gap opens between these two world boxes.
       const dz=rise*scale,len=Math.hypot(length,dz),cs=length/len,sn=dz/len;
       const angle=-Math.atan2(dz,length)/2,thick=.5*cs*(dz+.024);
       const pos=[px+sn*thick,y,high+dz/2-cs*thick],size=[len/2,w/2,thick],quat=[Math.cos(angle),0,Math.sin(angle),0];
       const name='bank_edge_'+edges.length;
       const box={name,pos,size,quat};
       banks.push({name:'support_'+(slabs.length+edges.length),pos:[px,y,high/2],size:[length/2,w/2,high/2],quat:[1,0,0,0]},box);
       edges.push({start:px-length/2,end:px+length/2,high,dz,length,y,w,extra:2*sn*thick});
       continue;
    }
    const box={name:'bank_stone_'+stones.length,pos:[px,y,high/2],size:[length/2,w/2,high/2],quat:[1,0,0,0]};
    stones.push(box);banks.push(box);
 }
 const probe=(px,py)=>{
   let high=surface(px,py);
   for(const {pos:p,size:r} of stones)if(Math.abs(px-p[0])<=r[0]&&Math.abs(py-p[1])<=r[1])high=Math.max(high,p[2]+r[2]);
   for(const e of edges)if(Math.abs(py-e.y)<=e.w/2&&px>=e.start&&px<=e.end+e.extra){
     const top=px<=e.end?e.high+e.dz*(px-e.start)/e.length:e.high+e.dz-(px-e.end)*e.length/e.dz;
     high=Math.max(high,top);
   }
   return high;
 };
 const xml=banks.map(({name,pos,size,quat})=>'<geom class="world" type="box" name="'+name+'" pos="'+pos.join(' ')+'" size="'+size.join(' ')+'" quat="'+quat.join(' ')+'"/>').join('');
 return {h,probe,banks,xml,origin,width,slabs,edges};
}
