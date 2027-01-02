import type { WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import type { Figure } from '../../shared/figure';
import type { Kit } from '../core/region-material';
import { framingOf, pieceKit, type Framing, type ShotSlot } from './piece-framing';
import type { PieceStudio } from './piece-studio';

/**
 * Les photos des cases du vestiaire, d'après les vrais modèles : gardées dans le navigateur (Cache API) sous une empreinte
 * des modèles et du code de rendu (comme le portrait, rider-portrait.ts), et refaites seulement quand elles manquent. Le
 * studio (un moteur de rendu) ne se charge qu'au premier manque, et se libère avec `releaseShots` (vestiaire fermé).
 */
const CACHE_NAME = 'ma-moulinette-pieces';
const SIZE = 256;

const done = new Map<string, Promise<string>>();
/** Les photos déjà prêtes : rendues tout de suite, sans case vide le temps d'une promesse. */
const ready = new Map<string, string>();
const studios = new Map<Figure, Promise<PieceStudio>>();
/** Avance à chaque fermeture du vestiaire : une photo commencée avant ne se garde pas, et ne crée plus de studio. */
let generation = 0;

/**
 * La photo de la pièce de l'emplacement `slot`, telle que la peint `kit` (la tenue du sport où se porte cet emplacement),
 * pour le personnage `figure` qui fait du `sport` : son adresse tout de suite si elle est déjà faite, sinon une promesse.
 */
export function pieceShot(slot: ShotSlot, kit: Kit, sport: WardrobeSport, figure: Figure): string | Promise<string> {
  const framing = framingOf(slot, sport, kit.helmetModel);
  const own = pieceKit(kit, framing);
  const key = `${framing.figure}|${figure}|${slot}|${JSON.stringify(own)}`;
  const now = ready.get(key);
  if (now) return now;
  let shot = done.get(key);
  if (!shot) {
    shot = load(key, framing, own, figure).then(
      (url) => (ready.set(key, url), url),
      (e: unknown) => {
        done.delete(key);
        throw e;
      },
    );
    done.set(key, shot);
  }
  return shot;
}

async function load(key: string, framing: Framing, kit: Kit, figure: Figure): Promise<string> {
  const started = generation;
  const alive = () => {
    if (generation !== started) throw new Error('vestiaire fermé : photo abandonnée');
  };
  // En développement, le code de rendu change sans que l'empreinte (calculée au démarrage du serveur) ne suive.
  const url = import.meta.env.DEV ? undefined : new URL(`/__cache/piece-${__RIDER_PORTRAIT_KEY__}-${hashOf(key)}-${SIZE}.png`, location.href).href;
  const kept = url && (await readCache(url));
  if (kept) return URL.createObjectURL(kept);
  alive();
  const studio = await studioFor(figure, alive);
  const blob = await studio.shoot(framing, kit);
  alive(); // un studio libéré entre-temps a pu rendre une image vide : jamais gardée
  if (url) await writeCache(url, blob);
  return URL.createObjectURL(blob);
}

/** Le studio du personnage ; `alive` vérifié au moment de le créer : rien ne se crée pour un vestiaire déjà fermé. */
function studioFor(figure: Figure, alive: () => void): Promise<PieceStudio> {
  let studio = studios.get(figure);
  if (!studio) {
    studio = import('./piece-studio').then((m) => {
      alive();
      return m.PieceStudio.create(figure, SIZE);
    });
    const mine = studio;
    mine.catch(() => studios.get(figure) === mine && studios.delete(figure)); // pas celui d'une réouverture
    studios.set(figure, studio);
  }
  return studio;
}

/** Le vestiaire est fermé : les studios rendent leur moteur de rendu (les photos faites restent). */
export function releaseShots(): void {
  generation++;
  for (const s of studios.values()) void s.then((x) => x.dispose()).catch(() => {});
  studios.clear();
}

function hashOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

async function readCache(url: string): Promise<Blob | undefined> {
  try {
    if (typeof caches === 'undefined') return undefined;
    const hit = await (await caches.open(CACHE_NAME)).match(url);
    return hit ? await hit.blob() : undefined;
  } catch {
    return undefined;
  }
}

async function writeCache(url: string, blob: Blob): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    await (await caches.open(CACHE_NAME)).put(url, new Response(blob, { headers: { 'Content-Type': 'image/png' } }));
  } catch {
    // Sans cache, la photo sera refaite la prochaine fois.
  }
}
