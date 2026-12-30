import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { DEFAULT_LOOK, type Look } from '../../domain/progress/wardrobe/look';
import { MSG_SNAPSHOT, StateCodec, STATE_BYTES } from './protocol';
import { WorldClient } from './world-client';

const codec = new StateCodec(COL_DES_ERABLES);
const edge0 = [...COL_DES_ERABLES.edges.keys()][0]!;
const look: Look = { sport: 'bike', outfit: { jersey: 'jersey-corail' }, activity: 'free' };
const pos = { edgeId: edge0, forward: true, s: 40 };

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
  snapshot(slot: number, riding = true) {
    const body = StateCodec.bodyOf(codec.encodeState({ pos, tMs: 0, speedMs: riding ? 5 : 0, powerW: 100, cadenceRpm: 80, riding }));
    const buf = new Uint8Array(2 + 2 + STATE_BYTES - 1);
    buf[0] = MSG_SNAPSHOT;
    buf[1] = 1;
    new DataView(buf.buffer).setUint16(2, slot, true);
    buf.set(new Uint8Array(body), 4);
    this.onmessage?.({ data: buf.buffer } as MessageEvent);
  }
  looks() {
    return this.sent.filter((d): d is string => typeof d === 'string' && d !== 'ping').map((d) => JSON.parse(d)).filter((m) => m.type === 'look');
  }
  states() {
    return this.sent.filter((d): d is ArrayBuffer => typeof d !== 'string').map((d) => codec.decodeState(d)!);
  }
}

function setup() {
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
  client.connect();
  const welcome = (members: object[] = []) => sockets.at(-1)!.hear({ type: 'welcome', slot: 1, members });
  return { client, sockets, welcome, socket: () => sockets.at(-1)!, reconnect: () => reconnect(), advance: (ms: number) => (now += ms) };
}

describe('WorldClient : l’allure des autres', () => {
  it('suit welcome, look et leave ; une allure mal formée est ignorée', () => {
    const { client, welcome, socket } = setup();
    welcome([{ slot: 2, name: 'Léa', look }]);
    expect(client.lookOf(2)).toEqual(look);
    socket().hear({ type: 'look', slot: 2, ...look, activity: 'workout' });
    expect(client.lookOf(2).activity).toBe('workout');
    socket().hear({ type: 'look', slot: 2, ...look, sport: 'swim' });
    expect(client.lookOf(2).activity).toBe('workout');
    socket().hear({ type: 'leave', slot: 2 });
    expect(client.lookOf(2)).toEqual(DEFAULT_LOOK);
  });

  it('les donne avec les coureurs, la couleur du maillot avec', () => {
    const { client, welcome, socket } = setup();
    client.jerseyColorOf = (outfit) => (outfit.jersey ? 0xff6b5a : undefined);
    welcome([{ slot: 2, name: 'Léa', look }]);
    socket().snapshot(2);
    expect(client.riders()[0]).toMatchObject({ slot: 2, sport: 'bike', outfit: look.outfit, activity: 'free', jerseyColor: 0xff6b5a });
  });

  it('envoie la mienne quand elle change, et la renvoie après une coupure', () => {
    const { client, welcome, socket, reconnect } = setup();
    welcome();
    expect(socket().looks()).toEqual([]);
    client.setLook(look);
    client.setLook({ ...look });
    expect(socket().looks()).toEqual([{ type: 'look', ...look }]);
    socket().onclose?.({ code: 1006, reason: '' } as CloseEvent);
    reconnect();
    welcome();
    expect(socket().looks()).toEqual([{ type: 'look', ...look }]);
  });
});

describe('WorldClient : les maillots', () => {
  it('passe à la composition ce qu’il ne lit pas, et montre l’allure qu’elle habille', () => {
    const { client, welcome, socket } = setup();
    const others: unknown[] = [];
    client.onOther = (msg) => others.push(msg);
    const heard = client.lookOf;
    client.lookOf = (slot) => (slot === 2 ? { ...heard(slot), outfit: { jersey: 'jersey-blanc' } } : heard(slot));
    welcome([{ slot: 2, name: 'Léa', look }]);
    socket().hear({ type: 'jerseys', slots: { 2: 'polka' } });
    expect(others).toEqual([{ type: 'jerseys', slots: { 2: 'polka' } }]);
    socket().snapshot(2);
    expect(client.lookOf(2).outfit).toEqual({ jersey: 'jersey-blanc' });
    expect(client.riders()[0]!.outfit).toEqual({ jersey: 'jersey-blanc' });
  });
});

describe('WorldClient : ceux qui sont à l’arrêt', () => {
  it('garde un coureur arrêté dont la salle ne dit plus rien, oublie celui qui roulait', () => {
    const { client, welcome, socket, advance } = setup();
    welcome([{ slot: 2, name: 'Léa' }, { slot: 3, name: 'Marc' }]);
    socket().snapshot(2, false);
    socket().snapshot(3);
    advance(60_000);
    expect(client.riders().map((r) => r.name)).toEqual(['Léa']);
    socket().hear({ type: 'leave', slot: 2 });
    expect(client.riders()).toEqual([]);
  });
});

describe('WorldClient : la distance de la balade', () => {
  it('la dit à la salle', () => {
    const { client, sockets } = setup();
    sockets.at(-1)!.hear({ type: 'welcome', slot: 1, members: [] });
    client.sayDistance(420, true);
    const said = sockets.at(-1)?.sent.filter((d): d is string => typeof d === 'string' && d !== 'ping').map((d) => JSON.parse(d));
    expect(said).toContainEqual({ type: 'groupDistance', distanceM: 420, pedalling: true });
  });
});
