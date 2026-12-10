# Monde vivant derrière la porte : plan

**But :** la porte du garage montre en direct le départ du parcours choisi, et on sort dedans sans rechargement.
**Spec :** [../specs/2026-12-09-porte-monde-vivant-design.md](../specs/2026-12-09-porte-monde-vivant-design.md)
**Architecture :** `app/door-world.ts` décide (porte baissée, chargement, levée, passage) ; `composition/door-world.ts` le branche sur la vue de la route et le garage ; le relais du départ n'attend plus que « la porte est ouverte ». La sonde de 0,5 s disparaît.
**Contraintes :** rien dans `main.ts` ; budget de lancement 165,0 / 165 Kio, donc aucun octet ajouté au lancement (tout passe par `garage-kit`, chargé à part).

## Points à surveiller

- Changement de monde : la vue ne se refait qu'une fois le rideau en bas (`syncViewWorld` différé).
- Accueil quitté puis revenu : pas de fermeture de porte si rien n'a changé.
- Passage par la porte : le masquage de l'accueil qui suit ne doit pas défaire la caméra de la route.
- Monde indisponible : décor peint et départ par le fondu, jamais de porte bloquée.
- Appareil lent ou mouvements réduits : pas de boucle de dessin.

## Tâches (chacune : test d'abord, puis commit)

1. **Rideau** (`render/garage/garage-doorway.ts`) : `closed` baisse même hors départ ; `shut()` ; `see` (la route derrière) et `decor` (le dehors peint) ; `down`.
2. **`DoorWorld`** (`app/door-world.ts`) : `setVisible`, `change(place?)`, `invalidate`, `tick`, `defer`, `opened()`, `pass`, `isOpen`.
3. **Cadence au repos** (`app/rest-cadence.ts`) : 30 images/s, divisées par deux (jusqu'à 5) quand les images traînent.
4. **Relais** (`app/garage-departure.ts`) : `door()?.opened()` remplace `portal` et la sonde ; `showRoad(through)`.
5. **Branchement** : `composition/door-world.ts` (remplace `door-on-world.ts`), `garage-kit.ts`, `departure-kit.ts`, `garage-view.ts`, `garage-outside.ts` (les amis restent, le décor peint s'efface), `RideView.departureAnchor(distanceM)`.
6. **Scénario `garage`, nouveauté, docs**, puis PR vers `main`.
