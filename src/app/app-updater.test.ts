import { describe, expect, it } from 'vitest';
import { AppUpdater, type UpdateState } from './app-updater';
import type { UpdatePort } from '../infra/offline/service-worker-port';

function setup(opts: { checkFails?: boolean; purgeFails?: boolean } = {}) {
  let waiting = () => {};
  let takeover = () => {};
  const calls: string[] = [];
  let looks = 0;
  const port: UpdatePort = {
    onWaiting: (fn) => (waiting = fn),
    onTakeover: (fn) => (takeover = fn),
    check: async () => {
      calls.push('check');
      if (opts.checkFails) throw new Error('hors ligne');
    },
    look: async () => void looks++,
    activate: () => void calls.push('activate'),
    purge: async () => {
      calls.push('purge');
      if (opts.purgeFails) throw new Error('refusé');
    },
  };
  let now = 0;
  const timers: (() => void)[] = [];
  const updater = new AppUpdater({
    port,
    reload: () => void calls.push('reload'),
    now: () => now,
    later: (fn) => void timers.push(fn),
  });
  const states: UpdateState[] = [];
  updater.on('change', (s) => states.push(s));
  return {
    updater,
    calls,
    states,
    timers,
    waiting: () => waiting(),
    looks: () => looks,
    takeover: () => takeover(),
    advance: (ms: number) => (now += ms),
    flush: () => new Promise((r) => setTimeout(r, 0)),
  };
}

describe('AppUpdater', () => {
  it('cherche une version au démarrage, puis annonce celle qui attend', async () => {
    const t = setup();
    t.updater.start();
    await t.flush();
    expect(t.calls).toEqual(['check']);
    expect(t.updater.state).toBe('none');
    t.waiting();
    expect(t.updater.state).toBe('ready');
    expect(t.states).toEqual(['ready']);
  });

  it('relit l’inscription après la recherche, puis encore un moment, même sans réseau', async () => {
    for (const checkFails of [false, true]) {
      const t = setup({ checkFails });
      t.updater.start();
      await t.flush();
      expect(t.looks()).toBe(1);
      for (const timer of t.timers) timer();
      expect(t.looks()).toBeGreaterThan(1);
    }
  });

  it('apply : active la version en attente, puis recharge dès que le relais est pris', () => {
    const t = setup();
    t.updater.start();
    t.waiting();
    t.updater.apply();
    expect(t.updater.state).toBe('applying');
    expect(t.calls).toContain('activate');
    expect(t.calls).not.toContain('reload');
    t.takeover();
    expect(t.calls.at(-1)).toBe('reload');
    // le délai de secours passe ensuite sans rien refaire
    t.timers[0]!();
    expect(t.calls.filter((c) => c === 'reload')).toHaveLength(1);
    expect(t.calls).not.toContain('purge');
  });

  it('sans prise de relais à temps, purge worker et caches puis recharge', async () => {
    const t = setup();
    t.updater.start();
    t.waiting();
    t.updater.apply();
    t.timers[0]!();
    await t.flush();
    expect(t.calls.slice(-2)).toEqual(['purge', 'reload']);
  });

  it('recharge même si la purge échoue', async () => {
    const t = setup({ purgeFails: true });
    t.updater.start();
    t.waiting();
    t.updater.apply();
    t.timers[0]!();
    await t.flush();
    expect(t.calls.at(-1)).toBe('reload');
  });

  it('ne recharge pas pour une prise de relais sans demande (première installation)', () => {
    const t = setup();
    t.updater.start();
    t.takeover();
    expect(t.calls).not.toContain('reload');
  });

  it('apply est sans effet sans version en attente, et ne se répète pas', () => {
    const t = setup();
    t.updater.start();
    t.updater.apply();
    expect(t.updater.state).toBe('none');
    t.waiting();
    t.updater.apply();
    t.updater.apply();
    expect(t.calls.filter((c) => c === 'activate')).toHaveLength(1);
  });

  it('une version qui arrive pendant le changement ne ramène pas le bouton', () => {
    const t = setup();
    t.updater.start();
    t.waiting();
    t.updater.apply();
    t.waiting();
    expect(t.updater.state).toBe('applying');
  });

  it('limite les recherches à une toutes les 10 minutes, et ignore un échec réseau', async () => {
    const t = setup({ checkFails: true });
    await t.updater.check();
    await t.updater.check();
    expect(t.calls.filter((c) => c === 'check')).toHaveLength(1);
    t.advance(9 * 60_000);
    await t.updater.check();
    expect(t.calls.filter((c) => c === 'check')).toHaveLength(1);
    t.advance(2 * 60_000);
    await t.updater.check();
    expect(t.calls.filter((c) => c === 'check')).toHaveLength(2);
  });
});
