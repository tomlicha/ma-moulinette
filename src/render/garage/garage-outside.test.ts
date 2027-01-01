import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { BIKE_NODE } from '../core/asset-contract';
import type { Kit } from '../core/region-material';
import { kitOfRider } from '../riders/rider-kit';
import { GarageOutside, WARM_WHITE, type OutsideRider } from './garage-outside';

function fake() {
  const made: (OutsideRider & { kits: Kit[]; posed: unknown[] })[] = [];
  const outside = new GarageOutside(() => {
    const group = new THREE.Group();
    const rear = new THREE.Object3D();
    rear.name = BIKE_NODE.rearWheel;
    const body = new THREE.Mesh();
    body.castShadow = body.receiveShadow = true;
    group.add(rear, body);
    const rider = { group, kits: [] as Kit[], posed: [] as unknown[], material: { paint: (k: Kit) => rider.kits.push(k) }, animate: (...args: unknown[]) => void (rider.posed = args) };
    made.push(rider);
    return rider;
  });
  return { outside, made };
}
const shown = (made: { group: THREE.Group }[]) => made.map((r) => r.group.visible);

describe('le dehors du garage', () => {
  it('prépare un cycliste par place, une fois pour toutes, caché tant qu’aucun ami ne l’occupe', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    expect(shown(made)).toEqual([false, false, false]);
    outside.setFriends([{ slot: 4, riding: true }]);
    outside.setFriends([{ slot: 2, riding: false }, { slot: 4, riding: true }]);
    outside.setFriends([]);
    expect(made).toHaveLength(3);
  });

  it('montre les amis demandés avant l’arrivée de leur modèle', () => {
    const { outside, made } = fake();
    outside.group.visible = true;
    outside.setFriends([{ slot: 1, riding: true }, { slot: 2, riding: false }]);
    outside.setRiders({} as never);
    expect(shown(made)).toEqual([true, true, false]);
    expect(made[0]!.kits).toHaveLength(1);
  });

  it('un ami qui roule est en selle, un ami en ligne a le pied à terre, et aucun ne pédale', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    outside.setFriends([{ slot: 1, riding: true }, { slot: 2, riding: false }]);
    expect(made[0]!.posed).toEqual([0, 0, 0, false, 0]);
    expect(made[1]!.posed).toEqual([0, 0, 0, false, 1]);
  });

  it('les amis ont leur vélo entier, sans home trainer', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    expect(made.every((r) => r.group.getObjectByName(BIKE_NODE.rearWheel)!.visible)).toBe(true);
    expect(made.every((r) => r.group.position.y === 0)).toBe(true);
  });

  it('ne repeint un cycliste que si l’ami de sa place change', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    outside.setFriends([{ slot: 1, riding: true }]);
    outside.setFriends([{ slot: 1, riding: false }]);
    expect(made[0]!.kits).toHaveLength(1);
    outside.setFriends([{ slot: 5, riding: false }]);
    expect(made[0]!.kits).toHaveLength(2);
  });

  it('ne projette aucune ombre : elle tomberait dehors, où rien ne la reçoit', () => {
    const { outside } = fake();
    outside.setRiders({} as never);
    outside.group.traverse((o) => expect(o.castShadow).toBe(false));
  });

  it('surexpose le ciel vers le blanc chaud du calque, sans toucher aux amis, et le rend au jour', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    outside.setFriends([{ slot: 1, riding: true }]);
    const day = outside.sky.material.color.getHex();
    outside.setGlow(0.5);
    const half = outside.sky.material.color;
    expect(half.getHex()).not.toBe(day);
    expect(half.getHex()).not.toBe(WARM_WHITE.getHex());
    outside.setGlow(1);
    expect(outside.sky.material.color.getHex()).toBe(WARM_WHITE.getHex());
    expect(shown(made)).toEqual([true, false, false]);
    expect(made[0]!.kits).toHaveLength(1);
    outside.setGlow(0);
    expect(outside.sky.material.color.getHex()).toBe(day);
  });
});

describe('les amis au départ : ils laissent la place', () => {
  /** Joue `seconds` secondes d'images. */
  const play = (outside: GarageOutside, leaving: boolean, seconds: number) => {
    for (let k = 0; k < seconds * 60; k++) outside.step(leaving, 1 / 60);
  };
  const three = () => {
    const f = fake();
    f.outside.setRiders({} as never);
    f.outside.setFriends([{ slot: 1, riding: true }, { slot: 2, riding: false }, { slot: 3, riding: true }]);
    const x = () => f.made.map((r) => r.group.parent!.position.x);
    return { ...f, x, home: x() };
  };

  it('ils sortent par les côtés en pédalant, sans rester sur le passage', () => {
    const t = three();
    play(t.outside, true, 1.2);
    // Le personnage sort en x = 1,875.
    expect(t.x().every((v) => Math.abs(v - 1.875) > 0.9)).toBe(true);
    expect(t.made[1]!.posed[1]).toBeGreaterThan(0);
    expect(t.made[1]!.posed[4]).toBe(0);
    expect(t.outside.moving).toBe(true);
    play(t.outside, true, 1);
    expect(t.outside.moving).toBe(false);
    expect(t.made.every((r) => !r.group.parent!.visible)).toBe(true);
    const [left, middle, right] = t.x();
    expect(left!).toBeLessThan(t.home[0]! - 3);
    expect(middle!).toBeLessThan(t.home[1]! - 3);
    expect(right!).toBeGreaterThan(t.home[2]! + 3);
    expect(t.outside.away).toBe(true);
  });

  it('« Annuler » : ils reviennent à leur place, comme avant', () => {
    const t = three();
    const yaw = t.made[0]!.group.parent!.rotation.y;
    play(t.outside, true, 3);
    play(t.outside, false, 3);
    expect(t.x()).toEqual(t.home);
    expect(t.made.every((r) => r.group.parent!.visible)).toBe(true);
    expect(t.made[0]!.group.parent!.rotation.y).toBe(yaw);
    expect(t.made[1]!.posed).toEqual([expect.any(Number), 0, 0, false, 1]);
    expect(t.outside.away).toBe(false);
    expect(t.outside.moving).toBe(false);
  });

  it('au repos, rien ne bouge', () => {
    const t = three();
    play(t.outside, false, 1);
    expect(t.x()).toEqual(t.home);
    expect(t.outside.moving).toBe(false);
  });
});

describe('les amis à pied et leur tenue', () => {
  function both() {
    const bikes: { group: THREE.Group; kits: Kit[] }[] = [];
    const feet: { group: THREE.Group; kits: Kit[]; posed: unknown[] }[] = [];
    const make = <T extends { group: THREE.Group; kits: Kit[]; posed: unknown[] }>(into: T[]) => {
      const group = new THREE.Group();
      const rear = new THREE.Object3D();
      rear.name = BIKE_NODE.rearWheel;
      group.add(rear);
      const one = { group, kits: [] as Kit[], posed: [] as unknown[], material: { paint: (k: Kit) => one.kits.push(k) }, animate: (...args: unknown[]) => void (one.posed = args) };
      into.push(one as never);
      return one;
    };
    const outside = new GarageOutside(
      () => make(bikes as { group: THREE.Group; kits: Kit[]; posed: unknown[] }[]),
      () => make(feet),
    );
    outside.setRiders({} as never);
    return { outside, bikes, feet };
  }
  const lea = { slot: 1, name: 'Léa', riding: false, sport: 'run' as const, running: true };

  it('un ami à pied paraît sans vélo, en foulée s’il court, debout sinon', () => {
    const { outside, bikes, feet } = both();
    outside.setFriends([lea]);
    void outside.setRunners({} as never);
    expect(feet[0]!.group.visible).toBe(true);
    expect(bikes[0]!.group.visible).toBe(false);
    expect(outside.state()).toEqual([{ slot: 1, shown: 'run' }]);
    expect(feet[0]!.posed[2]).toBe('run');
    outside.setFriends([{ ...lea, running: false }]);
    expect(feet[0]!.posed[2]).toBe('stand');
    outside.setFriends([{ ...lea, sport: 'bike' }]);
    expect(feet[0]!.group.visible).toBe(false);
    expect(bikes[0]!.group.visible).toBe(true);
  });

  it('tant que le modèle à pied n’est pas là, l’ami reste à vélo', () => {
    const { outside, bikes } = both();
    outside.setFriends([lea]);
    expect(bikes[0]!.group.visible).toBe(true);
  });

  it('au départ il sort en courant', () => {
    const { outside, feet } = both();
    void outside.setRunners({} as never);
    outside.setFriends([{ ...lea, running: false }]);
    outside.step(true, 0.5);
    expect(feet[0]!.posed[2]).toBe('run');
  });

  it('chacun porte sa tenue, à son nom, et se repeint quand elle change', () => {
    const { outside, bikes } = both();
    const marc = { slot: 2, name: 'Marc', riding: true, sport: 'bike' as const, outfit: { jersey: 'jersey-corail' } };
    outside.setFriends([marc]);
    outside.setFriends([marc]);
    expect(bikes[0]!.kits).toEqual([kitOfRider(marc, true)]);
    outside.setFriends([{ ...marc, outfit: {} }]);
    expect(bikes[0]!.kits).toHaveLength(2);
    expect(bikes[0]!.kits[1]!.wearer).toBe('Marc');
  });
});

describe('le vélo de triathlon d’un ami', () => {
  it('monte le sien quand le modèle est là, et le rend à la place suivante', () => {
    const mounted: unknown[] = [];
    const road = new THREE.Group();
    const tri = new THREE.Group();
    const outside = new GarageOutside(() => ({
      group: new THREE.Group().add(Object.assign(new THREE.Object3D(), { name: BIKE_NODE.rearWheel })) as THREE.Group,
      material: { paint: () => {} },
      setBike: (bike: THREE.Group) => void mounted.push(bike === tri ? 'tri' : 'route'),
      animate: () => {},
    }));
    outside.setRiders({ bike: road } as never);
    const lea = { slot: 1, name: 'Léa', riding: true, outfit: { bike: 'velo-triathlon' } };
    outside.setFriends([lea]);
    expect(mounted.at(-1)).toBe('route');
    void outside.setKitBike('tri', tri);
    expect(mounted.at(-1)).toBe('tri');
    outside.setFriends([{ slot: 2, name: 'Marc', riding: true }]);
    expect(mounted.at(-1)).toBe('route');
  });
});

describe('les dessins des amis, derrière la porte', () => {
  const body = () => ({
    group: new THREE.Group().add(Object.assign(new THREE.Object3D(), { name: BIKE_NODE.rearWheel })) as THREE.Group,
    material: { paint: () => {} },
    animate: () => {},
    dispose: vi.fn(),
  });

  it('leurs coureurs reçoivent la préparation : l’écusson ou la combinaison ne figent pas le garage', async () => {
    const prepare = () => Promise.resolve();
    const given: unknown[] = [];
    const make = (_: unknown, p: unknown) => (given.push(p), body());
    const outside = new GarageOutside(make, make, prepare);
    outside.setRiders({} as never);
    await outside.setRunners({} as never);
    expect(given.filter(Boolean)).toEqual(Array(6).fill(prepare)); // l'essai compilé d'avance, sans tenue, n'en a pas besoin
  });

  it('jeté avec le garage, il libère chacun : une combinaison en construction s’arrête là', () => {
    const made: ReturnType<typeof body>[] = [];
    const make = () => (made.push(body()), made.at(-1)!);
    const outside = new GarageOutside(make, make);
    outside.setRiders({} as never);
    void outside.setRunners({} as never);
    outside.dispose();
    expect(made.map((m) => m.dispose.mock.calls.length)).toEqual(Array(6).fill(1));
  });
});

describe('compilés avant de paraître, derrière la porte', () => {
  const flush = () => new Promise((r) => setTimeout(r));
  const lea = { slot: 1, name: 'Léa', riding: true, outfit: { bike: 'velo-triathlon' } };
  /** Un dehors aux préparations retenues ; `bodies` : chaque corps créé, avec le vélo qu'il a monté. */
  function slow() {
    const bodies: { group: THREE.Group; mesh: THREE.Mesh; disc: THREE.Object3D; mounted: unknown[]; dispose: ReturnType<typeof vi.fn> }[] = [];
    const waiting: (() => void)[] = [];
    const make = () => {
      const mesh = new THREE.Mesh();
      mesh.receiveShadow = true;
      const rear = Object.assign(new THREE.Object3D(), { name: BIKE_NODE.rearWheel, visible: false });
      const disc = Object.assign(new THREE.Object3D(), { name: BIKE_NODE.rearDisc, visible: false });
      const body = { group: new THREE.Group().add(mesh, rear, disc) as THREE.Group, mesh, disc, mounted: [] as unknown[], dispose: vi.fn() };
      bodies.push(body);
      return { ...body, material: { paint: () => {} }, setBike: (b: THREE.Group) => void body.mounted.push(b.name || 'route'), animate: () => {} };
    };
    const outside = new GarageOutside(make, make, () => new Promise<void>((done) => waiting.push(done)));
    const tri = Object.assign(new THREE.Group(), { name: 'tri' });
    return { outside, bodies, waiting, tri };
  }

  it('le vélo de route reste tant que celui de triathlon n’est pas compilé, options comprises, sans ombre comme les amis', async () => {
    const { outside, bodies, waiting, tri } = slow();
    outside.setRiders({ bike: new THREE.Group(), avatar: new THREE.Group() } as never);
    outside.setFriends([lea]);
    void outside.setKitBike('tri', tri);
    const sample = bodies[3]!;
    expect(waiting).toHaveLength(1);
    expect([sample.disc.visible, sample.mesh.receiveShadow, sample.group.parent]).toEqual([true, false, null]);
    expect(bodies[0]!.mounted.at(-1)).toBe('route');
    waiting[0]!();
    await flush();
    expect(bodies[0]!.mounted.at(-1)).toBe('tri');
    expect(sample.dispose).not.toHaveBeenCalled(); // libéré, le moteur oublierait son programme
    outside.dispose();
    expect(sample.dispose).toHaveBeenCalledTimes(1);
  });

  it('arrivé avant le modèle des amis, le vélo de triathlon se compile avec lui', async () => {
    const { outside, bodies, waiting, tri } = slow();
    outside.setFriends([lea]);
    void outside.setKitBike('tri', tri);
    expect(waiting).toHaveLength(0);
    outside.setRiders({ bike: new THREE.Group(), avatar: new THREE.Group() } as never);
    expect(waiting).toHaveLength(1);
    expect(bodies[0]!.mounted.at(-1)).toBe('route');
    waiting[0]!();
    await flush();
    expect(bodies[0]!.mounted.at(-1)).toBe('tri');
  });

  it('les coureurs à pied ne paraissent qu’une fois leur programme compilé, sans ombre comme eux', async () => {
    const { outside, bodies, waiting } = slow();
    void outside.setRunners(new THREE.Group());
    expect(bodies).toHaveLength(1);
    expect([bodies[0]!.mesh.receiveShadow, bodies[0]!.group.parent]).toEqual([false, null]);
    waiting[0]!();
    await flush();
    expect(bodies).toHaveLength(4);
  });

  it('détruit pendant la compilation : rien n’est monté ensuite', async () => {
    const { outside, bodies, waiting, tri } = slow();
    outside.setRiders({ bike: new THREE.Group(), avatar: new THREE.Group() } as never);
    outside.setFriends([lea]);
    void outside.setKitBike('tri', tri);
    void outside.setRunners(new THREE.Group());
    outside.dispose();
    waiting.forEach((done) => done());
    await flush();
    expect(bodies[0]!.mounted).not.toContain('tri');
    expect(bodies).toHaveLength(5); // trois cyclistes et deux essais, aucun coureur de plus
    expect(bodies.map((b) => b.dispose.mock.calls.length)).toEqual(Array(5).fill(1));
  });

  it('un vélo de triathlon arrivé tôt et impossible à monter : les amis gardent la route, et c’est dit à qui l’a demandé', async () => {
    const body = () => ({ group: new THREE.Group().add(Object.assign(new THREE.Object3D(), { name: BIKE_NODE.rearWheel })) as THREE.Group, material: { paint: () => {} }, animate: () => {} });
    const make = (assets: { bike: THREE.Object3D }) => {
      if (assets.bike.name === 'tri') throw new Error('modèle incomplet');
      return body();
    };
    const outside = new GarageOutside(make, body, () => Promise.resolve());
    outside.setFriends([lea]);
    const failed = expect(outside.setKitBike('tri', Object.assign(new THREE.Group(), { name: 'tri' }))).rejects.toThrow('modèle incomplet');
    expect(() => outside.setRiders({ bike: new THREE.Group(), avatar: new THREE.Group() } as never)).not.toThrow();
    await failed;
    expect(outside.state()).toEqual([{ slot: 1, shown: 'bike' }]);
  });
});
