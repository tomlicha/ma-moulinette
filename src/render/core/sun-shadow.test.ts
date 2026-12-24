import { PerspectiveCamera } from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { describe, expect, it } from 'vitest';
import { keepNearShadowSharp, NEAR_SHADOW_M, setSunShadowLevel } from './sun-shadow';

interface Cascades {
  _cascadeData: { x: number; y: number; z: number }[];
}

/** Les cascades du soleil vu par la caméra de poursuite, sur un téléphone en paysage. */
function cascades(sharp: boolean, fovDeg = 58) {
  const sun = new SunLight();
  sun.position.set(0.55, 0.78, 0.35);
  sun.updateMatrixWorld();
  sun.shadow.camera.far = 80;
  if (sharp) keepNearShadowSharp(sun.shadow);
  const camera = new PerspectiveCamera(fovDeg, 915 / 412, 0.3, 2000);
  camera.updateMatrixWorld();
  sun.shadow.updateMatrices(sun, camera);
  const data = (sun.shadow as unknown as Cascades)._cascadeData;
  /** Côté du carré couvert par la cascade, en m : il se partage les texels de la carte. */
  const widthM = (i: number) => sun.shadow.getCamera(i).right - sun.shadow.getCamera(i).left;
  return { data, widthM };
}

describe('keepNearShadowSharp', () => {
  it('arrête la première cascade juste après le cycliste, la seconde prend la suite jusqu’au bout', () => {
    const { data } = cascades(true);
    expect(data[0]!.y).toBe(NEAR_SHADOW_M);
    expect(data[1]!.x).toBeCloseTo(data[0]!.z); // le fondu : aucun trou entre les deux
    expect(data[1]!.y).toBe(80);
  });

  it('donne au cycliste des texels presque deux fois plus fins', () => {
    expect(cascades(false).widthM(0) / cascades(true).widthM(0)).toBeGreaterThan(1.8);
  });

  it('tient quand le champ de la caméra change en roulant', () => {
    expect(cascades(true, 66).data[0]!.y).toBe(NEAR_SHADOW_M);
  });
});

describe('setSunShadowLevel', () => {
  it('allège en divisant la carte par deux, sans l’éteindre', () => {
    const { shadow } = new SunLight();
    setSunShadowLevel(shadow, 'reduced', 1024);
    expect([shadow.mapSize.x, shadow.autoUpdate, shadow.intensity]).toEqual([512, true, 1]);
  });

  it('retire la passe d’ombre et son effet, puis rend le tout', () => {
    const { shadow } = new SunLight();
    setSunShadowLevel(shadow, 'off', 2048);
    expect([shadow.autoUpdate, shadow.intensity]).toEqual([false, 0]);
    setSunShadowLevel(shadow, 'full', 2048);
    expect([shadow.mapSize.x, shadow.autoUpdate, shadow.intensity]).toEqual([2048, true, 1]);
  });
});
