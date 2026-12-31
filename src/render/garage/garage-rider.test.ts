import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { GarageFrame } from '../../domain/garage/director';
import { STRADDLE_CRANK, TUCKED_HAND } from '../riders/garage-pose';
import { SKELETON, v3, type BikeFit } from '../riders/rider-pose';
import { GarageRider } from './garage-rider';

/** Les points d'appui de bike.glb, tels que `readBikeFit` les lit. */
const FIT: BikeFit = { saddle: v3(0, 0.9666, -0.266), hoodL: v3(0.205, 0.892, 0.588), hoodR: v3(-0.205, 0.892, 0.588), bb: v3(0, 0.27, 0), crankLength: 0.1765, pedalHalfWidth: 0.104 };

function avatar(): THREE.Group {
  const g = new THREE.Group();
  for (const b of SKELETON) {
    const o = new THREE.Object3D();
    o.name = b.bone;
    g.add(o);
  }
  return g;
}

const frame = (over: Partial<GarageFrame> = {}): GarageFrame => ({
  x: 1.875,
  z: -1.5,
  yaw: Math.PI,
  speed: 0,
  turn: 0,
  act: 'idle',
  doorOpen: 0,
  board: { key: '', reveal: 1 },
  events: [],
  busy: false,
  atHome: false,
  bike: { on: 'trainer' },
  exitDoor: true,
  chase: 0,
  waitS: 0,
  grounded: 0,
  mount: 0,
  fit: null,
  ...over,
});

const ridden = (over: Partial<GarageFrame> = {}) => frame({ bike: { on: 'ridden', x: 1.875, z: -1.5, yaw: Math.PI }, mount: 1, ...over });
const rider = () => new GarageRider(avatar(), { fit: FIT, onTrainer: v3(0.1, 0, 1.06) });

/** Joue `s` secondes à 60 images par seconde ; `at(t)` donne l'image. */
function play(r: GarageRider, s: number, at: (t: number) => GarageFrame, from = 0): void {
  for (let t = from; t < from + s; t += 1 / 60) r.animate(1 / 60, at(t));
}

describe('le personnage du garage au départ', () => {
  it('en attendant pied à terre, il ne pédale jamais : le pédalier reste où il l’a laissé', () => {
    const r = rider();
    play(r, 30, (t) => ridden({ act: 'wait', waitS: t }));
    expect(r.crankAngle).toBe(STRADDLE_CRANK);
  });

  it('en roulant, le pédalier tourne plus vite quand le vélo va plus vite', () => {
    const slow = rider();
    const fast = rider();
    play(slow, 0.3, () => ridden({ act: 'ride', speed: 1 }));
    play(fast, 0.3, () => ridden({ act: 'ride', speed: 4 }));
    const turned = (r: GarageRider) => (r.crankAngle - STRADDLE_CRANK + 4 * Math.PI) % (2 * Math.PI);
    expect(turned(slow)).toBeGreaterThan(0);
    expect(turned(fast)).toBeGreaterThan(turned(slow));
  });

  it('en poussant le vélo ou en trottinant, le pédalier ne bouge pas non plus', () => {
    const r = rider();
    play(r, 2, () => frame({ act: 'push', speed: 1.8, bike: { on: 'hand', x: 1.5, z: -1.2, yaw: Math.PI } }));
    play(r, 2, () => frame({ act: 'idle', speed: 1.8 }));
    expect(r.crankAngle).toBe(STRADDLE_CRANK);
  });

  it('au repos pied à terre, il ne redessine plus ; il se réveille à son prochain geste de vie', () => {
    const r = rider();
    play(r, 3, () => ridden({ act: 'wait', waitS: 0 }));
    expect(r.settling).toBe(false);
    expect(r.idleWakeMs).toBeCloseTo(3000, -1);
    play(r, 0.2, (t) => ridden({ act: 'wait', waitS: 3 + t }));
    expect(r.settling).toBe(true);
    expect(r.idleWakeMs).toBeUndefined();
    play(r, 1.2, (t) => ridden({ act: 'wait', waitS: 3.2 + t }));
    play(r, 1, () => ridden({ act: 'wait', waitS: 5.5 }));
    expect(r.settling).toBe(false);
    expect(r.idleWakeMs).toBeCloseTo(3000, -2);
  });

  it('la main au casque se lève puis redescend, et il ne dessine plus ensuite', () => {
    const r = rider();
    const hand = () => (r as unknown as { w: { helmet: number } }).w.helmet;
    play(r, 1, () => ridden({ act: 'wait', waitS: 9.7 }));
    expect(hand()).toBe(1);
    play(r, 1, () => ridden({ act: 'wait', waitS: 12 }));
    expect(hand()).toBe(0);
    expect(r.settling).toBe(false);
  });

  it('en course à pied, il trottine à la vitesse du trot puis attend debout, sans selle ni pédalage', () => {
    const r = rider();
    play(r, 1, () => frame({ speed: 1.8 }));
    expect(r.settling).toBe(true);
    const seat = () => (r as unknown as { seatW: number }).seatW;
    expect(seat()).toBe(0);
    play(r, 2, () => frame({ act: 'wait', waitS: 0 }));
    expect(r.settling).toBe(false);
    expect(r.crankAngle).toBe(STRADDLE_CRANK);
  });

  it('chaque pied qui se pose s’annonce une fois : deux par foulée en marchant, aucun à l’arrêt ni en selle', () => {
    const steps = (s: number, at: GarageFrame) => {
      const r = rider();
      let n = 0;
      for (let t = 0; t < s; t += 1 / 60) {
        r.animate(1 / 60, at);
        if (r.footfall > 0) n++;
      }
      return n;
    };
    const walk = steps(10, frame({ act: 'push', speed: 1.15, exitDoor: false }));
    expect(walk / 10).toBeGreaterThan(1.2); // un marcheur : environ deux pas par seconde
    expect(walk / 10).toBeLessThan(2.6);
    expect(steps(10, frame({ speed: 1.8 }))).toBeGreaterThan(12); // au trot, des pas plus longs
    expect(steps(10, frame())).toBe(0);
    expect(steps(10, ridden({ act: 'ride', speed: 3 }))).toBe(0);
  });

  it('il enjambe pose par pose, la jambe droite en l’air à mi-chemin, et n’est assis qu’à la fin', () => {
    const r = rider();
    const seat = () => (r as unknown as { seatW: number }).seatW;
    const thigh = () => r.group.getObjectByName('thigh_r')!.quaternion.clone();
    const straddling = (mount: number) => frame({ act: 'straddle', mount, bike: { on: 'ridden', x: 1.875, z: -1.5, yaw: Math.PI } });
    play(r, 1, () => frame({ act: 'push', bike: { on: 'hand', x: 1.5, z: -1.5, yaw: Math.PI } }));
    const before = thigh();
    play(r, 1, () => straddling(0.5));
    expect(seat()).toBe(0);
    expect(before.angleTo(thigh())).toBeGreaterThan(0.8);
    play(r, 1, () => straddling(1));
    const end = thigh();
    play(r, 1, () => ridden({ act: 'wait' }));
    expect(seat()).toBe(1);
    expect(end.angleTo(thigh())).toBeLessThan(0.02); // la fin du geste est l'assise : rien ne saute
  });
});

describe('deux personnages dans le garage (cycliste et coureur à pied)', () => {
  it('ne partagent ni leur matière ni leur groupe : on repeint, on montre ou on cache l’un sans l’autre', () => {
    const cyclist = rider();
    const runner = rider();
    expect(runner.material).not.toBe(cyclist.material);
    expect(runner.group).not.toBe(cyclist.group);
    runner.group.visible = false;
    expect(cyclist.group.visible).toBe(true);
  });
});

describe('changer de personnage dans le garage', () => {
  it('prend l’autre modèle sur place : même groupe, même matière, un seul squelette, toujours animé', () => {
    const r = rider();
    const { group, material } = r;
    r.setAvatar(avatar());
    expect(r.group).toBe(group);
    expect(r.material).toBe(material);
    let roots = 0;
    r.group.traverse((o) => void (o.name === SKELETON[0].bone && roots++));
    expect(roots).toBe(1);
    play(r, 1, () => ridden({ speed: 6 }));
    expect(r.group.getObjectByName(SKELETON[0].bone)!.position.y).toBeGreaterThan(0.5);
  });
});

describe('le personnage au vestiaire', () => {
  const chest = (r: GarageRider) => r.group.getObjectByName('chest')!.quaternion.clone();
  const hand = (r: GarageRider) => r.group.getObjectByName('upperarm_r')!.quaternion.clone();

  it('il ne respire pas en posant : le buste reste immobile', () => {
    const r = rider();
    let t = 0;
    play(r, 1, (dt) => frame({ act: 'model', atHome: false, exitDoor: false, waitS: (t = dt) }));
    const a = chest(r);
    play(r, 1, () => frame({ act: 'model', atHome: false, exitDoor: false }), t);
    expect(chest(r).angleTo(a)).toBeLessThan(0.002);
    expect(r.idleWakeMs).toBeUndefined();
  });

  it('au repos contre le mur, il se redresse quand il pose', () => {
    const r = rider();
    play(r, 2, () => frame({ atHome: true, exitDoor: false }));
    expect(r.group.rotation.x).toBeLessThan(-0.01);
    play(r, 2, () => frame({ act: 'model', atHome: true, exitDoor: false }));
    expect(r.group.rotation.x).toBeCloseTo(0, 5);
  });

  it('un geste d’essai ne bouge pas les bras', () => {
    const r = rider();
    play(r, 1, () => frame({ act: 'model', atHome: false, exitDoor: false }));
    const rest = hand(r);
    play(r, 0.45, (t) => frame({ act: 'fit', atHome: false, exitDoor: false, fit: { gesture: 'head', phase: t / 0.9 } }));
    expect(hand(r).angleTo(rest)).toBeLessThan(0.02);
  });
});

describe('le personnage du garage au repos', () => {
  const home = () => frame({ atHome: true });

  it('entre deux gestes il ne redessine plus ; il change d’attitude au bout d’un moment, puis se repose', () => {
    const r = rider();
    play(r, 1, home);
    expect(r.settling).toBe(false);
    expect(r.idleWakeMs).toBeCloseTo(2000, -2);
    play(r, 13.5, home);
    expect(r.settling).toBe(true);
    expect(r.idleWakeMs).toBeUndefined();
    play(r, 3, home);
    expect(r.idleWakeMs).toBeGreaterThan(0);
  });

  it('bras croisés, les mains se rentrent ; sorti de là, elles reprennent leur taille', () => {
    const r = rider();
    const hand = r.group.getObjectByName('hand_r')!;
    play(r, 1, home);
    expect(hand.scale.y).toBe(1);
    play(r, 17, home);
    expect(hand.scale.y).toBeCloseTo(TUCKED_HAND.y);
    play(r, 1, () => frame({ atHome: true, speed: 1 }));
    expect(hand.scale.y).toBe(1);
  });
});
