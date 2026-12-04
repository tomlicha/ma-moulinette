/**
 * Le carnet des sorties gardé avec le compte (`POST /api/rides`, docs/design/carnet.md) : la page envoie les sorties
 * écrites sur l'appareil et la dernière révision reçue, le serveur rend celles qui ont changé depuis. Entre deux versions
 * d'une même sortie, la plus récente (`updatedAt`) gagne. À part de `/api/sync`, limité à 1 000 éléments par compte.
 */
import type { RideEntry } from '../../domain/progress/ride-entry';

export const RIDES_PATH = '/api/rides';

export const RIDES_LIMITS = {
  sentPerRequest: 8,
  perPage: 50,
  perUser: 5000,
  requestChars: 1_000_000,
} as const;

export interface RidesRequest {
  since: number;
  rides: RideEntry[];
}

export interface RidesResponse {
  rev: number;
  more: boolean;
  rides: RideEntry[];
  /** Identifiants des sorties envoyées que le serveur refuse pour de bon. */
  rejected: string[];
}
