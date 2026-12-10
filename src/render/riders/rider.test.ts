import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { BIKE_NODE } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import { STRADDLE_CRANK, solveStraddlePose } from './garage-pose';
import { poseTable, readBikeFit, Rider } from './rider';
import { SKELETON } from './rider-pose';

/** Un vélo et un avatar réduits à leurs nœuds, aux points d'appui de bike.glb. */
function assets(): RiderAssets {
  const bike = new THREE.Group();
  const at: Record<keyof typeof BIKE_NODE, [number, number, number]> = {
    frontWheel: [0, 0.34, 0.6],
    rearWheel: [0, 0.34, -0.4],
    crankset: [0, 0.27, 0],
    pedalL: [0.104, 0.27 - 0.1765, 0],
    pedalR: [-0.104, 0.27 + 0.1765, 0],
    saddle: [0, 0.9666, -0.266],
    hoodL: [0.205, 0.892, 0.588],
    hoodR: [-0.205, 0.892, 0.588],
  };
  for (const [key, name] of Object.entries(BIKE_NODE)) {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(...at[key as keyof typeof BIKE_NODE]);
    bike.add(o);
  }
  const avatar = new THREE.Group();
  for (const b of SKELETON) {
    const o = new THREE.Object3D();
    o.name = b.bone;
    avatar.add(o);
  }
  return { bike, avatar };
}

const bones = (r: Rider) => SKELETON.map((b) => r.group.getObjectByName(b.bone)!.quaternion.toArray());

describe('cycliste de la route, pied à terre', () => {
  const a = assets();

  it('il ne pédale pas et prend la pose pied à terre du garage ; relevé, il repédale', () => {
    const r = new Rider(a);
    r.animate(0.5, 90, 0, false, 1);
    expect(r.crankAngle).toBeCloseTo(STRADDLE_CRANK, 9);
    const straddle = poseTable([solveStraddlePose(readBikeFit(a.bike))]);
    bones(r).forEach((q, i) => q.forEach((v, k) => expect(v).toBeCloseTo(straddle.quats[i * 4 + k]!, 5)));
    const root = r.group.getObjectByName(SKELETON[0].bone)!.position;
    expect(root.y).toBeCloseTo(straddle.roots[1]!, 5);
    r.animate(0.5, 90, 3, false, 0);
    expect(r.crankAngle).not.toBeCloseTo(STRADDLE_CRANK, 3);
  });
});
