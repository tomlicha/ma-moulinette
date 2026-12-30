import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, type Look } from '../domain/progress/wardrobe/look';
import { SEGMENTS_PATH } from '../infra/net/segments';
import { startJerseys } from './jersey-kit';
import type { Wiring } from './wiring';

const flush = () => new Promise((r) => setTimeout(r, 50));
const look: Look = { sport: 'bike', outfit: { jersey: 'jersey-corail' }, activity: 'free' };

function setup() {
  const server = { jersey: 'green' as string | undefined };
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    return new Response(JSON.stringify({ me: 'u1', boards: [], jersey: server.jersey }));
  });
  const said: unknown[] = [];
  const world = { lookOf: (_slot: number) => look, onOther: undefined as undefined | ((m: Record<string, unknown>) => void), onLook: vi.fn(), sendGroup: (m: unknown) => said.push(m) };
  let started = () => {};
  let ready = () => {};
  const rideSession = { on: (_: string, fn: () => void) => (started = fn) };
  const rideViews = { on: (_: string, fn: () => void) => (ready = fn) };
  const w = { world, accountUserId: 'u1' as string | undefined, dressSport: vi.fn(), garageRedress: vi.fn(), rideSession, rideViews } as unknown as Wiring;
  const own = startJerseys(w);
  return { w, world, said, asked, own, server, start: () => started(), viewReady: () => ready() };
}

afterEach(() => vi.unstubAllGlobals());

describe('les maillots dans la page', () => {
  it('habille les autres comme la salle le dit, et leur rend leur tenue', async () => {
    const s = setup();
    expect(s.said).toEqual([{ type: 'jerseysChanged' }]);
    expect(s.world.lookOf(2)).toBe(look);
    s.world.onOther!({ type: 'jerseys', slots: { 2: 'polka' } });
    await flush();
    expect(s.world.lookOf(2).outfit).toEqual({ jersey: 'jersey-corail', record: 'maillot-a-pois' });
    expect(s.world.lookOf(3)).toBe(look);
    expect(s.world.onLook).toHaveBeenCalled();
    s.world.onOther!({ type: 'jerseys', slots: {} });
    await flush();
    expect(s.world.lookOf(2)).toBe(look);
    expect(s.world.lookOf(2)).not.toBe(DEFAULT_LOOK);
  });

  it('rhabille la route et le garage quand je gagne un maillot, puis quand je le perds', async () => {
    const s = setup();
    s.viewReady(); // sans maillot, une vue neuve n'a rien à remettre
    expect(s.w.dressSport).not.toHaveBeenCalled();
    s.own.check();
    await flush();
    expect(s.asked).toEqual([`${SEGMENTS_PATH}?ids=`]);
    expect(s.w.ownJersey!()).toBe('green');
    expect(s.w.dressSport).toHaveBeenCalledTimes(1);
    expect(s.w.garageRedress).toHaveBeenCalledTimes(1);
    s.server.jersey = undefined;
    s.start();
    await flush();
    expect(s.w.ownJersey!()).toBeUndefined();
    expect(s.w.dressSport).toHaveBeenCalledTimes(2);
    s.viewReady();
    expect(s.w.dressSport).toHaveBeenCalledTimes(3);
  });

  it('un temps envoyé : je relis le mien et le signale à la salle', async () => {
    const s = setup();
    s.w.recordsChanged!();
    await flush();
    expect(s.w.ownJersey!()).toBe('green');
    expect(s.said.at(-1)).toEqual({ type: 'jerseysChanged' });
    expect(s.said).toHaveLength(2);
  });
});
