import type { GarageMix } from './garage-mix';
import type { PasserVoice } from './passers';
import type { PlaceMix } from './places';
import type { RideMix } from './ride-mix';

/** Tout ce qui sonne à un instant : le joueur, ceux qui l'entourent (une place par voix, vide ou non), et l'endroit. */
export interface SoundFrame {
  ride: RideMix;
  passers: readonly (PasserVoice | undefined)[];
  places: PlaceMix;
  /** Au garage seulement : la porte, les pas, le vélo décroché. */
  garage?: GarageMix;
}
