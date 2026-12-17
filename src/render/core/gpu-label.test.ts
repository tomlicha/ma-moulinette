import { describe, expect, it } from 'vitest';
import type * as THREE from 'three/webgpu';
import { gpuLabel } from './renderer';

const rendererWith = (backend: object) => ({ backend }) as unknown as THREE.WebGPURenderer;

describe('gpuLabel', () => {
  it('WebGPU : fabricant, architecture, modèle, sur une ligne', () => {
    const r = rendererWith({ device: { adapterInfo: { vendor: 'intel', architecture: 'gen-12lp', device: '', description: 'Intel(R) UHD Graphics' } } });
    expect(gpuLabel(r)).toBe('intel gen-12lp Intel(R) UHD Graphics');
  });

  it('WebGPU : marque l\'adaptateur de secours (rendu logiciel)', () => {
    const r = rendererWith({ device: { adapterInfo: { vendor: 'google', architecture: 'swiftshader', isFallbackAdapter: true } } });
    expect(gpuLabel(r)).toBe('google swiftshader logiciel');
  });

  it('WebGL2 : le nom démasqué du moteur graphique', () => {
    const gl = {
      RENDERER: 1,
      getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 37446 }),
      getParameter: (p: number) => (p === 37446 ? 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0)' : 'WebKit WebGL'),
    };
    expect(gpuLabel(rendererWith({ gl }))).toBe('ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0)');
  });

  it('se coupe à 120 caractères, et se tait quand le navigateur ne dit rien', () => {
    expect(gpuLabel(rendererWith({ device: { adapterInfo: { description: 'x'.repeat(300) } } }))).toHaveLength(120);
    expect(gpuLabel(rendererWith({ device: { adapterInfo: {} } }))).toBeUndefined();
    expect(gpuLabel(rendererWith({}))).toBeUndefined();
  });
});
