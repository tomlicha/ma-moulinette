/**
 * Hook Claude Code (PreToolUse sur Bash, `.claude/settings.json`) : refuse un `sleep` posé pour attendre (consigne de
 * Tom). Une tâche de fond prévient quand elle finit : patienter à la main ne sert à rien. Restent permis un `sleep`
 * court (le temps qu'un serveur écoute) et un `sleep` dans une boucle (nouvel essai, attente d'une condition).
 * Reçoit l'appel en JSON sur l'entrée standard ; sortie 2 : refusé, le message d'erreur est rendu à Claude.
 */
import { readFileSync } from 'node:fs';

/** Durée d'un `sleep` permis hors d'une boucle, en secondes. */
const SHORT = 5;
const UNITS = { '': 1, s: 1, m: 60, h: 3600, d: 86400 };

/** La commande sans ce qui n'en est pas du code : corps des heredocs, texte entre guillemets, commentaires. */
const code = (command) =>
  command
    .replace(/<<-?[ \t]*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?=\n|$)/g, '<<Q$3')
    .replace(/'[^']*'|"(?:\\[\s\S]|[^"\\])*"/g, 'Q')
    .replace(/(^|\s)#[^\n]*/g, '$1');

/** `sleep <durée>` en position de commande. */
const SLEEP = /(?:^|[;&|({\n]|\b(?:then|else|do)\b)[ \t]*(?:(?:time|nohup|exec|command)[ \t]+)*sleep[ \t]+([^\s;&|)]+)/g;

const count = (text, word) => text.match(new RegExp(`(?<![\\w-])${word}(?![\\w-])`, 'g'))?.length ?? 0;

const waiting = (command) => {
  const text = code(command);
  return [...text.matchAll(SLEEP)].some((m) => {
    const duration = /^(\d+(?:\.\d+)?)([smhd]?)$/.exec(m[1]);
    // Une durée qu'on ne lit pas (variable) compte comme longue.
    if (duration && Number(duration[1]) * UNITS[duration[2]] <= SHORT) return false;
    const before = text.slice(0, m.index + m[0].lastIndexOf('sleep'));
    return count(before, 'do') <= count(before, 'done');
  });
};

const { tool_input: input } = JSON.parse(readFileSync(0, 'utf8'));
if (waiting(input?.command ?? '')) {
  console.error(
    'Refusé : pas de `sleep` pour attendre (consigne de Tom). Lance la commande longue avec run_in_background, tu es ' +
      'prévenu quand elle finit ; d’ici là, avance sur autre chose ou termine le tour. Pour attendre une condition : ' +
      `Monitor avec une boucle until. Un sleep de ${SHORT} s au plus reste permis.`,
  );
  process.exit(2);
}
