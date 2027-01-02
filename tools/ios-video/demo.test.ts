import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const flow = readFileSync(new URL('./demo.yaml', import.meta.url), 'utf8');
const english = Object.values(JSON.parse(readFileSync(new URL('../../src/shared/i18n/en.json', import.meta.url), 'utf8')) as Record<string, string>);

/** Les textes que le parcours cherche à l'écran, hors alerte d'iOS et texte volontairement absent (il sert d'attente). */
const labels = [...flow.matchAll(/(?:tapOn|visible|notVisible|element|text): "([^"]+)"/g)].map((m) => m[1]!).filter((label) => label !== 'attente-video' && !label.startsWith('OK|'));

describe('parcours filmé sur le simulateur, réglé en anglais', () => {
  it('ne cherche que des textes de l’application en anglais', () => {
    const unknown = labels.filter((label) => !english.some((text) => new RegExp(`^${label}$`).test(text)));
    expect(labels.length).toBeGreaterThan(10);
    expect(unknown).toEqual([]);
  });
});
