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

function setup(over: { sport?: Sport; stage?: 'animated' | 'still' | 'none'; firstFrame?: boolean; fadeIn?: () => Promise<void>; enterRide?: () => void; portal?: boolean } = {}) {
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
    enterRide: () => {
      calls.push('enterRide');
      over.enterRide?.();
    },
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

/** Mène un départ jusqu'à l'attente, pied à terre. */
async function toWaiting(t: ReturnType<typeof setup>) {
  t.departure.start();
  t.walked().resolve();
  await settle();
}

describe('GarageDeparture', () => {
  it('une erreur en entrant sur la route : le blanc redescend quand même, Rouler reste utilisable', async () => {
    const t = setup({
      enterRide: () => {
        throw new Error('écran Sortie cassé');
      },
    });
    await toWaiting(t);
    t.world.resolve(undefined);
    t.stroke();
    await settle();
    t.gone().resolve();
    await settle();
    expect(t.calls).toContain('fadeOut:700');
    expect(t.departure.phase).toBe('idle');
    expect(t.line()).toEqual({ kind: 'none' });
  });

  it('Rouler presse le monde, marche vers la porte et dit Départ…', () => {
    const t = setup();
    t.departure.start();
    expect(t.calls).toEqual(['hurryWorld', 'watch:bike', 'depart:bike']);
    expect(t.line()).toEqual({ kind: 'starting' });
    expect(t.departure.phase).toBe('walking');
  });

  it('monde prêt puis coup de pédale : il part, blanc, sortie, lumière', async () => {
    const t = setup();
    await toWaiting(t);
    t.world.resolve(undefined);
    await settle();
    expect(t.departure.phase).toBe('waiting');
    t.stroke();
    await settle();
    expect(t.departure.phase).toBe('leaving');
    expect(t.line()).toEqual({ kind: 'going' });
    t.gone().resolve();
    await settle();
    expect(t.calls.slice(t.calls.indexOf('go'))).toEqual(['go', 'fadeIn:300', 'enterRide', 'fadeOut:700']);
    expect(t.departure.phase).toBe('idle');
    expect(t.line()).toEqual({ kind: 'none' });
  });

  it('enterRide attend la fin de la montée du blanc', async () => {
    const white = held();
    const t = setup({ fadeIn: () => white.promise });
    await toWaiting(t);
    t.world.resolve(undefined);
    t.stroke();
    await settle();
    t.gone().resolve();
    await settle();
    expect(t.calls).not.toContain('enterRide');
    expect(t.departure.phase).toBe('white');
    white.resolve();
    await settle();
    expect(t.calls).toContain('enterRide');
  });

  it('coup de pédale avant le monde : il attend le monde', async () => {
    const t = setup();
    t.departure.start();
    t.stroke();
    t.walked().resolve();
    await settle();
    expect(t.calls).not.toContain('go');
    expect(t.line()).toEqual({ kind: 'starting' });
    t.world.resolve(undefined);
    await settle();
    expect(t.calls).toContain('go');
  });

  it('monde prêt avant le coup de pédale : Pédale pour partir', async () => {
    const t = setup();
    t.world.resolve(undefined);
    await toWaiting(t);
    expect(t.line()).toEqual({ kind: 'pedal', sport: 'bike' });
    expect(t.calls).not.toContain('go');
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
    t.world.resolve(undefined);
    await toWaiting(t);
    t.stroke();
    await settle();
    t.gone().resolve();
    await settle();
    expect(t.calls).toContain('enterRide');
    expect(t.calls).not.toContain('fadeOut:700');
    await vi.advanceTimersByTimeAsync(FIRST_FRAME_MAX_MS);
    expect(t.calls).toContain('fadeOut:700');
    expect(t.departure.phase).toBe('idle');
  });

  it('course à pied : même déroulé, première foulée', async () => {
    const t = setup({ sport: 'run' });
    t.world.resolve(undefined);
    await toWaiting(t);
    expect(t.calls.slice(0, 3)).toEqual(['hurryWorld', 'watch:run', 'depart:run']);
    expect(t.line()).toEqual({ kind: 'pedal', sport: 'run' });
  });

  for (const stage of ['none', 'still'] as const) {
    it(`sans trajet (${stage}) : Départ… jusqu'au monde, puis le fondu, sans attendre de coup de pédale`, async () => {
      const t = setup({ stage });
      t.departure.start();
      await settle();
      expect(t.calls).toEqual(['hurryWorld']);
      expect(t.line()).toEqual({ kind: 'starting' });
      t.world.resolve(undefined);
      await settle();
      expect(t.calls).toEqual(['hurryWorld', 'fadeIn:300', 'enterRide', 'fadeOut:700']);
    });
  }

  it('monde indisponible : on passe sur l’écran Sortie', async () => {
    const t = setup();
    await toWaiting(t);
    t.world.reject(new Error('GPU perdu trop souvent'));
    await settle();
    expect(t.calls).not.toContain('go');
    expect(t.calls).toContain('unwatch');
    expect(t.calls.slice(-3)).toEqual(['fadeIn:300', 'enterRide', 'fadeOut:700']);
  });

  it('Annuler remet tout en place', async () => {
    const t = setup();
    await toWaiting(t);
    t.departure.cancel();
    expect(t.calls.slice(-3)).toEqual(['unwatch', 'cancelDepart', 'calmWorld']);
    expect(t.line()).toEqual({ kind: 'none' });
    expect(t.departure.phase).toBe('idle');
  });

  it('après Annuler, un monde prêt ou un coup de pédale tardif ne lance rien', async () => {
    const t = setup();
    t.departure.start();
    t.departure.cancel();
    t.walked().resolve();
    t.world.resolve(undefined);
    t.stroke();
    await settle();
    vi.advanceTimersByTime(SLOW_WORLD_MS);
    expect(t.calls).not.toContain('go');
    expect(t.calls).not.toContain('enterRide');
    expect(t.line()).toEqual({ kind: 'none' });
    expect(t.departure.phase).toBe('idle');
  });

  it('on ne peut plus annuler une fois parti', async () => {
    const t = setup();
    t.world.resolve(undefined);
    await toWaiting(t);
    t.stroke();
    await settle();
    t.departure.cancel();
    expect(t.calls).not.toContain('cancelDepart');
    t.gone().resolve();
    await settle();
    expect(t.calls).toContain('enterRide');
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
    expect(t.calls).toEqual(['request:1:Léa', 'hurryWorld', 'watch:bike', 'depart:bike']);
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
    t.stroke();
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

  it('probe ok : no white, enterRide after the passage', async () => {
    const t = setup({ portal: true });
    await toWaiting(t);
    t.world.resolve(undefined);
    await settle();
    t.probe().resolve(true);
    await settle();
    expect(t.line()).toEqual({ kind: 'pedal', sport: 'bike' });
    t.stroke();
    await settle();
    expect(t.calls).not.toContain('enterRide');
    t.gone().resolve();
    await settle();
    expect(t.calls).toContain('enterRide');
    expect(t.calls.some((c) => c.startsWith('fadeIn') || c.startsWith('fadeOut'))).toBe(false);
    expect(t.calls).not.toContain('portal:close');
    expect(t.departure.phase).toBe('idle');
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
    t.stroke();
    await settle();
    t.gone().resolve();
    await settle();
    expect(t.calls).toContain('fadeIn:300');
    expect(t.calls).toContain('enterRide');
  });

  it('cancel while open closes the portal and calms the world', async () => {
    const t = setup({ portal: true });
    await toWaiting(t);
    t.world.resolve(undefined);
    await settle();
    t.probe().resolve(true);
    await settle();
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
