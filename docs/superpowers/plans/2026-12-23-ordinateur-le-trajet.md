# L'ordinateur du garage, « le trajet » : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** toucher l'ordinateur du garage approche la caméra de son écran, qui montre d'où viennent les séances, où elles repartent, et permet de relier chaque service.

**Architecture:** le menu du compte déjà posé dans le panneau reste **la source de vérité**, caché quand on est connecté : un modèle pur le lit (comme `garage-computer.ts` aujourd'hui), une Vue dessine le trajet, et toucher une carte clique la ligne `data-act` du menu. Aucune fenêtre de service ni `composition/account.ts` ne change. La scène 3D gagne un cadrage `computer` ; l'écran HTML se cale sur la projection de l'écran 3D.

**Tech Stack:** TypeScript, DOM sans framework, three.js, Vitest (environnement node, sans DOM), Playwright (`tools/e2e`).

**Spec:** `docs/design/ordinateur.md` (captures de référence dans `docs/design/captures/ordinateur/`). Lire aussi `.claude/skills/scenes-animees` et `.claude/skills/design-iteratif`.

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; une Vue affiche et signale des intentions.
- Budget du lancement presque plein (167 Kio) : tout le neuf vit dans le morceau chargé avec `garage-kit.ts`. `composition/garage.ts` et `home-style-view.ts` ne gagnent aucun import.
- Rien ne se dessine au repos ; rien n'est créé au moment du toucher (les cartes existent avant) ; le petit écran 3D n'est repeint que quand un état change ; pas d'animation en rendu logiciel ni en mouvements réduits.
- Cibles de 44 px au moins **à l'écran** ; rien ne défile ; iPhone 844 × 390 bord à bord, marges de l'encoche comprises.
- Requête média du téléphone, telle quelle : `(pointer: coarse) and (orientation: landscape) and (max-height: 600px)`.
- Cinq profils : `desktop`, `mac`, `pixel9`, `iphone13`, `ipad`.
- L'ancien menu, les autres écrans et les fenêtres des services ne changent pas.
- Textes exacts : « Où vont tes données », « Tes séances arrivent de », « …et ça repart vers », « Relier », « après Strava », « Commence par Strava », « Relie ton carnet d’entraînement », « N services reliés », « Comptes indisponibles pour l’instant ».

**Écart voulu avec la capture « sans compte » :** la ligne légale actuelle (« En te connectant, tu acceptes… ») reste sous le bouton Strava, au lieu de deux liens en bas.

## Review Focus

1. La réponse d'un service arrive pendant qu'une carte a le focus clavier : le focus reste sur la carte (tâche 2).
2. Déconnexion de Strava depuis la fenêtre ouverte par sa carte : l'écran passe à « sans compte » sans être rouvert (tâche 2).
3. Échap pendant que la caméra approche : l'écran n'apparaît pas après coup et la caméra revient (tâche 4).
4. Petite fenêtre d'ordinateur (900 × 600) : l'écran passe en plein, cibles toujours de 44 px (tâche 4).
5. Scène 3D pas chargée ou en échec : l'ordinateur s'ouvre quand même (tâche 4).

---

### Task 1: Le modèle du trajet

**Files:**
- Create: `src/ui/home/garage-journey-model.ts`
- Test: `src/ui/home/garage-journey-model.test.ts`

**Interfaces — Produces:**

```ts
export type ServiceId = 'strava' | 'intervals' | 'trainingpeaks' | 'final-surge' | 'nolio' | 'garmin';
export type Side = 'from' | 'to';
export type LinkState = 'on' | 'off' | 'unknown' | 'locked';
export interface JourneyCard { id: ServiceId; side: Side; name: string; note: string; state: LinkState }
export interface Journey { account: 'in' | 'out' | 'unavailable'; rider: string; road: { text: string; tone: string } | null; cards: JourneyCard[] }
export interface Rect { x: number; y: number; w: number; h: number }
export function readJourney(account: ParentNode): Journey;
export function caption(j: Journey): string;
export function cardLabel(card: JourneyCard): string;
export function linkPath(side: Side, card: Rect, hub: Rect): { d: string; tip: { x: number; y: number } };
```

Lecture du compte :
- `account` : `'in'` si `.account-who b` existe, sinon `'out'` si `.account-out` existe, sinon `'unavailable'` (et alors `cards: []`).
- Ligne d'un service : `.account-menu-<id>`. Absente ou `hidden` : pas de carte. Texte finissant par « connecté » : `on` ; commençant par « Connecter » : `off` ; sinon `unknown`.
- Sans compte : les huit cartes, `locked`.
- `road` : le texte de `.account-status` avant « · », première lettre en minuscule ; `tone` = son `data-tone`.

Cartes, dans cet ordre :

| side | id (nom) → note |
|---|---|
| from | `intervals` (intervals.icu) → « 14 prochains jours » ; `trainingpeaks` (TrainingPeaks) → « séances, résultat renvoyé » ; `final-surge` (Final Surge) → « séances, résultat renvoyé » ; `nolio` (Nolio) → « 14 prochains jours » |
| to | `strava` (Strava) → « tes sorties » ; `intervals` → « sorties et séances » ; `garmin` (Garmin Connect) → « séances sur ta montre » ; `nolio` → « sorties et séances » |

- [ ] **Step 1: Écrire les tests** (le faux `ParentNode` est celui de `garage-computer.test.ts`)

```ts
it('connecté : les cartes suivent les lignes du menu', () => {
  const j = readJourney(account({
    '.account-who b': { textContent: 'Tom L.' },
    '.account-status': { textContent: 'En ligne · seul pour l’instant', dataset: { tone: 'ok' } },
    '.account-menu-strava': { textContent: 'Strava connecté' },
    '.account-menu-intervals': { textContent: 'intervals.icu connecté' },
    '.account-menu-trainingpeaks': { textContent: 'Connecter TrainingPeaks' },
    '.account-menu-final-surge': { textContent: 'Final Surge' },
    '.account-menu-garmin': { textContent: 'Connecter Garmin Connect', hidden: true },
  }));
  expect(j.account).toBe('in');
  expect(j.road).toEqual({ text: 'en ligne', tone: 'ok' });
  expect(j.cards.map((c) => `${c.side}:${c.id}:${c.state}`)).toEqual([
    'from:intervals:on', 'from:trainingpeaks:off', 'from:final-surge:unknown', 'to:strava:on', 'to:intervals:on',
  ]);
  expect(caption(j)).toBe('2 services reliés');
});
it('sans compte : huit cartes fermées', () => {
  const j = readJourney(account({ '.account-out': { textContent: '' } }));
  expect([j.account, j.cards.length, new Set(j.cards.map((c) => c.state))]).toEqual(['out', 8, new Set(['locked'])]);
});
it('sans serveur de comptes : rien', () => {
  expect(readJourney(account({}))).toMatchObject({ account: 'unavailable', cards: [] });
});
it('aucun carnet relié : on le propose', () => {
  expect(caption(readJourney(account({ '.account-who b': { textContent: 'T' }, '.account-menu-strava': { textContent: 'Strava connecté' } }))))
    .toBe('Relie ton carnet d’entraînement');
});
it('chaque carte dit son geste', () => {
  const card = { id: 'trainingpeaks', side: 'from', name: 'TrainingPeaks', note: '', state: 'off' } as const;
  expect(cardLabel(card)).toBe('Relier TrainingPeaks');
  expect(cardLabel({ ...card, state: 'on' })).toBe('Gérer TrainingPeaks, compte connecté');
  expect(cardLabel({ ...card, state: 'unknown' })).toBe('TrainingPeaks');
  expect(cardLabel({ ...card, state: 'locked' })).toBe('TrainingPeaks, après Strava');
});
it('le trait va de la carte au centre à gauche, du centre à la carte à droite', () => {
  const hub = { x: 430, y: 250, w: 140, h: 140 };
  expect(linkPath('from', { x: 26, y: 112, w: 334, h: 96 }, hub)).toEqual({ d: 'M360 160 C395 160 395 320 430 320', tip: { x: 430, y: 320 } });
  expect(linkPath('to', { x: 640, y: 112, w: 334, h: 96 }, hub)).toEqual({ d: 'M570 320 C605 320 605 160 640 160', tip: { x: 640, y: 160 } });
});
```

- [ ] **Step 2:** `npx vitest run src/ui/home/garage-journey-model.test.ts` → échec (module absent).
- [ ] **Step 3:** écrire le module.
- [ ] **Step 4:** même commande → 6 tests passent.
- [ ] **Step 5:** commit `feat(ordinateur): modèle du trajet, lu dans le menu du compte`.

---

### Task 2: L'écran du trajet (sans la caméra)

**Files:**
- Create: `src/ui/home/garage-journey-view.ts`, `src/ui/home/garage-journey.css`, `tools/e2e/scenarios/journey.cjs`
- Modify: `index.html` (`#garage-computer`), `src/ui/home/home-style-view.ts`, `src/ui/home/home.css`, `src/composition/garage-kit.ts`, `tools/e2e/{lib,impact}.cjs`, `tools/e2e/README.md`, `tools/e2e/scenarios/{account,garmin,intervals,nolio,integrations,garage}.cjs`

**Interfaces:**
- Consumes: tâche 1.
- Produces:

```ts
export class GarageJourneyView {
  constructor(root: HTMLElement, rider: HTMLElement, on: { open(id: ServiceId): void; rename(): void; data(): void });
  render(journey: Journey): void;   // pose aussi data-account sur #garage-computer
  layoutLinks(): void;              // d'après offsetLeft/offsetTop, insensible à l'échelle
}
```
et dans `lib.cjs` : `openService(page, id)` (accueil : `openComputer` puis la carte `[data-service="<id>"]` ; ailleurs : pastille puis `.account-menu [data-act="<id>"]`).

Balisage de `#garage-computer` (classes `garage-panel garage-screen`, `data-scrimless`) :

```html
<div class="journey-screen"><div class="journey-fit">
  <header class="garage-panel-head journey-bar">
    <h2 id="garage-computer-title">Où vont tes données</h2>
    <span id="garage-journey-rider" class="journey-rider" hidden></span>
    <button class="garage-panel-close" …comme les autres panneaux>
  </header>
  <div id="garage-journey-body" class="journey-body">
    <div id="garage-journey" class="journey"></div>
    <div id="garage-computer-account" class="garage-computer-account journey-signin"></div>
  </div>
</div></div>
```

Décisions :
- `home-style-view.ts` : revenir au garage remet le compte dans `#garage-journey-body` ; l'ancien menu l'emporte dans l'en-tête comme aujourd'hui.
- Le compte posé n'est visible que sans compte (`[data-account="out"]`), au centre, sous la roue et « Commence par Strava » ; son `.account-pitch b` est masqué. Connecté, il est `display: none`.
- Les cartes sont des `<button data-service="<id>" data-side="<side>" data-state="<state>">`, créées une fois (les huit) puis mises à jour et montrées ou cachées : le focus survit à un nouveau rendu. `locked` : `disabled`.
- Logos : les classes et fichiers du menu du compte (`account-chip.ts`, `account.css`).
- Pied : « Changer de nom », « Mes données » (connecté seulement), « Compatible with Strava ».
- `garage-kit.ts` : `open(id)` clique `computer.querySelector('[data-act="<id>"]')`, `rename` la ligne `name`, `data` la ligne `data`. L'observateur existant du compte appelle aussi `journey.render(readJourney(computer))`. Toucher `#garage-computer` hors de `.journey-screen` ferme le panneau.
- CSS : reprendre les valeurs des captures (mise en page logique 1000 × 606, cartes 334 × 96, centre 140 ; téléphone fluide, cartes 300 × 58). Ici l'écran est centré avec `scale(min(1, …))` ; la tâche 4 le cale sur l'ordinateur. Retirer de `home.css` les règles `#garage-computer { --panel-w }`, la grille de son menu et son indice.

- [ ] **Step 1: Écrire `journey.cjs`** (serveur de comptes et intégrations simulés comme dans `integrations.cjs` ; bloc `journey` dans `impact.cjs` avec `src/ui/home/garage-journey*`, ligne dans le README). Étapes et attentes :
  - visiteur : 8 cartes désactivées, `.strava-connect` visible, « après Strava » ;
  - connecté, intervals.icu relié : `from:intervals` et `to:intervals` en `on`, 3 traits, « 2 services reliés » ;
  - toucher `trainingpeaks` : `dialog[aria-labelledby="trainingpeaks-title"]` ouverte ; la fermer : focus revenu sur la carte ;
  - focus sur une carte, puis `dispatchEvent(new CustomEvent('mm:trainingpeaks-changed', { detail: { connected: true } }))` : la carte passe à `on` et `document.activeElement` est toujours elle ;
  - toucher `strava`, « Se déconnecter » : sans rouvrir, `data-account="out"` ;
  - serveur de comptes en panne (`/me` en échec) : « Comptes indisponibles pour l’instant », aucune carte ;
  - à chaque étape : rien qui défile, cartes et croix d'au moins 44 px dans l'écran.
- [ ] **Step 2:** `npm run e2e -- journey` → échec (pas de cartes).
- [ ] **Step 3:** écrire la Vue, le CSS, le balisage et le branchement.
- [ ] **Step 4:** ajouter `openService` et adapter les scénarios existants : sur l'accueil, les gestes du menu passent par les cartes ; dans `account.cjs`, l'accueil attend les cartes au lieu de la pastille et du menu ; le contrôle « toucher à la Safari » d'`integrations.cjs` (le menu ne se referme pas avant le clic) se joue sur l'écran Appareils. Ajouter `src/ui/home/garage-journey*` aux blocs `account`, `integrations`, `garmin`, `intervals`, `nolio`.
- [ ] **Step 5:** `npm run e2e -- journey account integrations garmin intervals nolio garage` puis les mêmes avec `--profile pixel9` → tout passe ; `npx vitest run tools/e2e && npm run typecheck && npm run lint` → propre.
- [ ] **Step 6:** commit `feat(ordinateur): l'écran du trajet remplace le menu dans le garage`.

---

### Task 3: L'écran 3D au format large, avec le trajet en miniature

**Files:**
- Modify: `src/domain/garage/layout.ts`, `src/render/garage/{garage-textures,garage-view}.ts`, `src/composition/garage-kit.ts`, `src/ui/home/garage-journey-model.ts`
- Delete: `src/ui/home/garage-computer.ts`, `garage-computer.test.ts`
- Test: `src/render/garage/garage-textures.test.ts`, `src/ui/home/garage-journey-model.test.ts`, créer `src/domain/garage/layout.test.ts`

**Interfaces — Produces:**

```ts
// layout.ts
OBJECTS.computer = { min: [2.11, 0.78, -0.4], max: [2.81, 1.22, -0.2] };
export const SCREEN_FACE: Box = { min: [2.13, 0.8, -0.281], max: [2.79, 1.2, -0.281] };
// garage-textures.ts (remplace ScreenLine)
export interface MiniScreen { from: { color: string; on: boolean }[]; to: { color: string; on: boolean }[] }
export function drawScreen(c: HTMLCanvasElement, screen: MiniScreen): void;
// garage-view.ts
setScreen(screen: MiniScreen): void;          // canevas 528 × 320
// garage-journey-model.ts (même forme, sans importer render)
export function miniScreen(j: Journey): { from: { color: string; on: boolean }[]; to: { color: string; on: boolean }[] };
```
Couleurs : strava `#FC5200`, intervals `#1d4ed8`, trainingpeaks `#0A5DA6`, final-surge `#b91c1c`, nolio `#1E64E6`, garmin `#1A7FC1` ; trait relié `#1f8a43`. Aucun texte dessiné.

- [ ] **Step 1: Tests** : `drawScreen` sur un faux contexte (modèle : la fonction `board` du même fichier) — `from: [on, off]`, `to: [on, on]` → 3 `bezierCurveTo`, 0 `fillText` ; tout `off` → 0 `bezierCurveTo`. `layout.test.ts` — `SCREEN_FACE` tient dans `OBJECTS.computer`, son rapport largeur/hauteur est entre 1,55 et 1,7, et `OBJECTS.computer.max[0] < ROOM.halfWidth`. Modèle — `miniScreen` d'un compte avec intervals relié : `from[0].on` vrai, `to.map(on)` = `[true, true]`.
- [ ] **Step 2:** `npx vitest run src/render/garage/garage-textures.test.ts src/domain/garage src/ui/home` → échecs attendus.
- [ ] **Step 3:** implémenter ; dans `garage-kit.ts`, ne repeindre (`view.setScreen` puis `stage.redraw()`) que si `miniScreen` a changé, et toujours à l'attache d'une scène neuve.
- [ ] **Step 4:** `npx vitest run src/render/garage src/domain/garage src/ui/home` → tout passe (les trajets et le personnage compris).
- [ ] **Step 5:** commit `feat(ordinateur): écran 3D large, trajet en miniature`.

---

### Task 4: La caméra s'approche de l'ordinateur

**Files:**
- Modify: `src/render/garage/{garage-camera,garage-view}.ts`, `src/composition/garage-kit.ts`, `src/ui/home/{garage-journey.css,garage-journey-model.ts,home.css}`, `tools/e2e/lib.cjs` (`openComputer`), `tools/e2e/scenarios/journey.cjs`
- Test: `src/render/garage/garage-camera.test.ts`, `src/ui/home/garage-journey-model.test.ts`

**Interfaces:**
- Consumes: `SCREEN_FACE`, `GarageJourneyView.layoutLinks()`.
- Produces:

```ts
// garage-camera.ts
export type GarageFocus = 'room' | 'rider' | 'bike' | 'showcase' | 'computer';
export function computerFrame(aspect: number): CameraFrame;   // frameFor('computer', …) y mène
// garage-view.ts
get arrived(): boolean;                 // le cadrage demandé est atteint
screenRect(): ScreenRect | null;        // SCREEN_FACE projeté, px CSS du canevas
// garage-journey-model.ts
export function screenFit(w: number, h: number): { scale: number; flat: boolean };  // logique 1000 × 606 ; flat si scale < 0.9
```

`computerFrame` : caméra de face (sans plongée), `d = max(0.66 / (2·t·aspect·0.8), 0.40 / (2·t·0.78))` avec `t = tan(18°)`, cible au centre de `SCREEN_FACE` abaissé de 0,012 m.

Décisions :
- `scale = min(w/1000, h/606)`. `flat` : écran en plein (même mise en page fluide que le téléphone), qui s'applique aussi à la requête média du téléphone.
- À l'ouverture : `setFocus('computer', 1, reducedMotion || view.slow)`, `spotsHost.inert = true`, `data-computer` sur `.home` (en-tête, barre « Ta sortie », choix du sport à `opacity: 0`), pastille 3D des nouveautés masquée. L'écran reste à `opacity: 0` (jamais `visibility: hidden`, la croix doit prendre le focus) jusqu'à `data-arrived`.
- `placeAll` pose `--screen-x/y/w/h/scale` depuis `view.screenRect()` une fois `view.arrived`, puis `data-arrived` ; sans scène, `data-arrived` tout de suite, écran centré.
- À la fermeture : retirer `data-arrived`, `data-computer`, `inert`, revenir à `room`. Le départ (`departureStage.depart`) ferme aussi l'ordinateur.
- `openComputer` (lib.cjs) attend `[data-arrived]`, 30 s au plus.

- [ ] **Step 1: Tests.** Caméra (avec `onScreen` du fichier), aspects 1.6, 1194/834 et 844/390 : les coins de `SCREEN_FACE` ont x et y dans [0.08, 0.92] ; la largeur ou la hauteur occupe au moins 0.75 ; les deux coins du haut ont le même y à 0.001 près. Modèle : `screenFit(1024, 620)` → `flat: false`, `scale` ≈ 1.023 ; `screenFit(720, 440)` → `flat: true`.
- [ ] **Step 2:** `npx vitest run src/render/garage/garage-camera.test.ts src/ui/home/garage-journey-model.test.ts` → échecs.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4: Scénario**, étapes ajoutées à `journey.cjs` :
  - ouvrir puis Échap aussitôt : après 2 s, `#garage-computer` n'a ni `data-open` ni `data-arrived`, les étiquettes sont revenues ;
  - `page.setViewportSize({ width: 900, height: 600 })` (profils à souris) : écran en plein, cibles de 44 px, rien qui défile ;
  - page neuve avec `page.route('**/render/garage/garage-view*', (r) => r.abort())` : l'ordinateur s'ouvre, les cartes sont là ;
  - toucher hors de l'écran : fermé, focus sur `[data-spot="computer"]`.
- [ ] **Step 5:** `npx vitest run src/render/garage src/ui/home` puis `npm run e2e -- journey garage` sur `desktop`, `mac`, `pixel9` → tout passe.
- [ ] **Step 6:** commit `feat(ordinateur): la caméra s'approche de l'écran`.

---

### Task 5: Vérifier, régler à l'image, raconter

**Files:**
- Create: `src/domain/whatsnew/catalog/<date du jour>-ordinateur-trajet.ts`, `docs/audit/<date du jour>/perf-garage-ordinateur.md`
- Modify: `docs/design/accueil-garage.md`, `docs/design/ordinateur.md`, `docs/performance.md` (seulement si une règle en sort)

- [ ] **Step 1: Images** (skill `design-iteratif`) : capturer de loin, à mi-zoom, à l'arrivée, sans compte, sur les tailles des cinq profils ; comparer à `docs/design/captures/ordinateur/` ; rendu non ralenti, **vérifier que le personnage qui marche jusqu'au bureau ne masque pas l'écran** ; corriger jusqu'à liste vide.
- [ ] **Step 2: Mesurer** (skill `scenes-animees`) : `PAGE=garage-bench` sur `main` et sur la branche, en alternant deux tours ; écrire le compte rendu, y compris ce qui n'a pas été mesuré sur appareil réel.
- [ ] **Step 3: Nouveauté** : `kind: 'improved'`, `icon: 'sync'`, titre « Tes connexions en un coup d’œil », texte « Sur l’ordinateur du garage, tu vois d’où arrivent tes séances, où repartent tes sorties, et tu relies un service d’un geste. » `npx vitest run src/domain/whatsnew` → passe.
- [ ] **Step 4: Docs** : `accueil-garage.md` (l'ordinateur n'ouvre plus un panneau latéral, la caméra s'en approche), `ordinateur.md` (écarts constatés).
- [ ] **Step 5: Tout** : `npm test && npm run typecheck && npm run lint && npm run build && npm run budget`, puis `npm run e2e -- journey account integrations garmin intervals nolio garage boot` sur `desktop`, `mac`, `pixel9` → tout passe. `iphone13` et `ipad` demandent WebKit : les jouer là où il est installé, sinon par le workflow `e2e.yml` de GitHub, et dire dans le compte rendu ceux qui manquent.
- [ ] **Step 6:** commit `docs(ordinateur): nouveauté, mesures et conception à jour`, puis pousser.
