import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildTremblantLife } from './tremblant-life';
import { WinterMask } from './winter';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const meshes = (g: THREE.Group) => g.children as THREE.InstancedMesh[];
const names = (g: THREE.Group) => meshes(g).map((m) => m.name.replace('tremblant-', '')).sort();

describe('la rue vivante de Tremblant', () => {
  it('dessine un maillage par sorte, l’été', () => {
    const g = drain(buildTremblantLife(layout, WinterMask.of(layout, false)));
    expect(names(g)).toEqual(['bikerack', 'bush', 'canoes', 'ruralbox', 'terrace', 'woodpile']);
    for (const m of meshes(g)) expect(m.count).toBeGreaterThan(0);
  });

  it('passe aux skis et aux sapins l’hiver, sous la neige', () => {
    const g = drain(buildTremblantLife(layout, WinterMask.of(layout, true)));
    expect(names(g)).toEqual(['canoes', 'firpot', 'ruralbox', 'skirack', 'woodpile']);
    for (const m of meshes(g)) expect((m.material as THREE.Material).userData.snow).toBe(true);
  });

  it('dit où le décor ne plante rien : autour de ce qui sort du trottoir', () => {
    const g = drain(buildTremblantLife(layout, undefined));
    const clearings = g.userData.clearings as { x: number; z: number; r: number }[];
    const piles = meshes(g).find((m) => m.name === 'tremblant-woodpile')!;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (let i = 0; i < piles.count; i++) {
      piles.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(clearings.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 0.1 && c.r > 2)).toBe(true);
    }
  });

  it('se construit par petites tranches', () => {
    const steps = buildTremblantLife(layout, undefined);
    let pauses = 0;
    while (!steps.next().done) pauses++;
    expect(pauses).toBeGreaterThan(40);
  });
});
