#!/bin/bash
# join.sh <folder with low-fold-0..8-*.mp4> <folder with ch0..8.wav> <out.mp4>: the full film. The picture is copied as it is; the sound is encoded once from the mixes, so there are no gaps between chapters.
set -e; V=$1; A=$2; O=$3; L=$(mktemp -d)
for i in 0 1 2 3 4 5 6 7 8; do echo "file '$(ls "$V"/low-fold-$i-*.mp4)'" >> "$L/v.txt"; echo "file '$A/ch$i.wav'" >> "$L/a.txt"; done
ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i "$L/v.txt" -f concat -safe 0 -i "$L/a.txt" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -movflags +faststart "$O"
ffprobe -v error -count_packets -show_entries stream=codec_name,width,height,r_frame_rate,duration,nb_read_packets:format=duration,size -of csv=p=0 "$O"
