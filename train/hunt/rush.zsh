#!/bin/zsh
# Run from train/. Warm-start the six family rigs. Keep the PPO actor,
# observations and muscle constraints compatible with the shipped bodies.
set -eu
export VECLIB_MAXIMUM_THREADS=1 OMP_NUM_THREADS=1
name=${RUN:-hunt_rush}
if [[ -e runs/$name/latest.pt ]]; then
    echo "Choose a fresh RUN name. Checkpoints already exist under runs/$name." >&2
    exit 1
fi
exec .venv/bin/python -u -c 'from zfast import ppo; import numpy; numpy.random.seed(8919); ppo.main()' \
  --run "$name" --threads ${THREADS:-6} --torch-threads 1 --device mps \
  --envs ${ENVS:-1020} --seed 8919 --steps ${STEPS:-48000000} --save-every 4000000 --keep 1 \
  --bodies office_worker,nurse,builder,hoodie_teen,farmer,hoodie_premium \
  --init "${INIT:-runs/keep/final2_40M.pt}" --level 0 --level-chr 0 --reset-std .119 --std-min .055 \
  --lr .00023 --lr-max .00046 --ent 0 --kl .010 \
  --env '{"assist":0,"p_fallen":0.15,"p_crowd":0.3,"charge":0.34,"p_walkin":0.55,"chr_p":0.7,"chr_cmd":1,"lurch":0.22,"episode_s":12,"c_quick":8,"air_target":0.37,"ds_pay":0.75,"w_step":6,"w_up":1.7,"c_lift":0.8,"track_sigma":0.46,"push_scale":0.46,"super_walk":6.2}' \
  --anneal '{"speed_lo":[0.60,1.12,0,20],"speed_hi":[1.53,2.28,0,22],"w_track":[4.8,8.2,0,20],"c_quick":[8,3,4,22],"ds_pay":[0.75,0.32,5,25],"air_target":[0.37,0.30,5,20],"p_fallen":[0.15,0.08,2,24]}'
