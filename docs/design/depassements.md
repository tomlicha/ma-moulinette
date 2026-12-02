# Dépassements

Qui rattrape un autre coureur se déporte à gauche, le double, puis se rabat. Règles dans [`src/domain/sim/passing.ts`](../../src/domain/sim/passing.ts).

## Portée

- **À l'image seulement** : ni la physique, ni l'aspiration, ni le protocole ne changent. Chaque client place les coureurs qu'il voit ; deux écrans peuvent différer de quelques décimètres.
- Tous les coureurs : le joueur et les autres.

## Règles

| Situation | Placement |
|---|---|
| Personne à doubler | Voie de droite, à −1,6 m de l'axe (les autres : ±0,64 m selon leur numéro) |
| Rapprochement de plus de 0,4 m/s | Déport 2,5 s avant (entre 4 et 15 m), 1,1 m à gauche de celui qu'on double |
| Rabattement | Une fois 3 m devant ; jamais tant qu'on est à hauteur |
| Dépassements simultanés | On s'empile : à gauche de celui qui double déjà |
| Personne en face | Jusqu'à +1,2 m (on mord sur l'autre voie) |
| Quelqu'un en face (40 m, ou 4 s avant le croisement) | Pas au-delà de −0,45 m : le groupe lié se décale à droite (jusqu'à −2,9 m), puis se resserre |

La vitesse de chacun reste la sienne : faute de place on se serre, on ne freine pas.

## Même route

Deux coureurs se voient si leurs caps concordent (ou s'opposent) à 70° près, et si, selon le cap moyen (la corde d'un virage), leurs axes sont à moins de 3 m en travers. Les branches d'un lacet, les routes qui croisent et les ponts sont ainsi ignorés.

## Tests

`passing.test.ts` (règles, dont l'absence de contact) ; scénario e2e `passing` (le joueur double un coureur arrêté, avec puis sans quelqu'un en face), qui lit `data-lane` sur le canevas.
