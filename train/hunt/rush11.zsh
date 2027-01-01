#!/bin/zsh
# Terrain pursuit actor for all 11 humanoids (paired with engine_humanoid11_base + reskins).
set -eu
export VECLIB_MAXIMUM_THREADS=1 OMP_NUM_THREADS=1
name=${RUN:-e1_hunt_rush11}
if [[ -e runs/$name/latest.pt ]]; then
    echo "Choose a fresh RUN name. Checkpoints already exist under runs/$name." >&2
    exit 1
fi
exec .venv/bin/python -u -c 'from zfast import ppo; import numpy; numpy.random.seed(91513); ppo.main()' \
  --run "$name" --threads ${THREADS:-4} --torch-threads 1 --device mps \
  --envs ${ENVS:-2046} --seed 91513 --steps ${STEPS:-48000000} --save-every 8000000 --keep 2 \
  --bodies office_worker,nurse,builder,hoodie_teen,farmer,hoodie_premium,riot_officer,bride,chef,old_woman,runner \
  --init "${INIT:-runs/keep/engine_humanoid11_base.pt}" --terrain 1 --tlev .25 --mirror 0 \
  --level 0 --level-chr 0 --reset-std .113 --std-min .056 \
  --lr .00021 --lr-max .00044 --ent 0 --kl .01 \
  --env '{"assist":0,"feeble":0,"p_fallen":0.12,"p_crowd":0.27,"charge":0.31,"p_walkin":0.55,"chr_p":0.75,"chr_cmd":1,"lurch":0.22,"episode_s":12,"c_quick":8,"air_target":0.37,"ds_pay":0.75,"w_step":6,"w_up":1.8,"c_lift":0.8,"track_sigma":0.46,"push_scale":0.46,"super_walk":6.1,"t_flat":0.80,"t_loose":0.06,"t_event":0.04,"t_tough":0.12,"t_high":0.35,"t_tilt":0.16,"dr_mass":0.06,"dr_pd":0.10,"dr_damp":0.10,"dr_sol":0.0,"dr_touch":0.0,"dr_delay":0.0,"fric_lo":0.55,"fric_hi":1.25}' \
  --anneal '{"speed_lo":[0.64,1.07,0,18],"speed_hi":[1.50,2.28,0,20],"w_track":[4.7,8.1,0,18],"c_quick":[8,3,4,20],"ds_pay":[0.75,0.34,5,22],"air_target":[0.37,0.30,5,20],"p_fallen":[0.12,0.08,2,20],"t_flat":[0.80,0.68,12,30]}'
