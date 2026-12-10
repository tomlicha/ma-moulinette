import { describe, expect, it } from 'vitest';
import { DoorWorld, liveDoor } from './door-world';

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup() {
  const calls: string[] = [];
  let down = true;
  let ready!: () => void;
  let broken!: () => void;
  const door = new DoorWorld({
    worldReady: () => new Promise<void>((ok, ko) => ((ready = () => ok()), (broken = () => ko(new Error('GPU'))))),
    place: () => calls.push('place'),
    setDoor: (s) => calls.push(`door:${s}`),
    doorDown: () => down,
    show: () => calls.push('show'),
    hide: () => calls.push('hide'),
    pass: () => calls.push('pass'),
  });
  const t = {
    door,
    calls,
    take: () => calls.splice(0),
    raised: () => (down = false),
    lowered: () => (down = true),
    ready: async () => {
      ready();
      await settle();
    },
    broken: async () => {
      broken();
      await settle();
    },
    async open() {
      door.setVisible(true);
      await t.ready();
      t.raised();
      calls.length = 0;
    },
  };
  return t;
}

describe('la porte sur le monde', () => {
  it('au lancement : baissée tant que le monde n’est pas prêt, puis levée dessus', async () => {
    const t = setup();
    t.door.setVisible(true);
    expect(t.take()).toEqual(['door:closed', 'place']);
    expect(t.door.isOpen).toBe(false);
    await t.ready();
    expect(t.take()).toEqual(['show', 'door:open']);
    expect(t.door.isOpen).toBe(true);
    await t.door.opened();
  });

  it('autre parcours : le rideau descend sur l’ancien monde, puis le nouveau se prépare', async () => {
    const t = setup();
    await t.open();
    t.door.change();
    t.door.defer(() => t.calls.push('rebuild'));
    t.door.tick();
    expect(t.take()).toEqual(['door:closed']);
    t.lowered();
    t.door.tick();
    expect(t.take()).toEqual(['hide', 'door:closed', 'rebuild', 'place']);
    await t.ready();
    expect(t.take()).toEqual(['show', 'door:open']);
  });

  it('hors changement de parcours, la reconstruction demandée se fait tout de suite', () => {
    const t = setup();
    t.door.defer(() => t.calls.push('rebuild'));
    expect(t.calls).toEqual(['rebuild']);
  });

  it('rejoindre un ami : la place demandée remplace le départ', async () => {
    const t = setup();
    await t.open();
    t.door.change(() => t.calls.push('ami'));
    t.lowered();
    t.door.tick();
    expect(t.calls).toContain('ami');
    expect(t.calls).not.toContain('place');
  });

  it('opened attend la fin d’un changement', async () => {
    const t = setup();
    await t.open();
    t.door.change();
    let done = false;
    void t.door.opened().then(() => (done = true));
    t.lowered();
    t.door.tick();
    await settle();
    expect(done).toBe(false);
    await t.ready();
    expect(done).toBe(true);
  });

  it('accueil quitté puis revenu : rien n’a changé, la porte ne se referme pas', async () => {
    const t = setup();
    await t.open();
    t.door.setVisible(false);
    expect(t.take()).toEqual(['hide']);
    t.door.setVisible(true);
    expect(t.take()).toEqual(['show', 'door:open']);
  });

  it('parcours changé pendant qu’on était ailleurs : on repart porte baissée', async () => {
    const t = setup();
    await t.open();
    t.door.setVisible(false);
    t.take();
    t.door.change();
    t.door.setVisible(true);
    expect(t.take()).toEqual(['door:closed', 'place']);
  });

  it('quitté pendant que le rideau descend : la reconstruction retenue se fait', async () => {
    const t = setup();
    await t.open();
    t.door.change();
    t.door.defer(() => t.calls.push('rebuild'));
    t.take();
    t.door.setVisible(false);
    expect(t.take()).toEqual(['hide', 'rebuild']);
  });

  it('le passage : la route continue, le masquage de l’accueil qui suit ne la défait pas', async () => {
    const t = setup();
    await t.open();
    t.door.pass();
    t.door.setVisible(false);
    expect(t.take()).toEqual(['pass']);
    t.door.setVisible(true);
    expect(t.take()).toEqual(['door:closed', 'place']);
  });

  it('monde indisponible : décor peint, et opened rejette', async () => {
    const t = setup();
    t.door.setVisible(true);
    const opened = t.door.opened();
    t.take();
    const refused = expect(opened).rejects.toThrow('GPU');
    await t.broken();
    await refused;
    expect(t.take()).toEqual(['door:off']);
    await expect(t.door.opened()).rejects.toThrow();
  });

  it('une réponse d’un chargement dépassé ne lève rien', async () => {
    const t = setup();
    t.door.setVisible(true);
    const first = t.ready;
    t.door.setVisible(false);
    t.take();
    await first();
    expect(t.take()).toEqual([]);
  });

  it('vue perdue (GPU) porte ouverte : elle se ferme et attend la suivante', async () => {
    const t = setup();
    await t.open();
    t.door.invalidate();
    expect(t.take()).toEqual(['door:closed']);
  });
});

describe('le monde en direct derrière la porte', () => {
  it('avec une carte graphique', () => expect(liveDoor(false)).toBe(true));
  it('pas en rendu logiciel : il bloquerait la page', () => expect(liveDoor(true)).toBe(false));
  it('sauf pour le scénario qui teste la porte', () => expect(liveDoor(true, true)).toBe(true));
});
