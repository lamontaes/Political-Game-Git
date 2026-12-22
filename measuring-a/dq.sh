#!/bin/bash
cd /tmp/claude-0/s/589037598295/scratchpad/main
export OCD_STORAGE_OVERRIDE="cloud session, owner approved Oct 14" NODE_OPTIONS=--max-old-space-size=4096 ROOT=$PWD OUT=/tmp/claude-0/s/589037598295/scratchpad/measure/design
L=../measure/list.txt
while exec 9>../measure/lock; flock 9; j=$(head -1 $L); sed -i 1d $L; flock -u 9; [ -n "$j" ]; do set -- $j
 if [ "$4" = old ]; then OLDJOBS=1 OUT=${OUT}-oldjobs timeout 2400 node --import tsx ../measure/run-design.mts $1 $2 $3 > ../log/do-$2-$1-$3.txt 2>&1
 else timeout 2400 node --import tsx ../measure/run-design.mts $1 $2 $3 > ../log/d-$2-$1-$3.txt 2>&1; fi; echo "$j $?" >> ../log/dq.txt; done
