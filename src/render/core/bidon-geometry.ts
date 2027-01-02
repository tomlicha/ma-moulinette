import * as THREE from 'three/webgpu';
import { BIDON_DECOR_BODY, BIDON_DECOR_CAP, BIDON_LENGTH, type BidonProfile } from './bidon-profile';

const lathe = (profile: BidonProfile, scale: number, segments: number) =>
  new THREE.LatheGeometry(
    [new THREE.Vector2(0, profile[0]![0] * scale), ...profile.map(([y, r]) => new THREE.Vector2(r * scale, y * scale)), new THREE.Vector2(0, profile[profile.length - 1]![0] * scale)],
    segments,
  );

/** Un bidon de décor haut de `height` m, posé sur son fond à l'origine : le corps et le bouchon, chacun à sa couleur. */
export function bidonGeometries(height: number, segments = 8): { body: THREE.BufferGeometry; cap: THREE.BufferGeometry } {
  const scale = height / BIDON_LENGTH;
  return { body: lathe(BIDON_DECOR_BODY, scale, segments), cap: lathe(BIDON_DECOR_CAP, scale, segments) };
}
