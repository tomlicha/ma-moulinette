# L'étape supérieure : lumière, facettes, densité

19 décembre 2026. Taille : petit projet (rendu seul, trois volets).

## Intention

Rien ne gêne Tom dans le rendu actuel : il veut **passer à l'étape supérieure**. Plus de détails en restant low poly, plus de contraste, une scène plus dense, sans perdre en fluidité.

- **But** : la lumière sculpte les facettes, chaque facette a sa nuance, les abords de la route sont fournis.
- **Hors sujet** : textures photo, plus de polygones par objet, post-traitement (bloom, occlusion à l'écran), nouveaux modèles 3D en dehors des buissons.
- **Raté si** : l'herbe paraît « pourrie » (olive, brun terne), les arbres sont trop sombres, les herbes hautes cachent le sol, ou la cadence régulière de l'Intel UHD 630 se perd.

## Façons de faire envisagées

Montrées sur captures réelles du Col des Érables (1,5 km, 6 km, 12 km), avant et après :

| | Direction | Coût | Gain |
|---|---|---|---|
| A | Lumière et contraste : soleil plus fort, lumière du ciel plus faible, brume plus légère | nul | faces à l'ombre lisibles, facettes nettes, montagnes moins délavées |
| B | Matières à facettes : une nuance par triangle sur les couronnes, ombrage peint plus marqué, bitume plus profond | nul (couleurs préparées une fois) | les arbres prennent du grain sans un polygone de plus |
| C | Densité : plus d'herbes et de fleurs sur une bande plus large, buissons bas, plus d'arbres isolés et de rochers dans les prés | +15 à 20 % de triangles | le pré n'est plus vide |

**Retenu par Tom : A + B + C**, avec deux retouches demandées sur les captures :

- **Herbe fraîche partout** (deux fois « trop pourri ») : verts francs, plaques sèches deux fois moins marquées, litière d'érable dorée et non brune. S'applique à tout le monde, pas à une seule direction.
- **Herbes hautes plus basses** (≈ 55 % de leur hauteur actuelle) et **arbres moins sombres** que le premier essai.

## Valeurs de référence

L'essai est sur la branche locale `essai-etape-graphique` (commit `9af346c`, worktree `zwift-2-look`, paramètre `?look=lmd`). **Ses valeurs font foi** ; les captures validées sont celles de la dernière passe (« A + B + C, retouché »).

- **Lumière (jour)** : soleil 2,7 → 4,0 ; ciel 2,0 → 1,3 ; `hemiSky` `0xb8d4ff`, `hemiGround` `0x6a8a52` ; brume 0,00013 → 0,00009 ; exposition 1,06 (rendu `NeutralToneMapping` gardé).
- **Herbe** : `grassDark` `0x4fa63a`, `grassLight` `0x9fdc58`, `grassDry` `0xb2de68`, `forestFloor` `0x3a8f48`, `leafLitter` `0xd99a3e` ; plaques sèches 0,55 → 0,3 ; litière sous les érables 0,55 → 0,25 ; touffes moins tirées vers le sec (0,6 → 0,25).
- **Facettes** : nuance aléatoire par triangle, ±20 % sur les feuillus proches, ±18 % lointains, ±16 % sur les sapins proches, ±14 % lointains ; ombrage des couronnes `(0,76 + 0,4·haut) × (0,86 + 0,18·dessus)`.
- **Bitume** : `road` `0x62687c`.
- **Densité (ordinateur)** : tentatives d'herbes 900 → 3200, places 4500 → 16 000 ; bande 40 → 80 m ; portée 90 → 150 m ; hauteur des touffes × 0,55. Arbres : chance de base au pré 0,04 → 0,09, bord de route 0,3 → 0,55 ; tentatives 130 → 170, places 4500 → 6500. Rochers : tentatives 14 → 30, places 1200 → 2400. **Buissons** : 40 % des feuillus hors forêt deviennent un buisson (échelle 0,28 à 0,46, enfoncé pour que la couronne touche le sol).

## Contraintes

- Fluidité : mesurer avant et après avec `tools/perf` sur l'Intel UHD 630, **à la régularité** (`uneven`, images en retard) et non à la moyenne, sur Col des Érables, Montréal, Tremblant et l'Alpe ; une mesure à la fois, quand aucune autre session ne mesure. L'essai n'a été mesuré que sur le GPU dédié (plafonné à 60, non concluant).
- Aucun bruit calculé au pixel ajouté ; aucun téléchargement ; rien ajouté au lancement (budget de 165 Kio saturé : si ça déborde, c'est la décision de Tom).
- Cinq profils de test (`CLAUDE.md`) et une entrée de nouveauté `improved`.
- Rien dans `main.ts` ; les valeurs vivent où elles sont aujourd'hui (`palette.ts`, `ambiance.ts`, `decor.ts`, `terrain.ts`), sans paramètre `look`.

## Écarts à la construction (mesures et captures)

- **Densité modérée sur ordinateur** : mesurée sur l'Intel UHD 630, la densité de l'essai faisait trois fois plus d'images de plus de 33 ms sur l'Alpe. Les herbes en étaient la cause (`docs/performance.md`). Retenu : herbes 1 500 essais par morceau, 7 500 places, portée 100 m, bande 60 m ; arbres 150 essais, chance au pré 0,065, au bord de la route 0,45 ; rochers 22 essais. Buissons, hauteur des herbes, lumière et facettes inchangés. Profil `low` dans la même proportion : 530 essais, 3 000 places, portée 90 m, bande 50 m.
- **Couchant** : la moitié du renforcement du jour (soleil 3,85, ciel 1,65), et non la proportion entière : ses longues ombres viraient au bleu-noir sur toute la route.
- **Hiver** : il y avait déjà des herbes et des fleurs sur la neige ; trois fois plus nombreuses, elles se voyaient. Elles ne poussent plus sous la neige (décor et lisière des abords).

## Laissé à la construction (mes choix, à corriger si besoin)

- **Profil `low` (tactiles)** : A et B tels quels (gratuits) ; C à moitié : herbes ×2 au lieu de ×3,5, bande 60 m, buissons gardés, arbres et rochers inchangés. À mesurer sur le profil des écrans tactiles.
- **Si C coûte trop sur l'Intel** : réduire d'abord la portée des herbes (150 → 120 m), puis leur nombre ; jamais A ni B.
- **Couchant** : même écart soleil/ciel que le jour, en proportion ; **nuit** inchangée (la lumière y est déjà réglée pour la route arc-en-ciel).
- **Montagnes du fond** (`mountainGrass`, encore ternes sur les captures) : rafraîchies dans le même sens que l'herbe, sans changer de teinte.
- **Autres parcours** : la palette est commune, donc l'herbe change partout ; vérifier sur captures Montréal, Tremblant (hiver compris : pas de buissons ni d'herbes sur la neige, comme aujourd'hui) et l'Alpe, et retoucher seulement si quelque chose jure.
- **Contraste du coureur** : non touché ; vérifier sur captures qu'il ne paraît pas brûlé sous le soleil plus fort.
- La nuance par triangle est tirée d'une graine fixe : même arbre à chaque chargement (test unitaire). Les tests existants de `decor.test.ts` (hiver, quantités) suivent les nouvelles capacités.
- Le garage, dont la porte ouvre sur le monde, hérite des changements ; une capture suffit à le vérifier.
