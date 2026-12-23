/** Les aperçus de branche (`<branche ou version>-ma-moulinette-ride.…`, wrangler.app.toml) ; la production n'a rien devant. */
const PREVIEW_SUFFIX = '-ma-moulinette-ride.moulinette-ride.workers.dev';

/**
 * Le trainer simulé et le tapis simulé sont-ils proposés ? En développement, sur les aperçus de branche (on y essaie sans
 * matériel ce qui n'est pas encore en ligne) et, en ligne, aux comptes de développement (`dev` dans D1).
 */
export const offersSimulator = (devBuild: boolean, host: string, user?: { dev?: boolean }): boolean =>
  devBuild || host.endsWith(PREVIEW_SUFFIX) || user?.dev === true;
