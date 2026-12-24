# Dépassements doux, chacun de son côté

Conception approuvée le 2026-12-23. Elle modifie [docs/design/depassements.md](../../design/depassements.md).

## Intention

Doubler doit paraître naturel, et personne ne doit rouler sur la voie d'en face, même quand il y a du monde.

## Constat (code actuel)

- Sans personne en face, un coureur peut aller jusqu'à 1,2 m au-delà de la ligne centrale. C'était voulu ; à 16 coureurs simulés, 10 à 14 % du temps se passe de l'autre côté.
- Le déport part à pleine vitesse dès la première image (1,35 m/s), le vélo glisse en crabe (ni orientation ni inclinaison), la caméra suit le déport et tout le décor glisse, et en peloton les coureurs font des va-et-vient.

## Ce qui est voulu

1. **Personne ne franchit la ligne centrale**, qu'il y ait quelqu'un en face ou non, centre du vélo à 0,4 m au moins de l'axe.
2. **Faute de place, on se serre** ; les coureurs ne se superposent que si la voie est vraiment pleine. Chacun garde sa vraie position le long de la route.
3. **Déport au dernier moment, mais fluide** : pas d'anticipation, on reste dans la roue pour profiter de l'aspiration et on déboîte environ 1 s avant de toucher la roue de devant ; départ et arrivée sans à-coup, le vélo s'oriente et se penche légèrement. De même pour se rabattre. (Précisé par l'utilisateur le 2026-12-23, à la place de « amorcé plus tôt ».)
4. **Caméra** : elle accompagne le déport avec retard, et moins loin que le vélo.
5. **Peloton calme** : on ne bouge que pour ceux qui sont vraiment à sa hauteur, sans changer d'avis à tout bout de champ.

## Hors sujet

La physique, les vitesses, l'aspiration et le protocole ne changent pas : c'est un placement à l'image. Pas d'attente derrière celui qu'on rattrape (écarté : la position à l'écran ne serait plus la vraie).

## Approches

- **A. Se serrer (retenue)** : positions vraies ; dans une foule, deux vélos peuvent se frôler ou se superposer un instant.
- **B. Attendre derrière** : plus réaliste à l'œil, mais un coureur affiché derrière peut être en réalité à hauteur ou devant.

## Laissé au réalisateur

Raideur et durée de la courbe (de l'ordre de 1,5 à 2 s), angles d'orientation et d'inclinaison, réglage de la caméra : à régler à l'œil sur captures (skill `design-iteratif`). La piste du vélodrome, sans voie d'en face, suit la même limite (un seul comportement partout).

## Vérification

Tests unitaires des règles (ligne centrale jamais franchie, pas de superposition tant qu'il y a la place, vitesse latérale sans saut, peloton sans va-et-vient) ; scénario e2e `passing` étendu et joué par la CI sur les cinq profils ; entrée de nouveauté (l'entrée « De vrais dépassements » parle de ce comportement : nouvelle entrée `improved`).
