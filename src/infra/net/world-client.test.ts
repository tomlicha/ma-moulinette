import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { DEFAULT_LOOK, type Look } from '../../domain/progress/wardrobe/saved';
import { StateCodec } from './protocol';
import { WorldClient } from './world-client';

class ScriptedSocket {
  binaryType: BinaryType = 'arraybuffer';
  readyState = 1;
  onopen: ((ev: Event) => unknown) | null = null;
  onclose: ((ev: CloseEvent) => unknown) | null = null;
  onmessage: ((ev: MessageEvent) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;
  readonly sent: (string | ArrayBuffer)[] = [];
  send(data: string | ArrayBuffer) {
    this.sent.push(data);
  }
  close() {}
  hear(msg: object) {
    this.onmessage?.({ data: JSON.stringify(msg) } as MessageEvent);
  }
  drop(code: number) {
    this.onclose?.({ code, reason: '' } as CloseEvent);
  }
  /** Les annonces d'allure envoyées à la salle. */
  get looks() {
    return this.sent.filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d)).filter((m) => m.type === 'look');
  }
}

function setup() {
  const sockets: ScriptedSocket[] = [];
  let retry: (() => void) | undefined;
  const client = new WorldClient(COL_DES_ERABLES, {
    url: 'ws://test',
    now: () => 0,
    createSocket: () => {
      const s = new ScriptedSocket();
      sockets.push(s);
      return s;
    },
    setTimer: (fn) => (retry = fn),
    clearTimer: () => undefined,
  });
  let changes = 0;
  client.onLook = () => changes++;
  client.connect();
  const welcome = (members: object[] = [], socket = sockets.at(-1)!) => socket.hear({ type: 'welcome', slot: 1, members });
  return { client, sockets, welcome, retry: () => retry!(), changes: () => changes };
}

const course: Look = { sport: 'run', outfit: { maillot: 'maillot-pois' } };
const velo: Look = { sport: 'bike', outfit: { cadre: 'cadre-or' } };

describe('WorldClient : l’allure des autres', () => {
  it('welcome et look remplissent lookOf ; leave l’efface ; un look mal formé est ignoré', () => {
    const { client, sockets, welcome, changes } = setup();
    welcome([
      { slot: 2, name: 'Léa', look: course },
      { slot: 3, name: 'Marc' },
      { slot: 4, name: 'Tom', look: { sport: 'ski', outfit: {} } },
    ]);
    expect(client.lookOf(2)).toEqual(course);
    expect(client.lookOf(3)).toEqual(DEFAULT_LOOK);
    expect(client.lookOf(4)).toEqual(DEFAULT_LOOK);
    expect(changes()).toBe(1);

    sockets[0]!.hear({ type: 'look', slot: 3, ...velo });
    expect(client.lookOf(3)).toEqual(velo);
    expect(changes()).toBe(2);

    sockets[0]!.hear({ type: 'look', slot: 3, sport: 'run', outfit: { maillot: 'Pas Une Pièce' } });
    sockets[0]!.hear({ type: 'look', slot: 3, sport: 'run' });
    sockets[0]!.hear({ type: 'look', ...course });
    expect(client.lookOf(3)).toEqual(velo);
    expect(changes()).toBe(2);

    sockets[0]!.hear({ type: 'leave', slot: 2 });
    expect(client.lookOf(2)).toEqual(DEFAULT_LOOK);
    expect(changes()).toBe(3);
  });

  it('la connexion perdue oublie les allures et le dit', () => {
    const { client, sockets, welcome, changes } = setup();
    welcome([{ slot: 2, name: 'Léa', look: course }]);
    sockets[0]!.drop(1006);
    expect(client.lookOf(2)).toEqual(DEFAULT_LOOK);
    expect(changes()).toBe(2);
  });

  it('setLook n’envoie que s’il change', () => {
    const { client, sockets, welcome } = setup();
    welcome();
    client.setLook({ sport: 'bike', outfit: {} });
    expect(sockets[0]!.looks).toEqual([]);
    client.setLook(course);
    client.setLook({ sport: 'run', outfit: { ...course.outfit } });
    expect(sockets[0]!.looks).toEqual([{ type: 'look', ...course }]);
    client.setLook(DEFAULT_LOOK);
    expect(sockets[0]!.looks).toEqual([
      { type: 'look', ...course },
      { type: 'look', ...DEFAULT_LOOK },
    ]);
  });

  it('l’allure est renvoyée après une reconnexion', () => {
    const { client, sockets, welcome, retry } = setup();
    client.setLook(course); // avant la connexion : part au `welcome`
    welcome();
    expect(sockets[0]!.looks).toEqual([{ type: 'look', ...course }]);
    sockets[0]!.drop(1006);
    retry();
    welcome();
    expect(sockets[1]!.looks).toEqual([{ type: 'look', ...course }]);
  });

  it('l’allure par défaut n’est pas envoyée à la connexion', () => {
    const { sockets, welcome } = setup();
    welcome();
    expect(sockets[0]!.looks).toEqual([]);
  });

  it('riders() porte sport, outfit et jerseyColor', () => {
    const { client, sockets, welcome } = setup();
    welcome([
      { slot: 2, name: 'Léa', look: course },
      { slot: 3, name: 'Marc' },
    ]);
    const codec = new StateCodec(COL_DES_ERABLES);
    const edgeId = [...COL_DES_ERABLES.edges.keys()][0]!;
    const state = { pos: { edgeId, forward: true, s: 40 }, tMs: 1000, speedMs: 3, powerW: 0, cadenceRpm: 80, riding: true };
    sockets[0]!.onmessage?.({ data: codec.encodeSnapshot([{ slot: 2, state }, { slot: 3, state }]) } as MessageEvent);

    expect(client.riders().map((r) => [r.sport, r.outfit, r.jerseyColor])).toEqual([
      ['run', course.outfit, undefined],
      ['bike', {}, undefined],
    ]);
    client.jerseyColorOf = (outfit) => (outfit.maillot === 'maillot-pois' ? 0xff0000 : undefined);
    expect(client.riders().map((r) => r.jerseyColor)).toEqual([0xff0000, undefined]);
  });
});
