import type { LogFn } from '../../shared/util/log';

/** Au-delà, une page n'apprend plus rien de neuf. */
const MAX_PER_PAGE = 10;
const EXTENSION = /^(chrome|moz|safari-web)-extension:/;

/** Une adresse sans ses paramètres (ils peuvent porter un jeton) ; un mot-clé (`inline`, `eval`) reste tel quel. */
const bare = (uri: string) => uri.split(/[?#]/)[0]!;

/**
 * La CSP du site est en observation (public/_headers) : elle ne bloque rien, mais le navigateur signale ce qu'elle
 * refuserait. Chaque refus part dans les rapports, une fois par page, sauf ce que les extensions injectent.
 */
export function watchCspViolations(target: Pick<EventTarget, 'addEventListener'>, log: LogFn): void {
  const seen = new Set<string>();
  target.addEventListener('securitypolicyviolation', (event) => {
    const e = event as SecurityPolicyViolationEvent;
    if (EXTENSION.test(e.blockedURI) || EXTENSION.test(e.sourceFile)) return;
    const what = `${e.effectiveDirective} refuse ${bare(e.blockedURI)}`;
    if (seen.has(what) || seen.size >= MAX_PER_PAGE) return;
    seen.add(what);
    const where = e.sourceFile ? ` (${bare(e.sourceFile)}:${e.lineNumber})` : '';
    log(`CSP (observation) : ${what}${where}`, 'error');
  });
}
