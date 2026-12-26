import { FriendsList } from '../app/friends-list';
import { GroupSession, type GroupPlan } from '../app/group-session';
import { changeFriend, fetchFriends } from '../infra/net/friends';
import { GroupPace } from '../domain/group/group-pace';
import type { Workout } from '../domain/workout/model';
import type { OnlineRider } from '../infra/net/group-protocol';
import { workoutCard } from '../ui/home/home-workouts-model';
import { profileSvg } from '../ui/home/home-workouts-view';
import { setupOnlineChip } from '../ui/online/online-chip';
import { byId as $ } from '../ui/shared/dom';
import type { OnlineKit } from './online-kit';
import type { Wiring } from './wiring';

/**
 * Rouler avec d'autres, côté accueil et séance de groupe (docs/design/groupe.md) : la salle, mes amis, la pastille « En ligne »
 * et la porte du garage. Le reste (panneau, salle d'attente, pastille du départ, départ commun) est chargé à la demande :
 * online-kit.ts. Vient après `group` (le suivi), dont il réutilise le geste « rejoindre ». La règle est dans `app/group-session.ts`.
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
  // Arrivées, départs, et mon retour dans la salle : la porte du garage en tient compte.
  const rosterListeners: ((left: boolean) => void)[] = [];
  const rosterChanged = (left: boolean) => rosterListeners.forEach((cb) => cb(left));
  const previousOnRoster = w.world.onRoster;
  w.world.onRoster = (event, name) => {
    previousOnRoster?.(event, name);
    rosterChanged(event === 'leave');
  };
  const previousOnStatus = w.world.onStatus;
  w.world.onStatus = (s) => {
    previousOnStatus?.(s);
    if (s === 'online') {
      rosterChanged(false);
      void friends.load();
      if (groups.worldBack()) w.log('séance de groupe : place reprise');
    } else {
      // `retrying` : la connexion va revenir et la salle garde ma place un moment ; tout autre état (compte, version) est définitif.
      if (groups.worldLost(s === 'retrying')) w.log('séance de groupe : place gardée');
      friends.clear();
    }
  };

  /** Pourquoi on ne peut pas rejoindre un coureur maintenant ; `undefined` : on peut. */
  const riderBlock = (): string | undefined => (w.rideSession.active ? 'Une sortie est en cours : termine-la avant de rejoindre quelqu’un.' : trainerBlock(w));

  /** La liste « En ligne » telle que je la vois : mes amis en tête, d'après ma liste (elle suit mon geste sans attendre la salle). */
  const withFriends = (riders: readonly OnlineRider[]): OnlineRider[] =>
    riders.map((r) => ({ ...r, friend: friends.has(r.uid) })).sort((a, b) => Number(b.friend) - Number(a.friend));

  /**
   * Le panneau, la salle d'attente, la pastille et la séance partie (online-kit.ts) : chargés à la première ouverture, au premier
   * groupe ou à la première invitation. Un chargement raté se retente à la demande suivante.
   */
  let kit: OnlineKit | undefined;
  let loading: Promise<OnlineKit> | undefined;
  const pace = (plan: GroupPlan) => new GroupPace(plan.workout, () => groups.elapsedMs(), plan.ref);
  const profile = (workout: Workout) => profileSvg(workoutCard('', workout, w.readFtp()), true);
  const loadKit = () =>
    (loading ??= import('./online-kit').then(
      (m) => (kit = m.createOnlineKit(w, { friends, withFriends, riderBlock, trainerBlock: () => trainerBlock(w), pace, profile })),
      (e: unknown) => {
        loading = undefined;
        throw e;
      },
    ));
  const failed = (e: unknown) => w.log(`rouler avec d’autres : chargement impossible (${e instanceof Error ? e.message : e})`);

  const chip = setupOnlineChip($('home-online-chip'), () => void loadKit().then((k) => k.open(), failed));

  // La porte du garage montre mes amis dehors, et on les rejoint d'un toucher (composition/garage-kit.ts).
  w.garageOnline = {
    connected: () => w.world.status === 'online',
    riders: () => withFriends(groups.online.riders),
    refresh: () => groups.refreshOnline(),
    onChange: (cb) => {
      groups.on('online', cb);
      friends.on('changed', cb);
    },
    here: (slot) => w.world.has(slot),
    onRoster: (cb) => rosterListeners.push(cb),
    panelOpen: () => $<HTMLDialogElement>('online-panel').open,
    blockReason: riderBlock,
    // Depuis la porte : le personnage ne va vers la porte qu'une fois l'ami d'accord (composition/departure-kit.ts).
    join: (slot, name) => w.departure.askFriend(slot, name),
  };
  // En développement, sans salle, des amis factices : la porte s'essaie (et ses scénarios) sans serveur de comptes.
  if (import.meta.env.DEV) {
    const real = w.garageOnline;
    const doing = ['free', 'workout', 'idle'] as const;
    const demo = ['Léa', 'Marc', 'Zoé'].map((name, k) => ({ slot: 9001 + k, name, uid: `demo-${k + 1}`, friend: true, riding: k < 2, open: true, activity: doing[k]! }));
    w.garageOnline = {
      ...real,
      connected: () => true,
      riders: () => (real.connected() ? real.riders() : demo),
      here: (slot) => !real.connected() || real.here(slot),
      join: (slot, name) => (real.connected() ? real.join(slot, name) : w.log(`garage : ami factice « ${name} », rien à rejoindre`)),
    };
  }

  setInterval(() => chip.setOthers(w.world.status === 'online' ? Math.max(0, w.world.population - 1) : undefined), 1000);

  // La vue place les membres du groupe autour de moi (render/riders/group-formation.ts).
  w.leaderSlot = () => groups.markedLeaderSlot;
  // Les relais et le serré du peloton se règlent sur la séance du groupe (domain/group/pack.ts, chargé avec la vue).
  w.packInfo = () => {
    const g = groups.group;
    const selfRank = g && groups.running ? g.members.findIndex((m) => m.slot === w.world.slot) : -1;
    return g && selfRank >= 0 ? { elapsedS: groups.elapsedS(), selfRank, selfSlot: w.world.slot!, workout: g.workout, ftpW: g.ftpW } : undefined;
  };
  const here = w.ridersHere;
  w.ridersHere = () =>
    here().map((r) => {
      const groupRank = groups.running ? groups.members().findIndex((m) => m.slot === r.slot) : -1;
      return { ...r, groupRank, zone: groups.members()[groupRank]?.zone };
    });

  // Un choix du créateur est arrivé : le prolongement de la route déjà calculé par défaut n'est plus le bon.
  groups.on('routes', () => w.journey.refreshRouting());

  // Prêt avant l'heure ; un échec se dit au départ. Le lot suit ensuite lui-même les événements du groupe.
  groups.on('changed', (g) => {
    if (g) void loadKit().catch(failed);
  });
  groups.on('invite', (i) => void loadKit().then((k) => k.invite(i), failed));

  /** Le départ : même séance, même parcours, au même instant (app/group-departure.ts). */
  groups.on('go', (plan) => {
    void loadKit()
      .then((k) => k.depart(plan))
      .catch((e: unknown) => {
        w.log(`séance de groupe : départ impossible (${e instanceof Error ? e.message : e})`);
        groups.leave('manual');
        const text = 'Départ manqué : recharge la page.';
        kit?.notice(text);
        w.followNotice(text);
      });
  });
}

const trainerBlock = (w: Wiring): string | undefined => (w.trainerCtl.connected ? undefined : 'Connecte ton home trainer pour rouler avec d’autres.');
