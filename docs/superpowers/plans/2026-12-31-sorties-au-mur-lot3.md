# Sorties au mur, lot 3 : télécharger l'affiche — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** sur mes sorties, « Télécharger l'affiche » donne une image de 1080 × 1440 à partager.

**Architecture:** la fonction qui peint l'affiche du mur peint aussi l'image (`render/garage/ride-poster.ts`) ; `app/poster-share.ts` la prépare et la remet ; `infra/share/` parle au navigateur ; la barre du mur gagne le geste.

**Tech Stack:** TypeScript, canevas 2D, Web Share API, Vitest ; e2e Playwright joués par la CI.

**Spec:** [docs/superpowers/specs/2026-12-30-sorties-au-mur-design.md](../specs/2026-12-30-sorties-au-mur-design.md) (lot 3)

## Global Constraints

- « Sur mes sorties seulement. Une image de 1080 × 1440, dessinée par la page, sans serveur : le paysage, le titre, le jour, l'heure, le parcours, la durée, « Organisée par » mon nom, « ma moulinette ». Sur téléphone, la feuille de partage ; sinon, un fichier téléchargé. »
- « Une seule fonction peint l'affiche, pour le mur et pour l'image téléchargée. »
- L'affiche du mur ne change pas.
- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; rien au lancement.
- Cibles de 44 px au moins ; textes en français, le coureur est tutoyé.

## Décisions de ce plan

- L'image dit la date entière (« Samedi 2 janvier »), jamais « Demain » : on la reçoit plus tard.
- Elle ne porte pas de pastille (« Ta sortie » ne dit rien à qui la reçoit).
- Salle ouverte : « Entrer » reste le bouton orange, l'affiche passe en icône à côté de l'agenda.
- L'image est dessinée dès que la barre montre ma sortie : iPhone n'ouvre la feuille de partage que juste après un toucher.

## Review Focus

- Toucher deux fois : une seule feuille, un seul fichier.
- La feuille de partage refermée sans envoyer : rien ne se passe, aucun message.
- La feuille refusée par le navigateur : le fichier est quand même remis.
- La sortie change (heure, nom) pendant qu'on est au mur : l'image remise est la nouvelle.
- Application iPhone sans partage de fichier : ne pas annoncer un téléchargement qui n'a pas lieu.

---

### Task 1: Le geste

**Files:** Modify `src/domain/group/ride-actions.ts` (+ test), `src/ui/calendar/wall-model.ts` (+ test), `src/ui/calendar/ride-bar-view.ts`, `src/ui/calendar/wall.css`.

**Interfaces:** Produces: `RideGesture` gagne `'poster'` ; `BarButton` gagne `icon?: boolean` (un bouton dessiné, son mot en nom accessible).

- [ ] Tests (RED) : la mienne : `{ main: 'poster', others: ['invite', 'cancel'] }` ; salle ouverte : `{ main: 'enter', others: ['invite', 'cancel', 'poster'] }` ; d'un autre : jamais `poster` ; `rideBar` : « Télécharger l’affiche » en orange, ou `icon: true` quand « Entrer » ou « Brancher » est orange ; annulée : rien.
- [ ] FAIL → code → PASS, commit.

### Task 2: L'image

**Files:** Modify `src/render/garage/ride-poster.ts` (+ test). Create `src/ui/calendar/poster-model.ts` (+ test).

**Interfaces:**
- Produces: `WallPoster` (ride) gagne `details?: { info: string; by: string }` ; `SHARE_POSTER_SIZE = { w: 1080, h: 1440 }` ;
  `sharePoster(e: GroupEvent, courseName: string): { title: string; when: string; details: { info; by }; fileName: string }` (`when` « Samedi 2 janvier · 09:30 », `info` « Col des Érables · 1 h 00 », `by` « Organisée par Tom L. », `fileName` « ma-moulinette-2027-01-02.png »).

- [ ] Tests (RED) : avec `details`, le canevas 1080 × 1440 écrit titre, date, `info`, `by`, « ma moulinette », tout dans la largeur et dans la hauteur ; un nom de 80 caractères et un nom d'organisateur long ne débordent pas ; sans `details`, l'affiche du mur écrit exactement ce qu'elle écrivait. « 1er janvier ».
- [ ] FAIL → code → PASS, commit.

### Task 3: Préparer et remettre

**Files:** Create `src/app/poster-share.ts` (+ test), `src/infra/share/poster-platform.ts` (+ test).

**Interfaces:**
- Produces: `interface PosterPlatform { canShare(file: File): boolean; share(file: File): Promise<'shared' | 'cancelled' | 'refused'>; save(file: File): boolean }` ;
  `class PosterShare<D extends { fileName: string }> { constructor(deps: { draw(data: D): Promise<Blob>; platform: PosterPlatform }); prepare(data: D): void; send(data: D): Promise<'shared' | 'saved' | 'cancelled' | 'failed' | 'busy'> }` ;
  `posterPlatform({ nav, doc, touch, native }): PosterPlatform`.

- [ ] Tests (RED) : `prepare` deux fois les mêmes données : un seul dessin ; image prête : `share` appelé sans attendre ; données changées : redessinée ; annulé → `cancelled`, refusé → `save` ; pas de partage → `save` ; `save` faux → `failed` ; dessin raté → `failed`, redessiné au toucher suivant ; deux `send` : `busy`. Plateforme : `canShare` faux sans écran tactile ; `save` faux dans l'application native.
- [ ] FAIL → code → PASS, commit.

### Task 4: Brancher, scénario, apparence, nouveauté

**Files:** Modify `src/composition/ride-wall.ts`, `tools/e2e/scenarios/calendar.cjs`, `tools/e2e/impact.cjs`, la spec. Create `src/domain/whatsnew/catalog/2026-12-31-affiche-a-partager.ts`.

- [ ] La barre de ma sortie prépare l'image ; « poster » l'envoie ; la barre dit « Affiche téléchargée. » ou « Impossible de partager l’affiche ici. » ; rien pour un partage.
- [ ] Scénario : sur ma sortie, l'affiche part (feuille factice au doigt, téléchargement à la souris), PNG de 1080 × 1440 ; les attentes de gestes passent à `poster,invite,cancel,ics`.
- [ ] Regarder l'image produite (plusieurs séances, noms longs, parcours de nuit), la barre à 844 × 390 ; corriger.
- [ ] `npx tsc --noEmit && npm run lint && npx vitest run && npm run build && npm run budget`, nouveauté (`new`), commit.
