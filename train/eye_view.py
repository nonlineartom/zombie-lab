"""view.py OUT.jpg --ck a.pt,b.pt --bodies x,y [--limp] : player's-eye frames up close, or a side strip of a walk"""
import argparse,numpy as np,mujoco
from eye_probe import *
from sheet import Stage,label
import imageio.v2 as iio
ap=argparse.ArgumentParser();ap.add_argument("out");ap.add_argument("--ck");ap.add_argument("--bodies",default="office_worker,hoodie_premium,nurse");ap.add_argument("--mode",default="eye");ap.add_argument("--n",type=int,default=6);ap.add_argument("--limbs");ap.add_argument("--start",type=float,default=3.2);ap.add_argument("--ticks",type=int,default=700);ap.add_argument("--seed",type=int,default=5);ap.add_argument("--dt",type=float,default=.16);a=ap.parse_args()
W,H=(300,360) if a.mode=="eye" else (250,330)
R=[]
for body in a.bodies.split(","):
    st=Stage(body_path(body),W,H)
    for ck in a.ck.split(","):
        A=load(ck);P=A[3];lab=Lab(body_path(body),obs_version=2);m,d=lab.model,lab.data;c=CH[body]
        context(lab,P,c,[float(x) for x in a.limbs.split(",")] if a.limbs else None); rng=np.random.default_rng(a.seed)
        d.qpos[lab.px_q]=a.start if a.mode=="eye" else 8; d.qpos[lab.jq]=np.clip(rng.normal(0,.05,lab.n_act),lab.lo,lab.hi); mujoco.mj_forward(m,d)
        hg=m.geom("head").id;Q=[];D=[];HP=[]
        for t in range(a.ticks):
            lab.set_action(net(A,lab.observe(c["speed"]))); lab.step_control((0,0),320); Q.append(d.qpos.copy()); HP.append(d.geom_xpos[hg].copy()); D.append(np.hypot(*(lab.player_xy()-d.qpos[lab.root_q:lab.root_q+2])))
        D=np.array(D)
        if a.mode=="eye":
            i0=int(np.argmax(D<1.6)); near=int(np.argmax(D<1.0)); idx=[i0,near]+[near+25*k for k in range(1,a.n-1)]
        else: idx=[200+int(k*a.dt*50) for k in range(a.n)]
        fr=[]
        for i in idx:
            i=min(i,len(Q)-1);q=Q[i]
            if a.mode=="eye":
                e=np.array([q[lab.px_q],q[lab.py_q],EYE]);v=HP[i]-e; v/=np.linalg.norm(v); look=HP[i]-np.array([0,0,.12]); w=look-e; L=max(np.linalg.norm(w),.55)
                e2=look-w/np.linalg.norm(w)*L
                im=st.shot(q,look,np.degrees(np.arctan2(w[1],w[0])),np.degrees(np.arcsin(w[2]/np.linalg.norm(w))),L,player=False)[0]
            else:
                p=np.array([q[lab.root_q],q[lab.root_q+1],.85]); im=st.shot(q,p,90,-6,3.0,player=False)[0]
            fr.append(label(im,f"{body[:9]} {ck.split('/')[1][:6]} {i*.02:.1f}s {D[i]:.2f}m"))
        R.append(np.concatenate(fr,1))
iio.imwrite(a.out,np.concatenate(R,0),quality=88)
