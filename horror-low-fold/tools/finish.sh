#!/bin/bash
# finish.sh <chapter> <picture.mp4> <sound.wav> <out.mp4>: adds the sound, makes a file under 100 MB, then checks it
set -e; CH=$1; V=$2; A=$3; O=$4; cd "$(dirname "$0")/.."
read -r F D < <(node -p "const c=require('./src/narration.json')[$CH]; c.frames+' '+c.dur")
R=$(node -p "Math.min(12000, Math.floor(92e6*8/$D/1000)-260)") # kbit/s that keep the chapter under 92 MB
ffmpeg -hide_banner -loglevel error -y -i "$V" -i "$A" -map 0:v -map 1:a -c:v libx264 -preset fast -crf 21 -maxrate "${R}k" -bufsize "$((R * 2))k" -pix_fmt yuv420p -c:a aac -b:a 256k -movflags +faststart -t "$D" "$O"
echo "frames, size, rate: $(ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets,width,height,r_frame_rate -of csv=p=0 "$O") (want $F) | length $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$O") (want $D) | $(($(stat -c %s "$O") / 1000000)) MB"
ffmpeg -hide_banner -nostats -i "$O" -vf "scale=160:90,format=gray" -f rawvideo -map 0:v "$O.gray" -y -map 0:a -af ebur128=peak=true -f null - 2>&1 | grep -E " I:|Peak:" | tail -2
python3 -I - "$O.gray" <<'PY'
import sys, numpy as np
a = np.fromfile(sys.argv[1], np.uint8).reshape(-1, 90, 160).astype(np.float32); d = abs(np.diff(a, axis=0)).mean((1, 2))
print('biggest jumps (should all be cuts):', [(round(float(i + 1) / 24, 2), round(float(d[i]), 1)) for i in sorted(np.argsort(-d)[:24]) if d[i] > 5]); print('frames without any change:', int((d == 0).sum()), '| nearly black:', int((a.mean((1, 2)) < 3).sum()))
PY
rm "$O.gray"
