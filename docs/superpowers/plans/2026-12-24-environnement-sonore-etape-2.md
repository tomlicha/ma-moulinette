# Environnement sonore, étape 2 : ville, forêt, eau

Conception : [« Les lieux »](../specs/2026-12-24-environnement-sonore-design.md). S'appuie sur l'étape 1.

- [x] Quatre enregistrements CC0, découpés et mis au même niveau (`tools/audio/places.sh`, `src/assets/sounds/`)
- [x] `domain/sound/places.ts` : ce qu'on entend selon ce qui entoure le joueur
- [x] `infra/audio/seamless.ts`, `place-voices.ts`, `place-recordings.ts` : boucle sans raccord, chargement à la demande
- [x] `render/world/surroundings.ts` et `RideView.onSurroundings` : forêt, ville, eau, neige, comme à l'image
- [x] Branchement (`Soundscape`, `sound-kit.ts`), sons hors de la réserve hors ligne
- [x] Aperçu (`tools/audio/preview.cjs … lieux`), scénario `son` à Montréal, nouveauté
