#!/bin/bash
P=${P3_DIR:?set P3_DIR: scratch folder with old/ (git archive f6f34f4 apps/server packages/shared + node_modules) and harness/p3.mjs}
rm -rf $P/d1 $P/d2; mkdir -p $P/d1 $P/d2
NEXT_MS=300  $P/run.sh old A  d1 "1) old f6f34f4 writes: table, hand 1, hand 2 + legacy reservations" || exit 1
NEXT_MS=3000 $P/run.sh new B  d1 "2) new 16b47f4 reads old data, settles hand 2" || exit 1
cp $P/d1/boardgame.sqlite $P/d1/stats.sqlite $P/d2/ && cp $P/d1/expect-complete.json $P/d2/expect.json
NEXT_MS=300  $P/run.sh new B2 d1 "3) new 16b47f4: hand 3 + callAny/check reservations, stop mid-hand" || exit 1
NEXT_MS=300  $P/run.sh old C  d1 "4) old f6f34f4 reads new mid-hand data (rollback)" || exit 1
NEXT_MS=300  $P/run.sh old C  d2 "5) old f6f34f4 reads new completed-hand data with pots awards (rollback)" || exit 1
