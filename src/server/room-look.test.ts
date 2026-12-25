import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../domain/course/courses/col-des-erables';
import type { Look } from '../domain/progress/wardrobe/look';
import { StateCodec, type RiderState } from '../infra/net/protocol';
import { CLOSE_SILENT } from '../shared/protocol/close-codes';
import { Room, SILENT_MS, STATE_TTL_MS, TICK_MS, type Connection, type Member } from './room';

const codec = new StateCodec(COL_DES_ERABLES);
const edge0 = [...COL_DES_ERABLES.edges.keys()][0]!;

class FakeConn implements Connection {
  sent: (string | ArrayBuffer)[] = [];
  saved?: Member;
  closed?: number;
  /** Le dernier signe de vie que l'hôte a vu (la réponse automatique au « ping »). */
  heard?: number;
  send(d: string | ArrayBuffer) {
    this.sent.push(d);
  }
  close(code: number) {
    this.closed = code;
  }
  heardAt() {
    return this.heard;
  }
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
});

describe('Room : à l’arrêt, la salle peut s’endormir', () => {
  const parked = (s = 100) => state({ riding: false, speedMs: 0, pos: { edgeId: edge0, forward: true, s } });
  const places = (c: FakeConn) =>
    c.sent.filter((d): d is ArrayBuffer => typeof d !== 'string').flatMap((d) => codec.decodeSnapshot(d)!).map((e) => [e.slot, e.state.riding, e.state.pos.s]);

  it('dit un arrêt une seule fois, puis plus rien : la salle n’est plus active', () => {
    const { room, b, sa, advance } = two();
    room.receive(sa, parked());
    expect(room.active).toBe(false);
    for (let i = 0; i < 40; i++) {
      room.tick();
      advance(TICK_MS);
    }
    expect(places(b)).toEqual([[sa, false, 100]]);
  });

  it('un arrêt tombé juste après un état en route passe quand même', () => {
    const { room, b, sa, advance } = two();
    room.receive(sa, state());
    advance(10);
    room.receive(sa, parked(120));
    room.tick();
    expect(places(b)).toEqual([[sa, false, 120]]);
    expect(room.active).toBe(false);
  });

  it('garde sa place au-delà du délai d’oubli, la donne à l’arrivant et la retrouve au réveil', () => {
    const { room, a, sa, advance } = two();
    room.receive(sa, parked());
    advance(STATE_TTL_MS * 100);
    const c = new FakeConn();
    room.join({ id: 'u3', name: 'Zoé' }, c);
    expect(places(c)).toEqual([[sa, false, 100]]);

    const woken = new Room(COL_DES_ERABLES);
    woken.restore(a.saved!, a);
    const d = new FakeConn();
    woken.join({ id: 'u4', name: 'Marc' }, d);
    expect(places(d)).toEqual([[sa, false, 100]]);
  });

  it('un départ est dit à tous, et la place à l’arrêt n’est plus gardée', () => {
    const { room, a, b, sa, advance } = two();
    room.receive(sa, parked());
    room.tick();
    advance(TICK_MS);
    room.receive(sa, state({ pos: { edgeId: edge0, forward: true, s: 101 } }));
    room.tick();
    expect(places(b).at(-1)).toEqual([sa, true, 101]);
    expect(a.saved?.parked).toBeUndefined();
  });

  it('retire un coureur à l’arrêt qui ne donne plus signe de vie, pas les autres', () => {
    const { room, a, b, sa, advance } = two();
    a.heard = 0;
    room.receive(sa, parked());
    advance(SILENT_MS + 1);
    const c = new FakeConn();
    room.join({ id: 'u3', name: 'Zoé' }, c);
    expect(a.closed).toBe(CLOSE_SILENT);
    expect(b.closed).toBeUndefined(); // jamais sondé : on ne sait rien de lui, on le garde
    expect(b.texts('leave')).toEqual([{ type: 'leave', slot: sa }]);
    expect(c.texts('welcome')[0].members.map((m: { name: string }) => m.name)).toEqual(['Léa', 'Zoé']);
  });
});
