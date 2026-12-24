import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import type { NetPosition } from '../../domain/course/track';
import { PING } from '../../shared/protocol/ping';
import { StateCodec } from './protocol';
import { PING_EVERY_MS, StayVisible } from './stay-visible';
import { IDLE_SEND_EVERY_MS, WorldClient } from './world-client';

const codec = new StateCodec(COL_DES_ERABLES);
const pos: NetPosition = { edgeId: [...COL_DES_ERABLES.edges.keys()][0]!, forward: true, s: 40 };

class ScriptedSocket {
  binaryType: BinaryType = 'arraybuffer';
  readyState = 1;
  onopen = null;
  onclose: ((ev: CloseEvent) => unknown) | null = null;
  onmessage: ((ev: MessageEvent) => unknown) | null = null;
  onerror = null;
  sent: (string | ArrayBuffer)[] = [];
  send(d: string | ArrayBuffer) {
    this.sent.push(d);
  }
  close() {}
  hear(msg: object) {
    this.onmessage?.({ data: JSON.stringify(msg) } as MessageEvent);
  }
  states() {
    return this.sent.filter((d): d is ArrayBuffer => typeof d !== 'string').map((d) => codec.decodeState(d)!);
  }
  pings() {
    return this.sent.filter((d) => d === PING).length;
  }
}

function setup(here: () => NetPosition = () => pos) {
  let now = 0;
  const sockets: ScriptedSocket[] = [];
  let reconnect = () => {};
  const client = new WorldClient(COL_DES_ERABLES, {
    url: 'ws://test',
    now: () => now,
    createSocket: () => {
      const s = new ScriptedSocket();
      sockets.push(s);
      return s;
    },
    setTimer: (fn) => (reconnect = fn),
    clearTimer: () => undefined,
  });
  const visible = new StayVisible(client, here, () => now);
  client.onHeard = () => visible.check();
  client.connect();
  const welcome = () => sockets.at(-1)!.hear({ type: 'welcome', slot: 1, members: [] });
  const later = (ms: number) => {
    now += ms;
    visible.check();
  };
  return { client, welcome, socket: () => sockets.at(-1)!, reconnect: () => reconnect(), later };
}

describe('StayVisible', () => {
  it('avant toute sortie, envoie la place qu’on lui donne, une seule fois', () => {
    const { welcome, socket, later } = setup();
    welcome();
    expect(socket().states()).toMatchObject([{ riding: false, speedMs: 0, pos: { s: 40 } }]);
    later(IDLE_SEND_EVERY_MS * 10);
    expect(socket().states()).toHaveLength(1);
  });

  it('la redit quand elle change, et après une coupure', () => {
    let here = pos;
    const { welcome, socket, reconnect, later } = setup(() => here);
    welcome();
    here = { ...pos, s: 70 };
    later(IDLE_SEND_EVERY_MS);
    expect(socket().states()).toHaveLength(2);
    socket().onclose?.({ code: 1006, reason: '' } as CloseEvent);
    reconnect();
    welcome();
    expect(socket().states()).toMatchObject([{ pos: { s: 70 } }]);
  });

  it('après une sortie coupée sans arrêt, dit une fois sa dernière place, immobile', () => {
    const { client, welcome, socket, later } = setup();
    welcome();
    later(IDLE_SEND_EVERY_MS);
    client.update({ pos: { ...pos, s: 90 }, speedMs: 8, powerW: 200, cadenceRpm: 90, riding: true });
    later(0);
    expect(socket().states()).toHaveLength(2);
    later(IDLE_SEND_EVERY_MS);
    later(IDLE_SEND_EVERY_MS);
    expect(socket().states()).toHaveLength(3);
    expect(socket().states()[2]).toMatchObject({ riding: false, speedMs: 0, powerW: 0, pos: { s: 90 } });
  });

  it('un arrêt déjà envoyé par la sortie n’est pas redit', () => {
    const { client, welcome, socket, later } = setup();
    welcome();
    client.update({ pos: { ...pos, s: 90 }, speedMs: 0, powerW: 0, cadenceRpm: 0, riding: false }, true);
    later(IDLE_SEND_EVERY_MS);
    expect(socket().states()).toHaveLength(2);
  });

  it('sonde la salle toutes les 30 s : le signe de vie qui ne la réveille pas', () => {
    const { welcome, socket, later } = setup();
    welcome();
    expect(socket().pings()).toBe(1);
    later(PING_EVERY_MS - 1);
    expect(socket().pings()).toBe(1);
    later(1);
    expect(socket().pings()).toBe(2);
  });
});
