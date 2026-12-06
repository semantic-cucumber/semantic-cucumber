import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { explore, type WizardPath } from './wizard-paths';
import { definitionWizardOn, exploredFeature, projectAt, textSamples } from './explored-starts';
import { EXPLORED_PROJECTS } from './starts';
import { forgetInitialisedTutorial, initialisedTutorial } from './initialised-tutorial';
import { caseOf } from './path-cases';
import { defectsOf } from './path-checks';
import { questionsMet } from './question-inventory';
import { ProjectCompiler } from './written-project';
import { outputDirectory } from './bench-output';

await initialisedTutorial();

const translate = createTranslator(CATALOGS.en, 'en');
const OUT = outputDirectory('run-paths.ts');
const only = process.argv[3];

/** One finished path per kind of definition and start: the file it goes to changes neither its code nor its checks. */
function representatives(keyword: string, migrating: boolean, paths: readonly WizardPath[]): Map<string, WizardPath> {
  const kept = new Map<string, WizardPath>();
  for (const found of paths) {
    if (found.end.kind !== 'finished') continue;
    const key = caseOf(keyword, migrating, found.answers);
    if (!kept.has(key)) kept.set(key, found);
  }
  return kept;
}

const results: unknown[] = [];
const ends: unknown[] = [];
const questions: unknown[] = [];
for (const explored of EXPLORED_PROJECTS) {
  if (only !== undefined && explored.name !== only) continue;
  const project = projectAt(explored.directory);
  const compiler = new ProjectCompiler(path.join(explored.directory, 'tsconfig.json'));
  const migrating = explored.migrates === true;
  for (const start of explored.starts) {
    const begun = Date.now();
    const keyword = start.step.split(' ')[0]!;
    let wizard;
    try {
      wizard = definitionWizardOn(project, start, translate);
    } catch (error) {
      ends.push({
        project: explored.name,
        step: start.step,
        end: 'start refused',
        why: (error as Error).message,
      });
      continue;
    }
    const { paths, remarks } = explore(wizard, textSamples);
    for (const found of paths.filter((candidate) => candidate.end.kind !== 'finished')) {
      const end = found.end;
      ends.push({
        project: explored.name,
        step: start.step,
        answers: found.answers,
        end: end.kind,
        ...('why' in end ? { why: end.why } : {}),
        ...('error' in end ? { error: end.error } : {}),
        ...(end.kind === 'blocked' || end.kind === 'deadEnd'
          ? {
              question: end.walk.current?.question,
              hint: end.walk.current?.hint,
            }
          : {}),
      });
    }
    for (const remark of remarks)
      ends.push({
        project: explored.name,
        step: start.step,
        answers: remark.answers,
        end: 'remark',
        question: remark.step,
        why: remark.remark,
      });
    questions.push({
      project: explored.name,
      step: start.step,
      questions: questionsMet(wizard, paths),
    });
    const feature = exploredFeature(project, start);
    for (const [kind, found] of representatives(keyword, migrating, paths)) {
      if (found.end.kind !== 'finished') continue;
      const walk = found.end.walk;
      results.push({
        project: explored.name,
        scenario: [...start.before, start.step],
        table: start.table,
        case: kind,
        answers: found.answers,
        choices: walk.trail.map((entry) => ({
          question: entry.label,
          answer: entry.answer,
        })),
        code: walk.preview?.code,
        file: walk.preview?.file,
        files: (walk.files ?? []).map((file) => ({
          path: file.path,
          created: file.created,
          why: file.why,
          after: file.after,
          before: file.before,
        })),
        summary: walk.summary,
        warnings: walk.warnings,
        next: walk.result?.next?.kind,
        defects: defectsOf(project, compiler, feature, walk),
      });
    }
    console.log(explored.name, '|', start.step, `${paths.length} paths`, `${Date.now() - begun} ms`);
  }
}
const suffix = only === undefined ? '' : `-${only}`;
fs.writeFileSync(path.join(OUT, `results${suffix}.json`), JSON.stringify(results, null, 1));
fs.writeFileSync(path.join(OUT, `ends${suffix}.json`), JSON.stringify(ends, null, 1));
fs.writeFileSync(path.join(OUT, `questions${suffix}.json`), JSON.stringify(questions, null, 1));
console.log(results.length, 'representative paths,', ends.length, 'other ends and remarks');
await forgetInitialisedTutorial();
