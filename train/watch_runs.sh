#!/bin/zsh
# Exit (and so notify) when any run stops, or after MINUTES. Prints the last line of every run. usage: zsh watch_runs.sh MINUTES "local runs" "ogma runs"
cd "$(dirname "$0")"
END=$(( $(date +%s) + $1 * 60 ))
status() { for r in ${=1}; do for l in "${(@f)$(tail -n ${3:-1} runs/$r.log)}"; do echo "$r ${l[1,205]}"; done; done }
while [ $(date +%s) -lt $END ]; do
  for r in ${=2}; do kill -0 $(cat runs/$r.pid) 2>/dev/null || { echo "STOPPED: $r (laptop)"; tail -4 runs/$r.log; exit; }; done
  D=$(ssh -o ConnectTimeout=15 ogma "cd ~/zombie-lab/train/runs; for r in $3; do kill -0 \$(cat \$r.pid) 2>/dev/null || { echo STOPPED: \$r; tail -4 \$r.log; }; done" 2>/dev/null)
  [ -n "$D" ] && { echo "$D (ogma)"; exit; }
  sleep 45
done
for r in ${=2}; do [ $r = s3_family ] && tail -5 runs/$r.log | cut -c1-205 || { echo -n "$r "; tail -1 runs/$r.log | cut -c1-205; }; done
ssh ogma "cd ~/zombie-lab/train/runs; for r in $3; do tail -1 \$r.log | cut -c1-205; done"
