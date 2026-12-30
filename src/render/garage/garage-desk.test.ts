import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { centerOf, DESK, OBJECTS, SCREEN_FACE, SPOTS } from '../../domain/garage/layout';
import { computerFrame, garageCamera } from './garage-camera';
import { buildGarageRoom } from './garage-room';

const canvas = () => ({ width: 8, height: 8 }) as HTMLCanvasElement;
const room = () => {
  const r = buildGarageRoom({ board: canvas(), blankBoard: canvas(), poster: canvas(), screen: canvas(), records: canvas(), wall: [canvas(), canvas(), canvas(), canvas()] });
  r.root.updateMatrixWorld(true);
  return r;
};

const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));

/** Le premier objet affiché que voit la caméra placée en `from` en regardant le point `to`. */
function seen(root: THREE.Object3D, from: { x: number; y: number; z: number }, to: [number, number, number]) {
  const origin = new THREE.Vector3(from.x, from.y, from.z);
  const ray = new THREE.Raycaster(origin, new THREE.Vector3(...to).sub(origin).normalize());
  return ray.intersectObject(root, true).find((hit) => shown(hit.object))!;
}

describe('le coin bureau', () => {
  it.each([['desktop', 1280 / 800], ['ipad', 1194 / 834], ['iphone13', 844 / 390]])('%s : rien ne masque la dalle vue de près', (_, aspect) => {
    const r = room();
    r.newsDot.visible = false; // cachée tant que l'ordinateur est ouvert (composition/garage-kit.ts)
    const { min, max } = SCREEN_FACE;
    const masked: string[] = [];
    for (const u of [0.02, 0.25, 0.5, 0.75, 0.98])
      for (const v of [0.02, 0.5, 0.98]) {
        const at: [number, number, number] = [min[0] + (max[0] - min[0]) * u, min[1] + (max[1] - min[1]) * v, min[2]];
        if (seen(r.root, computerFrame(aspect as number).position, at).object !== r.screen.mesh) masked.push(`${u} ${v}`);
      }
    expect(masked).toEqual([]);
  });

  it.each([['desktop', 1280 / 800], ['iphone13', 844 / 390]])('%s : de loin, l’enveloppe des nouveautés reste dégagée', (_, aspect) => {
    const r = room();
    r.newsDot.visible = false;
    const [x, , z] = centerOf(OBJECTS.envelope);
    const hit = seen(r.root, garageCamera(aspect as number).position, [x, DESK.max[1] + 0.012, z]);
    expect(Math.hypot(hit.point.x - x, hit.point.z - z)).toBeLessThan(0.04);
    expect(hit.point.y).toBeLessThan(DESK.max[1] + 0.03);
  });

  it('l’écran tient sur un pied qu’on voit, au-dessus du plateau', () => {
    expect(OBJECTS.computer.min[1] - DESK.max[1]).toBeGreaterThanOrEqual(0.045);
  });

  it('laisse sa place au coureur venu à l’ordinateur : rien à hauteur de buste', () => {
    const v = new THREE.Vector3();
    const near: string[] = [];
    room().root.traverse((o) => {
      const at = (o as THREE.Mesh).geometry?.getAttribute('position');
      if (!at) return;
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
        if (v.y > 0.8 && v.y < 1.9 && Math.hypot(v.x - SPOTS.computer.x, v.z - SPOTS.computer.z) < 0.22) near.push(v.toArray().map((n) => n.toFixed(2)).join(' '));
      }
    });
    expect(near).toEqual([]);
  });

  it('reste léger : le décor entier sous 7 500 triangles (3 900 avant le coin bureau)', () => {
    let triangles = 0;
    room().root.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (g) triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    });
    expect(triangles).toBeLessThan(7_500);
  });
});
