import { describe, expect, it } from 'vitest';
import type { JerseyKind } from '../domain/segments/jerseys';
import { JERSEY_CHECK_MS, RecordJersey } from './record-jersey';

function setup() {
  const world = { user: undefined as string | undefined, jersey: undefined as JerseyKind | undefined, online: true, now: 0, reads: 0, changes: [] as (JerseyKind | undefined)[] };
  const own: RecordJersey = new RecordJersey({
    userId: () => world.user,
    fetch: async () => {
      world.reads++;
      return world.online ? { jersey: world.jersey } : undefined;
    },
    changed: () => world.changes.push(own.current),
    now: () => world.now,
  });
  return { world, own };
}

const flush = () => new Promise((r) => setTimeout(r));

describe('RecordJersey : le maillot que je porte', () => {
  it('rien à demander pour un visiteur', async () => {
    const { world, own } = setup();
    own.check();
    await own.refresh();
    expect([world.reads, own.current, world.changes]).toEqual([0, undefined, []]);
  });

  it('lit à la connexion, puis toutes les 10 min', async () => {
    const { world, own } = setup();
    world.user = 'tom';
    world.jersey = 'polka';
    own.check();
    own.check();
    await flush();
    expect([world.reads, own.current, world.changes]).toEqual([1, 'polka', ['polka']]);
    world.now += JERSEY_CHECK_MS - 1;
    own.check();
    expect(world.reads).toBe(1);
    world.now += 1;
    own.check();
    await flush();
    expect([world.reads, world.changes]).toEqual([2, ['polka']]);
  });

  it('un record perdu rend la tenue ; sans réseau, on garde ce qu’on sait', async () => {
    const { world, own } = setup();
    world.user = 'tom';
    world.jersey = 'green';
    await own.refresh();
    world.online = false;
    await own.refresh();
    expect(own.current).toBe('green');
    world.online = true;
    world.jersey = undefined;
    await own.refresh();
    expect([own.current, world.changes]).toEqual([undefined, ['green', undefined]]);
  });

  it('un autre compte n’hérite pas du maillot, même d’une réponse arrivée après', async () => {
    const { world, own } = setup();
    world.user = 'tom';
    world.jersey = 'polka';
    await own.refresh();
    const late = own.refresh();
    world.user = undefined;
    own.check();
    expect(own.current).toBeUndefined();
    await late;
    expect([own.current, world.changes]).toEqual([undefined, ['polka', undefined]]);
  });

  it('une demande pendant une lecture relit ensuite', async () => {
    const { world, own } = setup();
    world.user = 'tom';
    const first = own.refresh();
    world.jersey = 'green'; // le temps envoyé entre-temps
    await Promise.all([first, own.refresh()]);
    await flush();
    expect([world.reads, own.current]).toEqual([2, 'green']);
  });
});
