#!/usr/bin/env bash
# Refait le son du pédalage (src/assets/sounds/pedal.mp3) depuis son enregistrement d'origine, CC0 (voir
# src/assets/sounds/README.md). Demande ffmpeg et le réseau (< 1 Mo).
#   bash tools/audio/pedal.sh [dossier où garder l'original]
set -euo pipefail
raw=${1:-$(mktemp -d)}
out=$(cd "$(dirname "$0")/../.." && pwd)/src/assets/sounds/pedal.mp3
[ -s "$raw/pedal-raw.mp3" ] || curl -fsSL https://cdn.freesound.org/previews/719/719482_4921277-hq.mp3 -o "$raw/pedal-raw.mp3"
# Deux passages réguliers de l'enregistrement, cousus en un. Le reste porte des chocs (à 8, 13, 16, 17 et 26 s) qui, dans
# la boucle, revenaient à chaque tour comme un « clong » sourd (Tom, 26 décembre 2026). Même niveau perçu que les lieux (−23 LUFS).
filtres='highpass=f=150,lowpass=f=4000,lowpass=f=4000'
passages="[0]$filtres,asplit[x][y];[x]atrim=1.2:8.2,asetpts=PTS-STARTPTS[a];[y]atrim=17.5:21.9,asetpts=PTS-STARTPTS[b];[a][b]acrossfade=d=0.6:c1=qsin:c2=qsin"
lufs=$(ffmpeg -nostats -i "$raw/pedal-raw.mp3" -filter_complex "$passages,ebur128" -f null - 2>&1 | awk '/^ *I:/ {v=$2} END {print v}')
ffmpeg -v error -y -i "$raw/pedal-raw.mp3" -map_metadata -1 -fflags +bitexact \
  -filter_complex "$passages,volume=$(awk "BEGIN {print -23 - ($lufs)}")dB,alimiter=limit=0.7:level=false" -ar 32000 -ac 2 -b:a 80k "$out"
ls -l "$out"
# Garde-fou : aucune tranche de 50 ms ne doit jaillir du fond, dans les graves.
ffmpeg -v error -i "$out" -af "lowpass=f=500,lowpass=f=500,asetnsamples=1600,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-" -f null - |
  awk -F= '/RMS_level/ {print $2}' | sort -g |
  awk '{v[NR] = $1} END {d = v[NR] - v[int(NR / 2)]; printf "choc le plus fort : +%.1f dB au-dessus du fond (au plus 8)\n", d; exit d > 8}'
