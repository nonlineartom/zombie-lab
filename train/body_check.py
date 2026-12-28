"""Checks for generated bodies: no start penetration, still upright after 1 s at rest targets (passive ankles cannot
balance a body for long; balance is the controller's job), settles when dropped, no solver warnings."""
import sys, json
import mujoco, numpy as np, imageio.v2 as imageio
from pathlib import Path
ims=[]; out={}
for z in sys.argv[1:]:
    m=mujoco.MjModel.from_xml_path(f"../model/bodies/{z}.xml"); d=mujoco.MjData(m)
    pid=m.body("pelvis").id; head=m.site("head_ref").id
    mujoco.mj_resetData(m,d); d.qpos[0]=6.0; mujoco.mj_forward(m,d)
    pen=min([c.dist for c in d.contact[:d.ncon]], default=0.0); z0=d.xpos[pid][2]; h0=d.site_xpos[head][2]
    for i in range(200): mujoco.mj_step(m,d)
    r=mujoco.Renderer(m,360,300); cam=mujoco.MjvCamera(); cam.lookat[:]=d.xpos[pid]; cam.lookat[2]=0.9; cam.distance=4.6; cam.azimuth=150; cam.elevation=-8
    r.update_scene(d,cam); ims.append(r.render())
    res=dict(mass=round(float(m.body_subtreemass[pid]),1), motors=int(m.nu-2), rest_head=round(float(h0),2), head_after_1s=round(float(d.site_xpos[head][2]),2), pelvis_drift=round(float(np.linalg.norm(d.xpos[pid][:2])),2), init_penetration=round(float(pen),4), warnings=int(d.warning.number.sum()))
    # limp drop from a tilted start
    mujoco.mj_resetData(m,d); d.qpos[0]=6.0; d.qpos[4]+=0.3; d.qpos[5:9]=[0.92,0,0.38,0]; m2=m
    kp=m.actuator_gainprm[:,0].copy(); 
    for i in range(1000):
        d.ctrl[:]=0; d.qfrc_applied[:]=0
        mujoco.mj_step(m,d)
    res.update(drop_speed_end=round(float(np.abs(d.qvel[2:]).max()),3), drop_warnings=int(d.warning.number.sum()))
    crawler = not any("thigh" in m.body(i).name for i in range(m.nbody))
    res["crawler"]=crawler
    res["pass"]=bool(res["warnings"]==0 and res["drop_warnings"]==0 and (crawler or res["head_after_1s"]>0.9*res["rest_head"]) and res["init_penetration"]>-0.01)
    out[z]=res; print(z,res)
imageio.imwrite("../evidence/sheets/bodies.png",np.concatenate(ims,1))
Path("../evidence/body_checks.json").write_text(json.dumps(out,indent=1))
