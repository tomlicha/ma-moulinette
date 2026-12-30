import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ClimbCategory } from '../../domain/segments/category';
import { BARRIER_BACKS_M, BARRIER_LAT_M, BARRIER_PANEL, barrierParts, FLAG_BACKS_M } from './barrier';
import { ASPHALT_LIFT_M, ROAD_HALF } from './world-layout';
import type { RoadBefore } from './sprint-arch';

/**
 * Les montées (docs/design/segments.md), comme au sommet d'un col du Tour : un gros boudin gonflable à pois rouges aux
 * épaules rondes, couronné de sommets, une banderole rouge avec la catégorie, des barrières et des oriflammes à pois au
 * bord, et des encouragements peints sur la route avant le départ. Les géométries sont dans le repère de l'arche : x en
 * travers de la route, z dans le sens de la marche.
 */
const DARK = new THREE.Color(0x14171c);
const WHITE = new THREE.Color(0xffffff);
const RED = new THREE.Color(0xe0182d);
const METAL = new THREE.Color(0xc4c8cf);

/** Demi-largeur et hauteur de l'axe du boudin, rayon de ses épaules et du boudin, en m. */
const HALF = ROAD_HALF + 1.5;
const HIGH = 6.6;
const CORNER = 1.9;
const TUBE_R = 0.78;
/** Un motif à pois couvre ce carré, en m ; les voiles et les barrières ont des pois plus serrés. */
const DOTS_M = 1.25;
const SMALL_DOTS_M = 0.6;
/** Un point blanc de la texture à pois : les pièces unies le visent, leur couleur vient de leurs sommets. */
const PLAIN_UV: [number, number] = [0.5, 0];

/** La banderole, aux proportions d'une case de la planche de textes (5 pour 1). */
const BANNER_W = 8;
const BANNER_H = BANNER_W / 5;

/** Met une géométrie au format commun : sans index, avec normales, couleurs et coordonnées de texture (à pois ou unie). */
function piece(source: THREE.BufferGeometry, color: THREE.Color, dots?: [number, number]): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const count = g.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const uv = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (dots && uv) for (let i = 0; i < count; i++) uv.setXY(i, uv.getX(i) * dots[0], uv.getY(i) * dots[1]);
  else g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, () => PLAIN_UV).flat()), 2));
  return g;
}

/** Le boudin : deux pieds droits et une poutre, reliés par des épaules rondes. */
function tube(): THREE.BufferGeometry {
  const v = (x: number, y: number) => new THREE.Vector3(x, y, 0);
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.add(new THREE.LineCurve3(v(-HALF, 0), v(-HALF, HIGH - CORNER)));
  path.add(new THREE.QuadraticBezierCurve3(v(-HALF, HIGH - CORNER), v(-HALF, HIGH), v(-HALF + CORNER, HIGH)));
  path.add(new THREE.LineCurve3(v(-HALF + CORNER, HIGH), v(HALF - CORNER, HIGH)));
  path.add(new THREE.QuadraticBezierCurve3(v(HALF - CORNER, HIGH), v(HALF, HIGH), v(HALF, HIGH - CORNER)));
  path.add(new THREE.LineCurve3(v(HALF, HIGH - CORNER), v(HALF, 0)));
  // Un nombre entier de motifs le long du boudin et autour : les pois se raccordent.
  return piece(new THREE.TubeGeometry(path, 96, TUBE_R, 16, false), WHITE, [Math.round(path.getLength() / DOTS_M), Math.round((2 * Math.PI * TUBE_R) / DOTS_M)]);
}

/** Deux sommets rouges aux neiges blanches, au milieu de la poutre : on reconnaît une montée de loin. */
function peaks(): THREE.BufferGeometry[] {
  const base = HIGH + TUBE_R - 0.15;
  const slab = (points: [number, number][], depth: number, z: number, color: THREE.Color) =>
    piece(new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, base + y))), { depth, bevelEnabled: false }).translate(0, 0, z), color);
  // Vus de la route, x vers la gauche de l'écran : le grand sommet à droite.
  const ridge: [number, number][] = [[2.1, 0], [0.9, 1.25], [0.3, 0.7], [-0.7, 1.9], [-2.1, 0]];
  return [
    slab(ridge.map(([x, y]) => [x * 1.08, y === 0 ? -0.05 : y + 0.14]), 0.14, -0.07, WHITE),
    slab(ridge, 0.26, -0.13, RED),
    slab([[-0.33, 1.4], [-0.7, 1.9], [-1.07, 1.4], [-0.83, 1.52], [-0.68, 1.36], [-0.52, 1.52]], 0.3, -0.15, WHITE),
    slab([[1.17, 0.97], [0.9, 1.25], [0.66, 1.0], [0.82, 1.08], [0.92, 0.96], [1.02, 1.07]], 0.3, -0.15, WHITE),
  ];
}

/** Boudin, sommets et semelles, communs à toutes les arches de montée. */
export function climbBody(): THREE.BufferGeometry {
  const feet = [-HALF, HALF].map((x) => piece(new THREE.BoxGeometry(1.7, 0.36, 1.8).translate(x, 0.18, 0), DARK));
  return mergeGeometries([tube(), ...peaks(), ...feet])!;
}

/** La banderole, devant la poutre. `uv` : sa case sur la planche (u de gauche à droite en arrivant). */
export function climbBanner(u0: number, u1: number, v0: number, v1: number): THREE.BufferGeometry {
  const plane = new THREE.PlaneGeometry(BANNER_W, BANNER_H);
  plane.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v1, u1, v1, u0, v0, u1, v0], 2));
  return plane.rotateY(Math.PI).translate(0, HIGH, -(TUBE_R + 0.06));
}

export interface ClimbBannerText {
  name: string;
  /** « DÉPART · 6,2 km · 5,7 % » ou « ARRIVÉE ». */
  sub: string;
  category: ClimbCategory;
  finish: boolean;
}

/** La banderole dessinée dans sa case : la catégorie dans un rond blanc, le nom, la longueur et la pente. */
export function drawClimbBanner(ctx: CanvasRenderingContext2D, width: number, height: number, { name, sub, category, finish }: ClimbBannerText): void {
  const red = `#${RED.getHexString()}`;
  const font = (px: number, weight = 800) => (ctx.font = `${weight} ${px}px "Barlow Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif`);
  ctx.fillStyle = red;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(66, height / 2, 52, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = red;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  font(category === 'HC' ? 64 : 78);
  ctx.fillText(category, 66, height / 2 + 4);
  ctx.fillStyle = '#ffffff';
  if (finish) {
    // Le damier de l'arrivée, au bout droit.
    const size = 16;
    for (let row = 0; row * size < height; row++)
      for (let col = 0; col < 4; col++) {
        ctx.fillStyle = (row + col) % 2 ? '#ffffff' : '#14171c';
        ctx.fillRect(width - (4 - col) * size, row * size, size, size);
      }
    ctx.fillStyle = '#ffffff';
  }
  const right = finish ? width - 76 : width - 16;
  const centre = (132 + right) / 2;
  font(68);
  ctx.fillText(name.toUpperCase(), centre, 46, right - 132);
  font(44, 700);
  ctx.fillText(sub, centre, 100, right - 132);
}

const FLAG_LAT_M = ROAD_HALF + 2;

/** Une oriflamme à pois, mât compris, au bord `side` de la route. */
function flag(side: number, tall: number): THREE.BufferGeometry[] {
  const x = side * FLAG_LAT_M;
  const shape = new THREE.Shape();
  shape.moveTo(0, 1.1);
  shape.lineTo(0, tall);
  shape.quadraticCurveTo(0.75 * side, tall + 0.1, 0.75 * side, tall - 0.9);
  shape.quadraticCurveTo(0.6 * side, 1.9, 0, 1.1);
  return [
    piece(new THREE.CylinderGeometry(0.035, 0.05, tall + 0.5, 5).translate(x, (tall - 0.5) / 2, 0), METAL),
    // Les coordonnées d'une forme plane sont en mètres.
    piece(new THREE.ShapeGeometry(shape, 6), WHITE, [1 / SMALL_DOTS_M, 1 / SMALL_DOTS_M]).translate(x, 0, 0),
  ];
}

/** Un panneau de barrière : à pois, liseré rouge sur le dessus, pieds gris. */
function barrier(side: number): THREE.BufferGeometry[] {
  const { panel, rail, frame } = barrierParts(side);
  return [
    piece(panel, WHITE, [BARRIER_PANEL[0] / SMALL_DOTS_M, BARRIER_PANEL[1] / SMALL_DOTS_M]),
    piece(rail, RED),
    ...frame.map((g) => piece(g, METAL)),
  ];
}

/** Le bord de la route avant la ligne : des barrières sur une longue distance, des oriflammes derrière, plus hautes en approchant. */
export function climbRoadside(road: RoadBefore): THREE.BufferGeometry {
  const along = (backM: number, lat: number, build: (side: number) => THREE.BufferGeometry[]) =>
    [-1, 1].flatMap((side) => {
      const at = road(backM, side * lat);
      return at ? build(side).map((g) => g.applyMatrix4(at)) : [];
    });
  const parts = [
    ...BARRIER_BACKS_M.flatMap((back) => along(back, BARRIER_LAT_M, barrier)),
    ...FLAG_BACKS_M.flatMap((back, i) => along(back, FLAG_LAT_M, (side) => flag(side, 2.6 + i * 0.13))),
  ];
  // Une ligne sans rien de libre avant elle : le bord reste nu, sans géométrie vide.
  return parts.length ? mergeGeometries(parts)! : new THREE.BufferGeometry();
}

/** Les encouragements dessinés sur leur planche : de la peinture blanche, à la main, sur fond transparent. */
export function drawRoadPaint(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const font = (px: number) => (ctx.font = `800 ${px}px "Barlow Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif`);
  ctx.clearRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  font(230);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-0.05);
  ctx.fillText('ALLEZ !', 0, 6, width - 20);
  ctx.restore();
}

/** Les bandes d'encouragements avant la ligne : larges de 6 m et très étirées, pour se lire de la selle. */
export function climbPaint(road: RoadBefore): THREE.BufferGeometry {
  const parts = [10, 26].flatMap((back) => {
    const at = road(back);
    if (!at) return [];
    return [new THREE.PlaneGeometry(5.8, 5.5).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, ASPHALT_LIFT_M + 0.07, 0).applyMatrix4(at)];
  });
  return parts.length ? mergeGeometries(parts)! : new THREE.BufferGeometry();
}
