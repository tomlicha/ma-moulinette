# Dépassements

Qui en rattrape un autre reste dans sa roue, pour l'aspiration, puis déboîte au dernier moment, le double et se rabat. Personne ne franchit la ligne centrale. Conception : [2026-12-23-depassements-doux-design.md](../superpowers/specs/2026-12-23-depassements-doux-design.md).

| Pièce | Rôle |
|---|---|
| [`passing.ts`](../../src/domain/sim/passing.ts) | Qui double qui |
| [`lane-fit.ts`](../../src/domain/sim/lane-fit.ts) | La place voulue de chacun dans la voie |
| [`lane-motion.ts`](../../src/domain/sim/lane-motion.ts) | Le mouvement vers cette place |
| [`road-pose.ts`](../../src/render/riders/road-pose.ts) | Le vélo tourné et penché vers où il va |
| [`chase-lane.ts`](../../src/render/core/chase-lane.ts) | La caméra qui suit de loin |

## Portée

- **À l'image seulement** : ni la physique, ni l'aspiration, ni le protocole ne changent. Chaque client place les coureurs qu'il voit ; deux écrans peuvent différer de quelques décimètres.
- Tous les coureurs : le joueur et les autres.

## Qui double qui

| Situation | Effet |
|---|---|
| Rapprochement de plus de 0,4 m/s | On déboîte **1 s avant de toucher la roue** (à `1,8 m + rapprochement × 1 s`, 15 m au plus). Avant, on reste dans la roue |
| Celui qu'on rejoint double déjà (trois de front) | 1,6 s avant : celui du milieu doit d'abord resserrer |
| Deux coureurs à hauteur, au même endroit en travers | Celui de derrière déboîte (à égalité, le plus grand numéro) |
| Fin | 3 m devant le doublé ; ou rattrapage abandonné. Jamais tant qu'on est à hauteur et qu'on le rattrapait |

## La place en travers

| Règle | Valeur (depuis l'axe, négatif à droite) |
|---|---|
| Personne à doubler | −1,6 m (les autres : ±0,64 m selon leur numéro) |
| Doubler | 1,1 m à gauche de celui qu'on double |
| Ligne centrale | jamais à gauche de −0,4 m, qu'il y ait quelqu'un en face ou non |
| Bord droit | jamais à droite de −2,9 m |
| Faute de place | les doublés serrent à droite, puis tout le monde se resserre ; on ne se superpose que voie pleine |

La vitesse de chacun reste la sienne : faute de place on se serre, on ne freine pas.

## Le mouvement

- Courbe en S, sans à-coup : trois quarts du déport en 1 s, fini vers 1,6 s, 1,5 m/s au plus.
- S'écarter est immédiat ; se rabattre attend 0,8 s que la demande tienne : pas de va-et-vient.
- Le vélo s'oriente vers où il va (12° au plus) et se penche (6° au plus) ; à pied, on s'oriente sans se pencher.
- La caméra suit la moitié du déport, avec retard.

## Même route

Deux coureurs se voient si leurs caps concordent à 70° près, et si, selon le cap moyen (la corde d'un virage), leurs axes sont à moins de 3 m en travers. Le sens contraire, les branches d'un lacet, les routes qui croisent et les ponts sont ignorés.

## Tests

Unitaires à côté de chaque pièce ; scénario e2e `passing` (le joueur double un coureur arrêté, avec quelqu'un en face, puis un peloton), qui lit `data-lane` sur le canevas.
