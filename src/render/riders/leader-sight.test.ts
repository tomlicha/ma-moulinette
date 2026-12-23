import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { LeaderSight } from './leader-sight';

/** Caméra en (0, 2, 0) regardant vers +x : la droite de l’écran est vers +z. */
function camera() {
  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.3, 4000);
  cam.position.set(0, 2, 0);
  cam.lookAt(10, 2, 0);
  cam.updateMatrixWorld();
  return cam;
}

const who = (x: number, z = 0) => ({ name: 'Lucie', x, y: 1.5, z });
const self = { x: 0, z: 0 };

describe('LeaderSight', () => {
  it('rien quand il est à l’écran', () => {
    expect(new LeaderSight().look(who(20), true, self, camera())).toBeUndefined();
  });

  it('dit le cap et la distance : derrière, à droite', () => {
    expect(Math.abs(new LeaderSight().look(who(-40), true, self, camera())!.bearingDeg)).toBeCloseTo(180, 0);
    const right = new LeaderSight().look(who(0, 30), true, self, camera())!;
    expect(right.bearingDeg).toBeCloseTo(90, 0);
    expect(right.distanceM).toBeCloseTo(30);
    expect(right.name).toBe('Lucie');
  });

  it('devant mais trop loin pour être dessiné : il reste hors de vue', () => {
    expect(new LeaderSight().look(who(400), false, self, camera())!.bearingDeg).toBeCloseTo(0, 0);
  });

  it('ne clignote pas au bord', () => {
    const sight = new LeaderSight();
    const cam = camera(); // demi-champ horizontal ≈ 44,6°, soit z ≈ 19,7 à x = 20
    expect(sight.look(who(20, 18.7), true, self, cam)).toBeUndefined(); // |x| ≈ 0,95, encore dedans
    expect(sight.look(who(20, 22), true, self, cam)).toBeDefined();
    expect(sight.look(who(20, 18.7), true, self, cam)).toBeDefined(); // reste dehors
    expect(sight.look(who(20, 15), true, self, cam)).toBeUndefined();
  });
});
