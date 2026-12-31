/** L'image d'une de mes sorties : dessinée comme l'affiche du mur, puis partagée ou téléchargée (ride-wall.ts). */
import { PosterShare } from '../app/poster-share';
import { isNativeShell } from '../infra/native/shell';
import { posterPlatform } from '../infra/share/poster-platform';
import { drawWallPoster, SHARE_POSTER_SIZE, type PosterArt } from '../render/garage/ride-poster';
import type { SharePoster } from '../ui/calendar/poster-model';

export type ShareImage = SharePoster & { courseId: string; art: PosterArt };

async function draw({ courseId, art, title, when, details }: ShareImage): Promise<Blob> {
  const canvas = Object.assign(document.createElement('canvas'), { width: SHARE_POSTER_SIZE.w, height: SHARE_POSTER_SIZE.h });
  await drawWallPoster(canvas, { kind: 'ride', courseId, art, title, when, details, cancelled: false });
  return new Promise((ok, no) => canvas.toBlob((blob) => (blob ? ok(blob) : no(new Error('image'))), 'image/png'));
}

export const composePosterShare = (): PosterShare<ShareImage> =>
  new PosterShare({
    draw,
    now: () => Date.now(),
    platform: posterPlatform({ nav: navigator, doc: document, touch: () => matchMedia('(pointer: coarse)').matches, native: isNativeShell }),
  });
