#!/usr/bin/env bash
# Refait le pédalage (src/assets/sounds/pedal.mp3) et la roue libre (freewheel.mp3) depuis leurs enregistrements d'origine,
# CC0 (voir src/assets/sounds/README.md). Demande ffmpeg, node et le réseau (< 3 Mo).
#   bash tools/audio/pedal.sh [dossier où garder les originaux]
set -euo pipefail
raw=${1:-$(mktemp -d)}
tools=$(cd "$(dirname "$0")" && pwd)
out=$tools/../../src/assets/sounds
cdn=https://cdn.freesound.org/previews
get() { [ -s "$raw/$1" ] || curl -fsSL "$2" -o "$raw/$1"; }
get pedal-raw.mp3 $cdn/380/380288_6941033-hq.mp3
get wheel-raw.mp3 $cdn/441/441101_3728489-hq.mp3
pcm='-f f32le -ar 32000 -ac 2'
# boucle <original> <début s> <aigus> <fichier> : 10 s adoucies, à −35 LUFS. Doux mais net (Tom, 26 décembre 2026 :
# « diffus ne veut pas dire brouillon », puis « encore plus discret ») : les aigus baissés, jamais coupés.
boucle() {
  ffmpeg -v error -y -ss "$2" -t 10 -i "$raw/$1" -af highpass=f=90 $pcm "$raw/cut.f32"
  node "$tools/soften.cjs" "$raw/cut.f32" "$raw/soft.f32"
  ffmpeg -v error -y $pcm -i "$raw/soft.f32" -af "$3" $pcm "$raw/toned.f32"
  local lufs
  lufs=$(ffmpeg -nostats $pcm -i "$raw/toned.f32" -af ebur128 -f null - 2>&1 | awk '/^ *I:/ {v=$2} END {print v}')
  ffmpeg -v error -y $pcm -i "$raw/toned.f32" -map_metadata -1 -fflags +bitexact -af "volume=$(awk "BEGIN {print -35 - ($lufs)}")dB" -b:a 128k "$out/$4"
  ls -l "$out/$4"
  # Garde-fou : aucune tranche de 50 ms ne doit jaillir du fond (un choc reviendrait à chaque tour de la boucle).
  ffmpeg -v error -i "$out/$4" -af "asetnsamples=1600,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-" -f null - |
    awk -F= '/RMS_level/ {print $2}' | sort -g |
    awk '{v[NR] = $1} END {d = v[NR] - v[int(NR / 2)]; printf "choc le plus fort : +%.1f dB au-dessus du fond (au plus 6)\n", d; exit d > 6}'
}
# Un pédalier tourné à la main, en studio.
boucle pedal-raw.mp3 24.5 treble=g=-9:f=5500 pedal.mp3
# Une roue qui tourne seule : son cliquet.
boucle wheel-raw.mp3 16.5 treble=g=-5:f=7000 freewheel.mp3
