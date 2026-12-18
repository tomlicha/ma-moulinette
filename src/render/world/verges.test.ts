import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { Journey } from '../../domain/sim/journey';
import { CHUNK_M, chunkKey } from './terrain';
import { roadSpans, strewVerges, type Batch } from './verges';
import { ROAD_HALF, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const spans = roadSpans(layout, CHUNK_M);
const free = () => false;

/** Chaque objet d'un lot : sa place et son épaisseur. */
function items(batch: Batch) {
  const m = new THREE.Matrix4();
  const out: { x: number; z: number; thick: number }[] = [];
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  for (let i = 0; i < batch.matrices.length; i += 16) {
    m.fromArray(batch.matrices, i).decompose(position, new THREE.Quaternion(), scale);
    out.push({ x: position.x, z: position.z, thick: scale.y });
  }
  return out;
}
const isLeaf = (o: { thick: number }) => o.thick < 0.01;

/** Le semis du morceau qui contient le point à `m` mètres du départ du parcours `course`. */
function at(course: string, m: number, density = 1) {
  const journey = new Journey(layout.network, course);
  for (let x = 0; x <= m; x += 10) journey.update(x);
  const p = journey.pointAt(m);
  return around(p.x, p.z, density);
}
function around(x: number, z: number, density = 1, blocked: (x: number, z: number) => boolean = free) {
  return strewVerges(layout, spans, Math.floor(x / CHUNK_M), Math.floor(z / CHUNK_M), { density, blocked });
}
const onEdge = (id: string, s: number) => layout.network.edges.get(id)!.pointAt(s);

describe('abords semés le long des routes', () => {
  it('range les tronçons par morceau', () => {
    const p = onEdge('vallee', 600);
    expect(spans.get(chunkKey(Math.floor(p.x / CHUNK_M), Math.floor(p.z / CHUNK_M)))!.length).toBeGreaterThan(0);
  });

  it('sème des cailloux et une lisière, les mêmes à chaque chargement', () => {
    const a = at('col', 600);
    expect(a.pebble.matrices.length).toBeGreaterThan(0);
    expect(a.tuft.matrices.length).toBeGreaterThan(0);
    expect(a.pebble.colors.length).toBe((a.pebble.matrices.length / 16) * 3);
    expect(at('col', 600)).toEqual(a);
  });

  it('ne pose aucun caillou sur une chaussée, carrefours compris', () => {
    let checked = 0;
    for (const node of layout.network.nodes.values()) {
      for (const stone of items(around(node.x, node.z).pebble).filter((o) => !isLeaf(o))) {
        expect(layout.nearestRoad(stone.x, stone.z).dist).toBeGreaterThanOrEqual(ROAD_HALF + 0.29);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('laisse tomber des feuilles sous les érables seulement', () => {
    expect(items(at('col', 3600).pebble).filter(isLeaf).length).toBeGreaterThan(20);
    expect(items(at('col', 600).pebble).filter(isLeaf)).toEqual([]);
  });

  it('ne sème rien le long d’une route qui change d’allure ou en ville', () => {
    for (const p of [onEdge('alpe-d211', 300), onEdge('montreal-parc', 300)]) {
      const semis = around(p.x, p.z);
      for (const o of [...items(semis.pebble), ...items(semis.tuft)]) {
        const hit = layout.nearestRoad(o.x, o.z);
        const id = layout.edges[hit.edge]!.id;
        expect(layout.network.characterAt(id, hit.s)).toBeUndefined();
      }
    }
  });

  it('respecte les emprises réservées', () => {
    const p = onEdge('vallee', 600);
    const semis = around(p.x, p.z, 1, () => true);
    expect(items(semis.pebble).filter((o) => !isLeaf(o))).toEqual([]);
    expect(semis.tuft.matrices).toEqual([]);
  });

  it('sème moins sur un écran tactile', () => {
    expect(at('col', 600, 0.5).tuft.matrices.length).toBeLessThan(0.7 * at('col', 600).tuft.matrices.length);
  });

  it('ne coûte que les tronçons du morceau', () => {
    at('col', 600);
    const t = performance.now();
    at('col', 600);
    expect(performance.now() - t).toBeLessThan(150);
  });
});
