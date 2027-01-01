import { describe, expect, it } from 'vitest';
import { escapeHtml } from './escape-html';

describe('texte inséré dans du HTML', () => {
  it('neutralise balises, esperluette et les deux guillemets', () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe('&#60;img src=x onerror=&#34;a(&#39;b&#39;)&#34;&#62;&#38;');
  });

  it('laisse le reste tel quel', () => {
    expect(escapeHtml('Léa M. 100 % — été')).toBe('Léa M. 100 % — été');
  });
});
