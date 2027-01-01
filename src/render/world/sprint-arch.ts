import { tr } from '../../shared/i18n/tr';
import * as THREE from 'three/webgpu';
import { attribute, exp, float, fract, mix, step, time, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BARRIER_BACKS_M, BARRIER_LAT_M, barrierParts, FLAG_BACKS_M } from './barrier';
import { ASPHALT_LIFT_M, ROAD_HALF } from './world-layout';

/**
 * Le départ d'un sprint (docs/design/segments.md) : une arche gonflable effilée, arrondie et penchée vers l'avant, deux petites
 * ailes de chaque côté, un éclair au sommet, la banderole qui suit la courbe, des barrières et des oriflammes au bord de la route et des
 * flèches néon animées avant la ligne. Les géométries sont dans le repère de l'arche : x en travers de la route, z dans le sens de la marche.
 */
const GREEN = new THREE.Color(0x12a84f);
const YELLOW = new THREE.Color(0xffd400);
const DARK = new THREE.Color(0x14171c);
const WHITE = new THREE.Color(0xf4f6f8);
const METAL = new THREE.Color(0xc4c8cf);

/** La courbe de l'arche : demi-largeur et hauteur de l’axe du tube, en m ; au-delà de 2, les épaules s'arrondissent. */
const HALF = ROAD_HALF + 1.3;
const HIGH = 7;
const ROUND = 3;
/** Rayon du tube : gros au pied, effilé au sommet. */
const FOOT_R = 0.95;
const TOP_R = 0.55;
/** Ce que le haut avance sur le pied, par mètre de hauteur. */
const LEAN = 0.22;
/** La banderole : largeur et hauteur en m (aux proportions d'une case de la planche de textes, 5 pour 1). */
export const BANNER_W = 8;
export const BANNER_H = BANNER_W / 5;

const curveY = (x: number) => HIGH * Math.max(0, 1 - Math.abs(x / HALF) ** ROUND) ** (1 / ROUND);
const curveX = (y: number) => HALF * Math.max(0, 1 - (y / HIGH) ** ROUND) ** (1 / ROUND);
const radiusAt = (y: number) => FOOT_R + (TOP_R - FOOT_R) * (y / HIGH);

/** Peint tous les sommets d'une géométrie, sans index ni coordonnées de texture : prête à fondre avec les autres. */
function painted(source: THREE.BufferGeometry, color: (centre: THREE.Vector3) => THREE.Color): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  g.deleteAttribute('uv');
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const at = g.getAttribute('position');
  const colors = new Float32Array(at.count * 3);
  const centre = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < at.count; i += 3) {
    centre.set(0, 0, 0);
    for (let k = 0; k < 3; k++) centre.add(v.fromBufferAttribute(at, i + k));
    const c = color(centre.divideScalar(3));
    for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

const plain = (g: THREE.BufferGeometry, color: THREE.Color) => painted(g, () => color);

/** Penche vers l'avant : plus c'est haut, plus c'est loin. */
const lean = (g: THREE.BufferGeometry) => {
  g.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, 0, LEAN, 1, 0, 0, 0, 0, 1));
  g.computeVertexNormals();
  return g;
};

/** Le tube : lisse, le long de la courbe, avec un filet jaune d'un pied à l'autre sur le devant. */
function tube(): THREE.BufferGeometry {
  const AROUND = 12;
  const ALONG = 64;
  // Une superellipse, du pied droit au pied gauche, recoupée en pas de même longueur.
  const bend = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / ROUND);
  const dense = Array.from({ length: 401 }, (_, i) => {
    const a = (i / 400) * Math.PI;
    return new THREE.Vector2(HALF * bend(Math.cos(a)), HIGH * bend(Math.sin(a)));
  });
  const axis = new THREE.Path(dense).getSpacedPoints(ALONG);
  const rings = axis.map((p, i) => {
    const along = axis[Math.min(ALONG, i + 1)]!.clone().sub(axis[Math.max(0, i - 1)]!).normalize();
    const r = radiusAt(p.y);
    return Array.from({ length: AROUND }, (_, k) => {
      const t = (k / AROUND) * 2 * Math.PI;
      return new THREE.Vector3(p.x - along.y * Math.cos(t) * r, p.y + along.x * Math.cos(t) * r, Math.sin(t) * r);
    });
  });
  const positions: number[] = [];
  const faces: THREE.Color[] = [];
  for (let i = 0; i < ALONG; i++)
    for (let k = 0; k < AROUND; k++) {
      const [a, b, c, d] = [rings[i]![k]!, rings[i + 1]![k]!, rings[i + 1]![(k + 1) % AROUND]!, rings[i]![(k + 1) % AROUND]!];
      for (const v of [a, b, d, b, c, d]) positions.push(v.x, v.y, v.z);
      const color = k === 7 ? YELLOW : GREEN; // devant, côté extérieur
      faces.push(color, color);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  let face = 0;
  return painted(g, () => faces[face++]!);
}

/** Deux petites ailes de chaque côté, au bout biseauté comme les barres de la banderole, qui revient vers qui arrive. */
function wings(): THREE.BufferGeometry[] {
  const RISE = 0.34;
  const BACK = 0.3;
  const blades: [number, number, THREE.Color][] = [[2.2, 0.8, YELLOW], [2.85, 0.55, WHITE]];
  return [-1, 1].flatMap((side) =>
    blades.map(([y, length, color]) => {
      const x = curveX(y) + radiusAt(y) - 0.3; // l'emplanture s'enfonce dans le tube
      const shape = new THREE.Shape(
        ([[0, 0], [length, length * RISE], [length + 0.3, (length + 0.2) * RISE + 0.42], [0, 0.42]] as const).map(([dx, dy]) => new THREE.Vector2(side * (x + dx), y + dy)),
      );
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false }).translate(0, 0, -0.09);
      // La pointe part vers l'arrière de l'arche, côté coureur.
      g.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, -side * BACK, 0, 1, BACK * x, 0, 0, 0, 1));
      return plain(g, color);
    }),
  );
}

/** L'éclair au sommet : jaune, sur sa doublure sombre. */
function bolt(): THREE.BufferGeometry[] {
  // Dessiné comme on le voit en arrivant (x vers la droite de l'écran, soit -x de l'arche).
  const points: [number, number][] = [[0.45, 1.25], [-0.6, -0.1], [-0.05, -0.1], [-0.45, -1.25], [0.65, 0.25], [0.08, 0.25]];
  const shape = (scale: number) => new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x * scale * 1.5, y * scale * 1.3)));
  const slab = (scale: number, depth: number, z: number, color: THREE.Color) =>
    plain(new THREE.ExtrudeGeometry(shape(scale), { depth, bevelEnabled: false }).rotateY(Math.PI).translate(0, HIGH + TOP_R + 1.3, z), color);
  // Jaune des deux côtés : de dos, l'éclair n'est pas une ombre noire.
  return [slab(1, 0.22, 0, YELLOW), slab(1.22, 0.1, 0.14, DARK), slab(1, 0.18, 0.3, YELLOW)];
}

/** Arche et éclair, communs à tous les départs de sprint. */
export function sprintBody(): THREE.BufferGeometry {
  const feet = [-HALF, HALF].map((x) => plain(new THREE.BoxGeometry(2.3, 0.32, 2.2).translate(x, 0.16, 0), DARK));
  return lean(mergeGeometries([tube(), ...wings(), ...bolt(), ...feet])!);
}

/** La banderole : une bande qui suit la courbe, aux bouts inclinés, devant le tube. `uv` : sa case sur la planche. */
export function sprintBanner(u0: number, u1: number, v0: number, v1: number): THREE.BufferGeometry {
  const STEPS = 24;
  const SLANT = 0.35;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const across = i / STEPS;
    // Lue de gauche à droite en arrivant : elle part de +x.
    const x = BANNER_W / 2 - across * BANNER_W;
    const top = curveY(x) - 0.12;
    for (const [dx, y, v] of [[0, top, v1], [SLANT, top - BANNER_H, v0]] as const) {
      positions.push(x + dx, y, -(radiusAt(curveY(x)) + 0.1));
      uvs.push(u0 + across * (u1 - u0), v);
    }
    if (i < STEPS) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  return lean(g);
}

/** La banderole dessinée dans sa case (`width` × `height` pixels) : « SPRINT », le nom du lieu, la longueur. */
export function drawSprintBanner(ctx: CanvasRenderingContext2D, width: number, height: number, name: string, figures: string): void {
  const css = (c: THREE.Color) => `#${c.getHexString()}`;
  const font = (px: number, weight = 800) => (ctx.font = `italic ${weight} ${px}px "Barlow Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif`);
  ctx.fillStyle = '#06351d';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = css(YELLOW);
  ctx.fillRect(0, 0, width, 9);
  ctx.fillRect(0, height - 9, width, 9);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  font(92);
  ctx.fillText('SPRINT', 22, height / 2 + 3, 262);
  // Deux barres inclinées entre le mot et le nom.
  for (let i = 0; i < 2; i++) {
    const x = 294 + i * 20;
    ctx.beginPath();
    ctx.moveTo(x + 22, 24);
    ctx.lineTo(x + 33, 24);
    ctx.lineTo(x + 11, height - 24);
    ctx.lineTo(x, height - 24);
    ctx.fill();
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = css(WHITE);
  font(70);
  ctx.fillText(name.replace(/^Sprint /, ''), width - 14, 47, width - 380);
  ctx.fillStyle = css(YELLOW);
  font(46, 700);
  ctx.fillText(tr('DÉPART · {figures}', { figures }), width - 14, 98, width - 380);
}

/** La route à `backM` mètres avant la ligne, dans le repère de l'arche ; rien au-delà du début de la route. */
export type RoadBefore = (backM: number, lat?: number) => THREE.Matrix4 | undefined;

/** Dix oriflammes de chaque côté, de plus en plus hautes en approchant de la ligne. */
export function sprintFlags(road: RoadBefore): THREE.BufferGeometry {
  const flags = FLAG_BACKS_M.flatMap((back, i) => {
    const tall = 2.6 + i * 0.13;
    // La plus proche de la ligne est verte, puis elles alternent.
    const jaune = (FLAG_BACKS_M.length - 1 - i) % 2 === 1;
    const color = jaune ? YELLOW : GREEN;
    return [-1, 1].flatMap((side) => {
      const x = side * (ROAD_HALF + 1.5);
      const at = road(back, x);
      if (!at) return [];
      // Une plume étroite, tournée vers l'extérieur.
      const sail = (from: number, width: number) => {
        const shape = new THREE.Shape();
        shape.moveTo(from * side, 1.2);
        shape.lineTo(from * side, tall);
        shape.quadraticCurveTo(width * side, tall + 0.1, width * side, tall - 0.8);
        shape.quadraticCurveTo(width * 0.85 * side, 2, from * side, 1.2);
        return new THREE.ShapeGeometry(shape, 5);
      };
      return [
        plain(new THREE.CylinderGeometry(0.035, 0.05, tall + 0.5, 5).translate(x, (tall - 0.5) / 2, 0), WHITE),
        plain(sail(0, 0.5).translate(x, 0, 0), color),
        // Le liseré, un doigt devant la voile.
        plain(sail(0, 0.13).translate(x, 0, -0.01), jaune ? GREEN : YELLOW),
      ].map((g) => g.applyMatrix4(at));
    });
  });
  return flags.length ? mergeGeometries(flags)! : new THREE.BufferGeometry();
}

/** Des barrières vertes au liseré jaune, des deux côtés avant la ligne d'un sprint. */
export function sprintBarriers(road: RoadBefore): THREE.BufferGeometry {
  const parts = BARRIER_BACKS_M.flatMap((back) => {
    return [-1, 1].flatMap((side) => {
      const at = road(back, side * BARRIER_LAT_M);
      if (!at) return [];
      const { panel, rail, frame } = barrierParts(side);
      return [plain(panel, GREEN), plain(rail, YELLOW), ...frame.map((g) => plain(g, METAL))].map((g) => g.applyMatrix4(at));
    });
  });
  // Une ligne sans rien de libre avant elle : le bord reste nu, sans géométrie vide à fondre.
  return parts.length ? mergeGeometries(parts)! : new THREE.BufferGeometry();
}

/** Les flèches au sol : leurs distances avant la ligne (m), de la plus lointaine à la plus proche. */
const ARROWS_BACK = [24, 19, 14, 9, 4];
/** Cinq flèches puis la ligne : la longueur d'un cycle de l'animation. */
const RANKS = ARROWS_BACK.length + 1;

/** Le contour élargi de `d` mètres (rétréci s'il est négatif), à angles vifs. */
function offset(points: [number, number][], d: number): [number, number][] {
  const turn = Math.sign(points.reduce((sum, [x, z], i) => sum + x * points[(i + 1) % points.length]![1] - points[(i + 1) % points.length]![0] * z, 0));
  const normal = (a: [number, number], b: [number, number]) => new THREE.Vector2(b[1] - a[1], a[0] - b[0]).normalize().multiplyScalar(turn);
  return points.map((p, i) => {
    const before = normal(points[(i + points.length - 1) % points.length]!, p);
    const after = normal(p, points[(i + 1) % points.length]!);
    const miter = before.clone().add(after).divideScalar(1 + before.dot(after));
    return [p[0] + miter.x * d, p[1] + miter.y * d];
  });
}

/** Un sommet à plat : sa place et son opacité. */
type Dot = [x: number, z: number, alpha: number];

/** Des triangles à plat, tous tournés vers le ciel, avec leur opacité. */
function upward(triangles: [Dot, Dot, Dot][], y: number): THREE.BufferGeometry {
  const dots = triangles.flatMap(([a, b, c]) => ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0 ? [a, c, b] : [a, b, c]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(dots.flatMap(([x, z]) => [x, y, z]), 3));
  g.setAttribute('alpha', new THREE.Float32BufferAttribute(dots.map((d) => d[2]), 1));
  g.computeVertexNormals();
  return g;
}

function flatShape(points: [number, number][], y: number, alpha = 1): THREE.BufferGeometry {
  const faces = THREE.ShapeUtils.triangulateShape(points.map(([x, z]) => new THREE.Vector2(x, z)), []);
  return upward(faces.map((face) => face.map((i) => [...points[i]!, alpha] as Dot) as [Dot, Dot, Dot]), y);
}

/** La bande entre deux contours, l'opacité passant de `from` à `to`. */
function band(inner: [number, number][], outer: [number, number][], y: number, from: number, to: number): THREE.BufferGeometry {
  return upward(
    inner.flatMap((p, i) => {
      const n = (i + 1) % inner.length;
      const [a, b, c, d]: Dot[] = [[...p, from], [...inner[n]!, from], [...outer[n]!, to], [...outer[i]!, to]];
      return [[a!, d!, c!], [a!, c!, b!]] as [Dot, Dot, Dot][];
    }),
    y,
  );
}

/** Donne à une pièce de néon sa couleur (avec l'opacité de ses sommets) et son rang dans l'animation. */
function lit(g: THREE.BufferGeometry, color: THREE.Color, rank: number): THREE.BufferGeometry {
  const alpha = g.getAttribute('alpha');
  const rgba = new Float32Array(alpha.count * 4);
  for (let i = 0; i < alpha.count; i++) rgba.set([color.r, color.g, color.b, alpha.getX(i)], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  g.setAttribute('rank', new THREE.BufferAttribute(new Float32Array(alpha.count).fill(rank), 1));
  g.deleteAttribute('alpha');
  return g;
}

/**
 * Une enseigne au néon à plat : un aplat de couleur pure, un tube presque blanc qui en fait le tour, et un halo autour.
 * Seul le halo est transparent (il s'éteint entre deux vagues).
 */
function glowing(shape: [number, number][], tubeM: number, color: THREE.Color, rank: number, y: number): THREE.BufferGeometry[] {
  const inside = offset(shape, -tubeM);
  const hot = color.clone().lerp(new THREE.Color(1, 1, 1), 0.6);
  return [
    lit(flatShape(inside, y - 0.006), color, rank),
    lit(band(shape, offset(shape, 0.5), y - 0.004, 0.9, 0), color, rank),
    lit(band(inside, shape, y, 1, 1), color, rank),
    lit(band(offset(shape, -tubeM * 0.68), offset(shape, -tubeM * 0.32), y + 0.004, 1, 1), hot, rank),
  ];
}

/** Une flèche à plat (x en travers, z vers la ligne), longue : vue de la selle, presque à plat, elle s'écrase. */
const ARROW: [number, number][] = [[0, 2.3], [2.9, -0.5], [2.9, -2.3], [0, 0.5], [-2.9, -2.3], [-2.9, -0.5]];

/** Des teintes pures : en plein jour, c’est ce qui fait le néon. */
const NEON_YELLOW = new THREE.Color(0xfff200);
const NEON_GREEN = new THREE.Color(0x00ff5e);

/** La ligne de départ peinte (`paint`) et les néons des flèches et de la ligne (`neon`, animés par `neonMaterial`). */
export function sprintPaint(road: RoadBefore): { paint: THREE.BufferGeometry; neon: THREE.BufferGeometry } {
  const lift = ASPHALT_LIFT_M + 0.015;
  const line = plain(new THREE.PlaneGeometry(2 * ROAD_HALF, 1).rotateX(-Math.PI / 2).translate(0, lift, 0), WHITE);
  const bar: [number, number][] = [[ROAD_HALF - 0.15, 0.22], [ROAD_HALF - 0.15, -0.22], [0.15 - ROAD_HALF, -0.22], [0.15 - ROAD_HALF, 0.22]];
  const neon = glowing(bar, 0.13, NEON_GREEN, RANKS - 1, lift + 0.025);
  ARROWS_BACK.forEach((back, i) => {
    const at = road(back);
    if (!at) return;
    for (const g of glowing(ARROW, 0.28, i % 2 ? NEON_GREEN : NEON_YELLOW, i, lift + 0.025)) neon.push(g.applyMatrix4(at));
  });
  return { paint: line, neon: mergeGeometries(neon)! };
}

/**
 * Le néon : sa propre lumière, et une vague qui passe d'une flèche à la suivante jusqu'à la ligne, un peu plus d'une fois
 * par seconde. Un par monde, partagé par tous les départs de sprint.
 */
export function neonMaterial(): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  material.toneMapped = false;
  const base = attribute('color', 'vec4');
  // 1 quand la vague arrive sur ce rang, puis retombe.
  const wave = exp(fract(time.mul(1.2).sub(attribute('rank', 'float').div(RANKS))).mul(-5));
  const core = step(0.99, base.a);
  // Jamais éteint : la pleine teinte entre deux vagues, un éclat à leur passage.
  material.colorNode = mix(base.rgb, vec3(1, 1, 1), wave.mul(0.22));
  material.opacityNode = mix(base.a.mul(wave.mul(0.7).add(0.3)), float(1), core);
  return material;
}
