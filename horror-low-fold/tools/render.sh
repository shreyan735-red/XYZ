#!/bin/bash
# render.sh <chapter 0-8> <work folder> [workers]: full-size picture of one chapter in parts of STEP (192) frames (finished parts are kept, so it can be resumed), joined to <work>/ch<N>.mp4
set -e; CH=$1; OUT=$2; N=${3:-3}; STEP=${STEP:-192}; cd "$(dirname "$0")/../src"; mkdir -p "$OUT/p$CH"; F=$(node -p "require('./narration.json')[$CH].frames"); export CH OUT
part() { a=$1; b=$2; o=$(printf "%s/p%s/%06d.mp4" "$OUT" "$CH" "$a"); [ -s "$o" ] && exit 0; for try in 1 2; do node drive.cjs range "$o.tmp.mp4" "$a" "$b" > "$o.log" 2>&1 && mv "$o.tmp.mp4" "$o" && echo "$(date +%H:%M:%S) $a-$b" && exit 0; done; echo "FAILED $a-$b"; tail -3 "$o.log"; exit 1; }; export -f part
for ((a = 0; a < F; a += STEP)); do b=$((a + STEP)); ((b > F)) && b=$F; echo "$a $b"; done | xargs -P "$N" -L1 bash -c 'part $0 $1'
ls "$OUT/p$CH"/[0-9][0-9][0-9][0-9][0-9][0-9].mp4 | sort | sed "s/.*/file '&'/" > "$OUT/p$CH/list.txt"; ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i "$OUT/p$CH/list.txt" -c copy "$OUT/ch$CH.mp4"
echo "chapter $CH: $(ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets,width,height,r_frame_rate -of csv=p=0 "$OUT/ch$CH.mp4") of $F frames"
