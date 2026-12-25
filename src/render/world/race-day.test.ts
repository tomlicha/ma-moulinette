import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildRaceDay } from './race-day';
import { FINISH_LINE, raceDayPlan } from './race-day-layout';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const day = drain(buildRaceDay(layout));
const meshes = day.group.children as THREE.Mesh[];
const named = (name: string) => day.group.getObjectByName(name) as THREE.InstancedMesh;
const line = layout.network.edges.get(FINISH_LINE.edge)!.pointAt(FINISH_LINE.s);

describe('le jour de course à Montréal', () => {
  it('pose chaque sorte en un lot, aux places prévues', () => {
    const plan = raceDayPlan(layout);
    expect(named('race-barrier').count).toBe(plan.barriers.length);
    expect(named('race-banner').count).toBe(plan.banners.length);
    expect(named('race-flag').count).toBe(plan.flags.length);
    expect(named('race-tent').count).toBe(plan.tents.length);
    expect(named('race-banner').instanceColor).toBeTruthy();
    expect(day.group.getObjectByName('race-line')).toBeTruthy();
  });

  it('reste dans son budget : peu d’appels de dessin, moins de 80 000 triangles', () => {
    expect(meshes.length).toBeLessThanOrEqual(10);
    const triangles = meshes.reduce((n, m) => {
      const g = m.geometry;
      return n + ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * ((m as THREE.InstancedMesh).count ?? 1);
    }, 0);
    expect(triangles).toBeLessThan(80_000);
  });

  it('se construit par petites tranches : la route reste fluide au chargement', () => {
    const steps = buildRaceDay(layout);
    let pauses = 0;
    while (!steps.next().done) pauses++;
    expect(pauses).toBeGreaterThan(15);
  });

  it('pose la ligne sur la chaussée', () => {
    const at = day.group.getObjectByName('race-line')!;
    expect(Math.hypot(at.position.x - line.x, at.position.z - line.z)).toBeLessThan(0.1);
    const road = layout.y(layout.network.edges.get(FINISH_LINE.edge)!.altitudeAt(FINISH_LINE.s), line.x, line.z);
    expect(at.position.y - road).toBeGreaterThan(0.04);
    expect(at.position.y - road).toBeLessThan(0.08);
  });

  it('ne se dessine qu’autour de la ligne', () => {
    day.update(line.x, line.z);
    expect(day.group.visible).toBe(true);
    day.update(line.x + 600, line.z);
    expect(day.group.visible).toBe(false);
    day.update(line.x + 200, line.z);
    expect(day.group.visible).toBe(true);
  });
});
