#!/usr/bin/env bash
# Offline preprocessing, step 1: download the CC BY 3.0 film, detect scene cuts, re-encode for the web.
# Needs: curl, unzip, ffmpeg. Output: work/source/*.m4v, work/scenes.txt, public/media/bbb.mp4
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p work/source public/media
if [ ! -f work/source/BigBuckBunny_640x360.m4v ]; then
  curl -fL -o work/source/bbb.zip https://download.blender.org/peach/bigbuckbunny_movies/BigBuckBunny_640x360.m4v.zip
  unzip -o -q work/source/bbb.zip -d work/source
fi
# scene cuts (seconds), one per line
ffmpeg -i work/source/BigBuckBunny_640x360.m4v -vf "select='gt(scene,0.25)',showinfo" -an -f null - 2>&1 \
  | grep -o "pts_time:[0-9.]*" | cut -d: -f2 > work/scenes.txt
# web copy (~21 MB)
ffmpeg -v error -y -i work/source/BigBuckBunny_640x360.m4v -c:v libx264 -crf 30 -preset slow -vf scale=640:-2 \
  -c:a aac -b:a 64k -ac 2 -movflags +faststart public/media/bbb.mp4
echo "scene cuts: $(wc -l < work/scenes.txt)"
