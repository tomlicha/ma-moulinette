import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../domain/course/courses/col-des-erables';
import type { JerseyKind } from '../domain/segments/jerseys';
import { JERSEY_MIN_MS, JERSEY_REFRESH_MS, Room, type Connection, type Member } from './room';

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
  jerseys(): Record<string, JerseyKind>[] {
    return this.sent.flatMap((d) => (typeof d === 'string' ? [JSON.parse(d)] : [])).filter((m) => m.type === 'jerseys').map((m) => m.slots);
  }
}

const flush = () => new Promise((r) => setTimeout(r));
const changed = JSON.stringify({ type: 'jerseysChanged' });

function room(holders: [string, JerseyKind][] = []) {
  let now = 0;
  let reads = 0;
  const held = new Map(holders);
  const r = new Room(COL_DES_ERABLES, () => now, {
    jerseys: async () => {
      reads++;
      return new Map(held);
    },
  });
  const join = (id: string) => {
    const conn = new FakeConn();
    return { conn, slot: r.join({ id, name: id }, conn) };
  };
  return { r, held, join, reads: () => reads, advance: (ms: number) => (now += ms) };
}

describe('Room : les maillots', () => {
  it('dit à un arrivant qui porte quoi, par numéro', async () => {
    const t = room([['ana', 'polka'], ['ben', 'green']]);
    const a = t.join('ana');
    await flush();
    t.advance(JERSEY_MIN_MS);
    const c = t.join('cleo');
    await flush();
    expect(a.conn.jerseys().at(-1)).toEqual({ [a.slot]: 'polka' });
    expect(c.conn.jerseys().at(-1)).toEqual({ [a.slot]: 'polka' });
    const b = t.join('ben');
    await flush();
    expect(c.conn.jerseys().at(-1)).toEqual({ [a.slot]: 'polka', [b.slot]: 'green' });
  });

  it('un porteur qui part emporte son maillot', async () => {
    const t = room([['ana', 'polka']]);
    const b = t.join('ben');
    const a = t.join('ana');
    await flush();
    t.r.leave(a.slot);
    expect(b.conn.jerseys().at(-1)).toEqual({});
  });

  it('ne diffuse que les changements', async () => {
    const t = room();
    const a = t.join('ana');
    await flush();
    const before = a.conn.jerseys().length;
    t.held.set('ana', 'green');
    t.advance(JERSEY_MIN_MS);
    t.r.receive(a.slot, changed);
    await flush();
    t.advance(JERSEY_REFRESH_MS);
    t.r.tick();
    await flush();
    const after = a.conn.jerseys().slice(before);
    // La réponse à sa demande (la carte d'avant la relecture), puis le changement, une seule fois.
    expect(after).toEqual([{}, { [a.slot]: 'green' }]);
  });

  it('relit au plus toutes les 5 s, et d’elle-même toutes les 60 s', async () => {
    const t = room();
    const a = t.join('ana');
    await flush();
    expect(t.reads()).toBe(1);
    t.r.receive(a.slot, changed);
    await flush();
    expect(t.reads()).toBe(1);
    t.advance(JERSEY_MIN_MS);
    t.r.tick(); // la demande venue trop tôt est honorée
    await flush();
    expect(t.reads()).toBe(2);
    t.advance(JERSEY_REFRESH_MS - 1);
    t.r.tick();
    await flush();
    expect(t.reads()).toBe(2);
    t.advance(1);
    t.r.tick();
    await flush();
    expect(t.reads()).toBe(3);
  });

  it('après une mise en veille, redit même qu’il n’y en a plus', async () => {
    const t = room();
    const conn = new FakeConn();
    t.r.restore({ slot: 3, userId: 'ana', name: 'Ana' }, conn);
    t.r.tick();
    await flush();
    expect(conn.jerseys()).toEqual([{}]);
  });

  it('une lecture qui échoue garde les maillots connus', async () => {
    let fail = false;
    let now = 0;
    const r = new Room(COL_DES_ERABLES, () => now, {
      jerseys: async () => {
        if (fail) throw new Error('base indisponible');
        return new Map([['ana', 'polka' as const]]);
      },
    });
    const conn = new FakeConn();
    const slot = r.join({ id: 'ana', name: 'ana' }, conn);
    await flush();
    fail = true;
    now += JERSEY_REFRESH_MS;
    r.tick();
    await flush();
    expect(conn.jerseys().at(-1)).toEqual({ [slot]: 'polka' });
  });

  it('au réveil, ne dit rien de ce qu’elle n’a pas encore relu : un départ relit d’abord', async () => {
    const t = room([['ana', 'polka']]);
    const ana = new FakeConn();
    const ben = new FakeConn();
    const cleo = new FakeConn();
    t.r.restore({ slot: 1, userId: 'ana', name: 'Ana' }, ana);
    t.r.restore({ slot: 2, userId: 'ben', name: 'Ben' }, ben);
    t.r.restore({ slot: 3, userId: 'cleo', name: 'Cléo' }, cleo);
    t.r.leave(3);
    expect(ben.jerseys()).toEqual([]);
    await flush();
    expect(t.reads()).toBe(1);
    expect(ben.jerseys()).toEqual([{ 1: 'polka' }]);
  });

  it('au réveil, une base qui échoue ne retire aucun maillot', async () => {
    const r = new Room(COL_DES_ERABLES, () => 0, {
      jerseys: async () => {
        throw new Error('base indisponible');
      },
    });
    const ana = new FakeConn();
    r.restore({ slot: 1, userId: 'ana', name: 'Ana' }, ana);
    const ben = new FakeConn();
    r.join({ id: 'ben', name: 'Ben' }, ben);
    await flush();
    expect([ana.jerseys(), ben.jerseys()]).toEqual([[], []]);
  });

  it('sans base, aucun message', async () => {
    const r = new Room(COL_DES_ERABLES);
    const conn = new FakeConn();
    const slot = r.join({ id: 'ana', name: 'ana' }, conn);
    r.receive(slot, changed);
    r.tick();
    await flush();
    expect(conn.jerseys()).toEqual([]);
    expect(r.rejected).toBe(0);
  });
});

describe('Room : l’allure reçue ne porte pas de maillot de record', () => {
  it('la clé est retirée avant d’être redite', () => {
    const r = new Room(COL_DES_ERABLES);
    const a = new FakeConn();
    const b = new FakeConn();
    const sa = r.join({ id: 'u1', name: 'Tom' }, a);
    r.join({ id: 'u2', name: 'Léa' }, b);
    r.receive(sa, JSON.stringify({ type: 'look', sport: 'bike', outfit: { jersey: 'jersey-corail', record: 'maillot-a-pois' }, activity: 'free' }));
    r.tick();
    const look = b.sent.flatMap((d) => (typeof d === 'string' ? [JSON.parse(d)] : [])).find((m) => m.type === 'look');
    expect(look.outfit).toEqual({ jersey: 'jersey-corail' });
  });
});
