# Un sol moins uni : imperfections de la route, du bas-côté et du pré

18 décembre 2026. Taille : petit changement (rendu seul).

## Intention

La route, le sable et l'herbe sont des aplats : on ne voit que des teintes à grande échelle (plaques de 100 à 300 m sur le pré, ±3 à 5 % sur le bitume). Le monde doit paraître plus réaliste **sans paraître sale** : des défauts et de la matière, un rendu net.

- **But** : de près, rien n'est d'une couleur parfaitement unie ; les repères qui défilent donnent de la vitesse.
- **Hors sujet** : textures photo à télécharger, déformation du relief, météo, arbres et bâtiments.
- **Raté si** : le bord de route fait sale, la route semble cassée, la répétition saute aux yeux, ou la fluidité baisse sur le PC Intel.

## Façons de faire envisagées

| | Façon | Pour | Contre |
|---|---|---|---|
| 1 | Textures peintes par le code au chargement, plaquées sur le monde | rien à télécharger, peu cher par pixel, formes nettes | répétition à masquer |
| 2 | Tout calculer au pixel | aucune répétition | formes difficiles, cher sur Intel |
| 3 | Objets 3D posés | relief réel au bord | lourd et scintillant sur la chaussée |

**Retenu : 1 pour les surfaces, 3 pour le bord** (choix de Tom).

## Dosage validé sur captures

La référence est le code de l'essai (branche `essai-sol-imperfections`) : ses valeurs font foi.

- **Chaussée** : grain léger, traces de roues, quelques rustines, quelques fissures fines et pâles, peinture à peine usée.
- **Bas-côté** : sable presque lisse, limite avec le bitume doucement ondulée, très peu de petits cailloux clairs.
- **Pré** : brins, touffes, trèfle, zones jaunies, un peu de terre, petites fleurs, lisière fournie le long du sable.
- **Érables** : quelques feuilles mortes sur le bas-côté.
- **Écarté par Tom** (« trop », « sale ») : grosses fissures noires, grains de sable éparpillés, taches d'huile, gravier arraché, cailloux sombres.

## Contraintes

- Aucun bruit calculé au pixel sur une grande surface : lire des textures préparées (`docs/performance.md`).
- Fluidité : mesurer avant et après avec `tools/perf` sur le PC Intel, à la régularité et non à la moyenne.
- Aucun poids ajouté au lancement.
- Cinq profils de test (`CLAUDE.md`), et une entrée de nouveauté `improved`.

## Laissé à la construction (mes choix, à corriger si besoin)

- L'essai peint ses textures d'un bloc : les peindre par étapes, comme `bakeNoise`, et les libérer avec le monde.
- Profil `low` (tactiles) : textures deux fois plus petites et moins d'objets.
- En ville, sur les trottoirs et à la montagne (roche, neige) : ni terre, ni fleurs, ni trèfle. L'essai ne le fait pas encore.
- Les carrefours n'ont que le grain ; les routes arc-en-ciel et la piste du vélodrome ne changent pas.
- Voie rapide, rue de ville, chemins de campagne et de parc : ni cailloux ni touffes ajoutés ; leur bas-côté garde sa couleur, avec le grain.
- Le code de l'essai est réécrit proprement, avec ses tests (tuiles qui se raccordent, même résultat à chaque chargement, rien de semé sur la chaussée hors feuilles).
