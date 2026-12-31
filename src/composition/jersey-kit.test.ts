import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, type Look } from '../domain/progress/wardrobe/look';
import { SEGMENTS_PATH } from '../infra/net/segments';
import { startJerseys } from './jersey-kit';
import type { Wiring } from './wiring';

const flush = () => new Promise((r) => setTimeout(r, 50));
const look: Look = { sport: 'bike', outfit: { jersey: 'jersey-corail', 'record-choice': 'on' } as Look['outfit'], activity: 'free' };

function setup() {
  const server = { jersey: 'green' as string | undefined };
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    return new Response(JSON.stringify({ me: 'u1', boards: [], jersey: server.jersey }));
  });
  const said: unknown[] = [];
  const world = { slot: 1 as number | undefined, lookOf: (_slot: number) => look, onOther: undefined as undefined | ((m: Record<string, unknown>) => void), onLook: vi.fn(), sendGroup: (m: unknown) => said.push(m) };
  const events = new Map<string, () => void>();
  let ready = () => {};
  const rideSession = { active: false, on: (name: string, fn: () => void) => events.set(name, fn) };
  const road = { dress: vi.fn() };
  const rideViews = { view: road, on: (_: string, fn: () => void) => (ready = fn) };
  const w = { world, accountUserId: 'u1' as string | undefined, wardrobe: { current: () => ({ choices: {}, outfit: { 'record-choice': 'on' } }) }, dressSport: vi.fn(), garageRedress: vi.fn(), rideSession, rideViews } as unknown as Wiring;
  const own = startJerseys(w);
  return { w, world, said, asked, own, server, road, rideSession, start: () => events.get('started')!(), stop: () => events.get('stopped')!(), viewReady: () => ready() };
}

afterEach(() => vi.unstubAllGlobals());

describe('les maillots dans la page', () => {
  it('habille les autres comme la salle le dit, et leur rend leur tenue', async () => {
    const s = setup();
    expect(s.said).toEqual([{ type: 'jerseysChanged' }]);
    expect(s.world.lookOf(2)).toBe(look);
    s.world.onOther!({ type: 'jerseys', slots: { 2: 'polka' } });
    await flush();
    expect(s.world.lookOf(2).outfit).toEqual({ ...look.outfit, record: 'maillot-a-pois' });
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

  it('la salle me donne ou me reprend un maillot : je relis le mien sans attendre', async () => {
    const s = setup();
    s.own.check();
    await flush();
    s.server.jersey = undefined;
    s.world.onOther!({ type: 'jerseys', slots: { 1: 'green' } }); // ce que je sais déjà : rien à relire
    expect(s.asked).toHaveLength(1);
    s.world.onOther!({ type: 'jerseys', slots: { 2: 'green' } });
    await flush();
    expect(s.asked).toHaveLength(2);
    expect(s.w.ownJersey!()).toBeUndefined();
  });

  it('en roulant, seule la route se rhabille ; le portrait et le garage à la fin', async () => {
    const s = setup();
    s.rideSession.active = true;
    s.own.check();
    await flush();
    expect(s.road.dress).toHaveBeenCalledTimes(1);
    expect(s.road.dress.mock.calls[0]![0].jersey.color).toBe(0x15a04a);
    expect(s.w.dressSport).not.toHaveBeenCalled();
    s.rideSession.active = false;
    s.stop();
    expect(s.w.dressSport).toHaveBeenCalledTimes(1);
    expect(s.w.garageRedress).toHaveBeenCalledTimes(1);
    s.stop(); // rien à refaire
    expect(s.w.dressSport).toHaveBeenCalledTimes(1);
  });

  it('sur un segment qu’on détient, la route enfile son maillot sans l’avoir choisi, puis retrouve la tenue', async () => {
    const s = setup();
    s.w.wardrobe.current = () => ({ choices: {}, outfit: {} });
    s.rideSession.active = true;
    s.w.segmentJersey = () => 'polka';
    s.w.segmentJerseyChanged!();
    await flush();
    expect(s.road.dress.mock.calls.at(-1)![0].dots).toBeDefined();
    s.w.segmentJersey = () => undefined;
    s.w.segmentJerseyChanged!();
    await flush();
    expect(s.road.dress.mock.calls.at(-1)![0].dots).toBeUndefined();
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
