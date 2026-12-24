import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { buildVelodromeSteps } from './velodrome';

/** Empreinte d'une suite de nombres (FNV-1a sur leurs valeurs arrondies au millimètre). */
function fingerprint(values: ArrayLike<number>): string {
  let h = 2166136261;
  for (let i = 0; i < values.length; i++) h = Math.imul(h ^ (Math.round(values[i]! * 1000) | 0), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/** Une empreinte par maillage du groupe : sommets, et matrices des instances s'il y en a. */
function prints(group: THREE.Object3D): string[] {
  const out: string[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh && !(o as THREE.LineSegments).isLineSegments) return;
    const pos = (o as THREE.Mesh).geometry.getAttribute('position');
    const inst = (o as THREE.InstancedMesh).instanceMatrix;
    out.push(`${pos.count}:${fingerprint(pos.array)}${inst ? ':' + fingerprint(inst.array) : ''}`);
  });
  return out;
}

describe('le vélodrome et ses festivités', () => {
  it('rend la main entre ses constructions : aucune tranche d\'un bloc pour toute la fête', () => {
    const steps = buildVelodromeSteps();
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    // Avant la découpe de la fête : 111 pauses ; elle en ajoute une vingtaine au moins (rangées, pavés, barrières, ballons, assemblage).
    expect(pauses).toBeGreaterThan(PAUSES_BEFORE + 20);
  });

  it('construit toujours les mêmes objets, au sommet près', () => {
    const steps = buildVelodromeSteps();
    let r = steps.next();
    while (!r.done) r = steps.next();
    expect(prints(r.value.group)).toEqual(EXPECTED);
  });
});

const PAUSES_BEFORE = 111;
/**
 * Relevé avant la découpe de la fête : un maillage par ligne, sommets puis matrices des instances. Relevé de nouveau
 * avec la piste d'athlétisme au centre (pelouse, cabine, cloche, portique, photographes).
 */
const EXPECTED = ["24:b3fca7c5","24:b7855f65","24:d1ea7695","30:a889f56d:521875ae","24:883dde45","24:883dde45","24:5913ba4d","156:7413eb75","24:7663f485","4:eac577b1:a1d644d3","60:ffbc6921:6c928b91","24:1df76775","24:1df76775","24:1df76775","408:a48d6d99","72:fa8fd315","55098:f507c961","72:56a4848d:bffe7048","108:0b4c1389:811ce890","24:f052dac5:2e4c8745","24960:60e3a082","693:fe493e36","16320:c1301575","264:321b215d","31092:1f466c80","86370:ca48fec8"];
