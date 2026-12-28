"""Conform the 25 fps takes at exact frame boundaries. No overlays."""
from pathlib import Path
import sys,json,subprocess
ROOT=Path(__file__).resolve().parent
out=ROOT.parent/'mobile'
# Shot, first source frame, first frame of next shot on master timeline.
# Straight cuts on the downbeats, with a much quieter interlude at the palm.
cuts=[
 ('openGaze',0,65),('sister',1,108),('tall',4,151),('awaken',8,200),
 ('rolling',0,250),('crowd',2,313),('chase',0,387),
 ('claw',21,438),('mound',13,481),('reach',29,516),('heel',20,550),
 ('rush',1,612),('splitHigh',0,662),('threat',17,706),('parry',5,753),
 ('catching',5,807),('clamber',21,871),('boost',1,926),('ankle',21,965),('ceiling',4,1000),
 ('pull',5,1075),('jam',8,1111),('tower',16,1158),('handsClose',18,1200),
 ('frenzy',3,1234),('swarmLow',5,1262),('swarmHigh',5,1300),('rise',5,1402),
 ('black',0,1423),('swipe',23,1483),('black',0,1500),
]
def make(tease=False,scan=False,phone=False):
    assert sum([tease,scan,phone])<=1
    out.mkdir(exist_ok=True)
    last=0;log=[]
    args=['ffmpeg','-hide_banner','-v','error','-nostdin','-y','-filter_complex_threads','4']
    graph=[]
    shots=cuts[:5] if tease else cuts
    for i,(take,first,b) in enumerate(shots):
        length=b-last
        assert length>0
        if take=='black':
            args+=['-f','lavfi','-i','color=black:s=1920x900:r=25:d=1']
        else:
            raw=ROOT/'shots'/(take+'.mp4')
            info=json.loads(raw.with_suffix('.take.json').read_text())
            assert info['frames']>=first+length,(take,info['frames'],first,length)
            args+=['-threads','1','-i',str(raw)]
        filters=[f'trim=start_frame={first}:end_frame={first+length}','setpts=PTS-STARTPTS','setsar=1','format=yuv420p']
        if i==0:filters+=['fade=t=in:s=0:n=13']
        if tease and i==len(shots)-1:filters+=['fade=t=out:s=43:n=6']
        if scan:filters+=['scale=832:390:flags=lanczos']
        if phone:filters+=['scale=1280:600:flags=lanczos']
        graph.append(f'[{i}:v]'+','.join(filters)+f'[v{i}]')
        log.append(dict(shot=take,at=last/25,source=first,n=length))
        last=b
    assert last==(250 if tease else 1500)
    n=len(shots)
    graph.append(''.join(f'[v{i}]' for i in range(n))+f'concat=n={n}:v=1:a=0,setpts=N/(25*TB)[v]')
    aud=f'[{n}:a]atrim=end_sample={last*1920},asetpts=PTS-STARTPTS,volume=1.14'
    if tease:aud+=',afade=t=out:st=9.6:d=.38'.replace('d=.38','d=0.38')
    graph.append(aud+'[a]')
    if not (tease or scan or phone):(ROOT/'timeline.json').write_text(json.dumps(log,indent=2)+'\n')
    target=ROOT/('opening.mp4' if tease else 'cut.mp4') if tease or scan else out/'Zombie-Lab-Aftershock.mp4'
    if phone:target=out/'Zombie-Lab-Aftershock-Phone.mp4'
    args+=['-i',str(ROOT/'sound'/'mix.wav'),'-filter_complex',';'.join(graph),'-map','[v]','-map','[a]','-c:v','libx264',
            '-preset','fast' if tease or scan else 'slow','-crf','18' if scan else '19' if phone else '17','-profile:v','high','-level:v','3.1' if phone else '4.1',
            '-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-maxrate','5200k' if phone else '20M','-bufsize','8200k' if phone else '30M',
            '-g','50','-r','25','-c:a','aac','-b:a','224k','-ar','48000','-ac','2','-movflags','+faststart','-map_metadata','-1',
            '-metadata','title=Zombie Lab — Aftershock','-metadata:s:v','handler_name=Picture','-metadata:s:a','handler_name=Stereo',str(target)]
    subprocess.run(args,check=True)
    print(target,round(target.stat().st_size/1e6,2),'MB')
if __name__=='__main__':make('--opening' in sys.argv,'--scan' in sys.argv,'--phone' in sys.argv)

