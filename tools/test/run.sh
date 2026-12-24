#!/bin/bash
timeout ${TO:-110} node "$@" > /tmp/run.log 2>&1; echo "exit $?"; cut -c1-260 /tmp/run.log | grep -v '^$' | tail -${N:-25}
