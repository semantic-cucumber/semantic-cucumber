import type { MessageKey, Translate } from '../../../i18n';
import { scenarioTally, type ScenarioRun, type ScenarioTally } from '../../../model/facts/run/execution';
import { statusesSaid } from '../../../model/facts/run/run-statuses';
import { playedStrictly, scenariosFailingTheRun } from '../../../model/judgements/project/run/run-failure';

/** A run as a verdict counts it: its scenario, once whatever its ways and stacks, and how it went. */
export type TalliedRun = Pick<ScenarioRun, 'feature' | 'line' | 'scenario' | 'status' | 'notStrict'>;

/** What did not pass, failures first: « 2 failed, 1 undefined, 1 skipped », or nothing when every scenario passed — the report's tally. */
function notPassedOf(tally: ScenarioTally, translate: Translate<MessageKey>): string[] {
  return [
    tally.failed > 0 ? translate('run.verdict.failed', { count: tally.failed }) : '',
    ...statusesSaid(tally).map(({ status, count }) => translate(`run.verdict.${status}`, { count })),
  ].filter((failure) => failure !== '');
}

/** How a set of runs went, in a few words: « 2 failed, 1 undefined, 15 passed », or « 17 passed ». */
export function outcomeOf(runs: readonly TalliedRun[], translate: Translate<MessageKey>): string {
  const tally = scenarioTally(runs);
  return [...notPassedOf(tally, translate), translate('run.outcome.passed', { count: tally.passed })].join(', ');
}

/**
 * The end of a run: what was looked for — passed or not, how many — read after the teardown, then the one
 * link that opens the report, alone on the last line where it is clicked and copied. It counts scenarios as the
 * report does, the executions of their other ways beside. `stacks` counts the stacks of `--stack all`; `readyFor` is
 * what `--all-scenarios` found already passing on its stack, untagged. `succeeded` is Cucumber's own outcome: a hook
 * that failed outside every scenario leaves none failed, and the run failed all the same.
 */
export function runVerdict(
  runs: readonly TalliedRun[],
  url: string,
  translate: Translate<MessageKey>,
  {
    stacks,
    readyFor = '',
    succeeded = true,
    testRunHookFailed = false,
  }: { readonly stacks?: number; readonly readyFor?: string; readonly succeeded?: boolean; readonly testRunHookFailed?: boolean } = {},
): string {
  const tally = scenarioTally(runs);
  const notPassed = notPassedOf(tally, translate);
  const failing = scenariosFailingTheRun(tally, playedStrictly(runs)) > 0;
  const executions = runs.length > tally.total ? translate('run.verdict.executions', { count: runs.length }) : '';
  const verdict = failing
    ? translate('run.verdict.notPassed', { count: tally.total, failures: notPassed.join(', ') })
    : [translate(succeeded ? 'run.verdict.passed' : 'run.verdict.failedOutside', { count: tally.passed }), ...notPassed].join(', ');
  const onStacks = stacks === undefined ? '' : translate('run.verdict.stacks', { count: stacks });
  // Without a scenario failing the run, the verdict already says the run failed outside them.
  const hookFailed = testRunHookFailed && failing ? translate('run.verdict.hookFailed') : '';
  return `${!failing && succeeded ? '✔' : '✖'} ${onStacks}${verdict}${executions}${hookFailed}${readyFor}\n${translate('run.reportAt', { url })}`;
}
