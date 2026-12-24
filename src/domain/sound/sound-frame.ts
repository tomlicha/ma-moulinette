import type { PasserVoice } from './passers';
import type { RideMix } from './ride-mix';

/** Tout ce qui sonne à un instant : le joueur, et ceux qui l'entourent (une place par voix, vide ou non). */
export interface SoundFrame {
  ride: RideMix;
  passers: readonly (PasserVoice | undefined)[];
}
