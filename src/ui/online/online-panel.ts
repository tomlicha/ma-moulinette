import { tr } from '../../shared/i18n/tr';
import './online.css';
import type { Workout } from '../../domain/workout/model';
import type { GroupMember, GroupState, GroupSummary, OnlineRider } from '../../infra/net/group-protocol';
import { ICON_CLOSE } from '../whatsnew/whats-new-art';
import { FINAL_COUNT_MS, START_DELAYS, countdownText, createPick, durationText, groupLine, joinBlock, lobbyRule, riderStatus, ridersTitle, type JoinBlocks } from './online-model';

/**
 * « Rouler avec d'autres » (docs/design/groupe.md) : un panneau qui glisse depuis la droite, ouvert depuis l'accueil ou, en
 * attendant un départ, depuis la sortie (la pastille, departure-pill.ts) sans l'arrêter. Les
 * coureurs en ligne (avec recherche) et leur bouton **Rejoindre**, les séances de groupe ouvertes, de quoi **créer** la sienne
 * (séance, parcours et délai ; les listes partent du choix de l'accueil), et, une fois dans un groupe, la salle d'attente : décompte, profil de la
 * séance, qui pédale déjà, s'échauffer, et partir maintenant pour le meneur.
 * Il affiche et signale des intentions ; ce que la salle en fait est dans `GroupSession` et `FollowSession`.
 */

export interface OnlineActions {
  /** Demande la liste à la salle (`q` : filtre sur le nom). */
  search(q: string): void;
  /** Rejoindre un coureur en sortie : la sortie repart derrière lui. */
  joinRider(slot: number, name: string): void;
  joinGroup(id: string): void;
  /** Ajouter (`on`) ou retirer un coureur de mes amis : `uid` est son compte. */
  toggleFriend(uid: string, name: string, on: boolean): void;
  /** Créer une séance de groupe qui démarre dans `startInS` secondes, avec la séance et le parcours pris dans le panneau. */
  createGroup(startInS: number, workoutValue: string, courseId: string): void;
  leaveGroup(): void;
  /** Rouler sur le parcours du groupe en attendant le départ. */
  warmUp(): void;
  /** Le meneur n'attend pas l'heure prévue. */
  startNow(): void;
  /** Le panneau se ferme : plus besoin de rafraîchir la liste. */
  onClose(): void;
}

/** Ce que la création d'une séance de groupe propose, et le choix de l'accueil, qui préremplit les listes. */
export interface CreatePlan {
  workouts: { value: string; label: string }[];
  courses: { id: string; name: string }[];
  /** La séance choisie sur l'accueil, vide en sortie libre. */
  workoutValue: string;
  courseId: string;
}

/** Ce qui bouge pendant l'attente. */
export interface LobbyLive {
  /** Les membres qui pédalent déjà, par numéro dans la salle. */
  riding: ReadonlySet<number>;
  /** Je mène le groupe. */
  leading: boolean;
  /** Je roule déjà : plus rien à lancer pour s'échauffer. */
  active: boolean;
}

const STILL: LobbyLive = { riding: new Set(), leading: false, active: false };

// Gabarit statique : aucune donnée n'y est écrite, le contenu passe par textContent.
const TEMPLATE = `
<aside class="op-panel">
  <header class="op-head">
    <h2 id="op-title" class="op-title" data-o="title"></h2>
    <button class="op-close" type="button" data-o="close" aria-label="${tr('Fermer')}">${ICON_CLOSE}</button>
  </header>
  <div class="op-scroll" data-o="scroll">
    <p class="op-block" data-o="block" role="status" hidden></p>
    <p class="op-notice" data-o="notice" role="status" hidden></p>

    <section class="op-lobby" data-o="lobby" aria-labelledby="op-lobby-title" hidden>
      <div class="op-lobby-head">
        <div class="op-lobby-id">
          <p class="op-kicker">${tr('Salle d’attente')}</p>
          <h3 id="op-lobby-title" class="op-name" data-o="lobby-name"></h3>
          <p class="op-sub" data-o="lobby-sub"></p>
        </div>
        <p class="op-count" data-o="lobby-count" role="timer"><span data-o="count-label"></span> <b data-o="count-value"></b></p>
      </div>
      <div class="op-profile" data-o="lobby-profile"></div>
      <div class="op-lobby-go">
        <button class="op-btn" type="button" data-o="warmup" data-needs-trainer>${tr('S’échauffer')}</button>
        <button class="op-btn op-btn-quiet" type="button" data-o="now">${tr('Partir maintenant')}</button>
      </div>
      <ul class="op-list" data-o="lobby-members" aria-label="${tr('Coureurs du groupe')}"></ul>
      <p class="op-sub op-lobby-rule" data-o="lobby-leader"></p>
      <button class="op-btn op-btn-quiet op-lobby-leave" type="button" data-o="leave">${tr('Quitter le groupe')}</button>
    </section>

    <div data-o="browse">
      <label class="op-search"><span class="op-sr">${tr('Chercher un coureur')}</span><input type="search" data-o="q" maxlength="40" placeholder="${tr('Chercher un coureur')}" autocomplete="off" enterkeyhint="search" /></label>

      <section aria-labelledby="op-riders-title">
        <h3 id="op-riders-title" class="op-kicker" data-o="riders-title">${tr('En ligne')}</h3>
        <p class="op-empty" data-o="riders-block" hidden></p>
        <ul class="op-list" data-o="riders"></ul>
        <p class="op-empty" data-o="riders-empty">${tr('Personne d’autre en ligne pour l’instant.')}</p>
      </section>

      <section aria-labelledby="op-groups-title">
        <h3 id="op-groups-title" class="op-kicker">${tr('Séances de groupe')}</h3>
        <ul class="op-list" data-o="groups"></ul>
        <p class="op-empty" data-o="groups-empty">${tr('Aucune séance de groupe ouverte.')}</p>
      </section>

      <section aria-labelledby="op-create-title" class="op-create">
        <h3 id="op-create-title" class="op-kicker">${tr('Créer une séance de groupe')}</h3>
        <div class="op-create-row">
          <label class="op-select op-choice"><span class="op-sr">${tr('Séance')}</span><select data-o="workout"></select></label>
          <label class="op-select op-choice"><span class="op-sr">${tr('Parcours')}</span><select data-o="course"></select></label>
        </div>
        <div class="op-create-row">
          <label class="op-select"><span class="op-sr">${tr('Départ')}</span><select data-o="delay"></select></label>
          <button class="op-btn" type="button" data-o="create">${tr('Créer')}</button>
        </div>
      </section>

    </div>
  </div>
</aside>`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** Rafraîchissement de la liste tant que le panneau est ouvert, en ms. */
const REFRESH_MS = 5000;
/** Attente après la dernière frappe avant de chercher, en ms. */
const TYPING_MS = 300;

export function setupOnlinePanel(
  dialog: HTMLDialogElement,
  actions: OnlineActions,
  env: { serverNow: () => number; courseName: (id: string) => string; profile: (workout: Workout) => SVGElement },
) {
  dialog.className = 'op';
  dialog.setAttribute('aria-labelledby', 'op-title');
  dialog.innerHTML = TEMPLATE;
  const o = <T extends HTMLElement = HTMLElement>(key: string) => dialog.querySelector<T>(`[data-o="${key}"]`)!;

  /** On y vient par « Amis » ; une fois dans un groupe, c'est sa salle d'attente. */
  const title = (inGroup: boolean) => (o('title').textContent = inGroup ? tr('Rouler avec d’autres') : tr('Amis'));
  title(false);
  const q = o<HTMLInputElement>('q');
  const delay = o<HTMLSelectElement>('delay');
  const createBtn = o<HTMLButtonElement>('create');
  for (const d of START_DELAYS) delay.append(Object.assign(el('option'), { value: String(d.s), textContent: d.label }));
  delay.value = String(START_DELAYS[1]!.s);
  const workoutSel = o<HTMLSelectElement>('workout');
  const courseSel = o<HTMLSelectElement>('course');
  /** Ce qu'on a pris dans les listes : tant qu'on n'y a pas touché, elles suivent l'accueil. */
  let pickedWorkout: string | undefined;
  let pickedCourse: string | undefined;

  let timer: ReturnType<typeof setInterval> | undefined;
  let typing: ReturnType<typeof setTimeout> | undefined;
  let tick: ReturnType<typeof setInterval> | undefined;
  let blocks: JoinBlocks = {};
  let group: GroupState | undefined;
  let live = STILL;
  /** Ce que montrent le profil et la liste des membres : on ne les refait que s'ils changent. */
  let shownProfile = '';
  let shownMembers = '';
  let lastGroups: readonly GroupSummary[] = [];

  const search = () => actions.search(q.value.trim());

  function stopTimers() {
    clearInterval(timer);
    clearInterval(tick);
    clearTimeout(typing);
    timer = tick = typing = undefined;
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  function renderBlock() {
    const b = o('block');
    b.hidden = !blocks.group;
    b.textContent = blocks.group ?? '';
    // Une sortie en cours n'empêche que de rejoindre un coureur : la raison se lit au-dessus de leur liste.
    const r = o('riders-block');
    r.hidden = !blocks.rider || blocks.rider === blocks.group;
    r.textContent = blocks.rider ?? '';
    renderControls();
  }

  /** Les options ne sont refaites que si elles changent : une liste ouverte ne doit pas se refermer à chaque rafraîchissement. */
  function fill(select: HTMLSelectElement, options: { value: string; label: string }[], picked: string | undefined, home: string) {
    const key = JSON.stringify(options);
    if (select.dataset.key !== key) {
      select.dataset.key = key;
      select.replaceChildren(...options.map((x) => Object.assign(el('option'), { value: x.value, textContent: x.label })));
    }
    const value = createPick(
      options.map((x) => x.value),
      picked,
      home,
    );
    if (select.value !== value) select.value = value;
  }

  /** Les boutons qui demandent un trainer (rejoindre un coureur, créer, s'échauffer) : désactivés avec la raison dite en haut. */
  function renderControls() {
    createBtn.disabled = !!blocks.group || !workoutSel.value;
    for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-needs-trainer]')) b.disabled = !!blocks.group;
    for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-joins-rider]')) b.disabled = !!blocks.rider;
  }

  function renderLobby() {
    const inGroup = group !== undefined;
    o('lobby').hidden = !inGroup;
    o('browse').hidden = inGroup;
    title(inGroup);
    if (!group) return;
    o('lobby-name').textContent = group.name;
    const g = group;
    const totalS = g.workout.steps.reduce((t, s) => t + s.durationS, 0);
    o('lobby-sub').textContent = `${g.workout.name} · ${durationText(totalS)} · ${env.courseName(g.courseId)}`;
    renderProfile(g);
    renderMembers(g);
    o('lobby-leader').textContent = lobbyRule(g.workout.freeRide === true, live.leading, g.members.find((m) => m.slot === g.leader)?.name);
    o('warmup').hidden = live.active;
    renderCountdown();
  }

  function renderProfile(g: GroupState) {
    if (g.id === shownProfile) return;
    shownProfile = g.id;
    // Une balade n'a pas de profil : rien à suivre.
    o('lobby-profile').replaceChildren(...(g.workout.freeRide ? [] : [env.profile(g.workout)]));
  }

  function renderMembers(g: GroupState) {
    const rows = g.members.map((m: GroupMember) => ({ name: m.name, riding: live.riding.has(m.slot) }));
    const key = JSON.stringify([g.id, rows]);
    if (key === shownMembers) return;
    shownMembers = key;
    o('lobby-members').replaceChildren(
      ...rows.map((r) => {
        const row = el('li', 'op-row');
        const dot = el('i', `op-dot${r.riding ? ' op-riding' : ''}`);
        dot.setAttribute('aria-hidden', 'true');
        row.append(dot, el('span', 'op-who', r.name));
        if (r.riding) row.append(el('span', 'op-state op-pedals', tr('pédale')));
        return row;
      }),
    );
  }

  function renderCountdown() {
    if (!group) return;
    const wait = group.t0 - env.serverNow();
    o('count-label').textContent = wait > 0 ? tr('Départ dans') : '';
    o('count-value').textContent = wait > 0 ? countdownText(wait) : tr('C’est parti…');
    o('lobby-count').toggleAttribute('data-final', wait > 0 && wait <= FINAL_COUNT_MS);
    o('now').hidden = !live.leading || wait <= FINAL_COUNT_MS || group.eventId !== undefined;
  }

  o('close').addEventListener('click', close);
  // Toucher à côté du panneau (sur le voile) le ferme.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
  });
  dialog.addEventListener('close', () => {
    stopTimers();
    actions.onClose();
  });
  q.addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(search, TYPING_MS);
  });
  createBtn.addEventListener('click', () => actions.createGroup(Number(delay.value), workoutSel.value, courseSel.value));
  workoutSel.addEventListener('change', () => (pickedWorkout = workoutSel.value));
  courseSel.addEventListener('change', () => (pickedCourse = courseSel.value));
  o('leave').addEventListener('click', () => actions.leaveGroup());
  o('warmup').addEventListener('click', () => actions.warmUp());
  o('now').addEventListener('click', () => actions.startNow());

  return {
    open(): void {
      if (!dialog.open) dialog.showModal();
      search();
      stopTimers();
      timer = setInterval(search, REFRESH_MS);
      tick = setInterval(() => {
        renderCountdown();
        renderGroups(lastGroups);
      }, 1000);
    },

    close,

    get isOpen(): boolean {
      return dialog.open;
    },

    /** Pourquoi on ne peut pas rejoindre ou créer (pas de trainer, sortie en cours). */
    setBlock(b: JoinBlocks): void {
      blocks = b;
      renderBlock();
    },

    setPlan(p: CreatePlan): void {
      fill(workoutSel, p.workouts, pickedWorkout, p.workoutValue);
      fill(
        courseSel,
        p.courses.map((c) => ({ value: c.id, label: c.name })),
        pickedCourse,
        p.courseId,
      );
      renderControls();
    },

    /** Un message passager en haut (« Ce groupe est complet »). Vide : rien. */
    notice(text: string): void {
      const n = o('notice');
      n.textContent = text;
      n.hidden = !text;
    },

    /** Le groupe où l'on est (salle d'attente), ou `undefined`. */
    setGroup(g: GroupState | undefined, now: LobbyLive = STILL): void {
      group = g;
      live = now;
      renderLobby();
    },

    /** La réponse de la salle : coureurs en ligne, groupes ouverts. */
    render(riders: readonly OnlineRider[], groups: readonly GroupSummary[], total: number): void {
      renderRiders(riders, total);
      lastGroups = groups;
      renderGroups(groups);
      renderControls();
    },
  };

  function renderRiders(riders: readonly OnlineRider[], total: number) {
    o('riders-title').textContent = ridersTitle(riders.length, total);
    o('riders-empty').hidden = riders.length > 0;
    o('riders-empty').textContent = q.value.trim() ? tr('Personne ne porte ce nom.') : tr('Personne d’autre en ligne pour l’instant.');
    o('riders').replaceChildren(
      ...riders.map((r) => {
        const row = el('li', 'op-row');
        const dot = el('i', `op-dot${r.riding || r.activity === 'run' ? ' op-riding' : ''}`);
        dot.setAttribute('aria-hidden', 'true');
        const name = el('span', 'op-who', r.name);
        row.append(dot, name, el('span', 'op-state', riderStatus(r)));
        const star = el('button', `op-star${r.friend ? ' op-friend' : ''}`, r.friend ? '★' : '☆');
        star.type = 'button';
        star.setAttribute('aria-pressed', String(r.friend));
        star.setAttribute('aria-label', r.friend ? tr('Retirer {name} de mes amis', { name: r.name }) : tr('Ajouter {name} à mes amis', { name: r.name }));
        star.title = r.friend ? tr('Retirer de mes amis') : tr('Ajouter à mes amis');
        star.addEventListener('click', () => actions.toggleFriend(r.uid, r.name, !r.friend));
        row.append(star);
        if (r.riding && r.open) {
          const join = el('button', 'op-btn', tr('Rejoindre'));
          join.type = 'button';
          join.dataset.joinsRider = '';
          join.setAttribute('aria-label', tr('Rejoindre {name}', { name: r.name }));
          join.addEventListener('click', () => actions.joinRider(r.slot, r.name));
          row.append(join);
        }
        return row;
      }),
    );
  }

  function renderGroups(groups: readonly GroupSummary[]) {
    o('groups-empty').hidden = groups.length > 0;
    o('groups').replaceChildren(
      ...groups.map((g) => {
        const row = el('li', 'op-row op-group');
        const text = el('div', 'op-group-txt');
        text.append(el('b', 'op-who', g.name), el('span', 'op-state', groupLine(g, env.serverNow(), env.courseName(g.courseId))));
        const join = el('button', 'op-btn', tr('Rejoindre'));
        join.type = 'button';
        join.setAttribute('aria-label', tr('Rejoindre {name}, {durationS}', { name: g.name, durationS: durationText(g.durationS) }));
        const reason = joinBlock(g, env.serverNow(), blocks);
        join.disabled = !!reason;
        if (reason) join.title = reason;
        join.addEventListener('click', () => actions.joinGroup(g.id));
        row.append(text, join);
        return row;
      }),
    );
  }
}

/** Ce que `setupOnlinePanel` rend. */
export type OnlinePanel = ReturnType<typeof setupOnlinePanel>;
