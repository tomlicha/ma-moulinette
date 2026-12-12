# Derrière la porte du garage, le monde du parcours, vivant

Spécification du 9 décembre 2026. **Rien n'est codé.** Elle remplace le « non-objectif » de [la porte ouverte](2026-12-09-garage-porte-ouverte-design.md) (dehors générique au repos) et étend [la porte sur le vrai monde](2026-12-08-porte-sur-le-monde-design.md) du seul départ à tout l'accueil.

## Pourquoi

Au repos, la porte montre un décor peint qui n'est pas le monde du parcours affiché. Au départ, la porte redescend puis remonte sur le vrai monde, ou un fondu blanc téléporte. Tom veut voir le bon monde dès l'accueil et y sortir directement.

## Objectifs, non-objectifs, anti-objectifs

- **Objectif** : par la porte, au repos, le départ du parcours choisi, en direct et animé (pas une image fixe).
- **Objectif** : au départ, rien ne se recharge : le personnage sort dans ce qu'on voyait déjà.
- **Non-objectif** : le retour de la sortie vers le garage, l'intérieur du garage.
- **Anti-objectif** : porte qui se referme au départ, fondu blanc, saut de cadrage.

## Approches

| | Approche | Ce qu'elle coûte | Retenue ? |
|---|---|---|---|
| A | La route en direct sous le garage dès l'accueil. | Le monde se dessine tant que l'accueil est affiché : batterie et chauffe. | **Oui** (Tom, 9/12) |
| B | Le vrai monde dessiné une fois, en image fixe, animé au départ. | Presque rien. | Non (Tom) |
| C | Une photo par parcours. | Plate, un saut au passage. | Non |

## Comportement

- **Lancement** : porte baissée tant que le monde n'est pas prêt, puis elle se lève. Une seule fois.
- **Repos** : la route est dessinée sous le garage à la pose de la caméra du garage, ancrée au départ du parcours.
- **Autre parcours** (flèches de l'affiche) : la porte baisse, le monde change, elle se relève.
- **« Rouler » / « Démarrer la séance »** : porte déjà levée, le personnage sort. Plus de sonde au départ.
- **Ami rejoint depuis la porte** : il part ailleurs que mon départ, la porte baisse et se relève derrière lui. Seule exception au départ.
- **Amis en ligne** : à leurs places devant la porte, sur la vraie route (le décor peint seul disparaît). Au départ, ils se mettent en route et sortent du cadre par les côtés, avant que le personnage n'arrive à la porte ; « Annuler » les ramène (Tom, 10/12).

## Choix de Claude

- Au repos, la route est limitée à 10 images/s (30 pendant un départ), et moins si l'appareil peine (jamais figée) ; tant que la caméra du garage est immobile, elle ne se calcule que dans l'ouverture de la porte (12/12, docs/performance.md) ; elle s'arrête quand l'accueil n'est pas visible ou l'onglet est caché.
- Sans carte graphique (rendu logiciel) : pas de monde en direct, le décor peint reste et le départ passe par le blanc ; composer le monde sous le garage bloque la page des secondes (CI du 10/12).
- Mouvements réduits : le monde est dessiné sans animation et le départ garde son fondu.
- Monde indisponible (GPU perdu pour de bon) : le décor peint actuel reste, en secours.
- Sortie en cours et retour à l'accueil : la porte montre l'endroit où l'on est.

## Contraintes

- Couches (docs/architecture.md), rien dans `main.ts` ; budget de lancement à 165,0 / 165 Kio : tout va dans les modules chargés à part.
- Les deux moteurs coexistent déjà à l'accueil ; la nouveauté est qu'ils dessinent. À mesurer sur Pixel 9 et iPhone 13 avant de fusionner (docs/performance.md).
- Cinq profils : scénario `garage` étendu, joué par la CI (rendu logiciel) ; l'aspect et la fluidité se vérifient sur appareil.
- Entrée de nouveauté.

## Laissé au constructeur

Cadencement des deux canevas, placement des amis sur le relief, moment où la construction du monde démarre.
