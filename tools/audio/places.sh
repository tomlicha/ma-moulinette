#!/usr/bin/env bash
# Refait les sons des lieux (src/assets/sounds/*.mp3) depuis leurs enregistrements d'origine, tous CC0 (voir
# src/assets/sounds/README.md). Demande ffmpeg et le réseau (≈ 110 Mo). Ne sert qu'à changer un passage ou un filtre.
#   bash tools/audio/places.sh [dossier où garder les originaux]
set -euo pipefail
raw=${1:-$(mktemp -d)}
out=$(cd "$(dirname "$0")/../.." && pwd)/src/assets/sounds
get() { [ -s "$raw/$1" ] || curl -fsSL "${@:3}" -o "$raw/$1" "$2"; }
# passage <original> <début s> <durée s> <canaux> <débit> <filtres> <son> : même niveau perçu pour tous (−23 LUFS).
passage() {
  local lufs
  lufs=$(ffmpeg -nostats ${8:-} -ss "$2" -t "$3" -i "$raw/$1" -af "$6,ebur128" -f null - 2>&1 | awk '/^ *I:/ {v=$2} END {print v}')
  ffmpeg -v error -y ${8:-} -ss "$2" -t "$3" -i "$raw/$1" -map_metadata -1 -fflags +bitexact \
    -af "$6,volume=$(awk "BEGIN {print -23 - ($lufs)}")dB,alimiter=limit=0.7:level=false" -ar 32000 -ac "$4" -b:a "$5" "$out/$7.mp3"
}

ia=https://archive.org/download
# 70 s au milieu de l'enregistrement (1,1 Go en entier) : du son brut, aligné sur ses échantillons de 24 bits.
get birds.raw $ia/sebenina_dawn_chorus/200528_001.WAV -r 691200046-731520045
get city.flac $ia/soundica-fs-817606-wind-in-trees-passing-cars-residential-a/817606__sounds_from_palestine__wind-in-trees-passing-cars-residential-ambience-palestine.flac
get water.mp3 https://opengameart.org/sites/default/files/VistulaShort_0.mp3
get woods.mp3 $ia/soundica-fs-447408-tedellis-binaural-wind-sounds-birds-woods-mp3/447408.mp3

passage birds.raw 1 44 2 80k 'highpass=f=900,lowpass=f=9000' birds '-f s24le -ar 96000 -ac 2'
passage city.flac 131 34 2 64k 'highpass=f=70,lowpass=f=2600' city
passage water.mp3 146 28 1 48k 'highpass=f=150,lowpass=f=7000' water
passage woods.mp3 310 28 2 56k 'highpass=f=140,lowpass=f=3500' woods
ls -l "$out"/*.mp3
