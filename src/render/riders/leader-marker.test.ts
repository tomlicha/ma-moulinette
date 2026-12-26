import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { RemoteRiderView } from '../../infra/net/world-client';
import { LeaderCrown } from './leader-crown';
import { LeaderMarker } from './leader-marker';
import { LeaderSight } from './leader-sight';

function camera() {
  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.3, 4000);
  cam.position.set(0, 2, 0);
  cam.lookAt(10, 2, 0);
  cam.updateMatrixWorld();
  return cam;
}

const marker = () => new LeaderMarker(new LeaderCrown(new THREE.Texture()), new LeaderSight());
const lucie = (x: number): RemoteRiderView => ({
  slot: 2, name: 'Lucie', d: 0, point: { x, y: 0, z: 0, heading: 0, edgeId: 'e' }, gradePct: 0, speedMs: 5, cadenceRpm: 80, powerW: 150, riding: true, figure: 'm', sport: 'bike', outfit: {}, activity: 'free',
});
/** Lucie dessinée, la tête à 1,5 m à l’aplomb de `x`. */
const drawnAt = (x: number) => ({ headOf: (_slot: number, out: THREE.Vector3) => out.set(x, 1.5, 0) });
const notDrawn = { headOf: () => undefined };

describe('LeaderMarker', () => {
  it('coiffe le meneur en vue et dit où poser son nom', () => {
    const m = marker();
    const out = m.update(0, 2, [lucie(20)], drawnAt(20), new THREE.Vector3(), camera());
    expect(m.object.visible).toBe(true);
    expect(out.tag!.slot).toBe(2);
    expect(out.tag!.topY).toBeGreaterThan(2);
    expect(out.beacon).toBeUndefined();
  });

  it('non dessiné, il n’a pas de couronne mais on sait où il est', () => {
    const m = marker();
    const out = m.update(0, 2, [lucie(-300)], notDrawn, new THREE.Vector3(), camera());
    expect(m.object.visible).toBe(false);
    expect(out.tag).toBeUndefined();
    expect(out.beacon!.distanceM).toBeCloseTo(300);
  });

  it('s’efface quand le meneur n’est plus reçu, ou quand il n’y en a pas à repérer', () => {
    const m = marker();
    m.update(0, 2, [lucie(20)], drawnAt(20), new THREE.Vector3(), camera());
    expect(m.update(0, 2, [], notDrawn, new THREE.Vector3(), camera())).toEqual({});
    expect(m.object.visible).toBe(false);
    expect(m.update(0, undefined, [lucie(20)], drawnAt(20), new THREE.Vector3(), camera())).toEqual({});
  });

  it('dans le peloton, derrière moi, aucun chevron ne le cherche', () => {
    const m = marker();
    const out = m.update(0, 2, [{ ...lucie(-5), inPack: true }], notDrawn, new THREE.Vector3(), camera());
    expect(out.beacon).toBeUndefined();
    // Sorti du peloton, loin derrière : le chevron revient.
    expect(m.update(0, 2, [lucie(-300)], notDrawn, new THREE.Vector3(), camera()).beacon).toBeDefined();
  });
});
