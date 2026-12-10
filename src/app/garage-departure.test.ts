import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FIRST_FRAME_MAX_MS,
  GarageDeparture,
  SLOW_WORLD_MS,
  type DepartureStage,
  type Sport,
  type PortalDeps,
  type WaitLine,
} from './garage-departure';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Une promesse qu'on tient (ou rompt) à la main. */
function held<T = void>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((ok, ko) => ((resolve = ok), (reject = ko)));
  return { promise, resolve, reject };
}

/** Laisse aboutir les promesses en cours. */
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup(over: { sport?: Sport; stage?: 'animated' | 'still' | 'none'; firstFrame?: boolean; riding?: boolean; fadeIn?: () => Promise<void>; showRoad?: () => void; portal?: boolean } = {}) {
  const calls: string[] = [];
  const lines: WaitLine[] = [];
  const world = held<unknown>();
  const frame = held();
  let walked = held();
  let gone = held();
  let stroke: (() => void) | undefined;
  const unwatch = vi.fn(() => calls.push('unwatch'));
  let probe = held<boolean>();
  const portal: PortalDeps = {
    hold: () => calls.push('portal:hold'),
    probe: () => {
      calls.push('portal:probe');
      probe = held<boolean>();
      return probe.promise;
    },
    open: () => calls.push('portal:open'),
    close: () => calls.push('portal:close'),
  };
  const stage: DepartureStage = {
    animated: over.stage !== 'still',
    depart: (sport) => {
      calls.push(`depart:${sport}`);
      walked = held();
      return walked.promise;
    },
    go: () => {
      calls.push('go');
      gone = held();
      return gone.promise;
    },
    cancelDepart: () => calls.push('cancelDepart'),
  };
  const departure = new GarageDeparture({
    riding: () => over.riding ?? false,
    resumeRide: () => calls.push('resumeRide'),
    setTimer: (cb, ms) => setTimeout(cb, ms),
    clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    sport: () => over.sport ?? 'bike',
    hurryWorld: () => calls.push('hurryWorld'),
    calmWorld: () => calls.push('calmWorld'),
    worldReady: () => world.promise,
    watchFirstStroke: (sport, cb) => {
      calls.push(`watch:${sport}`);
      stroke = cb;
      return unwatch;
    },
    stage: () => (over.stage === 'none' ? undefined : stage),
    white: {
      fadeIn: async (ms) => {
        calls.push(`fadeIn:${ms}`);
        await over.fadeIn?.();
      },
      fadeOut: async (ms) => void calls.push(`fadeOut:${ms}`),
    },
    showLine: (line) => lines.push(line),
    showRoad: () => {
      calls.push('showRoad');
      over.showRoad?.();
    },
    startRide: (workout) => calls.push(workout ? 'startWorkout' : 'startRide'),
    holdAutoStart: () => calls.push('holdAutoStart'),
    showStartPrompt: (sport) => calls.push(`prompt:${sport ?? 'none'}`),
    firstFrame: () => frame.promise,
    requestFriend: (slot, name) => calls.push(`request:${slot}:${name}`),
    cancelFriend: () => calls.push('cancelFriend'),
    portal: () => (over.portal ? portal : undefined),
  });
  if (over.firstFrame !== false) frame.resolve();
  return {
    departure,
    calls,
    lines,
    line: () => lines[lines.length - 1],
    world,
    walked: () => walked,
    gone: () => gone,
    stroke: () => stroke?.(),
    unwatch,
    probe: () => probe,
  };
}

/** Mène un départ jusqu'à l'attente à la porte (monde pas encore prêt). */
async function toWaiting(t: ReturnType<typeof setup>) {
  t.departure.start();
  t.walked().resolve();
  await settle();
}

/** Mène un départ jusqu'à l'attente sur la route, pied à terre. */
async function toRoad(t: ReturnType<typeof setup>) {
  await toWaiting(t);
  t.world.resolve(undefined);
  await settle();
  t.gone().resolve();
  await settle();
}

describe('GarageDeparture', () => {
  it('une erreur en entrant sur la route : le blanc redescend quand même, Rouler reste utilisable', async () => {
    const t = setup({
      showRoad: () => {
        throw new Error('écran Sortie cassé');
      },
    });
    await toRoad(t);
    expect(t.calls).toContain('fadeOut:700');
    expect(t.calls).not.toContain('watch:bike');
    expect(t.departure.phase).toBe('idle');
    expect(t.line()).toEqual({ kind: 'none' });
  });

  it('Rouler presse le monde, marche vers la porte et dit Départ…', () => {
    const t = setup();
    t.departure.start();
    expect(t.calls).toEqual(['hurryWorld', 'depart:bike']);
    expect(t.line()).toEqual({ kind: 'starting' });
    expect(t.departure.phase).toBe('walking');
  });

  it('monde prêt : il sort sans attendre de coup de pédale, puis attend sur la route', async () => {
    const t = setup();
    await toWaiting(t);
    expect(t.calls).not.toContain('go');
    t.world.resolve(undefined);
    await settle();
    expect(t.departure.phase).toBe('leaving');
    expect(t.line()).toEqual({ kind: 'going' });
    t.gone().resolve();
    await settle();
    expect(t.calls.slice(t.calls.indexOf('go'))).toEqual(['go', 'fadeIn:300', 'showRoad', 'holdAutoStart', 'fadeOut:700', 'prompt:bike', 'watch:bike']);
    expect(t.departure.phase).toBe('road');
    expect(t.line()).toEqual({ kind: 'none' });
  });

  it('showRoad attend la fin de la montée du blanc', async () => {
    const white = held();
    const t = setup({ fadeIn: () => white.promise });
    await toRoad(t);
    expect(t.calls).not.toContain('showRoad');
    expect(t.departure.phase).toBe('white');
    white.resolve();
    await settle();
    expect(t.calls).toContain('showRoad');
  });

  it('le coup de pédale sur la route lance la sortie, une fois', async () => {
    const t = setup();
    await toRoad(t);
    expect(t.calls).not.toContain('startRide');
    t.stroke();
    t.stroke();
    expect(t.calls.filter((c) => c === 'startRide')).toHaveLength(1);
    expect(t.calls.slice(-3)).toEqual(['unwatch', 'prompt:none', 'startRide']);
    expect(t.departure.phase).toBe('idle');
  });

  it('« Démarrer la séance » : le même trajet, et le coup de pédale lance la séance', async () => {
    const t = setup();
    t.departure.start(() => {});
    expect(t.calls).toEqual(['hurryWorld', 'depart:bike']);
    t.walked().resolve();
    t.world.resolve(undefined);
    await settle();
    t.gone().resolve();
    await settle();
    expect(t.calls).not.toContain('startWorkout');
    t.stroke();
    expect(t.calls.slice(-1)).toEqual(['startWorkout']);
  });

  it('séance de course : la première foulée lance la séance, pas le coup de pédale', async () => {
    const t = setup({ sport: 'run' });
    t.departure.start(() => t.calls.push('workout'));
    expect(t.calls).toEqual(['hurryWorld', 'depart:run']);
    t.walked().resolve();
    t.world.resolve(undefined);
    await settle();
    t.gone().resolve();
    await settle();
    expect(t.calls.slice(-2)).toEqual(['prompt:run', 'watch:run']);
    t.stroke();
    expect(t.calls.slice(-1)).toEqual(['startWorkout']);
  });

  it('sortie déjà en cours : la séance démarre sur la route, sans refaire le trajet', () => {
    const t = setup({ riding: true });
    t.departure.start(() => t.calls.push('workout'));
    expect(t.calls).toEqual(['resumeRide', 'workout']);
    expect(t.departure.phase).toBe('idle');
  });

  it('séance annulée puis « Rouler » : la sortie seule démarre', async () => {
    const t = setup();
    t.departure.start(() => {});
    t.departure.cancel();
    await toRoad(t);
    t.stroke();
    expect(t.calls.slice(-1)).toEqual(['startRide']);
  });

  for (const [how, end] of [
    ['sortie démarrée à la main', 'roadOver'],
    ['écran Sortie quitté', 'leftRoad'],
  ] as const) {
    it(`${how} : l’attente s’arrête sans rien démarrer, et Rouler repart`, async () => {
      const t = setup();
      await toRoad(t);
      t.departure[end]();
      t.stroke();
      expect(t.calls.slice(-2)).toEqual(['unwatch', 'prompt:none']);
      expect(t.calls).not.toContain('startRide');
      expect(t.calls).not.toContain('cancelFriend');
      expect(t.departure.phase).toBe('idle');
      t.departure.start();
      expect(t.departure.phase).toBe('walking');
    });
  }

  it('écran quitté pendant que le blanc redescend : pas d’attente derrière l’accueil', async () => {
    const white = held();
    const t = setup({ fadeIn: () => white.promise });
    await toRoad(t);
    t.departure.leftRoad();
    white.resolve();
    await settle();
    expect(t.calls).not.toContain('watch:bike');
    expect(t.departure.phase).toBe('idle');
  });

  for (const end of ['roadOver', 'leftRoad'] as const) {
    it(`${end} pendant le fondu : le pied revient tout de suite sur la pédale`, async () => {
      const white = held();
      const t = setup({ firstFrame: false, fadeIn: () => white.promise });
      await toRoad(t);
      white.resolve();
      await settle();
      expect(t.departure.phase).toBe('white');
      t.departure[end]();
      expect(t.calls.slice(-1)).toEqual(['prompt:none']);
    });
  }

  it('sur la route, écran quitté après un ami : on quitte aussi son suivi', async () => {
    const t = setup();
    t.departure.askFriend(1, 'Léa');
    t.departure.friendAccepted();
    t.walked().resolve();
    t.world.resolve(undefined);
    await settle();
    t.gone().resolve();
    await settle();
    t.departure.leftRoad();
    expect(t.calls).toContain('cancelFriend');
  });

  it('sur la route, ni une déconnexion ni le départ de l’ami n’arrêtent l’attente', async () => {
    const t = setup();
    await toRoad(t);
    t.departure.cancel('Home trainer déconnecté.');
    t.departure.friendGone('Léa a quitté la route.');
    expect(t.departure.phase).toBe('road');
    t.stroke();
    expect(t.calls).toContain('startRide');
  });

  it('monde prêt avant la porte : il part dès qu’il y est', async () => {
    const t = setup();
    t.world.resolve(undefined);
    t.departure.start();
    await settle();
    expect(t.calls).not.toContain('go');
    t.walked().resolve();
    await settle();
    expect(t.calls).toContain('go');
  });

  it('le monde tarde : Le monde se prépare… au bout de 8 s', async () => {
    const t = setup();
    await toWaiting(t);
    vi.advanceTimersByTime(SLOW_WORLD_MS - 1);
    expect(t.line()).toEqual({ kind: 'starting' });
    vi.advanceTimersByTime(1);
    expect(t.line()).toEqual({ kind: 'world' });
  });

  it('la première image tarde : la lumière redescend quand même', async () => {
    const t = setup({ firstFrame: false });
    await toRoad(t);
    expect(t.calls).toContain('showRoad');
    expect(t.calls).not.toContain('fadeOut:700');
    await vi.advanceTimersByTimeAsync(FIRST_FRAME_MAX_MS);
    expect(t.calls).toContain('fadeOut:700');
    expect(t.departure.phase).toBe('road');
  });

  it('course à pied : même déroulé, première foulée sur la route', async () => {
    const t = setup({ sport: 'run' });
    await toRoad(t);
    expect(t.calls.slice(0, 2)).toEqual(['hurryWorld', 'depart:run']);
    expect(t.calls.slice(-2)).toEqual(['prompt:run', 'watch:run']);
  });

  for (const stage of ['none', 'still'] as const) {
    it(`sans trajet (${stage}) : Départ… jusqu'au monde, puis le fondu, et il attend sur la route`, async () => {
      const t = setup({ stage });
      t.departure.start();
      await settle();
      expect(t.calls).toEqual(['hurryWorld']);
      expect(t.line()).toEqual({ kind: 'starting' });
      t.world.resolve(undefined);
      await settle();
      expect(t.calls).toEqual(['hurryWorld', 'fadeIn:300', 'showRoad', 'holdAutoStart', 'fadeOut:700', 'prompt:bike', 'watch:bike']);
    });
  }

  it('monde indisponible : on passe sur l’écran Sortie et la sortie démarre', async () => {
    const t = setup();
    await toWaiting(t);
    t.world.reject(new Error('GPU perdu trop souvent'));
    await settle();
    expect(t.calls).not.toContain('go');
    expect(t.calls).not.toContain('watch:bike');
    expect(t.calls.slice(-5)).toEqual(['fadeIn:300', 'showRoad', 'holdAutoStart', 'startRide', 'fadeOut:700']);
    expect(t.departure.phase).toBe('idle');
  });

  it('Annuler remet tout en place', async () => {
    const t = setup();
    await toWaiting(t);
    t.departure.cancel();
    expect(t.calls.slice(-2)).toEqual(['cancelDepart', 'calmWorld']);
    expect(t.line()).toEqual({ kind: 'none' });
    expect(t.departure.phase).toBe('idle');
  });

  it('après Annuler, un monde prêt tardif ne lance rien', async () => {
    const t = setup();
    t.departure.start();
    t.departure.cancel();
    t.walked().resolve();
    t.world.resolve(undefined);
    await settle();
    vi.advanceTimersByTime(SLOW_WORLD_MS);
    expect(t.calls).not.toContain('go');
    expect(t.calls).not.toContain('showRoad');
    expect(t.line()).toEqual({ kind: 'none' });
    expect(t.departure.phase).toBe('idle');
  });

  it('on ne peut plus annuler une fois parti', async () => {
    const t = setup();
    await toWaiting(t);
    t.world.resolve(undefined);
    await settle();
    t.departure.cancel();
    expect(t.calls).not.toContain('cancelDepart');
    t.gone().resolve();
    await settle();
    expect(t.calls).toContain('showRoad');
  });

  it('start ignoré hors de idle', () => {
    const t = setup();
    t.departure.start();
    t.departure.start();
    t.departure.askFriend(1, 'Léa');
    expect(t.calls.filter((c) => c.startsWith('depart'))).toHaveLength(1);
    expect(t.lines.some((l) => l.kind === 'friend')).toBe(false);
  });

  it('ami : En attente de Léa…, puis départ à l’accord', () => {
    const t = setup();
    t.departure.askFriend(1, 'Léa');
    expect(t.line()).toEqual({ kind: 'friend', name: 'Léa' });
    expect(t.departure.phase).toBe('asking');
    expect(t.calls).toEqual(['request:1:Léa']);
    t.departure.start(); // « Rouler » pendant la demande : rien
    expect(t.calls).toEqual(['request:1:Léa']);
    t.departure.friendAccepted();
    expect(t.calls).toEqual(['request:1:Léa', 'hurryWorld', 'depart:bike']);
  });

  it('ami : Annuler retire la demande, son refus ensuite ne fait rien', () => {
    const t = setup();
    t.departure.askFriend(1, 'Léa');
    t.departure.cancel();
    expect(t.calls).toEqual(['request:1:Léa', 'cancelFriend', 'calmWorld']);
    t.departure.friendGone('Léa n’accepte pas d’être rejoint.');
    expect(t.line()).toEqual({ kind: 'none' });
    t.departure.friendAccepted();
    expect(t.calls).toEqual(['request:1:Léa', 'cancelFriend', 'calmWorld']);
  });

  it('ami parti pendant l’attente : retour au mur, la ligne dit pourquoi', async () => {
    const t = setup();
    t.departure.askFriend(1, 'Léa');
    t.departure.friendAccepted();
    t.walked().resolve();
    await settle();
    t.departure.friendGone('Léa a quitté la route.');
    expect(t.calls).toContain('cancelDepart');
    expect(t.calls).not.toContain('cancelFriend');
    expect(t.line()).toEqual({ kind: 'notice', text: 'Léa a quitté la route.' });
  });

  it('ami touché pendant un départ ou une autre demande : refusé, aucune demande ne part', () => {
    const t = setup();
    t.departure.askFriend(1, 'Léa');
    t.departure.askFriend(2, 'Tom');
    t.departure.cancel();
    t.departure.start();
    t.departure.askFriend(1, 'Léa');
    expect(t.calls.filter((c) => c.startsWith('request'))).toEqual(['request:1:Léa']);
    expect(t.lines.filter((l) => l.kind === 'friend')).toHaveLength(1);
  });

  it('Annuler après l’accord de l’ami : on quitte aussi son suivi', async () => {
    const t = setup();
    t.departure.askFriend(1, 'Léa');
    t.departure.friendAccepted();
    t.walked().resolve();
    await settle();
    t.departure.cancel();
    expect(t.calls).toContain('cancelFriend');
    // Une sortie suivante, seule, ne le quitte plus.
    t.calls.length = 0;
    await toWaiting(t);
    t.departure.cancel();
    expect(t.calls).not.toContain('cancelFriend');
  });

  it('cancel avec un message', async () => {
    const t = setup();
    await toWaiting(t);
    t.departure.cancel('Home trainer déconnecté.');
    expect(t.line()).toEqual({ kind: 'notice', text: 'Home trainer déconnecté.' });
  });
});

describe('GarageDeparture : la porte sur le monde', () => {
  it('door stays closed until world ready and probe', async () => {
    const t = setup({ portal: true });
    await toWaiting(t);
    expect(t.calls).toContain('portal:hold');
    expect(t.calls).not.toContain('portal:probe');
    t.world.resolve(undefined);
    await settle();
    expect(t.calls).toContain('portal:probe');
    expect(t.calls).not.toContain('portal:open');
    expect(t.calls).not.toContain('go');
    t.probe().resolve(true);
    await settle();
    expect(t.calls.filter((c) => c === 'portal:open')).toHaveLength(1);
    expect(t.calls.indexOf('portal:open')).toBeLessThan(t.calls.indexOf('go'));
  });

  it('probe ok : no white, he rolls out and waits on the road', async () => {
    const t = setup({ portal: true });
    await toWaiting(t);
    t.world.resolve(undefined);
    await settle();
    t.probe().resolve(true);
    await settle();
    expect(t.calls).not.toContain('showRoad');
    t.gone().resolve();
    await settle();
    expect(t.calls.slice(t.calls.indexOf('go'))).toEqual(['go', 'showRoad', 'holdAutoStart', 'prompt:bike', 'watch:bike']);
    expect(t.calls).not.toContain('portal:close');
    expect(t.departure.phase).toBe('road');
    expect(t.line()).toEqual({ kind: 'none' });
  });

  it('probe fails : classic path with the white', async () => {
    const t = setup({ portal: true });
    await toWaiting(t);
    t.world.resolve(undefined);
    await settle();
    t.probe().resolve(false);
    await settle();
    expect(t.calls).toContain('portal:close');
    expect(t.calls).not.toContain('portal:open');
    t.gone().resolve();
    await settle();
    expect(t.calls).toContain('fadeIn:300');
    expect(t.calls).toContain('showRoad');
  });

  it('cancel while open closes the portal and calms the world', async () => {
    const t = setup({ portal: true });
    t.departure.start(); // il marche encore vers la porte
    t.world.resolve(undefined);
    await settle();
    t.probe().resolve(true);
    await settle();
    expect(t.calls).toContain('portal:open');
    t.departure.cancel('Home trainer déconnecté.');
    expect(t.calls).toContain('portal:close');
    expect(t.calls).toContain('calmWorld');
    expect(t.departure.phase).toBe('idle');
  });

  it('world unavailable : the portal closes, Sortie shows the error', async () => {
    const t = setup({ portal: true });
    await toWaiting(t);
    t.world.reject(new Error('GPU'));
    await settle();
    expect(t.calls).toContain('portal:close');
    expect(t.calls).not.toContain('portal:probe');
  });

  it('a probe that answers after Annuler does nothing', async () => {
    const t = setup({ portal: true });
    await toWaiting(t);
    t.world.resolve(undefined);
    await settle();
    t.departure.cancel();
    t.probe().resolve(true);
    await settle();
    expect(t.calls).not.toContain('portal:open');
  });
});
