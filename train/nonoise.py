"""Rises as own character with no harness and NO training noise, as the browser plays them.
   nonoise.py run.pt [run.pt ...] [--noise 0,0.1] [--n 40 per body]   (about 20 s each at 3 threads)"""
import argparse, sys, numpy as np, torch
from zfast.env import BatchEnv
from zfast.ppo import ActorCritic
torch.set_num_threads(1)
from zfast.env import lib
KNOWN={lib().zs_param_name(i).decode() for i in range(lib().zs_nparam())}
ap=argparse.ArgumentParser(); ap.add_argument("ck",nargs="+"); ap.add_argument("--noise",default="0"); ap.add_argument("--n",type=int,default=40); ap.add_argument("--T",type=int,default=1500); ap.add_argument("--threads",type=int,default=3); ap.add_argument("--full",action="store_true")
a_=ap.parse_args()
for f in a_.ck:
    ck=torch.load(f,map_location="cpu",weights_only=False); B=ck["bodies"]; P=dict(ck["env_params"])
    P.update(p_fallen=1,assist=0,charge=0,push=0,chr_p=0 if a_.full else 1,trait_p=0)
    if "p_crouch" in P: P["p_crouch"]=0
    m,s=ck["rms"]["mean"].astype(np.float32),np.sqrt(ck["rms"]["var"]+1e-8).astype(np.float32)
    hp=[ck["net"][k].shape[0] for k in ck["net"] if k.startswith("pi.") and k.endswith("weight")][:-1]; hv=[ck["net"][k].shape[0] for k in ck["net"] if k.startswith("v.") and k.endswith("weight")][:-1]
    for noise in map(float,a_.noise.split(",")):
        P={k:v for k,v in P.items() if k in KNOWN}
        e=BatchEnv(B,a_.n*len(B),a_.threads,seed=77,params={k:v for k,v in P.items()}); e.set_levels(0.); e.set_levels_chr(0.)
        net=ActorCritic(e.nobs,e.npriv,e.nact,hp,hv,.3); net.load_state_dict(ck["net"]); rng=np.random.default_rng(3)
        o,_=e.reset(); e.stats(); tot=None
        for t in range(a_.T+1000):
            if t==1000: e.stats()  # the first reset starts episodes part-way through: they are too short to rise in, so they do not count
            with torch.no_grad(): x=net.pi(torch.from_numpy(np.clip((o-m)/s,-10,10))).numpy()
            if noise: x=x+noise*rng.standard_normal(x.shape).astype(np.float32)
            o,_,_,_=e.step(x)
            if t%250==249: e.set_levels(0.); e.set_levels_chr(0.)
        st=e.stats(); e.close()
        print(f"{f} noise {noise}: "+"  ".join(f"{b} {st[i].get('ep_test_ok' if a_.full else 'ep_chr_ok',0):.0f}/{st[i].get('ep_test' if a_.full else 'ep_chr',0):.0f}" for i,b in enumerate(B)), flush=True)

