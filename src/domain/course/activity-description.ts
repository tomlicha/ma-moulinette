/** Adresse publique de Ma Moulinette, jointe à chaque activité exportée. */
export const SITE_URL = 'https://ma-moulinette-ride.moulinette-ride.workers.dev';

/** La route roulée, telle qu'elle se présente dans une activité. */
export interface RiddenRoute {
  name: string;
  emoji?: string;
}

/** Description de l'activité Strava : la route précédée de son emoji, puis le lien vers le site. */
export function activityDescription(route: RiddenRoute): string {
  return `${route.emoji ?? '🚴'} ${route.name}\n${SITE_URL}`;
}
