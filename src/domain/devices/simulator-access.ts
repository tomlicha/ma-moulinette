/** Comptes qui gardent le trainer simulé en ligne (identifiant `users.id` de la base) : celui du propriétaire. */
const SIMULATOR_ACCOUNTS: ReadonlySet<string> = new Set(['d09b3a41-f775-4530-94be-19fada514ac9']);

/** Le trainer simulé est proposé en développement à tous, en ligne aux seuls comptes de la liste. */
export function simulatorAllowed(dev: boolean, userId: string | undefined): boolean {
  return dev || (userId !== undefined && SIMULATOR_ACCOUNTS.has(userId));
}
