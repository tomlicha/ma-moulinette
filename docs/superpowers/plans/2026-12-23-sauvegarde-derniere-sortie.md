# Sauvegarde de la dernière sortie : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** garder dans D1 le fichier FIT de la dernière sortie de chaque compte, et le rendre depuis l'accueil (téléchargement ou nouvel envoi).

**Architecture:** une table `user_last_ride` (une ligne par compte, FIT en BLOB) et trois routes `/api/last-ride`. `RideExport` publie chaque sortie terminée ; `LastRideBackup` la garde sur l'appareil jusqu'à ce que le serveur l'ait reçue. Une pastille « Dernière sortie » de l'accueil ouvre une fenêtre qui réutilise les envois de `RideExport`.

**Tech Stack:** TypeScript, Cloudflare Workers et D1, Vite, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-sauvegarde-derniere-sortie-design.md`

## Global Constraints

- Une sortie de moins de **120 s** de chronomètre (`timerS`) ne remplace rien.
- FIT de **1 500 000 octets** au plus (une ligne D1 est limitée à 2 Mo).
- Sans compte : aucun appel réseau, rien ne change à l'écran.
- Jamais d'envoi vers une plateforme sans un clic.
- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; horloge, stockage et réseau injectés ; un test à côté.
- Code chargé à part de tout ce qui n'est pas nécessaire au lancement (`npm run budget`).
- Cinq profils : `desktop`, `mac`, `pixel9`, `iphone13`, `ipad` ; cibles tactiles de 44 px.
- Textes en français, tutoiement.

## Review Focus

1. Retour au calme de 3 min après un envoi raté, sans quitter la sortie : la vraie sortie doit rester sauvegardée (tâche 2).
2. Appareil dont l'horloge avance d'un an : sa sauvegarde est refusée, elle ne bloque pas les suivantes (tâche 1).
3. Appareil partagé : une sauvegarde en attente du compte A ne part jamais vers le compte B (tâche 2).
4. Stockage de l'appareil plein ou bloqué : la sortie part quand même depuis la mémoire (tâche 2).
5. Renvoi à Strava d'une sortie déjà arrivée : « déjà envoyée », pas de doublon (tâche 3).

---

### Task 1: Serveur

**Files:**
- Create: `src/domain/progress/last-ride.ts`, `src/server/last-ride.ts`, `worker/last-ride-store.ts`, `worker/migrations/0022_user_last_ride.sql`
- Modify: `worker/app.ts` (à côté de `createRides`)
- Test: `src/domain/progress/last-ride.test.ts`, `src/server/last-ride.test.ts`, `worker/last-ride-store.test.ts`

**Interfaces:**
- Produces, dans `domain/progress/last-ride.ts` :
  - `LAST_RIDE_MIN_S = 120`, `LAST_RIDE_MAX_BYTES = 1_500_000`, `LAST_RIDE_PATH = '/api/last-ride'`
  - `interface LastRideMeta { startMs: number; endMs: number; timerS: number; name: string; description: string; sport?: 'run' }`
  - `interface SavedRide extends LastRideMeta { fit: Uint8Array }`
  - `supersedes(next: LastRideMeta, current: LastRideMeta | undefined): boolean` : départ plus récent, ou même départ et fin plus tardive
  - `checkLastRideMeta(raw: unknown, nowMs: number): LastRideMeta | undefined` : champs connus seulement ; `name` 1 à 200 caractères, `description` 500 au plus, `startMs <= nowMs + 86_400_000`, `endMs > startMs`
- Produces, dans `server/last-ride.ts` :
  - `interface LastRideStore { put(userId: string, meta: LastRideMeta, fit: Uint8Array): Promise<boolean>; meta(userId: string): Promise<LastRideMeta | undefined>; fit(userId: string): Promise<Uint8Array | undefined> }`
  - `createLastRide(accounts, store: LastRideStore, now?: () => number): (req: Request) => Promise<Response | undefined>`
- Routes :
  - `POST /api/last-ride`, corps `LastRideMeta & { fit: base64 }` : `200 {saved}`, `400 invalid_ride`, `413 too_large`, `422 too_short`
  - `GET /api/last-ride` : `200 {ride: LastRideMeta | null}`
  - `GET /api/last-ride/fit` : octets (`application/octet-stream`), ou `404`
  - `401` sans session ; `403` sur un POST sans en-tête CSRF ; `cache-control: no-store` partout

- [ ] **Step 1: Écrire les tests** (le magasin sur `sqliteD1` avec les migrations `0003` et `0022`, comme `ride-store.test.ts`)

```ts
// worker/last-ride-store.test.ts
it('garde une seule sortie par compte, la plus récente', async () => {
  expect(await s.put('u1', meta(START, START + 600_000), bytes(1))).toBe(true);
  expect(await s.put('u1', meta(START - 1000, START + 900_000), bytes(2))).toBe(false); // arrivée en retard
  expect(await s.put('u1', meta(START, START + 300_000), bytes(3))).toBe(false); // même départ, plus courte
  expect(await s.put('u1', meta(START, START + 900_000), bytes(4))).toBe(true);
  expect(await s.fit('u1')).toEqual(bytes(4));
  expect(await s.fit('u2')).toBeUndefined();
});
it('part avec le compte', async () => {
  // après DELETE FROM users WHERE id = 'u1' : meta('u1') et fit('u1') sont undefined
});

// src/server/last-ride.test.ts
it('refuse une sortie de moins de 2 minutes', ...)        // timerS 119 -> 422 too_short ; 120 -> 200 {saved: true}
it('refuse une date dans le futur', ...)                  // startMs = now + 2 jours -> 400 invalid_ride, puis une sortie normale -> saved
it('refuse un fichier trop gros', ...)                    // 1_500_001 octets -> 413
it('ne sert rien sans session ni sans en-tête CSRF', ...) // 401, 403
it('rend les métadonnées puis le fichier du seul compte connecté', ...)
```

- [ ] **Step 2:** `npx vitest run last-ride` : échec, modules absents.
- [ ] **Step 3: Migration**

```sql
-- Dernière sortie de chaque compte (src/server/last-ride.ts) : son fichier FIT, pour le retrouver après un export raté.
CREATE TABLE IF NOT EXISTS user_last_ride (
  user_id     TEXT    PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  start_ms    INTEGER NOT NULL,
  end_ms      INTEGER NOT NULL,
  timer_s     INTEGER NOT NULL,
  name        TEXT    NOT NULL,
  description TEXT    NOT NULL,
  sport       TEXT,
  fit         BLOB    NOT NULL
);
```

- [ ] **Step 4:** Écrire les trois modules et la route. `put` : un seul `INSERT … ON CONFLICT (user_id) DO UPDATE … WHERE … RETURNING 1` qui porte la règle de `supersedes`. D1 rend un BLOB en tableau de nombres : relire avec `new Uint8Array(row.fit)`. Base64 : reprendre `fitBytes` de `server/activity-upload.ts`.
- [ ] **Step 5:** `npx vitest run last-ride && npm run typecheck && npm run lint` : tout passe.
- [ ] **Step 6: Vérifier le BLOB dans le vrai D1 local** (le SQLite de Node ne le prouve pas) : `npx wrangler d1 migrations apply DB --local -c wrangler.app.toml`, lancer `npm run dev:api` avec `DEV_LOGIN=1`, puis POST et `GET /fit` avec `curl` : les octets relus sont identiques.
- [ ] **Step 7:** Commit « Dernière sortie : table D1 et routes ».

### Task 2: Attente sur l'appareil et envoi

**Files:**
- Create: `src/infra/net/last-ride.ts`, `src/app/last-ride-backup.ts`
- Test: `src/app/last-ride-backup.test.ts`

**Interfaces:**
- Consumes: `LastRideMeta`, `SavedRide`, `supersedes`, `LAST_RIDE_MIN_S`, `LAST_RIDE_PATH` (tâche 1).
- Produces:
  - `interface LastRideApi { save(ride: SavedRide): Promise<'done' | 'refused'>; meta(): Promise<LastRideMeta | undefined>; fit(): Promise<Uint8Array | undefined> }` ; `createLastRideApi(f?: typeof fetch): LastRideApi`. `refused` : 400, 413, 422 ; tout autre échec lève une erreur (on réessaiera).
  - `type BackupAccount = { kind: 'signed-in'; id: string } | { kind: 'signed-out' } | { kind: 'unknown' }`
  - `class LastRideBackup extends TypedEmitter<{ changed: [] }>` avec `constructor({ api, store: KeyValueStore, log })`, `setAccount(a: BackupAccount): Promise<void>`, `offer(ride: SavedRide, outing: number): Promise<void>`, `flush(): Promise<void>`, `latest(): LastRideMeta | undefined`, `load(): Promise<SavedRide | undefined>`
- `setAccount` avec un compte relit `meta()` puis fait `flush()` : c’est le « lancement suivant » de la spec, et ce qui montre la sortie d’un autre appareil.
- Clés : `mamoulinette.lastride.owner` (dernier compte connecté ; gardé si `unknown`, effacé si `signed-out`), `mamoulinette.lastride.pending` (`{ owner, ride }`, `fit` en base64).

- [ ] **Step 1: Écrire les tests** (API et stockage faux)

```ts
it('envoie la sortie puis vide l’attente')
it('garde la sortie si l’envoi échoue, et la renvoie au flush suivant')   // et après une nouvelle instance sur le même stockage
it('abandonne une sortie refusée par le serveur')
it('ne garde rien sans compte')                                          // signed-out : api.save jamais appelé, pending absent
it('garde la sortie quand le serveur est injoignable au lancement')      // unknown après signed-in : mise en attente pour le même compte
it('n’envoie jamais l’attente d’un compte à un autre')                   // u1 en attente, puis u2 : save jamais appelé, attente effacée
it('ne laisse pas un retour au calme remplacer la sortie')               // offer(60 min, outing 1), offer(3 min plus récent, outing 1) -> ignorée ; outing 2 -> acceptée
it('envoie depuis la mémoire si le stockage refuse l’écriture')
it('latest et load prennent la plus récente, attente ou serveur')
```

- [ ] **Step 2:** `npx vitest run src/app/last-ride-backup` : échec.
- [ ] **Step 3:** Écrire les deux modules. `offer` écarte `timerS < 120`, puis une sortie de même `outing`, d'un autre départ et plus courte que la précédente proposée. Un seul envoi à la fois ; une sortie proposée pendant un envoi part ensuite et n'est pas effacée par l'accusé de la précédente.
- [ ] **Step 4:** `npx vitest run src/app/last-ride-backup && npm run lint` : passe.
- [ ] **Step 5:** Commit « Dernière sortie : attente sur l'appareil et envoi au compte ».

### Task 3: `RideExport` publie les sorties et renvoie une sauvegarde

**Files:**
- Modify: `src/app/ride-export.ts`
- Test: `src/app/ride-export.test.ts`

**Interfaces:**
- Consumes: `SavedRide`, `LAST_RIDE_MIN_S`.
- Produces:
  - événement `recorded: [ride: SavedRide, outing: number]`
  - `sendSavedToStrava(ride: SavedRide): Promise<StravaOutcome>`, `sendSavedToPlatform(id: LogPlatformId, ride: SavedRide): Promise<PlatformOutcome>`, `downloadSaved(ride: SavedRide): Promise<void>`

- [ ] **Step 1: Écrire les tests**

```ts
it('publie la sortie arrêtée et la séance terminée, sans attendre un export')
it('publie une sortie en cours exportée, et au départ de l’écran (endOuting, avec l’ancien numéro)')
it('ne publie ni sous 2 minutes, ni deux fois la même (même départ, même fin)')
it('publie de nouveau la version complète après une reprise')
it('renvoie une sauvegarde à Strava avec l’externalId mamoulinette-<startMs>, sans toucher l’enregistrement en cours')
it('dit « déjà envoyée » quand Strava connaît la sortie')
it('renvoie une sauvegarde à un carnet, et la télécharge sous le nom daté')
```

- [ ] **Step 2:** `npx vitest run src/app/ride-export` : les nouveaux tests échouent.
- [ ] **Step 3:** Publier depuis `freeze`, `prepare` et `endOuting` (avant `outing++`) ; nom et description pris avant tout `await`. Faire passer les envois existants et sauvegardés par le même code privé (connexion Strava comprise), qui reçoit la façon d'obtenir le fichier. Une sauvegarde ne touche ni `this.exported`, ni `delivered`.
- [ ] **Step 4:** `npx vitest run src/app/ride-export` : tout passe, anciens tests compris.
- [ ] **Step 5:** Commit « Dernière sortie : l'export publie les sorties et renvoie une sauvegarde ».

### Task 4: Accueil, câblage, documents et bout en bout

**Files:**
- Create: `src/composition/last-ride.ts`, `src/composition/last-ride-kit.ts`, `src/ui/home/last-ride-view.ts`, `src/ui/home/last-ride-label.ts`, `src/ui/home/last-ride.css`, `tools/e2e/scenarios/lastride.cjs`, `src/domain/whatsnew/catalog/2026-12-23-derniere-sortie.ts`
- Modify: `index.html`, `src/composition/{index,wiring,account}.ts`, `public/confidentialite.html`, `tools/e2e/{impact.cjs,durations.json,README.md}`
- Test: `src/ui/home/last-ride-label.test.ts`

**Interfaces:**
- Consumes: `LastRideBackup`, `createLastRideApi` (tâche 2), l'événement et les envois de `RideExport` (tâche 3).
- Produces: `Wiring.lastRideAccount: (a: BackupAccount) => void` ; `lastRideLabel(meta: LastRideMeta): string`, au format « mar. 22 déc., 18:05 · 1 h 02 » (« 45 min » sous une heure).

- [ ] **Step 1:** Test de `lastRideLabel` (1 h 02 et 45 min, à une date construite en heure locale), le voir échouer, l'écrire.
- [ ] **Step 2: Scénario `lastride`** (sans `viewport` propre hors profil, comme les autres ; serveur simulé comme `ridelog.cjs`). Étapes et attentes :
  1. connecté, rien de sauvegardé : `#home-lastride-chip` caché ;
  2. 125 s au trainer simulé, le premier POST répond 503, arrêt : après `online`, le serveur simulé reçoit `timerS >= 120` et des octets dont 8 à 11 valent `.FIT` ;
  3. accueil : pastille visible, sans recouvrir les autres ; fenêtre entière dans l'écran, boutons de 44 px ; « Télécharger le FIT » déclenche un téléchargement `ma-moulinette-*.fit` ;
  4. appareil neuf (stockage vidé, rechargement, GET qui rend la sortie) : pastille visible, envoi à Strava simulé reçu avec le même `externalId`, et aucun envoi avant le clic ;
  5. visiteur : pastille cachée, aucun appel à `/api/last-ride`.
- [ ] **Step 3:** `npm run e2e -- lastride --profile desktop` : échec à l'étape 1 ou 2.
- [ ] **Step 4: Écrire la vue et le câblage.** `composeLastRide` après `composeRecap` : abonnement à `recorded` immédiat, kit chargé à part (modèle : `composition/ride-log.ts`), `flush` sur `online`. `account.ts` appelle `w.lastRideAccount` à côté de `rideLogAccount` (`unavailable` devient `unknown`). Pastille « Dernière sortie » dans `#home-chips`, cachée tant que `latest()` est vide ; `<dialog id="lastride-dialog">`. La fenêtre charge le fichier à l'ouverture et n'active les boutons qu'ensuite (la connexion Strava doit s'ouvrir dans le geste). Boutons : « Télécharger le FIT », « Envoyer à Strava », « Envoyer à intervals.icu », « Envoyer à Nolio », « Fermer », visibles selon `strava()` et `platform(id)` comme dans `ExportButtons`. Résultat sur une ligne `role="status"` ; échec de chargement : « Impossible de récupérer le fichier. Vérifie ta connexion et réessaie. »
- [ ] **Step 5: Confidentialité** (et « Dernière mise à jour : 23 décembre 2026 ») :
  - « Sans compte » : « … elles n’en partent que si tu exportes ou envoies la sortie, ou, avec un compte, par la sauvegarde de ta dernière sortie. »
  - sous « Avec un compte », `<h3>Sauvegarde de ta dernière sortie</h3>` : « À la fin de chaque sortie de 2 minutes ou plus, notre serveur garde son fichier FIT (heure, puissance, cadence, vitesse, distance, tracé sur le parcours virtuel et fréquence cardiaque si un capteur est relié), pour que tu puisses le récupérer si un export a échoué. La sortie suivante le remplace, et il est effacé avec ton compte. »
  - « Supprimer ton compte » : ajouter « la sauvegarde de ta dernière sortie » à la liste.
- [ ] **Step 6: Nouveauté** : `kind: 'new'`, `title: 'Ta dernière sortie est sauvegardée'`, `text: 'Un envoi a raté ? Sur l’accueil, « Dernière sortie » te redonne ton fichier, à télécharger ou à renvoyer.'`, `icon: 'sync'`, `target: { view: 'accueil', label: 'Voir l’accueil' }`.
- [ ] **Step 7:** Bloc `lastride` dans `impact.cjs` (les fichiers créés ci-dessus, `ride-export.ts`, `composition/account.ts`), durée dans `durations.json`, ligne dans le README des scénarios.
- [ ] **Step 8: Tout vérifier** : `npm test && npm run lint && npm run build && npm run budget`, puis `npm run e2e -- lastride --profile all` et `npm run e2e -- recap --profile all`. Regarder les captures de l'accueil sur `iphone13` avec la pastille. Noter dans le compte rendu tout profil non vérifié.
- [ ] **Step 9:** Commit « Dernière sortie : la retrouver depuis l'accueil ».
