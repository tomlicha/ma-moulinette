/** Les motifs des chaussettes s'impriment dans le jeu : leur hauteur doit être celle des chaussettes des modèles livrés. */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { SOCK_OF_SHIN } from '../../src/render/core/sock-print.ts';

describe.each(['avatar', 'runner', 'garage', 'avatar-f', 'runner-f', 'garage-f'])('les chaussettes de %s', (file) => {
  it('montent de la part du tibia que le motif suppose', async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.read(new URL(`../../src/assets/${file}.glb`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
    const skin = doc.getRoot().listSkins()[0]!;
    const inverses = skin.getInverseBindMatrices()!;
    const bone = (name: string) => {
      const i = skin.listJoints().findIndex((j) => j.getName() === name);
      return new Vector3().setFromMatrixPosition(new Matrix4().fromArray(inverses.getElement(i, [])).invert());
    };
    const [ankle, other, knee] = [bone('foot_l'), bone('foot_r'), bone('shin_l')];
    const axis = knee.clone().sub(ankle).normalize();
    let top = 0;
    for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
      const position = prim.getAttribute('POSITION')!;
      const region = prim.getAttribute('_REGION');
      if (!region) continue;
      for (let i = 0; i < position.getCount(); i++) {
        if (Math.round(region.getScalar(i)) !== REGION.sock) continue;
        const p = new Vector3().fromArray(position.getElement(i, []));
        if (p.distanceTo(ankle) < p.distanceTo(other)) top = Math.max(top, p.sub(ankle).dot(axis));
      }
    }
    expect(top / knee.distanceTo(ankle)).toBeCloseTo(SOCK_OF_SHIN, 1.8);
  });
});
