/**
 * La forme de la chaussure de route : ses lignes de profil et la surface de la tige et de la semelle qui en découlent.
 *
 * Repère : talon à `x = -L/2`, pointe vers +x, dessous de la semelle à `y = 0`, `z` vers un côté (`outer` donne celui de
 * l'extérieur du pied). `t` va du talon (0) à la pointe (1) ; `phi` tourne autour de la section : 0 sur le dessus,
 * `±π/2` à la jonction avec la semelle, du côté `z` de même signe.
 */
import { Vector3 } from 'three';
import { keys, roundEnds } from './mesh.ts';

/** Longueur hors tout (pointure 43). */
export const ROAD_SHOE_LENGTH = 0.28;
const L = ROAD_SHOE_LENGTH;
/** Hauteur du chant de la semelle, à plat sous le pied. */
export const ROAD_SOLE = 0.009;

export const at = (t: number) => (t - 0.5) * L;

/** Dessous de la semelle : talon à peine biseauté, bout relevé. */
export const bottom = keys([[0, 0.01], [0.05, 0.002], [0.14, 0], [0.25, 0.0015], [0.4, 0.006], [0.56, 0.001], [0.74, 0], [0.86, 0.004], [0.94, 0.012], [1, 0.022]]);
/** Jonction de la tige et de la semelle : elle remonte en coque au talon et en pare-pierres au bout. */
export const soleTop = keys([[0, 0.028], [0.07, 0.024], [0.2, 0.015], [0.36, 0.015], [0.5, 0.01], [0.74, 0.009], [0.86, 0.012], [0.94, 0.02], [1, 0.029]]);
/** Ligne du dessus : languette de talon, col, cou-de-pied, puis une descente tendue jusqu'au bout plat. */
export const top = keys([[0, 0.09], [0.06, 0.099], [0.14, 0.09], [0.24, 0.09], [0.32, 0.1], [0.38, 0.103], [0.46, 0.095], [0.56, 0.081], [0.66, 0.067], [0.76, 0.057], [0.86, 0.052], [0.94, 0.048], [1, 0.038]]);
/** Demi-largeur à la jonction. */
export const width = keys([[0, 0.036], [0.07, 0.045], [0.18, 0.046], [0.32, 0.043], [0.46, 0.044], [0.6, 0.049], [0.7, 0.052], [0.8, 0.0505], [0.9, 0.046], [1, 0.037]]);

/** Resserrement des deux bouts : 0 à la pointe et au talon. */
export const ends = (t: number) => roundEnds(t * L, 0, L, 0.042, 0.058);
/** Axe de la chaussure : la pointe rentre un peu vers l'intérieur du pied. */
export const axis = (t: number, outer: 1 | -1) => -outer * 0.006 * Math.max(0, (t - 0.68) / 0.32) ** 2;

/** Point de la tige à `t`, `phi` (dans `[-π/2, π/2]`). */
export function upper(t: number, phi: number, outer: 1 | -1): Vector3 {
  const k = ends(t);
  const yj = soleTop(t);
  const h = (top(t) - yj) * k ** (t < 0.5 ? 0.3 : 0.34);
  const n = 2.5;
  const up = Math.max(0, Math.cos(phi)) ** (2 / n);
  const side = Math.abs(Math.sin(phi)) ** (2 / n);
  // Flancs pleins à la jonction, resserrés vers le dessus : davantage sur l'avant-pied, peu autour de la cheville.
  const taper = 0.1 + 0.22 * Math.min(1, Math.max(0, (t - 0.32) / 0.3));
  return new Vector3(at(t), yj + h * up, axis(t, outer) + Math.sign(phi) * width(t) * k * side * (1 - taper * up ** 1.6));
}

/** Normale de la tige à `t`, `phi`, vers l'extérieur. */
export function normal(t: number, phi: number, outer: 1 | -1): Vector3 {
  const u = Math.min(0.99, Math.max(0.01, t));
  const q = Math.min(Math.PI / 2 - 0.02, Math.max(-Math.PI / 2 + 0.02, phi));
  const dt = upper(u + 0.004, q, outer).sub(upper(u - 0.004, q, outer));
  const dphi = upper(u, q + 0.015, outer).sub(upper(u, q - 0.015, outer));
  const n = dphi.cross(dt).normalize();
  const p = upper(u, q, outer);
  if (n.dot(new Vector3(0, p.y - soleTop(u), p.z - axis(u, outer))) < 0) n.negate();
  return n;
}

/** Point de la tige soulevé de `h` le long de la normale. */
export const lifted = (t: number, phi: number, h: number, outer: 1 | -1) => upper(t, phi, outer).addScaledVector(normal(t, phi, outer), h);

/**
 * Section de la semelle à `t`, d'un bord de jonction à l'autre en passant dessous : le chant déborde en haut, puis
 * rentre sous le pied.
 */
export function soleSection(t: number, outer: 1 | -1): Vector3[] {
  const k = ends(t);
  const yt = soleTop(t);
  const yb = yt + (bottom(t) - yt) * k ** 0.25;
  const w = width(t);
  const side: [number, number][] = [
    [w - 0.0006, yt + 0.0008],
    [w + 0.0019, yt - 0.0012],
    [w + 0.0012, yb + (yt - yb) * 0.42],
    [w - 0.0018, yb + 0.0016],
    [w - 0.0085, yb],
  ];
  const z = (v: number, s: number) => axis(t, outer) + s * Math.max(0, v) * k;
  const point = (y: number, zv: number) => new Vector3(at(t), y, zv);
  return [...side.map(([v, y]) => point(y, z(v, 1))), point(yb, axis(t, outer)), ...[...side].reverse().map(([v, y]) => point(y, z(v, -1)))];
}

/** Pas le long de la chaussure, resserrés aux deux bouts. */
export const STATIONS = [0, 0.004, 0.011, 0.022, 0.037, 0.055, ...Array.from({ length: 35 }, (_, i) => 0.078 + i * 0.0248), 0.945, 0.963, 0.978, 0.989, 0.996, 1];
