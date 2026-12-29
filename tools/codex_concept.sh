#!/bin/zsh
# Concept picture with the Codex CLI: zsh tools/codex_concept.sh NAME "description" OUT.png
D=$(mktemp -d); cd $D
codex exec --skip-git-repo-check --sandbox workspace-write "Use your built-in image generation tool to make ONE portrait image and save it in the current directory as $1.png. Do nothing else. Image: full body character concept art for a 3D model, single adult figure, exact front view, whole body and both whole outstretched arms and hands visible with margin, plain light grey studio background, flat even lighting, no cast shadows, no text. Photorealistic undead film creature. $2 Strict T-pose, both arms straight out horizontally with open hands, legs apart with a clear gap between them. Bare face, no hair over the face. Eyes wide open, level, looking straight ahead: large clearly defined round eyeballs, cloudy pale irises, small dark pupils, crisp eyelids. Sharp focus." < /dev/null > log.txt 2>&1 &
P=$!; (sleep 240; kill $P 2>/dev/null) & W=$!; wait $P; kill $W 2>/dev/null
[ -f $1.png ] && cp $1.png $3 && echo "[$1] OK" || { echo "[$1] FAILED"; tail -5 log.txt; }
