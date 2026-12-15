import { GarageAttention } from '../app/garage-attention';
import { GarageDoor, type DoorState } from '../app/garage-door';
import { GarageLoading } from '../app/garage-loading';
import { GarageScene } from '../app/garage-scene';
import { GarageStage } from '../app/garage-stage';
import type { HomeStyle } from '../app/home-style';
import { WardrobeKeeper } from '../app/wardrobe-keeper';
import { WORLDS } from '../domain/course/courses/worlds';
import type { CourseDef } from '../domain/course/network';
import { installedItems, sportObject } from '../domain/garage/devices';
import type { GarageItem, SpotId } from '../domain/garage/layout';
import { shelfLabel, shelfOf } from '../domain/garage/trophies';
import { scaleFor } from '../domain/workout/scale';
import type { GarageView } from '../render/garage/garage-view';
import { posterProfile } from '../render/garage/poster-art';
import { courseSummary } from '../ui/home/course-selection';
import { workoutCard, PROFILE_H, PROFILE_W } from '../ui/home/home-workouts-model';
import { readComputerScreen } from '../ui/home/garage-computer';
import { GarageLoadingView } from '../ui/home/garage-loading-view';
import { GarageGearView } from '../ui/home/garage-gear-view';
import { GaragePanelsView } from '../ui/home/garage-panels';
import { GarageSpotsView, type GarageSpot } from '../ui/home/garage-spots';
import { GarageVisitorsView } from '../ui/home/garage-visitors-view';
import { byId as $ } from '../ui/shared/dom';
import { liveDoor } from '../app/door-world';
import { composeDoorWorld } from './door-world';
import { figureOf } from '../domain/progress/wardrobe/saved';
import type { Wiring } from './wiring';

const ITEMS: readonly GarageItem[] = ['trainer', 'hr', 'treadmill', 'footpod'];
/** La première image n'est jamais attendue plus longtemps. */
const PRESENT_MAX_MS = 8000;

/**
 * Le garage de l'accueil (docs/design/accueil-garage.md), chargé à part par `garage.ts` (budget du lancement) : ses
 * objets en boutons, ses panneaux, le metteur en scène, et ce que la scène 3D (un second morceau, avec three.js) montre :
 * les appareils du coureur, la séance au tableau, le parcours à l'affiche, les connexions sur l'ordinateur, sa tenue.
 */
export function composeGarageKit(w: Wiring, style: HomeStyle): void {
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
  const panels = new GaragePanelsView($('garage-scrim'), (panel) => {
    // Le matériel de la course : ses pilotes se chargent, « Ajouter » les trouvera prêts (geste Bluetooth).
    if (panel === 'gear') void w.runSensors();
  });
  const gear = new GarageGearView($('garage-gear-list'), { kicker: $('garage-gear-kicker'), title: $('garage-gear-title') }, (item) => add(item));

  const placeAll = (v: GarageView) => {
    spots.place(v.rects());
    visitors.place(v.visitorRects());
  };

  // --- La porte : levée sur la route, les amis dehors ; la toucher ouvre la liste ---
  let doorState: DoorState | undefined;
  const door = w.garageOnline
    ? new GarageDoor(w.garageOnline, { setTimer: (cb, ms) => setTimeout(cb, ms), clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) }, showDoor)
    : undefined;
  const visitors = new GarageVisitorsView($('garage-visitors'), {
    pick: (slot) => door?.pick(slot),
    list: () => onlineChip.click(),
    close: () => closeDoor(),
  });
  function showDoor(s: DoorState): void {
    const wasOpen = !!doorState?.open;
    doorState = s;
    visitors.render(s);
    spots.setLabel('door', s.open ? 'La porte du garage : fermer la liste' : 'La porte du garage : rouler avec d’autres', 'Amis');
    spots.button('door').setAttribute('aria-expanded', String(s.open));
    view?.setFriends(s.shown);
    stage.redraw();
    if (view) placeAll(view);
    if (wasOpen && !s.open) stage.leave();
  }
  function closeDoor(): void {
    door?.close();
    spots.button('door').focus({ preventScroll: true });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && door?.open && !document.querySelector('dialog[open], .garage-panel[data-open]')) closeDoor();
  });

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
  function walkTo(spot: SpotId): void {
    stage.visit(spot);
    attention.follow();
  }

  function pick(spot: GarageSpot): void {
    // Les flèches de l'affiche changent de parcours sans rien d'autre : ni marche, ni panneau ; pas pendant un départ.
    if (spot === 'posterPrev' || spot === 'posterNext') {
      if (w.departure.phase !== 'idle') return;
      return $(spot === 'posterPrev' ? 'home-course-prev' : 'home-course-next').click();
    }
    const opener = spots.button(spot);
    if (spot === 'door') {
      door?.toggle();
      if (door?.open) stage.visit('door');
      return;
    }
    door?.close();
    const sportChoice = (spot === 'bike' && owned().trainer) || (spot === 'shoes' && owned().treadmill);
    // La fiche du coureur, c'est lui : il ne bouge pas.
    if (sportChoice) stage.visit(spot, false);
    else if (spot === 'bike' || spot === 'shoes') walkTo(spot);
    else if (spot !== 'rider') walkTo(spot === 'envelope' ? 'computer' : spot === 'trophies' ? 'board' : spot);
    switch (spot) {
      case 'wardrobe':
        return; // le vestiaire s'y ouvre (GarageDressing, branché ensuite)
      case 'poster':
        return panels.show('courses', opener);
      case 'computer':
        return panels.show('computer', opener);
      case 'board':
        return $('home-seance-card').click();
      case 'envelope':
        return newsChip.click();
      case 'trophies':
        return w.challenges?.open();
      case 'rider':
        return w.riderProfile.open(); // la pastille, elle, ouvre la progression
      case 'bike':
      case 'shoes': {
        const installed = spot === 'bike' ? owned().trainer : owned().treadmill;
        if (!installed) {
          gear.render(gearRows(), spot === 'bike' ? 'bike' : 'run');
          return panels.show('gear', opener);
        }
        return w.devicesView.chooseSport(spot === 'bike' ? 'bike' : 'run');
      }
    }
  }

  // --- Les appareils : ce qui est installé, le matériel du vélo et des chaussures, « Ajouter » ---
  /** Le vélo et les chaussures : réellement connectés ; la ceinture et le capteur : connus. */
  const owned = () => installedItems(w.devices.states, (i) => !!w.devices.known(i));
  const deviceName = (item: GarageItem): string | undefined => {
    const live = item === 'trainer' ? w.trainerCtl.name : item === 'hr' ? w.devices.heartRate?.name : w.devices.runDevice(item)?.name;
    return (w.devices.states[item] === 'connected' ? live : undefined) ?? w.devices.known(item)?.name;
  };
  const gearRows = () => ITEMS.map((item) => ({ item, state: w.devices.states[item], name: deviceName(item) }));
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
      spots.setPinned(spot, shown.pinned);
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
    stage.fetch(item, item === 'trainer' || item === 'hr' ? 'bike' : 'shoes', outcome(item, attempt));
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
    const wo = w.workoutSession.workout;
    const content = wo
      ? (() => {
          const card = workoutCard(value, wo, scaleFor(wo.sport, w.readFtp(), w.settings.runPace()));
          return { title: card.name, sub: card.phoneLine, shapes: card.shapes, frame: { w: PROFILE_W, h: PROFILE_H }, ftpY: card.ftpY };
        })()
      : null;
    const key = wo ? value || wo.name : '';
    view?.setBoardContent(key, content);
    stage.write(key);
  };
  w.tripChanged = showBoard;

  // --- L'étagère : les défis réussis, lus dans le carnet sans retarder le garage ---
  const showTrophies = () => {
    const v = view;
    if (!v) return;
    try {
      const shelf = shelfOf(w.challenges?.states() ?? []);
      v.setTrophies(shelf);
      spots.setLabel('trophies', shelfLabel(shelf));
      stage.redraw();
    } catch (e) {
      w.log(`garage : trophées indisponibles (${e instanceof Error ? e.message : String(e)})`);
    }
  };
  const progressed = w.progressChanged;
  w.progressChanged = () => {
    progressed();
    showTrophies();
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

  // --- L'ordinateur, l'enveloppe, la porte ---
  const showScreen = () => {
    const s = readComputerScreen(computer);
    view?.setScreen(s.title, s.lines);
  };
  new MutationObserver(showScreen).observe(computer, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  const showChips = () => {
    const unread = newsChip.dataset.unread !== undefined && newsChip.dataset.unread !== '0' && newsChip.dataset.unread !== '';
    spots.setDot('envelope', unread);
    view?.setNews(unread);
  };
  new MutationObserver(showChips).observe(newsChip, { attributes: true, attributeFilter: ['data-unread'] });

  // --- La tenue ---
  const dress = () => {
    if (!view || w.prefs.getItem(WardrobeKeeper.KEY) === null) return;
    const v = view;
    void import('../domain/progress/wardrobe/wardrobe').then((m) => {
      const { bike, run } = m.kitsOf(w.wardrobe.current());
      v.dress(bike, run);
    });
  };
  w.wardrobe.on('changed', dress);
  // Le personnage du garage suit le sport choisi (composition/wardrobe.ts : dressSport).
  w.garageSport = () => {
    showSport(); // le vélo et les chaussures disent le sport choisi
    void view?.setSport(w.devicesView.sport).then(() => stage.redraw());
  };
  w.garageCharacter = (figure) => void view?.setCharacter(figure).then(() => stage.redraw());

  // --- « Rouler » : il décroche son vélo et sort par la porte (composition/departure.ts) ---
  w.departureStage = {
    get animated() {
      return stage.animated;
    },
    depart: (sport) => stage.depart(sport),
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
      dress();
      w.garageSport?.();
      v.setFriends(doorState?.shown ?? []);
      loading.reach('paint');
      await v.prepare((ratio) => loading.within(ratio));
      if (view !== v) return; // libérée entre-temps
      resizer = new ResizeObserver(resize);
      resizer.observe(canvas);
      resize();
      loading.reach('image');
      stage.attach(v);
      await presented(v);
      showTrophies();
      // La suite se prépare sans retarder le garage ; le dehors montre alors les amis.
      void v.warm().then(() => view === v && stage.redraw()).catch((e: unknown) => w.log(`garage : préparation différée impossible (${e instanceof Error ? e.message : String(e)})`));
    },
    detach: () => {
      doorWorld.setVisible(false);
      resizer?.disconnect();
      resizer = undefined; // son rappel tient la vue
      view = undefined;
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
  /** Le garage est affiché : à chaque fois qu'il le redevient, un coup d'œil dehors. */
  let looking = false;
  const sync = () => {
    if (active() && !looking) door?.look();
    looking = active();
    if (!active()) {
      door?.close();
      // Accueil quitté ou caché pendant l'attente : le départ s'annule (une fois parti, il ne s'annule plus).
      w.departure.cancel?.();
    }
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
  sync();
}

/** La première image est à l'écran : le GPU a fini, puis la page s'est redessinée (sans attendre un onglet caché). */
async function presented(v: GarageView): Promise<void> {
  const frames = new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok())));
  await Promise.race([v.presented().then(() => frames), new Promise<void>((ok) => setTimeout(ok, PRESENT_MAX_MS))]);
}
