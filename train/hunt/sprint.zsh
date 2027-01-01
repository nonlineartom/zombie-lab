#!/bin/zsh
# Run from train/. Teach six people to run: the player keeps going just ahead (lead), and what the lab charges a shambler for
# (both feet off the ground, quick steps, power) is lifted. Same bodies, strength and inputs as the shipped controllers, but the muscles
# shorten 1.7 times faster: with the body files' 6.5 rad/s at the hip (4.9 for the runner) nobody can run; a person sprinting needs over 10.
set -eu
export VECLIB_MAXIMUM_THREADS=1 OMP_NUM_THREADS=1
name=${RUN:-sprint}
if [[ -e runs/$name/latest.pt ]]; then echo "Choose a fresh RUN name. Checkpoints already exist under runs/$name." >&2; exit 1; fi
exec .venv/bin/python -u -c 'from zfast import ppo; import numpy; numpy.random.seed(4711); ppo.main()' \
  --run "$name" --threads ${THREADS:-12} --torch-threads 1 --device mps \
  --envs ${ENVS:-2040} --seed ${SEED:-4711} --steps ${STEPS:-120000000} --save-every 10000000 --keep 1 \
  --bodies ${BODIES:-office_worker,nurse,builder,hoodie_teen,farmer,hoodie_premium} ${=EXTRA:-} \
  --init "${INIT:-runs/keep/hunt_rush_48M.pt}" --level 0 --level-chr 0 --reset-std ${STD0:-.3} --std-min .08 \
  --lr .0005 --lr-max .001 --ent 0.001 --kl .02 \
  --env '{"assist":0,"lead":0.85,"quick":1.7,"slope":0.14,"kick_free":1.9,"tone":0,"p_fallen":0.06,"p_crouch":0.02,"p_crowd":0.2,"charge":0.15,"chr_p":0,"lurch":0.05,"episode_s":14,"track_sigma":1.0,"slow_track":0.2,"w_track":16,"w_step":3,"w_both":1,"w_up":1.7,"w_lean":1.5,"lean_lo":0.25,"lean_hi":0.5,"reach_lo":0.3,"push_scale":0.35,"trait_p":0,"vig_lo":0.8,"knee_target":1.3,"c_quick":0,"ds_pay":0,"ds_target":0,"c_lift":0,"c_stamp":0.05,"c_vz":0.1,"c_kick":0.3,"c_com":0.05,"c_rate":0.2,"c_tau":0.04,"c_qvel":0.005,"qvel_free":12,"c_swing":0.2,"c_super":0.3,"super_walk":24,"super_wkg":26,"w_flight":-1.0,"air_target":0.26,"c_neck":0.2}' \
  --anneal '{"speed_lo":['${LO:-1.5}',2.4,0,45],"speed_hi":['${HI:-2.8}',4.2,0,55],"track_sigma":[1.0,0.7,50,90]}'
