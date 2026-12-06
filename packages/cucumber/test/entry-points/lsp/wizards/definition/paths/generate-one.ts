import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import type { WizardAnswers } from '../../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { definitionWizardOn, projectAt, type ExploredStart } from './explored-starts';
import { writtenTexts } from './written-project';

/**
 * One path of the assistant, given by its answers, and the files it writes: printed, or written to disk with `--write`.
 * Arguments: the project directory, then a JSON file holding `{ start, answers }`.
 */
const [directory, casePath, mode] = process.argv.slice(2);
const { start, answers } = JSON.parse(fs.readFileSync(casePath!, 'utf8')) as { start: ExploredStart; answers: WizardAnswers };
const walk = definitionWizardOn(projectAt(directory!), start, createTranslator(CATALOGS.en, 'en')).walk(answers);
if (walk.result === undefined) {
  console.error(`The path does not finish: ${JSON.stringify(walk.current, null, 2)}`);
  process.exit(1);
}
for (const [file, text] of writtenTexts(walk.files ?? [])) {
  if (file.endsWith('explored.feature')) continue;
  if (mode === '--write') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  console.log(`=== ${file}\n${text}`);
}
