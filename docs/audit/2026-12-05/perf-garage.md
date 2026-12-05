# Le garage : chargement et animations (5 décembre 2026)

Base : `main` à `0ea8bcb`. Machine : Intel UHD 630, Chrome sans fenêtre, WebGPU. Avant et après mesurés dans la même série, en alternant.

## Constats et causes

| Constat | Cause, vérifiée en la supprimant | Correctif |
|---|---|---|
| La porte qui s'ouvre fige l'image (0,13 à 1,7 s) | Cyclistes des amis créés et matières compilées à leur première apparition | Un cycliste par place, créé et compilé après la première image (`GarageView.warm`) |
| 209 appels de dessin au repos | Un maillage par boîte : 159 pour la pièce, 44 pour les tirets au sol | `mergeStatic` ; 61 appels |
| Après fusion, image plus lente (31 → 41 ms) | Sol et murs dessinés avant les meubles qui les cachent | Coque dans un groupe dessiné après ; 29 à 33 ms |
| Écriture au tableau à 20 ms de plus par image (banc sans limite) | Texture de 1 024 × 640 renvoyée au GPU à chaque image (sans le renvoi : 14 ms au 95e centile au lieu de 24 à 37) | Dessin peint une fois, découvert en étirant son plan |
| `avatar.glb` (312 Kio) exigé avant la première image | Il ne sert qu'aux amis | Demandé après |
| Tâche de 1,75 s au lancement (processeur ÷4) | Dont ~0,35 s de bissection dans `gradedProfile` | Résolution directe ; profils identiques au centimètre (instantané de test) |
| Modèles demandés une seconde après le code 3D | Demandés par le chargeur, après évaluation de three.js | `preload` dès `composition/garage.ts` : gain faible (0 à 0,4 s sur processeur lent) |

Les chiffres avant et après sont dans [docs/performance.md](../../performance.md).

## Ce qui change à l'image

Au repos : 10 pixels différents sur 1 024 000. Porte ouverte : 0,6 % des pixels, tous sur les amis, qui ne s'ombrent plus eux-mêmes.

## Essayé

- Demander les modèles depuis un petit morceau chargé à part : sans effet, il ne s'exécutait qu'après three.js.

## Non mesuré, reste à faire

- Téléphones réels (Pixel 9, iPhone, iPad) et WebKit.
- La marche et le repos sur un appareil à écran : le banc mesure sans synchronisation verticale.
- Porte : une image de 55 à 105 ms subsiste à son ouverture.
- Environ 1,4 s de tâche bloquante au chargement (processeur ÷4) : le reste du réseau routier et les vignettes de parcours de l'accueil sont encore calculés au lancement.
