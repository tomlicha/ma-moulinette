import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../domain/course/courses/col-des-erables';
import type { Workout } from '../domain/workout/model';
import { parseClientMessage } from '../infra/net/group-protocol';
import type { RoomEvent, RoomEventResult } from './events';
import { Room, type Connection } from './room';

class FakeConn implements Connection {
  sent: (string | ArrayBuffer)[] = [];
  send(d: string | ArrayBuffer) {
    this.sent.push(d);
  }
  close() {}
  // Les messages sont inspectés au champ près.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  texts = () => this.sent.filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d) as Record<string, any>);
  last = (type: string) => this.texts().filter((t) => t.type === type).at(-1);
}

const workout: Workout = { name: 'Sweet spot', steps: [{ kind: 'steady', durationS: 3600, target: { kind: 'ftp', from: 0.9, to: 0.9 } }], messages: [], warnings: [] };
const T0 = 2_000_000;
const event: RoomEvent = { id: 'ev1', name: 'Tom', creatorId: 'u0', workout, courseId: 'col', t0: T0, ftpW: 250, massKg: 80 };

function setup(answer: (userId: string) => RoomEventResult = () => ({ ok: true, event })) {
  let t = T0 - 5 * 60_000;
  const reads: string[] = [];
  const work: Promise<void>[] = [];
  const room = new Room(COL_DES_ERABLES, () => t, {
    defer: (w) => work.push(w),
    events: async (id, userId) => {
      reads.push(`${id}:${userId}`);
      return answer(userId);
    },
  });
  const names = ['Tom', 'Léa', 'Zoé'];
  const conns = names.map(() => new FakeConn());
  const slots = names.map((n, i) => room.join({ id: `u${i}`, name: n }, conns[i]!));
  const send = async (i: number, msg: object) => {
    room.receive(slots[i]!, JSON.stringify(msg));
    await Promise.all(work);
  };
  const open = (i: number) => send(i, { type: 'groupOpen', eventId: 'ev1' });
  const state = (i: number) => conns[i]!.last('groupState')?.group;
  return { room, conns, slots, send, open, state, reads, at: (x: number) => (t = x) };
}

describe('Room : la salle d’un rendez-vous', () => {
  it('lit la séance, l’heure et l’allure en base, et ouvre un seul groupe, même à deux au même instant', async () => {
    const { open, state, reads } = setup();
    await Promise.all([open(1), open(2)]);
    expect(reads).toEqual(['ev1:u1', 'ev1:u2']);
    expect(state(1)).toMatchObject({ name: 'Séance de Tom', eventId: 'ev1', t0: T0, ftpW: 250, massKg: 80, courseId: 'col' });
    expect(state(2)!.id).toBe(state(1)!.id);
  });

  it('le premier arrivé mène ; le créateur reprend la main avant le départ, pas après', async () => {
    const early = setup();
    await early.open(1);
    expect(early.state(1)!.leader).toBe(early.slots[1]);
    await early.open(0);
    expect(early.state(0)!.leader).toBe(early.slots[0]);
    expect(early.conns[1]!.last('groupMembers')).toMatchObject({ leader: early.slots[0] });

    const late = setup();
    await late.open(1);
    late.at(T0 + 1);
    await late.open(0);
    expect(late.state(0)!.leader).toBe(late.slots[1]);
  });

  it('pas de « Partir maintenant » ni d’invitation : des inscrits comptent sur l’heure', async () => {
    const { open, send, conns } = setup();
    await send(1, { type: 'friends', ids: ['u0'] });
    await open(0);
    await send(0, { type: 'groupStartNow' });
    expect(conns[0]!.last('groupTime')).toBeUndefined();
    expect(conns[1]!.last('groupInvite')).toBeUndefined();
  });

  it('dit pourquoi elle reste fermée, sans toucher au groupe où l’on est', async () => {
    const { open, conns, state } = setup(() => ({ ok: false, reason: 'early' }));
    await open(1);
    expect(conns[1]!.last('groupClosed')).toEqual({ type: 'groupClosed', id: 'none', reason: 'early' });
    expect(state(1)).toBeUndefined();
  });

  it('un rendez-vous entre amis reste hors de la liste des autres, et leur est refusé', async () => {
    const { open, send, conns, state } = setup(() => ({ ok: true, event: { ...event, allowed: ['u0', 'u1'] } }));
    await open(0);
    const id = state(0)!.id as string;
    await send(2, { type: 'who' });
    expect(conns[2]!.last('who')!.groups).toEqual([]);
    await send(1, { type: 'who' });
    expect(conns[1]!.last('who')!.groups).toHaveLength(1);
    await send(2, { type: 'groupJoin', id });
    expect(conns[2]!.last('groupClosed')).toEqual({ type: 'groupClosed', id, reason: 'unknown' });
  });

  it('parti pendant la lecture : aucun groupe fantôme', async () => {
    const { room, slots, open, send, conns } = setup();
    const pending = open(1);
    room.leave(slots[1]!);
    await pending;
    await send(2, { type: 'who' });
    expect(conns[2]!.last('who')!.groups).toEqual([]);
  });

  it('annulé alors que la salle est ouverte : ceux qui attendent l’apprennent', async () => {
    let cancelled = false;
    const { open, send, conns, state } = setup(() => (cancelled ? { ok: false, reason: 'cancelled' } : { ok: true, event }));
    await open(1);
    const id = state(1)!.id as string;
    await send(0, { type: 'eventCancelled', eventId: 'ev1' });
    expect(conns[1]!.last('groupClosed')).toBeUndefined(); // la base dit qu'il tient toujours
    cancelled = true;
    await send(0, { type: 'eventCancelled', eventId: 'ev1' });
    expect(conns[1]!.last('groupClosed')).toEqual({ type: 'groupClosed', id, reason: 'cancelled' });
  });

  it('sans base, ou base en panne : la salle répond « introuvable »', async () => {
    const work: Promise<void>[] = [];
    const room = new Room(COL_DES_ERABLES, () => T0, { events: () => Promise.reject(new Error('D1')), defer: (w) => work.push(w) });
    const conn = new FakeConn();
    const slot = room.join({ id: 'u1', name: 'Léa' }, conn);
    room.receive(slot, JSON.stringify({ type: 'groupOpen', eventId: 'ev1' }));
    await Promise.all(work);
    expect(conn.last('groupClosed')).toMatchObject({ reason: 'unknown' });
  });
});

describe('protocole : les rendez-vous', () => {
  it('n’accepte qu’un identifiant sain', () => {
    expect(parseClientMessage('{"type":"groupOpen","eventId":"a1-b2"}')).toEqual({ type: 'groupOpen', eventId: 'a1-b2' });
    expect(parseClientMessage('{"type":"groupOpen","eventId":"x y"}')).toBeUndefined();
    expect(parseClientMessage('{"type":"eventCancelled"}')).toBeUndefined();
  });
});
