/// <reference lib="webworker" />
import { bakeTextureBytes, type TextureBakeRequest } from './texture-bake';

/** Le worker des textures du sol (`texture-bake-job.ts`) : une demande, une réponse, les octets passés sans copie. */
self.onmessage = (e: MessageEvent<TextureBakeRequest>) => {
  const bytes = bakeTextureBytes(e.data);
  (self as unknown as Worker).postMessage(bytes, [bytes.noise.buffer, bytes.cube.buffer, bytes.road.buffer, bytes.ground.buffer]);
};
