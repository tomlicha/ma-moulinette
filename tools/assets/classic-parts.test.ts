import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { lug } from './classic-parts.ts';
import { MeshBuilder } from './mesh.ts';

const R = 0.0143;
const HOST_R = 0.0188;
/** Un tube qui repart à 60° d'un tube hôte vertical, le cas de la douille de direction. */
const HOST = { axis: new Vector3(0, 1, 0), r: HOST_R };
const DIR = new Vector3(0, -0.5, -Math.sqrt(3) / 2);

/** Le bord du raccord, direction par direction autour du tube : le point peint en chrome le plus loin du joint. */
function rim() {
  const b = new MeshBuilder();
  lug(b, new Vector3(), DIR, R, { host: HOST });
  const across = new Vector3(1, 0, 0);
  const other = new Vector3().crossVectors(across, DIR);
  const far = new Map<number, { along: number; point: Vector3 }>();
  for (let i = 0; i < b.positions.length; i += 3) {
    const p = new Vector3(b.positions[i], b.positions[i + 1], b.positions[i + 2]);
    const along = p.dot(DIR);
    const out = p.clone().addScaledVector(DIR, -along);
    if (out.length() < R + 0.001) continue; // la lèvre, rentrée sous la peinture
    // Le manchon a 48 sommets par section : une direction tous les 7,5°.
    const key = (Math.round(Math.atan2(out.dot(other), out.dot(across)) / (Math.PI / 24)) + 48) % 48;
    if (along > (far.get(key)?.along ?? -Infinity)) far.set(key, { along, point: p });
  }
  return [...far.entries()].sort((a, z) => a[0] - z[0]).map(([, v]) => v);
}

describe('raccord de La Classique', () => {
  it('dépasse du tube hôte tout autour : pas seulement des pointes isolées', () => {
    const edge = rim();
    expect(edge.length).toBeGreaterThanOrEqual(40);
    for (const { point } of edge) {
      const fromAxis = point.clone().addScaledVector(HOST.axis, -point.dot(HOST.axis)).length();
      expect(fromAxis).toBeGreaterThan(HOST_R + 0.005);
    }
  });

  it('a un bord d’un seul trait, sans dents de scie', () => {
    const edge = rim().map((e) => e.along);
    // Les deux pointes et le biais du tube hôte, rien de plus : le bord change peu souvent de sens sur le tour.
    const steps = edge.map((v, i) => edge[(i + 1) % edge.length]! - v).filter((d) => Math.abs(d) > 2e-5);
    const turns = steps.filter((d, i) => Math.sign(d) !== Math.sign(steps[(i + 1) % steps.length]!)).length;
    expect(turns).toBeLessThanOrEqual(8);
    expect(Math.max(...steps.map(Math.abs))).toBeLessThan(0.004);
  });
});
