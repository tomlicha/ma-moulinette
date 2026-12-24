import type { Place } from '../../domain/sound/places';
import birds from '../../assets/sounds/birds.mp3';
import city from '../../assets/sounds/city.mp3';
import water from '../../assets/sounds/water.mp3';
import woods from '../../assets/sounds/woods.mp3';

const URLS: Record<Place, string> = { birds, city, water, woods };

/** L'enregistrement d'un lieu, téléchargé à la demande (origine et droits : src/assets/sounds/README.md). */
export async function fetchPlace(place: Place): Promise<ArrayBuffer> {
  const res = await fetch(URLS[place]);
  if (!res.ok) throw new Error(`son ${place} : ${res.status}`);
  return res.arrayBuffer();
}
