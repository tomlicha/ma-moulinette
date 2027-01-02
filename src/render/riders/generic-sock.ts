import * as THREE from 'three/webgpu';

/**
 * Les coupes de la chaussette, du revers au bout du pied : centre (z, y), demi-épaisseur vers l'avant et le dessus (z, y)
 * et demi-largeur. La jambe descend, s'affine à la cheville, le talon ressort, puis le pied file vers l'avant (+Z).
 */
const STATIONS: readonly (readonly [number, number, number, number, number])[] = [
  [0, 0.25, 0.043, 0, 0.043], // 0 : bord du revers
  [0, 0.21, 0.0425, 0, 0.0425], // 1 : bas du revers
  [-0.0015, 0.175, 0.0405, 0, 0.0405], // 2 : mollet
  [-0.001, 0.133, 0.033, 0, 0.0325],
  [0.001, 0.1, 0.029, 0, 0.0285], // 4 : cheville
  [-0.002, 0.074, 0.038, 0.008, 0.032],
  [-0.0015, 0.052, 0.0475, 0.018, 0.035], // 6 : pointe du talon
  [0.013, 0.034, 0.047, 0.028, 0.036],
  [0.04, 0.028, 0.038, 0.026, 0.033], // 8 : creux de la voûte
  [0.0775, 0.0275, 0.0225, 0.02, 0.0345],
  [0.12, 0.0225, 0.008, 0.0225, 0.042], // 10 : avant du pied
  [0.16, 0.021, 0, 0.021, 0.041],
  [0.184, 0.0188, 0, 0.0172, 0.0345],
  [0.197, 0.0176, 0, 0.0102, 0.022],
  [0.202, 0.0168, 0, 0, 0], // 14 : bout
];
const END = STATIONS.length - 1;
/** Les côtes du revers et de la jambe. */
const RIBS = 24;

/** Matières de la géométrie, dans l'ordre de ses groupes. */
export const SOCK_BODY = 0;
export const SOCK_ACCENT = 1;
export const SOCK_SHADE = 2;

const HEEL_U = 6.3;
const HEEL_HALF = 1.3;
/** Jusqu'où le talon monte sur le côté (sinus de l'angle autour du pied, -1 : dessous, +1 : dessus). */
const HEEL_SIDE = 0.45;

/** Demi-longueur du talon à l'angle de sinus `s` : large dessous et derrière, en ogive sur le côté, nul sur le cou-de-pied. */
function heel(s: number): number {
  return HEEL_HALF * (1 - (THREE.MathUtils.clamp(s + 1, 0, HEEL_SIDE + 1) / (HEEL_SIDE + 1)) ** 2.4) ** 0.5;
}

/**
 * Les angles des colonnes de sommets : régulièrement autour du pied, et serrées aux deux bouts du talon, où son bord
 * tourne vite (sans elles, sa pointe fait un crochet).
 */
const ANGLES: readonly number[] = [
  ...Array.from({ length: 144 }, (_, j) => (j / 144) * Math.PI * 2),
  ...[0, 0.0005, 0.002, 0.005, 0.01, 0.018, 0.03].flatMap((d) => [Math.asin(HEEL_SIDE) - d, Math.PI - Math.asin(HEEL_SIDE) + d]),
].sort((x, y) => x - y);
const AROUND = ANGLES.length;

/** Les bandes le long du pied : où chacune finit (indice de coupe, selon l'angle), ses rangées et sa matière. */
const BANDS: readonly { end: (sin: number) => number; rows: number; material: number }[] = [
  { end: () => 0.26, rows: 3, material: SOCK_BODY },
  { end: () => 0.58, rows: 3, material: SOCK_ACCENT },
  { end: () => 0.7, rows: 2, material: SOCK_BODY },
  { end: () => 0.86, rows: 2, material: SOCK_ACCENT },
  { end: () => 0.97, rows: 2, material: SOCK_BODY },
  { end: () => 1.03, rows: 3, material: SOCK_BODY },
  { end: () => 1.13, rows: 2, material: SOCK_SHADE },
  { end: (s) => HEEL_U - heel(s), rows: 44, material: SOCK_BODY },
  { end: (s) => HEEL_U + heel(s), rows: 26, material: SOCK_ACCENT },
  // Le maintien de la voûte, redressé : plus avancé sous le pied que dessus.
  { end: (s) => 8.75 - 0.4 * s, rows: 10, material: SOCK_BODY },
  { end: (s) => 9.7 - 0.25 * s, rows: 12, material: SOCK_SHADE },
  { end: (s) => 10.75 - 0.15 * s, rows: 14, material: SOCK_BODY },
  { end: () => END, rows: 24, material: SOCK_ACCENT },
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

/** Le relief du tricot : le revers un peu plus épais et côtelé, des côtes fines sur la jambe et sur la voûte. */
function knit(u: number, a: number): number {
  const cuff = 1 - THREE.MathUtils.smoothstep(u, 0.96, 1.08);
  const leg = THREE.MathUtils.smoothstep(u, 1.1, 1.4) * (1 - THREE.MathUtils.smoothstep(u, 3.4, 4.2));
  const s = Math.sin(a);
  const arch = THREE.MathUtils.smoothstep(u + 0.4 * s, 8.75, 8.95) * (1 - THREE.MathUtils.smoothstep(u + 0.25 * s, 9.5, 9.7));
  return 1 + 0.06 * cuff + Math.cos(a * RIBS) * (0.018 * cuff + 0.012 * leg + 0.012 * arch);
}

/** Le point de la surface à la coupe `u` et à l'angle `a` (-90° : derrière et dessous, +90° : devant et dessus). */
function surface(u: number, a: number, out = new THREE.Vector3()): THREE.Vector3 {
  const k = knit(u, a);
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
  /** La matière de la bande qui mène à cette rangée. */
  material: number;
}

const ring = (material: number, point: (a: number) => THREE.Vector3, normal: (a: number) => THREE.Vector3): Row => ({
  points: ANGLES.map(point),
  normals: ANGLES.map(normal),
  material,
});

/** L'ouverture : le fond, la paroi intérieure puis le bord arrondi qui rejoint le dehors. */
function opening(): Row[] {
  const THICK = 0.004;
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
    ring(SOCK_SHADE, () => centre.clone(), () => new THREE.Vector3(0, 1, 0)),
    ring(SOCK_SHADE, (a) => inside(DEPTH, a, THICK), () => new THREE.Vector3(0, 1, 0)),
  ];
  for (const u of [DEPTH, 1.5, 1, 0.5, 0]) rows.push(ring(SOCK_SHADE, (a) => inside(u, a, THICK), inward(u)));
  for (let i = 1; i <= 6; i++) {
    const t = (i / 6) * Math.PI;
    rows.push(
      ring(
        SOCK_BODY,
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
      rows.push(ring(band.material, (a) => surface(u(a), a), (a) => normalAt(u(a), a)));
    }
    start = band.end;
  }
  return rows;
}

/**
 * Une chaussette de cycliste, posée sur le sol (y = 0), le pied vers +Z : la photo de la case des chaussettes. Le modèle
 * du personnage n'en a pas sous la chaussure, et Tom la veut seule, sans chaussure. Revers côtelé à deux bandes, talon et
 * pointe d'un ton qui tranche, maintien sous la voûte, ouverture creuse : trois groupes (`SOCK_BODY`, `_ACCENT`, `_SHADE`).
 */
export function sockGeometry(): THREE.BufferGeometry {
  const rows = [...opening(), ...outside()];
  const positions = rows.flatMap((row) => row.points.flatMap((p) => p.toArray()));
  const normals = rows.flatMap((row) => row.normals.flatMap((n) => n.toArray()));
  const faces: number[][] = [[], [], []];
  for (let i = 0; i + 1 < rows.length; i++) {
    const out = faces[rows[i + 1]!.material]!;
    for (let j = 0; j < AROUND; j++) {
      const a = i * AROUND + j;
      const b = i * AROUND + ((j + 1) % AROUND);
      out.push(a, a + AROUND, b, b, a + AROUND, b + AROUND);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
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
