/**
 * Traduit une page : textes et attributs lus par le cycliste ou les moteurs. Le texte français, espaces réduits, sert de clé ;
 * une phrase coupée par des balises de texte (`<b>`, `<a>`…) reste une seule clé, balises comprises.
 */
import type { Dictionary } from '../../src/shared/i18n/tr.ts';

export interface TranslatedPage {
  html: string;
  /** Tous les textes à traduire de la page. */
  keys: string[];
  /** Ceux qui n'ont pas de traduction : laissés en français. */
  missing: string[];
}

const TOKEN = /<!--[\s\S]*?-->|<(script|style)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1>|<(?:[^<>"']|"[^"]*"|'[^']*')*>/g;
/** Les balises qui ne coupent pas une phrase. */
const INLINE = new Set(['a', 'abbr', 'b', 'br', 'code', 'em', 'i', 'strong', 'sub', 'sup']);
const ATTRIBUTES = /(\s(?:aria-label|title|alt|placeholder)=")([^"]*)(")/g;
const META = /\s(?:name|property)="(?:description|og:title|og:description|og:image:alt|twitter:title|twitter:description|twitter:image:alt)"/;

interface Token {
  src: string;
  kind: 'text' | 'inline' | 'tag';
  name?: string;
}

const hasLetters = (s: string) => /\p{L}/u.test(s.replace(/&#?\w+;/g, ''));

function tokenize(html: string): Token[] {
  const tokens: Token[] = [];
  let end = 0;
  for (const m of html.matchAll(TOKEN)) {
    if (m.index > end) tokens.push({ src: html.slice(end, m.index), kind: 'text' });
    const name = /^<\/?([a-zA-Z0-9-]+)/.exec(m[0])?.[1]?.toLowerCase();
    tokens.push({ src: m[0], kind: name && INLINE.has(name) ? 'inline' : 'tag', name });
    end = m.index + m[0].length;
  }
  if (end < html.length) tokens.push({ src: html.slice(end), kind: 'text' });
  return tokens;
}

/** Une suite découpée en morceaux de premier niveau : un texte, une balise seule, ou un élément avec tout son contenu. */
function units(run: Token[]): Token[][] {
  const out: Token[][] = [];
  for (let i = 0; i < run.length; ) {
    const t = run[i]!;
    let end = i;
    if (t.kind === 'inline' && !t.src.startsWith('</') && t.name !== 'br') {
      let depth = 0;
      for (let j = i; j < run.length; j++) {
        if (run[j]!.name !== t.name) continue;
        depth += run[j]!.src.startsWith('</') ? -1 : 1;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }
    out.push(run.slice(i, end + 1));
    i = end + 1;
  }
  return out;
}

const speaks = (part: Token[]) => part.some((t) => t.kind === 'text' && hasLetters(t.src));
/** Un blanc, un `<br>` ou un élément sans texte : au bord d'une phrase, il n'en fait pas partie (la ponctuation, si). */
const silent = (part: Token[]) => (part.length === 1 && part[0]!.kind === 'text' ? !part[0]!.src.trim() : !speaks(part));

/**
 * Les phrases d'une suite de textes et de balises de texte, en intervalles de jetons. Sans texte entre eux, des éléments
 * voisins (des liens) sont autant de phrases ; les icônes vides et les `<br>` du bord n'en font pas partie, ni la balise
 * qui entoure toute la phrase.
 */
function sentences(run: Token[], offset = 0): [number, number][] {
  const parts = units(run);
  const starts: number[] = [];
  parts.reduce((at, p) => (starts.push(at), at + p.length), offset);
  const loose = parts.some((p) => p.length === 1 && p[0]!.kind === 'text' && speaks(p));
  const inside = (i: number): [number, number][] => (parts[i]!.length > 2 ? sentences(parts[i]!.slice(1, -1), starts[i]! + 1) : []);
  if (!loose) return parts.flatMap((_, i) => inside(i));
  let from = 0;
  let to = parts.length;
  while (silent(parts[from]!)) from++;
  while (silent(parts[to - 1]!)) to--;
  if (to - from === 1 && parts[from]!.length > 1) return inside(from);
  return [[starts[from]!, starts[to - 1]! + parts[to - 1]!.length]];
}

export function translateHtml(html: string, dict: Dictionary, lang: string): TranslatedPage {
  const keys = new Set<string>();
  const missing = new Set<string>();
  const translate = (key: string) => {
    keys.add(key);
    const out = dict[key];
    if (out === undefined) missing.add(key);
    return out;
  };
  const attributes = (tag: string) => {
    const value = (all: string, before: string, text: string, after: string) => (hasLetters(text) ? before + (translate(text) ?? text).replaceAll('"', '&quot;') + after : all);
    let out = tag.replace(ATTRIBUTES, value);
    if (/^<meta\b/i.test(out) && META.test(out)) out = out.replace(/(\scontent=")([^"]*)(")/, value);
    return out.replace(/^(<html\b[^>]*\slang=")[^"]*(")/i, `$1${lang}$2`);
  };

  const tokens = tokenize(html);
  let out = '';
  for (let i = 0; i < tokens.length; ) {
    if (tokens[i]!.kind === 'tag') {
      const src = tokens[i++]!.src;
      out += /^<(!--|script|style)/i.test(src) ? src : attributes(src);
      continue;
    }
    let j = i;
    while (j < tokens.length && tokens[j]!.kind !== 'tag') j++;
    const run = tokens.slice(i, j);
    i = j;
    const kept = (part: Token[]) => part.map((t) => (t.kind === 'inline' ? attributes(t.src) : t.src)).join('');
    let done = 0;
    for (const [from, to] of sentences(run)) {
      const source = run.slice(from, to).map((t) => t.src).join('');
      // Un texte et ses voisins blancs : la clé est la phrase seule, les blancs restent en place.
      const translated = translate(source.replace(/\s+/g, ' ').trim());
      const body = translated === undefined ? source : /^\s*/.exec(source)![0] + translated + /\s*$/.exec(source)![0];
      out += kept(run.slice(done, from)) + body;
      done = to;
    }
    out += kept(run.slice(done));
  }
  return { html: out, keys: [...keys], missing: [...missing] };
}
