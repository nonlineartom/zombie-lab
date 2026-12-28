"""Where the crawler's face points while it hauls itself 3 m to a standing player: crawl_face.py run.pt ..."""
import sys, numpy as np, mujoco
from eye_probe import *
for ck in sys.argv[1:]:
    A=load(ck); lab=Lab(body_path("legless"),obs_version=2); m,d=lab.model,lab.data; c=CH["legless"]; context(lab,A[3],c); out=[]; hb,hg=m.body("head").id,m.geom("head").id
    for seed in range(4):
        mujoco.mj_resetDataKeyframe(m,d,0); d.qpos[lab.px_q]=3.0; d.qpos[lab.py_q]=0.2*seed-0.3; lab.prev_action[:]=np.clip(d.qpos[lab.jq]/lab.scale,-1,1); mujoco.mj_forward(m,d)
        for t in range(700):
            lab.set_action(net(A,lab.observe(c["speed"]))); lab.step_control((0,0),320)
            if t>100:
                R=d.xmat[hb].reshape(3,3); e=np.array([*lab.player_xy(),1.62])-d.geom_xpos[hg]; e/=np.linalg.norm(e); h=e[:2]/np.linalg.norm(e[:2]); f=R[:,0]
                out.append((np.degrees(np.arccos(np.clip(f@e,-1,1))),np.degrees(np.arcsin(f[2])),abs(np.degrees(np.arctan2(f[1]*h[0]-f[0]*h[1],f[0]*h[0]+f[1]*h[1])))))
    o=np.array(out); print(f"{ck}: face {o[:,0].mean():.0f} deg off his eyes, pitch {o[:,1].mean():+.0f}, turned aside {o[:,2].mean():.0f}; within 45 deg {100*(o[:,0]<45).mean():.0f}% of the time")
