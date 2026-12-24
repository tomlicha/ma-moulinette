# Le garage sur l'Atlantide : la trace GPS dans le fichier d'activité

23 décembre 2026. Taille : petit changement. Validé par Tom.

## Intention

Le garage a une vraie place sur Terre, sur l'Atlantide, en plein océan, et le fichier FIT suit la position du cycliste à partir de là, pour qu'une sortie ait sa carte chez Strava et les autres services.

- **But** : chaque seconde enregistrée porte une latitude et une longitude, à vélo comme à pied.
- **Hors sujet** : dessiner une île sur la carte ; une carte dans l'application ; un réglage pour couper la trace.
- **Raté si** : Strava perd le dénivelé, ou la trace saute sans que le cycliste ait été déplacé dans le jeu.

## Façons de faire envisagées

| | Façon | Gain | Coût |
|---|---|---|---|
| A | **Tout le monde du jeu ancré sur l'Atlantide** | trace continue, une seule règle | l'Alpe d'Huez, Montréal et Tremblant apparaissent dans l'océan, parfois tournés d'un quart de tour |
| B | Les vraies routes à leurs vraies coordonnées | elles tombent au bon endroit sur la carte | la trace saute de milliers de km dès qu'on passe d'un monde à l'autre |

**Retenu : A.**

## Règles

- **Place** : le point (0, 0) du monde (le village, départ du garage) est à 34°05′ N, 30°15′ O, sur le mont sous-marin Atlantis, au sud des Açores.
- **Échelle** : 1 m du jeu = 1 m sur le globe ; x vers l'est, z vers le sud.
- **Trajet déplacé** (départ d'un groupe) : la trace saute avec le cycliste ; la distance et le dénivelé du fichier ne changent pas.

## Vérifié avant le code

Un fichier d'essai (boucle du Col des Érables, appareil « development », sans baromètre déclaré) envoyé sur Strava par Tom : le dénivelé affiché est d'environ 372 m, celui du fichier.

## Contraintes

- `public/confidentialite.html` annonce déjà un « tracé sur le parcours virtuel » : rien à changer.
- Une entrée dans les Nouveautés, et un contrôle de la trace dans un scénario sur les cinq profils (`CLAUDE.md`).

## Laissé à l'implémentation

Où vit la projection, comment la position va du trajet à l'enregistreur.
