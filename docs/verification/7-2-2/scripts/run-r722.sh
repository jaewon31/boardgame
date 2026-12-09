#!/bin/bash
S=C:/Users/<user>/AppData/Local/Temp/claude/s/460890687753/scratchpad
NOW=/c/Users/<user>/Desktop/boardgame
declare -A DIR=([head]=$S/cmp/head [prev]=$S/cmp/prev [now]=$NOW)
LOG=$NOW/.qa-web/perf-7-2-2-r722.log
: > $LOG
run() { local v=$1; shift; echo "=== $v $*" >> $LOG; (cd ${DIR[$v]} && node scripts/measure-client-render.cjs --audio "$@" >> $LOG 2>&1); echo "exit $?" >> $LOG; }
for mode in joined:17 joined-ms:300 file:deal-user.wav all all-until:8000; do
  tag=$(echo $mode | tr ':.' '--')
  for v in head prev now; do run $v --label fail-$tag-$v --audio-fail $mode --only game6-active --reps 1 --seconds 15 --no-throttle; done
done
for v in head prev now; do run $v --label delay800-$v --audio-delay-ms 800 --only game6-static,midjoin6 --reps 1 --seconds 10 --no-throttle; done
i=0; for v in head now prev prev now head; do i=$((i+1)); run $v --label abba$i-$v --only home,lobby,game6-static,game6-active --reps 1 --seconds 15 --no-throttle; done
run now --label life-now --lifecycle
echo ALLDONE >> $LOG
