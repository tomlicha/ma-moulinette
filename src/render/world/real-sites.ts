import * as THREE from 'three/webgpu';
import type { SiteModel } from '../../domain/course/network';
import type { Steps } from '../../shared/util/background';
import { church, Kit, sign } from './places';
import { coverWithSnow, ROOF_SNOW } from './snow-cover';
import type { WinterMask } from './winter';
import { ROAD_HALF, sideOf, type RoadHit, type WorldLayout } from './world-layout';

/**
 * Les lieux réels au bord des vraies routes (`Landmark` `site`, relevés dans OpenStreetMap) : l'église de Huez, la croix
 * du mont Royal, l'oratoire Saint-Joseph, la tour de l'Université de Montréal, les panneaux d'entrée de commune… Chacun
 * à sa vraie place, façade tournée vers la route, en formes simples à facettes comme les lieux du monde inventé.
 */

const COLORS = {
  stone: 0xd8d2c4,
  limestone: 0xe6dfcf,
  brick: 0xc9a46a,
  copper: 0x6fa58c,
  slate: 0x5f6672,
  glass: 0x8fb4cc,
  steel: 0xdfe3e8,
  bronze: 0x6b5a3e,
  plinth: 0xb9b4aa,
  door: 0x5a4030,
  wood: 0x8a6a48,
  pole: 0x6e7480,
};

/** Emprise de chaque modèle : rayon où le décor ne plante rien, en m. */
export const SITE_RADIUS_M: Record<SiteModel, number> = {
  church: 17,
  chapel: 10,
  tower: 48,
  cross: 8,
  viewpoint: 18,
  dome: 45,
  campus: 40,
  monument: 6,
  'entry-fr': 0,
  'entry-qc': 0,
};

/** Profondeur des fondations : posé sur une pente, un bâtiment ne montre pas de jour dessous, en m. */
const FOUNDATION_M = 3;

function chapel(): Kit {
  const k = new Kit();
  k.box(6, 5 + FOUNDATION_M, 11, 0, -FOUNDATION_M, 0, COLORS.limestone);
  k.gable(6.6, 3.4, 11.6, 0, 5, 0, COLORS.slate);
  k.box(2.2, 9 + FOUNDATION_M, 2.2, 0, -FOUNDATION_M, 5, COLORS.limestone);
  k.add(new THREE.ConeGeometry(1.8, 4, 4, 1).rotateY(Math.PI / 4), COLORS.slate, 0, 11, 5);
  k.box(1.3, 2.3, 0.12, 0, 0, 6.15, COLORS.door);
  return k;
}

/** Un pavillon d'université : un long bâtiment à rangées de fenêtres. */
function campus(): Kit {
  const k = new Kit();
  k.box(60, 18 + FOUNDATION_M, 16, 0, -FOUNDATION_M, 0, COLORS.brick);
  k.box(61, 0.8, 17, 0, 18, 0, COLORS.limestone);
  for (let f = 0; f < 4; f++) k.box(56, 1.6, 0.12, 0, 2.5 + f * 4, 8.03, COLORS.glass);
  k.box(6, 4, 0.2, 0, 0, 8.05, COLORS.glass);
  return k;
}

/** Le pavillon Roger-Gaudry : un long corps de brique jaune et, au milieu, sa tour à gradins. */
function tower(): Kit {
  const k = campus();
  k.box(84, 14 + FOUNDATION_M, 14, 0, -FOUNDATION_M, -14, COLORS.brick);
  k.box(13, 54 + FOUNDATION_M, 13, 0, -FOUNDATION_M, 0, COLORS.brick);
  k.box(10, 8, 10, 0, 54, 0, COLORS.brick);
  k.box(7, 6, 7, 0, 62, 0, COLORS.limestone);
  for (let f = 0; f < 10; f++) k.box(4, 2.4, 0.12, 0, 20 + f * 3.6, 6.55, COLORS.glass);
  return k;
}

/** L'oratoire Saint-Joseph : la basilique, son tambour et son grand dôme de cuivre vert, sur un perron. */
function dome(): Kit {
  const k = new Kit();
  k.box(70, 6 + FOUNDATION_M, 30, 0, -FOUNDATION_M, 30, COLORS.stone); // le perron
  k.box(42, 34 + FOUNDATION_M, 62, 0, 6 - FOUNDATION_M, -4, COLORS.stone);
  k.gable(44, 9, 64, 0, 40, -4, COLORS.copper);
  for (let i = -3; i <= 3; i++) k.add(new THREE.CylinderGeometry(1, 1, 18, 8), COLORS.limestone, i * 5.5, 15, 27.5);
  k.add(new THREE.CylinderGeometry(19, 19, 16, 16), COLORS.stone, 0, 52, -6);
  k.add(new THREE.SphereGeometry(20, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), COLORS.copper, 0, 60, -6);
  k.add(new THREE.CylinderGeometry(3, 3, 8, 8), COLORS.copper, 0, 83, -6);
  k.box(0.8, 7, 0.8, 0, 87, -6, COLORS.steel).box(4, 0.8, 0.8, 0, 91.5, -6, COLORS.steel);
  return k;
}

/** La croix du mont Royal : 31 m d'acier en treillis, sur son socle. */
function cross(): Kit {
  const k = new Kit();
  k.box(4, 1.5 + FOUNDATION_M, 4, 0, -FOUNDATION_M, 0, COLORS.plinth);
  k.box(1.8, 31, 1.8, 0, 1.5, 0, COLORS.steel);
  k.box(11, 1.8, 1.8, 0, 22, 0, COLORS.steel);
  return k;
}

/** Un belvédère : une terrasse de pierre, son parapet du côté du vide, des bancs. */
function viewpoint(): Kit {
  const k = new Kit();
  k.box(30, 0.6 + FOUNDATION_M, 16, 0, -FOUNDATION_M, 0, COLORS.stone);
  // Le parapet, du côté opposé à la route (-z) et sur les flancs.
  k.box(30, 1.1, 0.5, 0, 0.6, -7.75, COLORS.limestone);
  for (const sx of [-1, 1]) k.box(0.5, 1.1, 16, sx * 14.75, 0.6, 0, COLORS.limestone);
  for (const x of [-9, -3, 3, 9]) k.box(2, 0.45, 0.6, x, 0.6, -5.5, COLORS.wood);
  for (const x of [-12, 12]) {
    k.add(new THREE.CylinderGeometry(0.08, 0.1, 4.5, 6), COLORS.pole, x, 2.85, 6.5);
    k.add(new THREE.SphereGeometry(0.3, 6, 4), COLORS.steel, x, 5.2, 6.5);
  }
  return k;
}

/** Un monument : socle, fût, et au sommet une forme de bronze. */
function monument(): Kit {
  const k = new Kit();
  k.box(5, 1.6 + FOUNDATION_M, 5, 0, -FOUNDATION_M, 0, COLORS.plinth);
  k.box(3, 2.5, 3, 0, 1.6, 0, COLORS.limestone);
  k.add(new THREE.CylinderGeometry(0.7, 0.9, 7, 8), COLORS.limestone, 0, 7.6, 0);
  k.add(new THREE.IcosahedronGeometry(1.1, 0), COLORS.bronze, 0, 12.2, 0);
  return k;
}

const MODELS: Partial<Record<SiteModel, () => Kit>> = { church, chapel, tower, dome, cross, viewpoint, monument, campus };

/** Le panneau d'entrée de commune : à la française, blanc bordé de rouge, lettres noires ; au Québec, vert et blanc. */
function entryPanel(name: string, model: SiteModel): THREE.Mesh {
  const lines = [name.toUpperCase()];
  return model === 'entry-fr' ? sign(lines, 2.6, 0.9, 0xffffff, '#14171a', '#c8102e') : sign(lines, 2.6, 0.9, 0x1d6b40);
}

/** Les sites réels, par étapes : un à la fois. `clearings` reçoit l'emprise de chacun. */
export function* buildRealSites(layout: WorldLayout, clearings: { x: number; z: number; r: number }[], winter?: WinterMask): Steps<THREE.Group> {
  const group = new THREE.Group();
  const k = new Kit();
  const hit: RoadHit = { dist: Infinity, alt: 0, edge: -1, s: 0 };
  const pole = new THREE.MeshStandardNodeMaterial({ color: COLORS.pole, roughness: 0.6 });
  for (const l of layout.network.landmarks) {
    if (l.kind !== 'site') continue;
    yield;
    const e = layout.network.edges.get(l.edge)!;
    if (l.model === 'entry-fr' || l.model === 'entry-qc') {
      // Au bord droit de la chaussée dans le sens de la route : `name` face à qui arrive, `back` au dos.
      const h = e.headingAt(l.s);
      const p = e.pointAt(l.s);
      const side = sideOf(h);
      const lat = -(ROAD_HALF + 3);
      const x = p.x + side.x * lat;
      const z = p.z + side.z * lat;
      const y = layout.groundY(x, z);
      // Deux panneaux dos à dos, face à la route (normale le long d'elle) : celui d'avant pour qui arrive dans le sens
      // de la route, celui d'après pour qui arrive en sens inverse.
      const front = entryPanel(l.name, l.model);
      const back = entryPanel(l.back ?? l.name, l.model);
      for (const [panel, along] of [[front, -0.05], [back, 0.05]] as const) {
        panel.position.set(x + Math.cos(h) * along, y + 2.1, z + Math.sin(h) * along);
        panel.rotation.y = Math.PI / 2 - h;
        group.add(panel);
      }
      for (const sx of [-1, 1]) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).translate(0, 1.3, 0), pole);
        mast.position.set(x + side.x * sx * 0.9, y - 0.1, z + side.z * sx * 0.9);
        group.add(mast);
      }
      continue;
    }
    const model = MODELS[l.model];
    if (!model) continue;
    // À sa vraie place ; trop près de la chaussée (le centre d'un bâtiment relevé à 20 m de l'axe), il recule.
    const r = SITE_RADIUS_M[l.model];
    let { x, z } = l;
    layout.nearestRoad(x, z, hit);
    const need = ROAD_HALF + 4 + r * 0.6;
    if (hit.dist < need) {
      const q = layout.edges[hit.edge]?.pointAt(hit.s);
      if (q) {
        const d = Math.max(hit.dist, 0.01);
        x = q.x + ((x - q.x) / d) * need;
        z = q.z + ((z - q.z) / d) * need;
      }
    }
    const toward = e.pointAt(l.s);
    const yaw = Math.atan2(toward.x - x, toward.z - z);
    k.place(model(), x, layout.groundY(x, z), z, yaw);
    clearings.push({ x, z, r });
  }
  if (!k.isEmpty) {
    const mesh = k.mesh();
    if (winter) coverWithSnow(mesh.material as THREE.MeshStandardNodeMaterial, winter, ROOF_SNOW); // toits et corniches, en hiver
    group.add(mesh);
  }
  return group;
}
