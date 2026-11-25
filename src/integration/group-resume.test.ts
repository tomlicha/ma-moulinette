import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../domain/course/courses/col-des-erables';
import type { Workout } from '../domain/workout/model';
import { GroupSession } from '../app/group-session';
import { WorldClient } from '../infra/net/world-client';
import { AWAY_GRACE_MS } from '../server/groups';
import { Room } from '../server/room';

const workout: Workout = {
  name: 'Sweet spot',
  steps: [{ kind: 'steady', durationS: 1200, target: { kind: 'ftp', from: 0.9, to: 0.9 } }],
  messages: [],
  warnings: [],
};

/** Prise reliée à la salle comme le fait le Durable Object : une coupure garde la place du coureur. */
class LoopSocket {
  binaryType: BinaryType = 'blob';
  readyState = 1;
  onopen: ((ev: Event) => unknown) | null = null;
  onclose: ((ev: CloseEvent) => unknown) | null = null;
  onmessage: ((ev: MessageEvent) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;
  slot = 0;
  constructor(
    private readonly room: Room,
    user: { id: string; name: string },
  ) {
    queueMicrotask(() => {
      this.slot = room.join(user, {
        send: (data) => {
          // Le numéro est connu dès le message de bienvenue : le client peut répondre avant que `join` ait rendu la main.
          if (typeof data === 'string' && (JSON.parse(data) as { type: string }).type === 'welcome') this.slot = (JSON.parse(data) as { slot: number }).slot;
          this.onmessage?.({ data } as MessageEvent);
        },
        close: (code) => this.onclose?.({ code } as CloseEvent),
      });
    });
  }
  send(data: string | ArrayBuffer) {
    this.room.receive(this.slot, data);
  }
  close() {}
  /** Le réseau tombe : la salle l'apprend, la page aussi. */
  cut() {
    this.room.leave(this.slot, true);
    this.onclose?.({ code: 1006 } as CloseEvent);
  }
}

describe('séance de groupe : une coupure ne fait pas perdre le groupe', () => {
  it('le créateur tombe puis revient : même groupe, même rang, séance toujours à lui', async () => {
    let now = 0;
    const room = new Room(COL_DES_ERABLES, () => now);
    const sockets: LoopSocket[] = [];
    const timers: (() => void)[] = [];
    const client = (id: string, name: string) =>
      new WorldClient(COL_DES_ERABLES, {
        url: 'ws://test',
        now: () => now,
        createSocket: () => {
          const s = new LoopSocket(room, { id, name });
          sockets.push(s);
          return s;
        },
        setTimer: (fn) => timers.push(fn),
      });

    const tomWorld = client('u0', 'Tom');
    const leaWorld = client('u1', 'Léa');
    const tom = new GroupSession({ world: tomWorld, selfSlot: () => tomWorld.slot, now: () => now });
    const lea = new GroupSession({ world: leaWorld, selfSlot: () => leaWorld.slot, now: () => now });
    tomWorld.onGroup = (m) => tom.handle(m);
    leaWorld.onGroup = (m) => lea.handle(m);
    tomWorld.onStatus = (s) => {
      if (s === 'online') tom.worldBack();
      else tom.worldLost(s === 'retrying');
    };
    tomWorld.connect();
    leaWorld.connect();
    await Promise.resolve();

    tom.create(workout, 'col', 300, { ftpW: 310, massKg: 82 });
    lea.join('g1');
    expect(tom.isLeader).toBe(true);
    expect(lea.members().map((m) => m.name)).toEqual(['Tom', 'Léa']);
    const before = tomWorld.slot;

    sockets[0]!.cut(); // le réseau de Tom tombe
    expect(tom.group?.id).toBe('g1'); // il garde son groupe
    expect(lea.group?.members).toHaveLength(2); // et Léa ne le voit pas partir

    now += 20_000;
    timers.shift()!(); // le nouvel essai
    await Promise.resolve();

    expect(tomWorld.status).toBe('online');
    expect(tomWorld.slot).not.toBe(before);
    expect(tom.group?.id).toBe('g1');
    expect(tom.isLeader).toBe(true);
    expect(lea.group?.leader).toBe(tomWorld.slot);
    expect(lea.group?.members.map((m) => m.name)).toEqual(['Tom', 'Léa']);
  });

  it('il ne revient pas à temps : le groupe passe à Léa', async () => {
    let now = 0;
    const room = new Room(COL_DES_ERABLES, () => now);
    const socket = new LoopSocket(room, { id: 'u0', name: 'Tom' });
    const leaSocket = new LoopSocket(room, { id: 'u1', name: 'Léa' });
    await Promise.resolve();
    socket.send(JSON.stringify({ type: 'groupCreate', workout, courseId: 'col', startInS: 300, ftpW: 250, massKg: 75 }));
    leaSocket.send(JSON.stringify({ type: 'groupJoin', id: 'g1' }));
    socket.cut();
    now += AWAY_GRACE_MS + 1;
    leaSocket.send(JSON.stringify({ type: 'who' }));
    expect(room.size).toBe(1);
  });
});
