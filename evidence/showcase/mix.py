"""Sound edit at 48 kHz. Read the original instrumental cue and two Foley reels."""
from pathlib import Path
import numpy as np
import wave

ROOT=Path(__file__).resolve().parent
FS=48000
def sound(sec):
    name=next((ROOT/'sound').glob(f'music-{sec}s-*.wav'))
    with wave.open(str(name)) as f:
        assert f.getframerate()==FS and f.getnchannels()==2 and f.getsampwidth()==2
        s=np.frombuffer(f.readframes(f.getnframes()),'<i2').reshape((-1,2))/32768.
        assert len(s)==sec*FS
        return s
def ramp(x,n,length=0):
    n=min(round(FS*n),len(x))
    if n>0:x[:n]*=np.linspace(0,1,n)[:,None]**1.2
    n=min(round(FS*length),len(x))
    if n>0:x[-n:]*=np.linspace(1,0,n)[:,None]**1.2
    return x

score=sound(60)
score[round(58.75*FS):]=0
ramp(score,0,1.86)
noise,voice=sound(22),sound(16)
fx=np.zeros_like(score)
def dub(src,at,begin,end,db,rate=1,pan=0,fade=.03,out=.11,echo=.13):
    # The dub level is the peak of the selected region before reflections.
    start=int(round(at*FS))
    raw=src[round(begin*FS):round(end*FS)]
    q=np.arange(0,len(raw),rate)
    cue=np.stack([np.interp(q,np.arange(len(raw)),ch) for ch in raw.T],axis=1)
    cue-=np.mean(cue,axis=0)
    cue=ramp(cue,fade,out)
    cue*=10**(db/20)/np.max(abs(cue))
    cue*=np.sqrt([1-pan,1+pan])
    for delay,level,flip in [(0,1,0),(.0357,echo,1),(.081,echo*.72,0),(.136,echo*.59,1),(.224,echo*.42,1),(.288,echo*.27,0),(.401,echo*.18,1)]:
        t=start+round(delay*FS)
        n=min(len(cue),len(fx)-t)
        if n>0:fx[t:t+n]+=level*(cue[:n,::-1] if flip else cue[:n])
def hit(at,k=0,volume=-12,rate=1,pan=0):
    a,b,t=[(8.42,9.10,8.635),(9.13,9.93,9.321),(9.93,10.54,10.095),(10.6,11.53,10.851),(11.78,13.33,12.211)][k]
    dub(voice,at-(t-a)/rate,a,b,volume,rate,pan,.015,.13,.185)
# Detail before the first downbeat
dub(noise,0,12.7,21.86,-22,.75,-.22,.78,.87)
dub(voice,.05,.22,3.40,-13.6,1.08,.08,.12,.28)
dub(voice,2.51,13.75,15.23,-17.1,.93,-.23,.13,.25)
dub(voice,4.23,1.09,3.34,-15.8,.68,.21,.17,.32)
dub(voice,5.22,4.58,8.13,-18.7,.94,.12,.32,.28)
# Swarm, getaway and low crossing
dub(noise,7.43,15,21.87,-13.2,1.09,.08,.64,.84)
dub(voice,8.27,3.72,8.13,-17.2,1.08,-.34,.15,.28)
dub(voice,10.92,.47,3.41,-18.2,.85,.34,.33,.4)
dub(voice,12.41,4.08,8.17,-15.3,1.04,-.13,.12,.19)
hit(16.73,3,-16.7,.85,.19)
dub(voice,16.23,13.8,15.15,-18.9,1.16,-.18)
hit(19.12,4,-15.1,.97)
# The run-up, split, shoulder contact and guard
dub(voice,19.44,4.29,8.16,-12.4,.89,.04,.09,.24)
dub(voice,21.54,4.38,7.86,-14.8,1.23,-.22,.28,.32)
dub(noise,20.3,13.7,21.94,-16.4,.88,.27,.49,.63)
hit(23.3,0,-12.4,.93,-.34)
hit(24.42,1,-14.7,1.05,.29)
hit(25.78,2,-14.2,.87,.32)
hit(27.48,1,-11.4,.84,-.30)
dub(voice,27.45,.45,3.24,-17.8,1.14,.21,.16,.19)
hit(28.57,3,-14.4,1.14,.24)
hit(30.02,4,-11.5,.92,-.13)
# The palm catches. Leave room for the music to fall silent.
dub(voice,30.45,4.92,7.41,-27.5,.69,.17,.44,.43)
dub(noise,30.56,16.76,21.99,-27.0,.73,0,.51,.96)
hit(31.18,2,-23.1,.79,.1)
dub(voice,32.44,1,3.33,-23.2,.81,-.27,.3,.32)
dub(voice,33.24,4.34,7.94,-22,.94,.08,.43,.33)
hit(35.2,0,-19.5,.78,.14)
dub(noise,35.05,16.1,21.94,-17.2,1.12,.17,.53,.3)
hit(37.89,3,-16.8,1.17,.17)
# Large-scale crescendo
dub(noise,39.4,15,21.87,-13.6,1.02,-.18,.56,.74)
dub(voice,40.72,.33,3.4,-16.7,.71,.22,.24,.54)
hit(43.24,4,-13.8,.88,.11)
dub(voice,44.59,4.58,7.95,-16.5,1.16,-.38,.18,.42)
hit(45.91,2,-16.5,.93,-.15)
dub(voice,46.37,13.78,15.15,-15.5,.87,.22,.14,.15)
dub(noise,46.5,13.51,21.95,-13.7,1.01,.14,.72,.72)
hit(48.02,3,-13.5,.72,-.21)
dub(voice,48.96,.33,3.26,-16.2,.82,-.33,.12,.61)
hit(51.43,0,-14.5,1.21,.27)
# A single threat after the orchestra stops.
dub(noise,54.75,18.03,21.95,-20.1,1.03,.02,.67,.38)
dub(voice,56.85,.31,1.78,-20.2,.88,-.06,.22,.38)
dub(voice,58.07,13.71,15.35,-9.7,.94,.095,.05,.14)
hit(59.32,1,-11.2,.72,0)
mix=score*.99+fx*.9
# Preserve inter-channel balance at the loudest transients.
mix=.91*np.tanh(mix*1.17/.91)
ramp(mix,.095,.36)
with wave.open(str(ROOT/'sound'/'mix.wav'),'wb') as f:
    f.setnchannels(2);f.setsampwidth(2);f.setframerate(FS)
    f.writeframes((32767*mix).round().astype('<i2').tobytes())
print('seconds',len(mix)/FS,'peak',20*np.log10(np.max(abs(mix))),'rms',10*np.log10(np.mean(mix*mix)))
