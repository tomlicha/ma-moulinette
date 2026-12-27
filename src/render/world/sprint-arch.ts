import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ASPHALT_LIFT_M, ROAD_HALF } from './world-layout';

/**
 * Le départ d'un sprint (docs/design/segments.md) : une arche gonflable effilée, arrondie et penchée vers l'avant, deux petites
 * ailes de chaque côté, un éclair au sommet, la banderole qui suit la courbe, des oriflammes au bord de la route et des
 * chevrons peints avant la ligne. Les géométries sont dans le repère de l'arche : x en travers de la route, z dans le sens de la marche.
 */
const GREEN = new THREE.Color(0x12a84f);
const YELLOW = new THREE.Color(0xffd400);
const DARK = new THREE.Color(0x14171c);
const WHITE = new THREE.Color(0xf4f6f8);

/** La courbe de l'arche : demi-largeur et hauteur de l'axe du boudin, en m ; au-delà de 2, les épaules s'arrondissent. */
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

/** La banderole : une bande qui suit la courbe, aux bouts inclinés, devant le boudin. `uv` : sa case sur la planche. */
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
  ctx.fillText(`DÉPART · ${figures}`, width - 14, 98, width - 380);
}

/** La route à `backM` mètres avant la ligne, dans le repère de l'arche ; rien au-delà du début de la route. */
export type RoadBefore = (backM: number) => THREE.Matrix4 | undefined;

/** Trois oriflammes de chaque côté, de plus en plus hautes en approchant de la ligne. */
export function sprintFlags(road: RoadBefore): THREE.BufferGeometry {
  const flags = [21, 14, 7].flatMap((back, i) => {
    const at = road(back);
    if (!at) return [];
    const tall = 2.7 + i * 0.4;
    const color = i % 2 ? YELLOW : GREEN;
    return [-1, 1].flatMap((side) => {
      const x = side * (ROAD_HALF + 1.5);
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
        plain(sail(0, 0.13).translate(x, 0, -0.01), i % 2 ? GREEN : YELLOW),
      ].map((g) => g.applyMatrix4(at));
    });
  });
  return mergeGeometries(flags)!;
}

/** La ligne de départ et trois chevrons qui y mènent. */
export function sprintPaint(road: RoadBefore): THREE.BufferGeometry {
  const lift = ASPHALT_LIFT_M + 0.015;
  const line = plain(new THREE.PlaneGeometry(2 * ROAD_HALF, 1).rotateX(-Math.PI / 2).translate(0, lift, 0), WHITE);
  const chevrons = [9.5, 6.5, 3.5].flatMap((back, i) => {
    const at = road(back);
    if (!at) return [];
    // La pointe vers l'avant : deux bras, à plat sur la route.
    const shape = new THREE.Shape([[0, 0.9], [1.5, -0.3], [1.5, -0.9], [0, 0.3], [-1.5, -0.9], [-1.5, -0.3]].map(([x, z]) => new THREE.Vector2(x, z)));
    const flat = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, lift, 0);
    flat.setIndex([...(flat.index!.array as Uint16Array)].reverse()); // face vers le ciel
    flat.computeVertexNormals();
    return [plain(flat, i % 2 ? WHITE : YELLOW).applyMatrix4(at)];
  });
  return mergeGeometries([line, ...chevrons])!;
}
