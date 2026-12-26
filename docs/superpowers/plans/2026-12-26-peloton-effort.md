# Tes jambes te placent : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**But :** en séance de groupe, la place dans le peloton (devant, dedans, derrière) suit l'écart à sa consigne.

**Architecture :** chaque appareil calcule sa propre place (`domain/group/effort-zone.ts`, pur), l'annonce à la salle quand elle change, et la salle la relaie au groupe. Le peloton (`domain/group/pack.ts`) range les trois places les unes derrière les autres ; la physique ne change pas.

**Outils :** TypeScript, Vitest, Playwright (scénario `group`, sur la CI).

**Spec :** [docs/superpowers/specs/2026-12-26-peloton-effort-design.md](../specs/2026-12-26-peloton-effort-design.md)

## Contraintes pour toutes les tâches

- Devant : à partir de **1,03** ; on en sort sous **1,01**. Derrière : sous **0,95** ; on en sort à **0,97**.
- Moyenne sur les **15 s** retenues ; les **5 s** qui suivent un nouveau bloc ne sont pas retenues ; une rampe n'est pas un changement.
- La consigne est celle de la séance **telle qu'écrite** (sans l'intensité réglée), à sa propre FTP ; bloc libre ou effort maximal : la FTP.
- Seule la place circule : ni watts ni FTP en plus. **`PROTOCOL_VERSION` ne change pas** (message JSON nouveau, qu'un ancien client ou serveur ignore).
- Image seulement : ni physique, ni distance, ni fichier d'activité. Aucun nouveau texte à l'écran.
- **Budget de lancement : 167,7 Kio sur 168.** `group-session.ts`, `group-protocol.ts`, `world-client.ts` et `composition/online.ts` sont chargés au lancement : y ajouter le strict minimum. S'il est dépassé, raccourcir ; ne pas relever le budget (décision de Tom).
- Rien dans `main.ts` ; un test à côté de chaque classe ; commentaires et noms de tests en français.
- E2E sur la CI seulement ; en local : `npx vitest run`, `npm run lint`, `npm run typecheck`, `npm run build && npm run budget`.

## À surveiller (relecture)

- Palier à 0 % de FTP : pas de division par zéro, on reste dedans.
- Séance finie alors que le groupe roule encore : tout le monde revient dedans.
- Reconnexion ou recalage : la salle a oublié la place, l'appareil la redit.
- Ancienne version dans le groupe : ce coureur est dedans, rien ne casse.
- Tout un peloton change de place au même instant (début d'un bloc) : personne ne se traverse ni ne masque le cycliste.

---

### Tâche 1 : la place selon l'effort

**Fichiers :** créer `src/domain/group/effort-zone.ts` et `effort-zone.test.ts`.

**Produit :**

```ts
export type PackZone = 'front' | 'pack' | 'back';
/** La consigne écrite à laquelle se comparer, en W. `powerW` ne sert qu'aux bandes. */
export function referenceW(step: WorkoutStep, stepElapsedS: number, ftpW: number, powerW: number): number;
export class EffortZone {
  get zone(): PackZone; // 'pack' au départ
  update(dtS: number, powerW: number, refW: number, stepElapsedS: number): PackZone;
  reset(): void;
}
```

- [ ] **Écrire les tests**

```ts
const step = (from: number, to = from, over: object = {}): WorkoutStep =>
  ({ kind: 'steady', durationS: 100, target: { kind: 'ftp', from, to }, ...over }) as WorkoutStep;
const run = (z: EffortZone, s: number, powerW: number, refW = 200, stepElapsedS = 100) => {
  let zone = z.zone;
  for (let i = 0; i < s; i++) zone = z.update(1, powerW, refW, stepElapsedS);
  return zone;
};

it('la consigne écrite : palier, rampe, watts, bande, libre', () => {
  expect(referenceW(step(0.9), 10, 250, 0)).toBe(225);
  expect(referenceW(step(0.5, 0.7), 50, 250, 0)).toBe(150);
  expect(referenceW(step(0, 0, { target: { kind: 'watts', from: 180, to: 180 } }), 0, 250, 0)).toBe(180);
  const band = step(0.6, 0.7, { targetRange: true });
  expect([150, 130, 100].map((p) => referenceW(band, 0, 200, p))).toEqual([140, 130, 120]);
  expect(referenceW(step(0, 0, { kind: 'free', target: { kind: 'free' } }), 0, 200, 90)).toBe(200);
});
it('devant après 15 s au-dessus de 103 %, pas avant', () => {
  const z = new EffortZone();
  expect(run(z, 14, 210)).toBe('pack');
  expect(run(z, 1, 210)).toBe('front');
});
it('on ne sort d’une place qu’au-delà d’une marge', () => {
  const z = new EffortZone();
  run(z, 15, 210);
  expect(run(z, 15, 204)).toBe('front');
  expect(run(z, 15, 200)).toBe('pack');
  expect(run(z, 15, 188)).toBe('back');
  expect(run(z, 15, 192)).toBe('back');
  expect(run(z, 15, 195)).toBe('pack');
});
it('les 5 premières secondes d’un bloc ne comptent pas', () => {
  const z = new EffortZone();
  run(z, 15, 200);
  expect(run(z, 30, 0, 200, 4)).toBe('pack');
});
it('des fractions de 15 s : la mesure enjambe les blocs', () => {
  const z = new EffortZone();
  for (let block = 0; block < 6; block++) for (let s = 1; s <= 15; s++) z.update(1, 210, 200, s);
  expect(z.zone).toBe('front');
});
it('consigne nulle : rien à comparer ; reset revient dedans', () => {
  const z = new EffortZone();
  expect(run(z, 30, 100, 0)).toBe('pack');
  run(z, 15, 210);
  z.reset();
  expect(z.zone).toBe('pack');
  expect(run(z, 14, 210)).toBe('pack');
});
```

- [ ] `npx vitest run src/domain/group/effort-zone.test.ts` → échec (module absent).
- [ ] Écrire la classe : file d'échantillons `{dtS, powerW, refW}` ramenée à 15 s ; on ne décide qu'une fois les 15 s remplies ; ratio = somme des watts / somme des consignes. `referenceW` s'appuie sur `targetWatts(step, stepElapsedS, ftpW, 1)`.
- [ ] Même commande → tout passe.
- [ ] Commit : `feat(groupe): la place dans le peloton se déduit de l'écart à la consigne`

---

### Tâche 2 : trois places dans le peloton

**Fichiers :** modifier `src/domain/group/pack.ts`, `pack.test.ts`.

**Consomme :** `PackZone`. **Produit :** `PackRider.zone?: PackZone` (absent : `'pack'`) ; signatures de `packTargets` et `Pack.update` inchangées.

- [ ] **Écrire les tests**

```ts
const z = (zones: PackZone[]): PackRider[] => zones.map((zone, id) => ({ id, rank: id, idle: false, zone }));

it('tout le monde à la même place : le peloton d’aujourd’hui', () => {
  for (const zone of ['front', 'back'] as const) {
    expect(rounded(packTargets(z([zone, zone, zone, zone]), settled(1), 0.75))).toEqual(rounded(packTargets(r([0, 1, 2, 3]), settled(1), 0.75)));
  }
});
it('devant passe devant, derrière ferme la marche, avant les arrêtés', () => {
  const p = packTargets([...z(['pack', 'front', 'back', 'pack']), { id: 4, rank: 4, idle: true }], 0, 0.75);
  const along = (id: number) => p.get(id)!.alongM;
  expect(along(1)).toBeGreaterThan(Math.max(along(0), along(3)));
  expect(Math.min(along(0), along(3))).toBeGreaterThan(along(2));
  expect(along(2)).toBeGreaterThan(along(4));
});
it('devant, on se relaie entre soi ; derrière, on ne se relaie pas', () => {
  const at = (k: number) => packTargets(z(['front', 'front', 'pack', 'pack', 'back', 'back']), settled(k), 1);
  const lead = (k: number) => [...at(k)].sort((a, b) => b[1].alongM - a[1].alongM)[0]![0];
  expect([lead(0), lead(1), lead(2)]).toEqual([0, 1, 0]);
  expect(at(1).get(4)).toEqual(at(0).get(4));
});
it('les trois places ne se chevauchent jamais, de 2 à 16 coureurs', () => {
  const names = ['front', 'pack', 'back'] as const;
  for (let n = 2; n <= 16; n++)
    for (let seed = 0; seed < 3; seed++)
      for (const effort of [0.6, 0.75, 1])
        for (let k = 0; k < 4; k++) expect(overlaps(packTargets(z(range(n).map((i) => names[(i * 7 + seed) % 3]!)), settled(k), effort))).toEqual([]);
});
it('un changement de place se fait sans traverser personne', () => {
  for (const effort of [0.75, 1]) {
    const pack = new Pack();
    const held = new Map<string, number>();
    let worst = 0;
    for (let t = 0; t < 60; t += 1 / 30) {
      const zones = range(6).map((i): PackZone => (t < 20 ? 'pack' : i === 3 ? 'front' : i === 0 ? 'back' : 'pack'));
      const places = [...pack.update(1 / 30, z(zones), 1, t, effort)];
      for (const [i, [a, p]] of places.entries())
        for (const [b, q] of places.slice(i + 1)) {
          const over = Math.abs(p.alongM - q.alongM) < 1.6 && Math.abs(p.sideM - q.sideM) < 0.5;
          const s = over ? (held.get(`${a}/${b}`) ?? 0) + 1 / 30 : 0;
          held.set(`${a}/${b}`, s);
          worst = Math.max(worst, s);
        }
    }
    expect(worst).toBeLessThan(0.4);
  }
});
```

- [ ] `npx vitest run src/domain/group/pack.test.ts` → les nouveaux tests échouent.
- [ ] Dans `packTargets` :
  - si les coureurs qui pédalent ont tous la même place, tout le monde est traité `'pack'` (le code d'aujourd'hui) ; un arrêté compte toujours comme `'pack'` ;
  - `abreast` et `gap` se calculent sur tous ceux qui pédalent ; les rangées vont dans l'ordre devant, dedans, derrière, arrêtés ;
  - devant et dedans tournent chacun avec leurs propres membres (triés par rang, rotation `tour % taille`), seulement s'ils tiennent sur plus d'une rangée ; derrière est rangé par rang, sans rotation ;
  - à deux de front et en nombre pair, un groupe qui tourne laisse derrière lui une rangée libre (la queue la prend un moment).
- [ ] Dans `Pack.update` : qui doit avancer de plus d'une rangée (`cible - actuel > gap + 0.1`) remonte par la **droite** (`RIGHT_M`), comme celui qui recule de plus d'une rangée redescend par la gauche.
- [ ] Même commande → tout passe, anciens tests compris.
- [ ] Commit : `feat(groupe): devant, dedans, derrière dans le peloton`

---

### Tâche 3 : la place circule dans le groupe

**Fichiers :** modifier `src/infra/net/group-protocol.ts`, `src/infra/net/world-client.ts`, `src/server/room.ts`, `src/app/group-session.ts` et leurs tests (`group-protocol.test.ts`, `room-group.test.ts`, `group-session.test.ts`).

**Produit :**

- client → serveur `{ type: 'groupZone'; zone: PackZone }` ; serveur → client `{ type: 'groupZone'; slot: number; zone: PackZone }` ;
- `GroupMember.zone?: PackZone` (absent : dedans) ;
- `WorldClient.zoneGroup(zone: PackZone): void` ;
- `GroupSession.members()` à jour des places reçues.

- [ ] **Écrire les tests**

```ts
// group-protocol.test.ts
it('la place dans le peloton, dans les deux sens', () => {
  expect(parseClientMessage('{"type":"groupZone","zone":"front"}')).toEqual({ type: 'groupZone', zone: 'front' });
  expect(parseClientMessage('{"type":"groupZone","zone":"ahead"}')).toBeUndefined();
  expect(parseServerMessage({ type: 'groupZone', slot: 2, zone: 'back' })).toEqual({ type: 'groupZone', slot: 2, zone: 'back' });
  const members = [{ slot: 1, name: 'Léa', zone: 'front' }, { slot: 2, name: 'Tom', zone: 'ahead' }, { slot: 3, name: 'Zoé' }];
  expect(parseServerMessage({ type: 'groupMembers', id: 'g1', leader: 1, members })).toMatchObject({
    members: [{ slot: 1, name: 'Léa', zone: 'front' }, { slot: 2, name: 'Tom' }, { slot: 3, name: 'Zoé' }],
  });
});

// room-group.test.ts
it('la place dans le peloton va à tout le groupe, soi compris, et aux retardataires', () => {
  const { conns, slots, send } = setup();
  send(0, { type: 'groupCreate', workout, courseId: 'col', startInS: 60, ftpW: 250, massKg: 75 });
  const id = conns[0]!.last('groupState')!.group.id;
  send(1, { type: 'groupJoin', id });
  send(1, { type: 'groupZone', zone: 'front' });
  const said = { type: 'groupZone', slot: slots[1], zone: 'front' };
  expect(conns[0]!.last('groupZone')).toEqual(said);
  expect(conns[1]!.last('groupZone')).toEqual(said);
  send(1, { type: 'groupZone', zone: 'front' }); // inchangée : rien à redire
  send(3, { type: 'groupZone', zone: 'back' }); // hors groupe
  expect(conns[0]!.count('groupZone')).toBe(1);
  send(2, { type: 'groupJoin', id });
  expect(conns[2]!.last('groupState')!.group.members).toContainEqual(expect.objectContaining({ slot: slots[1], zone: 'front' }));
  send(1, { type: 'groupLeave' });
  send(1, { type: 'groupJoin', id });
  expect(conns[1]!.last('groupState')!.group.members).not.toContainEqual(expect.objectContaining({ zone: 'front' }));
});

// group-session.test.ts
it('retient la place de chacun, sans redessiner la salle d’attente', () => {
  const { session, state } = setup();
  session.handle({ type: 'groupState', group: state() });
  const changed = vi.fn();
  session.on('changed', changed);
  session.handle({ type: 'groupZone', slot: 1, zone: 'front' });
  expect(session.members()[0]!.zone).toBe('front');
  session.handle({ type: 'groupZone', slot: 1, zone: 'pack' });
  expect(session.members()[0]!.zone).toBe('pack');
  expect(changed).not.toHaveBeenCalled();
});
```

- [ ] `npx vitest run src/infra/net src/server/room-group.test.ts src/app/group-session.test.ts` → les nouveaux tests échouent.
- [ ] Écrire. Dans la salle, la place se garde avec le coureur (et dans `save`, pour le réveil du Durable Object), se rend dans la liste des membres, et s'efface quand il quitte ou rejoint un groupe.
- [ ] Même commande → tout passe. `npm run build && npm run budget` → JS au lancement ≤ 168 Kio.
- [ ] Commit : `feat(groupe): la place dans le peloton circule dans le groupe`

---

### Tâche 4 : à l'écran, de bout en bout

**Fichiers :** modifier `src/render/riders/group-formation.ts`, `group-formation.test.ts`, `pack-traffic.test.ts`, `src/render/ride-view.ts`, `src/infra/net/world-client.ts` (`RemoteRiderView.zone?`), `src/composition/online.ts`, `group-ride-kit.ts`, `group-ride-kit.test.ts`, `tools/e2e/scenarios/group.cjs`, `tools/e2e/README.md`, `docs/design/groupe.md` ; créer `src/domain/whatsnew/catalog/2026-12-26-tes-jambes-te-placent.ts`.

**Consomme :** tout ce qui précède. **Produit :** `PackInfo.selfZone?: PackZone`, `Formation.selfZone?: PackZone`, l'attribut `data-zone` du canevas en séance de groupe.

- [ ] **Écrire les tests**
  - `group-formation.test.ts` : avec `selfZone: 'front'`, tous les membres sont derrière moi ou à ma hauteur et `out.selfZone === 'front'` ; avec un membre `zone: 'front'`, il est devant moi ; hors séance de groupe, `selfZone` est absent.
  - `pack-traffic.test.ts` : `ride` prend un `zoneAt(t, i)` (membres et `selfZone`) ; mêmes plafonds (superposés < 0,4 s, masqué < 1 s) pour 3, 4, 8 et 16 coureurs à 0,75 et 1, avec `zoneAt = t < 40 || t >= 80 ? 'pack' : ['front', 'back', 'pack'][i % 3]`.
  - `group-ride-kit.test.ts`, sur un `w` factice (le `tick` capturé, `performance.now` piloté, `zoneGroup` qui note la place sur le membre) :

```ts
it('annonce ma place quand elle change, la redit si la salle l’a oubliée, et la retire à la fin de la séance', () => {
  const { tick, w, self } = ticking(); // FTP 200, palier à 100 %, `stepElapsedS` 100
  tick(20, 210);
  expect(w.world.zoneGroup.mock.calls).toEqual([['front']]);
  expect(w.packInfo()?.selfZone).toBe('front');
  self.zone = undefined; // recalage : la salle a oublié
  tick(2, 210);
  expect(w.world.zoneGroup.mock.calls).toEqual([['front'], ['front']]);
  w.workoutSession.state!.done = true;
  tick(2, 210);
  expect(w.world.zoneGroup.mock.calls.at(-1)).toEqual(['pack']);
});
```

- [ ] `npx vitest run src/render/riders src/composition/group-ride-kit.test.ts` → les nouveaux tests échouent.
- [ ] Brancher :
  - `GroupFormation` passe `selfZone` et `r.zone` au peloton ; `RideView` écrit `data-zone` quand il change ;
  - `online.ts` : `ridersHere` donne aussi la `zone` du membre ;
  - `group-ride-kit.ts` : à chaque `tick` en groupe, `EffortZone.update` (séance finie ou absente : `reset`) ; si la place diffère de celle que le groupe connaît de moi, `w.world.zoneGroup`, au plus une fois par seconde ; `reset` au démarrage de la sortie ; `w.packInfo` enrichi de `selfZone`.
- [ ] Même commande → tout passe. Un plafond de `pack-traffic` dépassé se corrige dans `pack.ts` (ordre des mouvements), sans relever le plafond.
- [ ] Scénario `group`, après l'étape de la couronne : monter l'intensité de 6 % avec le bouton « plus dur » de la séance ; attendre `data-zone="front"` et le message `groupZone` `front` reçu par la salle simulée (jusqu'à 120 s) ; redescendre et attendre `data-zone="pack"`. Décrire l'étape dans `tools/e2e/README.md`.
- [ ] `docs/design/groupe.md` : les trois places, l'écart à la consigne, ce qui circule. Spec : « Approuvée » et les réglages faits en route.
- [ ] Nouveauté : `kind: 'improved'`, titre « Tes jambes te placent », texte « En séance de groupe, pousse au-dessus de ta consigne pour passer devant, lève le pied et tu glisses derrière. » ; `npx vitest run src/domain/whatsnew`.
- [ ] `npx vitest run`, `npm run lint`, `npm run typecheck`, `npm run build && npm run budget` → tout passe, ≤ 168 Kio.
- [ ] Commit : `feat(groupe): tes jambes te placent dans le peloton`, pousser, mettre à jour la PR 338 (description, sortie du brouillon), suivre la CI sur les cinq profils.
