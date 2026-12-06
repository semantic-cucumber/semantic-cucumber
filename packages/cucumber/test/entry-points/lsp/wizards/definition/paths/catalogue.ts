import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { explore } from './wizard-paths';
import { definitionWizardOn, projectAt, textSamples } from './explored-starts';
import { EXPLORED_PROJECTS } from './starts';
import { forgetInitialisedTutorial, initialisedTutorial } from './initialised-tutorial';
import { caseOf } from './path-cases';
import { outputDirectory, REPOSITORY_ROOT } from './bench-output';

await initialisedTutorial();
const translate = createTranslator(CATALOGS.en, 'en');
const OUT = outputDirectory('catalogue.ts');
const coarse = (answers: readonly (readonly [string, string])[]) => answers.filter(([id]) => !/[2-9]$/.test(id) && !/^more/.test(id));
const examples = new Map<string, unknown>();
for (const e of EXPLORED_PROJECTS) {
  const p = projectAt(e.directory);
  for (const s of e.starts) {
    const { paths } = explore(definitionWizardOn(p, s, translate), textSamples);
    for (const found of paths) {
      if (found.end.kind !== 'finished') continue;
      const key = caseOf(s.step.split(' ')[0]!, e.migrates === true, coarse(found.answers));
      const multi = found.answers.some(([id, v]) => /^more/.test(id) && v === 'more');
      const k = (multi ? key + ' · (two effects)' : key).replace(/ · (nature|access|reads)=\w+/g, '');
      if (examples.has(k)) continue;
      const walk = found.end.walk;
      examples.set(k, {
        case: k,
        project: e.name,
        projectDirectory: path.relative(REPOSITORY_ROOT, p.root),
        scenario: [...s.before, s.step, ...(s.table ?? []).map((row) => `  | ${row.join(' | ')} |`)],
        choices: walk.trail.map((entry, index) => ({
          question: entry.label,
          answer: entry.answer,
          id: found.answers[index]?.[0],
          value: found.answers[index]?.[1],
        })),
        answers: found.answers,
      });
    }
  }
}
const list = [...examples.values()];
fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify(list, null, 2));
console.log(list.length, 'cases');
await forgetInitialisedTutorial();
