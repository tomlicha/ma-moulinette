# Environnement sonore, étape 1 : plan

**But :** entendre le pneu, l'air et les coureurs qui passent, avec un interrupteur et un volume.

**Architecture :** des règles pures (`domain/sound`) transforment l'état de la sortie en un mixage chiffré ; `app/soundscape.ts` décide quand on entend quelque chose ; `infra/audio` joue le mixage en Web Audio. La vue 3D dit où sont les coureurs (elle connaît leur place en travers). Tout est chargé à part du lancement.

**Spec :** [environnement sonore](../specs/2026-12-24-environnement-sonore-design.md)

## Contraintes

- Couches de `docs/architecture.md` ; budget du lancement : 167 Kio de JS, 30 de CSS, à ne pas relever.
- Un seul mixage, pensé sous une musique. Trois coureurs au plus, à moins de 25 m.
- Volume par défaut 60 %.

## Cas à ne pas rater

1. Coureur arrêté qui réapparaît ailleurs (réseau) : pas de claquement, le gain est lissé.
2. Peloton de 30 : trois voix, pas un mur de bruit.
3. Valeurs folles (vitesse `NaN`, réglage illisible) : silence ou valeur par défaut, jamais une exception.
4. Contexte audio refusé ou interrompu (appel) : la sortie continue, le son revient au geste ou au retour de la page.
5. Joueur à l'arrêt avec un coureur qui passe : on l'entend quand même.

## Tâches

- [x] **1. Le sol** : `domain/sound/ground.ts`, `groundAt(journey, distanceM, winter): Ground` (`asphalt`, `rough`, `concrete`, `cobbles`, `snowy`, `sky`, `cabin`) ; `VelodromeSite.cobbled(x, z)`. Tests sur les vrais parcours.
- [x] **2. Le mixage** : `domain/sound/ride-mix.ts`, `rideMix({ speedMs, draft, ground, onFoot }): RideMix`. Tests : muet à l'arrêt, croissant avec la vitesse, en cabine et à pied, dans une roue.
- [x] **3. Les coureurs** : `domain/sound/passers.ts`, `class Passers { update(heard): PasserVoice[] }`, trois voix stables d'un pas à l'autre. Tests : côté, portée, trois au plus, une voix ne change pas de coureur en route.
- [x] **4. Où ils sont** : `RideView.onTraffic`, calculé par `heardAround` dans `render/riders/others-model.ts`, dix fois par seconde.
- [x] **5. Réglages** : `app/sound-settings.ts` (clés `mamoulinette.sound`, `mamoulinette.soundVolume`).
- [x] **6. L'orchestration** : `app/soundscape.ts`, sur un port `SoundOutput { play(mix), hush(), setVolume(v) }`.
- [x] **7. Web Audio** : `infra/audio/noise.ts` (bruits en boucle sans raccord), `ride-voices.ts` (le graphe, aussi rendable hors ligne), `web-audio-output.ts` (déblocage, interruption, veille).
- [x] **8. L'écran et le branchement** : section « Son » du menu, `ui/ride/sound-view.ts`, `composition/sound.ts` et `sound-kit.ts`.
- [x] **9. Écoute** : rendu hors ligne d'une sortie type en WAV (`tools/audio/`), niveaux mesurés, corrections.
- [x] **10. Scénario e2e `son`**, nouveauté, documentation, contrôles, pull request.
