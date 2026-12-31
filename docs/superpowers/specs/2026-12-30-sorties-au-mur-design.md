# Les sorties au mur du garage

30 décembre 2026. Taille : projet, en quatre lots. Direction choisie par Tom sur [maquettes](https://claude.ai/artifact/6Dz4dTZKDHnrEDangS1qtP), page « Le mur de droite ». Remplace, au garage, le panneau « Avec les amis » du [calendrier](2026-12-23-calendrier-design.md) ; complète [le garage et son menu](2026-12-25-garage-et-menu-design.md).

![Au repos, face au mur, ta sortie, proposer](../../design/captures/sorties-au-mur/maquettes.jpg)

## Intention

Tom veut une meilleure façon de gérer les sorties de groupe : **des affiches, épurées, depuis le garage**. On voit qu'il y a des sorties sans rien ouvrir, on en choisit une d'un toucher, et celle qu'on organise devient une affiche à partager.

**Ce qui coince aujourd'hui** : les sorties sont réparties entre deux panneaux et deux formulaires ; un seul rendez-vous remplit presque l'écran ; on n'en voit aucun avant d'avoir ouvert la porte.

**Raté si** : une chose qu'on peut faire aujourd'hui devient impossible ; on ne comprend pas quoi toucher au mur ; le garage met plus de temps à s'afficher ou rame sur téléphone.

**Hors sujet** : la salle d'attente, le déroulé de la sortie, l'écran Séances, l'ancien menu.

## Façons de faire envisagées

| | Façon | Ce qu'on échange |
|---|---|---|
| A | Des écrans plein cadre, une affiche à la fois ou en galerie | l'affiche est grande ; on quitte le garage |
| B | Le panneau de droite, les affiches côte à côte | peu à construire ; le panneau blanc cache la moitié du garage |
| **C** | **Les affiches accrochées au mur de droite, la caméra s'y tourne** | le garage reste à l'écran ; le mur est petit, et il faut un cadrage de plus |

**Retenu : C** (Tom, 30 décembre).

## Au repos

- Jusqu'à trois affiches sont accrochées au mur de droite, les prochaines sorties d'abord. On les voit en biais : on reconnaît le paysage, pas le texte.
- Les toucher mène au mur, comme « Amis ».
- Sans aucune sortie (compte connecté), l'affiche « + Proposer une sortie » prend la première place et se voit dès le repos ; la toucher mène au mur. Demande de Tom, 31 décembre : avant, le mur restait nu.
- Les affiches laissent un espace avec le coin du fond. Seule, « + » glisse au milieu du mur quand on se tourne vers lui ; au repos elle reste près du coin, où le bouton du son ne la cache pas (demande de Tom, 31 décembre).
- La porte garde son enseigne et les noms des amis. Le menu peut couvrir le haut des affiches.
- Sur le montant droit de la porte, « Qui est en ligne » ouvre « Rouler avec d'autres » (31 décembre : le titre du mur ne se trouvait pas).

## Face au mur

« Amis » (menu), la porte, l'enseigne et les affiches y mènent. La caméra se tourne vers le mur ; la barre du bas et le menu s'effacent ; le bureau se cache le temps de la vue. La croix et Échap ramènent au garage, et le focus revient d'où l'on venait.

- **En haut à gauche** : « Sorties · 3 amis en ligne ». Le toucher ouvre « Tous les coureurs » (le panneau « Rouler avec d'autres », inchangé).
- **Au mur** : trois sorties et l'affiche « Proposer une sortie », toujours à droite. Au-delà de trois, des flèches ‹ › et un glissé du doigt font défiler les sorties.
- **Quelles sorties** : toutes celles que montre aujourd'hui « Rendez-vous », par heure de départ. L'enseigne ouvre le mur sur la sienne.
- **Une affiche est toujours choisie** (cerclée d'orange) : celle de l'enseigne, sinon la première.

## La barre du bas : l'affiche choisie

À gauche, le titre, puis qui organise (« Par Léa », « Par toi »), parcours, durée et inscrits. À droite, les gestes de cette sortie, le principal en orange :

| La sortie | Gestes |
|---|---|
| Salle ouverte | **Entrer** · départ dans mm:ss |
| D'un autre, pas inscrit | **J'y serai** ; **Non merci** s'il y a une invitation |
| D'un autre, inscrit | Je n'y serai plus |
| La mienne | **Télécharger l'affiche**, Inviter, Annuler (en deux touchers) |
| Annulée | rien ; l'affiche porte « Annulée » |

- « Ajouter à mon agenda » : une icône dans la barre, sur toute sortie non annulée.
- « Inviter » reste possible aussi sur une sortie ouverte à tous où l'on est inscrit.
- « Entrer » sans home trainer : la barre dit pourquoi, et propose « Brancher ».
- **Inviter** montre tous mes amis (`/api/friends`), pas seulement ceux en ligne : « Inviter », « Invitation envoyée » ou « Y sera déjà ».
- **Un nom à la porte** met l'ami dans la barre : « Rejoindre » s'il roule, « Inviter » sinon. C'est ce que faisaient les vignettes du panneau.
- **Sans compte ou sans nom** : pas d'affiche ; la barre dit quoi faire. **Aucune sortie** : seule « Proposer une sortie ».

## Proposer

La barre devient quatre cases, **Quand · Quoi · Où · Avec**, et le bouton « Afficher ». L'affiche se dessine à la place de « Proposer » à mesure qu'on choisit. Les cases partent du choix de l'accueil, dans une heure environ, « Tout le monde », comme le formulaire d'aujourd'hui, avec les mêmes limites.

Précisé à la construction du lot 2 :

- « Quand » est un choix du jour (« Aujourd’hui », « Demain », « Sam. 2 »…) et une heure.
- La phrase d'aide du formulaire est en haut du mur ; une erreur la remplace.
- « Retour » et Échap ramènent à la barre des sorties ; Échap une seconde fois quitte le mur.
- « Inviter » une sortie : la barre devient la rangée de tous mes amis, avec l'état de chacun.
- « Inviter » un ami vu à la porte : on choisit l'affiche, ou on en propose une ; il est alors invité dans la foulée.

## L'affiche

- **La montagne est la séance** : la hauteur suit l'intensité, la largeur la durée. Un 2 × 20 fait deux sommets ; un bloc court n'est qu'une épaule. Les séances très hachées sont regroupées.
- **Balade libre** : le relief réel du parcours.
- Les teintes sont celles du parcours, comme son affiche au mur du fond.
- Sous le dessin : le titre, puis le jour et l'heure. En haut à gauche, s'il y a lieu : « Départ 5:42 », « Marc t'invite », « Ta sortie ».

## Télécharger l'affiche

Sur mes sorties seulement. Une image de 1080 × 1440, dessinée par la page, sans serveur : le paysage, le titre, le jour, l'heure, le parcours, la durée, « Organisée par » mon nom, « ma moulinette ». Sur téléphone, la feuille de partage ; sinon, un fichier téléchargé.

Précisé à la construction du lot 3 :

- L'image dit la date entière (« Samedi 2 janvier »), jamais « Demain », et ne porte pas de pastille.
- Salle ouverte, « Entrer » ou « Brancher » garde l'orange ; l'affiche passe en icône à côté de l'agenda.
- La feuille de partage refusée par le navigateur : le fichier est téléchargé à la place.
- Dans l'application iPhone et iPad, sans feuille de partage de fichier, la barre le dit : un lien n'y télécharge rien.

## Partir tout de suite (lot 4)

« Quand » offre aussi « Dans 5 min » et « Dans 10 min ». Confirmé par Tom le 31 décembre : ces sorties sont des rendez-vous comme les autres (affiche, invitations, enseigne), en abaissant côté serveur le délai minimum de 30 minutes. Les séances créées dans « Rouler avec d'autres » continuent d'exister ; elles ne sont pas au mur.

Précisé à la construction du lot 4 :

- Un seul délai minimum, 5 minutes, pour tous les rendez-vous : une heure tapée à la main aussi, au mur comme au panneau.
- L'heure de « Dans 5 min » se compte à l'envoi, à la minute ronde : celle qui suit, ou celle d'avant si la salle n'ouvrait alors pas tout de suite. Le serveur tolère 2 minutes d'écart.
- La salle d'une telle sortie est ouverte aussitôt : la barre offre « Entrer » (ou « Brancher »).

## Ce qui ne change pas

- L'ancien menu et le garage sans 3D gardent le panneau du calendrier.
- La salle d'attente, « Rouler avec d'autres », les règles du serveur (hors lot 4).
- Les séances prévues (les miennes, à une date) restent dans le calendrier et l'écran Séances.

## Technique

- **Ce qui va au mur** (tri, choix, défilement) et **les gestes d'une sortie** : règles pures dans `domain/group/`, testées seules ; `eventActions` sert de base.
- **Le profil de la séance** : règle pure (paliers → relief), à côté de `posterProfile`.
- **Dessin** : une seule fonction peint l'affiche, pour le mur et pour l'image téléchargée.
- **Scène** : les affiches et le cadrage « mur » dans `render/garage/` ; seules les trois affiches visibles ont une texture. Le cadrage fait tenir les quatre affiches au-dessus de la barre sur les cinq appareils.
- **Barre et titre** : une Vue dans `ui/calendar/` qui signale les gestes ; `composition/calendar-kit.ts` les envoie à `EventsBook` et `InviteFlow`.
- **Budget de lancement** : tout se charge avec le calendrier ou le garage, rien au lancement.

## Lots (une PR chacun)

1. **Le mur** : affiches au repos, vue de face, barre et ses gestes, noms à la porte.
2. **Proposer et inviter** au mur.
3. **Télécharger l'affiche.**
4. **Partir tout de suite.**

Depuis le lot 2, « Proposer une sortie » et « Inviter » se font au mur.

## Vérifications

- Tests unitaires : sorties au mur, gestes par état, profil de chaque sorte de séance.
- Scénarios `calendar` et `garage` adaptés : chaque entrée mène au mur, chaque geste agit, fermeture et focus, rien ne se chevauche, cibles de 44 px au moins. Joués par la CI sur desktop, mac, pixel9, iphone13 et ipad.
- Le partage de l'image se vérifie sur un vrai iPhone.
- Apparence en captures (skill `design-iteratif`), 844 × 390 d'abord ; `npm run budget` ; images par seconde du garage avant et après.
- Nouveautés : « Les sorties au mur » (lot 1), « Ton affiche à partager » (lot 3).

## Mes choix, à corriger

- « Tous les coureurs » passe dans le titre « Sorties ».
- Les noms à la porte reprennent « Rejoindre » et « Inviter ».
- Toutes les sorties visibles sont au mur, pas seulement celles des amis.
- Le lot 4 touche le serveur : à garder ou à retirer.

## Laissé à la construction

Tailles au pixel, mouvement de la caméra, dessin des flèches, découpage des classes.
