# La barre de niveau pendant la sortie

Conception du 23 décembre 2026, approuvée par Tom. Complète la [progression](../../design/progression.md) et le [HUD](../../design/hud.md) ; ces deux fichiers seront mis à jour avec le code.

## L'intention

Le niveau ne se voit aujourd'hui qu'à l'accueil et à la fin d'une sortie. Tom veut le voir avancer **en roulant**, et fêter chaque passage sur le moment : feu d'artifice et confettis, le niveau atteint, et les objets qu'il débloque.

## Objectifs

- Une barre du niveau en haut du bloc central du HUD (celui de la puissance), à vélo, en sortie libre comme en séance : niveau actuel, part faite, niveau suivant, points qui manquent.
- Un passage de niveau se voit en moins de 5 secondes environ.
- La fête : la barre se remplit, puis environ 6 secondes de feu d'artifice et de confettis, « Niveau n » et les trois pièces de ce niveau, « à choisir à l'arrivée ».

## Hors du champ

- Choisir la pièce en route : le choix reste à l'arrivée et sur la Progression, comme aujourd'hui.
- Le barème, la courbe des niveaux, les règles du vestiaire : inchangés.
- Le bandeau « Défi découvert » et la découverte de fin de sortie : inchangés.
- Du son.

## À ne pas faire

- Rien à toucher, et les chiffres du HUD restent lisibles pendant la fête.
- Pas de saccade de la vue 3D, surtout sur téléphone : la fête y est allégée, et rien n'est dessiné quand elle est finie.
- Ne pas écrire ni envoyer le carnet plus souvent qu'aujourd'hui.
- Ne pas fêter deux fois le même niveau, ni un niveau que la sortie en cours n'a pas fait passer (sorties reçues du compte en route).
- Ne rien dévoiler d'un défi jugé à la fin de la sortie (`atEnd`) : ses points ne comptent pas en route.

## Approches

| Approche | Ce qu'elle vaut | |
|---|---|---|
| Recalculer toutes les 5 s environ à partir de la sortie tenue en mémoire | la fête arrive au passage ; il faut garder le calcul léger (les sorties d'avant ne changent pas en route) | **retenue** |
| Se brancher sur l'écriture au carnet, toutes les 30 s | plus simple, mais la fête arrive jusqu'à 30 s en retard | écartée |

## Cas particuliers

| Cas | Ce qu'on voit |
|---|---|
| Course à pied | pas de barre (elle ne rapporte pas de points) |
| Trainer simulé | la barre, immobile |
| Deux niveaux d'un coup | deux fêtes l'une après l'autre |
| Réglage « réduire les animations » | la carte du niveau, sans particules ni mouvement |
| Sortie arrêtée pendant la fête | la fête disparaît |
| Défi réussi au même moment | son bandeau et la fête ne se recouvrent pas |

## Laissé à la réalisation

Le dessin exact de la barre et de la carte, la façon de dessiner les particules, l'ajustement des panneaux placés sous le bloc central (message de séance, carrefour, bandeau de défi), et la version téléphone. Contraintes du dépôt : couches et classes de [CLAUDE.md](../../../CLAUDE.md), entrée dans Nouveautés, scénario de bout en bout sur les cinq appareils.
