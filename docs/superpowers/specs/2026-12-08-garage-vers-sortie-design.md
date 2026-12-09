# Du garage à la route, sans changer d'écran

Spécification du 8 décembre 2026. Rien n'est codé. Complète [docs/design/accueil-garage.md](../../design/accueil-garage.md) (ligne « Rouler » du tableau des gestes, qu'elle remplace).

## L'idée

Quand le cycliste est prêt dans son garage et touche « Rouler », **il prend son vélo, sort par la porte du garage et se retrouve sur la route, sa sortie lancée**. Il n'y a ni écran de chargement ni coupure visible : une seule transition continue.

Aujourd'hui, « Rouler » fait monter le personnage sur le vélo posé sur le home trainer (2,5 s au plus, `MOUNT_MAX_MS`), puis l'écran Sortie s'ouvre d'un coup. Si le monde n'est pas encore construit, l'écran de chargement (`RideLoadingView`) s'affiche.

## Objectifs, non-objectifs, anti-objectifs

- **Objectif** : du toucher de « Rouler » à la route, le coureur voit un seul mouvement continu. La sortie commence quand il arrive sur la route.
- **Objectif** : la sortie ne démarre **que quand le monde est prêt**, construit et précompilé. Mieux vaut un départ un peu retardé qu'un écran de chargement ou qu'une image figée.
- **Non-objectif** : le retour de la sortie vers le garage. Il reste tel quel.
- **Non-objectif** : un garage qui existe dans le monde. On a écarté l'approche B ci-dessous.
- **Anti-objectif** : **il ne pédale pas sur place** en attendant (demande de Tom). Il attend immobile sur son vélo, un pied à terre.
- **Anti-objectif** : une image figée en plein blanc, un saut de cadrage, ou deux décors superposés le temps d'un fondu. Ce serait pire qu'une coupure franche.
- **Anti-objectif** : garder le garage en mémoire pendant la sortie. La règle de Tom tient toujours : le garage d'abord au chargement, et en sortie il quitte complètement la mémoire.

## Approches

| | Approche | Ce qu'elle coûte | Retenue ? |
|---|---|---|---|
| A | **Illusion par la lumière de la porte.** Deux scènes, comme aujourd'hui. Le passage se fait au moment où l'écran est presque blanc, dans la lumière du dehors. La caméra de la route démarre exactement là où finit celle du garage. | Modéré. Pas de mémoire en plus. Le monde doit être prêt avant le passage. | **Oui** (Tom, 8/12) |
| B | **Le garage au départ du monde.** Une seule scène : il sort vraiment sur la route et on voit le garage derrière soi. | Un garage dans chaque monde. Le monde à charger avant même le clic. Garage et monde ensemble en mémoire sur téléphone. | Non : trop lourd, et contraire à la règle mémoire. |
| — | Fondu direct d'une image à l'autre | Simple | Non : deux décors superposés, ça fait montage. |

## Le déroulé (décidé avec Tom)

1. **« Rouler »** : il **décroche le vélo du home trainer** (le trainer reste à sa place, vide), le pousse jusqu'à la porte du fond, et la porte se lève sur un dehors très lumineux. Durée d'environ 2 s. La construction du monde est pressée dès le toucher (`rideViews.hurry()`).
2. **Il enjambe le vélo, un pied à terre**, devant l'ouverture, tourné vers dehors. **Il attend là, immobile**, tant que les deux conditions du départ ne sont pas réunies. De temps en temps, il fait un petit geste de vie (il regarde dehors, il ajuste son casque). Pas de pédalage, pas d'écran de chargement.
3. **Départ = monde prêt ET premier coup de pédale réel** (décision de Tom, 8/12). Le personnage part au moment où le vrai cycliste commence à pédaler sur son home trainer, à condition que le monde soit prêt. S'il pédale avant, le personnage attend le monde. Si le monde est prêt avant, il attend le coup de pédale. On réutilise la détection de l'`AutoStart` existant (premier coup de pédale), au lieu de l'armer puis de le désarmer. Pourquoi : sur la route, l'avatar avance au rythme du trainer. S'il partait sans que le cycliste pédale, il se retrouverait arrêté à 0 km/h juste après le blanc. Le geste de départ devient celui du cycliste. Quand les deux conditions sont réunies, il pose le pied sur la pédale et part. La caméra le suit par l'arrière à travers l'ouverture. L'écran passe **presque au blanc chaud** pendant environ 0,3 s. Pendant ce blanc, l'application passe sur l'écran Sortie. Puis la lumière redescend sur le monde, comme quand les yeux s'habituent au soleil. Sur la route, la caméra est **exactement derrière lui** (même hauteur, même angle, même champ que la fin du plan du garage) et **il pédale déjà**.
4. **La sortie commence à cet instant**, pendant le blanc : `startRide()` et le chrono, plus au clic. **La séance éventuelle se comporte exactement comme aujourd'hui** après `startRide()` : ce changement ne touche pas à la façon dont une séance démarre (choix de Claude, pour ne pas modifier l'envoi des consignes ERG). Le garage est ensuite libéré de la mémoire, comme aujourd'hui (`GarageScene.release`).

### « Monde prêt »

Prêt veut dire : vue construite (`RideViewLoader` a publié `ready`), programmes compilés **et** première passe de préchauffage faite (ombres, passe de sortie : ce que fait aujourd'hui `warmUpWhenIdle`). Si la première image du monde doit encore compiler quoi que ce soit, l'écran se fige en plein blanc, et c'est l'anti-objectif. La vue doit donc exposer une promesse de ce genre (par exemple `prepared`), que le départ attend.

### Les autres cas (choix de Claude, validés par Tom avec le déroulé)

- **Course à pied** (tapis) : même déroulé. Il sort par la porte en trottinant, sans vélo. Il attend debout devant l'ouverture. Le « premier coup de pédale » devient la première foulée détectée sur le tapis, avec la même détection que le départ automatique de la course.
- **Rejoindre un ami depuis la porte** (`garage-visitors-view`, rejoindre un ami qui roule ; aujourd'hui `follow.request` dans `composition/online.ts`) : même transition, la porte est déjà levée. Règles (choix de Claude après la relecture) :
  - La demande part au toucher. Le personnage ne va vers la porte **qu'une fois l'ami d'accord**. En attendant, la ligne au-dessus de « Rouler » dit « En attente de {ami}… », avec « Annuler ».
  - À l'accord, **le monde de l'ami est fixé tout de suite** sur le trajet (`journey`, puis `syncViewWorld`). C'est ce monde qui se construit et que le départ attend, plus au `started` de `rideSession`, ce qui serait trop tard.
  - La position de départ derrière l'ami (`startRideBehind`) est **relue au moment du blanc**, pas gardée depuis l'accord : l'ami a avancé entre-temps.
  - Si l'ami refuse, ou s'il quitte la route pendant l'attente : le personnage revient au mur (même chemin qu'« Annuler »), et la ligne dit pourquoi.
- **Mouvements réduits, appareil qui peine (`GarageStage` dégradé, donc la CI), ancien menu** : pas de trajet. Le bouton « Rouler » passe à « Départ… » tant que le monde n'est pas prêt, puis un fondu par le blanc mène à la route. On attend toujours que le monde soit prêt.
- **Les autres chemins vers la sortie** (séance lancée depuis l'écran Séances, sortie de groupe, reprise d'une sortie en cours, retour du récap) : inchangés.

## Annuler (décision de Tom, 8/12)

Pendant toute l'attente (trajet vers la porte compris), la barre « Rouler » affiche « Départ… » et un bouton **« Annuler »**. Annuler remet le vélo sur le trainer d'un coup, referme la porte et renvoie le personnage au mur. La construction du monde repasse en arrière-plan (`rideViews.calm()`). Pourquoi : on attend désormais le premier coup de pédale, et l'attente peut durer. Sans « Annuler », il faudrait recharger la page pour revenir en arrière. Une fois le blanc commencé, on ne peut plus annuler.

## Choix de Claude (non revus en détail par Tom)

- **Ce qu'affiche la ligne d'attente** au-dessus de « Rouler » : « Pédale pour partir » quand le monde est prêt et qu'on attend le coup de pédale. « Le monde se prépare… » au-delà d'environ 8 s si le monde n'est pas prêt. Pas de barre de progression.
- **Échec du monde** (`unavailable`, GPU perdu trop souvent) : on passe sur l'écran Sortie, qui montre l'erreur actuelle (« Vue 3D indisponible »), comme aujourd'hui.
- **Les amis derrière la porte** restent dans la lumière du dehors. Ils disparaissent dans le blanc, sans traitement particulier.
- **Le blanc** vient d'un calque au-dessus des deux canevas (pas d'un effet dans chaque scène), pour pouvoir changer de moteur dessous. Le ciel vu par la porte est surexposé dans la scène du garage, pour que le calque prolonge une lumière déjà là.

## Contraintes

- Architecture en couches ([docs/architecture.md](../../architecture.md)) : rien dans `main.ts`. La chorégraphie va dans `domain/garage/director.ts` (nouveaux gestes : décrocher, pousser, enjamber, attendre, partir ; testés seuls). Le relais entre les deux scènes va dans une classe de `src/app/`, avec horloge injectée et un test : attendre le monde, déclencher le départ, couper pendant le blanc, démarrer la sortie, annuler. Le branchement va dans `composition/` (aujourd'hui `w.beforeRide` dans `garage-kit.ts` et `startRide` dans `screens.ts`).
- Le monde se construit déjà en tâche de fond derrière le garage (`garageGate`) : les deux moteurs coexistent dès aujourd'hui pendant l'accueil. Rien de nouveau en mémoire, mais le garage est libéré **après** le blanc, pas avant.
- Budget de lancement (165 Kio) : le nouveau code du garage va dans `garage-kit.ts` ou la scène, chargés à part, pas dans le lancement.
- Cinq profils (desktop, mac, pixel9, iphone13, ipad) : le scénario e2e couvre le départ depuis le garage, l'attente du monde, l'annulation et la sortie lancée. En CI, le garage est en rendu dégradé : c'est le chemin sans trajet qui y est vérifié. Le trajet, le raccord de caméra et l'absence de saccade se vérifient sur l'appareil.
- iPhone bord à bord : le calque blanc et la ligne d'attente respectent l'encoche, sans carte flottante.
- Nouveauté : une entrée `improved` (« Tu sors de ton garage à vélo, droit sur la route »), avec une icône.

## Laissé au constructeur

- Les durées exactes de chaque geste, la courbe de la lumière, la pose « pied à terre ».
- La façon de faire coïncider les deux caméras : par exemple la caméra du garage qui converge à la fin vers la pose de départ de la caméra de suivi de la route (`camTarget`, champ de 58°). Ou la route qui démarre sur la pose finale du garage et rejoint sa poursuite habituelle.
- Le modèle du vélo hors du trainer (le même `bike.glb`, détaché), et le trainer vide.
- Le nom de la promesse « monde prêt » et l'endroit où elle vit dans `RideView` / `RideViewLoader`.

## Passation (pour la session qui reprend, Claude Desktop)

**État au 8 décembre 2026** : la conception est approuvée par Tom (approche A, déroulé, départ au premier coup de pédale, « Annuler »). **Aucun code n'est écrit.** Ce fichier est le seul livrable de la session.

**Où travailler**
- Worktree `C:\Users\Tom\projects\zwift-2-depart`, branche `garage-vers-sortie`, partie de `origin/main` (18f5ae9). Ce fichier y est commité, la branche n'est pas poussée.
- D'autres sessions écrivent dans `C:\Users\Tom\projects\zwift-2` : ne jamais y faire `git switch`. Travailler dans ce worktree, ou en créer un nouveau.

**Étape suivante** : écrire le plan d'implémentation à partir de cette spec (compétence `superpowers:writing-plans`), puis le dérouler. Ordre suggéré :
1. **`RideView`** : promesse « monde prêt » (construction, compilation et préchauffage faits), et départ de la caméra de suivi sur une pose donnée.
2. **Classe de relais dans `src/app/`** (par exemple `GarageDeparture`) : attendre le monde et le premier coup de pédale, déclencher le départ, couper pendant le blanc, `startRide()`, puis libérer le garage. Gère aussi Annuler, l'échec du monde et le chemin sans trajet. Horloge injectée, testée seule.
3. **`domain/garage/director.ts`** : gestes décrocher le vélo, pousser vers la porte, enjamber, attendre pied à terre (gestes de vie), partir, et leur annulation ; la version trottinant pour la course. Tests unitaires.
4. **Scène du garage** (`src/render/garage/`) : vélo détaché du trainer, ciel surexposé par la porte, caméra qui suit jusqu'à l'ouverture.
5. **Calque blanc et ligne d'attente** (`src/ui/home/`), bord à bord sur iPhone.
6. **Branchement** dans `composition/` : remplacer `w.beforeRide` (`garage-kit.ts`) et le `startRide` de `screens.ts`, rejoindre un ami (`online.ts`), départ automatique (`app/auto-start.ts`).
7. **Scénario e2e** sur les cinq profils et **entrée de nouveauté** (voir Contraintes).

**Règles du projet à respecter** (CLAUDE.md et habitudes de Tom)
- Couches `shared < domain < infra < app < ui, render`, rien dans `main.ts`, une classe par responsabilité avec un test à côté.
- Tests unitaires lancés depuis PowerShell : `npx vitest run <chemin>`. Après l'ajout d'une nouveauté, ajouter `--experimental.fsModuleCache=false`. Une seule entrée `featured` dans tout le catalogue, déjà prise : ne pas en mettre.
- Les e2e ne se lancent pas en local : à la fin, ouvrir **une PR vers `main`** sans demander, et la CI les joue sur les cinq profils. En CI, le garage est en rendu dégradé : c'est le chemin sans trajet qui y est vérifié. Le trajet, le raccord de caméra et l'absence de saccade se vérifient sur l'appareil de Tom : le dire dans la PR.
- Budget de lancement de 165 Kio : le code du garage reste chargé à part.
- Le remote HTTPS échoue : pousser par SSH.
- Tom écrit en français : comptes rendus et textes de l'application en français.

## Orchestration : quel modèle pour quelle étape

**Demande explicite de Tom (8/12)** : la session principale orchestre seule et alterne les modèles. Elle reste sur **Opus**. Elle délègue certaines étapes à des **sous-agents en Sonnet** (outil Agent avec `model: "sonnet"`, sous-agent `general-purpose`), puis relit leur travail. Tom autorise ces sous-agents pour ce chantier : pas besoin de redemander. Cela suppose Claude Code (CLI, VS Code, ou l'onglet Code de l'application Desktop). Sans outil Agent, tout se fait en Opus dans la session.

| Étape (voir Passation) | Qui | Pourquoi |
|---|---|---|
| Plan d'implémentation | Opus (session principale) | Il fixe les interfaces dont tout dépend. |
| 1. `RideView` : « monde prêt », pose de départ de la caméra | Opus | Une erreur ne se voit qu'à l'écran (image figée dans le blanc, saut de cadrage) ; dépend de la compilation et du préchauffage existants. |
| 2. Classe de relais (`src/app/`) | Opus | Beaucoup de cas croisés : monde prêt, coup de pédale, Annuler, ami, échec, libération du garage. |
| 3. Gestes du metteur en scène + tests | **Sonnet** | Bien borné, vérifié par les tests unitaires. |
| 4. Scène du garage (vélo détaché, ciel, caméra jusqu'à la porte) | Opus pour la caméra ; **Sonnet** pour le vélo détaché et le ciel | La caméra doit coïncider avec celle de la route. |
| 5. Calque blanc, ligne d'attente, « Annuler » (UI) | **Sonnet** | Vue sans règle métier. |
| 6. Branchement `composition/` | Opus | Touche `screens.ts`, `garage-kit.ts`, `online.ts`, `auto-start.ts`. |
| 7. Scénario e2e cinq profils, entrée de nouveauté | **Sonnet** | Modèles à copier : scénarios voisins de `tools/e2e/`, fichiers voisins du catalogue. |

**Règles pour chaque délégation**
- Opus écrit d'abord les **interfaces** (types, signatures) que la tâche utilise et les commite. Le sous-agent code contre elles, sans les changer.
- Le brief du sous-agent est complet, car il part de zéro : le chemin du worktree, ce fichier, la tâche du plan, les fichiers à toucher et à ne pas toucher, la commande de test (`npx vitest run <chemin>` depuis PowerShell), et l'interdiction de pousser, d'ouvrir une PR ou de faire `git switch`.
- Les sous-agents travaillent l'un après l'autre dans le même worktree, pas en parallèle : un seul écrit à la fois.
- Au retour, Opus **relit le diff**, relance les tests et corrige ou renvoie la tâche avant de passer à la suivante. Le compte rendu d'un sous-agent ne vaut pas preuve.
- À la fin, Opus fait la revue d'ensemble, `npm run lint` et `npx tsc --noEmit` (ou leurs équivalents du `package.json`), le budget de lancement, puis pousse par SSH et ouvre la PR vers `main`.
