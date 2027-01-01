import { decimalMark, tr } from '../../shared/i18n/tr';
import * as THREE from 'three/webgpu';
import type { Steps } from '../../shared/util/background';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Edge, Landmark } from '../../domain/course/network';
import { bends, ramps } from '../../domain/course/road-features';
import { onBridge } from './bridges';
import { cityMouths, inMouth } from './cross-streets';
import { cityStreetStretches, inStreet } from './street-stretches';
import { gradeSign } from './grade-sign';
import { sign } from './places';
import { RoadsideLots } from './roadside-lots';
import { forwardOf, ROAD_HALF, sideOf, type WorldLayout } from './world-layout';

/**
 * Le mobilier du bord de route : des piquets réguliers qui donnent la vitesse à l'œil, une borne à chaque kilomètre,
 * à chaque carrefour un poteau qui nomme les routes qui en partent, un panneau de pente au pied de chaque rampe et un
 * parapet de pierre à l'extérieur des virages serrés.
 */

/** Écart entre deux piquets, et entre deux bornes, en m. */
/** Pas de la boucle d'une route entre deux pauses (piquets, blocs de parapet) : la tranche reste sous 5 ms. */
const STEPS_PER_SLICE = 100;
const POST_EVERY_M = 50;
const STONE_EVERY_M = 1000;
/** Rien dans la zone d'un carrefour, en m depuis le nœud. */
const JUNCTION_CLEAR_M = 22;
/** Distance du poteau indicateur au centre du carrefour, en m. */
const SIGNPOST_M = 16.5;
/** Distance des piquets à l'axe de la route, en m. */
const POST_LAT_M = ROAD_HALF + 1.5;

/** Parapet : distance à l'axe, pas entre deux blocs le long de l'axe, et débord avant et après le virage, en m. */
const WALL_LAT_M = ROAD_HALF + 1.7;
const WALL_STEP_M = 2.4;
const WALL_LEAD_M = 20;
/** Panneau de pente : distance de son milieu à l'axe, en m. */
const GRADE_SIGN_LAT_M = ROAD_HALF + 2.9;

const COLORS = {
  post: 0xf4f4f0,
  band: 0x20242c,
  stone: 0xf1efe6,
  cap: 0xf2c230,
  pole: 0x6e7480,
  panel: 0x1f3a5f,
  wall: 0xcbc4b4,
  coping: 0xe8e2d4,
};

/** Fond des formes colorées en une seule géométrie : la couleur est portée par les sommets. */
function colored(parts: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  return mergeGeometries(
    parts.map(([geo, hex]) => {
      const g = geo.index ? geo.toNonIndexed() : geo;
      g.deleteAttribute('uv');
      const c = new THREE.Color(hex);
      const n = g.getAttribute('position').count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    }),
  )!;
}

/** Un tronçon de parapet : de `from` à `to` sur la route, du côté `side` (+1 à gauche dans le sens de la route). */
interface Wall {
  from: number;
  to: number;
  side: 1 | -1;
}

/**
 * Le bord des routes par étapes, une route (ou un carrefour) à la fois. `baked` : les instances précalculées des lots
 * (`baked-roadside.ts`) ; sans elles, tout se calcule. Les lots se retrouvent dans `group.userData.lots`.
 */
export function* buildRoadside(layout: WorldLayout, baked?: ArrayBuffer): Steps<THREE.Group> {
  const group = new THREE.Group();
  const lots = new RoadsideLots(baked);
  group.userData.lots = lots.made;
  const dummy = new THREE.Object3D();
  // La piste d'un vélodrome n'a ni piquets, ni bornes, ni parapets : elle a son mur.
  const edges = layout.edges.filter((e) => e.def.surface !== 'track');
  /** La route `e` passe-t-elle dans un vélodrome en `s` (sa rampe d'accès) ? On n'y pose rien. */
  const inVelodrome = (e: (typeof edges)[number], s: number) => {
    const p = e.pointAt(s);
    return layout.underVelodrome(p.x, p.z);
  };

  // Parapets : à l'extérieur de chaque virage serré, là où l'on sortirait de la route. Une route qui tourne à droite a
  // son extérieur à gauche.
  const walls = new Map<string, Wall[]>();
  for (const e of lots.replaying ? [] : edges) {
    walls.set(
      e.id,
      bends(e)
        .map((b): Wall => ({
          from: Math.max(JUNCTION_CLEAR_M, b.from - WALL_LEAD_M),
          to: Math.min(e.lengthM - JUNCTION_CLEAR_M, b.to + WALL_LEAD_M),
          side: b.turn,
        }))
        .filter((w) => w.to > w.from),
    );
  }
  // Les rues de Montréal ont leur bordure et leurs voitures garées : ni parapet, ni borne sur la chaussée.
  const streets = lots.replaying ? [] : cityStreetStretches(layout);
  const mouths = cityMouths(layout, streets);
  const walled = (id: string, s: number, side: number) => walls.get(id)!.some((w) => w.side === side && s >= w.from - 2 && s <= w.to + 2);

  // Piquets blancs à bande sombre, des deux côtés.
  const postGeo = colored([
    [new THREE.BoxGeometry(0.12, 1.0, 0.06).translate(0, 0.5, 0), COLORS.post],
    [new THREE.BoxGeometry(0.125, 0.16, 0.065).translate(0, 0.74, 0), COLORS.band],
  ]);
  // Borne kilométrique : un corps blanc, une tête jaune arrondie.
  const stoneGeo = colored([
    [new THREE.BoxGeometry(0.5, 0.5, 0.3).translate(0, 0.25, 0), COLORS.stone],
    [new THREE.CylinderGeometry(0.25, 0.25, 0.3, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, 0.5, 0), COLORS.cap],
  ]);
  const posts = lots.lot('posts', postGeo, edges.reduce((n, e) => n + 2 * (Math.floor(e.lengthM / POST_EVERY_M) + 1), 0), false);
  const stones = lots.lot('stones', stoneGeo, edges.reduce((n, e) => n + Math.floor(e.lengthM / STONE_EVERY_M) + 1, 0), true);
  const put = (mesh: THREE.InstancedMesh, e: (typeof edges)[number], s: number, lat: number) => {
    if (inVelodrome(e, s)) return;
    const p = e.pointAt(s);
    const h = e.headingAt(s);
    const side = sideOf(h);
    dummy.position.set(p.x + side.x * lat, layout.y(e.altitudeAt(s), p.x, p.z) - 0.04, p.z + side.z * lat);
    dummy.rotation.set(0, Math.PI / 2 - h, 0); // la face large regarde le long de la route
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
  };
  const character = (e: (typeof edges)[number], s: number) => layout.network.characterAt(e.id, s);
  for (const e of lots.replaying ? [] : edges) {
    yield;
    for (let s = JUNCTION_CLEAR_M, n = 0; s <= e.lengthM - JUNCTION_CLEAR_M; s += POST_EVERY_M) {
      if (++n % STEPS_PER_SLICE === 0) yield; // une grande route : on rend la main en chemin
      // Ni piquets le long d'une glissière (voie rapide) ni d'un trottoir (en ville).
      if (['highway', 'ramp', 'town'].includes(character(e, s) ?? '')) continue;
      // Le parapet remplace le piquet de son côté.
      if (!walled(e.id, s, 1)) put(posts, e, s, POST_LAT_M);
      if (!walled(e.id, s, -1)) put(posts, e, s, -POST_LAT_M);
    }
    for (let s = STONE_EVERY_M; s <= e.lengthM - JUNCTION_CLEAR_M; s += STONE_EVERY_M) if (!inMouth(mouths, e.id, -1, s + 12, 1)) put(stones, e, s + 12, -(inStreet(streets, e.id, s + 12) ? STREET_POLE_LAT_M : ROAD_HALF + 2.1));
  }
  group.add(posts, stones);

  // Blocs du parapet : une pierre taillée et son couronnement plus clair, posés bout à bout avec un jour entre deux.
  const blockGeo = colored([
    [new THREE.BoxGeometry(2.05, 0.74, 0.46).translate(0, 0.25, 0), COLORS.wall],
    [new THREE.BoxGeometry(2.15, 0.12, 0.56).translate(0, 0.68, 0), COLORS.coping],
  ]);
  const blockCount = [...walls.values()].reduce((n, list) => n + list.reduce((k, w) => k + Math.floor((w.to - w.from) / WALL_STEP_M) + 1, 0), 0);
  const blocks = lots.lot('blocks', blockGeo, blockCount, true);
  const shade = new THREE.Color();
  for (const e of lots.replaying ? [] : edges) {
    yield;
    let laid = 0;
    for (const w of walls.get(e.id)!) {
      for (let s = w.from; s <= w.to; s += WALL_STEP_M) {
        if (++laid % STEPS_PER_SLICE === 0) yield;
        if (inStreet(streets, e.id, s)) continue;
        const p = e.pointAt(s);
        const h = e.headingAt(s);
        const side = sideOf(h);
        const x = p.x + side.x * w.side * WALL_LAT_M;
        const z = p.z + side.z * w.side * WALL_LAT_M;
        // Posé sur le sol, sans jamais flotter au-dessus de la chaussée ni s'y enfoncer de plus d'une demi-hauteur.
        const road = layout.y(e.altitudeAt(s), p.x, p.z);
        // Un parapet retient du vide : contre un talus qui monte (l'extérieur d'un virage taillé dans la montagne), il
        // n'a rien à faire, et se lisait comme un objet posé au bord de la chaussée.
        const at = (lat: number) => layout.groundY(p.x + side.x * w.side * lat, p.z + side.z * w.side * lat);
        if (at(WALL_LAT_M + 4) > road + 1 || at(WALL_LAT_M + 10) > road + 2) continue;
        dummy.position.set(x, Math.min(road, Math.max(road - 0.3, layout.groundY(x, z))) - 0.06, z);
        dummy.rotation.set(0, -h, 0); // le long du bloc suit la route
        dummy.updateMatrix();
        const k = blocks.count++;
        blocks.setMatrixAt(k, dummy.matrix);
        // Chaque pierre a sa teinte : le mur ne se lit pas comme une bande unie.
        blocks.setColorAt(k, shade.setScalar(0.88 + 0.14 * (((k * 2654435761) >>> 0) / 4294967296)));
      }
    }
  }
  if (blocks.count) group.add(blocks);

  group.add(yield* buildStretchFurniture(layout, edges, dummy, lots));

  const pole = new THREE.MeshStandardNodeMaterial({ color: COLORS.pole, roughness: 0.6 });

  // Panneaux de pente : au pied de chaque rampe, à droite de celui qui monte. Le panneau donne la pente moyenne réelle
  // (celle que sent le home-trainer) et la longueur de la rampe.
  for (const e of edges) {
    yield;
    for (const r of ramps(e)) {
      const up = r.gradePct > 0;
      const s = Math.min(Math.max(up ? r.from : r.to, JUNCTION_CLEAR_M + 6), e.lengthM - JUNCTION_CLEAR_M - 6);
      const p = e.pointAt(s);
      const h = e.headingAt(s);
      const side = sideOf(h);
      const lat = (up ? -1 : 1) * GRADE_SIGN_LAT_M; // `sideOf` pointe à gauche de la route
      const x = p.x + side.x * lat;
      const z = p.z + side.z * lat;
      const y = layout.y(e.altitudeAt(s), p.x, p.z);
      const board = gradeSign(r.gradePct, r.to - r.from, pole);
      board.position.set(x, y, z);
      board.rotation.y = Math.PI / 2 - h; // face à la route, lisible dans les deux sens
      group.add(board);
    }
  }

  // Poteaux indicateurs : dans le plus grand angle libre du carrefour, une flèche par route.
  for (const node of layout.network.nodes.values()) {
    yield;
    if (layout.underVelodrome(node.x, node.z)) continue;
    // Ni dans le ciel, ni au pied d'un ascenseur : la plateforme y tient lieu de carrefour.
    if (layout.skyNodes.has(node.id) || layout.network.incident(node.id).some((e) => e.isLift && !e.def.lift!.cable)) continue;
    const ways = layout.network.incident(node.id).map((e) => ({ e, h: e.from.id === node.id ? e.headingAt(0) : e.headingAt(e.lengthM) + Math.PI }));
    if (ways.length < 2) continue;
    const sorted = ways.map((w) => ((w.h % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)).sort((a, b) => a - b);
    let bearing = 0;
    let widest = -1;
    sorted.forEach((a, i) => {
      const next = i + 1 < sorted.length ? sorted[i + 1]! : sorted[0]! + 2 * Math.PI;
      if (next - a > widest) {
        widest = next - a;
        bearing = a + (next - a) / 2;
      }
    });
    const f = forwardOf(bearing);
    const x = node.x + f.x * SIGNPOST_M;
    const z = node.z + f.z * SIGNPOST_M;
    const y = layout.y(node.altitude, node.x, node.z);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 8).translate(0, 1.8, 0), pole);
    mast.position.set(x, y - 0.1, z);
    mast.castShadow = true;
    group.add(mast);
    ways.forEach((w, k) => {
      const km = decimalMark((w.e.lengthM / 1000).toFixed(1));
      const panel = sign([w.e.name.toUpperCase(), tr('{km} km', { km })], 2.5, 0.72, COLORS.panel);
      const d = forwardOf(w.h);
      panel.position.set(x + d.x * 1.35, y + 3.1 - 0.8 * k, z + d.z * 1.35);
      panel.rotation.y = -w.h; // le long du panneau pointe vers sa route
      group.add(panel);
    });
  }
  return group;
}

/** Glissière : distance à l'axe, pas entre deux poteaux, en m. */
const GUARD_LAT_M = 5;
const GUARD_STEP_M = 4;
/** Panneaux verts de distance sur une voie rapide : un tous les 5 km dans chaque sens. */
const DISTANCE_SIGN_EVERY_M = 5000;
/** En ville : un poteau électrique à droite tous les 40 m, un lampadaire à gauche, décalé de 20 m. */
const POLE_EVERY_M = 40;
const POLE_LAT_M = 5.3;
/** Dans les rues de Montréal, poteaux, lampadaires et bornes passent au bord du trottoir, derrière les voitures. */
const STREET_POLE_LAT_M = 6.1;

const FURNITURE = {
  rail: 0xb8bec6,
  railPost: 0x8c939c,
  green: 0x1d6b40,
  woodPole: 0x6b5138,
  lamp: 0x5e646e,
  lampHead: 0xf2efe2,
};

type Stretch = Extract<Landmark, { kind: 'stretch' }>;

/**
 * Le mobilier des vraies routes qui changent d'allure (`stretch`) : glissières et panneaux verts sur une voie rapide et
 * ses bretelles, poteaux et lampadaires en ville.
 */
function* buildStretchFurniture(layout: WorldLayout, edges: Edge[], dummy: THREE.Object3D, lots: RoadsideLots): Steps<THREE.Group> {
  const group = new THREE.Group();
  const stretches = layout.network.landmarks.filter((l): l is Stretch => l.kind === 'stretch' && edges.some((e) => e.id === l.edge));
  if (!stretches.length) return group;
  const edgeOf = (id: string) => layout.network.edges.get(id)!;
  const clear = (e: Edge, s: number) => s > JUNCTION_CLEAR_M && s < e.lengthM - JUNCTION_CLEAR_M;
  const spots = (l: Stretch, step: number, offset = 0) => {
    const out: number[] = [];
    for (let s = l.from + offset; s <= l.to; s += step) if (clear(edgeOf(l.edge), s)) out.push(s);
    return out;
  };
  /** Pied d'un objet en `s` sur `e`, à `lat` de l'axe (positif à gauche) : sur le sol, sans dépasser la chaussée. */
  const foot = (e: Edge, s: number, lat: number) => {
    const p = e.pointAt(s);
    const side = sideOf(e.headingAt(s));
    const x = p.x + side.x * lat;
    const z = p.z + side.z * lat;
    return { x, y: Math.min(layout.y(e.altitudeAt(s), p.x, p.z), layout.groundY(x, z) + 0.2) - 0.05, z };
  };
  /** Pose l'instance suivante de `mesh` en `s` sur `e`, à `lat` de l'axe (positif à gauche), tournée comme la route. */
  const at = (mesh: THREE.InstancedMesh, e: Edge, s: number, lat: number) => {
    const f = foot(e, s, lat);
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, Math.PI / 2 - e.headingAt(s), 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
  };
  /**
   * Pose une lisse (le long de son z, de longueur 1) de `s` à `s + len` : tendue d'un poteau à l'autre, inclinée comme la
   * pente et tournée comme la corde, pour que les lisses se suivent sans marche en montée ni en virage.
   */
  const span = (mesh: THREE.InstancedMesh, e: Edge, s: number, lat: number, len: number) => {
    const a = foot(e, s, lat);
    const b = foot(e, Math.min(s + len, e.lengthM), lat);
    const flat = Math.hypot(b.x - a.x, b.z - a.z);
    dummy.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    dummy.rotation.set(-Math.atan2(b.y - a.y, flat), Math.PI / 2 - Math.atan2(b.z - a.z, b.x - a.x), 0, 'YXZ');
    dummy.scale.set(1, 1, Math.hypot(flat, b.y - a.y) + 0.1);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.order = 'XYZ';
  };

  // Glissières des deux côtés : un poteau tous les 4 m, une lisse de 4 m (le long de z, étirée par instance).
  const guarded = stretches.filter((l) => l.character === 'highway' || l.character === 'ramp');
  // Sur un pont, le parapet tient lieu de glissière.
  const guardSpots = lots.replaying ? [] : guarded.flatMap((l) => spots(l, GUARD_STEP_M).filter((s) => !onBridge(layout, l.edge, s) && !onBridge(layout, l.edge, s + GUARD_STEP_M)).map((s) => ({ e: edgeOf(l.edge), s })));
  if (lots.replaying ? lots.has('guard-posts') : guardSpots.length) {
    const posts = lots.lot('guard-posts', colored([[new THREE.BoxGeometry(0.14, 0.75, 0.14).translate(0, 0.37, 0), FURNITURE.railPost]]), 2 * guardSpots.length, false);
    const rails = lots.lot('guard-rails', colored([[new THREE.BoxGeometry(0.06, 0.32, 1).translate(0.08, 0.6, 0), FURNITURE.rail]]), 2 * guardSpots.length, false);
    for (const [k, { e, s }] of guardSpots.entries()) {
      if (k % 150 === 0) yield; // quatre pas par tour de boucle : ≈ 25 µs chacun, 6 ms par tranche
      for (const side of [1, -1]) {
        at(posts, e, s, side * GUARD_LAT_M);
        span(rails, e, s, side * GUARD_LAT_M, GUARD_STEP_M);
      }
    }
    group.add(posts, rails);
  }

  // Panneaux verts : distance de la destination tous les 5 km, et à chaque bretelle la route et sa direction.
  const pole = new THREE.MeshStandardNodeMaterial({ color: COLORS.pole, roughness: 0.6 });
  const greenSign = (e: Edge, s: number, forward: boolean, lines: string[]) => {
    const p = e.pointAt(s);
    const h = e.headingAt(s);
    const side = sideOf(h);
    const lat = (forward ? -1 : 1) * (GUARD_LAT_M + 1.2); // à droite de qui roule dans ce sens
    const x = p.x + side.x * lat;
    const z = p.z + side.z * lat;
    const y = layout.groundY(x, z);
    for (const d of [-1.1, 1.1]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.6, 8).translate(0, 2.3, 0), pole);
      mast.position.set(x + Math.cos(h + Math.PI / 2) * d, y - 0.1, z + Math.sin(h + Math.PI / 2) * d);
      mast.castShadow = true;
      group.add(mast);
    }
    const panel = sign(lines, 3.2, 1.5, FURNITURE.green);
    panel.position.set(x, y + 3.6, z);
    panel.rotation.y = Math.PI / 2 - h;
    group.add(panel);
  };
  for (const l of stretches) {
    if (!l.road) continue;
    yield;
    const e = edgeOf(l.edge);
    const { ahead, behind } = l.road;
    if (l.character === 'highway') {
      // Dans le sens de la route : la distance qui reste jusqu'au bout ; en sens inverse, jusqu'au départ.
      for (let s = l.from + 1500; s < l.to - 1500; s += DISTANCE_SIGN_EVERY_M) {
        greenSign(e, s, true, [ahead[1], `${Math.round((e.lengthM - s) / 1000)} km`]);
        greenSign(e, Math.min(s + 400, l.to - 200), false, [behind[1], `${Math.round((s + 400) / 1000)} km`]);
      }
      continue;
    }
    if (l.character !== 'ramp') continue;
    const highwayAfter = stretches.some((o) => o.edge === l.edge && o.character === 'highway' && Math.abs(o.from - l.to) < 5);
    const sIn = Math.max(l.from, JUNCTION_CLEAR_M + 8);
    const sOut = Math.min(l.to, e.lengthM - JUNCTION_CLEAR_M - 8);
    if (highwayAfter) {
      // La bretelle d'entrée : la route et sa direction ; au bout, pour qui revient, la sortie.
      greenSign(e, sIn, true, [`${ahead[0]} ↗`, ahead[1]]);
      greenSign(e, sOut, false, [tr('Sortie ↗'), behind[1]]);
    } else {
      greenSign(e, sIn, true, [tr('Sortie ↗'), ahead[1]]);
      greenSign(e, sOut, false, [`${behind[0]} ↗`, behind[1]]);
    }
  }

  // En ville : poteaux de bois à droite, lampadaires à gauche.
  const towns = stretches.filter((l) => l.character === 'town');
  const streets = lots.replaying ? [] : cityStreetStretches(layout);
  // Aucun poteau ni lampadaire au milieu d'une rue transversale (le poteau à droite, le lampadaire à gauche).
  const mouths = cityMouths(layout, streets);
  const poleSpots = (lots.replaying ? [] : towns).flatMap((l) => spots(l, POLE_EVERY_M).map((s) => ({ e: edgeOf(l.edge), s }))).filter(({ e, s }) => !inMouth(mouths, e.id, -1, s, 1));
  const lampSpots = (lots.replaying ? [] : towns).flatMap((l) => spots(l, POLE_EVERY_M, POLE_EVERY_M / 2).map((s) => ({ e: edgeOf(l.edge), s }))).filter(({ e, s }) => !inMouth(mouths, e.id, 1, s, 1));
  if (lots.replaying ? lots.has('wood-poles') || lots.has('lamps') : poleSpots.length || lampSpots.length) {
    yield;
    const woodPole = lots.lot(
      'wood-poles',
      colored([
        [new THREE.CylinderGeometry(0.13, 0.16, 9, 7).translate(0, 4.5, 0), FURNITURE.woodPole],
        [new THREE.BoxGeometry(0.12, 0.12, 1.8).translate(0, 8.4, 0), FURNITURE.woodPole],
      ]),
      poleSpots.length,
      true,
    );
    const lamp = lots.lot(
      'lamps',
      colored([
        [new THREE.CylinderGeometry(0.07, 0.1, 7, 7).translate(0, 3.5, 0), FURNITURE.lamp],
        [new THREE.BoxGeometry(1.6, 0.08, 0.08).translate(-0.8, 7, 0), FURNITURE.lamp],
        [new THREE.BoxGeometry(0.6, 0.14, 0.3).translate(-1.5, 6.92, 0), FURNITURE.lampHead],
      ]),
      lampSpots.length,
      true,
    );
    const lat = (e: Edge, s: number) => (inStreet(streets, e.id, s) ? STREET_POLE_LAT_M : POLE_LAT_M);
    for (const { e, s } of poleSpots) at(woodPole, e, s, -lat(e, s));
    // Le bras du lampadaire (vers -x, à droite de la route) part au-dessus de la chaussée.
    for (const { e, s } of lampSpots) at(lamp, e, s, lat(e, s));
    group.add(woodPole, lamp);
  }
  return group;
}
