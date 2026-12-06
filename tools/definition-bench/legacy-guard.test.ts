import { describe, expect, it } from 'vitest';

import { legacyGuard } from './legacy-guard';
import type { CucumberFeature } from './trial-verdicts';

const legacy = (name: string, status: string, error_message?: string) => ({
  name,
  tags: [{ name: '@guards:same-text' }],
  steps: [{ result: { status: 'passed' } }, { result: { status, ...(error_message === undefined ? {} : { error_message }) } }],
});
const trial = (status: string) => ({ name: 'a trial', tags: [{ name: '@family:created' }, { name: '@withheld' }], steps: [{ result: { status } }] });

describe('the legacy suite that guards a migration', () => {
  it('is kept when every legacy scenario still passes, whatever the trials around them', () => {
    const report: CucumberFeature[] = [{ elements: [legacy('an item posted is stored', 'passed'), legacy('an entry written', 'passed'), trial('failed')] }];

    expect(legacyGuard(report)).toEqual({ verdict: 'kept', played: 2 });
  });

  it('is broken by the migration as soon as one legacy scenario fails, each failure told with its message', () => {
    const report: CucumberFeature[] = [{ elements: [legacy('an item posted is stored', 'failed', 'No row created'), legacy('an entry written', 'passed')] }];

    expect(legacyGuard(report)).toEqual({ verdict: 'broken', played: 2, failures: [{ scenario: 'an item posted is stored', status: 'failed', message: 'No row created' }] });
  });

  it('says nothing was guarded when the report holds no legacy scenario', () => {
    expect(legacyGuard([{ elements: [trial('passed')] }])).toEqual({ verdict: 'unguarded', played: 0 });
  });
});
