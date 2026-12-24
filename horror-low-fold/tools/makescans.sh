#!/bin/bash
# One command for all scan data: bash tools/makescans.sh [scan names...]. Waits for one of the shared render slots first when LOCKS names their folder.
cd "$(dirname "$0")/.." || exit 1
if [ -n "$LOCKS" ]; then mkdir -p "$LOCKS"; while :; do for i in 1 2 3; do exec 9>"$LOCKS/$i"; flock -n 9 && break 2; done; sleep 1; done; fi
exec nice -n 5 node tools/makescans.cjs "$@"
