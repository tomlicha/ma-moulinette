import type { Place } from '../../domain/sound/places';
import birds from '../../assets/sounds/birds.mp3';
import city from '../../assets/sounds/city.mp3';
import freewheel from '../../assets/sounds/freewheel.mp3';
import garage from '../../assets/sounds/garage.mp3';
import pedal from '../../assets/sounds/pedal.mp3';
import water from '../../assets/sounds/water.mp3';
import woods from '../../assets/sounds/woods.mp3';

const URLS: Record<Place, string> = { birds, city, water, woods };

/** L'enregistrement d'un lieu, téléchargé à la demande (origine et droits : src/assets/sounds/README.md). */
export const fetchPlace = (place: Place): Promise<ArrayBuffer> => fetchSound(URLS[place]);

/** Les bruits du garage, tous dans le même fichier (`GARAGE_PARTS`). */
export const fetchGarage = (): Promise<ArrayBuffer> => fetchSound(garage);

/** Le pédalage du joueur (`PedalVoice`). */
export const fetchPedal = (): Promise<ArrayBuffer> => fetchSound(pedal);

/** Sa roue libre (`FreewheelVoice`). */
export const fetchFreewheel = (): Promise<ArrayBuffer> => fetchSound(freewheel);

async function fetchSound(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`son ${url} : ${res.status}`);
  return res.arrayBuffer();
}
