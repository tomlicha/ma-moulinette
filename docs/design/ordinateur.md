# L'ordinateur du garage : « le trajet »

Conception du 23 décembre 2026, design validé par Tom. Plan : [`docs/superpowers/plans/2026-12-23-ordinateur-le-trajet.md`](../superpowers/plans/2026-12-23-ordinateur-le-trajet.md).

## Pourquoi

L'ordinateur n'est pas assez intuitif. Aujourd'hui, connecté, son panneau s'ouvre presque vide : les services sont repliés derrière le nom du coureur, puis mélangés à « Changer de nom » et « Mes données », sans dire à quoi ils servent.

## Ce qu'on veut

En touchant l'ordinateur, le cycliste voit d'un coup d'œil **d'où viennent ses séances, où elles repartent**, ce qui est relié et comment relier le reste.

- **Hors périmètre** : les fenêtres de chaque service (connexion, synchronisation, déconnexion), inchangées ; le menu du compte des autres écrans et de l'ancien menu ; l'enveloppe des nouveautés ; les synchronisations.
- **À éviter** : un schéma joli qui cache le geste « relier » ; un écran qui défile sur téléphone couché ; un lancement plus lourd.

## Dans le garage

Ajouté à la demande de Tom : le trajet s'affiche **sur l'ordinateur 3D**, pas sur un faux écran posé par-dessus.

1. On touche l'ordinateur : le personnage va au bureau, comme aujourd'hui.
2. Pendant ce temps, la caméra s'approche de l'écran jusqu'à ce qu'il remplisse presque la vue, avec son cadre, son pied et un bout du bureau. Même principe que les cadrages de la penderie, du vélo et de la vitrine (`setFocus`).
3. La caméra arrivée, le trajet apparaît sur l'écran, net et touchable.
4. On ferme : le trajet s'efface, la caméra recule.

Choix proposés, à corriger au besoin :

- L'écran 3D, presque carré aujourd'hui (56 × 44 cm), **passe au format large** (environ 16:10) pour que les deux colonnes y tiennent.
- Le garage autour n'est pas assombri.
- Sur téléphone, à la fin du zoom, le trajet va **bord à bord**.
- **Animations réduites ou appareil trop lent** : on passe directement à la vue rapprochée.
- Le personnage ne doit masquer l'écran ni pendant l'approche ni à l'arrivée (à vérifier à l'image).
- **De loin**, le petit écran montre le trajet en miniature, sans texte : pastilles des services et traits verts pour les reliés.

## Ce qu'on voit

Captures d'un prototype jetable : le vrai garage 3D, avec l'écran élargi et le cadrage rapproché, et le trajet posé en HTML par-dessus.

![De loin](captures/ordinateur/1-garage.jpg)
![Pendant l'approche](captures/ordinateur/2-approche.jpg)
![Sur l'ordinateur](captures/ordinateur/3-ordinateur.jpg)
![Sans compte](captures/ordinateur/4-sans-compte.jpg)
![Téléphone couché](captures/ordinateur/5-telephone.jpg)

- **En haut** : « Où vont tes données », la pastille du nom (avec l'état de la route : point vert, « en ligne ») et la croix.
- **Cartes** : logo dans une tuile, nom, ce qu'il apporte. Reliée : blanche, bord vert, coche. Pas reliée : en retrait, bouton « Relier » en contour.
- **Au centre** : la roue de la Moulinette et le nombre de services reliés (« Relie ton carnet d'entraînement » si aucun carnet ne l'est). Une pointe verte dit le sens.
- **En bas** : « Changer de nom », « Mes données », « Dernière sortie · date, durée » s’il y en a une de sauvegardée (même sans les comptes), « Compatible with Strava » ; sans compte, la ligne légale actuelle reste sous le bouton Strava (précisé au plan).
- **Sans compte** : au centre, « Commence par Strava » et le bouton officiel.
- Pendant le zoom, les boutons et étiquettes du garage s'effacent, et la pastille des nouveautés posée sur le bureau est masquée.

| Service | « Tes séances arrivent de… » | « …et repartent vers » |
|---|---|---|
| intervals.icu | 14 prochains jours | tes sorties et séances |
| Nolio | 14 prochains jours | tes sorties et séances |
| TrainingPeaks | séances, résultat renvoyé | |
| Final Surge | séances, résultat renvoyé | |
| Strava | | tes sorties |
| Garmin | | séances sur ta montre |

## Comportement

- **Toute la carte se touche** et ouvre la fenêtre actuelle du service, reliée (la gérer) ou non (la relier).
- **Relié** : bord vert, coche, et un trait vers le centre. intervals.icu et Nolio s'allument des deux côtés (une seule connexion). Sur téléphone, les traits et « Relier » restent, en plus serré.
- **Une connexion ou une déconnexion** met l'écran à jour sans le fermer.
- Fermeture par la croix, Échap ou un toucher hors de l'écran ; le focus revient à l'ordinateur (comme les autres panneaux).

## Les autres états

Ces choix sont les miens, à corriger au besoin.

- **Sans compte** : le bouton officiel « Connect with Strava » au centre, avec « Sans compte : seul, export FIT » et la ligne légale ; les autres cartes en grisé, « après Strava », sans action. La connexion de développement reste quand le serveur la propose.
- **État pas encore connu** : le dernier état connu ; sinon la carte avec le nom seul, sans « Relier ». Resté sans réponse : « Relier » (la fenêtre du service dira ce qui ne va pas).
- **Service sans clés sur le serveur** et non relié : sa carte n'apparaît pas.
- **Serveur de comptes indisponible** : « Comptes indisponibles pour l'instant ».

## Précisé à la réalisation

- L'écran 3D mesure 70 × 44 cm ; de près, il occupe 80 % de la largeur ou 78 % de la hauteur.
- L'écran de la page se pose sur cette dalle, à la taille logique 1000 × 606 mise à l'échelle. Sous 0,9 (téléphone, petite fenêtre), les cibles passeraient sous 44 px : il s'affiche en plein.
- Pendant l'approche, toucher la vue ne ferme rien (l'écran n'est pas encore là) ; Échap ferme.
- Sans scène 3D (indisponible ou pas encore chargée), l'écran s'ouvre tout de suite, au centre.
- La ligne légale reste sous le bouton Strava ; ses deux liens sont côte à côte, chacun une cible de 44 px.

## Le coin bureau

Ajouté à la demande de Tom, puis validé sur captures (`src/render/garage/garage-desk.ts`).

- Plateau arrondi sur deux tréteaux d'acier ; caisson à trois tiroirs sur roulettes, de la couleur de la penderie.
- Écran fin aux coins arrondis, repère orange au menton, pied d'aluminium ; il est monté de 3 cm pour laisser voir son pied.
- Sous-main, clavier à touches (une orange), souris, tasse, enveloppe des nouveautés avec son rabat et son timbre.
- Tabouret, tapis, et une roue de secours au mur de droite.
- Une lampe de bureau a été essayée puis retirée : de près, le bord de la vue la coupait ; à sa droite, l'écran la cachait.
- Rien à hauteur de buste là où le personnage se tient, et rien devant la dalle vue de près (`garage-desk.test.ts`).

## Approches envisagées

- **A. Le trajet** (retenue par Tom) : montre à quoi sert chaque service ; intervals.icu et Nolio y figurent deux fois.
- **B. La question** (« Où prépares-tu tes séances ? ») : le plus simple la première fois, mais demande un second écran pour vérifier ou changer.
- **C. Sans ordinateur** (relier au moment du besoin) : rien à chercher, mais aucune vue d'ensemble, et le plus gros chantier.

## Contraintes

- Le budget du lancement est presque plein (167 Kio, `tools/ci/bundle-budget.mjs`) : le nouvel écran se charge à la demande.
- Scène animée (`.claude/skills/scenes-animees`) : rien ne se dessine au repos, rien n'est créé au moment du toucher, le petit écran n'est repeint que quand un état change, pas d'animation en rendu logiciel. Mesurer avant et après (`docs/performance.md`).
- Une Vue affiche et signale des intentions (`CLAUDE.md`) ; les états viennent de `IntegrationStatuses`, les fenêtres des évènements `mm:<service>-open`.
- Les scénarios `account`, `garmin`, `integrations`, `intervals`, `nolio`, `garage` et `openComputer` (`tools/e2e/lib.cjs`) suivent le nouvel écran, sur les cinq profils.
- Une entrée de nouveauté (`src/domain/whatsnew/catalog/`, `improved`).
- `docs/design/accueil-garage.md` : l'ordinateur n'ouvre plus un panneau latéral, la caméra s'en approche.

## Laissé à la réalisation

Le découpage en classes, le dessin des traits, la durée et la courbe du zoom, les animations et le titre exact des bulles d'aide.
