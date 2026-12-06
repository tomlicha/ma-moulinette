# La foulée du coureur

## Intention

Le coureur du monde virtuel doit courir d'une foulée élancée et naturelle, inspirée de la course réelle. Aujourd'hui il court « assis », pousse peu derrière lui et garde la même foulée de 1,91 m à toute vitesse (juste à 9,9 km/h pour 172 pas/min, trop courte au-delà : les pieds glissent).

## Approches

- **A. Retoucher la foulée unique** : rapide, mais le glissement reste.
- **B. Une foulée qui suit la vitesse** : les retouches de A, et une foulée qui s'ouvre avec l'allure. **Retenue** (5 décembre 2026).

## Ce qui change

| | Footing (vers 9 km/h) | Allure rapide (vers 18 km/h) |
|---|---|---|
| Genou au milieu de l'appui (aujourd'hui 55°) | environ 42° | environ 42° |
| Cuisse arrière au décollage, par rapport au buste (aujourd'hui 2°) | au moins 10° | environ 20° |
| Talon qui remonte derrière | à mi-mollet | près de la fesse (genou plié à 120° ou plus) |
| Genou qui monte devant | modéré | haut |
| Bras | coudes vers 90°, balancier calme | balancier ample, surtout vers l'arrière |
| Buste | droit, légèrement penché depuis les chevilles | un peu plus penché |
| Temps en l'air | court | long |

Ces angles sont des repères d'usage, peu sourcés : les 45° d'appui viennent de Souza 2016 (https://pmc.ncbi.nlm.nih.gov/articles/PMC4714754). Le jugement final se fait à l'œil, sur des vues de profil.

- Entre les deux allures, la foulée passe de l'une à l'autre sans saut ; en dehors, elle reste à la plus proche.
- **Les pieds au sol ne glissent pas** : la longueur de foulée à l'écran correspond à la vitesse et à la cadence mesurées, à 10 % près entre 9 et 18 km/h à cadence usuelle. La part du cycle passée au sol se raccourcit quand la foulée s'allonge, car la jambe ne peut pas couvrir plus que sa portée.

- **Le pied suit le tibia** quand le talon remonte : en l'air, la cheville garde un angle de vrai pied (de la pointe tendue au décollage à l'équerre à la pose), les orteils ne se replient jamais contre le tibia.

## Le haut du corps

Retour du 5 décembre 2026 : la course ne paraissait pas naturelle, épaules et buste figés, bras collés au tronc. En course seulement :

| | Footing | Allure rapide |
|---|---|---|
| Rotation des épaules, de part et d'autre (à l'opposé du bassin) | 11° | 15° |
| Bascule de la ligne des épaules | 4° | 5° |
| Épaule qui avance avec son bras, de part et d'autre | 2,2 cm | 3 cm |
| Épaules qui s'affaissent à l'appui et remontent en l'air | ± 0,9 cm | ± 1 cm |
| Buste qui se penche à la fin de l'appui | ± 1,8° | ± 2,2° |
| Bras écartés du tronc (plus encore en partant derrière) | 12° | 13° |

La main rentre un peu en passant devant, sans croiser ; la tête reste droite. Le déplacement des épaules sur le buste se lit par `shoulderShift` et s'applique aux os des bras dans `runner.ts`, en fondu avec la course.

## L'avant-bras

Le coureur affiche un avant-bras raccourci de 10 % (main rapprochée du coude, à l'écran seulement) : plié, il paraissait long. Le modèle, le cycliste et le garage ne changent pas.

## Ce qui ne change pas

Marche et arrêt (haut du corps compris), cycliste, garage, modèle `runner.glb` et sa pose de liaison.

## Contraintes

- `run-pose.ts` reste sans three.js et testable seul ; poses précalculées partagées entre coureurs.
- Les os gardent leurs longueurs ; aucun pied sous le sol ni saut de pose, y compris quand la vitesse varie.

## Vérification

Tests de `run-pose` (angles ci-dessus, foulée qui s'allonge, glissement), images de profil avant et après à plusieurs vitesses, scénario e2e de la course sur les cinq profils (par la CI). Une entrée de nouveauté `improved`.

## Laissé à l'implémentation

Valeurs exactes des deux allures, forme de la trajectoire du pied, nombre d'allures intermédiaires précalculées.
