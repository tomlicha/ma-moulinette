/**
 * Le cadre et le poste de pilotage moulés d'un seul tenant, comme un cadre carbone : les tubes profilés sont des
 * surfaces implicites (`sdf.ts`) fondues les unes dans les autres. Des tubes balayés qui se croisent laissaient des bouts
 * qui dépassaient et des marches à chaque raccord. La fourche s'y raccorde au plus juste.
 */
import { CatmullRomCurve3, Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { keys, MeshBuilder } from './mesh.ts';
import { BAR_CENTER, BB, forwardPerp, FRONT_AXLE, HEAD_BOTTOM, HEAD_TOP, REAR_AXLE, SEAT_CLUSTER, SEAT_DIR, STEER_FWD, STEER_UP, STEM_BASE, TIRE_HALF, TIRE_R } from './bike-geometry.ts';
import { Body, polygonize, simplify, smax, smin, splitRegions, Tube } from './sdf.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);
const SKIN = { joints: [0], weights: [1] };

type Profile = (t: number) => number;

interface Shell {
  points: Vector3[];
  front: Vector3;
  /** Demi-axes de la section, selon la position relative `t` : devant (ou dessus), derrière (ou dessous), côté. */
  ahead: Profile;
  behind: Profile;
  half: Profile;
  /** Exposant de la section (2 : ellipse). */
  round?: number;
  /** Queue coupée d'un profil d'aile (Kamm). */
  kamm?: boolean;
  region?: (t: number, theta: number) => number;
}

/**
 * Rayon d'une superellipse dans la direction `theta`. `ovalRadius` (sdf.ts) prend l'angle paramétrique pour l'angle réel :
 * sur une section bien plus profonde que large, chaque flanc gonflait puis se pinçait au milieu, et la rainure coupait le
 * tube en deux.
 */
export function sectionRadius(theta: number, front: number, back: number, half: number, n: number): number {
  const c = Math.cos(theta);
  return (Math.abs(c / (c >= 0 ? front : back)) ** n + Math.abs(Math.sin(theta) / half) ** n) ** (-1 / n);
}

/** Un tube profilé du cadre, prêt à être fondu avec les autres. */
function tube(o: Shell): Tube {
  const length = o.points.slice(1).reduce((s, p, i) => s + p.distanceTo(o.points[i]!), 0);
  const t = (s: number) => Math.min(1, Math.max(0, s / length));
  return new Tube({
    points: o.points,
    blend: 0.03,
    front: o.front,
    radius: (s, th) => {
      const u = t(s);
      const r = sectionRadius(th, o.ahead(u), o.behind(u), o.half(u), o.round ?? 2.3);
      const c = Math.cos(th);
      return o.kamm && c < 0 ? Math.min(r, (o.behind(u) * 0.82) / -c) : r;
    },
    region: (s, th) => o.region?.(t(s), th) ?? REGION.frame,
    skin: () => SKIN,
  });
}

/** Points le long d'une courbe lisse passant par `controls`. */
const curved = (controls: Vector3[], n = 24) => new CatmullRomCurve3(controls, false, 'centripetal').getSpacedPoints(n - 1);

const NORMAL_STEP = 0.004;

/** Surface implicite extraite, découpée par zones et simplifiée, posée dans `b`. */
async function mould(b: MeshBuilder, body: Body, min: Vector3, max: Vector3, triangles: number) {
  const dense = polygonize(body, min, max, 0.003);
  const split = splitRegions(body, dense.positions, dense.indices);
  const g = new Vector3();
  const normals = new Float32Array(split.points.length * 3);
  split.points.forEach(({ p }, i) => normals.set(body.gradient(p, g, NORMAL_STEP).toArray(), i * 3));
  const simple = await simplify(split.points, split.indices, triangles, 0.004, undefined, { values: normals, weight: 0.6 });
  b.addMesh(
    simple.points.map(({ p, r }) => ({ p, n: body.gradient(p, new Vector3(), NORMAL_STEP), region: r, skin: SKIN })),
    simple.indices,
  );
}

/** Le demi-espace au-delà du plan passant par `at` : positif du côté de `dir`. */
const beyond = (at: Vector3, dir: Vector3) => (x: number, y: number, z: number) => (x - at.x) * dir.x + (y - at.y) * dir.y + (z - at.z) * dir.z;

/** Le jeu laissé autour des pneus. */
const TYRE_CLEARANCE = 0.0085;
/**
 * Le tube de selle est découpé en rond autour de la roue arrière, flancs compris : creusé au plus juste du pneu, ses flancs
 * l'enjambaient et, de profil, il avait l'air de frotter.
 */
const SEAT_CUTOUT = TIRE_R + 0.017;

/** Distance au pneu de la roue d'axe `axle` : un tore. */
const tyre = (axle: Vector3, x: number, y: number, z: number) => Math.hypot(Math.hypot(y - axle.y, z - axle.z) - (TIRE_R - TIRE_HALF), x) - TIRE_HALF;

/** Le cadre et la fourche, d'un seul tenant. */
export async function monocoque(b: MeshBuilder): Promise<void> {
  // Tube de direction : profond vers l'arrière, où les tubes horizontal et diagonal viennent se fondre.
  const headTop = HEAD_TOP.clone().addScaledVector(STEER_UP, 0.012);
  const headBottom = HEAD_BOTTOM.clone().addScaledVector(STEER_UP, -0.012);
  const head = tube({
    points: [headTop, headBottom],
    front: STEER_FWD,
    ahead: keys([[0, 0.031], [0.5, 0.028], [1, 0.036]]),
    behind: keys([[0, 0.05], [0.45, 0.046], [1, 0.062]]),
    half: keys([[0, 0.027], [0.5, 0.024], [1, 0.031]]),
  });
  const headCut = [beyond(headTop, STEER_UP), beyond(headBottom, STEER_UP.clone().negate())];

  // Tube horizontal : presque droit, plat, affiné vers la selle.
  const top = tube({
    points: curved([V(0, 0.808, 0.37), V(0, 0.791, 0.23), V(0, 0.771, 0.03), SEAT_CLUSTER.clone().add(V(0, 0.002, -0.004))]),
    front: Y,
    ahead: keys([[0, 0.017], [0.5, 0.0145], [1, 0.015]]),
    behind: keys([[0, 0.038], [0.25, 0.029], [0.5, 0.024], [0.75, 0.022], [1, 0.03]]),
    half: keys([[0, 0.02], [0.3, 0.019], [0.75, 0.017], [1, 0.02]]),
    round: 2.8,
  });

  // Tube diagonal : un seul volume, des flancs tendus et une épaisseur qui grossit d'un trait jusqu'au boîtier ; le nom
  // sur ses flancs. La section est centrée sur son axe : décentrée, la lumière y traçait une ligne sur toute la longueur et
  // l'on croyait voir deux tubes.
  const dtA = HEAD_BOTTOM.clone().add(V(0, 0.03, -0.016));
  const dtB = BB.clone().add(V(0, 0.012, 0.012));
  const under = forwardPerp(dtB.clone().sub(dtA).normalize());
  const onSides = (th: number) => Math.abs(Math.cos(th)) < Math.sin(0.42);
  const letters = Array.from({ length: 6 }, (_, k) => 0.33 + k * 0.054);
  // Le dessus file droit ; le dessous s'évase vers le bout d'une seule courbe, qui rejoint le boîtier sans décroché.
  const depth = (t: number) => 0.0335 + 0.0135 * t;
  const down = tube({
    points: [dtA.clone().addScaledVector(under, -0.008), dtB.clone().addScaledVector(under, -0.008)],
    front: under,
    ahead: (t) => 0.0345 + 0.0235 * t ** 3,
    behind: depth,
    half: keys([[0, 0.021], [0.3, 0.025], [0.75, 0.03], [1, 0.0405]]),
    round: 3.2,
    region: (t, th) => (onSides(th) && letters.some((a) => t > a && t < a + 0.038) ? REGION.decal : REGION.frame),
  });

  // Tube de selle : large au boîtier, creusé autour de la roue arrière.
  const seatTop = SEAT_CLUSTER.clone().addScaledVector(SEAT_DIR, 0.018);
  const seat = tube({
    points: [BB.clone().addScaledVector(SEAT_DIR, 0.02), seatTop],
    front: forwardPerp(SEAT_DIR),
    ahead: keys([[0, 0.034], [0.33, 0.034], [0.8, 0.022], [1, 0.022]]),
    behind: keys([[0, 0.052], [0.2, 0.031], [0.45, 0.046], [0.75, 0.045], [1, 0.04]]),
    half: keys([[0, 0.034], [0.3, 0.021], [0.85, 0.018], [1, 0.021]]),
    kamm: true,
  });
  const seatCut = beyond(seatTop, SEAT_DIR);
  // Le bout arrondi du tube diagonal ressortirait devant le tube de direction.
  const downCut = beyond(HEAD_BOTTOM.clone().addScaledVector(STEER_FWD, 0.008), STEER_FWD);

  // Boîtier de pédalier, large.
  const shell = tube({
    points: [V(0.044, BB.y, BB.z), V(-0.044, BB.y, BB.z)],
    front: Z,
    ahead: () => 0.044,
    behind: () => 0.044,
    half: () => 0.044,
    round: 2,
  });
  const shellCut = (x: number) => Math.abs(x) - 0.046;

  // Haubans très abaissés et bases, par paires ; les bases passent au deuxième ton vers les pattes.
  const junction = BB.clone().addScaledVector(SEAT_DIR, 0.355);
  const stays = [1, -1].flatMap((side) => [
    tube({
      points: curved([junction.clone().add(V(side * 0.008, -0.004, -0.006)), V(side * 0.032, 0.545, -0.19), V(side * 0.052, 0.455, -0.29), V(side * 0.067, REAR_AXLE.y + 0.012, REAR_AXLE.z + 0.006)]),
      front: forwardPerp(junction.clone().sub(REAR_AXLE).normalize()),
      ahead: keys([[0, 0.012], [0.2, 0.0105], [1, 0.0085]]),
      behind: keys([[0, 0.022], [0.2, 0.019], [1, 0.012]]),
      half: keys([[0, 0.0105], [0.2, 0.0095], [1, 0.0078]]),
    }),
    tube({
      points: curved([V(side * 0.03, BB.y + 0.006, -0.025), V(side * 0.056, 0.291, -0.14), V(side * 0.067, REAR_AXLE.y, REAR_AXLE.z + 0.01)]),
      front: Y,
      ahead: keys([[0, 0.027], [0.4, 0.017], [1, 0.011]]),
      behind: keys([[0, 0.023], [0.4, 0.0145], [1, 0.0095]]),
      half: keys([[0, 0.017], [0.4, 0.012], [1, 0.009]]),
      round: 2.8,
      region: (t) => (t > 0.45 ? REGION.frameAlt : REGION.frame),
    }),
    // Pattes arrière.
    tube({
      points: [V(side * 0.068, REAR_AXLE.y + 0.016, REAR_AXLE.z + 0.012), V(side * 0.068, REAR_AXLE.y - 0.006, REAR_AXLE.z - 0.003)],
      front: Z,
      ahead: () => 0.011,
      behind: () => 0.011,
      half: () => 0.0068,
      region: () => REGION.frameAlt,
    }),
  ]);

  // La fourche : les fourreaux sortent de sous le tube de direction et filent vers l'avant (déport), pointes au deuxième ton.
  const fork = (d: number, f: number, x: number) => HEAD_BOTTOM.clone().addScaledVector(STEER_UP, -d).addScaledVector(STEER_FWD, f).add(V(x, 0, 0));
  const blades = [1, -1].map((side) =>
    tube({
      points: curved([fork(-0.004, 0, side * 0.012), fork(0.03, 0.001, side * 0.038), fork(0.1, 0.003, side * 0.048), fork(0.19, 0.012, side * 0.053), fork(0.28, 0.028, side * 0.058), fork(0.366, 0.0505, side * 0.058)]),
      front: STEER_FWD,
      ahead: keys([[0, 0.03], [0.3, 0.021], [1, 0.012]]),
      behind: keys([[0, 0.04], [0.2, 0.042], [0.4, 0.038], [1, 0.02]]),
      half: keys([[0, 0.021], [0.3, 0.0155], [1, 0.0095]]),
      kamm: true,
      region: (t) => (t > 0.72 ? REGION.frameAlt : REGION.frame),
    }),
  );

  const main = [head, top, down, seat, shell];
  const body = new Body([...main, ...stays, ...blades], (d, x, y, z) => {
    const headD = smax(smax(d[0]!, headCut[0]!(x, y, z), 0.006), headCut[1]!(x, y, z), 0.003);
    let frame = smin(headD, d[1]!, 0.02);
    frame = smin(frame, smax(d[2]!, downCut(x, y, z), 0.01), 0.024);
    const seatD = smax(d[3]!, SEAT_CUTOUT - Math.hypot(y - REAR_AXLE.y, z - REAR_AXLE.z), 0.012);
    frame = smin(frame, smax(seatD, seatCut(x, y, z), 0.003), 0.02);
    frame = smin(frame, smax(d[4]!, shellCut(x), 0.004), 0.022);
    for (let i = 0; i < stays.length; i++) frame = smin(frame, d[main.length + i]!, 0.012);
    const from = main.length + stays.length;
    const forks = smin(d[from]!, d[from + 1]!, 0.024);
    // Le passage des roues : le tube de selle et le té de fourche sont creusés le long du pneu.
    return smax(smin(frame, forks, 0.022), TYRE_CLEARANCE - Math.min(tyre(REAR_AXLE, x, y, z), tyre(FRONT_AXLE, x, y, z)), 0.003);
  });
  await mould(b, body, V(-0.085, 0.215, -0.43), V(0.085, 0.87, 0.625), 6600);
}

/** L'entretoise, la potence et le dessus du cintre, d'une pièce. */
export async function cockpit(b: MeshBuilder): Promise<void> {
  const spacerTop = STEM_BASE.clone().addScaledVector(STEER_UP, 0.008);
  const spacerBottom = HEAD_TOP.clone().addScaledVector(STEER_UP, 0.0135);
  const carbon = () => REGION.carbon;
  const spacer = tube({
    points: [spacerBottom.clone().addScaledVector(STEER_UP, -0.012), spacerTop],
    front: STEER_FWD,
    ahead: () => 0.025,
    behind: () => 0.027,
    half: () => 0.022,
    region: carbon,
  });
  // La potence part du pivot sans rien qui dépasse vers l'arrière : ni queue ni plateau au-dessus de la douille.
  const stem = tube({
    points: [STEM_BASE.clone(), BAR_CENTER.clone()],
    front: Y,
    ahead: keys([[0, 0.014], [1, 0.009]]),
    behind: keys([[0, 0.016], [1, 0.01]]),
    half: keys([[0, 0.022], [0.55, 0.017], [1, 0.019]]),
    round: 2.4,
    region: carbon,
  });
  const floor = beyond(spacerBottom, STEER_UP.clone().negate());
  // Le bouchon : le dessus coupé net, sinon le bout arrondi de la potence fait une boule au-dessus du pivot.
  const cap = beyond(STEM_BASE.clone().addScaledVector(STEER_UP, 0.014), STEER_UP);
  // La coupe du bas ne vise que l'entretoise : appliquée au tout, son plan incliné rabotait la potence jusqu'à une lame.
  const body = new Body([spacer, stem], (d, x, y, z) => smax(smin(smax(d[0]!, floor(x, y, z), 0.002), d[1]!, 0.012), cap(x, y, z), 0.004));
  await mould(b, body, V(-0.11, 0.8, 0.31), V(0.11, 0.9, 0.51), 900);
}
