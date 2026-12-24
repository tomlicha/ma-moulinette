import type { GroupSession } from './group-session';

/**
 * Ce que change l'attente d'un groupe pour une sortie qui démarre (l'échauffement) : elle prend son parcours et continue ce
 * qui est déjà enregistré (une seule activité). Hors attente, rien ne change.
 */
type Waiting = Pick<GroupSession, 'pending' | 'group'> | undefined;

export const warmUpCourseId = (group: Waiting, chosenCourseId: string): string => (group?.pending ? group.group!.courseId : chosenCourseId);

/** `recordedM` : la distance déjà dans la sortie que la suivante prolongerait. */
export const warmUpRecordedM = (group: Waiting, recordedM: () => number): number => (group?.pending ? recordedM() : 0);
