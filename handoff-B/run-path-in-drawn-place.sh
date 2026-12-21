#!/bin/bash
# usage: pc.sh name   -> draws a place as the runner does, logs to /tmp/w/pc-name.log

read -r seed key name < <(node --import tsx -e 'const {drawPlace}=await import("./tests/golden-path/place.ts");const p=drawPlace(process.argv[1],"M0-14");console.log(p.seed,p.key,p.name)' --input-type=module "$1" 2>/tmp/w/pc-$1.err)
echo "$name $key $seed" > /tmp/w/pc-$1.log
s=$(date +%s)
GOLDEN_PATH_SEED=$seed GOLDEN_PATH_PLACE_KEY=$key node --max-old-space-size=6144 --import tsx tests/golden-path/path-check.ts >> /tmp/w/pc-$1.log 2>&1
echo "rc $? wall $(( $(date +%s)-s ))" >> /tmp/w/pc-$1.log
