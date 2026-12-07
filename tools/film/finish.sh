#!/bin/zsh
# Finish the promo: score on the capture's event log, a 4x-oversampled peak
# limiter, loudness to -14 LUFS with true peak under -1.5 dBTP (linear
# two-pass loudnorm), and the 4K60 master at ~50 Mbps. Nothing is played.
#   tools/film/finish.sh <picture.mp4> <out.mp4> [seconds]
set -e
here=${0:A:h}
pic=$1
out=$2
secs=${3:-38}
dir=${out:h}
base=${out:t:r}
raw="$dir/$base-music.wav"
lim="$dir/$base-music-lim.wav"
norm="$dir/$base-music-norm.wav"
node "$here/render-music.mjs" "$raw" "$pic.log.json" "$secs"
# tame the peaks (oversampled, so true peaks are caught), then normalise linearly
ffmpeg -hide_banner -loglevel error -y -i "$raw" \
  -af "aresample=192000,alimiter=limit=0.5:attack=3:release=80:level=disabled,aresample=48000" -c:a pcm_f32le "$lim"
meas() { ffmpeg -hide_banner -nostats -i "$1" -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p' }
m=$(meas "$lim")
v() { print -r -- "$m" | jq -r ".$1" }
echo "limited: I $(v input_i) LUFS, TP $(v input_tp) dBTP, offset $(v target_offset)"
ffmpeg -hide_banner -loglevel error -y -i "$lim" \
  -af "loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=$(v input_i):measured_TP=$(v input_tp):measured_LRA=$(v input_lra):measured_thresh=$(v input_thresh):offset=$(v target_offset):linear=true:print_format=summary,aresample=48000" \
  -c:a pcm_s24le "$norm" 2>&1 | grep -E "Normalization Type|Output Integrated|Output True Peak" || true
ffmpeg -hide_banner -loglevel error -y -i "$pic" -i "$norm" -map 0:v -map 1:a -t "$secs" \
  -c:v libx264 -preset slow -profile:v high -level 5.2 -pix_fmt yuv420p \
  -b:v 50M -maxrate 60M -bufsize 100M -g 120 -bf 2 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -c:a aac -b:a 320k -ar 48000 -movflags +faststart "$out"
echo "wrote $out"
