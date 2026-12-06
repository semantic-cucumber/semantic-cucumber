import type { MessageKey, Translate } from '../../../i18n';
import { outcomeOf, type TalliedRun } from '../run/run-verdict';

/** What a report covers, as the analysis counts it. */
export interface ReportScope {
  readonly featureFiles: number;
  readonly scenarios: number;
  readonly steps: number;
  readonly actions: number;
}

/** The run a report includes: when it was played, and how it went. */
export interface IncludedRun {
  readonly playedAt: string;
  readonly runs: readonly TalliedRun[];
}

/** The last complete run a served page shows where the clone's run file holds another, as the page's home counts it. */
export interface ReferenceRun {
  readonly playedAt: string;
  readonly passed: number;
  readonly total: number;
  readonly partialSince?: { readonly played: number; readonly total: number; readonly playedAt: string };
}

/**
 * The one line of what a report holds: the same counts in the same order as `run`, then whether a run is
 * in it and from when — `report --out`, `--analyse --out` and `--execution` printed the same line, run or not.
 */
export function reportScopeLine(scope: ReportScope, run: IncludedRun | ReferenceRun | undefined, translate: Translate<MessageKey>): string {
  return [
    translate('counts.features', { count: scope.featureFiles }),
    translate('counts.scenarios', { count: scope.scenarios }),
    translate('counts.steps', { count: scope.steps }),
    translate('counts.actions', { count: scope.actions }),
    ...runSaid(run, translate),
  ].join(' · ');
}

function runSaid(run: IncludedRun | ReferenceRun | undefined, translate: Translate<MessageKey>): string[] {
  if (run === undefined) return [translate('report.analysisOnly')];
  if ('runs' in run) return [translate('report.withRun', { date: run.playedAt, outcome: outcomeOf(run.runs, translate) })];
  const complete = translate('report.withCompleteRun', { date: run.playedAt, count: run.passed, total: run.total });
  const since = run.partialSince;
  return since === undefined ? [complete] : [complete, translate('report.partialSince', { count: since.played, total: since.total, date: since.playedAt })];
}
