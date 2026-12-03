import * as THREE from 'three/webgpu';
import type { Edge, Landmark } from '../../domain/course/network';
import type { Steps } from '../../shared/util/background';
import { ROAD_HALF, sideOf, type WorldLayout } from './world-layout';

/**
 * Les ponts des vraies routes (`Landmark` `bridge`, relevés dans OpenStreetMap) : un tablier de béton sous la chaussée,
 * un parapet de chaque côté, des piles jusqu'au lit de la rivière. La chaussée elle-même reste le ruban de la route ; le
 * sol se creuse dessous (`WorldLayout.groundAlt`, rivière `river`).
 */

/** Pas des tronçons du tablier et des parapets, en m. */
const STEP_M = 4;
/**
 * Le tablier déborde du pont relevé de cette longueur à chaque bout (les culées), en m : jusqu'où le sol, creusé sous
 * le pont, rejoint la route (`RIVER_ABUTMENT_M` au-delà de la berge).
 */
const ABUTMENT_M = 12;
/** Demi-largeur du tablier et position des parapets depuis l'axe, en m. */
const DECK_HALF_M = ROAD_HALF + 1.1;
const PARAPET_LAT_M = ROAD_HALF + 0.75;
/** Épaisseur du tablier sous la chaussée, en m. */
const DECK_THICK_M = 1.1;
/** Une pile tous les tant de mètres, si le pont est assez haut pour qu'elle se voie. */
const PIER_EVERY_M = 24;
const PIER_MIN_M = 1.5;

const COLORS = { deck: 0xa9a7a0, parapet: 0xc9c6bd, pier: 0x9a978f };

type Bridge = Extract<Landmark, { kind: 'bridge' }>;

export function* buildBridges(layout: WorldLayout): Steps<THREE.Group> {
  const group = new THREE.Group();
  const bridges = layout.network.landmarks.filter((l): l is Bridge => l.kind === 'bridge');
  if (!bridges.length) return group;
  const edgeOf = (id: string) => layout.network.edges.get(id)!;
  const mat = (hex: number) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness: 0.9 });
  // Géométries unité, étirées par instance : longueur le long de z.
  const deckGeo = new THREE.BoxGeometry(2 * DECK_HALF_M, DECK_THICK_M, 1).translate(0, -DECK_THICK_M / 2 - 0.04, 0);
  const parapetGeo = new THREE.BoxGeometry(0.35, 0.95, 1).translate(0, 0.45, 0);
  const pierGeo = new THREE.BoxGeometry(2 * DECK_HALF_M - 1.4, 1, 1.4).translate(0, -0.5, 0);
  const spans = bridges.map((b) => {
    const e = edgeOf(b.edge);
    const from = Math.max(0, b.from - ABUTMENT_M);
    const to = Math.min(e.lengthM, b.to + ABUTMENT_M);
    return { e, from, to, pieces: Math.max(1, Math.ceil((to - from) / STEP_M)) };
  });
  const total = spans.reduce((n, s) => n + s.pieces, 0);
  const lot = (geo: THREE.BufferGeometry, hex: number, count: number) => {
    const m = new THREE.InstancedMesh(geo, mat(hex), Math.max(1, count));
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.count = 0;
    return m;
  };
  const decks = lot(deckGeo, COLORS.deck, total);
  const parapets = lot(parapetGeo, COLORS.parapet, 2 * total);
  const piers = lot(pierGeo, COLORS.pier, total);
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';

  /** Le dessus de la chaussée en `s`, à `lat` de l'axe (positif à gauche). */
  const top = (e: Edge, s: number, lat: number) => {
    const p = e.pointAt(s);
    const side = sideOf(e.headingAt(s));
    return { x: p.x + side.x * lat, y: layout.y(e.altitudeAt(s), p.x, p.z), z: p.z + side.z * lat };
  };
  /** Un tronçon de `mesh` tendu de `s0` à `s1`, à `lat` de l'axe : incliné comme la pente, tourné comme la corde. */
  const span = (mesh: THREE.InstancedMesh, e: Edge, s0: number, s1: number, lat: number) => {
    const a = top(e, s0, lat);
    const b = top(e, s1, lat);
    const flat = Math.hypot(b.x - a.x, b.z - a.z);
    dummy.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    dummy.rotation.set(-Math.atan2(b.y - a.y, flat), Math.PI / 2 - Math.atan2(b.z - a.z, b.x - a.x), 0);
    dummy.scale.set(1, 1, Math.hypot(flat, b.y - a.y) + 0.05);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
  };

  for (const { e, from, to, pieces } of spans) {
    yield;
    const step = (to - from) / pieces;
    for (let k = 0; k < pieces; k++) {
      const s0 = from + k * step;
      const s1 = s0 + step;
      span(decks, e, s0, s1, 0);
      for (const side of [1, -1]) span(parapets, e, s0, s1, side * PARAPET_LAT_M);
    }
    // Les piles : sous le tablier, jusqu'au sol (le lit de la rivière ou la berge), là où il est assez bas.
    for (let s = from + PIER_EVERY_M / 2; s < to - PIER_EVERY_M / 2 + 0.1; s += PIER_EVERY_M) {
      const t = top(e, s, 0);
      const under = t.y - DECK_THICK_M - 0.04;
      const ground = layout.groundY(t.x, t.z);
      if (under - ground < PIER_MIN_M) continue;
      dummy.position.set(t.x, under, t.z);
      dummy.rotation.set(0, Math.PI / 2 - e.headingAt(s), 0);
      dummy.scale.set(1, under - ground + 1, 1);
      dummy.updateMatrix();
      piers.setMatrixAt(piers.count++, dummy.matrix);
    }
  }
  dummy.scale.set(1, 1, 1);
  group.add(decks, parapets);
  if (piers.count) group.add(piers);
  return group;
}

/** Vrai si `s` sur la route `edge` est sur un pont (culées comprises) : les glissières y laissent place au parapet. */
export function onBridge(layout: WorldLayout, edge: string, s: number): boolean {
  return layout.network.landmarks.some((l) => l.kind === 'bridge' && l.edge === edge && s >= l.from - ABUTMENT_M && s <= l.to + ABUTMENT_M);
}
