# Personnage féminin — conception

Date : 13 décembre 2026. Branche `avatar-femme`.

## Intention

Une cycliste qui s'inscrit doit rouler avec un personnage de femme, pas avec le personnage d'homme actuel. Demande de Tom : « une apparence plus féminine pour les femmes, voilà tout ». Le sexe vient du compte Strava.

## Objectifs

- Un personnage féminin, choisi d'office pour une athlète Strava de sexe « F ».
- Le même choix partout où l'on se voit : garage de l'accueil, sortie à vélo, course à pied, vestiaire, portrait.
- Les autres cyclistes en ligne la voient en femme.
- Le choix reste modifiable par le coureur ; il suit son compte.

## Hors périmètre

- Bras, mains, jambes, chaussures, pose, foulée, vélo : **communs aux deux personnages** (décision de Tom). Seuls changent **le visage (oreilles exclues), les cheveux et le torse**.
- Pas de troisième personnage, pas de réglage de morphologie (taille, corpulence), pas de choix de coiffure ni de couleur de peau.
- Pas de tenues propres à un sexe : le vestiaire est le même, ses pièces vont aux deux personnages.

## Anti-objectifs

- Un personnage qui n'est qu'un homme avec une queue de cheval : le visage et le torse doivent changer pour de vrai.
- Montrer aux autres une donnée tirée de Strava sans que la cycliste l'ait validée (règles de l'API Strava, voir [compte.md](../../design/compte.md)).
- Ralentir le garage de l'accueil, qui charge son personnage avant sa première image : on ne charge que le personnage porté.
- Casser l'homogénéité : la cycliste doit sembler sortie du même atelier que le cycliste (mêmes facettes, mêmes matières, mêmes zones de couleur).

## Contraintes

- Les personnages sont fabriqués par le code : [tools/assets/avatar.ts](../../../tools/assets/avatar.ts) (corps), [tools/assets/head.ts](../../../tools/assets/head.ts) (tête, cheveux, casque, casquette, lunettes), écrits par [tools/assets/build.ts](../../../tools/assets/build.ts) en trois fichiers : `avatar.glb` (à vélo), `runner.glb` (course), `garage.glb` (debout, garage). Le personnage féminin en ajoute trois : `avatar-f.glb`, `runner-f.glb`, `garage-f.glb`.
- Même squelette (`SKELETON`), mêmes os, mêmes poses, mêmes zones (`REGION`) : tout le code de rendu qui anime ou habille le personnage doit marcher sans le savoir.
- La façon de travailler de Tom sur les modèles 3D : partir de **photos de vraies cyclistes**, montrer des **rendus côte à côte** (homme / femme, dans la vraie scène, `shot=…` de tools/preview) **avant** d'intégrer, juger le personnage en entier : debout, à vélo, en course de profil et de dos, de près et à distance de jeu.
- Strava : le profil de l'athlète (`sex` : `M`, `F` ou absent) arrive avec l'échange du code à la connexion ([src/server/accounts.ts](../../../src/server/accounts.ts), `exchangeCode`) ; aujourd'hui seuls prénom et initiale servent, puis sont jetés.
- Les autres coureurs sont dessinés aujourd'hui avec un maillot choisi par leur place dans la salle (`kitFor(r.slot)`, [others.ts](../../../src/render/riders/others.ts)) : leur vestiaire ne voyage pas. La salle ([room.ts](../../../src/server/room.ts)) envoie `{ slot, name }` par coureur.
- Pages légales : [public/confidentialite.html](../../../public/confidentialite.html) dit ce qui est lu sur Strava ; à tenir à jour.

## Approches considérées

1. **Variante du même personnage** *(retenue)* : `buildAvatar` et `buildHead` reçoivent une option `figure: 'm' | 'f'` ; seules les fonctions du visage, des cheveux et du torse en dépendent. Tout le reste (squelette, membres, mains, chaussures, tenues) est partagé par construction.
2. **Cheveux seuls** sur le personnage actuel : peu de travail, mais ne donne pas une apparence féminine. Écartée.
3. **Modèle venu d'un autre outil** (MakeHuman, Blender) : déjà essayé et abandonné le 10/12 à la demande de Tom. Écartée.

## Ce qui est décidé

### Le personnage

- **Torse** (`torsoTube` et ce qui s'y fond : `trapezius`, `deltoid` côté buste, `pelvisMass` pour la seule taille) : épaules plus étroites, taille marquée, poitrine sous le maillot (à la place des pectoraux), dos un peu plus fin. Le bassin et les jambes ne changent pas : le raccord bassin-cuisses reste celui d'aujourd'hui. Les zones du maillot (bande claire, fermeture éclair, poches, ourlet) gardent leur place relative.
- **Visage** (repères de `head.ts` : mâchoire, menton, pommettes, arcades, nez, lèvres) : mâchoire plus étroite et menton plus fin, arcades moins marquées, nez plus fin, lèvres un peu plus pleines. **L'oreille (`ear`) ne change pas**, ni les yeux (`buildEyes`).
- **Cheveux** : longs, attachés en **queue de cheval** qui sort sous l'arrière du casque, sur la nuque ; même zone `REGION.hair`. Elle doit se voir de dos, à la caméra de poursuite, et sous la casquette en course. Pas de mouvement propre au départ (attachée à l'os de la tête) ; une queue qui se balance est une suite possible, pas ce lot.
- Le casque, la casquette, les lunettes s'ajustent au crâne de la cycliste s'il change ; les sangles suivent la mâchoire.
- **Étape 1, avant toute intégration** : référence photo choisie, puis planche de rendus côte à côte (homme / femme) debout, à vélo, en course de profil et de dos, de près et à distance de jeu. Tom valide la planche ; on n'intègre qu'ensuite.
- Le portrait du coureur ([rider-portrait-render.ts](../../../src/render/riders/rider-portrait-render.ts) et son image de repli) et le grimpeur de l'écran de progression montrent le personnage porté.
- **Marie** (au bord de la route, [marie.ts](../../../src/render/world/marie.ts)) prend le personnage féminin.

### Le choix

- **Il vit dans le vestiaire** (`Wardrobe`, [saved.ts](../../../src/domain/progress/wardrobe/saved.ts)) : un champ `figure?: 'f'` (absent = personnage actuel). Le vestiaire suit déjà le compte (`setting/wardrobe`) : le choix passe d'un appareil à l'autre sans rien de plus, et marche aussi sans compte.
- **Vestiaire** : une bascule « Homme / Femme » en tête de l'écran, au-dessus des pièces ; le personnage tournant change aussitôt.
- **Connexion Strava** : à l'échange du code, le serveur lit `sex` et retient la proposition (`f` si `F`, sinon rien) dans le compte, jusqu'à ce que le coureur ait répondu. Le sexe lui-même n'est pas gardé, seulement la proposition, effacée après réponse.
- **Fenêtre « Comment les autres te voient »** ([account-chip.ts](../../../src/ui/account/account-chip.ts)) : sous le nom, le choix du personnage (deux vignettes), présélectionné d'après la proposition. Valider enregistre nom et personnage. « Plus tard » ne change rien.
- **Comptes existants** : à la prochaine ouverture de session, si le compte n'a jamais répondu, le serveur demande une fois le profil à Strava (`GET /athlete`, avec le jeton gardé) ; si c'est `F` **et** que le vestiaire de l'appareil n'a pas de `figure`, une petite fenêtre propose le personnage féminin (« Essayer » / « Garder le mien »). Une seule fois par compte.
- **Salle en ligne** : le client envoie son personnage à la connexion et à chaque changement (message comme `joinable`) ; la salle le garde avec le coureur et l'ajoute à `welcome` et `join` (`{ slot, name, figure }`), et l'envoie aux autres quand il change. Les autres le dessinent avec le bon modèle, chargé à la première cycliste rencontrée.

### Chargement

- Le garage précharge le personnage porté (`garage.glb` ou `garage-f.glb`), lu dans le vestiaire local au lancement ; jamais les deux.
- `avatar-f.glb` et `runner-f.glb` se chargent comme leurs pendants, seulement si on les porte ou si une cycliste est dans la salle.

### Le reste

- Page de confidentialité : Ma Moulinette lit le sexe indiqué sur Strava pour proposer un personnage, ne le garde pas et ne le montre à personne.
- Entrée « Nouveautés » (`new`) : par exemple « Une cycliste au départ » : « Tu peux rouler avec un personnage de femme : il est proposé d'après ton profil Strava et se change au vestiaire. » ; `target` : le vestiaire.
- Scénario e2e (`tools/e2e/`) sur les cinq profils : bascule au vestiaire, personnage du garage changé, choix gardé au rechargement, fenêtre du nom avec proposition (connexion de développement avec `sex: F`).
- Spec de compte ([compte.md](../../design/compte.md)) mise à jour : la fenêtre du nom, la proposition, la salle.
- PR vers main.

## Laissé au constructeur

- Les cotes exactes du torse et du visage : elles sortent de la photo de référence et des rendus jugés par Tom.
- La forme du message réseau et le nom de la colonne côté serveur, sur le modèle de `joinable` et de la table `users`.
- La disposition exacte de la bascule au vestiaire et des vignettes de la fenêtre, dans le style des écrans voisins, sans défilement sur 844 × 390.
- Le budget de triangles de la queue de cheval : rester proche du personnage actuel (même ordre de grandeur que `avatar.glb`).
