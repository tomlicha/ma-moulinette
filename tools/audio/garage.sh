#!/usr/bin/env bash
# Refait les sons du garage (src/assets/sounds/garage.mp3) depuis leurs enregistrements d'origine, tous CC0 (voir
# src/assets/sounds/README.md). Un seul fichier : chaque son à sa place (`GARAGE_PARTS`, src/infra/audio/garage-voices.ts),
# séparé du suivant par du silence. Demande ffmpeg, unzip, node et le réseau (≈ 3 Mo).
#   bash tools/audio/garage.sh [dossier où garder les originaux]
set -euo pipefail
raw=${1:-$(mktemp -d)}
out=$(cd "$(dirname "$0")/../.." && pwd)/src/assets/sounds
oga=https://opengameart.org/sites/default/files
get() { [ -s "$raw/$1" ] || curl -fsSL "$2" -o "$raw/$1"; }
get door.mp3 $oga/old_elevator_door.mp3
get clunk.wav $oga/lightclunk1.wav
get rpg.zip $oga/RPGsounds_Kenney.zip
unzip -qoj "$raw/rpg.zip" 'OGG/footstep0[569].ogg' -d "$raw"

peak() { ffmpeg -nostats -i "$1" -af volumedetect -f null - 2>&1 | awk '/max_volume/ {print $5}'; }
# son <original> <début s> <durée s> <filtres> <place s> : crête à −6 dB, bouts fondus, posé à sa place.
n=0
son() {
  local part="$raw/part$n.wav"
  ffmpeg -v error -y -ss "$2" -t "$3" -i "$raw/$1" -af "aformat=channel_layouts=mono,$4" -ar 32000 "$part"
  ffmpeg -v error -y -i "$part" -af "volume=$(awk "BEGIN {print -6 - ($(peak "$part"))}")dB,afade=t=in:d=0.004,areverse,afade=t=in:d=0.06,areverse,adelay=$(awk "BEGIN {print $5 * 1000}")" "$raw/placed$n.wav"
  n=$((n + 1))
}
son door.mp3 0.6 1.25 'highpass=f=110,lowpass=f=5000' 0
son door.mp3 1.88 0.9 'highpass=f=60,lowpass=f=4000' 1.5
son clunk.wav 0 0.37 'highpass=f=150,lowpass=f=7000' 2.7
# Des semelles souples : Tom trouvait que les pas claquaient comme des talons (26 décembre 2026). Sans aigus, attaque fondue.
semelle='highpass=f=80,lowpass=f=1000,afade=t=in:d=0.035'
son footstep05.ogg 0 0.22 "$semelle" 3.3
son footstep06.ogg 0 0.22 "$semelle" 3.8
son footstep09.ogg 0 0.22 "$semelle" 4.3
son footstep05.ogg 0 0.22 "$semelle" 4.8
# Le clip des chaussures : un « clac » franc, choisi à l'écoute (26 décembre 2026), façonné par clack.cjs.
get latch.mp3 https://cdn.freesound.org/previews/824/824115_2573247-hq.mp3
ffmpeg -v error -y -ss 16.54 -t 0.3 -i "$raw/latch.mp3" -f f32le -ar 32000 -ac 1 "$raw/latch.f32"
node "$(dirname "$0")/clack.cjs" "$raw/latch.f32" "$raw/clack.f32"
ffmpeg -v error -y -f f32le -ar 32000 -ac 1 -i "$raw/clack.f32" "$raw/clack.wav"
son clack.wav 0 0.3 anull 5.3
inputs=(); for i in $(seq 0 $((n - 1))); do inputs+=(-i "$raw/placed$i.wav"); done
ffmpeg -v error -y "${inputs[@]}" -map_metadata -1 -fflags +bitexact -filter_complex "amix=inputs=$n:normalize=0,apad=pad_dur=0.2" -ac 1 -ar 32000 -b:a 64k "$out/garage.mp3"
ls -l "$out/garage.mp3"
