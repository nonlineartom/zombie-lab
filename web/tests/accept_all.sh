cd /Users/tom/CLAUDE/zombies/web; export LAB=$PWD/dist/lab; O=../evidence/acceptance/controlled; mkdir -p $O
mkdir -p ${TMPDIR:-/tmp}/t; run() { node tests/acceptance.mjs $1 20 P1,P2,C1,C2,C3,C4,R2,R3,W1,X1 $O/$1.json > ${TMPDIR:-/tmp}/t/acc_$1.log 2>&1; echo "$1 $?"; }
for g in "office_worker nurse builder farmer hoodie_teen hoodie_premium" "one_arm mutant_arm lanky_stalker legless bloated_giant"; do for z in ${=g}; do run $z & done; wait; done
