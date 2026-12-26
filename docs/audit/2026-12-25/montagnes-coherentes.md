# Montagnes d'une seule matière (25 décembre 2026)

Demande : le rendu des montagnes était disparate ; le rendre cohérent et pas plus coûteux, en faisant évoluer le modèle en place. Plan : [docs/superpowers/plans](../../superpowers/plans/2026-12-25-montagnes-coherentes.md).

## Cause

Trois reliefs, chacun avec ses couleurs, ses seuils d'altitude et son éclairage : le sol proche et le relief lointain (`terrain.ts`), les massifs mesurés (`real-mountains.ts`), la chaîne inventée (`world.ts`).

## Changement

- Une règle de couleurs vue de loin (`mountain-tone.ts`) et une matière Lambert à une couleur par facette (`far-relief.ts`) pour les trois.
- Les morceaux fondent vers cette couleur entre 250 et 700 m (`FACET_FADE_M`) ; la roche des parois reste au pixel.
- Le bruit au pixel du pré (`meadowRelief`) est retiré.

## Mesures

Contre `main` (`5ddaa3f`), rendu logiciel (SwiftShader, WebGL2, 1280 × 720, sans carte graphique).

| Mesure | Avant | Après |
|---|---|---|
| Triangles, 9 vues de référence | — | identiques |
| Appels de dessin, 9 vues de référence | — | 1 de moins |
| Durée d'une image, Alpe départ (deux passages) | 550 / 467 ms | 450 / 433 ms |
| Durée d'une image, Col sommet | 483 / 383 ms | 383 / 333 ms |
| Durée d'une image, Col descente | 500 / 500 ms | 450 / 450 ms |
| Construction du monde (Node, Col, Noël, médiane de 3) | 3,65 s | 3,76 s (dans la dispersion : 3,51–3,83 contre 3,58–3,81) |
| Plus longue tranche de construction | 75–77 ms | 74–80 ms |

Les durées d'image d'un rendu logiciel disent le sens (moins de calcul au pixel), **pas** les images par seconde d'un appareil.

## Ce qui n'a rien donné

- Interpoler la couleur entre des sommets à 96 ou 250 m : des taches floues.
- Fondre aussi la roche des morceaux au loin : les bancs des falaises et les parois des lacets disparaissaient.
- Chercher le trait dans le ciel du Col dans le câble du téléphérique : c'est la Route arc-en-ciel vue par en dessous. Laissé tel quel.

## Non vérifié

- Aucune mesure sur un appareil réel (GPU intégré, Pixel 9, iPhone, iPad).
- WebGPU : les programmes se compilent sans erreur (compilation réelle, couleur `flat` comprise), mais la capture sans écran sort vide, avant comme après : l'image n'a été jugée qu'en WebGL2.

## Reste à voir

- Sur le grand versant à droite au départ de l'Alpe, l'alternance bois / pré par facette de 96 m fait des bandes en biais.
