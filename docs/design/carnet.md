# Carnet des sorties

Référence du carnet, premier morceau de la progression ([motivation.md](motivation.md) ; calcul des points : [progression.md](progression.md)). Livré le 4 décembre 2026, **sans écran** : il garde les sorties pour que points, niveaux, records et défis puissent les compter.

## Décisions

| Date | Décision |
|---|---|
| 2026-12-04 | Le carnet est livré avant les écrans : chaque sortie roulée sans lui est perdue pour la progression. |

## Ce qui entre au carnet

- Les sorties **à vélo** sur le parcours virtuel, du départ à l'arrêt, dès **30 s de pédalage**. La course à pied aura son propre carnet.
- Elle est écrite **toutes les 30 s**, à la pause, quand la page se cache et à l'arrêt : une page fermée ne perd que la fin.
- Une seconde compte si le cycliste pédale ou roule (roue libre) ; à l'arrêt, non.
- Un saut de distance (rattrapage d'un groupe) ne donne ni distance, ni montée, ni route.
- Le dénivelé est celui qu'on pédale : ascenseurs et téléphérique exclus.
- Une sortie touchée par le **trainer simulé** est gardée mais marquée : elle ne comptera pour rien.

## Ce qu'une entrée garde

Format : [`src/domain/progress/ride-entry.ts`](../../src/domain/progress/ride-entry.ts).

| Pour | Champs |
|---|---|
| Points d'effort | `load` (une heure à la FTP = 100, comme la charge du récapitulatif), `ftpW`, `massKg` |
| Jour, plafond du jour, défis du calendrier | `day`, `startMinute` (heure du cycliste) |
| Records | `best` (5 s, 1, 5 et 20 min d'un seul tenant) |
| Montagnes, distances | `distanceM`, `climbM`, `movingS`, `pedalingS`, `workKj`, `maxSpeedKmh` |
| Parcours bouclés, tours, lieux | `courseId`, `roads` (routes parcourues de bout en bout, dans l'ordre, avec leur sens) |
| Séances | `workouts` (nom, jour prévu, menée au bout, blocs tenus) |
| Records sur segment (gouttes) | `segments` (segments menés au bout et leur temps, dans l'ordre) |
| Façon de rouler, à plusieurs | `spinS` (au-dessus de 100 tr/min), `togetherS` (groupe ou suivi) |

Ni fréquence cardiaque, ni trace seconde par seconde. Les défis qui demandent davantage (puissance constante, montée finie plus fort, abri donné à un autre) ajouteront leur champ, et ne compteront qu'à partir de là.

## Où il est gardé

- **Sur l'appareil** : une clé par sortie (`mamoulinette.ride.<id>`) et un index ([`ride-log.ts`](../../src/infra/storage/ride-log.ts)). Il se remplit sans compte.
- **Avec le compte** : `POST /api/rides`, table `user_rides` (migration 0014), à part de la synchronisation des réglages et limitée à 5 000 sorties. La version la plus récente d'une sortie gagne.
- **Autre compte sur l'appareil** : mêmes règles que les réglages. Le carnet est remplacé, sauf si l'ancien compte a été supprimé.
- **Suppression du compte** : les lignes partent avec lui.

## Code

| Couche | Rôle |
|---|---|
| `domain/progress/` | `RideTally` compte une sortie, `checkRideEntry` relit une entrée (page et serveur) |
| `app/ride-keeper.ts` | la sortie en cours : une mesure par seconde, écritures |
| `infra/` | carnet de l'appareil, client et protocole |
| `composition/ride-log.ts` | branche la sortie, la séance et le compte ; le reste est chargé à part (budget du lancement) |
