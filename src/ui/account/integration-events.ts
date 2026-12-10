/** Les fenêtres d'intégration (Final Surge, TrainingPeaks) disent au menu du compte si le compte est connecté ou non, pour que sa ligne suive sans rechargement. */
import type { IntegrationId } from '../../app/integration-statuses';

export type { IntegrationId };

const eventName = (id: IntegrationId) => `mm:${id}-changed`;

export const announceConnection = (id: IntegrationId, connected: boolean): void => {
  window.dispatchEvent(new CustomEvent(eventName(id), { detail: { connected } }));
};

export const onConnectionChange = (id: IntegrationId, handler: (connected: boolean) => void): void => {
  window.addEventListener(eventName(id), (e) => handler((e as CustomEvent<{ connected: boolean }>).detail.connected));
};
