import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { createTones, DAY } from '../core/ambiance';
import { BANDS, buildSkyRoadSteps, ribbonGeometry, type Section } from './sky-road';
import { sideOf } from './world-layout';
import { WorldLayout } from './world-layout';

/** Empreinte d'une suite de nombres (FNV-1a sur leurs valeurs arrondies au millimètre). */
function fingerprint(values: ArrayLike<number>): string {
  let h = 2166136261;
  for (let i = 0; i < values.length; i++) h = Math.imul(h ^ (Math.round(values[i]! * 1000) | 0), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
}

describe('buildSkyRoadSteps', () => {
  const layout = drain(WorldLayout.build(COL_DES_ERABLES));
  const tones = createTones(DAY);

  it('rend la main plus d\'une fois par route : le ruban d\'une longue route se construit par tranches', () => {
    const steps = buildSkyRoadSteps(layout, tones);
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    // Un ruban compte un pas tous les 4 m ; une pause toutes les 8 pas, soit 32 m de route.
    const metres = layout.skyEdges.reduce((n, e) => n + e.lengthM, 0);
    expect(pauses).toBeGreaterThan(metres / 32 / 2);
  });

  it('commence au bord de la Gare céleste : le ruban ne traverse pas le plancher de la cabine', () => {
    const road = drain(buildSkyRoadSteps(layout, tones)).group.children[0] as THREE.Mesh;
    const lift = layout.lifts.find((l) => !l.def.lift!.cable)!;
    const top = layout.y(lift.to.altitude, lift.to.x, lift.to.z);
    const pos = road.geometry.getAttribute('position');
    let nearest = Infinity;
    for (let i = 0; i < pos.count; i++) {
      // Le ruban à hauteur de la Gare (la Grande Plongée, elle, passe bien plus bas).
      if (Math.abs(pos.getY(i) - top) < 3) nearest = Math.min(nearest, Math.hypot(pos.getX(i) - lift.to.x, pos.getZ(i) - lift.to.z));
    }
    expect(nearest).toBeGreaterThan(11);
    expect(nearest).toBeLessThan(14);
  });

  it('dessine toujours le même ruban', () => {
    const road = drain(buildSkyRoadSteps(layout, tones)).group.children[0] as THREE.Mesh;
    const g = road.geometry;
    expect(g.getAttribute('position').count).toBe(EXPECTED.count);
    expect(['position', 'normal', 'color', 'glowK', 'along'].map((n) => fingerprint(g.getAttribute(n).array))).toEqual(EXPECTED.prints);
  });
});

/** Le ruban tel qu'il se calculait avant que chaque coupe ne serve aux deux pas qui la bordent : `section` rappelée à chaque sommet. */
function referenceRibbon(n: number, section: Section): THREE.BufferGeometry {
  const HALF = 4;
  const THICK = 0.7;
  const pos: number[] = [];
  const col: number[] = [];
  const glowK: number[] = [];
  const along: number[] = [];
  const c = new THREE.Color();
  const at = (i: number, lat: number, drop = 0): [number, number, number] => {
    const p = section(i);
    const side = sideOf(p.heading);
    return [p.x + side.x * lat, p.y - drop, p.z + side.z * lat];
  };
  const quad = (a: number[], b: number[], cc: number[], d: number[], hex: THREE.Color, k: number, s0: number, s1: number) => {
    for (const [v, s] of [[a, s0], [cc, s1], [b, s0], [b, s0], [cc, s1], [d, s1]] as const) {
      pos.push(v[0]!, v[1]!, v[2]!);
      col.push(hex.r, hex.g, hex.b);
      glowK.push(k);
      along.push(s);
    }
  };
  const w = (2 * HALF) / BANDS.length;
  for (let i = 0; i < n; i++) {
    const s0 = section(i).s;
    const s1 = section(i + 1).s;
    BANDS.forEach((hex, b) => {
      const lo = -HALF + (BANDS.length - 1 - b) * w;
      const hi = lo + w;
      quad(at(i, lo), at(i, hi), at(i + 1, lo), at(i + 1, hi), c.setHex(hex), 1, s0, s1);
    });
    for (const lat of [-HALF, HALF]) quad(at(i, lat), at(i, lat, THICK), at(i + 1, lat), at(i + 1, lat, THICK), new THREE.Color(0xfff3c4), 1.2, s0, s1);
    quad(at(i, HALF, THICK), at(i, -HALF, THICK), at(i + 1, HALF, THICK), at(i + 1, -HALF, THICK), new THREE.Color(0x1d1a45), 0.06, s0, s1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('glowK', new THREE.Float32BufferAttribute(glowK, 1));
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  g.computeVertexNormals();
  return g;
}

describe('ribbonGeometry', () => {
  it('donne les mêmes sommets, bit à bit, que le calcul qui rappelait la coupe à chaque sommet', () => {
    // Une route qui tourne, monte et descend : ni droite, ni plate.
    const section: Section = (i) => ({ x: 100 * Math.cos(i * 0.07) + i * 3.1, y: 40 + 9 * Math.sin(i * 0.11), z: 80 * Math.sin(i * 0.05) - i * 1.7, heading: 0.4 + 0.9 * Math.sin(i * 0.06), s: i * 4.05 });
    const now = drain(ribbonGeometry(120, section));
    const before = referenceRibbon(120, section);
    expect(now.getAttribute('position').count).toBe(120 * 9 * 6);
    for (const name of ['position', 'normal', 'color', 'glowK', 'along']) {
      const a = now.getAttribute(name).array as Float32Array;
      const b = before.getAttribute(name).array as Float32Array;
      expect(Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength)), name).toBe(true);
    }
  });
});

/** Relevé avant la découpe en tranches, repris quand l'Arche a commencé au bord de la Gare (23 décembre 2026), puis avec le relief à 2,5 (essai du 25) et les virages lissés (26). */
const EXPECTED = { count: 237672, prints: ['0260cd6a', 'bd6c89c7', 'cf51949d', '608c9945', '746dcda2'] };
