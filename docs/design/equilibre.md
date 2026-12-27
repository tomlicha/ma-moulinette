# Équilibre gauche / droite

Avec un capteur de puissance branché **en plus** du home trainer, la sortie affiche la part de chaque jambe (donnée
« G / D » du HUD), en sortie libre comme en séance. La sortie reste menée par la puissance du trainer.

## Calcul (`domain/balance`)

| Capteur | Calcul | Fenêtre |
|---|---|---|
| Deux côtés (le capteur envoie l'équilibre, Cycling Power bit 0) | sa valeur, pesée par la puissance | 10 s |
| Jambe gauche seule | (puissance affichée ÷ 2 × 0,975) ÷ puissance du trainer | 30 s |
| Jambe droite seule | le reste de ce que voit le trainer | 30 s |
| Étoile de pédalier sans équilibre | rien : il mesure déjà les deux jambes, comme le trainer | |

- `÷ 2` : un capteur d'un seul côté affiche le double de sa jambe.
- `0,975` : la chaîne perd un peu de puissance avant le trainer. C'est une valeur fixe, **non calibrée** : avec les erreurs
  propres aux deux appareils, la valeur d'un capteur d'un seul côté peut être décalée de 1 à 3 points, à peu près
  constants. Les évolutions sont plus fiables que la valeur absolue.
- Rien n'est affiché en roue libre, sans mesure récente, ou hors de 20 à 80 % (côté mal réglé).
- **Le côté n'est jamais deviné.** Un capteur qui envoie l'équilibre mesure les deux jambes. Sinon l'application demande
  « jambe gauche, jambe droite ou les deux ? » (fenêtre du garage et carte sur la route) et n'affiche rien avant la
  réponse : des pédales doubles peuvent se dire « pédale gauche » (Sensor Location 0x2A5D), ce qui donnerait un faux
  50/50. La réponse est gardée avec ce capteur, pas avec un autre ; le coureur peut la changer au garage.
- « Les deux » sans équilibre envoyé, ou une étoile de pédalier : rien à afficher, et la fenêtre le dit.

## Étalonnage

Le zéro du capteur (Cycling Power Control Point, `0x0C`), comme sur un compteur : pieds hors des pédales, manivelle du
capteur en bas. Proposé sur la route avant de pédaler (après la question du côté), et au garage. Il corrige le zéro du capteur, **pas** son écart avec
le trainer. Le spindown du trainer reste dans l'application de son fabricant.

Le calibrage à une jambe (qui mesurerait cet écart) a été écarté : trop pénible à l'usage.

## Non vérifié sur matériel

Tout est essayé avec des capteurs simulés et des trames écrites à la main. À confirmer : la réponse au zéro de vrais
capteurs, le sens de l'équilibre quand le capteur annonce une référence « inconnue » (lu comme la gauche), et la valeur
de Sensor Location pour une étoile de pédalier.
