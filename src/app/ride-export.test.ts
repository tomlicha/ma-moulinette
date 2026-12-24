import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recording } from '../infra/export/recorder';
import type { StravaStatus } from '../infra/export/strava/client';
import type { StravaPort } from '../infra/export/strava/port';
import type { Measurement } from '../infra/sensors/types';
import type { IntervalsStatus, IntervalsUploaded } from '../infra/net/intervals';
import { geoAt } from '../domain/course/geo';
import { IDLE_END_S, RESUME_S, RideExport, type ExportPlatform, type FitEncoder, type PlatformPort } from './ride-export';

const T0 = 1_700_000_000_000;
const HERE = { x: 0, z: 0 };

function setup(initial: StravaStatus | Error = { configured: false, connected: false }, over: { native?: boolean } = {}) {
  const handlers: ((m: Measurement) => void)[] = [];
  const hub = { on: vi.fn((ev: string, fn: (m: Measurement) => void) => void (ev === 'measurement' && handlers.push(fn))) };
  const remote = { status: initial as StravaStatus | Error };
  const popup = { location: { href: '' }, close: vi.fn() };
  const strava = {
    status: vi.fn(async () => {
      if (remote.status instanceof Error) throw remote.status;
      return remote.status;
    }),
    loginUrl: vi.fn(async () => 'https://strava.test/login'),
    ownerKey: vi.fn(() => 'ancienne-clé'),
    setOwnerKey: vi.fn(),
    waitForLogin: vi.fn(async (_w: Window) => true),
    send: vi.fn(async (_fit: Uint8Array, _meta: Parameters<StravaPort['send']>[1]): Promise<Awaited<ReturnType<StravaPort['send']>>> => ({ ok: true, activityUrl: 'https://strava.test/a/1' })),
    nativeLogin: vi.fn(async () => true),
    isNative: vi.fn(() => over.native ?? false),
  } satisfies StravaPort;
  const platform = {
    askOwnerKey: vi.fn((_current: string): string | null => 'clé'),
    openLoginWindow: vi.fn((): Window | null => popup as unknown as Window),
    saveFile: vi.fn(),
  } satisfies ExportPlatform;
  const encoder: FitEncoder = {
    encodeActivity: vi.fn((rec) => new Uint8Array(rec.samples.length * 100)),
    fitFileName: (ms) => `sortie-${ms}.fit`,
  };
  const log = vi.fn();
  const icu = { status: { configured: false, connected: false } as IntervalsStatus | Error };
  const intervals = {
    status: vi.fn(async () => {
      if (icu.status instanceof Error) throw icu.status;
      return icu.status;
    }),
    upload: vi.fn(async (_fit: Uint8Array, _meta: { name: string; externalId: string }): Promise<IntervalsUploaded> => ({ created: true, activityId: 'i1', activityUrl: 'https://intervals.icu/activities/i1' })),
  } satisfies PlatformPort;
  const road = { current: { name: 'Col des Érables', emoji: '🍁' } };
  const exporter = new RideExport({ hub: hub as never, route: () => road.current, log, platform, strava, platforms: { intervals }, loadEncoder: async () => encoder });
  const changed = vi.fn();
  const resumed = vi.fn();
  exporter.on('changed', changed);
  exporter.on('resumed', resumed);
  /** Pédale `seconds` secondes à `powerW` (0 : on s'arrête de pédaler). */
  const pedal = (seconds: number, powerW = 200) => {
    for (let i = 0; i < seconds; i++) {
      for (const h of handlers) h({ t: Date.now(), powerW, cadenceRpm: powerW ? 90 : 0 });
      vi.advanceTimersByTime(1000);
    }
  };
  const flush = () => vi.advanceTimersByTimeAsync(0);
  return { exporter, road, hub, remote, strava, platform, popup, encoder, log, changed, resumed, pedal, flush, icu, intervals };
}

async function started(...args: Parameters<typeof setup>) {
  const ctx = setup(...args);
  ctx.exporter.start();
  await ctx.flush();
  return ctx;
}

describe('RideExport', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  describe('pause automatique de la séance', () => {
    it('met l\'enregistrement en pause, sans secondes à 0 W, et le reprend au coup de pédale', async () => {
      const { exporter, pedal } = await started();
      pedal(5);
      expect(exporter.status().samples).toBe(5);
      exporter.onWorkoutAutoPause(true);
      expect(exporter.status().paused).toBe(true);
      pedal(10, 0);
      expect(exporter.status().samples).toBe(5);
      exporter.onWorkoutAutoPause(false);
      expect(exporter.status().paused).toBe(false);
      pedal(5);
      expect(exporter.status().samples).toBe(10);
    });

    it('retire la pause du temps de pédalage de la sortie exportée', async () => {
      const { exporter, pedal } = await started();
      pedal(5);
      exporter.onWorkoutAutoPause(true);
      pedal(10, 0);
      exporter.onWorkoutAutoPause(false);
      pedal(5);
      const rec = exporter.current()!;
      expect(rec.samples).toHaveLength(10);
      expect(rec.pauses).toHaveLength(1);
      expect(rec.timerS).toBe(rec.elapsedS - 10);
    });

    it('redessine les boutons quand la pause change', async () => {
      const { exporter, changed } = await started();
      changed.mockClear();
      exporter.onWorkoutAutoPause(true);
      expect(changed).toHaveBeenCalled();
    });

    it('trainer perdu : l\'enregistrement reste en pause tant que la séance l\'est aussi', async () => {
      const { exporter, pedal } = await started();
      pedal(3);
      exporter.onWorkoutAutoPause(true);
      exporter.onTrainerState('disconnected');
      exporter.onTrainerState('connected');
      expect(exporter.status().paused).toBe(true); // la séance est encore à l'arrêt
      exporter.onWorkoutAutoPause(false);
      expect(exporter.status().paused).toBe(false);
    });

    it('séance qui repart alors que le trainer est perdu : reste en pause jusqu\'à la reconnexion', async () => {
      const { exporter, pedal } = await started();
      pedal(3);
      exporter.onTrainerState('disconnected');
      exporter.onWorkoutAutoPause(true);
      exporter.onWorkoutAutoPause(false);
      expect(exporter.status().paused).toBe(true);
      exporter.onTrainerState('connected');
      expect(exporter.status().paused).toBe(false);
    });

    it('sans enregistrement en cours, la pause ne démarre rien', async () => {
      const { exporter } = await started();
      exporter.onWorkoutAutoPause(true);
      exporter.onWorkoutAutoPause(false);
      expect(exporter.status().samples).toBe(0);
      expect(exporter.status().paused).toBe(false);
    });
  });

  describe('enregistrement', () => {
    it('part vide, sans Strava', () => {
      const { exporter } = setup();
      expect(exporter.status()).toEqual({ samples: 0, paused: false, frozenSamples: undefined, kept: false, stravaConfigured: false, platforms: { intervals: { readiness: 'none', kept: false }, nolio: { readiness: 'none', kept: false } }, busy: false });
      expect(exporter.current()).toBeUndefined();
      expect(exporter.strava()).toBe('none');
    });

    it('enregistre une seconde par seconde une fois démarré, et prévient à chaque pas', async () => {
      const { exporter, pedal, changed } = await started();
      pedal(5);
      expect(exporter.status().samples).toBeGreaterThanOrEqual(4);
      expect(changed.mock.calls.length).toBeGreaterThanOrEqual(5);
    });

    it('se met en pause quand le trainer est perdu, et reprend à la reconnexion', async () => {
      const { exporter, pedal } = await started();
      pedal(3);
      exporter.onTrainerState('disconnected');
      expect(exporter.status().paused).toBe(true);
      exporter.onTrainerState('connected');
      expect(exporter.status().paused).toBe(false);
    });

    it('note les valeurs de la sortie et de la séance dans l\'enregistrement', async () => {
      const { exporter, pedal } = await started();
      exporter.onRide({ speedKmh: 36, distanceM: 120, altitudeM: 55 } as never, HERE);
      exporter.onWorkoutState(180, 2);
      pedal(2);
      const rec = exporter.current()!;
      expect(rec.samples.at(-1)).toMatchObject({ speedMs: 10, distanceM: 120, altitudeM: 55, targetW: 180, stepIndex: 2 });
    });

    it('place chaque seconde sur la Terre, d’après la place du trajet, à vélo comme à pied', async () => {
      const { exporter, pedal } = await started();
      exporter.onRide({ speedKmh: 36, distanceM: 120, altitudeM: 55 } as never, { x: 1000, z: -1000 });
      pedal(1);
      expect(exporter.current()!.samples.at(-1)).toMatchObject(geoAt(1000, -1000));
      exporter.setSport('run');
      exporter.onRun({ speedKmh: 10, distanceM: 130, altitudeM: 55, cadenceSpm: 170, energyKcal: 1 } as never, { x: 2000, z: 500 });
      pedal(1);
      expect(exporter.current()!.samples.at(-1)).toMatchObject(geoAt(2000, 500));
    });
  });

  describe('sortie figée', () => {
    it('est figée à l\'arrêt de la sortie, avec un journal, et sert d\'export', async () => {
      const { exporter, pedal, log, changed } = await started();
      pedal(10);
      changed.mockClear();
      exporter.onRideStopped();
      const frozen = exporter.status().frozenSamples!;
      expect(frozen).toBeGreaterThanOrEqual(9);
      expect(exporter.current()!.samples).toHaveLength(frozen);
      expect(log).toHaveBeenCalledWith(expect.stringContaining(`sortie arrêtée : l’export s’arrêtera ici (${frozen} s)`));
      expect(changed).toHaveBeenCalled();
      pedal(5, 0); // la sortie figée ne bouge plus
      expect(exporter.status().frozenSamples).toBe(frozen);
    });

    it('une séance terminée fige aussi, avec son propre message', async () => {
      const { exporter, pedal, log } = await started();
      pedal(4);
      exporter.onWorkoutFinished();
      expect(log).toHaveBeenCalledWith(expect.stringContaining('séance terminée : l’export s’arrêtera ici'));
    });

    it('sans rien d\'enregistré, rien n\'est figé', () => {
      const { exporter, log } = setup();
      exporter.onRideStopped();
      expect(exporter.status().frozenSamples).toBeUndefined();
      expect(log).not.toHaveBeenCalled();
    });

    it('« continuer » libère la sortie figée', async () => {
      const { exporter, pedal, log } = await started();
      pedal(5);
      exporter.onRideStopped();
      exporter.releaseFrozen();
      expect(exporter.status().frozenSamples).toBeUndefined();
      expect(log).toHaveBeenCalledWith('le cycliste continue : l’export couvrira toute la sortie');
      log.mockClear();
      exporter.releaseFrozen(); // déjà libérée
      expect(log).not.toHaveBeenCalled();
    });

    it('un arrêt puis quelques secondes de pédalage la font abandonner, en le disant d\'abord', async () => {
      const { exporter, pedal, resumed, log } = await started();
      pedal(10);
      exporter.onRideStopped();
      let frozenWhenResumed: number | undefined;
      resumed.mockImplementation(() => (frozenWhenResumed = exporter.status().frozenSamples));
      pedal(2, 0); // l'arrêt
      pedal(RESUME_S + 2); // le repart
      expect(resumed).toHaveBeenCalledTimes(1);
      expect(frozenWhenResumed).toBeDefined(); // annoncé avant l'abandon de la sortie figée
      expect(exporter.status().frozenSamples).toBeUndefined();
      expect(log).toHaveBeenCalledWith('pédalage repris : l’export couvrira toute la sortie');
    });

    it('le pédalage qui continue sans arrêt ne compte pas pour une reprise', async () => {
      const { exporter, pedal, resumed } = await started();
      pedal(10);
      exporter.onRideStopped();
      pedal(15);
      expect(resumed).not.toHaveBeenCalled();
      expect(exporter.status().frozenSamples).toBeDefined();
    });
  });

  describe('nom de l\'activité', () => {
    it('porte la route par défaut, la séance quand il y en a une', () => {
      const { exporter } = setup();
      expect(exporter.defaultName()).toBe('Ma Moulinette - Col des Érables');
      exporter.onWorkoutStarted('Sweet spot');
      expect(exporter.defaultName()).toBe('Ma Moulinette - Sweet spot');
    });

    it('une nouvelle séance abandonne la sortie figée', async () => {
      const { exporter, pedal } = await started();
      pedal(5);
      exporter.onRideStopped();
      exporter.onWorkoutStarted('Rampe');
      expect(exporter.status().frozenSamples).toBeUndefined();
    });
  });

  describe('fichier FIT', () => {
    it('donne le fichier au coureur, et le dit', async () => {
      const { exporter, pedal, platform, log } = await started();
      pedal(5);
      await exporter.downloadFit();
      expect(platform.saveFile).toHaveBeenCalledTimes(1);
      const [name, bytes] = platform.saveFile.mock.calls[0]!;
      expect(name).toMatch(/^sortie-\d+\.fit$/);
      expect(bytes.length).toBeGreaterThan(0);
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/^export FIT : \d+ échantillons/));
      expect(exporter.status().samples).toBe(0); // l'enregistrement est repartie à zéro
    });

    it('exporte la sortie figée, pas les secondes d\'après', async () => {
      const { exporter, pedal, encoder } = await started();
      pedal(8);
      exporter.onRideStopped();
      const frozen = exporter.status().frozenSamples!;
      pedal(5, 0);
      await exporter.downloadFit();
      expect(vi.mocked(encoder.encodeActivity).mock.calls[0]![0].samples).toHaveLength(frozen);
    });

    it('rien à exporter : le dit, sans fichier', async () => {
      const { exporter, platform, log } = await started();
      await exporter.downloadFit();
      expect(platform.saveFile).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith('export FIT : rien à exporter');
    });

    it('prévient à la fin de l\'export, une fois libre', async () => {
      const { exporter, pedal, changed } = await started();
      pedal(3);
      changed.mockClear();
      await exporter.downloadFit();
      expect(changed).toHaveBeenCalledTimes(1);
      expect(exporter.status().busy).toBe(false);
    });

    it('encode la sortie figée pour le renvoi à la plateforme, sans la consommer', async () => {
      const { exporter, pedal, encoder, platform } = await started();
      pedal(8);
      exporter.onWorkoutFinished();
      const frozen = exporter.status().frozenSamples!;
      const out = await exporter.encodeCurrent();
      expect(out).toMatchObject({ startMs: expect.any(Number), fileName: expect.stringMatching(/^sortie-\d+\.fit$/) });
      expect(vi.mocked(encoder.encodeActivity).mock.calls[0]![0].samples).toHaveLength(frozen);
      // Le fichier et l'envoi à Strava prennent toujours la même sortie figée.
      expect(exporter.status().frozenSamples).toBe(frozen);
      await exporter.downloadFit();
      expect(platform.saveFile).toHaveBeenCalledTimes(1);
    });

    it('rien d’enregistré : rien à renvoyer', async () => {
      const { exporter } = await started();
      expect(await exporter.encodeCurrent()).toBeUndefined();
    });

    it('un encodage qui échoue est journalisé, sans planter', async () => {
      const { exporter, pedal, encoder, log } = await started();
      pedal(3);
      vi.mocked(encoder.encodeActivity).mockImplementationOnce(() => {
        throw new Error('FIT invalide');
      });
      await expect(exporter.downloadFit()).resolves.toBeUndefined();
      expect(log).toHaveBeenCalledWith('export FIT impossible : FIT invalide');
      expect(exporter.status().busy).toBe(false);
    });
  });

  describe('Strava', () => {
    it('reflète l\'état du relais', async () => {
      const unlocked = await started({ configured: true, connected: true, athlete: 'Tom' });
      expect(unlocked.exporter.strava()).toBe('ready');
      expect(unlocked.exporter.status().stravaConfigured).toBe(true);
      expect((await started({ configured: true, connected: false })).exporter.strava()).toBe('login');
      expect((await started({ configured: true, connected: false, locked: true })).exporter.strava()).toBe('locked');
      expect((await started({ configured: false, connected: false })).exporter.strava()).toBe('none');
    });

    it('sans relais (build statique), tout reste caché', async () => {
      const { exporter } = await started(new Error('HTTP 404'));
      expect(exporter.status().stravaConfigured).toBe(false);
      expect(exporter.strava()).toBe('none');
    });

    describe('envoi', () => {
      it('connecté : envoie le fichier sous le nom proposé et rend l\'activité créée', async () => {
        const { exporter, pedal, strava, log } = await started({ configured: true, connected: true });
        pedal(6);
        exporter.onWorkoutStarted('Sweet spot');
        pedal(3);
        const out = await exporter.sendToStrava();
        expect(out).toEqual({ ok: true, name: 'Ma Moulinette - Sweet spot', activityUrl: 'https://strava.test/a/1' });
        expect(strava.send).toHaveBeenCalledTimes(1);
        const meta = strava.send.mock.calls[0]![1];
        expect(meta.name).toBe('Ma Moulinette - Sweet spot');
        expect(meta.externalId).toMatch(/^mamoulinette-\d+$/);
        expect(log).toHaveBeenCalledWith('Strava : envoi en cours…');
        expect(exporter.status().kept).toBe(false);
      });

      it('dit à Strava qu’une course en est une, et rien pour le vélo', async () => {
        const { exporter, pedal, strava } = await started({ configured: true, connected: true });
        pedal(4);
        await exporter.sendToStrava();
        expect(strava.send.mock.calls[0]![1]).not.toHaveProperty('sport');
        exporter.setSport('run');
        for (let i = 0; i < 4; i++) {
          exporter.onRun({ speedKmh: 10, distanceM: i * 3, altitudeM: 0, cadenceSpm: 170, energyKcal: i } as never, HERE);
          pedal(1);
        }
        await exporter.sendToStrava();
        expect(strava.send.mock.calls[1]![1].sport).toBe('run');
      });

      it('joint la route roulée et le lien du site, même si une autre route est choisie avant l\'envoi', async () => {
        const { exporter, road, pedal, strava } = await started({ configured: true, connected: true });
        pedal(4);
        exporter.onRide({ speedKmh: 30, distanceM: 100, altitudeM: 10 } as never, HERE);
        road.current = { name: 'Rive du lac', emoji: '🌊' };
        await exporter.sendToStrava();
        expect(strava.send.mock.calls[0]![1].description).toBe('🍁 Col des Érables\nhttps://ma-moulinette-ride.moulinette-ride.workers.dev');
      });

      it('le nom donné par le récapitulatif l\'emporte', async () => {
        const { exporter, pedal, strava } = await started({ configured: true, connected: true });
        pedal(4);
        await exporter.sendToStrava('Ma sortie du matin');
        expect(strava.send.mock.calls[0]![1].name).toBe('Ma sortie du matin');
      });

      it('fichier reçu mais pas encore traité : le dit', async () => {
        const { exporter, pedal, strava } = await started({ configured: true, connected: true });
        pedal(4);
        strava.send.mockResolvedValueOnce({ ok: true, processing: true });
        expect(await exporter.sendToStrava()).toMatchObject({ ok: true, processing: true });
      });

      it('rien à envoyer : échoue sans garder de sortie', async () => {
        const { exporter, strava } = await started({ configured: true, connected: true });
        const out = await exporter.sendToStrava();
        expect(out).toMatchObject({ ok: false, message: 'rien à envoyer', kept: false });
        expect(strava.send).not.toHaveBeenCalled();
      });

      it('est occupé pendant l\'envoi', async () => {
        const { exporter, pedal } = await started({ configured: true, connected: true });
        pedal(4);
        const busy: boolean[] = [];
        exporter.on('changed', () => busy.push(exporter.status().busy));
        await exporter.sendToStrava();
        expect(busy[0]).toBe(true);
        expect(exporter.status().busy).toBe(false);
      });
    });

    describe('connexion', () => {
      it('ouvre la fenêtre dans le geste, y met l\'adresse de connexion, attend, puis envoie', async () => {
        const ctx = await started({ configured: true, connected: false });
        ctx.pedal(4);
        ctx.strava.waitForLogin.mockImplementationOnce(async () => {
          ctx.remote.status = { configured: true, connected: true, athlete: 'Tom' };
          return true;
        });
        const pending = ctx.exporter.sendToStrava();
        expect(ctx.platform.openLoginWindow).toHaveBeenCalledTimes(1); // avant tout `await`
        const out = await pending;
        expect(ctx.popup.location.href).toBe('https://strava.test/login');
        expect(ctx.strava.waitForLogin).toHaveBeenCalled();
        expect(ctx.log).toHaveBeenCalledWith('Strava : connecté (Tom)');
        expect(out.ok).toBe(true);
      });

      it('connexion non terminée : la sortie est gardée pour un nouvel essai', async () => {
        const ctx = await started({ configured: true, connected: false });
        ctx.pedal(4);
        const out = await ctx.exporter.sendToStrava();
        expect(out).toMatchObject({ ok: false, kept: true, login: true });
        expect(ctx.strava.send).not.toHaveBeenCalled();
        expect(ctx.exporter.status().kept).toBe(true);
      });

      it('fenêtre bloquée par le navigateur : le dit, et garde la sortie', async () => {
        const ctx = await started({ configured: true, connected: false });
        ctx.pedal(4);
        ctx.platform.openLoginWindow.mockReturnValueOnce(null);
        const out = await ctx.exporter.sendToStrava();
        expect(out).toMatchObject({ ok: false, kept: true });
        expect((out as { message: string }).message).toContain('fenêtre de connexion bloquée');
      });

      it('coquille native : pas de fenêtre, une session système', async () => {
        const ctx = await started({ configured: true, connected: false }, { native: true });
        ctx.pedal(4);
        ctx.strava.nativeLogin.mockImplementationOnce(async () => {
          ctx.remote.status = { configured: true, connected: true };
          return true;
        });
        const out = await ctx.exporter.sendToStrava();
        expect(ctx.platform.openLoginWindow).not.toHaveBeenCalled();
        expect(ctx.strava.nativeLogin).toHaveBeenCalled();
        expect(out.ok).toBe(true);
      });
    });

    describe('relais verrouillé', () => {
      it('sans clé saisie : renonce', async () => {
        const ctx = await started({ configured: true, connected: true, locked: true });
        ctx.pedal(4);
        ctx.platform.askOwnerKey.mockReturnValueOnce(null);
        const out = await ctx.exporter.sendToStrava();
        expect(out).toEqual({ ok: false, message: 'clé d’accès non saisie', kept: true, login: false });
        expect(ctx.platform.askOwnerKey).toHaveBeenCalledWith('ancienne-clé');
        expect(ctx.strava.setOwnerKey).not.toHaveBeenCalled();
      });

      it('clé acceptée : elle est gardée (sans espaces) et l\'envoi part', async () => {
        const ctx = await started({ configured: true, connected: true, locked: true });
        ctx.pedal(4);
        ctx.platform.askOwnerKey.mockReturnValueOnce('  la-clé  ');
        ctx.strava.setOwnerKey.mockImplementationOnce(() => void (ctx.remote.status = { configured: true, connected: true }));
        const out = await ctx.exporter.sendToStrava();
        expect(ctx.strava.setOwnerKey).toHaveBeenCalledWith('la-clé');
        expect(out.ok).toBe(true);
      });

      it('clé refusée : elle est oubliée', async () => {
        const ctx = await started({ configured: true, connected: true, locked: true });
        ctx.pedal(4);
        const out = await ctx.exporter.sendToStrava();
        expect(ctx.strava.setOwnerKey).toHaveBeenLastCalledWith('');
        expect(out).toMatchObject({ ok: false, message: 'clé d’accès refusée', kept: true });
      });
    });

    describe('échecs de l\'envoi', () => {
      it('refus de Strava (déjà envoyée) : inutile de renvoyer, la sortie n\'est pas gardée', async () => {
        const { exporter, pedal, strava } = await started({ configured: true, connected: true });
        pedal(4);
        strava.send.mockResolvedValueOnce({ ok: false, reason: 'rejected', message: 'duplicate of activity 1' });
        const out = await exporter.sendToStrava();
        expect(out).toMatchObject({ ok: false, kept: false });
        expect((out as { message: string }).message).toBe('déjà envoyée (duplicate of activity 1)');
        expect(exporter.status().kept).toBe(false);
      });

      it('panne du relais : la sortie est gardée, et un nouvel essai renvoie le même fichier', async () => {
        const { exporter, pedal, strava } = await started({ configured: true, connected: true });
        pedal(4);
        strava.send.mockResolvedValueOnce({ ok: false, reason: 'error', message: 'relais injoignable' });
        const first = await exporter.sendToStrava();
        expect(first).toMatchObject({ ok: false, kept: true });
        expect(exporter.status().kept).toBe(true);
        const bytes = strava.send.mock.calls[0]![0];
        const retry = await exporter.sendToStrava('Autre nom');
        expect(retry).toMatchObject({ ok: true, name: 'Autre nom' });
        expect(strava.send.mock.calls[1]![0]).toBe(bytes);
      });

      it('connexion perdue côté Strava : le prochain essai passera par la connexion', async () => {
        const ctx = await started({ configured: true, connected: true });
        ctx.pedal(4);
        ctx.strava.send.mockImplementationOnce(async () => {
          ctx.remote.status = { configured: true, connected: false };
          return { ok: false, reason: 'not_connected', message: 'connexion Strava nécessaire' };
        });
        const out = await ctx.exporter.sendToStrava();
        expect(out).toMatchObject({ ok: false, kept: true, login: true });
        expect(ctx.exporter.strava()).toBe('login');
      });

      it('exception imprévue : journalisée, la fenêtre ouverte est fermée, la sortie gardée', async () => {
        const ctx = await started({ configured: true, connected: false });
        ctx.pedal(4);
        ctx.strava.loginUrl.mockRejectedValueOnce(new Error('boum'));
        const out = await ctx.exporter.sendToStrava();
        expect(out).toMatchObject({ ok: false, kept: true });
        expect(ctx.popup.close).toHaveBeenCalled();
        expect(ctx.log).toHaveBeenCalledWith(expect.stringContaining('échec (boum)'));
        expect(ctx.exporter.status().busy).toBe(false);
      });
    });
  });
  describe('intervals.icu', () => {
    const linked = { configured: true, connected: true };

    it('n\'est pas proposé sans serveur, sans compte ou sans clé de chiffrement', async () => {
      expect((await started()).exporter.platform('intervals')).toBe('none');
      const ctx = await started();
      ctx.icu.status = new Error('401');
      await ctx.exporter.refreshPlatform('intervals');
      expect(ctx.exporter.platform('intervals')).toBe('none');
    });

    it('mène à la connexion quand le compte n\'est pas relié, puis suit la liaison', async () => {
      const ctx = await started();
      ctx.icu.status = { configured: true, connected: false };
      await ctx.exporter.refreshPlatform('intervals');
      expect(ctx.exporter.platform('intervals')).toBe('login');
      ctx.icu.status = linked;
      await ctx.exporter.refreshPlatform('intervals');
      expect(ctx.exporter.status().platforms.intervals.readiness).toBe('ready');
    });

    it('dépose le FIT sous le nom et l\'identifiant de la sortie', async () => {
      const ctx = await started();
      ctx.icu.status = linked;
      await ctx.exporter.refreshPlatform('intervals');
      ctx.exporter.onWorkoutStarted('Sweet spot');
      ctx.pedal(3);
      const out = await ctx.exporter.sendToPlatform('intervals');
      expect(out).toEqual({ ok: true, name: 'Ma Moulinette - Sweet spot', activityUrl: 'https://intervals.icu/activities/i1' });
      const meta = ctx.intervals.upload.mock.calls[0]![1];
      expect(meta.name).toBe('Ma Moulinette - Sweet spot');
      expect(meta.externalId).toMatch(/^mamoulinette-\d+$/);
      expect(ctx.exporter.status().platforms.intervals.kept).toBe(false);
    });

    it('un fichier déjà reçu est dit « reçu », pas en erreur', async () => {
      const ctx = await started();
      ctx.pedal(3);
      ctx.intervals.upload.mockResolvedValueOnce({ created: false });
      expect(await ctx.exporter.sendToPlatform('intervals')).toMatchObject({ ok: true, duplicate: true });
    });

    it('la sortie part à Strava puis à intervals.icu, une seule fois chacun', async () => {
      const ctx = await started({ configured: true, connected: true });
      ctx.pedal(3);
      expect(await ctx.exporter.sendToStrava()).toMatchObject({ ok: true });
      expect(ctx.exporter.status()).toMatchObject({ kept: false, platforms: { intervals: { kept: true } } });
      expect(await ctx.exporter.sendToPlatform('intervals')).toMatchObject({ ok: true });
      expect(await ctx.exporter.sendToPlatform('intervals')).toMatchObject({ ok: false, message: 'rien à envoyer' });
      expect(await ctx.exporter.sendToStrava()).toMatchObject({ ok: false, message: 'rien à envoyer' });
      expect(ctx.strava.send).toHaveBeenCalledTimes(1);
      expect(ctx.intervals.upload).toHaveBeenCalledTimes(1);
    });

    it('échec : la sortie reste en mémoire pour un nouvel essai, sans repartir vers Strava', async () => {
      const ctx = await started({ configured: true, connected: true });
      ctx.pedal(3);
      await ctx.exporter.sendToStrava();
      ctx.intervals.upload.mockRejectedValueOnce(new Error('intervals.icu ne répond pas'));
      const failed = await ctx.exporter.sendToPlatform('intervals');
      expect(failed).toMatchObject({ ok: false, kept: true });
      expect(ctx.log).toHaveBeenCalledWith(expect.stringContaining('intervals.icu ne répond pas'));
      expect(ctx.exporter.status().busy).toBe(false);
      expect(await ctx.exporter.sendToPlatform('intervals')).toMatchObject({ ok: true });
    });

    it('rien à envoyer : échoue sans rien garder', async () => {
      const ctx = await started();
      expect(await ctx.exporter.sendToPlatform('intervals')).toMatchObject({ ok: false, message: 'rien à envoyer', kept: false });
      expect(ctx.intervals.upload).not.toHaveBeenCalled();
    });
  });
  describe('envoi de fin de sortie (Strava et intervals.icu)', () => {
    const linked = { configured: true, connected: true };

    async function both() {
      const ctx = await started({ configured: true, connected: true });
      ctx.icu.status = linked;
      await ctx.exporter.refreshPlatform('intervals');
      ctx.pedal(3);
      return ctx;
    }

    it('envoie aux deux, une fois chacun, et dit les deux résultats', async () => {
      const ctx = await both();
      const out = await ctx.exporter.sendEverywhere('Ma sortie');
      expect(out).toMatchObject({ ok: true, name: 'Ma sortie', platforms: [{ id: 'intervals', outcome: { ok: true } }] });
      expect(ctx.strava.send).toHaveBeenCalledTimes(1);
      expect(ctx.intervals.upload).toHaveBeenCalledTimes(1);
    });

    it('intervals.icu seul quand Strava n\'est pas relié : l\'adresse est celle d\'intervals.icu', async () => {
      const ctx = await started();
      ctx.icu.status = linked;
      await ctx.exporter.refreshPlatform('intervals');
      ctx.pedal(3);
      const out = await ctx.exporter.sendEverywhere();
      expect(out).toMatchObject({ ok: true, withoutStrava: true, activityUrl: 'https://intervals.icu/activities/i1' });
      expect(ctx.strava.send).not.toHaveBeenCalled();
    });

    it('Strava seul quand intervals.icu n\'est pas relié', async () => {
      const ctx = await started({ configured: true, connected: true });
      ctx.pedal(3);
      const out = await ctx.exporter.sendEverywhere();
      expect(out).toMatchObject({ ok: true });
      expect(out).not.toHaveProperty('platforms');
    });

    it('intervals.icu en échec : Strava est parti, l\'échec est dit à côté, et un nouvel essai ne renvoie que intervals.icu', async () => {
      const ctx = await both();
      ctx.intervals.upload.mockRejectedValueOnce(new Error('boum'));
      const out = await ctx.exporter.sendEverywhere();
      expect(out).toMatchObject({ ok: true, platforms: [{ id: 'intervals', outcome: { ok: false, kept: true } }] });
      expect(await ctx.exporter.sendEverywhere()).toMatchObject({ ok: true, platforms: [{ id: 'intervals', outcome: { ok: true } }] });
      expect(ctx.strava.send).toHaveBeenCalledTimes(1);
      expect(ctx.intervals.upload).toHaveBeenCalledTimes(2);
    });

    it('Strava en échec : intervals.icu part quand même, et le message dit les deux', async () => {
      const ctx = await both();
      ctx.strava.send.mockResolvedValueOnce({ ok: false, reason: 'error', message: 'HTTP 500' });
      const out = await ctx.exporter.sendEverywhere();
      expect(out).toMatchObject({ ok: false, kept: true });
      expect(out.ok === false && out.message).toMatch(/HTTP 500.*intervals\.icu : envoyée/);
      expect(ctx.intervals.upload).toHaveBeenCalledTimes(1);
      await ctx.exporter.sendEverywhere();
      expect(ctx.strava.send).toHaveBeenCalledTimes(2);
      expect(ctx.intervals.upload).toHaveBeenCalledTimes(1);
    });

    it('Nolio et intervals.icu ensemble, sans Strava : les deux reçoivent la sortie une fois', async () => {
      const ctx = await started();
      const nolio = { status: async () => linked, upload: vi.fn(async () => ({ created: true })) };
      const exporter = new RideExport({ hub: ctx.hub as never, route: () => ctx.road.current, log: ctx.log, platform: ctx.platform, strava: ctx.strava, platforms: { intervals: ctx.intervals, nolio }, loadEncoder: async () => ctx.encoder });
      ctx.icu.status = linked;
      exporter.start();
      await ctx.flush();
      await exporter.refreshPlatform('intervals');
      await exporter.refreshPlatform('nolio');
      ctx.pedal(3);
      const out = await exporter.sendEverywhere('Duo');
      expect(out).toMatchObject({ ok: true, name: 'Duo', withoutStrava: true, platforms: [{ id: 'intervals', outcome: { ok: true } }, { id: 'nolio', outcome: { ok: true } }] });
      expect(out).not.toHaveProperty('activityUrl');
      await exporter.sendEverywhere('Duo');
      expect(nolio.upload).toHaveBeenCalledTimes(1);
      expect(ctx.intervals.upload).toHaveBeenCalledTimes(1);
    });
  });
});

describe('RideExport : une sortie, un seul fichier', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  const connected = { configured: true, connected: true };

  async function finished() {
    const ctx = await started(connected);
    const idle = vi.fn();
    ctx.exporter.on('idle', idle);
    ctx.pedal(60);
    ctx.exporter.onWorkoutFinished();
    return { ...ctx, idle };
  }

  it('continuer après la séance : un seul fichier, qui couvre aussi la suite', async () => {
    const { exporter, strava, pedal, encoder } = await finished();
    exporter.releaseFrozen();
    pedal(40);
    await exporter.sendToStrava();
    expect(strava.send).toHaveBeenCalledTimes(1);
    expect(vi.mocked(encoder.encodeActivity).mock.calls[0]![0].samples.length).toBeGreaterThanOrEqual(99);
    expect(await exporter.sendToStrava()).toMatchObject({ ok: false });
  });

  it('après « continuer », l’arrêt prolongé refige la sortie à son dernier mouvement et le dit une fois', async () => {
    const { exporter, pedal, idle } = await finished();
    exporter.releaseFrozen();
    pedal(30);
    pedal(IDLE_END_S - 10, 0);
    expect(idle).not.toHaveBeenCalled();
    pedal(60, 0);
    expect(idle).toHaveBeenCalledTimes(1);
    expect(exporter.current()!.samples.length).toBeLessThanOrEqual(91);
    expect(exporter.current()!.samples.at(-1)!.powerW).toBe(200);
  });

  it('un nouveau coup de pédale remet l’attente à zéro', async () => {
    const { exporter, pedal, idle } = await finished();
    exporter.releaseFrozen();
    pedal(IDLE_END_S - 10, 0);
    pedal(2);
    pedal(IDLE_END_S - 10, 0);
    expect(idle).not.toHaveBeenCalled();
  });

  it('sans « continuer » ni reprise, la sortie figée n’est pas refigée', async () => {
    const { pedal, idle } = await finished();
    pedal(IDLE_END_S * 2, 0);
    expect(idle).not.toHaveBeenCalled();
  });

  it('une fois la sortie envoyée, la suite est signalée comme telle, jusqu’à la sortie ou la séance suivante', async () => {
    const { exporter, pedal } = await finished();
    expect(exporter.followUp()).toBe(false);
    await exporter.sendToStrava();
    pedal(20);
    expect(exporter.followUp()).toBe(true);
    exporter.endOuting();
    expect(exporter.followUp()).toBe(false);
    await exporter.sendToStrava();
    exporter.onWorkoutStarted('Suivante');
    expect(exporter.followUp()).toBe(false);
  });

  it('un envoi qui aboutit après le retour à l’accueil ne fait pas de la sortie suivante une suite', async () => {
    const { exporter } = await finished();
    const sending = exporter.sendToStrava();
    exporter.endOuting();
    await sending;
    expect(exporter.followUp()).toBe(false);
  });

  it('dit si le cycliste pédale en ce moment', async () => {
    const { exporter, pedal } = await finished();
    expect(exporter.pedaling()).toBe(true);
    pedal(1, 0);
    expect(exporter.pedaling()).toBe(false);
  });
});

describe('RideExport : la distance à reprendre', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  const at = (distanceM: number) => ({ speedKmh: 30, distanceM, altitudeM: 10 }) as Parameters<RideExport['onRide']>[0];

  it('rien d’enregistré : 0', async () => {
    const { exporter } = await started();
    expect(exporter.carriedM()).toBe(0);
  });

  it('sortie arrêtée et pas encore partie : la dernière distance, même après des secondes sans distance', async () => {
    const { exporter, pedal } = await started();
    exporter.onRide(at(3000), HERE);
    pedal(2);
    exporter.onRide(at(3200), HERE);
    pedal(2);
    expect(exporter.carriedM()).toBe(3200);
    exporter.onRideStopped();
    expect(exporter.carriedM()).toBe(3200);
    pedal(20); // le trainer tourne encore : des secondes sans distance, dans le même enregistrement
    expect(exporter.carriedM()).toBe(3200);
  });

  it('sortie téléchargée : la suivante est une autre activité, elle repart de 0', async () => {
    const { exporter, pedal } = await started();
    exporter.onRide(at(3200), HERE);
    pedal(5);
    exporter.onRideStopped();
    await exporter.downloadFit();
    expect(exporter.carriedM()).toBe(0);
  });
});

describe('RideExport : course à pied', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  /** Une seconde de course : un pas de la course à 3 m/s, 170 pas par minute. */
  const runSnapshot = (i: number) =>
    ({ speedKmh: 10.8, distanceM: 3 * i, altitudeM: 100, elapsedS: i, gradePct: 0, gait: 'run', cadenceSpm: 170, cadenceEstimated: false, gaitPhase: 0, powerW: 250, energyKcal: i * 0.2 }) as const;

  it('enregistre la course sans puissance estimée, ni puissance ni cadence du trainer', async () => {
    const { exporter, hub } = await started();
    const fromHub = hub.on.mock.calls[0]![1] as (m: Measurement) => void;
    exporter.setSport('run');
    for (let i = 0; i < 10; i++) {
      exporter.onRun(runSnapshot(i), HERE);
      fromHub({ t: Date.now(), powerW: 180, cadenceRpm: 85, heartRateBpm: 150 });
      vi.advanceTimersByTime(1000);
    }
    const rec = exporter.current()!;
    expect(rec.sport).toBe('run');
    expect(rec.samples.length).toBeGreaterThanOrEqual(9);
    const s = rec.samples.at(-1)!;
    expect(s).toMatchObject({ cadenceSpm: 170, heartRateBpm: 150, speedMs: 3 });
    expect(s.powerW).toBeUndefined();
    expect(s.cadenceRpm).toBeUndefined();
  });

  it('garde la puissance mesurée par le capteur de foulée', async () => {
    const { exporter } = await started();
    exporter.setSport('run');
    for (let i = 0; i < 5; i++) {
      exporter.onRun(runSnapshot(i), HERE, 262);
      vi.advanceTimersByTime(1000);
    }
    expect(exporter.current()!.samples.at(-1)!.powerW).toBe(262);
  });

  it('un trainer absent ne met pas la course en pause', async () => {
    const { exporter } = await started();
    exporter.onTrainerState('disconnected');
    exporter.setSport('run');
    for (let i = 0; i < 5; i++) {
      exporter.onRun(runSnapshot(i), HERE);
      vi.advanceTimersByTime(1000);
    }
    expect(exporter.status().paused).toBe(false);
    expect(exporter.status().samples).toBeGreaterThan(0);
    // De retour au vélo, le trainer absent compte de nouveau.
    exporter.setSport('bike');
    expect(exporter.status().paused).toBe(true);
  });

  it('une course arrêtée se fige et part chez Strava comme une sortie', async () => {
    const { exporter, strava, encoder } = await started({ configured: true, connected: true });
    exporter.setSport('run');
    for (let i = 0; i < 8; i++) {
      exporter.onRun(runSnapshot(i), HERE);
      vi.advanceTimersByTime(1000);
    }
    exporter.onRideStopped();
    const out = await exporter.sendToStrava();
    expect(out.ok).toBe(true);
    expect(strava.send).toHaveBeenCalledTimes(1);
    expect(vi.mocked(encoder.encodeActivity).mock.calls[0]![0].sport).toBe('run');
  });

  it('trajet déplacé : la sortie enregistrée marque le premier échantillon pris avec la nouvelle position', async () => {
    const { exporter, pedal } = await started();
    const snapshot = (distanceM: number, altitudeM: number) => ({ speedKmh: 36, distanceM, altitudeM }) as never;
    exporter.onRide(snapshot(0, 100), HERE);
    pedal(1);
    exporter.onRelocated();
    pedal(1); // le capteur parle avant le premier pas du nouveau trajet
    exporter.onRide(snapshot(10, 400), HERE);
    pedal(2);
    const samples = exporter.current()!.samples;
    expect(samples.map((s) => s.altitudeM)).toEqual([100, undefined, 400, 400]);
    expect(samples.map((s) => !!s.relocated)).toEqual([false, false, true, false]);
  });
});

describe('RideExport : la sauvegarde de la dernière sortie', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  const connected = { configured: true, connected: true };
  const saved = { startMs: T0 - 86_400_000, endMs: T0 - 82_800_000, timerS: 3600, name: 'Ma Moulinette - Hier', description: '🍁 Col', fit: new Uint8Array([7, 7]) };

  async function listening(...args: Parameters<typeof setup>) {
    const ctx = await started(...args);
    const rides: { rec: Recording; name: string; description: string; outing: number }[] = [];
    ctx.exporter.on('recorded', (rec, names, outing) => void rides.push({ rec, ...names, outing }));
    return { ...ctx, rides };
  }

  it('publie la sortie arrêtée, sans attendre un export ni charger le SDK FIT', async () => {
    const { exporter, pedal, encoder, rides } = await listening();
    pedal(130);
    exporter.onRideStopped();
    expect(rides).toHaveLength(1);
    expect(rides[0]).toMatchObject({ name: 'Ma Moulinette - Col des Érables', description: expect.stringContaining('Col des Érables'), outing: 0 });
    expect(rides[0]!.rec).toMatchObject({ startMs: T0 + 1000, timerS: 130 });
    expect(encoder.encodeActivity).not.toHaveBeenCalled();
  });

  it('publie la séance terminée sous son nom', async () => {
    const { exporter, pedal, rides } = await listening();
    exporter.onWorkoutStarted('Sweet spot');
    pedal(130);
    exporter.onWorkoutFinished();
    expect(rides.map((r) => r.name)).toEqual(['Ma Moulinette - Sweet spot']);
  });

  it('publie au départ de l’écran la sortie en cours, sous l’ancien numéro de sortie', async () => {
    const { exporter, pedal, rides } = await listening();
    pedal(130);
    exporter.endOuting();
    pedal(130);
    exporter.endOuting();
    expect(rides.map((r) => [r.outing, r.rec.timerS])).toEqual([[0, 130], [1, 260]]);
  });

  it('publie une sortie en cours qu’on exporte', async () => {
    const { exporter, pedal, rides } = await listening();
    pedal(130);
    await exporter.downloadFit();
    expect(rides.map((r) => r.rec.timerS)).toEqual([130]);
  });

  it('publie de nouveau la version complète après une reprise', async () => {
    const { exporter, pedal, rides } = await listening();
    pedal(130);
    exporter.onRideStopped();
    exporter.releaseFrozen();
    pedal(60);
    exporter.onRideStopped();
    expect(rides.map((r) => [r.rec.startMs, r.rec.timerS])).toEqual([[T0 + 1000, 130], [T0 + 1000, 190]]);
  });

  it('renvoie une sauvegarde à Strava avec le même identifiant, sans toucher l’enregistrement en cours', async () => {
    const { exporter, pedal, strava } = await listening(connected);
    pedal(10);
    const out = await exporter.sendSavedToStrava(saved);
    expect(out).toMatchObject({ ok: true, name: 'Ma Moulinette - Hier' });
    expect(strava.send).toHaveBeenCalledWith(saved.fit, { name: saved.name, description: saved.description, externalId: `mamoulinette-${saved.startMs}` });
    expect(exporter.status().samples).toBe(10);
    expect(exporter.status().kept).toBe(false);
    expect(exporter.followUp()).toBe(false);
  });

  it('dit « déjà envoyée » quand Strava connaît la sortie', async () => {
    const { exporter, strava } = await listening(connected);
    strava.send.mockResolvedValueOnce({ ok: false, reason: 'rejected', message: 'duplicate of activity 1' });
    expect(await exporter.sendSavedToStrava(saved)).toMatchObject({ ok: false, message: expect.stringContaining('déjà envoyée'), kept: false });
  });

  it('ouvre la connexion à Strava dans le geste pour une sauvegarde', async () => {
    const { exporter, platform } = await listening({ configured: true, connected: false });
    const sending = exporter.sendSavedToStrava(saved);
    expect(platform.openLoginWindow).toHaveBeenCalled(); // avant tout `await`
    await sending;
  });

  it('renvoie une sauvegarde à un carnet, et la télécharge sous le nom daté', async () => {
    const { exporter, intervals, platform } = await listening();
    expect(await exporter.sendSavedToPlatform('intervals', saved)).toMatchObject({ ok: true, name: saved.name });
    expect(intervals.upload).toHaveBeenCalledWith(saved.fit, { name: saved.name, externalId: `mamoulinette-${saved.startMs}` });
    await exporter.downloadSaved(saved);
    expect(platform.saveFile).toHaveBeenCalledWith(`sortie-${saved.startMs}.fit`, saved.fit);
  });
});
