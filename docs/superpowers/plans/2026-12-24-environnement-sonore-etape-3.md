# Environnement sonore, étape 3 : le garage

Conception : [« Le garage »](../specs/2026-12-24-environnement-sonore-design.md). S'appuie sur les étapes 1 et 2.

- [x] Sept bruits CC0 dans un seul fichier (`tools/audio/garage.sh`, `src/assets/sounds/garage.mp3`)
- [x] `domain/sound/garage-mix.ts` : ce qui fait du bruit dans une image du garage
- [x] `GarageRider.footfall`, `GarageView.heard`, `RideView.surroundingsAt` : le pied posé, la porte, l'endroit derrière elle
- [x] `app/garage-scape.ts` : le dehors qui entre, s'efface au calme, et passe le relais à la sortie
- [x] `infra/audio/garage-voices.ts` et le branchement (`sound-kit.ts`, `garage-kit.ts`)
- [x] L'interrupteur au garage, le même que celui du menu
- [x] Aperçu (`tools/audio/preview.cjs … garage`), scénario `son`, nouveauté
