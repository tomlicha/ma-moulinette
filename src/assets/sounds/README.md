# Les sons enregistrés

## Les lieux

Quatre boucles, jouées par `src/infra/audio/place-voices.ts`. Tous les enregistrements sont dans le domaine public (**CC0 1.0**) : aucune mention n'est exigée, la voici quand même. `tools/audio/places.sh` les refait depuis les originaux (passage, filtres, niveau : −23 LUFS chacun).

| Fichier | Ce qu'on entend | Enregistrement d'origine |
|---|---|---|
| `birds.mp3` | Des oiseaux à l'aube | [Sebenina dawn chorus](https://archive.org/details/sebenina_dawn_chorus), Internet Archive |
| `city.mp3` | Un quartier : circulation au loin, vent dans les arbres de la rue | [Wind in Trees & Passing Cars](https://freesound.org/s/817606/), sounds_from_palestine, Freesound |
| `water.mp3` | Des vaguelettes sur une rive (la Vistule) | [Sea and river wave sounds](https://opengameart.org/content/sea-and-river-wave-sounds), OpenGameArt |
| `woods.mp3` | Le vent dans les bois | [TedEllis binaural wind sounds birds woods](https://freesound.org/s/447408/), Yarmonics, Freesound |

## Le pédalage et la roue libre

Deux boucles **CC0 1.0** aussi ; `tools/audio/pedal.sh` les refait (les à-coups rabotés et les aigus baissés par `tools/audio/soften.cjs` et ffmpeg, −35 LUFS).

| Fichier | Quand on l'entend | Enregistrement d'origine |
|---|---|---|
| `pedal.mp3` | En pédalant (`src/infra/audio/pedal-voice.ts`) | [bicycle forward movement](https://freesound.org/s/380288/), dawidwmika, Freesound : un pédalier tourné à la main, en studio |
| `freewheel.mp3` | Jambes arrêtées, vélo lancé (`src/infra/audio/freewheel-voice.ts`) | [BIKE_CHAIN_WHEEL_SPINNING](https://freesound.org/s/441101/), cribbler, Freesound : le cliquet d'une roue qui tourne seule |

## Le garage

`garage.mp3` réunit huit bruits brefs, chacun à sa place (`GARAGE_PARTS`, `src/infra/audio/garage-voices.ts`). Tous **CC0 1.0** aussi ; `tools/audio/garage.sh` le refait.

| Bruit | Enregistrement d'origine |
|---|---|
| Le rideau qui défile, puis touche le sol | [Old elevator door](https://opengameart.org/content/old-elevator-door), OpenGameArt |
| Le vélo décroché de son support | [Mechanical sounds](https://opengameart.org/content/mechanical-sounds) (`lightclunk1`), OpenGameArt |
| Quatre pas, semelles souples | [50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects) (`footstep05`, `06`, `09`), Kenney |
| La chaussure qui se clipse à la pédale | [SmallSuitcaseLock](https://freesound.org/s/824115/), derjuli, Freesound, façonné par `tools/audio/clack.cjs` |
