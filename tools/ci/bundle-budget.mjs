// Budget du lancement : poids compressé (gzip) du JS et du CSS que dist/index.html charge avant tout affichage
// (scripts d'entrée, modulepreload et feuilles de style). Les modules chargés à la demande (vue 3D, export FIT…)
// n'y comptent pas. Échoue si un budget est dépassé : relever le chiffre ici doit être une décision, pas un oubli.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

// JS : 100 Kio jusqu'au 20 novembre 2026, relevé à 110 sur décision de Tom (nouveautés, marge de 0,1 Kio seulement), puis à 115
// le même jour sur décision de Tom (sortie de groupe : suivi, liste « En ligne », séance de groupe ; le lancement pesait 109,2 Kio),
// puis à 120 le 24 novembre 2026 sur décision de Tom (le lancement pesait 114,6 Kio : plus de marge pour la reprise du groupe après une coupure),
// puis à 125 le 25 novembre 2026 sur décision de Tom (Garmin Connect et intervals.icu : le lancement pesait 120,7 Kio ; main seul : 117,4).
// Relevé à 135 le 27 novembre 2026 sur décision de Tom (Zwift Click : le lancement pesait 128,1 Kio).
// Relevé à 140 le 27 novembre 2026 sur décision de Tom (Mont-Tremblant 70.3 : 45 km de vrai tracé, chargé au lancement
// comme tout le réseau ; le lancement pesait 137,8 Kio ; main seul : 132,7).
// Relevé à 145 le 29 novembre 2026 sur décision de Tom (Grand Prix Cycliste de Montréal : son tracé, chargé au lancement
// comme tout le réseau, et le dessin de sa vignette ; le lancement pesait 141,6 Kio ; main seul : 138,5).
// Relevé à 160 le 2 décembre 2026 sur décision de Tom (repères des vraies routes : lieux, allure de la chaussée, carte et
// profil ; le lancement pesait 145,8 Kio ; main seul : 144,3).
// Relevé à 165 le 3 décembre 2026 sur décision de Tom (séances planifiées à leur date et archive ; le lancement pesait
// 161,6 Kio ; main seul : 159,9).
// Relevé à 166 le 15 décembre 2026 sur décision de Tom (collecte de la fluidité de la vue 3D : branchement dans le lancement,
// le reste est chargé à la demande ; main seul : 165,0, sans marge).
// Relevé à 167 le 23 décembre 2026 sur décision de Tom (dernière sortie retrouvée depuis l'accueil : le lancement pesait
// 166,2 Kio sur main).
// Relevé à 168 le 26 décembre 2026 sur décision de Tom (virages arrondis et cycliste moins figé : le lancement pesait
// 167,4 Kio ; main seul : 167,0, sans marge).
// Relevé à 169 le 26 décembre 2026 sur décision de Tom (virages lissés puis lots du décor proche préparés après la
// première image : le lancement pesait 168,4 Kio sur main, fusionnés l'un après l'autre).
// Relevé à 170 le 30 décembre 2026 sur décision de Tom (main dépassait de 0,06 Kio après des fusions qui tenaient chacune
// de justesse : le lancement pesait 169,06 Kio).
const BUDGET_KIB = { js: 170, css: 30 };

// fileURLToPath, pas `.pathname` : sous Windows, `.pathname` donne « /C:/… », que `join` double en « C:\C:\… ».
const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const refs = { js: new Set(), css: new Set() };
for (const m of html.matchAll(/<script[^>]*\bsrc="\/([^"]+\.js)"/g)) refs.js.add(m[1]);
for (const m of html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="\/([^"]+\.js)"/g)) refs.js.add(m[1]);
for (const m of html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="\/([^"]+\.css)"/g)) refs.css.add(m[1]);

let failed = false;
for (const kind of /** @type {const} */ (['js', 'css'])) {
  let total = 0;
  for (const file of refs[kind]) {
    const kib = gzipSync(readFileSync(join(dist, file)), { level: 9 }).length / 1024;
    total += kib;
    console.log(`  ${file.padEnd(48)} ${kib.toFixed(1).padStart(7)} Kio`);
  }
  const ok = total <= BUDGET_KIB[kind];
  failed ||= !ok;
  console.log(`${ok ? '✓' : '✗'} ${kind.toUpperCase()} au lancement : ${total.toFixed(1)} Kio gzip (budget ${BUDGET_KIB[kind]} Kio)\n`);
}
if (refs.js.size === 0) {
  console.error('Aucun script trouvé dans dist/index.html : lancer `npm run build` d’abord.');
  failed = true;
}
process.exit(failed ? 1 : 0);
