#!/bin/zsh
# First round of the second cast: zsh start_cast2.sh THREADS NAME ...   from runs/seed2, harness on, loose noise. Logs in runs/c1_NAME.log
cd "$(dirname "$0")"; T=$1; shift; X='{"assist":1,"assist_test":0.3}'
for n in $@; do
  B=$n; E=1020; [ $n = people5 ] && { B=riot_officer,bride,chef,old_woman,runner; E=2040; }
  [ $n = one_leg ] && X='{"assist":1,"assist_test":0.3,"speed_lo":0.2,"speed_hi":0.8}' || X='{"assist":1,"assist_test":0.3}'
  [ $n = half_crawler ] && X='{"assist":0,"trait_p":0.2}'
  zsh start.sh c1_$n --init runs/seed2/$n.pt --bodies $B --envs $E --threads $T --torch-threads 1 --reset-std 0.2 --std-min 0.08 --ent 0 --level 0.35 --level-chr 0.35 --keep 3 --env "$X"
done
