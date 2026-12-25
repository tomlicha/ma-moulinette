import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../domain/course/courses/col-des-erables';
import { VISITOR_PLACES } from '../domain/garage/layout';
import type { Visitor } from '../domain/garage/visitors';
import { WorldClient } from '../infra/net/world-client';
import { DOOR_REFRESH_MS, DOOR_REST_MS, DOOR_ROSTER_MS, GarageDoor, type DoorState } from './garage-door';

const lea: Visitor = { slot: 4, name: 'Léa', friend: true, riding: true, open: true };

function setup(block?: string) {
  let riders: Visitor[] = [];
  let changed: () => void = () => {};
  let roster: (left: boolean) => void = () => {};
  let panel = false;
  const gone = new Set<number>();
  const timers = new Map<number, { cb: () => void; ms: number }>();
  let ids = 0;
  let asked = 0;
  let delay = 0;
  const joined: number[] = [];
  const states: DoorState[] = [];
  const door = new GarageDoor(
    {
      connected: () => true,
      riders: () => riders,
      refresh: () => asked++,
      onChange: (cb) => (changed = cb),
      here: (slot) => !gone.has(slot),
      onRoster: (cb) => (roster = cb),
      panelOpen: () => panel,
      blockReason: () => block,
      join: (slot) => joined.push(slot),
    },
    {
      setTimer: (cb, ms) => {
        delay = ms;
        timers.set(++ids, { cb, ms });
        return ids;
      },
      clearTimer: (id) => void timers.delete(id as number),
    },
    (s) => states.push(s),
  );
  /** Fait sonner les minuteries en attente, ou les seules de la durée `only`. */
  const tick = (only?: number) => {
    for (const [id, t] of [...timers]) {
      if (only !== undefined && t.ms !== only) continue;
      timers.delete(id);
      t.cb();
    }
  };
  return {
    door,
    states,
    joined,
    asked: () => asked,
    delay: () => delay,
    tick,
    /** La minuterie des arrivées et départs, à part du rythme de repos. */
    tickRoster: () => tick(DOOR_ROSTER_MS),
    waiting: () => timers.size > 0,
    rosterDelays: () => [...timers.values()].map((t) => t.ms).filter((ms) => ms === DOOR_ROSTER_MS),
    answer: (r: Visitor[]) => ((riders = r), changed()),
    /** Des coureurs partent (la salle ne les connaît plus) ou, sans numéro, quelqu'un arrive. */
    roster: (...left: number[]) => {
      for (const slot of left) gone.add(slot);
      roster(left.length > 0);
    },
    /** Le panneau « En ligne » s'ouvre ou se ferme. */
    panel: (open: boolean) => (panel = open),
  };
}

describe('GarageDoor', () => {
  it('ouverte, elle demande qui est en ligne, puis redemande tant qu’elle l’est', () => {
    const s = setup();
    s.door.open();
    expect(s.asked()).toBe(1);
    s.tick();
    expect(s.asked()).toBe(2);
    s.door.close();
    expect(s.waiting()).toBe(false);
    expect(s.states.at(-1)!.open).toBe(false);
  });

  it('montre les amis dès que la salle répond ; fermée, elle publie qui est dehors', () => {
    const s = setup();
    s.answer([lea]);
    expect(s.states.at(-1)).toMatchObject({ open: false, shown: [lea] });
    s.door.open();
    expect(s.states.at(-1)!.shown).toEqual([lea]);
    s.answer([]);
    expect(s.states.at(-1)!.shown).toEqual([]);
  });

  it('au garage, porte fermée, elle redemande toutes les 30 secondes', () => {
    const s = setup();
    s.door.setVisible(true);
    expect([s.asked(), s.delay(), s.door.isOpen]).toEqual([1, DOOR_REST_MS, false]);
    s.door.setVisible(true); // déjà là : rien de plus
    expect(s.asked()).toBe(1);
    s.tick();
    expect([s.asked(), s.delay()]).toEqual([2, DOOR_REST_MS]);
  });

  it('ouverte, toutes les 5 secondes, puis de nouveau 30 une fois refermée', () => {
    const s = setup();
    s.door.setVisible(true);
    s.door.open();
    expect([s.asked(), s.delay()]).toEqual([2, DOOR_REFRESH_MS]);
    s.door.close();
    expect([s.waiting(), s.delay()]).toEqual([true, DOOR_REST_MS]);
  });

  it('garage caché : plus de minuterie, mais la porte reste ouverte, et redemande au retour', () => {
    const s = setup();
    s.door.setVisible(true);
    s.door.open();
    s.door.setVisible(false); // un autre onglet, une autre application : ce qu'on remplissait ne se perd pas
    expect([s.waiting(), s.door.isOpen, s.states.at(-1)!.open]).toEqual([false, true, true]);
    const asked = s.asked();
    s.door.setVisible(true);
    expect([s.asked(), s.delay(), s.door.isOpen]).toEqual([asked + 1, DOOR_REFRESH_MS, true]);
  });

  it('garage caché porte fermée : plus aucune demande', () => {
    const s = setup();
    s.door.setVisible(true);
    s.door.setVisible(false);
    expect(s.waiting()).toBe(false);
  });

  it('toucher un ami qui roule le fait rejoindre ; la porte se referme', () => {
    const s = setup();
    s.answer([lea]);
    s.door.open();
    s.door.join(4);
    expect(s.joined).toEqual([4]);
    expect(s.door.isOpen).toBe(false);
  });

  it('publie tous les amis en ligne, au-delà des trois visibles, ceux qui roulent d’abord', () => {
    const s = setup();
    const friends = [1, 2, 3, 4, 5].map((slot) => ({ ...lea, slot, name: `ami${slot}`, riding: slot === 5 }));
    s.answer([...friends, { ...lea, slot: 9, friend: false }]);
    expect(s.states.at(-1)!.friends.map((f) => f.slot)).toEqual([5, 1, 2, 3, 4]);
    expect(s.states.at(-1)!.shown).toHaveLength(3);
  });

  it('rejoindre une place que plus personne n’occupe ne fait rien', () => {
    const s = setup();
    s.answer([lea]);
    s.door.open();
    s.door.join(99);
    expect(s.joined).toEqual([]);
    expect(s.door.isOpen).toBe(true);
    expect(s.states.at(-1)!.notice).toBeUndefined();
  });

  it('sinon elle dit pourquoi on ne peut pas', () => {
    const blocked = setup('Connecte ton home trainer.');
    blocked.answer([lea]);
    blocked.door.open();
    blocked.door.join(4);
    expect(blocked.joined).toEqual([]);
    expect(blocked.states.at(-1)!.notice).toBe('Connecte ton home trainer.');
    const idle = setup();
    idle.answer([{ ...lea, riding: false }]);
    idle.door.open();
    idle.door.join(4);
    expect(idle.joined).toEqual([]);
    expect(idle.states.at(-1)!.notice).toBe('Léa ne roule pas pour le moment.');
  });
});

describe('GarageDoor : arrivées et départs dans la salle', () => {
  const marc: Visitor = { slot: 5, name: 'Marc', friend: true, riding: true, open: true };

  it('un ami parti n’est plus dehors, même liste fermée et avant toute réponse de la salle', () => {
    const s = setup();
    s.door.setVisible(true);
    s.answer([lea, marc]);
    s.roster(4);
    expect(s.states.at(-1)!.shown).toEqual([marc]);
    expect(s.door.outside()).toEqual([marc]);
  });

  it('il ne se rejoint plus', () => {
    const s = setup();
    s.answer([lea]);
    s.door.open();
    s.roster(4);
    s.door.join(4);
    expect(s.joined).toEqual([]);
  });

  it('garage à l’écran : une arrivée ou un départ redemande qui est là, une seule fois pour toute une rafale', () => {
    const s = setup();
    s.door.setVisible(true);
    s.answer([lea]);
    const before = s.asked();
    s.roster();
    s.roster(4);
    s.roster();
    expect(s.asked()).toBe(before); // pas tout de suite : la salle ne traite qu’une demande par seconde
    expect(s.rosterDelays()).toEqual([DOOR_ROSTER_MS]);
    expect(DOOR_ROSTER_MS).toBeGreaterThan(1000);
    s.tickRoster();
    expect(s.asked()).toBe(before + 1);
    s.roster();
    s.tickRoster();
    expect(s.asked()).toBe(before + 2);
  });

  it('garage caché : plus aucune demande, même à une arrivée', () => {
    const s = setup();
    s.door.setVisible(true);
    s.door.open();
    s.roster();
    s.door.setVisible(false);
    expect(s.waiting()).toBe(false);
    s.roster();
    expect(s.waiting()).toBe(false);
  });

  it('fermer la liste, garage à l’écran, n’arrête pas de redemander', () => {
    const s = setup();
    s.door.setVisible(true);
    s.door.open();
    s.door.close();
    s.roster();
    expect(s.rosterDelays()).toEqual([DOOR_ROSTER_MS]);
  });

  it('panneau « En ligne » ouvert : rien n’est demandé, pour ne pas écraser sa recherche ; fermé, la porte rattrape', () => {
    const s = setup();
    s.door.setVisible(true);
    const before = s.asked();
    s.panel(true);
    s.roster();
    s.tickRoster();
    s.tickRoster();
    expect(s.asked()).toBe(before);
    s.panel(false);
    s.tickRoster(); // la salle ignorerait une demande à moins d'une seconde de la dernière du panneau : encore un tour
    expect(s.asked()).toBe(before);
    s.tickRoster();
    expect(s.asked()).toBe(before + 1);
    expect(s.rosterDelays()).toEqual([]);
  });

  it('un départ qui ne concerne pas la porte ne redemande rien ; une arrivée, si', () => {
    const s = setup();
    s.door.setVisible(true);
    s.answer([lea, { ...marc, friend: false }]);
    s.roster(5);
    expect(s.rosterDelays()).toEqual([]);
    s.roster();
    expect(s.rosterDelays()).toEqual([DOOR_ROSTER_MS]);
  });

  it('des amis attendent faute de place : tout départ redemande qui est là', () => {
    const s = setup();
    s.door.setVisible(true);
    s.answer(Array.from({ length: VISITOR_PLACES.length + 1 }, (_, k) => ({ ...lea, slot: 10 + k })));
    expect(s.states.at(-1)!.more).toBe(1);
    s.roster(99);
    expect(s.rosterDelays()).toEqual([DOOR_ROSTER_MS]);
  });

  it('un ami à pied qui quitte la salle n’est pas redessiné en cycliste, puis revient à son retour', () => {
    let socket!: { onmessage: ((ev: MessageEvent) => unknown) | null };
    const world = new WorldClient(COL_DES_ERABLES, {
      url: 'ws://test',
      now: () => 0,
      createSocket: () => {
        const made = { binaryType: 'arraybuffer' as BinaryType, readyState: 1, onopen: null, onclose: null, onmessage: null, onerror: null, send: () => {}, close: () => {} };
        socket = made;
        return made;
      },
    });
    const hear = (msg: object) => socket.onmessage!({ data: JSON.stringify(msg) } as MessageEvent);
    let riders: Visitor[] = [lea];
    let answered = () => {};
    let roster: (left: boolean) => void = () => {};
    let ask: (() => void) | undefined;
    world.onRoster = (event) => roster(event === 'leave');
    const door = new GarageDoor(
      {
        connected: () => world.status === 'online',
        riders: () => riders,
        refresh: () => answered(),
        onChange: (cb) => (answered = cb),
        here: (slot) => world.has(slot),
        onRoster: (cb) => (roster = cb),
        panelOpen: () => false,
        blockReason: () => undefined,
        join: () => {},
      },
      { setTimer: (cb) => (ask = cb), clearTimer: () => (ask = undefined) },
      () => {},
    );
    /** Ce que la page dessine dehors (composition/garage-kit.ts). */
    const drawn = () => door.outside().map((v) => ({ slot: v.slot, sport: world.lookOf(v.slot).sport }));
    const seen: ReturnType<typeof drawn>[] = [];
    world.onLook = () => seen.push(drawn());
    world.connect();
    hear({ type: 'welcome', slot: 1, members: [{ slot: 4, name: 'Léa', look: { sport: 'run', outfit: {}, activity: 'free' } }] });
    door.setVisible(true);
    expect(drawn()).toEqual([{ slot: 4, sport: 'run' }]);

    seen.length = 0;
    hear({ type: 'leave', slot: 4 }); // son allure est oubliée avant que le départ soit annoncé
    expect(seen).toEqual([[]]);
    expect(drawn()).toEqual([]);

    // Elle revient, sous un autre numéro : la porte redemande qui est là.
    riders = [{ ...lea, slot: 7 }];
    hear({ type: 'join', slot: 7, name: 'Léa' });
    hear({ type: 'look', slot: 7, sport: 'run', outfit: {}, activity: 'free' });
    ask!();
    expect(drawn()).toEqual([{ slot: 7, sport: 'run' }]);
  });
});
