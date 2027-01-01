import { describe, expect, it } from 'vitest';
import { watchCspViolations } from './csp-violations';

function setup() {
  const target = new EventTarget();
  const lines: [string, string | undefined][] = [];
  watchCspViolations(target, (msg, level) => lines.push([msg, level]));
  const violate = (over: Partial<SecurityPolicyViolationEvent>) =>
    target.dispatchEvent(Object.assign(new Event('securitypolicyviolation'), { effectiveDirective: 'img-src', blockedURI: '', sourceFile: '', lineNumber: 0 }, over));
  return { lines, violate };
}

describe('violations de la CSP', () => {
  it('envoie un rapport qui dit la règle et l’adresse refusée, sans ses paramètres', () => {
    const { lines, violate } = setup();
    violate({ blockedURI: 'https://exemple.test/image.png?jeton=secret', sourceFile: 'https://mamoulinette.com/assets/a.js?v=1', lineNumber: 12 });
    expect(lines).toEqual([['CSP (observation) : img-src refuse https://exemple.test/image.png (https://mamoulinette.com/assets/a.js:12)', 'error']]);
  });

  it('garde les mots-clés tels quels (inline, eval, data)', () => {
    const { lines, violate } = setup();
    violate({ effectiveDirective: 'script-src', blockedURI: 'eval' });
    expect(lines[0]![0]).toBe('CSP (observation) : script-src refuse eval');
  });

  it('ne dit chaque refus qu’une fois, et pas plus de dix par page', () => {
    const { lines, violate } = setup();
    for (let i = 0; i < 3; i++) violate({ blockedURI: 'https://a.test/x.png' });
    expect(lines).toHaveLength(1);
    for (let i = 0; i < 20; i++) violate({ blockedURI: `https://b${i}.test/x.png` });
    expect(lines).toHaveLength(10);
  });

  it('ignore ce que les extensions du navigateur injectent', () => {
    const { lines, violate } = setup();
    violate({ blockedURI: 'chrome-extension://abc/x.js' });
    violate({ blockedURI: 'inline', sourceFile: 'moz-extension://abc/content.js' });
    violate({ blockedURI: 'inline', sourceFile: 'safari-web-extension://abc/content.js' });
    expect(lines).toEqual([]);
  });
});
