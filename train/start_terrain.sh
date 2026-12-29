#!/bin/zsh
# Onto broken ground: zsh start_terrain.sh ROUND THREADS NAME=ckpt.pt ...   run tROUND_NAME. Collapses and loose pieces come in over the first 40M steps.
cd "$(dirname "$0")"; K=$1; T=$2; shift 2
for a in $@; do
  n=${a%%=*}; f=${a#*=}; B=$n; E=1020; [ $n = people5 ] && { B=riot_officer,bride,chef,old_woman,runner; E=2040; }
  zsh start.sh t${K}_$n --init $f --bodies $B --envs $E --threads $T --torch-threads 1 --terrain 1 --std-min 0.08 --ent 0 --keep 3 --reset-std ${STD:-0.2} ${=TL} \
    --env "${X:-{\"assist\":1,\"assist_test\":0.3\}}" --anneal '{"t_event":[0.05,0.35,5,40],"t_loose":[0.05,0.3,5,40]}'
done
