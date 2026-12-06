import type { MessageKey, Translate } from '../../../i18n';
import type { CheckResult } from '../../../model/check';
import type { ScenarioRun } from '../../../model/facts/run/execution';
import type { CheckPointer } from '../../../report/generation/check-pointer';
import { formatRunSummary, summarizeRun } from '../../../report/generation/run-summary';
import type { Interruption } from '../../../model/judgements/project/run/played-scenarios';

/** What the end of a run says of the model: the one it wrote, the suite's a partial or an interrupted run kept, or none. */
export type ModelShown = 'written' | 'keptOfAPart' | 'keptAsItWas' | 'none';

const MODEL_LINES = { written: 'run.modelWritten', keptOfAPart: 'run.modelKept', keptAsItWas: 'run.suiteModelKept' } as const;

/** What the end of a run reads, every value already resolved: the console and the views' net say the same text. */
export interface RunEndReading {
  readonly model: Parameters<typeof summarizeRun>[0];
  readonly runs: readonly ScenarioRun[];
  readonly analysis: Pick<CheckResult, 'parameterTypeCoincidences' | 'unreadValues'>;
  readonly application?: string;
  readonly pointer: CheckPointer;
  readonly modelPath: string;
  readonly modelShown: ModelShown;
  readonly pagePath: string;
  readonly tracePath: string;
  /** Cucumber stopped the run before some scenarios: said before the model. */
  readonly interrupted?: Interruption;
}

/** The section that says where the run's artefacts are; the server's notes join it when `run` serves the page. */
function reportSection(lines: readonly string[], translate: Translate<MessageKey>): string {
  return `\n${translate('run.section.report')}${lines.map((line) => `\n  ${line}`).join('')}`;
}

/** The first sections a run prints once played: its summary, then where its model is. A stack's move and the verdict follow. */
export function runEndSections(reading: RunEndReading, translate: Translate<MessageKey>): readonly string[] {
  const { model, runs, analysis, application, pointer, modelPath, modelShown, interrupted, pagePath, tracePath } = reading;
  const summary = summarizeRun(model, runs, analysis.parameterTypeCoincidences, analysis.unreadValues, application);
  const lines = [
    ...(interrupted === undefined ? [] : [translate('run.interruptedLeftOutOfHistory', { count: interrupted.started, started: interrupted.started, total: interrupted.total })]),
    ...(modelShown === 'none' ? [] : [translate(MODEL_LINES[modelShown], { path: modelPath })]),
    ...(modelShown === 'keptOfAPart' ? [translate('run.pageOfAPart', { page: pagePath, trace: tracePath })] : []),
  ];
  return [formatRunSummary(summary, translate, pointer), reportSection(lines, translate)];
}
