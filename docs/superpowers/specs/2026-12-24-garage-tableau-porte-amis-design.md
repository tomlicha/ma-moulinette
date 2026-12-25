# Au garage : moi au tableau, les amis à la porte

24 décembre 2026. Taille : projet. Direction B choisie par Tom sur [maquettes](https://claude.ai/artifact/VPYiJfy3SbA5jAHwKRTJYt) ; le reste est à relire. Modifie le [calendrier](2026-12-23-calendrier-design.md) et le [garage](../../design/accueil-garage.md), à mettre à jour avec le code.

## Intention

Au garage, on doit voir sans rien deviner ce qu'on a à rouler aujourd'hui, qui est là et le prochain rendez-vous à plusieurs.

**Ce qui coince** (captures en 844 × 390) : le calendrier du mur fait environ 32 × 37 px et son jour se lit comme la date ; le tableau et « Rouler » disent « Sortie libre » un jour où une séance est prévue ; les amis derrière la porte sont anonymes ; porte touchée, leurs noms se chevauchent.

**But** : un objet, un sens. Le tableau parle de moi, la porte parle des autres.
**Hors sujet** : les notifications (e-mail, push), la grille de la semaine, la position d'un ami sur le parcours, les amis hors ligne, le dessin des coureurs dehors.
**Raté si** : deux noms se chevauchent ; on rate un rendez-vous où l'on est inscrit ; on lance une séance sans l'avoir voulu ni vu ; illisible sur téléphone.

## Façons de faire envisagées

| | Façon | Ce qu'on échange |
|---|---|---|
| A | Le tableau devient l'agenda : les trois prochains rendez-vous, miens et à plusieurs | un seul endroit ; tableau dense, sans le profil de la séance |
| **B** | **Ma séance au tableau, les autres à la porte** | rien à deviner ; l'agenda est réparti sur deux objets |
| C | Pastilles et cartes par-dessus la scène, un panneau « Agenda et amis » | le plus lisible ; de l'interface sur la scène, un garage moins vivant |

**Retenu : B** (Tom, 24 décembre). Cela revient en partie sur « un calendrier qui réunit mes séances et les rendez-vous » (23 décembre) : au garage, ils sont séparés.

## Ce qu'on voit

### Le mur

Le calendrier accroché disparaît. Le tableau gagne la place libérée en hauteur.

### Le tableau : moi

- **Une séance est prévue aujourd'hui** (sport du garage) et je n'ai rien choisi : elle est **choisie d'office**. Le tableau porte « Aujourd'hui », son nom, son profil, puis « puis mar. 29 : Seuil ». « Ta sortie » dit « Prévu aujourd'hui ».
- Comme toute séance choisie, **elle part au premier coup de pédale**, à la place de la sortie libre.
- Je choisis une autre séance ou « Sortie libre » : mon choix l'emporte jusqu'au lendemain, y compris après un rechargement.
- Une séance faite n'est plus choisie d'office. Une séance en retard ne l'est jamais. S'il y en a plusieurs aujourd'hui : la première non faite.
- Sans séance prévue aujourd'hui : le tableau d'aujourd'hui, avec la ligne « puis … » s'il y en a une.
- Toucher le tableau ouvre « Ta séance », inchangé (les séances prévues y sont déjà datées).

### La porte : les autres

**Au repos** :

- Le **nom de chaque ami** dehors (trois au plus), toujours affiché : « Léa ▸ » en orange s'il roule, « Zoé » avec un point vert sinon. Plus de bandeau.
- Les noms **ne se chevauchent jamais**, ni entre eux, ni avec l'étiquette « Moi », ni avec l'enseigne : prénom seul, coupé par « … » au-delà d'environ 70 px, en quinconce au besoin. « Moi » descend sous la tête si la place manque.
- Une **enseigne** pendue au rideau (plaque sombre, le jour et l'heure sur un carton, la séance et les inscrits à côté) : le prochain rendez-vous où je suis inscrit ou invité, ou créé par un ami (« Demain · 18:30 Sweet spot », les initiales des inscrits). Salle ouverte : orange, « Salle ouverte · Rejoindre » ; la toucher entre, et la pastille actuelle ne s'affiche plus au garage. Rien à annoncer : pas d'enseigne.

**Porte ou nom touchés** : le panneau **« Avec les amis »**, à droite. **Enseigne touchée** : droit à l'écran « Rendez-vous ».

« Avec les amis » ne montre que les amis en ligne (demande de Tom : la liste des rendez-vous n'est pas avec eux) :

1. Une tuile par ami en ligne : « en sortie · Rejoindre » ou « en ligne · Inviter ». Les raisons de refus actuelles s'affichent sur place. Au-delà de trois, la rangée défile.
2. En bas, toujours visibles : « Rendez-vous » (avec leur nombre) et « Tous les coureurs » (le panneau « Rouler avec d'autres » actuel).

**« Rendez-vous »**, son propre écran dans le panneau, avec un retour : la liste actuelle du calendrier, sans mes séances, avec les mêmes gestes (J'y serai, Je n'y serai plus, Annuler, Rejoindre la salle, agenda) et, au pied, « + Programmer une séance à plusieurs » (les champs actuels, encore sur leur écran : demande de Tom). « Retour » et Échap remontent d'un écran.

Toucher le nom d'un ami ouvre le panneau, il ne le rejoint pas directement : un toucher de travers ne doit pas lancer une sortie.

### Inviter

« Inviter » propose mes rendez-vous à venir, ou d'en programmer un. L'ami invité voit sur son enseigne « Tom t'invite · Demain 18:30 » et répond « J'y serai ». Sans notification, il ne le voit qu'en ouvrant l'application. On n'invite que ses amis (ceux qu'on a ajoutés). Tout inscrit peut inviter à un rendez-vous public ; à un rendez-vous « mes amis », seul son créateur, pour que l'invité puisse le voir.

Décidé à la construction : une personne envoie au plus 30 invitations par rendez-vous ; se désinscrire efface l'invitation reçue (elle ne revient pas à la porte) ; « Non merci », sur la ligne du rendez-vous, refuse (demande de Tom) : plus de « t'invite » ni d'enseigne pour ce rendez-vous, qui que ce soit qui y invite, sans prévenir qui invite ; « J'y serai » reste possible. L'enseigne annonce, dans cet ordre : la salle ouverte d'un des miens, mon rendez-vous du jour, une invitation sans réponse, le plus proche. La liste se relit d'elle-même chaque minute à l'accueil : une invitation arrive sans rien toucher.

### Cas particuliers

- **En course à pied** : le tableau montre la séance de course ; la porte et l'enseigne restent (rendez-vous à vélo).
- **Sans compte** : le tableau marche ; la porte dit de relier son compte ; pas d'enseigne.
- **Ancien menu, ou sans scène 3D** : rien ne change, la pastille « Calendrier » ouvre « À venir » avec tout. La séance du jour y est choisie d'office aussi.
- **Au départ** : noms et enseigne disparaissent avec les amis.
- **Hors ligne** : les rendez-vous déjà chargés restent sur l'enseigne.

## Technique

- **Séance du jour** : règle pure dans `domain/workout/` (séances, jour, choix gardé) ; le choix fait à la main se garde sur l'appareil avec son jour.
- **Noms et enseigne** : placement sans chevauchement, fonction pure dans `domain/garage/`, testée aux cinq tailles d'écran ; `ui/home/garage-visitors-view.ts` l'applique.
- **Panneau** : « Avec les amis » est le panneau du calendrier (`ui/calendar/`) avec une rangée d'amis et sans mes séances, pas un second panneau.
- **Retraits** : l'objet `calendar` du garage (disposition, bouton, cible du personnage, page dessinée).
- **Serveur** : `GroupEvent` dit si le créateur est un ami et si je suis invité ; table `event_invites` (migration `0024`, additive, effacée avec le compte), `POST /api/events { invite: { id, userId } }`, avec les droits ci-dessus ; `public/confidentialite.html` mis à jour.

## Lots (une PR chacun)

1. **Lisible** : calendrier retiré du mur, séance du jour au tableau, noms sans chevauchement. Les rendez-vous restent atteignables : porte, bouton « Rendez-vous » du bandeau actuel, qui ouvre « À venir ».
2. **La porte** : enseigne et panneau « Avec les amis » ; le bandeau disparaît.
3. **Inviter** : serveur, bouton et enseigne « t'invite ».

## Vérifications

- Tests unitaires : règle de la séance du jour, placement des noms, choix du rendez-vous de l'enseigne, API des invitations (droits, limites).
- Scénarios `garage` et `calendar` mis à jour, `impact.cjs` compris, joués par la CI sur desktop, mac, pixel9, iphone13 et ipad.
- Apparence en captures (skill `design-iteratif`), 844 × 390 d'abord ; `npm run budget`.
- Nouveautés : « Ta séance du jour est prête », « La porte dit qui est là », « Invite un ami » ; l'entrée « Un calendrier au garage » est réécrite ou retirée, elle décrit un objet qui n'existe plus.

## Laissé à la construction

Le dessin du tableau et de l'enseigne, leur taille au pixel, les couleurs des initiales, le découpage des classes.
