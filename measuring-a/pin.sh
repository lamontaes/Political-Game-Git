export OCD_STORAGE_OVERRIDE="cloud session, owner approved Oct 14" NODE_OPTIONS=--max-old-space-size=4096; mkdir -p /tmp/claude-0/s/589037598295/scratchpad/log/pin; rm -f /tmp/claude-0/s/589037598295/scratchpad/log/pin/done.txt
run(){ cd $1; PIN=$3 timeout 1500 npx vitest run --config scripts/core2/tooling/vitest.config.ts tests/src/core2/zz-pin.test.ts > /tmp/claude-0/s/589037598295/scratchpad/log/pin/$2-$3.txt 2>&1; echo "$2 $3 exit $?" >> /tmp/claude-0/s/589037598295/scratchpad/log/pin/done.txt; }
P=$(pgrep -f guess-run.mts); kill -STOP $P
for k in cw-one cw-two; do run /tmp/claude-0/s/589037598295/scratchpad/base main $k & run /home/user/Political-Game-Git branch $k & wait; done
kill -CONT $P; echo ALL >> /tmp/claude-0/s/589037598295/scratchpad/log/pin/done.txt
