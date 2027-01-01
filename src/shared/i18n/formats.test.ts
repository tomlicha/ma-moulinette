/** Garde-fou : plus aucun format français forcé. Les dates, heures et nombres suivent la langue de la page (`tr.ts`). */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FORCED = [/['"]fr-(FR|CA)['"]/, /\.replace\('\.', ','\)/];

describe('formats', () => {
  it('aucun fichier de l’application n’impose le format français', () => {
    const src = new URL('../../', import.meta.url);
    const offenders = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .map((f) => f.replaceAll('\\', '/'))
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.startsWith('shared/i18n/') && !f.startsWith('server/'))
      .filter((f) => FORCED.some((re) => re.test(readFileSync(new URL(f, src), 'utf8'))));
    expect(offenders).toEqual([]);
  });
});
