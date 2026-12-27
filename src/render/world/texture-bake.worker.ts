import { bakeTextureBytes, type TextureBakeRequest } from './texture-bake';

/** Ce qu'il faut du contexte d'un worker : le programme est compilé avec les types du DOM (une référence à la lib `webworker` en changerait `addEventListener` pour tout le projet). */
const worker = self as unknown as {
  onmessage: ((e: MessageEvent<TextureBakeRequest>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};

/** Le worker des textures du sol (`texture-bake-job.ts`) : une demande, une réponse, les octets passés sans copie. */
worker.onmessage = (e) => {
  const bytes = bakeTextureBytes(e.data);
  worker.postMessage(bytes, [bytes.noise.buffer, bytes.cube.buffer, bytes.road.buffer, bytes.ground.buffer]);
};
