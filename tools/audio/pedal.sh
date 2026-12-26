#!/usr/bin/env bash
# Refait le son du pédalage (src/assets/sounds/pedal.mp3) depuis son enregistrement d'origine, CC0 (voir
# src/assets/sounds/README.md). Demande ffmpeg et le réseau (< 1 Mo).
#   bash tools/audio/pedal.sh [dossier où garder l'original]
set -euo pipefail
raw=${1:-$(mktemp -d)}
out=$(cd "$(dirname "$0")/../.." && pwd)/src/assets/sounds/pedal.mp3
[ -s "$raw/pedal-raw.mp3" ] || curl -fsSL https://cdn.freesound.org/previews/719/719482_4921277-hq.mp3 -o "$raw/pedal-raw.mp3"
# 11,5 s de pédalage à partir de 3 s, plus les bouts que la boucle laisse de côté ; même niveau perçu que les lieux (−23 LUFS).
filtres='highpass=f=150,lowpass=f=4000,lowpass=f=4000'
lufs=$(ffmpeg -nostats -ss 2.9 -t 11.7 -i "$raw/pedal-raw.mp3" -af "$filtres,ebur128" -f null - 2>&1 | awk '/^ *I:/ {v=$2} END {print v}')
ffmpeg -v error -y -ss 2.9 -t 11.7 -i "$raw/pedal-raw.mp3" -map_metadata -1 -fflags +bitexact \
  -af "$filtres,volume=$(awk "BEGIN {print -23 - ($lufs)}")dB,alimiter=limit=0.7:level=false" -ar 32000 -ac 2 -b:a 80k "$out"
ls -l "$out"
