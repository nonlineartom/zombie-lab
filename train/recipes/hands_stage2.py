import torch, json, subprocess
a=torch.load("runs/keep/hands_u3b.pt",map_location="cpu",weights_only=False)["env_params"]; b=torch.load("runs/keep/m2_latest.pt",map_location="cpu",weights_only=False)["env_params"]
walk=["air_urge","w_raise","c_quick","stoop","c_stopstep","raise_ext","hold_stop","w_claw","ds_pay","ds_target","turn_free","lean_line","hold_move","p_walkin","charge","w_lean","w_step","w_both","air_target","air_span","c_slip","c_side","w_near","c_neck","c_gaze","stun","super_walk"]
t=dict(b); t.update(w_lean=3.5,c_quick=8,stun=0.8)
an={k:[round(a.get(k,0),4),round(t[k],4),2,18] for k in walk if abs(a.get(k,0)-t[k])>1e-6}
env={"tone":1,"lean_avg":1,"push":1,"push_scale":0.4,"trait_min_arm":0.1,"trait_min_leg":0.4,"trait_p":0.35,"chr_p":0.6,"in_shot":0.35,"near_lean":0.03,"claw_m":0.06,"spine_lo":0.25,"c_kneel":8,"w_handlift":18,"p_fallen":0.5,"p_bear":0.18}
print(len(an)); print(subprocess.run(["zsh","start.sh","hands2_family","--init","runs/keep/hands_u3b.pt","--reset-std","0.18","--level","0.05","--level-chr","0.1","--bodies","office_worker,nurse,builder,hoodie_teen,farmer,hoodie_premium","--envs","2040","--threads","14","--ent","0.0","--std-min","0.08","--env",json.dumps(env),"--anneal",json.dumps(an)],capture_output=True,text=True).stdout)
