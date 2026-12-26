# Capteur de cadence vélo : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ajouter un capteur de cadence Bluetooth facultatif, réglé dans une fenêtre secondaire du garage.

**Architecture:** un appareil `GattDevice` de plus (rôle `cadence`), géré par `DeviceManager` et fusionné par `SensorHub`, qui lui donne la priorité sur la cadence du trainer. Une Vue (`CadenceView`) sur le modèle de `CogView`.

**Tech Stack:** TypeScript, Web Bluetooth (CSC 0x1816), Vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-26-capteur-cadence-design.md

## Global Constraints
- Lien : « Ajouter un capteur de cadence » (ligne d'état du garage, `data-sport="bike"`, à côté de `#cog-declare`).
- Ligne sur l'affiche du trainer : « Capteur de cadence » + « N tr/min » ou l'état, puis « › ».
- Fenêtre plein écran sur téléphone ; cibles tactiles ≥ 44 px ; pas de troisième affiche.
- Couches `shared < domain < infra < app < ui` ; rien dans `main.ts` ; un test à côté de chaque classe.
- Entrée de nouveauté ; e2e sur desktop, mac, pixel9, iphone13, ipad, joués par la CI seulement.

## Review Focus
- Capteur endormi au lancement : il ne doit pas retarder `launchSettled` (tâche 2).
- Pédales arrêtées : la cadence tombe à 0, elle ne reste pas figée (tâche 1).
- Capteur déconnecté en pleine sortie : la cadence du trainer reprend aussitôt (tâche 1).
- Capteur seul, sans trainer : aucune sortie ne démarre (tâche 2).
- Capteur sans données de manivelle (vitesse seule) : la fenêtre le dit, sans cadence inventée (tâches 1 et 3).

---

### Task 1: Pilote du capteur et fusion des mesures

**Files:** Create `src/infra/sensors/cadence-sensor.ts`, `cadence-sensor.test.ts`, `simulated-cadence-sensor.ts` ; Modify `src/infra/sensors/protocols/uuids.ts`, `protocols/decoders.ts` (+ test), `hub.ts` (+ `hub.test.ts`).

**Interfaces — Produces:**
- `CHAR.cscMeasurement = 0x2a5b`, `CHAR.cscFeature = 0x2a5c`
- `decodeCsc(b: Uint8Array): { crank?: { revs: number; time1024: number } }` (bit0 : roue, 6 octets à sauter ; bit1 : manivelle)
- `class CadenceSensor extends GattDevice` : `name`, `speedOnly: boolean`, `timeoutMs = 2000`, `constructor(now?: () => number)`
- `class SimulatedCadenceSensor extends Emitter` : `name = 'Capteur simulé'`, `connect()`, `disconnect()`, émet 92 tr/min chaque seconde
- `SensorHub.attachCadence(src: MeasurementSource): void`

- [ ] **Step 1: tests qui échouent** (faux GATT de `testing/fake-gatt`)
  - `decodeCsc` : `[0x02, 10,0, 0,4]` → `{crank:{revs:10,time1024:1024}}` ; `[0x03, 1,0,0,0, 0,0, 10,0, 0,4]` → même manivelle ; `[0x01, 1,0,0,0, 0,0]` → `{}`.
  - capteur : deux trames (10 tr à 1024, 11 tr à 1792) → `cadenceRpm === 80` ; trames identiques pendant > 2000 ms → `0` (aussi dès la connexion) ; Feature sans bit1 → `speedOnly === true`, aucune mesure ; appareil sans service 0x1816 → rejet « ce n'est pas un capteur de cadence ».
  - hub : trainer 70 puis capteur 92 → 92 ; trainer 71 ensuite → 92 ; capteur muet > `TRAINER_FRESH_MS` → 71 ; capteur `state: disconnected` → la mesure suivante du trainer donne sa cadence ; capteur `0` prime sur trainer `70`.
- [ ] **Step 2:** `npx vitest run src/infra/sensors` → FAIL.
- [ ] **Step 3:** implémenter. Filtre du sélecteur : service `cyclingSpeedCadence`, ou `{ name: nameHint }`. Cadence par `cadenceFromCrank`. Dans le hub, le capteur écrase `merged.cadenceRpm` tant qu'il est frais ; l'oublier sur tout état ≠ `connected` et au remplacement.
- [ ] **Step 4:** `npx vitest run src/infra/sensors` → PASS.
- [ ] **Step 5:** commit `capteur de cadence : pilote et fusion`.

### Task 2: Rôle `cadence` dans le gestionnaire d'appareils

**Files:** Modify `src/infra/sensors/device-registry.ts`, `src/app/device-manager.ts` (+ tests), `src/app/auto-start.test.ts`.

**Interfaces — Produces:**
- `DeviceRole` gagne `'cadence'`
- `DeviceManagerDeps.createCadenceSensor?: () => CadenceSensor & BleDevice`
- `DeviceManager.connectCadence(nameHint?: string): Promise<void>`, `attachCadence(device: RunDevice): void` (simulé), `disconnectCadence(): void`, `get cadence(): RunDevice & { speedOnly?: boolean } | undefined`, `get cadenceWaiting(): boolean`

- [ ] **Step 1: tests qui échouent**
  - connecté → `states.cadence === 'connected'`, `known('cadence')` retenu, hub rattaché ; un nouveau capteur déconnecte l'ancien.
  - `reconnectKnown` avec trainer + capteur qui reste `connecting` → `launchSettled` émis quand même.
  - auto-start : mesure `{ cadenceRpm: 92 }` avec `trainer.connected === false`, sans séance → `startRide` non appelé.
- [ ] **Step 2:** `npx vitest run src/app/device-manager.test.ts src/app/auto-start.test.ts src/infra/sensors` → FAIL.
- [ ] **Step 3:** implémenter sur le modèle de la ceinture cardio ; ne jamais ajouter `'cadence'` à `launchPending`.
- [ ] **Step 4:** tests → PASS. **Step 5:** commit `capteur de cadence : appareil connu et reconnecté`.

### Task 3: Fenêtre, ligne du trainer, nouveauté et e2e

**Files:** Create `src/ui/devices/cadence-model.ts` (+ test), `cadence-view.ts`, `cadence.css`, `src/domain/whatsnew/catalog/2026-12-26-capteur-cadence.ts` ; Modify `index.html`, `src/ui/devices/garage.css` (règles de `#cog-declare`), `src/composition/devices.ts`, `tools/e2e/scenarios/devices.cjs`.

**Interfaces — Consumes:** tâche 2. **Produces:**
- `cadenceSummary(m: { state: ConnectionState; waiting: boolean; rpm: number | undefined }): string` → « 92 tr/min », « Connecté », « Connexion… », « En attente », « Non connecté », « Erreur de connexion »
- `class CadenceView` : `render(m: { state; waiting; name?: string; known?: KnownDevice; rpm?: number; speedOnly: boolean; bluetooth: { available: boolean; hint: string }; simulator: boolean })`, actions `connect(useKnown)`, `connectSimulator()`, `disconnect()`, `forget()`
- Identifiants : `cadence-add`, `cadence-row`, `cadence-dialog`, `cadence-name`, `cadence-rpm`, `connect-cadence`, `connect-cadence-other`, `connect-cadence-sim`, `disconnect-cadence`, `forget-cadence`

- [ ] **Step 1:** test de `cadenceSummary` (les six libellés) → FAIL, puis implémenter → PASS.
- [ ] **Step 2:** vue et HTML. `#cadence-add` visible tant que rien n'est connu ni connecté, `#cadence-row` ensuite. Aide de la fenêtre : « Tourne les pédales pour réveiller le capteur. » ; si `speedOnly` : « Ce capteur est réglé en mode vitesse : il ne donne pas la cadence. » Cadence en direct rafraîchie à chaque `hub.on('measurement')` depuis `composition/devices.ts`.
- [ ] **Step 3:** entrée de nouveauté, `kind: 'new'`, titre « Ajoute un capteur de cadence », texte « Ton home trainer ne mesure pas la cadence ? Branche un capteur depuis ton garage : elle s’affiche pendant ta sortie. », `target` vers l'écran des appareils. `npx vitest run src/domain/whatsnew` → PASS.
- [ ] **Step 4:** e2e `devices.cjs` : lien visible et ligne absente au départ ; fenêtre → capteur simulé → `cadence-rpm` « 92 » ; fermer → ligne « 92 tr/min » ; déconnecter, recharger : ligne « Non connecté » ; oublier → le lien revient ; toujours deux affiches et cibles ≥ 44 px.
- [ ] **Step 5:** apparence selon le skill `design-iteratif` (captures des cinq profils, avec la ligne Cog présente aussi).
- [ ] **Step 6:** `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build && npm run budget` → tout passe. Commit, push, PR avec le modèle ; la CI joue l'e2e sur les cinq profils.
