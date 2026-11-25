import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../domain/course/courses/col-des-erables';
import type { Workout } from '../domain/workout/model';
import { StateCodec, type RiderState } from '../infra/net/protocol';
import { Room, type Connection } from './room';

const codec = new StateCodec(COL_DES_ERABLES);
const edge0 = [...COL_DES_ERABLES.edges.keys()][0]!;
const riding = (over: Partial<RiderState> = {}): RiderState => ({ pos: { edgeId: edge0, forward: true, s: 100 }, tMs: 1000, speedMs: 10, powerW: 200, cadenceRpm: 90, riding: true, ...over });

const workout: Workout = {
  name: 'Sweet spot',
  steps: [{ kind: 'steady', durationS: 1200, target: { kind: 'ftp', from: 0.9, to: 0.9 } }],
  messages: [],
  warnings: [],
};

/** Une WebSocket Cloudflare dont le navigateur est parti (iPhone verrouillé) : `send` lève, et la salle ne le sait pas encore. */
class Conn implements Connection {
  dead = false;
  got: string[] = [];
  send(d: string | ArrayBuffer) {
    if (this.dead) throw new TypeError("Can't call WebSocket send() after close().");
    if (typeof d === 'string') this.got.push(d);
  }
  close() {}
}

function setup() {
  let t = 1_000_000;
  const room = new Room(COL_DES_ERABLES, () => t);
  const tom = new Conn();
  const iphone = new Conn();
  const third = new Conn();
  const slotTom = room.join({ id: 'u0', name: 'Tom' }, tom);
  const slotPhone = room.join({ id: 'u1', name: 'Marc-André' }, iphone);
  const slotThird = room.join({ id: 'u2', name: 'Zoé' }, third);
  const say = (slot: number, msg: object) => room.receive(slot, JSON.stringify(msg));
  say(slotTom, { type: 'groupCreate', workout, courseId: 'col', startInS: 120, ftpW: 250, massKg: 72 });
  say(slotPhone, { type: 'groupJoin', id: 'g1' });
  return { room, tom, iphone, third, slotTom, slotPhone, slotThird, say, advance: (ms: number) => (t += ms) };
}

describe('Room : une socket morte que la salle ne connaît pas encore ne doit rien casser chez les autres', () => {
  it('un autre coureur qui rejoint le groupe', () => {
    const { iphone, say, slotThird } = setup();
    iphone.dead = true;
    expect(() => say(slotThird, { type: 'groupJoin', id: 'g1' })).not.toThrow();
  });

  it('le créateur qui choisit une route pour le groupe', () => {
    const { iphone, say, slotTom } = setup();
    iphone.dead = true;
    expect(() => say(slotTom, { type: 'groupRoute', leg: 0, index: 0 })).not.toThrow();
  });

  it('le créateur qui quitte son groupe', () => {
    const { iphone, say, slotTom } = setup();
    iphone.dead = true;
    expect(() => say(slotTom, { type: 'groupLeave' })).not.toThrow();
  });

  it('un coureur qui suit celui dont la socket est morte', () => {
    const { iphone, say, slotTom, slotPhone, room, slotThird } = setup();
    room.receive(slotTom, codec.encodeState(riding()));
    say(slotPhone, { type: 'who' });
    iphone.dead = true;
    expect(() => say(slotThird, { type: 'follow', slot: slotPhone })).not.toThrow();
  });

  it('la minuterie, quand le groupe expire', () => {
    const { room, iphone, advance, slotTom } = setup();
    room.receive(slotTom, codec.encodeState(riding()));
    iphone.dead = true;
    advance(2 * 3600_000);
    expect(() => room.tick()).not.toThrow();
  });
});
