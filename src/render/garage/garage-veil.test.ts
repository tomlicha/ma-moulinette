import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { GarageOutside } from './garage-outside';
import { buildGarageRoom } from './garage-room';

const canvas = () => ({ width: 8, height: 8 }) as HTMLCanvasElement;

describe('voiles transparents du garage', () => {
  it('se dessinent tous avec le même programme : chacun le sien allongeait le démarrage', () => {
    const room = buildGarageRoom({ board: canvas(), blankBoard: canvas(), poster: canvas(), screen: canvas(), records: canvas(), wall: [canvas(), canvas(), canvas(), canvas()] });
    const outside = new GarageOutside();
    const shapes = new Set<string>();
    let veils = 0;
    for (const root of [room.root, outside.group]) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const m = mesh.material as THREE.MeshBasicMaterial | undefined;
        if (!mesh.isMesh || !m?.transparent) return;
        veils++;
        // Deux faces, mais une passe : three.js en ferait deux, un appel de dessin de plus par voile.
        expect(m.forceSinglePass).toBe(true);
        const attributes = Object.keys(mesh.geometry.attributes).sort().map((k) => `${k}${mesh.geometry.attributes[k]!.itemSize}`);
        shapes.add(JSON.stringify([m.type, m.vertexColors, !!m.map, m.side, m.depthWrite, !!mesh.geometry.index, attributes]));
      });
    }
    expect(veils).toBe(5); // dont la façade de la vitrine
    expect([...shapes]).toHaveLength(1);
  });

  it('les ombres de contact s’effacent vers leur bord, sans image', () => {
    const room = buildGarageRoom({ board: canvas(), blankBoard: canvas(), poster: canvas(), screen: canvas(), records: canvas(), wall: [canvas(), canvas(), canvas(), canvas()] });
    const shadows = room.shadows.geometry;
    const color = shadows.getAttribute('color');
    const alphas = Array.from({ length: color.count }, (_, i) => color.getW(i));
    expect(Math.min(...alphas)).toBe(0);
    expect(Math.max(...alphas)).toBeCloseTo(0.4);
  });
});
