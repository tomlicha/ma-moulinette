# Personnage féminin : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** un personnage féminin (visage hors oreilles, cheveux, torse), proposé d'après le sexe Strava, choisi au vestiaire, vu partout et par les autres en ligne.

**Architecture :** les modèles restent fabriqués par `tools/assets` ; une option `figure` ne change que le visage, les cheveux et le torse, et écrit trois fichiers de plus (`avatar-f.glb`, `runner-f.glb`, `garage-f.glb`). Le choix est un champ du vestiaire (déjà synchronisé). Les personnages en scène (`Rider`, `Runner`, `GarageRider`) savent changer de modèle sans être recréés ; la salle transmet le personnage de chacun ; le serveur garde seulement une proposition tirée de Strava.

**Tech Stack :** TypeScript, three.js (WebGPU), Vitest, Playwright (tools/e2e), Cloudflare Worker + D1.

**Spec :** [docs/superpowers/specs/2026-12-13-avatar-femme-design.md](../specs/2026-12-13-avatar-femme-design.md)

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` (ESLint) ; **rien dans `src/main.ts`** ; tout nouvel objet se branche dans `src/composition/`.
- Bras, mains, jambes, bassin, chaussures, pose, foulée : **identiques** entre les deux personnages. L'oreille (`ear`) et les yeux (`buildEyes`) aussi.
- Le personnage actuel ne change pas d'un octet : `avatar.glb`, `runner.glb`, `garage.glb` régénérés doivent être identiques à ceux de main.
- Le sexe Strava n'est **jamais** gardé ni montré : seule une proposition `'f' | 'none'` est gardée côté serveur.
- Un seul modèle de garage préchargé au lancement : celui porté.
- Tests unitaires depuis **PowerShell** : `npx vitest run <chemin>` ; catalogue des nouveautés : `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false`.
- Écrans sans défilement à 844 × 390 et 915 × 412 ; iPhone bord à bord.
- Fichiers à accents : modifier avec Edit, jamais `Get-Content`/`Set-Content`.
- Les e2e ne se jouent pas en local : la PR vers main les fait jouer par la CI sur les cinq profils.

## Review Focus

1. **Ancien appareil qui réécrit le vestiaire sans `figure`** : le choix ne doit pas se perdre à la synchronisation (`mergeWardrobes` garde celui de l'autre si le gagnant n'en a pas). → test Task 2.
2. **Changer de personnage pendant que le coureur à pied du garage n'est pas encore chargé** : le coureur qui arrive doit être du bon personnage. → test Task 4.
3. **Une cycliste en ligne avant que `avatar-f.glb` soit chargé** : elle n'apparaît pas en homme puis en femme ; elle apparaît une fois le modèle prêt, et un changement de personnage en cours de sortie la refait. → test Task 6.
4. **Strava ne répond pas, ou jeton révoqué, pour un compte existant** : la proposition reste « jamais demandée », sans erreur à l'écran, et sera redemandée plus tard. → test Task 7.
5. **Message `figure` mal formé ou inconnu dans la salle** : rejeté, compté dans `rejected`, sans effet. → test Task 6.

---

### Task 1 : le modèle féminin, et la planche pour Tom

**Files :**
- Create : `tools/assets/figure.ts` (formes propres à chaque personnage)
- Modify : `tools/assets/avatar.ts` (`torsoTube`, `trapezius`, `deltoid` côté buste, `AvatarOptions`, `buildAvatar`), `tools/assets/head.ts` (visage, `hair`, `HeadOptions`, `buildHead` ; casque et casquette s'ajustent au crâne), `tools/assets/build.ts`
- Create : `src/assets/avatar-f.glb`, `src/assets/runner-f.glb`, `src/assets/garage-f.glb` (générés)
- Test : `tools/assets/figure.test.ts`, `tools/assets/head.test.ts`

**Interfaces :**
- Produces : `src/shared/figure.ts` : `export type Figure = 'm' | 'f'` et `export const isFigure = (v: unknown): v is Figure` (créé ici, utilisé par toutes les tâches suivantes) ; `AvatarOptions.figure?: Figure` ; `HeadOptions.figure?: Figure` ; les trois fichiers `*-f.glb` avec le même squelette (`SKELETON`) et les mêmes zones (`REGION`).

- [ ] **Step 1 : référence.** Choisir deux ou trois photos de vraies cyclistes (profil, dos, casque, queue de cheval sortant du casque). Les ranger dans le dossier de travail (pas dans le dépôt) et noter les cotes qu'on en tire : largeur d'épaules/hanches, taille, mâchoire, menton.
- [ ] **Step 2 : tests qui échouent** dans `tools/assets/figure.test.ts` :
  - `'le personnage f a les épaules plus étroites'` : largeur du torse (`outer`) au niveau des épaules `f < m` d'au moins 8 %.
  - `'le personnage f a la taille marquée'` : rayon latéral à la taille `f < m`, et `f` taille < `f` épaules × 0,8.
  - `'le personnage f a une poitrine'` : rayon avant du torse à hauteur de poitrine `f > m`.
  - `'mêmes jambes, mêmes bras'` : `legTube` et `armTube` donnent les mêmes rayons pour `m` et `f` sur 50 points tirés au hasard (graine fixe).
  - `'même oreille'` : `ear(x,y,z)` identique (l'oreille ne reçoit pas `figure`).
  - `'visage f plus fin'` : avec `surfaceZ`/`headSdf` de head.test.ts, largeur de mâchoire au gonion `f < m`, avancée de l'arcade `f < m`.
  - `'queue de cheval sous le casque'` : un point de `REGION.hair` existe derrière la nuque, sous le bord arrière du casque, pour `f` ; aucun pour `m`.
- [ ] **Step 3 : lancer** `npx vitest run tools/assets/figure.test.ts` → FAIL (module absent).
- [ ] **Step 4 : implémenter.** `tools/assets/figure.ts` exporte `interface FigureShape { torso: { … }; face: { … }; hair: 'short' | 'ponytail' }` et `const FIGURE: Record<Figure, FigureShape>`. Les valeurs `m` sont **exactement** les constantes d'aujourd'hui (profils `width`/`front`/`back` de `torsoTube`, bosses « pectoraux », `GONION`, `MENTON`, arcades, nez, lèvres, cheveux courts). `torsoTube(pose, shape)`, `headSdf`/`skinSdf`/`hair` reçoivent la forme (par paramètre ou fabrique, au choix). Les valeurs `f` viennent de la référence. Queue de cheval : un tube (`Tube`) lié à l'os `head`, de la nuque vers le bas et l'arrière, ~18 cm, section décroissante, `REGION.hair` ; triangles du `avatar-f.glb` à ±15 % de ceux d'`avatar.glb`.
- [ ] **Step 5 : `build.ts`** écrit aussi `avatar-f.glb`, `runner-f.glb`, `garage-f.glb` (`{ figure: 'f' }` en plus des options existantes) et affiche leurs tailles.
- [ ] **Step 6 : vérifier** `npx vitest run tools/assets` → PASS ; `npm run assets` puis `git diff --exit-code src/assets/avatar.glb src/assets/runner.glb src/assets/garage.glb` → aucune différence.
- [ ] **Step 7 : planche.** Avec tools/preview (`shot=…`), capturer côte à côte `m` et `f` : debout (garage), à vélo (vue de poursuite et de profil), en course de profil et de dos, de près et à distance de jeu. Les montrer à Tom (fichiers dans le dossier de travail, chemins complets). **STOP : on ne passe à la Task 2 qu'avec son accord ; ses remarques reviennent ici (Step 4).**
- [ ] **Step 8 : commit** `tools/assets/*`, `src/assets/*-f.glb` : « Personnage féminin : visage, cheveux et torse (modèles) ».

### Task 2 : le choix dans le vestiaire

**Files :**
- Modify : `src/domain/progress/wardrobe/saved.ts`, `src/domain/progress/wardrobe/wardrobe.ts`
- Test : `src/domain/progress/wardrobe/saved.test.ts`, `src/domain/progress/wardrobe/wardrobe.test.ts`

**Interfaces :**
- Consumes : `Figure`, `isFigure` (Task 1).
- Produces : `Wardrobe.figure?: Figure` (absent = jamais choisi, dessiné comme `'m'`). `figureOf(w: Wardrobe): Figure` et `withFigure(w: Wardrobe, f: Figure): Wardrobe` dans `wardrobe.ts`.

- [ ] **Step 1 : tests qui échouent** :
  - `checkWardrobe({ choices: {}, outfit: {}, figure: 'f' })` garde `figure: 'f'` ; `figure: 'x'` → `undefined` ; sans `figure` → pas de clé `figure`.
  - `mergeWardrobes({ …, figure: 'm' }, { …, figure: 'f' }).figure === 'm'` ; `mergeWardrobes({ choices: {}, outfit: {} }, { …, figure: 'f' }).figure === 'f'` (Review Focus 1).
  - `figureOf(EMPTY_WARDROBE) === 'm'` ; `withFigure(EMPTY_WARDROBE, 'f').figure === 'f'` ; le reste du vestiaire inchangé.
- [ ] **Step 2 : lancer** `npx vitest run src/domain/progress/wardrobe` → FAIL.
- [ ] **Step 3 : implémenter** (merge : `winner.figure ?? other.figure`). Ajouter `figure` à la synchronisation n'exige rien d'autre : `protocol.ts` valide déjà par `checkWardrobe`.
- [ ] **Step 4 : lancer** → PASS. **Commit.**

### Task 3 : charger le bon modèle, et changer de modèle sur place

**Files :**
- Modify : `src/render/core/assets.ts`, `src/render/core/garage-preload.ts`, `src/render/riders/rider.ts`, `src/render/riders/runner.ts`, `src/render/garage/garage-rider.ts`
- Test : `src/render/riders/rider.test.ts`, `src/render/riders/runner.test.ts`, `src/render/garage/garage-rider.test.ts`

**Interfaces :**
- Consumes : `Figure` (Task 2), fichiers `*-f.glb` (Task 1).
- Produces :
  - `loadRiderAssets(figure: Figure = 'm'): Promise<RiderAssets>` (un cache par personnage ; le vélo est partagé) ; `loadRunnerAvatar(figure: Figure = 'm')` ; `loadGarageAssets(figure: Figure = 'm')` ; `loadGarageRunnerAvatar(figure: Figure = 'm')` ; `loadGarageFriendAvatar()` inchangé.
  - `preloadGarageModels(doc: Document, figure: Figure = 'm'): void`.
  - `Rider.setAvatar(source: THREE.Group, kit?: Kit): void`, `Runner.setAvatar(source: THREE.Group, kit?: Kit): void`, `GarageRider.setAvatar(source: THREE.Group, kit?: Kit): void` : retirent l'ancien clone, clonent `source`, repeignent avec la même `material`, retrouvent les os, refont l'écusson (`ChestLogo`), et gardent pose, placement et animation en cours.

- [ ] **Step 1 : tests qui échouent** (sur le modèle des tests existants, qui construisent un avatar factice à squelette) : après `setAvatar(autre)`, `group` est le même objet, l'ancien maillage n'est plus dans le `group`, le nouveau l'est, la `material` est la même, et `animate`/`pose` déplacent bien les os du nouveau.
- [ ] **Step 2 : lancer** `npx vitest run src/render/riders src/render/garage` → FAIL.
- [ ] **Step 3 : implémenter.** Les tables de pose restent indexées par les `RiderAssets` du vélo (même vélo pour les deux personnages : clé = `assets.bike`).
- [ ] **Step 4 : lancer** → PASS. **Commit.**

### Task 4 : le personnage porté, partout

**Files :**
- Modify : `src/render/ride-view.ts` (`setFigure`), `src/render/garage/garage-view.ts` (`setFigure`, `create` reçoit `figure`), `src/render/riders/posed-figure.ts` (`loadPosedFigure(sport, kit, figure)`), `src/ui/progress/climb-rider.ts`, `src/render/world/marie.ts`, `src/composition/wardrobe.ts`, `src/composition/garage.ts`, `src/composition/garage-kit.ts`, et l'appel du portrait (`dressPortrait`) et de la scène du vestiaire (`ClosetDeps.stage`)
- Test : `src/render/garage/garage-view` (s'il a un test) sinon `src/composition/wardrobe.test.ts` (nouveau)

**Interfaces :**
- Consumes : Task 2 (`figureOf`), Task 3 (chargeurs, `setAvatar`).
- Produces : `RideView.setFigure(figure: Figure): Promise<void>` ; `GarageView.setFigure(figure: Figure): Promise<void>` ; `GarageView.create(canvas, figure)` ; `w.figure(): Figure` dans `Wiring` (lu dans le vestiaire gardé).

- [ ] **Step 1 : tests qui échouent** (`src/composition/wardrobe.test.ts`, avec des vues factices comme `door-world.test.ts`) :
  - au changement du vestiaire de `m` à `f`, `rideViews.view.setFigure('f')` et `garage.setFigure('f')` sont appelés une fois ; un changement de maillot seul ne les appelle pas.
  - Review Focus 2 : `GarageView.setFigure('f')` pendant que le coureur à pied charge → le coureur qui arrive est construit avec la source `f` (charger avec la figure **au moment où la promesse se résout**, ou appeler `setAvatar` à l'arrivée).
- [ ] **Step 2 : lancer** → FAIL.
- [ ] **Step 3 : implémenter.** `composeWardrobe` retient la dernière figure et n'appelle `setFigure` que si elle change ; une vue neuve (`rideViews` `ready`) reçoit la figure courante. `composeGarage` passe `figureOf(vestiaire gardé)` à `preloadGarageModels` et à `GarageView.create` (le vestiaire se lit en JSON dans `w.prefs` : ne pas importer le catalogue, budget du lancement). Portrait, scène du vestiaire, grimpeur de la progression : `loadPosedFigure(sport, kit, figure)`. Marie : construite avec `loadRiderAssets('f')`.
- [ ] **Step 4 : lancer** `npx vitest run src/composition src/render` → PASS ; `npm run typecheck` et `npm run lint` → propres. Vérifier le budget de lancement (outil existant du projet) : pas d'octet de plus dans le morceau de démarrage, sinon le dire.
- [ ] **Step 5 : commit.**

### Task 5 : la bascule Homme / Femme du vestiaire

**Files :**
- Modify : `src/ui/progress/closet-screen.ts`, `src/ui/progress/closet.css`, `src/ui/progress/closet-model.ts`, `src/composition/progress-kit.ts`
- Test : `src/ui/progress/closet-model.test.ts`

**Interfaces :**
- Consumes : `withFigure`, `figureOf` (Task 2).
- Produces : `ClosetContent.figure: Figure` ; `ClosetDeps.chooseFigure(f: Figure): void` ; `ClosetDeps.stage(canvas, outfit, sport, figure)`.

- [ ] **Step 1 : test qui échoue** : le modèle du vestiaire expose la figure courante ; `chooseFigure('f')` enregistre `withFigure(…, 'f')` par le `WardrobeKeeper`.
- [ ] **Step 2 : lancer** → FAIL. **Step 3 : implémenter** : deux boutons « Homme » / « Femme » (`aria-pressed`) dans `.cl-head`, à côté du titre, même style que l'interrupteur Vélo / Course du garage ; la scène du vestiaire refait son personnage avec `setAvatar`. Tient sans défilement à 844 × 390.
- [ ] **Step 4 : lancer** → PASS. **Commit.**

### Task 6 : les autres te voient avec ton personnage

**Files :**
- Modify : `src/infra/net/group-protocol.ts`, `src/server/room.ts`, `src/infra/net/world-client.ts`, `src/render/riders/others.ts`, `src/render/ride-view.ts` (construction d'`OthersLayer`), `src/composition/` (module qui relie `world-client` au vestiaire)
- Test : `src/infra/net/group-protocol.test.ts`, `src/server/room.test.ts`, `src/infra/net/world-client.test.ts`, `src/render/riders/others.test.ts` (nouveau si absent)

**Interfaces :**
- Consumes : `Figure`, `isFigure`.
- Produces :
  - client → serveur `{ type: 'figure', figure: Figure }` (envoyé à `welcome` si `'f'`, et à chaque changement) ;
  - serveur → clients `{ type: 'figure', slot: number, figure: Figure }` ; `welcome.members[]` et `join` portent `figure` quand c'est `'f'` ;
  - `Member.figure?: Figure` (gardé par `save`, rendu par `restore`) ;
  - `WorldClient.setFigure(f: Figure): void` ; `RemoteRiderView.figure: Figure` ;
  - `new OthersLayer(assets, layout, laneM, loadAssets: (f: Figure) => Promise<RiderAssets>)`.

- [ ] **Step 1 : tests qui échouent** :
  - `parseClientMessage('{"type":"figure","figure":"f"}')` → le message ; `"figure":"x"` → `undefined` (Review Focus 5).
  - salle : après `figure f` de A, B reçoit `{ type: 'figure', slot: A, figure: 'f' }` ; un nouveau venu C reçoit `figure: 'f'` pour A dans `welcome` ; `save` a été appelé avec `figure: 'f'`.
  - `WorldClient` : `riders()` donne `figure: 'f'` pour A après `welcome`/`join`/`figure` ; `'m'` sinon ; `setFigure('f')` avant la connexion part au `welcome`.
  - `OthersLayer` (Review Focus 3) : une `RemoteRiderView` `f` n'est pas dessinée tant que `loadAssets('f')` n'est pas résolu, puis l'est avec ces assets ; si sa figure change, son `Rider` reçoit `setAvatar`.
- [ ] **Step 2 : lancer** → FAIL. **Step 3 : implémenter.** **Step 4 : lancer** → PASS. **Commit.**

### Task 7 : la proposition tirée de Strava (serveur)

**Files :**
- Create : `worker/migrations/0017_figure_hint.sql` : `ALTER TABLE users ADD COLUMN figure_hint TEXT;` (`NULL` = jamais demandé, `'f'` = proposer, `'none'` = rien à proposer ou déjà répondu)
- Modify : `src/infra/export/strava/api.ts` (`Tokens.sex`, `fetchAthleteSex`), `src/infra/export/strava/relay.ts` (extraire `freshTokens`), `src/server/accounts.ts`, `src/server/user-strava.ts`, `worker/account-store.ts` (ou le fichier du `AccountStore` D1), `public/confidentialite.html`
- Test : `src/server/accounts.test.ts`, `src/server/user-strava.test.ts`, `src/infra/export/strava/api.test.ts`, `worker/account-store.test.ts`

**Interfaces :**
- Produces :
  - `Tokens.sex?: 'M' | 'F'` (lu dans `athlete.sex` à l'échange ; `keptTokens` ne le garde pas) ;
  - `fetchAthleteSex(accessToken: string, f: Fetch): Promise<'M' | 'F' | undefined>` (`GET https://www.strava.com/api/v3/athlete`) ;
  - `export async function freshStravaTokens(store, cfg, f, now, force?): Promise<Tokens | undefined>` (sorti de `relay.ts`, que le relais réutilise) ;
  - `AccountStore.figureHint(userId): Promise<'f' | 'none' | null>` ; `AccountStore.setFigureHint(userId, hint: 'f' | 'none'): Promise<void>` ;
  - `GET /api/strava/figure-hint` → `{ figure: 'f' | null }` ; `POST /api/strava/figure-hint` (en-tête anti-CSRF) → `{ ok: true }`, met `'none'` ;
  - `dev-login` accepte `sex: 'F'` et pose alors `'f'` à la création du compte de développement (pour l'e2e).

- [ ] **Step 1 : tests qui échouent** :
  - `exchangeCode` avec `athlete.sex: 'F'` → `tokens.sex === 'F'` ; `keptTokens(tokens)` n'a pas `sex`.
  - callback, compte neuf, `sex: 'F'` → `figure_hint = 'f'` ; `sex: 'M'` ou absent → `'none'` ; compte existant à `NULL` qui se reconnecte → pris de `sex` ; compte à `'none'` → inchangé.
  - `GET figure-hint` : `'f'` → `{ figure: 'f' }` ; `'none'` → `{ figure: null }` sans appel à Strava ; `NULL` avec jetons → appelle `GET /athlete` une fois et enregistre ; Strava en erreur (500, 401) → `{ figure: null }`, reste `NULL` (Review Focus 4) ; sans compte → 401.
  - `POST figure-hint` sans l'en-tête → 403 ; avec → `'none'`.
  - `account-store.test.ts` : la migration s'applique ; suppression du compte → rien ne reste (déjà couvert par `ON DELETE CASCADE` : la colonne est dans `users`).
- [ ] **Step 2 : lancer** `npx vitest run src/server src/infra/export/strava worker` → FAIL.
- [ ] **Step 3 : implémenter.** Vérifier sur la doc Strava (https://developers.strava.com/docs/reference/#api-Athletes-getLoggedInAthlete) que la portée `activity:write` suffit pour `GET /athlete` et que `sex` y figure ; sinon le dire à Tom avant d'aller plus loin (ne pas élargir la portée sans lui).
- [ ] **Step 4 : `public/confidentialite.html`** : une phrase dans la partie Strava : « Ma Moulinette lit le sexe indiqué sur ton profil Strava pour te proposer un personnage ; il n'est ni gardé ni montré à personne. »
- [ ] **Step 5 : lancer** → PASS. **Commit.**

### Task 8 : la proposition à l'écran

**Files :**
- Modify : `src/infra/net/account.ts` (`fetchFigureHint`, `dismissFigureHint`), `src/ui/account/account-chip.ts` (fenêtre du nom), `src/ui/account/account.css`, un module de `src/app/` pour la décision (`figure-offer.ts`), `src/composition/` (module du compte)
- Create : `src/app/figure-offer.ts`, `src/ui/account/figure-dialog.ts`
- Test : `src/app/figure-offer.test.ts`, `src/infra/net/account.test.ts`

**Interfaces :**
- Consumes : routes de la Task 7, `withFigure`/`figureOf` et `Wardrobe.figure` (Task 2).
- Produces : `class FigureOffer` (horloge et réseau injectés) : `decide(user: User, wardrobe: Wardrobe, hint: 'f' | null): 'in-name-dialog' | 'ask' | 'nothing'`. Règle : nom pas encore validé → `'in-name-dialog'` ; sinon `hint === 'f'` et `wardrobe.figure === undefined` → `'ask'` ; sinon `'nothing'`.

- [ ] **Step 1 : tests qui échouent** : les trois branches de `decide` ; après réponse (« Essayer » ou « Garder le mien », ou validation de la fenêtre du nom), `dismissFigureHint` est appelé une fois ; « Essayer » enregistre `figure: 'f'`, « Garder le mien » enregistre `figure: 'm'`.
- [ ] **Step 2 : lancer** → FAIL.
- [ ] **Step 3 : implémenter.** Fenêtre du nom : sous le champ, « Ton personnage » et deux vignettes (portrait `m` / `f`, rendus par `rider-portrait-render` ou images fixes générées une fois), présélection `f` si la proposition l'est, sinon la figure du vestiaire ; « Valider » enregistre le nom puis la figure ; la note dit « Proposé d'après Strava ». Petite fenêtre `figure-dialog.ts` pour les comptes existants : titre « Une cycliste au départ ? », les deux vignettes, « Essayer » / « Garder le mien ». Les deux en plein écran sur iPhone, sans défilement à 844 × 390.
- [ ] **Step 4 : lancer** → PASS ; `npm run typecheck`, `npm run lint`. **Commit.**

### Task 9 : nouveauté, scénario e2e, spec du compte, PR

**Files :**
- Create : `src/domain/whatsnew/catalog/2026-12-13-personnage-feminin.ts`
- Modify : `tools/e2e/scenarios/progress.cjs` (vestiaire), `tools/e2e/scenarios/account.cjs` (fenêtre du nom), `docs/design/compte.md`

- [ ] **Step 1 : nouveauté** (copier un voisin) : `kind: 'new'`, `title: 'Une cycliste au départ'`, `text: 'Tu peux rouler avec un personnage de femme : il est proposé d’après ton profil Strava et se change au vestiaire.'`, `icon` du vestiaire, `target` : le vestiaire. Pas `featured` si une autre l'est déjà. `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false` → PASS.
- [ ] **Step 2 : e2e** (`openPage`/`newContext` de `tools/e2e/lib.cjs`, jamais d'appareil fixé) : `progress` : ouvrir le vestiaire, toucher « Femme », la bascule est `aria-pressed`, le vestiaire gardé a `figure: 'f'`, recharger : toujours « Femme » ; aucune erreur de console. `account` : `dev-login` avec `sex: 'F'` → la fenêtre du nom montre « Femme » présélectionné ; valider → `figure: 'f'` ; la proposition n'est plus faite au rechargement.
- [ ] **Step 3 : `docs/design/compte.md`** : une ligne de décision datée du 13/12 (personnage proposé d'après Strava, validé par le coureur, sexe non gardé) ; la salle transmet le personnage.
- [ ] **Step 4 : tout lancer** : `npx vitest run`, `npm run typecheck`, `npm run lint` → propres.
- [ ] **Step 5 : commit, push, PR vers main** (jamais vers une autre branche). Corps : ce qui change pour le cycliste, « entrée de nouveauté ajoutée : Une cycliste au départ », profils e2e joués par la CI, ce qui reste à vérifier sur appareil réel (rendu du personnage sur iPhone et Pixel, connexion Strava réelle d'une athlète « F »).
