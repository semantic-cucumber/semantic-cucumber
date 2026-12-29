import { withoutSecrets } from '@semantic-cucumber/system/internal';
import type { WithoutMachineFolders } from '../../support/text/machine-folders';
import type { ScenarioRun } from '../../model/facts/run/execution';

/**
 * A run as it is written, printed and rendered: whatever fact it carries, a recorder that forgot the rule included.
 * Its feature, its scenario and the text of its steps are the Gherkin as written, which joins it to its analysis.
 */
export function publishedRun(run: ScenarioRun, withoutFolders: WithoutMachineFolders): ScenarioRun {
  const published = withoutFolders(withoutSecrets(run));
  const steps = published.steps?.map((step, index) => ({ ...step, text: run.steps?.[index]?.text ?? step.text }));
  return { ...published, feature: run.feature, scenario: run.scenario, ...(steps === undefined ? {} : { steps }) };
}
