# La balade de groupe : rouler à plusieurs sans séance

26 décembre 2026. Taille : projet. **Approuvée par Tom le 26 décembre 2026.** Fonctions voisines : [groupe.md](../../design/groupe.md) (séance de groupe et suivi), [calendrier](2026-12-23-calendrier-design.md).
Lot **C** des trois demandés par Tom, après [A, un peloton qui vit](2026-12-26-peloton-vivant-design.md) et [B, tes jambes te placent](2026-12-26-peloton-effort-design.md).

## Intention

Aujourd'hui on roule à plusieurs soit en séance (tout le monde au même endroit, quelles que soient les jambes), soit en suivant une seule personne.
**But** : une sortie libre en groupe, où chacun a sa propre dynamique selon son effort et où le groupe tient quand même.
**Hors sujet** : la course à pied, les classements et sprints, les choix aux carrefours, la séance de groupe et le suivi (inchangés).
**Raté si** : le groupe se disperse sans retour, un échappé tracte tout le monde, l'aide efface l'effort (on revient sans pédaler plus), ou on ne sait pas qu'on est aidé.

## Décisions de Tom (26 décembre 2026)

| Question | Décision |
|---|---|
| Niveaux différents | Groupés par un élastique |
| Celui qui pousse devant | **Libre** : aucun frein, seuls ceux de derrière sont aidés |
| Lancement | Un **rendez-vous** : parcours, heure, qui peut venir, comme pour une séance de groupe |
| Vitesse | La vraie physique : « ce qui compte est le W/kg s'il y a du dénivelé, sinon surtout les watts sur le plat » |

## Ce qu'on voit

- **Créer** : là où l'on crée une séance de groupe (tout de suite ou programmé), on choisit « Balade libre » à la place d'une séance, avec une durée (30 min, 1 h, 1 h 30, 2 h), un parcours et la visibilité. Le calendrier, l'invitation, l'enseigne du garage et la salle d'attente s'en servent comme d'un rendez-vous ordinaire.
- **Partir** : à l'heure dite, tout le monde part ensemble de la ligne. Sans ERG ni séance : pente, vitesses virtuelles et capteur fonctionnent comme en sortie libre.
- **Rouler** : la position de chacun vient de ses watts, de son poids et de la pente, avec l'aspiration. Les autres sont à leur vraie place sur la route ; ni relais réglés ni places « devant, dedans, derrière ».
- **HUD** : « Balade · 4 », l'écart au gros du groupe en mètres, et « Aide +20 % » tant qu'on est aidé.
- **Arriver en retard** : on est placé avec le gros du groupe. La distance enregistrée ne compte que ce qu'on a roulé.
- **S'arrêter** : personne n'attend. En repartant, l'aide ramène.
- **Quitter** : un bouton. Lancer une séance fait aussi quitter. Une coupure de réseau garde la place 10 minutes, comme aujourd'hui.
- **Fin** : au bout de la durée choisie, le groupe se défait et chacun continue seul.

## L'élastique

- **Le gros du groupe** : la distance médiane de ceux qui pédalent (à nombre pair, la plus en arrière des deux du milieu). Un échappé, ou un coureur lâché, ne le déplace donc presque pas.
- **À deux** : c'est la distance de celui de devant. Au-delà de 150 m, il est parti : plus d'aide.
- **L'aide** multiplie tes watts dans la simulation : rien jusqu'à 30 m de retard, puis de plus en plus, jusqu'à **+50 %** à 100 m et au-delà. Sans pédaler, elle vaut donc zéro.
- **Ce qu'elle couvre** : à poids égal, +50 % compense l'écart entre 3 et 2 W/kg en côte. Qui a 2,5 face à 3 W/kg se stabilise vers 60 m. Au-delà de cet écart de niveau, on décroche quand même : c'est assumé.
- **Devant**, rien : ni frein ni bonus.
- Les watts affichés et enregistrés restent les vrais. La vitesse et la distance sont celles de l'écran, aide comprise.
- Les seuils (30 m, 100 m, +50 %) sont des points de départ, à régler sur de vraies balades.

## Limites acceptées

- **Aux carrefours, pas de choix** : le parcours (sinon le tout droit) l'emporte pour tous, pour qu'on puisse toujours se rattraper.
- Il faut un **poids à jour** dans les réglages.
- Deux écrans peuvent différer de quelques mètres sur la place d'un autre.
- Une application modifiée pourrait s'aider plus qu'il ne faut : entre amis, on l'accepte.

## Approches

1. **La vraie physique chez chacun, plus une aide calculée chez soi** (choisie). La salle ne fait que relayer. Fidèle au dénivelé et au plat ; l'aide flatte la distance de qui en profite.
2. À effort égal, vitesse égale (% de FTP sur un coureur de référence). Personne ne décroche à effort égal, mais le W/kg ne compte plus : écartée par Tom.
3. La salle simule tout le monde. Une seule vérité, mais un serveur à construire et à payer : écartée.

## Comment c'est construit

Choix proposés, à affiner dans le plan.

- Le groupe de la salle gagne un genre **balade** : pas de séance ni de coureur de référence, mais une durée. Le rendez-vous aussi (migration de la table `events`).
- Une application pas encore à jour ne doit ni voir ni casser sur une balade.
- Chaque membre annonce **sa distance parcourue depuis le départ** une fois par seconde (comme `groupZone`) : tous partent de zéro sur le même trajet, l'écart est une soustraction, juste même après un tour de boucle.
- La règle de l'élastique (médiane, aide) est un calcul pur dans `domain/group/`, testé seul.
- **Budget de lancement** : 167,8 Kio sur 168. La balade doit se charger à la demande ; si cela ne suffit pas, relever le budget reste une décision de Tom.

## Vérifié quand

- Sur des parcours plat et vallonné, des coureurs à 2, 2,5, 3 et 4 W/kg : écarts stabilisés comme ci-dessus, l'échappé ne change pas la vitesse des autres.
- Créer, rejoindre, partir, arriver en retard, quitter, sur les cinq profils (desktop, mac, pixel9, iphone13, ipad).
- Une entrée de nouveauté.
