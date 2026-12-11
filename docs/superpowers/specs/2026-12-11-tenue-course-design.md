# Une tenue pour la course à pied

Statut : approuvé par Tom le 2026-12-11 (« pièces communes, tenues séparées, vas-y »).

## Pourquoi

Quand Tom choisit « Course à pied » dans le garage, le personnage doit s'habiller en coureur. Aujourd'hui il y a une seule
tenue (onze emplacements, tous pensés pour le vélo) qui n'habille que le cycliste ; le coureur à pied (`runner.glb`) court
toujours dans les couleurs d'origine, même avec un maillot ou des chaussures gagnés. `docs/design/defis.md` le dit : « La
course à pied n'est pas habillée ».

## Ce que ça fait

1. **Une tenue par sport.** Choisir « Course à pied » dans le garage met la tenue de course sur le personnage : dans le
   garage, sur la route et sur le portrait. Revenir au vélo remet la tenue du vélo. Les deux sont gardées.
2. **Six emplacements en course** : maillot, short (cuissard), casquette (emplacement « casque »), verres, chaussures
   (la tige des chaussures de course), chaussettes. Pas de gants (mains nues), cadre, guidoline, selle, pneus.
3. **Les pièces sont communes.** Un maillot ou des chaussures gagnés par niveau ou par défi se portent dans les deux
   tenues. La pièce « casque » peint la casquette en course. Le catalogue, les niveaux et les défis ne changent pas.
4. **L'écran « Ma tenue » suit le sport du garage** : coureur et six emplacements en course, cycliste et onze à vélo.
5. **Migration** : la tenue actuelle devient la tenue du vélo. Une tenue de course vide = les couleurs d'origine du
   coureur, comme aujourd'hui, jusqu'à ce que Tom la change. Rien n'est perdu, l'ancien format reste lisible.

## Hors périmètre

- Pièces propres à la course (débardeurs, etc.) : écartées par Tom, elles doubleraient le catalogue.
- Les autres coureurs en ligne voient toujours la tenue d'origine (morceau 3 de `defis.md`, inchangé).
- Pas de tenue par parcours ou par séance : seulement par sport.

## Approches considérées

| | Pour | Contre |
|---|---|---|
| **A. Tenues séparées, pièces communes (retenue)** | pas de catalogue en double, aucune pièce inutile pour qui ne pratique qu'un sport, donnée presque inchangée | une pièce « vélo seulement » (cadre…) reste invisible en course |
| B. Pièces propres à chaque sport | vraie garde-robe de coureur | catalogue et niveaux à doubler, pièces gagnées inutilisables si on ne fait qu'un sport |
| C. Une seule tenue pour les deux sports | rien à coder côté donnée | ne répond pas à la demande : la tenue ne change pas |

## Conception

**Donnée** (`domain/progress/wardrobe/saved.ts`, `pieces.ts`, `wardrobe.ts`)
- `Wardrobe` gagne `runOutfit?: Record<string, string | undefined>` ; `outfit` reste la tenue du vélo. `checkWardrobe`
  accepte son absence. `mergeWardrobes` : `winner` l'emporte pour chaque tenue, comme aujourd'hui.
- `RUN_SLOTS = ['jersey', 'shorts', 'helmet', 'lens', 'shoe', 'sock']`. `slotsOf(sport)`.
- `wear(wardrobe, rewards, slot, pieceId, sport)` et `paintsOf(outfit)` : le premier écrit dans la tenue du sport, le second
  reste pur. `choose` (pièce prise à un niveau) et `wear` portent la pièce dans la tenue du sport en cours si
  l'emplacement y existe, sinon dans celle du vélo (un cadre gagné en mode course va sur le vélo).
- `Sport` (`'bike' | 'run'`) existe déjà (`app/settings-store.ts`) ; le domaine reçoit le sien, sans dépendre de `app/`.

**Rendu** (`render/`)
- `RideView.dress(kit)` peint le cycliste **et** le coureur ; le coureur reçoit le kit de la course. Un coureur chargé
  après coup (premier passage en course) est habillé à son arrivée.
- Garage : en mode course, le personnage porte la casquette et les chaussures de course (le garage montre aujourd'hui le
  cycliste à casque qui trottine). Le modèle `runner.glb` a le même squelette que `garage.glb` : `GarageRider` bascule
  d'un modèle à l'autre selon le sport. Chargement à la première bascule, pas au lancement.
- Portrait et miroir du vestiaire (`rider-portrait-render.ts`, `rider-stage.ts`) : le coureur à pied en course, le
  cycliste sinon.

**Composition** (`composition/wardrobe.ts`, `garage-kit.ts`, `progress-kit.ts`)
- La tenue appliquée est celle du sport du garage (`devicesView.sport`) ; un changement de sport ou de tenue redessine
  garage, vue de sortie et portrait. Rien dans `main.ts`.

**Écran** (`ui/progress/closet-*.ts`) : la liste d'emplacements et le miroir suivent le sport ; un test par sport.

## Contraintes

- Budget du lancement : 165 Kio, quasi saturé. Le catalogue des pièces et `runner.glb` restent chargés à la demande ;
  au lancement, seule la forme de `Wardrobe` grandit (quelques octets).
- Cinq profils (desktop, mac, pixel9, iphone13, ipad) pour le scénario e2e du parcours complet.
- Entrée « Nouveautés » : oui, c'est visible (« ton coureur à pied a sa propre tenue »).

## Laissé au réalisateur

- Comment `GarageRider` porte deux modèles (deux clones dont un caché, ou un remplacement) : le plus simple qui garde
  l'animation du trot et les accessoires (ceinture, capteur de foulée, carton).
- Si la casquette ne se peint pas bien avec `helmet` / `helmetAlt` : ajuster `tools/assets/head.ts` et régénérer
  `runner.glb`. Les zones existent déjà dans `capRegion` ; le risque est faible.
- Cadrage du coureur dans le miroir et sur le portrait.
