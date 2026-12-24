#!/bin/bash
# par.sh "scen w h" ... : run several at once
for a in "$@"; do set -- $a; d=/tmp/o_$1_$2; mkdir -p $d; (timeout ${TO:-100} node play.mjs $d $2 $3 $1 > $d.log 2>&1; echo "[$a] exit $?"; cut -c1-900 $d.log | grep -v "^import{\|^file:\|^ *^\|^$" | tail -${N:-9}) & done; wait
