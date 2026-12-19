/**
 * La matière et les défauts du sol, peints par le code : une bande de route et une tuile de pré, en octets RVBA. Sans
 * three.js ; `ground-wear.ts` en fait des textures. Le même dessin à chaque chargement, et des bords qui se raccordent.
 * Par étapes de quelques millisecondes, pour ne jamais figer le lancement de la sortie.
 */
import type { Steps } from '../../shared/util/background';
import { mulberry32 } from '../core/noise';

/** Période de la bande de route, le long de la route, en m (sa largeur est celle de la chaussée). */
export const ROAD_TILE_M = 28;
/** Côté de la tuile de pré, en m. */
export const GROUND_TILE_M = 12;
export const ROAD_SIZE = { w: 512, h: 2048 } as const;
export const GROUND_SIZE = 1024;

/** Peintre d'une tuile qui se raccorde bord à bord. */
function painter(w: number, h: number) {
  const data = new Uint8Array(w * h * 4);
  // `floor`, pas `| 0` : une coordonnée de -0,5 va sur le bord opposé, pas sur la première rangée.
  const at = (x: number, y: number) => ((((Math.floor(y) % h) + h) % h) * w + (((Math.floor(x) % w) + w) % w)) * 4;
  const clamp = (v: number) => Math.max(0, Math.min(255, v));
  const add = (c: number, x: number, y: number, dv: number) => {
    const i = at(x, y) + c;
    data[i] = clamp(data[i]! + dv);
  };
  return {
    data,
    add,
    fill(c: number, v: number) {
      for (let i = c; i < data.length; i += 4) data[i] = v;
    },
    set(c: number, x: number, y: number, v: number) {
      data[at(x, y) + c] = clamp(v);
    },
    dot(c: number, x: number, y: number, r: number, dv: number) {
      for (let dy = -Math.ceil(r); dy <= r; dy++) for (let dx = -Math.ceil(r); dx <= r; dx++) if (dx * dx + dy * dy <= r * r) add(c, x + dx, y + dy, dv);
    },
  };
}

/** Bruit lissé périodique à une dimension, de période 1. */
function wave(rand: () => number, n: number) {
  const v = Array.from({ length: n }, rand);
  return (t: number) => {
    const x = (((t % 1) + 1) % 1) * n;
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return v[i % n]! * (1 - u) + v[(i + 1) % n]! * u;
  };
}

/**
 * La bande de route, large de `widthM` : en R le grain des gravillons, en V les défauts (traces de roues, rustines,
 * fissures), en B le sable qui mord sur les bords. 128 : le bitume tel quel.
 */
export function* paintRoad(widthM: number): Steps<Uint8Array<ArrayBuffer>> {
  const { w: W, h: H } = ROAD_SIZE;
  const p = painter(W, H);
  const rand = mulberry32(20261218);
  const px = W / widthM; // texels par mètre
  p.fill(0, 128);
  p.fill(1, 128);
  p.fill(2, 0);
  p.fill(3, 255);
  yield;

  for (let i = 0; i < 45000; i++) {
    if (i % 3000 === 0) yield;
    const light = rand() < 0.5;
    p.dot(0, rand() * W, rand() * H, 0.7 + rand() * rand() * 2, light ? 18 + rand() * 34 : -(18 + rand() * 28));
  }

  // Traces de roues polies, une paire par voie, et une bande un peu plus sombre au milieu de chaque voie.
  const wobble = wave(rand, 7);
  for (const lane of [-1.75, 1.75]) {
    for (let y = 0; y < H; y++) {
      if (y % 128 === 0) yield;
      const drift = (wobble(y / H + lane) - 0.5) * 0.18;
      for (let x = 0; x < W; x++) {
        const lat = x / px - widthM / 2 - lane - drift;
        const track = Math.exp(-(((Math.abs(lat) - 0.72) / 0.24) ** 2));
        const oil = Math.exp(-((lat / 0.22) ** 2));
        p.add(1, x, y, track * 17 - oil * 9);
      }
    }
  }

  // Rustines : des rectangles de bitume neuf ou vieilli, au joint plus sombre.
  for (let i = 0; i < 4; i++) {
    yield;
    const w = (0.6 + rand() * 1.4) * px;
    const l = (0.9 + rand() * 2.8) * px;
    const x0 = rand() * (W - w);
    const y0 = ((i + rand() * 0.6) / 4) * H;
    const tone = rand() < 0.7 ? -(14 + rand() * 8) : 9 + rand() * 5;
    const ex = wave(rand, 3);
    const ey = wave(rand, 3);
    for (let y = 0; y < l; y++) {
      const a = ex(y / l) * 7;
      const b = ex(y / l + 0.5) * 7;
      for (let x = a; x < w - b; x++) {
        const top = ey(x / w) * 7;
        const bottom = l - ey(x / w + 0.5) * 7;
        if (y < top || y > bottom) continue;
        const seam = x < a + 3 || x > w - b - 3 || y < top + 3 || y > bottom - 3;
        p.add(1, x0 + x, y0 + y, seam ? -30 : tone);
      }
    }
  }

  // Fissures rebouchées, fines : des marches au hasard, en travers ou dans le sens de la route, parfois ramifiées.
  const crack = (x: number, y: number, dir: number, len: number, r: number) => {
    for (let k = 0; k < len; k++) {
      dir += (rand() - 0.5) * 0.45;
      x += Math.cos(dir);
      y += Math.sin(dir);
      p.set(1, x, y, 84);
      if (r > 1.3) p.set(1, x + 1, y, 100);
      if (rand() < 0.003 && r > 0.8) crack(x, y, dir + (rand() < 0.5 ? 1.1 : -1.1), len * 0.3, r - 0.6);
    }
  };
  for (let i = 0; i < 20; i++) {
    yield;
    const across = rand() < 0.45;
    const base = across ? (rand() < 0.5 ? 0 : Math.PI) : Math.PI / 2;
    crack(rand() * W, rand() * H, base, across ? 90 + rand() * 240 : 140 + rand() * 380, 0.6 + rand() * 1.4);
  }

  // Bords : le sable du bas-côté mord sur le bitume, en une limite doucement ondulée.
  for (const side of [0, 1]) {
    yield;
    const slow = wave(rand, 19);
    const fast = wave(rand, 60);
    for (let y = 0; y < H; y++) {
      const bite = Math.max(0, slow(y / H) * 0.2 + fast(y / H) * 0.03 - 0.07) * px;
      for (let x = 0; x < bite; x++) p.set(2, side ? W - 1 - x : x, y, 255);
    }
  }
  return p.data;
}

/**
 * La tuile de pré : en R les brins (clairs et sombres autour de 128), en V la terre nue, en B l'herbe jaunie, en A le
 * trèfle (140) et les petites fleurs (0) ; 255 ailleurs.
 */
export function* paintGround(): Steps<Uint8Array<ArrayBuffer>> {
  const S = GROUND_SIZE;
  const p = painter(S, S);
  const rand = mulberry32(318);
  const px = S / GROUND_TILE_M;
  p.fill(0, 128);
  p.fill(1, 0);
  p.fill(2, 0);
  p.fill(3, 255);
  yield;

  /** Une tache au contour irrégulier, adoucie sur la part `soft` de son rayon. */
  const blob = (c: number, cx: number, cy: number, r: number, v: number, soft: number) => {
    const edge = wave(rand, 9);
    const fine = wave(rand, 37);
    for (let y = -r * 1.5; y <= r * 1.5; y++) {
      for (let x = -r * 1.5; x <= r * 1.5; x++) {
        const a = Math.atan2(y, x) / (2 * Math.PI);
        const rr = r * (0.55 + edge(a) * 0.7 + fine(a) * 0.3);
        const d = Math.hypot(x, y) / rr;
        if (d < 1) p.add(c, cx + x, cy + y, v * Math.min(1, (1 - d) / soft));
      }
    }
  };
  // Touffes plus claires et plus sombres, puis les brins.
  for (let i = 0; i < 240; i++) {
    if (i % 20 === 0) yield;
    blob(0, rand() * S, rand() * S, (0.08 + rand() * 0.22) * px, rand() < 0.5 ? -16 : 14, 0.6);
  }
  for (let i = 0; i < 30000; i++) {
    if (i % 2000 === 0) yield;
    let x = rand() * S;
    let y = rand() * S;
    const a = -Math.PI / 2 + (rand() - 0.5) * 2.2;
    const len = 3 + rand() * 9;
    const dv = rand() < 0.55 ? -(24 + rand() * 34) : 22 + rand() * 38;
    for (let k = 0; k < len; k++) {
      p.add(0, x, y, dv);
      p.add(0, x + 1, y, dv * 0.6);
      x += Math.cos(a);
      y += Math.sin(a);
    }
  }
  // Terre nue, avec quelques mottes autour.
  for (let i = 0; i < 16; i++) {
    yield;
    const cx = rand() * S;
    const cy = rand() * S;
    const r = (0.12 + rand() * rand() * 0.55) * px;
    blob(1, cx, cy, r, 255, 0.18);
    for (let k = 0; k < 4; k++) p.dot(1, cx + (rand() - 0.5) * r * 3.4, cy + (rand() - 0.5) * r * 3.4, 1 + rand() * 2.5, 200);
  }
  for (let i = 0; i < 18; i++) {
    yield;
    blob(2, rand() * S, rand() * S, (0.35 + rand() * 1.1) * px, 210, 0.55);
  }
  // Trèfle : des ronds de petites feuilles par trois.
  for (let i = 0; i < 60; i++) {
    if (i % 4 === 0) yield;
    const cx = rand() * S;
    const cy = rand() * S;
    const r = (0.1 + rand() * 0.45) * px;
    for (let k = 0; k < r * r * 0.09; k++) {
      const a = rand() * 6.283;
      const d = Math.sqrt(rand()) * r;
      for (let j = 0; j < 3; j++) {
        const lx = cx + Math.cos(a) * d + Math.cos(j * 2.1) * 3;
        const ly = cy + Math.sin(a) * d + Math.sin(j * 2.1) * 3;
        for (let q = 0; q < 14; q++) p.set(3, lx + (q % 4) - 1.5, ly + Math.floor(q / 4) - 1.5, 140);
      }
    }
  }
  // Petites fleurs, par bouquets.
  yield;
  for (let i = 0; i < 90; i++) {
    const cx = rand() * S;
    const cy = rand() * S;
    for (let k = 1 + Math.floor(rand() * 6); k > 0; k--) {
      const x = cx + (rand() - 0.5) * 40;
      const y = cy + (rand() - 0.5) * 40;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 5) p.set(3, x + dx, y + dy, 0);
    }
  }
  return p.data;
}

/** Une tuile deux fois plus petite (profil tactile) : la moyenne de quatre texels. */
export function halve(data: Uint8Array, w: number, h: number): Uint8Array<ArrayBuffer> {
  const hw = w / 2;
  const hh = h / 2;
  const out = new Uint8Array(hw * hh * 4);
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < hw; x++) {
      const i = (2 * y * w + 2 * x) * 4;
      for (let c = 0; c < 4; c++) {
        out[(y * hw + x) * 4 + c] = Math.round((data[i + c]! + data[i + 4 + c]! + data[i + w * 4 + c]! + data[i + w * 4 + 4 + c]!) / 4);
      }
    }
  }
  return out;
}
