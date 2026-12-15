#!/bin/bash
# run.sh <old|new> <phase> <dataDirName> <label>
REPO=${REPO:-.}
P=${P3_DIR:?set P3_DIR: scratch folder with old/ (git archive f6f34f4 apps/server packages/shared + node_modules) and harness/p3.mjs}
if [ "$1" = old ]; then SRC=$(cygpath -w $P/old/apps/server/src); else SRC="$(cygpath -w "$(git -C "$REPO" rev-parse --show-toplevel)")\apps\server\src"; fi
cd $P/harness && node p3.mjs "$SRC" "$2" "$(cygpath -w $P/$3)" "$4" > $P/out-$2-$3.json 2>$P/err-$2-$3.txt; code=$?
echo "== $4 (exit $code)"
node -e "const o=require(process.argv[1]);for(const c of o.checks)console.log(c.ok?'PASS':'FAIL',c.name,c.ok?'':JSON.stringify(c.detail).slice(0,500));for(const n of o.notes)console.log('note',JSON.stringify(n).slice(0,300))" "$(cygpath -w $P/out-$2-$3.json)" 2>/dev/null || head -c 1500 $P/err-$2-$3.txt
