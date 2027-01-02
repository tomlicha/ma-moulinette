import { composeAccount } from './account';
import { composeBluetooth } from './bluetooth';
import { composeBrowserGate } from './browser-gate';
import { composeCalendar } from './calendar';
import { composeDeparture } from './departure';
import { composeDevices } from './devices';
import { composeGarage } from './garage';
import { composeGroup } from './group';
import { composeHud } from './hud';
import { composeLanguage, type Language } from './language';
import { composeLastRide } from './last-ride';
import { composeLaunch } from './launch';
import { composeOnline } from './online';
import { composePlatform } from './platform';
import { composePresence } from './presence';
import { composeProgress } from './progress';
import { composeRecap } from './recap';
import { composeRide } from './ride';
import { composeRideLog } from './ride-log';
import { composeRider } from './rider';
import { composeRun } from './run';
import { composeScreens } from './screens';
import { composeSound } from './sound';
import { composeTrainer } from './trainer';
import { composeUpdate } from './update';
import { composeWardrobe } from './wardrobe';
import { composeWhatsNew } from './whatsnew';
import { composeWorkout } from './workout';
import type { Wiring } from './wiring';

/**
 * Compose l'application : chaque module crée ses objets et les range dans `Wiring`, les modules suivants les lisent.
 * L'ordre compte : un module ne lit tout de suite que ce que les précédents ont rangé (le reste, à l'usage, dans une
 * fonction ou un écouteur). Le routeur (`screens`) vient presque en dernier : il applique l'écran courant dès sa création.
 */
export function composeApp(): void {
  // D'abord la langue : si la page part à l'adresse d'une autre, rien ne sert de démarrer.
  const language = composeLanguage();
  if (language.leaving) return;
  const start = () => composeModules(language);
  // Safari sans Bluetooth : l'application n'y démarre pas, sauf si une extension l'apporte ensuite.
  if (composeBrowserGate(start, language.offerOn)) return;
  start();
}

function composeModules(language: Language): void {
  const w = {} as Wiring;
  w.language = language.choice;
  composePlatform(w); // stockage, journal, paramètres de la page, écran allumé
  composeRider(w); // les champs de FTP et de masse, la fiche du coureur
  composeTrainer(w); // capteurs, trainer et l'état qu'il répercute
  composeDevices(w); // l'écran Appareils
  composeBluetooth(w); // Bluetooth indisponible : le dire ; rapport à l'issue de chaque connexion
  composeRide(w); // la sortie : trajet, session, vue 3D, commandes
  composeRun(w); // la course à pied : session, coureur dans la vue, « Rouler » en mode course
  composeWorkout(w); // la séance, son choix, les bibliothèques et l'éditeur
  composeRideLog(w); // le carnet des sorties, tenu pendant qu'on roule (chargé à part)
  composeHud(w); // le HUD posé sur la vue 3D, son chargement
  composeRecap(w); // l'export de la sortie et son récapitulatif
  composeLastRide(w); // la sauvegarde de la dernière sortie, sur l'export (chargée à part)
  composeProgress(w); // le niveau sur la pastille du coureur, l'écran Progression, les points du récapitulatif (chargé à part)
  composeScreens(w); // l'accueil, le menu de la sortie, le routeur
  composeAccount(w); // synchronisation, compte, salle temps réel
  composeGroup(w); // suivre un coureur, être suivi : bandeau, bouton de l'encart, réglage « me rejoindre »
  composeOnline(w); // la pastille « En ligne », le panneau, la séance de groupe
  composeDeparture(w); // « Rouler » : du garage à la route, le calque blanc, la ligne d'attente
  composeCalendar(w); // le calendrier des séances de groupe (chargé à part)
  composeWardrobe(w); // la tenue choisie, sur le coureur et son portrait ; sa source rejoint la synchronisation d'account
  composePresence(w); // ce que les autres voient de moi : tenue, sport, activité, place à l'arrêt
  composeWhatsNew(w); // la carte et le journal des nouveautés ; leurs repères rejoignent la synchronisation d'account
  composeUpdate(w); // la pastille « Mettre à jour » et la recherche de nouvelles versions
  composeGarage(w); // le garage 3D de l'accueil : appareils, tableau, affiche, ordinateur (chargé à part)
  void composeSound(w); // le son de la sortie et ses réglages (chargé à part)
  composeLaunch(w); // la première connexion
  language.offerOn(document.body); // « Use in English? », si l'appareil parle une autre langue
}
