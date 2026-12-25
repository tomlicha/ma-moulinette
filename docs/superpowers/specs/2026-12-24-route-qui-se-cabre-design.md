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

- Devant la caméra, la route dessinée gagne `2 × pente annoncée` de pente en plus : elle s'établit de 7 à 60 m de
  profondeur, reste droite jusqu'à 200 m, s'efface à 300 m. Pente plafonnée à 12 %.
- La pente lue va de 50 m derrière à 200 m devant le cycliste, et la pente ajoutée ne change pas de plus de 1,2 point
  par seconde.
- Retour de Tom (25 décembre) : la première version (rampe de 7 à 95 m puis plat, hauteur qui suivait la pente sous les
  roues) faisait onduler la route sous le coureur. La rampe courte dessinait une bosse, et un creux en descente ; la
  hauteur pompait jusqu'à 3 m/s sur les parcours vallonnés.
- Tous les matériaux à nœuds passent par la même projection ; la hauteur est portée par la caméra, donc les ombres, le
  garage et les portraits ne sont pas déformés.
- Les noms des coureurs et la recherche du meneur suivent la même déformation.
- Nulle dans les cabines et à leur approche, et pendant le départ du garage.

## Limites connues

- La découpe par le champ de vision ignore la déformation : un objet juste hors champ pourrait manquer au bord.
- Le terrain lointain à grandes mailles se déforme par ses sommets : à surveiller parcours par parcours.
- La neige, au ras de la caméra, n'est pas déformée.
