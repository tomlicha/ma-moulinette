/** Le compte du propriétaire (début de son `users.id`, court : budget du lancement) garde le trainer simulé en ligne. */
export const keepsSimulator = (userId: string | undefined): boolean => !!userId?.startsWith('d09b3a41');
