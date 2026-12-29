#!/bin/zsh
# Build this checkout's page somewhere private and serve it on 4190, leaving 4173 alone: zsh tools/private_page.sh DIR
cd "$(dirname "$0")/../web"; export LAB_PUBLIC=$1/public; mkdir -p $LAB_PUBLIC
node scripts/sync-assets.mjs && node_modules/.bin/vite build --outDir $1/dist --emptyOutDir 2>&1 | tail -2
pgrep -f "vite preview --port 4190" > /dev/null || { nohup node_modules/.bin/vite preview --port 4190 --strictPort --outDir $1/dist > $1/serve.log 2>&1 & }
sleep 2; curl -sI localhost:4190/ | head -1
