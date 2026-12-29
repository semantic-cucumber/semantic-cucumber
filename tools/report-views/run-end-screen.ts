import { CATALOGS, createTranslator, type MessageKey, type Translate } from '../../packages/cucumber/src/i18n';
import { runEndSections } from '../../packages/cucumber/src/entry-points/cli/run/run-end-sections';
import { runVerdict } from '../../packages/cucumber/src/entry-points/cli/run/run-verdict';
import { stackMoveSection, stackMoveVerdict } from '../../packages/cucumber/src/entry-points/cli/run/stacks/stack-move';
import { modelOfFacts, type FrozenFacts } from '../../packages/cucumber/src/model/facts/run/frozen-model';
import { modelFileName } from '../../packages/cucumber/src/configuration/project/reports-layout';
import { runsOf } from '../../packages/cucumber/src/model/facts/run/run-file';
import { migrationProgress } from '../../packages/cucumber/src/model/judgements/project/migration/migration';

/** Where the run wrote its page depends on the machine: a fixed one keeps the capture the same from one to the next. */
export const REPORT_URL = 'file:///project/reports/semantic-report.html';

const LANGUAGES = { en: createTranslator(CATALOGS.en, 'en'), fr: createTranslator(CATALOGS.fr, 'fr') } as const;

/**
 * The lines a run prints once played, as `run --no-serve` prints them for this model. Cucumber's own summary and the
 * server's notes are not the library's text: they stay out.
 */
function runEndLines(facts: FrozenFacts, application: string | undefined, translate: Translate<MessageKey>): string[] {
  const runs = facts.run === undefined ? [] : runsOf(facts.run);
  const progress = migrationProgress(runs);
  const sections = runEndSections(
    {
      model: modelOfFacts(facts),
      runs,
      // A run reads them in its analysis: a model written since the 1.0 formats holds neither, an older one still does.
      analysis: { parameterTypeCoincidences: [], unreadValues: [] },
      pointer: { kind: 'check' },
      modelPath: `reports/${modelFileName(facts.project)}`,
      modelShown: 'written',
      pagePath: 'reports/semantic-report.html',
      tracePath: 'reports/semantic-exec.json',
      ...(application === undefined ? {} : { application }),
    },
    translate,
  );
  const stackMove = progress === undefined ? [] : [`\n${stackMoveSection(progress, translate).join('\n')}`];
  const verdict = runVerdict(runs, REPORT_URL, translate, { readyFor: stackMoveVerdict(progress, translate) });
  return [...sections, ...stackMove, `\n${verdict}`].join('\n').split('\n');
}

/** The end of the run of a frozen model, in each language of the console; none for a model frozen before any run. */
export function runEndScreenOf(facts: FrozenFacts, application?: string): Record<keyof typeof LANGUAGES, string[]> | null {
  if (facts.run === undefined) return null;
  return { en: runEndLines(facts, application, LANGUAGES.en), fr: runEndLines(facts, application, LANGUAGES.fr) };
}
