import type { ScenarioIdentity } from '../../../vocabulary/scenario-identity';
import { forgetRefusalsOf } from '../../front/refusal-log';
import { landmarksLog } from '../../replay/landmarks-log';
import { pageScopesLog } from '../../replay/page-scopes-log';
import { earlyEmptinessLog } from '../closing/early-emptiness-log';
import { effectsJudgementLog } from '../closing/effects-judgement-log';
import { unmockedQueriesLog } from '../closing/unmocked-queries-log';
import { unobservedLog } from '../closing/unobserved-log';

// Every log collected-runs reads outside the execution log is forgotten here: one left out hands a discarded attempt's
// records to the final run.
export function forgetSideLogsOf(scenario: ScenarioIdentity): void {
  forgetRefusalsOf(scenario);
  landmarksLog.forget(scenario);
  pageScopesLog.forget(scenario);
  unmockedQueriesLog.forget(scenario);
  earlyEmptinessLog.forget(scenario);
  effectsJudgementLog.forget(scenario);
  unobservedLog.forget(scenario);
}
