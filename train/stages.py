"""Where in the rise a body loses it: share on its feet 12 s after starting from a fall, hands and feet, a crouch or standing. No noise, no harness.
   stages.py run.pt [...]"""
import sys, mujoco, numpy as np, torch
from zfast.env import BatchEnv, body_path, lib
from zfast.ppo import ActorCritic
from zlab.core import Lab
import json, os; EXTRA=json.loads(os.environ.get("EXTRA","{}"))  # e.g. EXTRA={"strength":1.1}
torch.set_num_threads(1); KNOWN={lib().zs_param_name(i).decode() for i in range(lib().zs_nparam())}
def head(q):
    lab.data.qpos[:]=q; mujoco.mj_kinematics(M,lab.data); return lab.data.site_xpos[lab.head_site][2]/lab.head_rest
for f in sys.argv[1:]:
    ck=torch.load(f,map_location="cpu",weights_only=False); B=ck["bodies"]; P0={k:v for k,v in ck["env_params"].items() if k in KNOWN}; n=200
    m,s=ck["rms"]["mean"].astype(np.float32),np.sqrt(ck["rms"]["var"]+1e-8).astype(np.float32)
    H=lambda p:[ck["net"][k].shape[0] for k in ck["net"] if k.startswith(p) and k.endswith("weight")][:-1]
    lab=Lab(body_path(B[0]),obs_version=2); M=lab.model; out=[]
    for name,q in (("fall",dict(p_fallen=1)),("hands and feet",dict(p_bear=1)),("crouch",dict(p_crouch=1)),("standing",dict())):
        P={**P0,"p_fallen":0,"p_crouch":0,"p_bear":0,"p_crowd":0,"assist":0,"charge":0,"push":0,"trait_p":0,"lurch":0,"episode_s":60,**q,**EXTRA}
        e=BatchEnv(B[:1],n,4,seed=9,params=P); net=ActorCritic(e.nobs,e.npriv,e.nact,H("pi."),H("v."),.3); net.load_state_dict(ck["net"]); o,_=e.reset(); ever=np.zeros(n,bool); held=np.zeros(n)
        for t in range(600):
            with torch.no_grad(): x=net.pi(torch.from_numpy(np.clip((o-m)/s,-10,10))).numpy()
            o,_,_,_=e.step(x)
            if t%20==19: h=np.array([head(e.peek(i,M.nq,M.nv)["qpos"]) for i in range(n)]); ever|=(h>.85)&(t>50); held+=h>.8
        out.append(f"{name}: up at the end {100*(h>.8).mean():.0f}%, ever up {100*ever.mean():.0f}%, share of time {100*held.mean()/30:.0f}%"); e.close()
    print(f, " | ".join(out), flush=True)
