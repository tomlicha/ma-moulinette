import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../core/noise';
import { drain } from '../../shared/util/background';
import { fairyBulbs, fairyBulbsSteps, firRope, firRopeSteps } from './fairy-lights';

const at = (t: number, turn: number, r: number) => new THREE.Vector3(t * 10 + Math.cos(turn) * r, Math.sin(turn) * r, 0);
const spots = Array.from({ length: 100 }, (_, i) => ({ p: new THREE.Vector3(i, 0, 0), color: 0xff4f5e + i }));

/** Compte les pauses d'un générateur et renvoie sa valeur. */
function run<T>(steps: Generator<void, T>): { pauses: number; value: T } {
  let pauses = 0;
  let r = steps.next();
  while (!r.done) {
      pauses++;
      r = steps.next();
    }
  return { pauses, value: r.value };
}

const same = (a: THREE.BufferGeometry, b: THREE.BufferGeometry) => {
  for (const name of Object.keys(a.attributes)) expect([...a.getAttribute(name).array]).toEqual([...b.getAttribute(name).array]);
};

describe('firRopeSteps', () => {
  it('rend la main en chemin, et donne le même cordon que la version d\'un bloc', () => {
    const { pauses, value } = run(firRopeSteps(at, 220, 0.1, 0.15, mulberry32(7)));
    expect(pauses).toBeGreaterThanOrEqual(4);
    same(value, firRope(at, 220, 0.1, 0.15, mulberry32(7)));
  });
});

describe('fairyBulbsSteps', () => {
  it('rend la main en chemin, et donne les mêmes ampoules et halos que la version d\'un bloc', () => {
    const { pauses, value } = run(fairyBulbsSteps(spots, 0.13, 0.3, 0));
    expect(pauses).toBeGreaterThanOrEqual(4);
    const once = fairyBulbs(spots, 0.13, 0.3, 0);
    same(value.core, once.core);
    same(value.halo, once.halo);
  });

  it('la version d\'un bloc est celle par étapes, vidée', () => {
    expect(drain(fairyBulbsSteps(spots, 0.1, 0.26)).core.getAttribute('position').count).toBe(fairyBulbs(spots, 0.1, 0.26).core.getAttribute('position').count);
  });
});
