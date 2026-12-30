import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('adresse publique', () => {
  it.each(['.github/workflows/deploy-production.yml', 'src/domain/course/activity-description.ts', 'public/robots.txt', 'public/sitemap.xml', 'public/llms.txt', 'tools/nolio/webhook.mjs'])(
    '%s nomme mamoulinette.com',
    (file) => {
      expect(read(file)).toContain('https://mamoulinette.com');
      // Le Worker des journaux (ma-moulinette-logs…) garde son adresse : seule l'ancienne adresse de l'application est refusée.
      expect(read(file)).not.toContain('ma-moulinette-ride.moulinette-ride.workers.dev');
    },
  );
});
