import { tr } from '../shared/i18n/tr';
import { DEFAULT_LOOK } from '../domain/progress/wardrobe/look';
import { GarageAttention } from '../app/garage-attention';
import { GarageDressing } from '../app/garage-dressing';
import { GarageShowcase, type ShowcaseState } from '../app/garage-showcase';
import { GarageDoor, type DoorState } from '../app/garage-door';
import type { WallEntry } from '../app/ride-wall';
import { GarageLoading } from '../app/garage-loading';
import { GarageScene } from '../app/garage-scene';
import { GarageStage } from '../app/garage-stage';
import type { HomeStyle } from '../app/home-style';
import { WardrobeKeeper } from '../app/wardrobe-keeper';
import { WardrobePreload } from '../app/wardrobe-preload';
import { WORLDS } from '../domain/course/courses/worlds';
import type { CourseDef } from '../domain/course/network';
import { installedItems, sportObject } from '../domain/garage/devices';
import type { GarageItem, SpotId } from '../domain/garage/layout';
import { showcaseLabel, showcaseOf } from '../domain/garage/showcase';
import { scaleFor } from '../domain/workout/scale';
import type { GarageView } from '../render/garage/garage-view';
import type { WallPoster } from '../render/garage/ride-poster';
import type { GarageShowcaseView } from '../ui/home/garage-showcase-view';
import { posterProfile } from '../render/garage/poster-art';
import { rideArt } from '../render/garage/ride-art';
import { courseSummary } from '../ui/home/course-selection';
import { workoutCard, PROFILE_H, PROFILE_W } from '../ui/home/home-workouts-model';
import { GarageLoadingView } from '../ui/home/garage-loading-view';
import { DressGesture } from '../ui/home/dress-gesture';
import { GarageGearView } from '../ui/home/garage-gear-view';
import { miniScreen, readJourney, screenFit } from '../ui/home/garage-journey-model';
import { GarageJourneyView } from '../ui/home/garage-journey-view';
import { GarageWardrobeView } from '../ui/home/garage-wardrobe-view';
import { MENU_SPOTS } from '../ui/home/garage-menu-model';
import { GarageMenuView } from '../ui/home/garage-menu-view';
import { LanguageSelectView } from '../ui/home/language-select-view';
import { GaragePanelsView } from '../ui/home/garage-panels';
import { toNext } from '../ui/progress/progress-text';
import { GarageSpotsView, type GarageSpot } from '../ui/home/garage-spots';
import { GarageVisitorsView } from '../ui/home/garage-visitors-view';
import { byId as $ } from '../ui/shared/dom';
import { liveDoor } from '../app/door-world';
import { composeDoorWorld } from './door-world';
import { composeWorldMap } from './world-map';
import { composeGarageRider } from './garage-rider';
import { figureOf } from '../domain/progress/wardrobe/saved';
import type { OpenSlot } from '../ui/home/trip-bar-view';
import type { FriendsAtDoor, Wiring } from './wiring';

const ITEMS: readonly GarageItem[] = ['trainer', 'hr', 'treadmill', 'footpod'];
/** La première image n'est jamais attendue plus longtemps. */
const PRESENT_MAX_MS = 8000;
/** Plafond de l'attente des photos du vestiaire au chargement : passé ce délai, le garage se montre et elles finissent derrière. */
const WARDROBE_MAX_MS = 4000;

/**
 * Le garage de l'accueil (docs/design/accueil-garage.md), chargé à part par `garage.ts` (budget du lancement) : ses
 * objets en boutons, ses panneaux, le metteur en scène, et ce que la scène 3D (un second morceau, avec three.js) montre :
 * les appareils du coureur, la séance au tableau, le parcours à l'affiche, les connexions sur l'ordinateur, sa tenue.
 */
export function composeGarageKit(w: Wiring, style: HomeStyle): OpenSlot {
  const section = document.querySelector<HTMLElement>('[data-view="accueil"]')!;
  const home = section.querySelector<HTMLElement>('.home')!;
  const ride = document.querySelector<HTMLElement>('[data-view="sortie"]')!;
  let canvas = $<HTMLCanvasElement>('garage-canvas');
  const loading = new GarageLoading(new GarageLoadingView($('garage-loading')));
  loading.start();
  loading.reach('kit');
  const newsChip = $('home-news-chip');
  const onlineChip = $('home-online-chip');
  const computer = $('garage-computer-account');
  const levelRow = $('garage-rider-level');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let view: GarageView | undefined;

  const spots = new GarageSpotsView($('garage-spots'), (spot) => pick(spot));
  /** Ce qui suit chaque image du garage : la route dessinée dessous pendant un départ par la porte (departure-kit.ts). */
  const frameHooks = new Set<() => void>();
  const stage = new GarageStage({
    requestFrame: (cb) => requestAnimationFrame(cb),
    cancelFrame: (id) => cancelAnimationFrame(id),
    setTimer: (cb, ms) => setTimeout(cb, ms),
    clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    reducedMotion,
    afterFrame: () => {
      if (view) placeAll(view);
      for (const hook of frameHooks) hook();
    },
  });
  // Les scénarios de bout en bout lisent où en est le personnage (développement seulement).
  if (import.meta.env.DEV) (globalThis as { __moulinetteGarage?: GarageStage }).__moulinetteGarage = stage;
  const panels = new GaragePanelsView(
    $('garage-scrim'),
    (panel) => {
      // Le matériel de la course : ses pilotes se chargent, « Ajouter » les trouvera prêts (geste Bluetooth).
      if (panel === 'gear') void w.runSensors();
    },
    document,
    (panel) => {
      // La croix, Échap, ou un autre panneau.
      if (panel === 'wardrobe') dressing.close();
      else if (panel === 'showcase') showcase.close();
      else if (panel === 'computer') leaveComputer();
      else if (panel === 'rider') sheet.close();
    },
  );
  const gear = new GarageGearView($('garage-gear-list'), { kicker: $('garage-gear-kicker'), title: $('garage-gear-title') }, (item) => add(item));

  /** Les affiches des sorties (composition/ride-wall.ts), gardées pour la scène qui renaît. */
  let posters: readonly (WallPoster | undefined)[] = [];
  let hungPosters = '';
  /** Les affiches au repos ont leur bouton, quand il y en a : jamais sans la scène. */
  const showRides = () => spots.setShown('rides', !!view && posters.some(Boolean));
  const hangPosters = () => {
    showRides();
    if (view) void view.setWall(posters).then(() => stage.redraw());
  };
  showRides();
  w.calendar.wallScene = {
    art: (courseId, workout) => rideArt(courseId, workout, w.readFtp()),
    hang: (p) => {
      const key = JSON.stringify(p);
      if (key === hungPosters) return;
      hungPosters = key;
      posters = p;
      hangPosters();
    },
    face: (on, band) => {
      if (on) home.dataset.wall = '';
      else delete home.dataset.wall;
      if (band) view?.setWallBand(band);
      view?.setFocus(on ? 'wall' : 'room', 1, reducedMotion || !!view.slow);
      stage.redraw();
    },
    places: () => {
      if (!view) return [];
      const [at, box] = [canvas.getBoundingClientRect(), home.getBoundingClientRect()];
      return view.wallRects().map((r) => r && { ...r, x: r.x + at.left - box.left, y: r.y + at.top - box.top });
    },
    onFrame: (cb) => frameHooks.add(cb),
    plug: () => pick('bike'),
  };

  const placeAll = (v: GarageView) => {
    const rects = v.rects();
    spots.place(rects);
    spots.setTagLow('rider', false); // mesurée à sa place habituelle
    spots.setTagLow('rider', visitors.place(v.visitorRects(), rects.door, spots.tagRect('rider')));
    spots.setBusy('door', !!w.calendar.sign() || !!doorState?.shown.length);
    placeComputer();
  };

  // --- La porte : levée sur la route, les amis dehors ; la toucher ouvre « Avec les amis » ---
  let doorState: DoorState | undefined;
  const doorListeners = new Set<() => void>();
  const door = w.garageOnline
    ? new GarageDoor(w.garageOnline, { setTimer: (cb, ms) => setTimeout(cb, ms), clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) }, showDoor)
    : undefined;
  const visitors = new GarageVisitorsView($('garage-visitors'), home.querySelector<HTMLElement>('.home-top')!, {
    open: (slot, from) => openDoor(false, from, { friend: slot }),
    sign: (s, from) => {
      openDoor(true, from, { ride: s.id }); // l'enseigne annonce un rendez-vous : droit à lui
      // Salle ouverte : la toucher entre ; un refus se lit dans la barre qui vient de s'ouvrir.
      if (s.open) w.calendar.enter(s.id);
    },
  });
  const friendsAtDoor: FriendsAtDoor = {
    state: () => door!.state,
    onChange: (cb) => {
      doorListeners.add(cb);
      return () => doorListeners.delete(cb);
    },
    join: (slot) => door?.join(slot),
    everyone: () => {
      closeDoor();
      onlineChip.click();
    },
    closed: () => closeDoor(),
  };
  function showDoor(s: DoorState): void {
    const wasOpen = !!doorState?.open;
    doorState = s;
    visitors.render(withActivity(s));
    spots.button('door').setAttribute('aria-expanded', String(s.open));
    if (view) seeFriends(view, s);
    stage.redraw();
    if (view) placeAll(view);
    if (wasOpen && !s.open) stage.leave();
    showMenu();
    doorListeners.forEach((cb) => cb());
  }
  /** Ce que la salle dit de chacun en direct vaut mieux que la dernière liste demandée : qui est parti n'est plus dehors. */
  function withActivity(s: DoorState): DoorState {
    return { ...s, shown: (door?.outside() ?? []).map((v) => ({ ...v, ...(w.world.lookOf(v.slot) !== DEFAULT_LOOK && { activity: w.world.lookOf(v.slot).activity }) })) };
  }
  /** Les amis derrière la porte, dans leur tenue, à vélo ou à pied. */
  function seeFriends(v: GarageView, s: DoorState): void {
    const friends = withActivity(s).shown.map((f) => {
      const { sport, outfit } = w.world.lookOf(f.slot);
      return { slot: f.slot, riding: f.riding, name: f.name, sport, outfit, running: f.activity === 'run' };
    });
    void v.setFriends(friends).then(() => view === v && stage.redraw());
    // Scénario tools/e2e/scenarios/tenue.cjs : qui se voit derrière la porte, à vélo ou à pied.
    if (import.meta.env.DEV) (globalThis as { __moulinetteFriends?: () => unknown }).__moulinetteFriends = () => view?.friendsState();
  }
  w.world.onLook = () => {
    if (!doorState) return;
    visitors.render(withActivity(doorState));
    if (view) {
      seeFriends(view, doorState);
      stage.redraw();
      placeAll(view);
    }
  };
  /** Le point et le nom de la porte : un rendez-vous du jour se voit sans l'ouvrir. */
  function labelDoor(): void {
    const soon = w.calendar.today();
    spots.setDot('door', soon);
    spots.setLabel('door', tr('La porte du garage : {what}', { what: soon ? tr('un rendez-vous aujourd’hui') : tr('les sorties') }));
    showMenu();
  }
  let doorOpener: HTMLElement | undefined;
  function openDoor(rendezvous = false, opener?: HTMLElement, at?: WallEntry): void {
    // Pendant un départ, un panneau par-dessus cacherait « Annuler ».
    if (!door || w.departure.phase !== 'idle') return;
    doorOpener = opener;
    door.open();
    stage.visit('door');
    // Le garage à l'écran : le mur de droite. Sans 3D, ou pas encore prête : le panneau.
    if (view && home.dataset.garage === 'ready') w.calendar.openWall(friendsAtDoor, at);
    else w.calendar.openWithFriends(friendsAtDoor, rendezvous);
  }
  function closeDoor(): HTMLElement {
    door?.close();
    // Un nom touché a pu être redessiné entre-temps.
    const to = doorOpener?.isConnected ? doorOpener : spots.button('door');
    to.focus({ preventScroll: true });
    return to;
  }

  // --- Les objets touchés ---
  // Le personnage va voir l'objet et y reste tant que ce qu'il a ouvert l'est.
  const attention = new GarageAttention(
    {
      anyOpen: () => !!document.querySelector('dialog[open], .garage-panel[data-open], .home-seances[data-open]'),
      watch: (changed) => {
        const o = new MutationObserver(changed);
        o.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'data-open'] });
        return () => o.disconnect();
      },
    },
    () => stage.leave(),
  );
  const worldMap = composeWorldMap(w, (on) => stage.setCovered(on));
  function walkTo(spot: SpotId): void {
    stage.visit(spot);
    attention.follow();
  }

  /** `opener` : la case de la barre ou l'entrée du menu qui mène au même endroit que l'objet ; le focus lui revient. */
  function pick(spot: GarageSpot, opener: HTMLElement = spots.button(spot)): void {
    // Les flèches de l'affiche changent de parcours sans rien d'autre : ni marche, ni panneau ; pas pendant un départ.
    if (spot === 'posterPrev' || spot === 'posterNext') {
      if (w.departure.phase !== 'idle') return;
      return $(spot === 'posterPrev' ? 'home-course-prev' : 'home-course-next').click();
    }
    if (spot === 'wardrobe') {
      door?.close();
      if (!openDressing(opener)) w.closet?.openScreen('outfit'); // sans la scène : l'ancien écran
      return;
    }
    if (spot === 'showcase') {
      door?.close();
      if (!openShowcase(opener)) w.challenges?.open(); // sans la scène : l'ancien écran
      return;
    }
    if (spot === 'door' || spot === 'rides') return openDoor(false, opener);
    door?.close();
    // Le Hall of fame : une fenêtre par-dessus le garage (composition/segments-kit.ts), sans marche.
    if (spot === 'records') {
      panels.close();
      return $('open-hall').click();
    }
    // La fiche du coureur, c'est lui : il ne bouge pas.
    // L'affiche ouvre la carte plein cadre : il serait caché en y allant.
    if (spot !== 'rider' && spot !== 'poster') walkTo(spot === 'envelope' ? 'computer' : spot);
    switch (spot) {
      case 'poster':
        return worldMap.open(opener);
      case 'computer':
        return faceComputer(opener);
      case 'board':
        return w.homeWorkouts.open(opener);
      case 'envelope':
        return newsChip.click();
      case 'rider':
        // La pastille, elle, ouvre la progression. Sans la scène : la fenêtre ; pendant un départ : rien.
        if (!openRider(opener) && w.departure.phase === 'idle') w.riderProfile.open();
        return;
      case 'bike':
      case 'shoes':
        // Le matériel de ce sport ; « Ajouter » l'installe ici même.
        gearAt = spot;
        gear.render(gearRows(), spot === 'bike' ? 'bike' : 'run');
        return panels.show('gear', opener);
    }
  }

  // --- Le menu du haut : chaque entrée mène où mène son objet ---
  const menu = new GarageMenuView($('garage-menu'), $('garage-settings'), {
    entry: (entry, from) => {
      if (!active() || w.departure.phase !== 'idle') return;
      if (entry === 'friends') {
        // La liste, sans détour par le mur. Safari ne donne pas le focus au bouton touché : il ne lui reviendrait pas.
        door?.close();
        panels.close();
        from.focus({ preventScroll: true });
        return onlineChip.click();
      }
      if (entry !== 'settings') return pick(MENU_SPOTS[entry], from);
      door?.close();
      panels.show('settings', from);
    },
    row: (row) => {
      if (row === 'accounts') return pick('computer', menu.button('settings')); // l'écran prend la place du panneau
      panels.close();
      if (row === 'devices') w.router.go('appareils');
      else $(row === 'news' ? 'home-news-chip' : 'home-style-chip').click();
    },
  });
  new LanguageSelectView($<HTMLSelectElement>('garage-language'), w.language.current, (lang) => w.language.choose(lang));
  /** Les signes du menu, et mon niveau en tête de ma fiche (il ouvre la progression). */
  function othersOnline(): number | undefined {
    return w.world.status === 'online' ? Math.max(0, w.world.population - 1) : undefined;
  }
  function showMenu(): void {
    const mine = w.closet?.content();
    menu.render({
      online: othersOnline(),
      piece: !!mine?.pending,
      level: mine?.level.level,
      news: spots.button('envelope').hasAttribute('data-dot'),
    });
    levelRow.hidden = !mine;
    if (!mine) return;
    levelRow.querySelector('b')!.textContent = tr('Niveau {level}', { level: mine.level.level });
    levelRow.querySelector('small')!.textContent = toNext(mine.level);
  }
  // La salle ne prévient pas de tout (une coupure) : on la relit chaque seconde, sans rien réécrire tant qu'elle ne change pas.
  let seen = othersOnline();
  setInterval(() => {
    if (seen !== (seen = othersOnline())) showMenu();
  }, 1000);
  levelRow.addEventListener('click', () => {
    sheet.close();
    $('home-rider-open').click();
  });

  // --- Les appareils : ce qui est installé, le matériel du vélo et des chaussures, « Ajouter » ---
  /** L'objet qui a ouvert le matériel : le personnage y installe l'appareil. */
  let gearAt: 'bike' | 'shoes' = 'bike';
  /** Le vélo et les chaussures : réellement connectés ; la ceinture et le capteur : connus. */
  const owned = () => installedItems(w.devices.states, (i) => !!w.devices.known(i));
  const deviceName = (item: GarageItem): string | undefined => {
    const live = item === 'trainer' ? w.trainerCtl.name : item === 'hr' ? w.devices.heartRate?.name : w.devices.runDevice(item)?.name;
    return (w.devices.states[item] === 'connected' ? live : undefined) ?? w.devices.known(item)?.name;
  };
  /** Connu mais éteint, l'appareil reste « en connexion » sans fin : on peut toujours en ajouter un autre. */
  const waiting = (item: GarageItem) => (item === 'trainer' ? w.devices.trainerWaiting : item === 'hr' ? w.devices.heartRateWaiting : w.devices.runWaiting(item));
  const gearRows = () => ITEMS.map((item) => ({ item, state: waiting(item) ? ('disconnected' as const) : w.devices.states[item], name: deviceName(item) }));
  const renderDevices = () => {
    stage.setOwned(owned());
    gear.render(gearRows());
    showSport();
  };
  w.devices.on('changed', renderDevices);

  /** Ce qu'il faut brancher se lit sur le vélo et les chaussures. */
  function showSport(): void {
    const o = owned();
    for (const [spot, connected] of [['bike', o.trainer], ['shoes', o.treadmill]] as const) {
      const shown = sportObject(spot, connected);
      spots.setLabel(spot, shown.label, shown.tag);
    }
  }

  /** « Ajouter » : la recherche Bluetooth s'ouvre dans le geste, il va au vélo ou aux chaussures pendant ce temps. */
  function add(item: GarageItem): void {
    const hint = w.devices.known(item)?.name;
    let attempt: Promise<unknown>;
    if (item === 'trainer') attempt = w.devices.connectTrainer(hint);
    else if (item === 'hr') attempt = w.devices.connectHeartRate(hint);
    else attempt = w.devices.connectRun(item, hint);
    panels.close();
    stage.fetch(item, gearAt, outcome(item, attempt));
  }

  /** La recherche aboutit-elle ? Une connexion encore en cours se laisse finir. */
  function outcome(item: GarageItem, attempt: Promise<unknown>): Promise<boolean> {
    return attempt
      .catch(() => undefined)
      .then(
        () =>
          new Promise<boolean>((done) => {
            const settle = () => {
              const s = w.devices.states[item];
              if (s === 'connecting') return false;
              done(s === 'connected');
              return true;
            };
            if (settle()) return;
            const off = w.devices.on('changed', () => settle() && off());
          }),
      );
  }

  // --- Le tableau : la séance retenue ---
  const showBoard = () => {
    const value = w.homeWorkouts.choice;
    const notes = w.planNotes();
    const wo = w.workoutSession.workout;
    const content = wo
      ? (() => {
          const card = workoutCard(value, wo, scaleFor(wo.sport, w.readFtp(), w.settings.runPace()));
          return { title: card.name, sub: card.phoneLine, shapes: card.shapes, frame: { w: PROFILE_W, h: PROFILE_H }, ftpY: card.ftpY };
        })()
      : null;
    const key = [wo ? value || wo.name : '', notes.today ? 'today' : '', notes.next].filter(Boolean).join('|');
    view?.setBoardContent(key, { session: content, ...(notes.today ? { kicker: tr('Aujourd’hui') } : {}), ...(notes.next ? { next: notes.next } : {}) });
    stage.write(key);
  };
  w.tripChanged = showBoard;

  // --- La porte : le point d'un rendez-vous du jour, l'enseigne du prochain ---
  const showSign = () => {
    visitors.setSign(w.calendar.sign());
    if (view) placeAll(view);
  };
  w.calendar.onChange(() => {
    labelDoor();
    showSign();
    stage.redraw();
  });

  // --- La vitrine : les défis, lus dans le carnet sans retarder le garage ---
  const showShowcase = () => {
    const v = view;
    if (!v) return;
    try {
      const showcase = showcaseOf(w.challenges?.states() ?? []);
      v.setShowcase(showcase);
      spots.setLabel('showcase', showcaseLabel(showcase));
      stage.redraw();
    } catch (e) {
      w.log(`garage : vitrine indisponible (${e instanceof Error ? e.message : String(e)})`);
    }
  };
  const progressed = w.progressChanged;
  w.progressChanged = () => {
    progressed();
    showShowcase();
    showcase.refresh();
    rack();
    dressing.refresh();
    showMenu();
  };

  // --- L'affiche : le parcours retenu ---
  let course: CourseDef | undefined = WORLDS.course(w.home.selectedCourseId());
  const showPoster = async () => {
    if (!view || !course) return;
    await view.setPoster({
      courseId: course.id,
      name: course.name,
      stats: courseSummary(WORLDS.courseStats(course)),
      profile: posterProfile(WORLDS.worldOf(course.id), course),
    });
    stage.redraw(); // une flèche de l'affiche ne réveille pas la scène d'elle-même
  };
  w.courseShown = (c) => {
    course = c;
    void showPoster();
  };

  // --- L'ordinateur : le trajet des données, lu dans le compte qui y est posé ---
  const spotsHost = $('garage-spots');
  /** Une carte touchée : la ligne du même service dans le menu du compte, caché, qui ouvre sa fenêtre. */
  const menuRow = (act: string) => computer.querySelector<HTMLButtonElement>(`[data-act="${act}"]`)?.click();
  const journey = new GarageJourneyView($('garage-journey'), $('garage-journey-rider'), {
    open: (id) => menuRow(id),
    rename: () => menuRow('name'),
    data: () => menuRow('data'),
  });
  const computerPanel = $('garage-computer');
  // Toucher autour de l'écran le ferme (une fois qu'il est là).
  computerPanel.addEventListener('click', (e) => {
    if (e.target === computerPanel && computerPanel.hasAttribute('data-arrived')) panels.close();
  });
  /** Le téléphone couché : l'écran y est toujours en plein (garage-journey.css). */
  const phone = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)');
  /** La scène à qui l'on a demandé de s'approcher : la seule dont la dalle sert à poser l'écran. */
  let facing: GarageView | undefined;
  function faceComputer(opener: HTMLElement | null): void {
    panels.show('computer', opener);
    spotsHost.inert = true;
    home.dataset.computer = '';
    showChips(); // la pastille des nouveautés, devant l'écran, se cache
    facing = view;
    view?.setFocus('computer', 1, reducedMotion || view.slow);
    stage.redraw();
    computerPanel.removeAttribute('data-placed');
    computerPanel.removeAttribute('data-flat');
    placeComputer();
  }
  /** La caméra arrivée, l'écran se pose sur la dalle ; sans scène (ou pas encore), tout de suite, au centre. */
  function placeComputer(): void {
    if (panels.open !== 'computer') return;
    const v = view === facing ? view : undefined;
    if (v && !v.arrived) return;
    const rect = v?.screenRect();
    const fit = rect && screenFit(rect.w, rect.h);
    const flat = phone.matches || !!fit?.flat;
    computerPanel.toggleAttribute('data-flat', flat);
    computerPanel.toggleAttribute('data-placed', !!fit && !flat);
    if (rect && fit && !flat) {
      const at = canvas.getBoundingClientRect();
      const vars = { x: `${at.left + rect.x}px`, y: `${at.top + rect.y}px`, w: `${rect.w}px`, h: `${rect.h}px`, scale: String(fit.scale) };
      for (const [name, value] of Object.entries(vars)) computerPanel.style.setProperty(`--screen-${name}`, value);
    }
    computerPanel.setAttribute('data-arrived', '');
  }
  function leaveComputer(): void {
    spotsHost.inert = false;
    delete home.dataset.computer;
    computerPanel.removeAttribute('data-arrived'); // l'écran s'efface là où il est
    facing = undefined;
    showChips();
    // Parti vers la penderie, la vitrine ou la fiche, la caméra est déjà à elles.
    if (view && !dressing.isOpen && !showcase.isOpen && !sheet.isOpen) view.setFocus('room', 1, reducedMotion || view.slow);
    stage.redraw();
  }
  window.addEventListener('resize', () => placeComputer());
  /** Le petit écran 3D n'est repeint que si son dessin change (et toujours sur une scène neuve). */
  let painted = '';
  const showScreen = () => {
    const j = readJourney(computer);
    journey.render(j);
    const screen = miniScreen(j);
    const key = JSON.stringify(screen);
    if (!view || key === painted) return;
    painted = key;
    view.setScreen(screen);
    stage.redraw();
  };
  new MutationObserver(showScreen).observe(computer, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'data-unconfigured'] });
  showScreen();

  // --- L'enveloppe, la porte ---
  const showChips = () => {
    const unread = newsChip.dataset.unread !== undefined && newsChip.dataset.unread !== '0' && newsChip.dataset.unread !== '';
    spots.setDot('envelope', unread);
    view?.setNews(unread && panels.open !== 'computer');
    showMenu();
  };
  new MutationObserver(showChips).observe(newsChip, { attributes: true, attributeFilter: ['data-unread'] });

  // --- La tenue ---
  const dress = () => {
    if (!view || (w.prefs.getItem(WardrobeKeeper.KEY) === null && !w.ownJersey)) return;
    const v = view;
    void import('../domain/progress/wardrobe/wardrobe').then((m) => {
      const { bike, run } = m.kitsOf(w.wardrobe.current(), w.ownJersey?.());
      void v.dress(bike, run).then(() => stage.redraw());
    });
  };
  w.wardrobe.on('changed', dress);
  w.garageRedress = dress;
  // La penderie : les maillots qu'on possède, pendus.
  const rack = () => {
    const owned = w.closet?.content().owned;
    if (!view || !owned) return;
    const v = view;
    void import('../domain/garage/rack').then((m) => {
      v.setRack(m.rackColors(owned));
      stage.redraw();
    });
  };
  w.wardrobe.on('changed', rack);
  w.wardrobe.on('changed', () => {
    dressing.refresh();
    showMenu();
  });

  /** La part gauche de la scène que le panneau laisse libre. */
  const freeShareBeside = (panel: HTMLElement) => {
    const scene = canvas.getBoundingClientRect().width;
    return scene ? Math.max(0.3, 1 - panel.getBoundingClientRect().width / scene) : 1;
  };

  // --- Le vestiaire : il s'avance face à la caméra, qui vient à lui ; le panneau à droite, sans voile ---
  const wardrobePanel = $('garage-wardrobe');
  const catcher = $('garage-dress-catcher');
  const wardrobeView = new GarageWardrobeView(
    $('garage-wardrobe-body'),
    { kicker: $('garage-wardrobe-kicker'), title: $('garage-wardrobe-title'), balance: $('garage-wardrobe-drops') },
    {
      slot: (s) => dressing.slot(s),
      wear: (s, id) => dressing.wear(s, id),
      page: (d) => dressing.page(d),
      group: (open) => dressing.group(open),
      choice: () => dressing.choice(),
      tryOn: (id) => dressing.tryOn(id),
      shop: (id) => dressing.shop(id),
      buy: (id) => dressing.buy(id),
      take: (id) => dressing.take(id),
      later: () => dressing.later(),
      figure: (f) => dressing.figure(f),
      sport: (s) => dressing.sport(s),
      close: () => dressing.close(),
    },
    (slot, paints, sport, figure) => (shots ? shots.pieceShot(slot, paints, sport, figure) : loadShots().then((m) => m.pieceShot(slot, paints, sport, figure))),
  );
  // Les photos des cases : le studio ne se charge qu'à la première demande (vestiaire ouvert).
  let shots: typeof import('../render/riders/piece-shots') | undefined;
  let shotsLoading: Promise<typeof import('../render/riders/piece-shots')> | undefined;
  const loadShots = () => (shotsLoading ??= import('../render/riders/piece-shots').then((m) => (shots = m)));
  let dressOpener: HTMLElement | null = null;
  const freeShare = () => freeShareBeside(wardrobePanel);
  const dressing = new GarageDressing({
    closet: {
      content: () => w.closet!.content(),
      current: () => w.closet!.current(),
      wear: (slot, id) => w.closet!.wear(slot, id),
      choose: (level, id) => w.closet!.choose(level, id),
      buy: (id) => w.closet!.buy(id),
      chooseFigure: (f) => w.closet!.chooseFigure(f),
    },
    chooseSport: (s) => w.devicesView.chooseSport(s),
    stage: {
      dress: () => stage.dress(),
      fit: (g) => stage.fit(g),
      turnTo: (t) => stage.turnTo(t),
      leave: () => stage.leave(),
    },
    view: {
      setFocus: (f) => {
        view?.setFocus(f, f === 'room' ? 1 : freeShare(), reducedMotion || !!view?.slow);
        stage.redraw();
      },
      setSpin: (deg) => {
        view?.setSpin(deg);
        stage.redraw();
      },
      dressTrial: (kits) => {
        void view?.dressTrial(kits).then(() => stage.redraw());
        stage.redraw();
      },
    },
    panel: {
      show: (s) => {
        wardrobeView.render(s);
        if (panels.open !== 'wardrobe') panels.show('wardrobe', dressOpener);
        spotsHost.inert = true;
        catcher.hidden = false;
      },
      hide: () => {
        spotsHost.inert = false;
        catcher.hidden = true;
        if (panels.open === 'wardrobe') panels.close();
        // Les photos faites restent ; le moteur du studio est rendu, même s'il se charge encore.
        void shotsLoading?.then((m) => m.releaseShots());
      },
    },
  });
  // Le vestiaire prêt d'avance : au calme, les photos des cases de son ouverture, pour que rien ne se prépare quand la caméra glisse.
  const noop = () => {};
  const preload = new WardrobePreload({
    whenIdle: (run) => (typeof requestIdleCallback === 'function' ? void requestIdleCallback(run, { timeout: 8000 }) : void setTimeout(run, 3000)),
    canRun: () => !!view && !view.slow && !!w.closet && active() && w.departure.phase === 'idle' && !dressing.isOpen && !showcase.isOpen && !sheet.isOpen,
    shoot: async () => {
      const m = await loadShots();
      const pending: Promise<unknown>[] = [];
      const host = document.createElement('div'); // hors page : la Vue ne sert qu'à demander les photos de ses cases
      const signals = { slot: noop, wear: noop, page: noop, group: noop, choice: noop, tryOn: noop, shop: noop, buy: noop, take: noop, later: noop, figure: noop, sport: noop, close: noop };
      const offscreen = new GarageWardrobeView(host, { kicker: document.createElement('div'), title: document.createElement('div'), balance: document.createElement('div') }, signals, (slot, paints, sport, figure) => {
        const shot = m.pieceShot(slot, paints, sport, figure);
        if (typeof shot !== 'string') pending.push(shot);
        return shot;
      });
      offscreen.render({ mode: 'outfit', slot: 'jersey', page: 0, group: false, trying: undefined, confirming: false, content: w.closet!.content() });
      await Promise.allSettled(pending);
    },
    isOpen: () => dressing.isOpen,
    release: () => void shotsLoading?.then((m) => m.releaseShots()),
  });
  /** Ouvre le vestiaire si le garage est là ; faux sinon (scène pas prête, accueil caché, départ). */
  function openDressing(opener: HTMLElement | null): boolean {
    if (!view || home.dataset.garage !== 'ready' || !active() || w.departure.phase !== 'idle' || !w.closet) return false;
    showcase.close(); // un seul à la fois : il quitte la vitrine pour la penderie
    sheet.close();
    dressOpener = opener;
    dressing.open();
    return true;
  }
  w.openGarageWardrobe = () => openDressing(spots.button('wardrobe'));

  // --- La fiche du coureur : la caméra vient à lui ; le panneau à droite, sans voile, et « Rouler » se tait ---
  const riderPanel = $('garage-rider');
  const sheet = composeGarageRider(w, {
    stage: { pose: () => stage.pose(), unpose: () => stage.unpose() },
    view: {
      setFocus: (f) => {
        view?.setFocus(f, f === 'room' ? 1 : freeShareBeside(riderPanel), reducedMotion || !!view?.slow);
        stage.redraw();
      },
      setSpin: (deg) => {
        view?.setSpin(deg);
        stage.redraw();
      },
    },
    panel: {
      show: () => {
        if (panels.open !== 'rider') panels.show('rider', riderOpener ?? spots.button('rider'));
        home.dataset.riderSheet = '';
        spotsHost.inert = true;
        catcher.hidden = false;
      },
      hide: () => {
        delete home.dataset.riderSheet; // avant de fermer : le focus peut revenir sur lui
        spotsHost.inert = false;
        catcher.hidden = true;
        if (panels.open === 'rider') panels.close();
      },
    },
    tag: (text) => spots.setLabel('rider', tr('Ta fiche de coureur'), text),
  });
  let riderOpener: HTMLElement | undefined;
  /** Ouvre la fiche si le garage est là ; faux sinon (scène pas prête, accueil caché, départ). */
  function openRider(opener?: HTMLElement): boolean {
    if (!view || home.dataset.garage !== 'ready' || !active() || w.departure.phase !== 'idle') return false;
    door?.close();
    dressing.close(); // un seul à la fois
    showcase.close();
    riderOpener = opener;
    sheet.open();
    return true;
  }
  w.openGarageRider = () => openRider();
  // Glisser sur la scène le tourne ; un toucher bref hors de ce qu'on regarde ferme.
  const gesture = new DressGesture();
  // Ce que la caméra cadre : de près, sur le vélo, le personnage à côté couvrirait la moitié de l'écran.
  const onSubject = (x: number, y: number) => {
    const r = view?.rects()[sheet.isOpen ? 'rider' : showcase.isOpen ? 'showcase' : dressing.subject];
    const c = canvas.getBoundingClientRect();
    return !!r && x >= c.left + r.x && x <= c.left + r.x + r.w && y >= c.top + r.y && y <= c.top + r.y + r.h;
  };
  catcher.addEventListener('pointerdown', (e) => {
    catcher.setPointerCapture?.(e.pointerId);
    gesture.press(e.pointerId, e.clientX, e.clientY);
  });
  catcher.addEventListener('pointermove', (e) => {
    const deg = gesture.move(e.pointerId, e.clientX, e.clientY);
    if (deg) (sheet.isOpen ? sheet : dressing).spin(deg);
  });
  catcher.addEventListener('pointerup', (e) => {
    if (gesture.release(e.pointerId, e.clientX, e.clientY, onSubject(e.clientX, e.clientY)) !== 'close') return;
    if (sheet.isOpen) sheet.close();
    else if (showcase.isOpen) showcase.close();
    else dressing.close();
  });
  catcher.addEventListener('pointercancel', () => gesture.cancel());
  // Les flèches le tournent aussi, au clavier.
  document.addEventListener('keydown', (e) => {
    if ((!dressing.isOpen && !sheet.isOpen) || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    if ((e.target as Element | null)?.closest?.('input, select, textarea, dialog')) return;
    (sheet.isOpen ? sheet : dressing).spin(e.key === 'ArrowLeft' ? -20 : 20);
  });
  addEventListener('hashchange', () => {
    dressing.close();
    showcase.close();
    sheet.close();
  });

  // --- La vitrine des défis : il s'approche du tableau, la caméra monte vers elle ; le panneau à droite, sans voile ---
  const showcasePanel = $('garage-showcase');
  const placesHost = $('garage-places');
  let showcaseOpener: HTMLElement | null = null;
  let showcaseView: GarageShowcaseView | undefined;
  let showcaseViewLoading: Promise<GarageShowcaseView> | undefined;
  /** La Vue du panneau et ses styles ne se chargent qu'à la première ouverture. */
  const loadShowcaseView = () =>
    (showcaseViewLoading ??= import('../ui/home/garage-showcase-view').then(
      (m) =>
        (showcaseView = new m.GarageShowcaseView($('garage-showcase-body'), $('garage-showcase-kicker'), placesHost, {
          select: (i) => showcase.select(i),
          step: (k) => showcase.step(k),
        })),
    ));
  let shownState: ShowcaseState | undefined;
  const placePlaces = () => {
    if (showcase.isOpen && showcaseView && view) showcaseView.place(view.placeRects());
  };
  const showcase = new GarageShowcase({
    states: () => w.challenges?.states() ?? [],
    stage: { visit: (spot) => stage.visit(spot), leave: () => stage.leave() },
    view: {
      setFocus: (f) => {
        view?.setFocus(f, f === 'room' ? 1 : freeShareBeside(showcasePanel), reducedMotion || !!view?.slow);
        stage.redraw();
      },
      highlight: (i) => {
        view?.highlight(i);
        stage.redraw();
      },
    },
    panel: {
      show: (st) => {
        shownState = st;
        if (panels.open !== 'showcase') panels.show('showcase', showcaseOpener);
        spotsHost.inert = true;
        catcher.hidden = false;
        void loadShowcaseView().then((v) => {
          if (!showcase.isOpen || !shownState) return;
          v.render(shownState);
          placePlaces();
        });
      },
      hide: () => {
        shownState = undefined;
        spotsHost.inert = false;
        catcher.hidden = true;
        showcaseView?.hide();
        if (panels.open === 'showcase') panels.close();
      },
    },
  });
  /** Ouvre la vitrine si le garage est là, sur le défi `id` s'il est donné ; faux sinon. */
  function openShowcase(opener: HTMLElement | null, id?: string): boolean {
    if (!view || home.dataset.garage !== 'ready' || !active() || w.departure.phase !== 'idle' || !w.challenges) return false;
    dressing.close(); // un seul à la fois
    sheet.close();
    showcaseOpener = opener;
    showcase.open(id);
    return true;
  }
  w.openGarageShowcase = (id) => openShowcase(spots.button('showcase'), id);
  // Les boutons des places suivent la caméra qui monte vers la vitrine.
  frameHooks.add(placePlaces);
  // Le son du garage (sound-kit.ts), s'il est chargé, écoute chaque image.
  frameHooks.add(() => {
    if (view && stage.frame) w.garageHeard?.(stage.frame, view.heard);
  });
  // Les flèches passent d'une place à l'autre, d'où que vienne le clavier (les boutons des places s'en chargent eux-mêmes).
  document.addEventListener('keydown', (e) => {
    if (!showcase.isOpen || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const t = e.target as Element | null;
    if (t?.closest?.('input, select, textarea, dialog, #garage-places')) return;
    e.preventDefault();
    showcase.step(e.key as 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown');
  });
  // Le personnage du garage suit le sport choisi (composition/wardrobe.ts : dressSport).
  w.garageSport = () => {
    showSport(); // le vélo et les chaussures disent le sport choisi
    w.riderChanged(); // son étiquette aussi
    void view?.setSport(w.devicesView.sport).then(() => stage.redraw());
  };
  w.garageCharacter = (figure) => void view?.setCharacter(figure).then(() => stage.redraw());

  // --- « Rouler » : il décroche son vélo et sort par la porte (composition/departure.ts) ---
  w.departureStage = {
    get animated() {
      return stage.animated;
    },
    depart: (sport) => {
      dressing.close(); // il quitte le vestiaire pour partir
      showcase.close();
      sheet.close();
      if (panels.open === 'computer') panels.close();
      return stage.depart(sport);
    },
    go: () => stage.go(),
    cancelDepart: () => stage.cancelDepart(),
    setChase: (pose) => view?.setChase(pose),
  };

  // --- Derrière la porte : le monde du parcours, en direct ---
  const doorWorld = composeDoorWorld(w, { stage, view: () => view, frameHooks, reducedMotion });
  /** Le monde derrière la porte, selon la scène en place (`liveDoor`). */
  let live = false;
  const forced = import.meta.env.DEV && (globalThis as { __moulinetteDoorOnSoftware?: boolean }).__moulinetteDoorOnSoftware === true;

  // --- La scène 3D, chargée à part, détruite en entier pendant la sortie ---
  let resizer: ResizeObserver | undefined;
  let returning = false;
  const scene = new GarageScene<GarageView>({
    create: async () => {
      // Au retour de la sortie, la barre repart ; au lancement, elle continue.
      if (returning) loading.start();
      returning = true;
      loading.reach('kit');
      const m = await import('../render/garage/garage-view');
      loading.reach('models');
      return m.GarageView.create(canvas, figureOf(w.wardrobe.current()));
    },
    attach: async (v) => {
      view = v;
      live = liveDoor(v.slow, forced);
      v.onChange = () => view === v && stage.redraw(); // le dessin d'un ami vient de paraître
      w.doorWorld = live ? doorWorld : undefined; // sans lui, le départ attend le monde et passe par le blanc
      if (live) v.shutDoor(); // le monde n'est pas encore montré
      const resize = () => {
        const r = canvas.getBoundingClientRect();
        if (r.width && r.height) v.resize(r.width, r.height);
        placeAll(v);
      };
      loading.reach('room');
      resize();
      showBoard();
      await showPoster();
      showScreen();
      showChips();
      hangPosters();
      labelDoor();
      showSign();
      dress();
      rack();
      w.garageSport?.();
      if (doorState) seeFriends(v, doorState);
      loading.reach('paint');
      await v.prepare((ratio) => loading.within(ratio));
      if (view !== v) return; // libérée entre-temps
      resizer = new ResizeObserver(resize);
      resizer.observe(canvas);
      resize();
      loading.reach('image');
      stage.attach(v);
      await presented(v);
      // Le vestiaire est prêt avant que le garage se découvre : ses photos se font ici, pas au calme après (plafonné).
      loading.reach('wardrobe');
      await Promise.race([preload.now(), new Promise<void>((ok) => setTimeout(ok, WARDROBE_MAX_MS))]);
      if (view !== v) return; // libérée entre-temps
      showShowcase();
      // La suite se prépare sans retarder le garage ; le dehors montre alors les amis.
      void v.warm().then(() => view === v && (stage.redraw(), preload.start())).catch((e: unknown) => w.log(`garage : préparation différée impossible (${e instanceof Error ? e.message : String(e)})`));
    },
    detach: () => {
      dressing.close();
      showcase.close();
      sheet.close();
      if (panels.open === 'computer') panels.close();
      doorWorld.setVisible(false);
      resizer?.disconnect();
      resizer = undefined; // son rappel tient la vue
      view = undefined;
      showRides();
      painted = '';
      stage.detach();
      // Un canevas garde le contexte graphique qu'on vient de détruire : la prochaine scène en prend un neuf.
      const fresh = canvas.cloneNode() as HTMLCanvasElement;
      canvas.replaceWith(fresh);
      canvas = fresh;
      delete home.dataset.garage;
    },
    shown: () => {
      loading.finish();
      home.dataset.garage = 'ready';
      w.garageGate.open();
      doorWorld.setVisible(live && active());
    },
    failed: (e) => {
      // Sans 3D, les objets deviennent une rangée de boutons : rien ne se perd.
      w.log(`garage : scène indisponible (${e instanceof Error ? e.message : String(e)})`);
      loading.finish();
      home.dataset.garage = 'failed';
      w.garageGate.open();
    },
  });

  // --- Accueil affiché ou non : on ne dessine que s'il se voit ; en sortie et en ancien menu, la scène sort de la mémoire ---
  const active = () => !style.classic && !section.hidden && document.visibilityState === 'visible';
  const sync = () => {
    // Au garage, les noms dehors se redemandent de temps en temps ; ailleurs ou onglet caché, plus rien ne se demande.
    door?.setVisible(active());
    // Accueil quitté : la porte se ferme, son panneau avec. Un onglet caché ne ferme rien.
    if (style.classic || section.hidden) door?.close();
    if (!active()) {
      dressing.close();
      showcase.close();
      sheet.close();
      // Accueil quitté ou caché pendant l'attente : le départ s'annule (une fois parti, il ne s'annule plus).
      w.departure.cancel?.();
    }
    // Accueil quitté (« Retour », un lien) : la carte, modale, bloquerait l'écran suivant.
    if (style.classic || section.hidden) worldMap.dismiss();
    if (style.classic || !ride.hidden) scene.release();
    else if (!section.hidden) scene.load();
    // Ouvert sur un autre écran que l'accueil : personne n'attend le garage.
    if (section.hidden) w.garageGate.open();
    stage.setActive(active());
    doorWorld.setVisible(live && active() && home.dataset.garage === 'ready');
  };
  const shownOrHidden = new MutationObserver(sync);
  for (const el of [section, ride]) shownOrHidden.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', sync);
  style.onChange(sync);

  renderDevices();
  showChips();
  showBoard();
  labelDoor();
  sync();

  // La barre « ta sortie » : chaque case mène où mène son objet.
  return (slot, from) => {
    if (!active() || w.departure.phase !== 'idle') return;
    if (slot === 'course') pick('poster', from);
    else if (slot === 'workout') pick('board', from);
    else pick(w.devicesView.sport === 'run' ? 'shoes' : 'bike', from);
  };
}

/** La première image est à l'écran : le GPU a fini, puis la page s'est redessinée (sans attendre un onglet caché). */
async function presented(v: GarageView): Promise<void> {
  const frames = new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok())));
  await Promise.race([v.presented().then(() => frames), new Promise<void>((ok) => setTimeout(ok, PRESENT_MAX_MS))]);
}
