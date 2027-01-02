/** Le motif d'une chaussette, le même sur sa case au vestiaire et sur le personnage. */
export type SockDesign = 'wordmark' | 'band' | 'aero';

/** Comme chez une marque, chaque modèle a son motif : le nom sur la jambe pour les unies, un bandeau ou le pied aéro pour les autres. */
const DESIGNS: Readonly<Record<string, SockDesign>> = { 'chaussettes-erable': 'band', 'chaussettes-edelweiss': 'band', 'chaussettes-vertes': 'aero' };

export const sockDesign = (pieceId?: string): SockDesign => DESIGNS[pieceId ?? ''] ?? 'wordmark';
