import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { CLOSE_REPLACED } from '../../shared/protocol/close-codes';
import { StateCodec } from './protocol';
import { closeLine, WorldClient, type WorldCloseInfo } from './world-client';

class ScriptedSocket {
  binaryType: BinaryType = 'arraybuffer';
  readyState = 1;
  onopen: ((ev: Event) => unknown) | null = null;
  onclose: ((ev: CloseEvent) => unknown) | null = null;
  onmessage: ((ev: MessageEvent) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;
  send() {}
  close() {}
  hear(msg: object) {
    this.onmessage?.({ data: JSON.stringify(msg) } as MessageEvent);
  }
  drop(code: number, reason = '') {
    this.onclose?.({ code, reason } as CloseEvent);
  }
}

function setup() {
  let now = 0;
  const sockets: ScriptedSocket[] = [];
  const client = new WorldClient(COL_DES_ERABLES, {
    url: 'ws://test',
    now: () => now,
    createSocket: () => {
      const s = new ScriptedSocket();
      sockets.push(s);
      return s;
    },
    setTimer: () => 0,
    clearTimer: () => undefined,
  });
  const closed: WorldCloseInfo[] = [];
  client.onClosed = (i) => closed.push(i);
  client.connect();
  return { client, sockets, closed, advance: (ms: number) => (now += ms) };
}

describe('WorldClient : ce que l’on sait d’une connexion qui tombe', () => {
  it('donne le code, le temps en ligne, le silence et le délai du nouvel essai', () => {
    const { client, sockets, closed, advance } = setup();
    sockets[0]!.hear({ type: 'welcome', slot: 1, members: [] });
    advance(90_000);
    sockets[0]!.hear({ type: 'join', slot: 2, name: 'Marc' });
    advance(61_000);
    sockets[0]!.drop(1006);

    expect(closed).toEqual([{ code: 1006, reason: '', onlineS: 151, silentS: 61, retryInS: 1 }]);
    expect(client.status).toBe('retrying');
    expect(client.diagnostics()).toMatchObject({ status: 'retrying', attempt: 1, lastClose: { code: 1006, reason: '' } });
  });

  it('dit « jamais en ligne » quand la salle n’a jamais répondu', () => {
    const { sockets, closed } = setup();
    sockets[0]!.drop(1006);
    expect(closed[0]).toMatchObject({ onlineS: undefined, silentS: undefined, retryInS: 1 });
  });

  it('une fermeture voulue par la salle n’annonce pas de nouvel essai', () => {
    const { client, sockets, closed } = setup();
    sockets[0]!.hear({ type: 'welcome', slot: 1, members: [] });
    sockets[0]!.drop(CLOSE_REPLACED, 'connecté ailleurs');
    expect(closed[0]).toMatchObject({ code: CLOSE_REPLACED, reason: 'connecté ailleurs', retryInS: undefined });
    expect(client.status).toBe('replaced');
  });

  it('ne dit rien quand c’est la page qui se déconnecte', () => {
    const { client, sockets, closed } = setup();
    sockets[0]!.hear({ type: 'welcome', slot: 1, members: [] });
    client.disconnect();
    sockets[0]!.drop(1000, 'fin');
    expect(closed).toEqual([]);
  });
});

describe('WorldClient.positionOf', () => {
  it('rend la dernière position reçue d’un coureur, rien pour un inconnu', () => {
    const { client, sockets } = setup();
    sockets[0]!.hear({ type: 'welcome', slot: 1, members: [{ slot: 7, name: 'Léa' }] });
    const codec = new StateCodec(COL_DES_ERABLES);
    const edge = [...COL_DES_ERABLES.edges.keys()][0]!;
    const at = (s: number) => ({ pos: { edgeId: edge, forward: true, s }, tMs: 1000, speedMs: 8, powerW: 200, cadenceRpm: 90, riding: true });
    sockets[0]!.onmessage?.({ data: codec.encodeSnapshot([{ slot: 7, state: at(40) }]) } as MessageEvent);
    sockets[0]!.onmessage?.({ data: codec.encodeSnapshot([{ slot: 7, state: at(55) }]) } as MessageEvent);
    expect(client.positionOf(7)).toMatchObject({ edgeId: edge, forward: true });
    expect(client.positionOf(7)!.s).toBeCloseTo(55, 0);
    expect(client.positionOf(8)).toBeUndefined();
  });
});

describe('closeLine : la ligne de journal d’une fermeture', () => {
  const lost: WorldCloseInfo = { code: 1006, reason: '', onlineS: 179, silentS: 12, retryInS: 1 };

  it('coupure page visible : une erreur, qui fait partir le rapport', () => {
    expect(closeLine(lost, 'visible')).toEqual(['multijoueur : connexion perdue (code 1006 -, en ligne 179 s, muette 12 s, page visible)', 'error']);
  });

  it('coupure page masquée (veille, autre onglet) : attendue, simple information', () => {
    expect(closeLine(lost, 'hidden')[1]).toBe('info');
  });

  it('fermeture voulue par la salle : simple information, même page visible', () => {
    expect(closeLine({ code: 4001, reason: 'remplacé', onlineS: undefined, silentS: undefined, retryInS: undefined }, 'visible')).toEqual([
      'multijoueur : fermée par la salle (code 4001 remplacé, en ligne - s, muette - s, page visible)',
      'info',
    ]);
  });
});
