import { describe, expect, it } from 'vitest';
import { viewServedAfterRun } from '../../../../src/entry-points/cli/run/served-view';

describe('the view a run serves once played', () => {
  it('serves the report of the run just played when it played part of the suite', () => {
    expect(viewServedAfterRun(true)).toBe('partial');
  });

  it('serves the report of the project after a run of the whole suite', () => {
    expect(viewServedAfterRun(false)).toBe('report');
  });
});
