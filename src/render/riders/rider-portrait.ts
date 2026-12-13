import type { WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import type { Kit } from '../core/region-material';
import type { Figure } from '../../shared/figure';

/**
 * Portrait du coureur pour les écrans Appareils et Accueil, rendu d'après les modèles 3D réels : il reflète toujours la
 * dernière version de l'avatar, sans image à régénérer à la main.
 *
 * Le rendu coûte cher (un second moteur de rendu, les deux modèles, un encodage PNG : plusieurs centaines de
 * millisecondes de page figée sur un téléphone). L'image est donc gardée dans le navigateur (Cache API), sous une
 * empreinte des modèles et du code de rendu calculée au build : elle n'est refaite qu'au premier lancement d'une
 * nouvelle version. Ce module ne charge pas le moteur 3D : il n'est importé que si l'image manque.
 *
 * Résout l'URL d'une image (objet blob) ; rejette si le rendu est impossible, l'appelant garde alors son image de repli.
 */
const CACHE_NAME = 'ma-moulinette-portrait';

const pending = new Map<string, Promise<string>>();

/**
 * Ce qui distingue une image d'une autre : la tenue, le sport pour le coureur à pied, le personnage pour la cycliste. Vide
 * pour le cycliste sans tenue, et la tenue seule pour le cycliste : les images déjà gardées servent encore.
 */
export function portraitKey(kit: Kit | undefined, sport: WardrobeSport, figure: Figure = 'm'): string {
  const outfit = kit && Object.keys(kit).length ? JSON.stringify(kit) : '';
  const key = sport === 'run' ? `run|${outfit}` : outfit;
  return figure === 'f' ? `f|${key}` : key;
}

/** Le portrait du sport, dans la tenue de ce sport parmi `kits`. */
export function riderPortrait(size = 512, kits?: Partial<Record<WardrobeSport, Kit>>, sport: WardrobeSport = 'bike', figure: Figure = 'm'): Promise<string> {
  const kit = kits?.[sport];
  const key = portraitKey(kit, sport, figure);
  let image = pending.get(key);
  if (!image) {
    // En développement, le code de rendu change sans que l'empreinte (calculée au démarrage du serveur) ne suive.
    const version = import.meta.env.DEV ? undefined : `${__RIDER_PORTRAIT_KEY__}${key ? `-${hashOf(key)}` : ''}`;
    image = loadPortrait(size, version, kit && Object.keys(kit).length ? kit : undefined, sport, figure).catch((e) => {
      pending.delete(key); // une nouvelle tentative reste possible
      throw e;
    });
    pending.set(key, image);
  }
  return image;
}

/** L'image gardée sous l'empreinte `version`, sinon un nouveau rendu, rangé à sa place. Sans `version`, pas de cache. */
export async function loadPortrait(size: number, version: string | undefined, kit?: Kit, sport: WardrobeSport = 'bike', figure: Figure = 'm'): Promise<string> {
  const key = version === undefined ? undefined : portraitRequest(version, size);
  const kept = key && (await readCache(key));
  if (kept) return URL.createObjectURL(kept);
  const { renderRiderPortrait } = await import('./rider-portrait-render');
  const blob = await renderRiderPortrait(size, kit, sport, figure);
  if (key) await writeCache(key, blob);
  return URL.createObjectURL(blob);
}

/** Empreinte courte (FNV-1a) d'une tenue, pour le nom de son image. */
function hashOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** Adresse fictive sous laquelle l'image est rangée : jamais demandée au serveur, elle ne sert que de clé. */
function portraitRequest(key: string, size: number): string {
  return new URL(`/__cache/rider-portrait-${key}-${size}.png`, location.href).href;
}

/** Cache API absente (contexte non sécurisé, navigation privée stricte) ou refusée : on fait comme si l'image manquait. */
async function readCache(url: string): Promise<Blob | undefined> {
  try {
    if (typeof caches === 'undefined') return undefined;
    const hit = await (await caches.open(CACHE_NAME)).match(url);
    return hit ? await hit.blob() : undefined;
  } catch {
    return undefined;
  }
}

/** Range la nouvelle image et retire celles des versions précédentes. */
async function writeCache(url: string, blob: Blob): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const cache = await caches.open(CACHE_NAME);
    for (const old of await cache.keys()) if (old.url !== url) await cache.delete(old);
    await cache.put(url, new Response(blob, { headers: { 'content-type': 'image/png' } }));
  } catch {
    // quota dépassé, stockage refusé : l'image sera refaite au prochain lancement
  }
}
