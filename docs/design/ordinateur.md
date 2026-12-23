# L'ordinateur du garage : « le trajet »

Conception du 23 décembre 2026. **À valider par Tom avant tout code.**

## Pourquoi

L'ordinateur n'est pas assez intuitif. Aujourd'hui, connecté, son panneau s'ouvre presque vide : les services sont repliés derrière le nom du coureur, puis mélangés à « Changer de nom » et « Mes données », sans dire à quoi ils servent.

## Ce qu'on veut

En touchant l'ordinateur, le cycliste voit d'un coup d'œil **d'où viennent ses séances, où elles repartent**, ce qui est relié et comment relier le reste.

- **Hors périmètre** : les fenêtres de chaque service (connexion, synchronisation, déconnexion), inchangées ; le menu du compte des autres écrans et de l'ancien menu ; l'objet 3D et son petit écran ; l'enveloppe des nouveautés ; les synchronisations.
- **À éviter** : un schéma joli qui cache le geste « relier » ; un écran qui défile sur téléphone couché ; un lancement plus lourd.

## Ce qu'on voit

![Ordinateur](captures/ordinateur/maquette-ordinateur.png)
![Téléphone couché](captures/ordinateur/maquette-telephone.png)

Un grand écran d'ordinateur centré (bord à bord sur téléphone, marges de l'encoche comprises), titré « Où vont tes données ».

| Service | « Tes séances arrivent de… » | « …et repartent vers » |
|---|---|---|
| intervals.icu | 14 prochains jours | tes sorties et séances |
| Nolio | 14 prochains jours | tes sorties et séances |
| TrainingPeaks | séances, résultat renvoyé | |
| Final Surge | séances, résultat renvoyé | |
| Strava | | tes sorties |
| Garmin | | séances sur ta montre |

Au centre, « Ma Moulinette ». En bas : le nom, l'état de la route (« La route : en ligne »), « Changer de nom », « Mes données », « Compatible with Strava ».

## Comportement

- **Toute la carte se touche** et ouvre la fenêtre actuelle du service, reliée (la gérer) ou non (la relier).
- **Relié** : bord vert, coche, et un trait vers le centre. intervals.icu et Nolio s'allument des deux côtés (une seule connexion). Sur téléphone, les traits sont remplacés par une flèche entre les colonnes, et « Relier » par « + ».
- **Une connexion ou une déconnexion** met l'écran à jour sans le fermer.
- Fermeture par la croix, Échap ou le voile ; le focus revient à l'ordinateur (comme les autres panneaux).

## Les autres états

Ces choix sont les miens, à corriger au besoin.

- **Sans compte** : le bouton officiel « Connect with Strava » au centre, avec « Sans compte : seul, export FIT » et la ligne légale ; les autres cartes en grisé, « après Strava », sans action. La connexion de développement reste quand le serveur la propose.
- **État pas encore connu** : le dernier état connu ; sinon la carte avec le nom seul, sans « Relier ». Resté sans réponse : « Relier » (la fenêtre du service dira ce qui ne va pas).
- **Service sans clés sur le serveur** et non relié : sa carte n'apparaît pas.
- **Serveur de comptes indisponible** : « Comptes indisponibles pour l'instant ».

## Approches envisagées

- **A. Le trajet** (retenue par Tom) : montre à quoi sert chaque service ; intervals.icu et Nolio y figurent deux fois.
- **B. La question** (« Où prépares-tu tes séances ? ») : le plus simple la première fois, mais demande un second écran pour vérifier ou changer.
- **C. Sans ordinateur** (relier au moment du besoin) : rien à chercher, mais aucune vue d'ensemble, et le plus gros chantier.

## Contraintes

- Le budget du lancement est presque plein (167 Kio, `tools/ci/bundle-budget.mjs`) : le nouvel écran se charge à la demande.
- Une Vue affiche et signale des intentions (`CLAUDE.md`) ; les états viennent de `IntegrationStatuses`, les fenêtres des évènements `mm:<service>-open`.
- Les scénarios `account`, `garmin`, `integrations`, `intervals`, `nolio`, `garage` et `openComputer` (`tools/e2e/lib.cjs`) suivent le nouvel écran, sur les cinq profils.
- Une entrée de nouveauté (`src/domain/whatsnew/catalog/`, `improved`).
- `docs/design/accueil-garage.md` : l'ordinateur n'ouvre plus un panneau latéral.

## Laissé à la réalisation

Le découpage en classes, le dessin des traits, les animations et le titre exact des bulles d'aide.
