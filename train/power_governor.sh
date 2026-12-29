#!/bin/zsh
# Keeps this MacBook's training inside what the charger can supply. Every minute it reads the true battery current (macOS says "charging" even while the
# battery drains) and pauses or resumes whole runs (SIGSTOP / SIGCONT, nothing is lost), taking turns every 5 minutes so all of them learn.
#   nohup zsh power_governor.sh >> runs/power.log 2>&1 &      stop it with kill: it resumes everything first
# Above 72 % the battery is a reserve it may spend (up to 1.6 A); below that it must gain.
# A paused run ignores a plain kill until it is resumed: kill PID; kill -CONT PID.
cd "$(dirname "$0")"; setopt null_glob; N=${1:-4}; turn=0; good=0; hold=0; tick=0
runs(){ ps -Axo pid=,command= | awk '$2 ~ /[Pp]ython$/ && $3 == "-m" && $4 == "zfast.ppo" {print $1}' | sort -n; }  # only the trainers themselves, never a shell that mentions them
trap 'for p in $(runs); do kill -CONT $p; done; echo "$(date +%H:%M) governor off, all resumed"; exit' TERM INT
while :; do
  P=($(runs)); K=${#P}; F=$(ps -Axo pid=,command= | awk '$4 == "zfast.ppo" && /_people5 / {print $1}' | head -1)  # five zombies in one run: it always goes
  I=$(ioreg -rn AppleSmartBattery -w0); A=$(echo "$I" | sed -n 's/^ *"InstantAmperage" = //p'); C=$(echo "$I" | sed -n 's/^ *"CurrentCapacity" = //p'); X=$(echo "$I" | sed -n 's/^ *"ExternalConnected" = //p')
  A=$(/usr/bin/python3 -c "a=int('$A'); print(a-2**64 if a>2**63 else a)")
  if [ "$X" != Yes ]; then W=0                                              # unplugged: pause everything
  elif [ $C -lt 15 ]; then W=0; elif [ $C -lt 25 ]; then W=1
  else
    if (( tick > 1 )); then
      if (( A < (C > 72 ? -1600 : -100) )); then N=$(( N > 1 ? N - 1 : 1 )); hold=$(( C > 72 ? 5 : 20 )); good=0; tick=0
      elif (( A > (C > 72 ? 0 : 900) || (C >= 95 && A >= 0) )); then good=$(( good + 1 )); else good=0; fi
      if (( good >= 4 && hold <= 0 && N < K )); then N=$(( N + 1 )); good=0; tick=0; fi
    fi; W=$N
  fi
  (( W > K )) && W=$K; hold=$(( hold - 1 )); tick=$(( tick + 1 )); s=$(( (turn / 5) * 1 % (K > 0 ? K : 1) ))
  Q=($F); for ((i = 0; i < K; i++)); do p=${P[$(( (s + i) % K + 1 ))]}; [ "$p" = "$F" ] || Q+=($p); done
  for ((i = 0; i < K; i++)); do p=${Q[$((i + 1))]}; if (( i < W )); then kill -CONT $p; else kill -STOP $p; fi; done
  echo "$(date +%H:%M) battery ${C}% ${A} mA, plugged in $X: $W of $K runs going"; turn=$(( turn + 1 )); sleep 60
done
