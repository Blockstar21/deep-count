#!/bin/bash
# film.sh "name ENV=.. ENV=.." ... : several close-up reels at once, each to /tmp/f_name.jpg
for a in "$@"; do set -- $a; n=$1; shift; (rm -rf /tmp/f_$n; mkdir -p /tmp/f_$n; env "$@" timeout ${TO:-150} node play.mjs /tmp/f_$n ${WH:-420 420} film > /tmp/f_$n.log 2>&1 || { echo "[$n] fail"; tail -5 /tmp/f_$n.log | cut -c1-500; }; node sheet.mjs /tmp/f_$n.jpg ${COL:-7} .62 /tmp/f_$n/*.jpg; echo "$n $(ls /tmp/f_$n | wc -l)") & done; wait
