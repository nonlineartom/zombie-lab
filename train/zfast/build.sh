#!/bin/zsh
# Build the training environment against the MuJoCo that uv installed. Run from train/: zsh zfast/build.sh
set -e
cd "$(dirname "$0")/.."
MJ=$PWD/.venv/lib/python3.12/site-packages/mujoco
LIB=$(ls $MJ/libmujoco.[0-9]*.dylib | head -1)
clang -O3 -mcpu=native -ffast-math -fno-finite-math-only -std=c11 -Wall -Wno-unused-function -shared -fPIC -Wl,-headerpad_max_install_names -I$MJ/include zfast/zenv.c "$LIB" -Wl,-rpath,$MJ -o zfast/.libzenv.new.dylib
ID=$(otool -D "$LIB" | tail -1)
install_name_tool -change "$ID" "$LIB" zfast/.libzenv.new.dylib 2>/dev/null
codesign -f -s - zfast/.libzenv.new.dylib 2>/dev/null
mv -f zfast/.libzenv.new.dylib zfast/libzenv.dylib  # a new file, so runs that have the old one loaded are not disturbed
echo "built zfast/libzenv.dylib against $(basename $LIB)"
