# Boutique : une monnaie gagnée en roulant, un vélo et des roues à acheter

Design du 31 décembre 2026. **À relire avant le plan.** Il revient sur « Ce qu'on ne fait pas : monnaie et boutique » de
[motivation.md](../../design/motivation.md), à la demande de Tom.

## Intention

Ajouter des vélos et des roues qu'on débloque en les achetant, avec une monnaie gagnée en roulant : par les défis, les
parcours bouclés, les records sur segment et le temps roulé. Le but (lecture de Claude) : une raison de plus de rouler.

## Buts et limites

- Au moins **un vélo et une paire de roues inédits**, inspirés du réel.
- **Purement décoratif** : aucun avantage physique (principe 4 de motivation.md).
- **Aucun argent réel**, aucune revente, aucun achat expiré.
- **Ni marque ni logo réels.**
- Les gains par niveau et par défi du vestiaire restent tels quels : la boutique s'ajoute.
- Un échec serait : une monnaie qui monte sans rouler, un solde différent d'un appareil à l'autre une fois synchronisé,
  ou un achat perdu.

## Approches

| Approche | Pour | Contre |
|---|---|---|
| **Solde recalculé à partir du carnet** (retenue par Tom) | Comme les points : hors ligne, sans compte, identique partout, les sorties passées comptent | Changer le barème change les soldes |
| Porte-monnaie enregistré, crédité à chaque fin de sortie | Le passé ne bouge pas | Un stockage et une synchronisation de plus ; rien pour le passé sans reprise |
| Porte-monnaie sur le serveur | Triche plus difficile | Compte et réseau obligatoires |

## La monnaie

Nom à choisir ; « gouttes » (de sueur) est la proposition par défaut. Le code la nomme `credits`, pour que le nom à
l'écran se change sans rien casser.

**Solde = gains tirés du carnet − prix payés**, affiché à zéro s'il est négatif.

| Source | Gain | Règle |
|---|---|---|
| Temps de pédalage | 1 par minute | 180 au plus par jour ; arrondi sur le cumul du jour |
| Parcours bouclé | 100 la première fois, puis 20 | Une fois par jour et par parcours ; la première fois ne paie pas les 20 en plus |
| Record sur segment | 30 | Battre **son** meilleur temps ; le premier passage ne paie pas ; 3 au plus par sortie |
| Défi réussi | 50, 150 ou 500 | La rareté du défi, comme ses points ; les défis déjà réussis comptent |

- Une sortie au trainer simulé ne rapporte rien. La course à pied non plus.
- Les sorties déjà au carnet comptent dès la livraison, sauf les records sur segment (voir ci-dessous).
- Repère : environ 300 par semaine à trois ou quatre heures de selle.

### Les temps de segment au carnet

Le carnet ne garde pas les temps de segment : une entrée gagne un champ facultatif (segment et durée, par passage mené au
bout), relu par `checkRideEntry` sur la page et sur le serveur. Il est rempli pour tous, visiteurs compris, avec les mêmes
règles d'éligibilité que le chrono (ni groupe, ni suivi, ni roue libre imposée). Il n'y a pas de reprise des anciens temps
du serveur.

## La boutique

- **Où** : dans le vestiaire du garage, et sur l'écran « Ta tenue » (secours). Le solde y est affiché. Les pièces à vendre
  sont mêlées à leur emplacement, avec leur prix.
- **Essayer** avant d'acheter, sur le personnage, comme une pièce offerte.
- **Acheter** : un bouton, puis une confirmation. Solde insuffisant : le bouton dit ce qui manque. Une fois achetée, la
  pièce se porte et se quitte comme les autres.
- **Fin de sortie** : le récapitulatif dit ce que la sortie a rapporté, à côté des points.
- **Compte** : les achats sont gardés dans le vestiaire, avec **le prix payé** (changer un prix ne touche pas les achats
  faits). Deux appareils additionnent leurs achats. S'ils dépensent chacun hors ligne au-delà du solde commun, les deux
  pièces restent et la dette se rembourse sur les gains suivants.
- **Les autres voient** le vélo et les roues, comme le reste de la tenue ; une page d'avant la boutique dessine le matériel
  d'origine.

## Les deux premiers articles

| Article | Prix | Inspiration | Ce qu'on voit |
|---|---|---|---|
| Vélo « La Classique » | 1 500 | Vélo de course acier des années 1970-80 | Tubes fins, raccords chromés, manettes sur le cadre, jantes argent, pneus à flancs beiges, peinture rouge profond d'origine |
| Roues « Carbone profondes » | 800 | Paires d'exception actuelles | Jantes d'environ 80 mm, peu de rayons carbone larges |

- La Classique a les appuis du vélo de route (selle, cocottes, pédalier) : la position du cycliste ne change pas. Les
  couleurs de cadre, guidoline, selle et pneus du vestiaire s'y appliquent.
- Les roues vont sur le vélo de route et sur La Classique. Les porter sur le vélo de triathlon remet le vélo de route ; ce
  vélo garde ses options (roue à bâtons, roue pleine).
- Les modèles sont chargés à part, seulement quand on les porte, les essaie ou les croise.
- Ils sont itérés avec captures (skill `design-iteratif`) avant d'être montrés.

## Livraison

- Entrée de « Nouveautés » ; motivation.md, progression.md et defis.md mis à jour.
- Tests unitaires du barème, du solde, de l'achat et de la fusion ; scénario de bout en bout de la boutique (gagner,
  essayer, acheter, porter, recharger) sur les cinq appareils.

## Laissé au constructeur

Découpage en classes, forme exacte des champs gardés, place du solde et du prix à l'écran, dessin des modèles.
