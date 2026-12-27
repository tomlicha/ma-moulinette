import type { GroupSession } from './group-session';

export interface RideCompanySources {
  /** La sortie suit le rythme d'une séance de groupe. */
  paced: boolean;
  /** On suit un coureur. */
  following: boolean;
  group: Pick<GroupSession, 'running' | 'formed' | 'members'>;
  /** Mon compte. */
  me: string | undefined;
}

/** Avec qui l'on roule, pour le carnet : une séance de groupe, une balade ou un suivi comptent comme rouler à plusieurs. */
export function rideCompany({ paced, following, group, me }: RideCompanySources): { together: boolean; companions: string[] } {
  // Une balade n'impose aucun rythme : on y est dès qu'elle roule.
  const inGroup = paced || (group.running && !group.formed);
  return {
    together: inGroup || following,
    // Les comptes des autres membres : de quoi dire, après coup, avec qui on a roulé.
    companions: inGroup ? group.members().flatMap((m) => (m.uid && m.uid !== me ? [m.uid] : [])) : [],
  };
}
