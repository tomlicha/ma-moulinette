# Les cabines célestes : le prix du ciel étoilé (23 décembre 2026)

L'ascenseur de la Route Arc-en-Ciel et le téléphérique de l'Alpe traversent désormais un ciel galactique. Mesures de `main` (`ec72100`) puis de la branche, en alternant, deux tours.

**Conditions** : banc `tools/perf/lift-bench.html` (vraie vue, cycliste posé à une place fixe du trajet), Chromium 1280 × 800, rendu **logiciel** (SwiftShader), `webgl=1`, serveur de dev. Les durées n'ont de sens que comparées entre elles.

## En bref

Durée médiane d'une image, en ms (les deux tours) :

| Place sur le trajet | `main` | Première version | Après correction |
|---|---|---|---|
| Ascenseur, à mi-hauteur | 383–400 | 467–483 | 400–417 |
| Téléphérique, aux trois quarts et à l'arrivée | 367–400 | 517–550 | 400–433 |

Appels de dessin après correction : 87 → 94 à mi-ascenseur, 192 → 203 à l'arrivée du téléphérique. Triangles : environ +1,6 %.

## La cause, et la preuve

La voûte étoilée est calculée au pixel sur tout l'écran, et elle était dessinée **avant** le monde : chaque pixel la payait, même sous le relief ; l'ancien ciel était dessiné en plus. Preuve en la masquant seule : 450 → 283 ms à l'ascenseur, 583 → 467 ms au téléphérique. Les particules et les planchers ne pesaient pas de façon mesurable.

## La correction

- La voûte est dessinée après le monde, au fond de l'image (`cosmic-sky.ts`, `RENDER_ORDER` et `vertexNode`) : elle ne colorie que les pixels restés libres.
- L'ancien ciel n'est plus dessiné pendant le trajet (`world.ts`, `setRide`).

Images avant et après la correction : identiques à l'œil sur les captures.

## Deuxième passe : le ciel épuré

Demande de Tom : pas de grosses planètes, un ciel étoilé de qualité. C'était aussi la pièce la plus chère. Mesurée **seule à l'écran** (tout le reste masqué), la voûte coûtait environ 220 ms par image (270 contre 50 à vide) ; les planchers une dizaine, les poussières presque rien.

- Le fond (nuit, Voie lactée, nébuleuses) est calculé **aux sommets** de la voûte, pas à chaque pixel.
- Les étoiles sont 7 000 points en un seul appel de dessin (`star-field.ts`) : seuls leurs pixels coûtent.
- Les étoiles filantes sont deux rubans de quatre sommets (`meteors.ts`), au lieu de quatre calculs par pixel du ciel.
- Planète à anneaux, lune, halo, aurore et petites planètes de la cabine : retirés.

Voûte seule après : environ 35 ms (90 contre 55). Images entières, `main` (`aeaefd9`) et branche en alternant, quatre tours, médiane :

| Place sur le trajet | `main` | Branche |
|---|---|---|
| Ascenseur, à mi-hauteur | 392 ms | 408 ms |
| Téléphérique, aux trois quarts | 500 ms | 500 ms |

L'écart de l'ascenseur est plus petit que la dispersion d'un tour à l'autre (jusqu'à 100 ms sur la même variante). Triangles : un peu moins que `main` (les nuages sont masqués en pleine nuit). Appels de dessin : 95 contre 89, et 144 contre 137.

## Construction de la vue

Montréal partage le monde des deux cabines. Profil iPad (WebKit logiciel), jusqu'à la vue construite : la première version mettait environ 10 % de plus que `main`, toute la différence dans la préparation des matériaux (126 s → 141 s).

**Cause**, en listant ce que `compileAsync` prépare avant la première image : 101 objets contre 91 sur `main`. Les cabines et la gare du haut du téléphérique, à plus de 5 km de Montréal, y étaient : leur visibilité selon la distance n'était réglée qu'à la première image dessinée, après la préparation. Les nuages de particules et le plancher-galaxie coûtent cher à préparer.

**Correction** : `World.placeCabins` règle cette visibilité avant la préparation, et la gare du haut n'est dessinée qu'à moins de 2,5 km. Restent 87 objets ; le reste se prépare ensuite, au fil de l'eau (`compileRest`). Après : `main` 125 et 137 s, branche 133 et 127 s, soit le même temps.

Sur `main`, le scénario `montreal` dépasse déjà son délai de temps en temps (sur 14 passages : 1 sur iPhone, environ 6 sur iPad).

## Pas mesuré

- Aucun appareil réel (téléphone, iPad) : la fluidité reste à y vérifier.
- WebGPU : dans ce conteneur il rend une image noire, sur `main` aussi.
