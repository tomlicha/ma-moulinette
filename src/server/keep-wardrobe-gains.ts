/**
 * Le vestiaire gardé avec le compte ne perd ni un achat ni un choix de niveau. Le serveur garde d'habitude la version la
 * plus récente telle quelle : un appareil qui n'a pas encore reçu un achat effacerait ce qui a été payé. Ici, ce que l'une
 * des deux versions sait et pas l'autre est rassemblé, avec un horodatage plus récent que les deux pour que l'envoyeur le
 * reçoive aussi.
 */
import { addsTo, checkWardrobe, mergeWardrobes } from '../domain/progress/wardrobe/saved';
import type { SyncItem } from '../infra/sync/protocol';

export function keepWardrobeGains(incoming: SyncItem, stored: SyncItem | undefined): SyncItem {
  const mine = checkWardrobe(incoming.body);
  const theirs = checkWardrobe(stored?.body);
  if (!stored || !mine || !theirs) return incoming;
  const [winner, other] = incoming.updatedAt > stored.updatedAt ? [mine, theirs] : [theirs, mine];
  if (!addsTo(other, winner)) return incoming;
  return { ...incoming, body: mergeWardrobes(winner, other), updatedAt: Math.max(incoming.updatedAt, stored.updatedAt) + 1 };
}
