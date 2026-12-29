#!/bin/zsh
# Rig -> fitted rig -> physics body, for the names given: zsh tools/build_cast2.sh NAME ...   Four at a time.
cd "$(dirname "$0")/../train"
one(){ n=$1; mkdir -p ../assets/zombies_fit/$n; .venv/bin/python rig_recentre.py ../assets/zombies/$n/${n}_rigged.glb ../assets/zombies_fit/$n/${n}_rigged.glb && .venv/bin/python bodygen.py --mesh-fit ../assets/zombies_fit/$n/${n}_rigged.glb 2>&1; }
i=0; for n in $@; do one $n & (( ++i % 4 )) || wait; done; wait
