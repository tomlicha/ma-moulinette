import * as THREE from 'three/webgpu';

/**
 * La chaussette de profil, du revers au bout du pied, relevée sur une photo de chaussette de cycliste (unités de la photo,
 * `y` vers le bas, pointe à droite) : le point derrière ou dessous, le point devant ou dessus, et la demi-largeur en mètres.
 * La jambe est haute et à peine resserrée à la cheville, le talon ressort, le pied est long, fin et pointé vers le bas.
 */
const TRACE: readonly (readonly [number, number, number, number, number])[] = [
  [628, 8, 907, 32, 0.044], // 0 : bord du revers
  [629, 72, 896, 82, 0.0432], // 1 : bas du revers
  [625, 155, 877, 160, 0.0415], // 2 : mollet
  [621, 265, 846, 265, 0.0375],
  [609, 372, 839, 372, 0.034], // 4 : cheville
  [580, 450, 880, 445, 0.0345],
  [557, 528, 934, 505, 0.0355], // 6 : pointe du talon
  [586, 590, 954, 528, 0.0355],
  [716, 640, 990, 560, 0.0355], // 8 : creux de la voûte
  [826, 700, 1031, 598, 0.037],
  [913, 746, 1078, 638, 0.04], // 10 : avant du pied
  [992, 761, 1128, 664, 0.041],
  [1075, 764, 1172, 683, 0.039],
  [1150, 764, 1208, 697, 0.032],
  [1205, 758, 1231, 710, 0.021],
  [1242, 736, 1242, 736, 0], // 15 : pointe
];
/** Mètres par unité de la photo : une chaussette de 25 cm de haut. */
const SCALE = 0.25 / 761;

/** Les coupes : centre (z, y), demi-épaisseur vers l'avant et le dessus (z, y) et demi-largeur, en mètres. */
const STATIONS: readonly (readonly [number, number, number, number, number])[] = TRACE.map(([bx, by, fx, fy, w]) => [
  ((bx + fx) / 2 - 766) * SCALE,
  (764 - (by + fy) / 2) * SCALE,
  ((fx - bx) / 2) * SCALE,
  ((by - fy) / 2) * SCALE,
  w,
]);
const END = TRACE.length - 1;

/** Matières de la géométrie, dans l'ordre de ses groupes. */
export const SOCK_BODY = 0;
export const SOCK_ACCENT = 1;
export const SOCK_SHADE = 2;
/** La dernière coupe : l'échelle des UV en hauteur. */
export const SOCK_END = TRACE.length - 1;

const HEEL_U = 6.4;
const HEEL_HALF = 1.15;
/** Jusqu'où le talon monte sur le côté (sinus de l'angle autour du pied, -1 : dessous, +1 : dessus). */
const HEEL_SIDE = 0.15;

/** Demi-longueur du talon à l'angle de sinus `s` : large dessous et derrière, en ogive sur le côté, nul sur le cou-de-pied. */
function heel(s: number): number {
  return HEEL_HALF * Math.sqrt(Math.max(0, 1 - (THREE.MathUtils.clamp(s + 1, 0, HEEL_SIDE + 1) / (HEEL_SIDE + 1)) ** 2.4));
}

/**
 * Les angles des colonnes de sommets : régulièrement autour du pied (la première redite à la fin, pour la texture), et
 * serrées aux deux bouts du talon, où son bord tourne vite (sans elles, sa pointe fait un crochet). Le sinus de
 * `HEEL_SIDE` étant positif, ces bouts sont à `asin` et à `π - asin`.
 */
const ANGLES: readonly number[] = [
  ...Array.from({ length: 145 }, (_, j) => (j / 144) * Math.PI * 2),
  ...[0, 0.0005, 0.002, 0.005, 0.01, 0.018, 0.03].flatMap((d) => [Math.asin(HEEL_SIDE) - d, Math.PI - Math.asin(HEEL_SIDE) + d]),
].sort((x, y) => x - y);
const COLUMNS = ANGLES.length;

/** Les bandes le long du pied : où chacune finit (indice de coupe, selon l'angle), ses rangées et sa matière. */
const BANDS: readonly { end: (sin: number) => number; rows: number; material: number }[] = [
  { end: () => 0.3, rows: 4, material: SOCK_ACCENT }, // le liseré du bord
  { end: () => 1, rows: 6, material: SOCK_BODY },
  { end: () => 1.07, rows: 2, material: SOCK_SHADE }, // la couture sous le revers
  { end: (s) => HEEL_U - heel(s), rows: 60, material: SOCK_BODY },
  { end: (s) => HEEL_U + heel(s), rows: 26, material: SOCK_ACCENT },
  { end: (s) => 12.15 - 0.2 * s, rows: 56, material: SOCK_BODY },
  { end: () => END, rows: 30, material: SOCK_ACCENT },
];

/** La valeur `k` des coupes au point `u`, d'une seule courbe ; au bout, prolongée pour que la pointe s'arrondisse. */
function along(k: number, u: number): number {
  const i = Math.min(Math.floor(u), END - 1);
  const t = u - i;
  const at = (n: number) => {
    if (n < 0) return 2 * STATIONS[0]![k]! - STATIONS[1]![k]!;
    // Au-delà du bout : le centre revient sur ses pas, les épaisseurs changent de signe.
    if (n > END) return (k < 2 ? 1 : -1) * STATIONS[END - 1]![k]!;
    return STATIONS[n]![k]!;
  };
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}

/** Deux plis souples sur le devant de la cheville : le tissu se tasse là où le pied plie. */
function folds(u: number, a: number): number {
  const front = Math.max(0, Math.sin(a)) ** 2;
  return 1 - front * (0.014 * Math.exp(-(((u - 4.1) / 0.2) ** 2)) + 0.01 * Math.exp(-(((u - 4.65) / 0.2) ** 2)));
}

/** Le point de la surface à la coupe `u` et à l'angle `a` (-90° : derrière et dessous, +90° : devant et dessus). */
function surface(u: number, a: number, out = new THREE.Vector3()): THREE.Vector3 {
  const k = folds(u, a);
  const s = Math.sin(a) * k;
  return out.set(Math.max(0, along(4, u)) * Math.cos(a) * k, along(1, u) + along(3, u) * s, along(0, u) + along(2, u) * s);
}

/** La normale de la surface, prise sur la courbe elle-même : la même quel que soit le découpage en bandes. */
function normalAt(u: number, a: number): THREE.Vector3 {
  if (u > END - 1e-4) return new THREE.Vector3(0, 0, 1);
  const e = 1e-4;
  const du = surface(u + e, a).sub(surface(Math.max(0, u - e), a));
  const da = surface(u, a + e).sub(surface(u, a - e));
  return du.cross(da).normalize();
}

interface Row {
  points: THREE.Vector3[];
  normals: THREE.Vector3[];
  uvs: [number, number][];
  /** La matière de la bande qui mène à cette rangée. */
  material: number;
}

const ring = (material: number, at: (a: number) => number, point: (a: number) => THREE.Vector3, normal: (a: number) => THREE.Vector3): Row => ({
  points: ANGLES.map(point),
  normals: ANGLES.map(normal),
  uvs: ANGLES.map((a) => [a / (Math.PI * 2), at(a) / END]),
  material,
});

/** L'ouverture : le fond, la paroi intérieure puis le bord arrondi qui rejoint le dehors. */
function opening(): Row[] {
  const THICK = 0.0025;
  const DEPTH = 2;
  const centre = new THREE.Vector3(0, along(1, DEPTH), along(0, DEPTH));
  /** Le point du bord, rentré de `inset` m vers l'axe. */
  const inside = (u: number, a: number, inset: number) => {
    const p = surface(u, a);
    const axis = new THREE.Vector3(0, along(1, u), along(0, u));
    return p.sub(axis).multiplyScalar(1 - inset / along(4, u)).add(axis);
  };
  const inward = (u: number) => (a: number) => normalAt(u, a).negate();
  const rows: Row[] = [
    ring(SOCK_SHADE, () => DEPTH, () => centre.clone(), () => new THREE.Vector3(0, 1, 0)),
    ring(SOCK_SHADE, () => DEPTH, (a) => inside(DEPTH, a, THICK), () => new THREE.Vector3(0, 1, 0)),
  ];
  for (const u of [DEPTH, 1.5, 1, 0.5, 0]) rows.push(ring(SOCK_SHADE, () => u, (a) => inside(u, a, THICK), inward(u)));
  for (let i = 1; i <= 6; i++) {
    const t = (i / 6) * Math.PI;
    rows.push(
      ring(
        SOCK_ACCENT,
        () => 0,
        (a) => inside(0, a, (THICK * (1 + Math.cos(t))) / 2).add(new THREE.Vector3(0, (Math.sin(t) * THICK) / 2, 0)),
        (a) => normalAt(0, a).multiplyScalar(-Math.cos(t)).add(new THREE.Vector3(0, Math.sin(t), 0)).normalize(),
      ),
    );
  }
  return rows;
}

/** L'extérieur, bande par bande : chaque limite de couleur tombe sur une rangée de sommets, donc un trait net. */
function outside(): Row[] {
  const rows: Row[] = [];
  let start = (_: number) => 0;
  for (const band of BANDS) {
    const from = start;
    for (let r = rows.length ? 1 : 0; r <= band.rows; r++) {
      const u = (a: number) => THREE.MathUtils.lerp(from(Math.sin(a)), band.end(Math.sin(a)), r / band.rows);
      rows.push(ring(band.material, u, (a) => surface(u(a), a), (a) => normalAt(u(a), a)));
    }
    start = band.end;
  }
  return rows;
}

/**
 * Une chaussette de cycliste, posée sur le sol (y = 0), le pied vers +Z : la photo de la case des chaussettes. Le modèle
 * du personnage n'en a pas sous la chaussure, et Tom la veut seule, sans chaussure. Liseré au bord, talon et pointe d'un
 * ton qui tranche, ouverture creuse : trois groupes (`SOCK_BODY`, `_ACCENT`, `_SHADE`). Le tricot vient de `sock-knit.ts`.
 */
export function sockGeometry(): THREE.BufferGeometry {
  const rows = [...opening(), ...outside()];
  const positions = rows.flatMap((row) => row.points.flatMap((p) => p.toArray()));
  const normals = rows.flatMap((row) => row.normals.flatMap((n) => n.toArray()));
  const uvs = rows.flatMap((row) => row.uvs.flat());
  const faces: number[][] = [[], [], []];
  for (let i = 0; i + 1 < rows.length; i++) {
    const out = faces[rows[i + 1]!.material]!;
    for (let j = 0; j + 1 < COLUMNS; j++) {
      const a = i * COLUMNS + j;
      out.push(a, a + COLUMNS, a + 1, a + 1, a + COLUMNS, a + COLUMNS + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(faces.flat());
  let from = 0;
  faces.forEach((f, material) => {
    g.addGroup(from, f.length, material);
    from += f.length;
  });
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox!.min.y, 0);
  return g;
}
