/** Les demandes d'autorisation de la coquille iPad / iPhone, dans chaque langue de l'application. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGS } from '../../src/shared/i18n/lang.ts';

const app = new URL('../../ios/App/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, app), 'utf8');
const plist = read('App/Info.plist');
const project = read('App.xcodeproj/project.pbxproj');
const asked = [...plist.matchAll(/<key>(NS\w+UsageDescription)<\/key>/g)].map((m) => m[1]!);

describe('coquille iOS dans les langues de l’application', () => {
  it('annonce ses langues : sans cela, iOS répond en anglais à un appareil réglé en français', () => {
    const declared = /<key>CFBundleLocalizations<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(plist)?.[1] ?? '';
    for (const lang of LANGS) {
      expect(declared).toContain(`<string>${lang}</string>`);
      expect(project).toContain(`path = ${lang}.lproj/InfoPlist.strings`);
    }
    expect(project).toContain('/* InfoPlist.strings in Resources */');
  });

  it.each(LANGS)('« %s » : chaque autorisation demandée est écrite', (lang) => {
    const path = `App/${lang}.lproj/InfoPlist.strings`;
    expect(existsSync(new URL(path, app))).toBe(true);
    const keys = [...read(path).matchAll(/^(\w+) = "[^"\n]+";$/gm)].map((m) => m[1]);
    expect(keys).toEqual(asked);
  });
});
