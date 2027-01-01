import { Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { BIKE_FIT, bakeBikeAo, calipers, cassette, crankset, frame, pedal, wheel } from './bike.ts';
import { sectionRadius } from './bike-monocoque.ts';
import { MeshBuilder } from './mesh.ts';

const built = await frame();

const FRONT_AXLE = new Vector3(0, 0.34, 0.585);
const REAR_AXLE = new Vector3(0, 0.34, -0.405);

const vertex = (m: MeshBuilder, i: number) => new Vector3(m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]);
const vertices = (m: MeshBuilder) => Array.from({ length: m.positions.length / 3 }, (_, i) => vertex(m, i));
const radius = (v: Vector3) => Math.hypot(v.y, v.z);

/** Pièces d'un maillage : groupes de sommets reliés entre eux par des triangles. */
function pieces(m: MeshBuilder): Vector3[][] {
  const parent = Array.from({ length: m.positions.length / 3 }, (_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  for (let t = 0; t < m.indices.length; t += 3) {
    parent[root(m.indices[t + 1]!)] = root(m.indices[t]!);
    parent[root(m.indices[t + 2]!)] = root(m.indices[t]!);
  }
  const out = new Map<number, Vector3[]>();
  vertices(m).forEach((v, i) => {
    const r = root(i);
    if (!out.has(r)) out.set(r, []);
    out.get(r)!.push(v);
  });
  return [...out.values()];
}

/** Les triangles de la coque fermée d’un seul tenant la plus proche de `p` (sommets confondus soudés). */
function shellNear(m: MeshBuilder, p: Vector3): [Vector3, Vector3, Vector3][] {
  const ids = new Map<string, number>();
  const id = vertices(m).map((v) => {
    const key = v.toArray().map((c) => Math.round(c * 1e5)).join();
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key)!;
  });
  const parent = Array.from({ length: ids.size }, (_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  const triangles = Array.from({ length: m.indices.length / 3 }, (_, t) => [0, 1, 2].map((k) => m.indices[t * 3 + k]!) as [number, number, number]);
  for (const [a, b, c] of triangles) {
    parent[root(id[b]!)] = root(id[a]!);
    parent[root(id[c]!)] = root(id[a]!);
  }
  let nearest = 0;
  for (let i = 1; i < id.length; i++) if (vertex(m, i).distanceTo(p) < vertex(m, nearest).distanceTo(p)) nearest = i;
  const wanted = root(id[nearest]!);
  return triangles.filter(([a]) => root(id[a]!) === wanted).map((t) => t.map((i) => vertex(m, i)) as [Vector3, Vector3, Vector3]);
}

describe('vélo : cotes d’un vrai vélo de route', () => {
  it('roues de 700 × 28 : 340 mm de rayon, pneus de 28 mm', () => {
    for (const rear of [false, true]) {
      const all = vertices(wheel(rear));
      expect(Math.max(...all.map(radius))).toBeCloseTo(0.34, 3);
      const tyre = all.filter((v) => radius(v) > 0.322);
      expect(Math.max(...tyre.map((v) => Math.abs(v.x)))).toBeCloseTo(0.014, 3);
    }
  });

  it('20 rayons devant, 24 derrière', () => {
    // Un rayon est une pièce qui va du moyeu à la jante.
    const spokes = (rear: boolean) =>
      pieces(wheel(rear)).filter((p) => Math.min(...p.map(radius)) < 0.05 && Math.max(...p.map(radius)) > 0.2).length;
    expect(spokes(false)).toBe(20);
    expect(spokes(true)).toBe(24);
  });

  it('cassette de douze pignons, de 11 à 34 dents au pas d’un demi-pouce', () => {
    const b = new MeshBuilder();
    cassette(b);
    const widest = new Map<number, number>();
    for (const v of vertices(b)) {
      const x = Math.round(v.x * 1e4);
      widest.set(x, Math.max(widest.get(x) ?? 0, radius(v)));
    }
    const found = new Set([...widest.values()].map((r) => Math.round(r * 1000 * 10)));
    for (const teeth of [11, 12, 13, 14, 15, 17, 19, 21, 24, 27, 30, 34]) {
      const pitchRadius = (teeth * 0.0127) / (2 * Math.PI);
      expect(found, `pignon de ${teeth} dents`).toContain(Math.round(pitchRadius * 1000 * 10));
    }
  });

  it('un étrier à chaque disque', () => {
    const all = vertices(built);
    for (const [axle, rotorX] of [[FRONT_AXLE, 0.038], [REAR_AXLE, 0.055]] as const) {
      // L'étrier enserre le bord du disque, rayon 80 mm.
      const caliper = all.filter((v) => Math.abs(v.x - rotorX) < 0.006 && radius(v.clone().sub(axle)) > 0.062 && radius(v.clone().sub(axle)) < 0.084);
      expect(caliper.length, 'étrier').toBeGreaterThan(20);
    }
  });

  it('la patte de l’étrier avant finit dans le fourreau : son bout ne dépasse pas', () => {
    const fork = shellNear(built, FRONT_AXLE);
    const strut = new MeshBuilder();
    calipers(strut);
    // Dedans : un rayon parti du point traverse la coque (fermée) un nombre impair de fois.
    const inside = (p: Vector3) => {
      const ray = new Ray(p, new Vector3(1, 0.0013, 0.0007).normalize());
      return fork.filter(([a, b, c]) => ray.intersectTriangle(a, b, c, false, new Vector3())).length % 2 === 1;
    };
    // Côté fourreau, plus loin du plan des roues que le corps de l'étrier (38 mm ± 12).
    const end = vertices(strut).filter((v) => v.z > 0 && v.x > 0.051);
    expect(end.length, 'bout de la patte').toBeGreaterThan(8);
    expect(end.filter((v) => !inside(v))).toEqual([]);
  });

  it('aucun câble ni gaine apparents : le seul caoutchouc du cadre est celui des cocottes', () => {
    const f = built;
    const stray = vertices(f).filter((v, i) => f.regions[i] === REGION.rubber && Math.abs(Math.abs(v.x) - 0.205) > 0.03);
    expect(stray).toEqual([]);
  });

  it('la chaîne et la cassette gardent leur éclat : l’ombrage précalculé ne les noircit pas', () => {
    const meshes = { frame: built, front: wheel(false), rear: wheel(true), cranks: crankset() };
    bakeBikeAo(meshes);
    for (const m of [meshes.frame, meshes.rear]) {
      const metal = m.ao.filter((_, i) => m.regions[i] === REGION.chain || m.regions[i] === REGION.steel);
      expect(metal.length).toBeGreaterThan(100);
      expect(Math.min(...metal)).toBeGreaterThanOrEqual(0.8);
    }
  });

  it('cocottes : sous la paume, un bec relevé devant les doigts, et une lame qui descend', () => {
    const f = built;
    for (const side of [1, -1]) {
      const near = (region: number) => vertices(f).filter((v, i) => f.regions[i] === region && Math.abs(v.x - side * 0.205) < 0.022);
      const body = near(REGION.rubber);
      const top = (z0: number, z1: number) => Math.max(...body.filter((v) => v.z > z0 && v.z < z1).map((v) => v.y));
      // La paume du coureur repose ici : le dessus de la cocotte affleure l'appui sans la traverser.
      expect(top(0.575, 0.615)).toBeLessThanOrEqual(0.88);
      expect(top(0.575, 0.615)).toBeGreaterThanOrEqual(0.868);
      expect(top(0.635, 0.68), 'bec').toBeGreaterThanOrEqual(0.9);
      // Comme sur une manette Dura-Ace : un nez massif et arrondi, pas une pointe.
      const nose = body.filter((v) => v.y > 0.898);
      const span = (list: Vector3[], of: (v: Vector3) => number) => Math.max(...list.map(of)) - Math.min(...list.map(of));
      expect(span(nose, (v) => v.x), 'largeur du nez').toBeGreaterThanOrEqual(0.024);
      expect(span(nose, (v) => v.z), 'longueur du nez').toBeGreaterThanOrEqual(0.015);
      // Une lame large, vue de profil, et non une tige.
      const middle = near(REGION.carbon).filter((v) => Math.abs(v.y - 0.79) < 0.012 && v.z > 0.64);
      expect(span(middle, (v) => v.z), 'largeur de la lame').toBeGreaterThanOrEqual(0.013);
      const blade = near(REGION.carbon).filter((v) => v.z > 0.64);
      expect(Math.min(...blade.map((v) => v.y)), 'bas du levier').toBeLessThanOrEqual(0.755);
      expect(Math.max(...blade.map((v) => v.z)), 'levier devant le cintre').toBeGreaterThanOrEqual(0.662);
    }
  });

  it('cadre moulé : des pattes arrière au tube de direction, une seule pièce', () => {
    // Les sommets d'une même place (limite de deux couleurs) ne comptent qu'une fois.
    const at = new Map<string, number>();
    const id = vertices(built).map((v) => {
      const key = v.toArray().map((c) => Math.round(c * 1e5)).join();
      if (!at.has(key)) at.set(key, at.size);
      return at.get(key)!;
    });
    const welded = new MeshBuilder();
    for (const key of at.keys()) welded.positions.push(...key.split(',').map((c) => Number(c) / 1e5));
    welded.indices.push(...built.indices.map((i) => id[i]!));
    const holds = (p: Vector3[], target: Vector3) => p.some((v) => v.distanceTo(target) < 0.05);
    const one = pieces(welded).find((p) => holds(p, new Vector3(0, 0.75, 0.406)));
    expect(one, 'tube de direction').toBeDefined();
    expect(holds(one!, new Vector3(0.067, 0.34, -0.405)), 'patte arrière').toBe(true);
    expect(holds(one!, new Vector3(0, 0.27, 0)), 'boîtier').toBe(true);
  });

  it('le cadre et la fourche laissent au moins 5 mm autour de chaque pneu', () => {
    // Le pneu est un tore : grand rayon jusqu'au milieu de sa section, petit rayon de la demi-largeur.
    const gap = (axle: Vector3, p: Vector3) => Math.hypot(Math.hypot(p.y - axle.y, p.z - axle.z) - (0.34 - 0.014), p.x) - 0.014;
    for (const axle of [REAR_AXLE, FRONT_AXLE]) {
      let closest = Infinity;
      for (let t = 0; t < built.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => vertex(built, built.indices[t + k]!)) as [Vector3, Vector3, Vector3];
        const middle = a.clone().add(b).add(c).divideScalar(3);
        closest = Math.min(closest, gap(axle, a), gap(axle, b), gap(axle, c), gap(axle, middle));
      }
      expect(closest).toBeGreaterThan(0.005);
    }
  });

  it('de profil, le jour entre le tube de selle et le pneu arrière se voit : au moins 10 mm', () => {
    // Un jeu mesuré au plus près ne suffit pas : des flancs qui enjambent le pneu le cachent de profil, et il a l'air de frotter.
    const along = new Vector3(0, Math.sin((73.5 * Math.PI) / 180), -Math.cos((73.5 * Math.PI) / 180));
    const flank = vertices(built).filter((v) => {
      const from = v.clone().sub(new Vector3(0, BIKE_FIT.bb.y, BIKE_FIT.bb.z));
      const s = from.dot(along);
      return s > 0.08 && s < 0.32 && Math.abs(v.x) < 0.025 && from.addScaledVector(along, -s).length() < 0.05;
    });
    expect(flank.length).toBeGreaterThan(50);
    expect(Math.min(...flank.map((v) => Math.hypot(v.y - REAR_AXLE.y, v.z - REAR_AXLE.z)))).toBeGreaterThan(0.35);
  });

  it('les appuis du cycliste ne bougent pas', () => {
    expect(BIKE_FIT.saddle.y).toBeCloseTo(0.9666, 3);
    expect(BIKE_FIT.saddle.z).toBeCloseTo(-0.266, 3);
    expect(BIKE_FIT.hoodL).toEqual({ x: 0.205, y: 0.892, z: 0.588 });
    expect(BIKE_FIT.bb).toEqual({ x: 0, y: 0.27, z: 0 });
    expect(BIKE_FIT.crankLength).toBe(0.1725);
    expect(BIKE_FIT.pedalHalfWidth).toBe(0.1);
  });

  it('reste léger : le cycliste est dessiné trois fois par image (docs/performance.md)', () => {
    const meshes = [built, wheel(false), wheel(true), crankset(), pedal(1), pedal(-1)];
    expect(meshes.reduce((n, m) => n + m.triangleCount, 0)).toBeLessThan(43_000);
  });
});

describe('la section des tubes du cadre', () => {
  it('ne gonfle jamais plus large que ses flancs : une section profonde ne se pince pas en son milieu (deux tubes)', () => {
    for (const n of [2, 2.3, 3.2])
      for (let k = 0; k <= 360; k++) {
        const th = (k * Math.PI) / 180;
        const r = sectionRadius(th, 0.05, 0.06, 0.02, n);
        expect(Math.abs(r * Math.sin(th))).toBeLessThanOrEqual(0.02 + 1e-9);
        expect(r * Math.cos(th)).toBeLessThanOrEqual(0.05 + 1e-9);
      }
    expect(sectionRadius(Math.PI / 2, 0.05, 0.06, 0.02, 3.2)).toBeCloseTo(0.02);
  });
});
