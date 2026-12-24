import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../domain/course/courses/col-des-erables';
import type { Look } from '../domain/progress/wardrobe/look';
import { StateCodec, type RiderState } from '../infra/net/protocol';
import { PARKED_TICK_MS, Room, TICK_MS, type Connection, type Member } from './room';

const codec = new StateCodec(COL_DES_ERABLES);
const edge0 = [...COL_DES_ERABLES.edges.keys()][0]!;

class FakeConn implements Connection {
  sent: (string | ArrayBuffer)[] = [];
  saved?: Member;
  send(d: string | ArrayBuffer) {
    this.sent.push(d);
  }
  close() {}
  save(m: Member) {
    this.saved = m;
  }
  texts(type?: string) {
    const all = this.sent.filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d));
    return type ? all.filter((m) => m.type === type) : all;
  }
  snapshots() {
    return this.sent.filter((d) => typeof d !== 'string').length;
  }
}

const state = (over: Partial<RiderState> = {}): ArrayBuffer =>
  codec.encodeState({ pos: { edgeId: edge0, forward: true, s: 100 }, tMs: 1000, speedMs: 10, powerW: 200, cadenceRpm: 90, riding: true, ...over });
const look: Look = { sport: 'bike', outfit: { jersey: 'jersey-corail' }, activity: 'free' };
const say = (l: Look) => JSON.stringify({ type: 'look', ...l });

function two() {
  let now = 0;
  const room = new Room(COL_DES_ERABLES, () => now);
  const a = new FakeConn();
  const b = new FakeConn();
  const sa = room.join({ id: 'u1', name: 'Tom' }, a);
  const sb = room.join({ id: 'u2', name: 'Léa' }, b);
  return { room, a, b, sa, sb, advance: (ms: number) => (now += ms) };
}

describe('Room : l’allure', () => {
  it('annonce la dernière allure au prochain instantané, une seule fois, pas à son auteur', () => {
    const { room, a, b, sa } = two();
    room.receive(sa, say({ ...look, activity: 'idle' }));
    room.receive(sa, say(look));
    expect(b.texts('look')).toEqual([]);
    room.tick();
    room.tick();
    expect(b.texts('look')).toEqual([{ type: 'look', slot: sa, ...look }]);
    expect(a.texts('look')).toEqual([]);
  });

  it('la donne à l’arrivant, la garde avec la connexion et la reprend au réveil', () => {
    const { room, a, sa } = two();
    room.receive(sa, say(look));
    const c = new FakeConn();
    room.join({ id: 'u3', name: 'Zoé' }, c);
    expect(c.texts('welcome')[0].members[0]).toEqual({ slot: sa, name: 'Tom', look });
    expect(a.saved?.look).toEqual(look);

    const woken = new Room(COL_DES_ERABLES);
    woken.restore(a.saved!, a);
    const d = new FakeConn();
    woken.join({ id: 'u4', name: 'Marc' }, d);
    expect(d.texts('welcome')[0].members[0].look).toEqual(look);
  });

  it('la plus grosse allure permise tient dans la pièce jointe (2 Ko)', () => {
    const { room, a, sa } = two();
    const outfit = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`emplacement-${String(i).padStart(4, '0')}`, 'p'.repeat(48)]));
    room.receive(sa, say({ ...look, outfit }));
    expect(a.saved?.look?.outfit).toEqual(outfit);
    expect(JSON.stringify(a.saved).length).toBeLessThan(2048);
  });

  it('dit dans « En ligne » ce que fait chacun ; un coureur à pied ne se rejoint pas', () => {
    const { room, b, sa, sb } = two();
    room.receive(sa, state());
    room.receive(sa, say({ sport: 'run', outfit: {}, activity: 'run' }));
    room.receive(sb, JSON.stringify({ type: 'who' }));
    expect(b.texts('who')[0].riders[0]).toMatchObject({ slot: sa, riding: false, activity: 'run' });
    room.receive(sb, JSON.stringify({ type: 'follow', slot: sa }));
    expect(b.texts('followEnd')).toEqual([{ type: 'followEnd', reason: 'unavailable' }]);
  });

  it('lâche ceux qui le suivaient quand il se met à courir', () => {
    const { room, a, b, sa, sb } = two();
    room.receive(sa, state());
    room.receive(sb, JSON.stringify({ type: 'follow', slot: sa }));
    room.receive(sa, say({ sport: 'run', outfit: {}, activity: 'run' }));
    expect(b.texts('followEnd')).toEqual([{ type: 'followEnd', reason: 'unavailable' }]);
    expect(a.texts('unfollowedBy')).toEqual([{ type: 'unfollowedBy', slot: sb }]);
  });

  it('quand plus personne ne roule, un instantané toutes les 2 s suffit ; un arrêt part tout de suite', () => {
    const { room, b, sa, advance } = two();
    room.receive(sa, state());
    room.tick();
    advance(TICK_MS);
    room.receive(sa, state({ riding: false, speedMs: 0 }));
    room.tick();
    expect(b.snapshots()).toBe(2);
    for (let i = 1; i < PARKED_TICK_MS / TICK_MS; i++) {
      advance(TICK_MS);
      room.tick();
    }
    expect(b.snapshots()).toBe(2);
    advance(TICK_MS);
    room.tick();
    expect(b.snapshots()).toBe(3);
  });
});
