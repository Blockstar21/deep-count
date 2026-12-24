#!/bin/bash
# Rebuilds every sculpted model:  bash tools/bakeall.sh
cd "$(dirname "$0")"; export NOPACK=1
for p in "player" "slugger" "catcher" "umpire" "casualM,hoodie,casualF" "head,eyes" "hair" "hand,mitt,cmitt"; do node bake.mjs "$p" > /tmp/bake_${p%%,*}.log 2>&1 & done; wait; NOPACK= node bake.mjs pack
mkdir -p /tmp/crowd; CROWD=1 OUTDIR=/tmp/crowd/ NOPACK= node bake.mjs pack
