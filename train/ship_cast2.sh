#!/bin/zsh
# Newest controller of every second-cast run -> bundles/cast2_*, then a private page: zsh ship_cast2.sh [page]   (page: also build it into $OUT)
setopt nonomatch
cd "$(dirname "$0")"; mkdir -p runs/ogma
typeset -A L; L=(people5 "New people" knuckle_brute "Knuckle brute" tiny_husk "Husk" stilt_legs "Stilt" ball "Ball" armless "Armless man" one_leg "One-legged soldier" half_crawler "Half crawler" scythe_arm "Scythe" big_head "Big head" two_heads "Two heads")
for n in ${(k)L}; do
  f=$(ls -t runs/[ct][0-9]*_$n/latest.pt 2>/dev/null | head -1); r=$(ssh ogma "ls -t ~/zombie-lab-cast2/train/runs/[ct][0-9]*_$n/latest.pt 2>/dev/null | head -1" 2>/dev/null)
  if [ -n "$r" ] && { [ -z "$f" ] || [ "$(ssh ogma stat -f %m $r)" -gt "$(stat -f %m $f)" ]; }; then rsync -aq ogma:$r runs/ogma/$n.pt && f=runs/ogma/$n.pt; fi
  [ -n "$PICK" ] && [ -f runs/keep/cast2_$n.pt ] && f=runs/keep/cast2_$n.pt   # PICK=1: the chosen ones
  [ -z "$f" ] && f=runs/seed2/$n.pt
  [ -z "$f" ] && { echo "$n: nothing yet"; continue; }
  .venv/bin/python -m zfast.export $f --id cast2_$n --label "$L[$n]" --speed 0.7 --neck 0.3 --lurch 0.5 > /dev/null 2>&1 && echo "$n <- $f" || echo "$n: export failed"
done
