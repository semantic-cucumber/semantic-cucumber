import { historyStackOf, suitePlayedBy } from '../../../../configuration/project/run-filter';
import type { RunReportFacts } from '../../../../configuration/project/run-variables';
import type { PlayedSources } from '../run-configuration';
import type { RunOutput, RunScope } from './run-preparation';

export interface ReportFactsSources {
  readonly scope: Pick<RunScope, 'partial' | 'narrowed'> & { readonly stack?: { readonly label: string; readonly tags?: string } | undefined };
  readonly output: Pick<RunOutput, 'keepsSuiteModel' | 'suiteModelHere'>;
  readonly played: PlayedSources;
  /** Played under a Cucumber profile. */
  readonly profiled?: boolean;
  /** Left out when no source is declared: the formatter then finds the usual one itself, and a front none. */
  readonly routes?: string | undefined;
  readonly routesExclude?: string | undefined;
}

export function reportFactsOf({ scope, output, played, profiled = false, routes, routesExclude }: ReportFactsSources): RunReportFacts {
  const suitePlayed = suitePlayedBy({ ...scope, profiled });
  const history = historyStackOf(scope.partial, scope.stack);
  return {
    partial: scope.narrowed,
    ...(suitePlayed === undefined ? {} : { suitePlayed }),
    keepsSuiteModel: output.keepsSuiteModel,
    suiteModelHere: output.suiteModelHere,
    ...(history === undefined ? {} : { history }),
    ...played,
    ...(routes === undefined ? {} : { routes }),
    ...(routesExclude === undefined ? {} : { routesExclude }),
  };
}
