# La sortie continue : le dire à qui pédale encore

24 décembre 2026. Taille : petite. Fonction actuelle : [recap.md](../../design/recap.md). Approuvé par Tom.

## Intention

Demande : « à la fin d'une sortie, le fait de continuer de pédaler pendant 5 secondes devrait indiquer à l'utilisateur que la sortie va continuer, y compris en sortie de groupe ».
**But** : savoir, sans toucher l'écran, qu'on est toujours enregistré et que tout fera une seule activité.
**Hors sujet** : garder le groupe ensemble après la fin de sa séance (choix de Tom : chacun en solo).
**Raté si** : le bilan disparaît sous le doigt de qui s'en sert, ou un arrêt demandé par le menu est défait.

## Façons de faire envisagées

| | Façon | Ce qu'on échange |
|---|---|---|
| A | Décompte visible dans le bilan, qui se ferme au bout de 5 s pédalées | on lit ce qui va se passer ; le bilan se ferme aussi pour qui mouline quelques secondes |
| B | Compter depuis la fin de la séance, sans décompte | plus simple ; les 4 s sous la porte comptent, le bilan disparaît avant d'être lu |
| C | Un message dans le bilan, qui reste ouvert | rien ne disparaît ; on pédale derrière un écran qui masque la route |

**Retenu : A.**

## Règles

- Bilan ouvert et la sortie roule encore derrière (séance menée au bout) : « Tu pédales encore : la sortie continue (5 s) ».
- 5 s d'affilée, comptées depuis l'apparition du bilan : il se ferme comme avec « Continuer », et « La sortie continue » passe sur la route.
- Arrêt avant la fin du décompte : le message disparaît, le bilan reste, l'envoi se fait comme avant.
- Toucher le bilan (nom, étalonnage, bouton) suspend la fermeture jusqu'au prochain arrêt.
- Après une séance de groupe : « La séance de groupe est finie : tu continues en solo », dans le bilan puis sur la route.
- Course à pied : « Tu cours encore : la course continue », puis « La course continue ».
- Sortie arrêtée à la main : pas de décompte. La règle « arrêt puis 5 s » reste ; elle affiche le même message sur la route.
- Après une reprise, 120 s sans pédaler ramènent le bilan avec toute la sortie (règle inchangée).
