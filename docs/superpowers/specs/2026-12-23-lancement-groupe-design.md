# Séance de groupe : le lancement

23 décembre 2026. Taille : projet. **Lot 1** ; le [calendrier](2026-12-23-calendrier-design.md) (lot 2) s'appuie sur sa salle d'attente.
Fonction actuelle : [groupe.md](../../design/groupe.md).

## Intention

Le moment entre « je crée ou rejoins une séance » et « on roule ensemble » doit devenir agréable et sûr. Aujourd'hui :

- on ne peut pas s'échauffer : rouler à l'heure du départ fait sortir du groupe (`leave('busy')`), et arrêter son échauffement avant aussi, sans message (`rideSession.on('stopped')` → `leave('manual')`) ;
- panneau fermé, plus rien ne rappelle le décompte ;
- la création oblige à choisir la séance et le parcours sur l'accueil ;
- personne n'est prévenu qu'un groupe s'ouvre.

**But** : créer, attendre en roulant, partir ensemble.
**Hors sujet** : notifications hors de l'application, programmation à plus de 30 min (lot 2), % de FTP des autres, course à pied en groupe.
**Raté si** : quelqu'un perd son groupe sans le savoir, ou si le fichier envoyé à Strava recule en distance au départ.

## Façons de faire envisagées

L'échauffement, seul point où le choix change ce que le cycliste obtient :

| | Façon | Ce qu'on échange |
|---|---|---|
| A | La sortie d'échauffement **bascule** dans le groupe à l'heure | une seule activité ; il faut tenir la distance enregistrée croissante |
| B | L'échauffement est une sortie à part, terminée au départ | code simple ; deux fichiers, deux envois, un récapitulatif au pire moment |
| C | On roule en attendant sans rien enregistrer | simple ; l'échauffement est perdu |

**Retenu : A** (proposé à Tom avec le déroulé, accepté le 23 décembre).

## Déroulé

1. **Créer au même endroit.** Le panneau « Rouler avec d'autres » propose la séance (bibliothèque, vélo seulement), le parcours et le délai (2, 5, 10 min). Préremplis avec le choix de l'accueil ; les changer ici ne change pas l'accueil.
2. **Salle d'attente.** Nom, séance avec son **profil** et sa durée, parcours, décompte, membres, et pour chacun s'il **pédale déjà**.
3. **S'échauffer.** Depuis la salle d'attente, « S'échauffer » lance une sortie libre sur le parcours du groupe. On peut aussi démarrer au coup de pédale ou par « Rouler ».
4. **Décompte toujours visible.** Une pastille « Départ 3:05 · 3 coureurs » sur l'accueil et sur la sortie. La toucher ouvre la salle d'attente **sans quitter ni arrêter la sortie**.
5. **Partir maintenant.** Le créateur (ou le meneur qui le remplace) a ce bouton : le départ passe à 10 s. L'heure prévue reste le filet.
6. **Le départ.** Les 10 dernières secondes en grand. À zéro, tout le monde est sur la ligne de départ, séance lancée.
7. **Prévenir.** Les coureurs connectés qui ont **ajouté le créateur en ami** voient « Léa ouvre une séance · Rejoindre », une fois par groupe. Pas d'interruption pendant une séance ou un groupe.

## Règles

- Tant que le groupe n'est pas parti, arrêter sa sortie ou finir une séance **ne fait pas sortir** du groupe. Seuls « Quitter le groupe », la fermeture du groupe et la perte définitive de connexion le font. Après le départ, les règles actuelles restent.
- Tant que le groupe n'est pas parti, le coup de pédale et « Rouler » lancent une **sortie libre**, jamais la séance choisie.
- À l'heure, une sortie en cours (libre, en suivi, ou séance solo) **bascule** : le suivi s'arrête, la séance solo est arrêtée, le trajet repart au départ du parcours du groupe. « Départ manqué : une sortie était déjà en cours » disparaît.
- **Une seule activité** : la distance et le dénivelé enregistrés (FIT, carnet, récapitulatif) continuent depuis l'échauffement et ne reculent jamais. La position affichée, elle, repart de zéro. Le saut de position et d'altitude dans le fichier est accepté.
- Le temps « roulé en groupe » ne compte qu'à partir du départ.
- Une **course à pied** en cours ne bascule pas : on quitte le groupe avec un message.
- L'invitation « ouvre une séance » ne concerne que les groupes créés depuis le panneau, pas les rendez-vous du calendrier.
- Sans trainer à l'heure : on quitte le groupe avec le message actuel, et la sortie en cours (s'il y en a une) continue.
- Rejoindre un groupe **pendant une sortie libre** devient possible avant son départ. Après le départ, la règle actuelle reste (terminer sa sortie d'abord).

## Technique

- **Protocole** (version 4) : `groupStartNow` (meneur seul ; `t0 = maintenant + 10 s`, ignoré s'il reste 10 s ou moins), nouvel horaire diffusé aux membres (`groupTime { id, t0 }`), `groupInvite { id, name, workoutName, t0 }`. Le serveur range le nouvel horaire comme le reste du groupe.
- `GroupSession` : reprogramme le départ sur `groupTime`.
- `RideSession` : passer d'une sortie libre à un rythme de groupe sans l'arrêter, en gardant une base de distance et de dénivelé pour l'enregistrement.
- « Pédale déjà » se lit sur les états que la salle envoie déjà (`riding`) ; au-delà de la zone d'intérêt (plus de 33 coureurs), l'indication peut manquer.
- Règles dans `domain/group/` ou `app/`, vues dans `ui/`, branchement dans `composition/` ; rien au lancement (budget de 165 Kio).

## Vérifications

- Tests unitaires : bascule à l'heure, distance croissante, groupe gardé après arrêt avant le départ, `groupStartNow` refusé à un non-meneur.
- Scénario `online` étendu : créer depuis le panneau, s'échauffer, pastille, partir maintenant, bascule. Sur les **cinq profils**.
- Deux entrées de nouveauté : « S'échauffer en attendant le groupe » (`improved`), « Être prévenu quand un ami ouvre une séance » (`new`).
- `groupe.md` mis à jour.

## Laissé à la construction

La forme de la pastille, du décompte et du profil (avec le skill `design-iteratif`), le découpage des classes.
