# Sous-groupe des casques de chrono : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Au vestiaire, Casque → Modèle montre une case « Casque chrono » qui s'ouvre sur les trois casques de contre-la-montre.

**Architecture:** Le domaine dit quels modèles sont des chronos et calcule les cases de la grille (`slotCells`). Le garage garde « groupe ouvert » dans `GarageDressing`, l'écran « Ta tenue » dans une variable locale ; les deux Vues affichent les cases sans règle.

**Tech Stack:** TypeScript, Vitest, scénarios Playwright de `tools/e2e/`.

**Spec:** `docs/superpowers/specs/2027-01-01-casques-chrono-sous-groupe-design.md`

## Global Constraints

- Noms : « Chrono goutte d’eau », « Chrono grand écran », « Chrono 1989 » ; case « Casque chrono » ; retour « ‹ Tous les casques » (apostrophe ’).
- Les identifiants (`casque-chrono`, `casque-ecran`, `casque-1989`) ne changent pas.
- Tout texte visible passe par `tr`, avec sa traduction dans `src/shared/i18n/en.json`.
- Les couches de `src/` restent respectées ; rien dans `main.ts`.
- E2E joués sur la CI, cinq profils ; tests unitaires, lint et `tsc` en local.

## Review Focus

1. Groupe ouvert puis changement d'emplacement, de volet, de sport, ou fermeture du vestiaire : la liste revient aux cinq cases (tâche 2).
2. Groupe ouvert alors qu'on était en page 2 d'une autre liste : on arrive en page 1, sans pagination (tâches 1 et 2).
3. Casque chrono porté, liste fermée : la case du groupe est « Porté » et montre ce casque, sinon on croit ne rien porter (tâches 2 et 3).
4. Tenue déjà enregistrée avec `casque-ecran` : toujours portée après la mise à jour (e2e, tâche 4).
5. Cible du bouton retour sous 44 px ou case débordant en 844 × 390 (e2e `small`, `fits`, tâche 4).

---

### Task 1: Le domaine : la famille chrono et les cases

**Files:**
- Modify: `src/domain/progress/wardrobe/helmet-model.ts`, `closet-content.ts`, `pieces.ts:218-223`, `src/shared/i18n/en.json`
- Test: `src/domain/progress/wardrobe/closet-content.test.ts`

**Interfaces — Produces:**
- `CHRONO_HELMETS: readonly HelmetModel[] = ['chrono', 'screen', 'tt89']`
- `type SlotCell = { kind: 'piece'; piece: Piece | undefined } | { kind: 'group'; members: Piece[] } | { kind: 'back' }`
- `slotCells(owned: readonly Piece[], slot: Slot, opened: boolean, record?: JerseyKind, shop?: readonly Piece[]): SlotCell[]`
- `pageCount(owned, slot, record?, shop?, opened = false): number` compte les cases.

- [ ] **Step 1: Test qui échoue**

```ts
const ids = (cells: SlotCell[]) => cells.map((c) => (c.kind === 'piece' ? (c.piece?.id ?? 'origine') : c.kind));
const helmets = PIECES.filter((p) => p.slot === 'helmetmodel');

it('les chronos tiennent en une case, à la place du premier', () => {
  expect(ids(slotCells(helmets, 'helmetmodel', false))).toEqual(['origine', 'casque-grimpeur', 'group', 'casque-boudins', 'casque-80']);
  expect(pageCount(helmets, 'helmetmodel')).toBe(1);
});
it('ouvert : le retour puis les trois chronos', () => {
  expect(ids(slotCells(helmets, 'helmetmodel', true))).toEqual(['back', 'casque-chrono', 'casque-ecran', 'casque-1989']);
});
it('un autre emplacement ignore le groupe', () => {
  expect(ids(slotCells(helmets, 'jersey', true))).toEqual(['origine']);
});
```

- [ ] **Step 2:** `npx vitest run src/domain/progress/wardrobe/closet-content` → FAIL (`slotCells` absent).
- [ ] **Step 3:** Écrire `CHRONO_HELMETS`, `slotCells` (au-dessus de `slotPieces`, qui reste la liste des pièces) et le paramètre `opened` de `pageCount` ; renommer les trois pièces et leurs clés anglaises (« Teardrop TT », « Big-visor TT », « 1989 TT ») ; ajouter « ‹ Tous les casques » → « ‹ All helmets » avec la tâche qui l'emploie.
- [ ] **Step 4:** `npx vitest run src/domain/progress src/ui/progress tools/i18n` → PASS.
- [ ] **Step 5:** Commit `feat: les casques de chrono forment une famille au vestiaire`.

### Task 2: Le vestiaire du garage

**Files:**
- Modify: `src/app/dressing-state.ts`, `src/app/garage-dressing.ts`, `src/ui/home/garage-wardrobe-model.ts`, `garage-wardrobe-view.ts`, `src/ui/home/home.css` (si la case retour le demande), `en.json`
- Test: `src/app/garage-dressing.test.ts`, `src/ui/home/garage-wardrobe-model.test.ts`

**Interfaces:**
- Consumes: `slotCells`, `pageCount(…, opened)`.
- Produces: `DressState.group: boolean` ; `WardrobeSignals.group(open: boolean): void` ; `WardrobePanel.pieces[i].group?: 'open' | 'back'`.

- [ ] **Step 1: Tests qui échouent**
  - dressing : `group(true)` après `slot('helmetmodel')` montre `{ group: true, page: 0 }` ; `slot('helmetmodel')`, `slot('jersey')`, `sport('run')` et `close()` puis `open()` montrent `group: false`.
  - panel, `outfit.helmetmodel = 'casque-ecran'`, fermé : la 3ᵉ case vaut `{ group: 'open', name: 'Casque chrono ›', worn: true, badge: 'Porté' }` et `paints.helmetModel === 'screen'`.
  - panel, rien de chrono porté : `worn: false`, `paints.helmetModel === 'chrono'`.
  - panel ouvert : `pieces[0]` vaut `{ group: 'back', name: '‹ Tous les casques' }`, puis trois casques ; `pager.pages === 1` ; `count` inchangé (7 modèles).
- [ ] **Step 2:** `npx vitest run src/app/garage-dressing src/ui/home/garage-wardrobe` → FAIL.
- [ ] **Step 3:** `GarageDressing.group()` met `page_` à 0 ; `open`, `slot`, `sport` referment. Le panneau construit ses cases depuis `slotCells`. La Vue : case `open` → `signals.group(true)`, `data-piece="groupe-chrono"` ; case `back` → `signals.group(false)`, `data-piece="groupe-retour"`, texte seul, sans photo.
- [ ] **Step 4:** Mêmes commandes + `npx tsc --noEmit` → PASS.
- [ ] **Step 5:** Commit `feat: la case « Casque chrono » au vestiaire du garage`.

### Task 3: L'écran « Ta tenue »

**Files:** Modify `src/ui/progress/closet-screen.ts`, `closet.css` si besoin.

**Interfaces:** Consumes `slotCells` ; mêmes `data-piece` que la tâche 2.

- [ ] **Step 1:** `let group = false`, remis à `false` au clic d'un emplacement ou d'un volet et dans `show()` ; la grille et la pagination viennent de `slotCells` ; la case du groupe a la pastille du casque porté (sinon goutte d'eau), « Porté » et `aria-pressed` comme les autres. (Pas de test unitaire : la Vue n'en a pas, la tâche 4 la couvre.)
- [ ] **Step 2:** `npx tsc --noEmit && npm run lint` → PASS.
- [ ] **Step 3:** Commit `feat: la case « Casque chrono » dans Ta tenue`.

### Task 4: Scénarios, nouveautés, docs

**Files:**
- Modify: `tools/e2e/scenarios/casque.cjs`, `progress.cjs`, `tools/e2e/impact.cjs` (ajouter `src/app/{garage-dressing,dressing-state}.ts` à `casque`), `tools/e2e/README.md`, `docs/superpowers/specs/2026-12-26-casques-design.md`, les entrées `2026-12-27-casque-chrono.ts`, `2026-12-27-casque-grand-ecran.ts`, `2026-12-30-casque-1989.ts`
- Create: `src/domain/whatsnew/catalog/2027-01-01-casques-chrono.ts`

- [ ] **Step 1:** `casque.cjs` : liste fermée `origine,casque-grimpeur,groupe-chrono,casque-boudins,casque-80` ; ouvrir, liste `groupe-retour,casque-chrono,casque-ecran,casque-1989` (`small: ''`, `fits: true`) ; porter chaque chrono ; retour ; supprimer les tours de page ; après rechargement, rouvrir et vérifier `groupe-chrono` en `aria-pressed="true"`.
- [ ] **Step 2:** `progress.cjs`, après « tenue du vélo retrouvée » : emplacement `helmet`, volet `helmetmodel`, 5 cases ; ouvrir, 4 cases ; retour, 5 cases ; revenir au maillot (`outside: ''` à chaque marque).
- [ ] **Step 3:** Entrée `{ kind: 'improved', title: 'Les casques de chrono réunis', text: 'Au vestiaire, une seule case « Casque chrono » réunit les trois casques de contre-la-montre : goutte d’eau, grand écran et 1989.', icon: 'layers' }` ; nouveaux noms dans les trois anciennes entrées, la spec des casques et le README e2e.
- [ ] **Step 4:** `npx vitest run && npm run lint && npx tsc --noEmit` → PASS.
- [ ] **Step 5:** Commit, pousser ; la PR joue `casque` et `progress` sur les cinq profils ; retirer de la description « ne pas fusionner » et cocher la case nouveauté.
