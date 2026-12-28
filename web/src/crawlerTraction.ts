// Optional for the crowd's merged Pack only. The crawler torso has a
// priority-1 slippery underside so it can pull itself along the floor.
// MuJoCo applies that same priority to a shoe on its back. Explicit pairs
// change only those contacts, leaving floor, hand and player friction alone.
export function withCrawlerTraction<T extends {xml:string}>(members:readonly T[], coefficient=.8):T[]{
  if(!Number.isFinite(coefficient)||coefficient<0)throw new RangeError('Invalid crawler traction');
  const result=members.slice();
  if(!coefficient)return result;
  const soles:string[]=[],torsos:string[]=[];
  let insert=-1;
  for(let i=0;i<members.length;i++){
    const {xml}=members[i];
    const shoes=xml.matchAll(/<geom\s+name="([lr]_foot_(?:in|out))"/g);
    const before=soles.length;
    for(const [,name] of shoes)soles.push(name+'_p'+i);
    if(soles.length>before)continue;
    for(const [geom,name] of xml.matchAll(/<geom\s+name="(pelvis|abdomen|chest)"[^>]*>/g)){
      if(!geom.includes('priority="1"')||!geom.includes('friction="0.35 '))continue;
      torsos.push(name+'_p'+i);
      insert=i;
    }
  }
  if(!soles.length||insert<0)return result;
  // Pack.merge suffixes geometry names but leaves geom1/geom2 references
  // untouched. Supply the final names here and keep the source XML intact.
  const parameters=' condim="3" friction="'+coefficient+' '+coefficient+
    ' .02 .01 .01" solref=".01 1" solimp=".9 .97 .002 .5 2"/>';
  let pairs='';
  for(const shoe of soles)for(const torso of torsos){
    pairs+='<pair geom1="'+torso+'" geom2="'+shoe+'"'+parameters;
  }
  const member=members[insert];
  result[insert]={...member,xml:member.xml.replace('</contact>',pairs+'</contact>')};
  return result;
}
