/**
 * Où part le temps de la puce graphique, à l'arrêt (`gpu=1` dans le banc, WebGPU seulement).
 *
 * Chaque passe de rendu est horodatée sur le GPU. La passe qui dessine la scène vue par la caméra est ensuite rejouée en
 * ne gardant que ses premiers dessins ; puis, seul et sans lui, chacun des dessins de la tranche où le temps saute le
 * plus, et les plus gros. Un dessin dont « seul » est élevé et dont « sans lui » fait chuter la passe coûte ses pixels ;
 * s'il est en plus au début de la liste et derrière la caméra (« z de tri » négatif), il est dessiné avant ce qui le cache.
 */
import type * as THREE from 'three/webgpu';

/* eslint-disable @typescript-eslint/no-explicit-any -- le banc lit les entrailles du moteur et de l'API WebGPU */
const FRAMES = 30;
const QUERIES = 2048;
/** Au plus ce nombre de dessins détaillés dans la tranche du saut. */
const JUMP_DETAIL = 16;

interface Draw {
  label: string;
  triangles: number;
}

export async function measureGpuPasses(view: unknown, still: (frames: number) => Promise<void>): Promise<string[]> {
  const { renderer, camera, world } = view as { renderer: any; camera: THREE.PerspectiveCamera; world: { group: THREE.Group } };
  const device = renderer.backend.device;
  if (!device?.features.has('timestamp-query')) return ['horodatage du GPU indisponible (WebGPU avec timestamp-query)'];
  const G = window as any;
  const set = device.createQuerySet({ type: 'timestamp', count: QUERIES });

  let used = 0;
  let sampling = false;
  let frame = 0;
  let index = 0;
  let limit = Infinity;
  let only = -1;
  let skip = -1;
  let current: Draw | undefined;
  let draws: Draw[] = [];
  let next: Draw[] = [];
  const passes: { frame: number; main: boolean }[] = [];
  const open = new WeakMap<object, { main: boolean }>();

  const begin = G.GPUCommandEncoder.prototype.beginRenderPass;
  G.GPUCommandEncoder.prototype.beginRenderPass = function (this: any, descriptor: any) {
    const stamp = sampling && used + 2 <= QUERIES;
    const pass = begin.call(this, stamp ? { ...descriptor, timestampWrites: { querySet: set, beginningOfPassWriteIndex: used, endOfPassWriteIndex: used + 1 } } : descriptor);
    const info = { frame, main: false };
    if (stamp) {
      passes.push(info);
      used += 2;
    }
    open.set(pass, info);
    return pass;
  };

  const render = renderer.render.bind(renderer);
  renderer.render = (scene: unknown, cam: unknown) => {
    if (cam === camera) {
      frame++;
      index = 0;
      draws = next;
      next = [];
    }
    return render(scene, cam);
  };

  const renderObject = renderer.renderObject.bind(renderer);
  renderer.renderObject = (...args: any[]) => {
    const [object, , cam, geometry] = args;
    current = undefined;
    if (cam === camera) {
      const part = world.group.children.findIndex((p) => {
        for (let o: THREE.Object3D | null = object; o; o = o.parent) if (o === p) return true;
        return false;
      });
      const instances = object.isInstancedMesh ? object.count : 1;
      const triangles = Math.round(((geometry.index?.count ?? geometry.attributes.position.count) / 3) * instances);
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const { center, radius } = geometry.boundingSphere;
      const c = center.clone().applyMatrix4(object.matrixWorld);
      const p = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
      const z = p[2]! * c.x + p[6]! * c.y + p[10]! * c.z + p[14]!;
      current = { triangles, label: `partie ${part} ${object.name || object.geometry.type}, ${Math.round(triangles / 1000)} k triangles, ${instances} inst., rayon ${Math.round(radius)} m, z de tri ${Math.round(z)}` };
    }
    return renderObject(...args);
  };

  const proto = G.GPURenderPassEncoder.prototype;
  const originals = { draw: proto.draw, drawIndexed: proto.drawIndexed };
  for (const key of ['draw', 'drawIndexed'] as const) {
    proto[key] = function (this: any, ...args: number[]) {
      if (current) {
        const info = open.get(this);
        if (info) info.main = true;
        const i = index++;
        next.push(current);
        if (i >= limit || i === skip || (only >= 0 && i !== only)) return;
      }
      return originals[key].apply(this, args as never);
    };
  }

  const median = (v: number[]) => Math.round(([...v].sort((a, b) => a - b)[v.length >> 1] ?? 0) * 10) / 10;

  /** Durée GPU médiane de la passe de la caméra et des autres passes, sur `FRAMES` images. */
  const measure = async () => {
    await still(8);
    used = 0;
    passes.length = 0;
    sampling = true;
    await still(FRAMES);
    sampling = false;
    await still(4);
    const resolved = device.createBuffer({ size: used * 8, usage: G.GPUBufferUsage.QUERY_RESOLVE | G.GPUBufferUsage.COPY_SRC });
    const readable = device.createBuffer({ size: used * 8, usage: G.GPUBufferUsage.MAP_READ | G.GPUBufferUsage.COPY_DST });
    const encoder = device.createCommandEncoder();
    encoder.resolveQuerySet(set, 0, used, resolved, 0);
    encoder.copyBufferToBuffer(resolved, 0, readable, 0, used * 8);
    device.queue.submit([encoder.finish()]);
    await readable.mapAsync(G.GPUMapMode.READ);
    const stamps = new BigInt64Array(readable.getMappedRange().slice(0));
    const main = new Map<number, number>();
    const other = new Map<number, number>();
    passes.forEach((p, i) => {
      const into = p.main ? main : other;
      into.set(p.frame, (into.get(p.frame) ?? 0) + Number(stamps[2 * i + 1]! - stamps[2 * i]!) / 1e6);
    });
    resolved.destroy();
    readable.destroy();
    return { main: median([...main.values()]), other: median([...other.values()]) };
  };

  const report: string[] = [];
  try {
    const full = await measure();
    const list = [...draws];
    report.push(`scène vue par la caméra : ${full.main} ms, autres passes (ombres, sortie) : ${full.other} ms, ${list.length} dessins`);
    report.push('en ne gardant que les premiers dessins :');
    /** La tranche de dessins (entre deux paliers) qui ajoute le plus de temps. */
    let jump = { from: 0, to: 0, ms: 0 };
    let before = { count: 0, ms: 0 };
    for (let k = 1; before.count < list.length; k *= 2) {
      limit = Math.min(k, list.length);
      const ms = (await measure()).main;
      report.push(`  ${String(limit).padStart(4)} : ${ms} ms`);
      if (ms - before.ms > jump.ms) jump = { from: before.count, to: limit, ms: ms - before.ms };
      before = { count: limit, ms };
    }
    limit = Infinity;
    report.push(`le plus gros saut : dessins #${jump.from} à #${jump.to - 1} ; eux et les plus gros dessins :`);
    const biggest = list.map((d, i) => ({ ...d, i })).sort((a, b) => b.triangles - a.triangles).slice(0, 6).map((d) => d.i);
    const suspects = new Set([...Array.from({ length: Math.min(JUMP_DETAIL, jump.to - jump.from) }, (_, n) => jump.from + n), ...biggest]);
    for (const i of [...suspects].sort((a, b) => a - b)) {
      only = i;
      const alone = (await measure()).main;
      only = -1;
      skip = i;
      const without = (await measure()).main;
      skip = -1;
      report.push(`  #${String(i).padEnd(3)} seul ${alone} ms, sans lui ${without} ms : ${list[i]!.label}`);
    }
    report.push(`scène entière, à nouveau : ${(await measure()).main} ms`);
  } finally {
    G.GPUCommandEncoder.prototype.beginRenderPass = begin;
    Object.assign(proto, originals);
    renderer.render = render;
    renderer.renderObject = renderObject;
  }
  return report;
}
