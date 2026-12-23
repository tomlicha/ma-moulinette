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

## Construction de la vue

Montréal partage le monde des deux cabines. Profil iPad (WebKit logiciel), jusqu'à la vue construite : 135 et 127 s sur `main`, 143 et 148 s sur la branche. L'écart est dans la préparation des matériaux (126 s → 141 s, un tour). **Cause non établie.** Le scénario `montreal` dépasse déjà son délai sur iPad avec `main`.

## Pas mesuré

- Aucun appareil réel (téléphone, iPad) : la fluidité reste à y vérifier.
- WebGPU : dans ce conteneur il rend une image noire, sur `main` aussi.
