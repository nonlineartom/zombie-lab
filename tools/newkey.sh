#!/bin/zsh
# Runs a command with the last Meshy key in the project's .env (never prints it): zsh tools/newkey.sh python3 tools/meshy_cast2.py image
export MESHY_API_KEY=$(grep -oE 'msy_[A-Za-z0-9]+' /Users/tom/CLAUDE/zombies/.env | tail -1); exec "$@"
