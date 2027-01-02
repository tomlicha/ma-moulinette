import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

/** Les en-têtes que public/_headers pose sur un motif d'adresse. */
function headersOf(path: string): Map<string, string> {
  const out = new Map<string, string>();
  let inside = false;
  for (const line of read('public/_headers').split(/\r?\n/)) {
    if (!line.startsWith('  ')) inside = line === path;
    else if (inside) {
      const at = line.indexOf(':');
      out.set(line.slice(0, at).trim().toLowerCase(), line.slice(at + 1).trim());
    }
  }
  return out;
}

const directives = (csp: string) => new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([name, ...values]) => [name!, values]));

/** L'empreinte que la CSP attend d'un script en ligne ; le navigateur la calcule sur des fins de ligne « LF ». */
const inlineHashes = () =>
  ['index.html', ...readdirSync(new URL('../../public/', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.html')).map((f) => `public/${f.replaceAll('\\', '/')}`)].flatMap((page) =>
    [...read(page).replaceAll('\r\n', '\n').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]!).digest('base64')}'`),
  );

describe('en-têtes de sécurité du site (public/_headers)', () => {
  const site = headersOf('/*');

  it('pose les en-têtes appliqués sur tout le site', () => {
    expect(site.get('x-content-type-options')).toBe('nosniff');
    expect(site.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(site.get('strict-transport-security')).toBe('max-age=31536000');
    expect(site.get('x-frame-options')).toBe('DENY');
    expect(site.get('content-security-policy')).toBe("frame-ancestors 'none'");
  });

  const observed = directives(site.get('content-security-policy-report-only') ?? '');

  it('observe une CSP stricte sur les scripts, sans rien bloquer', () => {
    expect(observed.get('default-src')).toEqual(["'self'"]);
    expect(observed.get('object-src')).toEqual(["'none'"]);
    expect(observed.get('base-uri')).toEqual(["'self'"]);
    expect(observed.get('form-action')).toEqual(["'self'"]);
    expect(observed.get('script-src')).not.toContain("'unsafe-inline'");
    expect(observed.get('script-src')).not.toContain("'unsafe-eval'");
  });

  it('connaît l’empreinte de chaque script en ligne, et aucune de trop (recalculer si un script change)', () => {
    const listed = (observed.get('script-src') ?? []).filter((v) => v.startsWith("'sha256-"));
    expect(listed.sort()).toEqual(inlineHashes().sort());
  });

  it('laisse partir les journaux vers le récepteur de la production', () => {
    const endpoint = /VITE_LOG_ENDPOINT: (\S+)/.exec(read('.github/workflows/deploy-production.yml'))![1]!;
    expect(observed.get('connect-src')).toContain(new URL(endpoint).origin);
  });

  it('tient dans la limite de Cloudflare (2 000 caractères par ligne)', () => {
    for (const line of read('public/_headers').split('\n')) expect(line.length).toBeLessThanOrEqual(2000);
  });
});
