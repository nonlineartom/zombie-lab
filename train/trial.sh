#!/bin/zsh
# Judge a run as the browser would play it, without publishing it: zsh trial.sh RUN.pt "body body" [export args]. Real falls (R2, 20 each) and walking rhythm.
cd "$(dirname "$0")"; ID=dev_$(echo $1 | tr '/.' '__'); T=${TMPDIR:-/tmp}/$ID; mkdir -p $T
.venv/bin/python -m zfast.export $1 --id $ID ${@:3} > $T/export.log 2>&1 || { tail -3 $T/export.log; exit 1; }
echo trial > ../bundles/$ID/HIDDEN; cd ../web
for b in ${=2}; do (BUNDLE=$ID nice node tests/acceptance.mjs $b 20 R2 $T/$b.json > $T/$b.log 2>&1) & (BUNDLE=$ID nice node tests/gait.mjs $b > $T/g_$b.log 2>&1) & (BUNDLE=$ID nice node tests/sway.mjs $b > $T/s_$b.log 2>&1) & done; wait
for b in ${=2}; do echo "$b  $(grep '^R2' $T/$b.log | cut -c1-90)  | $(cut -c17-110 $T/g_$b.log | tail -1)"; echo "      $(tail -1 $T/s_$b.log | cut -c17-230)"; done
rm -rf ../bundles/$ID
