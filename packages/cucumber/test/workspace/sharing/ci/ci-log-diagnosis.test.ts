import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { diagnoseCiLog, TRIGGER_FAILURES } from '../../../../src/workspace/sharing/ci/ci-log-diagnosis';

const french = createTranslator(CATALOGS.fr, 'fr');
const english = createTranslator(CATALOGS.en, 'en');
const steps = (log: string): (string | undefined)[] => diagnoseCiLog(log).map((diagnosis) => diagnosis.step);

describe("what a failed job's log shows went wrong", () => {
  it("sends back to the pipeline's step when the artifacts hold no result, a file to fix and push", () => {
    expect(diagnoseCiLog(`$ npx semantic-cucumber history collect --into team/ti-results\n${french('history.collect.nothing', { name: 'demo-shop' })}`)).toEqual([
      { failure: 'nothingCollected', step: 'pipeline', then: 'push' },
    ]);
  });

  it("sends back to the allowlist when the results repository refuses the project's clone or push, a setting to retry", () => {
    expect(diagnoseCiLog(english('history.collect.cloneRefused', { url: 'https://gitlab.com/team/ti-results.git', reason: 'remote: HTTP Basic: Access denied' }))).toEqual([
      { failure: 'pushRefused', step: 'allowlist', then: 'retry' },
    ]);
    expect(steps('remote: GitLab: You are not allowed to push code to protected branches on this project.')).toEqual(['allowlist']);
  });

  it("sends back to the allowlist when the library says the results repository's branch is protected, in any language", () => {
    expect(steps(french('history.publish.refused', { reason: french('hub.refusal.protectedBranch') }))).toEqual(['allowlist']);
    expect(steps(english('history.publish.refused', { reason: english('hub.refusal.protectedBranch') }))).toEqual(['allowlist']);
  });

  it('asks for a first publication from the machine when the results repository has received none', () => {
    expect(diagnoseCiLog(french('history.collect.notAHub', { url: 'https://gitlab.com/team/ti-results.git' }))).toEqual([{ failure: 'notAHub', then: 'retry' }]);
  });

  it("tells the pages job's refused trigger, a role, apart from its missing project, a path in the file", () => {
    expect(diagnoseCiLog('downstream pipeline can not be created, Insufficient permissions to create a downstream pipeline')).toEqual([{ failure: 'triggerRefused', step: 'push', then: 'retry' }]);
    expect(diagnoseCiLog('downstream project could not be found')).toEqual([{ failure: 'triggerProjectMissing', step: 'pipeline', then: 'push' }]);
  });

  it('recognizes every message the page offers for the trigger job', () => {
    for (const message of TRIGGER_FAILURES) expect(diagnoseCiLog(message)).not.toEqual([]);
  });

  it('knows nothing of a log no rule learnt', () => {
    expect(diagnoseCiLog('ERROR: Job failed: exit code 1')).toEqual([]);
  });
});
