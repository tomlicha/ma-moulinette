import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { BIKE_NODE } from '../core/asset-contract';
import type { Kit } from '../core/region-material';
import type { Prepare } from '../riders/chest-logo';
import { kitOfRider } from '../riders/rider-kit';
import { GarageOutside, WARM_WHITE, type OutsideFriend, type OutsideRider, type OutsideRunner } from './garage-outside';

/** Un corps factice : ce qu'on lui peint, la dernière pose demandée, et combien de fois il a été posé. */
function body() {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh();
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  const made = {
    group,
    kits: [] as Kit[],
    posed: [] as unknown[],
    calls: 0,
    disposed: false,
    material: { paint: (k: Kit) => void made.kits.push(k) },
    dress: (k: Kit) => void made.kits.push(k),
    animate: (...args: unknown[]) => {
      made.posed = args;
      made.calls++;
    },
    dispose: () => void (made.disposed = true),
  };
  return made;
}

function fake(prepare?: Prepare) {
  const made: (OutsideRider & ReturnType<typeof body>)[] = [];
  /** Les cyclistes sur le vélo de triathlon, à part. */
  const tris: (OutsideRider & ReturnType<typeof body>)[] = [];
  const runners: (OutsideRunner & ReturnType<typeof body>)[] = [];
  const outside = new GarageOutside(
    (assets) => {
      const rider = body();
      const rear = new THREE.Object3D();
      rear.name = BIKE_NODE.rearWheel;
      rear.visible = false;
      rider.group.add(rear);
      (assets.bike?.name === 'tri' ? tris : made).push(rider);
      return rider;
    },
    () => {
      const runner = body();
      runners.push(runner);
      return runner;
    },
    prepare,
  );
  return { outside, made, tris, runners };
}
const shown = (made: { group: THREE.Group }[]) => made.map((r) => r.group.visible);
/** Un ami à vélo sur la route, sauf mention contraire. */
const ami = (slot: number, riding = true, more: Partial<OutsideFriend> = {}): OutsideFriend => ({ slot, riding, name: `C${slot}`, sport: 'bike', outfit: {}, ...more });
const aPied = (slot: number, riding = true, more: Partial<OutsideFriend> = {}) => ami(slot, riding, { sport: 'run', ...more });

describe('le dehors du garage', () => {
  it('prépare un cycliste par place, une fois pour toutes, caché tant qu’aucun ami ne l’occupe', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    expect(shown(made)).toEqual([false, false, false]);
    outside.setFriends([ami(4)]);
    outside.setFriends([ami(2, false), ami(4)]);
    outside.setFriends([]);
    expect(made).toHaveLength(3);
  });

  it('montre les amis demandés avant l’arrivée de leur modèle', () => {
    const { outside, made } = fake();
    outside.group.visible = true;
    outside.setFriends([ami(1), ami(2, false)]);
    outside.setRiders({} as never);
    expect(shown(made)).toEqual([true, true, false]);
    expect(made[0]!.kits).toHaveLength(1);
  });

  it('un ami qui roule est en selle, un ami en ligne a le pied à terre, et aucun ne pédale', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    outside.setFriends([ami(1), ami(2, false)]);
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
    outside.setFriends([ami(1)]);
    outside.setFriends([ami(1, false)]);
    expect(made[0]!.kits).toHaveLength(1);
    outside.setFriends([ami(5, false)]);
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
    outside.setFriends([ami(1)]);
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
    f.outside.setFriends([ami(1), ami(2, false), ami(3)]);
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


describe('les amis à pied', () => {
  const ready = () => {
    const f = fake();
    f.outside.setRiders({} as never);
    f.outside.setRunners(new THREE.Group());
    return f;
  };

  it('un ami run : le coureur à pied paraît, le cycliste de la place est caché ; à vélo, l’inverse', () => {
    const { outside, made, runners } = ready();
    outside.setFriends([aPied(1), ami(2)]);
    expect(shown(runners)).toEqual([true, false, false]);
    expect(shown(made)).toEqual([false, true, false]);
    outside.setFriends([ami(1), aPied(2)]);
    expect(shown(runners)).toEqual([false, true, false]);
    expect(shown(made)).toEqual([true, false, false]);
    outside.setFriends([]);
    expect(shown(runners)).toEqual([false, false, false]);
    expect(shown(made)).toEqual([false, false, false]);
    expect(runners).toHaveLength(3);
  });

  it('run et riding : pose de foulée ; run sans riding : debout', () => {
    const { outside, runners } = ready();
    outside.setFriends([aPied(1), aPied(2, false)]);
    const [dtRun, spmRun, gaitRun, speedRun] = runners[0]!.posed as [number, number, string, number];
    // Un pas de temps assez long pour que le fondu soit fini, sans cadence : la foulée ne bouge pas.
    expect(dtRun).toBeGreaterThanOrEqual(1);
    expect([spmRun, gaitRun]).toEqual([0, 'run']);
    expect(speedRun).toBeGreaterThan(0);
    expect(runners[1]!.posed.slice(1)).toEqual([0, 'stand', 0]);
    expect(runners[1]!.posed[0]).toBeGreaterThanOrEqual(1);
  });

  it('au départ, le coureur sort en courant, puis revient à sa pose', () => {
    const { outside, runners } = ready();
    outside.setFriends([aPied(1, false)]);
    for (let k = 0; k < 60; k++) outside.step(true, 1 / 60);
    const [, spm, gait, speed] = runners[0]!.posed as [number, number, string, number];
    expect(spm).toBeGreaterThan(100);
    expect(gait).toBe('run');
    expect(speed).toBeGreaterThan(0);
    // La porte redit qui est là pendant qu'il sort : sa foulée ne se fige pas.
    const calls = runners[0]!.calls;
    outside.setFriends([aPied(1, false)]);
    expect(runners[0]!.calls).toBe(calls);
    for (let k = 0; k < 180; k++) outside.step(false, 1 / 60);
    expect(runners[0]!.posed.slice(1)).toEqual([0, 'stand', 0]);
  });

  it('au repos, aucun animate après la pose', () => {
    const { outside, made, runners } = ready();
    outside.setFriends([aPied(1), ami(2)]);
    const calls = () => [...made, ...runners].map((r) => r.calls);
    const posed = calls();
    for (let k = 0; k < 60; k++) outside.step(false, 1 / 60);
    expect(calls()).toEqual(posed);
    expect(outside.moving).toBe(false);
  });

  it('un ami porte kitOfRider(..., true) : ses pièces et son nom, pas le mien', () => {
    const { outside, made, runners } = ready();
    const bike = ami(1, true, { name: 'Léa', outfit: { jersey: 'tenue-vert-blanc' } });
    const run = aPied(2, true, { name: 'Marc' });
    outside.setFriends([bike, run]);
    expect(made[0]!.kits).toEqual([kitOfRider(bike, true)]);
    expect(runners[1]!.kits).toEqual([kitOfRider(run, true)]);
    expect(made[0]!.kits[0]).toMatchObject({ wearer: 'Léa', logo: 'crest' });
    expect(runners[1]!.kits[0]!.wearer).toBe('Marc');
    expect(runners[1]!.kits[0]!.frame).toBeUndefined();
  });

  it('repeint quand la tenue ou le nom changent, et seulement alors', () => {
    const { outside, runners } = ready();
    outside.setFriends([aPied(1)]);
    outside.setFriends([aPied(1, false)]);
    expect(runners[0]!.kits).toHaveLength(1);
    outside.setFriends([aPied(1, true, { outfit: { jersey: 'jersey-corail' } })]);
    outside.setFriends([aPied(1, true, { outfit: { jersey: 'jersey-corail' }, name: 'Zoé' })]);
    expect(runners[0]!.kits.map((k) => k.wearer)).toEqual(['C1', 'C1', 'Zoé']);
  });

  it('le temps de charger le coureur, l’ami déjà là garde son vélo tel quel et un nouveau venu attend', () => {
    const { outside, made, runners } = fake();
    outside.setRiders({} as never);
    outside.setFriends([ami(1)]);
    outside.setFriends([aPied(1), aPied(2)]);
    expect(shown(made)).toEqual([true, false, false]);
    expect(made[0]!.kits).toHaveLength(1);
    expect(outside.state()).toEqual([{ slot: 1, sport: 'run', shown: 'bike' }]);
    outside.setRunners(new THREE.Group());
    expect(shown(made)).toEqual([false, false, false]);
    expect(shown(runners)).toEqual([true, true, false]);
    expect(outside.state()).toEqual([
      { slot: 1, sport: 'run', shown: 'run' },
      { slot: 2, sport: 'run', shown: 'run' },
    ]);
  });

  it('si le coureur ne se charge pas, les amis à pied paraissent à vélo, à la couleur de la salle', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    outside.setFriends([aPied(2)]);
    expect(shown(made)).toEqual([false, false, false]);
    outside.setRunners(null);
    expect(shown(made)).toEqual([true, false, false]);
    expect(made[0]!.kits[0]).toEqual(kitOfRider(ami(2), true));
    expect(made[0]!.posed).toEqual([0, 0, 0, false, 0]);
    expect(outside.state()).toEqual([{ slot: 2, sport: 'run', shown: 'bike' }]);
  });

  it('le coureur ne paraît qu’une fois ses matières compilées', async () => {
    const waiting: (() => void)[] = [];
    const prepare = vi.fn(() => new Promise<void>((done) => waiting.push(done)));
    const { outside, made, runners } = fake(prepare);
    outside.setRiders({} as never);
    outside.setFriends([aPied(1)]);
    outside.setRunners(new THREE.Group());
    expect(prepare.mock.calls).toEqual(runners.map((r) => [r.group]));
    expect(shown(runners)).toEqual([false, false, false]);
    expect(outside.state()).toEqual([]);
    waiting.forEach((done) => done());
    await new Promise((done) => setTimeout(done, 0));
    expect(shown(runners)).toEqual([true, false, false]);
    expect(shown(made)).toEqual([false, false, false]);
  });

  it('le coureur ne projette aucune ombre', () => {
    const { outside } = ready();
    outside.group.traverse((o) => expect(o.castShadow).toBe(false));
  });

  it('détruit pendant la compilation : les coureurs en attente sont libérés, et aucun n’est peint ensuite', async () => {
    const waiting: (() => void)[] = [];
    const { outside, made, runners } = fake(() => new Promise<void>((done) => waiting.push(done)));
    outside.setRiders({} as never);
    outside.setFriends([aPied(1)]);
    outside.setRunners(new THREE.Group());
    outside.dispose();
    expect([...made, ...runners].map((r) => r.disposed)).toEqual(Array(6).fill(true));
    waiting.forEach((done) => done());
    await new Promise((done) => setTimeout(done, 0));
    // La porte peut encore redire qui est là : plus rien ne se peint ni ne se construit.
    outside.setFriends([aPied(1)]);
    outside.setRunners(new THREE.Group());
    expect(runners).toHaveLength(3);
    expect(runners.flatMap((r) => r.kits)).toEqual([]);
    expect(made.flatMap((r) => r.kits)).toEqual([]);
  });

  it('libère ses cyclistes et ses coureurs avec le garage', () => {
    const { outside, made, runners } = ready();
    outside.dispose();
    expect([...made, ...runners].every((r) => r.disposed)).toBe(true);
  });
});

describe('les amis sur le vélo de triathlon', () => {
  const tri = () => Object.assign(new THREE.Group(), { name: 'tri' });
  const TRI = { outfit: { bike: 'velo-triathlon', wheel: 'roue-pleine' } };
  const ready = (prepare?: Prepare) => {
    const f = fake(prepare);
    f.outside.setRiders({} as never);
    return f;
  };
  const tick = () => new Promise((done) => setTimeout(done, 0));

  it('sans vélo de triathlon demandé, aucun cycliste de plus', () => {
    const { outside, tris } = ready();
    outside.setFriends([ami(1), aPied(2)]);
    expect(tris).toEqual([]);
  });

  it('le temps de le charger, l’ami déjà là garde la route avec sa nouvelle tenue, un nouveau venu attend', () => {
    const { outside, made, tris } = ready();
    outside.setFriends([ami(1)]);
    outside.setFriends([ami(1, true, TRI), ami(2, true, TRI)]);
    expect(shown(made)).toEqual([true, false, false]);
    expect(made[0]!.kits.at(-1)).toEqual(kitOfRider(ami(1, true, TRI), true));
    outside.setTriBike(tri());
    expect(shown(made)).toEqual([false, false, false]);
    expect(shown(tris)).toEqual([true, true, false]);
    expect(tris[0]!.kits).toEqual([kitOfRider(ami(1, true, TRI), true)]);
  });

  it('il a son vélo entier, sans ombre, et prend la pose de la route comme à l’arrêt', () => {
    const { outside, tris } = ready();
    outside.setFriends([ami(1, true, TRI), ami(2, false, TRI)]);
    outside.setTriBike(tri());
    expect(tris.every((r) => r.group.getObjectByName(BIKE_NODE.rearWheel)!.visible)).toBe(true);
    outside.group.traverse((o) => expect(o.castShadow).toBe(false));
    expect(tris[0]!.posed).toEqual([0, 0, 0, false, 0]);
    expect(tris[1]!.posed).toEqual([0, 0, 0, false, 1]);
  });

  it('il ne paraît qu’une fois compilé, et le vélo de route reste d’ici là', async () => {
    const waiting: (() => void)[] = [];
    const { outside, made, tris } = ready(() => new Promise<void>((done) => waiting.push(done)));
    outside.setFriends([ami(1)]);
    outside.setFriends([ami(1, true, TRI)]);
    outside.setTriBike(tri());
    expect(waiting).toHaveLength(3);
    expect(shown(made)).toEqual([true, false, false]);
    expect(shown(tris)).toEqual([false, false, false]);
    waiting.forEach((done) => done());
    await tick();
    expect(shown(made)).toEqual([false, false, false]);
    expect(shown(tris)).toEqual([true, false, false]);
  });

  it('en revenant à la route il retrouve son cycliste ; à pied, il n’a pas de vélo', () => {
    const { outside, made, tris, runners } = ready();
    outside.setRunners(new THREE.Group());
    outside.setTriBike(tri());
    outside.setFriends([ami(1, true, TRI)]);
    outside.setFriends([ami(1)]);
    expect([shown(made)[0], shown(tris)[0]]).toEqual([true, false]);
    outside.setFriends([aPied(1, true, TRI)]);
    expect([shown(made)[0], shown(tris)[0], shown(runners)[0]]).toEqual([false, false, true]);
  });

  it('au départ, il sort en pédalant puis reprend sa place', () => {
    const { outside, tris } = ready();
    outside.setTriBike(tri());
    outside.setFriends([ami(1, true, TRI)]);
    for (let k = 0; k < 60; k++) outside.step(true, 1 / 60);
    expect(tris[0]!.posed[1]).toBeGreaterThan(0);
    for (let k = 0; k < 180; k++) outside.step(false, 1 / 60);
    expect(tris[0]!.posed).toEqual([expect.any(Number), 0, 0, false, 0]);
  });

  it('s’il ne se charge pas, ils restent sur le vélo de route', () => {
    const { outside, made } = ready();
    outside.setFriends([ami(1, true, TRI)]);
    expect(shown(made)).toEqual([false, false, false]);
    outside.setTriBike(null);
    expect(shown(made)).toEqual([true, false, false]);
  });

  it('libéré avec le garage, même détruit pendant la compilation', async () => {
    const waiting: (() => void)[] = [];
    const { outside, made, tris } = ready(() => new Promise<void>((done) => waiting.push(done)));
    outside.setFriends([ami(1, true, TRI)]);
    outside.setTriBike(tri());
    outside.dispose();
    expect([...made, ...tris].map((r) => r.disposed)).toEqual(Array(6).fill(true));
    waiting.forEach((done) => done());
    await tick();
    expect(tris.flatMap((r) => r.kits)).toEqual([]);
  });
});
