import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { OBJECTS, ROOM } from '../../domain/garage/layout';
import { buildGarageRoom } from './garage-room';

const canvas = () => ({ width: 8, height: 8 }) as HTMLCanvasElement;
const room = () => buildGarageRoom({ board: canvas(), blankBoard: canvas(), poster: canvas(), screen: canvas() });

/** Les maillages que la caméra peut dessiner : affichés, ainsi que tous leurs parents. */
function drawn(root: THREE.Object3D): number {
  let n = 0;
  root.traverseVisible((o) => (o as THREE.Mesh).isMesh && n++);
  return n;
}

describe('décor du garage', () => {
  it('tient en peu de maillages : un appel de dessin par pièce coûtait cher', () => {
    expect(drawn(room().root)).toBeLessThanOrEqual(45);
  });

  it('dessine le sol et les murs après les meubles : réunie d’un bloc, la pièce se coloriait deux fois', () => {
    const r = room();
    r.root.updateMatrixWorld(true);
    const late: number[] = [];
    const early: number[] = [];
    r.root.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
      // La coque : les très grandes surfaces (sol, allée, murs).
      (o.parent!.renderOrder > 0 ? late : early).push(Math.max(size.x * size.y, size.x * size.z, size.y * size.z));
    });
    expect(Math.min(...late)).toBeGreaterThan(5);
    expect(late.length).toBeGreaterThan(0);
  });

  it('la verrière couvre la pièce sans dépasser derrière le mur du fond', () => {
    const r = room();
    r.root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(r.roof);
    expect(b.min.y).toBeGreaterThanOrEqual(ROOM.height - 0.1);
    expect(b.min.z).toBeGreaterThanOrEqual(ROOM.back - 0.15);
    expect(b.min.x).toBeLessThanOrEqual(-ROOM.halfWidth + 0.1);
    expect(b.max.x).toBeGreaterThanOrEqual(ROOM.halfWidth - 0.1);
  });

  it('les trophées tiennent en un maillage, remplacé et non empilé', () => {
    const r = room();
    const empty = drawn(r.root);
    r.setTrophies({ gold: 1, silver: 2, medals: 5, done: 8, total: 22 });
    r.setTrophies({ gold: 3, silver: 0, medals: 2, done: 5, total: 22 });
    expect(drawn(r.root)).toBe(empty + 1);
    r.setTrophies({ gold: 0, silver: 0, medals: 0, done: 0, total: 22 });
    expect(drawn(r.root)).toBe(empty);
  });

  it('trace le tableau en le découvrant de gauche à droite, sans le repeindre', () => {
    const r = room();
    const { mesh, texture } = r.board;
    const box = () => {
      r.root.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(mesh);
    };
    r.revealBoard(1);
    const full = box();
    const version = texture.version;
    r.revealBoard(0.25);
    const part = box();
    expect(part.min.x).toBeCloseTo(full.min.x);
    expect(part.max.x - part.min.x).toBeCloseTo((full.max.x - full.min.x) / 4);
    expect(texture.repeat.x).toBeCloseTo(0.25);
    expect(texture.version).toBe(version);
    expect(full.max.x).toBeLessThanOrEqual(OBJECTS.board.max[0]);
    r.revealBoard(0);
    expect(mesh.visible).toBe(false);
  });

  it('laisse mobiles les portes du placard, la porte du garage', () => {
    const r = room();
    const closed = drawn(r.root);
    r.setDoor(1);
    expect(drawn(r.root)).toBeLessThan(closed); // des lames sont passées derrière le linteau
    r.setDoor(0);
    expect(drawn(r.root)).toBe(closed);
    expect(r.lockerDoors[0].children.length).toBeGreaterThan(0);
  });

  it('le vélo et les chaussures sont toujours là : seule la pastille change', () => {
    const r = room();
    const before = drawn(r.root);
    r.setConnected({ bike: true, shoes: true });
    expect(drawn(r.root)).toBe(before);
  });
});
