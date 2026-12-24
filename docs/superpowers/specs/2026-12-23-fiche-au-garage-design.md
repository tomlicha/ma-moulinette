# La fiche du coureur, au garage

Conception du 23 décembre 2026. Approche A choisie par Tom sur maquettes, vélo **et** course ; le reste est à relire. Complète le [garage](../../design/accueil-garage.md) et la [progression](../../design/progression.md), à mettre à jour avec le code.

## L'intention

La fiche (masse, FTP, zones) s'atteint aujourd'hui par la pastille du coureur, puis « Ma fiche » dans la Progression, et les zones de course demandent un écran de plus. Toucher le personnage l'ouvre déjà, mais rien ne le signale au doigt. Tom veut la fiche **intégrée au garage**.

## Objectifs

- Toucher le coureur ouvre sa fiche dans le garage : la caméra vient à lui, le panneau se range à droite, comme au vestiaire.
- Une étiquette toujours visible sur lui dit où toucher et montre l'essentiel.
- Vélo et course dans le même panneau, sans écran de plus.

## Hors du champ

- Les calculs de zones, les bornes, l'enregistrement et la synchronisation : inchangés.
- La pastille du coureur ouvre toujours la Progression.
- L'ancien menu, et le garage sans scène 3D : les fenêtres actuelles (« Mon coureur », « Zones de course ») restent.
- Le vestiaire et la vitrine : inchangés.

## À ne pas faire

- Une fiche qui défile sur un téléphone couché (844 × 390).
- Deux saisies qui se contredisent : le panneau et les fenêtres écrivent les mêmes réglages par le même chemin.
- Alourdir le lancement : le panneau se charge avec le garage, les zones de course à la première ouverture de l'onglet.

## Approches

| | Principe | Pour | Contre |
|---|---|---|---|
| **A. Panneau à côté du coureur** (retenue) | caméra sur lui, panneau à droite | cohérent avec le vestiaire ; les formulaires de course y tiennent ; lisible sur téléphone | les valeurs au repos ne sont que sur l'étiquette et la pastille |
| B. Chevalet dans le garage | une ardoise montre la FTP, on la touche pour l'éditer | un vrai objet, lisible sans rien ouvrir | encombre le bureau, bas masqué par « Rouler » sur iPhone, le plus long |
| C. Fiche autour du coureur | réglages autour de lui, zones en toise | spectaculaire | serrée sur iPhone, pas de place pour les zones de course |

## Ce que le coureur voit

### Au repos

Une étiquette sur le personnage, toujours affichée, à côté de sa tête : « Moi · 200 W · 2,50 W/kg » à vélo, « Moi · 5:00 /km » en course. Elle ne recouvre pas « Séances » sur téléphone.

### Ouvrir

- En touchant le personnage, ou « Ma fiche » dans la Progression (qui se ferme, comme pour « Vestiaire »). Si la Progression n'a pas pu se charger, la pastille ouvre aussi la fiche du garage.
- Il ne se déplace pas : il se redresse là où il est et la caméra vient à lui (demande de Tom, « inutile qu'il marche jusqu'au vestiaire ») ; on le tourne en glissant, les flèches du clavier aussi.
- La barre « Rouler » et les étiquettes des objets sont cachées tant que la fiche est ouverte.
- L'onglet montré est celui du sport du garage. En changer dans la fiche change le sport du garage, comme au vestiaire.
- Un seul panneau à la fois : la fiche, le vestiaire et la vitrine se remplacent.

### Onglet Vélo

W/kg en grand, masse (coureur + vélo) et FTP avec − et +, saisie au clavier sur ordinateur et roulette au tactile, puis les six zones en barres proportionnelles à leurs watts (deux colonnes sur téléphone).

### Onglet Course

Deux colonnes. À gauche l'allure au seuil (− et +, par 5 s, ou saisie) et ses six zones, avec les mots d'aujourd'hui (« plus lent que 6:24 », « 4:32 et plus vite »). À droite les zones cardiaques de course, plafonds modifiables, et « Importer… », qui ouvre la fenêtre d'import actuelle par-dessus.

**Sans « Enregistrer »**, comme l'onglet Vélo : l'allure s'enregistre à chaque changement ; les zones cardiaques dès que tous les plafonds sont remplis et croissants. Sinon le message actuel s'affiche, rien n'est enregistré, et fermer abandonne la saisie. Leur provenance ne change que si on les a modifiées à la main.

### Fermer

La croix, Échap (une fenêtre ouverte par-dessus d'abord), un toucher bref sur la scène hors de lui, un départ, l'accueil quitté ou caché. La caméra revient, il retourne au mur, le focus revient au personnage.

## Cas limites

- Aucune zone cardiaque : cinq champs vides, comme aujourd'hui.
- Zones importées nombreuses (jusqu'à dix) : toutes accessibles ; jusqu'à sept sans défiler, au-delà la colonne défile.
- Au tactile, le champ en cours de saisie reste visible au-dessus du clavier (à vérifier sur un vrai appareil, ce que Playwright ne montre pas).
- Masse figée pendant une sortie : le champ est désactivé avec sa note.
- Valeur changée ailleurs (compte synchronisé, import) pendant que la fiche est ouverte : elle et l'étiquette suivent.
- Scène pas encore prête ou indisponible : la fenêtre actuelle s'ouvre.

## Contraintes et vérification

- Architecture en couches, rien dans `main.ts` : l'orchestration dans `src/app/` (comme `GarageDressing`), l'affichage dans `src/ui/home/`, le branchement dans `src/composition/`.
- Tests unitaires : ouverture, fermeture, onglet, règle d'enregistrement de la course, modèle du panneau.
- Scénarios `garage`, `progress` et `runzones` mis à jour, et joués par la CI sur desktop, mac, pixel9, iphone13 et ipad. L'ancien menu garde sa couverture.
- `npm run budget`.
- Une entrée de nouveauté (`improved`) : ta fiche s'ouvre à côté de toi, vélo et course.
- Apparence vérifiée en captures (skill `design-iteratif`).

## Laissé à la réalisation

Le partage du code entre le panneau et les fenêtres actuelles, les noms des classes, la mise en page au pixel.

## Ajout : le cardio à vélo

Demande de Tom après la première livraison : « les zones vélo pourraient aussi être corrélées à des fréquences cardiaques ».

- **Choisi (A)** : l'onglet Vélo a la forme de l'onglet Course, la puissance à gauche, les zones cardiaques **de vélo** à droite (plafonds saisis ou « Importer… »), sous les mêmes règles de saisie. Jusqu'à sept zones sans défiler.
- **Écarté (B)** : les battements sur la ligne de chaque zone de puissance. La correspondance se faisait par le numéro de zone, et un jeu de sept zones ou plus n'avait pas de ligne.
- On ne déduit pas les battements des watts : ce sont les zones du coureur. Vélo et course sont gardées à part ; la fenêtre « Mon coureur » (ancien menu) ne change pas.
