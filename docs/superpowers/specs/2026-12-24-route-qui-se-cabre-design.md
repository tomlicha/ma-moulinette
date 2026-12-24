# La route qui se cabre

## Intention

Les effets de pente se ressentent mal. Vue de dos, par une caméra qui suit la route, une côte ressemble à du plat : le
décor monte avec elle et seul l'horizon bouge un peu. Le cycliste doit voir la pente, sans que la caméra change de place.

## Décisions de Tom

- La caméra reste derrière : pas de vue de côté, même momentanée.
- La route se cabre en côte et plonge en descente, réglage « fort ».

## Approches

| Approche | Verdict |
|---|---|
| Regard à l'horizontale, caméra basse | Différence à peine visible sur captures |
| Relief exagéré de 1,6 à 2,6 | Aucun effet visible, et les régions réelles sont à 1 |
| Vue de profil au pied des côtes | Très lisible, écartée par Tom |
| Murets à assises horizontales, chevrons, inclinomètre | Des repères, pas une sensation ; à reprendre si besoin |
| **Déformation à la projection** | Retenue : la pente saute aux yeux, une seule fonction à brancher |

## Ce qui est fait

- Loin devant la caméra, la hauteur dessinée gagne `2,4 × pente annoncée` de pente en plus, entre 7 et 95 m de
  profondeur, puis garde cette hauteur. Pente plafonnée à 12 %. La hauteur suit sa cible en douceur.
- Tous les matériaux à nœuds passent par la même projection ; la hauteur est portée par la caméra, donc les ombres, le
  garage et les portraits ne sont pas déformés.
- Les noms des coureurs et la recherche du meneur suivent la même déformation.
- Nulle dans les cabines et à leur approche, et pendant le départ du garage.

## Limites connues

- La découpe par le champ de vision ignore la déformation : un objet juste hors champ pourrait manquer au bord.
- Le terrain lointain à grandes mailles se déforme par ses sommets : à surveiller parcours par parcours.
- La neige, au ras de la caméra, n'est pas déformée.
