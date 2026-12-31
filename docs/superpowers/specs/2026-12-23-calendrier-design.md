# Le calendrier des rendez-vous

23 décembre 2026. Taille : projet. **Lot 2**, après le [lancement](2026-12-23-lancement-groupe-design.md) dont il réutilise la salle d'attente.

## Intention

Voir ce qui est prévu et s'y retrouver à plusieurs. Aujourd'hui une séance de groupe se crée au plus 30 min à l'avance et disparaît après ; les séances planifiées ne se voient que dans l'écran Séances.

**But** : un calendrier, accessible depuis le garage, qui réunit **les séances de groupe programmées et mes séances prévues** (choix de Tom, 23 décembre).
**Hors sujet** : notifications envoyées par l'application (e-mail, push), récurrence, modification d'un rendez-vous (on annule et on recrée), grille de mois, course à pied en groupe.
**Raté si** : un inscrit se retrouve seul à l'heure dite parce que le rendez-vous s'est perdu, ou si le calendrier est illisible sur téléphone.

## Façons de faire envisagées

| | Façon | Ce qu'on échange |
|---|---|---|
| A | Rendez-vous rangés en **base D1** ; la salle d'attente en direct s'ouvre 10 min avant | durable, visible hors ligne, effacé avec le compte ; une table et une API de plus |
| B | Prolonger les groupes du **Durable Object** à plusieurs jours | moins de code ; données liées à une seule salle, membres identifiés par connexion, pas d'inscription durable |
| C | Fichiers `.ics` échangés entre coureurs, sans serveur | presque rien à héberger ; pas de calendrier commun ni d'inscrits |

**Retenu : A** (choix technique de Claude).

## Ce qu'on voit

> Depuis le 24 décembre, le calendrier n'est plus au mur du garage : la porte ouvre « Avec les amis », d'où « Rendez-vous » mène à leur liste (sans mes séances), son enseigne annonce le prochain et la salle ouverte, et la séance du jour est au tableau ([spec](2026-12-24-garage-tableau-porte-amis-design.md)). « À venir », avec mes séances, reste derrière la pastille « Calendrier » (ancien menu, sans 3D). La programmation a son propre écran dans le panneau. Le paragraphe qui suit décrit la première version.

**Au garage**, un calendrier accroché au mur, près du tableau. Il porte la date du prochain rendez-vous où je suis inscrit ou de ma prochaine séance. Une pastille : quelque chose aujourd'hui. Le toucher y amène le personnage et ouvre le panneau « À venir ». En « Ancien menu » ou sans scène 3D, un bouton ouvre le même panneau.

**Le panneau** : une liste par jour, à partir d'aujourd'hui.

```
Jeudi 24
  Ta séance : Endurance 1 h                  [Rouler]
  18:30  Sweet spot · Léa · 3 inscrits       [J'y serai]
Samedi 26
  10:00  Fractionné · toi · 5 inscrits       [Annuler]
                                   [+ Programmer]
```

- **Mes séances** : celles des plateformes reliées (synchronisées 14 jours d'avance, comme aujourd'hui), vélo et course, sans heure, en tête du jour ; faites marquées. « Rouler » fait ce que fait l'accueil. Les séances en retard restent dans l'écran Séances.
- **Rendez-vous** : heure locale, séance, parcours, durée, créateur, inscrits (noms). Boutons selon le cas : J'y serai / Je n'y serai plus / Annuler (créateur) / **Rejoindre la salle** (dès 10 min avant, et tant que la séance dure).
- **Ajouter à l'agenda du téléphone** : un fichier `.ics` par rendez-vous. C'est le seul rappel hors de l'application.

## Règles

- **Programmer** : date et heure (de 5 min à 60 jours ; 30 min avant le 31 décembre 2026), séance (bibliothèque, vélo), parcours, visible par **tous** (défaut, comme les groupes aujourd'hui) ou **mes amis** (ceux que j'ai ajoutés). 10 rendez-vous à venir au plus par coureur. Le créateur est inscrit d'office. À moins de 5 min, on utilise la création immédiate du lot 1.
- Un rendez-vous « mes amis » le reste une fois la salle ouverte : absent de la liste « En ligne » des autres, et la salle leur refuse l'entrée.
- 30 inscrits au plus, la taille d'un groupe.
- **Compte** nécessaire pour voir les rendez-vous, programmer et s'inscrire. Sans compte, le calendrier montre mes séances seules.
- **Allure** : FTP et masse du créateur au moment de la programmation.
- **Jour J** : la salle d'attente du lot 1 s'ouvre 10 min avant. S'inscrire n'est pas obligatoire pour la rejoindre. Le départ est à l'heure annoncée, **sans « Partir maintenant »** (des inscrits comptent sur l'heure).
- Le départ a lieu **sans le créateur** : le premier arrivé mène et choisit les routes ; le créateur reprend la main s'il arrive avant le départ.
- Arriver en retard place au bon palier, comme aujourd'hui.
- **Annuler** : le rendez-vous reste affiché « Annulé » aux inscrits jusqu'à son heure.
- **Signaux** : pastille au garage le jour même ; « Salle ouverte · 18:30 » sur l'accueil si je suis inscrit. Uniquement application ouverte.
- **Vie privée** : les noms des inscrits sont visibles de qui voit le rendez-vous ; la FTP et la masse ne sont données qu'à ceux qui rejoignent la salle. `public/confidentialite.html` est mis à jour ; tout est effacé avec le compte.

## Technique

- **D1** (migration `0022`, additive) : `events (id, creator_id, workout, course_id, start_at, duration_s, visibility, ftp_w, mass_kg, created_at, cancelled_at)` et `event_riders (event_id, user_id, joined_at)`, clés étrangères en cascade sur `users`.
- **API** `/api/events` (`src/server/events.ts`, `worker/event-store.ts`, sur le modèle des amis) : liste visible, créer, s'inscrire, se désinscrire, annuler. La visibilité est appliquée par le serveur ; la séance est relue par `readWireWorkout`.
- **Salle** : message `groupOpen { eventId }`. Le Durable Object lit le rendez-vous **dans D1** (le client n'envoie ni séance ni heure), vérifie visibilité, annulation et fenêtre, puis ouvre ou rejoint le groupe de ce rendez-vous (un seul par rendez-vous, recréé à l'identique s'il s'est vidé). `Room` reste pure : la lecture lui est injectée. `Groups` doit accepter un `t0` donné, y compris passé.
- Panneau et scène chargés à part (budget de lancement) ; la liste est relue à l'ouverture et après le garage à l'écran. Heures stockées en ms UTC.
- Nouvel objet du garage : bouton, cible du metteur en scène, texture dessinée.

## Vérifications

- Tests : API (droits, limites, visibilité), magasin D1 avec le vrai SQL, `Room.groupOpen` (trop tôt, annulé, amis seulement, arrivée en retard), liste fusionnée par jour.
- Nouveau scénario `calendar` sur les **cinq profils**.
- À vérifier sur appareil réel : l'ouverture du `.ics` sur iPhone et Android.
- Nouveautés : « Calendrier au garage » (`new`, `featured`), « Programmer une séance de groupe » (`new`).

## Laissé à la construction

L'emplacement exact et le dessin du calendrier mural (skill `design-iteratif`, l'iPhone 844 × 390 est le plus serré), la forme du formulaire, le découpage des classes.
