#!/bin/zsh
# Start a training run in the background: zsh start.sh NAME [ppo arguments]. Log: runs/NAME.log, pid: runs/NAME.pid
cd "$(dirname "$0")"
N=$1; shift
[ -d runs/$N ] && [[ "$*" != *--resume* ]] && { echo "name already used: runs/$N"; exit 1; }
nohup nice -n 5 .venv/bin/python -m zfast.ppo --run $N "$@" >> runs/$N.log 2>&1 &
echo $! > runs/$N.pid
echo "started $N (pid $!)"
