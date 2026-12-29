import type { RecordedPageScope } from '../../vocabulary/page-scope';
import type { ScenarioIdentity } from '../../vocabulary/scenario-identity';
import { forgetRecordsOf } from '../observation/attempts/forget-records';

export interface ScenarioPageScopes extends ScenarioIdentity {
  readonly pageScopes: readonly RecordedPageScope[];
}

// On globalThis, as the execution log: the formatter and the hooks may load this module twice.
const STORE = Symbol.for('@semantic-cucumber/page-scopes');

function records(): ScenarioPageScopes[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE] ??= [] as ScenarioPageScopes[]) as ScenarioPageScopes[];
}

// The report tells by them whose an element seen is. The pages are declared once for a run: kept beside every replay,
// the same scopes weighed a tenth of the run file.
export const pageScopesLog = {
  record(scenario: ScenarioIdentity, pageScopes: readonly RecordedPageScope[]): void {
    const last = records().at(-1);
    if (last !== undefined && JSON.stringify(last.pageScopes) === JSON.stringify(pageScopes)) return;
    records().push({ feature: scenario.feature, line: scenario.line, scenario: scenario.scenario, pageScopes });
  },
  snapshot(): readonly ScenarioPageScopes[] {
    return records();
  },
  forget(scenario: ScenarioIdentity): void {
    forgetRecordsOf(records(), scenario);
  },
  reset(): void {
    records().length = 0;
  },
};
