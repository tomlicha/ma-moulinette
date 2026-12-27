import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { buildSegmentArches, SEGMENT_ARCH_REACH_M, segmentMarks } from './segment-arches';
import { WorldLayout } from './world-layout';

const edges = new Set(COL_DES_ERABLES.edges.keys());
const marksOf = (id: string) => segmentMarks(edges).filter((m) => m.segmentId === id);

describe('les arches des segments', () => {
  it('une au départ et une à l’arrivée, avec leur texte', () => {
    expect(marksOf('mur')).toEqual([
      { segmentId: 'mur', at: 'start', edgeId: 'mur', s: 590, forward: true, text: 'DÉPART · Le Mur · 1,3 km · 7,3 %' },
      { segmentId: 'mur', at: 'finish', edgeId: 'mur', s: 1890, forward: true, text: 'ARRIVÉE · Le Mur' },
    ]);
    expect(marksOf('sprint-vallee')[0]!.text).toBe('DÉPART · Sprint de la Vallée · 300 m');
  });

  it('une seule pour le tour de vélodrome, départ et arrivée à la fois', () => {
    expect(marksOf('tour-velodrome')).toEqual([{ segmentId: 'tour-velodrome', at: 'lap', edgeId: 'velodrome-piste-2', s: 0, forward: true, text: 'TOUR · DÉPART / ARRIVÉE' }]);
  });

  it('seulement les segments du monde affiché', () => {
    expect(segmentMarks(new Set(['mur']))).toHaveLength(2);
  });

  const layout = new WorldLayout(COL_DES_ERABLES);
  const arches = buildSegmentArches(layout);

  it('une arche par marque, peu d’objets à dessiner, visible de loin seulement jusqu’à 600 m', () => {
    expect(SEGMENT_ARCH_REACH_M).toBe(600);
    // Le vélodrome a déjà son portique d’arrivée et sa ligne : pas d’arche en plus pour le tour.
    expect(arches.children).toHaveLength(segmentMarks(edges).filter((m) => m.at !== 'lap').length);
    for (const arch of arches.children) {
      expect(arch.userData.reachM).toBe(600);
      const meshes = arch.children as THREE.Mesh[];
      expect(meshes.length).toBeLessThanOrEqual(3);
      for (const mesh of meshes) expect(Array.isArray(mesh.material)).toBe(false);
    }
  });

  it('le texte fait face à qui arrive, et la ligne est peinte sur la route', () => {
    arches.updateMatrixWorld(true);
    const arch = arches.children.find((c) => c.name === 'segment-start-mur')!;
    const edge = COL_DES_ERABLES.edges.get('mur')!;
    const heading = edge.headingAt(590);
    const travel = new THREE.Vector3(Math.cos(heading), 0, Math.sin(heading));
    const face = arch.getObjectByName('text') as THREE.Mesh;
    const normal = new THREE.Vector3().fromBufferAttribute(face.geometry.getAttribute('normal'), 0).transformDirection(face.matrixWorld);
    expect(normal.dot(travel)).toBeLessThan(-0.9);
    const line = arch.getObjectByName('line') as THREE.Mesh;
    const box = new THREE.Box3().setFromObject(line);
    const p = edge.pointAt(590);
    const y = layout.roadY('mur', edge.altitudeAt(590), p.x, p.z);
    expect(box.min.y).toBeGreaterThan(y - 0.2);
    expect(box.max.y).toBeLessThan(y + 0.3);
  });
});
