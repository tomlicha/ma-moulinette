import { FriendsList } from '../app/friends-list';
import { GroupSession, type GroupLeaveReason } from '../app/group-session';
import { changeFriend, fetchFriends } from '../infra/net/friends';
import type { GroupDrift } from '../domain/group/drift';
import { GroupPace } from '../domain/group/group-pace';
import type { Workout } from '../domain/workout/model';
import type { OnlineRider } from '../infra/net/group-protocol';
import { lazyOnline } from '../ui/online/lazy-online';
import { setupOnlineChip } from '../ui/online/online-chip';
import { friendErrorText, groupPill, leftText } from '../ui/online/online-model';
import { followEndText } from '../ui/ride/follow-view';
import { byId as $ } from '../ui/shared/dom';
import type { Wiring } from './wiring';

/**
 * Rouler avec d'autres, côté accueil et séance de groupe (docs/design/groupe.md) : la pastille « En ligne », le panneau
 * (coureurs en ligne avec recherche, séances de groupe, salle d'attente) et le départ commun. Vient après `group` (le suivi),
 * dont il réutilise le geste « rejoindre ». La règle est dans `app/group-session.ts` ; ici, on la branche à la sortie, à la
 * séance, à la salle et à l'écran.
 */
export function composeOnline(w: Wiring): void {
  const groups = new GroupSession({ world: w.world, selfSlot: () => w.world.slot });
  w.group = groups;

  // La salle : ce qu'elle dit des groupes (le suivi lit le sien dans `group.ts`, sur le même message), et sa connexion perdue.
  const followHandle = w.world.onGroup;
  w.world.onGroup = (msg) => {
    followHandle?.(msg);
    groups.handle(msg);
  };
  // Mes amis : ceux que j'ai ajoutés depuis la liste « En ligne », rangés avec mon compte et dits à la salle à chaque connexion.
  const friends = new FriendsList({
    api: { list: () => fetchFriends(), add: (id) => changeFriend({ add: id }), remove: (id) => changeFriend({ remove: id }) },
    world: w.world,
  });
  const previousOnStatus = w.world.onStatus;
  w.world.onStatus = (s) => {
    previousOnStatus?.(s);
    if (s === 'online') {
      void friends.load();
      if (groups.worldBack()) w.log('séance de groupe : place reprise');
    } else {
      // `retrying` : la connexion va revenir et la salle garde ma place un moment ; tout autre état (compte, version) est définitif.
      if (groups.worldLost(s === 'retrying')) w.log('séance de groupe : place gardée');
      friends.clear();
    }
  };

  const courseName = (id: string) => w.journey.network.course(id)?.name ?? id;

  /** Pourquoi on ne peut ni rejoindre un coureur ni un groupe maintenant ; `undefined` : on peut. */
  const blockReason = (): string | undefined =>
    w.rideSession.active
      ? 'Une sortie est en cours : termine-la avant de rejoindre quelqu’un.'
      : !w.trainerCtl.connected
        ? 'Connecte ton home trainer pour rouler avec d’autres.'
        : undefined;

  /** La liste « En ligne » telle que je la vois : mes amis en tête, d'après ma liste (elle suit mon geste sans attendre la salle). */
  const withFriends = (riders: readonly OnlineRider[]): OnlineRider[] =>
    riders.map((r) => ({ ...r, friend: friends.has(r.uid) })).sort((a, b) => Number(b.friend) - Number(a.friend));

  const planNow = () => ({ workoutName: w.workoutSession.workout?.name, courseName: courseName(w.home.selectedCourseId()) });

  const online = lazyOnline(
    $<HTMLDialogElement>('online-panel'),
    {
      search: (q) => groups.refreshOnline(q),
      joinRider: (slot, name) => {
        online.panel?.notice('');
        online.panel?.close();
        w.follow.request(slot, name, 'place');
      },
      toggleFriend: (uid, name, on) => {
        online.panel?.notice('');
        void (on ? friends.add(uid, name) : friends.remove(uid)).then((r) => {
          if (r !== 'ok') online.panel?.notice(friendErrorText(r));
        });
      },
      joinGroup: (id) => {
        online.panel?.notice('');
        if (!w.trainerCtl.canErg) return online.panel?.notice('Une séance de groupe pilote ton trainer en ERG : il doit savoir le faire.');
        groups.join(id);
      },
      createGroup: (startInS) => {
        const workout = w.workoutSession.workout;
        online.panel?.notice('');
        if (!workout) return;
        if (!w.trainerCtl.canErg) return online.panel?.notice('Une séance de groupe pilote ton trainer en ERG : il doit savoir le faire.');
        // Le groupe prend l'allure de son créateur : sa FTP et sa masse du moment fixent la vitesse de tous.
        groups.create(workout, w.home.selectedCourseId(), startInS, { ftpW: w.readFtp(), massKg: w.riderInputs.rideMassKg });
      },
      leaveGroup: () => groups.leave('manual'),
      onClose: () => undefined,
    },
    { serverNow: () => groups.serverNow(), courseName },
    (panel) => {
      panel.setBlock(blockReason());
      panel.setPlan(planNow());
      panel.setGroup(groups.group);
      panel.render(withFriends(groups.online.riders), groups.online.groups, groups.online.total);
    },
  );

  const chip = setupOnlineChip($('home-online-chip'), () => {
    if (w.router.current() !== 'accueil') w.router.go('accueil'); // le panneau vit dans l'écran d'accueil
    online.open();
  });

  // La porte du garage montre mes amis dehors, et on les rejoint d'un toucher (composition/garage-kit.ts).
  w.garageOnline = {
    connected: () => w.world.status === 'online',
    riders: () => withFriends(groups.online.riders),
    refresh: () => groups.refreshOnline(),
    onChange: (cb) => {
      groups.on('online', cb);
      friends.on('changed', cb);
    },
    blockReason,
    // Depuis la porte : le personnage ne va vers la porte qu'une fois l'ami d'accord (composition/departure-kit.ts).
    join: (slot, name) => w.departure.askFriend(slot, name),
  };
  // En développement, sans salle, des amis factices : la porte s'essaie (et ses scénarios) sans serveur de comptes.
  if (import.meta.env.DEV) {
    const real = w.garageOnline;
    const demo = ['Léa', 'Marc', 'Zoé'].map((name, k) => ({ slot: 9001 + k, name, friend: true, riding: k < 2, open: true }));
    w.garageOnline = {
      ...real,
      connected: () => true,
      riders: () => (real.connected() ? real.riders() : demo),
      join: (slot, name) => (real.connected() ? real.join(slot, name) : w.log(`garage : ami factice « ${name} », rien à rejoindre`)),
    };
  }

  // Pastille et panneau suivent l'état de la salle, de la séance et du trainer : un coup d'œil par seconde suffit.
  setInterval(() => {
    chip.setOthers(w.world.status === 'online' ? Math.max(0, w.world.population - 1) : undefined);
    online.whenLoaded((panel) => {
      panel.setBlock(blockReason());
      panel.setPlan(planNow());
    });
  }, 1000);

  // La vue place les membres du groupe autour de moi (render/riders/group-formation.ts).
  w.leaderSlot = () => groups.markedLeaderSlot;
  const here = w.ridersHere;
  w.ridersHere = () => here().map((r) => ({ ...r, groupRank: groups.running ? groups.members().findIndex((m) => m.slot === r.slot) : -1 }));

  /** Se compare aux autres membres du groupe : seul hors du peloton, il se recale (docs/design/groupe.md). */
  let drift: GroupDrift | undefined; // chargé au premier départ (budget du lancement)
  groups.on('resync', (plan) => {
    w.journey.refreshRouting();
    w.rideSession.repace(new GroupPace(plan.workout, () => groups.elapsedMs(), plan.ref));
    drift?.reset();
    w.log('séance de groupe : recalé sur le groupe');
    w.followNotice('Recalé sur le groupe.');
  });

  // Un choix du créateur est arrivé : le prolongement de la route déjà calculé par défaut n'est plus le bon.
  groups.on('routes', () => w.journey.refreshRouting());

  groups.on('online', (d) => online.whenLoaded((panel) => panel.render(withFriends(d.riders), d.groups, d.total)));
  friends.on('changed', () => online.whenLoaded((panel) => panel.render(withFriends(groups.online.riders), groups.online.groups, groups.online.total)));
  // Le fil du groupe dans le journal (donc dans les rapports d'erreur) : on y lit si l'on a bien été inscrit avant une coupure.
  let loggedGroup = '';
  groups.on('changed', (g) => {
    const line = g ? `${g.id}, ${g.members.length} membre(s), ${groups.isLeader ? 'créateur' : 'invité'}` : '';
    if (line !== loggedGroup && (loggedGroup = line)) w.log(`séance de groupe : ${line}, départ dans ${Math.round(-groups.elapsedMs() / 1000)} s`);
    online.whenLoaded((panel) => panel.setGroup(g));
    w.crowd.setGroupLine(g && groups.running ? groupPill(g.members.length) : undefined);
  });

  // Les refus du suivi (« n'accepte pas d'être rejoint ») se lisent aussi dans le panneau, d'où l'on a demandé.
  w.follow.on('ended', (reason, name) => online.whenLoaded((panel) => panel.notice(followEndText(reason, name))));

  /** La séance choisie sur l'accueil avant le départ du groupe : on la remet à la fin. */
  let before: Workout | undefined;

  /** Le départ : même séance, même parcours, au même instant. */
  groups.on('go', (plan) => {
    if (w.rideSession.active || w.workoutSession.running) return groups.leave('busy');
    if (!w.trainerCtl.connected) return groups.leave('missed');
    w.autoStart.disarm();
    void import('../domain/group/drift').then((m) => (drift ??= new m.GroupDrift()));
    before = w.workoutSession.workout;
    w.workoutSession.select(plan.workout);
    // Le même trajet pour tous, donc la même simulation : au carrefour, le choix du créateur du groupe, relayé par la salle.
    w.journey.setGroupRouting({
      choiceFor: (leg) => groups.routeFor(leg),
      get decides() {
        return groups.isLeader;
      },
      decide: (leg, index) => groups.decide(leg, index),
    });
    online.panel?.close();
    w.router.go('sortie');
    const pace = new GroupPace(plan.workout, () => groups.elapsedMs(), plan.ref);
    w.rideSession.start(w.riderInputs.rideMassKg, plan.courseId, undefined, pace);
    w.workoutSession.start(() => groups.elapsedS());
    w.crowd.setGroupLine(groupPill(groups.members().length));
    w.log(`séance de groupe : ${plan.name}, ${plan.workout.name}`);
  });

  /** On n'est plus dans le groupe (choix, décrochage, fin, connexion perdue) : la sortie redevient libre. */
  groups.on('left', (reason: GroupLeaveReason, name: string) => {
    loggedGroup = '';
    w.log(`séance de groupe : sortie (${reason})`);
    w.crowd.setGroupLine(undefined);
    const wasRiding = w.rideSession.paced || w.workoutSession.synced;
    if (w.workoutSession.synced) w.workoutSession.stop('séance de groupe quittée');
    if (w.rideSession.paced) w.rideSession.releasePacing();
    w.journey.setGroupRouting(undefined);
    if (wasRiding && before !== undefined) w.workoutSession.select(before);
    before = undefined;
    const text = leftText(reason, name);
    if (text) {
      w.log(`séance de groupe : ${text}`);
      online.whenLoaded((panel) => panel.notice(text));
      w.followNotice(text);
    }
  });

  // La séance de groupe va jusqu'au bout, ou on l'arrête : dans les deux cas, on quitte le groupe.
  w.workoutSession.on('ended', () => {
    if (groups.group) groups.leave('manual');
  });
  w.rideSession.on('stopped', () => {
    if (groups.group) groups.leave('manual');
  });

  // Chaque pas de la sortie en groupe : sans pédaler pendant une minute, on sort du groupe.
  let lastMs = performance.now();
  w.rideSession.on('started', () => {
    lastMs = performance.now();
    drift?.reset();
  });
  w.rideSession.on('tick', ({ snapshot, powerW }) => {
    const now = performance.now();
    const dtS = Math.min(1, (now - lastMs) / 1000);
    lastMs = now;
    if (!groups.running) return;
    groups.update(dtS, powerW);
    // Les autres membres qui roulent et que la salle nous montre : on doit être avec eux.
    // Leurs positions reçues, pas leurs places à l'écran : c'est elles qui disent si l'on s'est écarté.
    const seen = w.ridersHere().filter((r) => r.riding && r.groupRank! >= 0);
    const p = w.journey.pointAt(snapshot.distanceM);
    if (drift?.update(dtS, p, seen.map((r) => r.point), groups.members().length - 1)) groups.resync();
  });
}
