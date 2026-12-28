# native: a clawing reflex in the arms while it has hold of you (motor requests only, like stir). reflex.py ZOMBIE "A_elbow,A_shoulder,Hz,bend;..."
import sys; sys.path.insert(0,'/Users/tom/CLAUDE/zombies/train')
import numpy as np, mujoco
from measure import World,C,BUN
z=sys.argv[1]; c=C[z]
for s in sys.argv[2].split(';'):
    Ae,As,hz,Ab=map(float,s.split(',')); w=World(BUN[z],z,speed=c['speed'],lean=c['lean'],reach=c['reach'],limbs=(c['l_arm'],c['r_arm'],c['l_leg'],c['r_leg']),vigour=c['vigour'],lurch=c['lurch'],neck=c['neck']); lab,d,m=w.lab,w.lab.data,w.lab.model; B=lambda n:mujoco.mj_name2id(m,1,n); names=[m.actuator(i).name for i in range(lab.n_act)]; pb=B('player'); st={'t':0.,'on':0.}; old=lab.stir
    def stir(a,rng):
        a=np.array(old(a,rng),float); dist=w.rel()[1]
        near=getattr(w,'touching',False) or (st['on']>0 and dist<.95); st['on']=min(st['on']+.04,1) if near else max(st['on']-.04,0)
        if st['on']>0:
            st['t']+=.02*hz*(1+.35*np.sin(st['t']*1.7))   # never quite regular
            for k,(sd,ph) in enumerate((('l',0.),('r',.5))):
                x=(st['t']+ph)%1; reach=np.clip(x/.35,0,1) if x<.35 else 1-np.clip((x-.35)/.55,0,1)   # out quickly, in slowly
                for i,nm in enumerate(names):
                    if nm==f'a_{sd}_elbow': a[i]=max(a[i],0)+st['on']*Ae*(1-reach)/lab.scale[i]
                    if nm==f'a_{sd}_shoulder_y': a[i]+=st['on']*As*(reach-.5)/lab.scale[i]
            for i,nm in enumerate(names):
                if nm=='a_lumbar_y': a[i]+=st['on']*Ab*np.sin(2*np.pi*st['t']*2)/lab.scale[i]
        return np.clip(a,-1,1)
    lab.stir=stir; P=[];P6=[];H=[];fell=0;F=[];ST=[];n=0
    for tr in range(10):
        w.reset(np.random.default_rng(7000+tr),seed=7000+tr); st.update(t=tr*.13,on=0.); w.place(player=(2.5,0.),yaw=0); T=None; ex={k:[] for k in 'lr'}; on={k:[] for k in 'lr'}; load=[]
        for t in range(900):
            w.tick()
            if w.f['fallen']: fell+=1; break
            if w.touching and T is None: T=t
            if T is None or t<T+50: continue
            if t>T+300: break
            r,dist=w.rel(); u=r/dist; con=set()
            for k in range(d.ncon):
                a1,b1=m.geom_bodyid[d.contact[k].geom1],m.geom_bodyid[d.contact[k].geom2]
                if pb in (a1,b1): con.add(m.body(b1 if a1==pb else a1).name)
            for k in 'lr':
                if B(f'{k}_forearm')<0: continue
                ex[k].append((d.site_xpos[mujoco.mj_name2id(m,6,f'{k}_hand_touch')]-d.xpos[B(f'{k}_upper_arm')])[:2]@u); on[k].append(f'{k}_hand' in con or f'{k}_forearm' in con)
            H.append('l_hand' in con or 'r_hand' in con); e=np.array([d.qpos[lab.px_q],d.qpos[lab.py_q],1.62])-d.site_xpos[lab.head_site]; F.append(d.xmat[B('head')].reshape(3,3)[:,0]@e/np.linalg.norm(e)>np.cos(np.radians(25))); load.append([f>.05 for f in w.f['fz'][[3,4]]/w.info.weight])
        L=len(H)
        if len(load)<50: continue
        n+=1; mn=len(load)*.02/60
        for thr,Q in((.12,P),(.06,P6)):
            q=0
            for k in 'lr':
                pk=-9
                for x,o in zip(ex[k],on[k]):
                    if not o: pk=x; continue
                    pk=max(pk,x)
                    if pk-x>thr: q+=1; pk=x
            Q.append(q/mn)
        load=np.array(load); ST.append((load[1:]&~load[:-1]).sum()/(len(load)*.02))
    print(f"{z:14} reflex {s:16}: pulls of 12 cm {np.mean(P):4.0f}, of 6 cm {np.mean(P6):4.0f} a minute; a hand on you {100*np.mean(H):3.0f}%; face on you {100*np.mean(F):3.0f}%; steps {np.mean(ST):.1f}/s; falls {fell} of 10",flush=True)
