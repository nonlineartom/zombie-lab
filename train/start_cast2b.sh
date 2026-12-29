#!/bin/zsh
# Second start of the five on ogma, after their strength was put right (bodygen.py PROPORTION).
cd "$(dirname "$0")"; T=$1
go(){ zsh start.sh $1 --init $2 --bodies $3 --envs 1020 --threads $T --torch-threads 1 --reset-std $4 --std-min 0.08 --ent 0 --level $5 --level-chr $5 --keep 3 --env "$6"; }
go c2_tiny_husk runs/c1_tiny_husk/latest.pt tiny_husk 0.2 0.35 '{}'
go c2_ball runs/seed2/ball.pt ball 0.3 0.7 '{"assist":1,"assist_test":0.2,"p_fallen":0.35,"p_crouch":0.15}'
go c2_big_head runs/seed2/big_head.pt big_head 0.3 0.7 '{"assist":1,"assist_test":0.2,"p_fallen":0.35,"p_crouch":0.15}'
go c2_one_leg runs/seed2/one_leg.pt one_leg 0.35 1.0 '{"assist":1,"assist_test":0.15,"p_fallen":0.25,"speed_lo":0.1,"speed_hi":0.6,"charge":0,"push":0,"c_quick":0,"stun":0}'
go c2_half_crawler runs/seed2/half_crawler.pt half_crawler 0.25 0 '{"assist":0,"trait_p":0.2}'
