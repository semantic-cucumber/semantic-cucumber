/**
 * Asks each official address and replaces the ones that change wherever they appear, in the lib, the extension, the
 * site and the tutorials. Shows every file before writing, then checks the links again. Commits nothing:
 *   npm run release:links
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { replacementPlan, type LinkChange } from './link-replacement';
import { linkedFiles } from './linked-files';
import { OFFICIAL, type OfficialLink } from './official-links';
import { placesOf } from './places';

const LABELS: Readonly<Record<OfficialLink, string>> = {
  site: 'Le site',
  npm: 'La page npm de la lib',
  repository: 'Le dépôt public de la lib',
  marketplace: 'La page de l’extension sur la Marketplace',
  extensionRepository: 'Le dépôt de l’extension',
};

const places = placesOf();
const projects = path.dirname(places.lib);
const terminal = createInterface({ input: process.stdin, output: process.stdout });
terminal.on('close', () => {
  console.log('\nEntrée fermée, rien n’a été écrit.');
  process.exit(0);
});

const changes = await askChanges();
if (changes.length === 0) {
  console.log('\nAucune adresse ne change.');
} else {
  const plan = replacementPlan(linkedFiles(places), changes);
  showPlan(changes, plan);
  if (plan.length > 0 && (await terminal.question('\nRemplacer ces liens ? Tapez [oui] pour écrire, autre chose pour annuler › ')).trim().toLowerCase() === 'oui') {
    plan.forEach(({ file, text }) => fs.writeFileSync(file, text));
    console.log(`\n${plan.length} fichier(s) réécrit(s). Rien n’est commité, relisez chaque dépôt avec git diff.`);
  } else {
    console.log('\nRien n’a été écrit.');
  }
}
terminal.removeAllListeners('close');
terminal.close();
console.log('\nContrôle des liens :');
const check = spawnSync('npx', ['tsx', path.join(import.meta.dirname, 'check-links.ts')], { cwd: places.lib, stdio: 'inherit' });
process.exit(check.status ?? 1);

async function askChanges(): Promise<LinkChange[]> {
  console.log('Pour chaque adresse officielle, Entrée garde l’adresse actuelle.\n');
  const changes: LinkChange[] = [];
  for (const [name, current] of Object.entries(OFFICIAL) as [OfficialLink, string][]) {
    const answer = (await terminal.question(`${LABELS[name]} [${current}] › `)).trim();
    if (answer === '' || answer === current) continue;
    if (!answer.startsWith('https://')) {
      console.log(`   ${answer} n’est pas une adresse https. L’adresse actuelle est gardée.`);
      continue;
    }
    changes.push({ from: current, to: answer.replace(/\/+$/, '') });
  }
  return changes;
}

function showPlan(changes: readonly LinkChange[], plan: ReturnType<typeof replacementPlan>): void {
  console.log('\nAdresses remplacées, avec leurs formes git+, .git, http, www et sans protocole, et la forme SSH quand les deux adresses sont sur GitHub :');
  changes.forEach(({ from, to }) => console.log(`   ${from}\n     → ${to}`));
  if (plan.length === 0) {
    console.log('\nAucun fichier ne contient ces adresses.');
    return;
  }
  console.log(`\n${plan.reduce((total, { count }) => total + count, 0)} lien(s) dans ${plan.length} fichier(s) :`);
  plan.forEach(({ file, count }) => console.log(`   ${path.relative(projects, file)} (${count})`));
}
