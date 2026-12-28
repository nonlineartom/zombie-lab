"""probe.py CKPT [--tag x] : face up close + limp + rises for the six family zombies as their own characters (and a plain set with one weak leg)."""
import os
for v in ("VECLIB_MAXIMUM_THREADS","OMP_NUM_THREADS","OPENBLAS_NUM_THREADS"): os.environ.setdefault(v,"1")
import argparse, json, multiprocessing as mp, sys
import numpy as np, mujoco, torch
from zlab.core import Lab, ROOT
from zfast.env import BatchEnv, body_path
BOD=["office_worker","nurse","builder","hoodie_teen","farmer","hoodie_premium"]
CH=json.loads((ROOT/"model/characters.json").read_text())
EYE=1.62
def load(ck):
    c=torch.load(ck,map_location="cpu",weights_only=False); sd=c["net"]; L=[];n=0
    while f"pi.{n}.weight" in sd: L.append((sd[f"pi.{n}.weight"].numpy(),sd[f"pi.{n}.bias"].numpy())); n+=2
    return L,c["rms"]["mean"].astype(np.float32),np.sqrt(c["rms"]["var"]+1e-8).astype(np.float32),c["env_params"],c["steps"]
def net(A,o):
    L,m,s=A[:3]; x=np.clip((o.astype(np.float32)-m)/s,-10,10)
    for i,(w,b) in enumerate(L):
        x=x@w.T+b
        if i<len(L)-1: x=np.where(x>0,x,np.expm1(np.minimum(x,0)))
    return x
def context(lab,P,c,limbs=None):
    s=limbs or [c["l_arm"],c["r_arm"],c["l_leg"],c["r_leg"]]
    lab.ctx[:8]=[*s,c["neck"],c["lean"],c["reach"],c["vigour"]]; lab.set_strengths([*s,c["neck"]])
    lab.action_filter=P["act_filter"]; lab.vig_muscle=P.get("vig_muscle",0)
    if P.get("tone",0)>0: lab.spine,lab.slack=c.get("spine",1),c.get("slack",0)
    lab.stun=P.get("stun",0); lab.rested(); lab.feeble=P.get("feeble",0); lab.stoop=P.get("stoop",0)*c["lean"]; lab.side=c.get("side",0) if P.get("stoop",0)>0 else 0
    for k in EXTRA:
        if hasattr(lab,k): setattr(lab,k,P.get(k,0))
EXTRA=("limp_flex",)
def trial(job):
    body,case,seed,A=job; P=A[3]
    lab=Lab(body_path(body),obs_version=2); m,d=lab.model,lab.data; c=CH[body]
    limbs=None
    if case.startswith("weakL"): limbs=[1,1,float(case[5:]),1]
    if case.startswith("weakR"): limbs=[1,1,1,float(case[5:])]
    if case=="even": limbs=[1,1,1,1]
    context(lab,P,c,limbs)
    rng=np.random.default_rng(seed)
    a=rng.uniform(-.9,.9); start=4.0 if case=="own" else 7.5
    d.qpos[lab.px_q]=start*np.cos(a); d.qpos[lab.py_q]=start*np.sin(a)
    d.qpos[lab.jq]=np.clip(rng.normal(0,.05,lab.n_act),lab.lo,lab.hi); mujoco.mj_forward(m,d)
    hg=m.geom("head").id; head,chest,pel,play=m.body("head").id,m.body("chest").id,lab.pelvis,lab.player_body
    jy=lab.jq[[i for i in range(lab.n_act) if m.actuator(i).name=="a_neck_y"][0]]
    ft=[m.body(s+"_foot").id for s in "lr"]; kn=[int(m.joint(s+"_knee").qposadr[0]) for s in "lr"]
    sn=[[int(m.sensor(f"s_{s}_{p}").adr[0]) for p in ("heel","toe")] for s in "lr"]
    W=lab.total_mass*9.81; ph=m.qpos0[lab.root_q+2]
    going,left,fac=True,rng.uniform(1,4),1.0; F=[];S=[]
    for t in range(int((14 if case=="own" else 14)*50)):
        left-=.02
        if left<=0 and case=="own":
            going=not going; left=rng.uniform(*((1.5,4) if going else (.4,1.2))); fac=rng.uniform(*((.8,1.5) if going else (0,.3)))
        sp=c["speed"]*(1+c["lurch"]*(fac-1)) if case=="own" else min(c["speed"],.8)
        lab.set_action(net(A,lab.observe(sp))); lab.step_control((0,0),320)
        hR=d.xmat[head].reshape(3,3); cR=d.xmat[chest].reshape(3,3); hp=d.geom_xpos[hg]; to=np.array([d.qpos[lab.px_q]-hp[0],d.qpos[lab.py_q]-hp[1]])
        dist=np.hypot(d.qpos[lab.px_q]-d.qpos[lab.root_q],d.qpos[lab.py_q]-d.qpos[lab.root_q+1])
        e=np.array([*to,EYE-hp[2]]); e/=np.linalg.norm(e); ex,ey,ez=hR.T@e
        u=to/max(np.linalg.norm(to),1e-6); lean=np.degrees(np.arctan2(cR[0,2]*u[0]+cR[1,2]*u[1],cR[2,2])); side=np.degrees(np.arctan2(-cR[0,2]*u[1]+cR[1,2]*u[0],cR[2,2]))
        up=d.qpos[lab.root_q+2]>.72*ph and cR[2,2]>.5
        F.append((dist,up,np.degrees(np.arcsin(np.clip(ez,-1,1))),np.degrees(np.arctan2(ey,ex)),lean,np.degrees(d.qpos[jy]),side,np.degrees(np.arcsin(np.clip(-hR[2,0],-1,1))),np.degrees(np.arccos(np.clip(ex,-1,1)))))
        S.append([*(sum(d.sensordata[i] for i in s)>.03*W for s in sn),d.qpos[kn[0]],d.qpos[kn[1]],*d.xpos[ft[0]][:2],*d.xpos[ft[1]][:2],d.qpos[lab.root_q+2],d.qpos[lab.root_q],d.qpos[lab.root_q+1]])
    F=np.array(F,float);S=np.array(S,float); r=dict(body=body,case=case)
    for nm,q in (("near",(F[:,0]<1.2)&(F[:,1]>0)),("far",(F[:,0]>1.8)&(F[:,1]>0))):
        r[nm]=F[q][:,2:] if q.any() else np.zeros((0,7))
    # steps
    walk=(F[:,0]>1.4)&(F[:,1]>0); walk[:50]=False; ev=[];sw=[[],[]];kp=[[],[]];stc=[[],[]]
    for k in range(2):
        on=S[:,k]>0; i=0;air=0;land=None
        while i<len(on):
            j=i
            while j<len(on) and on[j]==on[i]: j+=1
            if not on[i] and (j-i)*.02>=.08 and i>0 and j<len(on) and walk[i:j].all():
                sw[k].append((j-i)*.02); kp[k].append(np.degrees(S[i:j,2+k].max())); ev.append((j,k))
            i=j
    ev.sort(); st=[[],[]];sl=[[],[]]
    for (i,k),(j,q) in zip(ev,ev[1:]):
        if k!=q and (j-i)*.02<1.5:
            st[q].append((j-i)*.02); v=S[min(j+10,len(S)-1),9:11]-S[max(j-25,0),9:11]; v/=max(np.linalg.norm(v),1e-6); sl[q].append(float((S[j,4+2*q:6+2*q]-S[j,4+2*(1-q):6+2*(1-q)])@v)/.9)
    r.update(sw=sw,kp=kp,st=st,sl=sl,fell=float((F[100:,1]==0).mean()),side=F[walk][:,6] if walk.any() else [],bob=float(np.std(S[walk][:,8])) if walk.sum()>50 else None,
      v=float(np.median(np.hypot(*(S[50:,9:11]-S[:-50,9:11]).T)[walk[25:-25]]) if walk[25:-25].any() else np.nan))
    return r
def rises(ck,A,n=240,sec=14):
    P=dict(A[3]); keep={k:P[k] for k in P}; keep.update(p_fallen=1,assist=0,chr_p=1,push=0,charge=0,trait_p=0,episode_s=sec)
    e=BatchEnv(BOD,n,3,seed=77,params=keep); o,_=e.reset(); e.stats(); 
    # episodes start desynchronised: run one full episode to flush, then count one
    T=int(sec*50)
    ok=np.zeros(n);cnt=np.zeros(n);tot=None
    for t in range(T+2): o,_,_,dn=e.step(net(A,o))
    e.stats()
    for t in range(2*T): o,_,_,dn=e.step(net(A,o))
    s=e.stats(); e.close()
    return {b:dict(rise=x["ep_chr_ok"]/max(x["ep_chr"],1),n=int(x["ep_chr"]),t=x["rise_t"]/max(x["rise_n"],1),wkg=x["pwr"]/x["steps"]) for b,x in zip(BOD,s)}
med=lambda x: float(np.median(x)) if len(x) else np.nan
def main():
    ap=argparse.ArgumentParser(); ap.add_argument("ck"); ap.add_argument("--trials",type=int,default=6); ap.add_argument("--set",default="{}"); ap.add_argument("--cases",default="own,weakL0.6,weakR0.6"); ap.add_argument("--no-rise",action="store_true"); a=ap.parse_args()
    A=list(load(a.ck)); A[3]=dict(A[3],**json.loads(a.set)); cases=a.cases.split(",")
    jobs=[(b,c,1000+t,A) for b in BOD for c in cases for t in range(a.trials if c=="own" else max(a.trials//2,2))]
    with mp.get_context("spawn").Pool(3) as p: R=p.map(trial,jobs,chunksize=2)
    print(f"== {a.ck} {A[4]/1e6:.1f}M {a.set}")
    print("FACE UP CLOSE (<1.2 m)  bow = player's eye above head axis, deg | reach = share of time the eyes can hold him (31 up/33 dn/42 side) | <20 = face turned within 20 deg | lean | neck angle(+fwd) || far: bow reach lean neck")
    tot=[]
    for b in BOD:
        N=np.concatenate([r["near"] for r in R if r["body"]==b and r["case"]=="own"]);Fa=np.concatenate([r["far"] for r in R if r["body"]==b and r["case"]=="own"])
        g=lambda X:((X[:,0]<31)&(X[:,0]>-33)&(abs(X[:,1])<42)).mean() if len(X) else np.nan
        f=lambda X:[med(X[:,0]),g(X),(X[:,6]<20).mean() if len(X) else np.nan,med(X[:,2]),med(X[:,3])]
        x,y=f(N),f(Fa); tot.append(x+y)
        print(f"  {b:15s} n {len(N)*.02:5.0f}s bow {x[0]:5.1f} reach {x[1]:.2f} <20 {x[2]:.2f} lean {x[3]:5.1f} (asked {np.degrees(CH[b]['lean']):.0f}) neck {x[4]:5.1f} || bow {y[0]:5.1f} reach {y[1]:.2f} lean {y[3]:5.1f} neck {y[4]:5.1f}")
    t=np.nanmean(tot,0); print(f"  {'MEAN':15s}         bow {t[0]:5.1f} reach {t[1]:.2f} <20 {t[2]:.2f} lean {t[3]:5.1f}            neck {t[4]:5.1f} || bow {t[5]:5.1f} reach {t[6]:.2f} lean {t[8]:5.1f} neck {t[9]:5.1f}")
    print("LIMP  step time onto weak/strong foot, asym=(weak-strong)/mean | swing | knee peak | step length/leg | side lean toward weak | v | down share")
    IDX={}
    for c in cases:
        AS=[]
        for b in BOD:
            rr=[r for r in R if r["body"]==b and r["case"]==c]; q=CH[b]
            wk=(0 if q["l_leg"]<q["r_leg"] else 1) if c=="own" else (0 if c.startswith("weakL") else 1)
            z=lambda k,i:[x for r in rr for x in r[k][i]]
            mt=[[med(z(k,wk)),med(z(k,1-wk))] for k in ("st","sw","kp","sl")]; asy=[(p-q_)/((p+q_)/2) for p,q_ in mt]
            sd=np.concatenate([np.asarray(r["side"],float) for r in rr]); sdm=np.mean(sd)*(1 if wk==0 else -1) if len(sd) else np.nan
            sway=np.percentile(sd,95)-np.percentile(sd,5) if len(sd) else np.nan
            AS.append([*asy,sdm,sway]); 
            print(f"  {c:9s}{b:15s} st {mt[0][0]:.2f}/{mt[0][1]:.2f} {asy[0]:+.2f} | sw {mt[1][0]:.2f}/{mt[1][1]:.2f} {asy[1]:+.2f} | kn {mt[2][0]:3.0f}/{mt[2][1]:3.0f} | sl {mt[3][0]:.2f}/{mt[3][1]:.2f} {asy[3]:+.2f} | side {sdm:+5.1f} sway {sway:4.1f} | v {np.nanmean([r['v'] for r in rr]):.2f} | dn {np.mean([r['fell'] for r in rr]):.2f} n {len(z('st',0))}")
        m_=np.nanmean(AS,0); IDX[c]=np.array(AS); print(f"  {c:9s}MEAN            st {m_[0]:+.3f} sw {m_[1]:+.3f} kn {m_[2]:+.3f} sl {m_[3]:+.3f} side {m_[4]:+.1f} sway {m_[5]:.1f}")
    L_=[c for c in cases if c.startswith("weakL")];R_=[c for c in cases if c.startswith("weakR")]
    for l,r_ in zip(L_,R_):
        z=(IDX[l]+IDX[r_])/2; h=(IDX[l]-IDX[r_])/2; m1,m2=np.nanmean(z,0),np.nanmean(h,0)
        print(f"  TRUE LIMP at {l[5:]} (habit cancelled): step time {m1[0]:+.3f} swing {m1[1]:+.3f} knee {m1[2]:+.3f} step length {m1[3]:+.3f} lean to weak {m1[4]:+.1f} | fixed left habit: step time {m2[0]:+.3f} swing {m2[1]:+.3f}  | per body step time "+" ".join(f"{x:+.2f}" for x in z[:,0]))
    if not a.no_rise:
        r=rises(a.ck,A); print("RISES as own character, no harness: "+"  ".join(f"{b[:8]} {x['rise']:.2f}({x['n']}) {x['t']:.1f}s" for b,x in r.items())+f"  MEAN {np.mean([x['rise'] for x in r.values()]):.3f}")
if __name__=="__main__": main()
