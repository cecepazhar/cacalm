#!/usr/bin/env bash
# Mix CACalm's own sounds under the rendered film and mux the final MP4.
#   ./mix.sh frames/film.mp4 out/cacalm-short-39s.mp4
# PAPER: the paper-flap stem the page logged (renderAudio), mixed on top.
# VO: vo/l*.mp3 (vo/generate.py, timings in vo/script.json) on their beats; the bed ducks under the voice.
set -euo pipefail
IN=${1:-frames/film.mp4}; OUT=${2:-out/cacalm-short-39s.mp4}; PAPER=${3:-frames/paper.wav}
A=../../frontend/static/audio/ai
mkdir -p "$(dirname "$OUT")"
ramp() { echo "clip((t-$1)/($2-$1),0,1)"; }          # 0 -> 1 between $1 and $2 seconds
fall() { echo "(1-clip((t-$1)/($2-$1),0,1))"; }      # 1 -> 0 between $1 and $2 seconds
ffmpeg -y -v error -i "$IN" \
  -stream_loop -1 -i $A/ch-rain.opus -stream_loop -1 -i $A/s-fan.opus -i $A/oneshot/bowl-strike.opus \
  -stream_loop -1 -i $A/ch-rain.opus -stream_loop -1 -i $A/ch-cafe.opus -stream_loop -1 -i $A/f-keyboard.opus -stream_loop -1 -i $A/r-warmpad.opus \
  -f lavfi -i "aevalsrc=exprs='0.22*sin(2*PI*1318*t)*exp(-7*(t-6.5))*between(t,6.5,7.4)+0.12*sin(2*PI*1976*t)*exp(-9*(t-6.58))*between(t,6.58,7.4)+0.16*sin(2*PI*660*t)*exp(-8*(t-9.6))*between(t,9.6,9.85)+0.16*sin(2*PI*990*t)*exp(-6*(t-9.78))*between(t,9.78,10.4)':s=48000:d=39" -i "$PAPER" \
  -i vo/l1.mp3 -i vo/l2.mp3 -i vo/l3.mp3 -i vo/l4.mp3 -i vo/l5.mp3 -i vo/l6.mp3 \
  -filter_complex "
  [1:a]atrim=0:39,highpass=f=550,lowpass=f=4200,volume='0.5*$(ramp 0.1 0.6)*if(lt(t,7.2),1,if(lt(mod(t,1.1),0.5),0.9,0.04))*$(fall 12.8 13.1)':eval=frame[tin];
  [2:a]atrim=0:39,volume='0.42*$(ramp 8.0 11.5)*$(fall 12.8 13.2)':eval=frame[fan];
  [3:a]adelay=14000|14000,volume=0.75[bowl];
  [4:a]atrim=0:39,volume='0.62*$(ramp 15.3 17.8)*(1-0.35*$(ramp 24 33))*$(fall 36.5 39)':eval=frame[rain];
  [5:a]atrim=0:39,volume='0.5*$(ramp 20.2 22.8)*$(fall 36 39)':eval=frame[cafe];
  [6:a]atrim=0:39,volume='0.2*$(ramp 18.8 20.6)*$(fall 27 31)':eval=frame[keys];
  [7:a]atrim=0:39,volume='(0.3*$(ramp 19 23)+0.25*$(ramp 29.5 32))*$(fall 37 39)':eval=frame[pad];
  [8:a]aformat=channel_layouts=stereo,volume=1.0[fx];
  [9:a]aformat=channel_layouts=stereo,volume=2.2[paper];
  [10:a]aresample=48000,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-45dB,adelay=1000|1000[v0];
  [11:a]aresample=48000,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-45dB,adelay=6600|6600[v1];
  [12:a]aresample=48000,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-45dB,adelay=13900|13900[v2];
  [13:a]aresample=48000,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-45dB,adelay=18800|18800[v3];
  [14:a]aresample=48000,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-45dB,adelay=24500|24500[v4];
  [15:a]aresample=48000,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-45dB,adelay=30300|30300[v5];
  [v0][v1][v2][v3][v4][v5]amix=inputs=6:normalize=0,volume=1.0,highpass=f=80,acompressor=threshold=-20dB:ratio=3:attack=5:release=120:makeup=2,apad=whole_dur=39,asplit[vokey][vomix];
  [tin][fan][bowl][rain][cafe][keys][pad][fx][paper]amix=inputs=9:normalize=0,volume=0.8[bed];
  [bed][vokey]sidechaincompress=threshold=0.025:ratio=5:attack=30:release=450:makeup=1[duck];
  [duck][vomix]amix=inputs=2:normalize=0,atrim=0:39,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[mix]" \
  -map 0:v -map "[mix]" -c:v copy -c:a aac -b:a 192k -movflags +faststart -shortest "$OUT"
echo "-> $OUT"
