#!/bin/zsh
# Carry on with per-kind difficulty, half and more of it blocks and walls, and the clambering reward: zsh restart_tough.sh THREADS NEW=OLD ... (run names; saves OLD first)
cd "$(dirname "$0")"; T=$1; shift; mkdir -p runs/keep2
for a in $@; do
  new=${a%%=*}; old=${a#*=}; n=${new#*_}; B=$n; E=1020; [ $n = people5 ] && { B=riot_officer,bride,chef,old_woman,runner; E=2040; }
  p=$(cat runs/$old.pid); kill $p 2>/dev/null; kill -CONT $p 2>/dev/null; for i in $(seq 25); do kill -0 $p 2>/dev/null || break; sleep 1; done
  cp runs/$old/latest.pt runs/keep2/$old.pt
  zsh start.sh $new --init runs/keep2/$old.pt --bodies $B --envs $E --threads $T --torch-threads 1 --terrain 1 --std-min 0.07 --ent 0 --keep 5 --reset-std ${STD:-0.16} --env '{"w_clamber":3,"t_tough":0.55,"t_event":0.35,"t_loose":0.25}'
done
