#!/bin/zsh
# A hidden trial bundle with some fields changed: zsh dev.sh RUN.pt ID '{"stun":1,"tone":true}'
cd "$(dirname "$0")"; .venv/bin/python -m zfast.export $1 --id $2 --speed 0.7 --neck 0.3 --lurch 0.5 > /dev/null || exit 1; echo trial > ../bundles/$2/HIDDEN
python3 -c "import json,sys; p='../bundles/$2/policy.json'; b=json.load(open(p)); b.update(json.loads(sys.argv[1])); json.dump(b,open(p,'w'))" "${3:-{\}}"
