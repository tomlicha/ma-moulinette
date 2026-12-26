/** Rouler avec d'autres, une fois qu'on y touche : le panneau, la salle d'attente, le départ et la séance de groupe. Chargé à part (composition/online.ts). */
import type { FriendsList } from '../app/friends-list';
import type { GroupInvite, GroupLeaveReason, GroupPlan } from '../app/group-session';
import { GroupPace } from '../domain/group/group-pace';
import type { Workout } from '../domain/workout/model';
import type { GroupState, OnlineRider } from '../infra/net/group-protocol';
import { setupDeparturePill } from '../ui/online/departure-pill';
import { friendErrorText, groupPill, inviteAllowed, leftNoticePlace, leftText } from '../ui/online/online-model';
import { setupOnlinePanel, type CreatePlan, type LobbyLive } from '../ui/online/online-panel';
import { followEndText } from '../ui/ride/follow-view';
import { byId as $ } from '../ui/shared/dom';
import { createBaladeKit } from './balade-kit';
import { createGroupRideKit } from './group-ride-kit';
import type { Wiring } from './wiring';

export interface OnlineKitDeps {
  friends: FriendsList;
  /** La liste « En ligne », mes amis en tête. */
  withFriends(riders: readonly OnlineRider[]): OnlineRider[];
  /** Pourquoi on ne peut pas rejoindre un coureur. */
  riderBlock(): string | undefined;
  trainerBlock(): string | undefined;
  // Fourni par le lancement, qui l'a déjà : l'importer d'ici éclaterait ses modules en fichiers de plus (budget).
  /** Le profil d'une séance, à ma FTP. */
  profile(workout: Workout): SVGElement;
}

export interface OnlineKit {
  /** Ouvre le panneau : la liste, ou la salle d'attente quand on est dans un groupe. */
  open(): void;
  /** Un ami ouvre une séance. */
  invite(i: GroupInvite): void;
  /** C'est l'heure : on roule avec le groupe. */
  depart(plan: GroupPlan): void;
  /** Le groupe est perdu : le dire dans le panneau, ou là où cela se verra. */
  notice(text: string): void;
}

export function createOnlineKit(w: Wiring, { friends, withFriends, riderBlock, trainerBlock, profile }: OnlineKitDeps): OnlineKit {
  const groups = w.group;
  /** Le rythme d'un groupe. */
  const pace = (plan: GroupPlan) => new GroupPace(plan.workout, () => groups.elapsedMs(), plan.ref);
  const courseName = (id: string) => w.journey.network.course(id)?.name ?? id;

  /** Une séance de groupe pilote le trainer : sans ERG, on le dit et on n'y entre pas. */
  const ergReady = (): boolean => {
    panel.notice(w.trainerCtl.canErg ? '' : 'Une séance de groupe pilote ton trainer en ERG : il doit savoir le faire.');
    return w.trainerCtl.canErg;
  };
  const joinGroup = (id: string) => {
    if (ergReady()) groups.join(id);
  };

  const panel = setupOnlinePanel(
    $<HTMLDialogElement>('online-panel'),
    {
      search: (q) => groups.refreshOnline(q),
      joinRider: (slot, name) => {
        panel.notice('');
        panel.close();
        w.follow.request(slot, name, 'place');
      },
      toggleFriend: (uid, name, on) => {
        panel.notice('');
        void (on ? friends.add(uid, name) : friends.remove(uid)).then((r) => {
          if (r !== 'ok') panel.notice(friendErrorText(r));
        });
      },
      joinGroup,
      createGroup: (startInS, workoutValue, courseId) => {
        const workout = w.catalog.resolve(workoutValue);
        // Le groupe prend l'allure de son créateur : sa FTP et sa masse du moment fixent la vitesse de tous.
        if (workout && ergReady()) groups.create(workout, courseId, startInS, { ftpW: w.readFtp(), massKg: w.riderInputs.rideMassKg });
      },
      leaveGroup: () => groups.leave('manual'),
      warmUp: () => {
        panel.close();
        if (w.rideSession.active || w.runActive()) return;
        w.router.go('sortie');
        // Après le routeur, qui arme le départ automatique. Jamais `startRide` : il lancerait une course, garage en course à pied.
        w.autoStart.disarm();
        w.rideSession.start(w.riderInputs.rideMassKg, w.rideCourseId(), undefined, undefined, w.carriedRecordedM());
      },
      startNow: () => groups.startNow(),
      onClose: () => undefined,
    },
    { serverNow: () => groups.serverNow(), courseName, profile },
  );

  const pill = setupDeparturePill(
    $('group-departure'),
    {
      open: () => openPanel(),
      // Le panneau s'ouvre dans tous les cas : sur la salle d'attente, ou sur ce qui empêche de rejoindre.
      join: (id) => {
        if (!trainerBlock()) joinGroup(id);
        openPanel();
      },
    },
    { serverNow: () => groups.serverNow() },
  );

  const canInvite = () => inviteAllowed({ inGroup: groups.group !== undefined, workoutRunning: w.workoutSession.running || w.runActive() });

  /** Qui pédale déjà : ce que la salle nous montre, et nous. */
  const live = (): LobbyLive => {
    const active = w.rideSession.active;
    const riding = new Set(w.world.riders().filter((r) => r.riding && r.sport !== 'run').map((r) => r.slot));
    if (active && w.world.slot !== undefined) riding.add(w.world.slot);
    return { riding, leading: groups.isLeader, active: active || w.runActive() };
  };

  /** Les listes de la création, et le choix de l'accueil qui les préremplit. */
  const createPlan = (): CreatePlan => {
    const home = w.homeWorkouts.choice;
    // `home` reste proposée même rangée (séance planifiée passée), quand le cycliste l'a choisie pour la refaire.
    const { mine, samples } = w.catalog.choices('ride', home);
    return { workouts: [...mine, ...samples], courses: w.journey.network.courses.filter((c) => !c.sport), workoutValue: home, courseId: w.home.selectedCourseId() };
  };

  const showList = () => panel.render(withFriends(groups.online.riders), groups.online.groups, groups.online.total);
  const refresh = () => {
    const g = groups.group;
    panel.setBlock({ rider: riderBlock(), group: trainerBlock(), started: riderBlock() });
    // Panneau fermé, rien à montrer : le carnet des séances n'est pas relu à chaque seconde.
    if (panel.isOpen) panel.setPlan(createPlan());
    panel.setGroup(g, live());
    pill.setGroup(g && groups.pending ? { t0: g.t0, count: g.members.length } : undefined);
    if (!canInvite()) pill.hideInvite();
  };
  // Panneau et pastille suivent l'état de la salle, de la séance et du trainer : un coup d'œil par seconde suffit.
  setInterval(refresh, 1000);
  w.rideSession.on('started', refresh);

  /** Ouvre le panneau, à jour tout de suite. */
  function openPanel(): void {
    panel.open();
    refresh();
  }

  /** Un groupe perdu se dit où l'on est (`leftNoticePlace`). */
  function tellLost(text: string): void {
    panel.notice(text);
    const place = leftNoticePlace({
      text,
      onRideScreen: w.router.current() === 'sortie',
      panelOpen: panel.isOpen,
      busy: w.rideSession.active || w.runActive() || w.workoutSession.running || w.departure.phase !== 'idle',
    });
    if (place === 'panel') openPanel();
    if (place === 'toast') pill.left(text);
  }

  /** La séance partie : départ, recalage, dérive. */
  const departure = createGroupRideKit(w, pace, () => panel.close());
  const balade = createBaladeKit(w, departure);

  groups.on('online', showList);
  friends.on('changed', showList);
  // Les refus du suivi (« n'accepte pas d'être rejoint ») se lisent aussi dans le panneau, d'où l'on a demandé.
  w.follow.on('ended', (reason, name) => panel.notice(followEndText(reason, name)));

  // Le fil du groupe dans le journal (donc dans les rapports d'erreur) : on y lit si l'on a bien été inscrit avant une coupure.
  let loggedGroup = '';
  const onGroup = (g: GroupState | undefined) => {
    const line = g ? `${g.id}, ${g.members.length} membre(s), ${groups.isLeader ? 'créateur' : 'invité'}` : '';
    if (line !== loggedGroup && (loggedGroup = line)) w.log(`séance de groupe : ${line}, départ dans ${Math.round(-groups.elapsedMs() / 1000)} s`);
    refresh();
    // En balade, la pastille est tenue par balade-kit.ts.
    if (!groups.running || groups.formed) w.crowd.setGroupLine(g && groups.formed ? groupPill(g.members.length) : undefined);
  };
  groups.on('changed', onGroup);

  /** La séance choisie sur l'accueil avant le départ du groupe : on la remet à la fin. */
  let before: Workout | undefined;

  /** On n'est plus dans le groupe (choix, décrochage, fin, connexion perdue) : la sortie redevient libre. */
  groups.on('left', (reason: GroupLeaveReason, name: string) => {
    w.log(`séance de groupe : sortie (${reason})`);
    w.crowd.setGroupLine(undefined);
    const wasRiding = w.rideSession.paced || w.workoutSession.synced;
    if (w.workoutSession.synced) w.workoutSession.stop('séance de groupe quittée');
    if (w.rideSession.paced) w.rideSession.releasePacing();
    w.journey.setGroupRouting(undefined);
    // Sans séance à l'accueil avant le départ, celle du groupe ne doit pas y rester.
    if (wasRiding) {
      w.workoutSession.select(before);
      // La séance arrêtée plus haut les avait mis à jour avec celle du groupe encore choisie.
      w.refreshWorkoutButtons();
    }
    before = undefined;
    const text = leftText(reason, name);
    if (text) {
      w.log(`séance de groupe : ${text}`);
      tellLost(text);
      w.followNotice(text);
    }
  });

  // Une fois partie, la séance de groupe va jusqu'au bout, ou on l'arrête : dans les deux cas, on quitte le groupe.
  const leaveIfOver = () => departure.leaveIfOver(groups);
  w.workoutSession.on('ended', leaveIfOver);
  w.rideSession.on('stopped', leaveIfOver);

  // Le groupe et la liste ont pu arriver pendant le chargement.
  onGroup(groups.group);
  showList();

  return {
    open: openPanel,
    invite: (i) => {
      if (canInvite()) pill.invite(i);
    },
    depart: (plan) => {
      if (groups.group?.id !== plan.id) return; // quitté le temps du chargement
      if (plan.workout.freeRide) return balade.start(plan);
      const out = departure.depart(plan);
      if (!out.ok) return groups.leave(out.reason);
      before = out.before;
      refresh();
      w.crowd.setGroupLine(groupPill(groups.members().length));
      w.log(`séance de groupe : ${plan.name}, ${plan.workout.name}`);
      // Sans quoi la sortie resterait au rythme d'une séance finie, immobile : on quitte aussitôt, la sortie redevient libre.
      if (out.over) groups.leave('manual');
    },
    notice: tellLost,
  };
}
