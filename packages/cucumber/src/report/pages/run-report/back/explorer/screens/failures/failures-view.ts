import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { runKeyOf } from '../../../../../../../vocabulary/scenario-identity';
import { catalogText, type CatalogText, type ViewText } from '../../../../../../../support/view-text';
import { createReportAddress } from '../../../../../../shell/navigation/report-address';
import { readableLabel } from '../../../../../../ui/text/labels';
import { scenarioAddressOf } from '../../store/scenario-address';
import { domainText } from '../../../../../../ui/text/domain-label';
import { NO_DOMAIN } from '../../../../../../../analysis/sources/feature-domains';
import { failingExecutionsOf, failingScenariosOf, failingWaysToName, type ExecutionsRead, type ScenarioExecution } from '../../../../../../../model/judgements/project/run/scenario-status';
import { summaryPlayedStrictly } from '../../../../../../../model/judgements/project/run/run-failure';
import { statusSaidOf } from '../../../../../../ui/text/case-labels';
import { withWays } from '../../../../../../../configuration/project/variant-names';

type ScenarioRuns = Readonly<Record<string, { readonly status?: string; readonly steps?: readonly StepRun[] } | undefined>>;
type StepRun = { readonly text: string; readonly status: string; readonly message?: string };

export interface FailureRow {
  readonly name: string;
  /** Its feature and its line. */
  readonly place: string;
  /** The step that stopped it, and its message when it failed; none when the run did not keep its steps. */
  readonly step: string | null;
  readonly message: string | null;
  readonly status: ViewText | null;
  readonly href: string;
  readonly open: CatalogText;
}

export interface FailuresGroup {
  readonly domain: ViewText;
  readonly rows: readonly FailureRow[];
}

/** The failing scenarios of a run, by domain, each with the step that failed: where the tile of the last run leads. */
export interface FailuresScreen {
  readonly title: CatalogText;
  readonly lede: CatalogText;
  readonly groups: readonly FailuresGroup[];
}

const ADDRESS = createReportAddress();

type ExecutionRead = ExecutionsRead & { readonly byScenario: ScenarioRuns; readonly summary?: { readonly notStrict?: boolean } };

export function offersFailuresView(execution: ExecutionRead | null | undefined): boolean {
  return execution != null && failingScenariosOf(execution, summaryPlayedStrictly(execution.summary)).length > 0;
}

export function failuresScreenOf(model: ReportModel): FailuresScreen | null {
  const execution = model.execution;
  if (execution === null || !offersFailuresView(execution)) return null;
  const strict = summaryPlayedStrictly(execution.summary);
  const failingOf = (scenario: ReportModel['scenarios'][number]) => failingExecutionsOf(runKeyOf(scenario), execution, strict);
  const failing = (model.scenarios ?? []).filter((scenario) => failingOf(scenario).length > 0);
  const domains = [...new Set(failing.map((scenario) => scenario.domain))].sort((left, right) => (left === NO_DOMAIN ? 1 : right === NO_DOMAIN ? -1 : left.localeCompare(right)));
  return {
    // The browser's bundle draws this screen: the module of the run's facts would bring the replay, and Node's crypto, in.
    title: catalogText('failures.title', { count: failing.length, total: execution.summary.scenarios?.total ?? execution.summary.total }),
    lede: catalogText('failures.lede'),
    groups: domains.map((domain) => ({
      domain: domainText(domain, readableLabel),
      rows: failing.filter((scenario) => scenario.domain === domain).map((scenario) => failureRowOf(scenario, failingOf(scenario), execution.byScenario as ScenarioRuns)),
    })),
  };
}

// The run keeps the message of a failure alone: a row stopped otherwise says its status instead.
function failureRowOf(scenario: ReportModel['scenarios'][number], failing: readonly ScenarioExecution[], runs: ScenarioRuns): FailureRow {
  const first = failing[0]!;
  const stopped = runs[first.key]?.steps?.find((step) => step.status !== 'passed' && step.status !== 'skipped');
  const status = stopped?.status ?? runs[first.key]?.status;
  return {
    name: withWays(scenario.scenario, failingWaysToName(failing)),
    place: `${scenario.feature}:${scenario.line}`,
    step: stopped?.text ?? null,
    message: stopped?.message ?? null,
    status: status === undefined || status === 'failed' ? null : statusSaidOf(status),
    href: ADDRESS.write({ tab: 'explorer', explore: 'scenario', scenario: scenarioAddressOf(scenario), ...(first.way === null ? {} : { way: first.way }) }),
    open: catalogText('failures.open'),
  };
}
