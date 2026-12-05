import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { OBJECTS } from '../../domain/garage/layout';
import { buildTrainer, TRAINER_AXLE_Y } from './garage-trainer';

const boxOf = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);

describe('home trainer du garage', () => {
  const trainer = buildTrainer();
  const part = (name: string) => boxOf(trainer.getObjectByName(name)!);

  it('est posé au sol et tient dans la profondeur de la place du vélo', () => {
    const b = boxOf(trainer);
    expect(b.min.y).toBeGreaterThanOrEqual(-1e-6);
    expect(b.min.y).toBeLessThan(0.01);
    expect(b.max.z - b.min.z).toBeLessThanOrEqual(OBJECTS.bike.max[2] - OBJECTS.bike.min[2]);
  });

  it('la cassette est sur l’axe, du côté de la caméra, et rien ne la cache', () => {
    const c = part('cassette');
    expect((c.min.y + c.max.y) / 2).toBeCloseTo(TRAINER_AXLE_Y, 2);
    expect((c.min.x + c.max.x) / 2).toBeCloseTo(0, 2);
    expect(c.min.z).toBeGreaterThan(0);
    expect(part('body').max.z).toBeLessThanOrEqual(c.min.z);
  });

  it('le volant d’inertie est derrière le vélo, sous l’axe : le cadre reste visible', () => {
    const f = part('flywheel');
    expect(f.max.z).toBeLessThan(0);
    expect((f.min.y + f.max.y) / 2).toBeLessThan(TRAINER_AXLE_Y);
    expect(f.max.y).toBeLessThan(0.4);
    expect(f.max.x - f.min.x).toBeLessThanOrEqual(0.27); // bien plus petit qu'une roue (0,68 m)
  });
});
