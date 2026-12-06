import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { stackTable } from '../../../../../src/entry-points/cli/run/stacks/stack-table';
import type { ScenarioStatus } from '../../../../../src/model/facts/run/execution';

const en = createTranslator(CATALOGS.en, 'en');
const runs = (passed: number, ...others: ScenarioStatus[]) =>
  [...Array<ScenarioStatus>(passed).fill('passed'), ...others].map((status, index) => ({ feature: 'features/orders.feature', line: index + 1, scenario: `scenario ${index + 1}`, status }));

describe('the table of a run on every stack', () => {
  it('gives each stack one aligned row: its scenarios, what did not pass, what passed', () => {
    expect(stackTable([{ stack: 'mysql', runs: runs(17) }, { stack: 'postgres+rabbit', runs: runs(15, 'failed', 'undefined') }], en)).toEqual([
      '  mysql             17 scenarios   17 passed',
      '  postgres+rabbit   17 scenarios   1 failed, 1 undefined, 15 passed',
    ]);
  });

  // 064: « 3 scenarios » beside « 5 » read as scenarios lost.
  it('says a stack plays only its tagged scenarios, and of how many', () => {
    const tagged = runs(3).map((run) => ({ ...run, filter: { tags: '@migrated', declared: 5 } }));

    expect(stackTable([{ stack: 'mysql + kafka', runs: runs(5) }, { stack: 'postgres + rabbit', runs: tagged }], en)).toEqual([
      '  mysql + kafka       5 scenarios        5 passed',
      '  postgres + rabbit   3 of 5 scenarios   3 passed   tagged @migrated',
    ]);
  });

  it('counts each stack’s scenarios as the report does, not their executions', () => {
    const played = runs(2);
    const withLegacy = [...played, { ...played[0]!, scenario: `${played[0]!.scenario} · via the legacy route` }];

    expect(stackTable([{ stack: 'mysql', runs: withLegacy }], en)).toEqual(['  mysql   2 scenarios   2 passed']);
  });
});
