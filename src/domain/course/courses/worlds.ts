import { RoadNetwork } from '../network';
import { ALPE_DHUEZ } from './alpe-dhuez';
import { COL_DES_ERABLES } from './col-des-erables';

/**
 * Tous les mondes du jeu, réunis en un réseau : celui du trajet, du protocole et du serveur. Le rendu et les cartes
 * prennent un monde à la fois (`worldOf`). Un nouveau monde s'ajoute **en fin de liste** : le protocole désigne une
 * route par son rang, et ceux des mondes déjà là ne doivent pas bouger.
 */
export const WORLDS = RoadNetwork.join('Mondes', [COL_DES_ERABLES, ALPE_DHUEZ]);
