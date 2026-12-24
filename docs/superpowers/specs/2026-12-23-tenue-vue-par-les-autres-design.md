# Ce que les autres voient de moi : la tenue, à vélo ou à pied

Morceau 3 du lot 2 ([defis.md](../../design/defis.md)). Écrit le 23 décembre 2026.

## Pourquoi

Une pièce gagnée doit se montrer : « sans cela, un objet rare ne vaut presque rien » ([motivation.md](../../design/motivation.md)). Et un ami qui court doit se voir courir, pas pédaler.

## Aujourd'hui

- La salle ne transmet des autres que leur nom et leur personnage (homme, femme). Chacun est dessiné à vélo, maillot et cadre d'une couleur tirée de son numéro dans la salle (`kitFor`).
- **Une course à pied n'envoie rien à la salle** : seul `composition/ride.ts` appelle `world.update`. Un coureur à pied n'apparaît donc sur la route de personne.
- Derrière la porte du garage, les amis sont toujours des cyclistes (`render/garage/garage-outside.ts`).
- Le nom imprimé au dos des combinaisons vient d'une valeur unique, le compte connecté (`render/riders/wearer-name.ts`) : sur un autre coureur, il afficherait mon nom.

## Ce qu'on veut

Décidé avec Tom :

1. Les autres voient **mes pièces** : toutes celles du vélo, écussons et combinaisons compris, à **mon** nom.
2. Un emplacement sans pièce choisie, maillot ou cadre, **garde la couleur de la salle**.
3. Un coureur à pied est **dessiné en train de courir**, avec sa tenue de course, **sur la route comme derrière la porte du garage**.
4. La pastille de la carte suit la couleur du maillot.
5. Un changement de tenue en roulant arrive chez les autres en quelques secondes, sans recharger.
6. Les couleurs se voient sur tous ; les écussons et combinaisons seulement sur les trois plus proches.
7. Le serveur ne vérifie pas qu'une pièce a été gagnée.

## Ce qu'on ne fait pas

- Aucun avantage physique, aucune pièce nouvelle, aucun défi nouveau.
- Pas de changement des séances de groupe ni du suivi.
- Échec, même si « ça marche » : mon nom sur le dos d'un autre ; une image qui se fige à l'arrivée d'un coureur ; tous les nouveaux identiques.

## Ajout du 24 décembre : tout le temps, avec l'activité

Demandé et approuvé par Tom (« pas d'emoji et le reste ok ») :

8. **L'activité en cours se lit** : « Sortie libre », « En séance », « En groupe », « Course » ou « À l'arrêt ». Sur la route en deuxième ligne sous le nom, au garage dans l'étiquette de l'ami, dans la liste « En ligne » à droite du nom. Jamais le titre de la séance. Pas dans l'encart des proches, trop étroit.
9. **On reste visible tant qu'on est connecté**, arrêté ou au garage : debout au bord droit de la route, à sa dernière place, ou au départ du parcours choisi si l'on n'a pas encore roulé. Aucun emoji dans l'application.

Ce que cela impose (mes choix) :

- L'allure porte aussi l'activité : `idle`, `free`, `workout`, `group`, `run`.
- La page dit sa position à l'arrêt une fois, puis seulement quand elle change ; la salle la garde avec la connexion et la donne à qui arrive.
- Quand plus personne ne roule, la salle n'envoie rien à intervalle et peut s'endormir (décision du 24 décembre 2026, pour le coût). Un « ping » toutes les 30 s, auquel Cloudflare répond sans la réveiller, sert à retirer les connexions mortes (muettes depuis 5 min).
- Un coureur « à l'arrêt » ne donne pas d'aspiration, ne prend pas de voie, ne figure pas dans l'encart des proches et passe après les autres dans les 16 dessinés.
- Un coureur à pied envoie `riding` à la salle mais ne se « rejoint » pas : ni bouton, ni suivi. Ceux qui le suivaient à vélo sont lâchés quand il se met à courir.

## Règles

**Quel sport on montre.** La règle que la vue applique déjà à moi (`composition/run.ts`) : à pied dès que le garage est en course, même avant le départ, sauf pendant une sortie à vélo.

**Quelle tenue.** À vélo, `outfit` ; à pied, `runOutfit`. Une tenue de course vide donne les couleurs d'origine du coureur, avec le maillot à la couleur de la salle (règle 2).

**Sur la route.** Un coureur à pied marche ou court selon sa vitesse, au rythme de sa cadence, et reste debout à l'arrêt. Il prend la même place (rang, voie, nom au-dessus de lui) et la même couronne de meneur qu'un cycliste.

**Derrière la porte.** Un ami à vélo : en selle s'il roule, un pied à terre sinon. Un ami à pied : en foulée s'il court, debout sinon, **sans vélo**. Au repos, rien ne bouge ; au départ, il sort du cadre en courant.

**Aspiration** (mon choix) : un coureur à pied n'en donne aucune à un cycliste. Sans cette règle, le rendre visible lui en donnerait une dès 2 m/s.

## Approches

| | Principe | Pour | Contre |
|---|---|---|---|
| **A. La page annonce son allure** (retenue) | Comme le personnage : un message texte à la connexion et à chaque changement, gardé par la salle et redonné aux arrivants | Suit les changements aussitôt ; chemin déjà éprouvé ; instantanés inchangés | La salle croit ce qu'on lui dit |
| B. La salle lit le compte | À la connexion, elle relit le vestiaire synchronisé | Pas de nouveau message | En retard d'une synchronisation ; ignore le sport du moment ; une lecture de base par arrivée |
| C. Tout dans les instantanés | La tenue voyage avec chaque position | Rien à retenir | Des octets répétés quatre fois par seconde |

Le choix de A est le mien ; Tom n'a pas eu à trancher la technique.

## La conception

- **Message** : sport (vélo, course) et pièces de la tenue de ce sport, par identifiants. La salle en vérifie la forme (`checkWardrobe` donne les bornes), le garde avec le coureur, le met dans `welcome` et l'annonce aux autres comme `figure`. La limite de 256 caractères des ordres courts (`group-protocol.ts`) ne suffit pas : ce message a la sienne. Ce que la salle garde doit tenir dans la pièce jointe de la WebSocket (2 Ko).
- **Courses** : `composition/run.ts` envoie sa position à la salle comme une sortie à vélo (à chaque pas, puis immobile à l'arrêt). La cadence transmise est en pas par minute, lue selon le sport annoncé.
- **Version** (mon choix) : `PROTOCOL_VERSION` passe à 4 ; une page ancienne est invitée à recharger, comme prévu.
- **Dessin** : la couleur de la salle d'abord, les pièces choisies par-dessus. Le nom au dos est donné à chaque personnage, pas lu dans une valeur globale. Retirer un coureur libère aussi ses écussons, ses textures et ses abonnements : aujourd'hui seule sa matière est jetée, et un coureur est recréé chaque fois qu'il passe du modèle complet au modèle allégé.
- **Pièce inconnue** (page plus récente chez l'autre) : ignorée, comme aujourd'hui dans le vestiaire.

## Contraintes

- Couches de [architecture.md](../../architecture.md) ; rien dans `main.ts`.
- Jusqu'à 16 coureurs dessinés : pas de gel à la première apparition d'un coureur à pied ou d'une combinaison, sur la route comme au garage (skill `scenes-animees`). Le modèle du coureur à pied ne se charge que s'il y en a un.
- Budget de lancement : le catalogue des pièces reste chargé à part.
- Rien de plus sur la santé : pas de fréquence cardiaque.
- Tests unitaires à côté ; scénario de bout en bout à deux comptes (un à vélo, un à pied) sur les cinq profils, par la CI.
- Une entrée de nouveauté ; [defis.md](../../design/defis.md) et [salle.md](../../design/salle.md) mis à jour.

## Laissé à la réalisation

La forme exacte du message ; un modèle allégé pour les coureurs à pied lointains, s'il en faut un d'après les mesures ; le découpage en tâches.
