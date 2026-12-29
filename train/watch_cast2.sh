#!/bin/zsh
# One line per run on both Macs; with minutes > 0 waits that long first, or until a run stops: zsh watch_cast2.sh MINUTES
setopt null_glob; cd "$(dirname "$0")"; END=$(( $(date +%s) + ${1:-0} * 60 ))
mine(){ ps -Axo pid=,command= | awk '$2 ~ /[Pp]ython$/ && $3 == "-m" && $4 == "zfast.ppo" {print $1}'; }
alive(){ mine | wc -l | tr -d ' '; }
A=$(alive); B=$(ssh ogma 'pgrep -f "zfast.ppo --run" | wc -l' | tr -d ' ')
while [ $(date +%s) -lt $END ]; do sleep 30; [ "$(alive)" -lt "$A" ] && { echo "A RUN STOPPED HERE"; break; }; b=$(ssh -o ConnectTimeout=8 ogma 'pgrep -f "zfast.ppo --run" | wc -l' 2>/dev/null | tr -d ' '); [ -n "$b" ] && [ "$b" -lt "$B" ] && { echo "A RUN STOPPED ON OGMA"; break; }; done
P='import re,sys
for l in sys.stdin:
    g=lambda k:(re.search(k+r" +([-\d.]+)",l) or [0,"-"])[1]
    m=re.match(r" *([\d.]+)M (\S+)",l)
    if m: print(f"{m[2]:13s}{m[1]:>7s}M  T {g(r" T")}  t_ok {g("t_ok")}  up {g(" up")}  alone {g("rise0")}/{g("own")}  aid {g(" L")}/{g("Lo")}  v {(re.search(r" v +([-\d.]+/[-\d.]+)",l) or [0,"-"])[1]}  hi {g(" hi")}  W/kg {g("W/kg")} std {g("std")} {(re.search(r"(\d+)k sps",l) or [0,"-"])[1]}k/s")'
date; echo "MacBook  $(tail -1 runs/power.log)"; for p in $(mine); do r=$(ps -o command= -p $p | sed 's/.*--run \([^ ]*\).*/\1/'); n=1; [[ $r = *people5 ]] && n=5; grep "sps$" runs/$r.log | tail -n $n; done | .venv/bin/python -c "$P"
echo "ogma"; ssh ogma 'cd ~/zombie-lab-cast2/train; for p in $(pgrep -f "zfast.ppo --run"); do r=$(ps -o command= -p $p | sed "s/.*--run \([^ ]*\).*/\1/"); grep "sps\$" runs/$r.log | tail -n1; done' | .venv/bin/python -c "$P"
