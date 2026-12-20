import * as THREE from 'three/webgpu';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightNode } from 'three/addons/lights/SunLightNode.js';

export type Backend = 'webgpu' | 'webgl2';

export interface RendererHandle {
  renderer: THREE.WebGPURenderer;
  backend: Backend;
}

export function webGpuAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

/**
 * WebGPU d'abord, repli WebGL2 : détection de capacité, jamais de navigateur.
 * `forceWebGL` sert aux comparaisons et aux appareils exclus.
 */
/** Exposition du rendu : un peu de lumière en plus, pour un soleil plus franc. */
export const TONE_EXPOSURE = 1.06;

/** `alpha` : le canevas peut laisser voir ce qui est dessous (porte du garage ouverte sur la route). */
export async function createRenderer(canvas: HTMLCanvasElement, forceWebGL = false, opts: { alpha?: boolean } = {}): Promise<RendererHandle> {
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: true,
    ...(opts.alpha !== undefined && { alpha: opts.alpha }),
    forceWebGL: forceWebGL || !webGpuAvailable(),
  });
  await renderer.init();
  renderer.library.addLight(SunLightNode, SunLight); // ombres en cascades
  // Rendu neutre : les couleurs de la palette arrivent à l'écran telles quelles (ACES les assombrit et les ternit).
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = TONE_EXPOSURE;
  renderer.shadowMap.enabled = true;
  // Filtre PCF simple : la variante douce tire ses échantillons au hasard et donne une ombre granuleuse sans
  // anticrénelage temporel.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  keepInstancesOnGpu(renderer);
  const backend: Backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  return { renderer, backend };
}

/**
 * Le GPU que le navigateur a donné à la vue, en une ligne courte (« intel gen-12lp UHD Graphics », « ANGLE (NVIDIA…) »).
 * Sert aux rapports de fluidité : sur un portable à deux GPU, c'est ce qui dit si la vue tourne sur le dédié ou sur l'intégré.
 * Chromium masque parfois le modèle (WebGPU) ; ce qui reste (fabricant, architecture) suffit à distinguer intégré et dédié.
 */
export function gpuLabel(renderer: THREE.WebGPURenderer): string | undefined {
  const backend = renderer.backend as unknown as {
    gl?: WebGL2RenderingContext;
    device?: { adapterInfo?: { isFallbackAdapter?: boolean; vendor?: string; architecture?: string; device?: string; description?: string } };
  };
  const info = backend.device?.adapterInfo;
  let label: string;
  if (info) {
    label = [info.vendor, info.architecture, info.device, info.description, info.isFallbackAdapter ? 'logiciel' : ''].filter(Boolean).join(' ');
  } else if (backend.gl) {
    const ext = backend.gl.getExtension('WEBGL_debug_renderer_info');
    label = String(backend.gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : backend.gl.RENDERER) ?? '');
  } else {
    return undefined;
  }
  label = label.replace(/\s+/g, ' ').trim();
  return label ? label.slice(0, GPU_LABEL_MAX) : undefined;
}

/** Longueur maximale de `gpuLabel` : le récepteur refuse davantage (`PERF_LIMITS.gpu`). */
export const GPU_LABEL_MAX = 120;

interface NodeBuilderLike {
  getUniformBufferLimit(): number;
}

/**
 * Les matrices (et couleurs) d'un lot d'instances restent sur le GPU tant qu'elles ne changent pas.
 *
 * three.js (r186) range celles d'un lot qui tient dans un tampon d'uniformes (moins de 1 024 instances en WebGPU, 256 en
 * WebGL2) dans ce tampon, et un tampon d'uniformes se renvoie au GPU à chaque dessin (`Buffer.update()` répond toujours
 * oui) : jusqu'à 64 Kio par lot, par passe (vue et deux cascades d'ombre), à chaque image. Arbres, rochers et mobilier
 * en sont tous : 35 à 40 % du temps processeur d'une image en sortie (banc du 3 décembre 2026). Pour un lot, on lui fait
 * prendre l'autre chemin, des attributs d'instance, envoyés seulement quand leur version change. Les squelettes animés,
 * qui consultent la même limite, gardent le leur.
 */
export function keepInstancesOnGpu(renderer: THREE.WebGPURenderer): void {
  const backend = renderer.backend as unknown as { createNodeBuilder(object: THREE.Object3D | null, r: unknown): NodeBuilderLike };
  const create = backend.createNodeBuilder.bind(backend);
  backend.createNodeBuilder = (object, r) => {
    const builder = create(object, r);
    if ((object as THREE.InstancedMesh | null)?.isInstancedMesh) builder.getUniformBufferLimit = () => 0;
    return builder;
  };
}
