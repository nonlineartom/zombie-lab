#!/bin/zsh
# Re-export the latest checkpoints of the live runs and rebuild the browser lab (the watch page reloads itself).
cd "$(dirname "$0")"
for b in one_arm bloated_giant lanky_stalker mutant_arm legless; do
  [ -f runs/wcombo_$b/latest.zip ] && uv run python export.py runs/wcombo_$b/latest --id wild_$b --body $b --label "Wildcard $b" | tail -1
done
if false; then
  uv run python export.py runs/combo_e/latest --id combo_e_latest --label "Walk + fall + get up, with shoves and hand push-up (training)" | tail -1
fi
cd ../web && npm run build 2>&1 | grep -E "error|built"
