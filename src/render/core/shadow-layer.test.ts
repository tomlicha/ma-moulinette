import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { dressRiderModel, enableShadowLayer, SHADOW_LAYER } from './shadow-layer';

const mesh = (name: string, twin?: THREE.Mesh) => {
  const g = new THREE.BoxGeometry();
  // Une silhouette partage les sommets de son maillage complet.
  if (twin) g.setAttribute('position', twin.geometry.attributes.position!);
  const m = new THREE.Mesh(g);
  m.name = name;
  return m;
};

describe('dressRiderModel', () => {
  it("fait projeter l'ombre par la silhouette, invisible dans la vue, et plus par le maillage complet", () => {
    const root = new THREE.Group();
    const frame = mesh('frame');
    const frameShadow = mesh('frame_shadow', frame);
    // Pièce rangée par la quantification dans un nœud sans nom, que le chargeur appelle « crankset_1 ».
    const crankset = new THREE.Group();
    crankset.name = 'crankset';
    const cranks = mesh('crankset_1');
    const cranksShadow = mesh('crankset_shadow', cranks);
    crankset.add(cranks, cranksShadow);
    const bottle = mesh('bottle'); // sans silhouette
    root.add(frame, frameShadow, crankset, bottle);
    const material = new THREE.MeshStandardNodeMaterial();

    dressRiderModel(root, material);

    for (const full of [frame, cranks]) {
      expect(full.castShadow).toBe(false);
      expect(full.receiveShadow).toBe(true);
      expect(full.layers.isEnabled(0)).toBe(true);
    }
    for (const s of [frameShadow, cranksShadow]) {
      expect(s.castShadow).toBe(true);
      expect(s.receiveShadow).toBe(false);
      expect(s.layers.mask).toBe(1 << SHADOW_LAYER);
    }
    expect(bottle.castShadow).toBe(true);
    for (const m of [frame, frameShadow, cranks, cranksShadow, bottle]) expect(m.material).toBe(material);
  });
});

describe('enableShadowLayer', () => {
  it('fait voir le calque des silhouettes à chaque cascade du soleil, et garde le calque ordinaire', () => {
    const sun = new SunLight();
    enableShadowLayer(sun.shadow);
    const cascades = sun.shadow.getViewportCount();
    expect(cascades).toBeGreaterThan(0);
    for (let i = 0; i < cascades; i++) {
      const cam = sun.shadow.getCamera(i);
      expect(cam.layers.isEnabled(0)).toBe(true);
      expect(cam.layers.isEnabled(SHADOW_LAYER)).toBe(true);
    }
  });

  it("vaut aussi pour l'ombre simple d'une lumière directionnelle", () => {
    const light = new THREE.DirectionalLight();
    enableShadowLayer(light.shadow);
    expect(light.shadow.camera.layers.isEnabled(SHADOW_LAYER)).toBe(true);
  });
});
