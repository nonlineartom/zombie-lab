# judge.sh RUN.pt : falls, walk and hands of the six, about a minute
cd /Users/tom/CLAUDE/zombies/train; S=${TMPDIR:-/tmp}; mkdir -p $S/t
cp $1 runs/ogma/j_A.pt; cp $1 runs/ogma/j_B.pt
(zsh trial.sh runs/ogma/j_A.pt "office_worker nurse builder" & zsh trial.sh runs/ogma/j_B.pt "farmer hoodie_teen hoodie_premium" & wait) | sed 's/face up.*|/|/; s/(film [0-9-]*)//g; s/, longest step.*//; s/; arms.*elbows/; elbows/; s/chest rocks.*sideways deg; //'
.venv/bin/python -m zfast.export runs/ogma/j_A.pt --id dev_j --speed 0.7 --neck 0.35 --lurch 0 > /dev/null; echo h > ../bundles/dev_j/HIDDEN
for b in office_worker nurse builder farmer hoodie_teen hoodie_premium; do (.venv/bin/python score.py dev_j --body $b --only rise --trials 20 --procs 1 > $S/j_$b.txt 2>&1) & done; wait
for b in office_worker nurse builder farmer hoodie_teen hoodie_premium; do t=$S/j_$b.txt; echo "$b $(grep '^rising' $t | cut -c16-28) hand $(grep -m1 ' hand_share ' $t | awk '{print $2,$3}') peak $(grep -m1 'hand_peak_bw' $t | awk '{print $2}')"; done
