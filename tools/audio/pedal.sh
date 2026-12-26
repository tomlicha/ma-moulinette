#!/usr/bin/env bash
# Refait le son du pédalage (src/assets/sounds/pedal.mp3) depuis son enregistrement d'origine, CC0 (voir
# src/assets/sounds/README.md). Demande ffmpeg, node et le réseau (< 2 Mo).
#   bash tools/audio/pedal.sh [dossier où garder l'original]
set -euo pipefail
raw=${1:-$(mktemp -d)}
tools=$(cd "$(dirname "$0")" && pwd)
out=$tools/../../src/assets/sounds/pedal.mp3
[ -s "$raw/pedal-raw.mp3" ] || curl -fsSL https://cdn.freesound.org/previews/441/441101_3728489-hq.mp3 -o "$raw/pedal-raw.mp3"
# 10 s d'une chaîne qui tourne, affinées (Tom, 26 décembre 2026 : les prises brutes sont « trop grossières ») : les dents
# rabattues sur le fond, sans graves ni aigus, et bas (−31 LUFS) pour un simple murmure.
pcm='-f f32le -ar 32000 -ac 2'
ffmpeg -v error -y -ss 16.5 -t 10 -i "$raw/pedal-raw.mp3" $pcm "$raw/pedal-cut.f32"
node "$tools/flatten.cjs" "$raw/pedal-cut.f32" "$raw/pedal-fine.f32"
filtres='highpass=f=600,lowpass=f=2400,lowpass=f=2400'
lufs=$(ffmpeg -nostats $pcm -i "$raw/pedal-fine.f32" -af "$filtres,ebur128" -f null - 2>&1 | awk '/^ *I:/ {v=$2} END {print v}')
ffmpeg -v error -y $pcm -i "$raw/pedal-fine.f32" -map_metadata -1 -fflags +bitexact \
  -af "$filtres,volume=$(awk "BEGIN {print -31 - ($lufs)}")dB" -b:a 96k "$out"
ls -l "$out"
# Garde-fou : aucune tranche de 50 ms ne doit jaillir du fond (un choc reviendrait à chaque tour de la boucle).
ffmpeg -v error -i "$out" -af "asetnsamples=1600,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-" -f null - |
  awk -F= '/RMS_level/ {print $2}' | sort -g |
  awk '{v[NR] = $1} END {d = v[NR] - v[int(NR / 2)]; printf "choc le plus fort : +%.1f dB au-dessus du fond (au plus 6)\n", d; exit d > 6}'
